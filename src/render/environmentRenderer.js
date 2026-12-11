/**
 * Atmospheric dark fungal environment renderer with offscreen static tile caching,
 * deterministic organic variation, bioluminescent accents, and lantern darkness shading.
 * Tier 4 module — Phase 8 environment presentation.
 */

import { PLAYER_CONFIG, TILE_SIZE, TILE_TYPES } from '../config.js';

const COLOR_CHANNEL_CACHE = new Map();

function tileHash(col, row, salt = 0) {
  let h = (col * 374761393 + row * 668265263 + salt * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function colorChannels(color) {
  const key = typeof color === 'string' ? color : '';
  const cached = COLOR_CHANNEL_CACHE.get(key);
  if (cached) {
    return cached;
  }
  const match = /^#?([\da-f]{6})$/i.exec(key);
  if (!match) {
    COLOR_CHANNEL_CACHE.set(key, '59, 232, 208');
    return '59, 232, 208';
  }
  const value = Number.parseInt(match[1], 16);
  const channels = `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
  COLOR_CHANNEL_CACHE.set(key, channels);
  return channels;
}

export class EnvironmentRenderer {
  constructor() {
    this._cacheCanvas = null;
    this._cacheCtx = null;
    this._cacheDirty = true;
    this._cachedTilemap = null;
    this._cachedLevelId = null;
    this._cachedHighContrast = false;

    // Pre-computed mushroom cap glow anchors (rebuilt only when static cache rebuilds)
    this._glowAnchors = [];
    this.time = 0;
  }

  invalidateCache() {
    this._cacheDirty = true;
  }

  update(dt) {
    if (typeof dt === 'number' && Number.isFinite(dt) && dt > 0) {
      this.time += dt;
    }
  }

  _ensureCache(tilemap, level, highContrast) {
    const levelId = level?.id ?? null;
    if (
      !this._cacheDirty &&
      this._cachedTilemap === tilemap &&
      this._cachedLevelId === levelId &&
      this._cachedHighContrast === highContrast
    ) {
      return;
    }

    this._cachedTilemap = tilemap;
    this._cachedLevelId = levelId;
    this._cachedHighContrast = highContrast;
    this._cacheDirty = false;
    this._glowAnchors.length = 0;

    if (!tilemap) {
      return;
    }

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this._cacheCanvas) {
        this._cacheCanvas = document.createElement('canvas');
        this._cacheCtx = this._cacheCanvas.getContext('2d');
      }
      if (this._cacheCanvas && this._cacheCtx) {
        if (this._cacheCanvas.width !== tilemap.width || this._cacheCanvas.height !== tilemap.height) {
          this._cacheCanvas.width = tilemap.width;
          this._cacheCanvas.height = tilemap.height;
        }
        this._drawStaticChamber(this._cacheCtx, tilemap, level, highContrast);
      }
    }
  }

  renderStatic(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState?.tilemap) {
      return;
    }
    const { tilemap, level } = worldState;
    const highContrast = Boolean(accessibility?.highContrast);
    this._ensureCache(tilemap, level, highContrast);

    if (this._cacheCanvas && this._cacheCtx) {
      ctx.drawImage(this._cacheCanvas, 0, 0);
    } else {
      this._drawStaticChamber(ctx, tilemap, level, highContrast);
    }

    this._renderMushroomGlows(ctx, level, accessibility);
    this._renderSpawnThreshold(ctx, level);
  }

  renderLighting(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState?.tilemap || !worldState?.player) {
      return;
    }
    const { tilemap, level, player } = worldState;
    const highContrast = Boolean(accessibility?.highContrast);
    const baseDark = level?.palette?.ambientDarkness ?? 0.68;
    const darkness = highContrast ? baseDark * 0.42 : baseDark * 0.72;

    const visScale = Math.max(0.35, Math.min(1, player.sporeVisibilityFactor ?? 1));
    const innerRadius = (player.lanternBright
      ? PLAYER_CONFIG.lanternRadiusBright * 0.85
      : PLAYER_CONFIG.lanternRadiusDim * 0.75) * visScale;
    const outerRadius = (player.lanternBright ? 270 : 165) * visScale;
    const maxR = Math.max(tilemap.width, tilemap.height, outerRadius + 40);

    ctx.save();
    const grad = ctx.createRadialGradient(
      player.x,
      player.y,
      innerRadius * 0.45,
      player.x,
      player.y,
      outerRadius
    );
    grad.addColorStop(0, 'rgba(3, 5, 10, 0)');
    grad.addColorStop(0.55, `rgba(3, 5, 10, ${(darkness * 0.45).toFixed(3)})`);
    grad.addColorStop(1, `rgba(3, 5, 10, ${darkness.toFixed(3)})`);

    ctx.fillStyle = grad;
    ctx.fillRect(-tilemap.tileSize * 4, -tilemap.tileSize * 4, maxR + tilemap.tileSize * 8, maxR + tilemap.tileSize * 8);

    const pulse = accessibility?.reducedMotion
      ? 0.5
      : 0.5 + 0.5 * Math.sin(this.time * 0.38);
    const ambientAlpha = (highContrast ? 0.025 : 0.045 + pulse * 0.012).toFixed(3);
    const rgb = colorChannels(level?.palette?.accentGlow);
    const ambient = ctx.createRadialGradient(
      tilemap.width * 0.5,
      tilemap.height * 0.5,
      0,
      tilemap.width * 0.5,
      tilemap.height * 0.5,
      Math.max(tilemap.width, tilemap.height) * 0.78
    );
    ambient.addColorStop(0, `rgba(${rgb}, ${ambientAlpha})`);
    ambient.addColorStop(0.58, `rgba(${rgb}, ${(Number(ambientAlpha) * 0.42).toFixed(3)})`);
    ambient.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = ambient;
    ctx.fillRect(0, 0, tilemap.width, tilemap.height);
    ctx.restore();
  }

  _drawStaticChamber(ctx, tilemap, level, highContrast) {
    const floorTint = level?.palette?.floorTint ?? '#101722';
    const wallTint = level?.palette?.wallTint ?? '#1c2838';
    const accentGlow = level?.palette?.accentGlow ?? '#3be8d0';
    const ts = tilemap.tileSize;

    ctx.save();
    ctx.fillStyle = floorTint;
    ctx.fillRect(0, 0, tilemap.width, tilemap.height);

    for (let row = 0; row < tilemap.rows; row += 1) {
      for (let col = 0; col < tilemap.cols; col += 1) {
        const tile = tilemap.getTile(col, row);
        const x = col * ts;
        const y = row * ts;
        const h1 = tileHash(col, row, 1);
        const h2 = tileHash(col, row, 2);
        const h3 = tileHash(col, row, 3);

        if (tile === TILE_TYPES.CHASM) {
          this._drawChasmTile(ctx, tilemap, col, row, x, y, ts, h1, h2, highContrast);
        } else if (tile === TILE_TYPES.WALL) {
          this._drawWallTile(ctx, tilemap, col, row, x, y, ts, wallTint, accentGlow, h1, h2, h3, highContrast);
        } else if (tile === TILE_TYPES.PILLAR) {
          this._drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3);
          this._drawPillarTile(ctx, x, y, ts, accentGlow, h1, highContrast);
        } else {
          this._drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3);
          if (tile === TILE_TYPES.SHIELDED_FLOOR) {
            this._drawShieldedFloorDetail(ctx, x, y, ts);
          } else if (tile === TILE_TYPES.CHECKPOINT) {
            this._drawCheckpointDetail(ctx, x, y, ts, accentGlow);
          }
        }
      }
    }

    ctx.restore();
  }

  _drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3) {
    // Subtle seeded stone tone shift
    ctx.fillStyle = floorTint;
    ctx.fillRect(x, y, ts, ts);

    if (h1 > 0.52) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
      ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2);
    } else if (h1 < 0.28) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2);
    }

    // Subtle stone flagstone border
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.045)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, ts - 1, ts - 1);

    // Deterministic organic crack / pebble / damp fungal speck
    if (h2 > 0.68) {
      ctx.strokeStyle = 'rgba(4, 7, 12, 0.45)';
      ctx.beginPath();
      ctx.moveTo(x + 6 + h1 * 8, y + 8 + h3 * 6);
      ctx.lineTo(x + 14 + h2 * 8, y + 16 + h1 * 6);
      ctx.stroke();
    }

    if (h3 > 0.78) {
      ctx.fillStyle = accentGlow;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(x + 6 + h1 * 20, y + 6 + h2 * 20, 1.3 + h3 * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  _drawShieldedFloorDetail(ctx, x, y, ts) {
    ctx.strokeStyle = 'rgba(212, 157, 59, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 4.5, y + 4.5, ts - 9, ts - 9);
    ctx.fillStyle = 'rgba(212, 157, 59, 0.08)';
    ctx.fillRect(x + 5, y + 5, ts - 10, ts - 10);
  }

  _drawCheckpointDetail(ctx, x, y, ts, accentGlow) {
    ctx.strokeStyle = accentGlow;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x + ts * 0.5, y + ts * 0.5, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  _drawChasmTile(ctx, tilemap, col, row, x, y, ts, h1, h2, highContrast) {
    ctx.fillStyle = '#03050a';
    ctx.fillRect(x, y, ts, ts);

    // Subtle deep abyssal striations
    ctx.strokeStyle = 'rgba(24, 46, 72, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 10 + h1 * 12);
    ctx.lineTo(x + ts - 4, y + 8 + h2 * 14);
    ctx.stroke();

    // Inner drop-shadow rim along walkable neighbors
    const edgeColor = highContrast ? 'rgba(92, 224, 255, 0.65)' : 'rgba(54, 148, 198, 0.32)';
    ctx.fillStyle = edgeColor;
    if (tilemap.getTile(col, row - 1) !== TILE_TYPES.CHASM) {
      ctx.fillRect(x, y, ts, 2);
    }
    if (tilemap.getTile(col, row + 1) !== TILE_TYPES.CHASM) {
      ctx.fillRect(x, y + ts - 2, ts, 2);
    }
    if (tilemap.getTile(col - 1, row) !== TILE_TYPES.CHASM) {
      ctx.fillRect(x, y, 2, ts);
    }
    if (tilemap.getTile(col + 1, row) !== TILE_TYPES.CHASM) {
      ctx.fillRect(x + ts - 2, y, 2, ts);
    }
  }

  _drawWallTile(ctx, tilemap, col, row, x, y, ts, wallTint, accentGlow, h1, h2, h3, highContrast) {
    ctx.fillStyle = wallTint;
    ctx.fillRect(x, y, ts, ts);

    // Inner cavern rock block shading
    ctx.fillStyle = 'rgba(4, 7, 13, 0.42)';
    ctx.fillRect(x + 3, y + 3, ts - 6, ts - 6);

    // Deterministic rock fracture lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 5 + h1 * 10, y + 5);
    ctx.lineTo(x + 9 + h2 * 12, y + 14 + h3 * 10);
    ctx.stroke();

    // Exposed edge highlight bordering floor/chasm
    const ridgeColor = highContrast ? '#68fff0' : accentGlow;
    const ridgeAlpha = highContrast ? 0.85 : 0.28;
    ctx.fillStyle = ridgeColor;
    ctx.globalAlpha = ridgeAlpha;

    const openTop = !tilemap.isTileSolid(col, row - 1);
    const openBottom = !tilemap.isTileSolid(col, row + 1);
    const openLeft = !tilemap.isTileSolid(col - 1, row);
    const openRight = !tilemap.isTileSolid(col + 1, row);

    if (openTop) ctx.fillRect(x, y, ts, 2);
    if (openBottom) ctx.fillRect(x, y + ts - 2, ts, 2);
    if (openLeft) ctx.fillRect(x, y, 2, ts);
    if (openRight) ctx.fillRect(x + ts - 2, y, 2, ts);
    ctx.globalAlpha = 1;

    // Seeded bioluminescent shelf-mushroom caps along exposed inner wall faces
    if ((openBottom || openRight || openLeft) && h3 > 0.72) {
      const capX = x + 8 + h1 * 16;
      const capY = openBottom ? y + ts - 5 : y + 8 + h2 * 14;
      const capRadius = 2.6 + h1 * 2.0;

      ctx.fillStyle = accentGlow;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(capX, capY, capRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      this._glowAnchors.push({ x: capX, y: capY, r: capRadius * 3.4, phase: h2 * Math.PI * 2 });
    }
  }

  _drawPillarTile(ctx, x, y, ts, accentGlow, h1, highContrast) {
    const cx = x + ts * 0.5;
    const cy = y + ts * 0.5;

    // Stone pedestal base
    ctx.fillStyle = '#182433';
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // Fungal encrusted column cap
    ctx.fillStyle = '#25394d';
    ctx.strokeStyle = highContrast ? '#ffe082' : 'rgba(245, 182, 66, 0.55)';
    ctx.lineWidth = highContrast ? 2 : 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Small glowing cap accent
    ctx.fillStyle = accentGlow;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(cx + (h1 - 0.5) * 6, cy - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  _renderMushroomGlows(ctx, level, accessibility = null) {
    if (this._glowAnchors.length === 0) {
      return;
    }
    const accentGlow = level?.palette?.accentGlow ?? '#3be8d0';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = accentGlow;
    for (let i = 0; i < this._glowAnchors.length; i += 1) {
      const a = this._glowAnchors[i];
      const pulse = accessibility?.reducedMotion
        ? 0.135
        : 0.1 + 0.07 * Math.sin(this.time * 1.8 + a.phase);
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderSpawnThreshold(ctx, level) {
    const spawn = level?.spawn;
    if (!spawn) {
      return;
    }
    const sx = (spawn.col + 0.5) * TILE_SIZE;
    const sy = (spawn.row + 0.5) * TILE_SIZE;
    const accentGlow = level?.palette?.accentGlow ?? '#3be8d0';

    ctx.save();
    ctx.strokeStyle = accentGlow;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
