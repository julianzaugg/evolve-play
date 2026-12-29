// @ts-check
// The Cell stage's descent through Spore's depth layers (docs/design/cell-stage.md, "Depth layers and the
// descent"): each step of the player's line (its size tiers, Tissue and Body included) has its layer
// of water, and when the line reaches a new step the view sinks to it in about a second, or rises back on a
// step back. Render-side state only, read by both backends: the 3D depth stack below the play plane and the
// 2D veil and tint over it. Plain data and functions, no DOM and no three.js.

import { SIZE_TIERS } from "../core/stages/cell-parts.js";
import { TISSUE_TIER, tierOf } from "../core/stages/growth.js";
import { MEET_DEPTH, depthOfRadius } from "../core/stages/depth.js";
import { DEFAULT_PLANET } from "../core/planet.js";
import { waterColours } from "./water-look.js";
import { CELL_VIEW_REFERENCE, loneCellZoom } from "./camera.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {[number, number, number]} Rgb */

/**
 * One step's layer of water.
 * @typedef {object} DepthStep
 * @property {string} name
 * @property {Rgb} haze the water's colour: what the layers below fade into
 * @property {Rgb} light the backdrop's light, far below
 * @property {Rgb} shade the backdrop's dark shapes
 * @property {[number, number, number, number]} tint the water laid over the play plane's floor, [r, g, b, alpha]
 * @property {number} folds how much the water is crumpled into facets, 0 to 1: only among the specks
 * @property {number} patches how much of it glows in lit pools, 0 to 1
 * @property {number} ink how strong its dark wisps are, 0 to 1
 * @property {number} stains how strongly it is marbled, 0 to 1
 * @property {number} ground how much of the pool's ground is in sight, 0 (none: open depths) to 1 (it lies below in full)
 */

/**
 * What each step of the line is called and how its water stands, whatever its colours, as Spore's layers do: first crumpled
 * like glass seen through glass; then deep, with glowing pools of light; then pools and dark inky wisps; then marbled. The biggest lone cells still swim over nothing but
 * depth. The ground belongs to the end of the climb (the user, 2026-12-25): its first shoals show at the Tissue step, and
 * the Body step, the last before the line leaves the pool, is the sandy ground, as Spore's last layer is.
 */
const STILL = Object.freeze([
  { name: "Tiny", folds: 1, patches: 0.2, ink: 0, stains: 0, ground: 0 },
  { name: "Small", folds: 0, patches: 1, ink: 0.35, stains: 0, ground: 0 },
  { name: "Medium", folds: 0, patches: 0.85, ink: 1, stains: 0, ground: 0 },
  { name: "Large", folds: 0, patches: 0.7, ink: 0.6, stains: 0.3, ground: 0 },
  { name: "Tissue", folds: 0, patches: 0.7, ink: 0.2, stains: 1, ground: 0.42 },
  { name: "Body", folds: 0, patches: 0, ink: 0, stains: 0.25, ground: 1 },
]);

/**
 * The layers, one per step of the line, in the colours of a planet's sea and ground (`water-look.js`): tones of one sea,
 * so the water is quiet and the cells stand out, told apart by how light and how blue they are.
 * @param {import("./water-look.js").SeaLook} sea the look of the planet life begins on
 * @param {import("./water-look.js").Place} [place] the pool's water
 * @returns {readonly Readonly<DepthStep>[]}
 */
export function depthSteps(sea, place) {
  return Object.freeze(waterColours(sea, place).map((c, k) => Object.freeze({ ...STILL[k], ...c })));
}
/** The layers of a warm pool at home. Colours are 0..255 sRGB. */
export const DEPTH_STEPS = depthSteps(DEFAULT_PLANET.look);

/**
 * How much of the pool, top to bottom in world units, is in view at a step when its body is framed as the game frames
 * it. The water's own things (its folds, fine bubbles and sway) are sized by this, never by the zoom, so they stay
 * where they are as the player zooms, and change only as the line sinks to another step.
 * @param {number} step a whole step
 */
export function homeView(step) {
  const s = Math.max(0, Math.min(DEPTH_STEPS.length - 1, step));
  return CELL_VIEW_REFERENCE / loneCellZoom(SIZE_TIERS[s].from, SIZE_TIERS, s);
}

/** Seconds the view takes to sink one step: as long as the camera's pull-back takes to pull out (`PULL_OUT`). */
export const DESCENT_SECONDS = 1.4;

/**
 * The step of a body: its size tier. A giant, one cell past the single-cell limit, shares the Large layer;
 * only a tissue body reaches the Tissue and Body steps (`TISSUE_TIER`, `BODY_TIER`).
 * @param {CellStage} stage
 * @param {number} slot an agent slot
 */
export function stepOfSlot(stage, slot) {
  const tier = Math.min(DEPTH_STEPS.length - 1, tierOf(SIZE_TIERS, stage.agents.adultRadius[slot]));
  return stage.agents.cells[slot] > 1 ? tier : Math.min(TISSUE_TIER - 1, tier);
}

/**
 * The step of a lone cell's real depth, with depth layers on (see `src/core/stages/depth.js`): the deepest
 * size tier whose smallest body rests no deeper than it, so a line held shallow by its chloroplasts sees the
 * shallower water. A tissue body reaches the Tissue and Body steps.
 * @param {number} z
 */
