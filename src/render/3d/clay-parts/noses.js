// @ts-check
// Noses, drawn by code (clay.js): the wet nose the fanged jaws wear too, and a seal's or a camel's slits. As parts of their
// own they stand on the skin of the face, x out of it and looking ahead (z).

import { bump, dial, egg, lerp, mirrored, moved, relief, slab, smooth, surface } from "./clay.js";
import { sewn } from "./clay-kit.js";
import { cuff } from "./horns.js";

/** @typedef {import("./clay.js").Clay} Clay */
/** @typedef {import("./clay.js").V3} V3 */

/**
 * A wet dark nose, broad above and narrow below, with a comma of a nostril each side.
 * @param {Clay} m @param {V3} at its middle @param {number} size half its width
 * @param {{ up?: number, port?: string, turn?: (p: V3) => V3, flare?: number }} [o] `up` how far its port lifts it (a snarl, unless `port` says); `turn` lays it another way; `flare` how much wider the nostrils go
 */
export function wetNose(m, at, size, { up = 0.03, port = "snarl", turn = (p) => p, flare = 0 } = {}) {
  const make = (/** @type {number} */ k) => relief(
    egg([0, 0, 0], [0.62, 1, 0.8], m.n(18, 8), m.n(26, 10)),
    ([, y, z]) => {
      // Narrow below, a dip along the middle, and the nostrils curling back round the sides.
      const [q, w] = [Math.abs(y), z];
      const comma = Math.exp(-(((q - 0.46) / 0.2) ** 2) - ((w + 0.12 + 0.3 * (q - 0.46)) / 0.17) ** 2);
      return -0.42 * (1 + flare * k) * comma + 0.5 * flare * k * bump(q, 0.75, 0.25) - 0.1 * bump(y, 0, 0.09) * smooth(0.5, -0.2, w);
    },
  );
  const put = (/** @type {number} */ k) => {
    const shape = make(k);
    const lift = up * k;
    for (let v = 0; v < shape.position.length; v += 3) {
      const [x, y, z] = [shape.position[v], shape.position[v + 1], shape.position[v + 2]];
      const narrow = lerp(0.3, 1, smooth(-0.85, 0.15, z));
      const p = turn([(x - 0.12 * z) * size - lift * 0.5, y * narrow * size, z * size * (z < 0 ? 1.12 : 0.92) + lift]);
      for (let i = 0; i < 3; i++) shape.position[v + i] = at[i] + p[i];
    }
    // `turn` may have turned it inside out.
    return moved(shape, (p) => p);
  };
  // Dark in the nostrils: by where each point was on the plain egg.
  const plain = egg([0, 0, 0], [0.62, 1, 0.8], m.n(18, 8), m.n(26, 10)).position;
  let v = 0;
  const dark = () => {
    const [q, w] = [Math.abs(plain[v * 3 + 1]), plain[v * 3 + 2]];
    const front = plain[v++ * 3] > 0 ? 1 : 0;
    return front * Math.exp(-(((q - 0.43) / 0.17) ** 2) - ((w + 0.14 + 0.3 * (q - 0.46)) / 0.14) ** 2);
  };
  m.add(put(0), { a: "nose", b: "throat", mix: dark });
  if (up || flare) m.key(port, put(1));
}

/** @type {Record<string, (m: Clay, a: number, b: number) => void>} */
export const NOSES = {
  // A dog's or a bear's, alone: broad, wet, two commas of nostrils and a groove down the middle.
  muzzleNose(m, a, b) {
    const size = dial(a, 0.3, 0.4, 0.52);
    const plump = dial(b, 0.75, 1, 1.35);
    cuff(m, size * 0.82, size * 0.66, 0.1);
    // It looks out of the front of the face, and a little ahead of that.
    const [c, s] = [Math.cos(1.1), Math.sin(1.1)];
    wetNose(m, [0, 0, 0], size, { port: "sniff", up: size * 0.12, flare: 0.45, turn: ([x, y, z]) => [0.1 + z * c + x * s * plump, y, x * c * plump - z * s] });
  },

  // A seal's or a camel's: a low smooth mound with two long slanting slits, each with a thick lip that shuts it.
  slitNostrils(m, a, b) {
    const long = dial(a, 0.13, 0.2, 0.29);
    const slant = dial(b, -0.15, 0.55, 1.15);
    const [H, W, L] = [0.23, 0.46, 0.44];
    m.add(relief(egg([0, 0, 0], [H, W, L], m.n(18, 9), m.n(32, 13)), (p) => (p[0] > 0 ? -0.05 * bump(p[1], 0, 0.045) * smooth(-0.15, 0.15, p[2]) : 0)), { a: "skin", b: "soft", mix: (_s, _t, p) => 0.3 * smooth(0.05, 0.25, p[0]) });
    /** A place on the left of the mound by the slit's own measure: along it, across it, and up off the skin. @param {number} u @param {number} v @param {number} h @returns {V3} */
    const on = (u, v, h) => {
      const [c, s] = [Math.cos(slant), Math.sin(slant)];
      const [y, z] = [0.18 + v * c - u * s, 0.07 + v * s + u * c];
      const x = H * Math.sqrt(Math.max(0.02, 1 - (y / W) ** 2 - (z / L) ** 2));
      return [x + h, y, z];
    };
    const open = 0.062;
    // The dark of the slit, and round it a fat lip that rolls shut over it.
    m.pair(slab(m.n(5, 3), m.n(22, 10), (r, t, h) => on(r * long * Math.cos(t * 2 * Math.PI), r * open * Math.sin(t * 2 * Math.PI), 0.012 + 0.006 * h), 1), "throat");
    const lip = (/** @type {number} */ shut, /** @type {number} */ side) => {
      const s = sewn(surface(m.n(34, 15), m.n(11, 6), (q, t) => {
        const [g, a2] = [q * 2 * Math.PI, t * 2 * Math.PI];
        // Fatter on the outer side, where the flap is.
        const r = 0.046 * (1 + 0.45 * Math.max(0, Math.sin(g))) * (1 + 0.3 * shut * Math.abs(Math.sin(g)));
        const w = (open + 0.02) * (1 - 0.72 * shut) + r * 0.55 * Math.cos(a2);
        return on((long + 0.025 + r * 0.55 * Math.cos(a2)) * Math.cos(g), w * Math.sin(g), 0.012 + r * Math.sin(a2));
      }));
      return side > 0 ? s : mirrored(s);
    };
    for (const side of [1, -1]) m.morph("close", (k) => lip(k, side), { a: "skin", b: "soft", mix: () => 0.75 });
  },
};
