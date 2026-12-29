// @ts-check
// Out of the pool: the body a line of the Cell stage takes with it when it is ready to become a creature, and what may be
// done to it as it goes (the user, 2026-12-28, after Spore at 26:30 of the playthrough video: the creature editor opens on
// the cell as it was, floating over its dais, with little but legs to put on it). It is a body-plan radiation, so the player
// picks the founder's form (pillar 1's exception) and every part still costs its owner. What the line evolved in the water
// comes along: its colours, the shape of its trunk, its eyes where they sat, its mouth by what it eats, its spines and
// feelers. Pure.
//
// There is more than one way out of the pool (`SHORES`). Only the land is built; the open sea is to follow (the user,
// 2026-12-28: a sea creature, and later sea tribes and cities), and needs its own row here, a swimmer's body in `bodyFor`, and
// a stage to arrive in: everything else asks the row.

import { G } from "../genome.js";
import { applyEdit, countPresent, finishEdit, leapSession } from "../anatomy/edit.js";
import { A, SLOT_BLOCKS, clamp01, faceMouth, readSlot, setSlot, slotPresent } from "../anatomy/genes.js";
import { anatomyFromGenome } from "../anatomy/homology.js";
import { WIDTH_MAX, WIDTH_MIN, readChain, withChain } from "../anatomy/spine.js";
import { cellForm } from "../cell-form.js";
import { PRESET, PRESETS } from "../anatomy/presets.js";
import { develop } from "./creature-agents.js";
import { STYLES } from "./creature-designs.js";
import { KIND_OF, partsOf, whyNot } from "./creature-species.js";

/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../anatomy/genes.js").SlotKind} SlotKind */
/** @typedef {import("./creature-founders.js").Founder} Founder */

/**
 * A way out of the pool.
 * @typedef {object} Shore
 * @property {string} name what the player is offered
 * @property {"land" | "water"} medium what the body is built and measured for
 * @property {boolean} built whether there is a stage to arrive in yet: only those are offered
 * @property {readonly string[]} limbs the palette parts that open there, beside the line's own
 * @property {string} ask what the editor asks for
 * @property {string} lacks what it says to a body without them
 */

/** @type {Readonly<Record<"land" | "sea", Readonly<Shore>>>} */
export const SHORES = Object.freeze({
  land: Object.freeze({
    name: "Go ashore",
    medium: "land",
    built: true,
    limbs: Object.freeze(["leg", "clawedLeg", "clovenLeg"]),
    ask: "Your line leaves the water. Give it legs to stand on, and draw its spine out as you like.",
    lacks: "It needs legs to go ashore: drag a pair onto its body",
  }),
  sea: Object.freeze({
    name: "Take to the open sea",
    medium: "water",
    built: false,
    limbs: Object.freeze(["pectoral", "caudal", "dorsal", "paddle"]),
    ask: "Your line leaves the pool for the open sea. Give it fins to swim with.",
    lacks: "It needs fins to swim: drag some onto its body",
  }),
});
/** @typedef {keyof typeof SHORES} ShoreKey */

/** How heavy the first creature is, kilograms: a small animal, as Spore's first are, but one the others notice. */
const FIRST_MASS = 4.5;
/** The least an eye must be to see on land. */
const EYE_LEAST = 0.55;

/** How much longer than it is wide the body begins, for a plain cell's form: stout, so there is something to stand on legs. */
const STOUT = 2.5;

/**
 * The trunk with the outline its line had as one cell (`cell-form.js`): the grazer's neck, the hunter's shoulders.
 * @param {AnatomyGenes} anat
 * @param {ArrayLike<number>} genome
 */
function shapedAsCell(anat, genome) {
  const c = readChain(anat);
  const form = cellForm(genome);
  const half = (c.spacing * (c.count - 1)) / (2 * STOUT * form.aspect);
  const last = form.widths.length - 1;
  c.widths = c.widths.map((_, i) => {
    const u = i / (c.count - 1);
    const j = Math.min(last - 1, Math.floor(u * last));
    const wide = form.widths[j] + (form.widths[j + 1] - form.widths[j]) * (u * last - j);
    // A plain oval, blunt at both ends.
    const oval = Math.sqrt(1 - 0.72 * (2 * u - 1) ** 2);
    return Math.max(WIDTH_MIN * 2, Math.min(WIDTH_MAX, (half * wide * oval) / c.thickness));
  });
  c.depthExps = c.depthExps.map(() => 0);
  return withChain(anat, c);
}

