# Mycelium Periscope — Game Design Document (GDD)

**Version:** 1.0 (Phase 1 — Game Design & Planning)  
**Genre:** 2D Top-Down Stealth & Optical Puzzle Adventure  
**Platform:** Web Browser (HTML5 Canvas, CSS3, Vanilla JavaScript ES Modules)  
**Target Resolution:** `960 × 576` pixels (16:9, `30 × 18` grid at `32 × 32` px per tile)  
**Input:** 100% Keyboard-Only (no mouse required)

---

## 1. High Concept & Pillars

**Mycelium Periscope** is a 2D top-down stealth and optical puzzle adventure set inside a bioluminescent subterranean fungal network. Equipped with a brass-and-quartz periscope rig, the player sneaks through dark caverns, rotates optical prism stalks to bend ancient spore-light beams across chasms, awakens hidden hyphae bridges and safe corridors, and survives patrolling Sentries, EMP lockouts, and dormant spore traps across six escalating chambers.

### Design Pillars
1. **Light as Both Key and Risk:** Optical beams bridge chasms and open safe paths, while the player's own bioluminescent lantern reveals secrets at the risk of expanding Sentry detection range.
2. **Deliberate Stealth & Observation:** Periscope scouting lets players survey ahead before committing to a dark corridor or patrol intersection.
3. **Tactile Spatial Puzzles:** Prism rotation, beam splitting, and timed EMP locks reward careful sequencing and positioning rather than twitch reflexes.
4. **Atmospheric Subterranean Dread:** Dark fungal palettes, drifting spores, pulsing EMP arcs, and synthesized subterranean audio create tension without cluttering readability.
5. **Accessible Keyboard-First Play:** Crisp, responsive keyboard controls across all gameplay and menus, paired with visual cues for colorblind and high-contrast accessibility.

---

## 2. Story, World & Objectives

### Premise & Narrative Arc
Deep beneath a silent surface world lies the **Mycelial Vault**, a living subterranean ecosystem sustained by **Photonic Spore Beams**—channels of natural bioluminescent energy that nourish the cavern roots. Centuries ago, an autonomous reclamation protocol misfired, deploying **Spore-Watcher Sentries** and **EMP Pylons** that severed the light conduits and began calcifying the living network.

You play as **Vael**, a **Mycelial Periscope Scout** descending into the Vault with a brass-and-quartz optical harness. Armed with stealth, timing, and optical redirection rather than weapons, Vael must reconnect the severed beams from the shallow threshold down to the **Mycelium Core** before the network goes permanently dark.

### Core Player Objectives
- **Infiltrate** six subterranean fungal chambers without being captured by Sentries or overcome by spore eruptions.
- **Redirect** light beams using rotatable **Optical Prism Stalks** and **Beam Splitters** to energize **Mycelial Receptor Nodes**.
- **Awaken** hidden **Hyphae Bridges** across abyssal chasms and illuminate **Safe Corridors** through hazard zones.
- **Time** interactions around **EMP Pulses** that temporarily lock prisms in place, and move cautiously past **Dormant Spore Traps**.
- **Unlock & Enter** each chamber's **Exit Portal** to save progress and descend deeper toward **The Mycelium Core**.

---

## 3. Core Gameplay Loop

```
[1. Scout Chamber]
   Use Periscope Peek + Biolume Lantern to inspect chasms, patrol cones,
   dormant spore pods, EMP timers, and unaligned prism stalks.
        │
        ▼
[2. Infiltrate & Position]
   Sneak behind fungal pillars and shadows, managing noise/vibration
   around spore traps and staying outside Sentry vision cones.
        │
        ▼
[3. Align Optical Prisms]
   Rotate Prism Stalks (45° increments) between EMP lock cycles to bend
   and split light beams toward target Receptor Nodes.
        │
        ▼
[4. Awaken Hidden Pathways]
   Energized Receptors bloom hidden Hyphae Bridges across chasms and
   carve illuminated Safe Corridors, opening new routes.
        │
        ▼
[5. Unlock & Reach Exit Portal]
   Once all required Receptors are powered, evade remaining Sentries
   to reach the Exit Portal and advance to the next chamber.
```

