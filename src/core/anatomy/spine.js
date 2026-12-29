// @ts-check
// The spine as Spore's creature editor shapes it: a chain of vertebrae, evenly spaced, in the body's side plane
// (docs/design/creature-editor.md, "The spine"). The block holds it as directions (`A.spine`, genes.js), so the chain
// never changes length when it bends; this module reads it, lays it out, draws a smooth line through it, and holds the
// editor's three ways of shaping it, as the two Spore tutorial videos show them:
// - a vertebra dragged stays under the pointer and draws the rest of the spine along with it, on both sides, less the
//   farther along it is (`dragChain`);
// - an end arrow dragged out adds vertebrae at that end, the same size as the end one, and in takes them away, so a
//   shortened body keeps round ends (`resizeChain`); the new stretch curves to the pointer and the body stays (`drawEnd`);
// - the wheel over a vertebra makes it fatter or thinner, with a little of the change on its neighbours.
// Points here are [x, z] pairs in the side plane (x towards the nose, z up), in whatever unit the caller works in.
// Pure.

import { A, MAX_VERTEBRAE, MIN_VERTEBRAE, faceMouthSlot, station } from "./genes.js";
import { mouthAmounts } from "./handles.js";

/**
 * @typedef {object} Chain
 * @property {number} count vertebrae, nose first
 * @property {number} spacing the gap between neighbours, in body scales
 * @property {number} thickness the body's reference half-width, in body scales
 * @property {number} posture the pitch of the frame the parts are laid in (radians; genes.js, `A.spine`)
 * @property {number[]} dirs per gap (count - 1): the direction from a vertebra to the next, radians (0 level towards the
 *   tail, which lies along -x; positive carries the tail end up)
 * @property {number[]} widths per vertebra: its half-width over the thickness
 * @property {number[]} depthExps per vertebra: the log2 of its depth over its width
 */

/** @typedef {[number, number]} P2 */

/** The most a spine turns at one vertebra (radians): a sharp bend spreads over its neighbours, so the skin stays smooth. */
export const MAX_TURN = 0.62;
/** The narrowest and widest a vertebra may be, as a multiple of the body's thickness. */
export const WIDTH_MIN = 0.12;
export const WIDTH_MAX = 2.4;
/** The most a vertebra's depth may differ from its width, as a log2 ratio either way (a ratio of 4). */
export const DEPTH_EXP_MAX = 2;

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** @param {number} a */
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The chain a block holds.
 * @param {ArrayLike<number>} anat
 * @returns {Chain}
 */
export function readChain(anat) {
  const S = A.spine;
  const count = Math.round(clamp(anat[S.count], MIN_VERTEBRAE, MAX_VERTEBRAE));
  return {
    count,
    spacing: Math.max(1e-4, anat[S.spacing]),
    thickness: anat[S.thickness],
    posture: anat[S.posture],
    dirs: Array.from({ length: count - 1 }, (_, i) => anat[S.dir(i)]),
    widths: Array.from({ length: count }, (_, i) => anat[S.width(i)]),
    depthExps: Array.from({ length: count }, (_, i) => anat[S.depthExp(i)]),
  };
}

/**
 * A block with its chain replaced (vertebrae past the count are cleared).
 * @param {ArrayLike<number>} anat
 * @param {Chain} c
 * @returns {Float32Array}
 */
export function withChain(anat, c) {
  const out = new Float32Array(anat);
  const S = A.spine;
  const count = Math.round(clamp(c.count, MIN_VERTEBRAE, MAX_VERTEBRAE));
  out[S.count] = count;
  out[S.spacing] = c.spacing;
  out[S.thickness] = c.thickness;
  out[S.posture] = c.posture;
  for (let i = 0; i < MAX_VERTEBRAE; i++) {
    out[S.dir(i)] = i + 1 < count ? c.dirs[i] : 0;
    out[S.width(i)] = i < count ? clamp(c.widths[i], WIDTH_MIN, WIDTH_MAX) : 0;
    out[S.depthExp(i)] = i < count ? clamp(c.depthExps[i], -DEPTH_EXP_MAX, DEPTH_EXP_MAX) : 0;
  }
  return out;
}

/**
 * The vertebrae laid out from the nose (at the origin), `unit` apart.
 * @param {Chain} c
 * @param {number} [unit] the gap's length (default the chain's spacing)
 * @returns {P2[]}
 */
