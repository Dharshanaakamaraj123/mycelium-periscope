/**
 * Ordered registry of the exact 6 playable levels in Mycelium Periscope.
 * Tier 3 module.
 */

import { LEVEL_COUNT } from '../config.js';
import { level1 } from './level1.js';
import { level2 } from './level2.js';
import { level3 } from './level3.js';
import { level4 } from './level4.js';
import { level5 } from './level5.js';
import { level6 } from './level6.js';

export const LEVELS = Object.freeze([
  level1,
  level2,
  level3,
  level4,
  level5,
  level6,
]);

if (LEVELS.length !== LEVEL_COUNT) {
  throw new Error(`Expected exactly ${LEVEL_COUNT} levels, found ${LEVELS.length}.`);
}

export function getLevelById(id) {
  return LEVELS.find((lvl) => lvl.id === id) ?? null;
}
