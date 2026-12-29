// @ts-check
// The things that lie and stand about in a place (src/core/place/dressing.js), each as one model in the clay the
// buildings are made of: the buildings' own signs and details where there are some, and what only stands in the open
// here. Matt, soft-edged and a little too large, so that each is told from above. Render-side only.
//
// Space: y up from the ground, x the way it faces, one unit is how tall the people stand.

import * as THREE from "three";
import { hueColour } from "../../core/build/finishes.js";
import { PaintedKit } from "../build/finish.js";
import { Maker, ball, block, hoop, latheY } from "../build/maker.js";
import { coatWith } from "../build/piece-mesh.js";
import { buildingPartMesh } from "../building/building-part-meshes.js";
import { MATT, bloom, bone, brass, brick, cells, cement, grass, iron, leaf, night, paint, pale, plate, pole, pot, rock, stuff, trim, water, white, wood } from "../building/part-tools.js";

/** @typedef {import("../build/maker.js").V3} V3 */

const straw = { ...stuff(0xd9b45a, MATT), finish: 12 };
const dirt = stuff(0x5a3a22, MATT);
const hide = { ...stuff(0xd8b08a, MATT), finish: 18 };
const flower = [bloom, stuff(0xf2c84b, MATT), stuff(0x9a7bd0, MATT), stuff(0xf0ece0, MATT)];
const fruit = [stuff(0xd9512f, MATT), stuff(0xf0a02c, MATT), stuff(0x8bb13c, MATT)];
const sunny = stuff(0xe9b63c, MATT);
const glass = stuff(0x5f97a8, 1);

/** A bush of a few round lumps. @param {Maker} m @param {V3} at @param {number} r */
function lumps(m, [x, y, z], r, n = 5) {
  for (let k = 0; k < n; k++) m.add(k % 3 === 1 ? grass : leaf, ball(9, 7), { at: [x + Math.cos(k * 2.4) * r * (k ? 0.55 : 0), y + r * (0.55 + 0.16 * (k % 3)), z + Math.sin(k * 2.4) * r * (k ? 0.55 : 0)], size: [r * 0.66, r * 0.6, r * 0.66] });
}
/** Four wheels, or two. @param {Maker} m @param {number[]} xs @param {number} z @param {number} r */
function wheels(m, xs, z, r) {
  for (const x of xs) for (const s of [-1, 1]) {
    m.add("rubber", new THREE.CylinderGeometry(r, r, 0.13, 14).rotateX(Math.PI / 2), { at: [x, r, s * z] });
    m.add(pale, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.15, 10).rotateX(Math.PI / 2), { at: [x, r, s * z] });
  }
}

