import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FarmData } from "../../domain/model";
import { channelsFor, quantityOf } from "../live/links";
import { wateringHours, type HourStep } from "../planning/timeline";
import type { Quantity } from "../simulation/conditions";
import type { TentEditor } from "../tentEditor";
import { displayName, type TentLayout } from "../tentLayout";
import { Facts, NumberField } from "./fields";

type SeriesKey = "temperature" | "humidity" | "vpd" | "co2" | "power" | "driest";
const SERIES: Record<SeriesKey, { label: string; unit: string; digits: number; value: (step: HourStep) => number | undefined; measured?: Quantity }> = {
  temperature: { label: "Air temperature", unit: "°C", digits: 1, value: (step) => step.temperature, measured: "temperature" }, humidity: { label: "Relative humidity", unit: "%", digits: 0, value: (step) => step.humidity, measured: "humidity" },
  vpd: { label: "Vapour deficit", unit: "kPa", digits: 2, value: (step) => step.vpd }, co2: { label: "CO₂", unit: "ppm", digits: 0, value: (step) => step.co2, measured: "co2" },
  power: { label: "Power draw", unit: "W", digits: 0, value: (step) => step.power }, driest: { label: "Water in the driest pot", unit: "%", digits: 0, value: (step) => step.driest === undefined ? undefined : step.driest * 100 },
};
const DAY_MS = 86_400_000;

/** Average of the last day's good readings in each hour of the day, from every linked instrument. */
function measuredByHour(layout: TentLayout, data: FarmData, quantity: Quantity, now: number): (number | undefined)[] {
  const channels = new Map(layout.items.flatMap((item) => channelsFor(data, item)).filter((channel) => quantityOf(channel) === quantity).map((channel) => [channel.id, channel])), sums = Array.from({ length: 24 }, () => [0, 0]);
  for (const sample of data.measurements) {
    const channel = channels.get(sample.channel_id), at = Date.parse(sample.observed_at);
    if (!channel || sample.quality !== "good" || sample.unit !== channel.unit || !(at > now - DAY_MS && at <= now)) continue;
    const slot = sums[new Date(at).getHours()];
    slot[0] += sample.value; slot[1]++;
  }
  return sums.map(([sum, count]) => count ? sum / count : undefined);
}

function DayChart({ editor }: { editor: TentEditor }) {
  const { days: { result }, layout, farm } = editor, [key, setKey] = useState<SeriesKey>("temperature"), series = SERIES[key], whole = key === "driest";
  const measured = useMemo(() => series.measured ? measuredByHour(layout, farm.data, series.measured, Date.now()) : [], [layout, farm.data, series]);
  const points = useMemo(() => { const hours = result?.hours ?? [], last = hours.at(-1)?.day; return hours.filter((step) => whole || step.day === last).map((step) => ({ time: whole ? `Day ${step.day + 1}, ${step.hour}:00` : `${step.hour}:00`, Model: series.value(step), Measured: measured[step.hour] })); }, [result, series, measured, whole]);
  if (!result) return null;
  const shown = points.some((point) => point.Model !== undefined), format = (value: unknown) => `${Number(value).toFixed(series.digits)} ${series.unit}`;
  return <>
    <div className="gn-object-fields"><label>Show<select aria-label="Day chart" value={key} onChange={(event) => setKey(event.target.value as SeriesKey)}>{Object.entries(SERIES).map(([name, { label }]) => <option key={name} value={name}>{label}</option>)}</select><span /></label></div>
    {shown ? <div className="gn-day-chart" role="img" aria-label={`${series.label} over ${whole ? "the simulated days" : "a day"}`}><ResponsiveContainer width="100%" height="100%"><LineChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
      <CartesianGrid vertical={false} stroke="rgba(255,255,255,.08)" /><XAxis dataKey="time" tick={{ fontSize: 9, fill: "#8d988e" }} interval={whole ? 47 : 5} /><YAxis domain={["auto", "auto"]} tick={{ fontSize: 9, fill: "#8d988e" }} width={34} tickFormatter={(value: number) => value.toFixed(series.digits)} />
      <Tooltip formatter={format} contentStyle={{ background: "#141b17", border: "1px solid rgba(255,255,255,.12)", borderRadius: 8, fontSize: 11 }} />
      <Line dataKey="Model" type="monotone" stroke="#9be07f" strokeWidth={2} dot={false} isAnimationActive={false} />{measured.some((value) => value !== undefined) && <Line dataKey="Measured" type="monotone" stroke="#f2d15b" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />}
    </LineChart></ResponsiveContainer></div> : <p className="gn-object-keys">No plant here grows in a pot or bed.</p>}
    {measured.some((value) => value !== undefined) && <p className="gn-object-keys">Green is the model, yellow the linked instruments over the last 24 hours.</p>}
  </>;
}

