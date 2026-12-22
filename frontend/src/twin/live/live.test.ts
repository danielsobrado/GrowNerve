import { beforeEach, describe, expect, it } from "vitest";
import type { FarmData } from "../../domain/model";
import { createArchive, validateArchive } from "../../runtime/archive";
import { pilotData } from "../../runtime/pilotData";
import { defaultPlan } from "../layoutExtras";
import { layoutStorageKey, markUnsaved, openingLayout } from "../layoutStore";
import { AirSolver } from "../simulation/airSolver";
import { SIMULATION } from "../simulation/config";
import type { Simulation } from "../simulation/useSimulation";
import { latestMeasurementsByChannel } from "../telemetry";
import { addItem, duplicateItem, initialTentLayout, updateItem, validateLayout, type TentLayout } from "../tentLayout";
import { compareSensors, fitCalibration } from "./compare";
import { farmDesign, keepDesign, keptDesigns, planGrows, storeDesign } from "./farmDesign";
import { channelsFor, followEquipment, linkMatching, linkTargets, liveReadings, quantityOf } from "./links";
import { fingerprint } from "./useFarmLink";

const NOW = Date.parse("2026-09-01T23:00:30.000Z"), settings = SIMULATION.defaults;
const build = (...kinds: string[]): TentLayout => kinds.reduce((layout, kind) => addItem(layout, kind, kind), initialTentLayout());
const linkAll = (layout: TentLayout, data = pilotData()) => linkMatching(layout, data).layout;
const item = (layout: TentLayout, id: string) => layout.items.find((entry) => entry.id === id)!;
function solveAir(layout: TentLayout, options = settings): Simulation { const solver = new AirSolver(layout, options, {}, 0.2); solver.run(120); return { air: solver.result(), running: false }; }

describe("links to the farm", () => {
  it("offers only records an object can stand for", () => {
    const data = pilotData();
    expect(linkTargets(data, "led_panel").map((target) => target.name)).toEqual(["240 W LED"]);
    expect(linkTargets(data, "reservoir")[0].type).toBe("reservoir");
    expect(linkTargets(data, "plant")).toHaveLength(4);
    expect(linkTargets(data, "grow_table")).toEqual([]);
    expect(linkTargets(data, "pot_nursery")).toEqual([]);
  });
  it("links each lamp and tank once but lets instruments share a controller", () => {
    const layout = linkAll(addItem(build("led_panel", "sensor_air", "sensor_temp", "reservoir"), "led_panel", "second"));
    expect(item(layout, "led_panel").link).toBeDefined();
    expect(item(layout, "second").link).toBeUndefined();
    expect(item(layout, "sensor_air").link).toEqual(item(layout, "sensor_temp").link);
  });
  it("does not guess for heaters or other crops, or show one reading twice", () => {
    const layout = linkAll(build("heater", "plant_tomato", "plant", "controller", "sensor_air"));
    expect(layout.items.filter((entry) => entry.link).map((entry) => entry.id)).toEqual(["plant", "controller"]);
  });
  it("shows each instrument only its own kind of reading", () => {
    const data = pilotData(), layout = linkAll(build("sensor_air", "sensor_temp", "sensor_level"));
    expect(channelsFor(data, item(layout, "sensor_air")).map((channel) => channel.key)).toEqual(["air.temperature", "air.humidity"]);
    expect(channelsFor(data, item(layout, "sensor_temp")).map((channel) => channel.key)).toEqual(["water.temperature"]);
    expect(channelsFor(data, item(layout, "sensor_level")).map((channel) => channel.key)).toEqual(["water.level"]);
  });
  it("recognises adopted devices whatever their channel is called, but not by unit alone", () => {
    const base = pilotData().channels[0];
    expect(quantityOf({ ...base, key: "zigbee_shelf.temperature", name: "Temperature" })).toBe("temperature");
    expect(quantityOf({ ...base, key: "zigbee_shelf.device", name: "Chip" })).toBeUndefined();
    expect(quantityOf({ ...base, entity_type: "reservoir" })).toBeUndefined();
  });
  it("marks old readings as stale", () => {
    const data = pilotData(), layout = linkAll(build("sensor_air")), read = (now: number) => liveReadings(data, latestMeasurementsByChannel(data), layout.items[0], { running: false }, now);
    expect(read(NOW).every((reading) => reading.fresh)).toBe(true);
    expect(read(NOW + 3_600_000).some((reading) => reading.fresh)).toBe(false);
  });
  it("runs linked equipment at its reported level and leaves offline equipment as designed", () => {
    const data = pilotData(), layout = linkAll(build("led_panel", "fan_clip", "reservoir"));
    data.devices.find((device) => device.type === "light")!.state = false;
    let running = followEquipment(layout, data);
    expect([item(running, "led_panel").props.output, item(running, "fan_clip").props.speed, item(running, "reservoir").props.fill]).toEqual([0, 47, 72]);
    data.devices.forEach((device) => { device.online = false; });
    running = followEquipment(layout, data);
    expect(item(running, "led_panel").props.output).toBe(item(layout, "led_panel").props.output);
  });
  it("does not copy a link to a duplicate", () => {
    expect(item(duplicateItem(linkAll(build("led_panel")), "led_panel", "copy"), "copy").link).toBeUndefined();
  });
});

