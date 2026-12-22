import { describe, expect, it } from "vitest";
import { cropFor, crops, type PlantLook } from "../cropCatalog";
import { createPlantShape } from "./plantGeometry";
import { createFruitGeometry } from "./fruitGeometry";

const lookOf = (kind: string): PlantLook => cropFor(kind)!.look!;
const drawn = crops.filter((entry) => entry.look);

describe("procedural plants", () => {
  it.each(drawn.map((entry) => entry.kind))("builds finite foliage for %s", (kind) => {
    const { foliage, fruits } = createPlantShape(lookOf(kind), "harvest", 0.5);
    expect(foliage.getAttribute("position").array.every(Number.isFinite)).toBe(true);
    expect(foliage.getAttribute("normal").array.every(Number.isFinite)).toBe(true);
    expect(fruits.length > 0).toBe(Boolean(lookOf(kind).fruit));
    expect(foliage.getAttribute("position").count).toBeLessThan(45_000);
  });
  it("looks the same after every reload", () => {
    const [first, second] = [0, 1].map(() => createPlantShape(lookOf("plant_tomato"), "harvest", 0.5));
    expect(first.foliage.getAttribute("position").array).toEqual(second.foliage.getAttribute("position").array);
    expect(first.fruits).toEqual(second.fruits);
  });
  it("sets fruit only once the plant is flowering, and ripens it by harvest", () => {
    const ripeness = (stage: string) => { const { fruits } = createPlantShape(lookOf("plant_pepper"), stage, 0.5); return fruits.reduce((sum, fruit) => sum + fruit.ripeness, 0) / Math.max(1, fruits.length); };
    expect(createPlantShape(lookOf("plant_pepper"), "veg", 0.5).fruits).toHaveLength(0);
    expect(createPlantShape(lookOf("plant_pepper"), "flower", 0.5).flowers.length).toBeGreaterThan(0);
    expect(ripeness("harvest")).toBeGreaterThan(ripeness("flower"));
  });
  it("shapes every fruit within its unit length", () => {
    for (const shape of new Set(drawn.flatMap((entry) => entry.look?.fruit?.shape ?? []))) {
      const geometry = createFruitGeometry(shape);
      geometry.computeBoundingBox();
      expect(geometry.getAttribute("position").array.every(Number.isFinite), shape).toBe(true);
      expect(geometry.boundingBox!.max.y - geometry.boundingBox!.min.y, shape).toBeCloseTo(1, 0);
    }
  });
});
