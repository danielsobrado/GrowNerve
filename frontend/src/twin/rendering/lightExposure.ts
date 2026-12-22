import { isLamp } from "../componentCatalog";
import { beamExponent, fixtureFlux } from "../simulation/lightSolver";
import { SPECTRUM_COLORS } from "../spectrum";
import type { TentLayout } from "../tentLayout";
import type { Sun } from "../simulation/sun";
import { Color, MathUtils } from "three";
import { GRAPHICS } from "./graphicsConfig";

export { fixtureFlux } from "../simulation/lightSolver";

/** Flux per steradian straight below a cosine-lobe fixture. */
export const onAxisIntensity = (flux: number, beamAngle: number) => flux * (beamExponent(beamAngle) + 1) / (2 * Math.PI);

const runningFixtures = (layout: TentLayout) => layout.items.filter((item) => isLamp(item.kind) && fixtureFlux(item) > 0);

/** Render irradiance per µmol/m²/s. Bright tents are stopped down part of the way, as a camera would. */
export function lightExposure(layout: TentLayout): number {
  const mean = runningFixtures(layout).reduce((sum, item) => sum + fixtureFlux(item), 0) / (layout.tent[0] * layout.tent[2]);
  const { adaptation, exposurePerPpfd } = GRAPHICS;
  return exposurePerPpfd * Math.min(1, adaptation.ppfd / Math.max(adaptation.ppfd, mean)) ** adaptation.strength;
}

/** Flux-weighted colour of everything that is switched on. */
export function mixedTint(layout: TentLayout): string {
  const total = new Color(0, 0, 0), part = new Color();
  let weight = 0;
  for (const item of runningFixtures(layout)) { const flux = fixtureFlux(item); total.add(part.set(SPECTRUM_COLORS[String(item.props.spectrum)] ?? "#ffffff").multiplyScalar(flux)); weight += flux; }
  return weight ? `#${total.multiplyScalar(1 / weight).getHexString()}` : "#ffffff";
}

export function daylight({ direction, elevation, direct, diffuse }: Sun) {
  const { sun } = GRAPHICS, up = MathUtils.smoothstep(elevation, sun.lowElevation, sun.highElevation);
  const strength = direct > 0 ? 0.35 + 0.65 * up : 0;
  return { direction, intensity: sun.intensity * strength, color: `#${new Color(sun.lowColor).lerp(new Color(sun.highColor), up).getHexString()}`, sky: Math.max(GRAPHICS.studioLevel.dark * 2, diffuse > 0 ? 0.3 + 0.7 * up : 0) };
}