export function DayPanel({ editor }: { editor: TentEditor }) {
  const { plan, changePlan, days, layout } = editor, name = (id: string) => { const item = layout.items.find((entry) => entry.id === id); return item ? displayName(item) : ""; };
  if (layout.environment === "outdoor") return <section><h3>A day in this space</h3><p className="gn-object-keys">Days are simulated for closed tents only. Outdoors, weather would decide the result.</p></section>;
  const { result } = days, percent = (share: number) => Math.round(share * 100);
  return <>
    <section>
      <h3>Schedule</h3>
      <div className="gn-object-fields">
        <NumberField label="Lights come on at" unit="h" min={0} max={23.5} step={0.5} value={plan.lightsOnHour} onChange={(lightsOnHour) => changePlan({ lightsOnHour })} />
        <NumberField label="Room day–night difference" unit="°C" min={0} max={30} step={0.5} value={plan.roomSwing} onChange={(roomSwing) => changePlan({ roomSwing })} />
        <NumberField label="Waterings a day" min={0} max={24} value={plan.waterings} onChange={(waterings) => changePlan({ waterings })} />
        <NumberField label="Water per plant each time" unit="mL" min={0} max={100000} step={10} value={plan.waterMl} onChange={(waterMl) => changePlan({ waterMl })} />
      </div>
      <p className="gn-object-keys">{plan.waterings ? `Watering at ${wateringHours(layout).map((hour) => `${hour}:00`).join(", ")}. ` : "No watering planned. "}Each lamp stays on for its own light hours.</p>
    </section>
    <section>
      <h3>A day in this space</h3>
      <p className="gn-object-keys" role="status">{days.error ? `Stopped: ${days.error}` : days.progress !== undefined || !result ? "Working through the days…" : "Simulated for this schedule."}</p>
      <DayChart editor={editor} />
      {result && <Facts rows={[["Electricity", `${result.kwhPerDay.toFixed(1)} kWh/day`], ["Water drunk by plants", `${result.litresPerDay.toFixed(1)} L/day`], ["Water drained away", `${result.runoffPerDay.toFixed(1)} L/day`]]} />}
      {result && result.unfed.length > 0 && <p className="gn-simulation-note">{result.unfed.length} plant{result.unfed.length === 1 ? " stands" : "s stand"} outside any container, so watering is not simulated for {result.unfed.length === 1 ? "it" : "them"}.</p>}
      {result && result.stores.length > 0 && <table className="gn-simulation-plants"><thead><tr><th>Pot or tank</th><th>Used</th><th>Water left</th></tr></thead><tbody>
        {result.stores.map((store) => <tr key={store.id}><td><button onClick={() => editor.select(store.id)}>{name(store.id)}</button></td><td>{store.use.toFixed(2)} L</td><td data-fit={store.kind === "medium" && store.low < 0.5 ? "high" : undefined}>{store.kind === "medium" ? `${percent(store.low)}–${percent(store.high)}%` : store.lasts ? `${store.lasts.toFixed(0)} days` : "—"}</td></tr>)}
      </tbody></table>}
      <p className="gn-object-keys">Pots start full and run for {Math.max(1, (result?.hours.at(-1)?.day ?? 0) + 1)} days; “water left” is the range over the last one. Below half, plants slow down. Evaporation from bare soil, and heat stored in equipment and water, are left out.</p>
    </section>
  </>;
}
