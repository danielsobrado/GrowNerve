import { definitionFor, isLamp } from "../componentCatalog";
import { planOf } from "../layoutExtras";
import { balanceClimate, relativeHumidity, saturationDensity, vapourDeficit, type ClimateBalance } from "../simulation/climate";
import type { SimulationSettings } from "../simulation/config";
import { fixtureFlux } from "../simulation/lightSolver";
import type { LayoutItem, TentLayout } from "../tentLayout";
import { PLANNING } from "./config";
import { availableShare, tensionAt, vigourAt, waterStores } from "./water";

export interface HourStep { day: number; hour: number; /** Share of full lamp output. */ light: number; temperature: number; humidity: number; vpd: number; co2: number; power: number; /** g/h */ transpiration: number; /** Driest pot's remaining share of usable water; absent when nothing grows in a medium. */ driest?: number }
export interface StoreReport { id: string; plants: number; kind: "medium" | "water"; /** Litres between full and wilting. */ usable: number; /** Lowest and highest share of usable water over the last day. */ low: number; high: number; /** The same as volume of water per volume of medium. */ moisture?: [number, number]; tension?: [number, number]; /** Litres used per day, averaged. */ use: number; runoff: number; /** Days a tank lasts without topping up. */ lasts?: number }
export interface PlantDay { /** g of dry matter per day on the last day. */ growth: number; /** mL per day. */ water: number; /** Mean share of full activity. */ vigour: number }
export interface Timeline { hours: HourStep[]; stores: StoreReport[]; plants: Record<string, PlantDay>; unfed: string[]; kwhPerDay: number; litresPerDay: number; runoffPerDay: number }

const HOURS = 24, SECONDS_PER_HOUR = 3600, MICROMOLES = 1e6, WARMEST_HOUR = 15;
const hoursSince = (hour: number, start: number) => (hour - start + HOURS) % HOURS;

/** Share of the hour from `hour` during which a lamp is on. */
function onShare(lamp: LayoutItem, hour: number, start: number): number {
  const length = Number(lamp.props.photoperiod);
  if (length >= HOURS) return 1;
  const passed = hoursSince(hour, start), ends = passed + 1 > HOURS ? passed + 1 - HOURS : 0;
  return Math.max(0, Math.min(1, length - passed)) + Math.min(length, ends);
}

/** Hours of the day at which plants are watered, spread over the longest lit period. */
export function wateringHours(layout: TentLayout): number[] {
  const { waterings, lightsOnHour } = planOf(layout), lit = Math.max(1, ...layout.items.filter((item) => isLamp(item.kind)).map((item) => Number(item.props.photoperiod)));
  return Array.from({ length: waterings }, (_, index) => Math.floor(lightsOnHour + index * Math.min(HOURS, lit) / waterings) % HOURS);
}

/**
 * Follows a closed tent hour by hour. Air settles within minutes, so each hour is a steady balance; the water left in
 * each pot carries over and slows the plants that run short. `absorbed` is each plant's catch with every lamp on.
 */
