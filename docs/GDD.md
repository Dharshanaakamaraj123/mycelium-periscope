# Mycelium Periscope — Game Design Document (GDD)

**Version:** 1.1 (Phase 29 — Final QA & Documentation)

**Genre:** 2D Top-Down Stealth & Optical Puzzle Adventure  
**Platform:** Web Browser (HTML5 Canvas, CSS3, Vanilla JavaScript ES Modules)  
**Target Resolution:** `960 × 576` pixels (16:9, `30 × 18` grid at `32 × 32` px per tile)  
**Input:** 100% Keyboard-Only (no mouse required)

This document combines design intent with implemented behavior. For current controls, save fields, and level entity counts, the source modules and [README.md](../README.md) are authoritative. Level objectives and estimated play times are design targets, not proof of puzzle solvability or measured results; Phase 29 did not include a complete campaign playthrough.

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
   Rotate Prism Stalks (90° per key press) between EMP lock cycles to bend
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
- **Sneak Mode (Hold `Shift`):** Slows movement, silences footsteps, lowers Sentry detection gain, and can avoid waking traps from their outer vibration ring.
- **Biolume Lantern Toggle (`F`):**
  - **Dimmed (Stealth State):** Minimal personal light radius; reduces Sentry sight range against the player.
  - **Bright (Survey State):** Expands personal light radius, faintly revealing outlines of unpowered **Hidden Hyphae Bridges** and dormant spore triggers at the cost of making the player visible from farther away.
- **Periscope Peek (`Tab` or `C` + Movement Keys):** Extends the player's brass periscope upward to pan the camera slightly ahead (up to 4 tiles in any direction) while the player remains hidden behind cover. Released automatically when movement resumes normally.
- **Player EMP (`X`):** Activates the player pulse when its cooldown is ready.

### 4.2 Optical Beams, Rotating Prisms & Splitters
- **Beam Emitters:** Stationary fungal lightwells emitting continuous colored optical beams along cardinal or 45° diagonal vectors.
- **Optical Prism Stalks:**
  - Placed at fixed grid sockets; rotated by the player when standing nearby (`E`/`Space` clockwise, `Q`/`Backspace` counter-clockwise).
  - Supports **8 discrete orientations** (`0°`, `45°`, `90°`, `135°`, `180°`, `225°`, `270°`, `315°`); each key press advances two orientation indices, or 90°.
  - Refracts/redirects any incoming beam along its facing output vector.
- **Beam Splitters:** Specialized twin-facet prisms that split an incoming beam into outgoing beams. A splitter appears in Level 1; Level 2 expands the routing challenge.
- **Color Filters / Dual-Beam Receptors (Introduced Level 5–6):** Certain prisms or emitters carry distinct wavelengths (Cyan, Amber, Magenta), differentiated by both color and geometric beam patterns (solid, dashed, double-line) for colorblind clarity.

### 4.3 Receptor Nodes, Hidden Hyphae Bridges & Safe Corridors
- **Receptor Nodes:** Crystalline fungal buds that charge when struck by an aligned optical beam.
  - Powering a Receptor Node toggles its linked **Hyphae Bridges**, **Safe Corridors**, or **Exit Portal Seal**.
  - Maintaining the beam keeps the linked structure active; **Latched Receptors** stay energized permanently once their configured charge time elapses (the default is 0.85 seconds).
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
  2. **Suspicious (Bright Amber):** Triggered when the player enters the detection cone or creates a detectable stimulus. The detection value rises according to distance and player state; the Sentry pauses and turns toward the stimulus.
  3. **Alerted / Pursuit (Crimson):** Detection reaching the configured alert threshold triggers pursuit toward the player's last seen position. Capture enters the failure/retry flow; breaking line of sight lets alert decay and the Sentry recover.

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
| Rotate Prism Clockwise | `E` | `Space` | Rotates a nearby unlocked prism +90° |
| Rotate Prism Counter-Clockwise | `Q` | `Backspace` | Rotates a nearby unlocked prism -90° |
| Periscope Peek / Scout | `Tab` (Hold) | `C` (Hold) | Hold + direction keys to pan periscope view ahead |
| Biolume Lantern Toggle | `F` | — | Toggles between Dim (stealth) and Bright (reveal hints) |
| Activate Player EMP | `X` | — | Emits the player EMP pulse when available |
| Confirm / Select | `Enter` | `Space` | Activates menu buttons / confirms prompts |
| Pause / Back | `Escape` | `P` | Opens pause menu / closes overlays |
| Restart Chamber | `R` | — | Restarts the current level |
| Mute / Unmute Audio | `M` | — | Global audio toggle anywhere |
| High-Contrast Overlay | `H` | — | Toggles high-contrast visuals |

