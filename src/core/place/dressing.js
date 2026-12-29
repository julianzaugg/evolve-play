// @ts-check
// What lies and stands about in a place besides its buildings (docs/design/town-and-city.md, "What lies about"): the wood
// and baskets by a hut's door, the anvil and carts by a smithy, stalls round a square, lamps along a street. Each building
// has the things of its trade beside it, so that what it is for is told from above; each age has things of its own.
// The same place is always dressed the same, and a new house changes nothing about the old ones. Looks only, pure.

import { Rng } from "../rng.js";
import { alongLine, halfWide, offLine } from "./streets.js";

/** @typedef {import("./streets.js").Point} Point */
/** @typedef {import("./streets.js").Street} Street */
/** @typedef {{ id: number, kind: string, x: number, y: number, room: number, turn: number, out?: boolean }} Stand a building; `out`: it is at work on the land, away from the streets */
/** @typedef {{ kind: string, x: number, y: number, turn: number, size: number, ox: number, oy: number }} Prop `ox`, `oy`: what it belongs to, and moves out from when that is drawn larger */

/** How much room each thing takes, heights of a person. */
export const PROP_ROOM = Object.freeze(/** @type {Record<string, number>} */ ({
  woodpile: 0.62, pots: 0.42, baskets: 0.5, hiderack: 0.7, stump: 0.5, logstack: 0.85, seat: 0.55, torch: 0.2, totem: 0.4, spearrack: 0.6, dummy: 0.4, stones: 0.5, drying: 0.75,
  barrels: 0.5, crates: 0.55, sacks: 0.5, cart: 0.9, garden: 0.95, washing: 0.8, hay: 0.55, lantern: 0.2, bench: 0.5, well: 0.65, signpost: 0.25, stall: 0.95, anvil: 0.4, planter: 0.45, tree: 0.6, millstone: 0.5, books: 0.4, bush: 0.4, flowers: 0.5, trough: 0.6,
  lamp: 0.2, hedge: 0.7, van: 1.15, containers: 0.95, tank: 0.7, cafe: 0.75, fountain: 1.1, bollard: 0.2, pylon: 0.6, sculpture: 0.7, panel: 0.8,
}));

/** By trade: what may stand beside each kind of building in a camp, a town and a city, the most telling first. @type {Readonly<Record<string, readonly (readonly string[])[]>>} */
const YARDS = Object.freeze({
  hut: [["woodpile", "pots", "hiderack", "baskets", "stump"], ["garden", "washing", "barrels", "bush", "woodpile", "flowers", "tree"], ["hedge", "tree", "flowers", "planter", "bench", "garden"]],
  store: [["baskets", "pots", "logstack", "drying"], ["barrels", "cart", "sacks", "crates", "hay"], ["containers", "van", "crates", "bollard"]],
  workshop: [["stump", "stones", "logstack", "hiderack"], ["anvil", "logstack", "cart", "crates", "trough"], ["tank", "crates", "pylon", "van"]],
  hall: [["torch", "totem", "seat", "torch"], ["lantern", "planter", "bench", "planter", "tree", "lantern"], ["flowers", "sculpture", "hedge", "bench", "tree", "flowers"]],
  temple: [["torch", "stones", "pots", "torch"], ["lantern", "flowers", "bench", "tree", "flowers"], ["flowers", "bench", "tree", "sculpture", "hedge"]],
  watch: [["torch", "spearrack", "woodpile"], ["lantern", "spearrack", "barrels"], ["lamp", "bollard", "crates"]],
  vehicleworks: [["logstack", "stump"], ["cart", "logstack", "crates", "anvil"], ["tank", "crates", "containers", "pylon"]],
  shipyard: [["logstack", "drying"], ["logstack", "barrels"], ["containers", "crates"]],
  airfield: [["crates"], ["crates", "barrels"], ["tank", "lamp", "crates", "lamp"]],
  lodge: [["spearrack", "dummy", "stump", "dummy"], ["spearrack", "dummy", "barrels", "dummy"], ["crates", "bollard", "dummy"]],
  market: [["baskets", "pots"], ["stall", "crates", "baskets", "stall", "cart", "sacks"], ["cafe", "stall", "cafe", "planter", "crates"]],
  school: [["seat", "stones"], ["books", "bench", "tree", "flowers"], ["bench", "tree", "hedge", "books", "flowers"]],
  mill: [["millstone", "sacks"], ["sacks", "millstone", "cart", "hay"], ["panel", "pylon", "bollard", "panel"]],
  outpost: [["baskets", "woodpile", "torch"], ["crates", "barrels", "lantern"], ["containers", "crates", "lamp"]],
  gatherers: [["baskets", "drying"], ["baskets", "cart"], ["crates", "van"]],
  woodcutters: [["logstack", "stump", "woodpile"], ["logstack", "cart", "stump"], ["logstack", "van", "stump"]],
  pickers: [["stones", "stump"], ["stones", "cart"], ["stones", "containers"]],
  fishers: [["drying", "baskets"], ["drying", "barrels"], ["crates", "drying"]],
  hunters: [["hiderack", "drying", "woodpile"], ["hiderack", "barrels"], ["hiderack", "crates"]],
  pen: [["trough", "hay"], ["trough", "hay", "hay"], ["trough", "hay", "tank"]],
});
/** How many of those a building has about it. */
const ABOUT = Object.freeze([2, 3, 4, 4, 4, 5]);
/** What stands round the square, in turn. */
const SQUARES = Object.freeze([["seat", "drying", "seat", "pots"], ["seat", "totem", "seat", "drying", "torch"], ["stall", "well", "stall", "baskets", "stall", "cart", "signpost"], ["stall", "planter", "stall", "well", "stall", "bench", "stall", "planter"], ["lamp", "flowers", "stall", "lamp", "bench", "lamp", "flowers", "stall", "lamp", "bench"], ["lamp", "flowers", "cafe", "tree", "lamp", "bench", "lamp", "flowers", "cafe", "tree", "lamp", "bench"]]);

