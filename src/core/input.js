/**
 * Keyboard-only input manager and semantic action bindings.
 * Tier 1 module — tracks held, edge-pressed, and released keys with zero mouse dependency.
 */

import { KEY_BINDINGS } from '../config.js';

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Tab',
  'Backspace',
]);

export class InputManager {
  constructor(bindings = KEY_BINDINGS) {
    this.bindings = bindings;
    this.attached = false;

    this._target = null;
    this._focusElement = null;
    this._rawKeyListener = null;

    this._downCodes = new Set();
    this._pressedCodes = new Set();
    this._releasedCodes = new Set();
    this._moveVector = { x: 0, y: 0 };

    this._onKeyDown = (event) => this._handleKeyDown(event);
    this._onKeyUp = (event) => this._handleKeyUp(event);
    this._onBlur = () => this.clear();
  }

  attach(target = typeof window !== 'undefined' ? window : null, focusElement = null) {
    if (this.attached || !target || typeof target.addEventListener !== 'function') {
      return false;
    }

    this._target = target;
    this._focusElement = focusElement;
    this._target.addEventListener('keydown', this._onKeyDown);
    this._target.addEventListener('keyup', this._onKeyUp);
    this._target.addEventListener('blur', this._onBlur);
    this.attached = true;
    return true;
  }

  detach() {
    if (!this.attached || !this._target) {
      return false;
    }

    if (typeof this._target.removeEventListener === 'function') {
      this._target.removeEventListener('keydown', this._onKeyDown);
      this._target.removeEventListener('keyup', this._onKeyUp);
      this._target.removeEventListener('blur', this._onBlur);
    }

    this._target = null;
    this._focusElement = null;
    this.attached = false;
    this.clear();
    return true;
  }

  setRawKeyListener(listener) {
    this._rawKeyListener = typeof listener === 'function' ? listener : null;
  }

  clear() {
    this._downCodes.clear();
    this._pressedCodes.clear();
    this._releasedCodes.clear();
    this._moveVector.x = 0;
    this._moveVector.y = 0;
  }

  endStep() {
    this._pressedCodes.clear();
    this._releasedCodes.clear();
  }

  _shouldPreventDefault(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }
    return PREVENT_DEFAULT_CODES.has(event.code);
  }

  _handleKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (this._focusElement && typeof document !== 'undefined' && document.activeElement !== this._focusElement) {
      if (typeof this._focusElement.focus === 'function') {
        this._focusElement.focus();
      }
    }

    if (this._shouldPreventDefault(event) && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    const code = event.code;
    if (!event.repeat && !this._downCodes.has(code)) {
      this._pressedCodes.add(code);
    }
    this._downCodes.add(code);

    if (this._rawKeyListener) {
      this._rawKeyListener(event);
    }
  }

  _handleKeyUp(event) {
    const code = event.code;
    if (this._downCodes.has(code)) {
      this._downCodes.delete(code);
      this._releasedCodes.add(code);
    }
  }

  isDown(action) {
    const codes = this.bindings[action];
    if (!codes) {
      return false;
    }
    for (let i = 0; i < codes.length; i += 1) {
      if (this._downCodes.has(codes[i])) {
        return true;
      }
    }
    return false;
  }

  wasPressed(action) {
    const codes = this.bindings[action];
    if (!codes) {
      return false;
    }
    for (let i = 0; i < codes.length; i += 1) {
      if (this._pressedCodes.has(codes[i])) {
        return true;
      }
    }
    return false;
  }

  wasReleased(action) {
    const codes = this.bindings[action];
    if (!codes) {
      return false;
    }
    for (let i = 0; i < codes.length; i += 1) {
      if (this._releasedCodes.has(codes[i])) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns a reused normalized 2D movement vector (zero allocation).
   */
  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.isDown('MOVE_LEFT')) x -= 1;
    if (this.isDown('MOVE_RIGHT')) x += 1;
    if (this.isDown('MOVE_UP')) y -= 1;
    if (this.isDown('MOVE_DOWN')) y += 1;

    if (x !== 0 && y !== 0) {
      const invSqrt2 = Math.SQRT1_2;
      x *= invSqrt2;
      y *= invSqrt2;
    }

    this._moveVector.x = x;
    this._moveVector.y = y;
    return this._moveVector;
  }
}
