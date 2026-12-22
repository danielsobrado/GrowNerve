import { definitionFor, isExhaust, isLamp } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { layoutOverlaps } from "../layoutInspection";
import { planOf } from "../layoutExtras";
import { PLANNING } from "../planning/config";
import { simulateDays, type Timeline } from "../planning/timeline";
import { waterStores } from "../planning/water";
import type { SimulationSettings } from "../simulation/config";
import { addItem, defaultProps, displayName, updateItem, type LayoutItem, type PropValue, type TentLayout, type Vec3 } from "../tentLayout";
import { evaluate, penalty, plantLight, solve, type Evaluation, type Solved } from "./evaluate";

export interface Advice { id: string; title: string; effects: string[]; layout: TentLayout; gain: number }
export interface AdviceReport { current: Evaluation; advice: Advice[]; tried: number }
interface Candidate { title: string; layout: TentLayout; /** The change leaves the light as it was, so it need not be traced again. */ sameLight?: boolean }

const CIRCULATION = new Set(["fan_clip", "fan_tower", "fan_wall", "fan_pedestal"]);
const ROTATION_STEP = 45;
const withProps = (layout: TentLayout, item: LayoutItem, props: Record<string, PropValue>) => updateItem(layout, { ...item, props: { ...item.props, ...props } });

/** Changes that are not possible, such as a lamp lowered into a plant, are dropped. */
function attempt(title: string, layout: TentLayout, change: (layout: TentLayout) => TentLayout): Candidate[] {
  try { const next = change(layout); return layoutOverlaps(next).length > layoutOverlaps(layout).length ? [] : [{ title, layout: next }]; } catch { return []; }
}
function additions(layout: TentLayout, kind: string, id: string, title: string, props: Record<string, PropValue>, position?: Vec3): Candidate[] {
  return attempt(title, layout, (current) => { const next = addItem(current, kind, id), item = next.items.find((entry) => entry.id === id)!; return updateItem(next, { ...item, ...(position ? { position } : {}), props: { ...defaultProps(kind), ...props } }); });
}

function lightChanges(layout: TentLayout, now: Evaluation, { light }: Solved): Candidate[] {
  const lamps = layout.items.filter((item) => isLamp(item.kind)), plants = layout.items.filter((item) => cropFor(item.kind)), { dimmerSteps, lampDrops, brightMargin } = PLANNING.advice;
  const all = (props: (lamp: LayoutItem) => Record<string, PropValue>) => (current: TentLayout) => lamps.reduce((next, lamp) => withProps(next, lamp, props(lamp)), current);
  if (now.dim.length) {
    if (!lamps.length) return additions(layout, "led_panel", "advice-lamp", "Add an LED panel over the plants", {});
    const brightest = Math.max(...lamps.map((lamp) => Number(lamp.props.output))), hours = Math.max(...lamps.map((lamp) => Number(lamp.props.photoperiod)));
    return [
      ...dimmerSteps.filter((step) => brightest + step <= 100).flatMap((step) => attempt(`Raise the lamps by ${step} points on the dimmer`, layout, all((lamp) => ({ output: Math.min(100, Number(lamp.props.output) + step) })))),
      ...(brightest < 100 && !dimmerSteps.includes(100 - brightest) ? attempt("Run the lamps at full output", layout, all(() => ({ output: 100 }))) : []),
      ...(hours < 18 ? attempt("Light the plants for 18 hours a day", layout, all(() => ({ photoperiod: 18 }))) : []),
      ...lampDrops.flatMap((drop) => attempt(`Lower the lamps by ${Math.round(drop * 100)} cm`, layout, (current) => lamps.reduce((next, lamp) => updateItem(next, { ...lamp, free: true, position: [lamp.position[0], lamp.position[1] - drop, lamp.position[2]] }), current))),
      ...additions(layout, "led_panel", "advice-lamp", "Add another LED panel", {}),
    ];
  }
  // Every plant well above its good level: the extra light only costs power.
  const surplus = plants.length ? Math.min(...plants.map((item) => plantLight(light, item) / cropFor(item.kind)!.guide.dli[1])) : 0;
  return surplus > brightMargin && lamps.length ? attempt(`Dim the lamps to ${Math.round(100 / surplus)}% of their present output`, layout, all((lamp) => ({ output: Math.max(1, Math.round(Number(lamp.props.output) / surplus)) }))) : [];
}

