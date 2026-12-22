import type { FarmData } from "../../domain/model";
import type { Calibration } from "../layoutExtras";
import { PLANNING } from "../planning/config";
import { balanceClimate, relativeHumidity } from "../simulation/climate";
import { conditionAt, instrumentPoint, isLightQuantity, type Quantity } from "../simulation/conditions";
import type { SimulationSettings } from "../simulation/config";
import type { Simulation } from "../simulation/useSimulation";
import { displayName, type LayoutItem, type TentLayout } from "../tentLayout";
import { channelsFor, quantityOf } from "./links";

export interface Comparison { item: LayoutItem; name: string; channelId: string; quantity: Quantity; measured: number; simulated: number; samples: number }

/** Averages each linked instrument's recent good readings and sets them beside the model's value at the same spot. */
export function compareSensors(layout: TentLayout, data: FarmData, simulation: Simulation, now = Date.now()): Comparison[] {
  const since = now - PLANNING.compare.windowMinutes * 60_000;
  return layout.items.flatMap((item) => channelsFor(data, item).flatMap((channel): Comparison[] => {
    const quantity = quantityOf(channel);
    if (!quantity) return [];
    const values = data.measurements.filter((sample) => { const at = Date.parse(sample.observed_at); return sample.channel_id === channel.id && sample.quality === "good" && sample.unit === channel.unit && Number.isFinite(sample.value) && at >= since && at <= now; }).map((sample) => sample.value);
    const simulated = conditionAt(simulation, quantity, instrumentPoint(item, isLightQuantity(quantity)));
    if (!values.length || simulated === undefined) return [];
    return [{ item, name: displayName(item), channelId: channel.id, quantity, measured: values.reduce((sum, value) => sum + value, 0) / values.length, simulated, samples: values.length }];
  }));
}

const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; };
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

const CLIMATE = ["temperature", "humidity", "co2"] as const;
type ClimateQuantity = typeof CLIMATE[number];
type Averages = Partial<Record<ClimateQuantity, number>>;
export interface Fit { calibration: Calibration; /** Typical error in units of the tolerance, before and after. One is as good as the tolerance. */ before: number; after: number; /** Whether air leaks and wall losses explain the climate readings. When they do not, both factors stay as they were. */ climate: "explained" | "unexplained" | "unread"; light: boolean }

const STEPS = [0.6, 0.25, 0.1, 0.03], DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Finds the light, air-leak and wall-loss factors that bring the model closest to the readings. The two climate factors
 * are pulled gently towards the current model, so a single thermometer cannot push them to extremes.
 */
export function fitCalibration(layout: TentLayout, settings: SimulationSettings, simulation: Simulation, comparisons: Comparison[], now = new Date().toISOString()): Fit | undefined {
  const { limit, prior, tolerance } = PLANNING.compare, air = simulation.air, current = layout.calibration ?? { light: 1, leakage: 1, wallLoss: 1 };
  const clamp = (value: number) => Math.min(limit, Math.max(1 / limit, value));
  const lamps = comparisons.filter((entry) => isLightQuantity(entry.quantity) && entry.simulated > 0 && entry.measured > 0);
  const light = lamps.length ? clamp(current.light * median(lamps.map((entry) => entry.measured / entry.simulated))) : current.light;
  const targets: Averages = {};
  if (air) {
    const inside: Record<ClimateQuantity, number> = { temperature: air.balance.air.temperature, humidity: relativeHumidity(air.balance.air.temperature, air.balance.air.vapour), co2: air.balance.air.co2 };
    // An instrument sees its own corner; its distance from the tent average is taken from the model.
    for (const quantity of CLIMATE) { const seen = comparisons.filter((entry) => entry.quantity === quantity); if (seen.length) targets[quantity] = mean(seen.map((entry) => entry.measured - entry.simulated)) + inside[quantity]; }
  }
  const known = CLIMATE.filter((quantity) => targets[quantity] !== undefined);
  if (!known.length && !lamps.length) return undefined;
  const absorbed = Object.fromEntries(Object.entries(simulation.light?.absorbed ?? {}).map(([id, value]) => [id, value * light / current.light]));
  const error = (leakage: number, wallLoss: number, used = absorbed) => {
    const { air: state } = balanceClimate({ ...layout, calibration: { light, leakage, wallLoss, fittedAt: now } }, settings, used, (id) => air?.plants[id]?.speed ?? PLANNING.leafAirSpeed);
    const result: Record<ClimateQuantity, number> = { temperature: state.temperature, humidity: relativeHumidity(state.temperature, state.vapour), co2: state.co2 };
    return known.reduce((sum, quantity) => sum + ((result[quantity] - targets[quantity]!) / tolerance[quantity]) ** 2, 0) / Math.max(1, known.length);
  };
  let point = [Math.log(current.leakage), Math.log(current.wallLoss)];
  if (known.length) {
    const cost = ([a, b]: number[]) => error(Math.exp(a), Math.exp(b)) + prior * ((a - Math.log(current.leakage)) ** 2 + (b - Math.log(current.wallLoss)) ** 2);
    let best = cost(point);
    for (const step of STEPS) for (let improved = true; improved;) {
      improved = false;
      for (const [da, db] of DIRECTIONS) {
        const next = [point[0] + da * step, point[1] + db * step];
        if (next.some((value) => Math.abs(value) > Math.log(limit))) continue;
        const value = cost(next);
        if (value < best - 1e-9) { best = value; point = next; improved = true; }
      }
    }
  }
  const [leakage, wallLoss] = point.map(Math.exp), before = Math.sqrt(error(current.leakage, current.wallLoss, simulation.light?.absorbed ?? {})), after = Math.sqrt(error(leakage, wallLoss));
  // A large change that hardly helps means something else is wrong, such as the room settings or a sensor.
  const climate = !known.length ? "unread" : after <= 1 || after <= before * PLANNING.compare.worthwhile ? "explained" : "unexplained";
  const factors = climate === "explained" ? { leakage, wallLoss } : { leakage: current.leakage, wallLoss: current.wallLoss };
  return { calibration: { light, ...factors, fittedAt: now }, climate, light: lamps.length > 0, before, after };
}
