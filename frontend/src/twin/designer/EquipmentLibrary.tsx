import { Carrot, Cherry, Cpu, Droplets, Fan, Layers, Lightbulb, Package, Plus, Radio, Salad, Search, Sprout, Thermometer, X, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { fromMeters, useLengthUnit } from "../../lib/units";
import type { ComponentDefinition } from "../componentCatalog";
import { cropFor, type Crop } from "../cropCatalog";
import type { TentEditor } from "../tentEditor";
import { catalog } from "../tentLayout";

type Category = ComponentDefinition["category"];
interface Group { name: string; icon: LucideIcon; includes: (entry: ComponentDefinition) => boolean }
const crops = (name: Crop["group"], icon: LucideIcon): Group => ({ name, icon, includes: ({ kind }) => cropFor(kind)?.group === name });
const of = (...categories: Category[]) => ({ category }: ComponentDefinition) => categories.includes(category);
const GROUPS: Group[] = [
  crops("Leafy greens", Salad), crops("Vegetables", Carrot), crops("Fruit", Cherry), crops("Herbs", Sprout),
  { name: "Containers", icon: Package, includes: of("container", "assembly") },
  { name: "Furniture", icon: Layers, includes: of("support") },
  { name: "Lighting", icon: Lightbulb, includes: of("lighting") },
  { name: "Air", icon: Fan, includes: of("air") },
  { name: "Climate", icon: Thermometer, includes: of("climate") },
  { name: "Water", icon: Droplets, includes: of("irrigation") },
  { name: "Sensors", icon: Radio, includes: of("sensor") },
  { name: "Control", icon: Cpu, includes: of("controller") },
];

/** Searchable equipment list. The name places with the pointer; the plus finds a free spot without one. */
export function EquipmentLibrary({ editor, onClose }: { editor: TentEditor; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const jump = (name: string) => list.current?.querySelector(`[data-group="${name}"]`)?.scrollIntoView({ block: "start" });
  const unit = useLengthUnit();
  const needle = query.trim().toLowerCase();
  const groups = GROUPS.map((group) => ({ ...group, entries: catalog.filter((entry) => group.includes(entry) && (!needle || `${entry.name} ${group.name}`.toLowerCase().includes(needle))) })).filter((group) => group.entries.length);
  return <aside className="gn-library" aria-label="Equipment library">
    <header><strong>Equipment</strong><button aria-label="Close equipment library" onClick={onClose}><X size={14} /></button></header>
    <label className="gn-library-search"><Search size={13} /><input type="search" aria-label="Search equipment" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <nav className="gn-library-jump" aria-label="Equipment groups">{groups.map(({ name, icon: Icon }) => <button key={name} aria-label={`Show ${name}`} title={name} onClick={() => jump(name)}><Icon size={14} /></button>)}</nav>
    <div className="gn-library-list" ref={list}>
      {groups.map(({ name, icon: Icon, entries }) => <section key={name} data-group={name}>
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
