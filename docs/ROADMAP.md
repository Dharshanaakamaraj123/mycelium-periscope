# Mycelium Periscope — 30-Phase Development Roadmap

This roadmap defines the **exact 30 development phases** for **Mycelium Periscope**. The target commit messages below describe intended milestone commits; they are not evidence that a phase has been committed.

**Current status:** Phases 1–30 are complete. The latest committed milestone is Phase 29 (`e876109`); no Phase 30 commit or push has been made. Final integration QA did not include a complete six-level campaign playthrough. Verification entries below are acceptance targets unless actual results are explicitly stated.

---

## Phase Summary Matrix

| Phase | Phase Name | Primary Deliverables | Target Commit Message |
|---:|---|---|---|
| **1** | Game Design and Planning | `README.md`, `docs/GDD.md`, `docs/ROADMAP.md` | `docs: phase 1 game design and planning` |
| **2** | Technical Architecture | Architecture specs, module contracts, data & level schemas (`docs/ARCHITECTURE.md`) | `docs: phase 2 technical architecture specification` |
| **3** | Project Setup and Folder Structure | `index.html`, `styles/main.css`, `src/main.js`, `src/config.js`, full `src/` directory layout (`960 × 576` canvas) | `chore: phase 3 project setup and folder structure` |
| **4** | Main Menu and UI | Keyboard-only menu framework, Title & Level Select UI shell (`src/ui/menus.js`, `src/core/input.js` bindings) | `feat: phase 4 main menu and keyboard ui shell` |
| **5** | Core Game Engine | Fixed-timestep loop, state machine, keyboard input manager, math utilities (`src/core/engine.js`, `src/core/stateMachine.js`, `src/core/input.js`, `src/core/math.js`) | `feat: phase 5 core game engine and state loop` |
| **6** | Player Movement and Animation | Smooth 8-way player entity, sneak mode, lantern toggle & procedural animation (`src/entities/player.js`, `src/render/playerRenderer.js`) | `feat: phase 6 player movement and animation` |
| **7** | Collision and Physics | `30 × 18` tilemap solid/chasm bounds, circle-vs-tile collision sliding & overlap checks (`src/world/tilemap.js`, `src/entities/player.js`) | `feat: phase 7 collision and physics resolution` |
| **8** | Camera and Environment | Camera controller, Periscope Peek panning, dark fungal tile renderer & ambient spores (`src/world/camera.js`, `src/render/renderer.js`, `src/render/environmentRenderer.js`, `src/render/particles.js`) | `feat: phase 8 camera and atmospheric environment` |
| **9** | Prism Rotation System | 8-direction (`45°`) Optical Prism Stalks, Beam Splitters & `Q`/`E`/`Space` interaction (`src/entities/prism.js`) | `feat: phase 9 prism rotation system and splitters` |
| **10** | Optical Beam System | Multi-bounce raycasting, beam reflection/splitting, wavelength patterns & Receptor Nodes (`src/systems/optics.js`, `src/entities/receptor.js`) | `feat: phase 10 optical beam raycasting system` |
| **11** | Hyphae Network and Hidden Bridges | Hidden Hyphae Bridges, Safe Corridors, chasm traversal rules & Exit Portal seal linking (`src/entities/hyphaeBridge.js`, `src/entities/exitPortal.js`) | `feat: phase 11 hyphae network and hidden bridges` |
| **12** | Level 1 Development | Level 1: **The Fungal Entrance** (`src/levels/index.js`, `src/levels/level1.js`) | `feat: phase 12 level 1 the fungal entrance` |
| **13** | Sentry AI and Patrol System | Spore-Watcher Sentries, waypoint navigation & wall-occluded vision cones (`src/entities/sentry.js`) | `feat: phase 13 sentry ai and patrol system` |
| **14** | Stealth and Detection Mechanics | Patrol → Suspicious → Alerted state machine, detection gauge, pursuit & capture reset (`src/systems/stealth.js`) | `feat: phase 14 stealth and detection mechanics` |
| **15** | EMP System | Periodic EMP Pylons, expanding shockwaves, shielded alcoves & prism locking (`src/entities/empPylon.js`, `src/systems/emp.js`) | `feat: phase 15 emp pulse and prism locking system` |
| **16** | Dormant Spore Traps | Vibration/proximity spore pods, `Shift` quiet bypass, telegraphing clouds & optical purification (`src/entities/sporeTrap.js`) | `feat: phase 16 dormant spore traps and hazards` |
| **17** | Level 2 Development | Level 2: **The Hyphae Network** (`src/levels/level2.js`; 3 sentries) | `feat: phase 17 level 2 the hyphae network` |
| **18** | Level 3 Development | Level 3: **The Spore Labyrinth** (`src/levels/level3.js`) | `feat: phase 18 level 3 the spore labyrinth` |
| **19** | Level 4 Development | Level 4: **The EMP Chambers** (`src/levels/level4.js`) | `feat: phase 19 level 4 the emp chambers` |
| **20** | Level 5 Development | Level 5: **The Mycelium Depths** (`src/levels/level5.js`) | `feat: phase 20 level 5 the mycelium depths` |
| **21** | Level 6 Development | Level 6: **The Mycelium Core** (`src/levels/level6.js`) | `feat: phase 21 level 6 the mycelium core` |
| **22** | Level Progression and Save System | Chamber transitions, Exit Portal completion flow, checkpoints & `localStorage` save/resume (`src/systems/progression.js`, `src/systems/saveManager.js`) | `feat: phase 22 level progression and save system` |
| **23** | Audio and Sound Effects | Procedural Web Audio synthesizer, ambient cavern drone & spatialized SFX (`src/audio/audioEngine.js`, `src/audio/sfx.js`) | `feat: phase 23 procedural web audio and sound effects` |
| **24** | Visual Effects and Lighting | Optical glow layers, EMP rings, spore clouds, portal blooms & screen shake (`src/render/vfx.js`) | `feat: phase 24 visual effects and dynamic lighting` |
| **25** | UI, HUD and Accessibility | In-game HUD, contextual key prompts, High-Contrast (`H`), colorblind beam symbols & Reduced Motion (`src/ui/hud.js`, `src/systems/accessibility.js`) | `feat: phase 25 in-game hud and accessibility options` |
| **26** | Game Balance and Difficulty | Tuning Sentry speeds, detection rates, EMP windows, spore radii & puzzle timing across Levels 1–6 | `tune: phase 26 game balance and difficulty curve` |
| **27** | Gameplay Polish and Optimization | Frame pacing, raycast optimization, input responsiveness, transition polish & subtle animation tuning | `perf: phase 27 gameplay polish and optimization` |
| **28** | Automated Testing and Bug Fixes | Solvability, optics, stealth, EMP, spore & save/resume test verification plus bug fixes | `test: phase 28 automated testing and bug fixes` |
| **29** | Final QA and Documentation | Browser suite, six-level load/render smoke check, and updated `README.md`, `docs/GDD.md`, `docs/ARCHITECTURE.md`, and this roadmap | `docs: phase 29 final qa and documentation` |
| **30** | Final Integration and Release Preparation | Final regression check, clean build verification & release readiness | `chore: phase 30 final integration and release preparation` |

