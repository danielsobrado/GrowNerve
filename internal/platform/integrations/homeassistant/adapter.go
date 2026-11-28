package homeassistant

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jdanielsobrado/grownerve/internal/integration"
)

const (
	pollInterval     = 15 * time.Second
	requestTimeout   = 5 * time.Second
	maxResponseBytes = 4 << 20
)

type Config struct {
	BaseURL           string
	Token             string
	AllowInsecureHTTP bool
	Logger            *slog.Logger
}

type state struct {
	EntityID     string         `json:"entity_id"`
	State        string         `json:"state"`
	Attributes   map[string]any `json:"attributes"`
	LastUpdated  time.Time      `json:"last_updated"`
	LastReported time.Time      `json:"last_reported"`
}

type Adapter struct {
	endpoint string
	token    string
	client   *http.Client
	logger   *slog.Logger
	mu       sync.RWMutex
	status   integration.Status
	devices  map[string]integration.DiscoveredDevice
}

func New(config Config) (*Adapter, error) {
	parsed, err := url.Parse(config.BaseURL)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" ||
		(parsed.Scheme != "https" && !(config.AllowInsecureHTTP && parsed.Scheme == "http")) {
		return nil, errors.New("Home Assistant requires a trusted HTTPS base URL (HTTP requires explicit opt-in)")
	}
	if strings.TrimSpace(config.Token) == "" {
		return nil, errors.New("Home Assistant access token is missing")
	}
	parsed.Path = strings.TrimRight(parsed.Path, "/") + "/api/states"
	parsed.RawPath = ""
	if config.Logger == nil {
		config.Logger = slog.New(slog.DiscardHandler)
	}
	return &Adapter{
		endpoint: parsed.String(), token: config.Token, logger: config.Logger,
		client: &http.Client{Timeout: requestTimeout, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }},
		status: integration.Status{Provider: integration.HomeAssistant, Enabled: true, State: integration.StateConnecting, Since: time.Now().UTC()},
		devices: map[string]integration.DiscoveredDevice{},
	}, nil
}

func (adapter *Adapter) Provider() integration.Provider { return integration.HomeAssistant }

func (adapter *Adapter) Status() integration.Status {
	adapter.mu.RLock()
	defer adapter.mu.RUnlock()
	result := adapter.status
	result.DeviceCount = len(adapter.devices)
	return result
}

func (adapter *Adapter) Devices() []integration.DiscoveredDevice {
	adapter.mu.RLock()
	defer adapter.mu.RUnlock()
	result := make([]integration.DiscoveredDevice, 0, len(adapter.devices))
	for _, device := range adapter.devices {
		device.Available = device.Available && adapter.status.State == integration.StateConnected
		device.Capabilities = append([]integration.Capability(nil), device.Capabilities...)
		result = append(result, device)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].ExternalID < result[j].ExternalID })
	return result
}

func (adapter *Adapter) Available(id string) bool {
	adapter.mu.RLock()
	defer adapter.mu.RUnlock()
	return adapter.status.State == integration.StateConnected && adapter.devices[id].Available
}

func (adapter *Adapter) Execute(context.Context, integration.Command) (integration.Outcome, error) {
	return integration.Outcome{Result: integration.OutcomeRejected, ReasonCode: "READ_ONLY_INTEGRATION"}, nil
}

