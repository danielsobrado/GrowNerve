import type { EntityType, FarmData, Measurement, Quality } from "../domain/model";

const UNIT_SUFFIXES: Record<string, { label: string; compact: boolean }> = {
  degC: { label: "°C", compact: false },
  "%RH": { label: "% RH", compact: true },
  "%": { label: "%", compact: true },
};

export interface TelemetryReading {
  key: string;
  label: string;
  value: number;
  unit: string;
  displayValue: string;
  observedAt: string;
  quality: Quality;
  stale: boolean;
}

export interface ReadingQuery {
  now?: number;
  entityType?: EntityType;
  entityId?: string;
}

const formatNumber = (value: number) => Math.abs(value) >= 100 || Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);

export const formatTelemetryValue = (value: number, unit?: string) => {
  const number = formatNumber(value);
  if (!unit) return number;
  const suffix = UNIT_SUFFIXES[unit];
  if (!suffix) return `${number} ${unit}`;
  return `${number}${suffix.compact ? "" : " "}${suffix.label}`;
};

export function latestMeasurementsByChannel(data: FarmData): Map<string, Measurement> {
  const latest = new Map<string, Measurement>();
  for (const measurement of data.measurements) {
    const current = latest.get(measurement.channel_id);
    const observed = Date.parse(measurement.observed_at);
    if (!Number.isFinite(observed)) continue;
    if (!current || observed >= Date.parse(current.observed_at)) latest.set(measurement.channel_id, measurement);
  }
  return latest;
}

export function readingByKey(data: FarmData, latest: Map<string, Measurement>, key: string, query: ReadingQuery = {}): TelemetryReading | undefined {
  const channel = data.channels.find((entry) => entry.key === key
    && (!query.entityType || entry.entity_type === query.entityType)
    && (!query.entityId || entry.entity_id === query.entityId));
  if (!channel) return undefined;
  const measurement = latest.get(channel.id);
  if (!measurement) return undefined;
  const ageMs = (query.now ?? Date.now()) - Date.parse(measurement.observed_at);
  return {
    key,
    label: channel.name,
    value: measurement.value,
    unit: measurement.unit || channel.unit || "",
    displayValue: measurement.quality === "good" && Number.isFinite(measurement.value) && (!channel.unit || measurement.unit === channel.unit) && ageMs >= 0 ? formatTelemetryValue(measurement.value, measurement.unit || channel.unit) : "Unavailable",
    observedAt: measurement.observed_at,
    quality: measurement.quality,
    stale: !Number.isFinite(ageMs) || ageMs < 0 || ageMs > channel.stale_after_seconds * 1000 || measurement.quality !== "good" || (!!channel.unit && measurement.unit !== channel.unit),
  };
}

export function latestReadingByKey(data: FarmData, key: string, query: ReadingQuery = {}) {
  return readingByKey(data, latestMeasurementsByChannel(data), key, query);
}
