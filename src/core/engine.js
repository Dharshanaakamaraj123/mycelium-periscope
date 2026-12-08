/**
 * Fixed-timestep game engine and requestAnimationFrame loop coordinator.
 * Tier 5 module — full implementation scheduled for Phase 5.
 */

import { FIXED_DT, MAX_FRAME_DELTA } from '../config.js';

export class Engine {
  constructor({ stateMachine = null, input = null, renderer = null } = {}) {
    this.stateMachine = stateMachine;
    this.input = input;
    this.renderer = renderer;
    this.fixedDt = FIXED_DT;
    this.maxDelta = MAX_FRAME_DELTA;
    this.running = false;
  }

  start() {
    // Phase 5: Start fixed-timestep requestAnimationFrame loop.
    this.running = true;
  }

  stop() {
    this.running = false;
  }
}
