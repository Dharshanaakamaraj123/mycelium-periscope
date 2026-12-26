/**
 * Master 960x576 canvas render pipeline separating world-space (camera-transformed)
 * rendering from screen-space HUD and overlay rendering.
 * Tier 4 module — Phase 8 implements environment, particles, player, and camera separation.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, WAVELENGTHS } from '../config.js';
import { renderBeams, renderReceptors } from './beamRenderer.js';
import { EnvironmentRenderer } from './environmentRenderer.js';
import { renderExitPortal, renderHyphaeNetwork } from './hyphaeRenderer.js';
import { ParticlePool } from './particles.js';
import { renderPlayer } from './playerRenderer.js';
import { renderEmitters, renderPrismPrompts, renderPrisms } from './prismRenderer.js';
import { renderSentries, renderSentryCones } from './sentryRenderer.js';
import { renderEmpWorldVfx, renderSporeTraps, renderVfx, renderWorldGlows } from './vfx.js';

const BEAM_PARTICLE_COLORS = Object.freeze({
  [WAVELENGTHS.CYAN]: '#3be8d0',
  [WAVELENGTHS.AMBER]: '#f5b642',
  [WAVELENGTHS.MAGENTA]: '#ff5cb8',
});

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.width = CANVAS_WIDTH;
    this.height = CANVAS_HEIGHT;

    this.environment = new EnvironmentRenderer();
    this.particles = new ParticlePool(90);
    this._beamImpactIds = new Set();
  }

  onLevelLoaded(level, tilemap) {
    this.environment.invalidateCache();
    const w = tilemap?.width ?? CANVAS_WIDTH;
    const h = tilemap?.height ?? CANVAS_HEIGHT;
    const accent = level?.palette?.accentGlow ?? '#3be8d0';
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
      if (segment.hitKind !== 'receptor' && segment.hitKind !== 'prism') {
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
        BEAM_PARTICLE_COLORS[segment.wavelength] ?? '#3be8d0'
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

    // Clear full 960x576 screen buffer
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, 0, this.width, this.height);

    // 1. World-space pass (wrapped safely in save/restore with camera transform)
    ctx.save();
    if (worldState.camera && typeof worldState.camera.applyTransform === 'function') {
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

    // 2. Screen-space pass (unaffected by camera pan or screen shake)
    this._renderVignette(ctx);
    renderVfx(ctx, worldState, accessibility);
    if (worldState.camera?.isPeeking) {
      this._renderPeriscopeLensOverlay(ctx);
    }
    if (typeof hudRenderer === 'function') {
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
    vig.addColorStop(0, 'rgba(2, 4, 8, 0)');
    vig.addColorStop(1, 'rgba(2, 4, 8, 0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  _renderPeriscopeLensOverlay(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, this.width - 20, this.height - 44);

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(7, 13, 22, 0.9)';
    ctx.fillRect(Math.round(this.width * 0.5 - 110), 62, 220, 26);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(Math.round(this.width * 0.5 - 110), 62, 220, 26);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8efbf0';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PERISCOPE PEEK ACTIVE', Math.round(this.width * 0.5), 79);
    ctx.restore();
  }
}
