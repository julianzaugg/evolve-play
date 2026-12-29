// @ts-check
// A species has one body (the user, 2026-12-24: kin that differed by a leg or an eye looked broken). Everyone of a line has
// the line's parts, where the line has them, on the line's trunk; what differs from one to the next is its measure, its
// shade and what cannot be seen. A body changes in two ways, and then for good:
//
// - **A daughter line:** now and then a wild brood is born with one real change, all of it alike. It is a species of its own
//   from then on, breeds with nobody else, and lives or dies out by what the change is worth.
// - **A person's redesign:** at a mating a person shapes their line's body, with parts it has, was born with or has met on
//   others, a few at a time; when the young hatches the whole line has the new body, as if many generations had gone by.
//
// Every part costs what it costs in the physiology, whoever put it there.

import { G } from "../genome.js";
import { codedFor, hasRigblock } from "../anatomy/authored.js";
import { applyEdit, countPresent, finishEdit, leapSession } from "../anatomy/edit.js";
import { A, ANATOMY_LENGTH, PRESENT, SLOT_BLOCKS, SLOT_KINDS, clamp01, faceMouth, readSlot, slotPresent } from "../anatomy/genes.js";
import { mutateBody } from "../anatomy/mutate-body.js";
import { HARDS, HIDES, MARKINGS, lookValue } from "../anatomy/looks.js";
import { PRESET, PRESETS } from "../anatomy/presets.js";
import { develop } from "./creature-agents.js";
import { STYLES } from "./creature-designs.js";
import { canLive } from "./creature-founders.js";
import { PART_STEP, STEPS } from "./creature-steps.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./creature-founders.js").Founder} Founder */
/** @typedef {import("../anatomy/genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("../anatomy/genes.js").SlotKind} SlotKind */
/** @typedef {import("../anatomy/presets.js").Preset} Preset */
/** @typedef {import("../rng.js").Rng} Rng */

/** Share of wild broods that begin a daughter line. */
export const BRANCHES = 0.05;
/** Parts a person may add, take off or change for others at one mating. */
export const PART_CHANGES = 3;
/** How near another creature must come for its parts to be known, metres, and seconds between looks. */
export const MEETS = 7;
const LOOK_EVERY = 1;

/** What differs from one to the next of a species: the build's measures and the paint. The rest is the line's. */
export const OWN = Object.freeze([...Object.values(A.header), ...Object.values(A.head), ...Object.values(A.paint)]);
/** Those of them that go round: a hue a little under 0 is one a little under 1. */
export const ROUND = Object.freeze(new Set([A.paint.baseHue, A.paint.coatHue, A.paint.detailHue]));
/** @param {number} v */
const unit = (v) => v - Math.floor(v);
/** The shorter way from one hue to another. @param {number} a @param {number} b */
const arc = (a, b) => b - a - Math.round(b - a);

/**
 * One young one's body: its line's, with the measures and shades between its parents' and a little off them. Halving the
 * difference at each birth keeps a line together while it moves.
 * @param {ArrayLike<number>} mother @param {ArrayLike<number>} father of the same line @param {Rng} rng its own stream
 * @returns {AnatomyGenes}
 */
export function bornOf(mother, father, rng) {
  const out = new Float32Array(mother);
  for (const i of OWN) {
    const off = rng.normal() * 0.015;
    if (ROUND.has(i)) out[i] = unit(mother[i] + arc(mother[i], father[i]) / 2 + off * 0.5);
    else out[i] = clamp01((mother[i] + father[i]) / 2 + off);
  }
  return out;
}

// ---- Kinds of part ----

/** Palette parts that look just as another does on these creatures, so only the other is offered. */
const LOOK_ALIKES = new Set(["pinholeEye", "bugEye", "plantLeg", "digiLeg", "stinger", "bodyStuds", "neckSpines"]);
/** Whether the Creature stage grows and draws a palette part, so it can be put on there. @param {Preset} p */
export const grows = (p) => !LOOK_ALIKES.has(p.key) && p.block !== "head" && p.category !== "fins" && (hasRigblock(p) || codedFor(/** @type {SlotKind} */ (p.block), p.genes));
/** The parts there are to be had. */
export const GROWN = Object.freeze(PRESETS.filter(grows));
/** Genes that say where a part is and how big, not what it is. */
const PLACED = new Set(["present", "at", "around", "seated", "lean", "spin", "sweep", "elevation", "length", "girth", "size", "bulge", "count", "span"]);

