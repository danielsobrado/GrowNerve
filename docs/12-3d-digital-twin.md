# 12 — 3D Digital Twin and Three.js

## Product role

The 3D view is an operational digital twin, not a visualization demo. Interactive objects bind to GrowNerve domain entities and share the same identities used by tables, alerts, history, and commands.

```text
Grow tent        -> Zone UUID
Reservoir        -> Reservoir UUID
Plant            -> PlantPosition UUID
Fan / light      -> Device UUID
Sensor visual    -> Device UUID and bound Channel UUIDs
```

The authoritative operational identity remains:

```text
(entity_type, entity_id)
```

Do not introduce a second component-instance identity for the same operational object.

See `24-component-plugin-system.md` for the declarative component model that will replace hard-coded visual profiles.

## What is implemented now

The current twin is working software and is the migration baseline.

Relevant files:

```text
frontend/src/domain/model.ts
frontend/src/twin/DigitalTwin.tsx
frontend/src/twin/sceneState.ts
frontend/src/runtime/pilotData.ts
```

Current behavior:

- React Three Fiber over Three.js
- one `WebGPURenderer` for every device; it switches to its WebGL 2 backend when WebGPU is missing, so shaders are written once in TSL
- `SceneLayout`/`SceneEntity` stored inside `FarmData`
- scene selection keyed by `(entity_type, entity_id)`
- detailed procedural pilot geometry: leaf rosettes and net baskets, framed reflective tent, reinforced DWC reservoir, LED bars, guarded fan, controller, and air pump
- profile-based rendering for `zone`, `reservoir`, `light`, `fan`, `plant`, `controller`, and `air_pump`
- optional reservoir cutaway showing fill level, two air stones, hoses, and illustrative roots under occupied positions
- profile-based radial actions
- HTML tooltip overlays
- fan animation, light state, reservoir level, and plant-health visuals
- shared selection between the normal UI and twin

The built-in model sources and asset notes are in [`frontend/src/twin/models`](../frontend/src/twin/models/README.md). Repeated hardware uses instancing; foliage detail follows the existing device quality profile. Saved pilot layouts gain missing controller/pump visuals using the existing device identities without rewriting farm data. Explicit device placements take precedence.

This is intentionally described as implemented. Component packs, component registry persistence, GLB pack import, topology ports, and MCP authoring are **not implemented yet**.

## Migration direction

Do not rewrite the twin from scratch.

The migration is additive:

```text
current SceneEntity
  entity_type
  entity_id
  profile
  position
  scale
        |
        v
add exact component_ref
        |
        v
registry resolves component definition
        |
        v
generic primitive/GLB renderer
        |
        v
remove profile dependency after compatibility period
```

The current procedural geometry becomes the first set of built-in primitive component definitions. This gives a deterministic before/after visual and interaction fixture.

## Rendering architecture

Target flow:

```text
FarmData / current domain state
            |
            +---- SceneLayout / SceneEntity
            |           |
            |           v
            |     exact component_ref
            |           |
            |           v
            |     Component Registry
            |           |
            +-----------+
                    |
                    v
           Scene Render State
                    |
          +---------+---------+
          |                   |
          v                   v
       Three.js            DOM UI
   geometry/materials   tooltip/radial/inspector
```

Three.js must not own farm semantics. Component definitions must not contain MQTT, HTTP, authorization, or physical-safety logic.

## Technology choices

### Three.js and React Three Fiber

React Three Fiber is already the integration layer and should remain unless measured problems justify changing it.

It currently provides:

- normal React composition
- Three.js event/raycast integration
- lifecycle integration with the application
- `@react-three/drei` helpers such as `Html` and `OrbitControls`

Do not introduce a second rendering framework.

### WebGPU first, WebGL fallback

`rendering/createTwinRenderer.ts` creates a `WebGPURenderer`, which uses WebGPU when an adapter exists and its own WebGL 2 backend otherwise. The renderer badge shows which backend is active.

Keep scene/domain logic independent of which renderer succeeds.

Do not create WebGPU-only product behavior unless there is a graceful supported fallback or the feature is explicitly optional.

## Scene entity binding

The existing domain model already provides the correct binding:

```ts
interface SceneEntity {
  entity_type: EntityType;
  entity_id: UUID;
  profile: string;
  position: [number, number, number];
  scale: [number, number, number];
}
```

The component migration extends this shape rather than replacing it:

```ts
component_ref
rotation?
configuration?
channel_bindings?
```

`profile` becomes temporary compatibility metadata.

