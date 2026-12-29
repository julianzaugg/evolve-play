// @ts-check
// How a war between two other peoples goes in the Space stage. It is settled by a slow rule and never flown out:
// each side sends raiders when it is ready, as it does against the player, and whether they get through follows
// from the people behind them, how their ships are armed (src/core/space/arms.js), the goods they have, their temper and how far they have come. The same rule holds
// whether the player looks on or not (pillar 7). What a raid does to a city is what it does to a colony of the
// player's that nobody defends. See docs/design/space-among.md.

import { mightOf } from "../space/arms.js";
import { EMPIRES, FIRST_PEOPLE } from "../space/empires.js";
import { starDistance, starName } from "../space/galaxy.js";
import { batter, PEACE, ROUTE } from "../space/pacts.js";
import { called, tieOf, viewOf } from "../space/ties.js";
import { judge, plate, waylay } from "./space-empires.js";
import { news } from "./space-news.js";
import { both } from "./space-pacts.js";
import { plunder, prizes } from "./space-routes.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("./space.js").WorldState} WorldState */
/** @typedef {import("./space.js").City} City */
/** @typedef {import("../space/empires.js").Empire} Empire */

export const WAR = Object.freeze({
  /** What raiders are worth: at the least, and for each world full of people behind them. */
  few: 0.25,
  behind: 0.25,
  /** What plating adds to them, and how many light years halve them. */
  plated: 1.4,
  tires: 90,
  /** What defends a world: its own guns at the least, for each full city, and for each world full of people behind it. */
  guns: 0.35,
  city: 0.9,
  helps: 0.05,
  shield: 1.7,
  /** Light years farther a home seems than it is: it is the last thing anybody goes for. */
  home: 60,
  /** What is left of a city after a raid that got through, and under a shield; below the least it falls. */
  leaves: 0.45,
  covered: 0.8,
  falls: 0.1,
  /** What it takes out of a side to be beaten back, and to be raided. */
  repelled: 0.15,
  raided: 0.12,
});

/** Seconds between two raids of a people's, sooner the quicker its temper. @param {Empire} e */
export const raidsEvery = (e) => 260 - 120 * e.aggression;

/** A war between two goes on for a while. @param {SpaceStage} stage @param {Empire} e @param {Empire} o @param {number} dt @param {boolean} before whether this was before the player came, and has all been built up again since */
export function wage(stage, e, o, dt, before) {
  for (const [who, whom] of both(e, o)) {
    const view = viewOf(who, whom);
    view.raid -= dt;
    if (view.raid > 0) continue;
    view.raid = raidsEvery(who);
    if (before) {
      const tie = tieOf(e, o);
      batter(tie, viewOf(whom, who), WAR.raided);
      batter(tie, view, WAR.repelled / 2);
    } else strike(stage, who, /** @type {Empire} */ (whom));
  }
}

/** How many worlds full of people an empire has. @param {SpaceStage} stage @param {Empire} e */
export function peopleOf(stage, e) {
  let sum = 0;
  for (const w of e.worlds) sum += peopleAt(stage, e, w);
  return sum;
}

/** How full of an empire's people a world is: a world nobody has changed is as the seed made it, whoever has looked. @param {SpaceStage} stage @param {Empire} e @param {{ star: number, world: number }} w */
function peopleAt(stage, e, w) {
  const s = stage.worlds.get(`${w.star}:${w.world}`);
  if (s?.touched) return s.cities.reduce((a, c) => a + (c.owner === e.id && c.fallen < 2 ? c.pop : 0), 0);
  return w.star === e.home.star && w.world === e.home.world ? FIRST_PEOPLE.home * FIRST_PEOPLE.cities : FIRST_PEOPLE.away;
}

