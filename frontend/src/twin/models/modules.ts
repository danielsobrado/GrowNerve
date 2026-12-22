import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import { Mesh, type Material, type MeshStandardMaterial, type Object3D } from "three";
import { upgradeMaterial } from "../shaders/surfaces";

export type ModuleAsset = "layout-sensors" | "grow-options" | "climate-systems" | "hydroponic-tower";

/** Named modules inside a Blender library, keyed by the custom property the exporter wrote. */
export function useModules(asset: ModuleAsset, key: "equipmentModule" | "towerModule" = "equipmentModule"): Map<string, Object3D> {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/blender/${asset}.glb`);
  return useMemo(() => {
    const modules = new Map<string, Object3D>();
    scene.traverse((object) => { if (object.userData[key]) modules.set(object.userData[key] as string, object); });
    return modules;
  }, [scene, key]);
}

/** Clones a module with shadows and node-shaded materials. `replace` can swap a material by its authored name. */
export function cloneModule(modules: Map<string, Object3D>, role: string, detailed: boolean, replace?: (name: string) => Material | undefined): Object3D {
  const source = modules.get(role);
  if (!source) throw new Error(`Missing equipment module ${role}`);
  const object = source.clone(true);
  const convert = (material: MeshStandardMaterial) => replace?.(material.name) ?? (detailed ? upgradeMaterial(material) : material);
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.material = Array.isArray(child.material) ? child.material.map(convert) : convert(child.material as MeshStandardMaterial);
  });
  return object;
}
