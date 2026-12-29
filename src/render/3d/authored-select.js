// @ts-check
// Which authored part (a glb in `archive/parts/`) stands for a part of an anatomy: a key derived from the part's genes,
// so a mutated leg picks its family as the genes cross a threshold (never scripted), and the pieces of the procedural
// body that the authored part replaces (its flesh primitives and rigid pieces, which the mesher and the rigid kits
// must then leave out). Pure, no three.js: the mesher's client calls it too. Render-side only: `src/core/` never
// sees the glbs, so the simulation stays deterministic.

import { eyeTakesRigblock, mouthCovered, mouthRigblock, rigblockCover } from "./rigblock-select.js";
import { socketPrims } from "./part-seats.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Part} Part */
/** @typedef {import("../../core/anatomy/build.js").Prim} Prim */
/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */

/**
 * The authored limb families. A family replaces a limb of exactly `segments` limb bones (and the two fan bones after them)
 * whose genes `match`; the first family that matches wins, so list the narrow ones first. A family marked `grasper` draws
 * limbs with the `grasper` tag (arms and hands), the others only limbs without it.
 * @type {Readonly<Record<string, { label: string, file: string, segments: number, grasper?: boolean, match: (g: Record<string, number>) => boolean }>>}
 */
export const LEG_FAMILIES = Object.freeze({
  // An ape's arm: a padded hand of many spread digits, little claw, that walks on its knuckles when it reaches the ground.
  knuckle: {
    label: "Knuckle-walking arm",
    file: "leg_knuckle.glb",
    segments: 3,
    grasper: true,
    match: (g) => (g.pad ?? 0) >= 0.4 && (g.keratin ?? 0) < 0.6 && (g.rays ?? 0) >= 0.75 && (g.webbing ?? 0) < 0.4 && (g.fuse ?? 0) < 0.4,
  },
  // An ape's leg: a padded foot whose toes splay wide (a grasping big toe), before the plain paw.
  apefoot: {
    label: "Grasping foot",
    file: "leg_apefoot.glb",
    segments: 3,
    match: (g) => (g.pad ?? 0) >= 0.5 && (g.keratin ?? 0) < 0.7 && (g.spread ?? 0) >= 0.75 && (g.rays ?? 0) >= 0.8 && (g.webbing ?? 0) < 0.4 && (g.fuse ?? 0) < 0.4,
  },
  clawed: {
    label: "Clawed leg",
    file: "leg_clawed.glb",
    segments: 3,
    match: (g) => (g.keratin ?? 0) >= 0.7 && (g.webbing ?? 0) < 0.4 && (g.fuse ?? 0) < 0.4,
  },
  plant: {
    label: "Plantigrade leg",
    file: "leg_plant.glb",
    segments: 3,
    match: (g) => (g.pad ?? 0) >= 0.5 && (g.keratin ?? 0) < 0.7 && (g.webbing ?? 0) < 0.4 && (g.fuse ?? 0) < 0.4,
  },
  digi: {
    label: "Digitigrade avian leg",
    file: "leg_digi.glb",
    segments: 4,
    match: (g) => (g.fuse ?? 0) < 0.4 && (g.spread ?? 0) >= 0.3,
  },
  hoof: {
    label: "Hoofed leg",
    file: "leg_hoof.glb",
    segments: 4,
    match: (g) => (g.fuse ?? 0) >= 0.7,
  },
});

/** Families whose glb has loaded: a part is only replaced once its glb can be drawn. @type {Set<string>} */
const ready = new Set();
/** @type {(() => void)[]} */
const listeners = [];
let enabled = true;

/** @param {string} key */
export function markAuthoredReady(key) {
  ready.add(key);
  for (const f of listeners) f();
}

/** Be told when another glb becomes ready, so the skin can be remeshed without the replaced flesh. @param {() => void} f */
export function onAuthoredReady(f) {
  listeners.push(f);
}

/** Authored parts on or off (the editor's comparison toggle). @param {boolean} on */
export function setAuthoredEnabled(on) {
  if (enabled === on) return;
  enabled = on;
  for (const f of listeners) f();
}

export const authoredEnabled = () => enabled;

/**
 * The family that draws a part, or null (it stays procedural).
 * @param {Part} part
 * @returns {string | null}
 */
export function legFamily(part) {
  // A leg laid along limb plans is drawn by its rigblocks (rigblock-select.js), never by the older leg families.
  if (!enabled || part.planned || part.kind !== "app" || !part.tags.includes("foot") || (part.genes.skeleton ?? 0) < 0.55) return null;
  const segments = part.bones.length - 2;
  const grasper = part.tags.includes("grasper");
  for (const [key, fam] of Object.entries(LEG_FAMILIES)) {
    if (!!fam.grasper === grasper && fam.segments === segments && ready.has(key) && fam.match(part.genes)) return key;
  }
  return null;
}

