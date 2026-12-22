import { useEffect } from "react";

interface Disposable { dispose: () => void }
const scheduled = new WeakMap<Disposable, ReturnType<typeof setTimeout>>();

/**
 * Frees GPU resources after unmount. Disposal waits one task so a StrictMode remount can cancel it:
 * the node renderer keeps bindings to disposed buffers and would draw nothing afterwards.
 * A mesh that can unmount before its owner needs `dispose={null}`, or R3F frees the resource early.
 */
export function useDisposable(...resources: (Disposable | null | undefined)[]): void {
  useEffect(() => {
    const owned = resources.filter((entry): entry is Disposable => Boolean(entry));
    for (const resource of owned) clearTimeout(scheduled.get(resource));
    return () => { for (const resource of owned) scheduled.set(resource, setTimeout(() => resource.dispose(), 0)); };
    // The resources themselves are the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, resources);
}
