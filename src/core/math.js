/**
 * Pure 2D vector, angle-snapping, and geometric intersection helpers.
 * Tier 0 module — pure math utilities with zero internal dependencies.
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

export function approach(current, target, maxDelta) {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) {
    return target;
  }
  return current + Math.sign(diff) * maxDelta;
}

export function shortestAngleDiff(fromAngle, toAngle) {
  let diff = (toAngle - fromAngle + Math.PI) % (Math.PI * 2);
  if (diff < 0) {
    diff += Math.PI * 2;
  }
  return diff - Math.PI;
}

export function vectorToDirIndex(dx, dy) {
  const angle = Math.atan2(dy, dx);
  const octant = Math.round(angle / (Math.PI / 4));
  return normalizeDirIndex(octant);
}