---

## 4. Gameplay Mechanics

### 4.1 Movement, Sneaking & Periscope Scouting
- **Smooth Top-Down Movement:** Normalized 8-directional movement with wall/corner collision sliding so the player glides smoothly past obstacles without snagging on tile corners.
- **Sneak Mode (Hold `Shift`):** Halves movement speed, silences footsteps, lowers Sentry peripheral detection rate, and prevents triggering vibration-sensitive **Dormant Spore Traps**.
- **Biolume Lantern Toggle (`F`):**
  - **Dimmed (Stealth State):** Minimal personal light radius; reduces Sentry sight range against the player.
  - **Bright (Survey State):** Expands personal light radius, faintly revealing outlines of unpowered **Hidden Hyphae Bridges** and dormant spore triggers at the cost of making the player visible from farther away.
- **Periscope Peek (`Tab` or `C` + Movement Keys):** Extends the player's brass periscope upward to pan the camera slightly ahead (up to 4 tiles in any direction) while the player remains hidden behind cover. Released automatically when movement resumes normally.

### 4.2 Optical Beams, Rotating Prisms & Splitters
- **Beam Emitters:** Stationary fungal lightwells emitting continuous colored optical beams along cardinal or 45° diagonal vectors.
- **Optical Prism Stalks:**
  - Placed at fixed grid sockets; rotated by the player when standing adjacent (`E`/`Space` for +45° clockwise, `Q` for -45° counter-clockwise).
  - Supports **8 discrete orientations** (`0°`, `45°`, `90°`, `135°`, `180°`, `225°`, `270°`, `315°`) with crisp snapping and clear directional facet graphics.
  - Refracts/redirects any incoming beam along its facing output vector.
- **Beam Splitters (Introduced Level 2+):** Specialized twin-facet prisms that split one incoming beam into two outgoing beams (`±45°` or `±90°` relative to facing), enabling simultaneous activation of multiple receptors.
- **Color Filters / Dual-Beam Receptors (Introduced Level 5–6):** Certain prisms or emitters carry distinct wavelengths (Cyan, Amber, Magenta), differentiated by both color and geometric beam patterns (solid, dashed, double-line) for colorblind clarity.

### 4.3 Receptor Nodes, Hidden Hyphae Bridges & Safe Corridors
- **Receptor Nodes:** Crystalline fungal buds that charge when struck by an aligned optical beam.
  - Powering a Receptor Node toggles its linked **Hyphae Bridges**, **Safe Corridors**, or **Exit Portal Seal**.
  - Maintaining the beam keeps the linked structure active; **Latched Receptors** (visually marked with a locking ring) stay energized permanently once charged for 1.0 second.
- **Hidden Hyphae Bridges:**
  - Abyssal chasms block traversal until bridged.
  - When unpowered, faint subterranean root anchors hint at the bridge span (more visible with Lantern Bright).
  - When energized by a Receptor Node, bioluminescent fungal filaments weave rapidly across the chasm, forming a solid, walkable bridge.
  - *Hazard Rule:* If a player steps onto an unlatched bridge whose beam is broken, a 0.75s warning flicker occurs before the bridge retracts.
- **Safe Corridors:** Illuminated pathways cutting through toxic darkness or dense spore zones; stepping outside active safe zones exposes the player to creeping spore decay or alerts.

### 4.4 Sentry AI, Stealth & Detection
- **Spore-Watcher Sentries:** Autonomous biomechanical patrols traversing predefined waypoints or scanning sweeps.
- **Vision Cones:** Projected forward with wall-occluded raycasting so fungal pillars and walls genuinely block line of sight.
- **Three-State Detection Model:**
  1. **Patrol (Cyan/Cool Amber):** Follows waypoint loop; sweeps vision cone steadily.
  2. **Suspicious (Bright Amber):** Triggered when the player briefly enters the outer cone or creates noise. Detection meter fills (0% → 100% over ~1.0s depending on distance and Lantern state); Sentry pauses and turns toward the stimulus.
  3. **Alerted / Pursuit (Crimson):** At 100% detection, Sentry locks onto the player's last seen position and pursues rapidly. If it closes within capture range, the level resets to the start or active checkpoint; breaking line of sight for ~3.5s returns the Sentry to Suspicious, then Patrol.

