/**
 * Atmospheric world-space EMP VFX (pylons, telegraphs, expanding pulses)
 * and screen-space stealth/EMP overlays.
 * Tier 4 module — Phase 14 & Phase 15 visual feedback.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';
import { clamp } from '../core/math.js';

export function renderEmpWorldVfx(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);
  const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
  const pulses = Array.isArray(worldState.emp?.pulses) ? worldState.emp.pulses : [];

  for (let i = 0; i < pylons.length; i += 1) {
    const pylon = pylons[i];
    if (!pylon) {
      continue;
    }

    ctx.save();
    ctx.translate(pylon.x, pylon.y);

    // Subtle ground range ring during active telegraph warning
    if (pylon.isWarning) {
      const warnAlpha = 0.22 + 0.35 * pylon.warningProgress;
      ctx.strokeStyle = `rgba(82, 184, 255, ${warnAlpha.toFixed(3)})`;
      ctx.lineWidth = highContrast ? 2 : 1.25;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, pylon.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Contracting inner telegraph timing ring
      const innerR = Math.max(8, pylon.radius * (1 - pylon.warningProgress));
      ctx.strokeStyle = 'rgba(118, 232, 255, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Pylon base housing (obsidian + copper-cyan coil)
    ctx.fillStyle = '#121b28';
    ctx.strokeStyle = highContrast
      ? '#9ef4ff'
      : pylon.isWarning
        ? '#67e8ff'
        : pylon.active
          ? '#4298d6'
          : '#495668';
    ctx.lineWidth = highContrast ? 2 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, pylon.bodyRadius ?? 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing capacitor core
    const pulse = pylon.active ? 0.65 + 0.35 * Math.sin(pylon.animationTime * 5 + i) : 0.2;
    ctx.fillStyle = pylon.isWarning
      ? `rgba(142, 245, 255, ${pulse.toFixed(3)})`
      : pylon.active
        ? `rgba(70, 186, 255, ${pulse.toFixed(3)})`
        : 'rgba(90, 108, 130, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, pylon.isWarning ? 6.2 : 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Expanding electromagnetic shockwave rings
  for (let i = 0; i < pulses.length; i += 1) {
    const pulse = pulses[i];
    if (!pulse?.active || pulse.alpha <= 0.01) {
      continue;
    }

    const r = Math.max(4, pulse.radius);
    const alpha = clamp(pulse.alpha, 0, 1);

    ctx.save();
    ctx.translate(pulse.x, pulse.y);

    // Atmospheric radial cyan/blue energy wash
    const grad = ctx.createRadialGradient(0, 0, Math.max(1, r * 0.45), 0, 0, r);
    grad.addColorStop(0, 'rgba(56, 178, 255, 0)');
    grad.addColorStop(0.78, `rgba(56, 198, 255, ${(alpha * 0.16).toFixed(3)})`);
    grad.addColorStop(1, `rgba(126, 244, 255, ${(alpha * 0.34).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Primary crisp outer shockwave edge
    ctx.strokeStyle = `rgba(116, 238, 255, ${(alpha * 0.92).toFixed(3)})`;
    ctx.lineWidth = highContrast ? 3 : 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Secondary harmonic inner ring
    if (r > 20) {
      ctx.strokeStyle = `rgba(74, 152, 255, ${(alpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crackling arc segments on wavefront
    ctx.strokeStyle = `rgba(214, 252, 255, ${(alpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    const arcCount = 6;
    const spin = pulse.radius * 0.025;
    for (let a = 0; a < arcCount; a += 1) {
      const startAng = spin + (a * Math.PI * 2) / arcCount;
      ctx.beginPath();
      ctx.arc(0, 0, r, startAng, startAng + 0.18);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function renderVfx(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState) {
    return;
  }

  const highContrast = Boolean(accessibility?.highContrast);

  // Subtle screen-space cyan discharge flash when an EMP wave expands near launch
  const pulses = Array.isArray(worldState.emp?.pulses) ? worldState.emp.pulses : [];
  for (let i = 0; i < pulses.length; i += 1) {
    const p = pulses[i];
    if (p?.active && p.source === 'player' && p.radius < p.maxRadius * 0.55) {
      const flashAlpha = clamp((1 - p.radius / (p.maxRadius * 0.55)) * 0.22, 0, 0.22);
      ctx.save();
      ctx.strokeStyle = `rgba(92, 228, 255, ${flashAlpha.toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, CANVAS_WIDTH - 6, CANVAS_HEIGHT - 6);
      ctx.restore();
      break;
    }
  }

  const stealth = worldState.stealth;
  if (!stealth) {
    return;
  }

  const detection = clamp(stealth.detection ?? 0, 0, 1);
  if (detection <= 0.04) {
    return;
  }

  const pulse = 0.78 + 0.22 * Math.sin(stealth.pulseTimer ?? 0);
  const isAlert = detection >= (stealth.alertThreshold ?? 0.65);
  const alpha = clamp(detection * 0.42 * pulse, 0, 0.48);

  const edgeColor = isAlert
    ? `rgba(255, 68, 82, ${alpha.toFixed(3)})`
    : `rgba(245, 178, 56, ${(alpha * 0.8).toFixed(3)})`;

  ctx.save();
  const grad = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.5,
    CANVAS_HEIGHT * 0.32,
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.5,
    CANVAS_WIDTH * 0.62
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, edgeColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  if (isAlert || highContrast) {
    ctx.strokeStyle = isAlert ? 'rgba(255, 86, 98, 0.55)' : 'rgba(245, 182, 66, 0.45)';
    ctx.lineWidth = highContrast ? 3 : 2;
    ctx.strokeRect(2, 2, CANVAS_WIDTH - 4, CANVAS_HEIGHT - 4);
  }
  ctx.restore();
}
