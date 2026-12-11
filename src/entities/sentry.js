/**
 * Spore-Watcher Sentry AI entity: PATROL, INVESTIGATE, RETURN, and DISABLED states,
 * waypoint navigation, Tilemap obstacle-aware movement, and wall-occluded vision cones.
 * Tier 2 module — Phase 13 implementation (Phase 14 adds stealth gauge & alert consequences).
 */

import { SENTRY_CONFIG, STEALTH_CONFIG, TILE_SIZE } from '../config.js';
import { clamp, shortestAngleDiff } from '../core/math.js';

const LINE_OF_SIGHT_RAY_OUT = { x: 0, y: 0, t: 0 };

export const SENTRY_STATES = Object.freeze({
  PATROL: 'PATROL',
  INVESTIGATE: 'INVESTIGATE',
  RETURN: 'RETURN',
  DISABLED: 'DISABLED',
});

export const SENTRY_ALERT_LEVELS = Object.freeze({
  CALM: 'CALM',
  SUSPICIOUS: 'SUSPICIOUS',
  ALERT: 'ALERT',
});

function normalizeWaypoint(wp, tileSize = TILE_SIZE) {
  const hasPixels = typeof wp?.x === 'number' && typeof wp?.y === 'number';
  const x = hasPixels ? wp.x : ((wp?.col ?? 0) + 0.5) * tileSize;
  const y = hasPixels ? wp.y : ((wp?.row ?? 0) + 0.5) * tileSize;
  return {
    x,
    y,
    col: typeof wp?.col === 'number' ? wp.col : Math.floor(x / tileSize),
    row: typeof wp?.row === 'number' ? wp.row : Math.floor(y / tileSize),
    waitSec: typeof wp?.waitSec === 'number' && wp.waitSec >= 0 ? wp.waitSec : null,
    facingAngle: typeof wp?.facingAngle === 'number' && Number.isFinite(wp.facingAngle) ? wp.facingAngle : null,
  };
}

function castSolidRay(ox, oy, angle, maxDist, tilemap, out = { x: ox, y: oy, t: maxDist }) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  if (!tilemap) {
    out.x = ox + dx * maxDist;
    out.y = oy + dy * maxDist;
    out.t = maxDist;
    return out;
  }

  const ts = tilemap.tileSize;
  let col = Math.floor(ox / ts);
  let row = Math.floor(oy / ts);

  if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
    out.x = ox;
    out.y = oy;
    out.t = 0;
    return out;
  }

  const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
  const stepY = dy > 1e-9 ? 1 : dy < -1e-9 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(ts / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(ts / dy) : Infinity;

  let tMaxX = Infinity;
  if (stepX > 0) tMaxX = ((col + 1) * ts - ox) / dx;
  else if (stepX < 0) tMaxX = (col * ts - ox) / dx;

  let tMaxY = Infinity;
  if (stepY > 0) tMaxY = ((row + 1) * ts - oy) / dy;
  else if (stepY < 0) tMaxY = (row * ts - oy) / dy;

  const maxSteps = tilemap.cols + tilemap.rows + 4;
  let t = 0;

  for (let step = 0; step < maxSteps; step += 1) {
    if (Math.abs(tMaxX - tMaxY) <= 1e-7) {
      t = tMaxX;
      if (t >= maxDist) break;
      const bX = !tilemap.isInBounds(col + stepX, row) || tilemap.isTileSolid(col + stepX, row);
      const bY = !tilemap.isInBounds(col, row + stepY) || tilemap.isTileSolid(col, row + stepY);
      const bD = !tilemap.isInBounds(col + stepX, row + stepY) || tilemap.isTileSolid(col + stepX, row + stepY);
      if (bX || bY || bD) {
        out.x = ox + dx * t;
        out.y = oy + dy * t;
        out.t = t;
        return out;
      }
      col += stepX;
      row += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      t = tMaxX;
      if (t >= maxDist) break;
      col += stepX;
      tMaxX += tDeltaX;
      if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
        out.x = ox + dx * t;
        out.y = oy + dy * t;
        out.t = t;
        return out;
      }
    } else {
      t = tMaxY;
      if (t >= maxDist) break;
      row += stepY;
      tMaxY += tDeltaY;
      if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
        out.x = ox + dx * t;
        out.y = oy + dy * t;
        out.t = t;
        return out;
      }
    }
  }

  out.x = ox + dx * maxDist;
  out.y = oy + dy * maxDist;
  out.t = maxDist;
  return out;
}

