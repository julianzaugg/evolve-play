// @ts-check
// Mutation of the anatomy block, on its own stream (`birthRng.fork("anatomy")`), never touching
// `mutate` in src/core/genome.js or its draws.
//
// As for the genome: small Gaussian steps on a random subset of genes, rare uniform redraws, and each
// event mostly touches one family (`ANATOMY_THEMES`). On top:
// - knockouts: a working part is lost (its genes stay, dormant, and drift);
// - gains by serial duplication: a part is copied into a free slot a little behind it, the way new fin
//   pairs arise in real lineages; with nothing to copy, a dormant slot switches on at the bottom rung;
// - ladder axes cross at most one rung per mutation (an eye does not go from a spot to a lens at once);
// - placement (`at`, `around`) never takes point mutations: it moves by reach, as on a cell
//   (`rollAnatomyReach`, `anatomyReach`, mirroring `rollReach` and `placementReach`).

import { ANATOMY_GENES, ANATOMY_LENGTH, ANATOMY_PLACEMENT, A, PRESENT, SLOT_BLOCKS, SLOT_KINDS, canonicalise, clamp01 } from "./genes.js";
import { LADDERS, clampRung } from "./ladders.js";
import { matchSlots } from "./distance.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./genes.js").SlotKind} SlotKind */
/** @typedef {import("./genes.js").AnatomyThemeKey} AnatomyThemeKey */

/**
 * @typedef {object} AnatomyTheme
 * @property {AnatomyThemeKey} key
 * @property {string} label
 * @property {string} note
 * @property {readonly number[]} genes
 * @property {readonly SlotKind[]} slots slot kinds whose knockouts and gains it focuses
 */

/** Genes of layout 6's extension (mutated on their own sub-stream). */
const EXT = new Set(ANATOMY_GENES.flatMap((d) => (d.ext ? [d.index] : [])));

/** @param {AnatomyThemeKey} key */
const themeGenes = (key) => Object.freeze(ANATOMY_GENES.flatMap((d) => (d.theme === key ? [d.index] : [])));

/** @type {readonly AnatomyTheme[]} */
export const ANATOMY_THEMES = Object.freeze([
  { key: "trunk", label: "Trunk", note: "size, length, girth and build of the body", genes: themeGenes("trunk"), slots: [] },
  { key: "limbs", label: "Fins and limbs", note: "fins, their rays and webbing, and the bones that turn them into limbs", genes: themeGenes("limbs"), slots: ["app"] },
  { key: "head", label: "Head and mouth", note: "the head's shape, the jaw, teeth, beak and gape", genes: themeGenes("head"), slots: ["mouth"] },
  { key: "senses", label: "Senses", note: "eyes and feelers", genes: themeGenes("senses"), slots: ["eye", "feeler"] },
  { key: "armour", label: "Armour", note: "spines, plates, horns, crests, plating and venom", genes: themeGenes("armour"), slots: ["detail"] },
  { key: "skin", label: "Skin", note: "colour, pattern, scales and how wet the skin is", genes: themeGenes("skin"), slots: [] },
]);

export const THEME_FOCUS = 3;
export const THEME_BACKGROUND = 0.3;

/** The ladder each slot kind's (or the head's) axis climbs, by gene index. */
const LADDER_AXIS = (() => {
  /** @type {Map<number, string>} */
  const m = new Map();
  for (const ladder of Object.values(LADDERS)) {
    for (let s = 0; s < SLOT_BLOCKS[ladder.block].slots; s++) m.set(A.slot(ladder.block, s)[ladder.axis], ladder.key);
  }
  return m;
})();
/** The ladder a slot kind climbs. */
const LADDER_OF_KIND = /** @type {Record<SlotKind, string>} */ ({ app: "limb", eye: "eye", feeler: "feeler", detail: "dermal", mouth: "jaw" });

/**
 * @typedef {object} AnatomyMutationOptions
 * @property {number} [theme] index into `ANATOMY_THEMES`
 * @property {number} [rate] chance each gene takes a small point mutation
 * @property {number} [sigma]
 * @property {number} [macroRate] chance each gene is redrawn uniformly
 * @property {number} [knockoutRate] chance a working part is lost
 * @property {number} [gainRate] chance, per slot kind, a part is gained
 * @property {number} [background]
 * @property {Float32Array | null} [reach] from `rollAnatomyReach`: place the parts by chance within it (as
 *   wild lineages do); without it, placement is left for the player (or stays put)
 */

/**
 * A mutated copy of an anatomy block; the parent is never modified.
 * @param {AnatomyGenes} parent
 * @param {Rng} rng its own stream, `rng.fork("anatomy")`
 * @param {AnatomyMutationOptions} [options]
 * @returns {AnatomyGenes}
 */
