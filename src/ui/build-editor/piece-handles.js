// @ts-check
// The handles of a picked piece and what pulling one does (docs/design/ship-editor.md, "Handles"), for anything built
// of pieces. A solid has a cone on every side to draw it out by and three balls to pinch its ends and bow it; a
// fitting has a cone to a dial and one for its size; both have a ring to turn them. Pure: no DOM, no three.

import { astride, atCopy, formOf, outOf, swung, tidy, wayAt } from "../../core/build/pieces.js";
import { pointAt } from "../../core/build/loft.js";
import { add, scale, turned } from "../../core/build/turn.js";

/** @typedef {import("../../core/build/turn.js").Vec3} Vec3 */
/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/pieces.js").Copy} Copy */
/** What the handles need to know of a kind. @typedef {import("../../core/build/pieces.js").PieceKind & { dials: readonly { name: string }[] }} DialledKind */
/** @typedef {import("../../render/3d/editor-handles.js").HandleSpec} HandleSpec */
/**
 * `name` is what it does: "x+" draws out a side, "form0" sets a morph or dial, "size" the whole, "turnY" turns.
 * @typedef {HandleSpec & { name: string, gain?: number }} PieceHandle
 */
/** @typedef {{ min: ArrayLike<number>, max: ArrayLike<number> }} Box a fitting's own box, at size 1 */

/** The least and most a side of a solid and a fitting may be. @typedef {{ solid: readonly number[], fitting: readonly number[] }} Limits */
const GAP = 0.2;

/** Which way a dial is pulled, by its name; the rest go sideways. */
const DIALS = /** @type {Readonly<Record<string, "x" | "y" | "z" | "back">>} */ (Object.freeze({ Long: "x", Tall: "y", Stalk: "y", Reach: "y", Wide: "z", Span: "z", Sweep: "back", Lean: "back", Curl: "back" }));

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/**
 * @param {Piece} p
 * @param {DialledKind} k
 * @param {Copy} c the copy in hand
 * @param {Box | null} box
 * @param {boolean} axes a ring for each axis
 * @returns {PieceHandle[]}
 */
export function pieceHandles(p, k, c, box, axes) {
  /** @type {PieceHandle[]} */
  const out = [];
  const place = (/** @type {ArrayLike<number>} */ v) => atCopy(c, outOf(p, v));
  const way = (/** @type {ArrayLike<number>} */ v) => wayAt(c, turned(p.turn, v));
  const put = (/** @type {string} */ name, /** @type {"ball" | "cone" | "ring" | "size"} */ shape, /** @type {Vec3} */ at, /** @type {Vec3 | null} */ dir, /** @type {number} */ size, /** @type {string} */ label, /** @type {{ stem?: Vec3, gain?: number }} */ more = {}) =>
    out.push({ key: `${p.id}/${name}`, name, shape, at: place(at), ...(dir ? { dir: way(dir) } : {}), size, label, ...(more.stem ? { stem: place(more.stem) } : {}), ...(more.gain ? { gain: more.gain } : {}) });
  let reach;
  /** @type {Vec3} */
  let middle = [0, 0, 0];
  if (k.loft) {
    const form = formOf(p);
    const [l, h, w] = p.size;
    const mid = k.loft.axis === "x" ? pointAt(k.loft, form, 0.5, 0, 0) : [0, 0, 0];
    put("x+", "cone", [l / 2 + GAP, 0, 0], [1, 0, 0], 0.26, "Length");
    put("x-", "cone", [-l / 2 - GAP, 0, 0], [-1, 0, 0], 0.26, "Length");
    put("y+", "cone", [0, mid[1] + h / 2 + GAP, 0], [0, 1, 0], 0.26, "Height");
    put("y-", "cone", [0, mid[1] - h / 2 - GAP, 0], [0, -1, 0], 0.26, "Height");
    put("z+", "cone", [0, 0, w / 2 + GAP], [0, 0, 1], 0.26, "Width");
    put("z-", "cone", [0, 0, -w / 2 - GAP], [0, 0, -1], 0.26, "Width");
    const flat = k.loft.axis === "x";
    // Beside the ends, where a pinch is seen.
    const nose = pointAt(k.loft, form, 0.9, Math.PI / 2, 1);
    const tail = pointAt(k.loft, form, 0.1, Math.PI / 2, 1);
    put("form0", "ball", add(nose, flat ? [0, 0.12, 0] : [0, 0, 0.12]), flat ? [0, 1, 0] : [0, 0, 1], 0.075, flat ? "Shape of the nose" : "Shape of the top", { stem: nose, gain: 1.6 / Math.max(0.3, flat ? h : w) });
    put("form1", "ball", add(tail, flat ? [0, 0.12, 0] : [0, 0, 0.12]), flat ? [0, 1, 0] : [0, 0, 1], 0.075, flat ? "Shape of the tail" : "Shape of the foot", { stem: tail, gain: 1.6 / Math.max(0.3, flat ? h : w) });
    const side = pointAt(k.loft, form, 0.5, 0.6, 1);
    put("form2", "ball", add(side, flat ? [0, 0.1, 0.1] : [0.1, 0, 0.1]), flat ? [0, -1, 0] : [-1, 0, 0], 0.075, "Bow", { stem: side, gain: 2.2 / Math.max(0.5, flat ? l : h) });
    reach = 0.5 * Math.max(l, h, w) * 0.86;
  } else {
    const s = p.size[0];
    const b = box ?? { min: [-0.5, 0, -0.5], max: [0.5, 0.5, 0.5] };
    const lo = scale(b.min, s);
    const hi = scale(b.max, s);
    const c0 = scale(add(lo, hi), 0.5);
    middle = k.seat === "wing" ? [0, 0, 0] : c0;
    const gap = GAP * 0.8;
    /** @type {Record<string, [Vec3, Vec3]>} */
    const spots = {
      x: [[hi[0] + gap, c0[1], 0], [1, 0, 0]],
      y: [[0, hi[1] + gap, 0], [0, 1, 0]],
      z: [[c0[0], c0[1], hi[2] + gap], [0, 0, 1]],
      back: k.seat === "wing" ? [[lo[0] - gap, 0, hi[2] * 0.85], [-1, 0, 0]] : [[lo[0] - gap, hi[1] * 0.8, 0], [-1, 0, 0]],
    };
    // An engine's bell is at its back.
    if (k.seat === "tail") spots.z = [[lo[0] + 0.1 * s, c0[1], hi[2] + gap], [0, 0, 1]];
    const used = k.dials.map((d) => DIALS[d.name] ?? "z");
    k.dials.forEach((d, i) => {
      let to = used[i];
      if (i === 1 && used[0] === to) to = to === "z" ? "x" : "z";
      put(`form${i}`, "cone", spots[to][0], spots[to][1], 0.22, d.name === "Bell" ? "Width of the bell" : d.name, { gain: 1.7 / s });
      used[i] = to;
    });
    // The size, on a side no dial has taken.
    const free = k.seat === "wing" ? "ahead" : ["y", "z", "x"].find((a) => !used.includes(/** @type {any} */ (a))) ?? "y";
    if (free === "ahead") put("size", "size", [hi[0] + gap, 0, hi[2] * 0.12], [1, 0, 0], 0.24, "Size", { gain: 1.4 });
    else put("size", "size", spots[free][0], spots[free][1], 0.24, "Size", { gain: 1.4 });
    reach = 0.5 * Math.max(hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]) * 0.9;
  }
  // Astride the middle, only a tilt keeps the two sides alike.
  const middling = p.sym === 1 && astride(p, k);
  const ring = (/** @type {string} */ name, /** @type {Vec3} */ dir, /** @type {string} */ label) => put(name, "ring", middle, dir, clamp(reach * 0.62, 0.22, 1), label);
  /** @type {[string, Vec3, string]} */
  const tilt = k.seat === "wing" ? ["turnY", [0, 1, 0], "Swing"] : ["turnZ", [0, 0, 1], "Tilt"];
  if (middling) ring(...tilt);
  else if (axes) {
    ring("turnX", [1, 0, 0], "Roll");
    ring("turnY", [0, 1, 0], "Turn");
    ring("turnZ", [0, 0, 1], "Tilt");
  } else if (k.seat === "wing") ring("turnX", [1, 0, 0], "Raise");
  else if (k.seat === "tail") ring("turnZ", [0, 0, 1], "Tilt");
  else ring("turnY", [0, 1, 0], "Turn");
  return out;
}

