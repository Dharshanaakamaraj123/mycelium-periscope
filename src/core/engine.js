/**
 * Fixed-timestep game engine and requestAnimationFrame loop coordinator.
 * Tier 5 module — manages timing, pause/resume, visibility safety, and update/render separation.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, FIXED_DT, MAX_FRAME_DELTA } from '../config.js';

const DEFAULT_MAX_SUBSTEPS = 6;

export class Engine {
  constructor({
    canvas = null,
    ctx = null,
    stateMachine = null,
    input = null,
    fixedDt = FIXED_DT,
    maxDelta = MAX_FRAME_DELTA,
    maxSubsteps = DEFAULT_MAX_SUBSTEPS,
    onError = null,
  } = {}) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.stateMachine = stateMachine;
    this.input = input;

    if (typeof fixedDt !== 'number' || !Number.isFinite(fixedDt) || fixedDt <= 0) {
      throw new RangeError(`Engine fixedDt must be a finite number > 0 (received ${fixedDt}).`);
    }
    if (typeof maxDelta !== 'number' || !Number.isFinite(maxDelta) || maxDelta < 0) {
      throw new RangeError(`Engine maxDelta must be a finite number >= 0 (received ${maxDelta}).`);
    }
    if (typeof maxSubsteps !== 'number' || !Number.isInteger(maxSubsteps) || maxSubsteps < 1) {
      throw new RangeError(`Engine maxSubsteps must be an integer >= 1 (received ${maxSubsteps}).`);
    }

    this.fixedDt = fixedDt;
    this.maxDelta = maxDelta;
    this.maxSubsteps = maxSubsteps;
    this.onError = typeof onError === 'function' ? onError : null;

    this.initialized = false;
    this.running = false;
    this.paused = false;

    this._rafId = null;
    this._lastTimestamp = null;
    this._accumulator = 0;
    this._hidden = false;
    this._visibilityAttached = false;

    this._boundTick = (timestamp) => this._tick(timestamp);
    this._boundVisibilityChange = () => this._handleVisibilityChange();
  }

  init() {
    if (this.initialized) {
      return true;
    }

    if (this.canvas && !this.ctx) {
      this.canvas.width = CANVAS_WIDTH;
      this.canvas.height = CANVAS_HEIGHT;
      const context = this.canvas.getContext('2d');
      if (!context) {
        throw new Error('Engine initialization failed: unable to acquire 2D context.');
      }
      this.ctx = context;
    }

    if (!this.stateMachine) {
      throw new Error('Engine initialization failed: stateMachine is required.');
    }

    if (this.input && typeof this.input.attach === 'function') {
      const target = typeof window !== 'undefined' ? window : null;
      this.input.attach(target, this.canvas);
    }

    this._attachVisibilityListener();
    this.initialized = true;
    return true;
  }

  start() {
    if (this.running) {
      return false;
    }

    if (!this.initialized) {
      this.init();
    }

    this.running = true;
    this.paused = false;
    this._accumulator = 0;
    this._lastTimestamp = null;
    this._hidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    this._scheduleNextFrame();
    return true;
  }

  pause() {
    if (!this.running || this.paused) {
      return false;
    }
    this.paused = true;
    this._accumulator = 0;
    this._lastTimestamp = null;
    if (this.input && typeof this.input.clear === 'function') {
      this.input.clear();
    }
    return true;
  }

  resume() {
    if (!this.running || !this.paused) {
      return false;
    }
    this.paused = false;
    this._accumulator = 0;
    this._lastTimestamp = null;
    return true;
  }

  stop() {
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
    this.running = false;
    this.paused = false;
    this._accumulator = 0;
    this._lastTimestamp = null;

    if (this.input && typeof this.input.clear === 'function') {
      this.input.clear();
    }
    return true;
  }

  destroy() {
    this.stop();
    if (this.input && typeof this.input.detach === 'function') {
      this.input.detach();
    }
    this._detachVisibilityListener();
    this.initialized = false;
  }

  /**
   * Advances one frame using the fixed-timestep accumulator and renders once.
   * Exposed publicly so timing behavior can also be verified deterministically without rAF.
   */
  stepFrame(timestamp) {
    if (!this.running) {
      return 0;
    }

    let stepsExecuted = 0;

    if (this._lastTimestamp === null) {
      this._lastTimestamp = timestamp;
    } else {
      let rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;

      if (!Number.isFinite(rawDt) || rawDt < 0) {
        rawDt = 0;
      }

      if (!this.paused && !this._hidden) {
        const clampedDt = rawDt > this.maxDelta ? this.maxDelta : rawDt;
        this._accumulator += clampedDt;

        while (
          this.running &&
          !this.paused &&
          !this._hidden &&
          this._accumulator >= this.fixedDt &&
          stepsExecuted < this.maxSubsteps
        ) {
          this.stateMachine.update(this.fixedDt);
          if (this.input && typeof this.input.endStep === 'function') {
            this.input.endStep();
          }
          this._accumulator -= this.fixedDt;
          stepsExecuted += 1;
        }

        // Prevent unbounded backlog if maxSubsteps was hit during a severe stall.
        if (stepsExecuted >= this.maxSubsteps && this._accumulator > this.fixedDt) {
          this._accumulator = 0;
        }
      }
    }

    if (this.running && this.ctx) {
      const alpha = this._accumulator / this.fixedDt;
      this.stateMachine.render(this.ctx, alpha);
    }

    return stepsExecuted;
  }

  _scheduleNextFrame() {
    if (!this.running || this._rafId !== null) {
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame(this._boundTick);
    }
  }

  _tick(timestamp) {
    this._rafId = null;
    if (!this.running) {
      return;
    }

    try {
      this.stepFrame(timestamp);
    } catch (error) {
      console.error('Unhandled runtime error in Engine loop:', error);
      this.stop();
      if (this.onError) {
        this.onError(error);
      }
      return;
    }

    if (this.running) {
      this._scheduleNextFrame();
    }
  }

  _attachVisibilityListener() {
    if (this._visibilityAttached || typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
      return;
    }
    document.addEventListener('visibilitychange', this._boundVisibilityChange);
    this._visibilityAttached = true;
  }

  _detachVisibilityListener() {
    if (!this._visibilityAttached || typeof document === 'undefined' || typeof document.removeEventListener !== 'function') {
      return;
    }
    document.removeEventListener('visibilitychange', this._boundVisibilityChange);
    this._visibilityAttached = false;
  }

  _handleVisibilityChange() {
    if (typeof document === 'undefined') {
      return;
    }

    if (document.hidden) {
      this._hidden = true;
      this._accumulator = 0;
      this._lastTimestamp = null;
      if (this.input && typeof this.input.clear === 'function') {
        this.input.clear();
      }
    } else {
      this._hidden = false;
      this._accumulator = 0;
      this._lastTimestamp = null;
    }
  }
}
