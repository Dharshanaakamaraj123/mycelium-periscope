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
        const freq = sneaking ? 118 : 138 + (this.stepVariation % 2) * 14;
        this.stepVariation += 1;
        noise({ duration: sneaking ? 0.055 : 0.075, cutoff: sneaking ? 420 : 720, gain: sneaking ? 0.11 : 0.16 });
        return tone({ freq, endFreq: freq * 0.72, duration: 0.085, type: 'triangle', gain: sneaking ? 0.12 : 0.18 });
      }
      case 'prismRotated': {
        const freq = worldEvent.direction < 0 ? 710 : 860;
        tone({ freq, endFreq: freq * 1.12, duration: 0.1, type: 'sine', gain: 0.26 });
        return tone({ freq: freq * 1.5, endFreq: freq * 1.25, duration: 0.085, type: 'triangle', gain: 0.13 });
      }
      case 'receptorCharged':
        return tone({ freq: 490, endFreq: 790, duration: 0.24, type: 'sine', gain: 0.28 });
      case 'bridgeBloomed':
        tone({ freq: 220, endFreq: 330, duration: 0.34, type: 'sine', gain: 0.24 });
        return tone({ freq: 440, endFreq: 660, duration: 0.28, type: 'sine', gain: 0.16 });
      case 'empPlayer':
        return tone({ freq: 620, endFreq: 145, duration: 0.32, type: 'sawtooth', gain: 0.34 });
      case 'empPylon':
        return tone({ freq: 430, endFreq: 82, duration: 0.36, type: 'triangle', gain: 0.34 });
      case 'empRecover':
        return tone({ freq: 280, endFreq: 520, duration: 0.2, type: 'sine', gain: 0.22 });
      case 'sporeWarning':
        return tone({ freq: 185, endFreq: 265, duration: 0.22, type: 'triangle', gain: 0.25 });
      case 'sporeEruption':
        noise({ duration: 0.24, cutoff: 1200, gain: 0.2 });
        return tone({ freq: 340, endFreq: 105, duration: 0.28, type: 'sawtooth', gain: 0.28 });
      case 'suspicion':
        return tone({ freq: 330, endFreq: 435, duration: 0.16, type: 'triangle', gain: 0.22 });
      case 'alert':
        return tone({ freq: 500, endFreq: 690, duration: 0.22, type: 'sawtooth', gain: 0.28 });
      case 'capture':
        return tone({ freq: 290, endFreq: 95, duration: 0.38, type: 'sawtooth', gain: 0.36 });
      case 'checkpoint':
        tone({ freq: 460, endFreq: 690, duration: 0.22, type: 'sine', gain: 0.26 });
        return tone({ freq: 690, endFreq: 920, duration: 0.22, type: 'sine', gain: 0.2 });
      case 'portalOpened':
        tone({ freq: 255, endFreq: 510, duration: 0.42, type: 'sine', gain: 0.26 });
        return tone({ freq: 510, endFreq: 765, duration: 0.36, type: 'triangle', gain: 0.18 });
      case 'levelComplete':
        tone({ freq: 392, endFreq: 392, duration: 0.42, type: 'sine', gain: 0.28 });
        tone({ freq: 523, endFreq: 523, duration: 0.42, type: 'sine', gain: 0.24 });
        return tone({ freq: 784, endFreq: 784, duration: 0.5, type: 'sine', gain: 0.2 });
      case 'menuTransition':
        return tone({ freq: 570, endFreq: 680, duration: 0.085, type: 'sine', gain: 0.16 });
      case 'muteToggle':
        return tone({ freq: 740, endFreq: 540, duration: 0.09, type: 'sine', gain: 0.14 });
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
