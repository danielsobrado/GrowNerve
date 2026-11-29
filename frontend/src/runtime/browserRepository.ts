import Dexie, { type EntityTable } from "dexie";
import type { FarmData, GrowNerveArchive, MediaObject } from "../domain/model";
import { validateArchive } from "./archive";
import { verifyArchiveMedia } from "./archiveMedia";

interface Snapshot { key: "current"; data: FarmData; updated_at: string }

export interface FarmRepository {
  load(): Promise<FarmData | undefined>;
  replace(data: FarmData): Promise<void>;
  update(mutator: (draft: FarmData) => void): Promise<FarmData>;
  clear(): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export class BrowserFarmRepository implements FarmRepository {
  private readonly database: Dexie & { snapshots: EntityTable<Snapshot, "key">; media: EntityTable<MediaObject, "id"> };
  private readonly changes = new EventTarget();

  constructor(name = "grownerve") {
    this.database = new Dexie(name) as Dexie & { snapshots: EntityTable<Snapshot, "key">; media: EntityTable<MediaObject, "id"> };
    this.database.version(1).stores({ snapshots: "key,updated_at" });
    this.database.version(2).stores({ snapshots: "key,updated_at", media: "id" });
  }

  async load(): Promise<FarmData | undefined> {
    return structuredClone((await this.database.snapshots.get("current"))?.data);
  }

  async replace(data: FarmData): Promise<void> {
    await this.replaceWithMedia(data, []);
  }

  private async replaceWithMedia(data: FarmData, media: MediaObject[]): Promise<void> {
    await this.database.transaction("rw", this.database.snapshots, this.database.media, async () => {
      await this.database.snapshots.put({ key: "current", data: structuredClone(data), updated_at: new Date().toISOString() });
      await this.database.media.clear();
      await this.database.media.bulkPut(media);
    });
    this.changes.dispatchEvent(new Event("changed"));
  }

  async readBackup(includeMedia: boolean): Promise<{ data: FarmData; media: MediaObject[] }> {
    return this.database.transaction("r", this.database.snapshots, this.database.media, async () => {
      const snapshot = await this.database.snapshots.get("current");
      if (!snapshot) throw new Error("No local farm exists");
      return { data: snapshot.data, media: includeMedia ? await this.database.media.toArray() : [] };
    });
  }

  async update(mutator: (draft: FarmData) => void): Promise<FarmData> {
    let next: FarmData | undefined;
    await this.database.transaction("rw", this.database.snapshots, async () => {
      const current = await this.database.snapshots.get("current");
      if (!current) throw new Error("No local farm exists");
      next = structuredClone(current.data);
      mutator(next);
      await this.database.snapshots.put({ key: "current", data: next, updated_at: new Date().toISOString() });
    });
    this.changes.dispatchEvent(new Event("changed"));
    return structuredClone(next!);
  }

  /** Validates and stores the farm data, returning the archive so callers can restore browser-side extras (layouts). */
  async importReplace(input: unknown): Promise<GrowNerveArchive> {
    const archive = validateArchive(input);
    await verifyArchiveMedia(archive.media);
    await this.replaceWithMedia(archive.data, archive.media);
    return archive;
  }

  async clear(): Promise<void> {
    await this.database.transaction("rw", this.database.snapshots, this.database.media, async () => {
      await this.database.snapshots.clear();
      await this.database.media.clear();
    });
    this.changes.dispatchEvent(new Event("changed"));
  }

  subscribe(listener: () => void): () => void {
    this.changes.addEventListener("changed", listener);
    return () => this.changes.removeEventListener("changed", listener);
  }

  async storageEstimate(): Promise<{ usage: number; quota: number }> {
    const estimate = await navigator.storage?.estimate?.();
    return { usage: estimate?.usage ?? 0, quota: estimate?.quota ?? 0 };
  }

  async destroy(): Promise<void> {
    this.database.close();
    await Dexie.delete(this.database.name);
  }
}
