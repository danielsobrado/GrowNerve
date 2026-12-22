import { definitionFor } from "../componentCatalog";
import type { LayoutItem, TentLayout } from "../tentLayout";
import { MEDIA, PLANNING } from "./config";

/** A body of growing medium or water that plants draw on. Amounts are in litres. */
export interface WaterStore { id: string; plants: string[]; kind: "medium" | "water"; /** Held after draining, or the tank's present fill. */ full: number; /** Left when plants can no longer draw. */ wilting: number; mediumLitres: number }

const isPlant = (item: LayoutItem) => definitionFor(item.kind)?.category === "plant";

function hostOf(layout: TentLayout, plant: LayoutItem): LayoutItem | undefined {
  let host = layout.items.find((entry) => entry.id === plant.parentId);
  while (host && !("volume" in host.props)) { const { parentId } = host; host = layout.items.find((entry) => entry.id === parentId); }
  return host;
}

/** Groups plants by the pot, bed or tank that feeds them. Plants standing on nothing that holds water are left out. */
export function waterStores(layout: TentLayout): { stores: WaterStore[]; unfed: string[] } {
  const stores = new Map<string, WaterStore>(), unfed: string[] = [];
  for (const plant of layout.items.filter(isPlant)) {
    const host = hostOf(layout, plant);
    // Channels and towers are fed by a circulating pump, so only plants outside any container go without.
    if (!host) { if (definitionFor(layout.items.find((entry) => entry.id === plant.parentId)?.kind ?? "")?.category !== "container") unfed.push(plant.id); continue; }
    const litres = Number(host.props.volume) * Number(host.props.fill ?? 100) / 100, medium = MEDIA[String(host.props.medium)];
    const store = stores.get(host.id) ?? { id: host.id, plants: [], kind: medium ? "medium" : "water", full: litres * (medium?.capacity ?? 1), wilting: litres * (medium?.wilting ?? 0), mediumLitres: medium ? litres : 0 };
    store.plants.push(plant.id);
    stores.set(host.id, store);
  }
  return { stores: [...stores.values()], unfed };
}

/** Share of the water plants can reach that is still there, 0 to 1. */
export const availableShare = (store: WaterStore, litres: number) => Math.max(0, Math.min(1, (litres - store.wilting) / Math.max(1e-6, store.full - store.wilting)));
/** Share of full leaf activity: unaffected until the easy water is gone, then falling to nothing at wilting. */
export const vigourAt = (share: number) => Math.min(1, share / (1 - PLANNING.easyWaterShare));
/** Suction needed to draw water at this share, kPa, on the usual logarithmic scale between draining and wilting. */
export const tensionAt = (share: number) => PLANNING.fieldCapacityKpa * (PLANNING.wiltingPointKpa / PLANNING.fieldCapacityKpa) ** (1 - share);
