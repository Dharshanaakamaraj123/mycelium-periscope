/**
 * Level descriptor validation, checkpoint persistence, and campaign progression.
 * Tier 3 module.
 */

import { GRID_COLS, GRID_ROWS, LEVEL_COUNT } from '../config.js';
import { LEVELS, getLevelById } from '../levels/index.js';

const MAX_RUN_TIME_SEC = 31_536_000;

export function getTotalLevels() {
  return LEVELS.length;
}

export function validateLevelDescriptor(level) {
  if (!level || !Number.isInteger(level.id) || !getLevelById(level.id)) {
    throw new Error('Cannot validate an unknown level descriptor.');
  }
  if (!Array.isArray(level.layout) || level.layout.length !== GRID_ROWS) {
    throw new Error(`Level ${level.id} (${level.name}) must have ${GRID_ROWS} layout rows.`);
  }
  for (let row = 0; row < GRID_ROWS; row += 1) {
    if (typeof level.layout[row] !== 'string' || level.layout[row].length !== GRID_COLS) {
      throw new Error(
        `Level ${level.id} (${level.name}) row ${row} must contain ${GRID_COLS} tiles.`
      );
    }
  }

  const isWalkable = (position) => {
    const col = position?.col;
    const row = position?.row;
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 ||
      col >= GRID_COLS || row >= GRID_ROWS) {
      return false;
    }
    return !['#', 'O', '~'].includes(level.layout[row][col]);
  };
  if (!isWalkable(level.spawn)) {
    throw new Error(`Level ${level.id} (${level.name}) has a blocked or out-of-bounds spawn.`);
  }
  if (
    level.timeLimitSec !== undefined &&
    (typeof level.timeLimitSec !== 'number' || !Number.isFinite(level.timeLimitSec) || level.timeLimitSec <= 0)
  ) {
    throw new Error(`Level ${level.id} (${level.name}) has an invalid timeLimitSec.`);
  }
  const checkpointIds = new Set();
  for (const checkpoint of level.checkpoints ?? []) {
    if (
      typeof checkpoint?.id !== 'string' ||
      checkpointIds.has(checkpoint.id) ||
      !isWalkable(checkpoint)
    ) {
      throw new Error(
        `Level ${level.id} (${level.name}) has a missing, duplicate, or blocked checkpoint.`
      );
    }
    checkpointIds.add(checkpoint.id);
  }

  const receptorIds = new Set();
  for (const receptor of level.receptors ?? []) {
    if (!receptor?.id || receptorIds.has(receptor.id)) {
      throw new Error(`Level ${level.id} (${level.name}) has a missing or duplicate receptor ID.`);
    }
    receptorIds.add(receptor.id);
  }
  const bridgeIds = new Set((level.bridges ?? []).map((bridge) => bridge.id));
  const pylonIds = new Set((level.empPylons ?? []).map((pylon) => pylon.id));
  for (const receptor of level.receptors ?? []) {
    for (const link of receptor.links ?? []) {
      if (link !== 'portal' && !bridgeIds.has(link) && !pylonIds.has(link)) {
        throw new Error(
          `Level ${level.id} (${level.name}) receptor ${receptor.id} links to unknown target ${link}.`
        );
      }
    }
  }
  for (const bridge of level.bridges ?? []) {
    for (const id of bridge.requiredReceptors ?? []) {
      if (!receptorIds.has(id)) {
        throw new Error(
          `Level ${level.id} (${level.name}) bridge ${bridge.id} requires unknown receptor ${id}.`
        );
      }
    }
  }
  for (const id of level.exitPortal?.requiredReceptors ?? []) {
    if (!receptorIds.has(id)) {
      throw new Error(`Level ${level.id} (${level.name}) portal requires unknown receptor ${id}.`);
    }
  }

  return level;
}

export function loadLevelDescriptor(levelId) {
  const level = getLevelById(levelId);
  return level ? validateLevelDescriptor(level) : null;
}

