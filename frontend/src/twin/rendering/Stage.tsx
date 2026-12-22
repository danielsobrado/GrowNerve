import { useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import type { Node } from "three/webgpu";
import type { TwinPerformanceProfile } from "../performance";
import { backdropNode, createFloorMaterial, createGroundMaterial } from "../shaders/backdrop";
import { GRAPHICS } from "./graphicsConfig";
import { StudioEnvironment } from "./StudioEnvironment";
import { useDisposable } from "./useDisposable";

/** One triangle around the unit disc, so no blended seams cross the faded floor. */
const floorTriangle = new BufferGeometry()
  .setAttribute("position", new Float32BufferAttribute([0, 2, 0, -Math.sqrt(3), -1, 0, Math.sqrt(3), -1, 0], 3))
  .setAttribute("normal", new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));

function Backdrop({ horizon, zenith }: { horizon?: string; zenith?: string }) {
  const scene = useThree((state) => state.scene) as unknown as { backgroundNode: Node | null };
  useEffect(() => {
    scene.backgroundNode = backdropNode(horizon, zenith);
    return () => { scene.backgroundNode = null; };
  }, [scene, horizon, zenith]);
  return null;
}

interface StageProps {
  quality: TwinPerformanceProfile; span?: number; floorY?: number; plot?: { width: number; depth: number };
  /** Brightness of the studio lights, turned down when grow lights should dominate. */
  level?: number;
  /** Daylight for outdoor plots. */
  sun?: { direction: [number, number, number]; intensity: number; color: string; sky: number };
}

/** Shared backdrop, ground and lighting. `span` is the size in metres that shadows must cover. */
export function Stage({ quality, span = 4, floorY = 0, plot, level = 1, sun }: StageProps) {
  const { backdrop, lighting, outdoor } = GRAPHICS;
  const key = sun ?? (plot ? outdoor.key : lighting.key), hemisphere = plot ? outdoor.hemisphere : lighting.hemisphere;
  const reach = Math.max(1, span / 4);
  const width = plot?.width, depth = plot?.depth;
  const ground = useMemo(() => {
    const fade = { start: backdrop.fadeStart * reach, end: backdrop.fadeEnd * reach };
    return width && depth ? createGroundMaterial({ width, depth }, fade) : createFloorMaterial(fade);
  }, [backdrop, reach, width, depth]);
  useDisposable(ground);
  const extent = span * 0.9, ambient = sun ? sun.sky : level;
  const keyPosition = sun ? sun.direction.map((value) => value * span * 2) as [number, number, number] : [span * 0.9, span * 1.6, span * 0.8] as const;
  return <>
    <Backdrop horizon={plot ? "#5f7f8f" : undefined} zenith={plot ? "#101c28" : undefined} />
    <Suspense fallback={null}><StudioEnvironment intensity={lighting.environment * ambient} /></Suspense>
    <hemisphereLight args={[hemisphere.sky, hemisphere.ground]} intensity={hemisphere.intensity * ambient} />
    <directionalLight
      key={`${quality.shadowMapSize}/${extent}`}
      position={keyPosition} intensity={key.intensity * (sun ? 1 : level)} color={key.color}
      castShadow={quality.shadows} shadow-mapSize-width={quality.shadowMapSize} shadow-mapSize-height={quality.shadowMapSize}
      shadow-normalBias={0.02} shadow-bias={-0.0002} shadow-radius={lighting.shadowSoftness}
      shadow-camera-left={-extent} shadow-camera-right={extent} shadow-camera-top={extent} shadow-camera-bottom={-extent} shadow-camera-near={0.1} shadow-camera-far={span * 5}
    />
    <directionalLight position={[-span, span * 0.8, span * 0.5]} intensity={lighting.fill.intensity * ambient} color={lighting.fill.color} />
    <directionalLight position={[-span * 0.4, span * 0.7, -span]} intensity={lighting.rim.intensity * ambient} color={lighting.rim.color} />
    <mesh dispose={null} rotation={[-Math.PI / 2, 0, 0]} position={[0, floorY, 0]} receiveShadow material={ground} geometry={floorTriangle} scale={backdrop.fadeEnd * reach} />
  </>;
}
