# Mycelium Periscope — Technical Architecture Specification

**Version:** 1.0 (Phase 2 — Technical Architecture)  
**Project:** Mycelium Periscope  
**Target Platform:** Modern Web Browsers (HTML5 Canvas, CSS3, Vanilla JavaScript ES Modules)  
**Canvas Resolution:** `960 × 576` logical pixels (`30 × 18` tile grid at `32 × 32` px per tile)  
**Input Model:** 100% Keyboard-Only (no mouse dependency)  
**Scope:** Exactly 6 playable levels, built across the 30 phases defined in [ROADMAP.md](ROADMAP.md)

---

## 1. Architectural Overview & Core Principles

**Mycelium Periscope** uses a **modular, data-driven ES Module architecture** with zero external runtime dependencies and no build step. The runtime is split cleanly into **Simulation**, **World/Entities**, **Rendering**, **Audio**, **UI/Accessibility**, and **Persistence** layers coordinated by a fixed-timestep engine loop.

### Guiding Architectural Principles
1. **Strict Separation of Simulation and Presentation:** All physics, optics raycasting, Sentry line-of-sight, EMP timers, and spore-trap state live in pure JS data and system modules. Renderers and audio read simulation state without mutating gameplay logic.
2. **Data-Driven Levels:** All 6 levels (`level1.js` through `level6.js`) are declarative data modules hydrated by shared entity factories and evaluated by a single set of systems—eliminating per-level code duplication.
3. **Unidirectional Dependency Graph (DAG):** Lower-level math, config, and entity state modules never import upper-level systems, renderers, or UI, preventing circular dependencies.
4. **Deterministic Fixed-Timestep Simulation:** Gameplay updates run on a fixed `dt = 1 / 60` s accumulator so beam charge timers, EMP countdowns, Sentry detection gauges, and bridge retraction buffers behave identically across 60 Hz, 120 Hz, and 144 Hz displays.
5. **Graceful Browser Resilience:** `localStorage` persistence, Web Audio initialization, and level loading are guarded with schema validation and safe fallbacks so private-browsing restrictions or suspended audio contexts never crash gameplay.

---

## 2. High-Level System Architecture

```text
                      ┌──────────────────────────┐
                      │        src/main.js       │
                      │  (Bootstrap & Wiring)    │
                      └────────────┬─────────────┘
                                   │
                      ┌────────────▼─────────────┐
                      │     src/core/engine.js   │
                      │ (Fixed-Step Loop + RAF)  │
                      └─┬──────────┬───────────┬─┘
                        │          │           │
         ┌──────────────▼──┐  ┌────▼─────┐  ┌──▼────────────────┐
         │  State Machine  │  │  Input   │  │   Save / Access.  │
         │ (TITLE..PLAYING)│  │(Keyboard)│  │ (Storage & Flags) │
         └──────┬──────────┘  └──────────┘  └───────────────────┘
                │
    ┌───────────▼───────────────────────────────────┐
    │         Active Level Simulation State          │
    │  Tilemap · Camera · Player · Prisms · Beams   │
    │  Receptors · Bridges · Sentries · EMP · Spores│
    └───────┬───────────────────────┬───────────────┘
            │ Read-Only Snapshot    │ Domain Events
   ┌────────▼──────────┐   ┌────────▼────────┐   ┌──────────────┐
   │  Render Pipeline  │   │  Audio Engine   │   │  HUD & Menus │
   │ (960×576 Canvas)  │   │  (Web Audio)    │   │ (Keyboard UI)│
   └───────────────────┘   └─────────────────┘   └──────────────┘
```

---

## 3. Module Responsibilities

### 3.1 Core Engine and Game Loop
- **`src/main.js`:** Application entry point. Binds the `<canvas id="game-canvas">` (`960 × 576`), initializes `SaveManager`, `Accessibility`, `InputManager`, `AudioEngine`, `Renderer`, `HUD`, `MenuManager`, `StateMachine`, and starts `Engine`.
- **`src/config.js`:** Immutable engine and gameplay constants: canvas dimensions (`960 × 576`), `TILE_SIZE = 32`, `GRID_COLS = 30`, `GRID_ROWS = 18`, fixed step `FIXED_DT = 1 / 60`, max frame delta clamp (`0.1` s), player speeds, prism snap increment (`45°`), EMP timings, and color/pattern palettes.
- **`src/core/engine.js`:** Runs the `requestAnimationFrame` loop with a fixed-timestep accumulator (`accumulator += clampedDelta`). Dispatches `input.beginFrame()`, `stateMachine.update(FIXED_DT)` per fixed step, `renderer.render(alpha)` once per frame, and `input.endFrame()`.
- **`src/core/math.js`:** Pure vector math, angle normalization (`0..315°` in `45°` steps), circle-vs-AABB clamping, ray-vs-tile DDA/grid traversal, ray-vs-circle intersection, and line-of-sight segment checks.

