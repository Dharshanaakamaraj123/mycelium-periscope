# Mycelium Periscope

A **2D top-down stealth and optical puzzle adventure** set in dark, bioluminescent subterranean fungal chambers.

> **Current Status:** **Phase 3 — Project Setup and Folder Structure complete.**  
> HTML5/CSS3/ES-module scaffolding (`960 × 576` canvas) and module placeholders are in place; gameplay systems are scheduled for Phases 4–30. See [docs/GDD.md](docs/GDD.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/ROADMAP.md](docs/ROADMAP.md).

---

## Core Specifications

- **Genre:** 2D Top-Down Stealth & Optical Puzzle Adventure
- **Canvas Resolution:** `960 × 576` px (`30 × 18` grid at `32 × 32` px per tile)
- **Tech Stack:** HTML5 Canvas, CSS3, Vanilla JavaScript (ES Modules, zero external runtime dependencies)
- **Controls:** **100% Keyboard-Only** (no mouse required)
- **Scope:** Exactly **6 playable levels**, developed across **30 discrete phases** (1 Git commit per completed phase)

---

## Story, Objectives & Gameplay Loop

### Story
Deep beneath the surface lies the **Mycelial Vault**, a living underground fungal network nourished by ancient **Photonic Spore Beams**. When a rogue reclamation system unleashed **Spore-Watcher Sentries** and **EMP Pylons**, the Vault's light conduits were severed and its chambers began to calcify.

Playing as **Vael**, a **Mycelial Periscope Scout** outfitted with a brass-and-quartz optical harness, you descend through six subterranean chambers to redirect trapped light beams, reawaken dormant hyphae pathways, survive autonomous patrols and spore hazards, and restore the **Mycelium Core**.

### Objectives & Loop
1. **Scout:** Use the **Periscope Peek** (`Tab`/`C`) and **Biolume Lantern** (`F`) to survey dark corridors, patrol sightlines, spore traps, and chasm anchors.
2. **Infiltrate:** Move smoothly behind fungal pillars, sneaking (`Shift`) to quiet footsteps and avoid waking vibration-sensitive spore pods.
3. **Align Prisms:** Rotate **Optical Prism Stalks** and **Beam Splitters** (`Q`/`E`) between EMP lockouts to bend light beams across chambers.
4. **Awaken Pathways:** Energize **Receptor Nodes** to weave hidden **Hyphae Bridges** across chasms and illuminate **Safe Corridors**.
5. **Escape:** Unseal and enter each chamber's **Exit Portal** to save progress and descend to the next level.

---

## Gameplay Mechanics & Keyboard Controls

### Key Mechanics
- **Smooth Top-Down Movement & Sneaking:** 8-directional movement with wall collision sliding; holding `Shift` slows pace, muffles noise, and avoids triggering dormant spore traps.
- **Periscope Peek & Biolume Lantern:** Hold `Tab` or `C` with directional keys to pan your periscope ahead; toggle `F` between Dim (harder for Sentries to spot) and Bright (reveals subtle hidden bridge/trap hints).
- **Rotating Prisms & Beam Splitters:** 8-orientation (`45°` snapped) optical stalks refract or split beams into multiple paths.
- **Hidden Hyphae Bridges & Safe Corridors:** Chasms and hazard lanes remain impassable until linked Receptor Nodes are energized.
- **Sentry AI & Stealth:** Raycast-occluded vision cones transition Sentries across **Patrol → Suspicious → Alerted/Pursuit** states.
- **EMP Pulses & Prism Locking:** Periodic electromagnetic waves from EMP Pylons temporarily lock unshielded prisms in place, demanding timed rotation windows.
- **Dormant Spore Traps:** Proximity/vibration-activated pods telegraph before erupting toxic clouds; sneaking avoids outer triggers, and direct light beams purify designated pods.
- **Audio, VFX, Save & Accessibility:** Procedural Web Audio synthesizer, `localStorage` save/resume and checkpoints, High-Contrast mode (`H`), colorblind beam symbols, and Reduced Motion support.

### Keyboard Controls (No Mouse Required)

