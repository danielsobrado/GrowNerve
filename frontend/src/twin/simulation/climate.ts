import { isExhaust, isLamp } from "../componentCatalog";
import { cropFor, type Crop } from "../cropCatalog";
import type { LayoutItem, TentLayout } from "../tentLayout";
import { SIMULATION, type SimulationSettings } from "./config";
import { blocksFor, leafAreaOf } from "./obstacles";

const PRESSURE = 101325, VAPOUR_GAS = 461.5, KELVIN = 273.15;
export const AIR_HEAT_CAPACITY = 1206; // J/m³/K at 20 °C
const LATENT_HEAT = 2450; // J/g
const WATER_MOLAR_MASS = 18.015, AIR_MOLAR_HEAT = 29.3, MOLES_PER_M3 = 41.4;
const JOULES_PER_PAR_PHOTON = 0.22; // J/µmol, white light
const SECONDS_PER_HOUR = 3600, SATURATION_LIMIT = 0.99, MIN_AIR_SPEED = 0.03;
const ROUNDS = 8, BISECTIONS = 22, TEMPERATURE_REACH = 60, CO2_CEILING = 20000, MICROMOLES_PER_LITRE = 40900, EPSILON = 1e-6;

export const saturationPressure = (celsius: number) => 611.2 * Math.exp(17.67 * celsius / (celsius + 243.5));
/** Vapour density at saturation, g/m³. */
export const saturationDensity = (celsius: number) => saturationPressure(celsius) / (VAPOUR_GAS * (celsius + KELVIN)) * 1000;
export const relativeHumidity = (celsius: number, density: number) => Math.min(100, 100 * density / saturationDensity(celsius));
/** Temperature at which air holding `density` g/m³ of vapour starts to condense. */
export function dewPoint(celsius: number, density: number): number {
  const ratio = Math.log(Math.max(EPSILON, density) / 1000 * VAPOUR_GAS * (celsius + KELVIN) / 611.2);
  return 243.5 * ratio / (17.67 - ratio);
}
/** Coolest temperature evaporation alone can reach, °C. */
export const wetBulb = (celsius: number, density: number) => solveDecreasing((value) => AIR_HEAT_CAPACITY * (celsius - value) - LATENT_HEAT * (saturationDensity(value) - density), celsius - TEMPERATURE_REACH, celsius);
/** Air vapour pressure deficit, kPa. */
export const vapourDeficit = (celsius: number, density: number) => Math.max(0, saturationPressure(celsius) * (1 - density / saturationDensity(celsius))) / 1000;

type Physiology = Crop["physiology"];
export interface Air { temperature: number; vapour: number; co2: number }
export interface LeafState { temperature: number; /** g/s of water for the whole plant */ transpiration: number; /** µmol/s of CO₂ taken up; negative when respiring */ uptake: number }

/** Leaf energy balance with light-driven stomata. `absorbed` is the plant's photon catch in µmol/s. */
export function leafExchange(area: number, absorbed: number, speed: number, air: Air, { photosynthesisMax, conductance: conductanceDay }: Physiology): LeafState {
  const { climate } = SIMULATION;
  if (area <= 0) return { temperature: air.temperature, transpiration: 0, uptake: 0 };
  const light = absorbed / area;
  const forced = Math.sqrt(Math.max(MIN_AIR_SPEED, speed) / climate.leafWidth);
  const heatConductance = 1.4 * 0.135 * forced, vapourBoundary = 1.4 * 0.147 * forced;
  const open = light / (light + climate.conductanceHalfLight), stomata = conductanceDay * (climate.conductanceNightShare + (1 - climate.conductanceNightShare) * open);
  const conductance = stomata * vapourBoundary / (stomata + vapourBoundary);
  const vapourPressure = air.vapour / 1000 * VAPOUR_GAS * (air.temperature + KELVIN);
  const heat = light * JOULES_PER_PAR_PHOTON;
  let temperature = air.temperature, evaporation = 0;
  for (let i = 0; i < 12; i++) {
    evaporation = Math.max(0, conductance * (saturationPressure(temperature) - vapourPressure) / PRESSURE) * WATER_MOLAR_MASS;
    const target = air.temperature + (heat - evaporation * LATENT_HEAT) / (2 * heatConductance * AIR_MOLAR_HEAT);
    temperature += (target - temperature) * 0.4;
  }
  const gross = photosynthesisMax * light / (light + climate.photosynthesisHalfLight) * air.co2 / (air.co2 + climate.photosynthesisHalfCo2);
  return { temperature, transpiration: evaporation * area, uptake: (gross - climate.respiration) * area };
}

