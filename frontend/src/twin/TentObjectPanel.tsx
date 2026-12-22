import { useState, type ReactNode } from "react";
import { Box, Copy, Crosshair, Grid3x3, Maximize2, Move, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { fromMeters, lengthStep, toMeters, useLengthUnit } from "../lib/units";
import { cropFor, STAGE_VIGOUR } from "./cropCatalog";
import { DESIGNER } from "./designerConfig";
import { AdvicePanel } from "./designer/AdvicePanel";
import { DayPanel } from "./designer/DayPanel";
import { LinkSection, LivePanel } from "./designer/LivePanel";
import { PlanPanel } from "./designer/PlanPanel";
import { ItemConditions, SimulationSection } from "./designer/SimulationPanel";
import type { Alignment, TentEditor } from "./tentEditor";
import { catalog, descendantIds, displayName, footprint, freeSockets, itemName, layoutSummary, spaceLimits, specsFor, updateItem, type LayoutItem, type PropSpec, type PropValue, type Vec3 } from "./tentLayout";
import { LayoutConnections } from "./LayoutConnections";
import { LayoutFloorPlan } from "./LayoutFloorPlan";
import { EngineeringCalculators } from "./EngineeringCalculators";
import { equipmentCsv, layoutOverlaps } from "./layoutInspection";
import { layoutEngineering } from "./layoutEngineering";
import "./tent-object-panel.css";

/** Edits a length stored in metres, shown in the user's preferred unit. Limits are in metres. */
export function LengthInput({ label, value, onChange, min = .01, max = 10 }: { label: string; value: number; onChange: (meters: number) => void; min?: number; max?: number }) {
  const unit = useLengthUnit();
  const shown = fromMeters(value, unit);
  return <label>{label}<input key={`${label}-${value}-${unit}`} aria-label={label} type="number" step={lengthStep[unit]} min={fromMeters(min, unit)} max={fromMeters(max, unit)} defaultValue={shown} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} onBlur={(event) => {
    const n = event.currentTarget.valueAsNumber;
    // Validate against the displayed (rounded) limits, then clamp so rounding never pushes metres out of range.
    if (Number.isFinite(n) && n !== shown && n >= fromMeters(min, unit) && n <= fromMeters(max, unit)) onChange(Math.min(max, Math.max(min, toMeters(n, unit))));
    event.currentTarget.value = String(shown);
  }} /><span>{unit}</span></label>;
}

const changeVector = (vector: Vec3, axis: number, value: number): Vec3 => vector.map((v, i) => i === axis ? value : v) as Vec3;

