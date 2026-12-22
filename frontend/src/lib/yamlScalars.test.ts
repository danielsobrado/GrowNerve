import { describe, expect, it } from "vitest";
import { parseYamlScalars } from "./yamlScalars";

describe("flat YAML config", () => {
  const config = parseYamlScalars('# heading\nsize: 1.5 # metres\ncolor: "#a1b2c3"\nenabled: true\nsteps: [1, 2.5, 5]\nempty:\n', "test");
  it("reads typed values and ignores comments", () => {
    expect(config.number("size")).toBe(1.5);
    expect(config.text("color")).toBe("#a1b2c3");
    expect(config.boolean("enabled")).toBe(true);
    expect(config.numbers("steps")).toEqual([1, 2.5, 5]);
  });
  it("rejects missing and mistyped values", () => {
    expect(() => config.number("missing")).toThrow(/Missing test value/);
    expect(() => config.text("empty")).toThrow(/Missing/);
    expect(() => config.number("color")).toThrow(/numeric/);
    expect(() => config.boolean("size")).toThrow(/boolean/);
    expect(() => config.numbers("size")).toThrow(/list/);
    expect(() => parseYamlScalars("nonsense", "test")).toThrow(/Invalid test config line/);
  });
});
