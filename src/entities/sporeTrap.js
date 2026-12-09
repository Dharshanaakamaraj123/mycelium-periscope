/**
 * Dormant Spore Trap pods: DORMANT, WARNING, ACTIVE, COOLDOWN, and DISABLED states,
 * movement/sneak proximity triggers, toxic spore cloud debuffs, sentry alert noise,
 * optical purification compatibility, and EMP temporary suppression.
 * Tier 2 module — Phase 16 implementation.
 */

import { SPORE_TRAP_CONFIG, TILE_SIZE } from '../config.js';
import { clamp } from '../core/math.js';
import {
  hasLineOfSight,
  SENTRY_STATES,
  triggerSentryInvestigation,
} from './sentry.js';

export const SPORE_TRAP_STATES = Object.freeze({
  DORMANT: 'DORMANT',
  WARNING: 'WARNING',
  ACTIVE: 'ACTIVE',
  COOLDOWN: 'COOLDOWN',
  DISABLED: 'DISABLED',
});

function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) {
    return Math.hypot(wx, wy);
  }
  const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
  const cx = x1 + vx * t;
  const cy = y1 + vy * t;
  return Math.hypot(px - cx, py - cy);
}

function isTrapIlluminatedByBeams(trap, beams) {
  if (!trap?.purifiable || !Array.isArray(beams) || beams.length === 0) {
    return false;
  }
  const hitRadius = Math.max(12, trap.innerRadius * 0.85);
  for (let i = 0; i < beams.length; i += 1) {
    const seg = beams[i];
    if (!seg) {
      continue;
    }
    const dist = pointToSegmentDistance(trap.x, trap.y, seg.x1, seg.y1, seg.x2, seg.y2);
    if (dist <= hitRadius) {
      return true;
    }
  }
  return false;
}

