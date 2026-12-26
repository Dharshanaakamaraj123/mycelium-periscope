/**
 * Procedural renderer for Optical Prism Stalks, Beam Splitters, and Beam Emitters.
 * Tier 4 module — read-only presentation of Phase 9 prism orientation and interaction prompts.
 */

import { WAVELENGTHS } from '../config.js';
import { PRISM_KINDS } from '../entities/prism.js';

const WAVELENGTH_COLORS = Object.freeze({
  [WAVELENGTHS.CYAN]: '#3be8d0',
  [WAVELENGTHS.AMBER]: '#f5b642',
  [WAVELENGTHS.MAGENTA]: '#ff5cb8',
});

export function renderEmitters(ctx, emitters = [], accessibility = null) {
  if (!ctx || !Array.isArray(emitters) || emitters.length === 0) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);

  for (let i = 0; i < emitters.length; i += 1) {
    const em = emitters[i];
    const color = WAVELENGTH_COLORS[em.wavelength] ?? WAVELENGTH_COLORS[WAVELENGTHS.CYAN];
    const angle = em.dir * (Math.PI / 4);

    ctx.save();
    ctx.translate(em.x, em.y);

    // Stone & brass lightwell base
    ctx.fillStyle = '#182433';
    ctx.strokeStyle = highContrast ? '#ffffff' : '#c9973e';
    ctx.lineWidth = highContrast ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing source core
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.rotate(angle);
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Aperture barrel showing emitter facing (no beam cast yet in Phase 9)
    ctx.fillStyle = '#e6f6f3';
    ctx.fillRect(5, -2.5, 6, 5);

    ctx.restore();
  }
}

export function renderPrisms(ctx, prisms = [], accessibility = null) {
  if (!ctx || !Array.isArray(prisms) || prisms.length === 0) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);

  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    const isSplitter = prism.kind === PRISM_KINDS.SPLITTER;
    const isLocked = prism.empLockTimer > 0 || prism.rotatable === false;

    ctx.save();
    ctx.translate(prism.x, prism.y);

    // Interaction / rotation flash ring
    if (prism.isHighlighted || prism.interactFlash > 0) {
      const ringAlpha = prism.interactFlash > 0 ? 0.55 * prism.interactFlash + 0.25 : 0.45;
      ctx.strokeStyle = isLocked ? '#ff6b6b' : '#3be8d0';
      ctx.globalAlpha = ringAlpha;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, (prism.radius ?? 11) + 5 + prism.interactFlash * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // EMP-locked crackling cyan ring while empLockTimer > 0
    if (prism.empLockTimer > 0) {
      ctx.strokeStyle = 'rgba(92, 228, 255, 0.8)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, (prism.radius ?? 11) + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Pedestal base
    ctx.fillStyle = '#15202e';
    ctx.strokeStyle = highContrast ? '#e8fffb' : isLocked ? '#6f7e91' : '#8b6a32';
    ctx.lineWidth = highContrast ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, prism.radius ?? 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Smoothly rotated optical crystal assembly
    ctx.rotate(prism.visualAngle);

    if (isSplitter) {
      // Twin-facet diamond splitter crystal
      ctx.fillStyle = isLocked ? '#4e5f73' : '#2a7f9e';
      ctx.strokeStyle = isLocked ? '#8ca0b8' : '#7ef2ff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(0, 8);
      ctx.lineTo(-8, 0);
      ctx.lineTo(0, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dual output facet chevrons (±splitOffset)
      const splitRad = (prism.splitOffset ?? 2) * (Math.PI / 4);
      const dirs = [-splitRad, splitRad];
      ctx.fillStyle = isLocked ? '#9bb0c7' : '#e6fffb';
      for (let j = 0; j < dirs.length; j += 1) {
        ctx.save();
        ctx.rotate(dirs[j]);
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(6.5, -3);
        ctx.lineTo(6.5, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Single-facet Optical Prism Stalk wedge
      ctx.fillStyle = isLocked ? '#4e5f73' : '#236e6c';
      ctx.strokeStyle = isLocked ? '#8ca0b8' : '#3be8d0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(9.5, 0);
      ctx.lineTo(-6.5, 6.8);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-6.5, -6.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Forward optical aperture lens tip
      ctx.fillStyle = isLocked ? '#9bb0c7' : '#b8fff3';
      ctx.beginPath();
      ctx.arc(6.5, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function renderPrismPrompts(ctx, prisms = []) {
  if (!ctx || !Array.isArray(prisms) || prisms.length === 0) {
    return;
  }

  for (let i = 0; i < prisms.length; i += 1) {
    const prism = prisms[i];
    if (!prism.isHighlighted) {
      continue;
    }

    const isLocked = prism.empLockTimer > 0 || prism.rotatable === false;
    const label = isLocked ? 'LOCKED' : 'Q/E · CLICK: ROTATE';
    const boxW = isLocked ? 68 : 136;
    const boxH = 22;
    const px = Math.round(prism.x);
    const py = Math.round(prism.y - 28);

    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(7, 12, 20, 0.94)';
    ctx.fillRect(px - boxW / 2, py - boxH / 2, boxW, boxH);
    ctx.strokeStyle = isLocked ? '#ff6b6b' : '#3be8d0';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(px - boxW / 2, py - boxH / 2, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.fillStyle = isLocked ? '#ff9d9d' : '#eefcf9';
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(label, px, py + 4);
    ctx.restore();
  }
}
