// @ts-check
// Speaking with another species in the Space stage: when it can be done, what the player may say, and what
// comes of it: understanding, deeds remembered, gifts that go on to live or die on their worlds, and ground
// they keep off when warned. Time stands still while they speak, so nothing here waits. What is said is
// chosen in src/core/space/contact-lines.js and garbled in speech.js. See docs/design/space-contact.md.

import { aboutThem, bestGreeting, farewell, given, greeted, greetedAgain, GREETINGS, hailing, opinion, suitsThem, warnedOff, welcomed } from "../space/contact-lines.js";
import { relationOf } from "../people/deeds.js";
import { founding, LINK, suits } from "../space/biota.js";
import { EMPIRES } from "../space/empires.js";
import { starDistance } from "../space/galaxy.js";
import { quickness } from "../space/manner.js";
import { calmed, parley } from "../space/pact-lines.js";
import { pactOf, pledgeWorth } from "../space/pacts.js";
import { ofYou, tieOf, viewOf, withYou } from "../space/ties.js";
import { heard, PLAIN, tongueOf } from "../space/speech.js";
import { temperatureOf } from "../space/terraform.js";
import { judge } from "./space-empires.js";
import { promises } from "./space-pacts.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/biota.js").Species} Species */
/** @typedef {import("../space/contact-lines.js").Saying} Saying */
/** @typedef {import("../space/contact-lines.js").Greeting} Greeting */

/** Seconds between two visits: within them they have heard the same things already. */
export const VISIT = 90;
/** Seconds a call from afar stays open. */
const RINGS = 90;
/** Gifts taken on one visit, and how many of a kind go over at once. */
const GIFTS = 2;
export const HANDFUL = 4;
/** Seconds they keep off when warned. */
const KEEPS_OFF = 900;
/** What each thing teaches, for a middling pair. */
const TEACHES = Object.freeze({ greet: 0.11, suited: 0.07, again: 0.08, gift: 0.08, who: 0.07, think: 0.05, deal: 0.06, warn: 0.03 });

/**
 * What one may say. `give`, `trade`, `pacts` and `need` open a list or a table instead of saying anything.
 * @typedef {object} Reply
 * @property {string} key
 * @property {string} label
 * @property {string} hint what it does
 * @property {boolean} [done] whether it was said on this visit
 * @property {string} [why] why it cannot be said now
 */

/**
 * @typedef {object} Heard
 * @property {import("../space/speech.js").Word[]} words what one makes out
 * @property {string} sign what one sees
 * @property {import("../space/contact-lines.js").Gesture} gesture
 */

/** @param {SpaceStage} stage @param {Empire} e */
export const tongue = (stage, e) => tongueOf(`${stage.seed}/people-${e.home.star}`);

/** @param {SpaceStage} stage @param {Empire} e @param {Saying} s @returns {Heard} */
export const hear = (stage, e, s) => ({ words: heard(s.line, tongue(stage, e), withYou(e).known), sign: s.sign, gesture: s.gesture });

/** @param {SpaceStage} stage @param {Empire} e @param {keyof typeof TEACHES} by */
export function learn(stage, e, by) {
  withYou(e).known = Math.min(1, withYou(e).known + TEACHES[by] * quickness(e.manner, stage.own));
}

/**
 * Whether one can speak with an empire now, and if not, why.
 * @param {SpaceStage} stage
 * @param {number} id
 * @returns {{ ok: boolean, reason: string }}
 */
export function canSpeak(stage, id) {
  const e = stage.empireOf(id);
  if (!e) return { ok: false, reason: "Nobody is there" };
  if (stage.trip) return { ok: false, reason: "The ship is under way" };
  if (stage.rivalAt(stage.ship.star) === id || calling(stage) === id) return { ok: true, reason: "" };
  return { ok: false, reason: withYou(e).war ? "At war. To end it, speak with them at a star they hold" : "Speak with them at a star they hold" };
}

/** Who is calling from afar, or 0. @param {SpaceStage} stage */
export const calling = (stage) => (stage.hail && stage.hail.until > stage.time ? stage.hail.empire : 0);

