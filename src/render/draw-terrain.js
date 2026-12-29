// @ts-check
// Drawing the tide pool's rocks in 2D, with a biofilm rim that thins as it is grazed (in 3D, `RockView` draws them).
// Its vents are `src/render/3d/vent-view.js` and vent-bubbles.js. Reads the stage's terrain; never writes it.

import { wrapDelta } from "../core/spatial.js";
import { hash01 } from "./procedural.js";

/** @typedef {import("../core/stages/terrain.js").Terrain} Terrain */

const TAU = Math.PI * 2;

/** World units of rock edge per algal strand, and a strand's longest reach out from the stone. */
const STRAND_EVERY = 1.6;
const STRAND_LENGTH = 6.5;

/**
 * One circle's biofilm drawn as a plant: a mat at the stone's edge and strands of filamentous algae
 * growing out of it, as thick as the film left.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} k the circle
 * @param {number} x its centre, as drawn
 * @param {number} y
 * @param {number} R its radius
 * @param {number} film 0 (bare) to 1 (a full coat)
 * @param {number} time
 */
function drawAlgae(ctx, k, x, y, R, film, time) {
  // The mat: a dark green fringe hugging the stone, patchy as it is grazed.
  ctx.strokeStyle = `hsla(100, 40%, 22%, ${(0.15 + 0.45 * film).toFixed(3)})`;
  ctx.lineWidth = 0.8 + 1.4 * film;
  ctx.beginPath();
  ctx.arc(x, y, R + 0.5, 0, TAU);
  ctx.stroke();
  if (film < 0.02) return;
  const strands = Math.max(6, Math.round((TAU * R) / STRAND_EVERY));
  // Two passes, darker stems then lighter tips, each one path, so a circle costs two strokes a pass.
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? "hsla(98, 45%, 26%, 0.85)" : "hsla(84, 55%, 46%, 0.75)";
    ctx.lineWidth = pass === 0 ? 0.55 : 0.35;
    ctx.beginPath();
    for (let s = 0; s < strands; s++) {
      const h = k * 1009 + s;
      // A strand needs this much film to stand: grazing takes the needier ones first.
      if (hash01(h, 40) > film * 1.05) continue;
      const a = ((s + hash01(h, 41) * 0.8) / strands) * TAU;
      const len = STRAND_LENGTH * (0.45 + 0.55 * hash01(h, 42)) * (0.6 + 0.4 * film);
      // Swaying together a little, each in its own time.
      const sway = 0.35 * Math.sin(time * (0.9 + 0.5 * hash01(h, 43)) + hash01(h, 44) * TAU);
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const bx = x + cx * (R + 0.2);
      const by = y + cy * (R + 0.2);
      // Out from the stone, bending sideways (perpendicular -cy, cx) as it sways.
      const from = pass === 0 ? 0 : 0.55;
      const to = pass === 0 ? 0.65 : 1;
      for (let j = 0; j <= 4; j++) {
        const u = from + ((to - from) * j) / 4;
        const bend = sway * u * u * len + Math.sin(u * 7 + hash01(h, 45) * 6) * 0.35;
        const px = bx + cx * len * u - cy * bend;
        const py = by + cy * len * u + cx * bend;
        if (j === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      // A side branch on some strands.
      if (pass === 1 && hash01(h, 46) < 0.3) {
        const u = 0.7;
        const bend = sway * u * u * len;
        const px = bx + cx * len * u - cy * bend;
        const py = by + cy * len * u + cx * bend;
        const side = hash01(h, 47) < 0.5 ? 1 : -1;
        ctx.moveTo(px, py);
        ctx.lineTo(px + (cx - cy * side) * len * 0.25, py + (cy + cx * side) * len * 0.25);
      }
    }
    ctx.stroke();
  }
  // Beads at the tips of a few strands: reproductive cells, a paler green.
  ctx.fillStyle = "hsla(78, 60%, 58%, 0.8)";
  ctx.beginPath();
  for (let s = 0; s < strands; s++) {
    const h = k * 1009 + s;
    if (hash01(h, 40) > film * 1.05 || hash01(h, 48) > 0.18) continue;
    const a = ((s + hash01(h, 41) * 0.8) / strands) * TAU;
    const len = STRAND_LENGTH * (0.45 + 0.55 * hash01(h, 42)) * (0.6 + 0.4 * film);
    const sway = 0.35 * Math.sin(time * (0.9 + 0.5 * hash01(h, 43)) + hash01(h, 44) * TAU);
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const bend = sway * len + Math.sin(7 + hash01(h, 45) * 6) * 0.35;
    const px = x + cx * (R + 0.2 + len) - cy * bend;
    const py = y + cy * (R + 0.2 + len) + cx * bend;
    ctx.moveTo(px + 0.55, py);
    ctx.arc(px, py, 0.55, 0, TAU);
  }
  ctx.fill();
}

/**
 * Draw the rocks in world units (the context already carries the camera transform).
 * @param {CanvasRenderingContext2D} ctx
 * @param {Terrain} T
 * @param {{ x: number, y: number }} camera
 * @param {number} halfW half the view's width, in world units
 * @param {number} halfH
 * @param {number} time seconds, for the algae's sway
 */
export function drawRocks(ctx, T, camera, halfW, halfH, time) {
  const W = T.width;
  const H = T.height;
  /**
   * Where a world point is drawn (near the camera, across the wrap) and whether it is on screen.
   * @param {number} x
   * @param {number} y
   * @param {number} margin
   * @returns {[number, number, boolean]}
   */
  const place = (x, y, margin) => {
    const dx = wrapDelta(x - camera.x, W);
    const dy = wrapDelta(y - camera.y, H);
    return [camera.x + dx, camera.y + dy, Math.abs(dx) < halfW + margin && Math.abs(dy) < halfH + margin];
  };
  ctx.save();

  // Rocks: each blob is filled as one shape (its circles' union), so it reads as a single stone. Rims,
  // shadows and film are drawn under every fill, so only the blob's outer edge shows them.
  for (let b = 0; b < T.blobCount; b++) {
    const first = T.blobFirst[b];
    if (first === T.blobFirst[b + 1]) continue;
    const [bx, by, seen] = place(T.rockX[first], T.rockY[first], 120);
    if (!seen) continue;
    // Each circle placed beside the blob's first, across the wrap.
    /** @param {number} k */
    const at = (k) => [bx + wrapDelta(T.rockX[k] - T.rockX[first], W), by + wrapDelta(T.rockY[k] - T.rockY[first], H)];
    let extent = 0;
    for (let k = T.blobFirst[b]; k < T.blobFirst[b + 1]; k++) {
      const [x, y] = at(k);
      extent = Math.max(extent, Math.hypot(x - bx, y - by) + T.rockR[k]);
    }
    /** @param {number} grow */
    const outline = (grow) => {
      ctx.beginPath();
      for (let k = T.blobFirst[b]; k < T.blobFirst[b + 1]; k++) {
        const [x, y] = at(k);
        ctx.moveTo(x + T.rockR[k] + grow, y);
        ctx.arc(x, y, T.rockR[k] + grow, 0, TAU);
      }
    };
    // A soft shadow on the pool floor.
    ctx.save();
    ctx.translate(3, 5);
    outline(1);
    ctx.fillStyle = "rgba(4, 10, 10, 0.25)";
    ctx.fill();
    ctx.restore();
    // The biofilm: a low mat against the stone, and out of it filamentous algae, short wavy strands
    // swaying in the water, some branched, some tipped with a bead. Each strand has a fixed place and a
    // fixed share of the film it needs, so grazing thins them one by one to stubble and bare stone.
    for (let k = T.blobFirst[b]; k < T.blobFirst[b + 1]; k++) {
      const [x, y] = at(k);
      drawAlgae(ctx, k, x, y, T.rockR[k], T.film[k], time);
    }
    // The stone, lit from one side as a whole.
    const body = ctx.createRadialGradient(bx - extent * 0.35, by - extent * 0.4, extent * 0.1, bx, by, extent);
    body.addColorStop(0, "hsl(36, 15%, 39%)");
    body.addColorStop(1, "hsl(30, 18%, 21%)");
    outline(0);
    ctx.fillStyle = body;
    ctx.fill();
    // Fine grain of lighter and darker sediment, kept inside the stone.
    ctx.save();
    outline(0);
    ctx.clip();
    for (let k = T.blobFirst[b]; k < T.blobFirst[b + 1]; k++) {
      const [x, y] = at(k);
      const r = T.rockR[k];
      const specks = 14 + Math.round(r * 0.8);
      for (let n = 0; n < specks; n++) {
        const a = hash01(k * 131 + n, 4) * TAU;
        const d = Math.sqrt(hash01(k * 131 + n, 5)) * r;
        const light = hash01(k * 131 + n, 6) > 0.55;
        ctx.fillStyle = light ? "rgba(225, 210, 185, 0.14)" : "rgba(12, 9, 6, 0.2)";
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.3 + hash01(k * 131 + n, 7) * 0.9, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
