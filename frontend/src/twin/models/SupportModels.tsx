import { useMemo } from "react";
import { Batch, Casing, Tube, type Instance, type Vec3 } from "./Parts";
import { mediumMaterial } from "../shaders/surfaces";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);
const corners = (x: number, z: number): [number, number][] => [[-x, -z], [x, -z], [x, z], [-x, z]];

/** Rolling bench with a slatted deck and a drip lip. */
export function GrowTable() {
  const frame = useMemo<Instance[]>(() => [
    ...corners(0.56, 0.26).map(([x, z]): Instance => ({ position: [x, 0.34, z], scale: [0.035, 0.6, 0.035] })),
    ...[-0.26, 0.26].map((z): Instance => ({ position: [0, 0.16, z], scale: [1.1, 0.025, 0.025] })),
    ...[-0.56, 0.56].map((x): Instance => ({ position: [x, 0.16, 0], scale: [0.025, 0.025, 0.52] })),
    ...[-0.285, 0.285].map((z): Instance => ({ position: [0, 0.665, z], scale: [1.2, 0.07, 0.03] })),
    ...[-0.585, 0.585].map((x): Instance => ({ position: [x, 0.665, 0], scale: [0.03, 0.07, 0.6] })),
  ], []);
  const slats = useMemo<Instance[]>(() => range(18).map((i) => ({ position: [-0.544 + i * 0.064, 0.685, 0], scale: [0.045, 0.014, 0.55] })), []);
  return <group>
    <Batch items={frame} color="#cfd6d2" metalness={0.85} roughness={0.36} surface="metal" shadows />
    <Batch items={slats} color="#aeb8b2" metalness={0.7} roughness={0.42} surface="metal" shadows />
    {corners(0.56, 0.26).map(([x, z]) => <mesh key={`${x}/${z}`} position={[x, 0.025, z]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.025, 0.025, 0.02, 20]} /><meshStandardMaterial color="#1b211e" roughness={0.7} /></mesh>)}
  </group>;
}

const SHELF_LEVELS = [0.09, 0.39, 0.69, 1];

/** Four-tier wire rack. Shelf tops match the catalog's `surfaces`. */
export function ShelfRack() {
  const tops = SHELF_LEVELS.map((level) => level * 1.8);
  const posts = useMemo<Instance[]>(() => corners(0.435, 0.21).map(([x, z]) => ({ position: [x, 0.9, z], scale: [0.026, 1.8, 0.026] })), []);
  const shelves = useMemo<Instance[]>(() => SHELF_LEVELS.map((level) => level * 1.8).flatMap((top): Instance[] => [
    ...[-0.215, 0.215].map((z): Instance => ({ position: [0, top - 0.018, z], scale: [0.9, 0.034, 0.012] })),
    ...[-0.443, 0.443].map((x): Instance => ({ position: [x, top - 0.018, 0], scale: [0.012, 0.034, 0.43] })),
    ...range(21).map((i): Instance => ({ position: [-0.42 + i * 0.042, top - 0.004, 0], scale: [0.006, 0.006, 0.43] })),
    ...[-0.1, 0.1].map((z): Instance => ({ position: [0, top - 0.011, z], scale: [0.88, 0.008, 0.008] })),
  ]), []);
  return <group>
    <Batch items={posts} color="#c4ccc8" metalness={0.92} roughness={0.28} surface="metal" shadows />
    <Batch items={shelves} color="#d7ddd9" metalness={0.92} roughness={0.26} shadows />
    {tops.flatMap((top) => corners(0.435, 0.21).map(([x, z]) => <mesh key={`${top}/${x}/${z}`} position={[x, top - 0.02, z]}><cylinderGeometry args={[0.02, 0.023, 0.04, 16]} /><meshStandardMaterial color="#1e2622" roughness={0.6} /></mesh>))}
  </group>;
}

const CHANNEL_SITES = range(6).map((i) => (-0.4 + i * 0.16) * 1.2);

/** Food-grade gully with six collars, matching the catalog sockets. */
export function NftChannel() {
  return <group>
    <Casing size={[1.18, 0.075, 0.13]} position={[0, 0.055, 0]} color="#eef1ec" radius={0.014} />
    {[-1, 1].map((side) => <Casing key={side} size={[0.03, 0.09, 0.14]} position={[side * 0.585, 0.055, 0]} color="#41504a" radius={0.01} />)}
    {CHANNEL_SITES.map((x) => <group key={x} position={[x, 0.093, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.03, 0.005, 10, 28]} /><meshStandardMaterial color="#34423b" roughness={0.55} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}><circleGeometry args={[0.028, 24]} /><meshStandardMaterial color="#0a100d" roughness={0.9} /></mesh>
    </group>)}
    <Batch color="#5a6962" items={[-0.4, 0.4].map((x): Instance => ({ position: [x, 0.009, 0], scale: [0.05, 0.018, 0.12] }))} />
    <Tube points={[[-0.6, 0.055, 0], [-0.63, 0.055, 0.02], [-0.64, 0.02, 0.05]] as Vec3[]} radius={0.008} color="#223a48" />
  </group>;
}

