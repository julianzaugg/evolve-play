// @ts-check
// What a creature of the Creature stage wears of the parts made in code: every part its genes grow is drawn by one of them,
// and its style (creature-designs.js) picks which of those that do the same job, how its two dials stand, and what it has
// for looks alone: ears, a tail's end, a comb. A style belongs to a design, whose own picks come first, so that a creature's
// parts go together; a body that has since grown something else wears what suits any. Pure: no three.

import { Rng } from "../../../core/rng.js";
import { designOf } from "../../../core/stages/creature-designs.js";

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../../core/anatomy/build.js").Part} Part */
/** @typedef {import("./clay-wear.js").Worn} Worn */

/** What each kind of mouth may be drawn as. @type {Readonly<Record<string, readonly string[]>>} */
const MOUTHS = Object.freeze({
  grinding_mouth: ["grindingMouth", "browsingLips", "gnawer", "plainMouth", "tuskedMouth"],
  carnivore_jaw: ["fangedJaw", "longSnout", "underbiteJaw", "needleMaw", "sabreJaw"],
  beak: ["beak", "probeBill", "spoonBill", "crusherBeak"],
  hook_beak: ["hookBeak"],
});
/** Feet by the end of the leg they stand on, and hands. @type {Readonly<Record<string, readonly string[]>>} */
const ENDS = Object.freeze({
  paw: ["paw", "flatFoot", "pillarFoot", "threeHoof", "lobedFoot", "grippingFoot"],
  talon: ["talonFoot", "sickleFoot", "runningFoot"],
  hoof: ["clovenHoof", "singleHoof"],
  hand: ["hand", "longHand", "threeFinger", "twoFinger", "climbingHand", "clawHand"],
});
const LEGS = Object.freeze({ paw: ["mammalLeg", "flatLeg", "pillar"], talon: ["drumstick", "hunterLeg"], hoof: ["runnerLeg"] });
/** The end of the legs a design begins with: its own shape of leg is for those; another kind of leg put on it looks as that kind does. @type {Readonly<Record<string, string>>} */
const BEGAN = Object.freeze({ leg: "paw", clawedLeg: "talon", clovenLeg: "hoof" });
const ARMS = Object.freeze(["simpleArm", "apeArm", "raptorArm"]);
const EYES = Object.freeze(["roundEye", "slitEye", "barEye", "beadEye", "browedEye", "sleepyEye"]);
const ANTENNAE = Object.freeze(["threadAntenna", "clubAntenna", "elbowAntenna", "featherAntenna"]);

/**
 * A design's own picks, by job, and what it wears for looks alone. A pick is only used where it can do what the genes do:
 * a foot for the end its leg has, a mouth for the kind it is.
 * @typedef {object} Look
 * @property {string[]} [mouth] @property {string[]} [foot] @property {string[]} [leg] @property {string[]} [hand] @property {string[]} [arm]
 * @property {string[]} [eye] @property {string[]} [tail] @property {[number, number]} [tailSize]
 * @property {string[]} [antenna] @property {string[]} [wing]
 * @property {Partial<Record<"horn" | "spikes" | "plates" | "crest", string[]>>} [skin]
 * @property {number} [dense] how many times as many spines or plates are drawn in a row as its genes count
 * @property {(Omit<Worn, "id"> & { id: string | string[], often?: number, head?: boolean })[]} [extras] `often`: how many of the design have it; `head`: `at` is along the head
 */
