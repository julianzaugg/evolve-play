// @ts-check
// A plant's body from its genome, in Spore's clay style: thick tapering trunks, leaves massed into lumpy
// rounded clumps, broad blades where the leaves are big. The same layout is built at three levels of detail,
// so a plant keeps its shape as it is swapped for a simpler one. Shapes come from what the genes mean, never
// from the name of a biome. Here are the plants of home's kind; other lineages are in alien-plants.js, and
// the pieces both are made of in plant-parts.js. Pure (no DOM, no three.js), for workers and tests.

import { plantForm, plantStems, trunkOf } from "../../../core/plant-form.js";
import { PG, plantTraits } from "../../../core/plants.js";
import { Rng } from "../../../core/rng.js";
import { plantPalette } from "./plant-colour.js";
import { ALIEN_BODIES } from "./alien-plants.js";
import { bead, bendAt, blade, Builder, clump, cross, domed, flower, flowerKind, frond, icosphere, lump, mix3, ribbed, shrubLimp, SKIN, skinOf, skirt, TAU, treeLimp, tube, unit } from "./plant-parts.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {import("./plant-colour.js").RGB} RGB */

/** Levels of detail: whole plant close by, simpler from tens of units, a few dozen triangles far off. */
export const PLANT_LODS = 3;

/** @typedef {import("./plant-parts.js").PlantGeometry} PlantGeometry */

/** How long the leaves of a crown are: by the leaf-size gene, on a small plant no bigger than suits it. @param {ArrayLike<number>} g @param {number} H */
const leafLength = (g, H) => (0.16 + 0.2 * g[PG.leafSize]) * Math.min(1.25, 0.45 + H * 0.12);

/**
 * Build a species' body.
 * @param {ArrayLike<number>} g genome
 * @param {import("../../../core/planet.js").PlanetLook} look the body's
 * @param {number} lod 0 whole .. PLANT_LODS - 1 simplest
 * @param {string} [lineage] its way of being a plant (see LINEAGES)
 * @returns {PlantGeometry}
 */
export function buildPlant(g, look, lod, lineage = "leaf") {
  const t = plantTraits(g);
  const palette = plantPalette(g, look, lineage);
  // The same rolls at every level of detail, so the shape stays put.
  const rng = new Rng(`plant-${Array.from(g, (v) => Math.round(v * 999)).join(".")}-0`);
  const b = new Builder(t.height);
  const form = plantForm(g, lineage);
  const alien = lineage === "leaf" ? undefined : ALIEN_BODIES[form];
  if (alien) b.hide = SKIN.flesh;
  if (alien) alien({ b, g, t, palette, rng: rng.fork("shape"), lod, H: t.height, S: t.spread, stems: plantStems(g, lineage) });
  else if (form === "cap") capped(b, g, t, palette, rng.fork("shape"), lod);
  else if (t.stratum === 0) tree(b, g, t, palette, rng, lod, form);
  else if (t.stratum === 1) shrub(b, g, t, palette, rng, lod, form);
  else herb(b, g, t, palette, rng, lod, form);
  return b.build();
}

/**
 * @param {Builder} b
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/plants.js").PlantTraits} t
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {Rng} rng
 * @param {number} lod
 * @param {string} form see `plantForm`
 */
