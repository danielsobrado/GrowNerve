import { useEffect, useMemo, useRef, useState } from "react";
import type { TwinPerformanceProfile } from "../performance";
import type { TentLayout } from "../tentLayout";
import type { Timeline } from "../planning/timeline";
import type { AirResult } from "./airSolver";
import { SIMULATION, type SimulationSettings } from "./config";
import type { LightResult } from "./lightSolver";
import type { SimulationRequest, SimulationUpdate } from "./simulation.worker";

export interface Simulation { light?: LightResult; air?: AirResult; running: boolean; error?: string; /** Hour-by-hour run, for instruments in a growing medium. */ timeline?: Timeline }

const LIGHT_SHARE = 0.4;
export const simulationProgress = ({ running, light, air }: Simulation): number => running ? (air && air.progress < 1 ? LIGHT_SHARE + air.progress * (1 - LIGHT_SHARE) : (light?.progress ?? 0) * LIGHT_SHARE) : 1;

/** Only what the physics depends on, so renaming an object does not start a new run. */
function physicalKey(layout: TentLayout, settings: SimulationSettings, scale: number): string {
  const items = layout.items.map(({ id, kind, size, position, rotation, socket, props }) => ({ id, kind, size, position, rotation, socket, props: { ...props, label: "" } }));
  return JSON.stringify({ tent: layout.tent, environment: layout.environment, calibration: layout.calibration, items, settings, scale });
}

/** Re-solves light, air and climate in a worker whenever the layout or its surroundings change. */
export function useSimulation(layout: TentLayout, settings: SimulationSettings, quality: TwinPerformanceProfile, active: boolean): Simulation {
  const [state, setState] = useState<Simulation>({ running: false });
  const worker = useRef<Worker | undefined>(undefined);
  const job = useRef(0);
  const scale = quality.name === "low-power" ? SIMULATION.lowPowerScale : 1;
  const key = useMemo(() => physicalKey(layout, settings, scale), [layout, settings, scale]);
  const request = useRef<Omit<SimulationRequest, "job">>({ layout, settings, scale });
  useEffect(() => { request.current = { layout, settings, scale }; });

  useEffect(() => {
    if (!active || typeof Worker === "undefined") return;
    const created = new Worker(new URL("./simulation.worker.ts", import.meta.url), { type: "module" });
    worker.current = created;
    created.onmessage = ({ data }: MessageEvent<SimulationUpdate>) => {
      if (data.job !== job.current) return;
      if ("light" in data) setState((current) => ({ ...current, light: data.light }));
      else if ("air" in data) setState((current) => ({ ...current, air: data.air }));
      else if ("error" in data) setState((current) => ({ ...current, running: false, error: data.error }));
      else setState((current) => ({ ...current, running: false }));
    };
    created.onerror = (event) => setState((current) => ({ ...current, running: false, error: event.message || "The simulation could not start." }));
    return () => { created.terminate(); worker.current = undefined; };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      if (!worker.current) return;
      job.current += 1;
      const { layout } = request.current;
      setState((current) => ({ light: current.light, air: layout.environment === "tent" ? current.air : undefined, running: true }));
      worker.current.postMessage({ ...request.current, job: job.current } satisfies SimulationRequest);
    }, SIMULATION.debounceMs);
    return () => clearTimeout(timer);
  }, [active, key]);
  return state;
}