/** @type {Readonly<Record<string, Look>>} */
const LOOKS = Object.freeze({
  ramback: { mouth: ["browsingLips", "grindingMouth"], leg: ["runnerLeg"], eye: ["barEye"], tail: ["plumeTail"], tailSize: [0.2, 0.28], extras: [{ id: ["pointedEar"], at: 0.8, around: 0.42, size: 0.18, pair: true, head: true }] },
  highneck: { mouth: ["browsingLips"], foot: ["threeHoof", "pillarFoot"], leg: ["mammalLeg", "pillar"], eye: ["sleepyEye", "roundEye"], tail: ["whipTail", "plumeTail"], tailSize: [0.25, 0.35], skin: { horn: ["coneHorn"] }, extras: [{ id: "pointedEar", at: 0.8, around: 0.26, size: 0.2, pair: true, lean: 0.2, head: true }] },
  shellback: { mouth: ["crusherBeak", "beak"], foot: ["pillarFoot"], leg: ["pillar"], eye: ["beadEye", "sleepyEye"], tail: ["tailClub", "tailSpikes"], tailSize: [0.25, 0.32], skin: { plates: ["domedShell"] } },
  platetail: { mouth: ["grindingMouth", "browsingLips"], foot: ["pillarFoot", "threeHoof"], leg: ["pillar", "mammalLeg"], eye: ["beadEye", "roundEye"], tail: ["tailSpikes", "tailClub"], tailSize: [0.4, 0.5], skin: { plates: ["backPlate"] } },
  strider: { mouth: ["beak", "crusherBeak"], foot: ["runningFoot", "talonFoot"], leg: ["drumstick"], eye: ["roundEye", "browedEye"], tail: ["plumeTail"], tailSize: [0.4, 0.55], wing: ["stubWing", "featherWing"], extras: [{ id: "comb", at: 0.55, around: 0, size: 0.28, sink: 0.05, head: true, often: 0.6 }, { id: "wattle", at: 0.45, around: 1, size: 0.22, head: true, often: 0.6 }] },
  wader: { mouth: ["probeBill", "spoonBill"], foot: ["webbedFoot", "lobedFoot"], leg: ["mammalLeg"], eye: ["roundEye", "beadEye"], tail: ["plumeTail"], tailSize: [0.25, 0.35], wing: ["foldedWing"], skin: { crest: ["comb"] } },
  needlefly: { mouth: ["needleMaw"], foot: ["insectFoot"], leg: ["insectLeg"], eye: ["compoundEye"], tail: ["tailStinger", "whipTail"], tailSize: [0.35, 0.45], wing: ["thinWing"], antenna: ["threadAntenna", "featherAntenna"] },
  stagbeetle: { mouth: ["stagMandibles", "crushMandibles", "mandibles"], foot: ["insectFoot"], leg: ["insectLeg"], eye: ["compoundEye", "beadEye"], antenna: ["elbowAntenna", "clubAntenna"], skin: { plates: ["scute"] } },
  raptor: { mouth: ["fangedJaw", "underbiteJaw"], foot: ["sickleFoot"], leg: ["hunterLeg"], arm: ["raptorArm"], hand: ["clawHand", "slothHooks"], eye: ["slitEye", "browedEye"], tail: ["whipTail", "bladeTail"], tailSize: [0.35, 0.45], skin: { spikes: ["tallSpine"] } },
  sabre: { mouth: ["sabreJaw"], foot: ["paw"], leg: ["mammalLeg"], eye: ["slitEye", "browedEye"], tail: ["whipTail", "plumeTail"], tailSize: [0.25, 0.35], extras: [{ id: ["pointedEar", "roundEar"], at: 0.85, around: 0.24, size: 0.14, pair: true, lean: 0.3, head: true }] },
  lurker: { mouth: ["longSnout"], foot: ["talonFoot"], leg: ["hunterLeg"], eye: ["slitEye", "barEye"], tail: ["bladeTail", "whipTail"], tailSize: [0.35, 0.45], skin: { plates: ["scute"] } },
  knuckler: { mouth: ["plainMouth", "grindingMouth"], foot: ["flatFoot"], leg: ["flatLeg"], arm: ["apeArm"], hand: ["hand"], eye: ["browedEye"], extras: [{ id: "roundEar", at: 0.85, around: 0.36, size: 0.12, pair: true, head: true }] },
  mantis: { mouth: ["mandibles", "needleMaw"], foot: ["insectFoot"], leg: ["insectLeg"], arm: ["mantisArm"], hand: ["scytheHand"], eye: ["compoundEye"], antenna: ["threadAntenna"], tail: ["whipTail"], tailSize: [0.2, 0.28] },
  drifter: { mouth: ["plainMouth", "grindingMouth"], eye: ["roundEye", "barEye"], extras: [{ id: ["feelerTentacle", "stalkedEye"], at: 0.7, around: 0.12, size: 0.26, pair: true, head: true, often: 0.7 }] },
  gleaner: { mouth: ["plainMouth", "browsingLips"], foot: ["suckerFoot", "lobedFoot"], leg: ["flatLeg", "mammalLeg"], eye: ["roundEye", "sleepyEye"], tail: ["plumeTail"], tailSize: [0.25, 0.35], extras: [{ id: "finnedEar", at: 0.8, around: 0.3, size: 0.26, pair: true, head: true, often: 0.8 }] },
  bullfrog: { mouth: ["plainMouth"], foot: ["webbedFoot", "suckerFoot"], leg: ["frogLeg"], eye: ["barEye", "roundEye"], extras: [{ id: "slitNostrils", at: 0.12, around: 0.12, size: 0.1, head: true, often: 0.7 }] },
  quillback: { mouth: ["gnawer"], foot: ["paw", "lobedFoot"], leg: ["mammalLeg"], eye: ["beadEye"], dense: 2.2, skin: { spikes: ["tallSpine"] }, extras: [{ id: "roundEar", at: 0.75, around: 0.24, size: 0.2, pair: true, lean: 0.25, head: true }] },
  stag: { mouth: ["browsingLips"], leg: ["runnerLeg"], eye: ["roundEye", "barEye"], tail: ["plumeTail"], tailSize: [0.16, 0.22], extras: [{ id: ["pointedEar", "floppyEar"], at: 0.8, around: 0.32, size: 0.24, pair: true, lean: 0.1, head: true }] },
  gatherer: { mouth: ["plainMouth", "gnawer"], foot: ["flatFoot", "lobedFoot"], leg: ["flatLeg"], arm: ["simpleArm", "bonelessArm"], hand: ["threeFinger", "longHand", "climbingHand"], eye: ["roundEye", "sleepyEye"], tail: ["plumeTail", "whipTail"], tailSize: [0.25, 0.32], extras: [{ id: ["floppyEar", "finnedEar", "pointedEar"], at: 1, around: 0.2, size: 0.28, pair: true, lean: 0.3, head: true }] },
  manyfoot: { mouth: ["mandibles", "crushMandibles"], foot: ["insectFoot"], leg: ["insectLeg"], eye: ["compoundEye", "beadEye"], antenna: ["elbowAntenna", "threadAntenna"], tail: ["tailStinger"], tailSize: [0.35, 0.45], skin: { plates: ["scute"] } },
  trunker: { mouth: ["shortTrunk"], foot: ["pillarFoot"], leg: ["pillar"], eye: ["beadEye", "sleepyEye"], tail: ["whipTail"], tailSize: [0.16, 0.22], extras: [{ id: "floppyEar", at: 1.25, around: 0.26, size: 0.34, pair: true, a: 0.95, head: true }] },
  frillneck: { mouth: ["needleMaw", "fangedJaw"], foot: ["talonFoot"], leg: ["hunterLeg", "drumstick"], eye: ["slitEye", "barEye"], tail: ["whipTail"], tailSize: [0.35, 0.45], skin: { crest: ["neckFrill"] } },
  tusker: { mouth: ["tuskedMouth"], leg: ["runnerLeg"], eye: ["beadEye", "browedEye"], tail: ["whipTail"], tailSize: [0.14, 0.2], skin: { spikes: ["tallSpine"] }, extras: [{ id: ["pointedEar", "floppyEar"], at: 0.8, around: 0.24, size: 0.24, pair: true, lean: 0.2, head: true }] },
  drake: { mouth: ["fangedJaw", "underbiteJaw"], foot: ["talonFoot"], leg: ["hunterLeg"], eye: ["slitEye"], tail: ["bladeTail", "tailSpikes"], tailSize: [0.35, 0.45], wing: ["skinWing"], skin: { horn: ["curvedHorn", "twistedHorn"], spikes: ["backPlate", "thorn"] } },
});

