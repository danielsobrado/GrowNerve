import { BufferGeometry, CatmullRomCurve3, Color, Euler, Float32BufferAttribute, Matrix4, Quaternion, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type PlantSpecies = "basil" | "tomato" | "strawberry";
export interface Fruit { position: [number, number, number]; size: number; ripeness: number }
export interface PlantShape { foliage: BufferGeometry; fruits: Fruit[]; flowers: [number, number, number][] }

const GOLDEN_ANGLE = 2.399963;
const vigour: Record<string, number> = { seedling: 0.4, veg: 0.8, flower: 1, harvest: 1 };
const bearing: Record<string, number> = { seedling: 0, veg: 0, flower: 0.5, harvest: 1 };

/** Repeatable pseudo-random value in 0–1, so a plant looks the same after every reload. */
const jitter = (seed: number) => { const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return value - Math.floor(value); };

interface Blade { length: number; width: number; droop: number; fold: number; teeth: number; base: string; tip: string }

/** One leaf along +Z with its base at the origin. */
function blade({ length, width, droop, fold, teeth, base, tip }: Blade, rows: number): BufferGeometry {
  const columns = 6, positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const dark = new Color(base), light = new Color(tip), color = new Color();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const outline = Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.03)) ** 0.75 * (1 - t * 0.28);
    const tooth = 1 + (row % 2 ? teeth : -teeth);
    for (let column = 0; column <= columns; column++) {
      const u = column / columns * 2 - 1, edge = Math.abs(u);
      positions.push(u * width / 2 * outline * (1 + (tooth - 1) * edge ** 4), edge ** 1.5 * fold * width * outline - droop * length * t * t + Math.sin(t * 17) * edge * width * 0.03, t * length);
      color.copy(dark).lerp(light, Math.min(1, Math.exp(-u * u * 60) * 0.6 + t * 0.3 + edge * 0.12));
      colors.push(color.r, color.g, color.b);
      if (row < rows && column < columns) { const a = row * (columns + 1) + column, b = a + columns + 1; indices.push(a, b, a + 1, a + 1, b, b + 1); }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function stem(points: Vector3[], radius: number, tint: string): BufferGeometry {
  const geometry = new TubeGeometry(new CatmullRomCurve3(points), Math.max(4, points.length * 4), radius, 6, false);
  geometry.deleteAttribute("uv");
  const color = new Color(tint);
  geometry.setAttribute("color", new Float32BufferAttribute(Array.from({ length: geometry.getAttribute("position").count }, () => [color.r, color.g, color.b]).flat(), 3));
  return geometry;
}

const pose = (position: Vector3, yaw: number, pitch: number, scale = 1) => new Matrix4().compose(position, new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, "YXZ")), new Vector3(scale, scale, scale));

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function basil(size: number, rows: number, seed: number): PlantShape {
  const parts: BufferGeometry[] = [];
  const leaf: Blade = { length: 0.34, width: 0.24, droop: 0.28, fold: -0.22, teeth: 0.01, base: "#5f9a3a", tip: "#a5d165" };
  for (let branch = 0; branch < 9; branch++) {
    const angle = branch * GOLDEN_ANGLE, lean = branch ? 0.2 + jitter(branch + seed) * 0.1 : 0, height = (branch ? 0.72 + jitter(branch * 3 + seed) * 0.2 : 1) * size;
    const top = new Vector3(Math.sin(angle) * lean, height, Math.cos(angle) * lean);
    const middle = new Vector3(top.x * 0.7, height * 0.45, top.z * 0.7);
    const curve = new CatmullRomCurve3([new Vector3(), middle, top]);
    parts.push(stem([new Vector3(), middle, top], 0.011, "#8fb060"));
    for (let node = 1; node <= 5; node++) {
      const t = 0.28 + node / 5 * 0.72, scale = (1.12 - t * 0.5) * (0.55 + size * 0.45);
      for (const side of [0, 1]) parts.push(blade(leaf, rows).applyMatrix4(pose(curve.getPoint(t), angle + node * Math.PI / 2 + side * Math.PI, 0.25 + t * 0.55, scale)));
    }
  }
  return { foliage: merge(parts), fruits: [], flowers: [] };
}

