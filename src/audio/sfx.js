/**
 * Procedural Web Audio sound effects controller.
 * Tier 4 module — Phase 14 stealth alert cues (full SFX suite scheduled for Phase 23).
 */

export class SfxController {
  constructor(audioEngine) {
    this.audioEngine = audioEngine ?? null;
    this.cueCooldown = 0;
  }

  update(dt) {
    if (this.cueCooldown > 0 && typeof dt === 'number' && Number.isFinite(dt) && dt > 0) {
      this.cueCooldown = Math.max(0, this.cueCooldown - dt);
    }
  }

  playStealthCue(kind) {
    if (!this.audioEngine || this.cueCooldown > 0) {
      return false;
    }

    if (kind === 'suspicion') {
      this.cueCooldown = 0.45;
      return this.audioEngine.playTone({
        freq: 330,
        endFreq: 420,
        duration: 0.14,
        type: 'triangle',
        gain: 0.12,
      });
    }

    if (kind === 'alert') {
      this.cueCooldown = 0.55;
      return this.audioEngine.playTone({
        freq: 520,
        endFreq: 690,
        duration: 0.2,
        type: 'sawtooth',
        gain: 0.14,
      });
    }

    if (kind === 'capture') {
      this.cueCooldown = 0.8;
      return this.audioEngine.playTone({
        freq: 290,
        endFreq: 110,
        duration: 0.34,
        type: 'sawtooth',
        gain: 0.2,
      });
    }

    return false;
  }

  processEvents(_events = []) {
    // Phase 23: Trigger synthesized cues for general frameEvents.
  }
}
