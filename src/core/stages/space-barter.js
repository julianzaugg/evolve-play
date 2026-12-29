// @ts-check
// Swapping things with another species in the Space stage: what each side could put on the table, how they
// take an offer, and carrying a deal out. What things are worth to them is in src/core/space/barter.js; they
// value and spend goods by the same rules as the player. See docs/design/space-contact.md, "Barter".

import { relationOf } from "../people/deeds.js";
import { answer, asks, moved, shipWorth, wants, WORD_WORTH } from "../space/barter.js";
import { atTable, struck, weighed } from "../space/contact-lines.js";
import { EMPIRES } from "../space/empires.js";
import { starDistance } from "../space/galaxy.js";
import { agreed, freely, peaceFirst, terms } from "../space/pact-lines.js";
import { ROUTE } from "../space/pacts.js";
import { ofYou, withYou } from "../space/ties.js";
import { GOOD_KEYS, GOODS, loadsOf, makes, STORE_MOST } from "../space/goods.js";
import { PLAIN } from "../space/speech.js";
import { call, canSpeak, HANDFUL, hear, learn, prospects, release, taste } from "./space-contact.js";
import { judge } from "./space-empires.js";
import { promises, sign } from "./space-pacts.js";
import { SPACE } from "./space.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/biota.js").Species} Species */
/** @typedef {import("../space/goods.js").GoodKey} GoodKey */
/** @typedef {import("./space-contact.js").Heard} Heard */

/**
 * Something that could be put on the table.
 * @typedef {object} Ware
 * @property {string} key `good:antimatter`, `life:<species>`, `ship`, `word:<empire>`, `pact:<kind>` or `route:<good>`
 * @property {"good" | "life" | "ship" | "word" | "pact" | "route"} kind
 * @property {string} label
 * @property {string} hint what it is to them, in words
 * @property {string} why empty, or why it cannot be put down
 * @property {number} most how many of it there are to put down
 * @property {string} role of a living thing, else empty
 */

/** What lies on the table: how many of each ware, by its key. @typedef {{ give: Record<string, number>, ask: Record<string, number> }} Offer */

/** @returns {Offer} */
export const emptyOffer = () => ({ give: {}, ask: {} });

/** The relation from which they will speak for one to somebody else. */
export const VOUCHES = 10;
/** How near another people must live to be known to them, light years. */
const KNOWS_WITHIN = 90;
/** Seconds until they settle once they are given a colony ship. */
const SETS_OUT = 5;
/** What lifting a handful takes from a line, as with the player's beam. */
const THINS = 0.004;

const spreads = (/** @type {Empire} */ e) => e.worlds.length < EMPIRES.most;
/** @param {SpaceStage} stage @param {Empire} e @param {GoodKey} good */
export const want = (stage, e, good) => wants(e, good, spreads(e), makes(stage.galaxy, e.worlds, good));

/** The peoples an empire could introduce one to. @param {SpaceStage} stage @param {Empire} e */
function friends(stage, e) {
  return stage.empires.filter((o) => o !== e && !withYou(o).met && !withYou(o).war && withYou(o).known < PLAIN && o.worlds.some((w) => e.worlds.some((v) => starDistance(stage.galaxy, w.star, v.star) <= KNOWS_WITHIN)));
}

/** The lines native to their home that they could spare some of; never their own kind. @param {SpaceStage} stage @param {Empire} e */
const natives = (stage, e) => stage.worldAt(e.home.star, e.home.world).lines.filter((l) => !l.founders && l.pop > 0.1 && l.species.id !== e.species);

/** What a handful of a species of theirs is to them: plant eaters part with animals least gladly. @param {Empire} e @param {Pick<Species, "role">} s */
export const missed = (e, s) => (s.role === "plant" ? 3 : 4 * (1.7 - e.manner.fierce));

/** Whether it is a creature of theirs that was taken, not given, which those who hate that will not deal in. @param {SpaceStage} stage @param {Empire} e @param {import("./space.js").Cargo} c */
const stolen = (stage, e, { species, fair }) => !fair && species.role !== "plant" && e.manner.fierce < 0.5 && prospects(stage, e, species).fare === "theirs";