---

## 6. Six-Level Design Specification

Exactly **6 levels** constitute the complete game, each featuring a distinct visual palette, environmental theme, puzzle architecture, and escalating threat mix.

### Level 1: The Fungal Entrance
- **Theme & Atmosphere:** Shallow limestone threshold bathed in soft teal bioluminescence, gentle spore drift, wide stone walkways, and several bridge/corridor structures.
- **Objectives:**
  1. Orient the initial Emitter Prism to power the Entrance Receptor.
  2. Cross the awakened **Hidden Hyphae Bridge** over the chasm.
  3. Sneak past a single patrolling Sentry to align the Portal Prism and open the Exit Portal.
- **Puzzle & Challenges:** Introduces basic prism rotation (`Q`/`E`), a Beam Splitter, Periscope Peek (`Tab`), Lantern toggle (`F`), and single-Sentry stealth. No EMP pylons or spore traps.
- **Estimated Target Time:** 1–2 minutes.

### Level 2: The Hyphae Network
- **Theme & Atmosphere:** Suspended fungal root-bridges spanning deep indigo chasms, dotted with glowing cyan anchor nodes and crisscrossing walkways.
- **Objectives:**
  1. Route a beam through a **Beam Splitter** to power two separate bridge receptors.
  2. Traverse the north bridge to reposition a relay prism, unlocking the south **Safe Corridor** to the Exit Portal.
- **Puzzle & Challenges:** Expands multi-prism and Beam Splitter routing; the descriptor contains three Sentries and two spore traps. Players must avoid stranding themselves by retracting a bridge they still need.
- **Estimated Target Time:** 2–3 minutes.

### Level 3: The Spore Labyrinth
- **Theme & Atmosphere:** Dense, claustrophobic cavern maze formed by towering fungal walls, amber haze, and floor carpets of dormant spore pods.
- **Objectives:**
  1. Sneak through spore-lined alleys using `Shift` to avoid waking dormant pods.
  2. Direct an optical beam down the central corridor to **purify spore clusters** and energize the Labyrinth Receptor.
  3. Evade patrolling Sentries at narrow T-junctions to reach the Exit Portal.
- **Puzzle & Challenges:** Expands spore-trap navigation and optical purification, with tighter sightlines and decoy dead-ends where Periscope Peek can help scout ahead.
- **Estimated Target Time:** 3–4 minutes.

### Level 4: The EMP Chambers
- **Theme & Atmosphere:** Subterranean brass-and-quartz conduit halls overrun with mycelial vines; crackling electric-blue arcs pulse from central pylons.
- **Objectives:**
  1. Time movements and prism rotations around periodic **EMP Pulses** from two cycling EMP Pylons and one receptor-triggered pylon.
  2. Align three prisms in sequence before EMP locks freeze critical relays, bridging the central vault chasm.
- **Puzzle & Challenges:** Introduces **EMP Pylons & Prism Locking**. Players learn to use stone cover and rhythm windows while evading Sentries whose sweeps intersect the prism sockets.
- **Estimated Target Time:** 3–5 minutes.

### Level 5: The Mycelium Depths
- **Theme & Atmosphere:** Deep violet-and-obsidian cavern cathedral featuring multi-tiered chasms, ancient monolith reflectors, spore trenches, and an active EMP relay.
- **Objectives:**
  1. Power the West Wing Receptor to illuminate a **Safe Corridor** across a dense spore field.
  2. Use the cleared route to reach an isolated Prism Stalk guarded by Sentries and EMP pylons.
  3. Route a multi-bounce optical beam across the chamber to unseal the Depths Exit Portal.
