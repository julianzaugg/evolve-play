// @ts-check
// Random creatures of every build, for trying the rig on: upright and level, one leg to ten, tentacles to walk on, to hold
// with and both, wings, long necks and none, hands of every kind. Each is made as a player makes one, from a bare trunk whose
// spine is bent and whose limbs are set on and stood on the ground (compose.js), so nothing here can be built
// that the editor could not. The same seed gives the same creatures. Test data, not the game's founders.

import { anatomyOf, EYE_RIGBLOCK_GRADE } from "../../src/core/anatomy/build.js";
import { Composer, TRUNK } from "../../src/core/anatomy/compose.js";
import { A, PAINT_GENES } from "../../src/core/anatomy/genes.js";
import { Rng } from "../../src/core/rng.js";

/** @typedef {import("../../src/core/anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../../src/render/3d/clay-parts/clay-wear.js").Worn} Worn */
/**
 * What a plan asks for: the trunk's bend, the limbs that walk and hold, and what else is on it.
 * @typedef {object} Plan
 * @property {string} label
 * @property {"level" | "upright" | "reared" | "stooped" | "leaning" | "low"} trunk
 * @property {number[]} [legs] where along the body pairs of legs go
 * @property {number} [middle] where one more leg goes, on the belly's midline
 * @property {"bone" | "tentacle"} [of] what the legs are
 * @property {[at: number, around: number][]} [arms] pairs of arms
 * @property {"hand" | "tentacle" | "claw" | "any"} [armed]
 * @property {number} [neck] vertebrae more of neck
 * @property {number} [tail] and of tail
 * @property {number} [long] legs as long as this, of the length gene
 * @property {[number, number]} [girth] the trunk's thickness
 * @property {boolean} [wings]
 * @property {boolean} [walksOnHands]
 */
/**
 * @typedef {object} RandomBody
 * @property {string} key
 * @property {string} label
 * @property {string} plan
 * @property {AnatomyGenes} anat
 * @property {import("../../src/core/anatomy/planned-limb.js").RigblockChoice} rigblocks
 * @property {Worn[]} worn parts drawn by code
 * @property {import("../../src/core/anatomy/build.js").Anatomy} anatomy
 */

