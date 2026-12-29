// @ts-check
// How each fitting of a vehicle is drawn (src/core/vehicle/vehicle-parts.js), by code out of simple solids at size 1,
// with two dials to draw it out by; those a ship has too are the ship's. What goes on beside a body has its origin at
// the hub with z outward; what stands has it at its foot with y up; what looks ahead has x that way. Whatever turns,
// rows or sways is a bit of its own (`Maker.moving`).

import * as THREE from "three";
import { vehiclePart } from "../../core/vehicle/vehicle-parts.js";
import { Maker, ball, band, bar, block, dial, hoop, latheX, latheY, loft, post, taper, tube } from "../build/maker.js";
import { partMesh } from "../space/ship-part-meshes.js";
import { DEEP_PARTS } from "./deep-part-meshes.js";
import { BRASS, CLOTH, DARKWOOD, HIDE, LEATHER, PI, ROPE, TRIMMED, WOOD, across, blades, rim, rod, shank, stuff } from "./part-stuffs.js";

/** @typedef {import("../build/maker.js").V3} V3 */
/** @typedef {import("../build/maker.js").PartMesh} PartMesh */

/**
 * A sheet with some thickness, bellied by the wind: `at` gives each point for u and v of 0..1.
 * @param {(u: number, v: number) => V3} at @param {number} [nu] @param {number} [nv] @param {V3} [thick] which way its two faces part
 */
