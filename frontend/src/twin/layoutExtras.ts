import { z } from "zod";
import { PLANNING } from "./planning/config";

/** The real thing a placed object stands for. */
const link = z.object({ type: z.enum(["device", "reservoir", "plant_position"]), id: z.string().min(1).max(128) }).strict();
export type ItemLink = z.infer<typeof link>;

const factor = z.number().positive().min(1 / PLANNING.compare.limit).max(PLANNING.compare.limit);
/** Corrections fitted to readings, as multiples of the model's own values. */
const calibration = z.object({ light: factor, leakage: factor, wallLoss: factor, fittedAt: z.string().max(40) }).strict();
export type Calibration = z.infer<typeof calibration>;

const amount = z.number().finite().min(0).max(1e7);
const plan = z.object({
  lightsOnHour: z.number().min(0).max(23.5), roomSwing: z.number().min(0).max(30),
  waterings: z.number().int().min(0).max(24), waterMl: z.number().min(0).max(100_000),
  startDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  electricityPrice: amount, waterPrice: amount, otherYearlyCost: amount, lifetimeYears: z.number().min(0.5).max(50), currency: z.string().regex(/^[A-Z]{3}$/),
  /** Price of one, by component kind. */
  prices: z.record(z.string().max(64), amount),
}).strict();
/** Schedule and prices that turn a layout into a grow. */
export type GrowPlan = z.infer<typeof plan>;

const { defaults } = PLANNING;
export const defaultPlan = (): GrowPlan => ({ ...defaults, startDate: "", electricityPrice: 0, waterPrice: 0, otherYearlyCost: 0, prices: {} });
export const planOf = (layout: { plan?: GrowPlan }): GrowPlan => layout.plan ?? defaultPlan();

export const parseLink = (input: unknown): ItemLink => link.parse(input);

export interface LayoutExtras { calibration?: Calibration; plan?: GrowPlan; zoneId?: string }
/** Validates the optional parts of a stored layout, leaving absent ones out. */
export function parseExtras(input: { calibration?: unknown; plan?: unknown; zoneId?: unknown }): LayoutExtras {
  return {
    ...(input.calibration === undefined ? {} : { calibration: calibration.parse(input.calibration) }),
    ...(input.plan === undefined ? {} : { plan: plan.parse(input.plan) }),
    ...(input.zoneId === undefined ? {} : { zoneId: z.string().min(1).max(128).parse(input.zoneId) }),
  };
}
