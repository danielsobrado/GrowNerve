import { Html, TransformControls } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { Copy, Crosshair, Maximize2, Move, RotateCw, Trash2, X, type LucideIcon } from "lucide-react";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Group } from "three";
import type { TwinPerformanceProfile } from "../performance";
import type { TentEditor } from "../tentEditor";
import { footprint, itemName, placeItem, updateItem, type LayoutItem, type Vec3 } from "../tentLayout";
import { EquipmentModel } from "./EquipmentModel";
import { holdGizmo, pressClaimed } from "./pointerGuard";
import { BoundsHologram, TONES } from "./SelectionVisuals";

interface RadialAction { label: string; hint: string; icon: LucideIcon; run: () => void; active?: boolean; danger?: boolean }

/** Quick actions orbiting the selected object; mirrors the side panel for pointer and touch users. */
function RadialMenu({ item, editor }: { item: LayoutItem; editor: TentEditor }) {
  const actions: RadialAction[] = [
    { label: "Move with handles", hint: "Move · G", icon: Move, active: !editor.placing && editor.mode === "translate", run: () => { editor.setPlacing(false); editor.setMode("translate"); } },
    { label: "Resize with handles", hint: "Resize · S", icon: Maximize2, active: !editor.placing && editor.mode === "scale", run: () => { editor.setPlacing(false); editor.setMode("scale"); } },
    { label: "Rotate object", hint: "Rotate 90° · R", icon: RotateCw, run: () => editor.rotate() },
    { label: "Duplicate", hint: "Duplicate · Ctrl+D", icon: Copy, run: editor.duplicate },
    { label: "Delete", hint: "Delete · Del", icon: Trash2, danger: true, run: editor.remove },
    { label: "Click the floor to place", hint: "Place on floor", icon: Crosshair, active: editor.placing, run: () => editor.setPlacing(!editor.placing) },
  ];
  return <Html position={[item.position[0], item.position[1] + footprint(item)[1], item.position[2]]} zIndexRange={[30, 10]} wrapperClass="gn-tent-radial-anchor">
    <div className="gn-tent-radial" role="toolbar" aria-label={`${itemName(item.kind)} quick actions`}>
      {actions.map(({ label, hint, icon: Icon, run, active, danger }, index) => <button key={label} className={danger ? "is-danger" : undefined} style={{ "--i": index } as CSSProperties} aria-label={label} aria-pressed={active} title={hint} onClick={run}><Icon size={15} strokeWidth={1.9} /></button>)}
      <button className="gn-tent-radial-center" aria-label="Deselect object" title="Deselect · Esc" onClick={() => editor.select(undefined)}><X size={14} strokeWidth={2} /></button>
    </div>
  </Html>;
}

/** Axis handles for exact moves, elevation changes and resizing. */
export function SelectionHandles({ item, editor, menu }: { item: LayoutItem; editor: TentEditor; menu: boolean }) {
  const handle = useRef<Group>(null!);
  const release = () => {
    const group = handle.current;
    if (editor.mode === "scale") {
      const factors = group.scale.toArray();
      group.scale.set(1, 1, 1);
      const size = item.size.map((value, axis) => Math.max(.01, Math.round(value * Math.abs(factors[axis]) * 1000) / 1000)) as Vec3;
      if (size.some((value, axis) => value !== item.size[axis])) editor.commit((layout) => updateItem(layout, { ...item, size }));
      return;
    }
    const moved = { ...item, position: group.position.toArray() as Vec3 };
    delete moved.socket;
    if (editor.snap.grid && !item.parentId) delete moved.free; else moved.free = true;
    const placed = placeItem(moved, editor.layout.tent, editor.layout.grid);
    group.position.set(...placed.position);
    if (placed.position.some((value, axis) => Math.abs(value - item.position[axis]) > 1e-6)) editor.commit((layout) => updateItem(layout, placed));
  };
  return <>
    <group ref={handle} position={item.position} rotation={[0, item.rotation * Math.PI / 180, 0]} />
    {!editor.placing && <TransformControls object={handle} mode={editor.mode} space={editor.mode === "scale" ? "local" : "world"} translationSnap={editor.snap.grid ? editor.layout.grid : null} size={.8} onMouseDown={() => holdGizmo(true)} onMouseUp={() => { holdGizmo(false); release(); }} />}
    {menu && <RadialMenu item={item} editor={editor} />}
  </>;
}

interface PlacedObjectProps {
  item: LayoutItem; quality: TwinPerformanceProfile; selected: boolean; blocked: boolean; interactive: boolean;
  onSelect: (id: string) => void; onGrab: (item: LayoutItem, event: PointerEvent) => void;
}

export const PlacedObject = memo(function PlacedObject({ item, quality, selected, blocked, interactive, onSelect, onGrab }: PlacedObjectProps) {
  const [hovered, setHovered] = useState(false);
  useEffect(() => { if (!hovered || !interactive) return; document.body.style.cursor = selected ? "grab" : "pointer"; return () => { document.body.style.cursor = ""; }; }, [hovered, interactive, selected]);
  const grab = (event: ThreeEvent<PointerEvent>) => {
    // Touch drags orbit the camera until the object has been selected with a tap.
    if (!interactive || event.button !== 0 || (event.pointerType === "touch" && !selected)) return;
    event.stopPropagation();
    onGrab(item, event.nativeEvent);
  };
  return <>
    <group position={item.position} onPointerDown={grab} onClick={(event) => { if (!interactive) return; event.stopPropagation(); if (event.delta <= 4 && !pressClaimed()) onSelect(item.id); }} onPointerOver={(event) => { event.stopPropagation(); setHovered(true); }} onPointerOut={() => setHovered(false)}>
      <EquipmentModel item={item} quality={quality} />
    </group>
    {(selected || blocked || (hovered && interactive)) && <BoundsHologram item={item} tone={blocked ? TONES.blocked : TONES.ready} strength={selected || blocked ? 1 : .45} />}
  </>;
});
