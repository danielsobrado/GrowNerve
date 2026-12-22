import { AdditiveBlending, Color, DoubleSide } from "three";
import { cameraPosition, color, float, mix, mx_fractal_noise_float, mx_noise_float, normalWorld, positionLocal, positionWorld, sin, smoothstep, time, uniform, uv, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshSSSNodeMaterial, MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { bumpNormal } from "./bump";

const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp(0, 1);

/** Diode surface: a hot core inside a tinted phosphor halo. `level` runs 0–1. */
export function createDiodeMaterial(tint: string) {
  const level = uniform(1), emission = uniform(new Color(tint));
  const material = new MeshStandardNodeMaterial({ name: "LED emitter", roughness: 0.3 });
  material.colorNode = mix(color("#3a3830"), emission, 0.4);
  material.emissiveNode = mix(emission, vec3(1), facing.pow(3).mul(0.55)).mul(level).mul(3.2);
  return { material, level, emission };
}

/** Faint light shaft under a fixture. Geometry runs from y = 0 (fixture) to y = -1 (floor). */
export function createLightShaftMaterial(tint: string) {
  const level = uniform(1), emission = uniform(new Color(tint));
  const depth = positionLocal.y.negate().clamp(0, 1);
  const dust = mx_noise_float(positionWorld.mul(5).add(vec3(0, time.mul(0.05), time.mul(0.03)))).mul(0.35).add(0.75);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: true });
  material.colorNode = emission;
  material.opacityNode = float(1).sub(depth).pow(1.7).mul(facing.pow(1.4)).mul(dust).mul(level).mul(0.12);
  return { material, level, emission };
}

/** Lettuce and other foliage: back-lit tissue, blistered relief and a gentle sway that grows with height. */
export function createLeafMaterial() {
  const material = new MeshSSSNodeMaterial({ vertexColors: true, side: DoubleSide });
  const blotch = mx_fractal_noise_float(positionLocal.mul(9), 3);
  const cells = mx_noise_float(positionLocal.mul(120));
  // Vertex colours were authored to sit under a leaf photo, so the tint brings them back to living foliage.
  material.colorNode = color("#8fae6a").mul(float(1).add(blotch.mul(0.22)).add(cells.mul(0.1)));
  material.roughnessNode = float(0.62).add(blotch.mul(0.14)).clamp(0.4, 0.85);
  material.normalNode = bumpNormal((point) => mx_noise_float(point.mul(46)).mul(0.006).add(mx_noise_float(point.mul(120)).mul(0.0012)), 0.8, 0.004);
  material.thicknessColorNode = color("#7fb52e").mul(0.3);
  material.thicknessDistortionNode = float(0.35);
  material.thicknessAmbientNode = float(0.03);
  material.thicknessAttenuationNode = float(0.35);
  material.thicknessPowerNode = float(3);
  material.thicknessScaleNode = float(1.6);
  const reach = positionLocal.xz.length().mul(positionLocal.y.add(0.12).max(0));
  const phase = positionWorld.x.mul(3.1).add(positionWorld.z.mul(2.3));
  const sway = sin(time.mul(1.3).add(phase)).add(sin(time.mul(2.9).add(phase.mul(1.7))).mul(0.4)).mul(0.035);
  material.positionNode = positionLocal.add(vec3(sway, sway.mul(0.35), sway.mul(-0.6)).mul(reach));
  return material;
}

/** Quilted reflective film: embossed diamonds over soft wrinkles. */
export function createLiningMaterial() {
  const material = new MeshPhysicalNodeMaterial({ side: DoubleSide, metalness: 0.6 });
  const wrinkles = mx_fractal_noise_float(positionLocal.mul(6), 3);
  material.colorNode = color("#a9b0ad").mul(float(0.92).add(wrinkles.mul(0.1)));
  material.roughnessNode = float(0.46).add(wrinkles.mul(0.12)).clamp(0.25, 0.8);
  const ridge = (value: Node<"float">) => value.fract().sub(0.5).abs().mul(2);
  material.normalNode = bumpNormal((point) => {
    const quilt = ridge(point.x.add(point.y).mul(13)).max(ridge(point.x.sub(point.y).mul(13)));
    return smoothstep(0.72, 1, quilt).mul(-0.0022).add(mx_noise_float(point.mul(11)).mul(0.004));
  }, 0.75, 0.003);
  return material;
}

/** Nutrient solution: drifting ripples, caustic veins and depth tint. */
export function createWaterMaterial(tint = "#4fb7a6") {
  const material = new MeshPhysicalNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.08, metalness: 0 });
  const drift = vec3(time.mul(0.05), time.mul(0.03), time.mul(-0.04));
  const veins = float(1).sub(mx_noise_float(positionLocal.mul(9).add(drift.mul(6))).abs().mul(3.2)).clamp(0, 1).pow(5);
  material.colorNode = color(tint);
  material.emissiveNode = color("#9df3df").mul(veins).mul(0.28);
  material.opacityNode = mix(float(0.62), float(0.26), facing);
  material.normalNode = bumpNormal((point) => mx_noise_float(point.mul(14).add(drift.mul(12))).mul(0.006), 0.6, 0.004);
  return material;
}

/** Soft vapour puff for sprites and cards; `density` runs 0–1. */
export function createMistMaterial() {
  const density = uniform(1);
  const point = uv().sub(0.5).mul(2);
  const plume = uv().y;
  const spread = mix(float(0.12), float(0.85), plume.pow(0.75));
  const turbulence = mx_fractal_noise_float(vec3(point.x.mul(1.6), plume.mul(2.4).sub(time.mul(0.55)), time.mul(0.16)), 4);
  const column = float(1).sub(smoothstep(0.1, 1, point.x.add(turbulence.mul(0.3).mul(plume)).abs().div(spread)));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  material.colorNode = color("#e3f1f4");
  material.opacityNode = column.mul(turbulence.mul(0.6).add(0.6).clamp(0, 1)).mul(smoothstep(0, 0.08, plume)).mul(float(1).sub(plume).pow(1.2)).mul(density).mul(0.62);
  return { material, density };
}

/** Streaks travelling along a duct of air; uv.y is the flow direction. */
export function createAirflowMaterial() {
  const speed = uniform(1);
  const lane = uv().x.mul(18);
  const streak = mx_noise_float(vec2(lane, uv().y.mul(2.2).sub(time.mul(speed).mul(1.4))));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
  material.colorNode = color("#9fdcf0");
  material.opacityNode = smoothstep(0.18, 0.7, streak).mul(float(1).sub(uv().y).pow(1.3)).mul(smoothstep(0, 0.08, uv().y)).mul(speed.clamp(0.15, 1)).mul(0.5);
  return { material, speed };
}

/** Status LED with a slow breathing pulse, offset by position so neighbours do not blink in unison. */
export function createStatusMaterial(tint = "#7dff9a") {
  const material = new MeshStandardNodeMaterial({ roughness: 0.3 });
  const beat = sin(time.mul(2.2).add(positionWorld.x.mul(5)).add(positionWorld.z.mul(7))).mul(0.5).add(0.5);
  material.colorNode = color("#0b2413");
  material.emissiveNode = color(tint).mul(beat.pow(2).mul(2.6).add(0.4));
  return material;
}
