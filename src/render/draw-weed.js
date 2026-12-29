// @ts-check
// The weed bed's strands (habitats.js): fronds rising from their holdfasts to the play plane, among the
// cells, so they are drawn sharp at every step. Everything is placed by hashing the pool's tiles, so it is the
// same every time and costs nothing to keep. The pool's ground, far below, is `src/render/3d/ground-view.js`.
// Reads the stage; never writes it.

import { HABITAT } from "../core/stages/habitats.js";
import { hash01 } from "./procedural.js";

/** @typedef {import("../core/stages/terrain.js").Terrain} Terrain */

const TAU = Math.PI * 2;
/** Side of the bed's tiles, in world units: divides the pool's 2700 by 1800 exactly, so the bed wraps
 * without a seam. */
const TILE = 45;
/** Segments along a weed frond: enough that its curl reads as a curve. */
export const FROND_SEGMENTS = 16;

/**
 * Trace one edge of a ribbon kept as [lx, ly, rx, ry] per point, smoothly through the midpoints between
 * its points: forwards along the left edge (offset 0) from a fresh start, or backwards along the right
 * (offset 2) carrying on the path.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Float64Array} sides
 * @param {number} offset 0 for the left edge, 2 for the right
 * @param {number} last index of the last point
 * @param {boolean} forwards
 */
function smoothThrough(ctx, sides, offset, last, forwards) {
  const at = (/** @type {number} */ k) => (forwards ? k : last - k) * 4 + offset;
  const a = at(0);
  if (forwards) ctx.moveTo(sides[a], sides[a + 1]);
  else ctx.lineTo(sides[a], sides[a + 1]);
  for (let k = 1; k < last; k++) {
    const p = at(k);
    const q = at(k + 1);
    ctx.quadraticCurveTo(sides[p], sides[p + 1], (sides[p] + sides[q]) / 2, (sides[p + 1] + sides[q + 1]) / 2);
  }
  const z = at(last);
  ctx.lineTo(sides[z], sides[z + 1]);
}
/**
 * A frond of weed as it streams this moment: its midline's points from the holdfast out (`FROND_SEGMENTS`
 * segments; stiff at the holdfast and loose at the tip, curling, the sway travelling up it) and its edges
 * either side, a narrow stipe broadest about a third of the way up, then a long taper, the edge ruffled.
 * Shared by both backends, so a frond is the same in either.
 * @param {number} x holdfast
 * @param {number} y
 * @param {number} heading
 * @param {number} len
 * @param {number} phase
 * @param {number} width at its broadest
 * @param {number} curl how far it curls by its tip, radians (signed)
 * @param {number} time seconds
 * @param {Float64Array} pts filled with the midline, (x, y) pairs
 * @param {Float64Array} sides filled with the edges, [lx, ly, rx, ry] per point
 */
export function frondShape(x, y, heading, len, phase, width, curl, time, pts, sides) {
  const SEG = FROND_SEGMENTS;
  let px = x;
  let py = y;
  pts[0] = px;
  pts[1] = py;
  // Long fronds sway slower and wider than short tufts.
  const loose = Math.min(1, len / 80);
  for (let k = 1; k <= SEG; k++) {
    const u = k / SEG;
    const sway = (0.25 + 0.45 * loose) * u * u * Math.sin(time * (0.9 - 0.4 * loose) + phase - u * 3.2);
    const a = heading + curl * Math.pow(u, 1.5) + sway + 0.18 * Math.sin(phase * 3 + u * 5);
    px += Math.cos(a) * (len / SEG);
    py += Math.sin(a) * (len / SEG);
    pts[k * 2] = px;
    pts[k * 2 + 1] = py;
  }
  for (let k = 0; k <= SEG; k++) {
    const k0 = Math.max(0, k - 1);
    const k1 = Math.min(SEG, k + 1);
    const tx = pts[k1 * 2] - pts[k0 * 2];
    const ty = pts[k1 * 2 + 1] - pts[k0 * 2 + 1];
    const tl = Math.hypot(tx, ty) || 1;
    const u = k / SEG;
    const profile = (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.5) * 0.5)) * (1 - Math.pow(u, 1.4));
    const ruffle = 1 + 0.14 * Math.sin(u * 17 + phase * 5 + time * 1.3) * u;
    const half = (width / 2) * profile * ruffle;
    sides[k * 4] = pts[k * 2] - (ty / tl) * half;
    sides[k * 4 + 1] = pts[k * 2 + 1] + (tx / tl) * half;
    sides[k * 4 + 2] = pts[k * 2] + (ty / tl) * half;
    sides[k * 4 + 3] = pts[k * 2 + 1] - (tx / tl) * half;
  }
}

