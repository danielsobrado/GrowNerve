import { useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Raycaster, Vector2 } from "three";
import { placeAlongRay, pointOnPlane, type Placement, type Ray } from "../placement/snapping";
import type { TentEditor } from "../tentEditor";
import { claimPress, gizmoHeld } from "./pointerGuard";
import { createItem, updateItem, type LayoutItem, type Vec3 } from "../tentLayout";

const CLICK_SLOP_PX = 4;
const PENDING_ID = "pending";

interface Drag { item: LayoutItem; grab: [number, number]; start: [number, number]; active: boolean }

/** Pointer-driven placement: drags existing objects and carries a pending one from the library. */
export function usePointerPlacement(editor: TentEditor) {
  const canvas = useThree((state) => state.gl.domElement);
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as { enabled: boolean } | null;
  const [placement, setPlacement] = useState<Placement>();
  const drag = useRef<Drag | undefined>(undefined);
  const latest = useRef({ editor, placement });
  const pendingRotation = useRef(0);
  useLayoutEffect(() => { latest.current.editor = editor; });
  const show = useCallback((next: Placement | undefined) => { latest.current.placement = next; setPlacement(next); }, []);

  const rayAt = useMemo(() => {
    const raycaster = new Raycaster(), point = new Vector2();
    return (event: { clientX: number; clientY: number }): Ray => {
      const bounds = canvas.getBoundingClientRect();
      point.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
      raycaster.setFromCamera(point, camera);
      return { origin: raycaster.ray.origin.toArray() as Vec3, direction: raycaster.ray.direction.toArray() as Vec3 };
    };
  }, [canvas, camera]);

  /** Starts a possible drag; it only becomes one after the pointer travels, so clicks still select. */
  const beginDrag = useCallback((item: LayoutItem, event: { clientX: number; clientY: number }) => {
    const point = pointOnPlane(rayAt(event), item.position[1]);
    // Grabbing the side of a tall object projects far behind it; carry those by their centre instead.
    const offset: [number, number] = point ? [item.position[0] - point[0], item.position[2] - point[2]] : [0, 0];
    const near = Math.hypot(...offset) <= Math.hypot(item.size[0], item.size[2]);
    drag.current = { item, grab: near ? offset : [0, 0], start: [event.clientX, event.clientY], active: false };
    if (controls) controls.enabled = false;
  }, [controls, rayAt]);

  const { pending, selected } = editor;
  const layout = editor.layout;
  const pendingItem = useMemo(() => pending ? createItem(layout, pending, PENDING_ID) : undefined, [layout, pending]);
  useEffect(() => { pendingRotation.current = 0; show(undefined); }, [pending, show]);

  useEffect(() => {
    const finish = () => { drag.current = undefined; if (controls) controls.enabled = true; show(undefined); };
    const move = (event: PointerEvent) => {
      const { editor } = latest.current, held = drag.current;
      // The gizmo hears the press after the object under it does, and wins.
      if (held && gizmoHeld()) { drag.current = undefined; return; }
      if (held) {
        if (!held.active && Math.hypot(event.clientX - held.start[0], event.clientY - held.start[1]) < CLICK_SLOP_PX) return;
        held.active = true;
        show(placeAlongRay(editor.layout, held.item, rayAt(event), editor.snap, held.grab));
      } else if (pendingItem && event.target === canvas && event.buttons === 0) {
        show(placeAlongRay(editor.layout, { ...pendingItem, rotation: pendingRotation.current }, rayAt(event), editor.snap));
      }
    };
    const up = () => {
      const { editor, placement } = latest.current, held = drag.current;
      if (!held) return;
      if (held.active && placement) editor.commit((current) => updateItem(current, placement.item));
      finish();
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape" && drag.current) { event.stopImmediatePropagation(); finish(); }
      if (event.key.toLowerCase() === "r" && pendingItem && !(event.target as HTMLElement | null)?.closest("input, select, textarea")) {
        pendingRotation.current = (pendingRotation.current + 90) % 360;
        const shown = latest.current.placement;
        if (shown && shown.mount !== "wall" && shown.mount !== "socket") show({ ...shown, item: { ...shown.item, rotation: pendingRotation.current } });
      }
    };
    let pressed: [number, number] | undefined;
    const press = (event: PointerEvent) => { pressed = event.button === 0 ? [event.clientX, event.clientY] : undefined; };
    const place = (event: PointerEvent) => {
      const { editor } = latest.current;
      if (!pendingItem || !pressed || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > CLICK_SLOP_PX) return;
      const target = placeAlongRay(editor.layout, { ...pendingItem, rotation: pendingRotation.current }, rayAt(event), editor.snap);
      if (!target) return;
      claimPress();
      editor.insert(target.item, event.shiftKey);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("keydown", cancel, true);
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointerup", place);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", cancel, true);
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointerup", place);
    };
  }, [canvas, controls, pendingItem, rayAt, show]);

  /** The layout as it would look if the drag ended now, so carried objects move with their support. */
  const preview = useMemo(() => {
    if (!placement || placement.item.id === PENDING_ID) return layout;
    try { return updateItem(layout, placement.item); } catch { return layout; }
  }, [layout, placement]);
  const ghost = placement?.item.id === PENDING_ID ? placement : undefined;
  return { preview, placement, ghost, dragging: Boolean(placement && !ghost && placement.item.id === selected), beginDrag };
}
