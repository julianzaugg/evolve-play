// @ts-check
// For drawing creature parts by code: a few plump shapes (a swept horn, a surface by rows, a slab by its outline, soft
// forms melted together), each painted in slots the creature fills with its own colours, gathered into one mesh that can
// bend at a few bones. Pure (no three, no DOM), so it runs in a worker or a test.
//
// Frame (docs/design/rigblocks.md): x out of the skin (or the way a mouth or an eye faces), z ahead or up, y left.

import { compileField } from "../../../core/anatomy/field.js";
import { polygonise } from "../surface-nets.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {{ position: number[], index: number[], at: number[], normal?: number[] }} Shape `at`: two numbers a vertex, where it lies on its shape (along, round) */

/**
 * What a vertex can be painted with; the creature's palette says what colour each is (clay-material.js).
 * `soft` is the skin fading to cream, as Spore's parts do towards their ends.
 */
export const SLOTS = /** @type {readonly Slot[]} */ (Object.freeze(["skin", "soft", "crease", "horn", "hornDark", "bone", "plate", "plateDark", "membrane", "ray", "gum", "tooth", "tongue", "sclera", "iris", "pupil", "facet", "throat", "nose"]));
/** @typedef {"skin" | "soft" | "crease" | "horn" | "hornDark" | "bone" | "plate" | "plateDark" | "membrane" | "ray" | "gum" | "tooth" | "tongue" | "sclera" | "iris" | "pupil" | "facet" | "throat" | "nose"} Slot */

/**
 * A coat: one slot, or two mixed by `mix`, from where the vertex lies on its shape (`s` along, `t` round, 0..1) and its place.
 * `lined` gives the second half of a folded surface (its inside, from `s` of `from` on) a coat of its own.
 * @typedef {{ a: Slot, b?: Slot, mix?: (s: number, t: number, p: V3) => number, lined?: { from: number, coat: Coat } }} Coat
 */

/**
 * A bone a port turns: about an axis through a pivot, by `angle` (radians) at the port's full value, after its `parent`
 * (a bone's number, from `Clay.bone`; none for the part's root) has carried it. A point that takes a share of a bone is
 * turned by that share of the angle about the same pivot, so flesh across a joint bends as an arc and keeps its thickness.
 * @typedef {{ name: string, pivot: V3, axis: V3, angle: number, port: string, parent?: number }} ClayBone
 */

/**
 * A finished part.
 * @typedef {object} ClayMesh
 * @property {Float32Array} position
 * @property {Float32Array} normal
 * @property {Float32Array} paint three a vertex: slot, slot, how much of the second
 * @property {Float32Array} shade one a vertex: 1 in the open, less in a crease
 * @property {Float32Array} grow one a vertex: 0..1 along its shape, root to tip, for a horn's rings
 * @property {Float32Array} bend two a vertex: which bone (0 none), and how much of its turn
 * @property {Uint32Array} index
 * @property {ClayBone[]} bones
 * @property {{ port: string, move: Float32Array, lean: Float32Array } | null} key a second port, that reshapes instead of turning: how far each point goes at its full value, and how its normal changes, before any bone turns it
 */

