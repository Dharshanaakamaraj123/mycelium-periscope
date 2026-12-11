# Mycelium Periscope — Technical Architecture Specification

**Version:** 1.1 (Phase 29 — Final QA & Documentation)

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
- **`src/config.js`:** Immutable engine and gameplay constants: canvas dimensions (`960 × 576`), `TILE_SIZE = 32`, `GRID_COLS = 30`, `GRID_ROWS = 18`, fixed step `FIXED_DT = 1 / 60`, max frame delta clamp (`0.1` s), player speeds, eight prism orientations with `90°` rotation per key press, EMP timings, and color/pattern palettes.
- **`src/core/engine.js`:** Runs the `requestAnimationFrame` loop with a fixed-timestep accumulator, calls the state machine for fixed-step updates and renders the current state once per animation frame.
- **`src/core/math.js`:** Pure vector math, angle normalization (`0..315°` in `45°` steps), circle-vs-AABB clamping, ray-vs-tile DDA/grid traversal, ray-vs-circle intersection, and line-of-sight segment checks.

### 3.2 Game State Machine
- **`src/core/stateMachine.js`:** Manages top-level application states and transitions:
  - `TITLE` — Title screen with New Run, Resume Run (if save exists), Level Select, Controls, and Accessibility.
  - `LEVEL_SELECT` — Keyboard selection across unlocked levels 1–6.
  - `PLAYING` — Active chamber simulation, HUD rendering, and periscope/stealth gameplay.
  - `PAUSED` — Freezes gameplay and displays keyboard prompts to resume or return to the title screen.
  - `CHAMBER_CLEAR` — Brief clear screen; confirming advances to the next unlocked level or the final victory screen.
  - `FAIL` — Triggered on Sentry capture or lethal spore exposure; provides keyboard retry/return options.
  - `WIN` — Final campaign completion screen after clearing Level 6 (*The Mycelium Core*).
- Supports `enter(prev, payload)`, `exit(next)`, `update(dt)`, and `render(ctx)` hooks per state.

### 3.3 Input Manager
- **`src/core/input.js`:** 100% keyboard-only input abstraction (`keydown` / `keyup` / `blur` listeners on `window`):
  - Maps physical keys to semantic actions (`MOVE_UP`, `MOVE_DOWN`, `MOVE_LEFT`, `MOVE_RIGHT`, `SNEAK`, `ROTATE_CW`, `ROTATE_CCW`, `PEEK`, `LANTERN`, `EMP_PULSE`, `CONFIRM`, `PAUSE`, `RESTART`, `MUTE`, `HIGH_CONTRAST`).
  - Exposes `isDown(action)`, `wasPressed(action)` (edge-triggered single frame), and `wasReleased(action)`, plus normalized 2D movement axis `getMoveVector()`.
  - Calls `event.preventDefault()` on arrow keys, `Space`, `Tab`, and `Backspace` to avoid browser scrolling or history navigation during play.
  - Clears held keys on window `blur` to prevent stuck movement.

### 3.4 Player and Entities
- **`src/entities/player.js`:** Represents **Vael** (`x, y, radius, vx, vy, facing, isSneaking, lanternBright, isPeeking, sporeExposure, activeCheckpoint`). Handles normalized 8-way velocity, `Shift` sneak speed scaling, `F` Biolume Lantern toggling, proximity detection for prism interaction, and reset-to-checkpoint placement.
- **Entity Modules (`src/entities/`):** Plain factory-created state objects + focused helper methods for:
  - `prism.js`: Rotatable **Optical Prism Stalks** (`8` snapped orientations) and **Beam Splitters** (`±45°` or `±90°` dual output), plus EMP lock timers.
  - `receptor.js`: Crystalline **Receptor Nodes** with target wavelength filter, charge progress (`0..1`), `latched` vs `live` behavior, and linked target IDs.
  - `hyphaeBridge.js`: **Hidden Hyphae Bridges** (spanning chasm tiles) and **Safe Corridors** (purified/illuminated floor tiles), with growth progress and `0.75` s retraction warning buffer.
  - `sentry.js`: **Spore-Watcher Sentries** with patrol waypoints, wait timers, facing angle, sweep parameters, vision cone geometry, movement states (`PATROL`, `INVESTIGATE`, `RETURN`, `DISABLED`), and separate alert levels.
  - `empPylon.js`: **EMP Pylons** with cycle period, warning lead time (`1.5` s), active shockwave radius, and lock duration (`3.5–4.5` s).
  - `sporeTrap.js`: **Dormant Spore Traps** (`DORMANT`, `WARNING`, `ACTIVE`, `COOLDOWN`, `DISABLED`) with proximity radii, toxic cloud timers, purification, and temporary EMP suppression.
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
  - **Screen Shake:** Decaying camera offset triggered by EMP, spore eruptions, and capture feedback (disabled when Reduced Motion or the screen-shake setting is active).

