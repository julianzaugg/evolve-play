// @ts-check
// Things built out of pieces: where each stands, its copies (a mirrored pair, a ring), what it rests on, how
// what rests on a piece goes along when that piece is moved or drawn out, and how a piece settles where it is
// dropped. Pure data and functions: a piece is never changed in place, so an editor can keep every state it
// has been in. Knows nothing of what is being built; the catalogue handed in says what each kind is.
//
// Space: x ahead, y up, z right. Of a mirrored pair the one on the right is kept, of a ring any one.

import { placeOf, pointAt, within } from "./loft.js";
import { about, add, cross, dot, facing, fromAxes, length, mul, normalise, scale, sub, turned, undo, unit } from "./turn.js";

/** @typedef {import("./turn.js").Vec3} Vec3 */
/** @typedef {import("./turn.js").Quat} Quat */
/** @typedef {import("./loft.js").Loft} Loft */

/** What a piece may be painted with; what it leaves out it takes from the whole. @typedef {{ main?: number, second?: number, finish?: string }} Coat */

/**
 * @typedef {object} Piece
 * @property {number} id
 * @property {string} kind
 * @property {Vec3} at
 * @property {Quat} turn
 * @property {Vec3} size a solid's full size along its own axes; a fitting's is the same three times
 * @property {[number, number, number]} form a solid's morphs (nose, tail, bend); a fitting's dials, -1..1
 * @property {number} sym 1 a mirrored pair, 0 only this one, -1 only its mirror image (on the left), 3 and more a ring
 * @property {number} on the piece it rests on, -1 for none
 * @property {[number, number]} [hub] what a ring goes round: a place seen from above, x and z; the middle without one
 * @property {Quat} [own] a fitting's turn by hand, over the one it settled with, so it keeps it when it is moved
 * @property {Coat} [coat]
 */

/**
 * What the catalogue says of a kind.
 * @typedef {object} PieceKind
 * @property {string} kind
 * @property {Loft} [loft] a solid; without one it is a fitting
 * @property {Vec3} [box] a fitting's rough half size round its middle, for size 1
 * @property {"solid" | "on" | "tail" | "wing"} seat how it settles: a solid keeps its turn; "on" stands on the skin; "tail" points back, or down; "wing" reaches out
 * @property {boolean} [ahead] stands on the skin but looks ahead
 * @property {number} [sink] how far a fitting's root is out from the skin, for size 1
 * @property {Vec3} usual the size it comes in
 */

/** @typedef {(kind: string) => PieceKind} Catalogue */
/** One of a piece's copies against the piece as kept: turned round a hub, then seen in the mirror. @typedef {{ mirror: boolean, spin: number, hub?: [number, number] }} Copy */

/** Nearer the middle plane than this is on it. */
export const CENTRED = 1e-3;
/** How far apart two pieces may be and still hold together, as a share of the piece. */
const HOLDS = 0.12;

/** @type {readonly Copy[]} */
const ONE = Object.freeze([{ mirror: false, spin: 0 }]);
const LEFT = Object.freeze([{ mirror: true, spin: 0 }]);
const PAIR = Object.freeze([{ mirror: false, spin: 0 }, { mirror: true, spin: 0 }]);

/** Whether mirroring a piece would put it where it is. @param {Piece} p @param {PieceKind} k */
export function astride(p, k) {
  if (Math.abs(p.at[2]) > CENTRED) return false;
  // A wing's two faces are alike, everything else's two sides are.
  const flat = turned(p.turn, k.seat === "wing" ? [0, 1, 0] : [0, 0, 1]);
  return Math.abs(flat[2]) > 0.999;
}

/** Whether a ring of a piece would only be the piece again. @param {Piece} p @param {PieceKind} k */
function upright(p, k) {
  const [x, z] = p.hub ?? [0, 0];
  if (Math.hypot(p.at[0] - x, p.at[2] - z) > CENTRED) return false;
  const stem = k.seat === "tail" ? [1, 0, 0] : k.loft?.axis === "x" || k.seat === "wing" ? null : [0, 1, 0];
  return !!stem && Math.abs(turned(p.turn, stem)[1]) > 0.999;
}

