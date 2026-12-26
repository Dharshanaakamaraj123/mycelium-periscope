/**
 * Optical Prism Stalks, Beam Splitters, and stationary Beam Emitters.
 * Tier 2 module — Phase 9 implements 90-degree logical rotation, smooth visual turning,
 * proximity/wall-occluded interaction, and pedestal collision boundaries (no optical beams yet).
 */

import { PRISM_CONFIG, TILE_SIZE, WAVELENGTHS } from '../config.js';
import { normalizeDirIndex, shortestAngleDiff } from '../core/math.js';

export const PRISM_KINDS = Object.freeze({
  STALK: 'stalk',
  SPLITTER: 'splitter',
});

export function createEmitter({ id, col = 0, row = 0, dir = 0, wavelength = WAVELENGTHS.CYAN } = {}) {
  const safeDir = normalizeDirIndex(typeof dir === 'number' && Number.isFinite(dir) ? dir : 0);
  return {
    id: id ?? `em_${col}_${row}`,
    col,
    row,
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    dir: safeDir,
    wavelength,
  };
}

export function createPrism({
  id,
  col = 0,
  row = 0,
  kind = PRISM_KINDS.STALK,
  dir = 0,
  splitOffset = 2,
  empLockTimer = 0,
  rotatable = true,
} = {}) {
  const safeDir = normalizeDirIndex(typeof dir === 'number' && Number.isFinite(dir) ? dir : 0);
  const safeKind = kind === PRISM_KINDS.SPLITTER ? PRISM_KINDS.SPLITTER : PRISM_KINDS.STALK;
  return {
    id: id ?? `prism_${col}_${row}`,
    col,
    row,
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    radius: PRISM_CONFIG.radius,
    kind: safeKind,
    dir: safeDir,
    visualAngle: safeDir * (Math.PI / 4),
    splitOffset: typeof splitOffset === 'number' && Number.isFinite(splitOffset) ? splitOffset : 2,
    empLockTimer: Math.max(0, empLockTimer),
    cooldownTimer: 0,
    interactFlash: 0,
    isHighlighted: false,
    rotatable: Boolean(rotatable),
  };
}

export function getPrismLogicalAngle(prism) {
  return normalizeDirIndex(prism?.dir ?? 0) * (Math.PI / 4);
}

export function getPrismOutputDirs(prism) {
  if (!prism) {
    return [];
  }
  const baseDir = normalizeDirIndex(prism.dir);
  if (prism.kind === PRISM_KINDS.SPLITTER) {
    const offset = Math.abs(Math.round(prism.splitOffset ?? 2));
    return [normalizeDirIndex(baseDir - offset), normalizeDirIndex(baseDir + offset)];
  }
  return [baseDir];
}

export function canRotatePrism(prism) {
  if (!prism) {
    return false;
  }
  return prism.rotatable !== false && prism.empLockTimer <= 0 && prism.cooldownTimer <= 0;
}

/**
 * Rotates a prism by exact 90-degree increments (stepDirection = +1 CW, -1 CCW).
 */
export function rotatePrism(prism, stepDirection = 1) {
  if (!canRotatePrism(prism)) {
    return false;
  }
  const sign = stepDirection >= 0 ? 1 : -1;
  prism.dir = normalizeDirIndex(prism.dir + sign * PRISM_CONFIG.stepIndices);
  prism.cooldownTimer = PRISM_CONFIG.rotateCooldown;
  prism.interactFlash = 1;
  return true;
}

export function hasClearPrismReach(player, prism, tilemap = null) {
  if (!player || !prism) {
    return false;
  }
  const dx = prism.x - player.x;
  const dy = prism.y - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist > PRISM_CONFIG.interactRadius) {
    return false;
  }

  if (tilemap && typeof tilemap.worldToTile === 'function' && typeof tilemap.isTileSolid === 'function') {
    const samples = Math.max(2, Math.ceil(dist / 8));
    for (let i = 1; i < samples; i += 1) {
      const t = i / samples;
      const sx = player.x + dx * t;
      const sy = player.y + dy * t;
      const tilePos = tilemap.worldToTile(sx, sy);
      if (tilePos.col === prism.col && tilePos.row === prism.row) {
        continue;
      }
      if (tilemap.isTileSolid(tilePos.col, tilePos.row)) {
        return false;
      }
    }
  }
  return true;
}

