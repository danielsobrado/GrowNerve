import { Html } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { CylinderGeometry, DataTexture, FloatType, LinearFilter, RedFormat, SphereGeometry } from "three";
import { definitionFor } from "../componentCatalog";
import { localToWorld } from "../placement/geometry";
import { liveReadings } from "../live/links";
import type { FarmLink } from "../live/useFarmLink";
import { useDisposable } from "../rendering/useDisposable";
import { QUANTITIES, readingsFor, type Quantity, type Slice } from "../simulation/conditions";
import type { Simulation } from "../simulation/useSimulation";
import { createFieldMaterial, createGridMaterial, createSliceMaterial } from "../shaders/overlays";
import { displayName, type LayoutItem, type TentLayout, type Vec3 } from "../tentLayout";

const noRaycast = () => null;

export function SnapGrid({ width, depth, step }: { width: number; depth: number; step: number }) {
  const grid = useMemo(createGridMaterial, []);
  useDisposable(grid.material);
  useEffect(() => { grid.step.value = step; grid.size.value.set(width, depth); }, [grid, step, width, depth]);
  // A new size gets a new mesh: the renderer keeps drawing the old buffers when a geometry is swapped in place.
  return <mesh key={`${width}/${depth}`} dispose={null} rotation={[-Math.PI / 2, 0, 0]} position={[0, .014, 0]} material={grid.material} raycast={noRaycast}><planeGeometry args={[width, depth]} /></mesh>;
}

/** Colour map of one simulated quantity on a level plane. */
export function ConditionSlice({ slice, quantity, height, tent }: { slice: Slice; quantity: Quantity; height: number; tent: Vec3 }) {
  const texture = useMemo(() => {
    const result = new DataTexture(Float32Array.from(slice.values, (value) => (value - slice.low) / (slice.high - slice.low)), slice.cells, slice.cells, RedFormat, FloatType);
    result.minFilter = result.magFilter = LinearFilter;
    result.needsUpdate = true;
    return result;
  }, [slice]);
  const material = useMemo(() => createSliceMaterial(texture, QUANTITIES[quantity].ramp), [texture, quantity]);
  useDisposable(texture, material);
  return <mesh key={`${tent[0]}/${tent[2]}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, height, 0]} dispose={null} material={material} raycast={noRaycast}><planeGeometry args={[tent[0], tent[2]]} /></mesh>;
}

const FIELD_TINT: Record<string, string> = { water: "#4fc3ff", light: "#ffd75e", air: "#8dffb0", optical: "#ff8fb4" };
const FIELD_KIND: Record<string, keyof typeof FIELD_TINT> = { sensor_ph: "water", sensor_ec: "water", sensor_temp: "water", sensor_level: "water", sensor_do: "water", sensor_soil: "water", sensor_leak: "water", sensor_par: "light", sensor_leaf: "optical", sensor_camera: "optical" };
const PAR_ACCEPTANCE = 0.9, BEAM_SPREAD = 0.45;

function SensorField({ item }: { item: LayoutItem }) {
  const sensing = definitionFor(item.kind)?.sensing;
  const shape = sensing?.shape, range = sensing?.range ?? 0;
  const material = useMemo(() => createFieldMaterial(FIELD_TINT[FIELD_KIND[item.kind] ?? "air"]), [item.kind]);
  const geometry = useMemo(() => {
    if (shape === "sphere") return new SphereGeometry(range, 40, 24);
    // Cones start at the sensor head and widen with distance.
    const cone = new CylinderGeometry(range * (shape === "cone" ? PAR_ACCEPTANCE : BEAM_SPREAD), .008, range, 48, 1, true);
    return cone.translate(0, range / 2, 0);
  }, [shape, range]);
  useDisposable(geometry, material);
  if (!sensing) return null;
  const looksDown = item.kind === "sensor_leaf";
  const origin = localToWorld(item, shape === "cone" ? [0, 1, 0] : shape === "beam" ? (looksDown ? [0, 0, .2] : [0, .5, .5]) : item.kind.startsWith("sensor_") && FIELD_KIND[item.kind] === "water" ? [0, .05, 0] : [0, .5, 0]);
  return <group position={origin} rotation={[0, item.rotation * Math.PI / 180, 0]}>
    <mesh geometry={geometry} material={material} raycast={noRaycast} rotation={shape === "beam" ? [looksDown ? Math.PI : Math.PI / 2, 0, 0] : [0, 0, 0]} />
  </group>;
}

export function SensorFields({ items }: { items: LayoutItem[] }) {
  return <>{items.map((item) => <SensorField key={item.id} item={item} />)}</>;
}

/** Names every object, with live readings where it is linked and the model's value otherwise. */
export function ObjectLabels({ layout, simulation, farm, selected }: { layout: TentLayout; simulation: Simulation; farm: FarmLink; selected?: string }) {
  return <>{layout.items.filter((item) => item.id !== selected).map((item) => {
    const live = item.link ? liveReadings(farm.data, farm.latest, item, simulation) : [];
    const readings = live.length || definitionFor(item.kind)?.category === "plant" ? [] : readingsFor(simulation, layout, item);
    return <Html key={item.id} position={[item.position[0], item.position[1] + item.size[1] + .04, item.position[2]]} center zIndexRange={[8, 0]} className="gn-object-label">
      {displayName(item)}{live.map((reading) => <b key={reading.channelId} data-stale={!reading.fresh || undefined}>{reading.text}</b>)}{readings.map(({ label, value }) => <em key={label}>{value}</em>)}
    </Html>;
  })}</>;
}