export function createSentry({
  id,
  waypoints = [],
  speed = SENTRY_CONFIG.defaultSpeed,
  fovDeg = SENTRY_CONFIG.defaultFovDeg,
  viewRange = SENTRY_CONFIG.defaultViewRange,
  detectTime = SENTRY_CONFIG.defaultDetectTime,
  waitSec = SENTRY_CONFIG.defaultWaitSec,
  turnSpeed = SENTRY_CONFIG.turnSpeed,
  loopMode = 'loop',
  initialFacing = 0,
  disabled = false,
} = {}) {
  const normalizedWaypoints = Array.isArray(waypoints)
    ? waypoints.map((wp) => normalizeWaypoint(wp))
    : [];

  const start = normalizedWaypoints[0] ?? { x: 0, y: 0, facingAngle: null };
  let startAngle = typeof initialFacing === 'number' && Number.isFinite(initialFacing) ? initialFacing : 0;
  if (normalizedWaypoints.length > 1) {
    startAngle = Math.atan2(normalizedWaypoints[1].y - start.y, normalizedWaypoints[1].x - start.x);
  } else if (start.facingAngle !== null) {
    startAngle = start.facingAngle;
  }

  const rayCount = SENTRY_CONFIG.visionRayCount;
  const visionPoly = Array.from({ length: rayCount + 2 }, () => ({ x: start.x, y: start.y }));

  return {
    id: id ?? 'sentry',
    waypoints: normalizedWaypoints,
    loopMode: loopMode === 'pingpong' ? 'pingpong' : 'loop',
    speed: typeof speed === 'number' && speed >= 0 ? speed : SENTRY_CONFIG.defaultSpeed,
    fovDeg: clamp(typeof fovDeg === 'number' ? fovDeg : SENTRY_CONFIG.defaultFovDeg, 10, 360),
    viewRange: typeof viewRange === 'number' && viewRange > 0 ? viewRange : SENTRY_CONFIG.defaultViewRange,
    detectTime: typeof detectTime === 'number' && detectTime > 0 ? detectTime : SENTRY_CONFIG.defaultDetectTime,
    waitSec: typeof waitSec === 'number' && waitSec >= 0 ? waitSec : SENTRY_CONFIG.defaultWaitSec,
    turnSpeed: typeof turnSpeed === 'number' && turnSpeed > 0 ? turnSpeed : SENTRY_CONFIG.turnSpeed,
    radius: SENTRY_CONFIG.radius,

    x: start.x,
    y: start.y,
    vx: 0,
    vy: 0,
    angle: startAngle,
    targetAngle: startAngle,

    state: disabled ? SENTRY_STATES.DISABLED : SENTRY_STATES.PATROL,
    permanentlyDisabled: Boolean(disabled),
    empDisableTimer: 0,
    preEmpState: null,
    justRecoveredFromEmp: false,
    waypointIdx: normalizedWaypoints.length > 1 ? 1 : 0,
    patrolDir: 1,
    waitTimer: 0,

    investigateTarget: null,
    investigateBaseAngle: startAngle,
    investigateTimer: 0,
    returnTarget: null,
    stallTimer: 0,

    detection: 0,
    alertLevel: SENTRY_ALERT_LEVELS.CALM,
    lastKnownTarget: null,
    canSeeTarget: false,

    walkCycle: 0,
    animationTime: 0,

    visionPoly,
    visionPolyLength: 0,
    _rayOut: { x: start.x, y: start.y, t: 0 },
  };
}

export function hasLineOfSight(x1, y1, x2, y2, tilemap = null) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-4 || !tilemap) {
    return true;
  }
  const angle = Math.atan2(dy, dx);
  const hit = castSolidRay(x1, y1, angle, dist, tilemap, LINE_OF_SIGHT_RAY_OUT);
  return hit.t >= dist - 1e-2;
}

export function isPointInSentryVision(sentry, px, py, tilemap = null, maxRange = null) {
  if (!sentry || sentry.state === SENTRY_STATES.DISABLED) {
    return false;
  }
  if (!Number.isFinite(px) || !Number.isFinite(py)) {
    return false;
  }
  const effectiveRange =
    typeof maxRange === 'number' && Number.isFinite(maxRange) && maxRange >= 0
      ? maxRange
      : sentry.viewRange;
  const dx = px - sentry.x;
  const dy = py - sentry.y;
  const dist = Math.hypot(dx, dy);
  if (dist > effectiveRange) {
    return false;
  }
  if (dist <= 1e-4) {
    return true;
  }

  const targetAngle = Math.atan2(dy, dx);
  const halfFovRad = (sentry.fovDeg * Math.PI) / 360;
  if (Math.abs(shortestAngleDiff(sentry.angle, targetAngle)) > halfFovRad) {
    return false;
  }

  return hasLineOfSight(sentry.x, sentry.y, px, py, tilemap);
}

