// @ts-check
// The builds the Creature stage's wild lines begin as (the user, 2026-12-23: the old ones were bad designs, and there are
// many more parts now). Each is thought out as one animal, its parts chosen to go together, and then varied: its measures,
// size and colours by the world, its looks by its style. Nothing here gives a line a role: what a body is good at is read
// from it as from any other, and from the first birth it changes by the same rules.
//
// A style is one number, inherited with the parts: which design a body's looks come from, and a seed for the choices among
// them. The drawing reads it (src/render/3d/clay-parts/clay-dress.js); no rule here does.

import { Composer } from "../anatomy/compose.js";
import { A } from "../anatomy/genes.js";
import { HARDS, HIDES, MARKINGS, lookValue } from "../anatomy/looks.js";
import { G, createGenome } from "../genome.js";
import { Rng } from "../rng.js";
import { canLive } from "./creature-founders.js";
import { develop } from "./creature-agents.js";

/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./creature-founders.js").Founder} Founder */
/** @typedef {[number, number]} Span least and most */

/**
 * @typedef {object} Design
 * @property {string} key
 * @property {string} label
 * @property {import("../anatomy/compose.js").Trunk} trunk
 * @property {Span} size of the size gene
 * @property {Span} girth the trunk's thickness
 * @property {Span} [waist] how much its middle swells
 * @property {number} [depth] how much deeper than wide it is
 * @property {number} [neck] vertebrae
 * @property {number} [tail]
 * @property {number} [taper] how thick the tail begins, of the trunk
 * @property {number[]} [legs] where along the trunk pairs of legs go
 * @property {"leg" | "clawedLeg" | "clovenLeg" | "suckerTentacle" | "whipTentacle"} [leg]
 * @property {Span} [long] its legs' length gene
 * @property {Span} [stout] and girth
 * @property {number} [stands] how far of its reach its shortest leg is let down
 * @property {number} [apart] how far out from its hips its feet stand, of the body's scale
 * @property {{ at: number, around: number, of: "grasper" | "suckerTentacle" | "coilTentacle" | "whipTentacle" | "clubTentacle", length: Span, girth: Span, walks?: boolean }[]} [arms]
 * @property {"grinder" | "jaw" | "teeth" | "beak" | "hookBeak"} mouth
 * @property {{ size: Span, around?: Span, at?: number, bulge?: number }} eye `at` along the head, 0 its nose
 * @property {{ of: string, at: number, around: number, genes?: Record<string, number>, head?: boolean }[]} [skin] horns, spines, plates, crests and feelers; `head`: placed along the head, not the trunk
 * @property {{ of: "batWing" | "featherFan" | "insectWing" | "stubWing" | "foldedWing", length: Span }} [wings]
 * @property {{ hue: Span[], sat?: Span, light?: Span, coat?: Span[], pattern?: number[], amount?: Span, scale?: Span }} paint hues and coats to pick from
 * @property {{ hide?: string[], marking?: string[], hard?: string[] }} [surface] the hides, patterns and horn and bone to
 *   pick from (looks.js); the old look where not said
 */

/** Patterns of the coat, as the paint gene has them. */
const [MOTTLED, STRIPED, SPOTTED, NETTED] = [0.1, 0.35, 0.6, 0.9];

