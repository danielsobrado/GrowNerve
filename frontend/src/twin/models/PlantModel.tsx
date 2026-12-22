import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, Object3D, type InstancedMesh } from "three";
import { cropFor, type FruitLook, type PlantLook } from "../cropCatalog";
import type { TwinPerformanceProfile } from "../performance";
import { useDisposable } from "../rendering/useDisposable";
import { createLeafMaterial } from "../shaders/effects";
import { createFruitMaterial } from "../shaders/fruit";
import { createFlowerGeometry, createFruitGeometry } from "./fruitGeometry";
import { Batch, type Instance } from "./Parts";
import { createPlantShape, type Fruit, type PlantShape } from "./plantGeometry";

function Fruits({ fruits, look }: { fruits: Fruit[]; look: FruitLook }) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => createFruitGeometry(look.shape), [look.shape]);
  const material = useMemo(() => createFruitMaterial(look.skin, look.gloss), [look.skin, look.gloss]);
  useDisposable(geometry, material);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const object = new Object3D(), unripe = new Color(look.unripe), ripe = new Color(look.ripe), color = new Color();
    fruits.forEach((fruit, index) => {
      object.position.set(...fruit.position);
      object.rotation.set(...fruit.rotation);
      object.scale.set(fruit.radius, fruit.length, fruit.radius);
      object.updateMatrix();
      mesh.setMatrixAt(index, object.matrix);
      mesh.setColorAt(index, color.copy(unripe).lerp(ripe, fruit.ripeness));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [fruits, look]);
  return <instancedMesh key={fruits.length} ref={ref} args={[geometry, material, fruits.length]} dispose={null} castShadow receiveShadow />;
}

function Flowers({ positions, look }: { positions: PlantShape["flowers"]; look: NonNullable<PlantLook["flower"]> }) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => createFlowerGeometry(look.petal, look.center), [look.petal, look.center]);
  useDisposable(geometry);
  useLayoutEffect(() => {
    const object = new Object3D();
    positions.forEach((position, index) => {
      object.position.set(...position);
      object.rotation.set(0.7 * Math.sin(index * 2.1), index * 2.4, 0.7 * Math.cos(index * 2.1));
      object.scale.setScalar(look.size);
      object.updateMatrix();
      ref.current?.setMatrixAt(index, object.matrix);
    });
    if (ref.current) { ref.current.instanceMatrix.needsUpdate = true; ref.current.computeBoundingSphere(); }
  }, [positions, look]);
  return <instancedMesh key={positions.length} ref={ref} args={[geometry, undefined, positions.length]} dispose={null} castShadow><meshStandardMaterial vertexColors roughness={0.6} side={2} /></instancedMesh>;
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index);
const CANE = "#a8834f";

/** Canes that hold climbing crops; the wires follow the plant's own height. */
function Support({ kind, height }: { kind: NonNullable<PlantLook["support"]>; height: number }) {
  const items = useMemo<Instance[]>(() => kind === "stake" ? [{ position: [0.02, height / 2, 0], scale: [0.011, height, 0.011] }] : [
    ...[-0.2, 0.2].map((x): Instance => ({ position: [x, height / 2, -0.015], scale: [0.012, height, 0.012] })),
    ...range(6).map((i): Instance => ({ position: [0, height * (i + 1) / 6.2, -0.015], scale: [0.42, 0.005, 0.005] })),
  ], [kind, height]);
  return <Batch key={kind} items={items} color={CANE} roughness={0.85} shadows />;
}

export function PlantModel({ kind, stage, quality }: { kind: string; stage: string; quality: TwinPerformanceProfile }) {
  const look = cropFor(kind)?.look;
  if (!look) throw new Error(`Missing plant look ${kind}`);
  const shape = useMemo(() => createPlantShape(look, stage, quality.geometryScale), [look, stage, quality.geometryScale]);
  const leaf = useMemo(createLeafMaterial, []);
  useDisposable(shape.foliage, leaf);
  const height = useMemo(() => { shape.foliage.computeBoundingBox(); return shape.foliage.boundingBox!.max.y; }, [shape]);
  return <group>
    <mesh geometry={shape.foliage} material={leaf} castShadow={quality.shadows} receiveShadow />
    {look.fruit && shape.fruits.length > 0 && <Fruits fruits={shape.fruits} look={look.fruit} />}
    {look.flower && shape.flowers.length > 0 && <Flowers positions={shape.flowers} look={look.flower} />}
    {look.support && <Support kind={look.support} height={height} />}
  </group>;
}
