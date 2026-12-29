// @ts-check
// The pieces plants are put together from, in Spore's clay style: thick tapering tubes, lumpy masses of
// leaves, blades, fronds, skirts, turned solids and flowers. Each piece also says how the wind moves it (see
// `Builder`). Pure (no DOM, no three.js): plain arrays, for workers and tests.

import { PG } from "../../../core/plants.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {import("./plant-colour.js").RGB} RGB */
/** @typedef {import("../../../core/rng.js").Rng} Rng */

/**
 * @typedef {object} PlantGeometry
 * @property {Float32Array} position base at the origin, up +y, world units at full growth
 * @property {Float32Array} normal
 * @property {Uint8Array} color four a vertex: sRGB, shaded in the folds, and how much it glows by night
 * @property {Float32Array} sway four a vertex: how far a full gust bends it there, world units; how leafy it is
 *   (under 0.3 a blade, growing to its tip; over, massed leaves); which part of the plant it belongs to, as the
 *   phase that part stirs at; and the pace the plant swings at, radians a second
 * @property {Float32Array} skin four a vertex: where it is on its piece's surface, in that surface's own terms, and
 *   what the surface is (see SKIN)
 * @property {Uint16Array} index
 */

/**
 * How fast a plant of a height swings when a gust lets it go, radians a second: grass shivers more than once a
 * second, a tall tree takes four.
 * @param {number} height world units
 */
export const swingPace = (height) => 9 / Math.sqrt(1 + 1.7 * height);

/**
 * What a piece is covered in, which the shader draws up close (`SURFACE` in flora-shaders.js), and what the three
 * numbers of `skin` mean on it. "Round" is a place round an axis as its cosine and sine, so no seam shows.
 */
export const SKIN = Object.freeze({
  /** Smooth and mottled, with pores; needs no place, only a scale. */
  flesh: 0,
  /** Furrowed bark: round, and along in girths. */
  bark: 1,
  /** A trunk ringed by the scars of old leaves: as bark. */
  rings: 2,
  /** A soft stem with fibres along it: as bark. */
  stalk: 3,
  /** A broad leaf, veined: across -1..1, along in widths, and a number of its own. */
  leaf: 4,
  /** A narrow one, lined along its length: as a leaf. */
  grass: 5,
  /** Leaves massed together; needs no place, only a scale. */
  foliage: 6,
  /** Sprays of needles down a skirt of boughs: round, by how far out. */
  needles: 7,
  /** A ribbed stem with spines down its crests: ribs round, along in girths. */
  spines: 8,
  /** A cap: round, by how far out; the third 0 on top .. 1 among the gills beneath. */
  cap: 9,
  /** Stone; needs no place. */
  rock: 10,
});

/**
 * A kind of skin and how wide its own unit is in the world, in one number: eighths past the point.
 * @param {number} kind see SKIN
 * @param {number} [size] world units, under 8
 */
export const skinOf = (kind, size = 1) => kind + Math.min(7.9, Math.max(0, size)) / 8;

/**
 * Gathers triangles. The wind moves a plant as one, bent the more the higher, and stirs each of its parts a
 * little in its own time: call `startPart` before what moves as one piece (a bough and its leaves). Parts keep
 * their shape: nothing swells, shrinks or ripples like jelly.
 */
export class Builder {
  /** @param {number} [height] the plant's, which sets the pace it swings at */
  constructor(height = 1) {
    this.pace = swingPace(height);
    /** Phase of the part being built; 0 for the stem that holds the rest. */
    this.part = 0;
    this.parts = 0;
    /** How much what is being built glows by night, 0..1. */
    this.glow = 0;
    /** Plain flesh and massed leaves, their marks finer on a small plant. @type {readonly [number, number, number, number]} */
    this.flesh = [0, 0, 0, skinOf(SKIN.flesh, Math.max(0.1, Math.min(1, height * 0.17)))];
    /** @type {readonly [number, number, number, number]} */
    this.foliage = [0, 0, 0, skinOf(SKIN.foliage, Math.max(0.3, Math.min(1, 0.4 + height * 0.09)))];
    /** What tubes are covered in. */
    this.hide = /** @type {number} */ (SKIN.stalk);
    /** @type {number[]} */
    this.position = [];
    /** @type {number[]} */
    this.normal = [];
    /** @type {number[]} */
    this.color = [];
    /** @type {number[]} */
    this.sway = [];
    /** @type {number[]} */
    this.skin = [];
    /** @type {number[]} */
    this.index = [];
  }

  /** What follows stirs in its own time. */
  startPart() {
    this.part = (++this.parts * 2.39996) % (Math.PI * 2);
  }