function tree(b, g, t, palette, rng, lod, form) {
  const H = t.height;
  const S = t.spread;
  const shape = rng.fork("shape");
  const curl = g[PG.curl];
  const swell = g[PG.storage];
  const crown = g[PG.crown];
  if (form === "column") return column(b, g, t, palette, shape, lod);
  const spire = form === "spire";
  const bend = (/** @type {number} */ y) => bendAt(y, H, treeLimp(g[PG.wood]));
  // Thick for its height, thicker still where it stores water; a wide foot.
  const thick = trunkOf(g);
  const sides = [9, 5, 3][lod];
  const rows = [8, 4, 2][lod];
  const top = spire ? H * 0.93 : H * (0.8 - 0.16 * crown);
  const leanA = shape.next() * TAU;
  const lean = H * (0.03 + 0.1 * curl) * (spire ? 0.35 : 1);
  const at = (/** @type {number} */ f) => {
    // An S, so no trunk is a post.
    const s = Math.sin(f * Math.PI * 1.5) * 0.5 + f * 0.6;
    return /** @type {V3} */ ([Math.cos(leanA) * lean * s, f * top, Math.sin(leanA) * lean * s]);
  };
  const girth = (/** @type {number} */ f) => thick * (1 - 0.62 * f) * (1 + 0.9 * Math.exp(-f * 11)) * (1 + swell * 0.9 * Math.sin(Math.min(1, f * 1.5) * Math.PI));
  const barkAt = (/** @type {number} */ f) => /** @type {RGB} */ (mix3([palette.bark[0] * 0.62, palette.bark[1] * 0.62, palette.bark[2] * 0.62], palette.bark, Math.min(1, 0.25 + f * 1.6)));
  /** @type {V3[]} */
  const path = [];
  const radii = [];
  for (let k = 0; k < rows; k++) {
    // Closer together at the foot, where it flares; the foot itself goes under the ground.
    const f = Math.pow(k / (rows - 1), 1.35);
    const p = at(f);
    if (k === 0) p[1] = -H * 0.14;
    path.push(p);
    radii.push(girth(f));
  }
  // Palms and their like are ringed where old leaves fell; the rest have bark that splits as it grows.
  b.hide = form === "palm" || form === "blades" ? SKIN.rings : SKIN.bark;
  tube(b, path, radii, sides, barkAt, (f) => bend(f * top));

  if (spire) {
    const tiers = [7, 5, 3][lod];
    const from = H * 0.16;
    for (let k = 0; k < tiers; k++) {
      const f = k / tiers;
      const y = from + (H - from) * Math.pow(f, 0.92) * 0.9;
      const r = S * 1.15 * (1 - f * 0.86);
      const rise = ((H - from) / tiers) * (1.55 + (lod === 2 ? 0.5 : 0));
      skirt(b, y, Math.min(rise, H - y), r, [14, 8, 6][lod], palette, f, bend(y), shape.fork(`tier-${k}`), at(Math.min(1, y / top)));
    }
    return;
  }

  if (form === "palm") {
    const head = at(1);
    const n = [12, 8, 7][lod];
    for (let k = 0; k < n; k++) {
      const inner = k % 3 === 2;
      const o = {
        from: /** @type {V3} */ ([head[0], head[1] - thick * 0.1, head[2]]),
        heading: (k / n) * TAU + shape.range(-0.2, 0.2),
        rise: inner ? 1.2 : 0.7 + shape.range(-0.15, 0.2),
        length: Math.max(S * 1.35, H * 0.34) * (inner ? 0.8 : 1),
        arch: 1.5 + 0.8 * g[PG.droop],
        base: palette.deep,
        tip: k & 1 ? palette.leaf : palette.young,
        bend: bend(top),
      };
      if (lod === 2) blade(b, { ...o, width: S * 0.42, segments: 2, widest: 0.5, blunt: 0.4 });
      else frond(b, { ...o, width: S * 0.72, pairs: lod ? 5 : 11, hang: 0.3 });
    }
    if (g[PG.bloom] > 0.35 && lod < 2) for (let k = 0; k < 5; k++) bead(b, [head[0] + Math.cos(k * 1.3) * thick, head[1] - thick * 0.7, head[2] + Math.sin(k * 1.3) * thick], thick * 0.62, palette.bloom, bend(top), lod ? 0 : 1);
    return;
  }

  if (form === "blades") {
    // A crown of great blades from the top of the stem.
    const head = at(1);
    const n = [11, 8, 6][lod];
    for (let k = 0; k < n; k++) {
      const inner = k % 3 === 2;
      blade(b, {
        from: [head[0], head[1] - thick * 0.2, head[2]],
        heading: (k / n) * TAU + shape.range(-0.2, 0.2),
        rise: inner ? 1.15 : 0.55 + shape.range(-0.1, 0.15),
        length: S * (inner ? 0.95 : 1.35),
        width: S * (0.3 + 0.35 * g[PG.leafSize]),
        arch: 1.3 + 0.9 * g[PG.droop],
        segments: [8, 4, 2][lod],
        widest: 0.45,
        blunt: [0.04, 0.1, 0.45][lod],
        base: palette.deep,
        tip: k & 1 ? palette.leaf : palette.young,
        bend: bend(top),
      });
    }
    bead(b, [head[0], head[1], head[2]], thick * 0.9, palette.bark, bend(top));
    return;
  }

  // Boughs to clumps of leaves. A spread crown is a wide, flat table of them; a rounder one is heaped.
  const boughs = 3 + Math.round(3 * g[PG.branching]);
  const flat = 0.86 - 0.42 * crown;
  const size = (S / Math.sqrt(boughs)) * (1.12 - 0.1 * crown);
  /** @type {{ at: V3, radius: number, high: number, part?: number }[]} */
  const heads = [];
  const crownAt = at(1);
  heads.push({ at: [crownAt[0], H - size * flat * 0.9, crownAt[2]], radius: size * 1.12, high: 1 });
  const turn = shape.next() * TAU;
  for (let k = 0; k < boughs; k++) {
    const a = turn + (k / boughs) * TAU + shape.range(-0.25, 0.25);
    const out = S - size * shape.range(0.75, 1.0);
    const y = H - size * flat - H * (0.05 + 0.13 * (1 - crown)) * shape.range(0.6, 1.5);
    heads.push({ at: [crownAt[0] + Math.cos(a) * out, y, crownAt[2] + Math.sin(a) * out], radius: size * shape.range(0.82, 1.08), high: 0.45 });
  }
  if (lod === 2) {
    // From afar the whole crown is one mass.
    const y = H - S * flat * 0.62;
    clump(b, { at: [crownAt[0], y, crownAt[2]], radius: S * 1.03, flat: flat * 0.78, detail: 1, lumps: 0.3, rng: shape.fork("far"), palette, bend: bend(y), high: 0.7, open: true });
    return;
  }
  for (const [k, h] of heads.entries()) {
    b.startPart();
    h.part = b.part;
    {
      // The stem itself carries on up into the middle of the crown.
      const fork = at(k > 0 ? 0.62 + 0.1 * (k % 3) : 0.985);
      const knee = mix3(fork, h.at, 0.5);
      knee[1] -= size * 0.12;
      tube(b, [fork, knee, h.at], k > 0 ? [girth(0.75) * 0.72, girth(0.9) * 0.55, girth(1) * 0.4] : [girth(1), girth(1) * 0.85, girth(1) * 0.6], lod ? 3 : 6, () => barkAt(0.8), (f) => bend(fork[1] + (h.at[1] - fork[1]) * f));
    }
    clump(b, { at: h.at, radius: h.radius, flat, detail: lod ? 1 : 2, lumps: 0.3, rng: shape.fork(`head-${k}`), palette, bend: bend(h.at[1]), high: h.high, sprigs: lod ? 0 : 230, leaf: leafLength(g, H) });
    if (form !== "weeping") continue;
    // Curtains of thin shoots from the rim, almost to the ground.
    const n = lod ? 7 : 19;
    for (let q = 0; q < n; q++) {
      const a = (q / n) * TAU + shape.range(-0.2, 0.2);
      const r = h.radius * shape.range(0.72, 0.95);
      blade(b, {
        from: [h.at[0] + Math.cos(a) * r, h.at[1] - h.radius * flat * 0.15, h.at[2] + Math.sin(a) * r],
        heading: a,
        rise: -0.75,
        length: H * (0.2 + 0.3 * g[PG.droop]) * shape.range(0.7, 1.15),
        width: h.radius * (lod ? 0.2 : 0.085),
        arch: 0.75,
        segments: lod ? 2 : 4,
        widest: 0.4,
        base: palette.deep,
        tip: palette.leaf,
        bend: bend(h.at[1]),
        fold: 0,
        blunt: 0.25,
        limp: 0.22,
        late: 1.4,
      });
    }
  }
  if (g[PG.bloom] > 0.55 && lod === 0) {
    const n = Math.round(6 + 16 * g[PG.bloom]);
    const dots = rng.fork("bloom");
    for (let k = 0; k < n; k++) {
      const h = heads[dots.int(0, heads.length)];
      b.part = h.part ?? 0;
      const a = dots.next() * TAU;
      const y = dots.range(-0.15, 0.95);
      const r = Math.sqrt(1 - y * y);
      bead(b, [h.at[0] + Math.cos(a) * r * h.radius * 0.95, h.at[1] + y * h.radius * flat * 0.95, h.at[2] + Math.sin(a) * r * h.radius * 0.95], H * 0.014 + 0.05, palette.bloom, bend(h.at[1]), 1);
    }
  }
  b.part = 0;
  if (g[PG.thorns] > 0.45 && lod === 0) thorns(b, at, girth, 0.08, 0.7, Math.round(26 * g[PG.thorns]), H * 0.022 + 0.05, palette.thorn, rng.fork("thorns"), top, bend);
}

