// @ts-check
// Doors and windows that came with later ages, at size 1: x out of the wall, y up and z along it, a door's foot at 0. How
// wide the rows are at each end of their dial is counted on by the ready designs (`ROWS` in src/core/building/site.js).

import * as THREE from "three";
import { ball, dial, latheY, post } from "../build/maker.js";
import { arched, bone, brass, brick, cement, cloth, curtain, disc, frame, iron, night, paint, pane, plate, pole, pot, rock, trim, white, wood } from "./part-tools.js";

/** @typedef {import("../build/maker.js").Maker} Maker */

/** Glass in an iron or wooden frame, with bars. @param {Maker} m @param {import("../build/finish.js").Coat} bars @param {number} w @param {number} h @param {number} y @param {number} z @param {number} across @param {number} up */
function glazed(m, bars, w, h, y, z, across, up) {
  m.add(night, brick(0.1, h, w, 0.01), { at: [-0.03, y, z] });
  m.add("glow", brick(0.02, h * 0.95, w * 0.94, 0.004), { at: [0.021, y, z] });
  for (let k = 1; k < across; k++) m.add(bars, brick(0.04, h, 0.022, 0.006), { at: [0.03, y, z + (k / across - 0.5) * w] });
  for (let k = 1; k < up; k++) m.add(bars, brick(0.04, 0.022, w, 0.006), { at: [0.03, y + (k / up - 0.5) * h, z] });
}

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
export const AGE_OPENINGS = {
  hidewindow(m, a, b) {
    const w = dial(a, 0.3, 0.5, 0.9);
    const h = dial(b, 0.26, 0.42, 0.7);
    m.add(night, plate([[w / 2, -h / 2], [w * 0.4, h / 2], [-w * 0.4, h / 2], [-w / 2, -h / 2]], 0.14), { at: [-0.1, 0, 0] });
    m.add("glow", brick(0.01, h * 0.4, w * 0.6, 0.002), { at: [0.045, -h * 0.2, 0] });
    // The flap, propped open.
    m.add(cloth, brick(0.04, h * 1.05, w * 1.15, 0.015), { at: [0.2, h * 0.44, 0], turn: [0, 0, 1.05] });
    m.add(wood, pole([0.03, h / 2 + 0.05, -w * 0.62], [0.03, h / 2 + 0.05, w * 0.62], 0.032));
    for (const s of [-1, 1]) m.add(wood, pole([0.03, -h * 0.4, s * w * 0.5], [0.4, h * 0.3, s * w * 0.46], 0.018));
  },
  fandoor(m, a, b) {
    const w = dial(a, 0.38, 0.62, 1.1);
    const h = dial(b, 0.75, 1.02, 1.35);
    m.add(paint, brick(0.1, h, w, 0.015), { at: [-0.01, h / 2, 0] });
    for (const [y, t] of [[0.24, 0.3], [0.66, 0.4]]) for (const s of [-1, 1]) m.add(trim, brick(0.03, h * t, w * 0.34, 0.012), { at: [0.045, h * y, s * w * 0.22] });
    m.add(brass, ball(8, 6), { at: [0.08, h * 0.46, w * 0.38], size: 0.035 });
    // The fan of light over it.
    const r = w * 0.52;
    m.add(night, plate(arched(r * 2, r * 0.8, 0), 0.08), { at: [-0.06, h + 0.05, 0] });
    m.add("glow", plate(arched(r * 1.84, r * 0.72, 0.02), 0.02, 0.004), { at: [0.02, h + 0.05, 0] });
    for (const q of [-0.6, 0, 0.6]) m.add(white, brick(0.03, r * 0.72, 0.025, 0.006), { at: [0.035, h + 0.05 + r * 0.34, Math.sin(q) * r * 0.4], turn: [q, 0, 0] });
    for (const s of [-1, 1]) {
      m.add(rock, brick(0.18, h + 0.08, 0.11, 0.02), { at: [0.02, h / 2, s * (w / 2 + 0.06)] });
      m.add(rock, brick(0.24, 0.1, 0.17, 0.02), { at: [0.03, h + 0.04, s * (w / 2 + 0.06)] });
    }
    frame(m, rock, arched(r * 2 + 0.1, r * 0.84, 0).map(([z, y]) => [z, y + h + 0.05]), 0.055, 0.03);
    m.add(rock, brick(0.5, 0.08, w + 0.36, 0.02), { at: [0.2, 0.02, 0] });
  },
  rose(m, a, b) {
    const r = dial(a, 0.28, 0.45, 0.8);
    const n = Math.round(dial(b, 5, 8, 12));
    m.add(night, plate(disc(r, 0, 28), 0.1), { at: [-0.08, 0, 0] });
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * Math.PI) / n;
      const c = k % 3 === 0 ? paint : k % 3 === 1 ? trim : "glow";
      m.add(c, plate(disc(Math.min(r * 0.24, (r * 2) / n), 0, 10), 0.03, 0.006), { at: [0.015, Math.sin(q) * r * 0.66, -Math.cos(q) * r * 0.66] });
      m.add(rock, brick(0.05, r * 0.95, 0.03, 0.008), { at: [0.03, Math.sin(q + Math.PI / n) * r * 0.5, Math.cos(q + Math.PI / n) * r * 0.5], turn: [Math.PI / 2 - (q + Math.PI / n), 0, 0] });
    }
    m.add("glow", plate(disc(r * 0.24, 0, 14), 0.04, 0.006), { at: [0.02, 0, 0] });
    frame(m, rock, disc(r * 0.28, 0, 12), 0.03, 0.045, true);
    frame(m, rock, disc(r + 0.05, 0, 24), 0.08, 0.02, true);
  },
  shopfront(m, a, b) {
    const w = dial(a, 0.9, 1.4, 2.2);
    const h = dial(b, 0.85, 1.12, 1.5);
    m.add(paint, brick(0.16, 0.26, w, 0.02), { at: [0.03, 0.13, 0] });
    m.add(night, brick(0.12, h - 0.26, w, 0.01), { at: [-0.05, 0.26 + (h - 0.26) / 2, 0] });
    m.add("glow", brick(0.02, h - 0.3, w * 0.96, 0.004), { at: [0.02, 0.26 + (h - 0.26) / 2, 0] });
    // What is for sale, dark against the light.
    const n = Math.round(w / 0.24);
    for (let k = 0; k < n; k++) m.add([pot, trim, bone, paint][k % 4], k % 2 ? ball(8, 6) : latheY([[0.05, 0], [0.09, 0.06], [0.05, 0.17], [0.06, 0.2]], 8), { at: [0.075, 0.27 + (k % 2 ? 0.08 : 0), ((k + 0.5) / n - 0.5) * w * 0.9], size: k % 2 ? 0.08 : 1 });
    for (const s of [-1, 0, 1]) m.add(paint, brick(0.16, h, s ? 0.09 : 0.04, 0.015), { at: [0.03, h / 2, (s * w) / 2] });
    m.add(paint, brick(0.2, 0.2, w + 0.14, 0.02), { at: [0.04, h + 0.09, 0] });
    m.add(trim, brick(0.03, 0.08, w * 0.7, 0.008), { at: [0.15, h + 0.09, 0] });
    const slats = 8;
    for (let k = 0; k < slats; k++) m.add(k % 2 ? bone : trim, brick(0.46, 0.03, (w + 0.1) / slats, 0.006), { at: [0.3, h - 0.03, ((k + 0.5) / slats - 0.5) * (w + 0.1)], turn: [0, 0, -0.42] });
  },
  sash(m, a, b) {
    const n = Math.max(1, Math.round(dial(a, 1, 3, 6)));
    const h = dial(b, 0.5, 0.74, 1.1);
    const w = 0.27;
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * 0.42;
      glazed(m, white, w, h, 0, z, 2, 2);
      m.add(white, brick(0.07, 0.035, w, 0.008), { at: [0.03, 0, z] });
      for (const s of [-1, 1]) m.add(white, brick(0.1, h, 0.035, 0.008), { at: [0.01, 0, z + s * (w / 2 + 0.01)] });
      m.add(rock, brick(0.15, 0.1, w + 0.12, 0.015), { at: [0.01, h / 2 + 0.05, z] });
      m.add(rock, brick(0.18, 0.06, w + 0.1, 0.012), { at: [0.03, -h / 2 - 0.03, z] });
    }
  },
  millwindow(m, a, b) {
    const w = dial(a, 0.5, 0.9, 1.6);
    const h = dial(b, 0.7, 1.1, 1.9);
    glazed(m, iron, w, h, 0, 0, Math.round(w / 0.2), Math.round(h / 0.24));
    for (const s of [-1, 1]) m.add(iron, brick(0.1, h + 0.05, 0.05, 0.01), { at: [0, 0, s * (w / 2 + 0.02)] });
    m.add(rock, brick(0.16, 0.12, w + 0.2, 0.02), { at: [0, h / 2 + 0.06, 0] });
    m.add(rock, brick(0.2, 0.08, w + 0.2, 0.015), { at: [0.02, -h / 2 - 0.04, 0] });
  },
  rollerdoor(m, a, b) {
    const w = dial(a, 0.8, 1.15, 1.7);
    const h = dial(b, 0.85, 1.12, 1.5);
    const n = Math.round(h / 0.11);
    for (let k = 0; k < n; k++) m.add(paint, brick(0.06, h / n - 0.012, w, 0.014), { at: [0, ((k + 0.5) * h) / n, 0] });
    m.add(night, brick(0.03, h, w, 0.005), { at: [-0.03, h / 2, 0] });
    for (const s of [-1, 1]) m.add(iron, brick(0.14, h + 0.06, 0.08, 0.015), { at: [0.02, h / 2, s * (w / 2 + 0.03)] });
    m.add(iron, brick(0.26, 0.2, w + 0.16, 0.05), { at: [0.05, h + 0.09, 0] });
    m.add("steel", brick(0.04, 0.04, 0.26, 0.01), { at: [0.05, 0.16, 0] });
    m.add(cement, brick(0.5, 0.05, w + 0.2, 0.015), { at: [0.2, 0.01, 0] });
  },
  skylight(m, a, b) {
    const w = dial(a, 0.4, 0.66, 1.2);
    const h = dial(b, 0.12, 0.2, 0.4);
    m.add(iron, brick(w + 0.08, 0.1, w + 0.08, 0.02), { at: [0, 0.02, 0] });
    m.add(curtain, new THREE.CylinderGeometry(w * 0.2, w * 0.7, h, 4, 1).rotateY(Math.PI / 4), { at: [0, 0.06 + h / 2, 0] });
  },
  glassdoor(m, a, b) {
    const w = dial(a, 0.6, 0.98, 1.6);
    const h = dial(b, 0.85, 1.08, 1.4);
    glazed(m, iron, w, h, h / 2, 0, 1, 1);
    for (const s of [-1, 0, 1]) m.add(iron, brick(0.1, h, s ? 0.05 : 0.03, 0.01), { at: [0.01, h / 2, (s * w) / 2] });
    for (const s of [-1, 1]) m.add("steel", brick(0.03, h * 0.36, 0.025, 0.008), { at: [0.07, h * 0.5, s * 0.07] });
    m.add("steel", brick(0.16, 0.1, w + 0.14, 0.02), { at: [0.03, h + 0.05, 0] });
    m.add(cement, brick(0.5, 0.04, w + 0.2, 0.012), { at: [0.2, 0.01, 0] });
  },
  ribbon(m, a, b) {
    const w = dial(a, 0.8, 2.2, 4.6);
    const h = dial(b, 0.32, 0.5, 0.85);
    glazed(m, iron, w, h, 0, 0, Math.round(w / 0.36), 1);
    m.add(white, brick(0.16, 0.05, w + 0.08, 0.012), { at: [0.03, h / 2 + 0.02, 0] });
    m.add(white, brick(0.16, 0.05, w + 0.08, 0.012), { at: [0.03, -h / 2 - 0.02, 0] });
    for (const s of [-1, 1]) m.add(white, brick(0.16, h, 0.05, 0.012), { at: [0.03, 0, s * (w / 2 + 0.015)] });
  },
};