/** @type {Readonly<Record<string, Plan>>} */
export const PLANS = Object.freeze({
  upright: { label: "Upright, two arms", trunk: "upright", legs: [0.9], arms: [[0.36, 0.5]], armed: "hand" },
  tentacleArms: { label: "Upright, tentacles for arms", trunk: "upright", legs: [0.9], arms: [[0.36, 0.5]], armed: "tentacle" },
  fourLegs: { label: "Four legs", trunk: "level", legs: [0.27, 0.76], tail: 5 },
  tentacleLegs: { label: "Walks on tentacles", trunk: "level", legs: [0.22, 0.5, 0.78], of: "tentacle", girth: [0.13, 0.18] },
  centaur: { label: "Four legs and two arms", trunk: "reared", legs: [0.5, 0.86], arms: [[0.27, 0.5]], armed: "hand" },
  sixLegs: { label: "Six legs", trunk: "level", legs: [0.24, 0.5, 0.77] },
  bothTentacles: { label: "Tentacles to walk on and to hold with", trunk: "stooped", legs: [0.6, 0.9], of: "tentacle", arms: [[0.27, 0.45]], armed: "tentacle", girth: [0.11, 0.15] },
  bird: { label: "Two legs, no arms", trunk: "level", legs: [0.56], neck: 4, tail: 4, wings: true },
  manyLegs: { label: "Ten legs", trunk: "level", legs: [0.17, 0.35, 0.53, 0.71, 0.88], long: 0.25, girth: [0.07, 0.095], neck: 3, tail: 4 },
  threeLegs: { label: "Three legs", trunk: "level", legs: [0.3], middle: 0.84 },
  legless: { label: "No legs", trunk: "low", tail: 7, girth: [0.08, 0.13] },
  leglessArms: { label: "No legs, two arms", trunk: "reared", arms: [[0.27, 0.52]], armed: "any", tail: 7, girth: [0.09, 0.13] },
  fourArms: { label: "Upright, four arms", trunk: "upright", legs: [0.9], arms: [[0.32, 0.48], [0.5, 0.52]], armed: "any" },
  stilts: { label: "Long thin legs", trunk: "level", legs: [0.32, 0.72], long: 1, girth: [0.07, 0.1], neck: 5 },
  heavy: { label: "Heavy, short legs", trunk: "level", legs: [0.26, 0.76], long: 0.12, girth: [0.19, 0.24] },
  hopper: { label: "One leg", trunk: "stooped", middle: 0.8, arms: [[0.3, 0.5]], armed: "hand" },
  fiveLegs: { label: "Five legs", trunk: "level", legs: [0.25, 0.55], middle: 0.88 },
  longNeck: { label: "Long neck", trunk: "level", legs: [0.48, 0.8], neck: 9, tail: 3 },
  handWalker: { label: "Walks on its hands", trunk: "leaning", legs: [0.88], arms: [[0.24, 0.62]], armed: "hand", walksOnHands: true },
  dragon: { label: "Four legs and wings", trunk: "level", legs: [0.32, 0.76], neck: 4, tail: 6, wings: true },
  tentacleBack: { label: "Four legs, tentacles on its shoulders", trunk: "level", legs: [0.3, 0.76], arms: [[0.2, 0.36]], armed: "tentacle" },
  mantis: { label: "Four legs and claws", trunk: "reared", legs: [0.55, 0.85], arms: [[0.24, 0.6]], armed: "claw", long: 0.8, girth: [0.07, 0.1] },
});
export const PLAN_KEYS = Object.freeze(Object.keys(PLANS));

/** Clay parts by the kind of place they go. */
const MOUTHS = ["grindingMouth", "fangedJaw", "longSnout", "underbiteJaw", "needleMaw", "sabreJaw", "browsingLips", "gnawer", "tuskedMouth", "plainMouth", "mandibles", "stagMandibles"];
const BEAKS = ["beak", "hookBeak", "crusherBeak", "spoonBill"];
const EYES = ["roundEye", "slitEye", "barEye", "beadEye", "browedEye", "sleepyEye", "compoundEye"];
const FEET = Object.freeze({ paw: ["paw", "flatFoot", "pillarFoot", "threeHoof", "webbedFoot", "lobedFoot", "grippingFoot", "suckerFoot"], talon: ["talonFoot", "sickleFoot", "runningFoot"], hoof: ["clovenHoof", "singleHoof"] });
const HANDS = ["hand", "longHand", "webbedHand", "threeFinger", "twoFinger", "climbingHand", "clawHand", "slothHooks"];
const CLAWS = ["pincer", "slenderPincer"];
const LEG_SHAPES = ["mammalLeg", "drumstick", "hunterLeg", "flatLeg", "runnerLeg", "pillar", "frogLeg", "insectLeg"];
const ARM_SHAPES = ["apeArm", "simpleArm", "raptorArm", "mantisArm", "crabArm", "bonelessArm"];
const TAILS = ["tailClub", "tailSpikes", "tailStinger", "whipTail", "bladeTail", "plumeTail"];
const WINGS = ["skinWing", "foldedWing", "featherWing", "thinWing"];
/** What may stand on the skin, and where. @type {Worn[]} */
const EXTRAS = [
  { id: "curvedHorn", at: 0.1, around: 0.18, size: 0.24, pair: true }, { id: "coneHorn", at: 0.05, around: 0, size: 0.2, lean: 0.2 },
  { id: "antler", at: 0.09, around: 0.17, size: 0.34, pair: true, lean: 0.3 }, { id: "tallSpine", at: 0.3, around: 0, size: 0.11, row: { to: 0.85, count: 7, swell: 0.7 } },
  { id: "backPlate", at: 0.3, around: 0, size: 0.12, row: { to: 0.85, count: 6, swell: 0.9 } }, { id: "threadAntenna", at: 0.05, around: 0.15, size: 0.26, pair: true, lean: 0.15 },
  { id: "pointedEar", at: 0.1, around: 0.2, size: 0.26, pair: true, lean: 0.35 }, { id: "floppyEar", at: 0.1, around: 0.18, size: 0.28, pair: true, lean: 0.35 }, { id: "gills", at: 0.15, around: 0.42, size: 0.26, pair: true },
  { id: "comb", at: 0.085, around: 0, size: 0.28, sink: 0.05 }, { id: "wattle", at: 0.07, around: 1, size: 0.24 }, { id: "thorn", at: 0.3, around: 0.16, size: 0.1, pair: true, row: { to: 0.8, count: 6, swell: 0.5 } },
  { id: "feelerTentacle", at: 0.06, around: 0.2, size: 0.3, pair: true },
];

