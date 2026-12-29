// @ts-check
// The Creature stage's open country (the user, 2026-12-29). A patch is chosen where plants do best, and there they stood so
// thick and tall that a creature half a metre high saw only leaves. So on the patch fewer of the planet's plants stand, and
// the bushes and herbs are smaller: a place to see across, be seen in and run over, with the wild country as it was beyond
// its rim. One rule, asked by the simulation (food, cover, what is solid) and by the drawing, so nothing is eaten, hidden in
// or walked round that is not seen. Pure: which plants stay follows from each one's own number.

/** How far out the country is wholly open, metres, and where it is as wild as anywhere: past the patch's rim, so no rule meets the change. */
export const OPEN_TO = 126;
export const WILD_FROM = 172;
/** Of each layer (trees, bushes, herbs), the share that stands, and the size of those against their usual. */
const STANDS = Object.freeze([0.62, 0.42, 0.55]);
export const STATURE = Object.freeze([1, 0.5, 0.6]);

/** A plant's own number, 0..1, as the drawing keeps it (32 bits). @param {number} id */
export const ownNumber = (id) => Math.fround((((id * 0.6180339887) % 1) + 1) % 1);
/** Which layer a plant is of. @param {number} id */
export const layerOf = (id) => Math.floor(id / 67108864) % 4;

/** How open the country is so far from the patch's middle: 1 open .. 0 wild. @param {number} far metres */
export function openness(far) {
  const t = Math.max(0, Math.min(1, (far - OPEN_TO) / (WILD_FROM - OPEN_TO)));
  return 1 - t * t * (3 - 2 * t);
}

/** Whether a plant stands. @param {number} layer @param {number} own its own number @param {number} open see `openness` */
export const stands = (layer, own, open) => layer > 2 || (own * 61.7) % 1 < 1 - (1 - STANDS[layer]) * open;
/** What share of its usual size it is. @param {number} layer @param {number} open */
export const statureOf = (layer, open) => (layer > 2 ? 1 : 1 - (1 - STATURE[layer]) * open);

/** @param {ArrayLike<number>} a @param {{ x: number, y: number, z: number }} b @param {number} R */
const apart = (a, b, R) => Math.hypot(b.x - a[0], b.y - a[1], b.z - a[2]) * R;

/**
 * A planet's plants as they stand about a patch.
 * @param {import("../flora.js").Flora} flora
 * @param {ArrayLike<number>} dir the patch's middle
 * @returns {import("../flora.js").Flora}
 */
export function gladeFlora(flora, dir) {
  const R = flora.surface.params.radius;
  return {
    ...flora,
    near(at, radius, options) {
      const out = [];
      for (const q of flora.near(at, radius, options)) {
        const open = openness(apart(dir, q, R));
        if (!stands(q.stratum, ownNumber(q.id), open)) continue;
        const s = statureOf(q.stratum, open);
        if (s < 1) {
          q.height *= s;
          q.spread *= s;
          q.size *= s;
          q.reach *= s;
          q.edible *= s * s;
        }
        out.push(q);
      }
      return out;
    },
  };
}

/**
 * What is solid about a patch: only what stands.
 * @param {import("../solids.js").Solids} solids
 * @param {ArrayLike<number>} dir the patch's middle
 * @param {number} R the planet's radius
 * @returns {import("../solids.js").Solids}
 */
export function gladeSolids(solids, dir, R) {
  return {
    ...solids,
    near(at, radius) {
      const out = [];
      for (const s of solids.near(at, radius)) {
        if (s.plant < 0) {
          out.push(s);
          continue;
        }
        const open = openness(apart(dir, s, R));
        const layer = layerOf(s.plant);
        if (!stands(layer, ownNumber(s.plant), open)) continue;
        const k = statureOf(layer, open);
        out.push(k < 1 ? { ...s, radius: s.radius * k, height: s.height * k } : s);
      }
      return out;
    },
  };
}
