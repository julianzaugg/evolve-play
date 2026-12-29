// @ts-check
// The player's ship as data: a design is a list of pieces, as it is put together in the yard, and everything
// the ship can do is worked out from them, so the ship drawn and the ship flown are the same thing. Nothing is
// free (pillar 2): every piece has mass, a hull's mass is its room and its skin, a broad front drags, and all
// of it is paid for in speed, in quickness, in energy for each light year and in the yard's time. Pure.

import { copiesOf, joined, wayAt } from "../build/pieces.js";
import { measure } from "../build/measure.js";
import { Reader, packPieces } from "../build/pack.js";
import { turned } from "../build/turn.js";
import { BULK, isShipPart, POWER_KEYS, shipPart } from "./ship-parts.js";
import { READY_SHIPS } from "./ready-ships.js";

/** @typedef {import("../build/pieces.js").Piece} Piece */

/**
 * Colours are 0xRRGGBB; a piece may have its own `coat` over these.
 * @typedef {object} ShipPaint
 * @property {number} main
 * @property {number} second stripes, undersides and trim
 * @property {number} glow lights and flames
 * @property {string} finish one of FINISHES (src/core/build/finishes.js)
 */

/**
 * @typedef {object} ShipDesign
 * @property {string} key
 * @property {string} name
 * @property {string} note what it is good for, one line
 * @property {readonly Piece[]} pieces
 * @property {ShipPaint} paint
 */

/**
 * @typedef {object} ShipStats
 * @property {number} mass
 * @property {number} speed how fast it flies over a world, 1 a middling ship
 * @property {number} turn how quickly it answers, 1 a middling ship
 * @property {number} energy most it stores
 * @property {number} range light years in one jump
 * @property {number} perLy energy for each light year
 * @property {number} hull damage it can take
 * @property {number} hold kinds of living thing it can carry
 * @property {number} guns damage a second to craft; walls take less. Every power from here on is 0 without a fitting for it
 * @property {number} laser damage a second to craft and walls
 * @property {number} missiles strength of a salvo, on the same scale
 * @property {number} bombs strength of its bombs, on the same scale
 * @property {number} lift how fast it lifts, 1 a middling ship
 * @property {number} climate strength of the climate beams, 1 a middling ship
 * @property {number} land strength of the beams that shape the ground, 1 a middling ship
 */

/** The most pieces, and the most mass, the yard can put together. */
export const PIECES_MOST = 80;
export const MASS_MOST = 6;
/** Seconds of a yard's work for each unit of mass. */
const YARD_TIME = 14;

/** @type {readonly ShipDesign[]} */
export const SHIP_DESIGNS = READY_SHIPS;

/** @param {string} key */
export function shipDesign(key) {
  return SHIP_DESIGNS.find((d) => d.key === key) ?? SHIP_DESIGNS[0];
}

/**
 * What of a design its performance is worked out from.
 * @typedef {object} Build
 * @property {number} mass
 * @property {number} room volume of its hulls
 * @property {number} skin
 * @property {number} front
 * @property {{ thrust: number, drink: number, turn: number, tank: number, hold: number, armour: number } & Record<import("./ship-parts.js").Power, number>} sum what its pieces give
 */

/** Stats already worked out: a design is never changed in place. @type {WeakMap<object, { stats: ShipStats, faults: string[], loose: Set<number>, complete: boolean, middle: number[], build: Build }>} */
const known = new WeakMap();

/**
 * What a design can do, what keeps it from flying, and which pieces hang loose (they weigh, and give nothing).
 * @param {ShipDesign} d
 */
