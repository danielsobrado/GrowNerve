import { AlignCenter, Download, Grid3x3, Library, Link2, Redo2, Undo2, Upload, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { formatLength, fromMeters, useLengthUnit } from "../../lib/units";
import { layoutFromTemplate, layoutTemplates } from "../layoutTemplates";
import type { SnapSettings } from "../placement/snapping";
import type { TentEditor } from "../tentEditor";
import { LengthInput } from "../TentObjectPanel";
import { displayName, gridOptions, itemName, resizeTent, spaceLimits, type Environment, type Vec3 } from "../tentLayout";
import "../tent-designer.css";

const SNAPS: { key: keyof SnapSettings; label: string; title: string; icon: LucideIcon }[] = [
  { key: "grid", label: "Grid", title: "Snap to the grid", icon: Grid3x3 },
  { key: "guides", label: "Align", title: "Snap to edges and centres of other objects", icon: AlignCenter },
  { key: "mounts", label: "Attach", title: "Snap onto shelves, pots and sockets", icon: Link2 },
];

function status(editor: TentEditor): string {
  if (editor.pending) return `Placing ${itemName(editor.pending)}: click where it goes. R turns it, Shift-click places several, Esc stops.`;
  if (editor.placing && editor.item) return "Click or tap where the selected object should go.";
  return editor.item ? "Drag the object, or use the ring, the arrow keys or the panel on the right." : "Drag any object to move it, or open the equipment library to add one.";
}

export function DesignerControls({ editor, libraryOpen, onToggleLibrary }: { editor: TentEditor; libraryOpen: boolean; onToggleLibrary: () => void }) {
  const { layout, item, select, commit } = editor;
  const unit = useLengthUnit();
  const fileInput = useRef<HTMLInputElement>(null);
  const outdoor = layout.environment === "outdoor";
  const limits = spaceLimits[layout.environment];
  const resizeAxis = (axis: number, value: number) => commit((current) => resizeTent(current, current.tent.map((v, i) => i === axis ? value : v) as Vec3));
  const changeEnvironment = (environment: Environment) => {
    const bounds = spaceLimits[environment];
    commit((current) => resizeTent(current, current.tent.map((v, axis) => Math.min(axis === 1 ? bounds.maxHeight : bounds.max, v)) as Vec3, environment));
  };
  return <div className="gn-tent-editor">
    <div className="gn-model-switch">
      <button aria-pressed={libraryOpen} onClick={onToggleLibrary}><Library size={14} /> Equipment</button>
      <button disabled={!editor.canUndo} aria-label="Undo" title="Undo · Ctrl+Z" onClick={editor.undo}><Undo2 size={14} /></button>
      <button disabled={!editor.canRedo} aria-label="Redo" title="Redo · Ctrl+Shift+Z" onClick={editor.redo}><Redo2 size={14} /></button>
      <div className="gn-segmented" role="group" aria-label="Snapping">{SNAPS.map(({ key, label, title, icon: Icon }) => <button key={key} title={title} aria-label={`Snap: ${label}`} aria-pressed={editor.snap[key]} onClick={() => editor.toggleSnap(key)}><Icon size={13} />{label}</button>)}</div>
      <select aria-label="Snap grid" title="Grid size" value={layout.grid} onChange={(event) => commit((current) => resizeTent({ ...current, grid: Number(event.target.value) }, current.tent))}>{gridOptions.map((grid) => <option key={grid} value={grid}>{formatLength(grid, unit)}</option>)}</select>
      <select aria-label="Selected layout object" value={item?.id ?? ''} onChange={(event) => select(event.target.value || undefined)}><option value="">Select an object</option>{layout.items.map((entry, index) => <option key={entry.id} value={entry.id}>{index + 1}. {displayName(entry)}</option>)}</select>
      <select aria-label="Start from a template" value="" onChange={(event) => { const template = layoutTemplates.find((entry) => entry.id === event.target.value); if (template) editor.replace(layoutFromTemplate(template, () => crypto.randomUUID())); }}><option value="">Templates</option>{layoutTemplates.map((entry) => <option key={entry.id} value={entry.id} title={entry.description}>{entry.name}</option>)}</select>
      <button onClick={editor.exportFile} aria-label="Export layout" title="Download this layout with every object and its specifications"><Download size={14} /></button>
      <button onClick={() => fileInput.current?.click()} aria-label="Import layout" title="Replace this layout from a .grownerve-layout.json file"><Upload size={14} /></button>
      <input ref={fileInput} className="gn-hidden" type="file" accept=".json,application/json" aria-label="Layout file to import" onChange={(event) => { const file = event.target.files?.[0]; if (file) void editor.importFile(file); event.target.value = ""; }} />
    </div>
    <details><summary>{outdoor ? "Outdoor plot" : "Grow tent"} · {layout.name} · {layout.tent.map((v) => fromMeters(v, unit)).join(' × ')} {unit}</summary><div className="gn-model-switch">
      <label>Layout name<input key={`name-${layout.name}`} aria-label="Layout name" type="text" maxLength={80} defaultValue={layout.name} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} onBlur={(event) => { if (event.currentTarget.value.trim() !== layout.name) editor.rename(event.currentTarget.value.trim()); }} /></label>
      <label>Growing space<select aria-label="Growing space" value={layout.environment} onChange={(event) => changeEnvironment(event.target.value as Environment)}><option value="tent">Grow tent</option><option value="outdoor">Outdoor plot (no tent)</option></select></label>
      {(outdoor ? ['Plot width', 'Height limit', 'Plot depth'] : ['Tent width', 'Tent height', 'Tent depth']).map((label, axis) => <LengthInput key={label} label={label} value={layout.tent[axis]} min={limits.min} max={axis === 1 ? limits.maxHeight : limits.max} onChange={(value) => resizeAxis(axis, value)} />)}
    </div></details>
    <p role="status">{editor.message} {status(editor)}</p>
  </div>;
}
