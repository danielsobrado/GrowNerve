import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FarmData, RuntimeMode } from "../../domain/model";
import { PLANNING } from "../planning/config";
import { markUnsaved, openingLayout } from "../layoutStore";
import { latestMeasurementsByChannel } from "../telemetry";
import { validateLayout, type TentLayout } from "../tentLayout";
import { farmDesign, storeDesign } from "./farmDesign";

export interface FarmAccess {
  data: FarmData; runtimeMode: RuntimeMode;
  update: (mutator: (draft: FarmData) => void) => Promise<void>;
  command: (channelId: string, value: number | boolean, reason: string) => void;
}
export type SaveState = "saved" | "saving" | "local";

const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, entry]) => [key, sorted(entry)])) : value;
/** Text that is equal for equal designs, whatever order the store returned their fields in. */
export const fingerprint = (layout: TentLayout | undefined) => layout ? JSON.stringify(sorted(validateLayout(layout))) : "";

/** Opens the facility's design and keeps the farm's copy in step with edits. Browser storage holds the draft until the farm has it. */
export function useDesignSync(storageKey: string, farm: FarmAccess, onArrival: (layout: TentLayout) => void) {
  const facilityId = farm.data.facilities[0]?.id, stored = useMemo(() => farmDesign(farm.data, facilityId), [farm.data, facilityId]);
  const [opening] = useState(() => openingLayout(storageKey, stored));
  const [state, setState] = useState<SaveState>(opening.unsaved ? "local" : "saved"), [problem, setProblem] = useState<string>();
  const waiting = useRef<TentLayout | undefined>(opening.unsaved ? opening.layout : undefined), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), access = useRef(farm), arrive = useRef(onArrival);
  /** The farm's copy as last seen or written here; only a different one is news. */
  const seen = useRef(fingerprint(stored));
  useEffect(() => { access.current = farm; arrive.current = onArrival; });

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const layout = waiting.current;
    if (!layout || !facilityId) return;
    setState("saving");
    // Another writer may get in between reading and saving the farm, so a refused save is tried again before giving up.
    const attempt = (left: number): Promise<void> => access.current.update(storeDesign(facilityId, layout)).catch((error: unknown) => {
      if (left <= 1 || waiting.current !== layout) throw error;
      return new Promise<void>((resolve) => setTimeout(resolve, PLANNING.saveDelayMs)).then(() => attempt(left - 1));
    });
    attempt(PLANNING.saveAttempts).then(() => {
      seen.current = fingerprint(layout);
      if (waiting.current !== layout) return;
      waiting.current = undefined; markUnsaved(storageKey, false); setState("saved"); setProblem(undefined);
    }).catch((error: unknown) => { setState("local"); setProblem(error instanceof Error ? error.message : "The farm could not be reached."); });
  }, [facilityId, storageKey]);
  const queue = useCallback((layout: TentLayout) => {
    waiting.current = layout; markUnsaved(storageKey, true); setState("local");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, PLANNING.saveDelayMs);
  }, [flush, storageKey]);
  // Hand over a draft from an earlier visit, and never leave with edits unsent.
  useEffect(() => { if (waiting.current) timer.current = setTimeout(flush, PLANNING.saveDelayMs); return () => { if (waiting.current) flush(); clearTimeout(timer.current); }; }, [flush]);

  // A design changed elsewhere replaces this one, unless edits here are still waiting to be saved.
  useEffect(() => {
    const print = fingerprint(stored);
    if (!stored || print === seen.current || waiting.current) return;
    seen.current = print;
    arrive.current(stored);
  }, [stored]);
  const latest = useMemo(() => latestMeasurementsByChannel(farm.data), [farm.data]);
  return { ...farm, facilityId, latest, opening: opening.layout, state, problem, queue, retry: flush };
}
export type FarmLink = ReturnType<typeof useDesignSync>;
