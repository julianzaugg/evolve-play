// @ts-check
// The galaxy: a spiral of stars generated from the seed, one sector at a time.
//
// Space is kept small by storing almost nothing. A star is four numbers (where it is) and one byte (its
// class); its planets, their orbits, names and looks are derived from the seed and the star's index
// whenever they are asked for (`systemOf` in system.js), and only what the player changes (colonies) is ever
// kept. Stars are generated per sector, each sector from its own seeded stream, so any sector can be made
// again on its own, and the sectors double as the spatial index for picking and neighbour queries.
//
// Units are light years (stylised: the galaxy is about 2,000 across, a fiftieth of the Milky Way, so that
// a few dozen jumps cross it). The galactic plane is x-z with y up, as the system and planet frames are.

import { Rng } from "../rng.js";
import { createNoise2D } from "../noise.js";
import { STAR, STAR_CLASSES, classWeightsInto } from "./stars.js";
import { nameOf } from "./names.js";

/** Defaults for a galaxy. */
export const GALAXY = Object.freeze({
  /** Radius of the disc in light years. */
  radius: 1000,
  /** Side of a sector in light years: small against an arm's width, so arms are drawn finely. */
  sector: 20,
  /** Stars in the whole galaxy, on average over seeds. */
  stars: 40000,
  /** Half-thickness of the thin disc in light years (the bulge is puffed up from this). */
  thickness: 9,
});

/**
 * The galaxy's form, drawn from the seed: how many arms, how tightly they wind, how big the bulge is.
 * @typedef {object} GalaxyShape
 * @property {number} radius
 * @property {number} arms 2 to 4
 * @property {number} pitch radians, how open the spiral is (small winds tightly)
 * @property {number} twist radians, the arms' turn
 * @property {number} armWidth arm half-width as a share of the radius
 * @property {number} bulge bulge radius as a share of the radius
 * @property {number} bar 0..1 how much the core is drawn out into a bar
 * @property {number} barAngle radians
 * @property {(x: number, y: number) => number} noise clumps and spurs along the arms
 */

/**
 * @param {string} seed
 * @param {number} [radius]
 * @returns {GalaxyShape}
 */
export function galaxyShape(seed, radius = GALAXY.radius) {
  const rng = new Rng(seed).fork("galaxy").fork("shape");
  const arms = rng.pick([2, 3, 3, 4, 4, 5]);
  return {
    radius,
    arms,
    // Tightly wound, so arms make two turns or more before they fade, as in Spore's galaxy.
    pitch: rng.range(0.14, 0.22) + (arms - 2) * 0.015,
    twist: rng.range(0, Math.PI * 2),
    armWidth: rng.range(0.055, 0.08),
    bulge: rng.range(0.11, 0.16),
    bar: rng.chance(0.4) ? rng.range(0.4, 1) : 0,
    barAngle: rng.range(0, Math.PI),
    noise: createNoise2D(rng.fork("noise")),
  };
}

/**
 * What the galaxy is like at a point of its plane.
 * @typedef {{ density: number, arm: number, bulge: number }} GalaxyPlace
 */

/** @returns {GalaxyPlace} */
export const emptyPlace = () => ({ density: 0, arm: 0, bulge: 0 });

/**
 * Star density (relative), how much the place is on an arm and how much in the bulge.
 * @param {GalaxyShape} shape
 * @param {number} x light years
 * @param {number} z light years
 * @param {GalaxyPlace} out
 */