function airChanges(layout: TentLayout, now: Evaluation): Candidate[] {
  if (!now.still.length) return [];
  const calm = layout.items.filter((item) => now.still.includes(item.id)), centre = [0, 2].map((axis) => calm.reduce((sum, item) => sum + item.position[axis], 0) / calm.length), fans = layout.items.filter((item) => CIRCULATION.has(item.kind));
  const facing = (item: LayoutItem) => { const angle = Math.atan2(centre[0] - item.position[0], centre[1] - item.position[2]) * 180 / Math.PI; return ((Math.round(angle / ROTATION_STEP) * ROTATION_STEP) % 360 + 360) % 360; };
  const canopy = calm.reduce((sum, item) => sum + item.position[1] + item.size[1] * 0.6, 0) / calm.length, half = layout.tent[0] / 2;
  return [
    ...fans.flatMap((fan) => [
      ...(facing(fan) !== fan.rotation && fan.kind !== "fan_wall" ? attempt(`Turn ${displayName(fan)} towards the still plants`, layout, (current) => updateItem(current, { ...fan, rotation: facing(fan) })) : []),
      ...(Number(fan.props.speed) < 100 ? attempt(`Run ${displayName(fan)} at full speed`, layout, (current) => withProps(current, fan, { speed: 100 })) : []),
      ...(facing(fan) !== fan.rotation && fan.kind !== "fan_wall" && Number(fan.props.speed) < 100 ? attempt(`Turn ${displayName(fan)} towards the still plants at full speed`, layout, (current) => updateItem(current, { ...fan, rotation: facing(fan), props: { ...fan.props, speed: 100 } })) : []),
    ]),
    ...[-1, 1].flatMap((side) => attempt(`Add a clip fan on the ${side < 0 ? "left" : "right"} at canopy height`, layout, (current) => {
      const next = addItem(current, "fan_clip", "advice-fan"), fan = next.items.find((item) => item.id === "advice-fan")!;
      return updateItem(next, { ...fan, free: true, position: [side * (half - 0.15), Math.max(0, canopy - 0.3), centre[1]], rotation: side < 0 ? 90 : 270 });
    })),
    ...additions(layout, "fan_ceiling", "advice-fan", "Add a ceiling mixing fan", {}),
  ];
}

function climateChanges(layout: TentLayout, now: Evaluation, settings: SimulationSettings): Candidate[] {
  const exhausts = layout.items.filter((item) => isExhaust(item.kind)), stuffy = now.condensing || now.hot.length > 0 || now.co2 < settings.roomCo2 * 0.85, result: Candidate[] = [];
  if (stuffy) {
    for (const fan of exhausts.filter((item) => Number(item.props.speed) < 100)) result.push(...attempt(`Run ${displayName(fan)} at full speed`, layout, (current) => withProps(current, fan, { speed: 100 })));
    if (!exhausts.length) result.push(...additions(layout, "fan_exhaust", "advice-exhaust", `Add an exhaust fan of ${PLANNING.advice.exhaustAirflow} m³/h`, { airflow: PLANNING.advice.exhaustAirflow, speed: 100 }));
  }
  const target = (side: 0 | 1) => { const ranges = layout.items.flatMap((item) => cropFor(item.kind)?.guide.temperature ?? []); return side ? Math.min(...ranges.filter((_, index) => index % 2)) : Math.max(...ranges.filter((_, index) => index % 2 === 0)); };
  if (now.hot.length) result.push(...additions(layout, "air_conditioner", "advice-cooler", `Add an air conditioner set to ${target(1) - 1} °C`, { setpoint: target(1) - 1 }));
  if (now.cold.length) result.push(...additions(layout, "heater", "advice-heater", `Add a heater set to ${target(0) + 1} °C`, { setpoint: target(0) + 1 }));
  if (now.condensing) result.push(...additions(layout, "dehumidifier", "advice-dryer", "Add a dehumidifier", {}));
  return result;
}

