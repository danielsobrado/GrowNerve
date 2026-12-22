import { color, float, mix, mx_noise_float, mx_worley_noise_float, positionGeometry, sin, smoothstep, vec2, vec3 } from "three/tsl";
import { MeshPhysicalNodeMaterial, type Node } from "three/webgpu";
import type { FruitLook } from "../cropCatalog";

const around = positionGeometry.z.atan(positionGeometry.x), down = positionGeometry.y.negate();
const white = vec3(1);

/** Pattern multiplied over each fruit's own ripeness colour. */
const SKINS: Record<FruitLook["skin"], () => Node<"vec3">> = {
  smooth: () => white.mul(mx_noise_float(positionGeometry.mul(2.4)).mul(0.12).add(1)),
  bumpy: () => white.mul(smoothstep(0.1, 0.32, mx_worley_noise_float(vec2(around.mul(2.2), down.mul(14)))).mul(0.35).add(0.72)),
  seeded: () => mix(color("#f5d98a").rgb, white, smoothstep(0.08, 0.17, mx_worley_noise_float(vec2(around.mul(2.4), down.mul(9))))),
  bloom: () => mix(white, vec3(1.9, 2, 2.2), smoothstep(-0.1, 0.6, mx_noise_float(positionGeometry.mul(2.2))).mul(0.4)),
  drupes: () => white.mul(smoothstep(0, 0.62, mx_worley_noise_float(vec2(around.mul(1.9), down.mul(7)))).oneMinus().mul(0.75).add(0.45)),
  netted: () => mix(vec3(1.35, 1.25, 1.1), white.mul(0.72), smoothstep(0.02, 0.16, mx_noise_float(vec2(around.mul(4), down.mul(9))).abs())),
  striped: () => mix(vec3(1.9, 1.75, 1.3), white.mul(0.42), smoothstep(-0.25, 0.25, sin(around.mul(9).add(mx_noise_float(positionGeometry.mul(vec3(3, 9, 3))).mul(1.8))))),
  kernels: () => white.mul(sin(around.mul(14)).abs().mul(sin(down.mul(58)).abs()).pow(0.4).mul(0.5).add(0.55)),
  scales: () => white.mul(smoothstep(0.05, 0.5, sin(around.mul(5).add(down.mul(22))).abs().mul(sin(around.mul(5).sub(down.mul(22))).abs())).mul(0.75).add(0.4)),
  warty: () => white.mul(smoothstep(0.05, 0.4, mx_worley_noise_float(vec2(around.mul(3), down.mul(12)))).oneMinus().mul(0.55).add(0.72)),
  fuzzy: () => white.mul(mx_noise_float(positionGeometry.mul(vec3(26, 70, 26))).mul(0.28).add(0.95)),
  peel: () => white.mul(smoothstep(0, 0.3, mx_worley_noise_float(positionGeometry.mul(9))).mul(0.14).add(0.88)),
};

export function createFruitMaterial(skin: FruitLook["skin"], gloss: number): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({ roughness: 0.55 - gloss * 0.3, clearcoat: gloss * 0.8, clearcoatRoughness: 0.18, side: 2 });
  // Darker around the stalk and warmer where light passes through the edge.
  material.colorNode = SKINS[skin]().mul(float(0.78).add(smoothstep(0, 0.14, down).mul(0.22)));
  return material;
}
