import { useLoader, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { EquirectangularReflectionMapping } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const HDRI = `${import.meta.env.BASE_URL}textures/cc0/studio_small_09_1k.hdr`;

/** Image-based light. The panorama stays cached for the app's lifetime because every view reuses it. */
export function StudioEnvironment({ intensity }: { intensity: number }) {
  const scene = useThree((state) => state.scene);
  const texture = useLoader(HDRLoader, HDRI);
  useEffect(() => {
    texture.mapping = EquirectangularReflectionMapping;
    scene.environment = texture;
    scene.environmentIntensity = intensity;
    return () => { scene.environment = null; };
  }, [scene, texture, intensity]);
  return null;
}