export function createSporeTrap({
  id,
  col = 0,
  row = 0,
  x = null,
  y = null,
  triggerRadius = null,
  outerRadius = SPORE_TRAP_CONFIG.defaultTriggerRadius,
  innerRadius = SPORE_TRAP_CONFIG.defaultInnerRadius,
  effectRadius = SPORE_TRAP_CONFIG.defaultEffectRadius,
  warningSec = null,
  telegraphSec = SPORE_TRAP_CONFIG.defaultWarningSec,
  activeSec = null,
  cloudSec = SPORE_TRAP_CONFIG.defaultActiveSec,
  cooldownSec = SPORE_TRAP_CONFIG.defaultCooldownSec,
  empDisableSec = SPORE_TRAP_CONFIG.defaultEmpDisableSec,
  sentryAlertRadius = SPORE_TRAP_CONFIG.defaultSentryAlertRadius,
  speedPenaltyMultiplier = SPORE_TRAP_CONFIG.defaultSpeedPenaltyMultiplier,
  lanternVisibilityScale = SPORE_TRAP_CONFIG.defaultLanternVisibilityScale,
  sneakSafe = true,
  sneakImmuneAll = false,
  requireMovement = false,
  purifiable = true,
  empImmune = false,
  disabled = false,
} = {}) {
  const safeTrigger =
    typeof triggerRadius === 'number' && Number.isFinite(triggerRadius) && triggerRadius > 0
      ? triggerRadius
      : typeof outerRadius === 'number' && Number.isFinite(outerRadius) && outerRadius > 0
        ? outerRadius
        : SPORE_TRAP_CONFIG.defaultTriggerRadius;
  const safeInner =
    typeof innerRadius === 'number' && Number.isFinite(innerRadius) && innerRadius >= 0
      ? Math.min(innerRadius, safeTrigger)
      : SPORE_TRAP_CONFIG.defaultInnerRadius;
  const safeEffect =
    typeof effectRadius === 'number' && Number.isFinite(effectRadius) && effectRadius > 0
      ? Math.max(effectRadius, safeInner)
      : Math.max(safeTrigger + 10, SPORE_TRAP_CONFIG.defaultEffectRadius);

  const safeWarning =
    typeof warningSec === 'number' && Number.isFinite(warningSec) && warningSec >= 0
      ? warningSec
      : typeof telegraphSec === 'number' && Number.isFinite(telegraphSec) && telegraphSec >= 0
        ? telegraphSec
        : SPORE_TRAP_CONFIG.defaultWarningSec;
  const safeActive =
    typeof activeSec === 'number' && Number.isFinite(activeSec) && activeSec > 0
      ? activeSec
      : typeof cloudSec === 'number' && Number.isFinite(cloudSec) && cloudSec > 0
        ? cloudSec
        : SPORE_TRAP_CONFIG.defaultActiveSec;
  const safeCooldown =
    typeof cooldownSec === 'number' && Number.isFinite(cooldownSec) && cooldownSec >= 0
      ? cooldownSec
      : SPORE_TRAP_CONFIG.defaultCooldownSec;

  const px = typeof x === 'number' && Number.isFinite(x) ? x : (col + 0.5) * TILE_SIZE;
  const py = typeof y === 'number' && Number.isFinite(y) ? y : (row + 0.5) * TILE_SIZE;

  return {
    id: id ?? `spore_${col}_${row}`,
    col,
    row,
    x: px,
    y: py,
    triggerRadius: safeTrigger,
    outerRadius: safeTrigger,
    innerRadius: safeInner,
    effectRadius: safeEffect,
    warningSec: safeWarning,
    activeSec: safeActive,
    cooldownSec: safeCooldown,
    empDisableSec:
      typeof empDisableSec === 'number' && Number.isFinite(empDisableSec) && empDisableSec > 0
        ? empDisableSec
        : SPORE_TRAP_CONFIG.defaultEmpDisableSec,
    sentryAlertRadius:
      typeof sentryAlertRadius === 'number' && Number.isFinite(sentryAlertRadius) && sentryAlertRadius >= 0
        ? sentryAlertRadius
        : SPORE_TRAP_CONFIG.defaultSentryAlertRadius,
    speedPenaltyMultiplier: clamp(
      typeof speedPenaltyMultiplier === 'number' && Number.isFinite(speedPenaltyMultiplier)
        ? speedPenaltyMultiplier
        : SPORE_TRAP_CONFIG.defaultSpeedPenaltyMultiplier,
      0.25,
      1
    ),
    lanternVisibilityScale: clamp(
      typeof lanternVisibilityScale === 'number' && Number.isFinite(lanternVisibilityScale)
        ? lanternVisibilityScale
        : SPORE_TRAP_CONFIG.defaultLanternVisibilityScale,
      0.3,
      1
    ),
    sneakSafe: Boolean(sneakSafe),
    sneakImmuneAll: Boolean(sneakImmuneAll),
    requireMovement: Boolean(requireMovement),
    purifiable: Boolean(purifiable),
    empImmune: Boolean(empImmune),
    permanentlyDisabled: Boolean(disabled),

    state: disabled ? SPORE_TRAP_STATES.DISABLED : SPORE_TRAP_STATES.DORMANT,
    preEmpState: null,
    empDisableTimer: 0,
    timer: 0,
    warningProgress: 0,
    activeProgress: 0,
    cooldownProgress: 0,
    isPurified: false,
    playerInside: false,
    animationTime: 0,
    particleTimer: 0,

    justTriggered: false,
    justErupted: false,
    justCooldown: false,
    justRecoveredFromEmp: false,
  };
}

export function resetSporeTrap(trap) {
  if (!trap) {
    return;
  }
  trap.state = trap.permanentlyDisabled ? SPORE_TRAP_STATES.DISABLED : SPORE_TRAP_STATES.DORMANT;
  trap.preEmpState = null;
  trap.empDisableTimer = 0;
  trap.timer = 0;
  trap.warningProgress = 0;
  trap.activeProgress = 0;
  trap.cooldownProgress = 0;
  trap.isPurified = false;
  trap.playerInside = false;
  trap.particleTimer = 0;
  trap.justTriggered = false;
  trap.justErupted = false;
  trap.justCooldown = false;
  trap.justRecoveredFromEmp = false;
}