/**
 * The piece as a pulled handle leaves it.
 * @param {Piece} p as it was when the handle was taken
 * @param {DialledKind} k
 * @param {Limits} limits
 * @param {string} name
 * @param {number} pull units along the handle's way, or radians round it
 * @param {number} [gain]
 * @returns {Piece}
 */
export function pulled(p, k, limits, name, pull, gain = 1) {
  if (name.startsWith("turn")) {
    const axis = turned(p.turn, name === "turnX" ? [1, 0, 0] : name === "turnY" ? [0, 1, 0] : [0, 0, 1]);
    return swung(p, k, axis, pull);
  }
  if (name.startsWith("form")) {
    const i = Number(name[4]);
    const form = /** @type {[number, number, number]} */ ([...p.form]);
    form[i] = clamp(p.form[i] + pull * gain, -1, 1);
    // A morph all but undone is undone.
    if (Math.abs(form[i]) < 0.045) form[i] = 0;
    return { ...p, form };
  }
  if (name === "size") return sized(p, k, limits, 1 + (pull * gain) / Math.max(0.3, p.size[0]));
  const i = "xyz".indexOf(name[0]);
  const s = name[1] === "+" ? 1 : -1;
  // Across the middle both sides go together; else the far side stays where it is.
  const both = i === 2 && p.sym !== 0 && p.sym !== -1 && astride(p, k);
  const was = p.size[i];
  const now = clamp(was + pull * (both ? 2 : 1), limits.solid[0], limits.solid[1]);
  const size = /** @type {Vec3} */ ([...p.size]);
  size[i] = now;
  if (both) return { ...p, size };
  /** @type {Vec3} */
  const shift = [0, 0, 0];
  shift[i] = (s * (now - was)) / 2;
  return tidy({ ...p, size, at: add(p.at, turned(p.turn, shift)) }, k);
}

/** A piece a share larger or smaller, all ways. @param {Piece} p @param {DialledKind} k @param {Limits} limits @param {number} by @returns {Piece} */
export function sized(p, k, limits, by) {
  const [least, most] = k.loft ? limits.solid : limits.fitting;
  const f = clamp(by, least / Math.min(...p.size), most / Math.max(...p.size));
  return { ...p, size: scale(p.size, f) };
}
