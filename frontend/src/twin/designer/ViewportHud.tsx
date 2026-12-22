import { LampCeiling, Radio, Sun, Tag, Tent, ThermometerSun, Wind, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { formatLength, useLengthUnit } from "../../lib/units";
import { QUANTITIES, quantityKeys, sliceConditions, type Quantity } from "../simulation/conditions";
import type { CameraPreset, Overlay, TentEditor } from "../tentEditor";

const VIEWS: { preset: CameraPreset; label: string }[] = [
  { preset: "perspective", label: "3D" }, { preset: "top", label: "Top" },
  { preset: "front", label: "Front" }, { preset: "side", label: "Side" },
];
const OVERLAYS: { key: Overlay; label: string; icon: LucideIcon }[] = [
  { key: "walls", label: "Tent walls", icon: Tent }, { key: "beams", label: "Light beams", icon: Sun }, { key: "studio", label: "Room lights", icon: LampCeiling }, { key: "slice", label: "Condition map", icon: ThermometerSun },
  { key: "airflow", label: "Airflow", icon: Wind }, { key: "sensing", label: "Sensor coverage", icon: Radio }, { key: "labels", label: "Labels", icon: Tag },
];

/** Picks what the slice shows and where it cuts, with its colour scale. */
function SliceLegend({ editor }: { editor: TentEditor }) {
  const unit = useLengthUnit();
  const { quantity, sliceHeight, layout, simulation } = editor, { ramp, digits, unit: symbol } = QUANTITIES[quantity];
  const slice = useMemo(() => sliceConditions(simulation, quantity, layout.tent, sliceHeight), [simulation, quantity, layout.tent, sliceHeight]);
  const outdoor = layout.environment === "outdoor";
  return <div className="gn-light-legend">
    <select aria-label="Condition to show" value={quantity} onChange={(event) => editor.setQuantity(event.target.value as Quantity)}>{quantityKeys.filter((key) => !outdoor || key === "ppfd" || (key === quantity)).map((key) => <option key={key} value={key}>{QUANTITIES[key].label}</option>)}</select>
    <label>Height {formatLength(sliceHeight, unit)}<input type="range" aria-label="Slice height" min={0.02} max={layout.tent[1] - 0.02} step={0.02} value={sliceHeight} onChange={(event) => editor.setSliceHeight(event.target.valueAsNumber)} /></label>
    {slice ? <>
      <i style={{ background: `linear-gradient(90deg, ${ramp.join(",")})` }} />
      <div><span>{slice.low.toFixed(digits)}</span><span>{slice.high.toFixed(digits)} {symbol}</span></div>
      <small>Average {slice.mean.toFixed(digits)}{quantity === "ppfd" || quantity === "dli" ? ` · Evenness ${Math.round(slice.uniformity * 100)}%` : ""}</small>
    </> : <small>{outdoor ? "Only light is simulated outdoors." : "Solving…"}</small>}
  </div>;
}

export function ViewportHud({ editor }: { editor: TentEditor }) {
  const outdoor = editor.layout.environment === "outdoor";
  return <>
    <div className="gn-view-tools">
      <div role="group" aria-label="Camera view">{VIEWS.map(({ preset, label }) => <button key={preset} onClick={() => editor.look(preset)}>{label}</button>)}</div>
      <div role="group" aria-label="Overlays">{OVERLAYS.filter(({ key }) => !(outdoor && (key === "walls" || key === "studio" || key === "airflow"))).map(({ key, label, icon: Icon }) => <button key={key} aria-label={label} title={label} aria-pressed={editor.overlays[key]} onClick={() => editor.toggleOverlay(key)}><Icon size={15} strokeWidth={1.8} /></button>)}</div>
    </div>
    {editor.overlays.slice && <SliceLegend editor={editor} />}
  </>;
}