### 3.6 Optical Beam and Prism Systems
- **`src/entities/prism.js`:** Handles rotation commands (`Q`/`Backspace` counterclockwise, `E`/`Space` clockwise; `90°` per press) when the player is within interaction range and `empLockTimer <= 0`. Directions use eight `45°`-spaced orientations. Distinguishes stalk and splitter prisms, plus static emitters defined in level data.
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
  - **State Transitions:** Movement state and alert level are separate. Alert levels move through `CALM`, `SUSPICIOUS`, and `ALERT`; detection thresholds, recovery, pursuit, and capture are configured in the shared systems.

### 3.9 EMP and Spore Trap Systems
- **`src/entities/empPylon.js` & `src/systems/emp.js`:**
  - Tracks each pylon's periodic cycle (`cycleTime`, `warningLead = 1.5` s).
  - Upon discharge, emits an expanding shockwave ring up to `maxRadius`.
  - The player can also activate an EMP pulse with `X`; it has a cooldown and can disable nearby Sentries. Pylon pulses can lock nearby prisms, subject to range and shielding.
- **`src/entities/sporeTrap.js`:**
  - Evaluates active beam intersections for purification and checks player proximity, speed, and sneak state against trap configuration.
  - Traps progress through warning, active-cloud, and cooldown states; active clouds apply movement and exposure effects.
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
- **`src/ui/hud.js`:** Canvas-rendered HUD showing current chamber name/number, Portal Seal pips, Sentry detection, nearby EMP pulse information, Lantern/Sneak status, and contextual keyboard prompts.
- **`src/ui/menus.js`:** Full keyboard-only menu controller supporting arrow/WASD focus traversal, `Enter`/`Space` activation, and `Esc`/`P` back navigation; audio and accessibility preferences are adjustable and immediately saved from the Settings screen.
- **`src/systems/accessibility.js`:** Maintains runtime high-contrast, colorblind-symbol, and reduced-motion flags synchronized with saved settings:
  - **High-Contrast Mode (`H`):** Enhances wall edges, chasm borders, spore trap rings, and Sentry vision cone outlines.
  - **Colorblind Pattern Mode:** Pairs beam and receptor colors with distinct geometric line styles & glyphs (`Cyan` = Solid/Circle, `Amber` = Dashed/Triangle, `Magenta` = Double/Diamond).
  - **Reduced Motion:** Disables screen shake and reduces or stabilizes selected particle and visual-effect motion.

### 3.14 Save and Resume
- **`src/systems/saveManager.js`:** Reads and writes versioned JSON under `localStorage` key `mycelium_periscope_save_v1`:
  - `highestUnlockedLevel` (`1..6`)
  - `levels` (per-level completion and best-time records)
  - `resumeRun` (level ID, checkpoint ID, latched receptor IDs, elapsed run time)
  - `settings` (audio muted/volume, highContrast, colorblindSymbols, reducedMotion)
- Also stores the `screenShake` preference. Storage access and parsed data are guarded; unavailable storage uses an in-memory fallback, while corrupt data is sanitized to defaults unless a valid in-memory state is available.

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
2. **Lightweight Domain Events:** The play handler emits small event descriptors (for example `prismRotated`, `receptorCharged`, `bridgeBloomed`, `empPlayer`, `empPylon`, `sporeWarning`, `sporeEruption`, `suspicion`, `alert`, and `portalOpened`) into a per-tick `frameEvents` array for sound processing. Rendering and camera feedback are driven from world state and explicit simulation triggers.

---

## 5. Deterministic Update Order & Render Order

### 5.1 Fixed-Timestep Update Order (`PLAYING` state, `dt = 1 / 60` s)
The active play handler uses this order; conditional event and transition branches may exit early:

