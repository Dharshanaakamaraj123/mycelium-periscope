/**
 * Level 3: The Spore Labyrinth.
 * Tier 2 data module — Phase 18 playable chamber featuring an interconnected fungal maze,
 * dormant spore pod carpets, Shift-sneak & optical spore purification corridors,
 * narrow T-junction Sentry patrols, and multi-stage Cyan/Amber prism routing.
 */

import { WAVELENGTHS } from '../config.js';

export const level3 = {
  id: 3,
  name: 'The Spore Labyrinth',
  status: 'playable',
  timeLimitSec: 300,
  introHint:
    'Sneak [Shift] past dormant pods, peek [Tab/C] at junctions, and route Amber light to purify the central passage.',
  palette: {
    floorTint: '#13151a',
    wallTint: '#23242f',
    accentGlow: '#f5b642',
    ambientDarkness: 0.77,
  },
  // 30x18 labyrinth grid:
  // South-West Entry (cols 1-12, rows 10-16) -> North-Center & North-West Maze (cols 1-19, rows 1-7)
  // -> Central-East Vault (cols 14-19, rows 9-16) -> East Sanctuary (cols 22-28, rows 1-16)
  layout: [
    '##############################',
    '#......#............~~.......#',
    '#..O...#..O......O..~~..O....#',
    '#...................~~.......#',
    '####..####..##..##.###..######',
    '#......#............##.......#',
    '#..O...#....O....O..##.O.....#',
    '#......#............##.......#',
    '#~~#####~~~~~#####~###.......#',
    '#~~#####~~~~~#....~###.......#',
    '#............#...K..##....O..#',
    '#.O....##....#......##.......#',
    '#......##...........##..O....#',
    '####..###..###..##.###.......#',
    '#............#......~~.......#',
    '#......O.....#......~~....O..#',
    '#...................~~.......#',
    '##############################',
  ],
  spawn: { col: 2, row: 15, facing: 0 },
  checkpoints: [
    { id: 'cp1', col: 17, row: 10 },
  ],
  emitters: [
    { id: 'em1', col: 2, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
    { id: 'em2', col: 5, row: 6, dir: 6, wavelength: WAVELENGTHS.AMBER },
  ],
  prisms: [
    // Rotate p1 90 deg (dir 2 -> dir 0) to split Cyan North->r1 (b1) and South->p2.
    { id: 'p1', col: 10, row: 14, kind: 'splitter', dir: 2, splitOffset: 2 },
    // Rotate p2 CCW (-90 deg, dir 2 -> dir 0) to project Cyan East along lower crawlway to r2 (b2+c1).
    { id: 'p2', col: 10, row: 16, kind: 'stalk', dir: 2 },
    // Rotate p3 CCW (-90 deg, dir 2 -> dir 0) to beam Amber East down the spore alley through st3 to p4.
    { id: 'p3', col: 5, row: 3, kind: 'stalk', dir: 2 },
    // Rotate p4 90 deg (dir 2 -> dir 0) to split Amber North->r3 (b3) and South->p5.
    { id: 'p4', col: 18, row: 3, kind: 'splitter', dir: 2, splitOffset: 2 },
    // Rotate p5 CCW (-90 deg, dir 2 -> dir 0) to shine Amber East across chasm to p6.
    { id: 'p5', col: 18, row: 14, kind: 'stalk', dir: 2 },
    // Rotate p6 180 deg (dir 2 -> dir 6) to purify st4 and energize portal receptor r4.
    { id: 'p6', col: 25, row: 14, kind: 'stalk', dir: 2 },
  ],
  receptors: [
    { id: 'r1', col: 10, row: 6, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b1'] },
    { id: 'r2', col: 18, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ['b2', 'c1'] },
    { id: 'r3', col: 18, row: 1, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['b3'] },
    { id: 'r4', col: 25, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ['portal'] },
  ],
  bridges: [
    {
      id: 'b1',
      kind: 'bridge',
      tiles: [
        { col: 9, row: 8 },
        { col: 9, row: 9 },
      ],
      requiredReceptors: ['r1'],
      gateMode: 'all',
    },
    {
      id: 'b2',
      kind: 'bridge',
      tiles: [
        { col: 20, row: 15 },
        { col: 21, row: 15 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
    {
      id: 'c1',
      kind: 'corridor',
      tiles: [
        { col: 14, row: 15 },
        { col: 15, row: 15 },
        { col: 16, row: 15 },
      ],
      requiredReceptors: ['r2'],
      gateMode: 'all',
    },
    {
      id: 'b3',
      kind: 'bridge',
      tiles: [
        { col: 20, row: 2 },
        { col: 21, row: 2 },
      ],
      requiredReceptors: ['r3'],
      gateMode: 'all',
    },
  ],
  sentries: [
    {
      id: 's1',
      waypoints: [
        { col: 9, row: 5 },
        { col: 18, row: 5 },
      ],
      loopMode: 'pingpong',
      speed: 58,
      fovDeg: 62,
      viewRange: 175,
      detectTime: 1.3,
      waitSec: 0.7,
    },
    {
      id: 's2',
      waypoints: [
        { col: 14, row: 12 },
        { col: 19, row: 12 },
      ],
      loopMode: 'pingpong',
      speed: 56,
      fovDeg: 64,
      viewRange: 170,
      detectTime: 1.3,
      waitSec: 0.75,
    },
    {
      id: 's3',
      waypoints: [
        { col: 23, row: 7 },
        { col: 27, row: 7 },
      ],
      loopMode: 'pingpong',
      speed: 56,
      fovDeg: 64,
      viewRange: 170,
      detectTime: 1.25,
      waitSec: 0.75,
    },
  ],
  empPylons: [],
  sporeTraps: [
    {
      id: 'st1',
      col: 6,
      row: 15,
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
      id: 'st2',
      col: 3,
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
      row: 3,
      triggerRadius: 50,
      innerRadius: 20,
      effectRadius: 62,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: true,
    },
    {
      id: 'st4',
      col: 25,
      row: 9,
      triggerRadius: 50,
      innerRadius: 20,
      effectRadius: 62,
      warningSec: 0.9,
      activeSec: 3.0,
      cooldownSec: 3.5,
      sneakSafe: true,
      purifiable: true,
    },
  ],
  exitPortal: {
    col: 27,
    row: 15,
    requiredReceptors: ['r1', 'r3', 'r4'],
  },
};
