import { describe, expect, it } from "vitest";
import { pilotData } from "./pilotData";
import { applySimulatedCommand, setDeviceOnline, tickSimulator } from "./simulator";

describe("browser simulator", () => {
  it("applies a bounded fan command through the lifecycle", () => {
    const data = pilotData();
    const result = applySimulatedCommand(data, { targetChannelId: data.channels.find((channel) => channel.key === "fan.speed.command")!.id, value: 55, reason: "test" }, "2026-09-01T12:00:00Z");
    expect(result.commands.at(-1)?.status).toBe("applied");
    expect(result.devices.find((device) => device.type === "fan")?.output_percent).toBe(55);
  });

  it("records rejection instead of bypassing a safety limit", () => {
    const data = pilotData();
    const result = applySimulatedCommand(data, { targetChannelId: data.channels.find((channel) => channel.key === "fan.speed.command")!.id, value: 10, reason: "test" }, "2026-09-01T12:00:00Z");
    expect(result.commands.at(-1)).toMatchObject({ status: "rejected", reason_code: "COMMAND_VALUE_OUT_OF_RANGE" });
  });

  it("generates quality-aware telemetry without changing channel identity", () => {
    const data = pilotData();
    const channelIds = data.channels.map((channel) => channel.id);
    const next = tickSimulator(data, "2026-09-01T12:00:00Z", 44);
    expect(next.measurements.length).toBeGreaterThan(data.measurements.length);
    expect(next.channels.map((channel) => channel.id)).toEqual(channelIds);
  });

  it("rejects unknown and offline targets and applies boolean commands", () => {
    const data = pilotData();
    expect(applySimulatedCommand(data, { targetChannelId: crypto.randomUUID(), value: 1, reason: "test" }).commands.at(-1)?.reason_code).toBe("CHANNEL_NOT_CONTROLLABLE");
    const fan = data.devices.find((entry) => entry.type === "fan")!;
    const offline = setDeviceOnline(data, fan.id, false);
    const fanChannel = offline.channels.find((entry) => entry.device_id === fan.id && entry.kind === "command")!;
    expect(applySimulatedCommand(offline, { targetChannelId: fanChannel.id, value: 50, reason: "test" }).commands.at(-1)?.reason_code).toBe("DEVICE_OFFLINE");
    const lightChannel = data.channels.find((entry) => entry.key === "light.state.command")!;
    expect(applySimulatedCommand(data, { targetChannelId: lightChannel.id, value: false, reason: "test" }).devices.find((entry) => entry.type === "light")?.state).toBe(false);
    expect(setDeviceOnline(offline, fan.id, true, "2026-09-01T12:00:00Z").devices.find((entry) => entry.id === fan.id)?.last_heartbeat).toBe("2026-09-01T12:00:00Z");
  });
});

describe("browser simulator and integration devices", () => {
  it("never invents readings for integration-managed devices", () => {
    const data = pilotData();
    const sensor = data.devices.find((device) => data.channels.some((channel) => channel.device_id === device.id && channel.kind === "measurement"))!;
    sensor.integration = { provider: "zigbee2mqtt", external_id: "0x1", adopted_at: "2026-09-30T00:00:00Z" };
    const next = tickSimulator(data, "2026-09-01T12:00:00Z", 44);
    const sensorChannels = new Set(data.channels.filter((channel) => channel.device_id === sensor.id).map((channel) => channel.id));
    expect(next.measurements.slice(data.measurements.length).some((measurement) => sensorChannels.has(measurement.channel_id))).toBe(false);
  });
});

describe("simulator isolation", () => {
  it("does not invent measurements or accept commands for imported physical devices", () => {
    const data = pilotData();
    for (const device of data.devices) device.simulated = false;
    const fan = data.channels.find((channel) => channel.key === "fan.speed.command")!;
    expect(tickSimulator(data).measurements).toEqual(data.measurements);
    expect(applySimulatedCommand(data, { targetChannelId: fan.id, value: 55, reason: "test" }).commands.at(-1)?.reason_code).toBe("NOT_SIMULATED_DEVICE");
    expect(setDeviceOnline(data, fan.device_id, false).devices).toEqual(data.devices);
  });
  it("rejects nonfinite and incorrectly typed commands", () => {
    const data = pilotData();
    const fan = data.channels.find((channel) => channel.key === "fan.speed.command")!;
    for (const value of [NaN, Infinity, true]) expect(applySimulatedCommand(data, { targetChannelId: fan.id, value, reason: "test" }).commands.at(-1)?.status).toBe("rejected");
  });
});
