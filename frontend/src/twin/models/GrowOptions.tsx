import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { LedModule, PotModule } from "./EquipmentModule";

export interface GrowOptionsConfig { led: string; pot: string; diameter: number; height: number; fill: number; output: number }

export function GrowOptions({ led, pot, diameter, height, fill, output, detailed }: GrowOptionsConfig & { detailed: boolean }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    canvas.dataset.growOptions = JSON.stringify({ led, pot, diameter, height, fill, output });
    return () => { delete canvas.dataset.growOptions; };
  }, [canvas, led, pot, diameter, height, fill, output]);
  return <group>
    <group scale={[diameter / 30, height / 30, diameter / 30]}><PotModule kind={`pot_${pot}`} detailed={detailed} fill={fill} medium="soil" /></group>
    <group position={[0, height / 100 + 0.5, 0]}><LedModule kind={`led_${led}`} detailed={detailed} output={output} spectrum="white" /></group>
    <pointLight position={[0, height / 100 + 0.45, 0]} intensity={output / 100 * 0.4} color="#fff2da" />
  </group>;
}
