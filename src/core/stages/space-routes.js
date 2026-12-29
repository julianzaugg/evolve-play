// @ts-check
// Trade routes in the Space stage: a standing swap of one good each way between a star of one people and one of
// another's, flown by two freighters until somebody ends it. A leg takes as long as the way is far. Whoever is
// at war with either side lies in wait for the freighters; at the player's end they can be driven off as from a
// colony, and what others lose among themselves is in space-wars.js. `o` is the other of the two, and the player
// where it is left out. The numbers are in src/core/space/pacts.js; see docs/design/space-trade.md, "Routes".

import { lapse, relationOf, sustain } from "../people/deeds.js";
import { asks, moved, wants } from "../space/barter.js";
import { EMPIRES } from "../space/empires.js";
import { starDistance, starName } from "../space/galaxy.js";
import { GOOD_KEYS, GOODS, loadsOf, makes, STORE_MOST } from "../space/goods.js";
import { minds } from "../space/manner.js";
import { legTime, pactOf, ROUTE, routeWorth } from "../space/pacts.js";
import { called, tieOf, viewOf, withYou, worded } from "../space/ties.js";
import { news } from "./space-news.js";
import { both } from "./space-pacts.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ties.js").Party} Party */
/** @typedef {import("../space/goods.js").GoodKey} GoodKey */
/** @typedef {import("../space/pacts.js").Place} Place */

/** @param {GoodKey} good */
const word = (good) => GOODS[good].label.toLowerCase();
/** Lay loads by for somebody, as far as there is room. @param {Party} p @param {GoodKey} good @param {number} loads */
export const lay = (p, good, loads) => (p.store[good] = Math.max(p.store[good], Math.min(STORE_MOST, p.store[good] + loads)));

/** The two worlds of two peoples that lie nearest each other. @param {SpaceStage} stage @param {Party} a @param {Party} b */
export function nearestEnds(stage, a, b) {
  /** @type {{ mine: Place, theirs: Place, distance: number } | null} */
  let best = null;
  const ends = b.worlds;
  for (const mine of a.worlds) {
    for (const w of ends) {
      const distance = starDistance(stage.galaxy, mine.star, w.star);
      if (!best || distance < best.distance) best = { mine: { ...mine }, theirs: { ...w }, distance };
    }
  }
  return best;
}

/** What a route with somebody would do for a people: what it would get and what it would send. @param {SpaceStage} stage @param {Empire} e @param {GoodKey} gets @param {GoodKey} gives @param {Party} [o] */
export function worthOf(stage, e, gets, gives, o = stage.you) {
  const spreads = e.worlds.length < EMPIRES.most;
  const gain = moved(wants(e, gets, spreads, makes(stage.galaxy, e.worlds, gets)), e.store[gets], 1);
  // Judged by a store half full: a route lasts, and what is plenty today will not be.
  const loss = -moved(wants(e, gives, spreads, true), Math.min(e.store[gives], STORE_MOST / 2), -1);
  return routeWorth(gain, loss, asks(relationOf(viewOf(e, o).deeds), e.manner), e.manner);
}

/**
 * The route there is with the player, or those there could be: one for each good the player has a source of that
 * they do not send back. Nothing until their harbours are open.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @returns {{ sends: GoodKey, label: string, owes: string, worth: number, why: string, kept: boolean }[]}
 */
