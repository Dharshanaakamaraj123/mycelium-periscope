/**
 * Versioned localStorage save/resume manager and user settings persistence.
 * Tier 1 module — full implementation scheduled for Phase 22.
 */

import { SAVE_STORAGE_KEY } from '../config.js';

export function createDefaultSaveData() {
  return {
    version: 1,
    highestUnlockedLevel: 1,
    levels: {},
    resumeRun: null,
    settings: {
      muted: false,
      masterVolume: 0.75,
      highContrast: false,
      colorblindSymbols: true,
      reducedMotion: false,
    },
  };
}

export class SaveManager {
  constructor(storageKey = SAVE_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  load() {
    return createDefaultSaveData();
  }

  save(_data) {
    return false;
  }
}
