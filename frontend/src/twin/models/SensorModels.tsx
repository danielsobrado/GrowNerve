import { useMemo } from "react";
import { useDisposable } from "../rendering/useDisposable";
import { createStatusMaterial } from "../shaders/effects";
import { Batch, Casing, Ring, Tube, type Instance, type Vec3 } from "./Parts";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Slow heartbeat LED shared by powered sensors. */
export function StatusLight({ position, radius = 0.003 }: { position: Vec3; radius?: number }) {
  const material = useMemo(createStatusMaterial, []);
  useDisposable(material);
  return <mesh position={position} material={material}><sphereGeometry args={[radius, 12, 10]} /></mesh>;
}

export function Co2Sensor() {
  return <group>
    <Casing size={[0.1, 0.13, 0.034]} position={[0, 0.065, 0]} color="#eef1ee" radius={0.012} />
    <Casing size={[0.074, 0.036, 0.006]} position={[0, 0.095, 0.0175]} color="#0b1411" radius={0.002} />
    <mesh position={[0, 0.095, 0.0212]}><planeGeometry args={[0.05, 0.016]} /><meshStandardMaterial color="#04130c" emissive="#b8f36a" emissiveIntensity={0.9} /></mesh>
    <Batch color="#39443f" items={range(7).map((i): Instance => ({ position: [0, 0.022 + i * 0.0075, 0.0175], scale: [0.062, 0.0028, 0.002] }))} />
    <StatusLight position={[0.036, 0.118, 0.0175]} />
  </group>;
}

export function SoilProbe() {
  return <group>
    <Casing size={[0.034, 0.06, 0.02]} position={[0, 0.205, 0]} color="#29352f" radius={0.007} />
    <Casing size={[0.026, 0.014, 0.022]} position={[0, 0.172, 0]} color="#d8b13a" radius={0.004} />
    <Batch color="#d9dfdb" metalness={0.95} roughness={0.2} shadows items={[-0.009, 0, 0.009].map((x): Instance => ({ position: [x, 0.083, 0], scale: [0.0036, 0.165, 0.0036] }))} />
    <Tube points={[[0, 0.232, 0], [0.004, 0.25, 0.002], [0.016, 0.24, 0.008], [0.019, 0.2, 0.012]]} radius={0.0025} color="#151b18" segments={16} />
    <StatusLight position={[0, 0.215, 0.011]} radius={0.0025} />
  </group>;
}

/** Infrared thermometer looking down along its beam. */
export function LeafSensor() {
  return <group>
    <Casing size={[0.05, 0.02, 0.1]} position={[0, 0.06, 0]} color="#dfe4e1" radius={0.008} />
    <mesh position={[0, 0.032, 0.02]} castShadow><cylinderGeometry args={[0.019, 0.022, 0.044, 32]} /><meshStandardMaterial color="#1a211d" metalness={0.5} roughness={0.35} /></mesh>
    <mesh position={[0, 0.0095, 0.02]} rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.015, 28]} /><meshPhysicalMaterial color="#5a1020" roughness={0.05} metalness={0.3} clearcoat={1} /></mesh>
    <StatusLight position={[0, 0.071, 0.038]} />
  </group>;
}

export function OxygenProbe() {
  return <group>
    <mesh position={[0, 0.12, 0]} castShadow><cylinderGeometry args={[0.012, 0.012, 0.2, 28]} /><meshStandardMaterial color="#cdd5d1" metalness={0.92} roughness={0.22} /></mesh>
    <mesh position={[0, 0.03, 0]} castShadow><cylinderGeometry args={[0.0135, 0.0135, 0.04, 28]} /><meshStandardMaterial color="#1d2521" roughness={0.6} /></mesh>
    <mesh position={[0, 0.0095, 0]} rotation={[Math.PI / 2, 0, 0]}><circleGeometry args={[0.01, 24]} /><meshStandardMaterial color="#111" emissive="#39c6ff" emissiveIntensity={1.3} /></mesh>
    <mesh position={[0, 0.25, 0]} castShadow><cylinderGeometry args={[0.018, 0.015, 0.07, 32]} /><meshStandardMaterial color="#b74bd0" roughness={0.42} /></mesh>
    {[0.226, 0.236].map((y) => <Ring key={y} radius={0.0165} tube={0.0018} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} color="#1d2521" metalness={0} segments={28} />)}
    <mesh position={[0, 0.305, 0]}><cylinderGeometry args={[0.006, 0.011, 0.045, 20]} /><meshStandardMaterial color="#1d2521" roughness={0.7} /></mesh>
  </group>;
}

