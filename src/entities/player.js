/**
 * Player entity state (Vael): position, sneak mode, Biolume Lantern, and checkpoint tracking.
 * Tier 2 module — full implementation scheduled for Phases 6–7.
 */

import { TILE_SIZE } from '../config.js';

export function createPlayer({ col = 2, row = 9, facing = 0 } = {}) {
  return {
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    radius: 10,
    facing,
    isSneaking: false,
    lanternBright: false,
    isPeeking: false,
    sporeExposure: 0,
    walkCycle: 0,
    activeCheckpointId: null,
  };
}
