// @ts-check
// What the other peoples of the Space stage do among themselves: they meet, learn each other's tongue, swap what
// one lacks and the other has, help or steal, make pacts, send freighters, and fall out. It is the player's own
// rules between every two of them (pillar 6): the same deeds and manners, the same worth of things, the same
// pacts. Now and then two that live near enough have to do with each other, and then the first thing that would
// do both good is done. How their wars go is in space-wars.js. Nothing here looks at where the player is, and
// chance comes from a stream of its own (`SpaceStage.among`). See docs/design/space-among.md.

import { forget, lapse, lasting, relationOf } from "../people/deeds.js";
import { asks, moved } from "../space/barter.js";
import { bestGreeting, suitsThem } from "../space/contact-lines.js";
import { GOOD_KEYS, GOODS, loadsOf, make, makes, sourceAt, STORE_MOST } from "../space/goods.js";
import { memoryOf, notices, quickness } from "../space/manner.js";
import { PACT, pactOf, PACTS, pledgeWorth, refusal } from "../space/pacts.js";
import { PLAIN } from "../space/speech.js";
import { TENDING } from "../space/tending.js";
import { called, tieOf, viewOf, withYou, worded } from "../space/ties.js";
import { missed, want } from "./space-barter.js";
import { atWar, goToWar, judge, neighboured } from "./space-empires.js";
import { news } from "./space-news.js";
import { betray, both, makePeace, swear, tickPacts } from "./space-pacts.js";
import { nearestEnds, plot, worthOf } from "./space-routes.js";
import { lifeOf, send } from "./space-tending.js";
import { peopleOf, wage } from "./space-wars.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ties.js").Party} Party */
/** @typedef {import("../space/goods.js").GoodKey} GoodKey */

export const AMONG = Object.freeze({
  /** How near two must live to have to do with each other, light years between their nearest worlds. */
  reach: 130,
  /** Seconds between two times they do. */
  soon: 70,
  late: 130,
  /** What each time teaches a middling pair of the other's tongue. */
  learns: 0.15,
  /** Loads that change hands at most in one swap. */
  swaps: 3,
  /** Animals taken at once when they are not asked for. */
  takes: 4,
  /** The temper from which somebody in need takes what it would not be given. */
  bold: 0.42,
  /** From this sociality on a people brings gifts of living things when it comes, the oftener the more; what one is worth, and to whom it brings none: relations below, and above. */
  gives: 0.5,
  gift: 5,
  coldest: -10,
  warmest: 45,
  /** Hunters hunt on the worlds of whoever lives this near and has no pact with them, the more they live on meat; how many animals at a time. */
  hunts: 90,
  bag: 2,
  /** Seconds somebody goes without what it wants before it turns to its neighbours: so long the player has to be the one who helps. */
  waits: 200,
  /** What friends spare of a good, how many loads they keep, and from what relation. */
  spares: 2,
  keeps: 4,
  friend: 15,
  /** The relation at which the wronged give a warning, and how long those who heed it keep off, seconds. */
  warns: -12,
  shy: 900,
  /** The temper from which a people would rather take a source than do without, how likely each time, and what it must be of the other's strength. */
  covets: 0.45,
  dares: 0.8,
  might: 0.8,
  /** Seconds before it could do so again. */
  musters: 1500,
  /** Seconds between two looks at who deals with whose enemy. */
  looks: 30,
  /** Seconds they had to do with each other before the player came, and in what steps that is worked out. */
  past: 3600,
  step: 10,
  /** Seconds a people whose yards built the freighters settles nowhere new. */
  builds: 90,
});

/** Every two of them, the higher number first. @param {SpaceStage} stage @param {(e: Empire, o: Empire) => void} each */
function pairs(stage, each) {
  const all = stage.empires;
  for (let i = 1; i < all.length; i++) for (let k = 0; k < i; k++) if (all[i] && all[k]) all[i].id > all[k].id ? each(all[i], all[k]) : each(all[k], all[i]);
}

/**
 * What goes on between the others, for a while.
 * @param {SpaceStage} stage
 * @param {number} dt seconds
 * @param {boolean} [before] whether this is the time before the player came, when no world changed hands
 */
