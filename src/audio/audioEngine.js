/**
 * Lazily initialized Web Audio graph with independent ambience and SFX buses.
 * Audio is created only after a user gesture and degrades safely when unsupported.
 */

const MAX_ACTIVE_VOICES = 12;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function setTarget(param, value, context, timeConstant = 0.045) {
  const now = context.currentTime;
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value, now, timeConstant);
}

export class AudioEngine {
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
    this.scene = 'menu';
    this.sceneLevelId = 1;
    this.resumePending = false;
  }

  unlock() {
    if (typeof window === 'undefined') {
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
      if (this.ctx.state === 'suspended' && !this.resumePending) {
        const resumeResult = this.ctx.resume();
        if (resumeResult && typeof resumeResult.then === 'function') {
          this.resumePending = true;
          resumeResult
            .then(() => this._ensureAmbience())
            .catch(() => {})
            .finally(() => {
              this.resumePending = false;
            });
        }
      }
      if (this.ctx.state === 'running') {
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
    if (typeof this.ctx.createDynamicsCompressor === 'function') {
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.005;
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
    if (typeof master === 'number' && Number.isFinite(master)) {
      this.masterVolume = clamp(master, 0, 1);
    }
    if (typeof sfx === 'number' && Number.isFinite(sfx)) {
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
    const validScenes = new Set(['menu', 'gameplay', 'paused', 'clear', 'fail', 'victory']);
    this.scene = validScenes.has(scene) ? scene : 'menu';
    this.sceneLevelId =
      typeof levelId === 'number' && Number.isFinite(levelId)
        ? clamp(levelId, 1, 6)
        : this.sceneLevelId;
    if (this.ctx?.state === 'running') {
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

    lowOsc.type = 'sine';
    highOsc.type = 'triangle';
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.55;
    lowGain.gain.value = 0.42;
    highGain.gain.value = 0.16;
    lfo.type = 'sine';
    lfo.frequency.value = 0.085;
    lfoDepth.gain.value = 2.0;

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
      victory: 0.58,
    };
    const depth = this.scene === 'gameplay' ? this.sceneLevelId : 1;
    const rootFrequency = this.scene === 'gameplay' ? 110 - (depth - 1) * 4.5 : 102;
    const now = this.ctx.currentTime;
    this.ambientNodes.lowOsc.frequency.setTargetAtTime(rootFrequency, now, 0.8);
    this.ambientNodes.highOsc.frequency.setTargetAtTime(rootFrequency * 1.5, now, 0.8);
    setTarget(this.ambienceGain.gain, gainByScene[this.scene], this.ctx, 0.35);
  }

  _connectVoice(envelope, pan) {
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clamp(typeof pan === 'number' && Number.isFinite(pan) ? pan : 0, -1, 1);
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
        // Nodes may already have been disconnected by the browser.
      }
    }
  }

  playTone({
    freq = 440,
    endFreq = freq,
    duration = 0.14,
    type = 'sine',
    gain = 0.12,
    pan = 0,
  } = {}) {
    if (
      this.muted ||
      !this.unlocked ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxGain ||
      this.activeVoiceCount >= MAX_ACTIVE_VOICES
    ) {
      return false;
    }

    try {
      const now = this.ctx.currentTime;
      const safeDuration = clamp(Number.isFinite(duration) ? duration : 0.14, 0.025, 2);
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const panner = this._connectVoice(env, pan);
      const peakGain = Math.max(0.0001, clamp(gain, 0, 0.8));

      osc.type = type;
      osc.frequency.setValueAtTime(clamp(freq, 40, 12000), now);
      osc.frequency.exponentialRampToValueAtTime(clamp(endFreq, 40, 12000), now + safeDuration);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.012, safeDuration * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);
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
    if (
      this.muted ||
      !this.unlocked ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.sfxGain ||
      !this.noiseBuffer ||
      this.activeVoiceCount >= MAX_ACTIVE_VOICES
    ) {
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
      filter.type = 'lowpass';
      filter.frequency.value = clamp(cutoff, 80, 12000);
      filter.Q.value = 0.45;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, clamp(gain, 0, 0.8)),
        now + Math.min(0.01, safeDuration * 0.25)
      );
      env.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);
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
}
