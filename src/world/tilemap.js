/**
 * 30x18 chamber tilemap grid representation and collision query helpers.
 * Tier 2 module — full implementation scheduled for Phase 7.
 */

import { GRID_COLS, GRID_ROWS, TILE_SIZE, TILE_TYPES } from '../config.js';

export class Tilemap {
  constructor(layout = []) {
    this.cols = GRID_COLS;
    this.rows = GRID_ROWS;
    this.tileSize = TILE_SIZE;
    this.layout = layout;
  }

  getTile(col, row) {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return TILE_TYPES.WALL;
    }
    return this.layout[row]?.[col] ?? TILE_TYPES.FLOOR;
  }
}
