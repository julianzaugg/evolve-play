// @ts-check
// What the other empires do in the Space stage: how they take what the player does, when they go to war, how
// they spread and where they raid. Who they are is in src/core/space/empires.js. Pure.

import { forget, moodOf, relationOf, remember, WAR_AT } from "../people/deeds.js";
import { ARMS, learnArms, mightOf } from "../space/arms.js";
import { EMPIRES, nextWorld } from "../space/empires.js";
import { starDistance, starName } from "../space/galaxy.js";
import { BURN, GOOD_KEYS, HEAVY, loadsOf, make, makes, sourceAt, STORE_MOST } from "../space/goods.js";
import { memoryOf, minds, notices } from "../space/manner.js";
import { batter, PEACE, ROUTE } from "../space/pacts.js";
import { called, ofYou, tieOf, viewOf, withYou, worded } from "../space/ties.js";
import { tickAsks } from "./space-asks.js";
import { call, keepsOff } from "./space-contact.js";
import { news } from "./space-news.js";
import { breakWord, dissolve, tickPacts } from "./space-pacts.js";
import { prizes, robbed } from "./space-routes.js";
import { tend } from "./space-tending.js";
import { raidsEvery } from "./space-wars.js";
import { cover } from "./space-works.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ties.js").Party} Party */
/** @typedef {import("../people/deeds.js").DeedKey} DeedKey */

/**
 * An empire learns of something somebody did, and takes it by its own manner; past a point it goes to war.
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {DeedKey} kind
 * @param {string} text what was done, in words that fit whoever did it: "{S} burnt Teshoa" (`worded`)
 * @param {number} [by] how much of it was done, 1 the usual
 * @param {Party} [doer] who did it, the player if left out
 */
export function judge(stage, e, kind, text, by = 1, doer = stage.you) {
  const tie = tieOf(e, doer);
  const view = viewOf(e, doer);
  const mood = moodOf(relationOf(view.deeds));
  const said = worded(doer, text);
  const got = remember(view.deeds, kind, minds(e.manner, kind) * by, said, stage.time);
  if (!got) return;
  const relation = relationOf(view.deeds);
  const now = moodOf(relation);
  if (kind === "took" || kind === "burnt") batter(tie, view, PEACE.city);
  // Only a harm starts a war: a kindness to somebody still sore from the last one does not.
  if (tie.war || relation > WAR_AT || got.change >= 0) {
    if (!doer.id) stage.events.push({ type: "deed", kind, empire: e.id, name: e.name, text: said, worth: Math.round(got.change), fresh: got.fresh, mood: now, turned: now !== mood });
    return;
  }
  // They had cause, so it is no broken word of theirs.
  dissolve(stage, e, doer);
  goToWar(stage, e, doer);
  if (doer.id) news(stage, e, doer, 3, `${called(e, true)} are at war with ${called(doer)}. ${said}`);
  else stage.events.push({ type: "war", empire: e.id, name: e.name, text: said });
}

/** From now on two peoples are at war. @param {SpaceStage} stage @param {Empire} e who begins it @param {Party} o */
export function goToWar(stage, e, o) {
  const tie = tieOf(e, o);
  tie.war = true;
  tie.ours.weary = tie.theirs.weary = 0;
  viewOf(e, o).raid = 120 - 60 * e.aggression;
  // Whoever is set upon needs a while longer to get its raiders together.
  if (o.id) viewOf(o, e).raid = 180 - 60 * /** @type {Empire} */ (o).aggression;
}

/**
 * The player attacks a city of an empire's. In a war it is no news.
 * @param {SpaceStage} stage
 * @param {number} id
 * @param {string} [city]
 */
export function provoke(stage, id, city) {
  const e = stage.empireOf(id);
  if (e) breakWord(stage, e);
  if (e && !withYou(e).war) judge(stage, e, "attacked", city ? `You attacked ${city}` : "You attacked them");
}

/**
 * An animal is lifted from a world: whoever holds it may have seen.
 * @param {SpaceStage} stage
 * @param {number} star
 * @param {number} world
 */
export function lifted(stage, star, world) {
  const e = stage.empireOf(stage.ownerOf(star, world));
  if (e && stage.heed.chance(notices(e.manner))) judge(stage, e, "animals", `You took animals from ${stage.planetOf(star, world)?.name}`);
}

/**
 * Something is done to a world, which its holder, if it has one, takes well or ill.
 * @param {SpaceStage} stage
 * @param {number} star
 * @param {number} world
 * @param {"brought" | "improved" | "spoiled" | "scorched"} kind
 * @param {string} [species] what was brought
 * @param {number} [by] who did it, the player if left out
 */
export function touched(stage, star, world, kind, species, by = 0) {
  const e = stage.empireOf(stage.ownerOf(star, world));
  const doer = by ? stage.empireOf(by) : stage.you;
  if (!e || !doer || e === doer) return;
  const name = stage.planetOf(star, world)?.name;
  const text = {
    brought: `The ${species} {s} brought live on ${name}`,
    improved: `{S} made ${name} a kinder world`,
    spoiled: `{S} spoiled the climate of ${name}`,
    scorched: `{S} bombed living things on ${name}`,
  }[kind];
  judge(stage, e, kind, text, 1, doer);
}

