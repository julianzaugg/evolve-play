// @ts-check
// The creature parts drawn by code (list.js names them): each part's mesh, for its two dials and how finely it is wanted. Beside the parts made in Blender (docs/log/2026-12-23-clay-parts.md); the Creature stage's creatures wear these (clay-dress.js).

import { Clay } from "./clay.js";
import { BILLS } from "./bills.js";
import { CARNIVORES } from "./carnivores.js";
import { DISPLAY } from "./display.js";
import { EARS } from "./ears.js";
import { EYES } from "./eyes.js";
import { FEELERS } from "./feelers.js";
import { FEET } from "./feet.js";
import { FINS } from "./fins.js";
import { GRAZERS } from "./grazers.js";
import { HANDS } from "./hands.js";
import { HORNS } from "./horns.js";
import { CLAY_PARTS } from "./list.js";
import { LEGS, drawnLeg } from "./leg-shapes.js";
import { ENDS } from "./limbs.js";
import { MANDIBLES } from "./mandibles.js";
import { CLAWS, MOUTHS } from "./mouths.js";
import { NOSES } from "./noses.js";
import { ODD_EYES } from "./odd-eyes.js";
import { PLATES } from "./plates.js";
import { SOFT_PARTS } from "./soft-parts.js";
import { SUCKERS } from "./suckers.js";
import { TAILS } from "./tails.js";
import { TENTACLES } from "./tentacles.js";
import { WINGS } from "./wings.js";

/** @typedef {import("./clay.js").ClayMesh} ClayMesh */

/** @typedef {import("./list.js").ClayPart} ClayPart */

export { CLAY_PARTS };

/** @param {string} id @returns {ClayPart} */
export function clayPart(id) {
  const p = CLAY_PARTS.find((q) => q.id === id);
  if (!p) throw new Error(`no clay part ${id}`);
  return p;
}

/** What a part is on: a slot's mouth or eye, a limb's end or its flesh, the skin, or the end of the tail. @typedef {"mouth" | "eye" | "end" | "shape" | "skin" | "tail"} Group */
/** @param {string} id @returns {Group} */
export function groupOf(id) {
  const { seat } = clayPart(id);
  return seat === "hand" || seat === "foot" ? "end" : seat === "leg" ? "shape" : seat;
}

const DRAW = { ...HORNS, ...PLATES, ...EYES, ...ODD_EYES, ...EARS, ...NOSES, ...FEELERS, ...TAILS, ...FINS, ...WINGS, ...TENTACLES, ...DISPLAY, ...MOUTHS, ...CARNIVORES, ...GRAZERS, ...BILLS, ...MANDIBLES, ...SUCKERS, ...CLAWS, ...ENDS, ...FEET, ...HANDS, ...SOFT_PARTS, ...Object.fromEntries(Object.keys(LEGS).map((id) => [id, drawnLeg(id)])) };

/** How finely each form is drawn: close up, across a room, across a field. */
export const FINENESS = Object.freeze([1, 0.52, 0.26]);

/** The parts that can be a limb: drawn straight, to be laid along its bones (clay-limb.js). @param {string} id */
export const canBeLimb = (id) => id in TENTACLES;

/** Draw a part afresh. @param {string} id @param {number} a @param {number} b @param {number} form @param {boolean} [straight] `canBeLimb` @returns {ClayMesh} */
export function drawClay(id, a, b, form, straight = false) {
  const clay = new Clay(FINENESS[form]);
  if (straight) TENTACLES[id](clay, a, b, true);
  else DRAW[clayPart(id).id](clay, a, b);
  return clay.done();
}

/** @type {Map<string, ClayMesh>} */
const kept = new Map();

/**
 * A part's mesh at unit size, shaped by its dials. Kept: do not change what is given.
 * @param {string} id @param {number} [a] 0..1 @param {number} [b] @param {number} [form] 0 close up, then lighter (`FINENESS`) @param {boolean} [straight] `canBeLimb`
 * @returns {ClayMesh}
 */
export function clayMesh(id, a = 0.5, b = 0.5, form = 0, straight = false) {
  const key = `${id}:${a.toFixed(3)}:${b.toFixed(3)}:${form}${straight ? ":straight" : ""}`;
  let mesh = kept.get(key);
  if (!mesh) {
    mesh = drawClay(id, a, b, form, straight);
    // A dragged dial makes many: the oldest go first.
    if (kept.size > 240) for (const k of [...kept.keys()].slice(0, 80)) kept.delete(k);
    kept.set(key, mesh);
  }
  return mesh;
}
