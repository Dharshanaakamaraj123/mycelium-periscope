/**
 * Chamber Exit Portal state: receptor seal evaluation and bloom animation progress.
 * Tier 2 module — Phase 11 links seal receptors; chamber exit transitions unlock in Phase 22.
 */

import { TILE_SIZE } from '../config.js';
import { areReceptorsSatisfied } from './hyphaeBridge.js';

export function createExitPortal({ col = 27, row = 9, requiredReceptors = [] } = {}) {
  return {
    col,
    row,
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
    open: false,
    bloomProgress: 0,
    pulsePhase: 0,
  };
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