/** A share of the trunk's length that is the head, on a body with no neck or tail. */
const HEAD = 0.18;

/** @param {Rng} r @param {readonly string[] | undefined} own @param {readonly string[]} any what fits; a design's own pick must be among `any`, or `free` @param {boolean} [free] */
const pick = (r, own, any, free = false) => {
  const fit = own?.filter((id) => free || any.includes(id));
  return r.pick(/** @type {string[]} */ (fit?.length ? fit : any));
};

/** Mouths and feet that stand where another kind of the same job does. */
const ALSO = Object.freeze({
  grinding_mouth: ["stagMandibles", "crushMandibles", "shortTrunk"],
  carnivore_jaw: ["mandibles", "crushMandibles", "stagMandibles"],
  paw: ["webbedFoot", "suckerFoot", "insectFoot"],
  hand: ["slothHooks", "scytheHand", "webbedHand", "diggingHand"],
});

/** The horn a horn's genes make. @param {Part} p */
const hornOf = (p) => (p.genes.branch >= 0.5 ? "antler" : p.genes.curl >= 0.6 ? "ramHorn" : p.genes.curl >= 0.15 ? "curvedHorn" : "coneHorn");

/**
 * All a body wears, and which of its parts are drawn by that and not by the older code.
 * @param {Anatomy} an as developed
 * @param {number} style
 * @returns {{ worn: Worn[], drawn: Set<number> }}
 */
