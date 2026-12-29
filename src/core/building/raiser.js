// @ts-check
// Puts a building together in code the way a hand does in the editor: blocks on the ground or on each other, roofs over
// them, doors and windows in their walls. The ready designs are written with it. Pure.

import { Builder, skinAt } from "../build/builder.js";
import { buildingPart } from "./building-parts.js";
import { onEarth, onPlot, setDown } from "./building.js";

/** @typedef {import("../build/turn.js").Vec3} Vec3 */
/** @typedef {import("./people.js").People} People */

const DEG = Math.PI / 180;

/** Puts a building together the way a hand does in the editor. */
export class Raiser extends Builder {
  /** @param {import("./building.js").Plot} plot @param {People} people */
  constructor(plot, people) {
    super(buildingPart);
    this.plot = plot;
    this.people = people;
  }

  /** A solid standing on the ground, or at a height. @param {string} kind @param {Vec3} size @param {{ x?: number, z?: number, foot?: number, form?: [number, number, number], yaw?: number, sym?: number, on?: number, coat?: import("../build/pieces.js").Coat }} [o] */
  raise(kind, size, { x = 0, z = 0, foot = 0, form, yaw = 0, sym = 1, on = -1, coat } = {}) {
    return this.solid(kind, { at: [x, foot + size[1] / 2 - 0.02, z], size, form, yaw, sym, on, coat });
  }

  /** How high the top of a solid is. @param {number} id */
  topOf(id) {
    const p = this.pieces[id];
    return p.at[1] + p.size[1] / 2;
  }

  /** A roof, or another block, over a solid. @param {string} kind @param {number} on @param {{ tall: number, eaves?: number, form?: [number, number, number], yaw?: number, coat?: import("../build/pieces.js").Coat }} o */
  over(kind, on, { tall, eaves = 0.55, form, yaw = 0, coat }) {
    const p = this.pieces[on];
    const [l, w] = yaw ? [p.size[2], p.size[0]] : [p.size[0], p.size[2]];
    return this.solid(kind, { at: [p.at[0], this.topOf(on) + tall / 2 - 0.03, p.at[2]], size: [l + eaves, tall, w + eaves], form, yaw, sym: p.sym, on, coat });
  }

  /**
   * Something set upright into a wall.
   * @param {string} kind @param {number} on
   * @param {{ angle?: number, up?: number, size?: number, dials?: [number, number], sym?: number, coat?: import("../build/pieces.js").Coat }} [o] `angle` degrees round it from the front to the right, `up` how far above its floor
   */
  wall(kind, on, { angle = 0, up = 0.8, size = 1, dials = [0, 0], sym = 1, coat } = {}) {
    const under = this.pieces[on];
    // Alone on a room that stands on the left only, it is there too.
    if (sym === 0 && under.sym === -1) sym = -1;
    const k = buildingPart(kind);
    const t = Math.max(0.05, Math.min(0.95, up / under.size[1]));
    const spot = skinAt(under, buildingPart(under.kind), t, angle * DEG);
    const id = this.pieces.length;
    /** @type {import("../build/pieces.js").Piece} */
    const fresh = { id, kind, at: [0, 0, 0], turn: [0, 0, 0, 1], size: /** @type {Vec3} */ (k.usual.map((s) => s * size)), form: [dials[0], dials[1], 0], sym, on, ...(coat ? { coat } : {}) };
    this.pieces.push(setDown(fresh, { ...spot, on, sym }, under, false));
    return id;
  }

  /** A fitting on a solid, as in the yard, but set down the way buildings have it. @param {string} kind @param {number} on @param {Parameters<Builder["put"]>[2]} o */
  put(kind, on, o) {
    if (o.sym === 0 && this.pieces[on].sym === -1) o = { ...o, sym: -1 };
    const id = super.put(kind, on, o);
    const under = this.pieces[on];
    const { t, angle = 90, out = 0 } = o;
    const spot = skinAt(under, buildingPart(under.kind), t, angle * DEG, out);
    this.pieces[id] = setDown(this.pieces[id], { ...spot, on, sym: o.sym ?? 1 }, under, false);
    return id;
  }

  /** Something on top of a roof: on its ridge, or its point. @param {string} kind @param {number} roof @param {{ size?: number, along?: number }} [o] `along` the ridge, from the back */
  crown(kind, roof, { size = 1, along = 0.3 } = {}) {
    const ridge = buildingPart(this.pieces[roof].kind).loft?.axis === "x";
    // Beside the point of a roof that has one, a chimney; on it, anything else.
    if (ridge) return this.put(kind, roof, { t: along, angle: 90, size });
    return this.put(kind, roof, kind === "chimney" ? { t: 0.62, angle: 180, size, sym: 0 } : { t: 1, size });
  }

  /** Something standing on the ground. @param {string} kind @param {number} x @param {number} z @param {{ size?: number, dials?: [number, number], sym?: number, coat?: import("../build/pieces.js").Coat }} [o] */
  ground(kind, x, z, { size = 1, dials = [0, 0], sym = 0, coat } = {}) {
    const k = buildingPart(kind);
    const id = this.pieces.length;
    this.pieces.push(onEarth({ id, kind, at: [0, 0, 0], turn: [0, 0, 0, 1], size: /** @type {Vec3} */ (k.usual.map((s) => s * size)), form: [dials[0], dials[1], 0], sym, on: -1, ...(coat ? { coat } : {}) }, x, z, sym));
    return id;
  }

  /** A way in that fits: a door's opening is about 0.62 wide and 1.02 tall at size 1. @param {number} on @param {string} kind @param {number} [big] */
  door(on, kind, big = 1) {
    const { door } = this.people;
    const size = Math.min(1.5, Math.max(0.55, door.tall / 1.02)) * big;
    const wide = (door.wide * big) / (0.62 * size);
    const legs = this.people.climbs;
    return this.wall(legs ? kind : "burrow", on, { up: 0.3, size: legs ? size : Math.max(0.7, door.wide / 0.8), dials: [Math.max(-0.6, Math.min(1, (wide - 1) * 1.4)), 0] });
  }

  /** Up to a floor off the ground, in front. @param {number} x how far out the floor's edge is @param {number} high */
  wayUp(x, high) {
    const size = Math.max(0.6, high / 0.42);
    this.ground(this.people.climbs ? "steps" : "ramp", x + 0.24 * size, 0, { size: Math.min(1.6, size), dials: [Math.min(1, this.people.wide - 0.4), 0] });
  }

  /**
   * Something set into one side of a block, so far across it from the middle: to the right, or to the front on a side
   * wall. Whatever is off the middle comes in pairs.
   * @param {string} kind @param {number} on @param {"front" | "side" | "back"} side @param {number} across
   * @param {Omit<Parameters<Raiser["wall"]>[2], "angle"> & object} [o]
   */
  face(kind, on, side, across, o) {
    const [l, , w] = this.pieces[on].size;
    const angle = side === "side" ? Math.atan2(w / 2, across) : Math.atan2(across, side === "front" ? l / 2 : -l / 2);
    return this.wall(kind, on, { ...o, angle: angle / DEG });
  }

  done() {
    return this.pieces.map((p) => onPlot(p, this.plot));
  }
}
