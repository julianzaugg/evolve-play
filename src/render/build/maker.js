// @ts-check
// For drawing fittings by code: simple solids turned, cut and bent, each in one of a few slots (the painter's two
// colours, steel, dark, a glow, rubber), gathered into one painted thing. Ships and buildings are both drawn with it.

import * as THREE from "three";
import { PaintedKit, TRIM } from "./finish.js";
import { loftGeometry } from "./loft-mesh.js";

/** @typedef {[number, number, number]} V3 */
/** @typedef {"main" | "second" | "steel" | "dark" | "glow" | "rubber"} Slot */

/**
 * A bit of a fitting that moves: its own kit, drawn about the point it moves round. `roll` turns with the ground gone
 * over, `spin` with the engine, `row` swings to and fro, `beat` waves from side to side as a tail does (by `rate`, radians), `sway` a little with the wind; `walk` is a bone of a leg (`limb`
 * says which, and how the leg stands at rest); `throw` is an arm that swings over by `rate` as a weapon fires, `load` what lies
 * ready on it and is gone till it is loaded again, `kick` a barrel thrown back by `rate`,
 * `whirl` barrels that go round at `rate` while it fires; and `belt` a run of links that go round (`belt` says where each is).
 * @typedef {{ kit: PaintedKit, at: V3, axis: V3, how: "roll" | "spin" | "row" | "beat" | "sway" | "walk" | "belt" | "throw" | "load" | "kick" | "whirl", rate: number, limb?: Limb, belt?: Belt }} Move
 */
/** @typedef {{ role: "thigh" | "shin" | "foot" | "sleeve" | "piston", rest: { knee: V3, ankle: V3, sole: number }, from?: V3, to?: V3 }} Limb */
/** So many links, one after another in the kit, `pitch` apart along a closed line. @typedef {{ links: number, pitch: number, place: (along: number) => { x: number, y: number, t: number } }} Belt */
/**
 * What a fitting has besides its painted body.
 * @typedef {object} PartExtras
 * @property {THREE.BufferGeometry[]} glass
 * @property {{ at: V3, r: number }[]} jets where flames leave, along -x
 * @property {V3 | null} lens where a ship's climate beam leaves
 * @property {{ at: V3, r: number }[]} lights soft glows
 * @property {Move[]} [moves]
 * @property {{ at: V3, r: number }[]} [smokes] where smoke leaves
 * @property {{ at: V3, way: V3 }[]} [muzzles] where a weapon lets go, and which way
 */
/** @typedef {{ kit: PaintedKit } & PartExtras} PartMesh */

/** The painter's two colours stand in as markers, and are put in when the thing is painted. */
export const MAIN = new THREE.Color(1, 0, 0);
export const SECOND = new THREE.Color(0, 1, 0);
const GLOW = new THREE.Color(0, 0, 1);
const STEEL = new THREE.Color(0.36, 0.39, 0.43);
const DARK = new THREE.Color(0.055, 0.062, 0.075);
const RUBBER = new THREE.Color(0.03, 0.032, 0.036);
/** @type {Record<Slot, import("../build/finish.js").Coat>} */
export const COATS = {
  main: { main: MAIN, second: SECOND, finish: 0 },
  second: { main: SECOND, second: MAIN, finish: 1 },
  steel: { main: STEEL, second: STEEL, finish: TRIM.steel },
  dark: { main: DARK, second: DARK, finish: TRIM.dark },
  glow: { main: GLOW, second: GLOW, finish: TRIM.glow },
  rubber: { main: RUBBER, second: RUBBER, finish: TRIM.rubber },
};

const matrix = new THREE.Matrix4();
const euler = new THREE.Euler();
const quat = new THREE.Quaternion();

/** Smooth, then a value for a dial of -1..1. @param {number} d @param {number} low @param {number} mid @param {number} high */
export const dial = (d, low, mid, high) => (d < 0 ? mid + (mid - low) * d : mid + (high - mid) * d);

export class Maker {
  constructor() {
    this.kit = new PaintedKit();
    /** @type {PartExtras} */
    this.extras = { glass: [], jets: [], lens: null, lights: [] };
  }

