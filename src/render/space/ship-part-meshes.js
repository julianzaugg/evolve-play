// @ts-check
// How each of the yard's fittings is drawn (src/core/space/ship-parts.js): turned, cut and bent out of simple
// solids at size 1, with two dials to draw it out by. A fitting on the skin stands on y = 0 with x ahead; an
// engine points its flame along -x; a wing reaches out along z.

import * as THREE from "three";
import { TRIM } from "../build/finish.js";
import { Maker, SECOND, ball, band, bar, block, dial, hoop, latheX, latheY, loft, post, taper, tube } from "../build/maker.js";

export { MAIN, SECOND } from "../build/maker.js";

/** @typedef {import("../build/maker.js").V3} V3 */
/** @typedef {import("../build/maker.js").PartExtras} PartExtras */
/** @typedef {import("../build/maker.js").PartMesh} PartMesh */

/** @typedef {{ z: number, lead: number, trail: number, thick: number, y?: number }} Station */
/** A wing through stations from its root out, rounded at the tip. @param {Station[]} stations */
function foil(stations, across = 12) {
  const round = 26;
  /** @type {number[]} */
  const position = [];
  /** @type {number[]} */
  const index = [];
  const rows = across * (stations.length - 1);
  const at = (/** @type {number} */ u, /** @type {(s: Station) => number} */ get) => {
    // Straight between stations, softened at each, so a kink stays a kink but does not cut.
    const x = u * (stations.length - 1);
    const i = Math.min(stations.length - 2, Math.floor(x));
    return get(stations[i]) + (get(stations[i + 1]) - get(stations[i])) * (x - i);
  };
  const tip = 5;
  const total = rows + tip;
  for (let i = 0; i <= total; i++) {
    const beyond = Math.max(0, i - rows) / tip;
    const u = Math.min(1, i / rows);
    const lead = at(u, (s) => s.lead);
    const trail = at(u, (s) => s.trail);
    const thick = at(u, (s) => s.thick) * Math.sqrt(Math.max(0, 1 - beyond * beyond));
    const z = at(u, (s) => s.z) + beyond * at(1, (s) => s.thick) * 1.1;
    const y = at(u, (s) => s.y ?? 0);
    const pull = 1 - 0.12 * beyond * beyond;
    const mid = (lead + trail) / 2;
    for (let j = 0; j < round; j++) {
      const a = (j / round) * Math.PI * 2;
      // Blunt ahead, sharp behind.
      const c = 0.5 + 0.5 * Math.cos(a);
      const profile = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.8) * (0.35 + 0.65 * Math.pow(c, 0.55));
      const x = trail + (lead - trail) * c;
      position.push(mid + (x - mid) * pull, y + profile * thick, z);
    }
  }
  for (let i = 0; i < total; i++) {
    for (let j = 0; j < round; j++) {
      const k = (j + 1) % round;
      const a = i * round;
      const b = a + round;
      index.push(a + j, a + k, b + k, a + j, b + k, b + j);
    }
  }
  const first = position.length / 3;
  position.push((stations[0].lead + stations[0].trail) / 2, stations[0].y ?? 0, stations[0].z);
  for (let j = 0; j < round; j++) index.push(first, (j + 1) % round, j);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A nozzle seen from behind: a lip, a dark throat and a glow deep in it. @param {Maker} m @param {V3} at the rim's middle @param {number} r @param {number} [deep] */
function nozzle(m, at, r, deep = 0.7) {
  m.add("steel", latheX([[0, r * 0.98], [-0.03 * r, r * 1.06], [0.06 * r, r * 1.08], [0.14 * r, r * 1.02]], 32), { at });
  m.add("dark", latheX([[0.02 * r, r], [deep * r, r * 0.62], [deep * r + 0.01, 0.001]].map(([x, q]) => /** @type {[number, number]} */ ([x, q])), 32), { at });
  m.add("glow", latheX([[-0.06 * r, r * 0.6], [-0.03 * r, r * 0.5], [0, 0.001]], 24), { at: [at[0] + deep * r * 0.9, at[1], at[2]] });
  m.jet([at[0], at[1], at[2]], r);
}

/** A ring of small bolts about y. @param {Maker} m @param {number} r @param {number} y @param {number} n @param {number} size */
function bolts(m, r, y, n, size) {
  for (let k = 0; k < n; k++) m.add("steel", ball(8, 6), { at: [Math.cos((k * 2 * Math.PI) / n) * r, y, Math.sin((k * 2 * Math.PI) / n) * r], size });
}

// ---- The fittings ------------------------------------------------------------------------------------