/** Which of the three a building of an age is dressed as: a camp, a town, a city. @param {number} age */
export const actOf = (age) => (age < 2 ? 0 : age < 4 ? 1 : 2);

/**
 * @param {{ seed: string, age: number, middle: Point, square: number, size: number, stands: readonly Stand[], streets: readonly Street[], open?: (x: number, y: number) => boolean, fire?: number }} o
 *   lengths in the caller's measure, `size` how tall its people stand; `fire`: how far what burns in the middle reaches, in heights of a person
 * @returns {Prop[]}
 */
export function dress({ seed, age, middle, square, size, stands, streets, open = () => true, fire = 1.9 }) {
  /** @type {Prop[]} */
  const out = [];
  const act = actOf(age);
  const wides = streets.map((s) => halfWide(age, s.main) * size);
  const fits = (/** @type {string} */ kind, /** @type {number} */ x, /** @type {number} */ y, /** @type {Stand | null} */ of, edge = 0.1) => {
    const r = PROP_ROOM[kind] * size;
    if (!open(x, y)) return false;
    for (const s of stands) if (Math.hypot(s.x - x, s.y - y) < (s === of ? 0 : s.room * 0.86 + r)) return false;
    for (const p of out) if (Math.hypot(p.x - x, p.y - y) < (PROP_ROOM[p.kind] * size + r) * 0.95) return false;
    for (let k = 0; k < streets.length; k++) if (offLine(streets[k].line, x, y) < wides[k] + r + edge * size) return false;
    return true;
  };
  const put = (/** @type {string} */ kind, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ turn, /** @type {Point | null} */ of = null, grown = 1) => out.push({ kind, x, y, turn, size: grown, ox: of?.x ?? x, oy: of?.y ?? y });

  // Round the square, looking in; not where a street comes in.
  {
    const ring = SQUARES[age];
    // A town's stalls stand in from the edge, where the streets have run out.
    const r = act ? Math.max((fire + 1.6) * size, square * 0.7) : Math.max(fire + 1.1, square / size - 0.9) * size;
    const rng = new Rng(`${seed}/square`);
    const n = ring.length;
    for (let k = 0; k < n; k++) {
      const kind = ring[k % ring.length];
      for (const by of [0, 0.16, -0.16]) {
        const a = ((k + 0.5) / n + by / n) * Math.PI * 2 + rng.range(-0.04, 0.04);
        const [x, y] = [middle.x + Math.cos(a) * r, middle.y + Math.sin(a) * r];
        if (!act && streets.some((s, q) => offLine(s.line, x, y) < wides[q] * 0.8 + PROP_ROOM[kind] * size * 0.7)) continue;
        if (!stands.every((s) => Math.hypot(s.x - x, s.y - y) > s.room * 0.86 + PROP_ROOM[kind] * size) || out.some((p) => Math.hypot(p.x - x, p.y - y) < (PROP_ROOM[p.kind] + PROP_ROOM[kind]) * size) || !open(x, y)) continue;
        put(kind, x, y, a + Math.PI);
        break;
      }
    }
  }

  // Beside each building, the things of its trade: at its sides and by its door, never before it.
  for (const s of stands) {
    const yard = YARDS[s.kind]?.[act];
    if (!yard) continue;
    const rng = new Rng(`${seed}/yard${s.id}`);
    const first = act ? rng.int(0, s.kind === "hut" ? yard.length : 1) : rng.int(0, s.kind === "hut" ? 3 : 1);
    const side = rng.next() < 0.5 ? 1 : -1;
    const most = s.out ? 2 : ABOUT[age];
    let had = 0;
    for (let k = 0; k < yard.length + 2 && had < most; k++) {
      const kind = yard[(first + k) % yard.length];
      const r = s.room * 0.9 + PROP_ROOM[kind] * size * 0.75;
      for (const off of [0.75, -0.8, 1.35, -1.4, 2.1, -2.1, 2.8]) {
        const a = s.turn + side * off + rng.range(-0.1, 0.1);
        const [x, y] = [s.x + Math.cos(a) * r, s.y + Math.sin(a) * r];
        if (!fits(kind, x, y, s)) continue;
        put(kind, x, y, a, s, rng.range(0.92, 1.08));
        had++;
        break;
      }
    }
  }

  // Along the streets: lamps by turns on either side, and trees in a city.
  if (act) {
    const [lamp, every] = act === 1 ? ["lantern", 7.5] : ["lamp", 6.5];
    streets.forEach((s, k) => {
      let side = k % 2 ? 1 : -1;
      for (const p of alongLine(s.line, every * size)) {
        side = -side;
        for (const [kind, on] of /** @type {const} */ ([[lamp, side], [act === 2 ? "tree" : "flowers", -side]])) {
          const d = wides[k] + (PROP_ROOM[kind] + 0.14) * size;
          const [x, y] = [p.x - Math.sin(p.way) * d * on, p.y + Math.cos(p.way) * d * on];
          if (fits(kind, x, y, null, 0.02)) put(kind, x, y, p.way - (Math.PI / 2) * on, null);
        }
      }
    });
  }

  // What is left between a town's houses is gardens, trees and hay, thinner further out.
  {
    const rng = new Rng(`${seed}/between`);
    const homes = stands.filter((s) => !s.out);
    const wide = Math.max(square, ...homes.map((s) => Math.hypot(s.x - middle.x, s.y - middle.y) + s.room));
    const of = [["bush"], ["bush", "tree", "garden", "tree", "bush", "hay", "flowers"], ["tree", "hedge", "tree", "flowers", "bush", "garden"]][act];
    const tries = act ? 26 + homes.length * 7 : homes.length;
    for (let k = 0; k < tries; k++) {
      const a = rng.next() * Math.PI * 2;
      const d = (square + (wide - square) * Math.sqrt(rng.next())) * 1.02;
      const kind = of[k % of.length];
      const [x, y] = [middle.x + Math.cos(a) * d, middle.y + Math.sin(a) * d];
      const turn = rng.next() * Math.PI * 2;
      const grown = rng.range(0.85, 1.2);
      if (d > square + size && fits(kind, x, y, null, 0.3)) put(kind, x, y, turn, null, grown);
    }
  }
  return out;
}

