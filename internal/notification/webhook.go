package notification

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jdanielsobrado/grownerve/internal/farm"
)

const (
	pollInterval = 30 * time.Second
	httpTimeout  = 5 * time.Second
	batchLimit   = 20
)

type Alert struct {
	ID       string `json:"id"`
	Severity string `json:"severity"`
	Status   string `json:"status"`
	Title    string `json:"title"`
	Detail   string `json:"detail"`
	OpenedAt string `json:"opened_at"`
}

type Webhook struct {
	endpoint string
	target   string
	client   *http.Client
}

func NewWebhook(endpoint string) (*Webhook, error) {
	parsed, err := url.Parse(endpoint)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil || parsed.Fragment != "" {
		return nil, errors.New("notification webhook must be an HTTPS URL without userinfo or fragment")
	}
	digest := sha256.Sum256([]byte(endpoint))
	return &Webhook{
		endpoint: endpoint,
		target:   hex.EncodeToString(digest[:]),
		client: &http.Client{
			Timeout: httpTimeout,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}, nil
}

func (webhook *Webhook) Send(ctx context.Context, alert Alert) error {
	body, err := json.Marshal(struct {
		Event string `json:"event"`
		Alert Alert  `json:"alert"`
	}{"alert.opened", alert})
	if err != nil {
		return errors.New("encode alert notification")
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, webhook.endpoint, bytes.NewReader(body))
	if err != nil {
		return errors.New("create alert notification request")
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Idempotency-Key", "grownerve-alert-"+alert.ID)
	response, err := webhook.client.Do(request)
	if err != nil {
		return errors.New("notification webhook request failed")
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return fmt.Errorf("notification webhook returned HTTP %d", response.StatusCode)
	}
	return nil
}

type Worker struct {
	store   farm.Store
	pool    *pgxpool.Pool
	webhook *Webhook
	logger  *slog.Logger
	cursor  string
}

func NewWorker(store farm.Store, pool *pgxpool.Pool, webhook *Webhook, logger *slog.Logger) *Worker {
	return &Worker{store: store, pool: pool, webhook: webhook, logger: logger}
}

func (worker *Worker) Run(ctx context.Context) {
	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()
	for {
		if err := worker.Deliver(ctx); err != nil && ctx.Err() == nil {
			worker.logger.Warn("notification_delivery_failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (worker *Worker) Deliver(ctx context.Context) error {
	state, _, err := worker.store.Load(ctx)
	if errors.Is(err, farm.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	var document struct {
		Alerts []Alert `json:"alerts"`
	}
	if err := json.Unmarshal(state, &document); err != nil {
		return err
	}
	count := 0
	var deliveryError error
	for _, alert := range rotateAlerts(document.Alerts, worker.cursor) {
		if strings.TrimSpace(alert.ID) == "" || (alert.Status != "open" && alert.Status != "acknowledged") {
			continue
		}
		if count >= batchLimit {
			break
		}
		var delivered bool
		err := worker.pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM alert_webhook_deliveries WHERE target_digest = $1 AND alert_id = $2)", worker.webhook.target, alert.ID).Scan(&delivered)
		if err != nil {
			return err
		}
		if delivered {
			continue
		}
		count++
		worker.cursor = alert.ID
		if err := worker.webhook.Send(ctx, alert); err != nil {
			worker.logger.Warn("alert_webhook_failed", "alert_id", alert.ID, "error", err)
			deliveryError = err
			continue
		}
		if _, err := worker.pool.Exec(ctx, "INSERT INTO alert_webhook_deliveries (target_digest, alert_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", worker.webhook.target, alert.ID); err != nil {
			return err
		}
		worker.logger.Info("alert_webhook_delivered", "alert_id", alert.ID)
	}
	return deliveryError
}

// rotateAlerts keeps a failed delivery batch from starving subsequent alerts.
func rotateAlerts(alerts []Alert, cursor string) []Alert {
	ordered := append([]Alert(nil), alerts...)
	sort.SliceStable(ordered, func(i, j int) bool { return ordered[i].ID < ordered[j].ID })
	index := sort.Search(len(ordered), func(i int) bool { return ordered[i].ID > cursor })
	return append(ordered[index:], ordered[:index]...)
}