export interface Exchange {
  /** m³/s drawn out by exhaust fans, and the total including leaks. */
  exhaust: number; ventilation: number;
  /** Heat lost through the fabric per degree, W/K. */
  wallLoss: number;
}

export function exchangeFor(layout: TentLayout): Exchange {
  const [width, height, depth] = layout.tent, volume = width * height * depth, area = 2 * (width * height + depth * height + width * depth);
  const exhaust = layout.items.filter((item) => isExhaust(item.kind)).reduce((sum, item) => sum + Number(item.props.airflow) * Number(item.props.speed) / 100 / SECONDS_PER_HOUR, 0);
  return { exhaust, ventilation: exhaust + volume * SIMULATION.climate.leakage * (layout.calibration?.leakage ?? 1) / SECONDS_PER_HOUR, wallLoss: area * SIMULATION.climate.wallHeatTransfer * (layout.calibration?.wallLoss ?? 1) };
}

/** What one device adds to the air: W of heat, g/s of water vapour and µmol/s of CO₂. Negative values remove. `power` is the electricity it draws, W. */
export interface DeviceOutput { heat: number; vapour: number; co2: number; power: number }

/** Share of full power from a proportional controller, 0 at the set point and 1 a full band beyond it. */
const demand = (error: number, band: number) => Math.max(0, Math.min(1, error / band));

/** A cold coil cools the air passing over it and condenses whatever vapour it cannot hold at coil temperature. */
function coolingCoil(capacity: number, air: Air): Pick<DeviceOutput, "heat" | "vapour"> {
  const { coilTemperature } = SIMULATION.climate;
  const sensible = AIR_HEAT_CAPACITY * Math.max(1, air.temperature - coilTemperature), condensed = Math.max(0, air.vapour - saturationDensity(coilTemperature));
  const flow = capacity / (sensible + LATENT_HEAT * condensed);
  return { heat: -flow * sensible, vapour: -flow * condensed };
}

export function deviceOutput(item: LayoutItem, settings: SimulationSettings, air: Air): DeviceOutput | undefined {
  const { controlBand, padEffectiveness } = SIMULATION.climate, setpoint = Number(item.props.setpoint), rate = Number(item.props.rate ?? 0);
  const watts = Number(item.props.watts ?? 0) * Number(item.props.output ?? item.props.speed ?? 100) / 100;
  switch (item.kind) {
    case "heater": { const heat = watts * demand(setpoint - air.temperature, controlBand.temperature); return { heat, vapour: 0, co2: 0, power: heat }; }
    case "radiator": return { heat: Number(item.props.heating) * demand(setpoint - air.temperature, controlBand.temperature), vapour: 0, co2: 0, power: 0 };
    // The compressor rejects its heat outside the tent.
    case "air_conditioner": { const duty = demand(air.temperature - setpoint, controlBand.temperature); return { ...coolingCoil(Number(item.props.cooling) * duty, air), co2: 0, power: watts * duty }; }
    case "evaporative_cooler": {
      const duty = demand(air.temperature - setpoint, controlBand.temperature), flow = Number(item.props.airflow) / SECONDS_PER_HOUR * duty;
      const added = flow * padEffectiveness * Math.max(0, saturationDensity(wetBulb(air.temperature, air.vapour)) - air.vapour);
      return { heat: watts * duty - latentCooling(added), vapour: added, co2: 0, power: watts * duty };
    }
    case "dehumidifier": {
      const duty = demand(relativeHumidity(air.temperature, air.vapour) - setpoint, controlBand.humidity), removed = rate / SECONDS_PER_HOUR * duty;
      // Condensing returns the latent heat to the air.
      return { heat: watts * duty + latentCooling(removed), vapour: -removed, co2: 0, power: watts * duty };
    }
    case "co2_injector": return { heat: 0, vapour: 0, co2: rate * MICROMOLES_PER_LITRE / SECONDS_PER_HOUR * demand(setpoint - air.co2, controlBand.co2), power: 0 };
  }
  if (item.kind.startsWith("humidifier_") || item.kind === "mister") { const added = rate / SECONDS_PER_HOUR; return { heat: watts - latentCooling(added), vapour: added, co2: 0, power: watts }; }
  if (watts <= 0 || (isLamp(item.kind) && !settings.lightsOn)) return undefined;
  return { heat: watts, vapour: 0, co2: 0, power: watts };
}

