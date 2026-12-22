import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { Group } from "three";
import { useDisposable } from "../rendering/useDisposable";
import { createDiodeMaterial } from "../shaders/effects";
import { SPECTRUM_COLORS } from "../spectrum";
import { Mist } from "./Mist";
import { Batch, Casing, Ring, Tube, type Instance, type Vec3 } from "./Parts";
import { StatusLight } from "./SensorModels";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

function useDiodes(output: number, spectrum: string) {
  const diode = useMemo(() => createDiodeMaterial("#ffffff"), []);
  useDisposable(diode.material);
  useEffect(() => { diode.level.value = output / 100; diode.emission.value.set(SPECTRUM_COLORS[spectrum] ?? SPECTRUM_COLORS.full); }, [diode, output, spectrum]);
  return diode.material;
}
interface LampProps { output: number; spectrum: string }

export function GrowBulb(props: LampProps) {
  const glow = useDiodes(props.output, props.spectrum);
  return <group>
    <mesh dispose={null} position={[0, 0.045, 0]} material={glow}><sphereGeometry args={[0.045, 28, 18]} /></mesh>
    <mesh position={[0, 0.085, 0]} castShadow><cylinderGeometry args={[0.035, 0.1, 0.08, 40, 1, true]} /><meshStandardMaterial color="#28332e" metalness={0.6} roughness={0.35} side={2} /></mesh>
    <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.022, 0.03, 0.06, 24]} /><meshStandardMaterial color="#141a17" roughness={0.5} /></mesh>
    <Tube points={[[0, 0.17, 0], [0.002, 0.26, 0.002], [0, 0.34, 0]]} radius={0.004} color="#111714" />
  </group>;
}

export function TubeLight(props: LampProps) {
  const glow = useDiodes(props.output, props.spectrum);
  return <group>
    <Casing size={[1.18, 0.034, 0.1]} position={[0, 0.053, 0]} color="#e4e9e6" radius={0.01} />
    <mesh dispose={null} position={[0, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={glow}><cylinderGeometry args={[0.013, 0.013, 1.1, 20]} /></mesh>
    {[-0.565, 0.565].map((x) => <Casing key={x} size={[0.03, 0.04, 0.04]} position={[x, 0.02, 0]} color="#b9c2bd" radius={0.006} />)}
  </group>;
}

export function TrackSpot(props: LampProps) {
  const glow = useDiodes(props.output, props.spectrum);
  return <group>
    <mesh position={[0, 0.075, 0]} castShadow><cylinderGeometry args={[0.036, 0.046, 0.13, 36]} /><meshStandardMaterial color="#18201c" metalness={0.5} roughness={0.35} /></mesh>
    <Batch color="#101613" items={range(5).map((i): Instance => ({ position: [0, 0.105 + i * 0.008, 0], scale: [0.082, 0.003, 0.082] }))} />
    <mesh dispose={null} position={[0, 0.0095, 0]} rotation={[Math.PI / 2, 0, 0]} material={glow}><circleGeometry args={[0.038, 32]} /></mesh>
    <Tube points={[[0, 0.14, 0], [0, 0.2, 0]]} radius={0.007} color="#59645f" metalness={0.8} segments={4} />
    <Casing size={[0.1, 0.022, 0.034]} position={[0, 0.222, 0]} color="#dfe4e1" radius={0.006} />
  </group>;
}

/** Turns with fan speed; `axis` is the shaft direction. */
function useSpin(speed: number, axis: "y" | "z") {
  const rotor = useRef<Group>(null);
  useFrame((_, delta) => { if (rotor.current) rotor.current.rotation[axis] += Math.min(delta, 0.05) * speed / 100 * (axis === "y" ? 7 : 22); });
  return rotor;
}

export function WallFan({ speed }: { speed: number }) {
  const rotor = useSpin(speed, "z"), head = useRef<Group>(null), phase = useRef(0);
  useFrame((_, delta) => { if (head.current && speed > 0) { phase.current += Math.min(delta, 0.05) * 0.5; head.current.rotation.y = Math.sin(phase.current) * 0.6; } });
  return <group>
    <Casing size={[0.13, 0.18, 0.03]} position={[0, 0.1, -0.135]} color="#dfe4e1" radius={0.01} />
    <Tube points={[[0, 0.1, -0.12], [0, 0.14, -0.06], [0, 0.26, -0.05]]} radius={0.014} color="#c4ccc8" />
    <group ref={head} position={[0, 0.28, -0.03]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.03]} castShadow><cylinderGeometry args={[0.05, 0.06, 0.1, 28]} /><meshStandardMaterial color="#2a3530" roughness={0.45} /></mesh>
      <group ref={rotor} position={[0, 0, 0.055]}>{range(5).map((i) => <mesh key={i} rotation={[0.35, 0, i * Math.PI * 2 / 5]} castShadow><boxGeometry args={[0.075, 0.33, 0.004]} /><meshStandardMaterial color="#8fb7c4" roughness={0.35} transparent opacity={0.75} /></mesh>)}</group>
      {range(7).map((i) => <Ring key={i} radius={0.05 + i * 0.025} tube={0.0015} position={[0, 0, 0.09 - i * i * 0.0006]} color="#cdd5d1" segments={48} />)}
      <Batch color="#cdd5d1" metalness={0.7} items={range(12).map((i): Instance => ({ position: [0, 0, 0.082], rotation: [0, 0, i * Math.PI / 12], scale: [0.4, 0.002, 0.002] }))} />
    </group>
  </group>;
}

export function CeilingFan({ speed }: { speed: number }) {
  const rotor = useSpin(speed, "y");
  return <group>
    <mesh position={[0, 0.27, 0]}><cylinderGeometry args={[0.055, 0.035, 0.06, 32]} /><meshStandardMaterial color="#dfe4e1" roughness={0.4} /></mesh>
    <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.009, 0.009, 0.16, 14]} /><meshStandardMaterial color="#b6bfba" metalness={0.8} roughness={0.3} /></mesh>
    <mesh position={[0, 0.065, 0]} castShadow><cylinderGeometry args={[0.075, 0.06, 0.07, 36]} /><meshStandardMaterial color="#26302b" roughness={0.4} /></mesh>
    <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[0.349, 0.349, 0.0005, 48]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>
    <group ref={rotor} position={[0, 0.05, 0]}>{range(4).map((i) => <group key={i} rotation={[0, i * Math.PI / 2, 0]}><mesh position={[0.2, 0, 0]} rotation={[0.24, 0, 0]} castShadow><boxGeometry args={[0.29, 0.006, 0.085]} /><meshStandardMaterial color="#d9dfdb" roughness={0.45} /></mesh></group>)}</group>
  </group>;
}

