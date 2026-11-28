import { describe, expect, it } from "vitest";
import { channelDiagnostics, usableMeasurement } from "./diagnostics";
import type { Channel, Measurement } from "./model";

const channel: Channel = { id: "c", device_id: "d", entity_type: "zone", entity_id: "z", key: "air.temperature", name: "Temperature", kind: "measurement", value_type: "number", unit: "degC", stale_after_seconds: 60 };
const now = Date.parse("2026-11-28T12:00:00Z");
const sample = (seconds: number, value: number, quality: Measurement["quality"] = "good"): Measurement => ({ channel_id: "c", observed_at: new Date(now + seconds * 1000).toISOString(), value, unit: "degC", quality });

describe("sensor diagnostics", () => {
  it("rejects faulted, stale, future and mismatched samples", () => {
    expect(usableMeasurement(sample(-1, 20), channel, now)).toBe(true);
    expect(usableMeasurement(sample(-1, 0, "fault"), channel, now)).toBe(false);
    expect(usableMeasurement(sample(-61, 20), channel, now)).toBe(false);
    expect(usableMeasurement(sample(1, 20), channel, now)).toBe(false);
    expect(usableMeasurement({ ...sample(-1, 20), unit: "W" }, channel, now)).toBe(false);
  });
  it("orders samples and excludes faults from statistics", () => {
    const result = channelDiagnostics(channel, [sample(-1, 0, "unknown"), sample(-4, 22), sample(-3, 24)], now);
    expect(result.usable).toBe(false);
    expect(result.trustedCount).toBe(2);
    expect(result.mean).toBe(23);
    expect(result.standardDeviation).toBe(1);
  });
});