| Key(s) | Action |
|---|---|
| `W` `A` `S` `D` / `Arrow Keys` | Move character / Navigate menus |
| `Shift` (Hold) | Sneak (silent walk, bypasses outer spore triggers) |
| `E` / `Space` | Rotate adjacent prism Clockwise (+45°) |
| `Q` / `Backspace` | Rotate adjacent prism Counter-Clockwise (-45°) |
| `Tab` or `C` (Hold + Move) | Periscope Peek (pan view ahead behind cover) |
| `F` | Toggle Biolume Lantern (Dim stealth / Bright reveal) |
| `Enter` / `Space` | Confirm menu selection |
| `Esc` / `P` | Pause / Back |
| `R` | Restart current chamber |
| `M` | Mute / Unmute audio |
| `H` | Toggle High-Contrast & accessibility symbols |

---

## The Six Fixed Levels & Difficulty Progression

| # | Level Name | Theme & Setting | Core Puzzle & Hazards | Difficulty Role |
|---|---|---|---|---|
| **1** | **The Fungal Entrance** | Shallow limestone threshold with soft teal bioluminescence | 1st prism rotations, 1 hidden hyphae bridge, 1 slow Sentry | **Onboarding:** Movement, scouting, basic beam + stealth |
| **2** | **The Hyphae Network** | Suspended root walkways over deep indigo chasms | Beam Splitter routing, dual bridge receptors, 2 Sentries | **Spatial Routing:** Multi-bridge sequencing & overlapping cones |
| **3** | **The Spore Labyrinth** | Winding fungal hedge-maze with amber mist | **Dormant Spore Traps**, optical spore purification, 3 Sentries | **Stealth Precision:** Quiet traversal & narrow sightlines |
| **4** | **The EMP Chambers** | Brass-and-quartz conduit halls with electric arcs | **EMP Pylons & Prism Locking**, timed relays, 3 faster Sentries | **Timing Pressure:** Pre-positioning between pulse lockouts |
| **5** | **The Mycelium Depths** | Deep violet cavern cathedral with multi-tier chasms | Dual-wavelength beams, safe corridors, spore fields, EMP + 3–4 Sentries | **Full Synthesis:** Interlocking multi-stage puzzle dependencies |
| **6** | **The Mycelium Core** | Radiant magenta-gold nexus surrounded by obsidian walls | 3 simultaneous Core Receptors, dual splitters, triple EMPs, 4 elite Sentries | **Mastery Finale:** Synchronized beams under peak hazard pressure |

---

## 30-Phase Development Roadmap Overview

Every phase corresponds to **exactly 1 Git commit** (30 phases = 30 separate commits). Full deliverables and verification criteria are defined in [docs/ROADMAP.md](docs/ROADMAP.md).

### Planning & Foundation (Phases 1–5)
1. **Game Design and Planning** *(Complete)* — `README.md`, `docs/GDD.md`, and `docs/ROADMAP.md`.
2. **Technical Architecture** *(Complete)* — Module boundaries, schemas, and `docs/ARCHITECTURE.md`.
3. **Project Setup and Folder Structure** *(Complete)* — `.gitignore`, `index.html`, `styles/main.css`, `src/main.js`, `src/config.js`, `960 × 576` canvas scaffold, and module placeholders.
4. **Main Menu and UI** — Keyboard-navigable Title, Level Select, Help, and Pause UI shell.
5. **Core Game Engine** — Fixed-timestep loop, state machine, keyboard input manager, and math helpers.

### Movement, World & Optics Foundation (Phases 6–12)
6. **Player Movement and Animation** — Smooth 8-way scout movement, sneak mode, lantern toggle, and procedural animation.
7. **Collision and Physics** — `30 × 18` tilemap containment, wall sliding, and chasm collision bounds.
8. **Camera and Environment** — Periscope Peek panning, dark fungal tile rendering, and ambient spores.
9. **Prism Rotation System** — 8-direction (`45°`) Optical Prism Stalks, Beam Splitters, and `Q`/`E`/`Space` rotation.
10. **Optical Beam System** — Multi-bounce raycasting, reflections, beam splitting, and Receptor Nodes.
11. **Hyphae Network and Hidden Bridges** — Receptor-powered Hidden Hyphae Bridges, Safe Corridors, and Exit Portal seal linking.
12. **Level 1 Development** — *The Fungal Entrance* (`src/levels/level1.js`).

