import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { isLamp } from "./componentCatalog";
import { ConnectionLines } from "./ConnectionLines";
import { AirParticles } from "./designer/AirParticles";
import { EquipmentModel } from "./designer/EquipmentModel";
import { ConditionSlice, ObjectLabels, SensorFields, SnapGrid } from "./designer/Overlays";
import { PlacedObject, SelectionHandles } from "./designer/PlacedObject";
import { pressClaimed } from "./designer/pointerGuard";
import { AlignmentGuides, BoundsHologram, ClearanceDimensions, TONES } from "./designer/SelectionVisuals";
import { useDesignerKeys } from "./designer/useDesignerKeys";
import { usePointerPlacement } from "./designer/usePointerPlacement";
import { GrowTent } from "./models/GrowModels";
import type { TwinPerformanceProfile } from "./performance";
import { placeAlongRay } from "./placement/snapping";
import { FixtureLights } from "./rendering/FixtureLights";
import { GRAPHICS } from "./rendering/graphicsConfig";
import { BouncedLight } from "./rendering/IrradianceVolume";
import { daylight, lightExposure, mixedTint } from "./rendering/lightExposure";
import { Stage } from "./rendering/Stage";
import { useDisposable } from "./rendering/useDisposable";
import { sliceConditions } from "./simulation/conditions";
import { sunAt } from "./simulation/sun";
import type { CameraPreset, TentEditor } from "./tentEditor";
import { updateItem, type TentLayout, type Vec3 } from "./tentLayout";

/** Boundary markers for an outdoor plot, replacing the tent enclosure. */
function OutdoorPlot({ width, height, depth }: { width: number; height: number; depth: number }) {
  const outline = useMemo(() => {
    const w = width / 2, d = depth / 2, y = .012;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-w, y, -d, w, y, -d, w, y, -d, w, y, d, w, y, d, -w, y, d, -w, y, d, -w, y, -d], 3));
    return geometry;
  }, [width, depth]);
  useDisposable(outline);
  return <>
    <lineSegments geometry={outline}><lineBasicMaterial color="#f2d15b" transparent opacity={.7} /></lineSegments>
    {/* Faint posts mark the height limit at the corners. */}
    {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x * width / 2, height / 2, z * depth / 2]}><boxGeometry args={[.02, height, .02]} /><meshBasicMaterial color="#f2d15b" transparent opacity={.18} depthWrite={false} /></mesh>)}
  </>;
}

const VIEW_DIRECTIONS: Record<CameraPreset, Vec3> = { perspective: [1, .875, 1.25], top: [0, 2.2, .001], front: [0, .12, 2.1], side: [2.1, .12, 0] };
const REFERENCE_SPAN = 2.4, REFERENCE_DISTANCE = 4;

/** Refits when the space changes a lot or a preset is requested, so small edits never jump the view. */
function useCameraFraming(editor: TentEditor, span: number) {
  const camera = useThree((state) => state.camera);
  const { environment } = editor.layout, { preset, request } = editor.camera;
  const fitted = useRef<{ environment: string; span: number; request: number } | undefined>(undefined);
  useEffect(() => {
    const last = fitted.current;
    if (last && last.request === request && last.environment === environment && span <= last.span * 1.25 && span >= last.span * .5) return;
    const distance = span > REFERENCE_SPAN ? REFERENCE_DISTANCE * span / REFERENCE_SPAN : REFERENCE_DISTANCE * Math.max(.4, span / REFERENCE_SPAN * .72);
    if (last || request || span > REFERENCE_SPAN) camera.position.set(...VIEW_DIRECTIONS[preset].map((value) => value * distance) as Vec3);
    fitted.current = { environment, span, request };
  }, [camera, environment, span, preset, request]);
}

function TentShell({ tent, quality }: { tent: Vec3; quality: TwinPerformanceProfile }) {
  // Tent model extents: 0.98 m clear width and 0.9725 m height above its floor.
  return <group position={[0, tent[1] * .4725 / .9725, 0]} scale={[tent[0] / .98, tent[1] / .9725, tent[2] / .98]}><GrowTent quality={quality} /></group>;
}

const NOTHING: string[] = [], NO_ITEMS: TentLayout["items"] = [];
const orbitDistance = ([width, , depth]: TentLayout["tent"]) => Math.max(30, Math.max(width, depth) * 2.5);

