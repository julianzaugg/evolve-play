// @ts-check
// How each fitting of a submersible is drawn (src/core/vehicle/vehicle-parts.js), by the same rules as the rest
// (vehicle-part-meshes.js): at size 1 with two dials; what goes beside a hull has its origin at the hub with z outward,
// what stands has it at its foot, what hangs at its top, and what looks ahead has x that way.

import * as THREE from "three";
import { TRIM } from "../build/finish.js";
import { ball, band, bar, block, dial, hoop, latheX, latheY, loft, post, taper, tube } from "../build/maker.js";
import { BRASS, DARKWOOD, LEATHER, PI, ROPE, WOOD, across, blades, rim, rod, shank, stuff } from "./part-stuffs.js";

/** @typedef {import("../build/maker.js").Maker} Maker */
/** @typedef {import("../build/maker.js").V3} V3 */

const ROCK = stuff(0x7f8580, TRIM.rubber);
const IRON = stuff(0x4a5258, 4);

/** A ring of bolts about x. @param {Maker} m @param {number} x @param {number} r @param {number} n @param {number} [size] */
function bolts(m, x, r, n, size = 0.022) {
  for (let k = 0; k < n; k++) m.add("steel", ball(8, 6), { at: [x, Math.sin((k * 2 * PI) / n) * r, Math.cos((k * 2 * PI) / n) * r], size });
}

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
export const DEEP_PARTS = {
  // ---- What takes it down, and along.
  stones(m, a, b) {
    const n = Math.round(dial(a, 2, 3, 5));
    const h = dial(b, 0.4, 0.55, 0.85);
    const l = n * 0.27;
    m.add(DARKWOOD, block(l + 0.16, 0.07, 0.14), { at: [0, -0.02, 0] });
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.27;
      // Each in its own net of rope, tied so that it can be let go.
      m.add(ROCK, new THREE.IcosahedronGeometry(0.17, 2).scale(0.92, 0.95 + 0.12 * (k % 2), 1.05), { at: [x, -h + 0.04 * (k % 2), 0.02 * (k % 2 ? 1 : -1)] });
      for (const [y, r] of [[0.07, 0.16], [-0.05, 0.172]]) m.add(ROPE, hoop(0.07, 18), { at: [x, -h + y + 0.04 * (k % 2), 0], size: r });
      for (let q = 0; q < 4; q++) {
        const t = (q * PI) / 2 + 0.4;
        m.add(ROPE, tube([[x, -0.04, 0], [x + Math.cos(t) * 0.09, -h + 0.2, Math.sin(t) * 0.09], [x + Math.cos(t) * 0.168, -h + 0.02, Math.sin(t) * 0.185], [x + Math.cos(t) * 0.07, -h - 0.15, Math.sin(t) * 0.07]], 0.012, 14));
      }
    }
  },
  ballasttank(m, a, b) {
    const l = dial(a, 0.55, 0.8, 1.25);
    const r = dial(b, 0.16, 0.21, 0.3);
    const y = -r - 0.1;
    m.add("main", latheX([[-l, 0.001], [-l * 0.98, r * 0.5], [-l * 0.86, r * 0.92], [-l * 0.7, r], [l * 0.7, r], [l * 0.86, r * 0.92], [l * 0.98, r * 0.5], [l, 0.001]], 30), { at: [0, y, 0] });
    for (const x of [-0.45, 0.45]) {
      m.add("second", band(0.09, 30), { at: [x * l, y, 0], size: r * 1.02 });
      m.add("second", block(0.13, 0.24, r * 1.1), { at: [x * l, -0.03, 0] });
    }
    // Where the water comes in, and the pipe the air goes up by.
    for (const x of [-0.2, 0, 0.2]) m.add("dark", latheY([[0.045, -0.012], [0.045, 0.012], [0.001, 0.012]], 14), { at: [x * l * 1.4, y - r + 0.004, 0] });
    m.add(BRASS, tube([[l * 0.62, y + r * 0.9, r * 0.4], [l * 0.7, y + r + 0.05, r * 0.5], [l * 0.5, 0.02, r * 0.3]], 0.026, 14));
    m.add(BRASS, hoop(0.16, 18), { at: [-l * 0.98, y, 0], turn: [0, 0, PI / 2], size: 0.075 });
  },
  planes(m, a, b) {
    const s = dial(a, 0.45, 0.75, 1.25);
    const back = dial(b, -0.1, 0.14, 0.5);
    m.add("steel", across(-0.12, 0.12, 0.05));
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 2.1, 0], [0.7, 0.42, 0.42, 0.42, 2.1, 0], [1, 0.26, 0.3, 0.3, 2, 0]], [s, 0.09, 0.46], [0.03, 0.3], [0.1, 0.9]).rotateY(-PI / 2 + Math.atan(back * 0.8)), { at: [-back * s * 0.36, 0, s / 2 + 0.03] });
    m.add("second", loft([[0, 0.5, 0.5, 0.5, 2.1, 0], [1, 0.4, 0.5, 0.5, 2.1, 0]], [s * 0.1, 0.1, 0.4], [0.1, 0.3], [0.1, 0.3]).rotateY(-PI / 2), { at: [-0.02, 0, 0.09] });
  },
  flippers(m, a, b) {
    const n = Math.round(dial(a, 1, 2, 4));
    const l = dial(b, 0.6, 0.95, 1.4);
    m.add(DARKWOOD, block(n * 0.6 + 0.06, 0.16, 0.08), { at: [0, 0, -0.01] });
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.6;
      m.add(LEATHER, latheY([[0.13, -0.03], [0.12, 0.05], [0.06, 0.11], [0.045, 0.11]], 18).rotateX(PI / 2), { at: [x, 0, 0] });
      m.moving("row", [x, 0, 0.06], [0, 1, 0], (q) => {
        q.add(WOOD, rod([0, 0, -0.1], [-0.04, -0.03, l * 0.4], 0.034, 10));
        // A blade with a swept edge, its ribs showing.
        q.add("main", loft([[0, 0.16, 0.5, 0.5, 2, 0], [0.35, 0.46, 0.5, 0.5, 2, 0], [0.7, 0.44, 0.4, 0.4, 2, 0], [1, 0.2, 0.3, 0.3, 2, 0]], [l * 0.74, 0.045, 0.44], [0.06, 0.6], [0.12, 0.9]).rotateY(-PI / 2 + 0.28), { at: [-0.14 * l, -0.035, l * 0.62] });
        for (const w of [-0.09, 0.03, 0.14]) q.add("second", rod([-0.03, -0.02, l * 0.34], [-0.24 * l + w, -0.02, l * 0.9], 0.012, 6));
      });
    }
  },
  fishtail(m, a, b) {
    const l = dial(a, 0.45, 0.7, 1.1);
    const h = dial(b, 0.7, 1.05, 1.6);
    m.add("main", latheX([[-0.12, 0.13], [0.05, 0.17], [0.34, 0.2], [0.36, 0.001]], 26));
    for (const x of [-0.08, 0.02, 0.12]) m.add(LEATHER, band(0.12, 26), { at: [x, 0, 0], size: 0.155 });
    m.moving("beat", [-0.08, 0, 0], [0, 1, 0], (q) => {
      q.add("main", loft([[0, 0.16, 0.3, 0.3, 2, 0], [0.5, 0.3, 0.36, 0.36, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [l * 0.62, 0.3, 0.22], [0.05, 0.6], [0.05, 0.5]), { at: [-l * 0.27, 0, 0] });
      // Two lobes, swept back, with the rays of a fish's fin.
      for (const s of [1, -1]) {
        q.add("second", loft([[0, 0.5, 0.5, 0.5, 2, 0], [0.55, 0.5, 0.36, 0.44, 2, 0.16], [1, 0.5, 0.06, 0.12, 2, 0.42]], [h * 0.62, l * 0.62, 0.05], [0.08, 0.6], [0.06, 0.7]).rotateZ(PI / 2), { at: [-l * 0.62, s * h * 0.29, 0], turn: s > 0 ? [0, 0, 0] : [PI, 0, 0] });
        for (const w of [0.3, 0.62, 0.92]) q.add("main", taper([[-l * 0.42, s * 0.02, 0], [-l * 0.66, s * h * 0.24 * w, 0], [-l * (0.82 + 0.1 * w), s * h * 0.52 * w, 0]], 0.026, 0.008, 10));
      }
    }, 0.42);
  },
  thruster(m, a, b) {
    const l = dial(a, 0.2, 0.3, 0.5);
    const r = dial(b, 0.24, 0.32, 0.45);
    /** @type {[number, number][]} */
    const line = Array.from({ length: 21 }, (_, k) => [Math.cos((k / 20) * 2 * PI) * l, r + Math.sin((k / 20) * 2 * PI) * 0.045 + 0.02 * Math.cos((k / 20) * 2 * PI)]);
    m.add("steel", rod([0, 0, -r - 0.16], [0, 0, -r + 0.02], 0.06, 14));
    m.add("main", latheX(line, 36));
    m.add("second", band(0.05, 36), { at: [l * 0.82, 0, 0], size: r * 1.05 });
    for (let k = 0; k < 3; k++) m.add("steel", block(0.07, r, 0.028).translate(0, r / 2, 0).rotateX((k * 2 * PI) / 3 + PI / 2), { at: [-l * 0.55, 0, 0] });
    m.add("dark", latheX([[-l * 0.75, 0.001], [-l * 0.7, 0.07], [0, 0.085], [0.02, 0.001]], 18));
    m.moving("spin", [l * 0.12, 0, 0], [1, 0, 0], (q) => {
      q.add("steel", latheX([[-0.06, 0.08], [0.06, 0.07], [0.15, 0.001]], 18));
      blades(q, BRASS, 5, r * 0.93, r * 0.5, 0.65, 0.025);
    }, 2.6);
  },

  // ---- What turns it.
  crank(m, a, b) {
    const l = dial(a, 0.26, 0.38, 0.6);
    const h = dial(b, 0.32, 0.46, 0.7);
    for (const x of [-l, l]) {
      m.add(WOOD, taper([[x, -0.08, 0.2], [x, h * 0.6, 0.07], [x, h, 0]], 0.05, 0.045, 8));
      m.add(WOOD, taper([[x, -0.08, -0.2], [x, h * 0.6, -0.07], [x, h, 0]], 0.05, 0.045, 8));
      m.add(BRASS, latheX([[-0.05, 0.075], [0.05, 0.075]], 18), { at: [x, h, 0] });
    }
    m.moving("spin", [0, h, 0], [1, 0, 0], (q) => {
      // A bent shaft with grips to turn it by, and a wheel to keep it going.
      q.add("steel", rod([-l - 0.1, 0, 0], [-l * 0.5, 0, 0], 0.032));
      q.add("steel", rod([l * 0.5, 0, 0], [l + 0.12, 0, 0], 0.032));
      for (const s of [1, -1]) q.add("steel", rod([s * l * 0.5, -0.02, 0], [s * l * 0.5, 0.2, 0], 0.032));
      q.add(DARKWOOD, rod([-l * 0.52, 0.19, 0], [l * 0.52, 0.19, 0], 0.045, 14));
      q.add("main", rim(0.27, 0.215, 0.032).rotateY(PI / 2), { at: [l + 0.08, 0, 0] });
      for (let k = 0; k < 5; k++) q.add("second", new THREE.CylinderGeometry(0.015, 0.02, 0.23, 7).translate(0, 0.115, 0).rotateX((k * 2 * PI) / 5), { at: [l + 0.08, 0, 0] });
    }, 0.6);
  },

  // ---- Crew.
  saddle(m, a, b) {
    const l = dial(a, 0.34, 0.46, 0.7);
    const h = dial(b, 0.1, 0.17, 0.32);
    m.add("second", latheY([[0.13, -0.08], [0.1, 0.02], [0.08, h], [0.001, h]], 18));
    m.add(LEATHER, loft([[0, 0.5, 0.95, 0.3, 2.2, 0.1], [0.3, 0.46, 0.34, 0.4, 2.4, 0], [0.7, 0.3, 0.34, 0.4, 2.2, 0], [1, 0.2, 0.75, 0.3, 2, 0.08]], [l, 0.16, 0.34], [0.14, 0.7], [0.14, 0.8]), { at: [0, h + 0.05, 0] });
    // Something to hold on to, and loops for the feet.
    m.add("steel", rod([l * 0.52, -0.04, 0], [l * 0.62, h + 0.26, 0], 0.024));
    m.add(BRASS, tube([[l * 0.56, h + 0.24, -0.2], [l * 0.64, h + 0.28, -0.08], [l * 0.64, h + 0.28, 0.08], [l * 0.56, h + 0.24, 0.2]], 0.024, 16));
    m.pair(LEATHER, () => new THREE.TorusGeometry(0.075, 0.016, 8, 18), { at: [0.02, 0.0, 0.26], turn: [0.3, 0, 0] });
  },
  divebell(m, a, b) {
    const r = dial(a, 0.36, 0.46, 0.65);
    const h = dial(b, 0.55, 0.78, 1.1);
    const y = -0.12;
    m.add("steel", post(1, 12), { at: [0, -0.16, 0], size: [0.05, 0.22, 0.05] });
    m.add("main", latheY([[0.001, y], [r * 0.4, y - 0.02], [r * 0.72, y - h * 0.18], [r * 0.84, y - h * 0.5], [r, y - h], [r * 0.93, y - h], [r * 0.77, y - h * 0.5], [r * 0.6, y - h * 0.2], [0.001, y - 0.08]], 40));
    m.add(BRASS, hoop(0.055, 40), { at: [0, y - h, 0], size: r * 0.97 });
    m.add(BRASS, hoop(0.04, 36), { at: [0, y - h * 0.5, 0], size: r * 0.845 });
    for (let k = 0; k < 4; k++) {
      const t = (k * PI) / 2 + PI / 4;
      const at = /** @type {V3} */ ([Math.cos(t) * r * 0.79, y - h * 0.34, Math.sin(t) * r * 0.79]);
      m.add(BRASS, latheX([[-0.03, 0.1], [0.035, 0.1], [0.04, 0.07]], 20).rotateY(-t), { at });
      m.add("glow", latheX([[0.022, 0.072], [0.026, 0.001]], 18).rotateY(-t), { at });
    }
    // A ring to sit on, hung inside, and a line of weights that keeps the mouth down.
    m.add(WOOD, latheY([[r * 0.5, 0], [r * 0.82, 0], [r * 0.82, 0.05], [r * 0.5, 0.05], [r * 0.5, 0]], 30), { at: [0, y - h * 0.86, 0] });
    for (let k = 0; k < 6; k++) m.add("dark", ball(12, 8), { at: [Math.cos((k * PI) / 3) * r, y - h - 0.03, Math.sin((k * PI) / 3) * r], size: 0.065 });
    m.light([0, y - h * 0.7, 0], 0.28);
  },
  hatchtower(m, a, b) {
    const l = dial(a, 0.42, 0.62, 1);
    const h = dial(b, 0.34, 0.55, 0.95);
    m.add("main", loft([[0, 0.36, 0.5, 0.5, 2.2, 0], [0.35, 0.5, 0.5, 0.5, 2.2, 0], [0.75, 0.46, 0.5, 0.5, 2.2, 0], [1, 0.26, 0.5, 0.5, 2.1, 0]], [l * 1.5, h + 0.2, 0.52], [0.16, 0.9], [0.16, 0.9]), { at: [0, h / 2 - 0.1, 0] });
    m.add("second", loft([[0, 0.36, 0.5, 0.5, 2.2, 0], [0.5, 0.5, 0.5, 0.5, 2.2, 0], [1, 0.3, 0.5, 0.5, 2.1, 0]], [l * 1.36, 0.06, 0.54], [0.16, 0.9], [0.16, 0.9]), { at: [0, h - 0.01, 0] });
    // The hatch, with its wheel, and a rail round the back.
    m.add("steel", latheY([[0.18, 0], [0.18, 0.05], [0.15, 0.09], [0.001, 0.12]], 26), { at: [-0.04, h + 0.02, 0] });
    m.add(BRASS, hoop(0.13, 22), { at: [-0.04, h + 0.17, 0], size: 0.09 });
    m.add(BRASS, bar(8), { at: [-0.04, h + 0.17, 0], size: [0.17, 0.011, 0.011] });
    m.add("steel", tube([[0.02, h + 0.16, 0.23], [-l * 0.46, h + 0.16, 0.2], [-l * 0.64, h + 0.16, 0], [-l * 0.46, h + 0.16, -0.2], [0.02, h + 0.16, -0.23]], 0.013, 26));
    for (const [x, z] of [[0.02, 0.23], [-l * 0.46, 0.2], [-l * 0.64, 0], [-l * 0.46, -0.2], [0.02, -0.23]]) m.add("steel", rod([x, h - 0.01, z], [x, h + 0.16, z], 0.011, 6));
    for (const [x, z] of [[l * 0.02, 0.262], [-l * 0.34, 0.25]]) {
      m.pair(BRASS, () => new THREE.TorusGeometry(0.075, 0.02, 8, 22), { at: [x, h * 0.6, z] });
      m.pair("glow", () => new THREE.CircleGeometry(0.068, 20), { at: [x, h * 0.6, z + 0.004] });
    }
    m.add("glow", loft([[0, 0.5, 0.5, 0.5, 2.6, 0], [1, 0.5, 0.5, 0.5, 2.6, 0]], [0.04, 0.11, 0.2], [0.2, 0.4], [0.2, 0.6]), { at: [l * 0.735, h * 0.66, 0] });
  },
  glassnose(m, a, b) {
    const l = dial(a, 0.26, 0.44, 0.75);
    const n = Math.round(dial(b, 3, 6, 9));
    const r = 0.48;
    m.add("second", latheX([[-0.14, r * 0.9], [-0.12, r * 1.06], [0.02, r * 1.06], [0.04, r * 0.98]], 40));
    bolts(m, 0.035, r * 1.02, 16, 0.024);
    m.add("dark", latheX([[-0.1, 0.001], [-0.09, r * 0.94]], 32));
    m.add(LEATHER, block(0.12, 0.26, 0.24), { at: [-0.04, -0.1, 0.17] });
    m.add(LEATHER, block(0.12, 0.26, 0.24), { at: [-0.04, -0.1, -0.17] });
    m.add(BRASS, hoop(0.12, 22).rotateZ(PI / 2), { at: [l * 0.32, -0.06, 0.17], size: 0.09 });
    /** @type {[number, number][]} */
    const dome = Array.from({ length: 13 }, (_, k) => [Math.sin((k / 12) * PI * 0.5) * l, Math.cos((k / 12) * PI * 0.5) * r * 0.97]);
    m.glass(latheX(dome, 36));
    for (let k = 0; k < n; k++) m.add("main", tube(dome.filter((_, i) => i % 2 === 0).map(([x, q]) => /** @type {V3} */ ([x, Math.sin((k * 2 * PI) / n) * (q + 0.004), Math.cos((k * 2 * PI) / n) * (q + 0.004)])), 0.018, 16));
    m.add("main", band(0.05, 30), { at: [l * 0.72, 0, 0], size: r * 0.68 });
    m.light([l * 0.2, 0.1, 0], 0.4);
  },
  sphere(m, a, b) {
    const n = Math.round(dial(a, 3, 5, 8));
    const collar = dial(b, 0.16, 0.26, 0.4);
    const r = 0.52;
    m.add("second", latheY([[r * 0.72, 0.28], [r * 0.78, 0], [r * 0.7, -collar], [r * 0.3, -collar - 0.06]], 34), { at: [0, 0.06, 0] });
    const y = -r * 0.62;
    m.add("main", ball(40, 28), { at: [0, y, 0], size: r });
    m.add("second", hoop(0.05, 44), { at: [0, y + 0.02, 0], size: r * 1.005 });
    for (let k = 0; k < 20; k++) m.add("steel", ball(8, 6), { at: [Math.cos((k * PI) / 10) * r * 1.04, y + 0.02, Math.sin((k * PI) / 10) * r * 1.04], size: 0.022 });
    for (let k = 0; k < n; k++) {
      // One straight ahead, the others round it.
      const t = k === 0 ? 0 : (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * 2 * PI) / n;
      const big = k === 0 ? 0.2 : 0.12;
      const tilt = -0.22;
      const place = (/** @type {THREE.BufferGeometry} */ g) => g.translate(r * 0.96, 0, 0).rotateZ(tilt).rotateY(-t);
      m.add(BRASS, place(latheX([[-0.06, big * 1.22], [0.05, big * 1.22], [0.07, big * 1.05], [0.04, big * 0.98]], 26)), { at: [0, y, 0] });
      m.add("glow", place(latheX([[0.032, big], [0.05, big * 0.6], [0.055, 0.001]], 24)), { at: [0, y, 0] });
    }
    m.light([r * 1.1, y - 0.1, 0], 0.34);
  },

  // ---- Weapons.
  harpoon(m, a, b) {
    const l = dial(a, 0.6, 0.85, 1.3);
    const h = dial(b, 0.22, 0.34, 0.6);
    m.add("second", latheY([[0.17, -0.06], [0.15, 0.03], [0.07, 0.08], [0.055, h - 0.04], [0.09, h]], 22));
    m.add("steel", latheX([[-0.26, 0.001], [-0.25, 0.07], [0.02, 0.075], [0.04, 0.052], [l * 0.6, 0.042], [l * 0.62, 0.056], [l * 0.68, 0.056], [l * 0.68, 0.026], [l * 0.5, 0.026]], 20), { at: [0, h + 0.06, 0] });
    m.add(WOOD, taper([[-0.24, h + 0.05, 0], [-0.38, h + 0.02, 0], [-0.46, h - 0.08, 0]], 0.05, 0.035, 10));
    // The line, wound on its drum.
    m.add(ROPE, latheY([[0.085, -0.07], [0.105, -0.04], [0.105, 0.04], [0.085, 0.07]], 20).rotateX(PI / 2), { at: [0.1, h - 0.1, 0] });
    m.pair(BRASS, () => latheY([[0.001, 0], [0.13, 0], [0.13, 0.018], [0.001, 0.02]], 22).rotateX(PI / 2), { at: [0.1, h - 0.1, 0.07] });
    m.moving("load", [l * 0.55, h + 0.06, 0], [0, 0, 1], (q) => {
      q.add("steel", bar(8), { at: [0.06, 0, 0], size: [l * 0.62, 0.016, 0.016] });
      q.add("steel", latheX([[0, 0.05], [0.03, 0.045], [0.19, 0.001]], 4), { at: [l * 0.36, 0, 0] });
      for (const s of [1, -1]) q.add("steel", rod([l * 0.4, 0, 0], [l * 0.28, 0, s * 0.075], 0.012, 6));
    }, 0);
    m.muzzle([l * 0.72, h + 0.06, 0], [1, 0.02, 0]);
  },
  minelayer(m, a, b) {
    const n = Math.round(dial(a, 1, 2, 4));
    const r = dial(b, 0.15, 0.19, 0.26);
    const l = n * r * 2.3;
    for (const s of [1, -1]) {
      m.add("steel", rod([0.3, r * 0.2, s * r * 0.72], [-l, -r * 0.55, s * r * 0.72], 0.03, 10));
      m.add("steel", rod([0.1, -r * 1.3, s * r * 0.6], [-l * 0.6, -r * 0.4, s * r * 0.72], 0.022, 8));
    }
    m.add("main", block(0.34, r * 2.1, r * 2.1), { at: [0.24, r * 0.6, 0] });
    for (let k = 0; k < n; k++) {
      const [x, y] = [-(k + 0.55) * r * 2.2, r * 0.62 - ((k + 0.55) * r * 2.2 * r * 0.75) / Math.max(0.3, l + 0.3)];
      const draw = (/** @type {Maker} */ q, /** @type {V3} */ at) => {
        q.add("dark", ball(24, 16), { at, size: r * 0.86 });
        for (const [u, v, w] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.6, 0.6, 0.55], [-0.6, 0.6, 0.55], [0.6, 0.6, -0.55], [-0.6, 0.6, -0.55]]) q.add("steel", rod([at[0] + u * r * 0.8, at[1] + v * r * 0.8, at[2] + w * r * 0.8], [at[0] + u * r * 1.1, at[1] + v * r * 1.1, at[2] + w * r * 1.1], 0.02, 7));
      };
      // The last on the rail is the one that goes.
      if (k === n - 1) m.moving("load", [x, y, 0], [0, 0, 1], (q) => draw(q, [0, 0, 0]), 0);
      else draw(m, [x, y, 0]);
      if (k === n - 1) m.muzzle([x - r * 0.6, y, 0], [-0.8, -0.6, 0]);
    }
  },
  torpedo(m, a, b) {
    const l = dial(a, 0.6, 0.85, 1.25);
    const r = dial(b, 0.13, 0.17, 0.24);
    const z = r * 0.7;
    m.add("main", latheX([[-l, 0.001], [-l * 0.97, r * 0.7], [-l * 0.86, r], [l * 0.92, r], [l * 0.95, r * 1.08], [l, r * 1.08], [l, r * 0.8], [l * 0.8, r * 0.8]], 28), { at: [0, 0, z] });
    for (const x of [-0.6, 0, 0.6]) m.add("second", band(0.1, 28), { at: [x * l, 0, z], size: r * 1.01 });
    for (const x of [-0.42, 0.42]) m.add("steel", block(0.18, r * 0.9, r * 1.2), { at: [x * l, 0, 0] });
    m.add("dark", latheX([[l * 0.8, r * 0.8], [l * 0.805, 0.001]], 24), { at: [0, 0, z] });
    // Its nose, showing in the mouth.
    m.moving("load", [l * 0.82, 0, z], [0, 0, 1], (q) => {
      q.add(BRASS, latheX([[-0.02, r * 0.66], [0.08, r * 0.6], [l * 0.17, r * 0.3], [l * 0.19, 0.001]], 22));
    }, 0);
    m.muzzle([l * 1.05, 0, z]);
  },

  // ---- Breath, and what holds the hull.
  aircask(m, a, b) {
    const l = dial(a, 0.32, 0.46, 0.75);
    const r = dial(b, 0.15, 0.2, 0.29);
    m.add(WOOD, latheX([[-l, 0.001], [-l, r * 0.78], [-l * 0.5, r * 0.96], [0, r], [l * 0.5, r * 0.96], [l, r * 0.78], [l, 0.001]], 26));
    for (const x of [-0.82, -0.36, 0.36, 0.82]) m.add("steel", band(0.09, 26), { at: [x * l, 0, 0], size: r * (1 - 0.16 * x * x) });
    m.add(BRASS, rod([l * 0.2, r * 0.9, 0], [l * 0.2, r + 0.1, 0], 0.03, 10));
    m.add(BRASS, hoop(0.2, 16), { at: [l * 0.2, r + 0.11, 0], size: 0.05 });
    for (const x of [-0.5, 0.5]) m.add(ROPE, tube([[x * l, r * 0.7, -r], [x * l, r * 0.98, r * 0.1], [x * l, 0, r * 1.06], [x * l, -r * 0.98, r * 0.1], [x * l, -r * 0.7, -r]], 0.016, 18));
  },
  airtanks(m, a, b) {
    const l = dial(a, 0.36, 0.5, 0.8);
    const n = Math.round(dial(b, 2, 3, 5));
    const r = 0.125;
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * r * 2.12;
      m.add(k % 2 ? "second" : "main", latheX([[-l, 0.001], [-l * 0.97, r * 0.6], [-l * 0.84, r], [l * 0.66, r], [l * 0.84, r * 0.72], [l * 0.9, r * 0.36], [l * 0.99, r * 0.34], [l, 0.001]], 22), { at: [0, r + 0.03, z] });
      m.add(BRASS, rod([l * 0.96, r + 0.03, z], [l * 0.96, r * 2.1, z], 0.022, 8));
    }
    if (n > 1) m.add(BRASS, rod([l * 0.96, r * 2.1, -((n - 1) / 2) * r * 2.12], [l * 0.96, r * 2.1, ((n - 1) / 2) * r * 2.12], 0.02, 8));
    for (const x of [-0.5, 0.36]) m.add("dark", block(0.075, r * 2.15, n * r * 2.12 + 0.05, 5), { at: [x * l, r * 1.02, 0] });
  },
  airmaker(m, a, b) {
    const w = dial(a, 0.26, 0.36, 0.55);
    const h = dial(b, 0.34, 0.5, 0.8);
    m.add("dark", block(0.72, 0.1, w * 1.9), { at: [0, 0.02, 0] });
    m.add("main", block(0.3, h * 0.9, w * 1.6), { at: [-0.2, h * 0.47, 0] });
    for (let k = 0; k < 4; k++) m.add("dark", block(0.02, 0.03, w * 1.1), { at: [-0.355, h * (0.3 + 0.13 * k), 0] });
    // Two glass columns, with the gas going up in them.
    for (const s of [1, -1]) {
      m.add("second", latheY([[0.13, 0], [0.13, 0.06], [0.1, 0.08]], 22), { at: [0.16, 0.06, s * w * 0.44] });
      m.add("second", latheY([[0.1, -0.02], [0.13, 0], [0.13, 0.04], [0.05, 0.1], [0.001, 0.1]], 22), { at: [0.16, h * 0.92, s * w * 0.44] });
      m.glass(latheY([[0.098, 0.1], [0.098, h * 0.92]], 24), { at: [0.16, 0, s * w * 0.44] });
      for (let k = 0; k < 6; k++) m.add("glow", ball(8, 6), { at: [0.16 + 0.04 * Math.sin(k * 2.4), 0.16 + (h - 0.3) * (k / 5), s * w * 0.44 + 0.04 * Math.cos(k * 1.9)], size: 0.022 + 0.004 * (k % 3) });
      m.add(BRASS, tube([[0.16, h + 0.02, s * w * 0.44], [0.12, h + 0.1, s * w * 0.4], [-0.08, h + 0.08, s * w * 0.2], [-0.18, h * 0.9, s * w * 0.1]], 0.024, 16));
    }
    m.light([0.16, h * 0.5, 0], 0.26);
  },
  ribs(m, a, b) {
    const n = Math.round(dial(a, 2, 3, 6));
    const h = dial(b, 0.42, 0.62, 0.95);
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.34;
      // Bent in at the ends, as the hull is.
      m.add("second", tube([[x, h, -0.34 * h], [x, h * 0.62, -0.06], [x, 0, 0.04], [x, -h * 0.62, -0.06], [x, -h, -0.34 * h]], 0.05, 22));
      for (const y of [-0.5, 0, 0.5]) m.add("steel", ball(8, 6), { at: [x, y * h, y ? 0.03 : 0.085], size: 0.028 });
    }
    for (const y of [-0.3, 0.3]) m.add("steel", rod([-((n - 1) / 2) * 0.34 - 0.08, y * h, 0.02], [((n - 1) / 2) * 0.34 + 0.08, y * h, 0.02], 0.026, 10));
  },

  // ---- Details.
  lure(m, a, b) {
    const l = dial(a, 0.35, 0.62, 1.1);
    const r = dial(b, 0.07, 0.11, 0.18);
    m.add("main", latheY([[0.09, -0.06], [0.08, 0.03], [0.04, 0.08]], 18));
    /** @type {V3} */
    const tip = [l * 0.92, l * 0.55 - r, 0];
    m.add("main", taper([[0, 0, 0], [l * 0.1, l * 0.5, 0], [l * 0.5, l * 0.86, 0], [l * 0.86, l * 0.76, 0], [tip[0], tip[1] + r * 0.8, 0]], 0.05, 0.02, 22));
    m.add("second", latheY([[0.001, r * 1.1], [r * 0.5, r], [r * 0.85, r * 0.55]], 16), { at: tip });
    m.add("glow", ball(18, 12), { at: tip, size: [r * 0.9, r, r * 0.9] });
    for (const t of [0.4, 1.9, 3.5, 5]) m.add("second", taper([[tip[0] + Math.cos(t) * r * 0.5, tip[1] - r * 0.7, Math.sin(t) * r * 0.5], [tip[0] + Math.cos(t) * r * 0.9, tip[1] - r * 1.5, Math.sin(t) * r * 0.9], [tip[0] + Math.cos(t) * r * 0.7, tip[1] - r * 2.2, Math.sin(t) * r * 0.7]], 0.012, 0.004, 8));
    m.light(tip, r * 3.4);
  },
  dorsal(m, a, b) {
    const l = dial(a, 0.35, 0.6, 1.1);
    const h = dial(b, 0.24, 0.44, 0.8);
    const spines = 5;
    m.add("main", block(l * 1.15, 0.08, 0.1), { at: [-l * 0.08, -0.01, 0] });
    /** @type {V3[]} */
    const tips = Array.from({ length: spines }, (_, k) => [l * 0.46 - (k / (spines - 1)) * l * 1.12, h * (0.62 + 0.46 * Math.sin(((k + 0.7) / spines) * PI)) * (k === spines - 1 ? 0.62 : 1), 0]);
    tips.forEach((p, k) => m.add("second", taper([[l * 0.44 - (k / (spines - 1)) * l * 0.86, -0.02, 0], [(l * 0.44 - (k / (spines - 1)) * l * 0.86 + p[0]) / 2 + 0.02, p[1] * 0.55, 0], p], 0.026, 0.01, 10)));
    // Skin between the spines, hollowed along its edge.
    const s = new THREE.Shape();
    s.moveTo(l * 0.44, 0);
    s.lineTo(tips[0][0], tips[0][1]);
    for (let k = 1; k < spines; k++) s.quadraticCurveTo((tips[k - 1][0] + tips[k][0]) / 2, Math.min(tips[k - 1][1], tips[k][1]) * 0.8, tips[k][0], tips[k][1]);
    s.lineTo(-l * 0.44, 0);
    m.add("main", new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.009));
  },
  periscope(m, a, b) {
    const h = dial(a, 0.55, 0.95, 1.8);
    const r = dial(b, 0.05, 0.075, 0.12);
    m.add("second", latheY([[0.1, -0.08], [0.1, 0.05], [0.07, 0.09], [0.055, h * 0.4], [0.04, h * 0.42], [0.04, h]], 20));
    m.add("steel", latheX([[-r, 0.001], [-r, r * 0.9], [r * 1.5, r * 0.9], [r * 1.7, r * 1.1], [r * 1.9, r * 1.1], [r * 1.9, r * 0.86]], 20), { at: [0, h + r * 0.6, 0] });
    m.add("glow", latheX([[r * 1.7, r * 0.86], [r * 1.8, 0.001]], 18), { at: [0, h + r * 0.6, 0] });
  },
  claw(m, a, b) {
    const l = dial(a, 0.55, 0.85, 1.35);
    const g = dial(b, 0.75, 1, 1.45);
    m.add("second", latheY([[0.15, -0.06], [0.14, 0.05], [0.08, 0.1]], 22).rotateX(PI / 2));
    /** @type {V3} */
    const elbow = [l * 0.36, -0.2, 0.24];
    /** @type {V3} */
    const wrist = [l * 0.88, -0.04, 0.2];
    m.add("steel", ball(16, 12), { at: [0, 0, 0.08], size: 0.1 });
    m.add("main", shank([0, 0, 0.08], elbow, [[0.1, 0.9], [0.5, 1.05], [0.95, 0.7]], 0.075));
    m.add("steel", ball(18, 12), { at: elbow, size: 0.085 });
    m.add("main", shank(elbow, wrist, [[0.08, 0.8], [0.45, 1], [0.92, 0.6]], 0.07));
    m.add("steel", rod([0.06, 0.09, 0.1], [elbow[0] + 0.1, elbow[1] + 0.1, elbow[2]], 0.02, 8));
    m.add("second", ball(18, 12), { at: wrist, size: 0.075 });
    for (const s of [1, -1]) {
      m.add(IRON, taper([[wrist[0], wrist[1], wrist[2]], [wrist[0] + 0.08 * g, wrist[1] + s * 0.15 * g, wrist[2]], [wrist[0] + 0.25 * g, wrist[1] + s * 0.15 * g, wrist[2]], [wrist[0] + 0.34 * g, wrist[1] + s * 0.03 * g, wrist[2]]], 0.042 * g, 0.018 * g, 18));
      for (const u of [0.17, 0.23]) m.add("steel", new THREE.ConeGeometry(0.016 * g, 0.04 * g, 5).rotateZ(s > 0 ? PI : 0), { at: [wrist[0] + u * g, wrist[1] + s * 0.115 * g, wrist[2]] });
    }
  },
};