/**
 * A great cactus: a ribbed column, with arms that turn up to the light.
 * @param {Builder} b
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/plants.js").PlantTraits} t
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {Rng} shape
 * @param {number} lod
 */
function column(b, g, t, palette, shape, lod) {
  const H = t.height;
  const r = H * (0.055 + 0.055 * g[PG.storage]);
  const ribs = [9, 4, 2][lod];
  const rows = [14, 7, 4][lod];
  const bend = (/** @type {number} */ y) => bendAt(y, H, 0.006);
  const stem = Array.from({ length: rows }, (_, k) => /** @type {V3} */ ([0, k === 0 ? -H * 0.08 : (H * k) / (rows - 1), 0]));
  ribbed(b, stem, domed(rows, r), ribs, palette, (f) => bend(f * H));
  const arms = Math.min([9, 4, 2][lod], 1 + Math.round(4 * g[PG.branching] + 1.4 * g[PG.curl]));
  const tips = [/** @type {V3} */ ([0, H, 0])];
  const turn = shape.next() * TAU;
  for (let k = 0; k < arms; k++) {
    const a = turn + k * 2.4 + shape.range(-0.3, 0.3);
    const y = H * shape.range(0.3, 0.55);
    const out = r * shape.range(2.6, 3.8);
    const top = Math.min(H * 0.92, y + H * shape.range(0.22, 0.42));
    const n = [11, 7, 4][lod];
    // Out, round the elbow, and up.
    const path = Array.from({ length: n }, (_, q) => {
      const f = q / (n - 1);
      const x = out * Math.min(1, f * 2.6);
      const up = f < 0.25 ? 0 : (f - 0.25) / 0.75;
      return /** @type {V3} */ ([Math.cos(a) * x, y + (top - y) * up, Math.sin(a) * x]);
    });
    ribbed(b, path, domed(n, r * 0.68, 0.95), ribs, palette, (f) => bend(y + (top - y) * f));
    tips.push([Math.cos(a) * out, top, Math.sin(a) * out]);
  }
  if (g[PG.bloom] > 0.3 && lod < 2) {
    for (const [k, p] of tips.entries()) for (let q = 0; q < (lod ? 2 : 5); q++) {
      const w = (k ? 0.68 : 1) * r * 0.55;
      flower(b, [p[0] + Math.cos(q * 1.26) * w, p[1] - r * 0.12, p[2] + Math.sin(q * 1.26) * w], r * 0.24, flowerKind(g) === 2 ? 1 : flowerKind(g), palette, bend(p[1]), lod);
    }
  }
}

/**
 * A strange one: a bare stem under a broad cap, dark and ribbed beneath, with younger ones about its foot.
 * @param {Builder} b
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/plants.js").PlantTraits} t
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {Rng} shape
 * @param {number} lod
 */
