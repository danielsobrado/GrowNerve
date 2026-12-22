import { z } from "zod";
import source from "../config/crops.json";

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const share = z.number().min(-2).max(2);
const range = z.tuple([z.number(), z.number()]).refine(([low, high]) => low < high, "Range must ascend");
const leaf = z.object({
  length: z.number().positive(), width: z.number().positive(), base: color, tip: color,
  droop: share.default(0.2), fold: share.default(0), teeth: share.default(0), lobes: z.number().min(0).max(0.9).default(0), ruffle: share.default(0),
  leaflets: z.number().int().min(1).max(9).default(1), arrangement: z.enum(["alternate", "opposite", "pinnate"]).default("alternate"),
}).strict();
const fruit = z.object({
  shape: z.enum(["round", "bell", "taper", "pear", "long", "heart", "lemon", "cob", "pine", "banana", "pumpkin", "spindle", "oval", "crowned"]), size: z.number().positive(), unripe: color, ripe: color,
  elongation: z.number().positive().default(1), skin: z.enum(["smooth", "bumpy", "seeded", "bloom", "drupes", "netted", "striped", "kernels", "scales", "peel", "warty", "fuzzy"]).default("smooth"), gloss: z.number().min(0).max(1).default(0.3),
  /** Fruits per truss, and on stems how many nodes apart the trusses sit and where along the stem they start. */
  cluster: z.number().int().positive().default(1), every: z.number().int().positive().default(3), start: z.number().min(0).max(1).default(0.2), hang: z.number().min(0).default(0.05),
  /** Total trusses when the plant sets a fixed number. */
  count: z.number().int().positive().optional(), reach: z.number().min(0).default(0.4), lift: z.number().min(0).default(0),
  lying: z.boolean().default(false), upright: z.boolean().default(false),
}).strict();
const look = z.object({
  habit: z.enum(["stems", "rosette"]), leaf, leaves: z.number().int().positive(), petiole: z.number().min(0), petioleColor: color.optional(), petioleAccent: color.optional(), petioleWidth: z.number().positive().default(1),
  stems: z.object({ count: z.number().int().positive(), height: z.number().positive(), lean: z.number().min(0).default(0), radius: z.number().positive(), color, wander: z.number().min(0).default(0) }).strict().optional(),
  trunk: z.number().min(0).default(0), trunkRadius: z.number().positive().default(0.02), trunkColor: color.optional(),
  /** Steepness of the outer and inner leaves of a rosette, in radians. */
  rise: z.tuple([z.number(), z.number()]).default([0.3, 1]), crown: z.number().min(0).default(0), spread: z.number().min(0).default(0),
  fruit: fruit.optional(), flower: z.object({ petal: color, center: color, size: z.number().positive() }).strict().optional(),
  body: z.object({ shape: z.enum(["round", "bulb", "curd"]), radius: z.number().positive(), height: z.number().positive(), color, base: z.number() }).strict().optional(),
  support: z.enum(["stake", "trellis"]).optional(),
}).strict().refine((value) => value.habit === "rosette" || value.stems, "A stemmed plant needs stems");
const crop = z.object({
  kind: z.string().regex(/^plant(_[a-z0-9_]+)?$/), group: z.enum(["Fruit", "Vegetables", "Leafy greens", "Herbs"]), name: z.string(), cultivar: z.string(), size: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]), stage: z.enum(["seedling", "veg", "flower", "harvest"]),
  physiology: z.object({ photosynthesisMax: z.number().positive(), conductance: z.number().positive(), leafAreaDensity: z.number().positive() }).strict(),
  /** Daily light as [minimum, good], and a comfortable air temperature range. `published` marks light values taken from an extension table. */
  guide: z.object({ dli: range, temperature: range, published: z.boolean() }).strict(),
  look: look.optional(),
}).strict();

export type PlantLook = z.infer<typeof look>;
export type FruitLook = z.infer<typeof fruit>;
export type LeafLook = z.infer<typeof leaf>;
export type Crop = z.infer<typeof crop>;

export const crops: Crop[] = z.object({ version: z.literal(1), crops: z.array(crop) }).strict().parse(source).crops;
const byKind = new Map(crops.map((entry) => [entry.kind, entry]));
export const cropFor = (kind: string): Crop | undefined => byKind.get(kind);

/** Height of each growth stage relative to a full-grown plant. */
export const STAGE_VIGOUR: Record<string, number> = { seedling: 0.4, veg: 0.8, flower: 1, harvest: 1 };
