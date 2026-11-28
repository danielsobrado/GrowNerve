import { displayName, footprint, type TentLayout, type LayoutItem } from "./tentLayout";

const EPSILON = 1e-6;
export function layoutOverlaps(layout: TentLayout): [LayoutItem, LayoutItem][] {
  const pairs: [LayoutItem, LayoutItem][] = [];
  for (let i = 0; i < layout.items.length; i++) {
    const a = layout.items[i], as = footprint(a);
    for (let j = i + 1; j < layout.items.length; j++) {
      const b = layout.items[j], bs = footprint(b);
      if (Math.abs(a.position[0] - b.position[0]) < (as[0] + bs[0]) / 2 - EPSILON &&
          Math.abs(a.position[2] - b.position[2]) < (as[2] + bs[2]) / 2 - EPSILON &&
          a.position[1] + as[1] > b.position[1] + EPSILON &&
          b.position[1] + bs[1] > a.position[1] + EPSILON) pairs.push([a, b]);
    }
  }
  return pairs;
}

function csvCell(value: string | number): string {
  let text = String(value);
  // Prevent spreadsheet formula execution on imported labels.
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function equipmentCsv(layout: TentLayout): string {
  const rows: (string | number)[][] = [["ID", "Equipment", "Kind", "Width (m)", "Height (m)", "Depth (m)", "Rated power (W)"]];
  for (const item of layout.items) rows.push([item.id, displayName(item), item.kind, ...item.size, typeof item.props.watts === "number" ? item.props.watts : ""]);
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
