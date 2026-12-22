import { z } from "zod";
import source from "../config/components.json";
import { crops, type Crop } from "./cropCatalog";

const dimension = z.number().finite().min(.01).max(30);
const field = { key: z.string().regex(/^[a-z][a-z0-9_]*$/), label: z.string().min(1) };
const property = z.discriminatedUnion("type", [
  z.object({ ...field, type: z.literal("number"), unit: z.string().optional(), min: z.number().finite(), max: z.number().finite(), step: z.number().finite().positive(), default: z.number().finite() }).strict(),
  z.object({ ...field, type: z.literal("select"), options: z.array(z.tuple([z.string(), z.string()])).min(1), default: z.string() }).strict(),
  z.object({ ...field, type: z.literal("text"), maxLength: z.number().int().positive(), default: z.string() }).strict(),
]);
export type PropSpec = z.infer<typeof property>;
const coordinate = z.number().finite().min(-.5).max(.5);
const port = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  medium: z.enum(["water", "air", "data"]),
  direction: z.enum(["in", "out"]),
  position: z.tuple([coordinate, z.number().finite().min(0).max(1), coordinate]),
  capacity: z.number().int().min(1).max(32),
}).strict();
export type ComponentPort = z.infer<typeof port>;
const mount = z.enum(["floor", "surface", "wall", "ceiling"]);
export type Mount = z.infer<typeof mount>;
const socket = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** Component kinds or whole categories that fit. */
  accepts: z.array(z.string().min(1)).min(1),
  position: z.tuple([coordinate, z.number().finite().min(0).max(1), coordinate]),
}).strict();
export type ComponentSocket = z.infer<typeof socket>;
const sensing = z.object({ shape: z.enum(["sphere", "cone", "beam"]), range: z.number().finite().positive().max(10) }).strict();
export type ComponentSensing = z.infer<typeof sensing>;
const component = z.object({
  kind: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: z.string().min(1),
  size: z.tuple([dimension, dimension, dimension]),
  category: z.enum(["container", "lighting", "air", "climate", "irrigation", "sensor", "assembly", "plant", "controller", "support"]),
  /** Where it can be installed; the first entry is the default. */
  mounts: z.array(mount).min(1).default(["floor", "surface"]),
  /** Normalized heights of level tops that carry other objects. */
  surfaces: z.array(z.number().finite().min(0).max(1)).max(8).default([]),
  sockets: z.array(socket).max(32).default([]),
  /** Fraction of its height that sinks into a socket. */
  seat: z.number().finite().min(0).max(.95).default(0),
  sensing: sensing.optional(),
  /** Simulated quantities an instrument can report. */
  measures: z.array(z.enum(["ppfd", "dli", "speed", "temperature", "humidity", "vpd", "co2"])).default([]),
  properties: z.array(property).min(1),
  ports: z.array(port).max(32).default([]),
}).strict();
const schema = z.object({ version: z.literal(1), components: z.array(component).min(1) }).strict();

export type ComponentDefinition = z.infer<typeof component>;

export function validateComponentCatalog(input: unknown) {
  const { components } = schema.parse(input);
  if (new Set(components.map((entry) => entry.kind)).size !== components.length) throw new Error("Duplicate component kind");
  for (const entry of components) {
    if (new Set(entry.ports.map((value) => value.id)).size !== entry.ports.length) throw new Error("Duplicate component port: " + entry.kind);
    if (new Set(entry.sockets.map((value) => value.id)).size !== entry.sockets.length) throw new Error("Duplicate component socket: " + entry.kind);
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
  for (const target of components.flatMap((entry) => entry.sockets).flatMap((value) => value.accepts)) if (!components.some((other) => other.kind === target || other.category === target)) throw new Error("Unknown socket target: " + target);
  return components;
}

const STAGES: [string, string][] = [["seedling", "Seedling"], ["veg", "Vegetative"], ["flower", "Flowering"], ["harvest", "Ready to harvest"]];
/** Share of a plant's height, its net pot or root ball, that sits inside a socket. */
const LETTUCE_SEAT = 0.24;

const plantComponent = ({ kind, name, size, cultivar, stage }: Crop) => ({
  kind, name, size, category: "plant", seat: kind === "plant" ? LETTUCE_SEAT : 0,
  properties: [
    { key: "label", label: "Name", type: "text", maxLength: 60, default: "" },
    { key: "cultivar", label: "Cultivar", type: "text", maxLength: 60, default: cultivar },
    { key: "stage", label: "Stage", type: "select", options: STAGES, default: stage },
  ],
});

/** Equipment comes from its own file; every crop becomes a component too. */
export const catalog = validateComponentCatalog({ version: source.version, components: [...source.components, ...crops.map(plantComponent)] });

const EXHAUST_FANS = new Set(["fan_inline", "fan_exhaust"]);
const byKind = new Map(catalog.map((entry) => [entry.kind, entry]));
export const definitionFor = (kind: string): ComponentDefinition | undefined => byKind.get(kind);
/** Every kind of grow light, whatever its technology. */
export const isLamp = (kind: string): boolean => byKind.get(kind)?.category === "lighting";
/** Fans that move air out of the tent rather than around it. */
export const isExhaust = (kind: string): boolean => EXHAUST_FANS.has(kind);
export const specsFor = (kind: string): PropSpec[] => byKind.get(kind)?.properties ?? [];

export const socketAccepts = (socket: ComponentSocket, kind: string): boolean => socket.accepts.includes(kind) || socket.accepts.includes(byKind.get(kind)?.category ?? "");

export const portsFor = (kind: string): ComponentPort[] => byKind.get(kind)?.ports ?? [];
