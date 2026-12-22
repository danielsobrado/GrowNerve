import { Download, FileUp, Leaf, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell, type RouteKey } from "./components/AppShell";
import type { FarmData, RuntimeMode } from "./domain/model";
import { emptyFarmData } from "./domain/model";
import { acknowledgeAlert, resolveAlert } from "./domain/invariants";
import { BrowserFarmRepository, type FarmRepository } from "./runtime/browserRepository";
import { createArchive, serializeArchive, MAX_ARCHIVE_FILE_BYTES } from "./runtime/archive";
import { pilotData } from "./runtime/pilotData";
import { applySimulatedCommand, setDeviceOnline, tickSimulator } from "./runtime/simulator";
import type { IntegrationClient } from "./runtime/integrations";
import type { Selection } from "./twin/DigitalTwin";
import { clearStoredLayouts, DEFAULT_LAYOUT_OWNER, readStoredLayouts, writeStoredLayouts } from "./twin/layoutStore";
import {
  AlertsScreen, AutomationScreen, DevicesScreen, FarmScreen, GrowCyclesScreen, HistoryScreen,
  InventoryScreen, OverviewScreen, SettingsScreen, TwinScreen, type ScreenActions,
} from "./screens/screens";
import { IntegrationsScreen } from "./screens/IntegrationsScreen";