/** The mouth a line's food made. @param {ArrayLike<number>} genome */
function mouthFor(genome) {
  const diet = genome[G.diet];
  return diet > 0.62 ? "teeth" : diet > 0.38 ? "jaw" : "beak";
}

/**
 * The body a line leaves the pool in, before it is shaped: no limbs, for what it swam with is of no use ashore.
 * @param {ArrayLike<number>} genome its Cell-stage genome
 * @returns {AnatomyGenes}
 */
export function bodyFor(genome) {
  let anat = shapedAsCell(anatomyFromGenome(genome), genome);
  for (let s = 0; s < SLOT_BLOCKS.app.slots; s++) if (slotPresent(anat, "app", s)) setSlot(anat, "app", s, { present: 0 });
  const all = () => leapSession(anat, null, { all: true });
  // Its mouth, in the place it had.
  const met = applyEdit(anat, { op: "preset", kind: "mouth", slot: faceMouth(anat), preset: mouthFor(genome) }, all());
  if (met.ok) anat = new Float32Array(met.anat);
  // Its eyes, where they sat, but eyes that see through air; a line that felt its way gets a small pair.
  if (!countPresent(anat, "eye")) setSlot(anat, "eye", 0, { ...PRESET.lensEye.genes, present: 1 });
  for (let s = 0; s < SLOT_BLOCKS.eye.slots; s++) {
    if (!slotPresent(anat, "eye", s)) continue;
    const { size, at, around } = readSlot(anat, "eye", s);
    setSlot(anat, "eye", s, { ...PRESET.lensEye.genes, at: Math.min(at, 0.2), around, size: Math.max(size, EYE_LEAST) });
  }
  // As heavy as a first creature is: its size gene, found by halving, since what a body weighs goes with all of its shape.
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    anat[A.header.size] = mid;
    if ((develop(anat).physiology.mass ?? 0) < FIRST_MASS) lo = mid;
    else hi = mid;
  }
  anat[A.header.size] = clamp01((lo + hi) / 2);
  return finishEdit(anat);
}

/**
 * The editor's rules for it: freely shaped and painted, with the parts its line has and the limbs of the shore it makes for.
 * @param {AnatomyGenes} body
 * @param {ShoreKey} [shore]
 * @returns {import("../anatomy/edit.js").EditSession}
 */
export function landfallSession(body, shore = "land") {
  const own = partsOf(body);
  const limbs = new Set(SHORES[shore].limbs);
  return {
    mode: "leap",
    start: new Float32Array(body),
    unlocks: PRESETS.map((preset) => {
      const inherited = own.has(KIND_OF[preset.key] ?? "");
      const open = inherited || limbs.has(preset.key);
      return { preset, status: open ? "open" : "locked", source: inherited ? "inherited" : open ? "discovered" : null, needs: open ? "" : "Its line has not met this yet" };
    }),
  };
}

/** Why a body cannot leave the pool yet, in words, or "" if it can. @param {AnatomyGenes} anat @param {ShoreKey} [shore] */
export function notReady(anat, shore = "land") {
  return countPresent(anat, "app") < 1 ? SHORES[shore].lacks : whyNot(anat);
}

/**
 * The founder of the player's line in the Creature stage: the body as shaped, and the genome it had in the pool, whose
 * senses, wits and tastes go on with it.
 * @param {ArrayLike<number>} genome
 * @param {AnatomyGenes} anatomy
 * @returns {Founder}
 */
export function founderFrom(genome, anatomy) {
  const g = new Float32Array(genome);
  g[G.landAdapt] = 1;
  const { diet } = develop(anatomy).physiology;
  // It hankers after what its mouth is for, as every founder does, and leans the way it did.
  g[G.diet] = clamp01(0.5 * g[G.diet] + 0.5 * clamp01((diet.meat / Math.max(1e-6, diet.meat + diet.plant)) * 1.5 - 0.45));
  g[G.senses] = Math.max(0.35, g[G.senses]);
  g[G.sociality] = Math.max(0.4, g[G.sociality]);
  return { genome: g, anatomy: finishEdit(anatomy), style: Math.floor(clamp01(genome[G.patternScale]) * (STYLES - 1e-6)) };
}