/** Every place a piece stands. @param {Piece} p @param {PieceKind} k @returns {readonly Copy[]} */
export function copiesOf(p, k) {
  if (p.sym >= 3) {
    // Round something that is one of a pair, there is a ring on both sides.
    const both = Math.abs(p.hub?.[1] ?? 0) > CENTRED;
    const n = upright(p, k) ? 1 : p.sym;
    return Array.from({ length: both ? 2 * n : n }, (_, i) => ({ mirror: i >= n, spin: ((i % n) * 2 * Math.PI) / n, ...(p.hub ? { hub: p.hub } : {}) }));
  }
  if (p.sym === 0 || astride(p, k)) return ONE;
  return p.sym < 0 ? LEFT : PAIR;
}

/** @param {number} a @param {number} x @param {number} z @returns {[number, number]} */
const spun = (a, x, z) => (a ? [Math.cos(a) * x + Math.sin(a) * z, Math.cos(a) * z - Math.sin(a) * x] : [x, z]);
/** A way of the piece as kept, at a copy. @param {Copy} c @param {ArrayLike<number>} v @returns {Vec3} */
export function wayAt(c, v) {
  const [x, z] = spun(c.spin, v[0], v[2]);
  return [x, v[1], c.mirror ? -z : z];
}
/** The opposite of `wayAt`. @param {Copy} c @param {ArrayLike<number>} v @returns {Vec3} */
export function wayFrom(c, v) {
  const [x, z] = spun(-c.spin, v[0], c.mirror ? -v[2] : v[2]);
  return [x, v[1], z];
}
/** A place of the piece as kept, at a copy. @param {Copy} c @param {ArrayLike<number>} v @returns {Vec3} */
export function atCopy(c, v) {
  const [hx, hz] = c.hub ?? [0, 0];
  const [x, z] = spun(c.spin, v[0] - hx, v[2] - hz);
  return [x + hx, v[1], c.mirror ? -(z + hz) : z + hz];
}
/** The opposite of `atCopy`. @param {Copy} c @param {ArrayLike<number>} v @returns {Vec3} */
export function fromCopy(c, v) {
  const [hx, hz] = c.hub ?? [0, 0];
  const [x, z] = spun(-c.spin, v[0] - hx, (c.mirror ? -v[2] : v[2]) - hz);
  return [x + hx, v[1], z + hz];
}

/** A point of a piece's own space, in the thing's. @param {Piece} p @param {ArrayLike<number>} v */
export const outOf = (p, v) => add(p.at, turned(p.turn, v));
/** The opposite of `outOf`. @param {Piece} p @param {ArrayLike<number>} v */
export const into = (p, v) => turned(undo(p.turn), sub(v, p.at));

/** @param {Piece} p */
export const formOf = (p) => ({ size: p.size, nose: p.form[0], tail: p.form[1], bend: p.form[2] });

/** The farthest a piece reaches from its middle. @param {Piece} p @param {PieceKind} k */
export function reachOf(p, k) {
  if (k.loft) return 0.5 * length(p.size) * 1.25 + 0.2 * Math.abs(p.form[2]) * p.size[0];
  return length(k.box ?? [0.3, 0.3, 0.3]) * p.size[0];
}

/** Half the box round a piece, along the thing's own axes. @param {Piece} p @param {PieceKind} k @returns {Vec3} */
export function halfOf(p, k) {
  const own = k.loft ? p.size.map((s) => s / 2) : (k.box ?? [0.3, 0.3, 0.3]).map((b) => b * p.size[0]);
  const axes = [turned(p.turn, [1, 0, 0]), turned(p.turn, [0, 1, 0]), turned(p.turn, [0, 0, 1])];
  return /** @type {Vec3} */ ([0, 1, 2].map((i) => axes.reduce((sum, a, j) => sum + Math.abs(a[i]) * own[j], 0)));
}

/** Whether a point (of the thing's space) is in a piece as kept, `grow` a share larger. @param {Piece} p @param {PieceKind} k @param {ArrayLike<number>} v @param {number} [grow] */
export function holds(p, k, v, grow = 0) {
  const q = into(p, v);
  if (k.loft) return within(k.loft, formOf(p), q[0], q[1], q[2], grow);
  const b = k.box ?? [0.3, 0.3, 0.3];
  const s = p.size[0] * (1 + grow);
  return (q[0] / (b[0] * s)) ** 2 + (q[1] / (b[1] * s)) ** 2 + (q[2] / (b[2] * s)) ** 2 <= 1.4;
}

