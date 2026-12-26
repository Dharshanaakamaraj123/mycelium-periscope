/**
 * In-game screen-space HUD overlay: chamber intro banner, stealth detection gauge,
 * chamber countdown timer, clickable quick controls, stance indicators, and footer status.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, STEALTH_CONFIG } from '../config.js';
import { clamp } from '../core/math.js';

export function formatTimerSeconds(totalSec) {
  const safe = Math.max(0, Math.ceil(typeof totalSec === 'number' && Number.isFinite(totalSec) ? totalSec : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getHudButtons(worldState) {
  const emp = worldState?.emp;
  const empVisible = Boolean(emp && emp.enabled !== false);
  const buttons = [
    { id: 'lantern', x: 580, y: 12, w: 88, h: 26 },
    { id: 'mute', x: 674, y: 12, w: 46, h: 26 },
    { id: 'pause', x: 726, y: 12, w: 50, h: 26 },
  ];
  if (empVisible) {
    buttons.push({ id: 'emp', x: CANVAS_WIDTH - 178, y: 12, w: 164, h: 44 });
  }
  return buttons;
}

function getStealthVisuals(stealth) {
  const detection = clamp(stealth?.detection ?? 0, 0, 1);
  const suspicionAt = stealth?.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold;
  const alertAt = stealth?.alertThreshold ?? STEALTH_CONFIG.alertThreshold;

  if (detection >= alertAt) {
    return {
      label: 'ALERT!',
      color: '#ff6368',
      border: 'rgba(255, 99, 104, 0.85)',
    };
  }
  if (detection >= suspicionAt || (stealth?.activeSightings ?? 0) > 0) {
    return {
      label: 'SUSPICIOUS',
      color: '#ffc14d',
      border: 'rgba(255, 193, 77, 0.78)',
    };
  }
  if (detection > 0.02) {
    return {
      label: 'CAUTIOUS',
      color: '#edd277',
      border: 'rgba(237, 210, 119, 0.62)',
    };
  }
  return {
    label: 'HIDDEN',
    color: '#4ef0d9',
    border: 'rgba(78, 240, 217, 0.48)',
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
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(6, 10, 17, 0.92)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = highContrast ? visuals.color : visuals.border;
  ctx.lineWidth = highContrast ? 1.8 : 1.1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = visuals.color;
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`STEALTH · ${visuals.label}`, boxX + 10, boxY + 17);

  ctx.textAlign = 'right';
  ctx.fillStyle = detection > 0.01 ? visuals.color : '#c4d8e6';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${pct}%`, boxX + boxW - 10, boxY + 17);

  const barX = boxX + 10;
  const barY = boxY + 25;
  const barW = boxW - 20;
  const barH = 9;

  ctx.fillStyle = 'rgba(18, 27, 40, 0.95)';
  ctx.fillRect(barX, barY, barW, barH);

  if (detection > 0.005) {
    ctx.fillStyle = visuals.color;
    ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * detection)), barH);
  }

  ctx.fillStyle = 'rgba(220, 232, 245, 0.65)';
  ctx.fillRect(Math.round(barX + barW * suspicionAt), barY - 1, 1, barH + 2);
  ctx.fillRect(Math.round(barX + barW * alertAt), barY - 1, 1, barH + 2);

  // Stance badges right of Stealth card (cols ~236..384)
  let badgeX = boxX + boxW + 8;
  if (player?.isSneaking) {
    ctx.fillStyle = 'rgba(6, 14, 20, 0.92)';
    ctx.fillRect(badgeX, boxY, 64, 22);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.68)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, boxY, 64, 22);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5cf5df';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SNEAK', badgeX + 32, boxY + 15);
    badgeX += 70;
  }

  const sporeExposure = clamp(player?.sporeExposure ?? 0, 0, 1);
  if ((player?.sporeEffectTimer ?? 0) > 0 || sporeExposure > 0.03) {
    ctx.fillStyle = 'rgba(22, 26, 10, 0.92)';
    ctx.fillRect(badgeX, boxY, 92, 22);
    ctx.strokeStyle = 'rgba(182, 214, 72, 0.78)';
    ctx.lineWidth = 1;
    ctx.strokeRect(badgeX, boxY, 92, 22);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d3ef6b';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      (player?.sporeEffectTimer ?? 0) > 0 ? 'SPORES' : `HAZE ${Math.round(sporeExposure * 100)}%`,
      badgeX + 46,
      boxY + 15
    );
  }

  if ((stealth?.activeSightings ?? 0) > 0) {
    const pulse = accessibility?.reducedMotion
      ? 1
      : 0.78 + 0.22 * Math.sin(stealth?.pulseTimer ?? 0);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = 'rgba(18, 8, 12, 0.9)';
    ctx.fillRect(CANVAS_WIDTH * 0.5 - 170, 62, 340, 24);
    ctx.textAlign = 'center';
    ctx.fillStyle = detection >= alertAt ? '#ff686d' : '#ffc554';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    const warnText =
      detection >= alertAt
        ? 'SENTRY ALERTED — BREAK LINE OF SIGHT'
        : 'IN SENTRY VISION — MOVE BEHIND COVER';
    ctx.fillText(warnText, CANVAS_WIDTH * 0.5, 78);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function renderTimerHud(ctx, worldState, accessibility = null) {
  if (typeof worldState?.timeRemainingSec !== 'number') {
    return;
  }
  const remaining = Math.max(0, worldState.timeRemainingSec);
  const low = remaining <= 30;
  const critical = remaining <= 10;
  const highContrast = Boolean(accessibility?.highContrast);

  const boxW = 160;
  const boxH = 44;
  const boxX = Math.round(CANVAS_WIDTH * 0.5 - boxW * 0.5);
  const boxY = 12;

  const accent = critical ? '#ff6368' : low ? '#ffc14d' : '#eefcf9';
  const border = highContrast
    ? '#ffffff'
    : critical
      ? 'rgba(255, 99, 104, 0.85)'
      : low
        ? 'rgba(255, 193, 77, 0.75)'
        : 'rgba(59, 232, 208, 0.48)';

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(6, 10, 17, 0.92)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = border;
  ctx.lineWidth = highContrast ? 1.8 : 1.1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  ctx.textAlign = 'center';
  ctx.fillStyle = critical ? '#ff9ca0' : '#a8c2d4';
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('CHAMBER TIMER', boxX + boxW * 0.5, boxY + 15);

  ctx.fillStyle = accent;
  ctx.font = '700 18px "Consolas", "Courier New", monospace';
  ctx.fillText(formatTimerSeconds(remaining), boxX + boxW * 0.5, boxY + 37);
  ctx.restore();
}

function renderQuickButtons(ctx, worldState, accessibility = null) {
  const player = worldState?.player;
  const muted = Boolean(accessibility?.muted);
  const highContrast = Boolean(accessibility?.highContrast);
  const hoveredId = worldState?.hoveredHudId ?? null;

  const buttons = [
    {
      id: 'lantern',
      x: 580,
      y: 12,
      w: 88,
      h: 26,
      label: player?.lanternBright ? 'LIGHT [F]' : 'DIM [F]',
      color: player?.lanternBright ? '#ffc759' : '#65f0db',
      border: player?.lanternBright ? 'rgba(255, 199, 89, 0.75)' : 'rgba(59, 232, 208, 0.55)',
    },
    {
      id: 'mute',
      x: 674,
      y: 12,
      w: 46,
      h: 26,
      label: muted ? 'OFF' : 'SFX',
      color: muted ? '#ffb45c' : '#cde4f2',
      border: muted ? 'rgba(255, 180, 92, 0.7)' : 'rgba(110, 150, 176, 0.55)',
    },
    {
      id: 'pause',
      x: 726,
      y: 12,
      w: 50,
      h: 26,
      label: 'PAUSE',
      color: '#dcebf5',
      border: 'rgba(110, 150, 176, 0.55)',
    },
  ];

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  for (let i = 0; i < buttons.length; i += 1) {
    const b = buttons[i];
    const hovered = hoveredId === b.id;
    ctx.fillStyle = hovered ? 'rgba(20, 44, 58, 0.96)' : 'rgba(6, 10, 17, 0.92)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = hovered || highContrast ? '#65f0db' : b.border;
    ctx.lineWidth = hovered ? 1.5 : 1;
    ctx.strokeRect(b.x, b.y, b.w, b.h);

    ctx.textAlign = 'center';
    ctx.fillStyle = b.color;
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(b.label, Math.round(b.x + b.w * 0.5), b.y + 17);
  }
  ctx.restore();
}

function renderEmpHud(ctx, worldState, accessibility = null) {
  const emp = worldState?.emp;
  if (!emp || emp.enabled === false) {
    return;
  }

  const highContrast = Boolean(accessibility?.highContrast);
  const hovered = worldState?.hoveredHudId === 'emp';
  const remaining = Math.max(0, emp.cooldownRemaining ?? 0);
  const duration = Math.max(0.1, emp.cooldownDuration ?? 8);
  const ready = remaining <= 0.01;
  const chargeRatio = ready ? 1 : clamp(1 - remaining / duration, 0, 1);

  const boxW = 164;
  const boxH = 44;
  const boxX = CANVAS_WIDTH - boxW - 14;
  const boxY = 12;

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = hovered && ready ? 'rgba(14, 34, 48, 0.96)' : 'rgba(6, 10, 17, 0.92)';
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = highContrast
    ? '#8ef3ff'
    : ready
      ? 'rgba(82, 220, 255, 0.72)'
      : 'rgba(82, 152, 210, 0.48)';
  ctx.lineWidth = highContrast || hovered ? 1.8 : 1.1;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = ready ? '#75ebff' : '#9cc2de';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('EMP [X]', boxX + 10, boxY + 17);

  ctx.textAlign = 'right';
  ctx.fillStyle = ready ? '#a3f8ff' : '#cfe2ef';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ready ? 'READY' : `${remaining.toFixed(1)}s`, boxX + boxW - 10, boxY + 17);

  const barX = boxX + 10;
  const barY = boxY + 25;
  const barW = boxW - 20;
  const barH = 9;

  ctx.fillStyle = 'rgba(18, 27, 40, 0.95)';
  ctx.fillRect(barX, barY, barW, barH);

  ctx.fillStyle = ready ? '#5ce1ff' : '#4396cc';
  ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * chargeRatio)), barH);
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
  renderTimerHud(ctx, worldState, accessibility);
  renderQuickButtons(ctx, worldState, accessibility);
  renderEmpHud(ctx, worldState, accessibility);

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // Level introduction banner (placed cleanly below top HUD bar)
  if (introTimer > 0 && (worldState.stealth?.activeSightings ?? 0) === 0) {
    const fade = accessibility?.reducedMotion ? 1 : Math.min(1, introTimer / 0.8);
    ctx.globalAlpha = fade;
    const bannerX = Math.round(CANVAS_WIDTH * 0.5 - 300);
    ctx.fillStyle = 'rgba(6, 11, 18, 0.94)';
    ctx.fillRect(bannerX, 66, 600, 52);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(bannerX, 66, 600, 52);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#5cf5df';
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      `CHAMBER 0${level?.id ?? 1} · ${(level?.name ?? 'The Fungal Entrance').toUpperCase()}`,
      Math.round(CANVAS_WIDTH * 0.5),
      86
    );

    ctx.fillStyle = '#d4e4f0';
    ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      level?.introHint ?? 'Rotate prism stalks (Q/E or Click) to bridge chasms and open the Exit Portal.',
      Math.round(CANVAS_WIDTH * 0.5),
      106,
      580
    );
    ctx.globalAlpha = 1;
  }

  // Two-row status and controls footer
  const footerY = CANVAS_HEIGHT - 38;
  ctx.fillStyle = 'rgba(5, 8, 14, 0.94)';
  ctx.fillRect(0, footerY, CANVAS_WIDTH, CANVAS_HEIGHT - footerY);
  ctx.strokeStyle = accessibility?.highContrast
    ? 'rgba(220, 250, 255, 0.82)'
    : 'rgba(59, 232, 208, 0.45)';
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
  ctx.fillStyle = accessibility?.highContrast ? '#ffffff' : '#7bf5e4';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(chamberStatus, 16, footerY + 16, 460);

  ctx.textAlign = 'right';
  ctx.fillStyle = accessibility?.highContrast ? '#ffffff' : '#e2edf5';
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    progressStatus,
    CANVAS_WIDTH - 16,
    footerY + 16,
    450
  );

  ctx.textAlign = 'center';
  ctx.fillStyle = accessibility?.highContrast ? '#ffffff' : '#bfd1df';
  ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    'MOVE WASD/ARROWS/CLICK · SNEAK SHIFT · ROTATE Q/E/CLICK · PEEK TAB/C/R-HOLD · EMP X · LIGHT F · PAUSE ESC',
    Math.round(CANVAS_WIDTH * 0.5),
    CANVAS_HEIGHT - 7,
    CANVAS_WIDTH - 24
  );
  ctx.restore();
}