function tomato(size: number, crop: number, rows: number, seed: number): PlantShape {
  const parts: BufferGeometry[] = [], fruits: Fruit[] = [], flowers: [number, number, number][] = [];
  const leaf: Blade = { length: 0.13, width: 0.085, droop: 0.3, fold: -0.12, teeth: 0.16, base: "#4f7f35", tip: "#8fb75c" };
  const vine = Array.from({ length: 7 }, (_, i) => new Vector3(Math.sin(i * 1.9 + seed) * 0.018, i / 6 * size, Math.cos(i * 1.4 + seed) * 0.018));
  const curve = new CatmullRomCurve3(vine);
  parts.push(stem(vine, 0.0095, "#7d9a57"));
  const nodes = Math.round(15 * size);
  for (let node = 1; node <= nodes; node++) {
    const t = 0.1 + node / nodes * 0.9, start = curve.getPoint(Math.min(1, t)), yaw = node * GOLDEN_ANGLE + seed;
    const reach = (0.27 - Math.max(0, t - 0.6) * 0.42) * (0.85 + jitter(node + seed) * 0.3);
    const direction = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const petiole = [start, start.clone().addScaledVector(direction, reach * 0.55).add(new Vector3(0, reach * 0.2, 0)), start.clone().addScaledVector(direction, reach).add(new Vector3(0, -reach * 0.12, 0))];
    parts.push(stem(petiole, 0.004, "#86a45c"));
    const rib = new CatmullRomCurve3(petiole);
    for (const [along, spread] of [[0.38, 1.25], [0.38, -1.25], [0.68, 1.05], [0.68, -1.05], [1, 0]]) parts.push(blade(leaf, rows).applyMatrix4(pose(rib.getPoint(along), yaw + spread, 0.05, (spread ? 0.8 : 1.15) * reach / 0.25)));
    if (crop > 0 && node % 3 === 2 && t < 0.88) {
      const hang = start.clone().addScaledVector(new Vector3(Math.sin(yaw + 2), 0, Math.cos(yaw + 2)), 0.075);
      parts.push(stem([start, hang.clone().add(new Vector3(0, 0.012, 0)), hang.clone().add(new Vector3(0, -0.13, 0))], 0.0028, "#86a45c"));
      if (t > 0.7 && crop < 1) flowers.push([hang.x, hang.y - 0.05, hang.z], [hang.x + 0.018, hang.y - 0.08, hang.z]);
      else for (let berry = 0; berry < 6; berry++) fruits.push({
        position: [hang.x + (berry % 2 ? 0.022 : -0.022), hang.y - 0.025 - Math.floor(berry / 2) * 0.038, hang.z + (jitter(berry + node) - 0.5) * 0.024],
        size: 0.0205 + jitter(node * 7 + berry) * 0.004, ripeness: Math.max(0, Math.min(1, crop * 1.25 - t + 0.2 - berry * 0.06)),
      });
    }
  }
  return { foliage: merge(parts), fruits, flowers };
}

function strawberry(size: number, crop: number, rows: number, seed: number): PlantShape {
  const parts: BufferGeometry[] = [], fruits: Fruit[] = [], flowers: [number, number, number][] = [];
  const leaf: Blade = { length: 0.3, width: 0.26, droop: 0.2, fold: 0.14, teeth: 0.13, base: "#3f7a35", tip: "#86b958" };
  const crowns = Math.round(16 * size);
  for (let i = 0; i < crowns; i++) {
    const yaw = i * GOLDEN_ANGLE + seed, inner = i / crowns, reach = (0.5 - inner * 0.32) * size, height = (0.3 + inner * 0.36) * size;
    const tip = new Vector3(Math.sin(yaw) * reach, height, Math.cos(yaw) * reach);
    parts.push(stem([new Vector3(), new Vector3(tip.x * 0.35, height * 0.75, tip.z * 0.35), tip], 0.007, "#9db86d"));
    for (const spread of [-1.35, 0, 1.35]) parts.push(blade(leaf, rows).applyMatrix4(pose(tip, yaw + spread, 0.12, 0.8 + jitter(i + seed) * 0.3)));
  }
  const trusses = Math.round(9 * crop);
  for (let i = 0; i < trusses; i++) {
    const yaw = i * GOLDEN_ANGLE + 1 + seed, reach = 0.46 + jitter(i + 5) * 0.14;
    const end = new Vector3(Math.sin(yaw) * reach, 0.07 + jitter(i) * 0.06, Math.cos(yaw) * reach);
    parts.push(stem([new Vector3(), new Vector3(end.x * 0.6, 0.34, end.z * 0.6), end.clone().add(new Vector3(0, 0.05, 0))], 0.005, "#a9bd75"));
    if (i % 3 === 2) flowers.push([end.x * 0.7, 0.36, end.z * 0.7]);
    else fruits.push({ position: [end.x, end.y, end.z], size: 0.05 + jitter(i * 3) * 0.012, ripeness: jitter(i * 11) * 0.5 + crop * 0.5 });
  }
  return { foliage: merge(parts), fruits, flowers };
}

/** Deterministic plant for a species and growth stage. `detail` scales leaf tessellation. */
export function createPlantShape(species: PlantSpecies, stage: string, detail: number, seed = 0): PlantShape {
  const size = vigour[stage] ?? vigour.veg, crop = bearing[stage] ?? 0, rows = Math.max(5, Math.round(10 * detail));
  if (species === "basil") return basil(size, rows, seed);
  return species === "tomato" ? tomato(size, crop, rows, seed) : strawberry(size, crop, rows, seed);
}
