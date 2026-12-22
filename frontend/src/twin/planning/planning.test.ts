import { describe, expect, it } from "vitest";
import { cropFor } from "../cropCatalog";
import { defaultPlan, type GrowPlan } from "../layoutExtras";
import { SIMULATION } from "../simulation/config";
import { addItem, initialTentLayout, updateItem, type TentLayout } from "../tentLayout";
import { calendarFile, cropCalendar } from "./calendar";
import { PLANNING } from "./config";
import { yearlyCosts } from "./costs";
import { dryMass, estimateHarvest } from "./growth";
import { shoppingCsv, shoppingList } from "./shopping";
import { simulateDays, wateringHours } from "./timeline";
import { tensionAt, vigourAt, waterStores } from "./water";

const settings = SIMULATION.defaults, still = () => 0.2;
/** A lettuce in an 11 L pot under a lamp, unless told otherwise. */
function grow(plan: Partial<GrowPlan> = {}, crop = "plant", photoperiod = 16): TentLayout {
  let layout = addItem(initialTentLayout(), "pot_nursery", "pot");
  layout = addItem(layout, crop, "crop", "pot");
  layout = addItem(layout, "led_panel", "lamp");
  const lamp = layout.items.find((item) => item.id === "lamp")!;
  return { ...updateItem(layout, { ...lamp, props: { ...lamp.props, watts: 200, output: 100, photoperiod } }), plan: { ...defaultPlan(), roomSwing: 0, ...plan } };
}

describe("water in pots", () => {
  it("finds the pot under a plant and what it can hold", () => {
    const [store] = waterStores(grow()).stores;
    expect(store).toMatchObject({ id: "pot", plants: ["crop"], kind: "medium" });
    expect(store.full).toBeCloseTo(11 * 0.8 * 0.34, 3);
    expect(waterStores(addItem(initialTentLayout(), "plant", "loose")).unfed).toEqual(["loose"]);
  });
  it("only slows plants once the easy water is gone", () => {
    expect([1, PLANNING.easyWaterShare, 0].map(vigourAt)).toEqual([1, 1, 0]);
    expect(tensionAt(1)).toBeCloseTo(PLANNING.fieldCapacityKpa); expect(tensionAt(0)).toBeCloseTo(PLANNING.wiltingPointKpa);
  });
});

describe("day simulation", () => {
  const absorbed = { crop: 60 };
  it("accounts for every drop poured", () => {
    const layout = grow({ waterings: 2, waterMl: 150 }), days = 5, result = simulateDays(layout, settings, absorbed, still, days), [store] = result.stores, pot = waterStores(layout).stores[0];
    const end = pot.wilting + (pot.full - pot.wilting) * result.hours.at(-1)!.driest!;
    expect(pot.full + days * 0.3 - (store.use + store.runoff) * days).toBeCloseTo(end, 6);
  });
  it("dries a pot that is never watered and stops the plant", () => {
    const dry = simulateDays(grow({ waterings: 0 }, "plant_tomato"), settings, { crop: 300 }, still, 20), wet = simulateDays(grow({ waterings: 4, waterMl: 2000 }, "plant_tomato"), settings, { crop: 300 }, still, 20);
    expect(dry.stores[0].low).toBeLessThan(0.1);
    expect(dry.plants.crop.vigour).toBeLessThan(0.2);
    expect(wet.plants.crop.vigour).toBeCloseTo(1, 6);
    expect(wet.plants.crop.growth).toBeGreaterThan(dry.plants.crop.growth * 3);
  });
  it("keeps lamps to their own hours, across midnight too", () => {
    const { hours, kwhPerDay } = simulateDays(grow({ lightsOnHour: 18.5 }, "plant", 12), settings, absorbed, still, 2), day = hours.slice(24);
    expect(day.reduce((sum, step) => sum + step.light, 0)).toBeCloseTo(12, 6);
    expect(day[18].light).toBeCloseTo(0.5); expect(day[0].light).toBe(1); expect(day[6].light).toBeCloseTo(0.5); expect(day[12].light).toBe(0);
    expect(kwhPerDay).toBeCloseTo(200 * 12 / 1000, 6);
    expect(day[2].temperature).toBeGreaterThan(day[12].temperature);
  });
  it("spreads waterings over the light period", () => {
    expect(wateringHours(grow({ lightsOnHour: 20, waterings: 4 }))).toEqual([20, 0, 4, 8]);
    expect(wateringHours(grow({ waterings: 0 }))).toEqual([]);
  });
});

