/**
 * Chamber Exit Portal state: linked seal requirements and bloom transition trigger.
 * Tier 2 module — full implementation scheduled for Phase 11 & 22.
 */

export function createExitPortal({ col = 27, row = 9, requiredReceptors = [] } = {}) {
  return {
    col,
    row,
    requiredReceptors,
    open: false,
    bloomProgress: 0,
  };
}
