import type { ReactNode } from "react";

/** A number committed when the field is left; out-of-range entries are put back. */
export function NumberField({ label, unit = "", value, min, max, step = 1, onChange }: { label: string; unit?: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return <label>{label}<input key={value} aria-label={label} type="number" min={min} max={max} step={step} defaultValue={value} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => {
    const next = event.currentTarget.valueAsNumber;
    if (Number.isFinite(next) && next >= min && next <= max) { if (next !== value) onChange(next); } else event.currentTarget.value = String(value);
  }} /><span>{unit}</span></label>;
}

export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="gn-object-summary">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;

export function saveFile(name: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type })), anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