export const clamp = (/** @type {number} */ x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
export const smooth = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ x) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** A soft bump of 1 at `mid`, gone a few widths away. */
export const bump = (/** @type {number} */ x, /** @type {number} */ mid, /** @type {number} */ width) => Math.exp(-(((x - mid) / width) ** 2));
/** A value for a dial of 0..1 through three marks. */
export const dial = (/** @type {number} */ d, /** @type {number} */ low, /** @type {number} */ mid, /** @type {number} */ high) => (d < 0.5 ? lerp(low, mid, d * 2) : lerp(mid, high, d * 2 - 1));
/** A steady scatter for the k-th of a set, 0..1: no randomness, so the same part is the same every time. */
export const scatter = (/** @type {number} */ k, salt = 0) => {
  const x = Math.sin(k * 127.1 + salt * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
};

export const add = (/** @type {V3} */ a, /** @type {V3} */ b, k = 1) => /** @type {V3} */ ([a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]);
export const sub = (/** @type {V3} */ a, /** @type {V3} */ b) => add(a, b, -1);
export const dot = (/** @type {V3} */ a, /** @type {V3} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (/** @type {V3} */ a, /** @type {V3} */ b) => /** @type {V3} */ ([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
export const unit = (/** @type {V3} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return /** @type {V3} */ ([a[0] / l, a[1] / l, a[2] / l]);
};
/** Turn a point about an axis through a pivot. @param {V3} p @param {V3} pivot @param {V3} axis unit @param {number} angle @returns {V3} */
export function turnAbout(p, pivot, axis, angle) {
  const d = sub(p, pivot);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const w = cross(axis, d);
  const k = dot(axis, d) * (1 - c);
  return [pivot[0] + d[0] * c + w[0] * s + axis[0] * k, pivot[1] + d[1] * c + w[1] * s + axis[1] * k, pivot[2] + d[2] * c + w[2] * s + axis[2] * k];
}

// ---- Shapes ------------------------------------------------------------------------------------------

/**
 * A surface by rows: `at(s, t)` for `rows + 1` rows and `round` columns. Wrapped round by default; `first` and `last` say
 * that row is a single point (a pole).
 * @param {number} rows @param {number} round @param {(s: number, t: number) => V3} at
 * @param {{ wrap?: boolean, first?: boolean, last?: boolean, spread?: (u: number) => number }} [o] `spread` spaces the rows
 * @returns {Shape}
 */
export function surface(rows, round, at, { wrap = true, first = false, last = false, spread = (u) => u } = {}) {
  const cols = wrap ? round : round + 1;
  /** @type {Shape} */
  const out = { position: [], index: [], at: [] };
  /** @type {number[]} */
  const start = [];
  for (let i = 0; i <= rows; i++) {
    start.push(out.position.length / 3);
    const s = spread(i / rows);
    const point = (i === 0 && first) || (i === rows && last);
    for (let j = 0; j < (point ? 1 : cols); j++) {
      out.position.push(...at(s, j / round));
      out.at.push(s, j / round);
    }
  }
  for (let i = 0; i < rows; i++) {
    const p0 = i === 0 && first;
    const p1 = i === rows - 1 && last;
    for (let j = 0; j < round; j++) {
      const k = wrap ? (j + 1) % round : j + 1;
      const a = start[i] + (p0 ? 0 : j);
      const b = start[i] + (p0 ? 0 : k);
      const c = start[i + 1] + (p1 ? 0 : j);
      const d = start[i + 1] + (p1 ? 0 : k);
      if (!p0) out.index.push(a, b, d);
      if (!p1) out.index.push(a, d, c);
    }
  }
  return outward(out);
}

/** Wind a shape so it faces out. @param {Shape} s @returns {Shape} */
function outward(s) {
  const P = s.position;
  const n = P.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < P.length; i++) c[i % 3] += P[i] / n;
  let volume = 0;
  for (let i = 0; i < s.index.length; i += 3) {
    const [a, b, d] = [s.index[i], s.index[i + 1], s.index[i + 2]].map((v) => /** @type {V3} */ ([P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]]));
    volume += dot(a, cross(b, d));
  }
  return volume < 0 ? inside(s) : s;
}

/** The same shape facing the other way: a hollow's lining. @param {Shape} s @returns {Shape} */
export function inside(s) {
  for (let i = 0; i < s.index.length; i += 3) [s.index[i + 1], s.index[i + 2]] = [s.index[i + 2], s.index[i + 1]];
  return s;
}

/** A smooth curve through points, by share of its length. @param {V3[]} points @returns {(t: number) => V3} */
export function through(points) {
  const n = points.length;
  const raw = (/** @type {number} */ u) => {
    const x = clamp(u) * (n - 1);
    const i = Math.min(n - 2, Math.floor(x));
    const f = x - i;
    const [b, c] = [points[i], points[i + 1]];
    const a = points[i - 1] ?? add(b, sub(b, c));
    const d = points[i + 2] ?? add(c, sub(c, b));
    return /** @type {V3} */ ([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3)));
  };
  return evenly(raw, 24 * (n - 1));
}

