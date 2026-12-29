// @ts-check
// Whom a person courts, and what comes of it (the user, 2026-12-22): ready creatures of their own kind answer a call and
// wait to be chosen, they differ as individuals do, and the young the pair really made can be looked over at the nest and one
// of them played. At the nest a person may also give their whole line a new body (the user, 2026-12-24; creature-species.js).
//
// What is told of a creature comes from its own body, grown in a store of its own that no tick reads.

import { GENE_COUNT } from "../genome.js";
import { countPresent } from "../anatomy/edit.js";
import { ANATOMY_LENGTH } from "../anatomy/genes.js";
import { Rng } from "../rng.js";
import { CreatureStore } from "./creature-agents.js";
import { speciesSession } from "./creature-species.js";
import { COMES_WITH, lineOf, mindOf } from "./creature-steps.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */
/** @typedef {import("./creature-founders.js").Founder} Founder */
/** @typedef {{ mother: Founder, father: Founder, eggs: number[], sprouted?: string }} Pair the parents as they were, the ids of their eggs, and the kind of part the brood has the makings of */

/** How near a chosen mate must be, edge to edge, metres. */
export const COURT_WITHIN = 1.2;

/** Whether a person's creature could have young with another now. @param {CreatureStage} s @param {number} i @param {number} j */
export function canCourt(s, i, j) {
  const A = s.agents;
  return j !== i && !!A.alive[j] && A.sameKind(i, j) && s.isReady(i) && s.isReady(j);
}

/** Mate with one of one's own kind close by. @param {CreatureStage} s @param {number} i @param {number} id whom @returns {boolean} */
export function court(s, i, id) {
  const A = s.agents;
  const j = s.slotOf(id);
  if (j < 0 || !canCourt(s, i, j)) return false;
  if (Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) > A.radius[i] + A.radius[j] + COURT_WITHIN) return false;
  s.breed(i, j);
  return true;
}

/** Remember a person's pair and what it conceived. @param {CreatureStage} s @param {number} i @param {number} j */
export function rememberPair(s, i, j) {
  const A = s.agents;
  const E = s.nests.eggs;
  const copy = (/** @type {number} */ k) => ({ genome: new Float32Array(A.genomeOf(k)), anatomy: new Float32Array(A.anatomyOf(k)), style: A.style[k] });
  /** @type {number[]} */
  const eggs = [];
  for (let e = 0; e < E.capacity; e++) if (E.id[e] && E.carrier[e] === A.id[i]) eggs.push(E.id[e]);
  return /** @type {Pair} */ ({ mother: copy(i), father: copy(j), eggs });
}

// ---- What they are like ----

/** One store for looking bodies over; its slot 0 is used and freed each time. */
const looking = new CreatureStore(1);

/** What a grown creature of these genes would be. @param {Founder} f */
export function traitsOf(f) {
  const i = looking.spawn({ ...f, x: 0, y: 0, heading: 0, lineage: 0, growth: 1 });
  const t = {
    mass: looking.adultMass[i], walk: looking.walk[i], sprint: looking.sprint[i], sight: looking.sight[i], bite: looking.damage[i], hide: looking.defence[i],
    plant: looking.plant[i], meat: looking.meat[i], upkeep: looking.upkeep[i] / looking.adultMass[i] ** 0.75, social: looking.social[i], wits: looking.wits[i],
    legs: countPresent(f.anatomy, "app"), eyes: countPresent(f.anatomy, "eye"), mouths: countPresent(f.anatomy, "mouth"),
  };
  looking.kill(i);
  return t;
}
/** @typedef {ReturnType<typeof traitsOf>} Traits */

/** Each trait: more of it in words, less of it, and how big a share of difference can be noticed; `good` is 1 where more serves it, -1 where less does. */
const WORDS = /** @type {const} */ ([
  ["mass", "bigger", "smaller", 0.05, 0], ["walk", "faster", "slower", 0.03, 1], ["sprint", "runs faster", "runs slower", 0.03, 1],
  ["sight", "sees further", "sees less far", 0.04, 1], ["bite", "bites harder", "bites softer", 0.05, 1], ["hide", "tougher hide", "softer hide", 0.05, 1],
  ["plant", "better at plants", "worse at plants", 0.05, 1], ["meat", "better at meat", "worse at meat", 0.05, 1], ["upkeep", "needs more food", "needs less food", 0.03, -1],
  ["social", "keeps closer company", "keeps more to itself", 0.08, 0], ["wits", "quicker wits", "slower wits", 0.08, 1],
]);
const PARTS = /** @type {const} */ ([["legs", "pair of limbs"], ["eyes", "pair of eyes"], ["mouths", "mouth"]]);