function capped(b, g, t, palette, shape, lod) {
  // Stalks bow to one side: what is solid is where they are at a walker's height, half way out.
  const caps = plantStems(g, "cap").map((s, k) => ({ x: s.x - s.height * 0.06 * g[PG.curl], z: s.z, h: s.height, r: k ? (t.spread * s.height * 0.8) / t.height : t.spread * 0.92 }));
  if (lod === 2) caps.length = 1;
  const sides = [18, 10, 7][lod];
  // Down the outside of the cap, under its lip and in to the stem: radius, height, and how lit.
  const whole = [[0.001, 1, 1], [0.38, 0.93, 1], [0.72, 0.7, 0.92], [0.94, 0.36, 0.75], [1, 0.08, 0.6], [0.9, 0, 0.2], [0.45, 0.2, 0.1], [0.1, 0.26, 0.05]];
  const profile = lod === 2 ? [0, 2, 4, 6].map((k) => whole[k]) : whole;
  for (const [k, c] of caps.entries()) {
    b.startPart();
    const bend = (/** @type {number} */ y) => bendAt(y, t.height, treeLimp(g[PG.wood]) * 0.8);
    const thick = c.h * (0.04 + 0.03 * g[PG.wood]) + 0.02;
    const deep = c.r * (0.62 - 0.2 * g[PG.crown]);
    const lean = c.h * 0.12 * g[PG.curl];
    const rows = [8, 4, 2][lod];
    const path = Array.from({ length: rows }, (_, q) => {
      const f = q / (rows - 1);
      return /** @type {V3} */ ([c.x + Math.sin(f * Math.PI) * lean, q === 0 ? -c.h * 0.08 : f * (c.h - deep * 0.7), c.z + Math.sin(f * Math.PI * 2) * lean * 0.4]);
    });
    tube(b, path, path.map((_, q) => thick * (1.7 - 0.9 * (q / (rows - 1)))), [9, 5, 3][lod], (f) => mix3(palette.bark, palette.young, 0.15 + 0.5 * f), (f) => bend(f * c.h));
    const first = b.position.length / 3;
    for (const [q, [w, y, lit]] of profile.entries()) {
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU;
        const under = lod === 2 ? q === 3 : q >= 5;
        // Gills beneath, a gently waved rim above.
        const r = c.r * w * (under ? (s & 1 ? 0.96 : 1.03) : 1 + 0.05 * Math.sin(a * 3 + k * 2) * w);
        const drop = Math.sin(a * 3 + k * 2) * 0.05 * c.r * w;
        const n = under ? unit([Math.cos(a) * 0.2, -1, Math.sin(a) * 0.2]) : unit([Math.cos(a) * w * w * 1.1, 1.05 - w * 0.75, Math.sin(a) * w * w * 1.1]);
        const top = mix3(palette.deep, palette.leaf, lit);
        const colour = under ? mix3(palette.deep, palette.bloom, s & 1 ? 0.12 : 0.32) : mix3(top, palette.young, Math.max(0, 0.75 - w));
        b.vertex([c.x + Math.cos(a) * r, c.h - deep + y * deep + drop, c.z + Math.sin(a) * r], n, colour, bend(c.h), under ? 0.2 : 0.7, 0, [Math.cos(a) * w, Math.sin(a) * w, under ? 1 : 0, skinOf(SKIN.cap, c.r)]);
      }
    }
    for (let q = 0; q < profile.length - 1; q++) for (let s = 0; s < sides; s++) {
      const a = first + q * sides + s;
      const d = first + q * sides + ((s + 1) % sides);
      b.index.push(a, d, a + sides, d, d + sides, a + sides);
    }
    if (lod === 0) for (let q = 0; q < 9; q++) {
      const a = q * 2.4 + k;
      const w = 0.25 + 0.6 * ((q * 0.618) % 1);
      const y = 1 - w * w * 0.82;
      lump(b, [c.x + Math.cos(a) * c.r * w, c.h - deep + y * deep, c.z + Math.sin(a) * c.r * w], [c.r * 0.085, c.r * 0.045, c.r * 0.085], a, w * 0.6, palette.bloom, palette.bloom, 1, bend(c.h));
    }
  }
}

/**
 * Thorns up a stem.
 * @param {Builder} b
 * @param {(f: number) => V3} at
 * @param {(f: number) => number} girth
 * @param {number} lo
 * @param {number} hi
 * @param {number} n
 * @param {number} length
 * @param {RGB} c
 * @param {Rng} rng
 * @param {number} top
 * @param {(y: number) => number} bend
 */
function thorns(b, at, girth, lo, hi, n, length, c, rng, top, bend) {
  for (let k = 0; k < n; k++) {
    const f = lo + ((hi - lo) * (k + 0.5)) / n;
    const a = k * 2.39996 + rng.range(-0.3, 0.3);
    const p = at(f);
    const r = girth(f);
    const out = /** @type {V3} */ ([Math.cos(a), 0.25, Math.sin(a)]);
    const base = /** @type {V3} */ ([p[0] + out[0] * r * 0.9, p[1], p[2] + out[2] * r * 0.9]);
    tube(b, [base, [base[0] + out[0] * length, base[1] + out[1] * length, base[2] + out[2] * length]], [length * 0.26, length * 0.03], 4, () => c, () => bend(f * top));
  }
}

/**
 * @param {Builder} b
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/plants.js").PlantTraits} t
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {Rng} rng
 * @param {number} lod
 * @param {string} form see `plantForm`
 */
