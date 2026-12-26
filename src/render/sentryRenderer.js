/**
 * Procedural renderer for Spore-Watcher Sentries and wall-occluded vision cones.
 * Tier 4 module — Phase 13 read-only presentation of Sentry AI states and vision polygons.
 */

import { SENTRY_ALERT_LEVELS, SENTRY_STATES } from '../entities/sentry.js';

function getConeColors(sentry) {
  if (sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT) {
    return {
      inner: 'rgba(255, 82, 92, 0.36)',
      outer: 'rgba(255, 72, 82, 0.06)',
      edge: 'rgba(255, 118, 124, 0.72)',
    };
  }
  if (
    sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS ||
    sentry.state === SENTRY_STATES.INVESTIGATE ||
    sentry.canSeeTarget
  ) {
    return {
      inner: 'rgba(245, 182, 66, 0.30)',
      outer: 'rgba(245, 182, 66, 0.05)',
      edge: 'rgba(255, 200, 92, 0.58)',
    };
  }
  if (sentry.state === SENTRY_STATES.RETURN) {
    return {
      inner: 'rgba(94, 178, 224, 0.20)',
      outer: 'rgba(94, 178, 224, 0.03)',
      edge: 'rgba(130, 204, 242, 0.42)',
    };
  }
  return {
    inner: 'rgba(120, 214, 232, 0.18)',
    outer: 'rgba(245, 182, 66, 0.03)',
    edge: 'rgba(140, 224, 236, 0.36)',
  };
}

export function renderSentryCones(ctx, sentries = [], accessibility = null) {
  if (!ctx || !Array.isArray(sentries) || sentries.length === 0) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);

  for (let i = 0; i < sentries.length; i += 1) {
    const sentry = sentries[i];
    if (!sentry || sentry.state === SENTRY_STATES.DISABLED || sentry.visionPolyLength < 3) {
      continue;
    }

    const colors = getConeColors(sentry);
    const poly = sentry.visionPoly;
    const count = sentry.visionPolyLength;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let j = 1; j < count; j += 1) {
      ctx.lineTo(poly[j].x, poly[j].y);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(
      sentry.x,
      sentry.y,
      6,
      sentry.x,
      sentry.y,
      sentry.viewRange
    );
    grad.addColorStop(0, colors.inner);
    grad.addColorStop(1, colors.outer);
    ctx.fillStyle = grad;
    ctx.fill();

    if (
      highContrast ||
      sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT ||
      sentry.state === SENTRY_STATES.INVESTIGATE ||
      sentry.canSeeTarget
    ) {
      ctx.strokeStyle = highContrast ? '#ffe082' : colors.edge;
      ctx.lineWidth = highContrast ? 1.5 : 1;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

export function renderSentries(ctx, sentries = [], accessibility = null) {
  if (!ctx || !Array.isArray(sentries) || sentries.length === 0) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);

  for (let i = 0; i < sentries.length; i += 1) {
    const sentry = sentries[i];
    if (!sentry) {
      continue;
    }

    const isDisabled = sentry.state === SENTRY_STATES.DISABLED;
    const isAlerted = sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT;
    const isInvestigating = sentry.state === SENTRY_STATES.INVESTIGATE;
    const isSuspicious = sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS;
    const isReturning = sentry.state === SENTRY_STATES.RETURN;
    const detection = Math.max(0, Math.min(1, sentry.detection || 0));
    const speed = Math.hypot(sentry.vx, sentry.vy);
    const legSwing = speed > 2 ? Math.sin(sentry.walkCycle) * 2.6 : 0;
    const hoverBob = isDisabled ? 0 : Math.sin(sentry.animationTime * 3.2 + i) * 0.7;

    ctx.save();
    ctx.translate(sentry.x, sentry.y);

    // Contact shadow
    ctx.fillStyle = 'rgba(2, 4, 8, 0.58)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 12, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(sentry.angle);
    ctx.translate(0, hoverBob * 0.35);

    // Articulated spore-watcher walker legs
    ctx.strokeStyle = isDisabled ? '#3b4654' : '#7b5c28';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4 + legSwing, -6);
    ctx.lineTo(7 + legSwing, -11);
    ctx.moveTo(-4 - legSwing, -6);
    ctx.lineTo(-7 - legSwing, -11);
    ctx.moveTo(4 - legSwing, 6);
    ctx.lineTo(7 - legSwing, 11);
    ctx.moveTo(-4 + legSwing, 6);
    ctx.lineTo(-7 + legSwing, 11);
    ctx.stroke();

    // Armored obsidian-and-brass chassis
    ctx.fillStyle = isDisabled ? '#1b222c' : '#212b38';
    ctx.strokeStyle = highContrast
      ? '#ffe082'
      : isDisabled
        ? '#4c5968'
        : isAlerted
          ? '#ff5a5f'
          : isInvestigating || isSuspicious
            ? '#f5b642'
            : '#c9973e';
    ctx.lineWidth = highContrast ? 2 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, sentry.radius ?? 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner fungal dome plate
    ctx.fillStyle = isDisabled ? '#26303d' : '#141c27';
    ctx.beginPath();
    ctx.arc(-1, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();

    // Directional optical visor eye
    const eyeColor = isDisabled
      ? '#4a5565'
      : isAlerted
        ? '#ff5a5f'
        : isInvestigating || isSuspicious || sentry.canSeeTarget
          ? '#ffbe47'
          : isReturning
            ? '#64b8e6'
            : '#3be8d0';
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(6.2, 0, 3.3, 0, Math.PI * 2);
    ctx.fill();

    if (!isDisabled) {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(7.1, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Spatial detection fill ring around sentry chassis
    if (!isDisabled && detection > 0.02) {
      const ringRadius = (sentry.radius ?? 11) + 4.5;
      ctx.strokeStyle = isAlerted ? '#ff5a5f' : '#f5b642';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * detection);
      ctx.stroke();
    }

    // Subtle status badge above chassis during ALERT, INVESTIGATE/SUSPICIOUS, or DISABLED (EMP vs OFF)
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    if (isDisabled) {
      if ((sentry.empDisableTimer ?? 0) > 0) {
        const spark = 0.65 + 0.35 * Math.sin(sentry.animationTime * 16 + i);
        ctx.strokeStyle = `rgba(92, 232, 255, ${spark.toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, (sentry.radius ?? 11) + 4, sentry.animationTime * 3, sentry.animationTime * 3 + Math.PI * 1.65);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(7, 13, 22, 0.9)';
        ctx.fillRect(-26, -29, 52, 16);
        ctx.fillStyle = '#8ef5ff';
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`EMP ${sentry.empDisableTimer.toFixed(1)}s`, 0, -17);
      } else {
        ctx.fillStyle = 'rgba(7, 13, 22, 0.88)';
        ctx.fillRect(-15, -28, 30, 15);
        ctx.fillStyle = '#b4c2d1';
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('OFF', 0, -17);
      }
    } else if (isAlerted) {
      ctx.fillStyle = 'rgba(26, 6, 10, 0.9)';
      ctx.fillRect(-8, -31, 16, 17);
      ctx.fillStyle = '#ff6b70';
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -18);
    } else if (isInvestigating || isSuspicious) {
      ctx.fillStyle = 'rgba(24, 17, 6, 0.9)';
      ctx.fillRect(-8, -30, 16, 16);
      ctx.fillStyle = '#ffc95e';
      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', 0, -18);
    }

    ctx.restore();
  }
}
