# CLAUDE.md

3D rail-building game — TresJS + Vue 3 + Vuetify.

## Commands

- `pnpm dev` — Vite dev server
- `pnpm build` — `vue-tsc && vite build`
- `pnpm test` — `vitest run` (`*.test.ts` next to the source; Node environment, no DOM. Helpers in `src/testing/`)
- `pnpm lint` — `biome lint .`
- `pnpm format` — `biome format . --write`

## Conventions

- TypeScript + Vue 3 SFC, Biome lint/format, vue-tsc type check, Vuetify 3
- Branch: `feat/<summary>` or `fix/<summary>`
- Small commits, Japanese messages OK
- PR: summarize changes and verification steps

## Architecture

### State Management

- `useGameStore` (Pinia Setup Store) — single source of truth for all game state
- `useStorageStore` (Pinia Options Store) — localStorage I/O
- All composables and child components import store directly — **zero props** pattern
- Components use `useGameStore()` + `storeToRefs()`, no prop drilling

### Key Components

- `RailPlayGame.vue` — orchestrator, pointer / click handling
- `RailPlayScene.vue` — 3D scene rendering (0 props, emits events)
- `RailSegment.vue` — one rail. Shape and placement come from `makeRailShape` (`railShape.ts`); the component disposes the geometry itself, because Tres does not dispose what is passed as `:geometry`
- `BuildPanel.vue` / `RunPanel.vue` / `CustomizePanel.vue` / `HelpDialog.vue` — all 0 props

### Geometry (`src/geometry/`)

Plain functions, no Vue and no store. Import from `src/geometry` (`index.ts` lists what other folders may use). Modules import one another in one direction only (top to bottom):

- `curveShapes.ts` — S-curve / U-turn shapes (arcs)
- `makeRail.ts` — `makeStraight` … `makeUTurn`, `transformRail`
- `railPath.ts` — `segmentLength`, `pathPose`, `railPose`, `slopeRise` (height along a slope / curve-slope; rendering and trains both use it), `switchPath`, `poseFromRailEnd`, `isFullStraight`
- `trackGraph.ts` — `railPorts`, `analyzeTrack` (connections and joint play)
- `makeSwitch.ts` — `makeSwitch` (separate because it needs `railPorts`)
- `trackside.ts` — `tracksideLayout`, `crossingGroup`; `placement.ts` — `canPlaceRail`, `canPlaceSlope`; `piers.ts` — pier candidates
- `trackEdit.ts` — changes to existing track, as functions from rails to a result: removable check, straight insertion, gap-closing removal, station / crossing conversion. The store only calls them with its state

### Composables

- `createRail(state, tool, x, z)` (`createRail.ts`) — plain function that decides the next rail from the cursor and the state (pass the store as is); returns `{ error }` if it can't be placed. Used by both placement and preview
- `useGhostPreview()` — ghost preview
- `useTrackRoute()` — a train's `Route` on the track graph (`store.trackGraph`): move, reverse, place at a point, car poses, occupied rails. No speed or timing
- `useTrainRunner()` — runs all trains (speed, station stops, spacing between trains), watches `store.trainKey` for reset. `tick(dt)` advances one frame without `requestAnimationFrame` (usable in headless checks)
  - Station stop: at a platform set to とまれ (`store.stopRailIds`) the train stops with its middle at the center of the platform and stays until it is set to すすめ. No dwell time, no per-train setting
- `useTrainPlacement(runner)` — run-mode pointer input: select / lift / place trains. Gets pointer rays from `RailPlayScene` (`scenePointer`), not Tres events
- `useCameraController()` — camera modes: orbit / front / follow
  - Follow: `utils/followCamera.ts` smooths the lead car's position / heading into `store.followPose`; `RailPlayScene` moves the camera and the OrbitControls target by its change each frame, so the angle / distance the user set (drag, zoom) is kept relative to the train
- `useUndoRedo()` — save/undo/redo (build mode only, max 50 states)
- `useKeyboardShortcuts({ rotatePlacement, resetPlacementRotation, flipTrainPlacement })` — all key handling. Ctrl / Shift act only when pressed and released alone (any other key, mouse button, drag, wheel or window blur cancels). Ignored in text fields and while a dialog is open
- `useSheetDrag(open, sheet)` — phone only (< 768px): the sidebar is a bottom sheet, opened / closed by dragging or tapping its handle. The hamburger button is for wider screens
- `useSaveLoad()` — auto-save (1.5s debounce), manual save (2 slots)
- `usePresets()` — preset track generators (oval, S-curve, slope, curve-slope, junction station, double track, night city). Curve-slope and night city are JSON in `src/data/`, in the save data format