export function routeOffers(stage, e) {
  const tie = withYou(e);
  if (!pactOf(tie, "harbours")) return [];
  const { galaxy, you } = stage;
  const tell = (/** @type {GoodKey} */ sends, /** @type {GoodKey} */ brings) => `Your ${word(sends)} for their ${word(brings)}`;
  const course = (/** @type {Place} */ a, /** @type {Place} */ b) => {
    const d = starDistance(galaxy, a.star, b.star);
    return `A load each way every ${Math.round(legTime(d))} s, between ${starName(galaxy, a.star)} and ${starName(galaxy, b.star)}, ${Math.round(d)} light years`;
  };
  if (tie.route) return [{ sends: tie.route.sends, label: tell(tie.route.sends, tie.route.brings), owes: course(tie.route.mine, tie.route.theirs), worth: 0, why: "", kept: true }];
  const mine = GOOD_KEYS.filter((k) => makes(galaxy, you.worlds, k));
  const theirs = GOOD_KEYS.filter((k) => makes(galaxy, e.worlds, k));
  const ends = nearestEnds(stage, you, e);
  const out = [];
  for (const sends of GOOD_KEYS) {
    for (const brings of GOOD_KEYS) {
      if (sends === brings) continue;
      const why = !theirs.includes(brings) ? `They have no source of ${word(brings)}` : !mine.includes(sends) ? `You have no source of ${word(sends)}` : stage.ships < ROUTE.ships ? "It takes a colony ship, and none is ready" : !ends ? "You have no world to fly from" : "";
      out.push({ sends, label: tell(sends, brings), owes: ends ? `${course(ends.mine, ends.theirs)}. Takes a colony ship` : "", worth: worthOf(stage, e, sends, brings), why, kept: false });
    }
  }
  return out;
}

/** Freighters begin to fly between two, whoever they are. @param {SpaceStage} stage @param {Empire} e the higher number @param {Party} o @param {GoodKey} sends what the lower gives @param {GoodKey} brings */
export function plot(stage, e, o, sends, brings) {
  const ends = nearestEnds(stage, o, e);
  if (!ends) return false;
  tieOf(e, o).route = { mine: ends.mine, theirs: ends.theirs, sends, brings, since: stage.time, seconds: legTime(ends.distance), sailing: false, t: 0, legs: 0, idle: 0, full: 0, held: false, why: "" };
  return true;
}

/** Set a route up with the player, for a colony ship. @param {SpaceStage} stage @param {Empire} e @param {string} sends */
export function openRoute(stage, e, sends) {
  const offer = routeOffers(stage, e).find((r) => r.sends === sends);
  const brings = GOOD_KEYS.find((k) => k !== sends);
  if (!offer || offer.kept || offer.why || !brings || !plot(stage, e, stage.you, offer.sends, brings)) return false;
  stage.ships -= ROUTE.ships;
  stage.events.push({ type: "route-open", empire: e.id, name: e.name, label: offer.label });
  return true;
}

/**
 * The freighters fly no more.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {"ended" | "cut" | "sated"} how `ended` brings what is under way home; `cut` loses it; `sated` is their doing, who need no more
 * @param {Party} [o]
 */
export function closeRoute(stage, e, how, o = stage.you) {
  const tie = tieOf(e, o);
  const r = tie.route;
  if (!r) return;
  tie.route = null;
  const [low, high] = e.id > o.id ? [o, e] : [e, o];
  if (how === "ended" && r.sailing) {
    lay(low, r.sends, 1);
    lay(high, r.brings, 1);
  }
  for (const [who, whom] of both(e, o)) lapse(viewOf(who, whom).deeds, "route", worded(whom, FLEW));
  if (o.id) return;
  stage.raids = stage.raids.filter((q) => q.route !== e.id);
  if (stage.scene?.freight?.route === e.id) stage.scene.release();
  stage.events.push({ type: "route-over", empire: e.id, name: e.name, how, good: word(r.sends) });
}

const FLY = "Freighters fly between {o}";
const FLEW = "Freighters flew between {o}";

/** What keeps the freighters in port, or nothing: told as to the lower number, the player. @param {Party} o @param {Empire} e @param {import("../space/pacts.js").Route} r */
function waits(o, e, r) {
  if (r.idle > 0) return "A new freighter is being built";
  if (loadsOf(o.store, r.sends) < 1) return `Waiting for your ${word(r.sends)}`;
  if (loadsOf(e.store, r.brings) < 1) return `Waiting for their ${word(r.brings)}`;
  if (o.store[r.brings] > STORE_MOST - 1) return `Your stores of ${word(r.brings)} are full`;
  if (e.store[r.sends] > STORE_MOST - 1) return `Their stores of ${word(r.sends)} are full`;
  return "";
}

/** Whether a world is still somebody's. @param {Party} p @param {Place} at */
const stands = (p, at) => p.worlds.some((w) => w.star === at.star && w.world === at.world);

