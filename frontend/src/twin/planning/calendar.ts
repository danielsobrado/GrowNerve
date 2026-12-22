import { cropFor } from "../cropCatalog";
import type { TentLayout } from "../tentLayout";
import { PLANNING } from "./config";

export interface CropDates { kind: string; name: string; plants: number; /** ISO dates. Trees have only a planting date and a first bearing year. */ sow: string; transplant?: string; harvestFrom: string; harvestTo?: string; /** Sow the next batch then so the space never stands empty. */ sowNext?: string }

const DAY_MS = 86_400_000;
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export function cropCalendar(layout: TentLayout, start: string): CropDates[] {
  const counts = new Map<string, number>();
  for (const { kind } of layout.items) if (cropFor(kind)) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].map(([kind, plants]) => {
    const { name, plan } = cropFor(kind)!;
    if (!("growth" in plan)) return { kind, name, plants, sow: start, harvestFrom: addDays(start, plan.bearingYears * 365) };
    const transplant = addDays(start, plan.nursery), harvestFrom = addDays(transplant, plan.growth), harvestTo = addDays(harvestFrom, plan.harvest);
    return { kind, name, plants, sow: start, ...(plan.nursery ? { transplant } : {}), harvestFrom, harvestTo, sowNext: addDays(harvestTo, PLANNING.growth.turnaroundDays - plan.nursery) };
  }).sort((left, right) => left.harvestFrom.localeCompare(right.harvestFrom));
}

const escapeText = (text: string) => text.replace(/[\\;,]/g, (character) => `\\${character}`).replace(/\r?\n/g, "\\n");

/** The calendar as an iCalendar file of all-day events. */
export function calendarFile(dates: CropDates[], stamp = new Date().toISOString()): string {
  const compact = (date: string) => date.replaceAll("-", ""), events = dates.flatMap((entry) => {
    const event = (key: string, title: string, from: string, to = from) => ["BEGIN:VEVENT", `UID:${entry.kind}-${key}-${from}@grownerve`, `DTSTAMP:${stamp.replace(/[-:]|\.\d+/g, "")}`, `DTSTART;VALUE=DATE:${compact(from)}`, `DTEND;VALUE=DATE:${compact(addDays(to, 1))}`, `SUMMARY:${escapeText(title)}`, "END:VEVENT"];
    return [
      ...event("sow", `${entry.harvestTo ? "Sow" : "Plant"} ${entry.plants} × ${entry.name}`, entry.sow), ...(entry.transplant ? event("move", `Transplant ${entry.name}`, entry.transplant) : []),
      ...event("harvest", `${entry.harvestTo ? "Harvest" : "First harvest year:"} ${entry.name}`, entry.harvestFrom, entry.harvestTo), ...(entry.sowNext ? event("next", `Sow the next ${entry.name}`, entry.sowNext) : []),
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GrowNerve//Grow plan//EN", ...events, "END:VCALENDAR", ""].join("\r\n");
}