function shrub(b, g, t, palette, rng, lod, form) {
  const H = t.height;
  const S = Math.max(t.spread, H * 0.34);
  const shape = rng.fork("shape");
  const bend = (/** @type {number} */ y) => bendAt(y, H, shrubLimp(g[PG.wood]));
  const kind = flowerKind(g);
  if (form === "barrels") {
    // Fat ribbed barrels in a family.
    for (const s of plantStems(g).slice(0, lod === 2 ? 1 : undefined)) {
      const f = s.height / H;
      const r = s.radius;
      const x = Math.hypot(s.x, s.z);
      const a = Math.atan2(s.z, s.x);
      const rows = [10, 6, 5][lod];
      const path = Array.from({ length: rows }, (_, q) => /** @type {V3} */ ([Math.cos(a) * x, q === 0 ? -H * 0.06 : (H * f * q) / (rows - 1), Math.sin(a) * x]));
      const radii = path.map((_, q) => r * Math.sqrt(Math.max(0.001, 1 - ((q / (rows - 1)) * 1.45 - 0.45) ** 2)));
      ribbed(b, path, radii, [10, 6, 4][lod], palette, () => 0);
      if (g[PG.bloom] > 0.3 && lod < 2) for (let q = 0; q < (lod ? 2 : 6); q++) flower(b, [Math.cos(a) * x + Math.cos(q * 1.05) * r * 0.34, H * f * 0.97, Math.sin(a) * x + Math.sin(q * 1.05) * r * 0.34], H * 0.055, kind === 2 ? 1 : kind, palette, 0, lod);
    }
    return;
  }
  if (form === "paddles") {
    // Pads growing from the rims of pads.
    /** @type {{ at: V3, r: number, heading: number, lean: number, depth: number }[]} */
    let front = [{ at: [0, 0, 0], r: H * 0.24, heading: shape.next() * TAU, lean: 0, depth: 0 }];
    front.push({ ...front[0], heading: front[0].heading + 1.7, lean: 0.35 });
    for (let depth = 0; depth < (lod === 2 ? 1 : 3); depth++) {
      const next = [];
      for (const q of front) {
        const top = /** @type {V3} */ ([q.at[0] + Math.cos(q.heading) * Math.sin(q.lean) * q.r * 1.9, q.at[1] + Math.cos(q.lean) * q.r * 1.9, q.at[2] + Math.sin(q.heading) * Math.sin(q.lean) * q.r * 1.9]);
        const mid = mix3(q.at, top, 0.5);
        lump(b, mid, [q.r * 0.8, q.r * 1.08, q.r * 0.24], q.heading, q.lean, palette.leaf, palette.young, 2 - lod, bend(mid[1]));
        const ears = depth === 2 ? 0 : 1 + (shape.next() < 0.6 ? 1 : 0);
        for (let e = 0; e < ears; e++) next.push({ at: top, r: q.r * shape.range(0.68, 0.86), heading: q.heading + shape.range(-0.7, 0.7), lean: q.lean + (e === 0 ? 0.42 : -0.5) * shape.range(0.6, 1.3), depth: depth + 1 });
        if (depth > 0 && g[PG.bloom] > 0.35 && lod === 0) flower(b, top, H * 0.045, kind === 2 ? 0 : kind, palette, bend(top[1]), lod);
      }
      front = next;
    }
    return;
  }
  if (form === "coils") {
    // Tendrils that rise and wind their tips up, each holding a bulb.
    const n = [6, 5, 3][lod];
    const rows = [22, 16, 7][lod];
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = k * 2.4 + shape.range(-0.2, 0.2);
      const h = H * (k === 0 ? 1 : shape.range(0.55, 0.9)) * 0.8;
      const coil = h * 0.2;
      const path = Array.from({ length: rows }, (_, q) => {
        const f = q / (rows - 1);
        if (f < 0.5) {
          const u = f / 0.5;
          const x = S * 0.5 * u * u * (k === 0 ? 0.3 : 1);
          return /** @type {V3} */ ([Math.cos(a) * x, h * Math.sin((u * Math.PI) / 2) - 0.03 * H, Math.sin(a) * x]);
        }
        // Round and in.
        const u = (f - 0.5) / 0.5;
        const w = Math.PI - u * TAU * 1.25;
        const r = coil * (1 - 0.72 * u);
        const x = S * 0.5 * (k === 0 ? 0.3 : 1) + coil + Math.cos(w) * r;
        return /** @type {V3} */ ([Math.cos(a) * x, h + Math.sin(w) * r, Math.sin(a) * x]);
      });
      tube(b, path, path.map((_, q) => H * 0.036 * (1 - 0.6 * (q / (rows - 1)))), [7, 4, 3][lod], (f) => mix3(palette.deep, palette.young, 0.25 + 0.75 * f), (f) => bend(Math.min(1, f * 2) * h));
      const end = path[rows - 1];
      if (lod < 2) bead(b, end, H * 0.055, palette.bloom, bend(h), lod ? 0 : 1);
    }
    return;
  }
  if (form === "fern") {
    const n = [11, 8, 5][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const a = k * 2.39996 + shape.range(-0.2, 0.2);
      const o = { from: /** @type {V3} */ ([Math.cos(a) * S * 0.05, 0, Math.sin(a) * S * 0.05]), heading: a, rise: 0.95 + 0.5 * f, length: H * (1.15 + 0.2 * shape.next()), arch: 1.35 + 0.9 * g[PG.droop], base: palette.deep, tip: mix3(palette.leaf, palette.young, 0.3 + 0.6 * f), bend: 0 };
      if (lod === 2) blade(b, { ...o, width: H * 0.36, segments: 3, widest: 0.45, blunt: 0.35 });
      else frond(b, { ...o, width: H * 0.46, pairs: lod ? 6 : 13, hang: 0.16 });
    }
    return;
  }
  if (form === "thornbush") {
    b.hide = SKIN.bark;
    // Bare crossing branches, armed, with a few leaves at their ends.
    if (lod === 2) return clump(b, { at: [0, H * 0.66, 0], radius: S * 0.95, flat: 0.5, detail: 1, lumps: 0.42, rng: shape.fork("far"), palette, bend: bend(H * 0.6), high: 0.5, open: true });
    const n = [9, 6, 4][lod];
    for (let k = 0; k < n; k++) {
      b.startPart();
      const a = k * 2.39996 + shape.range(-0.3, 0.3);
      const out = S * (0.35 + 0.75 * ((k * 0.618) % 1));
      const y = H * (1 - 0.45 * ((k * 0.618) % 1));
      const knee = /** @type {V3} */ ([Math.cos(a + 0.6) * out * 0.5, y * 0.5, Math.sin(a + 0.6) * out * 0.5]);
      const end = /** @type {V3} */ ([Math.cos(a) * out, y, Math.sin(a) * out]);
      tube(b, [[0, -0.05 * H, 0], knee, end], [H * 0.035, H * 0.025, H * 0.01], lod ? 3 : 5, (f) => mix3(palette.bark, palette.thorn, f), (f) => bend(f * y));
      if (lod === 0) for (let q = 0; q < 6; q++) {
        const p = mix3(knee, end, q / 6);
        const d = unit([Math.cos(q * 2.1 + k), 0.4, Math.sin(q * 2.1 + k)]);
        const l = H * 0.09;
        tube(b, [p, [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]], [l * 0.16, l * 0.02], 3, () => palette.thorn, () => bend(p[1]));
      }
      clump(b, { at: end, radius: S * (lod === 2 ? 0.42 : 0.24), flat: 0.7, detail: 1, lumps: 0.35, rng: shape.fork(`tuft-${k}`), palette, bend: bend(y), high: 0.7, sprigs: lod ? 0 : 60, leaf: leafLength(g, H) });
    }
    return;
  }
  if (form === "blades") {
    // Broad blades rising from the ground in layers: what lives in the shade of trees.
    const n = [13, 8, 5][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const stalk = H * (0.18 + 0.42 * f);
      const a = k * 2.39996 + shape.range(-0.2, 0.2);
      const foot = /** @type {V3} */ ([Math.cos(a) * S * 0.08, 0, Math.sin(a) * S * 0.08]);
      const head = /** @type {V3} */ ([Math.cos(a) * S * 0.26, stalk, Math.sin(a) * S * 0.26]);
      if (lod < 2) tube(b, [foot, mix3(foot, head, 0.55), head], [H * 0.02, H * 0.016, H * 0.012], lod ? 3 : 5, () => mix3(palette.deep, palette.leaf, 0.5), (q) => bend(q * stalk));
      blade(b, {
        from: lod < 2 ? head : foot,
        heading: a,
        rise: 0.5 + 0.75 * f,
        length: H * (0.5 + 0.12 * shape.next()) + (lod < 2 ? 0 : H * 0.3),
        width: H * (0.2 + 0.22 * g[PG.leafSize]),
        arch: 1.0 + 1.1 * g[PG.droop],
        segments: [10, 5, 2][lod],
        widest: 0.42,
        blunt: [0.04, 0.12, 0.6][lod],
        base: mix3(palette.deep, palette.leaf, 0.35 + 0.3 * f),
        tip: mix3(palette.leaf, palette.young, 0.25 + 0.6 * f),
        bend: bend(stalk),
      });
    }
    if (g[PG.bloom] > 0.5 && lod < 2) {
      tube(b, [[0, 0, 0], [0.02 * H, H * 0.6, 0], [0, H * 0.95, 0.03 * H]], [H * 0.02, H * 0.016, H * 0.012], lod ? 3 : 5, () => palette.leaf, (f) => bend(f * H));
      for (let k = 0; k < (lod ? 3 : 7); k++) flower(b, [Math.cos(k * 2.4) * H * 0.045, H * (0.8 + 0.035 * k), Math.sin(k * 2.4) * H * 0.045], H * 0.042, kind, palette, bend(H), lod);
    }
    return;
  }
  // Stems from one root, each with its own clump.
  b.hide = SKIN.bark;
  const heads = lod === 2 ? 1 : 3 + Math.round(2 * g[PG.branching]);
  const size = lod === 2 ? S : S * (0.72 - 0.05 * heads);
  for (let k = 0; k < heads; k++) {
    b.startPart();
    const a = k * 2.39996 + shape.range(-0.3, 0.3);
    const out = lod === 2 || k === 0 ? 0 : S - size * 0.85;
    const y = k === 0 ? H - size * 0.8 : H * shape.range(0.42, 0.62);
    const at = /** @type {V3} */ ([Math.cos(a) * out, Math.max(size * 0.5, y), Math.sin(a) * out]);
    if (lod < 2) tube(b, [[0, -0.05 * H, 0], [at[0] * 0.55, at[1] * 0.5, at[2] * 0.55], at], [H * 0.045, H * 0.032, H * 0.022], lod ? 3 : 5, (f) => mix3([palette.bark[0] * 0.7, palette.bark[1] * 0.7, palette.bark[2] * 0.7], palette.bark, f), (f) => bend(f * at[1]));
    clump(b, { at, radius: size, flat: 0.85, detail: lod ? 1 : 2, lumps: 0.32, rng: shape.fork(`head-${k}`), palette, bend: bend(at[1]), high: k === 0 ? 1 : 0.4, open: lod === 2, sprigs: lod ? 0 : 200, leaf: leafLength(g, H) });
    if (g[PG.bloom] > 0.45 && lod === 0) {
      const dots = rng.fork(`bloom-${k}`);
      for (let q = 0; q < 3 + 7 * g[PG.bloom]; q++) {
        const u = dots.next() * TAU;
        const v = dots.range(0, 0.95);
        const r = Math.sqrt(1 - v * v);
        flower(b, [at[0] + Math.cos(u) * r * size * 0.97, at[1] + v * size * 0.84, at[2] + Math.sin(u) * r * size * 0.97], H * 0.03, kind === 2 ? 0 : kind, palette, bend(at[1]), lod);
      }
    }
  }
}

