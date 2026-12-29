// @ts-check
// Food for the Cell stage, drawn as living microscopic algae and torn scraps of dead cells instead of
// dots. Each piece's look comes from its stable seed: which alga it is (weighted by how warm the pool
// is, since cyanobacteria like warm water and diatoms and desmids cold), how it is turned, and how it
// bobs. Shapes are rendered once into sprites at the current zoom's resolution and stamped per piece.

import { GUARD } from "../core/stages/staples.js";
import { Rng } from "../core/rng.js";
import { wrapDelta } from "../core/spatial.js";
import { FOOD_BODY, MAX_FOOD_BODY, meatRadius } from "../core/stages/food.js";
import { meets } from "../core/stages/depth.js";

/** @typedef {import("./camera.js").Camera} Camera */
/** @typedef {import("./water-flow.js").WaterFlow} WaterFlow */
/** @typedef {import("../core/stages/cell.js").CellStage["food"]} Food */
/** @typedef {(ctx: CanvasRenderingContext2D, rng: Rng) => void} Painter */

const TAU = Math.PI * 2;
/** Shapes drawn for each kind of alga. */
export const ALGA_VARIANTS = 4;
const VARIANTS = ALGA_VARIANTS;
/** Meat shapes per hue bucket, and hue buckets around the colour wheel. */
const SCRAPS = 4;
const HUE_BUCKETS = 12;
/** World units across an alga's sprite. */
const ALGA_SIZE = 12;
/** Algae are drawn this much larger than their painted size, to read well at the default zoom. */
export const ALGA_SCALE = 1.25;
/** Radius of an ordinary alga, which its sprite is painted for; specks and large algae scale from it. */
export const ALGA_RADIUS = 2.4;
/** Clear space, in world units, that every painting leaves inside its sprite's edge. */
const SPRITE_MARGIN = 0.4;
/** Algae larger than this are drawn as a clump of several cells. */
export const CLUMP_FROM = 4;
/** Below this many pixels across, food is drawn as plain dots. */
const DETAIL_PX = 7;
/** Seconds of stage time a new sprout takes to swell from a speck to its full size, so food grows in
 * where it sprouts rather than popping into view. */
const SPROUT_GROW = 4;
/** The share of its size a sprout starts at. */
export const SPROUT_START = 0.12;

/**
 * How far grown a sprout is, 0..1, eased so it swells quickly and settles.
 * @param {number} age seconds since it sprouted
 */
