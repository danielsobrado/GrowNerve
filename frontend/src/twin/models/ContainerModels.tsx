import { useMemo } from "react";
import { useDisposable } from "../rendering/useDisposable";
import { createWaterMaterial } from "../shaders/effects";
import { mediumMaterial } from "../shaders/surfaces";
import { SeedlingTray } from "./SupportModels";
import { Batch, Casing, Ring, Tube, type Instance, type Vec3 } from "./Parts";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function Medium({ medium, size, position }: { medium: string; size: [number, number]; position: Vec3 }) {
  return <mesh dispose={null} position={position} rotation={[-Math.PI / 2, 0, 0]} material={mediumMaterial(medium)} receiveShadow><planeGeometry args={size} /></mesh>;
}
function RoundMedium({ medium, radius, position }: { medium: string; radius: number; position: Vec3 }) {
  return <mesh dispose={null} position={position} rotation={[-Math.PI / 2, 0, 0]} material={mediumMaterial(medium)} receiveShadow><circleGeometry args={[radius, 36]} /></mesh>;
}

export function RaisedBed({ medium, fill }: { medium: string; fill: number }) {
  const boards = useMemo<Instance[]>(() => range(3).flatMap((row): Instance[] => { const y = 0.057 + row * 0.113; return [
    ...[-0.287, 0.287].map((z): Instance => ({ position: [0, y, z], scale: [1.2, 0.108, 0.026] })), ...[-0.587, 0.587].map((x): Instance => ({ position: [x, y, 0], scale: [0.026, 0.108, 0.55] })),
  ]; }), []);
  return <group>
    <Batch items={boards} color="#9c6b41" roughness={0.88} surface="concrete" shadows />
    <Batch color="#7f5432" roughness={0.9} items={[-0.56, 0.56].flatMap((x) => [-0.26, 0.26].map((z): Instance => ({ position: [x, 0.17, z], scale: [0.045, 0.34, 0.045] })))} />
    <Medium medium={medium} size={[1.15, 0.55]} position={[0, 0.05 + 0.27 * fill / 100, 0]} />
  </group>;
}

export function DutchBucket({ medium, fill }: { medium: string; fill: number }) {
  return <group>
    <Casing size={[0.28, 0.24, 0.23]} position={[0, 0.12, 0]} color="#2b3531" radius={0.02} />
    <Casing size={[0.3, 0.018, 0.25]} position={[0, 0.248, 0]} color="#1c2420" radius={0.008} />
    <Medium medium={medium} size={[0.255, 0.205]} position={[0, 0.2505 + fill / 100 * 0.008, 0]} />
    <Tube points={[[0.07, 0.03, 0.1], [0.07, 0.03, 0.125]]} radius={0.012} color="#dfe5e1" segments={4} />
    <Tube points={[[-0.09, 0.26, -0.13], [-0.09, 0.285, -0.08], [-0.06, 0.262, -0.03]]} radius={0.004} color="#20292a" />
  </group>;
}

export function CoirSlab({ medium }: { medium: string }) {
  return <group>
    <Casing size={[1, 0.092, 0.2]} position={[0, 0.047, 0]} color="#e9ece6" radius={0.022} />
    {range(4).map((i) => <group key={i} position={[-0.36 + i * 0.24, 0.0945, 0]}>
      <Medium medium={medium} size={[0.095, 0.095]} position={[0, 0.001, 0]} />
      <Batch color="#cfd5cc" items={[-0.05, 0.05].map((x): Instance => ({ position: [x, 0.001, 0], scale: [0.004, 0.002, 0.1] }))} />
    </group>)}
    <Batch color="#5f7e4c" items={range(9).map((i): Instance => ({ position: [-0.4 + i * 0.1, 0.045, 0.1005], scale: [0.06, 0.012, 0.001] }))} />
  </group>;
}

