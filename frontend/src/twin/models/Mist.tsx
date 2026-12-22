import { Billboard } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { useDisposable } from "../rendering/useDisposable";
import { createMistMaterial } from "../shaders/effects";

/** Rolling vapour above a humidifier outlet. */
export function Mist({ position, height, density }: { position: [number, number, number]; height: number; density: number }) {
  const mist = useMemo(createMistMaterial, []);
  useDisposable(mist.material);
  useEffect(() => { mist.density.value = density; }, [mist, density]);
  return <Billboard position={position} lockX lockZ userData={{ effect: true }}>
    <mesh position={[0, height / 2, 0]} material={mist.material} raycast={() => null} userData={{ effect: true }}><planeGeometry args={[height * 0.7, height]} /></mesh>
  </Billboard>;
}
