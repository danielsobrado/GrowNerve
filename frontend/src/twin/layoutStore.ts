import { parseTentLayout, type TentLayout } from "./tentLayout";

/** Layouts live in browser storage, one per facility, next to the IndexedDB farm snapshot. */
const PREFIX = "grownerve:tent-layout:v1:";
export const DEFAULT_LAYOUT_OWNER = "default";
const UNSAVED_PREFIX = "grownerve:layout-unsaved:v1:";
export const layoutStorageKey = (facilityId?: string) => `${PREFIX}${facilityId ?? DEFAULT_LAYOUT_OWNER}`;

const unsavedKey = (storageKey: string) => UNSAVED_PREFIX + storageKey.slice(PREFIX.length);

/** Marks a draft that has edits the farm has not stored yet. */
export function markUnsaved(storageKey: string, unsaved: boolean): void {
  try { if (unsaved) localStorage.setItem(unsavedKey(storageKey), "1"); else localStorage.removeItem(unsavedKey(storageKey)); } catch { /* Storage unavailable: the farm copy is the only one. */ }
}

/** The layout to open: a draft with unsaved edits, else the farm's copy, else an older draft kept only in this browser. */
export function openingLayout(storageKey: string, farmDesign?: TentLayout): { layout: TentLayout; unsaved: boolean } {
  let draft: TentLayout | undefined, unsaved = false;
  try { const raw = localStorage.getItem(storageKey); draft = raw === null ? undefined : parseTentLayout(raw); unsaved = localStorage.getItem(unsavedKey(storageKey)) !== null; } catch { /* Invalid drafts do not block the editor. */ }
  if (draft && (unsaved || !farmDesign)) return { layout: draft, unsaved: true };
  return { layout: farmDesign ?? parseTentLayout(null), unsaved: false };
}

export interface StoredLayout { facility_id: string; layout: TentLayout }

function storageKeys(): string[] {
  try { return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key): key is string => key?.startsWith(PREFIX) ?? false); }
  catch { return []; }
}

/** Every valid saved layout, sorted by owner. Unreadable drafts are skipped rather than failing an export. */
export function readStoredLayouts(): StoredLayout[] {
  const layouts: StoredLayout[] = [];
  for (const key of storageKeys()) {
    try { layouts.push({ facility_id: key.slice(PREFIX.length), layout: parseTentLayout(localStorage.getItem(key)) }); } catch { /* Skip invalid drafts. */ }
  }
  return layouts.sort((left, right) => left.facility_id.localeCompare(right.facility_id));
}

/**
 * Replaces every saved layout with the given set (an archive import replaces the whole farm, so layouts
 * of the previous farm must not survive). Storage failures are ignored: the farm data is already imported.
 */
export function writeStoredLayouts(layouts: StoredLayout[]): void {
  clearStoredLayouts();
  try { for (const entry of layouts) localStorage.setItem(layoutStorageKey(entry.facility_id), JSON.stringify(entry.layout)); }
  catch { /* Storage unavailable or full: the layouts are browser-side extras. */ }
}

export function clearStoredLayouts(): void {
  try { for (const key of storageKeys()) { localStorage.removeItem(key); localStorage.removeItem(unsavedKey(key)); } } catch { /* Storage unavailable: nothing to clear. */ }
}