export function updateSentryVisionCone(sentry, tilemap = null) {
  if (!sentry) {
    return;
  }
  if (sentry.state === SENTRY_STATES.DISABLED) {
    sentry.visionPolyLength = 0;
    return;
  }

  const rayCount = SENTRY_CONFIG.visionRayCount;
  const halfFov = (sentry.fovDeg * Math.PI) / 360;
  const startAngle = sentry.angle - halfFov;
  const stepAngle = (halfFov * 2) / (rayCount - 1);

  sentry.visionPoly[0].x = sentry.x;
  sentry.visionPoly[0].y = sentry.y;

  for (let i = 0; i < rayCount; i += 1) {
    const rayAngle = startAngle + stepAngle * i;
    castSolidRay(sentry.x, sentry.y, rayAngle, sentry.viewRange, tilemap, sentry._rayOut);
    sentry.visionPoly[i + 1].x = sentry._rayOut.x;
    sentry.visionPoly[i + 1].y = sentry._rayOut.y;
  }
  sentry.visionPolyLength = rayCount + 1;
}

export function triggerSentryInvestigation(sentry, targetPos, tilemap = null) {
  if (!sentry || sentry.state === SENTRY_STATES.DISABLED || !targetPos) {
    return false;
  }
  const tx = Number.isFinite(targetPos.x) ? targetPos.x : ((targetPos.col ?? 0) + 0.5) * TILE_SIZE;
  const ty = Number.isFinite(targetPos.y) ? targetPos.y : ((targetPos.row ?? 0) + 0.5) * TILE_SIZE;

  if (tilemap) {
    const tPos = tilemap.worldToTile(tx, ty);
    if (!tilemap.isInBounds(tPos.col, tPos.row) || tilemap.isTileSolid(tPos.col, tPos.row)) {
      return false;
    }
  }

  if (sentry.state === SENTRY_STATES.PATROL) {
    sentry.returnTarget = { x: sentry.x, y: sentry.y };
  } else if (!sentry.returnTarget) {
    const wp = sentry.waypoints[sentry.waypointIdx] ?? sentry.waypoints[0];
    sentry.returnTarget = wp ? { x: wp.x, y: wp.y } : { x: sentry.x, y: sentry.y };
  }

  if (!sentry.investigateTarget) {
    sentry.investigateTarget = { x: tx, y: ty };
  } else {
    sentry.investigateTarget.x = tx;
    sentry.investigateTarget.y = ty;
  }
  sentry.investigateBaseAngle = Math.atan2(ty - sentry.y, tx - sentry.x);
  sentry.investigateTimer = SENTRY_CONFIG.investigateHoldSec;
  sentry.stallTimer = 0;
  sentry.waitTimer = 0;
  sentry.state = SENTRY_STATES.INVESTIGATE;
  return true;
}

export function disableSentry(sentry) {
  if (!sentry) {
    return;
  }
  sentry.state = SENTRY_STATES.DISABLED;
  sentry.vx = 0;
  sentry.vy = 0;
  sentry.detection = 0;
  sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
  sentry.lastKnownTarget = null;
  sentry.canSeeTarget = false;
  sentry.visionPolyLength = 0;
}

export function enableSentry(sentry) {
  if (!sentry || sentry.state !== SENTRY_STATES.DISABLED) {
    return;
  }
  sentry.permanentlyDisabled = false;
  sentry.empDisableTimer = 0;
  const restored = sentry.preEmpState;
  sentry.preEmpState = null;
  if (restored === SENTRY_STATES.INVESTIGATE && sentry.investigateTarget) {
    sentry.state = SENTRY_STATES.INVESTIGATE;
  } else if (restored === SENTRY_STATES.RETURN || sentry.returnTarget) {
    sentry.state = SENTRY_STATES.RETURN;
  } else {
    sentry.state = SENTRY_STATES.PATROL;
  }
}

export function applySentryEmp(sentry, durationSec) {
  if (
    !sentry ||
    sentry.permanentlyDisabled ||
    typeof durationSec !== 'number' ||
    !Number.isFinite(durationSec) ||
    durationSec <= 0
  ) {
    return false;
  }

  if (sentry.state !== SENTRY_STATES.DISABLED) {
    sentry.preEmpState = sentry.state;
  }
  disableSentry(sentry);
  sentry.empDisableTimer = Math.max(sentry.empDisableTimer || 0, durationSec);
  sentry.justRecoveredFromEmp = false;
  return true;
}