/** A curve walked at an even pace. @param {(u: number) => V3} raw @param {number} [marks] @returns {(t: number) => V3} */
export function evenly(raw, marks = 160) {
  const pts = Array.from({ length: marks + 1 }, (_, i) => raw(i / marks));
  const len = [0];
  for (let i = 1; i <= marks; i++) len.push(len[i - 1] + Math.hypot(...sub(pts[i], pts[i - 1])));
  return (t) => {
    const want = clamp(t) * len[marks];
    let lo = 0;
    let hi = marks;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (len[mid] <= want) lo = mid;
      else hi = mid;
    }
    return raw((lo + (want - len[lo]) / Math.max(1e-9, len[hi] - len[lo])) / marks);
  };
}

/**
 * A plump taper along a curve: closed and flat at its root, rounded off at its tip.
 * @param {(t: number) => V3} curve by share of its length
 * @param {(t: number, a: number) => number} radius at a share of the length and an angle round it (0 on the `side`)
 * @param {{ steps?: number, round?: number, side?: V3, flat?: (t: number) => number, cap?: number, spread?: (u: number) => number }} [o]
 *   `side`: which way angle 0 faces; `flat`: thickness across the side against along it; `cap`: rows in the rounded tip
 * @returns {Shape}
 */
export function sweep(curve, radius, { steps = 24, round = 14, side = [0, 0, 1], flat = () => 1, cap = 4, spread = (u) => u } = {}) {
  const rows = steps + cap;
  /** @type {{ p: V3, u: V3, w: V3, d: V3, t: number, end: number }[]} */
  const frames = [];
  /** @type {V3} */
  let u = side;
  for (let i = 0; i <= steps; i++) {
    const t = spread(i / steps);
    const e = 0.004;
    const d = unit(sub(curve(Math.min(1, t + e)), curve(Math.max(0, t - e))));
    // Carried along without twisting.
    u = unit(add(u, d, -dot(u, d)));
    frames.push({ p: curve(t), u, w: cross(d, u), d, t, end: 0 });
  }
  const last = frames[steps];
  let tipR = 0;
  for (let j = 0; j < round; j++) tipR += radius(1, (j / round) * 2 * Math.PI) / round;
  tipR *= Math.min(1, flat(1));
  for (let k = 1; k <= cap; k++) {
    const a = ((k / cap) * Math.PI) / 2;
    frames.push({ ...last, p: add(last.p, last.d, tipR * Math.sin(a)), end: a });
  }
  // One row more, first, for the root's flat end.
  const shape = surface(rows + 1, round, (s, t) => {
    const i = Math.round(s * (rows + 1));
    if (i === 0) return frames[0].p;
    const f = frames[i - 1];
    const a = t * 2 * Math.PI;
    const r = radius(f.t, a) * Math.cos(f.end);
    return add(add(f.p, f.u, r * Math.cos(a)), f.w, r * flat(f.t) * Math.sin(a));
  }, { first: true, last: true });
  // Paint goes by the share of the curve, not by rows.
  for (let v = 0; v < shape.at.length; v += 2) {
    const i = Math.round(shape.at[v] * (rows + 1));
    shape.at[v] = i === 0 ? 0 : frames[i - 1].t;
  }
  return shape;
}

/**
 * A slab by its outline: two faces from a middle out to a soft rim. `place(a, h)` puts a point of the outline's share
 * (`r` 0 the middle, 1 the rim; `t` round it) on side `h` (-1..1, 0 at the rim itself).
 * @param {number} rings @param {number} round @param {(r: number, t: number, h: number) => V3} place @param {number} [rim] rows round the edge
 * @returns {Shape}
 */
