import { useState } from "react";
import { climateEstimate, pumpHeadEstimate } from "./engineeringCalculators";

export function EngineeringCalculators() {
  const [air, setAir] = useState("24"), [humidity, setHumidity] = useState("60"), [leaf, setLeaf] = useState("24");
  const [lift, setLift] = useState("1.5"), [length, setLength] = useState("3"), [diameter, setDiameter] = useState("12"), [flow, setFlow] = useState("300"), [friction, setFriction] = useState("0.03"), [minor, setMinor] = useState("2");
  const n = (value: string) => value.trim() ? Number(value) : NaN;
  const fields = (items: [string, string, (value: string) => void][]) => <div className="gn-object-fields">{items.map(([label, value, set]) => <label key={label}>{label}<input aria-label={label} type="number" step="any" value={value} onChange={(e) => set(e.target.value)} /><span /></label>)}</div>;
  let climate: ReturnType<typeof climateEstimate> | undefined, pump: ReturnType<typeof pumpHeadEstimate> | undefined;
  try { climate = climateEstimate(n(air), n(humidity), n(leaf)); } catch { /* Invalid input is reported below. */ }
  try { pump = pumpHeadEstimate({ liftM: n(lift), pipeLengthM: n(length), diameterMm: n(diameter), flowLph: n(flow), frictionFactor: n(friction), minorLossK: n(minor) }); } catch { /* Invalid input is reported below. */ }
  return <section>
    <h3>Engineering calculators</h3>
    <details><summary>Climate / VPD</summary>
      {fields([["Air temperature (°C)", air, setAir], ["Relative humidity (%)", humidity, setHumidity], ["Leaf temperature (°C)", leaf, setLeaf]])}
      <p className="gn-object-keys" aria-live="polite">{climate ? `Leaf VPD: ${climate.vpdKpa.toFixed(2)} kPa · Dew point: ${climate.dewPointC.toFixed(1)} °C` : "Enter valid climate values."}</p>
    </details>
    <details><summary>Pump head</summary>
      {fields([["Static lift (m)", lift, setLift], ["Pipe length (m)", length, setLength], ["Internal diameter (mm)", diameter, setDiameter], ["Target flow (L/h)", flow, setFlow], ["Darcy friction factor", friction, setFriction], ["Minor-loss coefficient", minor, setMinor]])}
      <p className="gn-object-keys" aria-live="polite">{pump ? `Estimated head: ${pump.totalHeadM.toFixed(2)} m · Velocity: ${pump.velocityMps.toFixed(2)} m/s` : "Enter valid hydraulic values."}</p>
      <p className="gn-object-keys">Single pipe, steady water flow. Compare required head at target flow against the manufacturer's pump curve; this does not predict operating flow.</p>
    </details>
  </section>;
}
