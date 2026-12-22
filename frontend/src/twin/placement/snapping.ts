import { definitionFor, type Mount } from "../componentCatalog";
import { DESIGNER } from "../designerConfig";
import { collides } from "../layoutInspection";
import { againstWall, descendantIds, footprint, freeSockets, placeItem, socketPosition, WALLS, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";
import { containsPoint } from "./geometry";

export interface Ray { origin: Vec3; direction: Vec3 }
export interface SnapSettings { grid: boolean; guides: boolean; mounts: boolean }
/** A line drawn while an edge or centre lines up with something else. */
export interface Guide { from: Vec3; to: Vec3 }
export interface Placement { item: LayoutItem; mount: Mount | "socket"; guides: Guide[]; conflicts: string[] }

const GRID_EPSILON = 1e-5;
const GUIDE_LIFT = 0.012;
type Axis = 0 | 1 | 2;

function atDistance({ origin, direction }: Ray, distance: number): Vec3 {
  return [origin[0] + direction[0] * distance, origin[1] + direction[1] * distance, origin[2] + direction[2] * distance];
}

/** Distance along the ray to an axis-aligned plane, or infinity when it is behind or parallel. */
function planeDistance(ray: Ray, axis: Axis, value: number): number {
  const distance = (value - ray.origin[axis]) / ray.direction[axis];
  return Number.isFinite(distance) && distance > 0 ? distance : Infinity;
}

export function pointOnPlane(ray: Ray, height: number): Vec3 | undefined {
  const distance = planeDistance(ray, 1, height);
  return distance === Infinity ? undefined : atDistance(ray, distance);
}

function distanceToRay({ origin, direction }: Ray, point: Vec3): { distance: number; along: number } {
  const offset = point.map((value, axis) => value - origin[axis]);
  const length = Math.hypot(...direction);
  const along = offset.reduce((sum, value, axis) => sum + value * direction[axis], 0) / length;
  return { distance: along <= 0 ? Infinity : Math.sqrt(Math.max(0, offset.reduce((sum, value) => sum + value * value, 0) - along * along)), along };
}

interface Seat { item: LayoutItem; mount: Mount | "socket"; along: number }

function detach(item: LayoutItem): LayoutItem {
  const result = { ...item };
  delete result.parentId;
  delete result.socket;
  delete result.free;
  return result;
}

function socketSeat(layout: TentLayout, item: LayoutItem, ray: Ray, excluded: Set<string>): Seat | undefined {
  let best: Seat | undefined, nearest = DESIGNER.socketRadius;
  for (const parent of layout.items) {
    if (excluded.has(parent.id)) continue;
    for (const socket of freeSockets(layout, parent, item.kind, item.id)) {
      const position = socketPosition(parent, socket, item);
      const target: Vec3 = [position[0], parent.position[1] + socket.position[1] * parent.size[1], position[2]];
      const { distance, along } = distanceToRay(ray, target);
      if (distance >= nearest) continue;
      nearest = distance;
      best = { mount: "socket", along, item: { ...item, position, rotation: parent.rotation, free: true, parentId: parent.id, socket: socket.id } };
    }
  }
  return best;
}

function surfaceSeats(layout: TentLayout, item: LayoutItem, ray: Ray, excluded: Set<string>): Seat[] {
  return layout.items.filter((parent) => !excluded.has(parent.id)).flatMap((parent) => (definitionFor(parent.kind)?.surfaces ?? []).flatMap((level): Seat[] => {
    const height = parent.position[1] + level * parent.size[1];
    // The top is reached from above only; lower shelves are reached from the side.
    if (ray.origin[1] <= height) return [];
    const along = planeDistance(ray, 1, height);
    if (along === Infinity) return [];
    const point = atDistance(ray, along);
    return containsPoint(parent, point[0], point[2]) ? [{ mount: "surface", along, item: { ...item, position: [point[0], height, point[2]], free: true, parentId: parent.id } }] : [];
  }));
}

function wallSeats(layout: TentLayout, item: LayoutItem, ray: Ray): Seat[] {
  if (layout.environment !== "tent") return [];
  return WALLS.flatMap((wall): Seat[] => {
    // Only walls seen from inside can be aimed at.
    if (ray.direction[wall.axis] * wall.side <= 0) return [];
    const along = planeDistance(ray, wall.axis, wall.side * layout.tent[wall.axis] / 2);
    if (along === Infinity) return [];
    const point = atDistance(ray, along), other: Axis = wall.axis === 0 ? 2 : 0;
    if (point[1] < 0 || point[1] > layout.tent[1] || Math.abs(point[other]) > layout.tent[other] / 2) return [];
    return [{ mount: "wall", along, item: againstWall({ ...item, position: [point[0], point[1] - item.size[1] / 2, point[2]] }, wall, layout.tent) }];
  });
}

const FREE_AXES: Record<Mount | "socket", Axis[]> = { floor: [0, 2], surface: [0, 2], ceiling: [0, 2], wall: [0, 1, 2], socket: [] };

function snapAxes(layout: TentLayout, item: LayoutItem, mount: Mount | "socket", settings: SnapSettings, excluded: Set<string>): { item: LayoutItem; guides: Guide[] } {
  const size = footprint(item);
  const wallAxis = mount === "wall" ? (item.rotation % 180 === 0 ? 2 : 0) : undefined;
  const position = [...item.position] as Vec3;
  const matches: { axis: Axis; line: number; other?: LayoutItem }[] = [];
  const others = layout.items.filter((entry) => !excluded.has(entry.id));
  for (const axis of FREE_AXES[mount].filter((entry) => entry !== wallAxis)) {
    const spanOf = (value: number, extent: number): number[] => axis === 1 ? [value, value + extent / 2, value + extent] : [value - extent / 2, value, value + extent / 2];
    const limits = axis === 1 ? [0, layout.tent[1] / 2, layout.tent[1]] : [-layout.tent[axis] / 2, 0, layout.tent[axis] / 2];
    let best: { delta: number; line: number; other?: LayoutItem } | undefined;
    if (settings.guides) {
      const own = spanOf(position[axis], size[axis]);
      const consider = (lines: number[], other?: LayoutItem) => {
        for (const line of lines) for (const edge of own) {
          const delta = line - edge;
          if (Math.abs(delta) <= DESIGNER.snapTolerance && (!best || Math.abs(delta) < Math.abs(best.delta) - GRID_EPSILON)) best = { delta, line, other };
        }
      };
      consider([limits[1]]);
      for (const other of others) consider(spanOf(other.position[axis], footprint(other)[axis]), other);
    }
    if (best) { position[axis] += best.delta; matches.push({ axis, line: best.line, other: best.other }); }
    else if (settings.grid) position[axis] = Math.round(position[axis] / layout.grid) * layout.grid;
  }
  const snapped = { ...item, position };
  return { item: snapped, guides: matches.map(({ axis, line, other }) => guideFor(layout, snapped, axis, line, other)) };
}

/** Spans both aligned objects, or the whole space for its centre line. */
function guideFor(layout: TentLayout, item: LayoutItem, axis: Axis, line: number, other?: LayoutItem): Guide {
  const along: Axis = axis === 0 ? 2 : 0;
  const reach = (entry: LayoutItem) => { const half = footprint(entry)[along] / 2; return [entry.position[along] - half, entry.position[along] + half]; };
  const ends = other ? [...reach(item), ...reach(other)] : [-layout.tent[along] / 2, layout.tent[along] / 2];
  const height = axis === 1 ? line : Math.max(item.position[1], other?.position[1] ?? 0) + GUIDE_LIFT;
  const end = (value: number): Vec3 => { const point: Vec3 = [item.position[0], height, item.position[2]]; point[axis] = line; point[along] = value; return point; };
  return { from: end(Math.min(...ends)), to: end(Math.max(...ends)) };
}

const onGrid = (value: number, grid: number) => Math.abs(value / grid - Math.round(value / grid)) < GRID_EPSILON;

/**
 * Finds where an object lands when the pointer aims along `ray`: a socket, a shelf, a wall, or the plane it already
 * rests on. `grab` keeps the point where the object was picked up under the pointer.
 */
export function placeAlongRay(layout: TentLayout, source: LayoutItem, ray: Ray, settings: SnapSettings, grab: [number, number] = [0, 0]): Placement | undefined {
  const item = detach(source);
  const mounts = definitionFor(source.kind)?.mounts ?? ["floor"];
  const excluded = descendantIds(layout.items, source.id).add(source.id);
  // An object lifted off a support returns to the floor; one hung at a set height keeps it.
  const plane = source.parentId || mounts[0] === "wall" ? 0 : source.position[1];
  const seats: Seat[] = [];
  const socket = settings.mounts ? socketSeat(layout, item, ray, excluded) : undefined;
  if (!socket) {
    if (settings.mounts && mounts.includes("surface")) seats.push(...surfaceSeats(layout, item, ray, excluded));
    if (mounts.includes("wall")) seats.push(...wallSeats(layout, item, ray));
    const along = planeDistance(ray, 1, plane);
    if (along !== Infinity && (mounts.includes("floor") || mounts.includes("ceiling") || !seats.length)) {
      const point = atDistance(ray, along);
      const inside = [0, 2].every((axis) => Math.abs(point[axis]) <= layout.tent[axis] / 2);
      seats.push({ mount: mounts.includes("ceiling") && plane > 0 ? "ceiling" : "floor", along: inside ? along : Number.MAX_VALUE, item: { ...item, position: [point[0] + grab[0], plane, point[2] + grab[1]] } });
    }
  }
  const seat = socket ?? seats.sort((a, b) => a.along - b.along)[0];
  if (!seat) return undefined;
  const { item: snapped, guides } = snapAxes(layout, seat.item, seat.mount, settings, excluded);
  const exact = Boolean(snapped.free) || snapped.position.some((value) => !onGrid(value, layout.grid));
  const candidate = { ...snapped };
  if (exact) candidate.free = true; else delete candidate.free;
  const placed = placeItem(candidate, layout.tent, layout.grid);
  return { item: placed, mount: seat.mount, guides, conflicts: layout.items.filter((other) => !excluded.has(other.id) && collides(placed, other, layout.items)).map((other) => other.id) };
}