export function recoverSentryFromEmp(sentry) {
  if (!sentry || sentry.permanentlyDisabled || sentry.state !== SENTRY_STATES.DISABLED) {
    return false;
  }

  let nextState = sentry.preEmpState;
  if (nextState === SENTRY_STATES.INVESTIGATE && !sentry.investigateTarget) {
    nextState = sentry.returnTarget ? SENTRY_STATES.RETURN : SENTRY_STATES.PATROL;
  }
  if (
    nextState !== SENTRY_STATES.PATROL &&
    nextState !== SENTRY_STATES.INVESTIGATE &&
    nextState !== SENTRY_STATES.RETURN
  ) {
    nextState = sentry.returnTarget ? SENTRY_STATES.RETURN : SENTRY_STATES.PATROL;
  }

  sentry.state = nextState;
  sentry.preEmpState = null;
  sentry.empDisableTimer = 0;
  sentry.detection = 0;
  sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
  sentry.canSeeTarget = false;
  sentry.stallTimer = 0;
  sentry.justRecoveredFromEmp = true;
  return true;
}

function getNextWaypointIndex(sentry) {
  const count = sentry.waypoints.length;
  if (count <= 1) {
    return 0;
  }

  if (sentry.loopMode === 'pingpong') {
    const next = sentry.waypointIdx + sentry.patrolDir;
    if (next >= count) {
      return Math.max(0, count - 2);
    }
    if (next < 0) {
      return Math.min(count - 1, 1);
    }
    return next;
  }

  return (sentry.waypointIdx + 1) % count;
}

function advanceWaypointIndex(sentry) {
  const count = sentry.waypoints.length;
  if (sentry.loopMode === 'pingpong' && count > 1) {
    const candidate = sentry.waypointIdx + sentry.patrolDir;
    if (candidate >= count) {
      sentry.patrolDir = -1;
    } else if (candidate < 0) {
      sentry.patrolDir = 1;
    }
  }
  sentry.waypointIdx = getNextWaypointIndex(sentry);
}

function turnToward(sentry, desiredAngle, dt) {
  sentry.targetAngle = desiredAngle;
  const diff = shortestAngleDiff(sentry.angle, desiredAngle);
  const maxTurn = sentry.turnSpeed * dt;
  if (Math.abs(diff) <= maxTurn) {
    sentry.angle = desiredAngle;
  } else {
    sentry.angle += Math.sign(diff) * maxTurn;
  }
}

function moveTowardTarget(sentry, tx, ty, speed, dt, tilemap) {
  const dx = tx - sentry.x;
  const dy = ty - sentry.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 3) {
    sentry.vx = 0;
    sentry.vy = 0;
    return true;
  }

  const dirX = dx / dist;
  const dirY = dy / dist;
  turnToward(sentry, Math.atan2(dirY, dirX), dt);

  const stepDist = Math.min(dist, speed * dt);
  const desiredDx = dirX * stepDist;
  const desiredDy = dirY * stepDist;

  const prevX = sentry.x;
  const prevY = sentry.y;

  if (tilemap && typeof tilemap.resolveCircleMovement === 'function') {
    // Pass null for activeBridges so Sentries never traverse chasms or walls/pillars.
    const resolved = tilemap.resolveCircleMovement(
      sentry.x,
      sentry.y,
      desiredDx,
      desiredDy,
      sentry.radius,
      null
    );
    sentry.x = resolved.x;
    sentry.y = resolved.y;
  } else {
    sentry.x += desiredDx;
    sentry.y += desiredDy;
  }

  const movedDist = Math.hypot(sentry.x - prevX, sentry.y - prevY);
  sentry.vx = dt > 0 ? (sentry.x - prevX) / dt : 0;
  sentry.vy = dt > 0 ? (sentry.y - prevY) / dt : 0;

  if (movedDist > 0.05) {
    sentry.walkCycle += dt * SENTRY_CONFIG.walkCycleRate * Math.min(1.2, movedDist / Math.max(0.01, speed * dt));
    sentry.stallTimer = 0;
  } else {
    sentry.stallTimer += dt;
  }

  const remaining = Math.hypot(tx - sentry.x, ty - sentry.y);
  return remaining <= 4;
}