/**
 * @param {Builder} b
 * @param {ArrayLike<number>} g
 * @param {import("../../../core/plants.js").PlantTraits} t
 * @param {import("./plant-colour.js").PlantPalette} palette
 * @param {Rng} rng
 * @param {number} lod
 * @param {string} form see `plantForm`
 */
function herb(b, g, t, palette, rng, lod, form) {
  const H = t.height;
  const S = Math.max(t.spread, H * 0.55);
  const shape = rng.fork("shape");
  const kind = flowerKind(g);
  if (form === "agave") {
    // Thick pointed leaves about a heart, and once in a while a tall flowering stem.
    const n = [17, 10, 6][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      blade(b, { from: [0, -0.02 * H, 0], heading: k * 2.39996, rise: 0.3 + 1.05 * f, length: S * 1.5 * (1 - 0.35 * f), width: S * 0.42, arch: -0.25 - 0.3 * g[PG.curl], segments: [4, 2, 1][lod], widest: 0.36, base: palette.leaf, tip: mix3(palette.young, palette.thorn, 0.35), bend: 0, fold: 0.5, blunt: 0.03, limp: 0.012, late: 0 });
    }
    if (g[PG.bloom] > 0.55 && lod < 2) {
      b.startPart();
      tube(b, [[0, 0, 0], [0.03 * H, H * 0.9, 0], [0, H * 1.7, 0.04 * H]], [H * 0.04, H * 0.03, H * 0.02], 4, () => palette.leaf, (f) => f * f * H * 0.12);
      for (let k = 0; k < (lod ? 3 : 7); k++) flower(b, [Math.cos(k * 2.4) * H * 0.1, H * (1.2 + 0.075 * k), Math.sin(k * 2.4) * H * 0.1], H * 0.07, kind, palette, H * 0.1, lod);
    }
    return;
  }
  if (form === "pods") {
    // Stalks that nod under a swollen pod.
    const n = [5, 4, 2][lod];
    for (let k = 0; k < n; k++) {
      const a = k * 2.4;
      b.startPart();
      const h = H * (k === 0 ? 1 : shape.range(0.5, 0.85));
      const x = S * 0.4 * (k === 0 ? 0.2 : 1);
      const top = /** @type {V3} */ ([Math.cos(a) * (x + h * 0.16), h * 0.92, Math.sin(a) * (x + h * 0.16)]);
      tube(b, [[Math.cos(a) * x * 0.4, -0.02 * H, Math.sin(a) * x * 0.4], [Math.cos(a) * x * 0.7, h * 0.6, Math.sin(a) * x * 0.7], [Math.cos(a) * x, h, Math.sin(a) * x], top], [H * 0.035, H * 0.026, H * 0.02, H * 0.016], [5, 3, 3][lod], (f) => mix3(palette.deep, palette.leaf, f), (f) => f * f * H * 0.12);
      lump(b, [top[0], top[1] - h * 0.13, top[2]], [h * 0.1, h * 0.17, h * 0.1], a, 0, mix3(palette.bloom, palette.young, 0.25), palette.leaf, lod ? 0 : 2, H * 0.12);
    }
    for (let k = 0; k < (lod === 2 ? 3 : 6); k++) blade(b, { from: [0, 0, 0], heading: k * 2.4 + 1, rise: 0.5, length: S * 0.9, width: S * 0.3, arch: 0.9, segments: lod ? 1 : 3, widest: 0.5, base: palette.deep, tip: palette.leaf, bend: 0, fold: 0.3, blunt: 0.15 });
    return;
  }
  if (form === "cushion") {
    // A low mound, tight against the wind.
    const r = Math.max(S, H * 0.8);
    clump(b, { at: [0, H * 0.12, 0], radius: r, flat: Math.min(0.75, (H * 0.8) / r), detail: lod ? 1 : 2, lumps: 0.3, rng: shape.fork("mound"), palette, bend: 0, high: 0.6, open: lod > 0 });
    if (g[PG.bloom] > 0.25 && lod < 2) for (let k = 0, all = lod ? 4 : Math.round(5 + 12 * g[PG.bloom]); k < all; k++) {
      // Spread as a sunflower's seeds are, so they never line up.
      const a = k * 2.39996;
      const w = Math.sqrt(((k + 0.5) / all) * 0.72);
      flower(b, [Math.cos(a) * r * w, H * 0.12 + Math.min(0.75 * r, H * 0.8) * Math.sqrt(1 - w * w) * 0.98, Math.sin(a) * r * w], H * 0.085, kind === 2 ? 1 : kind, palette, 0, lod);
    }
    return;
  }
  if (form === "fern") {
    const n = [9, 6, 4][lod];
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const o = { from: /** @type {V3} */ ([0, 0, 0]), heading: k * 2.39996 + shape.range(-0.2, 0.2), rise: 0.75 + 0.6 * f, length: H * 1.25, arch: 1.3 + 0.8 * g[PG.droop], base: palette.deep, tip: mix3(palette.leaf, palette.young, 0.3 + 0.6 * f), bend: 0 };
      if (lod) blade(b, { ...o, width: H * 0.4, segments: 3 - lod, widest: 0.45, blunt: 0.3 });
      else frond(b, { ...o, width: H * 0.5, pairs: 9, hang: 0.14 });
    }
    return;
  }
  const broad = form === "rosette";
  const n = broad ? [9, 6, 4][lod] : [17, 9, 5][lod];
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const a = k * 2.39996 + shape.range(-0.3, 0.3);
    const r = (broad ? 0.05 : 0.34) * S * Math.sqrt(1 - f);
    blade(b, {
      from: [Math.cos(a) * r, -0.02 * H, Math.sin(a) * r],
      heading: a,
      rise: broad ? 0.45 + 0.8 * f : 1.05 + 0.4 * f,
      length: H * (broad ? 1.05 : 0.95 + 0.25 * shape.next()),
      width: H * (broad ? 0.26 + 0.26 * g[PG.leafSize] : (0.085 + 0.1 * g[PG.leafSize]) * (lod === 2 ? 2.4 : lod === 1 ? 1.5 : 1)),
      arch: broad ? 1.2 + 0.8 * g[PG.droop] : 0.35 + 1.1 * g[PG.droop],
      segments: broad ? [6, 3, 2][lod] : [4, 2, 1][lod],
      blunt: broad ? [0.04, 0.15, 0.5][lod] : 0.04,
      widest: broad ? 0.5 : 0.25,
      base: palette.deep,
      tip: mix3(palette.leaf, palette.young, 0.3 + 0.6 * f),
      bend: 0,
      fold: broad ? 0.3 : 0,
      limp: broad ? 0.13 : 0.34,
    });
  }
  if (g[PG.bloom] > 0.5 && lod < 2) {
    const stalks = 1 + Math.round(2 * g[PG.bloom]);
    for (let k = 0; k < stalks; k++) {
      b.startPart();
      const a = k * 2.4 + 0.7;
      const at = /** @type {V3} */ ([Math.cos(a) * S * 0.22, H * (1.02 + 0.12 * k), Math.sin(a) * S * 0.22]);
      if (lod === 0) tube(b, [[0, 0, 0], [at[0] * 0.4, at[1] * 0.6, at[2] * 0.4], at], [H * 0.018, H * 0.014, H * 0.012], 3, () => palette.leaf, (f) => f * f * H * 0.1);
      flower(b, at, H * 0.085, kind, palette, H * 0.1, lod);
    }
  } else if (!broad && g[PG.crown] > 0.45 && lod < 2) {
    // Grasses without flowers to show go to seed.
    for (let k = 0; k < (lod ? 2 : 4); k++) {
      const a = k * 2.4 + 0.4;
      b.startPart();
      const h = H * (1.15 + 0.12 * k);
      const x = S * 0.3;
      const head = /** @type {V3} */ ([Math.cos(a) * x, h, Math.sin(a) * x]);
      if (lod === 0) tube(b, [[Math.cos(a) * x * 0.3, 0, Math.sin(a) * x * 0.3], [head[0] * 0.8, h * 0.6, head[2] * 0.8], head], [H * 0.012, H * 0.01, H * 0.008], 3, () => palette.leaf, (f) => f * f * H * 0.13);
      lump(b, head, [H * 0.035, H * 0.15, H * 0.035], a, 0.25, palette.straw, palette.young, 0, H * 0.13);
    }
  }
}

