import { BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LEAF_TINT } from "../shaders/effects";
import { STAGE_VIGOUR, type FruitLook, type LeafLook, type PlantLook } from "../cropCatalog";

type Point = [number, number, number];
export interface Fruit { position: Point; radius: number; length: number; ripeness: number; rotation: Point }
export interface PlantShape { foliage: BufferGeometry; fruits: Fruit[]; flowers: Point[] }

const GOLDEN_ANGLE = 2.399963, UP = new Vector3(0, 1, 0);
/** Share of a full crop carried at each stage; flowers open while fruit is only half set. */
const BEARING: Record<string, number> = { seedling: 0, veg: 0, flower: 0.5, harvest: 1 };

/** Repeatable pseudo-random value in 0–1, so a plant looks the same after every reload. */
const jitter = (seed: number) => { const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return value - Math.floor(value); };

/** One leaf along +Z with its base at the origin. */
function blade(look: LeafLook, rows: number): BufferGeometry {
  const { length, width, droop, fold, teeth, lobes, ruffle, base, tip } = look;
  const columns = width / length < 0.1 ? 2 : 6, positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const dark = new Color(base), light = new Color(tip), color = new Color();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const cut = 1 - lobes * (0.5 - 0.5 * Math.cos(t * Math.PI * 6)) * (t < 0.92 ? 1 : 0);
    const outline = Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.03)) ** 0.75 * (1 - t * 0.28) * cut;
    const tooth = row % 2 ? teeth : -teeth;
    for (let column = 0; column <= columns; column++) {
      const u = column / columns * 2 - 1, edge = Math.abs(u);
      const wave = Math.sin(t * 17) * edge * width * 0.03 + Math.sin(t * 31 + u * 2.5) * edge ** 2 * ruffle * width * Math.sin(Math.PI * t);
      positions.push(u * width / 2 * outline * (1 + tooth * edge ** 4), edge ** 1.5 * fold * width * outline - droop * length * t * t + wave, t * length);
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

function painted(geometry: BufferGeometry, tint: string): BufferGeometry {
  geometry.deleteAttribute("uv");
  const color = new Color(tint), tone = new Color(LEAF_TINT), count = geometry.getAttribute("position").count, values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) values.set([color.r / tone.r, color.g / tone.g, color.b / tone.b], i * 3);
  geometry.setAttribute("color", new Float32BufferAttribute(values, 3));
  return geometry;
}

const stem = (points: Vector3[], radius: number, tint: string) => painted(new TubeGeometry(new CatmullRomCurve3(points), Math.max(4, points.length * 3), radius, 5, false), tint);
const pose = (position: Vector3, yaw: number, pitch: number, scale = 1) => new Matrix4().compose(position, new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, "YXZ")), new Vector3(scale, scale, scale));
const heading = (yaw: number) => new Vector3(Math.sin(yaw), 0, Math.cos(yaw));

