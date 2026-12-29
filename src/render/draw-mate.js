// @ts-check
// The player's call for a mate, as Spore shows it: rings going out from the caller, the relative that answers ringed
// in rose with rings of its own, and an arrow at the edge of the view pointing the way while it is out of sight. As
// the two touch, a ring closes round them until the exchange is done. Render-only: reads the stage's courtship.

import { CALL_EVERY, COURT_SECONDS } from "../core/stages/courtship.js";

/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("./camera.js").Camera} Camera */

const ROSE = "255, 140, 178";
/** Width of the status panel on the left of the view, CSS pixels. */
const PANEL = 326;
/** How far a ring of the call travels, in body radii. */
const RING_REACH = 5;

/**
 * Rings spreading from a caller.
 * @param {CanvasRenderingContext2D} ctx in world units
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} t seconds since the call began
 * @param {number} zoom pixels per world unit
 */
function rings(ctx, x, y, r, t, zoom) {
  for (let k = 0; k < 2; k++) {
    const u = (((t - k * 0.35) % CALL_EVERY) + CALL_EVERY) % CALL_EVERY / CALL_EVERY;
    if (t < k * 0.35) continue;
    ctx.strokeStyle = `rgba(${ROSE}, ${(0.6 * (1 - u) ** 2).toFixed(3)})`;
    ctx.lineWidth = 2.5 / zoom;
    ctx.beginPath();
    ctx.arc(x, y, r * (1.3 + (RING_REACH - 1.3) * u), 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Draw the call.
 * @param {CanvasRenderingContext2D} ctx its transform in world units, as the cells are drawn
 * @param {CellStage} stage
 * @param {ArrayLike<number>} sx where each slot is drawn
 * @param {ArrayLike<number>} sy
 * @param {Camera} camera
 * @param {number} width CSS pixels
 * @param {number} height
 * @param {number} dpr
 */
export function drawCourtship(ctx, stage, sx, sy, camera, width, height, dpr) {
  const C = stage.courtship;
  const me = stage.playerSlot;
  const mate = stage.mateSlot;
  if (!C.calling || me < 0 || mate < 0) return;
  const A = stage.agents;
  const z = camera.zoom;
  const t = stage.time - C.since;
  ctx.save();
  ctx.lineCap = "round";
  rings(ctx, sx[me], sy[me], A.radius[me], t, z);
  rings(ctx, sx[mate], sy[mate], A.radius[mate], t + CALL_EVERY / 2, z);
  // The one that answered, told apart from its own look-alikes.
  ctx.strokeStyle = `rgba(${ROSE}, 0.9)`;
  ctx.lineWidth = 3 / z;
  ctx.beginPath();
  ctx.arc(sx[mate], sy[mate], A.adultRadius[mate] * 1.75, 0, Math.PI * 2);
  ctx.stroke();
  if (C.together > 0) {
    const cx = (sx[me] + sx[mate]) / 2;
    const cy = (sy[me] + sy[mate]) / 2;
    ctx.lineWidth = 6 / z;
    ctx.beginPath();
    ctx.arc(cx, cy, (A.adultRadius[me] + A.adultRadius[mate]) * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, C.together / COURT_SECONDS));
    ctx.stroke();
  }
  const [px, py] = camera.worldToScreen(sx[mate], sy[mate], width, height);
  const inset = 34;
  // Under the panel on the left it is out of sight too.
  const left = width > 760 ? PANEL : inset;
  if (px < left || py < inset || px > width - inset || py > height - inset) {
    // Out of view: an arrow round the player's own body, near enough to steer by, clear of the panels.
    const [mx, my] = camera.worldToScreen(sx[me], sy[me], width, height);
    const a = Math.atan2(py - my, px - mx);
    const out = Math.min(Math.min(width, height) * 0.34, A.adultRadius[me] * z * 2.4 + 60) + 5 * Math.sin(t * 5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(mx + Math.cos(a) * out, my + Math.sin(a) * out);
    ctx.rotate(a);
    ctx.fillStyle = `rgb(${ROSE})`;
    ctx.strokeStyle = "rgba(60, 10, 30, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-9, -13);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-9, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