/**
 * A grove seen from high up: the tops of many trees run together into one lumpy mound, a unit across and a
 * unit tall, in greys that carry only its shading (each grove brings its own colour).
 * @param {Rng} rng
 * @returns {PlantGeometry}
 */
export function buildGrove(rng) {
  const b = new Builder();
  const grey = (/** @type {number} */ v) => /** @type {RGB} */ ([v, v, v]);
  clump(b, {
    at: [0, 0.12, 0],
    radius: 1,
    flat: 0.9,
    detail: 2,
    lumps: 0.42,
    rng,
    palette: { leaf: grey(215), deep: grey(120), young: grey(255), bark: grey(0), bloom: grey(0), thorn: grey(0), pollen: grey(0), straw: grey(0), glow: 0 },
    bend: 0,
    high: 0.8,
  });
  const whole = b.build();
  // Nothing shows of its underside.
  const index = [];
  for (let k = 0; k < whole.index.length; k += 3) {
    if ([0, 1, 2].some((c) => whole.position[whole.index[k + c] * 3 + 1] > -0.05)) index.push(whole.index[k], whole.index[k + 1], whole.index[k + 2]);
  }
  return { ...whole, index: Uint16Array.from(index) };
}

/**
 * A rock a unit from its middle to its side: a ball knocked flat on a few sides, its edges softened.
 * @param {number} shape which of the world's rocks
 * @param {Rng} rng the world's own stream for it
 * @param {import("../../../core/planet.js").PlanetLook} look
 * @param {boolean} mossy
 * @param {number} lod
 * @returns {PlantGeometry}
 */
