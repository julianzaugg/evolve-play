// @ts-check
// Where a part drawn by code stands on a body's skin, and the boss of the body's own flesh it stands in, so the skin
// rises to meet it (docs/design/rigblocks.md, "Parts sit on the skin"). Pure: the skin's mesher takes the bosses.

import { REGION } from "../../../core/anatomy/build.js";
import { bodySurfaceOnRay, placementAt, spinePoint } from "../../../core/anatomy/placement.js";
import { bodyCoords } from "../skin-weights.js";
import { add, cross, dot, smooth, sub, turnAbout, unit } from "./clay.js";

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../../core/anatomy/build.js").Prim} Prim */
/** @typedef {import("./clay.js").V3} V3 */
/** @typedef {import("./parts.js").ClayPart} ClayPart */

/**
 * @typedef {object} Seat
 * @property {V3} at the root, on the skin, in the creature's space
 * @property {[V3, V3, V3]} axes where the part's x (out), y and z (ahead) go; for the right one of a pair y is turned about, so the part is mirrored
 * @property {number} size metres per unit
 * @property {number} bone the body's bone it rides
 * @property {import("./clay-material.js").Rooted} root
 */

/**
 * A place on the skin.
 * @param {Anatomy} anatomy
 * @param {{ at: number, around: number, size: number, side?: number, spin?: number, lean?: number, sink?: number, tip?: number }} put `at` 0 the nose to 1 the tail, `around` 0 the back to 1
 *   the belly, `side` 1 left or -1 right, `size` a share of the body's scale, `spin` about its own x, `lean` that much of the way from square on the skin to straight up, `sink` into the skin (in its own units), `tip` radians from there over towards the nose, for the front of the face
 * @returns {Seat}
 */
export function seatOf(anatomy, { at, around, size, side = 1, spin = 0, lean = 0, sink = 0, tip = 0 }) {
  const s = spinePoint(anatomy, at, 0);
  const a = Math.PI * around;
  const [c, f] = [Math.cos(tip), -Math.sin(tip)];
  const out = unit([c * s.up[0] * Math.cos(a) + f * s.tangent[0], c * side * Math.sin(a) + f * s.tangent[1], c * s.up[2] * Math.cos(a) + f * s.tangent[2]]);
  const far = 6 * Math.max(s.depth, s.width) + 0.2 * anatomy.scale;
  const skin = (/** @type {V3} */ off) => bodySurfaceOnRay(anatomy, add(add(s.p, off), out, far), [-out[0], -out[1], -out[2]]);
  const p = skin([0, 0, 0]) ?? add(s.p, out, s.depth);
  // The way out of the skin, from the skin a little ahead, behind and to each side.
  const e = Math.max(0.01 * anatomy.scale, 0.3 * size * anatomy.scale * 0.3);
  const across = unit(cross(out, s.tangent));
  const near = (/** @type {V3} */ d, /** @type {number} */ k) => skin([d[0] * k, d[1] * k, d[2] * k]) ?? add(p, d, k);
  let n = unit(cross(sub(near(across, e), near(across, -e)), sub(near(s.tangent, e), near(s.tangent, -e))));
  if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
  if (lean) n = unit(add(n, [0, 0, 1], (lean / (1 - Math.min(0.99, lean))) * 1));
  const forward = /** @type {V3} */ ([-s.tangent[0], -s.tangent[1], -s.tangent[2]]);
  let flat = add(forward, n, -dot(forward, n));
  // On the very front of the face ahead is out of the skin: the part's own ahead is then up.
  const left = Math.hypot(...flat);
  if (left < 0.2) flat = add(flat, add(s.up, n, -dot(s.up, n)), 0.2 - left);
  let z = unit(flat);
  if (spin) z = unit(turnAbout(z, [0, 0, 0], n, spin * side));
  const y = cross(z, n);
  const scale = size * anatomy.scale;
  const root = add(p, n, -sink * scale);
  // The spine's bone under it.
  const us = anatomy.spine.u;
  let k = 0;
  while (k + 2 < us.length && us[k + 1] < at) k++;
  const axes = /** @type {[V3, V3, V3]} */ ([n, side < 0 ? [-y[0], -y[1], -y[2]] : y, z]);
  return { at: root, axes, size: scale, bone: anatomy.spine.bones[k], root: rooted(anatomy, p, axes, scale) };
}