/** Which kind of part a part is, by the genes that make it what it is: the key of the first palette part of that kind, for some are one thing in other sizes or places. @param {SlotKind} kind @param {Readonly<Record<string, number>>} genes @returns {string} */
export function partKey(kind, genes) {
  let best = "";
  let least = Infinity;
  for (const p of GROWN) {
    if (p.block !== kind) continue;
    let sum = 0;
    for (const k of SLOT_BLOCKS[kind].genes) if (!PLACED.has(k)) sum += ((p.genes[k] ?? 0) - (genes[k] ?? 0)) ** 2;
    if (sum < least) [least, best] = [sum, p.key];
  }
  return best;
}

/** The kind of each palette part. @type {Readonly<Record<string, string>>} */
export const KIND_OF = Object.freeze(Object.fromEntries(GROWN.map((p) => [p.key, partKey(/** @type {SlotKind} */ (p.block), p.genes)])));
/** The kinds of part there are to be had, each by its first palette part. */
export const KINDS = Object.freeze(GROWN.filter((p) => KIND_OF[p.key] === p.key));

/** The kinds of part a body has. @param {AnatomyGenes} anat @returns {Set<string>} */
export function partsOf(anat) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const kind of SLOT_KINDS) for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) if (slotPresent(anat, kind, s)) out.add(partKey(kind, readSlot(anat, kind, s)));
  out.delete("");
  return out;
}

/** How many parts were put on, taken off or changed for another kind between two states of one block. @param {AnatomyGenes} was @param {AnatomyGenes} now */
export function partChanges(was, now) {
  let n = 0;
  for (const kind of SLOT_KINDS) {
    // Told by the count of each kind, not by slot: a leg taken off and another put on in a new slot is no change.
    /** @type {Map<string, number>} */
    const left = new Map();
    let [gone, come] = [0, 0];
    for (const [anat, by] of /** @type {const} */ ([[was, 1], [now, -1]])) for (let s = 0; s < SLOT_BLOCKS[kind].slots; s++) {
      if (!slotPresent(anat, kind, s)) continue;
      const key = partKey(kind, readSlot(anat, kind, s));
      left.set(key, (left.get(key) ?? 0) + by);
    }
    for (const v of left.values()) v > 0 ? (gone += v) : (come -= v);
    // One for another is one change.
    n += Math.max(gone, come);
  }
  return n;
}

// ---- A person's redesign ----

/** A jaw as the stage's grazers have it: a few teeth would undo its grinding. */
const VARIANTS = Object.freeze({ jaw: Object.freeze({ teeth: 0.02, jawMuscle: 0.68 }) });

/**
 * The editor's rules for a line's new body: freely shaped, placed and painted, with the parts the line knows, a few changed
 * at a time.
 * @param {AnatomyGenes} body as it is
 * @param {ReadonlySet<string>} known
 * @param {number} [mind] how far its wits have come (`mindOf`): parts that ask for more stay locked, but those it has
 * @returns {import("../anatomy/edit.js").EditSession}
 */
export function speciesSession(body, known, mind = Infinity) {
  const own = partsOf(body);
  return {
    mode: "leap",
    start: new Float32Array(body),
    unlocks: PRESETS.map((preset) => {
      const kind = KIND_OF[preset.key] ?? "";
      const step = PART_STEP[kind] ?? 0;
      const open = own.has(kind) || (known.has(kind) && step <= mind);
      return { preset, status: open ? "open" : "locked", source: own.has(kind) ? "inherited" : open ? "discovered" : null, needs: open ? "" : step > mind ? `Waits for quicker wits: ${STEPS[step].name}` : "Meet a creature that has it" };
    }),
    limit: { most: PART_CHANGES, count: (now) => partChanges(body, now) },
    variants: VARIANTS,
  };
}

/** Why a body could not make a living, in words, or "" if it could. @param {AnatomyGenes} anat */
export function whyNot(anat) {
  const body = develop(anat);
  if (canLive(body)) return "";
  const p = body.physiology;
  if (p.gait !== "walk" || p.support < 1) return "Its legs cannot carry it";
  if (p.walkSpeed <= 0.4) return "It could hardly walk";
  if (p.sightLand <= 6) return "It could hardly see";
  return "Its mouth could not feed a body like this";
}