/** One equipment parameter (watts, diode count, spectrum…), committed when the field is left or changed. */
function PropField({ spec, value, onChange }: { spec: PropSpec; value: PropValue; onChange: (value: PropValue) => void }) {
  if (spec.type === "select") return <label>{spec.label}<select aria-label={spec.label} value={String(value)} onChange={(event) => onChange(event.target.value)}>{spec.options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select><span /></label>;
  if (spec.type === "text") return <label className="is-text">{spec.label}<input key={`${spec.key}-${value}`} aria-label={spec.label} type="text" maxLength={spec.maxLength} placeholder={spec.key === "label" ? "Optional" : undefined} defaultValue={String(value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => { if (event.currentTarget.value !== value) onChange(event.currentTarget.value); }} /><span /></label>;
  return <label>{spec.label}<input key={`${spec.key}-${value}`} aria-label={spec.label} type="number" min={spec.min} max={spec.max} step={spec.step} defaultValue={Number(value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => {
    const n = event.currentTarget.valueAsNumber;
    if (Number.isFinite(n) && n !== value && n >= spec.min && n <= spec.max) onChange(n);
    else event.currentTarget.value = String(value);
  }} /><span>{spec.unit ?? ""}</span></label>;
}

/** Tower height follows its level count, and a plant's size follows its growth stage. */
function withProp(item: LayoutItem, key: string, value: PropValue): LayoutItem {
  const props = { ...item.props, [key]: value };
  if (item.kind === "tower" && key === "levels") {
    const height = (levels: number) => .5 + levels * .3;
    return { ...item, props, size: changeVector(item.size, 1, Math.round(item.size[1] * height(Number(value)) / height(Number(item.props.levels)) * 1000) / 1000) };
  }
  const from = STAGE_VIGOUR[String(item.props.stage)], to = STAGE_VIGOUR[String(value)];
  if (key === "stage" && from && to && cropFor(item.kind)) return { ...item, props, size: item.size.map((side) => Math.round(side * to / from * 1000) / 1000) as Vec3 };
  return { ...item, props };
}

const formatNumber = (value: number, digits = 0) => value.toLocaleString(undefined, { maximumFractionDigits: digits });

const TABS = { design: "Design", live: "Live", day: "Day", advice: "Advice", plan: "Plan" } as const;
type Tab = keyof typeof TABS;
const PANELS: Record<Tab, (props: { editor: TentEditor }) => ReactNode> = { design: DesignOverview, live: LivePanel, day: DayPanel, advice: AdvicePanel, plan: PlanPanel };

/** With nothing selected: the space as a whole, from its parts to its running costs. */
function LayoutOverview({ editor, tab, onTab }: { editor: TentEditor; tab: Tab; onTab: (tab: Tab) => void }) {
  const unit = useLengthUnit(), { layout } = editor, Panel = PANELS[tab];
  return <>
    <div className="gn-inspector-head"><span>{layout.environment === "tent" ? "Grow tent" : "Outdoor plot"}</span><h2>{layout.name || "Untitled layout"}</h2><code>{layout.tent.map((v) => fromMeters(v, unit)).join(" × ")} {unit} · {formatNumber(layoutSummary(layout).area, 2)} m²</code></div>
    <div className="gn-panel-tabs" role="tablist" aria-label="Layout views">{(Object.entries(TABS) as [Tab, string][]).map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => onTab(key)}>{label}</button>)}</div>
    <Panel editor={editor} />
  </>;
}

/** What is in the space, and the power budget someone would need to replicate it. */
function DesignOverview({ editor }: { editor: TentEditor }) {
  const { layout } = editor;
  const summary = layoutSummary(layout);
  const engineering = layoutEngineering(layout);
  const overlaps = layoutOverlaps(layout);
  return <>
    <section>
      <h3>Floor plan</h3>
      <LayoutFloorPlan layout={layout} onSelect={editor.select} />
      <p className="gn-object-keys">Select equipment in the top view. Elevated equipment may cover objects below.</p>
    </section>
    <SimulationSection editor={editor} />
    <section>
      <h3>Equipment · {layout.items.length}</h3>
      {summary.counts.length ? <dl className="gn-object-summary">{summary.counts.map(({ name, count }) => <div key={name}><dt>{name}</dt><dd>× {count}</dd></div>)}</dl> : <p className="gn-object-keys">Nothing placed yet. Add equipment above, or import a layout file.</p>}
    </section>
    <section>
      <h3>Layout review</h3>
      <p className="gn-object-keys">{overlaps.length ? `${overlaps.length} overlapping bounding-box pair(s). Review intentional mounting or conflicts.` : "No overlapping equipment bounds."}</p>
      {overlaps.slice(0, 10).map(([a, b]) => <p key={JSON.stringify([a.id, b.id])} className="gn-object-keys">{displayName(a)} / {displayName(b)}</p>)}
      <button className="gn-button" onClick={() => {
        const url = URL.createObjectURL(new Blob([equipmentCsv(layout)], { type: "text/csv;charset=utf-8" }));
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = "grownerve-equipment.csv"; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}>Export equipment CSV</button>
    </section>
    <section>
      <h3>Power budget</h3>
      <dl className="gn-object-summary">
        <div><dt>LED fixtures</dt><dd>{summary.leds}</dd></div>
        <div><dt>Lighting at current dimming</dt><dd>{formatNumber(summary.lightWatts)} W</dd></div>
        <div><dt>Light density</dt><dd>{formatNumber(summary.lightDensity)} W/m²</dd></div>
        <div><dt>Lighting energy</dt><dd>{formatNumber(summary.lightKwhPerDay, 2)} kWh/day</dd></div>
        <div><dt>Total rated draw</dt><dd>{formatNumber(summary.totalWatts)} W</dd></div>
      </dl>
    </section>
    <section>
      <h3>Engineering estimates</h3>
      <dl className="gn-object-summary">
        <div><dt>Ideal average PPFD</dt><dd>{engineering.idealPpfd === null ? "Unknown" : `${formatNumber(engineering.idealPpfd, 1)} µmol/m²/s`}</dd></div>
        <div><dt>Ideal DLI</dt><dd>{engineering.idealDli === null ? "Unknown" : `${formatNumber(engineering.idealDli, 2)} mol/m²/day`}</dd></div>
        <div><dt>Rated air changes / hour</dt><dd>{engineering.nominalAirChangesPerHour === null ? "N/A" : formatNumber(engineering.nominalAirChangesPerHour, 1)}</dd></div>
        <div><dt>Nominal emitter demand</dt><dd>{formatNumber(engineering.irrigationLph, 1)} L/h</dd></div>
        <div><dt>Reservoir fill / capacity</dt><dd>{formatNumber(engineering.workingLitres, 1)} / {formatNumber(engineering.reservoirLitres, 1)} L</dd></div>
        <div><dt>Tower planting sites</dt><dd>{engineering.towerSites}</dd></div>
      </dl>
      <p className="gn-object-keys">Indoor fixture-only estimates assume all emitted photons reach the floor area; PPFD assumes all scheduled fixtures are on together; outdoor sunlight is not modeled; enter manufacturer photon efficacy for every active light. Airflow uses rated inline fan capacity before duct losses. Emitter demand is nominal, not measured flow.</p>
    </section>
    <LayoutConnections editor={editor} />
    <EngineeringCalculators />
    <div className="gn-inspector-empty is-compact"><Box /><p>Select an object in the view or from “Selected object” to edit its position, size and specifications.</p></div>
  </>;
}

const ALIGNMENTS: [Alignment, string][] = [["left", "Left wall"], ["center-x", "Centre X"], ["right", "Right wall"], ["back", "Back wall"], ["center-z", "Centre Z"], ["front", "Front"]];

/** A typed coordinate follows the grid while grid snapping is on, and leaves any socket. */
function typedPosition(item: LayoutItem, axis: number, value: number, grid: boolean): LayoutItem {
  const next = { ...item, position: changeVector(item.position, axis, value) };
  delete next.socket;
  if (grid && !item.parentId) delete next.free; else next.free = true;
  return next;
}

/** What carries the object, and where else it could plug in. */
function AttachmentSection({ editor, item }: { editor: TentEditor; item: LayoutItem }) {
  const { items } = editor.layout;
  const parent = items.find((entry) => entry.id === item.parentId);
  const carried = descendantIds(items, item.id);
  const hosts = items.filter((entry) => entry.id !== item.id && entry.id !== item.parentId && !carried.has(entry.id) && freeSockets(editor.layout, entry, item.kind, item.id).length > 0);
  if (!parent && !hosts.length && !carried.size) return null;
  return <section>
    <h3>Attachment</h3>
    {parent && <p className="gn-object-keys">{item.socket ? "Plugged into" : "Standing on"} {displayName(parent)}. It moves with that object. <button className="gn-object-link" onClick={editor.detach}>Detach to floor</button></p>}
    {carried.size > 0 && <p className="gn-object-keys">Carries {carried.size} object{carried.size === 1 ? "" : "s"}.</p>}
    {hosts.length > 0 && <div className="gn-object-fields"><label>Plug into<select aria-label="Plug into" value="" onChange={(event) => { if (event.target.value) editor.attach(event.target.value); }}><option value="">Choose</option>{hosts.map((entry) => <option key={entry.id} value={entry.id}>{displayName(entry)}</option>)}</select><span /></label></div>}
  </section>;
}

function RepeatSection({ editor }: { editor: TentEditor }) {
  const [columns, setColumns] = useState(2), [rows, setRows] = useState(1), [gap, setGap] = useState(DESIGNER.repeat.defaultGap);
  const counter = (label: string, value: number, change: (value: number) => void) => <label>{label}<input aria-label={label} type="number" min={1} max={DESIGNER.repeat.maxPerAxis} value={value} onChange={(event) => change(Math.max(1, Math.min(DESIGNER.repeat.maxPerAxis, Math.round(event.target.valueAsNumber) || 1)))} /><span /></label>;
  return <section>
    <h3>Repeat</h3>
    <div className="gn-object-fields">{counter("Repeat columns", columns, setColumns)}{counter("Repeat rows", rows, setRows)}<LengthInput label="Repeat gap" value={gap} min={0} max={5} onChange={setGap} /></div>
    <button className="gn-button gn-repeat" disabled={columns * rows < 2} onClick={() => editor.repeat({ columns, rows, gapX: gap, gapZ: gap })}><Grid3x3 size={15} />Fill {columns} × {rows}</button>
  </section>;
}

/** Inspector content for the tent layout view: everything about the selected layout object. */
export function TentObjectPanel({ editor }: { editor: TentEditor }) {
  const unit = useLengthUnit();
  const { item, commit } = editor;
  const [tab, setTab] = useState<Tab>("design");
  if (!item) return <LayoutOverview editor={editor} tab={tab} onTab={setTab} />;
  const size = footprint(item);
  const isDefaultSize = catalog.find((entry) => entry.kind === item.kind)?.size.every((v, axis) => Math.abs(v - item.size[axis]) < 1e-6);
  return <div className="gn-object-panel">
    <div className="gn-inspector-head"><span>{itemName(item.kind)}</span><h2>{displayName(item)}</h2><code>{size.map((v) => fromMeters(v, unit)).join(" × ")} {unit} · {item.rotation}°</code></div>
    <section>
      <h3>Specifications</h3>
      <div className="gn-object-fields">{specsFor(item.kind).map((spec) => <PropField key={spec.key} spec={spec} value={item.props[spec.key] ?? spec.default} onChange={(value) => commit((current) => updateItem(current, withProp(item, spec.key, value)))} />)}</div>
    </section>
    <section>
      <h3>Handles</h3>
      <div className="gn-object-modes" role="group" aria-label="Transform handles">
        <button aria-pressed={!editor.placing && editor.mode === "translate"} onClick={() => { editor.setPlacing(false); editor.setMode("translate"); }}><Move size={15} />Move</button>
        <button aria-pressed={!editor.placing && editor.mode === "scale"} onClick={() => { editor.setPlacing(false); editor.setMode("scale"); }}><Maximize2 size={15} />Resize</button>
        <button aria-pressed={editor.placing} onClick={() => editor.setPlacing(!editor.placing)}><Crosshair size={15} />Place on grid</button>
      </div>
    </section>
    <section>
      <h3>Position</h3>
      <div className="gn-object-fields">{['X position', 'Elevation', 'Z position'].map((label, axis) => <LengthInput key={label} label={label} value={item.position[axis]} min={axis === 1 ? 0 : -spaceLimits.outdoor.max / 2} max={axis === 1 ? spaceLimits.outdoor.maxHeight : spaceLimits.outdoor.max / 2} onChange={(value) => commit((current) => updateItem(current, typedPosition(item, axis, value, editor.snap.grid)))} />)}</div>
      <div className="gn-object-modes is-compact" role="group" aria-label="Align in space">{ALIGNMENTS.map(([alignment, label]) => <button key={alignment} onClick={() => editor.align(alignment)}>{label}</button>)}</div>
    </section>
    <LinkSection editor={editor} item={item} />
    <ItemConditions editor={editor} item={item} />
    <AttachmentSection editor={editor} item={item} />
    <section>
      <h3>Size</h3>
      <div className="gn-object-fields">{['Width', 'Height', 'Depth'].map((label, axis) => <LengthInput key={label} label={`Object ${label.toLowerCase()}`} value={item.size[axis]} max={spaceLimits.outdoor.max} onChange={(value) => commit((current) => updateItem(current, { ...item, size: changeVector(item.size, axis, value) }))} />)}</div>
      <button className="gn-object-link" disabled={isDefaultSize} onClick={editor.resetSize}>Reset to catalog size</button>
    </section>
    <section>
      <h3>Rotation · {item.rotation}°</h3>
      <div className="gn-object-modes">
        <button onClick={() => editor.rotate(-DESIGNER.rotationStep)} aria-label={`Rotate -${DESIGNER.rotationStep}°`}><RotateCcw size={15} />−{DESIGNER.rotationStep}°</button>
        <button onClick={() => editor.rotate(DESIGNER.rotationStep)} aria-label={`Rotate ${DESIGNER.rotationStep}°`}><RotateCw size={15} />{DESIGNER.rotationStep}°</button>
        <button onClick={() => editor.rotate(90)}><RotateCw size={15} />Rotate 90°</button>
      </div>
    </section>
    <RepeatSection editor={editor} />
    <section>
      <h3>Object</h3>
      <div className="gn-object-actions">
        <button className="gn-button" onClick={editor.duplicate}><Copy size={15} />Duplicate object</button>
        <button className="gn-button danger" onClick={editor.remove}><Trash2 size={15} />Remove object</button>
      </div>
      <p className="gn-object-keys">Shortcuts: arrows nudge (Alt for 1 cm) · Page Up/Down raise or lower · G move · S resize · R rotate (Shift for 15°) · Ctrl+D duplicate · Ctrl+Z undo · Del remove · Esc deselect</p>
    </section>
  </div>;
}
