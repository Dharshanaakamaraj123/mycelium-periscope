/**
 * Mycelial Receptor Nodes that charge from aligned optical beams and drive bridges/seals.
 * Tier 2 module — full implementation scheduled for Phase 10.
 */

import { WAVELENGTHS } from '../config.js';

export function createReceptor({
  id,
  col,
  row,
  wavelength = WAVELENGTHS.CYAN,
  latched = false,
  links = [],
  gateMode = 'all',
} = {}) {
  return {
    id,
    col,
    row,
    wavelength,
    latched,
    links,
    gateMode,
    charge: 0,
    active: false,
  };
}