const AMPLE = { waterings: 24, waterMl: 100_000 }, HELPING_ML = 10, MARGIN = 1.1, WASTEFUL = 0.3;
/** Finds what each plant drinks when never short, then the fewest helpings its pot can hold, and checks the result over the same days. */
export function wateringAdvice(layout: TentLayout, settings: SimulationSettings, now: Evaluation, { light, air }: Solved): Advice[] {
  const plan = planOf(layout), pots = waterStores(layout).stores.filter((store) => store.kind === "medium"), wasted = now.timeline.runoffPerDay > now.timeline.litresPerDay * WASTEFUL;
  if (!pots.length || (!now.dry.length && !wasted)) return [];
  const days = (schedule: { waterings: number; waterMl: number }) => simulateDays({ ...layout, plan: { ...plan, ...schedule } }, settings, light.absorbed, (id) => air.plants[id]?.speed ?? PLANNING.leafAirSpeed);
  const ample = days(AMPLE), needs = pots.map((pot) => ({ each: pot.plants.reduce((sum, id) => sum + ample.plants[id].water, 0) / pot.plants.length, holds: (pot.full - pot.wilting) * 1000 / pot.plants.length }));
  const daily = Math.max(...needs.map(({ each }) => each)) * MARGIN;
  if (daily <= 0) return [];
  const waterings = Math.min(AMPLE.waterings, Math.max(1, ...needs.map(({ each, holds }) => Math.ceil(each * MARGIN / Math.max(1, holds * PLANNING.easyWaterShare))))), waterMl = Math.ceil(daily / waterings / HELPING_ML) * HELPING_ML;
  const after = days({ waterings, waterMl }), driest = (timeline: Timeline) => Math.round(100 * Math.min(...timeline.stores.filter((store) => store.kind === "medium").map((store) => store.low)));
  const before = driest(now.timeline), dry = after.stores.filter((store) => store.kind === "medium" && store.low < PLANNING.advice.dryShare).length;
  if (dry && driest(after) <= before) return [];
  return [{
    id: "water", title: `Water ${waterings} time${waterings === 1 ? "" : "s"} a day with ${waterMl} mL per plant`, gain: now.dry.length / Math.max(1, now.plants), layout: { ...layout, plan: { ...plan, waterings, waterMl } },
    effects: [`Driest pot keeps ${before}% → ${driest(after)}% of its usable water`, `Drained away: ${now.timeline.runoffPerDay.toFixed(1)} → ${after.runoffPerDay.toFixed(1)} L/day`, `The thirstiest plant drinks about ${Math.round(daily / MARGIN)} mL a day`],
  }];
}

const count = (label: string, before: number, after: number) => before === after ? [] : [`${label}: ${before} → ${after}`];
function effects(before: Evaluation, after: Evaluation): string[] {
  const change = (label: string, from: number, to: number, digits: number, unit: string) => from.toFixed(digits) === to.toFixed(digits) ? [] : [`${label}: ${from.toFixed(digits)} → ${to.toFixed(digits)} ${unit}`];
  return [
    ...count("Plants short of light", before.dim.length, after.dim.length), ...count("Plants in still air", before.still.length, after.still.length), ...count("Plants too warm", before.hot.length, after.hot.length), ...count("Plants too cold", before.cold.length, after.cold.length),
    ...(before.condensing && !after.condensing ? ["No more condensation"] : []), ...(before.still.length ? change("Air at the calmest plant", before.calmest, after.calmest, 2, "m/s") : []), ...(before.dim.length ? change("Least-lit plant", before.worstLight * 100, after.worstLight * 100, 0, "% of its minimum") : []), ...change("Average daily light", before.light, after.light, 1, "mol/m²"), ...change("Air temperature", before.temperature, after.temperature, 1, "°C"), ...change("Electricity", before.kwhPerDay, after.kwhPerDay, 1, "kWh/day"),
  ];
}

/** Proposes changes, simulates every one of them, and keeps those that measurably help. `onProgress` may stop the search by returning false. */
export async function advise(layout: TentLayout, settings: SimulationSettings, onProgress: (share: number) => boolean | Promise<boolean>): Promise<AdviceReport | undefined> {
  const base = solve(layout, settings), current = evaluate(layout, settings, base), start = penalty(current, layout, base);
  if (!layout.items.some((item) => definitionFor(item.kind)?.category === "plant")) return { current, advice: [], tried: 0 };
  const candidates: Candidate[] = [...lightChanges(layout, current, base), ...[...airChanges(layout, current), ...climateChanges(layout, current, settings)].map((candidate) => ({ ...candidate, sameLight: true }))], advice: Advice[] = [];
  for (const [index, candidate] of candidates.entries()) {
    if (!await onProgress((index + 1) / (candidates.length + 1))) return undefined;
    const solved = solve(candidate.layout, settings, candidate.sameLight ? base.light : undefined), after = evaluate(candidate.layout, settings, solved), gain = start - penalty(after, candidate.layout, solved);
    if (gain > PLANNING.advice.minimumGain) advice.push({ id: `advice-${index}`, title: candidate.title, effects: effects(current, after), layout: candidate.layout, gain });
  }
  return { current, tried: candidates.length, advice: [...wateringAdvice(layout, settings, current, base), ...advice].sort((a, b) => b.gain - a.gain).slice(0, PLANNING.advice.limit) };
}
