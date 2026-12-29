// @ts-check
// What the other peoples ask the player for in the Space stage, and what comes of it. They ask only for what they
// are really in want of (space-tending.js), and the same want sends them to their neighbours if the player does
// not help. No is an answer that costs nothing; a promise makes them wait for the player and ask nobody else, so
// one that is not kept is held against it. See docs/design/space-among.md.

import { relationOf } from "../people/deeds.js";
import { asking, hopes, letDown, needsNothing, noMatter, reminds, thanks } from "../space/ask-lines.js";
import { ASKS } from "../space/asks.js";
import { moved } from "../space/barter.js";
import { LINK } from "../space/biota.js";
import { forEachStarNear, starDistance, starName } from "../space/galaxy.js";
import { GOOD_KEYS, GOODS, loadsOf, makes, STORE_MOST } from "../space/goods.js";
import { PLAIN } from "../space/speech.js";
import { systemOf } from "../space/system.js";
import { temperatureOf } from "../space/terraform.js";
import { bestOf } from "../space/tending.js";
import { called, ofYou, tieOf, withYou } from "../space/ties.js";
import { shortOf } from "./space-among.js";
import { VOUCHES, want } from "./space-barter.js";
import { call, calling, canSpeak, HANDFUL, hear, learn } from "./space-contact.js";
import { judge } from "./space-empires.js";
import { lay } from "./space-routes.js";
import { faresAt, lifeOf } from "./space-tending.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/asks.js").Ask} Ask */
/** @typedef {import("../space/goods.js").GoodKey} GoodKey */
/** @typedef {import("./space-contact.js").Heard} Heard */

const ROLE_WORDS = Object.freeze({ plant: "a plant", grazer: "a plant eater", hunter: "a hunter", "": "" });

/**
 * What a people wants now that somebody else could bring, or null.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @returns {Pick<Ask, "what" | "role" | "good" | "to" | "star" | "world"> | null}
 */
export function needOf(stage, e) {
  const w = e.work;
  if (!w) return null;
  const at = { star: w.star, world: w.world };
  if (w.lacks) return { what: "life", role: w.lacks, good: "", to: 0, ...at };
  const good = shortOf(stage, e);
  if (!good || loadsOf(e.store, good) > 1) return null;
  // Somebody the player is on good terms with has it, and they have never met.
  const friend = stage.empires.find((o) => o !== e && !tieOf(o, e).met && withYou(o).met && !withYou(o).war && relationOf(ofYou(o).deeds) >= VOUCHES && makes(stage.galaxy, o.worlds, good));
  return friend ? { what: "word", role: "", good, to: friend.id, ...at } : { what: "good", role: "", good, to: 0, ...at };
}

/** What it is worth to them, on the scale of the table. @param {SpaceStage} stage @param {Empire} e @param {Pick<Ask, "what" | "good">} a */
const worthTo = (stage, e, { what, good }) => (what === "life" ? 12 : what === "word" || !good ? 6 : moved(want(stage, e, good), e.store[good], ASKS.loads));

/** What they would give for it: as much of what they can spare as it is worth to them. @param {SpaceStage} stage @param {Empire} e @param {Pick<Ask, "what" | "good">} a @returns {Ask["offer"]} */
function offerFor(stage, e, a) {
  const worth = worthTo(stage, e, a);
  for (let loads = ASKS.gives; loads > 0; loads--) {
    for (const good of GOOD_KEYS) {
      if (good === a.good || loadsOf(e.store, good) <= loads || stage.store[good] + loads > STORE_MOST) continue;
      if (-moved(want(stage, e, good), e.store[good], -loads) <= worth) return { good, loads };
    }
  }
  return null;
}

