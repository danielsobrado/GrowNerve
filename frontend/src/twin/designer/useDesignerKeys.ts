import { useEffect, useLayoutEffect, useRef } from "react";
import { DESIGNER } from "../designerConfig";
import type { TentEditor } from "../tentEditor";
import type { Vec3 } from "../tentLayout";

const NUDGES: Record<string, Vec3> = { arrowleft: [-1, 0, 0], arrowright: [1, 0, 0], arrowup: [0, 0, -1], arrowdown: [0, 0, 1], pageup: [0, 1, 0], pagedown: [0, -1, 0] };

export function useDesignerKeys(editor: TentEditor) {
  // The editor object is rebuilt on every render; read it through a ref so the key listener is registered once.
  const latest = useRef(editor);
  useLayoutEffect(() => { latest.current = editor; });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const editor = latest.current;
      if ((event.target as HTMLElement | null)?.closest("input, select, textarea, [contenteditable='true']")) return;
      const key = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey;
      if (modifier && key === "z") { if (event.shiftKey) editor.redo(); else editor.undo(); }
      else if (modifier && key === "y") editor.redo();
      else if (key === "escape" && editor.pending) editor.cancelPending();
      else if (!editor.item) return;
      else if (key === "escape") editor.select(undefined);
      else if (key === "delete" || key === "backspace") editor.remove();
      else if (key === "d" && modifier) editor.duplicate();
      else if (modifier) return;
      else if (key in NUDGES) editor.nudge(NUDGES[key], event.altKey);
      else if (event.altKey) return;
      else if (key === "r") editor.rotate(event.shiftKey ? DESIGNER.rotationStep : DESIGNER.quarterTurn);
      else if (key === "g") { editor.setPlacing(false); editor.setMode("translate"); }
      else if (key === "s") { editor.setPlacing(false); editor.setMode("scale"); }
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