export function slab(rings, round, place, rim = 3) {
  /** @type {[number, number][]} */
  const line = [];
  for (let i = 0; i < rings; i++) line.push([0.9 * (i / rings), 1]);
  for (let k = 0; k <= rim * 2; k++) {
    const a = Math.PI / 2 - (k / (rim * 2)) * Math.PI;
    line.push([0.9 + 0.1 * Math.cos(a), Math.sin(a)]);
  }
  for (let i = rings - 1; i >= 0; i--) line.push([0.9 * (i / rings), -1]);
  const n = line.length - 1;
  const shape = surface(n, round, (s, t) => {
    const [r, h] = line[Math.round(s * n)];
    return place(r, t, h);
  }, { first: true, last: true });
  // Paint by how far out from the middle.
  for (let v = 0; v < shape.at.length; v += 2) shape.at[v] = line[Math.round(shape.at[v] * n)][0];
  return shape;
}

/** An egg. @param {V3} centre @param {V3} r @param {number} [rows] @param {number} [round] */
export const egg = (centre, r, rows = 12, round = 18) =>
  surface(rows, round, (s, t) => {
    const a = s * Math.PI;
    const b = t * 2 * Math.PI;
    return [centre[0] + r[0] * Math.cos(a), centre[1] + r[1] * Math.sin(a) * Math.cos(b), centre[2] + r[2] * Math.sin(a) * Math.sin(b)];
  }, { first: true, last: true });

/** @typedef {{ from: V3, to?: V3, r: number | V3, end?: number, melt?: number, cut?: boolean, apart?: number }} Lump a ball, an egg (`r` of three), or a round cone to `to` ending `end` thick; `melt` how softly it joins what came before; `cut` takes away; lumps of one `apart` number melt with one another and with the rest, never with another number (fingers side by side) */
/**
 * Soft forms melted into one, as clay is: the body's own implicit skin (src/core/anatomy/field.js) on a part's scale.
 * @param {Lump[]} lumps @param {number} cells along the longest side
 * @returns {Shape}
 */
export function melted(lumps, cells) {
  const min = /** @type {V3} */ ([Infinity, Infinity, Infinity]);
  const max = /** @type {V3} */ ([-Infinity, -Infinity, -Infinity]);
  const prims = lumps.map((l) => {
    const to = l.to ?? l.from;
    const r = typeof l.r === "number" ? [l.r, l.r, l.r] : l.r;
    const end = l.end ?? r[0];
    if (!l.cut) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], l.from[k] - r[k], to[k] - end);
        max[k] = Math.max(max[k], l.from[k] + r[k], to[k] + end);
      }
    }
    return /** @type {import("../../../core/anatomy/build.js").Prim} */ ({ kind: typeof l.r === "number" && l.to ? "cone" : "ellipsoid", op: l.cut ? "sub" : "add", a: l.from, b: to, ra: r[0], rb: end, ea: [0, 0], eb: [0, 0], up: [0, 0, 1], r, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], blend: l.melt ?? 0, bone: 0, region: 0, u: [0, 0], volume: 0, group: l.apart ?? 0 });
  });
  const length = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const cell = length / cells;
  const field = compileField({ prims, length, bounds: { min, max } }, { bricks: 12, minRadius: cell * 0.9, margin: cell * 2 });
  const mesh = polygonise(field, cells);
  // Only the vertices still used (crumbs are dropped by their triangles alone).
  /** @type {Map<number, number>} */
  const kept = new Map();
  /** @type {Shape & { normal: number[] }} */
  const out = { position: [], index: [], at: [], normal: [] };
  for (const v of mesh.indices) {
    let i = kept.get(v);
    if (i === undefined) {
      i = kept.size;
      kept.set(v, i);
      for (let k = 0; k < 3; k++) {
        out.position.push(mesh.positions[v * 3 + k]);
        out.normal.push(mesh.normals[v * 3 + k]);
      }
      out.at.push(0, 0);
    }
    out.index.push(i);
  }
  return out;
}

/**
 * A web of `across` by `along` places with a front and a back that meet at the edges: a fin, a frill. `place(u, v, h)`
 * gives a point across (0..1) and out (0 the root, 1 the edge) on side `h` (-1..1, 0 at every edge).
 * @param {number} across @param {number} along @param {(u: number, v: number, h: number) => V3} place @returns {Shape}
 */