export function tickAmong(stage, dt, before = false) {
  pairs(stage, (e, o) => {
    const tie = tieOf(e, o);
    if (!tie.war) for (const [who, whom] of both(e, o)) forget(viewOf(who, whom).deeds, dt, memoryOf(who.manner));
    tickPacts(stage, e, dt, o);
    if (tie.war) wage(stage, e, o, dt, before);
    tie.beat -= dt;
    if (tie.beat > 0) return;
    tie.beat = stage.among.range(AMONG.soon, AMONG.late);
    dealings(stage, e, o, before);
  });
  if (Math.floor(stage.time / AMONG.looks) !== Math.floor((stage.time - dt) / AMONG.looks)) sideTaking(stage);
}

/** The hour before the player came, so that there are friends and enemies out there from the start. @param {SpaceStage} stage */
export function prelude(stage) {
  /** When each of their worlds was settled, in the order they were. */
  const settled = stage.empires.flatMap((e) => e.worlds.slice(1).map((w, k, all) => ({ e, star: w.star, at: -AMONG.past * (1 - (k + 0.5) / all.length) }))).sort((a, b) => a.at - b.at || a.e.id - b.e.id);
  pairs(stage, (e, o) => (tieOf(e, o).beat = stage.among.range(0, AMONG.late)));
  const stores = stage.empires.map((e) => ({ ...e.store }));
  for (stage.time = -AMONG.past; stage.time < 0; ) {
    stage.time += AMONG.step;
    for (const e of stage.empires) livedOn(stage, e);
    while (settled.length && settled[0].at <= stage.time) {
      const { e, star } = /** @type {typeof settled[0]} */ (settled.shift());
      neighboured(stage, star, e);
    }
    tickAmong(stage, AMONG.step, true);
  }
  stage.time = 0;
  stage.events.length = 0;
  // What they have laid by is what anybody has who begins with a source, and all freighters are in port.
  stage.empires.forEach((e, k) => (e.store = stores[k]));
  pairs(stage, (e, o) => {
    const { route } = tieOf(e, o);
    if (route) Object.assign(route, { sailing: false, t: 0, full: 0 });
  });
}

/** Roughly what a step of the time before did to somebody's stores: sources gave, and work used it up. @param {SpaceStage} stage @param {Empire} e */
function livedOn(stage, e) {
  for (const w of e.worlds) {
    const { goods, room } = sourceAt(stage.galaxy, w.star, w.world);
    if (goods.length) make(e.store, goods, room, AMONG.step);
  }
  for (const good of GOOD_KEYS) e.store[good] = Math.max(0, e.store[good] - (AMONG.step / TENDING.lasts) * (makes(stage.galaxy, e.worlds, good) ? 0.5 : 1));
}

/** Two have to do with each other. @param {SpaceStage} stage @param {Empire} e @param {Empire} o @param {boolean} before */
function dealings(stage, e, o, before) {
  const tie = tieOf(e, o);
  const ends = nearestEnds(stage, o, e);
  if (!ends || ends.distance > AMONG.reach * (tie.introduced ? 2 : 1)) return;
  tie.known = Math.min(1, tie.known + AMONG.learns * quickness(e.manner, o.manner));
  if (tie.war) return parley(stage, e, o);
  if (!tie.met) return greet(stage, e, o);
  // Either may do the other harm, and the first that does may mean war.
  for (const [who, x] of both(e, o)) {
    const whom = /** @type {Empire} */ (x);
    if (!tie.war) hunt(stage, who, whom, ends.distance);
    if (!tie.war) warn(stage, who, whom);
    if (!tie.war) covet(stage, who, whom);
  }
  if (tie.war || tie.known < PLAIN) return;
  for (const [who, whom] of both(e, o)) {
    if (!before) seekLife(stage, who, /** @type {Empire} */ (whom));
    if (tie.war) return;
    seekGoods(stage, who, /** @type {Empire} */ (whom));
    bringGift(stage, who, /** @type {Empire} */ (whom));
  }
  barter(stage, e, o);
  agree(stage, e, o);
  ship(stage, e, o);
}

/** The good somebody can get no further without, or none. @param {SpaceStage} stage @param {Empire} e @returns {GoodKey | ""} */
export const shortOf = (stage, e) => (e.work ? e.work.short : GOOD_KEYS.find((k) => e.store[k] < 1 && !makes(stage.galaxy, e.worlds, k)) ?? "");
/** Whether somebody has wanted what it wants for long enough to turn to its neighbours; while the player has promised to help it waits for that. @param {SpaceStage} stage @param {Empire} e */
const turnsToOthers = (stage, e) => !withYou(e).ask?.promised && (!e.work || stage.time - e.work.asked > AMONG.waits);

