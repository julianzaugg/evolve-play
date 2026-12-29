// @ts-check
// Which rigblocks (docs/design/rigblocks.md) a body draws, and what of the procedural body they cover once loaded: pure, no
// three.js, so the mesher's client can leave the covered flesh out too (authored-select.js). The glbs are loaded and fitted
// in rigblocks.js. Render-side only.

import { PLANS } from "../../core/anatomy/limb-plans.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/**
 * Whether a limb with a skinned style is drawn as its old authored glb instead (only to compare the two while the user
 * judges the skinned style; `spikes/anim-lab.html?limb=glb`). Off: the skin draws the limb and only its end is a rigblock.
 */
let limbGlbs = false;

/** Draw styled limbs as their old glbs (true) or as skin (false, the default). @param {boolean} on */
export function setLimbGlbs(on) {
  limbGlbs = on;
}

/**
 * Whether a planned leg's limb is drawn by the skin (its plan has a style, and the glbs are not asked for).
 * @param {string} limb a limb plan's key
 */
export const limbSkinned = (limb) => !limbGlbs && !!(/** @type {{ style?: unknown }} */ (PLANS[limb])?.style);

/** Each rigblock's glb under `archive/parts/`, by plan or part id. */
export const RIGBLOCK_FILES = Object.freeze({
  quadLeg: "leg/quad_leg.glb",
  paw: "foot/paw.glb",
  talon: "foot/talon.glb",
  hoof: "foot/hoof.glb",
  hand: "hand/hand.glb",
  pincer: "hand/pincer.glb",
  carnivore_jaw: "mouth/carnivore_jaw.glb",
  round_eye: "eye/round_eye.glb",
  suckerTentacle: "tentacle/sucker_tentacle.glb",
  grinding_mouth: "mouth/grinding_mouth.glb",
  beak: "beak/beak.glb",
  hook_beak: "beak/hook_beak.glb",
});

/** @type {Set<string>} */
const ready = new Set();

/** Note a rigblock's glb as loaded (rigblocks.js). @param {string} id */
export function markRigblockReady(id) {
  ready.add(id);
}

/** Whether a rigblock's glb has loaded. @param {string} id */
export const rigblockReady = (id) => ready.has(id);

/**
 * Whether an eye (one of `anatomy.rigid`) is drawn by the eye rigblock: a sculpt's eye choice takes every eye; picked by
 * genes, only eyes with a ball (`eyeGrade` up).
 * @param {Anatomy} anatomy
 * @param {Anatomy["rigid"][number]} r
 */
export function eyeTakesRigblock(anatomy, r) {
  const rb = anatomy.rigblocks;
  return !!rb?.eye && r.kind === "eye" && (!rb.genes || r.grade >= (rb.eyeGrade ?? 0));
}

/** The rigblock ids an anatomy draws. @param {Anatomy} anatomy @returns {string[]} */
export function rigblockIds(anatomy) {
  const rb = anatomy.rigblocks;
  if (!rb) return [];
  /** @type {Set<string>} */
  const ids = new Set();
  for (const p of anatomy.parts) {
    if (p.chain) ids.add(p.chain.plan);
    if (!p.planned) continue;
    if (!limbSkinned(p.planned.limb)) ids.add(p.planned.limb);
    ids.add(p.planned.end);
  }
  for (const m of anatomy.mouths ?? [anatomy.mouth]) {
    const id = mouthRigblock(m, rb);
    if (id) ids.add(id);
  }
  if (rb.eye && anatomy.rigid.some((r) => eyeTakesRigblock(anatomy, r))) ids.add(rb.eye);
  return [...ids];
}

/**
 * What the rigblocks draw in place of the procedural pieces, once loaded: the planned legs drawn whole by glbs (part
 * indices), the planned legs whose limb is skin and whose end alone is a rigblock (part indices), the mouth, and whether
 * the eye rigblock is in (`eyeTakesRigblock` says which eyes it draws).
 * @param {Anatomy} anatomy
 * @returns {{ legs: Set<number>, ends: Set<number>, chains: Set<number>, mouth: boolean, eyes: boolean }}
 */
