import { describe, expect, it } from "vitest";
import { addConnection, connectionGeometry, portPosition, resolveEndpoint } from "./layoutConnections";
import { addItem, initialTentLayout, parseTentLayout, removeItem, updateItem } from "./tentLayout";

const setup = () => addItem(addItem(addItem(initialTentLayout(), "reservoir", "tank"), "irrigation_drip", "drip"), "air_pump", "air");
const water = { id: "water", from: { itemId: "tank", portId: "water_supply" }, to: { itemId: "drip", portId: "water_supply" } };

describe("physical connections", () => {
  it("validates and round-trips connections and removes links with deleted equipment", () => {
    const layout = addConnection(setup(), water);
    expect(parseTentLayout(JSON.stringify(layout))).toEqual(layout);
    expect(connectionGeometry(layout)[0].length).toBeGreaterThan(0);
    expect(removeItem(layout, "tank").connections).toEqual([]);
  });
  it("rejects incompatible media, duplicate links and capacity overrun", () => {
    const layout = addConnection(setup(), water);
    expect(() => addConnection(layout, { ...water, id: "duplicate" })).toThrow(/Duplicate connection/);
    expect(() => addConnection(layout, { id: "wrong", from: { itemId: "air", portId: "air_out" }, to: water.to })).toThrow(/Incompatible/);
    const other = addItem(layout, "irrigation_ring", "ring");
    expect(() => addConnection(other, { ...water, id: "overrun", to: { itemId: "ring", portId: "water_supply" } })).toThrow(/capacity/);
  });
  it("moves conceptual ports with equipment transforms", () => {
    const layout = setup();
    const rotated = updateItem(layout, { ...layout.items[0], rotation: 90 });
    const resolved = resolveEndpoint(rotated.items, water.from);
    if (!resolved) throw new Error("Missing port");
    const position = portPosition(resolved);
    expect(position[0]).toBeCloseTo(rotated.items[0].position[0]);
    expect(position[2]).toBeCloseTo(rotated.items[0].position[2] - rotated.items[0].size[0] / 2);
  });
});