export function Heater() {
  return <group>
    <Casing size={[0.3, 0.36, 0.18]} position={[0, 0.22, 0]} color="#e2e6e3" radius={0.03} />
    <Casing size={[0.24, 0.23, 0.02]} position={[0, 0.2, 0.086]} color="#171d1a" radius={0.008} />
    <Batch color="#5a1c10" emissive="#ff5a1f" intensity={1.6} items={range(5).map((i): Instance => ({ position: [0, 0.12 + i * 0.04, 0.0965], scale: [0.2, 0.007, 0.004] }))} />
    <Batch color="#a9b3ae" metalness={0.8} items={range(17).map((i): Instance => ({ position: [-0.112 + i * 0.014, 0.2, 0.1], scale: [0.0022, 0.22, 0.003] }))} />
    <mesh position={[0.08, 0.36, 0.091]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.018, 0.018, 0.018, 24]} /><meshStandardMaterial color="#2a3530" roughness={0.4} /></mesh>
    <Batch color="#1a211e" items={[-0.12, 0.12].map((x): Instance => ({ position: [x, 0.02, 0], scale: [0.03, 0.04, 0.2] }))} />
  </group>;
}

export function AirConditioner() {
  return <group>
    <Casing size={[0.8, 0.26, 0.19]} position={[0, 0.15, 0]} color="#f1f4f2" radius={0.035} />
    <Casing size={[0.7, 0.045, 0.05]} position={[0, 0.035, 0.066]} color="#252e2a" radius={0.012} />
    <Batch color="#dfe5e2" items={range(3).map((i): Instance => ({ position: [0, 0.027 + i * 0.012, 0.094], scale: [0.68, 0.0025, 0.022], rotation: [0.5, 0, 0] }))} />
    <Batch color="#c5cec9" items={range(9).map((i): Instance => ({ position: [0, 0.2815, -0.06 + i * 0.015], scale: [0.7, 0.002, 0.006] }))} />
    <mesh position={[0.3, 0.12, 0.0965]}><planeGeometry args={[0.055, 0.022]} /><meshStandardMaterial color="#04120e" emissive="#59e2ff" emissiveIntensity={1.1} /></mesh>
  </group>;
}

