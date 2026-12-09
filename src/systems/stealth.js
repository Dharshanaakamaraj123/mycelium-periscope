/**
 * Sentry line-of-sight detection, stealth modifiers, alert escalation, and capture handling.
 * Tier 3 module — Phase 14 implementation.
 */

import { SENTRY_CONFIG, STEALTH_CONFIG } from '../config.js';
import { clamp } from '../core/math.js';
import {
  isPointInSentryVision,
  SENTRY_ALERT_LEVELS,
  SENTRY_STATES,
  triggerSentryInvestigation,
} from '../entities/sentry.js';

function resolveStealthConfig(level) {
  const overrides = level?.stealth;
  if (!overrides || typeof overrides !== 'object') {
    return STEALTH_CONFIG;
  }
  return {
    sneakRangeMultiplier: overrides.sneakRangeMultiplier ?? STEALTH_CONFIG.sneakRangeMultiplier,
    sneakRateMultiplier: overrides.sneakRateMultiplier ?? STEALTH_CONFIG.sneakRateMultiplier,
    lanternBrightRangeMultiplier:
      overrides.lanternBrightRangeMultiplier ?? STEALTH_CONFIG.lanternBrightRangeMultiplier,
    lanternBrightRateMultiplier:
      overrides.lanternBrightRateMultiplier ?? STEALTH_CONFIG.lanternBrightRateMultiplier,
    decayRate: overrides.decayRate ?? STEALTH_CONFIG.decayRate,
    suspicionThreshold: overrides.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold,
    alertThreshold: overrides.alertThreshold ?? STEALTH_CONFIG.alertThreshold,
    alertSpeedFactor: overrides.alertSpeedFactor ?? STEALTH_CONFIG.alertSpeedFactor,
    captureDistance: overrides.captureDistance ?? STEALTH_CONFIG.captureDistance,
  };
}

export function createStealthState(level = null) {
  const cfg = resolveStealthConfig(level);
  return {
    detection: 0,
    activeSightings: 0,
    highestAlertLevel: SENTRY_ALERT_LEVELS.CALM,
    captured: false,
    capturedBy: null,
    captureReason: '',
    lastSeenX: null,
    lastSeenY: null,
    suspicionThreshold: cfg.suspicionThreshold,
    alertThreshold: cfg.alertThreshold,
    pulseTimer: 0,
  };
}

export function resetStealthState(stealth, level = null) {
  if (!stealth) {
    return createStealthState(level);
  }
  const cfg = resolveStealthConfig(level);
  stealth.detection = 0;
  stealth.activeSightings = 0;
  stealth.highestAlertLevel = SENTRY_ALERT_LEVELS.CALM;
  stealth.captured = false;
  stealth.capturedBy = null;
  stealth.captureReason = '';
  stealth.lastSeenX = null;
  stealth.lastSeenY = null;
  stealth.suspicionThreshold = cfg.suspicionThreshold;
  stealth.alertThreshold = cfg.alertThreshold;
  stealth.pulseTimer = 0;
  return stealth;
}

export function getEffectiveVisionRange(sentry, player, cfg = STEALTH_CONFIG) {
  let range = sentry.viewRange;
  const vis = clamp(player?.sporeVisibilityFactor ?? 1, 0.3, 1);

  if (player?.isSneaking) {
    range *= cfg.sneakRangeMultiplier;
  }
  if (player?.lanternBright) {
    // Spore haze partially dampens bright lantern beam reach without altering player.lanternBright.
    const lanternBoost = 1 + (cfg.lanternBrightRangeMultiplier - 1) * vis;
    range *= lanternBoost;
  }
  if (vis < 1) {
    range *= 0.86 + 0.14 * vis;
  }
  return Math.max(0, range);
}

export function computeDetectionRate(sentry, player, dist, effectiveRange, cfg = STEALTH_CONFIG) {
  const baseDetectTime = Math.max(0.25, sentry.detectTime || SENTRY_CONFIG.defaultDetectTime);
  const baseRate = 1 / baseDetectTime;
  const normalizedDist = effectiveRange > 1e-4 ? clamp(dist / effectiveRange, 0, 1) : 0;
  const proximityFactor = 0.55 + 0.75 * (1 - normalizedDist);

  let rate = baseRate * proximityFactor;
  if (player?.isSneaking) {
    rate *= cfg.sneakRateMultiplier;
  }
  if (player?.lanternBright) {
    rate *= cfg.lanternBrightRateMultiplier;
  }
  return rate;
}

