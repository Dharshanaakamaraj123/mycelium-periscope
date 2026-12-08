/**
 * Procedural renderer for Hidden Hyphae Bridges, Safe Corridors, and seal-linked Exit Portals.
 * Tier 4 module — Phase 11 bioluminescent filament weaving, lantern hints, and warning flickers.
 */

import { TILE_SIZE } from '../config.js';
import { HYPHAE_KINDS } from '../entities/hyphaeBridge.js';

function renderBridgeTile(ctx, col, row, ts, bridge, player, accessibility, time) {
  const x = col * ts;
  const y = row * ts;
  const cx = x + ts * 0.5;
  const cy = y + ts * 0.5;
  const progress = bridge.revealProgress;
  const highContrast = Boolean(accessibility?.highContrast);
  const reducedMotion = Boolean(accessibility?.reducedMotion);
  const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(bridge.pulsePhase + col * 0.7 + row * 0.5);

  // Unrevealed state: subtle submerged anchors, enhanced when Biolume Lantern is Bright
  if (progress <= 0.02) {
    const hintAlpha = player?.lanternBright ? 0.38 : 0.1;
    ctx.save();
    ctx.strokeStyle = highContrast ? '#7ef2ff' : '#3be8d0';
    ctx.globalAlpha = hintAlpha;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.strokeRect(x + 4, y + 4, ts - 8, ts - 8);
    ctx.setLineDash([]);

    ctx.fillStyle = '#3be8d0';
    ctx.beginPath();
    ctx.arc(x + 5, cy, 1.8, 0, Math.PI * 2);
    ctx.arc(x + ts - 5, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Warning flicker when power drops while player stands on an unlatched bridge
  let flickerAlpha = 1;
  let strandColor = '#3be8d0';
  let coreColor = '#b9fff4';
  if (bridge.isFlickering) {
    const blink = reducedMotion ? 0.6 : 0.45 + 0.55 * Math.abs(Math.sin(time * 20));
    flickerAlpha = blink;
    strandColor = '#ff8b4d';
    coreColor = '#ffe2b8';
  }

  ctx.save();
  ctx.globalAlpha = Math.min(1, progress) * flickerAlpha;

  // Translucent woven mycelial walkway pad
  const padInset = (1 - Math.min(1, progress)) * 8 + 2;
  ctx.fillStyle = bridge.isFlickering
    ? 'rgba(84, 38, 22, 0.78)'
    : `rgba(18, 56, 62, ${(0.72 + pulse * 0.14).toFixed(3)})`;
  ctx.fillRect(x + 1, y + padInset, ts - 2, ts - padInset * 2);

  // Glowing fungal border edges
  ctx.strokeStyle = highContrast ? '#ffffff' : strandColor;
  ctx.lineWidth = highContrast ? 2 : 1.4;
  ctx.strokeRect(x + 1.5, y + padInset + 0.5, ts - 3, ts - padInset * 2 - 1);

  // Interlaced organic hyphae strands
  ctx.strokeStyle = coreColor;
  ctx.globalAlpha = Math.min(1, progress) * flickerAlpha * (0.55 + pulse * 0.25);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + 8);
  ctx.bezierCurveTo(cx - 4, cy + 7, cx + 4, cy - 7, x + ts - 2, y + ts - 8);
  ctx.moveTo(x + 2, y + ts - 8);
  ctx.bezierCurveTo(cx - 4, cy - 7, cx + 4, cy + 7, x + ts - 2, y + 8);
  ctx.stroke();

  // Bioluminescent mycelial spore nodes
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(cx - 6, cy, 1.8, 0, Math.PI * 2);
  ctx.arc(cx + 6, cy, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderCorridorTile(ctx, col, row, ts, bridge, player, accessibility) {
  const x = col * ts;
  const y = row * ts;
  const progress = bridge.revealProgress;
  const highContrast = Boolean(accessibility?.highContrast);

  if (progress <= 0.02) {
    if (!player?.lanternBright && !highContrast) {
      return;
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 182, 66, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x + 3, y + 3, ts - 6, ts - 6);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = Math.min(1, progress);
  ctx.fillStyle = 'rgba(59, 232, 208, 0.14)';
  ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);

  ctx.strokeStyle = highContrast ? '#9effef' : 'rgba(59, 232, 208, 0.55)';
  ctx.lineWidth = highContrast ? 1.8 : 1.1;
  ctx.strokeRect(x + 2.5, y + 2.5, ts - 5, ts - 5);

  // Subtle floor lattice veins
  ctx.strokeStyle = 'rgba(184, 255, 243, 0.35)';
  ctx.beginPath();
  ctx.moveTo(x + 5, y + ts * 0.5);
  ctx.lineTo(x + ts - 5, y + ts * 0.5);
  ctx.moveTo(x + ts * 0.5, y + 5);
  ctx.lineTo(x + ts * 0.5, y + ts - 5);
  ctx.stroke();
  ctx.restore();
}

export function renderHyphaeNetwork(ctx, bridges = [], player = null, accessibility = null, time = 0) {
  if (!ctx || !Array.isArray(bridges) || bridges.length === 0) {
    return;
  }
  const ts = TILE_SIZE;

  for (let i = 0; i < bridges.length; i += 1) {
    const bridge = bridges[i];
    if (!bridge || !Array.isArray(bridge.tiles)) {
      continue;
    }
    for (let j = 0; j < bridge.tiles.length; j += 1) {
      const tile = bridge.tiles[j];
      if (bridge.kind === HYPHAE_KINDS.CORRIDOR) {
        renderCorridorTile(ctx, tile.col, tile.row, ts, bridge, player, accessibility);
      } else {
        renderBridgeTile(ctx, tile.col, tile.row, ts, bridge, player, accessibility, time);
      }
    }
  }
}

export function renderExitPortal(ctx, portal, accessibility = null) {
  if (!ctx || !portal) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);
  const pulse = 0.5 + 0.5 * Math.sin(portal.pulsePhase);
  const bloom = portal.bloomProgress ?? 0;

  ctx.save();
  ctx.translate(portal.x, portal.y);

  // Outer stone ring
  ctx.fillStyle = '#0d1522';
  ctx.strokeStyle = portal.open ? '#3be8d0' : highContrast ? '#b4c6d8' : '#3a4e64';
  ctx.lineWidth = highContrast ? 2.2 : 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (bloom > 0.02) {
    // Open swirling vortex
    ctx.fillStyle = `rgba(59, 232, 208, ${(0.28 + pulse * 0.2).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, 12 * bloom, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#d4fff8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 7 * bloom, portal.pulsePhase, portal.pulsePhase + Math.PI * 1.4);
    ctx.stroke();
  } else {
    // Sealed core rune
    ctx.strokeStyle = 'rgba(245, 182, 66, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