export function survey(d) {
  const had = known.get(d);
  if (had) return had;
  const held = joined(d.pieces, shipPart);
  const body = measure(d.pieces, shipPart);
  let mass = 0.36 * body.volume + 0.03 * body.skin;
  const sum = { seat: 0, thrust: 0, drink: 0, turn: 0, guns: 0, laser: 0, missiles: 0, bombs: 0, lift: 0, climate: 0, land: 0, tank: 0, hold: 0, armour: 0 };
  /** @type {Set<number>} */
  const loose = new Set();
  for (const p of d.pieces) {
    const k = shipPart(p.kind);
    if (!held.has(p.id)) loose.add(p.id);
    if (k.loft) continue;
    const copies = copiesOf(p, k);
    const bulk = Math.pow(p.size[0], BULK);
    mass += k.mass * bulk * copies.length;
    if (loose.has(p.id)) continue;
    const g = k.gives;
    let much = bulk * copies.length;
    if (k.seat === "wing") much *= 1 + 0.3 * p.form[0];
    sum.seat += g.seat ? copies.length : 0;
    sum.turn += (g.turn ?? 0) * much;
    for (const power of POWER_KEYS) sum[power] += (g[power] ?? 0) * much;
    sum.tank += (g.tank ?? 0) * much;
    sum.hold += (g.hold ?? 0) * much;
    sum.armour += (g.armour ?? 0) * much;
    if (!g.thrust) continue;
    for (const c of copies) {
      // An engine works by where it points: back pushes on, down lifts and steers, any other way is wasted.
      const way = wayAt(c, turned(p.turn, [1, 0, 0]));
      const up = Math.max(0, way[1]);
      const push = g.thrust * bulk * Math.min(1, Math.max(0, way[0]) + 0.8 * up);
      sum.thrust += push;
      sum.drink += push * (g.thirst ?? 1);
      sum.turn += 0.16 * g.thrust * bulk * up;
    }
  }
  const build = { mass, room: body.volume, skin: body.skin, front: body.front, sum };
  const stats = perform(build);
  /** @type {string[]} */
  const faults = [];
  if (!d.pieces.some((p) => shipPart(p.kind).loft)) faults.push("It needs a hull");
  if (!sum.seat) faults.push("It needs a cockpit");
  if (!sum.thrust) faults.push("It needs an engine that points back or down");
  if (d.pieces.length > PIECES_MOST) faults.push(`More than ${PIECES_MOST} pieces`);
  if (mass > MASS_MOST) faults.push("Too heavy for the yard");
  const out = { stats, faults, loose, complete: faults.length === 0, middle: [0, 1, 2].map((i) => (body.low[i] + body.high[i]) / 2), build };
  known.set(d, out);
  return out;
}

/** Damage a second from a middling ship's worth of a weapon. */
const FIRE = 36;
/** Even a small beam does something; no fitting for it, nothing. @param {number} sum */
const beam = (sum) => (sum > 0 ? 0.4 + 1.5 * sum : 0);

/** What a ship so built can do. @param {Build} build @returns {ShipStats} */
function perform({ mass, room, skin, front, sum }) {
  const thirst = sum.thrust > 0 ? sum.drink / sum.thrust : 1.4;
  const perLy = (0.5 + 0.28 * mass) * thirst;
  const energy = 50 + 34 * room + 70 * sum.tank;
  // Even without engines the lift field drifts it along.
  const push = 0.35 + sum.thrust;
  return {
    mass,
    speed: (1.62 * push) / (0.3 + mass + 0.5 * front),
    turn: (0.5 + 1.0 * sum.turn) / Math.sqrt(Math.max(0.4, mass) / 1.9),
    energy,
    // A jump may use most of a full tank, never all of it, so a ship is never stranded without its beams.
    range: Math.min(75, (0.55 * energy) / perLy),
    perLy,
    hull: 55 + 28 * room + 4 * skin + 115 * sum.armour,
    hold: Math.min(16, 2 + Math.floor(1.5 * room + 9 * sum.hold)),
    guns: FIRE * sum.guns,
    laser: FIRE * sum.laser,
    missiles: FIRE * sum.missiles,
    bombs: FIRE * sum.bombs,
    lift: beam(sum.lift),
    climate: beam(sum.climate),
    land: beam(sum.land),
  };
}

/** What a design can do. @param {ShipDesign} d @returns {ShipStats} */
export const shipStats = (d) => survey(d).stats;

/**
 * What a design can do with more worked into it than was drawn: a share more hull and firepower, for the mass it
 * weighs, which is paid for as any piece's is.
 * @param {ShipDesign} d
 * @param {{ mass: number, hull: number, guns: number }} more
 * @returns {ShipStats}
 */
export function heavierStats(d, more) {
  const { build } = survey(d);
  const s = perform({ ...build, mass: build.mass + more.mass });
  const k = 1 + more.guns;
  return { ...s, hull: s.hull * (1 + more.hull), guns: s.guns * k, laser: s.laser * k, missiles: s.missiles * k, bombs: s.bombs * k };
}

/** Seconds the yards need for a ship, which their colony ships wait for. @param {ShipDesign} d */
export const yardTime = (d) => Math.round(YARD_TIME * shipStats(d).mass);

const reader = new Reader("ship");

/** A design as a short text, for a link or a file. @param {ShipDesign} d */
export const packShip = (d) => JSON.stringify([1, d.name, packPieces(d.pieces, shipPart), d.paint]);

/** The design in a text, whoever wrote it: throws if it is not one. @param {string} text @returns {ShipDesign} */
export function unpackShip(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data[0] !== 1) reader.refuse();
  const pieces = reader.pieces(data[2], { isKind: isShipPart, most: PIECES_MOST, far: 6, size: 6 });
  const paint = data[3] ?? {};
  return {
    key: "own",
    name: String(data[1]).slice(0, 24) || "Ship",
    note: "",
    pieces,
    paint: { main: reader.colour(paint.main), second: reader.colour(paint.second), glow: reader.colour(paint.glow), finish: String(paint.finish).slice(0, 20) },
  };
}
