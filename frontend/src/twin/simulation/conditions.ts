import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { localToWorld } from "../placement/geometry";
import { displayName, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";
import type { AirResult } from "./airSolver";
import { relativeHumidity, vapourDeficit } from "./climate";
import { sampleField } from "./grid";
import type { LightResult } from "./lightSolver";
import type { Simulation } from "./useSimulation";

export type Quantity = "ppfd" | "dli" | "speed" | "temperature" | "humidity" | "vpd" | "co2";
interface QuantityDefinition { label: string; unit: string; digits: number; /** Scale starts at zero instead of the lowest value. */ fromZero: boolean; /** Smallest range worth colouring. */ minimumSpan: number; ramp: string[] }

const LIGHT = ["#1b1246", "#225a8c", "#2c9c78", "#a9c93a", "#f7b733", "#fff4cf"];
const HEAT = ["#2166ac", "#67a9cf", "#d1e5f0", "#fddbc7", "#ef8a62", "#b2182b"];
const WATER = ["#f6e8c3", "#c7eae5", "#80cdc1", "#35978f", "#01665e", "#003c30"];
export const QUANTITIES: Record<Quantity, QuantityDefinition> = {
  ppfd: { label: "Light (PPFD)", unit: "µmol/m²/s", digits: 0, fromZero: true, minimumSpan: 1, ramp: LIGHT },
  dli: { label: "Daily light (DLI)", unit: "mol/m²/day", digits: 1, fromZero: true, minimumSpan: 0.1, ramp: LIGHT },
  speed: { label: "Air speed", unit: "m/s", digits: 2, fromZero: true, minimumSpan: 0.1, ramp: LIGHT },
  temperature: { label: "Air temperature", unit: "°C", digits: 1, fromZero: false, minimumSpan: 1, ramp: HEAT },
  humidity: { label: "Relative humidity", unit: "%", digits: 0, fromZero: false, minimumSpan: 4, ramp: WATER },
  vpd: { label: "Vapour deficit (VPD)", unit: "kPa", digits: 2, fromZero: false, minimumSpan: 0.2, ramp: HEAT },
  co2: { label: "CO₂", unit: "ppm", digits: 0, fromZero: false, minimumSpan: 20, ramp: HEAT },
};
export const quantityKeys = Object.keys(QUANTITIES) as Quantity[];
export const formatQuantity = (quantity: Quantity, value: number) => `${value.toFixed(QUANTITIES[quantity].digits)} ${QUANTITIES[quantity].unit}`;
export const isLightQuantity = (quantity: Quantity) => quantity === "ppfd" || quantity === "dli";

const lightAt = ({ grid, ppfd, dli }: LightResult, quantity: Quantity, point: Vec3) => sampleField(grid, quantity === "dli" ? dli : ppfd, point);
function airAt({ grid, velocity, temperature, vapour, co2 }: AirResult, quantity: Quantity, point: Vec3): number {
  if (quantity === "speed") return Math.hypot(...[0, 1, 2].map((axis) => sampleField(grid, velocity, point, 3, axis)));
  if (quantity === "co2") return sampleField(grid, co2, point);
  const celsius = sampleField(grid, temperature, point);
  if (quantity === "temperature") return celsius;
  const density = sampleField(grid, vapour, point);
  return quantity === "humidity" ? relativeHumidity(celsius, density) : vapourDeficit(celsius, density);
}

export function conditionAt(simulation: Simulation, quantity: Quantity, point: Vec3): number | undefined {
  if (isLightQuantity(quantity)) return simulation.light && lightAt(simulation.light, quantity, point);
  return simulation.air && airAt(simulation.air, quantity, point);
}

export interface Slice { cells: number; values: Float32Array; low: number; high: number; mean: number; /** Lowest over mean, the usual evenness measure. */ uniformity: number }

/** Samples a level plane, rows running front to back in texture order. */
export function sliceConditions(simulation: Simulation, quantity: Quantity, tent: Vec3, height: number, cells = 48): Slice | undefined {
  if (!(isLightQuantity(quantity) ? simulation.light : simulation.air)) return undefined;
  const values = new Float32Array(cells * cells);
  let minimum = Infinity, maximum = -Infinity, sum = 0;
  for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
    const value = conditionAt(simulation, quantity, [((column + 0.5) / cells - 0.5) * tent[0], height, (0.5 - (row + 0.5) / cells) * tent[2]])!;
    values[row * cells + column] = value; sum += value;
    minimum = Math.min(minimum, value); maximum = Math.max(maximum, value);
  }
  const { fromZero, minimumSpan } = QUANTITIES[quantity], low = fromZero ? 0 : minimum, mean = sum / values.length;
  return { cells, values, low, high: Math.max(maximum, low + minimumSpan), mean, uniformity: mean > 0 ? minimum / mean : 0 };
}

