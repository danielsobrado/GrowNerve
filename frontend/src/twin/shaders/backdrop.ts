import { color, float, mix, mx_fractal_noise_float, mx_noise_float, normalize, normalView, positionWorld, screenUV, smoothstep, vec2, vec3 } from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { GRAPHICS } from "../rendering/graphicsConfig";

/** Soft studio falloff behind the scene: brightest near the horizon line, dark at the edges. */
export function backdropNode(horizon = GRAPHICS.backdrop.horizon, zenith = GRAPHICS.backdrop.zenith): Node<"vec3"> {
  const distance = screenUV.sub(vec2(0.5, 0.42)).mul(vec2(0.85, 1.15)).length();
  return mix(color(horizon), color(zenith), smoothstep(0.02, 0.72, distance));
}

/** Tangent-plane bump for surfaces facing up, driven by a height field in world XZ. */
function floorNormal(height: (point: Node<"vec2">) => Node<"float">, strength: number) {
  const step = 0.004, point = positionWorld.xz;
  const center = height(point);
  const slope = vec2(height(point.add(vec2(step, 0))).sub(center), height(point.add(vec2(0, step))).sub(center)).mul(strength / step);
  return normalize(normalView.add(vec3(slope.x.negate(), slope.y, 0)));
}

/** Power-trowelled concrete with mottling, worn gloss and hairline scratches; it dissolves into the backdrop. */
export function createFloorMaterial(fade: { start: number; end: number }): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ transparent: true, metalness: 0 });
  const point = positionWorld.xz;
  const mottling = mx_fractal_noise_float(point.mul(1.3), 4);
  const stain = smoothstep(0.05, 0.5, mx_fractal_noise_float(point.mul(0.45).add(9.2), 3));
  const speckle = mx_noise_float(point.mul(150)).mul(0.05);
  const base = color(GRAPHICS.backdrop.floor);
  material.colorNode = base.mul(float(0.9).add(mottling.mul(0.14)).add(speckle)).mul(mix(float(1), float(0.86), stain));
  material.roughnessNode = float(0.7).add(mottling.mul(0.16)).sub(stain.mul(0.08)).clamp(0.4, 0.95);
  material.normalNode = floorNormal((uv) => mx_noise_float(uv.mul(38)).mul(0.0008), 0.22);
  material.opacityNode = float(1).sub(smoothstep(fade.start, fade.end, point.length()));
  return material;
}

/** Outdoor ground: patchy turf with a tilled soil bed inside the plot. */
export function createGroundMaterial(plot: { width: number; depth: number }, fade: { start: number; end: number }): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ transparent: true, metalness: 0, roughness: 1 });
  const point = positionWorld.xz;
  const wobble = mx_noise_float(point.mul(5)).mul(0.05);
  const outside = point.abs().sub(vec2(plot.width / 2, plot.depth / 2));
  const bed = float(1).sub(smoothstep(-0.03, 0.05, outside.x.max(outside.y).add(wobble)));
  const blades = mx_noise_float(point.mul(vec2(120, 34))).mul(0.5).add(0.5);
  const turf = mix(color("#23381b"), color("#587338"), blades.mul(0.6).add(mx_fractal_noise_float(point.mul(0.8), 3).mul(0.18)).clamp(0, 1));
  const furrow = point.x.mul(Math.PI * 2 / 0.3).sin().mul(0.5).add(0.5);
  const crumbs = mx_fractal_noise_float(point.mul(28), 3);
  const soil = mix(color("#24170f"), color("#6a4a31"), furrow.mul(0.45).add(crumbs.mul(0.6)).add(0.2).clamp(0, 1));
  material.colorNode = mix(turf, soil, bed);
  material.normalNode = floorNormal((uv) => mix(mx_noise_float(uv.mul(55)).mul(0.004), uv.x.mul(Math.PI * 2 / 0.3).sin().mul(0.012).add(mx_noise_float(uv.mul(30)).mul(0.006)), bed), 0.55);
  material.opacityNode = float(1).sub(smoothstep(fade.start, fade.end, point.length()));
  return material;
}
