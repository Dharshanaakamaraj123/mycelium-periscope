/**
 * Pure 2D vector, angle-snapping, and geometric intersection helpers.
 * Tier 0 module — full implementation scheduled for Phase 5+.
 */

export const DIRECTION_VECTORS = Object.freeze([
  { x: 1, y: 0 },
  { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: 0, y: 1 },
  { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: -1, y: 0 },
  { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  { x: 0, y: -1 },
  { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
]);

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeDirIndex(index) {
  return ((index % 8) + 8) % 8;
}
