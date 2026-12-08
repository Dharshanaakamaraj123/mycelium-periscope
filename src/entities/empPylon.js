/**
 * EMP Pylon entity state: periodic pulse cycle, warning telegraph, and lock radius.
 * Tier 2 module — full implementation scheduled for Phase 15.
 */

export function createEmpPylon({
  id,
  col,
  row,
  cycleSec = 8.0,
  phaseOffsetSec = 0,
  warningSec = 1.5,
  radius = 180,
  lockSec = 4.0,
  disruptsUnlatchedBeams = false,
} = {}) {
  return {
    id,
    col,
    row,
    cycleSec,
    phaseOffsetSec,
    warningSec,
    radius,
    lockSec,
    disruptsUnlatchedBeams,
    timer: phaseOffsetSec,
    shockwaveRadius: 0,
  };
}
