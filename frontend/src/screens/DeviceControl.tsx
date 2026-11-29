import { useState } from "react";
import { Pause, Play } from "lucide-react";
import type { Channel, Device, RuntimeMode } from "../domain/model";
import { allowedCommandValue, commandBounds } from "../domain/commandBounds";

export function DeviceControl({ device, channel, runtimeMode, label, onCommand }: { device: Device; channel: Channel; runtimeMode: RuntimeMode; label: string; onCommand: (id: string, value: number | boolean, reason: string) => void }) {
  const bounds = commandBounds(channel);
  const [requested, setRequested] = useState<number>();
  const disabled = !device.online || (runtimeMode === "browser" && (!device.simulated || !!device.integration));
  const send = (value: boolean | number) => {
    if (!disabled && allowedCommandValue(channel, value)) onCommand(channel.id, value, runtimeMode === "browser" ? "manual browser control" : "manual operator control");
  };
  if (!bounds) return <p className="gn-error">{channel.name}: unsupported or invalid command bounds.</p>;
  if (channel.value_type === "boolean") {
    const choices = device.state === undefined ? [false, true] : [!device.state];
    return <div className="gn-device-control">{choices.map((value) => <button key={String(value)} className="gn-button" disabled={disabled || !allowedCommandValue(channel, value)} onClick={() => send(value)}>{value ? <Play size={15} /> : <Pause size={15} />}{value ? "Turn on" : "Turn off"}</button>)}</div>;
  }
  const observed = device.output_percent;
  const value = requested ?? (typeof observed === "number" && Number.isFinite(observed) ? Math.min(bounds.max, Math.max(bounds.min, observed)) : bounds.min);
  const valid = allowedCommandValue(channel, value);
  return <div className="gn-device-control">
    <input aria-label={label} type="range" min={bounds.min} max={bounds.max} step="any" value={value} disabled={disabled} onChange={(event) => setRequested(Number(event.target.value))} />
    <strong>{value}%</strong>
    <button className="gn-button primary" disabled={disabled || !valid} onClick={() => send(value)}>Apply</button>
  </div>;
}
