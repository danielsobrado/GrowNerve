import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { cloneModule, useModules } from "./modules";

function towerLevelCount(levels: number): number {
  return Number.isFinite(levels) ? Math.max(3, Math.min(8, Math.round(levels))) : 6;
}

/** Reuses three Blender-authored modules; each tier supplies three angled planting sites. */
export function HydroponicTower({ levels = 6, detailed = true }: { levels?: number; detailed?: boolean }) {
  const count = towerLevelCount(levels);
  const source = useModules("hydroponic-tower", "towerModule");
  const canvas = useThree((state) => state.gl.domElement);
  const modules = useMemo(() => ({
    base: cloneModule(source, "base", detailed), crown: cloneModule(source, "crown", detailed),
    tiers: Array.from({ length: count }, () => cloneModule(source, "tier", detailed)),
  }), [source, count, detailed]);
  useEffect(() => {
    canvas.dataset.towerLevels = String(count);
    canvas.dataset.towerSites = String(count * 3);
    return () => { delete canvas.dataset.towerLevels; delete canvas.dataset.towerSites; };
  }, [canvas, count]);
  return <group name="Hydroponic tower" dispose={null}>
    <primitive object={modules.base} />
    {modules.tiers.map((tier, index) => <group key={index} position={[0, 0.65 + index * 0.3, 0]} rotation={[0, index % 2 * Math.PI / 3, 0]}><primitive object={tier} /></group>)}
    <group position={[0, 0.5 + count * 0.3, 0]}><primitive object={modules.crown} /></group>
  </group>;
}