export function mutateAnatomy(parent, rng, options = {}) {
  const { theme, rate = 0.12, sigma = 0.06, macroRate = 0.003, knockoutRate = 0.01, gainRate = 0.008, background = THEME_BACKGROUND, reach = null } = options;
  const t = theme === undefined ? null : ANATOMY_THEMES[theme];
  const focus = t ? new Set(t.genes) : null;
  const factor = (/** @type {number} */ i) => (focus ? (focus.has(i) ? THEME_FOCUS : background) : 1);
  const child = new Float32Array(parent);
  // Layout 6's extra slots draw on their own sub-stream, so every draw an older block made is made as before.
  const xr = rng.fork("ext");

  for (const d of ANATOMY_GENES) {
    // A limb's shape is the founder's, inherited as it is; so is the look.
    if (d.role === "placement" || d.role === "present" || d.role === "shape" || d.role === "look") continue;
    const r = d.ext ? xr : rng;
    const i = d.index;
    const f = factor(i);
    let v = child[i];
    if (r.chance(macroRate * f)) v = r.next();
    else if (r.chance(Math.min(0.95, rate * f))) v = clamp01(v + r.normal() * sigma);
    else continue;
    const ladder = LADDER_AXIS.get(i);
    child[i] = ladder ? clampRung(ladder, parent[i], v) : v;
  }

  for (const kind of SLOT_KINDS) {
    const block = SLOT_BLOCKS[kind];
    const f = t ? (t.slots.includes(kind) ? THEME_FOCUS : background) : 1;
    // A kind that came with layout 6 (mouths) draws wholly on the extension's sub-stream.
    const kr = block.baseSlots ? rng : xr;
    // Knockouts: loss of function, the commonest real mutation. A body never loses its last mouth (it could not eat).
    for (let s = 0; s < block.slots; s++) {
      const p = block.offsets[s];
      if (child[p] < PRESENT || !(s < block.baseSlots ? rng : xr).chance(knockoutRate * f)) continue;
      if (kind === "mouth" && block.offsets.filter((o) => child[o] >= PRESENT).length <= 1) continue;
      child[p] = 0.2;
    }
    // Gains: duplicate a working part a little behind itself, or wake a dormant slot at the bottom rung.
    if (!kr.chance(gainRate * f)) continue;
    let free = -1;
    for (let s = 0; s < block.slots && free < 0; s++) if (child[block.offsets[s]] < PRESENT) free = s;
    if (free < 0) continue;
    /** @type {number[]} */
    const working = [];
    for (let s = 0; s < block.slots; s++) if (child[block.offsets[s]] >= PRESENT) working.push(s);
    const dst = block.offsets[free];
    if (working.length) {
      const from = kr.pick(working);
      const src = block.offsets[from];
      child.copyWithin(dst, src, src + block.stride);
      // A copy is shaped as its source is: its shape handles (player data, never mutated) come with it.
      if (kind === "app" || kind === "eye" || kind === "mouth") {
        const hs = A.handles(kind, from);
        A.handles(kind, free).forEach((i, k) => (child[i] = child[hs[k]]));
      }
      const at = dst + block.genes.indexOf("at");
      child[at] = clamp01(child[at] + (child[at] > 0.9 ? -1 : 1) * (0.06 + kr.next() * 0.1));
      // A copied mouth is seated beside its source (a face mouth's copy is set on the head behind it).
      if (kind === "mouth") child[dst + block.genes.indexOf("seated")] = 1;
    } else {
      child[dst] = 1;
      const axis = dst + block.genes.indexOf(LADDERS[LADDER_OF_KIND[kind]].axis);
      child[axis] = Math.min(child[axis], LADDERS[LADDER_OF_KIND[kind]].rungs[1].from - 0.02);
    }
    child[dst] = Math.max(child[dst], 0.75);
  }

  if (reach) {
    const { lo, hi } = anatomyReach(parent, child, reach);
    for (const i of ANATOMY_PLACEMENT) child[i] = lo[i] + (EXT.has(i) ? xr : rng).next() * (hi[i] - lo[i]);
  }
  return canonicalise(child);
}

/**
 * How far each placement gene may move at one birth, as a half-width in gene units: usually not at all,
 * sometimes a step, rarely anywhere (as `rollReach` for a cell's parts).
 * @param {Rng} rng
 * @returns {Float32Array} indexed like the anatomy block; zero off the placement genes
 */
export function rollAnatomyReach(rng) {
  const reach = new Float32Array(ANATOMY_LENGTH);
  const xr = rng.fork("ext");
  for (const i of ANATOMY_PLACEMENT) {
    const r = EXT.has(i) ? xr : rng;
    const roll = r.next();
    reach[i] = roll < 0.55 ? 0 : roll < 0.95 ? 0.06 + Math.abs(r.normal()) * 0.08 : 1;
  }
  return reach;
}

/**
 * The range each placement gene of a child may take: within the reach of its parent's matching part,
 * or anywhere for a part the child has newly gained.
 * @param {ArrayLike<number>} parent
 * @param {ArrayLike<number>} child
 * @param {Float32Array} reach from `rollAnatomyReach`
 * @returns {{ lo: Float32Array, hi: Float32Array }} indexed like the anatomy block
 */
export function anatomyReach(parent, child, reach) {
  const lo = new Float32Array(child);
  const hi = new Float32Array(child);
  for (const kind of SLOT_KINDS) {
    const block = SLOT_BLOCKS[kind];
    const match = matchSlots(parent, child, kind, { axesOnly: true });
    for (let s = 0; s < block.slots; s++) {
      for (const name of ["at", "around"]) {
        const j = block.genes.indexOf(name);
        const i = block.offsets[s] + j;
        if (match[s] < 0) {
          lo[i] = 0;
          hi[i] = 1;
        } else {
          const p = parent[block.offsets[match[s]] + j];
          lo[i] = clamp01(p - reach[i]);
          hi[i] = clamp01(p + reach[i]);
        }
      }
    }
  }
  return { lo, hi };
}