  /**
   * @param {ArrayLike<number>} p
   * @param {ArrayLike<number>} n
   * @param {ArrayLike<number>} c
   * @param {number} bend
   * @param {number} leafy
   * @param {number} [late] how far behind its part it moves, radians: a wave runs along what trails
   * @param {readonly [number, number, number, number]} [skin] see SKIN; plain flesh if not given
   */
  vertex(p, n, c, bend, leafy, late = 0, skin = this.flesh) {
    this.skin.push(skin[0], skin[1], skin[2], skin[3]);
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0], n[1], n[2]);
    this.color.push(c[0], c[1], c[2], this.glow * 255);
    this.sway.push(bend, leafy, this.part - late, this.pace);
    return this.position.length / 3 - 1;
  }

  /** @returns {PlantGeometry} */
  build() {
    return {
      position: Float32Array.from(this.position),
      normal: Float32Array.from(this.normal),
      color: Uint8Array.from(this.color, (v) => Math.max(0, Math.min(255, Math.round(v)))),
      sway: Float32Array.from(this.sway),
      skin: Float32Array.from(this.skin),
      index: Uint16Array.from(this.index),
    };
  }
}

/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @param {number} t @returns {V3} */
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** @param {V3} a @returns {V3} */
export const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** @param {V3} a @param {V3} b @returns {V3} */
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const TAU = Math.PI * 2;

/** Unit icospheres by times subdivided: directions and triangles. @type {Map<number, { dirs: V3[], tris: number[] }>} */
const spheres = new Map();
/** @param {number} detail */
export function icosphere(detail) {
  const known = spheres.get(detail);
  if (known) return known;
  const t = (1 + Math.sqrt(5)) / 2;
  /** @type {V3[]} */
  const dirs = /** @type {V3[]} */ ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]).map(unit);
  let tris = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  for (let s = 0; s < detail; s++) {
    /** @type {Map<number, number>} */
    const mids = new Map();
    const mid = (/** @type {number} */ a, /** @type {number} */ b) => {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      let m = mids.get(key);
      if (m === undefined) {
        m = dirs.length;
        dirs.push(unit(mix3(dirs[a], dirs[b], 0.5)));
        mids.set(key, m);
      }
      return m;
    };
    const next = [];
    for (let k = 0; k < tris.length; k += 3) {
      const [a, b, c] = [tris[k], tris[k + 1], tris[k + 2]];
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      next.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    tris = next;
  }
  const made = { dirs, tris };
  spheres.set(detail, made);
  return made;
}

/**
 * A mass of leaves: a ball swollen into rounded lumps, dark in the creases between them and beneath.
 * @param {Builder} b
 * @param {object} o
 * @param {V3} o.at
 * @param {number} o.radius
 * @param {number} o.flat height over width
 * @param {number} o.detail times the icosphere is divided
 * @param {number} o.lumps how far the lumps stand out, share of the radius
 * @param {Rng} o.rng
 * @param {import("./plant-colour.js").PlantPalette} o.palette
 * @param {number} o.bend sway at its middle
 * @param {number} o.high 0..1 how high in the crown it sits: the top gets the light
 * @param {boolean} [o.open] leave out its underside, which nothing sees from afar
 * @param {number} [o.sprigs] leaves that stand out from it, so its outline is leaves too
 * @param {number} [o.leaf] how long those are, world units
 */
