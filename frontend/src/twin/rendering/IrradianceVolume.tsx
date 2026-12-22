import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { ClampToEdgeWrapping, Data3DTexture, DataUtils, HalfFloatType, Light, LinearFilter, RGBAFormat, Vector3 } from "three";
import { float, normalWorld, positionWorld, select, smoothstep, texture3D, uniform, vec3 } from "three/tsl";
import { AnalyticLightNode, type Node, type NodeBuilder, type NodeFrame } from "three/webgpu";
import { sampleField } from "../simulation/grid";
import type { LightResult } from "../simulation/lightSolver";
import type { Vec3 } from "../tentLayout";
import { useDisposable } from "./useDisposable";

const RESOLUTION = 24, FACES = 6, CHANNELS = 4, FILL_PASSES = 3;

function volumeTexture(): Data3DTexture {
  const texture = new Data3DTexture(new Uint16Array(RESOLUTION ** 3 * CHANNELS), RESOLUTION, RESOLUTION, RESOLUTION);
  texture.format = RGBAFormat;
  texture.type = HalfFloatType;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Light bounced around the space, stored as an ambient cube per cell and added to every lit material. */
export class IrradianceVolumeLight extends Light {
  readonly isIrradianceVolumeLight = true;
  readonly toPositive = volumeTexture();
  readonly toNegative = volumeTexture();
  readonly space = new Vector3(1, 1, 1);

  constructor() { super("#ffffff", 0); Object.assign(this, { type: "IrradianceVolumeLight" }); }

  load({ grid, indirect, solid }: LightResult): void {
    const filled = fillSolids(grid.dims, indirect, solid), space = grid.dims.map((count, axis) => count * grid.cell[axis]) as Vec3;
    this.space.set(...space);
    const targets = [this.toPositive, this.toNegative].map((texture) => texture.image.data as unknown as Uint16Array);
    for (let z = 0, at = 0; z < RESOLUTION; z++) for (let y = 0; y < RESOLUTION; y++) for (let x = 0; x < RESOLUTION; x++, at += CHANNELS) {
      const point: Vec3 = [((x + 0.5) / RESOLUTION - 0.5) * space[0], (y + 0.5) / RESOLUTION * space[1], ((z + 0.5) / RESOLUTION - 0.5) * space[2]];
      for (let axis = 0; axis < 3; axis++) for (let side = 0; side < 2; side++) targets[side][at + axis] = DataUtils.toHalfFloat(Math.min(65000, sampleField(grid, filled, point, FACES, axis * 2 + side)));
    }
    this.toPositive.needsUpdate = this.toNegative.needsUpdate = true;
  }

  override dispose(): void { this.toPositive.dispose(); this.toNegative.dispose(); super.dispose(); }
}

/** Spreads light into equipment cells so their dark interiors do not bleed onto lit surfaces. */
function fillSolids([nx, ny, nz]: Vec3, source: Float32Array, solid: Uint8Array): Float32Array {
  const values = source.slice(), known = Uint8Array.from(solid, (value) => value ? 0 : 1), steps = [1, nx, nx * ny];
  for (let pass = 0; pass < FILL_PASSES; pass++) {
    const before = known.slice();
    for (let index = 0; index < nx * ny * nz; index++) {
      if (before[index]) continue;
      const position = [index % nx, Math.floor(index / nx) % ny, Math.floor(index / (nx * ny))], limits = [nx, ny, nz];
      const near = steps.flatMap((step, axis) => [position[axis] > 0 ? index - step : -1, position[axis] < limits[axis] - 1 ? index + step : -1]).filter((other) => other >= 0 && before[other]);
      if (!near.length) continue;
      for (let face = 0; face < FACES; face++) values[index * FACES + face] = near.reduce((sum, other) => sum + values[other * FACES + face], 0) / near.length;
      known[index] = 1;
    }
  }
  return values;
}

/** Surface sampling offset, in cells, that keeps lookups on the lit side of thin walls. */
const NORMAL_BIAS = 0.7;

export class IrradianceVolumeNode extends AnalyticLightNode<IrradianceVolumeLight> {
  // The published types omit these two members of the runtime class.
  declare colorNode: Node<"color">;
  static get type(): string { return "IrradianceVolumeNode"; }
  private readonly space = uniform(new Vector3(1, 1, 1));

  override update(frame: NodeFrame): undefined {
    super.update(frame);
    if (this.light) this.space.value.copy(this.light.space);
    return undefined;
  }

  override setup(builder: NodeBuilder): undefined {
    if (!this.light) return undefined;
    const at = positionWorld.div(this.space).add(vec3(0.5, 0, 0.5)).add(normalWorld.mul(NORMAL_BIAS / RESOLUTION));
    const positive = texture3D(this.light.toPositive, at, float(0)).rgb, negative = texture3D(this.light.toNegative, at, float(0)).rgb;
    const weight = normalWorld.mul(normalWorld);
    const flux = select(normalWorld.x.greaterThan(0), positive.x, negative.x).mul(weight.x)
      .add(select(normalWorld.y.greaterThan(0), positive.y, negative.y).mul(weight.y))
      .add(select(normalWorld.z.greaterThan(0), positive.z, negative.z).mul(weight.z));
    // Fades out just beyond the space so the studio floor is not lit through the tent.
    const outside = at.sub(0.5).abs().sub(0.5).max(0);
    const inside = float(1).sub(smoothstep(0, 0.12, outside.x.max(outside.y).max(outside.z)));
    (builder.context as unknown as { irradiance: { addAssign: (value: unknown) => void } }).irradiance.addAssign(this.colorNode.mul(flux).mul(inside));
    return undefined;
  }
}

/** Keeps one volume light mounted; new results only refresh its textures, so no shader recompiles. */
export function BouncedLight({ result, tint, scale }: { result?: LightResult; tint: string; scale: number }) {
  const light = useMemo(() => new IrradianceVolumeLight(), []);
  useDisposable(light);
  useEffect(() => { if (result) light.load(result); }, [light, result]);
  useEffect(() => { light.color.set(tint); }, [light, tint]);
  const target = result && result.emitted > 0 ? scale : 0;
  // Ease towards new levels so progressive results do not flicker.
  useFrame((_, delta) => { light.intensity += (target - light.intensity) * Math.min(1, delta * 6); });
  return <primitive object={light} dispose={null} />;
}
