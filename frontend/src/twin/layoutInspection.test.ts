import { describe, expect, it } from "vitest";
import { climateEstimate, pumpHeadEstimate } from "./engineeringCalculators";
import { equipmentCsv, layoutOverlaps } from "./layoutInspection";
import { addItem, initialTentLayout, updateItem } from "./tentLayout";

describe("engineering calculators", () => {
  it("calculates saturation and leaf condensation risk", () => {
    expect(climateEstimate(24, 100).dewPointC).toBeCloseTo(24);
    expect(climateEstimate(24, 60).vpdKpa).toBeCloseTo(1.19, 2);
    expect(climateEstimate(24, 100, 20).vpdKpa).toBeLessThan(0);
    expect(() => climateEstimate(24, 0)).toThrow(RangeError);
  });
  it("includes static and friction head", () => {
    const input = { liftM: 1.5, pipeLengthM: 3, diameterMm: 12, flowLph: 300, frictionFactor: .03, minorLossK: 2 };
    expect(pumpHeadEstimate(input).totalHeadM).toBeGreaterThan(1.5);
    expect(pumpHeadEstimate({ ...input, flowLph: 0 }).totalHeadM).toBe(1.5);
    expect(() => pumpHeadEstimate({ ...input, diameterMm: 0 })).toThrow(RangeError);
  });
});

describe("layout inspection", () => {
  it("detects overlaps but allows stacked nonintersecting objects", () => {
    let layout = addItem(addItem(initialTentLayout(), "pot_nursery", "a"), "pot_nursery", "b");
    layout = updateItem(layout, { ...layout.items[1], position: layout.items[0].position });
    expect(layoutOverlaps(layout)).toHaveLength(1);
    layout = updateItem(layout, { ...layout.items[1], position: [layout.items[0].position[0], .4, layout.items[0].position[2]] });
    expect(layoutOverlaps(layout)).toHaveLength(0);
  });
  it("escapes spreadsheet formulas and quotes in equipment exports", () => {
    let layout = addItem(initialTentLayout(), "pot_nursery", "a");
    layout = updateItem(layout, { ...layout.items[0], props: { ...layout.items[0].props, label: '=HYPERLINK("x")' } });
    expect(equipmentCsv(layout)).toContain('"\'=HYPERLINK(""x"")"');
  });
});
