// @ts-check
// Buildings that make themselves: a ready design of each kind for any people, in any place and any age, so nobody has to
// design one, and other peoples' towns look like theirs. What there is to build with and what the weather asks for give
// the style, the age the materials and the plan, the body the doors and the way up, a people's own designs the house
// style, and the seed the rest. Pure.

import { hueColour } from "../build/finishes.js";
import { LAST_AGE } from "./ages.js";
import { BUILDINGS, ageNeeded, buildingKind, nameOf, partAge, plotOf } from "./building.js";
import { BUILDING_PARTS, buildingPart, thereIs } from "./building-parts.js";
import { LOOKS, SEA_STYLES, STYLE_NAMES, stylesOf } from "./looks.js";
import { ANYBODY } from "./people.js";
import { ENGINE, SAIL, STEAM } from "./plans/city-plans.js";
import { WAYS } from "./plans/first-homes.js";
import { EARTH, FIRES, FORGE } from "./plans/tribe-plans.js";
import { inAge, rebuilt } from "./rebuild.js";
import { Site } from "./site.js";

export { SEA_STYLES, STYLES, stylesOf } from "./looks.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("./people.js").People} People */
/** @typedef {import("./building.js").BuildingDesign} BuildingDesign */
/** @typedef {import("./looks.js").Look} Look */
/** @typedef {import("./plans/first-homes.js").Style} Style */
/** What a place is like, each 0..1. @typedef {{ warm: number, wet: number }} Climate */
/** What a people's own designs have in common. @typedef {Partial<Pick<Look, "block" | "top" | "window" | "door" | "finish" | "roof">> & { main?: number, second?: number, crest?: string, detail?: string }} House */
/** @typedef {{ style?: Style, hue?: number, house?: House, age?: number, sea?: boolean }} Wishes `sea` for one on the sea floor, in a way of building of the sea's own */

/** By age. @type {readonly Readonly<Record<string, import("./plans/tribe-plans.js").Plan>>[]} */
const PLANS = [FIRES, EARTH, FORGE, SAIL, STEAM, ENGINE];

/** What a people of a place would build of. @param {Climate} c @param {Rng} rng @param {boolean} [sea] @returns {Style} */
export function styleOf({ warm, wet }, rng, sea = false) {
  // Coral wants warm water; weed grows best in cool.
  if (sea) return rng.pick(warm > 0.6 ? ["reef", "reef", "shell"] : warm < 0.35 ? ["rock", "weed"] : [...SEA_STYLES]);
  if (warm < 0.33) return wet < 0.35 ? "tent" : "turf";
  if (warm > 0.64) return wet > 0.55 ? "stilts" : wet < 0.42 ? "mud" : rng.pick(["round", "mud"]);
  return wet < 0.3 ? "tent" : wet > 0.66 ? "round" : rng.pick(["timber", "round"]);
}

/** A colour a little to one side of another. @param {readonly [number, number, number]} c @param {Rng} rng */
const near = ([h, s, l], rng) => hueColour(h + rng.range(-7, 7), Math.max(0, s + rng.range(-0.06, 0.06)), Math.max(0.1, Math.min(0.92, l + rng.range(-0.05, 0.05))));

/** What is painted rather than built, and so wears a people's own colour. */
const PAINTED = new Set(["band", "banner", "flags", "shield", "awning", "bulb", "stall", "neon", "lightstrip", "canopy", "flagpole", "booksign", "scalesign", "sunsign"]);

/**
 * A building ready to stand.
 * @param {Rng} rng @param {string} kind one of BUILDINGS @param {People} [people] @param {Climate} [climate] @param {Wishes} [wishes] in the second age, unless it says
 * @returns {BuildingDesign}
 */