### Types

- `types/rail.ts` — `Rail` union: Straight | Slope | Curve | CurveSlope | Station | Crossing | Switch | SCurve | UTurn (SCurve is never saved; only `switchPath` makes it)
- `types/gameObjects.ts` — `ToolType` (18 values), `HistoryState`, `TreeData`, `BuildingData`, `LampData`, `FerrisWheelData`, `PierData`
- `types/train.ts` — `Train` (per-train state), `TrainStatus`, `TrainPlacement`, `ScenePointer`
- `types/common.ts` — `Vec3`, `GameMode`, `TimeOfDay`, `Pose`, `CarPose`

### Coordinate System

- Three.js standard: X = east/west, Y = up, Z = north/south
- Rotation: Y-axis yaw, 45-degree snap for placement
- Grid snap: 1 unit; area limit: 25 units (`constants/area.ts`)

## Gotchas

### Vuetify

- `vite-plugin-vuetify` imports only the components / directives used in templates. Anything not written as a tag (e.g. `<component :is="...">`) must be imported by hand
- `main.ts` must import `vuetify/styles` before any component (CSS layer order)

### createRail

- Placement (`onPlaneClick`) and preview (`updateGhost`) must use the result of `createRail` as is. Don't adjust the rail afterwards, or the two drift apart
- It checks the height of slopes / curve-slopes (no preview, reason shown on click), but not the area; `onPlaneClick` does that with `canPlaceRail`
- First rail: straight / slope are made at yaw 0 and turned around their **center** to `placementYaw`; curves turn to the side closer to `placementYaw`; switches / U-turn start at the cursor heading `placementYaw`
- Tools that place rails are listed once, in `RAIL_TOOLS` (`types/gameObjects.ts`, `isRailTool`)

### Undo/Redo constraints

- Only works in build mode (silently ignored in run/customize)
- Max 50 history states; deep-copies state via `JSON.parse(JSON.stringify())`
- Keyboard: Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo

### Rail placement rules

- Connections are not stored: each rail has ports (`railPorts`: point + outward heading; 2 ports, switches have a 3rd `branch`), and ports that touch (< 0.01, same height, opposite heading) are treated as connected on every evaluation
  - Array order of `store.rails` is NOT the connection order; rails can be placed from any open port (`store.openPorts`), so a rail may be traversed end → start (`RouteStep.reversed`)
  - New rails are created with `start` at the chosen port (the port nearest the cursor), heading outward — except a merging switch (`store.switchFacing === "merge"`), which puts its `end` / `branch` there
- Deleting (`store.planRemoval`) must leave the track in one piece. If the rest stays connected (`store.canRemoveRail`: dead ends, rails on a loop) the rail is just removed; otherwise a straight / station / crossing is removed and the side with fewer rails (plus piers under its ports) is translated to close the gap (`planClosing`), and any other type is refused. `store.removalPreview` drives the preview: removed rail red, moving rails orange, ghosts at their new place
- Completion (`isLoopComplete`) = every port is connected (no dead ends in any switch setting); it auto-locks rails and switches to run mode
  - `analyzeTrack` in `geometry/trackGraph.ts`: open ports that are near each other (< 0.5) with matching height and heading are joined by joint play (≤ ±3° per joint); the correction is solved over a DFS spanning tree, with one closure constraint per non-tree joint (handles multiple loops)
  - `store.rails` = saved data (uncorrected); `store.correctedRails` = what rendering / piers use (same order as `rails`); `store.trackGraph` = ports of corrected rails + `partner` (incl. joint-play joints), used by the train
- Switches (`type: "switch"`, `variant: "y" | "left" | "right" | "double-left" | "double-right"`): `start` = trunk; `end` = straight (left curve for Y); `branch` = curve (an S-curve for `double-*`). `switchPath(rail, "end" | "branch")` returns the path as a plain straight / curve / S-curve rail (rendering and train use it)
  - Switch setting lives in `store.switchStates` (not saved, not in history); click a switch in run mode to toggle. Entering from `end` / `branch` always merges (spring point)
  - `Route.steps` holds every section the train straddles, from its rear end to its front end, so toggling a switch or reversing never tears the train apart. Beyond the front end the current switch setting applies
  - A parallel passing loop made of 片開き switches does not close (siding is 0.343 shorter; too much for joint play); Y switches and 単線・複線 switches close exactly
