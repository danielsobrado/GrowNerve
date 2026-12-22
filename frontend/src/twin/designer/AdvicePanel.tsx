import { Bookmark, Check, Search, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Evaluation } from "../advice/evaluate";
import { planOf } from "../layoutExtras";
import { dropDesign, keepDesign, keptDesigns } from "../live/farmDesign";
import { yearlyCosts } from "../planning/costs";
import { useTask } from "../planning/usePlanning";
import type { TentEditor } from "../tentEditor";
import type { TentLayout } from "../tentLayout";
import { money } from "./money";

const share = (count: number, plants: number) => plants ? `${plants - count} of ${plants}` : "—";
const ROWS: [string, (result: Evaluation, layout: TentLayout) => string][] = [
  ["Plants with enough light", (result) => share(result.dim.length, result.plants)], ["Average daily light", (result) => `${result.light.toFixed(1)} mol/m²`], ["Plants in moving air", (result) => share(result.still.length, result.plants)],
  ["Plants at a good temperature", (result) => share(result.hot.length + result.cold.length, result.plants)], ["Plants never short of water", (result) => share(result.dry.length, result.plants)], ["Air temperature", (result) => `${result.temperature.toFixed(1)} °C`], ["Humidity", (result) => `${result.humidity.toFixed(0)}%${result.condensing ? ", condensing" : ""}`],
  ["Electricity", (result) => `${result.kwhPerDay.toFixed(1)} kWh/day`], ["Harvest", (result, layout) => `${yearlyCosts(layout, result.timeline).kilos.toFixed(1)} kg/year`],
  ["Cost", (result, layout) => { const { perKilo } = yearlyCosts(layout, result.timeline); return perKilo === undefined ? "Set prices" : `${money(perKilo, planOf(layout).currency)}/kg`; }],
];

function Improvements({ editor }: { editor: TentEditor }) {
  const { layout, settings } = editor, search = useTask<"advise">(), [asked, setAsked] = useState<TentLayout>(), current = asked === layout, report = current ? search.result : undefined;
  const find = () => { setAsked(layout); search.run({ task: "advise", layout, settings }); };
  return <section>
    <h3>Improvements</h3>
    <p className="gn-object-keys">Tries changes to lamps, fans, climate and watering, simulates each one, and lists only those that help.</p>
    {search.progress !== undefined ? <>
      <progress value={search.progress} aria-label="Improvement search" />
      <div className="gn-object-modes"><button onClick={search.clear}><X size={14} />Stop</button></div>
    </> : <div className="gn-object-modes"><button onClick={find}><Search size={14} />{report ? "Search again" : "Find improvements"}</button></div>}
    {search.error && <p className="gn-simulation-note">{search.error}</p>}
    {report && <p className="gn-object-keys" role="status">{report.advice.length ? `${report.advice.length} change${report.advice.length === 1 ? "" : "s"} would help. Each is measured on its own, so search again after using one.` : `Nothing tried would help much${report.tried ? ` (${report.tried} change${report.tried === 1 ? "" : "s"} simulated)` : ""}.`}</p>}
    {report?.advice.map((advice) => <article key={advice.id} className="gn-card-note">
      <strong>{advice.title}</strong>
      <ul>{advice.effects.map((effect) => <li key={effect}>{effect}</li>)}</ul>
      <div className="gn-object-modes"><button aria-label={`Use: ${advice.title}`} onClick={() => editor.commit(() => withFreshIds(advice.layout))}><Check size={14} />Use this</button></div>
    </article>)}
  </section>;
}

/** Objects added by the search carry working names; real ones must stay unique when advice is used twice. */
function withFreshIds(layout: TentLayout): TentLayout {
  return { ...layout, items: layout.items.map((item) => item.id.startsWith("advice-") ? { ...item, id: crypto.randomUUID() } : item) };
}

function Designs({ editor }: { editor: TentEditor }) {
  const { farm, layout, settings } = editor, kept = keptDesigns(farm.data, farm.facilityId).filter((entry) => entry.environment === "tent"), compare = useTask<"compare">(), [compared, setCompared] = useState<TentLayout[]>([]), [problem, setProblem] = useState<string>();
  const change = (mutator: ReturnType<typeof keepDesign>) => { setProblem(undefined); farm.update(mutator).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "The farm could not be saved.")); };
  const start = () => { const layouts = [{ ...layout, name: "This design" }, ...kept]; setCompared(layouts); compare.run({ task: "compare", layouts, settings }); };
  if (!farm.facilityId) return null;
  const { facilityId } = farm;
  return <section>
    <h3>Compare designs</h3>
    <p className="gn-object-keys">Keep a copy of this design, change it, then compare. Copies are stored under the layout’s name.</p>
    <div className="gn-object-modes"><button onClick={() => change(keepDesign(facilityId, layout))}><Bookmark size={14} />Keep “{layout.name}”</button>{kept.length > 0 && <button disabled={compare.progress !== undefined} onClick={start}>Compare</button>}</div>
    {problem && <p className="gn-simulation-note">{problem}</p>}
    {kept.map((entry) => <p key={entry.name} className="gn-kept-design"><button className="gn-object-link" onClick={() => editor.replace(entry)}>Open {entry.name}</button><button className="gn-object-link" aria-label={`Delete the kept design ${entry.name}`} onClick={() => change(dropDesign(facilityId, entry.name))}><Trash2 size={13} /></button></p>)}
    {compare.progress !== undefined && <progress value={compare.progress} aria-label="Design comparison" />}
    {compare.error && <p className="gn-simulation-note">{compare.error}</p>}
    {compare.result && <div className="gn-compare"><table className="gn-simulation-plants"><thead><tr><th />{compared.map((entry, index) => <th key={index}>{entry.name}</th>)}</tr></thead><tbody>{ROWS.map(([label, value]) => <tr key={label}><td>{label}</td>{compare.result!.map((result, index) => <td key={index}>{value(result, compared[index])}</td>)}</tr>)}</tbody></table></div>}
  </section>;
}

export function AdvicePanel({ editor }: { editor: TentEditor }) {
  if (editor.layout.environment === "outdoor") return <section><h3>Improvements</h3><p className="gn-object-keys">Improvements are found by simulating light, air and water in a closed tent, so they are not available for an outdoor plot.</p></section>;
  return <><Improvements editor={editor} /><Designs editor={editor} /></>;
}
