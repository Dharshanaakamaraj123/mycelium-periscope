/**
 * Application entry point for Mycelium Periscope.
 * Phase 8: Integrates Camera (follow, boundary clamp, Periscope Peek, screen shake) and
 * Renderer (EnvironmentRenderer + ParticlePool + Player) into the 60 Hz Engine loop.
 */

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GAME_STATES,
} from './config.js';
import { Engine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { StateMachine } from './core/stateMachine.js';
import { createExitPortal, updateExitPortal } from './entities/exitPortal.js';
import {
  HYPHAE_KINDS,
  createHyphaeBridge,
  maintainPlayerBridgeSafety,
  updateHyphaeNetwork,
} from './entities/hyphaeBridge.js';
import { Player } from './entities/player.js';
import {
  PRISM_KINDS,
  createEmitter,
  createPrism,
  handlePrismInteraction,
  updatePrisms,
} from './entities/prism.js';
import { createReceptor, updateReceptors } from './entities/receptor.js';
import { getLevelById } from './levels/index.js';
import { Renderer } from './render/renderer.js';
import { computeOpticalBeams } from './systems/optics.js';
import { SaveManager } from './systems/saveManager.js';
import { MENU_SCREENS, MenuManager } from './ui/menus.js';
import { Camera } from './world/camera.js';
import { Tilemap } from './world/tilemap.js';

// Temporary 30x18 layout used only while level layouts remain Phase 3 placeholders.
const PHASE11_SANDBOX_LAYOUT = Object.freeze([
  '##############################',
  '#......................~~~...#',
  '#......................~~~...#',
  '#.....OO............###~~~...#',
  '#.....OO............#..~~~...#',
  '#...................#..~~~...#',
  '#...........####.......~~~...#',
  '#...........#..#...#...~~~...#',
  '#.................#....~~~...#',
  '#......................~~~...#',
  '#......................~~~...#',
  '#.......O..............~~~...#',
  '#.......O......OO......~~~...#',
  '#..............OO......~~~...#',
  '#......................~~~...#',
  '#......................~~~...#',
  '#......................~~~...#',
  '##############################',
]);

const ZERO_MOVE_VECTOR = Object.freeze({ x: 0, y: 0 });

const PHASE10_SANDBOX_EMITTERS = Object.freeze([
  { id: 'em1', col: 4, row: 14, dir: 0 },
]);

const PHASE10_SANDBOX_PRISMS = Object.freeze([
  { id: 'p1', col: 9, row: 14, kind: PRISM_KINDS.STALK, dir: 0 },
  { id: 'p2', col: 9, row: 9, kind: PRISM_KINDS.SPLITTER, dir: 0, splitOffset: 2 },
]);

const PHASE10_SANDBOX_RECEPTORS = Object.freeze([
  { id: 'r1', col: 4, row: 9, latched: false },
  { id: 'r2', col: 21, row: 9, latched: false },
]);

const PHASE11_SANDBOX_BRIDGES = Object.freeze([
  {
    id: 'c1',
    kind: HYPHAE_KINDS.CORRIDOR,
    tiles: [
      { col: 10, row: 9 },
      { col: 11, row: 9 },
      { col: 12, row: 9 },
      { col: 13, row: 9 },
    ],
    requiredReceptors: ['r1'],
    gateMode: 'all',
  },
  {
    id: 'b1',
    kind: HYPHAE_KINDS.BRIDGE,
    tiles: [
      { col: 23, row: 9 },
      { col: 24, row: 9 },
      { col: 25, row: 9 },
    ],
    requiredReceptors: ['r2'],
    gateMode: 'all',
  },
]);

function hydrateChamberWorld(level) {
  const usingSandboxLayout = !Array.isArray(level?.layout) || level.layout.length === 0;
  const rawEmitters =
    Array.isArray(level?.emitters) && level.emitters.length > 0
      ? level.emitters
      : usingSandboxLayout
        ? PHASE10_SANDBOX_EMITTERS
        : [];
  const rawPrisms =
    Array.isArray(level?.prisms) && level.prisms.length > 0
      ? level.prisms
      : usingSandboxLayout
        ? PHASE10_SANDBOX_PRISMS
        : [];
  const rawReceptors =
    Array.isArray(level?.receptors) && level.receptors.length > 0
      ? level.receptors
      : usingSandboxLayout
        ? PHASE10_SANDBOX_RECEPTORS
        : [];
  const rawBridges =
    Array.isArray(level?.bridges) && level.bridges.length > 0
      ? level.bridges
      : usingSandboxLayout
        ? PHASE11_SANDBOX_BRIDGES
        : [];
  const rawPortal = level?.exitPortal ?? { col: 27, row: 9, requiredReceptors: ['r2'] };
  const portalWithFallback =
    usingSandboxLayout && (!rawPortal.requiredReceptors || rawPortal.requiredReceptors.length === 0)
      ? { ...rawPortal, requiredReceptors: ['r2'] }
      : rawPortal;

  return {
    emitters: rawEmitters.map((em) => createEmitter(em)),
    prisms: rawPrisms.map((p) => createPrism(p)),
    receptors: rawReceptors.map((r) => createReceptor(r)),
    bridges: rawBridges.map((b) => createHyphaeBridge(b)),
    exitPortal: createExitPortal(portalWithFallback),
  };
}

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

function renderPlayingHud(ctx, worldState) {
  const { level, tilemap, player, camera, receptors = [] } = worldState;
  const tilePos = tilemap ? tilemap.worldToTile(player.x, player.y) : { col: 0, row: 0 };
  const modeLabel = camera?.isPeeking ? 'PEEKING' : player.animationState.toUpperCase();
  let activeReceptors = 0;
  for (let i = 0; i < receptors.length; i += 1) {
    if (receptors[i].active) {
      activeReceptors += 1;
    }
  }

  ctx.save();
  ctx.fillStyle = 'rgba(5, 8, 14, 0.86)';
  ctx.fillRect(0, CANVAS_HEIGHT - 30, CANVAS_WIDTH, 30);
  ctx.strokeStyle = 'rgba(59, 232, 208, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, CANVAS_HEIGHT - 30);
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 30);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#3be8d0';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `0${level?.id ?? 1} · ${level?.name ?? 'The Fungal Entrance'}   |   ${modeLabel}   |   Lantern: ${player.lanternBright ? 'BRIGHT' : 'DIM'}   |   Receptors: ${activeReceptors}/${receptors.length}   |   Tile (${tilePos.col}, ${tilePos.row})`,
    16,
    CANVAS_HEIGHT - 11
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8aa3b8';
  ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    '[WASD/Arrows] Move · [Shift] Sneak · [Q/E] Rotate · [Tab/C] Peek · [F] Lantern · [Esc/P] Pause',
    CANVAS_WIDTH - 16,
    CANVAS_HEIGHT - 11
  );
  ctx.restore();
}