/** @type {readonly Design[]} */
export const DESIGNS = Object.freeze([
  {
    key: "ramback", label: "Ram-headed grazer", trunk: "level", size: [0.42, 0.52], girth: [0.12, 0.14], depth: 0.12, neck: 2, tail: 2, taper: 0.4,
    legs: [0.24, 0.78], leg: "clovenLeg", long: [0.45, 0.6], stout: [0.2, 0.35], mouth: "grinder", eye: { size: [0.55, 0.7], around: [0.3, 0.34] },
    skin: [{ of: "ramHorn", at: 0.5, around: 0.26, head: true, genes: { length: 0.45, size: 0.25 } }],
    surface: { hide: ["fur", "natural", "leather"], hard: ["ringed", "ivory"] },
    paint: { hue: [[0.06, 0.1], [0.55, 0.6]], sat: [0.3, 0.5], light: [0.5, 0.64], coat: [[0.05, 0.12]], pattern: [MOTTLED, NETTED], amount: [0.2, 0.45] },
  },
  {
    key: "highneck", label: "Long-necked browser", trunk: "level", size: [0.5, 0.58], girth: [0.1, 0.12], depth: 0.1, neck: 11, tail: 4, taper: 0.5,
    legs: [0.24, 0.8], leg: "leg", long: [0.7, 0.85], stout: [0.35, 0.5], mouth: "grinder", eye: { size: [0.6, 0.75], around: [0.26, 0.3] },
    skin: [{ of: "horn", at: 0.55, around: 0.14, head: true, genes: { length: 0.22, size: 0.6, sweep: 0.5 } }],
    surface: { hide: ["natural", "pebbled"], marking: ["classic", "patches"] },
    paint: { hue: [[0.1, 0.14], [0.45, 0.52]], sat: [0.45, 0.6], light: [0.56, 0.68], coat: [[0.04, 0.08], [0.58, 0.64]], pattern: [NETTED, SPOTTED], amount: [0.5, 0.7], scale: [0.55, 0.8] },
  },
  {
    key: "shellback", label: "Shelled plodder", trunk: "level", size: [0.38, 0.46], girth: [0.15, 0.17], waist: [1.3, 1.6], depth: -0.1, neck: 3, tail: 3, taper: 0.35,
    legs: [0.2, 0.82], leg: "leg", long: [0.2, 0.3], stout: [0.65, 0.85], apart: 0.09, mouth: "beak", eye: { size: [0.5, 0.6], around: [0.3, 0.34] },
    skin: [{ of: "plates", at: 0.5, around: 0, genes: { size: 1, length: 0.8, count: 0, span: 0, sweep: 0.5 } }],
    surface: { hide: ["leather", "pebbled", "warts"], hard: ["weathered", "stone", "ivory"] },
    paint: { hue: [[0.22, 0.3], [0.08, 0.12]], sat: [0.35, 0.5], light: [0.42, 0.54], coat: [[0.12, 0.2]], pattern: [NETTED], amount: [0.3, 0.5] },
  },
  {
    key: "platetail", label: "Plated walker", trunk: "level", size: [0.44, 0.54], girth: [0.13, 0.15], waist: [1.1, 1.3], depth: 0.25, neck: 2, tail: 6, taper: 0.7,
    legs: [0.26, 0.76], leg: "leg", long: [0.35, 0.45], stout: [0.5, 0.7], mouth: "grinder", eye: { size: [0.45, 0.55] },
    skin: [{ of: "plates", at: 0.78, around: 0, genes: { size: 0.75, length: 0.5, count: 0.8, span: 1, sweep: 1 } }],
    surface: { hide: ["pebbled", "leather"], hard: ["ringed", "weathered"] },
    paint: { hue: [[0.0, 0.05], [0.3, 0.4], [0.72, 0.78]], sat: [0.4, 0.55], light: [0.46, 0.58], coat: [[0.05, 0.1], [0.5, 0.56]], pattern: [STRIPED, SPOTTED], amount: [0.25, 0.45] },
  },
  {
    key: "strider", label: "Striding bird", trunk: "level", size: [0.4, 0.5], girth: [0.12, 0.135], neck: 5, tail: 1, taper: 0.5,
    legs: [0.56], leg: "clawedLeg", long: [0.75, 0.9], stout: [0.3, 0.4], mouth: "beak", eye: { size: [0.7, 0.85], around: [0.3, 0.34] },
    wings: { of: "stubWing", length: [0.4, 0.55] },
    surface: { hide: ["feathers"], hard: ["ivory", "dark"] },
    paint: { hue: [[0.55, 0.62], [0.92, 0.98], [0.12, 0.15]], sat: [0.45, 0.65], light: [0.45, 0.6], coat: [[0.5, 0.56], [0.0, 0.05]], pattern: [MOTTLED], amount: [0.3, 0.5] },
  },
  {
    key: "wader", label: "Stilted wader", trunk: "level", size: [0.3, 0.38], girth: [0.1, 0.12], neck: 7, tail: 2, taper: 0.4,
    legs: [0.54], leg: "leg", long: [0.9, 1], stout: [0, 0.1], mouth: "beak", eye: { size: [0.6, 0.75], around: [0.28, 0.32] },
    skin: [{ of: "crest", at: 0.6, around: 0, head: true, genes: { length: 0.5, size: 0.7, span: 0.1 } }], wings: { of: "foldedWing", length: [0.55, 0.65] },
    surface: { hide: ["feathers", "slick"], hard: ["ivory", "amber"] },
    paint: { hue: [[0.94, 1], [0.48, 0.54]], sat: [0.45, 0.6], light: [0.62, 0.74], coat: [[0.98, 1], [0.6, 0.66]], pattern: [MOTTLED], amount: [0.2, 0.4] },
  },
  {
    key: "needlefly", label: "Six-legged darter", trunk: "level", size: [0.38, 0.46], girth: [0.085, 0.1], neck: 1, tail: 5, taper: 0.55,
    legs: [0.2, 0.42, 0.64], leg: "leg", long: [0.5, 0.65], stout: [0, 0.1], apart: 0.13, mouth: "teeth", eye: { size: [0.9, 1], around: [0.3, 0.34] },
    skin: [{ of: "antenna", at: 0.35, around: 0.14, head: true, genes: { length: 0.45 } }], wings: { of: "insectWing", length: [0.9, 1] },
    surface: { hide: ["shell"], hard: ["dark", "amber"] },
    paint: { hue: [[0.44, 0.5], [0.3, 0.36], [0.78, 0.84]], sat: [0.55, 0.7], light: [0.4, 0.52], coat: [[0.5, 0.6]], pattern: [STRIPED], amount: [0.4, 0.6], scale: [0.2, 0.4] },
  },
  {
    key: "stagbeetle", label: "Stag-jawed beetle", trunk: "level", size: [0.32, 0.42], girth: [0.13, 0.15], waist: [1.2, 1.4], depth: -0.12, neck: 1, tail: 0,
    legs: [0.24, 0.48, 0.74], leg: "leg", long: [0.3, 0.42], stout: [0.05, 0.2], apart: 0.14, mouth: "grinder", eye: { size: [0.55, 0.7], around: [0.36, 0.4] },
    skin: [{ of: "plates", at: 0.42, around: 0.1, genes: { size: 0.55, length: 0.25, count: 0.3, span: 0.7, sweep: 0.3 } }, { of: "antenna", at: 0.4, around: 0.2, head: true, genes: { length: 0.4 } }],
    surface: { hide: ["shell"], hard: ["dark", "painted", "pearl"] },
    paint: { hue: [[0.36, 0.46], [0.74, 0.8], [0.02, 0.06]], sat: [0.45, 0.6], light: [0.32, 0.44], coat: [[0.12, 0.16], [0.5, 0.55]], pattern: [MOTTLED, SPOTTED], amount: [0.2, 0.35] },
  },
  {
    key: "raptor", label: "Sickle-clawed runner", trunk: "level", size: [0.48, 0.58], girth: [0.1, 0.12], neck: 3, tail: 8, taper: 0.75,
    legs: [0.62], leg: "clawedLeg", long: [0.7, 0.85], stout: [0.4, 0.55], arms: [{ at: 0.26, around: 0.6, of: "grasper", length: [0.32, 0.4], girth: [0.15, 0.3] }],
    mouth: "teeth", eye: { size: [0.6, 0.7], around: [0.28, 0.32] },
    skin: [{ of: "neckSpines", at: 0.2, around: 0, genes: { length: 0.6, size: 0.1, count: 0.3, span: 0.3 } }],
    surface: { hide: ["scales", "feathers"], marking: ["classic", "tiger"], hard: ["ivory", "dark"] },
    paint: { hue: [[0.02, 0.07], [0.5, 0.56], [0.24, 0.3]], sat: [0.5, 0.65], light: [0.42, 0.54], coat: [[0.6, 0.7], [0, 0.04]], pattern: [STRIPED], amount: [0.4, 0.65], scale: [0.5, 0.75] },
  },
  {
    key: "sabre", label: "Sabre-toothed prowler", trunk: "level", size: [0.52, 0.62], girth: [0.115, 0.13], depth: 0.08, neck: 2, tail: 5, taper: 0.4,
    legs: [0.22, 0.78], leg: "leg", long: [0.45, 0.55], stout: [0.45, 0.6], mouth: "teeth", eye: { size: [0.55, 0.65], around: [0.24, 0.28] },
    surface: { hide: ["fur"], marking: ["classic", "tiger", "rosettes", "saddle"] },
    paint: { hue: [[0.07, 0.1], [0.58, 0.64], [0.86, 0.9]], sat: [0.45, 0.6], light: [0.48, 0.6], coat: [[0.03, 0.06], [0.62, 0.7]], pattern: [STRIPED, SPOTTED], amount: [0.5, 0.7], scale: [0.35, 0.6] },
  },
  {
    key: "lurker", label: "Long-snouted lurker", trunk: "level", size: [0.52, 0.62], girth: [0.11, 0.125], waist: [0.9, 1.1], depth: -0.15, neck: 1, tail: 8, taper: 0.85,
    legs: [0.24, 0.8], leg: "clawedLeg", long: [0.2, 0.3], stout: [0.4, 0.55], apart: 0.13, mouth: "teeth", eye: { size: [0.45, 0.55], around: [0.2, 0.24], bulge: 0.8 },
    skin: [{ of: "plates", at: 0.5, around: 0.12, genes: { size: 0.3, length: 0.3, count: 0.6, span: 0.9, sweep: 0.4 } }],
    surface: { hide: ["scales", "warts"], hard: ["dark", "weathered"] },
    paint: { hue: [[0.26, 0.34], [0.1, 0.13]], sat: [0.35, 0.5], light: [0.38, 0.48], coat: [[0.2, 0.3], [0.05, 0.08]], pattern: [STRIPED, MOTTLED], amount: [0.35, 0.55] },
  },
  {
    key: "knuckler", label: "Knuckle-walking ape", trunk: "leaning", size: [0.42, 0.52], girth: [0.13, 0.15], waist: [0.9, 1.1], depth: 0.05, neck: 1, tail: 0,
    legs: [0.88], leg: "leg", long: [0.35, 0.45], stout: [0.6, 0.75], arms: [{ at: 0.24, around: 0.6, of: "grasper", length: [0.8, 0.88], girth: [0.65, 0.85], walks: true }],
    mouth: "grinder", eye: { size: [0.45, 0.55], around: [0.24, 0.28] },
    surface: { hide: ["fur", "leather"], marking: ["classic", "saddle", "dipped"] },
    paint: { hue: [[0.62, 0.7], [0.04, 0.08], [0.9, 0.95]], sat: [0.25, 0.45], light: [0.36, 0.5], coat: [[0.05, 0.1], [0.55, 0.6]], pattern: [MOTTLED], amount: [0.2, 0.4] },
  },
  {
    key: "mantis", label: "Reared mantis", trunk: "reared", size: [0.48, 0.58], girth: [0.075, 0.09], neck: 1, tail: 2, taper: 0.7,
    legs: [0.54, 0.85], leg: "leg", long: [0.7, 0.85], stout: [0, 0.12], apart: 0.1, arms: [{ at: 0.24, around: 0.58, of: "grasper", length: [0.55, 0.65], girth: [0.3, 0.45] }],
    mouth: "teeth", eye: { size: [0.9, 1], around: [0.32, 0.36] },
    skin: [{ of: "antenna", at: 0.4, around: 0.12, head: true, genes: { length: 0.7 } }],
    surface: { hide: ["shell", "natural"], hard: ["painted", "ivory"] },
    paint: { hue: [[0.24, 0.3], [0.9, 0.95], [0.12, 0.15]], sat: [0.5, 0.65], light: [0.5, 0.62], coat: [[0.3, 0.36], [0.95, 1]], pattern: [MOTTLED, STRIPED], amount: [0.2, 0.4] },
  },
  {
    key: "drifter", label: "Tentacle-walker", trunk: "level", size: [0.38, 0.46], girth: [0.15, 0.175], waist: [1.2, 1.5], neck: 0, tail: 0,
    legs: [0.22, 0.5, 0.78], leg: "suckerTentacle", long: [0.85, 1], stout: [0.36, 0.44], mouth: "grinder", eye: { size: [0.85, 1], around: [0.26, 0.32], bulge: 0.8 },
    paint: { hue: [[0.8, 0.88], [0.5, 0.56], [0.0, 0.03]], sat: [0.45, 0.6], light: [0.52, 0.64], coat: [[0.88, 0.94], [0.12, 0.16]], pattern: [SPOTTED], amount: [0.35, 0.6], scale: [0.4, 0.7] },
  },
  {
    key: "gleaner", label: "Tentacle-armed forager", trunk: "level", size: [0.42, 0.5], girth: [0.12, 0.14], depth: 0.08, neck: 2, tail: 3, taper: 0.5,
    legs: [0.34, 0.8], leg: "leg", long: [0.45, 0.55], stout: [0.4, 0.55], arms: [{ at: 0.2, around: 0.44, of: "suckerTentacle", length: [0.65, 0.8], girth: [0.3, 0.42] }],
    mouth: "grinder", eye: { size: [0.6, 0.75] },
    skin: [{ of: "barbel", at: 0.2, around: 0.72, head: true, genes: { length: 0.45 } }],
    paint: { hue: [[0.48, 0.54], [0.07, 0.1], [0.68, 0.74]], sat: [0.4, 0.55], light: [0.5, 0.62], coat: [[0.55, 0.62], [0.9, 0.95]], pattern: [SPOTTED, MOTTLED], amount: [0.3, 0.5] },
  },
  {
    key: "bullfrog", label: "Wide-mouthed squatter", trunk: "stooped", size: [0.34, 0.44], girth: [0.17, 0.19], waist: [1, 1.2], depth: -0.1, neck: 0, tail: 0,
    legs: [0.36, 0.84], leg: "leg", long: [0.35, 0.45], stout: [0.4, 0.55], stands: 0.72, apart: 0.12, mouth: "grinder", eye: { size: [0.85, 1], around: [0.18, 0.22], bulge: 0.9 },
    paint: { hue: [[0.26, 0.36], [0.02, 0.05], [0.13, 0.16]], sat: [0.5, 0.65], light: [0.45, 0.58], coat: [[0.12, 0.16], [0.55, 0.6]], pattern: [SPOTTED], amount: [0.4, 0.6], scale: [0.3, 0.6] },
  },
  {
    key: "quillback", label: "Quilled gnawer", trunk: "level", size: [0.28, 0.36], girth: [0.15, 0.17], waist: [1.2, 1.4], depth: 0.1, neck: 0, tail: 1, taper: 0.4,
    legs: [0.26, 0.76], leg: "leg", long: [0.25, 0.35], stout: [0.35, 0.5], mouth: "grinder", eye: { size: [0.55, 0.7], around: [0.28, 0.32] },
    skin: [{ of: "spikes", at: 0.58, around: 0.02, genes: { length: 0.95, size: 0.05, count: 0.25, span: 0.75, sweep: 0.75 } }, { of: "spikes", at: 0.6, around: 0.2, genes: { length: 0.85, size: 0.05, count: 0.15, span: 0.7, sweep: 0.75 } }],
    paint: { hue: [[0.05, 0.09], [0.6, 0.68]], sat: [0.3, 0.45], light: [0.4, 0.52], coat: [[0.06, 0.1]], pattern: [MOTTLED], amount: [0.2, 0.4] },
  },
  {
    key: "stag", label: "Antlered runner", trunk: "level", size: [0.44, 0.54], girth: [0.1, 0.12], depth: 0.12, neck: 4, tail: 1, taper: 0.35,
    legs: [0.22, 0.8], leg: "clovenLeg", long: [0.7, 0.85], stout: [0.1, 0.25], mouth: "grinder", eye: { size: [0.55, 0.65], around: [0.3, 0.34] },
    skin: [{ of: "antlers", at: 0.55, around: 0.2, head: true, genes: { length: 0.55, size: 0.12, branch: 0.6 } }],
    paint: { hue: [[0.05, 0.08], [0.38, 0.44], [0.7, 0.76]], sat: [0.35, 0.5], light: [0.48, 0.6], coat: [[0.1, 0.13], [0.45, 0.5]], pattern: [SPOTTED], amount: [0.3, 0.5], scale: [0.15, 0.35] },
  },
  {
    key: "gatherer", label: "Upright gatherer", trunk: "upright", size: [0.42, 0.5], girth: [0.12, 0.14], waist: [1, 1.2], neck: 1, tail: 3, taper: 0.45,
    legs: [0.9], leg: "leg", long: [0.45, 0.6], stout: [0.4, 0.55], arms: [{ at: 0.36, around: 0.5, of: "grasper", length: [0.5, 0.6], girth: [0.2, 0.4] }],
    mouth: "grinder", eye: { size: [0.85, 1], around: [0.26, 0.3] },
    paint: { hue: [[0.46, 0.52], [0.84, 0.9], [0.14, 0.18]], sat: [0.45, 0.6], light: [0.52, 0.64], coat: [[0.55, 0.6], [0.95, 1]], pattern: [SPOTTED, STRIPED], amount: [0.3, 0.5] },
  },
  {
    key: "manyfoot", label: "Many-legged scuttler", trunk: "level", size: [0.5, 0.6], girth: [0.075, 0.09], waist: [0.4, 0.6], depth: -0.1, neck: 2, tail: 4, taper: 0.8,
    legs: [0.17, 0.35, 0.53, 0.71, 0.88], leg: "leg", long: [0.25, 0.32], stout: [0, 0.1], apart: 0.11, mouth: "teeth", eye: { size: [0.55, 0.7], around: [0.3, 0.34] },
    skin: [{ of: "plates", at: 0.52, around: 0, genes: { size: 0.45, length: 0.2, count: 0.7, span: 0.95, sweep: 0.2 } }, { of: "antenna", at: 0.35, around: 0.16, head: true, genes: { length: 0.8 } }],
    paint: { hue: [[0.0, 0.04], [0.1, 0.13], [0.56, 0.62]], sat: [0.5, 0.65], light: [0.4, 0.52], coat: [[0.12, 0.15], [0.95, 1]], pattern: [STRIPED], amount: [0.45, 0.65], scale: [0.2, 0.4] },
  },
  {
    key: "trunker", label: "Trunked giant", trunk: "level", size: [0.54, 0.62], girth: [0.15, 0.17], waist: [0.9, 1.1], depth: 0.12, neck: 1, tail: 2, taper: 0.3,
    legs: [0.24, 0.78], leg: "leg", long: [0.65, 0.75], stout: [0.75, 0.9], stands: 0.94, mouth: "grinder", eye: { size: [0.35, 0.45], around: [0.32, 0.36] },
    paint: { hue: [[0.58, 0.66], [0.96, 1], [0.08, 0.1]], sat: [0.15, 0.35], light: [0.5, 0.62], coat: [[0.6, 0.66]], pattern: [MOTTLED], amount: [0.15, 0.3] },
  },
  {
    key: "frillneck", label: "Frilled lunger", trunk: "level", size: [0.48, 0.58], girth: [0.095, 0.11], neck: 3, tail: 8, taper: 0.7,
    legs: [0.24, 0.78], leg: "clawedLeg", long: [0.4, 0.5], stout: [0.2, 0.35], apart: 0.1, mouth: "teeth", eye: { size: [0.6, 0.75], around: [0.24, 0.28] },
    skin: [{ of: "crest", at: 0.2, around: 0, genes: { length: 1, size: 0.9, span: 0.05, sweep: 0.2 } }],
    paint: { hue: [[0.08, 0.12], [0.44, 0.5], [0.94, 0.99]], sat: [0.5, 0.65], light: [0.48, 0.6], coat: [[0.0, 0.05], [0.14, 0.17]], pattern: [NETTED, SPOTTED], amount: [0.35, 0.55] },
  },
  {
    key: "tusker", label: "Tusked rooter", trunk: "level", size: [0.38, 0.48], girth: [0.145, 0.165], waist: [1, 1.15], depth: 0.2, neck: 0, tail: 1, taper: 0.25,
    legs: [0.24, 0.78], leg: "clovenLeg", long: [0.3, 0.4], stout: [0.35, 0.5], mouth: "grinder", eye: { size: [0.4, 0.5], around: [0.28, 0.32] },
    skin: [{ of: "neckSpines", at: 0.3, around: 0, genes: { length: 0.55, size: 0.1, count: 0.4, span: 0.45 } }],
    paint: { hue: [[0.94, 0.99], [0.05, 0.08], [0.3, 0.35]], sat: [0.35, 0.5], light: [0.44, 0.58], coat: [[0.04, 0.08]], pattern: [MOTTLED, SPOTTED], amount: [0.25, 0.45] },
  },
  {
    key: "drake", label: "Winged drake", trunk: "level", size: [0.5, 0.6], girth: [0.105, 0.12], neck: 5, tail: 8, taper: 0.75,
    legs: [0.26, 0.78], leg: "clawedLeg", long: [0.45, 0.55], stout: [0.4, 0.55], mouth: "teeth", eye: { size: [0.55, 0.65], around: [0.26, 0.3] },
    skin: [{ of: "curvedHorn", at: 0.55, around: 0.22, head: true, genes: { length: 0.4, size: 0.2 } }, { of: "spikes", at: 0.55, around: 0, genes: { length: 0.45, size: 0.1, count: 0.5, span: 0.8, sweep: 0.6 } }],
    wings: { of: "batWing", length: [0.7, 0.85] },
    paint: { hue: [[0.98, 1], [0.36, 0.42], [0.68, 0.74]], sat: [0.5, 0.65], light: [0.38, 0.5], coat: [[0.05, 0.1], [0.5, 0.55]], pattern: [NETTED], amount: [0.25, 0.45] },
  },
]);

