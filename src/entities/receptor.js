/**
 * Mycelial Receptor Nodes that charge from aligned optical beams and output activation state.
 * Tier 2 module — Phase 10 implements beam detection, charging/latching, and decay.
 * (Hyphae bridges and Exit Portals link to receptors in Phase 11.)
 */

import { RECEPTOR_CONFIG, TILE_SIZE, WAVELENGTHS } from '../config.js';

export function createReceptor({
  id,
  col = 0,
  row = 0,
  wavelength = WAVELENGTHS.CYAN,
  latched = false,
  links = [],
  gateMode = 'all',
  chargeTime = null,
  decayTime = RECEPTOR_CONFIG.decayTime,
} = {}) {
  const safeLatched = Boolean(latched);
  const resolvedChargeTime =
    typeof chargeTime === 'number' && Number.isFinite(chargeTime) && chargeTime > 0
      ? chargeTime
      : safeLatched
        ? RECEPTOR_CONFIG.latchedChargeTime
        : RECEPTOR_CONFIG.chargeTime;

  return {
    id: id ?? `rec_${col}_${row}`,
    col,
    row,
    x: (col + 0.5) * TILE_SIZE,
    y: (row + 0.5) * TILE_SIZE,
    radius: RECEPTOR_CONFIG.radius,
    wavelength,
    latched: safeLatched,
    latchedLocked: false,
    links: Array.isArray(links) ? [...links] : [],
    gateMode,
    chargeTime: resolvedChargeTime,
    decayTime: typeof decayTime === 'number' && decayTime > 0 ? decayTime : RECEPTOR_CONFIG.decayTime,
    charge: 0,
    active: false,
    receiving: false,
    pulsePhase: 0,
  };
}

export function doesBeamMatchReceptor(receptor, wavelength) {
  if (!receptor) {
    return false;
  }
  return receptor.wavelength === 'any' || receptor.wavelength === wavelength;
}

export function resetReceptors(receptors = []) {
  for (let i = 0; i < receptors.length; i += 1) {
    const r = receptors[i];
    r.charge = 0;
    r.active = false;
    r.receiving = false;
    r.latchedLocked = false;
  }
}

export function updateReceptors(receptors = [], beams = [], dt = 0) {
  if (!Array.isArray(receptors) || receptors.length === 0) {
    return;
  }

  for (let i = 0; i < receptors.length; i += 1) {
    receptors[i].receiving = false;
  }

  if (Array.isArray(beams)) {
    for (let i = 0; i < beams.length; i += 1) {
      const seg = beams[i];
      if (seg.hitKind !== 'receptor' || !seg.hitId) {
        continue;
      }
      for (let j = 0; j < receptors.length; j += 1) {
        const rec = receptors[j];
        if (rec.id === seg.hitId && doesBeamMatchReceptor(rec, seg.wavelength)) {
          rec.receiving = true;
          break;
        }
      }
    }
  }

  const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

  for (let i = 0; i < receptors.length; i += 1) {
    const rec = receptors[i];
    rec.pulsePhase += safeDt * (rec.active ? 3.8 : 1.6);

    if (rec.latchedLocked) {
      rec.charge = 1;
      rec.active = true;
      continue;
    }

    if (rec.receiving) {
      rec.charge = Math.min(1, rec.charge + safeDt / rec.chargeTime);
      if (rec.charge >= 1) {
        rec.active = true;
        if (rec.latched) {
          rec.latchedLocked = true;
        }
      }
    } else {
      rec.charge = Math.max(0, rec.charge - safeDt / rec.decayTime);
      if (rec.charge < 1) {
        rec.active = false;
      }
    }
  }
}
