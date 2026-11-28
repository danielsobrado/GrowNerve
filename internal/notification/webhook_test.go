package notification

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWebhookRejectsUnsafeURL(t *testing.T) {
	for _, endpoint := range []string{"http://localhost", "https://user:secret@example.com", "https://example.com/#fragment", "file:///etc/passwd"} {
		if _, err := NewWebhook(endpoint); err == nil {
			t.Fatal("invalid endpoint accepted")
		}
	}
}

func TestWebhookSendsStableIdempotencyKey(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.Header.Get("Idempotency-Key") != "grownerve-alert-a1" {
			t.Error("invalid request")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	webhook, err := NewWebhook(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	webhook.client.Transport = server.Client().Transport
	if err := webhook.Send(context.Background(), Alert{ID: "a1"}); err != nil {
		t.Fatal(err)
	}
}

func TestWebhookDoesNotFollowRedirect(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/other", http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	webhook, err := NewWebhook(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	webhook.client.Transport = server.Client().Transport
	if err := webhook.Send(context.Background(), Alert{ID: "a1"}); err == nil {
		t.Fatal("redirect was accepted as delivery")
	}
}
