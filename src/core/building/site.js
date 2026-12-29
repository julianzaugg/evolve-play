// @ts-check
// What a plan is drawn with: rooms, roofs, doors and rows of windows in the manner of one people in one age, so that a
// plan says only how a building is laid out (plans/). Pure.

import { buildingPart } from "./building-parts.js";
import { Raiser } from "./raiser.js";

/** @typedef {import("../rng.js").Rng} Rng */
/** @typedef {import("../build/pieces.js").Coat} Coat */
/** @typedef {import("./looks.js").Look} Look */
/** @typedef {import("./plans/first-homes.js").Style} Style */
/** @typedef {NonNullable<Parameters<Raiser["raise"]>[2]>} Place */

/** The dial that gives a width (or a height), for one that runs through these three. @param {number} v @param {number} low @param {number} mid @param {number} high */
export const dialFor = (v, low, mid, high) => Math.max(-1, Math.min(1, v < mid ? (v - mid) / (mid - low) : (v - mid) / (high - mid)));

/** How wide a row of each kind of window is at size 1, from its lowest dial to its highest. @type {Readonly<Record<string, [number, number, number]>>} */
const ROWS = Object.freeze({ windowrow: [0.64, 1.36, 2.44], sash: [0.42, 1.26, 2.52], ribbon: [0.8, 2.2, 4.6] });
/** Shapes with a point of their own: nothing goes over them. */
const CLOSED = Object.freeze(["hive", "mound", "dome", "tent", "gourd", "barnacle", "bubble"]);
/** How high each roof stands against what it covers. @type {Readonly<Record<string, number>>} */
const RISE = Object.freeze({ gable: 0.5, hip: 0.46, cone: 0.56, hat: 0.72, tent: 0.85, pagoda: 0.52, pyramid: 0.6, cap: 0.36, bulb: 0.95, barrel: 0.44, leanto: 0.34, leaf: 0.38, greatdome: 0.56, mansard: 0.4, spire: 1.6, saucer: 0.24, scallop: 0.4, whorl: 0.86, jelly: 0.46 });

export class Site extends Raiser {
  /**
   * @param {import("./building.js").Plot} plot @param {import("./people.js").People} people
   * @param {{ age: number, style: Style, look: Look, rng: Rng }} o
   */
  constructor(plot, people, { age, style, look, rng }) {
    super(plot, people);
    this.age = age;
    this.style = style;
    this.look = look;
    this.rng = rng;
    this.round = ["round", "hive", "tent", "dome", "ribbed", "barnacle", "sponge", "bubble"].includes(look.block);
  }

  /** A room in this people's manner. @param {number} l @param {number} h @param {number} w @param {Place} [o] */
  room(l, h, w, o) {
    return this.raise(this.look.block, [l, h, w], o);
  }
  /** A room with straight walls, whatever the manner: for what has to be square. @param {number} l @param {number} h @param {number} w @param {Place} [o] */
  square(l, h, w, o) {
    const { block } = this.look;
    return this.raise(["softroom", "batter", "jetty", "slab"].includes(block) ? block : this.age ? "room" : block, [l, h, w], o);
  }

  /** A roof in this people's manner over a room; nothing over a room that is a roof already. @param {number} on @param {{ kind?: string, tall?: number, eaves?: number, coat?: Coat, yaw?: number }} [o] @returns {number} the roof, or the room itself */
  cover(on, { kind = this.look.top, tall, eaves, coat, yaw } = {}) {
    const p = this.pieces[on];
    if (CLOSED.includes(p.kind)) return on;
    const [l, , w] = p.size;
    if (kind === "deck") return this.over(kind, on, { tall: tall ?? 0.2, eaves: eaves ?? 0.08, coat });
    if (kind === "plate") return this.over(kind, on, { tall: tall ?? 0.14, eaves: eaves ?? 0.5, coat });
    // One with a ridge runs along the longer side.
    const along = yaw ?? (buildingPart(kind).loft?.axis === "x" && w > l * 1.15 ? 90 : 0);
    const least = Math.min(l, w);
    return this.over(kind, on, { tall: tall ?? least * (RISE[kind] ?? 0.45) + 0.2, eaves: eaves ?? (["greatdome", "bulb", "mansard"].includes(kind) ? 0.08 : Math.min(0.6, 0.16 * least + 0.1)), coat, yaw: along });
  }

