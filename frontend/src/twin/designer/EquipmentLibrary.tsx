import { Cpu, Droplets, Fan, Layers, Lightbulb, Package, Plus, Radio, Search, Sprout, Thermometer, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { fromMeters, useLengthUnit } from "../../lib/units";
import type { ComponentDefinition } from "../componentCatalog";
import type { TentEditor } from "../tentEditor";
import { catalog } from "../tentLayout";

type Category = ComponentDefinition["category"];
const GROUPS: { name: string; icon: LucideIcon; categories: Category[] }[] = [
  { name: "Plants", icon: Sprout, categories: ["plant"] },
  { name: "Containers", icon: Package, categories: ["container", "assembly"] },
  { name: "Furniture", icon: Layers, categories: ["support"] },
  { name: "Lighting", icon: Lightbulb, categories: ["lighting"] },
  { name: "Air", icon: Fan, categories: ["air"] },
  { name: "Climate", icon: Thermometer, categories: ["climate"] },
  { name: "Water", icon: Droplets, categories: ["irrigation"] },
  { name: "Sensors", icon: Radio, categories: ["sensor"] },
  { name: "Control", icon: Cpu, categories: ["controller"] },
];

/** Searchable equipment list. The name places with the pointer; the plus finds a free spot without one. */
export function EquipmentLibrary({ editor, onClose }: { editor: TentEditor; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const unit = useLengthUnit();
  const needle = query.trim().toLowerCase();
  const groups = GROUPS.map((group) => ({ ...group, entries: catalog.filter((entry) => group.categories.includes(entry.category) && (!needle || `${entry.name} ${group.name}`.toLowerCase().includes(needle))) })).filter((group) => group.entries.length);
  return <aside className="gn-library" aria-label="Equipment library">
    <header><strong>Equipment</strong><button aria-label="Close equipment library" onClick={onClose}><X size={14} /></button></header>
    <label className="gn-library-search"><Search size={13} /><input type="search" aria-label="Search equipment" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <div className="gn-library-list">
      {groups.map(({ name, icon: Icon, entries }) => <section key={name}>
        <h4><Icon size={12} />{name}</h4>
        {entries.map((entry) => <div key={entry.kind} className="gn-library-item" data-active={editor.pending === entry.kind || undefined}>
          <button aria-label={`Place ${entry.name}`} aria-pressed={editor.pending === entry.kind} onClick={() => editor.startPending(entry.kind)}><span>{entry.name}</span><small>{entry.size.map((value) => fromMeters(value, unit)).join(" × ")} {unit}</small></button>
          <button aria-label={`Add ${entry.name}`} title="Add to the first free spot" onClick={() => editor.add(entry.kind)}><Plus size={14} /></button>
        </div>)}
      </section>)}
      {!groups.length && <p>No equipment matches “{query}”.</p>}
    </div>
  </aside>;
}