### 4.5 EMP Pulses & Prism Locking
- **EMP Pylons:** Ancient brass relays that emit periodic electromagnetic shockwaves on a visible countdown ring (e.g., every 6–9 seconds).
- **EMP Shockwave Behavior:**
  - Expanding radial ring with audio hum and warning flash 1.5s before discharge.
  - **Prism Locking:** Any unshielded Prism Stalk caught in an EMP blast becomes **EMP-Locked** (crackling blue arcs, stiffened stalk) for a fixed duration (e.g., 3.5–4.5s) and **cannot be rotated** until the lock decays.
  - **Beam Disruption (Level 6 Elite Pylons):** High-intensity EMP bursts also flicker unlatched beams briefly, requiring players to align routes before the pulse hits.
  - **Shielded Alcoves:** Stone pillars cast "EMP shadows" or designated insulated tiles shield nearby prisms/player from pulse interference where designed.

### 4.6 Dormant Spore Traps
- **Spore Pods:** Cluster growths embedded in cavern floors.
- **Trigger Rules:**
  - Walking normally within a pod's trigger radius (or running/stepping directly onto it) wakes the pod.
  - **Sneaking (`Shift`)** avoids waking dormant pods within outer proximity, allowing quiet passage around edges.
  - **Optical Purification (Level 3+):** Certain pods wither temporarily when an active optical beam passes directly over them, turning a hazard corridor into a **Safe Corridor**.
- **Telegraph & Eruption:** Once triggered, a pod swells and pulses bright orange for 0.9s before releasing a toxic spore cloud that persists for 3.0s. Entering the cloud slows movement, obscures visibility, and drains health/triggers a reset if lingered in.

### 4.7 Level Progression & Exit Portals
- Each chamber contains an **Exit Portal** sealed by 1 to 3 **Portal Seals** linked to key Receptor Nodes.
- When all required seals are energized, the Exit Portal blooms open with an upward vortex animation and chime.
- Stepping into the open Exit Portal saves completion state, records time/detection stats, and transitions smoothly to the next chamber (or Victory screen after Level 6).

---

## 5. Keyboard-Only Controls

All gameplay, menus, pause overlays, and accessibility toggles are 100% operable via keyboard with zero mouse dependency.

| Action | Primary Key(s) | Alternate Key(s) | Context / Behavior |
|---|---|---|---|
| Move / Navigate | `W` `A` `S` `D` | `Arrow Keys` | Smooth 8-way movement; menu cursor navigation |
| Sneak (Quiet Walk) | `Shift` (Hold) | — | Slows movement, suppresses spore-trap vibration, reduces detection |
| Rotate Prism Clockwise | `E` | `Space` | Rotates adjacent unlocked prism +45° |
| Rotate Prism Counter-Clockwise | `Q` | `Backspace` | Rotates adjacent unlocked prism -45° |
| Periscope Peek / Scout | `Tab` (Hold) | `C` (Hold) | Hold + direction keys to pan periscope view ahead |
| Biolume Lantern Toggle | `F` | — | Toggles between Dim (stealth) and Bright (reveal hints) |
| Confirm / Select | `Enter` | `Space` | Activates menu buttons / confirms prompts |
| Pause / Back | `Escape` | `P` | Opens pause menu / closes overlays |
| Restart Chamber | `R` | — | Quick-restarts current level (short hold or pause confirmation) |
| Mute / Unmute Audio | `M` | — | Global audio toggle anywhere |
| High-Contrast Overlay | `H` | — | Toggles high-contrast edges & pattern symbols |

---

## 6. Six-Level Design Specification

Exactly **6 levels** constitute the complete game, each featuring a distinct visual palette, environmental theme, puzzle architecture, and escalating threat mix.