/** Collects leaf, stem and fruit parts, then merges the foliage into one draw call. */
class PlantBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly template: BufferGeometry;
  readonly fruits: Fruit[] = [];
  readonly flowers: Point[] = [];

  constructor(readonly look: PlantLook, readonly crop: number, detail: number, readonly seed: number) {
    this.template = blade(look.leaf, Math.max(5, Math.round((look.leaf.teeth || look.leaf.lobes || look.leaf.ruffle ? 12 : 8) * detail)));
  }

  tube(points: Vector3[], radius: number, color: string): void { this.parts.push(stem(points, radius, color)); }
  solid(geometry: BufferGeometry, color: string): void { this.parts.push(painted(geometry, color)); }

  /** A petiole ending in one blade, a palmate fan, or leaflets paired along a rib. */
  leaf(start: Vector3, yaw: number, pitch: number, petiole: number, scale: number, color: string, thickness: number): void {
    const { leaflets, arrangement } = this.look.leaf, along = heading(yaw).multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch));
    const tip = start.clone().addScaledVector(along, petiole);
    if (petiole > 0.03) this.tube([start, start.clone().lerp(tip, 0.5).addScaledVector(UP, petiole * 0.08), tip], thickness, color);
    const put = (at: Vector3, turn: number, size: number, lift = pitch) => this.parts.push(this.template.clone().applyMatrix4(pose(at, yaw + turn, lift, size)));
    if (leaflets === 1) { put(tip, 0, scale); return; }
    if (arrangement !== "pinnate") { for (let i = 0; i < leaflets; i++) put(tip, (i - (leaflets - 1) / 2) * (leaflets > 3 ? 0.8 : 1.3), scale * (i === (leaflets - 1) / 2 ? 1.1 : 0.92), pitch * 0.4); return; }
    const pairs = Math.floor(leaflets / 2);
    for (let pair = 0; pair < pairs; pair++) for (const side of [-1, 1]) put(start.clone().lerp(tip, 0.38 + pair / pairs * 0.6), side * (1.25 - pair * 0.12), scale * (0.78 + pair * 0.06), pitch * 0.35);
    if (leaflets % 2) put(tip, 0, scale * 1.15, pitch * 0.5);
  }

  /** Hangs a truss from `anchor`, or opens a flower there while the crop is still setting. */
  truss(fruit: FruitLook, anchor: Vector3, index: number, maturity: number): void {
    if (this.look.flower && this.crop < 1 && index % 2) { this.flowers.push([anchor.x, anchor.y, anchor.z]); return; }
    const length = fruit.size * 2 * fruit.elongation, rows = Math.ceil(Math.sqrt(fruit.cluster * 1.6));
    for (let i = 0; i < fruit.cluster; i++) {
      const key = index * 31 + i + this.seed, angle = i * GOLDEN_ANGLE, size = 0.9 + jitter(key) * 0.2, layer = fruit.cluster > 1 ? Math.floor(i / fruit.cluster * rows) : 0;
      const ring = fruit.cluster > 1 ? fruit.size * (fruit.cluster > 8 ? 1.9 * (1 - layer / rows * 0.7) : 1.05) : 0;
      const drop = layer * Math.min(length * 0.85, fruit.size * 2.2) * (fruit.elongation > 3 ? 0.2 : 1);
      this.fruits.push({
        position: [anchor.x + Math.sin(angle) * ring, anchor.y - drop, anchor.z + Math.cos(angle) * ring], radius: fruit.size * size, length: length * size,
        ripeness: Math.max(0, Math.min(1, maturity * (0.55 + this.crop * 0.6) - jitter(key + 5) * 0.25)),
        rotation: fruit.upright ? [Math.PI, angle, 0.25 * (jitter(key) - 0.5)] : fruit.lying ? [Math.PI / 2, 0, index * GOLDEN_ANGLE] : [0.16 * (jitter(key) - 0.5), angle, 0.22 * (jitter(key + 3) - 0.5) + (fruit.shape === "banana" ? 0.6 : 0)],
      });
    }
  }

  finish(): PlantShape {
    const foliage = mergeGeometries(this.parts);
    this.parts.forEach((part) => part.dispose());
    this.template.dispose();
    foliage.computeBoundingSphere();
    return { foliage, fruits: this.fruits, flowers: this.flowers };
  }
}

function growStems(builder: PlantBuilder, size: number): void {
  const { look, crop, seed } = builder, { stems, fruit } = look;
  if (!stems) return;
  const base = look.trunk * size, petioleColor = look.petioleColor ?? stems.color;
  if (base) builder.tube([new Vector3(), new Vector3(0.01, base * 0.5, 0), new Vector3(0, base + 0.02, 0)], look.trunkRadius, look.trunkColor ?? stems.color);
  const nodes = Math.max(3, Math.round(look.leaves * (0.4 + size * 0.6)));
  let trusses = 0;
  for (let index = 0; index < stems.count; index++) {
    const yaw = index * GOLDEN_ANGLE + seed, central = index === 0 && stems.count > 2, lean = central ? 0 : stems.lean * (0.75 + jitter(index + seed) * 0.5);
    const height = stems.height * size * (central || stems.count === 1 ? 1 : 0.72 + jitter(index * 3 + seed) * 0.24);
    const points = Array.from({ length: 6 }, (_, i) => {
      const t = i / 5, wander = stems.wander * Math.min(1, t * 3);
      return new Vector3(Math.sin(yaw) * lean * t ** 0.8 + Math.sin(i * 1.9 + index) * wander, base + height * t, Math.cos(yaw) * lean * t ** 0.8 + Math.cos(i * 1.4 + index) * wander);
    });
    builder.tube(points, stems.radius, stems.color);
    const curve = new CatmullRomCurve3(points);
    for (let node = 1; node <= nodes; node++) {
      const t = 0.08 + node / nodes * 0.92, at = curve.getPoint(Math.min(1, t)), turn = yaw + node * (look.leaf.arrangement === "opposite" ? Math.PI / 2 : GOLDEN_ANGLE);
      const scale = (1.1 - t * 0.45) * (0.55 + size * 0.45) * (0.88 + jitter(node + index * 17 + seed) * 0.24), pitch = 0.15 + t * 0.55;
      for (const side of look.leaf.arrangement === "opposite" ? [0, Math.PI] : [0]) builder.leaf(at, turn + side, pitch, look.petiole * scale, scale, petioleColor, stems.radius * 0.45);
      const bears = fruit && crop > 0 && t >= fruit.start && node % fruit.every === 0 && t < 0.95 && (!fruit.count || trusses < fruit.count);
      if (!bears) continue;
      const out = heading(turn + 2).multiplyScalar(stems.radius * 1.5 + (fruit.upright ? fruit.size : Math.max(fruit.size * 0.8, 0.025)));
      const anchor = at.clone().add(out).addScaledVector(UP, fruit.upright ? 0 : -fruit.hang * 0.5);
      if (fruit.hang > 0.02) builder.tube([at, at.clone().add(out.clone().multiplyScalar(0.7)).addScaledVector(UP, 0.008), anchor], stems.radius * 0.3, stems.color);
      builder.truss(fruit, anchor, trusses++, 1.2 - t * 0.6);
    }
    if (look.flower && crop > 0 && (!fruit || fruit.shape === "cob")) builder.flowers.push(curve.getPoint(1).toArray() as Point);
  }
}