Runtime `Object3D.userData` may cache resolved binding information, but it is an adapter detail. Application selection continues to carry domain identity only.

## Selection and picking

The current `entityKey(entity_type, entity_id)` approach is correct.

```text
3D hit
 -> entity key
 -> shared selection
 -> inspector/action state
```

Inverse navigation should continue to work:

```text
alert/table/search selection
 -> same entity key
 -> scene lookup
 -> highlight/focus
```

Raycasting is adequate for the pilot. Optimize only when measured scene size requires it:

- raycast only interactive objects
- use simple hit proxies for complex GLBs
- use instancing for repeated plants/components
- add GPU picking only after profiling proves raycasting insufficient

## Tooltips and overlays

Keep text UI in the DOM.

Current `Html` tooltips are the right direction because they provide:

- sharp text
- accessible HTML
- normal localization/layout
- simpler controls and confirmations

As the twin matures, tooltip data must show freshness/quality for live measurements and avoid presenting stale telemetry as current.

## Actions and radial menus

Today `sceneState.ts` maps `profile` to action names. That is a compatibility implementation, not the long-term extension point.

Target action resolution:

```text
component capabilities
 + entity type/state
 + bound logical Channels
 + runtime mode
 + authenticated role
 + physical safety policy where command-related
        |
        v
GrowNerve-owned action catalog
        |
        v
radial menu / inspector
```

Community component JSON must not be able to invent privileged actions. It can describe capabilities; GrowNerve decides which workflows exist and whether the current caller may invoke them.

## Dynamic render behavior

A fully generic component file should not mean arbitrary plugin code.

GrowNerve owns a small normalized render-state vocabulary, for example:

```text
selected
online/offline
alert severity
power on/off/pending
output ratio
fill ratio
measurement value/quality/freshness
growth stage
plant health
```

Built-in renderer behaviors consume that state:

```text
fan rotation      <- power/output
reservoir water   <- fill ratio
light emissive    <- power state
plant visual      <- growth/health
warning marker    <- alert severity
```

A declarative component may opt into supported behaviors. It does not ship JavaScript to implement them.

## Models and assets

### Primitive first

The current scene already demonstrates that simple geometry is enough for a useful operational twin.

The first component renderer should support:

```text
box
sphere
cylinder
plane
```

Those definitions should reproduce the existing pilot visuals before GLB support is refactored in.

### GLB second

Use `.glb` as the first authored-model format for component packs.

Requirements:

- real-world meters
- consistent orientation and pivot rules
- local assets only
- no remote model/texture references
- bounded file, triangle, node, texture, and animation budgets
- cache by immutable asset digest

Do not put imported GLB bytes inside the current whole-farm Dexie snapshot. See document 24 for registry/asset storage.

## Plants

Plants use the same component system but their visual state changes over time.

Initial strategy:

- discrete supported growth-stage visuals
- optional bounded scale/canopy interpolation
- health/attention overlay from current domain state

The visual is an operational representation, not a biological prediction.

## Camera behavior

Keep navigation simple for the pilot.

### Explore

Orbit/pan/zoom.

### Focus

Frame a selected entity while preserving understandable orientation.

### Presets — later as needed

Examples:

```text
Tent overview
Reservoir service view
Top-down plant view
Controller/electrical view
```

Avoid free-fly/CAD navigation until a larger facility demonstrates the need.

## Tent designer

The designer edits a layout file, never farm data. Equipment comes from `config/components.json` and plants from `config/crops.json`; each kind has either a Blender module or an entry in `models/proceduralRegistry.tsx`, and a unit test enforces that.

Placement rules live in `placement/` as pure functions:

- `mounts` says where a component may be installed: floor, surface, wall or ceiling
- `surfaces` lists the shelf heights that carry other objects
- `sockets` are fixed positions such as net cups and probe holes, with the kinds they accept
- `seat` is the share of a component that sinks into a socket

Snapping order is socket, then the nearest shelf, wall or floor under the pointer, then alignment with neighbours, then the grid. An object placed off the grid is stored with `free: true`, so changing the grid does not move it. `parentId` and `socket` record what carries an object; it follows that object and drops to the floor when the carrier is removed. Rotation is in 15° steps and collision checks use oriented boxes.

### Crops

Each entry in `config/crops.json` becomes a catalog component. To add a crop, add an entry; no code is needed unless it wants a new fruit shape or skin.

