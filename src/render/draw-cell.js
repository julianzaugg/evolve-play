// @ts-check
// Single-celled organisms drawn from their phenotype, in the look of living protists under a
// microscope: a translucent, breathing membrane with a bright halo, a wall that is a soft pellicle or a
// plated theca depending on the wall gene, streaming cytoplasm with chloroplasts, food vacuoles,
// mitochondria and a nucleus, a contractile vacuole that fills and collapses, and parts (spines,
// flagella, cilia, eyespots, a mouth) placed where the genes put them. Render-only.

import { creaturePalette, css } from "./palette.js";
import { hash01, hsl } from "./procedural.js";
import { SPINE_FELT } from "../core/phenotype.js";
import { PART } from "../core/cell-kit.js";
import { FLAGELLA_PAIR_EDGE, eyeAngle, flagellumAngle } from "../core/cell-layout.js";
import { eyeLook, patchOf } from "./cell-look.js";
import { cellOutline, cellSoftness, outlineRadius } from "./cell-outline.js";

/** The outline's helpers moved to cell-outline.js (shared with the 3D renderer); re-exported for old callers. */
export { cellSoftness, outlineRadius };

/** Where flagella and eyes sat under the old placement genes: kept for organisms' organs and old callers. */
export { FLAGELLA_PAIR_EDGE, flagellumAngle };

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/** How big a cell's k-th copy of a kind is, and how far it is turned (an ordinary one, straight out, without a plan). */
const sizeOf = (/** @type {Phenotype} */ p, /** @type {number} */ kind, /** @type {number} */ k) => p.partSizes?.[kind]?.[k] ?? 1;
const turnOf = (/** @type {Phenotype} */ p, /** @type {number} */ kind, /** @type {number} */ k) => p.partTurns?.[kind]?.[k] ?? 0;

const TAU = Math.PI * 2;
/** Outline points at each level of detail. */
const POINTS = { full: 40, mid: 24, low: 14 };
/** Scratch outline, so drawing a cell allocates no arrays. */
const pts = new Float64Array(POINTS.full * 2);
/** Granular cytoplasm texture per canvas context. */
const grainCache = new WeakMap();

/**
 * @typedef {"full" | "mid" | "low"} CellDetail
 */

/**
 * How a cell is drawn.
 * @typedef {object} CellDrawOptions
 * @property {boolean} [face] draw eyespots and mouth (default true)
 * @property {"genes" | "out" | "none"} [flagella] where flagella beat from: where the genes put them
 *   (default), straight out ahead (a colony's rim cells, turned outwards), or not at all
 * @property {boolean} [round] draw the body round, as cells packed in a colony are (default false)
 * @property {number} [vx] the body's velocity in world units per second, to squash it as it swims
 * @property {number} [vy]
 * @property {number} [fed] 0..1 how full its stores are, which swells its food vacuoles
 * @property {number} [jetPulse] 0..1 how recently it jumped, which collapses its contractile vacuole
 * @property {number} [beat] phase of its flagella's beat, radians; a renderer advances it faster the
 *   harder the cell swims (defaults to a steady beat from `time`)
 * @property {number} [stroke] how wide its flagella and cilia sweep, 1 for cruising
 * @property {Float64Array} [contacts] pairs of (angle from the heading, distance to the contact plane) for
 *   bodies it is pressed against, which dent its membrane
 * @property {number} [contactCount]
 * @property {number} [bite] 0..1 how wide its mouth is open, as a hunter chomps (default 0)
 * @property {number} [dent] 0..1 how hard it flinches from a hit, denting its membrane (default 0)
 * @property {number} [dentAt] where the hit landed, radians from its facing
 * @property {number} [scale] how grown it is, as current over adult radius (default 1): a newborn is drawn
 *   smaller than the adult its phenotype describes
 * @property {number} [gaze] where its eyes look, radians from its facing (NaN, the default, glances about)
 * @property {"" | "happy" | "hurt" | "alarm" | "blink"} [mood] how its eyes read: content after a meal (a squint),
 *   smarting (pinned pupils), alarmed (wide open); "" for none
 * @property {number} [reachAt] where its pseudopods reach for prey it could swallow, radians from its
 *   facing (NaN, the default, for nothing to reach for)
 * @property {number} [reach] 0..1 how far they reach out, rising as that prey comes close
 * @property {number} [dartReady] 0..1 how many of its darts are loaded (default 1); spent ones show empty
 * @property {number} [toxinReady] 0..1 how charged its toxin vacuoles are (default 1)
 * @property {number} [grab] 0..1 how hard a tissue body's tentacles hold something (the 3D cell's, as the rest here)
 * @property {number} [holdX] where that lies in the body's own frame at its adult size, and its radius there
 * @property {number} [holdY]
 * @property {number} [holdR]
 * @property {number} [flex] 0..1 how hard its muscles bunch
 * @property {number} [surge] how hard it gathers and surges with its stroke (see `OutlinePose`)
 * @property {number} [yearn] 0..1 how far it stretches out to food before its mouth
 * @property {number} [gulp] 0..1 how far a mouthful has gone down, -1 for none
 * @property {number} [grip] how its whiskers are held: 1 closed round food, -1 spread wide (the 3D cell only)
 * @property {number} [ripple] how far its flanks ripple as it swims, in radii
 * @property {number} [bend] how far a body of many cells is bent round its turn, radians (the 3D cell's)
 * @property {number} [ball] 0..1 how far a body just become many cells is still a ball of a few (the 3D cell's)
 */

/**
 * The level of detail for a cell of a given on-screen radius.
 * @param {number} radiusPx
 * @returns {CellDetail}
 */
export function cellDetail(radiusPx) {
  return radiusPx < 7 ? "low" : radiusPx < 16 ? "mid" : "full";
}

/** @param {Phenotype} p */
function palette(p) {
  const c = creaturePalette(p);
  return { dark: css(c.limb), darker: css(c.outline), pattern: css(c.pattern), bone: css(c.bone) };
}

/**
 * A soft speckle texture for granular cytoplasm, made once per context.
 * @param {CanvasRenderingContext2D} ctx
 */
function grain(ctx) {
  let pattern = grainCache.get(ctx);
  if (pattern !== undefined) return pattern;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  for (let k = 0; k < 260; k++) {
    const x = hash01(k, 1) * size;
    const y = hash01(k, 2) * size;
    const light = hash01(k, 3) > 0.5;
    g.fillStyle = light ? "rgba(255, 255, 255, 0.5)" : "rgba(0, 20, 20, 0.5)";
    g.beginPath();
    g.arc(x, y, 0.5 + hash01(k, 4) * 1.1, 0, TAU);
    g.fill();
  }
  pattern = ctx.createPattern(canvas, "repeat");
  grainCache.set(ctx, pattern);
  return pattern;
}

