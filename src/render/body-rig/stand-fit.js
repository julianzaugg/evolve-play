// @ts-check
// Fitting a body's legs so that they can stand together (docs/log/2026-11-29-rig-and-skin-audit.md): the editor's limit on
// builds (`standRoom`, legs.js) refuses an edit that leaves legs unable to stand at one body height, but a body that arrives
// already that way (an older link, a mutant) needs mending, not refusing. The legs are lengthened, the binding group's first
// (a group whose legs reach no higher than the rest need, or a leg that hangs for being too short), then the other group
// shortened if that is not enough, in small steps of the length gene until there is room. A shaped limb scales with the gene
// (`setSlot` rescales its joints). Render-side, pure, deterministic.

import { anatomyOf } from "../../core/anatomy/build.js";
import { applyEdit } from "../../core/anatomy/edit.js";
import { A } from "../../core/anatomy/genes.js";
import { couldBeEither } from "../../core/anatomy/limb-roles.js";
import { findLegs, liftRange, standRoom } from "./legs.js";
import { restQuat } from "./math.js";

/** @typedef {import("../../core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../../core/anatomy/edit.js").EditSession} EditSession */

/** The step of the length gene a leg is lengthened or shortened by, and the most steps tried. */
const STEP = 0.04;
const STEPS = 20;

/** @param {AnatomyGenes} anat */
const build = (anat) => anatomyOf(anat, null, { rigblocks: "genes" });

/**
 * The leg slots to change to bring a body's legs into stance: those of a leg that hangs, else the leg whose reach bounds
 * the room from above (lengthen) and the one whose fold bounds it from below (shorten), foot by foot as `standRoom`
 * measures it (the binding legs may share a group: the four legs of a steep body can stand as one group and still have
 * no height that serves them all).
 * @param {import("../../core/anatomy/build.js").Anatomy} anatomy
 * @returns {{ lengthen: number[], shorten: number[] }}
 */
function binding(anatomy) {
  const found = findLegs(anatomy, anatomy.bones.map(restQuat), anatomy.bones.map((b) => /** @type {[number, number, number]} */ (b.head)));
  const slotsOf = (/** @type {import("./legs.js").Foot[]} */ feet) => [...new Set(feet.map((f) => anatomy.parts[f.part].slot))];
  const hanging = found.hanging.filter((f) => !couldBeEither(anatomy.parts[f.part]));
  if (hanging.length) return { lengthen: slotsOf(hanging), shorten: slotsOf(found.feet) };
  if (found.feet.length < 2) return { lengthen: [], shorten: [] };
  const ranges = found.feet.map((f) => ({ f, ...liftRange([f], true) }));
  const low = ranges.reduce((a, b) => (b.ceil < a.ceil ? b : a));
  const high = ranges.reduce((a, b) => (b.floor > a.floor ? b : a));
  const lengthen = slotsOf([low.f]);
  return { lengthen, shorten: slotsOf([high.f]).filter((s) => !lengthen.includes(s)) };
}

/**
 * Mend a body whose legs cannot stand together: its block with the legs' lengths adjusted until `standRoom` reaches
 * `target`, or the block unchanged if it already has it or no change reaches it.
 * @param {AnatomyGenes} anat
 * @param {EditSession} session
 * @param {number} target a share of the body's length (see `standRoom`)
 * @returns {{ anat: AnatomyGenes, fitted: boolean }}
 */
export function fitStance(anat, session, target) {
  if (standRoom(build(anat)) >= target) return { anat, fitted: false };
  // Both at once: the groups' legs move towards each other's need, the one that reaches too little longer and the one that
  // crouches too little shorter (a hanging leg only lengthens), until the room is there.
  let out = anat;
  for (let k = 0; k < STEPS; k++) {
    const { lengthen, shorten } = binding(build(out));
    if (!lengthen.length && !shorten.length) break;
    const hanging = standRoom(build(out)) === -1;
    for (const [slots, sign] of /** @type {[number[], number][]} */ ([[lengthen, 1], ...(hanging ? [] : [[shorten, -1]])])) {
      for (const slot of slots) {
        const now = out[A.app(slot).length];
        out = applyEdit(out, { op: "setSlot", kind: "app", slot, values: { length: Math.min(1, Math.max(0.03, now + sign * STEP)) } }, session).anat;
      }
    }
    if (standRoom(build(out)) >= target) return { anat: out, fitted: true };
  }
  return { anat, fitted: false };
}
