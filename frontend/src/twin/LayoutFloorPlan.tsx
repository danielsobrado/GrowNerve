import { isLamp } from "./componentCatalog";
import { connectionGeometry } from "./layoutConnections";
import { displayName, footprint, type TentLayout } from "./tentLayout";

export function LayoutFloorPlan({ layout, onSelect }: { layout: TentLayout; onSelect: (id: string) => void }) {
  const [width, , depth] = layout.tent;
  const padding = Math.max(width, depth) * .06;
  return <svg className="gn-layout-plan" viewBox={[-width / 2 - padding, -depth / 2 - padding, width + padding * 2, depth + padding * 2].join(" ")} role="group" aria-label="Top view equipment plan">
    <rect x={-width / 2} y={-depth / 2} width={width} height={depth} fill="#17251e" stroke="#81958a" strokeWidth={padding * .08} />
    {connectionGeometry(layout).map(({ connection, start, end }) => <line key={connection.id} x1={start[0]} y1={start[2]} x2={end[0]} y2={end[2]} stroke="#58b9ed" strokeWidth={padding * .08} strokeDasharray={padding * .18} />)}
    {[...layout.items].sort((a, b) => a.position[1] - b.position[1]).map((item) => {
      const [w, , d] = footprint(item);
      const [x, , z] = item.position;
      return <g key={item.id} role="button" tabIndex={0} aria-label={displayName(item)} onClick={() => onSelect(item.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onSelect(item.id); } }}>
        <title>{displayName(item)} · elevation {item.position[1]} m</title>
        <rect x={x - w / 2} y={z - d / 2} width={w} height={d} fill={isLamp(item.kind) ? "#e3ce7a" : "#8ec6a0"} fillOpacity={.36} stroke="#bad7bd" strokeWidth={padding * .06} />
      </g>;
    })}
  </svg>;
}
