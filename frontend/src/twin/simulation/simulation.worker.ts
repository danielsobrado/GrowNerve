import type { TentLayout } from "../tentLayout";
import { AirSolver, type AirResult } from "./airSolver";
import { SIMULATION, type SimulationSettings } from "./config";
import { LightSolver, type LightResult } from "./lightSolver";

export interface SimulationRequest { job: number; layout: TentLayout; settings: SimulationSettings; scale: number }
export type SimulationUpdate = { job: number; light: LightResult } | { job: number; air: AirResult } | { job: number; finished: true } | { job: number; error: string };

const scope = self as unknown as { postMessage: (message: SimulationUpdate) => void; onmessage: ((event: MessageEvent<SimulationRequest>) => void) | null };
let current = 0;

/** Lets a newer request arrive between slices of work. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function simulate({ job, layout, settings, scale }: SimulationRequest): Promise<void> {
  const tracer = new LightSolver(layout, settings, scale);
  while (!tracer.done) {
    tracer.runBatch();
    await breathe();
    if (job !== current) return;
    const light = tracer.result();
    // The first pass alone is too grainy to replace a finished picture.
    if (light.progress > 1 / SIMULATION.light.batches) scope.postMessage({ job, light });
  }
  if (layout.environment === "tent") {
    const air = new AirSolver(layout, settings, tracer.result().absorbed, scale);
    while (!air.done) {
      air.run(SIMULATION.air.stepsPerUpdate);
      await breathe();
      if (job !== current) return;
      scope.postMessage({ job, air: air.result() });
    }
  }
  scope.postMessage({ job, finished: true });
}

scope.onmessage = ({ data }) => {
  current = data.job;
  simulate(data).catch((error: unknown) => scope.postMessage({ job: data.job, error: error instanceof Error ? error.message : "The simulation failed." }));
};
