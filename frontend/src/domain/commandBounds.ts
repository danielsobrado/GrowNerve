import type { Channel } from "./model";

export function commandBounds(channel: Channel): { min: number; max: number } | undefined {
  if (channel.kind !== "command" || (channel.value_type !== "boolean" && channel.value_type !== "number")) return;
  const maximum = channel.value_type === "boolean" ? 1 : 100;
  const min = channel.safe_minimum ?? 0, max = channel.safe_maximum ?? maximum;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > maximum || min > max) return;
  if (channel.value_type === "number" && channel.unit !== "%") return;
  return { min, max };
}

export function allowedCommandValue(channel: Channel, value: boolean | number): boolean {
  const bounds = commandBounds(channel);
  if (!bounds || (channel.value_type === "boolean" ? typeof value !== "boolean" : typeof value !== "number")) return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= bounds.min && numeric <= bounds.max;
}