/**
 * Give a whole line a new body: the living, and the young in its eggs. Each keeps how it differs from the rest, and how
 * whole and how fed it is.
 * @param {CreatureStage} s @param {number} line @param {AnatomyGenes} from the body it was designed from @param {AnatomyGenes} to
 * @returns {number} how many changed
 */
export function redesign(s, line, from, to) {
  const { agents: C, nests: { eggs: E } } = s;
  const next = finishEdit(to);
  const change = (/** @type {Float32Array} */ anat) => {
    const own = OWN.map((i) => (ROUND.has(i) ? unit(anat[i] + arc(from[i], next[i])) : clamp01(anat[i] + next[i] - from[i])));
    anat.set(next);
    OWN.forEach((i, k) => (anat[i] = own[k]));
  };
  let n = 0;
  for (let i = 0; i < C.highWater; i++) {
    if (!C.alive[i] || C.lineage[i] !== line) continue;
    const [whole, fed] = [C.health[i] / C.toughness[i], C.energy[i] / C.store[i]];
    change(C.anatomyOf(i));
    C.shape[i]++;
    C.cache(i);
    C.rescale(i);
    C.health[i] = C.toughness[i] * whole;
    C.energy[i] = C.store[i] * fed;
    n++;
  }
  for (let e = 0; e < E.capacity; e++) if (E.id[e] && E.lineage[e] === line) change(E.anatomies.subarray(e * ANATOMY_LENGTH, (e + 1) * ANATOMY_LENGTH));
  const f = s.founders[line];
  if (f) s.founders[line] = { ...f, anatomy: new Float32Array(next) };
  return n;
}

// ---- What a person's line knows ----

/** The parts a person's line has met on others, and those it was born with. */
export class Known {
  constructor() {
    /** @type {Set<string>} */
    this.parts = new Set();
    /** Lines looked over already, and the body each had. @type {Map<number, AnatomyGenes>} */
    this.met = new Map();
    this.wait = 0;
  }

  /** Learn a body's parts. @param {CreatureStage} s @param {number} line whose @param {AnatomyGenes} anat @param {number} x @param {number} y */
  learn(s, line, anat, x, y) {
    if (this.met.has(line)) return;
    this.met.set(line, anat);
    const i = s.slotOf(s.playerId);
    const own = partsOf(s.agents.anatomyOf(i));
    const parts = [...partsOf(anat)].filter((k) => !this.parts.has(k) && !own.has(k));
    for (const k of parts) this.parts.add(k);
    if (parts.length) s.tell({ type: "learn", id: s.playerId, parts, lineage: line, x, y });
  }

  /** Who is near a person's creature. @param {CreatureStage} s @param {number} dt */
  tick(s, dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = LOOK_EVERY;
    const i = s.slotOf(s.playerId);
    if (i < 0) return;
    const C = s.agents;
    const near = (/** @type {number} */ x, /** @type {number} */ y) => Math.hypot(x - C.x[i], y - C.y[i]) < MEETS;
    for (let j = 0; j < C.highWater; j++) if (C.alive[j] && C.lineage[j] !== C.lineage[i] && C.hidden[j] < 0.5 && near(C.x[j], C.y[j])) this.learn(s, C.lineage[j], new Float32Array(C.anatomyOf(j)), C.x[j], C.y[j]);
    const D = s.carcasses;
    for (let c = 0; c < D.capacity; c++) if (D.id[c] && D.lineage[c] !== C.lineage[i] && near(D.x[c], D.y[c])) this.learn(s, D.lineage[c], D.anatomies.slice(c * ANATOMY_LENGTH, (c + 1) * ANATOMY_LENGTH), D.x[c], D.y[c]);
  }

  /** A kind of part a person's brood is born with the makings of, that the line does not know yet: known from now on. "" if it knows them all. @param {AnatomyGenes} body @param {Rng} rng @param {number} [mind] how far its wits have come: nothing comes that they could not work */
  sprout(body, rng, mind = Infinity) {
    const own = partsOf(body);
    const left = KINDS.filter((p) => !own.has(p.key) && !this.parts.has(p.key) && (PART_STEP[p.key] ?? 0) <= mind);
    if (!left.length) return "";
    const { key } = rng.pick(left);
    this.parts.add(key);
    return key;
  }
}

// ---- Daughter lines ----