export function clump(b, { at, radius, flat, detail, lumps, rng, palette, bend, high, open = false, sprigs = 0, leaf = 0.2 }) {
  const { dirs, tris } = icosphere(detail);
  // Lump centres spread over the ball by a jittered spiral, so none leaves a bald side.
  const count = detail >= 2 ? 13 : 7;
  /** @type {V3[]} */
  const centres = [];
  const turn = rng.next() * TAU;
  for (let k = 0; k < count; k++) {
    const y = 1 - (2 * (k + 0.5)) / count + rng.range(-0.1, 0.1);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = turn + k * 2.39996 + rng.range(-0.25, 0.25);
    centres.push(unit([Math.cos(a) * r, y, Math.sin(a) * r]));
  }
  const first = b.position.length / 3;
  /** @type {V3[]} */
  const points = [];
  const crease = [];
  for (const d of dirs) {
    let best = -1;
    let second = -1;
    for (const c of centres) {
      const v = d[0] * c[0] + d[1] * c[1] + d[2] * c[2];
      if (v > best) {
        second = best;
        best = v;
      } else if (v > second) second = v;
    }
    // 0 where two lumps meet .. 1 at a lump's top.
    const top = Math.min(1, (best - second) * 3.2);
    const round = Math.sqrt(top);
    const r = radius * (1 - lumps + lumps * (0.25 + 0.75 * round));
    // Flatter below than above, as crowns are.
    const under = d[1] < 0 ? 0.72 : 1;
    points.push([at[0] + d[0] * r, at[1] + d[1] * r * flat * under, at[2] + d[2] * r]);
    crease.push(round);
  }
  // Normals from the lumpy surface itself, eased towards the ball's so the clay stays soft.
  const normals = points.map(() => /** @type {V3} */ ([0, 0, 0]));
  for (let k = 0; k < tris.length; k += 3) {
    const [p, q, r] = [points[tris[k]], points[tris[k + 1]], points[tris[k + 2]]];
    const n = cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]);
    for (let c = 0; c < 3; c++) {
      const m = normals[tris[k + c]];
      m[0] += n[0];
      m[1] += n[1];
      m[2] += n[2];
    }
    if (open && dirs[tris[k]][1] + dirs[tris[k + 1]][1] + dirs[tris[k + 2]][1] < -1.5) continue;
    b.index.push(first + tris[k], first + tris[k + 1], first + tris[k + 2]);
  }
  for (let k = 0; k < points.length; k++) {
    const d = dirs[k];
    const n = unit(mix3(unit([d[0], d[1] / flat, d[2]]), unit(normals[k]), detail >= 2 ? 0.65 : 0.42));
    const lit = Math.max(0, Math.min(1, 0.32 + 0.4 * d[1] + 0.34 * high));
    const c = mix3(mix3(palette.deep, palette.leaf, 0.2 + 0.8 * lit), palette.young, Math.max(0, d[1]) * crease[k] * (0.2 + 0.45 * high));
    const fold = 0.62 + 0.38 * crease[k];
    b.vertex(points[k], n, [c[0] * fold, c[1] * fold, c[2] * fold], bend, 0.6 + 0.4 * crease[k], 0, b.foliage);
  }
  for (let q = 0; q < sprigs; q++) {
    // Anywhere on it: somewhere in one of its triangles.
    const k = rng.int(0, tris.length / 3) * 3;
    const [u, v] = [rng.next(), rng.next()];
    const w = u + v > 1 ? [1 - u, 1 - v, u + v - 1] : [u, v, 1 - u - v];
    const mean = (/** @type {V3[]} */ list) => /** @type {V3} */ ([0, 1, 2].map((i) => w[0] * list[tris[k]][i] + w[1] * list[tris[k + 1]][i] + w[2] * list[tris[k + 2]][i]));
    const d = unit(mean(dirs));
    const root = mean(points);
    const spin = rng.next() * TAU;
    const long = leaf * rng.range(0.7, 1.25);
    const tint = rng.range(0.25, 1);
    if (d[1] < -0.55) continue;
    // Off the surface at a slant, any way round, tips a little down.
    const out = unit([d[0], d[1] / flat, d[2]]);
    const a = unit(cross(out, Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const c = cross(out, a);
    const along = unit(/** @type {V3} */ ([0, 1, 2].map((i) => out[i] * 0.75 + a[i] * Math.cos(spin) + c[i] * Math.sin(spin) - (i === 1 ? 0.25 : 0))));
    const across = unit(cross(along, out));
    // Lit mostly as the mass it stands on, so it reads as part of it.
    const face = unit(mix3(out, cross(across, along), 0.35));
    const lit = Math.max(0, Math.min(1, 0.4 + 0.4 * d[1] + 0.3 * high));
    const colour = mix3(mix3(palette.deep, palette.leaf, 0.3 + 0.7 * lit), palette.young, tint * (0.2 + 0.5 * lit));
    const foot = /** @type {V3} */ ([0, 1, 2].map((i) => root[i] - along[i] * long * 0.25));
    const put = (/** @type {number} */ f, /** @type {number} */ w) => b.vertex([0, 1, 2].map((i) => foot[i] + along[i] * long * f + across[i] * long * w), face, colour, bend, 0.7, 0, [w * 3.6, f * 1.8, tint, skinOf(SKIN.leaf, long * 0.28)]);
    const [p0, p1, p2, p3] = [put(0, 0), put(0.55, 0.28), put(1.1, 0), put(0.55, -0.28)];
    b.index.push(p0, p1, p2, p0, p2, p3);
  }
}

/** A tube's middling radius, by which its skin is scaled. @param {number[]} radii */
const girthOf = (radii) => Math.max(1e-3, radii.reduce((a, r) => a + r, 0) / radii.length);

/**
 * A tapering tube along a path: trunks, branches, stalks.
 * @param {Builder} b
 * @param {V3[]} path
 * @param {number[]} radii one a path point
 * @param {number} sides
 * @param {(t: number) => ArrayLike<number>} colour
 * @param {(t: number) => number} bend
 * @param {number} [late] how far its end lags its beginning, radians
 */
export function tube(b, path, radii, sides, colour, bend, late = 0) {
  const rows = path.length;
  const first = b.position.length / 3;
  const girth = girthOf(radii);
  const skin = skinOf(b.hide, girth);
  let gone = 0;
  /** @type {V3} */
  let side = [1, 0, 0];
  for (let k = 0; k < rows; k++) {
    if (k > 0) gone += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1], path[k][2] - path[k - 1][2]) / girth;
    const along = unit(/** @type {V3} */ ([0, 1, 2].map((c) => path[Math.min(rows - 1, k + 1)][c] - path[Math.max(0, k - 1)][c])));
    const d = side[0] * along[0] + side[1] * along[1] + side[2] * along[2];
    side = unit([side[0] - along[0] * d, side[1] - along[1] * d, side[2] - along[2] * d]);
    const other = cross(along, side);
    const t = k / (rows - 1);
    const c = colour(t);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * TAU;
      const n = unit(/** @type {V3} */ ([0, 1, 2].map((q) => side[q] * Math.cos(a) + other[q] * Math.sin(a))));
      b.vertex([path[k][0] + n[0] * radii[k], path[k][1] + n[1] * radii[k], path[k][2] + n[2] * radii[k]], n, c, bend(t), 0, late * t, [Math.cos(a), Math.sin(a), gone, skin]);
    }
  }
  for (let k = 0; k < rows - 1; k++) {
    for (let s = 0; s < sides; s++) {
      const a = first + k * sides + s;
      const c = first + k * sides + ((s + 1) % sides);
      b.index.push(a, c, a + sides, c, c + sides, a + sides);
    }
  }
}