function sheet(at, nu = 14, nv = 14, thick = [0.012, 0, 0]) {
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const index = [];
  const row = nv + 1;
  for (const s of [1, -1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) position.push(...at(i / nu, j / nv).map((v, k) => v + s * thick[k]));
  const back = (nu + 1) * row;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row + 1, a, a + row + 1, a + row);
      index.push(back + a, back + a + row + 1, back + a + 1, back + a, back + a + row, back + a + row + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Wound whichever way: the faces must look out from between them.
  const n = g.getAttribute("normal");
  const c = Math.floor(nu / 2) * row + Math.floor(nv / 2);
  if (n.getX(c) * thick[0] + n.getY(c) * thick[1] + n.getZ(c) * thick[2] < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.setIndex(index);
    g.computeVertexNormals();
  }
  return g;
}

/** A mast with its foot. @param {Maker} m @param {number} h @param {number} [r] @param {number} [x] */
function mast(m, h, r = 0.045, x = 0) {
  m.add(DARKWOOD, latheY([[r * 1.5, -0.15], [r * 1.5, 0.06], [r * 1.15, 0.1], [r, h * 0.6], [r * 0.6, h], [0.001, h + 0.02]], 14), { at: [x, 0, 0] });
  m.add(ROPE, hoop(0.3, 16), { at: [x, 0.09, 0], size: r * 1.3 });
}

/** One gore of a balloon: a strip of a turned shape, bellied between its two seams. @param {THREE.Vector3[]} line radius in x, height in y, from the foot up @param {number} from @param {number} wide @param {number} puff */
function gore(line, from, wide, puff) {
  const across = 6;
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const index = [];
  line.forEach((p, i) => {
    for (let j = 0; j <= across; j++) {
      const a = from + (wide * j) / across;
      const q = p.x * (1 + puff * Math.sin((PI * j) / across) * Math.sin((PI * i) / (line.length - 1)));
      position.push(Math.cos(a) * q, p.y, Math.sin(a) * q);
      if (!i || !j) continue;
      const v = i * (across + 1) + j;
      index.push(v, v - across - 1, v - 1, v - 1, v - across - 1, v - across - 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
const PARTS = {
  // ---- On land: the hub at the origin, the ground at -box[1].
  sledge(m, a, b) {
    const l = dial(a, 0.6, 0.9, 1.35);
    const h = dial(b, 0.2, 0.36, 0.36);
    m.add(WOOD, tube([[-l, -0.33, 0], [-l * 0.4, -0.33, 0], [l * 0.5, -0.33, 0], [l * 0.85, -0.27, 0], [l * 1.02, -0.1, 0], [l * 0.98, 0.06, 0]], 0.045, 36), { size: [1, 1, 1.5] });
    m.add("steel", block(l * 1.5, 0.02, 0.1), { at: [-l * 0.18, -0.352, 0] });
    for (const x of [-0.6, 0, 0.6]) {
      m.add(DARKWOOD, rod([x * l, -0.32, 0], [x * l * 0.9, h - 0.1, -0.2], 0.04));
      m.add(ROPE, hoop(0.35, 14), { at: [x * l, -0.27, 0], size: 0.05 });
    }
  },
  cartwheel(m, a, b) {
    const n = Math.round(dial(a, 5, 9, 14));
    const w = dial(b, 0.03, 0.05, 0.11);
    m.add(DARKWOOD, across(-0.2, 0.05, 0.05));
    m.moving("roll", [0, 0, 0], [0, 0, 1], (q) => {
      q.add(WOOD, rim(0.48, 0.385, w));
      q.add("steel", rim(0.5, 0.475, w * 0.92));
      q.add("main", latheY([[0.001, -w * 2.2], [0.09, -w * 2.2], [0.115, -w], [0.115, w], [0.085, w * 2.2], [0.06, w * 2.9], [0.001, w * 2.9]], 20).rotateX(PI / 2));
      for (let k = 0; k < n; k++) q.add("main", new THREE.CylinderGeometry(0.022, 0.032, 0.32, 8).translate(0, 0.25, 0).rotateZ((k * 2 * PI) / n));
    });
  },
  ironwheel(m, a, b) {
    const n = Math.round(dial(a, 8, 18, 28));
    const w = dial(b, 0.07, 0.12, 0.2);
    m.add("steel", across(-0.25, 0.02, 0.06));
    m.moving("roll", [0, 0, 0], [0, 0, 1], (q) => {
      q.add("dark", rim(0.485, 0.44, w));
      for (let k = 0; k < n; k++) for (const s of [1, -1]) q.add("steel", new THREE.BoxGeometry(0.03, 0.025, w * 1.05).rotateY(s * 0.45).translate(0, 0.488, s * w * 0.46).rotateZ(((k + (s > 0 ? 0 : 0.5)) * 2 * PI) / n));
      q.add("second", latheY([[0.001, -w * 1.1], [0.13, -w * 1.1], [0.15, -w * 0.5], [0.15, w * 0.6], [0.1, w * 1.25], [0.001, w * 1.3]], 22).rotateX(PI / 2));
      for (let k = 0; k < 10; k++) q.add("second", rod([0.12 * Math.cos((k * PI) / 5), 0.12 * Math.sin((k * PI) / 5), (k % 2 ? 1 : -1) * w * 0.55], [0.45 * Math.cos((k * PI) / 5 + 0.12), 0.45 * Math.sin((k * PI) / 5 + 0.12), (k % 2 ? 1 : -1) * w * 0.5], 0.022, 8));
    });
  },
  tyre(m, a, b) {
    const hub = dial(a, 0.2, 0.3, 0.38);
    const w = dial(b, 0.08, 0.12, 0.2);
    m.add("steel", across(-0.25, 0, 0.05));
    m.moving("roll", [0, 0, 0], [0, 0, 1], (q) => {
      /** @type {[number, number][]} */
      const line = [];
      for (let k = 0; k <= 20; k++) {
        const u = (k / 20) * 2 * PI;
        const r = (0.5 - hub) / 2;
        line.push([hub + r + Math.sign(Math.cos(u)) * Math.abs(Math.cos(u)) ** 0.7 * r, Math.sign(Math.sin(u)) * Math.abs(Math.sin(u)) ** 0.7 * w]);
      }
      q.add("rubber", latheY(line, 44).rotateX(PI / 2));
      for (let k = 0; k < 24; k++) q.add("rubber", new THREE.BoxGeometry(0.035, 0.02, w * 1.3).rotateY(k % 2 ? 0.3 : -0.3).translate(0, 0.496, 0).rotateZ((k * PI) / 12));
      q.add("steel", latheY([[0.001, -w * 0.5], [hub * 1.02, -w * 0.5], [hub * 1.02, w * 0.72], [hub * 0.9, w * 0.72], [hub * 0.84, w * 0.3], [0.001, w * 0.3]], 32).rotateX(PI / 2));
      for (let k = 0; k < 6; k++) q.add("main", block(hub * 0.86, 0.05, hub * 0.34).rotateX(PI / 2).translate(hub * 0.48, 0, w * 0.42).rotateZ((k * PI) / 3));
      q.add("second", latheY([[0.001, 0], [hub * 0.3, 0], [hub * 0.28, 0.05], [0.001, 0.07]], 20).rotateX(PI / 2), { at: [0, 0, w * 0.45] });
    });
  },
  track(m, a, b) {
    const l = dial(a, 0.8, 1.15, 1.7);
    const w = dial(b, 0.12, 0.19, 0.32);
    const r = 0.36;
    m.add("main", block(l * 1.7, 0.3, w * 1.1), { at: [0, 0.05, -0.12] });
    m.add("main", block(l * 2.35, 0.05, w * 2.3), { at: [0, 0.47, 0.02] });
    for (const x of [-0.7, 0.7]) m.add("dark", block(0.16, 0.24, 0.3), { at: [x * l, 0.08, -0.26] });
    // The belt: links along a stretched ring, each a little plate.
    const round = 2 * PI * r + 4 * (l - r * 0.4);
    const half = l - r * 0.4;
    const n = Math.round(round / 0.115);
    const place = (/** @type {number} */ s) => {
      let d = ((s % round) + round) % round;
      if (d < 2 * half) return { x: -half + d, y: r, t: 0 };
      d -= 2 * half;
      if (d < PI * r) return { x: half + Math.sin(d / r) * r, y: Math.cos(d / r) * r, t: -d / r };
      d -= PI * r;
      if (d < 2 * half) return { x: half - d, y: -r, t: PI };
      d -= 2 * half;
      return { x: -half - Math.sin(d / r) * r, y: -Math.cos(d / r) * r, t: PI - d / r };
    };
    m.moving("belt", [0, 0, 0], [0, 0, 1], (q) => {
      for (let k = 0; k < n; k++) {
        const p = place((k * round) / n);
        q.add("dark", new THREE.BoxGeometry(0.106, 0.045, w * 2), { at: [p.x, p.y, 0.02], turn: [0, 0, p.t] });
        q.add("steel", new THREE.BoxGeometry(0.03, 0.035, w * 2.02), { at: [p.x - Math.sin(p.t) * 0.036, p.y + Math.cos(p.t) * 0.036, 0.02], turn: [0, 0, p.t] });
      }
    }, 1, { belt: { links: n, pitch: round / n, place } });
    const wheels = Math.max(3, Math.round(l * 4.2));
    for (let k = 0; k < wheels; k++) {
      const x = (k / (wheels - 1) - 0.5) * 2 * half;
      const end = k === 0 || k === wheels - 1;
      const q = end ? 0.33 : 0.21;
      m.moving("roll", [x, end ? 0 : -r + 0.03 + q, 0.02], [0, 0, 1], (s) => {
        s.add("main", latheY([[0.001, -w * 0.8], [q, -w * 0.8], [q, w * 0.8], [q * 0.8, w * 0.82], [q * 0.7, w * 0.6], [0.001, w * 0.6]], 24).rotateX(PI / 2));
        s.add("second", latheY([[0.001, 0], [q * 0.35, 0], [q * 0.3, w * 0.35], [0.001, w * 0.36]], 16).rotateX(PI / 2), { at: [0, 0, w * 0.55] });
        for (let i = 0; i < 5; i++) s.add("steel", ball(8, 6), { at: [Math.cos(i * 1.2566) * q * 0.55, Math.sin(i * 1.2566) * q * 0.55, w * 0.62], size: 0.024 });
      }, 0.5 / (q + 0.015));
    }
  },
  leg(m, a, b) {
    const out = dial(a, 0.18, 0.32, 0.6);
    const r = dial(b, 0.07, 0.1, 0.15);
    /** @type {V3} */
    const knee = [-0.32, 0.2, out];
    /** @type {V3} */
    const ankle = [0.04, -0.78, out + 0.05];
    const rest = { knee, ankle, sole: 0.17 };
    /** @type {V3} */
    const shin = [ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]];
    // The hip's housing keeps still, and the thigh turns in it.
    m.add("second", latheY([[0.001, -0.13], [r * 1.5, -0.13], [r * 1.9, -0.08], [r * 1.9, 0.05], [r * 1.65, 0.08], [0.001, 0.08]], 32).rotateX(PI / 2));
    m.bone([0, 0, 0], { role: "thigh", rest }, (q) => {
      q.add("steel", ball(24, 16), { size: r * 1.35 });
      q.add("main", shank([0, 0, 0], knee, [[0.1, 1.05], [0.2, 1.3], [0.55, 1.22], [0.86, 0.98], [0.92, 0.8]], r));
      q.add("steel", ball(24, 16), { at: knee, size: r * 1.12 });
      q.add("second", latheY([[0.001, -r * 1.25], [r * 0.62, -r * 1.25], [r * 0.7, -r * 1.1], [r * 0.7, r * 1.1], [r * 0.62, r * 1.25], [0.001, r * 1.25]], 22).rotateX(PI / 2), { at: knee });
    });
    m.bone(knee, { role: "shin", rest }, (q) => {
      q.add("main", shank([0, 0, 0], shin, [[0.07, 0.8], [0.12, 1.02], [0.3, 1.1], [0.62, 0.82], [0.9, 0.6], [0.94, 0.5]], r));
      q.add("second", shank([0, 0, 0], shin, [[0.66, 0.79], [0.665, 0.86], [0.725, 0.81], [0.73, 0.72]], r));
      q.add("steel", ball(20, 14), { at: shin, size: r * 0.72 });
    });
    // A ram along the back of the knee.
    /** @type {{ rest: typeof rest, from: V3, to: V3 }} */
    const ram = { rest, from: [knee[0] * 0.35 + 0.04, knee[1] * 0.35 - r * 1.15, out * 0.35], to: [knee[0] + shin[0] * 0.42 + r * 0.78, knee[1] + shin[1] * 0.42, knee[2] + shin[2] * 0.42] };
    const span = /** @type {V3} */ (ram.to.map((v, i) => v - ram.from[i]));
    m.bone(ram.from, { role: "sleeve", ...ram }, (q) => {
      q.add("dark", ball(14, 10), { size: r * 0.42 });
      q.add("dark", shank([0, 0, 0], span, [[0.05, 0.34], [0.66, 0.34], [0.68, 0.24]], r));
    });
    m.bone(ram.to, { role: "piston", ...ram }, (q) => {
      q.add("dark", ball(14, 10), { size: r * 0.42 });
      q.add("steel", shank([0, 0, 0], /** @type {V3} */ (span.map((v) => -v)), [[0.05, 0.17], [1.02, 0.17]], r));
    });
    m.bone(ankle, { role: "foot", rest }, (q) => {
      q.add("dark", latheY([[0.001, -0.09], [r * 0.95, -0.09], [r * 0.9, -0.05], [r * 0.55, 0], [0.001, 0.02]], 22));
      for (const [x, z] of [[0.24, 0.11], [0.24, -0.11], [-0.2, 0]]) {
        q.add("dark", taper([[0, -0.05, 0], [x * 0.5, -0.045, z * 0.6], [x * 0.92, -0.12, z * 0.96], [x, -0.14, z]], r * 0.55, r * 0.34, 14));
        q.add("second", ball(14, 10), { at: [x, -0.145, z], size: [r * 0.42, 0.025, r * 0.42] });
      }
    });
  },

  // ---- At sea.
  oars(m, a, b) {
    const n = Math.round(dial(a, 2, 3, 5));
    const l = dial(b, 0.8, 1.15, 1.6);
    m.add(DARKWOOD, block(n * 0.44, 0.07, 0.1), { at: [0, 0, 0] });
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.42;
      for (const s of [-0.045, 0.045]) m.add(WOOD, post(0.8, 8), { at: [x + s, 0.02, 0], size: [0.014, 0.1, 0.014] });
      m.moving("row", [x, 0.07, 0], [0, 1, 0], (q) => {
        q.add(WOOD, rod([0, 0.15, -0.36], [0, -0.36 * l, l * 0.8], 0.021, 8));
        q.add("main", loft([[0, 0.12, 0.5, 0.5, 2.4, 0], [0.4, 0.5, 0.5, 0.5, 2.6, 0], [1, 0.42, 0.5, 0.5, 2.6, 0]], [0.36, 0.025, 0.15], [0.1, 0.5], [0.12, 0.6]).rotateZ(-PI / 2).rotateY(PI / 2).rotateX(-1.12), { at: [0, -0.36 * l - 0.07, l * 0.8 + 0.13] });
      });
    }
  },
  paddlewheel(m, a, b) {
    const n = Math.round(dial(a, 6, 10, 16));
    const w = dial(b, 0.1, 0.17, 0.3);
    m.add("steel", across(-0.4, w + 0.06, 0.05));
    // A box over the top half, open below.
    m.add("main", new THREE.CylinderGeometry(0.68, 0.68, w * 2 + 0.1, 32, 1, false, -PI / 2, PI).rotateX(-PI / 2), { at: [0, 0.03, 0.02] });
    m.add("second", new THREE.TorusGeometry(0.68, 0.03, 8, 32, PI), { at: [0, 0.03, w + 0.075] });
    for (let k = 1; k < 6; k++) m.add("second", block(0.44, 0.03, 0.02), { at: [Math.cos((k * PI) / 6) * 0.4, 0.03 + Math.sin((k * PI) / 6) * 0.4, w + 0.075], turn: [0, 0, (k * PI) / 6] });
    m.moving("spin", [0, 0, 0], [0, 0, 1], (q) => {
      for (const z of [-w * 0.8, w * 0.8]) {
        q.add("steel", rim(0.5, 0.465, 0.014), { at: [0, 0, z] });
        for (let k = 0; k < n; k++) q.add("steel", new THREE.BoxGeometry(0.6, 0.026, 0.016).translate(0.3, 0, z).rotateZ((k * 2 * PI) / n));
      }
      for (let k = 0; k < n; k++) q.add("second", new THREE.BoxGeometry(0.17, 0.026, w * 1.75).translate(0.53, 0, 0).rotateZ((k * 2 * PI) / n));
      q.add("steel", latheY([[0.001, -w], [0.1, -w], [0.1, w], [0.001, w]], 18).rotateX(PI / 2));
    }, 0.45);
  },
  screw(m, a, b) {
    const n = Math.round(dial(a, 2, 4, 6));
    const r = dial(b, 0.26, 0.38, 0.55);
    m.add("steel", latheX([[-0.26, 0.05], [-0.1, 0.07], [0.5, 0.07], [0.72, 0.1], [0.74, 0.001]], 16));
    m.moving("spin", [-0.24, 0, 0], [1, 0, 0], (q) => {
      q.add(BRASS, latheX([[-0.15, 0.001], [-0.12, 0.045], [-0.02, 0.085], [0.07, 0.085], [0.08, 0.001]], 20));
      blades(q, BRASS, n, r, r * 0.8, 0.75, 0.035);
    }, 2.4);
  },
  waterjet(m, a, b) {
    const l = dial(a, 0.4, 0.6, 1);
    const r = dial(b, 0.18, 0.25, 0.36);
    m.add("main", latheX([[-l * 0.55, r * 0.9], [-l * 0.3, r * 1.15], [l * 0.3, r * 1.1], [l * 0.75, r * 0.6], [l * 0.8, 0.001]]));
    m.add("steel", latheX([[-l * 0.95, r * 0.66], [-l * 0.7, r * 0.72], [-l * 0.5, r * 0.92], [-l * 0.48, r * 0.7], [-l * 0.92, r * 0.56]]));
    m.add("dark", latheX([[-l * 0.7, 0.001], [-l * 0.71, r * 0.66]], 24));
    m.add("second", band(0.08), { at: [-l * 0.3, 0, 0], size: r * 1.13 });
    for (const s of [1, -1]) m.add("steel", block(l * 0.5, 0.035, 0.05), { at: [-l * 0.6, s * r * 1.05, 0] });
    m.moving("spin", [-l * 0.68, 0, 0], [1, 0, 0], (q) => blades(q, "steel", 5, r * 0.62, r * 0.36, 0.6, 0.02), 3);
  },
  outrigger(m, a, b) {
    const l = dial(a, 0.85, 1.2, 1.7);
    const z = dial(b, 0.75, 1.15, 1.7);
    m.add("main", loft([[0, 0.05, 0.1, 0.05, 2, 0.4], [0.2, 0.42, 0.42, 0.42, 2, 0.05], [0.8, 0.42, 0.42, 0.42, 2, 0.05], [1, 0.05, 0.1, 0.05, 2, 0.6]], [l * 2, 0.24, 0.24], [0.05, 0.8], [0.05, 0.8]), { at: [0, -0.3, z] });
    for (const x of [-0.5, 0.5]) {
      m.add(WOOD, tube([[x * l, 0.02, -0.4], [x * l, 0.08, 0.1], [x * l, 0.05, z * 0.6], [x * l, -0.22, z]], 0.035, 24));
      for (const u of [-0.08, 0.96]) m.add(ROPE, new THREE.TorusGeometry(0.045, 0.022, 8, 14), { at: [x * l, u < 0 ? 0.05 : -0.14, u < 0 ? 0 : z - 0.05] });
    }
  },
  keel(m, a, b) {
    const l = dial(a, 0.35, 0.6, 1.1);
    const h = dial(b, 0.3, 0.55, 0.9);
    m.add("main", loft([[0, 0.3, 0.5, 0.5, 3, 0], [0.6, 0.5, 0.5, 0.5, 3, 0], [1, 0.2, 0.42, 0.5, 3, 0]], [l * 2, h, 0.1], [0.06, 0.6], [0.1, 0.8]), { at: [0, -h / 2 + 0.1, 0] });
    m.add("steel", loft([[0, 0.1, 0.1, 0.1, 2, 0], [0.55, 0.5, 0.5, 0.5, 2, 0], [1, 0.3, 0.3, 0.3, 2, 0]], [l * 2.1, 0.17, 0.2], [0.1, 0.8], [0.2, 1]), { at: [0, -h + 0.1, 0] });
  },
  foil(m, a, b) {
    const w = dial(a, 0.45, 0.7, 1.1);
    const h = dial(b, 0.4, 0.65, 1);
    const g = loft([[0, 0.18, 0.5, 0.5, 2, -0.6], [0.5, 0.5, 0.5, 0.5, 2, 0], [1, 0.18, 0.5, 0.5, 2, -0.6]], [w * 2, 0.06, 0.34], [0.04, 0.8], [0.04, 0.8]).rotateY(PI / 2);
    m.add("steel", g, { at: [0, -h, 0] });
    for (const s of [1, -1]) m.add("main", loft([[0, 0.4, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [h * 1.15, 0.05, 0.24], [0.02, 0.2], [0.02, 0.2]).rotateX(PI / 2).rotateZ(PI / 2), { at: [0, -h * 0.46, s * w * 0.34], turn: [s * -0.1, 0, 0] });
  },
  rudder(m, a, b) {
    const l = dial(a, 0.22, 0.38, 0.65);
    const h = dial(b, 0.55, 0.85, 1.3);
    m.moving("sway", [-0.03, 0, 0], [0, 1, 0], (q) => {
      q.add("main", loft([[0, 0.5, 0.5, 0.5, 5, 0], [0.7, 0.5, 0.36, 0.5, 5, 0], [1, 0.5, 0.3, 0.42, 5, 0]], [l, h * 0.75, 0.07], [0.04, 0.3], [0.04, 0.3]), { at: [-l * 0.5, -h * 0.32, 0] });
      q.add(DARKWOOD, rod([0, -h * 0.6, 0], [0, h * 0.42, 0], 0.035));
      q.add(DARKWOOD, rod([-0.02, h * 0.4, 0], [0.48, h * 0.46, 0], 0.026));
    });
    for (const y of [-0.3, 0.05]) m.add("steel", block(0.14, 0.05, 0.12), { at: [0.02, y * h, 0] });
  },
  squaresail(m, a, b) {
    const w = dial(a, 0.55, 0.86, 1.25);
    const h = dial(b, 1.1, 1.75, 2.4);
    mast(m, h * 1.08, 0.05);
    const [lo, hi] = [0.52 * (h / 1.75) ** 0.5, h * 0.96];
    m.moving("sway", [0.05, 0, 0], [0, 1, 0], (q) => {
      q.add(DARKWOOD, taper([[0, hi, -w * 1.06], [0, hi + 0.02, 0], [0, hi, w * 1.06]], 0.03, 0.03, 12));
      const belly = (/** @type {number} */ u, /** @type {number} */ v) => 0.36 * Math.sin(PI * (0.16 + 0.84 * u)) ** 0.8 * (1 - (2 * v - 1) ** 2 * 0.75);
      const at = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {V3} */ ([0.03 + belly(u, v), hi - (hi - lo) * u + 0.12 * u * (1 - (2 * v - 1) ** 2), (v - 0.5) * 2 * w * (1 + 0.05 * u)]);
      q.add(CLOTH, sheet(at, 16, 18));
      // Two broad cloths of the other colour, and the ropes along the foot.
      for (const v of [0.22, 0.62]) q.add(TRIMMED, sheet((s, t) => { const p = at(s, v + 0.16 * t); return [p[0], p[1], p[2]]; }, 16, 4, [0.018, 0, 0]));
      for (const v of [0, 1]) q.add(ROPE, tube([at(1, v), [-0.18, lo * 0.5, (v - 0.5) * 2 * w * 0.9], [-0.3, 0.05, (v - 0.5) * w]], 0.009, 12));
    });
    for (const s of [1, -1]) m.add(ROPE, rod([-0.02, h * 1.02, 0], [-0.42, 0, s * 0.4], 0.009, 6));
  },
  lateen(m, a, b) {
    const l = dial(a, 0.7, 1.05, 1.5);
    const h = dial(b, 1.1, 1.7, 2.3);
    mast(m, h * 0.86, 0.045);
    /** @type {V3} */
    const tack = [l * 0.85, 0.3, 0];
    /** @type {V3} */
    const peak = [-l * 0.72, h * 1.06, 0];
    /** @type {V3} */
    const clew = [-l * 0.86, 0.42, 0];
    m.moving("sway", [0, 0, 0], [0, 1, 0], (q) => {
      q.add(DARKWOOD, taper([[tack[0] + 0.1, tack[1] - 0.08, 0.05], [0.05, (tack[1] + peak[1]) / 2 + 0.05, 0.05], [peak[0] - 0.06, peak[1] + 0.05, 0.05]], 0.034, 0.018, 16));
      const at = (/** @type {number} */ u, /** @type {number} */ v) => {
        // From the yard (u 0) to the clew; v along the yard.
        const y = /** @type {V3} */ ([tack[0] + (peak[0] - tack[0]) * v, tack[1] + (peak[1] - tack[1]) * v, 0]);
        const p = /** @type {V3} */ ([y[0] + (clew[0] - y[0]) * u, y[1] + (clew[1] - y[1]) * u, 0]);
        p[2] = 0.05 + 0.6 * u * (1 - u) * (4 * v * (1 - v)) ** 0.6 * 0.8;
        return p;
      };
      q.add(CLOTH, sheet(at, 14, 16, [0, 0, 0.012]));
      for (const u of [0.02, 0.34, 0.66]) q.add(TRIMMED, sheet((s, t) => at(u + 0.1 * s, t), 3, 16, [0, 0, 0.018]));
      q.add(ROPE, rod(clew, [-l * 0.7, 0.02, 0.1], 0.009, 6));
    });
    m.add(ROPE, rod([0, h * 0.84, 0], [l * 0.75, 0, 0], 0.009, 6));
  },
  ribsail(m, a, b) {
    const l = dial(a, 0.55, 0.85, 1.25);
    const h = dial(b, 1.1, 1.75, 2.4);
    mast(m, h * 1.04, 0.05);
    const ribs = 6;
    m.moving("sway", [0, 0, 0], [0, 1, 0], (q) => {
      /** Ahead and behind ends at a height. @param {number} u */
      const ends = (u) => [l * (0.34 - 0.2 * u), -l * (0.95 - 0.42 * u ** 2.2), 0.42 + (h * 0.98 - 0.42) * u];
      const at = (/** @type {number} */ u, /** @type {number} */ v) => {
        const [f, k, y] = ends(u);
        const cell = (u * ribs) % 1;
        return /** @type {V3} */ ([f + (k - f) * v, y + 0.18 * v * u, 0.05 + 0.09 * Math.sin(PI * v) + 0.05 * Math.sin(PI * cell)]);
      };
      q.add(CLOTH, sheet(at, ribs * 4, 12, [0, 0, 0.012]));
      for (let k = 0; k <= ribs; k++) {
        const u = Math.min(0.9999, k / ribs);
        q.add("second", taper([0, 0.25, 0.5, 0.75, 1].map((v) => { const p = at(u, v); return /** @type {V3} */ ([p[0], p[1], 0.07 + 0.09 * Math.sin(PI * v)]); }), 0.022, 0.016, 10));
      }
    });
  },

  // ---- In the air.
  balloon(m, a, b) {
    const rope = dial(a, 0.35, 0.62, 1.1);
    const r = dial(b, 0.72, 0.95, 1.2);
    const tall = r * 2.15;
    const profile = new THREE.CatmullRomCurve3([[0.19 / r, 0.01], [0.37, 0.16], [0.73, 0.34], [0.965, 0.54], [1, 0.68], [0.92, 0.83], [0.68, 0.94], [0.32, 0.99], [0.02, 1]].map(([q, y]) => new THREE.Vector3(q * r, rope + y * tall, 0)));
    const line = profile.getPoints(34);
    // Gores in the two colours, each filled out between its seams.
    const gores = 16;
    for (const slot of [CLOTH, TRIMMED]) for (let k = slot === CLOTH ? 0 : 1; k < gores; k += 2) m.add(slot, gore(line, (k * 2 * PI) / gores, (2 * PI) / gores, 0.035));
    for (let k = 0; k < 8; k++) m.add(ROPE, tube(line.filter((_, i) => i % 2 === 0).map((p) => /** @type {V3} */ ([Math.cos((k * PI) / 4) * (p.x + 0.004), p.y, Math.sin((k * PI) / 4) * (p.x + 0.004)])), 0.011, 40));
    m.add(ROPE, hoop(0.012, 48), { at: [0, rope + 0.68 * tall, 0], size: r * 1.035 });
    m.add(ROPE, hoop(0.07, 28), { at: [0, rope + 0.01 * tall, 0], size: 0.19 });
    m.add(TRIMMED, latheY([[0.2 * r, rope + 0.996 * tall], [0.12 * r, rope + 1.006 * tall], [0.001, rope + 1.012 * tall]], 24));
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.add(ROPE, rod([x * 0.34, 0, z * 0.32], [x * 0.13, rope + 0.02, z * 0.13], 0.012, 6));
    m.add("steel", latheY([[0.07, rope * 0.62], [0.1, rope * 0.64], [0.12, rope * 0.8], [0.09, rope * 0.8]], 18));
    for (const [x, z] of [[1, 1], [-1, -1]]) m.add("steel", rod([x * 0.09, rope * 0.7, z * 0.09], [x * 0.19, rope * 0.72, z * 0.18], 0.012, 6));
    m.add("glow", latheY([[0.07, 0], [0.05, 0.1], [0.001, 0.22]], 14), { at: [0, rope * 0.76, 0] });
    m.light([0, rope * 0.86, 0], 0.26);
  },
  gasbag(m, a, b) {
    const l = dial(a, 1.3, 1.95, 2.8);
    const r = dial(b, 0.5, 0.66, 0.9);
    const y = 0.42 + r;
    /** @type {[number, number][]} */
    const line = [];
    for (let k = 0; k <= 28; k++) {
      const u = k / 28;
      line.push([(u - 0.5) * 2 * l, r * Math.max(0, Math.sin(PI * u ** 0.86)) ** 0.62]);
    }
    m.add(CLOTH, latheX(line, 48), { at: [0, y, 0] });
    for (let k = 0; k < 12; k++) m.add(CLOTH, tube(line.filter((_, i) => i > 0 && i < 28 && i % 2 === 0).map(([x, q]) => /** @type {V3} */ ([x, y + Math.sin((k * PI) / 6) * q, Math.cos((k * PI) / 6) * q])), 0.014, 40));
    for (const u of [0.24, 0.42, 0.6, 0.78]) m.add("second", band(0.018, 44), { at: [(u - 0.5) * 2 * l, y, 0], size: r * Math.sin(PI * u ** 0.86) ** 0.62 * 1.003 });
    m.add("steel", latheX([[0, 0.12], [0.08, 0.08], [0.11, 0.001]], 18), { at: [l * 0.965, y, 0] });
    for (let k = 0; k < 4; k++) m.add("second", loft([[0, 0.5, 0.5, 0.5, 3, 0], [1, 0.5, 0.12, 0.5, 3, 0]], [l * 0.36, r * 0.62, 0.035], [0.08, 0.5], [0.08, 0.6]).translate(0, r * 0.88, 0).rotateX((k * PI) / 2 + PI / 4), { at: [-l * 0.74, y, 0] });
    for (const x of [-0.42, -0.14, 0.14, 0.42]) for (const s of [1, -1]) m.add("steel", rod([x * l * 0.75, 0, s * 0.3], [x * l, y - r * 0.72, s * r * 0.6], 0.014, 6));
    m.add("steel", block(l * 0.8, 0.05, 0.5), { at: [0, y - r * 0.98, 0] });
  },
  clothwing(m, a, b) {
    const s = dial(a, 0.8, 1.35, 2.1);
    const back = dial(b, -0.25, 0.08, 0.6);
    const n = Math.max(4, Math.round(s * 5));
    const at = (/** @type {number} */ u, /** @type {number} */ v, over = 0) => {
      // u out along the span, v from the front edge back; the cloth scallops between the ribs.
      const chord = 0.78 - 0.24 * u;
      const scallop = 0.05 * Math.sin(PI * ((u * n) % 1)) * v ** 3;
      return /** @type {V3} */ ([0.36 - back * u - (chord - scallop) * v, 0.09 * Math.sin(PI * v ** 0.7) * (1 - 0.4 * u) + 0.1 * u + over, s * u]);
    };
    m.add(CLOTH, sheet((u, v) => at(Math.min(0.9999, u), v), n * 4, 10, [0, 0.01, 0]));
    for (let k = 0; k <= n; k++) m.add(k === 0 || k === n ? "second" : WOOD, tube([0, 0.2, 0.45, 0.7, 0.97].map((v) => at(Math.min(0.9999, k / n), v, 0.012)), 0.014, 10));
    m.add(WOOD, tube([at(0, 0), at(0.5, 0), at(0.9999, 0)], 0.026, 16));
    m.add(ROPE, rod([0, -0.24, 0.02], at(0.62, 0.25, -0.01), 0.008, 6));
    m.add(ROPE, rod([-0.1, -0.24, 0.02], at(0.62, 0.6, -0.01), 0.008, 6));
  },
  twinwing(m, a, b) {
    const s = dial(a, 0.8, 1.3, 1.9);
    const h = dial(b, 0.4, 0.62, 0.95);
    for (const y of [-h * 0.42, h * 0.58]) {
      const x = y > 0 ? 0.08 : -0.04;
      m.add("main", loft([[0, 0.5, 0.5, 0.35, 2.2, 0], [0.8, 0.48, 0.5, 0.35, 2.2, 0.3], [1, 0.34, 0.5, 0.35, 2.2, 0.4]], [s, 0.075, 0.62], [0.02, 0.2], [0.09, 0.9]).rotateY(-PI / 2), { at: [x, y, s / 2 - 0.04] });
      m.add("second", loft([[0, 0.5, 0.5, 0.35, 2.2, 0.32], [1, 0.36, 0.5, 0.35, 2.2, 0.4]], [s * 0.16, 0.08, 0.63], [0.05, 0.1], [0.5, 0.9]).rotateY(-PI / 2), { at: [x, y + 0.002, s * 0.92 - 0.04] });
    }
    for (const z of [0.34, 0.8]) for (const x of [0.2, -0.16]) m.add(WOOD, rod([x - 0.04, -h * 0.42, z * s], [x + 0.08, h * 0.58, z * s], 0.018, 8));
    for (const [p, q] of [[0.34, 0.8], [0.8, 0.34]]) m.add("steel", rod([0.06, -h * 0.42, p * s], [0.12, h * 0.58, q * s], 0.006, 5));
    // The upper wing is held over the body.
    m.add(WOOD, rod([0.1, -0.02, -0.02], [0.2, h * 0.58, 0.04], 0.018, 8));
  },
  rotor(m, a, b) {
    const n = Math.round(dial(a, 2, 3, 6));
    const h = dial(b, 0.22, 0.4, 0.8);
    m.add("second", latheY([[0.24, -0.12], [0.22, 0.05], [0.1, 0.14], [0.06, 0.18], [0.05, h]], 24));
    m.moving("spin", [0, h, 0], [0, 1, 0], (q) => {
      q.add("steel", latheY([[0.001, -0.06], [0.1, -0.06], [0.12, 0], [0.08, 0.07], [0.001, 0.1]], 20));
      for (let k = 0; k < n; k++) {
        q.add("dark", loft([[0, 0.3, 0.5, 0.5, 2.4, 0], [0.12, 0.5, 0.5, 0.5, 2.4, 0], [1, 0.46, 0.5, 0.5, 2.4, 0]], [1.4, 0.03, 0.17], [0.02, 0.4], [0.02, 0.4]).rotateX(0.13).translate(0.78, 0.01, 0).rotateY((k * 2 * PI) / n));
        q.add("second", block(0.13, 0.036, 0.172).rotateX(0.13).translate(1.4, 0.011, 0).rotateY((k * 2 * PI) / n));
      }
    }, 1.6);
  },
  airscrew(m, a, b) {
    const n = Math.round(dial(a, 2, 2, 5));
    const r = dial(b, 0.48, 0.74, 1);
    m.add("steel", latheX([[-0.24, 0.001], [-0.22, 0.1], [0.06, 0.09], [0.16, 0.06], [0.2, 0.05], [0.21, 0.001]], 18));
    m.moving("spin", [0.2, 0, 0], [1, 0, 0], (q) => {
      q.add("second", latheX([[-0.05, 0.001], [-0.05, 0.1], [0.05, 0.1], [0.14, 0.06], [0.19, 0.001]], 22));
      blades(q, WOOD, n, r, 0.19, 0.5, 0.045);
      for (let k = 0; k < n; k++) q.add("second", block(0.1, 0.05, 0.13).rotateX(PI / 2 + 0.5).translate(r * 0.88, 0, 0).rotateZ(PI / 2).rotateX((k * 2 * PI) / n));
    }, 2.6);
  },
  ductfan(m, a, b) {
    const l = dial(a, 0.12, 0.2, 0.4);
    const r = dial(b, 0.34, 0.48, 0.7);
    /** @type {[number, number][]} */
    const line = [];
    for (let k = 0; k <= 22; k++) {
      const u = (k / 22) * 2 * PI;
      line.push([Math.cos(u) * l, r + Math.sin(u) * 0.055]);
    }
    m.add("main", latheX(line, 44));
    m.add("glow", band(0.02, 44), { at: [-l * 0.75, 0, 0], size: r * 1.02 });
    for (let k = 0; k < 3; k++) m.add("steel", block(0.05, r, 0.03).translate(0, r / 2, 0).rotateX((k * 2 * PI) / 3 + PI / 2), { at: [-l * 0.6, 0, 0] });
    m.moving("spin", [0, 0, 0], [1, 0, 0], (q) => {
      q.add("second", latheX([[-0.14, 0.001], [-0.08, 0.07], [0.05, 0.08], [0.15, 0.001]], 20));
      blades(q, "dark", 7, r * 0.93, 0.15, 0.6, 0.02);
    }, 2.6);
  },

  // ---- Power.
  treadwheel(m, a, b) {
    const n = Math.round(dial(a, 6, 8, 12));
    const w = dial(b, 0.13, 0.2, 0.3);
    const y = 0.92;
    for (const s of [1, -1]) {
      m.add(WOOD, rod([-0.42, 0, s * (w + 0.09)], [0, y, s * (w + 0.09)], 0.04));
      m.add(WOOD, rod([0.42, 0, s * (w + 0.09)], [0, y, s * (w + 0.09)], 0.04));
      m.add(DARKWOOD, block(1, 0.08, 0.1), { at: [0, 0.03, s * (w + 0.09)] });
    }
    m.add("steel", across(-w - 0.15, w + 0.15, 0.03, 0, y));
    m.moving("spin", [0, y, 0], [0, 0, 1], (q) => {
      for (const s of [1, -1]) {
        q.add("main", rim(0.82, 0.74, 0.026), { at: [0, 0, s * w] });
        for (let k = 0; k < n; k++) q.add("second", new THREE.CylinderGeometry(0.018, 0.024, 0.76, 7).translate(0, 0.38, s * w).rotateZ((k * 2 * PI) / n));
      }
      for (let k = 0; k < 26; k++) q.add(WOOD, new THREE.BoxGeometry(0.13, 0.026, w * 2).translate(0, 0.77, 0).rotateZ((k * 2 * PI) / 26));
    }, 0.3);
  },
  boiler(m, a, b) {
    const l = dial(a, 0.5, 0.72, 1.05);
    const h = dial(b, 0.5, 0.75, 1.2);
    m.add("main", latheX([[-l, 0.001], [-l, 0.3], [-l * 0.94, 0.33], [l * 0.75, 0.33], [l * 0.86, 0.3], [l * 0.95, 0.16], [l * 0.96, 0.001]], 36), { at: [0, 0.42, 0] });
    for (const x of [-0.7, -0.15, 0.4]) m.add(BRASS, band(0.05, 32), { at: [x * l, 0.42, 0], size: 0.335 });
    m.add("dark", block(l * 1.5, 0.14, 0.44), { at: [-l * 0.1, 0.05, 0] });
    m.add("dark", latheY([[0.13, 0.66], [0.1, 0.74], [0.085, 0.72 + h * 0.75], [0.15, 0.72 + h * 0.9], [0.13, 0.72 + h], [0.08, 0.72 + h]], 22), { at: [l * 0.62, 0, 0] });
    m.add(BRASS, latheY([[0.12, 0.7], [0.12, 0.84], [0.06, 0.95], [0.001, 0.97]], 20), { at: [-l * 0.2, 0, 0] });
    m.add("dark", latheX([[0, 0.17], [-0.03, 0.17], [-0.045, 0.14], [-0.045, 0.001]], 22), { at: [-l, 0.36, 0] });
    m.add("glow", block(0.02, 0.05, 0.16), { at: [-l - 0.045, 0.34, 0] });
    // A cylinder, its rod, and the wheel it turns.
    m.pair("steel", () => bar(18), { at: [l * 0.42, 0.2, 0.38], size: [l * 0.5, 0.08, 0.08] });
    m.pair("steel", () => bar(8), { at: [-l * 0.08, 0.2, 0.38], size: [l * 0.6, 0.02, 0.02] });
    for (const s of [1, -1]) {
      m.moving("spin", [-l * 0.42, 0.24, s * 0.4], [0, 0, 1], (q) => {
        q.add("second", rim(0.23, 0.18, 0.03));
        for (let k = 0; k < 5; k++) q.add("second", new THREE.CylinderGeometry(0.014, 0.018, 0.19, 7).translate(0, 0.095, 0).rotateZ((k * 2 * PI) / 5));
        q.add("steel", ball(12, 8), { size: [0.05, 0.05, 0.05] });
      }, 1);
    }
    m.smoke([l * 0.62, 0.74 + h, 0], 0.14);
  },
  dynamo(m, a, b) {
    const l = dial(a, 0.36, 0.5, 0.8);
    const n = Math.round(dial(b, 2, 4, 7));
    m.add("main", latheX([[-l * 0.8, 0.001], [-l * 0.8, 0.22], [-l * 0.66, 0.3], [l * 0.66, 0.3], [l * 0.8, 0.22], [l * 0.8, 0.001]], 32), { at: [0, 0.36, 0] });
    for (let k = 0; k < n; k++) m.add(BRASS, band(0.07, 32), { at: [(n === 1 ? 0 : k / (n - 1) - 0.5) * l * 1.15, 0.36, 0], size: 0.302 });
    m.add("dark", block(l * 1.5, 0.1, 0.5), { at: [0, 0.03, 0] });
    m.pair("second", () => block(l * 0.7, 0.16, 0.05), { at: [0, 0.36, 0.3] });
    for (const x of [-0.12, 0.12]) {
      m.add("steel", post(1, 10), { at: [x, 0.64, 0], size: [0.025, 0.1, 0.025] });
      m.add("glow", ball(12, 8), { at: [x, 0.78, 0], size: 0.045 });
    }
    m.add("rubber", tube([[0.12, 0.74, 0], [0.4, 0.82, 0.08], [l * 0.75, 0.3, 0.16], [l * 0.8, 0.02, 0.18]], 0.022, 20));
    m.moving("spin", [l * 0.84, 0.36, 0], [1, 0, 0], (q) => {
      q.add("steel", latheX([[-0.05, 0.05], [0.07, 0.05], [0.08, 0.001]], 14));
      for (let k = 0; k < 6; k++) q.add("steel", block(0.03, 0.2, 0.045).translate(0, 0.1, 0).rotateX((k * PI) / 3));
    }, 2);
  },
  motor(m, a, b) {
    const n = Math.round(dial(a, 2, 4, 7));
    const pipe = dial(b, 0.02, 0.18, 0.5);
    const l = n * 0.19 + 0.12;
    m.add("main", block(l, 0.32, 0.4), { at: [0, 0.26, 0] });
    m.add("dark", loft([[0, 0.4, 0.2, 0.5, 4, 0], [1, 0.4, 0.2, 0.5, 4, 0]], [l * 0.92, 0.24, 0.36], [0.1, 0.4], [0.1, 0.4]), { at: [0, 0.08, 0] });
    m.add("second", block(l * 0.94, 0.11, 0.2), { at: [0, 0.46, 0] });
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.19;
      m.add("steel", post(0.8, 10), { at: [x, 0.5, 0], size: [0.028, 0.08, 0.028] });
      for (const s of [1, -1]) m.add("steel", tube([[x, 0.38, s * 0.2], [x - 0.02, 0.38, s * 0.3], [x - 0.09, 0.27, s * 0.31]], 0.03, 10));
    }
    for (const s of [1, -1]) {
      m.add("steel", tube([[l * 0.46, 0.27, s * 0.31], [0, 0.26, s * 0.32], [-l * 0.5, 0.26, s * 0.31], [-l * 0.5 - 0.1, 0.32 + pipe * 0.5, s * 0.3], [-l * 0.5 - 0.13, 0.4 + pipe, s * 0.3]], 0.042, 26));
      m.smoke([-l * 0.5 - 0.13, 0.42 + pipe, s * 0.3], 0.05);
    }
    m.add("second", latheY([[0.1, 0], [0.13, 0.02], [0.13, 0.09], [0.1, 0.11], [0.001, 0.115]], 22), { at: [0, 0.51, 0] });
    m.moving("spin", [l / 2 + 0.05, 0.28, 0], [1, 0, 0], (q) => {
      q.add("steel", latheX([[-0.03, 0.001], [-0.03, 0.12], [0.03, 0.12], [0.03, 0.001]], 24));
      for (let k = 0; k < 5; k++) q.add("second", block(0.02, 0.17, 0.07).rotateY(0.5).translate(0.04, 0.1, 0).rotateX((k * 2 * PI) / 5));
    }, 2);
  },
  starmotor(m, a, b) {
    const n = Math.round(dial(a, 5, 7, 9));
    const r = dial(b, 0.3, 0.42, 0.55);
    m.add("dark", latheX([[-0.18, 0.001], [-0.17, 0.17], [0.08, 0.18], [0.16, 0.1], [0.18, 0.001]], 26));
    m.add("main", latheX([[-0.24, r * 0.78], [-0.2, r * 0.98], [-0.02, r * 1.06], [0.08, r * 1.02], [0.1, r * 0.95], [0.04, r * 0.95], [-0.2, r * 0.9]], 40));
    for (let k = 0; k < n; k++) {
      const t = (k * 2 * PI) / n;
      for (let i = 0; i < 4; i++) m.add("steel", new THREE.CylinderGeometry(0.075, 0.075, 0.022, 14).translate(0, 0.2 + i * (r - 0.24) * 0.24, 0).rotateX(t), { at: [0.02, 0, 0] });
      m.add("steel", new THREE.CylinderGeometry(0.052, 0.058, r - 0.16, 12).translate(0, 0.12 + (r - 0.16) / 2, 0).rotateX(t), { at: [0.02, 0, 0] });
    }
    m.add("second", band(0.05, 40), { at: [0.085, 0, 0], size: r * 0.99 });
    m.smoke([-0.22, -r * 0.8, 0.1], 0.04);
  },
  cleanmotor(m, a, b) {
    const l = dial(a, 0.4, 0.55, 0.9);
    const h = dial(b, 0.38, 0.55, 0.85);
    m.add("main", loft([[0, 0.42, 0.4, 0.5, 4.5, 0], [0.5, 0.5, 0.5, 0.5, 4.5, 0], [1, 0.42, 0.4, 0.5, 4.5, 0]], [l * 1.7, h, 0.62], [0.12, 0.5], [0.12, 0.5]), { at: [0, h * 0.5 - 0.02, 0] });
    m.add("dark", loft([[0, 0.44, 0.5, 0.5, 4, 0], [1, 0.44, 0.5, 0.5, 4, 0]], [l * 0.8, h * 0.5, 0.67], [0.08, 0.3], [0.08, 0.3]), { at: [0, h * 0.5, 0] });
    m.add("glow", latheX([[-l * 0.3, 0.001], [-l * 0.3, 0.13], [l * 0.3, 0.13], [l * 0.3, 0.001]], 26), { at: [0, h * 0.5, 0], size: [1, 1, 2.42] });
    m.pair("second", () => block(l * 0.09, h * 0.62, 0.05), { at: [l * 0.12, h * 0.5, 0.325] });
    m.pair("second", () => block(l * 0.09, h * 0.62, 0.05), { at: [-l * 0.12, h * 0.5, 0.325] });
    for (let k = 0; k < 7; k++) m.add("steel", block(0.022, 0.12, 0.42), { at: [(k - 3) * l * 0.16, h + 0.01, 0] });
    m.light([0, h * 0.5, 0.36], 0.24);
    m.light([0, h * 0.5, -0.36], 0.24);
  },

  // ---- Crew.
  bench(m, a, b) {
    const w = dial(a, 0.36, 0.55, 0.85);
    const h = dial(b, 0.2, 0.32, 0.5);
    m.add("main", block(0.36, 0.07, w * 2), { at: [0, h, 0] });
    m.add(LEATHER, loft([[0, 0.5, 0.5, 0.3, 4, 0], [1, 0.5, 0.5, 0.3, 4, 0]], [0.32, 0.09, w * 1.86], [0.2, 0.6], [0.2, 0.6]), { at: [0, h + 0.045, 0] });
    m.add("main", block(0.055, 0.32, w * 2), { at: [-0.2, h + 0.23, 0], turn: [0, 0, 0.16] });
    m.pair("second", () => block(0.34, h + 0.08, 0.06), { at: [0, h / 2 - 0.04, w * 0.82] });
  },
  wheelseat(m, a, b) {
    const l = dial(a, 0.38, 0.52, 0.8);
    const h = dial(b, 0.22, 0.32, 0.5);
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 3.4, 0], [1, 0.46, 0.4, 0.5, 3, 0]], [0.44, 0.13, 0.46], [0.16, 0.6], [0.2, 0.8]), { at: [-0.18, h, 0] });
    m.add(LEATHER, loft([[0, 0.44, 0.5, 0.3, 3, 0], [1, 0.44, 0.4, 0.3, 3, 0]], [0.38, 0.1, 0.42], [0.2, 0.7], [0.2, 0.8]), { at: [-0.17, h + 0.07, 0] });
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 4, 0], [1, 0.38, 0.4, 0.5, 3, 0]], [0.44, 0.09, 0.44], [0.1, 0.3], [0.3, 0.9]).rotateZ(PI / 2 + 0.18), { at: [-0.42, h + 0.23, 0] });
    m.add("second", post(1.3, 14), { at: [-0.18, -0.06, 0], size: [0.09, h + 0.04, 0.09] });
    m.add("steel", rod([l * 0.75, -0.04, 0], [l * 0.42, h + 0.3, 0], 0.028));
    m.moving("sway", [l * 0.42, h + 0.31, 0], [-0.5, 0.866, 0], (q) => {
      q.add(DARKWOOD, hoop(0.09, 28).rotateZ(0.52), { size: 0.17 });
      for (let k = 0; k < 3; k++) q.add("steel", bar(8).scale(0.165, 0.01, 0.014).translate(0.08, 0, 0).rotateY((k * 2 * PI) / 3).rotateZ(0.52));
      q.add(BRASS, ball(12, 8), { size: 0.035 });
    });
  },
  cab(m, a, b) {
    const w = dial(a, 0.42, 0.56, 0.85);
    const h = dial(b, 0.95, 1.2, 1.65);
    m.add("main", block(0.95, 0.45, 0.06), { at: [0, 0.2, w] });
    m.add("main", block(0.95, 0.45, 0.06), { at: [0, 0.2, -w] });
    m.add("main", block(0.06, 0.45, w * 2), { at: [0.46, 0.2, 0] });
    m.add("main", block(0.06, h - 0.02, w * 2), { at: [-0.46, h / 2 - 0.02, 0] });
    for (const s of [1, -1]) m.add("second", block(0.06, h - 0.05, 0.06), { at: [0.46, h / 2 - 0.02, s * w] });
    m.add("second", loft([[0, 0.48, 0.5, 0.2, 2.6, 0], [0.5, 0.5, 0.5, 0.2, 2.6, 0], [1, 0.48, 0.5, 0.2, 2.6, 0]], [1.24, 0.2, w * 2.35], [0.05, 0.3], [0.05, 0.3]), { at: [0.02, h, 0] });
    m.add(LEATHER, block(0.32, 0.1, w * 1.7), { at: [-0.24, 0.36, 0] });
    m.add("steel", rod([0.4, 0.42, 0], [0.24, 0.62, 0], 0.024));
    m.add(DARKWOOD, hoop(0.1, 24).rotateZ(0.6), { at: [0.23, 0.63, 0], size: 0.15 });
  },

  // ---- Weapons: they look ahead.
  ballista(m, a, b) {
    const l = dial(a, 0.7, 1, 1.45);
    const w = dial(b, 0.42, 0.62, 0.9);
    m.add("main", block(0.36, 0.1, 0.36), { at: [0, 0.02, 0] });
    m.add("main", latheY([[0.12, 0], [0.09, 0.1], [0.07, 0.3], [0.1, 0.36]], 18));
    m.add("main", block(l, 0.1, 0.13), { at: [0.05, 0.42, 0] });
    m.add("steel", block(l * 0.9, 0.02, 0.05), { at: [0.05, 0.48, 0] });
    const x = 0.05 + l * 0.38;
    m.add("second", block(0.13, 0.26, 0.4), { at: [x, 0.43, 0] });
    for (const s of [1, -1]) {
      m.add(ROPE, latheY([[0.05, -0.12], [0.065, 0], [0.05, 0.12]], 14), { at: [x, 0.43, s * 0.15] });
      m.add(WOOD, taper([[x, 0.43, s * 0.14], [x - 0.02, 0.44, s * w * 0.55], [x - 0.16, 0.45, s * w]], 0.042, 0.02, 14));
      m.add(ROPE, rod([x - 0.16, 0.45, s * w], [-0.12 * l, 0.5, 0], 0.01, 6));
    }
    m.moving("load", [0.12 * l + 0.1, 0.51, 0], [0, 0, 1], (q) => {
      q.add(WOOD, bar(8), { size: [l * 0.8, 0.018, 0.018] });
      q.add("steel", latheX([[0, 0.045], [0.16, 0.001]], 10), { at: [l * 0.4, 0, 0] });
      for (let k = 0; k < 3; k++) q.add("second", block(0.16, 0.07, 0.008).translate(-l * 0.33, 0.042, 0).rotateX((k * 2 * PI) / 3));
    }, 0);
    m.muzzle([0.12 * l + 0.1, 0.51, 0], [0.975, 0.22, 0]);
    m.add("steel", across(-0.13, 0.13, 0.025, 0.05 - l * 0.44, 0.42));
  },
  catapult(m, a, b) {
    const l = dial(a, 0.55, 0.78, 1.1);
    const h = dial(b, 0.42, 0.62, 0.9);
    for (const s of [1, -1]) {
      m.add("main", block(l * 1.9, 0.13, 0.1), { at: [0, 0.05, s * 0.3] });
      m.add("main", rod([0.16, 0.08, s * 0.3], [0.16, h, s * 0.3], 0.05));
      m.add("main", rod([l * 0.75, 0.08, s * 0.3], [0.17, h * 0.92, s * 0.3], 0.036));
    }
    for (const x of [-0.85, 0.85]) m.add("main", block(0.1, 0.1, 0.62), { at: [x * l, 0.05, 0] });
    m.add("second", across(-0.36, 0.36, 0.06, 0.16, h));
    m.add(ROPE, across(-0.26, 0.26, 0.085, -0.02, 0.14));
    // The arm goes over till it meets the beam, and lets the stone go there.
    /** @type {V3} */
    const foot = [-0.02, 0.14, 0];
    const [bx, by] = [-l * 0.96 - foot[0], h * 0.9 + 0.12 - foot[1]];
    const over = 1.45 - Math.atan2(by, bx);
    m.moving("throw", foot, [0, 0, 1], (q) => {
      q.add(WOOD, taper([[0, 0, 0], [-l * 0.45 + 0.02, h * 0.52 - 0.14, 0], [-l * 0.92 + 0.02, h * 0.88 - 0.14, 0]], 0.05, 0.036, 14));
      q.add("steel", latheY([[0.001, 0], [0.1, 0.02], [0.145, 0.08], [0.15, 0.1], [0.13, 0.1], [0.09, 0.05], [0.001, 0.04]], 20), { at: [-l * 0.95 + 0.02, h * 0.9 - 0.14, 0], turn: [0, 0, 0.3] });
    }, over);
    m.moving("load", foot, [0, 0, 1], (q) => q.add(stuff(0x8b867b, 19), new THREE.IcosahedronGeometry(0.12, 1), { at: [bx, by, 0] }), over);
    const reach = Math.hypot(bx, by);
    m.muzzle([foot[0] + reach * Math.cos(1.45), foot[1] + reach * Math.sin(1.45), 0], [0.78, 0.63, 0]);
    m.add(DARKWOOD, across(-0.38, 0.38, 0.045, -l * 0.8, 0.16));
  },
  cannon(m, a, b) {
    const l = dial(a, 0.75, 1.05, 1.55);
    const r = dial(b, 0.75, 1, 1.4);
    for (const s of [1, -1]) {
      m.add("main", loft([[0, 0.5, 0.05, 0.5, 6, 0], [0.45, 0.5, 0.3, 0.5, 6, 0], [1, 0.5, 0.5, 0.5, 6, 0]], [0.95, 0.4, 0.09], [0.05, 0.3], [0.05, 0.3]), { at: [-0.08, 0.22, s * 0.17 * r] });
      for (const x of [0.2, -0.38]) m.add(DARKWOOD, latheY([[0.001, -0.045], [0.12, -0.045], [0.12, 0.045], [0.001, 0.045]], 20).rotateX(PI / 2), { at: [x, 0.09, s * (0.17 * r + 0.09)] });
    }
    m.add("main", block(0.8, 0.07, 0.34 * r), { at: [-0.1, 0.13, 0] });
    /** @type {[number, number][]} */
    const barrel = [[-0.5, 0.001], [-0.49, 0.04], [-0.44, 0.045], [-0.41, 0.13], [-0.36, 0.165], [-0.3, 0.165], [-0.28, 0.15], [0, 0.14], [0.02, 0.155], [0.07, 0.155], [0.09, 0.135], [l - 0.42, 0.1], [l - 0.4, 0.13], [l - 0.33, 0.13], [l - 0.32, 0.075], [l - 0.45, 0.07], [l - 0.45, 0.001]];
    m.moving("kick", [0.05, 0.42, 0], [1, 0, 0], (q) => {
      q.add("second", latheX(barrel.map(([x, w]) => [x, w * r]), 28), { turn: [0, 0, 0.06] });
      q.add("dark", latheX([[0, 0.001], [0.005, 0.072 * r]], 20), { at: [l - 0.44, 0.024, 0] });
    }, 0.16);
    m.muzzle([0.05 + (l - 0.28), 0.42 + (l - 0.28) * 0.06, 0], [0.998, 0.06, 0]);
    m.add("steel", across(-0.24 * r, 0.24 * r, 0.045, 0.1, 0.42));
  },

  // ---- Stores and armour.
  barrels(m, a, b) {
    const n = Math.round(dial(a, 1, 2, 4));
    const h = dial(b, 0.42, 0.62, 0.95);
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.47;
      m.add(WOOD, latheY([[0.001, 0], [0.17, 0], [0.19, 0.01], [0.225, h * 0.35], [0.225, h * 0.65], [0.19, h - 0.01], [0.175, h], [0.165, h - 0.025], [0.001, h - 0.025]], 26), { at: [x, 0, 0] });
      for (const [u, q] of [[0.1, 0.202], [0.3, 0.226], [0.7, 0.226], [0.9, 0.202]]) m.add("steel", latheY([[q, -0.018], [q + 0.01, -0.018], [q + 0.01, 0.018], [q, 0.018]], 26), { at: [x, u * h, 0] });
      m.add("main", latheY([[0.001, 0], [0.1, 0], [0.09, 0.025], [0.001, 0.03]], 16), { at: [x, h - 0.03, 0] });
    }
    m.add(ROPE, tube([[-(n * 0.235), h * 0.5, 0.16], [0, h * 0.52, 0.235], [n * 0.235, h * 0.5, 0.16]], 0.014, 14));
    m.add(ROPE, tube([[-(n * 0.235), h * 0.5, -0.16], [0, h * 0.52, -0.235], [n * 0.235, h * 0.5, -0.16]], 0.014, 14));
  },
  hides(m, a, b) {
    const l = dial(a, 0.55, 0.9, 1.5);
    const w = dial(b, 0.45, 0.72, 1.1);
    const n = Math.max(2, Math.round(l * 2.6));
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) / n - 0.5) * l;
      const s = 0.92 + 0.12 * Math.sin(k * 2.3);
      m.add(HIDE, loft([[0, 0.42, 0.5, 0.3, 2.6, 0], [0.5, 0.5, 0.5, 0.3, 3, 0], [1, 0.4, 0.5, 0.3, 2.6, 0]], [(l / n) * 1.25, 0.09, w * s], [0.12, 0.5], [0.12, 0.5]), { at: [x, 0.02 + 0.012 * (k % 2), 0], turn: [0, 0.05 * Math.sin(k * 1.7), 0] });
      for (const z of [-0.4, 0.4]) m.add("second", ball(10, 6), { at: [x, 0.065, z * w * s], size: [0.03, 0.018, 0.03] });
    }
  },
  shields(m, a, b) {
    const n = Math.round(dial(a, 3, 5, 8));
    const r = dial(b, 0.17, 0.24, 0.34);
    m.add(DARKWOOD, block(n * 0.38, 0.05, 0.05), { at: [0, 0.06, 0.01] });
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * 0.38;
      const turn = /** @type {V3} */ ([PI / 2 - 0.14, 0, 0]);
      m.add(k % 2 ? "second" : "main", latheY([[0.001, 0.045], [r * 0.5, 0.035], [r, 0.005], [r, -0.015], [0.001, 0.005]], 28), { at: [x, 0, 0.05 + 0.012 * (k % 2)], turn });
      m.add("steel", hoop(0.06, 28), { at: [x, 0, 0.055 + 0.012 * (k % 2)], turn, size: r });
      m.add(BRASS, ball(14, 10), { at: [x, 0, 0.09 + 0.012 * (k % 2)], size: [r * 0.26, r * 0.26, 0.04] });
    }
  },

  // ---- Details.
  lantern(m, a, b) {
    const h = dial(a, 0.12, 0.5, 1.3);
    const r = dial(b, 0.08, 0.12, 0.2);
    m.add(DARKWOOD, post(0.8, 10), { at: [0, -0.06, 0], size: [0.03, h + 0.06, 0.03] });
    m.add("steel", latheY([[r * 0.5, h - 0.02], [r, h], [r, h + 0.03], [r * 0.85, h + 0.03]], 12));
    m.add("glow", latheY([[r * 0.7, h + 0.03], [r * 0.78, h + r], [r * 0.7, h + r * 2], [0.001, h + r * 2]], 12));
    for (let k = 0; k < 4; k++) m.add("steel", rod([Math.cos(k * 1.5708) * r * 0.9, h, Math.sin(k * 1.5708) * r * 0.9], [Math.cos(k * 1.5708) * r * 0.9, h + r * 2, Math.sin(k * 1.5708) * r * 0.9], 0.009, 5));
    m.add("steel", latheY([[r * 1.1, h + r * 2], [r * 0.4, h + r * 2.9], [0.02, h + r * 3], [0.001, h + r * 3.2]], 12));
    m.light([0, h + r, 0], r * 2.6);
  },
  pennant(m, a, b) {
    const l = dial(a, 0.35, 0.62, 1.2);
    const h = dial(b, 0.7, 1.15, 2);
    m.add(DARKWOOD, latheY([[0.03, -0.08], [0.026, 0.2], [0.016, h], [0.001, h]], 10));
    m.add(BRASS, ball(12, 8), { at: [0, h + 0.02, 0], size: 0.035 });
    m.moving("sway", [0, h - 0.17, 0], [0, 1, 0], (q) => {
      q.add(CLOTH, sheet((u, v) => [-0.015 - l * u, (v - 0.5) * 0.3 * (1 - 0.72 * u) - 0.05 * u, 0.06 * Math.sin(u * 6.5) * u], 18, 4, [0, 0, 0.006]));
      q.add(TRIMMED, sheet((u, v) => [-0.015 - l * u, (v - 0.5) * 0.09 * (1 - 0.72 * u) - 0.05 * u, 0.06 * Math.sin(u * 6.5) * u], 18, 2, [0, 0, 0.011]));
    });
  },
  figurehead(m, a, b) {
    const c = dial(a, 0.1, 0.5, 1);
    const h = dial(b, 0.45, 0.8, 1.3);
    /** @type {V3[]} */
    const neck = [[-0.14, -0.2, 0], [0.1, 0.08, 0], [0.12 + 0.1 * c, h * 0.55, 0], [0.02 + 0.06 * c, h * 0.86, 0]];
    m.add("main", taper(neck, 0.13, 0.075, 26));
    const [x, y] = [0.06 + 0.06 * c, h * 0.9];
    m.add("main", loft([[0, 0.36, 0.4, 0.3, 2.2, 0], [0.35, 0.5, 0.5, 0.42, 2.2, 0], [0.7, 0.3, 0.3, 0.3, 2.2, -0.05], [1, 0.22, 0.24, 0.24, 2, -0.02]], [0.44, 0.24, 0.2], [0.3, 0.9], [0.2, 0.9]), { at: [x + 0.12, y, 0], turn: [0, 0, -0.12] });
    m.pair("second", () => taper([[0, 0, 0], [-0.1, 0.1, 0.02], [-0.22 - 0.1 * c, 0.1 + 0.08 * c, 0.05]], 0.035, 0.005, 12), { at: [x + 0.02, y + 0.09, 0.05] });
    m.pair("glow", () => ball(10, 8), { at: [x + 0.14, y + 0.05, 0.078], size: 0.025 });
    for (let k = 0; k < 6; k++) {
      const u = 0.25 + k * 0.12;
      const p = new THREE.CatmullRomCurve3(neck.map((v) => new THREE.Vector3(...v))).getPointAt(u);
      m.add("second", taper([[p.x - 0.06, p.y, 0], [p.x - 0.15, p.y + 0.04, 0], [p.x - 0.2, p.y + 0.12, 0]], 0.04, 0.005, 8));
    }
  },
  anchor(m, a, b) {
    const w = dial(a, 0.2, 0.3, 0.45);
    const h = dial(b, 0.45, 0.66, 1);
    m.add("dark", rod([0, h * 0.4, 0.05], [0, -h * 0.5, 0.05], 0.034));
    m.add("dark", tube([[-w, -h * 0.24, 0.05], [-w * 0.6, -h * 0.46, 0.05], [0, -h * 0.55, 0.05], [w * 0.6, -h * 0.46, 0.05], [w, -h * 0.24, 0.05]], 0.034, 20));
    for (const s of [1, -1]) m.add("dark", new THREE.ConeGeometry(0.075, 0.16, 4), { at: [s * w, -h * 0.2, 0.05], turn: [0, 0, s * -0.4] });
    m.add(WOOD, bar(10), { at: [0, h * 0.28, 0.05], size: [w * 1.3, 0.03, 0.03] });
    m.add("steel", new THREE.TorusGeometry(0.06, 0.016, 8, 18), { at: [0, h * 0.46, 0.05] });
  },
  funnel(m, a, b) {
    const h = dial(a, 0.6, 1.2, 2.2);
    const r = dial(b, 0.1, 0.16, 0.27);
    m.add("main", latheY([[r * 1.3, -0.14], [r * 1.3, 0.03], [r * 1.05, 0.07], [r, 0.12], [r, h * 0.95], [r * 1.12, h * 0.96], [r * 1.12, h], [r * 0.9, h], [r * 0.88, h * 0.9]], 28));
    m.add("second", latheY([[r * 1.005, h * 0.66], [r * 1.02, h * 0.67], [r * 1.02, h * 0.84], [r * 1.005, h * 0.85]], 28));
    m.add("dark", latheY([[r * 0.92, 0], [0.001, 0]], 20), { at: [0, h * 0.92, 0] });
    for (const t of [0.8, 2.9, 5]) m.add("steel", rod([Math.cos(t) * r, h * 0.62, Math.sin(t) * r], [Math.cos(t) * r * 2.3, -r * 1.2, Math.sin(t) * r * 2.3], 0.009, 6));
    m.smoke([0, h, 0], r * 1.1);
  },
  gear(m, a, b) {
    const w = dial(b, 0.05, 0.075, 0.13);
    const h = dial(a, 0.32, 0.44, 0.62);
    const r = 0.17;
    m.add("main", shank([0, 0.1, 0], [0, -h * 0.72, w + 0.07], [[0, 0.42], [0.1, 0.42], [0.95, 0.27], [1, 0.2]], r));
    m.add("steel", rod([0, -h * 0.7, w + 0.07], [0, -h, w + 0.07], 0.024));
    m.add("steel", rod([0.26, 0.08, 0], [0, -h * 0.6, w + 0.06], 0.018, 8));
    m.add("steel", across(-w - 0.02, w + 0.08, 0.026, 0, -h));
    m.moving("roll", [0, -h, 0], [0, 0, 1], (q) => {
      q.add("rubber", new THREE.TorusGeometry(r - w * 0.7, w * 0.7, 14, 32).scale(1, 1, 1.25));
      q.add("second", latheY([[0.001, -w * 0.55], [r * 0.62, -w * 0.5], [r * 0.62, w * 0.5], [r * 0.3, w * 0.8], [0.001, w * 0.85]], 24).rotateX(PI / 2));
    }, 0.5 / r);
  },
  mudguard(m, a, b) {
    const l = dial(a, 0.46, 0.6, 0.85);
    const w = dial(b, 0.12, 0.18, 0.3);
    m.add("main", sheet((u, v) => { const t = PI * (0.02 + 0.8 * u); return [Math.cos(t) * l, Math.sin(t) * l * 0.62 - 0.12, (v - 0.32) * 2 * w]; }, 20, 6, [0, 0.014, 0]));
    m.add("second", tube(Array.from({ length: 9 }, (_, k) => { const t = PI * (0.02 + (0.8 * k) / 8); return /** @type {V3} */ ([Math.cos(t) * l, Math.sin(t) * l * 0.62 - 0.12, 1.36 * w]); }), 0.018, 24));
  },
  bumper(m, a, b) {
    const out = dial(a, 0.06, 0.12, 0.3);
    const w = dial(b, 0.46, 0.68, 1);
    m.add("steel", tube([[out - 0.14, -0.05, -w], [out - 0.02, -0.05, -w * 0.86], [out, -0.05, 0], [out - 0.02, -0.05, w * 0.86], [out - 0.14, -0.05, w]], 0.05, 32), { size: [1, 1.3, 1] });
    m.pair("second", () => bar(8), { at: [out * 0.4 - 0.05, -0.06, w * 0.5], size: [out + 0.14, 0.03, 0.03] });
  },
  awning(m, a, b) {
    const l = dial(a, 0.45, 0.72, 1.3);
    const h = dial(b, 0.7, 1.1, 1.7);
    const w = 0.55;
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.add(WOOD, rod([x * l * 0.94, -0.06, z * w * 0.94], [x * l * 0.94, h, z * w * 0.94], 0.024, 8));
    const at = (/** @type {number} */ u, /** @type {number} */ v) => /** @type {V3} */ ([(u - 0.5) * 2 * l, h + 0.2 * Math.sin(PI * v) - 0.02 * Math.sin(PI * ((u * 4) % 1)), (v - 0.5) * 2 * w * 1.08]);
    m.add(CLOTH, sheet(at, 16, 12, [0, 0.01, 0]));
    for (const u of [0, 0.25, 0.5, 0.75]) m.add(TRIMMED, sheet((s, v) => at(Math.min(0.9999, u + 0.125 * s), v), 4, 12, [0, 0.016, 0]));
  },
  ...DEEP_PARTS,
};

/** @type {Map<string, PartMesh>} */
const made = new Map();

/**
 * A fitting at size 1, drawn out by its dials. Kept: do not change what is given.
 * @param {string} kind @param {number} a @param {number} b
 * @returns {PartMesh}
 */
export function vehiclePartMesh(kind, a, b) {
  const { as } = vehiclePart(kind);
  if (as) return partMesh(as, a, b);
  const key = `${kind}:${a.toFixed(3)}:${b.toFixed(3)}`;
  let mesh = made.get(key);
  if (mesh) return mesh;
  const m = new Maker();
  PARTS[kind](m, a, b);
  mesh = { kit: m.kit, ...m.extras };
  // A drag makes many; the ones nobody asks for again go first.
  if (made.size > 300) for (const k of [...made.keys()].slice(0, 150)) made.delete(k);
  made.set(key, mesh);
  return mesh;
}
/** Every fitting there is a drawing for. */
export const drawnVehicleParts = () => Object.keys(PARTS);