/** Fly a route for a while. @param {SpaceStage} stage @param {Empire} e the higher number @param {number} dt seconds @param {Party} [o] */
export function tickRoute(stage, e, dt, o = stage.you) {
  const r = tieOf(e, o).route;
  if (!r) return;
  // An end that has fallen: fly to the next nearest, if there is one.
  if (!stands(o, r.mine) || !stands(e, r.theirs)) {
    const ends = nearestEnds(stage, o, e);
    if (!ends) return closeRoute(stage, e, "cut", o);
    if (r.held) robbed(stage, e.id);
    if (!o.id) {
      stage.raids = stage.raids.filter((q) => q.route !== e.id);
      if (stage.scene?.freight?.route === e.id) stage.scene.release();
    }
    Object.assign(r, { mine: ends.mine, theirs: ends.theirs, seconds: legTime(ends.distance) });
  }
  if (r.held) {
    // Raiders nobody saw off any more: the ship left the fight, or a saved game was taken up again.
    if (!stage.raids.some((q) => q.route === e.id) && stage.scene?.freight?.route !== e.id) robbed(stage, e.id);
    return;
  }
  r.idle = Math.max(0, r.idle - dt);
  if (!r.sailing) {
    r.why = waits(o, e, r);
    r.full = e.store[r.sends] > STORE_MOST - 1 || (o.id && o.store[r.brings] > STORE_MOST - 1) ? r.full + dt : 0;
    if (r.full > ROUTE.sated) return closeRoute(stage, e, "sated", o);
    if (r.why) return;
    o.store[r.sends]--;
    e.store[r.brings]--;
    r.sailing = true;
    r.t = 0;
  }
  for (const [who, whom] of both(e, o)) sustain(viewOf(who, whom).deeds, "route", minds(who.manner, "route"), worded(whom, FLY), dt, stage.time);
  r.t += dt / r.seconds;
  if (r.t < 1) return;
  lay(o, r.brings, 1);
  land(e, r);
}

/** The lower number's load reaches the higher, and the freighters turn round. @param {Empire} e @param {import("../space/pacts.js").Route} r */
function land(e, r) {
  lay(e, r.sends, 1);
  Object.assign(r, { sailing: false, held: false, t: 0, legs: r.legs + 1 });
}

// --- Raids on freighters ---------------------------------------------------------------------------------

/** The peoples whose freighters to the player are under way and could be stopped by somebody at war with either side. @param {SpaceStage} stage @param {Empire} raider */
export const prizes = (stage, raider) =>
  stage.empires.filter((e) => {
    const { route } = withYou(e);
    return e !== raider && route?.sailing && !route.held && (withYou(raider).war || tieOf(raider, e).war);
  });

/** Raiders have got the load that was bound for the player; the other freighter slips by. @param {SpaceStage} stage @param {number} id of the people the route is with */
export function robbed(stage, id) {
  const e = stage.empireOf(id);
  const r = e && withYou(e).route;
  if (!e || !r) return;
  land(e, r);
  r.idle = ROUTE.rebuilds;
  stage.events.push({ type: "route-robbed", empire: id, name: e.name, good: word(r.brings) });
}

/** The raiders are driven off, and it flies on. @param {SpaceStage} stage @param {number} id */
export function rescued(stage, id) {
  const e = stage.empireOf(id);
  const r = e && withYou(e).route;
  if (!r) return;
  r.held = false;
  stage.events.push({ type: "route-saved", empire: id, name: e.name });
}

/** Two other peoples' freighter is taken: whoever was to have the load goes without. @param {SpaceStage} stage @param {Empire} raider @param {Empire} e @param {Empire} o */
export function plunder(stage, raider, e, o) {
  const r = tieOf(e, o).route;
  if (!r?.sailing) return;
  const [low, high] = e.id > o.id ? [o, e] : [e, o];
  // The one that is robbed is the enemy's, if only one of the two is one.
  const loser = tieOf(raider, e).war ? e : o;
  if (loser !== high) lay(high, r.sends, 1);
  if (loser !== low) lay(low, r.brings, 1);
  Object.assign(r, { sailing: false, t: 0, legs: r.legs + 1, idle: ROUTE.rebuilds });
  lay(raider, loser === high ? r.sends : r.brings, 1);
  news(stage, raider, loser, 1, `${called(raider, true)} have taken a freighter bound for ${called(loser)}`);
}