/** Cell tray; `sprouted` percent of its cells carry a pair of seed leaves. */
export function SeedlingTray({ cells, sprouted }: { cells: number; sprouted: number }) {
  const { plugs, sprouts, size } = useMemo(() => {
    const columns = Math.max(1, Math.round(Math.sqrt(cells * 2))), rows = Math.max(1, Math.ceil(cells / columns));
    const pitch: [number, number] = [0.5 / columns, 0.25 / rows], side = Math.min(...pitch);
    const positions = range(cells).map((i): [number, number] => [-0.25 + (i % columns + 0.5) * pitch[0], -0.125 + (Math.floor(i / columns) + 0.5) * pitch[1]]);
    // A low-discrepancy sequence scatters empty cells instead of leaving a blank block.
    const alive = positions.filter((_, i) => (i * 0.618034) % 1 < sprouted / 100);
    return {
      size: side,
      plugs: positions.map(([x, z]): Vec3 => [x, 0.046, z]),
      sprouts: alive.flatMap(([x, z], i): Instance[] => {
        const angle = i * 2.4, leaf = side * 0.42;
        return [
          { position: [x, 0.062, z], scale: [0.0018, 0.032, 0.0018] },
          ...[0, Math.PI].map((turn): Instance => ({ position: [x + Math.sin(angle + turn) * leaf * 0.8, 0.08, z + Math.cos(angle + turn) * leaf * 0.8], scale: [leaf * 0.55, 0.0022, leaf], rotation: [0.2, angle + turn, 0] })),
        ];
      }),
    };
  }, [cells, sprouted]);
  const plugItems = useMemo(() => plugs.map((position): Instance => ({ position, scale: [size * 0.8, 0.004, size * 0.8] })), [plugs, size]);
  return <group>
    <Casing size={[0.54, 0.045, 0.28]} position={[0, 0.0225, 0]} color="#1c2420" radius={0.012} />
    <group dispose={null}><Batch key={`plugs-${plugItems.length}`} items={plugItems} color="#3b281a" roughness={1} material={mediumMaterial("coco")} /></group>
    {sprouts.length > 0 && <Batch key={`sprouts-${sprouts.length}`} items={sprouts} color="#86bf4e" roughness={0.55} sphere shadows />}
  </group>;
}

const TIMBER = "#a3764a";

/** Timber bench with a lower shelf, a back board and a tool rail. */
export function PottingBench() {
  return <group>
    <Batch color={TIMBER} roughness={0.88} surface="concrete" shadows items={[
      ...corners(0.51, 0.235).map(([x, z]): Instance => ({ position: [x, z < 0 ? 0.65 : 0.42, z], scale: [0.055, z < 0 ? 1.3 : 0.84, 0.055] })),
      ...range(5).map((i): Instance => ({ position: [0, 0.846, -0.22 + i * 0.11], scale: [1.1, 0.024, 0.104] })),
      ...range(5).map((i): Instance => ({ position: [0, 0.209, -0.2 + i * 0.1], scale: [1, 0.022, 0.085] })),
      { position: [0, 1.0, -0.225], scale: [1, 0.09, 0.02] }, { position: [0, 1.23, -0.225], scale: [1.08, 0.09, 0.022] },
    ]} />
    <Batch color="#59645f" metalness={0.85} roughness={0.35} items={range(6).map((i): Instance => ({ position: [-0.4 + i * 0.16, 1.2, -0.2], scale: [0.008, 0.008, 0.04] }))} />
  </group>;
}

const TROLLEY_DECKS = [0.19, 0.5035, 0.817];

export function HarvestTrolley() {
  return <group>
    <Batch color="#cfd6d2" metalness={0.45} roughness={0.5} shadows items={[
      ...corners(0.375, 0.225).map(([x, z]): Instance => ({ position: [x, x < 0 ? 0.51 : 0.45, z], scale: [0.022, x < 0 ? 0.86 : 0.74, 0.022] })),
      ...TROLLEY_DECKS.map((y): Instance => ({ position: [0, y - 0.007, 0], scale: [0.76, 0.014, 0.46] })),
      { position: [-0.385, 0.935, 0], scale: [0.026, 0.026, 0.48] },
    ]} />
    {corners(0.35, 0.2).map(([x, z]) => <mesh key={`${x}/${z}`} position={[x, 0.045, z]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.045, 0.045, 0.026, 28]} /><meshStandardMaterial color="#1b211e" roughness={0.7} /></mesh>)}
  </group>;
}

/** Garden arch whose sides carry climbing crops. */
export function TrellisArch() {
  const radius = 0.62, spring = 1.46;
  return <group>
    {[-0.23, 0.23].map((z) => <Tube key={z} radius={0.014} color="#2c3a33" metalness={0.6} segments={60} points={[[-radius, 0, z], [-radius, spring / 2, z], [-radius, spring, z], ...range(5).map((i): Vec3 => { const a = Math.PI * (1 - (i + 1) / 6); return [Math.cos(a) * radius, spring + Math.sin(a) * radius, z]; }), [radius, spring, z], [radius, spring / 2, z], [radius, 0, z]]} />)}
    <Batch color="#3a4b42" metalness={0.5} roughness={0.45} shadows items={[
      ...[-radius, radius].flatMap((x) => range(7).map((i): Instance => ({ position: [x, 0.18 + i * 0.21, 0], scale: [0.01, 0.01, 0.46] }))),
      ...range(7).map((i): Instance => { const a = Math.PI * (i + 1) / 8; return { position: [Math.cos(a) * radius, spring + Math.sin(a) * radius, 0], scale: [0.01, 0.01, 0.46] }; }),
    ]} />
  </group>;
}
