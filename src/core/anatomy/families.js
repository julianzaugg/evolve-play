// @ts-check
// Part families: the editor's palette as data. A family is a kind of part (legs, hands, tentacles, wings...)
// made by one generator reading the same continuous gene axes; its variants are named points on those axes
// (the presets in presets.js), so a part dropped on a body is never a fixed model: its sliders and handles
// write the family's axes, and a mutation can move it by degrees.
//
// Nothing here draws or simulates. The editor builds its tabs and tiles from `TAB_INFO` and `FAMILIES`; the
// rig finds what to animate by the tags and ports a family declares; tests check that every preset belongs to
// exactly one family, and that every family has variants to choose between.

import { PRESETS } from "./presets.js";

/** @typedef {import("./presets.js").Preset} Preset */

/**
 * @typedef {object} Family
 * @property {string} key
 * @property {string} label
 * @property {Preset["category"]} tab the palette tab it is shown on
 * @property {"app" | "eye" | "feeler" | "detail" | "mouth"} block the gene block its parts are written into
 * @property {readonly string[]} axes the genes the editor's handles and sliders write, most telling first
 * @property {readonly string[]} variants preset keys, in the order the palette shows them
 * @property {readonly string[]} tags capability tags the family's parts carry (tags.js)
 * @property {readonly string[]} ports animation ports the rig drives on those tags
 * @property {string} generator where the geometry is made: "field" (blended into the skin), "kit" (laid on
 *   the skin) or "both"
 */

/**
 * The editor's tabs, in order, as Spore's strip of category icons.
 * @type {Readonly<Record<Preset["category"], { label: string, hint: string }>>}
 */
export const TAB_INFO = Object.freeze({
  mouths: { label: "Mouths", hint: "jaws, beaks and bills" },
  eyes: { label: "Eyes", hint: "from a spot to a lens, or on a stalk" },
  legs: { label: "Legs and feet", hint: "to stand, walk and run" },
  arms: { label: "Arms and hands", hint: "to hold, cut and crush" },
  tentacles: { label: "Tentacles and feelers", hint: "boneless limbs that curl, grip and sense" },
  wings: { label: "Wings", hint: "skin or quills on a long arm" },
  fins: { label: "Fins and tails", hint: "to swim, steer and balance" },
  defence: { label: "Horns and spines", hint: "to fight, guard and display" },
});

/** @type {readonly Family[]} */
export const FAMILIES = Object.freeze([
  {
    key: "mouths",
    label: "Mouths and beaks",
    tab: "mouths",
    block: "mouth",
    axes: ["gape", "snout", "jaw", "beak", "hook", "teeth", "filter", "jawMuscle"],
    variants: ["sucker", "filterMouth", "jaw", "teeth", "beak", "hookBeak", "probeBill", "spoonBill", "crusherBeak", "proboscis"],
    tags: ["mouth"],
    ports: ["mouth.open"],
    generator: "kit",
  },
  {
    key: "eyes",
    label: "Eyes",
    tab: "eyes",
    block: "eye",
    axes: ["size", "bulge", "stalk", "grade"],
    variants: ["eyespot", "cupEye", "pinholeEye", "lensEye", "stalkEye", "bugEye"],
    tags: ["eye"],
    ports: ["eye.look"],
    generator: "both",
  },
  {
    key: "legs",
    label: "Legs and feet",
    tab: "legs",
    block: "app",
    axes: ["length", "girth", "bend", "joints", "spread", "fuse", "pad", "keratin", "rays"],
    variants: ["leg", "digiLeg", "plantLeg", "hoofLeg", "clovenLeg", "insectLeg", "webFoot", "clawedLeg"],
    tags: ["foot"],
    ports: ["foot.step"],
    generator: "both",
  },
  {
    key: "arms",
    label: "Arms, hands and claws",
    tab: "arms",
    block: "app",
    axes: ["length", "girth", "spread", "rays", "keratin", "joints", "curl", "studs"],
    variants: ["grabber", "scytheArm", "raptorArm", "pincerArm", "grasper"],
    tags: ["grasper", "claw"],
    ports: ["hand.close"],
    generator: "both",
  },
  {
    key: "tentacles",
    label: "Tentacles and feelers",
    tab: "tentacles",
    block: "app",
    axes: ["length", "girth", "curl", "studs", "taper", "fuse", "joints"],
    variants: ["whipTentacle", "coilTentacle", "suckerTentacle", "clubTentacle", "feelerTentacle"],
    tags: ["tentacle", "soft"],
    ports: ["soft.sway"],
    generator: "both",
  },
  {
    key: "feelers",
    label: "Feelers",
    tab: "tentacles",
    block: "feeler",
    axes: ["length", "girth", "sting"],
    variants: ["barbel", "antenna", "stinger"],
    tags: ["feeler", "soft"],
    ports: ["soft.sway"],
    generator: "both",
  },
  {
    key: "wings",
    label: "Wings",
    tab: "wings",
    block: "app",
    axes: ["length", "membrane", "spread", "rays", "webbing", "elevation", "sweep"],
    variants: ["batWing", "featherFan", "insectWing", "stubWing", "foldedWing"],
    tags: ["wing"],
    ports: ["wing.flap"],
    generator: "both",
  },
  {
    key: "fins",
    label: "Fins and tails",
    tab: "fins",
    block: "app",
    axes: ["length", "spread", "rays", "taper", "webbing", "skeleton", "girth"],
    variants: ["finFold", "pectoral", "pelvic", "dorsal", "anal", "caudal", "lobeFin", "paddle", "whipTail", "clubTail", "bladeTail", "plumeTail"],
    tags: ["fin", "caudal"],
    ports: ["fin.scull", "tail.whip"],
    generator: "both",
  },
  {
    key: "defence",
    label: "Horns and spines",
    tab: "defence",
    block: "detail",
    axes: ["length", "size", "count", "span", "sweep", "branch", "curl"],
    variants: ["crest", "spikes", "plates", "horn", "curvedHorn", "ramHorn", "antlers", "neckSpines", "bodyStuds"],
    tags: ["horn", "spikes", "plates", "crest"],
    ports: [],
    generator: "both",
  },
]);

/** Families by key. */
export const FAMILY = /** @type {Readonly<Record<string, Family>>} */ (Object.freeze(Object.fromEntries(FAMILIES.map((f) => [f.key, f]))));

/**
 * The family a preset belongs to.
 * @param {string} presetKey
 * @returns {Family | undefined}
 */
export function familyOf(presetKey) {
  return FAMILIES.find((f) => f.variants.includes(presetKey));
}

/**
 * The presets of a family, in palette order.
 * @param {Family} family
 * @returns {Preset[]}
 */
export function variantsOf(family) {
  return family.variants.map((k) => /** @type {Preset} */ (PRESETS.find((p) => p.key === k)));
}