export interface Reading { label: string; value: string }
const at = (simulation: Simulation, quantities: Quantity[], point: Vec3): Reading[] => quantities.flatMap((quantity) => {
  const value = conditionAt(simulation, quantity, point);
  return value === undefined ? [] : [{ label: QUANTITIES[quantity].label, value: formatQuantity(quantity, value) }];
});

/** Readings that come from more than one point in the air. */
const SPECIAL_INSTRUMENTS: Record<string, (simulation: Simulation, layout: TentLayout, item: LayoutItem) => Reading[]> = {
  sensor_leaf: (simulation, layout, item) => {
    const target = plantUnder(layout, item), climate = target && simulation.air?.plants[target.id];
    return climate ? [{ label: `Leaf temperature, ${displayName(target)}`, value: formatQuantity("temperature", climate.leafTemperature) }] : [];
  },
  sensor_thermal: (simulation) => {
    const leaves = Object.values(simulation.air?.plants ?? {}).map((plant) => plant.leafTemperature);
    return leaves.length ? [{ label: "Coolest to warmest leaf", value: `${Math.min(...leaves).toFixed(1)}–${formatQuantity("temperature", Math.max(...leaves))}` }] : [];
  },
  sensor_power: (simulation, layout) => simulation.air ? [{ label: "Power draw now", value: `${Math.round(electricalLoad(layout, simulation.air))} W` }] : [],
};

/** Thermostats and set points decide whether these devices draw power, which shows in what they add to the air. */
function electricalLoad(layout: TentLayout, air: AirResult): number {
  return layout.items.reduce((sum, item) => {
    const output = air.balance.devices.get(item.id), rated = Number(item.props.watts ?? 0);
    if (!output) return sum;
    if (item.kind === "heater") return sum + output.heat;
    if (item.kind === "air_conditioner") return sum + rated * -output.heat / Number(item.props.cooling);
    if (item.kind === "dehumidifier") return sum + (Number(item.props.rate) ? rated * -output.vapour * 3600 / Number(item.props.rate) : 0);
    return sum + rated * Number(item.props.output ?? item.props.speed ?? 100) / 100;
  }, 0);
}

/** What an instrument, or a plant, experiences where it stands. */
export function readingsFor(simulation: Simulation, layout: TentLayout, item: LayoutItem): Reading[] {
  const definition = definitionFor(item.kind), special = SPECIAL_INSTRUMENTS[item.kind];
  if (special) return special(simulation, layout, item);
  if (definition?.measures.length) return at(simulation, definition.measures, localToWorld(item, definition.measures.some(isLightQuantity) ? [0, 1, 0] : item.kind === "sensor_airspeed" ? [0, 0.83, 0] : [0, 0.5, 0.5]));
  if (definition?.category !== "plant") return [];
  const climate = simulation.air?.plants[item.id];
  return [
    ...at(simulation, ["ppfd", "dli"], localToWorld(item, [0, 1, 0])),
    ...(climate ? [{ label: "Air speed in canopy", value: formatQuantity("speed", climate.speed) }, { label: "Leaf temperature", value: formatQuantity("temperature", climate.leafTemperature) }, { label: "Water use", value: `${climate.transpiration.toFixed(1)} g/h` }] : []),
  ];
}

export type Fit = "low" | "good" | "high";
export interface CropFit { light?: Fit; temperature?: Fit }

/** Compares a plant's simulated light and air temperature with its crop guide. */
export function cropFit(simulation: Simulation, item: LayoutItem): CropFit {
  const guide = cropFor(item.kind)?.guide;
  if (!guide) return {};
  const dli = conditionAt(simulation, "dli", localToWorld(item, [0, 1, 0])), temperature = simulation.air?.plants[item.id]?.temperature;
  const judge = (value: number, [low, high]: [number, number]): Fit => value < low ? "low" : value > high ? "high" : "good";
  // More light than the good level is not a fault in itself, so only a shortfall is flagged.
  return { light: dli === undefined ? undefined : dli < guide.dli[0] ? "low" : "good", temperature: temperature === undefined ? undefined : judge(temperature, guide.temperature) };
}

function plantUnder(layout: TentLayout, sensor: LayoutItem): LayoutItem | undefined {
  const distance = (plant: LayoutItem) => Math.hypot(plant.position[0] - sensor.position[0], plant.position[2] - sensor.position[2]);
  return layout.items.filter((entry) => definitionFor(entry.kind)?.category === "plant" && entry.position[1] < sensor.position[1]).sort((a, b) => distance(a) - distance(b))[0];
}
