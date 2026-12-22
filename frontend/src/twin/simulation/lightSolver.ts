import { isLamp } from "../componentCatalog";
import { rotateOffset } from "../placement/geometry";
import type { LayoutItem, TentLayout, Vec3 } from "../tentLayout";
import { SIMULATION, type SimulationSettings } from "./config";
import { cellCenter, createGrid, forEachCell, type Grid } from "./grid";
import { blockContains, blocksFor, type Block } from "./obstacles";
import { sunAt } from "./sun";

export interface LightResult {
  grid: Grid;
  /** Photon flux on a level, upward-facing surface in each cell, µmol/m²/s. */
  ppfd: Float32Array;
  /** The same light summed over each fixture's daily hours, mol/m²/day. */
  dli: Float32Array;
  /** Reflected light only, onto the six faces +x −x +y −y +z −z of each cell. */
  indirect: Float32Array;
  /** Photons absorbed by each plant, µmol/s. */
  absorbed: Record<string, number>;
  emitted: number;
  /** Shares of the emitted photons, which sum to one. */
  balance: { plants: number; equipment: number; surfaces: number; escaped: number };
  /** Cells inside equipment, where no light is defined. */
  solid: Uint8Array;
  /** Fixtures without a photon efficacy, which run on the configured assumption. */
  assumedFixtures: number;
  progress: number;
}

interface Emitter { flux: number; hours: number; sample: (u: number, v: number, a: number, b: number) => { position: Vec3; direction: Vec3 } }
interface PreparedBlock extends Block { cos: number; sin: number }

const SECONDS_PER_HOUR = 3600, MICROMOLES = 1e6, EPSILON = 1e-6, MIN_WEIGHT = 0.05;
const FACES = 6;

/** Small, fast and seedable, so the same layout always gives the same picture. */
function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = state + 0x6d2b79f5 >>> 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

/** Direction about `normal` with probability ∝ cosⁿθ. */
function cosineLobe([nx, ny, nz]: Vec3, exponent: number, a: number, b: number): Vec3 {
  const cos = a ** (1 / (exponent + 1)), sin = Math.sqrt(Math.max(0, 1 - cos * cos)), phi = 2 * Math.PI * b;
  const [hx, hy, hz]: Vec3 = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let tx = hy * nz - hz * ny, ty = hz * nx - hx * nz, tz = hx * ny - hy * nx;
  const length = Math.hypot(tx, ty, tz); tx /= length; ty /= length; tz /= length;
  const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
  const u = sin * Math.cos(phi), v = sin * Math.sin(phi);
  return [tx * u + bx * v + nx * cos, ty * u + by * v + ny * cos, tz * u + bz * v + nz * cos];
}

/** Lobe exponent whose half-power width is the rated beam angle; 120° is Lambertian. */
export const beamExponent = (angle: number) => Math.max(0, -Math.LN2 / Math.log(Math.cos(Math.min(170, angle) * Math.PI / 360)));

/** Photons per second leaving a fixture, µmol/s. */
export const fixtureFlux = (item: LayoutItem) => Number(item.props.watts) * Number(item.props.output) / 100 * (Number(item.props.efficacy) || SIMULATION.light.assumedEfficacy);

function fixtureEmitter(item: LayoutItem, correction: number): Emitter {
  const { light } = SIMULATION;
  const exponent = beamExponent(Number(item.props.beam ?? light.beamAngle));
  return {
    flux: fixtureFlux(item) * correction, hours: Number(item.props.photoperiod),
    sample: (u, v, a, b) => {
      const [x, z] = rotateOffset((u - 0.5) * item.size[0], (v - 0.5) * item.size[2], item.rotation);
      return { position: [item.position[0] + x, item.position[1] - EPSILON, item.position[2] + z], direction: cosineLobe([0, -1, 0], exponent, a, b) };
    },
  };
}

