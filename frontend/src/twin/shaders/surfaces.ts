import { cameraPosition, color, float, materialColor, materialRoughness, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalWorld, positionLocal, positionWorld, smoothstep, vec3 } from "three/tsl";
import { MeshPhysicalNodeMaterial, type Material, type MeshStandardMaterial, type Node } from "three/webgpu";
import type { Surface } from "../materials/CC0Material";
import { bumpNormal } from "./bump";

const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).clamp(0, 1);
const grazing = float(1).sub(facing).pow(3);
const upward = smoothstep(0.55, 1, normalWorld.y);
const broad = mx_fractal_noise_float(positionWorld.mul(7), 3);
const fine = mx_noise_float(positionWorld.mul(90));

export interface SurfaceLayer { colorNode: Node<"vec3">; roughnessNode: Node<"float"> }

/** Dust, handling marks and tonal drift layered over the CC0 texture sets. */
export const SURFACE_LAYERS: Record<Surface, SurfaceLayer> = {
  metal: {
    colorNode: materialColor.mul(float(1).add(broad.mul(0.1))),
    roughnessNode: materialRoughness.add(broad.mul(0.14)).add(upward.mul(0.06)).clamp(0.12, 1),
  },
  plastic: {
    colorNode: mix(materialColor.mul(float(1).add(broad.mul(0.08))), color("#a9ada4"), upward.mul(fine.mul(0.5).add(0.5)).mul(0.07)),
    roughnessNode: materialRoughness.add(broad.mul(0.16)).add(upward.mul(0.08)).clamp(0.22, 1),
  },
  fabric: {
    colorNode: materialColor.mul(float(1).add(broad.mul(0.16))).add(vec3(grazing.mul(0.05))),
    roughnessNode: materialRoughness.add(0.1).clamp(0.5, 1),
  },
  concrete: {
    colorNode: materialColor.mul(float(1).add(broad.mul(0.2)).add(fine.mul(0.08))),
    roughnessNode: materialRoughness.add(broad.mul(0.12)).clamp(0.4, 1),
  },
  leaf: {
    colorNode: materialColor.mul(float(1).add(broad.mul(0.14))),
    roughnessNode: materialRoughness.sub(grazing.mul(0.15)).clamp(0.3, 1),
  },
};

type Recipe = (material: MeshPhysicalNodeMaterial) => void;

const granular = (dark: string, light: string, scale: number, relief: number): Recipe => (material) => {
  const cells = mx_worley_noise_float(positionLocal.mul(scale));
  const clumps = mx_fractal_noise_float(positionLocal.mul(scale * 0.35), 3);
  material.colorNode = mix(color(dark), color(light), cells.mul(0.75).add(clumps.mul(0.45)).clamp(0, 1));
  material.roughnessNode = float(0.96).sub(cells.mul(0.08));
  material.normalNode = bumpNormal((point) => mx_worley_noise_float(point.mul(scale)).negate().add(mx_noise_float(point.mul(scale * 2.7)).mul(0.25)), relief / scale);
  material.metalness = 0;
};

const pebbles = (dark: string, light: string, scale: number): Recipe => (material) => {
  const cells = mx_worley_noise_float(positionLocal.mul(scale));
  const gap = smoothstep(0.35, 0.72, cells);
  material.colorNode = mix(mix(color(light), color(dark), mx_noise_float(positionLocal.mul(scale * 0.6)).mul(0.5).add(0.5)), color("#0d0705"), gap);
  material.roughnessNode = float(0.88);
  material.normalNode = bumpNormal((point) => mx_worley_noise_float(point.mul(scale)).pow(2).negate(), 1.1 / scale);
  material.metalness = 0;
};

/** Substrates drawn on the pot's fill disc. */
export const MEDIUM_RECIPES: Record<string, Recipe> = {
  soil: granular("#150c07", "#5a3d28", 120, 0.9),
  coco: granular("#3d200f", "#a56a3c", 150, 0.8),
  peat: granular("#0f0a08", "#3d2a1f", 95, 1),
  perlite: granular("#8d897c", "#fbf9f0", 85, 1.2),
  clay: pebbles("#7d3f22", "#c27748", 62),
  rockwool: granular("#8a8356", "#d9d3a0", 230, 0.45),
};

