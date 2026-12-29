// @ts-check
// The Creature stage's own designs (src/core/stages/creature-designs.js), dressed as the stage draws them, in the form the
// page of moving bodies takes: one founder of each, by a seed.

import { Rng } from "../../src/core/rng.js";
import { develop } from "../../src/core/stages/creature-agents.js";
import { DESIGNS, founderOf } from "../../src/core/stages/creature-designs.js";
import { dressOf, undrawn } from "../../src/render/3d/clay-parts/clay-dress.js";

export const DESIGN_KEYS = Object.freeze(DESIGNS.map((d) => d.key));

/** @param {string} seed @param {string} key @returns {import("./random-bodies.js").RandomBody} */
export function stageBody(seed, key) {
  const k = DESIGN_KEYS.indexOf(key);
  const f = founderOf(k, new Rng(`${seed}/${key}`));
  const { anatomy, developed } = develop(f.anatomy);
  const { worn, drawn } = dressOf(anatomy, f.style ?? 0);
  return { key: `${seed}/${key}`, label: DESIGNS[k].label, plan: key, anat: developed, rigblocks: /** @type {any} */ (anatomy.rigblocks), worn, anatomy: undrawn(anatomy, drawn) };
}