/** Something that would do, on a world of the player's or the nearest wild one. @param {SpaceStage} stage @param {{ star: number, world: number }} at @param {import("../space/biota.js").Role} role @returns {Ask["such"]} */
function suchAs(stage, at, role) {
  const own = lifeOf(stage, stage.you, at, role);
  if (own) return { star: own.star, world: own.world, id: own.id };
  const g = stage.galaxy;
  /** @type {[number, number][]} */
  const near = [];
  forEachStarNear(g, g.x[at.star], g.z[at.star], 120, (k) => {
    if (!stage.rivalAt(k)) near.push([starDistance(g, k, at.star), k]);
  });
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const fares = faresAt(stage, stage.worldAt(at.star, at.world));
  let looked = 0;
  for (const [, star] of near) {
    for (const p of systemOf(g, star).planets) {
      if (!p.life) continue;
      if (looked++ >= ASKS.looks) return null;
      const hit = bestOf(star, p, role, fares);
      if (hit) return { star, world: p.index, id: hit.id };
    }
  }
  return null;
}

/** They put what they want into words, if they want anything. Where such a thing lives is looked up only for somebody who asks, because it takes a while. @param {SpaceStage} stage @param {Empire} e @param {boolean} [looks] @returns {Ask | null} */
function pose(stage, e, looks = false) {
  const need = needOf(stage, e);
  if (!need) return null;
  const p = /** @type {import("../space/system.js").Planet} */ (stage.planetOf(need.star, need.world));
  const kelvin = temperatureOf(p, stage.worldAt(need.star, need.world).climate);
  return { ...need, kelvin, loads: need.what === "good" ? ASKS.loads : 0, since: stage.time, until: stage.time + ASKS.waits[need.what], promised: false, offer: offerFor(stage, e, need), such: need.role && looks ? suchAs(stage, need, need.role) : null };
}

/** Whether they still want what they asked for. @param {SpaceStage} stage @param {Empire} e @param {Ask} a */
function stillWants(stage, e, a) {
  if (e.work?.star !== a.star || e.work.world !== a.world) return false;
  if (a.what === "good") return e.store[/** @type {GoodKey} */ (a.good)] < ASKS.loads;
  if (a.what === "word") return !!stage.empireOf(a.to) && !tieOf(/** @type {Empire} */ (stage.empireOf(a.to)), e).met;
  const role = /** @type {import("../space/biota.js").Role} */ (a.role);
  return !e.work.coming && stage.worldAt(a.star, a.world).lines.reduce((n, l) => n + (l.species.role === role ? l.pop : 0), 0) < LINK[role];
}

/** Slots in the hold that would do. @param {SpaceStage} stage @param {Ask} a */
function suited(stage, a) {
  const fares = faresAt(stage, stage.worldAt(a.star, a.world));
  return stage.ship.cargo.filter((c) => c.species.role === a.role && fares(c.species) >= 1).sort((x, y) => fares(y.species) - fares(x.species));
}

/**
 * What they need, in the player's own notes, and what can be answered.
 * @typedef {object} Request
 * @property {string} needs
 * @property {string} where
 * @property {string} gives
 * @property {string} such where one might look, or empty
 * @property {number} left seconds it can wait
 * @property {boolean} promised
 * @property {{ key: "give" | "promise" | "no", label: string, hint: string }[]} answers
 */