- **Puzzle & Challenges:** Combines dual-wavelength (Cyan/Amber) beam routing, latched vs. unlatched hyphae bridges, EMP prism locks, spore trap sneaking, and multiple Sentry patrols. The level has four Sentries and three EMP pylons (two cycling, one receptor-triggered).
- **Estimated Target Time:** 4–6 minutes.

### Level 6: The Mycelium Core
- **Theme & Atmosphere:** The radiant heart of the underground biosphere—pulsing magenta-gold core conduits, obsidian pillars, triple EMP nodes, dense spore rings, and elite Sentries.
- **Objectives:**
  1. Align the three prism-based optical routes to energize all **3 Core Anchor Receptors**.
  2. Navigate timed EMP cycles and tight Sentry patrol grids around the central nexus.
  3. Enter the awakened **Mycelium Core Ascension Portal** to restore the Vault.
- **Puzzle & Challenges:** Combines three prisms, multi-color/patterned beams, three EMP pylons, six spore traps, and three Sentries. The level descriptor contains no Beam Splitters.
- **Estimated Target Time:** 5–8 minutes.

---

## 7. Difficulty Progression (Level 1 → Level 6)

| Dimension | L1: Entrance | L2: Hyphae | L3: Labyrinth | L4: EMP Chambers | L5: Depths | L6: Core |
|---|---|---|---|---|---|---|
| **Primary Focus** | Controls & 1st Prism | Bridges & Splitters | Stealth & Spore Traps | Timing & EMP Locks | Multi-System Synthesis | Mastery & Convergence |
| **Prisms / Routing** | 3 / introductory splitter | 5 / two splitters | 6 / maze and dual wavelength | 7 / timed locks | 7 / multi-wavelength chain | 3 / three independent color lanes |
| **Portal Receptors** | 2 | 3 | 3 | 4 | 4 | 3 |
| **Sentries / Patrol Speed** | 1 / 48 | 3 / 52–56 | 3 / 56–58 | 3 / 58–60 | 4 / 56–62 | 3 / 64–68 |
| **Sentry Detection Time** | 1.4s | 1.3–1.35s | 1.25–1.3s | 1.2–1.25s | 1.2–1.25s | 1.1–1.15s |
| **Spore Traps** | None | 2 | 4 | 2 | 4 | 6 |
| **EMP Pylons / Prism Lock** | None | None | None | 2 cycling + 1 receptor-triggered | 2 cycling + 1 receptor-triggered | 3 pylons |
| **Checkpoints** | 1 early | 1 | 1 | 1 | 2 | 2 |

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
  - `highestUnlockedLevel`, per-level completion and best-time records, and `resumeRun` with level ID, checkpoint ID, latched receptor IDs, and elapsed time.
  - Settings include master/SFX volume, mute, screen shake, high contrast, colorblind symbols, and reduced motion.
  - Corrupt or unavailable browser storage is sanitized or handled with an in-memory fallback; memory-only progress does not survive a page reload.

### Accessibility
- **100% Keyboard Operable:** Menus and gameplay are operable without mouse input; the HUD provides on-screen status and keyboard prompts.
- **High-Contrast Mode (`H`):** Enhances selected wall, hazard, and Sentry-vision outlines.
- **Colorblind-Friendly Encoding:** Beams and receptors pair color with distinct geometric dash/symbol markers (Cyan = Circle/Solid, Amber = Triangle/Dashed, Magenta = Diamond/Double).
- **Reduced Motion Option:** Suppresses screen shake and reduces or stabilizes selected animation and particle motion.

---

## 9. Implemented Architecture and QA Status

The implementation is a browser-native JavaScript ES-module project with no build step or external runtime dependencies. The current module inventory and run instructions are maintained in [ARCHITECTURE.md](ARCHITECTURE.md) and [README.md](../README.md); the project must be served over HTTP for module loading.

The Phase 29 QA run executed the browser suite (**76 passed, 0 failed, 0 skipped**) and a browser smoke check that loaded and rendered each level, exercised keyboard movement and pause, and reported no console/page errors. This verifies integration and startup, not complete level solvability or a full campaign playthrough. Sustained frame rate and audible output across devices were not benchmarked.
