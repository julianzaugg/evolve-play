// @ts-check
// A building as data: what kind it is, the pieces it is made of and how it is painted. **Its shape is looks only** (the
// user, 2026-12-22): its kind says what it does, holds and costs, so nothing here works anything out from the pieces,
// and the simulation never reads them. Each kind has a plot of its own size, and a design is kept inside it, so that a
// tiny or a sprawling one cannot matter by the ground it takes either. Pure.
//
// Space: x to the front, y up from the ground, z right; one unit is how tall the people stand.

import { add, dot, facing, mul, normalise, turned, unit } from "../build/turn.js";
import { carry, formOf, halfOf, hubOf, into, outOf, plumb, restingOn, settle, tidy } from "../build/pieces.js";
import { placeOf, pointAt } from "../build/loft.js";
import { ROOF_FINISHES, WALL_FINISHES } from "../build/finishes.js";
import { AGES, LAST_AGE, ageIndex, discovery } from "./ages.js";
import { Reader, packPieces } from "../build/pack.js";
import { buildingPart, isBuildingPart } from "./building-parts.js";
import { BUILDINGS, buildingKind, nameOf, signsOf } from "./kinds.js";

export { halfOf } from "../build/pieces.js";
export { BUILDINGS, buildingKind, nameOf } from "./kinds.js";

/** @typedef {import("../build/pieces.js").Piece} Piece */
/** @typedef {import("../build/turn.js").Vec3} Vec3 */
/** @typedef {import("./building-parts.js").BuildingPart} BuildingPart */

/**
 * Colours are 0xRRGGBB; a piece may have its own `coat` over these.
 * @typedef {object} BuildingPaint
 * @property {number} main the walls
 * @property {number} second the roofs, and what trims the walls
 * @property {number} glow lights and fires
 * @property {string} finish what the walls are made of (WALL_FINISHES)
 * @property {string} roof what the roofs are made of (ROOF_FINISHES)
 */

/**
 * @typedef {object} BuildingDesign
 * @property {string} key
 * @property {string} name
 * @property {string} note
 * @property {string} kind one of BUILDINGS
 * @property {number} age which age it is built in (AGES in ages.js): how tall its plot lets it be, and what it may be rebuilt in
 * @property {boolean} [sea] whether it stands on the sea floor, and is made of what there is there
 * @property {readonly Piece[]} pieces
 * @property {BuildingPaint} paint
 */

/** @typedef {import("./kinds.js").BuildingKind} BuildingKind */
/** The ground a building stands on and how high it may go. @typedef {{ long: number, wide: number, tall: number }} Plot */

/** A kind of building as one age has it. @typedef {Omit<BuildingKind, "tall"> & Plot} PlottedKind */

/** Everything a people of an age has room for. @type {Map<string, PlottedKind>} */
const plots = new Map();
for (const k of Object.values(BUILDINGS)) AGES.forEach((_, age) => plots.set(`${k.kind}@${age}`, Object.freeze({ ...k, tall: k.tall[age] })));
/** The plot of a design: the same ground in every age, so a town can be rebuilt where it stands, and higher as people learn to. @param {{ kind: string, age: number }} d */
export const plotOf = (d) => /** @type {PlottedKind} */ (plots.get(`${buildingKind(d.kind).kind}@${d.age}`) ?? plots.get("hut@0"));

/** The first age there is a kind of piece in. @param {string} kind */
export const partAge = (kind) => ageFor(buildingPart(kind).needs);
const ageFor = (/** @type {string | undefined} */ needs) => (needs ? discovery(needs).age : 0);
const stuffAges = [WALL_FINISHES, ROOF_FINISHES].map((list) => new Map(list.map((f) => [f.key, ageFor(f.needs)])));

/** The first age a design could be built in, as it is. @param {Pick<BuildingDesign, "kind" | "pieces" | "paint">} d */
export function ageNeeded(d) {
  let age = Math.max(buildingKind(d.kind).from, stuffAges[0].get(d.paint.finish) ?? 0, stuffAges[1].get(d.paint.roof) ?? 0);
  for (const p of d.pieces) age = Math.max(age, partAge(p.kind), p.coat?.finish ? stuffAges[buildingPart(p.kind).way === "roof" ? 1 : 0].get(p.coat.finish) ?? 0 : 0);
  return age;
}

/** The most pieces, so that a whole town of them can be drawn. */
export const PIECES_MOST = 60;
/** The least and most a side of a solid and a fitting may be. */
export const BUILDING_LIMITS = Object.freeze({ solid: Object.freeze([0.1, 16]), fitting: Object.freeze([0.3, 2.4]) });