export function web(across, along, place) {
  /** @type {Shape} */
  const out = { position: [], index: [], at: [] };
  // Closer together towards the edges, so they round off.
  const near = (/** @type {number} */ q) => lerp(q, 0.5 - 0.5 * Math.cos(Math.PI * q), 0.45);
  const full = (/** @type {number} */ q) => Math.sqrt(Math.max(0, 1 - Math.abs(2 * q - 1) ** 14));
  /** @type {Map<number, number>[]} */
  const id = [new Map(), new Map()];
  for (const side of [0, 1]) {
    for (let i = 0; i <= across; i++) {
      for (let j = 0; j <= along; j++) {
        const key = i * 1000 + j;
        if (side && (i === 0 || i === across || j === 0 || j === along)) {
          id[1].set(key, /** @type {number} */ (id[0].get(key)));
          continue;
        }
        const u = near(i / across);
        const v = near(j / along);
        id[side].set(key, out.position.length / 3);
        out.position.push(...place(u, v, (side ? -1 : 1) * full(u) * full(v)));
        out.at.push(v, u);
      }
    }
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < along; j++) {
        const [a, b, c, d] = [i * 1000 + j, (i + 1) * 1000 + j, (i + 1) * 1000 + j + 1, i * 1000 + j + 1].map((k) => /** @type {number} */ (id[side].get(k)));
        // At two of the corners the usual cut would lay a triangle of the front on one of the back: cut the other way.
        const other = (i === across - 1 && j === 0) || (i === 0 && j === along - 1);
        const quad = other ? [b, c, d, b, d, a] : [a, b, c, a, c, d];
        if (side) for (let q = 0; q < 6; q += 3) out.index.push(quad[q], quad[q + 2], quad[q + 1]);
        else out.index.push(...quad);
      }
    }
  }
  return outward(out);
}

/** Move a shape's points. @param {Shape} shape @param {(p: V3) => V3} to @returns {Shape} */
export function moved(shape, to) {
  for (let i = 0; i < shape.position.length; i += 3) {
    const p = to([shape.position[i], shape.position[i + 1], shape.position[i + 2]]);
    shape.position[i] = p[0];
    shape.position[i + 1] = p[1];
    shape.position[i + 2] = p[2];
  }
  delete shape.normal;
  return outward(shape);
}
/** Raise or press a shape's surface along its own normals. @param {Shape} shape @param {(p: V3, s: number, t: number) => number} by @returns {Shape} */
export function relief(shape, by) {
  const n = shape.normal ?? normalsOf(shape);
  const P = shape.position;
  for (let i = 0, v = 0; i < P.length; i += 3, v += 2) {
    const h = by([P[i], P[i + 1], P[i + 2]], shape.at[v], shape.at[v + 1]);
    for (let k = 0; k < 3; k++) P[i + k] += n[i + k] * h;
  }
  delete shape.normal;
  return shape;
}

/** A soft-cornered block or peg: an egg squared off by `square` (1 an egg, 0.4 nearly a box). @param {V3} centre @param {V3} r @param {number} square @param {number} [rows] @param {number} [round] */
export function peg(centre, r, square, rows = 10, round = 14) {
  const q = (/** @type {number} */ x) => Math.sign(x) * Math.abs(x) ** square;
  return surface(rows, round, (s, t) => {
    const a = s * Math.PI;
    const b = t * 2 * Math.PI;
    return [centre[0] + r[0] * q(Math.sin(a)) * q(Math.cos(b)), centre[1] + r[1] * q(Math.sin(a)) * q(Math.sin(b)), centre[2] + r[2] * q(Math.cos(a))];
  }, { first: true, last: true });
}

/** The same thing on the other side of the middle. @param {Shape} shape */
export const mirrored = (shape) => moved({ ...shape, position: [...shape.position], index: [...shape.index] }, ([x, y, z]) => [x, -y, z]);

// ---- Gathering ---------------------------------------------------------------------------------------

