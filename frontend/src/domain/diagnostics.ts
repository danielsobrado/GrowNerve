import type { Channel, Measurement } from "../domain/model";

export function usableMeasurement(sample: Measurement | undefined, channel: Channel | undefined, now = Date.now()): sample is Measurement {
  if (!sample || !channel || sample.quality !== "good" || !Number.isFinite(sample.value)) return false;
  const observed = Date.parse(sample.observed_at);
  return Number.isFinite(observed) && observed <= now && now - observed <= channel.stale_after_seconds * 1000 && (!channel.unit || channel.unit === sample.unit);
}

export function channelDiagnostics(channel: Channel, measurements: Measurement[], now = Date.now()) {
  const recent = measurements.filter((sample) => sample.channel_id === channel.id && Number.isFinite(Date.parse(sample.observed_at))).sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at)).slice(-120);
  const latest = recent.at(-1);
  const trusted = recent.filter((sample) => sample.quality === "good" && Number.isFinite(sample.value) && (!channel.unit || sample.unit === channel.unit) && Date.parse(sample.observed_at) <= now);
  const values = trusted.map((sample) => sample.value);
  const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  return {
    recent, latest, usable: usableMeasurement(latest, channel, now),
    trustedCount: trusted.length,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    mean,
    standardDeviation: mean === null ? null : Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length),
  };
}
