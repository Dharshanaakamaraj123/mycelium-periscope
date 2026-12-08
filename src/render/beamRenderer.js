/**
 * Procedural renderer for optical beams and crystalline Receptor Nodes.
 * Tier 4 module — Phase 10 atmospheric glow, core highlights, charge rings, and colorblind symbols.
 */

import { WAVELENGTHS } from '../config.js';

const BEAM_COLORS = Object.freeze({
  [WAVELENGTHS.CYAN]: { main: '#3be8d0', core: '#dcfff9', glow: 'rgba(59, 232, 208, 0.35)' },
  [WAVELENGTHS.AMBER]: { main: '#f5b642', core: '#fff4d6', glow: 'rgba(245, 182, 66, 0.35)' },
  [WAVELENGTHS.MAGENTA]: { main: '#ff5cb8', core: '#ffe0f2', glow: 'rgba(255, 92, 184, 0.35)' },
});

function drawColorblindMarker(ctx, x, y, wavelength, size) {
  ctx.beginPath();
  if (wavelength === WAVELENGTHS.AMBER) {
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.9, y + size * 0.75);
    ctx.lineTo(x - size * 0.9, y + size * 0.75);
    ctx.closePath();
  } else if (wavelength === WAVELENGTHS.MAGENTA) {
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
  } else {
    ctx.arc(x, y, size * 0.8, 0, Math.PI * 2);
  }
}

export function renderReceptors(ctx, receptors = [], accessibility = null, time = 0) {
  if (!ctx || !Array.isArray(receptors) || receptors.length === 0) {
    return;
  }

  const highContrast = Boolean(accessibility?.highContrast);
  const showSymbols = accessibility?.colorblindSymbols !== false;

  for (let i = 0; i < receptors.length; i += 1) {
    const rec = receptors[i];
    const palette = BEAM_COLORS[rec.wavelength] ?? BEAM_COLORS[WAVELENGTHS.CYAN];
    const radius = rec.radius ?? 11;
    const pulse = 0.5 + 0.5 * Math.sin((rec.pulsePhase ?? time) + i);

    ctx.save();
    ctx.translate(rec.x, rec.y);

    // Active ambient bloom
    if (rec.active || rec.charge > 0.05) {
      const glowRadius = radius + 8 + (rec.active ? 5 + pulse * 3 : rec.charge * 4);
      ctx.fillStyle = palette.main;
      ctx.globalAlpha = rec.active ? 0.24 + pulse * 0.1 : 0.14 * rec.charge;
      ctx.beginPath();
      ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Outer socket base
    ctx.fillStyle = '#101a27';
    ctx.strokeStyle = highContrast ? '#ffffff' : rec.active ? palette.main : '#486077';
    ctx.lineWidth = highContrast ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Charge arc progress
    if (rec.charge > 0) {
      ctx.strokeStyle = palette.main;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 3.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rec.charge);
      ctx.stroke();
    }

    // Latched lock indicator ring
    if (rec.latched) {
      ctx.strokeStyle = rec.latchedLocked ? '#ffe48f' : 'rgba(180, 204, 224, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Inner bud crystal
    ctx.fillStyle = rec.active ? palette.core : palette.main;
    ctx.globalAlpha = rec.active ? 0.95 : 0.5 + rec.charge * 0.4;
    if (showSymbols) {
      drawColorblindMarker(ctx, 0, 0, rec.wavelength, 5.2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function renderBeams(ctx, beams = [], accessibility = null, time = 0) {
  if (!ctx || !Array.isArray(beams) || beams.length === 0) {
    return;
  }

  const reducedMotion = Boolean(accessibility?.reducedMotion);
  const colorblind = accessibility?.colorblindSymbols !== false;
  const highContrast = Boolean(accessibility?.highContrast);
  const shimmer = reducedMotion ? 0 : Math.sin(time * 7) * 0.08;

  ctx.save();
  ctx.lineCap = 'round';

  for (let i = 0; i < beams.length; i += 1) {
    const seg = beams[i];
    const palette = BEAM_COLORS[seg.wavelength] ?? BEAM_COLORS[WAVELENGTHS.CYAN];

    // 1. Wide atmospheric outer halo
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = palette.main;
    ctx.globalAlpha = (highContrast ? 0.34 : 0.22) + shimmer * 0.4;
    ctx.lineWidth = highContrast ? 11 : 9;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    // 2. Mid-body luminous beam
    ctx.globalAlpha = 0.72 + shimmer;
    ctx.lineWidth = 4.2;
    if (colorblind) {
      if (seg.wavelength === WAVELENGTHS.AMBER) {
        ctx.setLineDash([10, 5]);
      } else if (seg.wavelength === WAVELENGTHS.MAGENTA) {
        ctx.setLineDash([4, 4]);
      } else {
        ctx.setLineDash([]);
      }
      if (!reducedMotion) {
        ctx.lineDashOffset = -(time * 42);
      }
    }
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Crisp bright inner core highlight
    ctx.strokeStyle = palette.core;
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
    ctx.stroke();

    // 4. Endpoint impact flare
    const flareRadius = seg.hitKind === 'receptor' ? 6.5 : seg.hitKind === 'prism' ? 5.2 : 4.2;
    ctx.fillStyle = palette.main;
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.arc(seg.x2, seg.y2, flareRadius + shimmer * 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.core;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(seg.x2, seg.y2, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