export function findNearestInteractablePrism(player, prisms = [], tilemap = null) {
  let nearest = null;
  let nearestDistSq = Infinity;

  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    prism.isHighlighted = false;
    if (!hasClearPrismReach(player, prism, tilemap)) {
      continue;
    }
    const dx = prism.x - player.x;
    const dy = prism.y - player.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < nearestDistSq) {
      nearestDistSq = distSq;
      nearest = prism;
    }
  }

  if (nearest) {
    nearest.isHighlighted = true;
  }
  return nearest;
}

export function findHoveredReachablePrism(player, prisms = [], pointerWorld = null, tilemap = null) {
  if (!player || !pointerWorld || !Number.isFinite(pointerWorld.x) || !Number.isFinite(pointerWorld.y)) {
    return null;
  }
  let best = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    if (!prism || !hasClearPrismReach(player, prism, tilemap)) {
      continue;
    }
    const hitRadius = (prism.radius ?? PRISM_CONFIG.radius) + 16;
    const dx = prism.x - pointerWorld.x;
    const dy = prism.y - pointerWorld.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= hitRadius * hitRadius && distSq < bestDistSq) {
      bestDistSq = distSq;
      best = prism;
    }
  }
  return best;
}

export function handlePrismInteraction(
  player,
  prisms = [],
  input = null,
  tilemap = null,
  pointerWorld = null
) {
  const nearest = findNearestInteractablePrism(player, prisms, tilemap);
  const hovered = findHoveredReachablePrism(player, prisms, pointerWorld, tilemap);
  const targetPrism = hovered ?? nearest;
  if (hovered && nearest && hovered !== nearest) {
    nearest.isHighlighted = false;
    hovered.isHighlighted = true;
  }

  if (!targetPrism || !input) {
    return { prism: targetPrism, hovered, rotated: false, direction: 0 };
  }

  let direction = 0;
  if (typeof input.wasPressed === 'function') {
    if (input.wasPressed('ROTATE_CW')) {
      direction = 1;
    } else if (input.wasPressed('ROTATE_CCW')) {
      direction = -1;
    }
  }

  if (direction === 0 && hovered) {
    if (typeof input.wasLeftClicked === 'function' && input.wasLeftClicked()) {
      direction = 1;
    } else if (typeof input.wasRightClicked === 'function' && input.wasRightClicked()) {
      direction = -1;
    }
  }

  if (direction === 0) {
    return { prism: targetPrism, hovered, rotated: false, direction: 0 };
  }

  const rotated = rotatePrism(targetPrism, direction);
  return { prism: targetPrism, hovered, rotated, direction };
}

export function updatePrisms(prisms = [], dt) {
  if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
    return;
  }

  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    if (prism.cooldownTimer > 0) {
      prism.cooldownTimer = Math.max(0, prism.cooldownTimer - dt);
    }
    if (prism.interactFlash > 0) {
      prism.interactFlash = Math.max(0, prism.interactFlash - dt * 4.5);
    }

    const targetAngle = getPrismLogicalAngle(prism);
    const delta = shortestAngleDiff(prism.visualAngle, targetAngle);
    const maxStep = PRISM_CONFIG.visualTurnSpeed * dt;
    if (Math.abs(delta) <= maxStep) {
      prism.visualAngle = targetAngle;
    } else {
      prism.visualAngle += Math.sign(delta) * maxStep;
    }
  }
}

export function resolvePlayerVsPrisms(player, prisms = []) {
  if (!player || !Array.isArray(prisms) || prisms.length === 0) {
    return false;
  }

  let collided = false;
  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    const minDist = player.radius + (prism.radius ?? PRISM_CONFIG.radius);
    const dx = player.x - prism.x;
    const dy = player.y - prism.y;
    const distSq = dx * dx + dy * dy;

    if (distSq >= minDist * minDist) {
      continue;
    }

    collided = true;
    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      player.x += (dx / dist) * push;
      player.y += (dy / dist) * push;
    } else {
      player.x += minDist;
    }
  }
  return collided;
}
