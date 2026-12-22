import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { localToWorld, rotateOffset } from "../placement/geometry";
import type { LayoutItem, Vec3 } from "../tentLayout";

/** solid: stops light and air. leaf: absorbs light with depth and slows air. screen: a slatted or wire deck. */
export type BlockKind = "solid" | "leaf" | "screen";
export interface Block { id: string; kind: BlockKind; center: Vec3; half: Vec3; rotation: number; /** One-sided leaf area per volume, m²/m³. */ leafDensity: number }

const DECK_THICKNESS = 0.02;
/** Shapes that fill only part of their bounding box. */
const FILL: Partial<Record<string, number>> = { tower: 0.45, carbon_filter: 0.89, fan_clip: 0.7, fan_inline: 0.8, fan_wall: 0.7, fan_ceiling: 0.2, led_bulb: 0.6, hanging_basket: 0.8, fan_pedestal: 0.4, stacked_planter: 0.7, barrel_planter: 0.88, rain_barrel: 0.88 };
/** Too thin to matter next to a solver cell. */
const PROBES = new Set(["sensor_ph", "sensor_ec", "sensor_temp", "sensor_level", "sensor_do", "sensor_soil", "sensor_orp", "sensor_npk", "sensor_airspeed", "sensor_wetness", "sensor_stem", "sensor_weather", "trellis_panel", "mister", "trellis_arch", "irrigation_sprinkler", "led_strip", "heat_mat", "sensor_dewpoint", "sensor_sapflow", "sensor_tensiometer", "sensor_soil_ph", "sensor_turbidity", "sensor_insect"]);

/** Reduces equipment to the boxes the solvers see. */
export function blocksFor(items: LayoutItem[]): Block[] {
  return items.flatMap((item): Block[] => {
    const definition = definitionFor(item.kind);
    if (!definition || PROBES.has(item.kind)) return [];
    const block = (kind: BlockKind, low: number, high: number, fill = 1): Block => ({
      id: item.id, kind, rotation: item.rotation, leafDensity: cropFor(item.kind)?.physiology.leafAreaDensity ?? 0, center: localToWorld(item, [0, (low + high) / 2, 0]),
      half: [item.size[0] * fill / 2, item.size[1] * (high - low) / 2, item.size[2] * fill / 2],
    });
    if (definition.category === "plant") return [block("leaf", item.socket ? definition.seat : 0, 1)];
    if (definition.category === "support") return definition.surfaces.map((level) => block("screen", Math.max(0, level - DECK_THICKNESS / item.size[1]), level));
    // Only the bowl of a hanging basket is solid; the rest is chain.
    return [block("solid", 0, item.kind === "hanging_basket" ? 0.34 : 1, FILL[item.kind])];
  });
}

export function blockContains({ center, half, rotation }: Block, point: Vec3): boolean {
  const [x, z] = rotateOffset(point[0] - center[0], point[2] - center[2], -rotation);
  return Math.abs(x) <= half[0] && Math.abs(point[1] - center[1]) <= half[1] && Math.abs(z) <= half[2];
}

export const leafAreaOf = ({ half, leafDensity }: Block): number => 8 * half[0] * half[1] * half[2] * leafDensity;
