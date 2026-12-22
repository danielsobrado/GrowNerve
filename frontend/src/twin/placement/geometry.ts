import type { LayoutItem, Vec3 } from "../tentLayout";

type Box = Pick<LayoutItem, "size" | "position" | "rotation">;
const EPSILON = 1e-6;

/** Quarter turns stay exact so saved coordinates never pick up trigonometric noise. */
function turn(rotation: number): [cos: number, sin: number] {
  switch (((rotation % 360) + 360) % 360) {
    case 0: return [1, 0];
    case 90: return [0, 1];
    case 180: return [-1, 0];
    case 270: return [0, -1];
    default: return [Math.cos(rotation * Math.PI / 180), Math.sin(rotation * Math.PI / 180)];
  }
}

/** Rotates a horizontal offset the way three.js turns an object about +Y. */
export function rotateOffset(x: number, z: number, rotation: number): [number, number] {
  const [cos, sin] = turn(rotation);
  return [cos * x + sin * z, cos * z - sin * x];
}

/** World-aligned bounds of the rotated object. */
export function footprint(item: Pick<LayoutItem, "size" | "rotation">): Vec3 {
  const [cos, sin] = turn(item.rotation).map(Math.abs);
  const [w, h, d] = item.size;
  return [w * cos + d * sin, h, w * sin + d * cos];
}

function separated(a: Box, b: Box, margin: number): boolean {
  const dx = b.position[0] - a.position[0], dz = b.position[2] - a.position[2];
  const axesOf = (box: Box) => [rotateOffset(1, 0, box.rotation), rotateOffset(0, 1, box.rotation)];
  const own = axesOf(a), other = axesOf(b);
  return [...own, ...other].some(([x, z]) => {
    const extent = (axes: [number, number][], size: Vec3) => (Math.abs(axes[0][0] * x + axes[0][1] * z) * size[0] + Math.abs(axes[1][0] * x + axes[1][1] * z) * size[2]) / 2;
    return Math.abs(dx * x + dz * z) >= extent(own, a.size) + extent(other, b.size) + margin - EPSILON;
  });
}

/** Oriented-box test: separating axes on the floor plane plus a height interval. */
export function boxesIntersect(a: Box, b: Box, margin = 0): boolean {
  return a.position[1] + a.size[1] > b.position[1] + EPSILON && b.position[1] + b.size[1] > a.position[1] + EPSILON && !separated(a, b, margin);
}

export function containsPoint(item: Box, x: number, z: number): boolean {
  const [localX, localZ] = rotateOffset(x - item.position[0], z - item.position[2], -item.rotation);
  return Math.abs(localX) <= item.size[0] / 2 + EPSILON && Math.abs(localZ) <= item.size[2] / 2 + EPSILON;
}

/** Converts normalized object coordinates (ports, sockets) to the layout frame. */
export function localToWorld(item: Box, [x, y, z]: Vec3): Vec3 {
  const [offsetX, offsetZ] = rotateOffset(x * item.size[0], z * item.size[2], item.rotation);
  return [item.position[0] + offsetX, item.position[1] + y * item.size[1], item.position[2] + offsetZ];
}
