/**
 * Global immutable configuration constants for Mycelium Periscope.
 * Tier 0 module: no internal dependencies.
 */

export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 576;
export const TILE_SIZE = 32;
export const GRID_COLS = 30;
export const GRID_ROWS = 18;

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DELTA = 0.1;

export const LEVEL_COUNT = 6;
export const MAX_BEAM_BOUNCES = 16;
export const SAVE_STORAGE_KEY = 'mycelium_periscope_save_v1';

export const PLAYER_CONFIG = Object.freeze({
  radius: 10,
  speedNormal: 135,
  speedSneak: 68,
  acceleration: 1400,
  deceleration: 1600,
  turnSpeed: 16,
  walkCycleRate: 9.5,
  sneakCycleRate: 5.5,
  lanternRadiusDim: 48,
  lanternRadiusBright: 104,
});

export const PRISM_CONFIG = Object.freeze({
  radius: 11,
  interactRadius: 46,
  rotateCooldown: 0.14,
  visualTurnSpeed: 16,
  stepIndices: 2, // 2 * 45deg = exact 90-degree rotation step
});

export const OPTICS_CONFIG = Object.freeze({
  maxBounces: MAX_BEAM_BOUNCES,
  maxRayLength: 1400,
  maxSegments: 64,
  entityHitRadius: 11,
});

export const RECEPTOR_CONFIG = Object.freeze({
  radius: 11,
  chargeTime: 0.35,
  latchedChargeTime: 0.85,
  decayTime: 0.25,
});

export const HYPHAE_CONFIG = Object.freeze({
  revealSpeed: 2.8,
  fadeSpeed: 2.4,
  activeThreshold: 0.42,
  retractBufferSec: 0.75,
});

export const SENTRY_CONFIG = Object.freeze({
  radius: 11,
  defaultSpeed: 64,
  defaultFovDeg: 65,
  defaultViewRange: 190,
  defaultDetectTime: 1.4,
  defaultWaitSec: 0.6,
  turnSpeed: 5.5,
  investigateSpeedFactor: 1.1,
  investigateHoldSec: 2.2,
  visionRayCount: 18,
  walkCycleRate: 7.5,
});

export const STEALTH_CONFIG = Object.freeze({
  sneakRangeMultiplier: 0.72,
  sneakRateMultiplier: 0.55,
  lanternBrightRangeMultiplier: 1.25,
  lanternBrightRateMultiplier: 1.45,
  peripheralAngleFactor: 0.85,
  decayRate: 0.45,
  suspicionThreshold: 0.25,
  alertThreshold: 0.65,
  alertSpeedFactor: 1.32,
  captureDistance: 18,
  alertPulseRate: 6.5,
});

export const EMP_CONFIG = Object.freeze({
  playerCooldownSec: 8.0,
  playerPulseRadius: 155,
  playerSentryDisableSec: 4.0,
  playerPrismLockSec: 0,
  pulseExpandSpeed: 420,
  pulseFadeSec: 0.42,
  defaultCycleSec: 8.0,
  defaultWarningSec: 1.5,
  defaultPylonRadius: 180,
  defaultPrismLockSec: 4.0,
  defaultPylonSentryDisableSec: 0,
});

export const SPORE_TRAP_CONFIG = Object.freeze({
  defaultTriggerRadius: 56,
  defaultInnerRadius: 22,
  defaultEffectRadius: 68,
  defaultWarningSec: 0.9,
  defaultActiveSec: 3.0,
  defaultCooldownSec: 3.5,
  defaultEmpDisableSec: 4.5,
  defaultSentryAlertRadius: 170,
  defaultSpeedPenaltyMultiplier: 0.62,
  defaultLanternVisibilityScale: 0.65,
  effectLingerSec: 0.45,
  exposureFillRate: 0.65,
  exposureDecayRate: 0.55,
  sneakSpeedThreshold: 76,
});


export const GAME_STATES = Object.freeze({
  TITLE: 'TITLE',
  LEVEL_SELECT: 'LEVEL_SELECT',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  CHAMBER_CLEAR: 'CHAMBER_CLEAR',
  FAIL: 'FAIL',
  WIN: 'WIN',
});

export const TILE_TYPES = Object.freeze({
  FLOOR: '.',
  WALL: '#',
  PILLAR: 'O',
  CHASM: '~',
  SHIELDED_FLOOR: '=',
  CHECKPOINT: 'K',
});

export const WAVELENGTHS = Object.freeze({
  CYAN: 'cyan',
  AMBER: 'amber',
  MAGENTA: 'magenta',
});

export const KEY_BINDINGS = Object.freeze({
  MOVE_UP: ['KeyW', 'ArrowUp'],
  MOVE_DOWN: ['KeyS', 'ArrowDown'],
  MOVE_LEFT: ['KeyA', 'ArrowLeft'],
  MOVE_RIGHT: ['KeyD', 'ArrowRight'],
  SNEAK: ['ShiftLeft', 'ShiftRight'],
  ROTATE_CW: ['KeyE', 'Space'],
  ROTATE_CCW: ['KeyQ', 'Backspace'],
  PEEK: ['Tab', 'KeyC'],
  LANTERN: ['KeyF'],
  EMP_PULSE: ['KeyX'],
  CONFIRM: ['Enter', 'Space'],
  PAUSE: ['Escape', 'KeyP'],
  RESTART: ['KeyR'],
  MUTE: ['KeyM'],
  HIGH_CONTRAST: ['KeyH'],
});

export const GAME_CONFIG = Object.freeze({
  title: 'Mycelium Periscope',
  canvasWidth: CANVAS_WIDTH,
  canvasHeight: CANVAS_HEIGHT,
  tileSize: TILE_SIZE,
  gridCols: GRID_COLS,
  gridRows: GRID_ROWS,
  fixedDt: FIXED_DT,
  maxFrameDelta: MAX_FRAME_DELTA,
  levelCount: LEVEL_COUNT,
  maxBeamBounces: MAX_BEAM_BOUNCES,
  saveStorageKey: SAVE_STORAGE_KEY,
});