/**
 * A leaf blade: a strip along an arching midrib, folded a little along it. Drawn from both sides.
 * @param {Builder} b
 * @param {object} o
 * @param {V3} o.from its base
 * @param {number} o.heading radians about +y
 * @param {number} o.rise angle it leaves the stem at, radians from level
 * @param {number} o.length
 * @param {number} o.width
 * @param {number} o.arch how far it bends over along its length, radians
 * @param {number} o.segments
 * @param {number} o.widest where along it the blade is widest, 0..1
 * @param {ArrayLike<number>} o.base colour at its base
 * @param {ArrayLike<number>} o.tip and at its tip
 * @param {number} o.bend sway at its base
 * @param {number} [o.fold] depth of the crease along the midrib, share of the width; 0 for a flat blade
 * @param {number} [o.blunt] width left at the tip, share of the widest: a blade of few pieces that ended in a
 *   point would be a spike
 * @param {number} [o.limp] how far a full gust carries its tip, share of its length
 * @param {number} [o.late] how far its tip lags its base, radians: long ones stream
 */
export function blade(b, { from, heading, rise, length, width, arch, segments, widest, base, tip, bend, fold = 0.35, blunt = 0.04, limp = 0.14, late = 0.6 }) {
  b.startPart();
  const out = /** @type {V3} */ ([Math.cos(heading), 0, Math.sin(heading)]);
  const side = /** @type {V3} */ ([-out[2], 0, out[0]]);
  const across = fold > 0 ? 3 : 2;
  // Broad ones are veined out from the midrib, narrow ones lined along their length.
  const skin = skinOf(length < width * 6 ? SKIN.leaf : SKIN.grass, width / 2);
  const own = (heading * 7.31 + length * 3.7) % 1;
  const first = b.position.length / 3;
  let x = 0;
  let y = 0;
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const a = rise - arch * t * t;
    if (k > 0) {
      x += (Math.cos(a) * length) / segments;
      y += (Math.sin(a) * length) / segments;
    }
    const p = t < widest ? t / widest : (1 - t) / (1 - widest);
    const w = (width / 2) * (k === segments ? blunt : Math.max(k === 0 ? 0.16 : 0.1, Math.sin((Math.min(1, p) * Math.PI) / 2)));
    // The blade's own up: square to its midrib.
    const up = /** @type {V3} */ ([-Math.sin(a) * out[0], Math.cos(a), -Math.sin(a) * out[2]]);
    const c = mix3(base, tip, t);
    for (let s = 0; s < across; s++) {
      const q = across === 3 ? s - 1 : s * 2 - 1;
      const lift = across === 3 && q !== 0 ? fold * w : 0;
      const n = unit([up[0] - side[0] * q * fold, up[1] - side[1] * q * fold, up[2] - side[2] * q * fold]);
      const rib = across === 3 && q === 0 ? 0.8 : 1;
      b.vertex(
        [from[0] + out[0] * x + side[0] * q * w + up[0] * lift, from[1] + y + up[1] * lift, from[2] + out[2] * x + side[2] * q * w + up[2] * lift],
        n,
        [c[0] * rib, c[1] * rib, c[2] * rib],
        bend + t * t * length * limp,
        // Under the least of a clump's, by which the shader knows a blade from massed leaves.
        t * 0.28,
        t * late,
        [q, (t * length) / width, own, skin],
      );
    }
  }
  for (let k = 0; k < segments; k++) {
    for (let s = 0; s < across - 1; s++) {
      const a = first + k * across + s;
      b.index.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
    }
  }
}

