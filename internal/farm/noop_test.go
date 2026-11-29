package farm

import (
	"context"
	"encoding/json"
	"testing"
)

func TestNoOpMutationDoesNotAdvanceVersion(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore()
	version, err := store.Save(ctx, json.RawMessage(`{"test":true}`), NoVersion)
	if err != nil {
		t.Fatal(err)
	}
	if err := Mutate(ctx, store, func(state json.RawMessage) (json.RawMessage, error) { return state, nil }); err != nil {
		t.Fatal(err)
	}
	_, got, err := store.Load(ctx)
	if err != nil || got != version {
		t.Fatalf("no-op version = %d, want %d; error %v", got, version, err)
	}
}