### 3.2 Game State Machine
- **`src/core/stateMachine.js`:** Manages top-level application states and transitions:
  - `TITLE` — Title screen with New Run, Resume Run (if save exists), Level Select, Controls, and Accessibility.
  - `LEVEL_SELECT` — Keyboard selection across unlocked levels 1–6.
  - `PLAYING` — Active chamber simulation, HUD rendering, and periscope/stealth gameplay.
  - `PAUSED` — Freezes simulation timers while displaying Pause overlay (Resume, Restart, Controls, Accessibility, Audio, Return to Title).
  - `CHAMBER_CLEAR` — Brief inter-level summary (time, stealth badge) advancing to next level.
  - `FAIL` — Triggered on Sentry capture or lethal spore exposure; offers instant keyboard retry from checkpoint or chamber start.
  - `WIN` — Final campaign completion screen after clearing Level 6 (*The Mycelium Core*).
- Supports `enter(prev, payload)`, `exit(next)`, `update(dt)`, and `render(ctx)` hooks per state.

### 3.3 Input Manager
- **`src/core/input.js`:** 100% keyboard-only input abstraction (`keydown` / `keyup` / `blur` listeners on `window`):
  - Maps physical keys to semantic actions (`MOVE_UP`, `MOVE_DOWN`, `MOVE_LEFT`, `MOVE_RIGHT`, `SNEAK`, `ROTATE_CW`, `ROTATE_CCW`, `PEEK`, `LANTERN`, `CONFIRM`, `PAUSE`, `RESTART`, `MUTE`, `HIGH_CONTRAST`).
  - Exposes `isDown(action)`, `wasPressed(action)` (edge-triggered single frame), and `wasReleased(action)`, plus normalized 2D movement axis `getMoveVector()`.
  - Calls `event.preventDefault()` on `Arrow*`, `Space`, and `Tab` so browser scrolling or focus loss never interrupts keyboard play.
  - Clears held keys on window `blur` to prevent stuck movement.

### 3.4 Player and Entities
- **`src/entities/player.js`:** Represents **Vael** (`x, y, radius, vx, vy, facing, isSneaking, lanternBright, isPeeking, sporeExposure, activeCheckpoint`). Handles normalized 8-way velocity, `Shift` sneak speed scaling, `F` Biolume Lantern toggling, proximity detection for prism interaction, and reset-to-checkpoint placement.
- **Entity Modules (`src/entities/`):** Plain factory-created state objects + focused helper methods for:
  - `prism.js`: Rotatable **Optical Prism Stalks** (`8` snapped orientations) and **Beam Splitters** (`±45°` or `±90°` dual output), plus EMP lock timers.
  - `receptor.js`: Crystalline **Receptor Nodes** with target wavelength filter, charge progress (`0..1`), `latched` vs `live` behavior, and linked target IDs.
  - `hyphaeBridge.js`: **Hidden Hyphae Bridges** (spanning chasm tiles) and **Safe Corridors** (purified/illuminated floor tiles), with growth progress and `0.75` s retraction warning buffer.
  - `sentry.js`: **Spore-Watcher Sentries** with patrol waypoints, wait timers, facing angle, sweep parameters, vision cone geometry, and AI state (`PATROL`, `SUSPICIOUS`, `ALERTED`).
  - `empPylon.js`: **EMP Pylons** with cycle period, warning lead time (`1.5` s), active shockwave radius, and lock duration (`3.5–4.5` s).
  - `sporeTrap.js`: **Dormant Spore Traps** (`DORMANT`, `TELEGRAPHING`, `ERUPTING`, `PURIFIED`) with outer/inner radii and toxic cloud timers.
  - `exitPortal.js`: **Exit Portal** linked to required Seal Receptor IDs, bloom animation state, and player entry trigger.

### 3.5 Tilemap, Collision and Camera
- **`src/world/tilemap.js`:** Manages the `30 × 18` tile grid (`960 × 576` world space). Tile types include:
  - `FLOOR` (walkable stone/mycelium)
  - `WALL` (solid, blocks movement, optical beams, Sentry LOS, and casts EMP cover shadows where configured)
  - `PILLAR` (solid cover obstacle blocking LOS and EMP arcs, visually distinct from outer walls)
  - `CHASM` (impassable abyss unless covered by an active `HyphaeBridge`)
  - `SHIELDED_FLOOR` (insulated tile protecting prisms/player inside EMP alcoves)
  - `CHECKPOINT` (mid-chamber fungal shrine saving partial progress)
- **`src/world/tilemap.js` Collision Helpers:** Provides circle-vs-grid solid collision resolution with smooth axis/corner sliding, chasm containment queries (`isTileWalkable(col, row, activeBridges)`), and fast DDA ray-tile intersection for beams and Sentry cones.
- **`src/world/camera.js`:** Manages world-to-canvas offset and transient transforms:
  - **Periscope Peek (`Tab`/`C` + Directional Keys):** Smoothly lerps camera offset up to `4` tiles (`128` px) in the peek direction while keeping the scout anchored, clamped within cavern boundaries or soft-overscan bounds so the player can inspect dark corridors safely.
  - **Screen Shake:** Decaying trauma offset triggered by EMP blasts or Sentry alert spikes (disabled when Reduced Motion is active).