/**
 * A skirt of drooping boughs: one tier of a spire.
 * @param {Builder} b
 * @param {number} y height of its rim
 * @param {number} rise from the rim to where it meets the stem
 * @param {number} radius
 * @param {number} sides
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {number} high 0..1 how high in the tree
 * @param {number} bend
 * @param {Rng} rng
 * @param {V3} lean the stem's shift at this height
 */
export function skirt(b, y, rise, radius, sides, palette, high, bend, rng, lean) {
  b.startPart();
  const rows = [
    [0.12, 1, 1],
    [0.62, 0.42, 0.85],
    [1, 0, 0.45],
    [0.5, 0.1, 0],
  ];
  const first = b.position.length / 3;
  const wob = Array.from({ length: sides }, (_, s) => (s & 1 ? 0.86 : 1.06) + rng.range(-0.06, 0.06));
  const twist = rng.next() * TAU;
  for (const [out, up, light] of rows) {
    for (let s = 0; s < sides; s++) {
      const a = twist + (s / sides) * TAU;
      const r = radius * out * (out > 0.5 ? wob[s] : 1);
      // The outer boughs' tips hang lower.
      const drop = out === 1 ? (wob[s] - 0.9) * rise * 0.4 : 0;
      const n = light > 0 ? unit([Math.cos(a) * rise, radius * 0.75, Math.sin(a) * rise]) : unit([Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3]);
      const c = mix3(palette.deep, light > 0.8 ? palette.leaf : mix3(palette.leaf, palette.young, 0.5 + 0.5 * high), light > 0 ? 0.35 + 0.5 * light * 0.6 + 0.35 * high : 0.05);
      b.vertex([lean[0] + Math.cos(a) * r, y + up * rise - drop, lean[2] + Math.sin(a) * r], n, c, bend, out, 0, [Math.cos(a) * out, Math.sin(a) * out, high, skinOf(SKIN.needles, radius)]);
    }
  }
  for (let k = 0; k < rows.length - 1; k++) {
    for (let s = 0; s < sides; s++) {
      const a = first + k * sides + s;
      const c = first + k * sides + ((s + 1) % sides);
      b.index.push(a, c, a + sides, c, c + sides, a + sides);
    }
  }
}

/** Small round fruit or flowers. @param {Builder} b @param {V3} at @param {number} r @param {ArrayLike<number>} c @param {number} bend @param {number} [detail] */
export function bead(b, at, r, c, bend, detail = 0) {
  const { dirs, tris } = icosphere(detail);
  const first = b.position.length / 3;
  for (const d of dirs) {
    const f = 0.75 + 0.25 * d[1];
    b.vertex([at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r], d, [c[0] * f, c[1] * f, c[2] * f], bend, 0.2);
  }
  for (const t of tris) b.index.push(first + t);
}


/**
 * A ribbed stem, as cacti have: a tube whose sides stand out and in by turns, closed over at the top.
 * @param {Builder} b
 * @param {V3[]} path
 * @param {number[]} radii
 * @param {number} ribs
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {(t: number) => number} bend
 */
export function ribbed(b, path, radii, ribs, palette, bend) {
  const rows = path.length;
  const sides = ribs * 2;
  const wide = sides + 1;
  const first = b.position.length / 3;
  const girth = girthOf(radii);
  const skin = skinOf(SKIN.spines, girth);
  let gone = 0;
  /** @type {V3} */
  let side = [1, 0, 0];
  for (let k = 0; k < rows; k++) {
    const along = unit(/** @type {V3} */ ([0, 1, 2].map((c) => path[Math.min(rows - 1, k + 1)][c] - path[Math.max(0, k - 1)][c])));
    const d = side[0] * along[0] + side[1] * along[1] + side[2] * along[2];
    side = unit([side[0] - along[0] * d, side[1] - along[1] * d, side[2] - along[2] * d]);
    const other = cross(along, side);
    const t = k / (rows - 1);
    if (k > 0) gone += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1], path[k][2] - path[k - 1][2]) / girth;
    // The top turns up to the sky as the stem closes.
    const cap = k > 0 ? Math.max(0, Math.min(1, (radii[k - 1] - radii[k]) / (radii[k - 1] || 1))) : 0;
    // The first side comes round again as the last, for the ribs to be counted.
    for (let s = 0; s < wide; s++) {
      const a = (s / sides) * TAU;
      const crest = s % 2 === 0;
      const n = /** @type {V3} */ ([0, 1, 2].map((q) => side[q] * Math.cos(a) + other[q] * Math.sin(a)));
      const r = radii[k] * (crest ? 1 : 0.76);
      const c = mix3(palette.deep, crest ? palette.young : palette.leaf, crest ? 0.55 + 0.35 * t : 0.25 + 0.3 * t);
      b.vertex([path[k][0] + n[0] * r, path[k][1] + n[1] * r, path[k][2] + n[2] * r], unit(mix3(n, along, cap)), c, bend(t), 0, 0, [s / 2, gone, cap, skin]);
    }
  }
  for (let k = 0; k < rows - 1; k++) {
    for (let s = 0; s < sides; s++) {
      const a = first + k * wide + s;
      b.index.push(a, a + 1, a + wide, a + 1, a + 1 + wide, a + wide);
    }
  }
}

