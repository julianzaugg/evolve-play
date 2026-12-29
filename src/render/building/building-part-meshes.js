// @ts-check
// How each fitting of a building is drawn (src/core/building/building-parts.js), at size 1 with two dials. One set into
// a wall has x out of the wall, y up and z along it, a door's foot at 0; one that stands has y up from what it stands
// on and x ahead. The first ones are here; what later ages added is in part-openings.js, part-signs.js and part-trims.js,
// and what is only under the sea in part-sea.js.

import * as THREE from "three";
import { finishIndex } from "../../core/build/finishes.js";
import { Maker, ball, dial, hoop, latheY, post, tube } from "../build/maker.js";
import { AGE_OPENINGS } from "./part-openings.js";
import { SEA_PARTS } from "./part-sea.js";
import { AGE_SIGNS } from "./part-signs.js";
import { AGE_TRIMS } from "./part-trims.js";
import { arched, boards, bone, bloom, brick, cloth, disc, frame, leaf, night, paint, pale, pane, plate, pole, pot, rock, surround, trim, wood } from "./part-tools.js";

/** @typedef {import("../build/maker.js").PartMesh} PartMesh */

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
const PARTS = {
  // ---- Ways in: about 0.62 wide and 1.02 tall inside, as the maker counts on.
  door(m, a, b) {
    const w = dial(a, 0.38, 0.62, 1.15);
    const h = dial(b, 0.72, 1.02, 1.4);
    m.add(boards, brick(0.1, h, w, 0.015), { at: [-0.02, h / 2, 0] });
    for (const y of [0.24, 0.76]) m.add(wood, brick(0.04, 0.09, w * 0.92, 0.01), { at: [0.045, h * y, 0] });
    for (const s of [-1, 1]) m.add(wood, brick(0.36, h + 0.04, 0.11), { at: [-0.08, h / 2, s * (w / 2 + 0.045)] });
    m.add(wood, brick(0.4, 0.14, w + 0.34), { at: [-0.07, h + 0.06, 0] });
    m.add(rock, brick(0.34, 0.07, w + 0.16), { at: [0.13, 0.02, 0] });
    m.add("steel", ball(8, 6), { at: [0.07, h * 0.5, w * 0.34], size: 0.035 });
  },
  archdoor(m, a, b) {
    const w = dial(a, 0.4, 0.66, 1.2);
    const h = dial(b, 0.78, 1.1, 1.5);
    m.add(boards, plate(arched(w, h), 0.12), { at: [-0.06, 0, 0] });
    frame(m, rock, arched(w + 0.12, h + 0.06), 0.085, 0.01);
    m.add(rock, brick(0.34, 0.07, w + 0.2), { at: [0.13, 0.02, 0] });
    m.add("steel", ball(8, 6), { at: [0.08, h * 0.45, w * 0.32], size: 0.035 });
  },
  rounddoor(m, a, b) {
    const r = dial(a, 0.36, 0.5, 0.75);
    const lift = r * dial(b, 0.75, 0.86, 1.05);
    m.add(boards, plate(disc(r, lift), 0.12), { at: [-0.05, 0, 0] });
    frame(m, wood, disc(r + 0.04, lift, 14), 0.07, 0.02, true);
    m.add(rock, brick(0.34, 0.08, r * 1.3), { at: [0.14, 0.02, 0] });
    m.add("steel", ball(8, 6), { at: [0.09, lift, 0], size: 0.045 });
  },
  flap(m, a, b) {
    const w = dial(a, 0.42, 0.7, 1.25);
    const h = dial(b, 0.75, 1.05, 1.45);
    m.add(night, plate([[w / 2, 0], [w * 0.3, h], [-w * 0.3, h], [-w / 2, 0]], 0.3), { at: [-0.24, 0, 0] });
    // Drawn aside, and hanging in folds.
    for (let k = 0; k < 4; k++) m.add(cloth, pole([0.09, h - 0.02, w * (0.3 - k * 0.05)], [0.13 + 0.02 * (k % 2), 0.05, w * (0.62 - k * 0.13)], 0.075, 0.05));
    m.add(wood, pole([0.07, h + 0.03, -w * 0.48], [0.07, h + 0.03, w * 0.48], 0.045));
    m.add(wood, pole([0.02, -0.02, -w * 0.58], [0.02, h + 0.1, -w * 0.33], 0.05));
    m.add(wood, pole([0.02, -0.02, w * 0.58], [0.02, h + 0.1, w * 0.33], 0.05));
  },
  doubledoor(m, a, b) {
    const w = dial(a, 0.6, 0.95, 1.4);
    const h = dial(b, 0.75, 1.02, 1.3);
    for (const s of [-1, 1]) {
      m.add(boards, brick(0.1, h, w / 2 - 0.01, 0.015), { at: [-0.02, h / 2, (s * w) / 4] });
      for (const y of [0.2, 0.8]) m.add("steel", brick(0.04, 0.06, w * 0.4, 0.01), { at: [0.045, h * y, s * w * 0.27] });
      m.add("steel", hoop(0.16, 14).rotateZ(Math.PI / 2), { at: [0.07, h * 0.48, s * 0.1], size: 0.06 });
      m.add(wood, brick(0.44, h + 0.08, 0.15), { at: [-0.08, h / 2, s * (w / 2 + 0.07)] });
    }
    m.add(wood, brick(0.5, 0.18, w + 0.5), { at: [-0.06, h + 0.09, 0] });
    m.add(paint, plate([[w * 0.42, h + 0.17], [0, h + 0.42], [-w * 0.42, h + 0.17]], 0.16), { at: [-0.02, 0, 0] });
    m.add(rock, brick(0.44, 0.08, w + 0.36), { at: [0.17, 0.02, 0] });
  },
  burrow(m, a, b) {
    const w = dial(a, 0.55, 0.8, 1.3);
    const h = dial(b, 0.4, 0.58, 0.85);
    m.add(night, plate(arched(w, h, -0.03), 0.5), { at: [-0.4, 0, 0] });
    frame(m, paint, arched(w + 0.14, h + 0.08, -0.05), 0.12, 0.06);
    m.add(rock, brick(0.6, 0.05, w * 0.9), { at: [0.25, 0, 0] });
  },

  // ---- Light.
  window(m, a, b) {
    const w = dial(a, 0.28, 0.5, 1);
    const h = dial(b, 0.28, 0.5, 0.85);
    pane(m, w, h, 0);
    surround(m, w, h);
  },
  shutters(m, a, b) {
    const w = dial(a, 0.26, 0.42, 0.8);
    const h = dial(b, 0.3, 0.52, 0.85);
    pane(m, w, h, 0);
    surround(m, w, h);
    for (const s of [-1, 1]) {
      m.add(boards, brick(0.05, h, w * 0.52, 0.01), { at: [0.09, 0, s * w * 0.84], turn: [0, s * 0.16, 0] });
      m.add(trim, brick(0.03, 0.05, w * 0.46, 0.008), { at: [0.125, 0, s * w * 0.84], turn: [0, s * 0.16, 0] });
    }
  },
  archwindow(m, a, b) {
    const w = dial(a, 0.22, 0.36, 0.7);
    const h = dial(b, 0.42, 0.68, 1.1);
    m.add(night, plate(arched(w, h / 2, -h / 2), 0.1), { at: [-0.08, 0, 0] });
    m.add("glow", plate(arched(w * 0.9, h / 2 - 0.02, -h / 2 + 0.02), 0.02, 0.004), { at: [0.015, 0, 0] });
    m.add(wood, brick(0.05, h, 0.03, 0.008), { at: [0.03, 0, 0] });
    m.add(wood, brick(0.05, 0.03, w, 0.008), { at: [0.03, -0.05, 0] });
    frame(m, rock, arched(w + 0.08, h / 2 + 0.04, -h / 2), 0.06, 0.02);
    m.add(rock, brick(0.24, 0.07, w + 0.24), { at: [0.03, -h / 2 - 0.03, 0] });
  },
  eyewindow(m, a, b) {
    const r = dial(a, 0.15, 0.25, 0.45);
    const bars = Math.round(dial(b, 1, 2, 4));
    m.add(night, plate(disc(r, 0), 0.1), { at: [-0.08, 0, 0] });
    m.add("glow", plate(disc(r * 0.94, 0), 0.02, 0.004), { at: [0.015, 0, 0] });
    for (let k = 0; k < bars; k++) m.add(wood, brick(0.04, r * 2, 0.03, 0.008), { at: [0.03, 0, 0], turn: [(k * Math.PI) / bars, 0, 0] });
    frame(m, wood, disc(r + 0.03, 0, 14), 0.055, 0.02, true);
  },
  slit(m, a, b) {
    const w = dial(a, 0.06, 0.11, 0.22);
    const h = dial(b, 0.32, 0.55, 0.95);
    m.add(night, brick(0.12, h, w, 0.01), { at: [-0.04, 0, 0] });
    m.add("glow", brick(0.02, h * 0.9, w * 0.7, 0.004), { at: [0.022, 0, 0] });
    for (const s of [-1, 1]) m.add(rock, brick(0.16, h + 0.12, 0.09), { at: [0, 0, s * (w / 2 + 0.045)] });
    m.add(rock, brick(0.2, 0.1, w + 0.26), { at: [0, h / 2 + 0.05, 0] });
    m.add(rock, brick(0.22, 0.08, w + 0.26), { at: [0.01, -h / 2 - 0.04, 0] });
  },
  windowrow(m, a, b) {
    const n = Math.round(dial(a, 2, 4, 7));
    const h = dial(b, 0.26, 0.42, 0.7);
    const w = 0.28;
    const step = w + 0.08;
    const all = n * step - 0.08;
    for (let k = 0; k < n; k++) pane(m, w, h, 0, (k - (n - 1) / 2) * step);
    for (let k = 0; k <= n; k++) m.add(wood, brick(0.15, h + 0.06, 0.07), { at: [0, 0, (k - n / 2) * step] });
    m.add(wood, brick(0.18, 0.08, all + 0.26), { at: [0, h / 2 + 0.04, 0] });
    m.add(wood, brick(0.24, 0.07, all + 0.3), { at: [0.03, -h / 2 - 0.035, 0] });
  },
  bay(m, a, b) {
    const w = dial(a, 0.5, 0.8, 1.3);
    const h = dial(b, 0.42, 0.62, 0.95);
    const deep = 0.36;
    /** @type {[number, number][]} */
    const plan = [[-w / 2, 0], [-w * 0.3, deep], [w * 0.3, deep], [w / 2, 0]];
    const slab = (/** @type {number} */ grow, /** @type {number} */ tall) => new THREE.ExtrudeGeometry(new THREE.Shape(plan.map(([z, x]) => new THREE.Vector2(-z * grow, x * grow - 0.05))), { depth: tall, bevelEnabled: false }).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
    m.add(trim, slab(1.05, 0.22), { at: [0, -h / 2 - 0.22, 0] });
    m.add(night, slab(0.92, h), { at: [0, -h / 2, 0] });
    m.add(wood, slab(1.12, 0.07), { at: [0, h / 2, 0] });
    m.add(wood, slab(1.12, 0.06), { at: [0, -h / 2 - 0.03, 0] });
    m.add(paint, new THREE.CylinderGeometry(0.16, w * 0.62, 0.26, 8, 1), { at: [0.05, h / 2 + 0.19, 0], size: [0.62, 1, 1] });
    for (const [z, x] of plan) m.add(wood, brick(0.06, h, 0.06, 0.012), { at: [x * 1.02 - 0.03, 0, z * 1.02] });
    m.add("glow", brick(0.02, h * 0.86, w * 0.5, 0.004), { at: [deep * 0.93, 0, 0] });
    for (const s of [-1, 1]) m.add("glow", brick(0.02, h * 0.86, 0.26, 0.004), { at: [deep * 0.46, 0, s * w * 0.375], turn: [0, -s * Math.atan2(w * 0.2, deep) + (s * Math.PI) / 2, 0] });
  },
  dormer(m, a, b) {
    const w = dial(a, 0.36, 0.58, 1);
    const h = dial(b, 0.32, 0.5, 0.8);
    m.add(trim, brick(0.9, h + 0.24, w + 0.16), { at: [-0.3, 0, 0] });
    pane(m, w * 0.86, h * 0.86, 0.02);
    const top = h / 2 + 0.1;
    const rise = (w + 0.4) * 0.42;
    for (const s of [-1, 1]) m.add(paint, brick(1.1, 0.07, Math.hypot(w / 2 + 0.2, rise) + 0.04), { at: [-0.28, top + rise / 2, (s * (w / 2 + 0.2)) / 2], turn: [s * Math.atan2(rise, w / 2 + 0.2), 0, 0] });
    m.add(trim, plate([[w / 2 + 0.08, top - 0.02], [0, top + rise * 0.86], [-w / 2 - 0.08, top - 0.02]], 0.5), { at: [-0.4, 0, 0] });
  },

  // ---- Signs of the trade.
  firebowl(m, a, b) {
    const r = dial(a, 0.28, 0.42, 0.7);
    const h = dial(b, 0.6, 1, 1.6);
    for (let k = 0; k < 8; k++) m.add(rock, ball(8, 6), { at: [Math.cos((k * Math.PI) / 4) * r, 0.06, Math.sin((k * Math.PI) / 4) * r], turn: [k, k * 2, 0], size: [0.13, 0.09, 0.11] });
    m.add(night, post(0.9, 12), { size: [r * 0.9, 0.03, r * 0.9] });
    for (let k = 0; k < 3; k++) {
      const q = (k * 2 * Math.PI) / 3 + 0.4;
      m.add(wood, pole([Math.cos(q) * r * 0.75, 0.05, Math.sin(q) * r * 0.75], [-Math.cos(q) * 0.06, 0.2, -Math.sin(q) * 0.06], 0.05));
    }
    m.add("glow", latheY([[0.001, 0], [r * 0.34, 0.06], [r * 0.3, 0.2 * h], [r * 0.12, 0.42 * h], [0.001, 0.6 * h]], 9), { at: [0, 0.08, 0] });
    m.add("glow", latheY([[0.001, 0], [r * 0.2, 0.05], [r * 0.15, 0.16 * h], [0.001, 0.36 * h]], 7), { at: [r * 0.22, 0.08, r * 0.1], turn: [0.2, 0, -0.25] });
    m.light([0, 0.25, 0], 0.32);
  },
  chimney(m, a, b) {
    const w = dial(a, 0.2, 0.3, 0.5);
    const h = dial(b, 0.45, 0.8, 1.5);
    const stone = { ...rock, finish: finishIndex("stone") };
    m.add(stone, brick(w, h + 0.5, w, 0.03), { at: [0, h / 2 - 0.25, 0] });
    m.add(rock, brick(w + 0.12, 0.1, w + 0.12), { at: [0, h, 0] });
    m.add(pot, latheY([[0.07, 0], [0.09, 0.05], [0.07, 0.2], [0.085, 0.22], [0.05, 0.22], [0.05, 0.1]], 10), { at: [0, h + 0.04, 0], size: [w * 2.6, 1, w * 2.6] });
  },
  smokehole(m, a, b) {
    const r = dial(a, 0.2, 0.3, 0.5);
    const h = dial(b, 0.2, 0.32, 0.6);
    m.add(night, post(1, 12), { at: [0, -0.1, 0], size: [r * 0.8, h * 0.6, r * 0.8] });
    for (let k = 0; k < 5; k++) m.add(wood, pole([Math.cos((k * 2 * Math.PI) / 5) * r, -0.12, Math.sin((k * 2 * Math.PI) / 5) * r], [Math.cos((k * 2 * Math.PI) / 5) * r, h, Math.sin((k * 2 * Math.PI) / 5) * r], 0.035));
    m.add(paint, latheY([[r * 1.55, 0], [r * 1.5, 0.05], [r * 0.3, h * 0.62], [0.001, h * 0.72]], 16), { at: [0, h - 0.03, 0] });
  },
  rack(m, a, b) {
    const w = dial(a, 0.6, 1, 1.7);
    const h = dial(b, 0.65, 0.95, 1.4);
    for (const s of [-1, 1]) for (const q of [-1, 1]) m.add(wood, pole([q * 0.24, 0, (s * w) / 2], [-q * 0.05, h + 0.1, (s * w) / 2], 0.032));
    for (const y of [1, 0.6]) m.add(wood, pole([0, h * y, -w / 2 - 0.1], [0, h * y, w / 2 + 0.1], 0.026));
    const n = Math.round(w / 0.17);
    for (let k = 0; k < n; k++) {
      const z = ((k + 0.5) / n - 0.5) * w * 0.94;
      m.add(k % 3 ? pale : pot, ball(8, 6), { at: [0, h - 0.17, z], size: [0.028, 0.15, 0.05] });
      if (k % 2) m.add(pale, ball(8, 6), { at: [0, h * 0.6 - 0.13, z], size: [0.028, 0.12, 0.05] });
    }
  },
  banner(m, a, b) {
    const w = dial(a, 0.3, 0.48, 0.85);
    const h = dial(b, 1.6, 2.3, 3.4);
    m.add(wood, pole([0, -0.05, 0], [0, h, 0], 0.055, 0.035));
    m.add(wood, pole([0.03, h - 0.12, -w / 2 - 0.08], [0.03, h - 0.12, w / 2 + 0.08], 0.025));
    m.add(cloth, plate([[w / 2, h - 0.12], [w / 2, h * 0.4], [0, h * 0.33], [-w / 2, h * 0.4], [-w / 2, h - 0.12]], 0.035, 0.008), { at: [0.03, 0, 0] });
    m.add(trim, plate(disc(w * 0.24, h * 0.7, 12), 0.06, 0.01), { at: [0.03, 0, 0] });
    m.add(bone, ball(10, 8), { at: [0, h + 0.06, 0], size: 0.09 });
  },
  totem(m, a, b) {
    const w = dial(a, 0.16, 0.24, 0.42);
    const h = dial(b, 1.2, 1.9, 2.9);
    const n = 3;
    const each = h / n;
    for (let k = 0; k < n; k++) {
      const y = k * each;
      const r = w * (1 - 0.1 * k);
      m.add(k % 2 ? trim : paint, latheY([[r * 0.8, 0], [r * 1.05, each * 0.14], [r, each * 0.62], [r * 0.72, each * 0.94], [r * 0.72, each]], 14), { at: [0, y, 0] });
      // A face looking out of each.
      for (const s of [-1, 1]) {
        m.add(bone, ball(9, 7), { at: [r * 0.82, y + each * 0.6, s * r * 0.45], size: r * 0.3 });
        m.add(night, ball(7, 5), { at: [r * 1.06, y + each * 0.6, s * r * 0.43], size: r * 0.14 });
      }
      if (k === n - 1) for (const s of [-1, 1]) m.add(trim, brick(0.05, each * 0.34, w * 1.7, 0.015), { at: [0, y + each * 0.72, s * w * 1.35], turn: [-s * 0.35, 0, 0] });
      else m.add(k % 2 ? paint : trim, latheY([[0.001, 0], [r * 0.3, 0.02], [0.001, each * 0.34]], 8), { at: [r * 0.9, y + each * 0.36, 0], turn: [0, 0, -Math.PI / 2] });
    }
  },
  bell(m, a, b) {
    const r = dial(a, 0.18, 0.27, 0.42);
    const h = dial(b, 0.95, 1.3, 1.9);
    const w = r * 2 + 0.44;
    for (const s of [-1, 1]) m.add(wood, brick(0.13, h, 0.13), { at: [0, h / 2, (s * w) / 2] });
    m.add(wood, brick(0.17, 0.13, w + 0.36), { at: [0, h, 0] });
    for (const s of [-1, 1]) m.add(trim, brick(0.6, 0.06, (w + 0.5) * 0.56), { at: [0, h + 0.2, s * (w + 0.4) * 0.24], turn: [s * 0.45, 0, 0] });
    m.add("steel", latheY([[0.001, 0], [r * 0.25, -0.01], [r * 0.6, -r * 0.35], [r * 0.7, -r * 1.05], [r * 1.02, -r * 1.55], [r * 0.9, -r * 1.55], [r * 0.6, -r * 1.05]], 18), { at: [0, h - 0.1, 0] });
    m.add(night, ball(8, 6), { at: [0, h - 0.1 - r * 1.5, 0], size: r * 0.2 });
  },
  gong(m, a, b) {
    const r = dial(a, 0.26, 0.4, 0.62);
    const y = dial(b, 0.55, 0.72, 1.05);
    m.add(paint, new THREE.CylinderGeometry(r, r, 0.5, 20, 1, true).rotateZ(Math.PI / 2), { at: [0, y, 0] });
    for (const s of [-1, 1]) {
      m.add(bone, new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.03, 20).rotateZ(Math.PI / 2), { at: [s * 0.24, y, 0] });
      m.add(wood, hoop(0.07, 20).rotateZ(Math.PI / 2), { at: [s * 0.24, y, 0], size: r });
      for (const q of [-1, 1]) m.add(wood, pole([q * 0.2, 0, s * r * 1.1], [q * 0.06, y * 0.95, s * r * 1.02], 0.045));
    }
  },

  // ---- Details.
  steps(m, a, b) {
    const w = dial(a, 0.6, 0.95, 1.7);
    const h = dial(b, 0.22, 0.42, 0.85);
    const n = Math.max(2, Math.round(h / 0.15));
    for (let k = 0; k < n; k++) m.add(rock, brick(0.24 * (k + 1), h / n, w, 0.02), { at: [0.12 * n - 0.12 * (k + 1), h - ((k + 0.5) * h) / n, 0] });
  },
  ramp(m, a, b) {
    const w = dial(a, 0.5, 0.8, 1.5);
    const h = dial(b, 0.2, 0.42, 0.85);
    const l = 0.35 + h * 2.2;
    m.add(pale, brick(Math.hypot(l, h), 0.07, w), { at: [0.1, h / 2, 0], turn: [0, 0, -Math.atan2(h, l)] });
    for (let k = 1; k < 6; k++) m.add(wood, brick(0.05, 0.05, w * 0.9, 0.01), { at: [0.1 + l * (k / 6 - 0.5), h * (1 - k / 6) + 0.045, 0], turn: [0, 0, -Math.atan2(h, l)] });
    for (const s of [-1, 1]) m.add(wood, pole([0.1 - l * 0.4, -0.02, s * w * 0.4], [0.1 - l * 0.4, h * 0.86, s * w * 0.4], 0.045));
  },
  ladder(m, a, b) {
    const w = dial(a, 0.26, 0.38, 0.6);
    const h = dial(b, 0.9, 1.6, 3);
    const lean = 0.24 * h * 0.6;
    for (const s of [-1, 1]) m.add(wood, pole([lean, -0.03, (s * w) / 2], [0, h, (s * w) / 2], 0.036));
    const n = Math.round(h / 0.21);
    for (let k = 1; k < n; k++) m.add(pale, pole([lean * (1 - k / n), (h * k) / n, -w / 2], [lean * (1 - k / n), (h * k) / n, w / 2], 0.024));
  },
  pillar(m, a, b) {
    const r = dial(a, 0.08, 0.13, 0.26);
    const h = dial(b, 0.7, 1.2, 2.2);
    m.add(paint, latheY([[r * 1.6, 0], [r * 1.6, 0.07], [r * 1.1, 0.12], [r * 0.92, h * 0.5], [r, h - 0.14], [r * 1.5, h - 0.07], [r * 1.5, h], [0.001, h]], 16));
  },
  stilt(m, a, b) {
    const r = dial(a, 0.06, 0.09, 0.17);
    const h = dial(b, 0.25, 0.42, 0.9);
    m.add(wood, pole([0, -0.1, 0], [0, h + 0.03, 0], r * 1.15, r));
    m.add(rock, ball(9, 6), { at: [0, 0, 0], size: [r * 2.2, 0.06, r * 2.2] });
  },
  fence(m, a, b) {
    const w = dial(a, 0.7, 1.3, 2.4);
    const h = dial(b, 0.35, 0.55, 0.95);
    const n = Math.max(3, Math.round(w / 0.24));
    for (let k = 0; k <= n; k++) m.add(wood, pole([0, -0.05, (k / n - 0.5) * w], [0.01 * ((k * 7) % 3), h * (0.93 + 0.05 * ((k * 5) % 3)), (k / n - 0.5) * w], 0.04, 0.03));
    for (const y of [0.35, 0.74]) m.add(pale, pole([0.03, h * y, -w / 2 - 0.05], [0.03, h * y + 0.02, w / 2 + 0.05], 0.025));
  },
  awning(m, a, b) {
    const w = dial(a, 0.8, 1.2, 2);
    const l = dial(b, 0.45, 0.8, 1.3);
    const n = 6;
    for (let k = 0; k < n; k++) m.add(k % 2 ? trim : paint, brick(l + 0.05, 0.035, w / n, 0.008), { at: [l / 2 - 0.03, -0.14 * l - 0.02, ((k + 0.5) / n - 0.5) * w], turn: [0, 0, -0.3] });
    for (const s of [-1, 1]) m.add(wood, pole([l * 0.95, -1.05, s * w * 0.46], [l * 0.95, -0.27 * l, s * w * 0.46], 0.035));
    m.add(wood, pole([0.02, 0.03, -w / 2 - 0.05], [0.02, 0.03, w / 2 + 0.05], 0.035));
  },
  balcony(m, a, b) {
    const w = dial(a, 0.7, 1.1, 1.8);
    const l = dial(b, 0.32, 0.5, 0.85);
    m.add(wood, brick(l, 0.09, w), { at: [l / 2, 0, 0] });
    for (const s of [-1, 1]) {
      m.add(wood, pole([0, -0.36, s * w * 0.34], [l * 0.8, -0.03, s * w * 0.34], 0.045));
      m.add(paint, brick(l, 0.05, 0.05, 0.01), { at: [l / 2, 0.42, (s * w) / 2 - s * 0.03] });
      m.add(paint, brick(0.06, 0.42, 0.06, 0.012), { at: [l - 0.04, 0.23, (s * w) / 2 - s * 0.03] });
    }
    m.add(paint, brick(0.05, 0.05, w, 0.01), { at: [l - 0.04, 0.42, 0] });
    const n = Math.round(w / 0.16);
    for (let k = 1; k < n; k++) m.add(trim, brick(0.03, 0.38, 0.035, 0.006), { at: [l - 0.04, 0.22, (k / n - 0.5) * w] });
  },
  lantern(m, a, b) {
    const r = dial(a, 0.08, 0.13, 0.22);
    const l = dial(b, 0.18, 0.32, 0.6);
    m.add("dark", pole([-0.03, 0.18, 0], [l, 0.2, 0], 0.02));
    m.add("dark", pole([0, 0.02, 0], [l * 0.6, 0.19, 0], 0.014));
    m.add("glow", ball(12, 9), { at: [l, 0, 0], size: [r * 0.82, r, r * 0.82] });
    m.add("dark", latheY([[0.001, 0.05], [r * 0.4, 0.04], [r * 0.95, 0]], 10), { at: [l, r * 0.72, 0] });
    m.add("dark", latheY([[r * 0.7, 0.03], [r * 0.6, 0], [0.001, 0]], 10), { at: [l, -r, 0] });
    m.light([l, 0, 0], r * 1.3);
  },
  beams(m, a, b) {
    const n = Math.round(dial(a, 3, 5, 9));
    const l = dial(b, 0.12, 0.24, 0.5);
    for (let k = 0; k < n; k++) m.add(wood, pole([-0.12, 0, (k - (n - 1) / 2) * 0.36], [l, 0, (k - (n - 1) / 2) * 0.36], 0.065, 0.06));
  },
  band(m, a, b) {
    const n = Math.round(dial(a, 3, 6, 11));
    const h = dial(b, 0.12, 0.2, 0.36);
    const step = 0.24;
    m.add(trim, brick(0.05, h, n * step + 0.05, 0.012), { at: [0.005, 0, 0] });
    for (let k = 0; k < n; k++) m.add(paint, plate([[step * 0.4, 0], [0, h * 0.4], [-step * 0.4, 0], [0, -h * 0.4]], 0.05, 0.008), { at: [0.005, 0, (k - (n - 1) / 2) * step] });
  },
  shield(m, a, b) {
    const w = dial(a, 0.24, 0.38, 0.62);
    const h = dial(b, 0.34, 0.52, 0.85);
    /** @type {[number, number][]} */
    const line = Array.from({ length: 16 }, (_, k) => {
      const q = (k * Math.PI) / 8;
      return [(Math.cos(q) * w) / 2, (Math.sin(q) * h) / 2];
    });
    m.add(paint, plate(line, 0.09, 0.025), { at: [-0.01, 0, 0] });
    m.add(trim, plate(line.map(([z, y]) => /** @type {[number, number]} */ ([z * 0.6, y * 0.6])), 0.12, 0.02));
    m.add(bone, ball(9, 7), { at: [0.11, 0, 0], size: w * 0.14 });
  },
  buttress(m, a, b) {
    const w = dial(a, 0.14, 0.24, 0.45);
    const h = dial(b, 0.8, 1.2, 2);
    const s = new THREE.Shape([[-0.1, 0], [0.5, 0], [0.46, h * 0.2], [0.06, h], [-0.1, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    m.add("main", new THREE.ExtrudeGeometry(s, { depth: w - 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).translate(0, 0, -w / 2 + 0.02));
  },
  poles(m, a, b) {
    const n = Math.round(dial(a, 3, 5, 8));
    const h = dial(b, 0.3, 0.55, 1);
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * Math.PI) / n + 0.3;
      m.add(wood, pole([-Math.cos(q) * 0.16, -0.25, -Math.sin(q) * 0.16], [Math.cos(q) * 0.24, h * (0.86 + 0.07 * ((k * 5) % 3)), Math.sin(q) * 0.24], 0.032, 0.022));
    }
    m.add(paint, hoop(0.4, 12), { at: [0, 0.04, 0], size: 0.09 });
  },
  finial(m, a, b) {
    const r = dial(a, 0.08, 0.13, 0.24);
    const h = dial(b, 0.35, 0.65, 1.2);
    m.add(paint, latheY([[r * 0.9, -0.12], [r * 0.9, 0.03], [r * 0.4, 0.08], [r * 0.35, h * 0.3], [r, h * 0.46], [r * 0.85, h * 0.62], [r * 0.28, h * 0.72], [0.001, h]], 14));
  },
  horns(m, a, b) {
    const w = dial(a, 0.3, 0.5, 0.9);
    const h = dial(b, 0.3, 0.55, 1);
    m.add(wood, ball(10, 8), { at: [0, 0.03, 0], size: [0.1, 0.1, 0.14] });
    for (const s of [-1, 1]) {
      const curve = tube([[0, 0.04, s * 0.06], [0.02, 0.1, s * w * 0.6], [0.02, h * 0.55, s * w], [0, h, s * w * 0.72]], 0.055, 10);
      m.add(bone, curve);
      m.add(bone, ball(7, 5), { at: [0, h, s * w * 0.72], size: 0.055 });
    }
  },
  pots(m, a, b) {
    const s = dial(a, 0.8, 1, 1.5);
    const h = dial(b, 0.7, 1, 1.6);
    const jar = (/** @type {number} */ r, /** @type {number} */ y) => latheY([[r * 0.5, 0], [r * 0.95, y * 0.28], [r, y * 0.5], [r * 0.55, y * 0.82], [r * 0.68, y], [r * 0.5, y], [r * 0.4, y * 0.8]], 14);
    m.add(pot, jar(0.22, 0.52 * h), { at: [0, 0, -0.12 * s] });
    m.add(paint, jar(0.16, 0.36 * h), { at: [0.2 * s, 0, 0.2 * s] });
    m.add(pale, jar(0.13, 0.26 * h), { at: [-0.12 * s, 0, 0.3 * s] });
  },
  woodpile(m, a, b) {
    const w = dial(a, 0.6, 0.95, 1.7);
    const rows = Math.round(dial(b, 2, 3, 5));
    for (let y = 0; y < rows; y++) for (let k = 0; k < rows + 1 - y; k++) {
      const x = (k - (rows - y) / 2) * 0.16;
      m.add((k + y) % 2 ? wood : pale, pole([x, 0.08 + y * 0.135, -w / 2 + 0.03 * ((k * 3 + y) % 3)], [x, 0.08 + y * 0.135, w / 2 - 0.03 * ((k + y) % 2)], 0.078));
    }
  },
  bush(m, a, b) {
    const r = dial(a, 0.2, 0.32, 0.55);
    const h = dial(b, 0.35, 0.55, 1.1);
    m.add(rock, latheY([[r * 0.7, 0], [r * 0.95, 0.16], [r * 0.85, 0.2], [r * 0.7, 0.14]], 12));
    for (let k = 0; k < 6; k++) m.add(leaf, ball(9, 7), { at: [Math.cos(k * 2.4) * r * 0.45, 0.2 + h * (0.24 + 0.1 * k), Math.sin(k * 2.4) * r * 0.45], size: [r * (0.72 - 0.05 * k), h * 0.26, r * (0.72 - 0.05 * k)] });
    for (let k = 0; k < 7; k++) m.add(bloom, ball(6, 5), { at: [Math.cos(k * 1.9) * r * 0.85, 0.28 + h * (0.2 + 0.09 * k), Math.sin(k * 1.9) * r * 0.85], size: 0.045 });
  },
  flags(m, a, b) {
    const w = dial(a, 0.9, 1.6, 2.8);
    const h = dial(b, 0.8, 1.25, 2);
    for (const s of [-1, 1]) m.add(wood, pole([0, -0.05, (s * w) / 2], [0, h, (s * w) / 2], 0.038, 0.028));
    const n = Math.round(w / 0.21);
    const sag = (/** @type {number} */ z) => h - 0.04 - 0.16 * (1 - ((2 * z) / w) ** 2);
    m.add(wood, tube([[0, h - 0.04, -w / 2], [0, sag(0), 0], [0, h - 0.04, w / 2]], 0.012, 10));
    for (let k = 0; k < n; k++) {
      const z = ((k + 0.5) / n - 0.5) * w * 0.96;
      const y = sag(z);
      m.add([paint, trim, bone][k % 3], plate([[z + 0.075, y], [z, y - 0.2], [z - 0.075, y]], 0.024, 0.004), { at: [-0.012, 0, 0] });
    }
  },
  ...AGE_OPENINGS,
  ...AGE_SIGNS,
  ...AGE_TRIMS,
  ...SEA_PARTS,
};

/** @type {Map<string, PartMesh>} */
const made = new Map();

/** A fitting at size 1, its dials at -1..1. @param {string} kind @param {number} a @param {number} b @returns {PartMesh} */
export function buildingPartMesh(kind, a, b) {
  const key = `${kind}:${a.toFixed(3)}:${b.toFixed(3)}`;
  let mesh = made.get(key);
  if (mesh) return mesh;
  const m = new Maker();
  PARTS[kind](m, a, b);
  mesh = { kit: m.kit, ...m.extras };
  // A drag makes many; the ones nobody asks for again go first.
  if (made.size > 400) for (const k of [...made.keys()].slice(0, 200)) made.delete(k);
  made.set(key, mesh);
  return mesh;
}

export const drawnBuildingParts = () => Object.keys(PARTS);
