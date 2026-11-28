import type { FarmData, GrowCycle } from "./model";

const DAY_MS = 86_400_000;

export function cropMetrics(data: FarmData, grow: GrowCycle, now = Date.now()) {
  const stages = data.recipe_stages.filter((stage) => stage.recipe_version_id === grow.recipe_version_id).sort((a, b) => a.sort_order - b.sort_order);
  const stageIndex = stages.findIndex((stage) => stage.key === grow.stage_key);
  const start = Date.parse(grow.actual_start ?? "");
  const end = grow.completed_at ? Date.parse(grow.completed_at) : now;
  const elapsedDays = Number.isFinite(start) && Number.isFinite(end) && end >= start ? Math.floor((end - start) / DAY_MS) + 1 : null;
  const positions = data.plant_positions.filter((position) => position.grow_cycle_id === grow.id);
  const observations = data.observations.filter((observation) => observation.grow_cycle_id === grow.id).sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
  const harvests = data.harvests.filter((harvest) => harvest.grow_cycle_id === grow.id && Number.isFinite(harvest.mass_g) && harvest.mass_g >= 0 && Number.isFinite(harvest.waste_g) && harvest.waste_g >= 0);
  const mass = harvests.reduce((sum, harvest) => sum + harvest.mass_g, 0);
  const waste = harvests.reduce((sum, harvest) => sum + harvest.waste_g, 0);
  const guidanceDays = stages.length > 0 && stages.every((stage) => Number.isFinite(stage.guidance_days) && stage.guidance_days! > 0) ? stages.reduce((sum, stage) => sum + stage.guidance_days!, 0) : null;
  return { stages, stageIndex, elapsedDays, guidanceDays, positions, observations, harvests, mass, waste, stageProgress: grow.status === "completed" ? 100 : stageIndex < 0 ? null : stageIndex / stages.length * 100 };
}
