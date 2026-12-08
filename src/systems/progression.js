/**
 * Level hydration, schema validation, checkpoints, and 6-level progression transitions.
 * Tier 3 module — full implementation scheduled for Phase 22.
 */

import { LEVELS, getLevelById } from '../levels/index.js';

export function getTotalLevels() {
  return LEVELS.length;
}

export function loadLevelDescriptor(levelId) {
  return getLevelById(levelId);
}
