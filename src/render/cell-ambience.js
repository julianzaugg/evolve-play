// @ts-check
// Depth near the lens for the Cell stage, render-only: specks of debris and out-of-focus bubbles drift
// past over the play plane, with parallax, as in Spore's cell stage. What lies far below is the 3D depth
// stack's (src/render/3d/depth-stack.js). Nothing here touches the simulation.

import { Rng } from "../core/rng.js";
import { wrapCoord, wrapDelta } from "../core/spatial.js";

/** @typedef {import("./camera.js").Camera} Camera */

/** How far the near layer moves for each unit the camera moves. */
const NEAR_PARALLAX = 1.6;
const NEAR_COUNT = 22;
/** Out-of-focus bubbles rising past the lens, as in Spore's cell stage: few, large and faint. */
const BUBBLE_COUNT = 7;
/** Sprite resolution: drawn tiny and scaled up, so the shapes come out soft. */
const SPRITE = 36;

/**
 * @typedef {object} Drifter
 * @property {HTMLCanvasElement} sprite
 * @property {number} x position in the layer
 * @property {number} y
 * @property {number} vx drift, layer units per second
 * @property {number} vy
 * @property {number} size on-screen radius in CSS pixels at the reference zoom
 * @property {number} alpha
 * @property {number} phase
 */

export class CellAmbience {
  /**
   * @param {string} seed the stage's seed, so a pool always has the same drifters
   * @param {number} width stage width, the period the foreground wraps at
   * @param {number} height
   */
  constructor(seed, width, height) {
    const rng = new Rng(`${seed}/ambience`);
    this.width = width;
    this.height = height;
    /** @type {Drifter[]} */
    this.near = [];
    const nearRng = rng.fork("near");
    const speck = speckSprite();
    for (let k = 0; k < NEAR_COUNT; k++) {
      this.near.push({
        sprite: speck,
        x: nearRng.next() * width * NEAR_PARALLAX,
        y: nearRng.next() * height * NEAR_PARALLAX,
        vx: nearRng.range(-6, 6),
        vy: nearRng.range(-6, 6),
        size: nearRng.range(6, 22),
        alpha: nearRng.range(0.08, 0.2),
        phase: nearRng.range(0, 6.28),
      });
    }
    const bubble = bubbleSprite();
    for (let k = 0; k < BUBBLE_COUNT; k++) {
      this.near.push({
        sprite: bubble,
        x: nearRng.next() * width * NEAR_PARALLAX,
        y: nearRng.next() * height * NEAR_PARALLAX,
        vx: nearRng.range(-2, 2),
        vy: nearRng.range(-9, -4),
        size: nearRng.range(28, 64),
        alpha: nearRng.range(0.1, 0.2),
        phase: nearRng.range(0, 6.28),
      });
    }
    /** How far the pool's current has carried the water, in world units; each layer scales it by depth. */
    this.carriedX = 0;
    this.carriedY = 0;
  }

  /**
   * Let the current around the camera carry both layers.
   * @param {number} dx world units the water moved since the last frame
   * @param {number} dy
   */
  carry(dx, dy) {
    this.carriedX = wrapCoord(this.carriedX + dx, this.width);
    this.carriedY = wrapCoord(this.carriedY + dy, this.height);
  }

  /**
   * Out-of-focus debris near the lens, drawn over everything in the pool.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} dpr
   * @param {number} time
   */
  drawNear(ctx, camera, width, height, dpr, time) {
    this.drawLayer(ctx, this.near, NEAR_PARALLAX, camera, width, height, dpr, time);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {Drifter[]} drifters
   * @param {number} parallax
   * @param {Camera} camera
   * @param {number} width
   * @param {number} height
   * @param {number} dpr
   * @param {number} time
   */
  drawLayer(ctx, drifters, parallax, camera, width, height, dpr, time) {
    // The layer wraps at the stage's period scaled by its parallax, so it stays continuous when the
    // camera wraps around the pool.
    const W = this.width * parallax;
    const H = this.height * parallax;
    const camX = wrapCoord(camera.x * parallax, W);
    const camY = wrapCoord(camera.y * parallax, H);
    const scale = camera.zoom / 2.4;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    for (const d of drifters) {
      const x = wrapCoord(d.x + d.vx * time + this.carriedX * parallax + Math.sin(time * 0.2 + d.phase) * 8, W);
      const y = wrapCoord(d.y + d.vy * time + this.carriedY * parallax + Math.cos(time * 0.17 + d.phase) * 8, H);
      const sx = width / 2 + wrapDelta(x - camX, W) * camera.zoom;
      const sy = height / 2 + wrapDelta(y - camY, H) * camera.zoom;
      const r = d.size * scale;
      if (sx < -r || sx > width + r || sy < -r || sy > height + r) continue;
      ctx.globalAlpha = d.alpha;
      ctx.drawImage(d.sprite, sx - r, sy - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}

/** An out-of-focus bubble: a soft bright rim, a faint body and a highlight up and to the left. */
function bubbleSprite() {
  const size = SPRITE * 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const c = size / 2;
  const rim = ctx.createRadialGradient(c, c, c * 0.55, c, c, c);
  rim.addColorStop(0, "rgba(220, 240, 255, 0.08)");
  rim.addColorStop(0.8, "rgba(225, 245, 255, 0.5)");
  rim.addColorStop(0.92, "rgba(235, 250, 255, 0.85)");
  rim.addColorStop(1, "rgba(235, 250, 255, 0)");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  const shine = ctx.createRadialGradient(c * 0.68, c * 0.62, 0, c * 0.68, c * 0.62, c * 0.3);
  shine.addColorStop(0, "rgba(255, 255, 255, 0.9)");
  shine.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** A soft, pale speck of debris. */
function speckSprite() {
  const canvas = document.createElement("canvas");
  canvas.width = SPRITE;
  canvas.height = SPRITE;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const g = ctx.createRadialGradient(SPRITE / 2, SPRITE / 2, 0, SPRITE / 2, SPRITE / 2, SPRITE / 2);
  g.addColorStop(0, "rgba(225, 245, 235, 1)");
  g.addColorStop(0.45, "rgba(205, 235, 225, 0.55)");
  g.addColorStop(1, "rgba(205, 235, 225, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SPRITE, SPRITE);
  return canvas;
}