export function chainPoints(c, unit = c.spacing) {
  /** @type {P2[]} */
  const out = [[0, 0]];
  for (let i = 0; i + 1 < c.count; i++) {
    const p = out[i];
    out.push([p[0] - Math.cos(c.dirs[i]) * unit, p[1] + Math.sin(c.dirs[i]) * unit]);
  }
  return out;
}

/**
 * The directions between points laid out as a chain (`chainPoints`' inverse; the gaps' lengths are dropped).
 * @param {readonly P2[]} pts
 * @returns {number[]}
 */
export function dirsOf(pts) {
  return pts.slice(1).map((q, i) => Math.atan2(q[1] - pts[i][1], -(q[0] - pts[i][0])));
}

/**
 * A smooth line through the vertebrae (Catmull-Rom, through every one of them), and the body's width and depth along it.
 * `u` runs from the nose (0) to the tail's tip (1), each vertebra at `i / (count - 1)`; the middle (u 0.5) is the origin.
 * @param {Chain} c
 * @param {number} scale metres per body scale
 * @returns {{ L: number, points: P2[], centre: (u: number) => P2, tangent: (u: number) => P2, width: (u: number) => number, depthExp: (u: number) => number }}
 *   `tangent` runs from the nose towards the tail, unit length; `width` is the half-width over the thickness
 */
export function chainCurve(c, scale) {
  const raw = chainPoints(c, c.spacing * scale);
  const n = raw.length;
  // Beyond each end the line runs on straight, so the ends neither curl nor pinch.
  const ext = (/** @type {number} */ i) => (i < 0 ? sub2(scale2(raw[0], 2), raw[1]) : i >= n ? sub2(scale2(raw[n - 1], 2), raw[n - 2]) : raw[i]);
  const spline = (/** @type {number} */ u) => {
    const s = clamp(u, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(s));
    const t = s - i;
    const p0 = ext(i - 1), p1 = ext(i), p2 = ext(i + 1), p3 = ext(i + 2);
    const t2 = t * t, t3 = t2 * t;
    /** @type {(k: 0 | 1) => number} */
    const f = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
    return /** @type {P2} */ ([f(0), f(1)]);
  };
  const mid = spline(0.5);
  const centre = (/** @type {number} */ u) => sub2(spline(u), mid);
  const e = 1e-3;
  const tangent = (/** @type {number} */ u) => {
    const a = spline(Math.max(0, u - e));
    const b = spline(Math.min(1, u + e));
    const d = sub2(b, a);
    const l = Math.hypot(d[0], d[1]);
    return /** @type {P2} */ (l > 1e-12 ? [d[0] / l, d[1] / l] : [-1, 0]);
  };
  return {
    L: (n - 1) * c.spacing * scale,
    points: raw.map((p) => sub2(p, mid)),
    centre,
    tangent,
    width: (u) => Math.max(0.05, station(c.widths, u, n)),
    depthExp: (u) => clamp(station(c.depthExps, u, n), -DEPTH_EXP_MAX, DEPTH_EXP_MAX),
  };
}

/** @param {P2} a @param {P2} b @returns {P2} */
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
/** @param {P2} a @param {number} k @returns {P2} */
const scale2 = (a, k) => [a[0] * k, a[1] * k];

/** How many vertebrae either side of the one in hand feel its pull (`pullOn`): on a longer spine the rest stays put. */
const PULL_REACH = 12;

/**
 * The share of a dragged vertebra's movement that one `d` vertebrae along the spine takes. Fitted to the plates in
 * Spore's tutorial, frame by frame (docs/log/2026-12-24-spine-pull.md): a neighbour nearly all of it, half a bean away
 * about a third, the far end of a long worm none.
 * @param {number} d
 */
const pullOn = (d) => Math.max(0, 1 - d / PULL_REACH) ** 2;

/**
 * Drag a vertebra, as in Spore: it goes where it is wanted, exactly, and the rest of the spine is drawn along with it on
 * both sides, less the farther along the spine it is (`pullOn`). So what is near the hand is carried, keeping its
 * direction, the body beyond leans after it, and nothing is pinned, swung about an end or trailed like a rope. The gaps
 * then get their length back, outwards from the vertebra, no vertebra turning more than `maxTurn` from its neighbour (at
 * the hand the shorter side gives way). Call it again from its own result as the pointer moves, in steps well under a gap.
 * @param {readonly P2[]} pts the chain now
 * @param {number} k the vertebra dragged
 * @param {P2} target where it is wanted
 * @param {number} gap the gap between vertebrae
 * @param {number} [maxTurn]
 * @returns {P2[]}
 */