### 3.6 Optical Beam and Prism Systems
- **`src/entities/prism.js`:** Handles rotation commands (`Q`/`Backspace` `-45°`, `E`/`Space` `+45°`) when the player is within interaction range and `empLockTimer <= 0`. Distinguishes `STALK` (single redirect) and `SPLITTER` (dual output) prisms, plus static `EMITTER` sources defined in level data.
- **`src/systems/optics.js`:** Recomputes the full optical beam graph deterministically whenever emitters/prisms/locks change (or each tick):
  - Starts from each active `Emitter` with wavelength (`cyan`, `amber`, `magenta`).
  - Casts rays across the `Tilemap` and entity hitboxes (prisms, receptors, spore traps).
  - Redirects beams through hit prisms/splitters using snapped `45°` unit vectors.
  - Enforces `MAX_BEAM_BOUNCES = 16` and visited `(prismId, direction)` cycle guards to prevent infinite reflection loops.
  - Outputs an array of `BeamSegment` records (`x1, y1, x2, y2, wavelength, sourceId`) for rendering, receptor charging, and spore-trap purification.

### 3.7 Hyphae Network and Receptors
- **`src/entities/receptor.js` & `src/entities/hyphaeBridge.js`:**
  - Each tick, `Receptor` nodes check whether any `BeamSegment` hits their socket with a matching wavelength (or `any`).
  - Matching beams increment `charge` toward `1.0`; unlatched receptors decay if the beam breaks, while `latched: true` receptors lock permanently once `charge >= 1.0`.
  - Linked `HyphaeBridge` and `SafeCorridor` entities read their controlling receptor IDs (`ALL` or `ANY` gate mode).
  - When powered, bridges become walkable and illuminate `Tilemap` chasm spans; when power drops on an unlatched bridge while the player stands on it, a `0.75` s warning flicker executes before the bridge retracts (preventing instant unfair chasm drops).

### 3.8 Sentry AI and Stealth
- **`src/entities/sentry.js` & `src/systems/stealth.js`:**
  - **Patrol:** Moves smoothly along level-defined `waypoints` at level-tuned speed, pausing briefly at patrol corners or sweeping view angles.
  - **Vision Cone Occlusion:** Computes a clipped polygon (`visionPoly`) by casting fan rays across `Tilemap` walls/pillars so cover blocks sightlines accurately.
  - **Stealth & Detection Scaling:** Checks whether the player lies inside distance + angle bounds with unobstructed LOS. Detection fill rate scales with:
    - Distance to Sentry (closer = faster fill)
    - Player `lanternBright` state (`true` expands Sentry effective detection range; `false` shrinks it)
    - Player `isSneaking` state (`true` reduces peripheral detection gain)
  - **State Transitions:** `PATROL` (`0%`) → `SUSPICIOUS` (`>0%`, Sentry pauses/turns toward last stimulus) → `ALERTED` (`100%`, Sentry pursues toward last seen position; reaching capture radius triggers `FAIL` state). Breaking LOS allows alert decay back to `SUSPICIOUS` and `PATROL`.

### 3.9 EMP and Spore Trap Systems
- **`src/entities/empPylon.js` & `src/systems/emp.js`:**
  - Tracks each pylon's periodic cycle (`cycleTime`, `warningLead = 1.5` s).
  - Upon discharge, emits an expanding shockwave ring up to `maxRadius`.
  - Checks distance and wall/shielded-tile occlusion (`isEmpShielded`) for every `Prism`: unshielded prisms within blast radius receive `empLockTimer = lockDuration` (unable to rotate while crackling with arcs). On Level 6 elite pylons (`disruptsUnlatchedBeams: true`), pulses briefly flicker unlatched receptors.
- **`src/entities/sporeTrap.js`:**
  - Evaluates active `BeamSegment` intersections first: designated purifiable pods enter `PURIFIED` state while illuminated (clearing safe passages).
  - Evaluates player proximity and speed: walking normally inside `outerRadius` or stepping onto `innerRadius` triggers `TELEGRAPHING` (`0.9` s amber swell), followed by `ERUPTING` (`3.0` s toxic cloud). Holding `Shift` (sneaking) avoids waking pods in the outer vibration ring.
  - Entering an active toxic cloud slows player movement and increments `sporeExposure`; prolonged exposure triggers `FAIL`.

### 3.10 Level Management and Progression
- **`src/levels/index.js` & `src/levels/level1.js`–`level6.js`:** Ordered registry of the exact 6 levels:
  1. *The Fungal Entrance*
  2. *The Hyphae Network*
  3. *The Spore Labyrinth*
  4. *The EMP Chambers*
  5. *The Mycelium Depths*
  6. *The Mycelium Core*
- **`src/systems/progression.js`:**
  - Validates level grid dimensions, spawn walkability, and receptor links before hydration.
  - Unlocks each chamber only after completing the previously unlocked chamber; Level 6 completion transitions to `WIN`.
  - Stores a resume record at chamber start and checkpoint activation, restoring the checkpoint and its latched receptors when continuing a run.
