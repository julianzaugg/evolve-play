// @ts-check
// The Cell editor's handles, as Spore's: a chosen part shows one knob on a stem along the way it points, drawn
// round to turn the part and in or out to resize it; the body shows the joints of its spine, each pulled aside
// to bend it, the end ones out to lengthen it. Where they sit and what a pointer on them means (pure), and
// how they are drawn over the dish.

import { PART_SIZE, SPINE_JOINTS, TURN_MOST, angleAt, kindAt, partCount, partnerOf, sizeAt, turnAt } from "../../core/cell-layout.js";
import { facingOf, gripOf, nearGrip, seatOf } from "./creator-grips.js";

/** @typedef {import("./dish-view.js").DishView} DishView */
/** @typedef {import("../../core/phenotype.js").Phenotype} Phenotype */

/** How far out a part's knob sits, in body radii: from the membrane, and for each unit of the part's size. */
const KNOB_FROM = 0.34;
const KNOB_PER_SIZE = 0.52;
/** A part turned within this of straight out snaps to it (radians), and one sized within this of ordinary (share). */
const TURN_SNAP = 0.07;
const SIZE_SNAP = 0.05;

const GOLD = "#ffd75e";
const PALE = "rgba(255, 255, 255, 0.92)";
const INK = "rgba(8, 34, 52, 0.85)";
const RED = "#ff6f5e";

/** @param {number} a */
function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * The placed part drawn under a point in the dish, or -1: of those that overlap there, the one it is deepest in.
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} t
 * @param {number} seed
 * @param {number} x
 * @param {number} y
 */
export function partUnder(dish, p, layout, t, seed, x, y) {
  let best = -1;
  let bestD = 1;
  for (let k = 0; k < partCount(layout); k++) {
    const d = nearGrip(gripOf(dish, p, layout, k, t, seed), x, y);
    if (d < bestD) {
      best = k;
      bestD = d;
    }
  }
  return best;
}

/**
 * Where a placed part is rooted, and where its knob is, in the dish's CSS pixels.
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} k
 * @param {number} t seconds
 * @param {number} seed
 * @returns {{ base: [number, number], knob: [number, number], aim: number }} `aim` the way it points on screen
 */
export function partHandle(dish, p, layout, k, t, seed) {
  const a = angleAt(layout, k);
  const base = dish.rimPoint(p, a, t, seed, seatOf(layout, k));
  // Angles run the other way round the screen from the cell's own frame seen from above only in their sense
  // of up; the dish keeps them alike, so a turn adds straight on.
  const aim = facingOf(dish, p, layout, k, t, seed) + turnAt(layout, k);
  const reach = (KNOB_FROM + KNOB_PER_SIZE * sizeAt(layout, k)) * p.radius * dish.scale;
  return { base, knob: [base[0] + Math.cos(aim) * reach, base[1] + Math.sin(aim) * reach], aim };
}

/**
 * The size and turn a knob dragged to a point gives its part.
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} k
 * @param {number} t
 * @param {number} seed
 * @param {number} x
 * @param {number} y
 * @returns {{ size: number, turn: number, limit: number }} `limit` how far past what it can be the pointer pulls, 0 within it
 */
export function knobTo(dish, p, layout, k, t, seed, x, y) {
  const a = angleAt(layout, k);
  const base = dish.rimPoint(p, a, t, seed, seatOf(layout, k));
  const reach = Math.hypot(x - base[0], y - base[1]) / (p.radius * dish.scale);
  let size = (reach - KNOB_FROM) / KNOB_PER_SIZE;
  let turn = wrap(Math.atan2(y - base[1], x - base[0]) - facingOf(dish, p, layout, k, t, seed));
  const limit = Math.max(0, size - PART_SIZE.max, PART_SIZE.min - size, Math.abs(turn) - TURN_MOST);
  if (Math.abs(size - 1) < SIZE_SNAP) size = 1;
  if (Math.abs(turn) < TURN_SNAP) turn = 0;
  return { size, turn, limit };
}

/**
 * The spine joint nearest a point, within reach of it, or -1.
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {number} x
 * @param {number} y
 * @param {number} reach CSS pixels
 */
export function jointAt(dish, p, x, y, reach) {
  let best = -1;
  let bestD = reach;
  for (let j = 0; j < SPINE_JOINTS; j++) {
    const [jx, jy] = dish.jointPoint(p, j);
    const d = Math.hypot(jx - x, jy - y);
    if (d < bestD) {
      best = j;
      bestD = d;
    }
  }
  return best;
}

/**
 * What the editor shows over the dish this frame.
 * @typedef {object} Marks
 * @property {number} hover the part under the pointer, or -1
 * @property {number} [lit] the kind whose copies all glow, as its tile is pointed at, or -1
 * @property {number} chosen the part whose handle shows, or -1
 * @property {boolean} holding whether the knob is held
 * @property {boolean} spine whether the spine's joints show
 * @property {number} joint the joint under the pointer or held, or -1
 * @property {number} axis 0..1 how strongly the body's middle line shows (while a part is held)
 * @property {{ x: number, y: number } | null} off where a part held clear of the cell is, about to come off
 */

/**
 * Draw the handles.
 * @param {CanvasRenderingContext2D} ctx in the dish's CSS pixels
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {Float32Array} layout
 * @param {number} t
 * @param {number} seed
 * @param {Marks} m
 */