/** The tentacles made in code that can be limbs. */
export const TENTACLES = Object.freeze(["suckerTentacle", "clubTentacle", "whipTentacle", "coilTentacle", "feelerTentacle"]);

/**
 * One creature.
 * @param {string} seed
 * @param {string} plan a key of `PLANS`
 * @param {string | null} [only] make all its tentacles this one of `TENTACLES`
 * @returns {RandomBody}
 */
export function randomBody(seed, plan, only = null) {
  const p = PLANS[plan];
  const r = new Rng(`${seed}/${plan}`);
  const c = new Composer(r);
  c.size(r.range(0.32, 0.5));

  // The trunk: Spore's chain, longer for a neck and a tail.
  const neck = p.neck ?? 0;
  const tail = p.tail ?? (r.chance(0.4) ? r.int(1, 4) : 0);
  const count = Math.min(32, TRUNK + neck + tail);
  const thick = c.trunk({ trunk: p.trunk, neck, tail, girth: p.girth ?? [0.085, 0.14] });
  const along = (/** @type {number} */ u) => c.along(u);
  const add = (/** @type {Parameters<Composer["add"]>} */ ...q) => c.add(...q);

  // Its legs, stood on one ground.
  const end = /** @type {"paw" | "talon" | "hoof"} */ (r.pick(["paw", "paw", "talon", "hoof"]));
  const soft = p.of === "tentacle";
  const long = p.long ?? r.range(0.35, 0.8);
  /** @type {Record<string, number>} */
  const legGenes = soft ? { length: r.range(0.8, 1), girth: r.range(0.35, 0.55), curl: r.range(0, 0.25), bend: 0.45 } : { length: long, girth: p.trunk === "level" && thick < 0.11 ? r.range(0, 0.25) : r.range(0.1, 0.7) };
  const softKind = soft ? r.pick(["suckerTentacle", "whipTentacle"]) : "";
  // A club is for striking: nothing walks on one (tags.js).
  const legKind = soft ? (only && only !== "clubTentacle" ? only : softKind) : { paw: "leg", talon: "clawedLeg", hoof: "clovenLeg" }[end];
  /** @type {number[]} */
  const legs = [];
  for (const at of p.legs ?? []) legs.push(add(legKind, along(at), p.trunk === "upright" ? 0.52 : soft ? r.range(0.66, 0.76) : 0.68, legGenes));
  if (p.middle !== undefined) legs.push(add(legKind, along(p.middle), 1, legGenes));
  if (soft) c.spread(legs, r.range(0.5, 0.62));
  else if (legs.length) c.stand(legs, r.range(0.8, 0.93));

  // Its arms.
  /** What its tentacles are to look like. @type {{ arm?: string, leg?: string }} */
  const looks = soft ? { leg: legKind } : {};
  const armed = p.armed === "any" ? r.pick(["hand", "tentacle", "claw"]) : p.armed;
  for (const [at, around] of p.arms ?? []) {
    if (armed === "tentacle") {
      const kind = r.pick(["suckerTentacle", "suckerTentacle", "coilTentacle", "whipTentacle"]);
      looks.arm = only ?? kind;
      add(looks.arm, along(at), around, { length: r.range(0.55, 0.85), girth: r.range(0.25, 0.5) });
    }
    else {
      const slot = add("grasper", along(at), around, { length: p.walksOnHands ? 0.85 : r.range(0.3, 0.6), girth: r.range(0.1, 0.6) });
      if (p.walksOnHands) c.stand([...legs, slot], 0.86);
      else c.hang(slot);
    }
  }
  const wings = p.wings ? r.range(0.55, 0.85) : 0;

  // Its face.
  const billed = r.chance(0.3);
  add(billed ? "beak" : r.chance(0.5) ? "teeth" : "jaw");
  add("lensEye", 0.07 * (11 / count), r.range(0.24, 0.36), { size: r.range(0.6, 0.95), bulge: 0.5 });
  const { a } = c;
  for (const k of PAINT_GENES) if (/Hue/.test(k)) a[A.paint[k]] = r.next();
  a[A.paint.baseSat] = r.range(0.35, 0.65);
  a[A.paint.baseLight] = r.range(0.42, 0.66);
  a[A.paint.coatAmount] = r.range(0.2, 0.6);

  /** @type {Worn[]} */
  const worn = [{ id: r.pick(billed ? BEAKS : MOUTHS) }, { id: r.pick(EYES) }];
  // Its tentacles are drawn by code too, from a stream of their own.
  const t = new Rng(`${seed}/${plan}/tentacles`);
  for (const limb of /** @type {const} */ (["arm", "leg"])) if (looks[limb]) worn.push({ id: !only && limb === "arm" && t.chance(0.25) ? "clubTentacle" : looks[limb], a: t.next(), b: t.next(), limb });
  if (!soft && legs.length) worn.push({ id: r.pick(FEET[end]), a: r.next(), b: r.next() });
  /** @type {Record<string, string>} */
  const ends = {};
  if (armed === "claw") ends.hand = "pincer";
  if (armed === "hand" || armed === "claw") worn.push({ id: r.pick(armed === "claw" ? CLAWS : HANDS), a: r.next(), b: r.next() });
  // The shapes of its legs and arms, a tail's end and wings.
  if (!soft && legs.length && r.chance(0.7)) worn.push({ id: r.pick(LEG_SHAPES), a: r.next(), b: r.next() });
  if ((armed === "hand" || armed === "claw") && r.chance(0.7)) worn.push({ id: r.pick(ARM_SHAPES), a: r.next(), b: r.next() });
  if (tail > 1) worn.push({ id: r.pick(TAILS), size: r.range(0.3, 0.5), a: r.next(), b: r.next() });
  if (wings) worn.push({ id: r.pick(WINGS), at: along(0.34), around: 0.24, size: wings, pair: true, a: r.next(), b: r.next() });
  const from = r.int(0, EXTRAS.length - 1);
  for (const e of [...EXTRAS, ...EXTRAS].slice(from, from + r.int(0, 2))) worn.push({ ...e, at: (e.at ?? 0) * (11 / count) });
  const rigblocks = { genes: true, eye: "round_eye", eyeGrade: EYE_RIGBLOCK_GRADE, ends };
  return { key: `${seed}/${plan}`, label: p.label, plan, anat: a, rigblocks, worn, anatomy: anatomyOf(a, null, { rigblocks }) };
}

/**
 * A set of creatures: every plan in turn, then round again with other seeds.
 * @param {string} seed
 * @param {number} n
 * @returns {RandomBody[]}
 */
export function randomBodies(seed, n) {
  return Array.from({ length: n }, (_, i) => randomBody(i < PLAN_KEYS.length ? seed : `${seed}+${Math.floor(i / PLAN_KEYS.length)}`, PLAN_KEYS[i % PLAN_KEYS.length]));
}
