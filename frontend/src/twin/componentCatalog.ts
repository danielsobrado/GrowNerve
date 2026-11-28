import { z } from "zod";
import source from "../config/components.json";

const dimension = z.number().finite().min(.01).max(30);
const component = z.object({
  kind: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(1),
  size: z.tuple([dimension, dimension, dimension]),
  category: z.enum(["container", "lighting", "air", "climate", "irrigation", "sensor", "assembly", "plant", "controller"]),
}).strict();
const schema = z.object({ version: z.literal(1), components: z.array(component).min(1) }).strict();

export function validateComponentCatalog(input: unknown) {
  const { components } = schema.parse(input);
  if (new Set(components.map((entry) => entry.kind)).size !== components.length) throw new Error("Duplicate component kind");
  return components;
}

export const catalog = validateComponentCatalog(source);