/** Points that stand for a piece when asking whether it meets another. @param {Piece} p @param {PieceKind} k @returns {Vec3[]} */
function feelers(p, k) {
  /** @type {Vec3[]} */
  const out = [[0, 0, 0]];
  if (k.loft) {
    for (const t of [0.04, 0.27, 0.5, 0.73, 0.96]) for (let a = 0; a < 8; a++) out.push(pointAt(k.loft, formOf(p), t, (a * Math.PI) / 4, 0.92));
  } else {
    const b = k.box ?? [0.3, 0.3, 0.3];
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) out.push(/** @type {Vec3} */ ([0, 1, 2].map((j) => (i === j ? s * 0.8 * b[i] * p.size[0] : 0))));
    // Slantwise too, for what sits on the shoulder of something round.
    for (const y of [1, -1]) for (const z of [1, -1]) out.push([0, y * 0.56 * b[1] * p.size[0], z * 0.56 * b[2] * p.size[0]]);
  }
  return out.map((v) => outOf(p, v));
}

/**
 * The pieces that hold together with the largest solid, whatever they were said to rest on. A piece that hangs
 * loose does nothing for the thing it was meant for.
 * @param {readonly Piece[]} pieces @param {Catalogue} kindOf
 * @returns {Set<number>}
 */
export function joined(pieces, kindOf) {
  const all = pieces.flatMap((p) => {
    const k = kindOf(p.kind);
    return copiesOf(p, k).map((c) => ({ p, k, c, middle: atCopy(c, p.at), reach: reachOf(p, k), points: feelers(p, k).map((v) => atCopy(c, v)) }));
  });
  /** @type {Set<number>} */
  const held = new Set();
  if (!all.length) return held;
  const bulk = (/** @type {typeof all[number]} */ o) => (o.k.loft ? o.p.size[0] * o.p.size[1] * o.p.size[2] : 0);
  const first = all.reduce((a, b) => (bulk(b) > bulk(a) ? b : a));
  const reached = new Set([first]);
  const queue = [first];
  const meets = (/** @type {typeof first} */ a, /** @type {typeof first} */ b) => a.points.some((v) => holds(b.p, b.k, fromCopy(b.c, v), HOLDS));
  while (queue.length) {
    const a = /** @type {typeof first} */ (queue.pop());
    for (const b of all) {
      if (reached.has(b) || length(sub(a.middle, b.middle)) > a.reach + b.reach || !(meets(a, b) || meets(b, a))) continue;
      reached.add(b);
      queue.push(b);
    }
  }
  for (const p of pieces) if (all.every((o) => o.p !== p || reached.has(o))) held.add(p.id);
  return held;
}

/** Every piece resting on one, on what rests on it, and so on. @param {readonly Piece[]} pieces @param {number} id @returns {Set<number>} */
export function restingOn(pieces, id) {
  /** @type {Set<number>} */
  const out = new Set();
  for (let more = true; more; ) {
    more = false;
    for (const p of pieces) {
      if (out.has(p.id) || p.id === id || !(p.on === id || out.has(p.on))) continue;
      out.add(p.id);
      more = true;
    }
  }
  return out;
}

/** Where a point fixed to a piece goes when the piece changes. @param {Piece} was @param {Piece} now @param {PieceKind} k @param {ArrayLike<number>} v */
export function follow(was, now, k, v) {
  const q = into(was, v);
  const same = was.size.every((s, i) => s === now.size[i]) && was.form.every((s, i) => s === now.form[i]);
  if (same) return outOf(now, q);
  if (!k.loft) return outOf(now, scale(q, now.size[0] / was.size[0]));
  const m = placeOf(k.loft, formOf(was), q);
  return outOf(now, pointAt(k.loft, formOf(now), m.t, m.angle, m.out, m.past));
}

/**
 * Put a changed piece back among the others; what rests on it goes along.
 * @param {readonly Piece[]} pieces @param {Piece} now @param {Catalogue} kindOf
 * @returns {Piece[]}
 */
