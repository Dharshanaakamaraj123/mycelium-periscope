/**
 * Application entry point for Mycelium Periscope.
 * Phase 4: Wires keyboard-only MenuManager, SaveManager settings persistence,
 * aria-live accessibility announcements, and the 960x576 atmospheric menu loop.
 * Gameplay Engine & StateMachine loop begin in Phase 5.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, MAX_FRAME_DELTA } from './config.js';
import { SaveManager } from './systems/saveManager.js';
import { MenuManager } from './ui/menus.js';

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Required #game-canvas element was not found.');
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas rendering context.');
  }

  const a11yStatus = document.getElementById('a11y-status');
  const saveManager = new SaveManager();
  const menuManager = new MenuManager({
    saveManager,
    onAnnounce: (message) => {
      if (a11yStatus) {
        a11yStatus.textContent = message;
      }
    },
  });

  // Maintain keyboard-only focus on the game canvas and bind keyboard controls.
  canvas.focus();
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Tab') {
      event.preventDefault();
    }
    if (document.activeElement !== canvas) {
      canvas.focus();
    }
    menuManager.handleKeyDown(event);
  });

  menuManager._announceCurrentFocus();

  let lastTimestamp = performance.now();
  function renderMenuFrame(timestamp) {
    const rawDt = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DELTA);

    menuManager.update(dt);
    menuManager.render(ctx);

    window.requestAnimationFrame(renderMenuFrame);
  }

  window.requestAnimationFrame(renderMenuFrame);
}

if (typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', bootstrap);
}
