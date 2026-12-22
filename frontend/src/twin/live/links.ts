import { z } from "zod";
import source from "../../config/live-channels.json";
import type { Channel, Device, FarmData, Measurement } from "../../domain/model";
import { usableMeasurement } from "../../domain/diagnostics";
import { cropCode } from "../cropCatalog";
import { definitionFor, isLamp, type ComponentDefinition } from "../componentCatalog";
import { conditionAt, instrumentPoint, isLightQuantity, type Quantity } from "../simulation/conditions";
import type { Simulation } from "../simulation/useSimulation";
import { formatTelemetryValue } from "../telemetry";
import type { ItemLink } from "../layoutExtras";
import type { LayoutItem, TentLayout } from "../tentLayout";

const rule = z.object({ units: z.array(z.string()).min(1), words: z.array(z.string()).min(1) }).strict();
const config = z.object({ version: z.literal(1), quantities: z.record(z.string(), rule), waterWords: z.array(z.string()).min(1), waterKinds: z.record(z.string(), z.array(z.string()).min(1)) }).strict().parse(source);

const named = (channel: Channel, words: string[]) => { const text = `${channel.key} ${channel.name}`.toLowerCase(); return words.some((word) => text.includes(word)); };
const isWater = (channel: Channel) => channel.entity_type === "reservoir" || named(channel, config.waterWords);

/** The simulated quantity a channel measures in the air or light around it, judged by its unit and name. */
export function quantityOf(channel: Channel): Quantity | undefined {
  if (channel.kind !== "measurement" || isWater(channel)) return undefined;
  return Object.entries(config.quantities).find(([, { units, words }]) => units.includes(channel.unit ?? "") && named(channel, words))?.[0] as Quantity | undefined;
}

export interface LinkTarget extends ItemLink { name: string }
const measures = (data: FarmData, device: Device) => data.channels.some((channel) => channel.device_id === device.id && channel.kind === "measurement");
const obeys = (data: FarmData, device: Device) => data.channels.some((channel) => channel.device_id === device.id && channel.kind === "command");
const holdsWater = ({ category, properties }: ComponentDefinition) => category === "container" && properties.some((spec) => spec.key === "fill") && !properties.some((spec) => spec.key === "medium");

/** Farm records that this kind of object can stand for. */
export function linkTargets(data: FarmData, kind: string): LinkTarget[] {
  const definition = definitionFor(kind);
  if (!definition) return [];
  const devices = (match: (device: Device) => boolean): LinkTarget[] => data.devices.filter(match).map(({ id, name }) => ({ type: "device", id, name }));
  if (definition.category === "plant") return data.plant_positions.map(({ id, code }) => ({ type: "plant_position", id, name: code }));
  if (holdsWater(definition)) return data.reservoirs.map(({ id, name }) => ({ type: "reservoir", id, name }));
  if (isLamp(kind)) return devices((device) => device.type === "light");
  if (kind === "air_pump") return devices((device) => device.type === "air_pump");
  if (definition.category === "air") return devices((device) => device.type === "fan");
  if (definition.category === "sensor") return devices((device) => measures(data, device));
  if (definition.category === "controller") return devices((device) => device.type === "controller");
  if (definition.category === "climate" || definition.category === "irrigation") return devices((device) => obeys(data, device) && device.type !== "light");
  return [];
}

/** A plant matches a position only when that position's grow cycle is the same crop. */
const sameCrop = (data: FarmData, kind: string, positionId: string) => {
  const cycle = data.grow_cycles.find((entry) => entry.id === data.plant_positions.find((position) => position.id === positionId)?.grow_cycle_id);
  return data.crops.find((crop) => crop.id === cycle?.crop_id)?.code === cropCode(kind);
};
/** Heaters, pumps and the like share no device type with the farm, so guessing would mislink them. */
const GUESSABLE = new Set(["lighting", "air", "container", "sensor", "controller", "plant"]);

