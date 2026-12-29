// @ts-check
// Signs of the trade beyond the first ones, at size 1: what tells a store from a smithy, or a school from a market, at a
// glance and from above. y up from what they stand on and x ahead; one set into a wall has x out of it and z along it.

import * as THREE from "three";
import { ball, dial, hoop, latheY, post, tube } from "../build/maker.js";
import { bone, brass, brick, cells, cement, cloth, disc, iron, leaf, night, paint, pale, plate, pole, pot, rock, trim, water, white, wood } from "./part-tools.js";

/** @typedef {import("../build/maker.js").Maker} Maker */
/** @typedef {import("../build/maker.js").V3} V3 */

/** A bracket out from the wall, for a sign to hang from. @param {Maker} m @param {number} l */
function bracket(m, l) {
  m.add("dark", pole([-0.03, 0.3, 0], [l, 0.32, 0], 0.022));
  m.add("dark", pole([0, 0.06, 0], [l * 0.55, 0.31, 0], 0.015));
}
/** A wheel seen from the front, with teeth. @param {number} r @param {number} n @param {number} deep */
function gear(r, n, deep) {
  /** @type {[number, number][]} */
  const line = [];
  for (let k = 0; k < n; k++) for (const [q, f] of [[0, 0.82], [0.3, 0.82], [0.4, 1], [0.8, 1], [0.9, 0.82]]) line.push([Math.cos(((k + q) * 2 * Math.PI) / n) * r * f, Math.sin(((k + q) * 2 * Math.PI) / n) * r * f]);
  return plate(line, deep, 0.012);
}

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
export const AGE_SIGNS = {
  // ---- Homes.
  washing(m, a, b) {
    const w = dial(a, 0.9, 1.5, 2.4);
    const h = dial(b, 0.75, 1.1, 1.6);
    for (const s of [-1, 1]) {
      m.add(wood, pole([0, -0.05, (s * w) / 2], [0, h, (s * w) / 2], 0.035, 0.028));
      m.add(wood, pole([-0.14, h - 0.05, (s * w) / 2], [0.14, h - 0.05, (s * w) / 2], 0.022));
    }
    m.add(bone, tube([[0, h - 0.04, -w / 2], [0, h - 0.12, 0], [0, h - 0.04, w / 2]], 0.01, 8));
    const n = Math.round(w / 0.3);
    for (let k = 0; k < n; k++) {
      const z = ((k + 0.5) / n - 0.5) * w * 0.9;
      const long = 0.26 + 0.12 * ((k * 5) % 3);
      m.add([paint, bone, trim][k % 3], brick(0.025, long, 0.22, 0.01), { at: [0, h - 0.1 - long / 2, z], turn: [0, 0, 0.06 * ((k % 3) - 1)] });
    }
  },
  aerial(m, a, b) {
    const w = dial(a, 0.26, 0.42, 0.8);
    const h = dial(b, 0.6, 1, 1.8);
    m.add("steel", pole([0, -0.1, 0], [0, h, 0], 0.02, 0.014));
    m.add("steel", pole([-w * 0.8, h * 0.9, 0], [w * 0.8, h * 0.9, 0], 0.013));
    for (let k = 0; k < 6; k++) m.add("steel", pole([(k / 5 - 0.5) * w * 1.5, h * 0.9, -w * (0.55 + 0.09 * k)], [(k / 5 - 0.5) * w * 1.5, h * 0.9, w * (0.55 + 0.09 * k)], 0.009));
  },

  // ---- Stores.
  baskets(m, a, b) {
    const s = dial(a, 0.75, 1, 1.5);
    const h = dial(b, 0.7, 1, 1.5);
    const weave = { ...pale, finish: 25 };
    const tub = (/** @type {number} */ r, /** @type {number} */ y) => latheY([[r * 0.7, 0], [r, y * 0.6], [r * 0.92, y], [r * 0.8, y], [r * 0.8, y * 0.7]], 14);
    /** @type {[number, number, number, number][]} */
    const all = [[0, -0.24, 0.24, 0.4], [0.16, 0.26, 0.19, 0.3], [-0.24, 0.14, 0.17, 0.5]];
    all.forEach(([x, z, r, y], i) => {
      m.add(weave, tub(r, y * h), { at: [x * s, 0, z * s] });
      const what = [pot, leaf, bone][i];
      for (let k = 0; k < 6; k++) m.add(what, ball(7, 5), { at: [x * s + Math.cos(k * 2.4) * r * (k ? 0.5 : 0), y * h * 0.95 + (k ? 0 : 0.06), z * s + Math.sin(k * 2.4) * r * (k ? 0.5 : 0)], size: r * 0.36 });
    });
  },
  barrels(m, a, b) {
    const n = Math.round(dial(a, 2, 4, 7));
    const h = dial(b, 0.34, 0.46, 0.65);
    for (let k = 0; k < n; k++) {
      const row = k < 4 ? 0 : 1;
      const at = /** @type {V3} */ (row ? [((k - 4) % 2 ? 0.17 : -0.17), h, k > 5 ? 0.2 : -0.17] : [k % 2 ? 0.2 : -0.2, 0, k < 2 ? -0.21 : 0.23]);
      if (k % 3 === 2) {
        m.add(pale, brick(0.36, h * 0.86, 0.36, 0.015), { at: [at[0], at[1] + h * 0.43, at[2]] });
        for (const s of [-1, 1]) for (const q of [0.12, 0.74]) m.add(wood, brick(0.38, 0.05, 0.03, 0.008), { at: [at[0], at[1] + h * q, at[2] + s * 0.18] });
      } else {
        m.add(wood, latheY([[0.001, 0], [0.15, 0], [0.195, h * 0.5], [0.15, h], [0.13, h], [0.13, h - 0.03], [0.001, h - 0.03]], 12), { at });
        for (const q of [0.2, 0.8]) m.add("dark", hoop(0.07, 14), { at: [at[0], at[1] + h * q, at[2]], size: 0.18 });
      }
    }
  },
  hoist(m, a, b) {
    const l = dial(a, 0.45, 0.72, 1.2);
    const drop = dial(b, 0.3, 0.75, 1.6);
    m.add(wood, brick(l + 0.3, 0.12, 0.12, 0.015), { at: [l / 2 - 0.1, 0.1, 0] });
    m.add(wood, pole([0, -0.3, 0], [l * 0.55, 0.06, 0], 0.04));
    m.add("dark", hoop(0.3, 12).rotateX(Math.PI / 2), { at: [l * 0.86, -0.02, 0], size: 0.07 });
    m.add(pale, pole([l * 0.86, -0.05, 0], [l * 0.86, -drop, 0], 0.014));
    m.add(pale, ball(9, 7), { at: [l * 0.86, -drop - 0.13, 0], size: [0.15, 0.18, 0.15] });
    m.add(wood, latheY([[0.05, 0], [0.03, 0.04], [0.06, 0.08]], 7), { at: [l * 0.86, -drop + 0.02, 0] });
  },
  containers(m, a, b) {
    const n = Math.round(dial(a, 1, 3, 5));
    const l = dial(b, 0.75, 1.15, 1.8);
    for (let k = 0; k < n; k++) {
      const [x, y, z] = [[0, 0, -0.27], [0, 0, 0.27], [0.06, 0.5, -0.02], [-0.03, 0.5, 0.54], [0, 0, 0.82]][k];
      const c = [paint, trim, white][k % 3];
      m.add({ ...c, finish: 29 }, brick(l, 0.47, 0.48, 0.02), { at: [x, y + 0.25, z] });
      m.add(iron, brick(0.03, 0.44, 0.45, 0.008), { at: [x + l / 2, y + 0.25, z] });
      for (const s of [-1, 1]) m.add(c, brick(0.03, 0.4, 0.19, 0.008), { at: [x + l / 2 + 0.015, y + 0.25, z + s * 0.1] });
    }
  },

  // ---- Workshops.
  bench(m, a, b) {
    const w = dial(a, 0.55, 0.85, 1.4);
    const h = dial(b, 0.24, 0.36, 0.6);
    m.add(rock, ball(9, 6), { at: [0, h * 0.4, 0], size: [0.3, h * 0.62, w * 0.42] });
    m.add(rock, brick(0.5, 0.1, w, 0.04), { at: [0, h, 0] });
    // A hafted axe, an antler and flakes.
    m.add(wood, pole([-0.14, h + 0.08, -w * 0.32], [0.16, h + 0.1, -w * 0.05], 0.022));
    m.add(night, new THREE.ConeGeometry(0.07, 0.2, 4), { at: [0.16, h + 0.12, -w * 0.07], turn: [1.4, 0.4, 0], size: [1, 1, 0.45] });
    m.add(bone, tube([[-0.1, h + 0.07, w * 0.12], [0.02, h + 0.12, w * 0.24], [0.16, h + 0.1, w * 0.3]], 0.024, 8));
    m.add(bone, pole([0.02, h + 0.11, w * 0.23], [-0.05, h + 0.2, w * 0.36], 0.016, 0.008));
    for (let k = 0; k < 7; k++) m.add(k % 2 ? night : rock, new THREE.TetrahedronGeometry(0.05), { at: [0.34 + 0.07 * ((k * 3) % 4), 0.02, ((k / 6) - 0.5) * w * 0.9], turn: [k, k * 2, 0] });
  },
  anvil(m, a, b) {
    const s = dial(a, 0.8, 1, 1.5);
    const h = dial(b, 0.26, 0.36, 0.55);
    m.add(wood, latheY([[0.2, 0], [0.18, h], [0.001, h]], 11));
    m.add("dark", hoop(0.08, 14), { at: [0, h * 0.75, 0], size: 0.19 });
    m.add(iron, brick(0.26 * s, 0.05, 0.18, 0.01), { at: [0, h + 0.03, 0] });
    m.add(iron, brick(0.14 * s, 0.12, 0.1, 0.01), { at: [0, h + 0.1, 0] });
    m.add("steel", brick(0.36 * s, 0.1, 0.16, 0.015), { at: [-0.03, h + 0.2, 0] });
    m.add("steel", new THREE.ConeGeometry(0.07, 0.22 * s, 9).rotateZ(-Math.PI / 2), { at: [0.24 * s, h + 0.21, 0] });
    m.add(wood, pole([-0.1, h + 0.27, 0.02], [-0.28, h + 0.3, 0.3], 0.018));
    m.add(iron, brick(0.1, 0.07, 0.07, 0.01), { at: [-0.1, h + 0.29, 0.02], turn: [0, 0.5, 0] });
    m.add("glow", brick(0.2, 0.03, 0.04, 0.005), { at: [0.05, h + 0.27, 0.02] });
  },
  cog(m, a, b) {
    const r = dial(a, 0.26, 0.4, 0.7);
    const n = Math.round(dial(b, 7, 10, 16));
    m.add(brass, gear(r, n, 0.08), { at: [0.03, 0, 0] });
    m.add(night, plate(disc(r * 0.56, 0), 0.02, 0.004), { at: [0.1, 0, 0] });
    for (let k = 0; k < 3; k++) m.add(brass, brick(0.05, r * 1.2, r * 0.17, 0.012), { at: [0.12, 0, 0], turn: [(k * Math.PI) / 3, 0, 0] });
    m.add("steel", ball(9, 7), { at: [0.14, 0, 0], size: [0.05, r * 0.2, r * 0.2] });
    m.add("steel", gear(r * 0.5, 7, 0.07), { at: [0.03, -r * 1.02, r * 1.02] });
  },
  smokestack(m, a, b) {
    const r = dial(a, 0.13, 0.19, 0.32);
    const h = dial(b, 1.6, 2.5, 3.8);
    const bricks = { main: new THREE.Color(0x9c4f38), second: new THREE.Color(0x6d3527), finish: 16 };
    m.add(bricks, brick(r * 3.2, 0.4, r * 3.2, 0.03), { at: [0, 0.18, 0] });
    m.add(bricks, latheY([[r * 1.35, 0.36], [r * 0.9, h - 0.2], [r * 1.12, h - 0.14], [r * 1.12, h], [r * 0.8, h], [r * 0.7, h - 0.3]], 16));
    m.add(night, post(1, 12), { at: [0, h - 0.22, 0], size: [r * 0.78, 0.03, r * 0.78] });
    for (const q of [0.5, 0.72]) m.add(bone, hoop(0.05, 18), { at: [0, h * q, 0], size: r * (1.38 - 0.5 * q) });
  },
  tank(m, a, b) {
    const r = dial(a, 0.26, 0.38, 0.6);
    const h = dial(b, 1.1, 1.6, 2.4);
    const foot = h * 0.5;
    for (let k = 0; k < 4; k++) {
      const q = (k + 0.5) * (Math.PI / 2);
      const [x, z] = [Math.cos(q) * r, Math.sin(q) * r];
      m.add(iron, pole([x * 1.15, 0, z * 1.15], [x * 0.85, foot, z * 0.85], 0.03));
      const [x2, z2] = [Math.cos(q + Math.PI / 2) * r, Math.sin(q + Math.PI / 2) * r];
      m.add(iron, pole([x * 1.12, 0.06, z * 1.12], [x2 * 0.88, foot * 0.94, z2 * 0.88], 0.012));
    }
    m.add({ ...paint, finish: 13 }, latheY([[0.001, foot], [r, foot], [r * 0.97, h - 0.16], [0.001, h - 0.16]], 16));
    for (const q of [0.15, 0.5, 0.85]) m.add("dark", hoop(0.03, 18), { at: [0, foot + (h - 0.16 - foot) * q, 0], size: r * 1.01 });
    m.add(trim, latheY([[r * 1.12, h - 0.18], [0.03, h + 0.1], [0.001, h + 0.1]], 14));
    m.add(iron, pole([0, foot, 0], [0, 0, 0], 0.045));
  },

  // ---- Watches.
  beacon(m, a, b) {
    const r = dial(a, 0.14, 0.21, 0.34);
    const h = dial(b, 0.8, 1.2, 1.9);
    for (let k = 0; k < 3; k++) {
      const q = (k * 2 * Math.PI) / 3 + 0.5;
      m.add(wood, pole([Math.cos(q) * r * 1.5, -0.04, Math.sin(q) * r * 1.5], [-Math.cos(q) * r * 0.55, h, -Math.sin(q) * r * 0.55], 0.035));
    }
    m.add(night, latheY([[r * 0.5, h * 0.84], [r * 1.15, h], [r * 1.05, h], [r * 0.4, h * 0.88]], 12));
    m.add("glow", latheY([[0.001, h * 0.9], [r * 0.85, h + 0.03], [r * 0.7, h + r * 0.9], [r * 0.24, h + r * 1.9], [0.001, h + r * 2.5]], 9));
    m.light([0, h + r, 0], r * 1.7);
  },
  searchlight(m, a, b) {
    const r = dial(a, 0.16, 0.24, 0.4);
    const h = dial(b, 0.4, 0.62, 1.1);
    m.add(iron, latheY([[r * 0.9, 0], [r * 0.85, 0.06], [0.06, 0.12], [0.05, h - r]], 12));
    for (const s of [-1, 1]) m.add(iron, brick(0.06, r * 1.4, 0.04, 0.01), { at: [0, h - r * 0.4, s * r * 1.12] });
    m.add(iron, brick(0.08, 0.06, r * 2.3, 0.01), { at: [0, h - r * 1.05, 0] });
    m.add("steel", new THREE.CylinderGeometry(r, r * 0.7, r * 1.4, 18, 1).rotateZ(-Math.PI / 2), { at: [0.02, h, 0], turn: [0, 0, 0.2] });
    m.add("glow", new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.02, 18).rotateZ(-Math.PI / 2), { at: [r * 0.72 + 0.02, h + r * 0.146, 0], turn: [0, 0, 0.2] });
    m.light([r * 0.9, h + r * 0.17, 0], r * 1.5);
  },
  dish(m, a, b) {
    const r = dial(a, 0.32, 0.52, 0.95);
    const tilt = dial(b, 0.25, 0.75, 1.2);
    const h = 0.45 + r * 0.55;
    m.add(cement, latheY([[0.2, 0], [0.17, 0.08], [0.08, 0.12], [0.06, h]], 12));
    const line = /** @type {[number, number][]} */ (Array.from({ length: 7 }, (_, k) => [(r * k) / 6, 0.42 * r * (k / 6) ** 2]));
    const bowl = [...line, .../** @type {[number, number][]} */ (line.map(([x, y]) => [x, y - 0.025]).reverse())];
    const turn = /** @type {V3} */ ([0, 0, -(Math.PI / 2 - tilt)]);
    m.add(white, latheY(bowl, 24), { at: [0, h, 0], turn });
    const [ux, uy] = [Math.cos(tilt), Math.sin(tilt)];
    m.add("steel", ball(8, 6), { at: [ux * r * 0.72, h + uy * r * 0.72, 0], size: 0.045 });
    for (const s of [-1, 1]) m.add("steel", pole([ux * r * 0.2 - uy * 0, h + uy * r * 0.2, s * r * 0.66], [ux * r * 0.72, h + uy * r * 0.72, 0], 0.012));
  },

  // ---- Temples.
  stones(m, a, b) {
    const w = dial(a, 0.22, 0.34, 0.55);
    const h = dial(b, 0.8, 1.35, 2.2);
    m.add({ ...rock, finish: 15 }, new THREE.CylinderGeometry(w * 0.72, w, h, 7, 3).scale(0.62, 1, 1), { at: [0, h / 2 - 0.06, 0], turn: [0.03, 0.3, 0.05] });
    m.add(rock, ball(8, 5), { at: [-0.02, h - 0.06, 0], size: [w * 0.44, w * 0.26, w * 0.7] });
    // A ring cut into its face.
    m.add(trim, hoop(0.16, 14).rotateZ(Math.PI / 2), { at: [w * 0.56, h * 0.64, 0], size: [0.3, w * 0.4, w * 0.4], turn: [0, 0, 0.05] });
  },
  altar(m, a, b) {
    const r = dial(a, 0.16, 0.25, 0.42);
    const h = dial(b, 0.5, 0.8, 1.3);
    m.add(rock, latheY([[r * 1.3, 0], [r * 1.25, 0.1], [r * 0.7, 0.16], [r * 0.55, h * 0.5], [r * 0.75, h - 0.14], [r * 1.35, h], [r * 1.35, h + 0.05], [r, h + 0.05], [r * 0.7, h - 0.04]], 14));
    m.add("glow", latheY([[0.001, h - 0.04], [r * 0.85, h + 0.03], [r * 0.6, h + r * 0.9], [r * 0.2, h + r * 1.7], [0.001, h + r * 2.2]], 9));
    m.light([0, h + r * 0.8, 0], r * 1.6);
  },
  sunsign(m, a, b) {
    const r = dial(a, 0.16, 0.25, 0.42);
    const h = dial(b, 0.3, 0.5, 0.95);
    m.add(brass, pole([0, -0.12, 0], [0, h, 0], 0.03));
    m.add(brass, plate(disc(r, 0, 22), 0.06, 0.015), { at: [-0.03, h + r * 0.9, 0] });
    for (let k = 0; k < 10; k++) {
      const q = (k * Math.PI) / 5;
      m.add(k % 2 ? paint : brass, new THREE.ConeGeometry(0.045, r * 0.62, 4), { at: [0, h + r * 0.9 + Math.sin(q) * r * 1.36, Math.cos(q) * r * 1.36], turn: [Math.PI / 2 - q, 0, 0], size: [0.6, 1, 1] });
    }
  },
  obelisk(m, a, b) {
    const w = dial(a, 0.24, 0.36, 0.6);
    const h = dial(b, 1.3, 2.1, 3.2);
    m.add(rock, brick(w * 1.9, 0.16, w * 1.9, 0.02), { at: [0, 0.08, 0] });
    m.add(rock, brick(w * 1.4, 0.24, w * 1.4, 0.02), { at: [0, 0.27, 0] });
    m.add(rock, new THREE.CylinderGeometry(w * 0.42, w * 0.66, h - 0.6, 4).rotateY(Math.PI / 4).toNonIndexed(), { at: [0, 0.39 + (h - 0.6) / 2, 0] });
    m.add(brass, new THREE.ConeGeometry(w * 0.42, 0.24, 4).rotateY(Math.PI / 4).toNonIndexed(), { at: [0, h - 0.09, 0] });
    for (const q of [0.35, 0.5, 0.65]) m.add(trim, brick(0.02, 0.1, w * 0.34, 0.006), { at: [w * (0.49 - 0.17 * q), h * q, 0] });
  },

  // ---- Halls and schools.
  flagpole(m, a, b) {
    const w = dial(a, 0.45, 0.72, 1.2);
    const h = dial(b, 1.8, 2.5, 3.6);
    m.add(rock, latheY([[0.14, 0], [0.13, 0.12], [0.06, 0.14]], 12));
    m.add(white, pole([0, 0, 0], [0, h, 0], 0.035, 0.022));
    m.add(brass, ball(9, 7), { at: [0, h + 0.03, 0], size: 0.055 });
    // Out on the wind, in three folds.
    for (let k = 0; k < 4; k++) m.add(k % 2 ? trim : paint, brick(0.03, w * 0.6, w / 4 + 0.015, 0.006), { at: [0.05 * Math.sin(k * 1.7), h - w * 0.34 - 0.03 * k, 0.04 + ((k + 0.5) * w) / 4], turn: [0, 0.35 * Math.cos(k * 1.7), 0] });
  },
  booksign(m, a, b) {
    const w = dial(a, 0.2, 0.3, 0.5);
    const l = dial(b, 0.38, 0.55, 0.9);
    bracket(m, l + w * 0.5);
    for (const s of [-1, 1]) m.add("dark", pole([l + s * w * 0.4, 0.3, 0], [l + s * w * 0.4, 0.14, 0], 0.008));
    // An open book, seen from the street.
    for (const s of [-1, 1]) {
      m.add(paint, brick(w * 0.56, w * 0.8, 0.05, 0.01), { at: [l + s * w * 0.27, -0.06, 0.012], turn: [0, -s * 0.24, 0] });
      m.add(bone, brick(w * 0.48, w * 0.7, 0.1, 0.012), { at: [l + s * w * 0.25, -0.05, 0], turn: [0, -s * 0.24, 0] });
      for (const q of [-1, 0, 1]) for (const f of [-1, 1]) m.add(night, brick(w * 0.32, 0.016, 0.01, 0.003), { at: [l + s * w * 0.25, -0.05 + q * w * 0.18, f * 0.055], turn: [0, -s * 0.24, 0] });
    }
  },
  lectern(m, a, b) {
    const w = dial(a, 0.4, 0.62, 1);
    const h = dial(b, 0.5, 0.72, 1.1);
    m.add(wood, brick(0.3, 0.06, 0.36, 0.012), { at: [0, 0.03, 0] });
    m.add(wood, latheY([[0.07, 0.05], [0.04, 0.14], [0.05, h * 0.5], [0.035, h * 0.9]], 9));
    m.add(wood, brick(0.44, 0.04, w, 0.012), { at: [0, h, 0], turn: [0, 0, 0.42] });
    m.add(bone, brick(0.34, 0.02, w * 0.86, 0.006), { at: [-0.012, h + 0.03, 0], turn: [0, 0, 0.42] });
    for (const s of [-1, 1]) m.add(pale, pole([-0.19, h - 0.05, s * w * 0.45], [0.17, h + 0.11, s * w * 0.45], 0.035));
    for (let k = 0; k < 4; k++) m.add(night, brick(0.018, 0.01, w * (0.6 - 0.1 * (k % 2)), 0.002), { at: [-0.13 + k * 0.075, h - 0.012 + k * 0.033, 0], turn: [0, 0, 0.42] });
  },
  clock(m, a, b) {
    const r = dial(a, 0.24, 0.38, 0.65);
    const q = b * Math.PI + 0.9;
    m.add(rock, plate(disc(r * 1.18, 0, 26), 0.1, 0.02), { at: [-0.04, 0, 0] });
    m.add("glow", plate(disc(r * 0.98, 0, 26), 0.02, 0.004), { at: [0.06, 0, 0] });
    m.add(brass, hoop(0.07, 26).rotateZ(Math.PI / 2), { at: [0.07, 0, 0], size: r });
    for (let k = 0; k < 12; k++) m.add(night, brick(0.015, r * (k % 3 ? 0.1 : 0.2), 0.03, 0.004), { at: [0.09, Math.cos((k * Math.PI) / 6) * r * 0.8, Math.sin((k * Math.PI) / 6) * r * 0.8], turn: [(k * Math.PI) / 6, 0, 0] });
    for (const [l, t, w] of [[0.7, q * 3, 0.03], [0.46, q, 0.05]]) m.add(night, brick(0.015, r * l, w, 0.004), { at: [0.1, (Math.cos(t) * r * l) / 2, (Math.sin(t) * r * l) / 2], turn: [t, 0, 0] });
  },
  globe(m, a, b) {
    const r = dial(a, 0.2, 0.3, 0.5);
    const h = dial(b, 0.5, 0.75, 1.2);
    m.add(rock, latheY([[0.2, 0], [0.19, 0.08], [0.08, 0.14], [0.06, h - r * 0.9], [0.12, h - r * 0.95]], 12));
    m.add(water, ball(18, 12), { at: [0, h + 0.05, 0], size: r });
    for (const [q, y, s] of [[0.4, 0.3, 0.5], [2.1, -0.1, 0.62], [3.6, 0.35, 0.42], [5, -0.35, 0.45]]) m.add(leaf, ball(8, 6), { at: [Math.cos(q) * r * 0.62, h + 0.05 + y * r, Math.sin(q) * r * 0.62], size: r * s });
    m.add(brass, hoop(0.05, 22).rotateX(Math.PI / 2), { at: [0, h + 0.05, 0], size: r * 1.16, turn: [0, 0, 0.4] });
  },

  // ---- Markets.
  stall(m, a, b) {
    const w = dial(a, 0.75, 1.1, 1.8);
    const h = dial(b, 0.95, 1.2, 1.6);
    m.add(pale, brick(0.5, 0.05, w, 0.012), { at: [0, 0.44, 0] });
    m.add(cloth, brick(0.03, 0.36, w * 0.98, 0.008), { at: [0.25, 0.25, 0] });
    for (const x of [-0.3, 0.3]) for (const s of [-1, 1]) m.add(wood, pole([x, 0, s * w * 0.48], [x, h - (x > 0 ? 0.16 : 0), s * w * 0.48], 0.026));
    const n = Math.round(w / 0.17);
    for (let k = 0; k < n; k++) {
      const z = ((k + 0.5) / n - 0.5) * (w + 0.16);
      const c = k % 2 ? bone : paint;
      m.add(c, brick(0.86, 0.03, (w + 0.16) / n, 0.006), { at: [0.04, h - 0.04, z], turn: [0, 0, -0.24] });
      m.add(c, brick(0.025, 0.12, (w + 0.16) / n, 0.006), { at: [0.455, h - 0.2, z] });
    }
    const goods = [pot, leaf, trim, bone];
    for (let k = 0; k < 4; k++) for (let i = 0; i < 5; i++) m.add(goods[k], ball(7, 5), { at: [-0.13 + 0.12 * (i % 3), 0.5 + (i > 2 ? 0.05 : 0), ((k + 0.5) / 4 - 0.5) * w * 0.92 + (i % 2 ? 0.05 : -0.04)], size: 0.06 });
  },
  scalesign(m, a, b) {
    const w = dial(a, 0.22, 0.32, 0.55);
    const l = dial(b, 0.38, 0.55, 0.9);
    bracket(m, l + 0.1);
    m.add(brass, pole([l, 0.31, 0], [l, -0.02, 0], 0.018));
    m.add(brass, brick(0.03, 0.035, w * 2, 0.008), { at: [l, 0.1, 0], turn: [0.12, 0, 0] });
    for (const s of [-1, 1]) {
      const y = 0.1 - s * w * 0.12;
      for (const q of [-1, 1]) m.add(brass, pole([l, y, s * w * 0.94], [l, y - 0.26, s * w * 0.94 + q * w * 0.34], 0.007));
      m.add(brass, latheY([[0.001, 0], [w * 0.26, 0.02], [w * 0.4, 0.07], [w * 0.36, 0.07], [0.001, 0.03]], 12), { at: [l, y - 0.32, s * w * 0.94] });
    }
  },
  neon(m, a, b) {
    const w = dial(a, 0.8, 1.35, 2.3);
    const h = dial(b, 0.3, 0.46, 0.8);
    m.add("dark", brick(0.08, h, w, 0.03), { at: [0.07, 0, 0] });
    for (const s of [-1, 1]) {
      m.add("dark", brick(0.08, 0.05, 0.05, 0.01), { at: [0, 0, s * w * 0.35] });
      m.add("glow", brick(0.03, 0.028, w * 0.94, 0.008), { at: [0.125, s * h * 0.43, 0] });
    }
    // A word nobody here can read.
    const n = Math.round(w / 0.24);
    for (let k = 0; k < n; k++) {
      const z = ((k + 0.5) / n - 0.5) * w * 0.86;
      const c = k % 3 === 1 ? "glow" : paint;
      if (k % 2) m.add(c, hoop(0.24, 12).rotateZ(Math.PI / 2), { at: [0.13, 0, z], size: [1, h * 0.23, 0.075] });
      else m.add(c, brick(0.04, h * 0.56, 0.036, 0.01), { at: [0.13, 0, z - 0.05] });
      if (k % 4 === 0) m.add(c, brick(0.04, 0.036, 0.13, 0.01), { at: [0.13, h * 0.12, z] });
      if (k % 4 === 2) m.add(c, brick(0.04, h * 0.5, 0.036, 0.01), { at: [0.13, 0, z + 0.03], turn: [0.5, 0, 0] });
    }
    m.light([0.2, 0, 0], h * 0.9);
  },

  // ---- Mills and power.
  millstone(m, a, b) {
    const r = dial(a, 0.3, 0.44, 0.7);
    const h = dial(b, 0.13, 0.19, 0.32);
    for (const [x, y, t] of /** @type {const} */ ([[0, h / 2, 0], [0.05, h * 1.5 + 0.01, 0.06]])) {
      m.add(rock, new THREE.CylinderGeometry(r, r, h, 18), { at: [x, y, 0], turn: [0, 0, t] });
      m.add(night, post(1, 9), { at: [x, y + h / 2 - 0.02, 0], size: [r * 0.17, 0.025, r * 0.17], turn: [0, 0, t] });
      for (let k = 0; k < 6; k++) m.add(night, brick(r * 0.6, 0.012, 0.022, 0.003), { at: [x + Math.cos((k * Math.PI) / 3) * r * 0.6, y + h / 2 + 0.002 + Math.cos((k * Math.PI) / 3) * r * 0.6 * t, Math.sin((k * Math.PI) / 3) * r * 0.6], turn: [0, (-k * Math.PI) / 3, 0] });
    }
    m.add(pale, ball(9, 7), { at: [r * 1.15, 0.16, r * 0.5], size: [0.16, 0.19, 0.14] });
    m.add(pale, ball(9, 7), { at: [r * 1.05, 0.14, -r * 0.4], size: [0.16, 0.16, 0.17] });
  },
  waterwheel(m, a, b) {
    const r = dial(a, 0.55, 0.8, 1.15);
    const w = dial(b, 0.18, 0.28, 0.45);
    const n = 12;
    const x = 0.1 + w / 2;
    for (const s of [-1, 1]) m.add(wood, hoop(0.05, 24).rotateZ(Math.PI / 2), { at: [x + (s * w) / 2, 0, 0], size: r });
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * Math.PI) / n;
      m.add(pale, brick(w, 0.2 * r + 0.08, 0.035, 0.01), { at: [x, Math.cos(q) * r, Math.sin(q) * r], turn: [q + 0.25, 0, 0] });
      if (k % 2 === 0) for (const s of [-1, 1]) m.add(wood, brick(0.035, r, 0.05, 0.01), { at: [x + (s * w) / 2, (Math.cos(q) * r) / 2, (Math.sin(q) * r) / 2], turn: [q, 0, 0] });
    }
    m.add(wood, pole([-0.05, 0, 0], [x + w / 2 + 0.1, 0, 0], 0.07));
    // The stream it stands in.
    m.add(water, brick(w + 0.3, 0.06, r * 2.5, 0.02), { at: [x, -r - 0.02, 0] });
    for (const s of [-1, 1]) m.add(rock, brick(0.08, 0.14, r * 2.5, 0.03), { at: [x + s * (w / 2 + 0.17), -r - 0.02, 0] });
  },
  millsails(m, a, b) {
    const r = dial(a, 0.8, 1.2, 1.8);
    const w = dial(b, 0.2, 0.3, 0.46);
    m.add(wood, pole([-0.15, 0, 0], [0.34, 0.04, 0], 0.08));
    m.add(wood, ball(10, 8), { at: [0.36, 0.04, 0], size: 0.12 });
    for (let k = 0; k < 4; k++) {
      const q = (k * Math.PI) / 2 + 0.42;
      const [c, s] = [Math.cos(q), Math.sin(q)];
      m.add(wood, brick(0.05, r, 0.06, 0.01), { at: [0.33, 0.04 + (c * r) / 2, (s * r) / 2], turn: [q, 0, 0] });
      // Cloth on a lattice, to one side of the arm.
      const mid = r * 0.6;
      m.add(bone, brick(0.02, r * 0.74, w, 0.005), { at: [0.32, 0.04 + c * mid - s * (w / 2 + 0.03), s * mid + c * (w / 2 + 0.03)], turn: [q, 0, 0] });
      for (let i = 0; i < 5; i++) {
        const f = r * (0.25 + 0.175 * i);
        m.add(wood, brick(0.035, 0.026, w + 0.04, 0.006), { at: [0.33, 0.04 + c * f - s * (w / 2 + 0.02), s * f + c * (w / 2 + 0.02)], turn: [q, 0, 0] });
      }
    }
  },
  pylon(m, a, b) {
    const w = dial(a, 0.24, 0.36, 0.6);
    const h = dial(b, 1.7, 2.5, 3.6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.add("steel", pole([x * w, 0, z * w], [x * 0.05, h, z * 0.05], 0.022, 0.014));
    const n = 5;
    const at = (/** @type {number} */ t) => w * (1 - t) + 0.05 * t;
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [k / n, (k + 1) / n];
      for (const s of [-1, 1]) for (const f of [-1, 1]) {
        m.add("steel", pole([s * at(t0), h * t0, f * at(t0)], [s * at(t1), h * t1, -f * at(t1)], 0.01));
        m.add("steel", pole([f * at(t0), h * t0, s * at(t0)], [-f * at(t1), h * t1, s * at(t1)], 0.01));
      }
    }
    for (const [t, l] of [[0.74, 1.5], [0.9, 1.1]]) {
      m.add("steel", brick(0.05, 0.05, w * 2 * l, 0.01), { at: [0, h * t, 0] });
      for (const s of [-1, 1]) m.add(bone, latheY([[0.02, 0], [0.045, 0.04], [0.02, 0.07], [0.045, 0.11], [0.02, 0.15]], 8), { at: [0, h * t - 0.17, s * w * l * 0.94] });
    }
  },
  turbine(m, a, b) {
    const r = dial(a, 0.6, 0.95, 1.5);
    const h = dial(b, 1.7, 2.5, 3.6);
    m.add(cement, latheY([[0.18, 0], [0.16, 0.06], [0.08, 0.07]], 14));
    m.add(white, pole([0, 0, 0], [0, h, 0], 0.075, 0.042));
    m.add(white, ball(14, 9), { at: [0.03, h + 0.03, 0], size: [0.2, 0.08, 0.08] });
    m.add(white, ball(10, 8), { at: [0.24, h + 0.03, 0], size: [0.08, 0.06, 0.06] });
    for (let k = 0; k < 3; k++) {
      const q = (k * 2 * Math.PI) / 3 + 0.3;
      const [c, s] = [Math.cos(q), Math.sin(q)];
      m.add(white, new THREE.CylinderGeometry(0.018, 0.055, r, 7).scale(0.34, 1, 1).rotateY(0.5), { at: [0.25, h + 0.03 + (c * r) / 2, (s * r) / 2], turn: [q, 0, 0] });
      m.add(paint, brick(0.022, r * 0.1, 0.05, 0.004), { at: [0.25, h + 0.03 + c * r * 0.84, s * r * 0.84], turn: [q, 0, 0] });
    }
  },
  solar(m, a, b) {
    const n = Math.round(dial(a, 1, 2, 4));
    const tilt = dial(b, 0.15, 0.5, 0.9);
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * 0.68;
      const y = 0.14 + Math.sin(tilt) * 0.42;
      m.add(cells, brick(0.86, 0.035, 0.64, 0.006), { at: [0, y, z], turn: [0, 0, -tilt] });
      m.add(white, brick(0.88, 0.02, 0.66, 0.004), { at: [-0.008, y - 0.022, z], turn: [0, 0, -tilt] });
      for (const s of [-1, 1]) {
        m.add("steel", pole([-0.3, 0, z + s * 0.22], [-0.3, y + Math.tan(tilt) * 0.28, z + s * 0.22], 0.018));
        m.add("steel", pole([0.32, 0, z + s * 0.22], [0.32, Math.max(0.03, y - Math.tan(tilt) * 0.32), z + s * 0.22], 0.018));
      }
    }
  },
};
