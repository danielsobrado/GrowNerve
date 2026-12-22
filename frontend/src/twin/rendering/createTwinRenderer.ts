import { ACESFilmicToneMapping, type WebGLRendererParameters } from "three";
import { WebGPURenderer } from "three/webgpu";
import { GRAPHICS } from "./graphicsConfig";

export type TwinBackend = "webgpu" | "webgl";

/** One node renderer for both backends, so every shader is written once. It drops to WebGL 2 when WebGPU is missing or fails. */
export async function createTwinRenderer(options: WebGLRendererParameters, antialias: boolean): Promise<{ renderer: WebGPURenderer; backend: TwinBackend }> {
  const renderer = new WebGPURenderer({ canvas: options.canvas as HTMLCanvasElement, antialias, powerPreference: "high-performance" });
  await renderer.init();
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = GRAPHICS.exposure;
  return { renderer, backend: "isWebGPUBackend" in renderer.backend ? "webgpu" : "webgl" };
}