export function HangingBasket({ medium }: { medium: string }) {
  return <group>
    <mesh position={[0, 0.2, 0]} rotation={[Math.PI, 0, 0]} castShadow receiveShadow><sphereGeometry args={[0.175, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#6d5236" roughness={1} side={2} /></mesh>
    {[0.2, 0.12, 0.055].map((y) => <Ring key={y} radius={Math.sqrt(0.178 ** 2 - (0.2 - y) ** 2)} tube={0.0035} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} color="#1d2622" metalness={0.6} segments={48} />)}
    <RoundMedium medium={medium} radius={0.168} position={[0, 0.198, 0]} />
    {range(3).map((i) => { const a = i * Math.PI * 2 / 3; return <Tube key={i} points={[[Math.cos(a) * 0.178, 0.2, Math.sin(a) * 0.178], [Math.cos(a) * 0.085, 0.4, Math.sin(a) * 0.085], [0, 0.58, 0]]} radius={0.0025} color="#8f9994" metalness={0.8} />; })}
    <Ring radius={0.018} tube={0.003} position={[0, 0.6, 0]} color="#8f9994" />
  </group>;
}

export function LivingWall({ medium }: { medium: string }) {
  const pockets = range(3).flatMap((row) => range(4).map((column): [number, number] => [-0.324 + column * 0.216, 0.144 + row * 0.384]));
  return <group>
    <Casing size={[0.9, 1.2, 0.03]} position={[0, 0.6, -0.075]} color="#26312c" radius={0.012} />
    {pockets.map(([x, y]) => <group key={`${x}/${y}`} position={[x, y, 0.02]}>
      <mesh rotation={[0.28, 0, 0]} position={[0, -0.06, 0]} castShadow receiveShadow><boxGeometry args={[0.195, 0.17, 0.1]} /><meshStandardMaterial color="#37453e" roughness={0.95} /></mesh>
      <Medium medium={medium} size={[0.17, 0.09]} position={[0, 0.034, 0.016]} />
    </group>)}
    <Tube points={[[-0.45, 1.18, -0.03], [0, 1.18, -0.03], [0.44, 1.18, -0.03]]} radius={0.008} color="#1b2320" />
  </group>;
}

export function KratkyJar({ fill }: { fill: number }) {
  const water = useMemo(() => createWaterMaterial("#6cbfa2"), []);
  useDisposable(water);
  const level = 0.15 * fill / 100;
  return <group>
    {level > 0 && <mesh dispose={null} position={[0, 0.01 + level / 2, 0]} material={water}><cylinderGeometry args={[0.056, 0.056, level, 32]} /></mesh>}
    <mesh position={[0, 0.085, 0]} castShadow><cylinderGeometry args={[0.062, 0.062, 0.17, 40, 1, true]} /><meshPhysicalMaterial color="#dff2ee" transparent opacity={0.22} roughness={0.04} clearcoat={1} side={2} depthWrite={false} /></mesh>
    <mesh position={[0, 0.183, 0]} castShadow><cylinderGeometry args={[0.05, 0.05, 0.026, 40]} /><meshStandardMaterial color="#d8dedb" metalness={0.9} roughness={0.25} /></mesh>
    <RoundMedium medium="clay" radius={0.036} position={[0, 0.197, 0]} />
  </group>;
}

export function EbbFlowTray() {
  const walls: Instance[] = [...[-0.283, 0.283].map((z): Instance => ({ position: [0, 0.065, z], scale: [1.18, 0.13, 0.014] })), ...[-0.583, 0.583].map((x): Instance => ({ position: [x, 0.065, 0], scale: [0.014, 0.13, 0.56] }))];
  return <group>
    <Casing size={[1.17, 0.025, 0.57]} position={[0, 0.0125, 0]} color="#141b18" radius={0.008} />
    <Batch items={walls} color="#1b2420" roughness={0.5} surface="plastic" shadows />
    <Batch items={range(9).map((i): Instance => ({ position: [0, 0.034, -0.24 + i * 0.06], scale: [1.1, 0.02, 0.016] }))} color="#222d28" surface="plastic" />
    {[-0.47, 0.47].map((x) => <mesh key={x} position={[x, 0.055, 0]}><cylinderGeometry args={[0.017, 0.02, 0.07, 20]} /><meshStandardMaterial color="#4a5a53" roughness={0.6} /></mesh>)}
  </group>;
}

export function NutrientTank({ fill }: { fill: number }) {
  const level = 0.5 * fill / 100;
  return <group>
    <mesh position={[0, 0.28, 0]} castShadow receiveShadow><cylinderGeometry args={[0.205, 0.195, 0.55, 48]} /><meshPhysicalMaterial color="#dfe7e1" roughness={0.4} transparent opacity={0.72} depthWrite={false} /></mesh>
    {level > 0 && <mesh position={[0, 0.02 + level / 2, 0]}><cylinderGeometry args={[0.192, 0.188, level, 40]} /><meshStandardMaterial color="#5f9f6d" roughness={0.3} /></mesh>}
    {[0.06, 0.28, 0.5].map((y) => <Ring key={y} radius={0.205} tube={0.006} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} color="#c3cec7" metalness={0} segments={48} />)}
    <mesh position={[0, 0.565, 0]} castShadow><cylinderGeometry args={[0.21, 0.21, 0.03, 48]} /><meshStandardMaterial color="#27332d" roughness={0.6} /></mesh>
    <mesh position={[0, 0.595, 0]} castShadow><cylinderGeometry args={[0.07, 0.075, 0.04, 32]} /><meshStandardMaterial color="#3f8f4d" roughness={0.5} /></mesh>
    <Batch color="#2b3a33" items={range(8).map((i): Instance => ({ position: [0, 0.08 + i * 0.06, 0.204], scale: [i % 2 ? 0.02 : 0.036, 0.003, 0.004] }))} />
    <Tube points={[[0.19, 0.06, 0], [0.23, 0.06, 0], [0.235, 0.035, 0]]} radius={0.012} color="#c59b45" metalness={0.8} segments={8} />
  </group>;
}

