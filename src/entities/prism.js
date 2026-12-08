/**
 * Optical Prism Stalks, Beam Splitters, and stationary Beam Emitters.
 * Tier 2 module — full implementation scheduled for Phase 9.
 */

import { WAVELENGTHS } from '../config.js';

export function createEmitter({ id, col, row, dir = 0, wavelength = WAVELENGTHS.CYAN } = {}) {
  return { id, col, row, dir, wavelength };
}

export function createPrism({
  id,
  col,
  row,
  kind = 'stalk',
  dir = 0,
  splitOffset = 2,
  empLockTimer = 0,
} = {}) {
  return { id, col, row, kind, dir, splitOffset, empLockTimer };
}
