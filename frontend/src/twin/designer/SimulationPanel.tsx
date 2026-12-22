import { useMemo } from "react";
import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { conditionAt, cropFit, formatQuantity, readingsFor, type CropFit } from "../simulation/conditions";
import { relativeHumidity, vapourDeficit } from "../simulation/climate";
import { SIMULATION, type SimulationSettings } from "../simulation/config";
import { sunAt } from "../simulation/sun";
import { simulationProgress } from "../simulation/useSimulation";
import type { TentEditor } from "../tentEditor";
import { displayName, type LayoutItem } from "../tentLayout";

const percent = (value: number) => `${Math.round(value * 100)}%`;

function SettingField({ label, unit, value, min, max, step = 1, onChange }: { label: string; unit: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return <label>{label}<input key={value} aria-label={label} type="number" min={min} max={max} step={step} defaultValue={value} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => {
    const next = event.currentTarget.valueAsNumber;
    if (Number.isFinite(next) && next >= min && next <= max) { if (next !== value) onChange(next); } else event.currentTarget.value = String(value);
  }} /><span>{unit}</span></label>;
}

function Surroundings({ editor }: { editor: TentEditor }) {
  const { settings, changeSettings } = editor;
  const field = (key: Exclude<keyof SimulationSettings, "lightsOn">) => ({ value: settings[key], onChange: (value: number) => changeSettings({ [key]: value }) });
  if (editor.layout.environment === "outdoor") {
    const sun = sunAt(settings.hour, settings.latitude, settings.dayOfYear);
    return <div className="gn-object-fields">
      <label>Solar time<input aria-label="Solar time" type="range" min={0} max={24} step={0.25} value={settings.hour} onChange={(event) => changeSettings({ hour: event.target.valueAsNumber })} /><span>{settings.hour.toFixed(0)}h</span></label>
      <SettingField label="Latitude" unit="°" min={-66} max={66} {...field("latitude")} />
      <SettingField label="Day of year" unit="" min={1} max={365} {...field("dayOfYear")} />
      <p className="gn-object-keys">Clear sky, sun {sun.elevation > 0 ? `${Math.round(sun.elevation)}° above the horizon` : "below the horizon"}. The back of the plot faces north.</p>
    </div>;
  }
  return <div className="gn-object-fields">
    <SettingField label="Room temperature" unit="°C" min={-10} max={45} step={0.5} {...field("roomTemperature")} />
    <SettingField label="Room humidity" unit="%" min={5} max={95} {...field("roomHumidity")} />
    <SettingField label="Room CO₂" unit="ppm" min={300} max={3000} step={10} {...field("roomCo2")} />
  </div>;
}

/** Plain statements about the result, most limiting first. */
function findings(editor: TentEditor): string[] {
  const { simulation: { light, air }, layout } = editor, notes: string[] = [];
  if (air) {
    if (air.balance.condensing) notes.push("Water condenses inside: more vapour is released than ventilation removes. Add an exhaust fan or raise its speed.");
    if (air.balance.air.co2 < editor.settings.roomCo2 * 0.85) notes.push("Plants draw CO₂ down faster than fresh air replaces it.");
    if (air.balance.air.temperature > editor.settings.roomTemperature + 6) notes.push("Equipment heats the tent well above the room. More air exchange would lower it.");
    const slow = Object.values(air.plants).filter((plant) => plant.speed < SIMULATION.air.stillSpeed).length;
    if (slow) notes.push(`${slow} of ${Object.keys(air.plants).length} plants stand in nearly still air.`);
  }
  if (light && light.emitted > 0) {
    const fits = layout.items.map((item) => ({ item, fit: cropFit(editor.simulation, item) })), names = (match: (fit: CropFit) => boolean) => [...new Set(fits.filter(({ fit }) => match(fit)).map(({ item }) => displayName(item)))].join(", ");
    const dim = layout.environment === "tent" ? names((fit) => fit.light === "low") : "", cold = names((fit) => fit.temperature === "low"), hot = names((fit) => fit.temperature === "high");
    if (dim) notes.push(`Less daily light than the crop guide suggests: ${dim}.`);
    if (cold) notes.push(`Cooler than the crop guide suggests: ${cold}.`);
    if (hot) notes.push(`Warmer than the crop guide suggests: ${hot}.`);
  }
  if (light && light.emitted > 0 && light.assumedFixtures) notes.push(`${light.assumedFixtures} fixture${light.assumedFixtures === 1 ? " has" : "s have"} no photon efficacy, so ${SIMULATION.light.assumedEfficacy} µmol/J is assumed.`);
  if (layout.environment === "outdoor") notes.push("Air and climate are solved for closed tents only.");
  return notes;
}