export function placeInto(shape, x, z, out) {
  const R = shape.radius;
  const r = Math.hypot(x, z) / R;
  const theta = Math.atan2(z, x);
  // The bulge, drawn out along the bar when there is one.
  const ca = Math.cos(shape.barAngle);
  const sa = Math.sin(shape.barAngle);
  const u = (x * ca + z * sa) / R;
  const v = (-x * sa + z * ca) / R;
  const stretch = 1 + 1.6 * shape.bar;
  const b = shape.bulge;
  const bulge = Math.exp(-((u / (b * stretch)) ** 2 + (v / b) ** 2));
  // Logarithmic arms: an arm's angle grows with the log of the radius.
  const tanP = Math.tan(shape.pitch);
  const along = theta - Math.log(Math.max(r, 0.03) / 0.12) / tanP - shape.twist;
  const period = (Math.PI * 2) / shape.arms;
  let d = along - period * Math.round(along / period);
  // A little waviness, so arms are not perfect curves.
  d += 0.12 * shape.noise(x / 260, z / 260);
  const w = shape.armWidth * (0.7 + 1.1 * r);
  const across = (d * r) / w;
  const inArms = smoothstep(0.1, 0.24, r) * (1 - smoothstep(0.92, 1.05, r));
  // Fainter spurs between the main arms, wound a little more openly, so the disc is laced with spirals.
  const along2 = theta - Math.log(Math.max(r, 0.03) / 0.12) / Math.tan(shape.pitch * 1.25) - shape.twist - period * 0.5;
  const d2 = along2 - period * Math.round(along2 / period) + 0.2 * shape.noise(z / 190, x / 190);
  const across2 = (d2 * r) / (w * 0.7);
  const spur = 0.45 * Math.exp(-across2 * across2) * smoothstep(0.3, 0.5, r) * inArms * (0.5 + 0.5 * shape.noise(x / 120 + 9, z / 120));
  const arm = Math.max(Math.exp(-across * across) * inArms, spur);
  const clumps = 0.55 + 0.45 * shape.noise(x / 70, z / 70) + 0.25 * shape.noise(x / 23, z / 23);
  const edge = 1 - smoothstep(0.82, 1.02, r);
  const disc = Math.exp(-r / 0.36) * edge;
  out.density = Math.max(0, 3.2 * bulge + disc * (0.16 + 1.25 * arm * Math.max(0.15, clumps)));
  out.arm = arm;
  out.bulge = bulge;
  return out;
}

/**
 * @param {number} a
 * @param {number} b
 * @param {number} v
 */
function smoothstep(a, b, v) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A galaxy of stars.
 * @typedef {object} Galaxy
 * @property {string} seed
 * @property {GalaxyShape} shape
 * @property {number} radius
 * @property {number} count
 * @property {Float32Array} x
 * @property {Float32Array} y
 * @property {Float32Array} z
 * @property {Uint8Array} cls index into STAR_CLASSES
 * @property {number} sector side of a sector, light years
 * @property {number} cells sectors along a side
 * @property {Uint32Array} sectorStart first star of each sector, and one past the end
 * @property {number} home index of the star the player's lineage lives at
 * @property {string} homeKind the kind of world it began on (see `HOME_KINDS`)
 */

/**
 * A Poisson draw: how many stars fall in a sector.
 * @param {Rng} rng
 * @param {number} lambda
 */
function poisson(rng, lambda) {
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * rng.normal()));
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rng.next();
  while (p > limit) {
    k++;
    p *= rng.next();
  }
  return k;
}

/**
 * Make the galaxy of a seed. Deterministic: the same seed gives the same stars in the same order.
 * @param {string} seed
 * @param {{ stars?: number, radius?: number, sector?: number, home?: string }} [options] `home` the kind of the
 *   home world (see `HOME_KINDS`)
 * @returns {Galaxy}
 */