export function TrellisPanel() {
  return <group>
    <Batch color="#9a7146" roughness={0.88} shadows items={[...[-0.48, -0.16, 0.16, 0.48].map((x): Instance => ({ position: [x, 0.9, 0], scale: [0.024, 1.8, 0.02] })), ...range(8).map((i): Instance => ({ position: [0, 0.14 + i * 0.225, 0.014], scale: [1, 0.018, 0.012] }))]} />
  </group>;
}

export function GrowBag({ medium }: { medium: string }) {
  return <group>
    <mesh position={[0, 0.07, 0]} scale={[1, 0.42, 1]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow><capsuleGeometry args={[0.175, 0.61, 12, 40]} /><meshStandardMaterial color="#e8ebe4" roughness={0.42} /></mesh>
    <Batch color="#4f8a45" roughness={0.45} items={[-0.16, 0.16].map((x): Instance => ({ position: [x, 0.07, 0], scale: [0.035, 0.151, 0.355] }))} />
    {[-0.307, 0, 0.307].map((x) => <RoundMedium key={x} medium={medium} radius={0.075} position={[x, 0.147, 0]} />)}
  </group>;
}

export function WindowBox({ medium, fill }: { medium: string; fill: number }) {
  return <group>
    <Batch color="#a9552f" roughness={0.85} surface="concrete" shadows items={[...[-0.098, 0.098].map((z): Instance => ({ position: [0, 0.1, z], scale: [0.78, 0.19, 0.018] })), ...[-0.382, 0.382].map((x): Instance => ({ position: [x, 0.1, 0], scale: [0.018, 0.19, 0.2] })), { position: [0, 0.012, 0], scale: [0.78, 0.02, 0.2] }]} />
    <Batch color="#bb6238" roughness={0.85} surface="concrete" shadows items={[...[-0.1, 0.1].map((z): Instance => ({ position: [0, 0.188, z], scale: [0.8, 0.024, 0.026] })), ...[-0.387, 0.387].map((x): Instance => ({ position: [x, 0.188, 0], scale: [0.026, 0.024, 0.22] }))]} />
    <Medium medium={medium} size={[0.75, 0.18]} position={[0, 0.03 + 0.15 * fill / 100, 0]} />
  </group>;
}

export function BarrelPlanter({ medium, fill }: { medium: string; fill: number }) {
  const count = 22, staves = range(count).map((i): Instance => { const a = i * Math.PI * 2 / count; return { position: [Math.cos(a) * 0.285, 0.21, Math.sin(a) * 0.285], scale: [0.026, 0.42, 0.079], rotation: [0, -a, 0] }; });
  return <group>
    <Batch items={staves} color="#8d6038" roughness={0.9} surface="concrete" shadows />
    {[0.07, 0.33].map((y) => <mesh key={y} position={[0, y, 0]} castShadow><cylinderGeometry args={[0.306, 0.306, 0.032, 60, 1, true]} /><meshStandardMaterial color="#4a5049" metalness={0.8} roughness={0.45} side={2} /></mesh>)}
    <RoundMedium medium={medium} radius={0.277} position={[0, 0.06 + 0.34 * fill / 100, 0]} />
  </group>;
}

const PLANTER_TIERS = [0, 0.273, 0.546];

/** Three stacked tiers of four pockets, with a last pot on top. Pockets match the catalog sockets. */
export function StackedPlanter({ medium }: { medium: string }) {
  return <group>
    {PLANTER_TIERS.map((y) => <group key={y} position={[0, y, 0]}>
      <mesh position={[0, 0.13, 0]} castShadow><cylinderGeometry args={[0.13, 0.11, 0.27, 40]} /><meshStandardMaterial color="#b5633d" roughness={0.8} /></mesh>
      {range(4).map((i) => <group key={i} rotation={[0, i * Math.PI / 2, 0]} position={[0, 0, 0]}><group position={[0.15, 0, 0]}>
        <mesh position={[0, 0.115, 0]} castShadow receiveShadow><cylinderGeometry args={[0.07, 0.042, 0.15, 32]} /><meshStandardMaterial color="#c26d45" roughness={0.8} /></mesh>
        <RoundMedium medium={medium} radius={0.062} position={[0, 0.1915, 0]} />
      </group></group>)}
    </group>)}
    <mesh position={[0, 0.93, 0]} castShadow><cylinderGeometry args={[0.14, 0.1, 0.24, 40]} /><meshStandardMaterial color="#c26d45" roughness={0.8} /></mesh>
    <RoundMedium medium={medium} radius={0.128} position={[0, 1.0515, 0]} />
  </group>;
}

/** Heated base with a clear vented lid over the seedlings. */
export function Propagator({ cells, sprouted }: { cells: number; sprouted: number }) {
  return <group>
    <Casing size={[0.6, 0.06, 0.4]} position={[0, 0.03, 0]} color="#22302a" radius={0.014} />
    <group position={[0, 0.045, 0]} scale={[1, 1, 1.25]}><SeedlingTray cells={cells} sprouted={sprouted} /></group>
    <mesh position={[0, 0.155, 0]}><boxGeometry args={[0.57, 0.19, 0.37]} /><meshPhysicalMaterial color="#e4f4f0" transparent opacity={0.16} roughness={0.05} clearcoat={1} depthWrite={false} side={2} /></mesh>
    <Batch color="#dcebe6" items={[...[-0.186, 0.186].map((z): Instance => ({ position: [0, 0.25, z], scale: [0.575, 0.006, 0.006] })), ...[-0.286, 0.286].map((x): Instance => ({ position: [x, 0.25, 0], scale: [0.006, 0.006, 0.375] }))]} />
    {[-0.14, 0.14].map((x) => <mesh key={x} position={[x, 0.254, 0]}><cylinderGeometry args={[0.028, 0.028, 0.012, 32]} /><meshStandardMaterial color="#22302a" roughness={0.5} /></mesh>)}
  </group>;
}
