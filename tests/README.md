# Browser Test Suite

The project has no build step or runtime dependencies. Run the tests from a local
HTTP server so the browser can load the game's native ES modules:

1. From the repository root, run `python -m http.server 8766`.
2. Open `http://127.0.0.1:8766/tests/` in a modern browser.
3. The page runs the suite automatically and reports exact passed and failed counts.

The suite covers all source-module imports, the six level descriptors, movement
and collision, optical puzzles, sentry and stealth behavior, EMP and spore traps,
progression and save fallback, keyboard menu navigation, audio fallback, and
reduced-motion behavior. It uses isolated in-memory storage and does not change
the browser's game save.
