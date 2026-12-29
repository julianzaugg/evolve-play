// @ts-check
// Agreements between two species: what each pact asks of both, when a people gives its word and what would move
// it to, when it has had enough of a war, and the standing routes that freighters fly. Everything is plain data
// kept in the record of the two (ties.js), so a snapshot needs nothing more. What is done with it in the stage
// is in src/core/stages/space-pacts.js and space-routes.js. See docs/design/space-contact.md. Pure.

import { EMPIRES } from "./empires.js";
import { relationOf } from "../people/deeds.js";
import { FULL, PLAIN } from "./speech.js";

/** @typedef {import("./empires.js").Empire} Empire */
/** @typedef {import("./ties.js").Tie} Tie */
/** @typedef {import("./ties.js").View} View */
/** @typedef {import("./goods.js").GoodKey} GoodKey */
/** @typedef {import("../people/deeds.js").Deed} Deed */
/** @typedef {"peace" | "borders" | "harbours"} PactKind */
/** @typedef {{ star: number, world: number }} Place */

/**
 * @typedef {object} Pact
 * @property {PactKind} kind
 * @property {number} since space time it was agreed
 * @property {{ ours: number, theirs: number }} from how each stood to the other then
 * @property {number} ends space time it runs out, once either has given notice; 0 while it stands
 * @property {boolean} byThem whether the notice is theirs, the higher number's
 */

/**
 * A standing swap of one good each way. As in every record of two, `mine` is the lower number's: the player's. Two freighters fly it, one from either end, and pass each other midway:
 * so each leg brings one load to both.
 * @typedef {object} Route
 * @property {Place} mine
 * @property {Place} theirs
 * @property {GoodKey} sends what the lower number gives
 * @property {GoodKey} brings what the higher gives
 * @property {number} since space time it was set up
 * @property {number} seconds a leg takes
 * @property {boolean} sailing whether the freighters are under way, a load aboard each
 * @property {number} t 0..1 of the leg
 * @property {number} legs flown so far
 * @property {number} idle seconds until a lost freighter has been replaced
 * @property {number} full seconds the higher's stores have had no room for what the lower sends
 * @property {boolean} held stopped by raiders, at the player's end
 * @property {string} why what the freighters wait for in port, to the player; empty while they fly
 */

/**
 * @type {Readonly<Record<PactKind, { label: string, owes: string, known: number, needs: number, sways: number }>>}
 *   `known` understanding it takes; `needs` the relation it takes of a middling species, and `sways` how much more
 *   of it the most sociable want than the least: herds do not see the point of a border
 */
export const PACTS = Object.freeze({
  peace: { label: "Peace", owes: "No attacks and no raids, by either", known: PLAIN, needs: 0, sways: 0 },
  borders: { label: "Borders", owes: `Neither settles within ${EMPIRES.reach} light years of the other's worlds`, known: FULL, needs: 0, sways: 20 },
  harbours: { label: "Open harbours", owes: "Energy and repairs at each other's cities, and a trade route", known: FULL, needs: 25, sways: -20 },
});
export const PACT_KINDS = /** @type {readonly PactKind[]} */ (Object.freeze(Object.keys(PACTS)));

export const PACT = Object.freeze({
  /** Seconds between giving notice and the end of a pact. */
  notice: 60,
  /** Seconds after one has ended or been broken before they give their word again. */
  wary: 600,
  /** How far news of a broken word travels, light years: every people of six seeds has somebody within it. */
  heard: 150,
  /** How far short of the relation it takes they can still be paid to agree. */
  short: 25,
  /** What a point of relation too few costs at the table. */
  point: 0.6,
  /** How far they must have cooled since they agreed, and to what, before they think of leaving a pact. */
  cools: 15,
  below: -10,
  /** Seconds between two times they think of it, and the temper from which they break it instead of giving notice. */
  thinks: 30,
  quick: 0.5,
});

export const PEACE = Object.freeze({
  /** Seconds of war until a middling species has had its fill of it once over, and the most it can have had. */
  tires: 600,
  most: 2,
  /** What a fill is worth against the grudge, and what the grudge is made of. */
  fill: 18,
  grudge: 4,
  temper: 6,
  point: 0.2,
  /** What each blow in it adds to their weariness: a city lost, a raider lost; and what a good raid takes off. */
  city: 0.35,
  raider: 0.05,
  spoils: 0.15,
  /** The relation a peace leaves behind at the least: cross, but a slight thing short of war. */
  leaves: -28,
  /** Seconds between two times they ask for it. */
  sues: 240,
});

