/**
 * Master 960x576 canvas render pipeline separating world-space (camera-transformed)
 * rendering from screen-space HUD and overlay rendering.
 * Tier 4 module — Phase 8 implements environment, particles, player, and camera separation.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../config.js';
import { renderBeams, renderReceptors } from './beamRenderer.js';
import { EnvironmentRenderer } from './environmentRenderer.js';
import { renderExitPortal, renderHyphaeNetwork } from './hyphaeRenderer.js';
import { ParticlePool } from './particles.js';
import { renderPlayer } from './playerRenderer.js';
import { renderEmitters, renderPrismPrompts, renderPrisms } from './prismRenderer.js';
import { renderSentries, renderSentryCones } from './sentryRenderer.js';
import { renderEmpWorldVfx, renderSporeTraps, renderVfx } from './vfx.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.width = CANVAS_WIDTH;
    this.height = CANVAS_HEIGHT;

    this.environment = new EnvironmentRenderer();
    this.particles = new ParticlePool(90);
  }

  onLevelLoaded(level, tilemap) {
    this.environment.invalidateCache();
    const w = tilemap?.width ?? CANVAS_WIDTH;
    const h = tilemap?.height ?? CANVAS_HEIGHT;
    const accent = level?.palette?.accentGlow ?? '#3be8d0';
    this.particles.seedAmbientSpores(w, h, accent);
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

    ctx.fillStyle = 'rgba(7, 13, 22, 0.78)';
    ctx.fillRect(this.width * 0.5 - 110, 14, 220, 24);
    ctx.strokeStyle = 'rgba(59, 232, 208, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.width * 0.5 - 110, 14, 220, 24);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#3be8d0';
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PERISCOPE PEEK ACTIVE', this.width * 0.5, 30);
    ctx.restore();
  }
}
