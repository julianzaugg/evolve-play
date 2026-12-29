// @ts-check
// Hand-set anatomies. Two kinds:
// - references: real body plans (lamprey, eel, tuna, ray, lobe-fin) and a blank spine, a behavioural
//   regression set for the physiology and the rig, whose swim modes should come out as the real animals'
//   do (anguilliform, thunniform, rajiform);
// - showcase creatures: invented, playful bodies in the Spore spirit (nothing here need match an animal on
//   Earth), on land and in water, for the editor's pedestal and scenarios.

import { A, HEADER_GENES, LOOK_GENES, PAINT_GENES, STATIONS, TRUNK_GENES, bodyFromGenes, canonicalise, createAnatomy, freeSlot, legacyTrunkLength, setSlot, mouthsFromGenes, spineFromLegacy } from "./genes.js";
import { PRESET } from "./presets.js";
import { readChain, withChain } from "./spine.js";
import { bodyLength } from "./build.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./genes.js").SlotKind} SlotKind */

/**
 * @typedef {object} SculptSpec
 * @property {string} label
 * @property {"reference" | "water" | "land" | "rigblock"} [kind] a reference body plan, an invented showcase creature, or a
 *   reference body built from signed-off rigblocks (kept apart, so the regression grids over the showcase bodies stay as
 *   they were)
 * @property {Partial<Record<string, number>>} header
 * @property {number[]} girth one value per station, nose to tail
 * @property {number[] | number} [depth]
 * @property {number[] | number} [lift]
 * @property {string} mouth a mouth preset
 * @property {boolean} [mouthless] the body starts with no mouth at all (the blank trunk)
 * @property {{ count?: number, spacing?: number, thickness?: number, widths?: number[], depthExps?: number[] }} [spine] the
 *   chain of vertebrae itself, over what the old-style values above give it (spine.js): the blank bean is shaped so
 * @property {Partial<Record<string, number>>} [head] head genes over the mouth preset
 * @property {[SlotKind, string, Partial<Record<string, number>>?][]} [slots] preset parts, with overrides
 * @property {Partial<Record<string, number>>} [paint]
 * @property {{ face?: string }} [look] what the player chose for the look beyond paint (purely visual, no gene: an authored
 *   face style, `FACE_STYLES` in src/render/3d/authored-face.js)
 * @property {import("./planned-limb.js").RigblockChoice} [rigblocks] the reference bodies only: the rigblocks the body is
 *   built from (its legs laid along their plans, its authored mouth and eyes), passed to `anatomyOf`
 */

/** Paint every sculpt starts from. */
export const DEFAULT_PAINT = Object.freeze({
  baseHue: 0.1, baseSat: 0.5, baseLight: 0.5,
  coatHue: 0.06, coatSat: 0.55, coatLight: 0.28, coatPattern: 0.6, coatScale: 0.5, coatAmount: 0.5, coatWarp: 0.4,
  detailHue: 0.55, detailSat: 0.5, detailLight: 0.75, detailPattern: 0.6, detailScale: 0.6, detailAmount: 0.2,
  countershade: 0.8, bellyLight: 0.8, finTint: 0.5, sheen: 0.4,
  scaleSize: 0.3, scaleRelief: 0.15, wetness: 0.6, plating: 0.05,
});

