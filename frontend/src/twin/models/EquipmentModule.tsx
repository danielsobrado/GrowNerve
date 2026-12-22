import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { Group } from "three";
import { useDisposable } from "../rendering/useDisposable";
import { createDiodeMaterial } from "../shaders/effects";
import { mediumMaterial } from "../shaders/surfaces";
import { SPECTRUM_COLORS } from "../spectrum";
import { Mist } from "./Mist";
import { cloneModule, useModules, type ModuleAsset } from "./modules";

const ROTOR_POSITION: [number, number, number] = [0, 0.32, 0.015];
const MIST_OUTLET: [number, number, number] = [0.035, 0.36, 0];
const FULL_SPEED = 26;

function assetFor(kind: string): ModuleAsset {
  if (kind.startsWith("sensor_")) return "layout-sensors";
  return kind.startsWith("pot_") || kind.startsWith("led_") ? "grow-options" : "climate-systems";
}

interface ModuleProps { kind: string; detailed: boolean }

function PlainModule({ kind, detailed }: ModuleProps) {
  const modules = useModules(assetFor(kind));
  const body = useMemo(() => cloneModule(modules, kind, detailed), [modules, kind, detailed]);
  return <primitive object={body} />;
}

/** `fill` and `medium` drive the substrate surface; the disc narrows with the pot's taper. */
export function PotModule({ kind, detailed, fill, medium }: ModuleProps & { fill: number; medium: string }) {
  const modules = useModules("grow-options");
  const pot = useMemo(() => cloneModule(modules, kind, detailed), [modules, kind, detailed]);
  const soil = useMemo(() => cloneModule(modules, "soil", detailed, () => detailed || medium !== "soil" ? mediumMaterial(medium) : undefined), [modules, detailed, medium]);
  const level = fill / 100, radius = (0.1 + 0.034 * level) / 0.13;
  return <group dispose={null}>
    <primitive object={pot} />
    <group position={[0, 0.032 + 0.24 * level, 0]} scale={[radius, 1, radius]} visible={fill > 0}><primitive object={soil} /></group>
  </group>;
}

export function LedModule({ kind, detailed, output, spectrum }: ModuleProps & { output: number; spectrum: string }) {
  const modules = useModules("grow-options");
  const white = useMemo(() => createDiodeMaterial("#fff1d6"), []);
  const red = useMemo(() => createDiodeMaterial("#ff3b30"), []);
  useDisposable(white.material, red.material);
  const body = useMemo(() => cloneModule(modules, kind, detailed, (name) => name.startsWith("LED red") ? red.material : name.startsWith("LED ") ? white.material : undefined), [modules, kind, detailed, white, red]);
  useEffect(() => {
    white.level.value = red.level.value = output / 100;
    white.emission.value.set(SPECTRUM_COLORS[spectrum] ?? SPECTRUM_COLORS.full);
  }, [white, red, output, spectrum]);
  return <group dispose={null}><primitive object={body} /></group>;
}

export function FanModule({ kind, detailed, speed }: ModuleProps & { speed: number }) {
  const modules = useModules("climate-systems");
  const rotor = useRef<Group>(null);
  const body = useMemo(() => cloneModule(modules, kind, detailed), [modules, kind, detailed]);
  const blades = useMemo(() => cloneModule(modules, kind.replace("fan_", "rotor_"), detailed), [modules, kind, detailed]);
  useFrame((_, delta) => { if (rotor.current) rotor.current.rotation.z += Math.min(delta, 0.05) * speed / 100 * FULL_SPEED; });
  return <group dispose={null}><primitive object={body} /><group ref={rotor} position={ROTOR_POSITION}><primitive object={blades} /></group></group>;
}

/** One authored equipment module with every specification that has a visible effect applied to it. */
export function EquipmentModule({ kind, props, detailed }: ModuleProps & { props: Record<string, string | number> }) {
  if (kind.startsWith("pot_")) return <PotModule kind={kind} detailed={detailed} fill={Number(props.fill)} medium={String(props.medium)} />;
  if (kind.startsWith("led_")) return <LedModule kind={kind} detailed={detailed} output={Number(props.output)} spectrum={String(props.spectrum)} />;
  if (kind.startsWith("fan_")) return <FanModule kind={kind} detailed={detailed} speed={Number(props.speed)} />;
  return <>
    <PlainModule kind={kind} detailed={detailed} />
    {kind === "humidifier_ultrasonic" && Number(props.rate) > 0 && <Mist position={MIST_OUTLET} height={0.4} density={Math.min(1, 0.35 + Number(props.rate) / 1000)} />}
  </>;
}