func (adapter *Adapter) Start(ctx context.Context, sink integration.Sink) {
	go func() {
		ticker := time.NewTicker(pollInterval)
		defer ticker.Stop()
		for {
			adapter.poll(ctx, sink)
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}

func (adapter *Adapter) readStates(ctx context.Context) ([]state, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, adapter.endpoint, nil)
	if err != nil {
		return nil, errors.New("create Home Assistant request")
	}
	request.Header.Set("Authorization", "Bearer "+adapter.token)
	request.Header.Set("Accept", "application/json")
	response, err := adapter.client.Do(request)
	if err != nil {
		return nil, errors.New("Home Assistant request failed")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Home Assistant returned HTTP %d", response.StatusCode)
	}
	payload, err := io.ReadAll(io.LimitReader(response.Body, maxResponseBytes+1))
	if err != nil || len(payload) > maxResponseBytes {
		return nil, errors.New("invalid or oversized Home Assistant response")
	}
	var states []state
	if err := json.Unmarshal(payload, &states); err != nil || states == nil {
		return nil, errors.New("invalid Home Assistant states")
	}
	return states, nil
}

func (adapter *Adapter) poll(ctx context.Context, sink integration.Sink) {
	states, err := adapter.readStates(ctx)
	now := time.Now().UTC()
	if err != nil {
		adapter.mu.Lock()
		changed := adapter.status.State != integration.StateDegraded
		if changed {
			adapter.status.Since = now
		}
		adapter.status.State = integration.StateDegraded
		adapter.status.Detail = err.Error()
		adapter.mu.Unlock()
		if changed {
			adapter.logger.Warn("home_assistant_unavailable", "error", err)
			sink.StatusChanged(integration.HomeAssistant)
			sink.AvailabilityChanged(integration.HomeAssistant)
		}
		return
	}
	devices := map[string]integration.DiscoveredDevice{}
	var readings []integration.Reading
	for _, raw := range states {
		device, reading, ok := convertState(raw, now)
		if !ok {
			continue
		}
		devices[device.ExternalID] = device
		if reading != nil {
			readings = append(readings, *reading)
		}
	}
	adapter.mu.Lock()
	changed := adapter.status.State != integration.StateConnected
	if changed {
		adapter.status.Since = now
	}
	adapter.status.State = integration.StateConnected
	adapter.status.Detail = "Read-only sensor polling"
	adapter.devices = devices
	adapter.mu.Unlock()
	if changed {
		sink.StatusChanged(integration.HomeAssistant)
	}
	sink.DevicesChanged(integration.HomeAssistant)
	sink.AvailabilityChanged(integration.HomeAssistant)
	sink.Readings(integration.HomeAssistant, readings)
}

func convertState(raw state, now time.Time) (integration.DiscoveredDevice, *integration.Reading, bool) {
	domain, name, found := strings.Cut(raw.EntityID, ".")
	if !found || name == "" || strings.HasPrefix(name, "grownerve_") || (domain != "sensor" && domain != "binary_sensor") {
		return integration.DiscoveredDevice{}, nil, false
	}
	text := func(key string) string { value, _ := raw.Attributes[key].(string); return value }
	label := text("friendly_name")
	if label == "" {
		label = raw.EntityID
	}
	quantity := text("device_class")
	capability := integration.Capability{Key: "state", Label: label, Kind: integration.KindMeasurement, ValueType: "number", SuggestedChannelKey: "ha." + integration.Slug(name)}
	value, parseErr := strconv.ParseFloat(raw.State, 64)
	available := parseErr == nil && !math.IsNaN(value) && !math.IsInf(value, 0)
	if domain == "binary_sensor" {
		capability.Kind, capability.ValueType, capability.Unit = integration.KindState, "boolean", integration.UnitBoolean
		available = raw.State == "on" || raw.State == "off"
		value = 0
		if raw.State == "on" {
			value = 1
		}
	} else {
		unit := integration.CanonicalUnit(text("unit_of_measurement"), quantity)
		if !available && text("unit_of_measurement") == "" {
			return integration.DiscoveredDevice{}, nil, false
		}
		capability.Unit, capability.Dimension = unit.Canonical, unit.Dimension
		value = unit.Convert(value)
		available = available && !math.IsNaN(value) && !math.IsInf(value, 0)
	}
	observed := raw.LastReported
	if observed.IsZero() {
		observed = raw.LastUpdated
	}
	available = available && !observed.IsZero() && !observed.After(now)
	device := integration.DiscoveredDevice{
		Provider: integration.HomeAssistant, ExternalID: raw.EntityID, Name: label, SuggestedType: "sensor",
		Available: available, Capabilities: []integration.Capability{capability},
	}
	if !available {
		return device, nil, true
	}
	return device, &integration.Reading{ExternalID: raw.EntityID, Key: capability.Key, Value: value, Unit: capability.Unit, ObservedAt: observed}, true
}
