/**
 * Hidden Hyphae Bridges and illuminated Safe Corridors linked to Receptor Nodes.
 * Tier 2 module — full implementation scheduled for Phase 11.
 */

export function createHyphaeBridge({
  id,
  kind = 'bridge',
  tiles = [],
  requiredReceptors = [],
  gateMode = 'all',
} = {}) {
  return {
    id,
    kind,
    tiles,
    requiredReceptors,
    gateMode,
    active: false,
    retractWarningTimer: 0,
  };
}
