/**
 * Keyboard-only input manager and semantic action bindings.
 * Tier 1 module — full implementation scheduled for Phase 4/5.
 */

import { KEY_BINDINGS } from '../config.js';

export class InputManager {
  constructor(bindings = KEY_BINDINGS) {
    this.bindings = bindings;
    this.attached = false;
  }

  attach() {
    // Phase 5: Bind window keydown/keyup/blur listeners with scroll prevention.
    this.attached = true;
  }

  detach() {
    this.attached = false;
  }

  isDown(_action) {
    return false;
  }

  wasPressed(_action) {
    return false;
  }
}