/**
 * They call the ship, wherever it is.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {string} why to the player
 */
export function call(stage, e, why) {
  if (calling(stage)) return;
  stage.hail = { empire: e.id, until: stage.time + RINGS };
  stage.events.push({ type: "hail", empire: e.id, name: e.name, why });
}

/** Whether they have been spoken with so lately that it is still the same visit. @param {SpaceStage} stage @param {Empire} e */
export const sameVisit = (stage, e) => stage.time - withYou(e).talk.at < VISIT;

/**
 * Begin to speak.
 * @param {SpaceStage} stage
 * @param {number} id
 * @returns {Heard | null}
 */
export function meet(stage, id) {
  const e = stage.empireOf(id);
  if (!e || !canSpeak(stage, id).ok) return null;
  if (!sameVisit(stage, e)) {
    withYou(e).talk.done = [];
    withYou(e).talk.visits++;
  }
  withYou(e).talk.at = stage.time;
  if (stage.hail?.empire === id) stage.hail = null;
  return hear(stage, e, withYou(e).war ? parley(e, willing(e)) : withYou(e).met ? welcomed(e) : hailing(e));
}

/** Whether a people at war would make peace for nothing. @param {Empire} e */
const willing = (e) => pledgeWorth(e, ofYou(e), "peace") >= 0;

/** What can be said in a war: enough to be understood, and then to end it. @param {SpaceStage} stage @param {Empire} e @returns {Reply[]} */
function pleas(stage, e) {
  const deaf = withYou(e).known < PLAIN ? "They must be able to follow you first: come back, and give" : "";
  return [
    { key: "calm", label: "Show empty hands", hint: "Stand where they can see you, and learn to be understood", done: withYou(e).talk.done.includes("calm") },
    { key: "pact:peace", label: "Ask for peace", hint: willing(e) ? "They have had enough of the war" : "They are not ready to end it for nothing", why: deaf },
    { key: "trade", label: "Talk about terms", hint: "Put something on the table for peace", why: deaf },
  ];
}

/**
 * What the player may say now.
 * @param {SpaceStage} stage
 * @param {number} id
 * @returns {Reply[]}
 */
export function replies(stage, id) {
  const e = stage.empireOf(id);
  if (!e) return [];
  const said = (/** @type {string} */ k) => withYou(e).talk.done.includes(k);
  /** @type {Reply[]} */
  const out = [];
  if (withYou(e).war) out.push(...pleas(stage, e));
  else if (!withYou(e).met) for (const [key, g] of Object.entries(GREETINGS)) out.push({ key, label: g.label, hint: g.hint });
  else {
    out.push({ key: "greet", label: "Greet them their way", hint: GREETINGS[bestGreeting(e.manner)].hint, done: said("greet") });
    if (withYou(e).known >= PLAIN) {
      out.push({ key: "who", label: "Who are you?", hint: "Where they come from and how they live", done: said("who") });
      out.push({ key: "trade", label: "Trade with them", hint: "Goods, living things and colony ships, thing for thing" });
      out.push({ key: "pacts", label: "Agreements", hint: pactHint(stage, e) });
      out.push({ key: "need", label: withYou(e).ask?.promised ? "About what you promised" : "What do you need?", hint: withYou(e).ask ? "They have asked for something" : "They ask only for what they really lack" });
      out.push({ key: "think", label: "What do you think of us?", hint: "What they hold for and against you", done: said("think") });
    }
  }
  const gifts = withYou(e).talk.done.filter((d) => d === "gift").length;
  out.push({ key: "give", label: "Give them something living", hint: stage.ship.cargo.length ? "From the hold. What can live on their worlds is worth most" : "The hold is empty", done: gifts >= GIFTS });
  if (!withYou(e).war) out.push({ key: "warn", label: "Warn them off", hint: "If your guns impress them they settle nowhere near you for 15 minutes; if not, they resent it", done: said("warn") });
  return out;
}

/** What there is between the two, in a line. @param {SpaceStage} stage @param {Empire} e */
function pactHint(stage, e) {
  const kept = promises(stage, e).filter((p) => p.kept).map((p) => (p.kind === "route" ? "a trade route" : p.label.toLowerCase()));
  return kept.length ? `Between you now: ${kept.join(", ")}` : "Borders, open harbours and trade routes";
}