const brushed: Recipe = (material) => {
  const streaks = mx_noise_float(positionLocal.mul(vec3(26, 900, 26)));
  material.colorNode = materialColor.mul(float(1.15).add(streaks.mul(0.09)));
  material.roughnessNode = float(0.31).add(streaks.mul(0.1)).add(broad.mul(0.07)).clamp(0.14, 0.7);
  material.metalnessNode = float(0.95);
};

const stainless: Recipe = (material) => {
  material.colorNode = materialColor.mul(1.3);
  material.roughnessNode = float(0.2).add(broad.mul(0.12)).clamp(0.08, 0.5);
  material.metalnessNode = float(1);
};

const polymer = (clearcoat: number): Recipe => (material) => {
  material.colorNode = SURFACE_LAYERS.plastic.colorNode;
  material.roughnessNode = SURFACE_LAYERS.plastic.roughnessNode.mul(0.72);
  material.clearcoat = clearcoat;
  material.clearcoatRoughness = 0.32;
};

const elastomer: Recipe = (material) => {
  material.colorNode = materialColor.mul(1.5).add(vec3(grazing.mul(0.035)));
  material.roughnessNode = float(0.7).add(fine.mul(0.08)).add(broad.mul(0.1)).clamp(0.4, 1);
};

const terracotta: Recipe = (material) => {
  const throwing = positionLocal.y.mul(420).add(mx_noise_float(positionLocal.mul(12)).mul(3)).sin();
  const mineral = smoothstep(0.1, 0.55, mx_fractal_noise_float(positionLocal.mul(vec3(14, 9, 14)), 4));
  material.colorNode = mix(materialColor.mul(float(1.25).add(throwing.mul(0.05)).add(fine.mul(0.1))), color("#c9b39c"), mineral.mul(0.32));
  material.roughnessNode = float(0.88);
  material.normalNode = bumpNormal((point) => point.y.mul(420).sin().mul(0.00012).add(mx_noise_float(point.mul(260)).mul(0.00018)), 1);
};

const growBag: Recipe = (material) => {
  const fuzz = mx_noise_float(positionLocal.mul(340));
  material.colorNode = materialColor.mul(float(1.6).add(fuzz.mul(0.5))).add(vec3(grazing.mul(0.06)));
  material.roughnessNode = float(1);
  material.normalNode = bumpNormal((point) => mx_noise_float(point.mul(340)).mul(0.0009).add(mx_noise_float(point.mul(28)).mul(0.004)), 0.8);
};

/** Matched against the material names authored in Blender. */
const AUTHORED: [RegExp, Recipe][] = [
  [/^Brushed column/, brushed], [/^Stainless/, stainless], [/^Graphite elastomer/, elastomer], [/^Terracotta/, terracotta],
  [/^Fabric grow bag/, growBag], [/^Soil/, MEDIUM_RECIPES.soil], [/^Perlite/, MEDIUM_RECIPES.perlite],
  [/^(Sensor ivory|Lime|Reservoir) polymer/, polymer(0.25)], [/^Water tank/, polymer(0.9)], [/identification/, polymer(0.6)],
];

const upgraded = new WeakMap<Material, MeshPhysicalNodeMaterial>();

/** Node-shaded twin of an authored material. Results are shared, because the source GLBs are cached for the app's lifetime. */
export function upgradeMaterial(source: MeshStandardMaterial): MeshPhysicalNodeMaterial {
  let material = upgraded.get(source);
  if (!material) {
    material = new MeshPhysicalNodeMaterial({
      name: source.name, color: source.color, metalness: source.metalness, roughness: source.roughness, side: source.side,
      map: source.map, normalMap: source.normalMap, roughnessMap: source.roughnessMap, metalnessMap: source.metalnessMap,
    });
    material.normalScale.copy(source.normalScale);
    AUTHORED.find(([pattern]) => pattern.test(source.name))?.[1](material);
    upgraded.set(source, material);
  }
  return material;
}

const media = new Map<string, MeshPhysicalNodeMaterial>();
export function mediumMaterial(medium: string): MeshPhysicalNodeMaterial {
  let material = media.get(medium);
  if (!material) {
    material = new MeshPhysicalNodeMaterial({ name: `Medium ${medium}` });
    (MEDIUM_RECIPES[medium] ?? MEDIUM_RECIPES.soil)(material);
    media.set(medium, material);
  }
  return material;
}