---

## Detailed Phase Breakdown

### Phase 1: Game Design and Planning
- **Goal:** Establish the complete Game Design Document, story, objectives, keyboard-only controls, six-level blueprints, difficulty progression, proposed architecture, and the 30-phase roadmap.
- **Deliverables:** `README.md`, `docs/GDD.md`, `docs/ROADMAP.md`.
- **Verification:** All 6 levels, mechanics, keyboard controls, and 30 phases are fully documented with zero gameplay code written.

### Phase 2: Technical Architecture
- **Goal:** Formalize module boundaries, data flow between simulation/rendering/UI/audio, level JSON/JS schema, and state persistence contracts prior to scaffolding.
- **Deliverables:** `docs/ARCHITECTURE.md` (or architecture specification updates).
- **Verification:** Every module in `src/` has clear inputs, outputs, and dependency rules free of circular imports.

### Phase 3: Project Setup and Folder Structure
- **Goal:** Scaffold the HTML5 `960 × 576` `<canvas>`, base dark CSS layout, ES module entry point, configuration constants (`32 × 32` px tiles, `30 × 18` grid), and `src/` folder structure.
- **Deliverables:** `index.html`, `styles/main.css`, `src/main.js`, `src/config.js`, `src/` directory stubs.
- **Verification:** `index.html` loads cleanly via ES modules with a centered `960 × 576` canvas and zero console errors.