- **`src/systems/saveManager.js`:**
  - Sanitizes versioned save data and settings before use; malformed or unavailable `localStorage` falls back to in-memory state.
  - Retains completion/best-time records, highest sequentially unlocked chamber, run checkpoint data, and existing settings.

### 3.11 Rendering, Lighting and Particles
- **`src/render/renderer.js`:** Orchestrates the 2D canvas draw pipeline at `960 × 576` using camera transforms and accessibility overrides.
- **`src/render/environmentRenderer.js`:** Caches static floor/wall/chasm geometry to an offscreen `960 × 576` buffer per level load for high performance, then layers palette-tinted ambient bounce, pulsing bioluminescent wall caps, and darkness/lantern lighting overlays.
- **`src/render/playerRenderer.js`:** Procedurally renders Vael's top-down silhouette, directional facing, walk bob cycle, brass periscope mast extension during peek mode, and dimmed/bright lantern glow.
- **`src/render/particles.js`:** Fixed-capacity pool for ambient spores and bounded beam-impact, EMP-pulse, portal-bloom, bridge-bloom, and spore-cloud motes.
- **`src/render/vfx.js`:** Adds a capped additive glow pass for emitters, prisms, charged receptors, EMP pylons, portals, active bridges, and hazardous spore traps; also renders EMP telegraphs/shockwaves, Sentry vision cones, and stealth warning vignettes.

### 3.12 Audio
- **`src/audio/audioEngine.js`:** Creates the Web Audio graph on the first keyboard gesture, respecting autoplay restrictions. Independent master, SFX, and ambience gain paths support live volume/mute changes; ambient oscillators fade between menus, gameplay depth, pause, failure, and victory scenes.
- **`src/audio/sfx.js`:** Converts lightweight simulation events into spatialized procedural oscillator and filtered-noise cues. Cooldowns, frame-level coalescing, a shared noise buffer, and a bounded voice count keep playback controlled. Events cover footsteps, prism rotations, receptor/bridge activation, EMP, spore traps, Sentry alert transitions, checkpoints, portal opening, and level completion.
- **Audio Settings:** Master volume, SFX volume, and the global `M` mute toggle are applied immediately and persisted through `MenuManager` and the existing versioned `SaveManager` settings.

### 3.13 HUD, Menus and Accessibility
- **`src/ui/hud.js`:** Canvas-rendered (or crisp overlay) minimal HUD showing current chamber name/number, Portal Seal pips, active Sentry detection bar, nearby EMP pulse countdown indicator, Lantern/Sneak status pills, and contextual world-space keyboard prompts (`[Q / E] Rotate`, `[Tab] Peek`, `LOCKED`).
- **`src/ui/menus.js`:** Full keyboard-only menu controller supporting arrow/WASD focus traversal, `Enter`/`Space` activation, and `Esc`/`P` back navigation; audio and accessibility preferences are adjustable and immediately saved from the Settings screen.
- **`src/systems/accessibility.js`:** Maintains runtime high-contrast, colorblind-symbol, and reduced-motion flags synchronized with saved settings:
  - **High-Contrast Mode (`H`):** Enhances wall edges, chasm borders, spore trap rings, and Sentry vision cone outlines.
  - **Colorblind Pattern Mode:** Pairs beam and receptor colors with distinct geometric line styles & glyphs (`Cyan` = Solid/Circle, `Amber` = Dashed/Triangle, `Magenta` = Double/Diamond).
  - **Reduced Motion:** Disables camera shake and menu transitions, softens particle drift, and replaces pulsing/flashing world effects with steady indicators.

### 3.14 Save and Resume
- **`src/systems/saveManager.js`:** Reads and writes versioned JSON under `localStorage` key `mycelium_periscope_save_v1`:
  - `highestUnlockedLevel` (`1..6`)
  - `levelStats` (completed flag, best clear time, zero-alert stealth badge per level)
  - `resumeState` (active level index, checkpoint ID, latched receptor IDs, elapsed run time)
  - `settings` (audio muted/volume, highContrast, colorblindSymbols, reducedMotion)
- Wraps all `localStorage` access in `try/catch` and validates parsed structures so corrupted or blocked storage falls back safely to defaults.

---

## 4. Module Communication & Dependency Hierarchy

Modules are organized into strict dependency tiers. Imports only flow **downward** (from higher layers to lower layers) or through explicit state/event objects passed by `Engine` / `StateMachine`.

| Tier | Modules | Allowed Dependencies |
|---|---|---|
| **0. Constants & Math** | `src/config.js`, `src/core/math.js` | None (pure constants & functions) |
| **1. Core Services** | `src/core/input.js`, `src/systems/saveManager.js`, `src/systems/accessibility.js`, `src/audio/audioEngine.js` | Tier 0 |
| **2. World & Entities** | `src/world/*`, `src/entities/*`, `src/levels/level*.js` | Tier 0 |
| **3. Gameplay Systems** | `src/systems/optics.js`, `stealth.js`, `emp.js`, `progression.js`, `src/levels/index.js` | Tiers 0–2 |
| **4. Presentation & Audio** | `src/render/*`, `src/audio/sfx.js`, `src/ui/*` | Tiers 0–2 + read-only simulation state |
| **5. Orchestration** | `src/core/stateMachine.js`, `src/core/engine.js`, `src/main.js` | Tiers 0–4 |