export function carry(pieces, now, kindOf) {
  const was = pieces.find((p) => p.id === now.id);
  if (!was) return [...pieces, now];
  /** @type {Map<number, { was: Piece, now: Piece }>} */
  const moved = new Map([[now.id, { was, now }]]);
  for (let more = true; more; ) {
    more = false;
    for (const p of pieces) {
      const under = moved.get(p.on);
      if (!under || moved.has(p.id)) continue;
      const swing = mul(under.now.turn, undo(under.was.turn));
      const there = { ...p, at: follow(under.was, under.now, kindOf(under.was.kind), p.at), turn: normalise(mul(swing, p.turn)) };
      if (p.hub) there.hub = [p.hub[0] + under.now.at[0] - under.was.at[0], p.hub[1] + under.now.at[2] - under.was.at[2]];
      moved.set(p.id, { was: p, now: tidy(there, kindOf(p.kind)) });
      more = true;
    }
  }
  return pieces.map((p) => moved.get(p.id)?.now ?? p);
}

/** What a ring set on a piece goes round, and how many copies it needs: a ring's own hub if it is one. @param {Piece} under @returns {[number, number]} */
export const hubOf = (under) => (under.sym >= 3 && under.hub ? under.hub : under.sym >= 3 ? [0, 0] : [under.at[0], under.at[2]]);

/** Take a piece away. What rested on it rests on what it rested on. @param {readonly Piece[]} pieces @param {number} id */
export function without(pieces, id) {
  const gone = pieces.find((p) => p.id === id);
  return pieces.filter((p) => p.id !== id).map((p) => (p.on === id ? { ...p, on: gone?.on ?? -1 } : p));
}

/** A pair is kept by the one on the right, and what is all but on the middle plane is put on it. @param {Piece} p @param {PieceKind} k @returns {Piece} */
export function tidy(p, k) {
  if (p.sym >= 3) return p;
  if (Math.abs(p.at[2]) <= CENTRED) return p.at[2] === 0 ? p : { ...p, at: [p.at[0], p.at[1], 0] };
  if (p.at[2] > 0) return p;
  // Seen in the mirror: the place across, the turn the other way about x and y. A wing's faces are alike and
  // not its ends, so it is turned over as well, to go on reaching out.
  /** @type {Quat} */
  const over = [-p.turn[0], -p.turn[1], p.turn[2], p.turn[3]];
  const own = p.own ? { own: /** @type {Quat} */ (k.seat === "wing" ? [-p.own[0], p.own[1], -p.own[2], p.own[3]] : [-p.own[0], -p.own[1], p.own[2], p.own[3]]) } : {};
  return { ...p, at: [p.at[0], p.at[1], -p.at[2]], turn: k.seat === "wing" ? mul(over, [1, 0, 0, 0]) : over, sym: p.sym === 1 ? 1 : p.sym === 0 ? -1 : 0, ...own };
}

/**
 * Settle a piece where it was dropped: a point of the skin under it and which way that skin faces.
 * @param {Piece} p @param {PieceKind} k
 * @param {{ point: ArrayLike<number>, normal: ArrayLike<number>, on: number, sym: number, hub?: [number, number] }} spot `hub` what a ring is to go round
 * @returns {Piece}
 */