export function sproutGrowth(age) {
  const t = Math.max(0, Math.min(1, age / SPROUT_GROW));
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

/**
 * A stable pseudo-random number in [0, 1) from an integer seed and a salt: how food's pieces are varied, by
 * both backends (`FoodView` takes its turns and variants from it, so a piece looks the same in either).
 * @param {number} seed
 * @param {number} salt
 */
export function hash01(seed, salt) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/**
 * @param {number} h degrees
 * @param {number} s 0..1
 * @param {number} l 0..1
 * @param {number} [a]
 */
function hsl(h, s, l, a = 1) {
  return `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}% / ${a.toFixed(2)})`;
}

/**
 * A round cell with a cup-shaped chloroplast, the commonest green alga look.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} hue
 * @param {number} turn which way the cup opens
 */
function greenCell(ctx, x, y, r, hue, turn) {
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  body.addColorStop(0, hsl(hue, 0.45, 0.72, 0.95));
  body.addColorStop(1, hsl(hue, 0.5, 0.42, 0.92));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  // The chloroplast lines most of the wall, leaving a clear window on one side.
  ctx.strokeStyle = hsl(hue + 8, 0.6, 0.3, 0.75);
  ctx.lineWidth = r * 0.42;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.66, turn + 0.7, turn + TAU - 0.7);
  ctx.stroke();
  // Pyrenoid.
  ctx.fillStyle = hsl(hue - 20, 0.3, 0.82, 0.8);
  ctx.beginPath();
  ctx.arc(x + Math.cos(turn + Math.PI) * r * 0.25, y + Math.sin(turn + Math.PI) * r * 0.25, r * 0.18, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = hsl(hue, 0.5, 0.22, 0.55);
  ctx.lineWidth = Math.max(0.12, r * 0.09);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  // A glint of light on the wall.
  ctx.fillStyle = "rgba(255, 255, 240, 0.45)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.12, -0.6, 0, TAU);
  ctx.fill();
}

/** @type {Painter} Chlorella-like clusters of one to four round cells. */
function chlorella(ctx, rng) {
  const n = 1 + rng.int(0, 4);
  const hue = rng.range(95, 120);
  const r = n === 1 ? rng.range(2.4, 3) : rng.range(1.7, 2.2);
  const spin = rng.range(0, TAU);
  for (let k = 0; k < n; k++) {
    const a = spin + (k / n) * TAU;
    const d = n === 1 ? 0 : r * (n === 2 ? 0.95 : 1.1);
    greenCell(ctx, Math.cos(a) * d, Math.sin(a) * d, r * rng.range(0.9, 1.05), hue, rng.range(0, TAU));
  }
}

/** @type {Painter} A short cyanobacterial filament: beads in a soft sheath, with the odd pale heterocyst. */
function cyanobacteria(ctx, rng) {
  const n = 5 + rng.int(0, 4);
  const bead = rng.range(0.95, 1.15);
  const hue = rng.range(158, 178);
  /** @type {[number, number, boolean][]} */
  const beads = [];
  let a = rng.range(0, TAU);
  let x = 0;
  let y = 0;
  const heterocyst = rng.chance(0.6) ? 1 + rng.int(0, n - 2) : -1;
  for (let k = 0; k < n; k++) {
    beads.push([x, y, k === heterocyst]);
    a += rng.range(-0.35, 0.35);
    x += Math.cos(a) * bead * 1.85;
    y += Math.sin(a) * bead * 1.85;
  }
  // Centre the chain, and squeeze a long one (beads closer, as a filament coils) so its sheath fits
  // the sprite instead of being cut off square at the edge.
  const cx = (beads[0][0] + beads[n - 1][0]) / 2;
  const cy = (beads[0][1] + beads[n - 1][1]) / 2;
  let reach = 0;
  for (const [bx, by] of beads) reach = Math.max(reach, Math.hypot(bx - cx, by - cy));
  const room = ALGA_SIZE / 2 - SPRITE_MARGIN - bead * 1.6;
  if (reach > room) {
    const squeeze = room / reach;
    for (const b of beads) {
      b[0] = cx + (b[0] - cx) * squeeze;
      b[1] = cy + (b[1] - cy) * squeeze;
    }
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = hsl(hue, 0.35, 0.6, 0.22);
  ctx.lineWidth = bead * 3;
  ctx.beginPath();
  beads.forEach(([bx, by], k) => (k === 0 ? ctx.moveTo(bx - cx, by - cy) : ctx.lineTo(bx - cx, by - cy)));
  ctx.stroke();
  for (const [bx, by, special] of beads) {
    const r = special ? bead * 1.25 : bead;
    const g = ctx.createRadialGradient(bx - cx - r * 0.3, by - cy - r * 0.3, r * 0.1, bx - cx, by - cy, r);
    g.addColorStop(0, special ? hsl(70, 0.45, 0.78, 0.95) : hsl(hue, 0.45, 0.6, 0.95));
    g.addColorStop(1, special ? hsl(65, 0.4, 0.52, 0.95) : hsl(hue, 0.5, 0.32, 0.95));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx - cx, by - cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = hsl(hue, 0.5, 0.2, 0.5);
    ctx.lineWidth = 0.14;
    ctx.stroke();
  }
}

/**
 * A pointed boat-shaped outline along the x axis.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} half half the length
 * @param {number} w half the width
 */
function boat(ctx, half, w) {
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.bezierCurveTo(-half * 0.55, -w * 1.25, half * 0.55, -w * 1.25, half, 0);
  ctx.bezierCurveTo(half * 0.55, w * 1.25, -half * 0.55, w * 1.25, -half, 0);
  ctx.closePath();
}

/** @type {Painter} A pennate diatom: a glassy, ribbed, golden-brown boat with a central slit. */
function pennate(ctx, rng) {
  const half = rng.range(4.4, 5.4);
  const w = rng.range(1.2, 1.55);
  const hue = rng.range(36, 48);
  ctx.rotate(rng.range(0, TAU));
  boat(ctx, half, w);
  const g = ctx.createLinearGradient(0, -w, 0, w);
  g.addColorStop(0, hsl(hue, 0.45, 0.7, 0.9));
  g.addColorStop(0.5, hsl(hue, 0.5, 0.5, 0.85));
  g.addColorStop(1, hsl(hue, 0.45, 0.62, 0.9));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Two chloroplast plates along the sides.
  ctx.fillStyle = hsl(hue - 6, 0.55, 0.3, 0.55);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(0, side * w * 0.55, half * 0.72, w * 0.32, 0, 0, TAU);
    ctx.fill();
  }
  // Fine transverse ribs (striae) in the silica.
  ctx.strokeStyle = hsl(hue, 0.3, 0.88, 0.35);
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  for (let x = -half; x <= half; x += 0.55) {
    ctx.moveTo(x, -w * 1.3);
    ctx.lineTo(x, w * 1.3);
  }
  ctx.stroke();
  ctx.restore();
  // The raphe slit and its central nodule.
  ctx.strokeStyle = hsl(hue, 0.4, 0.25, 0.7);
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(-half * 0.85, 0);
  ctx.lineTo(-0.35, 0);
  ctx.moveTo(0.35, 0);
  ctx.lineTo(half * 0.85, 0);
  ctx.stroke();
  ctx.fillStyle = hsl(hue, 0.4, 0.3, 0.8);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.35, 0.25, 0, 0, TAU);
  ctx.fill();
  boat(ctx, half, w);
  ctx.strokeStyle = hsl(hue, 0.5, 0.88, 0.75);
  ctx.lineWidth = 0.2;
  ctx.stroke();
}