describe("growth and harvest", () => {
  it("follows the expolinear curve", () => {
    expect(dryMass(0, 2)).toBeCloseTo(PLANNING.growth.startMass, 6);
    // Long after canopy closure each day adds one day's gain.
    expect(dryMass(101, 2) - dryMass(100, 2)).toBeCloseTo(2, 4);
    expect(dryMass(60, 0)).toBe(0);
  });
  it("never promises more than the crop usually gives", () => {
    const bright = simulateDays(grow({ waterings: 4, waterMl: 2000 }), settings, { crop: 900 }, still), dim = simulateDays(grow(), settings, { crop: 12 }, still), [, ceiling] = cropFor("plant")!.plan.yieldPerPlant;
    expect(estimateHarvest(grow(), bright)[0]).toMatchObject({ perCycle: ceiling, limit: "typical" });
    expect(estimateHarvest(grow(), dim)[0].perCycle).toBeLessThan(ceiling);
    expect(estimateHarvest(grow())[0].limit).toBe("none");
  });
});

describe("plan", () => {
  it("dates sowing, transplanting and harvest", () => {
    const [tomato] = cropCalendar(grow({}, "plant_tomato"), "2027-01-01"), [apple] = cropCalendar(grow({}, "plant_apple"), "2027-01-01");
    expect(tomato).toMatchObject({ sow: "2027-01-01", transplant: "2027-02-12", harvestFrom: "2027-04-18", harvestTo: "2027-06-27" });
    expect(apple.harvestTo).toBeUndefined(); expect(apple.harvestFrom.slice(0, 4)).toBe("2029");
    const file = calendarFile([tomato], "2026-12-22T18:00:00.000Z");
    expect(file).toContain("DTSTAMP:20261222T180000Z"); expect(file).toContain("DTSTART;VALUE=DATE:20270418\r\nDTEND;VALUE=DATE:20270628");
    expect(file.split("BEGIN:VEVENT")).toHaveLength(5);
  });
  it("buys what is not already owned", () => {
    const layout = grow({ prices: { led_panel: 100, medium_soil: 0.5 } }), linked = { ...layout, items: layout.items.map((item) => item.id === "lamp" ? { ...item, link: { type: "device" as const, id: "real" } } : item) };
    expect(shoppingList(layout).find((line) => line.key === "led_panel")).toMatchObject({ needed: 1, buy: 1, total: 100 });
    expect(shoppingList(linked).find((line) => line.key === "led_panel")).toMatchObject({ owned: 1, buy: 0, total: 0 });
    expect(shoppingList(layout).find((line) => line.key === "medium_soil")).toMatchObject({ needed: 9, unit: "L", total: 4.5 });
    expect(shoppingCsv(shoppingList(layout), "EUR").split("\r\n")[0]).toContain("Price each (EUR)");
  });
  it("adds up a year and says which prices are missing", () => {
    const layout = grow({ electricityPrice: 0.2, prices: { led_panel: 100 }, lifetimeYears: 5, waterings: 1, waterMl: 500 }), timeline = simulateDays(layout, settings, { crop: 60 }, still), costs = yearlyCosts(layout, timeline);
    expect(costs.electricity).toBeCloseTo(200 * 16 / 1000 * 365 * 0.2, 6);
    expect(costs.equipment).toBeCloseTo(20);
    expect(costs.total).toBeCloseTo(costs.electricity + costs.water + costs.equipment + costs.supplies + costs.other, 9);
    expect(costs.perKilo).toBeCloseTo(costs.total / costs.kilos, 9);
    expect(costs.missing).toEqual(["water"]);
  });
});