export function createGalaxy(seed, options = {}) {
  const radius = options.radius ?? GALAXY.radius;
  const sector = options.sector ?? GALAXY.sector;
  const target = options.stars ?? GALAXY.stars;
  const shape = galaxyShape(seed, radius);
  const cells = Math.ceil((radius * 2.1) / sector);
  const half = (cells * sector) / 2;
  const place = emptyPlace();
  // First pass: each sector's mean and peak density from a few samples, to share the stars out.
  const mean = new Float64Array(cells * cells);
  const peak = new Float64Array(cells * cells);
  let total = 0;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      let sum = 0;
      let top = 0;
      for (let b = 0; b < 3; b++) {
        for (let a = 0; a < 3; a++) {
          const d = placeInto(shape, -half + (i + (a + 0.5) / 3) * sector, -half + (j + (b + 0.5) / 3) * sector, place).density;
          sum += d;
          if (d > top) top = d;
        }
      }
      const s = j * cells + i;
      mean[s] = sum / 9;
      peak[s] = top;
      total += sum / 9;
    }
  }
  const perDensity = total > 0 ? target / total : 0;
  const base = new Rng(seed).fork("galaxy").fork("stars");
  /** @type {number[]} */
  const xs = [];
  /** @type {number[]} */
  const ys = [];
  /** @type {number[]} */
  const zs = [];
  /** @type {number[]} */
  const cs = [];
  const sectorStart = new Uint32Array(cells * cells + 1);
  const weights = new Float64Array(STAR_CLASSES.length);
  for (let s = 0; s < cells * cells; s++) {
    sectorStart[s] = xs.length;
    if (mean[s] <= 0) continue;
    const rng = base.fork(s);
    const n = poisson(rng, mean[s] * perDensity);
    if (n === 0) continue;
    const i = s % cells;
    const j = (s - i) / cells;
    // Rejection sampling inside the sector, so arms keep their shape finer than a sector.
    const top = peak[s] * 1.35;
    for (let k = 0; k < n; k++) {
      let px = 0;
      let pz = 0;
      for (let tries = 0; tries < 24; tries++) {
        px = -half + (i + rng.next()) * sector;
        pz = -half + (j + rng.next()) * sector;
        if (rng.next() * top < placeInto(shape, px, pz, place).density) break;
      }
      placeInto(shape, px, pz, place);
      const r = Math.hypot(px, pz) / radius;
      const thick = GALAXY.thickness * (1 + 5 * place.bulge) * (1 - 0.5 * Math.min(1, r));
      xs.push(px);
      ys.push(rng.normal() * thick);
      zs.push(pz);
      classWeightsInto(place.arm, place.bulge, weights);
      const roll = rng.next();
      let c = 0;
      while (c < weights.length - 1 && roll > weights[c]) c++;
      cs.push(c);
    }
    // Star clusters, kept inside the sector so it stays the spatial index: young open clusters on the
    // arms, and now and then an old globular cluster above or below the inner disc.
    const x0 = -half + i * sector;
    const z0 = -half + j * sector;
    const inside = (/** @type {number} */ v, /** @type {number} */ lo) => Math.max(lo + 0.01, Math.min(lo + sector - 0.01, v));
    placeInto(shape, x0 + sector / 2, z0 + sector / 2, place);
    const r0 = Math.hypot(x0 + sector / 2, z0 + sector / 2) / radius;
    if (rng.chance(place.arm * 0.1)) {
      const cx = x0 + rng.range(4, sector - 4);
      const cz = z0 + rng.range(4, sector - 4);
      const cy = rng.normal() * GALAXY.thickness * 0.5;
      const m = rng.int(10, 32);
      for (let k = 0; k < m; k++) {
        xs.push(inside(cx + rng.normal() * 1.6, x0));
        ys.push(cy + rng.normal() * 1.2);
        zs.push(inside(cz + rng.normal() * 1.6, z0));
        cs.push(rng.pick([STAR.B, STAR.B, STAR.A, STAR.A, STAR.F, STAR.O, STAR.G]));
      }
    } else if (r0 > 0.12 && r0 < 0.55 && rng.chance(0.004)) {
      const cx = x0 + sector / 2;
      const cz = z0 + sector / 2;
      const cy = rng.normal() * 90;
      const m = rng.int(50, 110);
      for (let k = 0; k < m; k++) {
        const s = Math.abs(rng.normal()) * 2.4;
        const u = rng.range(-1, 1);
        const a = rng.range(0, Math.PI * 2);
        const q = Math.sqrt(1 - u * u) * s;
        xs.push(inside(cx + Math.cos(a) * q, x0));
        ys.push(cy + u * s);
        zs.push(inside(cz + Math.sin(a) * q, z0));
        cs.push(rng.pick([STAR.K, STAR.K, STAR.M, STAR.giant, STAR.G]));
      }
    }
  }
  sectorStart[cells * cells] = xs.length;
  const galaxy = {
    seed,
    shape,
    radius,
    count: xs.length,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    cls: Uint8Array.from(cs),
    sector,
    cells,
    sectorStart,
    home: 0,
    homeKind: options.home ?? "earthlike",
  };
  galaxy.home = chooseHome(galaxy);
  return galaxy;
}