export function Dehumidifier() {
  return <group>
    <Casing size={[0.34, 0.52, 0.23]} position={[0, 0.29, 0]} color="#e8ece9" radius={0.03} />
    <Batch color="#8a958f" items={range(14).map((i): Instance => ({ position: [0, 0.27 + i * 0.016, 0.116], scale: [0.26, 0.007, 0.003] }))} />
    <mesh position={[0, 0.13, 0.112]}><boxGeometry args={[0.25, 0.15, 0.014]} /><meshPhysicalMaterial color="#6fb9d8" transparent opacity={0.55} roughness={0.08} clearcoat={1} /></mesh>
    <Casing size={[0.2, 0.012, 0.09]} position={[0, 0.553, 0]} color="#1d2622" radius={0.004} />
    <mesh position={[0, 0.5605, 0.012]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.07, 0.026]} /><meshStandardMaterial color="#04120e" emissive="#8fff9f" emissiveIntensity={1} /></mesh>
  </group>;
}

export function Co2Injector() {
  return <group>
    <mesh position={[0, 0.36, 0]} castShadow receiveShadow><cylinderGeometry args={[0.1, 0.1, 0.62, 48]} /><meshStandardMaterial color="#4d5d57" metalness={0.45} roughness={0.38} /></mesh>
    <mesh position={[0, 0.67, 0]} castShadow><sphereGeometry args={[0.1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#b9c4bf" metalness={0.45} roughness={0.38} /></mesh>
    <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.12, 0.12, 0.05, 48]} /><meshStandardMaterial color="#161d19" roughness={0.7} /></mesh>
    <mesh position={[0, 0.79, 0]}><cylinderGeometry args={[0.018, 0.022, 0.07, 20]} /><meshStandardMaterial color="#c59b45" metalness={0.9} roughness={0.28} /></mesh>
    <Casing size={[0.09, 0.07, 0.06]} position={[0.04, 0.85, 0.02]} color="#26302b" radius={0.01} />
    {[-0.035, 0.025].map((x) => <group key={x} position={[x - 0.03, 0.9, 0.03]}><mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.024, 0.024, 0.018, 30]} /><meshStandardMaterial color="#c9b26a" metalness={0.8} roughness={0.3} /></mesh><mesh position={[0, 0, 0.0095]}><circleGeometry args={[0.02, 28]} /><meshStandardMaterial color="#f5f6f2" roughness={0.5} /></mesh></group>)}
    <StatusLight position={[0.07, 0.87, 0.051]} />
  </group>;
}

export function MistingLine({ nozzles, rate }: { nozzles: number; rate: number }) {
  const count = Math.max(1, Math.min(20, Math.round(nozzles)));
  return <group>
    <mesh position={[0, 0.06, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.011, 0.011, 1, 20]} /><meshStandardMaterial color="#222c27" roughness={0.5} /></mesh>
    {range(count).map((i) => { const x = -0.5 + (i + 0.5) / count; return <group key={i} position={[x, 0, 0]}>
      <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.009, 0.005, 0.045, 14]} /><meshStandardMaterial color="#d8b35a" metalness={0.9} roughness={0.25} /></mesh>
      {rate > 0 && i % Math.ceil(count / 5) === 0 && <group rotation={[Math.PI, 0, 0]}><Mist position={[0, 0, 0]} height={0.3} density={Math.min(1, 0.3 + rate / 2000)} /></group>}
    </group>; })}
  </group>;
}

const pipe = (points: Vec3[], radius = 0.014) => <Tube points={points} radius={radius} color="#dfe4e0" />;