/** @type {Painter} A centric diatom: a glassy disc with radiating ribs and golden plastids. */
function centric(ctx, rng) {
  const r = rng.range(2.9, 3.6);
  const hue = rng.range(38, 50);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, hsl(hue, 0.4, 0.74, 0.9));
  g.addColorStop(1, hsl(hue, 0.45, 0.48, 0.88));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = hsl(hue, 0.3, 0.9, 0.35);
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  const ribs = 26 + rng.int(0, 10);
  for (let k = 0; k < ribs; k++) {
    const a = (k / ribs) * TAU;
    ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
    ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
  }
  ctx.stroke();
  ctx.strokeStyle = hsl(hue, 0.35, 0.85, 0.4);
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.3, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = hsl(hue - 5, 0.55, 0.32, 0.6);
  const plastids = 5 + rng.int(0, 5);
  for (let k = 0; k < plastids; k++) {
    const a = rng.range(0, TAU);
    const d = rng.range(0.35, 0.75) * r;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.16, r * 0.1, a, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = hsl(hue, 0.5, 0.9, 0.7);
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
}

/** @type {Painter} A desmid: a slender green crescent with a crystal-bearing vacuole at each tip. */
function desmid(ctx, rng) {
  const half = rng.range(4.4, 5.1);
  const bend = rng.range(1.4, 2.4);
  const w = rng.range(0.9, 1.2);
  const hue = rng.range(95, 115);
  ctx.rotate(rng.range(0, TAU));
  // Centre the crescent between its tips (y 0) and its belly (y about bend).
  ctx.translate(0, -bend * 0.5);
  // Outer and inner arcs of the crescent.
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.quadraticCurveTo(0, bend * 2 + w, half, 0);
  ctx.quadraticCurveTo(0, bend * 2 - w, -half, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, bend - w, 0, bend + w);
  g.addColorStop(0, hsl(hue, 0.55, 0.62, 0.92));
  g.addColorStop(1, hsl(hue, 0.55, 0.36, 0.92));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = hsl(hue, 0.5, 0.22, 0.5);
  ctx.lineWidth = 0.14;
  ctx.stroke();
  // A pale band where the two halves meet, and the ridged chloroplasts either side.
  ctx.strokeStyle = hsl(hue, 0.3, 0.82, 0.55);
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(0, bend - w * 0.5);
  ctx.lineTo(0, bend + w * 0.5);
  ctx.stroke();
  for (const side of [-1, 1]) {
    const tx = side * half * 0.86;
    const ty = bend * 0.3;
    ctx.fillStyle = "rgba(235, 250, 245, 0.75)";
    ctx.beginPath();
    ctx.arc(tx, ty, 0.42, 0, TAU);
    ctx.fill();
    ctx.fillStyle = hsl(50, 0.4, 0.4, 0.8);
    ctx.beginPath();
    ctx.arc(tx + side * 0.08, ty, 0.14, 0, TAU);
    ctx.fill();
  }
}

