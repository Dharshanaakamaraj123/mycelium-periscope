/**
 * Pre-allocated particle pool for ambient drifting fungal spores in world space.
 * Tier 4 module — zero per-frame allocations inside update/render.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';

const DEFAULT_COLORS = ['#3be8d0', '#2cc4b0', '#f5b642', '#70b4ff'];

function seededUnit(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export class ParticlePool {
  constructor(capacity = 90) {
    this.capacity = capacity;
    this.time = 0;
    this.boundsWidth = CANVAS_WIDTH;
    this.boundsHeight = CANVAS_HEIGHT;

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
  }

  seedAmbientSpores(width = CANVAS_WIDTH, height = CANVAS_HEIGHT, accentColor = '#3be8d0') {
    this.boundsWidth = width > 0 ? width : CANVAS_WIDTH;
    this.boundsHeight = height > 0 ? height : CANVAS_HEIGHT;
    const palette = [accentColor, '#3be8d0', '#f5b642', '#52b8ff'];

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
    ctx.restore();
  }
}
