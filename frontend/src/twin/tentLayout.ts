import { validateConnections, type LayoutConnection } from "./layoutConnections";
import { catalog, definitionFor, isLamp, socketAccepts, specsFor, type ComponentSocket, type Mount } from "./componentCatalog";
import { parseExtras, parseLink, type ItemLink, type LayoutExtras } from "./layoutExtras";
import { DESIGNER } from "./designerConfig";
import { boxesIntersect, footprint, localToWorld, rotateOffset } from "./placement/geometry";
export { catalog, specsFor } from "./componentCatalog";
export { footprint } from "./placement/geometry";

export type Vec3 = [number, number, number];
export type Environment = "tent" | "outdoor";
export type PropValue = string | number;
export interface LayoutItem {
  id: string; kind: string; size: Vec3; position: Vec3; rotation: number; props: Record<string, PropValue>;
  /** Exact placement: snapped to an object or typed with the grid off, so grid changes leave it alone. */
  free?: boolean;
  /** Object this one stands on or plugs into; it follows that object. */
  parentId?: string;
  /** Socket of the parent that holds it. */
  socket?: string;
  /** Farm device, reservoir or plant position this object represents. */
  link?: ItemLink;
}
/** `tent` holds the bounds of the growing space: a tent's inside, or an outdoor plot's footprint and height limit. */
export interface TentLayout extends LayoutExtras { version: 2; name: string; environment: Environment; tent: Vec3; grid: number; items: LayoutItem[]; connections?: LayoutConnection[] }

export const itemName = (kind: string) => catalog.find((entry) => entry.kind === kind)?.name ?? kind;
/** The object's own name if the user gave one, otherwise its catalog name. */
export const displayName = (item: LayoutItem) => (typeof item.props.label === "string" && item.props.label.trim()) || itemName(item.kind);

export type { PropSpec } from "./componentCatalog";
export const defaultProps = (kind: string): Record<string, PropValue> => Object.fromEntries(specsFor(kind).map((spec) => [spec.key, spec.default]));

/** Fills missing parameters with defaults, drops unknown ones, and rejects out-of-range values. */
export function normalizeProps(kind: string, props: Record<string, unknown> | undefined): Record<string, PropValue> {
  const result: Record<string, PropValue> = {};
  for (const spec of specsFor(kind)) {
    const value = props?.[spec.key];
    if (value === undefined) { result[spec.key] = spec.default; continue; }
    if (spec.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < spec.min || value > spec.max) throw new Error(`${spec.label} must be between ${spec.min} and ${spec.max}${spec.unit ? ` ${spec.unit}` : ""}.`);
      result[spec.key] = Math.min(spec.max, Math.max(spec.min, Math.round(Math.round(value / spec.step) * spec.step * 1e6) / 1e6));
    } else if (spec.type === "select") {
      if (typeof value !== "string" || !spec.options.some(([option]) => option === value)) throw new Error(`${spec.label} has an unknown option.`);
      result[spec.key] = value;
    } else {
      if (typeof value !== "string") throw new Error(`${spec.label} must be text.`);
      result[spec.key] = value.slice(0, spec.maxLength);
    }
  }
  return result;
}

// ---- Geometry and placement -------------------------------------------------------------

export const gridOptions = [.05, .1, .25, .5, 1];
export const spaceLimits: Record<Environment, { min: number; max: number; maxHeight: number }> = { tent: { min: .5, max: 10, maxHeight: 10 }, outdoor: { min: .5, max: 30, maxHeight: 10 } };
export const initialTentLayout = (): TentLayout => ({ version: 2, name: "My grow", environment: "tent", tent: [2.4, 2.6, 2.4], grid: .1, items: [] });
const WALL_CLEARANCE = .02;
const clean = (n: number) => Math.round(n * 1e6) / 1e6 || 0;
export function fits(item: LayoutItem, tent: Vec3): boolean {
  return footprint(item).every((size, axis) => size <= tent[axis] - .04 + 1e-6);
}
export const isValidRotation = (rotation: number) => Number.isInteger(rotation / DESIGNER.rotationStep) && rotation >= 0 && rotation < 360;

