// @ts-check
// How a line comes by degrees to a mind and hands for tools (the user, 2026-12-29: "a more tiered approach to the evolving").
//
// Six steps: instinct, memory, company, hands, tools, tribe. A step is never bought or filled up like a bar. It is read from
// what the line is: its wits, its sociality, and whether its body can grasp. Those move by selection. When a person goes on
// as one of their young, many generations go by for the line, and what it lived by in that time is what was selected: a life
// of hunters slipped, new food found and tools used favours the quick-witted; one of company and care the sociable. Living by
// nothing in particular moves neither much. Wits cost upkeep, as every gene does.
//
// Each step opens parts of the body too: a simple line grows simple parts, and hands wait for the wits to work them.

import { G } from "../genome.js";
import { clamp01 } from "../anatomy/genes.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

/** The wits each step asks for. */
export const THRESHOLDS = Object.freeze([0, 0.27, 0.38, 0.49, 0.6, 0.7]);
/** The sociality company and a tribe ask for. */
const SOCIAL = Object.freeze({ company: 0.35, tribe: 0.5 });

/**
 * @typedef {object} Step
 * @property {string} key
 * @property {string} name
 * @property {string} gives what it brings, for a person
 */
/** @type {readonly Step[]} */
export const STEPS = Object.freeze([
  { key: "instinct", name: "Instinct", gives: "Eat, run and hide" },
  { key: "memory", name: "Memory", gives: "The map keeps the food you have found" },
  { key: "company", name: "Company", gives: "More of your kind come along with you" },
  { key: "hands", name: "Hands", gives: "Take up sticks and stones" },
  { key: "tools", name: "Tools", gives: "Knock down fruit, crack bones, throw stones" },
  { key: "tribe", name: "Tribe", gives: "The tribal stage is still being built" },
]);

/** Uses of tools, over all of a line's lives, before it can be said to live by them. */
export const TOOL_USES = 5;

/**
 * What a line is, as the steps ask it.
 * @typedef {{ wits: number, social: number, grasps: boolean, uses: number }} Line
 */
/** What a step still asks for. @typedef {{ key: string, text: string, now: number, need: number, met: boolean }} Need */

const percent = (/** @type {number} */ v) => Math.round(v * 100);

/** What each step asks. @param {number} step @param {Line} line @returns {Need[]} */
export function needsOf(step, line) {
  const wits = { key: "wits", text: `Quicker wits: ${percent(line.wits)} of ${percent(THRESHOLDS[step])}`, now: line.wits, need: THRESHOLDS[step], met: line.wits >= THRESHOLDS[step] };
  const social = (/** @type {number} */ need) => ({ key: "social", text: `Closer company: ${percent(line.social)} of ${percent(need)}`, now: line.social, need, met: line.social >= need });
  const hands = { key: "grasps", text: "A limb that grasps: a hand, a claw or a tentacle", now: line.grasps ? 1 : 0, need: 1, met: line.grasps };
  if (step <= 0) return [];
  if (step === 1) return [wits];
  if (step === 2) return [wits, social(SOCIAL.company)];
  if (step === 3) return [wits, hands];
  if (step === 4) return [wits, { key: "uses", text: `Use sticks and stones: ${Math.min(line.uses, TOOL_USES)} of ${TOOL_USES} times`, now: line.uses, need: TOOL_USES, met: line.uses >= TOOL_USES }];
  return [wits, social(SOCIAL.tribe), hands];
}

/** The step a line stands on: the last whose needs, and those of all before it, are met. @param {Line} line */
export function stepOf(line) {
  let at = 0;
  while (at + 1 < STEPS.length && needsOf(at + 1, line).every((n) => n.met)) at++;
  return at;
}

/** How far a line's wits have come, whatever else it wants: which parts it may grow. @param {number} wits */
export function mindOf(wits) {
  let at = 0;
  while (at + 1 < THRESHOLDS.length && wits >= THRESHOLDS[at + 1]) at++;
  return at;
}

/** How many of the wits' steps a kind of part waits for, by its key (`KINDS` of creature-species.js); 0 for those not named. */
export const PART_STEP = Object.freeze(/** @type {Record<string, number>} */ ({
  clawedLeg: 1, clovenLeg: 1, horn: 1, plates: 1, hookBeak: 1, feelerTentacle: 1,
  curvedHorn: 2, ramHorn: 2, antlers: 2, stubWing: 2, featherFan: 2, insectWing: 2, whipTentacle: 2,
  grasper: 3, coilTentacle: 3, suckerTentacle: 3, clubTentacle: 3, batWing: 3, foldedWing: 3,
}));
/** The kinds that a line whose wits have come so far finds it has the makings of, whomever it has met: no line may be kept from hands by whom it lives beside. */
export const COMES_WITH = Object.freeze(/** @type {Record<number, readonly string[]>} */ ({ 3: Object.freeze(["grasper"]) }));

