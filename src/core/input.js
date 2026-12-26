/**
 * Combined keyboard and mouse/cursor input manager and semantic action bindings.
 * Tier 1 module — tracks held, edge-pressed, and released keys plus canvas pointer input.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, KEY_BINDINGS } from '../config.js';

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
    this._rawPointerListener = null;

    this._downCodes = new Set();
    this._pressedCodes = new Set();
    this._releasedCodes = new Set();
    this._moveVector = { x: 0, y: 0 };

    this.pointer = {
      x: CANVAS_WIDTH * 0.5,
      y: CANVAS_HEIGHT * 0.5,
      inside: false,
      leftDown: false,
      rightDown: false,
      leftClicked: false,
      rightClicked: false,
    };

    this._onKeyDown = (event) => this._handleKeyDown(event);
    this._onKeyUp = (event) => this._handleKeyUp(event);
    this._onMouseMove = (event) => this._handlePointerEvent('move', event);
    this._onMouseDown = (event) => this._handlePointerEvent('down', event);
    this._onMouseUp = (event) => this._handlePointerEvent('up', event);
    this._onMouseLeave = () => this._handlePointerLeave();
    this._onContextMenu = (event) => {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
    };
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
    this._target.addEventListener('mouseup', this._onMouseUp);
    this._target.addEventListener('blur', this._onBlur);

    if (this._focusElement && typeof this._focusElement.addEventListener === 'function') {
      this._focusElement.addEventListener('mousemove', this._onMouseMove);
      this._focusElement.addEventListener('mousedown', this._onMouseDown);
      this._focusElement.addEventListener('mouseleave', this._onMouseLeave);
      this._focusElement.addEventListener('contextmenu', this._onContextMenu);
    }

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
      this._target.removeEventListener('mouseup', this._onMouseUp);
      this._target.removeEventListener('blur', this._onBlur);
    }

    if (this._focusElement && typeof this._focusElement.removeEventListener === 'function') {
      this._focusElement.removeEventListener('mousemove', this._onMouseMove);
      this._focusElement.removeEventListener('mousedown', this._onMouseDown);
      this._focusElement.removeEventListener('mouseleave', this._onMouseLeave);
      this._focusElement.removeEventListener('contextmenu', this._onContextMenu);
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

  setRawPointerListener(listener) {
    this._rawPointerListener = typeof listener === 'function' ? listener : null;
  }

  clear() {
    this._downCodes.clear();
    this._pressedCodes.clear();
    this._releasedCodes.clear();
    this._moveVector.x = 0;
    this._moveVector.y = 0;
    this.pointer.leftDown = false;
    this.pointer.rightDown = false;
    this.pointer.leftClicked = false;
    this.pointer.rightClicked = false;
  }

  endStep() {
    this._pressedCodes.clear();
    this._releasedCodes.clear();
    this.pointer.leftClicked = false;
    this.pointer.rightClicked = false;
  }

  _clientToCanvas(event) {
    const el = this._focusElement;
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      return {
        x: Number.isFinite(event?.offsetX) ? event.offsetX : this.pointer.x,
        y: Number.isFinite(event?.offsetY) ? event.offsetY : this.pointer.y,
      };
    }
    const rect = el.getBoundingClientRect();
    const w = rect.width > 0 ? rect.width : CANVAS_WIDTH;
    const h = rect.height > 0 ? rect.height : CANVAS_HEIGHT;
    const x = Math.max(0, Math.min(CANVAS_WIDTH, ((event.clientX - rect.left) * CANVAS_WIDTH) / w));
    const y = Math.max(0, Math.min(CANVAS_HEIGHT, ((event.clientY - rect.top) * CANVAS_HEIGHT) / h));
    return { x, y };
  }

  _handlePointerLeave() {
    this.pointer.inside = false;
    this.pointer.leftDown = false;
    this.pointer.rightDown = false;
    if (this._rawPointerListener) {
      this._rawPointerListener({
        type: 'leave',
        x: this.pointer.x,
        y: this.pointer.y,
        button: -1,
      });
    }
  }

  _handlePointerEvent(type, event) {
    if (!event) {
      return;
    }
    const coords = this._clientToCanvas(event);
    this.pointer.x = coords.x;
    this.pointer.y = coords.y;
    this.pointer.inside = true;

    const button = typeof event.button === 'number' ? event.button : 0;

    if (type === 'down') {
      if (this._focusElement && typeof document !== 'undefined' && document.activeElement !== this._focusElement) {
        if (typeof this._focusElement.focus === 'function') {
          this._focusElement.focus();
        }
      }
      if (button === 0) {
        this.pointer.leftDown = true;
        this.pointer.leftClicked = true;
      } else if (button === 2) {
        this.pointer.rightDown = true;
        this.pointer.rightClicked = true;
      }
    } else if (type === 'up') {
      if (button === 0) {
        this.pointer.leftDown = false;
      } else if (button === 2) {
        this.pointer.rightDown = false;
      }
    }

    if (this._rawPointerListener) {
      this._rawPointerListener({
        type,
        x: coords.x,
        y: coords.y,
        button,
        originalEvent: event,
      });
    }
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

  getPointer() {
    return this.pointer;
  }

  isLeftDown() {
    return this.pointer.leftDown;
  }

  isRightDown() {
    return this.pointer.rightDown;
  }

  wasLeftClicked() {
    return this.pointer.leftClicked;
  }

  wasRightClicked() {
    return this.pointer.rightClicked;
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