/** Somebody comes to hold a star: those with worlds in a colony ship's reach of it mind. @param {SpaceStage} stage @param {number} star @param {Party} [who] the player if left out */
export function neighboured(stage, star, who = stage.you) {
  for (const e of stage.empires) {
    if (e === who || !e.worlds.some((w) => starDistance(stage.galaxy, w.star, star) <= EMPIRES.reach)) continue;
    judge(stage, e, "close", `{S} settled close by, at ${starName(stage.galaxy, star)}`, 1, who);
    if (!who.id && !withYou(e).met) call(stage, e, `They saw your colony at ${starName(stage.galaxy, star)}`);
  }
}

/** A city of an empire's is burnt, and all the others hear of it. @param {SpaceStage} stage @param {number} id @param {string} city @param {Party} [doer] the player if left out */
export function burnt(stage, id, city, doer = stage.you) {
  const whose = stage.empireOf(id);
  for (const e of stage.empires) {
    if (e === doer) continue;
    if (e === whose) judge(stage, e, "burnt", `{S} burnt ${city}`, 1, doer);
    else judge(stage, e, "burntOther", `{S} burnt ${city}, a city of the ${whose?.name ?? "others"}`, 1, doer);
  }
}

/** Loads an empire keeps back in peace before it raises another shield, and before it hurries its yards. */
const KEEPS = Object.freeze({ heavy: 3, antimatter: 3 });

/** Whether a people is at war with anybody. @param {SpaceStage} stage @param {Empire} e */
export const atWar = (stage, e) => withYou(e).war || stage.empires.some((o) => o !== e && tieOf(o, e).war);

/** What people use up besides the work on their worlds: seconds a load lasts one world that lives under domes, for want of a sky; and, with a store of what they cannot make over half full, seconds in which they build with as much as lies above. */
const USES = Object.freeze({ domes: 600, freely: 120, every: 30 });

/** Goods are used up by those who have them: so somebody always wants what it cannot make, and a route to them does not choke. @param {SpaceStage} stage @param {Empire} e */
function upkeep(stage, e) {
  const domed = e.worlds.filter((w) => stage.levelAt(w.star, w.world) === 0).length;
  for (const good of GOOD_KEYS) {
    const plenty = makes(stage.galaxy, e.worlds, good) ? 0 : Math.max(0, e.store[good] - STORE_MOST / 2);
    const freely = (plenty * USES.every) / USES.freely;
    e.store[good] = Math.max(Math.min(1, e.store[good]), e.store[good] - (domed * USES.every) / USES.domes - freely);
  }
}

/** How many of its worlds an empire puts under shields: its home, and one more for keen eyes or for a quick temper. @param {Empire} e */
const shieldsMost = (e) => 1 + (e.manner.watchful > 0.6 ? 1 : 0) + (e.aggression > 0.55 ? 1 : 0);

/**
 * An empire's sources work, and it spends what they give as the player might: shields first where it lives. The
 * rest goes into the work on its worlds (space-tending.js).
 * @param {SpaceStage} stage
 * @param {Empire} e
 * @param {number} dt
 */
function keepStore(stage, e, dt) {
  for (const w of e.worlds) {
    const { goods, room } = sourceAt(stage.galaxy, w.star, w.world);
    if (!goods.length) continue;
    // Those of a world it has made better work the better for it.
    const s = stage.worlds.get(`${w.star}:${w.world}`);
    make(e.store, goods, s?.touched ? Math.max(...s.cities.map((c) => (c.owner === e.id ? c.pop : 0))) : room, dt);
  }
  if (Math.floor(stage.time / USES.every) !== Math.floor((stage.time - dt) / USES.every)) upkeep(stage, e);
  if (e.shields.length >= shieldsMost(e) || loadsOf(e.store, "heavy") < HEAVY.loads + (atWar(stage, e) ? 0 : KEEPS.heavy)) return;
  const bare = e.worlds.find((w) => !e.shields.includes(`${w.star}:${w.world}`));
  if (!bare) return;
  const key = `${bare.star}:${bare.world}`;
  e.store.heavy -= HEAVY.loads;
  e.shields.push(key);
  for (const c of stage.worlds.get(key)?.cities ?? []) if (c.owner === e.id && !c.fallen) cover(c);
}

/**
 * Raiders set out for a colony, or for the freighters that call there.
 * @param {SpaceStage} stage
 * @param {Empire} e whose they are
 * @param {number} star
 * @param {number} world
 * @param {boolean} plated
 * @param {Empire | null} [freight] the people whose route they are after
 */