describe("comparison and correction", () => {
  const hot = { watts: 400, output: 100 };
  const lit = (() => { const layout = linkAll(build("led_panel", "sensor_air")); return updateItem(layout, { ...item(layout, "led_panel"), props: { ...item(layout, "led_panel").props, ...hot } }); })();
  const reporting = (truth: Simulation): FarmData => {
    const data = pilotData(), inside = compareSensors(lit, data, truth, NOW);
    data.measurements = inside.map((entry) => ({ channel_id: entry.channelId, observed_at: new Date(NOW - 60_000).toISOString(), value: entry.simulated, unit: data.channels.find((channel) => channel.id === entry.channelId)!.unit!, quality: "good" as const }));
    return data;
  };
  it("recovers the wall loss behind a set of readings", () => {
    const truth = solveAir({ ...lit, calibration: { light: 1, leakage: 1, wallLoss: 0.5, fittedAt: "" } }), model = solveAir(lit), comparisons = compareSensors(lit, reporting(truth), model, NOW);
    expect(comparisons.map((entry) => entry.quantity).sort()).toEqual(["humidity", "temperature"]);
    const fit = fitCalibration(lit, settings, model, comparisons)!;
    expect(fit.after).toBeLessThan(fit.before * 0.4);
    expect(fit.calibration.wallLoss).toBeGreaterThan(0.4);
    expect(fit.calibration.wallLoss).toBeLessThan(0.7);
    expect(fit.calibration.light).toBe(1);
  });
  it("declines to stretch the model over readings it cannot explain", () => {
    const model = solveAir(lit), odd = compareSensors(lit, reporting(model), model, NOW).map((entry) => entry.quantity === "humidity" ? { ...entry, measured: 97 } : entry), fit = fitCalibration(lit, settings, model, odd)!;
    expect(fit.climate).toBe("unexplained");
    expect(fit.calibration).toMatchObject({ leakage: 1, wallLoss: 1 });
  });
  it("leaves an accurate model alone and refuses to fit nothing", () => {
    const model = solveAir(lit), fit = fitCalibration(lit, settings, model, compareSensors(lit, reporting(model), model, NOW))!;
    expect(fit.calibration.wallLoss).toBeCloseTo(1, 1);
    expect(fitCalibration(lit, settings, model, [])).toBeUndefined();
  });
  it("ignores readings that are old or not good", () => {
    const model = solveAir(lit), data = reporting(model);
    expect(compareSensors(lit, data, model, NOW + 3 * 3_600_000)).toEqual([]);
    data.measurements.forEach((sample) => { sample.quality = "suspect"; });
    expect(compareSensors(lit, data, model, NOW)).toEqual([]);
  });
});

describe("designs stored with the farm", () => {
  const facility = pilotData().facilities[0].id, key = layoutStorageKey(facility);
  beforeEach(() => localStorage.clear());
  const full = (): TentLayout => ({ ...linkAll(build("led_panel", "plant")), plan: { ...defaultPlan(), prices: { led_panel: 120 } }, calibration: { light: 0.9, leakage: 1.2, wallLoss: 0.8, fittedAt: "2026-09-01" }, zoneId: pilotData().zones[1].id });
  it("survives a round trip through the farm and an archive", () => {
    const data = pilotData(), layout = full();
    storeDesign(facility, layout)(data);
    expect(fingerprint(farmDesign(data, facility))).toBe(fingerprint(layout));
    const restored = validateArchive(JSON.parse(JSON.stringify(createArchive(data)))).data;
    expect(farmDesign(restored, facility)).toEqual(validateLayout(layout));
  });
  it("rejects a damaged link, plan or correction", () => {
    const layout = full();
    expect(() => validateLayout({ ...layout, items: [{ ...layout.items[0], link: { type: "zone", id: "x" } }] })).toThrow();
    expect(() => validateLayout({ ...layout, plan: { ...layout.plan!, waterings: -1 } })).toThrow();
    expect(() => validateLayout({ ...layout, calibration: { ...layout.calibration!, light: 100 } })).toThrow();
  });
  it("opens unsaved edits first, then the farm's copy, then an old local draft", () => {
    const draft = { ...full(), name: "Draft" }, farm = { ...full(), name: "Farm" };
    localStorage.setItem(key, JSON.stringify(draft));
    expect(openingLayout(key)).toMatchObject({ layout: { name: "Draft" }, unsaved: true });
    expect(openingLayout(key, farm)).toMatchObject({ layout: { name: "Farm" }, unsaved: false });
    markUnsaved(key, true);
    expect(openingLayout(key, farm)).toMatchObject({ layout: { name: "Draft" }, unsaved: true });
    localStorage.clear();
    expect(openingLayout(key).unsaved).toBe(false);
  });
  it("creates a scene for a facility without one and replaces a kept design of the same name", () => {
    const data = pilotData();
    data.scene_layouts = [];
    keepDesign(facility, { ...full(), name: "A" })(data); keepDesign(facility, { ...full(), name: "B" })(data); keepDesign(facility, { ...full(), name: "A", grid: 0.25 })(data);
    expect(keptDesigns(data, facility).map(({ name, grid }) => [name, grid])).toEqual([["B", 0.1], ["A", 0.25]]);
  });
  it("adds planned cycles that form a valid farm, once", () => {
    const data = pilotData(), layout = build("plant", "plant_tomato", "plant_apple"), plan = planGrows(facility, data.zones[1].id, layout, "2027-01-10");
    plan(data); plan(data);
    const planned = data.grow_cycles.filter((cycle) => cycle.status === "planned");
    expect(planned).toHaveLength(3);
    expect(data.crops.filter((crop) => crop.code === "lettuce")).toHaveLength(1);
    expect(() => validateArchive(JSON.parse(JSON.stringify(createArchive(data))))).not.toThrow();
  });
});
