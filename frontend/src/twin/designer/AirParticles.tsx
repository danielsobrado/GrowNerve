import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage } from "three";
import { useDisposable } from "../rendering/useDisposable";
import type { AirResult } from "../simulation/airSolver";
import { SIMULATION } from "../simulation/config";
import { sampleField } from "../simulation/grid";
import type { Vec3 } from "../tentLayout";

const { particles: COUNT, trail: TRAIL, life: LIFE, rate: RATE, trailStep: STEP } = SIMULATION.display;
const FAST = 0.8, FRAME_LIMIT = 0.05;
const STILL = new Color("#23508f"), MOVING = new Color("#5fe0d0"), QUICK = new Color("#ffe08a");

function release(tent: Vec3, target: Float32Array, index: number): void {
  target[index * 3] = (Math.random() - 0.5) * tent[0];
  target[index * 3 + 1] = Math.random() * tent[1];
  target[index * 3 + 2] = (Math.random() - 0.5) * tent[2];
}

/** Massless tracers carried by the solved velocity field. Each leaves a short trail coloured by its speed. */
export function AirParticles({ air, tent, share }: { air: AirResult; tent: Vec3; share: number }) {
  const count = Math.round(COUNT * share);
  const state = useMemo(() => {
    const heads = new Float32Array(count * 3), ages = Float32Array.from({ length: count }, () => Math.random() * LIFE), trails = new Float32Array(count * TRAIL * 3);
    for (let i = 0; i < count; i++) { release(tent, heads, i); for (let k = 0; k < TRAIL; k++) trails.set(heads.subarray(i * 3, i * 3 + 3), (i * TRAIL + k) * 3); }
    return { heads, ages, trails, clock: 0 };
  }, [count, tent]);
  const geometry = useMemo(() => {
    const result = new BufferGeometry(), points = count * (TRAIL - 1) * 2;
    for (const name of ["position", "color"]) result.setAttribute(name, new BufferAttribute(new Float32Array(points * 3), 3).setUsage(DynamicDrawUsage));
    return result;
  }, [count]);
  useDisposable(geometry);
  const field = useRef(air);
  useEffect(() => { field.current = air; });
  useFrame((_, elapsed) => {
    const { grid, velocity } = field.current, { heads, ages, trails } = state, delta = Math.min(FRAME_LIMIT, elapsed) * RATE;
    state.clock += delta;
    const shift = state.clock >= STEP;
    if (shift) state.clock = 0;
    const positions = geometry.getAttribute("position") as BufferAttribute, colors = geometry.getAttribute("color") as BufferAttribute, shade = new Color();
    for (let i = 0, vertex = 0; i < count; i++) {
      const point: Vec3 = [heads[i * 3], heads[i * 3 + 1], heads[i * 3 + 2]];
      const [vx, vy, vz] = [0, 1, 2].map((axis) => sampleField(grid, velocity, point, 3, axis)), speed = Math.hypot(vx, vy, vz);
      heads[i * 3] += vx * delta; heads[i * 3 + 1] += vy * delta; heads[i * 3 + 2] += vz * delta;
      ages[i] += delta;
      const start = i * TRAIL * 3;
      if (ages[i] > LIFE || Math.abs(heads[i * 3]) > tent[0] / 2 || heads[i * 3 + 1] < 0 || heads[i * 3 + 1] > tent[1] || Math.abs(heads[i * 3 + 2]) > tent[2] / 2) {
        release(tent, heads, i); ages[i] = 0;
        for (let k = 0; k < TRAIL; k++) trails.set(heads.subarray(i * 3, i * 3 + 3), start + k * 3);
      } else {
        if (shift) trails.copyWithin(start + 3, start, start + (TRAIL - 1) * 3);
        trails.set(heads.subarray(i * 3, i * 3 + 3), start);
      }
      const pace = Math.min(1, speed / FAST), fade = Math.min(1, ages[i] * 3, (LIFE - ages[i]) * 2) * (0.25 + pace);
      if (pace < 0.4) shade.copy(STILL).lerp(MOVING, pace / 0.4); else shade.copy(MOVING).lerp(QUICK, (pace - 0.4) / 0.6);
      for (let k = 0; k < TRAIL - 1; k++) for (const end of [k, k + 1]) {
        const strength = Math.max(0, fade * (1 - end / (TRAIL - 1)));
        positions.setXYZ(vertex, trails[start + end * 3], trails[start + end * 3 + 1], trails[start + end * 3 + 2]);
        colors.setXYZ(vertex++, shade.r * strength, shade.g * strength, shade.b * strength);
      }
    }
    positions.needsUpdate = colors.needsUpdate = true;
  });
  return <lineSegments geometry={geometry} frustumCulled={false} raycast={() => null}><lineBasicMaterial vertexColors transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} /></lineSegments>;
}
