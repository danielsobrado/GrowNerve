import { cropFor, STAGE_VIGOUR, type CropPlan } from "../cropCatalog";
import type { LayoutItem, TentLayout } from "../tentLayout";
import { PLANNING } from "./config";
import type { Timeline } from "./timeline";

const YEAR = 365;

/** Expolinear growth (Goudriaan and Monteith): exponential while young, then linear once the canopy catches its full light. */
export function dryMass(days: number, dailyGain: number): number {
  const { relativeRate, startMass } = PLANNING.growth;
  if (dailyGain <= 0) return 0;
  const scale = dailyGain / relativeRate, lag = -Math.log(Math.expm1(startMass / scale)) / relativeRate, x = relativeRate * (days - lag);
  return scale * (x > 30 ? x : Math.log1p(Math.exp(x)));
}

export type YieldLimit = "growth" | "typical" | "none";
export interface HarvestEstimate { item: LayoutItem; plan: CropPlan; /** Fresh kg per plant: over one cycle, or per bearing year. */ perCycle: number; perYear: number; /** What sets it: simulated growth, or the crop's own ceiling. Without a day simulation the ordinary yield is used. */ limit: YieldLimit; cyclesPerYear: number }

export const cycleDays = (plan: CropPlan) => "growth" in plan ? plan.growth + plan.harvest : YEAR;

/** Harvest of each plant from its simulated daily growth, scaled up to a full canopy and never above what the crop usually gives. */
export function estimateHarvest(layout: TentLayout, timeline?: Timeline): HarvestEstimate[] {
  return layout.items.flatMap((item): HarvestEstimate[] => {
    const crop = cropFor(item.kind);
    if (!crop) return [];
    const { plan } = crop, [ordinary, ceiling] = plan.yieldPerPlant, gain = timeline?.plants[item.id]?.growth;
    // The drawn canopy may still be growing; light catch follows its area.
    const vigour = STAGE_VIGOUR[String(item.props.stage)] ?? 1, daily = gain === undefined ? 0 : gain / vigour ** 2;
    const dry = "growth" in plan ? dryMass(cycleDays(plan), daily) : Math.max(0, daily) * YEAR, fresh = dry * plan.harvestIndex / plan.dryMatter / 1000;
    const perCycle = gain === undefined ? ordinary : Math.min(ceiling, fresh), cyclesPerYear = "growth" in plan ? YEAR / (cycleDays(plan) + PLANNING.growth.turnaroundDays) : 1;
    return [{ item, plan, perCycle, perYear: perCycle * cyclesPerYear, limit: gain === undefined ? "none" : fresh > ceiling ? "typical" : "growth", cyclesPerYear }];
  });
}
