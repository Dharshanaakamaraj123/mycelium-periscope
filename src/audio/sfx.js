/**
 * Event-driven procedural SFX and ambient-scene routing.
 * Receives read-only simulation events; it never mutates gameplay state.
 */

const EVENT_COOLDOWNS = Object.freeze({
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
  muteToggle: 0.1,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class SfxController {
  constructor(audioEngine) {
    this.audioEngine = audioEngine ?? null;
    this.cooldowns = new Map();
    this._handledThisFrame = new Set();
    this.stepVariation = 0;
  }

  update(dt) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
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
    return clamp((event.x - worldState.player.x) / Math.max(160, worldWidth * 0.42), -1, 1);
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
      case 'footstep': {
        const sneaking = Boolean(worldEvent.sneaking);
        const freq = sneaking ? 74 : 92 + (this.stepVariation % 2) * 9;
        this.stepVariation += 1;
        noise({ duration: sneaking ? 0.045 : 0.065, cutoff: sneaking ? 300 : 480, gain: 0.035 });
        return tone({ freq, endFreq: freq * 0.72, duration: 0.075, type: 'triangle', gain: 0.045 });
      }
      case 'prismRotated': {
        const freq = worldEvent.direction < 0 ? 710 : 860;
        tone({ freq, endFreq: freq * 1.12, duration: 0.09, type: 'sine', gain: 0.065 });
        return tone({ freq: freq * 1.5, endFreq: freq * 1.25, duration: 0.075, type: 'triangle', gain: 0.028 });
      }
      case 'receptorCharged':
        return tone({ freq: 490, endFreq: 790, duration: 0.22, type: 'sine', gain: 0.075 });
      case 'bridgeBloomed':
        tone({ freq: 220, endFreq: 330, duration: 0.32, type: 'sine', gain: 0.055 });
        return tone({ freq: 440, endFreq: 660, duration: 0.26, type: 'sine', gain: 0.035 });
      case 'empPlayer':
        return tone({ freq: 620, endFreq: 145, duration: 0.3, type: 'sawtooth', gain: 0.09 });
      case 'empPylon':
        return tone({ freq: 430, endFreq: 82, duration: 0.36, type: 'triangle', gain: 0.09 });
      case 'empRecover':
        return tone({ freq: 280, endFreq: 520, duration: 0.18, type: 'sine', gain: 0.06 });
      case 'sporeWarning':
        return tone({ freq: 170, endFreq: 245, duration: 0.2, type: 'triangle', gain: 0.065 });
      case 'sporeEruption':
        noise({ duration: 0.22, cutoff: 1050, gain: 0.045 });
        return tone({ freq: 340, endFreq: 105, duration: 0.27, type: 'sawtooth', gain: 0.07 });
      case 'suspicion':
        return tone({ freq: 315, endFreq: 415, duration: 0.14, type: 'triangle', gain: 0.055 });
      case 'alert':
        return tone({ freq: 500, endFreq: 680, duration: 0.2, type: 'sawtooth', gain: 0.07 });
      case 'capture':
        return tone({ freq: 290, endFreq: 95, duration: 0.36, type: 'sawtooth', gain: 0.1 });
      case 'checkpoint':
        tone({ freq: 460, endFreq: 690, duration: 0.22, type: 'sine', gain: 0.07 });
        return tone({ freq: 690, endFreq: 920, duration: 0.2, type: 'sine', gain: 0.045 });
      case 'portalOpened':
        tone({ freq: 255, endFreq: 510, duration: 0.42, type: 'sine', gain: 0.065 });
        return tone({ freq: 510, endFreq: 765, duration: 0.36, type: 'triangle', gain: 0.04 });
      case 'levelComplete':
        tone({ freq: 392, endFreq: 392, duration: 0.42, type: 'sine', gain: 0.07 });
        tone({ freq: 523, endFreq: 523, duration: 0.42, type: 'sine', gain: 0.055 });
        return tone({ freq: 784, endFreq: 784, duration: 0.5, type: 'sine', gain: 0.045 });
      case 'menuTransition':
        return tone({ freq: 570, endFreq: 680, duration: 0.075, type: 'sine', gain: 0.035 });
      case 'muteToggle':
        return tone({ freq: 740, endFreq: 540, duration: 0.08, type: 'sine', gain: 0.025 });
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
      if (!event || typeof event.type !== 'string') {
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
}
