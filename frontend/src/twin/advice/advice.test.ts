import { describe, expect, it } from "vitest";
import { defaultPlan } from "../layoutExtras";
import { SIMULATION } from "../simulation/config";
import { addItem, initialTentLayout, updateItem, type LayoutItem, type TentLayout } from "../tentLayout";
import { advise } from "./advisor";

const settings = SIMULATION.defaults;
const adjust = (layout: TentLayout, id: string, change: Partial<LayoutItem>) => { const item = layout.items.find((entry) => entry.id === id)!; return updateItem(layout, { ...item, ...change, props: { ...item.props, ...change.props } }); };

describe("advice", { timeout: 120_000 }, () => {
  it("finds the turned-away fan and the thirsty pot, with measured effects", async () => {
    let layout: TentLayout = { ...initialTentLayout(), tent: [1.6, 2, 1.6], plan: { ...defaultPlan(), waterings: 1, waterMl: 50 } };
    layout = addItem(addItem(layout, "pot_nursery", "pot"), "plant_basil", "basil", "pot");
    layout = adjust(addItem(layout, "led_panel", "lamp"), "lamp", { props: { watts: 100, output: 100 } });
    layout = adjust(addItem(layout, "fan_clip", "fan"), "fan", { free: true, position: [-0.6, 0.3, 0], rotation: 270, props: { speed: 60 } });
    const seen: number[] = [], report = (await advise(layout, settings, (share) => { seen.push(share); return true; }))!;
    expect(seen).toHaveLength(report.tried);
    expect(report.advice.some((entry) => entry.id === "water")).toBe(true);
    expect(report.advice.every((entry) => entry.gain > 0 && entry.effects.length > 0)).toBe(true);
    expect(report.current.still).toEqual(["basil"]);
    expect(report.advice.some((entry) => /fan/i.test(entry.title))).toBe(true);
  });
  it("can be stopped", async () => {
    const layout = addItem(addItem(initialTentLayout(), "plant", "plant"), "fan_clip", "fan");
    expect(await advise(layout, settings, () => false)).toBeUndefined();
  });
  it("has nothing to say about a tent without plants", async () => {
    expect((await advise(addItem(initialTentLayout(), "fan_clip", "fan"), settings, () => true))!.advice).toEqual([]);
  });
});
