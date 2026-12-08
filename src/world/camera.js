/**
 * Camera controller handling Periscope Peek panning and screen shake offsets.
 * Tier 2 module — full implementation scheduled for Phase 8.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';

export class Camera {
  constructor() {
    this.width = CANVAS_WIDTH;
    this.height = CANVAS_HEIGHT;
    this.offsetX = 0;
    this.offsetY = 0;
    this.shakeTrauma = 0;
  }

  reset() {
    this.offsetX = 0;
    this.offsetY = 0;
    this.shakeTrauma = 0;
  }

  update(_dt) {
    // Phase 8: Interpolate Periscope Peek and decay trauma.
  }
}