// ---- What a life is lived by ----

/**
 * The things a life is remembered for: what each does for the wits and the sociality of those who come after, each time, and
 * how many times it counts in one life.
 * @type {Readonly<Record<string, { text: string, wits: number, social: number, most: number }>>}
 */
export const DEEDS = Object.freeze({
  fruit: { text: "Found fruit to live on", wits: 0.006, social: 0, most: 4 },
  escaped: { text: "Got away from hunters", wits: 0.02, social: 0, most: 3 },
  hunted: { text: "Brought down prey", wits: 0.015, social: 0, most: 3 },
  met: { text: "Met other kinds", wits: 0.01, social: 0, most: 3 },
  held: { text: "Took hold of things", wits: 0.015, social: 0, most: 2 },
  used: { text: "Used sticks and stones", wits: 0.02, social: 0, most: 4 },
  drove: { text: "Drove others off", wits: 0.01, social: 0.01, most: 2 },
  company: { text: "Kept company", wits: 0.004, social: 0.025, most: 3 },
  led: { text: "Led your kind", wits: 0.01, social: 0.02, most: 2 },
  fed: { text: "Fed the young", wits: 0.004, social: 0.03, most: 2 },
});
/** What comes of a whole generation's selection at least, and at most. */
const DRIFT = 0.02;
const MOST = 0.115;

/** What a person's line has lived by since its last new generation, and in all. */
export class Lived {
  constructor() {
    /** @type {Record<string, number>} */
    this.deeds = {};
    /** Uses of tools in all the line's lives. */
    this.uses = 0;
    /** The most a line has stood on, so that a step gained is told once. */
    this.step = -1;
    /** What is selected when the young one goes on: set as a person leaves the parent. @type {{ line: number, wits: number, social: number } | null} */
    this.due = null;
  }

  /** @param {string} deed a key of DEEDS @returns {boolean} whether it still counts in this life */
  add(deed) {
    if (deed === "used") this.uses++;
    this.deeds[deed] = (this.deeds[deed] ?? 0) + 1;
    return this.deeds[deed] <= DEEDS[deed].most;
  }

  /** How much the generations to come will gain by it. */
  favours() {
    let [wits, social] = [DRIFT, DRIFT / 2];
    for (const [k, n] of Object.entries(this.deeds)) {
      const d = DEEDS[k];
      wits += d.wits * Math.min(d.most, n);
      social += d.social * Math.min(d.most, n);
    }
    return { wits: Math.min(MOST, wits), social: Math.min(MOST, social) };
  }

  /** Many generations go by for a line: it moves by what it lived by. @param {number} line */
  goOn(line) {
    this.due = { line, ...this.favours() };
    this.deeds = {};
  }
}

/** The selection of those generations, done to all of the line, the living and those in eggs. @param {CreatureStage} s */
export function select(s) {
  const { due } = s.lived;
  if (!due) return;
  s.lived.due = null;
  const { agents: A, nests: { eggs: E } } = s;
  const move = (/** @type {Float32Array} */ g) => {
    g[G.intellect] = clamp01(g[G.intellect] + due.wits);
    g[G.sociality] = clamp01(g[G.sociality] + due.social);
  };
  for (let i = 0; i < A.highWater; i++) {
    if (!A.alive[i] || A.lineage[i] !== due.line) continue;
    move(A.genomeOf(i));
    A.cache(i);
    A.rescale(i);
  }
  const n = E.genomes.length / E.capacity;
  for (let e = 0; e < E.capacity; e++) if (E.id[e] && E.lineage[e] === due.line) move(E.genomes.subarray(e * n, (e + 1) * n));
}

/** What a person's line is now: the mean of its living, so that one dull heir does not undo it. @param {CreatureStage} s @returns {Line | null} */
export function lineOf(s) {
  const A = s.agents;
  const me = s.slotOf(s.playerId);
  if (me < 0) return null;
  let [n, wits, social] = [0, 0, 0];
  for (let i = 0; i < A.highWater; i++) {
    if (!A.alive[i] || A.lineage[i] !== A.lineage[me]) continue;
    n++;
    wits += A.wits[i];
    social += A.social[i];
  }
  return { wits: wits / n, social: social / n, grasps: A.handy[me] === 1, uses: s.lived.uses };
}
