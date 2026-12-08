/**
 * Dormant Spore Trap pods: vibration triggers, telegraph swell, toxic cloud, and purification.
 * Tier 2 module — full implementation scheduled for Phase 16.
 */

export function createSporeTrap({
  id,
  col,
  row,
  outerRadius = 56,
  innerRadius = 22,
  purifiable = true,
  telegraphSec = 0.9,
  cloudSec = 3.0,
} = {}) {
  return {
    id,
    col,
    row,
    outerRadius,
    innerRadius,
    purifiable,
    telegraphSec,
    cloudSec,
    state: 'DORMANT',
    timer: 0,
  };
}