export function FlowSensor() {
  return <group>
    <mesh position={[0, 0.03, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.013, 0.013, 0.12, 28]} /><meshStandardMaterial color="#232c28" roughness={0.55} /></mesh>
    {[-0.05, 0.05].map((x) => <mesh key={x} position={[x, 0.03, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.018, 0.018, 0.014, 6]} /><meshStandardMaterial color="#c59b45" metalness={0.9} roughness={0.28} /></mesh>)}
    <mesh position={[0, 0.034, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.03, 0.03, 0.036, 40]} /><meshStandardMaterial color="#2b3631" roughness={0.5} /></mesh>
    <mesh position={[0, 0.034, 0.0185]}><circleGeometry args={[0.024, 36]} /><meshPhysicalMaterial color="#9fd2dc" transparent opacity={0.5} roughness={0.05} clearcoat={1} /></mesh>
    <Batch color="#f2f5f3" items={range(6).map((i): Instance => ({ position: [Math.cos(i * Math.PI / 3) * 0.011, 0.034 + Math.sin(i * Math.PI / 3) * 0.011, 0.0165], scale: [0.018, 0.0035, 0.002], rotation: [0, 0, i * Math.PI / 3] }))} />
    <StatusLight position={[0, 0.067, 0]} />
  </group>;
}

export function LeakSensor() {
  return <group>
    <mesh position={[0, 0.017, 0]} castShadow><cylinderGeometry args={[0.038, 0.045, 0.024, 48]} /><meshStandardMaterial color="#eef1ee" roughness={0.42} /></mesh>
    <mesh position={[0, 0.029, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.012, 0.016, 36]} /><meshStandardMaterial color="#0a1b24" emissive="#4fc3ff" emissiveIntensity={1.2} /></mesh>
    <Batch color="#d2b25a" metalness={0.95} roughness={0.2} items={[0, 1, 2].map((i): Instance => ({ position: [Math.cos(i * 2.094) * 0.032, 0.003, Math.sin(i * 2.094) * 0.032], scale: [0.006, 0.006, 0.006] }))} />
  </group>;
}

export function GrowCamera() {
  return <group>
    <Casing size={[0.05, 0.05, 0.01]} position={[0, 0.055, -0.055]} color="#d9dedb" radius={0.004} />
    <Tube points={[[0, 0.055, -0.05], [0, 0.058, -0.03], [0, 0.056, -0.01]]} radius={0.008} color="#8d9893" metalness={0.7} segments={8} />
    <mesh position={[0, 0.055, 0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.042, 0.038, 0.066, 48]} /><meshStandardMaterial color="#f1f3f1" roughness={0.36} /></mesh>
    <mesh position={[0, 0.055, 0.0535]}><circleGeometry args={[0.036, 40]} /><meshPhysicalMaterial color="#070a09" roughness={0.08} clearcoat={1} /></mesh>
    <mesh position={[0, 0.055, 0.0545]}><ringGeometry args={[0.011, 0.015, 36]} /><meshStandardMaterial color="#38423d" metalness={0.9} roughness={0.25} /></mesh>
    <mesh position={[0, 0.055, 0.0548]}><circleGeometry args={[0.01, 30]} /><meshPhysicalMaterial color="#1c2f63" roughness={0.02} metalness={0.4} clearcoat={1} /></mesh>
    <StatusLight position={[0, 0.082, 0.054]} radius={0.0022} />
  </group>;
}

/** Glass electrode with a platinum band. */
export function OrpProbe() {
  return <group>
    <mesh position={[0, 0.12, 0]} castShadow><cylinderGeometry args={[0.011, 0.011, 0.2, 28]} /><meshPhysicalMaterial color="#d7ecea" transparent opacity={0.4} roughness={0.04} clearcoat={1} /></mesh>
    <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.0035, 0.0035, 0.19, 12]} /><meshStandardMaterial color="#c9ced0" metalness={0.9} roughness={0.25} /></mesh>
    <Ring radius={0.0105} tube={0.0026} position={[0, 0.032, 0]} rotation={[Math.PI / 2, 0, 0]} color="#e8edf0" metalness={1} segments={28} />
    <mesh position={[0, 0.25, 0]} castShadow><cylinderGeometry args={[0.018, 0.015, 0.07, 32]} /><meshStandardMaterial color="#e2702d" roughness={0.42} /></mesh>
    <mesh position={[0, 0.305, 0]}><cylinderGeometry args={[0.006, 0.011, 0.045, 20]} /><meshStandardMaterial color="#1d2521" roughness={0.7} /></mesh>
  </group>;
}

