import { planOf } from "../layoutExtras";
import type { TentLayout } from "../tentLayout";
import { estimateHarvest, type HarvestEstimate } from "./growth";
import { shoppingList } from "./shopping";
import type { Timeline } from "./timeline";

const DAYS = 365, LITRES_PER_M3 = 1000;
export interface YearlyCosts { harvests: HarvestEstimate[]; kilos: number; electricity: number; water: number; equipment: number; supplies: number; other: number; total: number; perKilo?: number; /** Prices still at zero, so the total is too low. */ missing: string[]; unpriced: number }

/** A bearing year's costs and harvest. Equipment is spread over its life; seeds and medium are bought again for every cycle and every year. */
export function yearlyCosts(layout: TentLayout, timeline?: Timeline): YearlyCosts {
  const plan = planOf(layout), harvests = estimateHarvest(layout, timeline), lines = shoppingList(layout), kilos = harvests.reduce((sum, harvest) => sum + harvest.perYear, 0);
  const cycles = new Map(harvests.map((harvest) => [`seed_${harvest.item.kind}`, "growth" in harvest.plan ? harvest.cyclesPerYear : 1 / plan.lifetimeYears]));
  const worth = (group: string) => lines.filter((line) => line.group === group);
  const equipment = worth("Equipment").reduce((sum, line) => sum + line.needed * line.price, 0) / plan.lifetimeYears;
  const supplies = worth("Growing medium").reduce((sum, line) => sum + line.total, 0) + worth("Seeds and plants").reduce((sum, line) => sum + line.total * (cycles.get(line.key) ?? 1), 0);
  const electricity = (timeline?.kwhPerDay ?? 0) * DAYS * plan.electricityPrice, water = ((timeline?.litresPerDay ?? 0) + (timeline?.runoffPerDay ?? 0)) * DAYS / LITRES_PER_M3 * plan.waterPrice;
  const total = electricity + water + equipment + supplies + plan.otherYearlyCost;
  const missing = [...(timeline && timeline.kwhPerDay > 0 && !plan.electricityPrice ? ["electricity"] : []), ...(timeline && timeline.litresPerDay > 0 && !plan.waterPrice ? ["water"] : [])];
  return { harvests, kilos, electricity, water, equipment, supplies, other: plan.otherYearlyCost, total, perKilo: kilos > 0 && total > 0 ? total / kilos : undefined, missing, unpriced: lines.filter((line) => line.needed > 0 && !line.price).length };
}