export function dragChain(pts, k, target, gap, maxTurn = MAX_TURN) {
  const n = pts.length;
  const by = sub2(target, pts[k]);
  /** @type {P2[]} */
  const want = pts.map((p, i) => [p[0] + by[0] * pullOn(Math.abs(i - k)), p[1] + by[1] * pullOn(Math.abs(i - k))]);
  /** @type {P2[]} */
  const out = want.slice();
  out[k] = [target[0], target[1]];
  const longer = k < (n - 1) / 2 ? 1 : -1;
  for (const step of [longer, -longer]) {
    // The way the chain comes into the vertebra from the side already laid (none for the first side).
    let into = step === longer || !pts[k + longer] ? NaN : wayTo(out[k + longer], out[k]);
    for (let i = k + step; i >= 0 && i < n; i += step) {
      let way = wayTo(want[i - step], want[i]);
      if (!Number.isNaN(into)) way = into + clamp(wrap(way - into), -maxTurn, maxTurn);
      out[i] = [out[i - step][0] + Math.cos(way) * gap, out[i - step][1] + Math.sin(way) * gap];
      into = way;
    }
  }
  return out;
}

/** The direction from one point to another (radians). @param {P2} a @param {P2} b */
const wayTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);

/** How far beside the body the pointer strays, in gaps, before an end drawn in is taken to be drawn aside instead. */
const ASIDE_SLACK = 0.6;
/** The most an end drawn out turns away from its own direction towards the pointer (radians, to the pointer's bearing). */
const LEAD_TURN = 2;

/**
 * Draw one end of the chain to a point, as Spore's end arrows do: the body already there never moves, new vertebrae run on
 * from its end in one even curve to the pointer, and drawn back in along itself it loses them. Drawn aside from further
 * down the body, it leaves the body where the pointer is nearest.
 * @param {readonly P2[]} pts the chain as the drag began, nose first
 * @param {"nose" | "tail"} end the end drawn
 * @param {P2} target where that end is wanted
 * @param {number} gap
 * @returns {P2[]} nose first; its length is the new count of vertebrae
 */
export function drawEnd(pts, end, target, gap) {
  // From the end that stays to the end drawn.
  const run = end === "nose" ? pts.slice().reverse() : pts.slice();
  const n = run.length;
  let along = 0;
  let low = Infinity;
  for (let i = 0; i + 1 < n; i++) {
    const [a, b] = [run[i], run[i + 1]];
    const t = clamp(((target[0] - a[0]) * (b[0] - a[0]) + (target[1] - a[1]) * (b[1] - a[1])) / (gap * gap), 0, 1);
    const d = Math.hypot(target[0] - a[0] - t * (b[0] - a[0]), target[1] - a[1] - t * (b[1] - a[1]));
    if (d < low) {
      low = d;
      along = i + t;
    }
  }
  const beyond = along > n - 1.01;
  const kept = beyond ? n : clamp(1 + Math.round(along), Math.min(n, MIN_VERTEBRAE), n);
  /** @type {P2[]} */
  const out = run.slice(0, kept).map((p) => [p[0], p[1]]);
  // The arc that leaves the end in its own direction and reaches the pointer: it turns twice the pointer's bearing.
  const root = out[kept - 1];
  const way = wayTo(out[kept - 2], root);
  const chord = Math.hypot(target[0] - root[0], target[1] - root[1]);
  const bearing = clamp(wrap(wayTo(root, target) - way), -LEAD_TURN, LEAD_TURN);
  const arc = Math.abs(bearing) < 1e-6 ? chord : (chord * bearing) / Math.sin(bearing);
  // Drawn past the end that stays, the body is as short as it goes.
  const more = along === 0 ? 0 : Math.round(clamp(arc / gap - (beyond ? 0 : ASIDE_SLACK), 0, MAX_VERTEBRAE - kept));
  const turn = clamp((2 * bearing) / Math.max(1, more), -MAX_TURN, MAX_TURN);
  for (let i = 0; i < more; i++) {
    const p = out[out.length - 1];
    const a = way + turn * (i + 0.5);
    out.push([p[0] + Math.cos(a) * gap, p[1] + Math.sin(a) * gap]);
  }
  return end === "nose" ? out.reverse() : out;
}