export function sanitizeResumeRun(raw, highestUnlockedLevel = LEVEL_COUNT) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.levelId)) {
    return null;
  }
  const level = loadLevelDescriptor(raw.levelId);
  if (!level || raw.levelId > highestUnlockedLevel) {
    return null;
  }

  const checkpoint = Array.isArray(level.checkpoints)
    ? level.checkpoints.find((candidate) => candidate.id === raw.checkpointId)
    : null;
  const checkpointId = checkpoint?.id ?? null;
  const validLatchedIds = new Set(
    (level.receptors ?? []).filter((receptor) => receptor.latched).map((receptor) => receptor.id)
  );
  const latchedReceptorIds = checkpointId && Array.isArray(raw.latchedReceptorIds)
    ? [...new Set(raw.latchedReceptorIds.filter((id) => validLatchedIds.has(id)))]
    : [];
  const elapsedSec =
    typeof raw.elapsedSec === 'number' && Number.isFinite(raw.elapsedSec)
      ? Math.max(0, Math.min(MAX_RUN_TIME_SEC, raw.elapsedSec))
      : 0;

  return { levelId: level.id, checkpointId, latchedReceptorIds, elapsedSec };
}

export function createResumeRun(levelId, checkpoint = null, elapsedSec = 0) {
  const run = sanitizeResumeRun(
    {
      levelId,
      checkpointId: checkpoint?.id ?? null,
      latchedReceptorIds: checkpoint?.latchedReceptors ?? [],
      elapsedSec,
    },
    LEVEL_COUNT
  );
  if (!run) {
    throw new Error(`Cannot create a resume record for invalid level ${String(levelId)}.`);
  }
  if (checkpoint && !run.checkpointId) {
    throw new Error(`Cannot create a resume record for unknown checkpoint ${checkpoint.id}.`);
  }
  return run;
}

export function saveResumeProgress(saveManager, levelId, checkpoint = null, elapsedSec = 0) {
  if (!saveManager || typeof saveManager.load !== 'function' || typeof saveManager.save !== 'function') {
    throw new TypeError('A SaveManager is required to persist run progress.');
  }
  const data = saveManager.load();
  const effectiveCap = Math.max(LEVEL_COUNT, data.highestUnlockedLevel || LEVEL_COUNT);
  const run = sanitizeResumeRun(
    createResumeRun(levelId, checkpoint, elapsedSec),
    effectiveCap
  );
  if (!run) {
    throw new Error(`Cannot save progress for invalid level ${String(levelId)}.`);
  }
  data.resumeRun = run;
  return saveManager.save(data);
}

export function recordLevelCompletion(saveManager, levelId, elapsedSec = 0) {
  if (!saveManager || typeof saveManager.load !== 'function' || typeof saveManager.save !== 'function') {
    throw new TypeError('A SaveManager is required to record level completion.');
  }
  const level = loadLevelDescriptor(levelId);
  if (!level) {
    throw new Error(`Cannot complete unknown level ${String(levelId)}.`);
  }

  const data = saveManager.load();
  if (level.id < 1 || level.id > LEVEL_COUNT) {
    throw new Error(`Cannot complete invalid level ${level.id}.`);
  }
  const key = String(level.id);
  const previous = data.levels[key] ?? {};
  const clearTime =
    typeof elapsedSec === 'number' && Number.isFinite(elapsedSec)
      ? Math.max(0, Math.min(MAX_RUN_TIME_SEC, elapsedSec))
      : 0;
  const bestTimeSec =
    typeof previous.bestTimeSec === 'number'
      ? Math.min(previous.bestTimeSec, clearTime)
      : clearTime;

  data.levels[key] = {
    ...previous,
    completed: true,
    bestTimeSec,
  };
  data.highestUnlockedLevel = Math.min(LEVEL_COUNT, Math.max(data.highestUnlockedLevel, level.id + 1));
  if (data.resumeRun?.levelId === level.id) {
    data.resumeRun = null;
  }
  saveManager.save(data);
  return saveManager.load();
}
