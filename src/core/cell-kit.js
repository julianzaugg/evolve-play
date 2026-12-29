// @ts-check
// The cell's kit of parts, as in Spore's Cell editor: mouths, movement, weapons and eyes. A gene unlocks a
// kind of part and its level sets how good each copy is; how many copies a cell carries and where each sits
// round its membrane are the player's (or, for a wild cell, chance's), kept in its body plan
// (`cell-layout.js`). Every copy pays upkeep and drag (see `expressCell`), so a part is never free.
// See docs/log/2026-12-17-cell-editor-plan.md. Pure data and functions of a genome.

import { G, GENES } from "./genome.js";
import { TISSUE_DIFF } from "./tissue.js";

/** @typedef {import("./genome.js").Genome} Genome */

/** Diet above this can bite other cells: a jaw is unlocked (a hunter's mouth). */
export const JAW_DIET = 0.45;

/** The kinds of part, by index. */
export const PART = Object.freeze({
  filter: 0,
  jaw: 1,
  pod: 2,
  flagellum: 3,
  cilia: 4,
  jet: 5,
  spike: 6,
  dart: 7,
  toxin: 8,
  eye: 9,
  stylet: 10,
  muscle: 11,
  tentacle: 12,
  gut: 13,
  nerve: 14,
});
export const KIND_COUNT = 15;

/**
 * The palette's rows, in Spore's order of the questions a cell answers: how it eats, moves, fights and sees;
 * then the organs only a body of many cells can have.
 */
export const ROWS = Object.freeze(/** @type {const} */ (["mouths", "movement", "weapons", "eyes", "organs"]));
/** @typedef {(typeof ROWS)[number]} Row */

/**
 * One kind of part.
 * @typedef {object} KindDef
 * @property {string} key
 * @property {string} label
 * @property {Row} row
 * @property {number} gene the gene that unlocks it and sets its level, or -1 for a part every cell has
 * @property {number} works the gene's value from which the part works (unlocked)
 * @property {number} max most copies one cell may carry
 * @property {number} arc half-width (radians) of what one copy covers round the membrane: what a mouth
 *   takes in, what a spike pricks, where a dart sac fires; 0 for a part whose reach is not an arc
 * @property {string} does what a copy does, for the palette
 * @property {boolean} [organ] made of many cells, so it works (and costs) only in a tissue body: a lone cell
 *   may carry one in its plan, where it lies dormant until the line grows into tissue
 */

/** @param {string} key */
const worksOf = (key) => /** @type {number} */ (GENES[G[key]].works);

/** Half-width of a mouth's reach (radians): food that touches the membrane within it is taken in. */
export const MOUTH_ARC = 1.0;
/** Half-width of a pseudopod's reach: prey it can wrap and engulf. */
export const POD_ARC = 1.1;
/** Half-width of the flank one spike cluster covers. */
export const SPIKE_ARC = 0.35;
/** Half-width of a dart sac's cone of fire. */
export const DART_ARC = 1.0;
/** Half-width of a stylet's reach: a needle works where it points, so a body must face what it drills. */
export const STYLET_ARC = 0.7;
/** Half-width of a tentacle's reach: long and limber, it seizes from well round the body. */
export const TENTACLE_ARC = 1.3;

/** @type {readonly KindDef[]} */
export const KINDS = Object.freeze([
  { key: "filter", label: "Filter mouth", row: "mouths", gene: -1, works: 0, max: 2, arc: MOUTH_ARC, does: "takes in loose food that touches it" },
  { key: "jaw", label: "Jaw", row: "mouths", gene: G.diet, works: JAW_DIET, max: 2, arc: MOUTH_ARC, does: "bites cells it meets, and takes in loose food" },
  { key: "pod", label: "Pseudopod", row: "mouths", gene: G.pseudopods, works: worksOf("pseudopods"), max: 4, arc: POD_ARC, does: "a soft arm: pulls sticky clumps apart, grazes rocks faster and crawls; with a jaw it swallows small prey whole" },
  { key: "flagellum", label: "Flagellum", row: "movement", gene: G.flagella, works: worksOf("flagella"), max: 4, arc: 0, does: "pushes hardest from the rear; pulls and turns from the front" },
  { key: "cilia", label: "Cilia", row: "movement", gene: G.cilia, works: worksOf("cilia"), max: 6, arc: 0, does: "a patch of cilia: turning, a little speed, and food swept in" },
  { key: "jet", label: "Jet", row: "movement", gene: G.jet, works: worksOf("jet"), max: 2, arc: 0, does: "a dash (C); from the rear it drives straight ahead" },
  { key: "spike", label: "Spike", row: "weapons", gene: G.spines, works: worksOf("spines"), max: 8, arc: SPIKE_ARC, does: "pricks and rams whatever meets it; crowds a mouth beside it" },
  { key: "dart", label: "Dart sac", row: "weapons", gene: G.extrusomes, works: worksOf("extrusomes"), max: 3, arc: DART_ARC, does: "fires paralysing darts (Q) at what is in front of it" },
  { key: "toxin", label: "Toxin gland", row: "weapons", gene: G.toxin, works: worksOf("toxin"), max: 3, arc: 0, does: "a toxic cloud (F) when attacked; more glands, a stronger cloud" },
  { key: "eye", label: "Eye", row: "eyes", gene: G.senses, works: 0.08, max: 4, arc: 0, does: "sees round where it sits; eyes forward see further" },
  { key: "stylet", label: "Stylet", row: "mouths", gene: G.horns, works: worksOf("horns"), max: 2, arc: STYLET_ARC, does: "a hollow needle: drills in where it points and drinks, slowly" },
  { key: "muscle", label: "Muscle", row: "organs", gene: G.limbGirth, works: worksOf("limbGirth"), max: 4, arc: 0, organ: true, does: "swims by undulating, and lunges (V); at the rear for speed, on the flanks for turning" },
  { key: "tentacle", label: "Tentacles", row: "organs", gene: G.grasp, works: worksOf("grasp"), max: 4, arc: TENTACLE_ARC, organ: true, does: "seize prey (E) and hold it to your mouth, spikes and all" },
  { key: "gut", label: "Gut", row: "organs", gene: G.differentiation, works: TISSUE_DIFF, max: 2, arc: 0, organ: true, does: "gets more out of big meals; heavy to carry" },
  { key: "nerve", label: "Brain", row: "organs", gene: G.intellect, works: worksOf("intellect"), max: 1, arc: 0, organ: true, does: "senses further and readies your weapons sooner; costly to feed" },
]);

