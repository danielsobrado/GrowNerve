package homeassistant

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestConvertStateCanonicalUnitsAndFreshness(t *testing.T) {
	now := time.Now().UTC()
	raw := state{EntityID: "sensor.tent_temperature", State: "77", LastUpdated: now.Add(-time.Minute), Attributes: map[string]any{"unit_of_measurement": "°F", "device_class": "temperature"}}
	device, reading, ok := convertState(raw, now)
	if !ok || !device.Available || reading == nil || reading.Value != 25 || reading.Unit != "degC" || !reading.ObservedAt.Equal(raw.LastUpdated) {
		t.Fatalf("invalid conversion: %+v %+v", device, reading)
	}
	raw.State = "unavailable"
	device, reading, ok = convertState(raw, now)
	if !ok || device.Available || reading != nil {
		t.Fatal("unavailable entity reported a sample")
	}
	raw.EntityID = "switch.pump"
	if _, _, ok := convertState(raw, now); ok {
		t.Fatal("output was exposed by read-only integration")
	}
}

func TestReadStatesAuthenticates(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/states" || r.Header.Get("Authorization") != "Bearer test-token" {
			t.Error("invalid request")
		}
		_, _ = w.Write([]byte("[]"))
	}))
	defer server.Close()
	adapter, err := New(Config{BaseURL: server.URL, Token: "test-token"})
	if err != nil {
		t.Fatal(err)
	}
	adapter.client.Transport = server.Client().Transport
	if states, err := adapter.readStates(context.Background()); err != nil || len(states) != 0 {
		t.Fatalf("read states: %v", err)
	}
}