/** Where a road is marked in the middle: short strokes, not across the square or another street's mouth. @param {{ age: number, size: number, middle: Point, square: number, streets: readonly Street[] }} o @returns {{ x: number, y: number, way: number }[]} */
export function strokesOf({ age, size, middle, square, streets }) {
  if (age < 4) return [];
  return streets.flatMap((s, k) => alongLine(s.line, 1.5 * size).filter((p) => {
    if (Math.hypot(p.x - middle.x, p.y - middle.y) < square + size * 0.6) return false;
    // Whatever joins a street later ends on it, and earlier ones run on under this one's end.
    return streets.every((o, q) => q === k || (q > k ? Math.hypot(o.line[o.line.length - 1].x - p.x, o.line[o.line.length - 1].y - p.y) > halfWide(age, o.main) * size * 0.7 : offLine(o.line, p.x, p.y) > (halfWide(age, o.main) + 0.5) * size));
  }));
}

/** A way there and back along a street, keeping to one side, as a closed line. @param {readonly Point[]} line @param {number} off to the side */
export function roundTrip(line, off) {
  /** @type {Point[]} */
  const out = [];
  for (const way of [line, [...line].reverse()]) for (let k = 0; k < way.length; k++) {
    const [a, b] = [way[Math.max(0, k - 1)], way[Math.min(way.length - 1, k + 1)]];
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    out.push({ x: way[k].x + ((b.y - a.y) / long) * off, y: way[k].y - ((b.x - a.x) / long) * off });
  }
  out.push(out[0]);
  return out;
}