/** @type {Painter} Pediastrum: a flat star of cells, the outer ring with paired horns. */
function pediastrum(ctx, rng) {
  const hue = rng.range(90, 112);
  const ring = 7 + rng.int(0, 3);
  const r = 0.95;
  const R = 2.35;
  greenCell(ctx, 0, 0, r * 1.05, hue, rng.range(0, TAU));
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * TAU;
    const x = Math.cos(a) * R;
    const y = Math.sin(a) * R;
    // Two short horns pointing outwards.
    ctx.strokeStyle = hsl(hue, 0.45, 0.4, 0.85);
    ctx.lineWidth = 0.32;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const off of [-0.35, 0.35]) {
      ctx.moveTo(x + Math.cos(a + off) * r * 0.7, y + Math.sin(a + off) * r * 0.7);
      ctx.lineTo(x + Math.cos(a + off * 0.6) * r * 1.8, y + Math.sin(a + off * 0.6) * r * 1.8);
    }
    ctx.stroke();
    greenCell(ctx, x, y, r, hue, a + Math.PI);
  }
}

/** Kinds of alga, with how strongly warm and cold water favour each. */
const ALGAE = /** @type {const} */ ([
  { paint: chlorella, warm: 2.5, cold: 2.5, glow: 110 },
  { paint: cyanobacteria, warm: 3, cold: 0.4, glow: 165 },
  { paint: pennate, warm: 0.5, cold: 2.6, glow: 45 },
  { paint: centric, warm: 0.4, cold: 1.8, glow: 45 },
  { paint: desmid, warm: 0.6, cold: 1.6, glow: 105 },
  { paint: pediastrum, warm: 1.2, cold: 1, glow: 100 },
]);
/** The hue each kind of alga glows with, by kind (`FoodArt.kindOf`). */
export const ALGA_GLOW = Object.freeze(ALGAE.map((a) => a.glow));

/**
 * A faint glow of an alga's colour behind it, so food stands out from the water at a glance.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} hue
 */
function glow(ctx, hue) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ALGA_SIZE / 2);
  g.addColorStop(0, hsl(hue, 0.7, 0.65, 0.2));
  g.addColorStop(0.55, hsl(hue, 0.7, 0.6, 0.08));
  g.addColorStop(1, hsl(hue, 0.7, 0.6, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-ALGA_SIZE / 2, -ALGA_SIZE / 2, ALGA_SIZE, ALGA_SIZE);
}

/** World units across a jelly sprite at unit radius (the jelly's rim wobbles a little beyond 1). */
const JELLY_SPRITE = 2.4;

/**
 * The clear jelly a colonial alga's cells are held in, drawn at unit radius: a soft, slightly lumpy
 * disc tinted by its algae, brighter at the rim where light catches the surface.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Rng} rng
 * @param {number} hue
 */
function jelly(ctx, rng, hue) {
  const N = 28;
  const lumps = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)];
  ctx.beginPath();
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * TAU;
    const r = 1 + 0.035 * Math.sin(2 * a + lumps[0]) + 0.025 * Math.sin(3 * a + lumps[1]) + 0.02 * Math.sin(5 * a + lumps[2]);
    if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(-0.25, -0.3, 0.05, 0, 0, 1.05);
  g.addColorStop(0, hsl(hue, 0.35, 0.78, 0.1));
  g.addColorStop(0.75, hsl(hue, 0.4, 0.62, 0.14));
  g.addColorStop(1, hsl(hue, 0.45, 0.7, 0.26));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = hsl(hue, 0.4, 0.85, 0.4);
  ctx.lineWidth = 0.035;
  ctx.stroke();
  // A highlight where the light catches the jelly's dome.
  ctx.strokeStyle = "rgba(255, 255, 245, 0.28)";
  ctx.lineWidth = 0.05;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, 0.8, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
}

/**
 * A torn scrap of a dead cell: ragged membrane in the cell's own colour around pink, exposed cytoplasm.
 * Drawn at unit radius.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Rng} rng
 * @param {number} hue
 */