1. **Global Hotkeys & Pause Check:** Process `Esc`/`P` (pause), `R` (restart), `M` (mute), `H` (high-contrast).
2. **Input & Player Movement:** Read keyboard vector + `Shift` sneak + `F` lantern toggle; compute proposed player velocity and resolve circle-vs-tile collision against `Tilemap` and active `HyphaeBridge` walkable state.
3. **Prism Interaction:** Check player adjacency to unlocked prisms; handle `Q`/`E`/`Space`/`Backspace` rotation requests; emit `prismRotated`.
4. **EMP System Update:** Advance pylon timers and player EMP cooldown/input; apply pulse effects.
5. **Optical Beam Raycasting:** Recompute beams when prism interaction or another system marks them dirty.
7. **Receptors & Hyphae Network:** Update `Receptor` charge/latch states from `BeamSegment` hits; update `HyphaeBridge` and `SafeCorridor` power states and 0.75s retraction warning timers; verify player isn't stranded on a retracted chasm tile.
8. **Dormant Spore Traps:** Apply optical purification from active `BeamSegment`s; check player vibration/proximity triggers; advance `TELEGRAPHING → ERUPTING` timers and apply cloud slow/exposure effects.
9. **Sentry AI & Stealth:** Advance Sentry waypoint movement and cone sweeps; run LOS raycasts and update `detection` gauge (`PATROL → SUSPICIOUS → ALERTED`); check capture radius (`FAIL` transition).
10. **Exit Portal & Progression:** Check `ExitPortal` seal requirements; update portal bloom state; check checkpoint triggers and player entry into open Exit Portal (`CHAMBER_CLEAR` / `WIN` transition).
11. **Camera, Particles & Audio Dispatch:** Update camera and particle state, then send `frameEvents` to `sfx.js`.

### 5.2 Canvas Render Pipeline (`960 × 576`)
1. Clear the canvas and apply the camera transform.
2. Draw cached environment, hyphae, exit portal, and spore traps.
3. Draw Sentry cones, receptors, emitters, prisms, Sentries, player, and pooled particles.
4. Apply lighting and world glows, draw optical beams and EMP effects, then draw prism prompts.
5. Restore the camera transform and draw the screen-space HUD or menu/state overlay.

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
- **`BeamSegment`:** `{ x1, y1, x2, y2, wavelength, sourceId, hitKind?, hitId? }`
- **`SentryRuntime`:** Movement state (`PATROL`, `INVESTIGATE`, `RETURN`, or `DISABLED`) and alert level (`CALM`, `SUSPICIOUS`, or `ALERT`) are separate runtime fields.
- **`SaveData` (`mycelium_periscope_save_v1`):**
```js
{
  version: 1,
  highestUnlockedLevel: 1,
  levels: {
    // "1": { completed: true, bestTimeSec: 78.4 }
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
- `resumeRun` is saved at run start, checkpoint activation, pause, and periodically during play. A saved checkpoint resumes at its configured tile with recorded latched receptors; otherwise the chamber starts at its spawn.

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
- **Level Schema Validation:** On level hydration, `progression.js` validates `30 × 18` grid dimensions, spawn/checkpoint walkability, and entity links; malformed descriptors produce contextual errors.
- **Infinite Raycast Guard:** `optics.js` caps bounces at `MAX_BEAM_BOUNCES = 16` and tracks prism/direction visits so cyclic arrangements terminate safely.
- **Storage Isolation:** `saveManager.js` guards storage access and validates JSON versions; unavailable storage uses in-memory state, and invalid data is sanitized to defaults unless a valid in-memory state is available.
- **Audio Autoplay Safety:** `audioEngine.js` wraps `AudioContext` creation/resume in guards and silently degrades to visual-only play if Web Audio is unavailable.

### 8.2 Performance Characteristics (Not Benchmarked)
- **Static Tile Caching:** `environmentRenderer.js` caches static chamber geometry in an offscreen canvas.
- **Bounded Particle Pools:** `particles.js` pre-allocates 90 ambient particles and 48 effect-particle slots, reusing objects.
- **Bounded Raycasting:** Tilemap DDA traversal advances through grid boundaries; this documents the algorithm, not a measured frame-time guarantee.
- **Dirty-Flagged Optics:** The main update recomputes beams when interaction or world state marks them dirty. No sustained frame-rate benchmark is claimed here.

### 8.3 Testing & Verification
- **Browser Suite (`tests/`):** A dependency-free browser page imports all 43 source modules and runs behavior checks for level descriptors and representative movement, optics, stealth, EMP, traps, progression, saves, keyboard menus, audio fallback, and reduced motion.
- **Phase 29 Results:** The suite completed with 76 passed, 0 failed, and 0 skipped. A separate browser smoke check loaded/rendered all six levels, exercised keyboard movement and pause, and reported no console/page errors.
- **Coverage Limits:** These checks are not a solvability proof or full campaign playthrough; sustained performance and audible output were not benchmarked. Phase 30 remains the final integration/release phase.

---

## 9. Current Project Folder Structure

The actual source and test modules are:

```text
Mycelium Periscope/
├── .gitignore
├── index.html                      # Root HTML mounting 960×576 canvas & font/ARIA metadata
├── README.md                       # Project overview, controls, local run & test instructions
├── docs/
│   ├── GDD.md                      # Game Design Document
│   ├── ROADMAP.md                  # 30-phase development roadmap
│   └── ARCHITECTURE.md             # Current module and data-flow notes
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
│   │   ├── renderer.js             # 960×576 canvas render pipeline
│   │   ├── environmentRenderer.js  # Offscreen tile cache and lighting
│   │   ├── beamRenderer.js         # Beams and receptor rendering
│   │   ├── hyphaeRenderer.js       # Bridges and exit portal rendering
│   │   ├── playerRenderer.js       # Procedural scout, periscope mast & lantern aura
│   │   ├── prismRenderer.js        # Emitters, prisms and interaction prompts
│   │   ├── sentryRenderer.js       # Sentries and vision cones
│   │   ├── particles.js            # Pooled ambient spores, sparks & cloud puffs
│   │   └── vfx.js                  # Additive beam glow, EMP rings, cones & vignettes
│   ├── audio/
│   │   ├── audioEngine.js          # Web Audio lifecycle, master gain & mute toggle
│   │   └── sfx.js                  # Procedural ambient beds & event-driven SFX
│   ├── ui/
│   │   ├── hud.js                  # Canvas HUD, seal pips, detection bar & key prompts
│   │   ├── menuAtmosphere.js       # Menu background ambience
│   │   └── menus.js                # Keyboard-only Title, Level Select, Pause, Help & End UI
│   └── levels/
│       ├── index.js                # Ordered registry of exact 6 levels
│       ├── level1.js               # 1. The Fungal Entrance
│       ├── level2.js               # 2. The Hyphae Network
│       ├── level3.js               # 3. The Spore Labyrinth
│       ├── level4.js               # 4. The EMP Chambers
│       ├── level5.js               # 5. The Mycelium Depths
│       └── level6.js               # 6. The Mycelium Core
└── tests/
    ├── index.html                  # Browser test runner page
    ├── testRunner.js               # Dependency-free checks
    └── README.md                   # Test setup and coverage notes