export const ROUTE = Object.freeze({
  /** Seconds in port, and for each light year. */
  port: 20,
  perLy: 1,
  /** Colony ships' worth of building it takes. */
  ships: 1,
  /** Seconds to replace a freighter lost to raiders. */
  rebuilds: 45,
  /** Seconds a load of the player's may wait outside full stores before they call the route off: they make their own now. */
  sated: 240,
  /** How likely an empire that raids goes for freighters rather than a colony. */
  tempts: 0.5,
});

/** What a pledge is worth to them at most, and the most it can cost to move them to one. */
const GLAD = 10;
const LOATH = 30;

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The pact of a kind that stands between two, or null. @param {Tie} tie @param {PactKind} kind */
export const pactOf = (tie, kind) => tie.pacts.find((p) => p.kind === kind) ?? null;

/** How much less their word is worth to those who have seen one broken or ended: points of relation a new pact takes more. @param {readonly Deed[]} deeds */
export const doubt = (deeds) => deeds.reduce((a, d) => a + (d.kind === "broke" || d.kind === "brokeOther" || d.kind === "ended" ? 0.5 * Math.abs(d.worth) : 0), 0);

/** The relation a people wants before it agrees to a pact with somebody. @param {Empire} e @param {View} view how it holds them @param {PactKind} kind */
export const needed = (e, view, kind) => PACTS[kind].needs + PACTS[kind].sways * (e.manner.social - 0.5) + doubt(view.deeds);

/** Time in a war wears a people out, hunters the slowest. @param {Empire} e @param {View} view of the enemy @param {number} dt seconds */
export function tire(e, view, dt) {
  view.weary = clamp(view.weary + (dt / PEACE.tires) * (1.3 - 0.6 * e.manner.fierce), 0, PEACE.most);
}

/** A blow in a war, or a success in it. @param {Tie} tie @param {View} view one side's @param {number} by of a fill */
export function batter(tie, view, by) {
  if (tie.war) view.weary = clamp(view.weary + by, 0, PEACE.most);
}

/**
 * What a pact would be worth to them: above nothing they would gladly agree, below it is what they would have to be
 * given. In a war that is their weariness against their grudge; in peace, what is missing in the relation.
 * @param {Empire} e
 * @param {View} view how they hold whoever it would be with
 * @param {PactKind} kind
 * @param {number} [relation] -100..100
 */
export function pledgeWorth(e, view, kind, relation = relationOf(view.deeds)) {
  if (kind === "peace") return clamp(PEACE.fill * view.weary - PEACE.grudge - PEACE.temper * e.aggression - PEACE.point * Math.max(0, -40 - relation), -LOATH, GLAD);
  const over = relation - needed(e, view, kind);
  if (over < 0) return over * PACT.point;
  return kind === "borders" ? 6 * (1 - e.manner.social) : 5 * e.manner.social;
}

/**
 * Why they would not hear of a pact at any price, or nothing.
 * @param {Empire} e
 * @param {Tie} tie
 * @param {View} view their side of it
 * @param {PactKind} kind
 * @param {number} time seconds
 */
export function refusal(e, tie, view, kind, time) {
  if (tie.known < PACTS[kind].known) return "You do not understand each other well enough yet";
  if (kind === "peace") return "";
  if (time < view.wary) return "They will not give their word again so soon";
  if (relationOf(view.deeds) < needed(e, view, kind) - PACT.short) return "They do not trust you enough";
  return "";
}

/** Whether somebody has cooled so far since they agreed that they want out of a pact. @param {Pact} p @param {number} from how they stood then @param {number} relation */
export const soured = (p, from, relation) => !p.ends && relation < PACT.below && relation <= from - PACT.cools;

/** Seconds a freighter is under way. @param {number} distance light years */
export const legTime = (distance) => ROUTE.port + ROUTE.perLy * distance;

/**
 * What a route would be worth to them: what a load of the one good does for them against what they miss of the
 * other, and the coming and going itself, which the sociable like.
 * @param {number} gain of the load they get
 * @param {number} loss of the load they send
 * @param {number} share from `asks` in barter.js
 * @param {import("./manner.js").Manner} m
 */
export const routeWorth = (gain, loss, share, m) => clamp(0.8 * (gain - loss * share) + 4 * (m.social - 0.4), -LOATH, GLAD);