export function simulateDays(layout: TentLayout, settings: SimulationSettings, absorbed: Record<string, number>, plantSpeed: (id: string) => number, days = PLANNING.simulatedDays): Timeline {
  const plan = planOf(layout), lamps = layout.items.filter((item) => isLamp(item.kind)), flux = lamps.reduce((sum, lamp) => sum + fixtureFlux(lamp), 0);
  const { stores, unfed } = waterStores(layout), litres = new Map(stores.map((store) => [store.id, store.full])), storeOf = new Map(stores.flatMap((store) => store.plants.map((id) => [id, store] as const)));
  const plantIds = layout.items.filter((item) => definitionFor(item.kind)?.category === "plant").map((item) => item.id), watered = wateringHours(layout);
  const roomVapour = saturationDensity(settings.roomTemperature) * settings.roomHumidity / 100;
  const hours: HourStep[] = [], used = new Map<string, number>(), lost = new Map<string, number>(), range = new Map<string, [number, number]>();
  const totals = new Map(plantIds.map((id) => [id, { growth: 0, water: 0, vigour: 0 }]));
  const solved = new Map<string, ClimateBalance>();
  let energy = 0;
  for (let step = 0; step < days * HOURS; step++) {
    const day = Math.floor(step / HOURS), hour = step % HOURS, lastDay = day === days - 1;
    const shares = new Map(lamps.map((lamp) => [lamp.id, onShare(lamp, hour, plan.lightsOnHour)]));
    const light = flux > 0 ? lamps.reduce((sum, lamp) => sum + fixtureFlux(lamp) * shares.get(lamp.id)!, 0) / flux : 0;
    const roomTemperature = settings.roomTemperature + plan.roomSwing / 2 * Math.cos((hour - WARMEST_HOUR) / HOURS * 2 * Math.PI);
    const left = new Map(stores.map((store) => [store.id, availableShare(store, litres.get(store.id)!)]));
    const vigour = (id: string) => { const store = storeOf.get(id); return store?.kind === "medium" ? Math.round(vigourAt(left.get(store.id)!) * 50) / 50 : 1; };
    // Hours that look alike share one solution.
    const key = JSON.stringify([[...shares.values()], roomTemperature.toFixed(2), plantIds.map(vigour)]);
    let balance = solved.get(key);
    if (!balance) {
      const now = { ...layout, items: layout.items.map((item) => shares.has(item.id) ? { ...item, props: { ...item.props, output: Number(item.props.output) * shares.get(item.id)! } } : item) };
      const room = { ...settings, lightsOn: true, roomTemperature, roomHumidity: Math.min(100, 100 * roomVapour / saturationDensity(roomTemperature)) };
      balance = balanceClimate(now, room, Object.fromEntries(plantIds.map((id) => [id, (absorbed[id] ?? 0) * light])), plantSpeed, vigour);
      solved.set(key, balance);
    }
    const { air, transpiration, devices, leaves } = balance, power = [...devices.values()].reduce((sum, device) => sum + device.power, 0);
    if (lastDay) energy += power;
    for (const store of stores) {
      const drawn = store.plants.reduce((sum, id) => sum + (leaves.get(id)?.transpiration ?? 0), 0) * SECONDS_PER_HOUR / 1000;
      let content = litres.get(store.id)!;
      if (store.kind === "medium") {
        content = Math.max(store.wilting, content - drawn);
        const poured = watered.filter((entry) => entry === hour).length * plan.waterMl / 1000 * store.plants.length, runoff = Math.max(0, content + poured - store.full);
        content += poured - runoff;
        lost.set(store.id, (lost.get(store.id) ?? 0) + runoff);
        litres.set(store.id, content);
      }
      used.set(store.id, (used.get(store.id) ?? 0) + drawn);
      if (lastDay) { const share = availableShare(store, content), [low, high] = range.get(store.id) ?? [share, share]; range.set(store.id, [Math.min(low, share), Math.max(high, share)]); }
    }
    if (lastDay) for (const id of plantIds) {
      const total = totals.get(id)!, leaf = leaves.get(id);
      total.growth += (leaf?.uptake ?? 0) * SECONDS_PER_HOUR / MICROMOLES * PLANNING.growth.gramsPerMole * PLANNING.growth.efficiency;
      total.water += (leaf?.transpiration ?? 0) * SECONDS_PER_HOUR; total.vigour += vigour(id) / HOURS;
    }
    const pots = stores.filter((store) => store.kind === "medium");
    hours.push({
      day, hour, light, temperature: air.temperature, humidity: relativeHumidity(air.temperature, air.vapour), vpd: vapourDeficit(air.temperature, air.vapour), co2: air.co2, power, transpiration,
      driest: pots.length ? Math.min(...pots.map((store) => availableShare(store, litres.get(store.id)!))) : undefined,
    });
  }
  const reports = stores.map((store): StoreReport => {
    const [low, high] = range.get(store.id)!, use = used.get(store.id)! / days, soil = store.kind === "medium", span = store.full - store.wilting;
    const moisture = (share: number) => (store.wilting + share * span) / Math.max(1e-6, store.mediumLitres);
    return { id: store.id, plants: store.plants.length, kind: store.kind, usable: span, low, high, use, runoff: (lost.get(store.id) ?? 0) / days, ...(soil ? { moisture: [moisture(low), moisture(high)], tension: [tensionAt(high), tensionAt(low)] } : { lasts: use > 0 ? store.full / use : undefined }) };
  });
  return {
    hours, stores: reports, unfed, plants: Object.fromEntries(totals), kwhPerDay: energy / 1000,
    litresPerDay: reports.reduce((sum, report) => sum + report.use, 0), runoffPerDay: reports.reduce((sum, report) => sum + report.runoff, 0),
  };
}