/** Each greets the other in its own way, which may suit the other or not. @param {SpaceStage} stage @param {Empire} e @param {Empire} o */
function greet(stage, e, o) {
  tieOf(e, o).met = true;
  for (const [who, whom] of both(e, o)) {
    const fit = suitsThem(who.manner, bestGreeting(whom.manner));
    judge(stage, who, "met", fit > 0.55 ? "{S} greeted them well" : fit < 0.32 ? "{S} greeted them badly, but in peace" : "{S} made themselves known", 0.3 + 0.9 * Math.min(1, fit / 0.8), whom);
  }
  news(stage, e, o, 1, `${called(e, true)} have met ${called(o)}`);
}

/** Those at war end it when both have had enough, or when one has and can make it worth the other's while. @param {SpaceStage} stage @param {Empire} e @param {Empire} o */
function parley(stage, e, o) {
  const mine = pledgeWorth(e, viewOf(e, o), "peace");
  const theirs = pledgeWorth(o, viewOf(o, e), "peace");
  if (mine < 0 && theirs < 0) return;
  if (mine < 0 && !pay(stage, o, e, -mine)) return;
  if (theirs < 0 && !pay(stage, e, o, -theirs)) return;
  makePeace(stage, e, o);
  swear(stage, e, o, "peace");
  news(stage, e, o, 3, `${called(e, true)} and ${called(o)} have made peace`);
}

/** Give somebody the fewest loads that are worth so much to them, if there are any to give. @param {SpaceStage} stage @param {Empire} from @param {Empire} to @param {number} worth @returns {boolean} */
function pay(stage, from, to, worth) {
  const due = worth * asks(relationOf(viewOf(to, from).deeds), to.manner);
  for (let n = 1; n <= AMONG.swaps; n++) {
    for (const good of GOOD_KEYS) {
      if (loadsOf(from.store, good) < n || moved(want(stage, to, good), to.store[good], n) < due) continue;
      from.store[good] -= n;
      to.store[good] += n;
      return true;
    }
  }
  return false;
}

/** Somebody whose work wants a living thing turns to a neighbour that has it: friends give, others sell, and the bold take. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function seekLife(stage, who, whom) {
  const w = who.work;
  if (!w?.lacks || !turnsToOthers(stage, who)) return;
  const role = w.lacks;
  const found = lifeOf(stage, whom, w, role);
  if (!found) return;
  const relation = relationOf(viewOf(whom, who).deeds);
  const name = stage.planetOf(w.star, w.world)?.name ?? "";
  if (relation >= 0 && pay(stage, who, whom, missed(whom, { role }))) {
    for (const [a, b] of both(who, whom)) judge(stage, a, "dealt", "{S} dealt fairly with them", 1, b);
    news(stage, whom, who, 1, `${called(whom, true)} have sold ${called(who)} living things for ${name}`);
  } else if (relation >= 10) {
    judge(stage, who, "helped", `{S} gave them living things for ${name}`, 1, whom);
    news(stage, whom, who, 1, `${called(whom, true)} have given ${called(who)} living things for ${name}`);
  } else if (role !== "plant" && !friendly(tieOf(who, whom)) && who.aggression > AMONG.bold && stage.among.chance(who.aggression)) {
    const from = stage.planetOf(found.star, found.world)?.name ?? "";
    if (stage.among.chance(notices(whom.manner))) judge(stage, whom, "animals", `{S} took animals from ${from}`, AMONG.takes, who);
    news(stage, who, whom, 2, `${called(who, true)} have taken animals from ${from}, a world of ${called(whom)}`);
  } else return;
  send(stage, w, found, whom.id);
}

/** Whether two have promised each other more than not to fight. @param {import("../space/ties.js").Tie} tie */
const friendly = (tie) => tie.pacts.some((p) => p.kind !== "peace");

/** Those who live on meat take it where they find it, but for the worlds of their friends. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom @param {number} distance light years between them */
function hunt(stage, who, whom, distance) {
  const tie = tieOf(who, whom);
  if (friendly(tie) || distance > AMONG.hunts || viewOf(who, whom).shy > stage.time || !stage.among.chance(1.4 * (who.manner.fierce - 0.45))) return;
  if (!stage.among.chance(notices(whom.manner))) return;
  const { star, world } = whom.worlds[0];
  judge(stage, whom, "animals", `{S} took animals from ${stage.planetOf(star, world)?.name}`, AMONG.bag, who);
}