export function PressureSensor() {
  return <group>
    <mesh position={[0, 0.012, 0]}><cylinderGeometry args={[0.01, 0.01, 0.024, 18]} /><meshStandardMaterial color="#c59b45" metalness={0.9} roughness={0.28} /></mesh>
    <mesh position={[0, 0.031, 0]} castShadow><cylinderGeometry args={[0.019, 0.019, 0.016, 6]} /><meshStandardMaterial color="#cdd5d1" metalness={0.92} roughness={0.22} /></mesh>
    <mesh position={[0, 0.062, 0]} castShadow><cylinderGeometry args={[0.028, 0.026, 0.046, 40]} /><meshStandardMaterial color="#25302b" roughness={0.45} /></mesh>
    <mesh position={[0, 0.0855, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.023, 36]} /><meshStandardMaterial color="#04130c" emissive="#7fe0ff" emissiveIntensity={0.8} /></mesh>
    <Tube points={[[0.026, 0.065, 0], [0.04, 0.075, 0], [0.03, 0.11, 0]]} radius={0.003} color="#151b18" />
  </group>;
}

export function NpkProbe() {
  return <group>
    <Casing size={[0.05, 0.09, 0.026]} position={[0, 0.195, 0]} color="#f0f2ef" radius={0.007} />
    {["#4f9c4c", "#d98a2b", "#7a5ac4"].map((color, i) => <mesh key={color} position={[-0.013 + i * 0.013, 0.215, 0.0135]}><circleGeometry args={[0.0045, 20]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} /></mesh>)}
    <Batch color="#d9dfdb" metalness={0.95} roughness={0.2} shadows items={[-0.014, 0, 0.014].map((x): Instance => ({ position: [x, 0.077, 0], scale: [0.004, 0.152, 0.004] }))} />
    <Tube points={[[0, 0.24, 0], [0.004, 0.256, 0], [0.02, 0.245, 0.006]]} radius={0.0028} color="#151b18" />
  </group>;
}

export function Anemometer() {
  return <group>
    <mesh position={[0, 0.006, 0]}><cylinderGeometry args={[0.02, 0.02, 0.012, 32]} /><meshStandardMaterial color="#1d2521" roughness={0.6} /></mesh>
    <mesh position={[0, 0.115, 0]} castShadow><cylinderGeometry args={[0.0035, 0.0045, 0.22, 16]} /><meshStandardMaterial color="#cdd5d1" metalness={0.92} roughness={0.2} /></mesh>
    <mesh position={[0, 0.25, 0]}><cylinderGeometry args={[0.011, 0.011, 0.055, 24, 1, true]} /><meshStandardMaterial color="#2b3631" roughness={0.5} side={2} /></mesh>
    <mesh position={[0, 0.25, 0]}><sphereGeometry args={[0.0035, 14, 10]} /><meshStandardMaterial color="#3a0c04" emissive="#ff7a3a" emissiveIntensity={2.4} /></mesh>
    <mesh position={[0, 0.29, 0]}><cylinderGeometry args={[0.013, 0.011, 0.018, 24]} /><meshStandardMaterial color="#1d2521" roughness={0.6} /></mesh>
  </group>;
}

/** Interleaved electrodes shaped like a leaf. */
export function WetnessSensor() {
  return <group rotation={[-0.35, 0, 0]}>
    <mesh position={[0, 0.095, 0]} scale={[0.034, 0.05, 0.0015]} castShadow><sphereGeometry args={[1, 32, 16]} /><meshStandardMaterial color="#e8eee4" roughness={0.5} /></mesh>
    <Batch color="#d6b04c" metalness={0.95} roughness={0.2} items={range(9).map((i): Instance => { const y = -0.036 + i * 0.009; return { position: [(i % 2 ? 1 : -1) * 0.002, 0.095 + y, 0.0018], scale: [0.054 * Math.sqrt(1 - (y / 0.05) ** 2), 0.0028, 0.0008] }; })} />
    <Casing size={[0.026, 0.045, 0.014]} position={[0, 0.0225, 0]} color="#29352f" radius={0.004} />
  </group>;
}

