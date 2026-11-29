package telemetry

import (
	"context"
	"math"
	"testing"
	"time"
)

func TestMeasurementRejectsNegativeSequenceAndNonFiniteValue(t *testing.T) {
	observedAt := time.Date(2026, 9, 2, 3, 0, 0, 0, time.UTC)
	negative := int64(-1)
	for name, measurement := range map[string]Measurement{
		"negative sequence": {
			ChannelID: "channel", ObservedAt: observedAt, Sequence: &negative,
			Value: 1, Unit: "unit", Quality: QualityGood,
		},
		"NaN value": {
			ChannelID: "channel", ObservedAt: observedAt,
			Value: math.NaN(), Unit: "unit", Quality: QualityGood,
		},
		"infinite value": {
			ChannelID: "channel", ObservedAt: observedAt,
			Value: math.Inf(1), Unit: "unit", Quality: QualityGood,
		},
	} {
		t.Run(name, func(t *testing.T) {
			if err := measurement.Validate(); err == nil {
				t.Fatal("invalid measurement was accepted")
			}
		})
	}
}

func TestMemoryAppendRejectsWholeInvalidBatch(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore(10)
	base := time.Date(2026, 9, 2, 3, 0, 0, 0, time.UTC)
	written, err := store.Append(ctx, []Measurement{
		{ChannelID: "channel", ObservedAt: base, Value: 1, Unit: "u", Quality: QualityGood},
		{ChannelID: "channel", ObservedAt: base.Add(time.Second), Value: math.NaN(), Unit: "u", Quality: QualityGood},
	})
	if err == nil || written != 0 {
		t.Fatalf("invalid batch = written %d, err %v", written, err)
	}
	stored, err := store.Recent(ctx, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(stored) != 0 {
		t.Fatalf("invalid batch partially persisted: %+v", stored)
	}
}

func TestMemoryRecentUsesObservationOrderNotArrivalOrder(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore(10)
	base := time.Date(2026, 9, 2, 3, 0, 0, 0, time.UTC)
	measurements := []Measurement{
		{ChannelID: "channel", ObservedAt: base.Add(2 * time.Minute), Value: 2, Unit: "u", Quality: QualityGood},
		{ChannelID: "channel", ObservedAt: base, Value: 0, Unit: "u", Quality: QualityGood},
		{ChannelID: "channel", ObservedAt: base.Add(time.Minute), Value: 1, Unit: "u", Quality: QualityGood},
	}
	if _, err := store.Append(ctx, measurements); err != nil {
		t.Fatal(err)
	}

	recent, err := store.Recent(ctx, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(recent) != 2 || recent[0].Value != 1 || recent[1].Value != 2 {
		t.Fatalf("recent = %+v, want the two newest observations in chronological order", recent)
	}
}

func TestMemoryCapacityEvictsOldestObservation(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore(2)
	base := time.Date(2026, 9, 2, 3, 0, 0, 0, time.UTC)
	if _, err := store.Append(ctx, []Measurement{
		{ChannelID: "channel", ObservedAt: base.Add(2 * time.Minute), Value: 2, Unit: "u", Quality: QualityGood},
		{ChannelID: "channel", ObservedAt: base.Add(time.Minute), Value: 1, Unit: "u", Quality: QualityGood},
		{ChannelID: "channel", ObservedAt: base, Value: 0, Unit: "u", Quality: QualityGood},
	}); err != nil {
		t.Fatal(err)
	}

	recent, err := store.Recent(ctx, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(recent) != 2 || recent[0].Value != 1 || recent[1].Value != 2 {
		t.Fatalf("capacity kept the wrong observations: %+v", recent)
	}
}

func TestDownsampledIgnoresFaultsAndIncludesAllMatchingSamples(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore(6000)
	base := time.Date(2026, 9, 2, 3, 0, 0, 0, time.UTC)
	samples := make([]Measurement, 5002)
	for i := range samples {
		samples[i] = Measurement{ChannelID: "channel", ObservedAt: base.Add(time.Duration(i) * time.Millisecond), Value: 20, Unit: "degC", Quality: QualityGood}
	}
	samples[0].Quality = QualityFault
	samples[0].Value = 0
	if _, err := store.Append(ctx, samples); err != nil {
		t.Fatal(err)
	}
	buckets, err := store.Downsampled(ctx, Query{ChannelID: "channel", From: base, To: base.Add(time.Minute), BucketSeconds: 60})
	if err != nil || len(buckets) != 1 || buckets[0].Samples != 5001 || buckets[0].Average != 20 || buckets[0].Minimum != 20 {
		t.Fatalf("invalid aggregate: %+v, error %v", buckets, err)
	}
}
