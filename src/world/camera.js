/**
 * Camera controller: smooth player follow, chamber boundary clamping, small-world centering,
 * keyboard Periscope Peek look-ahead (Tab/C + direction), and trauma-based screen shake.
 * Tier 2 module — keeps world and screen coordinates cleanly separated.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, TILE_SIZE } from '../config.js';
import { clamp } from '../core/math.js';

const DEFAULT_FOLLOW_SMOOTH = 10;
const DEFAULT_PEEK_SMOOTH = 11;
const DEFAULT_PEEK_DISTANCE = TILE_SIZE * 4; // 128 px (4 tiles per GDD)
const DEFAULT_PEEK_OVERSCAN = TILE_SIZE * 3; // Allows peek visibility near 960x576 chamber edges
const DEFAULT_SHAKE_DECAY = 2.4;
const DEFAULT_MAX_SHAKE_PX = 8;

export class Camera {
  constructor({
    width = CANVAS_WIDTH,
    height = CANVAS_HEIGHT,
    followSmooth = DEFAULT_FOLLOW_SMOOTH,
    peekSmooth = DEFAULT_PEEK_SMOOTH,
    peekDistance = DEFAULT_PEEK_DISTANCE,
    peekOverscan = DEFAULT_PEEK_OVERSCAN,
  } = {}) {
    this.width = width;
    this.height = height;
    this.followSmooth = followSmooth;
    this.peekSmooth = peekSmooth;
    this.peekDistance = peekDistance;
    this.peekOverscan = peekOverscan;

    // Base world-space top-left viewport origin
    this.x = 0;
    this.y = 0;

    // Periscope Peek offset in world pixels
    this.peekX = 0;
    this.peekY = 0;
    this.isPeeking = false;

    // Trauma-based screen shake
    this.shakeTrauma = 0;
    this.shakeTime = 0;
    this.shakeX = 0;
    this.shakeY = 0;

    // Reused output object to prevent per-frame allocations
    this._viewOffset = { x: 0, y: 0 };
  }

  reset() {
    this.x = 0;
    this.y = 0;
    this.peekX = 0;
    this.peekY = 0;
    this.isPeeking = false;
    this.shakeTrauma = 0;
    this.shakeTime = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  addShake(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
      return;
    }
    this.shakeTrauma = clamp(this.shakeTrauma + amount, 0, 1);
  }

  _computeClampedBase(targetX, targetY, worldWidth, worldHeight) {
    const safeW = Number.isFinite(worldWidth) && worldWidth > 0 ? worldWidth : this.width;
    const safeH = Number.isFinite(worldHeight) && worldHeight > 0 ? worldHeight : this.height;

    let bx = 0;
    if (safeW <= this.width) {
      // Chambers smaller than or equal to viewport stay centered without scrolling.
      bx = -(this.width - safeW) * 0.5;
    } else {
      bx = clamp(targetX - this.width * 0.5, 0, safeW - this.width);
    }

    let by = 0;
    if (safeH <= this.height) {
      by = -(this.height - safeH) * 0.5;
    } else {
      by = clamp(targetY - this.height * 0.5, 0, safeH - this.height);
    }

    return { x: bx, y: by };
  }

  snapTo(target, worldWidth = CANVAS_WIDTH, worldHeight = CANVAS_HEIGHT) {
    const tx = target?.x ?? worldWidth * 0.5;
    const ty = target?.y ?? worldHeight * 0.5;
    const base = this._computeClampedBase(tx, ty, worldWidth, worldHeight);
    this.x = base.x;
    this.y = base.y;
    this.peekX = 0;
    this.peekY = 0;
    this.isPeeking = false;
  }

  update(
    dt,
    {
      target = null,
      worldWidth = CANVAS_WIDTH,
      worldHeight = CANVAS_HEIGHT,
      input = null,
      screenShakeEnabled = true,
    } = {}
  ) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    // 1. Smooth follow clamped strictly within world boundaries (or centered if smaller)
    if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) {
      const desired = this._computeClampedBase(target.x, target.y, worldWidth, worldHeight);
      const followAlpha = 1 - Math.exp(-this.followSmooth * dt);
      this.x += (desired.x - this.x) * followAlpha;
      this.y += (desired.y - this.y) * followAlpha;
    }

    // 2. Periscope Peek look-ahead (Tab / C + directional input)
    let targetPeekX = 0;
    let targetPeekY = 0;
    const peeking = Boolean(input && typeof input.isDown === 'function' && input.isDown('PEEK'));
    this.isPeeking = peeking;

    if (peeking && typeof input.getMoveVector === 'function') {
      const vec = input.getMoveVector();
      targetPeekX = (vec?.x ?? 0) * this.peekDistance;
      targetPeekY = (vec?.y ?? 0) * this.peekDistance;
    }

    // Soft-clamp total camera view to prevent peering endlessly past chamber borders
    const safeW = Number.isFinite(worldWidth) && worldWidth > 0 ? worldWidth : this.width;
    const safeH = Number.isFinite(worldHeight) && worldHeight > 0 ? worldHeight : this.height;
    const minTotalX = safeW <= this.width ? -(this.width - safeW) * 0.5 - this.peekOverscan : -this.peekOverscan;
    const maxTotalX = safeW <= this.width ? -(this.width - safeW) * 0.5 + this.peekOverscan : safeW - this.width + this.peekOverscan;
    const minTotalY = safeH <= this.height ? -(this.height - safeH) * 0.5 - this.peekOverscan : -this.peekOverscan;
    const maxTotalY = safeH <= this.height ? -(this.height - safeH) * 0.5 + this.peekOverscan : safeH - this.height + this.peekOverscan;

    const clampedTargetPeekX = clamp(this.x + targetPeekX, minTotalX, maxTotalX) - this.x;
    const clampedTargetPeekY = clamp(this.y + targetPeekY, minTotalY, maxTotalY) - this.y;

    const peekAlpha = 1 - Math.exp(-this.peekSmooth * dt);
    this.peekX += (clampedTargetPeekX - this.peekX) * peekAlpha;
    this.peekY += (clampedTargetPeekY - this.peekY) * peekAlpha;

    if (!peeking && Math.hypot(this.peekX, this.peekY) < 0.25) {
      this.peekX = 0;
      this.peekY = 0;
    }

    // 3. Trauma-based screen shake
    if (!screenShakeEnabled) {
      this.shakeTrauma = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      return;
    }

    if (this.shakeTrauma > 0) {
      this.shakeTime += dt;
      const intensity = this.shakeTrauma * this.shakeTrauma * DEFAULT_MAX_SHAKE_PX;
      this.shakeX = Math.sin(this.shakeTime * 53) * intensity;
      this.shakeY = Math.cos(this.shakeTime * 41) * intensity;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - DEFAULT_SHAKE_DECAY * dt);
      if (this.shakeTrauma === 0) {
        this.shakeX = 0;
        this.shakeY = 0;
      }
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  getViewOffset() {
    this._viewOffset.x = Math.round(-(this.x + this.peekX) + this.shakeX);
    this._viewOffset.y = Math.round(-(this.y + this.peekY) + this.shakeY);
    return this._viewOffset;
  }

  applyTransform(ctx) {
    if (!ctx) {
      return;
    }
    const offset = this.getViewOffset();
    ctx.translate(offset.x, offset.y);
  }

  worldToScreen(wx, wy) {
    const offset = this.getViewOffset();
    return {
      x: wx + offset.x,
      y: wy + offset.y,
    };
  }

  screenToWorld(sx, sy) {
    const offset = this.getViewOffset();
    return {
      x: sx - offset.x,
      y: sy - offset.y,
    };
  }
}
