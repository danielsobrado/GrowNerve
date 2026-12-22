import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, Object3D, type InstancedMesh } from "three";
import { useDisposable } from "../rendering/useDisposable";
import { createLeafMaterial } from "../shaders/effects";
import type { TwinPerformanceProfile } from "../performance";
import { Batch } from "./Parts";
import { createPlantShape, type Fruit, type PlantSpecies } from "./plantGeometry";

const UNRIPE = new Color("#8fae4c"), RIPE = new Color("#c9170f");

function Fruits({ fruits, elongation }: { fruits: Fruit[]; elongation: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const object = new Object3D(), color = new Color();
    fruits.forEach((fruit, index) => {
      object.position.set(...fruit.position);
      object.scale.set(fruit.size, fruit.size * elongation, fruit.size);
      object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix);
      mesh.setColorAt(index, color.copy(UNRIPE).lerp(RIPE, fruit.ripeness));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [fruits, elongation]);
  return <instancedMesh key={fruits.length} ref={ref} args={[undefined, undefined, fruits.length]} castShadow receiveShadow>
    <sphereGeometry args={[1, 20, 14]} /><meshPhysicalMaterial roughness={0.28} clearcoat={0.6} clearcoatRoughness={0.2} />
  </instancedMesh>;
}

export function PlantModel({ species, stage, quality }: { species: PlantSpecies; stage: string; quality: TwinPerformanceProfile }) {
  const shape = useMemo(() => createPlantShape(species, stage, quality.geometryScale), [species, stage, quality.geometryScale]);
  const leaf = useMemo(createLeafMaterial, []);
  useDisposable(shape.foliage, leaf);
  const flowers = useMemo(() => shape.flowers.map((position) => ({ position, scale: species === "tomato" ? [0.012, 0.006, 0.012] as [number, number, number] : [0.045, 0.012, 0.045] as [number, number, number] })), [shape, species]);
  return <group>
    <mesh geometry={shape.foliage} material={leaf} castShadow={quality.shadows} receiveShadow />
    {shape.fruits.length > 0 && <Fruits fruits={shape.fruits} elongation={species === "strawberry" ? 1.35 : 0.95} />}
    {flowers.length > 0 && <Batch items={flowers} color={species === "tomato" ? "#f4cf3a" : "#fbfaf2"} sphere />}
    {species === "tomato" && <mesh position={[0.02, 0.52, 0]} castShadow><cylinderGeometry args={[0.006, 0.006, 1.04, 8]} /><meshStandardMaterial color="#a8834f" roughness={0.85} /></mesh>}
  </group>;
}