/** Radii of a stem that swells from its foot and closes in a dome. @param {number} rows @param {number} r @param {number} [foot] */
export const domed = (rows, r, foot = 0.8) => Array.from({ length: rows }, (_, k) => {
  const t = k / (rows - 1);
  return r * (t < 0.72 ? foot + (1 - foot) * Math.min(1, t * 2.4) : Math.sqrt(Math.max(0.0004, 1 - ((t - 0.72) / 0.28) ** 2)));
});

/**
 * A smooth lump, wider one way than another: a cactus pad, a seed pod.
 * @param {Builder} b
 * @param {V3} at
 * @param {V3} size half its width, height and depth
 * @param {number} heading radians its width is turned about +y
 * @param {number} lean radians it leans over towards its heading's side
 * @param {ArrayLike<number>} low
 * @param {ArrayLike<number>} high
 * @param {number} detail
 * @param {number} bend
 */
export function lump(b, at, size, heading, lean, low, high, detail, bend) {
  const { dirs, tris } = icosphere(detail);
  const first = b.position.length / 3;
  const [ch, sh, cl, sl] = [Math.cos(heading), Math.sin(heading), Math.cos(lean), Math.sin(lean)];
  const place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    const u = x * cl + y * sl;
    return /** @type {V3} */ ([u * ch - z * sh, y * cl - x * sl, u * sh + z * ch]);
  };
  for (const d of dirs) {
    const q = place(d[0] * size[0], d[1] * size[1], d[2] * size[2]);
    const n = unit(place(d[0] / size[0], d[1] / size[1], d[2] / size[2]));
    b.vertex([at[0] + q[0], at[1] + q[1], at[2] + q[2]], n, mix3(low, high, 0.5 + 0.5 * d[1]), bend, 0.2);
  }
  for (const t of tris) b.index.push(first + t);
}

/**
 * A fern's frond or a palm's: leaflets in pairs down an arching midrib.
 * @param {Builder} b
 * @param {object} o
 * @param {V3} o.from
 * @param {number} o.heading
 * @param {number} o.rise
 * @param {number} o.length
 * @param {number} o.width across the widest leaflets
 * @param {number} o.arch
 * @param {number} o.pairs
 * @param {ArrayLike<number>} o.base
 * @param {ArrayLike<number>} o.tip
 * @param {number} o.bend
 * @param {number} o.hang how far the leaflets droop from the midrib, 0..1
 */