/**
 * Say something.
 * @param {SpaceStage} stage
 * @param {number} id
 * @param {string} key of a reply
 * @param {string} [species] id of what is given, for `give`
 * @returns {Heard | null} their answer, or null if it cannot be said
 */
export function say(stage, id, key, species) {
  const e = stage.empireOf(id);
  const reply = replies(stage, id).find((r) => r.key === key);
  if (!e || !reply || reply.why || (reply.done && key !== "give") || key === "trade" || key === "pacts" || key === "need" || key.startsWith("pact:")) return null;
  if (key in GREETINGS) return greet(stage, e, /** @type {Greeting} */ (key));
  if (key === "give") return give(stage, e, species ?? "");
  withYou(e).talk.done.push(key);
  if (key === "warn") return warn(stage, e);
  if (key === "calm") {
    learn(stage, e, "greet");
    return hear(stage, e, calmed(e));
  }
  learn(stage, e, key === "greet" ? "again" : /** @type {"who" | "think"} */ (key));
  if (key === "greet") return hear(stage, e, greetedAgain(e));
  if (key === "who") return hear(stage, e, aboutThem(e, stage.planetOf(e.home.star, e.home.world)?.name ?? ""));
  return hear(stage, e, opinion(e));
}

/** @param {SpaceStage} stage @param {Empire} e @param {Greeting} way */
function greet(stage, e, way) {
  const fit = suitsThem(e.manner, way);
  withYou(e).met = true;
  // They know no better greeting on this visit: it has been done.
  withYou(e).talk.done.push("greet");
  learn(stage, e, "greet");
  if (fit > 0.55) learn(stage, e, "suited");
  judge(stage, e, "met", fit > 0.55 ? "You greeted them well" : fit < 0.32 ? "You greeted them badly, but in peace" : "You made yourself known", 0.3 + 0.9 * Math.min(1, fit / 0.8));
  return hear(stage, e, greeted(e, way, fit));
}

/**
 * What would become of a species with them: the world of theirs that suits it best, and what it is worth.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {Species} species
 */
export function prospects(stage, e, species) {
  let best = { star: -1, world: -1, fit: -1, need: 0 };
  let kelvin = 0;
  let air = 0;
  let have = false;
  for (const w of e.worlds) {
    const p = stage.planetOf(w.star, w.world);
    if (!p) continue;
    const s = stage.worlds.get(`${w.star}:${w.world}`) ?? stage.worldAt(w.star, w.world);
    if (s.lines.some((l) => l.species.id === species.id)) {
      have = true;
      continue;
    }
    const t = temperatureOf(p, s.climate);
    const same = s.lines.filter((l) => l.species.role === species.role);
    // A role nobody fills is worth most; another of a kind they have is only one more.
    const need = same.reduce((a, l) => a + l.pop, 0) < LINK[species.role] ? 1 : 0.55;
    const fit = suits({ species, ideal: species.ideal }, t, s.climate);
    if (fit * need > best.fit * best.need || best.star < 0) [best, kelvin, air] = [{ ...w, fit, need }, t, s.climate.air];
  }
  const theirs = e.worlds.some((w) => w.star === species.star && w.world === species.world);
  /** @type {Parameters<typeof given>[1]["fare"]} */
  const fare = theirs ? "theirs" : best.star < 0 ? (have ? "have" : "airless") : best.fit > 0.25 ? (best.need === 1 ? "good" : "some") : air < 0.2 ? "airless" : kelvin < species.ideal ? "cold" : "hot";
  const worth = fare === "theirs" ? 0 : fare === "have" ? 2 : fare === "good" || fare === "some" ? 4 + 11 * best.fit * best.need : 3;
  return { star: best.star, world: best.world, fare, worth };
}

