/**
 * Application entry point for Mycelium Periscope.
 * Phase 6: Integrates Player movement & procedural animation with the fixed-timestep Engine,
 * StateMachine, InputManager, SaveManager, and Phase 4 MenuManager on the 960x576 canvas.
 */

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GAME_STATES,
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  TILE_TYPES,
} from './config.js';
import { Engine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { StateMachine } from './core/stateMachine.js';
import { Player } from './entities/player.js';
import { getLevelById } from './levels/index.js';
import { renderPlayer } from './render/playerRenderer.js';
import { SaveManager } from './systems/saveManager.js';
import { MENU_SCREENS, MenuManager } from './ui/menus.js';
import { Tilemap } from './world/tilemap.js';

// Temporary 30x18 Phase 7 collision sandbox used only while level layouts are Phase 3 placeholders.
const PHASE7_TEST_LAYOUT = Object.freeze([
  '##############################',
  '#............................#',
  '#............................#',
  '#.....OO............###......#',
  '#.....OO............#........#',
  '#...................#........#',
  '#...........####.............#',
  '#...........#..#...#.........#',
  '#.................#....~~~...#',
  '#......................~~~...#',
  '#......................~~~...#',
  '#.......O....................#',
  '#.......O......OO............#',
  '#..............OO............#',
  '#............................#',
  '#............................#',
  '#............................#',
  '##############################',
]);

function renderPlaceholderOverlay(ctx, title, subtitle, hint) {
  ctx.save();
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#3be8d0';
  ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 24);

  ctx.fillStyle = '#9bb6c9';
  ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 10);

  ctx.fillStyle = '#7f95aa';
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(hint, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 46);
  ctx.restore();
}

function renderFatalError(ctx, message) {
  if (!ctx) {
    return;
  }
  renderPlaceholderOverlay(
    ctx,
    'ENGINE ERROR',
    message || 'An unexpected initialization or runtime error occurred.',
    'Check browser console for details.'
  );
}

function renderPlayingFloorBackdrop(ctx, level, tilemap, player) {
  ctx.save();
  ctx.fillStyle = level?.palette?.floorTint ?? '#0b111b';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle 32x32 reference grid (full atmospheric environment renderer arrives in Phase 8)
  ctx.strokeStyle = 'rgba(59, 232, 208, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 1; col < GRID_COLS; col += 1) {
    const x = col * TILE_SIZE;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_HEIGHT);
  }
  for (let row = 1; row < GRID_ROWS; row += 1) {
    const y = row * TILE_SIZE;
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_WIDTH, y);
  }
  ctx.stroke();

  // Render solid walls, pillars, and chasms from Tilemap for Phase 7 collision feedback
  if (tilemap) {
    const wallTint = level?.palette?.wallTint ?? '#1b2636';
    for (let row = 0; row < tilemap.rows; row += 1) {
      for (let col = 0; col < tilemap.cols; col += 1) {
        const tile = tilemap.getTile(col, row);
        const x = col * TILE_SIZE;
        const y = row * TILE_SIZE;
        if (tile === TILE_TYPES.WALL) {
          ctx.fillStyle = wallTint;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(59, 232, 208, 0.18)';
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (tile === TILE_TYPES.PILLAR) {
          ctx.fillStyle = '#243548';
          ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.strokeStyle = 'rgba(245, 182, 66, 0.35)';
          ctx.strokeRect(x + 3.5, y + 3.5, TILE_SIZE - 7, TILE_SIZE - 7);
        } else if (tile === TILE_TYPES.CHASM) {
          ctx.fillStyle = '#04060b';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(68, 214, 255, 0.16)';
          ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        }
      }
    }
  }

  // Spawn beacon marker from level data
  const spawn = level?.spawn ?? { col: 2, row: 9 };
  const spawnX = (spawn.col + 0.5) * TILE_SIZE;
  const spawnY = (spawn.row + 0.5) * TILE_SIZE;
  ctx.strokeStyle = 'rgba(59, 232, 208, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(spawnX, spawnY, 14, 0, Math.PI * 2);
  ctx.stroke();

  renderPlayer(ctx, player);

  // Minimal Phase 7 status strip
  ctx.fillStyle = 'rgba(5, 8, 14, 0.85)';
  ctx.fillRect(0, CANVAS_HEIGHT - 30, CANVAS_WIDTH, 30);
  ctx.strokeStyle = 'rgba(59, 232, 208, 0.22)';
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_HEIGHT - 30);
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 30);
  ctx.stroke();

  const tilePos = tilemap ? tilemap.worldToTile(player.x, player.y) : { col: 0, row: 0 };
  ctx.textAlign = 'left';
  ctx.fillStyle = '#3be8d0';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `0${level?.id ?? 1} · ${level?.name ?? 'The Fungal Entrance'}   |   ${player.animationState.toUpperCase()}   |   Tile (${tilePos.col}, ${tilePos.row})`,
    16,
    CANVAS_HEIGHT - 11
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8aa3b8';
  ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('[WASD/Arrows] Move  ·  [Shift] Sneak  ·  [F] Lantern  ·  [Esc/P] Pause', CANVAS_WIDTH - 16, CANVAS_HEIGHT - 11);
  ctx.restore();
}

