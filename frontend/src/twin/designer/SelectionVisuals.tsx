import { Html } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import { BoxGeometry, BufferGeometry, Color, EdgesGeometry, Float32BufferAttribute } from "three";
import { formatLength, useLengthUnit } from "../../lib/units";
import { useDisposable } from "../rendering/useDisposable";
import { createHologramMaterial } from "../shaders/overlays";
import type { Guide } from "../placement/snapping";
import { footprint, type LayoutItem, type Vec3 } from "../tentLayout";

export const TONES = { ready: "#9be07f", blocked: "#ff6b57", guide: "#5fd4ff", accent: "#f2d15b" };
const unitBoxEdges = new EdgesGeometry(new BoxGeometry());
const noRaycast = () => null;
const MARGIN = .02;
const MIN_GAP = .03;

function useSegments(points: Vec3[]): BufferGeometry {
  const key = JSON.stringify(points);
  const geometry = useMemo(() => {
    const result = new BufferGeometry();
    result.setAttribute("position", new Float32BufferAttribute((JSON.parse(key) as Vec3[]).flat(), 3));
    return result;
  }, [key]);
  useDisposable(geometry);
  return geometry;
}

/** Oriented bounds with the scanning shell; also marks where a dragged object will land. */
export function BoundsHologram({ item, tone, strength = 1 }: { item: Pick<LayoutItem, "size" | "position" | "rotation">; tone: string; strength?: number }) {
  const hologram = useMemo(createHologramMaterial, []);
  useDisposable(hologram.material);
  useEffect(() => { hologram.tint.value = new Color(tone); hologram.strength.value = strength; }, [hologram, tone, strength]);
  const [w, h, d] = item.size, scale: Vec3 = [w + MARGIN, h + MARGIN, d + MARGIN];
  return <group position={item.position} rotation={[0, item.rotation * Math.PI / 180, 0]}>
    <mesh dispose={null} position={[0, h / 2, 0]} scale={scale} raycast={noRaycast} material={hologram.material}><boxGeometry /></mesh>
    <lineSegments dispose={null} geometry={unitBoxEdges} position={[0, h / 2, 0]} scale={scale} raycast={noRaycast}><lineBasicMaterial color={tone} transparent opacity={.6 * strength} depthWrite={false} /></lineSegments>
    {item.position[1] > .02 && <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, .008 - item.position[1], 0]} raycast={noRaycast}><planeGeometry args={[w, d]} /><meshBasicMaterial color={tone} transparent opacity={.12 * strength} depthWrite={false} /></mesh>
      <mesh position={[0, -item.position[1] / 2, 0]} raycast={noRaycast}><boxGeometry args={[.003, item.position[1], .003]} /><meshBasicMaterial color={tone} transparent opacity={.4 * strength} depthWrite={false} /></mesh>
    </>}
  </group>;
}

export function AlignmentGuides({ guides }: { guides: Guide[] }) {
  const geometry = useSegments(guides.flatMap(({ from, to }) => [from, to]));
  return <lineSegments geometry={geometry} raycast={noRaycast} renderOrder={5}><lineBasicMaterial color={TONES.guide} depthTest={false} transparent opacity={.95} /></lineSegments>;
}

/** Clearance from the object to the nearest side in each direction. */
export function ClearanceDimensions({ item, tent }: { item: LayoutItem; tent: Vec3 }) {
  const unit = useLengthUnit();
  const size = footprint(item), y = item.position[1] + .02;
  const spans = ([0, 2] as const).map((axis) => {
    const side = item.position[axis] >= 0 ? 1 : -1;
    const from = [item.position[0], y, item.position[2]] as Vec3, to = [...from] as Vec3;
    from[axis] += side * size[axis] / 2;
    to[axis] = side * tent[axis] / 2;
    return { axis, from, to, gap: Math.abs(to[axis] - from[axis]) };
  }).filter(({ gap }) => gap > MIN_GAP);
  const geometry = useSegments(spans.flatMap(({ from, to }) => [from, to]));
  return <>
    <lineSegments geometry={geometry} raycast={noRaycast}><lineBasicMaterial color={TONES.accent} depthTest={false} transparent opacity={.85} /></lineSegments>
    {spans.map(({ axis, from, to, gap }) => <Html key={axis} position={from.map((value, i) => (value + to[i]) / 2) as Vec3} center zIndexRange={[9, 0]} className="gn-dimension">{formatLength(gap, unit)}</Html>)}
  </>;
}
