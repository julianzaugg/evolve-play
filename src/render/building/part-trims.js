// @ts-check
// Details that came with later ages, at size 1: y up from what they stand on and x ahead; one set into a wall has x out of
// it and z along it.

import * as THREE from "three";
import { ball, dial, hoop, latheY, post, tube } from "../build/maker.js";
import { bloom, bone, brick, cement, grass, iron, leaf, night, paint, pale, plate, pole, rock, trim, water, white, wood } from "./part-tools.js";

/** @typedef {import("../build/maker.js").Maker} Maker */

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
export const AGE_TRIMS = {
  tree(m, a, b) {
    const r = dial(a, 0.36, 0.6, 1);
    const h = dial(b, 1.1, 1.9, 3);
    m.add(wood, pole([0, -0.05, 0], [0.03, h * 0.5, 0.02], 0.09, 0.06));
    for (const s of [-1, 1]) m.add(wood, pole([0.02, h * 0.36, 0], [s * r * 0.4, h * 0.62, s * r * 0.25], 0.04, 0.025));
    for (let k = 0; k < 7; k++) m.add(k % 3 === 1 ? grass : leaf, ball(10, 8), { at: [Math.cos(k * 2.4) * r * 0.46 * (k ? 1 : 0), h * (0.62 + 0.045 * k), Math.sin(k * 2.4) * r * 0.46 * (k ? 1 : 0)], size: [r * (0.72 - 0.05 * k), h * 0.17, r * (0.7 - 0.05 * k)] });
  },
  well(m, a, b) {
    const r = dial(a, 0.26, 0.38, 0.6);
    const h = dial(b, 0.8, 1.15, 1.6);
    m.add(rock, latheY([[r, 0], [r * 1.05, 0.05], [r, 0.36], [r * 1.08, 0.4], [r * 1.08, 0.46], [r * 0.78, 0.46], [r * 0.76, 0.2]], 14));
    m.add(water, post(1, 14), { at: [0, 0.2, 0], size: [r * 0.78, 0.05, r * 0.78] });
    for (const s of [-1, 1]) m.add(wood, pole([0, 0.3, s * r], [0, h, s * r], 0.04));
    m.add(wood, pole([0, h * 0.78, -r * 1.2], [0, h * 0.78, r * 1.2], 0.045));
    m.add(pale, pole([0, h * 0.78, 0], [0, 0.56, 0], 0.012));
    m.add(wood, latheY([[0.07, 0], [0.09, 0.14], [0.075, 0.14], [0.06, 0.02]], 9), { at: [0, 0.46, 0] });
    for (const s of [-1, 1]) m.add(trim, brick(0.05, r * 0.95, r * 2.7, 0.015), { at: [s * r * 0.36, h + 0.08, 0], turn: [0, 0, s * 0.95] });
  },
  battlements(m, a, b) {
    const w = dial(a, 0.8, 1.6, 2.8);
    const h = dial(b, 0.3, 0.46, 0.75);
    const n = Math.max(2, Math.round(w / 0.42));
    const stone = { ...paint, finish: 0 };
    m.add(stone, brick(0.2, h * 0.5, w, 0.02), { at: [0, h * 0.25, 0] });
    for (let k = 0; k < n; k++) m.add(stone, brick(0.22, h * 0.56, (w / n) * 0.58, 0.02), { at: [0, h * 0.74, ((k + 0.5) / n - 0.5) * w] });
  },
  cart(m, a, b) {
    const l = dial(a, 0.6, 0.9, 1.4);
    const h = dial(b, 0.2, 0.3, 0.55);
    m.add(pale, brick(l, 0.06, 0.6, 0.012), { at: [0, 0.34, 0] });
    for (const s of [-1, 1]) {
      m.add(wood, brick(l, h, 0.04, 0.012), { at: [0, 0.36 + h / 2, s * 0.3], turn: [s * 0.12, 0, 0] });
      m.add(wood, hoop(0.13, 18).rotateX(Math.PI / 2), { at: [-l * 0.08, 0.3, s * 0.4], size: 0.27 });
      m.add(wood, ball(8, 6), { at: [-l * 0.08, 0.3, s * 0.42], size: 0.07 });
      for (let k = 0; k < 4; k++) m.add(pale, brick(0.03, 0.54, 0.03, 0.008), { at: [-l * 0.08, 0.3, s * 0.4], turn: [0, 0, (k * Math.PI) / 4] });
      m.add(wood, pole([l * 0.4, 0.34, s * 0.2], [l * 0.5 + 0.55, 0.12, s * 0.2], 0.028));
    }
    m.add(wood, brick(0.04, h, 0.6, 0.012), { at: [-l / 2, 0.36 + h / 2, 0] });
    for (let k = 0; k < 4; k++) m.add(k % 2 ? pale : paint, ball(9, 7), { at: [(k / 3 - 0.5) * l * 0.62, 0.4 + h * 0.6, (k % 2 ? 1 : -1) * 0.1], size: [0.17, 0.14, 0.17] });
  },
  column(m, a, b) {
    const r = dial(a, 0.09, 0.14, 0.24);
    const h = dial(b, 1.1, 1.83, 2.6);
    m.add(paint, brick(r * 3.3, 0.09, r * 3.3, 0.015), { at: [0, 0.045, 0] });
    m.add(paint, latheY([[r * 1.45, 0.09], [r * 1.5, 0.14], [r * 1.1, 0.19], [r, 0.22], [r * 1.02, h * 0.4], [r * 0.84, h - 0.24], [r * 1.05, h - 0.21], [r * 0.95, h - 0.18], [r * 1.35, h - 0.09]], 14));
    m.add(paint, brick(r * 3.2, 0.1, r * 3.2, 0.015), { at: [0, h - 0.05, 0] });
  },
  arcade(m, a, b) {
    const n = Math.max(1, Math.round(dial(a, 1, 3, 5)));
    const h = dial(b, 0.95, 1.25, 1.75);
    const step = 0.62;
    const w = n * step;
    // One plate with the arches cut out of it.
    const s = new THREE.Shape([[-w / 2 - 0.1, 0], [w / 2 + 0.1, 0], [w / 2 + 0.1, h], [-w / 2 - 0.1, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * step;
      const r = step / 2 - 0.08;
      const hole = new THREE.Path();
      hole.moveTo(z - r, 0.0005);
      hole.lineTo(z + r, 0.0005);
      hole.lineTo(z + r, h - r - 0.2);
      hole.absarc(z, h - r - 0.2, r, 0, Math.PI, false);
      hole.lineTo(z - r, 0.0005);
      s.holes.push(hole);
    }
    m.add({ ...paint, finish: 0 }, new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false, curveSegments: 7 }).translate(0, 0, -0.12).rotateY(Math.PI / 2));
    m.add(rock, brick(0.34, 0.09, w + 0.3, 0.02), { at: [0, h + 0.03, 0] });
    for (let k = 0; k <= n; k++) m.add(rock, brick(0.3, 0.07, 0.24, 0.015), { at: [0, h - step / 2 - 0.13, (k - n / 2) * step] });
  },
  fountain(m, a, b) {
    const r = dial(a, 0.4, 0.62, 1);
    const h = dial(b, 0.5, 0.8, 1.3);
    m.add(rock, latheY([[r, 0], [r * 1.02, 0.18], [r * 1.08, 0.2], [r * 1.08, 0.25], [r * 0.9, 0.25], [r * 0.88, 0.1]], 22));
    m.add(water, post(1, 22), { at: [0, 0.12, 0], size: [r * 0.9, 0.06, r * 0.9] });
    m.add(rock, latheY([[r * 0.18, 0.1], [r * 0.1, h * 0.35], [r * 0.12, h * 0.5], [r * 0.46, h * 0.62], [r * 0.48, h * 0.66], [r * 0.1, h * 0.6]], 16));
    m.add(water, latheY([[0.001, h], [0.05, h * 0.96], [0.03, h * 0.62], [0.001, h * 0.62]], 8));
    for (let k = 0; k < 6; k++) {
      const [x, z] = [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)];
      m.add(water, tube([[x * r * 0.4, h * 0.66, z * r * 0.4], [x * r * 0.56, h * 0.6, z * r * 0.56], [x * r * 0.68, 0.17, z * r * 0.68]], 0.02, 6));
    }
  },
  gaslamp(m, a, b) {
    const r = dial(a, 0.08, 0.12, 0.2);
    const h = dial(b, 1.1, 1.65, 2.4);
    m.add("dark", latheY([[0.11, 0], [0.1, 0.1], [0.05, 0.16], [0.035, 0.3], [0.03, h * 0.86], [0.06, h * 0.88], [0.03, h * 0.9]], 10));
    m.add("dark", pole([0, h * 0.8, -0.15], [0, h * 0.8, 0.15], 0.014));
    m.add("glow", new THREE.CylinderGeometry(r, r * 0.6, 0.24, 6), { at: [0, h * 0.9 + 0.13, 0] });
    m.add("dark", new THREE.CylinderGeometry(0.02, r * 1.35, 0.12, 6), { at: [0, h * 0.9 + 0.31, 0] });
    m.add("dark", ball(6, 5), { at: [0, h * 0.9 + 0.39, 0], size: 0.03 });
    m.light([0, h * 0.9 + 0.13, 0], 0.26);
  },
  pipe(m, a, b) {
    const n = Math.max(1, Math.round(dial(a, 1, 2, 4)));
    const h = dial(b, 0.6, 1.1, 1.9);
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * 0.2;
      const top = h / 2 - 0.12 * (k % 2);
      m.add("steel", tube([[-0.05, top, z], [0.1, top, z], [0.14, top - 0.06, z], [0.14, 0, z], [0.14, -h / 2 + 0.06, z], [0.18, -h / 2, z], [0.34, -h / 2, z]], 0.06, 16));
      for (const y of [0.24, -0.2]) m.add(iron, hoop(0.35, 10), { at: [0.14, h * y, z], size: 0.07 });
    }
  },
  ironrail(m, a, b) {
    const w = dial(a, 0.8, 1.5, 2.8);
    const h = dial(b, 0.45, 0.7, 1.1);
    const n = Math.round(w / 0.15);
    for (let k = 0; k <= n; k++) {
      const post_ = k === 0 || k === n;
      m.add("dark", brick(post_ ? 0.06 : 0.025, h * (post_ ? 1.05 : 0.96), post_ ? 0.06 : 0.025, 0.006), { at: [0, h * 0.48, (k / n - 0.5) * w] });
      m.add("dark", new THREE.ConeGeometry(post_ ? 0.045 : 0.028, 0.09, 5), { at: [0, h * 0.98 + 0.03, (k / n - 0.5) * w] });
    }
    for (const y of [0.14, 0.82]) m.add("dark", brick(0.035, 0.035, w, 0.006), { at: [0, h * y, 0] });
  },
  aircon(m, a, b) {
    const w = dial(a, 0.4, 0.62, 1.1);
    const h = dial(b, 0.3, 0.44, 0.75);
    m.add(white, brick(0.46, h, w, 0.03), { at: [0, h / 2 + 0.05, 0] });
    m.add(iron, brick(0.5, 0.06, w * 0.86, 0.01), { at: [0, 0.03, 0] });
    m.add("dark", hoop(0.12, 18).rotateZ(Math.PI / 2), { at: [0.24, h / 2 + 0.05, 0], size: Math.min(h, w) * 0.36 });
    for (let k = 0; k < 4; k++) m.add("dark", brick(0.02, Math.min(h, w) * 0.68, 0.03, 0.004), { at: [0.235, h / 2 + 0.05, 0], turn: [(k * Math.PI) / 4, 0, 0] });
    for (let k = 0; k < 4; k++) m.add(night, brick(0.3, 0.012, w * 0.7, 0.002), { at: [0, h + 0.055, 0] });
  },
  lightstrip(m, a, b) {
    const w = dial(a, 0.7, 1.8, 3.8);
    const h = dial(b, 0.05, 0.09, 0.24);
    m.add("dark", brick(0.08, h + 0.05, w + 0.05, 0.01), { at: [0.01, 0, 0] });
    m.add("glow", brick(0.04, h, w, 0.01), { at: [0.05, 0, 0] });
  },
  wirepole(m, a, b) {
    const w = dial(a, 0.36, 0.56, 0.95);
    const h = dial(b, 1.5, 2.1, 3);
    m.add(wood, pole([0, -0.05, 0], [0, h, 0], 0.055, 0.04));
    for (const [y, f] of [[h - 0.14, 1], [h - 0.38, 0.78]]) {
      m.add(wood, brick(0.06, 0.06, w * 2 * f, 0.01), { at: [0.03, y, 0] });
      for (const s of [-1, -0.45, 0.45, 1]) m.add(bone, latheY([[0.028, 0], [0.034, 0.05], [0.02, 0.07], [0.028, 0.1], [0.001, 0.12]], 7), { at: [0.03, y + 0.03, s * w * f * 0.92] });
    }
    for (const s of [-1, 1]) m.add("dark", pole([0.03, h - 0.4, s * 0.02], [0.03, h - 0.16, s * w * 0.6], 0.012));
  },
  canopy(m, a, b) {
    const w = dial(a, 0.8, 1.35, 2.2);
    const l = dial(b, 0.5, 0.85, 1.4);
    m.add(white, brick(l, 0.1, w, 0.02), { at: [l / 2, 0, 0] });
    m.add(paint, brick(0.05, 0.14, w + 0.03, 0.012), { at: [l, 0, 0] });
    m.add("glow", brick(l * 0.7, 0.012, w * 0.7, 0.002), { at: [l * 0.5, -0.055, 0] });
    for (const s of [-1, 1]) m.add("steel", pole([0, 0.5, s * w * 0.4], [l * 0.85, 0.05, s * w * 0.4], 0.016));
  },
  fins(m, a, b) {
    const n = Math.max(2, Math.round(dial(a, 3, 6, 11)));
    const h = dial(b, 0.7, 1.25, 2.4);
    for (let k = 0; k < n; k++) m.add(paint, brick(0.24, h, 0.05, 0.012), { at: [0.1, 0, (k - (n - 1) / 2) * 0.2] });
    for (const s of [-1, 1]) m.add(cement, brick(0.27, 0.06, n * 0.2, 0.012), { at: [0.11, (s * h) / 2, 0] });
  },
  roofgarden(m, a, b) {
    const w = dial(a, 0.6, 1, 1.7);
    const h = dial(b, 0.3, 0.5, 1);
    m.add(cement, brick(w, 0.16, w, 0.02), { at: [0, 0.06, 0] });
    m.add(grass, brick(w - 0.1, 0.06, w - 0.1, 0.02), { at: [0, 0.14, 0] });
    for (let k = 0; k < 8; k++) m.add(k % 3 ? leaf : grass, ball(8, 6), { at: [Math.cos(k * 2.4) * w * 0.32, 0.16 + h * 0.24, Math.sin(k * 2.4) * w * 0.32], size: [w * 0.15, h * (0.28 + 0.1 * (k % 3)), w * 0.15] });
    for (let k = 0; k < 5; k++) m.add(bloom, ball(6, 5), { at: [Math.cos(k * 2.9) * w * 0.38, 0.22 + h * 0.36, Math.sin(k * 2.9) * w * 0.38], size: 0.035 });
  },
};
