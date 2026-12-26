const SOURCE_MODULES = [
  '../src/config.js',
  '../src/main.js',
  '../src/audio/audioEngine.js',
  '../src/audio/sfx.js',
  '../src/core/engine.js',
  '../src/core/input.js',
  '../src/core/math.js',
  '../src/core/stateMachine.js',
  '../src/entities/empPylon.js',
  '../src/entities/exitPortal.js',
  '../src/entities/hyphaeBridge.js',
  '../src/entities/player.js',
  '../src/entities/prism.js',
  '../src/entities/receptor.js',
  '../src/entities/sentry.js',
  '../src/entities/sporeTrap.js',
  '../src/levels/index.js',
  '../src/levels/level1.js',
  '../src/levels/level2.js',
  '../src/levels/level3.js',
  '../src/levels/level4.js',
  '../src/levels/level5.js',
  '../src/levels/level6.js',
  '../src/render/beamRenderer.js',
  '../src/render/environmentRenderer.js',
  '../src/render/hyphaeRenderer.js',
  '../src/render/particles.js',
  '../src/render/playerRenderer.js',
  '../src/render/prismRenderer.js',
  '../src/render/renderer.js',
  '../src/render/sentryRenderer.js',
  '../src/render/vfx.js',
  '../src/systems/accessibility.js',
  '../src/systems/emp.js',
  '../src/systems/optics.js',
  '../src/systems/progression.js',
  '../src/systems/saveManager.js',
  '../src/systems/stealth.js',
  '../src/ui/hud.js',
  '../src/ui/menuAtmosphere.js',
  '../src/ui/menus.js',
  '../src/world/camera.js',
  '../src/world/tilemap.js',
];

const expectedNames = [
  'The Fungal Entrance',
  'The Hyphae Network',
  'The Spore Labyrinth',
  'The EMP Chambers',
  'The Mycelium Depths',
  'The Mycelium Core',
];

function assert(condition, message = 'Assertion failed.') {
  if (!condition) {
    throw new Error(message);
  }
}

function equal(actual, expected, message = '') {
  if (!Object.is(actual, expected)) {
    throw new Error(message || `Expected ${String(expected)}, received ${String(actual)}.`);
  }
}

function near(actual, expected, epsilon = 1e-6, message = '') {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(message || `Expected ${actual} to be within ${epsilon} of ${expected}.`);
  }
}

function floorLayout() {
  return Array(18).fill('.'.repeat(30));
}

function memoryStorage(initialValue = null) {
  let value = initialValue;
  return {
    getItem() {
      return value;
    },
    setItem(_key, nextValue) {
      value = nextValue;
    },
    get value() {
      return value;
    },
  };
}

function playerInput({ x = 0, y = 0, sneaking = false, lanternPressed = false } = {}) {
  let lanternWasPressed = lanternPressed;
  return {
    getMoveVector() {
      return { x, y };
    },
    isDown(action) {
      return action === 'SNEAK' && sneaking;
    },
    wasPressed(action) {
      if (action !== 'LANTERN' || !lanternWasPressed) {
        return false;
      }
      lanternWasPressed = false;
      return true;
    },
  };
}

function movePlayer(player, input, tilemap = null, steps = 120) {
  for (let i = 0; i < steps; i += 1) {
    player.update(1 / 60, input, { tilemap });
  }
}