export function raid(stage, e, star, world, plated, freight = null) {
  /** @type {import("./space.js").Raid} */
  const r = { star, world, empire: e.id, until: stage.time + 90, plated, route: freight?.id ?? 0 };
  const route = freight && withYou(freight).route;
  // They stop it as it comes in.
  if (route) Object.assign(route, { held: true, t: Math.max(route.t, 0.94) });
  stage.raids.push(r);
  stage.events.push({ type: "raid", star, world, name: stage.planetOf(star, world)?.name ?? "", system: starName(stage.galaxy, star), by: e.name, arms: ARMS[e.arms.level].label, freight: freight?.name ?? "" });
  // Already there: they come straight in.
  if (stage.scene?.state.star !== star || stage.scene.state.world !== world) return;
  stage.scene.beset(r);
  stage.raids = stage.raids.filter((o) => o !== r);
}

/**
 * How the other empires spread, and raid the player when at war with it.
 * @param {SpaceStage} stage
 * @param {number} dt seconds
 */
export function tickEmpires(stage, dt) {
  for (const e of stage.empires) {
    const tie = withYou(e);
    // While a war lasts nothing is forgotten.
    if (!tie.war) forget(ofYou(e).deeds, dt, memoryOf(e.manner));
    keepStore(stage, e, dt);
    if (learnArms(e, atWar(stage, e), dt)) news(stage, e, null, 2, `${called(e, true)} now arm their ships with ${ARMS[e.arms.level].label}`);
    tend(stage, e, dt);
    tickAsks(stage, e);
    tickPacts(stage, e, dt);
    e.next -= dt;
    if (e.next <= 0) spread(stage, e);
    if (tie.war) menace(stage, e, dt);
  }
  for (const r of [...stage.raids]) if (stage.time >= r.until) land(stage, r);
}

/** A colony ship of an empire's is ready, and settles if there is somewhere to go. @param {SpaceStage} stage @param {Empire} e */
function spread(stage, e) {
  e.next = EMPIRES.every * stage.rng.range(0.7, 1.4);
  const taken = (/** @type {number} */ s) => stage.held.has(s) || stage.rivalAt(s) > 0 || keepsOff(stage, e, s);
  const w = e.worlds.length < EMPIRES.most ? nextWorld(stage.galaxy, e, taken, (star, world) => stage.isBroken(star, world)) : null;
  if (!w) return;
  e.worlds.push(w);
  // With antimatter to spare their yards hurry too.
  if (loadsOf(e.store, "antimatter") > KEEPS.antimatter) {
    e.store.antimatter--;
    e.next = Math.max(1, e.next - (BURN.rush - 1) * BURN.rushes);
  }
  stage.worlds.delete(`${w.star}:${w.world}`);
  stage.events.push({ type: "empire-grows", empire: e.id });
  neighboured(stage, w.star, e);
  // Come within reach of the player, they make themselves known.
  if (!withYou(e).met && [...stage.held.keys()].some((k) => starDistance(stage.galaxy, k, w.star) <= EMPIRES.reach)) call(stage, e, `They have settled near you, at ${starName(stage.galaxy, w.star)}`);
}

/** At war with the player, raiders come for its colonies and its freighters. @param {SpaceStage} stage @param {Empire} e @param {number} dt */
function menace(stage, e, dt) {
  const view = ofYou(e);
  view.raid -= dt;
  if (view.raid > 0) return;
  view.raid = raidsEvery(e);
  const targets = stage.colonies.filter((c) => c.star !== stage.home.star || c.planet !== stage.home.world);
  if (stage.raids.length) return;
  // Freighters under way are easier prey than a city.
  const prey = prizes(stage, e);
  const freight = prey.length && (!targets.length || stage.heed.chance(ROUTE.tempts)) ? stage.heed.pick(prey) : null;
  if (freight) waylay(stage, e, freight);
  else if (targets.length) {
    const near = stage.rng.pick(targets);
    raid(stage, e, near.star, near.planet, plate(e));
  }
}

/** Raiders are plated if there is a load to spare. @param {Empire} e */
export function plate(e) {
  const plated = loadsOf(e.store, "heavy") > 0;
  if (plated) e.store.heavy--;
  return plated;
}

/** Raiders lie in wait for a freighter at the player's end of its route. @param {SpaceStage} stage @param {Empire} e whose they are @param {Empire} freight whose route with the player it flies */
export function waylay(stage, e, freight) {
  const { route } = withYou(freight);
  if (route) raid(stage, e, route.mine.star, route.mine.world, plate(e), freight);
}

/** Raiders whom nobody met have done what they came for. @param {SpaceStage} stage @param {import("./space.js").Raid} r */
function land(stage, r) {
  stage.raids = stage.raids.filter((o) => o !== r);
  const raiders = stage.empireOf(r.empire);
  if (raiders) batter(withYou(raiders), ofYou(raiders), -PEACE.spoils);
  if (r.route) {
    robbed(stage, r.route);
    return;
  }
  const s = stage.worldAt(r.star, r.world);
  const city = s.cities.find((c) => c.owner === 0 && c.fallen < 2);
  if (!city) return;
  // Under a shield most of them live through it; the better the raiders are armed, the fewer.
  city.pop *= 1 - (city.cover ? 0.2 : 0.55) * (raiders ? mightOf(raiders.arms.level) : 1);
  const name = stage.planetOf(r.star, r.world)?.name ?? "";
  if (city.pop < 0.05) stage.ruin(s, city);
  else stage.events.push({ type: "raided", name });
}