const kindOf = buildingPart;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/**
 * A piece kept on its plot: moved in, and made smaller if it cannot fit at all.
 * @param {Piece} p @param {Plot} plot
 * @returns {Piece}
 */
export function onPlot(p, plot) {
  const k = kindOf(p.kind);
  const room = [plot.long / 2, plot.tall / 2, plot.wide / 2];
  if (!k.loft) {
    const at = /** @type {Vec3} */ ([clamp(p.at[0], -room[0], room[0]), clamp(p.at[1], -0.2, plot.tall), clamp(p.at[2], -room[2], room[2])]);
    return at.every((v, i) => v === p.at[i]) ? p : { ...p, at };
  }
  let q = p;
  let half = halfOf(q, k);
  // What stands square to its plot loses only what sticks out; anything else is made smaller as a whole.
  const square = [0, 1, 2].map((j) => turned(p.turn, [j === 0 ? 1 : 0, j === 1 ? 1 : 0, j === 2 ? 1 : 0])).map((a) => a.findIndex((v) => Math.abs(v) > 0.9999));
  if (square.every((i) => i >= 0) && half.some((h, i) => h > room[i] * 1.0001)) {
    q = { ...q, size: /** @type {Vec3} */ (q.size.map((s, j) => Math.min(s, 2 * room[square[j]]))) };
    half = halfOf(q, k);
  }
  const f = Math.min(1, ...half.map((h, i) => room[i] / h));
  if (f < 0.9999) {
    q = { ...q, size: /** @type {Vec3} */ (q.size.map((s) => s * f)) };
    half = halfOf(q, k);
  }
  const at = /** @type {Vec3} */ ([
    clamp(q.at[0], half[0] - room[0], room[0] - half[0]),
    // It may stand a little in the ground, as on a slope.
    clamp(q.at[1], half[1] - 0.35, plot.tall - half[1]),
    clamp(q.at[2], half[2] - room[2], room[2] - half[2]),
  ]);
  return q === p && at.every((v, i) => v === p.at[i]) ? p : { ...q, at };
}

/** Whether a solid still stands straight up. @param {Piece} p */
const upright = (p) => turned(p.turn, [0, 1, 0])[1] > 0.999;
/** How high a piece's foot and its top are. @param {Piece} p @param {BuildingPart} k */
const level = (p, k) => {
  const h = halfOf(p, k)[1];
  return { foot: p.at[1] - h, top: p.at[1] + h };
};

/** Far out enough that rain falls clear of the wall. */
const EAVES = 0.5;

/**
 * Set a piece down on another: a point of its skin and which way that faces. A block on a block stands on it, or by its
 * side on the same floor; a fresh roof takes the size of what it covers; a door goes down to the floor.
 * @param {Piece} was @param {{ point: Vec3, normal: Vec3, on: number, sym: number, hub?: [number, number] }} spot
 * @param {Piece | undefined} under @param {boolean} fresh whether it comes from the palette
 * @returns {Piece}
 */