export function updateStealthSystem(worldState, dt) {
  if (!worldState || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return null;
  }

  const player = worldState.player;
  const tilemap = worldState.tilemap ?? null;
  const sentries = Array.isArray(worldState.sentries) ? worldState.sentries : [];
  if (!worldState.stealth) {
    worldState.stealth = createStealthState(worldState.level);
  }

  const stealth = worldState.stealth;
  const cfg = resolveStealthConfig(worldState.level);
  stealth.suspicionThreshold = cfg.suspicionThreshold;
  stealth.alertThreshold = cfg.alertThreshold;

  if (!player || stealth.captured) {
    return stealth;
  }

  const prevAlert = stealth.highestAlertLevel;
  let activeSightings = 0;
  let peakDetection = 0;
  let highestAlert = SENTRY_ALERT_LEVELS.CALM;
  let capturingSentry = null;

  for (let i = 0; i < sentries.length; i += 1) {
    const sentry = sentries[i];
    if (!sentry) {
      continue;
    }

    if (sentry.state === SENTRY_STATES.DISABLED) {
      sentry.detection = 0;
      sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
      sentry.lastKnownTarget = null;
      sentry.canSeeTarget = false;
      continue;
    }

    const effectiveRange = getEffectiveVisionRange(sentry, player, cfg);
    const seesPlayer = isPointInSentryVision(sentry, player.x, player.y, tilemap, effectiveRange);
    sentry.canSeeTarget = seesPlayer;

    if (seesPlayer) {
      activeSightings += 1;
      const dist = Math.hypot(player.x - sentry.x, player.y - sentry.y);
      const rate = computeDetectionRate(sentry, player, dist, effectiveRange, cfg);
      sentry.detection = clamp((sentry.detection || 0) + rate * dt, 0, 1);

      if (!sentry.lastKnownTarget) {
        sentry.lastKnownTarget = { x: player.x, y: player.y };
      } else {
        sentry.lastKnownTarget.x = player.x;
        sentry.lastKnownTarget.y = player.y;
      }
      stealth.lastSeenX = player.x;
      stealth.lastSeenY = player.y;

      // Investigate last known position as soon as detection begins building.
      if (sentry.detection >= 0.05) {
        triggerSentryInvestigation(sentry, sentry.lastKnownTarget, tilemap);
      }

      if (
        sentry.detection >= 1 ||
        (sentry.detection >= cfg.alertThreshold && dist <= cfg.captureDistance)
      ) {
        capturingSentry = sentry;
      }
    } else {
      sentry.detection = Math.max(0, (sentry.detection || 0) - cfg.decayRate * dt);
    }

    if (sentry.detection >= cfg.alertThreshold) {
      sentry.alertLevel = SENTRY_ALERT_LEVELS.ALERT;
    } else if (
      sentry.detection >= cfg.suspicionThreshold ||
      sentry.state === SENTRY_STATES.INVESTIGATE
    ) {
      sentry.alertLevel = SENTRY_ALERT_LEVELS.SUSPICIOUS;
    } else {
      sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
    }

    if (sentry.detection > peakDetection) {
      peakDetection = sentry.detection;
    }
    if (sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT) {
      highestAlert = SENTRY_ALERT_LEVELS.ALERT;
    } else if (
      sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS &&
      highestAlert === SENTRY_ALERT_LEVELS.CALM
    ) {
      highestAlert = SENTRY_ALERT_LEVELS.SUSPICIOUS;
    }
  }

  stealth.detection = peakDetection;
  stealth.activeSightings = activeSightings;
  stealth.highestAlertLevel = highestAlert;

  if (peakDetection > 0) {
    stealth.pulseTimer += dt * STEALTH_CONFIG.alertPulseRate;
  } else {
    stealth.pulseTimer = 0;
  }

  if (capturingSentry) {
    stealth.detection = 1;
    stealth.captured = true;
    stealth.capturedBy = capturingSentry.id ?? 'sentry';
    stealth.captureReason = 'Spotted and intercepted by a Spore-Watcher Sentry.';
  }

  stealth.justEnteredSuspicion =
    prevAlert === SENTRY_ALERT_LEVELS.CALM && highestAlert === SENTRY_ALERT_LEVELS.SUSPICIOUS;
  stealth.justEnteredAlert =
    prevAlert !== SENTRY_ALERT_LEVELS.ALERT && highestAlert === SENTRY_ALERT_LEVELS.ALERT;

  return stealth;
}
