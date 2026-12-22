import { CalendarDays, Download, PackagePlus, Sprout } from "lucide-react";
import { useMemo, useState } from "react";
import { cropFor } from "../cropCatalog";
import { planGrows, stockSupplies } from "../live/farmDesign";
import { calendarFile, cropCalendar } from "../planning/calendar";
import { yearlyCosts } from "../planning/costs";
import { shoppingCsv, shoppingList } from "../planning/shopping";
import type { TentEditor } from "../tentEditor";
import { Facts, NumberField, saveFile } from "./fields";
import { money } from "./money";

const PRICE_LIMIT = 1e7;
const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const LIMITS = { growth: "from simulated growth", typical: "at the crop’s usual best", none: "ordinary yield" };

export function PlanPanel({ editor }: { editor: TentEditor }) {
  const { layout, plan, changePlan, farm, days } = editor, [note, setNote] = useState<string>(), start = plan.startDate || today(), timeline = layout.environment === "tent" ? days.result : undefined;
  const dates = useMemo(() => cropCalendar(layout, start), [layout, start]), lines = useMemo(() => shoppingList(layout), [layout]), costs = useMemo(() => yearlyCosts(layout, timeline), [layout, timeline]);
  const cash = (amount: number) => money(amount, plan.currency), save = (mutator: ReturnType<typeof planGrows>, done: string) => { farm.update(mutator).then(() => setNote(done)).catch((error: unknown) => setNote(error instanceof Error ? error.message : "The farm could not be saved.")); };
  const thirsty = Object.values(timeline?.plants ?? {}).some((plant) => plant.vigour < 0.9);
  const { facilityId } = farm, crops = [...new Set(costs.harvests.map(({ item }) => item.kind))].map((kind) => { const group = costs.harvests.filter(({ item }) => item.kind === kind); return { kind, name: cropFor(kind)!.name, plants: group.length, each: group.reduce((sum, harvest) => sum + harvest.perCycle, 0) / group.length, year: group.reduce((sum, harvest) => sum + harvest.perYear, 0), limit: group[0].limit, tree: "bearingYears" in group[0].plan }; });
  if (!layout.items.length) return <section><h3>Grow plan</h3><p className="gn-object-keys">Place plants and equipment first. The plan is worked out from the layout.</p></section>;
  return <>
    <section>
      <h3>Calendar</h3>
      <div className="gn-object-fields"><label>Start<input aria-label="Start date" type="date" value={start} onChange={(event) => { if (event.target.value) changePlan({ startDate: event.target.value }); }} /><span /></label></div>
      {dates.map((entry) => <div key={entry.kind} className="gn-crop-dates"><strong>{entry.plants} × {entry.name}</strong><Facts rows={[[entry.harvestTo ? "Sow" : "Plant", shortDate(entry.sow)], ...(entry.transplant ? [["Transplant", shortDate(entry.transplant)] as [string, string]] : []), [entry.harvestTo ? "Harvest" : "First harvest", entry.harvestTo ? `${shortDate(entry.harvestFrom)} – ${shortDate(entry.harvestTo)}` : `about ${entry.harvestFrom.slice(0, 4)}`], ...(entry.sowNext ? [["Sow the next batch", shortDate(entry.sowNext)] as [string, string]] : [])]} /></div>)}
      {dates.length > 0 ? <div className="gn-object-modes">
        <button onClick={() => saveFile("grow-calendar.ics", "text/calendar;charset=utf-8", calendarFile(dates))}><CalendarDays size={14} />Calendar file</button>
        {facilityId && <button disabled={!layout.zoneId} title={layout.zoneId ? undefined : "Choose the farm zone in the Live tab first"} onClick={() => save(planGrows(facilityId, layout.zoneId!, layout, start), "Planned cycles are in Grow cycles.")}><Sprout size={14} />Add to grow cycles</button>}
      </div> : <p className="gn-object-keys">No plants placed yet.</p>}
      {dates.length > 0 && !layout.zoneId && <p className="gn-object-keys">Choose this space’s farm zone in the Live tab to add these to your grow cycles.</p>}
      <p className="gn-object-keys">Typical times for each crop. Yours will shift with variety, light and temperature.</p>
    </section>
    {crops.length > 0 && <section>
      <h3>Expected harvest</h3>
      <table className="gn-simulation-plants"><thead><tr><th>Crop</th><th>Each plant</th><th>All, a year</th></tr></thead><tbody>{crops.map((crop) => <tr key={crop.kind}><td>{crop.plants} × {crop.name}<small>{LIMITS[crop.limit]}{crop.tree ? ", once bearing" : ""}</small></td><td>{crop.each < 1 ? `${Math.round(crop.each * 1000)} g` : `${crop.each.toFixed(1)} kg`}</td><td>{crop.year.toFixed(1)} kg</td></tr>)}</tbody></table>
      {thirsty && <p className="gn-simulation-note">Plants run short of water on the present schedule, which holds the harvest back. Change it in the Day tab, or let Advice find one.</p>}
      <p className="gn-object-keys">An estimate, not a promise: growth comes from simulated light and water, and never exceeds what the crop usually gives. Pests, disease, pollination and nutrition are left out.</p>
    </section>}
    <section>
      <h3>Yearly cost</h3>
      <div className="gn-object-fields">
        <label>Currency<input aria-label="Currency" type="text" maxLength={3} key={plan.currency} defaultValue={plan.currency} onBlur={(event) => { const currency = event.target.value.trim().toUpperCase(); if (/^[A-Z]{3}$/.test(currency)) changePlan({ currency }); else event.target.value = plan.currency; }} /><span /></label>
        <NumberField label="Electricity, per kWh" min={0} max={PRICE_LIMIT} step={0.001} value={plan.electricityPrice} onChange={(electricityPrice) => changePlan({ electricityPrice })} />
        <NumberField label="Water, per m³" min={0} max={PRICE_LIMIT} step={0.01} value={plan.waterPrice} onChange={(waterPrice) => changePlan({ waterPrice })} />
        <NumberField label="Equipment lasts" unit="y" min={0.5} max={50} step={0.5} value={plan.lifetimeYears} onChange={(lifetimeYears) => changePlan({ lifetimeYears })} />
        <NumberField label="Nutrients and other, a year" min={0} max={PRICE_LIMIT} value={plan.otherYearlyCost} onChange={(otherYearlyCost) => changePlan({ otherYearlyCost })} />
      </div>
      <Facts rows={[["Electricity", cash(costs.electricity)], ["Water", cash(costs.water)], ["Equipment", cash(costs.equipment)], ["Seeds and medium", cash(costs.supplies)], ["Other", cash(costs.other)], ["Total a year", <strong key="total">{cash(costs.total)}</strong>], ["Per kilo", <strong key="kilo">{costs.perKilo === undefined ? "—" : cash(costs.perKilo)}</strong>]]} />
      {(costs.missing.length > 0 || costs.unpriced > 0) && <p className="gn-simulation-note">Too low as it stands: {[...costs.missing.map((name) => `no ${name} price`), ...(costs.unpriced ? [`${costs.unpriced} shopping item${costs.unpriced === 1 ? " has" : "s have"} no price`] : [])].join(", ")}.</p>}
      {layout.environment === "outdoor" && <p className="gn-object-keys">Outdoors, electricity and water are not simulated.</p>}
    </section>
    <section>
      <h3>Shopping list</h3>
      <table className="gn-simulation-plants gn-shopping"><thead><tr><th>Item</th><th>Buy</th><th>Price each</th></tr></thead><tbody>{lines.map((line) => <tr key={line.key}><td>{line.name}{line.owned > 0 && <small>{line.owned} owned</small>}</td><td>{line.buy} {line.unit}</td><td><input key={line.price} aria-label={`Price of ${line.name}`} type="number" min={0} max={PRICE_LIMIT} step={0.01} defaultValue={line.price || ""} placeholder="0" onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => { const price = event.target.value === "" ? 0 : event.target.valueAsNumber; if (Number.isFinite(price) && price >= 0 && price <= PRICE_LIMIT && price !== line.price) changePlan({ prices: { ...plan.prices, [line.key]: price } }); }} /></td></tr>)}</tbody></table>
      <Facts rows={[["To buy now", cash(lines.reduce((sum, line) => sum + line.total, 0))]]} />
      <div className="gn-object-modes">
        <button onClick={() => saveFile("shopping-list.csv", "text/csv;charset=utf-8", shoppingCsv(lines, plan.currency))}><Download size={14} />Spreadsheet</button>
        {facilityId && lines.some((line) => line.group !== "Equipment") && <button onClick={() => save(stockSupplies(facilityId, lines), "Seeds and medium are in Inventory, with nothing in stock.")}><PackagePlus size={14} />Add supplies to inventory</button>}
      </div>
      <p className="gn-object-keys">Objects linked to a farm device count as owned. Pipes, cables and fixings are not listed.</p>
    </section>
    {note && <p className="gn-simulation-note" role="status">{note}</p>}
  </>;
}
