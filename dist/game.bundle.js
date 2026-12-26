(() => {
  // src/audio/audioEngine.js
  var MAX_ACTIVE_VOICES = 12;
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function setTarget(param, value, context, timeConstant = 0.045) {
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, timeConstant);
  }
  var AudioEngine = class {
    constructor() {
      this.muted = false;
      this.unlocked = false;
      this.masterVolume = 0.9;
      this.sfxVolume = 0.95;
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.sfxGain = null;
      this.ambienceGain = null;
      this.ambienceFilter = null;
      this.ambientNodes = null;
      this.noiseBuffer = null;
      this.activeVoiceCount = 0;
      this.scene = "menu";
      this.sceneLevelId = 1;
      this.resumePending = false;
    }
    unlock() {
      if (typeof window === "undefined") {
        return false;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        return false;
      }
      try {
        if (!this.ctx) {
          this.ctx = new AudioCtx();
          this._createAudioGraph();
        }
        this.unlocked = true;
        if (this.ctx.state === "suspended" && !this.resumePending) {
          const resumeResult = this.ctx.resume();
          if (resumeResult && typeof resumeResult.then === "function") {
            this.resumePending = true;
            resumeResult.then(() => this._ensureAmbience()).catch(() => {
            }).finally(() => {
              this.resumePending = false;
            });
          }
        }
        if (this.ctx.state === "running") {
          this._ensureAmbience();
        }
        return true;
      } catch {
        this.ctx = null;
        this.masterGain = null;
        this.sfxGain = null;
        this.ambienceGain = null;
        this.ambienceFilter = null;
        this.ambientNodes = null;
        this.noiseBuffer = null;
        this.unlocked = false;
        this.resumePending = false;
        return false;
      }
    }
    _createAudioGraph() {
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      if (typeof this.ctx.createDynamicsCompressor === "function") {
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 12;
        this.compressor.ratio.value = 4;
        this.compressor.attack.value = 5e-3;
        this.compressor.release.value = 0.16;
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
      } else {
        this.compressor = null;
        this.masterGain.connect(this.ctx.destination);
      }
      this._applyVolumes();
      const sampleCount = Math.round(this.ctx.sampleRate * 0.25);
      this.noiseBuffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] = Math.random() * 2 - 1;
      }
    }
    _applyVolumes() {
      if (!this.ctx || !this.masterGain || !this.sfxGain) {
        return;
      }
      setTarget(this.masterGain.gain, this.muted ? 0 : this.masterVolume, this.ctx);
      setTarget(this.sfxGain.gain, this.sfxVolume, this.ctx);
    }
    setVolumes({ master = this.masterVolume, sfx = this.sfxVolume } = {}) {
      if (typeof master === "number" && Number.isFinite(master)) {
        this.masterVolume = clamp(master, 0, 1);
      }
      if (typeof sfx === "number" && Number.isFinite(sfx)) {
        this.sfxVolume = clamp(sfx, 0, 1);
      }
      this._applyVolumes();
    }
    setMuted(muted) {
      this.muted = Boolean(muted);
      this._applyVolumes();
      return this.muted;
    }
    toggleMute() {
      return this.setMuted(!this.muted);
    }
    setScene(scene, levelId = this.sceneLevelId) {
      const validScenes = /* @__PURE__ */ new Set(["menu", "gameplay", "paused", "clear", "fail", "victory"]);
      this.scene = validScenes.has(scene) ? scene : "menu";
      this.sceneLevelId = typeof levelId === "number" && Number.isFinite(levelId) ? clamp(levelId, 1, 6) : this.sceneLevelId;
      if (this.ctx?.state === "running") {
        this._ensureAmbience();
        this._applyScene();
      }
    }
    _ensureAmbience() {
      if (!this.ctx || !this.ambienceGain || this.ambientNodes) {
        return;
      }
      const lowOsc = this.ctx.createOscillator();
      const lowGain = this.ctx.createGain();
      const highOsc = this.ctx.createOscillator();
      const highGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      const lfo = this.ctx.createOscillator();
      const lfoDepth = this.ctx.createGain();
      lowOsc.type = "sine";
      highOsc.type = "triangle";
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.Q.value = 0.55;
      lowGain.gain.value = 0.42;
      highGain.gain.value = 0.16;
      lfo.type = "sine";
      lfo.frequency.value = 0.085;
      lfoDepth.gain.value = 2;
      lowOsc.connect(lowGain);
      highOsc.connect(highGain);
      lowGain.connect(filter);
      highGain.connect(filter);
      filter.connect(this.ambienceGain);
      lfo.connect(lfoDepth);
      lfoDepth.connect(lowOsc.frequency);
      const now = this.ctx.currentTime;
      lowOsc.start(now);
      highOsc.start(now);
      lfo.start(now);
      this.ambienceFilter = filter;
      this.ambientNodes = { lowOsc, highOsc, lowGain, highGain, lfo, lfoDepth };
      this._applyScene();
    }
    _applyScene() {
      if (!this.ctx || !this.ambientNodes || !this.ambienceGain) {
        return;
      }
      const gainByScene = {
        menu: 0.42,
        gameplay: 0.56,
        paused: 0.24,
        clear: 0.48,
        fail: 0.3,
        victory: 0.58
      };
      const depth = this.scene === "gameplay" ? this.sceneLevelId : 1;
      const rootFrequency = this.scene === "gameplay" ? 110 - (depth - 1) * 4.5 : 102;
      const now = this.ctx.currentTime;
      this.ambientNodes.lowOsc.frequency.setTargetAtTime(rootFrequency, now, 0.8);
      this.ambientNodes.highOsc.frequency.setTargetAtTime(rootFrequency * 1.5, now, 0.8);
      setTarget(this.ambienceGain.gain, gainByScene[this.scene], this.ctx, 0.35);
    }
    _connectVoice(envelope, pan) {
      if (typeof this.ctx.createStereoPanner === "function") {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = clamp(typeof pan === "number" && Number.isFinite(pan) ? pan : 0, -1, 1);
        envelope.connect(panner);
        panner.connect(this.sfxGain);
        return panner;
      }
      envelope.connect(this.sfxGain);
      return null;
    }
    _finishVoice(nodes) {
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
      for (let i = 0; i < nodes.length; i += 1) {
        try {
          nodes[i]?.disconnect();
        } catch {
        }
      }
    }
    playTone({
      freq = 440,
      endFreq = freq,
      duration = 0.14,
      type = "sine",
      gain = 0.12,
      pan = 0
    } = {}) {
      if (this.muted || !this.unlocked || !this.ctx || this.ctx.state !== "running" || !this.sfxGain || this.activeVoiceCount >= MAX_ACTIVE_VOICES) {
        return false;
      }
      try {
        const now = this.ctx.currentTime;
        const safeDuration = clamp(Number.isFinite(duration) ? duration : 0.14, 0.025, 2);
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        const panner = this._connectVoice(env, pan);
        const peakGain = Math.max(1e-4, clamp(gain, 0, 0.8));
        osc.type = type;
        osc.frequency.setValueAtTime(clamp(freq, 40, 12e3), now);
        osc.frequency.exponentialRampToValueAtTime(clamp(endFreq, 40, 12e3), now + safeDuration);
        env.gain.setValueAtTime(1e-4, now);
        env.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.012, safeDuration * 0.25));
        env.gain.exponentialRampToValueAtTime(1e-4, now + safeDuration);
        osc.connect(env);
        this.activeVoiceCount += 1;
        osc.onended = () => this._finishVoice([osc, env, panner]);
        osc.start(now);
        osc.stop(now + safeDuration + 0.025);
        return true;
      } catch {
        return false;
      }
    }
    playNoise({ duration = 0.12, cutoff = 900, gain = 0.06, pan = 0 } = {}) {
      if (this.muted || !this.unlocked || !this.ctx || this.ctx.state !== "running" || !this.sfxGain || !this.noiseBuffer || this.activeVoiceCount >= MAX_ACTIVE_VOICES) {
        return false;
      }
      try {
        const now = this.ctx.currentTime;
        const safeDuration = clamp(Number.isFinite(duration) ? duration : 0.12, 0.025, 1);
        const source = this.ctx.createBufferSource();
        const filter = this.ctx.createBiquadFilter();
        const env = this.ctx.createGain();
        const panner = this._connectVoice(env, pan);
        source.buffer = this.noiseBuffer;
        filter.type = "lowpass";
        filter.frequency.value = clamp(cutoff, 80, 12e3);
        filter.Q.value = 0.45;
        env.gain.setValueAtTime(1e-4, now);
        env.gain.exponentialRampToValueAtTime(
          Math.max(1e-4, clamp(gain, 0, 0.8)),
          now + Math.min(0.01, safeDuration * 0.25)
        );
        env.gain.exponentialRampToValueAtTime(1e-4, now + safeDuration);
        source.connect(filter);
        filter.connect(env);
        this.activeVoiceCount += 1;
        source.onended = () => this._finishVoice([source, filter, env, panner]);
        source.start(now);
        source.stop(now + safeDuration + 0.025);
        return true;
      } catch {
        return false;
      }
    }
  };

  // src/audio/sfx.js
  var EVENT_COOLDOWNS = Object.freeze({
    footstep: 0.12,
    prismRotated: 0.08,
    receptorCharged: 0.18,
    bridgeBloomed: 0.2,
    empPlayer: 0.32,
    empPylon: 0.5,
    empRecover: 0.28,
    sporeWarning: 0.38,
    sporeEruption: 0.4,
    suspicion: 0.42,
    alert: 0.48,
    capture: 0.8,
    checkpoint: 0.8,
    portalOpened: 0.9,
    levelComplete: 1.2,
    menuTransition: 0.1,
    muteToggle: 0.1
  });
  function clamp2(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  var SfxController = class {
    constructor(audioEngine) {
      this.audioEngine = audioEngine ?? null;
      this.cooldowns = /* @__PURE__ */ new Map();
      this._handledThisFrame = /* @__PURE__ */ new Set();
      this.stepVariation = 0;
    }
    update(dt) {
      if (typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
        return;
      }
      for (const [kind, remaining] of this.cooldowns) {
        const next = Math.max(0, remaining - dt);
        if (next === 0) {
          this.cooldowns.delete(kind);
        } else {
          this.cooldowns.set(kind, next);
        }
      }
    }
    setScene(scene, levelId) {
      this.audioEngine?.setScene(scene, levelId);
    }
    _panFor(event, worldState) {
      if (!Number.isFinite(event?.x) || !Number.isFinite(worldState?.player?.x)) {
        return 0;
      }
      const worldWidth = worldState.tilemap?.width ?? 960;
      return clamp2((event.x - worldState.player.x) / Math.max(160, worldWidth * 0.42), -1, 1);
    }
    _playLimited(kind, worldEvent, worldState) {
      const delay = EVENT_COOLDOWNS[kind] ?? 0;
      if (!this.audioEngine || this.cooldowns.has(kind)) {
        return false;
      }
      this.cooldowns.set(kind, delay);
      const pan = this._panFor(worldEvent, worldState);
      const tone = (options) => this.audioEngine.playTone({ ...options, pan });
      const noise = (options) => this.audioEngine.playNoise({ ...options, pan });
      switch (kind) {
        case "footstep": {
          const sneaking = Boolean(worldEvent.sneaking);
          const freq = sneaking ? 118 : 138 + this.stepVariation % 2 * 14;
          this.stepVariation += 1;
          noise({ duration: sneaking ? 0.055 : 0.075, cutoff: sneaking ? 420 : 720, gain: sneaking ? 0.11 : 0.16 });
          return tone({ freq, endFreq: freq * 0.72, duration: 0.085, type: "triangle", gain: sneaking ? 0.12 : 0.18 });
        }
        case "prismRotated": {
          const freq = worldEvent.direction < 0 ? 710 : 860;
          tone({ freq, endFreq: freq * 1.12, duration: 0.1, type: "sine", gain: 0.26 });
          return tone({ freq: freq * 1.5, endFreq: freq * 1.25, duration: 0.085, type: "triangle", gain: 0.13 });
        }
        case "receptorCharged":
          return tone({ freq: 490, endFreq: 790, duration: 0.24, type: "sine", gain: 0.28 });
        case "bridgeBloomed":
          tone({ freq: 220, endFreq: 330, duration: 0.34, type: "sine", gain: 0.24 });
          return tone({ freq: 440, endFreq: 660, duration: 0.28, type: "sine", gain: 0.16 });
        case "empPlayer":
          return tone({ freq: 620, endFreq: 145, duration: 0.32, type: "sawtooth", gain: 0.34 });
        case "empPylon":
          return tone({ freq: 430, endFreq: 82, duration: 0.36, type: "triangle", gain: 0.34 });
        case "empRecover":
          return tone({ freq: 280, endFreq: 520, duration: 0.2, type: "sine", gain: 0.22 });
        case "sporeWarning":
          return tone({ freq: 185, endFreq: 265, duration: 0.22, type: "triangle", gain: 0.25 });
        case "sporeEruption":
          noise({ duration: 0.24, cutoff: 1200, gain: 0.2 });
          return tone({ freq: 340, endFreq: 105, duration: 0.28, type: "sawtooth", gain: 0.28 });
        case "suspicion":
          return tone({ freq: 330, endFreq: 435, duration: 0.16, type: "triangle", gain: 0.22 });
        case "alert":
          return tone({ freq: 500, endFreq: 690, duration: 0.22, type: "sawtooth", gain: 0.28 });
        case "capture":
          return tone({ freq: 290, endFreq: 95, duration: 0.38, type: "sawtooth", gain: 0.36 });
        case "checkpoint":
          tone({ freq: 460, endFreq: 690, duration: 0.22, type: "sine", gain: 0.26 });
          return tone({ freq: 690, endFreq: 920, duration: 0.22, type: "sine", gain: 0.2 });
        case "portalOpened":
          tone({ freq: 255, endFreq: 510, duration: 0.42, type: "sine", gain: 0.26 });
          return tone({ freq: 510, endFreq: 765, duration: 0.36, type: "triangle", gain: 0.18 });
        case "levelComplete":
          tone({ freq: 392, endFreq: 392, duration: 0.42, type: "sine", gain: 0.28 });
          tone({ freq: 523, endFreq: 523, duration: 0.42, type: "sine", gain: 0.24 });
          return tone({ freq: 784, endFreq: 784, duration: 0.5, type: "sine", gain: 0.2 });
        case "menuTransition":
          return tone({ freq: 570, endFreq: 680, duration: 0.085, type: "sine", gain: 0.16 });
        case "muteToggle":
          return tone({ freq: 740, endFreq: 540, duration: 0.09, type: "sine", gain: 0.14 });
        default:
          this.cooldowns.delete(kind);
          return false;
      }
    }
    processEvents(events = [], worldState = null) {
      if (!Array.isArray(events)) {
        return 0;
      }
      let played = 0;
      this._handledThisFrame.clear();
      for (let i = 0; i < events.length; i += 1) {
        const event = events[i];
        if (!event || typeof event.type !== "string") {
          continue;
        }
        const kind = event.type;
        if (!Object.prototype.hasOwnProperty.call(EVENT_COOLDOWNS, kind)) {
          continue;
        }
        if (this._handledThisFrame.has(kind)) {
          continue;
        }
        this._handledThisFrame.add(kind);
        if (this._playLimited(kind, event, worldState)) {
          played += 1;
        }
      }
      return played;
    }
  };

  // src/config.js
  var CANVAS_WIDTH = 960;
  var CANVAS_HEIGHT = 576;
  var TILE_SIZE = 32;
  var GRID_COLS = 30;
  var GRID_ROWS = 18;
  var FIXED_DT = 1 / 60;
  var MAX_FRAME_DELTA = 0.1;
  var LEVEL_COUNT = 6;
  var MAX_BEAM_BOUNCES = 16;
  var SAVE_STORAGE_KEY = "mycelium_periscope_save_v1";
  var PLAYER_CONFIG = Object.freeze({
    radius: 10,
    speedNormal: 135,
    speedSneak: 68,
    acceleration: 1400,
    deceleration: 1600,
    turnSpeed: 16,
    walkCycleRate: 9.5,
    sneakCycleRate: 5.5,
    lanternRadiusDim: 48,
    lanternRadiusBright: 104
  });
  var PRISM_CONFIG = Object.freeze({
    radius: 11,
    interactRadius: 46,
    rotateCooldown: 0.14,
    visualTurnSpeed: 16,
    stepIndices: 2
    // 2 * 45deg = exact 90-degree rotation step
  });
  var OPTICS_CONFIG = Object.freeze({
    maxBounces: MAX_BEAM_BOUNCES,
    maxRayLength: 1400,
    maxSegments: 64,
    entityHitRadius: 11
  });
  var RECEPTOR_CONFIG = Object.freeze({
    radius: 11,
    chargeTime: 0.35,
    latchedChargeTime: 0.85,
    decayTime: 0.25
  });
  var HYPHAE_CONFIG = Object.freeze({
    revealSpeed: 2.8,
    fadeSpeed: 2.4,
    activeThreshold: 0.42,
    retractBufferSec: 0.75
  });
  var SENTRY_CONFIG = Object.freeze({
    radius: 11,
    defaultSpeed: 64,
    defaultFovDeg: 65,
    defaultViewRange: 190,
    defaultDetectTime: 1.4,
    defaultWaitSec: 0.6,
    turnSpeed: 5.5,
    investigateSpeedFactor: 1.1,
    investigateHoldSec: 2.2,
    visionRayCount: 18,
    walkCycleRate: 7.5
  });
  var STEALTH_CONFIG = Object.freeze({
    sneakRangeMultiplier: 0.72,
    sneakRateMultiplier: 0.55,
    lanternBrightRangeMultiplier: 1.25,
    lanternBrightRateMultiplier: 1.45,
    peripheralAngleFactor: 0.85,
    decayRate: 0.45,
    suspicionThreshold: 0.25,
    alertThreshold: 0.65,
    alertSpeedFactor: 1.32,
    captureDistance: 18,
    alertPulseRate: 6.5
  });
  var EMP_CONFIG = Object.freeze({
    playerCooldownSec: 8,
    playerPulseRadius: 155,
    playerSentryDisableSec: 4,
    playerPrismLockSec: 0,
    pulseExpandSpeed: 420,
    pulseFadeSec: 0.42,
    defaultCycleSec: 8,
    defaultWarningSec: 1.5,
    defaultPylonRadius: 180,
    defaultPrismLockSec: 4,
    defaultPylonSentryDisableSec: 0
  });
  var SPORE_TRAP_CONFIG = Object.freeze({
    defaultTriggerRadius: 56,
    defaultInnerRadius: 22,
    defaultEffectRadius: 68,
    defaultWarningSec: 0.9,
    defaultActiveSec: 3,
    defaultCooldownSec: 3.5,
    defaultEmpDisableSec: 4.5,
    defaultSentryAlertRadius: 170,
    defaultSpeedPenaltyMultiplier: 0.62,
    defaultLanternVisibilityScale: 0.65,
    effectLingerSec: 0.45,
    exposureFillRate: 0.65,
    exposureDecayRate: 0.55,
    sneakSpeedThreshold: 76
  });
  var GAME_STATES = Object.freeze({
    TITLE: "TITLE",
    LEVEL_SELECT: "LEVEL_SELECT",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    CHAMBER_CLEAR: "CHAMBER_CLEAR",
    FAIL: "FAIL",
    WIN: "WIN"
  });
  var TILE_TYPES = Object.freeze({
    FLOOR: ".",
    WALL: "#",
    PILLAR: "O",
    CHASM: "~",
    SHIELDED_FLOOR: "=",
    CHECKPOINT: "K"
  });
  var WAVELENGTHS = Object.freeze({
    CYAN: "cyan",
    AMBER: "amber",
    MAGENTA: "magenta"
  });
  var KEY_BINDINGS = Object.freeze({
    MOVE_UP: ["KeyW", "ArrowUp"],
    MOVE_DOWN: ["KeyS", "ArrowDown"],
    MOVE_LEFT: ["KeyA", "ArrowLeft"],
    MOVE_RIGHT: ["KeyD", "ArrowRight"],
    SNEAK: ["ShiftLeft", "ShiftRight"],
    ROTATE_CW: ["KeyE", "Space"],
    ROTATE_CCW: ["KeyQ", "Backspace"],
    PEEK: ["Tab", "KeyC"],
    LANTERN: ["KeyF"],
    EMP_PULSE: ["KeyX"],
    CONFIRM: ["Enter", "Space"],
    PAUSE: ["Escape", "KeyP"],
    RESTART: ["KeyR"],
    MUTE: ["KeyM"],
    HIGH_CONTRAST: ["KeyH"]
  });
  var GAME_CONFIG = Object.freeze({
    title: "Mycelium Periscope",
    canvasWidth: CANVAS_WIDTH,
    canvasHeight: CANVAS_HEIGHT,
    tileSize: TILE_SIZE,
    gridCols: GRID_COLS,
    gridRows: GRID_ROWS,
    fixedDt: FIXED_DT,
    maxFrameDelta: MAX_FRAME_DELTA,
    levelCount: LEVEL_COUNT,
    maxBeamBounces: MAX_BEAM_BOUNCES,
    saveStorageKey: SAVE_STORAGE_KEY
  });

  // src/core/engine.js
  var DEFAULT_MAX_SUBSTEPS = 6;
  var Engine = class {
    constructor({
      canvas = null,
      ctx = null,
      stateMachine = null,
      input = null,
      fixedDt = FIXED_DT,
      maxDelta = MAX_FRAME_DELTA,
      maxSubsteps = DEFAULT_MAX_SUBSTEPS,
      onError = null
    } = {}) {
      this.canvas = canvas;
      this.ctx = ctx;
      this.stateMachine = stateMachine;
      this.input = input;
      if (typeof fixedDt !== "number" || !Number.isFinite(fixedDt) || fixedDt <= 0) {
        throw new RangeError(`Engine fixedDt must be a finite number > 0 (received ${fixedDt}).`);
      }
      if (typeof maxDelta !== "number" || !Number.isFinite(maxDelta) || maxDelta < 0) {
        throw new RangeError(`Engine maxDelta must be a finite number >= 0 (received ${maxDelta}).`);
      }
      if (typeof maxSubsteps !== "number" || !Number.isInteger(maxSubsteps) || maxSubsteps < 1) {
        throw new RangeError(`Engine maxSubsteps must be an integer >= 1 (received ${maxSubsteps}).`);
      }
      this.fixedDt = fixedDt;
      this.maxDelta = maxDelta;
      this.maxSubsteps = maxSubsteps;
      this.onError = typeof onError === "function" ? onError : null;
      this.initialized = false;
      this.running = false;
      this.paused = false;
      this._rafId = null;
      this._lastTimestamp = null;
      this._accumulator = 0;
      this._hidden = false;
      this._visibilityAttached = false;
      this._boundTick = (timestamp) => this._tick(timestamp);
      this._boundVisibilityChange = () => this._handleVisibilityChange();
    }
    init() {
      if (this.initialized) {
        return true;
      }
      if (this.canvas && !this.ctx) {
        this.canvas.width = CANVAS_WIDTH;
        this.canvas.height = CANVAS_HEIGHT;
        const context = this.canvas.getContext("2d");
        if (!context) {
          throw new Error("Engine initialization failed: unable to acquire 2D context.");
        }
        this.ctx = context;
      }
      if (!this.stateMachine) {
        throw new Error("Engine initialization failed: stateMachine is required.");
      }
      if (this.input && typeof this.input.attach === "function") {
        const target = typeof window !== "undefined" ? window : null;
        this.input.attach(target, this.canvas);
      }
      this._attachVisibilityListener();
      this.initialized = true;
      return true;
    }
    start() {
      if (this.running) {
        return false;
      }
      if (!this.initialized) {
        this.init();
      }
      this.running = true;
      this.paused = false;
      this._accumulator = 0;
      this._lastTimestamp = null;
      this._hidden = typeof document !== "undefined" ? Boolean(document.hidden) : false;
      this._scheduleNextFrame();
      return true;
    }
    pause() {
      if (!this.running || this.paused) {
        return false;
      }
      this.paused = true;
      this._accumulator = 0;
      this._lastTimestamp = null;
      if (this.input && typeof this.input.clear === "function") {
        this.input.clear();
      }
      return true;
    }
    resume() {
      if (!this.running || !this.paused) {
        return false;
      }
      this.paused = false;
      this._accumulator = 0;
      this._lastTimestamp = null;
      return true;
    }
    stop() {
      if (this._rafId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(this._rafId);
      }
      this._rafId = null;
      this.running = false;
      this.paused = false;
      this._accumulator = 0;
      this._lastTimestamp = null;
      if (this.input && typeof this.input.clear === "function") {
        this.input.clear();
      }
      return true;
    }
    destroy() {
      this.stop();
      if (this.input && typeof this.input.detach === "function") {
        this.input.detach();
      }
      this._detachVisibilityListener();
      this.initialized = false;
    }
    /**
     * Advances one frame using the fixed-timestep accumulator and renders once.
     * Exposed publicly so timing behavior can also be verified deterministically without rAF.
     */
    stepFrame(timestamp) {
      if (!this.running) {
        return 0;
      }
      let stepsExecuted = 0;
      if (this._lastTimestamp === null) {
        this._lastTimestamp = timestamp;
      } else {
        let rawDt = (timestamp - this._lastTimestamp) / 1e3;
        this._lastTimestamp = timestamp;
        if (!Number.isFinite(rawDt) || rawDt < 0) {
          rawDt = 0;
        }
        if (!this.paused && !this._hidden) {
          const clampedDt = rawDt > this.maxDelta ? this.maxDelta : rawDt;
          this._accumulator += clampedDt;
          while (this.running && !this.paused && !this._hidden && this._accumulator >= this.fixedDt && stepsExecuted < this.maxSubsteps) {
            this.stateMachine.update(this.fixedDt);
            if (this.input && typeof this.input.endStep === "function") {
              this.input.endStep();
            }
            this._accumulator -= this.fixedDt;
            stepsExecuted += 1;
          }
          if (stepsExecuted >= this.maxSubsteps && this._accumulator > this.fixedDt) {
            this._accumulator = 0;
          }
        }
      }
      if (this.running && this.ctx) {
        const alpha = this._accumulator / this.fixedDt;
        this.stateMachine.render(this.ctx, alpha);
      }
      return stepsExecuted;
    }
    _scheduleNextFrame() {
      if (!this.running || this._rafId !== null) {
        return;
      }
      if (typeof requestAnimationFrame === "function") {
        this._rafId = requestAnimationFrame(this._boundTick);
      }
    }
    _tick(timestamp) {
      this._rafId = null;
      if (!this.running) {
        return;
      }
      try {
        this.stepFrame(timestamp);
      } catch (error) {
        console.error("Unhandled runtime error in Engine loop:", error);
        this.stop();
        if (this.onError) {
          this.onError(error);
        }
        return;
      }
      if (this.running) {
        this._scheduleNextFrame();
      }
    }
    _attachVisibilityListener() {
      if (this._visibilityAttached || typeof document === "undefined" || typeof document.addEventListener !== "function") {
        return;
      }
      document.addEventListener("visibilitychange", this._boundVisibilityChange);
      this._visibilityAttached = true;
    }
    _detachVisibilityListener() {
      if (!this._visibilityAttached || typeof document === "undefined" || typeof document.removeEventListener !== "function") {
        return;
      }
      document.removeEventListener("visibilitychange", this._boundVisibilityChange);
      this._visibilityAttached = false;
    }
    _handleVisibilityChange() {
      if (typeof document === "undefined") {
        return;
      }
      if (document.hidden) {
        this._hidden = true;
        this._accumulator = 0;
        this._lastTimestamp = null;
        if (this.input && typeof this.input.clear === "function") {
          this.input.clear();
        }
      } else {
        this._hidden = false;
        this._accumulator = 0;
        this._lastTimestamp = null;
      }
    }
  };

  // src/core/input.js
  var PREVENT_DEFAULT_CODES = /* @__PURE__ */ new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
    "Tab",
    "Backspace"
  ]);
  var InputManager = class {
    constructor(bindings = KEY_BINDINGS) {
      this.bindings = bindings;
      this.attached = false;
      this._target = null;
      this._focusElement = null;
      this._rawKeyListener = null;
      this._rawPointerListener = null;
      this._downCodes = /* @__PURE__ */ new Set();
      this._pressedCodes = /* @__PURE__ */ new Set();
      this._releasedCodes = /* @__PURE__ */ new Set();
      this._moveVector = { x: 0, y: 0 };
      this.pointer = {
        x: CANVAS_WIDTH * 0.5,
        y: CANVAS_HEIGHT * 0.5,
        inside: false,
        leftDown: false,
        rightDown: false,
        leftClicked: false,
        rightClicked: false
      };
      this._onKeyDown = (event) => this._handleKeyDown(event);
      this._onKeyUp = (event) => this._handleKeyUp(event);
      this._onMouseMove = (event) => this._handlePointerEvent("move", event);
      this._onMouseDown = (event) => this._handlePointerEvent("down", event);
      this._onMouseUp = (event) => this._handlePointerEvent("up", event);
      this._onMouseLeave = () => this._handlePointerLeave();
      this._onContextMenu = (event) => {
        if (typeof event.preventDefault === "function") {
          event.preventDefault();
        }
      };
      this._onBlur = () => this.clear();
    }
    attach(target = typeof window !== "undefined" ? window : null, focusElement = null) {
      if (this.attached || !target || typeof target.addEventListener !== "function") {
        return false;
      }
      this._target = target;
      this._focusElement = focusElement;
      this._target.addEventListener("keydown", this._onKeyDown);
      this._target.addEventListener("keyup", this._onKeyUp);
      this._target.addEventListener("mouseup", this._onMouseUp);
      this._target.addEventListener("blur", this._onBlur);
      if (this._focusElement && typeof this._focusElement.addEventListener === "function") {
        this._focusElement.addEventListener("mousemove", this._onMouseMove);
        this._focusElement.addEventListener("mousedown", this._onMouseDown);
        this._focusElement.addEventListener("mouseleave", this._onMouseLeave);
        this._focusElement.addEventListener("contextmenu", this._onContextMenu);
      }
      this.attached = true;
      return true;
    }
    detach() {
      if (!this.attached || !this._target) {
        return false;
      }
      if (typeof this._target.removeEventListener === "function") {
        this._target.removeEventListener("keydown", this._onKeyDown);
        this._target.removeEventListener("keyup", this._onKeyUp);
        this._target.removeEventListener("mouseup", this._onMouseUp);
        this._target.removeEventListener("blur", this._onBlur);
      }
      if (this._focusElement && typeof this._focusElement.removeEventListener === "function") {
        this._focusElement.removeEventListener("mousemove", this._onMouseMove);
        this._focusElement.removeEventListener("mousedown", this._onMouseDown);
        this._focusElement.removeEventListener("mouseleave", this._onMouseLeave);
        this._focusElement.removeEventListener("contextmenu", this._onContextMenu);
      }
      this._target = null;
      this._focusElement = null;
      this.attached = false;
      this.clear();
      return true;
    }
    setRawKeyListener(listener) {
      this._rawKeyListener = typeof listener === "function" ? listener : null;
    }
    setRawPointerListener(listener) {
      this._rawPointerListener = typeof listener === "function" ? listener : null;
    }
    clear() {
      this._downCodes.clear();
      this._pressedCodes.clear();
      this._releasedCodes.clear();
      this._moveVector.x = 0;
      this._moveVector.y = 0;
      this.pointer.leftDown = false;
      this.pointer.rightDown = false;
      this.pointer.leftClicked = false;
      this.pointer.rightClicked = false;
    }
    endStep() {
      this._pressedCodes.clear();
      this._releasedCodes.clear();
      this.pointer.leftClicked = false;
      this.pointer.rightClicked = false;
    }
    _clientToCanvas(event) {
      const el = this._focusElement;
      if (!el || typeof el.getBoundingClientRect !== "function") {
        return {
          x: Number.isFinite(event?.offsetX) ? event.offsetX : this.pointer.x,
          y: Number.isFinite(event?.offsetY) ? event.offsetY : this.pointer.y
        };
      }
      const rect = el.getBoundingClientRect();
      const w = rect.width > 0 ? rect.width : CANVAS_WIDTH;
      const h = rect.height > 0 ? rect.height : CANVAS_HEIGHT;
      const x = Math.max(0, Math.min(CANVAS_WIDTH, (event.clientX - rect.left) * CANVAS_WIDTH / w));
      const y = Math.max(0, Math.min(CANVAS_HEIGHT, (event.clientY - rect.top) * CANVAS_HEIGHT / h));
      return { x, y };
    }
    _handlePointerLeave() {
      this.pointer.inside = false;
      this.pointer.leftDown = false;
      this.pointer.rightDown = false;
      if (this._rawPointerListener) {
        this._rawPointerListener({
          type: "leave",
          x: this.pointer.x,
          y: this.pointer.y,
          button: -1
        });
      }
    }
    _handlePointerEvent(type, event) {
      if (!event) {
        return;
      }
      const coords = this._clientToCanvas(event);
      this.pointer.x = coords.x;
      this.pointer.y = coords.y;
      this.pointer.inside = true;
      const button = typeof event.button === "number" ? event.button : 0;
      if (type === "down") {
        if (this._focusElement && typeof document !== "undefined" && document.activeElement !== this._focusElement) {
          if (typeof this._focusElement.focus === "function") {
            this._focusElement.focus();
          }
        }
        if (button === 0) {
          this.pointer.leftDown = true;
          this.pointer.leftClicked = true;
        } else if (button === 2) {
          this.pointer.rightDown = true;
          this.pointer.rightClicked = true;
        }
      } else if (type === "up") {
        if (button === 0) {
          this.pointer.leftDown = false;
        } else if (button === 2) {
          this.pointer.rightDown = false;
        }
      }
      if (this._rawPointerListener) {
        this._rawPointerListener({
          type,
          x: coords.x,
          y: coords.y,
          button,
          originalEvent: event
        });
      }
    }
    _shouldPreventDefault(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return false;
      }
      return PREVENT_DEFAULT_CODES.has(event.code);
    }
    _handleKeyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (this._focusElement && typeof document !== "undefined" && document.activeElement !== this._focusElement) {
        if (typeof this._focusElement.focus === "function") {
          this._focusElement.focus();
        }
      }
      if (this._shouldPreventDefault(event) && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      const code = event.code;
      if (!event.repeat && !this._downCodes.has(code)) {
        this._pressedCodes.add(code);
      }
      this._downCodes.add(code);
      if (this._rawKeyListener) {
        this._rawKeyListener(event);
      }
    }
    _handleKeyUp(event) {
      const code = event.code;
      if (this._downCodes.has(code)) {
        this._downCodes.delete(code);
        this._releasedCodes.add(code);
      }
    }
    getPointer() {
      return this.pointer;
    }
    isLeftDown() {
      return this.pointer.leftDown;
    }
    isRightDown() {
      return this.pointer.rightDown;
    }
    wasLeftClicked() {
      return this.pointer.leftClicked;
    }
    wasRightClicked() {
      return this.pointer.rightClicked;
    }
    isDown(action) {
      const codes = this.bindings[action];
      if (!codes) {
        return false;
      }
      for (let i = 0; i < codes.length; i += 1) {
        if (this._downCodes.has(codes[i])) {
          return true;
        }
      }
      return false;
    }
    wasPressed(action) {
      const codes = this.bindings[action];
      if (!codes) {
        return false;
      }
      for (let i = 0; i < codes.length; i += 1) {
        if (this._pressedCodes.has(codes[i])) {
          return true;
        }
      }
      return false;
    }
    wasReleased(action) {
      const codes = this.bindings[action];
      if (!codes) {
        return false;
      }
      for (let i = 0; i < codes.length; i += 1) {
        if (this._releasedCodes.has(codes[i])) {
          return true;
        }
      }
      return false;
    }
    /**
     * Returns a reused normalized 2D movement vector (zero allocation).
     */
    getMoveVector() {
      let x = 0;
      let y = 0;
      if (this.isDown("MOVE_LEFT")) x -= 1;
      if (this.isDown("MOVE_RIGHT")) x += 1;
      if (this.isDown("MOVE_UP")) y -= 1;
      if (this.isDown("MOVE_DOWN")) y += 1;
      if (x !== 0 && y !== 0) {
        const invSqrt2 = Math.SQRT1_2;
        x *= invSqrt2;
        y *= invSqrt2;
      }
      this._moveVector.x = x;
      this._moveVector.y = y;
      return this._moveVector;
    }
  };

  // src/core/stateMachine.js
  var VALID_STATES = new Set(Object.values(GAME_STATES));
  var ALLOWED_STATE_TRANSITIONS = Object.freeze({
    [GAME_STATES.TITLE]: /* @__PURE__ */ new Set([GAME_STATES.LEVEL_SELECT, GAME_STATES.PLAYING]),
    [GAME_STATES.LEVEL_SELECT]: /* @__PURE__ */ new Set([GAME_STATES.TITLE, GAME_STATES.PLAYING]),
    [GAME_STATES.PLAYING]: /* @__PURE__ */ new Set([
      GAME_STATES.PAUSED,
      GAME_STATES.CHAMBER_CLEAR,
      GAME_STATES.FAIL,
      GAME_STATES.WIN,
      GAME_STATES.TITLE
    ]),
    [GAME_STATES.PAUSED]: /* @__PURE__ */ new Set([
      GAME_STATES.PLAYING,
      GAME_STATES.TITLE,
      GAME_STATES.LEVEL_SELECT
    ]),
    [GAME_STATES.CHAMBER_CLEAR]: /* @__PURE__ */ new Set([
      GAME_STATES.PLAYING,
      GAME_STATES.WIN,
      GAME_STATES.TITLE,
      GAME_STATES.LEVEL_SELECT
    ]),
    [GAME_STATES.FAIL]: /* @__PURE__ */ new Set([
      GAME_STATES.PLAYING,
      GAME_STATES.TITLE,
      GAME_STATES.LEVEL_SELECT
    ]),
    [GAME_STATES.WIN]: /* @__PURE__ */ new Set([GAME_STATES.TITLE, GAME_STATES.LEVEL_SELECT])
  });
  var StateMachine = class {
    constructor(initialState = GAME_STATES.TITLE, { onTransition = null } = {}) {
      if (!VALID_STATES.has(initialState)) {
        throw new Error(`Invalid initial state: ${String(initialState)}`);
      }
      this.currentState = initialState;
      this.previousState = null;
      this.states = /* @__PURE__ */ new Map();
      this.onTransition = typeof onTransition === "function" ? onTransition : null;
      this._isTransitioning = false;
    }
    register(name, handler) {
      if (!VALID_STATES.has(name)) {
        throw new Error(`Cannot register unknown game state: ${String(name)}`);
      }
      this.states.set(name, handler ?? {});
    }
    canTransition(nextState) {
      if (!VALID_STATES.has(nextState) || !this.states.has(nextState)) {
        return false;
      }
      if (nextState === this.currentState) {
        return false;
      }
      const allowed = ALLOWED_STATE_TRANSITIONS[this.currentState];
      return Boolean(allowed && allowed.has(nextState));
    }
    transition(nextState, payload = null, { force = false } = {}) {
      if (this._isTransitioning) {
        console.warn(`Ignored nested transition to "${String(nextState)}" while transitioning.`);
        return false;
      }
      if (!VALID_STATES.has(nextState)) {
        console.warn(`Invalid game state "${String(nextState)}".`);
        return false;
      }
      if (!this.states.has(nextState)) {
        console.warn(`State "${String(nextState)}" has no registered handler.`);
        return false;
      }
      if (!force && !this.canTransition(nextState)) {
        if (nextState !== this.currentState) {
          console.warn(`Disallowed state transition: ${this.currentState} -> ${nextState}`);
        }
        return false;
      }
      const prevState = this.currentState;
      const prevHandler = this.states.get(prevState);
      const nextHandler = this.states.get(nextState);
      this._isTransitioning = true;
      try {
        if (prevHandler && typeof prevHandler.exit === "function") {
          prevHandler.exit(nextState, payload);
        }
        this.previousState = prevState;
        this.currentState = nextState;
        if (nextHandler && typeof nextHandler.enter === "function") {
          nextHandler.enter(prevState, payload);
        }
      } finally {
        this._isTransitioning = false;
      }
      if (this.onTransition) {
        this.onTransition(nextState, prevState, payload);
      }
      return true;
    }
    handleKeyDown(event) {
      const handler = this.states.get(this.currentState);
      if (handler && typeof handler.handleKeyDown === "function") {
        return handler.handleKeyDown(event);
      }
      return false;
    }
    handlePointer(event) {
      const handler = this.states.get(this.currentState);
      if (handler && typeof handler.handlePointer === "function") {
        return handler.handlePointer(event);
      }
      return false;
    }
    update(dt) {
      const handler = this.states.get(this.currentState);
      if (handler && typeof handler.update === "function") {
        handler.update(dt);
      }
    }
    render(ctx, alpha = 1) {
      const handler = this.states.get(this.currentState);
      if (handler && typeof handler.render === "function") {
        handler.render(ctx, alpha);
      }
    }
  };

  // src/entities/empPylon.js
  var EMP_PYLON_MODES = Object.freeze({
    CYCLE: "cycle",
    PROXIMITY: "proximity",
    RECEPTOR: "receptor"
  });
  function createEmpPylon({
    id,
    col = 0,
    row = 0,
    x = null,
    y = null,
    active = true,
    mode = EMP_PYLON_MODES.CYCLE,
    cycleSec = EMP_CONFIG.defaultCycleSec,
    phaseOffsetSec = 0,
    warningSec = EMP_CONFIG.defaultWarningSec,
    radius = EMP_CONFIG.defaultPylonRadius,
    lockSec = EMP_CONFIG.defaultPrismLockSec,
    sentryDisableSec = EMP_CONFIG.defaultPylonSentryDisableSec,
    triggerRadius = null,
    cooldownSec = EMP_CONFIG.defaultCycleSec,
    requiredReceptors = [],
    disruptsUnlatchedBeams = false,
    respectsShielding = true
  } = {}) {
    const safeCycle = typeof cycleSec === "number" && Number.isFinite(cycleSec) && cycleSec > 0 ? cycleSec : EMP_CONFIG.defaultCycleSec;
    const safeWarning = typeof warningSec === "number" && Number.isFinite(warningSec) && warningSec >= 0 ? Math.min(warningSec, safeCycle * 0.9) : EMP_CONFIG.defaultWarningSec;
    const safeRadius = typeof radius === "number" && Number.isFinite(radius) && radius > 0 ? radius : EMP_CONFIG.defaultPylonRadius;
    const safeOffset = typeof phaseOffsetSec === "number" && Number.isFinite(phaseOffsetSec) ? (phaseOffsetSec % safeCycle + safeCycle) % safeCycle : 0;
    const px = typeof x === "number" && Number.isFinite(x) ? x : (col + 0.5) * TILE_SIZE;
    const py = typeof y === "number" && Number.isFinite(y) ? y : (row + 0.5) * TILE_SIZE;
    const normalizedMode = mode === EMP_PYLON_MODES.PROXIMITY || mode === EMP_PYLON_MODES.RECEPTOR ? mode : EMP_PYLON_MODES.CYCLE;
    return {
      id: id ?? `emp_${col}_${row}`,
      col,
      row,
      x: px,
      y: py,
      radius: safeRadius,
      bodyRadius: 12,
      active: Boolean(active),
      mode: normalizedMode,
      cycleSec: safeCycle,
      phaseOffsetSec: safeOffset,
      warningSec: safeWarning,
      lockSec: typeof lockSec === "number" && lockSec >= 0 ? lockSec : EMP_CONFIG.defaultPrismLockSec,
      sentryDisableSec: typeof sentryDisableSec === "number" && sentryDisableSec >= 0 ? sentryDisableSec : 0,
      triggerRadius: typeof triggerRadius === "number" && triggerRadius > 0 ? triggerRadius : safeRadius * 0.75,
      cooldownSec: typeof cooldownSec === "number" && cooldownSec > 0 ? cooldownSec : safeCycle,
      requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
      disruptsUnlatchedBeams: Boolean(disruptsUnlatchedBeams),
      respectsShielding: respectsShielding !== false,
      timer: normalizedMode === EMP_PYLON_MODES.CYCLE ? safeOffset : 0,
      warningTimer: 0,
      isWarning: false,
      warningProgress: 0,
      shockwaveRadius: 0,
      shockwaveAlpha: 0,
      pulseCount: 0,
      animationTime: 0
    };
  }

  // src/entities/hyphaeBridge.js
  var HYPHAE_KINDS = Object.freeze({
    BRIDGE: "bridge",
    CORRIDOR: "corridor"
  });
  function createHyphaeBridge({
    id,
    kind = HYPHAE_KINDS.BRIDGE,
    tiles = [],
    requiredReceptors = [],
    gateMode = "all",
    retractBufferSec = HYPHAE_CONFIG.retractBufferSec
  } = {}) {
    const safeKind = kind === HYPHAE_KINDS.CORRIDOR ? HYPHAE_KINDS.CORRIDOR : HYPHAE_KINDS.BRIDGE;
    return {
      id: id ?? `hyphae_${safeKind}`,
      kind: safeKind,
      tiles: Array.isArray(tiles) ? tiles.map((t) => ({ col: t.col, row: t.row })) : [],
      requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
      gateMode: gateMode === "any" ? "any" : "all",
      retractBufferSec: typeof retractBufferSec === "number" && Number.isFinite(retractBufferSec) && retractBufferSec >= 0 ? retractBufferSec : HYPHAE_CONFIG.retractBufferSec,
      powered: false,
      active: false,
      revealProgress: 0,
      retractWarningTimer: 0,
      isFlickering: false,
      justActivated: false,
      pulsePhase: 0
    };
  }
  function areReceptorsSatisfied(requiredReceptors = [], receptors = [], gateMode = "all") {
    if (!Array.isArray(requiredReceptors) || requiredReceptors.length === 0) {
      return false;
    }
    if (!Array.isArray(receptors) || receptors.length === 0) {
      return false;
    }
    let matchedCount = 0;
    for (let i = 0; i < requiredReceptors.length; i += 1) {
      const reqId = requiredReceptors[i];
      let isActive = false;
      for (let j = 0; j < receptors.length; j += 1) {
        if (receptors[j]?.id === reqId && receptors[j].active) {
          isActive = true;
          break;
        }
      }
      if (gateMode === "any" && isActive) {
        return true;
      }
      if (gateMode !== "any" && !isActive) {
        return false;
      }
      if (isActive) {
        matchedCount += 1;
      }
    }
    return gateMode === "any" ? matchedCount > 0 : matchedCount === requiredReceptors.length;
  }
  function isPlayerOnHyphae(player, bridge, tileSize = TILE_SIZE) {
    if (!player || !bridge || !Array.isArray(bridge.tiles) || bridge.tiles.length === 0) {
      return false;
    }
    const r = player.radius ?? 10;
    const minCol = Math.floor((player.x - r) / tileSize);
    const maxCol = Math.floor((player.x + r) / tileSize);
    const minRow = Math.floor((player.y - r) / tileSize);
    const maxRow = Math.floor((player.y + r) / tileSize);
    for (let i = 0; i < bridge.tiles.length; i += 1) {
      const t = bridge.tiles[i];
      if (t.col >= minCol && t.col <= maxCol && t.row >= minRow && t.row <= maxRow) {
        return true;
      }
    }
    return false;
  }
  function updateHyphaeNetwork(bridges = [], receptors = [], player = null, dt = 0, tileSize = TILE_SIZE) {
    if (!Array.isArray(bridges) || bridges.length === 0) {
      return;
    }
    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (let i = 0; i < bridges.length; i += 1) {
      const bridge = bridges[i];
      const wasActive = bridge.active;
      bridge.justActivated = false;
      bridge.pulsePhase += safeDt * 2.4;
      const nowPowered = areReceptorsSatisfied(bridge.requiredReceptors, receptors, bridge.gateMode);
      bridge.powered = nowPowered;
      if (nowPowered) {
        bridge.retractWarningTimer = 0;
        bridge.isFlickering = false;
        bridge.revealProgress = Math.min(1, bridge.revealProgress + safeDt * HYPHAE_CONFIG.revealSpeed);
        bridge.active = bridge.revealProgress >= HYPHAE_CONFIG.activeThreshold;
      } else if (bridge.active && bridge.kind === HYPHAE_KINDS.BRIDGE && isPlayerOnHyphae(player, bridge, tileSize)) {
        if (!bridge.isFlickering && bridge.retractWarningTimer <= 0) {
          bridge.retractWarningTimer = bridge.retractBufferSec;
        } else {
          bridge.retractWarningTimer = Math.max(0, bridge.retractWarningTimer - safeDt);
        }
        if (bridge.retractWarningTimer > 0) {
          bridge.isFlickering = true;
          bridge.active = true;
        } else {
          bridge.isFlickering = false;
          bridge.active = false;
        }
      } else {
        bridge.retractWarningTimer = 0;
        bridge.isFlickering = false;
        bridge.revealProgress = Math.max(0, bridge.revealProgress - safeDt * HYPHAE_CONFIG.fadeSpeed);
        if (bridge.revealProgress < HYPHAE_CONFIG.activeThreshold) {
          bridge.active = false;
        }
      }
      if (!wasActive && bridge.active) {
        bridge.justActivated = true;
      }
    }
  }
  function maintainPlayerBridgeSafety(player, tilemap, bridges = []) {
    if (!player || !tilemap) {
      return false;
    }
    const pos = tilemap.worldToTile(player.x, player.y);
    if (!tilemap.isInBounds(pos.col, pos.row)) {
      return false;
    }
    if (!tilemap.isTileBlocked(pos.col, pos.row, null)) {
      player._lastSafeX = player.x;
      player._lastSafeY = player.y;
      return false;
    }
    if (tilemap.isTileChasm(pos.col, pos.row) && !tilemap.isChasmBridged(pos.col, pos.row, bridges)) {
      const resolved = tilemap.resolveCircleCollisions(player.x, player.y, player.radius, bridges);
      const afterPos = tilemap.worldToTile(resolved.x, resolved.y);
      if (!tilemap.isTileBlocked(afterPos.col, afterPos.row, bridges)) {
        player.x = resolved.x;
        player.y = resolved.y;
        return true;
      }
      if (Number.isFinite(player._lastSafeX) && Number.isFinite(player._lastSafeY)) {
        player.x = player._lastSafeX;
        player.y = player._lastSafeY;
        player.stopMotion();
        return true;
      }
    }
    return false;
  }

  // src/entities/exitPortal.js
  function createExitPortal({ col = 27, row = 9, requiredReceptors = [] } = {}) {
    return {
      col,
      row,
      x: (col + 0.5) * TILE_SIZE,
      y: (row + 0.5) * TILE_SIZE,
      radius: 15,
      requiredReceptors: Array.isArray(requiredReceptors) ? [...requiredReceptors] : [],
      open: false,
      bloomProgress: 0,
      pulsePhase: 0
    };
  }
  function isPlayerAtExitPortal(player, portal) {
    if (!player || !portal || !portal.open) {
      return false;
    }
    const triggerRadius = (portal.radius ?? 15) + (player.radius ?? 10) * 0.4;
    const dx = player.x - portal.x;
    const dy = player.y - portal.y;
    return dx * dx + dy * dy <= triggerRadius * triggerRadius;
  }
  function updateExitPortal(portal, receptors = [], dt = 0) {
    if (!portal) {
      return;
    }
    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    portal.pulsePhase += safeDt * 2.8;
    const satisfied = portal.requiredReceptors.length > 0 && areReceptorsSatisfied(portal.requiredReceptors, receptors, "all");
    portal.open = satisfied;
    if (satisfied) {
      portal.bloomProgress = Math.min(1, portal.bloomProgress + safeDt * 2.2);
    } else {
      portal.bloomProgress = Math.max(0, portal.bloomProgress - safeDt * 2.2);
    }
  }

  // src/core/math.js
  var DIRECTION_VECTORS = Object.freeze([
    { x: 1, y: 0 },
    { x: Math.SQRT1_2, y: Math.SQRT1_2 },
    { x: 0, y: 1 },
    { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
    { x: -1, y: 0 },
    { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
    { x: 0, y: -1 },
    { x: Math.SQRT1_2, y: -Math.SQRT1_2 }
  ]);
  function clamp3(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function normalizeDirIndex(index) {
    return (index % 8 + 8) % 8;
  }
  function shortestAngleDiff(fromAngle, toAngle) {
    let diff = (toAngle - fromAngle + Math.PI) % (Math.PI * 2);
    if (diff < 0) {
      diff += Math.PI * 2;
    }
    return diff - Math.PI;
  }
  function vectorToDirIndex(dx, dy) {
    const angle = Math.atan2(dy, dx);
    const octant = Math.round(angle / (Math.PI / 4));
    return normalizeDirIndex(octant);
  }
  function resolveCircleAABB(cx, cy, radius, minX, minY, maxX, maxY, out = { x: cx, y: cy, collided: false }) {
    const closestX = clamp3(cx, minX, maxX);
    const closestY = clamp3(cy, minY, maxY);
    const dx = cx - closestX;
    const dy = cy - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq >= radius * radius) {
      out.x = cx;
      out.y = cy;
      out.collided = false;
      return out;
    }
    if (distSq > 1e-9) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      out.x = cx + dx / dist * push;
      out.y = cy + dy / dist * push;
      out.collided = true;
      return out;
    }
    const leftPen = cx - minX;
    const rightPen = maxX - cx;
    const topPen = cy - minY;
    const bottomPen = maxY - cy;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) {
      out.x = minX - radius;
      out.y = cy;
    } else if (minPen === rightPen) {
      out.x = maxX + radius;
      out.y = cy;
    } else if (minPen === topPen) {
      out.x = cx;
      out.y = minY - radius;
    } else {
      out.x = cx;
      out.y = maxY + radius;
    }
    out.collided = true;
    return out;
  }
  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, radius) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - radius * radius;
    if (c <= 0) {
      return null;
    }
    if (b > 0) {
      return null;
    }
    const disc = b * b - c;
    if (disc < 0) {
      return null;
    }
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : null;
  }

  // src/entities/prism.js
  var PRISM_KINDS = Object.freeze({
    STALK: "stalk",
    SPLITTER: "splitter"
  });
  function createEmitter({ id, col = 0, row = 0, dir = 0, wavelength = WAVELENGTHS.CYAN } = {}) {
    const safeDir = normalizeDirIndex(typeof dir === "number" && Number.isFinite(dir) ? dir : 0);
    return {
      id: id ?? `em_${col}_${row}`,
      col,
      row,
      x: (col + 0.5) * TILE_SIZE,
      y: (row + 0.5) * TILE_SIZE,
      dir: safeDir,
      wavelength
    };
  }
  function createPrism({
    id,
    col = 0,
    row = 0,
    kind = PRISM_KINDS.STALK,
    dir = 0,
    splitOffset = 2,
    empLockTimer = 0,
    rotatable = true
  } = {}) {
    const safeDir = normalizeDirIndex(typeof dir === "number" && Number.isFinite(dir) ? dir : 0);
    const safeKind = kind === PRISM_KINDS.SPLITTER ? PRISM_KINDS.SPLITTER : PRISM_KINDS.STALK;
    return {
      id: id ?? `prism_${col}_${row}`,
      col,
      row,
      x: (col + 0.5) * TILE_SIZE,
      y: (row + 0.5) * TILE_SIZE,
      radius: PRISM_CONFIG.radius,
      kind: safeKind,
      dir: safeDir,
      visualAngle: safeDir * (Math.PI / 4),
      splitOffset: typeof splitOffset === "number" && Number.isFinite(splitOffset) ? splitOffset : 2,
      empLockTimer: Math.max(0, empLockTimer),
      cooldownTimer: 0,
      interactFlash: 0,
      isHighlighted: false,
      rotatable: Boolean(rotatable)
    };
  }
  function getPrismLogicalAngle(prism) {
    return normalizeDirIndex(prism?.dir ?? 0) * (Math.PI / 4);
  }
  function getPrismOutputDirs(prism) {
    if (!prism) {
      return [];
    }
    const baseDir = normalizeDirIndex(prism.dir);
    if (prism.kind === PRISM_KINDS.SPLITTER) {
      const offset = Math.abs(Math.round(prism.splitOffset ?? 2));
      return [normalizeDirIndex(baseDir - offset), normalizeDirIndex(baseDir + offset)];
    }
    return [baseDir];
  }
  function canRotatePrism(prism) {
    if (!prism) {
      return false;
    }
    return prism.rotatable !== false && prism.empLockTimer <= 0 && prism.cooldownTimer <= 0;
  }
  function rotatePrism(prism, stepDirection = 1) {
    if (!canRotatePrism(prism)) {
      return false;
    }
    const sign = stepDirection >= 0 ? 1 : -1;
    prism.dir = normalizeDirIndex(prism.dir + sign * PRISM_CONFIG.stepIndices);
    prism.cooldownTimer = PRISM_CONFIG.rotateCooldown;
    prism.interactFlash = 1;
    return true;
  }
  function hasClearPrismReach(player, prism, tilemap = null) {
    if (!player || !prism) {
      return false;
    }
    const dx = prism.x - player.x;
    const dy = prism.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > PRISM_CONFIG.interactRadius) {
      return false;
    }
    if (tilemap && typeof tilemap.worldToTile === "function" && typeof tilemap.isTileSolid === "function") {
      const samples = Math.max(2, Math.ceil(dist / 8));
      for (let i = 1; i < samples; i += 1) {
        const t = i / samples;
        const sx = player.x + dx * t;
        const sy = player.y + dy * t;
        const tilePos = tilemap.worldToTile(sx, sy);
        if (tilePos.col === prism.col && tilePos.row === prism.row) {
          continue;
        }
        if (tilemap.isTileSolid(tilePos.col, tilePos.row)) {
          return false;
        }
      }
    }
    return true;
  }
  function findNearestInteractablePrism(player, prisms = [], tilemap = null) {
    let nearest = null;
    let nearestDistSq = Infinity;
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      prism.isHighlighted = false;
      if (!hasClearPrismReach(player, prism, tilemap)) {
        continue;
      }
      const dx = prism.x - player.x;
      const dy = prism.y - player.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < nearestDistSq) {
        nearestDistSq = distSq;
        nearest = prism;
      }
    }
    if (nearest) {
      nearest.isHighlighted = true;
    }
    return nearest;
  }
  function findHoveredReachablePrism(player, prisms = [], pointerWorld = null, tilemap = null) {
    if (!player || !pointerWorld || !Number.isFinite(pointerWorld.x) || !Number.isFinite(pointerWorld.y)) {
      return null;
    }
    let best = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      if (!prism || !hasClearPrismReach(player, prism, tilemap)) {
        continue;
      }
      const hitRadius = (prism.radius ?? PRISM_CONFIG.radius) + 16;
      const dx = prism.x - pointerWorld.x;
      const dy = prism.y - pointerWorld.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= hitRadius * hitRadius && distSq < bestDistSq) {
        bestDistSq = distSq;
        best = prism;
      }
    }
    return best;
  }
  function handlePrismInteraction(player, prisms = [], input = null, tilemap = null, pointerWorld = null) {
    const nearest = findNearestInteractablePrism(player, prisms, tilemap);
    const hovered = findHoveredReachablePrism(player, prisms, pointerWorld, tilemap);
    const targetPrism = hovered ?? nearest;
    if (hovered && nearest && hovered !== nearest) {
      nearest.isHighlighted = false;
      hovered.isHighlighted = true;
    }
    if (!targetPrism || !input) {
      return { prism: targetPrism, hovered, rotated: false, direction: 0 };
    }
    let direction = 0;
    if (typeof input.wasPressed === "function") {
      if (input.wasPressed("ROTATE_CW")) {
        direction = 1;
      } else if (input.wasPressed("ROTATE_CCW")) {
        direction = -1;
      }
    }
    if (direction === 0 && hovered) {
      if (typeof input.wasLeftClicked === "function" && input.wasLeftClicked()) {
        direction = 1;
      } else if (typeof input.wasRightClicked === "function" && input.wasRightClicked()) {
        direction = -1;
      }
    }
    if (direction === 0) {
      return { prism: targetPrism, hovered, rotated: false, direction: 0 };
    }
    const rotated = rotatePrism(targetPrism, direction);
    return { prism: targetPrism, hovered, rotated, direction };
  }
  function updatePrisms(prisms = [], dt) {
    if (typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return;
    }
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      if (prism.cooldownTimer > 0) {
        prism.cooldownTimer = Math.max(0, prism.cooldownTimer - dt);
      }
      if (prism.interactFlash > 0) {
        prism.interactFlash = Math.max(0, prism.interactFlash - dt * 4.5);
      }
      const targetAngle = getPrismLogicalAngle(prism);
      const delta = shortestAngleDiff(prism.visualAngle, targetAngle);
      const maxStep = PRISM_CONFIG.visualTurnSpeed * dt;
      if (Math.abs(delta) <= maxStep) {
        prism.visualAngle = targetAngle;
      } else {
        prism.visualAngle += Math.sign(delta) * maxStep;
      }
    }
  }
  function resolvePlayerVsPrisms(player, prisms = []) {
    if (!player || !Array.isArray(prisms) || prisms.length === 0) {
      return false;
    }
    let collided = false;
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      const minDist = player.radius + (prism.radius ?? PRISM_CONFIG.radius);
      const dx = player.x - prism.x;
      const dy = player.y - prism.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) {
        continue;
      }
      collided = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        player.x += dx / dist * push;
        player.y += dy / dist * push;
      } else {
        player.x += minDist;
      }
    }
    return collided;
  }

  // src/entities/player.js
  var PLAYER_ANIMATION_STATES = Object.freeze({
    IDLE: "idle",
    WALK: "walk",
    SNEAK: "sneak"
  });
  var Player = class {
    constructor(spawnConfig = {}) {
      this.radius = PLAYER_CONFIG.radius;
      this.speedNormal = PLAYER_CONFIG.speedNormal;
      this.speedSneak = PLAYER_CONFIG.speedSneak;
      this.acceleration = PLAYER_CONFIG.acceleration;
      this.deceleration = PLAYER_CONFIG.deceleration;
      this.turnSpeed = PLAYER_CONFIG.turnSpeed;
      this.x = 0;
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.facing = 0;
      this.facingAngle = 0;
      this.isSneaking = false;
      this.lanternBright = false;
      this.isPeeking = false;
      this.sporeExposure = 0;
      this.sporeEffectTimer = 0;
      this.sporeSpeedMultiplier = 1;
      this.sporeVisibilityFactor = 1;
      this.walkCycle = 0;
      this.animationTime = 0;
      this.animationState = PLAYER_ANIMATION_STATES.IDLE;
      this.activeCheckpointId = null;
      this.spawn(spawnConfig);
    }
    spawn({ col = 2, row = 9, facing = 0 } = {}) {
      const safeCol = typeof col === "number" && Number.isFinite(col) ? col : 2;
      const safeRow = typeof row === "number" && Number.isFinite(row) ? row : 9;
      const dir = normalizeDirIndex(typeof facing === "number" && Number.isFinite(facing) ? facing : 0);
      this.x = (safeCol + 0.5) * TILE_SIZE;
      this.y = (safeRow + 0.5) * TILE_SIZE;
      this.vx = 0;
      this.vy = 0;
      this.facing = dir;
      this.facingAngle = dir * (Math.PI / 4);
      this.isSneaking = false;
      this.lanternBright = false;
      this.isPeeking = false;
      this.sporeExposure = 0;
      this.sporeEffectTimer = 0;
      this.sporeSpeedMultiplier = 1;
      this.sporeVisibilityFactor = 1;
      this.walkCycle = 0;
      this.animationTime = 0;
      this.animationState = PLAYER_ANIMATION_STATES.IDLE;
      this.activeCheckpointId = null;
    }
    spawnFromLevel(levelDescriptor) {
      const spawnData = levelDescriptor?.spawn ?? {};
      this.spawn({
        col: typeof spawnData.col === "number" && Number.isFinite(spawnData.col) ? spawnData.col : 2,
        row: typeof spawnData.row === "number" && Number.isFinite(spawnData.row) ? spawnData.row : 9,
        facing: typeof spawnData.facing === "number" && Number.isFinite(spawnData.facing) ? spawnData.facing : 0
      });
    }
    stopMotion() {
      this.vx = 0;
      this.vy = 0;
      this.isSneaking = false;
      this.animationState = PLAYER_ANIMATION_STATES.IDLE;
    }
    toggleLantern() {
      this.lanternBright = !this.lanternBright;
      return this.lanternBright;
    }
    getSpeed() {
      return Math.hypot(this.vx, this.vy);
    }
    update(dt, input = null, collisionContext = null) {
      if (typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
        return;
      }
      this.animationTime += dt;
      let moveX = 0;
      let moveY = 0;
      let sneaking = false;
      if (input) {
        if (typeof input.wasPressed === "function" && input.wasPressed("LANTERN")) {
          this.toggleLantern();
        }
        if (typeof input.isDown === "function") {
          sneaking = Boolean(input.isDown("SNEAK"));
        }
        if (typeof input.getMoveVector === "function") {
          const vec = input.getMoveVector();
          moveX = vec?.x ?? 0;
          moveY = vec?.y ?? 0;
        }
      }
      const rawLen = Math.hypot(moveX, moveY);
      if (rawLen > 1) {
        moveX /= rawLen;
        moveY /= rawLen;
      }
      const hasMoveInput = rawLen > 1e-3;
      this.isSneaking = sneaking;
      const baseSpeed = sneaking ? this.speedSneak : this.speedNormal;
      const speedPenalty = typeof this.sporeSpeedMultiplier === "number" && Number.isFinite(this.sporeSpeedMultiplier) ? Math.max(0.25, Math.min(1, this.sporeSpeedMultiplier)) : 1;
      const targetSpeed = baseSpeed * speedPenalty;
      const targetVx = hasMoveInput ? moveX * targetSpeed : 0;
      const targetVy = hasMoveInput ? moveY * targetSpeed : 0;
      const rate = hasMoveInput ? this.acceleration : this.deceleration;
      const maxStep = rate * dt;
      const dvx = targetVx - this.vx;
      const dvy = targetVy - this.vy;
      const dvLen = Math.hypot(dvx, dvy);
      if (dvLen <= maxStep) {
        this.vx = targetVx;
        this.vy = targetVy;
      } else if (dvLen > 0) {
        this.vx += dvx / dvLen * maxStep;
        this.vy += dvy / dvLen * maxStep;
      }
      const desiredDx = this.vx * dt;
      const desiredDy = this.vy * dt;
      const tilemap = collisionContext?.tilemap ?? null;
      const activeBridges = collisionContext?.activeBridges ?? null;
      const prisms = collisionContext?.prisms ?? null;
      if (tilemap && typeof tilemap.resolveCircleMovement === "function") {
        const resolved = tilemap.resolveCircleMovement(
          this.x,
          this.y,
          desiredDx,
          desiredDy,
          this.radius,
          activeBridges
        );
        this.x = resolved.x;
        this.y = resolved.y;
        if (resolved.hitX) {
          this.vx = 0;
        }
        if (resolved.hitY) {
          this.vy = 0;
        }
        if (prisms && resolvePlayerVsPrisms(this, prisms)) {
          const resettled = tilemap.resolveCircleCollisions(
            this.x,
            this.y,
            this.radius,
            activeBridges
          );
          this.x = resettled.x;
          this.y = resettled.y;
        }
      } else {
        this.x += desiredDx;
        this.y += desiredDy;
        if (prisms) {
          resolvePlayerVsPrisms(this, prisms);
        }
      }
      if (hasMoveInput) {
        this.facing = vectorToDirIndex(moveX, moveY);
        const targetAngle = Math.atan2(moveY, moveX);
        const angleDelta = shortestAngleDiff(this.facingAngle, targetAngle);
        const maxTurn = this.turnSpeed * dt;
        if (Math.abs(angleDelta) <= maxTurn) {
          this.facingAngle = targetAngle;
        } else {
          this.facingAngle += Math.sign(angleDelta) * maxTurn;
        }
      }
      const currentSpeed = Math.hypot(this.vx, this.vy);
      if (!hasMoveInput && currentSpeed < 2) {
        this.vx = 0;
        this.vy = 0;
        this.animationState = PLAYER_ANIMATION_STATES.IDLE;
      } else if (sneaking) {
        this.animationState = PLAYER_ANIMATION_STATES.SNEAK;
        const ratio = currentSpeed / this.speedSneak;
        this.walkCycle += dt * PLAYER_CONFIG.sneakCycleRate * Math.min(1, ratio);
      } else {
        this.animationState = PLAYER_ANIMATION_STATES.WALK;
        const ratio = currentSpeed / this.speedNormal;
        this.walkCycle += dt * PLAYER_CONFIG.walkCycleRate * Math.min(1, ratio);
      }
    }
  };

  // src/entities/receptor.js
  function createReceptor({
    id,
    col = 0,
    row = 0,
    wavelength = WAVELENGTHS.CYAN,
    latched = false,
    links = [],
    gateMode = "all",
    chargeTime = null,
    decayTime = RECEPTOR_CONFIG.decayTime
  } = {}) {
    const safeLatched = Boolean(latched);
    const resolvedChargeTime = typeof chargeTime === "number" && Number.isFinite(chargeTime) && chargeTime > 0 ? chargeTime : safeLatched ? RECEPTOR_CONFIG.latchedChargeTime : RECEPTOR_CONFIG.chargeTime;
    return {
      id: id ?? `rec_${col}_${row}`,
      col,
      row,
      x: (col + 0.5) * TILE_SIZE,
      y: (row + 0.5) * TILE_SIZE,
      radius: RECEPTOR_CONFIG.radius,
      wavelength,
      latched: safeLatched,
      latchedLocked: false,
      links: Array.isArray(links) ? [...links] : [],
      gateMode,
      chargeTime: resolvedChargeTime,
      decayTime: typeof decayTime === "number" && decayTime > 0 ? decayTime : RECEPTOR_CONFIG.decayTime,
      charge: 0,
      active: false,
      receiving: false,
      pulsePhase: 0
    };
  }
  function doesBeamMatchReceptor(receptor, wavelength) {
    if (!receptor) {
      return false;
    }
    return receptor.wavelength === "any" || receptor.wavelength === wavelength;
  }
  function updateReceptors(receptors = [], beams = [], dt = 0) {
    if (!Array.isArray(receptors) || receptors.length === 0) {
      return;
    }
    for (let i = 0; i < receptors.length; i += 1) {
      receptors[i].receiving = false;
    }
    if (Array.isArray(beams)) {
      for (let i = 0; i < beams.length; i += 1) {
        const seg = beams[i];
        if (seg.hitKind !== "receptor" || !seg.hitId) {
          continue;
        }
        for (let j = 0; j < receptors.length; j += 1) {
          const rec = receptors[j];
          if (rec.id === seg.hitId && doesBeamMatchReceptor(rec, seg.wavelength)) {
            rec.receiving = true;
            break;
          }
        }
      }
    }
    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (let i = 0; i < receptors.length; i += 1) {
      const rec = receptors[i];
      rec.pulsePhase += safeDt * (rec.active ? 3.8 : 1.6);
      if (rec.latchedLocked) {
        rec.charge = 1;
        rec.active = true;
        continue;
      }
      if (rec.receiving) {
        rec.charge = Math.min(1, rec.charge + safeDt / rec.chargeTime);
        if (rec.charge >= 1) {
          rec.active = true;
          if (rec.latched) {
            rec.latchedLocked = true;
          }
        }
      } else {
        rec.charge = Math.max(0, rec.charge - safeDt / rec.decayTime);
        if (rec.charge < 1) {
          rec.active = false;
        }
      }
    }
  }

  // src/entities/sentry.js
  var LINE_OF_SIGHT_RAY_OUT = { x: 0, y: 0, t: 0 };
  var SENTRY_STATES = Object.freeze({
    PATROL: "PATROL",
    INVESTIGATE: "INVESTIGATE",
    RETURN: "RETURN",
    DISABLED: "DISABLED"
  });
  var SENTRY_ALERT_LEVELS = Object.freeze({
    CALM: "CALM",
    SUSPICIOUS: "SUSPICIOUS",
    ALERT: "ALERT"
  });
  function normalizeWaypoint(wp, tileSize = TILE_SIZE) {
    const hasPixels = typeof wp?.x === "number" && typeof wp?.y === "number";
    const x = hasPixels ? wp.x : ((wp?.col ?? 0) + 0.5) * tileSize;
    const y = hasPixels ? wp.y : ((wp?.row ?? 0) + 0.5) * tileSize;
    return {
      x,
      y,
      col: typeof wp?.col === "number" ? wp.col : Math.floor(x / tileSize),
      row: typeof wp?.row === "number" ? wp.row : Math.floor(y / tileSize),
      waitSec: typeof wp?.waitSec === "number" && wp.waitSec >= 0 ? wp.waitSec : null,
      facingAngle: typeof wp?.facingAngle === "number" && Number.isFinite(wp.facingAngle) ? wp.facingAngle : null
    };
  }
  function castSolidRay(ox, oy, angle, maxDist, tilemap, out = { x: ox, y: oy, t: maxDist }) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    if (!tilemap) {
      out.x = ox + dx * maxDist;
      out.y = oy + dy * maxDist;
      out.t = maxDist;
      return out;
    }
    const ts = tilemap.tileSize;
    let col = Math.floor(ox / ts);
    let row = Math.floor(oy / ts);
    if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
      out.x = ox;
      out.y = oy;
      out.t = 0;
      return out;
    }
    const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
    const stepY = dy > 1e-9 ? 1 : dy < -1e-9 ? -1 : 0;
    const tDeltaX = stepX !== 0 ? Math.abs(ts / dx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(ts / dy) : Infinity;
    let tMaxX = Infinity;
    if (stepX > 0) tMaxX = ((col + 1) * ts - ox) / dx;
    else if (stepX < 0) tMaxX = (col * ts - ox) / dx;
    let tMaxY = Infinity;
    if (stepY > 0) tMaxY = ((row + 1) * ts - oy) / dy;
    else if (stepY < 0) tMaxY = (row * ts - oy) / dy;
    const maxSteps = tilemap.cols + tilemap.rows + 4;
    let t = 0;
    for (let step = 0; step < maxSteps; step += 1) {
      if (Math.abs(tMaxX - tMaxY) <= 1e-7) {
        t = tMaxX;
        if (t >= maxDist) break;
        const bX = !tilemap.isInBounds(col + stepX, row) || tilemap.isTileSolid(col + stepX, row);
        const bY = !tilemap.isInBounds(col, row + stepY) || tilemap.isTileSolid(col, row + stepY);
        const bD = !tilemap.isInBounds(col + stepX, row + stepY) || tilemap.isTileSolid(col + stepX, row + stepY);
        if (bX || bY || bD) {
          out.x = ox + dx * t;
          out.y = oy + dy * t;
          out.t = t;
          return out;
        }
        col += stepX;
        row += stepY;
        tMaxX += tDeltaX;
        tMaxY += tDeltaY;
      } else if (tMaxX < tMaxY) {
        t = tMaxX;
        if (t >= maxDist) break;
        col += stepX;
        tMaxX += tDeltaX;
        if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
          out.x = ox + dx * t;
          out.y = oy + dy * t;
          out.t = t;
          return out;
        }
      } else {
        t = tMaxY;
        if (t >= maxDist) break;
        row += stepY;
        tMaxY += tDeltaY;
        if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
          out.x = ox + dx * t;
          out.y = oy + dy * t;
          out.t = t;
          return out;
        }
      }
    }
    out.x = ox + dx * maxDist;
    out.y = oy + dy * maxDist;
    out.t = maxDist;
    return out;
  }
  function createSentry({
    id,
    waypoints = [],
    speed = SENTRY_CONFIG.defaultSpeed,
    fovDeg = SENTRY_CONFIG.defaultFovDeg,
    viewRange = SENTRY_CONFIG.defaultViewRange,
    detectTime = SENTRY_CONFIG.defaultDetectTime,
    waitSec = SENTRY_CONFIG.defaultWaitSec,
    turnSpeed = SENTRY_CONFIG.turnSpeed,
    loopMode = "loop",
    initialFacing = 0,
    disabled = false
  } = {}) {
    const normalizedWaypoints = Array.isArray(waypoints) ? waypoints.map((wp) => normalizeWaypoint(wp)) : [];
    const start = normalizedWaypoints[0] ?? { x: 0, y: 0, facingAngle: null };
    let startAngle = typeof initialFacing === "number" && Number.isFinite(initialFacing) ? initialFacing : 0;
    if (normalizedWaypoints.length > 1) {
      startAngle = Math.atan2(normalizedWaypoints[1].y - start.y, normalizedWaypoints[1].x - start.x);
    } else if (start.facingAngle !== null) {
      startAngle = start.facingAngle;
    }
    const rayCount = SENTRY_CONFIG.visionRayCount;
    const visionPoly = Array.from({ length: rayCount + 2 }, () => ({ x: start.x, y: start.y }));
    return {
      id: id ?? "sentry",
      waypoints: normalizedWaypoints,
      loopMode: loopMode === "pingpong" ? "pingpong" : "loop",
      speed: typeof speed === "number" && speed >= 0 ? speed : SENTRY_CONFIG.defaultSpeed,
      fovDeg: clamp3(typeof fovDeg === "number" ? fovDeg : SENTRY_CONFIG.defaultFovDeg, 10, 360),
      viewRange: typeof viewRange === "number" && viewRange > 0 ? viewRange : SENTRY_CONFIG.defaultViewRange,
      detectTime: typeof detectTime === "number" && detectTime > 0 ? detectTime : SENTRY_CONFIG.defaultDetectTime,
      waitSec: typeof waitSec === "number" && waitSec >= 0 ? waitSec : SENTRY_CONFIG.defaultWaitSec,
      turnSpeed: typeof turnSpeed === "number" && turnSpeed > 0 ? turnSpeed : SENTRY_CONFIG.turnSpeed,
      radius: SENTRY_CONFIG.radius,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      angle: startAngle,
      targetAngle: startAngle,
      state: disabled ? SENTRY_STATES.DISABLED : SENTRY_STATES.PATROL,
      permanentlyDisabled: Boolean(disabled),
      empDisableTimer: 0,
      preEmpState: null,
      justRecoveredFromEmp: false,
      waypointIdx: normalizedWaypoints.length > 1 ? 1 : 0,
      patrolDir: 1,
      waitTimer: 0,
      investigateTarget: null,
      investigateBaseAngle: startAngle,
      investigateTimer: 0,
      returnTarget: null,
      stallTimer: 0,
      detection: 0,
      alertLevel: SENTRY_ALERT_LEVELS.CALM,
      lastKnownTarget: null,
      canSeeTarget: false,
      walkCycle: 0,
      animationTime: 0,
      visionPoly,
      visionPolyLength: 0,
      _rayOut: { x: start.x, y: start.y, t: 0 }
    };
  }
  function hasLineOfSight(x1, y1, x2, y2, tilemap = null) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist <= 1e-4 || !tilemap) {
      return true;
    }
    const angle = Math.atan2(dy, dx);
    const hit = castSolidRay(x1, y1, angle, dist, tilemap, LINE_OF_SIGHT_RAY_OUT);
    return hit.t >= dist - 0.01;
  }
  function isPointInSentryVision(sentry, px, py, tilemap = null, maxRange = null) {
    if (!sentry || sentry.state === SENTRY_STATES.DISABLED) {
      return false;
    }
    if (!Number.isFinite(px) || !Number.isFinite(py)) {
      return false;
    }
    const effectiveRange = typeof maxRange === "number" && Number.isFinite(maxRange) && maxRange >= 0 ? maxRange : sentry.viewRange;
    const dx = px - sentry.x;
    const dy = py - sentry.y;
    const dist = Math.hypot(dx, dy);
    if (dist > effectiveRange) {
      return false;
    }
    if (dist <= 1e-4) {
      return true;
    }
    const targetAngle = Math.atan2(dy, dx);
    const halfFovRad = sentry.fovDeg * Math.PI / 360;
    if (Math.abs(shortestAngleDiff(sentry.angle, targetAngle)) > halfFovRad) {
      return false;
    }
    return hasLineOfSight(sentry.x, sentry.y, px, py, tilemap);
  }
  function updateSentryVisionCone(sentry, tilemap = null) {
    if (!sentry) {
      return;
    }
    if (sentry.state === SENTRY_STATES.DISABLED) {
      sentry.visionPolyLength = 0;
      return;
    }
    const rayCount = SENTRY_CONFIG.visionRayCount;
    const halfFov = sentry.fovDeg * Math.PI / 360;
    const startAngle = sentry.angle - halfFov;
    const stepAngle = halfFov * 2 / (rayCount - 1);
    sentry.visionPoly[0].x = sentry.x;
    sentry.visionPoly[0].y = sentry.y;
    for (let i = 0; i < rayCount; i += 1) {
      const rayAngle = startAngle + stepAngle * i;
      castSolidRay(sentry.x, sentry.y, rayAngle, sentry.viewRange, tilemap, sentry._rayOut);
      sentry.visionPoly[i + 1].x = sentry._rayOut.x;
      sentry.visionPoly[i + 1].y = sentry._rayOut.y;
    }
    sentry.visionPolyLength = rayCount + 1;
  }
  function triggerSentryInvestigation(sentry, targetPos, tilemap = null) {
    if (!sentry || sentry.state === SENTRY_STATES.DISABLED || !targetPos) {
      return false;
    }
    const tx = Number.isFinite(targetPos.x) ? targetPos.x : ((targetPos.col ?? 0) + 0.5) * TILE_SIZE;
    const ty = Number.isFinite(targetPos.y) ? targetPos.y : ((targetPos.row ?? 0) + 0.5) * TILE_SIZE;
    if (tilemap) {
      const tPos = tilemap.worldToTile(tx, ty);
      if (!tilemap.isInBounds(tPos.col, tPos.row) || tilemap.isTileSolid(tPos.col, tPos.row)) {
        return false;
      }
    }
    if (sentry.state === SENTRY_STATES.PATROL) {
      sentry.returnTarget = { x: sentry.x, y: sentry.y };
    } else if (!sentry.returnTarget) {
      const wp = sentry.waypoints[sentry.waypointIdx] ?? sentry.waypoints[0];
      sentry.returnTarget = wp ? { x: wp.x, y: wp.y } : { x: sentry.x, y: sentry.y };
    }
    if (!sentry.investigateTarget) {
      sentry.investigateTarget = { x: tx, y: ty };
    } else {
      sentry.investigateTarget.x = tx;
      sentry.investigateTarget.y = ty;
    }
    sentry.investigateBaseAngle = Math.atan2(ty - sentry.y, tx - sentry.x);
    sentry.investigateTimer = SENTRY_CONFIG.investigateHoldSec;
    sentry.stallTimer = 0;
    sentry.waitTimer = 0;
    sentry.state = SENTRY_STATES.INVESTIGATE;
    return true;
  }
  function disableSentry(sentry) {
    if (!sentry) {
      return;
    }
    sentry.state = SENTRY_STATES.DISABLED;
    sentry.vx = 0;
    sentry.vy = 0;
    sentry.detection = 0;
    sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
    sentry.lastKnownTarget = null;
    sentry.canSeeTarget = false;
    sentry.visionPolyLength = 0;
  }
  function applySentryEmp(sentry, durationSec) {
    if (!sentry || sentry.permanentlyDisabled || typeof durationSec !== "number" || !Number.isFinite(durationSec) || durationSec <= 0) {
      return false;
    }
    if (sentry.state !== SENTRY_STATES.DISABLED) {
      sentry.preEmpState = sentry.state;
    }
    disableSentry(sentry);
    sentry.empDisableTimer = Math.max(sentry.empDisableTimer || 0, durationSec);
    sentry.justRecoveredFromEmp = false;
    return true;
  }
  function recoverSentryFromEmp(sentry) {
    if (!sentry || sentry.permanentlyDisabled || sentry.state !== SENTRY_STATES.DISABLED) {
      return false;
    }
    let nextState = sentry.preEmpState;
    if (nextState === SENTRY_STATES.INVESTIGATE && !sentry.investigateTarget) {
      nextState = sentry.returnTarget ? SENTRY_STATES.RETURN : SENTRY_STATES.PATROL;
    }
    if (nextState !== SENTRY_STATES.PATROL && nextState !== SENTRY_STATES.INVESTIGATE && nextState !== SENTRY_STATES.RETURN) {
      nextState = sentry.returnTarget ? SENTRY_STATES.RETURN : SENTRY_STATES.PATROL;
    }
    sentry.state = nextState;
    sentry.preEmpState = null;
    sentry.empDisableTimer = 0;
    sentry.detection = 0;
    sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
    sentry.canSeeTarget = false;
    sentry.stallTimer = 0;
    sentry.justRecoveredFromEmp = true;
    return true;
  }
  function getNextWaypointIndex(sentry) {
    const count = sentry.waypoints.length;
    if (count <= 1) {
      return 0;
    }
    if (sentry.loopMode === "pingpong") {
      const next = sentry.waypointIdx + sentry.patrolDir;
      if (next >= count) {
        return Math.max(0, count - 2);
      }
      if (next < 0) {
        return Math.min(count - 1, 1);
      }
      return next;
    }
    return (sentry.waypointIdx + 1) % count;
  }
  function advanceWaypointIndex(sentry) {
    const count = sentry.waypoints.length;
    if (sentry.loopMode === "pingpong" && count > 1) {
      const candidate = sentry.waypointIdx + sentry.patrolDir;
      if (candidate >= count) {
        sentry.patrolDir = -1;
      } else if (candidate < 0) {
        sentry.patrolDir = 1;
      }
    }
    sentry.waypointIdx = getNextWaypointIndex(sentry);
  }
  function turnToward(sentry, desiredAngle, dt) {
    sentry.targetAngle = desiredAngle;
    const diff = shortestAngleDiff(sentry.angle, desiredAngle);
    const maxTurn = sentry.turnSpeed * dt;
    if (Math.abs(diff) <= maxTurn) {
      sentry.angle = desiredAngle;
    } else {
      sentry.angle += Math.sign(diff) * maxTurn;
    }
  }
  function moveTowardTarget(sentry, tx, ty, speed, dt, tilemap) {
    const dx = tx - sentry.x;
    const dy = ty - sentry.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 3) {
      sentry.vx = 0;
      sentry.vy = 0;
      return true;
    }
    const dirX = dx / dist;
    const dirY = dy / dist;
    turnToward(sentry, Math.atan2(dirY, dirX), dt);
    const stepDist = Math.min(dist, speed * dt);
    const desiredDx = dirX * stepDist;
    const desiredDy = dirY * stepDist;
    const prevX = sentry.x;
    const prevY = sentry.y;
    if (tilemap && typeof tilemap.resolveCircleMovement === "function") {
      const resolved = tilemap.resolveCircleMovement(
        sentry.x,
        sentry.y,
        desiredDx,
        desiredDy,
        sentry.radius,
        null
      );
      sentry.x = resolved.x;
      sentry.y = resolved.y;
    } else {
      sentry.x += desiredDx;
      sentry.y += desiredDy;
    }
    const movedDist = Math.hypot(sentry.x - prevX, sentry.y - prevY);
    sentry.vx = dt > 0 ? (sentry.x - prevX) / dt : 0;
    sentry.vy = dt > 0 ? (sentry.y - prevY) / dt : 0;
    if (movedDist > 0.05) {
      sentry.walkCycle += dt * SENTRY_CONFIG.walkCycleRate * Math.min(1.2, movedDist / Math.max(0.01, speed * dt));
      sentry.stallTimer = 0;
    } else {
      sentry.stallTimer += dt;
    }
    const remaining = Math.hypot(tx - sentry.x, ty - sentry.y);
    return remaining <= 4;
  }
  function updateSentry(sentry, dt, { tilemap = null, target = null } = {}) {
    if (!sentry || typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return;
    }
    sentry.animationTime += dt;
    sentry.justRecoveredFromEmp = false;
    if (sentry.state === SENTRY_STATES.DISABLED) {
      if (!sentry.permanentlyDisabled && sentry.empDisableTimer > 0) {
        sentry.empDisableTimer = Math.max(0, sentry.empDisableTimer - dt);
        if (sentry.empDisableTimer === 0 && recoverSentryFromEmp(sentry)) {
        } else {
          sentry.vx = 0;
          sentry.vy = 0;
          sentry.detection = 0;
          sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
          sentry.lastKnownTarget = null;
          sentry.canSeeTarget = false;
          sentry.visionPolyLength = 0;
          return;
        }
      } else {
        sentry.vx = 0;
        sentry.vy = 0;
        sentry.detection = 0;
        sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
        sentry.lastKnownTarget = null;
        sentry.canSeeTarget = false;
        sentry.visionPolyLength = 0;
        return;
      }
    }
    if (sentry.state === SENTRY_STATES.PATROL) {
      if (sentry.waypoints.length === 0) {
        sentry.vx = 0;
        sentry.vy = 0;
      } else if (sentry.waitTimer > 0) {
        sentry.vx = 0;
        sentry.vy = 0;
        sentry.waitTimer = Math.max(0, sentry.waitTimer - dt);
        const currentWp = sentry.waypoints[sentry.waypointIdx];
        if (currentWp?.facingAngle !== null && currentWp?.facingAngle !== void 0) {
          turnToward(sentry, currentWp.facingAngle, dt);
        } else if (sentry.waypoints.length > 1) {
          const nextIdx = getNextWaypointIndex(sentry);
          const nextWp = sentry.waypoints[nextIdx];
          if (nextWp && (nextWp.x !== sentry.x || nextWp.y !== sentry.y)) {
            turnToward(sentry, Math.atan2(nextWp.y - sentry.y, nextWp.x - sentry.x), dt);
          }
        }
        if (sentry.waitTimer === 0 && sentry.waypoints.length > 1) {
          advanceWaypointIndex(sentry);
        }
      } else {
        const wp = sentry.waypoints[sentry.waypointIdx];
        const arrived = moveTowardTarget(sentry, wp.x, wp.y, sentry.speed, dt, tilemap);
        if (arrived || sentry.stallTimer > 0.8) {
          sentry.stallTimer = 0;
          const pause = wp.waitSec !== null ? wp.waitSec : sentry.waitSec;
          if (pause > 0) {
            sentry.waitTimer = pause;
          } else if (sentry.waypoints.length > 1) {
            advanceWaypointIndex(sentry);
          }
        }
      }
    } else if (sentry.state === SENTRY_STATES.INVESTIGATE) {
      if (!sentry.investigateTarget) {
        sentry.state = SENTRY_STATES.RETURN;
      } else {
        const moveFactor = sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT ? STEALTH_CONFIG.alertSpeedFactor : SENTRY_CONFIG.investigateSpeedFactor;
        const arrived = moveTowardTarget(
          sentry,
          sentry.investigateTarget.x,
          sentry.investigateTarget.y,
          sentry.speed * moveFactor,
          dt,
          tilemap
        );
        if (arrived || sentry.stallTimer > 0.7) {
          sentry.vx = 0;
          sentry.vy = 0;
          sentry.investigateTimer -= dt;
          const scanAngle = sentry.investigateBaseAngle + Math.sin(sentry.animationTime * 2.8) * 0.6;
          turnToward(sentry, scanAngle, dt);
          if (sentry.investigateTimer <= 0) {
            sentry.investigateTarget = null;
            sentry.stallTimer = 0;
            sentry.state = SENTRY_STATES.RETURN;
          }
        }
      }
    } else if (sentry.state === SENTRY_STATES.RETURN) {
      const dest = sentry.returnTarget ?? sentry.waypoints[sentry.waypointIdx] ?? null;
      if (!dest) {
        sentry.state = SENTRY_STATES.PATROL;
      } else {
        const arrived = moveTowardTarget(sentry, dest.x, dest.y, sentry.speed, dt, tilemap);
        if (arrived || sentry.stallTimer > 1) {
          sentry.stallTimer = 0;
          sentry.returnTarget = null;
          sentry.state = SENTRY_STATES.PATROL;
        }
      }
    }
    updateSentryVisionCone(sentry, tilemap);
    sentry.canSeeTarget = target ? isPointInSentryVision(sentry, target.x, target.y, tilemap) : false;
  }
  function updateSentries(sentries = [], dt, context = {}) {
    if (!Array.isArray(sentries) || sentries.length === 0) {
      return;
    }
    for (let i = 0; i < sentries.length; i += 1) {
      updateSentry(sentries[i], dt, context);
    }
  }

  // src/entities/sporeTrap.js
  var SPORE_TRAP_STATES = Object.freeze({
    DORMANT: "DORMANT",
    WARNING: "WARNING",
    ACTIVE: "ACTIVE",
    COOLDOWN: "COOLDOWN",
    DISABLED: "DISABLED"
  });
  function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const wx = px - x1;
    const wy = py - y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq <= 1e-6) {
      return Math.hypot(wx, wy);
    }
    const t = clamp3((wx * vx + wy * vy) / lenSq, 0, 1);
    const cx = x1 + vx * t;
    const cy = y1 + vy * t;
    return Math.hypot(px - cx, py - cy);
  }
  function isTrapIlluminatedByBeams(trap, beams) {
    if (!trap?.purifiable || !Array.isArray(beams) || beams.length === 0) {
      return false;
    }
    const hitRadius = Math.max(12, trap.innerRadius * 0.85);
    for (let i = 0; i < beams.length; i += 1) {
      const seg = beams[i];
      if (!seg) {
        continue;
      }
      const dist = pointToSegmentDistance(trap.x, trap.y, seg.x1, seg.y1, seg.x2, seg.y2);
      if (dist <= hitRadius) {
        return true;
      }
    }
    return false;
  }
  function createSporeTrap({
    id,
    col = 0,
    row = 0,
    x = null,
    y = null,
    triggerRadius = null,
    outerRadius = SPORE_TRAP_CONFIG.defaultTriggerRadius,
    innerRadius = SPORE_TRAP_CONFIG.defaultInnerRadius,
    effectRadius = SPORE_TRAP_CONFIG.defaultEffectRadius,
    warningSec = null,
    telegraphSec = SPORE_TRAP_CONFIG.defaultWarningSec,
    activeSec = null,
    cloudSec = SPORE_TRAP_CONFIG.defaultActiveSec,
    cooldownSec = SPORE_TRAP_CONFIG.defaultCooldownSec,
    empDisableSec = SPORE_TRAP_CONFIG.defaultEmpDisableSec,
    sentryAlertRadius = SPORE_TRAP_CONFIG.defaultSentryAlertRadius,
    speedPenaltyMultiplier = SPORE_TRAP_CONFIG.defaultSpeedPenaltyMultiplier,
    lanternVisibilityScale = SPORE_TRAP_CONFIG.defaultLanternVisibilityScale,
    sneakSafe = true,
    sneakImmuneAll = false,
    requireMovement = false,
    purifiable = true,
    empImmune = false,
    disabled = false
  } = {}) {
    const safeTrigger = typeof triggerRadius === "number" && Number.isFinite(triggerRadius) && triggerRadius > 0 ? triggerRadius : typeof outerRadius === "number" && Number.isFinite(outerRadius) && outerRadius > 0 ? outerRadius : SPORE_TRAP_CONFIG.defaultTriggerRadius;
    const safeInner = typeof innerRadius === "number" && Number.isFinite(innerRadius) && innerRadius >= 0 ? Math.min(innerRadius, safeTrigger) : SPORE_TRAP_CONFIG.defaultInnerRadius;
    const safeEffect = typeof effectRadius === "number" && Number.isFinite(effectRadius) && effectRadius > 0 ? Math.max(effectRadius, safeInner) : Math.max(safeTrigger + 10, SPORE_TRAP_CONFIG.defaultEffectRadius);
    const safeWarning = typeof warningSec === "number" && Number.isFinite(warningSec) && warningSec >= 0 ? warningSec : typeof telegraphSec === "number" && Number.isFinite(telegraphSec) && telegraphSec >= 0 ? telegraphSec : SPORE_TRAP_CONFIG.defaultWarningSec;
    const safeActive = typeof activeSec === "number" && Number.isFinite(activeSec) && activeSec > 0 ? activeSec : typeof cloudSec === "number" && Number.isFinite(cloudSec) && cloudSec > 0 ? cloudSec : SPORE_TRAP_CONFIG.defaultActiveSec;
    const safeCooldown = typeof cooldownSec === "number" && Number.isFinite(cooldownSec) && cooldownSec >= 0 ? cooldownSec : SPORE_TRAP_CONFIG.defaultCooldownSec;
    const px = typeof x === "number" && Number.isFinite(x) ? x : (col + 0.5) * TILE_SIZE;
    const py = typeof y === "number" && Number.isFinite(y) ? y : (row + 0.5) * TILE_SIZE;
    return {
      id: id ?? `spore_${col}_${row}`,
      col,
      row,
      x: px,
      y: py,
      triggerRadius: safeTrigger,
      outerRadius: safeTrigger,
      innerRadius: safeInner,
      effectRadius: safeEffect,
      warningSec: safeWarning,
      activeSec: safeActive,
      cooldownSec: safeCooldown,
      empDisableSec: typeof empDisableSec === "number" && Number.isFinite(empDisableSec) && empDisableSec > 0 ? empDisableSec : SPORE_TRAP_CONFIG.defaultEmpDisableSec,
      sentryAlertRadius: typeof sentryAlertRadius === "number" && Number.isFinite(sentryAlertRadius) && sentryAlertRadius >= 0 ? sentryAlertRadius : SPORE_TRAP_CONFIG.defaultSentryAlertRadius,
      speedPenaltyMultiplier: clamp3(
        typeof speedPenaltyMultiplier === "number" && Number.isFinite(speedPenaltyMultiplier) ? speedPenaltyMultiplier : SPORE_TRAP_CONFIG.defaultSpeedPenaltyMultiplier,
        0.25,
        1
      ),
      lanternVisibilityScale: clamp3(
        typeof lanternVisibilityScale === "number" && Number.isFinite(lanternVisibilityScale) ? lanternVisibilityScale : SPORE_TRAP_CONFIG.defaultLanternVisibilityScale,
        0.3,
        1
      ),
      sneakSafe: Boolean(sneakSafe),
      sneakImmuneAll: Boolean(sneakImmuneAll),
      requireMovement: Boolean(requireMovement),
      purifiable: Boolean(purifiable),
      empImmune: Boolean(empImmune),
      permanentlyDisabled: Boolean(disabled),
      state: disabled ? SPORE_TRAP_STATES.DISABLED : SPORE_TRAP_STATES.DORMANT,
      preEmpState: null,
      empDisableTimer: 0,
      timer: 0,
      warningProgress: 0,
      activeProgress: 0,
      cooldownProgress: 0,
      isPurified: false,
      playerInside: false,
      animationTime: 0,
      particleTimer: 0,
      justTriggered: false,
      justErupted: false,
      justCooldown: false,
      justRecoveredFromEmp: false
    };
  }
  function applySporeTrapEmp(trap, durationSec = null) {
    if (!trap || trap.permanentlyDisabled || trap.empImmune) {
      return false;
    }
    const safeDuration = typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0 ? durationSec : trap.empDisableSec;
    if (safeDuration <= 0) {
      return false;
    }
    if (trap.state !== SPORE_TRAP_STATES.DISABLED) {
      trap.preEmpState = trap.state === SPORE_TRAP_STATES.COOLDOWN ? SPORE_TRAP_STATES.COOLDOWN : SPORE_TRAP_STATES.DORMANT;
    }
    trap.state = SPORE_TRAP_STATES.DISABLED;
    trap.empDisableTimer = Math.max(trap.empDisableTimer || 0, safeDuration);
    trap.timer = 0;
    trap.warningProgress = 0;
    trap.activeProgress = 0;
    trap.cooldownProgress = 0;
    trap.playerInside = false;
    trap.justRecoveredFromEmp = false;
    return true;
  }
  function recoverSporeTrapFromEmp(trap) {
    if (!trap || trap.permanentlyDisabled || trap.state !== SPORE_TRAP_STATES.DISABLED) {
      return false;
    }
    const restored = trap.preEmpState === SPORE_TRAP_STATES.COOLDOWN ? SPORE_TRAP_STATES.COOLDOWN : SPORE_TRAP_STATES.DORMANT;
    trap.state = restored;
    trap.preEmpState = null;
    trap.empDisableTimer = 0;
    trap.timer = restored === SPORE_TRAP_STATES.COOLDOWN ? Math.min(1.5, trap.cooldownSec) : 0;
    trap.cooldownProgress = 0;
    trap.warningProgress = 0;
    trap.activeProgress = 0;
    trap.justRecoveredFromEmp = true;
    return true;
  }
  function shouldTriggerSporeTrap(trap, player, tilemap = null) {
    if (!trap || !player || trap.state !== SPORE_TRAP_STATES.DORMANT || trap.isPurified) {
      return false;
    }
    const dx = player.x - trap.x;
    const dy = player.y - trap.y;
    const dist = Math.hypot(dx, dy);
    if (dist > trap.triggerRadius) {
      return false;
    }
    if (tilemap && !hasLineOfSight(trap.x, trap.y, player.x, player.y, tilemap)) {
      return false;
    }
    const speed = Math.hypot(player.vx ?? 0, player.vy ?? 0);
    const sneaking = Boolean(player.isSneaking);
    if (dist <= trap.innerRadius) {
      return !(trap.sneakImmuneAll && sneaking);
    }
    if (trap.sneakSafe && sneaking) {
      return false;
    }
    if (trap.requireMovement && speed < 8) {
      return false;
    }
    return true;
  }
  function alertNearbySentriesOnEruption(trap, sentries, tilemap) {
    if (!Array.isArray(sentries) || trap.sentryAlertRadius <= 0) {
      return;
    }
    for (let i = 0; i < sentries.length; i += 1) {
      const sentry = sentries[i];
      if (!sentry || sentry.state === SENTRY_STATES.DISABLED || sentry.canSeeTarget) {
        continue;
      }
      const dist = Math.hypot(sentry.x - trap.x, sentry.y - trap.y);
      if (dist <= trap.sentryAlertRadius) {
        triggerSentryInvestigation(sentry, trap, tilemap);
      }
    }
  }
  function updateSporeTrap(trap, dt, worldState, particlePool = null) {
    if (!trap || typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return;
    }
    trap.animationTime += dt;
    trap.justTriggered = false;
    trap.justErupted = false;
    trap.justCooldown = false;
    trap.justRecoveredFromEmp = false;
    trap.playerInside = false;
    const player = worldState?.player ?? null;
    const tilemap = worldState?.tilemap ?? null;
    const sentries = worldState?.sentries ?? null;
    const beams = worldState?.beams ?? null;
    trap.isPurified = isTrapIlluminatedByBeams(trap, beams);
    if (trap.state === SPORE_TRAP_STATES.DISABLED) {
      if (!trap.permanentlyDisabled && trap.empDisableTimer > 0) {
        trap.empDisableTimer = Math.max(0, trap.empDisableTimer - dt);
        if (trap.empDisableTimer === 0) {
          recoverSporeTrapFromEmp(trap);
        }
      }
      return;
    }
    if (trap.state === SPORE_TRAP_STATES.DORMANT) {
      if (shouldTriggerSporeTrap(trap, player, tilemap)) {
        if (trap.warningSec <= 0) {
          trap.state = SPORE_TRAP_STATES.ACTIVE;
          trap.timer = trap.activeSec;
          trap.activeProgress = 0;
          trap.justErupted = true;
          alertNearbySentriesOnEruption(trap, sentries, tilemap);
        } else {
          trap.state = SPORE_TRAP_STATES.WARNING;
          trap.timer = trap.warningSec;
          trap.warningProgress = 0;
          trap.justTriggered = true;
        }
      }
      return;
    }
    if (trap.state === SPORE_TRAP_STATES.WARNING) {
      if (trap.isPurified) {
        trap.state = SPORE_TRAP_STATES.DORMANT;
        trap.timer = 0;
        trap.warningProgress = 0;
        return;
      }
      trap.timer = Math.max(0, trap.timer - dt);
      trap.warningProgress = trap.warningSec > 0 ? clamp3(1 - trap.timer / trap.warningSec, 0, 1) : 1;
      if (particlePool) {
        trap.particleTimer += dt;
        if (trap.particleTimer >= 0.16) {
          trap.particleTimer = 0;
          particlePool.emitSpore(trap.x, trap.y - 4, "#ffaa44");
        }
      }
      if (trap.timer === 0) {
        trap.state = SPORE_TRAP_STATES.ACTIVE;
        trap.timer = trap.activeSec;
        trap.warningProgress = 0;
        trap.activeProgress = 0;
        trap.particleTimer = 0;
        trap.justErupted = true;
        alertNearbySentriesOnEruption(trap, sentries, tilemap);
        if (particlePool) {
          for (let k = 0; k < 6; k += 1) {
            const ang = k / 6 * Math.PI * 2;
            particlePool.emitSpore(
              trap.x + Math.cos(ang) * 14,
              trap.y + Math.sin(ang) * 14,
              k % 2 === 0 ? "#c4dc48" : "#f5b642"
            );
          }
        }
      }
      return;
    }
    if (trap.state === SPORE_TRAP_STATES.ACTIVE) {
      trap.timer = Math.max(0, trap.timer - dt);
      trap.activeProgress = trap.activeSec > 0 ? clamp3(1 - trap.timer / trap.activeSec, 0, 1) : 1;
      if (particlePool) {
        trap.particleTimer += dt;
        if (trap.particleTimer >= 0.12) {
          trap.particleTimer = 0;
          const a = trap.animationTime * 4.3;
          const r = Math.min(trap.effectRadius * 0.65, 10 + trap.activeProgress * 34);
          particlePool.emitSpore(
            trap.x + Math.cos(a) * r,
            trap.y + Math.sin(a) * r,
            "#b7d94a"
          );
        }
      }
      if (player) {
        const dist = Math.hypot(player.x - trap.x, player.y - trap.y);
        if (dist <= trap.effectRadius && (!tilemap || hasLineOfSight(trap.x, trap.y, player.x, player.y, tilemap))) {
          trap.playerInside = true;
        }
      }
      if (trap.timer === 0) {
        trap.activeProgress = 0;
        if (trap.cooldownSec > 0) {
          trap.state = SPORE_TRAP_STATES.COOLDOWN;
          trap.timer = trap.cooldownSec;
          trap.cooldownProgress = 0;
        } else {
          trap.state = SPORE_TRAP_STATES.DORMANT;
          trap.timer = 0;
        }
        trap.justCooldown = true;
      }
      return;
    }
    if (trap.state === SPORE_TRAP_STATES.COOLDOWN) {
      trap.timer = Math.max(0, trap.timer - dt);
      trap.cooldownProgress = trap.cooldownSec > 0 ? clamp3(1 - trap.timer / trap.cooldownSec, 0, 1) : 1;
      if (trap.timer === 0) {
        trap.state = SPORE_TRAP_STATES.DORMANT;
        trap.cooldownProgress = 0;
      }
    }
  }
  var _trapUpdateResult = {
    triggeredCount: 0,
    eruptedCount: 0,
    recoveredCount: 0,
    playerInCloud: false
  };
  function updateSporeTraps(worldState, dt, particlePool = null) {
    _trapUpdateResult.triggeredCount = 0;
    _trapUpdateResult.eruptedCount = 0;
    _trapUpdateResult.recoveredCount = 0;
    _trapUpdateResult.playerInCloud = false;
    if (!worldState || typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return _trapUpdateResult;
    }
    const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
    const player = worldState.player ?? null;
    let minSpeedPenalty = 1;
    let minVisibilityScale = 1;
    for (let i = 0; i < traps.length; i += 1) {
      const trap = traps[i];
      if (!trap) {
        continue;
      }
      updateSporeTrap(trap, dt, worldState, particlePool);
      if (trap.justTriggered) {
        _trapUpdateResult.triggeredCount += 1;
      }
      if (trap.justErupted) {
        _trapUpdateResult.eruptedCount += 1;
      }
      if (trap.justRecoveredFromEmp) {
        _trapUpdateResult.recoveredCount += 1;
      }
      if (trap.playerInside) {
        _trapUpdateResult.playerInCloud = true;
        minSpeedPenalty = Math.min(minSpeedPenalty, trap.speedPenaltyMultiplier);
        minVisibilityScale = Math.min(minVisibilityScale, trap.lanternVisibilityScale);
      }
    }
    if (player) {
      if (_trapUpdateResult.playerInCloud) {
        player.sporeEffectTimer = SPORE_TRAP_CONFIG.effectLingerSec;
        player.sporeSpeedMultiplier = minSpeedPenalty;
        player.sporeVisibilityFactor = minVisibilityScale;
        player.sporeExposure = clamp3(
          (player.sporeExposure || 0) + SPORE_TRAP_CONFIG.exposureFillRate * dt,
          0,
          1
        );
      } else {
        if ((player.sporeEffectTimer ?? 0) > 0) {
          player.sporeEffectTimer = Math.max(0, player.sporeEffectTimer - dt);
          const lingerRatio = SPORE_TRAP_CONFIG.effectLingerSec > 0 ? player.sporeEffectTimer / SPORE_TRAP_CONFIG.effectLingerSec : 0;
          player.sporeSpeedMultiplier = 1 - (1 - player.sporeSpeedMultiplier) * lingerRatio;
          player.sporeVisibilityFactor = 1 - (1 - player.sporeVisibilityFactor) * lingerRatio;
          if (player.sporeEffectTimer === 0) {
            player.sporeSpeedMultiplier = 1;
            player.sporeVisibilityFactor = 1;
          }
        } else {
          player.sporeSpeedMultiplier = 1;
          player.sporeVisibilityFactor = 1;
        }
        if ((player.sporeExposure ?? 0) > 0) {
          player.sporeExposure = Math.max(
            0,
            player.sporeExposure - SPORE_TRAP_CONFIG.exposureDecayRate * dt
          );
        }
      }
    }
    return _trapUpdateResult;
  }

  // src/render/beamRenderer.js
  var BEAM_COLORS = Object.freeze({
    [WAVELENGTHS.CYAN]: { main: "#3be8d0", core: "#dcfff9", glow: "rgba(59, 232, 208, 0.35)" },
    [WAVELENGTHS.AMBER]: { main: "#f5b642", core: "#fff4d6", glow: "rgba(245, 182, 66, 0.35)" },
    [WAVELENGTHS.MAGENTA]: { main: "#ff5cb8", core: "#ffe0f2", glow: "rgba(255, 92, 184, 0.35)" }
  });
  function drawColorblindMarker(ctx, x, y, wavelength, size) {
    ctx.beginPath();
    if (wavelength === WAVELENGTHS.AMBER) {
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size * 0.9, y + size * 0.75);
      ctx.lineTo(x - size * 0.9, y + size * 0.75);
      ctx.closePath();
    } else if (wavelength === WAVELENGTHS.MAGENTA) {
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size, y);
      ctx.closePath();
    } else {
      ctx.arc(x, y, size * 0.8, 0, Math.PI * 2);
    }
  }
  function renderReceptors(ctx, receptors = [], accessibility = null, time = 0) {
    if (!ctx || !Array.isArray(receptors) || receptors.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const showSymbols = accessibility?.colorblindSymbols !== false;
    for (let i = 0; i < receptors.length; i += 1) {
      const rec = receptors[i];
      const palette = BEAM_COLORS[rec.wavelength] ?? BEAM_COLORS[WAVELENGTHS.CYAN];
      const radius = rec.radius ?? 11;
      const pulse = 0.5 + 0.5 * Math.sin((rec.pulsePhase ?? time) + i);
      ctx.save();
      ctx.translate(rec.x, rec.y);
      if (rec.active || rec.charge > 0.05) {
        const glowRadius = radius + 8 + (rec.active ? 5 + pulse * 3 : rec.charge * 4);
        ctx.fillStyle = palette.main;
        ctx.globalAlpha = rec.active ? 0.24 + pulse * 0.1 : 0.14 * rec.charge;
        ctx.beginPath();
        ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = "#101a27";
      ctx.strokeStyle = highContrast ? "#ffffff" : rec.active ? palette.main : "#486077";
      ctx.lineWidth = highContrast ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (rec.charge > 0) {
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 3.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rec.charge);
        ctx.stroke();
      }
      if (rec.latched) {
        ctx.strokeStyle = rec.latchedLocked ? "#ffe48f" : "rgba(180, 204, 224, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, radius + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = rec.active ? palette.core : palette.main;
      ctx.globalAlpha = rec.active ? 0.95 : 0.5 + rec.charge * 0.4;
      if (showSymbols) {
        drawColorblindMarker(ctx, 0, 0, rec.wavelength, 5.2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  function renderBeams(ctx, beams = [], accessibility = null, time = 0) {
    if (!ctx || !Array.isArray(beams) || beams.length === 0) {
      return;
    }
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    const colorblind = accessibility?.colorblindSymbols !== false;
    const highContrast = Boolean(accessibility?.highContrast);
    const shimmer = reducedMotion ? 0 : Math.sin(time * 7) * 0.08;
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < beams.length; i += 1) {
      const seg = beams[i];
      const palette = BEAM_COLORS[seg.wavelength] ?? BEAM_COLORS[WAVELENGTHS.CYAN];
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = palette.main;
      ctx.globalAlpha = (highContrast ? 0.34 : 0.22) + shimmer * 0.4;
      ctx.lineWidth = highContrast ? 11 : 9;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
      ctx.globalAlpha = 0.72 + shimmer;
      ctx.lineWidth = 4.2;
      if (colorblind) {
        if (seg.wavelength === WAVELENGTHS.AMBER) {
          ctx.setLineDash([10, 5]);
        } else if (seg.wavelength === WAVELENGTHS.MAGENTA) {
          ctx.setLineDash([4, 4]);
        } else {
          ctx.setLineDash([]);
        }
        if (!reducedMotion) {
          ctx.lineDashOffset = -(time * 42);
        }
      }
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = palette.core;
      ctx.globalAlpha = 0.94;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
      const flareRadius = seg.hitKind === "receptor" ? 6.5 : seg.hitKind === "prism" ? 5.2 : 4.2;
      ctx.fillStyle = palette.main;
      ctx.globalAlpha = 0.48;
      ctx.beginPath();
      ctx.arc(seg.x2, seg.y2, flareRadius + shimmer * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.core;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(seg.x2, seg.y2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // src/render/environmentRenderer.js
  var COLOR_CHANNEL_CACHE = /* @__PURE__ */ new Map();
  function tileHash(col, row, salt = 0) {
    let h = col * 374761393 + row * 668265263 + salt * 1442695041 | 0;
    h = (h ^ h >>> 13) * 1274126177 | 0;
    h = h ^ h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function colorChannels(color) {
    const key = typeof color === "string" ? color : "";
    const cached = COLOR_CHANNEL_CACHE.get(key);
    if (cached) {
      return cached;
    }
    const match = /^#?([\da-f]{6})$/i.exec(key);
    if (!match) {
      COLOR_CHANNEL_CACHE.set(key, "59, 232, 208");
      return "59, 232, 208";
    }
    const value = Number.parseInt(match[1], 16);
    const channels = `${value >> 16 & 255}, ${value >> 8 & 255}, ${value & 255}`;
    COLOR_CHANNEL_CACHE.set(key, channels);
    return channels;
  }
  var EnvironmentRenderer = class {
    constructor() {
      this._cacheCanvas = null;
      this._cacheCtx = null;
      this._cacheDirty = true;
      this._cachedTilemap = null;
      this._cachedLevelId = null;
      this._cachedHighContrast = false;
      this._glowAnchors = [];
      this.time = 0;
    }
    invalidateCache() {
      this._cacheDirty = true;
    }
    update(dt) {
      if (typeof dt === "number" && Number.isFinite(dt) && dt > 0) {
        this.time += dt;
      }
    }
    _ensureCache(tilemap, level, highContrast) {
      const levelId = level?.id ?? null;
      if (!this._cacheDirty && this._cachedTilemap === tilemap && this._cachedLevelId === levelId && this._cachedHighContrast === highContrast) {
        return;
      }
      this._cachedTilemap = tilemap;
      this._cachedLevelId = levelId;
      this._cachedHighContrast = highContrast;
      this._cacheDirty = false;
      this._glowAnchors.length = 0;
      if (!tilemap) {
        return;
      }
      if (typeof document !== "undefined" && typeof document.createElement === "function") {
        if (!this._cacheCanvas) {
          this._cacheCanvas = document.createElement("canvas");
          this._cacheCtx = this._cacheCanvas.getContext("2d");
        }
        if (this._cacheCanvas && this._cacheCtx) {
          if (this._cacheCanvas.width !== tilemap.width || this._cacheCanvas.height !== tilemap.height) {
            this._cacheCanvas.width = tilemap.width;
            this._cacheCanvas.height = tilemap.height;
          }
          this._drawStaticChamber(this._cacheCtx, tilemap, level, highContrast);
        }
      }
    }
    renderStatic(ctx, worldState, accessibility = null) {
      if (!ctx || !worldState?.tilemap) {
        return;
      }
      const { tilemap, level } = worldState;
      const highContrast = Boolean(accessibility?.highContrast);
      this._ensureCache(tilemap, level, highContrast);
      if (this._cacheCanvas && this._cacheCtx) {
        ctx.drawImage(this._cacheCanvas, 0, 0);
      } else {
        this._drawStaticChamber(ctx, tilemap, level, highContrast);
      }
      this._renderMushroomGlows(ctx, level, accessibility);
      this._renderSpawnThreshold(ctx, level);
    }
    renderLighting(ctx, worldState, accessibility = null) {
      if (!ctx || !worldState?.tilemap || !worldState?.player) {
        return;
      }
      const { tilemap, level, player } = worldState;
      const highContrast = Boolean(accessibility?.highContrast);
      const baseDark = level?.palette?.ambientDarkness ?? 0.68;
      const darkness = highContrast ? baseDark * 0.42 : baseDark * 0.72;
      const visScale = Math.max(0.35, Math.min(1, player.sporeVisibilityFactor ?? 1));
      const innerRadius = (player.lanternBright ? PLAYER_CONFIG.lanternRadiusBright * 0.85 : PLAYER_CONFIG.lanternRadiusDim * 0.75) * visScale;
      const outerRadius = (player.lanternBright ? 270 : 165) * visScale;
      const maxR = Math.max(tilemap.width, tilemap.height, outerRadius + 40);
      ctx.save();
      const grad = ctx.createRadialGradient(
        player.x,
        player.y,
        innerRadius * 0.45,
        player.x,
        player.y,
        outerRadius
      );
      grad.addColorStop(0, "rgba(3, 5, 10, 0)");
      grad.addColorStop(0.55, `rgba(3, 5, 10, ${(darkness * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(3, 5, 10, ${darkness.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(-tilemap.tileSize * 4, -tilemap.tileSize * 4, maxR + tilemap.tileSize * 8, maxR + tilemap.tileSize * 8);
      const pulse = accessibility?.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 0.38);
      const ambientAlpha = (highContrast ? 0.025 : 0.045 + pulse * 0.012).toFixed(3);
      const rgb = colorChannels(level?.palette?.accentGlow);
      const ambient = ctx.createRadialGradient(
        tilemap.width * 0.5,
        tilemap.height * 0.5,
        0,
        tilemap.width * 0.5,
        tilemap.height * 0.5,
        Math.max(tilemap.width, tilemap.height) * 0.78
      );
      ambient.addColorStop(0, `rgba(${rgb}, ${ambientAlpha})`);
      ambient.addColorStop(0.58, `rgba(${rgb}, ${(Number(ambientAlpha) * 0.42).toFixed(3)})`);
      ambient.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, tilemap.width, tilemap.height);
      ctx.restore();
    }
    _drawStaticChamber(ctx, tilemap, level, highContrast) {
      const floorTint = level?.palette?.floorTint ?? "#101722";
      const wallTint = level?.palette?.wallTint ?? "#1c2838";
      const accentGlow = level?.palette?.accentGlow ?? "#3be8d0";
      const ts = tilemap.tileSize;
      ctx.save();
      ctx.fillStyle = floorTint;
      ctx.fillRect(0, 0, tilemap.width, tilemap.height);
      for (let row = 0; row < tilemap.rows; row += 1) {
        for (let col = 0; col < tilemap.cols; col += 1) {
          const tile = tilemap.getTile(col, row);
          const x = col * ts;
          const y = row * ts;
          const h1 = tileHash(col, row, 1);
          const h2 = tileHash(col, row, 2);
          const h3 = tileHash(col, row, 3);
          if (tile === TILE_TYPES.CHASM) {
            this._drawChasmTile(ctx, tilemap, col, row, x, y, ts, h1, h2, highContrast);
          } else if (tile === TILE_TYPES.WALL) {
            this._drawWallTile(ctx, tilemap, col, row, x, y, ts, wallTint, accentGlow, h1, h2, h3, highContrast);
          } else if (tile === TILE_TYPES.PILLAR) {
            this._drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3);
            this._drawPillarTile(ctx, x, y, ts, accentGlow, h1, highContrast);
          } else {
            this._drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3);
            if (tile === TILE_TYPES.SHIELDED_FLOOR) {
              this._drawShieldedFloorDetail(ctx, x, y, ts);
            } else if (tile === TILE_TYPES.CHECKPOINT) {
              this._drawCheckpointDetail(ctx, x, y, ts, accentGlow);
            }
          }
        }
      }
      ctx.restore();
    }
    _drawFloorTile(ctx, x, y, ts, floorTint, accentGlow, h1, h2, h3) {
      ctx.fillStyle = floorTint;
      ctx.fillRect(x, y, ts, ts);
      if (h1 > 0.52) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
        ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2);
      } else if (h1 < 0.28) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
        ctx.fillRect(x + 1, y + 1, ts - 2, ts - 2);
      }
      ctx.strokeStyle = "rgba(59, 232, 208, 0.045)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, ts - 1, ts - 1);
      if (h2 > 0.68) {
        ctx.strokeStyle = "rgba(4, 7, 12, 0.45)";
        ctx.beginPath();
        ctx.moveTo(x + 6 + h1 * 8, y + 8 + h3 * 6);
        ctx.lineTo(x + 14 + h2 * 8, y + 16 + h1 * 6);
        ctx.stroke();
      }
      if (h3 > 0.78) {
        ctx.fillStyle = accentGlow;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.arc(x + 6 + h1 * 20, y + 6 + h2 * 20, 1.3 + h3 * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    _drawShieldedFloorDetail(ctx, x, y, ts) {
      ctx.strokeStyle = "rgba(212, 157, 59, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4.5, y + 4.5, ts - 9, ts - 9);
      ctx.fillStyle = "rgba(212, 157, 59, 0.08)";
      ctx.fillRect(x + 5, y + 5, ts - 10, ts - 10);
    }
    _drawCheckpointDetail(ctx, x, y, ts, accentGlow) {
      ctx.strokeStyle = accentGlow;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x + ts * 0.5, y + ts * 0.5, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    _drawChasmTile(ctx, tilemap, col, row, x, y, ts, h1, h2, highContrast) {
      ctx.fillStyle = "#03050a";
      ctx.fillRect(x, y, ts, ts);
      ctx.strokeStyle = "rgba(24, 46, 72, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 10 + h1 * 12);
      ctx.lineTo(x + ts - 4, y + 8 + h2 * 14);
      ctx.stroke();
      const edgeColor = highContrast ? "rgba(92, 224, 255, 0.65)" : "rgba(54, 148, 198, 0.32)";
      ctx.fillStyle = edgeColor;
      if (tilemap.getTile(col, row - 1) !== TILE_TYPES.CHASM) {
        ctx.fillRect(x, y, ts, 2);
      }
      if (tilemap.getTile(col, row + 1) !== TILE_TYPES.CHASM) {
        ctx.fillRect(x, y + ts - 2, ts, 2);
      }
      if (tilemap.getTile(col - 1, row) !== TILE_TYPES.CHASM) {
        ctx.fillRect(x, y, 2, ts);
      }
      if (tilemap.getTile(col + 1, row) !== TILE_TYPES.CHASM) {
        ctx.fillRect(x + ts - 2, y, 2, ts);
      }
    }
    _drawWallTile(ctx, tilemap, col, row, x, y, ts, wallTint, accentGlow, h1, h2, h3, highContrast) {
      ctx.fillStyle = wallTint;
      ctx.fillRect(x, y, ts, ts);
      ctx.fillStyle = "rgba(4, 7, 13, 0.42)";
      ctx.fillRect(x + 3, y + 3, ts - 6, ts - 6);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 5 + h1 * 10, y + 5);
      ctx.lineTo(x + 9 + h2 * 12, y + 14 + h3 * 10);
      ctx.stroke();
      const ridgeColor = highContrast ? "#68fff0" : accentGlow;
      const ridgeAlpha = highContrast ? 0.85 : 0.28;
      ctx.fillStyle = ridgeColor;
      ctx.globalAlpha = ridgeAlpha;
      const openTop = !tilemap.isTileSolid(col, row - 1);
      const openBottom = !tilemap.isTileSolid(col, row + 1);
      const openLeft = !tilemap.isTileSolid(col - 1, row);
      const openRight = !tilemap.isTileSolid(col + 1, row);
      if (openTop) ctx.fillRect(x, y, ts, 2);
      if (openBottom) ctx.fillRect(x, y + ts - 2, ts, 2);
      if (openLeft) ctx.fillRect(x, y, 2, ts);
      if (openRight) ctx.fillRect(x + ts - 2, y, 2, ts);
      ctx.globalAlpha = 1;
      if ((openBottom || openRight || openLeft) && h3 > 0.72) {
        const capX = x + 8 + h1 * 16;
        const capY = openBottom ? y + ts - 5 : y + 8 + h2 * 14;
        const capRadius = 2.6 + h1 * 2;
        ctx.fillStyle = accentGlow;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(capX, capY, capRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        this._glowAnchors.push({ x: capX, y: capY, r: capRadius * 3.4, phase: h2 * Math.PI * 2 });
      }
    }
    _drawPillarTile(ctx, x, y, ts, accentGlow, h1, highContrast) {
      const cx = x + ts * 0.5;
      const cy = y + ts * 0.5;
      ctx.fillStyle = "#182433";
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#25394d";
      ctx.strokeStyle = highContrast ? "#ffe082" : "rgba(245, 182, 66, 0.55)";
      ctx.lineWidth = highContrast ? 2 : 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accentGlow;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(cx + (h1 - 0.5) * 6, cy - 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    _renderMushroomGlows(ctx, level, accessibility = null) {
      if (this._glowAnchors.length === 0) {
        return;
      }
      const accentGlow = level?.palette?.accentGlow ?? "#3be8d0";
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = accentGlow;
      for (let i = 0; i < this._glowAnchors.length; i += 1) {
        const a = this._glowAnchors[i];
        const pulse = accessibility?.reducedMotion ? 0.135 : 0.1 + 0.07 * Math.sin(this.time * 1.8 + a.phase);
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    _renderSpawnThreshold(ctx, level) {
      const spawn = level?.spawn;
      if (!spawn) {
        return;
      }
      const sx = (spawn.col + 0.5) * TILE_SIZE;
      const sy = (spawn.row + 0.5) * TILE_SIZE;
      const accentGlow = level?.palette?.accentGlow ?? "#3be8d0";
      ctx.save();
      ctx.strokeStyle = accentGlow;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  // src/render/hyphaeRenderer.js
  function renderBridgeTile(ctx, col, row, ts, bridge, player, accessibility, time) {
    const x = col * ts;
    const y = row * ts;
    const cx = x + ts * 0.5;
    const cy = y + ts * 0.5;
    const progress = bridge.revealProgress;
    const highContrast = Boolean(accessibility?.highContrast);
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(bridge.pulsePhase + col * 0.7 + row * 0.5);
    if (progress <= 0.02) {
      const hintAlpha = player?.lanternBright ? 0.38 : 0.1;
      ctx.save();
      ctx.strokeStyle = highContrast ? "#7ef2ff" : "#3be8d0";
      ctx.globalAlpha = hintAlpha;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 4]);
      ctx.strokeRect(x + 4, y + 4, ts - 8, ts - 8);
      ctx.setLineDash([]);
      ctx.fillStyle = "#3be8d0";
      ctx.beginPath();
      ctx.arc(x + 5, cy, 1.8, 0, Math.PI * 2);
      ctx.arc(x + ts - 5, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    let flickerAlpha = 1;
    let strandColor = "#3be8d0";
    let coreColor = "#b9fff4";
    if (bridge.isFlickering) {
      const blink = reducedMotion ? 0.6 : 0.45 + 0.55 * Math.abs(Math.sin(time * 20));
      flickerAlpha = blink;
      strandColor = "#ff8b4d";
      coreColor = "#ffe2b8";
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress) * flickerAlpha;
    const padInset = (1 - Math.min(1, progress)) * 8 + 2;
    ctx.fillStyle = bridge.isFlickering ? "rgba(84, 38, 22, 0.78)" : `rgba(18, 56, 62, ${(0.72 + pulse * 0.14).toFixed(3)})`;
    ctx.fillRect(x + 1, y + padInset, ts - 2, ts - padInset * 2);
    ctx.strokeStyle = highContrast ? "#ffffff" : strandColor;
    ctx.lineWidth = highContrast ? 2 : 1.4;
    ctx.strokeRect(x + 1.5, y + padInset + 0.5, ts - 3, ts - padInset * 2 - 1);
    ctx.strokeStyle = coreColor;
    ctx.globalAlpha = Math.min(1, progress) * flickerAlpha * (0.55 + pulse * 0.25);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 8);
    ctx.bezierCurveTo(cx - 4, cy + 7, cx + 4, cy - 7, x + ts - 2, y + ts - 8);
    ctx.moveTo(x + 2, y + ts - 8);
    ctx.bezierCurveTo(cx - 4, cy - 7, cx + 4, cy + 7, x + ts - 2, y + 8);
    ctx.stroke();
    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(cx - 6, cy, 1.8, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  function renderCorridorTile(ctx, col, row, ts, bridge, player, accessibility) {
    const x = col * ts;
    const y = row * ts;
    const progress = bridge.revealProgress;
    const highContrast = Boolean(accessibility?.highContrast);
    if (progress <= 0.02) {
      if (!player?.lanternBright && !highContrast) {
        return;
      }
      ctx.save();
      ctx.strokeStyle = "rgba(245, 182, 66, 0.28)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x + 3, y + 3, ts - 6, ts - 6);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress);
    ctx.fillStyle = "rgba(59, 232, 208, 0.14)";
    ctx.fillRect(x + 2, y + 2, ts - 4, ts - 4);
    ctx.strokeStyle = highContrast ? "#9effef" : "rgba(59, 232, 208, 0.55)";
    ctx.lineWidth = highContrast ? 1.8 : 1.1;
    ctx.strokeRect(x + 2.5, y + 2.5, ts - 5, ts - 5);
    ctx.strokeStyle = "rgba(184, 255, 243, 0.35)";
    ctx.beginPath();
    ctx.moveTo(x + 5, y + ts * 0.5);
    ctx.lineTo(x + ts - 5, y + ts * 0.5);
    ctx.moveTo(x + ts * 0.5, y + 5);
    ctx.lineTo(x + ts * 0.5, y + ts - 5);
    ctx.stroke();
    ctx.restore();
  }
  function renderHyphaeNetwork(ctx, bridges = [], player = null, accessibility = null, time = 0) {
    if (!ctx || !Array.isArray(bridges) || bridges.length === 0) {
      return;
    }
    const ts = TILE_SIZE;
    for (let i = 0; i < bridges.length; i += 1) {
      const bridge = bridges[i];
      if (!bridge || !Array.isArray(bridge.tiles)) {
        continue;
      }
      for (let j = 0; j < bridge.tiles.length; j += 1) {
        const tile = bridge.tiles[j];
        if (bridge.kind === HYPHAE_KINDS.CORRIDOR) {
          renderCorridorTile(ctx, tile.col, tile.row, ts, bridge, player, accessibility);
        } else {
          renderBridgeTile(ctx, tile.col, tile.row, ts, bridge, player, accessibility, time);
        }
      }
    }
  }
  function renderExitPortal(ctx, portal, accessibility = null) {
    if (!ctx || !portal) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const pulse = 0.5 + 0.5 * Math.sin(portal.pulsePhase);
    const bloom = portal.bloomProgress ?? 0;
    ctx.save();
    ctx.translate(portal.x, portal.y);
    ctx.fillStyle = "#0d1522";
    ctx.strokeStyle = portal.open ? "#3be8d0" : highContrast ? "#b4c6d8" : "#3a4e64";
    ctx.lineWidth = highContrast ? 2.2 : 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (bloom > 0.02) {
      ctx.fillStyle = `rgba(59, 232, 208, ${(0.28 + pulse * 0.2).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 12 * bloom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d4fff8";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 7 * bloom, portal.pulsePhase, portal.pulsePhase + Math.PI * 1.4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(245, 182, 66, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // src/render/particles.js
  var DEFAULT_COLORS = ["#3be8d0", "#2cc4b0", "#f5b642", "#70b4ff"];
  function seededUnit(seed) {
    const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
  }
  var ParticlePool = class {
    constructor(capacity = 90, fxCapacity = 48) {
      this.capacity = capacity;
      this.fxCapacity = fxCapacity;
      this.time = 0;
      this.boundsWidth = CANVAS_WIDTH;
      this.boundsHeight = CANVAS_HEIGHT;
      this._fxCursor = 0;
      this.particles = Array.from({ length: capacity }, (_, i) => ({
        active: false,
        x: 0,
        y: 0,
        speedY: -8,
        driftAmp: 8,
        driftFreq: 0.6,
        phase: i * 0.5,
        radius: 1.5,
        alpha: 0.3,
        color: DEFAULT_COLORS[i % DEFAULT_COLORS.length]
      }));
      this.fxParticles = Array.from({ length: fxCapacity }, (_, i) => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 2,
        life: 0,
        maxLife: 1,
        color: DEFAULT_COLORS[i % DEFAULT_COLORS.length],
        kind: "spore"
      }));
    }
    seedAmbientSpores(width = CANVAS_WIDTH, height = CANVAS_HEIGHT, accentColor = "#3be8d0") {
      this.boundsWidth = width > 0 ? width : CANVAS_WIDTH;
      this.boundsHeight = height > 0 ? height : CANVAS_HEIGHT;
      const palette = [accentColor, accentColor, "#3be8d0", "#f5b642"];
      for (let i = 0; i < this.capacity; i += 1) {
        const p = this.particles[i];
        const r1 = seededUnit(i * 3 + 1);
        const r2 = seededUnit(i * 3 + 2);
        const r3 = seededUnit(i * 3 + 3);
        p.active = true;
        p.x = r1 * this.boundsWidth;
        p.y = r2 * this.boundsHeight;
        p.speedY = -(4 + r3 * 10);
        p.driftAmp = 4 + r1 * 9;
        p.driftFreq = 0.4 + r2 * 0.7;
        p.phase = r3 * Math.PI * 2;
        p.radius = 1 + r1 * 1.8;
        p.alpha = 0.16 + r2 * 0.34;
        p.color = palette[i % palette.length];
      }
      for (let i = 0; i < this.fxCapacity; i += 1) {
        this.fxParticles[i].active = false;
      }
    }
    emitSpore(x, y, color = "#3be8d0") {
      if (this.fxCapacity === 0) {
        return;
      }
      const seed = (this._fxCursor + 1) * 17 + Math.round(x + y);
      const r1 = seededUnit(seed);
      const r2 = seededUnit(seed + 5);
      const angle = r1 * Math.PI * 2;
      const speed = 10 + r2 * 18;
      this._emitFx(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 8,
        1.6 + r1 * 1.6,
        0.65 + r2 * 0.45,
        color,
        "spore"
      );
    }
    emitBeamImpact(x, y, color = "#3be8d0") {
      const seed = this._fxCursor + Math.round(x * 3 + y * 5);
      for (let i = 0; i < 5; i += 1) {
        const angle = i / 5 * Math.PI * 2 + seededUnit(seed + i) * 0.4;
        const speed = 24 + seededUnit(seed + i + 7) * 30;
        this._emitFx(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1 + seededUnit(seed + i + 13),
          0.2 + seededUnit(seed + i + 19) * 0.2,
          color,
          "spark"
        );
      }
    }
    emitEmpPulse(x, y, color = "#72eaff") {
      const seed = this._fxCursor + Math.round(x + y);
      for (let i = 0; i < 10; i += 1) {
        const angle = i / 10 * Math.PI * 2 + seededUnit(seed + i) * 0.18;
        const speed = 38 + seededUnit(seed + i + 11) * 28;
        this._emitFx(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.2 + seededUnit(seed + i + 23) * 1.2,
          0.32 + seededUnit(seed + i + 31) * 0.22,
          color,
          "emp"
        );
      }
    }
    emitPortalBloom(portal, color = "#3be8d0") {
      if (!portal || this.fxCapacity === 0) {
        return;
      }
      const seed = this._fxCursor + Math.round(portal.x + portal.y);
      for (let i = 0; i < 12; i += 1) {
        const angle = i / 12 * Math.PI * 2 + seededUnit(seed + i) * 0.25;
        const speed = 12 + seededUnit(seed + i + 17) * 18;
        const tangent = (i % 2 === 0 ? 1 : -1) * 8;
        this._emitFx(
          portal.x,
          portal.y,
          Math.cos(angle) * speed - Math.sin(angle) * tangent,
          Math.sin(angle) * speed + Math.cos(angle) * tangent,
          1.1 + seededUnit(seed + i + 29) * 1.2,
          0.55 + seededUnit(seed + i + 37) * 0.35,
          color,
          "portal"
        );
      }
    }
    emitBridgeBloom(bridge, color = "#3be8d0", tileSize = TILE_SIZE) {
      if (!bridge || !Array.isArray(bridge.tiles)) {
        return;
      }
      for (let i = 0; i < bridge.tiles.length; i += 1) {
        const t = bridge.tiles[i];
        const cx = (t.col + 0.5) * tileSize;
        const cy = (t.row + 0.5) * tileSize;
        this.emitSpore(cx - 5, cy - 4, color);
        this.emitSpore(cx + 5, cy + 4, "#9effef");
      }
    }
    _emitFx(x, y, vx, vy, radius, life, color, kind) {
      if (this.fxCapacity === 0) {
        return;
      }
      const slot = this.fxParticles[this._fxCursor];
      this._fxCursor = (this._fxCursor + 1) % this.fxCapacity;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.radius = radius;
      slot.maxLife = life;
      slot.life = life;
      slot.color = color;
      slot.kind = kind;
    }
    update(dt, reducedMotion = false) {
      if (typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
        return;
      }
      const motionScale = reducedMotion ? 0.2 : 1;
      this.time += dt * motionScale;
      for (let i = 0; i < this.capacity; i += 1) {
        const p = this.particles[i];
        if (!p.active) {
          continue;
        }
        p.y += p.speedY * dt * motionScale;
        if (p.y < -10) {
          p.y = this.boundsHeight + 10;
        }
      }
      for (let i = 0; i < this.fxCapacity; i += 1) {
        const fp = this.fxParticles[i];
        if (!fp.active) {
          continue;
        }
        fp.life -= dt;
        if (fp.life <= 0) {
          fp.active = false;
          continue;
        }
        fp.x += fp.vx * dt * motionScale;
        fp.y += fp.vy * dt * motionScale;
        fp.vx *= 0.96;
        fp.vy *= 0.96;
      }
    }
    render(ctx) {
      if (!ctx) {
        return;
      }
      ctx.save();
      for (let i = 0; i < this.capacity; i += 1) {
        const p = this.particles[i];
        if (!p.active) {
          continue;
        }
        const swayX = p.x + Math.sin(this.time * p.driftFreq + p.phase) * p.driftAmp;
        const flicker = 0.75 + 0.25 * Math.sin(this.time * 2 + p.phase);
        const alpha = p.alpha * flicker;
        ctx.globalAlpha = alpha * 0.32;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(swayX, p.y, p.radius * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(swayX, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < this.fxCapacity; i += 1) {
        const fp = this.fxParticles[i];
        if (!fp.active) {
          continue;
        }
        const alpha = Math.max(0, fp.life / fp.maxLife);
        ctx.fillStyle = fp.color;
        if (fp.kind === "spore") {
          ctx.globalAlpha = alpha * 0.35;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, fp.radius * 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = alpha * 0.9;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, fp.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = alpha * 0.42;
          ctx.lineWidth = Math.max(0.8, fp.radius * 0.9);
          ctx.beginPath();
          ctx.moveTo(fp.x - fp.vx * 0.035, fp.y - fp.vy * 0.035);
          ctx.lineTo(fp.x, fp.y);
          ctx.strokeStyle = fp.color;
          ctx.stroke();
          ctx.globalAlpha = alpha * 0.85;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, fp.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  };

  // src/render/playerRenderer.js
  function renderPlayer(ctx, player, accessibility = null) {
    if (!ctx || !player) {
      return;
    }
    const isIdle = player.animationState === PLAYER_ANIMATION_STATES.IDLE;
    const isSneaking = player.animationState === PLAYER_ANIMATION_STATES.SNEAK;
    const highContrast = Boolean(accessibility?.highContrast);
    const idleBreath = Math.sin(player.animationTime * 2.6);
    const stridePhase = Math.sin(player.walkCycle);
    const bobOffset = isIdle ? idleBreath * 0.6 : Math.abs(stridePhase) * (isSneaking ? 1.1 : 1.8);
    const crouchScale = isSneaking ? 0.9 : 1;
    const visScale = Math.max(0.35, Math.min(1, player.sporeVisibilityFactor ?? 1));
    const baseAura = (player.lanternBright ? PLAYER_CONFIG.lanternRadiusBright : PLAYER_CONFIG.lanternRadiusDim) * visScale;
    const auraRadius = baseAura + idleBreath * (player.lanternBright ? 3.5 : 1.5);
    ctx.save();
    ctx.translate(player.x, player.y);
    const auraGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, auraRadius);
    if (player.lanternBright) {
      auraGrad.addColorStop(0, "rgba(59, 232, 208, 0.30)");
      auraGrad.addColorStop(0.55, "rgba(42, 184, 172, 0.12)");
      auraGrad.addColorStop(1, "rgba(18, 44, 56, 0)");
    } else {
      auraGrad.addColorStop(0, "rgba(59, 232, 208, 0.14)");
      auraGrad.addColorStop(0.65, "rgba(30, 108, 114, 0.05)");
      auraGrad.addColorStop(1, "rgba(12, 26, 36, 0)");
    }
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(2, 4, 8, 0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 4 + bobOffset * 0.25, 11 * crouchScale, 7.5 * crouchScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(player.facingAngle);
    ctx.scale(crouchScale, crouchScale);
    ctx.translate(0, -bobOffset * 0.35);
    if (!isIdle) {
      const stride = stridePhase * (isSneaking ? 3.2 : 4.6);
      ctx.fillStyle = "#1b2836";
      ctx.beginPath();
      ctx.ellipse(stride, -5.5, 3.8, 2.3, 0, 0, Math.PI * 2);
      ctx.ellipse(-stride, 5.5, 3.8, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = isSneaking ? "#1a3542" : "#214858";
    ctx.strokeStyle = highContrast ? "#e8fffb" : "#3be8d0";
    ctx.lineWidth = highContrast ? 2 : 1.25;
    ctx.beginPath();
    ctx.ellipse(-1, 0, 9.5, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#9a712c";
    ctx.strokeStyle = "#e2b659";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-8.5, -5.2, 5.5, 10.4, 2) : ctx.rect(-8.5, -5.2, 5.5, 10.4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#2d5c6c";
    ctx.beginPath();
    ctx.arc(2, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d49d3b";
    ctx.fillRect(5.5, -2.2, 4.2, 4.4);
    ctx.fillStyle = player.lanternBright ? "#9effef" : "#3be8d0";
    ctx.beginPath();
    ctx.arc(9.5, 0, player.lanternBright ? 2.8 : 1.9, 0, Math.PI * 2);
    ctx.fill();
    if (isSneaking) {
      ctx.strokeStyle = "rgba(130, 224, 210, 0.35)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // src/render/prismRenderer.js
  var WAVELENGTH_COLORS = Object.freeze({
    [WAVELENGTHS.CYAN]: "#3be8d0",
    [WAVELENGTHS.AMBER]: "#f5b642",
    [WAVELENGTHS.MAGENTA]: "#ff5cb8"
  });
  function renderEmitters(ctx, emitters = [], accessibility = null) {
    if (!ctx || !Array.isArray(emitters) || emitters.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    for (let i = 0; i < emitters.length; i += 1) {
      const em = emitters[i];
      const color = WAVELENGTH_COLORS[em.wavelength] ?? WAVELENGTH_COLORS[WAVELENGTHS.CYAN];
      const angle = em.dir * (Math.PI / 4);
      ctx.save();
      ctx.translate(em.x, em.y);
      ctx.fillStyle = "#182433";
      ctx.strokeStyle = highContrast ? "#ffffff" : "#c9973e";
      ctx.lineWidth = highContrast ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e6f6f3";
      ctx.fillRect(5, -2.5, 6, 5);
      ctx.restore();
    }
  }
  function renderPrisms(ctx, prisms = [], accessibility = null) {
    if (!ctx || !Array.isArray(prisms) || prisms.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      const isSplitter = prism.kind === PRISM_KINDS.SPLITTER;
      const isLocked = prism.empLockTimer > 0 || prism.rotatable === false;
      ctx.save();
      ctx.translate(prism.x, prism.y);
      if (prism.isHighlighted || prism.interactFlash > 0) {
        const ringAlpha = prism.interactFlash > 0 ? 0.55 * prism.interactFlash + 0.25 : 0.45;
        ctx.strokeStyle = isLocked ? "#ff6b6b" : "#3be8d0";
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, (prism.radius ?? 11) + 5 + prism.interactFlash * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (prism.empLockTimer > 0) {
        ctx.strokeStyle = "rgba(92, 228, 255, 0.8)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, (prism.radius ?? 11) + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = "#15202e";
      ctx.strokeStyle = highContrast ? "#e8fffb" : isLocked ? "#6f7e91" : "#8b6a32";
      ctx.lineWidth = highContrast ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, prism.radius ?? 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(prism.visualAngle);
      if (isSplitter) {
        ctx.fillStyle = isLocked ? "#4e5f73" : "#2a7f9e";
        ctx.strokeStyle = isLocked ? "#8ca0b8" : "#7ef2ff";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-8, 0);
        ctx.lineTo(0, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        const splitRad = (prism.splitOffset ?? 2) * (Math.PI / 4);
        const dirs = [-splitRad, splitRad];
        ctx.fillStyle = isLocked ? "#9bb0c7" : "#e6fffb";
        for (let j = 0; j < dirs.length; j += 1) {
          ctx.save();
          ctx.rotate(dirs[j]);
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(6.5, -3);
          ctx.lineTo(6.5, 3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else {
        ctx.fillStyle = isLocked ? "#4e5f73" : "#236e6c";
        ctx.strokeStyle = isLocked ? "#8ca0b8" : "#3be8d0";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(9.5, 0);
        ctx.lineTo(-6.5, 6.8);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-6.5, -6.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isLocked ? "#9bb0c7" : "#b8fff3";
        ctx.beginPath();
        ctx.arc(6.5, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  function renderPrismPrompts(ctx, prisms = []) {
    if (!ctx || !Array.isArray(prisms) || prisms.length === 0) {
      return;
    }
    for (let i = 0; i < prisms.length; i += 1) {
      const prism = prisms[i];
      if (!prism.isHighlighted) {
        continue;
      }
      const isLocked = prism.empLockTimer > 0 || prism.rotatable === false;
      const label = isLocked ? "LOCKED" : "Q/E · CLICK: ROTATE";
      const boxW = isLocked ? 68 : 136;
      const boxH = 22;
      const px = Math.round(prism.x);
      const py = Math.round(prism.y - 28);
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(7, 12, 20, 0.94)";
      ctx.fillRect(px - boxW / 2, py - boxH / 2, boxW, boxH);
      ctx.strokeStyle = isLocked ? "#ff6b6b" : "#3be8d0";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(px - boxW / 2, py - boxH / 2, boxW, boxH);
      ctx.textAlign = "center";
      ctx.fillStyle = isLocked ? "#ff9d9d" : "#eefcf9";
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(label, px, py + 4);
      ctx.restore();
    }
  }

  // src/render/sentryRenderer.js
  function getConeColors(sentry) {
    if (sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT) {
      return {
        inner: "rgba(255, 82, 92, 0.36)",
        outer: "rgba(255, 72, 82, 0.06)",
        edge: "rgba(255, 118, 124, 0.72)"
      };
    }
    if (sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS || sentry.state === SENTRY_STATES.INVESTIGATE || sentry.canSeeTarget) {
      return {
        inner: "rgba(245, 182, 66, 0.30)",
        outer: "rgba(245, 182, 66, 0.05)",
        edge: "rgba(255, 200, 92, 0.58)"
      };
    }
    if (sentry.state === SENTRY_STATES.RETURN) {
      return {
        inner: "rgba(94, 178, 224, 0.20)",
        outer: "rgba(94, 178, 224, 0.03)",
        edge: "rgba(130, 204, 242, 0.42)"
      };
    }
    return {
      inner: "rgba(120, 214, 232, 0.18)",
      outer: "rgba(245, 182, 66, 0.03)",
      edge: "rgba(140, 224, 236, 0.36)"
    };
  }
  function renderSentryCones(ctx, sentries = [], accessibility = null) {
    if (!ctx || !Array.isArray(sentries) || sentries.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    for (let i = 0; i < sentries.length; i += 1) {
      const sentry = sentries[i];
      if (!sentry || sentry.state === SENTRY_STATES.DISABLED || sentry.visionPolyLength < 3) {
        continue;
      }
      const colors = getConeColors(sentry);
      const poly = sentry.visionPoly;
      const count = sentry.visionPolyLength;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let j = 1; j < count; j += 1) {
        ctx.lineTo(poly[j].x, poly[j].y);
      }
      ctx.closePath();
      const grad = ctx.createRadialGradient(
        sentry.x,
        sentry.y,
        6,
        sentry.x,
        sentry.y,
        sentry.viewRange
      );
      grad.addColorStop(0, colors.inner);
      grad.addColorStop(1, colors.outer);
      ctx.fillStyle = grad;
      ctx.fill();
      if (highContrast || sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT || sentry.state === SENTRY_STATES.INVESTIGATE || sentry.canSeeTarget) {
        ctx.strokeStyle = highContrast ? "#ffe082" : colors.edge;
        ctx.lineWidth = highContrast ? 1.5 : 1;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }
  function renderSentries(ctx, sentries = [], accessibility = null) {
    if (!ctx || !Array.isArray(sentries) || sentries.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    for (let i = 0; i < sentries.length; i += 1) {
      const sentry = sentries[i];
      if (!sentry) {
        continue;
      }
      const isDisabled = sentry.state === SENTRY_STATES.DISABLED;
      const isAlerted = sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT;
      const isInvestigating = sentry.state === SENTRY_STATES.INVESTIGATE;
      const isSuspicious = sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS;
      const isReturning = sentry.state === SENTRY_STATES.RETURN;
      const detection = Math.max(0, Math.min(1, sentry.detection || 0));
      const speed = Math.hypot(sentry.vx, sentry.vy);
      const legSwing = speed > 2 ? Math.sin(sentry.walkCycle) * 2.6 : 0;
      const hoverBob = isDisabled ? 0 : Math.sin(sentry.animationTime * 3.2 + i) * 0.7;
      ctx.save();
      ctx.translate(sentry.x, sentry.y);
      ctx.fillStyle = "rgba(2, 4, 8, 0.58)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 12, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.rotate(sentry.angle);
      ctx.translate(0, hoverBob * 0.35);
      ctx.strokeStyle = isDisabled ? "#3b4654" : "#7b5c28";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4 + legSwing, -6);
      ctx.lineTo(7 + legSwing, -11);
      ctx.moveTo(-4 - legSwing, -6);
      ctx.lineTo(-7 - legSwing, -11);
      ctx.moveTo(4 - legSwing, 6);
      ctx.lineTo(7 - legSwing, 11);
      ctx.moveTo(-4 + legSwing, 6);
      ctx.lineTo(-7 + legSwing, 11);
      ctx.stroke();
      ctx.fillStyle = isDisabled ? "#1b222c" : "#212b38";
      ctx.strokeStyle = highContrast ? "#ffe082" : isDisabled ? "#4c5968" : isAlerted ? "#ff5a5f" : isInvestigating || isSuspicious ? "#f5b642" : "#c9973e";
      ctx.lineWidth = highContrast ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, sentry.radius ?? 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isDisabled ? "#26303d" : "#141c27";
      ctx.beginPath();
      ctx.arc(-1, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      const eyeColor = isDisabled ? "#4a5565" : isAlerted ? "#ff5a5f" : isInvestigating || isSuspicious || sentry.canSeeTarget ? "#ffbe47" : isReturning ? "#64b8e6" : "#3be8d0";
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.arc(6.2, 0, 3.3, 0, Math.PI * 2);
      ctx.fill();
      if (!isDisabled) {
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(7.1, 0, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      if (!isDisabled && detection > 0.02) {
        const ringRadius = (sentry.radius ?? 11) + 4.5;
        ctx.strokeStyle = isAlerted ? "#ff5a5f" : "#f5b642";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * detection);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      if (isDisabled) {
        if ((sentry.empDisableTimer ?? 0) > 0) {
          const spark = 0.65 + 0.35 * Math.sin(sentry.animationTime * 16 + i);
          ctx.strokeStyle = `rgba(92, 232, 255, ${spark.toFixed(3)})`;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(0, 0, (sentry.radius ?? 11) + 4, sentry.animationTime * 3, sentry.animationTime * 3 + Math.PI * 1.65);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(7, 13, 22, 0.9)";
          ctx.fillRect(-26, -29, 52, 16);
          ctx.fillStyle = "#8ef5ff";
          ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.fillText(`EMP ${sentry.empDisableTimer.toFixed(1)}s`, 0, -17);
        } else {
          ctx.fillStyle = "rgba(7, 13, 22, 0.88)";
          ctx.fillRect(-15, -28, 30, 15);
          ctx.fillStyle = "#b4c2d1";
          ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.fillText("OFF", 0, -17);
        }
      } else if (isAlerted) {
        ctx.fillStyle = "rgba(26, 6, 10, 0.9)";
        ctx.fillRect(-8, -31, 16, 17);
        ctx.fillStyle = "#ff6b70";
        ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("!", 0, -18);
      } else if (isInvestigating || isSuspicious) {
        ctx.fillStyle = "rgba(24, 17, 6, 0.9)";
        ctx.fillRect(-8, -30, 16, 16);
        ctx.fillStyle = "#ffc95e";
        ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("?", 0, -18);
      }
      ctx.restore();
    }
  }

  // src/render/vfx.js
  var MAX_WORLD_GLOWS = 24;
  var COLOR_CHANNEL_CACHE2 = /* @__PURE__ */ new Map();
  var SPORE_CAP_OFFSETS = Object.freeze([
    Object.freeze({ x: -3.5, y: -2.2, r: 2.8 }),
    Object.freeze({ x: 3.6, y: -1.8, r: 2.5 }),
    Object.freeze({ x: 0.2, y: 3.4, r: 3 })
  ]);
  var WAVELENGTH_COLORS2 = Object.freeze({
    cyan: "#3be8d0",
    amber: "#f5b642",
    magenta: "#ff5cb8"
  });
  function colorChannels2(color) {
    const key = typeof color === "string" ? color : "";
    const cached = COLOR_CHANNEL_CACHE2.get(key);
    if (cached) {
      return cached;
    }
    const match = /^#?([\da-f]{6})$/i.exec(key);
    if (!match) {
      COLOR_CHANNEL_CACHE2.set(key, "59, 232, 208");
      return "59, 232, 208";
    }
    const value = Number.parseInt(match[1], 16);
    const channels = `${value >> 16 & 255}, ${value >> 8 & 255}, ${value & 255}`;
    COLOR_CHANNEL_CACHE2.set(key, channels);
    return channels;
  }
  function renderGlow(ctx, x, y, radius, color, alpha, phase, time, reducedMotion) {
    const pulse = reducedMotion ? 0.78 : 0.78 + 0.22 * Math.sin(time * 1.7 + phase);
    const rgb = colorChannels2(color);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgba(${rgb}, ${(alpha * pulse).toFixed(3)})`);
    glow.addColorStop(0.38, `rgba(${rgb}, ${(alpha * pulse * 0.34).toFixed(3)})`);
    glow.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  function renderWorldGlows(ctx, worldState, accessibility = null, time = 0) {
    if (!ctx || !worldState) {
      return;
    }
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    const highContrast = Boolean(accessibility?.highContrast);
    const alphaScale = highContrast ? 0.72 : 1;
    const levelAccent = worldState.level?.palette?.accentGlow ?? "#3be8d0";
    let count = 0;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const emitters = Array.isArray(worldState.emitters) ? worldState.emitters : [];
    for (let i = 0; i < emitters.length && count < MAX_WORLD_GLOWS; i += 1) {
      const emitter = emitters[i];
      renderGlow(
        ctx,
        emitter.x,
        emitter.y,
        32,
        WAVELENGTH_COLORS2[emitter.wavelength] ?? WAVELENGTH_COLORS2.cyan,
        0.075 * alphaScale,
        i,
        time,
        reducedMotion
      );
      count += 1;
    }
    const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
    for (let i = 0; i < prisms.length && count < MAX_WORLD_GLOWS; i += 1) {
      const prism = prisms[i];
      const locked = prism.empLockTimer > 0 || prism.rotatable === false;
      const flash = clamp3(prism.interactFlash ?? 0, 0, 1);
      renderGlow(
        ctx,
        prism.x,
        prism.y,
        30,
        locked ? "#72eaff" : levelAccent,
        (0.065 + flash * 0.055) * alphaScale,
        i + 2,
        time,
        reducedMotion
      );
      count += 1;
    }
    const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];
    for (let i = 0; i < receptors.length && count < MAX_WORLD_GLOWS; i += 1) {
      const receptor = receptors[i];
      const charge = clamp3(receptor.charge ?? 0, 0, 1);
      if (!receptor.active && charge <= 0.05) {
        continue;
      }
      renderGlow(
        ctx,
        receptor.x,
        receptor.y,
        36,
        WAVELENGTH_COLORS2[receptor.wavelength] ?? levelAccent,
        (0.075 + charge * 0.07) * alphaScale,
        i + 4,
        time,
        reducedMotion
      );
      count += 1;
    }
    const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
    for (let i = 0; i < pylons.length && count < MAX_WORLD_GLOWS; i += 1) {
      const pylon = pylons[i];
      if (!pylon.active) {
        continue;
      }
      const warning = pylon.isWarning ? clamp3(pylon.warningProgress ?? 0, 0, 1) : 0;
      renderGlow(
        ctx,
        pylon.x,
        pylon.y,
        40,
        "#72cfff",
        (0.065 + warning * 0.07) * alphaScale,
        i + 7,
        time,
        reducedMotion
      );
      count += 1;
    }
    const portal = worldState.exitPortal;
    if (portal && portal.bloomProgress > 0.02 && count < MAX_WORLD_GLOWS) {
      renderGlow(
        ctx,
        portal.x,
        portal.y,
        48,
        levelAccent,
        (0.08 + clamp3(portal.bloomProgress, 0, 1) * 0.08) * alphaScale,
        11,
        time,
        reducedMotion
      );
      count += 1;
    }
    const bridges = Array.isArray(worldState.bridges) ? worldState.bridges : [];
    for (let i = 0; i < bridges.length && count < MAX_WORLD_GLOWS; i += 1) {
      const bridge = bridges[i];
      if (!bridge.active || !Array.isArray(bridge.tiles)) {
        continue;
      }
      for (let j = 0; j < bridge.tiles.length && count < MAX_WORLD_GLOWS; j += 1) {
        const tile = bridge.tiles[j];
        const tileSize = worldState.tilemap?.tileSize ?? 32;
        renderGlow(
          ctx,
          (tile.col + 0.5) * tileSize,
          (tile.row + 0.5) * tileSize,
          24,
          levelAccent,
          0.055 * alphaScale,
          i + j,
          time,
          reducedMotion
        );
        count += 1;
      }
    }
    const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
    for (let i = 0; i < traps.length && count < MAX_WORLD_GLOWS; i += 1) {
      const trap = traps[i];
      if (trap.state !== SPORE_TRAP_STATES.WARNING && trap.state !== SPORE_TRAP_STATES.ACTIVE) {
        continue;
      }
      const warning = trap.state === SPORE_TRAP_STATES.WARNING;
      renderGlow(
        ctx,
        trap.x,
        trap.y,
        Math.min(42, (trap.effectRadius ?? 32) * 0.55),
        warning ? "#ffae42" : "#c9e85a",
        (warning ? 0.055 : 0.045) * alphaScale,
        i + 13,
        time,
        reducedMotion
      );
      count += 1;
    }
    ctx.restore();
  }
  function renderSporeTraps(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState) {
      return;
    }
    const traps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
    if (traps.length === 0) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    for (let i = 0; i < traps.length; i += 1) {
      const trap = traps[i];
      if (!trap) {
        continue;
      }
      const state = trap.state;
      const isDisabled = state === SPORE_TRAP_STATES.DISABLED;
      const isWarning = state === SPORE_TRAP_STATES.WARNING;
      const isActive = state === SPORE_TRAP_STATES.ACTIVE;
      const isCooldown = state === SPORE_TRAP_STATES.COOLDOWN;
      ctx.save();
      ctx.translate(trap.x, trap.y);
      if (state === SPORE_TRAP_STATES.DORMANT && !trap.isPurified) {
        ctx.strokeStyle = highContrast ? "rgba(245, 200, 90, 0.35)" : "rgba(186, 168, 72, 0.14)";
        ctx.lineWidth = highContrast ? 1.4 : 1;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, trap.triggerRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (isWarning) {
        const p = clamp3(trap.warningProgress ?? 0, 0, 1);
        const pulse = reducedMotion ? 0.82 : 0.65 + 0.35 * Math.sin(trap.animationTime * 18);
        ctx.fillStyle = `rgba(255, 148, 48, ${(0.1 + 0.16 * p).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, trap.effectRadius * (0.35 + 0.65 * p), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 164, 58, ${(0.45 + 0.45 * pulse).toFixed(3)})`;
        ctx.lineWidth = highContrast ? 2.2 : 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, trap.effectRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (isActive) {
        const fade = clamp3(1 - Math.max(0, (trap.activeProgress ?? 0) - 0.72) / 0.28, 0, 1);
        const r = trap.effectRadius * (reducedMotion ? 0.94 : 0.88 + 0.12 * Math.sin(trap.animationTime * 3.4 + i));
        const cloudGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
        cloudGrad.addColorStop(0, `rgba(182, 218, 62, ${(0.36 * fade).toFixed(3)})`);
        cloudGrad.addColorStop(0.58, `rgba(146, 178, 48, ${(0.24 * fade).toFixed(3)})`);
        cloudGrad.addColorStop(1, "rgba(92, 112, 34, 0)");
        ctx.fillStyle = cloudGrad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        for (let lobe = 0; lobe < 3; lobe += 1) {
          const ang = (reducedMotion ? 0 : trap.animationTime * 1.4) + lobe * Math.PI * 2 / 3;
          const lx = Math.cos(ang) * (r * 0.36);
          const ly = Math.sin(ang) * (r * 0.36);
          ctx.fillStyle = `rgba(216, 206, 78, ${(0.12 * fade).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(lx, ly, r * 0.44, 0, Math.PI * 2);
          ctx.fill();
        }
        if (highContrast) {
          ctx.strokeStyle = `rgba(196, 232, 84, ${(0.65 * fade).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, trap.effectRadius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const swell = isWarning ? reducedMotion ? 1 : 1 + 0.28 * Math.sin(trap.animationTime * 14) * (trap.warningProgress ?? 0.5) : isActive ? reducedMotion ? 1.06 : 1.12 : isCooldown ? reducedMotion ? 0.96 : 0.82 : reducedMotion ? 1 : 1 + 0.04 * Math.sin(trap.animationTime * 2.2 + i);
      ctx.save();
      ctx.scale(swell, swell);
      ctx.fillStyle = isDisabled ? "#1c242e" : isCooldown ? "#1d2219" : "#242919";
      ctx.strokeStyle = highContrast ? "#d8eb76" : isDisabled ? "#4c5968" : isWarning ? "#ff9d3b" : isActive ? "#b7d94a" : trap.isPurified ? "#4de8d4" : "#7d8a3f";
      ctx.lineWidth = highContrast ? 2 : 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const capColor = isDisabled ? "#445160" : isWarning ? "#ffae42" : isActive ? "#d6f25c" : isCooldown ? "#596342" : trap.isPurified ? "#72f5e6" : "#b7c756";
      ctx.fillStyle = capColor;
      for (let c = 0; c < SPORE_CAP_OFFSETS.length; c += 1) {
        const cap = SPORE_CAP_OFFSETS[c];
        ctx.beginPath();
        ctx.arc(cap.x, cap.y, cap.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (isCooldown) {
        const prog = clamp3(trap.cooldownProgress ?? 0, 0, 1);
        ctx.strokeStyle = "rgba(182, 198, 86, 0.55)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 15, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog);
        ctx.stroke();
      } else if (isDisabled && (trap.empDisableTimer ?? 0) > 0) {
        ctx.strokeStyle = "rgba(92, 232, 255, 0.78)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        const arcStart = reducedMotion ? -Math.PI * 0.75 : trap.animationTime * 2.4;
        ctx.arc(0, 0, 14.5, arcStart, arcStart + Math.PI * 1.65);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(7, 13, 22, 0.9)";
        ctx.fillRect(-26, -29, 52, 16);
        ctx.fillStyle = "#8ef5ff";
        ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(`EMP ${trap.empDisableTimer.toFixed(1)}s`, 0, -17);
      }
      ctx.restore();
    }
  }
  function renderEmpWorldVfx(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
    const pulses = Array.isArray(worldState.emp?.pulses) ? worldState.emp.pulses : [];
    for (let i = 0; i < pylons.length; i += 1) {
      const pylon = pylons[i];
      if (!pylon) {
        continue;
      }
      ctx.save();
      ctx.translate(pylon.x, pylon.y);
      if (pylon.isWarning) {
        const warnAlpha = 0.22 + 0.35 * pylon.warningProgress;
        ctx.strokeStyle = `rgba(82, 184, 255, ${warnAlpha.toFixed(3)})`;
        ctx.lineWidth = highContrast ? 2 : 1.25;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, pylon.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        const innerR = Math.max(8, pylon.radius * (1 - pylon.warningProgress));
        ctx.strokeStyle = "rgba(118, 232, 255, 0.55)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, innerR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#121b28";
      ctx.strokeStyle = highContrast ? "#9ef4ff" : pylon.isWarning ? "#67e8ff" : pylon.active ? "#4298d6" : "#495668";
      ctx.lineWidth = highContrast ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, pylon.bodyRadius ?? 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const pulse = pylon.active ? reducedMotion ? 0.82 : 0.65 + 0.35 * Math.sin(pylon.animationTime * 5 + i) : 0.2;
      ctx.fillStyle = pylon.isWarning ? `rgba(142, 245, 255, ${pulse.toFixed(3)})` : pylon.active ? `rgba(70, 186, 255, ${pulse.toFixed(3)})` : "rgba(90, 108, 130, 0.35)";
      ctx.beginPath();
      ctx.arc(0, 0, pylon.isWarning ? 6.2 : 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < pulses.length; i += 1) {
      const pulse = pulses[i];
      if (!pulse?.active || pulse.alpha <= 0.01) {
        continue;
      }
      const r = Math.max(4, pulse.radius);
      const alpha = clamp3(pulse.alpha, 0, 1);
      ctx.save();
      ctx.translate(pulse.x, pulse.y);
      const grad = ctx.createRadialGradient(0, 0, Math.max(1, r * 0.45), 0, 0, r);
      grad.addColorStop(0, "rgba(56, 178, 255, 0)");
      grad.addColorStop(0.78, `rgba(56, 198, 255, ${(alpha * 0.16).toFixed(3)})`);
      grad.addColorStop(1, `rgba(126, 244, 255, ${(alpha * 0.34).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(92, 228, 255, ${(alpha * 0.16).toFixed(3)})`;
      ctx.lineWidth = highContrast ? 8 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(116, 238, 255, ${(alpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = highContrast ? 3 : 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      if (r > 20) {
        ctx.strokeStyle = `rgba(74, 152, 255, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(214, 252, 255, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      const arcCount = 6;
      const spin = reducedMotion ? 0 : pulse.radius * 0.025;
      for (let a = 0; !reducedMotion && a < arcCount; a += 1) {
        const startAng = spin + a * Math.PI * 2 / arcCount;
        ctx.beginPath();
        ctx.arc(0, 0, r, startAng, startAng + 0.18);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  function renderVfx(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const reducedMotion = Boolean(accessibility?.reducedMotion);
    const pulses = Array.isArray(worldState.emp?.pulses) ? worldState.emp.pulses : [];
    for (let i = 0; i < pulses.length; i += 1) {
      const p = pulses[i];
      if (!reducedMotion && p?.active && p.source === "player" && p.radius < p.maxRadius * 0.55) {
        const flashAlpha = clamp3((1 - p.radius / (p.maxRadius * 0.55)) * 0.22, 0, 0.22);
        ctx.save();
        ctx.strokeStyle = `rgba(92, 228, 255, ${flashAlpha.toFixed(3)})`;
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, CANVAS_WIDTH - 6, CANVAS_HEIGHT - 6);
        ctx.restore();
        break;
      }
    }
    const sporeExposure = clamp3(worldState.player?.sporeExposure ?? 0, 0, 1);
    if (sporeExposure > 0.03) {
      const sporeAlpha = clamp3(sporeExposure * 0.36, 0, 0.36);
      ctx.save();
      const sporeGrad = ctx.createRadialGradient(
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        CANVAS_HEIGHT * 0.24,
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        CANVAS_WIDTH * 0.58
      );
      sporeGrad.addColorStop(0, "rgba(90, 118, 30, 0)");
      sporeGrad.addColorStop(1, `rgba(142, 168, 44, ${sporeAlpha.toFixed(3)})`);
      ctx.fillStyle = sporeGrad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.restore();
    }
    const stealth = worldState.stealth;
    if (!stealth) {
      return;
    }
    const detection = clamp3(stealth.detection ?? 0, 0, 1);
    if (detection <= 0.04) {
      return;
    }
    const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(stealth.pulseTimer ?? 0);
    const isAlert = detection >= (stealth.alertThreshold ?? 0.65);
    const alpha = clamp3(detection * 0.42 * pulse, 0, 0.48);
    const edgeColor = isAlert ? `rgba(255, 68, 82, ${alpha.toFixed(3)})` : `rgba(245, 178, 56, ${(alpha * 0.8).toFixed(3)})`;
    ctx.save();
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_HEIGHT * 0.32,
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.5,
      CANVAS_WIDTH * 0.62
    );
    grad.addColorStop(0, "rgba(0, 0, 0, 0)");
    grad.addColorStop(1, edgeColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    if (isAlert || highContrast) {
      ctx.strokeStyle = isAlert ? "rgba(255, 86, 98, 0.55)" : "rgba(245, 182, 66, 0.45)";
      ctx.lineWidth = highContrast ? 3 : 2;
      ctx.strokeRect(2, 2, CANVAS_WIDTH - 4, CANVAS_HEIGHT - 4);
    }
    ctx.restore();
  }

  // src/render/renderer.js
  var BEAM_PARTICLE_COLORS = Object.freeze({
    [WAVELENGTHS.CYAN]: "#3be8d0",
    [WAVELENGTHS.AMBER]: "#f5b642",
    [WAVELENGTHS.MAGENTA]: "#ff5cb8"
  });
  var Renderer = class {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext("2d") : null;
      this.width = CANVAS_WIDTH;
      this.height = CANVAS_HEIGHT;
      this.environment = new EnvironmentRenderer();
      this.particles = new ParticlePool(90);
      this._beamImpactIds = /* @__PURE__ */ new Set();
    }
    onLevelLoaded(level, tilemap) {
      this.environment.invalidateCache();
      const w = tilemap?.width ?? CANVAS_WIDTH;
      const h = tilemap?.height ?? CANVAS_HEIGHT;
      const accent = level?.palette?.accentGlow ?? "#3be8d0";
      this.particles.seedAmbientSpores(w, h, accent);
    }
    emitBeamImpacts(beams) {
      if (!Array.isArray(beams)) {
        return;
      }
      this._beamImpactIds.clear();
      let emitted = 0;
      for (let i = 0; i < beams.length && emitted < 6; i += 1) {
        const segment = beams[i];
        if (segment.hitKind !== "receptor" && segment.hitKind !== "prism") {
          continue;
        }
        const impactId = `${segment.hitKind}:${segment.hitId ?? i}`;
        if (this._beamImpactIds.has(impactId)) {
          continue;
        }
        this._beamImpactIds.add(impactId);
        this.particles.emitBeamImpact(
          segment.x2,
          segment.y2,
          BEAM_PARTICLE_COLORS[segment.wavelength] ?? "#3be8d0"
        );
        emitted += 1;
      }
    }
    emitEmpBurst(x, y) {
      this.particles.emitEmpPulse(x, y);
    }
    emitPortalBloom(portal, accent) {
      this.particles.emitPortalBloom(portal, accent);
    }
    update(dt, accessibility = null, bridges = null) {
      const reducedMotion = Boolean(accessibility?.reducedMotion);
      this.environment.update(dt);
      if (Array.isArray(bridges)) {
        for (let i = 0; i < bridges.length; i += 1) {
          if (bridges[i]?.justActivated) {
            this.particles.emitBridgeBloom(bridges[i]);
          }
        }
      }
      this.particles.update(dt, reducedMotion);
    }
    render(worldState, { ctx = this.ctx, accessibility = null, hudRenderer = null } = {}) {
      if (!ctx || !worldState) {
        return;
      }
      ctx.fillStyle = "#03050a";
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.save();
      if (worldState.camera && typeof worldState.camera.applyTransform === "function") {
        worldState.camera.applyTransform(ctx);
      }
      this.environment.renderStatic(ctx, worldState, accessibility);
      renderHyphaeNetwork(
        ctx,
        worldState.bridges,
        worldState.player,
        accessibility,
        this.environment.time
      );
      renderExitPortal(ctx, worldState.exitPortal, accessibility);
      renderSporeTraps(ctx, worldState, accessibility);
      renderSentryCones(ctx, worldState.sentries, accessibility);
      renderReceptors(ctx, worldState.receptors, accessibility, this.environment.time);
      renderEmitters(ctx, worldState.emitters, accessibility);
      renderPrisms(ctx, worldState.prisms, accessibility);
      renderSentries(ctx, worldState.sentries, accessibility);
      renderPlayer(ctx, worldState.player, accessibility);
      this.particles.render(ctx);
      this.environment.renderLighting(ctx, worldState, accessibility);
      renderWorldGlows(ctx, worldState, accessibility, this.environment.time);
      renderBeams(ctx, worldState.beams, accessibility, this.environment.time);
      renderEmpWorldVfx(ctx, worldState, accessibility);
      renderPrismPrompts(ctx, worldState.prisms);
      ctx.restore();
      this._renderVignette(ctx);
      renderVfx(ctx, worldState, accessibility);
      if (worldState.camera?.isPeeking) {
        this._renderPeriscopeLensOverlay(ctx);
      }
      if (typeof hudRenderer === "function") {
        hudRenderer(ctx, worldState, accessibility);
      }
    }
    _renderVignette(ctx) {
      ctx.save();
      const vig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        this.height * 0.38,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.68
      );
      vig.addColorStop(0, "rgba(2, 4, 8, 0)");
      vig.addColorStop(1, "rgba(2, 4, 8, 0.52)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
    _renderPeriscopeLensOverlay(ctx) {
      ctx.save();
      ctx.strokeStyle = "rgba(59, 232, 208, 0.42)";
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, this.width - 20, this.height - 44);
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(7, 13, 22, 0.9)";
      ctx.fillRect(Math.round(this.width * 0.5 - 110), 62, 220, 26);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.72)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(Math.round(this.width * 0.5 - 110), 62, 220, 26);
      ctx.textAlign = "center";
      ctx.fillStyle = "#8efbf0";
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("PERISCOPE PEEK ACTIVE", Math.round(this.width * 0.5), 79);
      ctx.restore();
    }
  };

  // src/systems/emp.js
  var MAX_ACTIVE_PULSES = 12;
  function resolvePlayerEmpConfig(level) {
    const cfg = level?.emp;
    return {
      enabled: cfg?.enabled !== false,
      cooldownDuration: typeof cfg?.cooldownSec === "number" && cfg.cooldownSec > 0 ? cfg.cooldownSec : EMP_CONFIG.playerCooldownSec,
      pulseRadius: typeof cfg?.pulseRadius === "number" && cfg.pulseRadius > 0 ? cfg.pulseRadius : EMP_CONFIG.playerPulseRadius,
      sentryDisableSec: typeof cfg?.sentryDisableSec === "number" && cfg.sentryDisableSec >= 0 ? cfg.sentryDisableSec : EMP_CONFIG.playerSentryDisableSec,
      prismLockSec: typeof cfg?.prismLockSec === "number" && cfg.prismLockSec >= 0 ? cfg.prismLockSec : EMP_CONFIG.playerPrismLockSec
    };
  }
  function createEmpState(level = null) {
    const cfg = resolvePlayerEmpConfig(level);
    const pulses = [];
    for (let i = 0; i < MAX_ACTIVE_PULSES; i += 1) {
      pulses.push({
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 0,
        alpha: 0,
        fadeTimer: 0,
        source: "player"
      });
    }
    return {
      enabled: cfg.enabled,
      cooldownRemaining: 0,
      cooldownDuration: cfg.cooldownDuration,
      pulseRadius: cfg.pulseRadius,
      sentryDisableSec: cfg.sentryDisableSec,
      prismLockSec: cfg.prismLockSec,
      pulses,
      justActivated: false,
      justDischargedPylons: 0,
      lastPulseSentriesDisabled: 0,
      lastPulsePrismsLocked: 0,
      lastPulseTrapsDisabled: 0
    };
  }
  function isEmpShielded(originX, originY, targetX, targetY, tilemap = null) {
    if (!tilemap) {
      return false;
    }
    const tilePos = tilemap.worldToTile(targetX, targetY);
    if (tilemap.getTile(tilePos.col, tilePos.row) === TILE_TYPES.SHIELDED_FLOOR) {
      return true;
    }
    return !hasLineOfSight(originX, originY, targetX, targetY, tilemap);
  }
  function spawnEmpPulseVisual(empState, x, y, maxRadius, source) {
    if (!empState || !Array.isArray(empState.pulses)) {
      return;
    }
    let slot = null;
    for (let i = 0; i < empState.pulses.length; i += 1) {
      if (!empState.pulses[i].active) {
        slot = empState.pulses[i];
        break;
      }
    }
    if (!slot) {
      slot = empState.pulses[0];
    }
    if (!slot) {
      return;
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = 8;
    slot.maxRadius = Math.max(12, maxRadius);
    slot.alpha = 1;
    slot.fadeTimer = EMP_CONFIG.pulseFadeSec;
    slot.source = source;
  }
  function triggerEmpPulse(worldState, {
    x,
    y,
    maxRadius = EMP_CONFIG.playerPulseRadius,
    sentryDisableSec = EMP_CONFIG.playerSentryDisableSec,
    sporeDisableSec = null,
    prismLockSec = 0,
    disruptsUnlatchedBeams = false,
    respectsShielding = false,
    source = "player"
  } = {}) {
    const result = {
      sentriesDisabled: 0,
      trapsDisabled: 0,
      prismsLocked: 0,
      receptorsDisrupted: 0
    };
    if (!worldState || !Number.isFinite(x) || !Number.isFinite(y) || maxRadius <= 0) {
      return result;
    }
    if (!worldState.emp) {
      worldState.emp = createEmpState(worldState.level);
    }
    const tilemap = worldState.tilemap ?? null;
    const sentries = Array.isArray(worldState.sentries) ? worldState.sentries : [];
    const sporeTraps = Array.isArray(worldState.sporeTraps) ? worldState.sporeTraps : [];
    const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
    const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];
    spawnEmpPulseVisual(worldState.emp, x, y, maxRadius, source);
    if (sentryDisableSec > 0) {
      for (let i = 0; i < sentries.length; i += 1) {
        const sentry = sentries[i];
        if (!sentry || sentry.permanentlyDisabled) {
          continue;
        }
        if (sentry.state === SENTRY_STATES.DISABLED && sentry.empDisableTimer <= 0) {
          continue;
        }
        const dist = Math.hypot(sentry.x - x, sentry.y - y);
        if (dist > maxRadius) {
          continue;
        }
        if (respectsShielding && isEmpShielded(x, y, sentry.x, sentry.y, tilemap)) {
          continue;
        }
        if (applySentryEmp(sentry, sentryDisableSec)) {
          result.sentriesDisabled += 1;
        }
      }
    }
    if (prismLockSec > 0) {
      for (let i = 0; i < prisms.length; i += 1) {
        const prism = prisms[i];
        if (!prism || prism.rotatable === false) {
          continue;
        }
        const dist = Math.hypot(prism.x - x, prism.y - y);
        if (dist > maxRadius) {
          continue;
        }
        if (respectsShielding && isEmpShielded(x, y, prism.x, prism.y, tilemap)) {
          continue;
        }
        prism.empLockTimer = Math.max(prism.empLockTimer || 0, prismLockSec);
        prism.interactFlash = 1;
        result.prismsLocked += 1;
      }
    }
    if (disruptsUnlatchedBeams) {
      for (let i = 0; i < receptors.length; i += 1) {
        const rec = receptors[i];
        if (!rec || rec.latched || rec.latchedLocked) {
          continue;
        }
        const dist = Math.hypot(rec.x - x, rec.y - y);
        if (dist > maxRadius) {
          continue;
        }
        rec.charge = 0;
        rec.active = false;
        result.receptorsDisrupted += 1;
        worldState.beamsDirty = true;
      }
    }
    if (sentryDisableSec > 0 || sporeDisableSec !== null && sporeDisableSec > 0) {
      const trapDurationOverride = typeof sporeDisableSec === "number" && Number.isFinite(sporeDisableSec) && sporeDisableSec > 0 ? sporeDisableSec : null;
      for (let i = 0; i < sporeTraps.length; i += 1) {
        const trap = sporeTraps[i];
        if (!trap || trap.permanentlyDisabled || trap.empImmune) {
          continue;
        }
        const dist = Math.hypot(trap.x - x, trap.y - y);
        if (dist > maxRadius) {
          continue;
        }
        if (respectsShielding && isEmpShielded(x, y, trap.x, trap.y, tilemap)) {
          continue;
        }
        if (applySporeTrapEmp(trap, trapDurationOverride ?? trap.empDisableSec)) {
          result.trapsDisabled += 1;
        }
      }
    }
    worldState.emp.lastPulseSentriesDisabled = result.sentriesDisabled;
    worldState.emp.lastPulsePrismsLocked = result.prismsLocked;
    worldState.emp.lastPulseTrapsDisabled = result.trapsDisabled;
    return result;
  }
  function activatePlayerEmp(worldState) {
    if (!worldState?.player) {
      return false;
    }
    if (!worldState.emp) {
      worldState.emp = createEmpState(worldState.level);
    }
    const emp = worldState.emp;
    if (!emp.enabled || emp.cooldownRemaining > 0) {
      return false;
    }
    emp.cooldownRemaining = emp.cooldownDuration;
    emp.justActivated = true;
    triggerEmpPulse(worldState, {
      x: worldState.player.x,
      y: worldState.player.y,
      maxRadius: emp.pulseRadius,
      sentryDisableSec: emp.sentryDisableSec,
      prismLockSec: emp.prismLockSec,
      disruptsUnlatchedBeams: false,
      respectsShielding: false,
      source: "player"
    });
    return true;
  }
  function areRequiredReceptorsActive(requiredIds, receptors) {
    if (!Array.isArray(requiredIds) || requiredIds.length === 0) {
      return false;
    }
    for (let i = 0; i < requiredIds.length; i += 1) {
      const id = requiredIds[i];
      let matched = false;
      for (let j = 0; j < receptors.length; j += 1) {
        if (receptors[j].id === id && receptors[j].active) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        return false;
      }
    }
    return true;
  }
  function firePylonPulse(worldState, pylon) {
    pylon.isWarning = false;
    pylon.warningTimer = 0;
    pylon.warningProgress = 0;
    pylon.shockwaveRadius = 8;
    pylon.shockwaveAlpha = 1;
    pylon.pulseCount += 1;
    worldState.emp.justDischargedPylons += 1;
    triggerEmpPulse(worldState, {
      x: pylon.x,
      y: pylon.y,
      maxRadius: pylon.radius,
      sentryDisableSec: pylon.sentryDisableSec,
      prismLockSec: pylon.lockSec,
      disruptsUnlatchedBeams: pylon.disruptsUnlatchedBeams,
      respectsShielding: pylon.respectsShielding,
      source: "pylon"
    });
  }
  function updateEmpPylons(worldState, dt) {
    const pylons = Array.isArray(worldState.empPylons) ? worldState.empPylons : [];
    if (pylons.length === 0) {
      return;
    }
    const player = worldState.player;
    const receptors = Array.isArray(worldState.receptors) ? worldState.receptors : [];
    for (let i = 0; i < pylons.length; i += 1) {
      const pylon = pylons[i];
      if (!pylon) {
        continue;
      }
      pylon.animationTime += dt;
      if (pylon.shockwaveAlpha > 0) {
        pylon.shockwaveRadius += EMP_CONFIG.pulseExpandSpeed * dt;
        if (pylon.shockwaveRadius >= pylon.radius) {
          pylon.shockwaveRadius = pylon.radius;
          pylon.shockwaveAlpha = Math.max(0, pylon.shockwaveAlpha - dt / EMP_CONFIG.pulseFadeSec);
        }
      }
      if (!pylon.active) {
        pylon.isWarning = false;
        pylon.warningProgress = 0;
        continue;
      }
      if (pylon.mode === EMP_PYLON_MODES.CYCLE) {
        pylon.timer += dt;
        const remaining = pylon.cycleSec - pylon.timer;
        if (pylon.warningSec > 0 && remaining <= pylon.warningSec && remaining > 0) {
          pylon.isWarning = true;
          pylon.warningProgress = clamp3(1 - remaining / pylon.warningSec, 0, 1);
        } else {
          pylon.isWarning = false;
          pylon.warningProgress = 0;
        }
        if (pylon.timer >= pylon.cycleSec) {
          pylon.timer -= pylon.cycleSec;
          firePylonPulse(worldState, pylon);
        }
      } else if (pylon.mode === EMP_PYLON_MODES.PROXIMITY) {
        if (pylon.timer > 0) {
          pylon.timer = Math.max(0, pylon.timer - dt);
        }
        const inRange = player && Math.hypot(player.x - pylon.x, player.y - pylon.y) <= pylon.triggerRadius;
        if (pylon.timer <= 0 && (inRange || pylon.isWarning)) {
          if (pylon.warningSec <= 0) {
            pylon.timer = pylon.cooldownSec;
            firePylonPulse(worldState, pylon);
          } else {
            pylon.isWarning = true;
            pylon.warningTimer += dt;
            pylon.warningProgress = clamp3(pylon.warningTimer / pylon.warningSec, 0, 1);
            if (pylon.warningTimer >= pylon.warningSec) {
              pylon.timer = pylon.cooldownSec;
              firePylonPulse(worldState, pylon);
            }
          }
        }
      } else if (pylon.mode === EMP_PYLON_MODES.RECEPTOR) {
        if (pylon.timer > 0) {
          pylon.timer = Math.max(0, pylon.timer - dt);
        }
        const conditionMet = areRequiredReceptorsActive(pylon.requiredReceptors, receptors);
        if (pylon.timer <= 0 && (conditionMet || pylon.isWarning)) {
          if (pylon.warningSec <= 0) {
            pylon.timer = pylon.cooldownSec;
            firePylonPulse(worldState, pylon);
          } else {
            pylon.isWarning = true;
            pylon.warningTimer += dt;
            pylon.warningProgress = clamp3(pylon.warningTimer / pylon.warningSec, 0, 1);
            if (pylon.warningTimer >= pylon.warningSec) {
              pylon.timer = pylon.cooldownSec;
              firePylonPulse(worldState, pylon);
            }
          }
        }
      }
    }
  }
  function updateEmpSystem(worldState, dt, input = null) {
    if (!worldState || typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return null;
    }
    if (!worldState.emp) {
      worldState.emp = createEmpState(worldState.level);
    }
    const emp = worldState.emp;
    emp.justActivated = false;
    emp.justDischargedPylons = 0;
    if (emp.cooldownRemaining > 0) {
      emp.cooldownRemaining = Math.max(0, emp.cooldownRemaining - dt);
    }
    const prisms = Array.isArray(worldState.prisms) ? worldState.prisms : [];
    for (let i = 0; i < prisms.length; i += 1) {
      if (prisms[i].empLockTimer > 0) {
        prisms[i].empLockTimer = Math.max(0, prisms[i].empLockTimer - dt);
      }
    }
    if (input && typeof input.wasPressed === "function" && input.wasPressed("EMP_PULSE")) {
      activatePlayerEmp(worldState);
    }
    updateEmpPylons(worldState, dt);
    for (let i = 0; i < emp.pulses.length; i += 1) {
      const pulse = emp.pulses[i];
      if (!pulse.active) {
        continue;
      }
      if (pulse.radius < pulse.maxRadius) {
        pulse.radius = Math.min(pulse.maxRadius, pulse.radius + EMP_CONFIG.pulseExpandSpeed * dt);
        const progress = pulse.radius / pulse.maxRadius;
        pulse.alpha = clamp3(1 - progress * 0.45, 0.25, 1);
      } else {
        pulse.fadeTimer -= dt;
        pulse.alpha = clamp3(pulse.fadeTimer / EMP_CONFIG.pulseFadeSec, 0, 1) * 0.55;
        if (pulse.fadeTimer <= 0) {
          pulse.active = false;
          pulse.alpha = 0;
        }
      }
    }
    return emp;
  }

  // src/systems/optics.js
  function castTilemapRay(ox, oy, dx, dy, tilemap, maxLength) {
    if (!tilemap) {
      return {
        t: maxLength,
        x: ox + dx * maxLength,
        y: oy + dy * maxLength,
        hitWall: false
      };
    }
    const ts = tilemap.tileSize;
    let col = Math.floor(ox / ts);
    let row = Math.floor(oy / ts);
    if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
      return { t: 0, x: ox, y: oy, hitWall: true };
    }
    const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
    const stepY = dy > 1e-9 ? 1 : dy < -1e-9 ? -1 : 0;
    const tDeltaX = stepX !== 0 ? Math.abs(ts / dx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(ts / dy) : Infinity;
    let tMaxX = Infinity;
    if (stepX > 0) {
      tMaxX = ((col + 1) * ts - ox) / dx;
    } else if (stepX < 0) {
      tMaxX = (col * ts - ox) / dx;
    }
    let tMaxY = Infinity;
    if (stepY > 0) {
      tMaxY = ((row + 1) * ts - oy) / dy;
    } else if (stepY < 0) {
      tMaxY = (row * ts - oy) / dy;
    }
    const maxSteps = tilemap.cols + tilemap.rows + 4;
    let t = 0;
    for (let step = 0; step < maxSteps; step += 1) {
      if (Math.abs(tMaxX - tMaxY) <= 1e-7) {
        t = tMaxX;
        if (t >= maxLength) {
          break;
        }
        const blockedX = !tilemap.isInBounds(col + stepX, row) || tilemap.isTileSolid(col + stepX, row);
        const blockedY = !tilemap.isInBounds(col, row + stepY) || tilemap.isTileSolid(col, row + stepY);
        const blockedDiag = !tilemap.isInBounds(col + stepX, row + stepY) || tilemap.isTileSolid(col + stepX, row + stepY);
        if (blockedX || blockedY || blockedDiag) {
          return {
            t,
            x: ox + dx * t,
            y: oy + dy * t,
            hitWall: true
          };
        }
        col += stepX;
        row += stepY;
        tMaxX += tDeltaX;
        tMaxY += tDeltaY;
      } else if (tMaxX < tMaxY) {
        t = tMaxX;
        if (t >= maxLength) {
          break;
        }
        col += stepX;
        tMaxX += tDeltaX;
        if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
          return {
            t,
            x: ox + dx * t,
            y: oy + dy * t,
            hitWall: true
          };
        }
      } else {
        t = tMaxY;
        if (t >= maxLength) {
          break;
        }
        row += stepY;
        tMaxY += tDeltaY;
        if (!tilemap.isInBounds(col, row) || tilemap.isTileSolid(col, row)) {
          return {
            t,
            x: ox + dx * t,
            y: oy + dy * t,
            hitWall: true
          };
        }
      }
    }
    return {
      t: maxLength,
      x: ox + dx * maxLength,
      y: oy + dy * maxLength,
      hitWall: false
    };
  }
  function castOpticalRay(ox, oy, dirIndex, worldState, {
    sourceId = null,
    maxLength = OPTICS_CONFIG.maxRayLength,
    hitRadius = OPTICS_CONFIG.entityHitRadius
  } = {}) {
    const safeDir = normalizeDirIndex(dirIndex);
    const vec = DIRECTION_VECTORS[safeDir];
    const dx = vec.x;
    const dy = vec.y;
    const tileHit = castTilemapRay(ox, oy, dx, dy, worldState?.tilemap ?? null, maxLength);
    let bestT = tileHit.t;
    let endX = tileHit.x;
    let endY = tileHit.y;
    let hitKind = tileHit.hitWall ? "wall" : "none";
    let hitId = null;
    let hitEntity = null;
    const prisms = worldState?.prisms;
    if (Array.isArray(prisms)) {
      for (let i = 0; i < prisms.length; i += 1) {
        const prism = prisms[i];
        if (!prism || prism.id === sourceId) {
          continue;
        }
        const t = rayCircleIntersect(ox, oy, dx, dy, prism.x, prism.y, hitRadius);
        if (t !== null && t < bestT) {
          bestT = t;
          endX = prism.x;
          endY = prism.y;
          hitKind = "prism";
          hitId = prism.id;
          hitEntity = prism;
        }
      }
    }
    const receptors = worldState?.receptors;
    if (Array.isArray(receptors)) {
      for (let i = 0; i < receptors.length; i += 1) {
        const receptor = receptors[i];
        if (!receptor || receptor.id === sourceId) {
          continue;
        }
        const t = rayCircleIntersect(ox, oy, dx, dy, receptor.x, receptor.y, hitRadius);
        if (t !== null && t < bestT) {
          bestT = t;
          endX = receptor.x;
          endY = receptor.y;
          hitKind = "receptor";
          hitId = receptor.id;
          hitEntity = receptor;
        }
      }
    }
    const blockers = worldState?.beamBlockers;
    if (Array.isArray(blockers)) {
      for (let i = 0; i < blockers.length; i += 1) {
        const blocker = blockers[i];
        if (!blocker || blocker.active === false) {
          continue;
        }
        const bRadius = blocker.radius ?? hitRadius;
        const t = rayCircleIntersect(ox, oy, dx, dy, blocker.x, blocker.y, bRadius);
        if (t !== null && t < bestT) {
          bestT = t;
          endX = ox + dx * t;
          endY = oy + dy * t;
          hitKind = "blocker";
          hitId = blocker.id ?? null;
          hitEntity = blocker;
        }
      }
    }
    return {
      x1: ox,
      y1: oy,
      x2: endX,
      y2: endY,
      dir: safeDir,
      t: bestT,
      hitKind,
      hitId,
      hitEntity
    };
  }
  function computeOpticalBeams(worldState, {
    maxBounces = OPTICS_CONFIG.maxBounces,
    maxRayLength = OPTICS_CONFIG.maxRayLength,
    maxSegments = OPTICS_CONFIG.maxSegments
  } = {}) {
    const emitters = worldState?.emitters;
    if (!Array.isArray(emitters) || emitters.length === 0) {
      return [];
    }
    const segments = [];
    const queue = [];
    const visitedStates = /* @__PURE__ */ new Set();
    for (let i = 0; i < emitters.length; i += 1) {
      const em = emitters[i];
      if (!em || em.enabled === false) {
        continue;
      }
      const dir = normalizeDirIndex(em.dir);
      const key = `em:${em.id}:${dir}:${em.wavelength}`;
      if (visitedStates.has(key)) {
        continue;
      }
      visitedStates.add(key);
      queue.push({
        x: em.x,
        y: em.y,
        dir,
        wavelength: em.wavelength,
        depth: 0,
        sourceId: em.id
      });
    }
    let head = 0;
    while (head < queue.length && segments.length < maxSegments) {
      const ray = queue[head];
      head += 1;
      const hit = castOpticalRay(ray.x, ray.y, ray.dir, worldState, {
        sourceId: ray.sourceId,
        maxLength: maxRayLength
      });
      segments.push({
        x1: hit.x1,
        y1: hit.y1,
        x2: hit.x2,
        y2: hit.y2,
        dir: hit.dir,
        wavelength: ray.wavelength,
        depth: ray.depth,
        sourceId: ray.sourceId,
        hitKind: hit.hitKind,
        hitId: hit.hitId
      });
      if (hit.hitKind === "prism" && hit.hitEntity && ray.depth < maxBounces) {
        const prism = hit.hitEntity;
        const outDirs = getPrismOutputDirs(prism);
        for (let i = 0; i < outDirs.length; i += 1) {
          const outDir = outDirs[i];
          const stateKey = `prism:${prism.id}:${outDir}:${ray.wavelength}`;
          if (visitedStates.has(stateKey)) {
            continue;
          }
          visitedStates.add(stateKey);
          queue.push({
            x: prism.x,
            y: prism.y,
            dir: outDir,
            wavelength: ray.wavelength,
            depth: ray.depth + 1,
            sourceId: prism.id
          });
        }
      }
    }
    return segments;
  }

  // src/levels/level1.js
  var level1 = {
    id: 1,
    name: "The Fungal Entrance",
    status: "playable",
    timeLimitSec: 180,
    introHint: "Rotate prism stalks (Q/E or Click) to awaken hidden hyphae bridges and unseal the Exit Portal.",
    palette: {
      floorTint: "#111924",
      wallTint: "#1c293a",
      accentGlow: "#3be8d0",
      ambientDarkness: 0.68
    },
    // 30x18 chamber grid:
    // South-West Threshold (rows 9-16, cols 1-17) -> North Terrace (rows 1-6, cols 1-17) -> East Sanctuary (cols 20-28)
    layout: [
      "##############################",
      "#.................~~.........#",
      "#..O..........#...~~..O....O.#",
      "#.................~~.........#",
      "#.......O.........~~.........#",
      "#.....K...........~~.........#",
      "#.................~~.........#",
      "#~~~~~~~~~~~~~~~~~##.........#",
      "#~~~~~~~~~~~~~~~~~##..O......#",
      "#.................##.........#",
      "#..O........O.....##.........#",
      "#.................##.........#",
      "#.................##.O.......#",
      "#.................##.........#",
      "#.................##.........#",
      "#......O..........##.........#",
      "#.................##.........#",
      "##############################"
    ],
    spawn: { col: 2, row: 12, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 6, row: 5 }
    ],
    emitters: [
      { id: "em1", col: 3, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em2", col: 15, row: 2, dir: 2, wavelength: WAVELENGTHS.CYAN }
    ],
    prisms: [
      // Rotate p1 CCW (-90 deg) from East (0) to North (6) to energize r1 across the chasm.
      { id: "p1", col: 10, row: 14, kind: "stalk", dir: 0 },
      // Rotate p2 (90 deg) from East (0) to split West->r2 (bridge b2) and East->p3.
      { id: "p2", col: 15, row: 5, kind: "splitter", dir: 0, splitOffset: 2 },
      // Rotate p3 CW (+90 deg) from East (0) to South (2) to energize portal seal r3.
      { id: "p3", col: 24, row: 5, kind: "stalk", dir: 0 }
    ],
    receptors: [
      { id: "r1", col: 10, row: 4, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1", "c1"] },
      { id: "r2", col: 12, row: 5, wavelength: WAVELENGTHS.CYAN, latched: false, links: ["b2"] },
      { id: "r3", col: 24, row: 13, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["portal"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [
          { col: 6, row: 7 },
          { col: 6, row: 8 }
        ],
        requiredReceptors: ["r1"],
        gateMode: "all"
      },
      {
        id: "c1",
        kind: "corridor",
        tiles: [
          { col: 6, row: 5 },
          { col: 6, row: 6 }
        ],
        requiredReceptors: ["r1"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [
          { col: 18, row: 5 },
          { col: 19, row: 5 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 22, row: 10 },
          { col: 27, row: 10 }
        ],
        loopMode: "pingpong",
        speed: 48,
        fovDeg: 60,
        viewRange: 170,
        detectTime: 1.4,
        waitSec: 0.9
      }
    ],
    empPylons: [],
    sporeTraps: [],
    exitPortal: {
      col: 26,
      row: 13,
      requiredReceptors: ["r1", "r3"]
    }
  };

  // src/levels/level2.js
  var level2 = {
    id: 2,
    name: "The Hyphae Network",
    status: "playable",
    timeLimitSec: 240,
    introHint: "Split light across the indigo chasms to awaken hidden bridges, slip past sentries, and unlock the Sanctuary.",
    palette: {
      floorTint: "#0e1424",
      wallTint: "#1a233b",
      accentGlow: "#44d6ff",
      ambientDarkness: 0.72
    },
    // 30x18 chamber grid:
    // Zone A: West Root Anchor (cols 1-9, rows 10-16)
    // Zone B: North Canopy Hub (cols 1-19, rows 1-7) via Bridge b1 (col 4, rows 8-9)
    // Zone C: Central Sentry Hub (cols 12-19, rows 10-16) via Bridge b2 (cols 10-11, row 12)
    // Zone D: East Sanctuary (cols 22-28, rows 1-16) via Bridge b3 (cols 20-21, row 13) & Safe Corridor c1
    layout: [
      "##############################",
      "#.......O...........##.......#",
      "#...................##..O....#",
      "#...................##.......#",
      "#.......O....O......##.......#",
      "#...................##O....O.#",
      "#....K..............##.......#",
      "#...................##.....O.#",
      "#~~~~~~~~~~~~~~~~~~~##.......#",
      "#~~~~~~~~~~~~~~~~~~~##.......#",
      "#.........~~........~~.......#",
      "#..O......~~........~~..O....#",
      "#.........~~........~~.......#",
      "#.........~~........~~.......#",
      "#......O..~~..O.....~~.....O.#",
      "#.........~~........~~.......#",
      "#.........~~........~~.......#",
      "##############################"
    ],
    spawn: { col: 2, row: 14, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 5, row: 6 }
    ],
    emitters: [
      { id: "em1", col: 2, row: 12, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em2", col: 16, row: 1, dir: 2, wavelength: WAVELENGTHS.AMBER }
    ],
    prisms: [
      // Rotate p1 90 deg (dir 2 -> dir 0) to split Cyan North->r1 (b1) and South->p2.
      { id: "p1", col: 6, row: 12, kind: "splitter", dir: 2, splitOffset: 2 },
      // Rotate p2 CCW (-90 deg, dir 2 -> dir 0) to project East across chasm to r2 (b2).
      { id: "p2", col: 6, row: 15, kind: "stalk", dir: 2 },
      // Rotate p3 CCW (-90 deg, dir 4 -> dir 2) to send Amber South across chasm to p4.
      { id: "p3", col: 16, row: 6, kind: "stalk", dir: 4 },
      // Rotate p4 90 deg (dir 0 -> dir 2) to split Amber West->r3 (b3+c1) and East->p5.
      { id: "p4", col: 16, row: 13, kind: "splitter", dir: 0, splitOffset: 2 },
      // Rotate p5 180 deg (dir 2 -> dir 6) to project Amber North through st2 into r4 (portal seal).
      { id: "p5", col: 25, row: 13, kind: "stalk", dir: 2 }
    ],
    receptors: [
      { id: "r1", col: 6, row: 4, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r2", col: 13, row: 15, wavelength: WAVELENGTHS.CYAN, latched: false, links: ["b2"] },
      { id: "r3", col: 13, row: 13, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b3", "c1"] },
      { id: "r4", col: 25, row: 4, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["portal"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [
          { col: 4, row: 8 },
          { col: 4, row: 9 }
        ],
        requiredReceptors: ["r1"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [
          { col: 10, row: 12 },
          { col: 11, row: 12 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      },
      {
        id: "b3",
        kind: "bridge",
        tiles: [
          { col: 20, row: 13 },
          { col: 21, row: 13 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      },
      {
        id: "c1",
        kind: "corridor",
        tiles: [
          { col: 22, row: 13 },
          { col: 23, row: 13 },
          { col: 24, row: 13 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 7, row: 3 },
          { col: 15, row: 3 }
        ],
        loopMode: "pingpong",
        speed: 56,
        fovDeg: 62,
        viewRange: 175,
        detectTime: 1.3,
        waitSec: 0.7
      },
      {
        id: "s2",
        waypoints: [
          { col: 14, row: 11 },
          { col: 18, row: 11 },
          { col: 18, row: 15 }
        ],
        loopMode: "pingpong",
        speed: 56,
        fovDeg: 62,
        viewRange: 170,
        detectTime: 1.35,
        waitSec: 0.7
      },
      {
        id: "s3",
        waypoints: [
          { col: 23, row: 6 },
          { col: 27, row: 6 }
        ],
        loopMode: "pingpong",
        speed: 52,
        fovDeg: 64,
        viewRange: 165,
        detectTime: 1.3,
        waitSec: 0.8
      }
    ],
    empPylons: [],
    sporeTraps: [
      {
        id: "st1",
        col: 14,
        row: 5,
        triggerRadius: 46,
        innerRadius: 18,
        effectRadius: 56,
        warningSec: 0.95,
        activeSec: 2.8,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st2",
        col: 25,
        row: 9,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 60,
        warningSec: 0.95,
        activeSec: 2.8,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      }
    ],
    exitPortal: {
      col: 27,
      row: 2,
      requiredReceptors: ["r1", "r3", "r4"]
    }
  };

  // src/levels/level3.js
  var level3 = {
    id: 3,
    name: "The Spore Labyrinth",
    status: "playable",
    timeLimitSec: 300,
    introHint: "Sneak [Shift] past dormant pods, peek [Tab/C] at junctions, and route Amber light to purify the central passage.",
    palette: {
      floorTint: "#13151a",
      wallTint: "#23242f",
      accentGlow: "#f5b642",
      ambientDarkness: 0.77
    },
    // 30x18 labyrinth grid:
    // South-West Entry (cols 1-12, rows 10-16) -> North-Center & North-West Maze (cols 1-19, rows 1-7)
    // -> Central-East Vault (cols 14-19, rows 9-16) -> East Sanctuary (cols 22-28, rows 1-16)
    layout: [
      "##############################",
      "#......#............~~.......#",
      "#..O...#..O......O..~~..O....#",
      "#...................~~.......#",
      "####..####..##..##.###..######",
      "#......#............##.......#",
      "#..O...#....O....O..##.O.....#",
      "#......#............##.......#",
      "#~~#####~~~~~#####~###.......#",
      "#~~#####~~~~~#....~###.......#",
      "#............#...K..##....O..#",
      "#.O....##....#......##.......#",
      "#......##...........##..O....#",
      "####..###..###..##.###.......#",
      "#............#......~~.......#",
      "#......O.....#......~~....O..#",
      "#...................~~.......#",
      "##############################"
    ],
    spawn: { col: 2, row: 15, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 17, row: 10 }
    ],
    emitters: [
      { id: "em1", col: 2, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em2", col: 5, row: 6, dir: 6, wavelength: WAVELENGTHS.AMBER }
    ],
    prisms: [
      // Rotate p1 90 deg (dir 2 -> dir 0) to split Cyan North->r1 (b1) and South->p2.
      { id: "p1", col: 10, row: 14, kind: "splitter", dir: 2, splitOffset: 2 },
      // Rotate p2 CCW (-90 deg, dir 2 -> dir 0) to project Cyan East along lower crawlway to r2 (b2+c1).
      { id: "p2", col: 10, row: 16, kind: "stalk", dir: 2 },
      // Rotate p3 CCW (-90 deg, dir 2 -> dir 0) to beam Amber East down the spore alley through st3 to p4.
      { id: "p3", col: 5, row: 3, kind: "stalk", dir: 2 },
      // Rotate p4 90 deg (dir 2 -> dir 0) to split Amber North->r3 (b3) and South->p5.
      { id: "p4", col: 18, row: 3, kind: "splitter", dir: 2, splitOffset: 2 },
      // Rotate p5 CCW (-90 deg, dir 2 -> dir 0) to shine Amber East across chasm to p6.
      { id: "p5", col: 18, row: 14, kind: "stalk", dir: 2 },
      // Rotate p6 180 deg (dir 2 -> dir 6) to purify st4 and energize portal receptor r4.
      { id: "p6", col: 25, row: 14, kind: "stalk", dir: 2 }
    ],
    receptors: [
      { id: "r1", col: 10, row: 6, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r2", col: 18, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b2", "c1"] },
      { id: "r3", col: 18, row: 1, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b3"] },
      { id: "r4", col: 25, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["portal"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [
          { col: 9, row: 8 },
          { col: 9, row: 9 }
        ],
        requiredReceptors: ["r1"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [
          { col: 20, row: 15 },
          { col: 21, row: 15 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      },
      {
        id: "c1",
        kind: "corridor",
        tiles: [
          { col: 14, row: 15 },
          { col: 15, row: 15 },
          { col: 16, row: 15 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      },
      {
        id: "b3",
        kind: "bridge",
        tiles: [
          { col: 20, row: 2 },
          { col: 21, row: 2 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 9, row: 5 },
          { col: 18, row: 5 }
        ],
        loopMode: "pingpong",
        speed: 58,
        fovDeg: 62,
        viewRange: 175,
        detectTime: 1.3,
        waitSec: 0.7
      },
      {
        id: "s2",
        waypoints: [
          { col: 14, row: 12 },
          { col: 19, row: 12 }
        ],
        loopMode: "pingpong",
        speed: 56,
        fovDeg: 64,
        viewRange: 170,
        detectTime: 1.3,
        waitSec: 0.75
      },
      {
        id: "s3",
        waypoints: [
          { col: 23, row: 7 },
          { col: 27, row: 7 }
        ],
        loopMode: "pingpong",
        speed: 56,
        fovDeg: 64,
        viewRange: 170,
        detectTime: 1.25,
        waitSec: 0.75
      }
    ],
    empPylons: [],
    sporeTraps: [
      {
        id: "st1",
        col: 6,
        row: 15,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st2",
        col: 3,
        row: 5,
        triggerRadius: 46,
        innerRadius: 18,
        effectRadius: 56,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st3",
        col: 13,
        row: 3,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 62,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      },
      {
        id: "st4",
        col: 25,
        row: 9,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 62,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      }
    ],
    exitPortal: {
      col: 27,
      row: 15,
      requiredReceptors: ["r1", "r3", "r4"]
    }
  };

  // src/levels/level4.js
  var level4 = {
    id: 4,
    name: "The EMP Chambers",
    status: "playable",
    timeLimitSec: 360,
    introHint: "Time prism alignments between EMP shockwaves, use insulated (=) alcoves as cover, and trigger [X] EMP to stun Sentries.",
    palette: {
      floorTint: "#0e1522",
      wallTint: "#1b273c",
      accentGlow: "#52b8ff",
      ambientDarkness: 0.78
    },
    // 30x18 abandoned EMP facility grid:
    // South-West Arrival (cols 1-8, rows 10-16) -> North-West Conduit Lab (cols 1-7, rows 1-5)
    // -> Central EMP Conduit & Junction (cols 10-20, rows 1-16) -> East Relay Vault & Sanctum (cols 22-28, rows 1-16)
    layout: [
      "##############################",
      "#.......#............#.......#",
      "#.=.....#....O.......#..O....#",
      "#.......#............#.......#",
      "#...O...#....O.......###..####",
      "#....................#.......#",
      "####..####...........#....O..#",
      "#........###....######.......#",
      "#~~~##~~~#......##~~~#~~~~~~~#",
      "#~~~##~~~#......##~~~#~~~~~~~#",
      "#........#..O...##~~~#.......#",
      "#.....O..#......##~~~#...=...#",
      "#........#......##...#.......#",
      "#....#########..##..##.......#",
      "#..=.....#......~~.......O...#",
      "#.....O..#..K...~~...........#",
      "#........#.......~...........#",
      "##############################"
    ],
    spawn: { col: 2, row: 11, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 12, row: 15 }
    ],
    emitters: [
      { id: "em1", col: 1, row: 14, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em2", col: 2, row: 2, dir: 2, wavelength: WAVELENGTHS.AMBER }
    ],
    prisms: [
      // p1 sits on SHIELDED_FLOOR (=) at (3,14): rotate 90 deg (dir 2 -> dir 0) to split Cyan North->r1 and South->p2.
      { id: "p1", col: 3, row: 14, kind: "splitter", dir: 2, splitOffset: 2 },
      // p2 at (3,16): rotate CCW (-90 deg, dir 2 -> dir 0) to project Cyan East to r2 (completes b1 seal).
      { id: "p2", col: 3, row: 16, kind: "stalk", dir: 2 },
      // p3 at (2,5): rotate CCW (-90 deg, dir 2 -> dir 0) to beam Amber East into Central EMP Conduit to p4.
      { id: "p3", col: 2, row: 5, kind: "stalk", dir: 2 },
      // p4 at (15,5) inside emp1 pulse zone: rotate 90 deg (dir 2 -> dir 0) between EMP locks -> r3 (b2+c1+emp3) & p5.
      { id: "p4", col: 15, row: 5, kind: "splitter", dir: 2, splitOffset: 2 },
      // p5 at (15,15): rotate CCW (-90 deg, dir 2 -> dir 0) across chasm to East Vault p6.
      { id: "p5", col: 15, row: 15, kind: "stalk", dir: 2 },
      // p6 at (23,15) inside emp2 pulse zone: rotate 90 deg (dir 2 -> dir 0) between EMP locks -> r4 (b3) & p7.
      { id: "p6", col: 23, row: 15, kind: "splitter", dir: 2, splitOffset: 2 },
      // p7 at (27,15) inside emp2 pulse zone: rotate 180 deg (dir 2 -> dir 6) North across chasm to portal receptor r5.
      { id: "p7", col: 27, row: 15, kind: "stalk", dir: 2 }
    ],
    receptors: [
      { id: "r1", col: 3, row: 7, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r2", col: 8, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r3", col: 15, row: 2, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b2", "c1", "emp3"] },
      { id: "r4", col: 23, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b3"] },
      { id: "r5", col: 27, row: 5, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["portal"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [
          { col: 7, row: 8 },
          { col: 7, row: 9 }
        ],
        requiredReceptors: ["r1", "r2"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [
          { col: 16, row: 15 },
          { col: 17, row: 15 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      },
      {
        id: "c1",
        kind: "corridor",
        tiles: [
          { col: 18, row: 15 },
          { col: 19, row: 15 },
          { col: 20, row: 15 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      },
      {
        id: "b3",
        kind: "bridge",
        tiles: [
          { col: 26, row: 8 },
          { col: 26, row: 9 }
        ],
        requiredReceptors: ["r4"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 10, row: 3 },
          { col: 19, row: 3 }
        ],
        loopMode: "pingpong",
        speed: 60,
        fovDeg: 64,
        viewRange: 175,
        detectTime: 1.25,
        waitSec: 0.7
      },
      {
        id: "s2",
        waypoints: [
          { col: 10, row: 12 },
          { col: 15, row: 12 }
        ],
        loopMode: "pingpong",
        speed: 58,
        fovDeg: 64,
        viewRange: 170,
        detectTime: 1.25,
        waitSec: 0.7
      },
      {
        id: "s3",
        waypoints: [
          { col: 23, row: 7 },
          { col: 27, row: 7 }
        ],
        loopMode: "pingpong",
        speed: 58,
        fovDeg: 66,
        viewRange: 170,
        detectTime: 1.2,
        waitSec: 0.75
      }
    ],
    empPylons: [
      {
        id: "emp1",
        col: 12,
        row: 4,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 8,
        phaseOffsetSec: 2,
        warningSec: 1.5,
        radius: 170,
        lockSec: 3.6,
        sentryDisableSec: 3.2,
        respectsShielding: true
      },
      {
        id: "emp2",
        col: 24,
        row: 11,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 8.5,
        phaseOffsetSec: 5.5,
        warningSec: 1.5,
        radius: 185,
        lockSec: 3.8,
        sentryDisableSec: 3.2,
        respectsShielding: true
      },
      {
        id: "emp3",
        col: 14,
        row: 10,
        mode: EMP_PYLON_MODES.RECEPTOR,
        requiredReceptors: ["r3"],
        warningSec: 0.8,
        radius: 165,
        lockSec: 0,
        sentryDisableSec: 4.5,
        cooldownSec: 7,
        respectsShielding: true
      }
    ],
    sporeTraps: [
      {
        id: "st1",
        col: 13,
        row: 8,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 0.95,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st2",
        col: 26,
        row: 12,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 60,
        warningSec: 0.95,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      }
    ],
    exitPortal: {
      col: 27,
      row: 2,
      requiredReceptors: ["r1", "r3", "r4", "r5"]
    }
  };

  // src/levels/level5.js
  var level5 = {
    id: 5,
    name: "The Mycelium Depths",
    status: "playable",
    timeLimitSec: 420,
    introHint: "Illuminate the West Safe Corridor, time EMP cycles to chain Amber light 4 times across the abyss, and slip past converging Sentries.",
    palette: {
      floorTint: "#131022",
      wallTint: "#211b3a",
      accentGlow: "#a86eff",
      ambientDarkness: 0.8
    },
    // 30x18 cathedral abyss grid:
    // South-West Arrival (cols 1-8, rows 10-16) -> North-West Spore Trench (cols 1-8, rows 1-7)
    // -> North Cathedral Nave (cols 10-20, rows 1-7) -> Central Monolith Hub (cols 10-17, rows 10-16)
    // -> East Cathedral Apse & Sanctum (cols 23-28, rows 1-16)
    layout: [
      "##############################",
      "#........~...........~~......#",
      "#........~..O....O...~~..O...#",
      "#........~...........~~......#",
      "#.....O..~...........~~......#",
      "#..O.....~...........~~....O.#",
      "####..####..##..##..###...####",
      "#........~........~..##......#",
      "#~~~##~~~#~~~~~~~~~~~##......#",
      "#~~~##~~~~~~~~~~~~~~~##....O.#",
      "#........~........~..##......#",
      "#..=.....~...O....~..##....=.#",
      "#........~........~..##......#",
      "#...O....~..K.....~..##...####",
      "#........~........~..~~......#",
      "#......O.~........~..~~...O..#",
      "#........~........~..~~......#",
      "##############################"
    ],
    spawn: { col: 2, row: 14, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 12, row: 13 },
      { id: "cp2", col: 17, row: 13 }
    ],
    emitters: [
      { id: "em1", col: 1, row: 11, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em2", col: 2, row: 1, dir: 2, wavelength: WAVELENGTHS.AMBER }
    ],
    prisms: [
      // p1 sits on SHIELDED_FLOOR (=) at (3,11): rotate 90 deg (dir 2 -> dir 0) -> North r1 (b1) & South p2.
      { id: "p1", col: 3, row: 11, kind: "splitter", dir: 2, splitOffset: 2 },
      // p2 at (3,16): rotate CCW (-90 deg, dir 2 -> dir 0) across chasm -> r2 (Safe Corridor c1 & Bridge b2).
      { id: "p2", col: 3, row: 16, kind: "stalk", dir: 2 },
      // p3 at (2,3) inside emp1 lock radius: rotate CCW (-90 deg, dir 2 -> dir 0) between pulses -> purify st1 & hit p4.
      { id: "p3", col: 2, row: 3, kind: "stalk", dir: 2 },
      // p4 at (15,3): rotate 90 deg (dir 2 -> dir 0) -> North r3 (b3 + emp3) & South p5.
      { id: "p4", col: 15, row: 3, kind: "splitter", dir: 2, splitOffset: 2 },
      // p5 at (15,14): rotate 90 deg (dir 0 -> dir 2) -> West unlatched r4 (b4 + b5) & East across abyss to p6.
      { id: "p5", col: 15, row: 14, kind: "splitter", dir: 0, splitOffset: 2 },
      // p6 at (25,14) inside emp2 lock radius: rotate 180 deg (dir 2 -> dir 6) North up Apse shaft -> p7.
      { id: "p6", col: 25, row: 14, kind: "stalk", dir: 2 },
      // p7 at (25,3): rotate CCW (-90 deg, dir 2 -> dir 0) East -> portal receptor r5.
      { id: "p7", col: 25, row: 3, kind: "stalk", dir: 2 }
    ],
    receptors: [
      { id: "r1", col: 3, row: 7, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r2", col: 12, row: 16, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b2", "c1"] },
      { id: "r3", col: 15, row: 1, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b3", "emp3"] },
      { id: "r4", col: 11, row: 14, wavelength: WAVELENGTHS.AMBER, latched: false, links: ["b4", "b5"] },
      { id: "r5", col: 28, row: 3, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["portal"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [
          { col: 7, row: 8 },
          { col: 7, row: 9 }
        ],
        requiredReceptors: ["r1"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [
          { col: 9, row: 3 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      },
      {
        id: "c1",
        kind: "corridor",
        tiles: [
          { col: 4, row: 3 },
          { col: 5, row: 3 },
          { col: 6, row: 3 }
        ],
        requiredReceptors: ["r2"],
        gateMode: "all"
      },
      {
        id: "b3",
        kind: "bridge",
        tiles: [
          { col: 15, row: 8 },
          { col: 15, row: 9 }
        ],
        requiredReceptors: ["r3"],
        gateMode: "all"
      },
      {
        id: "b4",
        kind: "bridge",
        tiles: [
          { col: 18, row: 14 }
        ],
        requiredReceptors: ["r4"],
        gateMode: "all"
      },
      {
        id: "b5",
        kind: "bridge",
        tiles: [
          { col: 21, row: 14 },
          { col: 22, row: 14 }
        ],
        requiredReceptors: ["r4"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 2, row: 2 },
          { col: 7, row: 2 }
        ],
        loopMode: "pingpong",
        speed: 58,
        fovDeg: 62,
        viewRange: 170,
        detectTime: 1.25,
        waitSec: 0.7
      },
      {
        id: "s2",
        waypoints: [
          { col: 12, row: 5 },
          { col: 19, row: 5 }
        ],
        loopMode: "pingpong",
        speed: 62,
        fovDeg: 64,
        viewRange: 180,
        detectTime: 1.2,
        waitSec: 0.65
      },
      {
        id: "s3",
        waypoints: [
          { col: 23, row: 10 },
          { col: 27, row: 10 }
        ],
        loopMode: "pingpong",
        speed: 60,
        fovDeg: 66,
        viewRange: 180,
        detectTime: 1.2,
        waitSec: 0.7
      },
      {
        id: "s4",
        waypoints: [
          { col: 24, row: 5 },
          { col: 24, row: 12 }
        ],
        loopMode: "pingpong",
        speed: 56,
        fovDeg: 64,
        viewRange: 175,
        detectTime: 1.2,
        waitSec: 0.7
      }
    ],
    empPylons: [
      {
        id: "emp1",
        col: 5,
        row: 5,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 7.5,
        phaseOffsetSec: 1.5,
        warningSec: 1.5,
        radius: 155,
        lockSec: 3.4,
        sentryDisableSec: 3,
        respectsShielding: true
      },
      {
        id: "emp2",
        col: 26,
        row: 11,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 7.5,
        phaseOffsetSec: 4.5,
        warningSec: 1.5,
        radius: 175,
        lockSec: 3.5,
        sentryDisableSec: 3.2,
        respectsShielding: true
      },
      {
        id: "emp3",
        col: 14,
        row: 11,
        mode: EMP_PYLON_MODES.RECEPTOR,
        requiredReceptors: ["r3"],
        warningSec: 0.8,
        radius: 165,
        lockSec: 0,
        sentryDisableSec: 4.5,
        cooldownSec: 7,
        respectsShielding: true
      }
    ],
    sporeTraps: [
      {
        id: "st1",
        col: 5,
        row: 3,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      },
      {
        id: "st2",
        col: 7,
        row: 5,
        triggerRadius: 46,
        innerRadius: 18,
        effectRadius: 56,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st3",
        col: 13,
        row: 14,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st4",
        col: 26,
        row: 7,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 60,
        warningSec: 0.9,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      }
    ],
    exitPortal: {
      col: 27,
      row: 1,
      requiredReceptors: ["r1", "r2", "r3", "r5"]
    }
  };

  // src/levels/level6.js
  var level6 = {
    id: 6,
    name: "The Mycelium Core",
    status: "playable",
    timeLimitSec: 480,
    introHint: "Wake the West Relay, then route Cyan north, Amber east, and Magenta south into all three Core Anchors. Time EMP locks and use [X] against elite Sentries.",
    palette: {
      floorTint: "#17101f",
      wallTint: "#2a1a35",
      accentGlow: "#ff5cb8",
      ambientDarkness: 0.82
    },
    // 30x18 core chamber: the West Relay opens the first span into the central hub.
    // Three aligned beam lanes power the Core Anchors and their crossings to the portal.
    layout: [
      "##############################",
      "#........~..........~........#",
      "#........~....O.....~.....O..#",
      "#........~..........~........#",
      "#........~..........~........#",
      "#..O.....~...O......~..O.....#",
      "#........~..........~........#",
      "#........~..........~........#",
      "#........~..........~........#",
      "#........~..........~........#",
      "#......O.~.K.O......~.......O#",
      "#........~..........~..O.....#",
      "#........~..........~........#",
      "#...O....~..........~........#",
      "#........~....O.....~....O...#",
      "#........~..........~........#",
      "#........~..........~........#",
      "##############################"
    ],
    spawn: { col: 2, row: 14, facing: 0 },
    checkpoints: [
      { id: "cp1", col: 11, row: 10 },
      { id: "cp2", col: 23, row: 3 }
    ],
    emitters: [
      { id: "em-relay", col: 1, row: 8, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em-cyan", col: 11, row: 4, dir: 0, wavelength: WAVELENGTHS.CYAN },
      { id: "em-amber", col: 11, row: 8, dir: 0, wavelength: WAVELENGTHS.AMBER },
      { id: "em-magenta", col: 11, row: 12, dir: 0, wavelength: WAVELENGTHS.MAGENTA }
    ],
    prisms: [
      // Turn north to charge the Cyan Core Anchor; the initial south-facing beam is a decoy.
      { id: "p1", col: 15, row: 4, kind: "stalk", dir: 2 },
      // Turn east to charge the Amber Core Anchor.
      { id: "p2", col: 15, row: 8, kind: "stalk", dir: 2 },
      // Turn south to charge the Magenta Core Anchor.
      { id: "p3", col: 15, row: 12, kind: "stalk", dir: 0 }
    ],
    receptors: [
      { id: "r-relay", col: 7, row: 8, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b1"] },
      { id: "r-core-cyan", col: 15, row: 1, wavelength: WAVELENGTHS.CYAN, latched: true, links: ["b2"] },
      { id: "r-core-amber", col: 18, row: 8, wavelength: WAVELENGTHS.AMBER, latched: true, links: ["b3"] },
      { id: "r-core-magenta", col: 15, row: 16, wavelength: WAVELENGTHS.MAGENTA, latched: true, links: ["b4"] }
    ],
    bridges: [
      {
        id: "b1",
        kind: "bridge",
        tiles: [{ col: 9, row: 8 }],
        requiredReceptors: ["r-relay"],
        gateMode: "all"
      },
      {
        id: "b2",
        kind: "bridge",
        tiles: [{ col: 20, row: 4 }],
        requiredReceptors: ["r-core-cyan"],
        gateMode: "all"
      },
      {
        id: "b3",
        kind: "bridge",
        tiles: [{ col: 20, row: 8 }],
        requiredReceptors: ["r-core-amber"],
        gateMode: "all"
      },
      {
        id: "b4",
        kind: "bridge",
        tiles: [{ col: 20, row: 12 }],
        requiredReceptors: ["r-core-magenta"],
        gateMode: "all"
      }
    ],
    sentries: [
      {
        id: "s1",
        waypoints: [
          { col: 11, row: 6 },
          { col: 18, row: 6 }
        ],
        loopMode: "pingpong",
        speed: 66,
        fovDeg: 68,
        viewRange: 195,
        detectTime: 1.15,
        waitSec: 0.6
      },
      {
        id: "s2",
        waypoints: [
          { col: 11, row: 14 },
          { col: 18, row: 14 }
        ],
        loopMode: "pingpong",
        speed: 64,
        fovDeg: 68,
        viewRange: 190,
        detectTime: 1.15,
        waitSec: 0.6
      },
      {
        id: "s3",
        waypoints: [
          { col: 22, row: 6 },
          { col: 27, row: 6 }
        ],
        loopMode: "pingpong",
        speed: 68,
        fovDeg: 70,
        viewRange: 195,
        detectTime: 1.1,
        waitSec: 0.55
      }
    ],
    empPylons: [
      {
        id: "emp1",
        col: 12,
        row: 3,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 9,
        phaseOffsetSec: 1,
        warningSec: 1.5,
        radius: 145,
        lockSec: 3.2,
        sentryDisableSec: 2.5,
        disruptsUnlatchedBeams: true,
        respectsShielding: true
      },
      {
        id: "emp2",
        col: 18,
        row: 10,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 9,
        phaseOffsetSec: 4,
        warningSec: 1.5,
        radius: 145,
        lockSec: 3.2,
        sentryDisableSec: 2.5,
        disruptsUnlatchedBeams: true,
        respectsShielding: true
      },
      {
        id: "emp3",
        col: 12,
        row: 14,
        mode: EMP_PYLON_MODES.CYCLE,
        cycleSec: 9,
        phaseOffsetSec: 7,
        warningSec: 1.5,
        radius: 145,
        lockSec: 3.2,
        sentryDisableSec: 2.5,
        disruptsUnlatchedBeams: true,
        respectsShielding: true
      }
    ],
    sporeTraps: [
      {
        id: "st1",
        col: 5,
        row: 12,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st2",
        col: 15,
        row: 2,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      },
      {
        id: "st3",
        col: 12,
        row: 8,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      },
      {
        id: "st4",
        col: 15,
        row: 14,
        triggerRadius: 48,
        innerRadius: 18,
        effectRadius: 58,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: true
      },
      {
        id: "st5",
        col: 24,
        row: 6,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 60,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      },
      {
        id: "st6",
        col: 24,
        row: 10,
        triggerRadius: 50,
        innerRadius: 20,
        effectRadius: 60,
        warningSec: 1,
        activeSec: 3,
        cooldownSec: 3.5,
        sneakSafe: true,
        purifiable: false
      }
    ],
    exitPortal: {
      col: 27,
      row: 8,
      requiredReceptors: ["r-core-cyan", "r-core-amber", "r-core-magenta"]
    }
  };

  // src/levels/index.js
  var LEVELS = Object.freeze([
    level1,
    level2,
    level3,
    level4,
    level5,
    level6
  ]);
  if (LEVELS.length !== LEVEL_COUNT) {
    throw new Error(`Expected exactly ${LEVEL_COUNT} levels, found ${LEVELS.length}.`);
  }
  function getLevelById(id) {
    return LEVELS.find((lvl) => lvl.id === id) ?? null;
  }

  // src/systems/progression.js
  var MAX_RUN_TIME_SEC = 31536e3;
  function getTotalLevels() {
    return LEVELS.length;
  }
  function validateLevelDescriptor(level) {
    if (!level || !Number.isInteger(level.id) || !getLevelById(level.id)) {
      throw new Error("Cannot validate an unknown level descriptor.");
    }
    if (!Array.isArray(level.layout) || level.layout.length !== GRID_ROWS) {
      throw new Error(`Level ${level.id} (${level.name}) must have ${GRID_ROWS} layout rows.`);
    }
    for (let row = 0; row < GRID_ROWS; row += 1) {
      if (typeof level.layout[row] !== "string" || level.layout[row].length !== GRID_COLS) {
        throw new Error(
          `Level ${level.id} (${level.name}) row ${row} must contain ${GRID_COLS} tiles.`
        );
      }
    }
    const isWalkable = (position) => {
      const col = position?.col;
      const row = position?.row;
      if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= GRID_COLS || row >= GRID_ROWS) {
        return false;
      }
      return !["#", "O", "~"].includes(level.layout[row][col]);
    };
    if (!isWalkable(level.spawn)) {
      throw new Error(`Level ${level.id} (${level.name}) has a blocked or out-of-bounds spawn.`);
    }
    if (level.timeLimitSec !== void 0 && (typeof level.timeLimitSec !== "number" || !Number.isFinite(level.timeLimitSec) || level.timeLimitSec <= 0)) {
      throw new Error(`Level ${level.id} (${level.name}) has an invalid timeLimitSec.`);
    }
    const checkpointIds = /* @__PURE__ */ new Set();
    for (const checkpoint of level.checkpoints ?? []) {
      if (typeof checkpoint?.id !== "string" || checkpointIds.has(checkpoint.id) || !isWalkable(checkpoint)) {
        throw new Error(
          `Level ${level.id} (${level.name}) has a missing, duplicate, or blocked checkpoint.`
        );
      }
      checkpointIds.add(checkpoint.id);
    }
    const receptorIds = /* @__PURE__ */ new Set();
    for (const receptor of level.receptors ?? []) {
      if (!receptor?.id || receptorIds.has(receptor.id)) {
        throw new Error(`Level ${level.id} (${level.name}) has a missing or duplicate receptor ID.`);
      }
      receptorIds.add(receptor.id);
    }
    const bridgeIds = new Set((level.bridges ?? []).map((bridge) => bridge.id));
    const pylonIds = new Set((level.empPylons ?? []).map((pylon) => pylon.id));
    for (const receptor of level.receptors ?? []) {
      for (const link of receptor.links ?? []) {
        if (link !== "portal" && !bridgeIds.has(link) && !pylonIds.has(link)) {
          throw new Error(
            `Level ${level.id} (${level.name}) receptor ${receptor.id} links to unknown target ${link}.`
          );
        }
      }
    }
    for (const bridge of level.bridges ?? []) {
      for (const id of bridge.requiredReceptors ?? []) {
        if (!receptorIds.has(id)) {
          throw new Error(
            `Level ${level.id} (${level.name}) bridge ${bridge.id} requires unknown receptor ${id}.`
          );
        }
      }
    }
    for (const id of level.exitPortal?.requiredReceptors ?? []) {
      if (!receptorIds.has(id)) {
        throw new Error(`Level ${level.id} (${level.name}) portal requires unknown receptor ${id}.`);
      }
    }
    return level;
  }
  function loadLevelDescriptor(levelId) {
    const level = getLevelById(levelId);
    return level ? validateLevelDescriptor(level) : null;
  }
  function sanitizeResumeRun(raw, highestUnlockedLevel = LEVEL_COUNT) {
    if (!raw || typeof raw !== "object" || !Number.isInteger(raw.levelId)) {
      return null;
    }
    const level = loadLevelDescriptor(raw.levelId);
    if (!level || raw.levelId > highestUnlockedLevel) {
      return null;
    }
    const checkpoint = Array.isArray(level.checkpoints) ? level.checkpoints.find((candidate) => candidate.id === raw.checkpointId) : null;
    const checkpointId = checkpoint?.id ?? null;
    const validLatchedIds = new Set(
      (level.receptors ?? []).filter((receptor) => receptor.latched).map((receptor) => receptor.id)
    );
    const latchedReceptorIds = checkpointId && Array.isArray(raw.latchedReceptorIds) ? [...new Set(raw.latchedReceptorIds.filter((id) => validLatchedIds.has(id)))] : [];
    const elapsedSec = typeof raw.elapsedSec === "number" && Number.isFinite(raw.elapsedSec) ? Math.max(0, Math.min(MAX_RUN_TIME_SEC, raw.elapsedSec)) : 0;
    return { levelId: level.id, checkpointId, latchedReceptorIds, elapsedSec };
  }
  function createResumeRun(levelId, checkpoint = null, elapsedSec = 0) {
    const run = sanitizeResumeRun(
      {
        levelId,
        checkpointId: checkpoint?.id ?? null,
        latchedReceptorIds: checkpoint?.latchedReceptors ?? [],
        elapsedSec
      },
      LEVEL_COUNT
    );
    if (!run) {
      throw new Error(`Cannot create a resume record for invalid level ${String(levelId)}.`);
    }
    if (checkpoint && !run.checkpointId) {
      throw new Error(`Cannot create a resume record for unknown checkpoint ${checkpoint.id}.`);
    }
    return run;
  }
  function saveResumeProgress(saveManager, levelId, checkpoint = null, elapsedSec = 0) {
    if (!saveManager || typeof saveManager.load !== "function" || typeof saveManager.save !== "function") {
      throw new TypeError("A SaveManager is required to persist run progress.");
    }
    const data = saveManager.load();
    const effectiveCap = Math.max(LEVEL_COUNT, data.highestUnlockedLevel || LEVEL_COUNT);
    const run = sanitizeResumeRun(
      createResumeRun(levelId, checkpoint, elapsedSec),
      effectiveCap
    );
    if (!run) {
      throw new Error(`Cannot save progress for invalid level ${String(levelId)}.`);
    }
    data.resumeRun = run;
    return saveManager.save(data);
  }
  function recordLevelCompletion(saveManager, levelId, elapsedSec = 0) {
    if (!saveManager || typeof saveManager.load !== "function" || typeof saveManager.save !== "function") {
      throw new TypeError("A SaveManager is required to record level completion.");
    }
    const level = loadLevelDescriptor(levelId);
    if (!level) {
      throw new Error(`Cannot complete unknown level ${String(levelId)}.`);
    }
    const data = saveManager.load();
    if (level.id < 1 || level.id > LEVEL_COUNT) {
      throw new Error(`Cannot complete invalid level ${level.id}.`);
    }
    const key = String(level.id);
    const previous = data.levels[key] ?? {};
    const clearTime = typeof elapsedSec === "number" && Number.isFinite(elapsedSec) ? Math.max(0, Math.min(MAX_RUN_TIME_SEC, elapsedSec)) : 0;
    const bestTimeSec = typeof previous.bestTimeSec === "number" ? Math.min(previous.bestTimeSec, clearTime) : clearTime;
    data.levels[key] = {
      ...previous,
      completed: true,
      bestTimeSec
    };
    data.highestUnlockedLevel = Math.min(LEVEL_COUNT, Math.max(data.highestUnlockedLevel, level.id + 1));
    if (data.resumeRun?.levelId === level.id) {
      data.resumeRun = null;
    }
    saveManager.save(data);
    return saveManager.load();
  }

  // src/systems/saveManager.js
  var MAX_RUN_TIME_SEC2 = 31536e3;
  function createDefaultSettings() {
    return {
      muted: false,
      masterVolume: 0.9,
      sfxVolume: 0.95,
      screenShake: true,
      highContrast: false,
      colorblindSymbols: true,
      reducedMotion: false
    };
  }
  function createDefaultSaveData() {
    return {
      version: 1,
      highestUnlockedLevel: LEVEL_COUNT,
      levels: {},
      resumeRun: null,
      settings: createDefaultSettings()
    };
  }
  function clampUnit(value, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fallback;
    }
    return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
  }
  function sanitizeSettings(raw) {
    const defaults = createDefaultSettings();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return defaults;
    }
    return {
      muted: typeof raw.muted === "boolean" ? raw.muted : defaults.muted,
      masterVolume: clampUnit(raw.masterVolume, defaults.masterVolume),
      sfxVolume: clampUnit(raw.sfxVolume, defaults.sfxVolume),
      screenShake: typeof raw.screenShake === "boolean" ? raw.screenShake : defaults.screenShake,
      highContrast: typeof raw.highContrast === "boolean" ? raw.highContrast : defaults.highContrast,
      colorblindSymbols: typeof raw.colorblindSymbols === "boolean" ? raw.colorblindSymbols : defaults.colorblindSymbols,
      reducedMotion: typeof raw.reducedMotion === "boolean" ? raw.reducedMotion : defaults.reducedMotion
    };
  }
  function sanitizeLevels(raw) {
    const levels = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return levels;
    }
    for (let id = 1; id <= LEVEL_COUNT; id += 1) {
      const entry = raw[String(id)];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const sanitized = {
        completed: entry.completed === true,
        zeroAlertBadge: entry.zeroAlertBadge === true
      };
      if (typeof entry.bestTimeSec === "number" && Number.isFinite(entry.bestTimeSec) && entry.bestTimeSec >= 0 && entry.bestTimeSec <= MAX_RUN_TIME_SEC2) {
        sanitized.bestTimeSec = entry.bestTimeSec;
      }
      if (sanitized.completed || sanitized.zeroAlertBadge || sanitized.bestTimeSec !== void 0) {
        levels[String(id)] = sanitized;
      }
    }
    return levels;
  }
  function sanitizeResumeRun2(raw, highestUnlockedLevel) {
    if (!raw || typeof raw !== "object" || !Number.isInteger(raw.levelId) || raw.levelId < 1 || raw.levelId > highestUnlockedLevel || raw.levelId > LEVEL_COUNT) {
      return null;
    }
    const checkpointId = typeof raw.checkpointId === "string" && raw.checkpointId.length <= 64 ? raw.checkpointId : null;
    const latchedReceptorIds = Array.isArray(raw.latchedReceptorIds) ? [...new Set(
      raw.latchedReceptorIds.filter(
        (id) => typeof id === "string" && id.length > 0 && id.length <= 64
      )
    )].slice(0, 64) : [];
    const elapsedSec = typeof raw.elapsedSec === "number" && Number.isFinite(raw.elapsedSec) ? Math.max(0, Math.min(MAX_RUN_TIME_SEC2, raw.elapsedSec)) : 0;
    return { levelId: raw.levelId, checkpointId, latchedReceptorIds, elapsedSec };
  }
  function sanitizeSaveData(raw) {
    const defaults = createDefaultSaveData();
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.version !== 1) {
      return defaults;
    }
    const levels = sanitizeLevels(raw.levels);
    const highestUnlockedLevel = LEVEL_COUNT;
    const resumeRun = sanitizeResumeRun2(raw.resumeRun, highestUnlockedLevel);
    return {
      version: 1,
      highestUnlockedLevel,
      levels,
      resumeRun,
      settings: sanitizeSettings(raw.settings)
    };
  }
  var SaveManager = class {
    constructor(storageKey = SAVE_STORAGE_KEY, storage = null) {
      this.storageKey = storageKey;
      this.storage = storage;
      this.storageAvailable = false;
      this.preferMemoryFallback = false;
      this.hasMemoryState = false;
      this.memoryFallback = createDefaultSaveData();
    }
    _cloneMemoryFallback() {
      return sanitizeSaveData(this.memoryFallback);
    }
    _getStorage() {
      if (this.storage) {
        return this.storage;
      }
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          return window.localStorage;
        }
      } catch {
        return null;
      }
      return null;
    }
    load() {
      if (this.preferMemoryFallback) {
        return this._cloneMemoryFallback();
      }
      const store = this._getStorage();
      if (!store) {
        this.storageAvailable = false;
        this.preferMemoryFallback = true;
        return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
      }
      let raw = null;
      try {
        raw = store.getItem(this.storageKey);
        this.storageAvailable = true;
      } catch {
        this.storageAvailable = false;
        this.preferMemoryFallback = true;
        return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
      }
      if (raw === null || raw === "") {
        return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
      }
      try {
        const loaded = sanitizeSaveData(JSON.parse(raw));
        this.memoryFallback = loaded;
        this.hasMemoryState = true;
        return this._cloneMemoryFallback();
      } catch {
        return this.hasMemoryState ? this._cloneMemoryFallback() : createDefaultSaveData();
      }
    }
    save(data) {
      const normalized = sanitizeSaveData({
        ...createDefaultSaveData(),
        ...data,
        version: 1
      });
      this.memoryFallback = normalized;
      this.hasMemoryState = true;
      const store = this._getStorage();
      if (!store) {
        this.storageAvailable = false;
        this.preferMemoryFallback = true;
        return false;
      }
      try {
        store.setItem(this.storageKey, JSON.stringify(normalized));
        this.storageAvailable = true;
        this.preferMemoryFallback = false;
        return true;
      } catch {
        this.storageAvailable = false;
        this.preferMemoryFallback = true;
        return false;
      }
    }
    loadSettings() {
      return this.load().settings;
    }
    saveSettings(partialSettings) {
      const current = this.load();
      const merged = sanitizeSettings({
        ...current.settings,
        ...partialSettings
      });
      const persisted = this.save({
        ...current,
        settings: merged
      });
      return { settings: merged, persisted };
    }
  };

  // src/systems/stealth.js
  function resolveStealthConfig(level) {
    const overrides = level?.stealth;
    if (!overrides || typeof overrides !== "object") {
      return STEALTH_CONFIG;
    }
    return {
      sneakRangeMultiplier: overrides.sneakRangeMultiplier ?? STEALTH_CONFIG.sneakRangeMultiplier,
      sneakRateMultiplier: overrides.sneakRateMultiplier ?? STEALTH_CONFIG.sneakRateMultiplier,
      lanternBrightRangeMultiplier: overrides.lanternBrightRangeMultiplier ?? STEALTH_CONFIG.lanternBrightRangeMultiplier,
      lanternBrightRateMultiplier: overrides.lanternBrightRateMultiplier ?? STEALTH_CONFIG.lanternBrightRateMultiplier,
      decayRate: overrides.decayRate ?? STEALTH_CONFIG.decayRate,
      suspicionThreshold: overrides.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold,
      alertThreshold: overrides.alertThreshold ?? STEALTH_CONFIG.alertThreshold,
      alertSpeedFactor: overrides.alertSpeedFactor ?? STEALTH_CONFIG.alertSpeedFactor,
      captureDistance: overrides.captureDistance ?? STEALTH_CONFIG.captureDistance
    };
  }
  function createStealthState(level = null) {
    const cfg = resolveStealthConfig(level);
    return {
      detection: 0,
      activeSightings: 0,
      highestAlertLevel: SENTRY_ALERT_LEVELS.CALM,
      captured: false,
      capturedBy: null,
      captureReason: "",
      lastSeenX: null,
      lastSeenY: null,
      suspicionThreshold: cfg.suspicionThreshold,
      alertThreshold: cfg.alertThreshold,
      pulseTimer: 0
    };
  }
  function getEffectiveVisionRange(sentry, player, cfg = STEALTH_CONFIG) {
    let range = sentry.viewRange;
    const vis = clamp3(player?.sporeVisibilityFactor ?? 1, 0.3, 1);
    if (player?.isSneaking) {
      range *= cfg.sneakRangeMultiplier;
    }
    if (player?.lanternBright) {
      const lanternBoost = 1 + (cfg.lanternBrightRangeMultiplier - 1) * vis;
      range *= lanternBoost;
    }
    if (vis < 1) {
      range *= 0.86 + 0.14 * vis;
    }
    return Math.max(0, range);
  }
  function computeDetectionRate(sentry, player, dist, effectiveRange, cfg = STEALTH_CONFIG) {
    const baseDetectTime = Math.max(0.25, sentry.detectTime || SENTRY_CONFIG.defaultDetectTime);
    const baseRate = 1 / baseDetectTime;
    const normalizedDist = effectiveRange > 1e-4 ? clamp3(dist / effectiveRange, 0, 1) : 0;
    const proximityFactor = 0.55 + 0.75 * (1 - normalizedDist);
    let rate = baseRate * proximityFactor;
    if (player?.isSneaking) {
      rate *= cfg.sneakRateMultiplier;
    }
    if (player?.lanternBright) {
      rate *= cfg.lanternBrightRateMultiplier;
    }
    return rate;
  }
  function updateStealthSystem(worldState, dt) {
    if (!worldState || typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
      return null;
    }
    const player = worldState.player;
    const tilemap = worldState.tilemap ?? null;
    const sentries = Array.isArray(worldState.sentries) ? worldState.sentries : [];
    if (!worldState.stealth) {
      worldState.stealth = createStealthState(worldState.level);
    }
    const stealth = worldState.stealth;
    const cfg = resolveStealthConfig(worldState.level);
    stealth.suspicionThreshold = cfg.suspicionThreshold;
    stealth.alertThreshold = cfg.alertThreshold;
    if (!player || stealth.captured) {
      return stealth;
    }
    const prevAlert = stealth.highestAlertLevel;
    let activeSightings = 0;
    let peakDetection = 0;
    let highestAlert = SENTRY_ALERT_LEVELS.CALM;
    let capturingSentry = null;
    for (let i = 0; i < sentries.length; i += 1) {
      const sentry = sentries[i];
      if (!sentry) {
        continue;
      }
      if (sentry.state === SENTRY_STATES.DISABLED) {
        sentry.detection = 0;
        sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
        sentry.lastKnownTarget = null;
        sentry.canSeeTarget = false;
        continue;
      }
      const effectiveRange = getEffectiveVisionRange(sentry, player, cfg);
      const seesPlayer = isPointInSentryVision(sentry, player.x, player.y, tilemap, effectiveRange);
      sentry.canSeeTarget = seesPlayer;
      if (seesPlayer) {
        activeSightings += 1;
        const dist = Math.hypot(player.x - sentry.x, player.y - sentry.y);
        const rate = computeDetectionRate(sentry, player, dist, effectiveRange, cfg);
        sentry.detection = clamp3((sentry.detection || 0) + rate * dt, 0, 1);
        if (!sentry.lastKnownTarget) {
          sentry.lastKnownTarget = { x: player.x, y: player.y };
        } else {
          sentry.lastKnownTarget.x = player.x;
          sentry.lastKnownTarget.y = player.y;
        }
        stealth.lastSeenX = player.x;
        stealth.lastSeenY = player.y;
        if (sentry.detection >= 0.05) {
          triggerSentryInvestigation(sentry, sentry.lastKnownTarget, tilemap);
        }
        if (sentry.detection >= 1 || sentry.detection >= cfg.alertThreshold && dist <= cfg.captureDistance) {
          capturingSentry = sentry;
        }
      } else {
        sentry.detection = Math.max(0, (sentry.detection || 0) - cfg.decayRate * dt);
      }
      if (sentry.detection >= cfg.alertThreshold) {
        sentry.alertLevel = SENTRY_ALERT_LEVELS.ALERT;
      } else if (sentry.detection >= cfg.suspicionThreshold || sentry.state === SENTRY_STATES.INVESTIGATE) {
        sentry.alertLevel = SENTRY_ALERT_LEVELS.SUSPICIOUS;
      } else {
        sentry.alertLevel = SENTRY_ALERT_LEVELS.CALM;
      }
      if (sentry.detection > peakDetection) {
        peakDetection = sentry.detection;
      }
      if (sentry.alertLevel === SENTRY_ALERT_LEVELS.ALERT) {
        highestAlert = SENTRY_ALERT_LEVELS.ALERT;
      } else if (sentry.alertLevel === SENTRY_ALERT_LEVELS.SUSPICIOUS && highestAlert === SENTRY_ALERT_LEVELS.CALM) {
        highestAlert = SENTRY_ALERT_LEVELS.SUSPICIOUS;
      }
    }
    stealth.detection = peakDetection;
    stealth.activeSightings = activeSightings;
    stealth.highestAlertLevel = highestAlert;
    if (peakDetection > 0) {
      stealth.pulseTimer += dt * STEALTH_CONFIG.alertPulseRate;
    } else {
      stealth.pulseTimer = 0;
    }
    if (capturingSentry) {
      stealth.detection = 1;
      stealth.captured = true;
      stealth.capturedBy = capturingSentry.id ?? "sentry";
      stealth.captureReason = "Spotted and intercepted by a Spore-Watcher Sentry.";
    }
    stealth.justEnteredSuspicion = prevAlert === SENTRY_ALERT_LEVELS.CALM && highestAlert === SENTRY_ALERT_LEVELS.SUSPICIOUS;
    stealth.justEnteredAlert = prevAlert !== SENTRY_ALERT_LEVELS.ALERT && highestAlert === SENTRY_ALERT_LEVELS.ALERT;
    return stealth;
  }

  // src/ui/hud.js
  function formatTimerSeconds(totalSec) {
    const safe = Math.max(0, Math.ceil(typeof totalSec === "number" && Number.isFinite(totalSec) ? totalSec : 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  function getHudButtons(worldState) {
    const emp = worldState?.emp;
    const empVisible = Boolean(emp && emp.enabled !== false);
    const buttons = [
      { id: "lantern", x: 580, y: 12, w: 88, h: 26 },
      { id: "mute", x: 674, y: 12, w: 46, h: 26 },
      { id: "pause", x: 726, y: 12, w: 50, h: 26 }
    ];
    if (empVisible) {
      buttons.push({ id: "emp", x: CANVAS_WIDTH - 178, y: 12, w: 164, h: 44 });
    }
    return buttons;
  }
  function getStealthVisuals(stealth) {
    const detection = clamp3(stealth?.detection ?? 0, 0, 1);
    const suspicionAt = stealth?.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold;
    const alertAt = stealth?.alertThreshold ?? STEALTH_CONFIG.alertThreshold;
    if (detection >= alertAt) {
      return {
        label: "ALERT!",
        color: "#ff6368",
        border: "rgba(255, 99, 104, 0.85)"
      };
    }
    if (detection >= suspicionAt || (stealth?.activeSightings ?? 0) > 0) {
      return {
        label: "SUSPICIOUS",
        color: "#ffc14d",
        border: "rgba(255, 193, 77, 0.78)"
      };
    }
    if (detection > 0.02) {
      return {
        label: "CAUTIOUS",
        color: "#edd277",
        border: "rgba(237, 210, 119, 0.62)"
      };
    }
    return {
      label: "HIDDEN",
      color: "#4ef0d9",
      border: "rgba(78, 240, 217, 0.48)"
    };
  }
  function renderStealthMeter(ctx, worldState, accessibility = null) {
    const player = worldState?.player;
    const stealth = worldState?.stealth;
    const detection = clamp3(stealth?.detection ?? 0, 0, 1);
    const pct = Math.round(detection * 100);
    const visuals = getStealthVisuals(stealth);
    const suspicionAt = stealth?.suspicionThreshold ?? STEALTH_CONFIG.suspicionThreshold;
    const alertAt = stealth?.alertThreshold ?? STEALTH_CONFIG.alertThreshold;
    const highContrast = Boolean(accessibility?.highContrast);
    const boxX = 14;
    const boxY = 12;
    const boxW = 214;
    const boxH = 44;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(6, 10, 17, 0.92)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = highContrast ? visuals.color : visuals.border;
    ctx.lineWidth = highContrast ? 1.8 : 1.1;
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.textAlign = "left";
    ctx.fillStyle = visuals.color;
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`STEALTH · ${visuals.label}`, boxX + 10, boxY + 17);
    ctx.textAlign = "right";
    ctx.fillStyle = detection > 0.01 ? visuals.color : "#c4d8e6";
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${pct}%`, boxX + boxW - 10, boxY + 17);
    const barX = boxX + 10;
    const barY = boxY + 25;
    const barW = boxW - 20;
    const barH = 9;
    ctx.fillStyle = "rgba(18, 27, 40, 0.95)";
    ctx.fillRect(barX, barY, barW, barH);
    if (detection > 5e-3) {
      ctx.fillStyle = visuals.color;
      ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * detection)), barH);
    }
    ctx.fillStyle = "rgba(220, 232, 245, 0.65)";
    ctx.fillRect(Math.round(barX + barW * suspicionAt), barY - 1, 1, barH + 2);
    ctx.fillRect(Math.round(barX + barW * alertAt), barY - 1, 1, barH + 2);
    let badgeX = boxX + boxW + 8;
    if (player?.isSneaking) {
      ctx.fillStyle = "rgba(6, 14, 20, 0.92)";
      ctx.fillRect(badgeX, boxY, 64, 22);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.68)";
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX, boxY, 64, 22);
      ctx.textAlign = "center";
      ctx.fillStyle = "#5cf5df";
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("SNEAK", badgeX + 32, boxY + 15);
      badgeX += 70;
    }
    const sporeExposure = clamp3(player?.sporeExposure ?? 0, 0, 1);
    if ((player?.sporeEffectTimer ?? 0) > 0 || sporeExposure > 0.03) {
      ctx.fillStyle = "rgba(22, 26, 10, 0.92)";
      ctx.fillRect(badgeX, boxY, 92, 22);
      ctx.strokeStyle = "rgba(182, 214, 72, 0.78)";
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX, boxY, 92, 22);
      ctx.textAlign = "center";
      ctx.fillStyle = "#d3ef6b";
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        (player?.sporeEffectTimer ?? 0) > 0 ? "SPORES" : `HAZE ${Math.round(sporeExposure * 100)}%`,
        badgeX + 46,
        boxY + 15
      );
    }
    if ((stealth?.activeSightings ?? 0) > 0) {
      const pulse = accessibility?.reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(stealth?.pulseTimer ?? 0);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "rgba(18, 8, 12, 0.9)";
      ctx.fillRect(CANVAS_WIDTH * 0.5 - 170, 62, 340, 24);
      ctx.textAlign = "center";
      ctx.fillStyle = detection >= alertAt ? "#ff686d" : "#ffc554";
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      const warnText = detection >= alertAt ? "SENTRY ALERTED — BREAK LINE OF SIGHT" : "IN SENTRY VISION — MOVE BEHIND COVER";
      ctx.fillText(warnText, CANVAS_WIDTH * 0.5, 78);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  function renderTimerHud(ctx, worldState, accessibility = null) {
    if (typeof worldState?.timeRemainingSec !== "number") {
      return;
    }
    const remaining = Math.max(0, worldState.timeRemainingSec);
    const low = remaining <= 30;
    const critical = remaining <= 10;
    const highContrast = Boolean(accessibility?.highContrast);
    const boxW = 160;
    const boxH = 44;
    const boxX = Math.round(CANVAS_WIDTH * 0.5 - boxW * 0.5);
    const boxY = 12;
    const accent = critical ? "#ff6368" : low ? "#ffc14d" : "#eefcf9";
    const border = highContrast ? "#ffffff" : critical ? "rgba(255, 99, 104, 0.85)" : low ? "rgba(255, 193, 77, 0.75)" : "rgba(59, 232, 208, 0.48)";
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(6, 10, 17, 0.92)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = border;
    ctx.lineWidth = highContrast ? 1.8 : 1.1;
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.textAlign = "center";
    ctx.fillStyle = critical ? "#ff9ca0" : "#a8c2d4";
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("CHAMBER TIMER", boxX + boxW * 0.5, boxY + 15);
    ctx.fillStyle = accent;
    ctx.font = '700 18px "Consolas", "Courier New", monospace';
    ctx.fillText(formatTimerSeconds(remaining), boxX + boxW * 0.5, boxY + 37);
    ctx.restore();
  }
  function renderQuickButtons(ctx, worldState, accessibility = null) {
    const player = worldState?.player;
    const muted = Boolean(accessibility?.muted);
    const highContrast = Boolean(accessibility?.highContrast);
    const hoveredId = worldState?.hoveredHudId ?? null;
    const buttons = [
      {
        id: "lantern",
        x: 580,
        y: 12,
        w: 88,
        h: 26,
        label: player?.lanternBright ? "LIGHT [F]" : "DIM [F]",
        color: player?.lanternBright ? "#ffc759" : "#65f0db",
        border: player?.lanternBright ? "rgba(255, 199, 89, 0.75)" : "rgba(59, 232, 208, 0.55)"
      },
      {
        id: "mute",
        x: 674,
        y: 12,
        w: 46,
        h: 26,
        label: muted ? "OFF" : "SFX",
        color: muted ? "#ffb45c" : "#cde4f2",
        border: muted ? "rgba(255, 180, 92, 0.7)" : "rgba(110, 150, 176, 0.55)"
      },
      {
        id: "pause",
        x: 726,
        y: 12,
        w: 50,
        h: 26,
        label: "PAUSE",
        color: "#dcebf5",
        border: "rgba(110, 150, 176, 0.55)"
      }
    ];
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    for (let i = 0; i < buttons.length; i += 1) {
      const b = buttons[i];
      const hovered = hoveredId === b.id;
      ctx.fillStyle = hovered ? "rgba(20, 44, 58, 0.96)" : "rgba(6, 10, 17, 0.92)";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = hovered || highContrast ? "#65f0db" : b.border;
      ctx.lineWidth = hovered ? 1.5 : 1;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.textAlign = "center";
      ctx.fillStyle = b.color;
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(b.label, Math.round(b.x + b.w * 0.5), b.y + 17);
    }
    ctx.restore();
  }
  function renderEmpHud(ctx, worldState, accessibility = null) {
    const emp = worldState?.emp;
    if (!emp || emp.enabled === false) {
      return;
    }
    const highContrast = Boolean(accessibility?.highContrast);
    const hovered = worldState?.hoveredHudId === "emp";
    const remaining = Math.max(0, emp.cooldownRemaining ?? 0);
    const duration = Math.max(0.1, emp.cooldownDuration ?? 8);
    const ready = remaining <= 0.01;
    const chargeRatio = ready ? 1 : clamp3(1 - remaining / duration, 0, 1);
    const boxW = 164;
    const boxH = 44;
    const boxX = CANVAS_WIDTH - boxW - 14;
    const boxY = 12;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = hovered && ready ? "rgba(14, 34, 48, 0.96)" : "rgba(6, 10, 17, 0.92)";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = highContrast ? "#8ef3ff" : ready ? "rgba(82, 220, 255, 0.72)" : "rgba(82, 152, 210, 0.48)";
    ctx.lineWidth = highContrast || hovered ? 1.8 : 1.1;
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.textAlign = "left";
    ctx.fillStyle = ready ? "#75ebff" : "#9cc2de";
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText("EMP [X]", boxX + 10, boxY + 17);
    ctx.textAlign = "right";
    ctx.fillStyle = ready ? "#a3f8ff" : "#cfe2ef";
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(ready ? "READY" : `${remaining.toFixed(1)}s`, boxX + boxW - 10, boxY + 17);
    const barX = boxX + 10;
    const barY = boxY + 25;
    const barW = boxW - 20;
    const barH = 9;
    ctx.fillStyle = "rgba(18, 27, 40, 0.95)";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = ready ? "#5ce1ff" : "#4396cc";
    ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * chargeRatio)), barH);
    ctx.restore();
  }
  function renderHud(ctx, worldState, accessibility = null) {
    if (!ctx || !worldState?.player) {
      return;
    }
    const { level, tilemap, player, camera, receptors = [], exitPortal = null, introTimer = 0 } = worldState;
    const tilePos = tilemap ? tilemap.worldToTile(player.x, player.y) : { col: 0, row: 0 };
    const modeLabel = camera?.isPeeking ? "PEEKING" : player.animationState.toUpperCase();
    let activeReceptors = 0;
    for (let i = 0; i < receptors.length; i += 1) {
      if (receptors[i].active) {
        activeReceptors += 1;
      }
    }
    const portalStatus = exitPortal?.open ? "PORTAL OPEN" : "PORTAL SEALED";
    renderStealthMeter(ctx, worldState, accessibility);
    renderTimerHud(ctx, worldState, accessibility);
    renderQuickButtons(ctx, worldState, accessibility);
    renderEmpHud(ctx, worldState, accessibility);
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    if (introTimer > 0 && (worldState.stealth?.activeSightings ?? 0) === 0) {
      const fade = accessibility?.reducedMotion ? 1 : Math.min(1, introTimer / 0.8);
      ctx.globalAlpha = fade;
      const bannerX = Math.round(CANVAS_WIDTH * 0.5 - 300);
      ctx.fillStyle = "rgba(6, 11, 18, 0.94)";
      ctx.fillRect(bannerX, 66, 600, 52);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bannerX, 66, 600, 52);
      ctx.textAlign = "center";
      ctx.fillStyle = "#5cf5df";
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        `CHAMBER 0${level?.id ?? 1} · ${(level?.name ?? "The Fungal Entrance").toUpperCase()}`,
        Math.round(CANVAS_WIDTH * 0.5),
        86
      );
      ctx.fillStyle = "#d4e4f0";
      ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        level?.introHint ?? "Rotate prism stalks (Q/E or Click) to bridge chasms and open the Exit Portal.",
        Math.round(CANVAS_WIDTH * 0.5),
        106,
        580
      );
      ctx.globalAlpha = 1;
    }
    const footerY = CANVAS_HEIGHT - 38;
    ctx.fillStyle = "rgba(5, 8, 14, 0.94)";
    ctx.fillRect(0, footerY, CANVAS_WIDTH, CANVAS_HEIGHT - footerY);
    ctx.strokeStyle = accessibility?.highContrast ? "rgba(220, 250, 255, 0.82)" : "rgba(59, 232, 208, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footerY);
    ctx.lineTo(CANVAS_WIDTH, footerY);
    ctx.stroke();
    const chamberStatus = `0${level?.id ?? 1} · ${level?.name ?? "The Fungal Entrance"} · ${player.isSneaking ? "SNEAK" : modeLabel} · LANTERN ${player.lanternBright ? "BRIGHT" : "DIM"}`;
    const checkpointStatus = worldState.activeCheckpoint?.id ?? "NONE";
    const progressStatus = `SEALS ${activeReceptors}/${receptors.length} · ${portalStatus} · CHECKPOINT ${checkpointStatus} · TILE ${tilePos.col},${tilePos.row}`;
    ctx.textAlign = "left";
    ctx.fillStyle = accessibility?.highContrast ? "#ffffff" : "#7bf5e4";
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(chamberStatus, 16, footerY + 16, 460);
    ctx.textAlign = "right";
    ctx.fillStyle = accessibility?.highContrast ? "#ffffff" : "#e2edf5";
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      progressStatus,
      CANVAS_WIDTH - 16,
      footerY + 16,
      450
    );
    ctx.textAlign = "center";
    ctx.fillStyle = accessibility?.highContrast ? "#ffffff" : "#bfd1df";
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      "MOVE WASD/ARROWS/CLICK · SNEAK SHIFT · ROTATE Q/E/CLICK · PEEK TAB/C/R-HOLD · EMP X · LIGHT F · PAUSE ESC",
      Math.round(CANVAS_WIDTH * 0.5),
      CANVAS_HEIGHT - 7,
      CANVAS_WIDTH - 24
    );
    ctx.restore();
  }

  // src/systems/accessibility.js
  var AccessibilityState = class {
    constructor(settings = {}) {
      this.apply(settings);
    }
    apply(settings = {}) {
      this.highContrast = settings.highContrast === true;
      this.colorblindSymbols = settings.colorblindSymbols !== false;
      this.reducedMotion = settings.reducedMotion === true;
      return this;
    }
    toggleHighContrast() {
      this.highContrast = !this.highContrast;
      return this.highContrast;
    }
    toggleColorblindSymbols() {
      this.colorblindSymbols = !this.colorblindSymbols;
      return this.colorblindSymbols;
    }
    toggleReducedMotion() {
      this.reducedMotion = !this.reducedMotion;
      return this.reducedMotion;
    }
  };

  // src/ui/menuAtmosphere.js
  var SPORE_COUNT = 44;
  var SPORE_COLORS = ["#3be8d0", "#2cc4b0", "#f5b642", "#6ea8ff"];
  function createSpore(seed) {
    const s1 = Math.sin(seed * 12.9898) * 43758.5453;
    const s2 = Math.sin(seed * 78.233) * 24634.6345;
    const s3 = Math.sin(seed * 39.425) * 19384.231;
    const r1 = s1 - Math.floor(s1);
    const r2 = s2 - Math.floor(s2);
    const r3 = s3 - Math.floor(s3);
    return {
      x: r1 * CANVAS_WIDTH,
      y: r2 * CANVAS_HEIGHT,
      radius: 1.2 + r3 * 2.4,
      speedY: -(6 + r1 * 12),
      driftAmp: 6 + r2 * 12,
      driftFreq: 0.4 + r3 * 0.8,
      phase: r1 * Math.PI * 2,
      alpha: 0.18 + r2 * 0.45,
      color: SPORE_COLORS[seed % SPORE_COLORS.length]
    };
  }
  var MenuAtmosphere = class {
    constructor() {
      this.time = 0;
      this.spores = Array.from({ length: SPORE_COUNT }, (_, i) => createSpore(i + 1));
    }
    update(dt, reducedMotion = false) {
      const safeDt = Math.min(Math.max(dt, 0), 0.1);
      if (reducedMotion) {
        return;
      }
      this.time += safeDt;
      for (const spore of this.spores) {
        spore.y += spore.speedY * safeDt;
        if (spore.y < -12) {
          spore.y = CANVAS_HEIGHT + 12;
        }
      }
    }
    render(ctx) {
      const bgGrad = ctx.createRadialGradient(
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.36,
        40,
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        CANVAS_WIDTH * 0.72
      );
      bgGrad.addColorStop(0, "#0e1926");
      bgGrad.addColorStop(0.55, "#080e17");
      bgGrad.addColorStop(1, "#04060b");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      this._renderCavernSilhouettes(ctx);
      this._renderMyceliumVeins(ctx);
      this._renderPeriscopeReticle(ctx);
      this._renderSpores(ctx);
      const vig = ctx.createRadialGradient(
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        CANVAS_HEIGHT * 0.36,
        CANVAS_WIDTH * 0.5,
        CANVAS_HEIGHT * 0.5,
        CANVAS_WIDTH * 0.66
      );
      vig.addColorStop(0, "rgba(4, 6, 11, 0)");
      vig.addColorStop(1, "rgba(3, 5, 9, 0.72)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    _renderCavernSilhouettes(ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(5, 8, 14, 0.85)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 56);
      ctx.lineTo(95, 34);
      ctx.lineTo(140, 74);
      ctx.lineTo(220, 28);
      ctx.lineTo(340, 48);
      ctx.lineTo(480, 18);
      ctx.lineTo(630, 46);
      ctx.lineTo(750, 24);
      ctx.lineTo(835, 68);
      ctx.lineTo(915, 32);
      ctx.lineTo(CANVAS_WIDTH, 54);
      ctx.lineTo(CANVAS_WIDTH, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_HEIGHT);
      ctx.lineTo(0, CANVAS_HEIGHT - 44);
      ctx.lineTo(130, CANVAS_HEIGHT - 26);
      ctx.lineTo(250, CANVAS_HEIGHT - 54);
      ctx.lineTo(390, CANVAS_HEIGHT - 24);
      ctx.lineTo(570, CANVAS_HEIGHT - 22);
      ctx.lineTo(710, CANVAS_HEIGHT - 52);
      ctx.lineTo(845, CANVAS_HEIGHT - 28);
      ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 48);
      ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    _renderMyceliumVeins(ctx) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 1.1);
      ctx.save();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgba(59, 232, 208, ${(0.08 + pulse * 0.07).toFixed(3)})`;
      const tendrils = [
        [0, 490, 90, 470, 165, 515, 240, 540],
        [0, 520, 68, 535, 130, 560, 195, 576],
        [CANVAS_WIDTH, 495, 865, 478, 790, 522, 710, 545],
        [CANVAS_WIDTH, 532, 880, 548, 825, 568, 760, 576],
        [0, 88, 65, 118, 120, 102, 175, 136],
        [CANVAS_WIDTH, 92, 895, 122, 838, 106, 782, 140]
      ];
      for (const [x0, y0, cx1, cy1, cx2, cy2, x1, y1] of tendrils) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
        ctx.stroke();
      }
      ctx.restore();
    }
    _renderPeriscopeReticle(ctx) {
      const cx = CANVAS_WIDTH * 0.5;
      const cy = 122;
      const rot = this.time * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.11)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 165, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.rotate(rot);
      ctx.setLineDash([12, 18]);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.2)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 132, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.rotate(-rot * 1.4);
      ctx.setLineDash([4, 24]);
      ctx.strokeStyle = "rgba(245, 182, 66, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    }
    _renderSpores(ctx) {
      ctx.save();
      for (const spore of this.spores) {
        const swayX = spore.x + Math.sin(this.time * spore.driftFreq + spore.phase) * spore.driftAmp;
        const flicker = 0.75 + 0.25 * Math.sin(this.time * 2.1 + spore.phase);
        const alpha = spore.alpha * flicker;
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = spore.color;
        ctx.beginPath();
        ctx.arc(swayX, spore.y, spore.radius * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(swayX, spore.y, spore.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  // src/ui/menus.js
  var MENU_SCREENS = Object.freeze({
    TITLE: "TITLE",
    LEVEL_SELECT: "LEVEL_SELECT",
    HOW_TO_PLAY: "HOW_TO_PLAY",
    SETTINGS: "SETTINGS",
    CHAMBER_PREVIEW: "CHAMBER_PREVIEW"
  });
  var TITLE_OPTIONS = Object.freeze([
    { id: "start", label: "Start Game", hint: "Enter Chamber 01: The Fungal Entrance" },
    { id: "levelSelect", label: "Level Select", hint: "Browse all 6 subterranean fungal chambers" },
    { id: "howToPlay", label: "How to Play", hint: "Review stealth, optics & keyboard controls" },
    { id: "settings", label: "Settings", hint: "Adjust audio, gameplay & accessibility options" }
  ]);
  var CONTINUE_OPTION = Object.freeze({
    id: "continue",
    label: "Continue Game",
    hint: "Resume your saved chamber progress"
  });
  var LEVEL_SUBTITLES = Object.freeze({
    1: "Shallow threshold · Basic prisms & stealth",
    2: "Chasm walkways · Beam splitters & bridges",
    3: "Fungal maze · Dormant spore traps",
    4: "Brass conduits · EMP pulse lockouts",
    5: "Cathedral abyss · Multi-system synthesis",
    6: "Radiant nexus · Three simultaneous core seals"
  });
  var CONTROL_ROWS = Object.freeze([
    ["WASD / Arrows / Click", "Move scout / Navigate menus"],
    ["Shift (Hold)", "Sneak silently & avoid spore triggers"],
    ["E / Left-Click Prism", "Rotate reachable prism CW (90°)"],
    ["Q / Right-Click Prism", "Rotate reachable prism CCW (90°)"],
    ["Tab / C / Right-Hold", "Periscope Peek ahead behind cover"],
    ["X  |  F", "Emit EMP pulse | Toggle Biolume Lantern"],
    ["Enter / Space / Click", "Confirm or select menu option"],
    ["Esc / P", "Pause game / Return to previous menu"],
    ["R  |  M  |  H", "Restart | Mute audio | High-Contrast"]
  ]);
  var SETTINGS_OPTIONS = Object.freeze([
    { key: "masterVolume", label: "Master Volume", type: "slider" },
    { key: "sfxVolume", label: "Sound Effects Volume", type: "slider" },
    { key: "screenShake", label: "Screen Shake", type: "toggle" },
    { key: "highContrast", label: "High-Contrast Mode", type: "toggle" },
    { key: "colorblindSymbols", label: "Colorblind Beam Symbols", type: "toggle" },
    { key: "reducedMotion", label: "Reduced Motion", type: "toggle" },
    { key: "reset", label: "Reset to Defaults", type: "action" },
    { key: "back", label: "Back to Title", type: "action" }
  ]);
  var TRANSITION_DURATION = 0.22;
  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }
  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  var MenuManager = class {
    constructor({
      saveManager = null,
      onAnnounce = null,
      onScreenChange = null,
      onEnterChamber = null,
      onSettingsChange = null
    } = {}) {
      this.saveManager = saveManager;
      this.onAnnounce = onAnnounce;
      this.onScreenChange = typeof onScreenChange === "function" ? onScreenChange : null;
      this.onEnterChamber = typeof onEnterChamber === "function" ? onEnterChamber : null;
      this.onSettingsChange = typeof onSettingsChange === "function" ? onSettingsChange : null;
      this.atmosphere = new MenuAtmosphere();
      this.currentScreen = MENU_SCREENS.TITLE;
      this.previousScreen = null;
      this.transitionProgress = 1;
      this.time = 0;
      this.selectedIndex = 0;
      this.titleIndex = 0;
      this.levelIndex = 0;
      this.settingsIndex = 0;
      this.previewIndex = 0;
      this.unlockedLevelCap = LEVEL_COUNT;
      this.previewLevelId = 1;
      this.previewResumeRun = null;
      this.resumeRun = null;
      this.statusMessage = "";
      this.statusTimer = 0;
      this.storagePersisted = true;
      this.settings = this._loadInitialSettings();
      this.accessibility = new AccessibilityState(this.settings);
      this._refreshProgress();
    }
    _loadInitialSettings() {
      if (this.saveManager && typeof this.saveManager.loadSettings === "function") {
        const loaded = this.saveManager.loadSettings();
        this.storagePersisted = this.saveManager.storageAvailable !== false;
        return sanitizeSettings(loaded);
      }
      this.storagePersisted = false;
      return createDefaultSettings();
    }
    _persistSettings(partial) {
      const merged = sanitizeSettings({ ...this.settings, ...partial });
      this.settings = merged;
      this.accessibility.apply(merged);
      if (this.saveManager && typeof this.saveManager.saveSettings === "function") {
        const result = this.saveManager.saveSettings(merged);
        this.storagePersisted = Boolean(result?.persisted);
      }
      if (this.onSettingsChange) {
        this.onSettingsChange({ ...this.settings });
      }
      this._refreshProgress();
    }
    setMuted(muted) {
      this._persistSettings({ muted: Boolean(muted) });
    }
    toggleSetting(key) {
      let value;
      if (key === "screenShake") {
        value = !this.settings.screenShake;
      } else if (key === "highContrast") {
        value = this.accessibility.toggleHighContrast();
      } else if (key === "colorblindSymbols") {
        value = this.accessibility.toggleColorblindSymbols();
      } else if (key === "reducedMotion") {
        value = this.accessibility.toggleReducedMotion();
      } else {
        throw new RangeError(`Unsupported toggle setting: ${String(key)}.`);
      }
      this._persistSettings({ [key]: value });
      return value;
    }
    _refreshProgress() {
      this.unlockedLevelCap = LEVEL_COUNT;
      if (!this.saveManager || typeof this.saveManager.load !== "function") {
        this.resumeRun = null;
        return;
      }
      const data = this.saveManager.load();
      this.resumeRun = data.resumeRun ?? null;
      const titleOptions = this._getTitleOptions();
      if (this.titleIndex >= titleOptions.length) {
        this.titleIndex = 0;
      }
    }
    _getTitleOptions() {
      return this.resumeRun ? [CONTINUE_OPTION, ...TITLE_OPTIONS] : TITLE_OPTIONS;
    }
    _announce(text) {
      if (typeof this.onAnnounce === "function" && text) {
        this.onAnnounce(text);
      }
    }
    _setStatus(message, duration = 2.6) {
      this.statusMessage = message;
      this.statusTimer = duration;
      this._announce(message);
    }
    _syncSelectedIndexForScreen(screen) {
      if (screen === MENU_SCREENS.TITLE) {
        this.selectedIndex = this.titleIndex;
      } else if (screen === MENU_SCREENS.LEVEL_SELECT) {
        this.selectedIndex = this.levelIndex;
      } else if (screen === MENU_SCREENS.SETTINGS) {
        this.selectedIndex = this.settingsIndex;
      } else if (screen === MENU_SCREENS.CHAMBER_PREVIEW) {
        this.previewIndex = 0;
        this.selectedIndex = 0;
      } else {
        this.selectedIndex = 0;
      }
    }
    _navigateTo(nextScreen) {
      if (nextScreen === this.currentScreen) {
        return;
      }
      this._refreshProgress();
      this.previousScreen = this.currentScreen;
      this.currentScreen = nextScreen;
      this.transitionProgress = 0;
      this.statusMessage = "";
      this.statusTimer = 0;
      this._syncSelectedIndexForScreen(nextScreen);
      this.announceCurrentFocus();
      if (this.onScreenChange) {
        this.onScreenChange(nextScreen, this.previousScreen);
      }
    }
    /**
     * Snaps the menu cleanly to the requested screen without crossfade or onScreenChange recursion.
     */
    syncScreen(screen) {
      if (!Object.values(MENU_SCREENS).includes(screen)) {
        return false;
      }
      this._refreshProgress();
      this.currentScreen = screen;
      this.previousScreen = null;
      this.transitionProgress = 1;
      this.statusMessage = "";
      this.statusTimer = 0;
      this._syncSelectedIndexForScreen(screen);
      this.announceCurrentFocus();
      return true;
    }
    announceCurrentFocus() {
      this._announceCurrentFocus();
    }
    _announceCurrentFocus() {
      if (this.currentScreen === MENU_SCREENS.TITLE) {
        const item = this._getTitleOptions()[this.titleIndex];
        this._announce(`Title menu. ${item.label}. ${item.hint}`);
      } else if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
        if (this.levelIndex === LEVELS.length) {
          this._announce("Level Select. Back to Title.");
        } else {
          const lvl = LEVELS[this.levelIndex];
          const status = this.isLevelUnlocked(lvl.id) ? "Unlocked" : "Locked";
          this._announce(`Level Select. Chamber ${lvl.id}: ${lvl.name}. ${status}.`);
        }
      } else if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
        this._announce("How to Play. Keyboard controls and stealth briefing. Press Enter or Escape to go back.");
      } else if (this.currentScreen === MENU_SCREENS.SETTINGS) {
        const option = SETTINGS_OPTIONS[this.settingsIndex];
        let value = "";
        if (option.type === "slider") {
          value = `${Math.round(this.settings[option.key] * 100)} percent`;
        } else if (option.type === "toggle") {
          value = this.settings[option.key] ? "On" : "Off";
          if (option.key === "screenShake" && this.settings.reducedMotion) {
            value += ", suppressed by Reduced Motion";
          }
        }
        this._announce(`Settings. ${option.label}${value ? `. ${value}` : ""}.`);
      } else if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
        const lvl = getLevelById(this.previewLevelId) ?? LEVELS[0];
        const action = this.previewIndex === 0 ? this.previewResumeRun ? "Press Enter to continue the saved run." : "Press Enter to enter the chamber." : "Press Enter or Escape to return to the menu.";
        this._announce(`Chamber ${lvl.id}: ${lvl.name} briefing. ${action}`);
      }
    }
    isLevelUnlocked(levelId) {
      return Boolean(getLevelById(levelId));
    }
    getActiveOptionsCount() {
      if (this.currentScreen === MENU_SCREENS.TITLE) {
        return this._getTitleOptions().length;
      }
      if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
        return LEVELS.length + 1;
      }
      if (this.currentScreen === MENU_SCREENS.SETTINGS) {
        return SETTINGS_OPTIONS.length;
      }
      return 1;
    }
    handlePointer(event) {
      if (!event || !Number.isFinite(event.x) || !Number.isFinite(event.y)) {
        return { handled: false, cursor: "default" };
      }
      const px = event.x;
      const py = event.y;
      const isClick = event.type === "down" && event.button === 0;
      const cx = CANVAS_WIDTH / 2;
      const inRect = (x, y, w, h) => px >= x && px <= x + w && py >= y && py <= y + h;
      if (this.currentScreen === MENU_SCREENS.TITLE) {
        const options = this._getTitleOptions();
        const compact = options.length > TITLE_OPTIONS.length;
        const startY = compact ? 254 : 278;
        const rowH = compact ? 45 : 52;
        const boxW = 340;
        const boxH = compact ? 38 : 42;
        const x = cx - boxW / 2;
        for (let i = 0; i < options.length; i += 1) {
          const y = startY + i * rowH;
          if (inRect(x, y, boxW, boxH)) {
            if (this.titleIndex !== i) {
              this.titleIndex = i;
              this.selectedIndex = i;
              this._announceCurrentFocus();
            }
            if (isClick) {
              this._handleTitleInput({ isUp: false, isDown: false, isConfirm: true });
            }
            return { handled: true, cursor: "pointer" };
          }
        }
        return { handled: false, cursor: "default" };
      }
      if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
        const cols = 2;
        const cardW = 396;
        const cardH = 92;
        const gapX = 24;
        const gapY = 16;
        const startX = cx - (cols * cardW + gapX) / 2;
        const startY = 112;
        for (let idx = 0; idx < LEVELS.length; idx += 1) {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = startX + col * (cardW + gapX);
          const y = startY + row * (cardH + gapY);
          if (inRect(x, y, cardW, cardH)) {
            if (this.levelIndex !== idx) {
              this.levelIndex = idx;
              this.selectedIndex = idx;
              this._announceCurrentFocus();
            }
            if (isClick) {
              this._handleLevelSelectInput({
                isUp: false,
                isDown: false,
                isLeft: false,
                isRight: false,
                isConfirm: true,
                isBack: false
              });
            }
            return { handled: true, cursor: "pointer" };
          }
        }
        if (inRect(cx - 120, 442, 240, 38)) {
          if (this.levelIndex !== LEVELS.length) {
            this.levelIndex = LEVELS.length;
            this.selectedIndex = LEVELS.length;
            this._announceCurrentFocus();
          }
          if (isClick) {
            this._navigateTo(MENU_SCREENS.TITLE);
          }
          return { handled: true, cursor: "pointer" };
        }
        return { handled: false, cursor: "default" };
      }
      if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
        if (inRect(cx - 120, 448, 240, 38)) {
          if (isClick) {
            this._navigateTo(MENU_SCREENS.TITLE);
          }
          return { handled: true, cursor: "pointer" };
        }
        return { handled: false, cursor: "default" };
      }
      if (this.currentScreen === MENU_SCREENS.SETTINGS) {
        const boxW = 600;
        const boxX = cx - boxW / 2;
        const startY = 108;
        const rowH = 44;
        const rowHgt = 36;
        for (let i = 0; i < SETTINGS_OPTIONS.length; i += 1) {
          const y = startY + i * rowH;
          if (inRect(boxX, y, boxW, rowHgt)) {
            if (this.settingsIndex !== i) {
              this.settingsIndex = i;
              this.selectedIndex = i;
              this._announceCurrentFocus();
            }
            const option = SETTINGS_OPTIONS[i];
            if (isClick) {
              if (option.type === "slider") {
                const barX = boxX + 330;
                const barW = 172;
                if (px >= barX - 8 && px <= barX + barW + 8) {
                  const ratio = Math.max(0, Math.min(1, (px - barX) / barW));
                  const snapped = Math.round(ratio * 20) / 20;
                  this._persistSettings({ [option.key]: snapped });
                  this._announceCurrentFocus();
                } else {
                  const step = px >= boxX + boxW * 0.5 ? 0.1 : -0.1;
                  this._persistSettings({ [option.key]: this.settings[option.key] + step });
                  this._announceCurrentFocus();
                }
              } else {
                this._handleSettingsInput({
                  isUp: false,
                  isDown: false,
                  isLeft: false,
                  isRight: false,
                  isConfirm: true,
                  isBack: false
                });
              }
            }
            return { handled: true, cursor: "pointer" };
          }
        }
        return { handled: false, cursor: "default" };
      }
      if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
        if (this.onEnterChamber) {
          if (inRect(cx - 135 - 120, 422, 240, 40)) {
            if (this.previewIndex !== 0) {
              this.previewIndex = 0;
              this.selectedIndex = 0;
              this._announceCurrentFocus();
            }
            if (isClick) {
              this.onEnterChamber(this.previewLevelId, this.previewResumeRun);
            }
            return { handled: true, cursor: "pointer" };
          }
          if (inRect(cx + 135 - 120, 422, 240, 40)) {
            if (this.previewIndex !== 1) {
              this.previewIndex = 1;
              this.selectedIndex = 1;
              this._announceCurrentFocus();
            }
            if (isClick) {
              const returnTarget = this.previousScreen === MENU_SCREENS.LEVEL_SELECT ? MENU_SCREENS.LEVEL_SELECT : MENU_SCREENS.TITLE;
              this.previewResumeRun = null;
              this._navigateTo(returnTarget);
            }
            return { handled: true, cursor: "pointer" };
          }
        } else if (inRect(cx - 125, 422, 250, 40)) {
          if (isClick) {
            const returnTarget = this.previousScreen === MENU_SCREENS.LEVEL_SELECT ? MENU_SCREENS.LEVEL_SELECT : MENU_SCREENS.TITLE;
            this.previewResumeRun = null;
            this._navigateTo(returnTarget);
          }
          return { handled: true, cursor: "pointer" };
        }
        return { handled: false, cursor: "default" };
      }
      return { handled: false, cursor: "default" };
    }
    /**
     * Handles a KeyboardEvent from window/canvas listeners, preventing browser scroll and Tab focus loss.
     */
    handleKeyDown(event) {
      if (event.code === "Tab") {
        if (typeof event.preventDefault === "function") {
          event.preventDefault();
        }
        return false;
      }
      const handled = this.handleKeyCode(event.code);
      if (handled && typeof event.preventDefault === "function") {
        event.preventDefault();
      }
      return handled;
    }
    /**
     * Pure keyboard-code router so menu navigation can be tested without DOM events.
     */
    handleKeyCode(code) {
      const isUp = code === "ArrowUp" || code === "KeyW";
      const isDown = code === "ArrowDown" || code === "KeyS";
      const isLeft = code === "ArrowLeft" || code === "KeyA";
      const isRight = code === "ArrowRight" || code === "KeyD";
      const isConfirm = code === "Enter" || code === "Space";
      const isBack = code === "Escape" || code === "Backspace" || code === "KeyP";
      if (!isUp && !isDown && !isLeft && !isRight && !isConfirm && !isBack) {
        return false;
      }
      if (this.currentScreen === MENU_SCREENS.TITLE) {
        return this._handleTitleInput({ isUp, isDown, isConfirm });
      }
      if (this.currentScreen === MENU_SCREENS.LEVEL_SELECT) {
        return this._handleLevelSelectInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack });
      }
      if (this.currentScreen === MENU_SCREENS.HOW_TO_PLAY) {
        if (isConfirm || isBack) {
          this._navigateTo(MENU_SCREENS.TITLE);
        }
        return true;
      }
      if (this.currentScreen === MENU_SCREENS.SETTINGS) {
        return this._handleSettingsInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack });
      }
      if (this.currentScreen === MENU_SCREENS.CHAMBER_PREVIEW) {
        if (isBack) {
          const returnTarget = this.previousScreen === MENU_SCREENS.LEVEL_SELECT ? MENU_SCREENS.LEVEL_SELECT : MENU_SCREENS.TITLE;
          this.previewResumeRun = null;
          this._navigateTo(returnTarget);
          return true;
        }
        if (this.onEnterChamber && (isUp || isDown || isLeft || isRight)) {
          this.previewIndex = this.previewIndex === 0 ? 1 : 0;
          this.selectedIndex = this.previewIndex;
          const label = this.previewIndex === 0 ? this.previewResumeRun ? "Continue Saved Run" : "Enter Chamber" : "Return to Menu";
          this._announce(`Chamber briefing. ${label}.`);
          return true;
        }
        if (isConfirm) {
          if (this.onEnterChamber && this.previewIndex === 0) {
            this.onEnterChamber(this.previewLevelId, this.previewResumeRun);
            return true;
          }
          const returnTarget = this.previousScreen === MENU_SCREENS.LEVEL_SELECT ? MENU_SCREENS.LEVEL_SELECT : MENU_SCREENS.TITLE;
          this.previewResumeRun = null;
          this._navigateTo(returnTarget);
        }
        return true;
      }
      return false;
    }
    _handleTitleInput({ isUp, isDown, isConfirm }) {
      const options = this._getTitleOptions();
      const count = options.length;
      if (isUp) {
        this.titleIndex = (this.titleIndex - 1 + count) % count;
        this.selectedIndex = this.titleIndex;
        this._announceCurrentFocus();
        return true;
      }
      if (isDown) {
        this.titleIndex = (this.titleIndex + 1) % count;
        this.selectedIndex = this.titleIndex;
        this._announceCurrentFocus();
        return true;
      }
      if (isConfirm) {
        const choice = options[this.titleIndex].id;
        if (choice === "continue") {
          this.previewResumeRun = this.resumeRun;
          this.previewLevelId = this.resumeRun.levelId;
          this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
        } else if (choice === "start") {
          this.previewResumeRun = null;
          this.previewLevelId = 1;
          this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
        } else if (choice === "levelSelect") {
          this._navigateTo(MENU_SCREENS.LEVEL_SELECT);
        } else if (choice === "howToPlay") {
          this._navigateTo(MENU_SCREENS.HOW_TO_PLAY);
        } else if (choice === "settings") {
          this._navigateTo(MENU_SCREENS.SETTINGS);
        }
        return true;
      }
      return false;
    }
    _handleLevelSelectInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack }) {
      const backIdx = LEVELS.length;
      if (isBack) {
        this._navigateTo(MENU_SCREENS.TITLE);
        return true;
      }
      if (isLeft || isRight) {
        if (this.levelIndex < backIdx) {
          this.levelIndex = this.levelIndex % 2 === 0 ? this.levelIndex + 1 : this.levelIndex - 1;
          this.selectedIndex = this.levelIndex;
          this._announceCurrentFocus();
        }
        return true;
      }
      if (isUp) {
        if (this.levelIndex === backIdx) {
          this.levelIndex = 4;
        } else if (this.levelIndex <= 1) {
          this.levelIndex = backIdx;
        } else {
          this.levelIndex -= 2;
        }
        this.selectedIndex = this.levelIndex;
        this._announceCurrentFocus();
        return true;
      }
      if (isDown) {
        if (this.levelIndex === backIdx) {
          this.levelIndex = 0;
        } else if (this.levelIndex >= 4) {
          this.levelIndex = backIdx;
        } else {
          this.levelIndex += 2;
        }
        this.selectedIndex = this.levelIndex;
        this._announceCurrentFocus();
        return true;
      }
      if (isConfirm) {
        if (this.levelIndex === backIdx) {
          this._navigateTo(MENU_SCREENS.TITLE);
          return true;
        }
        const lvl = LEVELS[this.levelIndex];
        if (this.isLevelUnlocked(lvl.id)) {
          this.previewResumeRun = null;
          this.previewLevelId = lvl.id;
          this._navigateTo(MENU_SCREENS.CHAMBER_PREVIEW);
        } else {
          this._setStatus(`Chamber 0${lvl.id} (${lvl.name}) is locked — complete prior chambers to unlock.`);
        }
        return true;
      }
      return false;
    }
    _handleSettingsInput({ isUp, isDown, isLeft, isRight, isConfirm, isBack }) {
      const count = SETTINGS_OPTIONS.length;
      if (isBack) {
        this._navigateTo(MENU_SCREENS.TITLE);
        return true;
      }
      if (isUp) {
        this.settingsIndex = (this.settingsIndex - 1 + count) % count;
        this.selectedIndex = this.settingsIndex;
        this._announceCurrentFocus();
        return true;
      }
      if (isDown) {
        this.settingsIndex = (this.settingsIndex + 1) % count;
        this.selectedIndex = this.settingsIndex;
        this._announceCurrentFocus();
        return true;
      }
      const option = SETTINGS_OPTIONS[this.settingsIndex];
      if (option.type === "slider" && (isLeft || isRight)) {
        const delta = isRight ? 0.1 : -0.1;
        this._persistSettings({ [option.key]: this.settings[option.key] + delta });
        this._announceCurrentFocus();
        return true;
      }
      if (option.type === "toggle" && (isLeft || isRight || isConfirm)) {
        this.toggleSetting(option.key);
        this._announceCurrentFocus();
        return true;
      }
      if (option.key === "reset" && isConfirm) {
        this._persistSettings(createDefaultSettings());
        this._setStatus("Settings restored to defaults.");
        return true;
      }
      if (option.key === "back" && isConfirm) {
        this._navigateTo(MENU_SCREENS.TITLE);
        return true;
      }
      return true;
    }
    update(dt) {
      const safeDt = Math.min(Math.max(dt, 0), 0.1);
      const reducedMotion = this.accessibility.reducedMotion;
      if (!reducedMotion) {
        this.time += safeDt;
      }
      this.atmosphere.update(safeDt, reducedMotion);
      if (reducedMotion) {
        this.transitionProgress = 1;
        this.previousScreen = null;
      } else if (this.transitionProgress < 1) {
        this.transitionProgress = Math.min(1, this.transitionProgress + safeDt / TRANSITION_DURATION);
      }
      if (this.statusTimer > 0) {
        this.statusTimer = Math.max(0, this.statusTimer - safeDt);
        if (this.statusTimer === 0) {
          this.statusMessage = "";
        }
      }
    }
    render(ctx) {
      this.atmosphere.render(ctx);
      const eased = easeOutCubic(this.transitionProgress);
      if (this.previousScreen && eased < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - eased;
        ctx.translate(0, -10 * eased);
        this._renderScreen(ctx, this.previousScreen);
        ctx.restore();
      }
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.translate(0, Math.round(12 * (1 - eased)));
      this._renderScreen(ctx, this.currentScreen);
      ctx.restore();
    }
    _renderScreen(ctx, screen) {
      if (screen === MENU_SCREENS.TITLE) {
        this._renderTitleScreen(ctx);
      } else if (screen === MENU_SCREENS.LEVEL_SELECT) {
        this._renderLevelSelectScreen(ctx);
      } else if (screen === MENU_SCREENS.HOW_TO_PLAY) {
        this._renderHowToPlayScreen(ctx);
      } else if (screen === MENU_SCREENS.SETTINGS) {
        this._renderSettingsScreen(ctx);
      } else if (screen === MENU_SCREENS.CHAMBER_PREVIEW) {
        this._renderChamberPreviewScreen(ctx);
      }
    }
    _renderTitleScreen(ctx) {
      const cx = CANVAS_WIDTH / 2;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.4);
      const options = this._getTitleOptions();
      ctx.save();
      ctx.translate(cx, 122);
      ctx.strokeStyle = "#3be8d0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(59, 232, 208, ${(0.18 + pulse * 0.14).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f5b642";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(-16, 0);
      ctx.moveTo(16, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(0, -30);
      ctx.lineTo(0, -16);
      ctx.moveTo(0, 16);
      ctx.lineTo(0, 30);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.textAlign = "center";
      ctx.fillStyle = "#eefcf9";
      ctx.font = '700 44px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("MYCELIUM PERISCOPE", cx, 202);
      ctx.restore();
      ctx.textAlign = "center";
      ctx.fillStyle = "#a8c2d4";
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("SUBTERRANEAN STEALTH & OPTICAL PUZZLE ADVENTURE", cx, 230);
      const compact = options.length > TITLE_OPTIONS.length;
      const startY = compact ? 254 : 278;
      const rowH = compact ? 45 : 52;
      const boxW = 340;
      const boxH = compact ? 38 : 42;
      options.forEach((opt, idx) => {
        const y = startY + idx * rowH;
        const isSelected = idx === this.titleIndex;
        const x = cx - boxW / 2;
        ctx.save();
        drawRoundedRect(ctx, x, y, boxW, boxH, 7);
        if (isSelected) {
          ctx.fillStyle = `rgba(20, 48, 58, ${(0.82 + pulse * 0.12).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = "#3be8d0";
          ctx.lineWidth = 1.8;
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(11, 18, 28, 0.72)";
          ctx.fill();
          ctx.strokeStyle = "rgba(42, 66, 86, 0.65)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.textAlign = "center";
        ctx.font = isSelected ? '600 18px "Segoe UI", system-ui, sans-serif' : '500 17px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSelected ? "#e8fffb" : "#9fb4c7";
        const labelText = isSelected ? `›  ${opt.label}  ‹` : opt.label;
        ctx.fillText(labelText, cx, y + 27);
        ctx.restore();
      });
      const activeOpt = options[this.titleIndex];
      ctx.textAlign = "center";
      ctx.fillStyle = "#3be8d0";
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(activeOpt.hint, cx, compact ? 490 : 506);
      this._renderFooterHint(ctx, "[W/S or ↑/↓] Navigate   •   [Enter / Space / Click] Select   •   Keyboard & Mouse");
    }
    _renderLevelSelectScreen(ctx) {
      const cx = CANVAS_WIDTH / 2;
      this._renderHeader(ctx, "SELECT CHAMBER", "All Six Subterranean Chambers Unlocked");
      const cols = 2;
      const cardW = 396;
      const cardH = 92;
      const gapX = 24;
      const gapY = 16;
      const startX = cx - (cols * cardW + gapX) / 2;
      const startY = 112;
      LEVELS.forEach((lvl, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        const isSelected = this.levelIndex === idx;
        const unlocked = this.isLevelUnlocked(lvl.id);
        const accent = lvl.palette?.accentGlow ?? "#3be8d0";
        ctx.save();
        drawRoundedRect(ctx, x, y, cardW, cardH, 8);
        ctx.fillStyle = isSelected ? "rgba(18, 36, 48, 0.92)" : unlocked ? "rgba(11, 19, 30, 0.82)" : "rgba(9, 13, 21, 0.72)";
        ctx.fill();
        ctx.strokeStyle = isSelected ? "#3be8d0" : unlocked ? "rgba(62, 128, 136, 0.7)" : "rgba(42, 54, 72, 0.75)";
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.stroke();
        ctx.fillStyle = unlocked ? accent : "#3a4759";
        ctx.fillRect(x + 1, y + 10, 4, cardH - 20);
        ctx.textAlign = "left";
        ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSelected ? "#eefbf8" : unlocked ? "#d6e6f2" : "#7a8a9e";
        ctx.fillText(`0${lvl.id} · ${lvl.name}`, x + 18, y + 34);
        ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#b4c9d8";
        ctx.fillText(LEVEL_SUBTITLES[lvl.id] ?? "", x + 18, y + 58);
        const timeSec = Math.max(60, Math.round(lvl.timeLimitSec ?? 180));
        const mins = Math.floor(timeSec / 60);
        const secs = String(timeSec % 60).padStart(2, "0");
        const badgeText = `TIME ${mins}:${secs}`;
        const badgeW = 90;
        const badgeX = x + cardW - badgeW - 14;
        const badgeY = y + 16;
        drawRoundedRect(ctx, badgeX, badgeY, badgeW, 22, 4);
        ctx.fillStyle = "rgba(59, 232, 208, 0.16)";
        ctx.fill();
        ctx.strokeStyle = "rgba(59, 232, 208, 0.65)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = "#8efbf0";
        ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + 15);
        ctx.restore();
      });
      const backY = 442;
      this._renderButton(ctx, cx, backY, 240, 38, "Back to Title", this.levelIndex === LEVELS.length);
      if (this.statusMessage) {
        ctx.textAlign = "center";
        ctx.fillStyle = "#f5b642";
        ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(this.statusMessage, cx, 506);
      }
      this._renderFooterHint(ctx, "[WASD / Arrows / Mouse] Select Chamber   •   [Enter / Space / Click] Confirm   •   [Esc] Back");
    }
    _renderHowToPlayScreen(ctx) {
      const cx = CANVAS_WIDTH / 2;
      this._renderHeader(ctx, "HOW TO PLAY", "Field Manual, Keyboard & Mouse Controls");
      const leftX = 56;
      const panelY = 112;
      const leftW = 390;
      const panelH = 314;
      ctx.save();
      drawRoundedRect(ctx, leftX, panelY, leftW, panelH, 8);
      ctx.fillStyle = "rgba(10, 17, 27, 0.85)";
      ctx.fill();
      ctx.strokeStyle = "rgba(59, 232, 208, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#3be8d0";
      ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("CORE MISSION & HAZARDS", leftX + 20, panelY + 32);
      const bullets = [
        ["1. Scout Ahead", "Hold Tab/C or Right-Click to peek ahead cleanly."],
        ["2. Manage Light", "Toggle F or HUD Lantern pill: Dim hides, Bright reveals."],
        ["3. Align Prisms", "Press Q/E or Left/Right-Click reachable prisms (90°)."],
        ["4. Awaken Bridges", "Energized Receptors grow Hidden Hyphae Bridges."],
        ["5. Evade Sentries", "Stay out of vision cones; pillars block line of sight."],
        ["6. Survive & Beat Timer", "Time EMP locks, sneak past spores, beat the chamber clock."]
      ];
      let by = panelY + 64;
      for (const [head, body] of bullets) {
        ctx.fillStyle = "#eafaf7";
        ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(head, leftX + 20, by);
        ctx.fillStyle = "#b4c9d8";
        ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(body, leftX + 20, by + 17);
        by += 42;
      }
      ctx.restore();
      const rightX = 468;
      const rightW = 436;
      ctx.save();
      drawRoundedRect(ctx, rightX, panelY, rightW, panelH, 8);
      ctx.fillStyle = "rgba(10, 17, 27, 0.88)";
      ctx.fill();
      ctx.strokeStyle = "rgba(59, 232, 208, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = "#3be8d0";
      ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("KEYBOARD & MOUSE CONTROLS", rightX + 20, panelY + 32);
      let ry = panelY + 62;
      for (const [keys, desc] of CONTROL_ROWS) {
        ctx.fillStyle = "#ffc759";
        ctx.font = '600 12px "Consolas", "Courier New", monospace';
        ctx.fillText(keys, rightX + 20, ry);
        ctx.fillStyle = "#dbe8f2";
        ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(desc, rightX + 188, ry);
        ry += 28;
      }
      ctx.restore();
      this._renderButton(ctx, cx, 448, 240, 38, "Back to Title", true);
      this._renderFooterHint(ctx, "[Enter / Space / Esc / Click Back] Return to Title");
    }
    _renderSettingsScreen(ctx) {
      const cx = CANVAS_WIDTH / 2;
      this._renderHeader(ctx, "SETTINGS", "Audio, Gameplay & Accessibility Preferences");
      const boxW = 600;
      const boxX = cx - boxW / 2;
      const startY = 108;
      const rowH = 44;
      const rowHgt = 36;
      SETTINGS_OPTIONS.forEach((option, idx) => {
        const y = startY + idx * rowH;
        const isSelected = idx === this.settingsIndex;
        const value = option.type === "slider" || option.type === "toggle" ? this.settings[option.key] : void 0;
        ctx.save();
        drawRoundedRect(ctx, boxX, y, boxW, rowHgt, 7);
        ctx.fillStyle = isSelected ? "rgba(20, 46, 56, 0.88)" : "rgba(11, 18, 28, 0.78)";
        ctx.fill();
        ctx.strokeStyle = isSelected ? this.settings.highContrast ? "#ffffff" : "#3be8d0" : "rgba(62, 88, 108, 0.8)";
        ctx.lineWidth = isSelected ? 1.8 : 1;
        ctx.stroke();
        ctx.textAlign = "left";
        ctx.font = isSelected ? '600 15px "Segoe UI", system-ui, sans-serif' : '500 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isSelected ? "#eefcf9" : "#c1d0dd";
        ctx.fillText(isSelected ? `› ${option.label}` : option.label, boxX + 20, y + 23);
        if (option.type === "slider") {
          const barX = boxX + 330;
          const barY = y + 13;
          const barW = 172;
          const barH = 10;
          drawRoundedRect(ctx, barX, barY, barW, barH, 4);
          ctx.fillStyle = "#09111b";
          ctx.fill();
          ctx.strokeStyle = "rgba(72, 108, 132, 0.7)";
          ctx.lineWidth = 1;
          ctx.stroke();
          const fillW = Math.round(barW * value);
          if (fillW > 0) {
            drawRoundedRect(ctx, barX, barY, fillW, barH, 4);
            ctx.fillStyle = isSelected ? "#3be8d0" : "#37b7a8";
            ctx.fill();
          }
          ctx.textAlign = "right";
          ctx.fillStyle = isSelected ? "#3be8d0" : "#b8cbd9";
          ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
          ctx.fillText(`${Math.round(value * 100)}%`, boxX + boxW - 20, y + 23);
        } else if (option.type === "toggle") {
          const stateText = value ? "ON" : "OFF";
          const suppressed = option.key === "screenShake" && this.settings.reducedMotion;
          ctx.textAlign = "right";
          ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = value ? "#69f0dc" : "#ffd178";
          ctx.fillText(
            suppressed ? `${stateText} · REDUCED MOTION OVERRIDE` : `[ ${stateText} ]`,
            boxX + boxW - 20,
            y + 23
          );
        }
        ctx.restore();
      });
      const storageNote = this.statusMessage ? this.statusMessage : this.storagePersisted ? "Preferences saved automatically to local browser storage." : "Storage restricted — preferences active for this session.";
      ctx.textAlign = "center";
      ctx.fillStyle = this.statusMessage ? "#8efbf0" : "#b8cedd";
      ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(storageNote, cx, 480, 900);
      this._renderFooterHint(
        ctx,
        "[↑/↓ or Hover] Select   •   [←/→ or Click Bar] Adjust   •   [Enter / Click] Toggle   •   [Esc] Back"
      );
    }
    _renderChamberPreviewScreen(ctx) {
      const cx = CANVAS_WIDTH / 2;
      const lvl = getLevelById(this.previewLevelId) ?? LEVELS[0];
      this._renderHeader(
        ctx,
        `CHAMBER 0${lvl.id}: ${lvl.name.toUpperCase()}`,
        this.previewResumeRun ? "Saved Run Ready" : "Chamber Briefing Ready"
      );
      const cardW = 620;
      const cardH = 230;
      const x = cx - cardW / 2;
      const y = 148;
      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, cardH, 10);
      ctx.fillStyle = "rgba(11, 19, 30, 0.88)";
      ctx.fill();
      ctx.strokeStyle = lvl.palette?.accentGlow ?? "#3be8d0";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = "#e5f7f3";
      ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(lvl.name, cx, y + 48);
      ctx.fillStyle = "#9bb6c9";
      ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(LEVEL_SUBTITLES[lvl.id] ?? "", cx, y + 82);
      ctx.fillStyle = "#3be8d0";
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        lvl.status === "playable" ? "Chamber Ready — Redirect optical beams, awaken hyphae bridges, and unseal the Exit Portal." : "Chamber layout unlocks in a later development phase.",
        cx,
        y + 134
      );
      ctx.fillStyle = "#b9cfe0";
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText("Move with WASD/Arrows or Click Ground · Rotate prisms (Q/E or Click) · Beat timer.", cx, y + 164);
      const timeSec = Math.max(60, Math.round(lvl.timeLimitSec ?? 180));
      const mins = Math.floor(timeSec / 60);
      const secs = String(timeSec % 60).padStart(2, "0");
      ctx.fillStyle = "#ffd178";
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`Chamber Time Limit: ${mins}:${secs}`, cx, y + 194);
      ctx.restore();
      if (this.onEnterChamber) {
        this._renderButton(
          ctx,
          cx - 135,
          422,
          240,
          40,
          this.previewResumeRun ? "Continue Run" : "Enter Chamber",
          this.previewIndex === 0
        );
        this._renderButton(ctx, cx + 135, 422, 240, 40, "Return to Menu", this.previewIndex === 1);
        this._renderFooterHint(ctx, "[←/→ or Hover] Choose   •   [Enter / Space / Click] Confirm   •   [Esc] Back");
      } else {
        this._renderButton(ctx, cx, 422, 250, 40, "Return to Menu", true);
        this._renderFooterHint(ctx, "[Enter / Space / Esc] Return");
      }
    }
    _renderHeader(ctx, title, subtitle) {
      const cx = CANVAS_WIDTH / 2;
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.textAlign = "center";
      ctx.fillStyle = "#eefcf9";
      ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(title, cx, 58);
      ctx.fillStyle = "#b9cfe0";
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(subtitle, cx, 82);
      ctx.strokeStyle = "rgba(59, 232, 208, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 210, 94);
      ctx.lineTo(cx + 210, 94);
      ctx.stroke();
      ctx.restore();
    }
    _renderButton(ctx, cx, y, w, h, label, isSelected) {
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      drawRoundedRect(ctx, cx - w / 2, y, w, h, 7);
      ctx.fillStyle = isSelected ? "rgba(20, 48, 58, 0.94)" : "rgba(11, 18, 28, 0.84)";
      ctx.fill();
      ctx.strokeStyle = isSelected ? "#3be8d0" : "rgba(62, 92, 114, 0.8)";
      ctx.lineWidth = isSelected ? 1.8 : 1;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isSelected ? "#eefcf9" : "#c2d5e4";
      ctx.fillText(isSelected ? `›  ${label}  ‹` : label, cx, Math.round(y + h / 2 + 5));
      ctx.restore();
    }
    _renderFooterHint(ctx, text) {
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(7, 11, 18, 0.92)";
      ctx.fillRect(0, CANVAS_HEIGHT - 34, CANVAS_WIDTH, 34);
      ctx.strokeStyle = "rgba(52, 86, 108, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_HEIGHT - 34);
      ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT - 34);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = this.settings.highContrast ? "#ffffff" : "#d2e2ee";
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(text, CANVAS_WIDTH / 2, CANVAS_HEIGHT - 12);
      ctx.restore();
    }
  };

  // src/world/camera.js
  var DEFAULT_FOLLOW_SMOOTH = 10;
  var DEFAULT_PEEK_SMOOTH = 11;
  var DEFAULT_PEEK_DISTANCE = TILE_SIZE * 4;
  var DEFAULT_PEEK_OVERSCAN = TILE_SIZE * 3;
  var DEFAULT_SHAKE_DECAY = 2.4;
  var DEFAULT_MAX_SHAKE_PX = 8;
  var Camera = class {
    constructor({
      width = CANVAS_WIDTH,
      height = CANVAS_HEIGHT,
      followSmooth = DEFAULT_FOLLOW_SMOOTH,
      peekSmooth = DEFAULT_PEEK_SMOOTH,
      peekDistance = DEFAULT_PEEK_DISTANCE,
      peekOverscan = DEFAULT_PEEK_OVERSCAN
    } = {}) {
      this.width = width;
      this.height = height;
      this.followSmooth = followSmooth;
      this.peekSmooth = peekSmooth;
      this.peekDistance = peekDistance;
      this.peekOverscan = peekOverscan;
      this.x = 0;
      this.y = 0;
      this.peekX = 0;
      this.peekY = 0;
      this.isPeeking = false;
      this.shakeTrauma = 0;
      this.shakeTime = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this._viewOffset = { x: 0, y: 0 };
    }
    reset() {
      this.x = 0;
      this.y = 0;
      this.peekX = 0;
      this.peekY = 0;
      this.isPeeking = false;
      this.shakeTrauma = 0;
      this.shakeTime = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
    addShake(amount) {
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
        return;
      }
      this.shakeTrauma = clamp3(this.shakeTrauma + amount, 0, 1);
    }
    _computeClampedBase(targetX, targetY, worldWidth, worldHeight) {
      const safeW = Number.isFinite(worldWidth) && worldWidth > 0 ? worldWidth : this.width;
      const safeH = Number.isFinite(worldHeight) && worldHeight > 0 ? worldHeight : this.height;
      let bx = 0;
      if (safeW <= this.width) {
        bx = -(this.width - safeW) * 0.5;
      } else {
        bx = clamp3(targetX - this.width * 0.5, 0, safeW - this.width);
      }
      let by = 0;
      if (safeH <= this.height) {
        by = -(this.height - safeH) * 0.5;
      } else {
        by = clamp3(targetY - this.height * 0.5, 0, safeH - this.height);
      }
      return { x: bx, y: by };
    }
    snapTo(target, worldWidth = CANVAS_WIDTH, worldHeight = CANVAS_HEIGHT) {
      const tx = target?.x ?? worldWidth * 0.5;
      const ty = target?.y ?? worldHeight * 0.5;
      const base = this._computeClampedBase(tx, ty, worldWidth, worldHeight);
      this.x = base.x;
      this.y = base.y;
      this.peekX = 0;
      this.peekY = 0;
      this.isPeeking = false;
    }
    update(dt, {
      target = null,
      worldWidth = CANVAS_WIDTH,
      worldHeight = CANVAS_HEIGHT,
      input = null,
      screenShakeEnabled = true
    } = {}) {
      if (typeof dt !== "number" || !Number.isFinite(dt) || dt <= 0) {
        return;
      }
      if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) {
        const desired = this._computeClampedBase(target.x, target.y, worldWidth, worldHeight);
        const followAlpha = 1 - Math.exp(-this.followSmooth * dt);
        this.x += (desired.x - this.x) * followAlpha;
        this.y += (desired.y - this.y) * followAlpha;
      }
      let targetPeekX = 0;
      let targetPeekY = 0;
      const peeking = Boolean(input && typeof input.isDown === "function" && input.isDown("PEEK"));
      this.isPeeking = peeking;
      if (peeking && typeof input.getMoveVector === "function") {
        const vec = input.getMoveVector();
        targetPeekX = (vec?.x ?? 0) * this.peekDistance;
        targetPeekY = (vec?.y ?? 0) * this.peekDistance;
      }
      const safeW = Number.isFinite(worldWidth) && worldWidth > 0 ? worldWidth : this.width;
      const safeH = Number.isFinite(worldHeight) && worldHeight > 0 ? worldHeight : this.height;
      const minTotalX = safeW <= this.width ? -(this.width - safeW) * 0.5 - this.peekOverscan : -this.peekOverscan;
      const maxTotalX = safeW <= this.width ? -(this.width - safeW) * 0.5 + this.peekOverscan : safeW - this.width + this.peekOverscan;
      const minTotalY = safeH <= this.height ? -(this.height - safeH) * 0.5 - this.peekOverscan : -this.peekOverscan;
      const maxTotalY = safeH <= this.height ? -(this.height - safeH) * 0.5 + this.peekOverscan : safeH - this.height + this.peekOverscan;
      const clampedTargetPeekX = clamp3(this.x + targetPeekX, minTotalX, maxTotalX) - this.x;
      const clampedTargetPeekY = clamp3(this.y + targetPeekY, minTotalY, maxTotalY) - this.y;
      const peekAlpha = 1 - Math.exp(-this.peekSmooth * dt);
      this.peekX += (clampedTargetPeekX - this.peekX) * peekAlpha;
      this.peekY += (clampedTargetPeekY - this.peekY) * peekAlpha;
      if (!peeking && Math.hypot(this.peekX, this.peekY) < 0.25) {
        this.peekX = 0;
        this.peekY = 0;
      }
      if (!screenShakeEnabled) {
        this.shakeTrauma = 0;
        this.shakeX = 0;
        this.shakeY = 0;
        return;
      }
      if (this.shakeTrauma > 0) {
        this.shakeTime += dt;
        const intensity = this.shakeTrauma * this.shakeTrauma * DEFAULT_MAX_SHAKE_PX;
        this.shakeX = Math.sin(this.shakeTime * 53) * intensity;
        this.shakeY = Math.cos(this.shakeTime * 41) * intensity;
        this.shakeTrauma = Math.max(0, this.shakeTrauma - DEFAULT_SHAKE_DECAY * dt);
        if (this.shakeTrauma === 0) {
          this.shakeX = 0;
          this.shakeY = 0;
        }
      } else {
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }
    getViewOffset() {
      this._viewOffset.x = Math.round(-(this.x + this.peekX) + this.shakeX);
      this._viewOffset.y = Math.round(-(this.y + this.peekY) + this.shakeY);
      return this._viewOffset;
    }
    applyTransform(ctx) {
      if (!ctx) {
        return;
      }
      const offset = this.getViewOffset();
      ctx.translate(offset.x, offset.y);
    }
    worldToScreen(wx, wy) {
      const offset = this.getViewOffset();
      return {
        x: wx + offset.x,
        y: wy + offset.y
      };
    }
    screenToWorld(sx, sy) {
      const offset = this.getViewOffset();
      return {
        x: sx - offset.x,
        y: sy - offset.y
      };
    }
  };

  // src/world/tilemap.js
  var KNOWN_TILES = new Set(Object.values(TILE_TYPES));
  var Tilemap = class {
    constructor(layout = []) {
      this.cols = GRID_COLS;
      this.rows = GRID_ROWS;
      this.tileSize = TILE_SIZE;
      this.width = this.cols * this.tileSize;
      this.height = this.rows * this.tileSize;
      this.layout = Array.isArray(layout) ? layout : [];
      this._aabbOut = { x: 0, y: 0, collided: false };
      this._moveOut = { x: 0, y: 0, hitX: false, hitY: false };
    }
    isInBounds(col, row) {
      return Number.isInteger(col) && Number.isInteger(row) && col >= 0 && col < this.cols && row >= 0 && row < this.rows;
    }
    getTile(col, row) {
      if (!this.isInBounds(col, row)) {
        return TILE_TYPES.WALL;
      }
      const rowData = this.layout[row];
      if (typeof rowData !== "string" && !Array.isArray(rowData)) {
        return TILE_TYPES.FLOOR;
      }
      const raw = rowData[col];
      if (raw === void 0 || raw === null) {
        return TILE_TYPES.FLOOR;
      }
      return KNOWN_TILES.has(raw) ? raw : TILE_TYPES.WALL;
    }
    worldToTile(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return { col: -1, row: -1 };
      }
      return {
        col: Math.floor(x / this.tileSize),
        row: Math.floor(y / this.tileSize)
      };
    }
    tileToWorldCenter(col, row) {
      return {
        x: (col + 0.5) * this.tileSize,
        y: (row + 0.5) * this.tileSize
      };
    }
    isTileSolid(col, row) {
      const tile = this.getTile(col, row);
      return tile === TILE_TYPES.WALL || tile === TILE_TYPES.PILLAR;
    }
    isTileChasm(col, row) {
      return this.getTile(col, row) === TILE_TYPES.CHASM;
    }
    isChasmBridged(col, row, activeBridges = null) {
      if (!activeBridges) {
        return false;
      }
      if (activeBridges instanceof Set) {
        return activeBridges.has(`${col},${row}`);
      }
      if (Array.isArray(activeBridges)) {
        for (let i = 0; i < activeBridges.length; i += 1) {
          const bridge = activeBridges[i];
          if (!bridge?.active || !Array.isArray(bridge.tiles)) {
            continue;
          }
          for (let j = 0; j < bridge.tiles.length; j += 1) {
            const t = bridge.tiles[j];
            if (t.col === col && t.row === row) {
              return true;
            }
          }
        }
      }
      return false;
    }
    isTileWalkable(col, row, activeBridges = null) {
      if (!this.isInBounds(col, row)) {
        return false;
      }
      if (this.isTileSolid(col, row)) {
        return false;
      }
      if (this.isTileChasm(col, row) && !this.isChasmBridged(col, row, activeBridges)) {
        return false;
      }
      return true;
    }
    isTileBlocked(col, row, activeBridges = null) {
      return !this.isTileWalkable(col, row, activeBridges);
    }
    /**
     * Pushes a circle out of any nearby blocked tiles within its bounding box.
     * Two relaxation passes prevent squeezing through diagonal tile corners.
     */
    resolveCircleCollisions(x, y, radius, activeBridges = null, out = this._aabbOut) {
      let rx = Number.isFinite(x) ? x : radius;
      let ry = Number.isFinite(y) ? y : radius;
      const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
      let collided = false;
      for (let pass = 0; pass < 2; pass += 1) {
        const minCol = Math.floor((rx - safeRadius) / this.tileSize);
        const maxCol = Math.floor((rx + safeRadius) / this.tileSize);
        const minRow = Math.floor((ry - safeRadius) / this.tileSize);
        const maxRow = Math.floor((ry + safeRadius) / this.tileSize);
        for (let row = minRow; row <= maxRow; row += 1) {
          for (let col = minCol; col <= maxCol; col += 1) {
            if (!this.isTileBlocked(col, row, activeBridges)) {
              continue;
            }
            const minX = col * this.tileSize;
            const minY = row * this.tileSize;
            const maxX = minX + this.tileSize;
            const maxY = minY + this.tileSize;
            resolveCircleAABB(rx, ry, safeRadius, minX, minY, maxX, maxY, this._aabbOut);
            if (this._aabbOut.collided) {
              rx = this._aabbOut.x;
              ry = this._aabbOut.y;
              collided = true;
            }
          }
        }
      }
      const clampedX = clamp3(rx, safeRadius, this.width - safeRadius);
      const clampedY = clamp3(ry, safeRadius, this.height - safeRadius);
      if (clampedX !== rx || clampedY !== ry) {
        collided = true;
        rx = clampedX;
        ry = clampedY;
      }
      out.x = rx;
      out.y = ry;
      out.collided = collided;
      return out;
    }
    /**
     * Moves a circle by (dx, dy) using sub-steps (< radius/2) and axis-separated passes
     * to prevent tunneling at high speeds while preserving smooth wall sliding.
     */
    resolveCircleMovement(x, y, dx, dy, radius, activeBridges = null) {
      const startX = Number.isFinite(x) ? x : radius;
      const startY = Number.isFinite(y) ? y : radius;
      const moveDx = Number.isFinite(dx) ? dx : 0;
      const moveDy = Number.isFinite(dy) ? dy : 0;
      const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
      const totalDist = Math.hypot(moveDx, moveDy);
      const maxStepDist = Math.max(1, safeRadius * 0.5);
      const substeps = Math.max(1, Math.ceil(totalDist / maxStepDist));
      const stepDx = moveDx / substeps;
      const stepDy = moveDy / substeps;
      let curX = startX;
      let curY = startY;
      let hitX = false;
      let hitY = false;
      for (let i = 0; i < substeps; i += 1) {
        if (stepDx !== 0) {
          const prevX = curX;
          const resolvedX = this.resolveCircleCollisions(
            curX + stepDx,
            curY,
            safeRadius,
            activeBridges,
            this._aabbOut
          );
          if (resolvedX.collided && Math.abs(resolvedX.x - (prevX + stepDx)) > 1e-4) {
            hitX = true;
          }
          curX = resolvedX.x;
          curY = resolvedX.y;
        }
        if (stepDy !== 0) {
          const prevY = curY;
          const resolvedY = this.resolveCircleCollisions(
            curX,
            curY + stepDy,
            safeRadius,
            activeBridges,
            this._aabbOut
          );
          if (resolvedY.collided && Math.abs(resolvedY.y - (prevY + stepDy)) > 1e-4) {
            hitY = true;
          }
          curX = resolvedY.x;
          curY = resolvedY.y;
        }
      }
      if (totalDist === 0) {
        const settled = this.resolveCircleCollisions(curX, curY, safeRadius, activeBridges, this._aabbOut);
        curX = settled.x;
        curY = settled.y;
      }
      this._moveOut.x = curX;
      this._moveOut.y = curY;
      this._moveOut.hitX = hitX;
      this._moveOut.hitY = hitY;
      return this._moveOut;
    }
  };

  // src/main.js
  var ZERO_MOVE_VECTOR = Object.freeze({ x: 0, y: 0 });
  var INTRO_BANNER_DURATION = 4.2;
  function hydrateChamberWorld(level) {
    const descriptor = loadLevelDescriptor(level?.id);
    if (!descriptor) {
      throw new Error(`Cannot hydrate unknown level ${String(level?.id)}.`);
    }
    const layout = descriptor.layout;
    const rawEmitters = Array.isArray(descriptor.emitters) ? descriptor.emitters : [];
    const rawPrisms = Array.isArray(descriptor.prisms) ? descriptor.prisms : [];
    const rawReceptors = Array.isArray(descriptor.receptors) ? descriptor.receptors : [];
    const rawBridges = Array.isArray(descriptor.bridges) ? descriptor.bridges : [];
    const rawSentries = Array.isArray(descriptor.sentries) ? descriptor.sentries : [];
    const rawEmpPylons = Array.isArray(descriptor.empPylons) ? descriptor.empPylons : [];
    const rawSporeTraps = Array.isArray(descriptor.sporeTraps) ? descriptor.sporeTraps : [];
    const rawPortal = descriptor.exitPortal ?? { col: 27, row: 9, requiredReceptors: [] };
    return {
      tilemap: new Tilemap(layout),
      emitters: rawEmitters.map((em) => createEmitter(em)),
      prisms: rawPrisms.map((p) => createPrism(p)),
      receptors: rawReceptors.map((r) => createReceptor(r)),
      bridges: rawBridges.map((b) => createHyphaeBridge(b)),
      sentries: rawSentries.map((s) => createSentry(s)),
      empPylons: rawEmpPylons.map((ep) => createEmpPylon(ep)),
      sporeTraps: rawSporeTraps.map((st) => createSporeTrap(st)),
      exitPortal: createExitPortal(rawPortal)
    };
  }
  function renderOverlayButton(ctx, cx, y, w, h, label, hovered) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = hovered ? "rgba(20, 52, 64, 0.96)" : "rgba(11, 20, 32, 0.9)";
    ctx.fillRect(cx - w / 2, y, w, h);
    ctx.strokeStyle = hovered ? "#5cf5df" : "rgba(66, 118, 138, 0.78)";
    ctx.lineWidth = hovered ? 1.8 : 1.1;
    ctx.strokeRect(cx - w / 2, y, w, h);
    ctx.textAlign = "center";
    ctx.fillStyle = hovered ? "#eefcf9" : "#d2e4f0";
    ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(hovered ? `›  ${label}  ‹` : label, cx, Math.round(y + h / 2 + 5));
    ctx.restore();
  }
  function renderPlaceholderOverlay(ctx, title, subtitle, hint, buttons = null, hoveredBtnIndex = -1) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#070a10";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.textAlign = "center";
    ctx.fillStyle = "#5cf5df";
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 54);
    ctx.fillStyle = "#dbe9f4";
    ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 18);
    if (Array.isArray(buttons)) {
      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        renderOverlayButton(ctx, btn.cx, btn.y, btn.w, btn.h, btn.label, hoveredBtnIndex === i);
      }
    }
    ctx.fillStyle = "#adc4d6";
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(hint, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 96);
    ctx.restore();
  }
  function renderFatalError(ctx, message) {
    if (!ctx) {
      return;
    }
    renderPlaceholderOverlay(
      ctx,
      "ENGINE ERROR",
      message || "An unexpected initialization or runtime error occurred.",
      "Check browser console for details."
    );
  }
  function registerApplicationStates(stateMachine, { menuManager, input, player, camera, renderer, worldState, audioEngine, sfx, saveManager, announce, canvas }) {
    const combinedMoveVector = { x: 0, y: 0 };
    const combinedInputProxy = {
      isDown: (action) => {
        if (input.isDown(action)) {
          return true;
        }
        if (action === "PEEK" && input.isRightDown() && !worldState.hoveredPrism) {
          return true;
        }
        return false;
      },
      wasPressed: (action) => input.wasPressed(action),
      getMoveVector: () => {
        const kb = input.getMoveVector();
        if (kb.x !== 0 || kb.y !== 0) {
          return kb;
        }
        if (input.isLeftDown() && worldState.pointerMoveEnabled) {
          const ptr = input.getPointer();
          const worldPt = camera.screenToWorld(ptr.x, ptr.y);
          const dx = worldPt.x - player.x;
          const dy = worldPt.y - player.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            combinedMoveVector.x = dx / dist;
            combinedMoveVector.y = dy / dist;
            return combinedMoveVector;
          }
        }
        if (input.isRightDown() && !worldState.hoveredPrism) {
          const ptr = input.getPointer();
          const worldPt = camera.screenToWorld(ptr.x, ptr.y);
          const dx = worldPt.x - player.x;
          const dy = worldPt.y - player.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6) {
            combinedMoveVector.x = dx / dist;
            combinedMoveVector.y = dy / dist;
            return combinedMoveVector;
          }
        }
        return ZERO_MOVE_VECTOR;
      }
    };
    const peekAnchorInput = {
      isDown: (action) => action === "SNEAK" && input.isDown("SNEAK"),
      wasPressed: (action) => action === "LANTERN" && input.wasPressed("LANTERN"),
      getMoveVector: () => ZERO_MOVE_VECTOR
    };
    let clearedChamberInfo = {
      levelId: 1,
      levelName: "The Fungal Entrance",
      nextLevelId: 2
    };
    let failInfo = {
      levelId: 1,
      levelName: "The Fungal Entrance",
      reason: "Spotted and intercepted by a Spore-Watcher Sentry.",
      timedOut: false
    };
    let overlayHoverIdx = -1;
    const setCursor = (cursor) => {
      if (canvas && canvas.style) {
        canvas.style.cursor = cursor;
      }
    };
    const findHoveredButton = (buttons, x, y) => {
      for (let i = 0; i < buttons.length; i += 1) {
        const b = buttons[i];
        if (x >= b.cx - b.w / 2 && x <= b.cx + b.w / 2 && y >= b.y && y <= b.y + b.h) {
          return i;
        }
      }
      return -1;
    };
    const frameEvents = [];
    const sentryUpdateContext = { tilemap: null };
    const cameraUpdateContext = {
      target: player,
      worldWidth: CANVAS_WIDTH,
      worldHeight: CANVAS_HEIGHT,
      input: combinedInputProxy,
      screenShakeEnabled: true
    };
    const renderFrameOptions = {
      ctx: null,
      accessibility: null,
      hudRenderer: renderHud
    };
    const renderGameFrame = (ctx, hudRenderer = renderHud) => {
      renderFrameOptions.ctx = ctx;
      renderFrameOptions.accessibility = menuManager.settings;
      renderFrameOptions.hudRenderer = hudRenderer;
      renderer.render(worldState, renderFrameOptions);
    };
    const menuStateHandler = {
      enter: () => {
        input.clear();
        setCursor("default");
      },
      exit: () => {
        input.clear();
      },
      handleKeyDown: (event) => menuManager.handleKeyDown(event),
      handlePointer: (event) => {
        const res = menuManager.handlePointer(event);
        setCursor(res?.cursor ?? "default");
        return Boolean(res?.handled);
      },
      update: (dt) => menuManager.update(dt),
      render: (ctx) => menuManager.render(ctx)
    };
    stateMachine.register(GAME_STATES.TITLE, menuStateHandler);
    stateMachine.register(GAME_STATES.LEVEL_SELECT, menuStateHandler);
    const initializeChamber = (level, { checkpoint = null, elapsedSec = 0, timeRemainingSec = null } = {}) => {
      const hydrated = hydrateChamberWorld(level);
      const limit = typeof level?.timeLimitSec === "number" && level.timeLimitSec > 0 ? level.timeLimitSec : 180;
      worldState.level = level;
      worldState.tilemap = hydrated.tilemap;
      worldState.emitters = hydrated.emitters;
      worldState.prisms = hydrated.prisms;
      worldState.receptors = hydrated.receptors;
      worldState.bridges = hydrated.bridges;
      worldState.sentries = hydrated.sentries;
      worldState.empPylons = hydrated.empPylons;
      worldState.sporeTraps = hydrated.sporeTraps;
      worldState.exitPortal = hydrated.exitPortal;
      worldState.stealth = createStealthState(level);
      worldState.emp = createEmpState(level);
      worldState.activeCheckpoint = checkpoint;
      worldState.runElapsedSec = elapsedSec;
      worldState.timeRemainingSec = typeof timeRemainingSec === "number" && Number.isFinite(timeRemainingSec) ? Math.max(0, timeRemainingSec) : Math.max(20, limit - elapsedSec);
      worldState.hoveredHudId = null;
      worldState.hoveredPrism = null;
      worldState.pointerMoveEnabled = false;
      worldState.runSaveTimer = 0;
      worldState.footstepTimer = 0;
      worldState.audioActiveReceptors = new Set(
        hydrated.receptors.filter((receptor) => receptor.active).map((receptor) => receptor.id)
      );
      worldState.visualPylonPulseCounts = new Map(
        hydrated.empPylons.map((pylon) => [pylon.id, pylon.pulseCount])
      );
      worldState.beamsDirty = false;
      worldState.introTimer = INTRO_BANNER_DURATION;
      if (checkpoint) {
        player.spawn({ col: checkpoint.col, row: checkpoint.row, facing: 0 });
        player.activeCheckpointId = checkpoint.id;
        for (const recId of checkpoint.latchedReceptors ?? []) {
          const receptor = hydrated.receptors.find((candidate) => candidate.id === recId);
          if (receptor?.latched) {
            receptor.latchedLocked = true;
            receptor.charge = 1;
            receptor.active = true;
          }
        }
        updateHyphaeNetwork(hydrated.bridges, hydrated.receptors, player, 1, hydrated.tilemap.tileSize);
        updateExitPortal(hydrated.exitPortal, hydrated.receptors, 1);
      } else {
        player.spawnFromLevel(level);
      }
      worldState.beams = computeOpticalBeams(worldState);
      const settled = hydrated.tilemap.resolveCircleCollisions(
        player.x,
        player.y,
        player.radius,
        hydrated.bridges
      );
      player.x = settled.x;
      player.y = settled.y;
      updateSentries(hydrated.sentries, 1e-3, {
        tilemap: hydrated.tilemap,
        target: player
      });
      camera.reset();
      camera.snapTo(player, hydrated.tilemap.width, hydrated.tilemap.height);
      renderer.onLevelLoaded(level, hydrated.tilemap);
      renderer.emitBeamImpacts(worldState.beams);
    };
    const persistCurrentRun = () => {
      if (!worldState.level) {
        return;
      }
      saveResumeProgress(
        saveManager,
        worldState.level.id,
        worldState.activeCheckpoint,
        worldState.runElapsedSec
      );
    };
    stateMachine.register(GAME_STATES.PLAYING, {
      enter: (prevState, payload) => {
        input.clear();
        player.stopMotion();
        player.isPeeking = false;
        camera.isPeeking = false;
        audioEngine.setVolumes({
          master: menuManager.settings.masterVolume,
          sfx: menuManager.settings.sfxVolume
        });
        if (prevState !== GAME_STATES.PAUSED) {
          const requestedId = payload?.levelId ?? 1;
          const level = loadLevelDescriptor(requestedId) ?? loadLevelDescriptor(1);
          const keepCheckpoint = prevState === GAME_STATES.FAIL && worldState.activeCheckpoint?.levelId === level.id;
          const resumeData = payload?.resumeRun ? sanitizeResumeRun(payload.resumeRun, saveManager.load().highestUnlockedLevel) : null;
          const resumeRun = resumeData?.levelId === level.id ? resumeData : null;
          let checkpoint = keepCheckpoint ? worldState.activeCheckpoint : null;
          if (resumeRun?.checkpointId) {
            const descriptor = level.checkpoints?.find((candidate) => candidate.id === resumeRun.checkpointId);
            if (descriptor) {
              checkpoint = {
                levelId: level.id,
                ...descriptor,
                latchedReceptors: resumeRun.latchedReceptorIds
              };
            }
          }
          const limit = typeof level?.timeLimitSec === "number" && level.timeLimitSec > 0 ? level.timeLimitSec : 180;
          let restoredRemaining = null;
          if (keepCheckpoint) {
            restoredRemaining = failInfo.timedOut ? Math.max(45, Math.round(limit * 0.5)) : Math.max(30, worldState.timeRemainingSec);
          }
          initializeChamber(level, {
            checkpoint,
            elapsedSec: keepCheckpoint ? worldState.runElapsedSec : resumeRun?.elapsedSec ?? 0,
            timeRemainingSec: restoredRemaining
          });
          persistCurrentRun();
        }
        setCursor("crosshair");
      },
      exit: () => {
        input.clear();
        player.stopMotion();
        player.isPeeking = false;
        camera.isPeeking = false;
        worldState.pointerMoveEnabled = false;
        worldState.hoveredHudId = null;
        worldState.hoveredPrism = null;
      },
      handlePointer: (event) => {
        if (!event) {
          return false;
        }
        if (event.type === "leave") {
          worldState.hoveredHudId = null;
          worldState.hoveredPrism = null;
          worldState.pointerMoveEnabled = false;
          setCursor("default");
          return false;
        }
        const hudButtons = getHudButtons(worldState);
        let hudHit = null;
        for (let i = 0; i < hudButtons.length; i += 1) {
          const b = hudButtons[i];
          if (event.x >= b.x && event.x <= b.x + b.w && event.y >= b.y && event.y <= b.y + b.h) {
            hudHit = b.id;
            break;
          }
        }
        worldState.hoveredHudId = hudHit;
        const worldPt = camera.screenToWorld(event.x, event.y);
        const hoveredPrism = findHoveredReachablePrism(
          player,
          worldState.prisms,
          worldPt,
          worldState.tilemap
        );
        worldState.hoveredPrism = hoveredPrism;
        if (event.type === "down" && event.button === 0) {
          if (hudHit === "pause") {
            persistCurrentRun();
            stateMachine.transition(GAME_STATES.PAUSED);
            return true;
          }
          if (hudHit === "mute") {
            const muted = audioEngine.toggleMute();
            menuManager.setMuted(muted);
            sfx.processEvents([{ type: "muteToggle" }], worldState);
            announce(muted ? "Audio muted." : "Audio unmuted.");
            worldState.pointerMoveEnabled = false;
            return true;
          }
          if (hudHit === "lantern") {
            player.toggleLantern();
            worldState.pointerMoveEnabled = false;
            return true;
          }
          if (hudHit === "emp") {
            const fired = activatePlayerEmp(worldState);
            if (fired) {
              renderer.emitEmpBurst(player.x, player.y);
              sfx.processEvents([{ type: "empPlayer", x: player.x }], worldState);
              if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
                camera.addShake(0.28);
              }
            }
            worldState.pointerMoveEnabled = false;
            return true;
          }
          worldState.pointerMoveEnabled = !hoveredPrism;
        } else if (event.type === "up" && event.button === 0) {
          worldState.pointerMoveEnabled = false;
        }
        setCursor(hudHit || hoveredPrism ? "pointer" : "crosshair");
        return Boolean(hudHit || hoveredPrism);
      },
      update: (dt) => {
        sfx.update(dt);
        if (input.wasPressed("RESTART")) {
          const level = worldState.level ?? loadLevelDescriptor(1);
          initializeChamber(level);
          persistCurrentRun();
          return;
        }
        if (input.wasPressed("PAUSE")) {
          persistCurrentRun();
          stateMachine.transition(GAME_STATES.PAUSED);
          return;
        }
        worldState.runElapsedSec += dt;
        worldState.timeRemainingSec = Math.max(0, worldState.timeRemainingSec - dt);
        if (worldState.timeRemainingSec === 0) {
          frameEvents.length = 0;
          frameEvents.push({ type: "capture", x: player.x });
          sfx.processEvents(frameEvents, worldState);
          frameEvents.length = 0;
          stateMachine.transition(GAME_STATES.FAIL, {
            levelId: worldState.level?.id ?? 1,
            levelName: worldState.level?.name ?? "The Fungal Entrance",
            reason: "Chamber time limit expired before reaching the Exit Portal.",
            timedOut: true
          });
          return;
        }
        worldState.runSaveTimer += dt;
        if (worldState.runSaveTimer >= 5) {
          worldState.runSaveTimer %= 5;
          persistCurrentRun();
        }
        if (worldState.introTimer > 0) {
          worldState.introTimer = Math.max(0, worldState.introTimer - dt);
        }
        const tilemap = worldState.tilemap;
        const prisms = worldState.prisms;
        const bridges = worldState.bridges;
        const ptr = input.getPointer();
        const pointerWorld = ptr?.inside ? camera.screenToWorld(ptr.x, ptr.y) : null;
        const hoveredPrism = pointerWorld ? findHoveredReachablePrism(player, prisms, pointerWorld, tilemap) : null;
        worldState.hoveredPrism = hoveredPrism;
        frameEvents.length = 0;
        const peeking = input.isDown("PEEK") || input.isRightDown() && !hoveredPrism;
        player.isPeeking = peeking;
        player.update(dt, peeking ? peekAnchorInput : combinedInputProxy, {
          tilemap,
          prisms,
          activeBridges: bridges
        });
        if (!peeking && player.getSpeed() > 26) {
          worldState.footstepTimer = Math.max(0, worldState.footstepTimer - dt);
          if (worldState.footstepTimer === 0) {
            frameEvents.push({
              type: "footstep",
              x: player.x,
              sneaking: player.isSneaking
            });
            worldState.footstepTimer = player.isSneaking ? 0.52 : 0.34;
          }
        } else {
          worldState.footstepTimer = 0;
        }
        const interaction = handlePrismInteraction(
          player,
          prisms,
          peeking ? null : input,
          tilemap,
          pointerWorld
        );
        if (interaction?.rotated) {
          frameEvents.push({
            type: "prismRotated",
            x: interaction.prism?.x,
            direction: interaction.direction
          });
        }
        updatePrisms(prisms, dt);
        const emp = updateEmpSystem(worldState, dt, peeking ? null : input);
        if (emp?.justActivated) {
          renderer.emitEmpBurst(player.x, player.y);
          frameEvents.push({ type: "empPlayer", x: player.x });
        }
        if ((emp?.justDischargedPylons ?? 0) > 0) {
          const pylon = worldState.empPylons.find((candidate) => candidate.shockwaveAlpha > 0);
          frameEvents.push({ type: "empPylon", x: pylon?.x });
        }
        for (let i = 0; i < worldState.empPylons.length; i += 1) {
          const pylon = worldState.empPylons[i];
          const previousPulseCount = worldState.visualPylonPulseCounts.get(pylon.id) ?? pylon.pulseCount;
          if (pylon.pulseCount > previousPulseCount) {
            renderer.emitEmpBurst(pylon.x, pylon.y);
            worldState.visualPylonPulseCounts.set(pylon.id, pylon.pulseCount);
          }
        }
        if (emp?.justActivated || (emp?.justDischargedPylons ?? 0) > 0) {
          if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
            camera.addShake(emp?.justActivated ? 0.28 : 0.22);
          }
        }
        if (interaction?.rotated || worldState.beamsDirty) {
          worldState.beams = computeOpticalBeams(worldState);
          renderer.emitBeamImpacts(worldState.beams);
          worldState.beamsDirty = false;
        }
        updateReceptors(worldState.receptors, worldState.beams, dt);
        for (let i = 0; i < worldState.receptors.length; i += 1) {
          const receptor = worldState.receptors[i];
          if (receptor.active && !worldState.audioActiveReceptors.has(receptor.id)) {
            frameEvents.push({ type: "receptorCharged", x: receptor.x });
            worldState.audioActiveReceptors.add(receptor.id);
          } else if (!receptor.active) {
            worldState.audioActiveReceptors.delete(receptor.id);
          }
        }
        updateHyphaeNetwork(bridges, worldState.receptors, player, dt, tilemap.tileSize);
        for (let i = 0; i < bridges.length; i += 1) {
          if (bridges[i].justActivated) {
            const tile = bridges[i].tiles[0];
            frameEvents.push({
              type: "bridgeBloomed",
              x: tile ? (tile.col + 0.5) * tilemap.tileSize : player.x
            });
          }
        }
        maintainPlayerBridgeSafety(player, tilemap, bridges);
        updateSporeTraps(worldState, dt, renderer.particles);
        for (let i = 0; i < worldState.sporeTraps.length; i += 1) {
          const trap = worldState.sporeTraps[i];
          if (trap.justTriggered) {
            frameEvents.push({ type: "sporeWarning", x: trap.x });
          }
          if (trap.justErupted) {
            frameEvents.push({ type: "sporeEruption", x: trap.x });
            if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
              camera.addShake(0.18);
            }
          }
        }
        sentryUpdateContext.tilemap = tilemap;
        updateSentries(worldState.sentries, dt, sentryUpdateContext);
        for (let i = 0; i < worldState.sentries.length; i += 1) {
          const sentry = worldState.sentries[i];
          if (sentry.justRecoveredFromEmp) {
            frameEvents.push({ type: "empRecover", x: sentry.x });
          }
        }
        const stealth = updateStealthSystem(worldState, dt);
        if (stealth?.captured) {
          frameEvents.push({ type: "capture", x: player.x });
          sfx.processEvents(frameEvents, worldState);
          frameEvents.length = 0;
          if (menuManager.settings.screenShake && !menuManager.settings.reducedMotion) {
            camera.addShake(0.45);
          }
          stateMachine.transition(GAME_STATES.FAIL, {
            levelId: worldState.level?.id ?? 1,
            levelName: worldState.level?.name ?? "The Fungal Entrance",
            reason: stealth.captureReason
          });
          return;
        }
        if (stealth?.justEnteredAlert) {
          const sentry = worldState.sentries.find((candidate) => candidate.alertLevel === "ALERT");
          frameEvents.push({ type: "alert", x: sentry?.x });
        } else if (stealth?.justEnteredSuspicion) {
          const sentry = worldState.sentries.find((candidate) => candidate.alertLevel === "SUSPICIOUS");
          frameEvents.push({ type: "suspicion", x: sentry?.x });
        }
        const portalWasOpen = worldState.exitPortal.open;
        updateExitPortal(worldState.exitPortal, worldState.receptors, dt);
        if (!portalWasOpen && worldState.exitPortal.open) {
          renderer.emitPortalBloom(worldState.exitPortal, worldState.level?.palette?.accentGlow);
          frameEvents.push({ type: "portalOpened", x: worldState.exitPortal.x });
        }
        const checkpoints = worldState.level?.checkpoints;
        if (Array.isArray(checkpoints) && checkpoints.length > 0 && tilemap) {
          for (let i = 0; i < checkpoints.length; i += 1) {
            const cp = checkpoints[i];
            if (!cp || worldState.activeCheckpoint?.id === cp.id && worldState.activeCheckpoint?.levelId === worldState.level?.id) {
              continue;
            }
            const cx = (cp.col + 0.5) * tilemap.tileSize;
            const cy = (cp.row + 0.5) * tilemap.tileSize;
            if (Math.hypot(player.x - cx, player.y - cy) <= tilemap.tileSize * 0.72) {
              const latchedIds = [];
              for (let j = 0; j < worldState.receptors.length; j += 1) {
                const rec = worldState.receptors[j];
                if (rec?.latched && rec.active) {
                  latchedIds.push(rec.id);
                }
              }
              worldState.activeCheckpoint = {
                levelId: worldState.level?.id ?? 1,
                id: cp.id,
                col: cp.col,
                row: cp.row,
                latchedReceptors: latchedIds
              };
              player.activeCheckpointId = cp.id;
              frameEvents.push({ type: "checkpoint", x: cx });
              persistCurrentRun();
              announce(`Checkpoint ${cp.id} activated.`);
            }
          }
        }
        cameraUpdateContext.worldWidth = tilemap ? tilemap.width : CANVAS_WIDTH;
        cameraUpdateContext.worldHeight = tilemap ? tilemap.height : CANVAS_HEIGHT;
        cameraUpdateContext.screenShakeEnabled = menuManager.settings.screenShake && !menuManager.settings.reducedMotion;
        camera.update(dt, cameraUpdateContext);
        renderer.update(dt, menuManager.settings, bridges);
        sfx.processEvents(frameEvents, worldState);
        frameEvents.length = 0;
        if (isPlayerAtExitPortal(player, worldState.exitPortal)) {
          stateMachine.transition(GAME_STATES.CHAMBER_CLEAR, {
            levelId: worldState.level?.id ?? 1,
            levelName: worldState.level?.name ?? "The Fungal Entrance"
          });
        }
      },
      render: (ctx) => renderGameFrame(ctx)
    });
    const pauseButtons = [
      { cx: CANVAS_WIDTH / 2 - 120, y: CANVAS_HEIGHT / 2 + 12, w: 210, h: 38, label: "Resume Game" },
      { cx: CANVAS_WIDTH / 2 + 120, y: CANVAS_HEIGHT / 2 + 12, w: 210, h: 38, label: "Return to Title" }
    ];
    stateMachine.register(GAME_STATES.PAUSED, {
      enter: () => {
        input.clear();
        player.stopMotion();
        player.isPeeking = false;
        camera.isPeeking = false;
        overlayHoverIdx = 0;
        setCursor("default");
      },
      exit: () => input.clear(),
      handlePointer: (event) => {
        const idx = findHoveredButton(pauseButtons, event.x, event.y);
        overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
        setCursor(idx >= 0 ? "pointer" : "default");
        if (event.type === "down" && event.button === 0 && idx >= 0) {
          if (idx === 0) {
            stateMachine.transition(GAME_STATES.PLAYING);
          } else {
            stateMachine.transition(GAME_STATES.TITLE);
          }
          return true;
        }
        return idx >= 0;
      },
      update: () => {
        if (input.wasPressed("PAUSE")) {
          stateMachine.transition(GAME_STATES.PLAYING);
        } else if (input.wasPressed("CONFIRM")) {
          stateMachine.transition(GAME_STATES.TITLE);
        }
      },
      render: (ctx) => {
        renderGameFrame(ctx);
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(4, 6, 11, 0.78)";
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.fillStyle = "rgba(8, 13, 22, 0.94)";
        ctx.fillRect(CANVAS_WIDTH / 2 - 260, CANVAS_HEIGHT / 2 - 78, 520, 168);
        ctx.strokeStyle = "rgba(59, 232, 208, 0.55)";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(CANVAS_WIDTH / 2 - 260, CANVAS_HEIGHT / 2 - 78, 520, 168);
        ctx.textAlign = "center";
        ctx.fillStyle = "#5cf5df";
        ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
        ctx.fillText("PAUSED", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 30);
        for (let i = 0; i < pauseButtons.length; i += 1) {
          const b = pauseButtons[i];
          renderOverlayButton(ctx, b.cx, b.y, b.w, b.h, b.label, overlayHoverIdx === i);
        }
        ctx.fillStyle = "#b9cfe0";
        ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(
          "[Esc / P] Resume   •   [Enter / Space] Title   •   Click Button",
          CANVAS_WIDTH / 2,
          CANVAS_HEIGHT / 2 + 76
        );
        ctx.restore();
      }
    });
    const clearButtons = [
      { cx: CANVAS_WIDTH / 2 - 125, y: CANVAS_HEIGHT / 2 + 24, w: 220, h: 40, label: "Continue" },
      { cx: CANVAS_WIDTH / 2 + 125, y: CANVAS_HEIGHT / 2 + 24, w: 220, h: 40, label: "Return to Title" }
    ];
    stateMachine.register(GAME_STATES.CHAMBER_CLEAR, {
      enter: (_prev, payload) => {
        input.clear();
        const requestedId = payload?.levelId ?? worldState.level?.id ?? 1;
        const level = loadLevelDescriptor(requestedId) ?? loadLevelDescriptor(1);
        recordLevelCompletion(saveManager, level.id, worldState.runElapsedSec);
        sfx.processEvents([{ type: "levelComplete" }], worldState);
        clearedChamberInfo = {
          levelId: level.id,
          levelName: level.name,
          nextLevelId: level.id < getTotalLevels() ? level.id + 1 : null
        };
        clearButtons[0].label = clearedChamberInfo.nextLevelId ? "Next Chamber" : "Campaign Victory";
        overlayHoverIdx = 0;
        setCursor("default");
      },
      exit: () => input.clear(),
      handlePointer: (event) => {
        const idx = findHoveredButton(clearButtons, event.x, event.y);
        overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
        setCursor(idx >= 0 ? "pointer" : "default");
        if (event.type === "down" && event.button === 0 && idx >= 0) {
          if (idx === 0) {
            if (clearedChamberInfo.nextLevelId) {
              stateMachine.transition(GAME_STATES.PLAYING, { levelId: clearedChamberInfo.nextLevelId });
            } else {
              stateMachine.transition(GAME_STATES.WIN);
            }
          } else {
            stateMachine.transition(GAME_STATES.TITLE);
          }
          return true;
        }
        return idx >= 0;
      },
      update: () => {
        if (input.wasPressed("CONFIRM")) {
          if (clearedChamberInfo.nextLevelId) {
            stateMachine.transition(GAME_STATES.PLAYING, {
              levelId: clearedChamberInfo.nextLevelId
            });
          } else {
            stateMachine.transition(GAME_STATES.WIN);
          }
        } else if (input.wasPressed("PAUSE")) {
          stateMachine.transition(GAME_STATES.TITLE);
        }
      },
      render: (ctx) => renderPlaceholderOverlay(
        ctx,
        `CHAMBER 0${clearedChamberInfo.levelId} CLEARED`,
        clearedChamberInfo.nextLevelId ? `${clearedChamberInfo.levelName} complete! Chamber 0${clearedChamberInfo.nextLevelId} awaits.` : `${clearedChamberInfo.levelName} complete! The campaign is complete.`,
        clearedChamberInfo.nextLevelId ? "[Enter / Space / Click] Next Chamber   •   [Esc / P] Title" : "[Enter / Space / Click] Victory   •   [Esc / P] Title",
        clearButtons,
        overlayHoverIdx
      )
    });
    const winButtons = [
      { cx: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 + 24, w: 240, h: 40, label: "Return to Title" }
    ];
    stateMachine.register(GAME_STATES.WIN, {
      enter: () => {
        input.clear();
        overlayHoverIdx = 0;
        setCursor("default");
      },
      exit: () => input.clear(),
      handlePointer: (event) => {
        const idx = findHoveredButton(winButtons, event.x, event.y);
        overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
        setCursor(idx >= 0 ? "pointer" : "default");
        if (event.type === "down" && event.button === 0 && idx === 0) {
          stateMachine.transition(GAME_STATES.TITLE);
          return true;
        }
        return idx >= 0;
      },
      update: () => {
        if (input.wasPressed("CONFIRM") || input.wasPressed("PAUSE")) {
          stateMachine.transition(GAME_STATES.TITLE);
        }
      },
      render: (ctx) => renderPlaceholderOverlay(
        ctx,
        "MYCELIUM CORE RESTORED",
        "All six chambers complete. Campaign progress saved.",
        "[Enter / Space / Esc / Click] Return to Title",
        winButtons,
        overlayHoverIdx
      )
    });
    const failButtons = [
      { cx: CANVAS_WIDTH / 2 - 125, y: CANVAS_HEIGHT / 2 + 34, w: 220, h: 38, label: "Retry Chamber" },
      { cx: CANVAS_WIDTH / 2 + 125, y: CANVAS_HEIGHT / 2 + 34, w: 220, h: 38, label: "Return to Title" }
    ];
    stateMachine.register(GAME_STATES.FAIL, {
      enter: (_prev, payload) => {
        input.clear();
        player.stopMotion();
        player.isPeeking = false;
        camera.isPeeking = false;
        failInfo = {
          levelId: payload?.levelId ?? worldState.level?.id ?? 1,
          levelName: payload?.levelName ?? worldState.level?.name ?? "The Fungal Entrance",
          reason: payload?.reason || "Spotted and intercepted by a Spore-Watcher Sentry.",
          timedOut: Boolean(payload?.timedOut)
        };
        overlayHoverIdx = 0;
        setCursor("default");
        persistCurrentRun();
        announce(
          `Scout compromised in ${failInfo.levelName}. ${failInfo.reason} Press R, Enter, Space, or click Retry to retry, or Escape to return to title.`
        );
      },
      exit: () => input.clear(),
      handlePointer: (event) => {
        const idx = findHoveredButton(failButtons, event.x, event.y);
        overlayHoverIdx = idx >= 0 ? idx : overlayHoverIdx;
        setCursor(idx >= 0 ? "pointer" : "default");
        if (event.type === "down" && event.button === 0 && idx >= 0) {
          if (idx === 0) {
            stateMachine.transition(GAME_STATES.PLAYING, { levelId: failInfo.levelId });
          } else {
            stateMachine.transition(GAME_STATES.TITLE);
          }
          return true;
        }
        return idx >= 0;
      },
      update: () => {
        if (input.wasPressed("RESTART") || input.wasPressed("CONFIRM")) {
          stateMachine.transition(GAME_STATES.PLAYING, { levelId: failInfo.levelId });
        } else if (input.wasPressed("PAUSE")) {
          stateMachine.transition(GAME_STATES.TITLE);
        }
      },
      render: (ctx) => {
        renderGameFrame(ctx, null);
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(14, 4, 8, 0.8)";
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.fillStyle = "rgba(8, 10, 16, 0.94)";
        ctx.fillRect(CANVAS_WIDTH / 2 - 280, CANVAS_HEIGHT / 2 - 96, 560, 206);
        ctx.strokeStyle = "rgba(255, 90, 95, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(CANVAS_WIDTH / 2 - 280, CANVAS_HEIGHT / 2 - 96, 560, 206);
        ctx.textAlign = "center";
        ctx.fillStyle = "#ff666b";
        ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
        ctx.fillText("SCOUT COMPROMISED", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 48);
        ctx.fillStyle = "#e2eff8";
        ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(
          `Chamber 0${failInfo.levelId} · ${failInfo.levelName}`,
          CANVAS_WIDTH / 2,
          CANVAS_HEIGHT / 2 - 18
        );
        ctx.fillStyle = "#c0d4e3";
        ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(failInfo.reason, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 8, 520);
        for (let i = 0; i < failButtons.length; i += 1) {
          const b = failButtons[i];
          renderOverlayButton(ctx, b.cx, b.y, b.w, b.h, b.label, overlayHoverIdx === i);
        }
        ctx.fillStyle = "#b9cfe0";
        ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(
          "[R / Enter / Space / Click] Retry   •   [Esc / P] Return to Title",
          CANVAS_WIDTH / 2,
          CANVAS_HEIGHT / 2 + 94
        );
        ctx.restore();
      }
    });
  }
  function createApplication({ canvas, a11yStatus = null } = {}) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("Required #game-canvas element was not found.");
    }
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Unable to acquire 2D canvas rendering context.");
    }
    const saveManager = new SaveManager();
    const audioEngine = new AudioEngine();
    const sfx = new SfxController(audioEngine);
    const input = new InputManager();
    const player = new Player();
    const camera = new Camera({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
    const renderer = new Renderer(canvas);
    const initialLevel = loadLevelDescriptor(1);
    const initialWorld = hydrateChamberWorld(initialLevel);
    const worldState = {
      level: initialLevel,
      tilemap: initialWorld.tilemap,
      emitters: initialWorld.emitters,
      prisms: initialWorld.prisms,
      receptors: initialWorld.receptors,
      bridges: initialWorld.bridges,
      sentries: initialWorld.sentries,
      empPylons: initialWorld.empPylons,
      sporeTraps: initialWorld.sporeTraps,
      exitPortal: initialWorld.exitPortal,
      stealth: createStealthState(initialLevel),
      emp: createEmpState(initialLevel),
      activeCheckpoint: null,
      runElapsedSec: 0,
      timeRemainingSec: initialLevel?.timeLimitSec ?? 180,
      hoveredHudId: null,
      hoveredPrism: null,
      pointerMoveEnabled: false,
      runSaveTimer: 0,
      footstepTimer: 0,
      audioActiveReceptors: /* @__PURE__ */ new Set(),
      visualPylonPulseCounts: new Map(
        initialWorld.empPylons.map((pylon) => [pylon.id, pylon.pulseCount])
      ),
      beams: [],
      beamsDirty: true,
      introTimer: INTRO_BANNER_DURATION,
      player,
      camera
    };
    worldState.beams = computeOpticalBeams(worldState);
    worldState.beamsDirty = false;
    renderer.onLevelLoaded(initialLevel, initialWorld.tilemap);
    renderer.emitBeamImpacts(worldState.beams);
    const announce = (message) => {
      if (a11yStatus) {
        a11yStatus.textContent = message;
      }
    };
    const stateMachine = new StateMachine(GAME_STATES.TITLE, {
      onTransition: (nextState) => {
        input.clear();
        if (nextState === GAME_STATES.PLAYING) {
          sfx.setScene("gameplay", worldState.level?.id);
        } else if (nextState === GAME_STATES.PAUSED) {
          sfx.setScene("paused", worldState.level?.id);
        } else if (nextState === GAME_STATES.CHAMBER_CLEAR) {
          sfx.setScene("clear", worldState.level?.id);
        } else if (nextState === GAME_STATES.FAIL) {
          sfx.setScene("fail", worldState.level?.id);
        } else if (nextState === GAME_STATES.WIN) {
          sfx.setScene("victory", worldState.level?.id);
        } else {
          sfx.setScene("menu");
        }
        if (nextState === GAME_STATES.TITLE && menuManager.currentScreen !== MENU_SCREENS.TITLE) {
          menuManager.syncScreen(MENU_SCREENS.TITLE);
        } else if (nextState === GAME_STATES.LEVEL_SELECT && menuManager.currentScreen !== MENU_SCREENS.LEVEL_SELECT) {
          menuManager.syncScreen(MENU_SCREENS.LEVEL_SELECT);
        }
      }
    });
    const menuManager = new MenuManager({
      saveManager,
      onAnnounce: announce,
      onScreenChange: (nextScreen) => {
        sfx.setScene("menu");
        sfx.processEvents([{ type: "menuTransition" }], worldState);
        if (nextScreen === MENU_SCREENS.LEVEL_SELECT && stateMachine.currentState !== GAME_STATES.LEVEL_SELECT) {
          stateMachine.transition(GAME_STATES.LEVEL_SELECT);
        } else if (nextScreen === MENU_SCREENS.TITLE && stateMachine.currentState !== GAME_STATES.TITLE) {
          stateMachine.transition(GAME_STATES.TITLE);
        }
      },
      onEnterChamber: (levelId, resumeRun = null) => {
        stateMachine.transition(GAME_STATES.PLAYING, { levelId, resumeRun });
      },
      onSettingsChange: (settings) => {
        audioEngine.setVolumes({
          master: settings.masterVolume,
          sfx: settings.sfxVolume
        });
        audioEngine.setMuted(settings.muted);
      }
    });
    audioEngine.setMuted(menuManager.settings.muted);
    audioEngine.setVolumes({
      master: menuManager.settings.masterVolume,
      sfx: menuManager.settings.sfxVolume
    });
    audioEngine.setScene("menu");
    registerApplicationStates(stateMachine, {
      menuManager,
      input,
      player,
      camera,
      renderer,
      worldState,
      audioEngine,
      sfx,
      saveManager,
      announce,
      canvas
    });
    input.setRawKeyListener((event) => {
      audioEngine.unlock();
      if (event.code === "KeyM" && !event.repeat) {
        const muted = audioEngine.toggleMute();
        menuManager.setMuted(muted);
        sfx.processEvents([{ type: "muteToggle" }], worldState);
        announce(muted ? "Audio muted." : "Audio unmuted.");
      }
      if (event.code === "KeyH" && !event.repeat) {
        const enabled = menuManager.toggleSetting("highContrast");
        announce(`High-Contrast Mode ${enabled ? "enabled" : "disabled"}.`);
      }
      stateMachine.handleKeyDown(event);
    });
    input.setRawPointerListener((event) => {
      if (event.type === "down") {
        audioEngine.unlock();
      }
      stateMachine.handlePointer(event);
    });
    const engine = new Engine({
      canvas,
      ctx,
      stateMachine,
      input,
      onError: (error) => {
        renderFatalError(ctx, error?.message);
      }
    });
    return {
      engine,
      stateMachine,
      input,
      menuManager,
      saveManager,
      player,
      tilemap: worldState.tilemap,
      prisms: worldState.prisms,
      emitters: worldState.emitters,
      receptors: worldState.receptors,
      bridges: worldState.bridges,
      sentries: worldState.sentries,
      empPylons: worldState.empPylons,
      sporeTraps: worldState.sporeTraps,
      exitPortal: worldState.exitPortal,
      beams: worldState.beams,
      camera,
      renderer,
      ctx
    };
  }
  function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    const a11yStatus = document.getElementById("a11y-status");
    const fallbackCtx = canvas instanceof HTMLCanvasElement ? canvas.getContext("2d") : null;
    try {
      const { engine, menuManager } = createApplication({ canvas, a11yStatus });
      canvas.focus();
      menuManager.announceCurrentFocus();
      engine.start();
      window.addEventListener(
        "beforeunload",
        () => {
          engine.destroy();
        },
        { once: true }
      );
    } catch (error) {
      console.error("Failed to initialize Mycelium Periscope:", error);
      renderFatalError(fallbackCtx, error?.message);
    }
  }
  if (typeof document !== "undefined") {
    window.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  }
})();