### Stealth, Hazards & Remaining Levels (Phases 13–21)
13. **Sentry AI and Patrol System** — Waypoint patrols and wall-occluded vision cones.
14. **Stealth and Detection Mechanics** — Suspicion/Alert state machine, detection meter, pursuit, and capture reset.
15. **EMP System** — Periodic EMP Pylons, shockwaves, shielded alcoves, and prism locking.
16. **Dormant Spore Traps** — Vibration-triggered spore pods, quiet `Shift` bypass, toxic clouds, and optical purification.
17. **Level 2 Development** — *The Hyphae Network* (`src/levels/level2.js`).
18. **Level 3 Development** — *The Spore Labyrinth* (`src/levels/level3.js`).
19. **Level 4 Development** — *The EMP Chambers* (`src/levels/level4.js`).
20. **Level 5 Development** — *The Mycelium Depths* (`src/levels/level5.js`).
21. **Level 6 Development** — *The Mycelium Core* (`src/levels/level6.js`).

### Progression, Audio, Visuals & Accessibility (Phases 22–25)
22. **Level Progression and Save System** — Chamber transitions, checkpoints, and `localStorage` save/resume persistence.
23. **Audio and Sound Effects** — Procedural Web Audio ambient soundscape and spatialized SFX.
24. **Visual Effects and Lighting** — Optical glows, EMP wave rings, spore cloud layering, portal blooms, and screen shake.
25. **UI, HUD and Accessibility** — In-game HUD, contextual key prompts, High-Contrast (`H`), colorblind beam symbols, and Reduced Motion.

### Balance, Testing & Release (Phases 26–30)
26. **Game Balance and Difficulty** — Escalation tuning across all 6 chambers.
27. **Gameplay Polish and Optimization** — Frame pacing, raycast optimization, and input feel polish.
28. **Automated Testing and Bug Fixes** — Verification scripts across optics, stealth, hazards, persistence, and solvability.
29. **Final QA and Documentation** — Full keyboard-only QA across all 6 levels and final documentation sync.
30. **Final Integration and Release Preparation** — Final regression verification and release readiness.

---

## Proposed Technical Architecture & Folder Structure

The project uses native browser ES modules organized cleanly into core engine, world, entities, gameplay systems, rendering, audio, UI, and level data layers:

```text
Mycelium Periscope/
├── .gitignore                  # OS, editor, log, and temporary file exclusions
├── index.html                  # Root document with 960x576 canvas mount
├── README.md                   # Project overview & planning summary (this file)
├── docs/
│   ├── GDD.md                  # Full Game Design Document
│   ├── ARCHITECTURE.md         # Module contracts & schemas (Phase 2)
│   └── ROADMAP.md              # 30-phase / 30-commit roadmap
├── styles/
│   └── main.css                # Dark viewport styling & keyboard UI layout
├── src/
│   ├── main.js                 # ES module entry point
│   ├── config.js               # Resolution (960x576), grid (30x18), constants
│   ├── core/                   # engine.js, input.js, stateMachine.js, math.js
│   ├── world/                  # tilemap.js, camera.js
│   ├── entities/               # player.js, prism.js, receptor.js, hyphaeBridge.js,
│   │                           # sentry.js, empPylon.js, sporeTrap.js, exitPortal.js
│   ├── systems/                # optics.js, stealth.js, emp.js, progression.js,
│   │                           # saveManager.js, accessibility.js
│   ├── render/                 # renderer.js, environmentRenderer.js,
│   │                           # playerRenderer.js, particles.js, vfx.js
│   ├── audio/                  # audioEngine.js, sfx.js
│   ├── ui/                     # hud.js, menus.js
│   └── levels/                 # index.js, level1.js .. level6.js
└── tests/                      # Automated verification placeholder (Phase 28)
```