export function disableSporeTrapPermanently(trap) {
  if (!trap) {
    return false;
  }
  trap.permanentlyDisabled = true;
  trap.state = SPORE_TRAP_STATES.DISABLED;
  trap.empDisableTimer = 0;
  trap.preEmpState = null;
  trap.timer = 0;
  trap.warningProgress = 0;
  trap.activeProgress = 0;
  trap.cooldownProgress = 0;
  trap.playerInside = false;
  return true;
}

export function applySporeTrapEmp(trap, durationSec = null) {
  if (!trap || trap.permanentlyDisabled || trap.empImmune) {
    return false;
  }
  const safeDuration =
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : trap.empDisableSec;
  if (safeDuration <= 0) {
    return false;
  }

  if (trap.state !== SPORE_TRAP_STATES.DISABLED) {
    trap.preEmpState =
      trap.state === SPORE_TRAP_STATES.COOLDOWN
        ? SPORE_TRAP_STATES.COOLDOWN
        : SPORE_TRAP_STATES.DORMANT;
  }
  trap.state = SPORE_TRAP_STATES.DISABLED;
  trap.empDisableTimer = Math.max(trap.empDisableTimer || 0, safeDuration);
  trap.timer = 0;
  trap.warningProgress = 0;
  trap.activeProgress = 0;
  trap.cooldownProgress = 0;
  trap.playerInside = false;
  trap.justRecoveredFromEmp = false;
  return true;
}

export function recoverSporeTrapFromEmp(trap) {
  if (!trap || trap.permanentlyDisabled || trap.state !== SPORE_TRAP_STATES.DISABLED) {
    return false;
  }
  const restored =
    trap.preEmpState === SPORE_TRAP_STATES.COOLDOWN
      ? SPORE_TRAP_STATES.COOLDOWN
      : SPORE_TRAP_STATES.DORMANT;

  trap.state = restored;
  trap.preEmpState = null;
  trap.empDisableTimer = 0;
  trap.timer = restored === SPORE_TRAP_STATES.COOLDOWN ? Math.min(1.5, trap.cooldownSec) : 0;
  trap.cooldownProgress = 0;
  trap.warningProgress = 0;
  trap.activeProgress = 0;
  trap.justRecoveredFromEmp = true;
  return true;
}

export function shouldTriggerSporeTrap(trap, player, tilemap = null) {
  if (!trap || !player || trap.state !== SPORE_TRAP_STATES.DORMANT || trap.isPurified) {
    return false;
  }
  const dx = player.x - trap.x;
  const dy = player.y - trap.y;
  const dist = Math.hypot(dx, dy);
  if (dist > trap.triggerRadius) {
    return false;
  }
  if (tilemap && !hasLineOfSight(trap.x, trap.y, player.x, player.y, tilemap)) {
    return false;
  }

  const speed = Math.hypot(player.vx ?? 0, player.vy ?? 0);
  const sneaking = Boolean(player.isSneaking);

  if (dist <= trap.innerRadius) {
    return !(trap.sneakImmuneAll && sneaking);
  }

  if (trap.sneakSafe && sneaking) {
    return false;
  }
  if (trap.requireMovement && speed < 8) {
    return false;
  }
  return true;
}

function alertNearbySentriesOnEruption(trap, sentries, tilemap) {
  if (!Array.isArray(sentries) || trap.sentryAlertRadius <= 0) {
    return;
  }
  for (let i = 0; i < sentries.length; i += 1) {
    const sentry = sentries[i];
    if (!sentry || sentry.state === SENTRY_STATES.DISABLED || sentry.canSeeTarget) {
      continue;
    }
    const dist = Math.hypot(sentry.x - trap.x, sentry.y - trap.y);
    if (dist <= trap.sentryAlertRadius) {
      triggerSentryInvestigation(sentry, trap, tilemap);
    }
  }
}

