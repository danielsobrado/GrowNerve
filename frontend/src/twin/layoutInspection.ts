import { boxesIntersect } from "./placement/geometry";
import { displayName, type TentLayout, type LayoutItem } from "./tentLayout";

/** Whether `item` rests on `support`, directly or through other objects. */
function carriedBy(item: LayoutItem, support: LayoutItem, items: LayoutItem[]): boolean {
  if (!item.parentId) return false;
  if (item.parentId === support.id) return true;
  const parent = items.find((entry) => entry.id === item.parentId);
  return Boolean(parent && carriedBy(parent, support, items));
}

/** Ignores contact that is intended: a support and its load, or neighbours plugged into the same object. */
export function collides(a: LayoutItem, b: LayoutItem, items: LayoutItem[]): boolean {
  if (a.id === b.id || (a.socket && b.socket && a.parentId === b.parentId) || !boxesIntersect(a, b)) return false;
  return !carriedBy(a, b, items) && !carriedBy(b, a, items);
}

export function layoutOverlaps(layout: TentLayout): [LayoutItem, LayoutItem][] {
  return layout.items.flatMap((a, index) => layout.items.slice(index + 1).filter((b) => collides(a, b, layout.items)).map((b): [LayoutItem, LayoutItem] => [a, b]));
}

function csvCell(value: string | number): string {
  let text = String(value);
  // Prevent spreadsheet formula execution on imported labels.
  if (typeof value === "string" && /^[\s\p{Cc}]*[=+@-]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export const csvFile = (rows: (string | number)[][]) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";

export function equipmentCsv(layout: TentLayout): string {
  const rows: (string | number)[][] = [["ID", "Equipment", "Kind", "Width (m)", "Height (m)", "Depth (m)", "Rated power (W)"]];
  for (const item of layout.items) rows.push([item.id, displayName(item), item.kind, ...item.size, typeof item.props.watts === "number" ? item.props.watts : ""]);
  return csvFile(rows);
}