/** The designs with a flesh eater's mouth, and the rest; and how often a line is one of the first: land feeds few hunters. */
const HUNTING = DESIGNS.map((d, i) => (d.mouth === "teeth" || d.mouth === "hookBeak" ? i : -1)).filter((i) => i >= 0);
const GRAZING = DESIGNS.map((_, i) => i).filter((i) => !HUNTING.includes(i));
const HUNTERS = 0.25;

/** Looks a design has: `style` is `design * LOOKS + look`. */
export const STYLES = 4096;
/** Which design a style is of. @param {number} style */
export const designOf = (style) => DESIGNS[Math.floor(style / STYLES)] ?? null;

/** How many bodies of each design there are to begin from: each is built once. */
const BUILDS = 6;
/** @type {Map<string, AnatomyGenes>} */
const built = new Map();

/** Its `k`th body, before its size and colours. @param {Design} d @param {number} k @returns {AnatomyGenes} */
export function buildDesign(d, k) {
  const key = `${d.key}/${k}`;
  const had = built.get(key);
  if (had) return had;
  const r = new Rng(`design/${key}`);
  const c = new Composer(r);
  c.size((d.size[0] + d.size[1]) / 2);
  c.trunk({ trunk: d.trunk, neck: d.neck ?? 0, tail: d.tail ?? 0, girth: d.girth, waist: d.waist, depth: d.depth, taper: d.taper });
  const soft = /Tentacle$/.test(d.leg ?? "");
  const [long, stout] = [r.range(...(d.long ?? [0.4, 0.6])), r.range(...(d.stout ?? [0.3, 0.5]))];
  const legs = (d.legs ?? []).map((at) => c.add(/** @type {string} */ (d.leg), c.along(at), d.trunk === "upright" ? 0.52 : soft ? 0.7 : 0.68, soft ? { length: long, girth: stout, curl: r.range(0.05, 0.25), bend: 0.45 } : { length: long, girth: stout }));
  const walking = (d.arms ?? []).filter((q) => q.walks);
  if (soft) c.spread(legs, r.range(0.5, 0.6));
  else if (!walking.length) c.stand(legs, d.stands ?? r.range(0.84, 0.92), d.apart);
  for (const q of d.arms ?? []) {
    const slot = c.add(q.of, c.along(q.at), q.around, { length: r.range(...q.length), girth: r.range(...q.girth) });
    if (q.walks) c.stand([...legs, slot], 0.86, d.apart);
    else if (q.of === "grasper") c.hang(slot);
  }
  const head = (/** @type {number} */ at) => c.along(at * 0.18);
  if (d.mouth === "grinder") c.add("jaw", undefined, undefined, { teeth: 0.02, jawMuscle: r.range(0.6, 0.75) });
  else c.add(d.mouth);
  c.add("lensEye", head(d.eye.at ?? 0.4), r.range(...(d.eye.around ?? [0.26, 0.32])), { size: r.range(...d.eye.size), bulge: d.eye.bulge ?? 0.5 });
  for (const s of d.skin ?? []) c.add(s.of, s.head ? head(s.at) : c.along(s.at), s.around, s.genes);
  if (d.wings) c.add(d.wings.of, c.along(0.32), 0.24, { length: r.range(...d.wings.length) });
  built.set(key, c.a);
  return c.a;
}