/**
 * Whether a kind is an organ: made of many cells, so only a tissue body has the use (and the cost) of it.
 * @param {number} kind
 */
export const isOrgan = (kind) => KINDS[kind].organ === true;

/**
 * Whether a genome's gene unlocks a kind of part.
 * @param {number} kind
 * @param {ArrayLike<number>} g
 */
export function kindWorks(kind, g) {
  const d = KINDS[kind];
  if (d.gene < 0) return true;
  // A jaw needs a diet over its threshold, the rest their gene at it or over.
  return kind === PART.jaw ? g[d.gene] > d.works : g[d.gene] >= d.works;
}

/**
 * How good each copy of a kind is, 0 just unlocked .. 1 the best, from the gene's value past its threshold;
 * 0 for a kind the genome has not unlocked.
 * @param {number} kind
 * @param {ArrayLike<number>} g
 */
export function kindQuality(kind, g) {
  const d = KINDS[kind];
  if (d.gene < 0) return 1;
  if (!kindWorks(kind, g)) return 0;
  return Math.min(1, Math.max(0, (g[d.gene] - d.works) / (1 - d.works)));
}

/**
 * A kind's level as the player reads it: 0 locked, then I to III over equal thirds of the gene's range past
 * its threshold (as `stepOf` in cell-parts.js).
 * @param {number} kind
 * @param {ArrayLike<number>} g
 */
export function kindLevel(kind, g) {
  if (!kindWorks(kind, g)) return 0;
  if (KINDS[kind].gene < 0) return 1;
  return 1 + Math.min(2, Math.floor(kindQuality(kind, g) * 3));
}

/** What a kind just unlocked is worth against its best: the kinds that came with the organs start useful. */
const STRENGTH_FROM = 0.4;

/**
 * How strong a copy of a kind is, 0 for one not unlocked, else 0.4 just unlocked to 1 at its best.
 * @param {number} kind
 * @param {ArrayLike<number>} g
 */
export function kindStrength(kind, g) {
  return kindWorks(kind, g) ? STRENGTH_FROM + (1 - STRENGTH_FROM) * kindQuality(kind, g) : 0;
}

/** Sectors round the membrane in an arc mask: one bit each, 11.25 degrees wide. */
export const SECTORS = 32;
const SECTOR = (Math.PI * 2) / SECTORS;

/**
 * The sector an angle round the membrane falls in (0 the nose, positive on the right flank).
 * @param {number} a radians, any range
 */
export function sectorOf(a) {
  const t = (a + Math.PI) / (Math.PI * 2);
  return ((Math.floor((t - Math.floor(t)) * SECTORS) % SECTORS) + SECTORS) % SECTORS;
}

/**
 * Add an arc to a mask: every sector whose middle is within `half` of `centre`, and the sector the centre
 * itself falls in.
 * @param {number} mask
 * @param {number} centre radians
 * @param {number} half radians
 * @returns {number} the mask, as an unsigned 32-bit integer
 */
export function addArc(mask, centre, half) {
  let m = mask | (1 << sectorOf(centre));
  for (let s = 0; s < SECTORS; s++) {
    const mid = -Math.PI + (s + 0.5) * SECTOR;
    let d = Math.abs(mid - centre) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    if (d <= half) m |= 1 << s;
  }
  return m >>> 0;
}

/**
 * Whether an angle round the membrane falls within a mask.
 * @param {number} mask
 * @param {number} a radians
 */
export function inArc(mask, a) {
  return ((mask >>> sectorOf(a)) & 1) === 1;
}

/**
 * How much of the membrane a mask covers, 0..1.
 * @param {number} mask
 */
export function arcCover(mask) {
  let m = mask >>> 0;
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n / SECTORS;
}
