import { Html } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { CylinderGeometry, DataTexture, FloatType, LinearFilter, PlaneGeometry, RedFormat, SphereGeometry } from "three";
import { definitionFor } from "../componentCatalog";
import { DESIGNER } from "../designerConfig";
import { lightMap, parReading } from "../photometry";
import { localToWorld } from "../placement/geometry";
import { useDisposable } from "../rendering/useDisposable";
import { createAirflowMaterial } from "../shaders/effects";
import { createFieldMaterial, createGridMaterial, createLightMapMaterial } from "../shaders/overlays";
import { displayName, type LayoutItem, type TentLayout } from "../tentLayout";

const noRaycast = () => null;

export function SnapGrid({ width, depth, step }: { width: number; depth: number; step: number }) {
  const grid = useMemo(createGridMaterial, []);
  useDisposable(grid.material);
  useEffect(() => { grid.step.value = step; grid.size.value.set(width, depth); }, [grid, step, width, depth]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .014, 0]} material={grid.material} raycast={noRaycast}><planeGeometry args={[width, depth]} /></mesh>;
}

/** Direct light on the canopy plane as a contour map. */
export function LightMapPlane({ layout }: { layout: TentLayout }) {
  const map = useMemo(() => lightMap(layout), [layout]);
  const texture = useMemo(() => {
    const values = new Float32Array(map.values.length);
    // Plane UVs run bottom-up while the map is stored back-to-front.
    for (let row = 0; row < map.cells; row++) for (let column = 0; column < map.cells; column++) values[(map.cells - 1 - row) * map.cells + column] = map.peak > 0 ? map.values[row * map.cells + column] / map.peak : 0;
    const result = new DataTexture(values, map.cells, map.cells, RedFormat, FloatType);
    result.minFilter = result.magFilter = LinearFilter;
    result.needsUpdate = true;
    return result;
  }, [map]);
  const material = useMemo(() => createLightMapMaterial(texture), [texture]);
  useDisposable(texture, material);
  if (map.peak <= 0) return null;
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, DESIGNER.lightMap.height, 0]} dispose={null} material={material} raycast={noRaycast}><planeGeometry args={[layout.tent[0], layout.tent[2]]} /></mesh>;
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

/** Height of the outlet as a share of the fan's own height. */
const OUTLETS: Record<string, number> = { fan_clip: .65, fan_inline: .6, fan_tower: .5 };
const RIBBON_TURNS = [0, Math.PI / 3, Math.PI * 2 / 3];

function Airflow({ item }: { item: LayoutItem }) {
  const speed = Number(item.props.speed ?? 100) / 100;
  const reach = Math.min(DESIGNER.airflow.maxReach, Number(item.props.airflow) * speed * DESIGNER.airflow.reachPerM3h);
  const flow = useMemo(createAirflowMaterial, []);
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(1, 1, 1, 12).translate(0, .5, 0), points = plane.getAttribute("position");
    for (let i = 0; i < points.count; i++) points.setX(i, points.getX(i) * (.7 + points.getY(i) * 1.1));
    return plane.rotateX(Math.PI / 2);
  }, []);
  useDisposable(flow.material, geometry);
  useEffect(() => { flow.speed.value = speed; }, [flow, speed]);
  if (reach <= 0) return null;
  return <group dispose={null} position={localToWorld(item, [0, OUTLETS[item.kind], .5])} rotation={[0, item.rotation * Math.PI / 180, 0]}>
    {RIBBON_TURNS.map((turn) => <mesh key={turn} geometry={geometry} material={flow.material} rotation={[0, 0, turn]} scale={[item.size[0] * .8, item.size[0] * .8, reach]} raycast={noRaycast} />)}
  </group>;
}

export function AirflowField({ items }: { items: LayoutItem[] }) {
  return <>{items.filter((item) => item.kind in OUTLETS).map((item) => <Airflow key={item.id} item={item} />)}</>;
}

export function ObjectLabels({ layout, selected }: { layout: TentLayout; selected?: string }) {
  return <>{layout.items.filter((item) => item.id !== selected).map((item) => {
    const reading = item.kind === "sensor_par" ? parReading(layout, item) : undefined;
    return <Html key={item.id} position={[item.position[0], item.position[1] + item.size[1] + .04, item.position[2]]} center zIndexRange={[8, 0]} className="gn-object-label">
      {displayName(item)}{reading && <em>{reading.absolute ? `≈ ${Math.round(reading.value)} µmol/m²/s` : `${Math.round(reading.value * 100)}% of peak light`}</em>}
    </Html>;
  })}</>;
}