/** How far a handful of living things is to their taste, 1 the usual. @param {Empire} e @param {Species} species @param {number} n how many */
export function taste(e, species, n) {
  const { fierce } = e.manner;
  // Meat on the hoof pleases hunters; those who are eaten want no more teeth about.
  const liking = species.role === "hunter" ? 1.15 - 0.75 * (1 - fierce) : species.role === "grazer" ? 0.9 + 0.3 * fierce : 1.1 - 0.3 * fierce;
  return liking * (0.5 + (0.5 * n) / HANDFUL);
}

/**
 * Hand a handful of living things over. Where one of their worlds would suit it, it is let go there, and lives or
 * dies like anything else that is brought to a world.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {Species} species one in the hold
 */
export function release(stage, e, species) {
  const cargo = stage.ship.cargo;
  const slot = cargo.find((c) => c.species.id === species.id);
  if (!slot) return;
  const { star, world, fare } = prospects(stage, e, species);
  const n = Math.min(HANDFUL, slot.count);
  slot.count -= n;
  if (slot.count <= 0) cargo.splice(cargo.indexOf(slot), 1);
  if (fare !== "good" && fare !== "some") return;
  const s = stage.worldAt(star, world);
  s.touched = true;
  s.lines.push({ species, pop: founding(species.role, n), ideal: species.ideal, founders: n });
}

/** @param {SpaceStage} stage @param {Empire} e @param {string} id of a species in the hold */
function give(stage, e, id) {
  const slot = stage.ship.cargo.find((c) => c.species.id === id);
  if (!slot) return null;
  const { species } = slot;
  const about = { role: species.role, name: species.name, world: "" };
  if (withYou(e).talk.done.filter((d) => d === "gift").length >= GIFTS) return hear(stage, e, given(e, { ...about, fare: "enough" }));
  const { star, world, fare, worth } = prospects(stage, e, species);
  if (fare === "theirs") return hear(stage, e, given(e, { ...about, fare }));
  const n = Math.min(HANDFUL, slot.count);
  withYou(e).talk.done.push("gift");
  learn(stage, e, "gift");
  judge(stage, e, "gift", `You gave them ${species.name}`, worth * taste(e, species, n));
  release(stage, e, species);
  return hear(stage, e, given(e, { ...about, fare, world: star >= 0 ? (stage.planetOf(star, world)?.name ?? "") : "" }));
}

/** @param {SpaceStage} stage @param {Empire} e */
function warn(stage, e) {
  learn(stage, e, "warn");
  // What stands behind it: the ship's guns, and how much the player holds.
  const { guns, laser, missiles, bombs } = stage.stats;
  const might = 0.75 * Math.min(1, (guns + laser + missiles + bombs) / 60) + 0.25 * Math.min(1, (stage.colonies.length - 1) / 6);
  const cowed = might > 0.22 + 0.5 * e.aggression;
  if (cowed) ofYou(e).shy = stage.time + KEEPS_OFF;
  if (!cowed || e.manner.fierce < 0.5) judge(stage, e, "warned", "You threatened them", cowed ? 0.5 : 1);
  return hear(stage, e, warnedOff(e, cowed));
}

/** Take leave of them. @param {SpaceStage} stage @param {number} id @returns {Heard | null} */
export function part(stage, id) {
  const e = stage.empireOf(id);
  if (!e) return null;
  withYou(e).talk.at = stage.time;
  return hear(stage, e, farewell(e));
}

/** Whether an empire that was warned off by somebody, or that gave them its word on borders, would keep away from a star near them. @param {SpaceStage} stage @param {Empire} e @param {number} star */
export function keepsOff(stage, e, star) {
  const near = (/** @type {number} */ k) => starDistance(stage.galaxy, k, star) <= EMPIRES.reach;
  if (minded(stage, e, stage.you)) for (const k of stage.held.keys()) if (near(k)) return true;
  return stage.empires.some((o) => o !== e && minded(stage, e, o) && o.worlds.some((w) => near(w.star)));
}

/** Whether an empire has reason to settle nowhere near somebody. @param {SpaceStage} stage @param {Empire} e @param {import("../space/ties.js").Party} o */
const minded = (stage, e, o) => viewOf(e, o).shy > stage.time || pactOf(tieOf(e, o), "borders") !== null;
