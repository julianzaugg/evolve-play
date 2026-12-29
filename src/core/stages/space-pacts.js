// @ts-check
// Pacts between two peoples in the Space stage: agreeing, keeping, ending and breaking them, the question asked
// before the player breaks a promise, and the end of a war. What a pact is and what would move them to one is in
// src/core/space/pacts.js; freighters are in space-routes.js. Everybody is held to the same, the player and the
// others among themselves: `o` is the other of the two, and the player where it is left out. See
// docs/design/space-contact.md, "Agreements".

import { forgive, lapse, relationOf, sustain } from "../people/deeds.js";
import { EMPIRES } from "../space/empires.js";
import { starDistance } from "../space/galaxy.js";
import { minds } from "../space/manner.js";
import { agreed, declined, noticed, routeEnds } from "../space/pact-lines.js";
import { PACT, PACT_KINDS, PACTS, pactOf, PEACE, pledgeWorth, refusal, soured, tire } from "../space/pacts.js";
import { called, ofYou, tieOf, viewOf, withYou, worded } from "../space/ties.js";
import { call, canSpeak, hear } from "./space-contact.js";
import { goToWar, judge } from "./space-empires.js";
import { news } from "./space-news.js";
import { closeRoute, openRoute, routeOffers, tickRoute } from "./space-routes.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ties.js").Party} Party */
/** @typedef {import("../space/pacts.js").PactKind} PactKind */
/** @typedef {import("./space-contact.js").Heard} Heard */

/**
 * Something the player and a people could agree on, or have agreed.
 * @typedef {object} Promise
 * @property {string} key `pact:<kind>` or `route:<good the player sends>`
 * @property {PactKind | "route"} kind
 * @property {string} label
 * @property {string} owes what each side is held to
 * @property {number} worth to them: they agree from nothing up, and below it must be given as much
 * @property {string} why empty, or why there is no having it at any price
 * @property {boolean} kept whether it stands now
 * @property {number} ends seconds until it runs out, or 0
 * @property {boolean} byThem whether the notice is theirs
 */

/** What the player is about to break its word with, until it has been answered. @typedef {{ empire: number, what: "fire" | "settle", star: number, world: number, dir: number[] | null }} Question */

/** Those a people is at war with, but for the player. @param {SpaceStage} stage @param {Empire} e */
export const foesOf = (stage, e) => stage.empires.filter((o) => o !== e && tieOf(o, e).war);

/**
 * All that could be agreed with a people now, and what is.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @returns {Promise[]}
 */
export function promises(stage, e) {
  const tie = withYou(e);
  const view = ofYou(e);
  /** @type {Promise[]} */
  const out = [];
  for (const kind of PACT_KINDS) {
    const p = pactOf(tie, kind);
    // Peace is made in a war, and nothing else is.
    if (!p && (kind === "peace") !== tie.war) continue;
    // Whoever trades with them is no friend of their enemies.
    const foes = kind === "harbours" ? foesOf(stage, e).map((o) => called(o)) : [];
    const owes = PACTS[kind].owes + (foes.length ? `. They are at war with ${foes.join(" and ")}, who will mind` : "");
    out.push({ key: `pact:${kind}`, kind, label: PACTS[kind].label, owes, worth: p ? 0 : pledgeWorth(e, view, kind), why: p ? "" : refusal(e, tie, view, kind, stage.time), kept: !!p, ends: p?.ends ? Math.max(1, Math.ceil(p.ends - stage.time)) : 0, byThem: p?.byThem ?? false });
  }
  if (!tie.war) for (const r of routeOffers(stage, e)) out.push({ key: `route:${r.sends}`, kind: "route", label: r.label, owes: r.owes, worth: r.worth, why: r.why, kept: r.kept, ends: 0, byThem: false });
  return out;
}

/** @param {SpaceStage} stage @param {Empire} e @param {string} key */
const promiseOf = (stage, e, key) => promises(stage, e).find((p) => p.key === key);