export function readyBuilding(rng, kind, people = ANYBODY, climate = { warm: 0.5, wet: 0.5 }, wishes = {}) {
  const { house = {} } = wishes;
  const { from } = buildingKind(kind);
  const age = Math.max(from, Math.min(LAST_AGE, wishes.age ?? 1));
  const style = wishes.style ?? styleOf(climate, rng.fork("style"), wishes.sea);
  const sea = SEA_STYLES.includes(style);
  const { main: _m, second: _s, crest, detail, ...shapes } = house;
  const look = { ...LOOKS[style][age], ...shapes };
  const pieces = rng.fork("pieces");
  // Who swims goes in by any door.
  const b = new Site(plotOf({ kind, age }), sea ? { ...people, climbs: true } : people, { age, style, look, rng: pieces });
  const plan = PLANS[age][kind];
  if (plan) plan(b);
  else {
    WAYS[style](b, pieces, kind === "hall" ? 1.62 : 1);
    if (kind === "hall") b.ground(sea ? "conch" : "totem", b.plot.long / 2 - 0.35, b.plot.wide / 2 - 0.9, { sym: 1, size: 1.1 });
  }
  adorn(b, crest, detail);
  if (sea) garden(b, pieces);
  const hue = wishes.hue ?? rng.range(0, 360);
  const flag = { main: hueColour(hue, 0.55, 0.5), second: hueColour(hue + 40, 0.5, 0.74) };
  const [main, second] = [near(look.main, rng), near(look.second, rng)];
  /** @type {BuildingDesign} */
  const d = {
    key: "ready", name: nameOf(kind, age, sea), note: "", kind, age, ...(sea ? { sea } : {}),
    pieces: b.done().map((p) => (PAINTED.has(p.kind) ? { ...p, coat: { ...flag, ...p.coat } } : p)),
    paint: { main: house.main ?? main, second: house.second ?? second, glow: hueColour(38, 0.95, 0.62), finish: look.finish, roof: look.roof },
  };
  return inAge(d, age, { keep: true });
}

/** Something growing in the back corners of a plot, where there is room. @param {Site} b @param {Rng} rng */
function garden(b, rng) {
  const [x, z] = [b.plot.long / 2 - 0.4, b.plot.wide / 2 - 0.4];
  const clear = (/** @type {number} */ s) => !b.pieces.some((p) => Math.abs(p.at[0] + x) < p.size[0] / 2 + 0.4 && Math.min(Math.abs(p.at[2] - s * z), Math.abs(-p.at[2] - s * z)) < p.size[2] / 2 + 0.4);
  for (const s of [1, -1]) if (clear(s) && b.pieces.length < 56) b.ground(rng.pick(["kelp", "kelp", "coralbush", "seafan"]), -x, s * z, { size: rng.range(0.7, 1), dials: [rng.range(-0.4, 0.3), rng.range(-0.4, 0.3)] });
}

/** What a people may set on a ridge or a point, and hang on a wall, as its own mark. */
const CRESTS = Object.freeze(["horns", "poles", "finial", "sunsign", "floats"]);
const DETAILS = Object.freeze(["band", "shield", "beams", "lantern", "lightstrip", "fins", "glowpod"]);
/** Openings that are neither a plain window nor a door. */
const SPECIAL = Object.freeze(["rose", "dormer", "bay", "skylight", "skyhatch"]);

/** Puts a people's own marks on a building that has none of the kind: one on its largest roof, one on its largest room. @param {Site} b @param {string} [crest] @param {string} [detail] */
function adorn(b, crest, detail) {
  const bulk = (/** @type {import("../build/pieces.js").Piece} */ p) => p.size[0] * p.size[1] * p.size[2];
  const largest = (/** @type {"block" | "roof"} */ way) => b.pieces.reduce((/** @type {number} */ best, p, i) => (buildingPart(p.kind).way === way && buildingPart(p.kind).loft && p.size[1] > 0.5 && (best < 0 || bulk(p) > bulk(b.pieces[best])) ? i : best), -1);
  if (crest && !b.pieces.some((p) => p.kind === crest)) {
    const roof = largest("roof");
    if (roof >= 0) {
      const on = b.pieces.findIndex((p) => p.on === roof && CRESTS.includes(p.kind));
      if (on >= 0) b.pieces[on] = { ...b.pieces[on], kind: crest };
      else if (!b.pieces.some((p) => p.on === roof && buildingPart(p.kind).tab === "signs")) b.crest(crest, roof, 1);
    }
  }
  if (detail && !b.pieces.some((p) => p.kind === detail)) {
    const room = largest("block");
    if (room >= 0 && b.pieces[room].size[1] > 1) b.face(detail, room, "side", 0, { up: b.pieces[room].size[1] - 0.18, size: 0.9 });
  }
}