  /** @param {{ at?: V3, turn?: V3, size?: V3 | number }} o */
  place({ at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
    const s = typeof size === "number" ? [size, size, size] : size;
    return matrix.compose(new THREE.Vector3(...at), quat.setFromEuler(euler.set(...turn)), new THREE.Vector3(s[0], s[1], s[2]));
  }

  /** @param {Slot | import("./finish.js").Coat} slot @param {THREE.BufferGeometry} geometry @param {{ at?: V3, turn?: V3, size?: V3 | number }} [o] */
  add(slot, geometry, o) {
    if (o) geometry.applyMatrix4(this.place(o));
    this.kit.add(geometry, typeof slot === "string" ? COATS[slot] : slot);
    return this;
  }

  /** The same thing on both sides of z. @param {Slot | import("./finish.js").Coat} slot @param {() => THREE.BufferGeometry} make @param {{ at: V3, turn?: V3, size?: V3 | number }} o */
  pair(slot, make, o) {
    this.add(slot, make(), o);
    const [x, y, z] = o.turn ?? [0, 0, 0];
    return this.add(slot, make(), { ...o, at: [o.at[0], o.at[1], -o.at[2]], turn: [-x, -y, z] });
  }

  /** @param {THREE.BufferGeometry} geometry @param {{ at?: V3, turn?: V3, size?: V3 | number }} [o] */
  glass(geometry, o) {
    if (o) geometry.applyMatrix4(this.place(o));
    this.extras.glass.push(geometry);
    return this;
  }
  /**
   * Something that moves about a point: what `draw` makes has that point as its origin.
   * @param {Move["how"]} how @param {V3} at @param {V3} axis @param {(m: Maker) => void} draw @param {number} [rate] @param {{ limb?: Limb, belt?: Belt }} [more]
   */
  moving(how, at, axis, draw, rate = 1, more = {}) {
    const m = new Maker();
    draw(m);
    (this.extras.moves ??= []).push({ kit: m.kit, at, axis, how, rate, ...more });
    return this;
  }
  /** A bone of a leg, drawn as it stands at rest about its upper joint. @param {V3} at @param {Limb} limb @param {(m: Maker) => void} draw */
  bone(at, limb, draw) {
    return this.moving("walk", at, [0, 0, 1], draw, 1, { limb });
  }
  /** @param {V3} at @param {number} r */
  smoke(at, r) {
    (this.extras.smokes ??= []).push({ at, r });
    return this;
  }
  /** @param {V3} at @param {V3} [way] */
  muzzle(at, way = [1, 0, 0]) {
    (this.extras.muzzles ??= []).push({ at, way });
    return this;
  }
  /** @param {V3} at @param {number} r */
  jet(at, r) {
    this.extras.jets.push({ at, r });
    return this;
  }
  /** @param {V3} at @param {number} r */
  light(at, r) {
    this.extras.lights.push({ at, r });
    return this;
  }
}

// ---- Shapes ------------------------------------------------------------------------------------------

/** Turned about y from [radius, height] pairs. @param {[number, number][]} line @param {number} [round] */
export const latheY = (line, round = 28) => new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)), round);
/** Turned about x from [x, radius] pairs, tail to nose. @param {[number, number][]} line @param {number} [round] */
export const latheX = (line, round = 28) => latheY(line.map(([x, r]) => [r, x]), round).rotateZ(-Math.PI / 2);
export const ball = (w = 22, h = 14) => new THREE.SphereGeometry(1, w, h);
/** A rod along x, from -0.5 to 0.5, square cut. @param {number} [round] */
export const bar = (round = 18) => new THREE.CylinderGeometry(1, 1, 1, round).rotateZ(-Math.PI / 2);
/** A rod up y from 0 to 1. @param {number} [top] @param {number} [round] */
export const post = (top = 1, round = 18) => new THREE.CylinderGeometry(top, 1, 1, round).translate(0, 0.5, 0);
/** A ring about y. @param {number} tube against its radius of 1 */
export const hoop = (tube, round = 32) => new THREE.TorusGeometry(1, tube, 10, round).rotateX(Math.PI / 2);
/** A ring about x. @param {number} tube */
export const band = (tube, round = 32) => new THREE.TorusGeometry(1, tube, 10, round).rotateY(Math.PI / 2);
/** A block with soft edges, one unit each way, `soft` of its half size. */
export const block = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, square = 7) =>
  loftGeometry({ axis: "x", steps: [[0, 0.5, 0.5, 0.5, square, 0], [1, 0.5, 0.5, 0.5, square, 0]], tail: [Math.min(0.5, (0.12 * Math.min(y, z)) / x + 0.03), 0.22], nose: [Math.min(0.5, (0.12 * Math.min(y, z)) / x + 0.03), 0.22] }, { size: [x, y, z], nose: 0, tail: 0, bend: 0 }, 0.6);
/** A smooth solid by its sections (src/core/build/loft.js). @param {import("../../core/build/loft.js").Step[]} steps @param {V3} size @param {[number, number]} tail @param {[number, number]} nose @param {number} [bend] */
export const loft = (steps, size, tail, nose, bend = 0) => loftGeometry({ axis: "x", steps, tail, nose }, { size, nose: 0, tail: 0, bend }, 0.8);
/** A tube through points. @param {V3[]} points @param {number} r @param {number} [steps] */
export const tube = (points, r, steps = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, 10);
/** A tube that thins from one radius to another. @param {V3[]} points @param {number} from @param {number} to */
export function taper(points, from, to, steps = 22) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, steps, 1, 12);
  const p = g.getAttribute("position");
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    const r = from + (to - from) * (i / steps);
    for (let j = 0; j <= 12; j++) {
      const k = i * 13 + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}