/** Whether a pact of this kind stands between a people and the player. @param {Empire | null} e @param {PactKind} kind */
export const holds = (e, kind) => !!e && pactOf(withYou(e), kind) !== null;

/** Put a pact between two, whoever they are. @param {SpaceStage} stage @param {Party} a @param {Party} b @param {PactKind} kind */
export function swear(stage, a, b, kind) {
  const tie = tieOf(a, b);
  tie.pacts.push({ kind, since: stage.time, from: { ours: relationOf(tie.ours.deeds), theirs: relationOf(tie.theirs.deeds) }, ends: 0, byThem: false });
}

/**
 * The player and a people agree on something now, whatever it took.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {string} key of a promise that is not kept yet
 */
export function sign(stage, e, key) {
  const p = promiseOf(stage, e, key);
  if (!p || p.kept || p.why) return false;
  if (p.kind === "route") return openRoute(stage, e, key.slice(6));
  if (p.kind === "peace") {
    makePeace(stage, e);
    stage.raids = stage.raids.filter((r) => r.empire !== e.id);
    for (const o of stage.empires) {
      const { route } = withYou(o);
      if (route?.held && !stage.raids.some((r) => r.route === o.id) && !stage.scene?.freight) route.held = false;
    }
    stage.scene?.truce(e.id);
  }
  swear(stage, e, stage.you, p.kind);
  stage.events.push({ type: "pact", empire: e.id, name: e.name, kind: p.kind, label: p.label });
  return true;
}

/** The war is over, and some of the grudge laid down. @param {SpaceStage} stage @param {Empire} e @param {Party} [o] */
export function makePeace(stage, e, o = stage.you) {
  const tie = tieOf(e, o);
  tie.war = false;
  // Whoever has made peace has met.
  tie.met = true;
  for (const v of [tie.ours, tie.theirs]) {
    v.weary = 0;
    forgive(v.deeds, PEACE.leaves);
  }
}

/**
 * Ask them for something, for nothing.
 * @param {SpaceStage} stage
 * @param {number} id
 * @param {string} key of a promise
 * @returns {Heard | null}
 */
export function propose(stage, id, key) {
  const e = stage.empireOf(id);
  const p = e && canSpeak(stage, id).ok ? promiseOf(stage, e, key) : null;
  if (!e || !p || p.kept) return null;
  if (p.why || p.worth < 0) return hear(stage, e, declined(e, p.kind, p.why !== ""));
  return sign(stage, e, key) ? hear(stage, e, agreed(e, p.kind)) : null;
}

/**
 * End something openly: a pact after a minute's notice, which can be taken back until then; a route at once.
 * @param {SpaceStage} stage
 * @param {number} id
 * @param {string} key of a promise that is kept
 * @returns {Heard | null}
 */
export function withdraw(stage, id, key) {
  const e = stage.empireOf(id);
  if (!e || !canSpeak(stage, id).ok) return null;
  const tie = withYou(e);
  if (key.startsWith("route:")) {
    if (tie.route?.sends !== key.slice(6)) return null;
    closeRoute(stage, e, "ended");
    return hear(stage, e, routeEnds(e));
  }
  const p = tie.pacts.find((o) => `pact:${o.kind}` === key);
  if (!p || (p.ends && p.byThem)) return null;
  const back = p.ends > 0;
  p.ends = back ? 0 : stage.time + PACT.notice;
  return hear(stage, e, noticed(e, back));
}

const KEPT = "{S} kept a pact with them";

/** Every pact between two is at an end, and all that hung on them. @param {SpaceStage} stage @param {Empire} e @param {Party} [o] */
export function dissolve(stage, e, o = stage.you) {
  const tie = tieOf(e, o);
  if (tie.route) closeRoute(stage, e, "cut", o);
  if (!tie.pacts.length) return;
  tie.pacts = [];
  for (const [who, whom] of both(e, o)) {
    const view = viewOf(who, whom);
    view.wary = stage.time + PACT.wary;
    lapse(view.deeds, "pact", worded(whom, KEPT));
  }
}