/** @param {number} worth of one to them @param {readonly [string, string, string, string]} words from dear to worthless */
const inWords = (worth, words) => words[worth >= 7 ? 0 : worth >= 4 ? 1 : worth >= 1 ? 2 : 3];
const WANTED = /** @type {const} */ (["They want it badly", "They could use it", "They have little use for it", "Worth nothing to them"]);
/** How they stand to a promise they would have to be paid for. */
const LOTH = /** @type {const} */ (["but only for a great deal", "for something good", "for a little", "for next to nothing"]);
const SPARED = /** @type {const} */ (["and hold on to it", "and want a good deal for it", "and can spare it", "more than they need"]);

/**
 * What each side could put on the table now.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @returns {{ give: Ware[], ask: Ware[] }}
 */
export function wares(stage, e) {
  /** @type {Ware[]} */
  const give = [];
  /** @type {Ware[]} */
  const ask = [];
  for (const good of GOOD_KEYS) {
    const { label } = GOODS[good];
    const [mine, theirs] = [loadsOf(stage.store, good), loadsOf(e.store, good)];
    const w = want(stage, e, good);
    const room = Math.floor(STORE_MOST - e.store[good]);
    give.push({ key: `good:${good}`, kind: "good", label, role: "", hint: inWords(moved(w, e.store[good], 1), WANTED), why: !mine ? "You have none" : room < 1 ? "Their stores are full" : "", most: Math.min(mine, room) });
    const space = Math.floor(STORE_MOST - stage.store[good]);
    ask.push({ key: `good:${good}`, kind: "good", label, role: "", hint: `They have ${theirs}, ${inWords(-moved(w, e.store[good], -1), SPARED)}`, why: !theirs ? "They have none" : space < 1 ? "Your stores are full" : "", most: Math.min(theirs, space) });
  }
  give.push({ key: "ship", kind: "ship", label: "Colony ship", role: "", hint: spreads(e) ? "They would settle another world at once" : "They hold as many worlds as they can", why: stage.ships < 1 ? "None is ready" : "", most: 1 });
  ask.push({ key: "ship", kind: "ship", label: "Colony ship", role: "", hint: "Their yards would start again from nothing", why: e.next > EMPIRES.every ? "They have none to spare" : stage.ships >= SPACE.maxShips ? "Your yards are full" : "", most: 1 });
  for (const c of stage.ship.cargo) give.push({ key: `life:${c.species.id}`, kind: "life", label: c.species.name, role: c.species.role, hint: inWords(lifeWorth(stage, e, c.species, Math.min(HANDFUL, c.count)), WANTED), why: "", most: 1 });
  for (const l of natives(stage, e)) ask.push({ key: `life:${l.species.id}`, kind: "life", label: l.species.name, role: l.species.role, hint: `${HANDFUL}, from their home`, why: "", most: 1 });
  for (const o of friends(stage, e)) ask.push({ key: `word:${o.id}`, kind: "word", label: `A word to the ${o.name}`, role: "", hint: "They would call you, and you would half understand them", why: relationOf(ofYou(e).deeds) < VOUCHES ? "They speak only for friends" : "", most: 1 });
  // A promise lies on the side of whoever has to be moved to it.
  for (const p of promises(stage, e)) {
    if (p.kept) continue;
    const kind = p.kind === "route" ? "route" : "pact";
    const glad = p.worth >= 0;
    (glad ? give : ask)[withYou(e).war ? "unshift" : "push"]({ key: p.key, kind, label: p.kind === "peace" ? "An end to the war" : kind === "route" ? `Route: ${p.label.toLowerCase()}` : p.label, role: "", hint: glad ? (p.worth >= 1 ? "They want it, and would give something" : "They would agree") : `They would agree ${inWords(-p.worth, LOTH)}`, why: p.why, most: 1 });
  }
  return { give, ask };
}

/** Whether a thing on the table is a promise. @param {string} key */
const isPromise = (key) => key.startsWith("pact:") || key.startsWith("route:");
/** What the promises laid on one side are worth to them. @param {SpaceStage} stage @param {Empire} e @param {Record<string, number>} side */
const pledged = (stage, e, side) => {
  let sum = 0;
  if (laid(side).some(([k]) => isPromise(k))) for (const p of promises(stage, e)) if (side[p.key] > 0) sum += p.worth;
  return sum;
};

/** What a handful of living things is worth to them. @param {SpaceStage} stage @param {Empire} e @param {Species} species @param {number} n */
function lifeWorth(stage, e, species, n) {
  const { fare, worth } = prospects(stage, e, species);
  // At the table only what they can use counts; what would die with them is no payment.
  return fare === "good" || fare === "some" ? worth * taste(e, species, n) : 0;
}

