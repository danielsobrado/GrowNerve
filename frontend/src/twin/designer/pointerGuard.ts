/**
 * The gizmo and library placement act on raw pointer events, and the browser then sends a click that R3F would
 * read as a selection. A press stays claimed until the next one starts, however slowly frames arrive.
 */
let held = false, claimed = false;
if (typeof window !== "undefined") window.addEventListener("pointerdown", () => { claimed = false; }, true);

export const holdGizmo = (isHeld: boolean): void => { held = isHeld; claimed = true; };
export const claimPress = (): void => { claimed = true; };
export const gizmoHeld = (): boolean => held;
export const pressClaimed = (): boolean => claimed;
