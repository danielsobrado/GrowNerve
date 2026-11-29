import { emptyFarmData, type FarmCommand, type FarmData, type IntegrationProvider, type Measurement } from "../domain/model";
import type { CommandIntent } from "./simulator";
import type { FarmRepository } from "./browserRepository";
import type { AdoptRequest, DiscoveredDevice, IntegrationClient, IntegrationStatus } from "./integrations";

const COMMAND_TRANSPORT_ATTEMPTS = 2;
const FARM_VERSION_HEADER = "X-Farm-Version";

export interface MeasurementBucket {
  started_at: string;
  average: number;
  minimum: number;
  maximum: number;
  samples: number;
}

export interface HistoryQuery {
  channelId: string;
  from?: Date;
  to?: Date;
  limit?: number;
  bucketSeconds?: number;
}

export interface ServerRepositoryOptions {
  /** Read the current bearer credential for every request. */
  token?: string | (() => string | undefined);
  reconnectDelay?: number;
  onUnauthorized?: () => void;
}

export class ServerFarmRepository implements FarmRepository, IntegrationClient {
  private readonly listeners = new Set<() => void>();
  private readonly options: ServerRepositoryOptions;
  private readonly baseURL: string;
  private version?: string;
  private readonly snapshotVersions = new WeakMap<FarmData, string>();
  private streamAbort?: AbortController;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private unauthorizedHandled = false;

  constructor(baseURL = "http://127.0.0.1:8080", options: ServerRepositoryOptions = {}) {
    this.baseURL = baseURL.replace(/\/+$/, "");
    this.options = { reconnectDelay: 3000, ...options };
  }

  private token(): string | undefined {
    return typeof this.options.token === "function" ? this.options.token() : this.options.token;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = { Accept: "application/json", ...extra };
    const token = this.token();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  private unauthorized(): void {
    if (this.unauthorizedHandled) return;
    this.unauthorizedHandled = true;
    this.closeStream();
    this.options.onUnauthorized?.();
  }

  private async failure(response: Response, fallback: string): Promise<Error> {
    if (response.status === 401) this.unauthorized();
    try {
      const problem = await response.json() as { detail?: string; code?: string };
      if (problem.detail) return new Error(problem.detail);
    } catch {
      // Non-problem responses fall through to the status-specific message.
    }
    if (response.status === 401) return new Error("Sign in again to continue.");
    if (response.status === 403) return new Error("Your role does not permit that action.");
    if (response.status === 429) return new Error("Too many requests. Wait a moment and try again.");
    return new Error(`${fallback}: ${response.status}`);
  }

  private farmVersion(response: Response): string {
    const version = response.headers.get(FARM_VERSION_HEADER)?.trim();
    if (!version || !/^\d+$/.test(version)) {
      throw new Error("Server response did not include a valid farm version; state was not considered safe to edit");
    }
    return version;
  }

  async load(): Promise<FarmData | undefined> {
    const response = await fetch(`${this.baseURL}/api/v1/state`, { headers: this.headers() });
    if (response.status === 204) {
      this.version = undefined;
      return undefined;
    }
    if (!response.ok) throw await this.failure(response, "Server state failed");
    this.unauthorizedHandled = false;
    const version = this.farmVersion(response);
    const data = await response.json() as FarmData;
    this.snapshotVersions.set(data, version);
    if (!this.version || BigInt(version) >= BigInt(this.version)) this.version = version;
    return data;
  }

  async replace(data: FarmData): Promise<void> {
    return this.save(data, this.snapshotVersions.get(data) ?? this.version);
  }

  private async save(data: FarmData, expected?: string): Promise<void> {
    const headers = this.headers({ "Content-Type": "application/json" });
    if (expected) headers[FARM_VERSION_HEADER] = expected;
    else headers["If-None-Match"] = "*";
    const response = await fetch(`${this.baseURL}/api/v1/state`, { method: "PUT", headers, body: JSON.stringify(data) });
    if (response.status === 409 || response.status === 428) throw new Error("Farm state changed on the server; reload before saving");
    if (!response.ok) throw await this.failure(response, "Server state save failed");
    this.unauthorizedHandled = false;
    const version = this.farmVersion(response);
    this.snapshotVersions.set(data, version);
    if (!this.version || BigInt(version) >= BigInt(this.version)) this.version = version;
    this.emit();
  }

  async update(mutator: (draft: FarmData) => void): Promise<FarmData> {
    const current = await this.load();
    if (!current) throw new Error("No server farm exists");
    const next = structuredClone(current);
    mutator(next);
    await this.save(next, this.snapshotVersions.get(current));
    return next;
  }

  async clear(): Promise<void> { await this.replace(emptyFarmData()); }

  async issueCommand(intent: CommandIntent): Promise<FarmCommand> {
    const idempotencyKey = crypto.randomUUID();
    const request: RequestInit = {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json", "Idempotency-Key": idempotencyKey }),
      body: JSON.stringify({ targetChannelId: intent.targetChannelId, value: intent.value, reason: intent.reason }),
    };

    let response: Response | undefined;
    let transportError: unknown;
    for (let attempt = 0; attempt < COMMAND_TRANSPORT_ATTEMPTS; attempt += 1) {
      try {
        response = await fetch(`${this.baseURL}/api/v1/commands`, request);
        break;
      } catch (error) {
        transportError = error;
      }
    }
    if (!response) {
      throw transportError instanceof Error ? transportError : new Error("Command request could not reach the server");
    }
    if (!response.ok && response.status !== 422) throw await this.failure(response, "Command failed");
    this.unauthorizedHandled = false;
    this.emit();
    return await response.json() as FarmCommand;
  }

  async history(query: HistoryQuery): Promise<Measurement[]> {
    const response = await fetch(this.historyURL(query), { headers: this.headers() });
    if (!response.ok) throw await this.failure(response, "History failed");
    this.unauthorizedHandled = false;
    const payload = await response.json() as { measurements?: Measurement[] };
    return payload.measurements ?? [];
  }

  async historyBuckets(query: HistoryQuery & { bucketSeconds: number }): Promise<MeasurementBucket[]> {
    const response = await fetch(this.historyURL(query), { headers: this.headers() });
    if (!response.ok) throw await this.failure(response, "History failed");
    this.unauthorizedHandled = false;
    const payload = await response.json() as { buckets?: MeasurementBucket[] };
    return payload.buckets ?? [];
  }

  async listIntegrations(): Promise<IntegrationStatus[]> {
    return this.getJSON<IntegrationStatus[]>("/api/v1/integrations", "Integrations failed");
  }

  async listDiscovered(provider: IntegrationProvider): Promise<DiscoveredDevice[]> {
    return this.getJSON<DiscoveredDevice[]>(`/api/v1/integrations/${encodeURIComponent(provider)}/devices`, "Device discovery failed");
  }

  async adoptDevice(provider: IntegrationProvider, externalId: string, request: AdoptRequest): Promise<void> {
    await this.postJSON(`/api/v1/integrations/${encodeURIComponent(provider)}/devices/${encodeURIComponent(externalId)}/adopt`, request, "Adoption failed");
    // Adoption changed the farm document; listeners reload it.
    this.emit();
  }

  async permitJoin(provider: IntegrationProvider, seconds: number): Promise<string> {
    const payload = await this.postJSON<{ until: string }>(`/api/v1/integrations/${encodeURIComponent(provider)}/permit-join`, { seconds }, "Pairing failed");
    return payload.until;
  }

  private async getJSON<T>(path: string, fallback: string): Promise<T> {
    const response = await fetch(`${this.baseURL}${path}`, { headers: this.headers() });
    if (!response.ok) throw await this.failure(response, fallback);
    this.unauthorizedHandled = false;
    return await response.json() as T;
  }

  private async postJSON<T>(path: string, body: unknown, fallback: string): Promise<T> {
    const response = await fetch(`${this.baseURL}${path}`, {
      method: "POST", headers: this.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body),
    });
    if (!response.ok) throw await this.failure(response, fallback);
    this.unauthorizedHandled = false;
    return await response.json() as T;
  }