export function frond(b, { from, heading, rise, length, width, arch, pairs, base, tip, bend, hang }) {
  b.startPart();
  const out = /** @type {V3} */ ([Math.cos(heading), 0, Math.sin(heading)]);
  const side = /** @type {V3} */ ([-out[2], 0, out[0]]);
  let x = 0;
  let y = 0;
  const steps = pairs + 1;
  const stem = /** @type {const} */ ([1, 0, 0, skinOf(SKIN.stalk, width * 0.03)]);
  let last = -1;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const a = rise - arch * t * t;
    if (k > 0) {
      x += (Math.cos(a) * length) / steps;
      y += (Math.sin(a) * length) / steps;
    }
    const at = /** @type {V3} */ ([from[0] + out[0] * x, from[1] + y, from[2] + out[2] * x]);
    const up = /** @type {V3} */ ([-Math.sin(a) * out[0], Math.cos(a), -Math.sin(a) * out[2]]);
    const ahead = /** @type {V3} */ ([Math.cos(a) * out[0], Math.sin(a), Math.cos(a) * out[2]]);
    const c = mix3(base, tip, t);
    const sway = bend + t * t * length * 0.13;
    // The midrib, a thin strip.
    const rib = width * 0.035 * (1 - t * 0.8);
    const l = b.vertex([at[0] - side[0] * rib, at[1], at[2] - side[2] * rib], up, mix3(c, [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], 0.6), sway, t * 0.28, 0, stem);
    const r = b.vertex([at[0] + side[0] * rib, at[1], at[2] + side[2] * rib], up, mix3(c, [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6], 0.6), sway, t * 0.28, 0, stem);
    if (last >= 0) b.index.push(last, last + 1, l, last + 1, r, l);
    last = l;
    if (k === 0 || k > pairs) continue;
    const reach = (width / 2) * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86));
    const deep = (length / steps) * 0.62;
    for (const q of [-1, 1]) {
      const end = /** @type {V3} */ ([0, 1, 2].map((i) => at[i] + side[i] * q * reach + ahead[i] * reach * 0.42 - up[i] * reach * hang));
      const n = unit(/** @type {V3} */ ([0, 1, 2].map((i) => up[i] + side[i] * q * hang)));
      const own = (k * 0.618 + q * 0.21 + 1) % 1;
      const skin = skinOf(SKIN.leaf, deep);
      const p0 = b.vertex([at[0] - ahead[0] * deep, at[1] - ahead[1] * deep, at[2] - ahead[2] * deep], n, [c[0] * 0.78, c[1] * 0.78, c[2] * 0.78], sway, t * 0.28, 0, [-1, 0, own, skin]);
      const p1 = b.vertex([at[0] + ahead[0] * deep, at[1] + ahead[1] * deep, at[2] + ahead[2] * deep], n, c, sway, t * 0.28, 0, [1, 0, own, skin]);
      const p2 = b.vertex(end, n, mix3(c, tip, 0.5), sway * 1.05, 0.28, 0, [0, reach / (deep * 2), own, skin]);
      if (q > 0) b.index.push(p0, p2, p1);
      else b.index.push(p0, p1, p2);
    }
  }
}

/**
 * A flower. Which kind is a matter of the species' look: a bead, a ring of petals, a hanging bell or a spike.
 * @param {Builder} b
 * @param {V3} at
 * @param {number} r
 * @param {number} kind 0..3
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {number} bend
 * @param {number} lod
 */
export function flower(b, at, r, kind, palette, bend, lod) {
  const c = palette.bloom;
  const dark = /** @type {RGB} */ ([c[0] * 0.62, c[1] * 0.55, c[2] * 0.62]);
  if (kind === 1 && lod === 0) {
    const petals = 7;
    for (let k = 0; k < petals; k++) blade(b, { from: at, heading: (k / petals) * TAU, rise: 0.42, length: r * 1.9, width: r * 1.15, arch: 0.7, segments: 2, widest: 0.62, base: dark, tip: c, bend, fold: 0, blunt: 0.5 });
    bead(b, [at[0], at[1] + r * 0.16, at[2]], r * 0.5, palette.pollen, bend);
  } else if (kind === 2 && lod === 0) {
    const sides = 7;
    const rows = [[0.1, 0.5], [0.62, 0.32], [0.72, -0.35], [1.1, -0.85]];
    const first = b.position.length / 3;
    for (const [w, y] of rows) {
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU;
        b.vertex([at[0] + Math.cos(a) * w * r, at[1] + y * r, at[2] + Math.sin(a) * w * r], unit([Math.cos(a), 0.35, Math.sin(a)]), mix3(c, dark, (y + 0.85) / 1.6), bend, 0.2);
      }
    }
    for (let k = 0; k < rows.length - 1; k++) for (let s = 0; s < sides; s++) {
      const a = first + k * sides + s;
      const d = first + k * sides + ((s + 1) % sides);
      b.index.push(a, d, a + sides, d, d + sides, a + sides);
    }
  } else if (kind === 3) {
    const n = lod ? 2 : 4;
    for (let k = 0; k < n; k++) bead(b, [at[0], at[1] + (k * 2.6 * r) / n - r * 0.3, at[2]], r * (0.72 - (0.42 * k) / n), mix3(dark, c, (k + 1) / n), bend);
  } else bead(b, at, r, c, bend, lod ? 0 : 1);
}
/** The kind of flower a species bears. @param {ArrayLike<number>} g */
export const flowerKind = (g) => Math.min(3, Math.floor(((g[PG.bark] * 2.7 + g[PG.bloomHue]) % 1) * 4));

/**
 * How far a full gust bends a plant at a height, world units: nothing at its foot, the more the limper it is.
 * @param {number} y
 * @param {number} height the plant's
 * @param {number} limp how far its top goes, share of its height
 */
export const bendAt = (y, height, limp) => Math.pow(Math.max(0, y / height), 1.6) * height * limp;
/** How limp a tree's stem is, and a shrub's: wood stiffens both. @param {number} wood */
export const treeLimp = (wood) => 0.052 - 0.03 * wood;
/** @param {number} wood */
export const shrubLimp = (wood) => 0.13 - 0.075 * wood;