/** @type {Readonly<Record<string, (m: Maker, a: number, b: number) => void>>} */
const PARTS = {
  // Cockpits.
  bubble(m, a, b) {
    const l = dial(a, 0.32, 0.45, 0.8);
    const h = dial(b, 0.2, 0.34, 0.52);
    m.add("main", latheY([[1.13, -0.16], [1.13, 0.02], [1.08, 0.07], [0.98, 0.09]]), { size: [l, 1, 0.42] });
    m.add("second", hoop(0.045), { at: [0, 0.085, 0], size: [l * 1.0, 0.55, 0.42 * 1.0] });
    m.glass(new THREE.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, 0.07, 0], size: [l * 0.97, h, 0.42 * 0.97] });
    // Someone's seat.
    m.add("dark", loft([[0, 0.5, 0.5, 0.5, 3, 0], [1, 0.5, 0.5, 0.5, 3, 0]], [0.12, 0.26, 0.22], [0.3, 0.6], [0.3, 0.6]), { at: [-l * 0.42, 0.14, 0], turn: [0, 0, 0.25] });
    m.add("dark", block(0.14, 0.12, 0.34), { at: [l * 0.45, 0.1, 0] });
    m.add("glow", block(0.02, 0.05, 0.24), { at: [l * 0.45 - 0.07, 0.13, 0], turn: [0, 0, -0.4] });
  },
  canopy(m, a, b) {
    const l = dial(a, 0.6, 0.85, 1.3);
    const h = dial(b, 0.16, 0.27, 0.42);
    /** @type {import("../../core/build/loft.js").Step[]} */
    const shell = [[0, 0.2, 0.3, 0.06, 2.2, 0], [0.4, 0.5, 0.95, 0.06, 2.2, 0], [0.7, 0.44, 0.72, 0.06, 2.2, 0], [1, 0.12, 0.08, 0.06, 2, 0]];
    m.glass(loft(shell, [l * 2, h, 0.6], [0.3, 0.9], [0.26, 1]), { at: [0, 0.02, 0] });
    m.add("main", loft(shell, [l * 2.12, h * 0.42, 0.72], [0.3, 0.9], [0.26, 1]), { at: [0, -0.035, 0] });
    for (const t of [-0.28, 0.1, 0.42]) {
      const s = t < 0 ? 0.96 : t < 0.3 ? 1 : 0.86;
      m.add("second", new THREE.TorusGeometry(1, 0.045, 8, 24, Math.PI).rotateY(Math.PI / 2), { at: [t * l, 0, 0], size: [0.6, h * 0.97 * (t > 0.3 ? 0.8 : s), 0.3 * s] });
    }
    m.add("second", bar(8), { at: [-0.1 * l, h * 0.96, 0], size: [l * 0.7, 0.012, 0.018] });
  },
  bridge(m, a, b) {
    const w = dial(a, 0.55, 0.95, 1.5);
    const h = dial(b, 0.3, 0.52, 0.85);
    m.add("main", loft([[0, 0.42, 0.5, 0.5, 5, 0], [0.7, 0.5, 0.5, 0.5, 5, 0], [1, 0.44, 0.3, 0.5, 4, 0]], [0.95, h * 0.55, w], [0.1, 0.3], [0.12, 0.4]), { at: [-0.05, h * 0.22, 0] });
    m.glass(loft([[0, 0.46, 0.5, 0.5, 5, 0], [1, 0.5, 0.5, 0.5, 5, 0]], [0.62, h * 0.3, w * 0.86], [0.1, 0.3], [0.1, 0.3]), { at: [0.02, h * 0.62, 0] });
    m.add("main", loft([[0, 0.4, 0.5, 0.5, 5, 0], [0.7, 0.5, 0.5, 0.5, 5, 0], [1, 0.48, 0.4, 0.5, 5, 0]], [0.78, h * 0.2, w * 1.0], [0.12, 0.5], [0.12, 0.5]), { at: [0.05, h * 0.85, 0] });
    const posts = Math.max(3, Math.round(w * 5));
    for (let k = 0; k <= posts; k++) m.add("main", post(1, 6), { at: [0.325, h * 0.46, (k / posts - 0.5) * w * 0.82], size: [0.02, h * 0.34, 0.02] });
    m.add("second", block(0.5, 0.04, w * 0.5), { at: [-0.05, h * 0.97, 0] });
    m.add("dark", block(0.4, h * 0.26, w * 0.6), { at: [-0.05, h * 0.6, 0] });
    m.add("steel", post(0.3, 8), { at: [-0.2, h * 0.95, w * 0.25], size: [0.02, 0.32, 0.02] });
  },
  visor(m, a, b) {
    const w = dial(a, 0.6, 1.1, 1.7);
    const h = dial(b, 0.2, 0.36, 0.6);
    /** @type {import("../../core/build/loft.js").Step[]} */
    const s = [[0, 0.36, 0.5, 0.4, 2.6, 0], [0.5, 0.5, 0.7, 0.4, 2.6, 0], [1, 0.4, 0.36, 0.4, 2.4, 0]];
    m.add("main", loft(s, [0.9, h, w], [0.3, 0.9], [0.4, 1]), { at: [-0.05, 0.02, 0] });
    m.glass(loft(s, [0.9, h * 0.5, w * 0.97], [0.3, 0.9], [0.42, 1]), { at: [0.045, h * 0.2, 0] });
    m.add("second", loft(s, [0.93, h * 0.12, w * 1.02], [0.3, 0.9], [0.42, 1]), { at: [0.03, h * 0.47, 0] });
  },
  facets(m, a, b) {
    const l = dial(a, 0.3, 0.42, 0.7);
    const h = dial(b, 0.24, 0.42, 0.65);
    m.add("main", latheY([[1.15, -0.14], [1.16, 0.04], [1.06, 0.12], [0.94, 0.12]]), { size: [l, 1, 0.42] });
    m.glass(new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, 0.1, 0], size: [l * 0.93, h, 0.42 * 0.93] });
    // The cells' walls, as in an insect's eye.
    const cage = new THREE.IcosahedronGeometry(1, 1);
    const p = cage.getAttribute("position");
    /** @type {Set<string>} */
    const done = new Set();
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      for (let e = 0; e < 3; e++) {
        va.fromBufferAttribute(p, i + e);
        vb.fromBufferAttribute(p, i + ((e + 1) % 3));
        if (va.y < -0.05 || vb.y < -0.05) continue;
        const key = [va, vb].map((v) => v.toArray().map((x) => x.toFixed(2)).join()).sort().join("|");
        if (done.has(key)) continue;
        done.add(key);
        const s = [l * 0.95, h * 1.01, 0.4];
        const mid = va.clone().add(vb).normalize();
        m.add("main", tube([[va.x * s[0], 0.1 + va.y * s[1], va.z * s[2]], [mid.x * s[0], 0.1 + mid.y * s[1], mid.z * s[2]], [vb.x * s[0], 0.1 + vb.y * s[1], vb.z * s[2]]], 0.016, 6));
      }
    }
    cage.dispose();
  },
  tower(m, a, b) {
    const h = dial(a, 0.25, 0.6, 1.2);
    const r = dial(b, 0.24, 0.34, 0.52);
    m.add("main", latheY([[0.34, -0.12], [0.34, 0.02], [0.24, 0.1], [0.17, 0.3 * h + 0.1], [0.16, h - 0.08], [0.28, h], [r * 0.98, h + 0.05], [r, h + 0.1], [r * 0.9, h + 0.12]]));
    m.glass(new THREE.CylinderGeometry(r * 0.94, r * 0.86, r * 0.75, 28, 1, true), { at: [0, h + 0.1 + r * 0.37, 0] });
    m.add("dark", post(1, 18), { at: [0, h + 0.1, 0], size: [r * 0.4, r * 0.7, r * 0.4] });
    m.add("main", latheY([[r * 0.98, 0], [r * 1.04, 0.03], [r * 0.95, 0.09], [r * 0.4, 0.17], [0.001, 0.18]]), { at: [0, h + 0.08 + r * 0.75, 0] });
    m.add("second", hoop(0.05), { at: [0, h + 0.1, 0], size: r });
    m.add("glow", ball(10, 8), { at: [0, h + 0.27 + r * 0.75, 0], size: 0.035 });
  },

  // Wings.
  swept(m, a, b) {
    const s = dial(a, 0.55, 1.15, 2);
    const back = dial(b, -0.35, 0.42, 1.1);
    m.add("main", foil([{ z: 0, lead: 0.42, trail: -0.45, thick: 0.075 }, { z: s * 0.5, lead: 0.24 - back * 0.45, trail: -0.42 - back * 0.4, thick: 0.05 }, { z: s, lead: -0.02 - back, trail: -0.34 - back, thick: 0.028 }]));
    m.add("second", loft([[0, 0.3, 0.3, 0.3, 2, 0], [0.5, 0.5, 0.5, 0.5, 2, 0], [1, 0.3, 0.3, 0.3, 2, 0]], [0.62, 0.09, 0.09], [0.2, 1], [0.3, 1]), { at: [-0.16 - back, 0, s] });
    m.add("glow", ball(10, 8), { at: [0.16 - back, 0, s], size: 0.028 });
  },
  delta(m, a, b) {
    const s = dial(a, 0.45, 0.95, 1.7);
    const back = dial(b, 0.1, 0.62, 1.1);
    m.add("main", foil([{ z: 0, lead: 0.62, trail: -0.52, thick: 0.08 }, { z: s, lead: -0.26 - back * 0.2, trail: -0.56 - back * 0.12, thick: 0.022 }]));
    m.add("second", foil([{ z: s * 0.42, lead: -0.36 - back * 0.05, trail: -0.6 - back * 0.06, thick: 0.05 }, { z: s * 0.86, lead: -0.38 - back * 0.1, trail: -0.6 - back * 0.11, thick: 0.034 }]));
  },
  plank(m, a, b) {
    const s = dial(a, 0.7, 1.4, 2.3);
    const back = dial(b, -0.4, 0, 0.7);
    m.add("main", foil([{ z: 0, lead: 0.24, trail: -0.26, thick: 0.07 }, { z: s, lead: 0.15 - back, trail: -0.17 - back, thick: 0.035 }]));
    m.add("second", foil([{ z: s * 0.99, lead: 0.17 - back, trail: -0.19 - back, thick: 0.03, y: 0 }, { z: s * 1.06, lead: 0.06 - back, trail: -0.2 - back, thick: 0.018, y: 0.26 }]));
    m.add("steel", tube([[0.05, -0.18, 0.02], [0.03 - back * 0.3, -0.1, s * 0.25], [-back * 0.45, -0.02, s * 0.45]], 0.02));
  },
  gull(m, a, b) {
    const s = dial(a, 0.6, 1.2, 2);
    const back = dial(b, -0.3, 0.3, 0.9);
    m.add("main", foil([{ z: 0, lead: 0.36, trail: -0.4, thick: 0.08 }, { z: s * 0.42, lead: 0.26 - back * 0.3, trail: -0.36 - back * 0.3, thick: 0.06, y: 0.3 }, { z: s, lead: 0.0 - back, trail: -0.24 - back, thick: 0.026, y: 0.1 }]));
    m.add("second", ball(), { at: [-0.06 - back * 0.3, 0.3, s * 0.42], size: [0.36, 0.085, 0.085] });
  },
  ray(m, a, b) {
    const s = dial(a, 0.55, 1.05, 1.7);
    const back = dial(b, -0.1, 0.35, 0.9);
    const rays = 7;
    /** @type {V3[]} */
    const tips = [];
    for (let k = 0; k < rays; k++) {
      const u = k / (rays - 1);
      const angle = 1.32 - u * 1.15;
      const l = s * (0.8 + 0.28 * Math.sin(Math.PI * (0.25 + 0.6 * u)));
      tips.push([0.3 - 0.5 * u - back * 0.7 * (0.4 + 0.6 * (1 - angle / 1.4)) - Math.cos(angle) * l * 0.55 + (1 - u) * 0.18, 0.04 * Math.sin(u * 3), Math.sin(angle) * l]);
      const root = /** @type {V3} */ ([0.32 - 0.62 * u, 0, 0]);
      m.add("second", taper([root, [(root[0] * 0.55 + tips[k][0] * 0.45) + 0.03, 0.03, tips[k][2] * 0.5], tips[k]], 0.034, 0.012, 14));
    }
    // The web between them, two faces and a rim.
    const position = [];
    const index = [];
    const rows = 10;
    for (const side of [1, -1]) {
      for (let k = 0; k < rays; k++) {
        const u = k / (rays - 1);
        for (let r = 0; r <= rows; r++) {
          const v = (r / rows) * 0.94;
          const rx = 0.32 - 0.62 * u;
          const bow = 4 * v * (1 - v);
          position.push(rx + (tips[k][0] - rx) * v + 0.03 * bow, tips[k][1] * v + 0.022 * bow + side * 0.007, tips[k][2] * v);
        }
      }
    }
    const row = rows + 1;
    for (let q = 0; q < 2; q++) {
      const o = q * rays * row;
      for (let k = 0; k + 1 < rays; k++) {
        for (let r = 0; r < rows; r++) {
          const i = o + k * row + r;
          const f = q === 0 ? [i, i + 1, i + row + 1, i, i + row + 1, i + row] : [i, i + row + 1, i + 1, i, i + row, i + row + 1];
          index.push(...f);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    m.add("main", g);
    m.add("main", ball(), { at: [0, 0, 0.0], size: [0.42, 0.07, 0.09] });
  },
  fin(m, a, b) {
    const s = dial(a, 0.4, 0.8, 1.4);
    const back = dial(b, -0.2, 0.45, 0.95);
    m.add("main", foil([{ z: 0, lead: 0.42, trail: -0.42, thick: 0.07 }, { z: s * 0.3, lead: 0.18 - back * 0.3, trail: -0.42 - back * 0.2, thick: 0.05 }, { z: s, lead: -0.08 - back, trail: -0.42 - back * 0.9, thick: 0.026 }]));
    m.add("second", foil([{ z: s * 0.8, lead: -0.0 - back * 0.77, trail: -0.44 - back * 0.74, thick: 0.034 }, { z: s * 1.01, lead: -0.07 - back, trail: -0.44 - back * 0.92, thick: 0.03 }], 4));
  },
  sunwing(m, a, b) {
    const s = dial(a, 0.8, 1.5, 2.4);
    const back = dial(b, -0.4, 0, 0.6);
    m.add("steel", tube([[0, 0, 0], [-back * 0.5, 0, s * 0.5], [-back, 0, s * 1.01]], 0.03));
    const n = Math.max(2, Math.round(s * 2.2));
    for (let k = 0; k < n; k++) {
      const z = s * (0.17 + (0.83 * (k + 0.5)) / n);
      const w = (0.83 * s) / n - 0.035;
      const x = -back * (z / s);
      m.add("main", block(0.62, 0.03, w), { at: [x, 0, z] });
      m.add("dark", block(0.56, 0.036, w - 0.05), { at: [x, 0, z] });
      for (const q of [-0.14, 0, 0.14]) m.add("glow", block(0.008, 0.04, w - 0.06), { at: [x + q, 0, z] });
    }
    m.add("second", ball(), { size: 0.085 });
  },
  ringwing(m, a, b) {
    const r = dial(a, 0.32, 0.5, 0.85);
    const long = dial(b, 0.1, 0.17, 0.42);
    const line = /** @type {[number, number][]} */ ([]);
    for (let k = 0; k <= 20; k++) {
      const u = (k / 20) * Math.PI * 2;
      line.push([Math.cos(u) * long, r + Math.sin(u) * 0.045]);
    }
    m.add("main", latheX(line, 44), { at: [0, 0, r + 0.12] });
    m.add("second", foil([{ z: -0.05, lead: 0.12, trail: -0.14, thick: 0.05 }, { z: 0.16, lead: 0.1, trail: -0.12, thick: 0.04 }]));
    m.add("steel", block(0.04, r * 1.95, 0.03), { at: [0, 0, r + 0.12] });
    m.add("steel", block(0.04, 0.03, r * 1.95), { at: [0, 0, r + 0.12] });
    m.add("second", ball(), { at: [0, 0, r + 0.12], size: [0.2, 0.07, 0.07] });
  },

  // Engines: the flame leaves along -x.
  rocket(m, a, b) {
    const l = dial(a, 0.35, 0.6, 1.1);
    const r = dial(b, 0.2, 0.31, 0.44);
    m.add("main", latheX([[-l * 0.35, 0.17], [-l * 0.32, 0.215], [0.0, 0.24], [l * 0.45, 0.22], [l * 0.7, 0.12], [l * 0.76, 0.001]]));
    m.add("steel", latheX([[-0.5, r], [-0.38, r * 0.9], [-0.26, r * 0.62], [-l * 0.3 - 0.03, 0.12]], 32).translate(-Math.max(0, l * 0.3 - 0.18), 0, 0));
    const x = -0.5 - Math.max(0, l * 0.3 - 0.18);
    nozzle(m, [x, 0, 0], r, 1);
    m.add("second", band(0.09), { at: [l * 0.12, 0, 0], size: [0.24, 0.236, 0.236] });
    for (let k = 0; k < 4; k++) {
      const t = (k * Math.PI) / 2 + 0.785;
      m.add("steel", tube([[-l * 0.1, Math.sin(t) * 0.23, Math.cos(t) * 0.23], [-l * 0.3 - 0.06, Math.sin(t) * 0.27, Math.cos(t) * 0.27], [x + 0.2, Math.sin(t) * r * 0.72, Math.cos(t) * r * 0.72]], 0.022));
    }
  },
  greatbell(m, a, b) {
    const l = dial(a, 0.3, 0.5, 0.9);
    const r = dial(b, 0.3, 0.44, 0.62);
    m.add("main", latheX([[-0.06, 0.2], [0, 0.3], [l * 0.35, 0.33], [l * 0.7, 0.24], [l * 0.8, 0.001]]));
    m.add("steel", latheX([[-0.55, r], [-0.44, r * 0.95], [-0.28, r * 0.76], [-0.12, r * 0.42], [0, 0.17]], 36));
    for (let k = 1; k < 5; k++) {
      const x = -0.5 + k * 0.1;
      const q = [0.98, 0.93, 0.82, 0.64, 0.44][k];
      m.add("dark", band(0.035), { at: [x, 0, 0], size: r * (q + 0.02) });
    }
    nozzle(m, [-0.55, 0, 0], r, 1.1);
    m.add("second", band(0.12), { at: [l * 0.3, 0, 0], size: [0.3, 0.325, 0.325] });
  },
  ion(m, a, b) {
    const l = dial(a, 0.3, 0.5, 0.95);
    const r = dial(b, 0.22, 0.3, 0.42);
    m.add("main", latheX([[-0.3, r * 1.0], [-0.24, r * 1.12], [-0.1, r * 1.12], [-0.04, r * 0.92], [l * 0.5, r * 0.7], [l * 0.85, r * 0.3], [l * 0.9, 0.001]]));
    m.add("dark", latheX([[-0.27, 0.001], [-0.28, r * 0.97]], 32));
    for (const q of [0.28, 0.55, 0.82]) m.add("glow", band(0.05 / q), { at: [-0.285, 0, 0], size: [0.4 * r, r * q, r * q] });
    for (let k = 0; k < 8; k++) m.add("steel", block(0.03, r * 1.9, 0.014), { at: [-0.31, 0, 0], turn: [(k * Math.PI) / 8, 0, 0] });
    m.add("second", band(0.06), { at: [-0.17, 0, 0], size: r * 1.13 });
    m.jet([-0.31, 0, 0], r * 0.9);
  },
  nacelle(m, a, b) {
    const l = dial(a, 0.7, 1.05, 1.7);
    const r = dial(b, 0.16, 0.22, 0.32);
    m.add("main", latheX([[-l * 0.95, r * 0.62], [-l * 0.8, r * 0.86], [-l * 0.2, r], [l * 0.55, r], [l * 0.72, r * 0.96]]));
    m.add("glow", latheX([[l * 0.72, r * 0.92], [l * 0.84, r * 0.78], [l * 0.92, r * 0.45], [l * 0.945, 0.001]]));
    for (let k = 0; k < 6; k++) m.add("dark", tube([[l * 0.7, Math.sin(k) * r * 0.97, Math.cos(k) * r * 0.97], [l * 0.86, Math.sin(k + 0.5) * r * 0.76, Math.cos(k + 0.5) * r * 0.76], [l * 0.94, Math.sin(k + 1) * r * 0.2, Math.cos(k + 1) * r * 0.2]], 0.014, 10));
    m.add("second", band(0.12), { at: [l * 0.69, 0, 0], size: r * 0.98 });
    m.pair("glow", () => block(l * 0.9, r * 0.22, 0.02), { at: [0.02 * l, 0, r * 0.985] });
    m.add("steel", block(l * 1.0, r * 0.3, r * 0.5), { at: [-l * 0.1, r * 0.95, 0] });
    nozzle(m, [-l * 0.95, 0, 0], r * 0.6, 0.6);
  },
  jet(m, a, b) {
    const l = dial(a, 0.4, 0.68, 1.2);
    const r = dial(b, 0.2, 0.28, 0.4);
    m.add("main", latheX([[-l * 0.6, r * 0.72], [-l * 0.3, r * 0.95], [l * 0.2, r * 1.08], [l * 0.58, r], [l * 0.62, r * 0.9], [l * 0.58, r * 0.8]]));
    m.add("dark", latheX([[l * 0.4, 0.001], [l * 0.42, r * 0.82], [l * 0.6, r * 0.84]], 32));
    m.add("second", latheX([[l * 0.42, r * 0.3], [l * 0.55, r * 0.22], [l * 0.66, 0.001]]));
    for (let k = 0; k < 9; k++) m.add("steel", block(0.03, r * 0.82, 0.035), { at: [l * 0.44, Math.sin((k * 2 * Math.PI) / 9) * r * 0.42, Math.cos((k * 2 * Math.PI) / 9) * r * 0.42], turn: [-(k * 2 * Math.PI) / 9 + Math.PI / 2, 0, 0] });
    m.add("second", band(0.05), { at: [l * 0.6, 0, 0], size: r * 0.95 });
    m.add("steel", latheX([[-l * 0.82, r * 0.58], [-l * 0.6, r * 0.74], [-l * 0.5, r * 0.76]]));
    nozzle(m, [-l * 0.82, 0, 0], r * 0.6, 0.9);
  },
  slot(m, a, b) {
    const l = dial(a, 0.3, 0.5, 0.9);
    const w = dial(b, 0.55, 1.05, 1.7);
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 5, 0], [0.5, 0.5, 0.56, 0.56, 5, 0], [1, 0.4, 0.2, 0.2, 4, 0]], [l * 1.3, 0.32, w], [0.05, 0.12], [0.2, 0.9]), { at: [0.05, 0, 0] });
    const x = 0.05 - l * 0.65;
    m.add("dark", block(0.06, 0.24, w * 0.92), { at: [x - 0.005, 0, 0] });
    m.add("glow", block(0.04, 0.09, w * 0.84), { at: [x - 0.03, 0, 0] });
    const n = Math.max(3, Math.round(w * 4));
    for (let k = 0; k <= n; k++) m.add("steel", block(0.12, 0.27, 0.025), { at: [x - 0.03, 0, (k / n - 0.5) * w * 0.94] });
    m.add("steel", block(0.14, 0.03, w), { at: [x - 0.03, 0.14, 0] });
    m.add("steel", block(0.14, 0.03, w), { at: [x - 0.03, -0.14, 0] });
    m.add("second", block(l * 0.6, 0.05, w * 0.3), { at: [0.05, 0.17, 0] });
    const jets = Math.max(2, Math.round(w * 2.4));
    for (let k = 0; k < jets; k++) m.jet([x - 0.05, 0, ((k + 0.5) / jets - 0.5) * w * 0.86], 0.12);
  },
  hover(m, a, b) {
    const l = dial(a, 0.1, 0.18, 0.4);
    const r = dial(b, 0.34, 0.46, 0.66);
    const line = /** @type {[number, number][]} */ ([]);
    for (let k = 0; k <= 22; k++) {
      const u = (k / 22) * Math.PI * 2;
      line.push([Math.cos(u) * l, r + Math.sin(u) * 0.085]);
    }
    m.add("main", latheX(line, 44));
    m.add("glow", band(0.05, 44), { at: [-l * 0.9, 0, 0], size: [r, r, r] });
    m.add("steel", latheX([[-l * 0.5, 0.001], [-l * 0.5, 0.1], [l * 0.3, 0.16], [l * 1.1, 0.13], [l * 1.2, 0.001]]));
    for (let k = 0; k < 3; k++) m.add("steel", block(l * 0.8, r * 1.0, 0.05), { at: [0, Math.sin((k * 2 * Math.PI) / 3 + 0.5) * r * 0.5, Math.cos((k * 2 * Math.PI) / 3 + 0.5) * r * 0.5], turn: [Math.PI / 2 - ((k * 2 * Math.PI) / 3 + 0.5), 0, 0] });
    m.add("second", band(0.03, 44), { at: [l * 0.6, 0, 0], size: r * 1.14 });
    m.jet([-l * 0.7, 0, 0], r * 0.82);
  },
  cluster(m, a, b) {
    const l = dial(a, 0.3, 0.45, 0.85);
    const r = dial(b, 0.13, 0.17, 0.23);
    const far = r * 1.18;
    m.add("main", latheX([[-0.12, far + r * 0.8], [0, far + r * 0.95], [l * 0.5, far + r * 0.7], [l * 0.9, 0.12], [l * 0.95, 0.001]]));
    m.add("dark", latheX([[-0.1, 0.001], [-0.11, far + r * 0.75]], 32));
    for (let k = 0; k < 4; k++) {
      const t = (k * Math.PI) / 2 + 0.785;
      const y = Math.sin(t) * far;
      const z = Math.cos(t) * far;
      m.add("steel", latheX([[-0.45, r], [-0.34, r * 0.88], [-0.22, r * 0.6], [-0.1, r * 0.5]]), { at: [0, y, z] });
      nozzle(m, [-0.45, y, z], r, 1);
    }
    m.add("second", band(0.07), { at: [0.02, 0, 0], size: far + r * 0.93 });
  },

  // Weapons: they look ahead.
  repeater(m, a, b) {
    const l = dial(a, 0.5, 0.85, 1.4);
    const r = dial(b, 0.7, 1, 1.5);
    m.add("main", loft([[0, 0.4, 0.5, 0.5, 4, 0], [0.6, 0.5, 0.5, 0.5, 4, 0], [1, 0.36, 0.36, 0.4, 3, 0]], [0.62, 0.26 * r, 0.26 * r], [0.14, 0.6], [0.14, 0.6]), { at: [-0.1, 0.1 * r, 0] });
    // The barrels go round as it fires.
    m.moving("whirl", [0, 0.1 * r, 0], [1, 0, 0], (q) => {
      for (let k = 0; k < 5; k++) {
        const t = (k * 2 * Math.PI) / 5;
        q.add("steel", bar(10), { at: [0.2 + l / 2, Math.cos(t) * 0.052 * r, Math.sin(t) * 0.052 * r], size: [l, 0.024 * r, 0.024 * r] });
      }
      for (const x of [0.25, 0.2 + l * 0.55, 0.17 + l]) q.add("dark", latheX([[-0.03, 0.07], [-0.02, 0.088], [0.02, 0.088], [0.03, 0.07]], 20), { at: [x, 0, 0], size: [1, r, r] });
    }, 26);
    m.add("second", block(0.24, 0.05, 0.12 * r), { at: [-0.12, 0.24 * r, 0] });
    m.muzzle([0.22 + l, 0.152 * r, 0]);
  },
  cannon(m, a, b) {
    const l = dial(a, 0.5, 0.9, 1.5);
    const r = dial(b, 0.7, 1, 1.5);
    m.add("main", loft([[0, 0.3, 0.3, 0.3, 2.4, 0], [0.4, 0.5, 0.5, 0.5, 3, 0], [1, 0.36, 0.36, 0.36, 2.4, 0]], [0.7, 0.34 * r, 0.34 * r], [0.2, 0.9], [0.1, 0.5]), { at: [-0.12, 0.1 * r, 0] });
    m.moving("kick", [0.18, 0.1 * r, 0], [1, 0, 0], (q) => {
      q.add("steel", latheX([[-0.12, 0.085], [0, 0.085], [l * 0.7, 0.07], [l * 0.72, 0.1], [l * 0.95, 0.1], [l * 0.97, 0.085]]), { size: [1, r, r] });
      q.add("dark", latheX([[l * 0.7, 0.001], [l * 0.7, 0.06], [l * 0.972, 0.084]]), { at: [0.001, 0, 0], size: [1, r, r] });
      for (const x of [0.12, 0.24]) q.add("second", band(0.14), { at: [x, 0, 0], size: 0.09 * r });
    }, 0.14);
    m.muzzle([0.2 + l * 0.97, 0.1 * r, 0]);
  },
  turret(m, a, b) {
    const l = dial(a, 0.35, 0.65, 1.1);
    const r = dial(b, 0.7, 1, 1.5);
    m.add("steel", latheY([[0.42, -0.1], [0.42, 0.06], [0.36, 0.09], [0.3, 0.09]]));
    bolts(m, 0.38, 0.075, 10, 0.02);
    m.add("main", loft([[0, 0.38, 0.4, 0.5, 3.4, 0], [0.45, 0.5, 0.56, 0.5, 3.4, 0], [1, 0.34, 0.16, 0.46, 3, 0]], [0.72, 0.34, 0.6], [0.14, 0.6], [0.16, 0.7]), { at: [-0.02, 0.25, 0] });
    m.pair("steel", () => latheX([[0, 0.05], [l * 0.75, 0.042], [l * 0.77, 0.062], [l * 0.95, 0.062], [l * 0.97, 0.05]], 18), { at: [0.24, 0.26, 0.13], size: [1, r, r] });
    m.pair("dark", () => latheX([[0, 0.001], [0.004, 0.05]], 18), { at: [0.24 + l * 0.968, 0.26, 0.13], size: [1, r, r] });
    m.add("second", block(0.22, 0.06, 0.22), { at: [-0.14, 0.42, 0] });
    for (const z of [0.13, -0.13]) m.muzzle([0.26 + l * 0.97, 0.26, z]);
    m.add("glow", ball(10, 8), { at: [0.27, 0.37, 0], size: 0.032 });
  },
  lance(m, a, b) {
    const l = dial(a, 0.9, 1.5, 2.3);
    const r = dial(b, 0.7, 1, 1.5);
    m.add("main", loft([[0, 0.3, 0.3, 0.3, 2.6, 0], [0.3, 0.5, 0.5, 0.5, 3, 0], [1, 0.26, 0.26, 0.26, 2.4, 0]], [l * 0.62, 0.24 * r, 0.24 * r], [0.12, 0.8], [0.1, 0.5]), { at: [-l * 0.18, 0.08 * r, 0] });
    m.pair("steel", () => block(l * 0.72, 0.03 * r, 0.035 * r), { at: [l * 0.42, 0.08 * r, 0.055 * r] });
    m.add("glow", bar(10), { at: [l * 0.4, 0.08 * r, 0], size: [l * 0.68, 0.02 * r, 0.02 * r] });
    for (const u of [0.22, 0.44, 0.66]) m.add("second", block(0.05, 0.1 * r, 0.17 * r), { at: [l * u, 0.08 * r, 0] });
    m.add("steel", latheX([[0, 0.07], [0.05, 0.09], [0.1, 0.05]], 18), { at: [l * 0.74, 0.08 * r, 0], size: [1, r, r] });
    m.muzzle([l * 0.82, 0.08 * r, 0]);
  },
  rack(m, a, b) {
    const l = dial(a, 0.5, 0.75, 1.15);
    const r = dial(b, 0.75, 1, 1.4);
    m.add("main", block(l, 0.34 * r, 0.62 * r), { at: [0, 0.18 * r, 0] });
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 4; j++) {
        const at = /** @type {V3} */ ([l / 2 - 0.01, (0.1 + i * 0.16) * r, (j - 1.5) * 0.145 * r]);
        m.add("dark", latheX([[0.02, 0.001], [0.021, 0.056]], 16), { at, size: [1, r, r] });
        m.add("steel", band(0.12, 18), { at: [at[0] + 0.02, at[1], at[2]], size: 0.058 * r });
        m.add("second", latheX([[0, 0.04], [0.05, 0.03], [0.09, 0.001]], 14), { at, size: [1, r, r] });
        m.muzzle([at[0] + 0.1, at[1], at[2]]);
      }
    }
    m.add("second", block(l * 0.5, 0.04, 0.4 * r), { at: [-l * 0.1, 0.36 * r, 0] });
  },
  bay(m, a, b) {
    const l = dial(a, 0.6, 0.95, 1.5);
    const r = dial(b, 0.75, 1, 1.4);
    m.add("main", loft([[0, 0.36, 0.5, 0.4, 3, 0], [0.5, 0.5, 0.56, 0.4, 3.4, 0], [1, 0.36, 0.44, 0.4, 3, 0]], [l, 0.34 * r, 0.62 * r], [0.24, 0.9], [0.24, 0.9]), { at: [0, 0.1, 0] });
    m.add("dark", block(l * 0.7, 0.05, 0.1), { at: [0, 0.1 + 0.18 * r, 0] });
    m.pair("second", () => block(l * 0.7, 0.03, 0.17 * r), { at: [0, 0.1 + 0.185 * r, 0.14 * r], turn: [0.24, 0, 0] });
    for (const x of [-0.24, 0, 0.24]) m.add("steel", ball(14, 10), { at: [x * l, 0.1 + 0.175 * r, 0], size: [0.1 * l, 0.05, 0.045] });
    for (const x of [0.24, 0, -0.24]) m.muzzle([x * l, 0.2 + 0.18 * r, 0], [0, 1, 0]);
  },
  stinger(m, a, b) {
    const l = dial(a, 0.6, 1, 1.6);
    const r = dial(b, 0.7, 1, 1.5);
    m.add("main", ball(), { at: [-0.1, 0.12, 0], size: [0.3 * r, 0.2 * r, 0.22 * r] });
    /** @type {V3[]} */
    const line = [[-0.1, 0.16, 0], [0.16, 0.34, 0], [0.42 * l + 0.05, 0.36, 0], [0.72 * l, 0.22, 0]];
    m.add("main", taper(line, 0.14 * r, 0.075 * r));
    for (const [k, u] of [[0, 0.3], [1, 0.5], [2, 0.7]]) {
      const c = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p)));
      const p = c.getPointAt(u);
      const d = c.getTangentAt(u);
      m.add("second", band(0.16, 20), { at: [p.x, p.y, 0], turn: [0, 0, Math.atan2(d.y, d.x)], size: (0.125 - 0.018 * k) * r });
    }
    m.add("steel", taper([[0.7 * l, 0.23, 0], [0.85 * l, 0.16, 0], [1.05 * l, 0.07, 0]], 0.07 * r, 0.004));
    m.add("glow", ball(10, 8), { at: [0.72 * l, 0.27, 0], size: 0.04 * r });
    m.muzzle([1.04 * l, 0.075, 0]);
  },

  // Beams, stores and armour.
  eye(m, a, b) {
    const h = dial(a, 0, 0.12, 0.5);
    const r = dial(b, 0.2, 0.3, 0.42);
    m.add("main", latheY([[r * 1.15, -0.12], [r * 1.12, 0.02], [r * 0.7, h * 0.5 + 0.04], [r * 0.8, h + 0.02], [r * 1.1, h + 0.12], [r * 1.12, h + 0.2], [r * 0.95, h + 0.22]]));
    m.add("dark", latheY([[r * 0.96, 0.215], [r * 0.7, 0.13], [0.001, 0.12]]), { at: [0, h, 0] });
    m.add("glow", ball(), { at: [0, h + 0.16, 0], size: [r * 0.6, r * 0.42, r * 0.6] });
    m.add("second", hoop(0.07), { at: [0, h + 0.2, 0], size: r * 1.08 });
    m.extras.lens = [0, h + 0.3, 0];
    m.light([0, h + 0.25, 0], r * 1.1);
  },
  dish(m, a, b) {
    const h = dial(a, 0.08, 0.24, 0.6);
    const r = dial(b, 0.3, 0.46, 0.68);
    m.add("main", latheY([[0.22, -0.1], [0.22, 0.03], [0.1, 0.08], [0.085, h], [0.14, h + 0.04]]));
    m.add("main", latheY([[0.06, 0], [r * 0.5, 0.05], [r * 0.85, 0.15], [r, 0.26], [r * 0.985, 0.28]]), { at: [0, h, 0] });
    m.add("steel", latheY([[r * 0.985, 0.28], [r * 0.82, 0.17], [r * 0.48, 0.075], [0.001, 0.05]]), { at: [0, h, 0] });
    m.add("second", hoop(0.045), { at: [0, h + 0.275, 0], size: r });
    for (let k = 0; k < 3; k++) m.add("steel", tube([[Math.cos(k * 2.094) * r * 0.85, h + 0.18, Math.sin(k * 2.094) * r * 0.85], [Math.cos(k * 2.094) * r * 0.4, h + 0.36, Math.sin(k * 2.094) * r * 0.4], [0, h + 0.42, 0]], 0.014, 8));
    m.add("glow", ball(16, 12), { at: [0, h + 0.42, 0], size: 0.075 });
    m.extras.lens = [0, h + 0.46, 0];
    m.light([0, h + 0.44, 0], 0.3);
  },
  coil(m, a, b) {
    const h = dial(a, 0.35, 0.6, 1);
    const r = dial(b, 0.16, 0.24, 0.36);
    m.add("main", latheY([[r * 1.35, -0.12], [r * 1.3, 0.03], [r * 0.7, 0.1], [r * 0.45, 0.14], [r * 0.4, h * 0.94], [r * 0.7, h], [r * 0.6, h + 0.05], [0.001, h + 0.06]]));
    const n = Math.max(3, Math.round(h * 7));
    for (let k = 0; k < n; k++) m.add(k % 2 ? "second" : "steel", hoop(0.2, 28), { at: [0, 0.18 + ((h - 0.28) * k) / Math.max(1, n - 1), 0], size: r * (0.95 - (0.35 * k) / n) });
    m.add("glow", ball(), { at: [0, h + 0.13, 0], size: r * 0.5 });
    m.extras.lens = [0, h + 0.2, 0];
    m.light([0, h + 0.14, 0], r * 1.4);
  },
  tank(m, a, b) {
    const l = dial(a, 0.42, 0.42, 1);
    const n = Math.round(dial(b, 0, 1, 4));
    const r = 0.4;
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [l * 2, r * 2, r * 2], [Math.min(0.5, r / (l * 2)), 1], [Math.min(0.5, r / (l * 2)), 1]));
    for (let k = 0; k < n; k++) {
      const u = n === 1 ? 0 : (k / (n - 1) - 0.5) * 2 * Math.max(0.24, l - 0.36);
      const q = Math.sqrt(Math.max(0.05, 1 - (Math.max(0, Math.abs(u) - (l - r)) / r) ** 2));
      m.add("second", band(0.06, 36), { at: [u, 0, 0], size: r * q * 1.005 });
    }
    m.add("steel", latheX([[0, 0.12], [0.04, 0.12], [0.06, 0.05], [0.12, 0.05], [0.13, 0.001]]), { at: [l - 0.03, 0, 0] });
    m.add("steel", latheX([[0, 0.12], [0.04, 0.12], [0.06, 0.05], [0.1, 0.001]]).rotateY(Math.PI), { at: [-l + 0.03, 0, 0] });
  },
  drums(m, a, b) {
    const l = dial(a, 0.6, 1.05, 1.7);
    const n = Math.round(dial(b, 1, 2, 4));
    for (const z of [0.2, -0.2]) {
      m.add("main", loft([[0, 0.5, 0.5, 0.5, 2, 0], [1, 0.5, 0.5, 0.5, 2, 0]], [l, 0.38, 0.38], [0.12, 0.9], [0.12, 0.9]), { at: [0, 0.06, z] });
      for (let k = 0; k < n; k++) m.add("second", band(0.05), { at: [((k + 0.5) / n - 0.5) * l * 0.8, 0.06, z], size: 0.192 });
      m.add("steel", post(1, 12), { at: [l * 0.3, 0.24, z], size: [0.05, 0.06, 0.05] });
    }
    m.add("steel", tube([[l * 0.3, 0.29, 0.2], [l * 0.33, 0.34, 0], [l * 0.3, 0.29, -0.2]], 0.022));
    m.add("dark", block(l * 0.6, 0.16, 0.2), { at: [0, -0.02, 0] });
  },
  crate(m, a, b) {
    const l = dial(a, 0.6, 0.95, 1.5);
    const h = dial(b, 0.3, 0.44, 0.7);
    m.add("main", block(l, h, 0.62), { at: [0, h * 0.3, 0] });
    const n = Math.max(2, Math.round(l * 3));
    for (let k = 0; k <= n; k++) m.add("steel", block(0.05, h * 1.07, 0.665), { at: [(k / n - 0.5) * l * 0.92, h * 0.3, 0] });
    m.pair("second", () => block(l * 0.34, h * 0.4, 0.03), { at: [0, h * 0.32, 0.325] });
    m.add("steel", block(l * 0.8, 0.04, 0.08), { at: [0, h * 0.82, 0] });
  },
  garden(m, a, b) {
    const l = dial(a, 0.4, 0.48, 0.95);
    const h = dial(b, 0.3, 0.5, 0.8);
    m.add("main", latheY([[1.1, -0.14], [1.12, 0.03], [1.05, 0.1], [0.96, 0.1]]), { size: [l, 1, 0.48] });
    m.add("rubber", latheY([[0.001, 0.1], [0.97, 0.07]]), { size: [l, 1, 0.48] });
    m.glass(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, 0.08, 0], size: [l * 0.95, h, 0.455] });
    // Something grows in it.
    const leaves = 9;
    for (let k = 0; k < leaves; k++) {
      const t = k * 2.4;
      const far = 0.12 + 0.5 * Math.sqrt(k / leaves);
      const tall = h * (0.72 - 0.42 * (k / leaves)) * (0.85 + 0.3 * ((k * 7) % 5) * 0.2);
      const x = Math.cos(t) * far * l * 0.9;
      const z = Math.sin(t) * far * 0.42;
      m.add("rubber", tube([[x * 0.8, 0.06, z * 0.8], [x * 0.95, 0.06 + tall * 0.5, z * 0.95], [x, 0.08 + tall, z]], 0.012, 6));
      m.kit.add(ball(10, 8).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, 0.08 + tall, z), new THREE.Quaternion(), new THREE.Vector3(0.1, 0.075, 0.09))), { main: new THREE.Color().setHSL(0.25 + 0.03 * (k % 4), 0.55, 0.3), second: SECOND, finish: TRIM.rubber });
    }
    for (let k = 0; k < 3; k++) m.add("second", new THREE.TorusGeometry(1, 0.03, 8, 28, Math.PI).rotateY((k * Math.PI) / 3), { at: [0, 0.08, 0], size: [l * 0.96, h * 1.01, 0.46] });
  },
  plating(m, a, b) {
    const l = dial(a, 0.6, 0.95, 1.6);
    const w = dial(b, 0.5, 0.8, 1.3);
    m.add("main", loft([[0, 0.4, 0.5, 0.5, 6, 0], [0.12, 0.5, 0.5, 0.5, 6, 0], [0.85, 0.5, 0.5, 0.5, 6, 0], [1, 0.32, 0.5, 0.5, 6, 0]], [l, 0.2, w], [0.05, 0.3], [0.05, 0.3]), { at: [0, 0.02, 0] });
    m.add("second", loft([[0, 0.4, 0.5, 0.5, 6, 0], [1, 0.36, 0.5, 0.5, 6, 0]], [l * 0.62, 0.08, w * 0.6], [0.06, 0.4], [0.06, 0.4]), { at: [-l * 0.03, 0.125, 0] });
    for (const x of [-0.4, 0, 0.38]) m.pair("steel", () => ball(10, 6), { at: [x * l, 0.115, w * (x > 0.3 ? 0.36 : 0.42)], size: [0.035, 0.02, 0.035] });
  },
  scales(m, a, b) {
    const l = dial(a, 0.7, 1.1, 1.8);
    const w = dial(b, 0.45, 0.7, 1.15);
    const n = Math.max(3, Math.round(l * 3.6));
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const s = 0.72 + 0.28 * Math.sin(Math.PI * (0.2 + 0.7 * u));
      m.add(k % 2 ? "second" : "main", loft([[0, 0.5, 0.6, 0.3, 2.2, 0], [0.6, 0.5, 0.55, 0.3, 2.2, 0], [1, 0.1, 0.16, 0.2, 2, 0]], [(l / n) * 2.3, 0.2 * s, w * s], [0.16, 0.8], [0.36, 1]).rotateY(Math.PI), { at: [(u - 0.5) * l * 0.8, 0.04 + 0.03 * u, 0], turn: [0, 0, -0.13] });
    }
  },
  ram(m, a, b) {
    const l = dial(a, 0.4, 0.7, 1.2);
    const w = dial(b, 0.5, 0.85, 1.4);
    m.add("main", loft([[0, 0.5, 0.5, 0.5, 4, 0], [0.4, 0.42, 0.4, 0.4, 3, 0], [1, 0.06, 0.05, 0.05, 2, 0]], [l, 0.55, w], [0.06, 0.3], [0.08, 0.9]), { at: [l * 0.3, 0.1, 0] });
    m.pair("steel", () => taper([[0, 0, 0], [l * 0.35, 0.02, 0.03], [l * 0.75, 0.0, -0.05]], 0.075, 0.006), { at: [l * 0.05, 0.12, w * 0.4] });
    m.add("second", loft([[0, 0.5, 0.5, 0.5, 4, 0], [1, 0.46, 0.46, 0.46, 4, 0]], [0.12, 0.6, w * 1.06], [0.2, 0.5], [0.2, 0.5]), { at: [-0.02, 0.1, 0] });
  },

  // Details.
  lamp(m, a, b) {
    const h = dial(a, 0.02, 0.24, 1);
    const r = dial(b, 0.14, 0.24, 0.4);
    m.add("steel", latheY([[0.2, -0.08], [0.2, 0.03], [0.08, 0.07], [0.07, h], [r * 0.8, h + 0.05], [r, h + 0.1], [r * 0.9, h + 0.12]]));
    m.add("glow", ball(), { at: [0, h + 0.1 + r * 0.25, 0], size: [r * 0.85, r * 0.8, r * 0.85] });
    m.light([0, h + 0.1 + r * 0.3, 0], r * 2);
  },
  beacon(m, a, b) {
    const l = dial(a, 0.3, 0.6, 1.4);
    const h = dial(b, 0.08, 0.16, 0.34);
    m.add("main", loft([[0, 0.4, 0.5, 0.5, 3, 0], [1, 0.4, 0.5, 0.5, 3, 0]], [l, 0.12, 0.32], [0.3, 0.9], [0.3, 0.9]), { at: [0, 0.01, 0] });
    m.add("glow", loft([[0, 0.5, 0.5, 0.2, 2, 0], [1, 0.5, 0.5, 0.2, 2, 0]], [l * 0.78, h * 1.4, 0.2], [0.4, 1], [0.4, 1]), { at: [0, 0.06, 0] });
    m.light([0, h, 0], 0.26);
  },
  searchlight(m, a, b) {
    const l = dial(a, 0.35, 0.55, 0.95);
    const r = dial(b, 0.16, 0.24, 0.38);
    m.add("steel", post(0.8, 14), { at: [0, -0.08, 0], size: [0.1, 0.2, 0.1] });
    m.add("main", latheX([[-l * 0.5, 0.001], [-l * 0.46, r * 0.5], [-l * 0.1, r * 0.9], [l * 0.4, r], [l * 0.45, r * 1.08], [l * 0.5, r]]), { at: [0.02, 0.1 + r * 0.7, 0] });
    m.add("glow", latheX([[0, r * 0.95], [0.05, r * 0.6], [0.07, 0.001]]), { at: [0.02 + l * 0.46, 0.1 + r * 0.7, 0] });
    m.light([0.1 + l * 0.5, 0.1 + r * 0.7, 0], r * 1.8);
  },
  aerial(m, a, b) {
    const h = dial(a, 0.4, 0.95, 2);
    const lean = dial(b, -0.5, 0, 0.8) * h;
    m.add("main", latheY([[0.1, -0.06], [0.1, 0.04], [0.05, 0.1], [0.03, 0.18]]));
    m.add("steel", taper([[0, 0.1, 0], [-lean * 0.3, h * 0.55, 0], [-lean, h, 0]], 0.022, 0.007));
    m.add("glow", ball(12, 8), { at: [-lean, h + 0.015, 0], size: 0.034 });
    m.add("steel", block(0.012, 0.012, 0.3), { at: [-lean * 0.45, h * 0.66, 0] });
    m.add("steel", block(0.012, 0.012, 0.2), { at: [-lean * 0.62, h * 0.78, 0] });
  },
  radar(m, a, b) {
    const h = dial(a, 0.12, 0.36, 0.9);
    const r = dial(b, 0.24, 0.38, 0.6);
    m.add("steel", latheY([[0.14, -0.06], [0.14, 0.04], [0.05, 0.08], [0.045, h]]));
    const turn = /** @type {V3} */ ([0, 0, -1.05]);
    m.add("main", latheY([[0.03, 0], [r * 0.6, 0.06], [r, 0.2], [r * 0.98, 0.215]]), { at: [0, h, 0], turn });
    m.add("steel", latheY([[r * 0.98, 0.215], [r * 0.58, 0.085], [0.001, 0.03]]), { at: [0, h, 0], turn });
    m.add("steel", post(1, 8), { at: [0, h, 0], turn, size: [0.012, 0.3, 0.012] });
    m.add("second", ball(12, 8), { at: [Math.sin(1.05) * 0.31, h + Math.cos(1.05) * 0.31, 0], size: 0.036 });
  },
  porthole(m, a, b) {
    const w = dial(a, 0.05, 0.09, 0.2);
    const h = dial(b, 0.02, 0.06, 0.24);
    m.add("steel", latheY([[0.32 + w, -0.1], [0.32 + w, h * 0.6], [0.3 + w * 0.7, h], [0.31, h], [0.3, h * 0.4]]));
    m.add("glow", latheY([[0.31, h * 0.4], [0.2, h * 0.5], [0.001, h * 0.55]]));
    bolts(m, 0.31 + w * 0.6, h * 0.92, 8, 0.02);
  },
  windows(m, a, b) {
    const l = dial(a, 0.5, 1.15, 2.4);
    const h = dial(b, 0.08, 0.14, 0.3);
    m.add("steel", block(l, 0.07, h + 0.09), { at: [0, -0.005, 0] });
    const n = Math.max(2, Math.round(l * 5));
    for (let k = 0; k < n; k++) m.add("glow", block((l / n) * 0.66, 0.05, h), { at: [((k + 0.5) / n - 0.5) * l * 0.95, 0.018, 0] });
  },
  vent(m, a, b) {
    const l = dial(a, 0.4, 0.8, 1.6);
    const w = dial(b, 0.3, 0.55, 1);
    m.add("main", block(l, 0.12, w), { at: [0, 0, 0] });
    m.add("dark", block(l * 0.86, 0.12, w * 0.8), { at: [0, 0.012, 0] });
    const n = Math.max(3, Math.round(l * 9));
    for (let k = 0; k < n; k++) m.add("steel", block(0.018, 0.1, w * 0.8), { at: [((k + 0.5) / n - 0.5) * l * 0.82, 0.045, 0], turn: [0, 0, 0.6] });
  },
  intake(m, a, b) {
    const l = dial(a, 0.45, 0.8, 1.5);
    const h = dial(b, 0.2, 0.34, 0.6);
    m.add("main", loft([[0, 0.12, 0.1, 0.4, 3, 0], [0.5, 0.42, 0.6, 0.4, 3.4, 0], [1, 0.5, 0.9, 0.4, 4, 0]], [l, h, 0.56], [0.2, 0.9], [0.04, 0.12]), { at: [0, 0.04, 0] });
    m.add("dark", block(0.04, h * 0.82, 0.44), { at: [l * 0.5, h * 0.42, 0] });
    for (const z of [-0.12, 0, 0.12]) m.add("steel", block(0.05, h * 0.8, 0.014), { at: [l * 0.505, h * 0.42, z] });
    m.add("second", loft([[0, 0.5, 0.5, 0.5, 4, 0], [1, 0.5, 0.5, 0.5, 4, 0]], [0.06, 0.05, 0.6], [0.3, 0.8], [0.3, 0.8]), { at: [l * 0.49, h * 0.96, 0] });
  },
  pipe(m, a, b) {
    const l = dial(a, 0.5, 1, 2.2);
    const h = dial(b, 0.08, 0.16, 0.5);
    m.add("main", tube([[-l / 2, -0.08, 0], [-l / 2, h * 0.7, 0], [-l / 2 + 0.12, h, 0], [0, h, 0], [l / 2 - 0.12, h, 0], [l / 2, h * 0.7, 0], [l / 2, -0.08, 0]], 0.055, 40));
    for (const x of [-l / 2, l / 2]) m.add("steel", hoop(0.3, 20), { at: [x, 0.01, 0], size: 0.07 });
    for (const x of [-0.22, 0.22]) m.add("steel", band(0.2, 20), { at: [x * l, h, 0], size: 0.06 });
  },
  collar(m, a, b) {
    const r = 0.5;
    const w = dial(a, 0.04, 0.08, 0.2);
    const h = dial(b, 0.03, 0.08, 0.3);
    m.add("main", latheY([[r + w, -0.12], [r + w, h * 0.8], [r + w * 0.6, h], [r - w * 0.4, h], [r - w, h * 0.7], [r - w, -0.12]], 44));
    for (let k = 0; k < 12; k++) m.add("second", block(w * 1.1, 0.03, 0.07), { at: [Math.cos((k * Math.PI) / 6) * r, h, Math.sin((k * Math.PI) / 6) * r], turn: [0, (-k * Math.PI) / 6, 0] });
  },
  leg(m, a, b) {
    const l = dial(a, 0.6, 1, 1.7);
    const curl = dial(b, 0.1, 0.6, 1.2);
    // Out from the skin, then bent round to the foot; three claws at the end.
    m.add("main", latheY([[0.2, -0.1], [0.2, 0.06], [0.15, 0.12], [0.12, 0.14]]));
    const knee = /** @type {V3} */ ([0.22 * l, 0.42 * l, 0]);
    const ankle = /** @type {V3} */ ([0.22 * l - curl * 0.12 * l, 0.8 * l, 0]);
    m.add("main", taper([[0, 0.1, 0], [0.12 * l, 0.24 * l, 0], knee], 0.12, 0.1));
    for (const u of [0.3, 0.5, 0.7]) m.add("second", hoop(0.24, 22), { at: [knee[0] * u, 0.1 + (knee[1] - 0.1) * u, 0], turn: [0, 0, -0.5], size: 0.12 });
    m.add("steel", ball(18, 12), { at: knee, size: 0.125 });
    m.add("main", taper([knee, [(knee[0] + ankle[0]) / 2 + 0.03, 0.62 * l, 0], ankle], 0.1, 0.13));
    m.add("steel", ball(18, 12), { at: ankle, size: 0.13 });
    for (let k = 0; k < 3; k++) {
      const t = (k * 2 * Math.PI) / 3;
      const c = Math.cos(t);
      const s = Math.sin(t);
      m.add("dark", taper([[ankle[0] + c * 0.06, ankle[1], s * 0.06], [ankle[0] + c * 0.2, ankle[1] + 0.13 * l, s * 0.2], [ankle[0] + c * 0.03 * (2 - curl), ankle[1] + 0.34 * l, s * 0.03 * (2 - curl)]], 0.062, 0.008));
    }
  },
  skid(m, a, b) {
    const l = dial(a, 0.6, 1.1, 1.9);
    const h = dial(b, 0.2, 0.42, 0.9);
    m.add("steel", tube([[-l * 0.55, h - 0.05, 0], [-l * 0.45, h, 0], [0, h, 0], [l * 0.42, h, 0], [l * 0.58, h - 0.12, 0]], 0.04, 30));
    for (const x of [-0.26, 0.26]) {
      m.add("main", taper([[x * l * 0.8, -0.08, 0], [x * l, h * 0.5, 0], [x * l, h, 0]], 0.06, 0.036));
      m.add("second", ball(12, 8), { at: [x * l, h, 0], size: 0.062 });
    }
  },
  horn(m, a, b) {
    const h = dial(a, 0.4, 0.85, 1.7);
    const c = dial(b, -0.4, 0.3, 1);
    m.add("second", latheY([[0.2, -0.08], [0.2, 0.03], [0.15, 0.08], [0.12, 0.08]]));
    m.add("main", taper([[0, 0, 0], [0.02 * h, h * 0.4, 0], [-c * 0.18 * h, h * 0.78, 0], [-c * 0.5 * h, h, 0]], 0.145, 0.006, 26));
    for (const u of [0.18, 0.3, 0.42]) m.add("main", hoop(0.2, 22), { at: [0.02 * h * u, h * u, 0], size: 0.145 * (1 - u * 0.85) + 0.012 });
  },
  crest(m, a, b) {
    const l = dial(a, 0.6, 1.1, 2);
    const h = dial(b, 0.25, 0.5, 1);
    const n = Math.max(4, Math.round(l * 5));
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const tall = h * (0.4 + 0.6 * Math.sin(Math.PI * (0.15 + 0.75 * u)));
      const x = (u - 0.5) * l * 0.86;
      m.add(k % 2 ? "second" : "main", taper([[x, -0.06, 0], [x - tall * 0.12, tall * 0.55, 0], [x - tall * 0.5, tall, 0]], 0.07, 0.006, 12).scale(1, 1, 0.7));
    }
    m.add("main", ball(), { size: [l * 0.5, 0.07, 0.07] });
  },
  hatch(m, a, b) {
    const l = dial(a, 0.45, 0.72, 1.3);
    const w = dial(b, 0.45, 0.66, 1.2);
    m.add("steel", block(l, 0.1, w), { at: [0, 0, 0] });
    m.add("main", block(l * 0.88, 0.12, w * 0.86), { at: [0, 0.012, 0] });
    m.add("dark", hoop(0.16, 24), { at: [0, 0.085, 0], size: Math.min(l, w) * 0.2 });
    m.add("dark", block(Math.min(l, w) * 0.38, 0.02, 0.025), { at: [0, 0.085, 0] });
    for (const x of [-0.3, 0.3]) m.add("second", block(0.1, 0.05, 0.06), { at: [x * l, 0.06, w * 0.44] });
  },
};

/** @type {Map<string, PartMesh>} */
const made = new Map();

/**
 * A fitting at size 1, drawn out by its dials. Kept: do not change what is given.
 * @param {string} kind @param {number} a @param {number} b
 * @returns {PartMesh}
 */
export function partMesh(kind, a, b) {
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

export const drawnParts = () => Object.keys(PARTS);
