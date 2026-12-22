import { useMemo } from "react";
import { useDisposable } from "../rendering/useDisposable";
import { createStatusMaterial } from "../shaders/effects";
import { Batch, Casing, Ring, Tube, type Instance, type Vec3 } from "./Parts";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Slow heartbeat LED shared by powered sensors. */
function StatusLight({ position, radius = 0.003 }: { position: Vec3; radius?: number }) {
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