export class Clay {
  /** @param {number} [fine] how finely to draw: 1 for close up, less for far away */
  constructor(fine = 1) {
    this.fine = fine;
    /** @type {number[]} */ this.position = [];
    /** @type {number[]} */ this.normal = [];
    /** @type {number[]} */ this.paint = [];
    /** @type {number[]} */ this.grow = [];
    /** @type {number[]} */ this.bend = [];
    /** @type {number[]} */ this.index = [];
    /** @type {ClayBone[]} */ this.bones = [];
    /** What the reshaping port moves: how far, how its normal changes, from which number of `position` on. @type {{ first: number, move: number[], lean: number[] }[]} */ this.moves = [];
    /** Its name. */
    this.keyPort = "";
  }

  /**
   * Reshape the shape added last as a port goes to its full value (a lip drawn back, a throat filled).
   * @param {string} port one a part @param {Shape} to the same shape, point for point, as it is then
   */
  key(port, to) {
    const first = this.position.length - to.position.length;
    const normal = to.normal ?? normalsOf(to);
    this.moves.push({ first, move: to.position.map((x, i) => x - this.position[first + i]), lean: Array.from(normal, (x, i) => x - this.normal[first + i]) });
    this.keyPort = port;
    return this;
  }

  /** A count of rows or columns at this fineness. @param {number} n @param {number} [least] */
  n(n, least = 4) {
    return Math.max(least, Math.round(n * this.fine));
  }

  /** @param {ClayBone} bone @returns {number} its number, for `add` */
  bone(bone) {
    return this.bones.push(bone);
  }

  /**
   * @param {Shape} shape @param {Slot | Coat} coat
   * @param {number | ((p: V3) => [number, number])} [bone] from `bone()`; or for each point its bone and its share (`limber`)
   * @param {(s: number, t: number, p: V3) => number} [share] how much of its turn a point takes
   */
  add(shape, coat, bone = 0, share = () => 1) {
    /** @type {Coat} */
    const whole = typeof coat === "string" ? { a: coat } : coat;
    const first = this.position.length / 3;
    const normal = shape.normal ?? normalsOf(shape);
    for (let v = 0; v < shape.position.length / 3; v++) {
      const p = /** @type {V3} */ ([shape.position[v * 3], shape.position[v * 3 + 1], shape.position[v * 3 + 2]]);
      const [s, t] = [shape.at[v * 2], shape.at[v * 2 + 1]];
      this.position.push(...p);
      this.grow.push(s);
      const c = whole.lined && s >= whole.lined.from ? whole.lined.coat : whole;
      this.paint.push(SLOTS.indexOf(c.a), SLOTS.indexOf(c.b ?? c.a), c.mix ? clamp(c.mix(s, t, p)) : 0);
      if (typeof bone === "function") this.bend.push(...bone(p));
      else this.bend.push(bone, bone ? clamp(share(s, t, p)) : 0);
    }
    for (const n of normal) this.normal.push(n);
    for (const i of shape.index) this.index.push(first + i);
    return this;
  }

  /**
   * Another part's clay, turned, sized and set down here.
   * @param {Clay} other @param {V3} at @param {[V3, V3, V3]} axes where its x, y and z go @param {number} size
   */
  join(other, at, axes, size) {
    const turn = (/** @type {ArrayLike<number>} */ v, i = 0) => /** @type {V3} */ ([0, 1, 2].map((k) => axes[0][k] * v[i] + axes[1][k] * v[i + 1] + axes[2][k] * v[i + 2]));
    const first = this.position.length / 3;
    const bones = this.bones.length;
    for (const k of other.moves) {
      /** @type {number[]} */ const move = [];
      /** @type {number[]} */ const lean = [];
      for (let i = 0; i < k.move.length; i += 3) {
        move.push(...turn(k.move, i).map((x) => x * size));
        lean.push(...turn(k.lean, i));
      }
      this.moves.push({ first: first * 3 + k.first, move, lean });
      this.keyPort = other.keyPort;
    }
    for (let i = 0; i < other.position.length; i += 3) {
      this.position.push(...add(at, turn(other.position, i), size));
      this.normal.push(...turn(other.normal, i));
    }
    for (const x of other.paint) this.paint.push(x);
    for (const x of other.grow) this.grow.push(x);
    other.bend.forEach((x, i) => this.bend.push(i % 2 === 0 && x ? x + bones : x));
    for (const i of other.index) this.index.push(first + i);
    for (const b of other.bones) this.bones.push({ ...b, parent: b.parent ? b.parent + bones : 0, pivot: add(at, turn(b.pivot), size), axis: turn(b.axis) });
    return this;
  }

