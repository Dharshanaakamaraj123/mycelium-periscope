/**
 * EMP pulse activation, cooldown lifecycle, EMP pylon triggers, shockwave propagation,
 * Sentry EMP disabling, and Prism lock timers.
 * Tier 3 module — Phase 15 implementation.
 */

import { EMP_CONFIG, TILE_TYPES } from '../config.js';
import { clamp } from '../core/math.js';
import { EMP_PYLON_MODES } from '../entities/empPylon.js';
import { applySentryEmp, hasLineOfSight, SENTRY_STATES } from '../entities/sentry.js';
import { applySporeTrapEmp } from '../entities/sporeTrap.js';

const MAX_ACTIVE_PULSES = 12;

function resolvePlayerEmpConfig(level) {
  const cfg = level?.emp;
  return {
    enabled: cfg?.enabled !== false,
    cooldownDuration:
      typeof cfg?.cooldownSec === 'number' && cfg.cooldownSec > 0
        ? cfg.cooldownSec
        : EMP_CONFIG.playerCooldownSec,
    pulseRadius:
      typeof cfg?.pulseRadius === 'number' && cfg.pulseRadius > 0
        ? cfg.pulseRadius
        : EMP_CONFIG.playerPulseRadius,
    sentryDisableSec:
      typeof cfg?.sentryDisableSec === 'number' && cfg.sentryDisableSec >= 0
        ? cfg.sentryDisableSec
        : EMP_CONFIG.playerSentryDisableSec,
    prismLockSec:
      typeof cfg?.prismLockSec === 'number' && cfg.prismLockSec >= 0
        ? cfg.prismLockSec
        : EMP_CONFIG.playerPrismLockSec,
  };
}

export function createEmpState(level = null) {
  const cfg = resolvePlayerEmpConfig(level);
  const pulses = [];
  for (let i = 0; i < MAX_ACTIVE_PULSES; i += 1) {
    pulses.push({
      active: false,
      x: 0,
      y: 0,
      radius: 0,
      maxRadius: 0,
      alpha: 0,
      fadeTimer: 0,
      source: 'player',
    });
  }
  return {
    enabled: cfg.enabled,
    cooldownRemaining: 0,
    cooldownDuration: cfg.cooldownDuration,
    pulseRadius: cfg.pulseRadius,
    sentryDisableSec: cfg.sentryDisableSec,
    prismLockSec: cfg.prismLockSec,
    pulses,
    justActivated: false,
    justDischargedPylons: 0,
  lastPulseSentriesDisabled: 0,
    lastPulsePrismsLocked: 0,
    lastPulseTrapsDisabled: 0,
  };
}

export function resetEmpState(emp, level = null) {
  if (!emp) {
    return createEmpState(level);
  }
  const cfg = resolvePlayerEmpConfig(level);
  emp.enabled = cfg.enabled;
  emp.cooldownRemaining = 0;
  emp.cooldownDuration = cfg.cooldownDuration;
  emp.pulseRadius = cfg.pulseRadius;
  emp.sentryDisableSec = cfg.sentryDisableSec;
  emp.prismLockSec = cfg.prismLockSec;
  emp.justActivated = false;
  emp.justDischargedPylons = 0;
  emp.lastPulseSentriesDisabled = 0;
  emp.lastPulsePrismsLocked = 0;
  emp.lastPulseTrapsDisabled = 0;
  for (let i = 0; i < emp.pulses.length; i += 1) {
    emp.pulses[i].active = false;
    emp.pulses[i].alpha = 0;
    emp.pulses[i].radius = 0;
  }
  return emp;
}

export function isEmpShielded(originX, originY, targetX, targetY, tilemap = null) {
  if (!tilemap) {
    return false;
  }
  const tilePos = tilemap.worldToTile(targetX, targetY);
  if (tilemap.getTile(tilePos.col, tilePos.row) === TILE_TYPES.SHIELDED_FLOOR) {
    return true;
  }
  return !hasLineOfSight(originX, originY, targetX, targetY, tilemap);
}

