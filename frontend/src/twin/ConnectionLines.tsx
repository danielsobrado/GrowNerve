import { useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { connectionGeometry } from "./layoutConnections";
import type { TentLayout } from "./tentLayout";
import { useDisposable } from "./rendering/useDisposable";

const COLORS = { water: "#42a5f5", air: "#b6e6ec", data: "#f5c451" };

export function ConnectionLines({ layout }: { layout: TentLayout }) {
  const geometry = useMemo(() => {
    const vertices: Record<keyof typeof COLORS, number[]> = { water: [], air: [], data: [] };
    for (const link of connectionGeometry(layout)) vertices[link.medium].push(...link.start, ...link.end);
    return (Object.keys(COLORS) as (keyof typeof COLORS)[]).map((medium) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(vertices[medium], 3));
      return { medium, geometry };
    });
  }, [layout]);
  useDisposable(...geometry.map((entry) => entry.geometry));
  return <>{geometry.map(({ medium, geometry }) => <lineSegments key={medium} geometry={geometry} raycast={() => null}><lineBasicMaterial color={COLORS[medium]} depthTest={false} transparent opacity={.8} /></lineSegments>)}</>;
}
