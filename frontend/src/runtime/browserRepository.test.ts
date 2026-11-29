import { afterEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { BrowserFarmRepository } from "./browserRepository";
import { createArchive } from "./archive";
import { pilotData } from "./pilotData";

describe("BrowserFarmRepository contract", () => {
  afterEach(async () => {
    await new BrowserFarmRepository("grownerve-test").destroy();
  });

  it("persists state and restores an exported archive", async () => {
    const repository = new BrowserFarmRepository("grownerve-test");
    await repository.replace(pilotData());
    const before = await repository.load();
    const archive = createArchive(before!, { now: "2026-09-01T12:00:00Z", exportId: "01990a20-6a00-7000-8000-000000000001" });
    await repository.clear();
    await repository.importReplace(archive);
    expect(await repository.load()).toEqual(before);
  });

  it("leaves existing state unchanged after a failed import", async () => {
    const repository = new BrowserFarmRepository("grownerve-test");
    await repository.replace(pilotData());
    const before = await repository.load();
    await expect(repository.importReplace({ format: "wrong" })).rejects.toThrow();
    expect(await repository.load()).toEqual(before);
  });

  it("supports atomic updates, notifications, storage estimates, and empty-state errors", async () => {
    const repository = new BrowserFarmRepository("grownerve-test");
    await expect(repository.update(() => undefined)).rejects.toThrow("No local farm");
    await repository.replace(pilotData());
    let notifications = 0;
    const unsubscribe = repository.subscribe(() => { notifications += 1; });
    const updated = await repository.update((draft) => { draft.facilities[0].name = "Updated Farm"; });
    expect(updated.facilities[0].name).toBe("Updated Farm");
    expect(notifications).toBe(1);
    unsubscribe();
    Object.defineProperty(navigator, "storage", { configurable: true, value: { estimate: async () => ({ usage: 128, quota: 1024 }) } });
    expect(await repository.storageEstimate()).toEqual({ usage: 128, quota: 1024 });
  });
});

it("preserves verified imported media across ordinary updates and clears it on replacement", async () => {
  const repository = new BrowserFarmRepository("grownerve-media-test");
  const media = { id: crypto.randomUUID(), filename: "plant.png", mime_type: "image/png", data_base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN2kAAAAASUVORK5CYII=", sha256: "a6714f41ebb41a823a3b4213943677063e84480e7a87cefd40264bc23c502556" };
  const archive = createArchive(pilotData(), { media: [media] });
  vi.stubGlobal("crypto", webcrypto);
  try {
    await repository.importReplace(archive);
    await repository.update((draft) => { draft.facilities[0].name = "Changed"; });
    expect((await repository.readBackup(true)).media).toEqual([media]);
    expect((await repository.readBackup(false)).media).toEqual([]);
    await expect(repository.importReplace({ ...archive, media: [{ ...media, sha256: "0".repeat(64) }] })).rejects.toThrow("SHA-256");
    expect((await repository.readBackup(true)).media).toEqual([media]);
    await repository.replace(pilotData());
    expect((await repository.readBackup(true)).media).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    await repository.destroy();
  }
});