function registerApplicationStates(stateMachine, { menuManager, input, player, activeLevelRef, activeTilemapRef }) {
  const menuStateHandler = {
    enter: () => {
      input.clear();
    },
    exit: () => {
      input.clear();
    },
    handleKeyDown: (event) => menuManager.handleKeyDown(event),
    update: (dt) => menuManager.update(dt),
    render: (ctx) => menuManager.render(ctx),
  };

  stateMachine.register(GAME_STATES.TITLE, menuStateHandler);
  stateMachine.register(GAME_STATES.LEVEL_SELECT, menuStateHandler);

  stateMachine.register(GAME_STATES.PLAYING, {
    enter: (prevState, payload) => {
      input.clear();
      player.stopMotion();
      if (prevState !== GAME_STATES.PAUSED) {
        const requestedId = payload?.levelId ?? 1;
        const level = getLevelById(requestedId) ?? getLevelById(1);
        activeLevelRef.current = level;
        const layout = Array.isArray(level?.layout) && level.layout.length > 0
          ? level.layout
          : PHASE7_TEST_LAYOUT;
        activeTilemapRef.current = new Tilemap(layout);
        player.spawnFromLevel(level);
        const settled = activeTilemapRef.current.resolveCircleCollisions(
          player.x,
          player.y,
          player.radius
        );
        player.x = settled.x;
        player.y = settled.y;
      }
    },
    exit: () => {
      input.clear();
      player.stopMotion();
    },
    update: (dt) => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PAUSED);
        return;
      }
      player.update(dt, input, { tilemap: activeTilemapRef.current });
    },
    render: (ctx) =>
      renderPlayingFloorBackdrop(ctx, activeLevelRef.current, activeTilemapRef.current, player),
  });

  stateMachine.register(GAME_STATES.PAUSED, {
    enter: () => {
      input.clear();
      player.stopMotion();
    },
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PLAYING);
      } else if (input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) => {
      renderPlayingFloorBackdrop(ctx, activeLevelRef.current, activeTilemapRef.current, player);
      ctx.save();
      ctx.fillStyle = 'rgba(4, 6, 11, 0.72)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3be8d0';
      ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PAUSED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 18);
      ctx.fillStyle = '#9bb6c9';
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('[Esc / P] Resume   •   [Enter / Space] Return to Title', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 18);
      ctx.restore();
    },
  });

  const makeEndPlaceholder = (title, subtitle) => ({
    enter: () => input.clear(),
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('CONFIRM') || input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(ctx, title, subtitle, '[Enter / Space / Esc] Return to Title'),
  });

  stateMachine.register(
    GAME_STATES.CHAMBER_CLEAR,
    makeEndPlaceholder('CHAMBER CLEAR', 'Chamber progression unlocks in Phase 22.')
  );
  stateMachine.register(
    GAME_STATES.FAIL,
    makeEndPlaceholder('SCOUT COMPROMISED', 'Stealth capture & trap failure handling unlock in Phases 14–16.')
  );
  stateMachine.register(
    GAME_STATES.WIN,
    makeEndPlaceholder('MYCELIUM CORE RESTORED', 'Campaign finale unlocks after Level 6 completion.')
  );
}

export function createApplication({ canvas, a11yStatus = null } = {}) {
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Required #game-canvas element was not found.');
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas rendering context.');
  }

  const saveManager = new SaveManager();
  const input = new InputManager();
  const player = new Player();
  const initialLevel = getLevelById(1);
  const activeLevelRef = { current: initialLevel };
  const activeTilemapRef = {
    current: new Tilemap(
      Array.isArray(initialLevel?.layout) && initialLevel.layout.length > 0
        ? initialLevel.layout
        : PHASE7_TEST_LAYOUT
    ),
  };

  const stateMachine = new StateMachine(GAME_STATES.TITLE, {
    onTransition: (nextState) => {
      input.clear();
      if (nextState === GAME_STATES.TITLE && menuManager.currentScreen !== MENU_SCREENS.TITLE) {
        menuManager.syncScreen(MENU_SCREENS.TITLE);
      } else if (
        nextState === GAME_STATES.LEVEL_SELECT &&
        menuManager.currentScreen !== MENU_SCREENS.LEVEL_SELECT
      ) {
        menuManager.syncScreen(MENU_SCREENS.LEVEL_SELECT);
      }
    },
  });

  const menuManager = new MenuManager({
    saveManager,
    onAnnounce: (message) => {
      if (a11yStatus) {
        a11yStatus.textContent = message;
      }
    },
    onScreenChange: (nextScreen) => {
      if (
        nextScreen === MENU_SCREENS.LEVEL_SELECT &&
        stateMachine.currentState !== GAME_STATES.LEVEL_SELECT
      ) {
        stateMachine.transition(GAME_STATES.LEVEL_SELECT);
      } else if (
        nextScreen === MENU_SCREENS.TITLE &&
        stateMachine.currentState !== GAME_STATES.TITLE
      ) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    onEnterChamber: (levelId) => {
      stateMachine.transition(GAME_STATES.PLAYING, { levelId });
    },
  });

  registerApplicationStates(stateMachine, {
    menuManager,
    input,
    player,
    activeLevelRef,
    activeTilemapRef,
  });

  input.setRawKeyListener((event) => {
    stateMachine.handleKeyDown(event);
  });

  const engine = new Engine({
    canvas,
    ctx,
    stateMachine,
    input,
    onError: (error) => {
      renderFatalError(ctx, error?.message);
    },
  });

  return {
    engine,
    stateMachine,
    input,
    menuManager,
    saveManager,
    player,
    tilemap: activeTilemapRef.current,
    ctx,
  };
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const a11yStatus = document.getElementById('a11y-status');
  const fallbackCtx = canvas instanceof HTMLCanvasElement ? canvas.getContext('2d') : null;

  try {
    const { engine, menuManager } = createApplication({ canvas, a11yStatus });
    canvas.focus();
    menuManager.announceCurrentFocus();
    engine.start();

    window.addEventListener(
      'beforeunload',
      () => {
        engine.destroy();
      },
      { once: true }
    );
  } catch (error) {
    console.error('Failed to initialize Mycelium Periscope:', error);
    renderFatalError(fallbackCtx, error?.message);
  }
}

if (typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', bootstrap, { once: true });
}