export function settle(p, k, { point, normal, on, sym, hub }) {
  const [hx, hz] = (sym >= 3 && hub) || [0, 0];
  const s = p.size[0];
  if (sym < 3 && point[2] < 0) {
    // On the left it is worked out as on the right, and seen in the mirror.
    const there = settle(p, k, { point: [point[0], point[1], -point[2]], normal: [normal[0], normal[1], -normal[2]], on, sym });
    return sym === 0 && there.at[2] > 0 ? { ...there, sym: -1 } : there;
  }
  /** @type {Vec3} */
  let at = [point[0], point[1], point[2]];
  let n = unit(normal);
  // Close to the middle it snaps to it.
  const snap = k.seat === "solid" ? Math.max(0.08, 0.22 * p.size[2]) : Math.max(0.09, 0.1 * Math.min(1, p.size[2]));
  if (sym < 3 && Math.abs(at[2]) < snap && k.seat !== "wing") {
    at[2] = 0;
    n = unit([n[0], n[1], 0]);
    if (length(n) < 0.5) n = [0, 1, 0];
  }
  if (sym < 3 && k.seat === "wing" && Math.abs(at[2]) < 0.06 && Math.abs(n[1]) > 0.75) {
    at[2] = 0;
    n = [0, Math.sign(n[1]), 0];
  }
  if (sym >= 3 && Math.hypot(at[0] - hx, at[2] - hz) < snap) {
    at = [hx, at[1], hz];
    n = [0, n[1] < 0 ? -1 : 1, 0];
  }
  // What a ring looks out to; else the way ahead.
  const out = unit([at[0] - hx, 0, at[2] - hz]);
  /** @type {Vec3} */
  const ahead = sym >= 3 && length(out) > 0.5 ? out : [1, 0, 0];
  let turn = p.turn;
  if (k.seat === "solid") {
    // Half sunk in, so two solids meet in a seam and never at a point.
    const half = 0.5 * (Math.abs(dot(turned(turn, [1, 0, 0]), n)) * p.size[0] + Math.abs(dot(turned(turn, [0, 1, 0]), n)) * p.size[1] + Math.abs(dot(turned(turn, [0, 0, 1]), n)) * p.size[2]);
    at = add(at, scale(n, half * 0.55));
    if (sym < 3 && Math.abs(at[2]) < snap) at[2] = 0;
  } else if (k.seat === "wing") {
    let z = unit(sub(n, scale(ahead, sym >= 3 ? 0 : dot(n, ahead))));
    if (length(z) < 0.5) z = [0, 1, 0];
    if (sym >= 3) {
      // Round a ring a wing reaches straight out, lying flat.
      z = unit([z[0], 0.25 * z[1], z[2]]);
      const x = unit(cross([0, 1, 0], z));
      turn = fromAxes(x, cross(z, x), z);
    } else turn = fromAxes(ahead, cross(z, ahead), z);
    at = add(at, scale(z, (k.sink ?? 0) * s));
  } else if (k.seat === "tail") {
    const down = n[1] < -0.85;
    turn = down ? facing([0, 1, 0], [-1, 0, 0]) : facing([1, 0, 0], n);
    const back = down ? 1 : Math.max(0, -n[0]);
    at = add(at, scale(n, (k.sink ?? 0) * s * (1 - back)));
  } else if (k.ahead && !(Math.abs(dot(n, ahead)) > 0.8 && sym < 3)) turn = facing(sub(ahead, scale(n, dot(ahead, n))), n);
  else if (k.ahead) turn = facing(ahead, [0, 1, 0]);
  else {
    const flat = sub(ahead, scale(n, dot(ahead, n)));
    const x = length(flat) > 0.2 ? unit(flat) : unit(sub([0, -Math.sign(dot(n, ahead)), 0], scale(n, -Math.sign(dot(n, ahead)) * n[1])));
    turn = fromAxes(x, n, cross(x, n));
  }
  if (k.seat === "on") at = add(at, scale(n, (k.sink ?? 0) * s));
  if (p.own && k.seat !== "solid") turn = normalise(mul(turn, p.own));
  /** @type {Piece} */
  const there = { ...p, at, turn, on, sym };
  delete there.hub;
  if (sym >= 3 && (hx || hz)) there.hub = [hx, hz];
  return tidy(there, k);
}

/** Turn a piece about an axis through its middle, by hand. @param {Piece} p @param {PieceKind} k @param {ArrayLike<number>} axis unit @param {number} angle @returns {Piece} */
export function swung(p, k, axis, angle) {
  const turn = normalise(mul(about(axis, angle), p.turn));
  if (k.seat === "solid") return { ...p, turn };
  const settled = p.own ? mul(p.turn, undo(p.own)) : p.turn;
  return { ...p, turn, own: normalise(mul(undo(settled), turn)) };
}

/** Straight up, whatever it stands on: a chimney does not lean with its roof. @param {Piece} p @param {ArrayLike<number>} normal which way what it stands on faces @returns {Piece} */
export function plumb(p, normal) {
  const x = turned(p.own ? mul(p.turn, undo(p.own)) : p.turn, [1, 0, 0]);
  const flat = Math.hypot(x[0], x[2]) > 0.3 ? x : [normal[0], 0, normal[2]];
  const turn = facing(unit([flat[0], 0, flat[2]]), [0, 1, 0]);
  return { ...p, turn: p.own ? normalise(mul(turn, p.own)) : turn };
}
