import { useState } from "react";
import { portsFor } from "./componentCatalog";
import { displayName } from "./tentLayout";
import type { TentEditor } from "./tentEditor";
import { addConnection, connectionGeometry, removeConnection, type ConnectionEndpoint } from "./layoutConnections";

export function LayoutConnections({ editor }: { editor: TentEditor }) {
  const [source, setSource] = useState(""), [destination, setDestination] = useState("");
  const endpoints = editor.layout.items.flatMap((item) => portsFor(item.kind).map((port) => ({
    endpoint: { itemId: item.id, portId: port.id }, item, port, key: JSON.stringify([item.id, port.id]),
  })));
  const from = endpoints.find((entry) => entry.key === source && entry.port.direction === "out");
  const targets = endpoints.filter((entry) => from && entry.port.direction === "in" && entry.port.medium === from.port.medium && entry.item.id !== from.item.id);
  const to = targets.find((entry) => entry.key === destination);
  const links = connectionGeometry(editor.layout);
  const label = (entry: { endpoint: ConnectionEndpoint; item: typeof editor.layout.items[number] }) => `${displayName(entry.item)} · ${entry.endpoint.portId.replaceAll("_", " ")}`;
  const itemName = (id: string) => { const item = editor.layout.items.find((entry) => entry.id === id); return item ? displayName(item) : id; };
  return <section>
    <h3>Physical connections</h3>
    <div className="gn-object-fields">
      <label>Output<select aria-label="Connection source" value={from?.key ?? ""} onChange={(event) => { setSource(event.target.value); setDestination(""); }}><option value="">Choose output</option>{endpoints.filter((entry) => entry.port.direction === "out").map((entry) => <option key={entry.key} value={entry.key}>{label(entry)} ({entry.port.medium})</option>)}</select><span /></label>
      <label>Input<select aria-label="Connection destination" value={to?.key ?? ""} onChange={(event) => setDestination(event.target.value)}><option value="">Choose input</option>{targets.map((entry) => <option key={entry.key} value={entry.key}>{label(entry)}</option>)}</select><span /></label>
    </div>
    <button className="gn-button" disabled={!from || !to} onClick={() => {
      if (from && to && editor.commit((layout) => addConnection(layout, { id: crypto.randomUUID(), from: from.endpoint, to: to.endpoint }))) { setSource(""); setDestination(""); }
    }}>Add connection</button>
    {links.map(({ connection, medium, length }) => <div key={connection.id} className="gn-object-keys">
      <p>{itemName(connection.from.itemId)} → {itemName(connection.to.itemId)} · {medium} · {length.toFixed(2)} m straight-line</p>
      <button className="gn-text-button" onClick={() => editor.commit((layout) => removeConnection(layout, connection.id))}>Remove connection</button>
    </div>)}
    <p className="gn-object-keys">Conceptual ports only. Length is a straight-line lower bound, not a routed hose or cable length. No actuator control is implied.</p>
  </section>;
}