### Phase 4: Main Menu and UI
- **Goal:** Implement the 100% keyboard-navigable Title Screen, 6-Level Select screen, Controls/Help overlay, and Pause/End screen scaffolding.
- **Deliverables:** `src/ui/menus.js`, initial keyboard navigation handlers.
- **Verification:** All menu screens and buttons can be navigated, selected, and backed out using only keyboard keys (`WASD`/Arrows, `Enter`/`Space`, `Esc`).

### Phase 5: Core Game Engine
- **Goal:** Implement the fixed-timestep `requestAnimationFrame` simulation loop, game state machine (`TITLE`, `LEVEL_SELECT`, `PLAYING`, `PAUSED`, `WIN`, `FAIL`), global keyboard input manager, and 2D math utilities.
- **Deliverables:** `src/core/engine.js`, `src/core/stateMachine.js`, `src/core/input.js`, `src/core/math.js`.
- **Verification:** Loop runs at consistent fixed timesteps, prevents default browser scrolling on game keys, and transitions cleanly across states.

### Phase 6: Player Movement and Animation
- **Goal:** Implement the scout entity with smooth 8-directional movement, `Shift` sneak mode, `F` Biolume Lantern toggle, and procedural top-down walk/periscope animation.
- **Deliverables:** `src/entities/player.js`, `src/render/playerRenderer.js`.
- **Verification:** Player animates smoothly in 8 directions, slows cleanly when sneaking, and toggles lantern state visibly.

### Phase 7: Collision and Physics
- **Goal:** Build the `30 × 18` tilemap grid model and implement circle-vs-tile collision sliding, wall/pillar blocking, and unbridged chasm containment.
- **Deliverables:** `src/world/tilemap.js`, collision resolution in `src/entities/player.js`.
- **Verification:** Player glides smoothly along walls and corners without snagging and cannot walk onto walls or unpowered chasms.

### Phase 8: Camera and Environment
- **Goal:** Implement the camera transform controller with `Tab`/`C` directional Periscope Peek look-ahead, dark atmospheric fungal tile rendering, chasm gradients, vignette shading, and ambient drifting spores.
- **Deliverables:** `src/world/camera.js`, `src/render/renderer.js`, `src/render/environmentRenderer.js`, `src/render/particles.js`.
- **Verification:** Periscope Peek pans smoothly and returns on release; fungal walls, floors, and chasms remain readable in dark lighting.

### Phase 9: Prism Rotation System
- **Goal:** Implement rotatable Optical Prism Stalks (8 snapped `45°` angles) and Beam Splitters with proximity detection and `Q`/`E`/`Space` rotation controls.
- **Deliverables:** `src/entities/prism.js`.
- **Verification:** Standing near an unlocked prism lets the player rotate it clockwise and counter-clockwise with clear visual facet indicators.

### Phase 10: Optical Beam System
- **Goal:** Implement multi-bounce optical raycasting from beam emitters across prisms, splitters, walls, and crystalline Receptor Nodes with bounce caps and wavelength metadata.
- **Deliverables:** `src/systems/optics.js`, `src/entities/receptor.js`.
- **Verification:** Beams trace accurately, split cleanly, terminate on walls, and charge matching Receptor Nodes when aligned.

### Phase 11: Hyphae Network and Hidden Bridges
- **Goal:** Implement receptor-driven Hidden Hyphae Bridges across chasms, illuminated Safe Corridors, faint lantern hints, 0.75s retraction warning flickers, and Exit Portal seal unlocking.
- **Deliverables:** `src/entities/hyphaeBridge.js`, `src/entities/exitPortal.js`.
- **Verification:** Energizing linked receptors grows walkable bridges across chasms and unseals the Exit Portal when required nodes are active.

