import { describe, expect, it } from "vitest";
import { definitionFor } from "../componentCatalog";
import { layoutOverlaps } from "../layoutInspection";
import { addItem, attachToSocket, createItem, duplicateItem, initialTentLayout, insertItem, parseTentLayout, removeItem, repeatItem, resizeTent, updateItem, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";
import { boxesIntersect, footprint, localToWorld } from "./geometry";
import { placeAlongRay, type Ray, type SnapSettings } from "./snapping";

const settings: SnapSettings = { grid: true, guides: false, mounts: true };
const down = (x: number, z: number): Ray => ({ origin: [x, 5, z], direction: [0, -1, 0] });
const box = (position: Vec3, size: Vec3, rotation = 0) => ({ position, size, rotation });
const at = (layout: TentLayout, id: string) => layout.items.find((entry) => entry.id === id)!;
const put = (layout: TentLayout, kind: string, id: string, position: Vec3, extra: Partial<LayoutItem> = {}) => insertItem(layout, { ...createItem(layout, kind, id), position, ...extra });

describe("oriented geometry", () => {
  it("grows the footprint of an angled object and keeps quarter turns exact", () => {
    expect(footprint({ size: [1, 2, 0.5], rotation: 90 })).toEqual([0.5, 2, 1]);
    const [width, , depth] = footprint({ size: [1, 2, 1], rotation: 45 });
    expect(width).toBeCloseTo(Math.SQRT2);
    expect(depth).toBeCloseTo(Math.SQRT2);
  });
  it("separates angled boxes whose world bounds overlap", () => {
    const bar = box([0, 0, 0], [2, 1, 0.1], 45), corner = box([0.6, 0, 0.6], [0.2, 1, 0.2]);
    expect(boxesIntersect(bar, corner)).toBe(false);
    expect(boxesIntersect(bar, box([0.6, 0, -0.6], [0.2, 1, 0.2]))).toBe(true);
    expect(boxesIntersect(box([0, 0, 0], [1, 1, 1]), box([0, 1, 0], [1, 1, 1]))).toBe(false);
  });
  it("maps object coordinates with the same handedness as three.js", () => {
    expect(localToWorld(box([1, 0, 0], [2, 1, 1], 90), [0.5, 1, 0]).map((value) => value + 0)).toEqual([1, 1, -1]);
  });
});

describe("pointer placement", () => {
  it("snaps to the grid, or stays exact when snapping is off", () => {
    const layout = initialTentLayout(), pot = createItem(layout, "pot_nursery", "pot");
    expect(placeAlongRay(layout, pot, down(0.23, -0.38), settings)?.item).toMatchObject({ position: [0.2, 0, -0.4] });
    const exact = placeAlongRay(layout, pot, down(0.23, -0.38), { ...settings, grid: false })!.item;
    expect(exact.position).toEqual([0.23, 0, -0.38]);
    expect(exact.free).toBe(true);
  });
  it("lines edges and centres up with neighbours before using the grid", () => {
    const layout = put(initialTentLayout(), "pot_ceramic", "a", [0.33, 0, 0], { free: true });
    const placed = placeAlongRay(layout, createItem(layout, "pot_nursery", "b"), down(0.35, 0.7), { ...settings, guides: true })!;
    expect(placed.item.position[0]).toBeCloseTo(0.34);
    expect(placed.guides.length).toBeGreaterThan(0);
    expect(placed.conflicts).toEqual([]);
  });
  it("stands objects on tables and picks the shelf under the pointer", () => {
    const layout = put(initialTentLayout(), "grow_table", "table", [0, 0, 0]);
    const placed = placeAlongRay(layout, createItem(layout, "pot_nursery", "pot"), down(0.2, 0.1), settings)!;
    expect(placed).toMatchObject({ mount: "surface", conflicts: [], item: { parentId: "table", position: [0.2, 0.7, 0.1] } });
    const rack = put(initialTentLayout(), "shelf_rack", "rack", [0, 0, 0]);
    const side = placeAlongRay(rack, createItem(rack, "seedling_tray", "tray"), { origin: [0, 1.0, 2], direction: [0, -0.15, -1] }, settings)!;
    expect(side.item.parentId).toBe("rack");
    expect(side.item.position[1]).toBeCloseTo(0.39 * 1.8);
  });
  it("mounts wall equipment flush and facing inward", () => {
    const layout = initialTentLayout();
    const placed = placeAlongRay(layout, createItem(layout, "controller", "c"), { origin: [3, 1.4, 0], direction: [-1, -0.05, 0] }, settings)!;
    expect(placed).toMatchObject({ mount: "wall", item: { rotation: 90, free: true } });
    expect(placed.item.position[0]).toBeCloseTo(-1.2 + 0.04 + 0.02);
  });
  it("plugs plants and probes into free sockets only", () => {
    let layout = put(initialTentLayout(), "reservoir", "tank", [0, 0, 0]);
    const cup = definitionFor("reservoir")!.sockets[0];
    const [x, , z] = localToWorld(at(layout, "tank"), cup.position);
    const first = placeAlongRay(layout, createItem(layout, "plant", "p1"), down(x, z), settings)!;
    expect(first).toMatchObject({ mount: "socket", item: { parentId: "tank", socket: "cup_1" } });
    layout = insertItem(layout, first.item);
    expect(placeAlongRay(layout, createItem(layout, "plant", "p2"), down(x, z), settings)?.item.socket).not.toBe("cup_1");
    expect(placeAlongRay(layout, createItem(layout, "pot_nursery", "pot"), down(x, z), settings)?.mount).toBe("surface");
  });
  it("reports collisions and hangs lights at their own height", () => {
    const layout = put(initialTentLayout(), "pot_nursery", "a", [0, 0, 0]);
    expect(placeAlongRay(layout, createItem(layout, "pot_nursery", "b"), down(0.1, 0), settings)?.conflicts).toEqual(["a"]);
    const light = createItem(layout, "led_panel", "led");
    expect(placeAlongRay(layout, light, down(0, 0), settings)).toMatchObject({ mount: "ceiling", conflicts: [], item: { position: [0, light.position[1], 0] } });
  });
});

describe("attached objects", () => {
  const planted = () => {
    const layout = put(initialTentLayout(), "reservoir", "tank", [0, 0, 0]);
    return addItem(layout, "plant", "lettuce", "tank");
  };
  it("follow their parent when it moves, turns or is resized", () => {
    let layout = planted();
    const before = at(layout, "lettuce").position;
    layout = updateItem(layout, { ...at(layout, "tank"), position: [0.5, 0, 0.3] });
    at(layout, "lettuce").position.forEach((value, axis) => expect(value).toBeCloseTo(before[axis] + [0.5, 0, 0.3][axis]));
    layout = updateItem(layout, { ...at(layout, "tank"), rotation: 90 });
    const cup = definitionFor("reservoir")!.sockets[0], [x, , z] = localToWorld(at(layout, "tank"), cup.position);
    expect(at(layout, "lettuce").position[0]).toBeCloseTo(x);
    expect(at(layout, "lettuce").position[2]).toBeCloseTo(z);
    expect(at(layout, "lettuce").rotation).toBe(90);
  });
  it("keep their offset when the space shrinks around the parent", () => {
    let layout = put(initialTentLayout(), "grow_table", "table", [0.5, 0, 0]);
    layout = put(layout, "pot_nursery", "pot", [0.6, 0.7, 0.1], { parentId: "table", free: true });
    layout = resizeTent(layout, [1.5, 2.6, 2.4]);
    expect(at(layout, "pot").position[0] - at(layout, "table").position[0]).toBeCloseTo(0.1);
  });
  it("do not count as overlaps, duplicate into the next socket and drop when the parent goes", () => {
    let layout = duplicateItem(planted(), "lettuce", "second");
    expect(at(layout, "second")).toMatchObject({ parentId: "tank", socket: "cup_2" });
    expect(layoutOverlaps(layout)).toEqual([]);
    expect(parseTentLayout(JSON.stringify(layout))).toEqual(layout);
    layout = removeItem(layout, "tank");
    expect(at(layout, "lettuce").parentId).toBeUndefined();
    expect(at(layout, "lettuce").position[1]).toBe(0);
  });
  it("rejects dangling, cyclic and doubly occupied attachments in files", () => {
    const layout = duplicateItem(planted(), "lettuce", "second");
    const change = (id: string, patch: Partial<LayoutItem>) => JSON.stringify({ ...layout, items: layout.items.map((entry) => entry.id === id ? { ...entry, ...patch } : entry) });
    expect(() => parseTentLayout(change("second", { socket: "cup_1" }))).toThrow(/attachment/);
    expect(() => parseTentLayout(change("second", { parentId: "missing" }))).toThrow(/attachment/);
    expect(() => parseTentLayout(change("tank", { parentId: "lettuce" }))).toThrow(/attachment/);
  });
  it("returns nothing once every matching socket is taken", () => {
    const layout = put(initialTentLayout(), "pot_nursery", "pot", [0, 0, 0]);
    const full = addItem(layout, "plant_basil", "basil", "pot");
    expect(at(full, "basil").parentId).toBe("pot");
    expect(attachToSocket(full, createItem(full, "plant", "x"), at(full, "pot"))).toBeUndefined();
  });
});

describe("repeat tool", () => {
  const ids = () => { let next = 0; return () => `copy-${next++}`; };
  it("fills a grid of copies away from the nearest corner", () => {
    const layout = put(initialTentLayout(), "pot_nursery", "a", [-1, 0, -1]);
    const repeated = repeatItem(layout, "a", { columns: 4, rows: 3, gapX: 0.1, gapZ: 0.2 }, ids());
    expect(repeated.items).toHaveLength(12);
    expect(layoutOverlaps(repeated)).toEqual([]);
    expect(repeated.items.at(-1)!.position).toEqual([0.2, 0, 0]);
  });
  it("changes nothing when the pattern cannot fit", () => {
    const layout = put(initialTentLayout(), "pot_nursery", "a", [-1, 0, -1]);
    expect(() => repeatItem(layout, "a", { columns: 9, rows: 1, gapX: 0.1, gapZ: 0 }, ids())).toThrow(/does not fit/);
    const blocked = put(layout, "pot_nursery", "b", [-0.6, 0, -1]);
    expect(() => repeatItem(blocked, "a", { columns: 2, rows: 1, gapX: 0.1, gapZ: 0 }, ids())).toThrow(/overlap/);
  });
});