function spawnEmpPulseVisual(empState, x, y, maxRadius, source) {
  if (!empState || !Array.isArray(empState.pulses)) {
    return;
  }
  let slot = null;
  for (let i = 0; i < empState.pulses.length; i += 1) {
    if (!empState.pulses[i].active) {
      slot = empState.pulses[i];
      break;
    }
  }
  if (!slot) {
    slot = empState.pulses[0];
  }
  if (!slot) {
    return;
  }
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.radius = 8;
  slot.maxRadius = Math.max(12, maxRadius);
  slot.alpha = 1;
  slot.fadeTimer = EMP_CONFIG.pulseFadeSec;
  slot.source = source;
}

export function triggerEmpPulse(
  worldState,
  {
    x,
    y,
    maxRadius = EMP_CONFIG.playerPulseRadius,
    sentryDisableSec = EMP_CONFIG.playerSentryDisableSec,
    sporeDisableSec = null,
    prismLockSec = 0,
    disruptsUnlatchedBeams = false,
    respectsShielding = false,
    source = 'player',
  } = {}
) {
  const result = {
    sentriesDisabled: 0,
    trapsDisabled: 0,
    prismsLocked: 0,
    receptorsDisrupted: 0,
  };
  if (!worldState || !Number.isFinite(x) || !Number.isFinite(y) || maxRadius <= 0) {
    return result;
  }

  if (!worldState.emp) {
    worldState.emp = createEmpState(worldState.level);
  }

  const tilemap = worldState.tilemap ?? null;
  const sentries = Array.isArray(worldState.sentries) ? worldState.sentries : [];
  const sporeTraps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
  const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
  const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];

  spawnEmpPulseVisual(worldState.emp, x, y, maxRadius, source);

  if (sentryDisableSec > 0) {
    for (let i = 0; i < sentries.length; i += 1) {
      const sentry = sentries[i];
      if (!sentry || sentry.permanentlyDisabled) {
        continue;
      }
      // Allow refreshing stun timer if already EMP-disabled, or disable active AI states.
      if (sentry.state === SENTRY_STATES.DISABLED && sentry.empDisableTimer <= 0) {
        continue;
      }
      const dist = Math.hypot(sentry.x - x, sentry.y - y);
      if (dist > maxRadius) {
        continue;
      }
      if (respectsShielding && isEmpShielded(x, y, sentry.x, sentry.y, tilemap)) {
        continue;
      }
      if (applySentryEmp(sentry, sentryDisableSec)) {
        result.sentriesDisabled += 1;
      }
    }
  }

  if (prismLockSec > 0) {
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      if (!prism || prism.rotatable === false) {
        continue;
      }
      const dist = Math.hypot(prism.x - x, prism.y - y);
      if (dist > maxRadius) {
        continue;
      }
      if (respectsShielding && isEmpShielded(x, y, prism.x, prism.y, tilemap)) {
        continue;
      }
      prism.empLockTimer = Math.max(prism.empLockTimer || 0, prismLockSec);
      prism.interactFlash = 1;
      result.prismsLocked += 1;
    }
  }

  if (disruptsUnlatchedBeams) {
    for (let i = 0; i < receptors.length; i += 1) {
      const rec = receptors[i];
      if (!rec || rec.latched || rec.latchedLocked) {
        continue;
      }
      const dist = Math.hypot(rec.x - x, rec.y - y);
      if (dist > maxRadius) {
        continue;
      }
      rec.charge = 0;
      rec.active = false;
      result.receptorsDisrupted += 1;
      worldState.beamsDirty = true;
    }
  }

  if (sentryDisableSec > 0 || (sporeDisableSec !== null && sporeDisableSec > 0)) {
    const trapDurationOverride =
      typeof sporeDisableSec === 'number' && Number.isFinite(sporeDisableSec) && sporeDisableSec > 0
        ? sporeDisableSec
        : null;
    for (let i = 0; i < sporeTraps.length; i += 1) {
      const trap = sporeTraps[i];
      if (!trap || trap.permanentlyDisabled || trap.empImmune) {
        continue;
      }
      const dist = Math.hypot(trap.x - x, trap.y - y);
      if (dist > maxRadius) {
        continue;
      }
      if (respectsShielding && isEmpShielded(x, y, trap.x, trap.y, tilemap)) {
        continue;
      }
      if (applySporeTrapEmp(trap, trapDurationOverride ?? trap.empDisableSec)) {
        result.trapsDisabled += 1;
      }
    }
  }

  worldState.emp.lastPulseSentriesDisabled = result.sentriesDisabled;
  worldState.emp.lastPulsePrismsLocked = result.prismsLocked;
  worldState.emp.lastPulseTrapsDisabled = result.trapsDisabled;
  return result;
}