export function setDown(was, spot, under, fresh) {
  const k = kindOf(was.kind);
  const { point, normal, on, sym } = spot;
  if (sym < 3 && point[2] < 0) {
    // On the left it is worked out as on the right, and seen in the mirror.
    const seen = under && { ...under, at: /** @type {Vec3} */ ([under.at[0], under.at[1], -under.at[2]]) };
    const there = setDown(was, { ...spot, point: [point[0], point[1], -point[2]], normal: [normal[0], normal[1], -normal[2]] }, seen, fresh);
    return sym === 0 && there.at[2] > 0 ? { ...there, sym: -1 } : there;
  }
  if (k.way === "stand") return plumb(settle(was, k, spot), normal);
  const ku = under && kindOf(under.kind);
  /** @type {Piece} */
  const p = { ...was, at: [...was.at], on, sym };
  delete p.hub;
  if (sym >= 3 && under) p.hub = hubOf(under);
  if (k.way === "wall") {
    const flat = Math.hypot(normal[0], normal[2]);
    const out = flat > 0.12 ? unit([normal[0], 0, normal[2]]) : /** @type {Vec3} */ ([1, 0, 0]);
    let at = /** @type {Vec3} */ ([point[0], point[1], point[2]]);
    const floor = under && ku ? Math.max(0, level(under, ku).foot) : 0;
    const s = p.size[0];
    if (k.foot) at[1] = point[1] - floor > 1.75 ? point[1] - 0.6 * s : floor;
    else if (Math.abs(point[1] - floor - 0.78) < 0.13) at[1] = floor + 0.78;
    // Down (or up) the wall with it, where the wall is not straight.
    if (under && ku?.loft?.axis === "y" && upright(under)) {
      const m = placeOf(ku.loft, formOf(under), into(under, point));
      const t = clamp((at[1] + (k.foot ? 0.25 * s : 0) - (under.at[1] - under.size[1] / 2)) / under.size[1], 0.04, 0.96);
      const q = outOf(under, pointAt(ku.loft, formOf(under), t, m.angle, 1));
      at = [q[0], at[1], q[2]];
    }
    if (sym < 3 && Math.abs(at[2]) < 0.14 && Math.abs(out[2]) < 0.35) {
      at[2] = 0;
      out[2] = 0;
    }
    p.at = add(at, /** @type {Vec3} */ (out.map((v) => v * (k.sink ?? 0) * s)));
    p.turn = facing(unit(out), [0, 1, 0]);
    if (p.own) p.turn = normalise(mul(p.turn, p.own));
    return tidy(p, k);
  }
  // Blocks and roofs.
  if (under && ku?.loft && normal[1] > 0.45) {
    const { top } = level(under, ku);
    if (fresh && upright(under) && ku.way === "block") {
      if (k.way === "roof") {
        // As wide as the top of what it covers.
        const over = shareAtTop(under, ku);
        p.size = [under.size[0] * over + EAVES, Math.min(p.size[1], 0.34 * (under.size[0] + under.size[2]) * over * (p.size[1] / 1.4)), under.size[2] * over + EAVES];
        p.turn = under.turn;
      } else if (k.usual[1] > 0.5 && under.size[1] > 0.5) {
        p.size = [Math.min(p.size[0], under.size[0]), p.size[1], Math.min(p.size[2], under.size[2])];
        p.turn = under.turn;
      }
    }
    const half = halfOf(p, k);
    p.at = [point[0], (ku.way === "roof" ? point[1] - 0.25 * half[1] : top - 0.02) + half[1], point[2]];
    // It catches on the middle of what it stands on.
    for (const i of [0, 2]) if (Math.abs(p.at[i] - under.at[i]) < 0.16 * under.size[i] + (fresh && k.way === "roof" ? under.size[i] : 0)) p.at[i] = under.at[i];
  } else if (under && ku) {
    if (fresh && k.way === "block" && k.usual[1] > 0.5) {
      // A wing is smaller than what it is built on to.
      const f = Math.min(1, (0.62 * Math.min(under.size[0], under.size[2])) / Math.max(p.size[0], p.size[2]));
      p.size = [p.size[0] * f, Math.min(p.size[1], under.size[1] * 0.86), p.size[2] * f];
    }
    const half = halfOf(p, k);
    const out = unit([normal[0], 0, normal[2]]);
    const reach = Math.abs(out[0]) * half[0] + Math.abs(out[2]) * half[2];
    p.at = add(point, /** @type {Vec3} */ (out.map((v) => v * (reach - 0.03))));
    p.at[1] = k.way === "roof" ? point[1] : Math.max(-0.05, level(under, ku).foot) + half[1];
    for (const i of [0, 2]) if (Math.abs(out[i]) < 0.3 && Math.abs(p.at[i] - under.at[i]) < 0.1 * under.size[i] + 0.06) p.at[i] = under.at[i];
  }
  if (sym < 3 && Math.abs(p.at[2]) < 0.1) p.at[2] = 0;
  return tidy(p, k);
}

/** How wide a block is near its top, against its full size. @param {Piece} p @param {BuildingPart} k */
function shareAtTop(p, k) {
  const loft = /** @type {import("../build/loft.js").Loft} */ (k.loft);
  if (loft.axis !== "y") return 1;
  const a = pointAt(loft, { ...formOf(p), bend: 0 }, 0.9, 0, 1);
  return clamp((2 * Math.abs(a[0])) / p.size[0], 0.3, 1.9);
}

/**
 * Set a piece on the bare ground of the plot.
 * @param {Piece} was @param {number} x @param {number} z @param {number} sym
 * @returns {Piece}
 */
export function onEarth(was, x, z, sym) {
  const k = kindOf(was.kind);
  if (k.way === "stand") return settle(was, k, { point: [x, 0, z], normal: [0, 1, 0], on: -1, sym });
  /** @type {Piece} */
  const p = { ...was, at: [x, 0, z], on: -1, sym };
  delete p.hub;
  if (k.loft) p.at[1] = halfOf(p, k)[1] - 0.03;
  if (k.way === "wall" && !p.own) p.turn = facing([1, 0, 0], [0, 1, 0]);
  for (const i of [0, 2]) if (Math.abs(p.at[i]) < 0.22) p.at[i] = 0;
  return tidy(p, k);
}

/**
 * Put a changed piece back among the others: what rests on it goes along, and a roof goes on covering what it covers.
 * @param {readonly Piece[]} pieces @param {Piece} now @param {Plot} plot
 * @returns {Piece[]}
 */