/** Keeps an object inside the space, on the grid unless it was placed exactly. */
export function placeItem(item: LayoutItem, tent: Vec3, grid: number): LayoutItem {
  const size = footprint(item);
  const min: Vec3 = [-tent[0] / 2 + size[0] / 2 + WALL_CLEARANCE, 0, -tent[2] / 2 + size[2] / 2 + WALL_CLEARANCE];
  const max: Vec3 = [tent[0] / 2 - size[0] / 2 - WALL_CLEARANCE, tent[1] - size[1] - WALL_CLEARANCE, tent[2] / 2 - size[2] / 2 - WALL_CLEARANCE];
  const position = item.position.map((value, axis) => {
    if (item.free) return clean(min[axis] <= max[axis] ? Math.max(min[axis], Math.min(max[axis], value)) : (min[axis] + max[axis]) / 2);
    const low = Math.ceil((min[axis] - 1e-8) / grid) * grid;
    const high = Math.floor((max[axis] + 1e-8) / grid) * grid;
    return clean(low <= high ? Math.max(low, Math.min(high, Math.round(value / grid) * grid)) : (min[axis] + max[axis]) / 2);
  }) as Vec3;
  return { ...item, position };
}
export function resizeTent(layout: TentLayout, tent: Vec3, environment: Environment = layout.environment): TentLayout {
  const limits = spaceLimits[environment];
  const where = environment === "tent" ? "Tent" : "Plot";
  if (![tent[0], tent[2]].every((v) => Number.isFinite(v) && v >= limits.min && v <= limits.max) || !(Number.isFinite(tent[1]) && tent[1] >= limits.min && tent[1] <= limits.maxHeight)) throw new Error(`${where} width and depth must be ${limits.min}–${limits.max} m and height ${limits.min}–${limits.maxHeight} m.`);
  if (layout.items.some((item) => !fits(item, tent))) throw new Error(`An object is too large for this ${where.toLowerCase()}. Resize or remove it first.`);
  const roots = layout.items.filter((item) => !item.parentId);
  const placed = { ...layout, environment, tent, items: layout.items.map((item) => item.parentId ? item : placeItem(item, tent, layout.grid)) };
  return roots.reduce(carryChildren, placed);
}

// ---- Attachment -------------------------------------------------------------------------

export function socketPosition(parent: LayoutItem, socket: ComponentSocket, item: Pick<LayoutItem, "kind" | "size">): Vec3 {
  const [x, y, z] = localToWorld(parent, socket.position);
  return [clean(x), clean(Math.max(0, y - (definitionFor(item.kind)?.seat ?? 0) * item.size[1])), clean(z)];
}

/** Sockets of `parent` that fit `kind` and hold nothing yet. */
export function freeSockets(layout: TentLayout, parent: LayoutItem, kind: string, movingId?: string): ComponentSocket[] {
  const taken = new Set(layout.items.filter((entry) => entry.parentId === parent.id && entry.id !== movingId).map((entry) => entry.socket));
  return (definitionFor(parent.kind)?.sockets ?? []).filter((socket) => socketAccepts(socket, kind) && !taken.has(socket.id));
}

/** Every object carried by `id`, directly or through other objects. */
export function descendantIds(items: LayoutItem[], id: string): Set<string> {
  const found = new Set<string>();
  const visit = (parentId: string) => { for (const entry of items) if (entry.parentId === parentId && !found.has(entry.id)) { found.add(entry.id); visit(entry.id); } };
  visit(id);
  return found;
}

function detached(item: LayoutItem): LayoutItem {
  const result = { ...item };
  delete result.parentId;
  delete result.socket;
  return result;
}