  /**
   * A shape a port reshapes: as it is, and as it is at the port's full value.
   * @param {string} port one a part @param {(k: number) => Shape} make at 0 and at 1, point for point the same @param {Slot | Coat} coat
   * @param {number | ((p: V3) => [number, number])} [bone] @param {(s: number, t: number, p: V3) => number} [share]
   */
  morph(port, make, coat, bone, share) {
    return this.add(make(0), coat, bone, share).key(port, make(1));
  }

  /** A thing and its twin across the middle. @param {Shape} shape @param {Slot | Coat} coat @param {[number, number]} [bones] */
  pair(shape, coat, bones = [0, 0]) {
    const twin = mirrored(shape);
    return this.add(shape, coat, bones[0]).add(twin, coat, bones[1]);
  }

  /**
   * Take a pose for the rest, and turn the port about: what was the port's full value is now 0, and the old rest is its 1.
   * @param {string} port @param {number} value how far into the pose @param {string} [name] the port's new name
   */
  pose(port, value, name = port) {
    /** @type {{ pivot: V3, axis: V3, angle: number }[]} each bone as it lies in the pose */
    const laid = [];
    const o = /** @type {V3} */ ([0, 0, 0]);
    /** What a bone's parents do to a point, or to a direction. @param {number} bone @param {V3} p @param {boolean} [way] */
    const carried = (bone, p, way) => {
      for (let b = this.bones[bone - 1].parent ?? 0; b; b = this.bones[b - 1].parent ?? 0) {
        const { pivot, axis, angle, port: q } = this.bones[b - 1];
        if (q === port) p = turnAbout(p, way ? o : pivot, axis, angle * value);
      }
      return p;
    };
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      laid.push({ pivot: carried(i + 1, b.pivot), axis: carried(i + 1, b.axis, true), angle: b.port === port ? -b.angle * value : b.angle });
    }
    for (let v = 0; v < this.position.length / 3; v++) {
      const bone = this.bend[v * 2];
      if (!bone) continue;
      const b = this.bones[bone - 1];
      const turn = b.port === port ? b.angle * value * this.bend[v * 2 + 1] : 0;
      const p = /** @type {V3} */ (this.position.slice(v * 3, v * 3 + 3));
      const n = /** @type {V3} */ (this.normal.slice(v * 3, v * 3 + 3));
      const [q, w] = [carried(bone, turnAbout(p, b.pivot, b.axis, turn)), carried(bone, turnAbout(n, o, b.axis, turn), true)];
      for (let i = 0; i < 3; i++) {
        this.position[v * 3 + i] = q[i];
        this.normal[v * 3 + i] = w[i];
      }
    }
    this.bones = this.bones.map((b, i) => ({ ...b, ...laid[i], port: b.port === port ? name : b.port }));
    return this;
  }

  /** @returns {ClayMesh} */
  done() {
    const position = Float32Array.from(this.position);
    const normal = Float32Array.from(this.normal);
    const index = Uint32Array.from(this.index);
    let key = null;
    if (this.keyPort) {
      key = { port: this.keyPort, move: new Float32Array(position.length), lean: new Float32Array(position.length) };
      for (const { first, move, lean } of this.moves) {
        key.move.set(move, first);
        key.lean.set(lean, first);
      }
    }
    return { position, normal, paint: Float32Array.from(this.paint), grow: Float32Array.from(this.grow), bend: Float32Array.from(this.bend), index, bones: this.bones, key, shade: shadeOf(position, normal, index) };
  }
}

/** Smooth normals, by area. @param {Shape} s @returns {Float32Array} */
export function normalsOf(s) {
  const P = s.position;
  const out = new Float32Array(P.length);
  for (let i = 0; i < s.index.length; i += 3) {
    const [a, b, c] = [s.index[i] * 3, s.index[i + 1] * 3, s.index[i + 2] * 3];
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) out[q + k] += n[k];
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i + k] /= l;
  }
  return out;
}