async function runSuite() {
  const modules = new Map();
  const importErrors = new Map();
  for (const path of SOURCE_MODULES) {
    try {
      modules.set(path, await import(path));
    } catch (error) {
      importErrors.set(path, error);
    }
  }

  const tests = [];
  const test = (name, run) => tests.push({ name, run });
  const get = (path) => {
    const module = modules.get(path);
    if (!module) {
      throw new Error(`Module ${path} failed to import: ${importErrors.get(path)?.message ?? 'unknown error'}`);
    }
    return module;
  };

  for (const path of SOURCE_MODULES) {
    test(`Imports ${path}`, () => {
      const error = importErrors.get(path);
      assert(!error, error ? `${path}: ${error.message}` : '');
    });
  }

  test('Campaign has exactly six levels with the required names and order', () => {
    const { LEVELS } = get('../src/levels/index.js');
    equal(LEVELS.length, 6);
    equal(JSON.stringify(LEVELS.map((level) => level.name)), JSON.stringify(expectedNames));
    equal(get('../src/systems/progression.js').getTotalLevels(), 6);
  });

  test('All level descriptors validate against the 30×18 grid', () => {
    const { LEVELS } = get('../src/levels/index.js');
    const { loadLevelDescriptor, validateLevelDescriptor } = get('../src/systems/progression.js');
    for (const level of LEVELS) {
      equal(validateLevelDescriptor(level), level);
      equal(loadLevelDescriptor(level.id), level);
      equal(level.layout.length, 18, `${level.name} must have 18 rows.`);
      assert(level.layout.every((row) => row.length === 30), `${level.name} has an invalid row width.`);
    }
  });

  test('All six levels contain core gameplay entities and valid walkable spawns', () => {
    const { LEVELS } = get('../src/levels/index.js');
    const { Tilemap } = get('../src/world/tilemap.js');
    for (const level of LEVELS) {
      const tilemap = new Tilemap(level.layout);
      assert(tilemap.isTileWalkable(level.spawn.col, level.spawn.row), `${level.name} spawn is blocked.`);
      for (const collection of ['emitters', 'prisms', 'receptors', 'sentries']) {
        assert(Array.isArray(level[collection]) && level[collection].length > 0,
          `${level.name} has no ${collection}.`);
      }
      assert(level.exitPortal, `${level.name} is missing its exit portal.`);
    }
  });

  test('Later levels introduce bridges, spore traps, and EMP pylons progressively', () => {
    const { LEVELS } = get('../src/levels/index.js');
    assert(LEVELS[1].bridges.length > 0, 'Level 2 should introduce bridges.');
    assert(LEVELS[2].sporeTraps.length > 0, 'Level 3 should introduce spore traps.');
    assert(LEVELS[3].empPylons.length > 0, 'Level 4 should introduce EMP pylons.');
    assert(LEVELS[5].receptors.some((receptor) => receptor.wavelength === 'magenta'),
      'Level 6 should retain the multi-wavelength core puzzle.');
  });

  test('All 6 levels are unlocked by default and track completion best times', () => {
    const { SaveManager } = get('../src/systems/saveManager.js');
    const { recordLevelCompletion } = get('../src/systems/progression.js');
    const saveManager = new SaveManager('test-save', memoryStorage());
    let data = saveManager.load();
    equal(data.highestUnlockedLevel, 6);
    data = recordLevelCompletion(saveManager, 4, 150);
    equal(data.highestUnlockedLevel, 6);
    equal(data.levels['4'].bestTimeSec, 150);
    data = recordLevelCompletion(saveManager, 1, 120);
    equal(data.levels['1'].bestTimeSec, 120);
    data = recordLevelCompletion(saveManager, 1, 140);
    equal(data.levels['1'].bestTimeSec, 120);
    let rejected = false;
    try {
      recordLevelCompletion(saveManager, 99, 80);
    } catch {
      rejected = true;
    }
    assert(rejected, 'An unknown level ID must be rejected.');
  });

  test('All 6 levels configure suitable chamber time limits', () => {
    const { LEVELS } = get('../src/levels/index.js');
    const expectedLimits = [180, 240, 300, 360, 420, 480];
    equal(JSON.stringify(LEVELS.map((lvl) => lvl.timeLimitSec)), JSON.stringify(expectedLimits));
  });

  test('Checkpoint resumes preserve only known latched receptors', () => {
    const { SaveManager } = get('../src/systems/saveManager.js');
    const { createResumeRun, saveResumeProgress, sanitizeResumeRun } =
      get('../src/systems/progression.js');
    const saveManager = new SaveManager('test-save', memoryStorage());
    const checkpoint = { id: 'cp1', latchedReceptors: ['r1', 'r2', 'unknown'] };
    const run = createResumeRun(1, checkpoint, 120);
    equal(run.checkpointId, 'cp1');
    equal(JSON.stringify(run.latchedReceptorIds), JSON.stringify(['r1']));
    assert(saveResumeProgress(saveManager, 1, checkpoint, 120));
    equal(saveManager.load().resumeRun.checkpointId, 'cp1');
    equal(sanitizeResumeRun({ levelId: 99 }, 6), null);
    equal(sanitizeResumeRun({ levelId: 1, checkpointId: 'not-a-checkpoint' }, 6).checkpointId, null);
  });

  test('Corrupted save JSON recovers defaults and can be overwritten safely', () => {
    const { SaveManager } = get('../src/systems/saveManager.js');
    const storage = memoryStorage('{broken json');
    const saveManager = new SaveManager('test-save', storage);
    equal(saveManager.load().highestUnlockedLevel, 6);
    const result = saveManager.saveSettings({ reducedMotion: true });
    assert(result.persisted);
    equal(saveManager.load().settings.reducedMotion, true);
  });

  test('Unavailable storage falls back to in-memory progress and settings', () => {
    const { SaveManager } = get('../src/systems/saveManager.js');
    const blockedStorage = {
      getItem() {
        throw new Error('Storage blocked');
      },
      setItem() {
        throw new Error('Storage blocked');
      },
    };
    const saveManager = new SaveManager('blocked-save', blockedStorage);
    equal(saveManager.load().highestUnlockedLevel, 6);
    const result = saveManager.saveSettings({ highContrast: true, reducedMotion: true });
    equal(result.persisted, false);
    equal(saveManager.load().settings.highContrast, true);
    equal(saveManager.load().settings.reducedMotion, true);
    equal(saveManager.storageAvailable, false);
  });

  test('Save data sanitation clamps values and keeps all six levels unlocked', () => {
    const { sanitizeSaveData } = get('../src/systems/saveManager.js');
    const data = sanitizeSaveData({
      version: 1,
      highestUnlockedLevel: 1,
      levels: {
        '1': { completed: true },
        '3': { completed: true, bestTimeSec: -10 },
        '8': { completed: true },
      },
      resumeRun: { levelId: 9, checkpointId: 'bad' },
      settings: { masterVolume: 4, highContrast: true, reducedMotion: true },
    });
    equal(data.highestUnlockedLevel, 6);
    equal(data.resumeRun, null);
    equal(data.levels['3'].bestTimeSec, undefined);
    equal(data.settings.masterVolume, 1);
    equal(data.settings.highContrast, true);
    equal(data.settings.reducedMotion, true);
    equal(data.levels['8'], undefined);
  });

  test('Player reaches normal movement speed and keeps diagonal speed normalized', () => {
    const { Player } = get('../src/entities/player.js');
    const player = new Player({ col: 5, row: 5 });
    movePlayer(player, playerInput({ x: 1, y: 1 }));
    near(player.getSpeed(), player.speedNormal, 1e-6);
    near(player.vx, player.vy, 1e-6);
  });

  test('Sneaking moves slower than normal movement', () => {
    const { Player } = get('../src/entities/player.js');
    const normal = new Player({ col: 5, row: 5 });
    const sneaking = new Player({ col: 5, row: 5 });
    movePlayer(normal, playerInput({ x: 1 }));
    movePlayer(sneaking, playerInput({ x: 1, sneaking: true }));
    near(normal.getSpeed(), normal.speedNormal, 1e-6);
    near(sneaking.getSpeed(), sneaking.speedSneak, 1e-6);
    assert(sneaking.getSpeed() < normal.getSpeed());
  });

  test('Player cannot pass through a wall or leave chamber bounds', () => {
    const { Player } = get('../src/entities/player.js');
    const { Tilemap } = get('../src/world/tilemap.js');
    const rows = floorLayout();
    const wallRow = rows[1].split('');
    wallRow[3] = '#';
    rows[1] = wallRow.join('');
    const tilemap = new Tilemap(rows);
    const player = new Player({ col: 1, row: 1 });
    movePlayer(player, playerInput({ x: 1 }), tilemap);
    assert(player.x <= 96 - player.radius + 1e-3, `Player crossed the wall at x=${player.x}.`);
    const boundaryPlayer = new Player({ col: 1, row: 1 });
    movePlayer(boundaryPlayer, playerInput({ x: -1 }), tilemap);
    assert(boundaryPlayer.x >= boundaryPlayer.radius, 'Player escaped the left chamber boundary.');
  });

  test('Chasms block movement unless their bridge is active', () => {
    const { Player } = get('../src/entities/player.js');
    const { Tilemap } = get('../src/world/tilemap.js');
    const rows = floorLayout();
    const chasmRow = rows[1].split('');
    chasmRow[3] = '~';
    rows[1] = chasmRow.join('');
    const tilemap = new Tilemap(rows);
    const player = new Player({ col: 1, row: 1 });
    movePlayer(player, playerInput({ x: 1 }), tilemap);
    assert(player.x <= 96 - player.radius + 1e-3, 'Player crossed an unbridged chasm.');
    assert(!tilemap.isTileWalkable(3, 1));
    assert(tilemap.isTileWalkable(3, 1, [{ active: true, tiles: [{ col: 3, row: 1 }] }]));
  });

  test('Prisms rotate in 90-degree increments and obey cooldown and EMP locks', () => {
    const { createPrism, rotatePrism, updatePrisms } = get('../src/entities/prism.js');
    const prism = createPrism({ dir: 0 });
    assert(rotatePrism(prism, 1));
    equal(prism.dir, 2);
    equal(rotatePrism(prism, -1), false);
    updatePrisms([prism], 1);
    assert(rotatePrism(prism, -1));
    equal(prism.dir, 0);
    prism.empLockTimer = 1;
    updatePrisms([prism], 1);
    equal(rotatePrism(prism, 1), false);
  });

  test('Beam splitters create the expected paired output directions', () => {
    const { createPrism, getPrismOutputDirs, PRISM_KINDS } = get('../src/entities/prism.js');
    const splitter = createPrism({ kind: PRISM_KINDS.SPLITTER, dir: 0, splitOffset: 2 });
    equal(JSON.stringify(getPrismOutputDirs(splitter)), JSON.stringify([6, 2]));
  });

  test('Optical beams redirect through prisms and activate a receptor path', () => {
    const { Tilemap } = get('../src/world/tilemap.js');
    const { createEmitter, createPrism } = get('../src/entities/prism.js');
    const { createReceptor } = get('../src/entities/receptor.js');
    const { computeOpticalBeams } = get('../src/systems/optics.js');
    const world = {
      tilemap: new Tilemap(floorLayout()),
      emitters: [createEmitter({ id: 'em', col: 1, row: 4, dir: 0 })],
      prisms: [createPrism({ id: 'p', col: 4, row: 4, dir: 6 })],
      receptors: [createReceptor({ id: 'r', col: 4, row: 1 })],
    };
    const beams = computeOpticalBeams(world);
    assert(beams.some((beam) => beam.hitKind === 'prism' && beam.hitId === 'p'));
    assert(beams.some((beam) => beam.hitKind === 'receptor' && beam.hitId === 'r'));
  });

  test('Optical rays stop at walls and respect the configured segment limit', () => {
    const { Tilemap } = get('../src/world/tilemap.js');
    const { createEmitter } = get('../src/entities/prism.js');
    const { castOpticalRay, computeOpticalBeams } = get('../src/systems/optics.js');
    const rows = floorLayout();
    const wallRow = rows[4].split('');
    wallRow[2] = '#';
    rows[4] = wallRow.join('');
    const emitter = createEmitter({ id: 'em', col: 1, row: 4, dir: 0 });
    const world = { tilemap: new Tilemap(rows), emitters: [emitter], prisms: [], receptors: [] };
    const hit = castOpticalRay(emitter.x, emitter.y, 0, world);
    equal(hit.hitKind, 'wall');
    equal(computeOpticalBeams(world, { maxSegments: 1 }).length, 1);
  });

  test('Receptors reject wrong wavelengths, charge on matching beams, and latch', () => {
    const { createReceptor, updateReceptors } = get('../src/entities/receptor.js');
    const receptor = createReceptor({ id: 'r', latched: true, chargeTime: 0.2 });
    updateReceptors([receptor], [{ hitKind: 'receptor', hitId: 'r', wavelength: 'amber' }], 0.1);
    equal(receptor.receiving, false);
    equal(receptor.charge, 0);
    const beam = [{ hitKind: 'receptor', hitId: 'r', wavelength: 'cyan' }];
    updateReceptors([receptor], beam, 0.1);
    assert(receptor.charge > 0 && !receptor.active);
    updateReceptors([receptor], beam, 0.1);
    equal(receptor.latchedLocked, true);
    equal(receptor.active, true);
    updateReceptors([receptor], [], 1);
    equal(receptor.active, true);
  });

  test('Receptor activation reveals a bridge and makes its chasm tile walkable', () => {
    const { Tilemap } = get('../src/world/tilemap.js');
    const { createHyphaeBridge, updateHyphaeNetwork } = get('../src/entities/hyphaeBridge.js');
    const rows = floorLayout();
    const chasmRow = rows[2].split('');
    chasmRow[2] = '~';
    rows[2] = chasmRow.join('');
    const tilemap = new Tilemap(rows);
    const bridge = createHyphaeBridge({
      id: 'b',
      tiles: [{ col: 2, row: 2 }],
      requiredReceptors: ['r'],
    });
    const receptors = [{ id: 'r', active: true }];
    equal(tilemap.isTileWalkable(2, 2, [bridge]), false);
    updateHyphaeNetwork([bridge], receptors, null, 2);
    equal(bridge.active, true);
    equal(bridge.justActivated, true);
    equal(tilemap.isTileWalkable(2, 2, [bridge]), true);
  });

  test('Sentry ping-pong patrol stays between waypoints and reverses direction', () => {
    const { createSentry, updateSentry } = get('../src/entities/sentry.js');
    const sentry = createSentry({
      id: 'patrol',
      waypoints: [{ x: 100, y: 100 }, { x: 160, y: 100 }],
      speed: 60,
      waitSec: 0,
      loopMode: 'pingpong',
    });
    let minimum = sentry.x;
    let maximum = sentry.x;
    for (let i = 0; i < 250; i += 1) {
      updateSentry(sentry, 0.04);
      minimum = Math.min(minimum, sentry.x);
      maximum = Math.max(maximum, sentry.x);
    }
    assert(minimum >= 99 && maximum <= 161, `Patrol escaped its waypoints: ${minimum}–${maximum}.`);
    assert(minimum <= 103 && maximum >= 157, 'Patrol did not traverse both endpoints.');
  });

  test('Sentry vision obeys facing, range, and wall occlusion', () => {
    const { Tilemap } = get('../src/world/tilemap.js');
    const { createSentry, isPointInSentryVision } = get('../src/entities/sentry.js');
    const rows = floorLayout();
    const wallRow = rows[1].split('');
    wallRow[2] = '#';
    rows[1] = wallRow.join('');
    const tilemap = new Tilemap(rows);
    const sentry = createSentry({
      waypoints: [{ x: 48, y: 48 }],
      initialFacing: 0,
      viewRange: 200,
      fovDeg: 90,
    });
    equal(isPointInSentryVision(sentry, 144, 48, tilemap), false);
    equal(isPointInSentryVision(sentry, 48, 144, tilemap), false);
    equal(isPointInSentryVision(sentry, 500, 48, null), false);
  });

  test('Stealth detection rises in sight, decays after escape, and can capture nearby players', () => {
    const { createSentry } = get('../src/entities/sentry.js');
    const { createStealthState, updateStealthSystem } = get('../src/systems/stealth.js');
    const sentry = createSentry({
      id: 'watcher',
      waypoints: [{ x: 100, y: 100 }],
      viewRange: 200,
      detectTime: 2,
      fovDeg: 120,
    });
    const world = {
      player: { x: 150, y: 100, isSneaking: false, lanternBright: false },
      sentries: [sentry],
      stealth: createStealthState(),
      tilemap: null,
    };
    updateStealthSystem(world, 0.2);
    assert(sentry.detection > 0, 'Detection did not rise while visible.');
    const previousDetection = sentry.detection;
    world.player.x = 500;
    updateStealthSystem(world, 0.2);
    assert(sentry.detection < previousDetection, 'Detection did not decay after leaving sight.');

    const closeSentry = createSentry({
      id: 'close',
      waypoints: [{ x: 100, y: 100 }],
      viewRange: 200,
      detectTime: 0.5,
      fovDeg: 120,
    });
    const closeWorld = {
      player: { x: 110, y: 100, isSneaking: false, lanternBright: false },
      sentries: [closeSentry],
      stealth: createStealthState(),
      tilemap: null,
    };
    for (let i = 0; i < 30 && !closeWorld.stealth.captured; i += 1) {
      updateStealthSystem(closeWorld, 0.1);
    }
    equal(closeWorld.stealth.captured, true);
    equal(closeWorld.stealth.capturedBy, 'close');
  });

  test('Player EMP disables nearby sentries and enforces a cooldown', () => {
    const { createSentry, SENTRY_STATES, updateSentry } = get('../src/entities/sentry.js');
    const { createEmpState, activatePlayerEmp, updateEmpSystem } = get('../src/systems/emp.js');
    const sentry = createSentry({ id: 'target', waypoints: [{ x: 100, y: 100 }] });
    const world = {
      player: { x: 100, y: 100 },
      sentries: [sentry],
      prisms: [],
      sporeTraps: [],
      receptors: [],
      emp: createEmpState(),
    };
    assert(activatePlayerEmp(world));
    equal(sentry.state, SENTRY_STATES.DISABLED);
    equal(activatePlayerEmp(world), false);
    const disableDuration = sentry.empDisableTimer;
    updateSentry(sentry, disableDuration + 0.1);
    equal(sentry.state, SENTRY_STATES.PATROL);
    equal(sentry.justRecoveredFromEmp, true);
    updateEmpSystem(world, world.emp.cooldownDuration + 0.1);
    equal(world.emp.cooldownRemaining, 0);
    assert(activatePlayerEmp(world));
  });

  test('EMP can be disabled by level configuration', () => {
    const { createEmpState, activatePlayerEmp } = get('../src/systems/emp.js');
    const world = { player: { x: 100, y: 100 }, level: { emp: { enabled: false } } };
    world.emp = createEmpState(world.level);
    equal(activatePlayerEmp(world), false);
  });

  test('EMP pylons warn before discharging a pulse', () => {
    const { createEmpPylon } = get('../src/entities/empPylon.js');
    const { createEmpState, updateEmpSystem } = get('../src/systems/emp.js');
    const pylon = createEmpPylon({
      id: 'pylon',
      x: 300,
      y: 300,
      cycleSec: 1,
      warningSec: 0.3,
      radius: 100,
      lockSec: 0,
      sentryDisableSec: 0,
      respectsShielding: false,
    });
    const world = { player: { x: 700, y: 500 }, empPylons: [pylon], emp: createEmpState() };
    updateEmpSystem(world, 0.8);
    equal(pylon.isWarning, true);
    updateEmpSystem(world, 0.2);
    equal(pylon.pulseCount, 1);
    equal(world.emp.justDischargedPylons, 1);
  });

  test('Spore traps warn, erupt, affect nearby players, and enter cooldown', () => {
    const { createSporeTrap, SPORE_TRAP_STATES, updateSporeTrap, updateSporeTraps } =
      get('../src/entities/sporeTrap.js');
    const trap = createSporeTrap({
      id: 'trap',
      x: 100,
      y: 100,
      triggerRadius: 80,
      innerRadius: 18,
      warningSec: 0.2,
      activeSec: 0.5,
      cooldownSec: 0.4,
    });
    const player = { x: 140, y: 100, vx: 10, vy: 0, isSneaking: false };
    const world = { player, sentries: [], beams: [], tilemap: null, sporeTraps: [trap] };
    updateSporeTrap(trap, 1 / 60, world);
    equal(trap.state, SPORE_TRAP_STATES.WARNING);
    updateSporeTrap(trap, 0.2, world);
    equal(trap.state, SPORE_TRAP_STATES.ACTIVE);
    assert(trap.justErupted);
    player.x = 100;
    const result = updateSporeTraps(world, 0.1);
    equal(result.playerInCloud, true);
    assert(player.sporeExposure > 0);
    assert(player.sporeSpeedMultiplier < 1);
    updateSporeTrap(trap, 0.5, world);
    equal(trap.state, SPORE_TRAP_STATES.COOLDOWN);
  });

  test('Sneaking avoids an outer spore trigger and a beam purifies a warning trap', () => {
    const { createSporeTrap, SPORE_TRAP_STATES, shouldTriggerSporeTrap, updateSporeTrap } =
      get('../src/entities/sporeTrap.js');
    const trap = createSporeTrap({
      id: 'trap',
      x: 100,
      y: 100,
      triggerRadius: 80,
      innerRadius: 18,
      warningSec: 1,
      sneakSafe: true,
    });
    equal(shouldTriggerSporeTrap(trap, { x: 140, y: 100, isSneaking: true }), false);
    const world = {
      player: { x: 140, y: 100, isSneaking: false, vx: 10, vy: 0 },
      beams: [],
      sentries: [],
      tilemap: null,
    };
    updateSporeTrap(trap, 0.01, world);
    equal(trap.state, SPORE_TRAP_STATES.WARNING);
    world.beams = [{ x1: 0, y1: 100, x2: 200, y2: 100 }];
    updateSporeTrap(trap, 0.01, world);
    equal(trap.state, SPORE_TRAP_STATES.DORMANT);
    equal(trap.isPurified, true);
  });

  test('Keyboard menu navigation opens and exits the controls screen', () => {
    const { MenuManager, MENU_SCREENS } = get('../src/ui/menus.js');
    const menu = new MenuManager();
    assert(menu.handleKeyCode('ArrowDown'));
    assert(menu.handleKeyCode('ArrowDown'));
    assert(menu.handleKeyCode('Enter'));
    equal(menu.currentScreen, MENU_SCREENS.HOW_TO_PLAY);
    assert(menu.handleKeyCode('Escape'));
    equal(menu.currentScreen, MENU_SCREENS.TITLE);
    assert(menu.handleKeyCode('ArrowUp'));
    equal(menu.titleIndex, 1);
    equal(menu.handleKeyCode('UnmappedKey'), false);
  });

  test('Level selection and continue preview are keyboard reachable', () => {
    const { MenuManager, MENU_SCREENS } = get('../src/ui/menus.js');
    const { SaveManager } = get('../src/systems/saveManager.js');
    const { saveResumeProgress } = get('../src/systems/progression.js');
    const saveManager = new SaveManager('test-save', memoryStorage());
    saveResumeProgress(saveManager, 1, { id: 'cp1', latchedReceptors: [] }, 10);
    const menu = new MenuManager({ saveManager });
    assert(menu.handleKeyCode('Enter'));
    equal(menu.currentScreen, MENU_SCREENS.CHAMBER_PREVIEW);
    equal(menu.previewResumeRun.levelId, 1);
    menu.handleKeyCode('Escape');
    equal(menu.currentScreen, MENU_SCREENS.TITLE);
    menu.handleKeyCode('ArrowDown');
    menu.handleKeyCode('ArrowDown');
    menu.handleKeyCode('Enter');
    equal(menu.currentScreen, MENU_SCREENS.LEVEL_SELECT);
  });

  test('Accessibility settings are keyboard-adjustable and persist across menu instances', () => {
    const { MenuManager, MENU_SCREENS } = get('../src/ui/menus.js');
    const { SaveManager } = get('../src/systems/saveManager.js');
    const saveManager = new SaveManager('test-save', memoryStorage());
    const menu = new MenuManager({ saveManager });
    for (let i = 0; i < 3; i += 1) {
      menu.handleKeyCode('ArrowDown');
    }
    menu.handleKeyCode('Enter');
    equal(menu.currentScreen, MENU_SCREENS.SETTINGS);
    for (let i = 0; i < 5; i += 1) {
      menu.handleKeyCode('ArrowDown');
    }
    menu.handleKeyCode('Enter');
    equal(menu.accessibility.reducedMotion, true);
    equal(saveManager.load().settings.reducedMotion, true);
    const restoredMenu = new MenuManager({ saveManager });
    equal(restoredMenu.accessibility.reducedMotion, true);
    restoredMenu.syncScreen(MENU_SCREENS.SETTINGS);
    for (let i = 0; i < 3; i += 1) {
      restoredMenu.handleKeyCode('ArrowDown');
    }
    restoredMenu.handleKeyCode('Enter');
    equal(saveManager.load().settings.highContrast, true);
    equal(saveManager.load().settings.reducedMotion, true);
  });

  test('Tab handling prevents browser focus loss without taking mouse input', () => {
    const { MenuManager } = get('../src/ui/menus.js');
    const menu = new MenuManager();
    let prevented = false;
    equal(menu.handleKeyDown({
      code: 'Tab',
      preventDefault() {
        prevented = true;
      },
    }), false);
    equal(prevented, true);
  });

  test('Mouse pointer controls support direct level selection and prism rotation', () => {
    const { MenuManager, MENU_SCREENS } = get('../src/ui/menus.js');
    const { createPrism, handlePrismInteraction, updatePrisms } = get('../src/entities/prism.js');
    const menu = new MenuManager();
    for (let id = 1; id <= 6; id += 1) {
      equal(menu.isLevelUnlocked(id), true, `Level ${id} must be unlocked.`);
    }
    menu.syncScreen(MENU_SCREENS.LEVEL_SELECT);
    // Click Level 6 card (column 1, row 2 -> x~600, y~350)
    const hit = menu.handlePointer({ type: 'down', button: 0, x: 600, y: 350 });
    equal(hit.handled, true);
    equal(menu.currentScreen, MENU_SCREENS.CHAMBER_PREVIEW);
    equal(menu.previewLevelId, 6);

    const prism = createPrism({ col: 2, row: 2, dir: 0 });
    const player = { x: prism.x - 24, y: prism.y };
    const mouseInput = {
      wasPressed: () => false,
      wasLeftClicked: () => true,
      wasRightClicked: () => false,
    };
    const res = handlePrismInteraction(player, [prism], mouseInput, null, { x: prism.x, y: prism.y });
    equal(res.rotated, true);
    equal(prism.dir, 2);
    updatePrisms([prism], 1);
    const rightClickInput = {
      wasPressed: () => false,
      wasLeftClicked: () => false,
      wasRightClicked: () => true,
    };
    const ccw = handlePrismInteraction(player, [prism], rightClickInput, null, { x: prism.x, y: prism.y });
    equal(ccw.rotated, true);
    equal(prism.dir, 0);
  });

  test('Default audio volume settings are elevated for clear audibility', () => {
    const { createDefaultSettings } = get('../src/systems/saveManager.js');
    const { AudioEngine } = get('../src/audio/audioEngine.js');
    const defaults = createDefaultSettings();
    const audio = new AudioEngine();
    assert(defaults.masterVolume >= 0.9, 'Default masterVolume should be >= 0.9.');
    assert(defaults.sfxVolume >= 0.95, 'Default sfxVolume should be >= 0.95.');
    equal(audio.masterVolume, defaults.masterVolume);
    equal(audio.sfxVolume, defaults.sfxVolume);
  });

  test('Audio remains silent before unlock and degrades when Web Audio is unavailable', () => {
    const { AudioEngine } = get('../src/audio/audioEngine.js');
    const names = ['AudioContext', 'webkitAudioContext'];
    const ownDescriptors = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(window, name)]));
    try {
      for (const name of names) {
        Object.defineProperty(window, name, { configurable: true, writable: true, value: undefined });
      }
      const audio = new AudioEngine();
      equal(audio.ctx, null);
      equal(audio.playTone(), false);
      equal(audio.unlock(), false);
      equal(audio.ctx, null);
    } finally {
      for (const name of names) {
        const descriptor = ownDescriptors.get(name);
        if (descriptor) {
          Object.defineProperty(window, name, descriptor);
        } else {
          delete window[name];
        }
      }
    }
  });

  test('Reduced motion disables menu transitions and softens particle movement', () => {
    const { MenuManager, MENU_SCREENS } = get('../src/ui/menus.js');
    const { SaveManager } = get('../src/systems/saveManager.js');
    const { ParticlePool } = get('../src/render/particles.js');
    const saveManager = new SaveManager('test-save', memoryStorage());
    saveManager.saveSettings({ reducedMotion: true });
    const menu = new MenuManager({ saveManager });
    menu.currentScreen = MENU_SCREENS.SETTINGS;
    menu.previousScreen = MENU_SCREENS.TITLE;
    menu.transitionProgress = 0;
    menu.update(0.1);
    equal(menu.time, 0);
    equal(menu.transitionProgress, 1);
    equal(menu.previousScreen, null);

    const normal = new ParticlePool(1, 0);
    const reduced = new ParticlePool(1, 0);
    normal.seedAmbientSpores();
    reduced.seedAmbientSpores();
    for (const pool of [normal, reduced]) {
      pool.particles[0].y = 100;
      pool.particles[0].speedY = -10;
    }
    normal.update(1, false);
    reduced.update(1, true);
    near(normal.particles[0].y, 90);
    near(reduced.particles[0].y, 98);
  });

  let passed = 0;
  let failed = 0;
  const lines = [];
  for (const current of tests) {
    try {
      await current.run();
      passed += 1;
      lines.push(`PASS  ${current.name}`);
    } catch (error) {
      failed += 1;
      lines.push(`FAIL  ${current.name}\n      ${error?.stack ?? error}`);
    }
  }

  const summary = `${passed} passed, ${failed} failed, 0 skipped (${tests.length} total).`;
  document.getElementById('summary').textContent = summary;
  document.getElementById('results').textContent = lines.join('\n');
  document.title = `${failed ? 'FAIL' : 'PASS'} — ${summary}`;
  document.documentElement.dataset.testResult = failed ? 'failed' : 'passed';
}

let started = false;
function startSuite() {
  if (started) {
    return;
  }
  started = true;
  runSuite().catch((error) => {
    document.getElementById('summary').textContent = 'Test runner failed.';
    document.getElementById('results').textContent = error?.stack ?? String(error);
    document.documentElement.dataset.testResult = 'runner-error';
  });
}

document.addEventListener('DOMContentLoaded', startSuite, { once: true });
if (document.readyState === 'complete') {
  startSuite();
}
