// @ts-check
// Hiding among the plants that really stand on the patch: each hides what fits in it, by its own leaves (`cover`), its
// height and its spread, from what would see or scent it. A small body fits in nearly any of them, a big one only in big ones,
// so it serves the young most. Built once; asking allocates nothing.

import { plantStems } from "../plant-form.js";

/** Edge of the squares plants are looked up by, metres. */
const CELL = 2;
/** Plants that hide less than this are no cover. */
const LEAST = 0.2;
/** No plant shelters further from its middle than this, metres. */
const WIDEST = 2;
/** Share of its spread within which a plant can be hidden in: they spread as they rise, and are narrow at the foot. */
const WITHIN = 0.4;

const unit = (/** @type {number} */ v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** How well a berry bush hides, how high it is and how wide, metres (creature-forage.js). */
const BUSH = Object.freeze({ cover: 0.9, height: 0.95, spread: 1.5 });

/**
 * @param {import("./creature-ground.js").Ground} ground
 * @param {import("../flora.js").Flora} flora
 * @param {import("./creature-forage.js").Forage | null} [forage] its bushes hide as any do
 */
export function createCover(ground, flora, forage = null) {
  const { chart, size } = ground;
  const cols = Math.ceil(size / CELL);
  const p = [0, 0];
  /** @type {{ x: number, y: number, cover: number, height: number, spread: number, cell: number }[]} */
  const list = [];
  // What stands on a trunk carries its leaves over the ground, and a stout stem is not to be got into: bushes, ferns and
  // grasses hide, as they give way to what walks through them (solids.js).
  const stands = flora.species.map((k) => plantStems(k.genome, k.lineage).length > 0);
  for (const q of flora.near(ground.site.dir, ground.radius)) {
    if (stands[q.species] || q.cover < LEAST) continue;
    chart.fromDir(q.x, q.y, q.z, p);
    if (!ground.isOpen(p[0], p[1])) continue;
    list.push({ x: p[0], y: p[1], cover: q.cover, height: q.height, spread: Math.min(WIDEST, q.spread), cell: Math.floor(p[1] / CELL) * cols + Math.floor(p[0] / CELL) });
  }
  for (let k = 0; forage && k < forage.count; k++) {
    if (forage.tall[k]) continue;
    const [bx, by, s] = [forage.x[k], forage.y[k], forage.scale[k]];
    list.push({ x: bx, y: by, cover: BUSH.cover, height: BUSH.height * s, spread: BUSH.spread * s, cell: Math.floor(by / CELL) * cols + Math.floor(bx / CELL) });
  }
  list.sort((a, b) => a.cell - b.cell || a.x - b.x || a.y - b.y);
  const x = Float64Array.from(list, (q) => q.x);
  const y = Float64Array.from(list, (q) => q.y);
  const cover = Float64Array.from(list, (q) => q.cover);
  const height = Float64Array.from(list, (q) => q.height);
  const spread = Float64Array.from(list, (q) => q.spread);
  /** Where each square's plants begin in the lists. */
  const from = new Int32Array(cols * cols + 1);
  for (const q of list) from[q.cell + 1]++;
  for (let c = 0; c < cols * cols; c++) from[c + 1] += from[c];

  /** How well a plant hides a body so tall and so long standing in the middle of it. @param {number} k @param {number} tall @param {number} long */
  const hides = (k, tall, long) => cover[k] * unit(height[k] / Math.max(0.05, tall * 1.2)) * unit(spread[k] / Math.max(0.05, long * 0.45));

  /** The last place `find` found, and how well it hides. */
  const found = { x: 0, y: 0, far: 0, hides: 0 };
  return {
    count: list.length,
    /** Nothing is left to hide in about a place: a nest is trodden bare. @param {number} px @param {number} py @param {number} r metres */
    clear(px, py, r) {
      for (let k = 0; k < x.length; k++) if (Math.hypot(x[k] - px, y[k] - py) < r) cover[k] = 0;
    },
    found,
    /**
     * How well a body is hidden where it stands, 0..1.
     * @param {number} px @param {number} py
     * @param {number} tall metres
     * @param {number} long metres
     */
    at(px, py, tall, long) {
      let best = 0;
      const ci = Math.floor(px / CELL);
      const cj = Math.floor(py / CELL);
      for (let j = Math.max(0, cj - 1); j <= Math.min(cols - 1, cj + 1); j++) {
        const row = j * cols;
        for (let k = from[row + Math.max(0, ci - 1)]; k < from[row + Math.min(cols - 1, ci + 1) + 1]; k++) {
          const dx = x[k] - px;
          const dy = y[k] - py;
          const r = spread[k] * WITHIN + 0.2;
          const d2 = dx * dx + dy * dy;
          if (d2 > r * r) continue;
          const h = hides(k, tall, long) * unit((1 - Math.sqrt(d2) / r) * 2.5);
          if (h > best) best = h;
        }
      }
      return best;
    },
    /**
     * The hiding place within a distance that is best for how near it is; the answer is in `found`.
     * @param {number} px @param {number} py @param {number} range metres @param {number} tall @param {number} long
     * @returns {boolean}
     */
    find(px, py, range, tall, long) {
      found.hides = 0;
      let most = 0;
      const ci = Math.floor(px / CELL);
      const cj = Math.floor(py / CELL);
      const m = Math.ceil(range / CELL);
      for (let j = Math.max(0, cj - m); j <= Math.min(cols - 1, cj + m); j++) {
        const row = j * cols;
        for (let k = from[row + Math.max(0, ci - m)]; k < from[row + Math.min(cols - 1, ci + m) + 1]; k++) {
          const d = Math.hypot(x[k] - px, y[k] - py);
          if (d > range) continue;
          const h = hides(k, tall, long);
          const worth = h * (1 - (0.6 * d) / range);
          if (h < 0.3 || worth <= most) continue;
          most = worth;
          found.x = x[k];
          found.y = y[k];
          found.far = d;
          found.hides = h;
        }
      }
      return most > 0;
    },
  };
}

/** @typedef {ReturnType<typeof createCover>} CreatureCover */
