/**
 * Application entry point for Mycelium Periscope: validated chamber hydration,
 * keyboard-only campaign progression, and persistent run state.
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
  findHoveredReachablePrism,
  handlePrismInteraction,
  updatePrisms,
} from './entities/prism.js';
import { createReceptor, updateReceptors } from './entities/receptor.js';
import { createSentry, updateSentries } from './entities/sentry.js';
import { createSporeTrap, updateSporeTraps } from './entities/sporeTrap.js';
import { Renderer } from './render/renderer.js';
import { activatePlayerEmp, createEmpState, updateEmpSystem } from './systems/emp.js';
import { computeOpticalBeams } from './systems/optics.js';
import {
  getTotalLevels,
  loadLevelDescriptor,
  recordLevelCompletion,
  sanitizeResumeRun,
  saveResumeProgress,
} from './systems/progression.js';
import { SaveManager } from './systems/saveManager.js';
import { createStealthState, updateStealthSystem } from './systems/stealth.js';
import { getHudButtons, renderHud } from './ui/hud.js';
import { MENU_SCREENS, MenuManager } from './ui/menus.js';
import { Camera } from './world/camera.js';
import { Tilemap } from './world/tilemap.js';

const ZERO_MOVE_VECTOR = Object.freeze({ x: 0, y: 0 });
const INTRO_BANNER_DURATION = 4.2;

function hydrateChamberWorld(level) {
  const descriptor = loadLevelDescriptor(level?.id);
  if (!descriptor) {
    throw new Error(`Cannot hydrate unknown level ${String(level?.id)}.`);
  }
  const layout = descriptor.layout;
  const rawEmitters = Array.isArray(descriptor.emitters) ? descriptor.emitters : [];
  const rawPrisms = Array.isArray(descriptor.prisms) ? descriptor.prisms : [];
  const rawReceptors = Array.isArray(descriptor.receptors) ? descriptor.receptors : [];
  const rawBridges = Array.isArray(descriptor.bridges) ? descriptor.bridges : [];
  const rawSentries = Array.isArray(descriptor.sentries) ? descriptor.sentries : [];
  const rawEmpPylons = Array.isArray(descriptor.empPylons) ? descriptor.empPylons : [];
  const rawSporeTraps = Array.isArray(descriptor.sporeTraps) ? descriptor.sporeTraps : [];
  const rawPortal = descriptor.exitPortal ?? { col: 27, row: 9, requiredReceptors: [] };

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

function renderOverlayButton(ctx, cx, y, w, h, label, hovered) {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = hovered ? 'rgba(20, 52, 64, 0.96)' : 'rgba(11, 20, 32, 0.9)';
  ctx.fillRect(cx - w / 2, y, w, h);
  ctx.strokeStyle = hovered ? '#5cf5df' : 'rgba(66, 118, 138, 0.78)';
  ctx.lineWidth = hovered ? 1.8 : 1.1;
  ctx.strokeRect(cx - w / 2, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = hovered ? '#eefcf9' : '#d2e4f0';
  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(hovered ? `›  ${label}  ‹` : label, cx, Math.round(y + h / 2 + 5));
  ctx.restore();
}

function renderPlaceholderOverlay(
  ctx,
  title,
  subtitle,
  hint,
  buttons = null,
  hoveredBtnIndex = -1
) {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5cf5df';
  ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 54);

  ctx.fillStyle = '#dbe9f4';
  ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 18);

  if (Array.isArray(buttons)) {
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      renderOverlayButton(ctx, btn.cx, btn.y, btn.w, btn.h, btn.label, hoveredBtnIndex === i);
    }
  }

  ctx.fillStyle = '#adc4d6';
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(hint, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 96);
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
  { menuManager, input, player, camera, renderer, worldState, audioEngine, sfx, saveManager, announce, canvas }
) {
  const combinedMoveVector = { x: 0, y: 0 };
  const combinedInputProxy = {
    isDown: (action) => {
      if (input.isDown(action)) {
        return true;
      }
      if (action === 'PEEK' && input.isRightDown() && !worldState.hoveredPrism) {
        return true;
      }
      return false;
    },
    wasPressed: (action) => input.wasPressed(action),
    getMoveVector: () => {
      const kb = input.getMoveVector();
      if (kb.x !== 0 || kb.y !== 0) {
        return kb;
      }
      if (input.isLeftDown() && worldState.pointerMoveEnabled) {
        const ptr = input.getPointer();
        const worldPt = camera.screenToWorld(ptr.x, ptr.y);
        const dx = worldPt.x - player.x;
        const dy = worldPt.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          combinedMoveVector.x = dx / dist;
          combinedMoveVector.y = dy / dist;
          return combinedMoveVector;
        }
      }
      if (input.isRightDown() && !worldState.hoveredPrism) {
        const ptr = input.getPointer();
        const worldPt = camera.screenToWorld(ptr.x, ptr.y);
        const dx = worldPt.x - player.x;
        const dy = worldPt.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          combinedMoveVector.x = dx / dist;
          combinedMoveVector.y = dy / dist;
          return combinedMoveVector;
        }
      }
      return ZERO_MOVE_VECTOR;
    },
  };

  // Zero-allocation input proxy while player holds Tab/C or Right-Click to peek behind cover.
  const peekAnchorInput = {
    isDown: (action) => action === 'SNEAK' && input.isDown('SNEAK'),
    wasPressed: (action) => action === 'LANTERN' && input.wasPressed('LANTERN'),
    getMoveVector: () => ZERO_MOVE_VECTOR,
  };

  let clearedChamberInfo = {
    levelId: 1,
    levelName: 'The Fungal Entrance',
    nextLevelId: 2,
  };
  let failInfo = {
    levelId: 1,
    levelName: 'The Fungal Entrance',
    reason: 'Spotted and intercepted by a Spore-Watcher Sentry.',
    timedOut: false,
  };
  let overlayHoverIdx = -1;
  const setCursor = (cursor) => {
    if (canvas && canvas.style) {
      canvas.style.cursor = cursor;
    }
  };
  const findHoveredButton = (buttons, x, y) => {
    for (let i = 0; i < buttons.length; i += 1) {
      const b = buttons[i];
      if (x >= b.cx - b.w / 2 && x <= b.cx + b.w / 2 && y >= b.y && y <= b.y + b.h) {
        return i;
      }
    }
    return -1;
  };
  const frameEvents = [];
  const sentryUpdateContext = { tilemap: null };
  const cameraUpdateContext = {
    target: player,
    worldWidth: CANVAS_WIDTH,
    worldHeight: CANVAS_HEIGHT,
    input: combinedInputProxy,
    screenShakeEnabled: true,
  };
  const renderFrameOptions = {
    ctx: null,
    accessibility: null,
    hudRenderer: renderHud,
  };
  const renderGameFrame = (ctx, hudRenderer = renderHud) => {
    renderFrameOptions.ctx = ctx;
    renderFrameOptions.accessibility = menuManager.settings;
    renderFrameOptions.hudRenderer = hudRenderer;
    renderer.render(worldState, renderFrameOptions);
  };

  const menuStateHandler = {
    enter: () => {
      input.clear();
      setCursor('default');
    },
    exit: () => {
      input.clear();
    },
    handleKeyDown: (event) => menuManager.handleKeyDown(event),
    handlePointer: (event) => {
      const res = menuManager.handlePointer(event);
      setCursor(res?.cursor ?? 'default');
      return Boolean(res?.handled);
    },
    update: (dt) => menuManager.update(dt),
    render: (ctx) => menuManager.render(ctx),
  };

  stateMachine.register(GAME_STATES.TITLE, menuStateHandler);
  stateMachine.register(GAME_STATES.LEVEL_SELECT, menuStateHandler);

  const initializeChamber = (level, { checkpoint = null, elapsedSec = 0, timeRemainingSec = null } = {}) => {
    const hydrated = hydrateChamberWorld(level);
    const limit = typeof level?.timeLimitSec === 'number' && level.timeLimitSec > 0 ? level.timeLimitSec : 180;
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
    worldState.activeCheckpoint = checkpoint;
    worldState.runElapsedSec = elapsedSec;
    worldState.timeRemainingSec =
      typeof timeRemainingSec === 'number' && Number.isFinite(timeRemainingSec)
        ? Math.max(0, timeRemainingSec)
        : Math.max(20, limit - elapsedSec);
    worldState.hoveredHudId = null;
    worldState.hoveredPrism = null;
    worldState.pointerMoveEnabled = false;
    worldState.runSaveTimer = 0;
    worldState.footstepTimer = 0;
    worldState.audioActiveReceptors = new Set(
      hydrated.receptors.filter((receptor) => receptor.active).map((receptor) => receptor.id)
    );
    worldState.visualPylonPulseCounts = new Map(
      hydrated.empPylons.map((pylon) => [pylon.id, pylon.pulseCount])
    );
    worldState.beamsDirty = false;
    worldState.introTimer = INTRO_BANNER_DURATION;

    if (checkpoint) {
      player.spawn({ col: checkpoint.col, row: checkpoint.row, facing: 0 });
      player.activeCheckpointId = checkpoint.id;
      for (const recId of checkpoint.latchedReceptors ?? []) {
        const receptor = hydrated.receptors.find((candidate) => candidate.id === recId);
        if (receptor?.latched) {
          receptor.latchedLocked = true;
          receptor.charge = 1;
          receptor.active = true;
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
    renderer.emitBeamImpacts(worldState.beams);
  };

  const persistCurrentRun = () => {
    if (!worldState.level) {
      return;
    }
    saveResumeProgress(
      saveManager,
      worldState.level.id,
      worldState.activeCheckpoint,
      worldState.runElapsedSec
    );
  };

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
        const level = loadLevelDescriptor(requestedId) ?? loadLevelDescriptor(1);
        const keepCheckpoint =
          prevState === GAME_STATES.FAIL &&
          worldState.activeCheckpoint?.levelId === level.id;
        const resumeData = payload?.resumeRun
          ? sanitizeResumeRun(payload.resumeRun, saveManager.load().highestUnlockedLevel)
          : null;
        const resumeRun = resumeData?.levelId === level.id ? resumeData : null;
        let checkpoint = keepCheckpoint ? worldState.activeCheckpoint : null;
        if (resumeRun?.checkpointId) {
          const descriptor = level.checkpoints?.find((candidate) => candidate.id === resumeRun.checkpointId);
          if (descriptor) {
            checkpoint = {
              levelId: level.id,
              ...descriptor,
              latchedReceptors: resumeRun.latchedReceptorIds,
            };
          }
        }

        const limit = typeof level?.timeLimitSec === 'number' && level.timeLimitSec > 0 ? level.timeLimitSec : 180;
        let restoredRemaining = null;
        if (keepCheckpoint) {
          restoredRemaining = failInfo.timedOut
            ? Math.max(45, Math.round(limit * 0.5))
            : Math.max(30, worldState.timeRemainingSec);
        }

        initializeChamber(level, {
          checkpoint,
          elapsedSec: keepCheckpoint
            ? worldState.runElapsedSec
            : resumeRun?.elapsedSec ?? 0,
          timeRemainingSec: restoredRemaining,
        });
        persistCurrentRun();
      }
      setCursor('crosshair');
    },
    exit: () => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
      worldState.pointerMoveEnabled = false;
      worldState.hoveredHudId = null;
      worldState.hoveredPrism = null;
    },
    handlePointer: (event) => {
      if (!event) {
        return false;
      }
      if (event.type === 'leave') {
        worldState.hoveredHudId = null;
        worldState.hoveredPrism = null;
        worldState.pointerMoveEnabled = false;
        setCursor('default');
        return false;
      }

      const hudButtons = getHudButtons(worldState);
      let hudHit = null;
      for (let i = 0; i < hudButtons.length; i += 1) {
        const b = hudButtons[i];
        if (event.x >= b.x && event.x <= b.x + b.w && event.y >= b.y && event.y <= b.y + b.h) {
          hudHit = b.id;
          break;
        }
      }
      worldState.hoveredHudId = hudHit;

      const worldPt = camera.screenToWorld(event.x, event.y);
      const hoveredPrism = findHoveredReachablePrism(
        player,
        worldState.prisms,
        worldPt,
        worldState.tilemap
      );
      worldState.hoveredPrism = hoveredPrism;

      if (event.type === 'down' && event.button === 0) {
        if (hudHit === 'pause') {
          persistCurrentRun();
          stateMachine.transition(GAME_STATES.PAUSED);
          return true;
        }
        if (hudHit === 'mute') {
          const muted = audioEngine.toggleMute();
          menuManager.setMuted(muted);
          sfx.processEvents([{ type: 'muteToggle' }], worldState);
          announce(muted ? 'Audio muted.' : 'Audio unmuted.');
          worldState.pointerMoveEnabled = false;
          return true;
        }
        if (hudHit === 'lantern') {
          player.toggleLantern();
          worldState.pointerMoveEnabled = false;
          return true;
        }
        if (hudHit === 'emp') {
          const fired = activatePlayerEmp(worldState);
          if (fired) {
            renderer.emitEmpBurst(player.x, player.y);
            sfx.processEvents([{ type: 'empPlayer', x: player.x }], worldState);
            if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
              camera.addShake(0.28);
            }
          }
          worldState.pointerMoveEnabled = false;
          return true;
        }
        worldState.pointerMoveEnabled = !hoveredPrism;
      } else if (event.type === 'up' && event.button === 0) {
        worldState.pointerMoveEnabled = false;
      }

      setCursor(hudHit || hoveredPrism ? 'pointer' : 'crosshair');
      return Boolean(hudHit || hoveredPrism);
    },
    update: (dt) => {
      sfx.update(dt);
      if (input.wasPressed('RESTART')) {
        const level = worldState.level ?? loadLevelDescriptor(1);
        initializeChamber(level);
        persistCurrentRun();
        return;
      }
      if (input.wasPressed('PAUSE')) {
        persistCurrentRun();
        stateMachine.transition(GAME_STATES.PAUSED);
        return;
      }
      worldState.runElapsedSec += dt;
      worldState.timeRemainingSec = Math.max(0, worldState.timeRemainingSec - dt);
      if (worldState.timeRemainingSec === 0) {
        frameEvents.length = 0;
        frameEvents.push({ type: 'capture', x: player.x });
        sfx.processEvents(frameEvents, worldState);
        frameEvents.length = 0;
        stateMachine.transition(GAME_STATES.FAIL, {
          levelId: worldState.level?.id ?? 1,
          levelName: worldState.level?.name ?? 'The Fungal Entrance',
          reason: 'Chamber time limit expired before reaching the Exit Portal.',
          timedOut: true,
        });
        return;
      }
      worldState.runSaveTimer += dt;
      if (worldState.runSaveTimer >= 5) {
        worldState.runSaveTimer %= 5;
        persistCurrentRun();
      }

      if (worldState.introTimer > 0) {
        worldState.introTimer = Math.max(0, worldState.introTimer - dt);
      }

      const tilemap = worldState.tilemap;
      const prisms = worldState.prisms;
      const bridges = worldState.bridges;
      const ptr = input.getPointer();
      const pointerWorld = ptr?.inside ? camera.screenToWorld(ptr.x, ptr.y) : null;
      const hoveredPrism = pointerWorld
        ? findHoveredReachablePrism(player, prisms, pointerWorld, tilemap)
        : null;
      worldState.hoveredPrism = hoveredPrism;

      frameEvents.length = 0;
      const peeking = input.isDown('PEEK') || (input.isRightDown() && !hoveredPrism);
      player.isPeeking = peeking;

      // Hold position safely behind cover while Periscope Peek is active.
      player.update(dt, peeking ? peekAnchorInput : combinedInputProxy, {
        tilemap,
        prisms,
        activeBridges: bridges,
      });
      if (!peeking && player.getSpeed() > 26) {
        worldState.footstepTimer = Math.max(0, worldState.footstepTimer - dt);
        if (worldState.footstepTimer === 0) {
          frameEvents.push({
            type: 'footstep',
            x: player.x,
            sneaking: player.isSneaking,
          });
          worldState.footstepTimer = player.isSneaking ? 0.52 : 0.34;
        }
      } else {
        worldState.footstepTimer = 0;
      }

      const interaction = handlePrismInteraction(
        player,
        prisms,
        peeking ? null : input,
        tilemap,
        pointerWorld
      );
      if (interaction?.rotated) {
        frameEvents.push({
          type: 'prismRotated',
          x: interaction.prism?.x,
          direction: interaction.direction,
        });
      }
      updatePrisms(prisms, dt);
      const emp = updateEmpSystem(worldState, dt, peeking ? null : input);
      if (emp?.justActivated) {
        renderer.emitEmpBurst(player.x, player.y);
        frameEvents.push({ type: 'empPlayer', x: player.x });
      }
      if ((emp?.justDischargedPylons ?? 0) > 0) {
        const pylon = worldState.empPylons.find((candidate) => candidate.shockwaveAlpha > 0);
        frameEvents.push({ type: 'empPylon', x: pylon?.x });
      }
      for (let i = 0; i < worldState.empPylons.length; i += 1) {
        const pylon = worldState.empPylons[i];
        const previousPulseCount = worldState.visualPylonPulseCounts.get(pylon.id) ?? pylon.pulseCount;
        if (pylon.pulseCount > previousPulseCount) {
          renderer.emitEmpBurst(pylon.x, pylon.y);
          worldState.visualPylonPulseCounts.set(pylon.id, pylon.pulseCount);
        }
      }
      if (emp?.justActivated || (emp?.justDischargedPylons ?? 0) > 0) {
        if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
          camera.addShake(emp?.justActivated ? 0.28 : 0.22);
        }
      }

      if (interaction?.rotated || worldState.beamsDirty) {
        worldState.beams = computeOpticalBeams(worldState);
        renderer.emitBeamImpacts(worldState.beams);
        worldState.beamsDirty = false;
      }
      updateReceptors(worldState.receptors, worldState.beams, dt);
      for (let i = 0; i < worldState.receptors.length; i += 1) {
        const receptor = worldState.receptors[i];
        if (receptor.active && !worldState.audioActiveReceptors.has(receptor.id)) {
          frameEvents.push({ type: 'receptorCharged', x: receptor.x });
          worldState.audioActiveReceptors.add(receptor.id);
        } else if (!receptor.active) {
          worldState.audioActiveReceptors.delete(receptor.id);
        }
      }
      updateHyphaeNetwork(bridges, worldState.receptors, player, dt, tilemap.tileSize);
      for (let i = 0; i < bridges.length; i += 1) {
        if (bridges[i].justActivated) {
          const tile = bridges[i].tiles[0];
          frameEvents.push({
            type: 'bridgeBloomed',
            x: tile ? (tile.col + 0.5) * tilemap.tileSize : player.x,
          });
        }
      }
      maintainPlayerBridgeSafety(player, tilemap, bridges);
      updateSporeTraps(worldState, dt, renderer.particles);
      for (let i = 0; i < worldState.sporeTraps.length; i += 1) {
        const trap = worldState.sporeTraps[i];
        if (trap.justTriggered) {
          frameEvents.push({ type: 'sporeWarning', x: trap.x });
        }
        if (trap.justErupted) {
          frameEvents.push({ type: 'sporeEruption', x: trap.x });
          if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
            camera.addShake(0.18);
          }
        }
      }
      sentryUpdateContext.tilemap = tilemap;
      updateSentries(worldState.sentries, dt, sentryUpdateContext);
      for (let i = 0; i < worldState.sentries.length; i += 1) {
        const sentry = worldState.sentries[i];
        if (sentry.justRecoveredFromEmp) {
          frameEvents.push({ type: 'empRecover', x: sentry.x });
        }
      }

      const stealth = updateStealthSystem(worldState, dt);
      if (stealth?.captured) {
        frameEvents.push({ type: 'capture', x: player.x });
        sfx.processEvents(frameEvents, worldState);
        frameEvents.length = 0;
        if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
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
        const sentry = worldState.sentries.find((candidate) => candidate.alertLevel === 'ALERT');
        frameEvents.push({ type: 'alert', x: sentry?.x });
      } else if (stealth?.justEnteredSuspicion) {
        const sentry = worldState.sentries.find((candidate) => candidate.alertLevel === 'SUSPICIOUS');
        frameEvents.push({ type: 'suspicion', x: sentry?.x });
      }

      const portalWasOpen = worldState.exitPortal.open;
      updateExitPortal(worldState.exitPortal, worldState.receptors, dt);
      if (!portalWasOpen && worldState.exitPortal.open) {
        renderer.emitPortalBloom(worldState.exitPortal, worldState.level?.palette?.accentGlow);
        frameEvents.push({ type: 'portalOpened', x: worldState.exitPortal.x });
      }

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
            frameEvents.push({ type: 'checkpoint', x: cx });
            persistCurrentRun();
            announce(`Checkpoint ${cp.id} activated.`);
          }
        }
      }

      cameraUpdateContext.worldWidth = tilemap ? tilemap.width : CANVAS_WIDTH;
      cameraUpdateContext.worldHeight = tilemap ? tilemap.height : CANVAS_HEIGHT;
      cameraUpdateContext.screenShakeEnabled =
        menuManager.settings.screenShake && !menuManager.settings.reducedMotion;
      camera.update(dt, cameraUpdateContext);

      renderer.update(dt, menuManager.settings, bridges);
      sfx.processEvents(frameEvents, worldState);
      frameEvents.length = 0;

      if (isPlayerAtExitPortal(player, worldState.exitPortal)) {
        stateMachine.transition(GAME_STATES.CHAMBER_CLEAR, {
          levelId: worldState.level?.id ?? 1,
          levelName: worldState.level?.name ?? 'The Fungal Entrance',
        });
      }
    },
    render: (ctx) => renderGameFrame(ctx),
  });

  const pauseButtons = [
    { cx: CANVAS_WIDTH / 2 - 120, y: CANVAS_HEIGHT / 2 + 12, w: 210, h: 38, label: 'Resume Game' },
    { cx: CANVAS_WIDTH / 2 + 120, y: CANVAS_HEIGHT / 2 + 12, w: 210, h: 38, label: 'Return to Title' },
  ];

  stateMachine.register(GAME_STATES.PAUSED, {
    enter: () => {
      input.clear();
      player.stopMotion();
      player.isPeeking = false;
      camera.isPeeking = false;
      overlayHoverIdx = 0;
      setCursor('default');
    },
    exit: () => input.clear(),
    handlePointer: (event) => {
      const idx = findHoveredButton(pauseButtons, event.x, event.y);
      overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
      setCursor(idx >= 0 ? 'pointer' : 'default');
      if (event.type === 'down' && event.button === 0 && idx >= 0) {
        if (idx === 0) {
          stateMachine.transition(GAME_STATES.PLAYING);
        } else {
          stateMachine.transition(GAME_STATES.TITLE);
        }
        return true;
      }
      return idx >= 0;
    },
    update: () => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PLAYING);
      } else if (input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) => {
      renderGameFrame(ctx);
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(4, 6, 11, 0.78)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      ctx.fillStyle = 'rgba(8, 13, 22, 0.94)';
      ctx.fillRect(CANVAS_WIDTH / 2 - 260, CANVAS_HEIGHT / 2 - 78, 520, 168);
      ctx.strokeStyle = 'rgba(59, 232, 208, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(CANVAS_WIDTH / 2 - 260, CANVAS_HEIGHT / 2 - 78, 520, 168);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#5cf5df';
      ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PAUSED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 30);

      for (let i = 0; i < pauseButtons.length; i += 1) {
        const b = pauseButtons[i];
        renderOverlayButton(ctx, b.cx, b.y, b.w, b.h, b.label, overlayHoverIdx === i);
      }

      ctx.fillStyle = '#b9cfe0';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        '[Esc / P] Resume   •   [Enter / Space] Title   •   Click Button',
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2 + 76
      );
      ctx.restore();
    },
  });

  const clearButtons = [
    { cx: CANVAS_WIDTH / 2 - 125, y: CANVAS_HEIGHT / 2 + 24, w: 220, h: 40, label: 'Continue' },
    { cx: CANVAS_WIDTH / 2 + 125, y: CANVAS_HEIGHT / 2 + 24, w: 220, h: 40, label: 'Return to Title' },
  ];

  stateMachine.register(GAME_STATES.CHAMBER_CLEAR, {
    enter: (_prev, payload) => {
      input.clear();
      const requestedId = payload?.levelId ?? worldState.level?.id ?? 1;
      const level = loadLevelDescriptor(requestedId) ?? loadLevelDescriptor(1);
      recordLevelCompletion(saveManager, level.id, worldState.runElapsedSec);
      sfx.processEvents([{ type: 'levelComplete' }], worldState);
      clearedChamberInfo = {
        levelId: level.id,
        levelName: level.name,
        nextLevelId: level.id < getTotalLevels() ? level.id + 1 : null,
      };
      clearButtons[0].label = clearedChamberInfo.nextLevelId ? 'Next Chamber' : 'Campaign Victory';
      overlayHoverIdx = 0;
      setCursor('default');
    },
    exit: () => input.clear(),
    handlePointer: (event) => {
      const idx = findHoveredButton(clearButtons, event.x, event.y);
      overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
      setCursor(idx >= 0 ? 'pointer' : 'default');
      if (event.type === 'down' && event.button === 0 && idx >= 0) {
        if (idx === 0) {
          if (clearedChamberInfo.nextLevelId) {
            stateMachine.transition(GAME_STATES.PLAYING, { levelId: clearedChamberInfo.nextLevelId });
          } else {
            stateMachine.transition(GAME_STATES.WIN);
          }
        } else {
          stateMachine.transition(GAME_STATES.TITLE);
        }
        return true;
      }
      return idx >= 0;
    },
    update: () => {
      if (input.wasPressed('CONFIRM')) {
        if (clearedChamberInfo.nextLevelId) {
          stateMachine.transition(GAME_STATES.PLAYING, {
            levelId: clearedChamberInfo.nextLevelId,
          });
        } else {
          stateMachine.transition(GAME_STATES.WIN);
        }
      } else if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(
        ctx,
        `CHAMBER 0${clearedChamberInfo.levelId} CLEARED`,
        clearedChamberInfo.nextLevelId
          ? `${clearedChamberInfo.levelName} complete! Chamber 0${clearedChamberInfo.nextLevelId} awaits.`
          : `${clearedChamberInfo.levelName} complete! The campaign is complete.`,
        clearedChamberInfo.nextLevelId
          ? '[Enter / Space / Click] Next Chamber   •   [Esc / P] Title'
          : '[Enter / Space / Click] Victory   •   [Esc / P] Title',
        clearButtons,
        overlayHoverIdx
      ),
  });

  const winButtons = [
    { cx: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 + 24, w: 240, h: 40, label: 'Return to Title' },
  ];

  stateMachine.register(GAME_STATES.WIN, {
    enter: () => {
      input.clear();
      overlayHoverIdx = 0;
      setCursor('default');
    },
    exit: () => input.clear(),
    handlePointer: (event) => {
      const idx = findHoveredButton(winButtons, event.x, event.y);
      overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
      setCursor(idx >= 0 ? 'pointer' : 'default');
      if (event.type === 'down' && event.button === 0 && idx === 0) {
        stateMachine.transition(GAME_STATES.TITLE);
        return true;
      }
      return idx >= 0;
    },
    update: () => {
      if (input.wasPressed('CONFIRM') || input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(
        ctx,
        'MYCELIUM CORE RESTORED',
        'All six chambers complete. Campaign progress saved.',
        '[Enter / Space / Esc / Click] Return to Title',
        winButtons,
        overlayHoverIdx
      ),
  });

  const failButtons = [
    { cx: CANVAS_WIDTH / 2 - 125, y: CANVAS_HEIGHT / 2 + 34, w: 220, h: 38, label: 'Retry Chamber' },
    { cx: CANVAS_WIDTH / 2 + 125, y: CANVAS_HEIGHT / 2 + 34, w: 220, h: 38, label: 'Return to Title' },
  ];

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
        timedOut: Boolean(payload?.timedOut),
      };
      overlayHoverIdx = 0;
      setCursor('default');
      persistCurrentRun();
      announce(
        `Scout compromised in ${failInfo.levelName}. ${failInfo.reason} Press R, Enter, Space, or click Retry to retry, or Escape to return to title.`
      );
    },
    exit: () => input.clear(),
    handlePointer: (event) => {
      const idx = findHoveredButton(failButtons, event.x, event.y);
      overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
      setCursor(idx >= 0 ? 'pointer' : 'default');
      if (event.type === 'down' && event.button === 0 && idx >= 0) {
        if (idx === 0) {
          stateMachine.transition(GAME_STATES.PLAYING, { levelId: failInfo.levelId });
        } else {
          stateMachine.transition(GAME_STATES.TITLE);
        }
        return true;
      }
      return idx >= 0;
    },
    update: () => {
      if (input.wasPressed('RESTART') || input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.PLAYING, { levelId: failInfo.levelId });
      } else if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) => {
      renderGameFrame(ctx, null);
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(14, 4, 8, 0.8)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      ctx.fillStyle = 'rgba(8, 10, 16, 0.94)';
      ctx.fillRect(CANVAS_WIDTH / 2 - 280, CANVAS_HEIGHT / 2 - 96, 560, 206);
      ctx.strokeStyle = 'rgba(255, 90, 95, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(CANVAS_WIDTH / 2 - 280, CANVAS_HEIGHT / 2 - 96, 560, 206);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff666b';
      ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCOUT COMPROMISED', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 48);

      ctx.fillStyle = '#e2eff8';
      ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        `Chamber 0${failInfo.levelId} · ${failInfo.levelName}`,
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2 - 18
      );

      ctx.fillStyle = '#c0d4e3';
      ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(failInfo.reason, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 8, 520);

      for (let i = 0; i < failButtons.length; i += 1) {
        const b = failButtons[i];
        renderOverlayButton(ctx, b.cx, b.y, b.w, b.h, b.label, overlayHoverIdx === i);
      }

      ctx.fillStyle = '#b9cfe0';
      ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        '[R / Enter / Space / Click] Retry   •   [Esc / P] Return to Title',
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2 + 94
      );
      ctx.restore();
    },
  });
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

  const initialLevel = loadLevelDescriptor(1);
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
    runElapsedSec: 0,
    timeRemainingSec: initialLevel?.timeLimitSec ?? 180,
    hoveredHudId: null,
    hoveredPrism: null,
    pointerMoveEnabled: false,
    runSaveTimer: 0,
    footstepTimer: 0,
    audioActiveReceptors: new Set(),
    visualPylonPulseCounts: new Map(
      initialWorld.empPylons.map((pylon) => [pylon.id, pylon.pulseCount])
    ),
    beams: [],
    beamsDirty: true,
    introTimer: INTRO_BANNER_DURATION,
    player,
    camera,
  };
  worldState.beams = computeOpticalBeams(worldState);
  worldState.beamsDirty = false;
  renderer.onLevelLoaded(initialLevel, initialWorld.tilemap);
  renderer.emitBeamImpacts(worldState.beams);

  const announce = (message) => {
    if (a11yStatus) {
      a11yStatus.textContent = message;
    }
  };

  const stateMachine = new StateMachine(GAME_STATES.TITLE, {
    onTransition: (nextState) => {
      input.clear();
      if (nextState === GAME_STATES.PLAYING) {
        sfx.setScene('gameplay', worldState.level?.id);
      } else if (nextState === GAME_STATES.PAUSED) {
        sfx.setScene('paused', worldState.level?.id);
      } else if (nextState === GAME_STATES.CHAMBER_CLEAR) {
        sfx.setScene('clear', worldState.level?.id);
      } else if (nextState === GAME_STATES.FAIL) {
        sfx.setScene('fail', worldState.level?.id);
      } else if (nextState === GAME_STATES.WIN) {
        sfx.setScene('victory', worldState.level?.id);
      } else {
        sfx.setScene('menu');
      }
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
      sfx.setScene('menu');
      sfx.processEvents([{ type: 'menuTransition' }], worldState);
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
    onEnterChamber: (levelId, resumeRun = null) => {
      stateMachine.transition(GAME_STATES.PLAYING, { levelId, resumeRun });
    },
    onSettingsChange: (settings) => {
      audioEngine.setVolumes({
        master: settings.masterVolume,
        sfx: settings.sfxVolume,
      });
      audioEngine.setMuted(settings.muted);
    },
  });

  audioEngine.setMuted(menuManager.settings.muted);
  audioEngine.setVolumes({
    master: menuManager.settings.masterVolume,
    sfx: menuManager.settings.sfxVolume,
  });
  audioEngine.setScene('menu');

  registerApplicationStates(stateMachine, {
    menuManager,
    input,
    player,
    camera,
    renderer,
    worldState,
    audioEngine,
    sfx,
    saveManager,
    announce,
    canvas,
  });

  input.setRawKeyListener((event) => {
    audioEngine.unlock();
    if (event.code === 'KeyM' && !event.repeat) {
      const muted = audioEngine.toggleMute();
      menuManager.setMuted(muted);
      sfx.processEvents([{ type: 'muteToggle' }], worldState);
      announce(muted ? 'Audio muted.' : 'Audio unmuted.');
    }
    if (event.code === 'KeyH' && !event.repeat) {
      const enabled = menuManager.toggleSetting('highContrast');
      announce(`High-Contrast Mode ${enabled ? 'enabled' : 'disabled'}.`);
    }
    stateMachine.handleKeyDown(event);
  });

  input.setRawPointerListener((event) => {
    if (event.type === 'down') {
      audioEngine.unlock();
    }
    stateMachine.handlePointer(event);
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