export function activatePlayerEmp(worldState) {
  if (!worldState?.player) {
    return false;
  }
  if (!worldState.emp) {
    worldState.emp = createEmpState(worldState.level);
  }
  const emp = worldState.emp;
  if (!emp.enabled || emp.cooldownRemaining > 0) {
    return false;
  }

  emp.cooldownRemaining = emp.cooldownDuration;
  emp.justActivated = true;
  triggerEmpPulse(worldState, {
    x: worldState.player.x,
    y: worldState.player.y,
    maxRadius: emp.pulseRadius,
    sentryDisableSec: emp.sentryDisableSec,
    prismLockSec: emp.prismLockSec,
    disruptsUnlatchedBeams: false,
    respectsShielding: false,
    source: 'player',
  });
  return true;
}

function areRequiredReceptorsActive(requiredIds, receptors) {
  if (!Array.isArray(requiredIds) || requiredIds.length === 0) {
    return false;
  }
  for (let i = 0; i < requiredIds.length; i += 1) {
    const id = requiredIds[i];
    let matched = false;
    for (let j = 0; j < receptors.length; j += 1) {
      if (receptors[j].id === id && receptors[j].active) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return false;
    }
  }
  return true;
}

function firePylonPulse(worldState, pylon) {
  pylon.isWarning = false;
  pylon.warningTimer = 0;
  pylon.warningProgress = 0;
  pylon.shockwaveRadius = 8;
  pylon.shockwaveAlpha = 1;
  pylon.pulseCount += 1;
  worldState.emp.justDischargedPylons += 1;

  triggerEmpPulse(worldState, {
    x: pylon.x,
    y: pylon.y,
    maxRadius: pylon.radius,
    sentryDisableSec: pylon.sentryDisableSec,
    prismLockSec: pylon.lockSec,
    disruptsUnlatchedBeams: pylon.disruptsUnlatchedBeams,
    respectsShielding: pylon.respectsShielding,
    source: 'pylon',
  });
}

