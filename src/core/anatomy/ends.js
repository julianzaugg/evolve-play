// @ts-check
// Feet and hands: the ends of limbs as parts of their own, as Spore's Feet and Hands tabs were (docs/design/
// creature-editor.md, "Toward Spore's handling"). An end is not a slot: it is the end genes of the limb it is dropped
// on (its digits, their spread, claws, pads, a hoof, a curl, studs, a web). Each end preset takes those genes from the
// limb preset it comes from, so dropping one on any limb gives it the foot or hand that limb preset has, and nothing
// else about the limb changes. A limb placed bare keeps the end its own genes pick, as before. Pure: no DOM.

import { PRESET } from "./presets.js";

/** @typedef {import("./presets.js").Preset} Preset */

/** The genes of a limb that make its end. */
export const END_GENES = Object.freeze(["rays", "spread", "keratin", "pad", "curl", "studs", "fuse", "webbing"]);

/**
 * A foot or a hand on the palette.
 * @typedef {object} EndPreset
 * @property {string} key
 * @property {string} label
 * @property {"foot" | "hand"} kind
 * @property {string} from the limb preset whose end it is (its tile and whether it is open come from that preset)
 * @property {Readonly<Record<string, number>>} genes the end genes, from that preset (a gene it leaves out is 0)
 * @property {string} note what it does and what it costs
 */

/** @type {readonly EndPreset[]} */
export const END_PRESETS = Object.freeze(
  /** @type {Omit<EndPreset, "genes">[]} */ ([
    { key: "pawFoot", label: "Padded paw", kind: "foot", from: "leg", note: "a padded foot with short claws: quiet and sure on land; no grip, no weapon" },
    { key: "broadPaw", label: "Broad paw", kind: "foot", from: "plantLeg", note: "a broad five-toed paw: steady and strong, and heavy" },
    { key: "clawFoot", label: "Clawed foot", kind: "foot", from: "clawedLeg", note: "claws that grip, dig and wound; keratin to grow and carry" },
    { key: "birdFoot", label: "Bird foot", kind: "foot", from: "digiLeg", note: "three splayed toes: light and quick, a narrow footprint" },
    { key: "hoof", label: "Hoof", kind: "foot", from: "hoofLeg", note: "one hoof that carries weight and runs well on firm ground; no grip" },
    { key: "clovenHoof", label: "Cloven hoof", kind: "foot", from: "clovenLeg", note: "a split hoof, steady on rough ground; no grip" },
    { key: "hookFoot", label: "Hooked claw", kind: "foot", from: "insectLeg", note: "a single hooked claw: light, but weak" },
    { key: "webbedFoot", label: "Webbed foot", kind: "foot", from: "webFoot", note: "a broad webbed foot that paddles; a drag in water when held out" },
    { key: "graspHand", label: "Grasping hand", kind: "hand", from: "grasper", note: "spread, many-jointed fingers that hold food; costs neural upkeep" },
    { key: "grabHand", label: "Simple grabber", kind: "hand", from: "grabber", note: "two fingers that hold food; weak, but cheap to keep" },
    { key: "clawHand", label: "Claw hand", kind: "hand", from: "raptorArm", note: "three big hooked claws that grip and wound" },
    { key: "pincer", label: "Pincer", kind: "hand", from: "pincerArm", note: "a crushing two-fingered pincer: grip and armour, heavy" },
    { key: "scythe", label: "Scythe", kind: "hand", from: "scytheArm", note: "one curved blade that cuts and hooks; poor at holding" },
  ]).map((e) => {
    const src = PRESET[e.from];
    if (!src) throw new Error(`end ${e.key}: no preset ${e.from}`);
    return Object.freeze({ ...e, genes: Object.freeze(Object.fromEntries(END_GENES.map((k) => [k, src.genes[k] ?? 0]))) });
  }),
);

/** End presets by key. */
export const END_PRESET = /** @type {Readonly<Record<string, EndPreset>>} */ (Object.freeze(Object.fromEntries(END_PRESETS.map((e) => [e.key, e]))));

/** The palette tab that holds them. */
export const END_TAB = Object.freeze({ key: "ends", label: "Feet and hands", hint: "drop one on the end of a leg or arm" });
