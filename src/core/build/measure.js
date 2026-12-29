// @ts-check
// How much room there is inside a thing built of solids, how much skin it has and how broad it is from the
// front, by filling it with small cubes. Solids that overlap count once, so hiding one inside another gains
// nothing but its weight. Pure.

import { atCopy, copiesOf, formOf, reachOf, wayAt } from "./pieces.js";
import { within } from "./loft.js";
import { turned } from "./turn.js";

/** @typedef {import("./pieces.js").Piece} Piece */

/** Cubes along the longest way through. */
const FINE = 34;

/**
 * @typedef {object} Measure
 * @property {number} volume
 * @property {number} skin
 * @property {number} front broad side seen from ahead (along x)
 * @property {number[]} low corner of the box round the solids
 * @property {number[]} high
 */

/**
 * @param {readonly Piece[]} pieces only the solids are measured
 * @param {import("./pieces.js").Catalogue} kindOf
 * @returns {Measure}
 */
export function measure(pieces, kindOf) {
  const solids = pieces.flatMap((p) => {
    const kind = kindOf(p.kind);
    const loft = kind.loft;
    if (!loft) return [];
    // World to the solid's own axes, once for each copy.
    const axes = [turned(p.turn, [1, 0, 0]), turned(p.turn, [0, 1, 0]), turned(p.turn, [0, 0, 1])];
    return copiesOf(p, kind).map((c) => ({ loft, form: formOf(p), at: atCopy(c, p.at), axes: axes.map((v) => wayAt(c, v)), reach: reachOf(p, kind) }));
  });
  if (!solids.length) return { volume: 0, skin: 0, front: 0, low: [0, 0, 0], high: [0, 0, 0] };
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const o of solids) {
    for (let i = 0; i < 3; i++) {
      // The box of a turned box, a little larger for morphs that swell.
      const r = 0.5 * o.axes.reduce((sum, a, j) => sum + Math.abs(a[i]) * o.form.size[j] * (j ? 1.35 : 1.02), 0) + 0.2 * Math.abs(o.form.bend) * o.form.size[0];
      low[i] = Math.min(low[i], o.at[i] - r);
      high[i] = Math.max(high[i], o.at[i] + r);
    }
  }
  const step = Math.max(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / FINE;
  const n = [0, 1, 2].map((i) => Math.max(1, Math.ceil((high[i] - low[i]) / step)));
  const full = new Uint8Array(n[0] * n[1] * n[2]);
  let count = 0;
  for (const o of solids) {
    const from = [0, 1, 2].map((i) => Math.max(0, Math.floor((o.at[i] - o.reach - low[i]) / step)));
    const to = [0, 1, 2].map((i) => Math.min(n[i], Math.ceil((o.at[i] + o.reach - low[i]) / step)));
    const [x, y, z] = o.axes;
    for (let i = from[0]; i < to[0]; i++) {
      const px = low[0] + (i + 0.5) * step - o.at[0];
      for (let j = from[1]; j < to[1]; j++) {
        const py = low[1] + (j + 0.5) * step - o.at[1];
        for (let k = from[2]; k < to[2]; k++) {
          const at = (i * n[1] + j) * n[2] + k;
          if (full[at]) continue;
          const pz = low[2] + (k + 0.5) * step - o.at[2];
          if (!within(o.loft, o.form, px * x[0] + py * x[1] + pz * x[2], px * y[0] + py * y[1] + pz * y[2], px * z[0] + py * z[1] + pz * z[2])) continue;
          full[at] = 1;
          count++;
        }
      }
    }
  }
  let faces = 0;
  let front = 0;
  const tight = { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] };
  for (let j = 0; j < n[1]; j++) {
    for (let k = 0; k < n[2]; k++) {
      let seen = false;
      for (let i = 0; i < n[0]; i++) {
        const at = (i * n[1] + j) * n[2] + k;
        if (!full[at]) continue;
        seen = true;
        const c = [i, j, k];
        for (let a = 0; a < 3; a++) {
          tight.low[a] = Math.min(tight.low[a], low[a] + c[a] * step);
          tight.high[a] = Math.max(tight.high[a], low[a] + (c[a] + 1) * step);
        }
        if (i === 0 || !full[at - n[1] * n[2]]) faces++;
        if (i === n[0] - 1 || !full[at + n[1] * n[2]]) faces++;
        if (j === 0 || !full[at - n[2]]) faces++;
        if (j === n[1] - 1 || !full[at + n[2]]) faces++;
        if (k === 0 || !full[at - 1]) faces++;
        if (k === n[2] - 1 || !full[at + 1]) faces++;
      }
      if (seen) front++;
    }
  }
  // Steps make a sloping skin half as large again.
  return { volume: count * step ** 3, skin: (faces * step * step) / 1.5, front: front * step * step, low: tight.low, high: tight.high };
}