/** @param {string} key @returns {[string, string]} its kind, and what it is of */
const parts = (key) => {
  const at = key.indexOf(":");
  return at < 0 ? [key, ""] : [key.slice(0, at), key.slice(at + 1)];
};
/** Keys on one side with something in them. @param {Record<string, number>} side */
const laid = (side) => Object.entries(side).filter(([, n]) => n > 0);

/**
 * How they take an offer.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {Offer} offer
 * @returns {{ lean: number, takes: boolean, over: number, heard: Heard }}
 */
export function weigh(stage, e, offer) {
  let gain = pledged(stage, e, offer.give);
  let loss = -pledged(stage, e, offer.ask);
  let sour = "";
  for (const [key, n] of laid(offer.give)) {
    const [kind, of] = parts(key);
    if (isPromise(key)) continue;
    if (kind === "good") gain += moved(want(stage, e, /** @type {GoodKey} */ (of)), e.store[/** @type {GoodKey} */ (of)], n);
    // A second ship finds their yards with nothing left to wait for.
    else if (kind === "ship") gain += shipWorth(e.next / (EMPIRES.every * 0.5), spreads(e));
    else {
      const slot = stage.ship.cargo.find((c) => c.species.id === of);
      if (!slot) continue;
      if (stolen(stage, e, slot)) sour = slot.species.name;
      gain += lifeWorth(stage, e, slot.species, Math.min(HANDFUL, slot.count));
    }
  }
  for (const [key, n] of laid(offer.ask)) {
    const [kind, of] = parts(key);
    if (kind === "good") loss -= moved(want(stage, e, /** @type {GoodKey} */ (of)), e.store[/** @type {GoodKey} */ (of)], -n);
    else if (kind === "ship") loss += Math.max(4, shipWorth(1, spreads(e)));
    else if (kind === "word") loss += WORD_WORTH;
    else if (!isPromise(key)) {
      const line = natives(stage, e).find((l) => l.species.id === of);
      if (line) loss += missed(e, line.species);
    }
  }
  if (sour) return { lean: -1, takes: false, over: 0, heard: hear(stage, e, weighed(e, "sour", sour)) };
  const peace = withYou(e).war ? promises(stage, e)[0] : null;
  const all = [...laid(offer.give), ...laid(offer.ask)].map(([k]) => k);
  if (!all.length) return { lean: 0, takes: false, over: 0, heard: hear(stage, e, peace ? terms(e, peace.worth) : atTable(e, lack(stage, e))) };
  // A gift may be made in a war; to swap, the war must end.
  if (peace && laid(offer.ask).length && !all.includes(peace.key)) return { lean: -0.4, takes: false, over: 0, heard: hear(stage, e, peaceFirst(e)) };
  // What they would agree to gladly, and nothing asked for it.
  if (!laid(offer.ask).length && all.every(isPromise)) return { lean: Math.min(1, 0.15 + gain / 12), takes: true, over: 0, heard: hear(stage, e, freely(e)) };
  const { view, ...a } = answer(gain, loss, asks(relationOf(ofYou(e).deeds), e.manner));
  return { ...a, heard: hear(stage, e, weighed(e, view)) };
}

/** What they would be gladdest of, or null when they lack nothing. @param {SpaceStage} stage @param {Empire} e */
function lack(stage, e) {
  /** @type {[number, GoodKey | "ship"][]} */
  const all = GOOD_KEYS.map((good) => [moved(want(stage, e, good), e.store[good], 1), good]);
  all.push([shipWorth(e.next / (EMPIRES.every * 0.5), spreads(e)) * 0.5, "ship"]);
  const [worth, what] = all.reduce((a, b) => (b[0] > a[0] ? b : a));
  return worth >= 4 ? what : null;
}

