import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FarmData } from "../domain/model";
import { Card, formatDateTime, Status } from "../components/Status";
import { channelDiagnostics } from "../domain/diagnostics";
import { formatTelemetryValue } from "../twin/telemetry";

export function SensorDiagnostics({ data }: { data: FarmData }) {
  const channels = data.channels.filter((entry) => entry.kind === "measurement" || entry.kind === "state" || entry.kind === "counter");
  const [selected, setSelected] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(timer); }, []);
  const channel = channels.find((entry) => entry.id === selected) ?? channels[0];
  const diagnostics = useMemo(() => channel ? channelDiagnostics(channel, data.measurements, now) : undefined, [channel, data.measurements, now]);
  const chart = diagnostics?.recent.map((sample) => ({
    time: formatDateTime(sample.observed_at),
    value: sample.quality === "good" && Number.isFinite(sample.value) && (!channel?.unit || sample.unit === channel.unit) && Date.parse(sample.observed_at) <= now ? sample.value : null,
  })) ?? [];
  return <Card title="Sensor diagnostics" subtitle="Latest sample, freshness and statistics from up to 120 loaded samples">
    {!channel || !diagnostics ? <p>No measurement channels registered.</p> : <>
      <label>Channel <select aria-label="Diagnostic channel" value={channel.id} onChange={(event) => setSelected(event.target.value)}>{channels.map((entry) => <option key={entry.id} value={entry.id}>{data.devices.find((device) => device.id === entry.device_id)?.name ?? "Unknown device"} · {entry.name}</option>)}</select></label>
      <div className="gn-device-health">
        <div><span>Current trustworthy value</span><strong>{diagnostics.usable && diagnostics.latest ? formatTelemetryValue(diagnostics.latest.value, diagnostics.latest.unit) : "Unavailable"}</strong></div>
        <div><span>Latest sample quality</span><strong>{diagnostics.latest?.quality ?? "Missing"}</strong></div>
        <div><span>Freshness</span><Status tone={diagnostics.usable ? "ok" : "warning"}>{diagnostics.usable ? "Usable" : "Untrusted"}</Status></div>
        <div><span>Valid samples</span><strong>{diagnostics.trustedCount} / {diagnostics.recent.length}</strong></div>
        <div><span>Mean</span><strong>{diagnostics.mean === null ? "—" : formatTelemetryValue(diagnostics.mean, channel.unit)}</strong></div>
        <div><span>Standard deviation</span><strong>{diagnostics.standardDeviation === null ? "—" : diagnostics.standardDeviation.toFixed(3)}</strong></div>
        <div><span>Minimum / maximum</span><strong>{diagnostics.min === null ? "—" : `${diagnostics.min.toFixed(2)} / ${diagnostics.max?.toFixed(2)}`}</strong></div>
      </div>
      <div className="gn-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="time" hide /><YAxis domain={["auto", "auto"]} /><Tooltip /><Line dataKey="value" dot={false} connectNulls={false} stroke="#b66a12" /></LineChart></ResponsiveContainer></div>
      <table className="gn-table"><thead><tr><th>Observed</th><th>Value</th><th>Quality</th></tr></thead><tbody>{diagnostics.recent.slice(-10).reverse().map((sample, index) => <tr key={sample.id ?? `${sample.observed_at}-${index}`}><td>{formatDateTime(sample.observed_at)}</td><td>{sample.quality === "good" && Number.isFinite(sample.value) && (!channel.unit || sample.unit === channel.unit) && Date.parse(sample.observed_at) <= now ? formatTelemetryValue(sample.value, sample.unit) : "Unavailable"}</td><td>{sample.quality}</td></tr>)}</tbody></table>
    </>}
  </Card>;
}