### Communication Patterns
1. **Direct Simulation State Passing:** During `PLAYING`, `StateMachine` holds the single `worldState` object (`tilemap, camera, player, emitters, prisms, beams, receptors, bridges, sentries, empPylons, sporeTraps, exitPortal, stats`). Systems mutate `worldState` in fixed order; renderers and HUD receive `worldState` as read-only input.
2. **Lightweight Domain Events:** Systems emit small event descriptors (e.g., `prismRotated`, `receptorCharged`, `bridgeBloomed`, `empDischarged`, `sporeErupted`, `sentryAlerted`, `portalOpened`) into a per-tick `frameEvents` array consumed by `sfx.js`, `vfx.js`, and `camera.js` (screen shake)—keeping audio and VFX decoupled from physics and AI.

---

## 5. Deterministic Update Order & Render Order

### 5.1 Fixed-Timestep Update Order (`PLAYING` state, `dt = 1 / 60` s)
Running updates in this exact sequence guarantees zero one-frame optical lag or conflicting state reads:

1. **Global Hotkeys & Pause Check:** Process `Esc`/`P` (pause), `R` (restart), `M` (mute), `H` (high-contrast).
2. **Input & Player Movement:** Read keyboard vector + `Shift` sneak + `F` lantern toggle; compute proposed player velocity and resolve circle-vs-tile collision against `Tilemap` and active `HyphaeBridge` walkable state.
3. **Camera & Periscope Peek:** Update `Tab`/`C` peek offset lerp and decay screen shake.
4. **EMP System Update:** Advance `EmpPylon` timers; trigger warning states and radial shockwaves; apply `empLockTimer` to unshielded `Prism` entities and decay existing prism locks.
5. **Prism Interaction:** Check player adjacency to unlocked prisms; handle `Q`/`E`/`Space`/`Backspace` rotation requests; emit `prismRotated`.
6. **Optical Beam Raycasting:** Re-trace all beams from `Emitter`s through `Prism`s/`Splitter`s against `Tilemap` walls to produce current `BeamSegment`s.
7. **Receptors & Hyphae Network:** Update `Receptor` charge/latch states from `BeamSegment` hits; update `HyphaeBridge` and `SafeCorridor` power states and 0.75s retraction warning timers; verify player isn't stranded on a retracted chasm tile.
8. **Dormant Spore Traps:** Apply optical purification from active `BeamSegment`s; check player vibration/proximity triggers; advance `TELEGRAPHING → ERUPTING` timers and apply cloud slow/exposure effects.
9. **Sentry AI & Stealth:** Advance Sentry waypoint movement and cone sweeps; run LOS raycasts and update `detection` gauge (`PATROL → SUSPICIOUS → ALERTED`); check capture radius (`FAIL` transition).
10. **Exit Portal & Progression:** Check `ExitPortal` seal requirements; update portal bloom state; check checkpoint triggers and player entry into open Exit Portal (`CHAMBER_CLEAR` / `WIN` transition).
11. **Particles & VFX / Audio Dispatch:** Step particle pool, decay VFX rings, and flush `frameEvents` to `sfx.js`.

### 5.2 Canvas Render Pipeline (`960 × 576`, Back-to-Front)
1. **Clear & Camera Transform:** Clear canvas (`#070a10`), apply `Camera` peek + shake translation.
2. **Static Chamber Layer (Cached Offscreen Canvas):** Floor tiles, abyssal chasms, fungal walls, pillars, and shielded alcove floor markings.
3. **Floor Mechanisms Layer:** Unpowered bridge anchor hints (brightened when `lanternBright`), active `HyphaeBridge` filaments, `SafeCorridor` floor glow, `Checkpoint` pads, `Dormant Spore Trap` pods, and `ExitPortal` base.
4. **Vision Cones & Telegraph Rings:** Sentry occluded vision cone polygons, EMP countdown/warning rings, and spore telegraph rings.
5. **Entities Layer:** `Emitter` lightwells, `Prism` stalks/splitters (with orientation facets & EMP lock arcs), `Receptor` buds, `EmpPylon` relays, **Player** (`playerRenderer.js`), and `Sentry` chassis.
6. **Optical Beams Layer:** Additive-blended `BeamSegment` cores + outer glow + colorblind geometric dash/symbol overlays.
7. **Atmospheric Particles & Toxic Clouds:** Drifting ambient spores, erupting toxic spore clouds, prism sparks, and portal bloom particles.
8. **Darkness & Biolume Lighting Overlay:** Soft radial light cutouts around player lantern, active beams, powered receptors, and open Exit Portal (maintaining clear silhouette contrast in dark chambers).
9. **World-Space Prompts & Reset Camera:** Contextual key prompts (`[Q/E] Rotate`, `LOCKED`, `[Tab] Peek`).
10. **Screen-Space HUD / Menu Overlay:** Top/bottom HUD bars (or active Pause/Menu overlay) drawn un-translated at `960 × 576`.

