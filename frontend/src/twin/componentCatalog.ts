import { z } from "zod";
import source from "../config/components.json";

const dimension = z.number().finite().min(.01).max(30);
const field = { key: z.string().regex(/^[a-z][a-z0-9_]*$/), label: z.string().min(1) };
const property = z.discriminatedUnion("type", [
  z.object({ ...field, type: z.literal("number"), unit: z.string().optional(), min: z.number().finite(), max: z.number().finite(), step: z.number().finite().positive(), default: z.number().finite() }).strict(),
  z.object({ ...field, type: z.literal("select"), options: z.array(z.tuple([z.string(), z.string()])).min(1), default: z.string() }).strict(),
  z.object({ ...field, type: z.literal("text"), maxLength: z.number().int().positive(), default: z.string() }).strict(),
]);
export type PropSpec = z.infer<typeof property>;
const component = z.object({
  kind: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(1),
  size: z.tuple([dimension, dimension, dimension]),
  category: z.enum(["container", "lighting", "air", "climate", "irrigation", "sensor", "assembly", "plant", "controller"]),
  properties: z.array(property).min(1),
}).strict();
const schema = z.object({ version: z.literal(1), components: z.array(component).min(1) }).strict();

export function validateComponentCatalog(input: unknown) {
  const { components } = schema.parse(input);
  if (new Set(components.map((entry) => entry.kind)).size !== components.length) throw new Error("Duplicate component kind");
  for (const entry of components) {
    const keys = new Set<string>();
    for (const spec of entry.properties) {
      if (keys.has(spec.key)) throw new Error("Duplicate property: " + spec.key);
      keys.add(spec.key);
      if (spec.type === "number" && (spec.min > spec.max || spec.default < spec.min || spec.default > spec.max)) throw new Error("Invalid numeric range: " + spec.key);
      if (spec.type === "select" && (new Set(spec.options.map(([value]) => value)).size !== spec.options.length || !spec.options.some(([value]) => value === spec.default))) throw new Error("Invalid options: " + spec.key);
      if (spec.type === "text" && spec.default.length > spec.maxLength) throw new Error("Invalid text default: " + spec.key);
    }
    if (entry.properties[0].key !== "label" || entry.properties[0].type !== "text") throw new Error("Missing component name field: " + entry.kind);
  }
  return components;
}

export const catalog = validateComponentCatalog(source);

const byKind = new Map(catalog.map((entry) => [entry.kind, entry]));
export const specsFor = (kind: string): PropSpec[] => byKind.get(kind)?.properties ?? [];
