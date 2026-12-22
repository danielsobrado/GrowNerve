import { useMemo, useRef, useState } from "react";
import { DESIGNER } from "./designerConfig";
import { planOf, type GrowPlan, type ItemLink } from "./layoutExtras";
import { followEquipment, linkMatching } from "./live/links";
import { useDesignSync, type FarmAccess } from "./live/useFarmLink";
import { useTimeline } from "./planning/usePlanning";
import { useTwinPerformanceProfile } from "./performance";
import { SIMULATION, type SimulationSettings } from "./simulation/config";
import type { Quantity } from "./simulation/conditions";
import { useSimulation } from "./simulation/useSimulation";
import type { SnapSettings } from "./placement/snapping";
import { addItem, againstWall, attachToSocket, catalog, duplicateItem, insertItem, parseLayoutFile, removeItem, repeatItem, serializeLayoutFile, updateItem, WALLS, type LayoutItem, type RepeatPattern, type TentLayout, type Vec3 } from "./tentLayout";

/** How the selected object's 3D handles behave. */
export type TransformMode = "translate" | "scale";
export type Overlay = "walls" | "beams" | "studio" | "slice" | "airflow" | "sensing" | "labels";
export type CameraPreset = "perspective" | "top" | "front" | "side";
export type Alignment = "center-x" | "center-z" | "left" | "right" | "back" | "front";

const initialOverlays: Record<Overlay, boolean> = { walls: true, beams: true, studio: true, slice: false, airflow: false, sensing: false, labels: false };
const ALIGNED_WALLS: Partial<Record<Alignment, typeof WALLS[number]>> = { back: WALLS[0], left: WALLS[1], right: WALLS[2], front: WALLS[3] };