/** One side's raiders go out, for a freighter or for a world. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function strike(stage, who, whom) {
  if (stage.among.chance(ROUTE.tempts)) {
    // A freighter to the player is stopped at the player's end, where it can be helped.
    if (!stage.raids.length && prizes(stage, who).includes(whom)) return waylay(stage, who, whom);
    const other = stage.empires.find((q) => q !== who && q !== whom && tieOf(whom, q).route?.sailing);
    if (other) return plunder(stage, who, whom, other);
  }
  const at = target(stage, who, whom);
  if (!at) return;
  const tie = tieOf(who, whom);
  const key = `${at.star}:${at.world}`;
  const force = ((WAR.few + WAR.behind * peopleOf(stage, who)) * (0.6 + 0.8 * who.aggression) * (plate(who) ? WAR.plated : 1) * mightOf(who.arms.level)) / (1 + at.distance / WAR.tires);
  const wall = (WAR.guns + WAR.city * peopleAt(stage, whom, at) + WAR.helps * peopleOf(stage, whom)) * (whom.shields.includes(key) ? WAR.shield : 1) * mightOf(whom.arms.level);
  if (!stage.among.chance(force / (force + wall))) {
    batter(tie, viewOf(who, whom), WAR.repelled);
    return;
  }
  batter(tie, viewOf(who, whom), -PEACE.spoils);
  batter(tie, viewOf(whom, who), WAR.raided);
  const s = stage.worldAt(at.star, at.world);
  s.touched = true;
  const standing = s.cities.filter((c) => c.owner === whom.id && c.fallen < 2);
  const city = standing[0];
  if (!city) return;
  if (stage.scene?.state === s && city.dir) stage.events.push({ type: "burst", dir: [...city.dir], height: 12, big: true });
  city.pop *= city.cover ? WAR.covered : WAR.leaves;
  city.hp = Math.min(city.hp, stage.cityHull(city));
  if (city.pop < WAR.falls) return fall(stage, who, whom, s, city, standing.length === 1);
  news(stage, who, whom, 2, `Raiders of ${called(who)} have struck ${stage.planetOf(at.star, at.world)?.name}, a world of ${called(whom)}`);
}

/** The world raiders make for: the one they are already fighting over, else one of the nearest. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom */
function target(stage, who, whom) {
  const view = viewOf(who, whom);
  const all = whom.worlds
    .map((w) => ({ ...w, distance: Math.min(...who.worlds.map((v) => starDistance(stage.galaxy, v.star, w.star))), last: w.star === whom.home.star && w.world === whom.home.world ? WAR.home : 0 }))
    .sort((a, b) => a.distance + a.last - b.distance - b.last || a.star - b.star);
  const same = all.find((w) => `${w.star}:${w.world}` === view.front);
  const at = same ?? (all.length ? stage.among.pick(all.slice(0, 3)) : null);
  view.front = at ? `${at.star}:${at.world}` : "";
  return at;
}

/** A city falls: it is kept, or burnt, the more likely the more its enemy lives by its teeth. @param {SpaceStage} stage @param {Empire} who @param {Empire} whom @param {WorldState} s @param {City} city @param {boolean} last whether it was the last one there */
function fall(stage, who, whom, s, city, last) {
  viewOf(who, whom).front = "";
  const near = who.worlds.some((v) => starDistance(stage.galaxy, v.star, s.star) <= EMPIRES.reach * 1.5);
  if (!last || !near || who.worlds.length >= EMPIRES.most || !stage.among.chance(1 - 0.6 * who.manner.fierce)) return stage.ruin(s, city, who);
  Object.assign(city, { owner: who.id, fallen: 0, quiet: 0, cover: 0, shield: 0 });
  who.worlds.push({ star: s.star, world: s.world });
  judge(stage, whom, "took", `{S} took ${city.name}`, 1, who);
  news(stage, who, whom, 3, `${called(who, true)} have taken ${city.name}, at ${starName(stage.galaxy, s.star)}, from ${called(whom)}`);
  stage.checkHold(s, whom.id);
}
