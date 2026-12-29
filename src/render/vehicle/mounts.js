// @ts-check
// What holds a wheel or a leg to the body it hangs on: an axle through to the other side, hangers down to it where the
// body does not reach, and a stout arm for a leg; and the ribs that go round a hull. Drawn for where the piece is and what it is on, so nothing ever hangs
// in the air beside a vehicle, wherever the player puts it. Render-side only.

import * as THREE from "three";
import { pointAt, placeOf } from "../../core/build/loft.js";
import { formOf, into, outOf } from "../../core/build/pieces.js";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { Maker, ball, dial, taper, tube } from "../build/maker.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../build/maker.js").V3} V3 */

/** How each is held: what its axle is made of, and how thick it is at size 1. @type {Readonly<Record<string, { how: "axle" | "arm" | "ribs", of: "wood" | "steel", thick: number }>>} */
const HELD = Object.freeze({
  cartwheel: { how: "axle", of: "wood", thick: 0.05 },
  ironwheel: { how: "axle", of: "steel", thick: 0.06 },
  tyre: { how: "axle", of: "steel", thick: 0.05 },
  leg: { how: "arm", of: "steel", thick: 0.13 },
  ribs: { how: "ribs", of: "steel", thick: 0.05 },
});
/** Oak, whatever the painter says of the rest. */
const TIMBER = { main: new THREE.Color(0x5a3d25), second: new THREE.Color(0x3a2817), finish: 13 };

/** What a mount depends on, so that it is only drawn again when that changes; "" when there is none. @param {Piece} p @param {readonly Piece[]} pieces */
export function mountKey(p, pieces) {
  const under = HELD[p.kind] && pieces.find((q) => q.id === p.on);
  return under ? [p.at, p.size[0], p.turn, p.sym, p.kind === "ribs" ? p.form : "", under.at, under.size, under.form, under.turn, under.kind].join() : "";
}

/**
 * The mount of a piece in the piece's own space, at its size 1; null for what needs none.
 * @param {Piece} p @param {readonly Piece[]} pieces
 */
export function mountOf(p, pieces) {
  const held = HELD[p.kind];
  const under = held && pieces.find((q) => q.id === p.on);
  const loft = under && vehiclePart(under.kind).loft;
  // One turned by hand is held however the player meant it.
  if (!under || !loft || loft.axis !== "x" || p.sym >= 3 || Math.abs(p.turn[3]) < 0.999) return null;
  const s = p.size[0];
  const form = formOf(under);
  const { t } = placeOf(loft, form, into(under, [p.at[0], under.at[1], 0]));
  const skin = (/** @type {number} */ angle, out = 1) => outOf(under, pointAt(loft, form, t, (angle * Math.PI) / 180, out));
  const own = (/** @type {ArrayLike<number>} */ v) => /** @type {V3} */ ([(v[0] - p.at[0]) / s, (v[1] - p.at[1]) / s, (v[2] - p.at[2]) / s]);
  const m = new Maker();

  if (held.how === "ribs") {
    // From near the keel to near the top, each close against the hull wherever that swells or draws in.
    const n = Math.round(dial(p.form[0], 2, 3, 6));
    const far = dial(p.form[1], 45, 66, 84);
    const at = (/** @type {number} */ x, /** @type {number} */ angle) => {
      const near = placeOf(loft, form, into(under, [p.at[0] + x * s, under.at[1], 0])).t;
      return own(outOf(under, pointAt(loft, form, near, (angle * Math.PI) / 180, 1)));
    };
    const xs = Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * 0.34);
    for (const x of xs) {
      m.add("second", tube(Array.from({ length: 13 }, (_, k) => at(x, far * (k / 6 - 1))), held.thick, 40));
      for (const u of [-0.75, -0.38, 0.38, 0.75]) m.add("steel", ball(8, 6), { at: /** @type {V3} */ (at(x, far * u).map((v, i) => (i === 2 ? v + 0.045 : v))), size: 0.026 });
    }
    for (const u of [-0.55, 0.55]) m.add("steel", tube(xs.map((x) => at(x, far * u)), 0.026, 24));
    return m.kit;
  }
  if (held.how === "arm") {
    // Out of the body's flank, through a collar, and down into the hip's housing.
    const [root, near, off] = [0.6, 1, 1.16].map((out) => own(skin(-22, out)));
    m.add("main", taper([root, near, off, [0, 0.04, -0.12], [0, 0, 0]], held.thick * 1.05, held.thick * 0.8, 26));
    const collar = new THREE.TorusGeometry(held.thick * 1.04, 0.035, 10, 28).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(off[0] - root[0], off[1] - root[1], off[2] - root[2]).normalize()));
    m.add("steel", collar, { at: near });
    return m.kit;
  }

  // Down each side of the body from its keel: how low it is, and how far out.
  const side = Array.from({ length: 19 }, (_, i) => skin(-90 + 8 * i));
  const lowAt = (/** @type {number} */ z) => side.reduce((a, b) => (Math.abs(b[2] - z) < Math.abs(a[2] - z) && b[1] < under.at[1] ? b : a))[1];
  const bottom = lowAt(0);
  const tub = loft.carve?.kind === "tub";
  const slot = held.of === "wood" ? TIMBER : held.of;
  // Never through the inside of an open body.
  const inside = tub && p.at[1] > skin(90)[1] - 0.04;
  const reach = side.reduce((a, b) => (Math.abs(b[1] - p.at[1]) < Math.abs(a[1] - p.at[1]) ? b : a))[2];
  const end = inside ? Math.min(-0.1, (Math.max(0, reach - 0.06) - p.at[2]) / s) : p.sym === 1 ? -p.at[2] / s : (-p.at[2] - 0.2 * under.size[2]) / s;
  m.add(slot, new THREE.CylinderGeometry(held.thick, held.thick, -end, 14).rotateX(Math.PI / 2).translate(0, 0, end / 2));
  if (p.at[1] < bottom + held.thick * s) {
    const z = Math.min(p.at[2] - 0.3 * s, 0.3 * under.size[2]);
    const top = (lowAt(z) + 0.06 - p.at[1]) / s;
    // A pair of leaning struts and the box the axle runs in.
    const at = (z - p.at[2]) / s;
    if (top > 0.02) for (const x of [-1, 1]) m.add(slot, taper([[x * 0.05, 0, at], [x * (0.05 + 0.16 * Math.min(1, top)), top, at]], 0.05, 0.06, 6));
    m.add(held.of === "wood" ? TIMBER : "dark", new THREE.CylinderGeometry(held.thick * 2.1, held.thick * 2.1, 0.16, 18).rotateX(Math.PI / 2).translate(0, 0, at));
  }
  return m.kit;
}