/** One of each style, for the shelf. @param {Rng} rng @param {string} kind @param {People} [people] @param {Wishes} [wishes] */
export const readyBuildings = (rng, kind, people = ANYBODY, wishes = {}) =>
  stylesOf(wishes.sea).map((style) => ({ ...readyBuilding(rng.fork(style), kind, people, undefined, { ...wishes, style }), key: `ready-${style}`, note: STYLE_NAMES[style] }));

const BLOCKS = ["room", "softroom", "round", "batter", "jetty", "ribbed", "hive", "slab", "wedge", "barnacle", "sponge", "bubble"];
const TOPS = ["gable", "hip", "pyramid", "cone", "hat", "pagoda", "cap", "bulb", "barrel", "leaf", "greatdome", "mansard", "saucer", "plate", "deck", "scallop", "whorl", "jelly"];
const FIRST = ["Old", "Little", "Crooked", "Warm", "High", "Quiet", "Red", "Sunny", "Far", "Mossy"];
const LAST = ["house", "nook", "lodge", "burrow", "corner", "roost", "gable", "hearth"];

/** Any building at all, in no one's style: for "Surprise me". @param {Rng} rng @param {string} kind @param {People} [people] @param {number} [age] @param {boolean} [sea] @returns {BuildingDesign} */
export function chanceBuilding(rng, kind, people = ANYBODY, age = 1, sea = false) {
  const at = Math.max(age, buildingKind(kind).from);
  const there = (/** @type {readonly string[]} */ list) => list.filter((k) => partAge(k) <= at && thereIs(buildingPart(k), sea));
  const blocks = there(BLOCKS);
  const windows = there(BUILDING_PARTS.filter((p) => p.tab === "openings" && !p.foot && !SPECIAL.includes(p.kind)).map((p) => p.kind));
  // The newest and the plainest, as chance has it, and some of a people's own.
  const style = rng.pick(stylesOf(sea));
  const hue = rng.range(0, 360);
  /** @type {House} */
  const house = rng.chance(0.2) ? {} : {
    block: rng.pick(blocks),
    top: rng.pick(there(TOPS)),
    window: rng.pick(windows.slice(-6)),
    ...(rng.chance(0.65) ? { main: hueColour(hue, rng.range(0.2, 0.55), rng.range(0.5, 0.82)), second: hueColour(hue + rng.pick([150, 180, 30, -40]), rng.range(0.35, 0.7), rng.range(0.32, 0.55)) } : {}),
  };
  const d = readyBuilding(rng, kind, people, undefined, { style, house, age: at });
  const other = LOOKS[rng.pick(stylesOf(sea))][at];
  return { ...d, key: "own", name: `${rng.pick(FIRST)} ${rng.pick(LAST)}`, paint: { ...d.paint, finish: rng.pick([d.paint.finish, other.finish]), roof: rng.pick([d.paint.roof, other.roof]) } };
}

/**
 * What a people's own designs have in common: the walls, roofs, doors and windows they use most, and the stuffs and colours of the first. It goes into
 * every building they did not design ("One style for a people").
 * @param {readonly BuildingDesign[]} designs the ones designed by hand
 * @returns {House}
 */
export function houseStyle(designs) {
  if (!designs.length) return {};
  /** @param {(p: import("../build/pieces.js").Piece) => number} weigh */
  const most = (weigh) => {
    /** @type {Map<string, number>} */
    const sum = new Map();
    for (const d of designs) for (const p of d.pieces) sum.set(p.kind, (sum.get(p.kind) ?? 0) + weigh(p));
    const [best] = [...sum].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    return best?.[0];
  };
  const bulk = (/** @type {import("../build/pieces.js").Piece} */ p) => p.size[0] * p.size[1] * p.size[2];
  const block = most((p) => (BLOCKS.includes(p.kind) ? bulk(p) : 0));
  const top = most((p) => (TOPS.includes(p.kind) ? bulk(p) : 0));
  const window = most((p) => (buildingPart(p.kind).tab === "openings" && !buildingPart(p.kind).foot && !SPECIAL.includes(p.kind) ? 1 : 0));
  const door = most((p) => (buildingPart(p.kind).tab === "openings" && buildingPart(p.kind).foot && !["burrow", "shopfront", "rollerdoor"].includes(p.kind) ? 1 : 0));
  const crest = most((p) => (CRESTS.includes(p.kind) ? 1 : 0));
  const detail = most((p) => (DETAILS.includes(p.kind) ? 1 : 0));
  // Painted and built as their homes are, or as whatever comes first in the list of kinds.
  const { main, second, finish, roof } = designs[0].paint;
  return { ...(block ? { block } : {}), ...(top ? { top } : {}), ...(window ? { window } : {}), ...(door ? { door } : {}), main, second, finish, roof, ...(crest ? { crest } : {}), ...(detail ? { detail } : {}) };
}

