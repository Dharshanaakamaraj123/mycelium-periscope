/**
 * Top-level game state machine (TITLE, LEVEL_SELECT, PLAYING, PAUSED, CHAMBER_CLEAR, FAIL, WIN).
 * Tier 5 module — full implementation scheduled for Phase 5.
 */

import { GAME_STATES } from '../config.js';

export class StateMachine {
  constructor(initialState = GAME_STATES.TITLE) {
    this.currentState = initialState;
    this.states = new Map();
  }

  register(name, handler) {
    this.states.set(name, handler);
  }

  transition(nextState, _payload = null) {
    // Phase 5: Invoke exit/enter hooks and swap active state.
    this.currentState = nextState;
  }

  update(_dt) {}

  render(_ctx) {}
}
