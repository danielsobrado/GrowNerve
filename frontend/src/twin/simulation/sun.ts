import type { Vec3 } from "../tentLayout";
import { SIMULATION } from "./config";

export interface Sun { /** Unit vector towards the sun; +x is east and -z is north. */ direction: Vec3; elevation: number; direct: number; diffuse: number }

const RADIANS = Math.PI / 180;

/** Clear-sky photon flux on level ground, µmol/m²/s. `hour` is solar time. */
export function sunAt(hour: number, latitude: number, dayOfYear: number): Sun {
  const declination = 23.45 * RADIANS * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365);
  const lat = latitude * RADIANS, hourAngle = (hour - 12) * 15 * RADIANS;
  const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const direction: Vec3 = [east, up, -north];
  if (up <= 0.01) return { direction, elevation: Math.asin(up) / RADIANS, direct: 0, diffuse: 0 };
  const elevation = Math.asin(up) / RADIANS;
  // Kasten–Young air mass keeps low suns finite.
  const airMass = 1 / (up + 0.50572 * (elevation + 6.07995) ** -1.6364);
  const { extraterrestrial, transmission, diffuseShare } = SIMULATION.sun;
  return { direction, elevation, direct: extraterrestrial * transmission ** (airMass ** 0.678) * up, diffuse: extraterrestrial * diffuseShare * up ** 0.5 };
}