- `look` drives the generator in `models/plantGeometry.ts`: habit (stems or rosette), leaf shape, stems, fruit, flower, root or head, and support
- `physiology` sets peak photosynthesis, stomatal conductance and leaf area density for the simulation
- `guide` holds a daily light minimum and good level, and a comfortable air temperature range

Light guides marked `published` (lettuce, tomato, pepper, cucumber, strawberry) follow Michigan State University Extension's Urban Ag Series, part 2; where that table says only "more than", the listed good level is that figure. Every other guide value, and all physiology, is a typical estimate for the crop type and should be replaced with cultivar data where it matters.

### Live link, planning and advice

The inspector shows five tabs when nothing is selected.

| Tab | What it does | Code |
|---|---|---|
| Design | Contents, steady simulation, power and engineering estimates | `TentObjectPanel.tsx` |
| Live | Farm zone, links to devices, readings beside the model, correction of the model | `live/` |
| Day | Watering and light schedule, 24-hour chart, water left in each pot, tank life | `planning/timeline.ts`, `planning/water.ts` |
| Advice | Simulated improvements, comparison of kept designs | `advice/` |
| Plan | Calendar, expected harvest, yearly cost, shopping list | `planning/` |

**Storage.** A design lives in the farm document as `scene_layouts[].design`, with kept designs in `alternatives`, so it follows the farm to every browser and into archives. Browser storage keeps a draft until the farm has accepted it. If two people edit at once, the last save wins.

**Links.** An object may carry `link: { type, id }` for a device, reservoir or plant position. `config/live-channels.json` decides which channel answers for which quantity, by unit and name. "Follow real settings" runs linked lamps, fans and tanks at their reported level.

**Correction.** Averages of good readings from the last hour are compared with the model at the same spot. Lamp output is scaled by the median ratio. Air leakage and wall loss are fitted by pattern search with a gentle pull towards the present values. A fit that barely lowers the error is refused, because the cause then lies elsewhere. The result is stored with the design as `calibration` and can be removed.

**Days.** Air settles within minutes, so each hour is solved as a steady balance and only the water in each pot carries over. Water use slows once half the usable water is gone (the FAO-56 stress coefficient, `easy_water_share`). Media values are in `config/media.json`. Bare-soil evaporation and heat stored in equipment, water and walls are left out. Outdoor plots have no day simulation.

**Harvest.** Net CO₂ uptake over the simulated day becomes dry matter, which feeds an expolinear growth curve (Goudriaan and Monteith, 1990). Harvest index and dry-matter content turn that into fresh weight, capped at the crop's own ceiling. Schedules, yields and these shares are in each crop's `plan` in `config/crops.json`. They are typical estimates, not cultivar data.

**Advice.** `advisor.ts` proposes changes, simulates every one on a coarse grid in a worker, and lists those that lower a penalty built from the weights in `config/planning.yaml`. Suggestions are measured one at a time, so their effects do not simply add up.

**Costs.** No prices are built in. Anything without a price counts as zero, and the panel says so.

### Devices and instruments in the simulation

- An air conditioner is a coil at `cooling_coil_temperature`: its capacity is shared between cooling the air and condensing vapour the coil cannot hold.
- An evaporative cooler brings air part of the way (`evaporative_pad_effectiveness`) to its wet-bulb state, so it cools well only when the air is dry.
- Every device reports the electricity it draws at the solved balance, which the energy meter adds up.
- Instruments report simulated values where the model has them: canopy gap, dew point, leaf wetness, sap flow, CO₂ uptake, exhaust airflow, water level and weight lost to water use. Soil moisture and tension come from the day simulation. Sensors for quantities outside the model (nutrients, gases, particles, UV, motion, doors, insects, rain) can be placed and wired but show no reading.

### Simulation

`simulation/` solves light, air and climate in a web worker whenever something physical in the layout changes. Constants are in `config/simulation.yaml`. Room conditions and the sun settings belong to the session, not to the layout file.

| Part | Method | Leaves out |
| --- | --- | --- |
| Light | Monte Carlo photon tracing from each fixture's watts, dimmer, efficacy and beam angle, with reflection off lining and equipment and absorption with depth in foliage | Wavelength, mirror-like reflection, exact equipment shapes (boxes are used) |
| Outdoor light | Clear-sky sun and diffuse sky for a latitude, day and solar time | Clouds, surrounding buildings |
| Air | Incompressible flow on a staggered grid with fans, buoyancy, leaf drag and exhaust with passive floor vents | Turbulence below the cell size, ducts, fan curves |
| Climate | Steady heat, vapour and CO₂ balance with light-driven transpiration and photosynthesis per crop, plus heaters, air conditioners, dehumidifiers, misting and CO₂ injectors working towards their set points; the air solver adds the spatial pattern | Warm-up within the hour, on-off cycling, cooling coils whose temperature varies with load, measured cultivar data, evaporation from pots and tanks |