function growRosette(builder: PlantBuilder, size: number): void {
  const { look, crop, seed } = builder, { fruit, body } = look, crown = look.crown * size;
  const count = Math.max(4, Math.round(look.leaves * (0.35 + size * 0.65))), petioleColor = look.petioleColor ?? look.leaf.tip;
  if (crown) builder.solid(new CylinderGeometry(look.trunkRadius * 0.85, look.trunkRadius * 1.1, crown, 14).translate(0, crown / 2, 0), look.trunkColor ?? petioleColor);
  for (let i = 0; i < count; i++) {
    const yaw = i * GOLDEN_ANGLE + seed, inner = i / count, [outerRise, innerRise] = look.rise;
    const pitch = outerRise + (innerRise - outerRise) * inner + (jitter(i + seed) - 0.5) * 0.14, scale = size * (1 - inner * 0.38) * (0.88 + jitter(i * 3 + seed) * 0.24);
    const start = heading(yaw).multiplyScalar(look.spread * size * (1 - inner) * jitter(i * 7 + seed)).setY(crown * (0.72 + inner * 0.28));
    const accent = look.petioleAccent && i % 3 === 0 ? look.petioleAccent : petioleColor;
    builder.leaf(start, yaw, pitch, look.petiole * scale, scale, accent, 0.0085 * look.petioleWidth);
  }
  if (body) {
    const grown = crop > 0 ? 1 : 0.6, height = body.height * size * grown, radius = body.radius * size * grown, middle = body.base * size + height / 2;
    if (body.shape === "curd") for (let i = 0; i < 46; i++) {
      // Florets spread over a dome.
      const up = 1 - i / 46, ring = Math.sqrt(1 - up * up) * radius, turn = i * GOLDEN_ANGLE;
      builder.solid(new SphereGeometry(radius * (0.2 + jitter(i) * 0.06), 8, 6).translate(Math.sin(turn) * ring, body.base * size + up * height * 0.8, Math.cos(turn) * ring), body.color);
    } else {
      builder.solid(new SphereGeometry(1, 24, 16).scale(radius, height / 2, radius).translate(0, middle, 0), body.color);
      if (body.shape === "bulb") builder.solid(new CylinderGeometry(radius * 0.22, radius * 0.6, height * 0.4, 14).translate(0, middle + height * 0.5, 0), body.color);
    }
  }
  if (!fruit || crop <= 0) return;
  for (let i = 0; i < Math.max(1, Math.round((fruit.count ?? 6) * (0.6 + crop * 0.4))); i++) {
    const yaw = i * GOLDEN_ANGLE + 1 + seed, reach = fruit.reach * size * (0.85 + jitter(i + 5) * 0.3), length = fruit.size * 2 * fruit.elongation;
    const height = fruit.lift * size + (fruit.lying ? fruit.size : fruit.upright ? 0 : length + 0.03);
    const anchor = heading(yaw).multiplyScalar(reach).setY(height), origin = new Vector3(0, crown + fruit.lift * size * 0.4, 0);
    if (reach > 0) builder.tube([origin, anchor.clone().multiplyScalar(0.55).setY(Math.max(height, crown) + reach * 0.45), anchor.clone().addScaledVector(UP, 0.02)], 0.006, petioleColor);
    builder.truss(fruit, anchor, i, 0.75 + jitter(i * 11) * 0.45);
    // A pineapple carries its own tuft of leaves.
    if (fruit.shape === "pine") for (let k = 0; k < 16; k++) builder.leaf(new Vector3(0, height + length * 0.93, 0), k * GOLDEN_ANGLE, 0.45 + k / 16 * 0.9, 0, 0.3 - k * 0.006, petioleColor, 0.004);
  }
  if (look.flower && crop < 1) builder.flowers.push([0, 0.5 * size, 0]);
}

/** Deterministic plant for a crop and growth stage. `detail` scales leaf tessellation. */
export function createPlantShape(look: PlantLook, stage: string, detail: number, seed = 0): PlantShape {
  const builder = new PlantBuilder(look, BEARING[stage] ?? 0, detail, seed), size = STAGE_VIGOUR[stage] ?? STAGE_VIGOUR.veg;
  if (look.habit === "stems") growStems(builder, size); else growRosette(builder, size);
  return builder.finish();
}
