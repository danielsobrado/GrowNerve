import type { LayoutItem, TentLayout } from "../tentLayout";
import { SIMULATION, type SimulationSettings } from "./config";
import { blocksFor, blockVolume } from "./obstacles";

const PRESSURE = 101325, VAPOUR_GAS = 461.5, KELVIN = 273.15;
export const AIR_HEAT_CAPACITY = 1206; // J/m³/K at 20 °C
const LATENT_HEAT = 2450; // J/g
const WATER_MOLAR_MASS = 18.015, AIR_MOLAR_HEAT = 29.3, MOLES_PER_M3 = 41.4;
const JOULES_PER_PAR_PHOTON = 0.22; // J/µmol, white light
const SECONDS_PER_HOUR = 3600, SATURATION_LIMIT = 0.99, MIN_AIR_SPEED = 0.03;
const ITERATIONS = 80, RELAXATION = 0.35;

export const saturationPressure = (celsius: number) => 611.2 * Math.exp(17.67 * celsius / (celsius + 243.5));
/** Vapour density at saturation, g/m³. */
export const saturationDensity = (celsius: number) => saturationPressure(celsius) / (VAPOUR_GAS * (celsius + KELVIN)) * 1000;
export const relativeHumidity = (celsius: number, density: number) => Math.min(100, 100 * density / saturationDensity(celsius));
/** Air vapour pressure deficit, kPa. */
export const vapourDeficit = (celsius: number, density: number) => Math.max(0, saturationPressure(celsius) * (1 - density / saturationDensity(celsius))) / 1000;

export interface Air { temperature: number; vapour: number; co2: number }
export interface LeafState { temperature: number; /** g/s of water for the whole plant */ transpiration: number; /** µmol/s of CO₂ taken up; negative when respiring */ uptake: number }

export const leafArea = (volume: number) => volume * SIMULATION.light.leafAreaDensity;

/** Leaf energy balance with light-driven stomata. `absorbed` is the plant's photon catch in µmol/s. */
export function leafExchange(area: number, absorbed: number, speed: number, air: Air): LeafState {
  const { climate } = SIMULATION;
  if (area <= 0) return { temperature: air.temperature, transpiration: 0, uptake: 0 };
  const light = absorbed / area;
  const forced = Math.sqrt(Math.max(MIN_AIR_SPEED, speed) / climate.leafWidth);
  const heatConductance = 1.4 * 0.135 * forced, vapourBoundary = 1.4 * 0.147 * forced;
  const stomata = climate.conductanceNight + (climate.conductanceDay - climate.conductanceNight) * light / (light + climate.conductanceHalfLight);
  const conductance = stomata * vapourBoundary / (stomata + vapourBoundary);
  const vapourPressure = air.vapour / 1000 * VAPOUR_GAS * (air.temperature + KELVIN);
  const heat = light * JOULES_PER_PAR_PHOTON;
  let temperature = air.temperature, evaporation = 0;
  for (let i = 0; i < 12; i++) {
    evaporation = Math.max(0, conductance * (saturationPressure(temperature) - vapourPressure) / PRESSURE) * WATER_MOLAR_MASS;
    const target = air.temperature + (heat - evaporation * LATENT_HEAT) / (2 * heatConductance * AIR_MOLAR_HEAT);
    temperature += (target - temperature) * 0.4;
  }
  const gross = climate.photosynthesisMax * light / (light + climate.photosynthesisHalfLight) * air.co2 / (air.co2 + climate.photosynthesisHalfCo2);
  return { temperature, transpiration: evaporation * area, uptake: (gross - climate.respiration) * area };
}

export interface Exchange {
  /** m³/s drawn out by exhaust fans, and the total including leaks. */
  exhaust: number; ventilation: number;
  /** Electrical heat per item, W. */
  heat: Map<string, number>;
  /** Humidifier output per item, g/s. */
  moisture: Map<string, number>;
  /** Heat lost through the fabric per degree, W/K. */
  wallLoss: number;
}

const isRunning = (item: LayoutItem, settings: SimulationSettings) => !item.kind.startsWith("led_") || settings.lightsOn;

export function exchangeFor(layout: TentLayout, settings: SimulationSettings): Exchange {
  const [width, height, depth] = layout.tent;
  const heat = new Map<string, number>(), moisture = new Map<string, number>();
  let exhaust = 0;
  for (const item of layout.items) {
    const load = Number(item.props.output ?? item.props.speed ?? 100) / 100;
    const watts = Number(item.props.watts ?? 0) * load;
    if (watts > 0 && isRunning(item, settings)) heat.set(item.id, watts);
    if (item.kind.startsWith("humidifier_")) moisture.set(item.id, Number(item.props.rate) / SECONDS_PER_HOUR);
    if (item.kind === "fan_inline") exhaust += Number(item.props.airflow) * load / SECONDS_PER_HOUR;
  }
  const volume = width * height * depth, area = 2 * (width * height + depth * height + width * depth);
  return { exhaust, ventilation: exhaust + volume * SIMULATION.climate.leakage / SECONDS_PER_HOUR, heat, moisture, wallLoss: area * SIMULATION.climate.wallHeatTransfer };
}

export const roomAir = (settings: SimulationSettings): Air => ({ temperature: settings.roomTemperature, vapour: saturationDensity(settings.roomTemperature) * settings.roomHumidity / 100, co2: settings.roomCo2 });

export interface ClimateBalance { air: Air; /** g/h */ transpiration: number; condensing: boolean }

const sum = (values: Iterable<number>) => [...values].reduce((total, value) => total + value, 0);

/** Steady averages for the whole tent, where every source equals ventilation and wall losses. */
export function balanceClimate(layout: TentLayout, settings: SimulationSettings, absorbed: Record<string, number>, plantSpeed: (id: string) => number): ClimateBalance {
  const room = roomAir(settings), exchange = exchangeFor(layout, settings);
  const plants = blocksFor(layout.items).filter((block) => block.kind === "leaf").map((block) => ({ id: block.id, area: leafArea(blockVolume(block)) }));
  const watts = sum(exchange.heat.values()), mist = sum(exchange.moisture.values());
  const air = { ...room };
  let transpiration = 0, condensing = false;
  for (let i = 0; i < ITERATIONS; i++) {
    const leaves = plants.map((plant) => leafExchange(plant.area, absorbed[plant.id] ?? 0, plantSpeed(plant.id), air));
    transpiration = sum(leaves.map((leaf) => leaf.transpiration));
    const uptake = sum(leaves.map((leaf) => leaf.uptake));
    const temperature = room.temperature + (watts - (transpiration + mist) * LATENT_HEAT) / (exchange.wallLoss + exchange.ventilation * AIR_HEAT_CAPACITY);
    const wet = room.vapour + (transpiration + mist) / exchange.ventilation, limit = saturationDensity(air.temperature) * SATURATION_LIMIT;
    condensing = wet > limit;
    const co2 = Math.max(0, room.co2 - uptake / (exchange.ventilation * MOLES_PER_M3));
    air.temperature += (temperature - air.temperature) * RELAXATION;
    air.vapour += (Math.min(wet, limit) - air.vapour) * RELAXATION;
    air.co2 += (co2 - air.co2) * RELAXATION;
  }
  return { air, transpiration: transpiration * SECONDS_PER_HOUR, condensing };
}

/** Cooling of the air that comes with evaporating `grams` per second, W. */
export const latentCooling = (grams: number) => grams * LATENT_HEAT;
/** Mole fraction change in ppm for `micromoles` spread through `volume` m³. */
export const co2Change = (micromoles: number, volume: number) => micromoles / (volume * MOLES_PER_M3);