export function stepOfDepth(z) {
  let step = 0;
  for (let t = 1; t < DEPTH_STEPS.length && t < SIZE_TIERS.length; t++) if (depthOfRadius(SIZE_TIERS[t].from) <= z + 1e-9) step = t;
  return step;
}

/**
 * The view's depth: the step of the player's line, eased so that each step down (or back up) takes
 * `DESCENT_SECONDS`, and the palette of the water there.
 */
export class Descent {
  /** @param {readonly Readonly<DepthStep>[]} [steps] the pool's layers */
  constructor(steps = DEPTH_STEPS) {
    this.steps = steps;
    /** The step the view is sinking towards. */
    this.target = 0;
    /** Where the view is, in steps, moving at a steady rate towards `target`. */
    this.at = 0;
    /** `at` eased within each step, so a descent starts and ends gently: what everything reads. */
    this.depth = 0;
    /** A step to stay at whatever the line's is, for play-testing the descent (`__evolve.depth`); null follows the line. */
    this.hold = /** @type {number | null} */ (null);
    /** The clock of the last update, seconds; NaN before the first, which arrives without a descent. */
    this.time = NaN;
    /** @type {DepthStep} the water at `depth`, mixed between its two steps */
    this.water = { name: "", haze: [0, 0, 0], light: [0, 0, 0], shade: [0, 0, 0], tint: [0, 0, 0, 0], folds: 0, patches: 0, ink: 0, stains: 0, ground: 0 };
    this.mix();
  }

  /**
   * `homeView` where the view is now, between two steps as it sinks.
   */
  home() {
    const base = Math.floor(this.depth);
    const from = homeView(base);
    return from * (homeView(base + 1) / from) ** (this.depth - base);
  }

  /**
   * Follow the player's line.
   * @param {CellStage} stage
   * @param {number} time seconds
   */
  follow(stage, time) {
    const slot = stage.playerSlot;
    // Between lives the view stays where it was.
    const step = slot < 0 ? this.target : stage.depthLayers ? stepOfDepth(stage.agents.z[slot]) : stepOfSlot(stage, slot);
    this.update(this.hold ?? step, time);
  }

  /**
   * Sink (or rise) towards a step.
   * @param {number} step
   * @param {number} time seconds
   */
  update(step, time) {
    this.target = Math.max(0, Math.min(DEPTH_STEPS.length - 1, step));
    if (Number.isNaN(this.time)) {
      this.at = this.target;
    } else {
      const move = Math.max(0, Math.min(0.25, time - this.time)) / DESCENT_SECONDS;
      this.at = this.at < this.target ? Math.min(this.target, this.at + move) : Math.max(this.target, this.at - move);
    }
    this.time = time;
    const base = Math.floor(this.at);
    const f = this.at - base;
    this.depth = base + f * f * (3 - 2 * f);
    this.mix();
  }

  /** Mix the water of the two steps either side of `depth`. */
  mix() {
    const base = Math.min(DEPTH_STEPS.length - 1, Math.floor(this.depth));
    const next = Math.min(DEPTH_STEPS.length - 1, base + 1);
    const f = this.depth - base;
    const a = this.steps[base];
    const b = this.steps[next];
    const w = this.water;
    w.name = f < 0.5 ? a.name : b.name;
    for (let c = 0; c < 3; c++) {
      w.haze[c] = a.haze[c] + (b.haze[c] - a.haze[c]) * f;
      w.light[c] = a.light[c] + (b.light[c] - a.light[c]) * f;
      w.shade[c] = a.shade[c] + (b.shade[c] - a.shade[c]) * f;
    }
    for (let c = 0; c < 4; c++) w.tint[c] = a.tint[c] + (b.tint[c] - a.tint[c]) * f;
    w.folds = a.folds + (b.folds - a.folds) * f;
    w.patches = a.patches + (b.patches - a.patches) * f;
    w.ink = a.ink + (b.ink - a.ink) * f;
    w.stains = a.stains + (b.stains - a.stains) * f;
    w.ground = a.ground + (b.ground - a.ground) * f;
  }
}

/**
 * The depth the play plane shows, with depth layers on: the player's (see `src/core/stages/depth.js`); -1
 * when every body and piece of food is drawn (layers off, or no player).
 * @param {CellStage} s
 */
export function seenDepth(s) {
  return s.depthLayers && s.playerSlot >= 0 ? s.agents.z[s.playerSlot] : -1;
}

/**
 * How far below the play plane a bigger body is drawn, with depth layers on: 0 just past the depth the
 * player's line meets, rising by 1 for each further `MEET_DEPTH` of water between them; -1 for a body the
 * line meets (drawn on the play plane) or one shallower (see `aboveSteps`).
 * @param {number} seen the player's depth (`seenDepth`)
 * @param {number} z the body's
 */
export function belowSteps(seen, z) {
  const d = z - seen;
  return d > MEET_DEPTH ? (d - MEET_DEPTH) / MEET_DEPTH : -1;
}

/**
 * How far the line has outgrown a smaller body, with depth layers on, in the same units as `belowSteps`:
 * life in the shallower water the line no longer meets, drawn sinking into the background below the play
 * plane, as Spore draws its earlier levels; -1 for a body met or deeper.
 * @param {number} seen
 * @param {number} z
 */
export function aboveSteps(seen, z) {
  const d = seen - z;
  return d > MEET_DEPTH ? (d - MEET_DEPTH) / MEET_DEPTH : -1;
}
