import { describe, expect, it } from "vitest";
import { displayName, parseTentLayout } from "./tentLayout";
import { layoutOverlaps } from "./layoutInspection";
import { layoutFromTemplate, layoutTemplates } from "./layoutTemplates";

describe("layout templates", () => {
  it.each(layoutTemplates.map((entry) => [entry.name, entry] as const))("%s builds, saves and has no collisions", (_name, template) => {
    let next = 0;
    const layout = layoutFromTemplate(template, () => `item-${next++}`);
    expect(layout.items).toHaveLength(template.items.length);
    expect(layoutOverlaps(layout).map(([a, b]) => `${displayName(a)} / ${displayName(b)}`)).toEqual([]);
    template.items.forEach((entry, index) => {
      if (entry.position && !entry.in) entry.position.forEach((value, axis) => expect(layout.items[index].position[axis], `${entry.kind} axis ${axis}`).toBeCloseTo(value, 1));
    });
    expect(parseTentLayout(JSON.stringify(layout))).toEqual(layout);
  });
});
