// @ts-check
// What the fittings of vehicles are drawn with: stuffs that keep their own colour, rods and rims, shafts and blades. Shared
// by those for land, sea and air (vehicle-part-meshes.js) and those for under the sea (deep-part-meshes.js).

import * as THREE from "three";
import { TRIM } from "../build/finish.js";
import { MAIN, SECOND, latheY, loft } from "../build/maker.js";

/** @typedef {import("../build/maker.js").V3} V3 */
/** @typedef {import("../build/maker.js").Maker} Maker */
/** @typedef {import("../../core/build/loft.js").Step} Step */

export const PI = Math.PI;
/** What is made of planks, sewn or cast, whatever the painter says of the rest. @param {number} main @param {number} finish @param {number} [second] */
export const stuff = (main, finish, second = main) => ({ main: new THREE.Color(main), second: new THREE.Color(second), finish });
export const WOOD = stuff(0x8b6239, 13, 0x5d3f24);
export const DARKWOOD = stuff(0x5a3d25, 13, 0x3a2817);
export const ROPE = stuff(0xb99a63, 0);
export const LEATHER = stuff(0x6d4228, 0);
export const BRASS = stuff(0xc79a3f, 2);
export const HIDE = stuff(0xa9804f, 18, 0x7c5a33);
/** Cloth that takes the painter's colours but none of its plates or rivets. */
export const CLOTH = { main: MAIN, second: SECOND, finish: TRIM.rubber };
export const TRIMMED = { main: SECOND, second: MAIN, finish: TRIM.rubber };

/** A wheel's rim about z: outer and inner radius, half as broad. @param {number} r @param {number} inner @param {number} wide */
export const rim = (r, inner, wide) => latheY([[inner, -wide], [r - 0.01, -wide], [r, -wide * 0.7], [r, wide * 0.7], [r - 0.01, wide], [inner, wide], [inner, -wide]], 40).rotateX(PI / 2);
/** A rod between two points. @param {V3} a @param {V3} b @param {number} r @param {number} [round] */
export function rod(a, b, r, round = 10) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  return new THREE.CylinderGeometry(r, r, l, round).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a);
}
/** A rod across, along z. @param {number} from @param {number} to @param {number} r @param {number} [x] @param {number} [y] */
export const across = (from, to, r, x = 0, y = 0) => rod([x, y, from], [x, y, to], r, 14);

/** A shaft along a line between two points, by [share of the way, thickness in `r`]. @param {V3} a @param {V3} b @param {[number, number][]} line @param {number} r */
export function shank(a, b, line, r) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = d.length();
  return latheY([[0.001, line[0][0] * l], ...line.map(([u, w]) => /** @type {[number, number]} */ ([w * r, u * l])), [0.001, line[line.length - 1][0] * l]], 26).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a);
}

/** A screw's or an airscrew's blades about x. @param {Maker} m @param {import("../build/maker.js").Slot | import("../build/finish.js").Coat} slot @param {number} n @param {number} r @param {number} wide @param {number} twist @param {number} [thick] */
export function blades(m, slot, n, r, wide, twist, thick = 0.03) {
  /** @type {Step[]} */
  const shape = [[0, 0.22, 0.5, 0.5, 2, 0], [0.35, 0.5, 0.5, 0.5, 2, 0], [0.75, 0.46, 0.4, 0.4, 2, 0], [1, 0.16, 0.3, 0.3, 2, 0]];
  for (let k = 0; k < n; k++) {
    const g = loft(shape, [r, thick, wide], [0.04, 0.4], [0.12, 0.9]).translate(r / 2, 0, 0).rotateX(PI / 2 + twist).rotateZ(PI / 2).rotateX((k * 2 * PI) / n);
    m.add(slot, g);
  }
}
