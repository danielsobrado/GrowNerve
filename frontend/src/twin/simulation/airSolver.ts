import { isExhaust } from "../componentCatalog";
import { cropFor, type Crop } from "../cropCatalog";
import { localToWorld, rotateOffset } from "../placement/geometry";
import type { LayoutItem, TentLayout, Vec3 } from "../tentLayout";
import { AIR_HEAT_CAPACITY, balanceClimate, co2Change, exchangeFor, latentCooling, leafExchange, roomAir, type Air, type ClimateBalance, type Exchange } from "./climate";
import { SIMULATION, type SimulationSettings } from "./config";
import { cellCenter, cellIndex, createGrid, forEachCell, type Grid } from "./grid";
import { blockContains, blocksFor, leafAreaOf, type Block } from "./obstacles";

export interface PlantClimate { speed: number; temperature: number; leafTemperature: number; humidity: number; co2: number; transpiration: number; /** µmol/s of CO₂ taken up by the whole plant */ uptake: number }
export interface AirResult {
  grid: Grid;
  /** Interleaved cell-centre velocity, m/s. */
  velocity: Float32Array;
  temperature: Float32Array;
  /** g/m³ */
  vapour: Float32Array;
  co2: Float32Array;
  solid: Uint8Array;
  plants: Record<string, PlantClimate>;
  meanSpeed: number;
  /** Share of the air moving slower than the still-air threshold. */
  stillShare: number;
  airChangesPerHour: number;
  balance: ClimateBalance;
  /** Mean remaining divergence relative to the flow, a check on the pressure solve. */
  divergence: number;
  progress: number;
}

interface Jet { axis: Vec3; cells: number[]; speed: number }
/** Outlet height and diameter as shares of the fan's size. */
const CIRCULATION: Record<string, { height: number; width: number; span: number }> = {
  fan_clip: { height: 0.65, width: 0.8, span: 0.6 }, fan_tower: { height: 0.5, width: 0.5, span: 0.7 }, fan_wall: { height: 0.6, width: 0.85, span: 0.7 }, fan_pedestal: { height: 0.83, width: 0.85, span: 0.3 },
};
const GRAVITY = 9.81, KELVIN = 273.15, OVER_RELAXATION = 1.7, CFL = 2.5, SECONDS_PER_HOUR = 3600;
const JET_RESPONSE = 0.5;

/**
 * Stable-fluids solver on a staggered grid: semi-Lagrangian advection, buoyancy, leaf drag, and a pressure solve that
 * keeps the flow divergence-free around equipment. Heat, vapour and CO₂ ride along; their averages are held at the
 * steady balance so that the short run resolves the pattern rather than hours of warm-up.
 */
export class AirSolver {
  readonly grid: Grid;
  private u: Float32Array; private v: Float32Array; private w: Float32Array;
  private u0: Float32Array; private v0: Float32Array; private w0: Float32Array;
  private readonly pressure: Float32Array;
  private readonly solid: Uint8Array;
  private readonly drag: Float32Array;
  private readonly supply: Float32Array;
  private temperature: Float32Array; private vapour: Float32Array; private co2: Float32Array;
  private scratch: Float32Array;
  private readonly jets: Jet[] = [];
  private readonly plantCells = new Map<string, { cells: number[]; area: number; density: number; traits: Crop["physiology"] }>();
  private readonly itemCells = new Map<string, number[]>();
  private readonly exchange: Exchange;
  private readonly room: Air;
  private balance: ClimateBalance;
  private fluidCells = 0;
  private wallCells: number[] = [];
  private steps = 0;
  private readonly totalSteps: number;

  constructor(private readonly layout: TentLayout, private readonly settings: SimulationSettings, private readonly absorbed: Record<string, number>, scale = 1) {
    const { air } = SIMULATION;
    this.grid = createGrid(layout.tent, air.maxCells * scale, air.minCell);
    this.totalSteps = air.steps;
    const { dims: [nx, ny, nz], count } = this.grid;
    const faces = (): [Float32Array, Float32Array, Float32Array] => [new Float32Array((nx + 1) * ny * nz), new Float32Array(nx * (ny + 1) * nz), new Float32Array(nx * ny * (nz + 1))];
    [this.u, this.v, this.w] = faces();
    [this.u0, this.v0, this.w0] = faces();
    this.pressure = new Float32Array(count); this.solid = new Uint8Array(count); this.drag = new Float32Array(count); this.supply = new Float32Array(count);
    this.exchange = exchangeFor(layout);
    this.room = roomAir(settings);
    this.balance = balanceClimate(layout, settings, absorbed, () => 0.2);
    this.markObstacles(blocksFor(layout.items));
    this.placeFans(layout.items);
    this.placeVents(layout.items);
    this.temperature = new Float32Array(count).fill(this.balance.air.temperature);
    this.vapour = new Float32Array(count).fill(this.balance.air.vapour);
    this.co2 = new Float32Array(count).fill(this.balance.air.co2);
    this.scratch = new Float32Array(count);
  }

