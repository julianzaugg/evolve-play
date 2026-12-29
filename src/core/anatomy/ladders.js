// @ts-check
// Homology ladders: the grades a structure passes through as it evolves, each a range of one axis gene.
// An eye climbs from an eyespot through a cup and a pinhole to a lens; a paired fin from a fin fold
// through a rayed fin and a lobe fin to a paddle and a walking leg; a mouth from jawless through a jaw to
// a toothed or beaked jaw. The rungs are ranges of continuous genes, so a part midway up is midway between
// two grades. Mutation crosses at most one rung at a time (mutate.js), and at a leap the editor offers the
// parts on the rungs a lineage has reached plus the next one up; higher rungs show locked, with what they
// need (`unlocksOf`).

import { G } from "../genome.js";
import { A, SLOT_BLOCKS, slotPresent } from "./genes.js";
import { PRESETS } from "./presets.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./genes.js").SlotKind} SlotKind */
/** @typedef {import("./presets.js").Preset} Preset */

/**
 * @typedef {object} Rung
 * @property {string} key
 * @property {string} label
 * @property {number} from the axis value at which this rung starts
 */

/**
 * @typedef {object} Ladder
 * @property {string} key
 * @property {string} label
 * @property {SlotKind | "head"} block
 * @property {string} axis the gene within the block that climbs the ladder
 * @property {readonly Rung[]} rungs lowest first
 */

/** @type {Readonly<Record<string, Ladder>>} */
export const LADDERS = Object.freeze({
  eye: {
    key: "eye",
    label: "Eyes",
    block: "eye",
    axis: "grade",
    rungs: [
      { key: "eyespot", label: "Eyespot", from: 0 },
      { key: "cup", label: "Cup eye", from: 0.25 },
      { key: "pinhole", label: "Pinhole eye", from: 0.5 },
      { key: "lens", label: "Lens eye", from: 0.75 },
    ],
  },
  limb: {
    key: "limb",
    label: "Fins and limbs",
    block: "app",
    axis: "skeleton",
    rungs: [
      { key: "finFold", label: "Fin fold", from: 0 },
      { key: "rayedFin", label: "Rayed fin", from: 0.2 },
      { key: "lobeFin", label: "Lobe fin", from: 0.4 },
      { key: "paddle", label: "Paddle", from: 0.6 },
      { key: "leg", label: "Walking leg", from: 0.8 },
    ],
  },
  jaw: {
    key: "jaw",
    label: "Mouth",
    block: "mouth",
    axis: "jaw",
    rungs: [
      { key: "jawless", label: "Jawless mouth", from: 0 },
      { key: "jaw", label: "Hinged jaw", from: 1 / 3 },
      { key: "armedJaw", label: "Toothed or beaked jaw", from: 2 / 3 },
    ],
  },
  feeler: {
    key: "feeler",
    label: "Feelers",
    block: "feeler",
    axis: "sting",
    rungs: [
      { key: "barbel", label: "Barbel", from: 0 },
      { key: "stinger", label: "Stinging feeler", from: 0.5 },
    ],
  },
  dermal: {
    key: "dermal",
    label: "Skin outgrowths",
    block: "detail",
    axis: "kind",
    rungs: [
      { key: "crest", label: "Crest", from: 0 },
      { key: "spikes", label: "Spike row", from: 0.25 },
      { key: "plates", label: "Plates", from: 0.5 },
      { key: "horn", label: "Horn", from: 0.75 },
    ],
  },
});

/**
 * Which rung of a ladder an axis value is on.
 * @param {string} ladder
 * @param {number} value
 */
export function rungOf(ladder, value) {
  const rungs = LADDERS[ladder].rungs;
  let r = 0;
  for (let i = 1; i < rungs.length; i++) if (value >= rungs[i].from) r = i;
  return r;
}

/**
 * The axis value range of a rung, [from, to).
 * @param {string} ladder
 * @param {number} rung
 * @returns {[number, number]}
 */
export function rungRange(ladder, rung) {
  const rungs = LADDERS[ladder].rungs;
  return [rungs[rung].from, rung + 1 < rungs.length ? rungs[rung + 1].from : 1.000001];
}

/**
 * Clamp an axis value so it is at most `steps` rungs from `from`'s rung: mutation crosses one rung at a time.
 * @param {string} ladder
 * @param {number} from the parent's value
 * @param {number} to the proposed value
 * @param {number} [steps]
 */
export function clampRung(ladder, from, to, steps = 1) {
  const r0 = rungOf(ladder, from);
  const r1 = rungOf(ladder, to);
  if (Math.abs(r1 - r0) <= steps) return to;
  const target = r0 + Math.sign(r1 - r0) * steps;
  const [lo, hi] = rungRange(ladder, target);
  return Math.min(hi - 1e-4, Math.max(lo, to));
}

/**
 * The highest rung an anatomy has reached on each ladder; -1 where it has no part on that ladder.
 * @param {ArrayLike<number>} anat
 * @returns {Record<string, number>}
 */
export function reachedRungs(anat) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const ladder of Object.values(LADDERS)) {
    let best = -1;
    for (let s = 0; s < SLOT_BLOCKS[ladder.block].slots; s++) {
      if (!slotPresent(anat, ladder.block, s)) continue;
      best = Math.max(best, rungOf(ladder.key, anat[A.slot(ladder.block, s)[ladder.axis]]));
    }
    out[ladder.key] = best;
  }
  return out;
}

/**
 * @typedef {object} Unlock
 * @property {Preset} preset
 * @property {"open" | "next" | "locked"} status open parts may be placed at any time the editor allows;
 *   the next rung only at a leap; locked ones show as silhouettes
 * @property {"inherited" | "ladder" | "discovered" | "all" | null} source why it is open (or next)
 * @property {string} needs for a locked part, what it needs first (e.g. "needs: cup eye")
 */

/**
 * Which palette parts a lineage may use: those on rungs it has reached are open, the next rung is open at
 * a leap, and the rest are locked and say what they need. Parts discovered in the world (kept in save
 * state, not genes) and the dev "unlock everything" toggle open anything.
 * @param {ArrayLike<number>} anat
 * @param {ArrayLike<number> | null} genome the Cell-stage genome, for parts it already carries the makings of
 * @param {ReadonlySet<string> | readonly string[]} [discovered] preset keys found in the world
 * @param {{ all?: boolean }} [options]
 * @returns {Unlock[]}
 */
export function unlocksOf(anat, genome, discovered = [], options = {}) {
  const found = discovered instanceof Set ? discovered : new Set(discovered);
  const reached = reachedRungs(anat);
  // A cell line with working darts or toxin already makes the stinging cells a stinging feeler needs.
  const stings = genome ? genome[G.extrusomes] >= 0.2 || genome[G.toxin] >= 0.2 : false;
  return PRESETS.map((preset) => {
    const top = reached[preset.ladder];
    if (preset.rung <= top) return { preset, status: "open", source: "inherited", needs: "" };
    if (preset.ladder === "feeler" && preset.rung === 1 && stings) return { preset, status: "open", source: "inherited", needs: "" };
    if (found.has(preset.key)) return { preset, status: "open", source: "discovered", needs: "" };
    if (options.all) return { preset, status: "open", source: "all", needs: "" };
    if (preset.rung === top + 1) return { preset, status: "next", source: "ladder", needs: "" };
    const below = LADDERS[preset.ladder].rungs[preset.rung - 1];
    return { preset, status: "locked", source: null, needs: `needs: ${below.label.toLowerCase()}` };
  });
}
