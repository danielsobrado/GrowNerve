import { describe, expect, it } from "vitest";
import { createPlantShape, type PlantSpecies } from "./plantGeometry";

describe("procedural plants", () => {
  it.each<PlantSpecies>(["basil", "tomato", "strawberry"])("builds repeatable, finite %s foliage", (species) => {
    const first = createPlantShape(species, "harvest", 0.6), second = createPlantShape(species, "harvest", 0.6);
    const values = first.foliage.getAttribute("position").array;
    expect(values.every(Number.isFinite)).toBe(true);
    expect(first.foliage.getAttribute("normal").array.every(Number.isFinite)).toBe(true);
    expect(values).toEqual(second.foliage.getAttribute("position").array);
  });
  it("sets fruit only once the plant is flowering, and ripens it by harvest", () => {
    expect(createPlantShape("tomato", "veg", 0.6).fruits).toHaveLength(0);
    const ripeness = (stage: string) => createPlantShape("tomato", stage, 0.6).fruits.reduce((sum, fruit) => sum + fruit.ripeness, 0);
    expect(ripeness("harvest")).toBeGreaterThan(ripeness("flower"));
    expect(createPlantShape("strawberry", "harvest", 0.6).fruits.length).toBeGreaterThan(0);
  });
});
