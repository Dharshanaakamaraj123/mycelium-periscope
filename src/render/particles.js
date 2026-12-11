/**
 * Pre-allocated particle pool for ambient spores and bounded visual effect bursts.
 * Tier 4 module — zero per-frame allocations inside update/render.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, TILE_SIZE } from '../config.js';

const DEFAULT_COLORS = ['#3be8d0', '#2cc4b0', '#f5b642', '#70b4ff'];

function seededUnit(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export class ParticlePool {
  constructor(capacity = 90, fxCapacity = 48) {
    this.capacity = capacity;
    this.fxCapacity = fxCapacity;
    this.time = 0;
    this.boundsWidth = CANVAS_WIDTH;
    this.boundsHeight = CANVAS_HEIGHT;
    this._fxCursor = 0;

    this.particles = Array.from({ length: capacity }, (_, i) => ({
      active: false,
      x: 0,
      y: 0,
      speedY: -8,
      driftAmp: 8,
      driftFreq: 0.6,
      phase: i * 0.5,
      radius: 1.5,
      alpha: 0.3,
      color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
    }));

    this.fxParticles = Array.from({ length: fxCapacity }, (_, i) => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 2,
      life: 0,
      maxLife: 1,
      color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
      kind: 'spore',
    }));
  }

  seedAmbientSpores(width = CANVAS_WIDTH, height = CANVAS_HEIGHT, accentColor = '#3be8d0') {
    this.boundsWidth = width > 0 ? width : CANVAS_WIDTH;
    this.boundsHeight = height > 0 ? height : CANVAS_HEIGHT;
    const palette = [accentColor, accentColor, '#3be8d0', '#f5b642'];

    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.particles[i];
      const r1 = seededUnit(i * 3 + 1);
      const r2 = seededUnit(i * 3 + 2);
      const r3 = seededUnit(i * 3 + 3);
      p.active = true;
      p.x = r1 * this.boundsWidth;
      p.y = r2 * this.boundsHeight;
      p.speedY = -(4 + r3 * 10);
      p.driftAmp = 4 + r1 * 9;
      p.driftFreq = 0.4 + r2 * 0.7;
      p.phase = r3 * Math.PI * 2;
      p.radius = 1.0 + r1 * 1.8;
      p.alpha = 0.16 + r2 * 0.34;
      p.color = palette[i % palette.length];
    }

    for (let i = 0; i < this.fxCapacity; i += 1) {
      this.fxParticles[i].active = false;
    }
  }

  emitSpore(x, y, color = '#3be8d0') {
    if (this.fxCapacity === 0) {
      return;
    }
    const seed = (this._fxCursor + 1) * 17 + Math.round(x + y);
    const r1 = seededUnit(seed);
    const r2 = seededUnit(seed + 5);
    const angle = r1 * Math.PI * 2;
    const speed = 10 + r2 * 18;

    this._emitFx(
      x,
      y,
      Math.cos(angle) * speed,
      Math.sin(angle) * speed - 8,
      1.6 + r1 * 1.6,
      0.65 + r2 * 0.45,
      color,
      'spore'
    );
  }

  emitBeamImpact(x, y, color = '#3be8d0') {
    const seed = this._fxCursor + Math.round(x * 3 + y * 5);
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + seededUnit(seed + i) * 0.4;
      const speed = 24 + seededUnit(seed + i + 7) * 30;
      this._emitFx(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        1 + seededUnit(seed + i + 13),
        0.2 + seededUnit(seed + i + 19) * 0.2,
        color,
        'spark'
      );
    }
  }

  emitEmpPulse(x, y, color = '#72eaff') {
    const seed = this._fxCursor + Math.round(x + y);
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * Math.PI * 2 + seededUnit(seed + i) * 0.18;
      const speed = 38 + seededUnit(seed + i + 11) * 28;
      this._emitFx(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        1.2 + seededUnit(seed + i + 23) * 1.2,
        0.32 + seededUnit(seed + i + 31) * 0.22,
        color,
        'emp'
      );
    }
  }

  emitPortalBloom(portal, color = '#3be8d0') {
    if (!portal || this.fxCapacity === 0) {
      return;
    }
    const seed = this._fxCursor + Math.round(portal.x + portal.y);
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2 + seededUnit(seed + i) * 0.25;
      const speed = 12 + seededUnit(seed + i + 17) * 18;
      const tangent = (i % 2 === 0 ? 1 : -1) * 8;
      this._emitFx(
        portal.x,
        portal.y,
        Math.cos(angle) * speed - Math.sin(angle) * tangent,
        Math.sin(angle) * speed + Math.cos(angle) * tangent,
        1.1 + seededUnit(seed + i + 29) * 1.2,
        0.55 + seededUnit(seed + i + 37) * 0.35,
        color,
        'portal'
      );
    }
  }

  emitBridgeBloom(bridge, color = '#3be8d0', tileSize = TILE_SIZE) {
    if (!bridge || !Array.isArray(bridge.tiles)) {
      return;
    }
    for (let i = 0; i < bridge.tiles.length; i += 1) {
      const t = bridge.tiles[i];
      const cx = (t.col + 0.5) * tileSize;
      const cy = (t.row + 0.5) * tileSize;
      this.emitSpore(cx - 5, cy - 4, color);
      this.emitSpore(cx + 5, cy + 4, '#9effef');
    }
  }

  _emitFx(x, y, vx, vy, radius, life, color, kind) {
    if (this.fxCapacity === 0) {
      return;
    }
    const slot = this.fxParticles[this._fxCursor];
    this._fxCursor = (this._fxCursor + 1) % this.fxCapacity;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.radius = radius;
    slot.maxLife = life;
    slot.life = life;
    slot.color = color;
    slot.kind = kind;
  }

  update(dt, reducedMotion = false) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const motionScale = reducedMotion ? 0.2 : 1.0;
    this.time += dt * motionScale;

    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.particles[i];
      if (!p.active) {
        continue;
      }
      p.y += p.speedY * dt * motionScale;
      if (p.y < -10) {
        p.y = this.boundsHeight + 10;
      }
    }

    for (let i = 0; i < this.fxCapacity; i += 1) {
      const fp = this.fxParticles[i];
      if (!fp.active) {
        continue;
      }
      fp.life -= dt;
      if (fp.life <= 0) {
        fp.active = false;
        continue;
      }
      fp.x += fp.vx * dt * motionScale;
      fp.y += fp.vy * dt * motionScale;
      fp.vx *= 0.96;
      fp.vy *= 0.96;
    }
  }

  render(ctx) {
    if (!ctx) {
      return;
    }

    ctx.save();
    for (let i = 0; i < this.capacity; i += 1) {
      const p = this.particles[i];
      if (!p.active) {
        continue;
      }
      const swayX = p.x + Math.sin(this.time * p.driftFreq + p.phase) * p.driftAmp;
      const flicker = 0.75 + 0.25 * Math.sin(this.time * 2.0 + p.phase);
      const alpha = p.alpha * flicker;

      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(swayX, p.y, p.radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(swayX, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.fxCapacity; i += 1) {
      const fp = this.fxParticles[i];
      if (!fp.active) {
        continue;
      }
      const alpha = Math.max(0, fp.life / fp.maxLife);
      ctx.fillStyle = fp.color;
      if (fp.kind === 'spore') {
        ctx.globalAlpha = alpha * 0.35;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, fp.radius * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, fp.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = alpha * 0.42;
        ctx.lineWidth = Math.max(0.8, fp.radius * 0.9);
        ctx.beginPath();
        ctx.moveTo(fp.x - fp.vx * 0.035, fp.y - fp.vy * 0.035);
        ctx.lineTo(fp.x, fp.y);
        ctx.strokeStyle = fp.color;
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.85;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, fp.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
