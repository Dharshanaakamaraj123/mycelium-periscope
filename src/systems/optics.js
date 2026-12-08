/**
 * Deterministic multi-bounce optical beam raycasting, prism redirection, beam splitting,
 * obstacle occlusion, and infinite-loop cycle prevention.
 * Tier 3 module — Phase 10 implementation.
 */

import { OPTICS_CONFIG } from '../config.js';
import { DIRECTION_VECTORS, normalizeDirIndex, rayCircleIntersect } from '../core/math.js';
import { getPrismOutputDirs } from '../entities/prism.js';

function castTilemapRay(ox, oy, dx, dy, tilemap, maxLength) {
  if (!tilemap) {
    return {
      t: maxLength,
      x: ox + dx * maxLength,
      y: oy + dy * maxLength,
      hitWall: false,
    };
  }

  const ts = tilemap.tileSize;
  let col = Math.floor(ox / ts);
  let row = Math.floor(oy / ts);

  if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
    return { t: 0, x: ox, y: oy, hitWall: true };
  }

  const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
  const stepY = dy > 1e-9 ? 1 : dy < -1e-9 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(ts / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(ts / dy) : Infinity;

  let tMaxX = Infinity;
  if (stepX > 0) {
    tMaxX = ((col + 1) * ts - ox) / dx;
  } else if (stepX < 0) {
    tMaxX = (col * ts - ox) / dx;
  }

  let tMaxY = Infinity;
  if (stepY > 0) {
    tMaxY = ((row + 1) * ts - oy) / dy;
  } else if (stepY < 0) {
    tMaxY = (row * ts - oy) / dy;
  }

  const maxSteps = tilemap.cols + tilemap.rows + 4;
  let t = 0;

  for (let step = 0; step < maxSteps; step += 1) {
    if (Math.abs(tMaxX - tMaxY) <= 1e-7) {
      t = tMaxX;
      if (t >= maxLength) {
        break;
      }
      const blockedX = !tilemap.isInBounds(col + stepX, row) || tilemap.isTileSolid(col + stepX, row);
      const blockedY = !tilemap.isInBounds(col, row + stepY) || tilemap.isTileSolid(col, row + stepY);
      const blockedDiag =
        !tilemap.isInBounds(col + stepX, row + stepY) || tilemap.isTileSolid(col + stepX, row + stepY);

      if (blockedX || blockedY || blockedDiag) {
        return {
          t,
          x: ox + dx * t,
          y: oy + dy * t,
          hitWall: true,
        };
      }
      col += stepX;
      row += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      t = tMaxX;
      if (t >= maxLength) {
        break;
      }
      col += stepX;
      tMaxX += tDeltaX;
      if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
        return {
          t,
          x: ox + dx * t,
          y: oy + dy * t,
          hitWall: true,
        };
      }
    } else {
      t = tMaxY;
      if (t >= maxLength) {
        break;
      }
      row += stepY;
      tMaxY += tDeltaY;
      if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
        return {
          t,
          x: ox + dx * t,
          y: oy + dy * t,
          hitWall: true,
        };
      }
    }
  }

  return {
    t: maxLength,
    x: ox + dx * maxLength,
    y: oy + dy * maxLength,
    hitWall: false,
  };
}