export function TentDesignerScene({ editor, quality }: { editor: TentEditor; quality: TwinPerformanceProfile }) {
  const { layout, overlays } = editor;
  const [width, height, depth] = layout.tent;
  const outdoor = layout.environment === "outdoor";
  const canvas = useThree((state) => state.gl.domElement);
  const span = Math.max(width, depth, height * .9);
  useCameraFraming(editor, span);
  useDesignerKeys(editor);
  useEffect(() => { canvas.dataset.tentLayout = JSON.stringify(layout); return () => { delete canvas.dataset.tentLayout; }; }, [canvas, layout]);
  const { preview, placement, ghost, dragging, beginDrag } = usePointerPlacement(editor);
  const conflicts = placement?.conflicts ?? NOTHING;
  const selectedItem = preview.items.find((entry) => entry.id === editor.selected);

  const latest = useRef(editor);
  useEffect(() => { latest.current = editor; });
  const select = useCallback((id: string) => latest.current.select(id), []);
  const grab = useCallback(({ id }: TentLayout["items"][number], event: PointerEvent) => {
    const item = latest.current.layout.items.find((entry) => entry.id === id);
    if (!item) return;
    if (latest.current.selected !== item.id) latest.current.select(item.id); beginDrag(item, event);
  }, [beginDrag]);

  const { lightsOn } = editor.settings;
  // Switched-off fixtures look dark without touching their saved dimmer setting.
  const liveProps = useMemo(() => new Map(editor.following ? editor.running.items.map((item) => [item.id, item.props]) : []), [editor.following, editor.running]);
  const runningItems = useMemo(() => liveProps.size ? preview.items.map((item) => ({ ...item, props: liveProps.get(item.id) ?? item.props })) : preview.items, [liveProps, preview.items]);
  const shownItems = useMemo(() => lightsOn ? runningItems : runningItems.map((item) => isLamp(item.kind) ? { ...item, props: { ...item.props, output: 0 } } : item), [lightsOn, runningItems]);
  const { simulation, settings, quantity, sliceHeight } = editor;
  const exposure = useMemo(() => lightExposure(layout), [layout]), tint = useMemo(() => mixedTint(layout), [layout]);
  const sun = useMemo(() => outdoor ? daylight(sunAt(settings.hour, settings.latitude, settings.dayOfYear)) : undefined, [outdoor, settings.hour, settings.latitude, settings.dayOfYear]);
  const slice = useMemo(() => overlays.slice ? sliceConditions(simulation, quantity, layout.tent, sliceHeight) : undefined, [overlays.slice, simulation, quantity, layout.tent, sliceHeight]);
  const growing = settings.lightsOn && layout.items.some((item) => isLamp(item.kind) && Number(item.props.output) > 0);
  const studio = !overlays.studio ? GRAPHICS.studioLevel.dark : growing ? GRAPHICS.studioLevel.growLights : 1;

  return <>
    <Stage quality={quality} span={span} plot={outdoor ? { width, depth } : undefined} level={studio} sun={sun} />
    <BouncedLight result={outdoor ? undefined : simulation.light} tint={tint} scale={exposure} />
    {outdoor ? <OutdoorPlot width={width} height={height} depth={depth} /> : overlays.walls && <Suspense fallback={null}><TentShell tent={layout.tent} quality={quality} /></Suspense>}
    <FixtureLights items={settings.lightsOn ? runningItems : NO_ITEMS} quality={quality} beams={overlays.beams} exposure={exposure} />
    <ConnectionLines layout={preview} />
    <SnapGrid width={width} depth={depth} step={layout.grid} />
    {slice && <ConditionSlice slice={slice} quantity={quantity} height={sliceHeight} tent={layout.tent} />}
    {overlays.airflow && simulation.air && <AirParticles air={simulation.air} tent={layout.tent} share={quality.geometryScale} />}
    <SensorFields items={overlays.sensing ? preview.items : selectedItem ? [selectedItem] : []} />
    {overlays.labels && <ObjectLabels layout={layout} simulation={simulation} farm={editor.farm} selected={editor.selected} />}
    <mesh scale={[width, depth, 1]} rotation={[-Math.PI / 2, 0, 0]} position={[0, .015, 0]} onClick={(event) => {
      // Only a genuine click (not the end of a handle or orbit drag) counts.
      if (editor.pending || event.delta > 4 || pressClaimed()) return;
      if (!editor.placing || !editor.item) { editor.select(undefined); return; }
      event.stopPropagation();
      const target = placeAlongRay(layout, editor.item, { origin: event.ray.origin.toArray() as Vec3, direction: event.ray.direction.toArray() as Vec3 }, editor.snap);
      if (target) editor.commit((current) => updateItem(current, target.item));
    }}><planeGeometry /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>
    {shownItems.map((item) => <PlacedObject key={item.id} item={item} quality={quality} selected={item.id === editor.selected} interactive={!editor.pending && !editor.placing}
      blocked={conflicts.includes(item.id) || (dragging && conflicts.length > 0 && item.id === editor.selected)} onSelect={select} onGrab={grab} />)}
    {selectedItem && !dragging && <SelectionHandles item={selectedItem} editor={editor} menu />}
    {selectedItem && !selectedItem.parentId && <ClearanceDimensions item={selectedItem} tent={layout.tent} />}
    {ghost && <><group position={ghost.item.position}><EquipmentModel item={ghost.item} quality={quality} /></group><BoundsHologram item={ghost.item} tone={conflicts.length ? TONES.blocked : TONES.ready} /></>}
    {placement && placement.guides.length > 0 && <AlignmentGuides guides={placement.guides} />}
    <OrbitControls makeDefault minDistance={.5} maxDistance={orbitDistance(layout.tent)} maxPolarAngle={Math.PI / 2.02} target={[0, height / 2, 0]} />
  </>;
}