/** Sun and sky entering through the open top and sides of an outdoor plot. */
function skyEmitters(layout: TentLayout, settings: SimulationSettings): Emitter[] {
  const sun = sunAt(settings.hour, settings.latitude, settings.dayOfYear);
  const [width, height, depth] = layout.tent;
  const [dx, dy, dz] = sun.direction;
  // Launch over an enlarged roof so slanted light still reaches every corner of the floor.
  const reachX = Math.min(width * 3, height * Math.abs(dx / dy)), reachZ = Math.min(depth * 3, height * Math.abs(dz / dy));
  const direct: Emitter = {
    flux: sun.direct * (width + reachX) * (depth + reachZ), hours: 0,
    sample: (u, v) => ({ position: [(u - 0.5) * (width + reachX) + Math.sign(dx) * reachX / 2, height - EPSILON, (v - 0.5) * (depth + reachZ) + Math.sign(dz) * reachZ / 2], direction: [-dx, -dy, -dz] }),
  };
  const margin = height * 3;
  const diffuse: Emitter = {
    flux: sun.diffuse * (width + margin * 2) * (depth + margin * 2), hours: 0,
    sample: (u, v, a, b) => ({ position: [(u - 0.5) * (width + margin * 2), height - EPSILON, (v - 0.5) * (depth + margin * 2)], direction: cosineLobe([0, -1, 0], 1, a, b) }),
  };
  return [direct, diffuse].filter((emitter) => emitter.flux > 0);
}

/**
 * Monte Carlo photon tracer. Photons leave the fixtures, scatter off lining, floor and equipment, and are absorbed
 * with depth inside foliage. Track lengths are tallied per cell, which gives flux through any plane from one run.
 */
export class LightSolver {
  readonly grid: Grid;
  private readonly emitters: Emitter[];
  private readonly blocks: PreparedBlock[];
  private readonly closed: boolean;
  private readonly half: [number, number];
  private readonly height: number;
  private readonly total: number;
  private readonly assumedFixtures: number;
  private readonly solid: Uint8Array;
  private readonly down: Float64Array;
  private readonly daily: Float64Array;
  private readonly faces: Float64Array;
  private readonly plants = new Map<string, number>();
  private readonly lost = { equipment: 0, surfaces: 0, escaped: 0 };
  private batches = 0;

  constructor(layout: TentLayout, settings: SimulationSettings, private readonly scale = 1) {
    const { light } = SIMULATION;
    this.grid = createGrid(layout.tent, light.maxCells * scale);
    this.closed = layout.environment === "tent";
    this.half = [layout.tent[0] / 2, layout.tent[2] / 2];
    this.height = layout.tent[1];
    const fixtures = settings.lightsOn ? layout.items.filter((item) => isLamp(item.kind) && Number(item.props.watts) * Number(item.props.output) > 0) : [];
    this.assumedFixtures = fixtures.filter((item) => !Number(item.props.efficacy)).length;
    this.emitters = [...fixtures.map((item) => fixtureEmitter(item, layout.calibration?.light ?? 1)), ...(this.closed ? [] : skyEmitters(layout, settings))];
    this.total = this.emitters.reduce((sum, emitter) => sum + emitter.flux, 0);
    this.blocks = blocksFor(layout.items).map((block) => { const [cos, negativeSin] = rotateOffset(1, 0, block.rotation); return { ...block, cos, sin: -negativeSin }; });
    this.solid = new Uint8Array(this.grid.count);
    const bodies = this.blocks.filter((block) => block.kind === "solid");
    forEachCell(this.grid, (index, x, y, z) => { const center = cellCenter(this.grid, x, y, z); if (bodies.some((block) => blockContains(block, center))) this.solid[index] = 1; });
    this.down = new Float64Array(this.grid.count);
    this.daily = new Float64Array(this.grid.count);
    this.faces = new Float64Array(this.grid.count * FACES);
  }

  runBatch(): void {
    const count = Math.round(SIMULATION.light.photonsPerBatch * this.scale), batch = this.batches++;
    if (this.total <= 0) return;
    const random = randomSource(batch * 7919 + 17), shift = [random(), random(), random(), random()];
    let first = 0;
    for (const emitter of this.emitters) {
      const share = Math.max(1, Math.round(count * emitter.flux / this.total));
      const weight = emitter.flux / share;
      for (let i = first; i < first + share; i++) {
        // R4 low-discrepancy sequence, shifted per batch, covers source area and direction evenly.
        const { position, direction } = emitter.sample((shift[0] + i * 0.8566748838545029) % 1, (shift[1] + i * 0.733891856627126) % 1, 1 - (shift[2] + i * 0.6287067210378087) % 1, (shift[3] + i * 0.5385972572236101) % 1);
        this.trace(position, direction, weight, emitter.hours, random);
      }
      first += share;
    }
  }

