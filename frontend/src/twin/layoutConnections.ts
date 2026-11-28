import { z } from "zod";
import { portsFor, type ComponentPort } from "./componentCatalog";
import type { LayoutItem, TentLayout, Vec3 } from "./tentLayout";

const endpoint = z.object({ itemId: z.string().min(1).max(128), portId: z.string().min(1).max(64) }).strict();
const link = z.object({ id: z.string().min(1).max(128), from: endpoint, to: endpoint }).strict();
export type ConnectionEndpoint = z.infer<typeof endpoint>;
export type LayoutConnection = z.infer<typeof link>;
export type ResolvedEndpoint = { item: LayoutItem; port: ComponentPort };

export function resolveEndpoint(items: LayoutItem[], endpoint: ConnectionEndpoint): ResolvedEndpoint | undefined {
  const item = items.find((entry) => entry.id === endpoint.itemId);
  const port = item && portsFor(item.kind).find((entry) => entry.id === endpoint.portId);
  return item && port ? { item, port } : undefined;
}

const endpointKey = (endpoint: ConnectionEndpoint) => JSON.stringify([endpoint.itemId, endpoint.portId]);
export function validateConnections(input: unknown, items: LayoutItem[]): LayoutConnection[] {
  const links = z.array(link).max(200).parse(input);
  const ids = new Set<string>(), pairs = new Set<string>(), counts = new Map<string, number>();
  for (const connection of links) {
    if (ids.has(connection.id)) throw new Error("Duplicate connection identity.");
    ids.add(connection.id);
    const from = resolveEndpoint(items, connection.from), to = resolveEndpoint(items, connection.to);
    if (!from || !to || from.item.id === to.item.id) throw new Error("Connection requires two existing distinct equipment objects and ports.");
    if (from.port.direction !== "out" || to.port.direction !== "in" || from.port.medium !== to.port.medium) throw new Error("Incompatible connection ports.");
    const a = endpointKey(connection.from), b = endpointKey(connection.to);
    const pair = JSON.stringify([a, b]);
    if (pairs.has(pair)) throw new Error("Duplicate connection.");
    pairs.add(pair);
    for (const [key, capacity] of [[a, from.port.capacity], [b, to.port.capacity]] as const) {
      const next = (counts.get(key) ?? 0) + 1;
      if (next > capacity) throw new Error("Connection port capacity exceeded.");
      counts.set(key, next);
    }
  }
  return links;
}

export function addConnection(layout: TentLayout, connection: LayoutConnection): TentLayout {
  return { ...layout, connections: validateConnections([...(layout.connections ?? []), connection], layout.items) };
}

export function removeConnection(layout: TentLayout, id: string): TentLayout {
  const connections = (layout.connections ?? []).filter((entry) => entry.id !== id);
  return { ...layout, connections };
}

export function portPosition({ item, port }: ResolvedEndpoint): Vec3 {
  const [x, y, z] = port.position.map((value, axis) => value * item.size[axis]);
  const angle = item.rotation * Math.PI / 180;
  return [item.position[0] + Math.cos(angle) * x + Math.sin(angle) * z,
    item.position[1] + y,
    item.position[2] - Math.sin(angle) * x + Math.cos(angle) * z];
}

export function connectionGeometry(layout: TentLayout) {
  return (layout.connections ?? []).flatMap((connection) => {
    const from = resolveEndpoint(layout.items, connection.from), to = resolveEndpoint(layout.items, connection.to);
    if (!from || !to) return [];
    const start = portPosition(from), end = portPosition(to);
    return [{ connection, medium: from.port.medium, start, end, length: Math.hypot(start[0] - end[0], start[1] - end[1], start[2] - end[2]) }];
  });
}