/** Whoever has been wronged by somebody who is no friend threatens them. The weaker keep off for a while, and hunt elsewhere; the others resent it. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function warn(stage, who, whom) {
  const back = viewOf(whom, who);
  if (relationOf(viewOf(who, whom).deeds) > AMONG.warns || friendly(tieOf(who, whom)) || back.shy > stage.time) return;
  // How much is behind the threat, against how much it takes to cow them.
  if (peopleOf(stage, who) > peopleOf(stage, whom) * (0.7 + 0.8 * whom.aggression)) back.shy = stage.time + AMONG.shy;
  else judge(stage, whom, "warned", "{S} threatened them", 1, who);
}

/** Those with a quick temper, who can get no further without a good, go to war for a source of it that a weaker neighbour has. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function covet(stage, who, whom) {
  const tie = tieOf(who, whom);
  const good = shortOf(stage, who);
  // One such war at a time, and long years between two.
  if (!good || who.aggression < AMONG.covets || stage.time < who.musters || atWar(stage, who) || !turnsToOthers(stage, who) || friendly(tie) || (tie.pacts.length && who.aggression < PACT.quick) || relationOf(viewOf(who, whom).deeds) >= AMONG.friend) return;
  const source = whom.worlds.find((w) => sourceAt(stage.galaxy, w.star, w.world).goods.includes(good));
  if (!source || peopleOf(stage, who) < AMONG.might * peopleOf(stage, whom) || !stage.among.chance(AMONG.dares * who.aggression)) return;
  who.musters = stage.time + AMONG.musters;
  // Only the quick break a peace for it, and that is remembered.
  if (tie.pacts.length) betray(stage, who, whom);
  else {
    goToWar(stage, who, whom);
    news(stage, who, whom, 3, `${called(who, true)} have gone to war with ${called(whom)} for their ${GOODS[good].label.toLowerCase()}`);
  }
  viewOf(who, whom).front = `${source.star}:${source.world}`;
  judge(stage, whom, "attacked", `{S} attacked them for their ${GOODS[good].label.toLowerCase()}`, 1, who);
}

/** The sociable do not come with empty hands. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function bringGift(stage, who, whom) {
  const relation = relationOf(viewOf(who, whom).deeds);
  if (relation < AMONG.coldest || relationOf(viewOf(whom, who).deeds) > AMONG.warmest || !stage.among.chance(1.4 * (who.manner.social - AMONG.gives))) return;
  judge(stage, whom, "gift", `{S} gave them living things from ${stage.planetOf(who.home.star, who.home.world)?.name}`, AMONG.gift, who);
}

/** Somebody short of a good turns to a friend that has it to spare. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function seekGoods(stage, who, whom) {
  const good = shortOf(stage, who);
  if (!good || !turnsToOthers(stage, who) || relationOf(viewOf(whom, who).deeds) < AMONG.friend || loadsOf(whom.store, good) < AMONG.keeps + AMONG.spares) return;
  whom.store[good] -= AMONG.spares;
  who.store[good] += AMONG.spares;
  judge(stage, who, "helped", `{S} gave them ${GOODS[good].label.toLowerCase()} when they had none`, 0.7, whom);
  news(stage, whom, who, 1, `${called(whom, true)} have given ${called(who)} ${GOODS[good].label.toLowerCase()}`);
}

/** Why two would want a pact: the one because they have come too near each other, the other because each could use the other's goods or company. @param {SpaceStage} stage @param {Empire} e @param {Empire} o @param {"harbours" | "borders"} kind */
function reason(stage, e, o, kind) {
  if (kind === "borders") return both(e, o).some(([who, whom]) => viewOf(who, whom).deeds.some((d) => d.kind === "close" || d.kind === "animals"));
  const sells = (/** @type {Empire} */ a, /** @type {Empire} */ b) => GOOD_KEYS.some((k) => makes(stage.galaxy, a.worlds, k) && !makes(stage.galaxy, b.worlds, k));
  return sells(e, o) || sells(o, e) || e.manner.social + o.manner.social > 1.2;
}

/** Nobody goes out of its way for what fills half its stores already. @param {Empire} who @param {GoodKey} good */
const room = (who, good) => who.store[good] < STORE_MOST / 2;

