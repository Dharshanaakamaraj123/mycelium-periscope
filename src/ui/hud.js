/**
 * In-game screen-space HUD overlay: chamber intro banner, stealth detection gauge,
 * stance indicators, receptor progress, portal status, and keyboard prompts.
 * Tier 4 module — Phase 14 stealth HUD integration (expanded in Phase 25).
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, STEALTH_CONFIG } from '../config.js';
import { clamp } from '../core/math.js';

function getStealthVisuals(stealth) {
  const detection = clamp(stealth?.detection ?? 0, 0, 1);
  const suspicionAt = stealth?.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold;
  const alertAt = stealth?.alertThreshold ?? STEALTH_CONFIG.alertThreshold;

  if (detection >= alertAt) {
    return {
      label: 'ALERT!',
      color: '#ff5a5f',
      border: 'rgba(255, 90, 95, 0.78)',
      glow: 'rgba(255, 90, 95, 0.24)',
    };
  }
  if (detection >= suspicionAt || (stealth?.activeSightings ?? 0) > 0) {
    return {
      label: 'SUSPICIOUS',
      color: '#f5b642',
      border: 'rgba(245, 182, 66, 0.7)',
      glow: 'rgba(245, 182, 66, 0.18)',
    };
  }
  if (detection > 0.02) {
    return {
      label: 'CAUTIOUS',
      color: '#e6c86e',
      border: 'rgba(230, 200, 110, 0.55)',
      glow: 'rgba(230, 200, 110, 0.12)',
    };
  }
  return {
    label: 'HIDDEN',
    color: '#3be8d0',
    border: 'rgba(59, 232, 208, 0.42)',
    glow: 'rgba(59, 232, 208, 0.08)',
  };
}

function renderStealthMeter(ctx, worldState, accessibility = null) {
  const player = worldState?.player;
  const stealth = worldState?.stealth;
  const detection = clamp(stealth?.detection ?? 0, 0, 1);
  const pct = Math.round(detection * 100);
  const visuals = getStealthVisuals(stealth);
  const suspicionAt = stealth?.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold;
  const alertAt = stealth?.alertThreshold ?? STEALTH_CONFIG.alertThreshold;
  const highContrast = Boolean(accessibility?.highContrast);

  const boxX = 14;
  const boxY = 12;
  const boxW = 214;
  const boxH = 44;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 17, 0.86)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = highContrast ? visuals.color : visuals.border;
  ctx.lineWidth = highContrast ? 1.8 : 1.1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  // Header status + percentage
  ctx.textAlign = 'left';
  ctx.fillStyle = visuals.color;
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`STEALTH · ${visuals.label}`, boxX + 10, boxY + 17);

  ctx.textAlign = 'right';
  ctx.fillStyle = detection > 0.01 ? visuals.color : '#8aa3b8';
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${pct}%`, boxX + boxW - 10, boxY + 17);

  // Bar track
  const barX = boxX + 10;
  const barY = boxY + 25;
  const barW = boxW - 20;
  const barH = 9;

  ctx.fillStyle = 'rgba(18, 27, 40, 0.95)';
  ctx.fillRect(barX, barY, barW, barH);

  if (detection > 0.005) {
    ctx.fillStyle = visuals.color;
    ctx.fillRect(barX, barY, Math.max(2, barW * detection), barH);
  }

  // Suspicion & alert threshold ticks
  ctx.fillStyle = 'rgba(220, 232, 245, 0.55)';
  ctx.fillRect(barX + barW * suspicionAt - 0.5, barY - 1, 1, barH + 2);
  ctx.fillRect(barX + barW * alertAt - 0.5, barY - 1, 1, barH + 2);

  // Stance badges alongside gauge
  let badgeX = boxX + boxW + 8;
  if (player?.isSneaking) {
    ctx.fillStyle = 'rgba(6, 14, 20, 0.85)';
    ctx.fillRect(badgeX, boxY, 64, 20);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, boxY, 64, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SNEAK', badgeX + 32, boxY + 14);
    badgeX += 70;
  }

  if (player?.lanternBright) {
    ctx.fillStyle = 'rgba(20, 14, 8, 0.85)';
    ctx.fillRect(badgeX, boxY, 94, 20);
    ctx.strokeStyle = 'rgba(245, 182, 66, 0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, boxY, 94, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5b642';
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('LANTERN HIGH', badgeX + 47, boxY + 14);
    badgeX += 100;
  }

  const sporeExposure = clamp(player?.sporeExposure ?? 0, 0, 1);
  if ((player?.sporeEffectTimer ?? 0) > 0 || sporeExposure > 0.03) {
    ctx.fillStyle = 'rgba(22, 26, 10, 0.88)';
    ctx.fillRect(badgeX, boxY, 104, 20);
    ctx.strokeStyle = 'rgba(182, 214, 72, 0.72)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, boxY, 104, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c8e65c';
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      (player?.sporeEffectTimer ?? 0) > 0 ? 'SPORES · SLOW' : `HAZE ${Math.round(sporeExposure * 100)}%`,
      badgeX + 52,
      boxY + 14
    );
  }

  // Subtle top warning banner when spotted
  if ((stealth?.activeSightings ?? 0) > 0) {
    const pulse = accessibility?.reducedMotion
      ? 1
      : 0.72 + 0.28 * Math.sin(stealth?.pulseTimer ?? 0);
    ctx.globalAlpha = pulse;
    ctx.textAlign = 'center';
    ctx.fillStyle = detection >= alertAt ? '#ff5a5f' : '#f5b642';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    const warnText =
      detection >= alertAt
        ? '! SENTRY ALERTED — BREAK LINE OF SIGHT !'
        : '• IN SENTRY VISION — MOVE BEHIND COVER •';
    ctx.fillText(warnText, CANVAS_WIDTH * 0.5, 28);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function renderEmpHud(ctx, worldState, accessibility = null) {
  const emp = worldState?.emp;
  if (!emp || emp.enabled === false) {
    return;
  }

  const highContrast = Boolean(accessibility?.highContrast);
  const remaining = Math.max(0, emp.cooldownRemaining ?? 0);
  const duration = Math.max(0.1, emp.cooldownDuration ?? 8);
  const ready = remaining <= 0.01;
  const chargeRatio = ready ? 1 : clamp(1 - remaining / duration, 0, 1);

  const boxW = 176;
  const boxH = 44;
  const boxX = CANVAS_WIDTH - boxW - 14;
  const boxY = 12;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 10, 17, 0.86)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = highContrast
    ? '#8ef3ff'
    : ready
      ? 'rgba(82, 220, 255, 0.62)'
      : 'rgba(82, 152, 210, 0.36)';
  ctx.lineWidth = highContrast ? 1.8 : 1.1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = ready ? '#63e8ff' : '#7ba6c7';
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('EMP [X]', boxX + 10, boxY + 17);

  ctx.textAlign = 'right';
  ctx.fillStyle = ready ? '#8ef5ff' : '#a9c0d4';
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ready ? 'READY' : `${remaining.toFixed(1)}s`, boxX + boxW - 10, boxY + 17);

  const barX = boxX + 10;
  const barY = boxY + 25;
  const barW = boxW - 20;
  const barH = 9;

  ctx.fillStyle = 'rgba(18, 27, 40, 0.95)';
  ctx.fillRect(barX, barY, barW, barH);

  ctx.fillStyle = ready ? '#5ce1ff' : '#3a84b8';
  ctx.fillRect(barX, barY, Math.max(2, barW * chargeRatio), barH);
  ctx.restore();
}

export function renderHud(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState?.player) {
    return;
  }

  const { level, tilemap, player, camera, receptors = [], exitPortal = null, introTimer = 0 } = worldState;
  const tilePos = tilemap ? tilemap.worldToTile(player.x, player.y) : { col: 0, row: 0 };
  const modeLabel = camera?.isPeeking ? 'PEEKING' : player.animationState.toUpperCase();

  let activeReceptors = 0;
  for (let i = 0; i < receptors.length; i += 1) {
    if (receptors[i].active) {
      activeReceptors += 1;
    }
  }

  const portalStatus = exitPortal?.open ? 'PORTAL OPEN' : 'PORTAL SEALED';

  renderStealthMeter(ctx, worldState, accessibility);
  renderEmpHud(ctx, worldState, accessibility);

  ctx.save();

  // Level introduction banner (shifted slightly below top gauge area if active)
  if (introTimer > 0 && (worldState.stealth?.activeSightings ?? 0) === 0) {
    const fade = accessibility?.reducedMotion ? 1 : Math.min(1, introTimer / 0.8);
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(6, 11, 18, 0.88)';
    ctx.fillRect(CANVAS_WIDTH * 0.5 - 290, 64, 580, 50);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(CANVAS_WIDTH * 0.5 - 290, 64, 580, 50);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      `CHAMBER 0${level?.id ?? 1} · ${(level?.name ?? 'The Fungal Entrance').toUpperCase()}`,
      CANVAS_WIDTH * 0.5,
      83
    );

    ctx.fillStyle = '#b9d0e0';
    ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      level?.introHint ?? 'Rotate prism stalks (Q/E) to bridge chasms and open the Exit Portal.',
      CANVAS_WIDTH * 0.5,
      103
    );
    ctx.globalAlpha = 1;
  }

  // Two-row status and controls footer
  const footerY = CANVAS_HEIGHT - 38;
  ctx.fillStyle = 'rgba(5, 8, 14, 0.88)';
  ctx.fillRect(0, footerY, CANVAS_WIDTH, CANVAS_HEIGHT - footerY);
  ctx.strokeStyle = accessibility?.highContrast
    ? 'rgba(220, 250, 255, 0.72)'
    : 'rgba(59, 232, 208, 0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerY);
  ctx.lineTo(CANVAS_WIDTH, footerY);
  ctx.stroke();

  const chamberStatus =
    `0${level?.id ?? 1} · ${level?.name ?? 'The Fungal Entrance'} · ` +
    `${player.isSneaking ? 'SNEAK' : modeLabel} · LANTERN ${player.lanternBright ? 'BRIGHT' : 'DIM'}`;
  const checkpointStatus = worldState.activeCheckpoint?.id ?? 'NONE';
  const progressStatus =
    `SEALS ${activeReceptors}/${receptors.length} · ${portalStatus} · ` +
    `CHECKPOINT ${checkpointStatus} · TILE ${tilePos.col},${tilePos.row}`;

  ctx.textAlign = 'left';
  ctx.fillStyle = accessibility?.highContrast ? '#ffffff' : '#72f1df';
  ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(chamberStatus, 16, footerY + 16, 460);

  ctx.textAlign = 'right';
  ctx.fillStyle = accessibility?.highContrast ? '#ffffff' : '#d0e0e9';
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    progressStatus,
    CANVAS_WIDTH - 16,
    footerY + 16,
    450
  );

  ctx.textAlign = 'center';
  ctx.fillStyle = accessibility?.highContrast ? '#eaf6ff' : '#a9bdcc';
  ctx.font = '500 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    'MOVE WASD/ARROWS  ·  SNEAK SHIFT  ·  ROTATE Q/E  ·  PEEK TAB/C  ·  EMP X  ·  LANTERN F  ·  M MUTE  ·  R RESTART  ·  ESC PAUSE',
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 8,
    CANVAS_WIDTH - 24
  );
  ctx.restore();
}