/** What has no model among the building's own pieces. @type {Readonly<Record<string, (m: Maker) => void>>} */
const OWN = {
  // ---- A camp's.
  torch(m) {
    m.add(wood, pole([0, -0.05, 0], [0, 1.15, 0], 0.045, 0.035));
    m.add(stuff(0x2f2119, MATT), latheY([[0.05, 0], [0.1, 0.1], [0.09, 0.2], [0.02, 0.22]], 9), { at: [0, 1.08, 0] });
    m.add("glow", latheY([[0.07, 0], [0.095, 0.09], [0.05, 0.22], [0.001, 0.34]], 8), { at: [0, 1.24, 0] });
  },
  seat(m) {
    m.add(wood, pole([0, 0.17, -0.55], [0, 0.17, 0.55], 0.17, 0.155));
    for (const s of [-1, 1]) m.add(pale, new THREE.CylinderGeometry(0.135, 0.135, 0.02, 12).rotateX(Math.PI / 2), { at: [0, 0.17, s * 0.555] });
  },
  stump(m) {
    m.add(wood, latheY([[0.34, 0], [0.27, 0.12], [0.26, 0.34], [0.24, 0.36]], 11));
    m.add(pale, new THREE.CylinderGeometry(0.24, 0.24, 0.02, 11), { at: [0, 0.36, 0] });
    // The axe stands in it.
    m.add(pale, pole([-0.1, 0.42, 0], [0.32, 0.92, 0.05], 0.026));
    m.add(rock, brick(0.2, 0.13, 0.06, 0.02), { at: [-0.06, 0.45, 0], turn: [0, 0, 0.87] });
    for (const [x, z, a] of [[0.4, 0.3, 0.5], [0.35, -0.32, 2], [-0.42, 0.16, 1.2]]) m.add(pale, pole([x, 0.05, z], [x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3], 0.05));
  },
  logstack(m) {
    for (let y = 0; y < 3; y++) for (let k = 0; k < 4 - y; k++) {
      const z = (k - (3 - y) / 2) * 0.27;
      const long = 0.72 - 0.05 * ((k + y) % 2);
      m.add(wood, pole([-long, 0.135 + y * 0.225, z], [long, 0.135 + y * 0.225, z], 0.132, 0.122));
      for (const s of [-1, 1]) m.add(pale, new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10).rotateZ(Math.PI / 2), { at: [s * long, 0.135 + y * 0.225, z] });
    }
    for (const s of [-1, 1]) for (const x of [-0.45, 0.45]) m.add(wood, pole([x, 0, s * 0.6], [x, 0.5, s * 0.58], 0.04));
  },
  hiderack(m) {
    for (const s of [-1, 1]) m.add(wood, pole([0, -0.05, s * 0.55], [0, 1.15, s * 0.5], 0.04));
    m.add(wood, pole([0, 1.08, -0.62], [0, 1.08, 0.62], 0.034));
    m.add(wood, pole([0, 0.18, -0.58], [0, 0.18, 0.58], 0.03));
    const line = /** @type {[number, number][]} */ ([[-0.4, 0.95], [-0.32, 0.72], [-0.4, 0.34], [-0.2, 0.42], [0, 0.26], [0.2, 0.42], [0.4, 0.34], [0.32, 0.72], [0.4, 0.95], [0.12, 0.98], [0, 1.02], [-0.12, 0.98]]);
    m.add(hide, plate(line, 0.035, 0.01));
    for (const [z, y] of [[-0.4, 0.95], [0.4, 0.95], [-0.4, 0.34], [0.4, 0.34]]) m.add(bone, pole([0, y, z], [0, y > 0.6 ? 1.08 : 0.18, z * 1.3], 0.01));
  },
  drying(m) {
    for (const s of [-1, 1]) for (const q of [-1, 1]) m.add(wood, pole([q * 0.3, -0.05, s * 0.6], [-q * 0.05, 1.1, s * 0.56], 0.034));
    for (const y of [1, 0.62]) m.add(wood, pole([y > 0.8 ? 0 : 0.12, y, -0.68], [y > 0.8 ? 0 : 0.12, y, 0.68], 0.028));
    for (let k = 0; k < 6; k++) {
      const z = (k - 2.5) * 0.19;
      m.add([stuff(0xb06a4a, MATT), stuff(0x9fb4bd, MATT), stuff(0xc98a5a, MATT)][k % 3], ball(8, 6), { at: [0, 0.8, z], size: [0.035, 0.17, 0.065] });
    }
  },
  spearrack(m) {
    for (const s of [-1, 1]) m.add(wood, pole([0, -0.05, s * 0.45], [0, 0.72, s * 0.45], 0.045));
    m.add(wood, pole([0, 0.66, -0.52], [0, 0.66, 0.52], 0.035));
    for (let k = 0; k < 4; k++) {
      const z = (k - 1.5) * 0.22;
      m.add(pale, pole([0.28, 0, z], [-0.14, 1.45, z], 0.02));
      m.add(rock, new THREE.ConeGeometry(0.055, 0.2, 5), { at: [-0.165, 1.54, z], turn: [0, 0, 0.28] });
    }
    m.add(paint, latheY([[0.001, 0], [0.16, 0.03], [0.24, 0.07], [0.25, 0.09], [0.001, 0.1]], 14).rotateZ(-Math.PI / 2), { at: [0.24, 0.27, 0.34], turn: [0, 0, 0.3] });
  },
  dummy(m) {
    m.add(wood, pole([0, -0.05, 0], [0, 0.95, 0], 0.045));
    m.add(wood, pole([0, 0.76, -0.4], [0, 0.76, 0.4], 0.03));
    m.add(straw, latheY([[0.1, 0.36], [0.2, 0.46], [0.22, 0.66], [0.15, 0.84], [0.06, 0.88]], 11));
    m.add(straw, ball(10, 8), { at: [0, 1.02, 0], size: 0.15 });
    m.add(paint, hoop(0.1, 14).rotateZ(Math.PI / 2), { at: [0.2, 0.62, 0], size: 0.11 });
  },
  stones(m) {
    for (const [x, y, z, r, q] of [[0, 0.2, 0, 0.3, 1], [0.33, 0.13, 0.22, 0.2, 2], [-0.27, 0.13, 0.26, 0.2, 3], [0.12, 0.12, -0.34, 0.19, 4], [0.03, 0.46, 0.06, 0.17, 5]]) m.add(rock, new THREE.DodecahedronGeometry(1, 0), { at: [x, y, z], turn: [q, q * 2, q * 3], size: [r, r * 0.8, r * 0.92] });
  },

  // ---- A town's.
  crates(m) {
    for (const [x, y, z, a, s] of [[0, 0, -0.24, 0.1, 0.42], [0.05, 0, 0.26, -0.15, 0.4], [0, 0.42, 0, 0.3, 0.36]]) {
      m.add(pale, brick(s, s, s, 0.02), { at: [x, y + s / 2, z], turn: [0, a, 0] });
      for (const q of [0.12, 0.88]) m.add(wood, brick(s * 1.05, s * 0.14, s * 1.05, 0.012), { at: [x, y + s * q, z], turn: [0, a, 0] });
    }
  },
  sacks(m) {
    for (const [x, y, z, r, a] of [[0, 0, -0.22, 0.24, 0], [0.06, 0, 0.24, 0.23, 1], [-0.02, 0.27, 0.02, 0.22, 2], [0.32, 0, 0, 0.2, 3]]) {
      m.add(stuff([0xd8c39a, 0xcab07f][a % 2], MATT), latheY([[r * 0.75, 0], [r, r * 0.5], [r * 0.85, r * 1.2], [r * 0.3, r * 1.55], [r * 0.42, r * 1.8], [r * 0.1, r * 1.76]], 11), { at: [x, y, z], turn: [0.1 * (a - 1), a, 0.08 * a] });
      m.add(wood, hoop(0.2, 10), { at: [x, y + r * 1.55, z], size: r * 0.3 });
    }
  },
  hay(m) {
    m.add(straw, new THREE.CylinderGeometry(0.36, 0.36, 0.52, 16).rotateX(Math.PI / 2), { at: [0, 0.35, 0] });
    for (const s of [-1, 1]) m.add(wood, hoop(0.03, 16).rotateX(Math.PI / 2), { at: [0, 0.35, s * 0.14], size: 0.365 });
    m.add(straw, ball(10, 6), { at: [0.36, 0.06, 0.24], size: [0.24, 0.1, 0.22] });
  },
  garden(m) {
    m.add(dirt, brick(1.24, 0.1, 1.5, 0.03), { at: [0, 0.04, 0] });
    for (const s of [-1, 1]) {
      m.add(pale, brick(1.36, 0.16, 0.07, 0.015), { at: [0, 0.08, s * 0.77] });
      m.add(pale, brick(0.07, 0.16, 1.56, 0.015), { at: [s * 0.65, 0.08, 0] });
    }
    for (let q = 0; q < 4; q++) for (let k = 0; k < 5; k++) {
      const at = /** @type {V3} */ ([(q - 1.5) * 0.3, 0.13, (k - 2) * 0.28]);
      if (q === 1) m.add(fruit[2], ball(8, 6), { at, size: [0.11, 0.1, 0.11] });
      else if (q === 3) {
        m.add(leaf, new THREE.ConeGeometry(0.09, 0.26, 6), { at: [at[0], 0.23, at[2]] });
        m.add(fruit[0], ball(6, 5), { at: [at[0] + 0.07, 0.2, at[2]], size: 0.05 });
      } else m.add(q ? leaf : grass, new THREE.ConeGeometry(0.1, 0.2, 6), { at: [at[0], 0.18, at[2]] });
    }
  },
  flowers(m) {
    m.add(rock, latheY([[0.44, 0], [0.47, 0.12], [0.43, 0.16], [0.38, 0.1]], 16));
    m.add(dirt, new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), { at: [0, 0.1, 0] });
    lumps(m, [0, 0.03, 0], 0.32, 6);
    for (let k = 0; k < 14; k++) {
      const r = 0.36 * Math.sqrt((k + 0.5) / 14);
      m.add(flower[k % 4], ball(7, 5), { at: [Math.cos(k * 2.4) * r, 0.42 - r * 0.42, Math.sin(k * 2.4) * r], size: 0.062 });
    }
  },
  trough(m) {
    m.add(wood, brick(0.42, 0.3, 1.1, 0.02), { at: [0, 0.2, 0] });
    m.add(water, brick(0.32, 0.02, 1, 0.004), { at: [0, 0.35, 0] });
    for (const s of [-1, 1]) m.add(pale, brick(0.5, 0.34, 0.08, 0.015), { at: [0, 0.18, s * 0.42] });
  },
  lantern(m) {
    m.add(wood, pole([0, -0.05, 0], [0, 1.5, 0], 0.055, 0.045));
    m.add(wood, pole([-0.06, 1.42, 0], [0.4, 1.42, 0], 0.03));
    m.add(wood, pole([0, 1.14, 0], [0.25, 1.4, 0], 0.022));
    m.add(iron, pole([0.34, 1.42, 0], [0.34, 1.3, 0], 0.01));
    m.add(iron, new THREE.ConeGeometry(0.13, 0.1, 6), { at: [0.34, 1.29, 0] });
    m.add("glow", brick(0.13, 0.17, 0.13, 0.02), { at: [0.34, 1.16, 0] });
    m.add(iron, brick(0.17, 0.03, 0.17, 0.008), { at: [0.34, 1.06, 0] });
  },
  bench(m) {
    m.add(pale, brick(0.34, 0.06, 1, 0.015), { at: [0, 0.32, 0] });
    m.add(pale, brick(0.05, 0.24, 1, 0.015), { at: [-0.17, 0.52, 0], turn: [0, 0, 0.16] });
    for (const s of [-1, 1]) m.add(wood, brick(0.3, 0.3, 0.07, 0.015), { at: [0, 0.15, s * 0.36] });
  },
  signpost(m) {
    m.add(wood, pole([0, -0.05, 0], [0, 1.7, 0], 0.06, 0.05));
    for (const [y, a, l] of [[1.5, 0.3, 0.62], [1.27, 2.5, 0.54], [1.04, 4.4, 0.58]]) m.add(pale, plate([[-0.08, 0.08], [l, 0.08], [l + 0.12, 0], [l, -0.08], [-0.08, -0.08]], 0.045, 0.01), { at: [0, y, 0], turn: [0, a, 0] });
    m.add(wood, ball(8, 6), { at: [0, 1.72, 0], size: 0.08 });
  },
  stall(m) {
    // An open stand under a striped cloth, its goods sloped towards whoever comes.
    for (const x of [-0.42, 0.42]) for (const s of [-1, 1]) m.add(wood, pole([x, -0.05, s * 0.72], [x, x > 0 ? 1.16 : 1.42, s * 0.72], 0.04));
    m.add(pale, brick(0.62, 0.4, 1.36, 0.02), { at: [0.08, 0.24, 0] });
    for (let k = 0; k < 4; k++) {
      const z = (k - 1.5) * 0.33;
      m.add(wood, brick(0.52, 0.1, 0.3, 0.012), { at: [0.12, 0.5, z], turn: [0, 0, -0.22] });
      for (let q = 0; q < 6; q++) m.add(fruit[k % 3], ball(7, 5), { at: [0.12 + ((q % 3) - 1) * 0.15, 0.585 - ((q % 3) - 1) * 0.033, z + (q < 3 ? -0.07 : 0.07)], size: 0.075 });
    }
    const stripes = 7;
    for (let k = 0; k < stripes; k++) {
      const z = (k - (stripes - 1) / 2) * 0.235;
      const c = k % 2 ? bone : paint;
      m.add(c, brick(1.28, 0.035, 0.236, 0.006), { at: [0.06, 1.34, z], turn: [0, 0, -0.26] });
      m.add(c, plate([[-0.118, 0.02], [0.118, 0.02], [0.118, -0.1], [0.06, -0.16], [-0.06, -0.16], [-0.118, -0.1]], 0.03, 0.005), { at: [0.67, 1.16, z] });
    }
  },
  books(m) {
    for (const s of [-1, 1]) m.add(wood, pole([0, -0.05, s * 0.34], [0, 0.95, s * 0.34], 0.045));
    m.add(wood, brick(0.08, 0.62, 0.9, 0.02), { at: [0, 0.76, 0] });
    // An open book on the board.
    for (const s of [-1, 1]) m.add(bone, brick(0.03, 0.36, 0.27, 0.01), { at: [0.06, 0.77, s * 0.14], turn: [0, s * 0.16, 0] });
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) m.add(night, brick(0.012, 0.022, 0.18, 0.003), { at: [0.082, 0.86 - k * 0.09, s * 0.14], turn: [0, s * 0.16, 0] });
    for (const s of [-1, 1]) m.add(paint, brick(0.16, 0.05, 0.52, 0.01), { at: [0, 1.12, s * 0.24], turn: [s * 0.3, 0, 0] });
  },

  // ---- A city's.
  lamp(m) {
    m.add("dark", latheY([[0.13, 0], [0.12, 0.12], [0.06, 0.2], [0.042, 0.34], [0.034, 1.78], [0.07, 1.82], [0.03, 1.86]], 10));
    m.add("glow", latheY([[0.07, 0], [0.16, 0.12], [0.16, 0.24], [0.1, 0.33], [0.001, 0.36]], 10), { at: [0, 1.86, 0] });
    m.add("dark", latheY([[0.19, 0], [0.1, 0.09], [0.001, 0.13]], 10), { at: [0, 2.15, 0] });
  },
  planter(m) {
    m.add(cement, brick(0.62, 0.3, 0.62, 0.03), { at: [0, 0.15, 0] });
    lumps(m, [0, 0.2, 0], 0.34, 5);
    for (let k = 0; k < 7; k++) m.add(flower[k % 2], ball(6, 5), { at: [Math.cos(k * 2.4) * 0.26, 0.5 + 0.03 * (k % 3), Math.sin(k * 2.4) * 0.26], size: 0.05 });
  },
  hedge(m) {
    m.add(leaf, block(0.4, 0.5, 1.3, 5), { at: [0, 0.25, 0] });
    for (let k = 0; k < 7; k++) m.add(k % 2 ? grass : leaf, ball(8, 6), { at: [0.03 * ((k % 3) - 1), 0.46, (k - 3) * 0.2], size: [0.2, 0.13, 0.15] });
  },
  bollard(m) {
    m.add(cement, latheY([[0.11, 0], [0.1, 0.34], [0.12, 0.38], [0.1, 0.46], [0.001, 0.5]], 11));
  },
  cafe(m) {
    m.add(white, latheY([[0.2, 0], [0.04, 0.04], [0.035, 0.44], [0.3, 0.46], [0.3, 0.5], [0.001, 0.5]], 14));
    m.add(iron, pole([0, 0.4, 0], [0, 1.4, 0], 0.025));
    for (let k = 0; k < 8; k++) m.add(k % 2 ? bone : paint, new THREE.ConeGeometry(0.72, 0.28, 3, 1, false, (k * Math.PI) / 4, Math.PI / 4 + 0.01), { at: [0, 1.38, 0] });
    for (const a of [0.5, 2.6, 4.7]) {
      m.add(sunny, latheY([[0.13, 0], [0.13, 0.26], [0.15, 0.28], [0.001, 0.3]], 10), { at: [Math.cos(a) * 0.52, 0, Math.sin(a) * 0.52] });
    }
  },
  sculpture(m) {
    m.add(cement, brick(0.7, 0.34, 0.7, 0.04), { at: [0, 0.17, 0] });
    m.add(paint, new THREE.TorusGeometry(0.42, 0.13, 10, 28), { at: [0, 0.92, 0], turn: [0.3, 0.5, 0] });
    m.add(brass, ball(14, 10), { at: [0, 0.92, 0], size: 0.17 });
  },
  panel(m) {
    m.add(iron, pole([0, 0, 0], [0, 0.55, 0], 0.05));
    m.add(cells, brick(0.95, 0.06, 1.3, 0.012), { at: [0, 0.68, 0], turn: [0, 0, -0.5] });
    m.add(cement, brick(0.36, 0.08, 0.36, 0.02), { at: [0, 0.04, 0] });
  },

  // ---- What burns in the middle of the place, as it grows: the first fire is never let go out.
  campfire(m) {
    for (let k = 0; k < 11; k++) m.add(rock, new THREE.DodecahedronGeometry(1, 0), { at: [Math.cos(k * 0.571) * 0.72, 0.1, Math.sin(k * 0.571) * 0.72], turn: [k, k * 2, 0], size: [0.19, 0.16, 0.18] });
    for (let k = 0; k < 6; k++) m.add(wood, pole([Math.cos(k * 1.047) * 0.5, 0.06, Math.sin(k * 1.047) * 0.5], [-Math.cos(k * 1.047) * 0.05, 0.38, -Math.sin(k * 1.047) * 0.05], 0.06));
  },
  hearthstone(m) {
    m.add(rock, latheY([[1.18, 0], [1.2, 0.16], [1.1, 0.24], [0.82, 0.24], [0.76, 0.12], [0.7, 0.08]], 26));
    for (let k = 0; k < 14; k++) m.add(rock, brick(0.36, 0.2, 0.42, 0.05), { at: [Math.cos(k * 0.4488) * 0.97, 0.23, Math.sin(k * 0.4488) * 0.97], turn: [0, -k * 0.4488, 0] });
    m.add(stuff(0x2a211c, MATT), new THREE.CylinderGeometry(0.8, 0.8, 0.06, 20), { at: [0, 0.1, 0] });
    for (let k = 0; k < 6; k++) m.add(wood, pole([Math.cos(k * 1.047) * 0.55, 0.12, Math.sin(k * 1.047) * 0.55], [-Math.cos(k * 1.047) * 0.06, 0.52, -Math.sin(k * 1.047) * 0.06], 0.075));
  },
  monument(m) {
    for (const [r, y, h] of [[2, 0, 0.14], [1.62, 0.14, 0.14], [1.26, 0.28, 0.14]]) m.add(cement, latheY([[r, 0], [r, h - 0.03], [r - 0.03, h], [0.001, h]], 32), { at: [0, y, 0] });
    m.add(water, new THREE.TorusGeometry(1.44, 0.09, 8, 34).rotateX(Math.PI / 2).scale(1, 0.4, 1), { at: [0, 0.29, 0] });
    m.add(rock, latheY([[0.62, 0.42], [0.6, 0.6], [0.42, 0.7], [0.36, 1.7], [0.5, 1.84], [0.5, 1.94]], 8));
    m.add(brass, latheY([[0.2, 1.94], [0.3, 2.02], [0.62, 2.22], [0.66, 2.3], [0.56, 2.3], [0.3, 2.12], [0.001, 2.1]], 20));
    // The people's colour round its foot, in stone.
    m.add(paint, hoop(0.09, 26), { at: [0, 1.2, 0], size: 0.41 });
    for (let k = 0; k < 4; k++) m.add(paint, plate([[0.12, 0], [0.12, 0.44], [0, 0.56], [-0.12, 0.44], [-0.12, 0]], 0.05, 0.01), { at: [Math.cos(k * 1.5708) * 0.38, 1.24 - 0.5, Math.sin(k * 1.5708) * 0.38], turn: [0, -k * 1.5708, 0] });
  },
};
/** The buildings' own pieces that stand in the open too, with their two dials. @type {Readonly<Record<string, [string, number, number]>>} */
const PIECES = Object.freeze({
  woodpile: ["woodpile", 0, 0], pots: ["pots", 0, 0], baskets: ["baskets", 0, 0], totem: ["totem", 0, 0], barrels: ["barrels", 0, 0], cart: ["cart", 0, 0], washing: ["washing", -0.2, 0], well: ["well", 0.5, 0.2], anvil: ["anvil", 0, 0],
  tree: ["tree", 0.3, 0.1], bush: ["bush", 0, 0], millstone: ["millstone", 0, 0], containers: ["containers", 0, 0], tank: ["tank", 0, 0], fountain: ["fountain", 0.8, 0.4], pylon: ["pylon", -0.4, -0.4],
});
export const PROP_KINDS = Object.freeze([...Object.keys(OWN), ...Object.keys(PIECES)]);

/** @type {Map<string, THREE.BufferGeometry>} */
const made = new Map();
/** A thing's model, its cloth and paint in a people's colour. @param {string} kind @param {number} hue */
export function propModel(kind, hue) {
  const key = `${kind}|${hue}`;
  let g = made.get(key);
  if (g) return g;
  const m = new Maker();
  const piece = PIECES[kind];
  if (!piece) OWN[kind](m);
  const mesh = piece ? buildingPartMesh(...piece) : { kit: m.kit };
  const coat = coatWith({ main: hueColour(hue, 0.52, 0.5), second: hueColour(hue + 28, 0.45, 0.72), glow: 0xffd98a, finish: "clay" });
  made.set(key, (g = new PaintedKit().addKit(mesh.kit, new THREE.Matrix4(), coat).build()));
  return g;
}