/**
 * The parts of an anatomy that authored parts draw.
 * @param {Anatomy} anatomy
 * @returns {{ part: number, key: string }[]}
 */
export function authoredLegs(anatomy) {
  /** @type {{ part: number, key: string }[]} */
  const out = [];
  anatomy.parts.forEach((p, i) => {
    const key = legFamily(p);
    if (key) out.push({ part: i, key });
  });
  return out;
}

/** @type {WeakMap<Anatomy, { generation: string, shown: Anatomy }>} */
const cache = new WeakMap();

/**
 * The anatomy as the skin and the rigid kits draw it: without the flesh and the digits of the parts authored parts replace
 * (the older authored legs, and the rigblocks a reference body is built from: its planned legs and its eyes), and with a
 * socket of skin under each authored part seated on the body (`socketPrims`), so the skin rises to meet the part's back.
 * The bones stay whole, so the rig and the pose arrays are unchanged.
 * @param {Anatomy} anatomy
 * @returns {Anatomy}
 */
export function skinAnatomy(anatomy) {
  const plan = authoredLegs(anatomy);
  const cover = rigblockCover(anatomy);
  const mouths = (anatomy.mouths ?? [anatomy.mouth]).filter((m) => mouthCovered(anatomy, m));
  if (!plan.length && !cover.legs.size && !cover.ends.size && !cover.chains.size && !cover.eyes && !mouths.length) return anatomy;
  const generation = [...plan.map((p) => `${p.part}:${p.key}`), ...[...cover.legs].map((i) => `rb${i}`), ...[...cover.ends].map((i) => `re${i}`), ...[...cover.chains].map((i) => `rc${i}`), cover.eyes ? "eyes" : "", ...mouths.map((m) => `m${m.slot}:${mouthRigblock(m, anatomy.rigblocks)}`)].join(",");
  const hit = cache.get(anatomy);
  if (hit && hit.generation === generation) return hit.shown;
  const parts = new Set([...plan.map((p) => p.part), ...cover.legs, ...cover.ends, ...cover.chains]);
  // A whole authored leg takes all its flesh; a skinned leg keeps its limb's and gives up only its end's (its two fan bones).
  const bones = new Set([...plan.map((p) => p.part), ...cover.legs, ...cover.chains].flatMap((i) => anatomy.parts[i].bones));
  for (const i of cover.ends) for (const b of anatomy.parts[i].bones.slice(-2)) bones.add(b);
  const sockets = socketPrims(anatomy);
  // Rigblock eyes replace the procedural eyeballs.
  const shown = { ...anatomy, prims: [...anatomy.prims.filter((p) => !bones.has(p.bone)), ...sockets], bounds: boundsWith(anatomy.bounds, sockets), rigid: anatomy.rigid.filter((r) => !parts.has(r.part) && !(cover.eyes && eyeTakesRigblock(anatomy, r))) };
  cache.set(anatomy, { generation, shown });
  return shown;
}

/**
 * Bounds grown to hold some flat tubes (the sockets), which the mesher's bricks must cover.
 * @param {Anatomy["bounds"]} bounds
 * @param {Prim[]} tubes
 * @returns {Anatomy["bounds"]}
 */
function boundsWith(bounds, tubes) {
  if (!tubes.length) return bounds;
  const min = /** @type {Vec3} */ ([...bounds.min]);
  const max = /** @type {Vec3} */ ([...bounds.max]);
  for (const t of tubes) {
    const r = Math.max(t.ea[0], t.ea[1], t.eb[0], t.eb[1]) + t.blend * 0.25;
    for (const p of [t.a, t.b]) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k] - r);
        max[k] = Math.max(max[k], p[k] + r);
      }
    }
  }
  return { min, max };
}

/**
 * The anatomy the body rig walks. The rig stands each foot on its toe pads (or hooves) and finds them from the anatomy's own
 * digits (`drop`: how far they reach below the ankle); an authored foot has its own lowest point, so for each authored leg
 * the digits, claws and hooves give way to a single ray straight down by the authored foot's drop.
 * @param {Anatomy} anatomy
 * @param {ReadonlyMap<number, number>} drops authored part index -> how far its lowest point is below its ankle at rest
 * @returns {Anatomy}
 */
export function rigAnatomy(anatomy, drops) {
  if (!drops.size) return anatomy;
  const parts = anatomy.parts.map((p, i) => (drops.has(i) ? { ...p, rays: [{ dir: /** @type {any} */ ([0, 0, -1]), length: /** @type {number} */ (drops.get(i)), web: 0 }] } : p));
  // The authored foot replaces the procedural digits, claws and hooves: the rig stands it on its drop alone.
  const rigid = anatomy.rigid.filter((r) => !(drops.has(r.part) && (r.kind === "claw" || r.kind === "hoof" || r.kind === "digit")));
  return { ...anatomy, parts, rigid };
}
