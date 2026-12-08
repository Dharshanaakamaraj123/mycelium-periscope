/**
 * Hidden Hyphae Bridges and illuminated Safe Corridors linked to Receptor Nodes.
 * Tier 2 module — Phase 11 implements reveal/fade animations, 0.75s retraction safety buffer,
 * and synchronization with Tilemap chasm traversal.
 */

import { HYPHAE_CONFIG, TILE_SIZE } from '../config.js';

export const HYPHAE_KINDS = Object.freeze({
  BRIDGE: 'bridge',
  CORRIDOR: 'corridor',
});

export function createHyphaeBridge({
  id,
  kind = HYPHAE_KINDS.BRIDGE,
  tiles = [],
  requiredReceptors = [],
  gateMode = 'all',
  retractBufferSec = HYPHAE_CONFIG.retractBufferSec,
} = {}) {
  const safeKind = kind === HYPHAE_KINDS.CORRIDOR ? HYPHAE_KINDS.CORRIDOR : HYPHAE_KINDS.BRIDGE;
  return {
    id: id ?? `hyphae_${safeKind}`,
    kind: safeKind,
    tiles: Array.isArray(tiles) ? tiles.map((t) => ({ col: t.col, row: t.row })) : [],
    requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
    gateMode: gateMode === 'any' ? 'any' : 'all',
    retractBufferSec:
      typeof retractBufferSec === 'number' && Number.isFinite(retractBufferSec) && retractBufferSec >= 0
        ? retractBufferSec
        : HYPHAE_CONFIG.retractBufferSec,
    powered: false,
    active: false,
    revealProgress: 0,
    retractWarningTimer: 0,
    isFlickering: false,
    justActivated: false,
    pulsePhase: 0,
  };
}

export function areReceptorsSatisfied(requiredReceptors = [], receptors = [], gateMode = 'all') {
  if (!Array.isArray(requiredReceptors) || requiredReceptors.length === 0) {
    return false;
  }
  if (!Array.isArray(receptors) || receptors.length === 0) {
    return false;
  }

  let matchedCount = 0;
  for (let i = 0; i < requiredReceptors.length; i += 1) {
    const reqId = requiredReceptors[i];
    let isActive = false;
    for (let j = 0; j < receptors.length; j += 1) {
      if (receptors[j]?.id === reqId && receptors[j].active) {
        isActive = true;
        break;
      }
    }
    if (gateMode === 'any' && isActive) {
      return true;
    }
    if (gateMode !== 'any' && !isActive) {
      return false;
    }
    if (isActive) {
      matchedCount += 1;
    }
  }

  return gateMode === 'any' ? matchedCount > 0 : matchedCount === requiredReceptors.length;
}

export function isPlayerOnHyphae(player, bridge, tileSize = TILE_SIZE) {
  if (!player || !bridge || !Array.isArray(bridge.tiles) || bridge.tiles.length === 0) {
    return false;
  }
  const r = player.radius ?? 10;
  const minCol = Math.floor((player.x - r) / tileSize);
  const maxCol = Math.floor((player.x + r) / tileSize);
  const minRow = Math.floor((player.y - r) / tileSize);
  const maxRow = Math.floor((player.y + r) / tileSize);

  for (let i = 0; i < bridge.tiles.length; i += 1) {
    const t = bridge.tiles[i];
    if (t.col >= minCol && t.col <= maxCol && t.row >= minRow && t.row <= maxRow) {
      return true;
    }
  }
  return false;
}

export function isPointInSafeCorridor(x, y, bridges = [], tileSize = TILE_SIZE) {
  if (!Array.isArray(bridges) || !Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  const col = Math.floor(x / tileSize);
  const row = Math.floor(y / tileSize);
  for (let i = 0; i < bridges.length; i += 1) {
    const b = bridges[i];
    if (!b?.active || b.kind !== HYPHAE_KINDS.CORRIDOR) {
      continue;
    }
    for (let j = 0; j < b.tiles.length; j += 1) {
      if (b.tiles[j].col === col && b.tiles[j].row === row) {
        return true;
      }
    }
  }
  return false;
}

export function updateHyphaeNetwork(
  bridges = [],
  receptors = [],
  player = null,
  dt = 0,
  tileSize = TILE_SIZE
) {
  if (!Array.isArray(bridges) || bridges.length === 0) {
    return;
  }
  const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

  for (let i = 0; i < bridges.length; i += 1) {
    const bridge = bridges[i];
    const wasActive = bridge.active;
    bridge.justActivated = false;
    bridge.pulsePhase += safeDt * 2.4;

    const nowPowered = areReceptorsSatisfied(bridge.requiredReceptors, receptors, bridge.gateMode);
    bridge.powered = nowPowered;

    if (nowPowered) {
      bridge.retractWarningTimer = 0;
      bridge.isFlickering = false;
      bridge.revealProgress = Math.min(1, bridge.revealProgress + safeDt * HYPHAE_CONFIG.revealSpeed);
      bridge.active = bridge.revealProgress >= HYPHAE_CONFIG.activeThreshold;
    } else if (
      bridge.active &&
      bridge.kind === HYPHAE_KINDS.BRIDGE &&
      isPlayerOnHyphae(player, bridge, tileSize)
    ) {
      if (!bridge.isFlickering && bridge.retractWarningTimer <= 0) {
        bridge.retractWarningTimer = bridge.retractBufferSec;
      } else {
        bridge.retractWarningTimer = Math.max(0, bridge.retractWarningTimer - safeDt);
      }

      if (bridge.retractWarningTimer > 0) {
        bridge.isFlickering = true;
        bridge.active = true;
      } else {
        bridge.isFlickering = false;
        bridge.active = false;
      }
    } else {
      bridge.retractWarningTimer = 0;
      bridge.isFlickering = false;
      bridge.revealProgress = Math.max(0, bridge.revealProgress - safeDt * HYPHAE_CONFIG.fadeSpeed);
      if (bridge.revealProgress < HYPHAE_CONFIG.activeThreshold) {
        bridge.active = false;
      }
    }

    if (!wasActive && bridge.active) {
      bridge.justActivated = true;
    }
  }
}

/**
 * Tracks last walkable non-chasm anchor and safely returns the scout to the bank
 * if an unlatched bridge retracts completely while still standing over an abyss.
 */
export function maintainPlayerBridgeSafety(player, tilemap, bridges = []) {
  if (!player || !tilemap) {
    return false;
  }
  const pos = tilemap.worldToTile(player.x, player.y);
  if (!tilemap.isInBounds(pos.col, pos.row)) {
    return false;
  }

  if (!tilemap.isTileBlocked(pos.col, pos.row, null)) {
    // Current tile is solid ground (non-chasm, non-wall): record safe bank position.
    player._lastSafeX = player.x;
    player._lastSafeY = player.y;
    return false;
  }

  if (tilemap.isTileChasm(pos.col, pos.row) && !tilemap.isChasmBridged(pos.col, pos.row, bridges)) {
    const resolved = tilemap.resolveCircleCollisions(player.x, player.y, player.radius, bridges);
    const afterPos = tilemap.worldToTile(resolved.x, resolved.y);
    if (!tilemap.isTileBlocked(afterPos.col, afterPos.row, bridges)) {
      player.x = resolved.x;
      player.y = resolved.y;
      return true;
    }
    if (Number.isFinite(player._lastSafeX) && Number.isFinite(player._lastSafeY)) {
      player.x = player._lastSafeX;
      player.y = player._lastSafeY;
      player.stopMotion();
      return true;
    }
  }
  return false;
}
