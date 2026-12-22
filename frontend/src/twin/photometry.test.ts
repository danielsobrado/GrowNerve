import { describe, expect, it } from "vitest";
import { directPpfd, lightField, lightMap, parReading } from "./photometry";
import { createItem, initialTentLayout, insertItem, type LayoutItem, type TentLayout } from "./tentLayout";

const lamp = (layout: TentLayout, id: string, props: LayoutItem["props"], position: [number, number, number] = [0, 2, 0]) => {
  const item = createItem(layout, "led_panel", id);
  return insertItem(layout, { ...item, position, props: { ...item.props, ...props } });
};

describe("direct light estimate", () => {
  it("matches a Lambertian point source far below the fixture", () => {
    const layout = lamp(initialTentLayout(), "a", { watts: 100, output: 100, efficacy: 2.5 });
    // Flux / π / h² with a small correction for the fixture's extent.
    expect(directPpfd(lightField(layout), [0, 0, 0])).toBeCloseTo(250 / Math.PI / 4, 0);
    expect(directPpfd(lightField(layout), [0, 2.5, 0])).toBe(0);
  });
  it("adds fixtures and scales with the dimmer", () => {
    const one = lamp(initialTentLayout(), "a", { watts: 100, output: 50, efficacy: 2 });
    const two = lamp(one, "b", { watts: 100, output: 50, efficacy: 2 });
    const full = lamp(initialTentLayout(), "a", { watts: 100, output: 100, efficacy: 2 });
    expect(directPpfd(lightField(two), [0.3, 0, 0.2])).toBeCloseTo(directPpfd(lightField(full), [0.3, 0, 0.2]));
  });
  it("reports only relative values while any efficacy is unknown", () => {
    let layout = lamp(initialTentLayout(), "a", { efficacy: 2.7 });
    layout = lamp(layout, "b", { efficacy: 0 }, [0.5, 2, 0.5]);
    expect(lightMap(layout).absolute).toBe(false);
    const sensor = createItem(layout, "sensor_par", "par");
    const reading = parReading(insertItem(layout, sensor), sensor)!;
    expect(reading.absolute).toBe(false);
    expect(reading.value).toBeGreaterThan(0);
    expect(reading.value).toBeLessThanOrEqual(1);
  });
  it("summarises the map and stays empty without lights", () => {
    const map = lightMap(lamp(initialTentLayout(), "a", { efficacy: 2.7 }));
    expect(map.peak).toBeGreaterThan(map.mean);
    expect(map.uniformity).toBeGreaterThan(0);
    expect(map.uniformity).toBeLessThan(1);
    expect(lightMap(initialTentLayout())).toMatchObject({ peak: 0, mean: 0, uniformity: 0 });
    expect(parReading(initialTentLayout(), createItem(initialTentLayout(), "sensor_par", "x"))).toBeUndefined();
  });
});