/**
 * How one creature differs from another, the most telling first.
 * @param {Traits} it
 * @param {Traits} than
 * @param {number} [most]
 * @returns {{ text: string, good: number }[]} `good` is 1 for the better, -1 for the worse, 0 for neither
 */
export function differences(it, than, most = 4) {
  /** @type {{ text: string, good: number, much: number }[]} */
  const out = [];
  for (const [key, name] of PARTS) {
    const n = it[key] - than[key];
    if (n) out.push({ text: `${n > 0 ? "one more" : "one less"} ${name}`, good: 0, much: 99 });
  }
  for (const [key, more, less, notice, good] of WORDS) {
    const [a, b] = [it[key], than[key]];
    // A share of what the other has, but of something at least: near nothing, any change would be a large one.
    const by = (a - b) / Math.max(Math.abs(b), 0.15);
    if (Math.abs(by) < notice) continue;
    // Running goes with walking: said only where it differs by itself.
    if (key === "sprint" && Math.abs(it.sprint / than.sprint - it.walk / than.walk) < 0.03) continue;
    out.push({ text: `${by > 0 ? more : less} ${Math.min(99, Math.round(Math.abs(by) * 100))}%`, good: good * Math.sign(by), much: Math.abs(by) / notice });
  }
  return out.sort((a, b) => b.much - a.much).slice(0, most).map(({ text, good }) => ({ text, good }));
}

// ---- The brood ----

/** The slot of an egg still whole, or -1. @param {CreatureStage} s @param {number} id */
export function eggSlot(s, id) {
  const E = s.nests.eggs;
  for (let e = 0; e < E.capacity; e++) if (id && E.id[e] === id) return e;
  return -1;
}

/** The genes in an egg. @param {CreatureStage} s @param {number} e @returns {Founder} */
export function inEgg(s, e) {
  const E = s.nests.eggs;
  return { genome: E.genomes.slice(e * GENE_COUNT, (e + 1) * GENE_COUNT), anatomy: E.anatomies.slice(e * ANATOMY_LENGTH, (e + 1) * ANATOMY_LENGTH), style: E.style[e] };
}

/**
 * The editor's rules for the new body a person may give their line at this mating (creature-species.js). The brood was born
 * with the makings of one kind of part the line did not have: that is known from now on, whatever is done with it.
 * @param {CreatureStage} s @param {Pair} pair
 */
export function openRedesign(s, pair) {
  // The young are the generations to come: they have the wits the line's life so far has won it.
  const line = lineOf(s);
  const mind = mindOf((line?.wits ?? 0) + s.lived.favours().wits);
  if (pair.sprouted === undefined) pair.sprouted = s.known.sprout(pair.mother.anatomy, new Rng(`${s.seed}/brood`).fork(`egg${pair.eggs[0] ?? 0}`), mind);
  for (let k = 0; k <= mind; k++) for (const part of COMES_WITH[k] ?? []) s.known.parts.add(part);
  return { session: speciesSession(pair.mother.anatomy, s.known.parts, mind), sprouted: pair.sprouted };
}

/**
 * A person goes on as the young in an egg; the body they had lives on by its own wits. When it hatches their whole line has
 * the new body, if they shaped one.
 * @param {CreatureStage} s @param {number} egg its id @param {{ from: Float32Array, to: Float32Array } | null} [design]
 * @returns {boolean}
 */
export function goOnAs(s, egg, design = null) {
  const i = s.slotOf(s.playerId);
  if (i < 0 || eggSlot(s, egg) < 0) return false;
  s.kin.remember(s, i);
  s.lived.goOn(s.agents.lineage[i]);
  if (design) s.design = { line: s.agents.lineage[i], ...design };
  s.kin.egg = egg;
  s.playerId = 0;
  s.agents.nextThought[i] = 0;
  return true;
}