/** Carries children along after their parent changed from `before` to its current state. */
function carryChildren(layout: TentLayout, before: LayoutItem): TentLayout {
  const parent = layout.items.find((entry) => entry.id === before.id);
  if (!parent) return layout;
  let next = layout;
  for (const child of layout.items.filter((entry) => entry.parentId === parent.id)) {
    const socket = definitionFor(parent.kind)?.sockets.find((entry) => entry.id === child.socket);
    const turned = (parent.rotation - before.rotation + 360) % 360;
    const [offsetX, offsetZ] = rotateOffset(child.position[0] - before.position[0], child.position[2] - before.position[2], turned);
    const level = (child.position[1] - before.position[1]) / before.size[1];
    const position: Vec3 = socket ? socketPosition(parent, socket, child) : [parent.position[0] + offsetX, parent.position[1] + level * parent.size[1], parent.position[2] + offsetZ];
    const moved = placeItem({ ...child, free: true, position, rotation: (child.rotation + turned) % 360 }, layout.tent, layout.grid);
    next = carryChildren({ ...next, items: next.items.map((entry) => entry.id === child.id ? moved : entry) }, child);
  }
  return next;
}

export function updateItem(layout: TentLayout, item: LayoutItem): TentLayout {
  if (!catalog.some((entry) => entry.kind === item.kind) || !layout.items.some((entry) => entry.id === item.id && entry.kind === item.kind) || !isValidRotation(item.rotation)) throw new Error("Invalid equipment identity or rotation.");
  if (item.size.length !== 3 || item.position.length !== 3 || !item.size.every((v) => Number.isFinite(v) && v >= .01 && v <= spaceLimits.outdoor.max) || !item.position.every(Number.isFinite)) throw new Error("Enter finite dimensions of at least 1 cm.");
  if (!fits(item, layout.tent)) throw new Error("This object is too large for the space at this rotation.");
  const next = { ...item, props: normalizeProps(item.kind, item.props) };
  const before = layout.items.find((entry) => entry.id === item.id)!;
  return carryChildren({ ...layout, items: layout.items.map((existing) => existing.id === item.id ? placeItem(next, layout.tent, layout.grid) : existing) }, before);
}
const PLACEMENT_GAP = .02;
const overlapsAny = (layout: TentLayout, placed: LayoutItem): boolean => layout.items.some((other) => boxesIntersect(placed, other, PLACEMENT_GAP));

/** Quarter turn that makes an object on each wall face into the space. */
export const WALLS = [
  { axis: 2, side: -1, rotation: 0 }, { axis: 0, side: -1, rotation: 90 }, { axis: 0, side: 1, rotation: 270 }, { axis: 2, side: 1, rotation: 180 },
] as const;
export type Wall = typeof WALLS[number];

/** Presses an object flat against a wall, keeping its position along that wall. */
export function againstWall(item: LayoutItem, wall: Wall, tent: Vec3): LayoutItem {
  const turned = { ...item, rotation: wall.rotation, free: true };
  const position = [...item.position] as Vec3;
  position[wall.axis] = wall.side * (tent[wall.axis] / 2 - footprint(turned)[wall.axis] / 2 - WALL_CLEARANCE);
  return { ...turned, position };
}

const defaultMount = (kind: string, environment: Environment): Mount => {
  const mounts = definitionFor(kind)?.mounts ?? ["floor"];
  return environment === "outdoor" && mounts[0] === "wall" ? mounts.find((mount) => mount !== "wall") ?? "floor" : mounts[0];
};

