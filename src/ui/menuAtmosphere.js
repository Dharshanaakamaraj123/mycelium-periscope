/**
 * Atmospheric dark fungal cavern backdrop animation for menus (960x576).
 * Tier 4 module — Phase 4 UI presentation only.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';

const SPORE_COUNT = 44;
const SPORE_COLORS = ['#3be8d0', '#2cc4b0', '#f5b642', '#6ea8ff'];

function createSpore(seed) {
  const s1 = Math.sin(seed * 12.9898) * 43758.5453;
  const s2 = Math.sin(seed * 78.233) * 24634.6345;
  const s3 = Math.sin(seed * 39.425) * 19384.231;
  const r1 = s1 - Math.floor(s1);
  const r2 = s2 - Math.floor(s2);
  const r3 = s3 - Math.floor(s3);
  return {
    x: r1 * CANVAS_WIDTH,
    y: r2 * CANVAS_HEIGHT,
    radius: 1.2 + r3 * 2.4,
    speedY: -(6 + r1 * 12),
    driftAmp: 6 + r2 * 12,
    driftFreq: 0.4 + r3 * 0.8,
    phase: r1 * Math.PI * 2,
    alpha: 0.18 + r2 * 0.45,
    color: SPORE_COLORS[seed % SPORE_COLORS.length],
  };
}

export class MenuAtmosphere {
  constructor() {
    this.time = 0;
    this.spores = Array.from({ length: SPORE_COUNT }, (_, i) => createSpore(i + 1));
  }

  update(dt, reducedMotion = false) {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    if (reducedMotion) {
      return;
    }
    this.time += safeDt;

    for (const spore of this.spores) {
      spore.y += spore.speedY * safeDt;
      if (spore.y < -12) {
        spore.y = CANVAS_HEIGHT + 12;
      }
    }
  }

  render(ctx) {
    // 1. Deep subterranean gradient
    const bgGrad = ctx.createRadialGradient(
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.36,
      40,
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_WIDTH * 0.72
    );
    bgGrad.addColorStop(0, '#0e1926');
    bgGrad.addColorStop(0.55, '#080e17');
    bgGrad.addColorStop(1, '#04060b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 2. Distant cavern arches & fungal silhouettes
    this._renderCavernSilhouettes(ctx);

    // 3. Subtle pulsing mycelial veins near floor/corners
    this._renderMyceliumVeins(ctx);

    // 4. Slow rotating optical periscope reticle rings
    this._renderPeriscopeReticle(ctx);

    // 5. Drifting bioluminescent spores
    this._renderSpores(ctx);

    // 6. Framing vignette
    const vig = ctx.createRadialGradient(
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_HEIGHT * 0.36,
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_WIDTH * 0.66
    );
    vig.addColorStop(0, 'rgba(4, 6, 11, 0)');
    vig.addColorStop(1, 'rgba(3, 5, 9, 0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  _renderCavernSilhouettes(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 14, 0.85)';

    // Upper stalactite silhouette ridge
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 56);
    ctx.lineTo(95, 34);
    ctx.lineTo(140, 74);
    ctx.lineTo(220, 28);
    ctx.lineTo(340, 48);
    ctx.lineTo(480, 18);
    ctx.lineTo(630, 46);
    ctx.lineTo(750, 24);
    ctx.lineTo(835, 68);
    ctx.lineTo(915, 32);
    ctx.lineTo(CANVAS_WIDTH, 54);
    ctx.lineTo(CANVAS_WIDTH, 0);
    ctx.closePath();
    ctx.fill();

    // Lower rocky threshold silhouette
    ctx.beginPath();
    ctx.moveTo(0, CANVAS_HEIGHT);
    ctx.lineTo(0, CANVAS_HEIGHT - 44);
    ctx.lineTo(130, CANVAS_HEIGHT - 26);
    ctx.lineTo(250, CANVAS_HEIGHT - 54);
    ctx.lineTo(390, CANVAS_HEIGHT - 24);
    ctx.lineTo(570, CANVAS_HEIGHT - 22);
    ctx.lineTo(710, CANVAS_HEIGHT - 52);
    ctx.lineTo(845, CANVAS_HEIGHT - 28);
    ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 48);
    ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _renderMyceliumVeins(ctx) {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.1);
    ctx.save();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = `rgba(59, 232, 208, ${(0.08 + pulse * 0.07).toFixed(3)})`;

    const tendrils = [
      [0, 490, 90, 470, 165, 515, 240, 540],
      [0, 520, 68, 535, 130, 560, 195, 576],
      [CANVAS_WIDTH, 495, 865, 478, 790, 522, 710, 545],
      [CANVAS_WIDTH, 532, 880, 548, 825, 568, 760, 576],
      [0, 88, 65, 118, 120, 102, 175, 136],
      [CANVAS_WIDTH, 92, 895, 122, 838, 106, 782, 140],
    ];

    for (const [x0, y0, cx1, cy1, cx2, cy2, x1, y1] of tendrils) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
      ctx.stroke();
    }

    ctx.restore();
  }

  _renderPeriscopeReticle(ctx) {
    const cx = CANVAS_WIDTH * 0.5;
    const cy = 122;
    const rot = this.time * 0.14;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer faint ring
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 165, 0, Math.PI * 2);
    ctx.stroke();

    // Dashed rotating optical arc
    ctx.save();
    ctx.rotate(rot);
    ctx.setLineDash([12, 18]);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 132, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Counter-rotating amber accent ticks
    ctx.save();
    ctx.rotate(-rot * 1.4);
    ctx.setLineDash([4, 24]);
    ctx.strokeStyle = 'rgba(245, 182, 66, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _renderSpores(ctx) {
    ctx.save();
    for (const spore of this.spores) {
      const swayX = spore.x + Math.sin(this.time * spore.driftFreq + spore.phase) * spore.driftAmp;
      const flicker = 0.75 + 0.25 * Math.sin(this.time * 2.1 + spore.phase);
      const alpha = spore.alpha * flicker;

      ctx.globalAlpha = alpha * 0.35;
      ctx.fillStyle = spore.color;
      ctx.beginPath();
      ctx.arc(swayX, spore.y, spore.radius * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(swayX, spore.y, spore.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