export function Spectrometer() {
  const hues = ["#5a4bff", "#2f8dff", "#22c7a0", "#7bd13b", "#f3cf2f", "#f58a24", "#e23a2c"];
  return <group>
    <Casing size={[0.088, 0.05, 0.088]} position={[0, 0.025, 0]} color="#1e2723" radius={0.012} />
    <mesh position={[0, 0.053, 0]}><cylinderGeometry args={[0.024, 0.027, 0.012, 40]} /><meshStandardMaterial color="#cbd3cf" metalness={0.85} roughness={0.28} /></mesh>
    <mesh position={[0, 0.059, 0]}><sphereGeometry args={[0.0195, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#fbfcfa" roughness={0.35} /></mesh>
    {hues.map((color, i) => <mesh key={color} position={[-0.027 + i * 0.009, 0.022, 0.0445]}><planeGeometry args={[0.007, 0.008 + 0.012 * Math.abs(Math.sin(i * 1.3 + 0.6))]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} /></mesh>)}
  </group>;
}

export function ThermalCamera() {
  return <group>
    <Casing size={[0.05, 0.05, 0.012]} position={[0, 0.045, -0.054]} color="#d9dedb" radius={0.004} />
    <Tube points={[[0, 0.045, -0.05], [0, 0.045, -0.02]]} radius={0.008} color="#8d9893" metalness={0.7} segments={4} />
    <Casing size={[0.086, 0.072, 0.06]} position={[0, 0.045, 0.014]} color="#2b3631" radius={0.012} />
    <mesh position={[0.018, 0.045, 0.046]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.022, 0.024, 0.014, 40]} /><meshStandardMaterial color="#161c19" metalness={0.5} roughness={0.3} /></mesh>
    <mesh position={[0.018, 0.045, 0.0535]}><circleGeometry args={[0.018, 36]} /><meshPhysicalMaterial color="#6a5a8f" metalness={0.7} roughness={0.08} clearcoat={1} /></mesh>
    <mesh position={[-0.024, 0.05, 0.0445]}><circleGeometry args={[0.008, 24]} /><meshPhysicalMaterial color="#10192c" roughness={0.04} clearcoat={1} /></mesh>
    <StatusLight position={[-0.024, 0.066, 0.0445]} />
  </group>;
}

export function StemSensor() {
  return <group>
    <Batch color="#cfd6d2" metalness={0.92} roughness={0.22} shadows items={[{ position: [0, 0.025, -0.018], scale: [0.074, 0.008, 0.006] }, { position: [-0.034, 0.025, 0], scale: [0.006, 0.008, 0.04] }, { position: [0.034, 0.025, 0], scale: [0.006, 0.008, 0.04] }]} />
    <mesh position={[0, 0.025, 0.012]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.004, 0.004, 0.026, 16]} /><meshStandardMaterial color="#e2702d" roughness={0.4} /></mesh>
    <Casing size={[0.026, 0.04, 0.02]} position={[0.027, 0.024, -0.012]} color="#25302b" radius={0.005} />
  </group>;
}

export function WeighingPlatform() {
  return <group>
    <Batch color="#1a211e" items={[-0.15, 0.15].flatMap((x) => [-0.15, 0.15].map((z): Instance => ({ position: [x, 0.006, z], scale: [0.035, 0.012, 0.035] })))} />
    <Casing size={[0.35, 0.022, 0.35]} position={[0, 0.023, 0]} color="#29332e" radius={0.008} />
    <Casing size={[0.36, 0.012, 0.36]} position={[0, 0.044, 0]} color="#d5dcd8" radius={0.005} metalness={0.85} surface="metal" />
    <mesh position={[0, 0.023, 0.1765]}><planeGeometry args={[0.07, 0.014]} /><meshStandardMaterial color="#04130c" emissive="#b8f36a" emissiveIntensity={0.9} /></mesh>
  </group>;
}

/** Slotted gas-sensor box; the cartridge colour tells the gases apart. */
export function GasSensor({ color }: { color: string }) {
  return <group>
    <Casing size={[0.09, 0.12, 0.034]} position={[0, 0.06, 0]} color="#e9ecea" radius={0.01} />
    <mesh position={[0, 0.04, 0.017]} rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.02, 0.022, 0.012, 36]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh>
    <Batch color="#1b2420" items={range(5).map((i): Instance => ({ position: [-0.012 + i * 0.006, 0.04, 0.0235], scale: [0.0022, 0.022, 0.001] }))} />
    <mesh position={[0, 0.092, 0.0175]}><planeGeometry args={[0.05, 0.02]} /><meshStandardMaterial color="#04130c" emissive="#ffe27a" emissiveIntensity={0.8} /></mesh>
    <StatusLight position={[0.034, 0.108, 0.0175]} />
  </group>;
}