/** What a people has designed by hand: by kind, then by age. @typedef {Readonly<Record<string, Readonly<Record<number, BuildingDesign>>>>} TownBook */
/** Whose town it is. @typedef {{ people?: People, style?: Style, hue?: number, sea?: boolean, seed: string, rng: (name: string) => Rng }} Townsfolk */

/** A people's own style by an age: what they last designed of each kind up to then, as they would build it now. @param {TownBook} book @param {number} age @returns {House} */
export function styleBy(book, age) {
  /** @type {BuildingDesign[]} */
  const before = [];
  for (const k of Object.keys(BUILDINGS)) {
    for (let a = age; a >= 0; a--) {
      if (!book[k]?.[a]) continue;
      before.push(inAge(book[k][a], age));
      break;
    }
  }
  return houseStyle(before);
}

/** A people's last own design of a kind before an age, rebuilt in it; null for none. @param {TownBook} book @param {string} kind @param {number} age @param {number} [back] how many ages back to look */
export function earlier(book, kind, age, back = age) {
  for (let a = age - 1; a >= age - back && a >= 0; a--) {
    const d = book[kind]?.[a];
    if (d) return rebuilt(d, age);
  }
  return null;
}

/** One colour for a people's flags, whoever's. @param {Townsfolk} o */
const flagOf = ({ hue, seed, rng }) => hue ?? rng(`${seed}-flag`).range(0, 360);

/**
 * What a people builds of a kind in an age: its own design, or its own of the age before rebuilt, or one made for it in
 * the style of whatever it did design. Only the age before, or the first hut would still be a hut among towers: later on
 * the style goes on, in buildings of that age's own size.
 * @param {TownBook} book @param {string} kind @param {number} age @param {Townsfolk} o
 * @returns {{ design: BuildingDesign, own: boolean }} `own` when it was designed for this very age
 */
export function townDesign(book, kind, age, o) {
  const { people = ANYBODY, style, sea, seed, rng } = o;
  const mine = book[kind]?.[age];
  if (mine) return { design: mine, own: true };
  return { design: earlier(book, kind, age, 1) ?? readyBuilding(rng(`${seed}-${kind}`), kind, people, undefined, { age, style, sea, hue: flagOf(o), house: styleBy(book, age) }), own: false };
}

/**
 * A few other ways the same people might build a kind, all of them recognisably theirs: their style on another people's
 * way of building, or their walls under another roof; and before those the last one they designed, rebuilt. None while they have designed nothing.
 * @param {TownBook} book @param {string} kind @param {number} age @param {Townsfolk} o
 * @returns {BuildingDesign[]}
 */
export function suggestions(book, kind, age, o) {
  const { people = ANYBODY, sea, style = sea ? "reef" : "timber", seed, rng } = o;
  const house = styleBy(book, age);
  if (house.main === undefined) return [];
  const { block: _b, top: _t, ...rest } = house;
  const elsewhere = stylesOf(sea).filter((s) => s !== style);
  const unlike = elsewhere.filter((s) => LOOKS[s][age].block !== house.block);
  const others = unlike.length ? unlike : elsewhere;
  const at = Object.keys(BUILDINGS).indexOf(kind);
  /** Their roof on other walls, their walls under another roof, and only their colours, stuffs and marks. @type {{ style: Style, house: House }[]} */
  const ways = [
    { style: others[at % others.length], house: { ...rest, top: house.top } },
    { style: others[(at + 1) % others.length], house: { ...rest, block: house.block } },
    { style: others[(at + 2) % others.length], house: { ...rest, main: house.second, second: house.main } },
  ];
  const old = earlier(book, kind, age);
  const made = ways.map((w, i) => {
    for (const k of /** @type {const} */ (["top", "block"])) if (!w.house[k]) delete w.house[k];
    return readyBuilding(rng(`${seed}-${kind}-${i}`), kind, people, undefined, { age, hue: flagOf(o), ...w });
  });
  return old ? [{ ...old, note: "Your earlier one, rebuilt" }, ...made] : made;
}

export { ageNeeded };
