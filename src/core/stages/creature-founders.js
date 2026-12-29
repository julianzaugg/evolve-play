// @ts-check
// Land bodies composed at random from the parts made in Blender (the user, 2026-12-22): the animals of the Space stage's other
// worlds, and bodies for tests. The Creature stage's own lines are designed (creature-designs.js, 2026-12-23). Nothing gives a lineage a role: what it
// is good at follows from the body it happened to get, and its tastes start near what its mouth is good for, since the two
// evolved together. A body that could not live is drawn again.

import { G, createGenome } from "../genome.js";
import { cloneAnatomy, readSlot, setSlot } from "../anatomy/genes.js";
import { mutateBody } from "../anatomy/mutate-body.js";
import { LIMB_POSE_RANGE } from "../anatomy/planned-limb.js";
import { buildSculpt } from "../anatomy/sculpts.js";
import { develop, eatingPace } from "./creature-agents.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("../genome.js").Genome} Genome */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */

/** `style`: which looks it has (creature-designs.js). @typedef {{ genome: Genome, anatomy: AnatomyGenes, style?: number }} Founder */

const LEGS = Object.freeze(["leg", "clawedLeg", "digiLeg", "plantLeg", "clovenLeg"]);
const EYES = Object.freeze(["pinholeEye", "lensEye", "bugEye"]);
const MOUTHS = Object.freeze(["beak", "beak", "beak", "hookBeak", "jaw", "teeth"]);

/**
 * A random land body.
 * @param {Rng} rng
 * @returns {AnatomyGenes}
 */
export function randomBody(rng) {
  const R = (/** @type {number} */ a, /** @type {number} */ b) => rng.range(a, b);
  const pairs = rng.pick([1, 2, 2, 2, 2, 3]);
  const leg = rng.pick(LEGS);
  const length = R(0.35, 0.75);
  const girth = R(0.35, 0.8);
  /** @type {[import("../anatomy/genes.js").SlotKind, string, Partial<Record<string, number>>?][]} */
  const slots = [];
  for (const at of pairs === 1 ? [0.5] : pairs === 2 ? [0.24, 0.7] : [0.22, 0.46, 0.74]) {
    slots.push(["app", leg, { at: at + R(-0.03, 0.03), length: Math.min(1, length * R(0.9, 1.1)), girth }]);
  }
  if (pairs === 1 || rng.chance(0.2)) slots.push(["app", "grasper", { at: 0.18, length: R(0.3, 0.5) }]);
  slots.push(["eye", rng.pick(EYES), { at: R(0.04, 0.1), around: R(0.22, 0.4), size: R(0.3, 0.75) }]);
  const stout = R(0.32, 0.62);
  // Where the body is widest, and how fast it narrows: barrels, pears and wedges.
  const middle = R(0.25, 0.75);
  const spread = R(0.3, 0.7);
  const spec = {
    label: "founder",
    header: { size: R(0.28, 0.6), vertebrae: R(0.3, 0.8), length: R(0.1, 0.85), muscle: R(0.3, 0.7), stiffness: R(0.3, 0.6), respiration: 0.9, bladder: 0, venom: rng.chance(0.2) ? R(0.2, 0.6) : 0.05 },
    girth: Array.from({ length: 10 }, (_, i) => Math.max(0.1, stout * (0.45 + 0.85 * Math.exp(-(((i / 9 - middle) / spread) ** 2))))),
    depth: R(0.42, 0.62),
    mouth: rng.pick(MOUTHS),
    head: { width: R(0.35, 0.65), depth: R(0.4, 0.65), snout: R(0.2, 0.65), gape: R(0.35, 0.65) },
    slots,
    paint: {
      baseHue: rng.next(), baseSat: R(0.4, 0.7), baseLight: R(0.4, 0.65),
      coatHue: rng.next(), coatSat: 0.55, coatLight: R(0.25, 0.7), coatPattern: rng.next(), coatAmount: R(0.2, 0.7),
      countershade: 0.7, bellyLight: 0.85,
    },
  };
  let body = buildSculpt(/** @type {any} */ (spec));
  // The trunk's own bends and swellings, well past one birth's worth.
  for (let k = 0; k < 6; k++) body = mutateBody(body, rng.fork(`shape${k}`), { rate: 1, vertebraRate: 0.3, amount: 1.6 });
  return body;
}

/** Room between a pair of feet, times what they fill: running, they land nearer one line. */
const APART = 1.35;
/** The furthest a leg is swung out for it, of the gene's 0..1. */
const SPLAYED = 0.7;

/**
 * The same body with each pair of legs swung out until its feet stand side by side. Legs hang from the flanks, so on a
 * narrow body they would stand, and swing, through one another. It is the legs' own gene (`elevation`), and is inherited.
 * @param {AnatomyGenes} anatomy
 * @param {import("../anatomy/build.js").Anatomy} body what grew from it
 */
export function standApart(anatomy, body) {
  const out = cloneAnatomy(anatomy);
  for (const part of body.parts) {
    if (part.kind !== "app" || part.side !== 1 || !part.tags.includes("foot")) continue;
    const hip = part.joints[0];
    const foot = part.joints[part.joints.length - 1];
    // How far in towards the other its toes reach, or the leg itself, whose skin is a little fuller than its bones say.
    const inward = Math.max(part.rootRadius * 1.15, ...part.rays.map((ray) => -ray.dir[1] * ray.length));
    const short = inward * APART - foot[1];
    const down = hip[2] - foot[2];
    if (short <= 0 || down <= 0) continue;
    const { elevation } = readSlot(anatomy, "app", part.slot);
    setSlot(out, "app", part.slot, { elevation: Math.min(SPLAYED, elevation + Math.asin(Math.min(0.6, short / down)) / LIMB_POSE_RANGE.elevation) });
  }
  return out;
}

/** Times its resting upkeep a founder's mouth must be able to take in. */
const FEEDS = 5;

/**
 * Whether a body can make a living on land at all: it walks, sees, and its mouth can feed it.
 * @param {ReturnType<typeof develop>} body
 */
export function canLive({ anatomy, physiology: p }) {
  const best = Math.max(p.diet.plant, p.diet.meat);
  return p.gait === "walk" && p.support >= 1 && p.walkSpeed > 0.4 && best > 0.5 && p.sightLand > 6 && eatingPace(anatomy) * best * best > FEEDS * p.upkeep;
}

/**
 * One draw at a founder: null when the body drawn could not live.
 * @param {Rng} r its own stream
 * @returns {Founder | null}
 */
export function founderTry(r) {
  const drawn = randomBody(r);
  const body = develop(drawn);
  if (!canLive(body)) return null;
  const anatomy = standApart(drawn, body.anatomy);
  const p = body.physiology;
  const genome = createGenome();
  genome[G.landAdapt] = 1;
  genome[G.diet] = Math.max(0, Math.min(1, p.diet.meat / (p.diet.meat + p.diet.plant) * 1.5 - 0.45 + r.normal() * 0.12));
  genome[G.sociality] = r.next();
  genome[G.senses] = r.range(0.2, 0.8);
  genome[G.intellect] = r.range(0.1, 0.5);
  return { genome, anatomy };
}

/**
 * One founder lineage.
 * @param {Rng} rng its own stream
 * @returns {Founder}
 */
export function randomFounder(rng) {
  for (let k = 0; k < 80; k++) {
    const f = founderTry(rng.fork(`try${k}`));
    if (f) return f;
  }
  throw new Error("no founder body could live");
}