export function SmokeDetector() {
  return <group>
    <mesh position={[0, 0.033, 0]} castShadow><cylinderGeometry args={[0.06, 0.06, 0.018, 48]} /><meshStandardMaterial color="#f3f5f3" roughness={0.45} /></mesh>
    <mesh position={[0, 0.014, 0]} castShadow><cylinderGeometry args={[0.052, 0.036, 0.026, 48]} /><meshStandardMaterial color="#e9ecea" roughness={0.45} /></mesh>
    <Batch color="#2a342f" items={range(18).map((i): Instance => { const a = i * Math.PI / 9; return { position: [Math.cos(a) * 0.046, 0.016, Math.sin(a) * 0.046], scale: [0.004, 0.012, 0.007], rotation: [0, -a, 0] }; })} />
    <StatusLight position={[0.018, 0.001, 0]} />
  </group>;
}

export function EnergyMeter() {
  return <group>
    <Casing size={[0.09, 0.12, 0.055]} position={[0, 0.06, 0]} color="#dfe4e1" radius={0.008} />
    <mesh position={[0, 0.084, 0.0282]}><planeGeometry args={[0.066, 0.03]} /><meshStandardMaterial color="#0a1a10" emissive="#9be07f" emissiveIntensity={0.8} /></mesh>
    <Batch color="#26302b" items={range(3).map((i): Instance => ({ position: [-0.02 + i * 0.02, 0.05, 0.029], scale: [0.011, 0.011, 0.004] }))} />
    <Batch color="#1a211e" items={range(4).map((i): Instance => ({ position: [-0.03 + i * 0.02, 0.012, 0.0285], scale: [0.013, 0.015, 0.003] }))} />
    <StatusLight position={[0, 0.03, 0.028]} />
  </group>;
}

export function WeatherStation() {
  return <group>
    <mesh position={[0, 0.66, 0]} castShadow><cylinderGeometry args={[0.014, 0.016, 1.3, 20]} /><meshStandardMaterial color="#cdd5d1" metalness={0.85} roughness={0.3} /></mesh>
    {range(3).map((i) => { const a = i * Math.PI * 2 / 3; return <Tube key={i} points={[[0, 0.3, 0], [Math.cos(a) * 0.16, 0.01, Math.sin(a) * 0.16]]} radius={0.007} color="#aab4af" metalness={0.8} segments={4} />; })}
    {range(6).map((i) => <mesh key={i} position={[0, 0.98 + i * 0.022, 0]} castShadow><cylinderGeometry args={[0.045, 0.06, 0.012, 36]} /><meshStandardMaterial color="#f3f5f3" roughness={0.5} /></mesh>)}
    <Batch color="#9da8a2" metalness={0.8} items={[{ position: [0, 1.3, 0], scale: [0.34, 0.012, 0.012] }]} />
    <group position={[-0.15, 1.36, 0]}>{range(3).map((i) => { const a = i * Math.PI * 2 / 3; return <group key={i} rotation={[0, a, 0]}><mesh position={[0.026, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.002, 0.002, 0.052, 8]} /><meshStandardMaterial color="#1d2521" /></mesh><mesh position={[0.055, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><sphereGeometry args={[0.017, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#1d2521" roughness={0.5} side={2} /></mesh></group>; })}<mesh position={[0, 0, 0]}><cylinderGeometry args={[0.006, 0.008, 0.11, 14]} /><meshStandardMaterial color="#1d2521" /></mesh></group>
    <group position={[0.15, 1.38, 0]}><mesh position={[0, 0, 0]}><cylinderGeometry args={[0.005, 0.006, 0.14, 14]} /><meshStandardMaterial color="#1d2521" /></mesh><mesh position={[0.018, 0.075, 0]} castShadow><boxGeometry args={[0.1, 0.004, 0.006]} /><meshStandardMaterial color="#1d2521" /></mesh><mesh position={[0.058, 0.08, 0]}><boxGeometry args={[0.035, 0.05, 0.003]} /><meshStandardMaterial color="#d8433b" roughness={0.5} /></mesh></group>
    <mesh position={[0, 1.39, 0]} castShadow><cylinderGeometry args={[0.055, 0.04, 0.12, 40, 1, true]} /><meshStandardMaterial color="#2f3b35" roughness={0.5} side={2} /></mesh>
    <group position={[0, 0.82, 0.05]} rotation={[-0.7, 0, 0]}><mesh><boxGeometry args={[0.15, 0.1, 0.006]} /><meshPhysicalMaterial color="#14243f" roughness={0.12} metalness={0.3} clearcoat={1} /></mesh></group>
    <mesh position={[0, 1.595, 0]}><sphereGeometry args={[0.004, 8, 6]} /><meshStandardMaterial color="#1d2521" /></mesh>
  </group>;
}
