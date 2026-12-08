/**
 * Application entry point for Mycelium Periscope.
 * Phase 5: Wires Engine (60 Hz fixed-timestep loop), StateMachine, InputManager,
 * SaveManager, and Phase 4 MenuManager on the 960x576 canvas.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, GAME_STATES } from './config.js';
import { Engine } from './core/engine.js';
import { InputManager } from './core/input.js';
import { StateMachine } from './core/stateMachine.js';
import { SaveManager } from './systems/saveManager.js';
import { MENU_SCREENS, MenuManager } from './ui/menus.js';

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

function registerApplicationStates(stateMachine, { menuManager, input }) {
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
    enter: () => input.clear(),
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PAUSED);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(
        ctx,
        'CHAMBER SIMULATION PLACEHOLDER',
        'Phase 5 Core Engine Active — Gameplay systems unlock in Phases 6–21.',
        '[Esc / P] Pause'
      ),
  });

  stateMachine.register(GAME_STATES.PAUSED, {
    enter: () => input.clear(),
    exit: () => input.clear(),
    update: () => {
      if (input.wasPressed('PAUSE')) {
        stateMachine.transition(GAME_STATES.PLAYING);
      } else if (input.wasPressed('CONFIRM')) {
        stateMachine.transition(GAME_STATES.TITLE);
      }
    },
    render: (ctx) =>
      renderPlaceholderOverlay(
        ctx,
        'PAUSED',
        'Simulation paused cleanly.',
        '[Esc / P] Resume   •   [Enter / Space] Return to Title'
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
  });

  registerApplicationStates(stateMachine, { menuManager, input });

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

  return { engine, stateMachine, input, menuManager, saveManager, ctx };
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
