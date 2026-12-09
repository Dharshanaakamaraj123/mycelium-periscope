/**
 * Atmospheric screen-space visual effects (stealth detection warning pulse).
 * Tier 4 module — Phase 14 stealth feedback.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';
import { clamp } from '../core/math.js';

export function renderVfx(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState?.stealth) {
    return;
  }

  const stealth = worldState.stealth;
  const detection = clamp(stealth.detection ?? 0, 0, 1);
  if (detection <= 0.04) {
    return;
  }

  const highContrast = Boolean(accessibility?.highContrast);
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
