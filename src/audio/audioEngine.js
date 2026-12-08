/**
 * Procedural Web Audio context lifecycle, master gain, and mute controls.
 * Tier 1 module — full implementation scheduled for Phase 23.
 */

export class AudioEngine {
  constructor() {
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    // Phase 23: Lazily create/resume AudioContext on first keypress.
    this.unlocked = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
