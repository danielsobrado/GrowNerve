import { describe, expect, it } from "vitest";
import { catalog, validateComponentCatalog } from "./componentCatalog";
import source from "../config/components.json";
import { crops } from "./cropCatalog";
import { addItem, initialTentLayout, updateItem } from "./tentLayout";
import { dailyLightIntegral, layoutEngineering } from "./layoutEngineering";

describe("component catalog", () => {
  it("contains every configured component and crop", () => {
    expect(catalog).toHaveLength(source.components.length + crops.length);
    expect(catalog.find((entry) => entry.kind === "led_panel")?.size).toEqual([.58, .1, .38]);
  });
  it("rejects duplicate kinds and invalid dimensions", () => {
    expect(() => validateComponentCatalog({ version: 1, components: [catalog[0], catalog[0]] })).toThrow(/Duplicate component/);
    expect(() => validateComponentCatalog({ version: 1, components: [{ ...catalog[0], size: [0, 1, 1] }] })).toThrow();
  });
  it("rejects malformed property definitions and duplicate object identities", () => {
    const entry = structuredClone(catalog[0]);
    const spec = entry.properties.find((candidate) => candidate.type === "number");
    if (!spec || spec.type !== "number") throw new Error("Missing numeric property");
    spec.default = spec.max + 1;
    expect(() => validateComponentCatalog({ version: 1, components: [entry] })).toThrow(/Invalid numeric range/);
    const layout = addItem(initialTentLayout(), "pot_nursery", "a");
    expect(() => addItem(layout, "pot_nursery", "a")).toThrow(/identity/);
    expect(() => updateItem(layout, { ...layout.items[0], rotation: 40 })).toThrow(/rotation/);
  });
});

describe("engineering estimates", () => {
  it("calculates DLI and rejects invalid inputs", () => {
    expect(dailyLightIntegral(250, 16)).toBeCloseTo(14.4);
    expect(() => dailyLightIntegral(250, 25)).toThrow(RangeError);
    expect(() => dailyLightIntegral(NaN, 16)).toThrow(RangeError);
  });
  it("does not invent photon efficacy for a fixture", () => {
    const layout = addItem(initialTentLayout(), "led_panel", "light");
    expect(layoutEngineering(layout).idealDli).toBeNull();
    const updated = updateItem(layout, { ...layout.items[0], props: { ...layout.items[0].props, efficacy: 2.5, output: 100, photoperiod: 16 } });
    const result = layoutEngineering(updated);
    expect(result.idealPpfd).toBeCloseTo(600 / (2.4 * 2.4));
    expect(result.idealDli).toBeCloseTo(dailyLightIntegral(600 / (2.4 * 2.4), 16));
    expect(result.lightingKwhPerDay).toBeCloseTo(3.84);
  });
  it("calculates nominal reservoir and irrigation capacity", () => {
    let layout = addItem(initialTentLayout(), "reservoir", "tank");
    layout = addItem(layout, "irrigation_drip", "drip");
    const result = layoutEngineering(layout);
    expect(result.reservoirLitres).toBe(40);
    expect(result.workingLitres).toBe(28);
    expect(result.irrigationLph).toBe(16);
  });
});
