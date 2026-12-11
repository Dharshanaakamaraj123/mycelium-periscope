# Mycelium Periscope

A keyboard-only, top-down stealth and optical-puzzle adventure set in bioluminescent fungal chambers. The game is built with HTML5 Canvas, CSS, and vanilla JavaScript ES modules.

**Current status:** Phases 1–29 are implemented in the working tree; Phase 30 (final integration and release preparation) remains. The latest committed milestone is Phase 28. Phase 29 QA did not include a complete six-level campaign playthrough.

## Features

- Six playable chambers with sequential level unlocking and checkpoint-based Continue.
- Prism-driven optical puzzles, wavelength receptors, hidden bridges, and exit portals.
- Patrol sentries, stealth detection, EMP pulses, and timed spore hazards.
- Procedural Web Audio ambience and sound effects, started in response to keyboard input.
- Canvas lighting, particle effects, HUD, high-contrast/colorblind options, and reduced motion.
- Save data and settings stored in browser `localStorage`, with an in-memory fallback when storage is unavailable.
- 960 × 576 logical canvas; gameplay and menus are keyboard-operable without a mouse.

## Levels

1. The Fungal Entrance
2. The Hyphae Network
3. The Spore Labyrinth
4. The EMP Chambers
5. The Mycelium Depths
6. The Mycelium Core

## Controls

| Action | Keys |
|---|---|
| Move / navigate menus | WASD or Arrow keys |
| Sneak | Hold Shift |
| Rotate nearby prism counterclockwise / clockwise | Q or Backspace / E or Space (90° per press) |
| Peek | Hold Tab or C |
| Toggle lantern | F |
| Activate player EMP | X |
| Select / confirm menu item | Enter or Space |
| Pause / resume | Escape or P |
| Restart current level | R |
| Toggle mute | M |
| Toggle high contrast | H |

Controls are contextual in menus; for example, Space confirms a menu choice and rotates a prism during gameplay. Audio and accessibility options can also be changed from Settings. Colorblind symbols and reduced motion are menu settings.

## Requirements

- A modern browser with Canvas 2D and JavaScript ES-module support (for example, current Firefox or Chromium-based browsers).
- Python 3 for the local web server and browser test page. Node.js/npm and third-party runtime packages are not required.

Opening `index.html` directly with a `file://` URL is not supported because the game uses ES modules. Serve the repository over HTTP instead.

## Run locally

From the repository root, start Python's static server:

```powershell
python -m http.server 8000
```

If `python` is not the Python 3 launcher on your system, use `py -3 -m http.server 8000`. Then open:

```text
http://localhost:8000/
```

Stop the server with Ctrl+C. The save belongs to the browser origin (including its port); changing ports creates a separate browser storage origin.

## Run automated browser tests

Start the same server from the repository root, then open:

```text
http://localhost:8000/tests/
```

The page runs the project's dependency-free browser test runner and displays its results. The Phase 29 verification run completed **76 checks: 76 passed, 0 failed, 0 skipped**. It imports the source modules and exercises descriptors and representative mechanics; it is not a full campaign playthrough or a level-solvability proof. See [tests/README.md](tests/README.md) for coverage details and troubleshooting.

## Project documentation

- [Game Design Document](docs/GDD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [30-phase roadmap](docs/ROADMAP.md)
- [Browser test instructions](tests/README.md)

## Verification notes and limitations

The Phase 29 browser smoke check loaded and rendered each of the six levels, verified keyboard movement and pause in the running game, and found no browser console/page errors. It did **not** complete the campaign. Automated tests cover selected gameplay and persistence behavior but do not prove every puzzle is solvable, measure sustained frame rate, or validate audible output across browser/device combinations. Web Audio may be unavailable or restricted by browser policy; gameplay remains usable without it. If browser storage is blocked, the in-memory save fallback lasts only for the current page session.
