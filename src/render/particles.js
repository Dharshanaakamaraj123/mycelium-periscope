/**
 * Pre-allocated particle pool for ambient drifting spores, beam sparks, and spore clouds.
 * Tier 4 module — full implementation scheduled for Phase 8 & 24.
 */

export class ParticlePool {
  constructor(capacity = 160) {
    this.capacity = capacity;
  }

  update(_dt) {}

  render(_ctx) {}
}
