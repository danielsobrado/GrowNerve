import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute, Object3D } from "three";
import { isLamp } from "../componentCatalog";
import type { TwinPerformanceProfile } from "../performance";
import { createLightShaftMaterial } from "../shaders/effects";
import { SPECTRUM_COLORS } from "../spectrum";
import { fixtureFlux, onAxisIntensity } from "./lightExposure";
import { footprint, type LayoutItem } from "../tentLayout";
import { GRAPHICS } from "./graphicsConfig";
import { useDisposable } from "./useDisposable";

const FIXTURE = GRAPHICS.fixture;
const noRaycast = () => null;
/** Half-cone in radians that a rated beam angle spreads into once its soft edge is included. */
const CONE_PER_BEAM = 0.75 * Math.PI / 180, MAX_CONE = 80 * Math.PI / 180;

/** Open frustum: the fixture outline at y = 0 spreading to a larger outline at y = -1. */
function shaftGeometry(width: number, depth: number, spread: number): BufferGeometry {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const positions: number[] = [], indices: number[] = [];
  corners.forEach(([x, z], side) => {
    const [nx, nz] = corners[(side + 1) % 4], base = side * 4;
    for (const [cx, cz, y] of [[x, z, 0], [nx, nz, 0], [x, z, -1], [nx, nz, -1]]) {
      const grow = y ? spread : 1;
      positions.push(cx * width / 2 * grow, y, cz * depth / 2 * grow);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function FixtureLight({ item, castShadow, shaft, shadowMapSize, exposure }: { item: LayoutItem; exposure: number; castShadow: boolean; shaft: boolean; shadowMapSize: number }) {
  const [width, , depth] = footprint(item);
  const flux = fixtureFlux(item), beamAngle = Number(item.props.beam);
  const tint = SPECTRUM_COLORS[String(item.props.spectrum)] ?? "#ffffff";
  const target = useMemo(() => new Object3D(), []);
  const geometry = useMemo(() => shaftGeometry(width * 0.94, depth * 0.94, FIXTURE.shaftSpread), [width, depth]);
  const beam = useMemo(() => createLightShaftMaterial("#ffffff"), []);
  useDisposable(geometry, beam.material);
  useEffect(() => { beam.emission.value.set(tint); beam.level.value = Number(item.props.output) / 100; }, [beam, tint, item.props.output]);
  if (flux <= 0) return null;
  const height = Math.max(0.05, item.position[1]);
  return <group position={[item.position[0], height, item.position[2]]}>
    <primitive object={target} position={[0, -1, 0]} />
    <spotLight target={target} position={[0, 0.02, 0]} color={tint} intensity={onAxisIntensity(flux, beamAngle) * exposure} angle={Math.min(MAX_CONE, beamAngle * CONE_PER_BEAM)} penumbra={1} distance={0} decay={2}
      castShadow={castShadow} shadow-mapSize-width={shadowMapSize} shadow-mapSize-height={shadowMapSize} shadow-camera-near={0.06} shadow-normalBias={0.02} />
    {shaft && <mesh dispose={null} geometry={geometry} material={beam.material} scale={[1, height, 1]} raycast={noRaycast} />}
  </group>;
}

/** Real light is limited to the first few fixtures because each one costs a full shading pass. */
export function FixtureLights({ items, quality, beams, exposure }: { items: LayoutItem[]; quality: TwinPerformanceProfile; beams: boolean; exposure: number }) {
  return <>{items.filter((item) => isLamp(item.kind)).slice(0, FIXTURE.maxLights).map((item, index) =>
    <FixtureLight key={item.id} item={item} exposure={exposure} castShadow={quality.shadows && index < FIXTURE.shadowLights} shaft={beams && quality.name !== "low-power"} shadowMapSize={quality.shadowMapSize} />)}</>;
}
