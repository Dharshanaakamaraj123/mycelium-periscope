/**
 * Top-level game state machine (TITLE, LEVEL_SELECT, PLAYING, PAUSED, CHAMBER_CLEAR, FAIL, WIN).
 * Tier 5 module — validates transitions and dispatches update/render/key hooks safely.
 */

import { GAME_STATES } from '../config.js';

const VALID_STATES = new Set(Object.values(GAME_STATES));

export const ALLOWED_STATE_TRANSITIONS = Object.freeze({
  [GAME_STATES.TITLE]: new Set([GAME_STATES.LEVEL_SELECT, GAME_STATES.PLAYING]),
  [GAME_STATES.LEVEL_SELECT]: new Set([GAME_STATES.TITLE, GAME_STATES.PLAYING]),
  [GAME_STATES.PLAYING]: new Set([
    GAME_STATES.PAUSED,
    GAME_STATES.CHAMBER_CLEAR,
    GAME_STATES.FAIL,
    GAME_STATES.WIN,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.PAUSED]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
    GAME_STATES.LEVEL_SELECT,
  ]),
  [GAME_STATES.CHAMBER_CLEAR]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.WIN,
    GAME_STATES.TITLE,
    GAME_STATES.LEVEL_SELECT,
  ]),
  [GAME_STATES.FAIL]: new Set([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
    GAME_STATES.LEVEL_SELECT,
  ]),
  [GAME_STATES.WIN]: new Set([GAME_STATES.TITLE, GAME_STATES.LEVEL_SELECT]),
});

export class StateMachine {
  constructor(initialState = GAME_STATES.TITLE, { onTransition = null } = {}) {
    if (!VALID_STATES.has(initialState)) {
      throw new Error(`Invalid initial state: ${String(initialState)}`);
    }
    this.currentState = initialState;
    this.previousState = null;
    this.states = new Map();
    this.onTransition = typeof onTransition === 'function' ? onTransition : null;
    this._isTransitioning = false;
  }

  register(name, handler) {
    if (!VALID_STATES.has(name)) {
      throw new Error(`Cannot register unknown game state: ${String(name)}`);
    }
    this.states.set(name, handler ?? {});
  }

  canTransition(nextState) {
    if (!VALID_STATES.has(nextState) || !this.states.has(nextState)) {
      return false;
    }
    if (nextState === this.currentState) {
      return false;
    }
    const allowed = ALLOWED_STATE_TRANSITIONS[this.currentState];
    return Boolean(allowed && allowed.has(nextState));
  }

  transition(nextState, payload = null, { force = false } = {}) {
    if (this._isTransitioning) {
      console.warn(`Ignored nested transition to "${String(nextState)}" while transitioning.`);
      return false;
    }

    if (!VALID_STATES.has(nextState)) {
      console.warn(`Invalid game state "${String(nextState)}".`);
      return false;
    }

    if (!this.states.has(nextState)) {
      console.warn(`State "${String(nextState)}" has no registered handler.`);
      return false;
    }

    if (!force && !this.canTransition(nextState)) {
      if (nextState !== this.currentState) {
        console.warn(`Disallowed state transition: ${this.currentState} -> ${nextState}`);
      }
      return false;
    }

    const prevState = this.currentState;
    const prevHandler = this.states.get(prevState);
    const nextHandler = this.states.get(nextState);

    this._isTransitioning = true;
    try {
      if (prevHandler && typeof prevHandler.exit === 'function') {
        prevHandler.exit(nextState, payload);
      }

      this.previousState = prevState;
      this.currentState = nextState;

      if (nextHandler && typeof nextHandler.enter === 'function') {
        nextHandler.enter(prevState, payload);
      }
    } finally {
      this._isTransitioning = false;
    }

    if (this.onTransition) {
      this.onTransition(nextState, prevState, payload);
    }
    return true;
  }

  handleKeyDown(event) {
    const handler = this.states.get(this.currentState);
    if (handler && typeof handler.handleKeyDown === 'function') {
      return handler.handleKeyDown(event);
    }
    return false;
  }

  handlePointer(event) {
    const handler = this.states.get(this.currentState);
    if (handler && typeof handler.handlePointer === 'function') {
      return handler.handlePointer(event);
    }
    return false;
  }

  update(dt) {
    const handler = this.states.get(this.currentState);
    if (handler && typeof handler.update === 'function') {
      handler.update(dt);
    }
  }

  render(ctx, alpha = 1) {
    const handler = this.states.get(this.currentState);
    if (handler && typeof handler.render === 'function') {
      handler.render(ctx, alpha);
    }
  }
}