export function drawHandles(ctx, dish, p, layout, t, seed, m) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  if (m.axis > 0) {
    const [nx, ny] = dish.toScreen(p.radius * p.aspect * 1.7, 0);
    const [tx, ty] = dish.toScreen(-p.radius * p.aspect * 1.7, 0);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * m.axis})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 8]);
    line(ctx, nx, ny, tx, ty);
    ctx.setLineDash([]);
  }
  if (m.spine) drawSpine(ctx, dish, p, m.joint);
  if (m.off) {
    ctx.strokeStyle = RED;
    ctx.lineWidth = 3;
    disc(ctx, m.off.x, m.off.y, 15);
    ctx.stroke();
    line(ctx, m.off.x - 6, m.off.y - 6, m.off.x + 6, m.off.y + 6);
    line(ctx, m.off.x + 6, m.off.y - 6, m.off.x - 6, m.off.y + 6);
  }
  // The part pointed at glows whole, its mirror more faintly; so does every copy of a kind whose tile is.
  for (let k = 0; k < partCount(layout); k++) {
    const own = k === m.hover;
    const twin = m.hover >= 0 && k === partnerOf(layout, m.hover);
    const kin = m.lit !== undefined && m.lit >= 0 && kindAt(layout, k) === m.lit;
    if (own || twin || kin) glow(ctx, gripOf(dish, p, layout, k, t, seed), kin ? `rgba(255, 215, 94, ${0.34 + 0.16 * pulse})` : `rgba(255, 255, 255, ${own ? 0.34 : 0.16})`);
  }
  if (m.chosen < 0) return;
  const partner = partnerOf(layout, m.chosen);
  if (partner >= 0) {
    const { base, knob } = partHandle(dish, p, layout, partner, t, seed);
    ctx.strokeStyle = "rgba(255, 246, 214, 0.55)";
    ctx.lineWidth = 2;
    line(ctx, base[0], base[1], knob[0], knob[1]);
    disc(ctx, knob[0], knob[1], 5);
    ctx.stroke();
  }
  const { base, knob, aim } = partHandle(dish, p, layout, m.chosen, t, seed);
  const reach = Math.hypot(knob[0] - base[0], knob[1] - base[1]);
  // The arc it turns along and the stem, inked underneath so they read on any colour, brightest while held.
  for (const [colour, extra] of /** @type {[string, number][]} */ ([
    ["rgba(8, 34, 52, 0.55)", 3],
    [m.holding ? GOLD : "rgba(255, 224, 130, 0.95)", 0],
  ])) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.5 + extra;
    ctx.beginPath();
    ctx.arc(base[0], base[1], reach, aim - 0.42, aim + 0.42);
    ctx.stroke();
    for (const side of [-1, 1]) {
      const e = aim + side * 0.42;
      const ex = base[0] + Math.cos(e) * reach;
      const ey = base[1] + Math.sin(e) * reach;
      const along = e + (side * Math.PI) / 2;
      line(ctx, ex, ey, ex - Math.cos(along - 0.6) * 7, ey - Math.sin(along - 0.6) * 7);
      line(ctx, ex, ey, ex - Math.cos(along + 0.6) * 7, ey - Math.sin(along + 0.6) * 7);
    }
    line(ctx, base[0], base[1], knob[0], knob[1]);
  }
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  disc(ctx, knob[0], knob[1], m.holding ? 11 : 9 + pulse * 1.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
  disc(ctx, knob[0] - 2.6, knob[1] - 2.8, 2.6);
  ctx.fill();
}

/**
 * The spine: a chain of pale joints along the body's middle, the end ones with an arrow the way they pull out.
 * @param {CanvasRenderingContext2D} ctx
 * @param {DishView} dish
 * @param {Phenotype} p
 * @param {number} lit
 */
function drawSpine(ctx, dish, p, lit) {
  const at = Array.from({ length: SPINE_JOINTS }, (_, j) => dish.jointPoint(p, j));
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  // As a smooth curve through the joints.
  ctx.moveTo(at[0][0], at[0][1]);
  for (let j = 0; j + 1 < at.length; j++) {
    const [x0, y0] = at[Math.max(0, j - 1)];
    const [x1, y1] = at[j];
    const [x2, y2] = at[j + 1];
    const [x3, y3] = at[Math.min(at.length - 1, j + 2)];
    ctx.bezierCurveTo(x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6, x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6, x2, y2);
  }
  ctx.stroke();
  at.forEach(([x, y], j) => {
    const end = j === 0 || j === SPINE_JOINTS - 1;
    const on = j === lit;
    if (end) {
      // Pull this way to draw the body out.
      const way = j === 0 ? -1 : 1;
      ctx.fillStyle = on ? GOLD : "rgba(255, 255, 255, 0.75)";
      ctx.beginPath();
      ctx.moveTo(x + way * 21, y);
      ctx.lineTo(x + way * 12, y - 6);
      ctx.lineTo(x + way * 12, y + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = on ? GOLD : PALE;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    disc(ctx, x, y, on ? 9 : 6.5);
    ctx.fill();
    ctx.stroke();
  });
}

/**
 * A soft light over a part, as wide as it is drawn.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import("./creator-grips.js").Grip} grip
 * @param {string} colour
 */
function glow(ctx, grip, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = grip.reach * 2;
  ctx.beginPath();
  grip.line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  // A lone point is drawn as a dot: a line of no length, its caps round.
  if (grip.line.length === 1) ctx.lineTo(grip.line[0][0] + 0.01, grip.line[0][1]);
  ctx.stroke();
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} r */
function disc(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** @param {CanvasRenderingContext2D} ctx @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}