export const roomAir = (settings: SimulationSettings): Air => ({ temperature: settings.roomTemperature, vapour: saturationDensity(settings.roomTemperature) * settings.roomHumidity / 100, co2: settings.roomCo2 });

export interface ClimateBalance { air: Air; /** g/h */ transpiration: number; condensing: boolean; /** Output of every working device at this balance. */ devices: Map<string, DeviceOutput>; /** Exchange of each plant's leaves at this balance. */ leaves: Map<string, LeafState> }

/** Root of a decreasing function between two bounds. */
function solveDecreasing(balance: (value: number) => number, low: number, high: number): number {
  for (let i = 0; i < BISECTIONS; i++) { const middle = (low + high) / 2; if (balance(middle) > 0) low = middle; else high = middle; }
  return (low + high) / 2;
}

/** A plant short of water closes its stomata, which slows water use and growth alike. */
const underStress = (traits: Physiology, share: number): Physiology => ({ ...traits, photosynthesisMax: traits.photosynthesisMax * share, conductance: traits.conductance * share });

/** Steady averages for the whole tent, where every source equals ventilation and wall losses. `vigour` is the share of full leaf activity water allows each plant. */
export function balanceClimate(layout: TentLayout, settings: SimulationSettings, absorbed: Record<string, number>, plantSpeed: (id: string) => number, vigour: (id: string) => number = () => 1): ClimateBalance {
  const room = roomAir(settings), { ventilation, wallLoss } = exchangeFor(layout), physiology = new Map(layout.items.map((item) => [item.id, cropFor(item.kind)?.physiology]));
  const plants = blocksFor(layout.items).filter((block) => block.kind === "leaf").map((block) => ({ id: block.id, area: leafAreaOf(block), traits: underStress(physiology.get(block.id)!, vigour(block.id)) }));
  const leafOf = (plant: typeof plants[number], air: Air) => leafExchange(plant.area, absorbed[plant.id] ?? 0, plantSpeed(plant.id), air, plant.traits);
  const totals = (air: Air) => {
    const total = { heat: 0, vapour: 0, co2: 0, transpiration: 0 };
    for (const item of layout.items) { const output = deviceOutput(item, settings, air); if (output) { total.heat += output.heat; total.vapour += output.vapour; total.co2 += output.co2; } }
    for (const plant of plants) { const leaf = leafOf(plant, air); total.heat -= latentCooling(leaf.transpiration); total.vapour += leaf.transpiration; total.co2 -= leaf.uptake; total.transpiration += leaf.transpiration; }
    return total;
  };
  const air = { ...room };
  let condensing = false;
  // Each quantity falls as it rises above the room, so solving them in turn always converges on one balance.
  for (let round = 0; round < ROUNDS; round++) {
    air.temperature = solveDecreasing((temperature) => totals({ ...air, temperature }).heat - (wallLoss + ventilation * AIR_HEAT_CAPACITY) * (temperature - room.temperature), room.temperature - TEMPERATURE_REACH, room.temperature + TEMPERATURE_REACH);
    const limit = saturationDensity(air.temperature) * SATURATION_LIMIT, wetness = (vapour: number) => totals({ ...air, vapour }).vapour - ventilation * (vapour - room.vapour);
    condensing = wetness(limit) > 0;
    air.vapour = condensing ? limit : solveDecreasing(wetness, 0, limit);
    air.co2 = solveDecreasing((co2) => totals({ ...air, co2 }).co2 - ventilation * MOLES_PER_M3 * (co2 - room.co2), 0, CO2_CEILING);
  }
  const devices = new Map(layout.items.flatMap((item) => { const output = deviceOutput(item, settings, air); return output ? [[item.id, output] as const] : []; }));
  return { air, transpiration: totals(air).transpiration * SECONDS_PER_HOUR, condensing, devices, leaves: new Map(plants.map((plant) => [plant.id, leafOf(plant, air)])) };
}

/** Cooling of the air that comes with evaporating `grams` per second, W. */
export const latentCooling = (grams: number) => grams * LATENT_HEAT;
/** Mole fraction change in ppm for `micromoles` spread through `volume` m³. */
export const co2Change = (micromoles: number, volume: number) => micromoles / (volume * MOLES_PER_M3);
