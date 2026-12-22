import { describe, expect, it } from "vitest";
import { cropFor } from "../cropCatalog";
import { createItem, initialTentLayout, insertItem, resizeTent, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";
import { AirSolver } from "./airSolver";
import { balanceClimate, dewPoint, wetBulb, exchangeFor, leafExchange, relativeHumidity, roomAir, saturationDensity, saturationPressure, vapourDeficit } from "./climate";
import { SIMULATION } from "./config";
import { readingsFor, sliceConditions } from "./conditions";
import { createGrid, sampleField } from "./grid";
import { LightSolver } from "./lightSolver";
import { sunAt } from "./sun";

const settings = SIMULATION.defaults;
const put = (layout: TentLayout, kind: string, id: string, position: Vec3, extra: Partial<LayoutItem> = {}) => {
  const item = createItem(layout, kind, id);
  return insertItem(layout, { ...item, free: true, position, ...extra, props: { ...item.props, ...extra.props } });
};
const trace = (layout: TentLayout, batches = 3, options = settings) => { const solver = new LightSolver(layout, options, 0.5); for (let i = 0; i < batches; i++) solver.runBatch(); return solver.result(); };
const lamp = { watts: 100, output: 100, efficacy: 2.5, photoperiod: 12 };
const blow = (layout: TentLayout, scale = 0.35, options = settings) => { const solver = new AirSolver(layout, options, {}, scale); solver.run(260); return solver.result(); };

describe("photon tracing", { timeout: 30_000 }, () => {
  it("accounts for every photon", () => {
    let layout = put(initialTentLayout(), "led_panel", "led", [0, 2, 0], { props: lamp });
    layout = put(layout, "plant_basil", "basil", [0, 0, 0]);
    layout = put(layout, "reservoir", "tank", [0.7, 0, 0]);
    const { balance, emitted, absorbed } = trace(layout);
    expect(emitted).toBeCloseTo(250);
    expect(balance.plants + balance.equipment + balance.surfaces + balance.escaped).toBeCloseTo(1, 1);
    expect(balance.escaped).toBe(0);
    expect(absorbed.basil / emitted).toBeCloseTo(balance.plants, 5);
  });
  it("matches the Lambertian formula where nothing reflects", () => {
    // Outdoors at night only the fixture shines and the ground returns little.
    const plot = resizeTent(initialTentLayout(), [6, 3, 6], "outdoor");
    const layout = put(plot, "led_panel", "led", [0, 2.4, 0], { size: [0.1, 0.05, 0.1], props: lamp });
    const result = trace(layout, 4, { ...settings, hour: 0 });
    const analytic = (x: number, drop: number) => 250 / Math.PI * drop ** 2 / (x * x + drop * drop) ** 2;
    for (const x of [0, 1]) {
      const expected = analytic(x, 2.4 - 0.4);
      expect(Math.abs(sampleField(result.grid, result.ppfd, [x, 0.4, 0]) - expected) / expected).toBeLessThan(0.12);
    }
  });
  it("shades what is under equipment and brightens a tent through its lining", () => {
    const open = put(initialTentLayout(), "led_panel", "led", [0, 2.3, 0], { props: lamp });
    const covered = put(open, "reservoir", "tank", [0, 1.2, 0], { size: [1, 0.2, 1] });
    const under: Vec3 = [0, 0.4, 0], a = trace(open), b = trace(covered);
    expect(sampleField(b.grid, b.ppfd, under)).toBeLessThan(sampleField(a.grid, a.ppfd, under) * 0.6);
    const mean = a.ppfd.reduce((sum, value) => sum + value, 0) / a.ppfd.length, floorOnly = 250 / (2.4 * 2.4);
    expect(mean).toBeGreaterThan(floorOnly);
  });
  it("focuses a narrow beam, sums hours into DLI and goes dark at night", () => {
    const build = (beam: number) => put(initialTentLayout(), "led_panel", "led", [0, 2.3, 0], { props: { ...lamp, beam } });
    const wide = trace(build(120)), narrow = trace(build(60)), point: Vec3 = [0, 0.4, 0];
    const ppfd = sampleField(narrow.grid, narrow.ppfd, point);
    expect(ppfd).toBeGreaterThan(sampleField(wide.grid, wide.ppfd, point) * 1.3);
    expect(sampleField(narrow.grid, narrow.dli, point)).toBeCloseTo(ppfd * 12 * 3600 / 1e6, 3);
    expect(trace(build(60), 1, { ...settings, lightsOn: false }).emitted).toBe(0);
  });
  it("is repeatable and reports assumed efficacy", () => {
    const layout = put(initialTentLayout(), "led_bar", "led", [0, 2, 0]);
    const first = trace(layout, 1), second = trace(layout, 1);
    expect(first.ppfd).toEqual(second.ppfd);
    expect(first.assumedFixtures).toBe(1);
  });
});

describe("sun", () => {
  it("culminates at noon in the right half of the sky", () => {
    const noon = sunAt(12, 25, 355);
    expect(noon.elevation).toBeCloseTo(90 - 25 - 23.45, 0);
    expect(noon.direction[2]).toBeGreaterThan(0);
    expect(sunAt(8, 25, 172).direction[0]).toBeGreaterThan(0);
    expect(noon.direct + noon.diffuse).toBeGreaterThan(900);
    expect(noon.direct + noon.diffuse).toBeLessThan(2100);
    expect(sunAt(0, 25, 172)).toMatchObject({ direct: 0, diffuse: 0 });
  });
  it("lights an open plot at about the clear-sky level", () => {
    const result = trace(resizeTent(initialTentLayout(), [4, 2, 4], "outdoor"), 2), sun = sunAt(settings.hour, settings.latitude, settings.dayOfYear);
    expect(Math.abs(sampleField(result.grid, result.ppfd, [0, 0.3, 0]) / (sun.direct + sun.diffuse) - 1)).toBeLessThan(0.12);
  });
});

describe("climate balance", () => {
  it("uses standard psychrometrics", () => {
    expect(saturationPressure(25) / 1000).toBeCloseTo(3.17, 1);
    expect(saturationDensity(20)).toBeCloseTo(17.3, 0);
    expect(vapourDeficit(25, saturationDensity(25) * 0.6)).toBeCloseTo(1.27, 1);
    expect(relativeHumidity(25, saturationDensity(25) / 2)).toBeCloseTo(50);
  });
  it("matches a hand balance for a lamp and an exhaust fan", () => {
    let layout = put(initialTentLayout(), "led_panel", "led", [0, 2, 0], { props: lamp });
    layout = put(layout, "fan_inline", "fan", [0.8, 0, 0], { props: { airflow: 300, speed: 100, watts: 0 } });
    const exchange = exchangeFor(layout), { air } = balanceClimate(layout, settings, {}, () => 0.2);
    expect(air.temperature - settings.roomTemperature).toBeCloseTo(100 / (exchange.wallLoss + exchange.ventilation * 1206), 2);
    expect(air.vapour).toBeCloseTo(roomAir(settings).vapour, 3);
  });
  it("makes leaves transpire and take up CO2 in light, and respire in the dark", () => {
    const traits = cropFor("plant")!.physiology, air = roomAir(settings), day = leafExchange(1, 400, 0.3, air, traits), night = leafExchange(1, 0, 0.3, air, traits);
    expect(day.transpiration).toBeGreaterThan(night.transpiration * 2);
    expect(day.uptake).toBeGreaterThan(3);
    expect(night.uptake).toBeLessThan(0);
    expect(Math.abs(day.temperature - air.temperature)).toBeLessThan(6);
  });
});

describe("controlled devices", () => {
  const balance = (kind: string, props: LayoutItem["props"], options = settings, extra?: (layout: TentLayout) => TentLayout) => { const layout = put(initialTentLayout(), kind, "device", [0.8, 0, 0.8], { props }); return balanceClimate(extra ? extra(layout) : layout, options, {}, () => 0.2); };
  it("hold temperature, humidity and CO2 near their set points", () => {
    expect(balance("heater", { watts: 2000, setpoint: 28 }).air.temperature).toBeGreaterThan(26.9);
    expect(balance("heater", { watts: 2000, setpoint: 18 }).air.temperature).toBeCloseTo(settings.roomTemperature, 2);
    const hot = { ...settings, roomTemperature: 32 };
    expect(balance("air_conditioner", { cooling: 4000, setpoint: 24, watts: 0 }, hot).air.temperature).toBeLessThan(25.2);
    const humid = { ...settings, roomHumidity: 85 }, dried = balance("dehumidifier", { rate: 4000, setpoint: 55, watts: 0 }, humid).air;
    expect(relativeHumidity(dried.temperature, dried.vapour)).toBeLessThan(60);
    const { co2 } = balance("co2_injector", { rate: 200, setpoint: 1000 }).air;
    expect(co2).toBeGreaterThan(930);
    expect(co2).toBeLessThanOrEqual(1000);
  });
  it("dry the air with a cold coil, but not below what the coil can condense", () => {
    const humid = balance("air_conditioner", { cooling: 3000, setpoint: 22, watts: 900 }, { ...settings, roomTemperature: 32, roomHumidity: 70 }), room = roomAir({ ...settings, roomTemperature: 32, roomHumidity: 70 });
    expect(humid.air.vapour).toBeLessThan(room.vapour * 0.8);
    const dry = { ...settings, roomTemperature: 32, roomHumidity: 15 };
    expect(balance("air_conditioner", { cooling: 3000, setpoint: 22, watts: 900 }, dry).air.vapour).toBeCloseTo(roomAir(dry).vapour, 3);
    const { heat, vapour } = humid.devices.get("device")!, duty = humid.devices.get("device")!.power / 900;
    expect(-heat - vapour * 2450).toBeCloseTo(3000 * duty, 0);
  });
  it("cool by evaporation towards the wet bulb, and only in dry air", () => {
    const props = { airflow: 1500, setpoint: 20, watts: 0 }, dry = { ...settings, roomTemperature: 34, roomHumidity: 20 }, damp = { ...dry, roomHumidity: 95 };
    const cooled = balance("evaporative_cooler", props, dry).air;
    expect(cooled.temperature).toBeLessThan(32);
    expect(cooled.temperature).toBeGreaterThan(wetBulb(34, roomAir(dry).vapour));
    expect(cooled.vapour).toBeGreaterThan(roomAir(dry).vapour);
    expect(34 - balance("evaporative_cooler", props, damp).air.temperature).toBeLessThan(0.6);
  });
  it("agree with reference dew point and wet bulb values", () => {
    const density = saturationDensity(25) * 0.5;
    expect(dewPoint(25, density)).toBeCloseTo(13.9, 0);
    expect(wetBulb(25, density)).toBeCloseTo(17.9, 0);
  });
  it("blow a ceiling fan's air downward", () => {
    const result = blow(put(initialTentLayout(), "fan_ceiling", "fan", [0, 2.1, 0], { props: { speed: 100 } }));
    expect(sampleField(result.grid, result.velocity, [0, 1.6, 0], 3, 1)).toBeLessThan(-0.2);
  });
});

describe("air solver", { timeout: 30_000 }, () => {
  it("stays still without fans or heat", () => {
    const result = blow({ ...initialTentLayout() });
    expect(result.meanSpeed).toBeLessThan(0.005);
    expect(result.temperature[0]).toBeCloseTo(settings.roomTemperature, 3);
  });
  it("drives a jet the way a fan points and conserves mass", () => {
    const layout = put(initialTentLayout(), "fan_clip", "fan", [-0.9, 0.6, 0], { rotation: 90, props: { airflow: 400, speed: 100 } });
    const result = blow(layout), ahead: Vec3 = [-0.4, 0.92, 0];
    expect(sampleField(result.grid, result.velocity, ahead, 3, 0)).toBeGreaterThan(0.3);
    expect(result.divergence).toBeLessThan(0.05);
    expect(result.velocity.every(Number.isFinite)).toBe(true);
    expect(result.stillShare).toBeLessThan(1);
  });
  it("lifts warm air above a lamp and keeps the average on the balance", () => {
    const result = blow(put(initialTentLayout(), "led_panel", "led", [0, 1, 0], { props: { ...lamp, watts: 400 } }));
    expect(sampleField(result.grid, result.velocity, [0, 1.5, 0], 3, 1)).toBeGreaterThan(0.05);
    expect(sampleField(result.grid, result.temperature, [0, 1.4, 0])).toBeGreaterThan(sampleField(result.grid, result.temperature, [0, 0.2, 0]));
    const mean = result.temperature.reduce((sum, value) => sum + value, 0) / result.temperature.length;
    expect(mean).toBeCloseTo(result.balance.air.temperature, 1);
  });
  it("spreads mist from a humidifier and lowers CO2 around lit plants", () => {
    let layout = put(initialTentLayout(), "humidifier_ultrasonic", "mist", [-0.8, 0, -0.8]);
    layout = put(layout, "plant_tomato", "tomato", [0.5, 0, 0.5]);
    const solver = new AirSolver(layout, settings, { tomato: 400 }, 0.35);
    solver.run(200);
    const result = solver.result();
    expect(sampleField(result.grid, result.vapour, [-0.8, 0.5, -0.8])).toBeGreaterThan(result.balance.air.vapour);
    expect(result.plants.tomato.co2).toBeLessThan(settings.roomCo2);
    expect(result.plants.tomato.transpiration).toBeGreaterThan(0);
  });
});

describe("grid", () => {
  it("interpolates a linear field exactly", () => {
    const grid = createGrid([2, 1, 1], 500);
    const field = Float32Array.from({ length: grid.count }, (_, index) => (index % grid.dims[0] + 0.5) * grid.cell[0] - 1);
    expect(sampleField(grid, field, [0.13, 0.5, 0.1])).toBeCloseTo(0.13, 5);
  });
});

describe("condition sampling", { timeout: 30_000 }, () => {
  it("summarises a slice and reads instruments where they stand", () => {
    let layout = put(initialTentLayout(), "led_panel", "led", [0, 2, 0], { props: lamp });
    layout = put(layout, "sensor_par", "par", [0, 0.3, 0]);
    layout = put(layout, "sensor_air", "air", [0.8, 1, 0]);
    const simulation = { light: trace(layout), air: blow(layout), running: false };
    const slice = sliceConditions(simulation, "ppfd", layout.tent, 0.3)!;
    expect(slice.high).toBeGreaterThan(slice.mean);
    expect(slice.uniformity).toBeGreaterThan(0);
    expect(slice.uniformity).toBeLessThan(1);
    expect(readingsFor(simulation, layout, layout.items[1]).map((entry) => entry.label)).toEqual(["Light (PPFD)", "Daily light (DLI)"]);
    expect(readingsFor(simulation, layout, layout.items[2])).toHaveLength(3);
    let planted = put(initialTentLayout(), "plant_tomato", "tomato", [0, 0, 0]);
    planted = put(planted, "sensor_canopy", "canopy", [0, 2, 0]); planted = put(planted, "sensor_sapflow", "sap", [0.4, 0, 0]); planted = put(planted, "sensor_wetness", "wet", [0.6, 0, 0.6]);
    const solved = { light: trace(planted), air: blow(planted), running: false }, report = planted.items.slice(1).map((item) => readingsFor(solved, planted, item)[0].value);
    expect(report[0]).toBe(`${Math.round((2 - planted.items[0].size[1]) * 100)} cm`);
    expect(report[1]).toMatch(/g\/h$/);
    expect(report[2]).toMatch(/^Dry/);
    expect(sliceConditions({ running: true }, "co2", layout.tent, 0.3)).toBeUndefined();
  });
});