export function dressOf(an, style) {
  const look = LOOKS[designOf(style)?.key ?? ""] ?? {};
  const r = new Rng(`style/${style}`);
  /** Each job's choice is its own, so one that is lost or gained changes no other. @param {string} job */
  const of = (job) => r.fork(job);
  const dials = (/** @type {Rng} */ q) => ({ a: q.range(0.15, 0.85), b: q.range(0.15, 0.85) });
  /** @type {Worn[]} */
  const worn = [];
  /** @type {Set<number>} */
  const drawn = new Set();
  const S = an.scale;
  const mouths = an.mouths ?? [an.mouth];
  for (const m of mouths) {
    const q = of(`mouth${m.slot}`);
    const kind = m.kind === "beak" ? (m.hook >= 0.5 ? "hook_beak" : "beak") : m.kind === "teeth" ? "carnivore_jaw" : "grinding_mouth";
    worn.push({ id: pick(q, look.mouth, [...MOUTHS[kind], ...(look.mouth ? (/** @type {any} */ (ALSO)[kind] ?? []) : [])]), slot: m.slot, ...dials(q) });
  }
  /** @type {Set<string>} */
  const seen = new Set();
  an.parts.forEach((p, i) => {
    const job = `${p.kind}${p.slot}`;
    const first = !seen.has(job);
    seen.add(job);
    const q = of(job);
    const pair = p.side !== 0;
    if (p.kind === "eye") {
      if (first) worn.push({ id: pick(q, look.eye, [...EYES, ...(look.eye ? ["compoundEye"] : [])]), slot: p.slot, ...dials(q) });
    } else if (p.kind === "feeler") {
      drawn.add(i);
      if (!first) return;
      const chin = p.around > 0.5;
      const id = chin ? "barbel" : pick(q, look.antenna, ANTENNAE);
      worn.push({ of: { kind: "feeler", slot: p.slot }, id, at: p.at, around: p.around, size: clamp((0.75 * p.length) / S, 0.1, 0.5), pair, lean: chin ? 0 : 0.15, ...dials(q) });
    } else if (p.kind === "detail") {
      drawn.add(i);
      if (!first) return;
      const kind = /** @type {"horn" | "spikes" | "plates" | "crest"} */ (p.tags[0] === "horn" ? "horn" : p.tags[0]);
      worn.push(...onSkin(p, kind, look.skin?.[kind], q, S, pair, look.dense).map((w) => ({ ...w, ...dials(q), of: { kind: /** @type {const} */ ("detail"), slot: p.slot } })));
    } else if (p.kind === "app") {
      if (p.tags.includes("wing")) {
        drawn.add(i);
        if (first) worn.push({ of: { kind: "app", slot: p.slot }, id: pick(q, look.wing, ["skinWing", "foldedWing", "featherWing", "stubWing", "thinWing"]), at: p.at, around: p.around, size: clamp((0.8 * (p.length + (p.rays[0]?.length ?? 0))) / S, 0.3, 1.1), pair, ...dials(q) });
      } else if (p.tags.includes("tentacle") && p.role) {
        if (first) worn.push({ id: tentacleOf(p.genes, p.role), limb: "any", slot: p.slot, ...dials(q) });
      } else if (p.planned && first) {
        const end = p.planned.end;
        const hand = end === "hand";
        worn.push({ id: pick(q, hand ? look.hand : look.foot, [...(ENDS[end] ?? ENDS.paw), ...((hand ? look.hand : look.foot) ? (/** @type {any} */ (ALSO)[end] ?? []) : [])]), slot: p.slot, ...dials(q) });
        worn.push({ id: hand ? pick(q, look.arm, ARMS, true) : pick(q, BEGAN[designOf(style)?.leg ?? ""] === end ? look.leg : undefined, /** @type {any} */ (LEGS)[end] ?? LEGS.paw, true), slot: p.slot, ...dials(q) });
      }
    }
  });
  // For looks alone. A tail tapers off or ends in something, and an ear is where a head is.
  const n = an.spine.bones.length;
  const q = of("extras");
  if (look.tail) worn.push({ id: q.pick(look.tail), size: q.range(...(look.tailSize ?? [0.25, 0.35])), ...dials(q) });
  for (const { id, often = 1, head, at = 0, ...rest } of look.extras ?? []) {
    const has = q.chance(often);
    const w = { ...dials(q), ...rest, id: Array.isArray(id) ? q.pick(id) : id, at: head ? (at * HEAD * 11) / (n + 1) : at };
    if (has) worn.push(w);
  }
  return { worn, drawn };
}

/**
 * The tentacle a limb with these genes is drawn as.
 * @param {NonNullable<Part["genes"]>} g @param {NonNullable<Part["role"]>} role
 */
