/**
 * Level 4: The EMP Chambers.
 * Tier 2 data module — Phase 19 playable chamber centering on staggered EMP Pylon cycles,
 * shielded insulated floor (=) cover, EMP-timed prism lockouts, receptor-triggered EMP
 * Sentry/Spore suppression, and multi-stage Cyan/Amber optical routing.
 */

import { WAVELENGTHS } from '../config.js';
import { EMP_PYLON_MODES } from '../entities/empPylon.js';

export const level4 = {
  id: 4,
  name: 'The EMP Chambers',
  status: 'playable',
  timeLimitSec: 360,
  introHint:
    'Time prism alignments between EMP shockwaves, use insulated (=) alcoves as cover, and trigger [X] EMP to stun Sentries.',
  palette: {
    floorTint: '#0e1522',
    wallTint: '#1b273c',
    accentGlow: '#52b8ff',
    ambientDarkness: 0.78,
  },
  // 30x18 abandoned EMP facility grid:
  // South-West Arrival (cols 1-8, rows 10-16) -> North-West Conduit Lab (cols 1-7, rows 1-5)
  // -> Central EMP Conduit & Junction (cols 10-20, rows 1-16) -> East Relay Vault & Sanctum (cols 22-28, rows 1-16)
  layout: [
    '##############################',
    '#.......#............#.......#',
    '#.=.....#....O.......#..O....#',
    '#.......#............#.......#',
    '#...O...#....O.......###..####',
    '#....................#.......#',
    '####..####...........#....O..#',
    '#........###....######.......#',
    '#~~~##~~~#......##~~~#~~~~~~~#',
    '#~~~##~~~#......##~~~#~~~~~~~#',
    '#........#..O...##~~~#.......#',
    '#.....O..#......##~~~#...=...#',
    '#........#......##...#.......#',
    '#....#########..##..##.......#',
    '#..=.....#......~~.......O...#',
    '#.....O..#..K...~~...........#',
    '#........#.......~...........#',
    '##############################',
  ],
  spawn: { col: 2, row: 11, facing: 0 },
  checkpoints: [
    { id: 'cp1', col: 12, row: 15 },
  ],
  emitters: [
    { id: 'em1', col: 1, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
    { id: 'em2', col: 2, row: 2, dir: 2, wavelength: WAVELENGTHS.AMBER },
  ],
  prisms: [
    // p1 sits on SHIELDED_FLOOR (=) at (3,14): rotate 90 deg (dir 2 -> dir 0) to split Cyan North->r1 and South->p2.
    { id: 'p1', col: 3, row: 14, kind: 'splitter', dir: 2, splitOffset: 2 },
    // p2 at (3,16): rotate CCW (-90 deg, dir 2 -> dir 0) to project Cyan East to r2 (completes b1 seal).
    { id: 'p2', col: 3, row: 16, kind: 'stalk', dir: 2 },
    // p3 at (2,5): rotate CCW (-90 deg, dir 2 -> dir 0) to beam Amber East into Central EMP Conduit to p4.
    { id: 'p3', col: 2, row: 5, kind: 'stalk', dir: 2 },
    // p4 at (15,5) inside emp1 pulse zone: rotate 90 deg (dir 2 -> dir 0) between EMP locks -> r3 (b2+c1+emp3) & p5.
    { id: 'p4', col: 15, row: 5, kind: 'splitter', dir: 2, splitOffset: 2 },
    // p5 at (15,15): rotate CCW (-90 deg, dir 2 -> dir 0) across chasm to East Vault p6.
    { id: 'p5', col: 15, row: 15, kind: 'stalk', dir: 2 },
    // p6 at (23,15) inside emp2 pulse zone: rotate 90 deg (dir 2 -> dir 0) between EMP locks -> r4 (b3) & p7.
    { id: 'p6', col: 23, row: 15, kind: 'splitter', dir: 2, splitOffset: 2 },
    // p7 at (27,15) inside emp2 pulse zone: rotate 180 deg (dir 2 -> dir 6) North across chasm to portal receptor r5.
    { id: 'p7', col: 27, row: 15, kind: 'stalk', dir: 2 },
  ],
  receptors: [
    { id: 'r1', col: 3, row: 7, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1'] },
    { id: 'r2', col: 8, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1'] },
    { id: 'r3', col: 15, row: 2, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['b2', 'c1', 'emp3'] },
    { id: 'r4', col: 23, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['b3'] },
    { id: 'r5', col: 27, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['portal'] },
  ],
  bridges: [
    {
      id: 'b1',
      kind: 'bridge',
      tiles: [
        { col: 7, row: 8 },
        { col: 7, row: 9 },
      ],
      requiredReceptors: ['r1', 'r2'],
      gateMode: 'all',
    },
    {
      id: 'b2',
      kind: 'bridge',
      tiles: [
        { col: 16, row: 15 },
        { col: 17, row: 15 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
    {
      id: 'c1',
      kind: 'corridor',
      tiles: [
        { col: 18, row: 15 },
        { col: 19, row: 15 },
        { col: 20, row: 15 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
    {
      id: 'b3',
      kind: 'bridge',
      tiles: [
        { col: 26, row: 8 },
        { col: 26, row: 9 },
      ],
      requiredReceptors: ['r4'],
      gateMode: 'all',
    },
  ],
  sentries: [
    {
      id: 's1',
      waypoints: [
        { col: 10, row: 3 },
        { col: 19, row: 3 },
      ],
      loopMode: 'pingpong',
      speed: 60,
      fovDeg: 64,
      viewRange: 175,
      detectTime: 1.25,
      waitSec: 0.7,
    },
    {
      id: 's2',
      waypoints: [
        { col: 10, row: 12 },
        { col: 15, row: 12 },
      ],
      loopMode: 'pingpong',
      speed: 58,
      fovDeg: 64,
      viewRange: 170,
      detectTime: 1.25,
      waitSec: 0.7,
    },
    {
      id: 's3',
      waypoints: [
        { col: 23, row: 7 },
        { col: 27, row: 7 },
      ],
      loopMode: 'pingpong',
      speed: 58,
      fovDeg: 66,
      viewRange: 170,
      detectTime: 1.2,
      waitSec: 0.75,
    },
  ],
  empPylons: [
    {
      id: 'emp1',
      col: 12,
      row: 4,
      mode: EMP_PYLON_MODES.CYCLE,
      cycleSec: 8.0,
      phaseOffsetSec: 2.0,
      warningSec: 1.5,
      radius: 170,
      lockSec: 3.6,
      sentryDisableSec: 3.2,
      respectsShielding: true,
    },
    {
      id: 'emp2',
      col: 24,
      row: 11,
      mode: EMP_PYLON_MODES.CYCLE,
      cycleSec: 8.5,
      phaseOffsetSec: 5.5,
      warningSec: 1.5,
      radius: 185,
      lockSec: 3.8,
      sentryDisableSec: 3.2,
      respectsShielding: true,
    },
    {
      id: 'emp3',
      col: 14,
      row: 10,
      mode: EMP_PYLON_MODES.RECEPTOR,
      requiredReceptors: ['r3'],
      warningSec: 0.8,
      radius: 165,
      lockSec: 0,
      sentryDisableSec: 4.5,
      cooldownSec: 7.0,
      respectsShielding: true,
    },
  ],
  sporeTraps: [
    {
      id: 'st1',
      col: 13,
      row: 8,
      triggerRadius: 48,
      innerRadius: 18,
      effectRadius: 58,
      warningSec: 0.95,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
    {
      id: 'st2',
      col: 26,
      row: 12,
      triggerRadius: 50,
      innerRadius: 20,
      effectRadius: 60,
      warningSec: 0.95,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
  ],
  exitPortal: {
    col: 27,
    row: 2,
    requiredReceptors: ['r1', 'r3', 'r4', 'r5'],
  },
};