const routeFromHash = (): RouteKey => {
  const candidate = location.hash.replace(/^#\/?/, "") as RouteKey;
  return ["overview", "farm", "grows", "twin", "alerts", "history", "inventory", "automation", "devices", "integrations", "settings"].includes(candidate) ? candidate : "overview";
};

type ApplicationRepository = FarmRepository & Partial<Pick<BrowserFarmRepository, "importReplace" | "readBackup">> & Partial<IntegrationClient> & { issueCommand?: (intent: { targetChannelId: string; value: number | boolean; reason: string }) => Promise<unknown> };

/** The integration client, when the runtime offers one (only the server runtime does). */
const integrationClientOf = (repository: ApplicationRepository): IntegrationClient | undefined =>
  repository.listIntegrations && repository.listDiscovered && repository.adoptDevice && repository.permitJoin ? repository as IntegrationClient : undefined;

export function App({ repository, runtimeMode = "browser" }: { repository: ApplicationRepository; runtimeMode?: RuntimeMode }) {
  const [data, setData] = useState<FarmData>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const reportError = useCallback((cause: unknown) => setError(cause instanceof Error ? cause.message : "Farm operation failed"), []);
  const [route, setRouteState] = useState<RouteKey>(routeFromHash);
  const [selection, setSelection] = useState<Selection>();

  useEffect(() => {
    let active = true, request = 0;
    const reload = () => {
      const id = ++request;
      void repository.load().then((value) => { if (active && id === request) setData(value); }).catch((cause) => { if (active && id === request) reportError(cause); }).finally(() => { if (active && id === request) setLoading(false); });
    };
    reload();
    const unsubscribe = repository.subscribe(reload);
    return () => { active = false; unsubscribe(); };
  }, [repository, reportError]);
  useEffect(() => { const listener = () => setRouteState(routeFromHash()); window.addEventListener("hashchange", listener); return () => window.removeEventListener("hashchange", listener); }, []);
  const setRoute = useCallback((next: RouteKey) => { setRouteState(next); history.replaceState(null, "", `${location.pathname}${location.search}#/${next}`); }, []);
  const persist = useCallback(async (next: FarmData) => { await repository.replace(next); }, [repository]);
  const edit = useCallback((mutator: (draft: FarmData) => void) => { void repository.update(mutator).catch(reportError); }, [repository, reportError]);

  const loadPilot = useCallback(() => {
    if (runtimeMode !== "browser") return;
    void persist(tickSimulator(pilotData(), new Date().toISOString(), 1)).then(() => { clearStoredLayouts(); setSelection(undefined); setRoute("overview"); }).catch(reportError);
  }, [persist, runtimeMode, setRoute, reportError]);
  const reset = useCallback(() => { void repository.clear().then(() => { clearStoredLayouts(); setSelection(undefined); }).catch(reportError); }, [repository, reportError]);

  const actions = useMemo<ScreenActions>(() => ({
    refreshSimulator: () => { if (runtimeMode === "browser" && data) edit((draft) => Object.assign(draft, tickSimulator(draft))); },
    command: (channelId, value, reason) => {
      if (!data) return;
      if (runtimeMode === "server" && repository.issueCommand) {
        void repository.issueCommand({ targetChannelId: channelId, value, reason }).catch(reportError);
      } else if (runtimeMode === "browser") {
        edit((draft) => Object.assign(draft, applySimulatedCommand(draft, { targetChannelId: channelId, value, reason })));
      }
    },
    select: (next) => { setSelection(next); if (next) setRoute("twin"); },
    navigate: setRoute,
    acknowledgeAlert: (alertId) => { edit((next) => { const index = next.alerts.findIndex((entry) => entry.id === alertId); if (index >= 0) next.alerts[index] = acknowledgeAlert(next.alerts[index], "Local Operator", new Date().toISOString()); }); },
    resolveAlert: (alertId) => { edit((next) => { const index = next.alerts.findIndex((entry) => entry.id === alertId); if (index >= 0) next.alerts[index] = resolveAlert(next.alerts[index], new Date().toISOString()); }); },
    addObservation: (notes, severity, growId) => { if (!notes.trim()) return; edit((next) => { const position = !growId && selection?.type === "plant_position" ? next.plant_positions.find((entry) => entry.id === selection.id) : undefined, grow = next.grow_cycles.find((entry) => entry.id === (growId ?? position?.grow_cycle_id)); if (!grow) return; const now = new Date().toISOString(); next.observations.push({ id: crypto.randomUUID(), grow_cycle_id: grow.id, target_type: position ? "plant_position" : "grow_cycle", target_id: position?.id ?? grow.id, category: "general", severity, notes, observed_at: now, media_ids: [] }); next.events.push({ id: crypto.randomUUID(), type: "observation.recorded", occurred_at: now, actor: "Local Operator", entity_type: "grow_cycle", entity_id: grow.id, summary: notes }); }); },
    addInventoryAdjustment: (itemId, quantity, reason) => { if (!Number.isFinite(quantity) || quantity === 0) return; edit((next) => { const item = next.inventory_items.find((entry) => entry.id === itemId); if (!item) return; next.inventory_adjustments.push({ id: crypto.randomUUID(), item_id: itemId, occurred_at: new Date().toISOString(), quantity, unit: item.unit, reason }); }); },
    toggleRule: (ruleId) => { edit((next) => { const rule = next.automation_rules.find((entry) => entry.id === ruleId); if (rule) rule.enabled = !rule.enabled; }); },
    setDeviceOnline: (deviceId, online) => { if (runtimeMode === "browser" && data) edit((draft) => Object.assign(draft, setDeviceOnline(draft, deviceId, online))); },
    exportArchive: (includeMedia) => { if (!data || !repository.readBackup) return; void repository.readBackup(includeMedia).then(({ data: snapshot, media }) => { const facilities = new Set([DEFAULT_LAYOUT_OWNER, ...snapshot.facilities.map((facility) => facility.id)]), archive = createArchive(snapshot, { media, layouts: readStoredLayouts().filter((entry) => facilities.has(entry.facility_id)) }), blob = new Blob([serializeArchive(archive)], { type: "application/json" }), url = URL.createObjectURL(blob), anchor = document.createElement("a"); anchor.href = url; anchor.download = `grownerve-${new Date().toISOString().slice(0, 10)}.grownerve.json`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }).catch(reportError); },
    importArchive: async (archive) => { if (!repository.importReplace) throw new Error("Import is unavailable in this runtime"); writeStoredLayouts((await repository.importReplace(archive)).layouts ?? []); setData(await repository.load()); setRoute("overview"); },
    reset,
    loadPilot,
    updateFarm: async (mutator) => { await repository.update(mutator); },
  }), [data, edit, reportError, repository, reset, selection, setRoute, loadPilot, runtimeMode]);

  const hasFarm = data !== undefined;
  useEffect(() => {
    if (!hasFarm || runtimeMode !== "browser") return;
    const interval = window.setInterval(() => edit((draft) => Object.assign(draft, tickSimulator(draft))), 30_000);
    return () => window.clearInterval(interval);
  }, [hasFarm, edit, runtimeMode]);

  if (loading) return <div className="gn-loading"><div className="gn-loading-mark"><Leaf /></div><p>Opening farm…</p></div>;
  if (!data && error) return <main className="gn-welcome"><p role="alert">{error}</p><button className="gn-button" onClick={() => location.reload()}>Reload</button></main>;
  if (!data) return <FirstRun repository={repository} onPilot={loadPilot} onCreated={setData} runtimeMode={runtimeMode} />;

  const screen = (() => {
    switch (route) {
      case "farm": return <FarmScreen data={data} actions={actions} />;
      case "grows": return <GrowCyclesScreen data={data} actions={actions} />;
      case "twin": return <TwinScreen data={data} selection={selection} actions={actions} runtimeMode={runtimeMode} />;
      case "alerts": return <AlertsScreen data={data} actions={actions} />;
      case "history": return <HistoryScreen data={data} />;
      case "inventory": return <InventoryScreen data={data} actions={actions} />;
      case "automation": return <AutomationScreen data={data} actions={actions} runtimeMode={runtimeMode} />;
      case "devices": return <DevicesScreen data={data} actions={actions} runtimeMode={runtimeMode} />;
      case "integrations": return <IntegrationsScreen data={data} runtimeMode={runtimeMode} client={integrationClientOf(repository)} onOpenDevices={() => setRoute("devices")} />;
      case "settings": return <SettingsScreen data={data} runtimeMode={runtimeMode} actions={actions} />;
      default: return <OverviewScreen data={data} actions={actions} runtimeMode={runtimeMode} />;
    }
  })();
  return <AppShell route={route} onRoute={setRoute} runtimeMode={runtimeMode} alertCount={data.alerts.filter((entry) => entry.status !== "resolved").length}>{error && <div className="gn-callout warning" role="alert"><span>{error}</span><button className="gn-button" onClick={() => setError(undefined)}>Dismiss</button></div>}{screen}</AppShell>;
}

function FirstRun({ repository, onPilot, onCreated, runtimeMode }: { repository: ApplicationRepository; onPilot: () => void; onCreated: (data: FarmData) => void; runtimeMode: RuntimeMode }) {
  const [error, setError] = useState<string>();
  const createFarm = async () => { const data = emptyFarmData(); data.facilities.push({ id: crypto.randomUUID(), name: "My Indoor Farm", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); try { await repository.replace(data); onCreated(data); } catch (cause) { setError(cause instanceof Error ? cause.message : "Farm creation failed"); } };
  const importArchive = async (file?: File) => { if (!file || !repository.importReplace) return; try { setError(undefined); if (file.size > MAX_ARCHIVE_FILE_BYTES) throw new Error("Archive exceeds 80 MiB"); writeStoredLayouts((await repository.importReplace(JSON.parse(await file.text()))).layouts ?? []); const data = await repository.load(); if (data) onCreated(data); } catch (cause) { setError(cause instanceof Error ? cause.message : "Import failed"); } };
  return <main className="gn-welcome"><div className="gn-welcome-brand"><div><Leaf /></div><span>GrowNerve</span></div><section><p className="gn-eyebrow">Local-first farm intelligence</p><h1>Welcome to GrowNerve</h1><p>{runtimeMode === "browser" ? "Start a private farm in this browser, explore the deterministic pilot tent, or restore a complete portable archive." : "Create the first server-backed farm configuration."}</p><div className="gn-welcome-actions"><button aria-label="Create farm" className="gn-welcome-card" onClick={createFarm}><span><Plus /></span><div><strong>Create farm</strong><p>{runtimeMode === "browser" ? "Start empty with IndexedDB persistence." : "Create the server-backed farm state."}</p></div></button>{runtimeMode === "browser" && <button aria-label="Load pilot example" className="gn-welcome-card featured" onClick={onPilot}><span><Leaf /></span><div><strong>Load pilot example</strong><p>Explore the 3 × 3 ft DWC reference grow.</p></div></button>}{runtimeMode === "browser" && <label className="gn-welcome-card"><span><FileUp /></span><div><strong>Import .grownerve.json</strong><p>Validate and restore a portable backup.</p></div><input type="file" accept=".json,.grownerve.json" onChange={(event) => void importArchive(event.target.files?.[0])} /></label>}</div>{error && <p className="gn-error">{error}</p>}{runtimeMode === "browser" && <p className="gn-welcome-note"><Download size={14} /> Your data stays local and remains exportable.</p>}</section></main>;
}

export const defaultBrowserRepository = new BrowserFarmRepository();
