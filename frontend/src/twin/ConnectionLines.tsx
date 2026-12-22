import { useMemo } from "react";
import { QuadraticBezierCurve3, TubeGeometry, Vector3 } from "three";
import { connectionGeometry } from "./layoutConnections";
import { useDisposable } from "./rendering/useDisposable";
import { createFlowMaterial } from "./shaders/overlays";
import type { TentLayout, Vec3 } from "./tentLayout";

const STYLES = { water: { color: "#42a5f5", radius: .009 }, air: { color: "#b6e6ec", radius: .006 }, data: { color: "#f5c451", radius: .0035 } };
const SAG = .18, FLOOR_CLEARANCE = .015;
type Medium = keyof typeof STYLES;

/** A hose or cable hanging between two ports; the pulses run from output to input. */
function Line({ medium, start, end }: { medium: Medium; start: Vec3; end: Vec3 }) {
  const { color, radius } = STYLES[medium];
  const key = JSON.stringify([start, end]);
  const { geometry, material } = useMemo(() => {
    const [from, to] = (JSON.parse(key) as Vec3[]).map((point) => new Vector3(...point));
    const middle = from.clone().add(to).multiplyScalar(.5);
    middle.y = Math.max(FLOOR_CLEARANCE, Math.min(from.y, to.y) - from.distanceTo(to) * SAG);
    const curve = new QuadraticBezierCurve3(from, middle, to);
    return { geometry: new TubeGeometry(curve, 40, radius, 10, false), material: createFlowMaterial(color, curve.getLength(), medium !== "data") };
  }, [key, color, radius, medium]);
  useDisposable(geometry, material);
  return <mesh geometry={geometry} material={material} raycast={() => null} castShadow />;
}

export function ConnectionLines({ layout }: { layout: TentLayout }) {
  return <>{connectionGeometry(layout).map(({ connection, medium, start, end }) => <Line key={connection.id} medium={medium} start={start} end={end} />)}</>;
}
