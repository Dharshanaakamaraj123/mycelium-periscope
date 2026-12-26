/**
 * Level 1: The Fungal Entrance.
 * Tier 2 data module — Phase 12 playable onboarding chamber introducing
 * prism rotation, beam splitting, hidden hyphae bridges, and exit portal unsealing.
 */

import { WAVELENGTHS } from '../config.js';

export const level1 = {
  id: 1,
  name: 'The Fungal Entrance',
  status: 'playable',
  timeLimitSec: 180,
  introHint: 'Rotate prism stalks (Q/E or Click) to awaken hidden hyphae bridges and unseal the Exit Portal.',
  palette: {
    floorTint: '#111924',
    wallTint: '#1c293a',
    accentGlow: '#3be8d0',
    ambientDarkness: 0.68,
  },
  // 30x18 chamber grid:
  // South-West Threshold (rows 9-16, cols 1-17) -> North Terrace (rows 1-6, cols 1-17) -> East Sanctuary (cols 20-28)
  layout: [
    '##############################',
    '#.................~~.........#',
    '#..O..........#...~~..O....O.#',
    '#.................~~.........#',
    '#.......O.........~~.........#',
    '#.....K...........~~.........#',
    '#.................~~.........#',
    '#~~~~~~~~~~~~~~~~~##.........#',
    '#~~~~~~~~~~~~~~~~~##..O......#',
    '#.................##.........#',
    '#..O........O.....##.........#',
    '#.................##.........#',
    '#.................##.O.......#',
    '#.................##.........#',
    '#.................##.........#',
    '#......O..........##.........#',
    '#.................##.........#',
    '##############################',
  ],
  spawn: { col: 2, row: 12, facing: 0 },
  checkpoints: [
    { id: 'cp1', col: 6, row: 5 },
  ],
  emitters: [
    { id: 'em1', col: 3, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
    { id: 'em2', col: 15, row: 2, dir: 2, wavelength: WAVELENGTHS.CYAN },
  ],
  prisms: [
    // Rotate p1 CCW (-90 deg) from East (0) to North (6) to energize r1 across the chasm.
    { id: 'p1', col: 10, row: 14, kind: 'stalk', dir: 0 },
    // Rotate p2 (90 deg) from East (0) to split West->r2 (bridge b2) and East->p3.
    { id: 'p2', col: 15, row: 5, kind: 'splitter', dir: 0, splitOffset: 2 },
    // Rotate p3 CW (+90 deg) from East (0) to South (2) to energize portal seal r3.
    { id: 'p3', col: 24, row: 5, kind: 'stalk', dir: 0 },
  ],
  receptors: [
    { id: 'r1', col: 10, row: 4, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1', 'c1'] },
    { id: 'r2', col: 12, row: 5, wavelength: WAVELENGTHS.CYAN, latched: false, links: ['b2'] },
    { id: 'r3', col: 24, row: 13, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['portal'] },
  ],
  bridges: [
    {
      id: 'b1',
      kind: 'bridge',
      tiles: [
        { col: 6, row: 7 },
        { col: 6, row: 8 },
      ],
      requiredReceptors: ['r1'],
      gateMode: 'all',
    },
    {
      id: 'c1',
      kind: 'corridor',
      tiles: [
        { col: 6, row: 5 },
        { col: 6, row: 6 },
      ],
      requiredReceptors: ['r1'],
      gateMode: 'all',
    },
    {
      id: 'b2',
      kind: 'bridge',
      tiles: [
        { col: 18, row: 5 },
        { col: 19, row: 5 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
  ],
  sentries: [
    {
      id: 's1',
      waypoints: [
        { col: 22, row: 10 },
        { col: 27, row: 10 },
      ],
      loopMode: 'pingpong',
      speed: 48,
      fovDeg: 60,
      viewRange: 170,
      detectTime: 1.4,
      waitSec: 0.9,
    },
  ],
  empPylons: [],
  sporeTraps: [],
  exitPortal: {
    col: 26,
    row: 13,
    requiredReceptors: ['r1', 'r3'],
  },
};