export const tentacleOf = (g, role) => (g.fuse >= 0.5 && role === "arm" ? "clubTentacle" : g.studs >= 0.4 ? "suckerTentacle" : g.curl >= 0.6 ? "coilTentacle" : g.girth < 0.12 ? "feelerTentacle" : "whipTentacle");

/**
 * What grows on the hide, as big as its genes make it.
 * @param {Part} p @param {"horn" | "spikes" | "plates" | "crest"} kind @param {string[] | undefined} own @param {Rng} q @param {number} S the body's scale @param {boolean} pair @param {number} [dense]
 * @returns {Worn[]}
 */
function onSkin(p, kind, own, q, S, pair, dense = 1) {
  const g = p.genes;
  const place = { at: p.at, around: p.around, pair };
  // The way the genes lay a row out: about its middle.
  const row = (/** @type {number} */ most, /** @type {number} */ swell) => {
    const count = Math.max(2, Math.round((2 + g.count * most) * dense));
    const half = 0.3 * g.span + 0.02;
    return { at: clamp(p.at - half, 0.02, 0.96), row: { to: clamp(p.at + half, 0.04, 0.97), count, swell } };
  };
  if (kind === "horn") {
    // A design's own horns are for the kind of horn it began with; another kind put on it is drawn as what it is.
    const id = own?.includes(hornOf(p)) ? q.pick(own) : hornOf(p);
    return [{ id, ...place, size: clamp((HORN[id] ?? 0.6) * (p.size / S), 0.08, 0.6), lean: id === "antler" ? 0.35 : id === "coneHorn" ? 0.25 : 0.1 }];
  }
  if (kind === "spikes") {
    const id = own ? q.pick(own) : g.size > 0.6 ? "thorn" : "tallSpine";
    return [{ id, ...place, size: clamp((1.05 * p.size) / S, 0.05, 0.3), ...row(8, 0.5) }];
  }
  if (kind === "plates") {
    if (g.size >= 0.95) return [{ id: own?.includes("domedShell") ? "domedShell" : q.pick(["domedShell", "spiralShell"]), ...place, pair: false, around: 0, size: 0.62, sink: 0.05 }];
    const id = own ? q.pick(own) : g.sweep > 0.5 ? "backPlate" : "scute";
    return [{ id, ...place, size: clamp(((id === "scute" ? 1.7 : 1.25) * p.size) / S, 0.06, 0.3), ...row(8, id === "backPlate" ? 0.9 : 0.4) }];
  }
  if (own?.includes("neckFrill")) return [{ id: "neckFrill", ...place, around: 0, pair: false, size: 0.3 * (0.6 + 0.5 * g.length) }];
  if (own?.includes("comb") || p.at < 0.12) return [{ id: "comb", ...place, around: 0, pair: false, size: 0.18 + 0.16 * g.length, sink: 0.05 }];
  return [{ id: "sail", ...place, around: 0, pair: false, size: 0.3 + 0.4 * g.length }];
}
/** How big a horn is drawn against the length its genes give it. @type {Readonly<Record<string, number>>} */
const HORN = Object.freeze({ ramHorn: 0.62, antler: 1.15, curvedHorn: 0.95, twistedHorn: 0.95, coneHorn: 0.95 });

/** @param {number} v @param {number} lo @param {number} hi */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * The body without the older code's drawing of the parts that are made in code now: its bones and places stay.
 * @param {Anatomy} an @param {ReadonlySet<number>} drawn @returns {Anatomy}
 */
export function undrawn(an, drawn) {
  if (!drawn.size) return an;
  const bones = new Set([...drawn].flatMap((i) => (an.parts[i].kind === "app" || an.parts[i].kind === "feeler" ? an.parts[i].bones : [])));
  // Horns and plates are flesh of the spine's bones, told by what they are made of.
  const hides = [...drawn].some((i) => an.parts[i].kind === "detail");
  const grown = (/** @type {import("../../../core/anatomy/build.js").Prim} */ p) => hides && an.bones[p.bone].part < 0 && ((p.region === 5 && p.kind === "ellipsoid") || (p.region === 4 && p.kind === "cone"));
  return {
    ...an,
    prims: an.prims.filter((p) => !(an.bones[p.bone].part >= 0 && bones.has(p.bone)) && !grown(p)),
    rigid: an.rigid.filter((k) => !drawn.has(k.part)),
    parts: an.parts.map((p, i) => (drawn.has(i) ? { ...p, was: p.kind, kind: /** @type {any} */ ("worn"), tags: [], rays: [], role: undefined } : p)),
  };
}