export function castOpticalRay(
  ox,
  oy,
  dirIndex,
  worldState,
  {
    sourceId = null,
    maxLength = OPTICS_CONFIG.maxRayLength,
    hitRadius = OPTICS_CONFIG.entityHitRadius,
  } = {}
) {
  const safeDir = normalizeDirIndex(dirIndex);
  const vec = DIRECTION_VECTORS[safeDir];
  const dx = vec.x;
  const dy = vec.y;

  const tileHit = castTilemapRay(ox, oy, dx, dy, worldState?.tilemap ?? null, maxLength);
  let bestT = tileHit.t;
  let endX = tileHit.x;
  let endY = tileHit.y;
  let hitKind = tileHit.hitWall ? 'wall' : 'none';
  let hitId = null;
  let hitEntity = null;

  const prisms = worldState?.prisms;
  if (Array.isArray(prisms)) {
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      if (!prism || prism.id === sourceId) {
        continue;
      }
      const t = rayCircleIntersect(ox, oy, dx, dy, prism.x, prism.y, hitRadius);
      if (t !== null && t < bestT) {
        bestT = t;
        endX = prism.x;
        endY = prism.y;
        hitKind = 'prism';
        hitId = prism.id;
        hitEntity = prism;
      }
    }
  }

  const receptors = worldState?.receptors;
  if (Array.isArray(receptors)) {
    for (let i = 0; i < receptors.length; i += 1) {
      const receptor = receptors[i];
      if (!receptor || receptor.id === sourceId) {
        continue;
      }
      const t = rayCircleIntersect(ox, oy, dx, dy, receptor.x, receptor.y, hitRadius);
      if (t !== null && t < bestT) {
        bestT = t;
        endX = receptor.x;
        endY = receptor.y;
        hitKind = 'receptor';
        hitId = receptor.id;
        hitEntity = receptor;
      }
    }
  }

  const blockers = worldState?.beamBlockers;
  if (Array.isArray(blockers)) {
    for (let i = 0; i < blockers.length; i += 1) {
      const blocker = blockers[i];
      if (!blocker || blocker.active === false) {
        continue;
      }
      const bRadius = blocker.radius ?? hitRadius;
      const t = rayCircleIntersect(ox, oy, dx, dy, blocker.x, blocker.y, bRadius);
      if (t !== null && t < bestT) {
        bestT = t;
        endX = ox + dx * t;
        endY = oy + dy * t;
        hitKind = 'blocker';
        hitId = blocker.id ?? null;
        hitEntity = blocker;
      }
    }
  }

  return {
    x1: ox,
    y1: oy,
    x2: endX,
    y2: endY,
    dir: safeDir,
    t: bestT,
    hitKind,
    hitId,
    hitEntity,
  };
}

export function computeOpticalBeams(
  worldState,
  {
    maxBounces = OPTICS_CONFIG.maxBounces,
    maxRayLength = OPTICS_CONFIG.maxRayLength,
    maxSegments = OPTICS_CONFIG.maxSegments,
  } = {}
) {
  const emitters = worldState?.emitters;
  if (!Array.isArray(emitters) || emitters.length === 0) {
    return [];
  }

  const segments = [];
  const queue = [];
  const visitedStates = new Set();

  for (let i = 0; i < emitters.length; i += 1) {
    const em = emitters[i];
    if (!em || em.enabled === false) {
      continue;
    }
    const dir = normalizeDirIndex(em.dir);
    const key = `em:${em.id}:${dir}:${em.wavelength}`;
    if (visitedStates.has(key)) {
      continue;
    }
    visitedStates.add(key);
    queue.push({
      x: em.x,
      y: em.y,
      dir,
      wavelength: em.wavelength,
      depth: 0,
      sourceId: em.id,
    });
  }

  let head = 0;
  while (head < queue.length && segments.length < maxSegments) {
    const ray = queue[head];
    head += 1;

    const hit = castOpticalRay(ray.x, ray.y, ray.dir, worldState, {
      sourceId: ray.sourceId,
      maxLength: maxRayLength,
    });

    segments.push({
      x1: hit.x1,
      y1: hit.y1,
      x2: hit.x2,
      y2: hit.y2,
      dir: hit.dir,
      wavelength: ray.wavelength,
      depth: ray.depth,
      sourceId: ray.sourceId,
      hitKind: hit.hitKind,
      hitId: hit.hitId,
    });

    if (hit.hitKind === 'prism' && hit.hitEntity && ray.depth < maxBounces) {
      const prism = hit.hitEntity;
      const outDirs = getPrismOutputDirs(prism);
      for (let i = 0; i < outDirs.length; i += 1) {
        const outDir = outDirs[i];
        const stateKey = `prism:${prism.id}:${outDir}:${ray.wavelength}`;
        if (visitedStates.has(stateKey)) {
          continue;
        }
        visitedStates.add(stateKey);
        queue.push({
          x: prism.x,
          y: prism.y,
          dir: outDir,
          wavelength: ray.wavelength,
          depth: ray.depth + 1,
          sourceId: prism.id,
        });
      }
    }
  }

  return segments;
}
