import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type { Group } from "three";
import { Batch, Casing, Ring, Tube, type Instance } from "./Parts";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Hanging activated-carbon canister. The pre-filter sleeve greys with use. */
export function CarbonFilter({ hours }: { hours: number }) {
  const mesh = useMemo<Instance[]>(() => range(44).map((i) => {
    const angle = i / 44 * Math.PI * 2;
    return { position: [Math.cos(angle) * 0.108, 0.12 + Math.sin(angle) * 0.108, 0], scale: [0.004, 0.004, 0.44], rotation: [0, 0, angle] };
  }), []);
  const wear = Math.min(1, hours / 8000);
  return <group>
    <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow><cylinderGeometry args={[0.104, 0.104, 0.44, 48]} /><meshStandardMaterial color={`hsl(60, 4%, ${Math.round(82 - wear * 46)}%)`} roughness={0.96} /></mesh>
    <Batch items={mesh} color="#aab4af" metalness={0.8} roughness={0.35} />
    {[-0.16, 0, 0.16].map((z) => <Ring key={z} radius={0.11} tube={0.003} position={[0, 0.12, z]} color="#b8c1bc" segments={48} />)}
    {[-0.225, 0.225].map((z) => <mesh key={z} position={[0, 0.12, z]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.12, 0.12, 0.03, 48]} /><meshStandardMaterial color="#d3d9d5" metalness={0.75} roughness={0.32} /></mesh>)}
    <mesh position={[0, 0.12, 0.258]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.064, 0.064, 0.04, 40, 1, true]} /><meshStandardMaterial color="#c9d0cc" metalness={0.8} roughness={0.3} side={2} /></mesh>
  </group>;
}

const SWING = 0.7;

/** Column fan whose louvre head sweeps from side to side at the chosen speed. */
export function TowerFan({ speed }: { speed: number }) {
  const head = useRef<Group>(null), phase = useRef(0);
  useFrame((_, delta) => {
    if (!head.current || speed <= 0) return;
    phase.current += Math.min(delta, 0.05) * (0.25 + speed / 100 * 0.6);
    head.current.rotation.y = Math.sin(phase.current) * SWING;
  });
  return <group>
    <mesh position={[0, 0.018, 0]} castShadow><cylinderGeometry args={[0.112, 0.12, 0.036, 48]} /><meshStandardMaterial color="#1b211e" roughness={0.45} /></mesh>
    <group ref={head}>
      <Casing size={[0.14, 0.86, 0.13]} position={[0, 0.49, -0.005]} color="#e6eae6" radius={0.045} />
      <Casing size={[0.092, 0.66, 0.03]} position={[0, 0.47, 0.052]} color="#101613" radius={0.012} />
      <Batch color="#2c3631" roughness={0.4} items={range(30).map((i): Instance => ({ position: [0, 0.16 + i * 0.0214, 0.066], scale: [0.086, 0.006, 0.016], rotation: [0.5, 0, 0] }))} />
      <mesh position={[0, 0.86, 0.0615]}><circleGeometry args={[0.02, 24]} /><meshStandardMaterial color="#0d1512" emissive="#7dff9a" emissiveIntensity={speed > 0 ? 1.4 : 0} /></mesh>
    </group>
  </group>;
}

export function WaterChiller() {
  return <group>
    <Casing size={[0.32, 0.31, 0.42]} position={[0, 0.185, 0]} color="#dfe4e1" radius={0.03} />
    <Casing size={[0.3, 0.03, 0.4]} position={[0, 0.345, 0]} color="#2a3430" radius={0.012} />
    <Batch color="#222b27" items={range(13).map((i): Instance => ({ position: [0.161, 0.09 + i * 0.016, -0.02], scale: [0.004, 0.007, 0.3] }))} />
    <Batch color="#222b27" items={range(13).map((i): Instance => ({ position: [-0.161, 0.09 + i * 0.016, -0.02], scale: [0.004, 0.007, 0.3] }))} />
    <Casing size={[0.15, 0.065, 0.01]} position={[0, 0.27, 0.212]} color="#0c1411" radius={0.004} />
    <mesh position={[0, 0.272, 0.2185]}><planeGeometry args={[0.09, 0.03]} /><meshStandardMaterial color="#04120e" emissive="#46e0c8" emissiveIntensity={1.1} /></mesh>
    {[-0.08, 0.08].map((x) => <Tube key={x} points={[[x, 0.29, -0.2], [x, 0.29, -0.235]]} radius={0.014} color="#3f7d94" segments={4} />)}
    <Batch color="#161c19" items={[[-0.12, -0.16], [0.12, -0.16], [-0.12, 0.16], [0.12, 0.16]].map(([x, z]): Instance => ({ position: [x, 0.015, z], scale: [0.035, 0.03, 0.035] }))} />
  </group>;
}

const LINE_COLORS = ["#d8433b", "#3c8fd9", "#e2b33a", "#5db75a", "#a968d1", "#e2803a", "#4ac0b8", "#c9ced0"];

/** Peristaltic doser with one colour-coded head per channel. */
export function DosingPump({ channels }: { channels: number }) {
  const count = Math.max(1, Math.min(8, Math.round(channels))), pitch = 0.32 / count, radius = Math.min(0.034, pitch * 0.42);
  return <group>
    <Casing size={[0.36, 0.15, 0.09]} position={[0, 0.115, -0.02]} color="#24302b" radius={0.014} />
    {range(count).map((i) => {
      const x = -0.16 + (i + 0.5) * pitch;
      return <group key={i} position={[x, 0.115, 0.027]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[radius, radius, 0.034, 32]} /><meshPhysicalMaterial color="#c8d8d8" transparent opacity={0.45} roughness={0.1} clearcoat={1} /></mesh>
        <Batch color="#e9ecea" items={[0, 1, 2].map((roller): Instance => { const a = roller * Math.PI * 2 / 3 + i; return { position: [Math.cos(a) * radius * 0.5, Math.sin(a) * radius * 0.5, 0.004], scale: [radius * 0.24, radius * 0.24, 0.014] }; })} sphere />
        <Tube points={[[-radius * 0.7, -radius * 0.6, 0.004], [-radius * 0.8, -0.07, 0.012], [-radius * 0.7, -0.113, 0.03]]} radius={0.0032} color={LINE_COLORS[i]} segments={12} />
        <Tube points={[[radius * 0.7, -radius * 0.6, 0.004], [radius * 0.8, -0.07, 0.012], [radius * 0.7, -0.113, 0.03]]} radius={0.0032} color={LINE_COLORS[i]} segments={12} />
        <mesh position={[0, radius + 0.014, 0]}><sphereGeometry args={[0.0035, 10, 8]} /><meshStandardMaterial color="#06210f" emissive="#73ff8f" emissiveIntensity={1.6} /></mesh>
      </group>;
    })}
  </group>;
}