function updateEmpPylons(worldState, dt) {
  const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
  if (pylons.length === 0) {
    return;
  }
  const player = worldState.player;
  const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];

  for (let i = 0; i < pylons.length; i += 1) {
    const pylon = pylons[i];
    if (!pylon) {
      continue;
    }
    pylon.animationTime += dt;

    if (pylon.shockwaveAlpha > 0) {
      pylon.shockwaveRadius += EMP_CONFIG.pulseExpandSpeed * dt;
      if (pylon.shockwaveRadius >= pylon.radius) {
        pylon.shockwaveRadius = pylon.radius;
        pylon.shockwaveAlpha = Math.max(0, pylon.shockwaveAlpha - dt / EMP_CONFIG.pulseFadeSec);
      }
    }

    if (!pylon.active) {
      pylon.isWarning = false;
      pylon.warningProgress = 0;
      continue;
    }

    if (pylon.mode === EMP_PYLON_MODES.CYCLE) {
      pylon.timer += dt;
      const remaining = pylon.cycleSec - pylon.timer;
      if (pylon.warningSec > 0 && remaining <= pylon.warningSec && remaining > 0) {
        pylon.isWarning = true;
        pylon.warningProgress = clamp(1 - remaining / pylon.warningSec, 0, 1);
      } else {
        pylon.isWarning = false;
        pylon.warningProgress = 0;
      }
      if (pylon.timer >= pylon.cycleSec) {
        pylon.timer -= pylon.cycleSec;
        firePylonPulse(worldState, pylon);
      }
    } else if (pylon.mode === EMP_PYLON_MODES.PROXIMITY) {
      if (pylon.timer > 0) {
        pylon.timer = Math.max(0, pylon.timer - dt);
      }
      const inRange =
        player && Math.hypot(player.x - pylon.x, player.y - pylon.y) <= pylon.triggerRadius;

      if (pylon.timer <= 0 && (inRange || pylon.isWarning)) {
        if (pylon.warningSec <= 0) {
          pylon.timer = pylon.cooldownSec;
          firePylonPulse(worldState, pylon);
        } else {
          pylon.isWarning = true;
          pylon.warningTimer += dt;
          pylon.warningProgress = clamp(pylon.warningTimer / pylon.warningSec, 0, 1);
          if (pylon.warningTimer >= pylon.warningSec) {
            pylon.timer = pylon.cooldownSec;
            firePylonPulse(worldState, pylon);
          }
        }
      }
    } else if (pylon.mode === EMP_PYLON_MODES.RECEPTOR) {
      if (pylon.timer > 0) {
        pylon.timer = Math.max(0, pylon.timer - dt);
      }
      const conditionMet = areRequiredReceptorsActive(pylon.requiredReceptors, receptors);
      if (pylon.timer <= 0 && (conditionMet || pylon.isWarning)) {
        if (pylon.warningSec <= 0) {
          pylon.timer = pylon.cooldownSec;
          firePylonPulse(worldState, pylon);
        } else {
          pylon.isWarning = true;
          pylon.warningTimer += dt;
          pylon.warningProgress = clamp(pylon.warningTimer / pylon.warningSec, 0, 1);
          if (pylon.warningTimer >= pylon.warningSec) {
            pylon.timer = pylon.cooldownSec;
            firePylonPulse(worldState, pylon);
          }
        }
      }
    }
  }
}

export function updateEmpSystem(worldState, dt, input = null) {
  if (!worldState || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return null;
  }

  if (!worldState.emp) {
    worldState.emp = createEmpState(worldState.level);
  }
  const emp = worldState.emp;
  emp.justActivated = false;
  emp.justDischargedPylons = 0;

  if (emp.cooldownRemaining > 0) {
    emp.cooldownRemaining = Math.max(0, emp.cooldownRemaining - dt);
  }

  // Decay prism EMP locks cleanly alongside the EMP system clock.
  const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
  for (let i = 0; i < prisms.length; i += 1) {
    if (prisms[i].empLockTimer > 0) {
      prisms[i].empLockTimer = Math.max(0, prisms[i].empLockTimer - dt);
    }
  }

  if (input && typeof input.wasPressed === 'function' && input.wasPressed('EMP_PULSE')) {
    activatePlayerEmp(worldState);
  }

  updateEmpPylons(worldState, dt);

  // Advance expanding pulse ring visuals
  for (let i = 0; i < emp.pulses.length; i += 1) {
    const pulse = emp.pulses[i];
    if (!pulse.active) {
      continue;
    }
    if (pulse.radius < pulse.maxRadius) {
      pulse.radius = Math.min(pulse.maxRadius, pulse.radius + EMP_CONFIG.pulseExpandSpeed * dt);
      const progress = pulse.radius / pulse.maxRadius;
      pulse.alpha = clamp(1 - progress * 0.45, 0.25, 1);
    } else {
      pulse.fadeTimer -= dt;
      pulse.alpha = clamp(pulse.fadeTimer / EMP_CONFIG.pulseFadeSec, 0, 1) * 0.55;
      if (pulse.fadeTimer <= 0) {
        pulse.active = false;
        pulse.alpha = 0;
      }
    }
  }

  return emp;
}