---

## 6. Entity & Level Data Structures

### 6.1 Tilemap Grid Codes (`30 × 18` at `32 × 32` px)
Each level defines its layout as an 18-row array of 30-character strings for compact readability and exact coordinate alignment:
- `#` — Solid Cavern Wall (`WALL`)
- `O` — Fungal Pillar / Cover Column (`PILLAR`, blocks movement, beams, LOS, and casts EMP cover)
- `.` — Walkable Cavern Floor (`FLOOR`)
- `~` — Abyssal Chasm (`CHASM`, walkable only when covered by an active `HyphaeBridge`)
- `=` — EMP-Shielded Alcove Floor (`SHIELDED_FLOOR`)
- `K` — Checkpoint Fungal Shrine (`CHECKPOINT`)

### 6.2 Level Definition Schema (`src/levels/levelN.js`)
```js
/**
 * Declarative schema shared by all 6 levels (level1.js .. level6.js)
 */
const LevelSchema = {
  id: 1,                              // 1..6
  name: "The Fungal Entrance",        // Exact fixed level title
  palette: {
    floorTint: "#121822",
    wallTint: "#1b2634",
    accentGlow: "#3be8d0",            // Level-specific atmospheric bioluminescence
    ambientDarkness: 0.72             // 0..1 base darkness opacity
  },
  layout: [ /* 18 strings of length 30 */ ],
  spawn: { col: 2, row: 9, facing: 0 },
  checkpoints: [
    // { id: "cp1", col: 14, row: 9 }
  ],
  emitters: [
    // { id: "em1", col: 4, row: 4, dir: 0, wavelength: "cyan" }
    // dir uses 8-way index 0..7 (0=E, 1=SE, 2=S, 3=SW, 4=W, 5=NW, 6=N, 7=NE)
  ],
  prisms: [
    // { id: "p1", col: 8, row: 4, kind: "stalk" | "splitter", dir: 2,
    //   splitOffset: 2, lockedInitial: false, shieldByTile: false }
  ],
  receptors: [
    // { id: "r1", col: 8, row: 12, wavelength: "cyan", latched: false,
    //   links: ["b1"], gateMode: "all" }
  ],
  bridges: [
    // { id: "b1", kind: "bridge" | "corridor",
    //   tiles: [{ col: 10, row: 9 }, { col: 11, row: 9 }],
    //   requiredReceptors: ["r1"], gateMode: "all" }
  ],
  sentries: [
    // { id: "s1", waypoints: [{ col: 18, row: 5 }, { col: 18, row: 13 }],
    //   speed: 64, fovDeg: 65, viewRange: 190, detectTime: 1.4, waitSec: 0.6 }
  ],
  empPylons: [
    // { id: "e1", col: 15, row: 9, cycleSec: 8.0, phaseOffsetSec: 0,
    //   warningSec: 1.5, radius: 180, lockSec: 4.0, disruptsUnlatchedBeams: false }
  ],
  sporeTraps: [
    // { id: "t1", col: 12, row: 7, outerRadius: 56, innerRadius: 22,
    //   purifiable: true, telegraphSec: 0.9, cloudSec: 3.0 }
  ],
  exitPortal: {
    col: 27, row: 9,
    requiredReceptors: ["r2"]         // Seals required to open Exit Portal
  }
};
```

### 6.3 Runtime Entity & Persistence Structures
- **`PlayerState`:** `{ x, y, radius: 10, dir, speedNormal: 135, speedSneak: 68, isSneaking, lanternBright, peekOffset: { x, y }, sporeExposure: 0, walkCycle: 0, activeCheckpointId }`
- **`BeamSegment`:** `{ x1, y1, x2, y2, wavelength: "cyan" | "amber" | "magenta", depth, sourceId }`
- **`SentryRuntime`:** `{ id, x, y, angle, waypointIdx, waitTimer, state: "PATROL" | "SUSPICIOUS" | "ALERTED", detection: 0..1, alertCooldown: 0, lastSeenPos: null, visionPoly: [] }`
- **`SaveData` (`mycelium_periscope_save_v1`):**
```js
{
  version: 1,
  highestUnlockedLevel: 1,
  levels: {
    // "1": { completed: true, bestTimeSec: 78.4, zeroAlertBadge: true }
  },
  resumeRun: null, // or { levelId, checkpointId, latchedReceptorIds: [], elapsedSec }
  settings: {
    muted: false,
    masterVolume: 0.8,
    sfxVolume: 0.85,
    screenShake: true,
    highContrast: false,
    colorblindSymbols: true,
    reducedMotion: false
  }
}
```
- `highestUnlockedLevel` is derived from the contiguous completed-level sequence and never skips a chamber.
- `resumeRun` is saved at run start, checkpoint activation, pause/failure, and periodically during play. A saved checkpoint resumes at its configured tile with its recorded latched receptors; otherwise the chamber restarts at its spawn.

