import { DESIGNER } from "./designerConfig";
import { rotateOffset } from "./placement/geometry";
import type { LayoutItem, TentLayout, Vec3 } from "./tentLayout";

interface Emitter { position: Vec3; flux: number }
export interface LightField {
  /** False when a fixture's photon efficacy is unknown: values then only compare places with each other. */
  absolute: boolean;
  emitters: Emitter[];
}
export interface LightMap { cells: number; values: Float32Array; peak: number; mean: number; uniformity: number; absolute: boolean }

/** Splits every running fixture into a few downward Lambertian emitters. */
export function lightField(layout: TentLayout): LightField {
  const fixtures = layout.items.filter((item) => item.kind.startsWith("led_") && Number(item.props.watts) * Number(item.props.output) > 0);
  const absolute = fixtures.every((item) => Number(item.props.efficacy) > 0);
  const samples = DESIGNER.lightMap.sourceSamples;
  const emitters = fixtures.flatMap((item) => {
    const flux = Number(item.props.watts) * Number(item.props.output) / 100 * (absolute ? Number(item.props.efficacy) : 1) / samples ** 2;
    return Array.from({ length: samples ** 2 }, (_, index): Emitter => {
      const [x, z] = rotateOffset(((index % samples + 0.5) / samples - 0.5) * item.size[0], ((Math.floor(index / samples) + 0.5) / samples - 0.5) * item.size[2], item.rotation);
      return { position: [item.position[0] + x, item.position[1], item.position[2] + z], flux };
    });
  });
  return { absolute, emitters };
}

/** Direct light on a level surface at `point`. Reflections, shading and sunlight are left out. */
export function directPpfd({ emitters }: LightField, [x, y, z]: Vec3): number {
  let total = 0;
  for (const { position, flux } of emitters) {
    const drop = position[1] - y;
    if (drop <= 0) continue;
    const squared = (position[0] - x) ** 2 + drop ** 2 + (position[2] - z) ** 2;
    total += flux / Math.PI * drop ** 2 / squared ** 2;
  }
  return total;
}

export function lightMap(layout: TentLayout, height = DESIGNER.lightMap.height, cells = DESIGNER.lightMap.cells): LightMap {
  const field = lightField(layout), values = new Float32Array(cells * cells);
  let peak = 0, sum = 0, minimum = Infinity;
  for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
    const value = directPpfd(field, [((column + 0.5) / cells - 0.5) * layout.tent[0], height, ((row + 0.5) / cells - 0.5) * layout.tent[2]]);
    values[row * cells + column] = value;
    peak = Math.max(peak, value);
    minimum = Math.min(minimum, value);
    sum += value;
  }
  const mean = sum / values.length;
  return { cells, values, peak, mean, uniformity: mean > 0 ? minimum / mean : 0, absolute: field.absolute };
}

/** What a PAR sensor in this layout would read, or its share of the brightest spot when efficacy is unknown. */
export function parReading(layout: TentLayout, sensor: LayoutItem): { value: number; absolute: boolean } | undefined {
  const field = lightField(layout);
  if (!field.emitters.length) return undefined;
  const top: Vec3 = [sensor.position[0], sensor.position[1] + sensor.size[1], sensor.position[2]];
  const value = directPpfd(field, top);
  if (field.absolute) return { value, absolute: true };
  const { peak } = lightMap(layout, top[1]);
  return { value: peak > 0 ? Math.min(1, value / peak) : 0, absolute: false };
}