export function carryBuilding(pieces, now, plot) {
  const was = pieces.find((p) => p.id === now.id);
  if (was && kindOf(was.kind).loft && upright(now) && now.at === was.at && now.size[1] !== was.size[1]) {
    // Made bigger or smaller where it is, it goes on standing where it stood.
    now = { ...now, at: [now.at[0], now.at[1] + (now.size[1] - was.size[1]) / 2, now.at[2]] };
  }
  const kept = onPlot(now, plot);
  let out = carry(pieces, kept, kindOf);
  if (!was || !kindOf(was.kind).loft) return out;
  // A wing built on beside it stays on the same floor, with all that is on it.
  const [floorWas, floor] = [was, kept].map((p) => level(p, kindOf(p.kind)).foot);
  for (const wing of pieces) {
    if (wing.on !== now.id || kindOf(wing.kind).way !== "block" || Math.abs(level(wing, kindOf(wing.kind)).foot - floorWas) > 0.1) continue;
    const there = /** @type {Piece} */ (out.find((p) => p.id === wing.id));
    const lift = floor - floorWas + wing.at[1] - there.at[1];
    if (Math.abs(lift) < 1e-6) continue;
    const all = restingOn(out, wing.id).add(wing.id);
    out = out.map((p) => (all.has(p.id) ? { ...p, at: [p.at[0], p.at[1] + lift, p.at[2]] } : p));
  }
  const grown = [0, 2].map((i) => kept.size[i] / was.size[i]);
  if (grown.every((g) => Math.abs(g - 1) < 1e-6)) return out;
  return out.map((p) => {
    if (p.on !== now.id || kindOf(p.kind).way !== "roof" || Math.abs(dot(turned(p.turn, [1, 0, 0]), turned(kept.turn, [1, 0, 0]))) < 0.99) return p;
    return { ...p, size: /** @type {Vec3} */ ([p.size[0] * grown[0], p.size[1], p.size[2] * grown[1]]) };
  });
}

/** Whether something on it says what it is for. @param {Pick<BuildingDesign, "kind" | "sea" | "pieces">} d */
export const tellsItsTrade = (d) => d.pieces.some((p) => signsOf(d.kind, d.sea).signs.includes(p.kind));

/** The sign a kind goes by in an age: the newest there is. @param {string} kind @param {number} age @param {boolean} [sea] */
export const signKind = (kind, age, sea) => /** @type {string} */ (signsOf(kind, sea).stands.filter((s) => partAge(s) <= age).at(-1));

/**
 * The sign its kind is known by, for a design that has none: it stands at the corner of the plot, in the same paint.
 * @param {BuildingDesign} d
 * @returns {Piece | null}
 */
export function signFor(d) {
  if (tellsItsTrade(d)) return null;
  const plot = plotOf(d);
  const kind = signKind(d.kind, d.age, d.sea);
  const id = d.pieces.reduce((m, p) => Math.max(m, p.id + 1), 0);
  return { id, kind, at: [plot.long / 2 - 0.45, 0, plot.wide / 2 - 0.45], turn: [0, 0, 0, 1], size: [...kindOf(kind).usual], form: [0, 0, 0], sym: 0, on: -1 };
}

const reader = new Reader("building");

/** A design as a short text, for a link or to keep. @param {BuildingDesign} d */
export const packBuilding = (d) => JSON.stringify([2, d.kind, d.name, packPieces(d.pieces, kindOf), d.paint, AGES[d.age].key, ...(d.sea ? ["sea"] : [])]);

/** The design in a text, whoever wrote it: throws if it is not one. @param {string} text @returns {BuildingDesign} */
export function unpackBuilding(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || (data[0] !== 1 && data[0] !== 2) || typeof data[1] !== "string" || !Object.hasOwn(BUILDINGS, data[1])) reader.refuse();
  const kind = data[1];
  const pieces = reader.pieces(data[3], { isKind: isBuildingPart, most: PIECES_MOST, far: 20, size: 16 });
  const said = data[4] ?? {};
  const paint = { main: reader.colour(said.main), second: reader.colour(said.second), glow: reader.colour(said.glow), finish: String(said.finish).slice(0, 20), roof: String(said.roof).slice(0, 20) };
  // Never earlier than what it is made of; the first texts did not say.
  const age = Math.min(LAST_AGE, Math.max(ageIndex(data[5]), ageNeeded({ kind, pieces, paint })));
  const plot = plotOf({ kind, age });
  const sea = data[6] === "sea";
  return { key: "own", kind, age, ...(sea ? { sea } : {}), name: String(data[2]).slice(0, 24) || nameOf(kind, age, sea), note: "", pieces: pieces.map((p) => onPlot(p, plot)), paint };
}
