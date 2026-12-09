/**
 * Application entry point for Mycelium Periscope.
 * Phase 12: Hydrates Level 1 (The Fungal Entrance) directly from level data, removing
 * temporary sandbox fixtures and adding level intro and Exit Portal completion feedback.
 */

import { AudioEngine } from './audio/audioEngine.js';
import { SfxController } from './audio/sfx.js';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GAME_STATES,
} from './config.js';
import { Engine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { StateMachine } from './core/stateMachine.js';
import {
  createEmpPylon,
} from './entities/empPylon.js';
import {
  createExitPortal,
  isPlayerAtExitPortal,
  updateExitPortal,
} from './entities/exitPortal.js';
import {
  createHyphaeBridge,
  maintainPlayerBridgeSafety,
  updateHyphaeNetwork,
} from './entities/hyphaeBridge.js';
import { Player } from './entities/player.js';
import {
  createEmitter,
  createPrism,
  handlePrismInteraction,
  updatePrisms,
} from './entities/prism.js';
import { createReceptor, updateReceptors } from './entities/receptor.js';
import { createSentry, updateSentries } from './entities/sentry.js';
import { createSporeTrap, updateSporeTraps } from './entities/sporeTrap.js';
import { getLevelById } from './levels/index.js';
import { Renderer } from './render/renderer.js';
import { createEmpState, updateEmpSystem } from './systems/emp.js';
import { computeOpticalBeams } from './systems/optics.js';
import { SaveManager } from './systems/saveManager.js';
import { createStealthState, updateStealthSystem } from './systems/stealth.js';
import { renderHud } from './ui/hud.js';
import { MENU_SCREENS, MenuManager } from './ui/menus.js';
import { Camera } from './world/camera.js';
import { Tilemap } from './world/tilemap.js';

const ZERO_MOVE_VECTOR = Object.freeze({ x: 0, y: 0 });
const INTRO_BANNER_DURATION = 4.2;

function hydrateChamberWorld(level) {
  const layout = Array.isArray(level?.layout) ? level.layout : [];
  const rawEmitters = Array.isArray(level?.emitters) ? level.emitters : [];
  const rawPrisms = Array.isArray(level?.prisms) ? level.prisms : [];
  const rawReceptors = Array.isArray(level?.receptors) ? level.receptors : [];
  const rawBridges = Array.isArray(level?.bridges) ? level.bridges : [];
  const rawSentries = Array.isArray(level?.sentries) ? level.sentries : [];
  const rawEmpPylons = Array.isArray(level?.empPylons) ? level.empPylons : [];
  const rawSporeTraps = Array.isArray(level?.sporeTraps) ? level.sporeTraps : [];
  const rawPortal = level?.exitPortal ?? { col: 27, row: 9, requiredReceptors: [] };

  return {
    tilemap: new Tilemap(layout),
    emitters: rawEmitters.map((em) => createEmitter(em)),
    prisms: rawPrisms.map((p) => createPrism(p)),
    receptors: rawReceptors.map((r) => createReceptor(r)),
    bridges: rawBridges.map((b) => createHyphaeBridge(b)),
    sentries: rawSentries.map((s) => createSentry(s)),
    empPylons: rawEmpPylons.map((ep) => createEmpPylon(ep)),
    sporeTraps: rawSporeTraps.map((st) => createSporeTrap(st)),
    exitPortal: createExitPortal(rawPortal),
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

function registerApplicationStates(
  stateMachine,
  { menuManager, input, player, camera, renderer, worldState, audioEngine, sfx, announce }
) {
  // Zero-allocation input proxy while player holds Tab/C to peek behind cover.
  const peekAnchorInput = {
    isDown: (action) => action === 'SNEAK' && input.isDown('SNEAK'),
    wasPressed: (action) => action === 'LANTERN' && input.wasPressed('LANTERN'),
    getMoveVector: () => ZERO_MOVE_VECTOR,
  };

  let clearedChamberInfo = { levelId: 1, levelName: 'The Fungal Entrance' };
  let failInfo = {
    levelId: 1,
    levelName: 'The Fungal Entrance',
    reason: 'Spotted and intercepted by a Spore-Watcher Sentry.',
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

      audioEngine.setVolumes({
        master: menuManager.settings.masterVolume,
        sfx: menuManager.settings.sfxVolume,
      });

      if (prevState !== GAME_STATES.PAUSED) {
        const requestedId = payload?.levelId ?? 1;
        const level = getLevelById(requestedId) ?? getLevelById(1);
        const keepCheckpoint =
          prevState === GAME_STATES.FAIL &&
          worldState.activeCheckpoint?.levelId === level.id;
        if (!keepCheckpoint) {
          worldState.activeCheckpoint = null;
        }

        const hydrated = hydrateChamberWorld(level);

        worldState.level = level;
        worldState.tilemap = hydrated.tilemap;
        worldState.emitters = hydrated.emitters;
        worldState.prisms = hydrated.prisms;
        worldState.receptors = hydrated.receptors;
        worldState.bridges = hydrated.bridges;
        worldState.sentries = hydrated.sentries;
        worldState.empPylons = hydrated.empPylons;
        worldState.sporeTraps = hydrated.sporeTraps;
        worldState.exitPortal = hydrated.exitPortal;
        worldState.stealth = createStealthState(level);
        worldState.emp = createEmpState(level);
        worldState.beamsDirty = false;
        worldState.introTimer = INTRO_BANNER_DURATION;

        if (keepCheckpoint) {
          const cp = worldState.activeCheckpoint;
          player.spawn({ col: cp.col, row: cp.row, facing: 0 });
          player.activeCheckpointId = cp.id;
          if (Array.isArray(cp.latchedReceptors)) {
            for (let i = 0; i < cp.latchedReceptors.length; i += 1) {
              const recId = cp.latchedReceptors[i];
              for (let j = 0; j < hydrated.receptors.length; j += 1) {
                const rec = hydrated.receptors[j];
                if (rec.id === recId && rec.latched) {
                  rec.latchedLocked = true;
                  rec.charge = 1;
                  rec.active = true;
                }
              }
            }
          }
          updateHyphaeNetwork(hydrated.bridges, hydrated.receptors, player, 1.0, hydrated.tilemap.tileSize);
          updateExitPortal(hydrated.exitPortal, hydrated.receptors, 1.0);
        } else {
          player.spawnFromLevel(level);
        }

        worldState.beams = computeOpticalBeams(worldState);
        const settled = hydrated.tilemap.resolveCircleCollisions(
          player.x,
          player.y,
          player.radius,
          hydrated.bridges
        );
        player.x = settled.x;
        player.y = settled.y;

        updateSentries(hydrated.sentries, 0.001, {
          tilemap: hydrated.tilemap,
          target: player,
        });

        camera.reset();
        camera.snapTo(player, hydrated.tilemap.width, hydrated.tilemap.height);
        renderer.onLevelLoaded(level, hydrated.tilemap);
      }
    },
    exit: () => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
    },
    update: (dt) => {
      if (input.wasPressed('MUTE')) {
        audioEngine.toggleMute();
      }
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PAUSED);
        return;
      }

      if (worldState.introTimer > 0) {
        worldState.introTimer = Math.max(0, worldState.introTimer - dt);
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
      const emp = updateEmpSystem(worldState, dt, peeking ? null : input);

      if (interaction?.rotated || worldState.beamsDirty) {
        worldState.beams = computeOpticalBeams(worldState);
        worldState.beamsDirty = false;
      }
      updateReceptors(worldState.receptors, worldState.beams, dt);
      updateHyphaeNetwork(bridges, worldState.receptors, player, dt, tilemap.tileSize);
      maintainPlayerBridgeSafety(player, tilemap, bridges);
      const sporeResult = updateSporeTraps(worldState, dt, renderer.particles);
      updateSentries(worldState.sentries, dt, { tilemap, target: player });

      if (emp?.justActivated) {
        sfx.playEmpCue('pulse');
        if (menuManager.settings.screenShake) {
          camera.addShake(0.28);
        }
      } else if ((emp?.justDischargedPylons ?? 0) > 0) {
        sfx.playEmpCue('pylon');
        if (menuManager.settings.screenShake) {
          camera.addShake(0.22);
        }
      } else {
        for (let i = 0; i < worldState.sentries.length; i += 1) {
          if (worldState.sentries[i]?.justRecoveredFromEmp) {
            sfx.playEmpCue('recover');
            break;
          }
        }
      }

      if (sporeResult.eruptedCount > 0) {
        sfx.playSporeCue('erupt');
        if (menuManager.settings.screenShake) {
          camera.addShake(0.18);
        }
      } else if (sporeResult.triggeredCount > 0) {
        sfx.playSporeCue('warn');
      }

      const stealth = updateStealthSystem(worldState, dt);
      sfx.update(dt);
      if (stealth?.captured) {
        sfx.playStealthCue('capture');
        if (menuManager.settings.screenShake) {
          camera.addShake(0.45);
        }
        stateMachine.transition(GAME_STATES.FAIL, {
          levelId: worldState.level?.id ?? 1,
          levelName: worldState.level?.name ?? 'The Fungal Entrance',
          reason: stealth.captureReason,
        });
        return;
      }
      if (stealth?.justEnteredAlert) {
        sfx.playStealthCue('alert');
      } else if (stealth?.justEnteredSuspicion) {
        sfx.playStealthCue('suspicion');
      }

      updateExitPortal(worldState.exitPortal, worldState.receptors, dt);

      // Update active run checkpoint state cleanly without persistent save progression
      const checkpoints = worldState.level?.checkpoints;
      if (Array.isArray(checkpoints) && checkpoints.length > 0 && tilemap) {
        for (let i = 0; i < checkpoints.length; i += 1) {
          const cp = checkpoints[i];
          if (!cp || worldState.activeCheckpoint?.id === cp.id && worldState.activeCheckpoint?.levelId === worldState.level?.id) {
            continue;
          }
          const cx = (cp.col + 0.5) * tilemap.tileSize;
          const cy = (cp.row + 0.5) * tilemap.tileSize;
          if (Math.hypot(player.x - cx, player.y - cy) <= tilemap.tileSize * 0.72) {
            const latchedIds = [];
            for (let j = 0; j < worldState.receptors.length; j += 1) {
              const rec = worldState.receptors[j];
              if (rec?.latched && rec.active) {
                latchedIds.push(rec.id);
              }
            }
            worldState.activeCheckpoint = {
              levelId: worldState.level?.id ?? 1,
              id: cp.id,
              col: cp.col,
              row: cp.row,
              latchedReceptors: latchedIds,
            };
            player.activeCheckpointId = cp.id;
            announce(`Checkpoint ${cp.id} activated.`);
          }
        }
      }

      camera.update(dt, {
        target: player,
        worldWidth: tilemap ? tilemap.width : CANVAS_WIDTH,
        worldHeight: tilemap ? tilemap.height : CANVAS_HEIGHT,
        input,
        screenShakeEnabled: menuManager.settings.screenShake,
      });

      renderer.update(dt, menuManager.settings, bridges);

      if (isPlayerAtExitPortal(player, worldState.exitPortal)) {
        stateMachine.transition(GAME_STATES.CHAMBER_CLEAR, {
          levelId: worldState.level?.id ?? 1,
          levelName: worldState.level?.name ?? 'The Fungal Entrance',
        });
      }
    },
    render: (ctx) =>
      renderer.render(worldState, {
        ctx,
        accessibility: menuManager.settings,
        hudRenderer: renderHud,
      }),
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
      if (input.wasPressed('MUTE')) {
        audioEngine.toggleMute();
      }
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PLAYING);
      } else if (input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) => {
      renderer.render(worldState, {
        ctx,
        accessibility: menuManager.settings,
        hudRenderer: renderHud,
      });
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

  stateMachine.register(GAME_STATES.CHAMBER_CLEAR, {
    enter: (_prev, payload) => {
      input.clear();
      clearedChamberInfo = {
        levelId: payload?.levelId ?? worldState.level?.id ?? 1,
        levelName: payload?.levelName ?? worldState.level?.name ?? 'The Fungal Entrance',
      };
    },
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('CONFIRM') || input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(
        ctx,
        `CHAMBER 0${clearedChamberInfo.levelId} CLEARED`,
        `${clearedChamberInfo.levelName} complete! Deeper chambers unlock in upcoming phases.`,
        '[Enter / Space / Esc] Return to Title'
      ),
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

  stateMachine.register(GAME_STATES.FAIL, {
    enter: (_prev, payload) => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
      failInfo = {
        levelId: payload?.levelId ?? worldState.level?.id ?? 1,
        levelName: payload?.levelName ?? worldState.level?.name ?? 'The Fungal Entrance',
        reason: payload?.reason || 'Spotted and intercepted by a Spore-Watcher Sentry.',
      };
      announce(
        `Scout compromised in ${failInfo.levelName}. ${failInfo.reason} Press R, Enter, or Space to retry, or Escape to return to title.`
      );
    },
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('RESTART') || input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.PLAYING, { levelId: failInfo.levelId });
      } else if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) => {
      renderer.render(worldState, {
        ctx,
        accessibility: menuManager.settings,
        hudRenderer: null,
      });
      ctx.save();
      ctx.fillStyle = 'rgba(14, 4, 8, 0.78)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      ctx.fillStyle = 'rgba(8, 10, 16, 0.9)';
      ctx.fillRect(CANVAS_WIDTH / 2 - 270, CANVAS_HEIGHT / 2 - 86, 540, 172);
      ctx.strokeStyle = 'rgba(255, 90, 95, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(CANVAS_WIDTH / 2 - 270, CANVAS_HEIGHT / 2 - 86, 540, 172);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a5f';
      ctx.font = '800 26px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCOUT COMPROMISED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 36);

      ctx.fillStyle = '#d3e1ee';
      ctx.font = '600 13.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        `Chamber 0${failInfo.levelId} · ${failInfo.levelName}`,
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2 - 6
      );

      ctx.fillStyle = '#9bb6c9';
      ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(failInfo.reason, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 18);

      ctx.fillStyle = '#3be8d0';
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        '[R / Enter / Space] Retry Chamber   •   [Esc / P] Return to Title',
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2 + 58
      );
      ctx.restore();
    },
  });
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
  const audioEngine = new AudioEngine();
  const sfx = new SfxController(audioEngine);
  const input = new InputManager();
  const player = new Player();
  const camera = new Camera({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const renderer = new Renderer(canvas);

  const initialLevel = getLevelById(1);
  const initialWorld = hydrateChamberWorld(initialLevel);

  const worldState = {
    level: initialLevel,
    tilemap: initialWorld.tilemap,
    emitters: initialWorld.emitters,
    prisms: initialWorld.prisms,
    receptors: initialWorld.receptors,
    bridges: initialWorld.bridges,
    sentries: initialWorld.sentries,
    empPylons: initialWorld.empPylons,
    sporeTraps: initialWorld.sporeTraps,
    exitPortal: initialWorld.exitPortal,
    stealth: createStealthState(initialLevel),
    emp: createEmpState(initialLevel),
    activeCheckpoint: null,
    beams: [],
    beamsDirty: true,
    introTimer: INTRO_BANNER_DURATION,
    player,
    camera,
  };
  worldState.beams = computeOpticalBeams(worldState);
  worldState.beamsDirty = false;
  renderer.onLevelLoaded(initialLevel, initialWorld.tilemap);

  const announce = (message) => {
    if (a11yStatus) {
      a11yStatus.textContent = message;
    }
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
    onAnnounce: announce,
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

  audioEngine.muted = Boolean(menuManager.settings.muted);
  audioEngine.setVolumes({
    master: menuManager.settings.masterVolume,
    sfx: menuManager.settings.sfxVolume,
  });

  registerApplicationStates(stateMachine, {
    menuManager,
    input,
    player,
    camera,
    renderer,
    worldState,
    audioEngine,
    sfx,
    announce,
  });

  input.setRawKeyListener((event) => {
    audioEngine.unlock();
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
    sentries: worldState.sentries,
    empPylons: worldState.empPylons,
    sporeTraps: worldState.sporeTraps,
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