/** What one has more of than it needs goes for what the other has, if both are the better for it. @param {SpaceStage} stage @param {Empire} e @param {Empire} o */
function barter(stage, e, o) {
  const good = (/** @type {Empire} */ who, /** @type {Empire} */ whom, /** @type {GoodKey} */ gets, /** @type {GoodKey} */ gives, /** @type {number} */ n) =>
    moved(want(stage, who, gets), who.store[gets], n) + moved(want(stage, who, gives), who.store[gives], -n) * asks(relationOf(viewOf(who, whom).deeds), who.manner);
  /** @type {{ sends: GoodKey, brings: GoodKey, n: number } | null} */
  let best = null;
  let most = 0.5;
  for (const sends of GOOD_KEYS) {
    for (const brings of GOOD_KEYS) {
      if (sends === brings || !room(e, brings) || !room(o, sends)) continue;
      for (let n = 1; n <= AMONG.swaps; n++) {
        if (loadsOf(e.store, sends) < n || loadsOf(o.store, brings) < n) break;
        const worth = Math.min(good(e, o, brings, sends, n), good(o, e, sends, brings, n));
        if (worth > most) [best, most] = [{ sends, brings, n }, worth];
      }
    }
  }
  if (!best) return;
  const { sends, brings, n } = best;
  e.store[sends] -= n;
  o.store[sends] += n;
  o.store[brings] -= n;
  e.store[brings] += n;
  for (const [who, whom] of both(e, o)) judge(stage, who, "dealt", "{S} dealt fairly with them", 1, whom);
}

/** Whatever pact both would give their word to gladly is made, one at a time. @param {SpaceStage} stage @param {Empire} e @param {Empire} o */
function agree(stage, e, o) {
  const tie = tieOf(e, o);
  for (const kind of /** @type {const} */ (["harbours", "borders"])) {
    if (pactOf(tie, kind) || !reason(stage, e, o, kind) || both(e, o).some(([who, whom]) => refusal(who, tie, viewOf(who, whom), kind, stage.time) || pledgeWorth(who, viewOf(who, whom), kind) < 0)) continue;
    swear(stage, e, o, kind);
    news(stage, e, o, 1, `${called(e, true)} and ${called(o)} have agreed on ${PACTS[kind].label.toLowerCase()}`);
    return;
  }
}

/** Freighters begin to fly between two whose harbours are open, if each has a source of what the other wants. @param {SpaceStage} stage @param {Empire} e @param {Empire} o */
function ship(stage, e, o) {
  const tie = tieOf(e, o);
  if (tie.route || !pactOf(tie, "harbours")) return;
  for (const sends of GOOD_KEYS) {
    for (const brings of GOOD_KEYS) {
      if (sends === brings || !makes(stage.galaxy, o.worlds, sends) || !makes(stage.galaxy, e.worlds, brings)) continue;
      if (!room(e, sends) || !room(o, brings) || worthOf(stage, e, sends, brings, o) < 0 || worthOf(stage, o, brings, sends, e) < 0 || !plot(stage, e, o, sends, brings)) continue;
      o.next += AMONG.builds;
      news(stage, e, o, 1, `Freighters fly between ${called(e)} and ${called(o)}: ${GOODS[brings].label.toLowerCase()} for ${GOODS[sends].label.toLowerCase()}`);
      return;
    }
  }
}

/** Whether somebody trades with a people, or has its harbours open to it. @param {Party} p @param {Empire} o */
const dealsWith = (p, o) => tieOf(p, o).route !== null || pactOf(tieOf(p, o), "harbours") !== null;

/** Whoever deals with a people's enemy, the player too, is held to account for as long as it does. @param {SpaceStage} stage */
function sideTaking(stage) {
  for (const e of stage.empires) {
    const foes = stage.empires.filter((o) => o !== e && tieOf(o, e).war);
    for (const p of [stage.you, ...stage.empires]) {
      if (p === e) continue;
      const { deeds } = viewOf(e, p);
      const had = deeds.find((d) => d.kind === "enemy");
      const foe = tieOf(e, p).war ? null : foes.find((o) => o !== p && dealsWith(p, o));
      if (foe && !had?.lasts) {
        judge(stage, e, "enemy", `{S} deal with ${called(foe)}, their enemy`, 1, p);
        lasting(deeds, "enemy");
      } else if (!foe && had?.lasts) lapse(deeds, "enemy", worded(p, "{S} dealt with an enemy of theirs"));
    }
  }
}