/** Links unlinked objects to the next free record that clearly matches. Each instrument gets readings that no other one shows. */
export function linkMatching(layout: TentLayout, data: FarmData): { layout: TentLayout; linked: number } {
  const isSensor = (item: LayoutItem) => definitionFor(item.kind)?.category === "sensor", key = (link: ItemLink) => `${link.type}/${link.id}`;
  const taken = new Set(layout.items.flatMap((item) => item.link && !isSensor(item) ? [key(item.link)] : [])), shown = new Set(layout.items.filter((item) => item.link).flatMap((item) => channelsFor(data, item).map((channel) => channel.id)));
  let linked = 0;
  const items = layout.items.map((item): LayoutItem => {
    const category = definitionFor(item.kind)?.category;
    if (item.link || !category || !GUESSABLE.has(category)) return item;
    const fresh = (target: LinkTarget) => { const channels = channelsFor(data, { ...item, link: target }); return channels.length > 0 && channels.every((channel) => !shown.has(channel.id)); };
    const target = linkTargets(data, item.kind).find((option) => isSensor(item) ? fresh(option) : !taken.has(key(option)) && (option.type !== "plant_position" || sameCrop(data, item.kind, option.id)));
    if (!target) return item;
    const result = { ...item, link: { type: target.type, id: target.id } };
    if (isSensor(item)) channelsFor(data, result).forEach((channel) => shown.add(channel.id)); else taken.add(key(target));
    linked++;
    return result;
  });
  return { layout: linked ? { ...layout, items } : layout, linked };
}

/** Measurement channels of a linked record that this object would show. */
export function channelsFor(data: FarmData, item: LayoutItem): Channel[] {
  const { link, kind } = item;
  if (!link) return [];
  const own = data.channels.filter((channel) => channel.kind === "measurement" && (link.type === "device" ? channel.device_id === link.id : channel.entity_type === link.type && channel.entity_id === link.id));
  if (link.type !== "device" || definitionFor(kind)?.category !== "sensor") return own;
  const waterUnits = config.waterKinds[kind];
  if (waterUnits) return own.filter((channel) => isWater(channel) && waterUnits.includes(channel.unit ?? ""));
  const measured: readonly Quantity[] = definitionFor(kind)?.measures ?? [];
  if (!measured.length) return own.filter((channel) => !isWater(channel) && !quantityOf(channel));
  return own.filter((channel) => { const quantity = quantityOf(channel); return quantity !== undefined && measured.includes(quantity); });
}

export interface LiveReading { channelId: string; label: string; value: number; text: string; fresh: boolean; observedAt: string; quantity?: Quantity; /** The model's value where the object stands. */ simulated?: number }

export function liveReadings(data: FarmData, latest: Map<string, Measurement>, item: LayoutItem, simulation: Simulation, now = Date.now()): LiveReading[] {
  return channelsFor(data, item).flatMap((channel): LiveReading[] => {
    const sample = latest.get(channel.id), quantity = quantityOf(channel);
    if (!sample || !Number.isFinite(sample.value)) return [];
    return [{
      channelId: channel.id, label: channel.name, value: sample.value, text: formatTelemetryValue(sample.value, sample.unit), fresh: usableMeasurement(sample, channel, now), observedAt: sample.observed_at, quantity,
      simulated: quantity && conditionAt(simulation, quantity, instrumentPoint(item, isLightQuantity(quantity))),
    }];
  });
}

const RUNNING_KEYS = ["output", "speed"] as const;
/** The layout with lamps, fans and tanks set to what their linked records report. Offline equipment keeps its designed setting. */
export function followEquipment(layout: TentLayout, data: FarmData): TentLayout {
  const items = layout.items.map((item): LayoutItem => {
    if (item.link?.type === "reservoir" && "fill" in item.props) {
      const reservoir = data.reservoirs.find((entry) => entry.id === item.link?.id);
      return reservoir ? { ...item, props: { ...item.props, fill: Math.max(0, Math.min(100, reservoir.level_percent)) } } : item;
    }
    const device = item.link?.type === "device" ? data.devices.find((entry) => entry.id === item.link?.id) : undefined, key = RUNNING_KEYS.find((name) => name in item.props);
    if (!device?.online || !key || (device.state === undefined && device.output_percent === undefined)) return item;
    const level = device.state === false ? 0 : device.output_percent ?? Number(item.props[key]);
    return { ...item, props: { ...item.props, [key]: Math.max(0, Math.min(100, level)) } };
  });
  return items.every((item, index) => item === layout.items[index]) ? layout : { ...layout, items };
}