/**
 * Trace the outline (scaled) as a smooth closed curve through the midpoints of the scratch points.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} n points
 * @param {number} scale
 */
function trace(ctx, n, scale) {
  ctx.beginPath();
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const j = (k + 1) % n;
    const mx = ((pts[i * 2] + pts[j * 2]) / 2) * scale;
    const my = ((pts[i * 2 + 1] + pts[j * 2 + 1]) / 2) * scale;
    if (k === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(pts[i * 2] * scale, pts[i * 2 + 1] * scale, mx, my);
  }
  ctx.closePath();
}

/**
 * The outline point nearest an angle from the nose, for attaching parts.
 * @param {number} a radians
 * @param {number} n
 * @returns {[number, number]}
 */
function rim(a, n) {
  const k = ((Math.round((a / TAU) * n) % n) + n) % n;
  return [pts[k * 2], pts[k * 2 + 1]];
}

/**
 * Draw a single-celled organism. Forward is the heading direction.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} x
 * @param {number} y
 * @param {number} heading radians
 * @param {number} time seconds
 * @param {number} seed per-organism decoration seed
 * @param {CellDetail | boolean} [detail] level of detail (true is "full", false is "low")
 * @param {CellDrawOptions} [options]
 */
export function drawCell(ctx, p, x, y, heading, time, seed, detail = "full", options = {}) {
  const lod = detail === true ? "full" : detail === false ? "low" : detail;
  const { face = true, flagella = "genes", round = false, fed = 0.5, jetPulse = 0, beat = time * 13, stroke = 1 } = options;
  const { bite = 0, scale = 1, dartReady = 1, toxinReady = 1 } = options;
  const col = palette(p);
  const r = p.radius;
  const aspect = round ? 1 : p.aspect;
  const headScale = round ? 1 : p.headRadius / p.radius;
  const n = POINTS[lod];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  if (scale !== 1) ctx.scale(scale, scale);

  // The membrane's outline (shared with the 3D renderer, see cell-outline.js).
  cellOutline(p, heading, time, seed, n, options, pts);

  // A bright phase-contrast halo just outside the membrane, as cells look under a microscope.
  if (lod !== "low") {
    trace(ctx, n, 1.04);
    ctx.strokeStyle = "rgba(225, 255, 245, 0.1)";
    ctx.lineWidth = r * 0.3;
    ctx.stroke();
  }

  if (lod !== "low") drawSpines(ctx, p, col, r, n);
  if (flagella !== "none" && p.flagellaCount > 0) drawFlagella(ctx, p, col, r, n, beat, stroke, seed, lod, flagella);
  if (lod === "full" && p.ciliaDensity > 0.08) drawCilia(ctx, p, col, r, n, beat, stroke);

  // Cytoplasm: a clear outer layer around a denser, coloured inner one; slightly see-through.
  const lightness = p.lightness;
  trace(ctx, n, 1);
  ctx.fillStyle = hsl(p.hue, p.saturation * 0.5, lightness + 0.22, 0.42);
  ctx.fill();
  trace(ctx, n, 0.86);
  const body = ctx.createRadialGradient(r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * aspect * 1.05);
  body.addColorStop(0, hsl(p.hue, p.saturation * 0.8, lightness + 0.18, 0.86));
  body.addColorStop(1, hsl(p.hue, p.saturation, lightness - 0.04, 0.84));
  ctx.fillStyle = body;
  ctx.fill();

  if (lod === "low") {
    trace(ctx, n, 1);
    ctx.strokeStyle = col.darker;
    ctx.lineWidth = Math.max(1, r * (0.08 + p.armour * 0.2));
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  trace(ctx, n, 1);
  ctx.clip();
  drawPattern(ctx, p, col, r, aspect, seed);
  if (lod === "full") {
    ctx.save();
    ctx.scale(r / 14, r / 14);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = /** @type {CanvasPattern} */ (grain(ctx));
    ctx.fillRect((-r * aspect * 1.3 * 14) / r, -1.3 * 14, (r * aspect * 2.6 * 14) / r, 2.6 * 14);
    ctx.restore();
    drawOrganelles(ctx, p, r, aspect, time, seed, fed);
  }
  if (p.photo > 0 || p.sunShield > 0) drawPigments(ctx, p, r, aspect, time, seed);
  if ((p.cells ?? 1) > 1) {
    drawTissue(ctx, p, r, aspect, seed);
    drawOrgans(ctx, p, r, n);
  } else {
    drawContractileVacuole(ctx, p, r, aspect, time, seed, jetPulse);
    drawNucleus(ctx, p, r, aspect, time, seed, lod);
  }
  ctx.restore();

  if (p.toxin > 0) drawToxicysts(ctx, p, n, r, aspect, time, seed, toxinReady);
  if (p.darts > 0) drawExtrusomes(ctx, p, n, dartReady);

  drawWall(ctx, p, col, r, n, lod);

  drawArms(ctx, p, r, n, time);
  if (face) {
    const mouths = mouthsOf(p);
    if (!mouths) drawMouth(ctx, p, col, r, r * aspect * headScale * 0.95, bite);
    for (const { a, size, turn } of mouths ?? []) {
      const [mx, my] = rim(a, n);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(Math.atan2(my, mx) + turn);
      ctx.scale(size, size);
      drawMouth(ctx, p, col, r, 0, bite);
      ctx.restore();
    }
    drawEyespots(ctx, p, r, aspect, n, time, seed, options.gaze ?? NaN, options.mood ?? "", col);
  }
  ctx.restore();
}

/**
 * Spines in a mirrored arc on both flanks: tapered, slightly swept-back silica needles set in sockets.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} n outline points
 */
function drawSpines(ctx, p, col, r, n) {
  const count = p.spineCount;
  if (count === 0) return;
  // Spines too stubby to be felt are blunt nubs, so only working spines look like weapons.
  const blunt = p.spines < SPINE_FELT;
  const tall = blunt ? r * 0.13 : r * (0.28 + p.spines * 0.5);
  const wide = r * (blunt ? 0.06 : 0.075);
  ctx.fillStyle = blunt ? "rgba(214, 224, 214, 0.5)" : "rgba(236, 244, 236, 0.82)";
  ctx.strokeStyle = col.darker;
  ctx.lineWidth = Math.max(0.3, r * 0.02);
  for (const { a, size, turn } of spinesOf(p)) {
    {
      const len = tall * size;
      const base = wide * (0.35 + 0.65 * size);
      const [px, py] = rim(a, n);
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      // Swept a little towards the tail, as needles trail in the water, and turned as the plan has it.
      const sweep = turn - 0.18 * Math.sign(ny || 1) * (nx > -0.95 ? 1 : 0);
      const tx = px + (nx * Math.cos(sweep) - ny * Math.sin(sweep)) * len;
      const ty = py + (nx * Math.sin(sweep) + ny * Math.cos(sweep)) * len;
      ctx.beginPath();
      ctx.moveTo(px - ny * base, py + nx * base);
      ctx.quadraticCurveTo(px + nx * len * 0.55 - ny * base * 0.4, py + ny * len * 0.55 + nx * base * 0.4, tx, ty);
      ctx.quadraticCurveTo(px + nx * len * 0.55 + ny * base * 0.4, py + ny * len * 0.55 - nx * base * 0.4, px + ny * base, py - nx * base);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

/**
 * Where each spine sits, how big it is and how it is turned: three to a spike, the middle one tallest, where the
 * body plan puts the spikes; for a body without a plan, along the old mirrored band.
 * @param {Phenotype} p
 * @returns {{ a: number, size: number, turn: number }[]}
 */
function spinesOf(p) {
  const spikes = p.partAngles?.[PART.spike];
  if (spikes) {
    return Array.from(spikes).flatMap((a, k) => {
      const size = sizeOf(p, PART.spike, k);
      const turn = turnOf(p, PART.spike, k);
      return [-0.2, 0, 0.2].map((d) => ({ a: a + d * Math.sqrt(size), size: d === 0 ? size * 1.15 : size * 0.6, turn: turn + d * 0.6 }));
    });
  }
  const perSide = Math.max(1, Math.round(p.spineCount / 2));
  const span = p.spineTo - p.spineFrom;
  /** @type {{ a: number, size: number, turn: number }[]} */
  const out = [];
  for (const side of [1, -1]) {
    for (let k = 0; k < perSide; k++) {
      const t = perSide === 1 ? 0.5 : k / (perSide - 1);
      const a = side * (p.spineFrom + span * (span > 3.1 ? (k + 0.5) / perSide : t));
      // A single spine on the axis would be drawn twice.
      if (side < 0 && Math.abs(Math.sin(a)) < 0.05) continue;
      out.push({ a, size: 1, turn: 0 });
    }
  }
  return out;
}

/**
 * Flagella: tapering whips from basal bodies, beating as waves that grow along their length. Where they
 * sit comes from the genes: trailing from the rear (pushers), on the flanks, or reaching ahead (pullers).
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} n
 * @param {number} beat phase of the beat, radians
 * @param {number} stroke how wide the waves sweep
 * @param {number} seed
 * @param {CellDetail} lod
 * @param {"genes" | "out"} where
 */
function drawFlagella(ctx, p, col, r, n, beat, stroke, seed, lod, where) {
  const count = p.flagellaCount;
  const long = r * (1.8 + p.swimThrust * 0.3);
  const segs = lod === "full" ? 16 : 8;
  const f = where === "out" ? 1 : p.flagellaAt;
  const thick = Math.max(0.6, r * 0.12);
  ctx.fillStyle = col.dark;
  for (let k = 0; k < count; k++) {
    const size = where === "out" ? 1 : sizeOf(p, PART.flagellum, k);
    const turn = where === "out" ? 0 : turnOf(p, PART.flagellum, k);
    const len = long * (0.35 + 0.65 * size);
    const width = thick * (0.4 + 0.6 * size);
    // Where the cell's layout puts it, else (an organism's organ) where the placement gene does.
    const a = where !== "out" && p.flagellaAngles ? p.flagellaAngles[k] : flagellumAngle(k, count, f);
    const front = where === "out" ? 1 : p.flagellaAngles ? 1 - Math.abs(a) / Math.PI : f;
    const [bx, by] = rim(a, n);
    // Pointing out from the membrane, swept towards the tail unless the flagellum pulls from the front.
    let dx = Math.cos(a);
    let dy = Math.sin(a);
    if (front < 0.85) {
      dx -= 0.8 * (1 - front);
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
    }
    if (turn !== 0) [dx, dy] = [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)];
    const nx = -dy;
    const ny = dx;
    const wavePhase = beat + k * 1.7 + hash01(seed, 20 + k) * 3;
    // A ribbon that tapers from the base to a fine tip.
    ctx.beginPath();
    for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q <= segs; q++) {
        const s = pass === 0 ? q : segs - q;
        const t = s / segs;
        const wave = Math.sin(wavePhase - t * 7) * r * 0.32 * stroke * t;
        const half = (width / 2) * (1 - t * 0.85) * (pass === 0 ? 1 : -1);
        const cx = bx + dx * t * len + nx * (wave + half);
        const cy = by + dy * t * len + ny * (wave + half);
        if (pass === 0 && q === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      }
    }
    ctx.closePath();
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Basal body.
    ctx.beginPath();
    ctx.arc(bx * 0.92, by * 0.92, Math.max(0.5, r * 0.06), 0, TAU);
    ctx.fill();
  }
}



/**
 * Cilia: a fine fringe beating in a metachronal wave, each hair with a stiff power stroke and a curled
 * recovery.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} n
 * @param {number} beat phase of the flagellar beat; cilia beat a little slower
 * @param {number} stroke how wide they sweep
 */
function drawCilia(ctx, p, col, r, n, beat, stroke) {
  // In patches where the body plan places them (without one, all round): combs or a fringe, as `patchOf` has them.
  const patch = patchOf(p);
  /** @type {number[]} */
  const angles = [];
  /** @type {number[]} */
  const grown = [];
  Array.from(p.partAngles?.[PART.cilia] ?? [0.8, -0.8, 2.3, -2.3]).forEach((centre, k) => {
    const size = sizeOf(p, PART.cilia, k);
    const wide = Math.sqrt(size);
    const n = Math.max(2, Math.round(patch.lashes * wide));
    for (let s = 0; s < n; s++) {
      angles.push(centre + patch.half * wide * ((2 * s + 1) / n - 1));
      grown.push(size);
    }
  });
  const count = angles.length;
  ctx.strokeStyle = col.dark;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(0.35, r * 0.035);
  ctx.beginPath();
  for (let s = 0; s < count; s++) {
    const a = angles[s];
    const len = r * patch.length * (grown[s] ?? 1);
    const [px, py] = rim(a, n);
    const swing = Math.sin(beat * 0.62 - s * 0.45);
    // Power stroke sweeps back hard and straight; the recovery curls forward slowly.
    const tilt = (swing > 0 ? swing * 0.7 : swing * 0.3) * Math.min(1.6, stroke);
    const curl = swing > 0 ? 0.05 : 0.35 * -swing;
    const da = a + tilt;
    const ex = px + Math.cos(da) * len;
    const ey = py + Math.sin(da) * len;
    const mx = px + Math.cos(da + curl) * len * 0.55;
    const my = py + Math.sin(da + curl) * len * 0.55;
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(mx, my, ex, ey);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} aspect
 * @param {number} seed
 */
function drawPattern(ctx, p, col, r, aspect, seed) {
  if (p.pattern === "none") return;
  ctx.fillStyle = col.pattern;
  ctx.globalAlpha = 0.4;
  if (p.pattern === "stripes") {
    const bands = Math.round(2 + p.patternScale * 5);
    const w = (r * aspect * 2) / (bands * 2);
    for (let b = 0; b < bands; b++) ctx.fillRect(-r * aspect + (b * 2 + 0.5) * w, -r * 1.2, w, r * 2.4);
  } else {
    const spots = Math.round(4 + p.patternScale * 10);
    for (let s = 0; s < spots; s++) {
      const a = hash01(seed, s + 100) * TAU;
      const d = Math.sqrt(hash01(seed, s + 200)) * r * 0.85;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d * aspect, Math.sin(a) * d, r * (0.08 + (1 - p.patternScale) * 0.12), 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Streaming cytoplasm: organelles carried slowly round a loop (cyclosis). Grazers are packed with
 * chloroplasts; hunters' food vacuoles are red-brown with digesting flesh.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} time
 * @param {number} seed
 * @param {number} fed
 */
function drawOrganelles(ctx, p, r, aspect, time, seed, fed) {
  const loopX = r * aspect * 0.52;
  const loopY = r * 0.42;
  const flow = time * 0.22 * (hash01(seed, 7) > 0.5 ? 1 : -1);
  /** @param {number} k @param {number} lane */
  const along = (k, lane) => {
    const a = hash01(seed, k) * TAU + flow;
    const inset = 0.55 + lane * 0.45;
    return [Math.cos(a) * loopX * inset, Math.sin(a) * loopY * inset, a];
  };
  // Chloroplasts in grazers.
  const plastids = Math.round(Math.max(0, 1 - p.diet * 2) * (5 + p.mass * 3));
  ctx.fillStyle = hsl(112, 0.62, 0.27, 0.8);
  for (let k = 0; k < plastids; k++) {
    const [ox, oy, a] = along(30 + k, hash01(seed, 60 + k));
    ctx.beginPath();
    ctx.ellipse(ox, oy, r * 0.13, r * 0.075, a + Math.PI / 2, 0, TAU);
    ctx.fill();
  }
  // Mitochondria: small rods.
  ctx.fillStyle = hsl(32, 0.35, 0.72, 0.5);
  for (let k = 0; k < 4; k++) {
    const [ox, oy, a] = along(80 + k, hash01(seed, 90 + k) * 0.8);
    ctx.beginPath();
    ctx.ellipse(ox, oy, r * 0.07, r * 0.03, a, 0, TAU);
    ctx.fill();
  }
  // Food vacuoles swell after meals.
  const vacuoles = Math.round(1 + fed * 2.5);
  const meat = p.diet > 0.5;
  for (let k = 0; k < vacuoles; k++) {
    const [ox, oy] = along(120 + k, hash01(seed, 130 + k) * 0.6);
    const size = r * (0.09 + 0.08 * fed) * (0.8 + hash01(seed, 140 + k) * 0.4);
    ctx.fillStyle = meat ? hsl(10, 0.4, 0.38, 0.55) : hsl(70, 0.35, 0.4, 0.5);
    ctx.beginPath();
    ctx.arc(ox, oy, size, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = Math.max(0.2, r * 0.02);
    ctx.stroke();
  }
}

/**
 * The contractile vacuole near the rear fills slowly with water and collapses in a moment. For a jet,
 * it is bigger and collapses as the cell jumps.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} time
 * @param {number} seed
 * @param {number} jetPulse
 */
function drawContractileVacuole(ctx, p, r, aspect, time, seed, jetPulse) {
  const cycle = (time * (0.3 + hash01(seed, 9) * 0.15) + hash01(seed, 8)) % 1;
  let fill = cycle < 0.85 ? cycle / 0.85 : (1 - cycle) / 0.15;
  if (p.jet > 0) fill = Math.min(fill, 1 - jetPulse);
  const big = 1 + p.jet * 1.2;
  const size = r * 0.13 * big * (0.25 + 0.75 * fill);
  const cx = -r * aspect * 0.6;
  const cy = r * 0.12;
  // Feeder canals radiate into it while it fills.
  ctx.strokeStyle = `rgba(225, 250, 255, ${(0.25 * fill).toFixed(3)})`;
  ctx.lineWidth = Math.max(0.2, r * 0.025);
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    ctx.moveTo(cx + Math.cos(a) * size, cy + Math.sin(a) * size);
    ctx.lineTo(cx + Math.cos(a) * size * 2.4, cy + Math.sin(a) * size * 2.4);
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(225, 250, 255, ${(0.35 + 0.25 * fill + 0.3 * jetPulse).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(cx, cy, size, 0, TAU);
  ctx.fill();
}

/**
 * The nucleus is a neutral slate grey whatever the cell's colour: violet is kept for toxin vacuoles, so a
 * violet dot always means toxin.
 */
const NUCLEUS_HUE = 205;

/**
 * The nucleus: a double envelope, a dark nucleolus and a few chromatin granules.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} time
 * @param {number} seed
 * @param {CellDetail} lod
 */
function drawNucleus(ctx, p, r, aspect, time, seed, lod) {
  const nx = -r * aspect * 0.15 + Math.sin(time * 0.3 + seed) * r * 0.03;
  const ny = r * 0.04 + Math.cos(time * 0.25 + seed) * r * 0.03;
  const rx = r * 0.3;
  const ry = r * 0.25;
  ctx.fillStyle = hsl(NUCLEUS_HUE, 0.1, 0.42, 0.5);
  ctx.beginPath();
  ctx.ellipse(nx, ny, rx, ry, 0.3, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = hsl(NUCLEUS_HUE, 0.12, 0.25, 0.55);
  ctx.lineWidth = Math.max(0.3, r * 0.03);
  ctx.stroke();
  if (lod === "full") {
    ctx.strokeStyle = hsl(NUCLEUS_HUE, 0.08, 0.75, 0.3);
    ctx.lineWidth = Math.max(0.2, r * 0.015);
    ctx.beginPath();
    ctx.ellipse(nx, ny, rx * 0.86, ry * 0.86, 0.3, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = hsl(NUCLEUS_HUE, 0.12, 0.2, 0.45);
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.arc(nx + (hash01(seed, 150 + k) - 0.5) * rx * 1.2, ny + (hash01(seed, 160 + k) - 0.5) * ry * 1.2, r * 0.025, 0, TAU);
      ctx.fill();
    }
  }
  ctx.fillStyle = hsl(NUCLEUS_HUE, 0.12, 0.18, 0.7);
  ctx.beginPath();
  ctx.arc(nx + rx * 0.15, ny - ry * 0.1, r * 0.085, 0, TAU);
  ctx.fill();
}

/** The turn between successive cells on a sunflower spiral, which packs them evenly at any count (radians). */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * A body of many cells: a cluster of them packed inside the one outline, each with its nucleus.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} seed
 */
function drawTissue(ctx, p, r, aspect, seed) {
  const count = Math.min(180, Math.round((p.cells ?? 1) * 0.3));
  const size = (r * 0.95) / Math.sqrt(count);
  for (let k = 0; k < count; k++) {
    // Soft, uneven and run together, with nuclei that show more than any wall, as living tissue does.
    const d = 0.94 * Math.sqrt((k + 0.5 + (hash01(seed, 300 + k) - 0.5) * 0.8) / count);
    const a = k * GOLDEN_ANGLE + seed + (hash01(seed, 500 + k) - 0.5) * (size / r) * 1.2;
    const x = Math.cos(a) * r * aspect * d;
    const y = Math.sin(a) * r * d;
    const own = 0.8 + 0.5 * hash01(seed, 200 + k);
    ctx.beginPath();
    ctx.ellipse(x, y, size * own * 1.15, size * own * 0.9, a, 0, TAU);
    ctx.fillStyle = hsl(p.hue, p.saturation, p.lightness + 0.01 + 0.09 * hash01(seed, 700 + k), 0.32);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.3 * own, size * 0.22 * own, a * 3, 0, TAU);
    ctx.fillStyle = hsl(NUCLEUS_HUE, 0.15, 0.24, 0.38);
    ctx.fill();
  }
}

/**
 * A tissue body's organs as the smallest real animals have them (a rotifer, a gastrotrich), pale and fine: strands
 * of muscle along the flanks and in hoops across, a gut from mouth to vent, and a small brain with its nerves.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} n outline points
 */
function drawOrgans(ctx, p, r, n) {
  const placed = (/** @type {number} */ kind) => Array.from(p.partAngles?.[kind] ?? [], (a, k) => ({ a, size: Math.sqrt(sizeOf(p, kind, k)) }));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const mouth = p.partAngles?.[PART.jaw][0] ?? p.partAngles?.[PART.filter][0];
  for (const { a, size } of placed(PART.gut)) {
    const [mx, my] = rim(mouth ?? a + Math.PI, n);
    const [vx, vy] = rim(a, n);
    /** How wide the gut is along its length: a round pharynx, a wide stomach, a short intestine. */
    const wide = (/** @type {number} */ t) => 0.03 + 0.075 * Math.exp(-(((t - 0.13) / 0.055) ** 2)) + (t > 0.2 && t < 0.72 ? 0.15 * Math.sin(((t - 0.2) / 0.52) * Math.PI) ** 0.7 : 0) + (t > 0.65 ? 0.03 : 0);
    ctx.fillStyle = "hsl(47 42% 40% / 0.75)";
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const u = 1 - t;
      const cx = u * u * mx * 0.8 - 0.9 * u * t * (mx * 0.8 + vx * 0.86) + t * t * vx * 0.86;
      const cy = u * u * my * 0.8 - 0.9 * u * t * (my * 0.8 + vy * 0.86) + t * t * vy * 0.86;
      ctx.beginPath();
      ctx.arc(cx, cy, r * size * wide(t), 0, TAU);
      ctx.fill();
    }
  }
  for (const { a, size } of placed(PART.muscle)) {
    // Hair-thin fibres, each one long cell with its nucleus on it: three lengthwise, seven hoops across.
    const hand = a < 0 ? -1 : 1;
    const whole = Math.abs(Math.sin(a)) < 0.15;
    const at = (/** @type {number} */ x) => rim(hand * Math.acos(Math.max(-0.95, Math.min(0.95, Math.cos(a) + x * size))), n);
    /** @type {[number, number][]} */
    const nuclei = [];
    ctx.strokeStyle = "hsl(70 45% 92% / 0.6)";
    ctx.lineWidth = r * 0.016 * size;
    ctx.beginPath();
    for (let f = 0; f < 3; f++) {
      const seat = Math.round(16 * (0.3 + 0.4 * ((f * 0.618 + 0.21) % 1)));
      for (let k = 0; k <= 16; k++) {
        const [x, y] = at((0.5 - k / 16) * 1.35);
        const out = 0.3 + 0.24 * f;
        if (k === 0) ctx.moveTo(x * 0.97, y * out);
        else ctx.lineTo(x * 0.97, y * out);
        if (k === seat) nuclei.push([x * 0.97, y * out]);
      }
    }
    for (let h = 3; h < 10; h++) {
      const [x, y] = at((h - 6) * 0.17 + 0.03 * Math.sin(h * 5.1));
      ctx.moveTo(x * 0.96, y * 0.96);
      ctx.lineTo(x * 0.96, whole ? -y * 0.96 : 0);
      nuclei.push([x * 0.96, y * 0.96 * (1 - (0.3 + 0.4 * ((h * 0.618 + 0.21) % 1)))]);
    }
    ctx.stroke();
    ctx.fillStyle = "hsl(215 30% 30% / 0.7)";
    for (const [x, y] of nuclei) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.02 * size, 0, TAU);
      ctx.fill();
    }
  }
  for (const { a, size } of placed(PART.nerve)) {
    const [x, y] = rim(a, n);
    ctx.strokeStyle = "hsl(50 80% 90% / 0.7)";
    ctx.lineWidth = r * 0.02 * size;
    ctx.beginPath();
    for (const [reach, f] of /** @type {const} */ ([[2.75, 0.72], [1.45, 0.93], [0.6, 0.93]])) {
      for (const hand of [1, -1]) {
        ctx.moveTo(x * 0.4, y * 0.4);
        for (let k = 1; k <= 8; k++) {
          const [tx, ty] = rim(a + hand * reach * (0.35 + 0.65 * (k / 8)), n);
          const out = 0.4 + (f - 0.4) * Math.min(1, k / 5);
          ctx.lineTo(tx * out, ty * out);
        }
      }
    }
    ctx.stroke();
    ctx.fillStyle = "hsl(50 75% 90%)";
    for (const side of [1, -1]) {
      ctx.beginPath();
      ctx.arc(x * 0.4 - Math.sin(a) * side * r * 0.055, y * 0.4 + Math.cos(a) * side * r * 0.055, r * 0.065 * size, 0, TAU);
      ctx.fill();
    }
  }
}

/**
 * What reaches out beyond the membrane besides spines and flagella: a stylet's needle, pseudopods' arms, and a tissue
 * body's tentacles.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} n outline points
 * @param {number} time
 */
function drawArms(ctx, p, r, n, time) {
  Array.from((p.pseudopods > 0 && p.partAngles?.[PART.pod]) || []).forEach((a, k) => {
    const size = Math.sqrt(sizeOf(p, PART.pod, k));
    const [x, y] = rim(a, n);
    const d = a + turnOf(p, PART.pod, k);
    const level = Math.max(1, p.partLevels?.[PART.pod] ?? 1);
    const len = r * (0.35 + 0.235 * level) * size * (0.86 + 0.14 * Math.sin(time * 0.9 + k * 2.1));
    const sway = Math.sin(time * 1.1 + k * 2.1) * r * 0.24;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x * 0.8, y * 0.8);
    ctx.quadraticCurveTo(x + Math.cos(d) * len * 0.5, y + Math.sin(d) * len * 0.5, x + Math.cos(d) * len - Math.sin(d) * sway, y + Math.sin(d) * len + Math.cos(d) * sway);
    ctx.strokeStyle = hsl(p.hue, p.saturation * 0.85, p.lightness + 0.08);
    ctx.lineWidth = r * (0.21 + 0.04 * level) * size;
    ctx.stroke();
  });
  Array.from(p.partAngles?.[PART.tentacle] ?? []).forEach((a, k) => {
    const size = sizeOf(p, PART.tentacle, k);
    const [x, y] = rim(a, n);
    ctx.lineCap = "round";
    for (const arm of [-1, 0, 1]) {
      const d = a + turnOf(p, PART.tentacle, k) + arm * 0.42;
      const len = r * (1.12 - 0.12 * Math.abs(arm)) * size;
      const sway = Math.sin(time * 1.1 + arm * 1.7 + k * 2.3) * r * 0.2;
      ctx.beginPath();
      ctx.moveTo(x * 0.95, y * 0.95);
      ctx.quadraticCurveTo(x + Math.cos(d) * len * 0.5 - Math.sin(d) * sway, y + Math.sin(d) * len * 0.5 + Math.cos(d) * sway, x + Math.cos(d) * len, y + Math.sin(d) * len);
      ctx.strokeStyle = hsl(p.hue, p.saturation * 0.6, p.lightness + 0.25);
      ctx.lineWidth = r * 0.075 * size;
      ctx.stroke();
    }
  });
  Array.from(p.partAngles?.[PART.stylet] ?? []).forEach((a, k) => {
    const size = sizeOf(p, PART.stylet, k);
    const [x, y] = rim(a, n);
    const d = a + turnOf(p, PART.stylet, k);
    const len = r * 1.05 * size;
    const w = r * 0.09 * size;
    ctx.beginPath();
    ctx.moveTo(x * 0.95 - Math.sin(d) * w, y * 0.95 + Math.cos(d) * w);
    ctx.lineTo(x + Math.cos(d) * len, y + Math.sin(d) * len);
    ctx.lineTo(x * 0.95 + Math.sin(d) * w, y * 0.95 - Math.cos(d) * w);
    ctx.closePath();
    ctx.fillStyle = "hsl(38 65% 72%)";
    ctx.fill();
    ctx.strokeStyle = "hsl(26 45% 30%)";
    ctx.lineWidth = Math.max(0.3, r * 0.025);
    ctx.stroke();
  });
}

/**
 * Dart organelles (extrusomes) docked just under the membrane, pointing out.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} n
 * @param {number} ready 0..1, share of its darts loaded
 */
function drawExtrusomes(ctx, p, n, ready) {
  // Trichocysts, as in Paramecium: spindle-shaped capsules docked under the membrane, tips out. Loaded
  // ones glow; fired ones lie empty until the cell reloads them, one by one.
  // Docked in each dart sac, fanned across its arc; a body without a plan, all round.
  const sacs = p.partAngles?.[PART.dart];
  /** @type {number[]} */
  const angles = [];
  if (sacs) {
    const per = Math.round(3 + p.darts * 4);
    for (const centre of sacs) for (let d = 0; d < per; d++) angles.push(centre + 0.42 * ((2 * d + 1) / per - 1));
  } else {
    const all = Math.round(6 + p.darts * 10);
    for (let d = 0; d < all; d++) angles.push(((d + 0.5) / all) * TAU);
  }
  const count = angles.length;
  const loaded = Math.round(ready * count);
  const w = Math.max(0.35, p.radius * 0.055);
  for (let d = 0; d < count; d++) {
    const k = ((Math.floor((angles[d] / TAU) * n) % n) + n) % n;
    const px = pts[k * 2];
    const py = pts[k * 2 + 1];
    const len = Math.hypot(px, py) || 1;
    const ux = px / len;
    const uy = py / len;
    const inner = len * 0.66;
    const outer = len * 0.92;
    const mid = (inner + outer) / 2;
    ctx.beginPath();
    ctx.moveTo(ux * inner, uy * inner);
    ctx.quadraticCurveTo(ux * mid - uy * w, uy * mid + ux * w, ux * outer, uy * outer);
    ctx.quadraticCurveTo(ux * mid + uy * w, uy * mid - ux * w, ux * inner, uy * inner);
    // Fire order goes round the cell, so a partly reloaded battery shows which have refilled.
    if (d < loaded) {
      ctx.fillStyle = "rgba(225, 250, 255, 0.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(140, 225, 255, 0.55)";
      ctx.lineWidth = w * 0.6;
      ctx.stroke();
    } else {
      ctx.strokeStyle = "rgba(200, 225, 235, 0.35)";
      ctx.lineWidth = w * 0.35;
      ctx.stroke();
    }
  }
}

/**
 * Working pigments, as organelles rather than body colour: green chloroplasts (as in Euglena) for a cell
 * that makes energy from light, orange carotenoid droplets and a red stigma near the front for one
 * shielded from harsh light. The body keeps its own colour.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} time
 * @param {number} seed
 */
function drawPigments(ctx, p, r, aspect, time, seed) {
  if (p.photo > 0) {
    const count = Math.round(4 + p.photo * 10);
    for (let k = 0; k < count; k++) {
      const a = hash01(seed, 50 + k) * TAU + time * 0.05;
      const d = Math.sqrt(hash01(seed, 70 + k)) * 0.62;
      const x = Math.cos(a) * r * aspect * d;
      const y = Math.sin(a) * r * d;
      const len = r * (0.13 + 0.05 * hash01(seed, 90 + k));
      const turn = hash01(seed, 110 + k) * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.ellipse(0, 0, len, len * 0.45, 0, 0, TAU);
      ctx.fillStyle = hsl(112, 0.62, 0.36, 0.85);
      ctx.fill();
      // Stacked thylakoids, a pale line along each chloroplast.
      ctx.strokeStyle = hsl(100, 0.6, 0.62, 0.6);
      ctx.lineWidth = Math.max(0.2, len * 0.14);
      ctx.beginPath();
      ctx.moveTo(-len * 0.6, 0);
      ctx.lineTo(len * 0.6, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (p.sunShield > 0) {
    const count = Math.round(2 + p.sunShield * 6);
    for (let k = 0; k < count; k++) {
      const a = hash01(seed, 130 + k) * TAU;
      const d = 0.25 + 0.45 * hash01(seed, 150 + k);
      const vr = r * (0.05 + 0.04 * hash01(seed, 170 + k));
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * aspect * d, Math.sin(a) * r * d, vr, 0, TAU);
      ctx.fillStyle = hsl(30, 0.92, 0.56, 0.9);
      ctx.fill();
    }
    // The stigma: a red eyespot of carotenoid near the front, as on Euglena.
    ctx.beginPath();
    ctx.arc(r * aspect * 0.5, -r * 0.18, r * (0.06 + 0.05 * p.sunShield), 0, TAU);
    ctx.fillStyle = hsl(4, 0.85, 0.5, 0.95);
    ctx.fill();
  }
}

/**
 * Toxicysts: dark violet vacuoles of toxin in a ring inside the membrane, pulsing when charged and dull
 * while the cell recharges after a release; a faint violet tinge in the cytoplasm around them.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} n outline points
 * @param {number} r
 * @param {number} aspect
 * @param {number} time
 * @param {number} seed
 * @param {number} ready 0..1
 */
function drawToxicysts(ctx, p, n, r, aspect, time, seed, ready) {
  ctx.save();
  trace(ctx, n, 1);
  ctx.clip();
  ctx.strokeStyle = hsl(285, 0.55, 0.6, 0.1 + 0.18 * p.toxin);
  ctx.lineWidth = r * 0.35;
  ctx.stroke();
  const count = 3 + Math.round(p.toxin * 4);
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.2 + hash01(seed, 9) * TAU);
  const glow = ready >= 1 ? 0.55 + 0.45 * pulse : 0.25 + 0.3 * ready;
  for (let v = 0; v < count; v++) {
    const a = (v / count) * TAU + hash01(seed, 30 + v) * 0.6;
    const vr = r * (0.09 + 0.06 * p.toxin) * (0.85 + 0.3 * hash01(seed, 40 + v));
    const x = Math.cos(a) * r * aspect * 0.6;
    const y = Math.sin(a) * r * 0.6;
    ctx.beginPath();
    ctx.arc(x, y, vr, 0, TAU);
    ctx.fillStyle = hsl(285, 0.65, 0.3, 0.45 + 0.4 * glow);
    ctx.fill();
    ctx.strokeStyle = hsl(290, 0.8, 0.72, 0.25 + 0.6 * glow);
    ctx.lineWidth = Math.max(0.25, vr * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The cell's wall, as protists' walls look: a soft pellicle, a firm ridged pellicle, or a rigid theca of
 * polygonal plates with a girdle groove, duller and more opaque.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} n
 * @param {CellDetail} lod
 */
function drawWall(ctx, p, col, r, n, lod) {
  const wall = p.armour;
  if (wall >= 0.35 && lod === "full") {
    // Ridges of a firm pellicle, inset from the membrane.
    ctx.strokeStyle = hsl(p.hue, p.saturation * 0.4, p.lightness + 0.3, 0.12 + 0.2 * wall);
    ctx.lineWidth = Math.max(0.25, r * 0.02);
    for (const inset of [0.92, 0.84]) {
      trace(ctx, n, inset);
      ctx.stroke();
    }
  }
  if (wall >= 0.62) {
    // A theca: plates around the rim, a seam ring inside them and a girdle across the middle.
    trace(ctx, n, 1);
    ctx.fillStyle = hsl(p.hue, p.saturation * 0.3, p.lightness - 0.05, 0.18 + 0.25 * (wall - 0.62));
    ctx.fill();
    ctx.strokeStyle = col.darker;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(0.3, r * 0.03);
    trace(ctx, n, 0.74);
    ctx.stroke();
    const plates = Math.round(8 + wall * 6);
    ctx.beginPath();
    for (let k = 0; k < plates; k++) {
      const a = (k / plates) * TAU + 0.2;
      const [px, py] = rim(a, n);
      ctx.moveTo(px * 0.74, py * 0.74);
      ctx.lineTo(px, py);
    }
    // The girdle groove.
    ctx.moveTo(-r * 0.05, -r * 0.95);
    ctx.quadraticCurveTo(r * 0.18, 0, -r * 0.05, r * 0.95);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  trace(ctx, n, 1);
  ctx.strokeStyle = col.darker;
  ctx.lineWidth = Math.max(0.6, r * (0.05 + wall * 0.16));
  ctx.globalAlpha = 0.75 + 0.25 * wall;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * A cell's mouths, filter mouths then jaws, where its body plan puts them; null without a plan.
 * @param {Phenotype} p
 * @returns {{ a: number, size: number, turn: number }[] | null}
 */
function mouthsOf(p) {
  if (!p.partAngles) return null;
  return [PART.filter, PART.jaw].flatMap((kind) => Array.from(/** @type {Float32Array[]} */ (p.partAngles)[kind], (a, k) => ({ a, size: sizeOf(p, kind, k), turn: turnOf(p, kind, k) })));
}

/**
 * The mouth (cytostome): an oral groove for a grazer, a small opening for a mixed
 * feeder, and for a hunter a protruding snout ringed with cilia, after Didinium.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {ReturnType<typeof palette>} col
 * @param {number} r
 * @param {number} front x of the front of the body
 * @param {number} bite 0..1 how wide a biting mouth is open
 */
function drawMouth(ctx, p, col, r, front, bite) {
  ctx.lineCap = "round";
  if (p.diet < 0.35) {
    // A short oral groove just behind the front, curling in to the cell mouth, lined with beating cilia:
    // drawn dark enough to read at play zoom, so every cell visibly has a mouth.
    ctx.fillStyle = col.darker;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(front - r * 0.04, -r * 0.14);
    ctx.quadraticCurveTo(front - r * 0.24, r * 0.02, front - r * 0.48, r * 0.22);
    ctx.quadraticCurveTo(front - r * 0.17, r * 0.12, front - r * 0.04, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(front - r * 0.46, r * 0.2, r * 0.07, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (p.diet < 0.7) {
    // A mixed feeder's round mouth, with a pale lip so it reads against the body.
    const rx = r * (0.1 + 0.05 * bite);
    const ry = r * (0.17 + 0.14 * bite);
    ctx.fillStyle = col.darker;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(front - r * 0.12, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = "rgba(235, 245, 230, 0.8)";
    ctx.lineWidth = Math.max(0.3, r * 0.03);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    // A snout that juts ahead of the body: the mouth opens at its tip.
    const reach = r * (0.2 + 0.25 * (p.gape / p.radius - 0.9));
    // A biting snout flares open at its tip.
    const wide = r * (0.24 + 0.08 * bite);
    ctx.fillStyle = hsl(p.hue, p.saturation * 0.7, p.lightness - 0.08, 0.92);
    ctx.strokeStyle = col.darker;
    ctx.lineWidth = Math.max(0.4, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(front - r * 0.05, -wide);
    ctx.quadraticCurveTo(front + reach, -wide * 0.55, front + reach, 0);
    ctx.quadraticCurveTo(front + reach, wide * 0.55, front - r * 0.05, wide);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col.darker;
    ctx.beginPath();
    ctx.ellipse(front + reach * (0.92 - 0.06 * bite), 0, r * (0.04 + 0.05 * bite), r * (0.09 + 0.16 * bite), 0, 0, TAU);
    ctx.fill();
  }
}

/**
 * Eyespots: pigment cups with a clear lens, set forward or out on the flanks as the genes place them.
 * They glance about as the cell looks around.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Phenotype} p
 * @param {number} r
 * @param {number} aspect
 * @param {number} n
 * @param {number} time
 * @param {number} seed
 * @param {number} gaze radians from the facing, NaN to glance about
 * @param {"" | "happy" | "hurt" | "alarm" | "blink"} mood
 * @param {ReturnType<typeof palette>} col
 */
function drawEyespots(ctx, p, r, aspect, n, time, seed, gaze, mood, col) {
  const count = p.eyeCount;
  if (count === 0) return;
  // Drawn a little larger than life, so a cell's eyes read at play zoom: they carry its moods.
  const look = Math.sin(time * 0.7 + hash01(seed, 5) * 10) * 0.35;
  const watching = Number.isFinite(gaze);
  // Wide in alarm, pinned when hurt.
  const lens = mood === "alarm" ? 0.86 : 0.72;
  const pupil = mood === "hurt" ? 0.16 : mood === "alarm" ? 0.24 : 0.34;
  for (let k = 0; k < count; k++) {
    // Eyes sit just behind the nose, clear of the mouth, fanning out as the eye placement gene spreads
    // them; a lone one, or an odd one out, sits on the midline further back. The outermost eyes are where the Cell editor puts its handles.
    // Where the cell's layout puts it (see `cell-layout.js`), else where the placement gene fanned it.
    const a = p.eyeAngles ? p.eyeAngles[k] : eyeAngle(k, count, p.eyeSpread);
    const { grown, stalk } = eyeLook(p, a);
    const size = p.eyeSize * r * 0.8 * grown * sizeOf(p, PART.eye, k);
    // An eye on the midline sits further in, clear of the mouth.
    const middle = Math.abs(Math.sin(a)) < 0.05;
    const [px, py] = rim(a, n);
    const inset = middle ? 0.5 : 0.76;
    const out = Math.atan2(Math.sin(a), Math.cos(a) * aspect) + turnOf(p, PART.eye, k);
    const stand = stalk * r * sizeOf(p, PART.eye, k);
    const ex = px * inset + Math.cos(a) * stand;
    const ey = py * inset + Math.sin(a) * stand;
    if (stand > 0) {
      ctx.strokeStyle = col.dark;
      ctx.lineWidth = size;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px * 0.7, py * 0.7);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    // The pigment cup, open towards the light.
    ctx.fillStyle = "hsl(14 75% 34% / 0.92)";
    ctx.beginPath();
    ctx.arc(ex, ey, size, out + Math.PI * 0.45, out - Math.PI * 0.45 + TAU);
    ctx.closePath();
    ctx.fill();
    // The lens, glancing about, or watching something.
    const shake = mood === "hurt" ? Math.sin(time * 40 + k) * size * 0.08 : 0;
    const lx = ex + Math.cos(out) * size * 0.25 + Math.cos(out + Math.PI / 2) * size * 0.2 * (watching ? 0 : look) + shake;
    const ly = ey + Math.sin(out) * size * 0.25 + Math.sin(out + Math.PI / 2) * size * 0.2 * (watching ? 0 : look);
    ctx.fillStyle = "rgba(240, 252, 246, 0.86)";
    ctx.beginPath();
    ctx.arc(lx, ly, size * lens, 0, TAU);
    ctx.fill();
    // The pupil turns towards what the cell watches, or the way the eye faces.
    const toward = watching ? gaze : out;
    const reach = watching ? size * (lens - pupil) * 0.9 : size * 0.16;
    ctx.fillStyle = "hsl(200 30% 14% / 0.85)";
    ctx.beginPath();
    ctx.arc(lx + Math.cos(toward) * reach, ly + Math.sin(toward) * reach, size * pupil, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.beginPath();
    ctx.arc(lx - size * 0.15, ly - size * 0.2, size * 0.13, 0, TAU);
    ctx.fill();
    if (mood === "blink") {
      ctx.fillStyle = col.dark;
      ctx.beginPath();
      ctx.arc(lx, ly, size * lens * 1.08, 0, TAU);
      ctx.fill();
    } else if (mood === "happy") {
      // A contented squint: the lid drawn down over the top of the lens, curved like a smile.
      ctx.strokeStyle = col.darker;
      ctx.lineWidth = size * 0.28;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(lx, ly + size * 0.25, size * lens * 0.9, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  }
}
