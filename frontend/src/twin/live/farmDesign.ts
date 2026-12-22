import type { FarmData, SceneLayout } from "../../domain/model";
import { cropCode, cropFor } from "../cropCatalog";
import { cropCalendar } from "../planning/calendar";
import { PLANNING } from "../planning/config";
import type { ShoppingLine } from "../planning/shopping";
import { validateLayout, type TentLayout } from "../tentLayout";

const EMPTY_SCENE: Pick<SceneLayout, "entities" | "camera_position"> = { entities: [], camera_position: [7, 6, 8] };
const sceneOf = (data: FarmData, facilityId?: string) => data.scene_layouts.find((scene) => scene.facility_id === facilityId);

/** The design stored with the facility. One that no longer validates is ignored rather than blocking the editor. */
export function farmDesign(data: FarmData, facilityId?: string): TentLayout | undefined {
  try { const design = sceneOf(data, facilityId)?.design; return design && validateLayout(design); } catch { return undefined; }
}
export const keptDesigns = (data: FarmData, facilityId?: string): TentLayout[] => (sceneOf(data, facilityId)?.alternatives ?? []).flatMap((design) => { try { return [validateLayout(design)]; } catch { return []; } });

function sceneFor(draft: FarmData, facilityId: string): SceneLayout {
  const existing = sceneOf(draft, facilityId);
  if (existing) return existing;
  const scene: SceneLayout = { id: crypto.randomUUID(), facility_id: facilityId, name: "Design", ...EMPTY_SCENE };
  draft.scene_layouts.push(scene);
  return scene;
}
export const storeDesign = (facilityId: string, layout: TentLayout) => (draft: FarmData) => { sceneFor(draft, facilityId).design = layout; };
export const keepDesign = (facilityId: string, layout: TentLayout) => (draft: FarmData) => {
  const scene = sceneFor(draft, facilityId);
  scene.alternatives = [...(scene.alternatives ?? []).filter((entry) => entry.name !== layout.name), layout].slice(-PLANNING.maxAlternatives);
};
export const dropDesign = (facilityId: string, name: string) => (draft: FarmData) => { const scene = sceneFor(draft, facilityId); scene.alternatives = (scene.alternatives ?? []).filter((entry) => entry.name !== name); };

const code = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
/** Finds a record or adds it, so repeated planning reuses crops and recipes. */
function ensure<T extends { id: string }>(records: T[], match: (record: T) => boolean, create: () => Omit<T, "id">): T {
  const found = records.find(match);
  if (found) return found;
  const record = { ...create(), id: crypto.randomUUID() } as T;
  records.push(record);
  return record;
}

/** Records one planned grow cycle per crop, with stages timed from its typical schedule. A cycle already planned for that day is left alone. */
export const planGrows = (facilityId: string, zoneId: string, layout: TentLayout, start: string) => (draft: FarmData): void => {
  for (const entry of cropCalendar(layout, start)) {
    const crop = cropFor(entry.kind)!, record = ensure(draft.crops, (item) => item.code === cropCode(entry.kind), () => ({ code: cropCode(entry.kind), name: crop.name }));
    const variety = ensure(draft.varieties, (item) => item.crop_id === record.id && item.code === code(crop.cultivar), () => ({ crop_id: record.id, code: code(crop.cultivar), name: crop.cultivar }));
    const recipe = ensure(draft.recipes, (item) => item.crop_id === record.id && item.name === `${crop.name} · typical schedule`, () => ({ crop_id: record.id, variety_id: variety.id, name: `${crop.name} · typical schedule` }));
    const known = draft.recipe_versions.find((item) => item.recipe_id === recipe.id);
    const version = known ?? { id: crypto.randomUUID(), recipe_id: recipe.id, version: 1, status: "published" as const, published_at: new Date().toISOString() };
    if (!known) {
      draft.recipe_versions.push(version);
      const { plan } = crop, stages = "growth" in plan ? [["seedling", "Seedling", plan.nursery], ["vegetative", "Growing", plan.growth], ["harvest", "Harvest window", plan.harvest]] as const : [["vegetative", "Establishing", plan.bearingYears * 365], ["harvest", "Bearing", 365]] as const;
      stages.filter(([, , days]) => days > 0).forEach(([key, name, days], index) => draft.recipe_stages.push({ id: crypto.randomUUID(), recipe_version_id: version.id, key, name, sort_order: index + 1, guidance_days: days }));
    }
    const name = `${crop.name} · ${entry.sow}`;
    if (draft.grow_cycles.some((cycle) => cycle.name === name && cycle.status === "planned")) continue;
    const first = draft.recipe_stages.filter((stage) => stage.recipe_version_id === version.id).sort((a, b) => a.sort_order - b.sort_order)[0];
    draft.grow_cycles.push({ id: crypto.randomUUID(), facility_id: facilityId, crop_id: record.id, variety_id: variety.id, recipe_version_id: version.id, zone_ids: [zoneId], reservoir_ids: [], name, status: "planned", stage_key: first.key, planned_start: entry.sow, plant_count: entry.plants, notes: `Planned from the design “${layout.name}”. First harvest expected ${entry.harvestFrom}${entry.harvestTo ? ` to ${entry.harvestTo}` : ""}.` });
  }
};

/** Adds media and seeds to the inventory list with nothing in stock, ready for purchases to be recorded. */
export const stockSupplies = (facilityId: string, lines: ShoppingLine[]) => (draft: FarmData): void => {
  for (const line of lines.filter((entry) => entry.group !== "Equipment")) ensure(draft.inventory_items, (item) => item.name === line.name && item.unit === (line.unit === "L" ? "L" : "count"), () => ({ facility_id: facilityId, name: line.name, unit: line.unit === "L" ? "L" : "count", reorder_level: 0 }));
};
