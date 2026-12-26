/**
 * Level 5: The Mycelium Depths.
 * Tier 2 data module — Phase 20 playable chamber combining dual-wavelength Cyan/Amber optics,
 * a 4-bounce cross-abyss beam chain, latched vs. unlatched bridges, illuminated Safe Corridor
 * purification, staggered EMP Pylon cycles, dormant spore trenches, and converging Sentry patrols.
 */

import { WAVELENGTHS } from '../config.js';
import { EMP_PYLON_MODES } from '../entities/empPylon.js';

export const level5 = {
  id: 5,
  name: 'The Mycelium Depths',
  status: 'playable',
  timeLimitSec: 420,
  introHint:
    'Illuminate the West Safe Corridor, time EMP cycles to chain Amber light 4 times across the abyss, and slip past converging Sentries.',
  palette: {
    floorTint: '#131022',
    wallTint: '#211b3a',
    accentGlow: '#a86eff',
    ambientDarkness: 0.8,
  },
  // 30x18 cathedral abyss grid:
  // South-West Arrival (cols 1-8, rows 10-16) -> North-West Spore Trench (cols 1-8, rows 1-7)
  // -> North Cathedral Nave (cols 10-20, rows 1-7) -> Central Monolith Hub (cols 10-17, rows 10-16)
  // -> East Cathedral Apse & Sanctum (cols 23-28, rows 1-16)
  layout: [
    '##############################',
    '#........~...........~~......#',
    '#........~..O....O...~~..O...#',
    '#........~...........~~......#',
    '#.....O..~...........~~......#',
    '#..O.....~...........~~....O.#',
    '####..####..##..##..###...####',
    '#........~........~..##......#',
    '#~~~##~~~#~~~~~~~~~~~##......#',
    '#~~~##~~~~~~~~~~~~~~~##....O.#',
    '#........~........~..##......#',
    '#..=.....~...O....~..##....=.#',
    '#........~........~..##......#',
    '#...O....~..K.....~..##...####',
    '#........~........~..~~......#',
    '#......O.~........~..~~...O..#',
    '#........~........~..~~......#',
    '##############################',
  ],
  spawn: { col: 2, row: 14, facing: 0 },
  checkpoints: [
    { id: 'cp1', col: 12, row: 13 },
    { id: 'cp2', col: 17, row: 13 },
  ],
  emitters: [
    { id: 'em1', col: 1, row: 11, dir: 0, wavelength: WAVELENGTHS.CYAN },
    { id: 'em2', col: 2, row: 1, dir: 2, wavelength: WAVELENGTHS.AMBER },
  ],
  prisms: [
    // p1 sits on SHIELDED_FLOOR (=) at (3,11): rotate 90 deg (dir 2 -> dir 0) -> North r1 (b1) & South p2.
    { id: 'p1', col: 3, row: 11, kind: 'splitter', dir: 2, splitOffset: 2 },
    // p2 at (3,16): rotate CCW (-90 deg, dir 2 -> dir 0) across chasm -> r2 (Safe Corridor c1 & Bridge b2).
    { id: 'p2', col: 3, row: 16, kind: 'stalk', dir: 2 },
    // p3 at (2,3) inside emp1 lock radius: rotate CCW (-90 deg, dir 2 -> dir 0) between pulses -> purify st1 & hit p4.
    { id: 'p3', col: 2, row: 3, kind: 'stalk', dir: 2 },
    // p4 at (15,3): rotate 90 deg (dir 2 -> dir 0) -> North r3 (b3 + emp3) & South p5.
    { id: 'p4', col: 15, row: 3, kind: 'splitter', dir: 2, splitOffset: 2 },
    // p5 at (15,14): rotate 90 deg (dir 0 -> dir 2) -> West unlatched r4 (b4 + b5) & East across abyss to p6.
    { id: 'p5', col: 15, row: 14, kind: 'splitter', dir: 0, splitOffset: 2 },
    // p6 at (25,14) inside emp2 lock radius: rotate 180 deg (dir 2 -> dir 6) North up Apse shaft -> p7.
    { id: 'p6', col: 25, row: 14, kind: 'stalk', dir: 2 },
    // p7 at (25,3): rotate CCW (-90 deg, dir 2 -> dir 0) East -> portal receptor r5.
    { id: 'p7', col: 25, row: 3, kind: 'stalk', dir: 2 },
  ],
  receptors: [
    { id: 'r1', col: 3, row: 7, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1'] },
    { id: 'r2', col: 12, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b2', 'c1'] },
    { id: 'r3', col: 15, row: 1, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['b3', 'emp3'] },
    { id: 'r4', col: 11, row: 14, wavelength: WAVELENGTHS.AMBER, latched: false, links: ['b4', 'b5'] },
    { id: 'r5', col: 28, row: 3, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['portal'] },
  ],
  bridges: [
    {
      id: 'b1',
      kind: 'bridge',
      tiles: [
        { col: 7, row: 8 },
        { col: 7, row: 9 },
      ],
      requiredReceptors: ['r1'],
      gateMode: 'all',
    },
    {
      id: 'b2',
      kind: 'bridge',
      tiles: [
        { col: 9, row: 3 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
    {
      id: 'c1',
      kind: 'corridor',
      tiles: [
        { col: 4, row: 3 },
        { col: 5, row: 3 },
        { col: 6, row: 3 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
    {
      id: 'b3',
      kind: 'bridge',
      tiles: [
        { col: 15, row: 8 },
        { col: 15, row: 9 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
    {
      id: 'b4',
      kind: 'bridge',
      tiles: [
        { col: 18, row: 14 },
      ],
      requiredReceptors: ['r4'],
      gateMode: 'all',
    },
    {
      id: 'b5',
      kind: 'bridge',
      tiles: [
        { col: 21, row: 14 },
        { col: 22, row: 14 },
      ],
      requiredReceptors: ['r4'],
      gateMode: 'all',
    },
  ],
  sentries: [
    {
      id: 's1',
      waypoints: [
        { col: 2, row: 2 },
        { col: 7, row: 2 },
      ],
      loopMode: 'pingpong',
      speed: 58,
      fovDeg: 62,
      viewRange: 170,
      detectTime: 1.25,
      waitSec: 0.7,
    },
    {
      id: 's2',
      waypoints: [
        { col: 12, row: 5 },
        { col: 19, row: 5 },
      ],
      loopMode: 'pingpong',
      speed: 62,
      fovDeg: 64,
      viewRange: 180,
      detectTime: 1.2,
      waitSec: 0.65,
    },
    {
      id: 's3',
      waypoints: [
        { col: 23, row: 10 },
        { col: 27, row: 10 },
      ],
      loopMode: 'pingpong',
      speed: 60,
      fovDeg: 66,
      viewRange: 180,
      detectTime: 1.2,
      waitSec: 0.7,
    },
    {
      id: 's4',
      waypoints: [
        { col: 24, row: 5 },
        { col: 24, row: 12 },
      ],
      loopMode: 'pingpong',
      speed: 56,
      fovDeg: 64,
      viewRange: 175,
      detectTime: 1.2,
      waitSec: 0.7,
    },
  ],
  empPylons: [
    {
      id: 'emp1',
      col: 5,
      row: 5,
      mode: EMP_PYLON_MODES.CYCLE,
      cycleSec: 7.5,
      phaseOffsetSec: 1.5,
      warningSec: 1.5,
      radius: 155,
      lockSec: 3.4,
      sentryDisableSec: 3.0,
      respectsShielding: true,
    },
    {
      id: 'emp2',
      col: 26,
      row: 11,
      mode: EMP_PYLON_MODES.CYCLE,
      cycleSec: 7.5,
      phaseOffsetSec: 4.5,
      warningSec: 1.5,
      radius: 175,
      lockSec: 3.5,
      sentryDisableSec: 3.2,
      respectsShielding: true,
    },
    {
      id: 'emp3',
      col: 14,
      row: 11,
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
      col: 5,
      row: 3,
      triggerRadius: 48,
      innerRadius: 18,
      effectRadius: 58,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: true,
    },
    {
      id: 'st2',
      col: 7,
      row: 5,
      triggerRadius: 46,
      innerRadius: 18,
      effectRadius: 56,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
    {
      id: 'st3',
      col: 13,
      row: 14,
      triggerRadius: 48,
      innerRadius: 18,
      effectRadius: 58,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
    {
      id: 'st4',
      col: 26,
      row: 7,
      triggerRadius: 50,
      innerRadius: 20,
      effectRadius: 60,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: false,
    },
  ],
  exitPortal: {
    col: 27,
    row: 1,
    requiredReceptors: ['r1', 'r2', 'r3', 'r5'],
  },
};

