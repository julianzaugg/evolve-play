// @ts-check
// 2D camera: a world-space centre and a zoom level (screen pixels per world unit).
// Zoom is continuous so the stages can later be reached by zooming out (powers of ten).

/**
 * Cell stage zoom (screen pixels per world unit) that frames a body of the reference radius in a view whose
 * shorter side is CELL_VIEW_REFERENCE pixels. Close, as in Spore: the cell fills a good part of the screen and
 * most of what it can sense lies off screen, to be found by swimming.
 */
export const CELL_ZOOM = 8;
/** Shorter side of the view, in CSS pixels, at which CELL_ZOOM applies; other views scale with it. */
export const CELL_VIEW_REFERENCE = 800;
/** Radius of a typical single cell, in Cell stage units. */
export const CELL_REFERENCE_RADIUS = 9;
/**
 * How strongly the Cell stage camera pulls back as the player's body grows: 1 keeps a body the same size on
 * screen; less lets growth show while still opening up room around it. The default for `framingZoom`; the
 * game frames the player's body by its size tier at `TIER_FRAMING`.
 */
const FRAMING = 0.75;
/**
 * A lone cell is framed by its size tier at this strength: at 1, each new tier steps the camera out so the
 * cell is the same size on screen as when it entered the last one, and the world around it shrinks, as in
 * Spore. Within a tier the cell swells on screen as it grows.
 */
export const TIER_FRAMING = 1;

/**
 * The Cell stage zoom that frames the player's body, as in Spore: close in on a lone small cell, pulling
 * back as it grows, so a bigger body always has room around it.
 * The zoom scales with the view's shorter side, so a phone and a desktop show the same stretch of the pool.
 * @param {number} bodyRadius the player's body
 * @param {number} [viewW] viewport width in CSS pixels (defaults to the reference view)
 * @param {number} [viewH]
 * @param {number} [strength] how strongly the camera pulls back as the body grows (`FRAMING`, `TIER_FRAMING`)
 */
export function framingZoom(bodyRadius, viewW = CELL_VIEW_REFERENCE, viewH = CELL_VIEW_REFERENCE, strength = FRAMING) {
  const ratio = Math.min(1.25, CELL_REFERENCE_RADIUS / Math.max(1, bodyRadius));
  return CELL_ZOOM * Math.pow(ratio, strength) * (Math.min(viewW, viewH) / CELL_VIEW_REFERENCE);
}

/**
 * A lone cell is framed this much wider than `framingZoom` alone would: Spore's cell is about a twentieth
 * of the screen across, and at 1 ours was a tenth, so the player saw under one other cell at a time
 * (docs/log/2026-12-15-cell-stage-review.md).
 */
export const LONE_CELL_VIEW = 0.62;

/**
 * The Cell stage zoom for a lone cell, framed by its size tier, as in Spore: within a tier the cell
 * visibly swells on screen across generations, and reaching the next tier steps the camera out.
 * @param {number} adultRadius
 * @param {ReadonlyArray<{ from: number }>} tiers the size tiers (`SIZE_TIERS`)
 * @param {number} tier the cell's tier, an index into `tiers`
 * @param {number} [viewW]
 * @param {number} [viewH]
 */
export function loneCellZoom(adultRadius, tiers, tier, viewW = CELL_VIEW_REFERENCE, viewH = CELL_VIEW_REFERENCE) {
  return framingZoom(Math.max(adultRadius * 0.8, tiers[tier].from), viewW, viewH, TIER_FRAMING) * LONE_CELL_VIEW;
}

/**
 * How far past the edge of the player's senses the Cell stage camera may still show, as a multiple of the
 * sense radius: a little beyond what the cell can feel, so the world just past its reach stays a mystery.
 */
export const SENSE_VIEW_MARGIN = 1.3;

/**
 * The furthest the Cell stage camera may zoom out (the smallest zoom, in screen pixels per world unit):
 * the zoom at which the player's sense radius, times a margin, just fills the shorter half of the view.
 * You can only look as far as your body can sense, so sharper senses and bigger bodies see further.
 * @param {number} senseRadius the player's sense radius in world units
 * @param {number} viewW viewport width in CSS pixels
 * @param {number} viewH
 */
export function senseZoomLimit(senseRadius, viewW, viewH) {
  return Math.min(viewW, viewH) / 2 / (Math.max(1, senseRadius) * SENSE_VIEW_MARGIN);
}

export class Camera {
  /**
   * @param {{ minZoom?: number, maxZoom?: number }} [options]
   */
  constructor(options = {}) {
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
    this.minZoom = options.minZoom ?? 0.05;
    this.maxZoom = options.maxZoom ?? 20;
  }

  /**
   * @param {number} sx screen x in CSS pixels
   * @param {number} sy
   * @param {number} width viewport width in CSS pixels
   * @param {number} height
   * @returns {[number, number]}
   */
  screenToWorld(sx, sy, width, height) {
    return [this.x + (sx - width / 2) / this.zoom, this.y + (sy - height / 2) / this.zoom];
  }

  /**
   * @param {number} wx
   * @param {number} wy
   * @param {number} width
   * @param {number} height
   * @returns {[number, number]}
   */
  worldToScreen(wx, wy, width, height) {
    return [(wx - this.x) * this.zoom + width / 2, (wy - this.y) * this.zoom + height / 2];
  }

  /**
   * Zoom by a factor while keeping the world point under the cursor fixed.
   * @param {number} factor
   * @param {number} sx
   * @param {number} sy
   * @param {number} width
   * @param {number} height
   */
  zoomAt(factor, sx, sy, width, height) {
    const [wx, wy] = this.screenToWorld(sx, sy, width, height);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    const [ax, ay] = this.screenToWorld(sx, sy, width, height);
    this.x += wx - ax;
    this.y += wy - ay;
  }

  /**
   * @param {number} dx screen-space pan in CSS pixels
   * @param {number} dy
   */
  panBy(dx, dy) {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  /**
   * Set a context transform so subsequent drawing is in world units.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} dpr device pixel ratio of the canvas backing store
   * @param {number} width viewport width in CSS pixels
   * @param {number} height
   */
  apply(ctx, dpr, width, height) {
    const s = this.zoom * dpr;
    ctx.setTransform(s, 0, 0, s, (width / 2 - this.x * this.zoom) * dpr, (height / 2 - this.y * this.zoom) * dpr);
  }
}
