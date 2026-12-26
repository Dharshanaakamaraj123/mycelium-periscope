/**
 * Atmospheric world-space EMP VFX (pylons, telegraphs, expanding pulses)
 * and screen-space stealth/EMP overlays.
 * Tier 4 module — Phase 14 & Phase 15 visual feedback.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';
import { clamp } from '../core/math.js';
import { SPORE_TRAP_STATES } from '../entities/sporeTrap.js';

const MAX_WORLD_GLOWS = 24;
const COLOR_CHANNEL_CACHE = new Map();
const SPORE_CAP_OFFSETS = Object.freeze([
  Object.freeze({ x: -3.5, y: -2.2, r: 2.8 }),
  Object.freeze({ x: 3.6, y: -1.8, r: 2.5 }),
  Object.freeze({ x: 0.2, y: 3.4, r: 3.0 }),
]);
const WAVELENGTH_COLORS = Object.freeze({
  cyan: '#3be8d0',
  amber: '#f5b642',
  magenta: '#ff5cb8',
});

function colorChannels(color) {
  const key = typeof color === 'string' ? color : '';
  const cached = COLOR_CHANNEL_CACHE.get(key);
  if (cached) {
    return cached;
  }
  const match = /^#?([\da-f]{6})$/i.exec(key);
  if (!match) {
    COLOR_CHANNEL_CACHE.set(key, '59, 232, 208');
    return '59, 232, 208';
  }
  const value = Number.parseInt(match[1], 16);
  const channels = `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
  COLOR_CHANNEL_CACHE.set(key, channels);
  return channels;
}

function renderGlow(ctx, x, y, radius, color, alpha, phase, time, reducedMotion) {
  const pulse = reducedMotion ? 0.78 : 0.78 + 0.22 * Math.sin(time * 1.7 + phase);
  const rgb = colorChannels(color);
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, `rgba(${rgb}, ${(alpha * pulse).toFixed(3)})`);
  glow.addColorStop(0.38, `rgba(${rgb}, ${(alpha * pulse * 0.34).toFixed(3)})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function renderWorldGlows(ctx, worldState, accessibility = null, time = 0) {
  if (!ctx || !worldState) {
    return;
  }

  const reducedMotion = Boolean(accessibility?.reducedMotion);
  const highContrast = Boolean(accessibility?.highContrast);
  const alphaScale = highContrast ? 0.72 : 1;
  const levelAccent = worldState.level?.palette?.accentGlow ?? '#3be8d0';
  let count = 0;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const emitters = Array.isArray(worldState.emitters) ? worldState.emitters : [];
  for (let i = 0; i < emitters.length && count < MAX_WORLD_GLOWS; i += 1) {
    const emitter = emitters[i];
    renderGlow(
      ctx,
      emitter.x,
      emitter.y,
      32,
      WAVELENGTH_COLORS[emitter.wavelength] ?? WAVELENGTH_COLORS.cyan,
      0.075 * alphaScale,
      i,
      time,
      reducedMotion
    );
    count += 1;
  }

  const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
  for (let i = 0; i < prisms.length && count < MAX_WORLD_GLOWS; i += 1) {
    const prism = prisms[i];
    const locked = prism.empLockTimer > 0 || prism.rotatable === false;
    const flash = clamp(prism.interactFlash ?? 0, 0, 1);
    renderGlow(
      ctx,
      prism.x,
      prism.y,
      30,
      locked ? '#72eaff' : levelAccent,
      (0.065 + flash * 0.055) * alphaScale,
      i + 2,
      time,
      reducedMotion
    );
    count += 1;
  }

  const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];
  for (let i = 0; i < receptors.length && count < MAX_WORLD_GLOWS; i += 1) {
    const receptor = receptors[i];
    const charge = clamp(receptor.charge ?? 0, 0, 1);
    if (!receptor.active && charge <= 0.05) {
      continue;
    }
    renderGlow(
      ctx,
      receptor.x,
      receptor.y,
      36,
      WAVELENGTH_COLORS[receptor.wavelength] ?? levelAccent,
      (0.075 + charge * 0.07) * alphaScale,
      i + 4,
      time,
      reducedMotion
    );
    count += 1;
  }

  const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
  for (let i = 0; i < pylons.length && count < MAX_WORLD_GLOWS; i += 1) {
    const pylon = pylons[i];
    if (!pylon.active) {
      continue;
    }
    const warning = pylon.isWarning ? clamp(pylon.warningProgress ?? 0, 0, 1) : 0;
    renderGlow(
      ctx,
      pylon.x,
      pylon.y,
      40,
      '#72cfff',
      (0.065 + warning * 0.07) * alphaScale,
      i + 7,
      time,
      reducedMotion
    );
    count += 1;
  }

  const portal = worldState.exitPortal;
  if (portal && portal.bloomProgress > 0.02 && count < MAX_WORLD_GLOWS) {
    renderGlow(
      ctx,
      portal.x,
      portal.y,
      48,
      levelAccent,
      (0.08 + clamp(portal.bloomProgress, 0, 1) * 0.08) * alphaScale,
      11,
      time,
      reducedMotion
    );
    count += 1;
  }

  const bridges = Array.isArray(worldState.bridges) ? worldState.bridges : [];
  for (let i = 0; i < bridges.length && count < MAX_WORLD_GLOWS; i += 1) {
    const bridge = bridges[i];
    if (!bridge.active || !Array.isArray(bridge.tiles)) {
      continue;
    }
    for (let j = 0; j < bridge.tiles.length && count < MAX_WORLD_GLOWS; j += 1) {
      const tile = bridge.tiles[j];
      const tileSize = worldState.tilemap?.tileSize ?? 32;
      renderGlow(
        ctx,
        (tile.col + 0.5) * tileSize,
        (tile.row + 0.5) * tileSize,
        24,
        levelAccent,
        0.055 * alphaScale,
        i + j,
        time,
        reducedMotion
      );
      count += 1;
    }
  }

  const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
  for (let i = 0; i < traps.length && count < MAX_WORLD_GLOWS; i += 1) {
    const trap = traps[i];
    if (trap.state !== SPORE_TRAP_STATES.WARNING && trap.state !== SPORE_TRAP_STATES.ACTIVE) {
      continue;
    }
    const warning = trap.state === SPORE_TRAP_STATES.WARNING;
    renderGlow(
      ctx,
      trap.x,
      trap.y,
      Math.min(42, (trap.effectRadius ?? 32) * 0.55),
      warning ? '#ffae42' : '#c9e85a',
      (warning ? 0.055 : 0.045) * alphaScale,
      i + 13,
      time,
      reducedMotion
    );
    count += 1;
  }

  ctx.restore();
}

export function renderSporeTraps(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState) {
    return;
  }
  const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
  if (traps.length === 0) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);
  const reducedMotion = Boolean(accessibility?.reducedMotion);

  for (let i = 0; i < traps.length; i += 1) {
    const trap = traps[i];
    if (!trap) {
      continue;
    }

    const state = trap.state;
    const isDisabled = state === SPORE_TRAP_STATES.DISABLED;
    const isWarning = state === SPORE_TRAP_STATES.WARNING;
    const isActive = state === SPORE_TRAP_STATES.ACTIVE;
    const isCooldown = state === SPORE_TRAP_STATES.COOLDOWN;

    ctx.save();
    ctx.translate(trap.x, trap.y);

    // 1. Subtle dormant/warning trigger perimeter hint
    if (state === SPORE_TRAP_STATES.DORMANT && !trap.isPurified) {
      ctx.strokeStyle = highContrast
        ? 'rgba(245, 200, 90, 0.35)'
        : 'rgba(186, 168, 72, 0.14)';
      ctx.lineWidth = highContrast ? 1.4 : 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, trap.triggerRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. Warning telegraph swell
    if (isWarning) {
      const p = clamp(trap.warningProgress ?? 0, 0, 1);
      const pulse = reducedMotion ? 0.82 : 0.65 + 0.35 * Math.sin(trap.animationTime * 18);
      ctx.fillStyle = `rgba(255, 148, 48, ${(0.1 + 0.16 * p).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, trap.effectRadius * (0.35 + 0.65 * p), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 164, 58, ${(0.45 + 0.45 * pulse).toFixed(3)})`;
      ctx.lineWidth = highContrast ? 2.2 : 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, trap.effectRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Active swirling toxic spore cloud
    if (isActive) {
      const fade = clamp(1 - Math.max(0, (trap.activeProgress ?? 0) - 0.72) / 0.28, 0, 1);
      const r = trap.effectRadius * (
        reducedMotion ? 0.94 : 0.88 + 0.12 * Math.sin(trap.animationTime * 3.4 + i)
      );

      const cloudGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
      cloudGrad.addColorStop(0, `rgba(182, 218, 62, ${(0.36 * fade).toFixed(3)})`);
      cloudGrad.addColorStop(0.58, `rgba(146, 178, 48, ${(0.24 * fade).toFixed(3)})`);
      cloudGrad.addColorStop(1, 'rgba(92, 112, 34, 0)');
      ctx.fillStyle = cloudGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Swirling toxic lobe wisps
      for (let lobe = 0; lobe < 3; lobe += 1) {
        const ang = (reducedMotion ? 0 : trap.animationTime * 1.4) + (lobe * Math.PI * 2) / 3;
        const lx = Math.cos(ang) * (r * 0.36);
        const ly = Math.sin(ang) * (r * 0.36);
        ctx.fillStyle = `rgba(216, 206, 78, ${(0.12 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, r * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }

      if (highContrast) {
        ctx.strokeStyle = `rgba(196, 232, 84, ${(0.65 * fade).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, trap.effectRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 4. Fungal pod base cluster
    const swell = isWarning
      ? reducedMotion
        ? 1
        : 1 + 0.28 * Math.sin(trap.animationTime * 14) * (trap.warningProgress ?? 0.5)
      : isActive
        ? reducedMotion ? 1.06 : 1.12
        : isCooldown
          ? reducedMotion ? 0.96 : 0.82
          : reducedMotion ? 1 : 1 + 0.04 * Math.sin(trap.animationTime * 2.2 + i);

    ctx.save();
    ctx.scale(swell, swell);

    ctx.fillStyle = isDisabled ? '#1c242e' : isCooldown ? '#1d2219' : '#242919';
    ctx.strokeStyle = highContrast
      ? '#d8eb76'
      : isDisabled
        ? '#4c5968'
        : isWarning
          ? '#ff9d3b'
          : isActive
            ? '#b7d94a'
            : trap.isPurified
              ? '#4de8d4'
              : '#7d8a3f';
    ctx.lineWidth = highContrast ? 2 : 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Triple spore pustule caps
    const capColor = isDisabled
      ? '#445160'
      : isWarning
        ? '#ffae42'
        : isActive
          ? '#d6f25c'
          : isCooldown
            ? '#596342'
            : trap.isPurified
              ? '#72f5e6'
              : '#b7c756';
    ctx.fillStyle = capColor;
    for (let c = 0; c < SPORE_CAP_OFFSETS.length; c += 1) {
      const cap = SPORE_CAP_OFFSETS[c];
      ctx.beginPath();
      ctx.arc(cap.x, cap.y, cap.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Cooldown recharge arc or EMP-disabled indicator
    if (isCooldown) {
      const prog = clamp(trap.cooldownProgress ?? 0, 0, 1);
      ctx.strokeStyle = 'rgba(182, 198, 86, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 15, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog);
      ctx.stroke();
    } else if (isDisabled && (trap.empDisableTimer ?? 0) > 0) {
      ctx.strokeStyle = 'rgba(92, 232, 255, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      const arcStart = reducedMotion ? -Math.PI * 0.75 : trap.animationTime * 2.4;
      ctx.arc(0, 0, 14.5, arcStart, arcStart + Math.PI * 1.65);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(7, 13, 22, 0.9)';
      ctx.fillRect(-26, -29, 52, 16);
      ctx.fillStyle = '#8ef5ff';
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`EMP ${trap.empDisableTimer.toFixed(1)}s`, 0, -17);
    }

    ctx.restore();
  }
}

export function renderEmpWorldVfx(ctx, worldState, accessibility = null) {
  if (!ctx || !worldState) {
    return;
  }
  const highContrast = Boolean(accessibility?.highContrast);
  const reducedMotion = Boolean(accessibility?.reducedMotion);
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
    const pulse = pylon.active
      ? reducedMotion ? 0.82 : 0.65 + 0.35 * Math.sin(pylon.animationTime * 5 + i)
      : 0.2;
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
    ctx.strokeStyle = `rgba(92, 228, 255, ${(alpha * 0.16).toFixed(3)})`;
    ctx.lineWidth = highContrast ? 8 : 6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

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
    const spin = reducedMotion ? 0 : pulse.radius * 0.025;
    for (let a = 0; !reducedMotion && a < arcCount; a += 1) {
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
  const reducedMotion = Boolean(accessibility?.reducedMotion);

  // Subtle screen-space cyan discharge flash when an EMP wave expands near launch
  const pulses = Array.isArray(worldState.emp?.pulses) ? worldState.emp.pulses : [];
  for (let i = 0; i < pulses.length; i += 1) {
    const p = pulses[i];
    if (!reducedMotion && p?.active && p.source === 'player' && p.radius < p.maxRadius * 0.55) {
      const flashAlpha = clamp((1 - p.radius / (p.maxRadius * 0.55)) * 0.22, 0, 0.22);
      ctx.save();
      ctx.strokeStyle = `rgba(92, 228, 255, ${flashAlpha.toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, CANVAS_WIDTH - 6, CANVAS_HEIGHT - 6);
      ctx.restore();
      break;
    }
  }

  // Toxic spore cloud haze around viewport edges when player is exposed
  const sporeExposure = clamp(worldState.player?.sporeExposure ?? 0, 0, 1);
  if (sporeExposure > 0.03) {
    const sporeAlpha = clamp(sporeExposure * 0.36, 0, 0.36);
    ctx.save();
    const sporeGrad = ctx.createRadialGradient(
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_HEIGHT * 0.24,
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_WIDTH * 0.58
    );
    sporeGrad.addColorStop(0, 'rgba(90, 118, 30, 0)');
    sporeGrad.addColorStop(1, `rgba(142, 168, 44, ${sporeAlpha.toFixed(3)})`);
    ctx.fillStyle = sporeGrad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }

  const stealth = worldState.stealth;
  if (!stealth) {
    return;
  }

  const detection = clamp(stealth.detection ?? 0, 0, 1);
  if (detection <= 0.04) {
    return;
  }

  const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(stealth.pulseTimer ?? 0);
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
