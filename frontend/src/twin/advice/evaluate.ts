import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { localToWorld } from "../placement/geometry";
import { PLANNING } from "../planning/config";
import { simulateDays, type Timeline } from "../planning/timeline";
import { AirSolver, type AirResult } from "../simulation/airSolver";
import { relativeHumidity } from "../simulation/climate";
import { SIMULATION, type SimulationSettings } from "../simulation/config";
import { sampleField } from "../simulation/grid";
import { LightSolver, type LightResult } from "../simulation/lightSolver";
import type { LayoutItem, TentLayout } from "../tentLayout";

/** How well a layout serves its plants. Plants are named by id. */
export interface Evaluation {
  plants: number; dim: string[]; still: string[]; hot: string[]; cold: string[]; dry: string[];
  /** Mean daily light, and the lowest plant's light as a share of its crop's minimum. */
  light: number; worstLight: number; /** Air speed at the calmest plant, m/s. */ calmest: number; temperature: number; humidity: number; co2: number; condensing: boolean;
  kwhPerDay: number; timeline: Timeline;
}

export interface Solved { light: LightResult; air: AirResult }

function traceLight(layout: TentLayout, settings: SimulationSettings): LightResult {
  const tracer = new LightSolver(layout, settings, PLANNING.lightScale);
  while (!tracer.done) tracer.runBatch();
  return tracer.result();
}

/** Coarse light and air with every lamp on. Light that is already known can be passed in. */
export function solve(layout: TentLayout, settings: SimulationSettings, known?: LightResult): Solved {
  const lit = { ...settings, lightsOn: true }, light = known ?? traceLight(layout, lit), flow = new AirSolver(layout, lit, light.absorbed, PLANNING.advice.airScale);
  flow.run(PLANNING.advice.airSteps);
  return { light, air: flow.result() };
}

const plantsOf = (layout: TentLayout) => layout.items.filter((item) => definitionFor(item.kind)?.category === "plant");
export const plantLight = ({ grid, dli }: LightResult, item: LayoutItem) => sampleField(grid, dli, localToWorld(item, [0, 1, 0]));

export function evaluate(layout: TentLayout, settings: SimulationSettings, { light, air }: Solved): Evaluation {
  const plants = plantsOf(layout), timeline = simulateDays(layout, settings, light.absorbed, (id) => air.plants[id]?.speed ?? PLANNING.leafAirSpeed);
  const lights = plants.map((item) => ({ id: item.id, dli: plantLight(light, item), need: cropFor(item.kind)!.guide.dli[0] }));
  const warmth = (match: (temperature: number, [low, high]: [number, number]) => boolean) => plants.filter((item) => { const climate = air.plants[item.id]; return climate && match(climate.temperature, cropFor(item.kind)!.guide.temperature); }).map((item) => item.id);
  const dryStores = new Set(timeline.stores.filter((store) => store.kind === "medium" && store.low < PLANNING.advice.dryShare).map((store) => store.id));
  const under = (item: LayoutItem): boolean => { const parent = layout.items.find((entry) => entry.id === item.parentId); return Boolean(parent && (dryStores.has(parent.id) || under(parent))); };
  const { temperature, vapour, co2 } = air.balance.air, speeds = Object.values(air.plants).map((plant) => plant.speed);
  return {
    plants: plants.length, dim: lights.filter(({ dli, need }) => dli < need).map(({ id }) => id), still: plants.filter((item) => (air.plants[item.id]?.speed ?? Infinity) < SIMULATION.air.stillSpeed).map((item) => item.id),
    hot: warmth((value, [, high]) => value > high), cold: warmth((value, [low]) => value < low), dry: plants.filter(under).map((item) => item.id),
    light: lights.length ? lights.reduce((sum, { dli }) => sum + dli, 0) / lights.length : 0, worstLight: lights.length ? Math.min(...lights.map(({ dli, need }) => dli / need)) : 0,
    calmest: speeds.length ? Math.min(...speeds) : 0, temperature, humidity: relativeHumidity(temperature, vapour), co2, condensing: air.balance.condensing, kwhPerDay: timeline.kwhPerDay, timeline,
  };
}

/** Lower is better. Each problem counts by the share of plants it touches; energy breaks ties. */
export function penalty(result: Evaluation, layout: TentLayout, { light, air }: Solved): number {
  const { weights } = PLANNING.advice, plants = plantsOf(layout), count = Math.max(1, plants.length);
  // Partial progress counts too, so a change that helps without fully solving a problem still ranks.
  const shortfall = plants.reduce((sum, item) => sum + Math.max(0, 1 - plantLight(light, item) / cropFor(item.kind)!.guide.dli[0]), 0) + result.dim.length;
  const calm = plants.reduce((sum, item) => sum + Math.max(0, 1 - (air.plants[item.id]?.speed ?? 0) / SIMULATION.air.stillSpeed), 0) + result.still.length;
  const discomfort = plants.reduce((sum, item) => { const [low, high] = cropFor(item.kind)!.guide.temperature, value = air.plants[item.id]?.temperature ?? low; return sum + Math.min(1, Math.max(0, low - value, value - high) / 5); }, 0) + result.hot.length + result.cold.length;
  return (weights.light * shortfall + weights.still * calm + weights.temperature * discomfort) / (2 * count) + (result.condensing ? weights.condensation : 0) + weights.energy * result.kwhPerDay;
}
