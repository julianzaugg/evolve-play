// @ts-check
// The fittings of buildings on the sea floor, at size 1: a wall fitting has x out of the wall, y up and z along it, a door's
// foot at 0; what stands has y up from what it stands on and x ahead.

import * as THREE from "three";
import { finishIndex } from "../../core/build/finishes.js";
import { ball, dial, hoop, latheY, post, taper, tube } from "../build/maker.js";
import { arched, bone, brass, brick, disc, frame, iron, night, paint, plate, pole, rock, stuff, trim, white, MATT } from "./part-tools.js";

/** @typedef {import("../build/maker.js").Maker} Maker */
/** @typedef {import("../build/maker.js").V3} V3 */

const PI = Math.PI;
const weed = stuff(0x5f7a2a, MATT);
const weedPale = stuff(0x93a044, MATT);
const pink = stuff(0xe07a6c, MATT);
const blush = stuff(0xf3c9bb, MATT);
const violet = stuff(0x9a5fb4, MATT);
const cord = stuff(0xc6b283, MATT);
const pearl = { ...stuff(0xf4ece4, finishIndex("nacre")) };
const shell = { ...paint, finish: finishIndex("nacre") };
const glass = stuff(0x9fd9dc, 1);

/** Half a scallop in the wall's plane: ribs spreading from its hinge at the foot. @param {Maker} m @param {import("../build/finish.js").Coat} c @param {number} side @param {number} w @param {number} h @param {number} open */
function halfShell(m, c, side, w, h, open) {
  const ribs = 5;
  for (let k = 0; k < ribs; k++) {
    const a = ((k + 0.45) / ribs) * 1.28 - 0.06;
    const [y, z] = [Math.cos(a) * h * 0.97 + 0.16 * h * Math.sin(a), Math.sin(a) * w * 0.98 * side];
    const l = 1 - 0.13 * Math.abs(k - 1.4) * 0.35;
    m.add(c, taper([[0.02, 0.02, side * 0.02], [0.08 + open * 0.3, y * 0.5 * l, z * 0.52 * l], [0.035 + open, y * l, z * l]], 0.035, 0.112, 8));
  }
}

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
export const SEA_PARTS = {
  // ---- Ways in, and light.
  weeddoor(m, a, b) {
    const w = dial(a, 0.4, 0.66, 1.2);
    const h = dial(b, 0.75, 1.05, 1.45);
    m.add(night, plate(arched(w, h), 0.24), { at: [-0.2, 0, 0] });
    frame(m, pink, arched(w + 0.12, h + 0.06), 0.075, 0.03);
    const n = Math.max(5, Math.round(w / 0.1));
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5;
      const top = h - 0.02 - 0.32 * (2 * u) ** 2 * (w / 0.66);
      // Parted a little in the middle.
      const z = u * w * 0.96;
      const foot = z + Math.sign(u || 1) * 0.05;
      m.add(k % 3 === 1 ? weedPale : weed, taper([[0.06, top, z], [0.1 + 0.02 * (k % 2), top * 0.55, z + 0.02 * Math.sin(k * 2)], [0.07 + 0.03 * (k % 3), 0.06 + 0.05 * (k % 3), foot]], 0.05, 0.022, 6));
    }
    for (const [y, z, r] of [[0.1, w / 2 + 0.1, 0.1], [0.06, -w / 2 - 0.12, 0.13], [h * 0.86, w * 0.4, 0.07]]) m.add(blush, ball(8, 6), { at: [0.06, y, z], size: r });
  },
  shelldoor(m, a, b) {
    const w = dial(a, 0.34, 0.5, 0.86);
    const h = dial(b, 0.78, 1.08, 1.5);
    m.add(night, plate(arched(w * 1.7, h * 0.94), 0.2), { at: [-0.17, 0, 0] });
    for (const s of [1, -1]) halfShell(m, shell, s, w, h, s > 0 ? 0.07 : 0);
    frame(m, rock, arched(w * 2 + 0.16, h + 0.08), 0.08, 0.0);
    m.add(rock, brick(0.34, 0.08, w * 1.8, 0.02), { at: [0.12, 0.02, 0] });
    m.add(pearl, ball(10, 8), { at: [0.15, 0.09, 0], size: 0.07 });
  },
  hatchdoor(m, a, b) {
    const w = dial(a, 0.44, 0.68, 1.1);
    const h = dial(b, 0.8, 1.06, 1.4);
    /** @param {number} g @returns {[number, number][]} */
    const oval = (g) => Array.from({ length: 20 }, (_, k) => {
      const t = (k * PI) / 10;
      const c = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.62;
      const s = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.62;
      return [c * (w / 2 + g), h / 2 + 0.04 + s * (h / 2 + g)];
    });
    m.add(iron, plate(oval(0.1), 0.2, 0.02), { at: [-0.1, 0, 0] });
    m.add(paint, plate(oval(-0.01), 0.1, 0.03), { at: [0.08, 0, 0] });
    for (let k = 0; k < 14; k++) {
      const [z, y] = oval(0.055)[Math.floor((k * 20) / 14)];
      m.add("steel", ball(6, 5), { at: [0.1, y, z], size: 0.022 });
    }
    // The wheel that shuts it, and a pane to look out by.
    m.add(brass, hoop(0.11, 16).rotateZ(PI / 2), { at: [0.27, h * 0.43, 0], size: w * 0.2 });
    m.add(brass, pole([0.14, h * 0.43, 0], [0.28, h * 0.43, 0], 0.03));
    for (let k = 0; k < 3; k++) m.add(brass, brick(0.022, w * 0.38, 0.028, 0.006), { at: [0.27, h * 0.43, 0], turn: [(k * PI) / 3, 0, 0] });
    m.add("glow", plate(disc(w * 0.13, h * 0.77, 14), 0.02, 0.004), { at: [0.185, 0, 0] });
    frame(m, brass, disc(w * 0.15, h * 0.77, 12), 0.028, 0.19, true);
    for (const y of [0.28, 0.68]) m.add("steel", brick(0.08, 0.11, 0.15, 0.015), { at: [0.15, h * y, -w / 2 - 0.02] });
    m.add(iron, brick(0.4, 0.07, w + 0.16, 0.02), { at: [0.16, 0.01, 0] });
  },
  skyhatch(m, a, b) {
    const r = dial(a, 0.26, 0.38, 0.62);
    const h = dial(b, 0.08, 0.16, 0.36);
    m.add(paint, latheY([[r * 1.24, -0.06], [r * 1.2, h * 0.6], [r * 1.08, h], [r * 0.92, h], [r * 0.88, h * 0.3]], 22));
    m.add(night, latheY([[r * 0.9, 0], [0.001, 0]], 20), { at: [0, h * 0.42, 0] });
    m.add("glow", hoop(0.05, 22), { at: [0, h * 0.62, 0], size: r * 0.89 });
    // Its lid, a shell laid back.
    m.add(shell, latheY([[r, 0], [r * 0.86, r * 0.18], [r * 0.45, r * 0.32], [0.001, r * 0.36]], 18), { at: [-r * 1.3, h + r * 0.62, 0], turn: [0, 0, 1.15] });
    m.light([0, h, 0], r * 0.7);
  },
  peephole(m, a, b) {
    const r = dial(a, 0.15, 0.24, 0.44);
    const tall = dial(b, 0.8, 1, 1.5);
    const line = disc(1, 0, 12).map(([z, y], k) => /** @type {[number, number]} */ ([z * r * (1 + 0.07 * Math.sin(k * 2.3)), y * r * tall * (1 + 0.06 * Math.cos(k * 1.7))]));
    m.add(night, plate(line, 0.12), { at: [-0.09, 0, 0] });
    m.add("glow", plate(line.map(([z, y]) => [z * 0.86, y * 0.86]), 0.02, 0.004), { at: [0.022, 0, 0] });
    frame(m, blush, line.map(([z, y]) => [z * 1.12, y * 1.12]), 0.055, 0.02, true);
    for (const k of [1, 5, 8]) m.add(pink, ball(7, 5), { at: [0.05, line[k][1] * 1.28, line[k][0] * 1.28], size: 0.055 + 0.012 * (k % 3) });
  },
  porthole(m, a, b) {
    const r = dial(a, 0.15, 0.24, 0.42);
    const n = Math.round(dial(b, 6, 8, 14));
    m.add(night, plate(disc(r, 0), 0.1), { at: [-0.06, 0, 0] });
    m.add("glow", plate(disc(r * 0.94, 0), 0.02, 0.004), { at: [0.03, 0, 0] });
    m.add(glass, plate(disc(r * 0.34, r * 0.36, 8), 0.01, 0.002), { at: [0.052, 0, r * 0.3] });
    m.add(brass, latheY([[r * 0.96, 0.02], [r * 0.98, 0.09], [r * 1.12, 0.1], [r * 1.32, 0.05], [r * 1.34, -0.02]], 20).rotateZ(-PI / 2));
    for (let k = 0; k < n; k++) m.add("steel", ball(6, 4), { at: [0.085, Math.sin((k * 2 * PI) / n) * r * 1.2, Math.cos((k * 2 * PI) / n) * r * 1.2], size: 0.022 });
  },
  bubblewindow(m, a, b) {
    const r = dial(a, 0.2, 0.32, 0.55);
    const n = Math.round(dial(b, 2, 4, 8));
    m.add(night, plate(disc(r, 0), 0.08), { at: [-0.05, 0, 0] });
    m.add("glow", plate(disc(r * 0.8, 0), 0.02, 0.004), { at: [0.03, 0, 0] });
    m.add(iron, latheY([[r, -0.02], [r, 0.06], [r * 1.2, 0.06], [r * 1.24, -0.02]], 20).rotateZ(-PI / 2));
    // Ribs over a dome; between them the room shows.
    const dome = (/** @type {number} */ t) => /** @type {[number, number]} */ ([0.04 + Math.sin(t) * r * 0.86, Math.cos(t) * r * 0.98]);
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * PI) / n + PI / 2;
      m.add(trim, tube([0, 0.4, 0.8, 1.2, PI / 2].map((t) => { const [x, v] = dome(t); return /** @type {V3} */ ([x, Math.sin(q) * v, Math.cos(q) * v]); }), 0.02, 8));
    }
    m.add(trim, hoop(0.05, 18).rotateZ(PI / 2), { at: [dome(0.85)[0], 0, 0], size: dome(0.85)[1] });
    m.add(glass, latheY([[r * 0.99, 0], [r * 0.93, r * 0.28], [r * 0.6, r * 0.66], [r * 0.3, r * 0.82], [0.001, r * 0.86]], 16).rotateZ(-PI / 2).scale(0.55, 0.96, 0.96), { at: [0.03, 0, 0] });
    m.light([r * 0.5, 0, 0], r * 0.9);
  },

  // ---- Signs of the trade.
  vent(m, a, b) {
    const r = dial(a, 0.24, 0.34, 0.56);
    const h = dial(b, 0.35, 0.62, 1.1);
    for (const [x, z, s] of [[0, 0, 1], [r * 0.95, r * 0.3, 0.62], [-r * 0.3, r * 0.95, 0.46]]) {
      m.add(rock, latheY([[r * s, -0.04], [r * 0.82 * s, h * 0.22 * s], [r * 0.52 * s, h * 0.66 * s], [r * 0.44 * s, h * s], [r * 0.28 * s, h * s], [r * 0.24 * s, h * 0.8 * s]], 11), { at: [x, 0, z] });
      m.add("glow", latheY([[r * 0.27 * s, 0], [0.001, 0.02]], 10), { at: [x, h * 0.86 * s, z] });
      // What rises from it, warm and full of bubbles.
      for (let k = 0; k < 4; k++) m.add(white, ball(8, 6), { at: [x + 0.05 * Math.sin(k * 2.2 + s), h * s + 0.1 + k * 0.13 * s, z + 0.05 * Math.cos(k * 1.7)], size: (0.028 + 0.012 * (k % 3)) * (0.7 + 0.4 * s) });
    }
    for (let k = 0; k < 6; k++) m.add(k % 2 ? pink : bone, taper([[Math.cos(k * 1.05) * r * 1.05, 0, Math.sin(k * 1.05) * r * 1.05], [Math.cos(k * 1.05) * r * 1.1, 0.1, Math.sin(k * 1.05) * r * 1.1], [Math.cos(k * 1.05) * r * 1.22, 0.2 + 0.05 * (k % 3), Math.sin(k * 1.05) * r * 1.22]], 0.026, 0.034, 4));
    m.light([0, h, 0], 0.34);
  },
  netline(m, a, b) {
    const w = dial(a, 0.9, 1.45, 2.4);
    const h = dial(b, 0.75, 1.1, 1.6);
    for (const s of [-1, 1]) {
      m.add(bone, pole([0, -0.05, (s * w) / 2], [0.05 * s, h, (s * w) / 2], 0.045, 0.032));
      m.add(paint, ball(9, 7), { at: [0.05 * s, h + 0.05, (s * w) / 2], size: 0.075 });
    }
    const n = Math.max(5, Math.round(w / 0.2));
    const sag = (/** @type {number} */ u) => h - 0.06 - 0.16 * (1 - (2 * u - 1) ** 2);
    const at = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {V3} */ ([0.05 * Math.sin(u * 7 + v * 3), sag(u) - v * h * 0.55, (u - 0.5) * w * 0.98]);
    m.add(cord, tube([0, 0.25, 0.5, 0.75, 1].map((u) => at(u, 0)), 0.018, 14));
    for (let k = 0; k < n; k++) for (const s of [0, 1]) m.add(cord, pole(at((k + s) / n, 0), at((k + 1 - s) / n, 0.5), 0.009));
    for (let k = 0; k < n; k++) for (const s of [0, 1]) m.add(cord, pole(at((k + s) / n, 0.5), at((k + 1 - s) / n, 1), 0.009));
    // Two fish still in it.
    for (const [u, v, c] of /** @type {[number, number, import("../build/finish.js").Coat][]} */ ([[0.3, 0.55, stuff(0xd98a4a, MATT)], [0.68, 0.4, stuff(0x7fa6b8, MATT)]])) {
      const [x, y, z] = at(u, v);
      m.add(c, ball(9, 7), { at: [x + 0.04, y, z], size: [0.035, 0.06, 0.13] });
      m.add(c, plate([[0.08, 0.06], [0, 0], [0.08, -0.06]], 0.02, 0.004), { at: [x + 0.03, y, z + 0.12] });
    }
  },
  conch(m, a, b) {
    const s = dial(a, 0.75, 1, 1.5);
    const h = dial(b, 0.2, 0.42, 0.8);
    m.add(rock, latheY([[0.34 * s, -0.04], [0.28 * s, 0.06], [0.16 * s, h * 0.6], [0.2 * s, h]], 12));
    const lie = { at: /** @type {V3} */ ([0.04 * s, h + 0.27 * s, 0]), turn: /** @type {V3} */ ([0, 0, 1.18]), size: s };
    m.add(shell, latheY([[0.05, -0.46], [0.13, -0.3], [0.27, -0.06], [0.3, 0.04], [0.21, 0.1], [0.225, 0.15], [0.15, 0.22], [0.16, 0.26], [0.09, 0.33], [0.095, 0.36], [0.001, 0.52]], 16), lie);
    // Knobs along its shoulder, and the mouth it is blown by.
    for (let k = 0; k < 8; k++) m.add(bone, new THREE.ConeGeometry(0.05, 0.14, 6).rotateZ(-PI / 2 + 0.5).translate(0.31, 0.06, 0).rotateY((k * PI) / 4), lie);
    m.add(blush, plate([[0.24, 0.26], [0.3, 0.02], [0.16, -0.3], [0, -0.36], [-0.05, -0.06], [0.06, 0.2]], 0.06, 0.02), { at: [0.27 * s, h + 0.24 * s, -0.04], turn: [0, 0.35, 0.2], size: s });
    m.add(brass, hoop(0.16, 14), { at: [-0.46 * s, h + 0.46 * s, 0], turn: [0, 0, 1.18], size: 0.07 * s });
  },
  pearl(m, a, b) {
    const r = dial(a, 0.18, 0.28, 0.46);
    const open = dial(b, 0.5, 0.95, 1.35);
    m.add(rock, latheY([[r * 1.9, -0.04], [r * 1.7, 0.1], [r * 1.1, 0.16], [0.001, 0.16]], 14));
    for (const s of [0, 1]) {
      const tilt = s ? open : 0;
      const place = (/** @type {THREE.BufferGeometry} */ g) => g.translate(r * 1.5, 0, 0).rotateZ(tilt).translate(-r * 1.5, 0.22 + r * 0.32, 0);
      // The two halves of the shell, hinged behind.
      m.add(shell, place(new THREE.SphereGeometry(r * 1.6, 20, 7, 0, PI * 2, 0, PI / 2).scale(1, s ? 0.42 : -0.42, 1.05)));
      for (let k = 0; k < 11; k++) {
        const t = (k / 10 - 0.5) * 2.5;
        m.add(trim, place(new THREE.SphereGeometry(0.07 * (r / 0.28), 7, 5).translate(Math.cos(t) * r * 1.56, s ? 0.015 : -0.015, Math.sin(t) * r * 1.62)));
      }
      m.add(blush, place(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.02, 20).translate(0, s ? 0.02 : -0.02, 0)));
    }
    m.add(pearl, ball(20, 14), { at: [r * 0.25, 0.24 + r * 1.2, 0], size: r * 0.86 });
    m.light([r * 0.25, 0.24 + r * 1.2, 0], r * 1.5);
  },
  glowstalk(m, a, b) {
    const r = dial(a, 0.16, 0.24, 0.38);
    const h = dial(b, 1, 1.6, 2.6);
    /** @type {V3} */
    const top = [0.12, h, 0];
    m.add(rock, ball(10, 7), { at: [0, 0, 0], size: [0.24, 0.12, 0.24] });
    m.add(violet, taper([[0, 0, 0], [-0.07, h * 0.35, 0.04], [0.05, h * 0.7, -0.03], top], 0.085, 0.045, 12));
    m.add(paint, latheY([[r * 0.3, -r * 1.1], [r * 0.9, -r * 0.7], [r * 1.12, -r * 0.35]], 14), { at: top });
    m.add("glow", ball(14, 10), { at: top, size: r });
    m.add(paint, latheY([[r * 0.8, r * 0.62], [r * 0.4, r * 0.98], [0.001, r * 1.35]], 12), { at: top });
    for (let k = 0; k < 5; k++) m.add(pink, taper([[top[0] + Math.cos(k * 1.26) * r * 0.8, h - r * 0.7, Math.sin(k * 1.26) * r * 0.8], [top[0] + Math.cos(k * 1.26) * r * 1.4, h - r * 1.5, Math.sin(k * 1.26) * r * 1.4], [top[0] + Math.cos(k * 1.26) * r * 1.2, h - r * 2.3, Math.sin(k * 1.26) * r * 1.2]], 0.024, 0.008, 6));
    m.light(top, r * 2.3);
  },
  currentwheel(m, a, b) {
    const r = dial(a, 0.5, 0.75, 1.1);
    const w = dial(b, 0.16, 0.26, 0.45);
    const n = 9;
    m.add(iron, pole([-0.1, 0, 0], [w + 0.22, 0, 0], 0.06));
    m.add(brass, ball(10, 8), { at: [w + 0.24, 0, 0], size: [0.07, 0.11, 0.11] });
    for (const x of [0.1, 0.1 + w]) m.add(paint, hoop(0.05, 24).rotateZ(PI / 2), { at: [x, 0, 0], size: r * 0.72 });
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * PI) / n;
      for (const x of [0.1, 0.1 + w]) m.add(iron, brick(0.03, r * 0.72, 0.04, 0.008).translate(0, r * 0.36, 0).rotateX(q), { at: [x, 0, 0] });
      // Scoops like half shells, all the same way round.
      m.add(shell, new THREE.SphereGeometry(1, 10, 5, 0, PI * 2, 0, PI / 2).rotateX(PI / 2).scale(w * 0.62, r * 0.27, r * 0.2).translate(0.1 + w / 2, r * 0.84, 0).rotateX(q));
    }
  },
  tidemill(m, a, b) {
    const r = dial(a, 0.42, 0.62, 0.95);
    const h = dial(b, 0.8, 1.25, 2);
    m.add(rock, latheY([[0.36, -0.05], [0.34, 0.08], [0.16, 0.16], [0.13, 0.2]], 14));
    m.add(paint, latheY([[0.13, 0.12], [0.1, h * 0.6], [0.085, h]], 14));
    m.add(paint, new THREE.SphereGeometry(1, 16, 10).scale(0.4, 0.15, 0.15), { at: [-0.02, h, 0] });
    m.add(trim, plate([[0.02, 0], [0.02, 0.3], [-0.02, 0.3], [-0.02, 0]], 0.2, 0.01), { at: [-0.4, h, 0] });
    // Broad blades: water is heavier than wind.
    m.add(brass, ball(12, 8), { at: [0.38, h, 0], size: [0.14, 0.12, 0.12] });
    for (let k = 0; k < 3; k++) {
      const s = new THREE.Shape([[-0.07, 0.06], [-0.17, r * 0.4], [-0.13, r * 0.8], [0, r], [0.09, r * 0.8], [0.08, r * 0.3], [0.05, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)));
      m.add(white, new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).rotateY(PI / 2 + 0.5).rotateX((k * 2 * PI) / 3 + 0.3), { at: [0.37, h, 0] });
    }
    m.add("glow", hoop(0.08, 14), { at: [0, h * 0.62, 0], size: 0.105 });
    for (const s of [1, -1]) m.add(iron, tube([[0, 0.16, s * 0.1], [-0.2, 0.05, s * 0.3], [-0.42, 0.02, s * 0.34]], 0.024, 8));
  },
  sonar(m, a, b) {
    const r = dial(a, 0.26, 0.4, 0.66);
    const tilt = dial(b, -0.5, 0.35, 1.1);
    const h = 0.72;
    m.add(iron, latheY([[0.26, -0.04], [0.24, 0.06], [0.1, 0.12], [0.075, h]], 14));
    const lie = { at: /** @type {V3} */ ([0.03, h + 0.06, 0]), turn: /** @type {V3} */ ([0, 0, tilt]) };
    // An ear: a horn that widens to its lip, ribbed inside.
    m.add(white, latheY([[0.06, -0.24], [0.1, -0.1], [r * 0.5, 0.04], [r * 0.85, 0.12], [r, 0.26], [r * 0.94, 0.26], [r * 0.76, 0.15], [r * 0.4, 0.07], [0.001, 0.04]], 20).rotateZ(-PI / 2), lie);
    for (const [q, x] of [[0.45, 0.095], [0.7, 0.155], [0.9, 0.24]]) m.add(iron, hoop(0.03, 20).rotateZ(PI / 2).scale(1, r * q, r * q).translate(x, 0, 0), lie);
    m.add("glow", ball(10, 8).scale(0.06, 0.06, 0.06).translate(0.36, 0, 0), lie);
    m.add(iron, pole([0.05, 0, 0], [0.34, 0, 0], 0.018), lie);
    for (const s of [1, -1]) m.add(iron, brick(0.1, 0.24, 0.05, 0.012), { at: [0.02, h + 0.02, s * 0.12] });
  },

  // ---- Details.
  kelp(m, a, b) {
    const n = Math.round(dial(a, 1, 3, 5));
    const h = dial(b, 1.1, 2.1, 3.8);
    m.add(rock, ball(8, 5), { size: [0.2, 0.07, 0.17] });
    for (let k = 0; k < n; k++) {
      const [x, z] = [Math.cos(k * 2.4) * 0.12 * Math.min(1, k), Math.sin(k * 2.4) * 0.12 * Math.min(1, k)];
      const l = h * (1 - 0.2 * k * (k % 2 ? 1 : 0.7));
      if (l < 0.4) continue;
      const at = (/** @type {number} */ u) => /** @type {V3} */ ([x + 0.1 * Math.sin(u * 5 + k * 2) + 0.12 * u, l * u, z + 0.1 * Math.cos(u * 4 + k)]);
      m.add(weed, taper([at(0), at(0.35), at(0.7), at(1)], 0.034, 0.014, 9));
      const leaves = Math.max(4, Math.round(l * 3.6));
      for (let i = 1; i <= leaves; i++) {
        const p = at(i / leaves);
        const t = i * 2.4 + k;
        const s = 0.34 * (1 - 0.4 * (i / leaves));
        m.add(i % 3 ? weed : weedPale, new THREE.SphereGeometry(1, 6, 4).scale(s * 0.55, 0.014, 0.055).translate(s * 0.55, 0, 0).rotateZ(0.7).rotateY(t), { at: p });
        if (i % 2) m.add(weedPale, ball(5, 4), { at: [p[0] + Math.cos(t) * 0.035, p[1], p[2] - Math.sin(t) * 0.035], size: 0.032 });
      }
    }
  },
  coralbush(m, a, b) {
    const w = dial(a, 0.7, 1, 1.6);
    const h = dial(b, 0.7, 1, 1.7);
    m.add(rock, ball(9, 6), { size: [0.27 * w, 0.09, 0.24 * w] });
    /** @param {V3} from @param {number} turn @param {number} lean @param {number} l @param {number} r @param {number} left */
    const grow = (from, turn, lean, l, r, left) => {
      const to = /** @type {V3} */ ([from[0] + Math.cos(turn) * Math.sin(lean) * l * w, from[1] + Math.cos(lean) * l * h, from[2] + Math.sin(turn) * Math.sin(lean) * l * w]);
      m.add(paint, pole(from, to, r, r * 0.76));
      if (!left) return void m.add(blush, ball(6, 5), { at: to, size: r * 1.05 });
      m.add(paint, ball(6, 5), { at: to, size: r * 0.8 });
      for (const s of [-1, 1]) grow(to, turn + s * 0.9, lean + 0.14 * s + 0.04, l * 0.74, r * 0.76, left - 1);
    };
    for (let k = 0; k < 4; k++) grow([Math.cos(k * 1.57) * 0.08 * w, 0.03, Math.sin(k * 1.57) * 0.08 * w], k * 1.57 + 0.4, 0.5, 0.3, 0.062, 2);
  },
  seafan(m, a, b) {
    const w = dial(a, 0.65, 1, 1.6);
    const h = dial(b, 0.7, 1, 1.6);
    m.add(rock, ball(8, 5), { size: [0.16, 0.07, 0.18] });
    /** @param {number} y @param {number} z @param {number} lean @param {number} l @param {number} r @param {number} left */
    const grow = (y, z, lean, l, r, left) => {
      const [y2, z2] = [y + Math.cos(lean) * l * h, z + Math.sin(lean) * l * w];
      m.add(trim, pole([0.012 * (left % 2), y, z], [0.012 * ((left + 1) % 2), y2, z2], r, r * 0.72));
      if (left) for (const s of left === 3 ? [-1.25, -0.45, 0.4, 1.2] : [-0.9, 0.15, 0.95]) grow(y2, z2, lean * 0.85 + s * 0.44, l * 0.74, r * 0.7, left - 1);
    };
    grow(0, 0, 0, 0.32, 0.042, 3);
  },
  anemone(m, a, b) {
    const s = dial(a, 0.75, 1, 1.5);
    const h = dial(b, 0.7, 1, 1.6);
    for (const [x, z, r, c, t] of /** @type {[number, number, number, import("../build/finish.js").Coat, import("../build/finish.js").Coat][]} */ ([[0, -0.14, 0.2, paint, blush], [0.18, 0.2, 0.15, violet, pink], [-0.14, 0.26, 0.12, trim, bone]])) {
      const q = r * s;
      const top = q * 1.25 * h;
      m.add(c, latheY([[q * 0.95, 0], [q * 0.7, top * 0.35], [q * 0.72, top * 0.75], [q * 0.9, top], [q * 0.5, top * 0.92], [0.001, top * 0.86]], 12), { at: [x * s, 0, z * s] });
      for (let k = 0; k < 11; k++) {
        const u = (k * 2 * PI) / 11;
        const out = q * (k % 2 ? 1.35 : 0.95);
        m.add(t, taper([[x * s + Math.cos(u) * q * 0.75, top * 0.95, z * s + Math.sin(u) * q * 0.75], [x * s + Math.cos(u) * out, top + q * 0.5, z * s + Math.sin(u) * out], [x * s + Math.cos(u) * out * 1.12, top + q * (k % 2 ? 0.72 : 1.02), z * s + Math.sin(u) * out * 1.12]], 0.03 * s, 0.018 * s, 4));
      }
    }
  },
  glowpod(m, a, b) {
    const r = dial(a, 0.08, 0.13, 0.22);
    const l = dial(b, 0.14, 0.24, 0.5);
    m.add(violet, taper([[-0.04, 0.2, 0], [l * 0.6, 0.27, 0], [l, r * 1.05, 0]], 0.035, 0.022, 8));
    m.add(paint, latheY([[0.001, r * 1.25], [r * 0.55, r * 1.1], [r * 0.98, r * 0.42]], 12), { at: [l, 0, 0] });
    m.add("glow", ball(12, 9), { at: [l, 0, 0], size: [r * 0.9, r * 1.05, r * 0.9] });
    for (let k = 0; k < 4; k++) m.add(pink, pole([l + Math.cos(k * 1.57) * r * 0.45, -r * 0.8, Math.sin(k * 1.57) * r * 0.45], [l + Math.cos(k * 1.57) * r * 0.75, -r * 2, Math.sin(k * 1.57) * r * 0.75], 0.014, 0.006));
    m.light([l, 0, 0], r * 1.7);
  },
  glowlamp(m, a, b) {
    const r = dial(a, 0.12, 0.17, 0.28);
    const h = dial(b, 0.8, 1.3, 2.2);
    m.add(iron, latheY([[0.15, -0.04], [0.14, 0.05], [0.055, 0.12], [0.04, h * 0.9], [0.07, h * 0.94]], 12));
    m.add(brass, latheY([[r * 0.5, 0], [r * 0.8, 0.03], [r * 0.8, 0.06]], 14), { at: [0, h * 0.94, 0] });
    m.add("glow", ball(14, 10), { at: [0, h * 0.94 + r, 0], size: r });
    m.add(paint, latheY([[r * 1.22, r * 1.2], [r * 1.05, r * 1.75], [r * 0.5, r * 2.2], [0.001, r * 2.36]], 14), { at: [0, h * 0.94, 0] });
    for (let k = 0; k < 3; k++) m.add(iron, pole([Math.cos(k * 2.09) * r * 0.75, h * 0.96, Math.sin(k * 2.09) * r * 0.75], [Math.cos(k * 2.09) * r * 1.05, h * 0.94 + r * 1.3, Math.sin(k * 2.09) * r * 1.05], 0.013));
    m.light([0, h * 0.94 + r, 0], r * 1.9);
  },
  bubbler(m, a, b) {
    const r = dial(a, 0.09, 0.14, 0.25);
    const h = dial(b, 0.35, 0.65, 1.3);
    m.add(paint, latheY([[r * 1.7, -0.14], [r * 1.5, 0.04], [r * 1.05, 0.1], [r, h * 0.7], [r * 1.3, h * 0.92], [r * 1.25, h], [r * 0.85, h], [r * 0.75, h * 0.8]], 14));
    m.add(night, latheY([[r * 0.8, 0], [0.001, 0]], 12), { at: [0, h * 0.86, 0] });
    for (let k = 0; k < 7; k++) m.add(white, ball(8, 6), { at: [r * 0.55 * Math.sin(k * 2.3), h + 0.05 + 0.1 * k, r * 0.55 * Math.cos(k * 1.9)], size: r * (0.2 + 0.11 * ((k * 5) % 4)) });
  },
  floats(m, a, b) {
    const n = Math.round(dial(a, 2, 3, 6));
    const h = dial(b, 0.45, 0.8, 1.5);
    m.add(paint, latheY([[0.1, -0.12], [0.09, 0.03], [0.03, 0.06]], 10));
    for (let k = 0; k < n; k++) {
      const q = (k * 2 * PI) / n + 0.5;
      const l = h * (1 - 0.16 * (k % 3));
      const to = /** @type {V3} */ ([Math.cos(q) * 0.17, l, Math.sin(q) * 0.17]);
      m.add(cord, tube([[0, 0.02, 0], [to[0] * 0.8, l * 0.5, to[2] * 0.5], to], 0.012, 8));
      m.add([paint, trim, blush][k % 3], ball(12, 9), { at: [to[0], l + 0.09, to[2]], size: [0.1, 0.115, 0.1] });
      m.add(cord, hoop(0.09, 12), { at: [to[0], l + 0.09, to[2]], size: 0.1 });
    }
  },
};