export function updateSporeTrap(trap, dt, worldState, particlePool = null) {
  if (!trap || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return;
  }

  trap.animationTime += dt;
  trap.justTriggered = false;
  trap.justErupted = false;
  trap.justCooldown = false;
  trap.justRecoveredFromEmp = false;
  trap.playerInside = false;

  const player = worldState?.player ?? null;
  const tilemap = worldState?.tilemap ?? null;
  const sentries = worldState?.sentries ?? null;
  const beams = worldState?.beams ?? null;

  trap.isPurified = isTrapIlluminatedByBeams(trap, beams);

  if (trap.state === SPORE_TRAP_STATES.DISABLED) {
    if (!trap.permanentlyDisabled && trap.empDisableTimer > 0) {
      trap.empDisableTimer = Math.max(0, trap.empDisableTimer - dt);
      if (trap.empDisableTimer === 0) {
        recoverSporeTrapFromEmp(trap);
      }
    }
    return;
  }

  if (trap.state === SPORE_TRAP_STATES.DORMANT) {
    if (shouldTriggerSporeTrap(trap, player, tilemap)) {
      if (trap.warningSec <= 0) {
        trap.state = SPORE_TRAP_STATES.ACTIVE;
        trap.timer = trap.activeSec;
        trap.activeProgress = 0;
        trap.justErupted = true;
        alertNearbySentriesOnEruption(trap, sentries, tilemap);
      } else {
        trap.state = SPORE_TRAP_STATES.WARNING;
        trap.timer = trap.warningSec;
        trap.warningProgress = 0;
        trap.justTriggered = true;
      }
    }
    return;
  }

  if (trap.state === SPORE_TRAP_STATES.WARNING) {
    if (trap.isPurified) {
      trap.state = SPORE_TRAP_STATES.DORMANT;
      trap.timer = 0;
      trap.warningProgress = 0;
      return;
    }

    trap.timer = Math.max(0, trap.timer - dt);
    trap.warningProgress =
      trap.warningSec > 0 ? clamp(1 - trap.timer / trap.warningSec, 0, 1) : 1;

    if (particlePool) {
      trap.particleTimer += dt;
      if (trap.particleTimer >= 0.16) {
        trap.particleTimer = 0;
        particlePool.emitSpore(trap.x, trap.y - 4, '#ffaa44');
      }
    }

    if (trap.timer === 0) {
      trap.state = SPORE_TRAP_STATES.ACTIVE;
      trap.timer = trap.activeSec;
      trap.warningProgress = 0;
      trap.activeProgress = 0;
      trap.particleTimer = 0;
      trap.justErupted = true;
      alertNearbySentriesOnEruption(trap, sentries, tilemap);

      if (particlePool) {
        for (let k = 0; k < 6; k += 1) {
          const ang = (k / 6) * Math.PI * 2;
          particlePool.emitSpore(
            trap.x + Math.cos(ang) * 14,
            trap.y + Math.sin(ang) * 14,
            k % 2 === 0 ? '#c4dc48' : '#f5b642'
          );
        }
      }
    }
    return;
  }

  if (trap.state === SPORE_TRAP_STATES.ACTIVE) {
    trap.timer = Math.max(0, trap.timer - dt);
    trap.activeProgress =
      trap.activeSec > 0 ? clamp(1 - trap.timer / trap.activeSec, 0, 1) : 1;

    if (particlePool) {
      trap.particleTimer += dt;
      if (trap.particleTimer >= 0.12) {
        trap.particleTimer = 0;
        const a = trap.animationTime * 4.3;
        const r = Math.min(trap.effectRadius * 0.65, 10 + trap.activeProgress * 34);
        particlePool.emitSpore(
          trap.x + Math.cos(a) * r,
          trap.y + Math.sin(a) * r,
          '#b7d94a'
        );
      }
    }

    if (player) {
      const dist = Math.hypot(player.x - trap.x, player.y - trap.y);
      if (
        dist <= trap.effectRadius &&
        (!tilemap || hasLineOfSight(trap.x, trap.y, player.x, player.y, tilemap))
      ) {
        trap.playerInside = true;
      }
    }

    if (trap.timer === 0) {
      trap.activeProgress = 0;
      if (trap.cooldownSec > 0) {
        trap.state = SPORE_TRAP_STATES.COOLDOWN;
        trap.timer = trap.cooldownSec;
        trap.cooldownProgress = 0;
      } else {
        trap.state = SPORE_TRAP_STATES.DORMANT;
        trap.timer = 0;
      }
      trap.justCooldown = true;
    }
    return;
  }

  if (trap.state === SPORE_TRAP_STATES.COOLDOWN) {
    trap.timer = Math.max(0, trap.timer - dt);
    trap.cooldownProgress =
      trap.cooldownSec > 0 ? clamp(1 - trap.timer / trap.cooldownSec, 0, 1) : 1;
    if (trap.timer === 0) {
      trap.state = SPORE_TRAP_STATES.DORMANT;
      trap.cooldownProgress = 0;
    }
  }
}