- Double track (複線): spacing `RAIL_DOUBLE_TRACK_SPACING` ≈ 0.556 (Plarail's 60mm, with 216mm straight = 2). It is off the 1-unit grid on purpose, so double track is built only from its own parts:
  - 単線・複線 switch (`double-left/right`): one straight long; `branch` ends beside `end`, offset by the spacing, same heading. Its S-curve is two opposite arcs (r ≈ 1.94, ≈ 31° each)
  - 複線外側曲線: a curve with `radius: RAIL_DOUBLE_CURVE_RADIUS` (≈ 2.556); `radius` is omitted for normal curves. The inner track uses a normal curve. Use `curveRadius(rail)` instead of `RAIL_CURVE_RADIUS` for curves
- Uターンレール (`type: "u-turn"`, Plarail R-10): one flat piece with 2 ports, `RAIL_DOUBLE_TRACK_SPACING` apart and facing the same way; `direction` = side of `end` seen from `start`
  - Teardrop of three tangent arcs, derived in `geometry/curveShapes.ts` from the measured outer size of the real part (422 × 306 mm, `RAIL_U_TURN_LENGTH` / `RAIL_U_TURN_WIDTH`): loop r ≈ 1.22, flares r ≈ 2.56 × 41°, path length ≈ 9.26
  - Rendering and train share `pathPose(rail, t)` with the S-curve; `canPlaceRail` also samples the bulge
- Once locked, must clear all to place new rails
- Stations / crossings are not placed as new rails: the tools convert a full-length straight in place (`store.convertRail`, only `type` changes; same tool again turns it back into a straight). Works after lock too. Targets: `store.convertibleRailIds` (highlighted), `store.hoveredRailId` / `store.ghostConversion` (preview). A floor click picks the nearest ground-level target within 0.6; elevated rails must be hit directly
- Double-track stations / crossings: no dedicated parts and nothing saved. `tracksideLayout` (`geometry/trackside.ts`) derives each side's shape from the tracks beside the rail; `store.tracksideLayouts` holds it per rail id
  - Station: no platform on a side where a track passes through the platform's place (any shape: offset, curve, switch). Tracks on both sides (middle of 3+) → only a sign between the tracks. Clicking converts one rail
  - とまれ／すすめ: one setting per `store.stationPlatforms` entry (`stationPlatforms` in `trackside.ts`: connected station rails that have a platform; a station rail without one never stops trains). Default すすめ; lives in `stationStops` (not saved, not in history, like switches). Operated by the DOM buttons of `StationLevers.vue` (run mode)
  - Crossing: a side facing another crossing at double-track spacing draws nothing (so 2+ tracks look like one crossing); a side facing any other track moves its pole / gate outside that track (and its platform). Clicking converts every exactly aligned track together (`crossingGroup`; stations are left alone)
- Straight insertion (`store.straightPlacement === "insert"`): `store.planStraightInsertion` cuts the joint nearest the cursor, puts a straight (`store.straightLength`) there and translates the side with fewer rails (plus piers under its ports). Refused if the joint is on a loop (cutting doesn't split the track)
- Trains: `store.trains` holds low-frequency state per train; speed and `Route` live in non-reactive `motions` in `useTrainRunner`; `store.trainPoses` (shallowRef, replaced each frame) is what is drawn. Only `TrainFleet.vue` should read it in a template. Trains are not in history
  - Saved per train: number, customization, cars, speed and `route` (`SavedRoute`: rail id + port sides, not port indices). `store.captureTrains()` reads the places from the runner (`setTrainRouteSource`); `store.restoreTrains()` leaves them in `store.savedTrainRoutes` until `syncTrains` places the trains, stopped. Old saves without `trains` keep the current trains
  - Auto-save must not depend on `trainPoses` directly (it changes every frame, so the debounce would never end); only the places of stopped trains trigger it
  - Car shape: `customization.model` = `commuter` | `shinkansen` (`ShinkansenCar.vue`, geometry in `shinkansenGeometry.ts`). The nose ends within `CAR_LENGTH_WORLD`, so spacing is the same for both. Color presets keep the model; changing the model applies the first preset of that model
  - Car bodies share the same section (top at 0.4 in model units) and `CAR_BODY_LENGTH`. `CAR_BODY_GAP` is close to the minimum for the U-turn rail (tested in `useTrainRunner.test.ts`); `Train.vue` fills it with gangway bellows
  - Commuter (`CommuterCar.vue`, `commuterGeometry.ts`; Osaka Loop Line 323 style) has one merged geometry per color. `stripeColor` = line color (door surrounds, thin band, front frame), `faceColor` = front mask (commuter only). New trains take the first preset whose `stripeColor` is unused (`nextTrainCustomization`)
  - Shinkansen livery has 3 layers: `roofColor` (upper body and nose) / `stripeColor` / `bodyColor` (lower body), split along one line in `livery()`. Windshield and window band are always dark. Presets are separate (`SHINKANSEN_COLOR_PRESETS`)
  - Buttons only set `running` / `reversing`; the runner brakes and then acts. Car 0 is always the lead: reversing swaps the car order, so a train must look the same from both ends (cab windows only at the two ends)
  - Spacing: each train walks its own path ahead and keeps `TRAIN_GAP`; it is by track connection, so parallel tracks don't interact (rails that merely overlap without being connected aren't detected). A switch is used by one train at a time via `reservations` (first within braking distance wins)
  - Lights: `TRAIN_LIGHTS` (`constants/timeOfDay.ts`) per `store.sceneTime`; ghosts use the day values. The lamps of the last car are red tail lights in the evening / at night. Only the selected train has a real `SpotLight` (`TrainHeadlight.vue`); keep real lights few, use emissive materials instead
  - Crossing lights: each `tick` sets `store.ringingCrossingIds` (a moving train within about 3 s, or any train on the rail) and toggles `store.crossingPhase`; crossings side by side ring together (`crossingUnits` in `trackside.ts`). The gates are down while ringing; `RailCrossing.vue` animates them itself. Not saved
  - When rails change, routes are remapped by rail id + port side; trains that can't stay are re-placed at a free spot
  - Build mode stops all trains
- Time of day: `store.timeOfDay` is what the user chose (run mode; not saved, not in history); drawing must use `store.sceneTime`, which is always `day` outside run mode. Scene colors are in `SCENE_LIGHTING`, the sky in `SceneSky.vue`
- Buildings: `BuildingData.kind` (missing in old saves = `office`); heights / colors per kind in `BUILDING_KINDS` (`constants/scenery.ts`). Geometry in `buildingGeometry.ts`, merged per part and cached by kind / height / lit pattern (`litVariant`, from the position) — shared, so never dispose it. Front is +z
  - `store.nextBuilding` is decided before placement so the preview and the placed building match; call `rollNextBuilding()` after placing
- Station / street lamp lights: `STATION_LIGHTS` / `STREET_LIGHTS`. No real lights: emissive materials, and the lit ground under a lamp is an additive disc (`LIGHT_POOL`). The platform roof stays below 0.5, the clearance `trackside.ts` gives tracks passing over a station
- Bloom (`NightBloom.vue`, mounted only at night while `store.bloomEnabled`): replaces the Tres render function, renders to the screen as usual, copies the result and adds the blurred bright parts (`BLOOM`). Do not switch to `EffectComposer` + `OutputPass`: it tone-maps the `toneMapped: false` sky, stars and glows. The blur runs at half of the CSS size regardless of the pixel ratio
- Ferris wheel (`SceneryFerrisWheel.vue`): the wheel angle, the opposite angle of each gondola and the light colors are written every frame in `useLoop`; do not bind them in the template. `FERRIS_WHEEL_LIGHTS` holds the strengths. The delete-tool hit area leaves the outer part of the wheel open so that rails behind it can be clicked
- Slopes: cannot go below Y=0 or above 4.2 (6 × RAIL_SLOPE_RISE)

## Constants Reference

- Straight rail: full length 2 (half = 1), thickness 0.4; 1/2 and 1/4 straights (length 1 / 0.5) are `type: "straight"` too — length is derived from `connections`
- Train max speed scales with `RAIL_STRAIGHT_FULL_LENGTH` (not the average rail length)
- Curve: radius 2, segment 45° (8 curves = full circle); double-track outer curve radius ≈ 2.556
- Double-track spacing ≈ 0.556 (60mm in Plarail)
- Slope: run 4, rise 0.7; curve-slope rise 0.175
- Max height: 4.2; area limit: ±25 units
- Train: 2–8 cars per train (`Train.cars`, default 3; `Route.cars` carries it, use `trainLength(cars)`), scale 0.3, speed range 0.1–8.0×; up to 6 trains, one per 5 units of track
  - Changing `cars` on a placed train keeps the lead car and grows / shrinks the rear; growing into another train is refused and reverted (`resizeTrains` in `useTrainRunner`)

## Known Issues

- Deleted objects may visually remain on canvas (Three.js cleanup issue)