/** All of a palette part: what a mutation may do in the wild is not bound by what a person has met. @param {AnatomyGenes} a */
const anything = (a) => leapSession(a, null, { all: true });
/** @param {AnatomyGenes} a @param {SlotKind} kind */
const slotsOf = (a, kind) => Array.from({ length: SLOT_BLOCKS[kind].slots }, (_, s) => s).filter((s) => a[A.slot(kind, s).present] >= PRESENT);

/** One change a body may be born with; null where it has nothing to change. @type {readonly ((a: AnatomyGenes, r: Rng) => AnatomyGenes | null)[]} */
const CHANGES = Object.freeze([
  // Bigger or smaller.
  (a, r) => {
    const out = new Float32Array(a);
    out[A.header.size] = clamp01(a[A.header.size] + r.pick([-1, 1]) * r.range(0.05, 0.12));
    return out;
  },
  // Another trunk.
  (a, r) => mutateBody(a, r, { rate: 1, amount: 2.2 }),
  // Longer or shorter in every leg, or it would not stand level.
  (a, r) => {
    const by = r.pick([-1, 1]) * r.range(0.08, 0.2);
    let out = a;
    for (const slot of slotsOf(a, "app")) out = applyEdit(out, { op: "setSlot", kind: "app", slot, values: { length: clamp01(a[A.app(slot).length] + by) } }, anything(a)).anat;
    return out;
  },
  // Something new on its hide.
  (a, r) => {
    const p = r.pick(GROWN.filter((q) => q.block === "detail" || q.block === "feeler"));
    const got = applyEdit(a, { op: "add", preset: p.key }, anything(a));
    return got.ok ? got.anat : null;
  },
  // Something on its hide lost.
  (a, r) => {
    const all = /** @type {const} */ (["detail", "feeler"]).flatMap((kind) => slotsOf(a, kind).map((slot) => ({ kind, slot })));
    return all.length ? applyEdit(a, { op: "remove", ...r.pick(all) }, anything(a)).anat : null;
  },
  // Another mouth, and so another living.
  (a, r) => {
    const slot = faceMouth(a);
    const now = partKey("mouth", readSlot(a, "mouth", slot));
    const p = r.pick(KINDS.filter((q) => q.block === "mouth" && q.key !== now));
    return applyEdit(a, { op: "preset", kind: "mouth", slot, preset: p.key }, { ...anything(a), variants: VARIANTS }).anat;
  },
  // Keener or duller eyes.
  (a, r) => {
    const eyes = slotsOf(a, "eye");
    if (!eyes.length) return null;
    const by = r.pick([-1, 1]) * r.range(0.12, 0.25);
    const out = new Float32Array(a);
    for (const s of eyes) out[A.eye(s).size] = clamp01(a[A.eye(s).size] + by);
    return out;
  },
]);

/**
 * The first of a daughter line: its mother's body with one real change, other colours to be told by, and appetites that
 * follow its mouth. Null when chance gave it nothing that could live.
 * @param {Founder} mother @param {Rng} rng its own stream
 * @returns {Founder | null}
 */
export function daughterOf(mother, rng) {
  for (let k = 0; k < 6; k++) {
    const r = rng.fork(`try${k}`);
    const changed = r.pick(CHANGES)(mother.anatomy, r);
    if (!changed) continue;
    const anatomy = finishEdit(changed);
    for (const i of [A.paint.baseHue, A.paint.coatHue]) anatomy[i] = unit(anatomy[i] + r.pick([-1, 1]) * r.range(0.06, 0.16));
    // Now and then its hide, pattern or horn differ too, on a stream of their own.
    const look = r.fork("look");
    if (look.chance(0.4)) {
      const [gene, list] = look.pick(/** @type {const} */ ([["hide", HIDES], ["marking", MARKINGS], ["hard", HARDS]]));
      anatomy[A.look[gene]] = lookValue(look.int(0, list.length));
    }
    const body = develop(anatomy);
    if (!canLive(body) || countPresent(anatomy, "mouth") < 1) continue;
    const genome = new Float32Array(mother.genome);
    // It hankers after what its mouth is for, as every founder does.
    const { diet } = body.physiology;
    const was = develop(mother.anatomy).physiology.diet;
    const lean = (/** @type {{ meat: number, plant: number }} */ d) => d.meat / (d.meat + d.plant);
    genome[G.diet] = clamp01(genome[G.diet] + (lean(diet) - lean(was)) * 1.5);
    const style = mother.style ?? 0;
    return { genome, anatomy, style: r.chance(0.5) ? style - (style % STYLES) + r.int(0, STYLES) : style };
  }
  return null;
}