/** Each of two and the other, for whatever goes for both. What the player thinks is the player's own affair. @param {Empire} e @param {Party} o @returns {[Empire, Party][]} */
export const both = (e, o) => (o.id ? [[e, o], [/** @type {Empire} */ (o), e]] : [[e, o]]);

/** Those who hear of what somebody did to a people: whoever has met the one who did it, and the neighbours of the one it was done to. @param {SpaceStage} stage @param {Party} wronged @param {Party} doer */
const hearers = (stage, wronged, doer) =>
  stage.empires.filter((o) => o !== wronged && o !== doer && (tieOf(o, doer).met || o.worlds.some((w) => wronged.worlds.some((v) => starDistance(stage.galaxy, w.star, v.star) <= PACT.heard))));

/** The player breaks its word to a people, and it gets about. @param {SpaceStage} stage @param {Empire} e */
export function breakWord(stage, e) {
  if (!withYou(e).pacts.length) return;
  dissolve(stage, e);
  stage.events.push({ type: "pact-broken", empire: e.id, name: e.name, byThem: false });
  judge(stage, e, "broke", "You broke your word to them");
  for (const o of hearers(stage, e, stage.you)) judge(stage, o, "brokeOther", `You broke your word to the ${e.name}`);
}

/** A people breaks its word to somebody, and comes. Everybody who hears of it remembers it of them. @param {SpaceStage} stage @param {Empire} e @param {Party} o */
export function betray(stage, e, o) {
  const listening = hearers(stage, o, e);
  dissolve(stage, e, o);
  viewOf(e, o).faithless = stage.time;
  goToWar(stage, e, o);
  viewOf(e, o).raid = 60;
  if (o.id) {
    judge(stage, /** @type {Empire} */ (o), "broke", "{S} broke {p} word to them", 1, e);
    news(stage, e, o, 3, `The ${e.name} have broken their word to ${called(o)}, and are at war with them`);
  } else stage.events.push({ type: "pact-broken", empire: e.id, name: e.name, byThem: true });
  for (const other of listening) judge(stage, other, "brokeOther", `{S} broke {p} word to ${called(o)}`, 1, e);
}

// --- The question before a promise is broken -------------------------------------------------------------

/** Somebody with a pact whom a shot at this world would break it with. @param {SpaceStage} stage @param {number} star @param {number} world */
const swornAt = (stage, star, world) => {
  const e = stage.empireOf(stage.ownerOf(star, world));
  return e && withYou(e).pacts.length ? e : null;
};

/** Somebody whose borders a colony at a star would break. @param {SpaceStage} stage @param {number} star */
export function within(stage, star) {
  if (stage.held.has(star)) return null;
  return stage.empires.find((e) => holds(e, "borders") && e.worlds.some((w) => starDistance(stage.galaxy, w.star, star) <= EMPIRES.reach)) ?? null;
}

/**
 * Whether the player's word stands in the way of a shot at a world. The first time the trigger is pulled it asks.
 * @param {SpaceStage} stage
 * @param {number} star
 * @param {number} world
 * @returns {string} what holds the shot back, or nothing
 */
export function holdsFire(stage, star, world) {
  const e = swornAt(stage, star, world);
  if (!e) return "";
  if (!stage.asking && !stage.thought) stage.asking = { empire: e.id, what: "fire", star, world, dir: null };
  return `You gave the ${e.name} your word`;
}

/** The same for a colony. @param {SpaceStage} stage @param {number} star @param {number} world @param {number[] | null} dir @returns {boolean} whether it must wait for an answer */
export function holdsBack(stage, star, world, dir) {
  const e = within(stage, star);
  if (!e) return false;
  stage.asking = { empire: e.id, what: "settle", star, world, dir };
  return true;
}