export function rigblockCover(anatomy) {
  const rb = anatomy.rigblocks;
  /** @type {Set<number>} */
  const legs = new Set();
  /** @type {Set<number>} */
  const ends = new Set();
  /** @type {Set<number>} */
  const chains = new Set();
  anatomy.parts.forEach((p, i) => {
    if (p.chain && ready.has(p.chain.plan)) chains.add(i);
    const pl = p.planned;
    if (!pl || !ready.has(pl.end)) return;
    if (limbSkinned(pl.limb)) ends.add(i);
    else if (ready.has(pl.limb)) legs.add(i);
  });
  return { legs, ends, chains, mouth: (anatomy.mouths ?? [anatomy.mouth]).some((m) => mouthCovered(anatomy, m)), eyes: !!rb?.eye && ready.has(rb.eye) };
}

/**
 * The rigblock that draws a mouth, or null (the mouth kit draws it): a toothed mouth with a muzzle is the body's jaw
 * rigblock (the carnivore jaw), and, when the body's rigblocks are picked by genes, a hinged jaw (blunt teeth, no fangs)
 * is the grinding mouth (2026-11-24) and a beak is a beak rigblock (`beakRigblock`, 2026-12-14).
 * @param {import("../../core/anatomy/build.js").Mouth} m
 * @param {Anatomy["rigblocks"]} rb
 * @returns {string | null}
 */
export function mouthRigblock(m, rb) {
  if (!rb || !m.muzzle) return null;
  if (m.kind === "teeth") return rb.mouth ?? null;
  if (m.kind === "jaw" && rb.genes) return "grinding_mouth";
  if (m.kind === "beak" && rb.genes) return beakRigblock(m);
  return null;
}

/**
 * Which beak draws a beak mouth: a strongly hooked one is the hook beak, any other the general beak. A beak whose glb is
 * not built yet is drawn by the general beak (the probe bill, spoon bill and crusher are still to be sculpted:
 * docs/log/2026-12-14-general-beak.md).
 * @param {import("../../core/anatomy/build.js").Mouth} m
 * @returns {string}
 */
export function beakRigblock(m) {
  const id = m.hook >= 0.5 ? "hook_beak" : "beak";
  return id in RIGBLOCK_FILES ? id : "beak";
}

/**
 * Whether a mouth is drawn by a rigblock now (its glb has loaded).
 * @param {Anatomy} anatomy
 * @param {import("../../core/anatomy/build.js").Mouth} m
 */
export function mouthCovered(anatomy, m) {
  const id = mouthRigblock(m, anatomy.rigblocks);
  return !!id && ready.has(id);
}

/**
 * The keratin zones (`keratin`, `keratinDark` and `horn` in archive/blender-parts/parts/partlib.py): claws, nails, a
 * talon's or a hoof's horn.
 */
const KERATIN_ZONES = [
  [0.86, 0.8, 0.66],
  [0.3, 0.25, 0.21],
  [0.07, 0.062, 0.058],
];

/**
 * A rigblock manifest's contact names, whichever form it lists them in (an object keyed by name, or a list of named
 * contacts).
 * @param {any} manifest
 * @returns {string[]}
 */
export function contactNames(manifest) {
  const c = manifest?.contacts;
  if (Array.isArray(c)) return c.map((x) => (typeof x === "string" ? x : String(x?.name ?? "")));
  return c && typeof c === "object" ? Object.keys(c) : [];
}

/**
 * Which of a rigblock's vertices may never bear weight, by their zone colours: its keratin, unless its contacts are its
 * keratin. A foot never stands on its claws (they point ahead along the toes and at most graze the ground); a hoof's rim
 * and the cloven hoof's two digits (contacts named `hoof` or `claw`) walk on theirs.
 * @param {ArrayLike<number>} colours vertex colours, `size` components each
 * @param {number} size
 * @param {string[]} contacts the part's contact names
 * @returns {Uint8Array} 1 for a vertex that is never planted
 */
export function unplantedMask(colours, size, contacts) {
  const n = Math.floor(colours.length / size);
  const out = new Uint8Array(n);
  if (contacts.some((name) => /^(claw|hoof)/.test(name))) return out;
  for (let i = 0; i < n; i++) {
    const r = colours[i * size];
    const g = colours[i * size + 1];
    const b = colours[i * size + 2];
    out[i] = KERATIN_ZONES.some((z) => Math.abs(r - z[0]) < 0.02 && Math.abs(g - z[1]) < 0.02 && Math.abs(b - z[2]) < 0.02) ? 1 : 0;
  }
  return out;
}
