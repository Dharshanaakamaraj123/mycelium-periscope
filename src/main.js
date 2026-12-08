/**
 * Application entry point for Mycelium Periscope.
 * Phase 3: Verifies canvas mount, ES module graph, and keyboard focus setup.
 * Later phases wire Engine, StateMachine, Input, Audio, SaveManager, and Renderer here.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, GAME_CONFIG } from './config.js';
import { LEVELS } from './levels/index.js';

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

  // Keep keyboard focus on the canvas for keyboard-only play.
  canvas.focus();

  // Minimal Phase 3 placeholder backdrop (no gameplay/UI systems implemented yet).
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.fillStyle = '#3be8d0';
  ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(GAME_CONFIG.title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 14);

  ctx.fillStyle = '#7f95aa';
  ctx.font = '14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `Phase 3 Setup Ready • ${CANVAS_WIDTH}×${CANVAS_HEIGHT} • ${LEVELS.length} Levels Registered`,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2 + 16
  );
}

if (typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', bootstrap);
}