/** Finds a vacant location without moving existing objects, scanning from a corner or nearest to `near`. */
function withFreeSpot(layout: TentLayout, item: LayoutItem, near?: Vec3): TentLayout {
  if (!item.id.trim() || layout.items.some((existing) => existing.id === item.id)) throw new Error("Duplicate or empty object identity.");
  if (layout.items.length >= DESIGNER.maxItems) throw new Error(`This layout supports up to ${DESIGNER.maxItems} objects.`);
  if (!fits(item, layout.tent)) throw new Error("Enlarge the space before adding this object.");
  if (defaultMount(item.kind, layout.environment) === "wall") {
    for (const wall of WALLS) {
      const along = layout.tent[wall.axis === 0 ? 2 : 0];
      for (let offset = 0; offset <= along / 2; offset += layout.grid) for (const side of offset ? [-1, 1] : [1]) {
        const position: Vec3 = [side * offset, item.position[1], side * offset];
        const placed = placeItem(againstWall({ ...item, position }, wall, layout.tent), layout.tent, layout.grid);
        if (!overlapsAny(layout, placed)) return { ...layout, items: [...layout.items, placed] };
      }
    }
  }
  const candidates: Vec3[] = [];
  for (let z = -layout.tent[2] / 2; z <= layout.tent[2] / 2; z += layout.grid) {
    for (let x = -layout.tent[0] / 2; x <= layout.tent[0] / 2; x += layout.grid) candidates.push([x, item.position[1], z]);
  }
  if (near) candidates.sort((a, b) => Math.hypot(a[0] - near[0], a[2] - near[2]) - Math.hypot(b[0] - near[0], b[2] - near[2]));
  for (const position of candidates) {
    const placed = placeItem({ ...item, position }, layout.tent, layout.grid);
    if (!overlapsAny(layout, placed)) return { ...layout, items: [...layout.items, placed] };
  }
  throw new Error("No free grid space. Move existing objects or enlarge the space.");
}
/** An unplaced object with catalog size and defaults, at the height its default mount implies. */
export function createItem(layout: TentLayout, kind: string, id: string): LayoutItem {
  const entry = definitionFor(kind);
  if (!entry) throw new Error("Unknown equipment type.");
  const mount = defaultMount(kind, layout.environment);
  const top = layout.tent[1] - entry.size[1];
  const height = mount === "ceiling" ? top - DESIGNER.ceilingClearance : mount === "wall" ? Math.min(DESIGNER.wallMountHeight, top) : 0;
  return { id, kind, size: [...entry.size], position: [0, Math.max(0, height), 0], rotation: 0, props: defaultProps(kind) };
}

/** Plugs an object into the first free matching socket of `parent`, if there is one. */
export function attachToSocket(layout: TentLayout, item: LayoutItem, parent: LayoutItem): LayoutItem | undefined {
  const socket = freeSockets(layout, parent, item.kind, item.id)[0];
  if (!socket) return undefined;
  const seated = placeItem({ ...item, free: true, parentId: parent.id, socket: socket.id, rotation: parent.rotation, position: socketPosition(parent, socket, item) }, layout.tent, layout.grid);
  return fits(seated, layout.tent) ? seated : undefined;
}

function append(layout: TentLayout, item: LayoutItem): TentLayout {
  if (!item.id.trim() || layout.items.some((existing) => existing.id === item.id)) throw new Error("Duplicate or empty object identity.");
  if (layout.items.length >= DESIGNER.maxItems) throw new Error(`This layout supports up to ${DESIGNER.maxItems} objects.`);
  return { ...layout, items: [...layout.items, item] };
}

/** Adds an object to a free socket of `parentId` when it fits there, otherwise to free space. */
export function addItem(layout: TentLayout, kind: string, id: string, parentId?: string): TentLayout {
  const item = createItem(layout, kind, id);
  const parent = layout.items.find((entry) => entry.id === parentId);
  const seated = parent && attachToSocket(layout, item, parent);
  return seated ? append(layout, seated) : withFreeSpot(layout, item);
}

/** Adds an object exactly where the pointer placed it. */
export function insertItem(layout: TentLayout, item: LayoutItem): TentLayout {
  if (!fits(item, layout.tent)) throw new Error("Enlarge the space before adding this object.");
  return append(layout, placeItem({ ...item, props: normalizeProps(item.kind, item.props) }, layout.tent, layout.grid));
}

/** A copy stands for a new object, so it is not linked to the original's device. */
function copyOf(source: LayoutItem, id: string): LayoutItem {
  const copy = { ...source, id, size: [...source.size] as Vec3, position: [...source.position] as Vec3, props: { ...source.props } };
  delete copy.link;
  return copy;
}

export function duplicateItem(layout: TentLayout, sourceId: string, id: string): TentLayout {
  const source = layout.items.find((entry) => entry.id === sourceId);
  if (!source) throw new Error("Select an object to duplicate.");
  const parent = layout.items.find((entry) => entry.id === source.parentId);
  const seated = parent && source.socket ? attachToSocket(layout, copyOf(source, id), parent) : undefined;
  if (seated) return append(layout, seated);
  const copy = detached(copyOf(source, id));
  // A copy that cannot share its original's support starts from the floor.
  if (source.parentId) copy.position[1] = 0;
  delete copy.free;
  return withFreeSpot(layout, copy, source.position);
}

