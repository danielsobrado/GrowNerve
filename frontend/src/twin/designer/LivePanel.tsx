import { Link2, RotateCcw, Unlink } from "lucide-react";
import { useMemo, useState } from "react";
import { formatRelative } from "../../components/Status";
import { DeviceControl } from "../../screens/DeviceControl";
import { definitionFor } from "../componentCatalog";
import { compareSensors, fitCalibration, type Fit } from "../live/compare";
import { linkTargets, liveReadings } from "../live/links";
import { PLANNING } from "../planning/config";
import { formatQuantity, QUANTITIES } from "../simulation/conditions";
import { SIMULATION } from "../simulation/config";
import type { TentEditor } from "../tentEditor";
import type { LayoutItem } from "../tentLayout";
import { Facts } from "./fields";

const times = (value: number) => `× ${value.toFixed(2)}`;

/** Which farm record the selected object stands for, what it reports, and its control. */
export function LinkSection({ editor, item }: { editor: TentEditor; item: LayoutItem }) {
  const { farm, simulation } = editor, targets = useMemo(() => linkTargets(farm.data, item.kind), [farm.data, item.kind]);
  const { link } = item, known = link && targets.some((target) => target.type === link.type && target.id === link.id);
  if (!targets.length && !link) return null;
  const device = link?.type === "device" ? farm.data.devices.find((entry) => entry.id === link.id) : undefined, position = link?.type === "plant_position" ? farm.data.plant_positions.find((entry) => entry.id === link.id) : undefined;
  const commands = device && definitionFor(item.kind)?.category !== "sensor" ? farm.data.channels.filter((channel) => channel.device_id === device.id && channel.kind === "command") : [];
  const readings = link ? liveReadings(farm.data, farm.latest, item, simulation) : [];
  return <section>
    <h3>Farm link</h3>
    <div className="gn-object-fields"><label>Stands for<select aria-label="Stands for" value={link ? `${link.type}/${link.id}` : ""} onChange={(event) => { const target = targets.find((entry) => `${entry.type}/${entry.id}` === event.target.value); editor.link(item.id, target && { type: target.type, id: target.id }); }}>
      <option value="">Nothing yet</option>{link && !known && <option value={`${link.type}/${link.id}`}>Removed from the farm</option>}{targets.map((target) => <option key={`${target.type}/${target.id}`} value={`${target.type}/${target.id}`}>{target.name}</option>)}
    </select><span /></label></div>
    {device && <Facts rows={[["Device", device.online ? device.state === undefined ? "Online" : device.state ? `Running${device.output_percent === undefined ? "" : `, ${Math.round(device.output_percent)}%`}` : "Stopped" : "Offline"]]} />}
    {position && <Facts rows={[["Plant", position.occupied ? position.health === "normal" ? "Healthy" : position.health === "attention" ? "Needs attention" : "Not inspected" : "Empty position"]]} />}
    {readings.length > 0 && <Facts rows={readings.map((reading) => [reading.label, <span key={reading.channelId} className="gn-live-value" data-stale={!reading.fresh || undefined}>{reading.text}<small>{reading.quantity && reading.simulated !== undefined ? `model ${formatQuantity(reading.quantity, reading.simulated)} · ` : ""}{formatRelative(reading.observedAt)}</small></span>])} />}
    {device && commands.map((channel) => <DeviceControl key={channel.id} device={device} channel={channel} runtimeMode={farm.runtimeMode} label={`${channel.name} output`} onCommand={farm.command} />)}
  </section>;
}

function Correction({ editor, fit, onClose }: { editor: TentEditor; fit: Fit; onClose: () => void }) {
  const { calibration } = fit, unexplained = fit.climate === "unexplained", usable = fit.light || fit.climate === "explained";
  return <div className="gn-card-note">
    <Facts rows={[...(fit.light ? [["Lamp output", times(calibration.light)] as [string, string]] : []), ...(fit.climate === "explained" ? [["Air leaking in", times(calibration.leakage)], ["Heat lost through the walls", times(calibration.wallLoss)], ["Typical climate error", `${fit.before.toFixed(1)} → ${fit.after.toFixed(1)} tolerances`]] as [string, string][] : [])]} />
    {unexplained && <p>Leaks and wall losses do not explain the climate readings, so those are left alone. Check the room temperature, humidity and CO₂ in the Design tab, whether the lights match, and the sensors themselves.</p>}
    {fit.climate === "explained" && <p className="gn-object-keys">One tolerance is {PLANNING.compare.tolerance.temperature} °C, {PLANNING.compare.tolerance.humidity} % humidity or {PLANNING.compare.tolerance.co2} ppm.</p>}
    <div className="gn-object-modes">{usable && <button onClick={() => { editor.commit((current) => ({ ...current, calibration })); onClose(); }}>Use these corrections</button>}<button onClick={onClose}>{usable ? "Cancel" : "Close"}</button></div>
  </div>;
}