### Level 1: The Fungal Entrance
- **Theme & Atmosphere:** Shallow limestone threshold bathed in soft teal bioluminescence, gentle spore drift, wide stone walkways, and a single shallow chasm.
- **Objectives:**
  1. Orient the initial Emitter Prism to power the Entrance Receptor.
  2. Cross the awakened **Hidden Hyphae Bridge** over the chasm.
  3. Sneak past a single patrolling Sentry to align the Portal Prism and open the Exit Portal.
- **Puzzle & Challenges:** Introduces basic prism rotation (`Q`/`E`), Periscope Peek (`Tab`), Lantern toggle (`F`), and single-cone Sentry stealth. No EMP pylons or spore traps yet.
- **Estimated Target Time:** 1–2 minutes.

### Level 2: The Hyphae Network
- **Theme & Atmosphere:** Suspended fungal root-bridges spanning deep indigo chasms, dotted with glowing cyan anchor nodes and crisscrossing walkways.
- **Objectives:**
  1. Route a beam through a **Beam Splitter** to power two separate bridge receptors.
  2. Traverse the north bridge to reposition a relay prism, unlocking the south **Safe Corridor** to the Exit Portal.
- **Puzzle & Challenges:** Introduces multi-prism chaining, Beam Splitters, and **two overlapping Sentries** guarding the central bridge hub. Players must avoid stranding themselves by retracting a bridge they still need.
- **Estimated Target Time:** 2–3 minutes.

### Level 3: The Spore Labyrinth
- **Theme & Atmosphere:** Dense, claustrophobic cavern maze formed by towering fungal walls, amber haze, and floor carpets of dormant spore pods.
- **Objectives:**
  1. Sneak through spore-lined alleys using `Shift` to avoid waking dormant pods.
  2. Direct an optical beam down the central corridor to **purify spore clusters** and energize the Labyrinth Receptor.
  3. Evade patrolling Sentries at narrow T-junctions to reach the Exit Portal.
- **Puzzle & Challenges:** Introduces **Dormant Spore Traps**, optical spore purification, tighter sightlines, and decoy dead-ends where Periscope Peek prevents blind ambushes.
- **Estimated Target Time:** 3–4 minutes.

### Level 4: The EMP Chambers
- **Theme & Atmosphere:** Subterranean brass-and-quartz conduit halls overrun with mycelial vines; crackling electric-blue arcs pulse from central pylons.
- **Objectives:**
  1. Time movements and prism rotations between periodic **EMP Pulses** emitted by two staggered EMP Pylons.
  2. Align three prisms in sequence before EMP locks freeze critical relays, bridging the central vault chasm.
- **Puzzle & Challenges:** Introduces **EMP Pylons & Prism Locking**. Prisms lock for 4.0s on impact. Players learn to use stone cover and rhythm windows while evading Sentries whose sweeps intersect the prism sockets.
- **Estimated Target Time:** 3–5 minutes.

### Level 5: The Mycelium Depths
- **Theme & Atmosphere:** Deep violet-and-obsidian cavern cathedral featuring multi-tiered chasms, ancient monolith reflectors, spore trenches, and an active EMP relay.
- **Objectives:**
  1. Power the West Wing Receptor to illuminate a **Safe Corridor** across a dense spore field.
  2. Use the cleared route to reach an isolated Prism Stalk guarded by a Sentry and an EMP Pylon.
  3. Chain a 4-bounce optical beam across the abyss to unseal the Depths Exit Portal.
- **Puzzle & Challenges:** Combines **every mechanic** in interlocking dependencies: dual-wavelength (Cyan/Amber) beam routing, latched vs. unlatched hyphae bridges, timed EMP prism locks, spore trap sneaking, and converging Sentry patrols.
- **Estimated Target Time:** 4–6 minutes.

### Level 6: The Mycelium Core
- **Theme & Atmosphere:** The radiant heart of the underground biosphere—pulsing magenta-gold core conduits, obsidian pillars, triple EMP nodes, dense spore rings, and elite Sentries.
- **Objectives:**
  1. Align three distinct optical pathways (including two Beam Splitters and angled aperture bounces) to energize all **3 Core Anchor Receptors** simultaneously.
  2. Navigate timed EMP cycles and tight Sentry patrol grids around the central nexus.
  3. Enter the awakened **Mycelium Core Ascension Portal** to restore the Vault.