  private trace(position: Vec3, direction: Vec3, start: number, hours: number, random: () => number): void {
    const { light } = SIMULATION;
    let [px, py, pz] = position, [dx, dy, dz] = direction, weight = start;
    for (let bounce = 0; bounce <= light.maxBounces; bounce++) {
      // Nearest surface, or a leaf hit sampled from the canopy's extinction.
      let distance = dy < 0 ? -py / dy : dy > 0 ? (this.height - py) / dy : Infinity;
      let normal: Vec3 = [0, dy < 0 ? 1 : -1, 0], hit: PreparedBlock | undefined, wall = 0;
      if (this.closed) {
        const tx = dx ? ((dx > 0 ? this.half[0] : -this.half[0]) - px) / dx : Infinity, tz = dz ? ((dz > 0 ? this.half[1] : -this.half[1]) - pz) / dz : Infinity;
        if (tx < distance) { distance = tx; normal = [dx > 0 ? -1 : 1, 0, 0]; wall = 1; }
        if (tz < distance) { distance = tz; normal = [0, 0, dz > 0 ? -1 : 1]; wall = 1; }
      }
      for (const block of this.blocks) {
        const ox = px - block.center[0], oy = py - block.center[1], oz = pz - block.center[2];
        const lx = block.cos * ox - block.sin * oz, lz = block.sin * ox + block.cos * oz, vx = block.cos * dx - block.sin * dz, vz = block.sin * dx + block.cos * dz;
        const ax = 1 / vx, ay = 1 / dy, az = 1 / vz;
        const [hx, hy, hz] = block.half;
        const x0 = (-Math.sign(vx) * hx - lx) * ax, y0 = (-Math.sign(dy) * hy - oy) * ay, z0 = (-Math.sign(vz) * hz - lz) * az;
        const near = Math.max(vx ? x0 : Math.abs(lx) > hx ? Infinity : -Infinity, dy ? y0 : Math.abs(oy) > hy ? Infinity : -Infinity, vz ? z0 : Math.abs(lz) > hz ? Infinity : -Infinity);
        const far = Math.min(vx ? (Math.sign(vx) * hx - lx) * ax : Infinity, dy ? (Math.sign(dy) * hy - oy) * ay : Infinity, vz ? (Math.sign(vz) * hz - lz) * az : Infinity);
        if (near >= far || far <= EPSILON || near >= distance) continue;
        if (block.kind === "leaf") {
          // Randomly angled leaves present half their area to any direction.
          const free = Math.max(0, near) - Math.log(1 - random()) / (block.leafDensity * 0.5);
          if (free < far && free < distance) { distance = free; hit = block; }
        } else if (near > EPSILON) {
          distance = near; hit = block;
          if (near === x0 && vx) normal = [block.cos * -Math.sign(vx), 0, -block.sin * -Math.sign(vx)];
          else if (near === z0 && vz) normal = [block.sin * -Math.sign(vz), 0, block.cos * -Math.sign(vz)];
          else normal = [0, -Math.sign(dy), 0];
        }
      }
      if (!Number.isFinite(distance)) { this.lost.escaped += weight; return; }
      this.tally(px, py, pz, dx, dy, dz, distance, weight, hours, bounce > 0);
      px += dx * distance; py += dy * distance; pz += dz * distance;
      if (hit?.kind === "leaf") {
        const kept = weight * light.leafScattering;
        this.plants.set(hit.id, (this.plants.get(hit.id) ?? 0) + weight - kept);
        weight = kept;
        const cos = 1 - 2 * random(), sin = Math.sqrt(1 - cos * cos), phi = 2 * Math.PI * random();
        dx = sin * Math.cos(phi); dy = cos; dz = sin * Math.sin(phi);
      } else if (hit?.kind === "screen" && random() < light.supportTransmission) {
        px += dx * EPSILON * 2; py += dy * EPSILON * 2; pz += dz * EPSILON * 2;
        continue;
      } else {
        if (!hit && !this.closed && dy > 0) { this.lost.escaped += weight; return; }
        const reflectance = hit ? light.equipment : wall || dy > 0 ? light.wall : this.closed ? light.floor : light.ground;
        this.lost[hit ? "equipment" : "surfaces"] += weight * (1 - reflectance);
        weight *= reflectance;
        [dx, dy, dz] = cosineLobe(normal, 1, 1 - random(), random());
        px += normal[0] * EPSILON; py += normal[1] * EPSILON; pz += normal[2] * EPSILON;
      }
      // Russian roulette ends faint paths without biasing the totals.
      if (weight < start * MIN_WEIGHT) {
        if (random() < 0.5) return;
        weight *= 2;
      }
    }
  }

