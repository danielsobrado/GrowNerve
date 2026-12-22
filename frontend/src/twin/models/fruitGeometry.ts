import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, LatheGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FruitLook } from "../cropCatalog";

/** Radius at each share of the way from stalk to tip. */
const PROFILES: Record<Exclude<FruitLook["shape"], "banana">, (t: number) => number> = {
  round: (t) => Math.sin(Math.PI * t) ** 0.52,
  heart: (t) => Math.sin(Math.PI * Math.min(1, t ** 0.62)) ** 0.62 * (1 - t * 0.12),
  bell: (t) => Math.min(1, (t * 9) ** 0.5) * (1 - 0.16 * t) * Math.min(1, ((1 - t) * 7) ** 0.5),
  taper: (t) => Math.min(1, (t * 14) ** 0.5) * (1 - t) ** 0.62,
  pear: (t) => Math.min(1, (t * 16) ** 0.5) * (0.52 + 0.48 * Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.06)) ** 1.6) * Math.min(1, ((1 - t) * 5) ** 0.5),
  long: (t) => Math.min(1, (t * 18) ** 0.5) * Math.min(1, ((1 - t) * 18) ** 0.5),
  lemon: (t) => Math.sin(Math.PI * t) ** 0.6 * 0.92 + 0.1 * Math.exp(-(((t - 0.97) / 0.04) ** 2)),
  cob: (t) => Math.min(1, (t * 12) ** 0.5) * (1 - t * 0.45) * Math.min(1, ((1 - t) * 10) ** 0.5),
  pumpkin: (t) => Math.sin(Math.PI * t) ** 0.45 * (1 - 0.25 * Math.exp(-((t / 0.12) ** 2))),
  spindle: (t) => Math.min(1, (t * 10) ** 0.5) * Math.sin(Math.PI * (0.12 + t * 0.88)) ** 0.7,
  oval: (t) => Math.sin(Math.PI * Math.min(1, t ** 0.9)) ** 0.62,
  crowned: (t) => t < 0.86 ? Math.sin(Math.PI * t / 0.9) ** 0.5 : 0.36 + (t - 0.86) * 1.2,
  pine: (t) => Math.min(1, (t * 7) ** 0.5) * (1 - 0.2 * Math.abs(t - 0.45)) * Math.min(1, ((1 - t) * 7) ** 0.5),
};
/** Furrows running from stalk to tip: how many, and how deep. */
const RIBS: Partial<Record<FruitLook["shape"], [number, number]>> = { pumpkin: [10, 0.14], spindle: [8, 0.1] };
const STEPS = 22, SEGMENTS = 22, RIB_SEGMENTS = 60;

/** Unit fruit hanging from the origin to y = −1 with radius one. */
export function createFruitGeometry(shape: FruitLook["shape"]): BufferGeometry {
  if (shape === "banana") {
    const curve = new CatmullRomCurve3([new Vector3(), new Vector3(1.1, -0.3, 0), new Vector3(1.4, -0.68, 0), new Vector3(0.8, -1, 0)]);
    const geometry = new TubeGeometry(curve, 16, 0.8, 7, false), points = geometry.getAttribute("position"), center = new Vector3();
    for (let i = 0; i < points.count; i++) {
      const t = Math.floor(i / 8) / 16, girth = Math.min(1, (t * 7) ** 0.5, ((1 - t) * 8) ** 0.5);
      curve.getPointAt(t, center);
      // The tube is round before the instance stretches y, so its height is squeezed to match.
      points.setXYZ(i, center.x + (points.getX(i) - center.x) * girth, center.y + (points.getY(i) - center.y) * girth * 0.13, center.z + (points.getZ(i) - center.z) * girth);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  const profile = PROFILES[shape], ribs = RIBS[shape];
  const outline = Array.from({ length: STEPS + 1 }, (_, i) => { const t = 1 - i / STEPS; return new Vector2(Math.max(0.0001, Number.isFinite(profile(t)) ? profile(t) : 0), -t); });
  const geometry = new LatheGeometry(outline, ribs ? RIB_SEGMENTS : SEGMENTS);
  if (ribs) {
    const [count, depth] = ribs, points = geometry.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i), furrow = 1 - depth * (1 - Math.abs(Math.sin(Math.atan2(z, x) * count / 2)) ** 0.6);
      points.setX(i, x * furrow); points.setZ(i, z * furrow);
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

const PETALS = 5;

/** Five cupped petals around a raised centre, one unit across, facing up. */
export function createFlowerGeometry(petal: string, center: string): BufferGeometry {
  const tint = (geometry: BufferGeometry, value: string) => {
    const color = new Color(value), count = geometry.getAttribute("position").count;
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", new Float32BufferAttribute(Array.from({ length: count }, () => [color.r, color.g, color.b]).flat(), 3));
    return geometry;
  };
  const parts = Array.from({ length: PETALS }, (_, i) => tint(new SphereGeometry(1, 10, 6).scale(0.3, 0.05, 0.42).rotateX(-0.35).translate(0, 0.1, 0.5).rotateY(i * Math.PI * 2 / PETALS), petal));
  const merged = mergeGeometries([...parts, tint(new SphereGeometry(0.2, 10, 8).translate(0, 0.08, 0), center)]);
  parts.forEach((part) => part.dispose());
  return merged;
}