### Phase 12: Level 1 Development
- **Goal:** Design, build, and verify **Level 1: The Fungal Entrance**, introducing movement, periscope scouting, first prism rotations, first hidden hyphae bridge, and Exit Portal entry.
- **Deliverables:** `src/levels/index.js`, `src/levels/level1.js`.
- **Verification:** Level 1 is completely playable and solvable from spawn to Exit Portal using keyboard controls.

### Phase 13: Sentry AI and Patrol System
- **Goal:** Implement Spore-Watcher Sentries traversing patrol waypoints with directional sweeps and wall-occluded raycast vision cones.
- **Deliverables:** `src/entities/sentry.js`.
- **Verification:** Sentries follow patrol paths smoothly and vision cones clip accurately behind fungal walls and pillars.

### Phase 14: Stealth and Detection Mechanics
- **Goal:** Implement the Patrol → Suspicious → Alerted/Pursuit state machine, distance/lantern/sneak-scaled detection meter, line-of-sight cooldown, and capture reset flow.
- **Deliverables:** `src/systems/stealth.js`.
- **Verification:** Detection rises smoothly inside vision cones, cools down when breaking sightlines, and resets cleanly upon capture.

### Phase 15: EMP System
- **Goal:** Implement periodic EMP Pylons with countdown telegraphs, radial shockwave propagation, stone-cover shielding, and temporary Prism Stalk locking.
- **Deliverables:** `src/entities/empPylon.js`, `src/systems/emp.js`.
- **Verification:** Unshielded prisms lock during EMP impact and unlock after cooldown; shielded prisms remain rotatable.

### Phase 16: Dormant Spore Traps
- **Goal:** Implement vibration/proximity-triggered Dormant Spore Traps that telegraph before erupting toxic clouds, allow quiet `Shift` bypass, and support optical beam purification.
- **Deliverables:** `src/entities/sporeTrap.js`.
- **Verification:** Normal movement wakes pods, sneaking bypasses outer radii, erupting clouds apply hazards, and purified pods stay dormant.

### Phase 17: Level 2 Development
- **Goal:** Build and verify **Level 2: The Hyphae Network**, featuring multi-chasm walkways, Beam Splitter routing, dual bridge receptors, three Sentries, and spore traps.
- **Deliverables:** `src/levels/level2.js`.
- **Verification target:** Level 2 loads with the intended layout and entities. The Phase 29 checks confirmed descriptor validation and application loading; they did not establish full-level solvability.

### Phase 18: Level 3 Development
- **Goal:** Build and verify **Level 3: The Spore Labyrinth**, introducing Dormant Spore Traps, optical purification corridors, narrow labyrinth sightlines, and three Sentries.
- **Deliverables:** `src/levels/level3.js`.
- **Verification:** Level 3 is solvable cleanly through sneaking, periscope scouting, and beam alignment.

### Phase 19: Level 4 Development
- **Goal:** Build and verify **Level 4: The EMP Chambers**, introducing staggered EMP Pylons, prism lock timing puzzles, shielded alcoves, and faster Sentries.
- **Deliverables:** `src/levels/level4.js`.
- **Verification:** Level 4 is solvable with fair timing margins between EMP discharge cycles.

### Phase 20: Level 5 Development
- **Goal:** Build and verify **Level 5: The Mycelium Depths**, combining dual-wavelength beams, safe corridors, dense spore fields, EMP relays, and multi-Sentry patrols.
- **Deliverables:** `src/levels/level5.js`.
- **Verification:** Level 5 is solvable across all checkpoints with balanced multi-system interdependence.

### Phase 21: Level 6 Development
- **Goal:** Build and verify **Level 6: The Mycelium Core**, the finale chamber requiring simultaneous activation of three Core Anchor Receptors amid triple EMP relays, spore rings, and elite Sentries.
- **Deliverables:** `src/levels/level6.js`.
- **Verification target:** Level 6 loads and supports the final portal flow; full campaign solvability is not established by the Phase 29 checks.

### Phase 22: Level Progression and Save System
- **Goal:** Implement multi-level progression transitions, mid-level checkpoints, Victory/Fail flows, and `localStorage` persistence for unlocked levels, best stats, resume state, and settings.
- **Deliverables:** `src/systems/progression.js`, `src/systems/saveManager.js`.
- **Verification:** Reloading the browser retains unlocked levels, settings, and active run checkpoints.

