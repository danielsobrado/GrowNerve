import { advise, type AdviceReport } from "../advice/advisor";
import { evaluate, solve, type Evaluation } from "../advice/evaluate";
import type { SimulationSettings } from "../simulation/config";
import { LightSolver } from "../simulation/lightSolver";
import type { TentLayout } from "../tentLayout";
import { PLANNING } from "./config";
import { simulateDays, type Timeline } from "./timeline";

export type PlanningTask =
  | { task: "days"; layout: TentLayout; settings: SimulationSettings; speeds: Record<string, number> }
  | { task: "advise"; layout: TentLayout; settings: SimulationSettings }
  | { task: "compare"; layouts: TentLayout[]; settings: SimulationSettings };
export interface PlanningResults { days: Timeline; advise: AdviceReport; compare: Evaluation[] }
export type PlanningUpdate = { progress: number } | { result: PlanningResults[keyof PlanningResults] } | { error: string };

const scope = self as unknown as { postMessage: (message: PlanningUpdate) => void; onmessage: ((event: MessageEvent<PlanningTask>) => void) | null };

async function work(request: PlanningTask): Promise<PlanningUpdate> {
  if (request.task === "days") {
    const { layout, settings, speeds } = request, tracer = new LightSolver(layout, { ...settings, lightsOn: true }, PLANNING.lightScale);
    while (!tracer.done) tracer.runBatch();
    return { result: simulateDays(layout, settings, tracer.result().absorbed, (id) => speeds[id] ?? PLANNING.leafAirSpeed) };
  }
  if (request.task === "advise") return { result: (await advise(request.layout, request.settings, (progress) => { scope.postMessage({ progress }); return true; }))! };
  return { result: request.layouts.map((layout, index) => { const result = evaluate(layout, request.settings, solve(layout, request.settings)); scope.postMessage({ progress: (index + 1) / request.layouts.length }); return result; }) };
}

scope.onmessage = ({ data }) => { work(data).then(scope.postMessage.bind(scope), (error: unknown) => scope.postMessage({ error: error instanceof Error ? error.message : "The calculation failed." })); };