A fixture without a photon efficacy runs on the configured assumption and the panel says so. Air and climate are solved for closed tents only. Plant constants are estimates per crop. The results have been checked against analytic cases in `simulation.test.ts`, not against a real tent, so treat them as planning estimates.

The rendered grow light uses the same photon flux. Reflected light from the tracer is stored in a 3D volume that one custom light adds to every material, so bounce light in the scene matches the numbers. Exposure adapts to total lamp output.

## Scene editing boundary

Do not build a CAD editor.

Useful future editing is deliberately constrained:

- assign/replace component definition
- move/rotate/scale a scene binding
- place a new domain-backed visual
- bind compatible Channels
- connect supported physical ports
- snap compatible anchors
- save camera preset

Every saved result is explicit data. Do not rely on hidden editor state that must be replayed to reconstruct a layout.

## Command interaction

3D control uses the same command path as the rest of GrowNerve.

```text
select fan
 -> choose Set output
 -> submit command intent
 -> authorization
 -> safety/interlock validation
 -> durable command publication
 -> acknowledgement/state telemetry
 -> visual state changes
```

Do not visually claim that physical equipment changed merely because the request was sent.

Browser mode may acknowledge simulator commands and must keep simulated status clear.

## Performance rules

Performance goals are guidance, not unmeasured guarantees.

Priorities:

- no full scene reconstruction for one telemetry sample
- cache immutable component/model assets
- instance repeated geometry where worthwhile
- avoid high-poly hidden details
- keep dynamic material/state updates local
- dispose uncached Three.js resources explicitly
- measure desktop/tablet reference hardware before setting hard budgets

Do not add LOD systems, GPU compute or Meshopt/Draco simply because Three.js/WebGPU supports them. Add them when scene measurements justify the complexity.

### Shaders and effects

Custom shaders are TSL node materials in `frontend/src/twin/shaders`. Raw GLSL or WGSL is not used, because it would tie a material to one backend.

| File | Contents |
| --- | --- |
| `surfaces.ts` | Metal, polymer, terracotta, fabric and grow-media surfaces, plus layers over the CC0 textures |
| `effects.ts` | Foliage, lining, water, diodes, light shafts, mist and airflow |
| `overlays.ts` | Grid, selection shell, sensor coverage, light map and connection flow |
| `backdrop.ts` | Studio floor, outdoor ground and background |

`config/twin-graphics.yaml` holds the look and `config/twin-performance.yaml` decides what each device tier runs. Ambient occlusion is desktop only, bloom runs on desktop and tablet, and the low-power tier keeps the plain textured materials without shafts.

GPU resources made in a component go through `useDisposable`. Give a mesh `dispose={null}` when it can unmount before the component that owns its material or geometry.

## Testing strategy

### Existing compatibility tests

Preserve behavior around:

- `entityKey()` identity
- scene-index mapping
- profile-action compatibility during migration
- WebGPU/WebGL startup path
- browser/server selection behavior

### Component migration tests

Add:

- deterministic profile -> component-ref mapping
- same entity key before/after migration
- primitive definition resolves to expected renderer
- missing component dependency fails visibly
- channel bindings reference compatible existing Channels
- capability action resolution cannot grant unauthorized commands

### Browser/E2E

Cover:

- selecting a mesh selects the correct UUID
- alert/table selection focuses the same entity
- tooltip/current-state data is correct
- radial action invokes the expected normal workflow
- unsafe command rejection is visible
- imported valid component renders after registry persistence exists

### Visual regression

Use the deterministic pilot layout and stable camera as the comparison scene before and after the generic-renderer refactor.

Do not rely on pixel-perfect screenshots across WebGPU and WebGL; assert geometry placement, semantic state, and interaction correctness separately.

## Reference scene

The acceptance scene remains the real pilot:

```text
3 x 3 ft tent
240 W LED
circulation fan
30 L-class reservoir
four plant positions
two air-stone positions
air pump
ESP32/controller
sensor markers for air temperature/RH, water temperature, water level
```

The next meaningful 3D milestone is **not** a prettier scene. It is rendering this same scene from validated component definitions while preserving the exact existing domain identities and interaction behavior.