  private historyURL(query: HistoryQuery): string {
    const parameters = new URLSearchParams({ channelId: query.channelId });
    if (query.from) parameters.set("from", query.from.toISOString());
    if (query.to) parameters.set("to", query.to.toISOString());
    if (query.limit) parameters.set("limit", String(query.limit));
    if (query.bucketSeconds) parameters.set("bucketSeconds", String(query.bucketSeconds));
    return `${this.baseURL}/api/v1/measurements/history?${parameters}`;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    this.openStream();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.closeStream();
    };
  }

  private openStream(): void {
    if (this.streamAbort || typeof fetch === "undefined" || this.unauthorizedHandled) return;
    const abort = new AbortController();
    this.streamAbort = abort;
    void this.readStream(abort);
  }

  private async readStream(abort: AbortController): Promise<void> {
    try {
      const response = await fetch(`${this.baseURL}/api/v1/stream`, {
        headers: this.headers({ Accept: "text/event-stream" }),
        signal: abort.signal,
      });
      if (!response.ok) throw await this.failure(response, "Live updates failed");
      if (!response.body) throw new Error("Live updates returned no response body");
      this.unauthorizedHandled = false;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          if (frame.includes("event: change")) this.emit();
        }
      }
      throw new Error("stream closed");
    } catch (error) {
      if (abort.signal.aborted || this.unauthorizedHandled) return;
      this.scheduleReconnect(abort, error);
    }
  }

  private scheduleReconnect(abort: AbortController, error: unknown): void {
    if (this.streamAbort !== abort) return;
    this.streamAbort = undefined;
    if (this.listeners.size === 0 || this.unauthorizedHandled) return;
    this.emit();
    console.warn("GrowNerve live updates interrupted; reconnecting", error);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.openStream();
    }, this.options.reconnectDelay);
  }

  private closeStream(): void {
    this.streamAbort?.abort();
    this.streamAbort = undefined;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
  }

  private emit() { this.listeners.forEach((listener) => listener()); }
}
