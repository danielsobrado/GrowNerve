import { Radio, Sun, Tag, Tent, ThermometerSun, Wind, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { formatLength, useLengthUnit } from "../../lib/units";
import { DESIGNER } from "../designerConfig";
import { lightMap } from "../photometry";
import { LIGHT_RAMP } from "../shaders/overlays";
import type { CameraPreset, Overlay, TentEditor } from "../tentEditor";

const VIEWS: { preset: CameraPreset; label: string }[] = [
  { preset: "perspective", label: "3D" }, { preset: "top", label: "Top" },
  { preset: "front", label: "Front" }, { preset: "side", label: "Side" },
];
const OVERLAYS: { key: Overlay; label: string; icon: LucideIcon }[] = [
  { key: "walls", label: "Tent walls", icon: Tent }, { key: "beams", label: "Light beams", icon: Sun }, { key: "lightMap", label: "Light map", icon: ThermometerSun },
  { key: "airflow", label: "Airflow", icon: Wind }, { key: "sensing", label: "Sensor coverage", icon: Radio }, { key: "labels", label: "Labels", icon: Tag },
];

function LightLegend({ editor }: { editor: TentEditor }) {
  const unit = useLengthUnit();
  const map = useMemo(() => lightMap(editor.layout), [editor.layout]);
  if (map.peak <= 0) return <div className="gn-light-legend"><strong>No running lights</strong><small>Add a fixture or raise its dimmer.</small></div>;
  return <div className="gn-light-legend">
    <strong>Direct light at {formatLength(DESIGNER.lightMap.height, unit)}</strong>
    <i style={{ background: `linear-gradient(90deg, ${LIGHT_RAMP.join(",")})` }} />
    <div><span>0</span><span>{map.absolute ? `${Math.round(map.peak)} µmol/m²/s` : "Peak"}</span></div>
    <small>{map.absolute ? `Average ${Math.round(map.mean)} · ` : "Set photon efficacy on every fixture for real values · "}Evenness {Math.round(map.uniformity * 100)}% · No reflections or shading</small>
  </div>;
}

export function ViewportHud({ editor }: { editor: TentEditor }) {
  const outdoor = editor.layout.environment === "outdoor";
  return <>
    <div className="gn-view-tools">
      <div role="group" aria-label="Camera view">{VIEWS.map(({ preset, label }) => <button key={preset} onClick={() => editor.look(preset)}>{label}</button>)}</div>
      <div role="group" aria-label="Overlays">{OVERLAYS.filter(({ key }) => !(outdoor && key === "walls")).map(({ key, label, icon: Icon }) => <button key={key} aria-label={label} title={label} aria-pressed={editor.overlays[key]} onClick={() => editor.toggleOverlay(key)}><Icon size={15} strokeWidth={1.8} /></button>)}</div>
    </div>
    {editor.overlays.lightMap && <LightLegend editor={editor} />}
  </>;
}