export interface RepeatPattern { columns: number; rows: number; gapX: number; gapZ: number }

/** Lays out a grid of copies from the source outward. Fails as a whole if any copy would leave the space or collide. */
export function repeatItem(layout: TentLayout, sourceId: string, pattern: RepeatPattern, nextId: () => string): TentLayout {
  const source = layout.items.find((entry) => entry.id === sourceId);
  if (!source) throw new Error("Select an object to repeat.");
  const counts = [pattern.columns, pattern.rows], limit = DESIGNER.repeat.maxPerAxis;
  if (counts.some((count) => !Number.isInteger(count) || count < 1 || count > limit)) throw new Error(`Use 1 to ${limit} copies per direction.`);
  if (![pattern.gapX, pattern.gapZ].every((gap) => Number.isFinite(gap) && gap >= 0)) throw new Error("Gaps cannot be negative.");
  const [width, , depth] = footprint(source);
  // Grow away from the nearer wall so a source in any corner fills the space.
  const directions = [source.position[0] > 0 ? -1 : 1, source.position[2] > 0 ? -1 : 1];
  let next = layout;
  for (let row = 0; row < pattern.rows; row++) for (let column = 0; column < pattern.columns; column++) {
    if (!row && !column) continue;
    const target: Vec3 = [source.position[0] + directions[0] * column * (width + pattern.gapX), source.position[1], source.position[2] + directions[1] * row * (depth + pattern.gapZ)];
    const copy = { ...copyOf(source, nextId()), position: target, free: true };
    delete copy.socket;
    const placed = placeItem(copy, layout.tent, layout.grid);
    if (placed.position.some((value, axis) => Math.abs(value - target[axis]) > 1e-6)) throw new Error("The pattern does not fit. Use fewer copies or a smaller gap.");
    if (next.items.some((other) => other.id !== source.parentId && boxesIntersect(placed, other))) throw new Error("The pattern would overlap other objects.");
    next = append(next, placed);
  }
  return next;
}

/** Removes an object. Anything it carried drops to the floor. */
export function removeItem(layout: TentLayout, id: string): TentLayout {
  const loads = layout.items.filter((entry) => entry.parentId === id);
  const dropped = { ...layout, items: layout.items.filter((entry) => entry.id !== id).map((entry) => entry.parentId === id ? { ...detached(entry), position: [entry.position[0], 0, entry.position[2]] as Vec3 } : entry) };
  const { items } = loads.reduce(carryChildren, dropped);
  return { ...layout, items, ...(layout.connections ? { connections: layout.connections.filter((link) => link.from.itemId !== id && link.to.itemId !== id) } : {}) };
}

// ---- Persistence, export and import -----------------------------------------------------