---

## 7. Multi-Level Reuse Strategy (6 Levels, Zero Duplicated Logic)

All 6 fixed levels share **100% of engine, physics, optics, AI, hazard, rendering, audio, and UI code**. Levels differ strictly in **data** inside `src/levels/level1.js`–`level6.js`:

1. **Unified Registry (`src/levels/index.js`):** Exports an ordered array `[level1, level2, level3, level4, level5, level6]` enforcing the exact 6-level progression.
2. **Feature-Flagged Entity Arrays:** Early levels simply omit advanced hazards (`empPylons: []`, `sporeTraps: []` in Level 1; `empPylons: []` in Level 3). Systems iterate over whatever arrays are present—no `if (level === 4)` branching in game systems.
3. **Parameterized Difficulty Scaling:** Sentry speed, `fovDeg`, `viewRange`, `detectTime`, EMP `cycleSec`/`lockSec`, and receptor `latched` vs `live` behavior are all fields on each entity entry, allowing smooth progression from Level 1 to Level 6 without duplicate AI or hazard classes.
4. **Per-Level Atmospheric Palettes:** Each level's `palette` object drives `environmentRenderer.js` colors and `sfx.js` ambient drone root pitch—creating six visually and sonically distinct chambers through data alone.

---

## 8. Error Handling, Performance & Testing Strategy

### 8.1 Error Handling & Defensive Guards
- **Level Schema Validation:** On level hydration, `progression.js` validates `30 × 18` grid dimensions, spawn walkability, and receptor link references, logging explicit contextual errors if malformed.
- **Infinite Raycast Guard:** `optics.js` caps bounces at `MAX_BEAM_BOUNCES = 16` and tracks `(prismId, incomingDir)` pairs per beam chain so cyclic prism arrangements terminate safely.
- **Storage Isolation:** `saveManager.js` catches `SecurityError` / `QuotaExceededError` (e.g., strict private mode) and validates JSON versions so stale or corrupt data safely resets to clean defaults.
- **Audio Autoplay Safety:** `audioEngine.js` wraps `AudioContext` creation/resume in guards and silently degrades to visual-only play if Web Audio is unavailable.

### 8.2 Performance Considerations (`960 × 576` @ 60 FPS)
- **Static Tile Caching:** `environmentRenderer.js` pre-renders immovable floor, wall, pillar, and chasm geometry once per level load into an offscreen `960 × 576` canvas, avoiding 540 tile draw calls every frame.
- **Zero-Allocation Hot Paths:** Particle systems (`particles.js`) pre-allocate a fixed pool (e.g., `160` ambient/FX particles) and recycle objects in place to avoid GC pauses.
- **Bounded Raycasting:** Tilemap DDA traversal steps directly across grid boundaries (`O(gridWidth + gridHeight)` per ray), keeping optics and Sentry vision cones under `< 1 ms` total per frame even in Level 6.
- **Dirty-Flagged Optics (Optional Optimization):** Optics recalculates immediately on prism rotation, EMP beam disruption, or level load—not redundantly when static.

### 8.3 Testing & Verification Strategy
- **Unit & Simulation Verification (Phase 28):** Node/browser-runnable ES module test scripts exercising pure simulation modules (`math.js`, `optics.js`, `stealth.js`, `emp.js`, `sporeTrap.js`, `saveManager.js`) without requiring DOM rendering.
- **Automated Level Solvability Checks:** Scripted state simulations confirming every level `1..6` has valid spawn/portal bounds, reachable prism interactions, and solvable receptor-to-exit optical configurations.
- **Keyboard-Only End-to-End QA (Phase 29–30):** Full playthrough across Levels 1–6 verifying no mouse dependency, no browser scroll leaks (`Space`/`Tab`/`Arrows`), clean checkpoint resume, and accessibility mode clarity.

---

## 9. Proposed Full Project Folder Structure

Consistent with [README.md](../README.md) and [GDD.md](GDD.md), with `tests/` added for Phase 28 automated verification:

```text
Mycelium Periscope/
├── index.html                      # Root HTML mounting 960×576 canvas & font/ARIA metadata
├── README.md                       # Project overview, controls, 6 levels & roadmap summary
├── docs/
│   ├── GDD.md                      # Game Design Document (Phase 1)
│   ├── ROADMAP.md                  # 30-phase / 30-commit roadmap (Phase 1)
│   └── ARCHITECTURE.md             # Technical architecture specification (Phase 2)
├── styles/
│   └── main.css                    # Dark viewport centering, crisp canvas scaling & focus rules
├── src/
│   ├── main.js                     # Bootstrap entry point
│   ├── config.js                   # Resolution (960×576), 30×18 grid, timings & palettes
│   ├── core/
│   │   ├── engine.js               # Fixed-timestep loop & frame coordinator
│   │   ├── input.js                # Keyboard-only action mapper
│   │   ├── stateMachine.js         # TITLE, LEVEL_SELECT, PLAYING, PAUSED, CHAMBER_CLEAR, FAIL, WIN
│   │   └── math.js                 # Vector, angle-snap, DDA raycast & intersection helpers
│   ├── world/
│   │   ├── tilemap.js              # 30×18 grid queries, solid/chasm checks & EMP cover
│   │   └── camera.js               # Periscope peek panning & reduced-motion-safe shake
│   ├── entities/
│   │   ├── player.js               # Scout movement, sneak, lantern & interaction state
│   │   ├── prism.js                # Optical prism stalks, splitters, emitters & lock state
│   │   ├── receptor.js             # Wavelength matching, charge accumulation & latch state
│   │   ├── hyphaeBridge.js         # Hidden chasm bridges, safe corridors & 0.75s flicker buffer
│   │   ├── sentry.js               # Patrol waypoints & occluded vision cone state
│   │   ├── empPylon.js             # EMP cycle timer, warning ring & shockwave bounds
│   │   ├── sporeTrap.js            # Vibration/proximity pods, telegraph & toxic cloud state
│   │   └── exitPortal.js           # Portal seal validation, bloom & level exit trigger
│   ├── systems/
│   │   ├── optics.js               # Multi-bounce beam tracer & splitter propagation
│   │   ├── stealth.js              # LOS checks, detection scaling & alert/pursuit logic
│   │   ├── emp.js                  # Shockwave propagation & prism locking lifecycle
│   │   ├── progression.js          # Level hydration, checkpoints & 6-level progression
│   │   ├── saveManager.js          # Versioned localStorage save/resume & settings
│   │   └── accessibility.js        # High-contrast, colorblind symbols & reduced motion
│   ├── render/
│   │   ├── renderer.js             # 10-layer 960×576 canvas render pipeline
│   │   ├── environmentRenderer.js  # Offscreen tile cache, hyphae blooms & dark lighting
│   │   ├── playerRenderer.js       # Procedural scout, periscope mast & lantern aura
│   │   ├── particles.js            # Pooled ambient spores, sparks & cloud puffs
│   │   └── vfx.js                  # Additive beam glow, EMP rings, cones & vignettes
│   ├── audio/
│   │   ├── audioEngine.js          # Web Audio lifecycle, master gain & mute toggle
│   │   └── sfx.js                  # Procedural ambient beds & event-driven SFX
│   ├── ui/
│   │   ├── hud.js                  # Canvas HUD, seal pips, detection bar & key prompts
│   │   └── menus.js                # Keyboard-only Title, Level Select, Pause, Help & End UI
│   └── levels/
│       ├── index.js                # Ordered registry of exact 6 levels
│       ├── level1.js               # 1. The Fungal Entrance
│       ├── level2.js               # 2. The Hyphae Network
│       ├── level3.js               # 3. The Spore Labyrinth
│       ├── level4.js               # 4. The EMP Chambers
│       ├── level5.js               # 5. The Mycelium Depths
│       └── level6.js               # 6. The Mycelium Core
└── tests/                          # Automated simulation & level verification (Phase 28)
```

---

## 10. Key Technical Decisions & Rationale

| Decision | Choice Made | Rationale |
|---|---|---|
| **Runtime & Packaging** | Vanilla JS ES Modules (`<script type="module">`), zero frameworks/bundlers | Runs directly via any local static server with zero dependency drift, instant iteration, and clean 30-phase commits. |
| **Canvas Resolution** | Fixed `960 × 576` (`30 × 18` × `32` px tiles) | Exact `16:9` integer multiple of `32` px tiles; large enough for multi-chamber optical puzzles and stealth corridors while fitting standard viewports cleanly. |
| **Timestep Strategy** | Fixed `60 Hz` accumulator (`1/60` s) with `0.1` s delta clamp | Keeps EMP pulse timing, Sentry detection fill rates, and bridge safety buffers deterministic across all monitor refresh rates and tab switches. |
| **Physics Model** | Continuous circle collider (`r = 10` px) over `32 × 32` grid | Delivers smooth corner-sliding movement for sneaking behind cover while retaining grid-exact optical and chasm alignment. |
| **Prism Orientations** | Discrete `8`-way (`45°` snapped) directions | Eliminates frustrating pixel-hunting angle alignment on keyboard-only controls while enabling rich diagonal beam puzzles. |
| **Rendering Stack** | HTML5 2D Canvas + offscreen static tile caching | Simpler and more reliable than WebGL for crisp 2D lines, vision polygons, additive glows, and accessibility symbols with fast frame times. |
| **Audio Strategy** | Procedural Web Audio API synthesis | Guarantees zero broken audio file loads, tiny repository footprint, and dynamic level-keyed ambient drones and chimes. |
| **Persistence** | Versioned JSON in `localStorage` | Synchronous, universally supported in static browser apps, ideal for small save/checkpoint payloads and user accessibility preferences. |
| **State & Logic Separation** | Pure JS level definitions + shared systems + event buffer | Ensures all 6 levels share identical mechanics without code duplication and enables headless simulation tests in Phase 28. |