export function WaterPump() {
  return <group>
    <Batch color="#1a211e" items={[-0.05, 0.04].map((x): Instance => ({ position: [x, 0.008, 0], scale: [0.03, 0.016, 0.13] }))} />
    <mesh position={[-0.02, 0.07, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.05, 0.05, 0.11, 40]} /><meshStandardMaterial color="#2467a5" roughness={0.42} /></mesh>
    <Batch color="#1d5488" items={range(12).map((i): Instance => { const a = i * Math.PI / 6; return { position: [-0.025, 0.07 + Math.sin(a) * 0.052, Math.cos(a) * 0.052], scale: [0.08, 0.004, 0.008], rotation: [-a, 0, 0] }; })} />
    <mesh position={[0.055, 0.07, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.06, 0.06, 0.045, 40]} /><meshStandardMaterial color="#1c2521" roughness={0.5} /></mesh>
    {pipe([[0.05, 0.12, 0], [0.05, 0.16, 0]], 0.012)}
    {pipe([[-0.1, 0.07, 0], [-0.075, 0.07, 0]], 0.012)}
    <StatusLight position={[-0.02, 0.122, 0]} />
  </group>;
}

export function UvSterilizer() {
  return <group>
    <mesh position={[0, 0.085, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.042, 0.042, 0.5, 40]} /><meshStandardMaterial color="#cfd6d2" metalness={0.92} roughness={0.2} /></mesh>
    {[-0.265, 0.265].map((x) => <mesh key={x} position={[x, 0.085, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.05, 0.035, 40]} /><meshStandardMaterial color="#1b2420" roughness={0.5} /></mesh>)}
    {[-0.12, 0.12].map((x) => <mesh key={x} position={[x, 0.085, 0.0425]}><circleGeometry args={[0.014, 28]} /><meshStandardMaterial color="#120a2c" emissive="#8b6bff" emissiveIntensity={2.4} /></mesh>)}
    {pipe([[-0.24, 0.045, 0], [-0.24, 0, 0]])}{pipe([[0.24, 0.045, 0], [0.24, 0, 0]])}
  </group>;
}

export function ValveManifold({ zones }: { zones: number }) {
  const count = Math.max(1, Math.min(8, Math.round(zones)));
  return <group>
    <mesh position={[0, 0.06, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.018, 0.018, 0.5, 24]} /><meshStandardMaterial color="#e3e7e4" roughness={0.5} /></mesh>
    {range(count).map((i) => { const x = -0.22 + (i + 0.5) * 0.44 / count; return <group key={i} position={[x, 0, 0]}>
      <Casing size={[Math.min(0.044, 0.34 / count), 0.05, 0.05]} position={[0, 0.1, 0]} color="#1f2925" radius={0.006} />
      <mesh position={[0, 0.147, 0]} castShadow><cylinderGeometry args={[Math.min(0.018, 0.15 / count), Math.min(0.018, 0.15 / count), 0.05, 24]} /><meshStandardMaterial color="#2f6f9f" roughness={0.45} /></mesh>
      <mesh position={[0, 0.022, 0.03]}><cylinderGeometry args={[0.008, 0.008, 0.045, 16]} /><meshStandardMaterial color="#c59b45" metalness={0.9} roughness={0.28} /></mesh>
      <StatusLight position={[0, 0.174, 0]} />
    </group>; })}
  </group>;
}

export function PowerStrip({ outlets }: { outlets: number }) {
  const count = Math.max(1, Math.min(12, Math.round(outlets))), pitch = 0.36 / count;
  return <group>
    <Casing size={[0.44, 0.05, 0.07]} position={[0, 0.026, 0]} color="#e9ecea" radius={0.012} />
    {range(count).map((i) => <group key={i} position={[-0.15 + (i + 0.5) * pitch, 0.0525, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[Math.min(0.019, pitch * 0.4), 28]} /><meshStandardMaterial color="#28332e" roughness={0.6} /></mesh>
      <Batch color="#0c110f" items={[-0.006, 0.006].map((x): Instance => ({ position: [x, 0.0015, 0], scale: [0.0035, 0.002, 0.0035] }))} />
    </group>)}
    <Casing size={[0.026, 0.014, 0.034]} position={[-0.185, 0.055, 0]} color="#c33a2c" radius={0.004} />
    <StatusLight position={[-0.185, 0.055, 0.026]} radius={0.004} />
  </group>;
}
