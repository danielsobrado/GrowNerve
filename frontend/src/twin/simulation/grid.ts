import type { Vec3 } from "../tentLayout";

/** Regular cells filling the growing space. x and z are centred on the origin; y starts at the floor. */
export interface Grid { dims: Vec3; cell: Vec3; origin: Vec3; count: number }

export function createGrid(space: Vec3, maxCells: number, minCell = 0): Grid {
  const target = Math.max(minCell, Math.cbrt(space[0] * space[1] * space[2] / maxCells));
  const dims = space.map((length) => Math.max(4, Math.floor(length / target))) as Vec3;
  return { dims, cell: space.map((length, axis) => length / dims[axis]) as Vec3, origin: [-space[0] / 2, 0, -space[2] / 2], count: dims[0] * dims[1] * dims[2] };
}

export const cellIndex = ({ dims }: Grid, x: number, y: number, z: number): number => x + dims[0] * (y + dims[1] * z);

export const cellCenter = ({ cell, origin }: Grid, x: number, y: number, z: number): Vec3 => [origin[0] + (x + 0.5) * cell[0], origin[1] + (y + 0.5) * cell[1], origin[2] + (z + 0.5) * cell[2]];

export function forEachCell(grid: Grid, visit: (index: number, x: number, y: number, z: number) => void): void {
  const [nx, ny, nz] = grid.dims;
  for (let z = 0, index = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, index++) visit(index, x, y, z);
}

/** Trilinear sample of a cell-centred field; `stride` interleaves vector components. Points outside are clamped. */
export function sampleField(grid: Grid, field: ArrayLike<number>, [px, py, pz]: Vec3, stride = 1, offset = 0): number {
  const { dims, cell, origin } = grid;
  const axis = (value: number, a: 0 | 1 | 2): [number, number, number] => {
    const position = Math.max(0, Math.min(dims[a] - 1, (value - origin[a]) / cell[a] - 0.5));
    const low = Math.min(dims[a] - 2, Math.floor(position));
    return [low, low + 1, position - low];
  };
  const [x0, x1, fx] = axis(px, 0), [y0, y1, fy] = axis(py, 1), [z0, z1, fz] = axis(pz, 2);
  const at = (x: number, y: number, z: number) => field[cellIndex(grid, x, y, z) * stride + offset];
  const row = (y: number, z: number) => at(x0, y, z) * (1 - fx) + at(x1, y, z) * fx;
  const plane = (z: number) => row(y0, z) * (1 - fy) + row(y1, z) * fy;
  return plane(z0) * (1 - fz) + plane(z1) * fz;
}