  /** Walks the cells along one segment, adding path length × direction cosine. */
  private tally(px: number, py: number, pz: number, dx: number, dy: number, dz: number, distance: number, weight: number, hours: number, reflected: boolean): void {
    const { dims: [nx, ny, nz], cell, origin } = this.grid;
    let sx = (px - origin[0]) / cell[0], sy = (py - origin[1]) / cell[1], sz = (pz - origin[2]) / cell[2];
    const rx = dx / cell[0], ry = dy / cell[1], rz = dz / cell[2];
    let travelled = 0;
    if (!this.closed) {
      // Outdoor light may start beside the plot; skip to where it enters.
      const enter = Math.max(rx ? Math.min(-sx / rx, (nx - sx) / rx) : sx < 0 || sx > nx ? Infinity : 0, rz ? Math.min(-sz / rz, (nz - sz) / rz) : sz < 0 || sz > nz ? Infinity : 0, 0);
      if (enter >= distance) return;
      travelled = enter + EPSILON; sx += rx * travelled; sy += ry * travelled; sz += rz * travelled;
    }
    let x = Math.max(0, Math.min(nx - 1, Math.floor(sx))), y = Math.max(0, Math.min(ny - 1, Math.floor(sy))), z = Math.max(0, Math.min(nz - 1, Math.floor(sz)));
    const base = travelled, stepX = rx > 0 ? 1 : -1, stepY = ry > 0 ? 1 : -1, stepZ = rz > 0 ? 1 : -1;
    let tx = rx ? base + (x + (rx > 0 ? 1 : 0) - sx) / rx : Infinity, ty = ry ? base + (y + (ry > 0 ? 1 : 0) - sy) / ry : Infinity, tz = rz ? base + (z + (rz > 0 ? 1 : 0) - sz) / rz : Infinity;
    const deltaX = Math.abs(1 / rx), deltaY = Math.abs(1 / ry), deltaZ = Math.abs(1 / rz);
    const downward = dy < 0 ? -dy * weight : 0;
    const faceX = dx < 0 ? 0 : 1, faceY = dy < 0 ? 2 : 3, faceZ = dz < 0 ? 4 : 5;
    const fluxX = Math.abs(dx) * weight, fluxY = Math.abs(dy) * weight, fluxZ = Math.abs(dz) * weight;
    const { down, daily, faces } = this;
    let inside = true;
    while (inside && travelled < distance) {
      const next = Math.min(tx, ty, tz, distance), length = Math.max(0, next - travelled), index = x + nx * (y + ny * z);
      if (downward) { const flux = downward * length; down[index] += flux; daily[index] += flux * hours; }
      if (reflected) { const face = index * FACES; faces[face + faceX] += fluxX * length; faces[face + faceY] += fluxY * length; faces[face + faceZ] += fluxZ * length; }
      travelled = next;
      if (next === tx) { x += stepX; tx += deltaX; inside = x >= 0 && x < nx; }
      else if (next === ty) { y += stepY; ty += deltaY; inside = y >= 0 && y < ny; }
      else if (next === tz) { z += stepZ; tz += deltaZ; inside = z >= 0 && z < nz; }
    }
  }

  get done(): boolean { return this.batches >= SIMULATION.light.batches; }

  result(): LightResult {
    const batches = Math.max(1, this.batches), { cell, count } = this.grid;
    const density = 1 / (cell[0] * cell[1] * cell[2] * batches);
    const absorbed = Object.fromEntries([...this.plants].map(([id, value]) => [id, value / batches]));
    const share = (value: number) => this.total > 0 ? value / batches / this.total : 0;
    const plants = share([...this.plants.values()].reduce((sum, value) => sum + value, 0));
    return {
      grid: this.grid, emitted: this.total, assumedFixtures: this.assumedFixtures, absorbed, solid: this.solid.slice(), progress: this.batches / SIMULATION.light.batches,
      ppfd: Float32Array.from({ length: count }, (_, i) => this.down[i] * density),
      dli: Float32Array.from({ length: count }, (_, i) => this.daily[i] * density * SECONDS_PER_HOUR / MICROMOLES),
      indirect: Float32Array.from({ length: count * FACES }, (_, i) => this.faces[i] * density),
      balance: { plants, equipment: share(this.lost.equipment), surfaces: share(this.lost.surfaces), escaped: share(this.lost.escaped) },
    };
  }
}
