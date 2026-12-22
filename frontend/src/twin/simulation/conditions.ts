import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { localToWorld } from "../placement/geometry";
import { descendantIds, displayName, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";
import type { AirResult, PlantClimate } from "./airSolver";
import { dewPoint, exchangeFor, relativeHumidity, vapourDeficit } from "./climate";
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

type Instrument = (simulation: Simulation, layout: TentLayout, item: LayoutItem) => Reading[];
/** An instrument that reports on one plant, once the air around it is solved. */
const onPlant = (find: (layout: TentLayout, item: LayoutItem) => LayoutItem | undefined, label: string, value: (climate: PlantClimate) => string): Instrument => (simulation, layout, item) => {
  const target = find(layout, item), climate = target && simulation.air?.plants[target.id];
  return climate ? [{ label: `${label}, ${displayName(target)}`, value: value(climate) }] : [];
};
const perHour = (grams: number) => `${grams.toFixed(1)} g/h`;
const dewPointAt = ({ grid, temperature, vapour }: AirResult, point: Vec3) => dewPoint(sampleField(grid, temperature, point), sampleField(grid, vapour, point));

/** Readings that come from more than one point in the air, or from another object. */
const SPECIAL_INSTRUMENTS: Record<string, Instrument> = {
  sensor_leaf: onPlant(plantUnder, "Leaf temperature", (climate) => formatQuantity("temperature", climate.leafTemperature)),
  sensor_sapflow: onPlant(nearestPlant, "Sap flow", (climate) => perHour(climate.transpiration)),
  sensor_gasexchange: onPlant(nearestPlant, "CO₂ uptake", (climate) => `${climate.uptake.toFixed(1)} µmol/s`),
  sensor_canopy: (_, layout, item) => {
    const target = plantUnder(layout, item), gap = target && item.position[1] - target.position[1] - target.size[1];
    return target && gap! > 0 ? [{ label: `Gap to ${displayName(target)}`, value: `${Math.round(gap! * 100)} cm` }] : [];
  },
  sensor_dewpoint: ({ air }, _, item) => air ? [{ label: "Dew point", value: formatQuantity("temperature", dewPointAt(air, item.position)) }] : [],
  // Leaves get wet when they are cooler than the dew point of the air around them.
  sensor_wetness: ({ air }, layout, item) => {
    if (!air) return [];
    const target = nearestPlant(layout, item), surface = (target && air.plants[target.id]?.leafTemperature) ?? conditionAt({ air, running: false }, "temperature", item.position)!;
    const margin = surface - dewPointAt(air, item.position);
    return [{ label: "Leaf surface", value: margin > 0 ? `Dry, ${margin.toFixed(1)} °C above dew point` : "Wet, below dew point" }];
  },
  sensor_duct: ({ air }, layout) => air ? [{ label: "Air drawn out", value: `${Math.round(exchangeFor(layout).exhaust * 3600)} m³/h` }] : [],
  sensor_scale: ({ air }, layout, item) => {
    const carried = [...descendantIds(layout.items, item.id)].flatMap((id) => air?.plants[id] ?? []);
    return carried.length ? [{ label: "Weight lost to water use", value: perHour(carried.reduce((sum, plant) => sum + plant.transpiration, 0)) }] : [];
  },
  sensor_level: (_, layout, item) => {
    const tank = layout.items.find((entry) => entry.id === item.parentId), { volume, fill } = tank?.props ?? {};
    return volume !== undefined && fill !== undefined ? [{ label: `Water in ${displayName(tank!)}`, value: `${(Number(volume) * Number(fill) / 100).toFixed(0)} L, ${fill} %` }] : [];
  },
  sensor_soil: ({ timeline }, _, item) => { const moisture = timeline?.stores.find((store) => store.id === item.parentId)?.moisture; return moisture ? [{ label: "Soil moisture over a day", value: `${moisture.map((share) => Math.round(share * 100)).join("–")} %` }] : []; },
  sensor_tensiometer: ({ timeline }, _, item) => { const tension = timeline?.stores.find((store) => store.id === item.parentId)?.tension; return tension ? [{ label: "Soil tension over a day", value: `${tension.map((value) => Math.round(value)).join("–")} kPa` }] : []; },
  sensor_thermal: (simulation) => {
    const leaves = Object.values(simulation.air?.plants ?? {}).map((plant) => plant.leafTemperature);
    return leaves.length ? [{ label: "Coolest to warmest leaf", value: `${Math.min(...leaves).toFixed(1)}–${formatQuantity("temperature", Math.max(...leaves))}` }] : [];
  },
  sensor_power: ({ air }) => air ? [{ label: "Power draw now", value: `${Math.round([...air.balance.devices.values()].reduce((sum, { power }) => sum + power, 0))} W` }] : [],
};

/** Where an instrument senses: its top for light, its front for air. */
export const instrumentPoint = (item: LayoutItem, light: boolean): Vec3 => localToWorld(item, light ? [0, 1, 0] : item.kind === "sensor_airspeed" ? [0, 0.83, 0] : [0, 0.5, 0.5]);

/** What an instrument, or a plant, experiences where it stands. */
export function readingsFor(simulation: Simulation, layout: TentLayout, item: LayoutItem): Reading[] {
  const definition = definitionFor(item.kind), special = SPECIAL_INSTRUMENTS[item.kind];
  if (special) return special(simulation, layout, item);
  if (definition?.measures.length) return at(simulation, definition.measures, instrumentPoint(item, definition.measures.some(isLightQuantity)));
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

function nearestPlant(layout: TentLayout, sensor: LayoutItem): LayoutItem | undefined {
  const distance = (plant: LayoutItem) => Math.hypot(plant.position[0] - sensor.position[0], plant.position[2] - sensor.position[2]);
  return layout.items.filter((entry) => definitionFor(entry.kind)?.category === "plant").sort((a, b) => distance(a) - distance(b))[0];
}
function plantUnder(layout: TentLayout, sensor: LayoutItem): LayoutItem | undefined {
  return nearestPlant({ ...layout, items: layout.items.filter((entry) => entry.position[1] < sensor.position[1]) }, sensor);
}
