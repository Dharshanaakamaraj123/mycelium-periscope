/**
 * Procedural scout renderer (Vael): directional facing, idle breathing, walk/sneak stride,
 * brass periscope rig, and Biolume Lantern aura.
 * Tier 4 module — strictly read-only presentation of Player state.
 */

import { PLAYER_CONFIG } from '../config.js';
import { PLAYER_ANIMATION_STATES } from '../entities/player.js';

export function renderPlayer(ctx, player, accessibility = null) {
  if (!ctx || !player) {
    return;
  }

  const isIdle = player.animationState === PLAYER_ANIMATION_STATES.IDLE;
  const isSneaking = player.animationState === PLAYER_ANIMATION_STATES.SNEAK;
  const highContrast = Boolean(accessibility?.highContrast);

  const idleBreath = Math.sin(player.animationTime * 2.6);
  const stridePhase = Math.sin(player.walkCycle);
  const bobOffset = isIdle ? idleBreath * 0.6 : Math.abs(stridePhase) * (isSneaking ? 1.1 : 1.8);
  const crouchScale = isSneaking ? 0.9 : 1.0;

  // 1. Biolume Lantern aura (world-aligned around scout; spore visibility dims temporarily)
  const visScale = Math.max(0.35, Math.min(1, player.sporeVisibilityFactor ?? 1));
  const baseAura = (player.lanternBright
    ? PLAYER_CONFIG.lanternRadiusBright
    : PLAYER_CONFIG.lanternRadiusDim) * visScale;
  const auraRadius = baseAura + idleBreath * (player.lanternBright ? 3.5 : 1.5);

  ctx.save();
  ctx.translate(player.x, player.y);

  const auraGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, auraRadius);
  if (player.lanternBright) {
    auraGrad.addColorStop(0, 'rgba(59, 232, 208, 0.30)');
    auraGrad.addColorStop(0.55, 'rgba(42, 184, 172, 0.12)');
    auraGrad.addColorStop(1, 'rgba(18, 44, 56, 0)');
  } else {
    auraGrad.addColorStop(0, 'rgba(59, 232, 208, 0.14)');
    auraGrad.addColorStop(0.65, 'rgba(30, 108, 114, 0.05)');
    auraGrad.addColorStop(1, 'rgba(12, 26, 36, 0)');
  }
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  // 2. Ground contact shadow
  ctx.fillStyle = 'rgba(2, 4, 8, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 4 + bobOffset * 0.25, 11 * crouchScale, 7.5 * crouchScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Directional scout body
  ctx.rotate(player.facingAngle);
  ctx.scale(crouchScale, crouchScale);
  ctx.translate(0, -bobOffset * 0.35);

  // Alternating boots/stride indicators when walking or sneaking
  if (!isIdle) {
    const stride = stridePhase * (isSneaking ? 3.2 : 4.6);
    ctx.fillStyle = '#1b2836';
    ctx.beginPath();
    ctx.ellipse(stride, -5.5, 3.8, 2.3, 0, 0, Math.PI * 2);
    ctx.ellipse(-stride, 5.5, 3.8, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mycelial explorer cloak & torso
  ctx.fillStyle = isSneaking ? '#1a3542' : '#214858';
  ctx.strokeStyle = highContrast ? '#e8fffb' : '#3be8d0';
  ctx.lineWidth = highContrast ? 2 : 1.25;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 9.5, 8.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Brass optical backpack / periscope harness
  ctx.fillStyle = '#9a712c';
  ctx.strokeStyle = '#e2b659';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-8.5, -5.2, 5.5, 10.4, 2) : ctx.rect(-8.5, -5.2, 5.5, 10.4);
  ctx.fill();
  ctx.stroke();

  // Hooded head & forward quartz periscope lens
  ctx.fillStyle = '#2d5c6c';
  ctx.beginPath();
  ctx.arc(2, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Brass periscope eyepiece facing forward (+X)
  ctx.fillStyle = '#d49d3b';
  ctx.fillRect(5.5, -2.2, 4.2, 4.4);

  // Biolume Lantern emitter gem on front tip
  ctx.fillStyle = player.lanternBright ? '#9effef' : '#3be8d0';
  ctx.beginPath();
  ctx.arc(9.5, 0, player.lanternBright ? 2.8 : 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Sneak subtle stealth ring cue
  if (isSneaking) {
    ctx.strokeStyle = 'rgba(130, 224, 210, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
