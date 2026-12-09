/**
 * Procedural Web Audio context lifecycle, master gain, and mute controls.
 * Tier 1 module — lightweight Web Audio foundation supporting Phase 14 stealth cues
 * (expanded with full ambience and soundtrack in Phase 23).
 */

export class AudioEngine {
  constructor() {
    this.muted = false;
    this.unlocked = false;
    this.masterVolume = 0.7;
    this.sfxVolume = 0.8;
    this.ctx = null;
    this.masterGain = null;
  }

  unlock() {
    this.unlocked = true;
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
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      this.ctx = null;
      this.masterGain = null;
      return false;
    }
  }

  setVolumes({ master = this.masterVolume, sfx = this.sfxVolume } = {}) {
    if (typeof master === 'number' && Number.isFinite(master)) {
      this.masterVolume = Math.max(0, Math.min(1, master));
    }
    if (typeof sfx === 'number' && Number.isFinite(sfx)) {
      this.sfxVolume = Math.max(0, Math.min(1, sfx));
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime
      );
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime
      );
    }
    return this.muted;
  }

  playTone({ freq = 440, endFreq = freq, duration = 0.14, type = 'sine', gain = 0.16 } = {}) {
    if (this.muted || !this.unlocked || !this.ctx || !this.masterGain) {
      return false;
    }
    if (this.ctx.state !== 'running') {
      return false;
    }

    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const peakGain = Math.max(0.0001, gain * this.sfxVolume);

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
      return true;
    } catch {
      return false;
    }
  }
}
