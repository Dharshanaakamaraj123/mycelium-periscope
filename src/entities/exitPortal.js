/**
 * Chamber Exit Portal state: receptor seal evaluation, bloom animation, and entry detection.
 * Tier 2 module — Phase 11 links seal receptors; Phase 12 adds open-portal entry check.
 */

import { TILE_SIZE } from '../config.js';
import { areReceptorsSatisfied } from './hyphaeBridge.js';

export function createExitPortal({ col = 27, row = 9, requiredReceptors = [] } = {}) {
  return {
    col,
    row,
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    radius: 15,
    requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
    open: false,
    bloomProgress: 0,
    pulsePhase: 0,
  };
}

export function isPlayerAtExitPortal(player, portal) {
  if (!player || !portal || !portal.open) {
    return false;
  }
  const triggerRadius = (portal.radius ?? 15) + (player.radius ?? 10) * 0.4;
  const dx = player.x - portal.x;
  const dy = player.y - portal.y;
  return dx * dx + dy * dy <= triggerRadius * triggerRadius;
}

export function updateExitPortal(portal, receptors = [], dt = 0) {
  if (!portal) {
    return;
  }
  const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
  portal.pulsePhase += safeDt * 2.8;

  const satisfied =
    portal.requiredReceptors.length > 0 &&
    areReceptorsSatisfied(portal.requiredReceptors, receptors, 'all');

  portal.open = satisfied;
  if (satisfied) {
    portal.bloomProgress = Math.min(1, portal.bloomProgress + safeDt * 2.2);
  } else {
    portal.bloomProgress = Math.max(0, portal.bloomProgress - safeDt * 2.2);
  }
}