export function updateSentry(sentry, dt, { tilemap = null, target = null } = {}) {
  if (!sentry || typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return;
  }

  sentry.animationTime += dt;
  sentry.justRecoveredFromEmp = false;

  if (sentry.state === SENTRY_STATES.DISABLED) {
    if (!sentry.permanentlyDisabled && sentry.empDisableTimer > 0) {
      sentry.empDisableTimer = Math.max(0, sentry.empDisableTimer - dt);
      if (sentry.empDisableTimer === 0 && recoverSentryFromEmp(sentry)) {
        // Recovered back to preEmpState; continue updating this step cleanly.
      } else {
        sentry.vx = 0;
        sentry.vy = 0;
        sentry.detection = 0;
        sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
        sentry.lastKnownTarget = null;
        sentry.canSeeTarget = false;
        sentry.visionPolyLength = 0;
        return;
      }
    } else {
      sentry.vx = 0;
      sentry.vy = 0;
      sentry.detection = 0;
      sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
      sentry.lastKnownTarget = null;
      sentry.canSeeTarget = false;
      sentry.visionPolyLength = 0;
      return;
    }
  }

  if (sentry.state === SENTRY_STATES.PATROL) {
    if (sentry.waypoints.length === 0) {
      sentry.vx = 0;
      sentry.vy = 0;
    } else if (sentry.waitTimer > 0) {
      sentry.vx = 0;
      sentry.vy = 0;
      sentry.waitTimer = Math.max(0, sentry.waitTimer - dt);
      const currentWp = sentry.waypoints[sentry.waypointIdx];
      if (currentWp?.facingAngle !== null && currentWp?.facingAngle !== undefined) {
        turnToward(sentry, currentWp.facingAngle, dt);
      } else if (sentry.waypoints.length > 1) {
        const nextIdx = getNextWaypointIndex(sentry);
        const nextWp = sentry.waypoints[nextIdx];
        if (nextWp && (nextWp.x !== sentry.x || nextWp.y !== sentry.y)) {
          turnToward(sentry, Math.atan2(nextWp.y - sentry.y, nextWp.x - sentry.x), dt);
        }
      }
      if (sentry.waitTimer === 0 && sentry.waypoints.length > 1) {
        advanceWaypointIndex(sentry);
      }
    } else {
      const wp = sentry.waypoints[sentry.waypointIdx];
      const arrived = moveTowardTarget(sentry, wp.x, wp.y, sentry.speed, dt, tilemap);
      if (arrived || sentry.stallTimer > 0.8) {
        sentry.stallTimer = 0;
        const pause = wp.waitSec !== null ? wp.waitSec : sentry.waitSec;
        if (pause > 0) {
          sentry.waitTimer = pause;
        } else if (sentry.waypoints.length > 1) {
          advanceWaypointIndex(sentry);
        }
      }
    }
  } else if (sentry.state === SENTRY_STATES.INVESTIGATE) {
    if (!sentry.investigateTarget) {
      sentry.state = SENTRY_STATES.RETURN;
    } else {
      const moveFactor =
        sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT
          ? STEALTH_CONFIG.alertSpeedFactor
          : SENTRY_CONFIG.investigateSpeedFactor;
      const arrived = moveTowardTarget(
        sentry,
        sentry.investigateTarget.x,
        sentry.investigateTarget.y,
        sentry.speed * moveFactor,
        dt,
        tilemap
      );
      if (arrived || sentry.stallTimer > 0.7) {
        sentry.vx = 0;
        sentry.vy = 0;
        sentry.investigateTimer -= dt;
        // Smooth left-right head scan around arrival heading
        const scanAngle = sentry.investigateBaseAngle + Math.sin(sentry.animationTime * 2.8) * 0.6;
        turnToward(sentry, scanAngle, dt);
        if (sentry.investigateTimer <= 0) {
          sentry.investigateTarget = null;
          sentry.stallTimer = 0;
          sentry.state = SENTRY_STATES.RETURN;
        }
      }
    }
  } else if (sentry.state === SENTRY_STATES.RETURN) {
    const dest = sentry.returnTarget ?? sentry.waypoints[sentry.waypointIdx] ?? null;
    if (!dest) {
      sentry.state = SENTRY_STATES.PATROL;
    } else {
      const arrived = moveTowardTarget(sentry, dest.x, dest.y, sentry.speed, dt, tilemap);
      if (arrived || sentry.stallTimer > 1.0) {
        sentry.stallTimer = 0;
        sentry.returnTarget = null;
        sentry.state = SENTRY_STATES.PATROL;
      }
    }
  }

  updateSentryVisionCone(sentry, tilemap);

  // Pure LOS/vision evaluation (Phase 14 adds detection meter, pursuit, and capture consequences).
  sentry.canSeeTarget = target ? isPointInSentryVision(sentry, target.x, target.y, tilemap) : false;
}

export function updateSentries(sentries = [], dt, context = {}) {
  if (!Array.isArray(sentries) || sentries.length === 0) {
    return;
  }
  for (let i = 0; i < sentries.length; i += 1) {
    updateSentry(sentries[i], dt, context);
  }
}
