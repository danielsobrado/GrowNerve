import { ACESFilmicToneMapping, PCFSoftShadowMap, type WebGLRendererParameters } from "three";
import { WebGPURenderer } from "three/webgpu";
import { GRAPHICS } from "./graphicsConfig";
import { IrradianceVolumeLight, IrradianceVolumeNode } from "./IrradianceVolume";

interface LightLibrary { addLight: (node: unknown, light: unknown) => void }
export type TwinBackend = "webgpu" | "webgl";

interface TwinRenderer { renderer: WebGPURenderer; backend: TwinBackend }
const created = new WeakMap<object, Promise<TwinRenderer>>();

/**
 * One node renderer for both backends, so every shader is written once. It drops to WebGL 2 when WebGPU is missing or
 * fails. Start-up is asynchronous and the canvas can be configured again meanwhile, so each canvas keeps one renderer.
 */
export function createTwinRenderer(options: WebGLRendererParameters, antialias: boolean): Promise<TwinRenderer> {
  const canvas = options.canvas as HTMLCanvasElement;
  let pending = created.get(canvas);
  if (!pending) {
    pending = start(canvas, antialias);
    created.set(canvas, pending);
  }
  return pending;
}

async function start(canvas: HTMLCanvasElement, antialias: boolean): Promise<TwinRenderer> {
  const renderer = new WebGPURenderer({ canvas, antialias, powerPreference: "high-performance" });
  // Backends pick a shading node per light class; this one adds the simulated bounce light.
  (renderer as unknown as { library: LightLibrary }).library.addLight(IrradianceVolumeNode, IrradianceVolumeLight);
  await renderer.init();
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = GRAPHICS.exposure;
  return { renderer, backend: "isWebGPUBackend" in renderer.backend ? "webgpu" : "webgl" };
}