- **Puzzle & Challenges:** The ultimate synthesis test: 6+ prisms, multi-color/patterned beam verification, staggered EMP lockouts requiring pre-planned rotation order, spore-trap chokepoints, and 4 coordinated Sentries with overlapping patrol timings.
- **Estimated Target Time:** 5–8 minutes.

---

## 7. Difficulty Progression (Level 1 → Level 6)

| Dimension | L1: Entrance | L2: Hyphae | L3: Labyrinth | L4: EMP Chambers | L5: Depths | L6: Core |
|---|---|---|---|---|---|---|
| **Primary Focus** | Controls & 1st Prism | Bridges & Splitters | Stealth & Spore Traps | Timing & EMP Locks | Multi-System Synthesis | Mastery & Convergence |
| **Prism Count / Bounces** | 2–3 / 1–2 bounces | 4 / 2–3 + split | 4–5 / 3 bounces | 5 / 3–4 bounces | 6 / 4 bounces | 7–8 / 5+ + dual split |
| **Receptor Seals Required** | 1 | 2 | 2 | 2 (1 latched, 1 live) | 3 | 3 (simultaneous) |
| **Sentry Count & Speed** | 1 (Slow) | 2 (Slow–Med) | 3 (Medium) | 3 (Med–Fast) | 3–4 (Fast) | 4 (Fast, tight overlap) |
| **Detection Fill Time** | 1.4s | 1.2s | 1.0s | 0.9s | 0.8s | 0.7s |
| **Dormant Spore Traps** | None | None | Moderate (corridors) | Sparse (flanks) | Dense (fields) | High (ring chokepoints) |
| **EMP Pylons / Lock Duration** | None | None | None | 2 pylons / 4.0s lock | 2 pylons / 4.0s lock | 3 staggered / 4.5s lock |
| **Mid-Level Checkpoint** | Start only (short) | 1 checkpoint | 1 checkpoint | 1 checkpoint | 2 checkpoints | 2 checkpoints |

---

## 8. Audio, Visual Effects, Save/Resume & Accessibility

### Visual Direction & VFX
- **Canvas:** Fixed `960 × 576` logical resolution with crisp integer/aspect-preserving CSS scaling.
- **Lighting & Atmosphere:** Layered dark cavern tiles, soft additive glow around beams, prisms, receptors, and hyphae bridges, drifting bioluminescent dust motes, and subtle vignette shading.
- **Telegraphs & Feedback:** Expanding EMP warning rings, spore pod swell pulses, Sentry cone color transitions (Cyan → Amber → Crimson), and beam ripple sparks on alignment.

### Web Audio Synthesizer (Zero External Asset Dependency)
- Procedural Web Audio API soundscape:
  - Deep subterranean drone bed shifting subtly in harmony across levels 1–6.
  - Crystal chime intervals when rotating prisms and locking receptors.
  - Soft mycelial rustle on bridge bloom; crackling discharge for EMP pulses; hissing burst for spore traps; rising tension pulse during Sentry suspicion/alert.

### Save / Resume & Progression
- Persists to `localStorage` under a versioned schema (`mycelium_periscope_save_v1`):
  - Unlocked levels (1–6), completed levels, best clear times, zero-alert stealth badges.
  - Active mid-run checkpoint resume state (level index, activated checkpoints, latched receptors) and user settings (audio volume/mute, accessibility flags).

### Accessibility
- **100% Keyboard Operable:** Full focus management across menus and HUD without mouse input.
- **High-Contrast Mode (`H`):** Boosts wall outlines, hazard borders, chasm edges, and Sentry vision cone boundaries.
- **Colorblind-Friendly Encoding:** Beams and receptors pair color with distinct geometric dash/symbol markers (Cyan = Circle/Solid, Amber = Triangle/Dashed, Magenta = Diamond/Double).
- **Reduced Motion Option:** Disables screen shake, slows drifting spore particles, and replaces flashing telegraphs with steady opacity meters.

---