/** What a people has asked of the player and still wants, laid out for reading. @param {SpaceStage} stage @param {Empire} e @returns {Request | null} */
export function requestOf(stage, e) {
  const a = withYou(e).ask;
  if (!a) return null;
  const world = stage.planetOf(a.star, a.world)?.name ?? "";
  const other = a.to ? stage.empireOf(a.to) : null;
  const good = a.good ? GOODS[a.good].label.toLowerCase() : "";
  const at = `${Math.round(a.kelvin - 273)}°C`;
  const source = a.such && stage.planetOf(a.such.star, a.such.world);
  const have = a.what === "life" ? suited(stage, a)[0] : null;
  const ready = a.what === "word" || !!have || (a.what === "good" && loadsOf(stage.store, /** @type {GoodKey} */ (a.good)) >= a.loads);
  const gives = a.offer ? `${a.offer.loads} ${a.offer.loads === 1 ? "load" : "loads"} of ${GOODS[a.offer.good].label.toLowerCase()}` : "nothing but their thanks";
  /** @type {Request["answers"]} */
  const answers = [];
  if (ready) answers.push({ key: "give", label: have ? `Give them ${have.species.name}` : a.what === "good" ? `Give them ${a.loads} loads of ${good}` : `Speak for them to the ${other?.name}`, hint: `They give you ${gives}` });
  else if (!a.promised) answers.push({ key: "promise", label: "Promise to bring it", hint: "They wait for you and ask nobody else. They would hold it against you if you did not come" });
  answers.push(a.promised ? { key: "no", label: "Take your promise back", hint: "They will remember that you gave it" } : { key: "no", label: "You cannot help", hint: "That costs you nothing" });
  return {
    needs: a.what === "life" ? `${ROLE_WORDS[a.role]} that lives well at ${at}` : a.what === "good" ? `${a.loads} loads of ${good}` : `a word to the ${other?.name}, who have ${good}`,
    where: `${world}, at ${starName(stage.galaxy, a.star)}`,
    gives,
    such: a.what !== "life" || have ? "" : source ? `Such live on ${source.name}, at ${starName(stage.galaxy, /** @type {NonNullable<Ask["such"]>} */ (a.such).star)}${stage.held.has(/** @type {NonNullable<Ask["such"]>} */ (a.such).star) ? ", which is yours" : `, ${Math.round(starDistance(stage.galaxy, stage.ship.star, /** @type {NonNullable<Ask["such"]>} */ (a.such).star))} light years from your ship`}` : "Nobody knows where such a creature lives",
    left: Math.max(0, a.until - stage.time),
    promised: a.promised,
    answers,
  };
}

/** The names a line about it needs. @param {SpaceStage} stage @param {Ask} a @returns {[string, string]} */
const names = (stage, a) => [stage.planetOf(a.star, a.world)?.name ?? "", stage.empireOf(a.to)?.name ?? ""];

/** The player asks what they need. @param {SpaceStage} stage @param {Empire} e @returns {Heard} */
export function inquire(stage, e) {
  const tie = withYou(e);
  if (tie.ask && !stillWants(stage, e, tie.ask)) tie.ask = null;
  if (tie.ask?.promised) return hear(stage, e, reminds(e, tie.ask, ...names(stage, tie.ask)));
  tie.ask = pose(stage, e, true);
  return hear(stage, e, tie.ask ? asking(e, tie.ask, ...names(stage, tie.ask)) : needsNothing(e));
}

/** The player answers what they have asked. @param {SpaceStage} stage @param {number} id @param {"give" | "promise" | "no"} key @returns {Heard | null} */
export function answerAsk(stage, id, key) {
  const e = stage.empireOf(id);
  const tie = e && withYou(e);
  const a = tie?.ask;
  if (!e || !tie || !a || !canSpeak(stage, id).ok || !requestOf(stage, e)?.answers.some((o) => o.key === key)) return null;
  if (key === "promise") {
    a.promised = true;
    // They hold the world for as long as they said.
    if (e.work) e.work.until = Math.max(e.work.until, a.until + 60);
    return hear(stage, e, hopes(e));
  }
  closeAsk(stage, tie);
  if (key === "no") {
    if (!a.promised) return hear(stage, e, noMatter(e));
    fail(stage, e, a);
    return hear(stage, e, letDown(e));
  }
  bring(stage, e, a);
  return hear(stage, e, thanks(e, a));
}

/** What was wanted is handed over, and what was offered for it. @param {SpaceStage} stage @param {Empire} e @param {Ask} a */
function bring(stage, e, a) {
  let what = "";
  if (a.what === "life") {
    const slot = suited(stage, a)[0];
    const { cargo } = stage.ship;
    what = slot.species.name;
    slot.count -= Math.min(HANDFUL, slot.count);
    if (slot.count <= 0) cargo.splice(cargo.indexOf(slot), 1);
    if (e.work) Object.assign(e.work, { lacks: "", coming: { star: slot.species.star, world: slot.species.world, id: slot.species.id, by: 0, at: stage.time } });
  } else if (a.what === "good") {
    const good = /** @type {GoodKey} */ (a.good);
    what = GOODS[good].label.toLowerCase();
    stage.store[good] -= a.loads;
    lay(e, good, a.loads);
  } else {
    const o = /** @type {Empire} */ (stage.empireOf(a.to));
    what = `a word to the ${o.name}`;
    const between = tieOf(o, e);
    Object.assign(between, { known: Math.max(between.known, PLAIN), introduced: true, beat: 0 });
  }
  reward(stage, e, a, a.what === "word" ? `You spoke for them to ${called(/** @type {Empire} */ (stage.empireOf(a.to)))}` : `You brought them ${what} when they asked`);
  learn(stage, e, "deal");
}

