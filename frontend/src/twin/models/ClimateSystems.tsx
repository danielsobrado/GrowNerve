import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { EquipmentModule } from "./EquipmentModule";

export interface ClimateConfig { category: "fan" | "humidifier" | "irrigation"; variant: string; running: boolean; output: number }

const FULL_MIST_RATE = 650;

export function ClimateSystems({ category, variant, running, output, detailed }: ClimateConfig & { detailed: boolean }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    canvas.dataset.climateSystem = JSON.stringify({ category, variant, running, output });
    return () => { delete canvas.dataset.climateSystem; };
  }, [canvas, category, variant, running, output]);
  const active = running ? output : 0;
  return <EquipmentModule kind={`${category}_${variant}`} detailed={detailed} props={{ speed: active, rate: active / 100 * FULL_MIST_RATE }} />;
}