function scrap(ctx, rng, hue) {
  const N = 16;
  /** @type {[number, number][]} */
  const pts = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * TAU;
    // Torn edges: an uneven blob with a few sharp nicks.
    const r = rng.range(0.72, 1) * (rng.chance(0.2) ? 0.7 : 1);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * rng.range(0.7, 0.9)]);
  }
  ctx.beginPath();
  pts.forEach(([x, y], k) => (k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  const g = ctx.createRadialGradient(-0.2, -0.2, 0.05, 0, 0, 1);
  g.addColorStop(0, hsl(4, 0.62, 0.62, 0.95));
  g.addColorStop(0.6, hsl(8, 0.5, 0.46, 0.92));
  g.addColorStop(1, hsl(hue, 0.35, 0.35, 0.9));
  ctx.fillStyle = g;
  ctx.fill();
  // A strip of the dead cell's membrane still clinging to one side.
  const from = rng.int(0, N);
  const span = 5 + rng.int(0, 4);
  ctx.strokeStyle = hsl(hue, 0.45, 0.42, 0.9);
  ctx.lineWidth = 0.16;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let k = 0; k <= span; k++) {
    const [x, y] = pts[(from + k) % N];
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Spilt organelles.
  const specks = 3 + rng.int(0, 4);
  for (let k = 0; k < specks; k++) {
    ctx.fillStyle = k % 2 ? hsl(hue + 30, 0.4, 0.7, 0.75) : hsl(350, 0.45, 0.32, 0.7);
    ctx.beginPath();
    ctx.arc(rng.range(-0.45, 0.45), rng.range(-0.35, 0.35), rng.range(0.07, 0.15), 0, TAU);
    ctx.fill();
  }
}

export class FoodArt {
  /**
   * @param {string} seed the stage's seed
   * @param {number} temperature 0..1, which sets the mix of algae
   * @param {{ readable?: boolean }} [options] readable: sprites whose pixels will be read back (tests),
   *   kept in memory rather than on the graphics card
   */
  constructor(seed, temperature, options = {}) {
    this.seed = seed;
    this.readable = options.readable ?? false;
    // Cumulative weights for picking a kind of alga from a piece's seed.
    const weights = ALGAE.map((a) => a.warm * temperature + a.cold * (1 - temperature));
    const total = weights.reduce((x, y) => x + y, 0);
    let acc = 0;
    this.cumulative = weights.map((w) => (acc += w / total));
    /** Sprites by resolution: algae by kind and variant, scraps by hue bucket and shape. */
    /** @type {Map<number, HTMLCanvasElement[]>} */
    this.algae = new Map();
    /** @type {Map<number, HTMLCanvasElement[]>} */
    this.scraps = new Map();
    /** @type {Map<number, HTMLCanvasElement[]>} */
    this.jellies = new Map();
    this.scratch = new Float64Array(2);
  }

  /**
   * Render one sprite: `units` world units across at `ppu` pixels per unit, origin at its centre.
   * @param {number} units
   * @param {number} ppu
   * @param {(ctx: CanvasRenderingContext2D) => void} paint
   * @param {boolean} [readable] its pixels will be read back
   */
  static sprite(units, ppu, paint, readable = false) {
    const canvas = document.createElement("canvas");
    const px = Math.max(4, Math.ceil(units * ppu));
    canvas.width = px;
    canvas.height = px;
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d", { willReadFrequently: readable }));
    ctx.setTransform(px / units, 0, 0, px / units, px / 2, px / 2);
    paint(ctx);
    return canvas;
  }

  /** @param {number} ppu */
  algaeAt(ppu) {
    let set = this.algae.get(ppu);
    if (!set) {
      set = [];
      ALGAE.forEach((kind, k) => {
        for (let v = 0; v < VARIANTS; v++) {
          const rng = new Rng(`${this.seed}/alga/${k}/${v}`);
          set?.push(
            FoodArt.sprite(ALGA_SIZE, ppu * ALGA_SCALE, (ctx) => {
              glow(ctx, kind.glow);
              kind.paint(ctx, rng);
            }, this.readable),
          );
        }
      });
      this.algae.set(ppu, set);
    }
    return set;
  }

  /**
   * The jelly a large alga's cells are held in, tinted by the kind of alga, at unit radius.
   * @param {number} ppu
   * @param {number} kind
   */
  jellyAt(ppu, kind) {
    let set = this.jellies.get(ppu);
    if (!set) {
      set = new Array(ALGAE.length);
      this.jellies.set(ppu, set);
    }
    if (!set[kind]) {
      const rng = new Rng(`${this.seed}/jelly/${kind}`);
      // Sprites span JELLY_SPRITE units at unit radius; the largest clump is drawn about 8 units across.
      set[kind] = FoodArt.sprite(JELLY_SPRITE, ppu * 9, (ctx) => jelly(ctx, rng, ALGAE[kind].glow), this.readable);
    }
    return set[kind];
  }

  /**
   * @param {number} ppu
   * @param {number} bucket hue bucket
   * @param {number} shape
   */
  scrapAt(ppu, bucket, shape) {
    let set = this.scraps.get(ppu);
    if (!set) {
      set = new Array(HUE_BUCKETS * SCRAPS);
      this.scraps.set(ppu, set);
    }
    const k = bucket * SCRAPS + shape;
    if (!set[k]) {
      const rng = new Rng(`${this.seed}/scrap/${bucket}/${shape}`);
      // Sprites are two units across, so a scrap of radius one fills them.
      set[k] = FoodArt.sprite(2.2, ppu * 8, (ctx) => scrap(ctx, rng, (bucket / HUE_BUCKETS) * 360), this.readable);
    }
    return set[k];
  }

  /**
   * Draw every piece of food in view.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Food} food
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} dpr
   * @param {number} time seconds
   * @param {WaterFlow} water local stirring, which sways food as swimmers pass
   * @param {number} arenaW
   * @param {number} arenaH
   * @param {number} stageTime the simulation's time, interpolated, which new sprouts' ages count in
   * @param {number} [seenDepth] with depth layers on, the player's depth: only food that meets it is drawn; -1 for all
   */
  draw(ctx, food, camera, width, height, dpr, time, water, arenaW, arenaH, stageTime, seenDepth = -1) {
    const z = camera.zoom;
    const s = z * dpr;
    const ox = (width / 2 - camera.x * z) * dpr;
    const oy = (height / 2 - camera.y * z) * dpr;
    const halfW = width / z / 2 + MAX_FOOD_BODY;
    const halfH = height / z / 2 + MAX_FOOD_BODY;
    const detail = ALGA_SIZE * 0.5 * s >= DETAIL_PX;
    // Sprites are made at the next power of two above the screen resolution, so they stay crisp.
    const ppu = Math.pow(2, Math.min(5, Math.max(1, Math.ceil(Math.log2(s)))));
    const algae = detail ? this.algaeAt(ppu) : null;
    const out = this.scratch;
    /** Dots for food too small to show detail, batched by kind. */
    const dots = detail ? null : [new Path2D(), new Path2D()];
    for (let k = 0; k < food.count; k++) {
      if (seenDepth >= 0 && !meets(seenDepth, food.z[k])) continue;
      const x0 = camera.x + wrapDelta(food.x[k] - camera.x, arenaW);
      const y0 = camera.y + wrapDelta(food.y[k] - camera.y, arenaH);
      if (Math.abs(x0 - camera.x) > halfW || Math.abs(y0 - camera.y) > halfH) continue;
      const seed = food.seed[k];
      const meat = food.kind[k] === 1;
      // A new sprout swells from a speck and fades up.
      const grown = meat ? 1 : sproutGrowth(stageTime - food.born[k]);
      const grow = SPROUT_START + (1 - SPROUT_START) * grown;
      if (dots) {
        const r = (meat ? meatRadius(food.energy[k]) : food.r[k] > CLUMP_FROM ? food.r[k] * FOOD_BODY : food.r[k]) * grow;
        dots[meat ? 1 : 0].moveTo(x0 + r, y0);
        dots[meat ? 1 : 0].arc(x0, y0, r, 0, TAU);
        continue;
      }
      // A passing swimmer's wake nudges food aside; it settles back as the water calms.
      water.sample(x0, y0, out);
      const phase = hash01(seed, 1) * TAU;
      const x = x0 + Math.max(-3, Math.min(3, out[0] * 0.15)) + Math.sin(time * 0.7 + phase) * 0.35;
      const y = y0 + Math.max(-3, Math.min(3, out[1] * 0.15)) + Math.cos(time * 0.6 + phase) * 0.35;
      const angle = hash01(seed, 2) * TAU + time * (hash01(seed, 3) - 0.5) * 0.3;
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      if (meat) {
        // Scraps waste away as their energy decays: they shrink and fade.
        const fresh = Math.max(0, Math.min(1, food.energy[k] / (food.full[k] || 1)));
        const r = meatRadius(food.energy[k]);
        const bucket = Math.round((((food.tint[k] % 360) + 360) % 360) / (360 / HUE_BUCKETS)) % HUE_BUCKETS;
        const sprite = this.scrapAt(ppu, bucket, seed % SCRAPS);
        ctx.globalAlpha = 0.45 + 0.55 * fresh;
        ctx.setTransform(s * c * r, s * sn * r, -s * sn * r, s * c * r, s * x + ox, s * y + oy);
        ctx.drawImage(sprite, -1.1, -1.1, 2.2, 2.2);
      } else if (food.guard?.[k]) {
        const fresh = Math.max(0, Math.min(1, food.energy[k] / (food.full[k] || 1)));
        this.guarded(ctx, x0, y0, food.r[k] * grow, food.guard[k], fresh, hash01(seed, 2) * TAU, s, ox, oy, Math.min(1, grown * 2.5));
      } else if (food.swims[k]) {
        this.swimmer(ctx, x, y, food.heading[k], food.r[k] * grow, s, ox, oy, time, seed, Math.min(1, grown * 2.5));
      } else {
        const kind = this.kindOf(seed);
        const sprite = /** @type {HTMLCanvasElement[]} */ (algae)[kind * VARIANTS + (Math.floor(hash01(seed, 4) * VARIANTS) % VARIANTS)];
        ctx.globalAlpha = Math.min(1, grown * 2.5);
        const r = food.r[k] * grow;
        if (food.r[k] > CLUMP_FROM) {
          // A large alga is a colony of one kind of alga held in jelly: the jelly's edge is the body
          // other cells bump into (FOOD_BODY), and a few cells of that kind sit inside it.
          const body = r * FOOD_BODY;
          const jelly = this.jellyAt(ppu, kind);
          ctx.setTransform(s * c * body, s * sn * body, -s * sn * body, s * c * body, s * x + ox, s * y + oy);
          ctx.drawImage(jelly, -JELLY_SPRITE / 2, -JELLY_SPRITE / 2, JELLY_SPRITE, JELLY_SPRITE);
          // Cells eat it a mouthful at a time: its pieces go one by one, the jelly last.
          const fresh = Math.max(0, Math.min(1, food.energy[k] / (food.full[k] || 1)));
          const total = 4 + Math.floor(hash01(seed, 6) * 3);
          const pieces = Math.ceil(total * fresh);
          const off = body * 0.42;
          // Most paintings reach about 4.5 units from their centre; keep a piece's within the jelly.
          const scale = (body * 0.95 - off) / (4.5 * ALGA_SCALE);
          const size = ALGA_SIZE * ALGA_SCALE;
          for (let n = 0; n < pieces; n++) {
            const a = angle + (n / total) * TAU + hash01(seed, 7 + n) * 0.5;
            const piece = /** @type {HTMLCanvasElement[]} */ (algae)[kind * VARIANTS + (Math.floor(hash01(seed, 12 + n) * VARIANTS) % VARIANTS)];
            const turn = a + hash01(seed, 20 + n) * TAU;
            const pc = Math.cos(turn) * scale;
            const ps = Math.sin(turn) * scale;
            ctx.setTransform(s * pc, s * ps, -s * ps, s * pc, s * (x + Math.cos(a) * off) + ox, s * (y + Math.sin(a) * off) + oy);
            ctx.drawImage(piece, -size / 2, -size / 2, size, size);
          }
        } else {
          const scale = r / ALGA_RADIUS;
          ctx.setTransform(s * c * scale, s * sn * scale, -s * sn * scale, s * c * scale, s * x + ox, s * y + oy);
          const size = ALGA_SIZE * ALGA_SCALE;
          ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
        }
      }
    }
    ctx.globalAlpha = 1;
    camera.apply(ctx, dpr, width, height);
    if (dots) {
      ctx.fillStyle = "hsl(102 55% 52% / 0.9)";
      ctx.fill(dots[0]);
      ctx.fillStyle = "hsl(8 55% 46% / 0.9)";
      ctx.fill(dots[1]);
    }
  }

  /**
   * A guarded alga (`GUARD` in staples.js), plainly told from the ordinary ones: a ribbed amber shell with the
   * food inside, a crimson cluster in a violet haze, a raft of slime and flecks with green caught in it, or a brush of
   * yellow bacteria; emptied from the inside as it is eaten.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x world position
   * @param {number} y
   * @param {number} r its radius, as grown
   * @param {number} guard
   * @param {number} fresh what is left of it, 0..1
   * @param {number} turn radians
   * @param {number} s screen pixels per world unit
   * @param {number} ox screen offset of the world origin
   * @param {number} oy
   * @param {number} alpha
   */
  guarded(ctx, x, y, r, guard, fresh, turn, s, ox, oy, alpha) {
    const c = Math.cos(turn) * r * s;
    const n = Math.sin(turn) * r * s;
    ctx.setTransform(c, n, -n, c, s * x + ox, s * y + oy);
    ctx.globalAlpha = alpha;
    const disc = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {string} */ fill, spin = 0) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, spin, 0, TAU);
      ctx.fill();
    };
    if (guard === GUARD.shell) {
      disc(0, 0, 1.45, 1.45, "hsl(36 70% 62% / 0.85)");
      disc(0, 0, 0.85 * Math.sqrt(fresh), 0.85 * Math.sqrt(fresh), "hsl(96 60% 42%)");
      ctx.strokeStyle = "hsl(30 62% 38%)";
      ctx.lineWidth = 0.16;
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        ctx.moveTo(Math.cos(a) * 0.9, Math.sin(a) * 0.9);
        ctx.lineTo(Math.cos(a) * 1.4, Math.sin(a) * 1.4);
      }
      ctx.moveTo(1.45, 0);
      ctx.arc(0, 0, 1.45, 0, TAU);
      ctx.stroke();
    } else if (guard === GUARD.poison) {
      disc(0, 0, 1.7, 1.7, "hsl(292 55% 60% / 0.32)");
      for (let k = 0; k < Math.ceil(3 * fresh); k++) disc(Math.cos((k / 3) * TAU) * 0.7, Math.sin((k / 3) * TAU) * 0.7, 0.72, 0.42, "hsl(346 72% 46%)", (k / 3) * TAU);
    } else if (guard === GUARD.clump) {
      for (let k = 0; k < Math.ceil(5 * fresh); k++) disc(Math.cos(k * 1.26) * 0.8, Math.sin(k * 1.26) * 0.8, 0.85, 0.7, "hsl(48 28% 66% / 0.5)", k * 1.26);
      for (let k = 0; k < Math.ceil(4 * fresh); k++) disc(Math.cos(k * 1.7) * 0.45, Math.sin(k * 1.7) * 0.45, 0.28, 0.28, "hsl(92 62% 46%)");
      for (let k = 0; k < Math.ceil(9 * fresh); k++) disc(Math.cos(k * 2.4) * (0.5 + k * 0.1), Math.sin(k * 2.4) * (0.5 + k * 0.1), 0.13, 0.07, k % 2 ? "hsl(30 35% 32%)" : "hsl(44 40% 74%)", k);
    } else {
      ctx.strokeStyle = "hsl(48 85% 58%)";
      ctx.lineWidth = 0.28;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < Math.ceil(6 * fresh); k++) {
        const a = (k / 6) * TAU;
        ctx.moveTo(Math.cos(a) * 0.2, Math.sin(a) * 0.2);
        ctx.lineTo(Math.cos(a + 0.15) * 1.4, Math.sin(a + 0.15) * 1.4);
      }
      ctx.stroke();
    }
  }

  /**
   * A swimming alga: a green teardrop with a red eyespot, pulled along by two flagella that sweep in a
   * breaststroke from its front, as Chlamydomonas swims.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x world position
   * @param {number} y
   * @param {number} heading the way it swims
   * @param {number} r its radius, as grown
   * @param {number} s screen pixels per world unit (zoom times the device pixel ratio)
   * @param {number} ox screen offset of the world origin
   * @param {number} oy
   * @param {number} time seconds
   * @param {number} seed
   * @param {number} alpha
   */
  swimmer(ctx, x, y, heading, r, s, ox, oy, time, seed, alpha) {
    const c = Math.cos(heading);
    const sn = Math.sin(heading);
    // Its own frame: x forward along its heading, in units of its radius.
    ctx.setTransform(s * c * r, s * sn * r, -s * sn * r, s * c * r, s * x + ox, s * y + oy);
    ctx.globalAlpha = alpha;
    const stroke = Math.sin(time * 12 + hash01(seed, 9) * TAU);
    ctx.strokeStyle = "hsla(96, 40%, 30%, 0.8)";
    ctx.lineWidth = 0.16;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const side of [-1, 1]) {
      // From the front, out and sweeping back: a breaststroke.
      const sweep = 0.9 + 0.7 * stroke;
      ctx.moveTo(1, side * 0.2);
      ctx.quadraticCurveTo(1.9, side * (0.5 + 0.6 * sweep), 1.4 - sweep, side * (1.1 + 0.4 * sweep));
    }
    ctx.stroke();
    ctx.fillStyle = "hsl(104, 52%, 44%)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.1, 0.8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "hsla(80, 60%, 70%, 0.7)";
    ctx.beginPath();
    ctx.ellipse(-0.25, -0.2, 0.45, 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "hsl(6, 75%, 52%)";
    ctx.beginPath();
    ctx.arc(0.55, 0.35, 0.18, 0, TAU);
    ctx.fill();
  }

  /**
   * Which kind of alga a piece is, from its seed and the pool's temperature.
   * @param {number} seed
   */
  kindOf(seed) {
    const t = hash01(seed, 5);
    for (let k = 0; k < this.cumulative.length; k++) if (t < this.cumulative[k]) return k;
    return this.cumulative.length - 1;
  }
}
