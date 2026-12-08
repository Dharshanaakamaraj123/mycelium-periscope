/**
 * Player entity (Vael): 8-directional delta-time movement, sneak mode,
 * Biolume Lantern toggle, animation state, and level spawn initialization.
 * Tier 2 module — collision/physics belong to Phase 7; camera belongs to Phase 8.
 */

import { PLAYER_CONFIG, TILE_SIZE } from '../config.js';
import { normalizeDirIndex, shortestAngleDiff, vectorToDirIndex } from '../core/math.js';

export const PLAYER_ANIMATION_STATES = Object.freeze({
  IDLE: 'idle',
  WALK: 'walk',
  SNEAK: 'sneak',
});

export class Player {
  constructor(spawnConfig = {}) {
    this.radius = PLAYER_CONFIG.radius;
    this.speedNormal = PLAYER_CONFIG.speedNormal;
    this.speedSneak = PLAYER_CONFIG.speedSneak;
    this.acceleration = PLAYER_CONFIG.acceleration;
    this.deceleration = PLAYER_CONFIG.deceleration;
    this.turnSpeed = PLAYER_CONFIG.turnSpeed;

    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 0;
    this.facingAngle = 0;

    this.isSneaking = false;
    this.lanternBright = false;
    this.isPeeking = false;
    this.sporeExposure = 0;

    this.walkCycle = 0;
    this.animationTime = 0;
    this.animationState = PLAYER_ANIMATION_STATES.IDLE;
    this.activeCheckpointId = null;

    this.spawn(spawnConfig);
  }

  spawn({ col = 2, row = 9, facing = 0 } = {}) {
    const dir = normalizeDirIndex(facing);
    this.x = (col + 0.5) * TILE_SIZE;
    this.y = (row + 0.5) * TILE_SIZE;
    this.vx = 0;
    this.vy = 0;
    this.facing = dir;
    this.facingAngle = dir * (Math.PI / 4);
    this.isSneaking = false;
    this.lanternBright = false;
    this.isPeeking = false;
    this.sporeExposure = 0;
    this.walkCycle = 0;
    this.animationTime = 0;
    this.animationState = PLAYER_ANIMATION_STATES.IDLE;
    this.activeCheckpointId = null;
  }

  spawnFromLevel(levelDescriptor) {
    const spawnData = levelDescriptor?.spawn ?? {};
    this.spawn({
      col: typeof spawnData.col === 'number' ? spawnData.col : 2,
      row: typeof spawnData.row === 'number' ? spawnData.row : 9,
      facing: typeof spawnData.facing === 'number' ? spawnData.facing : 0,
    });
  }

  stopMotion() {
    this.vx = 0;
    this.vy = 0;
    this.isSneaking = false;
    this.animationState = PLAYER_ANIMATION_STATES.IDLE;
  }

  toggleLantern() {
    this.lanternBright = !this.lanternBright;
    return this.lanternBright;
  }

  getSpeed() {
    return Math.hypot(this.vx, this.vy);
  }

  update(dt, input = null) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    this.animationTime += dt;

    let moveX = 0;
    let moveY = 0;
    let sneaking = false;

    if (input) {
      if (typeof input.wasPressed === 'function' && input.wasPressed('LANTERN')) {
        this.toggleLantern();
      }
      if (typeof input.isDown === 'function') {
        sneaking = Boolean(input.isDown('SNEAK'));
      }
      if (typeof input.getMoveVector === 'function') {
        const vec = input.getMoveVector();
        moveX = vec?.x ?? 0;
        moveY = vec?.y ?? 0;
      }
    }

    // Defensive normalization ensures diagonal speed never exceeds cardinal speed.
    const rawLen = Math.hypot(moveX, moveY);
    if (rawLen > 1) {
      moveX /= rawLen;
      moveY /= rawLen;
    }

    const hasMoveInput = rawLen > 0.001;
    this.isSneaking = sneaking;

    const targetSpeed = sneaking ? this.speedSneak : this.speedNormal;
    const targetVx = hasMoveInput ? moveX * targetSpeed : 0;
    const targetVy = hasMoveInput ? moveY * targetSpeed : 0;

    const rate = hasMoveInput ? this.acceleration : this.deceleration;
    const maxStep = rate * dt;
    const dvx = targetVx - this.vx;
    const dvy = targetVy - this.vy;
    const dvLen = Math.hypot(dvx, dvy);

    if (dvLen <= maxStep) {
      this.vx = targetVx;
      this.vy = targetVy;
    } else if (dvLen > 0) {
      this.vx += (dvx / dvLen) * maxStep;
      this.vy += (dvy / dvLen) * maxStep;
    }

    // Pure delta-time position update (collision/physics deferred to Phase 7).
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (hasMoveInput) {
      this.facing = vectorToDirIndex(moveX, moveY);
      const targetAngle = Math.atan2(moveY, moveX);
      const angleDelta = shortestAngleDiff(this.facingAngle, targetAngle);
      const maxTurn = this.turnSpeed * dt;
      if (Math.abs(angleDelta) <= maxTurn) {
        this.facingAngle = targetAngle;
      } else {
        this.facingAngle += Math.sign(angleDelta) * maxTurn;
      }
    }

    const currentSpeed = Math.hypot(this.vx, this.vy);
    if (!hasMoveInput && currentSpeed < 2) {
      this.vx = 0;
      this.vy = 0;
      this.animationState = PLAYER_ANIMATION_STATES.IDLE;
    } else if (sneaking) {
      this.animationState = PLAYER_ANIMATION_STATES.SNEAK;
      const ratio = currentSpeed / this.speedSneak;
      this.walkCycle += dt * PLAYER_CONFIG.sneakCycleRate * Math.min(1, ratio);
    } else {
      this.animationState = PLAYER_ANIMATION_STATES.WALK;
      const ratio = currentSpeed / this.speedNormal;
      this.walkCycle += dt * PLAYER_CONFIG.walkCycleRate * Math.min(1, ratio);
    }
  }
}

export function createPlayer(spawnConfig = {}) {
  return new Player(spawnConfig);
}
