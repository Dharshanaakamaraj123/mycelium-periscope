/**
 * EMP Pylon entity state: periodic/conditional pulse triggers, warning telegraph, and shockwave bounds.
 * Tier 2 module — Phase 15 implementation.
 */

import { EMP_CONFIG, TILE_SIZE } from '../config.js';

export const EMP_PYLON_MODES = Object.freeze({
  CYCLE: 'cycle',
  PROXIMITY: 'proximity',
  RECEPTOR: 'receptor',
});

export function createEmpPylon({
  id,
  col = 0,
  row = 0,
  x = null,
  y = null,
  active = true,
  mode = EMP_PYLON_MODES.CYCLE,
  cycleSec = EMP_CONFIG.defaultCycleSec,
  phaseOffsetSec = 0,
  warningSec = EMP_CONFIG.defaultWarningSec,
  radius = EMP_CONFIG.defaultPylonRadius,
  lockSec = EMP_CONFIG.defaultPrismLockSec,
  sentryDisableSec = EMP_CONFIG.defaultPylonSentryDisableSec,
  triggerRadius = null,
  cooldownSec = EMP_CONFIG.defaultCycleSec,
  requiredReceptors = [],
  disruptsUnlatchedBeams = false,
  respectsShielding = true,
} = {}) {
  const safeCycle = typeof cycleSec === 'number' && Number.isFinite(cycleSec) && cycleSec > 0
    ? cycleSec
    : EMP_CONFIG.defaultCycleSec;
  const safeWarning = typeof warningSec === 'number' && Number.isFinite(warningSec) && warningSec >= 0
    ? Math.min(warningSec, safeCycle * 0.9)
    : EMP_CONFIG.defaultWarningSec;
  const safeRadius = typeof radius === 'number' && Number.isFinite(radius) && radius > 0
    ? radius
    : EMP_CONFIG.defaultPylonRadius;
  const safeOffset = typeof phaseOffsetSec === 'number' && Number.isFinite(phaseOffsetSec)
    ? ((phaseOffsetSec % safeCycle) + safeCycle) % safeCycle
    : 0;
  const px = typeof x === 'number' && Number.isFinite(x) ? x : (col + 0.5) * TILE_SIZE;
  const py = typeof y === 'number' && Number.isFinite(y) ? y : (row + 0.5) * TILE_SIZE;

  const normalizedMode =
    mode === EMP_PYLON_MODES.PROXIMITY || mode === EMP_PYLON_MODES.RECEPTOR
      ? mode
      : EMP_PYLON_MODES.CYCLE;

  return {
    id: id ?? `emp_${col}_${row}`,
    col,
    row,
    x: px,
    y: py,
    radius: safeRadius,
    bodyRadius: 12,
    active: Boolean(active),
    mode: normalizedMode,
    cycleSec: safeCycle,
    phaseOffsetSec: safeOffset,
    warningSec: safeWarning,
    lockSec: typeof lockSec === 'number' && lockSec >= 0 ? lockSec : EMP_CONFIG.defaultPrismLockSec,
    sentryDisableSec: typeof sentryDisableSec === 'number' && sentryDisableSec >= 0 ? sentryDisableSec : 0,
    triggerRadius:
      typeof triggerRadius === 'number' && triggerRadius > 0 ? triggerRadius : safeRadius * 0.75,
    cooldownSec: typeof cooldownSec === 'number' && cooldownSec > 0 ? cooldownSec : safeCycle,
    requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
    disruptsUnlatchedBeams: Boolean(disruptsUnlatchedBeams),
    respectsShielding: respectsShielding !== false,

    timer: normalizedMode === EMP_PYLON_MODES.CYCLE ? safeOffset : 0,
    warningTimer: 0,
    isWarning: false,
    warningProgress: 0,
    shockwaveRadius: 0,
    shockwaveAlpha: 0,
    pulseCount: 0,
    animationTime: 0,
  };
}

export function resetEmpPylon(pylon) {
  if (!pylon) {
    return;
  }
  pylon.timer = pylon.mode === EMP_PYLON_MODES.CYCLE ? pylon.phaseOffsetSec : 0;
  pylon.warningTimer = 0;
  pylon.isWarning = false;
  pylon.warningProgress = 0;
  pylon.shockwaveRadius = 0;
  pylon.shockwaveAlpha = 0;
  pylon.pulseCount = 0;
  pylon.animationTime = 0;
}