/** Simulated totals for the whole space, with the surroundings they depend on. */
export function SimulationSection({ editor }: { editor: TentEditor }) {
  const { simulation, layout, select } = editor, { light, air } = simulation;
  const plants = useMemo(() => layout.items.filter((item) => definitionFor(item.kind)?.category === "plant").map((item) => ({ item, light: conditionAt(simulation, "ppfd", [item.position[0], item.position[1] + item.size[1], item.position[2]]), climate: air?.plants[item.id], fit: cropFit(simulation, item) })), [layout, simulation, air]);
  const inside = air?.balance.air;
  return <section className="gn-simulation">
    <h3>Simulation</h3>
    <div className="gn-object-modes" role="group" aria-label="Light phase">
      <button aria-pressed={editor.settings.lightsOn} onClick={() => editor.changeSettings({ lightsOn: true })}>Lights on</button>
      <button aria-pressed={!editor.settings.lightsOn} onClick={() => editor.changeSettings({ lightsOn: false })}>Lights off</button>
    </div>
    <Surroundings editor={editor} />
    <p className="gn-object-keys" role="status">{simulation.error ? `Simulation stopped: ${simulation.error}` : simulation.running ? `Solving… ${percent(simulationProgress(simulation))}` : light ? "Solved for this layout." : "Waiting for the first run."}</p>
    {simulation.running && <progress value={simulationProgress(simulation)} aria-label="Simulation progress" />}
    <dl className="gn-object-summary">
      {inside && <>
        <div><dt>Air temperature</dt><dd>{formatQuantity("temperature", inside.temperature)}</dd></div>
        <div><dt>Relative humidity</dt><dd>{formatQuantity("humidity", relativeHumidity(inside.temperature, inside.vapour))}</dd></div>
        <div><dt>Vapour deficit</dt><dd>{formatQuantity("vpd", vapourDeficit(inside.temperature, inside.vapour))}</dd></div>
        <div><dt>CO₂</dt><dd>{formatQuantity("co2", inside.co2)}</dd></div>
        <div><dt>Mean air speed</dt><dd>{formatQuantity("speed", air.meanSpeed)}</dd></div>
        <div><dt>Air slower than {SIMULATION.air.stillSpeed} m/s</dt><dd>{percent(air.stillShare)}</dd></div>
        <div><dt>Air changes per hour</dt><dd>{air.airChangesPerHour.toFixed(1)}</dd></div>
        <div><dt>Water used by plants</dt><dd>{Math.round(air.balance.transpiration)} g/h</dd></div>
      </>}
      {light && light.emitted > 0 && <>
        <div><dt>Light caught by plants</dt><dd>{percent(light.balance.plants)}</dd></div>
        <div><dt>Lost to equipment</dt><dd>{percent(light.balance.equipment)}</dd></div>
        <div><dt>Lost to {layout.environment === "tent" ? "lining and floor" : "the ground"}</dt><dd>{percent(light.balance.surfaces)}</dd></div>
      </>}
    </dl>
    {findings(editor).map((note) => <p key={note} className="gn-simulation-note">{note}</p>)}
    {plants.length > 0 && <table className="gn-simulation-plants"><thead><tr><th>Plant</th><th>PPFD</th><th>Air</th><th>Leaf</th></tr></thead><tbody>
      {plants.map(({ item, light: ppfd, climate, fit }) => <tr key={item.id}><td><button onClick={() => select(item.id)}>{displayName(item)}</button></td><td data-fit={fit.light}>{ppfd?.toFixed(0) ?? "—"}</td><td>{climate ? climate.speed.toFixed(2) : "—"}</td><td data-fit={fit.temperature}>{climate ? `${climate.leafTemperature.toFixed(1)}°` : "—"}</td></tr>)}
    </tbody></table>}
    <p className="gn-object-keys">A model, not a measurement. Light is traced with reflections and shading. Air is solved on a coarse grid, and climate is the steady state after conditions settle.</p>
  </section>;
}

/** Conditions at the selected plant or instrument. */
export function ItemConditions({ editor, item }: { editor: TentEditor; item: LayoutItem }) {
  const readings = readingsFor(editor.simulation, editor.layout, item), guide = cropFor(item.kind)?.guide;
  if (!readings.length && !guide) return null;
  return <section>
    <h3>{definitionFor(item.kind)?.category === "plant" ? "Simulated conditions" : "Simulated reading"}</h3>
    <dl className="gn-object-summary">{readings.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {guide && <p className="gn-object-keys">Crop guide: at least {guide.dli[0]} mol/m²/day of light, better at {guide.dli[1]}, and air at {guide.temperature[0]}–{guide.temperature[1]} °C. {guide.published ? "Light values follow a university extension table; temperatures are typical ranges." : "Typical ranges, not cultivar data."}</p>}
  </section>;
}
