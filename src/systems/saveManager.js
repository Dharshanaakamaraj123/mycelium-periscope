/**
 * Versioned localStorage save/resume manager and user settings persistence.
 * Tier 1 module.
 */

import { LEVEL_COUNT, SAVE_STORAGE_KEY } from '../config.js';

const MAX_RUN_TIME_SEC = 31_536_000;

export function createDefaultSettings() {
  return {
    muted: false,
    masterVolume: 0.8,
    sfxVolume: 0.85,
    screenShake: true,
    highContrast: false,
    colorblindSymbols: true,
    reducedMotion: false,
  };
}

export function createDefaultSaveData() {
  return {
    version: 1,
    highestUnlockedLevel: 1,
    levels: {},
    resumeRun: null,
    settings: createDefaultSettings(),
  };
}

function clampUnit(value, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function sanitizeSettings(raw) {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  return {
    muted: typeof raw.muted === 'boolean' ? raw.muted : defaults.muted,
    masterVolume: clampUnit(raw.masterVolume, defaults.masterVolume),
    sfxVolume: clampUnit(raw.sfxVolume, defaults.sfxVolume),
    screenShake: typeof raw.screenShake === 'boolean' ? raw.screenShake : defaults.screenShake,
    highContrast: typeof raw.highContrast === 'boolean' ? raw.highContrast : defaults.highContrast,
    colorblindSymbols:
      typeof raw.colorblindSymbols === 'boolean' ? raw.colorblindSymbols : defaults.colorblindSymbols,
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : defaults.reducedMotion,
  };
}

function sanitizeLevels(raw) {
  const levels = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return levels;
  }
  for (let id = 1; id <= LEVEL_COUNT; id += 1) {
    const entry = raw[String(id)];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }
    const sanitized = {
      completed: entry.completed === true,
      zeroAlertBadge: entry.zeroAlertBadge === true,
    };
    if (
      typeof entry.bestTimeSec === 'number' &&
      Number.isFinite(entry.bestTimeSec) &&
      entry.bestTimeSec >= 0 &&
      entry.bestTimeSec <= MAX_RUN_TIME_SEC
    ) {
      sanitized.bestTimeSec = entry.bestTimeSec;
    }
    if (sanitized.completed || sanitized.zeroAlertBadge || sanitized.bestTimeSec !== undefined) {
      levels[String(id)] = sanitized;
    }
  }
  return levels;
}

function sanitizeResumeRun(raw, highestUnlockedLevel) {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !Number.isInteger(raw.levelId) ||
    raw.levelId < 1 ||
    raw.levelId > highestUnlockedLevel ||
    raw.levelId > LEVEL_COUNT
  ) {
    return null;
  }
  const checkpointId =
    typeof raw.checkpointId === 'string' && raw.checkpointId.length <= 64
      ? raw.checkpointId
      : null;
  const latchedReceptorIds = Array.isArray(raw.latchedReceptorIds)
    ? [...new Set(
        raw.latchedReceptorIds.filter(
          (id) => typeof id === 'string' && id.length > 0 && id.length <= 64
        )
      )].slice(0, 64)
    : [];
  const elapsedSec =
    typeof raw.elapsedSec === 'number' && Number.isFinite(raw.elapsedSec)
      ? Math.max(0, Math.min(MAX_RUN_TIME_SEC, raw.elapsedSec))
      : 0;
  return { levelId: raw.levelId, checkpointId, latchedReceptorIds, elapsedSec };
}

export function sanitizeSaveData(raw) {
  const defaults = createDefaultSaveData();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1) {
    return defaults;
  }

  const levels = sanitizeLevels(raw.levels);
  let highestUnlockedLevel = 1;
  while (highestUnlockedLevel < LEVEL_COUNT && levels[String(highestUnlockedLevel)]?.completed) {
    highestUnlockedLevel += 1;
  }
  const resumeRun = sanitizeResumeRun(raw.resumeRun, highestUnlockedLevel);
  return {
    version: 1,
    highestUnlockedLevel,
    levels,
    resumeRun,
    settings: sanitizeSettings(raw.settings),
  };
}

export class SaveManager {
  constructor(storageKey = SAVE_STORAGE_KEY, storage = null) {
    this.storageKey = storageKey;
    this.storage = storage;
    this.storageAvailable = false;
    this.preferMemoryFallback = false;
    this.hasMemoryState = false;
    this.memoryFallback = createDefaultSaveData();
  }

  _cloneMemoryFallback() {
    return sanitizeSaveData(this.memoryFallback);
  }

  _getStorage() {
    if (this.storage) {
      return this.storage;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  }

  load() {
    if (this.preferMemoryFallback) {
      return this._cloneMemoryFallback();
    }

    const store = this._getStorage();
    if (!store) {
      this.storageAvailable = false;
      this.preferMemoryFallback = true;
      return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
    }

    let raw = null;
    try {
      raw = store.getItem(this.storageKey);
      this.storageAvailable = true;
    } catch {
      this.storageAvailable = false;
      this.preferMemoryFallback = true;
      return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
    }

    if (raw === null || raw === '') {
      return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
    }

    try {
      const loaded = sanitizeSaveData(JSON.parse(raw));
      this.memoryFallback = loaded;
      this.hasMemoryState = true;
      return this._cloneMemoryFallback();
    } catch {
      return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
    }
  }

  save(data) {
    const normalized = sanitizeSaveData({
      ...createDefaultSaveData(),
      ...data,
      version: 1,
    });
    this.memoryFallback = normalized;
    this.hasMemoryState = true;

    const store = this._getStorage();
    if (!store) {
      this.storageAvailable = false;
      this.preferMemoryFallback = true;
      return false;
    }

    try {
      store.setItem(this.storageKey, JSON.stringify(normalized));
      this.storageAvailable = true;
      this.preferMemoryFallback = false;
      return true;
    } catch {
      this.storageAvailable = false;
      this.preferMemoryFallback = true;
      return false;
    }
  }

  loadSettings() {
    return this.load().settings;
  }

  saveSettings(partialSettings) {
    const current = this.load();
    const merged = sanitizeSettings({
      ...current.settings,
      ...partialSettings,
    });
    const persisted = this.save({
      ...current,
      settings: merged,
    });
    return { settings: merged, persisted };
  }
}