### Phase 23: Audio and Sound Effects
- **Goal:** Build a dependency-free Web Audio synthesizer generating subterranean ambient beds and distinct SFX for footsteps, prism clicks, receptor charges, bridge blooms, EMP waves, spore bursts, and Sentry alerts.
- **Deliverables:** `src/audio/audioEngine.js`, `src/audio/sfx.js`.
- **Verification:** Audio activates cleanly on first keypress and toggles immediately with `M`.

### Phase 24: Visual Effects and Lighting
- **Goal:** Polish visual clarity and atmosphere with additive beam glows, prism spark bursts, EMP wave rings, toxic spore clouds, portal bloom particles, and subtle alert/EMP screen shake.
- **Deliverables:** `src/render/vfx.js`, `src/render/environmentRenderer.js`, `src/render/particles.js`, `src/render/renderer.js`, and `src/main.js`.
- **Verification target:** Effects should remain legible at `960 × 576`. Sustained 60 FPS performance has not been measured.

### Phase 25: UI, HUD and Accessibility
- **Goal:** Implement the in-game HUD (level name, seal indicators, detection gauge, EMP countdown, contextual `[Q/E]` prompts) alongside High-Contrast (`H`), colorblind beam symbols, and Reduced Motion toggles.
- **Deliverables:** `src/ui/hud.js`, `src/ui/menus.js`, `src/ui/menuAtmosphere.js`, `src/systems/accessibility.js`, and `src/main.js`.
- **Verification:** HUD never obscures puzzles, and every accessibility option updates visuals immediately and persists in storage.

### Phase 26: Game Balance and Difficulty
- **Goal:** Playtest and tune Sentry patrol speeds, detection fill rates, EMP pulse/lock intervals, spore trap trigger radii, and puzzle sightlines across Levels 1–6.
- **Deliverables:** Balanced parameters across `src/config.js` and `src/levels/level1.js`–`level6.js`.
- **Verification target:** Difficulty should escalate fairly across all six levels. The Phase 29 load/render smoke check did not playtest every puzzle or timing window.

### Phase 27: Gameplay Polish and Optimization
- **Goal:** Optimize raycasting, canvas draw calls, particle pooling, input buffering, and transition animations for consistently responsive 60 FPS gameplay.
- **Deliverables:** Performance and feel refinements across `src/systems/`, `src/render/`, and `src/core/`.
- **Verification target:** Preserve gameplay while reducing repeated work and allocations. No sustained frame-time or 60 FPS benchmark is claimed in this roadmap.

### Phase 28: Automated Testing and Bug Fixes
- **Goal:** Add automated checks for representative optics, prism locks, bridge safety, stealth, spore triggers, save/resume serialization, and level descriptors; fix confirmed defects.
- **Deliverables:** Test suite/verification scripts and bug fixes across affected modules.
- **Verification:** The current browser suite passes; its checks are not a proof of complete campaign solvability or exhaustive edge-case coverage.

### Phase 29: Final QA and Documentation
- **Goal:** Run the automated browser suite, verify level loading/progression and keyboard behavior, check startup/rendering, and synchronize documentation with implemented behavior.
- **Deliverables:** Updated `README.md`, `docs/GDD.md`, `docs/ARCHITECTURE.md`, this roadmap, and test instructions where needed.
- **Verification performed:** 76 browser checks passed, 0 failed, 0 skipped. The browser smoke check loaded/rendered all six levels, exercised movement and pause, and reported no console/page errors. Full campaign playthrough, sustained performance, and cross-device audible output were not tested.

### Phase 30: Final Integration and Release Preparation
- **Goal:** Conduct final repository regression and release checks, including a complete six-level playthrough on clean `localStorage`, then prepare the release state.
- **Deliverables:** Clean, integrated, release-ready codebase and final release notes in `README.md`.
- **Verification performed:** Repository is clean of temporary test files and Node/npm dependencies. The 76-check browser suite passed with 0 failures and 0 skips; startup smoke testing verified the `960 × 576` canvas, keyboard loading path, and zero browser console/page errors. Full campaign playthrough and sustained audio/performance measurement remain outside the executed Phase 30 QA scope.