/** Half a tail part's thickness at its root, in its own units. */
const TAIL_ROOT = 0.15;
/**
 * The end of the tail: x goes on along the spine, z up. A part there is about `TAIL_ROOT` thick at its root, and is drawn
 * towards the tail's own thickness so the two meet.
 * @param {Anatomy} anatomy @param {{ size: number }} put @returns {Seat}
 */
export function tailSeat(anatomy, { size }) {
  const s = spinePoint(anatomy, 1, 0);
  const near = spinePoint(anatomy, 0.94, 0);
  const own = (0.5 * (near.depth + near.width)) / TAIL_ROOT;
  const want = size * anatomy.scale;
  const scale = Math.min(1.25 * want, Math.max(0.6 * want, own));
  const axes = /** @type {[V3, V3, V3]} */ ([s.tangent, cross(s.up, s.tangent), s.up]);
  return { at: s.p, axes, size: scale, bone: anatomy.spine.bones[anatomy.spine.bones.length - 1], root: rooted(anatomy, add(s.p, s.tangent, -0.3 * Math.max(s.depth, s.width)), axes, scale) };
}

/**
 * How the skin's pattern runs on across a part from its root.
 * @param {Anatomy} anatomy @param {V3} p @param {[V3, V3, V3]} axes @param {number} scale
 * @returns {import("./clay-material.js").Rooted}
 */
export function rooted(anatomy, p, axes, scale) {
  const here = [0, 0, 0];
  const there = [0, 0, 0];
  bodyCoords(anatomy, p[0], p[1], p[2], here);
  /** @type {[number, number, number, number]} */
  const along = [0, 0, 0, here[0]];
  /** @type {[number, number, number, number]} */
  const round = [0, 0, 0, here[1]];
  const e = 0.02 * anatomy.scale;
  axes.forEach((d, i) => {
    const q = add(p, d, e);
    bodyCoords(anatomy, q[0], q[1], q[2], there);
    along[i] = ((there[0] - here[0]) / e) * scale;
    round[i] = ((there[1] - here[1]) / e) * scale;
  });
  // A mouth or a tail is rooted near the body's own middle line, where round the body has no meaning: there the pattern goes
  // from the back to the belly over the body's depth.
  const s = spinePoint(anatomy, placementAt(anatomy, p).at, 0);
  const off = sub(p, s.p);
  const thick = Math.max(1e-6, 0.5 * (s.depth + s.width));
  const middle = smooth(0.75, 0.45, Math.hypot(off[1], dot(off, s.up)) / thick);
  if (middle > 0) {
    const per = 0.4 / thick;
    axes.forEach((d, i) => {
      round[i] += (-dot(d, s.up) * per * scale - round[i]) * middle;
      // And along it runs on past the body's end.
      along[i] += ((dot(d, s.tangent) * scale) / anatomy.length - along[i]) * middle;
    });
    round[3] += (0.5 - dot(off, s.up) * per - round[3]) * middle;
  }
  return { along, round, thick: here[2] };
}

/**
 * The boss a part stands in: a low flat-topped mound of body flesh as wide as its foot, blended into the body.
 * @param {Seat} seat @param {readonly [number, number]} foot its half widths across and ahead, in the part's units
 * @param {number} at the pattern's place along the body
 * @param {number} [flare] how much wider it is where it leaves the body
 * @returns {Prim}
 */
export function bossOf(seat, foot, at, flare = 1.25) {
  const [x, , z] = seat.axes;
  const w = foot[0] * seat.size;
  const l = foot[1] * seat.size;
  const r = Math.min(w, l);
  return {
    kind: "tube", op: "add", flat: true,
    a: add(seat.at, x, -1.3 * r), b: add(seat.at, x, 0.1 * r),
    ea: [w * flare, l * flare], eb: [w, l],
    up: z, ra: 0, rb: 0, r: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    blend: 0.7 * r, bone: seat.bone, region: REGION.trunk, u: [at, at], volume: 0, group: 0,
  };
}

/** The body with bosses for its parts, for the mesher alone (nothing else about it changes). @param {Anatomy} anatomy @param {Prim[]} bosses @returns {Anatomy} */
export function withBosses(anatomy, bosses) {
  const min = /** @type {V3} */ ([...anatomy.bounds.min]);
  const max = /** @type {V3} */ ([...anatomy.bounds.max]);
  for (const b of bosses) {
    const r = Math.max(...b.ea) + 0.25 * b.blend;
    for (const p of [b.a, b.b]) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k] - r);
        max[k] = Math.max(max[k], p[k] + r);
      }
    }
  }
  return { ...anatomy, prims: [...anatomy.prims, ...bosses], bounds: { min, max } };
}
