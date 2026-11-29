import { describe, expect, it } from "vitest";
import { pilotData } from "../runtime/pilotData";
import { allowedCommandValue, commandBounds } from "./commandBounds";

describe("explicit command bounds", () => {
  it("rejects unsafe, nonfinite and incorrectly typed values", () => {
    const fan = pilotData().channels.find((channel) => channel.key === "fan.speed.command")!;
    expect(allowedCommandValue(fan, 55)).toBe(true);
    expect(allowedCommandValue(fan, 10)).toBe(false);
    expect(allowedCommandValue(fan, NaN)).toBe(false);
    expect(allowedCommandValue(fan, true)).toBe(false);
    expect(commandBounds({ ...fan, safe_minimum: 90, safe_maximum: 40 })).toBeUndefined();
    expect(commandBounds({ ...fan, unit: "degC" })).toBeUndefined();
  });
  it("enforces a boolean channel's allowed states", () => {
    const light = pilotData().channels.find((channel) => channel.key === "light.state.command")!;
    expect(allowedCommandValue(light, true)).toBe(true);
    expect(allowedCommandValue(light, 1)).toBe(false);
    expect(allowedCommandValue({ ...light, safe_maximum: 0 }, true)).toBe(false);
  });
});
