import { AdditiveBlending, Color, DoubleSide, Vector2, type Texture } from "three";
import { cameraPosition, color, float, fwidth, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, type Node } from "three/webgpu";

const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp(0, 1);
const METRE = 1;

/** Coverage of grid lines at `step`, antialiased by screen-space derivatives so distant lines never shimmer. */
function lines(point: Node<"vec2">, step: Node<"float">, width: number): Node<"float"> {
  const cell = point.div(step), footprint = fwidth(cell);
  const distance = cell.sub(0.5).fract().sub(0.5).abs().div(footprint.max(0.0001));
  const coverage = vec2(1).sub(distance.sub(width * 0.5).clamp(0, 1));
  // Lines closer than two pixels merge into an even tone.
  const fade = vec2(1).sub(footprint.mul(2).clamp(0, 1));
  return coverage.x.mul(fade.x).max(coverage.y.mul(fade.y));
}

/** Snapping grid: minor steps, metre lines and brighter centre axes. */
export function createGridMaterial() {
  const step = uniform(0.1), size = uniform(new Vector2(1, 1));
  const point = positionWorld.xz;
  const minor = lines(point, step, 0.2).mul(0.2), major = lines(point, float(METRE), 0.6).mul(0.45);
  const axis = point.abs().div(fwidth(point).max(0.00001));
  const center = float(1).sub(axis.x.min(axis.y).sub(0.2).clamp(0, 1)).mul(0.6);
  const edge = size.mul(0.5).sub(point.abs());
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = mix(color("#8fc27c"), color("#f2d15b"), center);
  material.opacityNode = minor.max(major).max(center).mul(smoothstep(0, 0.02, edge.x.min(edge.y)));
  return { material, step, size };
}

/** Projected shell around a selected, hovered or pending object. Turns red when the spot is taken. */
export function createHologramMaterial() {
  const tint = uniform(new Color("#9be07f")), strength = uniform(1);
  const scan = sin(positionWorld.y.mul(90).sub(time.mul(3))).mul(0.5).add(0.5);
  const sweep = smoothstep(0.94, 1, sin(positionLocal.y.mul(3).sub(time.mul(1.8))).mul(0.5).add(0.5));
  const border = uv().sub(0.5).abs().mul(2);
  const edge = smoothstep(0.9, 1, border.x.max(border.y));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  material.colorNode = tint;
  material.opacityNode = float(0.035).add(scan.mul(0.02)).add(sweep.mul(0.1)).add(edge.mul(0.26)).add(float(1).sub(facing).pow(3).mul(0.12)).mul(strength);
  return { material, tint, strength };
}

/** Coverage volume of a sensor: a rim-lit shell with pulses travelling outward. */
export function createFieldMaterial(tint: string) {
  const pulse = smoothstep(0.75, 1, sin(positionLocal.length().mul(14).sub(time.mul(2.4))).mul(0.5).add(0.5));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  material.colorNode = color(tint);
  material.opacityNode = float(1).sub(facing).pow(2.2).mul(0.42).add(pulse.mul(0.05)).add(0.02);
  return material;
}

/** Perceptually ordered light ramp: indigo shade, green, amber, near-white hot spots. */
export const LIGHT_RAMP = ["#1b1246", "#225a8c", "#2c9c78", "#a9c93a", "#f7b733", "#fff4cf"];

/** Light map with smooth contour lines at each tenth of the peak. */
export function createLightMapMaterial(map: Texture) {
  const level = texture(map, uv()).r.clamp(0, 1);
  const position = level.mul(LIGHT_RAMP.length - 1);
  const ramp = LIGHT_RAMP.slice(1).reduce<Node<"vec3">>((shade, stop, index) => mix(shade, color(stop), position.sub(index).clamp(0, 1)), color(LIGHT_RAMP[0]).rgb);
  const bands = level.mul(10), width = fwidth(bands).max(0.0001);
  const contour = float(1).sub(bands.sub(0.5).fract().sub(0.5).abs().div(width).clamp(0, 1));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
  material.colorNode = mix(ramp, vec3(1), contour.mul(0.55));
  material.opacityNode = float(0.7);
  return material;
}

/** Hose or cable with packets travelling along it. The tube's uv.x runs from start to end. */
export function createFlowMaterial(tint: string, length: number, translucent: boolean) {
  const travel = uv().x.mul(Math.max(1, length * 3)).sub(time.mul(0.9)).fract();
  const packet = smoothstep(0.62, 0.86, travel).mul(float(1).sub(smoothstep(0.88, 1, travel)));
  const material = new MeshPhysicalNodeMaterial({ transparent: translucent, roughness: 0.25, clearcoat: 0.8 });
  material.colorNode = color(tint).mul(translucent ? 0.8 : 0.35);
  material.emissiveNode = color(tint).mul(packet.mul(1.5).add(0.05));
  if (translucent) material.opacityNode = packet.mul(0.35).add(0.55);
  return material;
}

/** Glowing band around a selected object in the operational view. */
export function createHaloMaterial() {
  const tint = uniform(new Color("#9be07f"));
  const angle = positionLocal.y.atan(positionLocal.x);
  const dash = smoothstep(0.2, 0.35, sin(angle.mul(24).add(time.mul(1.4))).mul(0.5).add(0.5));
  const radius = positionLocal.xy.length();
  const rim = float(1).sub(smoothstep(0, 0.03, radius.sub(0.97).abs()));
  const glow = smoothstep(0.7, 1, radius).mul(float(1).sub(smoothstep(0.985, 1, radius)));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  material.colorNode = tint;
  material.opacityNode = rim.mul(dash.mul(0.6).add(0.35)).add(glow.mul(0.16)).clamp(0, 1);
  return { material, tint };
}