function registerApplicationStates(
  stateMachine,
  { menuManager, input, player, camera, renderer, worldState }
) {
  // Zero-allocation input proxy while player holds Tab/C to peek behind cover.
  const peekAnchorInput = {
    isDown: (action) => action === 'SNEAK' && input.isDown('SNEAK'),
    wasPressed: (action) => action === 'LANTERN' && input.wasPressed('LANTERN'),
    getMoveVector: () => ZERO_MOVE_VECTOR,
  };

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
      player.isPeeking = false;
      camera.isPeeking = false;

      if (prevState !== GAME_STATES.PAUSED) {
        const requestedId = payload?.levelId ?? 1;
        const level = getLevelById(requestedId) ?? getLevelById(1);
        const layout =
          Array.isArray(level?.layout) && level.layout.length > 0
            ? level.layout
            : PHASE11_SANDBOX_LAYOUT;
        const tilemap = new Tilemap(layout);
        const { emitters, prisms, receptors, bridges, exitPortal } = hydrateChamberWorld(level);

        worldState.level = level;
        worldState.tilemap = tilemap;
        worldState.emitters = emitters;
        worldState.prisms = prisms;
        worldState.receptors = receptors;
        worldState.bridges = bridges;
        worldState.exitPortal = exitPortal;
        worldState.beams = computeOpticalBeams(worldState);
        worldState.beamsDirty = false;

        player.spawnFromLevel(level);
        const settled = tilemap.resolveCircleCollisions(player.x, player.y, player.radius, bridges);
        player.x = settled.x;
        player.y = settled.y;

        camera.reset();
        camera.snapTo(player, tilemap.width, tilemap.height);
        renderer.onLevelLoaded(level, tilemap);
      }
    },
    exit: () => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
    },
    update: (dt) => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PAUSED);
        return;
      }

      const tilemap = worldState.tilemap;
      const prisms = worldState.prisms;
      const bridges = worldState.bridges;
      const peeking = input.isDown('PEEK');
      player.isPeeking = peeking;

      // Hold position safely behind cover while Periscope Peek is active.
      player.update(dt, peeking ? peekAnchorInput : input, {
        tilemap,
        prisms,
        activeBridges: bridges,
      });
      const interaction = handlePrismInteraction(player, prisms, peeking ? null : input, tilemap);
      updatePrisms(prisms, dt);

      if (interaction?.rotated || worldState.beamsDirty) {
        worldState.beams = computeOpticalBeams(worldState);
        worldState.beamsDirty = false;
      }
      updateReceptors(worldState.receptors, worldState.beams, dt);
      updateHyphaeNetwork(bridges, worldState.receptors, player, dt, tilemap.tileSize);
      maintainPlayerBridgeSafety(player, tilemap, bridges);
      updateExitPortal(worldState.exitPortal, worldState.receptors, dt);

      camera.update(dt, {
        target: player,
        worldWidth: tilemap ? tilemap.width : CANVAS_WIDTH,
        worldHeight: tilemap ? tilemap.height : CANVAS_HEIGHT,
        input,
        screenShakeEnabled: menuManager.settings.screenShake,
      });

      renderer.update(dt, null, bridges);
    },
    render: (ctx) => renderer.render(worldState, { ctx, hudRenderer: renderPlayingHud }),
  });

  stateMachine.register(GAME_STATES.PAUSED, {
    enter: () => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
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
      renderer.render(worldState, { ctx, hudRenderer: renderPlayingHud });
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
  const camera = new Camera({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const renderer = new Renderer(canvas);

  const initialLevel = getLevelById(1);
  const initialTilemap = new Tilemap(
    Array.isArray(initialLevel?.layout) && initialLevel.layout.length > 0
      ? initialLevel.layout
      : PHASE11_SANDBOX_LAYOUT
  );
  const initialWorld = hydrateChamberWorld(initialLevel);

  const worldState = {
    level: initialLevel,
    tilemap: initialTilemap,
    emitters: initialWorld.emitters,
    prisms: initialWorld.prisms,
    receptors: initialWorld.receptors,
    bridges: initialWorld.bridges,
    exitPortal: initialWorld.exitPortal,
    beams: [],
    beamsDirty: true,
    player,
    camera,
  };
  worldState.beams = computeOpticalBeams(worldState);
  worldState.beamsDirty = false;
  renderer.onLevelLoaded(initialLevel, initialTilemap);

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
    camera,
    renderer,
    worldState,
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
    tilemap: worldState.tilemap,
    prisms: worldState.prisms,
    emitters: worldState.emitters,
    receptors: worldState.receptors,
    bridges: worldState.bridges,
    exitPortal: worldState.exitPortal,
    beams: worldState.beams,
    camera,
    renderer,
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