/** @param {number} v */
const unit = (v) => v - Math.floor(v);

/**
 * Give a line's first body its hide, pattern and horn, from those its design may have.
 * @param {AnatomyGenes} anatomy written in place @param {Design} d @param {Rng} r its own stream
 */
function surfaceOf(anatomy, d, r) {
  for (const [gene, list] of /** @type {const} */ ([["hide", HIDES], ["marking", MARKINGS], ["hard", HARDS]])) {
    const from = d.surface?.[gene];
    if (from) anatomy[A.look[gene]] = lookValue(list.indexOf(r.pick(from)));
  }
  anatomy[A.look.hideSize] = r.range(0.3, 0.7);
  anatomy[A.look.hideDepth] = r.range(0.3, 0.55);
}

/**
 * A line's first body of a design: one of its builds, sized and painted for this world.
 * @param {number} index into `DESIGNS`
 * @param {Rng} r its own stream
 * @returns {Founder}
 */
export function founderOf(index, r) {
  const d = DESIGNS[index];
  const anatomy = new Float32Array(buildDesign(d, r.int(0, BUILDS)));
  anatomy[A.header.size] = r.range(...d.size);
  anatomy[A.header.muscle] = r.range(0.35, 0.7);
  anatomy[A.header.stiffness] = r.range(0.3, 0.6);
  anatomy[A.header.respiration] = 0.9;
  anatomy[A.header.bladder] = 0;
  const { paint: p } = d;
  /** @param {keyof typeof A.paint} k @param {number} v */
  const put = (k, v) => (anatomy[A.paint[k]] = v);
  put("baseHue", unit(r.range(...r.pick(p.hue))));
  put("baseSat", r.range(...(p.sat ?? [0.4, 0.6])));
  put("baseLight", r.range(...(p.light ?? [0.45, 0.6])));
  put("coatHue", unit(p.coat ? r.range(...r.pick(p.coat)) : r.next()));
  put("coatSat", r.range(0.4, 0.6));
  put("coatLight", r.range(0.25, 0.65));
  put("coatPattern", r.pick(p.pattern ?? [MOTTLED]));
  put("coatAmount", r.range(...(p.amount ?? [0.3, 0.5])));
  put("coatScale", r.range(...(p.scale ?? [0.35, 0.65])));
  put("countershade", 0.7);
  put("bellyLight", r.range(0.75, 0.9));
  surfaceOf(anatomy, d, r.fork("look"));
  const { physiology } = develop(anatomy);
  const { diet } = physiology;
  const genome = createGenome();
  genome[G.landAdapt] = 1;
  genome[G.diet] = Math.max(0, Math.min(1, (diet.meat / (diet.meat + diet.plant)) * 1.5 - 0.45 + r.normal() * 0.12));
  genome[G.sociality] = r.next();
  genome[G.senses] = r.range(0.2, 0.8);
  genome[G.intellect] = r.range(0.1, 0.5);
  return { genome, anatomy, style: index * STYLES + r.int(0, STYLES) };
}

/**
 * One draw at a line's first body, of any design: null when it could not live.
 * @param {Rng} r its own stream
 * @returns {Founder | null}
 */
export function designTry(r) {
  const pick = r.fork("design");
  const some = pick.chance(HUNTERS) ? HUNTING : GRAZING;
  const f = founderOf(some[pick.int(0, some.length)], r);
  return canLive(develop(f.anatomy)) ? f : null;
}
