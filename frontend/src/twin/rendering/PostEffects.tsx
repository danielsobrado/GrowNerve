import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { float, mix, pass, screenUV, smoothstep, vec4 } from "three/tsl";
import { RenderPipeline, type Node, type WebGPURenderer } from "three/webgpu";
import type { TwinPerformanceProfile } from "../performance";
import { GRAPHICS } from "./graphicsConfig";
import { useDisposable } from "./useDisposable";

/** Ambient occlusion, bloom on emitters, and a light vignette. Takes over the render loop while mounted. */
export function PostEffects({ quality }: { quality: TwinPerformanceProfile }) {
  const renderer = useThree((state) => state.gl) as unknown as WebGPURenderer;
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const { ambientOcclusion, bloom: glow } = quality;
  const pipeline = useMemo(() => {
    const { post } = GRAPHICS;
    const scenePass = pass(scene, camera);
    let color = scenePass.getTextureNode("output").rgb;
    if (ambientOcclusion) {
      // Without a normal buffer the pass rebuilds normals from depth; the published types omit that option.
      const occlusion = ao(scenePass.getTextureNode("depth"), null as unknown as Node<"vec3">, camera);
      occlusion.radius.value = post.aoRadius;
      occlusion.resolutionScale = 0.5;
      const strength = float(1).sub(smoothstep(post.aoFadeStart, post.aoFadeEnd, scenePass.getViewZNode().negate())).mul(post.aoStrength);
      color = color.mul(mix(float(1), occlusion.getTextureNode().r, strength));
    }
    if (glow) color = color.add(bloom(scenePass.getTextureNode("output"), post.bloomStrength, post.bloomRadius, post.bloomThreshold).rgb);
    const falloff = smoothstep(0.35, 0.95, screenUV.distance(0.5)).mul(post.vignette);
    return new RenderPipeline(renderer, vec4(color.mul(float(1).sub(falloff)), 1));
  }, [renderer, scene, camera, ambientOcclusion, glow]);
  useDisposable(pipeline);
  useFrame(() => pipeline.render(), 1);
  return null;
}
