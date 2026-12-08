/**
 * 30x18 chamber tilemap grid representation and circle-vs-tile collision helpers.
 * Tier 2 module — Phase 7 implements collision queries, wall sliding, and anti-tunneling.
 */

import { GRID_COLS, GRID_ROWS, TILE_SIZE, TILE_TYPES } from '../config.js';
import { clamp, resolveCircleAABB } from '../core/math.js';

const KNOWN_TILES = new Set(Object.values(TILE_TYPES));

export class Tilemap {
  constructor(layout = []) {
    this.cols = GRID_COLS;
    this.rows = GRID_ROWS;
    this.tileSize = TILE_SIZE;
    this.width = this.cols * this.tileSize;
    this.height = this.rows * this.tileSize;
    this.layout = Array.isArray(layout) ? layout : [];

    // Reused scratch objects to prevent allocations inside fixed-timestep collision checks.
    this._aabbOut = { x: 0, y: 0, collided: false };
    this._moveOut = { x: 0, y: 0, hitX: false, hitY: false };
  }

  isInBounds(col, row) {
    return (
      Number.isInteger(col) &&
      Number.isInteger(row) &&
      col >= 0 &&
      col < this.cols &&
      row >= 0 &&
      row < this.rows
    );
  }

  getTile(col, row) {
    if (!this.isInBounds(col, row)) {
      return TILE_TYPES.WALL;
    }
    const rowData = this.layout[row];
    if (typeof rowData !== 'string' && !Array.isArray(rowData)) {
      return TILE_TYPES.FLOOR;
    }
    const raw = rowData[col];
    if (raw === undefined || raw === null) {
      return TILE_TYPES.FLOOR;
    }
    return KNOWN_TILES.has(raw) ? raw : TILE_TYPES.WALL;
  }

  worldToTile(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { col: -1, row: -1 };
    }
    return {
      col: Math.floor(x / this.tileSize),
      row: Math.floor(y / this.tileSize),
    };
  }

  tileToWorldCenter(col, row) {
    return {
      x: (col + 0.5) * this.tileSize,
      y: (row + 0.5) * this.tileSize,
    };
  }

  isTileSolid(col, row) {
    const tile = this.getTile(col, row);
    return tile === TILE_TYPES.WALL || tile === TILE_TYPES.PILLAR;
  }

  isTileChasm(col, row) {
    return this.getTile(col, row) === TILE_TYPES.CHASM;
  }

  isChasmBridged(col, row, activeBridges = null) {
    if (!activeBridges) {
      return false;
    }
    if (activeBridges instanceof Set) {
      return activeBridges.has(`${col},${row}`);
    }
    if (Array.isArray(activeBridges)) {
      for (let i = 0; i < activeBridges.length; i += 1) {
        const bridge = activeBridges[i];
        if (!bridge?.active || !Array.isArray(bridge.tiles)) {
          continue;
        }
        for (let j = 0; j < bridge.tiles.length; j += 1) {
          const t = bridge.tiles[j];
          if (t.col === col && t.row === row) {
            return true;
          }
        }
      }
    }
    return false;
  }

  isTileWalkable(col, row, activeBridges = null) {
    if (!this.isInBounds(col, row)) {
      return false;
    }
    if (this.isTileSolid(col, row)) {
      return false;
    }
    if (this.isTileChasm(col, row) && !this.isChasmBridged(col, row, activeBridges)) {
      return false;
    }
    return true;
  }

  isTileBlocked(col, row, activeBridges = null) {
    return !this.isTileWalkable(col, row, activeBridges);
  }

  /**
   * Pushes a circle out of any nearby blocked tiles within its bounding box.
   * Two relaxation passes prevent squeezing through diagonal tile corners.
   */
  resolveCircleCollisions(x, y, radius, activeBridges = null, out = this._aabbOut) {
    let rx = Number.isFinite(x) ? x : radius;
    let ry = Number.isFinite(y) ? y : radius;
    const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
    let collided = false;

    for (let pass = 0; pass < 2; pass += 1) {
      const minCol = Math.floor((rx - safeRadius) / this.tileSize);
      const maxCol = Math.floor((rx + safeRadius) / this.tileSize);
      const minRow = Math.floor((ry - safeRadius) / this.tileSize);
      const maxRow = Math.floor((ry + safeRadius) / this.tileSize);

      for (let row = minRow; row <= maxRow; row += 1) {
        for (let col = minCol; col <= maxCol; col += 1) {
          if (!this.isTileBlocked(col, row, activeBridges)) {
            continue;
          }
          const minX = col * this.tileSize;
          const minY = row * this.tileSize;
          const maxX = minX + this.tileSize;
          const maxY = minY + this.tileSize;

          resolveCircleAABB(rx, ry, safeRadius, minX, minY, maxX, maxY, this._aabbOut);
          if (this._aabbOut.collided) {
            rx = this._aabbOut.x;
            ry = this._aabbOut.y;
            collided = true;
          }
        }
      }
    }

    // Clamp strictly inside chamber bounds as an additional safety boundary.
    const clampedX = clamp(rx, safeRadius, this.width - safeRadius);
    const clampedY = clamp(ry, safeRadius, this.height - safeRadius);
    if (clampedX !== rx || clampedY !== ry) {
      collided = true;
      rx = clampedX;
      ry = clampedY;
    }

    out.x = rx;
    out.y = ry;
    out.collided = collided;
    return out;
  }

  /**
   * Moves a circle by (dx, dy) using sub-steps (< radius/2) and axis-separated passes
   * to prevent tunneling at high speeds while preserving smooth wall sliding.
   */
  resolveCircleMovement(x, y, dx, dy, radius, activeBridges = null) {
    const startX = Number.isFinite(x) ? x : radius;
    const startY = Number.isFinite(y) ? y : radius;
    const moveDx = Number.isFinite(dx) ? dx : 0;
    const moveDy = Number.isFinite(dy) ? dy : 0;
    const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;

    const totalDist = Math.hypot(moveDx, moveDy);
    const maxStepDist = Math.max(1, safeRadius * 0.5);
    const substeps = Math.max(1, Math.ceil(totalDist / maxStepDist));
    const stepDx = moveDx / substeps;
    const stepDy = moveDy / substeps;

    let curX = startX;
    let curY = startY;
    let hitX = false;
    let hitY = false;

    for (let i = 0; i < substeps; i += 1) {
      if (stepDx !== 0) {
        const prevX = curX;
        const resolvedX = this.resolveCircleCollisions(
          curX + stepDx,
          curY,
          safeRadius,
          activeBridges,
          this._aabbOut
        );
        if (resolvedX.collided && Math.abs(resolvedX.x - (prevX + stepDx)) > 1e-4) {
          hitX = true;
        }
        curX = resolvedX.x;
        curY = resolvedX.y;
      }

      if (stepDy !== 0) {
        const prevY = curY;
        const resolvedY = this.resolveCircleCollisions(
          curX,
          curY + stepDy,
          safeRadius,
          activeBridges,
          this._aabbOut
        );
        if (resolvedY.collided && Math.abs(resolvedY.y - (prevY + stepDy)) > 1e-4) {
          hitY = true;
        }
        curX = resolvedY.x;
        curY = resolvedY.y;
      }
    }

    if (totalDist === 0) {
      const settled = this.resolveCircleCollisions(curX, curY, safeRadius, activeBridges, this._aabbOut);
      curX = settled.x;
      curY = settled.y;
    }

    this._moveOut.x = curX;
    this._moveOut.y = curY;
    this._moveOut.hitX = hitX;
    this._moveOut.hitY = hitY;
    return this._moveOut;
  }
}
