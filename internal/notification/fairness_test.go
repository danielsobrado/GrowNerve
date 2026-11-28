package notification

import "testing"

func TestRotateAlertsAfterFailedBatch(t *testing.T) {
	alerts := []Alert{{ID: "c"}, {ID: "a"}, {ID: "b"}}
	got := rotateAlerts(alerts, "b")
	if len(got) != 3 || got[0].ID != "c" || got[1].ID != "a" || got[2].ID != "b" {
		t.Fatalf("unexpected order: %v", got)
	}
	if alerts[0].ID != "c" {
		t.Fatal("input mutated")
	}
}