const _trapUpdateResult = {
  triggeredCount: 0,
  eruptedCount: 0,
  recoveredCount: 0,
  playerInCloud: false,
};

export function updateSporeTraps(worldState, dt, particlePool = null) {
  _trapUpdateResult.triggeredCount = 0;
  _trapUpdateResult.eruptedCount = 0;
  _trapUpdateResult.recoveredCount = 0;
  _trapUpdateResult.playerInCloud = false;

  if (!worldState || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return _trapUpdateResult;
  }

  const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
  const player = worldState.player ?? null;

  let minSpeedPenalty = 1;
  let minVisibilityScale = 1;

  for (let i = 0; i < traps.length; i += 1) {
    const trap = traps[i];
    if (!trap) {
      continue;
    }
    updateSporeTrap(trap, dt, worldState, particlePool);
    if (trap.justTriggered) {
      _trapUpdateResult.triggeredCount += 1;
    }
    if (trap.justErupted) {
      _trapUpdateResult.eruptedCount += 1;
    }
    if (trap.justRecoveredFromEmp) {
      _trapUpdateResult.recoveredCount += 1;
    }
    if (trap.playerInside) {
      _trapUpdateResult.playerInCloud = true;
      minSpeedPenalty = Math.min(minSpeedPenalty, trap.speedPenaltyMultiplier);
      minVisibilityScale = Math.min(minVisibilityScale, trap.lanternVisibilityScale);
    }
  }

  if (player) {
    if (_trapUpdateResult.playerInCloud) {
      player.sporeEffectTimer = SPORE_TRAP_CONFIG.effectLingerSec;
      player.sporeSpeedMultiplier = minSpeedPenalty;
      player.sporeVisibilityFactor = minVisibilityScale;
      player.sporeExposure = clamp(
        (player.sporeExposure || 0) + SPORE_TRAP_CONFIG.exposureFillRate * dt,
        0,
        1
      );
    } else {
      if ((player.sporeEffectTimer ?? 0) > 0) {
        player.sporeEffectTimer = Math.max(0, player.sporeEffectTimer - dt);
        const lingerRatio =
          SPORE_TRAP_CONFIG.effectLingerSec > 0
            ? player.sporeEffectTimer / SPORE_TRAP_CONFIG.effectLingerSec
            : 0;
        // Smoothly expire movement and visibility penalties without altering player.lanternBright.
        player.sporeSpeedMultiplier = 1 - (1 - player.sporeSpeedMultiplier) * lingerRatio;
        player.sporeVisibilityFactor = 1 - (1 - player.sporeVisibilityFactor) * lingerRatio;
        if (player.sporeEffectTimer === 0) {
          player.sporeSpeedMultiplier = 1;
          player.sporeVisibilityFactor = 1;
        }
      } else {
        player.sporeSpeedMultiplier = 1;
        player.sporeVisibilityFactor = 1;
      }

      if ((player.sporeExposure ?? 0) > 0) {
        player.sporeExposure = Math.max(
          0,
          player.sporeExposure - SPORE_TRAP_CONFIG.exposureDecayRate * dt
        );
      }
    }
  }

  return _trapUpdateResult;
}
