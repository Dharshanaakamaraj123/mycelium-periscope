/**
 * Level 2: The Hyphae Network.
 * Tier 2 data module — Phase 17 playable chamber featuring multi-stage beam splitting,
 * crisscrossing hidden hyphae bridges, an illuminated Safe Corridor, overlapping Sentries,
 * dormant spore traps, and mid-run checkpoint recovery.
 */

import { WAVELENGTHS } from '../config.js';

export const level2 = {
  id: 2,
  name: 'The Hyphae Network',
  status: 'playable',
  timeLimitSec: 240,
  introHint:
    'Split light across the indigo chasms to awaken hidden bridges, slip past sentries, and unlock the Sanctuary.',
  palette: {
    floorTint: '#0e1424',
    wallTint: '#1a233b',
    accentGlow: '#44d6ff',
    ambientDarkness: 0.72,
  },
  // 30x18 chamber grid:
  // Zone A: West Root Anchor (cols 1-9, rows 10-16)
  // Zone B: North Canopy Hub (cols 1-19, rows 1-7) via Bridge b1 (col 4, rows 8-9)
  // Zone C: Central Sentry Hub (cols 12-19, rows 10-16) via Bridge b2 (cols 10-11, row 12)
  // Zone D: East Sanctuary (cols 22-28, rows 1-16) via Bridge b3 (cols 20-21, row 13) & Safe Corridor c1
  layout: [
    '##############################',
    '#.......O...........##.......#',
    '#...................##..O....#',
    '#...................##.......#',
    '#.......O....O......##.......#',
    '#...................##O....O.#',
    '#....K..............##.......#',
    '#...................##.....O.#',
    '#~~~~~~~~~~~~~~~~~~~##.......#',
    '#~~~~~~~~~~~~~~~~~~~##.......#',
    '#.........~~........~~.......#',
    '#..O......~~........~~..O....#',
    '#.........~~........~~.......#',
    '#.........~~........~~.......#',
    '#......O..~~..O.....~~.....O.#',
    '#.........~~........~~.......#',
    '#.........~~........~~.......#',
    '##############################',
  ],
  spawn: { col: 2, row: 14, facing: 0 },
  checkpoints: [
    { id: 'cp1', col: 5, row: 6 },
  ],
  emitters: [
    { id: 'em1', col: 2, row: 12, dir: 0, wavelength: WAVELENGTHS.CYAN },
    { id: 'em2', col: 16, row: 1, dir: 2, wavelength: WAVELENGTHS.AMBER },
  ],
  prisms: [
    // Rotate p1 90 deg (dir 2 -> dir 0) to split Cyan North->r1 (b1) and South->p2.
    { id: 'p1', col: 6, row: 12, kind: 'splitter', dir: 2, splitOffset: 2 },
    // Rotate p2 CCW (-90 deg, dir 2 -> dir 0) to project East across chasm to r2 (b2).
    { id: 'p2', col: 6, row: 15, kind: 'stalk', dir: 2 },
    // Rotate p3 CCW (-90 deg, dir 4 -> dir 2) to send Amber South across chasm to p4.
    { id: 'p3', col: 16, row: 6, kind: 'stalk', dir: 4 },
    // Rotate p4 90 deg (dir 0 -> dir 2) to split Amber West->r3 (b3+c1) and East->p5.
    { id: 'p4', col: 16, row: 13, kind: 'splitter', dir: 0, splitOffset: 2 },
    // Rotate p5 180 deg (dir 2 -> dir 6) to project Amber North through st2 into r4 (portal seal).
    { id: 'p5', col: 25, row: 13, kind: 'stalk', dir: 2 },
  ],
  receptors: [
    { id: 'r1', col: 6, row: 4, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1'] },
    { id: 'r2', col: 13, row: 15, wavelength: WAVELENGTHS.CYAN, latched: false, links: ['b2'] },
    { id: 'r3', col: 13, row: 13, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['b3', 'c1'] },
    { id: 'r4', col: 25, row: 4, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['portal'] },
  ],
  bridges: [
    {
      id: 'b1',
      kind: 'bridge',
      tiles: [
        { col: 4, row: 8 },
        { col: 4, row: 9 },
      ],
      requiredReceptors: ['r1'],
      gateMode: 'all',
    },
    {
      id: 'b2',
      kind: 'bridge',
      tiles: [
        { col: 10, row: 12 },
        { col: 11, row: 12 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
    {
      id: 'b3',
      kind: 'bridge',
      tiles: [
        { col: 20, row: 13 },
        { col: 21, row: 13 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
    {
      id: 'c1',
      kind: 'corridor',
      tiles: [
        { col: 22, row: 13 },
        { col: 23, row: 13 },
        { col: 24, row: 13 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
  ],
  sentries: [
    {
      id: 's1',
      waypoints: [
        { col: 7, row: 3 },
        { col: 15, row: 3 },
      ],
      loopMode: 'pingpong',
      speed: 56,
      fovDeg: 62,
      viewRange: 175,
      detectTime: 1.3,
      waitSec: 0.7,
    },
    {
      id: 's2',
      waypoints: [
        { col: 14, row: 11 },
        { col: 18, row: 11 },
        { col: 18, row: 15 },
      ],
      loopMode: 'pingpong',
      speed: 56,
      fovDeg: 62,
      viewRange: 170,
      detectTime: 1.35,
      waitSec: 0.7,
    },
    {
      id: 's3',
      waypoints: [
        { col: 23, row: 6 },
        { col: 27, row: 6 },
      ],
      loopMode: 'pingpong',
      speed: 52,
      fovDeg: 64,
      viewRange: 165,
      detectTime: 1.3,
      waitSec: 0.8,
    },
  ],
  empPylons: [],
  sporeTraps: [
    {
      id: 'st1',
      col: 14,
      row: 5,
      triggerRadius: 46,
      innerRadius: 18,
      effectRadius: 56,
      warningSec: 0.95,
      activeSec: 2.8,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
    {
      id: 'st2',
      col: 25,
      row: 9,
      triggerRadius: 50,
      innerRadius: 20,
      effectRadius: 60,
      warningSec: 0.95,
      activeSec: 2.8,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: true,
    },
  ],
  exitPortal: {
    col: 27,
    row: 2,
    requiredReceptors: ['r1', 'r3', 'r4'],
  },
};
