/**
 * Versioned localStorage save/resume manager and user settings persistence.
 * Tier 1 module — Phase 4 adds safe settings persistence; full run save/resume scheduled for Phase 22.
 */

import { SAVE_STORAGE_KEY } from '../config.js';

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
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function sanitizeSettings(raw) {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') {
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
    return {
      ...createDefaultSaveData(),
      ...this.memoryFallback,
      levels:
        this.memoryFallback.levels && typeof this.memoryFallback.levels === 'object'
          ? { ...this.memoryFallback.levels }
          : {},
      settings: sanitizeSettings(this.memoryFallback.settings),
    };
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
    const defaults = createDefaultSaveData();
    if (this.preferMemoryFallback) {
      return this._cloneMemoryFallback();
    }

    const store = this._getStorage();
    if (!store) {
      this.storageAvailable = false;
      return this._cloneMemoryFallback();
    }

    let raw = null;
    try {
      raw = store.getItem(this.storageKey);
      this.storageAvailable = true;
    } catch {
      this.storageAvailable = false;
      return this.hasMemoryState ? this._cloneMemoryFallback() : defaults;
    }

    try {
      if (!raw) {
        return this.hasMemoryState ? this._cloneMemoryFallback() : defaults;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
        return this.hasMemoryState ? this._cloneMemoryFallback() : defaults;
      }
      const loaded = {
        ...defaults,
        highestUnlockedLevel:
          typeof parsed.highestUnlockedLevel === 'number' ? parsed.highestUnlockedLevel : 1,
        levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
        resumeRun: parsed.resumeRun ?? null,
        settings: sanitizeSettings(parsed.settings),
      };
      this.memoryFallback = loaded;
      this.hasMemoryState = true;
      return this._cloneMemoryFallback();
    } catch {
      return this.hasMemoryState ? this._cloneMemoryFallback() : defaults;
    }
  }

  save(data) {
    const normalized = {
      ...createDefaultSaveData(),
      ...data,
      version: 1,
      settings: sanitizeSettings(data?.settings),
    };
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