export function LivePanel({ editor }: { editor: TentEditor }) {
  const { farm, layout, running, simulation } = editor, [fit, setFit] = useState<Fit | "none">();
  const linked = layout.items.filter((item) => item.link).length, linkable = layout.items.filter((item) => item.link || linkTargets(farm.data, item.kind).length).length;
  const comparisons = useMemo(() => compareSensors(running, farm.data, simulation), [running, farm.data, simulation]);
  const { calibration } = layout, ready = !simulation.running && comparisons.length > 0;
  return <>
    <section>
      <h3>Real farm</h3>
      <div className="gn-object-fields"><label>This space is<select aria-label="Farm zone of this layout" value={layout.zoneId ?? ""} onChange={(event) => { const zoneId = event.target.value; editor.commit((current) => { const next = { ...current, zoneId }; if (!zoneId) delete (next as { zoneId?: string }).zoneId; return next; }); }}><option value="">Not chosen</option>{farm.data.zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</select><span /></label></div>
      <p className="gn-object-keys">{linkable ? `${linked} of ${linkable} objects that could be linked stand for real equipment.` : "No placed object matches a device, tank or plant position of this farm yet."} Select an object to change its link.</p>
      <div className="gn-object-modes">
        <button disabled={linked === linkable} onClick={editor.linkMatching}><Link2 size={14} />Link matching</button>
        <button aria-pressed={editor.following} disabled={!linked} onClick={() => editor.setFollowing(!editor.following)}>Follow real settings</button>
      </div>
      <p className="gn-object-keys">{editor.following ? "Lamps, fans and tanks run at what their devices report, in the view and in the simulation." : "The simulation uses the designed settings. Follow the real ones before comparing with readings."}</p>
    </section>
    <section>
      <h3>Readings against the model</h3>
      {comparisons.length ? <table className="gn-simulation-plants"><thead><tr><th>Instrument</th><th>Measured</th><th>Model</th></tr></thead><tbody>
        {comparisons.map((entry) => <tr key={`${entry.item.id}/${entry.channelId}`}><td><button onClick={() => editor.select(entry.item.id)}>{entry.name}</button><small>{QUANTITIES[entry.quantity].label}</small></td><td>{formatQuantity(entry.quantity, entry.measured)}</td><td>{formatQuantity(entry.quantity, entry.simulated)}</td></tr>)}
      </tbody></table> : <p className="gn-object-keys">Place a temperature, humidity, CO₂ or light sensor and link it to a device with good readings from the last {PLANNING.compare.windowMinutes} minutes.</p>}
      {comparisons.length > 0 && <>
        <p className="gn-object-keys">Measured values are averages of the last {PLANNING.compare.windowMinutes} minutes. The model shows settled conditions with lights {editor.settings.lightsOn ? "on" : "off"} and a room at {editor.settings.roomTemperature} °C, so set those to match first.</p>
        {!fit && <div className="gn-object-modes"><button disabled={!ready} onClick={() => setFit(fitCalibration(running, editor.settings, simulation, comparisons) ?? "none")}>Correct the model</button></div>}
        {fit === "none" ? <p className="gn-simulation-note">These readings cannot correct the model.</p> : fit && <Correction editor={editor} fit={fit} onClose={() => setFit(undefined)} />}
      </>}
      {calibration && <>
        <Facts rows={[["Lamp output", times(calibration.light)], ["Air leaking in", times(calibration.leakage)], ["Heat lost through the walls", times(calibration.wallLoss)], ["Corrected", formatRelative(calibration.fittedAt)]]} />
        <div className="gn-object-modes"><button onClick={() => editor.commit((current) => { const next = { ...current }; delete next.calibration; return next; })}><RotateCcw size={14} />Remove corrections</button></div>
      </>}
      <p className="gn-object-keys">Uncorrected, the model assumes {SIMULATION.climate.leakage} air changes an hour through leaks and {SIMULATION.climate.wallHeatTransfer} W/m²K through the walls.</p>
    </section>
    {farm.state === "local" && farm.problem && <section><p className="gn-simulation-note"><Unlink size={12} /> Saved in this browser only. {farm.problem}</p><div className="gn-object-modes"><button onClick={farm.retry}>Try again</button></div></section>}
  </>;
}