export class WeedArt {
  /**
   * @param {string} seed the stage's seed
   */
  constructor(seed) {
    let s = 0;
    for (let k = 0; k < seed.length; k++) s = (Math.imul(s, 31) + seed.charCodeAt(k)) | 0;
    this.seed = s;
    /** Scratch for one weed frond's spine and its two edges. */
    this.strandPts = new Float64Array(2 * (FROND_SEGMENTS + 1));
    this.strandSides = new Float64Array(4 * (FROND_SEGMENTS + 1));
  }

  /**
   * Visit the weed bed's fronds and holdfasts that reach into the view, as both backends draw them: each
   * tile of the bed holds up to two tufts by its weight, each one to four fronds from one holdfast, fanned
   * about the water's stream and of very different lengths.
   * @param {Terrain} T
   * @param {{ sample: (x: number, y: number, out: Float64Array) => void }} water
   * @param {{ x: number, y: number }} camera
   * @param {number} halfW
   * @param {number} halfH
   * @param {Float64Array} scratch [vx, vy]
   * @param {(x: number, y: number, heading: number, len: number, phase: number, hue: number, width: number, curl: number, seed: number) => void} frond
   * @param {(x: number, y: number, hue: number, size: number, seed: number) => void} holdfast one in view
   */
  weeds(T, water, camera, halfW, halfH, scratch, frond, holdfast) {
    const H = T.habitats;
    const cols = Math.round(T.width / TILE);
    const rows = Math.round(T.height / TILE);
    // As far as the longest frond reaches, so none pops in at the edge of the view.
    const reach = 140;
    const tx0 = Math.floor((camera.x - halfW - reach) / TILE);
    const tx1 = Math.floor((camera.x + halfW + reach) / TILE);
    const ty0 = Math.floor((camera.y - halfH - reach) / TILE);
    const ty1 = Math.floor((camera.y + halfH + reach) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const weed = H.weight(HABITAT.weed, (tx + 0.5) * TILE, (ty + 0.5) * TILE);
        if (weed < 0.08) continue;
        const tile = (((ty % rows) + rows) % rows) * cols + (((tx % cols) + cols) % cols);
        const seed = this.seed ^ Math.imul(tile + 7, 0x165667b1);
        for (let j = 0; j < 2; j++) {
          if (hash01(seed, j * 16) > weed * 1.1 - j * 0.35) continue;
          const x = (tx + hash01(seed, j * 16 + 1)) * TILE;
          const y = (ty + hash01(seed, j * 16 + 2)) * TILE;
          if (T.rockGap(x, y) < 2) continue;
          // A tuft streams away with the water, swaying about it.
          water.sample(x, y, scratch);
          const speed = Math.hypot(scratch[0], scratch[1]);
          const base = speed > 0.3 ? Math.atan2(scratch[1], scratch[0]) : hash01(seed, j * 16 + 3) * TAU;
          const lean = Math.min(1, speed / 6);
          const heading = base * lean + hash01(seed, j * 16 + 3) * TAU * (1 - lean);
          // Mostly greens, with now and then an olive-brown tuft, as a real bed mixes kinds of weed.
          const hue = hash01(seed, j * 16 + 10) < 0.2 ? 42 + 14 * hash01(seed, j * 16 + 6) : 78 + 34 * hash01(seed, j * 16 + 6);
          // One to four fronds from one holdfast, fanned about the stream and of very different lengths:
          // many short tufts, now and then a long streamer.
          const fronds = 1 + Math.floor(hash01(seed, j * 16 + 8) * hash01(seed, j * 16 + 9) * 4.6);
          for (let f = 0; f < fronds; f++) {
            const fs = seed + j * 97 + f * 13;
            const u = hash01(fs, 1);
            const len = (12 + 105 * u * u * u) * (0.55 + 0.45 * weed);
            // A frond that cannot reach into the view is not drawn.
            if (Math.abs(x - camera.x) > halfW + len || Math.abs(y - camera.y) > halfH + len) continue;
            const fan = (f - (fronds - 1) / 2) * 0.7 + (hash01(fs, 2) - 0.5) * 0.5;
            const width = (1.3 + 1.6 * hash01(fs, 3)) * (0.8 + 0.4 * Math.min(1, len / 60));
            const curl = (hash01(fs, 4) - 0.5) * 3.6;
            frond(x, y, heading + fan, len, hash01(fs, 5) * TAU, hue + (hash01(fs, 6) - 0.5) * 10, width, curl, fs);
          }
          if (Math.abs(x - camera.x) < halfW + 4 && Math.abs(y - camera.y) < halfH + 4) holdfast(x, y, hue, 1.6 + 0.5 * fronds, seed + j);
        }
      }
    }
  }

  /**
   * The weed bed's strands, rising from their holdfasts to the play plane and streaming in the water:
   * drawn sharp at every tier, since the cells swim among them, and as thick as the drag the simulation
   * puts on big bodies there.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Terrain} T
   * @param {{ sample: (x: number, y: number, out: Float64Array) => void }} water
   * @param {{ x: number, y: number }} camera
   * @param {number} halfW
   * @param {number} halfH
   * @param {number} time seconds
   * @param {Float64Array} scratch [vx, vy]
   */
  drawWeed(ctx, T, water, camera, halfW, halfH, time, scratch) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.weeds(
      T,
      water,
      camera,
      halfW,
      halfH,
      scratch,
      (x, y, heading, len, phase, hue, width, curl, seed) => this.strand(ctx, x, y, heading, len, phase, hue, width, curl, time, seed),
      (x, y, hue, size, seed) => this.holdfast(ctx, x, y, hue, size, seed),
    );
    ctx.restore();
  }


  /**
   * One frond of weed: a ribbon swelling from a narrow stipe to its broadest a third of the way up and
   * tapering to the tip, its edge ruffled, curling as it streams, with a paler midrib and, on long fronds,
   * slender blades off alternate sides. The sway travels up the frond, stiff at the holdfast and loose at the tip.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x holdfast
   * @param {number} y
   * @param {number} heading
   * @param {number} len
   * @param {number} phase
   * @param {number} hue
   * @param {number} width at its broadest
   * @param {number} curl how far it curls by its tip, in radians (signed)
   * @param {number} time
   * @param {number} seed
   */
  strand(ctx, x, y, heading, len, phase, hue, width, curl, time, seed) {
    const SEG = FROND_SEGMENTS;
    const pts = this.strandPts;
    const sides = this.strandSides;
    frondShape(x, y, heading, len, phase, width, curl, time, pts, sides);
    // Blades off alternate sides of a long frond, drawn under the ribbon.
    if (len > 45) {
      ctx.fillStyle = `hsla(${hue + 6}, 40%, 34%, 0.7)`;
      ctx.beginPath();
      for (let k = 4; k < SEG - 1; k += 2) {
        if (hash01(seed, 300 + k) < 0.4) continue;
        const sx = pts[k * 2];
        const sy = pts[k * 2 + 1];
        const da = Math.atan2(pts[k * 2 + 3] - pts[k * 2 - 1], pts[k * 2 + 2] - pts[k * 2 - 2]);
        const side = (k >> 1) % 2 ? 1 : -1;
        const la = da + side * (0.45 + 0.3 * Math.sin(time * 0.8 + phase + k));
        const ll = width * (2.5 + 2.5 * hash01(seed, 310 + k)) * (1 - (k / SEG) * 0.5);
        const bw = width * 0.4;
        const ex = sx + Math.cos(la) * ll;
        const ey = sy + Math.sin(la) * ll;
        const mx = (sx + ex) / 2;
        const my = (sy + ey) / 2;
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(mx - Math.sin(la) * bw, my + Math.cos(la) * bw, ex, ey);
        ctx.quadraticCurveTo(mx + Math.sin(la) * bw, my - Math.cos(la) * bw, sx, sy);
      }
      ctx.fill();
    }
    // The ribbon, its edges smoothed through their midpoints so no corners show, then its paler midrib.
    ctx.fillStyle = `hsla(${hue}, 38%, 27%, 0.82)`;
    ctx.beginPath();
    smoothThrough(ctx, sides, 0, SEG, true);
    smoothThrough(ctx, sides, 2, SEG, false);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `hsla(${hue - 6}, 45%, 48%, 0.5)`;
    ctx.lineWidth = width * 0.16;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let k = 1; k < SEG - 1; k++) ctx.quadraticCurveTo(pts[k * 2], pts[k * 2 + 1], (pts[k * 2] + pts[k * 2 + 2]) / 2, (pts[k * 2 + 1] + pts[k * 2 + 3]) / 2);
    ctx.stroke();
  }

  /**
   * A tuft's holdfast gripping the floor: a few small knobs.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} hue
   * @param {number} size
   * @param {number} seed
   */
  holdfast(ctx, x, y, hue, size, seed) {
    ctx.fillStyle = `hsla(${hue + 10}, 28%, 19%, 0.65)`;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = hash01(seed, 320 + k) * TAU;
      const d = size * 0.45 * hash01(seed, 330 + k);
      const r = size * (0.22 + 0.2 * hash01(seed, 340 + k));
      ctx.moveTo(x + Math.cos(a) * d + r, y + Math.sin(a) * d);
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r, 0, TAU);
    }
    ctx.fill();
  }
}