/** The most points that cast shade on the rest. */
const CASTERS = 700;
/**
 * How open each point is to the light, 0..1: what the rest of the part hides of its sky. Painted in, it is the soft dark in
 * every crease that makes a clay part read, and it falls between pieces that only touch as well as within one.
 * @param {Float32Array} P @param {Float32Array} N @param {Uint32Array} index
 */
function shadeOf(P, N, index) {
  const n = P.length / 3;
  const area = new Float32Array(n);
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const s = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 6;
    for (const q of [a, b, c]) area[q / 3] += s;
  }
  for (let i = 0; i < P.length; i++) {
    min[i % 3] = Math.min(min[i % 3], P[i]);
    max[i % 3] = Math.max(max[i % 3], P[i]);
  }
  const span = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const near = (0.3 * span) ** 2;
  // Every so many points stand for their neighbours.
  const stride = Math.max(1, Math.ceil(n / CASTERS));
  /** @type {number[]} */
  const casters = [];
  /** @type {number[]} */
  const size = [];
  for (let i = 0; i < n; i += stride) {
    let s = 0;
    for (let k = i; k < Math.min(n, i + stride); k++) s += area[k];
    casters.push(i * 3);
    size.push(s / Math.PI);
  }
  const shade = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const [x, y, z, nx, ny, nz] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
    let hid = 0;
    for (let e = 0; e < casters.length; e++) {
      const o = casters[e];
      const dx = P[o] - x;
      const dy = P[o + 1] - y;
      const dz = P[o + 2] - z;
      const up = nx * dx + ny * dy + nz * dz;
      if (up <= 0) continue;
      const to = -(N[o] * dx + N[o + 1] * dy + N[o + 2] * dz);
      if (to <= 0) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      hid += (size[e] * up * to) / (d2 * (d2 + size[e]) * (1 + d2 / near));
    }
    shade[v] = 1 / (1 + 2.6 * hid);
  }
  // Even out the grain of the casters.
  for (let pass = 0; pass < 2; pass++) {
    const sum = Float32Array.from(shade);
    const count = new Float32Array(n).fill(1);
    for (let i = 0; i < index.length; i++) {
      const [a, b] = [index[i], index[i % 3 === 2 ? i - 2 : i + 1]];
      sum[a] += shade[b];
      count[a]++;
    }
    for (let v = 0; v < n; v++) shade[v] = sum[v] / count[v];
  }
  return shade;
}

/**
 * A part's points with its ports at some values, as the vertex shader turns them (clay-material.js): for tests, and for
 * whatever needs to know where a moved part is.
 * @param {ClayMesh} mesh @param {Record<string, number>} ports @returns {Float32Array}
 */
export function bent(mesh, ports) {
  const angles = mesh.bones.map((b) => b.angle * (ports[b.port] ?? 0));
  /** What a bone's parents do to a point. @param {number} bone @param {V3} p @returns {V3} */
  const carried = (bone, p) => {
    for (let b = mesh.bones[bone - 1].parent ?? 0; b; b = mesh.bones[b - 1].parent ?? 0) p = turnAbout(p, mesh.bones[b - 1].pivot, mesh.bones[b - 1].axis, angles[b - 1]);
    return p;
  };
  const out = Float32Array.from(mesh.position);
  const keyed = mesh.key ? (ports[mesh.key.port] ?? 0) : 0;
  if (mesh.key && keyed) for (let i = 0; i < out.length; i++) out[i] += keyed * mesh.key.move[i];
  for (let v = 0; v < out.length / 3; v++) {
    const bone = mesh.bend[v * 2];
    if (!bone) continue;
    const b = mesh.bones[bone - 1];
    const p = /** @type {V3} */ ([out[v * 3], out[v * 3 + 1], out[v * 3 + 2]]);
    out.set(carried(bone, turnAbout(p, b.pivot, b.axis, angles[bone - 1] * mesh.bend[v * 2 + 1])), v * 3);
  }
  return out;
}