/** @type {Readonly<Record<string, SculptSpec>>} */
export const SCULPTS = Object.freeze({
  lamprey: {
    kind: "reference",
    label: "Lamprey",
    header: { size: 0.42, vertebrae: 0.95, length: 0.92, muscle: 0.45, stiffness: 0.08, respiration: 0, bladder: 0, venom: 0 },
    girth: [0.22, 0.34, 0.36, 0.36, 0.36, 0.35, 0.33, 0.28, 0.2, 0.1],
    depth: [0.5, 0.5, 0.5, 0.5, 0.52, 0.55, 0.6, 0.66, 0.7, 0.7],
    mouth: "sucker",
    head: { width: 0.35, depth: 0.4, snout: 0.35, gape: 0.6, mouthAt: 0.55 },
    slots: [
      ["app", "finFold", { at: 0.66, around: 0, sweep: 0.85, length: 0.14, spread: 0.6 }],
      ["app", "finFold", { at: 0.8, around: 0, sweep: 0.85, length: 0.18, spread: 0.7 }],
      ["app", "caudal", { skeleton: 0.06, rays: 0.1, length: 0.18, spread: 0.75, taper: 0.7 }],
      ["eye", "cupEye", { at: 0.06, around: 0.32, size: 0.35 }],
    ],
    paint: { baseHue: 0.2, baseSat: 0.45, baseLight: 0.45, coatHue: 0.17, coatSat: 0.5, coatLight: 0.22, coatPattern: 0.6, coatAmount: 0.6, coatScale: 0.55, countershade: 0.7, bellyLight: 0.6, scaleSize: 0, scaleRelief: 0, wetness: 0.6, sheen: 0.4 },
  },
  eel: {
    kind: "reference",
    label: "Eel",
    header: { size: 0.5, vertebrae: 1, length: 0.85, muscle: 0.55, stiffness: 0.12, respiration: 0.15, bladder: 0.3, venom: 0 },
    girth: [0.2, 0.36, 0.4, 0.42, 0.42, 0.4, 0.36, 0.3, 0.22, 0.12],
    depth: [0.55, 0.55, 0.55, 0.56, 0.58, 0.62, 0.68, 0.74, 0.78, 0.78],
    mouth: "jaw",
    head: { width: 0.4, depth: 0.42, snout: 0.5, gape: 0.6, teeth: 0.4, mouthAt: 0.45 },
    slots: [
      ["app", "pectoral", { at: 0.15, length: 0.16, rays: 0.4, spread: 0.45, taper: 0.4 }],
      ["app", "caudal", { skeleton: 0.22, rays: 0.4, length: 0.12, spread: 0.6, taper: 0.8 }],
      ["eye", "lensEye", { at: 0.05, around: 0.3, size: 0.3 }],
      ["detail", "crest", { at: 0.62, around: 0, span: 0.82, size: 0.15, length: 0.3, count: 0.9 }],
      ["detail", "crest", { at: 0.78, around: 1, span: 0.45, size: 0.12, length: 0.3, count: 0.8 }],
    ],
    paint: { baseHue: 0.3, baseSat: 0.45, baseLight: 0.38, coatHue: 0.32, coatSat: 0.4, coatLight: 0.25, coatPattern: 0.1, coatAmount: 0.3, countershade: 1, bellyLight: 0.8, detailHue: 0.14, detailSat: 0.8, detailLight: 0.7, detailPattern: 0.6, detailAmount: 0.25, scaleSize: 0, scaleRelief: 0, wetness: 0.6, sheen: 0.5 },
  },
  tuna: {
    kind: "reference",
    label: "Tuna",
    header: { size: 0.62, vertebrae: 0.3, length: 0.3, muscle: 0.9, stiffness: 0.88, respiration: 0, bladder: 0.15, venom: 0 },
    girth: [0.2, 0.36, 0.44, 0.47, 0.46, 0.4, 0.3, 0.17, 0.07, 0.05],
    depth: [0.55, 0.6, 0.62, 0.63, 0.63, 0.6, 0.56, 0.5, 0.42, 0.4],
    mouth: "teeth",
    head: { width: 0.45, depth: 0.55, snout: 0.6, gape: 0.45, teeth: 0.2, mouthAt: 0.45 },
    slots: [
      ["app", "caudal", { skeleton: 0.38, rays: 0.95, length: 0.55, spread: 0.95, taper: 0.05, girth: 0.3 }],
      ["app", "pectoral", { at: 0.27, length: 0.42, taper: 0.95, spread: 0.3, sweep: 0.75, rays: 0.8 }],
      ["app", "dorsal", { at: 0.42, length: 0.32, taper: 0.8, sweep: 0.75 }],
      ["app", "anal", { at: 0.62, length: 0.22, taper: 0.8, sweep: 0.7 }],
      ["app", "pelvic", { at: 0.36, length: 0.15, sweep: 0.75 }],
      ["eye", "lensEye", { at: 0.075, around: 0.36, size: 0.5, bulge: 0.35 }],
      ["detail", "spikes", { kind: 0.3, at: 0.72, around: 0, count: 0.5, span: 0.12, length: 0.1, size: 0.6, sweep: 0.9 }],
    ],
    paint: { baseHue: 0.56, baseSat: 0.6, baseLight: 0.38, coatHue: 0.6, coatSat: 0.55, coatLight: 0.22, coatPattern: 0.3, coatAmount: 0.45, coatScale: 0.45, coatWarp: 0.6, countershade: 1, bellyLight: 0.95, detailHue: 0.14, detailSat: 0.9, detailLight: 0.72, detailPattern: 0.6, detailScale: 0.8, detailAmount: 0.0, finTint: 0.6, scaleSize: 0.15, scaleRelief: 0.2, wetness: 0.6, sheen: 0.8 },
  },
  ray: {
    kind: "reference",
    label: "Ray",
    header: { size: 0.55, vertebrae: 0.55, length: 0.05, muscle: 0.5, stiffness: 0.35, respiration: 0, bladder: 0, venom: 0.4 },
    girth: [0.55, 0.85, 0.95, 0.9, 0.7, 0.35, 0.08, 0.05, 0.04, 0.03],
    depth: [0.12, 0.08, 0.07, 0.07, 0.09, 0.2, 0.45, 0.5, 0.5, 0.5],
    lift: 0.5,
    mouth: "jaw",
    head: { width: 0.75, depth: 0.15, snout: 0.25, gape: 0.4, mouthAt: 1, teeth: 0.1 },
    slots: [
      ["app", "pectoral", { at: 0.3, around: 0.5, sweep: 0.5, elevation: 0.5, length: 0.55, girth: 0.6, spread: 1, rays: 1, taper: 0.6, skeleton: 0.3 }],
      ["app", "pelvic", { at: 0.6, around: 0.55, sweep: 0.7, length: 0.2, spread: 0.6 }],
      ["eye", "lensEye", { at: 0.14, around: 0.12, size: 0.35, bulge: 0.6 }],
      ["detail", "spikes", { kind: 0.4, at: 0.8, around: 0, count: 0, span: 0.05, length: 0.25, size: 0.3, sweep: 0.95 }],
    ],
    paint: { baseHue: 0.07, baseSat: 0.55, baseLight: 0.55, coatHue: 0.03, coatSat: 0.6, coatLight: 0.3, coatPattern: 0.6, coatAmount: 0.7, coatScale: 0.55, countershade: 1, bellyLight: 0.95, detailPattern: 0.6, detailHue: 0.12, detailSat: 0.6, detailLight: 0.85, detailScale: 0.85, detailAmount: 0.5, scaleSize: 0, scaleRelief: 0, wetness: 0.5, sheen: 0.3 },
  },
  lobeFin: {
    kind: "reference",
    label: "Lobe-fin",
    header: { size: 0.6, vertebrae: 0.5, length: 0.45, muscle: 0.6, stiffness: 0.45, respiration: 0.5, bladder: 0.55, venom: 0 },
    girth: [0.25, 0.48, 0.52, 0.52, 0.5, 0.45, 0.38, 0.3, 0.22, 0.16],
    depth: [0.55, 0.62, 0.66, 0.66, 0.64, 0.62, 0.6, 0.62, 0.66, 0.7],
    mouth: "teeth",
    head: { width: 0.55, depth: 0.5, snout: 0.35, gape: 0.6, teeth: 0.55, mouthAt: 0.5, cheek: 0.5 },
    slots: [
      ["app", "lobeFin", { at: 0.27, around: 0.68 }],
      ["app", "lobeFin", { at: 0.55, around: 0.8, length: 0.38 }],
      ["app", "caudal", { skeleton: 0.42, joints: 0.2, rays: 0.7, length: 0.32, spread: 0.85, taper: 0.7, girth: 0.45 }],
      ["app", "dorsal", { at: 0.4, skeleton: 0.25, length: 0.22 }],
      ["app", "dorsal", { at: 0.66, skeleton: 0.45, joints: 0.2, length: 0.2, girth: 0.4 }],
      ["eye", "lensEye", { at: 0.07, around: 0.32, size: 0.45, bulge: 0.4 }],
    ],
    paint: { baseHue: 0.62, baseSat: 0.45, baseLight: 0.32, coatHue: 0.58, coatSat: 0.2, coatLight: 0.9, coatPattern: 0.6, coatAmount: 0.75, coatScale: 0.6, countershade: 0.5, bellyLight: 0.6, finTint: 0.3, scaleSize: 0.7, scaleRelief: 0.6, wetness: 0.5, plating: 0.15, sheen: 0.5 },
  },
  blank: {
    kind: "reference",
    label: "Blank spine",
    // Spore's starting trunk: a plump bean, round at both ends, with no tail; the end cones lengthen it, the vertebrae
    // bend it and the wheel fattens it where the pointer is.
    // No gills (respiration above the gill line) and no mouth: a truly blank body, as in Spore, until the player drops one.
    header: { size: 0.4, vertebrae: 0.5, length: 0.25, muscle: 0.5, stiffness: 0.5, respiration: 0.7, bladder: 0.3, venom: 0, tailLength: 0.2 },
    girth: [0.36, 0.5, 0.58, 0.63, 0.66, 0.68, 0.68, 0.65, 0.58, 0.46],
    head: { width: 0.25, depth: 0.3 },
    mouth: "sucker",
    mouthless: true,
    // Spore's bean: ten vertebrae, fattest in the middle and round at both ends.
    spine: { count: 10, spacing: 0.062, thickness: 0.15, widths: [0.74, 0.92, 1.03, 1.09, 1.12, 1.12, 1.09, 1.03, 0.92, 0.74] },
    slots: [],
    paint: { baseHue: 0.95, baseSat: 0.4, baseLight: 0.6, coatAmount: 0.1 },
  },

  // The reference hound: the first body built only from signed-off rigblocks (docs/design/rigblocks.md): mammal legs on
  // padded paws laid along their plans, the carnivore jaw, round eyes, on a procedural trunk with a deep chest, a waist,
  // haunches and a neck. No tail yet (no tail rigblock exists). The yardstick for the rig and the clips.
  hound: {
    kind: "rigblock",
    label: "Reference hound",
    header: { size: 0.5, vertebrae: 0.5, length: 0.45, muscle: 0.6, stiffness: 0.55, respiration: 1, bladder: 0, venom: 0, posture: 0.5, neck: 0.75 },
    girth: [0.42, 0.3, 0.44, 0.58, 0.6, 0.52, 0.46, 0.52, 0.46, 0.3],
    depth: [0.66, 0.6, 0.72, 0.8, 0.76, 0.62, 0.58, 0.62, 0.6, 0.6],
    lift: [0.62, 0.6, 0.55, 0.5, 0.5, 0.52, 0.53, 0.53, 0.52, 0.52],
    mouth: "teeth",
    head: { width: 0.95, depth: 0.9, snout: 0.7, gape: 0.55, teeth: 0.35, mouthAt: 0.5 },
    slots: [
      ["app", "leg", { at: 0.3, around: 0.66, sweep: 0.35, elevation: 0.3, bend: 0.55, length: 0.7, girth: 0, joints: 1, rays: 0.3, spread: 0.3, keratin: 0.35, pad: 0.8, fuse: 0 }],
      ["app", "leg", { at: 0.72, around: 0.66, sweep: 0.35, elevation: 0.3, bend: 0.55, length: 0.7, girth: 0.15, joints: 1, rays: 0.3, spread: 0.3, keratin: 0.35, pad: 0.8, fuse: 0 }],
      ["eye", "lensEye", { at: 0.06, around: 0.32, size: 0.55, bulge: 0.3 }],
    ],
    paint: { baseHue: 0.08, baseSat: 0.55, baseLight: 0.55, coatHue: 0.06, coatSat: 0.5, coatLight: 0.35, coatPattern: 0.6, coatAmount: 0.35, coatScale: 0.5, countershade: 0.8, bellyLight: 0.85, scaleSize: 0, scaleRelief: 0, wetness: 0.2, sheen: 0.2 },
    rigblocks: { leg: { limb: "quadLeg", end: "paw" }, mouth: "carnivore_jaw", eye: "round_eye" },
  },
  // The reference biped: the hound's yardstick for two legs. A level trunk balanced over one pair of long legs on talons
  // (a ground bird's plan), a neck forward and a tapering tail behind as its counterweight. Judged with the hound and the
  // hexapod when the gait changes, so every change is seen on one, two and three leg pairs.
  biped: {
    kind: "rigblock",
    label: "Reference biped",
    header: { size: 0.5, vertebrae: 0.55, length: 0.5, muscle: 0.6, stiffness: 0.5, respiration: 1, bladder: 0, venom: 0, posture: 0.5, neck: 0.5 },
    girth: [0.4, 0.28, 0.4, 0.56, 0.62, 0.62, 0.54, 0.4, 0.26, 0.14],
    depth: [0.7, 0.6, 0.7, 0.78, 0.8, 0.76, 0.66, 0.56, 0.5, 0.48],
    lift: [0.58, 0.56, 0.53, 0.51, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
    mouth: "teeth",
    head: { width: 0.85, depth: 0.8, snout: 0.6, gape: 0.55, teeth: 0.3, mouthAt: 0.5 },
    slots: [
      ["app", "leg", { at: 0.55, around: 0.7, sweep: 0.3, elevation: 0.4, bend: 0.6, length: 0.9, girth: 0.2, joints: 1, rays: 0.6, spread: 0.45, keratin: 0.7, pad: 0.2, fuse: 0 }],
      ["eye", "lensEye", { at: 0.06, around: 0.32, size: 0.55, bulge: 0.3 }],
    ],
    paint: { baseHue: 0.55, baseSat: 0.4, baseLight: 0.55, coatHue: 0.6, coatSat: 0.45, coatLight: 0.35, coatPattern: 0.3, coatAmount: 0.4, coatScale: 0.5, countershade: 0.8, bellyLight: 0.85, scaleSize: 0, scaleRelief: 0, wetness: 0.2, sheen: 0.2 },
    rigblocks: { leg: { limb: "quadLeg", end: "talon" }, mouth: "carnivore_jaw", eye: "round_eye" },
  },
  // The reference hexapod: three pairs of the hound's paw legs on a long, low trunk, for the wave of a many-legged walk.
  hexapod: {
    kind: "rigblock",
    label: "Reference hexapod",
    header: { size: 0.5, vertebrae: 0.6, length: 0.6, muscle: 0.6, stiffness: 0.55, respiration: 1, bladder: 0, venom: 0, posture: 0.5, neck: 0.65 },
    girth: [0.42, 0.3, 0.5, 0.58, 0.58, 0.56, 0.56, 0.54, 0.44, 0.26],
    depth: [0.66, 0.6, 0.7, 0.72, 0.7, 0.68, 0.66, 0.64, 0.6, 0.56],
    lift: [0.6, 0.57, 0.53, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
    mouth: "teeth",
    head: { width: 0.9, depth: 0.85, snout: 0.55, gape: 0.55, teeth: 0.3, mouthAt: 0.5 },
    slots: [
      ["app", "leg", { at: 0.26, around: 0.66, sweep: 0.35, elevation: 0.3, bend: 0.55, length: 0.6, girth: 0, joints: 1, rays: 0.3, spread: 0.3, keratin: 0.35, pad: 0.8, fuse: 0 }],
      ["app", "leg", { at: 0.5, around: 0.66, sweep: 0.35, elevation: 0.3, bend: 0.55, length: 0.6, girth: 0.05, joints: 1, rays: 0.3, spread: 0.3, keratin: 0.35, pad: 0.8, fuse: 0 }],
      ["app", "leg", { at: 0.74, around: 0.66, sweep: 0.35, elevation: 0.3, bend: 0.55, length: 0.6, girth: 0.1, joints: 1, rays: 0.3, spread: 0.3, keratin: 0.35, pad: 0.8, fuse: 0 }],
      ["eye", "lensEye", { at: 0.06, around: 0.32, size: 0.55, bulge: 0.3 }],
    ],
    paint: { baseHue: 0.3, baseSat: 0.45, baseLight: 0.5, coatHue: 0.25, coatSat: 0.5, coatLight: 0.32, coatPattern: 0.6, coatAmount: 0.4, coatScale: 0.5, countershade: 0.8, bellyLight: 0.85, scaleSize: 0, scaleRelief: 0, wetness: 0.2, sheen: 0.2 },
    rigblocks: { leg: { limb: "quadLeg", end: "paw" }, mouth: "carnivore_jaw", eye: "round_eye" },
  },

  // Invented showcase creatures: land.
  ape: {
    label: "Knuckle ape",
    kind: "land",
    // A gorilla's plan: the trunk leans forward (posture) on long arms that walk on their knuckles, the head is tilted back
    // level (neck), and short sturdy legs carry the hips. All four limbs reach the ground, so the rig walks it on four.
    header: { size: 0.56, vertebrae: 0.5, length: 0.3, muscle: 0.9, stiffness: 0.6, respiration: 0.9, bladder: 0, venom: 0, posture: 0.7, neck: 0.26 },
    // A gorilla's profile: the head set low in front of a raised, deep, broad shoulder hump (lift and depth together raise the
    // back and leave the chest), the back sloping down to a narrower waist and hips, and a rounded rump with no tail.
    girth: [0.4, 0.42, 0.62, 0.66, 0.56, 0.46, 0.42, 0.44, 0.4, 0.26],
    depth: [0.78, 0.7, 0.86, 0.9, 0.84, 0.72, 0.62, 0.58, 0.52, 0.42],
    lift: [0.44, 0.44, 0.53, 0.57, 0.55, 0.52, 0.5, 0.5, 0.5, 0.5],
    mouth: "jaw",
    head: { width: 0.85, depth: 0.8, snout: 0.35, gape: 0.5, teeth: 0.2, jawMuscle: 0.85, cheek: 0.45, crest: 0.45 },
    slots: [
      ["app", "plantLeg", { at: 0.76, around: 0.74, sweep: 0.9, elevation: 0.35, length: 0.55, girth: 0.9, taper: 0.3, joints: 0.5, bend: 0.5, spread: 0.85 }],
      ["app", "grasper", { at: 0.3, around: 0.7, sweep: 0.85, elevation: 0, length: 1, girth: 1, taper: 0.35, bend: 0.35 }],
      ["eye", "lensEye", { at: 0.05, around: 0.26, size: 0.4, bulge: 0.4 }],
    ],
    // The face is the player's choice of look, not a gene: an authored ape face (a broad flat nose, heavy lips, a brow ridge).
    look: { face: "ape" },
    // Plain dark fur-brown with a paler chest: no spots or scales.
    paint: { baseHue: 0.07, baseSat: 0.3, baseLight: 0.24, coatHue: 0.06, coatSat: 0.3, coatLight: 0.18, coatPattern: 0, coatAmount: 0, detailHue: 0.08, detailSat: 0.5, detailLight: 0.3, detailAmount: 0, countershade: 0.25, bellyLight: 0.35, scaleSize: 0, scaleRelief: 0, wetness: 0.05, sheen: 0.15 },
  },
  raptor: {
    label: "Clawed biped",
    kind: "land",
    header: { size: 0.56, vertebrae: 0.5, length: 0.3, muscle: 0.75, stiffness: 0.55, respiration: 0.9, bladder: 0, venom: 0, posture: 0.9, neck: 0.1 },
    // Head, a narrow neck, broad shoulders and chest, a waist, hips and a short tail.
    girth: [0.4, 0.46, 0.34, 0.74, 0.74, 0.56, 0.44, 0.66, 0.46, 0.18],
    depth: [0.8, 0.8, 0.7, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6],
    mouth: "jaw",
    head: { width: 0.95, depth: 0.85, snout: 0.45, gape: 0.6, teeth: 0.25, jawMuscle: 0.7, cheek: 0.6 },
    slots: [
      ["app", "clawedLeg", { at: 0.88, around: 0.72, sweep: 1, elevation: 0.5, length: 0.62, girth: 0.75, taper: 0.25 }],
      ["app", "grasper", { at: 0.27, around: 0.4, sweep: 0.85, elevation: 0.3, length: 0.85, girth: 0.9, taper: 0.3, bend: 0.55 }],
      ["eye", "lensEye", { at: 0.06, around: 0.2, size: 0.7, bulge: 0.55 }],
    ],
    paint: { baseHue: 0.07, baseSat: 0.5, baseLight: 0.38, coatHue: 0.05, coatSat: 0.45, coatLight: 0.26, coatPattern: 0.6, coatAmount: 0.12, countershade: 0.35, bellyLight: 0.55, scaleSize: 0, scaleRelief: 0, wetness: 0.2, sheen: 0.25 },
  },
  trundler: {
    label: "Trundler",
    kind: "land",
    header: { size: 0.5, vertebrae: 0.3, length: 0.08, muscle: 0.6, stiffness: 0.6, respiration: 0.95, bladder: 0, venom: 0 },
    girth: [0.5, 0.72, 0.84, 0.9, 0.88, 0.8, 0.62, 0.42, 0.26, 0.12],
    depth: 0.62,
    lift: [0.56, 0.55, 0.52, 0.5, 0.5, 0.5, 0.5, 0.5, 0.52, 0.55],
    mouth: "beak",
    head: { width: 0.75, depth: 0.7, snout: 0.25, crest: 0.55, cheek: 0.6 },
    slots: [
      ["app", "leg", { at: 0.3, around: 0.74, elevation: 0.05, sweep: 0.25, length: 0.32, girth: 0.85, joints: 0.7, bend: 0.62, rays: 0.5, spread: 0.6, pad: 0.95, keratin: 0.35 }],
      ["app", "leg", { at: 0.52, around: 0.76, elevation: 0.05, sweep: 0.3, length: 0.32, girth: 0.85, joints: 0.7, bend: 0.62, rays: 0.5, spread: 0.6, pad: 0.95, keratin: 0.35 }],
      ["app", "leg", { at: 0.72, around: 0.74, elevation: 0.05, sweep: 0.4, length: 0.3, girth: 0.8, joints: 0.7, bend: 0.62, rays: 0.5, spread: 0.6, pad: 0.95, keratin: 0.35 }],
      ["eye", "lensEye", { at: 0.07, around: 0.16, size: 0.95, bulge: 0.95 }],
      ["detail", "horn", { at: 0.02, around: 0, length: 0.35, size: 0.7, sweep: 0.15 }],
      ["detail", "plates", { at: 0.55, around: 0, span: 0.55, count: 0.5, size: 0.75, length: 0.5, sweep: 0.7 }],
    ],
    paint: { baseHue: 0.1, baseSat: 0.75, baseLight: 0.6, coatHue: 0.78, coatSat: 0.45, coatLight: 0.45, coatPattern: 0.6, coatAmount: 0.65, coatScale: 0.35, countershade: 0.7, bellyLight: 0.9, detailHue: 0.95, detailAmount: 0, scaleSize: 0, scaleRelief: 0, wetness: 0.35, plating: 0.05 },
  },
  strider: {
    label: "Stilt-strider",
    kind: "land",
    header: { size: 0.55, vertebrae: 0.55, length: 0.55, muscle: 0.55, stiffness: 0.5, respiration: 0.95, bladder: 0, venom: 0 },
    girth: [0.3, 0.42, 0.5, 0.56, 0.56, 0.5, 0.4, 0.3, 0.2, 0.12],
    depth: 0.6,
    lift: [0.78, 0.7, 0.6, 0.53, 0.5, 0.5, 0.52, 0.56, 0.62, 0.7],
    mouth: "teeth",
    head: { width: 0.5, depth: 0.5, snout: 0.6, gape: 0.7, teeth: 0.4 },
    slots: [
      ["app", "leg", { at: 0.36, around: 0.78, elevation: 0, sweep: 0.12, length: 0.95, girth: 0.45, joints: 1, bend: 0.7, rays: 0.25, spread: 0.7, pad: 0.6, keratin: 0.5 }],
      ["app", "leg", { at: 0.62, around: 0.78, elevation: 0, sweep: 0.18, length: 0.95, girth: 0.45, joints: 1, bend: 0.7, rays: 0.25, spread: 0.7, pad: 0.6, keratin: 0.5 }],
      ["eye", "lensEye", { at: 0.05, around: 0.1, size: 0.7, bulge: 0.85 }],
      ["eye", "cupEye", { at: 0.1, around: 0.3, size: 0.5, bulge: 0.6 }],
      ["feeler", "antenna", { at: 0.03, around: 0.06 + 0.02, length: 0.7 }],
      ["detail", "crest", { at: 0.82, around: 0, span: 0.25, size: 0.7, length: 0.6, count: 0.6, sweep: 0.5 }],
    ],
    paint: { baseHue: 0.5, baseSat: 0.55, baseLight: 0.5, coatHue: 0.13, coatSat: 0.7, coatLight: 0.85, coatPattern: 0.3, coatAmount: 0.7, coatScale: 0.55, countershade: 0.6, bellyLight: 0.85, finTint: 0.9, scaleSize: 0, scaleRelief: 0, wetness: 0.4 },
  },
  hopper: {
    label: "Hop-hand",
    kind: "land",
    header: { size: 0.45, vertebrae: 0.45, length: 0.32, muscle: 0.7, stiffness: 0.55, respiration: 0.95, bladder: 0, venom: 0 },
    girth: [0.42, 0.6, 0.66, 0.7, 0.75, 0.72, 0.5, 0.3, 0.16, 0.08],
    depth: 0.7,
    lift: [0.7, 0.66, 0.6, 0.55, 0.5, 0.48, 0.48, 0.5, 0.53, 0.56],
    mouth: "jaw",
    head: { width: 0.65, depth: 0.6, snout: 0.35, gape: 0.8, crest: 0.4 },
    slots: [
      ["app", "leg", { at: 0.6, around: 0.74, elevation: 0, sweep: 0.2, length: 0.7, girth: 0.95, joints: 0.75, bend: 0.75, rays: 0.5, spread: 0.6, pad: 0.9, keratin: 0.3 }],
      ["app", "grasper", { at: 0.26, around: 0.62, elevation: 0.25, sweep: 0.15, length: 0.42, girth: 0.5 }],
      ["eye", "lensEye", { at: 0.06, around: 0, size: 0.85, bulge: 0.9 }],
      ["eye", "lensEye", { at: 0.1, around: 0.24, size: 0.55, bulge: 0.8 }],
      ["detail", "spikes", { at: 0.58, around: 0, span: 0.3, count: 0.4, length: 0.35, size: 0.45, sweep: 0.6 }],
    ],
    paint: { baseHue: 0.93, baseSat: 0.55, baseLight: 0.62, coatHue: 0.6, coatSat: 0.55, coatLight: 0.42, coatPattern: 0.3, coatAmount: 0.6, coatScale: 0.6, coatWarp: 0.7, countershade: 0.8, bellyLight: 0.9, scaleSize: 0, scaleRelief: 0, wetness: 0.3 },
  },
  crawler: {
    label: "Bramble-crawler",
    kind: "land",
    header: { size: 0.42, vertebrae: 0.85, length: 0.6, muscle: 0.5, stiffness: 0.35, respiration: 0.9, bladder: 0, venom: 0.6 },
    girth: [0.35, 0.5, 0.55, 0.56, 0.56, 0.55, 0.52, 0.45, 0.32, 0.18],
    depth: 0.45,
    mouth: "teeth",
    head: { width: 0.62, depth: 0.45, snout: 0.3, gape: 0.5, teeth: 0.6 },
    slots: [
      ["app", "clawedLeg", { at: 0.22, around: 0.7, elevation: 0.08, sweep: 0.2, length: 0.28, girth: 0.6, joints: 0.4, rays: 0.4 }],
      ["app", "clawedLeg", { at: 0.42, around: 0.7, elevation: 0.08, sweep: 0.3, length: 0.28, girth: 0.6, joints: 0.4, rays: 0.4 }],
      ["app", "clawedLeg", { at: 0.6, around: 0.7, elevation: 0.08, sweep: 0.4, length: 0.28, girth: 0.6, joints: 0.4, rays: 0.4 }],
      ["app", "clawedLeg", { at: 0.78, around: 0.7, elevation: 0.08, sweep: 0.5, length: 0.26, girth: 0.55, joints: 0.4, rays: 0.4 }],
      ["eye", "pinholeEye", { at: 0.05, around: 0.2, size: 0.6, bulge: 0.8 }],
      ["eye", "cupEye", { at: 0.09, around: 0.3, size: 0.4, bulge: 0.7 }],
      ["feeler", "antenna", { at: 0.02, around: 0.25, length: 0.55, girth: 0.3 }],
      ["detail", "spikes", { at: 0.55, around: 0.12, span: 0.75, count: 0.9, length: 0.4, size: 0.4, sweep: 0.55 }],
    ],
    paint: { baseHue: 0.28, baseSat: 0.6, baseLight: 0.45, coatHue: 0.15, coatSat: 0.75, coatLight: 0.7, coatPattern: 0.85, coatAmount: 0.55, coatScale: 0.45, countershade: 0.8, bellyLight: 0.75, detailHue: 0.0, detailSat: 0.6, detailLight: 0.55, detailPattern: 0.6, detailScale: 0.9, detailAmount: 0.35, scaleSize: 0.35, scaleRelief: 0.4, wetness: 0.35 },
  },
  // Invented showcase creatures: water.
  bobblefin: {
    label: "Bobblefin",
    kind: "water",
    header: { size: 0.32, vertebrae: 0.3, length: 0.02, muscle: 0.4, stiffness: 0.5, respiration: 0.1, bladder: 0.8, venom: 0 },
    girth: [0.55, 0.85, 0.95, 0.95, 0.9, 0.78, 0.55, 0.32, 0.18, 0.12],
    depth: 0.75,
    mouth: "sucker",
    head: { width: 0.6, depth: 0.6, snout: 0.2, gape: 0.7, mouthAt: 0.4 },
    slots: [
      ["app", "caudal", { length: 0.5, spread: 0.95, taper: 0.7, rays: 0.5, girth: 0.5 }],
      ["app", "pectoral", { at: 0.32, around: 0.55, length: 0.32, spread: 0.9, taper: 0.7, sweep: 0.45, girth: 0.5 }],
      ["app", "dorsal", { at: 0.35, length: 0.3, spread: 0.9, taper: 0.7 }],
      ["eye", "lensEye", { at: 0.1, around: 0.14, size: 1, bulge: 1 }],
    ],
    paint: { baseHue: 0.92, baseSat: 0.45, baseLight: 0.72, coatHue: 0.55, coatSat: 0.5, coatLight: 0.55, coatPattern: 0.6, coatAmount: 0.7, coatScale: 0.25, countershade: 0.6, bellyLight: 0.95, finTint: 0.8, scaleSize: 0, scaleRelief: 0, wetness: 0.5 },
  },
  ribbonback: {
    label: "Ribbonback",
    kind: "water",
    header: { size: 0.5, vertebrae: 0.9, length: 0.7, muscle: 0.5, stiffness: 0.2, respiration: 0.1, bladder: 0.4, venom: 0 },
    girth: [0.3, 0.45, 0.5, 0.52, 0.5, 0.46, 0.4, 0.32, 0.22, 0.12],
    depth: 0.7,
    mouth: "filterMouth",
    head: { width: 0.55, depth: 0.55, snout: 0.25 },
    slots: [
      ["app", "pectoral", { at: 0.2, around: 0.6, length: 0.75, spread: 0.25, taper: 0.95, sweep: 0.85, girth: 0.35 }],
      ["app", "pectoral", { at: 0.45, around: 0.65, length: 0.6, spread: 0.25, taper: 0.95, sweep: 0.9, girth: 0.3 }],
      ["app", "caudal", { length: 0.35, spread: 0.6, taper: 0.9 }],
      ["eye", "lensEye", { at: 0.06, around: 0.3, size: 0.75, bulge: 0.8 }],
      ["feeler", "barbel", { at: 0.03, around: 0.85, length: 0.5 }],
      ["detail", "crest", { at: 0.5, around: 0, span: 0.85, size: 0.55, length: 0.5, count: 1, sweep: 0.4 }],
    ],
    paint: { baseHue: 0.47, baseSat: 0.6, baseLight: 0.5, coatHue: 0.12, coatSat: 0.8, coatLight: 0.7, coatPattern: 0.3, coatAmount: 0.6, coatScale: 0.7, coatWarp: 0.8, countershade: 0.7, bellyLight: 0.85, finTint: 0.7, scaleSize: 0, scaleRelief: 0, wetness: 0.6 },
  },
  tuskglider: {
    label: "Tusk-glider",
    kind: "water",
    header: { size: 0.55, vertebrae: 0.5, length: 0.1, muscle: 0.5, stiffness: 0.4, respiration: 0.1, bladder: 0.3, venom: 0 },
    girth: [0.6, 0.8, 0.85, 0.8, 0.65, 0.45, 0.25, 0.12, 0.08, 0.06],
    depth: [0.2, 0.18, 0.18, 0.2, 0.25, 0.35, 0.5, 0.55, 0.55, 0.55],
    mouth: "beak",
    head: { width: 0.7, depth: 0.3, snout: 0.3, mouthAt: 0.7 },
    slots: [
      ["app", "pectoral", { at: 0.32, around: 0.5, length: 0.6, spread: 1, rays: 0.9, taper: 0.3, sweep: 0.55, girth: 0.6 }],
      ["app", "caudal", { length: 0.3, spread: 0.85, taper: 0.2 }],
      ["eye", "lensEye", { at: 0.12, around: 0.08, size: 0.7, bulge: 0.9 }],
      ["eye", "cupEye", { at: 0.05, around: 0, size: 0.6, bulge: 0.8 }],
      ["detail", "horn", { at: 0.04, around: 0.35, length: 0.5, size: 0.5, sweep: 0.05, count: 0 }],
    ],
    paint: { baseHue: 0.72, baseSat: 0.45, baseLight: 0.45, coatHue: 0.85, coatSat: 0.5, coatLight: 0.65, coatPattern: 0.85, coatAmount: 0.6, coatScale: 0.4, countershade: 0.9, bellyLight: 0.95, finTint: 0.5, scaleSize: 0, scaleRelief: 0, wetness: 0.5 },
  },
  paddler: {
    label: "Puddle-paddler",
    kind: "water",
    header: { size: 0.48, vertebrae: 0.45, length: 0.25, muscle: 0.55, stiffness: 0.5, respiration: 0.55, bladder: 0.5, venom: 0 },
    girth: [0.42, 0.62, 0.72, 0.76, 0.74, 0.66, 0.5, 0.34, 0.22, 0.12],
    depth: 0.55,
    mouth: "filterMouth",
    head: { width: 0.7, depth: 0.55, snout: 0.15, gape: 0.95 },
    slots: [
      ["app", "paddle", { at: 0.3, around: 0.65, length: 0.5, elevation: 0.35, girth: 0.6, rays: 0.75 }],
      ["app", "paddle", { at: 0.66, around: 0.68, length: 0.45, elevation: 0.35, girth: 0.55, rays: 0.75 }],
      ["app", "caudal", { skeleton: 0.42, joints: 0.2, length: 0.3, spread: 0.7, taper: 0.6, girth: 0.6 }],
      ["eye", "lensEye", { at: 0.07, around: 0.2, size: 0.85, bulge: 0.9 }],
      ["detail", "plates", { at: 0.5, around: 0, span: 0.5, count: 0.45, size: 0.7, length: 0.45, sweep: 0.7 }],
    ],
    paint: { baseHue: 0.33, baseSat: 0.5, baseLight: 0.55, coatHue: 0.08, coatSat: 0.75, coatLight: 0.6, coatPattern: 0.6, coatAmount: 0.55, coatScale: 0.5, countershade: 0.7, bellyLight: 0.9, finTint: 0.6, scaleSize: 0.25, scaleRelief: 0.3, wetness: 0.55, plating: 0.08 },
  },
});

/**
 * @param {number[] | number | undefined} v
 * @param {number} i
 * @param {number} fallback
 */
const at = (v, i, fallback) => (v === undefined ? fallback : typeof v === "number" ? v : v[i]);

/**
 * Build an anatomy block from a spec.
 * @param {SculptSpec} spec
 * @returns {AnatomyGenes}
 */
export function buildSculpt(spec) {
  const a = createAnatomy();
  // A spec writes the body in the unit interval (the way the reference bodies were authored); `bodyFromGenes` turns it into
  // the body's shape in real values.
  for (const k of [...HEADER_GENES, ...TRUNK_GENES]) if (spec.header[k] !== undefined) a[A.legacyBody[k]] = /** @type {number} */ (spec.header[k]);
  for (let i = 0; i < STATIONS; i++) {
    a[A.legacySpine.girth(i)] = spec.girth[i];
    a[A.legacySpine.depth(i)] = at(spec.depth, i, 0.5);
  }
  bodyFromGenes(a);
  // The spec's `lift` is a height profile; the body holds the spine's direction (build.js), so a reference body keeps its shape.
  const heights = (/** @type {number} */ i) => 0.5 + (at(spec.lift, i, 0.5) - 0.5) * 0.3;
  const S = bodyLength(a[A.header.size]);
  const angles = spineAnglesFromHeights(heights, S, S * legacyTrunkLength(a));
  for (let i = 0; i < STATIONS; i++) a[A.body.angle(i)] = angles[i];
  // The head's own genes, and its one mouth on the face (mouth slot 0, unseated).
  const mouth = PRESET[spec.mouth];
  for (const [k, v] of Object.entries({ ...mouth.genes, ...spec.head })) a[k in A.head ? A.head[k] : A.mouth(0)[k]] = /** @type {number} */ (v);
  if (spec.mouthless) a[A.mouth(0).present] = 0;
  for (const [kind, key, over] of spec.slots ?? []) {
    const slot = freeSlot(a, kind);
    if (slot < 0) throw new Error(`no free ${kind} slot for ${key}`);
    setSlot(a, kind, slot, { ...PRESET[key].genes, ...over, present: 1 });
  }
  const paint = { ...DEFAULT_PAINT, ...spec.paint };
  for (const k of PAINT_GENES) a[A.paint[k]] = /** @type {number} */ (/** @type {any} */ (paint)[k]);
  for (const k of LOOK_GENES) if (k in paint) a[A.look[k]] = /** @type {number} */ (/** @type {any} */ (paint)[k]);
  // Its mouths take the shape their genes gave (a mouth's shape is its handles since layout 8).
  mouthsFromGenes(a);
  // The body, authored the old way (stations, posture, neck and tail lengths), becomes its chain of vertebrae; then the
  // spec may shape the chain itself.
  spineFromLegacy(a);
  if (spec.spine) {
    const c = readChain(a);
    const count = spec.spine.count ?? c.count;
    const widths = spec.spine.widths ?? c.widths;
    a.set(withChain(a, { ...c, count, spacing: spec.spine.spacing ?? c.spacing, thickness: spec.spine.thickness ?? c.thickness, dirs: Array.from({ length: count - 1 }, (_, i) => c.dirs[Math.min(i, c.dirs.length - 1)] ?? 0), widths: Array.from({ length: count }, (_, i) => widths[Math.min(i, widths.length - 1)]), depthExps: Array.from({ length: count }, (_, i) => (spec.spine?.depthExps ?? c.depthExps)[i] ?? 0) }));
  }
  return canonicalise(a);
}

/**
 * The spine's directions (radians, layout 7's `A.body.angle`) of a spine whose heights along the body are given: how the
 * reference bodies, authored as heights, are written before they become a chain (`spineFromLegacy`).
 * @param {(i: number) => number} height 0..1 height at station i (0.5 level)
 * @param {number} S the body's length scale
 * @param {number} L the trunk's length
 * @returns {number[]}
 */
function spineAnglesFromHeights(height, S, L) {
  return Array.from({ length: STATIONS }, (_, i) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(STATIONS - 1, i + 1);
    const dz = ((height(b) - height(a)) * S) / ((b - a) / (STATIONS - 1));
    return Math.max(-1.5, Math.min(1.5, Math.atan2(dz, L)));
  });
}

/**
 * A sculpt's chosen look (purely visual, kept beside its genes, not in them).
 * @param {string} key
 * @returns {{ face?: string }}
 */
export function lookOf(key) {
  return { ...(SCULPTS[key]?.look ?? {}) };
}

/**
 * The rigblocks a sculpt is built from (the reference bodies), or null: pass as `anatomyOf(genes, null, { rigblocks })`.
 * @param {string} key
 * @returns {import("./planned-limb.js").RigblockChoice | null}
 */
export function rigblocksOf(key) {
  return SCULPTS[key]?.rigblocks ?? null;
}

/**
 * A sculpt's anatomy block.
 * @param {string} key
 */
export function sculpt(key) {
  const spec = SCULPTS[key];
  if (!spec) throw new Error(`no sculpt ${key}`);
  return buildSculpt(spec);
}