/**
 * The lineage's own star: a yellow dwarf on an arm, partway out, as ours is. It is made yellow if the one
 * chosen is not, so every seed has a home like ours.
 * @param {Galaxy} g
 */
function chooseHome(g) {
  const place = emptyPlace();
  /** @type {number[]} */
  const candidates = [];
  for (let k = 0; k < g.count; k++) {
    const r = Math.hypot(g.x[k], g.z[k]) / g.radius;
    if (r < 0.5 || r > 0.68 || Math.abs(g.y[k]) > GALAXY.thickness) continue;
    if (placeInto(g.shape, g.x[k], g.z[k], place).arm < 0.35) continue;
    candidates.push(k);
  }
  const rng = new Rng(g.seed).fork("galaxy").fork("home");
  const home = candidates.length ? rng.pick(candidates) : 0;
  g.cls[home] = STAR.G;
  return home;
}

/**
 * The sector a point falls in, or -1 outside the grid.
 * @param {Galaxy} g
 * @param {number} x
 * @param {number} z
 */
export function sectorOf(g, x, z) {
  const half = (g.cells * g.sector) / 2;
  const i = Math.floor((x + half) / g.sector);
  const j = Math.floor((z + half) / g.sector);
  if (i < 0 || j < 0 || i >= g.cells || j >= g.cells) return -1;
  return j * g.cells + i;
}

/**
 * Visit every star within a distance of a point of the plane (measured in the plane).
 * @param {Galaxy} g
 * @param {number} x
 * @param {number} z
 * @param {number} r
 * @param {(index: number, distSq: number) => void} visit
 */
export function forEachStarNear(g, x, z, r, visit) {
  const half = (g.cells * g.sector) / 2;
  const i0 = Math.max(0, Math.floor((x - r + half) / g.sector));
  const i1 = Math.min(g.cells - 1, Math.floor((x + r + half) / g.sector));
  const j0 = Math.max(0, Math.floor((z - r + half) / g.sector));
  const j1 = Math.min(g.cells - 1, Math.floor((z + r + half) / g.sector));
  const r2 = r * r;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const s = j * g.cells + i;
      for (let k = g.sectorStart[s]; k < g.sectorStart[s + 1]; k++) {
        const dx = g.x[k] - x;
        const dz = g.z[k] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= r2) visit(k, d2);
      }
    }
  }
}

/**
 * The star nearest a point of the plane within a distance, or -1.
 * @param {Galaxy} g
 * @param {number} x
 * @param {number} z
 * @param {number} maxDist
 */
export function nearestStar(g, x, z, maxDist) {
  let best = -1;
  let bestD = Infinity;
  forEachStarNear(g, x, z, maxDist, (k, d2) => {
    if (d2 < bestD) {
      bestD = d2;
      best = k;
    }
  });
  return best;
}

/**
 * Distance between two stars in light years.
 * @param {Galaxy} g
 * @param {number} a
 * @param {number} b
 */
export function starDistance(g, a, b) {
  return Math.hypot(g.x[a] - g.x[b], g.y[a] - g.y[b], g.z[a] - g.z[b]);
}

/**
 * A star's name.
 * @param {Galaxy} g
 * @param {number} index
 */
export function starName(g, index) {
  return nameOf(g.seed, `star-${index}`);
}

/**
 * A star's class.
 * @param {Galaxy} g
 * @param {number} index
 */
export function starClassOf(g, index) {
  return STAR_CLASSES[g.cls[index]];
}
