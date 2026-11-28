import { describe, expect, it } from "vitest";
import { pilotData } from "../runtime/pilotData";
import { cropMetrics } from "./cropMetrics";

describe("crop metrics", () => {
  it("scopes observations and harvest totals to the selected cycle", () => {
    const data = pilotData(), grow = data.grow_cycles[0];
    data.harvests = [
      { id: "one", grow_cycle_id: grow.id, harvested_at: grow.actual_start!, mass_g: 300, waste_g: 20, quality_notes: "" },
      { id: "two", grow_cycle_id: "other", harvested_at: grow.actual_start!, mass_g: 800, waste_g: 60, quality_notes: "" },
    ];
    expect(cropMetrics(data, grow, Date.parse(grow.actual_start!))).toMatchObject({ mass: 300, waste: 20, elapsedDays: 1, guidanceDays: 39, stageIndex: 1 });
  });
  it("does not invent progress or elapsed days for missing data", () => {
    const data = pilotData();
    const result = cropMetrics(data, { ...data.grow_cycles[0], actual_start: undefined, stage_key: "unknown" });
    expect(result.elapsedDays).toBeNull();
    expect(result.stageProgress).toBeNull();
  });
});