  /**
   * Light along one side of a room, at a height over its floor: a few windows, or a row that fills it.
   * @param {number} on @param {"front" | "side" | "back"} side @param {number} up the middle of the windows
   * @param {{ kind?: string, wide?: number, size?: number, tall?: number, most?: number, skip?: boolean }} [o] `wide` a share of the side, `skip` the middle one, where a door is
   */
  lights(on, side, up, { kind = this.look.window, wide = 0.8, size = 1, tall = 0, most = 3, skip = false } = {}) {
    const [l, , w] = this.pieces[on].size;
    const usual = buildingPart(kind).usual[0];
    const span = (side === "side" ? l : w) * wide * (this.round ? 0.62 : 1);
    const row = ROWS[kind];
    if (row && this.pieces[on].kind === "round") {
      // Round a curve a long one would stand off the wall: short ones, an eighth of the way round from each other.
      const dials = /** @type {[number, number]} */ ([dialFor((0.6 * Math.min(l, w)) / 2 / (size * usual), ...row), tall]);
      for (const angle of { front: skip ? [45] : [0, 45], side: [90, 135], back: [180] }[side]) this.wall(kind, on, { angle, up, size, dials });
      return;
    }
    if (row && !skip) {
      this.face(kind, on, side, 0, { up, size, dials: [dialFor(span / (size * usual), ...row), tall] });
      return;
    }
    if (row) {
      // One each side of the middle.
      const each = Math.max(0.42, span * 0.27);
      this.face(kind, on, side, span * 0.34, { up, size, dials: [dialFor(each / (size * usual), ...row), tall] });
      return;
    }
    const step = (kind === "shutters" ? 1.02 : kind === "millwindow" ? 1.15 : 0.82) * size;
    let n = Math.max(1, Math.min(most, Math.floor(span / step)));
    if (skip) n = Math.max(2, n - (n % 2));
    const gap = span / n;
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * gap;
      // On the front and the back each stands for its mirror image too.
      if (side !== "side" && x < -1e-6) continue;
      this.face(kind, on, side, x, { up, size, dials: [0, tall] });
    }
  }

  /** Light on every floor. @param {number} on @param {number} floors @param {{ high?: number, from?: number, sides?: readonly ("front" | "side" | "back")[], kind?: string, wide?: number, size?: number, most?: number, door?: boolean }} [o] `high` a storey, `door` whether there is one in the middle of the front below */
  floors(on, floors, { high = this.pieces[on].size[1] / floors, from = 0, sides = ["front", "side"], door = true, ...o } = {}) {
    for (let f = from; f < floors; f++) for (const side of sides) this.lights(on, side, (f + 0.56) * high, { ...o, skip: door && f === 0 && side === "front" });
  }

  /** The way in, in this people's manner. @param {number} on @param {number} [big] @param {string} [kind] @param {number} [sym] 0 on a room there is only one of */
  way(on, big = 1, kind = this.look.door, sym = this.pieces[on].sym === 1 ? 1 : 0) {
    // Those who cannot climb had their low doors first; a city's are for everybody.
    if (!this.people.climbs && this.age < 3) return this.door(on, kind, big);
    const { door } = this.people;
    const size = Math.min(1.5, Math.max(0.62, door.tall / 1.02)) * big;
    const wide = ["doubledoor", "glassdoor", "rollerdoor", "shopfront"].includes(kind) ? 0.2 : Math.max(-0.5, Math.min(1, ((door.wide * big) / (0.62 * size) - 1) * 1.4));
    return this.wall(kind, on, { up: 0.3, sym, size: size / (kind === "doubledoor" ? 1.25 : 1), dials: [wide, 0] });
  }

  /** Steps, or a ramp, up to something. @param {number} x where it ends @param {number} high @param {number} [wide] @param {number} [z] */
  rise(x, high, wide = 0, z = 0) {
    const kind = this.people.climbs ? "steps" : "ramp";
    const size = Math.max(0.7, Math.min(2, high / 0.42));
    this.ground(kind, x + (kind === "steps" ? 0.2 : 0.55) * size, z, { size, dials: [wide, dialFor(high / size, 0.22, 0.42, 0.85)], sym: z ? 1 : 0 });
  }

  /** Something at the very top of a roof: in the middle of its ridge, or on its point. @param {string} kind @param {number} roof @param {number} size */
  crest(kind, roof, size) {
    const ridge = buildingPart(this.pieces[roof].kind).loft?.axis === "x";
    return this.put(kind, roof, { t: ridge ? 0.5 : 1, angle: 90, size, sym: 0 });
  }

  /** Something on a roof or a floor, so far from its middle; straight up. @param {string} kind @param {number} on @param {number} x @param {number} z @param {{ size?: number, dials?: [number, number], sym?: number, coat?: Coat, turn?: number }} [o] `turn` degrees about its own upright */
  atop(kind, on, x, z, { size = 1, dials = [0, 0], sym = 1, coat, turn = 0 } = {}) {
    const p = this.pieces[on];
    const far = Math.min(0.92, Math.hypot(x / (p.size[0] / 2), z / (p.size[2] / 2)));
    return this.put(kind, on, { t: 1, angle: (Math.atan2(z / p.size[2], x / p.size[0]) * 180) / Math.PI, out: far, size, dials, sym, coat, turn });
  }

  /** The same thing along all four edges of something flat: battlements, railings. @param {string} kind @param {number} on @param {{ size?: number, dials?: [number, number], out?: number }} [o] `out` how near the edge, 1 on it */
  rim(kind, on, { out = 0.88, ...o } = {}) {
    const [l, , w] = this.pieces[on].size;
    for (const s of [1, -1]) this.atop(kind, on, (s * l * out) / 2, 0, { ...o, sym: 0 });
    this.atop(kind, on, 0, (w * out) / 2, { ...o, turn: 90 });
  }
}