/** The player has made up its mind. @param {SpaceStage} stage @param {boolean} breaks whether it breaks its word */
export function decide(stage, breaks) {
  const q = stage.asking;
  stage.asking = null;
  // The trigger must be let go before it asks again.
  stage.thought = true;
  const e = q && stage.empireOf(q.empire);
  if (!q || !e || !breaks) return;
  breakWord(stage, e);
  if (q.what === "settle") stage.colonise(q.star, q.world, q.dir);
}

// --- Time ------------------------------------------------------------------------------------------------

/**
 * Between two peoples pacts are kept or run out, freighters fly, and wars wear on.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {number} dt seconds
 * @param {Party} [o]
 */
export function tickPacts(stage, e, dt, o = stage.you) {
  const tie = tieOf(e, o);
  if (tie.war) {
    for (const [who, whom] of both(e, o)) tire(who, viewOf(who, whom), dt);
    if (!o.id) sue(stage, e);
    return;
  }
  if (!tie.pacts.length) return;
  const pairs = both(e, o);
  for (const [who, whom] of pairs) sustain(viewOf(who, whom).deeds, "pact", minds(who.manner, "pact"), worded(whom, "{S} keep {p} word to them"), dt, stage.time);
  for (const p of tie.pacts.filter((q) => q.ends && stage.time >= q.ends)) runOut(stage, e, p, o);
  tickRoute(stage, e, dt, o);
  if (Math.floor(stage.time / PACT.thinks) === Math.floor((stage.time - dt) / PACT.thinks)) return;
  for (const [who, whom] of pairs) if (!tie.war) waver(stage, who, whom);
}

/** Whoever has cooled towards somebody they gave their word to wants out of it: by the quick it is broken, by the calm ended. @param {SpaceStage} stage @param {Empire} e @param {Party} o */
function waver(stage, e, o) {
  const tie = tieOf(e, o);
  const side = e.id > o.id ? "theirs" : "ours";
  const relation = relationOf(tie[side].deeds);
  const p = tie.pacts.find((q) => soured(q, q.from[side], relation));
  if (!p) return;
  if (e.aggression > PACT.quick) {
    // What the others do among themselves draws on a stream of its own.
    if ((o.id ? stage.among : stage.heed).chance(e.aggression * 0.5)) betray(stage, e, o);
    return;
  }
  p.ends = stage.time + PACT.notice;
  p.byThem = side === "theirs";
  if (!o.id) stage.events.push({ type: "pact-notice", empire: e.id, name: e.name, label: PACTS[p.kind].label });
}

/** The notice is over, and with it the pact. @param {SpaceStage} stage @param {Empire} e @param {import("../space/pacts.js").Pact} p @param {Party} o */
function runOut(stage, e, p, o) {
  const tie = tieOf(e, o);
  tie.pacts = tie.pacts.filter((q) => q !== p);
  if (p.kind === "harbours" && tie.route) closeRoute(stage, e, "ended", o);
  for (const [who, whom] of both(e, o)) {
    const view = viewOf(who, whom);
    view.wary = stage.time + PACT.wary;
    if (!tie.pacts.length) lapse(view.deeds, "pact", worded(whom, KEPT));
    // Whoever gave notice thinks no worse of the other for it.
    if ((who.id > whom.id) !== p.byThem) judge(stage, who, "ended", "{S} ended a pact with them, openly", 1, whom);
  }
  if (o.id) news(stage, e, o, 1, `The ${e.name} and ${called(o)} have ended a pact`);
  else stage.events.push({ type: "pact-over", empire: e.id, name: e.name, label: PACTS[p.kind].label });
}

/** Whoever has had enough of a war with the player says so. @param {SpaceStage} stage @param {Empire} e */
function sue(stage, e) {
  const view = ofYou(e);
  if (stage.time < view.sues || pledgeWorth(e, view, "peace") < 0) return;
  view.sues = stage.time + PEACE.sues;
  call(stage, e, "They have had enough of the war");
}