/**
 * A solid of revolution about any axis: caps, cups, bladders, discs, bulbs.
 * @param {Builder} b
 * @param {object} o
 * @param {V3} o.at where its axis starts
 * @param {V3} [o.axis] which way it stands; up if not given
 * @param {readonly (readonly [number, number])[]} o.profile radius and height along the axis, from its foot up the
 *   outside (and, for a cup, over the rim and down inside)
 * @param {number} o.sides
 * @param {(row: number, side: number) => ArrayLike<number>} o.colour
 * @param {number} o.bend
 * @param {number} [o.leafy]
 * @param {(angle: number, row: number) => number} [o.wave] what each point's radius is multiplied by
 */
export function lathe(b, { at, axis = [0, 1, 0], profile, sides, colour, bend, leafy = 0.2, wave }) {
  const up = unit(axis);
  const side = unit(Math.abs(up[1]) > 0.95 ? cross([0, 0, 1], up) : cross([0, 1, 0], up));
  const other = cross(side, up);
  const first = b.position.length / 3;
  const rows = profile.length;
  for (let q = 0; q < rows; q++) {
    const [r, y] = profile[q];
    // Square to the outline, which runs up the outside.
    const lo = profile[Math.max(0, q - 1)];
    const hi = profile[Math.min(rows - 1, q + 1)];
    const len = Math.hypot(hi[1] - lo[1], hi[0] - lo[0]) || 1;
    const nr = (hi[1] - lo[1]) / len;
    const ny = -(hi[0] - lo[0]) / len;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * TAU;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const w = r * (wave ? wave(a, q) : 1);
      /** @type {V3} */
      const p = [0, 0, 0];
      /** @type {V3} */
      const n = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const out = side[k] * c + other[k] * d;
        p[k] = at[k] + out * w + up[k] * y;
        n[k] = out * nr + up[k] * ny;
      }
      b.vertex(p, unit(n), colour(q, s), bend, leafy);
    }
  }
  for (let q = 0; q < rows - 1; q++) {
    for (let s = 0; s < sides; s++) {
      const i = first + q * sides + s;
      const j = first + q * sides + ((s + 1) % sides);
      b.index.push(i, i + sides, j, j, i + sides, j + sides);
    }
  }
}

/**
 * A fan or a sail: a thin sheet spread from a foot, pleated along its rays.
 * @param {Builder} b
 * @param {object} o
 * @param {V3} o.at its foot
 * @param {number} o.heading radians about +y its plane is turned
 * @param {number} o.lean radians it leans back from upright
 * @param {number} o.radius
 * @param {number} o.from first ray's angle, radians from straight up
 * @param {number} o.to last ray's
 * @param {number} o.rays
 * @param {number} o.rings
 * @param {number} o.pleat depth of its folds, share of the radius
 * @param {(out: number, across: number, ray: number) => ArrayLike<number>} o.colour
 * @param {number} o.bend sway at its foot
 * @param {number} o.limp how far a full gust carries its rim, share of its radius
 * @param {(across: number) => number} [o.edge] how far out the rim is along each ray, share of the radius
 */
export function fan(b, { at, heading, lean, radius, from, to, rays, rings, pleat, colour, bend, limp, edge }) {
  b.startPart();
  const right = /** @type {V3} */ ([Math.cos(heading), 0, Math.sin(heading)]);
  const back = /** @type {V3} */ ([-right[2], 0, right[0]]);
  const up = /** @type {V3} */ ([back[0] * Math.sin(lean), Math.cos(lean), back[2] * Math.sin(lean)]);
  const face = cross(right, up);
  const first = b.position.length / 3;
  for (let q = 0; q <= rings; q++) {
    const out = q / rings;
    for (let k = 0; k <= rays; k++) {
      const across = k / rays;
      const a = from + (to - from) * across;
      const r = radius * out * (edge ? 1 + (edge(across) - 1) * out : 1);
      const fold = (k & 1 ? 1 : -1) * pleat * radius * out;
      const x = Math.sin(a) * r;
      const y = Math.cos(a) * r;
      const p = /** @type {V3} */ ([0, 1, 2].map((i) => at[i] + right[i] * x + up[i] * y + face[i] * fold));
      b.vertex(p, face, colour(out, across, k), bend + out * out * radius * limp, out * 0.28, out * 0.9 + across * 0.8, [k - rays / 2, out * 2, 0.5, skinOf(SKIN.grass, radius / rays)]);
    }
  }
  for (let q = 0; q < rings; q++) {
    for (let k = 0; k < rays; k++) {
      const i = first + q * (rays + 1) + k;
      const j = i + rays + 1;
      b.index.push(i, i + 1, j, i + 1, j + 1, j);
    }
  }
}