export function buildRock(shape, rng, look, mossy, lod) {
  const b = new Builder();
  const { dirs, tris } = icosphere([3, 2, 1][lod]);
  const tall = [0.72, 0.5, 1.05][shape % 3];
  const cuts = Array.from({ length: 11 }, () => ({ n: unit([rng.normal(), rng.normal() * 0.8 + 0.25, rng.normal()]), at: rng.range(0.62, 0.95) }));
  /** @type {V3[]} */
  const points = dirs.map((d) => {
    // Cut by planes, each corner eased.
    let r = 1.12;
    for (const c of cuts) {
      const k = d[0] * c.n[0] + d[1] * c.n[1] + d[2] * c.n[2];
      if (k > 0.05) r = Math.min(r, c.at / k + 0.02);
    }
    return [d[0] * r, d[1] * r * tall + 0.12, d[2] * r];
  });
  const normals = points.map(() => /** @type {V3} */ ([0, 0, 0]));
  for (let k = 0; k < tris.length; k += 3) {
    const [p, q, r] = [points[tris[k]], points[tris[k + 1]], points[tris[k + 2]]];
    const n = cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]);
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) normals[tris[k + c]][a] += n[a];
    // What is under the ground is left out.
    if (Math.max(p[1], q[1], r[1]) > -0.18) b.index.push(tris[k], tris[k + 1], tris[k + 2]);
  }
  const moss = plantPalette(new Float32Array(32).fill(0.4), look).leaf;
  for (let k = 0; k < points.length; k++) {
    const n = unit(normals[k]);
    const y = Math.max(0, Math.min(1, (points[k][1] + 0.1) / tall));
    /** @type {RGB} */
    let c = mix3(mix3(look.rock, look.ground, 0.22), [255, 255, 255], 0.06 + 0.14 * y);
    c = mix3([c[0] * 0.5, c[1] * 0.5, c[2] * 0.52], c, 0.3 + 0.7 * y);
    if (mossy) c = mix3(c, moss, Math.max(0, Math.min(1, (n[1] - 0.35) * 2.6)) * 0.85);
    b.vertex(points[k], n, c, 0, 0, 0, [0, 0, 0, skinOf(SKIN.rock)]);
  }
  return b.build();
}