/** @param {SpaceStage} stage @param {Empire} e @param {Ask} a @param {string} text */
function reward(stage, e, a, text) {
  judge(stage, e, "helped", text, ASKS.thanks[a.what] * (a.offer ? 1 : ASKS.bare));
  if (a.offer) {
    const loads = Math.min(a.offer.loads, loadsOf(e.store, a.offer.good));
    e.store[a.offer.good] -= loads;
    lay(stage.you, a.offer.good, loads);
  }
  stage.events.push({ type: "ask-done", empire: e.id, name: e.name, gives: a.offer ? `${a.offer.loads} ${GOODS[a.offer.good].label.toLowerCase()}` : "" });
}

/** @param {SpaceStage} stage @param {Empire} e @param {Ask} a */
function fail(stage, e, a) {
  judge(stage, e, "letdown", a.what === "life" ? `You promised them ${ROLE_WORDS[a.role]}, and did not bring it` : a.what === "good" && a.good ? `You promised them ${GOODS[a.good].label.toLowerCase()}, and did not bring it` : "You promised to speak for them, and did not");
}

/** However it ended, they do not call about anything again for a while. @param {SpaceStage} stage @param {import("../space/ties.js").Tie} tie */
function closeAsk(stage, tie) {
  tie.ask = null;
  tie.asks = stage.time + ASKS.calls;
}

/** What has been asked runs out, is over, or is asked for in a call. @param {SpaceStage} stage @param {Empire} e */
export function tickAsks(stage, e) {
  const tie = withYou(e);
  const a = tie.ask;
  if (!a) return summon(stage, e);
  if (tie.war) {
    tie.ask = null;
    return;
  }
  if (!stillWants(stage, e, a)) {
    closeAsk(stage, tie);
    if (!a.promised) return;
    // Set down on their world by the player's own hand, it has been brought all the same.
    if (a.what === "life" && stage.worldAt(a.star, a.world).lines.some((l) => l.species.role === a.role && l.founders && !l.by)) reward(stage, e, a, `You brought them ${ROLE_WORDS[a.role]} when they asked`);
    else stage.events.push({ type: "ask-over", empire: e.id, name: e.name });
    return;
  }
  if (stage.time < a.until) return;
  closeAsk(stage, tie);
  if (!a.promised) return;
  stage.events.push({ type: "ask-late", empire: e.id, name: e.name });
  fail(stage, e, a);
}

/** Friends in want call the player, now and then. @param {SpaceStage} stage @param {Empire} e */
function summon(stage, e) {
  const tie = withYou(e);
  if (!tie.met || tie.war || tie.known < PLAIN || stage.time < stage.quiet || stage.time < tie.asks || calling(stage) || relationOf(ofYou(e).deeds) < ASKS.friends) return;
  // Not in the middle of a visit, when one can ask.
  if (stage.time - tie.talk.at < 60 || !needOf(stage, e)) return;
  tie.ask = pose(stage, e);
  tie.asks = stage.time + ASKS.calls;
  stage.quiet = stage.time + ASKS.apart;
  call(stage, e, "They need something, and ask for your help");
}

/** Those the player has promised something, the soonest due first. @param {SpaceStage} stage @returns {{ e: Empire, request: Request }[]} */
export const openPromises = (stage) =>
  stage.empires
    .filter((e) => withYou(e).ask?.promised)
    .map((e) => ({ e, request: /** @type {Request} */ (requestOf(stage, e)) }))
    .sort((a, b) => a.request.left - b.request.left);
