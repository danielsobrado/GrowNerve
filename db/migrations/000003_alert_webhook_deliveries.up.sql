CREATE TABLE alert_webhook_deliveries (
  target_digest TEXT NOT NULL,
  alert_id TEXT NOT NULL,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (target_digest, alert_id)
);