/** Validates a stored or imported layout, upgrading version 1 layouts (tent only, no parameters). */
export function parseTentLayout(raw: string | null): TentLayout {
  if (raw === null) return initialTentLayout();
  return validateLayout(JSON.parse(raw));
}
export function validateLayout(input: unknown): TentLayout {
  const value = input as Partial<Omit<TentLayout, "version" | "items">> & { version?: number; items?: Array<Partial<LayoutItem>> };
  const vector = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  if (!value || typeof value !== "object" || (value.version !== 1 && value.version !== 2)) throw new Error('Unsupported layout version');
  const environment: Environment = value.version === 1 ? "tent" : value.environment as Environment;
  if (environment !== "tent" && environment !== "outdoor") throw new Error('Invalid layout environment');
  if (!vector(value.tent) || typeof value.grid !== "number" || !gridOptions.includes(value.grid) || !Array.isArray(value.items) || value.items.length > DESIGNER.maxItems) throw new Error('Invalid saved layout');
  const name = value.version === 1 ? initialTentLayout().name : value.name;
  if (typeof name !== "string" || name.length > 80) throw new Error('Invalid layout name');
  const ids = new Set<string>();
  const items = value.items.map((item): LayoutItem => {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id) || typeof item.kind !== "string" || !catalog.some((entry) => entry.kind === item.kind) || !vector(item.size) || item.size.some((n) => n < .01 || n > spaceLimits.outdoor.max) || !vector(item.position) || typeof item.rotation !== "number" || !isValidRotation(item.rotation)) throw new Error('Invalid saved object');
    ids.add(item.id);
    if (item.props !== undefined && (typeof item.props !== "object" || Array.isArray(item.props) || item.props === null)) throw new Error('Invalid saved object');
    if ((item.free !== undefined && typeof item.free !== "boolean") || [item.parentId, item.socket].some((value) => value !== undefined && typeof value !== "string")) throw new Error('Invalid saved object');
    return {
      id: item.id, kind: item.kind, size: item.size, position: item.position, rotation: item.rotation, props: normalizeProps(item.kind, item.props),
      ...(item.free ? { free: true } : {}), ...(item.parentId ? { parentId: item.parentId } : {}), ...(item.parentId && item.socket ? { socket: item.socket } : {}), ...(item.link === undefined ? {} : { link: parseLink(item.link) }),
    };
  });
  validateAttachments(items);
  const connections = value.connections === undefined ? undefined : validateConnections(value.connections, items);
  return resizeTent({ version: 2, name, environment, tent: value.tent, grid: value.grid, items, ...(connections ? { connections } : {}), ...parseExtras(value) }, value.tent, environment);
}

function validateAttachments(items: LayoutItem[]): void {
  const occupied = new Set<string>();
  for (const item of items) {
    if (!item.parentId) continue;
    const parent = items.find((entry) => entry.id === item.parentId);
    if (!parent || parent.id === item.id || descendantIds(items, item.id).has(parent.id)) throw new Error("Invalid object attachment");
    if (!item.socket) continue;
    const socket = definitionFor(parent.kind)?.sockets.find((entry) => entry.id === item.socket);
    const key = `${parent.id}/${item.socket}`;
    if (!socket || !socketAccepts(socket, item.kind) || occupied.has(key)) throw new Error("Invalid object attachment");
    occupied.add(key);
  }
}

export const LAYOUT_FILE_FORMAT = "grownerve.layout";
export function serializeLayoutFile(layout: TentLayout, now = new Date().toISOString()): string {
  return `${JSON.stringify({ format: LAYOUT_FILE_FORMAT, version: layout.version, exported_at: now, layout }, null, 2)}\n`;
}
/** Reads an exported layout file (or a bare layout object) and validates everything in it. */
export function parseLayoutFile(text: string): TentLayout {
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new Error("This file is not valid JSON."); }
  const envelope = input as { format?: unknown; layout?: unknown };
  if (envelope && typeof envelope === "object" && "format" in envelope) {
    if (envelope.format !== LAYOUT_FILE_FORMAT) throw new Error("This is not a GrowNerve layout file.");
    return validateLayout(envelope.layout);
  }
  return validateLayout(input);
}

// ---- Summary for replication ------------------------------------------------------------

export interface LayoutSummary { area: number; counts: { name: string; count: number }[]; lightWatts: number; lightDensity: number; totalWatts: number; lightKwhPerDay: number; leds: number }
export function layoutSummary(layout: TentLayout): LayoutSummary {
  const area = layout.tent[0] * layout.tent[2];
  const counts = new Map<string, number>();
  let lightWatts = 0, totalWatts = 0, lightKwhPerDay = 0, leds = 0;
  for (const item of layout.items) {
    counts.set(itemName(item.kind), (counts.get(itemName(item.kind)) ?? 0) + 1);
    const w = typeof item.props.watts === "number" ? item.props.watts : 0;
    totalWatts += w;
    if (isLamp(item.kind)) {
      leds++;
      const draw = w * (Number(item.props.output) / 100);
      lightWatts += draw;
      lightKwhPerDay += draw * Number(item.props.photoperiod) / 1000;
    }
  }
  return { area, counts: [...counts].map(([name, count]) => ({ name, count })), lightWatts, lightDensity: area > 0 ? lightWatts / area : 0, totalWatts, lightKwhPerDay, leds };
}
