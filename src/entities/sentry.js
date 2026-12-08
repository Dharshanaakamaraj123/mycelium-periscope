/**
 * Spore-Watcher Sentry entity state: patrol waypoints, vision cone geometry, and AI status.
 * Tier 2 module — full implementation scheduled for Phase 13.
 */

export function createSentry({
  id,
  waypoints = [],
  speed = 64,
  fovDeg = 65,
  viewRange = 190,
  detectTime = 1.4,
  waitSec = 0.6,
} = {}) {
  return {
    id,
    waypoints,
    speed,
    fovDeg,
    viewRange,
    detectTime,
    waitSec,
    x: 0,
    y: 0,
    angle: 0,
    state: 'PATROL',
    detection: 0,
    visionPoly: [],
  };
}
