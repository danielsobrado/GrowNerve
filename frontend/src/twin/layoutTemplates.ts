import { z } from "zod";
import source from "../config/layout-templates.json";
import { attachToSocket, createItem, initialTentLayout, insertItem, resizeTent, type LayoutItem, type TentLayout } from "./tentLayout";

const vector = z.tuple([z.number(), z.number(), z.number()]);
const templateItem = z.object({
  key: z.string().optional(), kind: z.string(), position: vector.optional(), size: vector.optional(), rotation: z.number().default(0),
  /** Plugs into the next free socket of an earlier item. */
  in: z.string().optional(),
  /** Stands on an earlier item. */
  on: z.string().optional(),
  props: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
}).strict();
const template = z.object({ id: z.string(), name: z.string(), description: z.string(), environment: z.enum(["tent", "outdoor"]), tent: vector, items: z.array(templateItem).min(1) }).strict();
export type LayoutTemplate = z.infer<typeof template>;

export const layoutTemplates: LayoutTemplate[] = z.object({ version: z.literal(1), templates: z.array(template) }).strict().parse(source).templates;

/** Builds a normal, fully editable layout from a template. */
export function layoutFromTemplate(source: LayoutTemplate, nextId: () => string): TentLayout {
  const keys = new Map<string, string>();
  const start: TentLayout = { ...resizeTent(initialTentLayout(), source.tent, source.environment), name: source.name };
  return source.items.reduce((layout, entry) => {
    const id = nextId();
    if (entry.key) keys.set(entry.key, id);
    const base = createItem(layout, entry.kind, id);
    const item: LayoutItem = { ...base, size: entry.size ?? base.size, position: entry.position ?? base.position, rotation: entry.rotation, props: { ...base.props, ...entry.props }, free: true };
    const parentKey = entry.in ?? entry.on, parent = parentKey ? layout.items.find((candidate) => candidate.id === keys.get(parentKey)) : undefined;
    if (parentKey && !parent) throw new Error(`Template ${source.id} refers to unknown item ${parentKey}.`);
    if (!entry.in || !parent) return insertItem(layout, parent ? { ...item, parentId: parent.id } : item);
    const seated = attachToSocket(layout, item, parent);
    if (!seated) throw new Error(`Template ${source.id} has no free socket for ${entry.kind}.`);
    return insertItem(layout, seated);
  }, start);
}