```

---

## 10. Key Technical Decisions & Rationale

| Decision | Choice Made | Rationale |
|---|---|---|
| **Runtime & Packaging** | Vanilla JS ES Modules (`<script type="module">`), zero frameworks/bundlers | Runs directly via any local static server with zero dependency drift, instant iteration, and clean 30-phase commits. |
| **Canvas Resolution** | Fixed `960 × 576` (`30 × 18` × `32` px tiles) | Exact `16:9` integer multiple of `32` px tiles; large enough for multi-chamber optical puzzles and stealth corridors while fitting standard viewports cleanly. |
| **Timestep Strategy** | Fixed `60 Hz` accumulator (`1/60` s) with `0.1` s delta clamp | Keeps EMP pulse timing, Sentry detection fill rates, and bridge safety buffers deterministic across all monitor refresh rates and tab switches. |
| **Physics Model** | Continuous circle collider (`r = 10` px) over `32 × 32` grid | Delivers smooth corner-sliding movement for sneaking behind cover while retaining grid-exact optical and chasm alignment. |
| **Prism Orientations** | Discrete `8`-way (`45°` snapped) directions; each key press rotates `90°` | Keeps diagonal beam directions while using discrete keyboard interactions. |
| **Rendering Stack** | HTML5 2D Canvas + offscreen static tile caching | Fits the 2D presentation and supports crisp lines, vision polygons, additive glows, and accessibility symbols without WebGL. |
| **Audio Strategy** | Procedural Web Audio API synthesis | Guarantees zero broken audio file loads, tiny repository footprint, and dynamic level-keyed ambient drones and chimes. |
| **Persistence** | Versioned JSON in `localStorage` | Synchronous, universally supported in static browser apps, ideal for small save/checkpoint payloads and user accessibility preferences. |
| **State & Logic Separation** | JavaScript level definitions + shared systems + event buffer | Keeps shared mechanics data-driven and supports browser-based simulation tests. |