/** `active` is false while another view is open, which pauses the simulation. */
export function useTentDesigner(storageKey: string, access: FarmAccess, active = true) {
  const farm = useDesignSync(storageKey, access, (arrived) => {
    const current = latest.current, next = { past: [...current.past.slice(1 - DESIGNER.historyLimit), current.present], present: arrived, future: [] };
    latest.current = next; setHistory(next); setMessage("Updated to the design saved with the farm.");
  });
  const [history, setHistory] = useState({ past: [] as TentLayout[], present: farm.opening, future: [] as TentLayout[] });
  const latest = useRef(history);
  const [selected, setSelected] = useState<string>();
  const [pending, setPending] = useState<string>();
  const [placing, setPlacing] = useState(false);
  const [mode, setMode] = useState<TransformMode>("translate");
  const [snap, setSnap] = useState<SnapSettings>({ grid: true, guides: true, mounts: true });
  const [overlays, setOverlays] = useState(initialOverlays);
  const [camera, setCamera] = useState<{ preset: CameraPreset; request: number }>({ preset: "perspective", request: 0 });
  const [settings, setSettings] = useState<SimulationSettings>(SIMULATION.defaults);
  const [quantity, setQuantity] = useState<Quantity>("ppfd");
  const [sliceHeight, setSliceHeight] = useState(SIMULATION.display.sliceHeight);
  const quality = useTwinPerformanceProfile();
  const [following, setFollowing] = useState(false);
  /** What is running: the design, or the design with linked equipment at its reported settings. */
  const running = useMemo(() => following ? followEquipment(history.present, farm.data) : history.present, [following, history.present, farm.data]);
  const solved = useSimulation(running, settings, quality, active);
  const plants = solved.air?.plants, busy = solved.running, speeds = useMemo(() => busy || !plants ? undefined : Object.fromEntries(Object.entries(plants).map(([id, plant]) => [id, plant.speed])), [busy, plants]);
  const days = useTimeline(running, settings, speeds, active && !busy);
  const simulation = useMemo(() => ({ ...solved, timeline: days.result }), [solved, days.result]);
  const [message, setMessage] = useState("Layout saves with the farm.");
  const save = (next: typeof history) => {
    latest.current = next;
    setHistory(next);
    farm.queue(next.present);
    try { localStorage.setItem(storageKey, JSON.stringify(next.present)); setMessage("Layout saved."); }
    catch { setMessage("Browser storage is unavailable. Keep this page open until the farm has your edits."); }
  };
  const commit = (change: (layout: TentLayout) => TentLayout) => {
    try { const current = latest.current; const next = change(current.present); save({ past: [...current.past.slice(1 - DESIGNER.historyLimit), current.present], present: next, future: [] }); return true; }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not apply layout change."); return false; }
  };
  const select = (id: string | undefined) => { setSelected(id); setPlacing(false); setPending(undefined); };
  const item = history.present.items.find((entry) => entry.id === selected);
  const change = (update: (item: LayoutItem) => LayoutItem) => { if (item) commit((current) => updateItem(current, update(current.items.find((entry) => entry.id === item.id) ?? item))); };
  const loose = (entry: LayoutItem): LayoutItem => { const result = { ...entry }; delete result.socket; return result; };
  return {
    layout: history.present, selected: item?.id, item, select, placing, setPlacing, mode, setMode, message, commit,
    farm, running, following, setFollowing, days, plan: planOf(history.present),
    changePlan: (change: Partial<GrowPlan>) => commit((current) => ({ ...current, plan: { ...planOf(current), ...change } })),
    /** Says which farm record an object stands for. */
    link: (id: string, link: ItemLink | undefined) => commit((current) => ({ ...current, items: current.items.map((entry) => { if (entry.id !== id) return entry; const next = { ...entry, link }; if (!link) delete next.link; return next; }) })),
    linkMatching: () => { const { layout, linked } = linkMatching(latest.current.present, farm.data); if (linked) commit(() => layout); setMessage(linked ? `Linked ${linked} object${linked === 1 ? "" : "s"}. Check each one matches its real place.` : "Nothing left to link."); },
    pending, snap, overlays, camera, settings, simulation, quantity, setQuantity, sliceHeight: Math.min(sliceHeight, history.present.tent[1]), setSliceHeight,
    changeSettings: (change: Partial<SimulationSettings>) => setSettings((current) => ({ ...current, ...change })),
    toggleSnap: (key: keyof SnapSettings) => setSnap((current) => ({ ...current, [key]: !current[key] })),
    toggleOverlay: (key: Overlay) => setOverlays((current) => ({ ...current, [key]: !current[key] })),
    look: (preset: CameraPreset) => setCamera((current) => ({ preset, request: current.request + 1 })),
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    undo: () => { const current = latest.current; const previous = current.past.at(-1); if (previous) save({ past: current.past.slice(0, -1), present: previous, future: [current.present, ...current.future] }); },
    redo: () => { const current = latest.current; const next = current.future[0]; if (next) save({ past: [...current.past, current.present], present: next, future: current.future.slice(1) }); },
    /** Adds to a matching socket of the selection, or to free space. */
    add: (kind: string) => { const id = crypto.randomUUID(); if (commit((current) => addItem(current, kind, id, item?.id))) select(id); },
    /** Hands the object to the pointer; it is added where the user clicks. */
    startPending: (kind: string) => { setSelected(undefined); setPlacing(false); setPending((current) => current === kind ? undefined : kind); },
    cancelPending: () => setPending(undefined),
    insert: (placed: LayoutItem, keepPlacing: boolean) => {
      const id = crypto.randomUUID();
      if (!commit((current) => insertItem(current, { ...placed, id }))) return;
      if (!keepPlacing) select(id);
    },
    duplicate: () => { if (!item) return; const id = crypto.randomUUID(); if (commit((current) => duplicateItem(current, item.id, id))) select(id); },
    repeat: (pattern: RepeatPattern) => item ? commit((current) => repeatItem(current, item.id, pattern, () => crypto.randomUUID())) : false,
    remove: () => { if (item && commit((current) => removeItem(current, item.id))) select(undefined); },
    rotate: (degrees = DESIGNER.quarterTurn) => change((entry) => ({ ...entry, rotation: (entry.rotation + degrees + 360) % 360 })),
    /** Moves by whole grid steps, or a fine distance that leaves the grid. */
    nudge: (direction: Vec3, fine: boolean) => change((entry) => {
      const distance = fine ? DESIGNER.fineNudge : latest.current.present.grid;
      return { ...loose(entry), ...(fine ? { free: true } : {}), position: entry.position.map((value, axis) => value + direction[axis] * distance) as Vec3 };
    }),
    align: (alignment: Alignment) => change((entry) => {
      const wall = ALIGNED_WALLS[alignment];
      if (wall) return { ...againstWall(loose(entry), wall, latest.current.present.tent), rotation: entry.rotation };
      return { ...loose(entry), free: true, position: entry.position.map((value, axis) => axis === (alignment === "center-x" ? 0 : 2) ? 0 : value) as Vec3 };
    }),
    /** Frees an object from what carries it, or plugs it into the first object with a matching free socket. */
    detach: () => change((entry) => { const result = loose(entry); delete result.parentId; return { ...result, position: [entry.position[0], 0, entry.position[2]] }; }),
    attach: (parentId: string) => { if (item) commit((current) => {
      const parent = current.items.find((entry) => entry.id === parentId);
      const seated = parent && attachToSocket(current, item, parent);
      if (!seated) throw new Error("That object has no free socket for this one.");
      return updateItem(current, seated);
    }); },
    rename: (name: string) => { commit((current) => ({ ...current, name: name.slice(0, 80) })); },
    /** Replaces the whole layout; undo restores the previous one. */
    replace: (layout: TentLayout) => { if (commit(() => layout)) { select(undefined); setMessage(`Opened “${layout.name}”. Undo restores the previous layout.`); } },
    /** Downloads the whole layout (space, every object and its parameters) as a portable file. */
    exportFile: () => {
      const blob = new Blob([serializeLayoutFile(history.present)], { type: "application/json" });
      const url = URL.createObjectURL(blob), anchor = document.createElement("a");
      const slug = history.present.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "layout";
      anchor.href = url; anchor.download = `${slug}.grownerve-layout.json`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`Exported “${history.present.name}”.`);
    },
    /** Replaces the layout from an exported file after validating all of it; undo restores the previous layout. */
    importFile: async (file: File) => {
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error("Layout file exceeds 2 MiB.");
        const imported = parseLayoutFile(await file.text());
        if (commit(() => imported)) { select(undefined); setMessage(`Imported “${imported.name}” with ${imported.items.length} object${imported.items.length === 1 ? "" : "s"}. Undo restores the previous layout.`); }
      } catch (error) { setMessage(error instanceof Error ? `Import failed: ${error.message}` : "Import failed."); }
    },
    resetSize: () => { const entry = catalog.find((candidate) => candidate.kind === item?.kind); if (entry) change((current) => ({ ...current, size: [...entry.size] })); },
  };
}
export type TentEditor = ReturnType<typeof useTentDesigner>;
