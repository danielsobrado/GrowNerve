import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SIMULATION, type SimulationSettings } from "../simulation/config";
import type { TentLayout } from "../tentLayout";
import type { PlanningResults, PlanningTask, PlanningUpdate } from "./planning.worker";
import type { Timeline } from "./timeline";

/** Runs one task in its own worker, so stopping it is immediate. */
function start<K extends PlanningTask["task"]>(request: Extract<PlanningTask, { task: K }>, handlers: { progress?: (share: number) => void; done: (result: PlanningResults[K]) => void; failed: (message: string) => void }): () => void {
  const worker = new Worker(new URL("./planning.worker.ts", import.meta.url), { type: "module" }), stop = () => worker.terminate();
  worker.onmessage = ({ data }: MessageEvent<PlanningUpdate>) => {
    if ("progress" in data) { handlers.progress?.(data.progress); return; }
    stop();
    if ("error" in data) handlers.failed(data.error); else handlers.done(data.result as PlanningResults[K]);
  };
  worker.onerror = (event) => { stop(); handlers.failed(event.message || "The calculation could not start."); };
  worker.postMessage(request);
  return stop;
}

export interface Task<T> { result?: T; progress?: number; error?: string }
/** A calculation the user starts, with progress and a way to stop it. */
export function useTask<K extends "advise" | "compare">() {
  const [state, setState] = useState<Task<PlanningResults[K]>>({}), stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const run = useCallback((request: Extract<PlanningTask, { task: K }>) => {
    stop.current?.();
    setState({ progress: 0 });
    stop.current = start(request, { progress: (progress) => setState({ progress }), done: (result) => setState({ result }), failed: (error) => setState({ error }) });
  }, []);
  const clear = useCallback(() => { stop.current?.(); setState({}); }, []);
  return { ...state, run, clear };
}

/** Keeps the day simulation of a closed tent up to date while the designer is open. */
export function useTimeline(layout: TentLayout, settings: SimulationSettings, speeds: Record<string, number> | undefined, active: boolean): Task<Timeline> {
  const [state, setState] = useState<Task<Timeline>>({});
  const wanted = active && layout.environment === "tent" && typeof Worker !== "undefined";
  const key = useMemo(() => JSON.stringify([layout.tent, layout.calibration, layout.items.map((item) => ({ ...item, link: undefined, props: { ...item.props, label: "" } })), layout.plan && [layout.plan.lightsOnHour, layout.plan.roomSwing, layout.plan.waterings, layout.plan.waterMl], { ...settings, lightsOn: true }, Object.entries(speeds ?? {}).map(([id, speed]) => [id, speed.toFixed(1)])]), [layout, settings, speeds]);
  const request = useRef({ layout, settings, speeds });
  useEffect(() => { request.current = { layout, settings, speeds }; });
  useEffect(() => {
    if (!wanted) return;
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      const { layout, settings, speeds } = request.current;
      setState((current) => ({ result: current.result, progress: 0 }));
      stop = start({ task: "days", layout, settings, speeds: speeds ?? {} }, { done: (result) => setState({ result }), failed: (error) => setState({ error }) });
    }, SIMULATION.debounceMs * 3);
    return () => { clearTimeout(timer); stop?.(); };
  }, [wanted, key]);
  return wanted ? state : {};
}