  get done(): boolean { return this.steps >= this.totalSteps; }

  private markObstacles(blocks: Block[]): void {
    const { grid } = this, { dims: [nx, ny, nz] } = grid;
    const fans = new Set(this.layout.items.filter((item) => item.kind.startsWith("fan_")).map((item) => item.id));
    for (const block of blocks.filter((entry) => entry.kind === "leaf")) this.plantCells.set(block.id, { cells: [], area: leafAreaOf(block), density: block.leafDensity, traits: cropFor(this.layout.items.find((item) => item.id === block.id)!.kind)!.physiology });
    forEachCell(grid, (index, x, y, z) => {
      const center = cellCenter(grid, x, y, z);
      for (const block of blocks) {
        // Decks are thinner than a cell, so they claim the layer they pass through.
        const reach = block.kind === "screen" ? { ...block, half: [block.half[0], Math.max(block.half[1], grid.cell[1] / 2), block.half[2]] as Vec3 } : block;
        if (!blockContains(reach, center)) continue;
        if (block.kind === "solid" && !fans.has(block.id)) this.solid[index] = 1;
        else if (block.kind === "leaf") { this.drag[index] += SIMULATION.air.leafDrag * block.leafDensity; this.plantCells.get(block.id)!.cells.push(index); }
        else if (block.kind === "screen") this.drag[index] += SIMULATION.air.supportDrag / grid.cell[1];
      }
      if (!this.solid[index]) {
        this.fluidCells++;
        if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) this.wallCells.push(index);
      }
    });
    for (const plant of this.plantCells.values()) plant.cells = plant.cells.filter((index) => !this.solid[index]);
    // Heat and vapour leave equipment through the air touching it.
    for (const item of this.layout.items) if (this.balance.devices.has(item.id)) this.itemCells.set(item.id, this.cellsAround(item));
  }

  private cellsAround(item: LayoutItem): number[] {
    const [cx, cy, cz] = this.grid.cell, shell: Block = { id: item.id, kind: "solid", leafDensity: 0, rotation: item.rotation, center: localToWorld(item, [0, 0.5, 0]), half: [item.size[0] / 2 + cx, item.size[1] / 2 + cy, item.size[2] / 2 + cz] };
    const cells: number[] = [];
    forEachCell(this.grid, (index, x, y, z) => { if (!this.solid[index] && blockContains(shell, cellCenter(this.grid, x, y, z))) cells.push(index); });
    return cells;
  }

  /** A ceiling fan pushes a wide column of air straight down. */
  private placeCeilingFan(item: LayoutItem, flow: number): void {
    const { grid } = this, radius = item.size[0] / 2, below: Block = { id: item.id, kind: "solid", rotation: 0, leafDensity: 0, center: [item.position[0], item.position[1] - grid.cell[1], item.position[2]], half: [radius, grid.cell[1], radius] };
    const cells: number[] = [];
    forEachCell(grid, (index, x, y, z) => { if (!this.solid[index] && blockContains(below, cellCenter(grid, x, y, z))) cells.push(index); });
    if (cells.length) this.jets.push({ axis: [0, -1, 0], cells, speed: flow / (Math.PI * radius ** 2) });
  }

  private placeFans(items: LayoutItem[]): void {
    const { grid } = this;
    for (const item of items) {
      const outlet = CIRCULATION[item.kind];
      const flow = Number(item.props.airflow) * Number(item.props.speed ?? 100) / 100 / SECONDS_PER_HOUR;
      if (!(flow > 0)) continue;
      if (item.kind === "fan_ceiling") this.placeCeilingFan(item, flow);
      if (!outlet) continue;
      const [ax, az] = rotateOffset(0, 1, item.rotation), center = localToWorld(item, [0, outlet.height, 0.5]);
      const mouth: Block = { id: item.id, kind: "solid", leafDensity: 0, rotation: item.rotation, center, half: [Math.max(grid.cell[0], item.size[0] * outlet.width / 2), Math.max(grid.cell[1], item.size[1] * outlet.span / 2), Math.max(grid.cell[0], grid.cell[2]) * 0.75] };
      const cells: number[] = [];
      forEachCell(grid, (index, x, y, z) => { if (!this.solid[index] && blockContains(mouth, cellCenter(grid, x, y, z))) cells.push(index); });
      const area = item.size[0] * outlet.width * item.size[1] * outlet.span;
      if (cells.length) this.jets.push({ axis: [ax, 0, az], cells, speed: flow / area });
    }
  }

  /** Exhaust fans remove air at their position; passive vents near the floor let the same amount in. */
  private placeVents(items: LayoutItem[]): void {
    const { grid } = this, { dims: [nx, , nz], cell, count } = grid;
    if (this.exchange.exhaust <= 0) return;
    for (const item of items.filter((entry) => isExhaust(entry.kind))) {
      const flow = Number(item.props.airflow) * Number(item.props.speed) / 100 / SECONDS_PER_HOUR, cells = this.cellsAround(item);
      for (const index of cells) this.supply[index] -= flow / cells.length;
    }
    const vents: number[] = [], rows = Math.max(1, Math.round(SIMULATION.air.ventHeight / cell[1]));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < nx; x++) for (const z of [0, nz - 1]) vents.push(cellIndex(grid, x, y, z));
      for (let z = 1; z < nz - 1; z++) for (const x of [0, nx - 1]) vents.push(cellIndex(grid, x, y, z));
    }
    const open = vents.filter((index) => !this.solid[index]);
    for (const index of open) this.supply[index] += this.exchange.exhaust / open.length;
    // Rounding must not leave a net source, or the pressure solve has no solution.
    const excess = this.supply.reduce((sum, value) => sum + value, 0) / Math.max(1, this.fluidCells);
    for (let i = 0; i < count; i++) if (!this.solid[i]) this.supply[i] -= excess;
  }

  run(steps: number): void {
    for (let i = 0; i < steps && !this.done; i++, this.steps++) {
      if (this.steps % 50 === 0) this.balance = balanceClimate(this.layout, this.settings, this.absorbed, (id) => this.steps ? this.plantSpeed(id) : 0.2);
      this.step();
    }
  }

  private step(): void {
    const dt = this.timeStep();
    this.advectVelocity(dt);
    this.applyForces(dt);
    this.project(dt);
    this.advectScalars(dt);
    this.exchangeScalars(dt);
  }

  private timeStep(): number {
    const { cell } = this.grid;
    let rate = 1e-6;
    const scan = (field: Float32Array, size: number) => { let peak = 0; for (let i = 0; i < field.length; i++) { const value = field[i] < 0 ? -field[i] : field[i]; if (value > peak) peak = value; } rate = Math.max(rate, peak / size); };
    scan(this.u, cell[0]); scan(this.v, cell[1]); scan(this.w, cell[2]);
    return Math.min(SIMULATION.air.maxTimeStep, CFL / rate);
  }

  private applyForces(dt: number): void {
    const { dims: [nx, ny, nz] } = this.grid, plane = nx * ny;
    const average = this.balance.air.temperature, lift = GRAVITY / (average + KELVIN) * dt;
    for (let z = 0; z < nz; z++) for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
      const above = x + nx * (y + ny * z);
      this.v[x + nx * (y + (ny + 1) * z)] += lift * ((this.temperature[above] + this.temperature[above - nx]) / 2 - average);
    }
    for (let z = 0, index = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, index++) {
      if (!this.drag[index]) continue;
      const a = x + (nx + 1) * (y + ny * z), b = x + nx * (y + (ny + 1) * z);
      const speed = Math.hypot(this.u[a] + this.u[a + 1], this.v[b] + this.v[b + nx], this.w[index] + this.w[index + plane]) / 2;
      const keep = 1 / Math.sqrt(1 + this.drag[index] * speed * dt);
      this.u[a] *= keep; this.u[a + 1] *= keep; this.v[b] *= keep; this.v[b + nx] *= keep; this.w[index] *= keep; this.w[index + plane] *= keep;
    }
    for (const jet of this.jets) for (const index of jet.cells) {
      const x = index % nx, y = Math.floor(index / nx) % ny, z = Math.floor(index / plane);
      const pull = (field: Float32Array, at: number, target: number) => { field[at] += (target - field[at]) * JET_RESPONSE; };
      const a = x + (nx + 1) * (y + ny * z), targetU = jet.axis[0] * jet.speed, targetV = jet.axis[1] * jet.speed, targetW = jet.axis[2] * jet.speed, b = x + nx * (y + (ny + 1) * z);
      pull(this.u, a, targetU); pull(this.u, a + 1, targetU); pull(this.w, index, targetW); pull(this.w, index + plane, targetW); pull(this.v, b, targetV); pull(this.v, b + nx, targetV);
    }
    this.closeFaces();
  }

  /** No flow through walls or into solid cells. */
  private closeFaces(): void {
    const { dims: [nx, ny, nz] } = this.grid, { solid } = this;
    for (let z = 0, index = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, index++) {
      const a = x + (nx + 1) * (y + ny * z), b = x + nx * (y + (ny + 1) * z);
      if (x === 0 || solid[index]) this.u[a] = 0;
      if (x === nx - 1 || solid[index]) this.u[a + 1] = 0;
      if (y === 0 || solid[index]) this.v[b] = 0;
      if (y === ny - 1 || solid[index]) this.v[b + nx] = 0;
      if (z === 0 || solid[index]) this.w[index] = 0;
      if (z === nz - 1 || solid[index]) this.w[index + nx * ny] = 0;
    }
  }

  private project(dt: number): void {
    const { dims: [nx, ny, nz], cell } = this.grid, { solid, pressure: p, u, v, w } = this, plane = nx * ny;
    const cx = 1 / cell[0] ** 2, cy = 1 / cell[1] ** 2, cz = 1 / cell[2] ** 2, volume = cell[0] * cell[1] * cell[2];
    for (let iteration = 0; iteration < SIMULATION.air.pressureIterations; iteration++) for (const parity of [0, 1]) {
      for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = (y + z + parity) & 1; x < nx; x += 2) {
        const i = x + nx * (y + ny * z);
        if (solid[i]) continue;
        const a = x + (nx + 1) * (y + ny * z), b = x + nx * (y + (ny + 1) * z);
        let weight = 0, neighbours = 0;
        if (x > 0 && !solid[i - 1]) { weight += cx; neighbours += cx * p[i - 1]; }
        if (x < nx - 1 && !solid[i + 1]) { weight += cx; neighbours += cx * p[i + 1]; }
        if (y > 0 && !solid[i - nx]) { weight += cy; neighbours += cy * p[i - nx]; }
        if (y < ny - 1 && !solid[i + nx]) { weight += cy; neighbours += cy * p[i + nx]; }
        if (z > 0 && !solid[i - plane]) { weight += cz; neighbours += cz * p[i - plane]; }
        if (z < nz - 1 && !solid[i + plane]) { weight += cz; neighbours += cz * p[i + plane]; }
        if (!weight) continue;
        const divergence = (u[a + 1] - u[a]) / cell[0] + (v[b + nx] - v[b]) / cell[1] + (w[i + plane] - w[i]) / cell[2] - this.supply[i] / volume;
        p[i] += OVER_RELAXATION * ((neighbours - divergence / dt) / weight - p[i]);
      }
    }
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (solid[i]) continue;
      if (x < nx - 1 && !solid[i + 1]) u[x + 1 + (nx + 1) * (y + ny * z)] -= dt * (p[i + 1] - p[i]) / cell[0];
      if (y < ny - 1 && !solid[i + nx]) v[x + nx * (y + 1 + (ny + 1) * z)] -= dt * (p[i + nx] - p[i]) / cell[1];
      if (z < nz - 1 && !solid[i + plane]) w[i + plane] -= dt * (p[i + plane] - p[i]) / cell[2];
    }
  }

  /** Interpolates a staggered component at a position in cell units. */
  private sample(field: Float32Array, mx: number, my: number, mz: number, x: number, y: number, z: number): number {
    x = x < 0 ? 0 : x > mx - 1 ? mx - 1 : x; y = y < 0 ? 0 : y > my - 1 ? my - 1 : y; z = z < 0 ? 0 : z > mz - 1 ? mz - 1 : z;
    const x0 = Math.min(mx - 2, x | 0), y0 = Math.min(my - 2, y | 0), z0 = Math.min(mz - 2, z | 0), fx = x - x0, fy = y - y0, fz = z - z0;
    const i = x0 + mx * (y0 + my * z0), j = i + mx * my;
    const near = (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy) + (field[i + mx] * (1 - fx) + field[i + mx + 1] * fx) * fy;
    const far = (field[j] * (1 - fx) + field[j + 1] * fx) * (1 - fy) + (field[j + mx] * (1 - fx) + field[j + mx + 1] * fx) * fy;
    return near * (1 - fz) + far * fz;
  }

  private velocityAt(x: number, y: number, z: number, out: Vec3): void {
    const { dims: [nx, ny, nz], cell } = this.grid;
    out[0] = this.sample(this.u, nx + 1, ny, nz, x, y - 0.5, z - 0.5) / cell[0];
    out[1] = this.sample(this.v, nx, ny + 1, nz, x - 0.5, y, z - 0.5) / cell[1];
    out[2] = this.sample(this.w, nx, ny, nz + 1, x - 0.5, y - 0.5, z) / cell[2];
  }

  /** Midpoint trace back along the flow. Positions are in cell units. */
  private traceBack(x: number, y: number, z: number, dt: number, out: Vec3): void {
    this.velocityAt(x, y, z, out);
    this.velocityAt(x - out[0] * dt / 2, y - out[1] * dt / 2, z - out[2] * dt / 2, out);
    out[0] = x - out[0] * dt; out[1] = y - out[1] * dt; out[2] = z - out[2] * dt;
  }

  private advectVelocity(dt: number): void {
    const { dims: [nx, ny, nz] } = this.grid, back: Vec3 = [0, 0, 0];
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x <= nx; x++, i++) { this.traceBack(x, y + 0.5, z + 0.5, dt, back); this.u0[i] = this.sample(this.u, nx + 1, ny, nz, back[0], back[1] - 0.5, back[2] - 0.5); }
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y <= ny; y++) for (let x = 0; x < nx; x++, i++) { this.traceBack(x + 0.5, y, z + 0.5, dt, back); this.v0[i] = this.sample(this.v, nx, ny + 1, nz, back[0] - 0.5, back[1], back[2] - 0.5); }
    for (let z = 0, i = 0; z <= nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { this.traceBack(x + 0.5, y + 0.5, z, dt, back); this.w0[i] = this.sample(this.w, nx, ny, nz + 1, back[0] - 0.5, back[1] - 0.5, back[2]); }
    [this.u, this.u0] = [this.u0, this.u]; [this.v, this.v0] = [this.v0, this.v]; [this.w, this.w0] = [this.w0, this.w];
    this.closeFaces();
  }

  private advectScalars(dt: number): void {
    const { dims: [nx, ny, nz], count } = this.grid, back: Vec3 = [0, 0, 0], origins = new Float32Array(count * 3);
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) if (!this.solid[i]) {
      this.traceBack(x + 0.5, y + 0.5, z + 0.5, dt, back);
      origins[i * 3] = back[0] - 0.5; origins[i * 3 + 1] = back[1] - 0.5; origins[i * 3 + 2] = back[2] - 0.5;
    }
    const move = (field: Float32Array): Float32Array => {
      const next = this.scratch;
      for (let i = 0; i < count; i++) next[i] = this.solid[i] ? field[i] : this.sample(field, nx, ny, nz, origins[i * 3], origins[i * 3 + 1], origins[i * 3 + 2]);
      this.scratch = field;
      return next;
    };
    this.temperature = move(this.temperature); this.vapour = move(this.vapour); this.co2 = move(this.co2);
  }

  private exchangeScalars(dt: number): void {
    const { cell, count } = this.grid, volume = cell[0] * cell[1] * cell[2], { exchange, room } = this;
    const heatCell = (index: number, watts: number) => { this.temperature[index] += watts * dt / (AIR_HEAT_CAPACITY * volume); };
    for (const [id, cells] of this.itemCells) {
      const output = this.balance.devices.get(id);
      if (output) for (const index of cells) {
        heatCell(index, output.heat / cells.length);
        this.vapour[index] = Math.max(0, this.vapour[index] + output.vapour * dt / (volume * cells.length));
        this.co2[index] += co2Change(output.co2 * dt / cells.length, volume);
      }
    }
    for (const [id, plant] of this.plantCells) {
      if (!plant.cells.length) continue;
      const leaf = this.leafState(id);
      for (const index of plant.cells) {
        heatCell(index, -latentCooling(leaf.transpiration) / plant.cells.length);
        this.vapour[index] += leaf.transpiration * dt / (volume * plant.cells.length);
        this.co2[index] -= co2Change(leaf.uptake * dt / plant.cells.length, volume);
      }
    }
    const loss = exchange.wallLoss / Math.max(1, this.wallCells.length);
    for (const index of this.wallCells) heatCell(index, -loss * (this.temperature[index] - room.temperature));
    for (let i = 0; i < count; i++) if (this.supply[i] > 0) {
      const fresh = Math.min(1, this.supply[i] * dt / volume);
      this.temperature[i] += (room.temperature - this.temperature[i]) * fresh; this.vapour[i] += (room.vapour - this.vapour[i]) * fresh; this.co2[i] += (room.co2 - this.co2[i]) * fresh;
    }
    this.hold(this.temperature, this.balance.air.temperature); this.hold(this.vapour, this.balance.air.vapour); this.hold(this.co2, this.balance.air.co2);
  }

  /** Shifts a field so its average stays on the steady balance. */
  private hold(field: Float32Array, target: number): void {
    let sum = 0;
    for (let i = 0; i < field.length; i++) if (!this.solid[i]) sum += field[i];
    const shift = target - sum / Math.max(1, this.fluidCells);
    for (let i = 0; i < field.length; i++) field[i] = Math.max(0, this.solid[i] ? target : field[i] + shift);
  }

  private centreVelocity(index: number): Vec3 {
    const { dims: [nx, ny] } = this.grid, x = index % nx, y = Math.floor(index / nx) % ny, z = Math.floor(index / (nx * ny));
    const a = x + (nx + 1) * (y + ny * z), b = x + nx * (y + (ny + 1) * z);
    return [(this.u[a] + this.u[a + 1]) / 2, (this.v[b] + this.v[b + nx]) / 2, (this.w[index] + this.w[index + nx * ny]) / 2];
  }

  private meanOver(cells: number[], value: (index: number) => number): number { return cells.reduce((sum, index) => sum + value(index), 0) / Math.max(1, cells.length); }
  private plantSpeed(id: string): number { return this.meanOver(this.plantCells.get(id)?.cells ?? [], (index) => Math.hypot(...this.centreVelocity(index))); }

  private leafState(id: string) {
    const { cells, area, traits } = this.plantCells.get(id)!;
    return leafExchange(area, this.absorbed[id] ?? 0, this.plantSpeed(id), { temperature: this.meanOver(cells, (i) => this.temperature[i]), vapour: this.meanOver(cells, (i) => this.vapour[i]), co2: this.meanOver(cells, (i) => this.co2[i]) }, traits);
  }

  result(): AirResult {
    const { dims: [nx, ny], cell, count } = this.grid, velocity = new Float32Array(count * 3);
    let speedSum = 0, still = 0, residual = 0, flow = 0;
    forEachCell(this.grid, (index, x, y, z) => {
      if (this.solid[index]) return;
      const [vx, vy, vz] = this.centreVelocity(index), speed = Math.hypot(vx, vy, vz);
      velocity.set([vx, vy, vz], index * 3);
      speedSum += speed;
      if (speed < SIMULATION.air.stillSpeed) still++;
      const a = x + (nx + 1) * (y + ny * z), b = x + nx * (y + (ny + 1) * z);
      residual += Math.abs((this.u[a + 1] - this.u[a]) / cell[0] + (this.v[b + nx] - this.v[b]) / cell[1] + (this.w[index + nx * ny] - this.w[index]) / cell[2] - this.supply[index] / (cell[0] * cell[1] * cell[2]));
      flow += speed / Math.min(...cell);
    });
    const plants: AirResult["plants"] = {};
    for (const [id, { cells }] of this.plantCells) {
      if (!cells.length) continue;
      const leaf = this.leafState(id), temperature = this.meanOver(cells, (i) => this.temperature[i]), vapour = this.meanOver(cells, (i) => this.vapour[i]);
      plants[id] = { speed: this.plantSpeed(id), temperature, leafTemperature: leaf.temperature, humidity: vapour, co2: this.meanOver(cells, (i) => this.co2[i]), transpiration: leaf.transpiration * SECONDS_PER_HOUR, uptake: leaf.uptake };
    }
    const tent = this.layout.tent, fluid = Math.max(1, this.fluidCells);
    return {
      grid: this.grid, velocity, temperature: this.temperature.slice(), vapour: this.vapour.slice(), co2: this.co2.slice(), solid: this.solid.slice(), plants,
      meanSpeed: speedSum / fluid, stillShare: still / fluid, airChangesPerHour: this.exchange.ventilation * SECONDS_PER_HOUR / (tent[0] * tent[1] * tent[2]),
      balance: this.balance, divergence: flow > 0 ? residual / flow : 0, progress: this.steps / this.totalSteps,
    };
  }
}