/**
 * The chain with vertebrae added at one end or taken from it, as Spore's end arrows do: an added vertebra is the size of
 * the one it is added beside and carries on its direction; one taken away takes its size with it, so the new end keeps its
 * own (a shortened body is still round at the end, never drawn out to a tail). At the nose they go in (or come out) just
 * behind the head, its first `head` vertebrae, which ride on unchanged as a neck grows or shrinks behind them (once only
 * the head is left, from the tip). The other end and every vertebra kept stay as they were.
 * @param {Chain} c
 * @param {"nose" | "tail"} end
 * @param {number} count the new count (clamped to the spine's range)
 * @param {number} [head] how many vertebrae at the nose are the head's (`headVertebrae`)
 * @returns {Chain}
 */
export function resizeChain(c, end, count, head = 0) {
  const n = Math.round(clamp(count, MIN_VERTEBRAE, MAX_VERTEBRAE));
  const dirs = c.dirs.slice();
  const widths = c.widths.slice();
  const depthExps = c.depthExps.slice();
  const more = n - c.count;
  if (end === "tail") {
    if (more >= 0) {
      for (let i = 0; i < more; i++) {
        dirs.push(dirs.length ? dirs[dirs.length - 1] : 0);
        widths.push(widths[widths.length - 1]);
        depthExps.push(depthExps[depthExps.length - 1]);
      }
    } else {
      dirs.length = n - 1;
      widths.length = n;
      depthExps.length = n;
    }
  } else {
    // Behind the head: vertebra h is the first of the body's own, gap h - 1 the way from the head into it.
    const h = Math.max(0, Math.min(Math.round(head), c.count - 2));
    if (more >= 0) {
      for (let i = 0; i < more; i++) {
        dirs.splice(h, 0, dirs[Math.max(0, h - 1)] ?? 0);
        widths.splice(h, 0, widths[h]);
        depthExps.splice(h, 0, depthExps[h]);
      }
    } else {
      // Taken from behind the head while the body has vertebrae to lose there, then from the tip.
      const behind = Math.min(-more, Math.max(0, c.count - 1 - h - 1));
      dirs.splice(h, behind);
      widths.splice(h, behind);
      depthExps.splice(h, behind);
      const rest = -more - behind;
      dirs.splice(0, rest);
      widths.splice(0, rest);
      depthExps.splice(0, rest);
    }
  }
  return { count: n, spacing: c.spacing, thickness: c.thickness, posture: c.posture, dirs, widths, depthExps };
}

/**
 * How many vertebrae at the nose the head covers (rounded): they ride with the nose when the neck grows behind them.
 * @param {number} headSpan the head's length in body scales (`headSpan`)
 * @param {number} spacing the chain's gap in body scales
 */
export function headVertebrae(headSpan, spacing) {
  return Math.round(headSpan / Math.max(1e-9, spacing));
}

/**
 * Where a part's place along the body (`at`, 0 nose .. 1 tail tip) goes when vertebrae are added at an end or taken from
 * it (`resizeChain`): it stays on its vertebra, so nothing on the body slides; a part on the head (within its first
 * `head` vertebrae) rides with the nose, and a part on a vertebra taken away comes to where it was taken from.
 * @param {number} at
 * @param {number} oldCount
 * @param {number} newCount
 * @param {"nose" | "tail"} end
 * @param {number} head the head's vertebrae (`headVertebrae`)
 */
export function remapAt(at, oldCount, newCount, end, head) {
  const along = at * (oldCount - 1);
  const added = newCount - oldCount;
  const h = Math.max(0, Math.min(Math.round(head), oldCount - 2));
  let moved = along;
  if (end === "nose" && along > h) moved = added >= 0 ? along + added : Math.max(h, along + added);
  return clamp(moved / (newCount - 1), 0, 1);
}

/**
 * The head's length along the body, in body scales, from the head genes and the face's mouth's snout (a body with no mouth
 * on its face has a snout-less head).
 * @param {ArrayLike<number>} anat
 */
export function headSpan(anat) {
  const face = faceMouthSlot(anat);
  const snout = face >= 0 ? mouthAmounts(A.handles("mouth", face).map((i) => anat[i])).snout : 0;
  return 0.08 + 0.09 * ((anat[A.head.width] + anat[A.head.depth] + snout) / 3);
}

/**
 * A block's chain with vertebrae added at one end or taken from it (`resizeChain`), the head reckoned from the block.
 * @param {ArrayLike<number>} anat
 * @param {"nose" | "tail"} end
 * @param {number} count
 * @returns {Chain}
 */
export function resizeBody(anat, end, count) {
  const c = readChain(anat);
  return resizeChain(c, end, count, headVertebrae(headSpan(anat), c.spacing));
}