## 9. Proposed Technical Architecture & Folder Structure

The codebase uses **vanilla JavaScript ES modules** (`<script type="module">`) with zero build-step dependencies, clean separation of simulation, rendering, level data, UI, and persistence.

```text
Mycelium Periscope/
├── index.html                  # Root HTML document mounting the 960x576 canvas & HUD
├── README.md                   # Project overview & Phase 1 planning documentation
├── docs/
│   ├── GDD.md                  # Detailed Game Design Document (this file)
│   └── ROADMAP.md              # Complete 30-phase / 30-commit development roadmap
├── styles/
│   └── main.css                # Dark atmospheric layout, aspect-ratio scaling, HUD & menu styles
└── src/
    ├── main.js                 # ES module entry point, bootstraps engine, audio & save state
    ├── config.js               # Global constants (960x576, 32px tiles, 30x18 grid, timings)
    ├── core/
    │   ├── engine.js           # Fixed-timestep simulation loop & render dispatch
    │   ├── input.js            # Keyboard-only input state, action mapping, repeat handling
    │   ├── stateMachine.js     # Game states: TITLE, LEVEL_SELECT, PLAYING, PAUSED, WIN, FAIL
    │   └── math.js             # Vector helpers, ray-segment intersections, angle snapping
    ├── world/
    │   ├── tilemap.js          # 30x18 chamber grid, tile types (wall, floor, chasm, cover)
    │   └── camera.js           # Periscope peek offset & screen-shake transforms
    ├── entities/
    │   ├── player.js           # Player movement, collision sliding, sneak & lantern state
    │   ├── prism.js            # Optical prism stalks, splitters, rotation & EMP lock state
    │   ├── receptor.js         # Receptor nodes, charge timers, latched/live link triggers
    │   ├── hyphaeBridge.js     # Hidden bridges & safe corridors toggled by receptors
    │   ├── sentry.js           # Sentry patrol paths, vision cones & suspicion/pursuit AI
    │   ├── empPylon.js         # EMP pylon timers, shockwave rings & alcove shielding
    │   ├── sporeTrap.js        # Dormant spore pods, vibration checks & toxic clouds
    │   └── exitPortal.js       # Seal checks, portal bloom animation & level exit trigger
    ├── systems/
    │   ├── optics.js           # Multi-bounce beam raycasting, splitting & receptor hit detection
    │   ├── stealth.js          # Line-of-sight checks, detection gauge & alert escalation
    │   ├── emp.js              # Pulse wave propagation & prism lock lifecycle
    │   ├── progression.js      # Level transitions, checkpoints & victory tracking
    │   ├── saveManager.js      # Versioned localStorage save/resume & settings persistence
    │   └── accessibility.js    # High-contrast, colorblind symbols & reduced-motion state
    ├── render/
    │   ├── renderer.js         # Main canvas render pipeline (layers: world → beams → actors → FX)
    │   ├── environmentRenderer.js # Fungal tiles, chasms, shadows & bioluminescent lighting
    │   ├── playerRenderer.js   # Procedural scout sprite, periscope mast & lantern aura
    │   ├── particles.js        # Ambient drifting spores, beam sparks & cloud motes
    │   └── vfx.js              # EMP shockwave rings, portal blooms & stealth vignette
    ├── audio/
    │   ├── audioEngine.js      # Web Audio context lifecycle, master gain & mute controls
    │   └── sfx.js              # Procedural chimes, footsteps, EMP hums, alerts & ambient beds
    ├── ui/
    │   ├── hud.js              # In-game keyboard prompts, seal status, detection & EMP timers
    │   └── menus.js            # Keyboard-driven Title, Level Select, Pause, Help & End screens
    └── levels/
        ├── index.js            # Ordered registry of the exact 6 levels
        ├── level1.js           # 1. The Fungal Entrance
        ├── level2.js           # 2. The Hyphae Network
        ├── level3.js           # 3. The Spore Labyrinth
        ├── level4.js           # 4. The EMP Chambers
        ├── level5.js           # 5. The Mycelium Depths
        └── level6.js           # 6. The Mycelium Core
```