/** What stands in the way of an offer being carried out, whatever they think of it. @param {SpaceStage} stage @param {Empire} e @param {Offer} offer */
export function snag(stage, e, offer) {
  const all = wares(stage, e);
  for (const side of /** @type {const} */ (["give", "ask"])) {
    for (const [key, n] of laid(offer[side])) {
      const w = all[side].find((k) => k.key === key);
      if (!w || w.why || n > w.most || n !== Math.floor(n)) return w?.why || "That is not there to be swapped";
    }
  }
  const routes = laid(offer.give).concat(laid(offer.ask)).filter(([k]) => k.startsWith("route:")).length;
  if (routes > 1) return "One route between you at a time";
  if (routes && stage.ships < ROUTE.ships + (offer.give.ship ?? 0)) return "The route takes the colony ship";
  // The hold must take what comes aboard, once what is given has gone.
  const kinds = new Set(stage.ship.cargo.filter((c) => !(offer.give[`life:${c.species.id}`] && c.count <= HANDFUL)).map((c) => c.species.id));
  for (const [key] of laid(offer.ask)) if (key.startsWith("life:")) kinds.add(key.slice(5));
  if (kinds.size > Math.max(stage.stats.hold, stage.ship.cargo.length)) return "The hold is full";
  return "";
}

/**
 * Carry a deal out, if they take it.
 * @param {SpaceStage} stage
 * @param {number} id
 * @param {Offer} offer
 * @returns {Heard | null} their words, or null if nothing came of it
 */
export function deal(stage, id, offer) {
  const e = stage.empireOf(id);
  const tie = e && withYou(e);
  if (!e || !tie || !(tie.met || tie.war) || tie.known < PLAIN || !canSpeak(stage, id).ok || snag(stage, e, offer)) return null;
  const { takes, over } = weigh(stage, e, offer);
  if (!takes) return null;
  const words = [...laid(offer.give), ...laid(offer.ask)].map(([k]) => k).filter(isPromise);
  const extra = over - Math.max(0, pledged(stage, e, offer.give));
  // Found before anything moves.
  const taken = laid(offer.ask).filter(([k]) => k.startsWith("life:")).map(([k]) => /** @type {import("../space/biota.js").Line} */ (natives(stage, e).find((l) => l.species.id === k.slice(5))));
  for (const [key, n] of laid(offer.give)) {
    const [kind, of] = parts(key);
    if (kind === "good") {
      stage.store[/** @type {GoodKey} */ (of)] -= n;
      e.store[/** @type {GoodKey} */ (of)] += n;
    } else if (kind === "ship") {
      stage.ships -= n;
      e.next = Math.min(e.next, SETS_OUT);
    } else if (!isPromise(key)) {
      const { species } = /** @type {{ species: Species }} */ (stage.ship.cargo.find((c) => c.species.id === of));
      release(stage, e, species);
    }
  }
  for (const [key, n] of laid(offer.ask)) {
    const [kind, of] = parts(key);
    if (kind === "good") {
      e.store[/** @type {GoodKey} */ (of)] -= n;
      stage.store[/** @type {GoodKey} */ (of)] += n;
    } else if (kind === "ship") {
      stage.ships++;
      e.next += EMPIRES.every;
    } else if (kind === "word") {
      const other = /** @type {Empire} */ (stage.empireOf(Number(of)));
      withYou(other).known = Math.max(withYou(other).known, PLAIN);
      call(stage, other, `The ${e.name} have spoken for you`);
    }
  }
  for (const line of taken) {
    line.pop = Math.max(0, line.pop - THINS * HANDFUL);
    stage.worldAt(e.home.star, e.home.world).touched = true;
    const aboard = () => stage.ship.cargo.find((c) => c.species.id === line.species.id);
    const had = aboard();
    // Come by honestly, unless some aboard already were not.
    const fair = !had || had.fair;
    stage.load(line.species, HANDFUL);
    /** @type {import("./space.js").Cargo} */ (aboard()).fair = fair;
  }
  if (!tie.talk.done.includes("deal")) {
    tie.talk.done.push("deal");
    learn(stage, e, "deal");
  }
  // Peace first, so that nothing after it is still said in anger.
  for (const key of words) sign(stage, e, key);
  const gift = !laid(offer.ask).length;
  const things = laid(offer.give).some(([k]) => !isPromise(k));
  if (gift && things) judge(stage, e, "gift", "You gave without asking", Math.max(0.5, extra * 0.7));
  else if (!gift) judge(stage, e, "dealt", "You dealt fairly with them", 1 + Math.min(3, Math.max(0, extra) / 5));
  return hear(stage, e, words.length ? agreed(e, words[0].startsWith("route:") ? "route" : /** @type {import("../space/pacts.js").PactKind} */ (words[0].slice(5))) : struck(e, gift));
}
