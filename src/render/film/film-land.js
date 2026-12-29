// @ts-check
// The ground of the introduction's shore: a plain by a bay that opens to the right, hills and mountains behind it, a
// headland across it, and an arch of rock that stands in the sea through all the ages. Pure numbers but for the meshes.

import * as THREE from "three";

const hash2 = (/** @type {number} */ x, /** @type {number} */ y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth noise, 0..1. @param {number} x @param {number} y */
export function soft(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let [u, v] = [x - i, y - j];
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return (hash2(i, j) * (1 - u) + hash2(i + 1, j) * u) * (1 - v) + (hash2(i, j + 1) * (1 - u) + hash2(i + 1, j + 1) * u) * v;
}
/** @param {number} x @param {number} y @param {number} n */
export function rough(x, y, n) {
  let [s, a] = [0, 0.5];
  for (let k = 0; k < n; k++) {
    s += a * soft(x, y);
    [x, y] = [x * 1.62 + y * 1.21 + 5.2, -x * 1.21 + y * 1.62 + 1.3];
    a *= 0.5;
  }
  return s;
}
const step01 = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Where the sea begins, metres to the right, this far ahead.
 * @param {number} d
 */
export const edgeAt = (d) => 26 - 0.13 * d + 9 * Math.sin(d * 0.017) + 225 * Math.exp(-(((d - 790) / 210) ** 2)) + 9 * (soft(d * 0.05, 3) - 0.5) + 60 * step01(1100, 3000, d);

/**
 * How high the ground is, metres above the sea. The camera stands on a rise at 0, 0 and looks along -z.
 * @param {number} x @param {number} z
 */
export function groundAt(x, z) {
  const d = -z;
  const e = edgeAt(d) - x;
  if (e < 0) return Math.max(-14, e * 0.10);
  let h = 1.7 * (1 - Math.exp(-e / 14)) + 0.008 * Math.min(e, 400);
  h += (rough(x * 0.05, z * 0.05, 3) - 0.42) * 1.5 * step01(0, 20, e);
  // The rise the camera is on.
  h += 9 * Math.exp(-((x + 4) ** 2 + (d - 2) ** 2) / 520);
  h += rough(x * 0.0065 + 4, z * 0.0065, 5) * 95 * step01(150, 620, e);
  const ridge = 1 - Math.abs(2 * rough(x * 0.00095 + 1.7, z * 0.00095, 6) - 1);
  h += ridge * ridge * 640 * step01(1200, 3800, d) * step01(0, 1500, e);
  return h;
}

/** Its mesh: fine by the camera and coarse far off. */
export function landMesh() {
  const [ROUND, OUT] = [400, 400];
  const position = new Float32Array((ROUND + 1) * (OUT + 1) * 3);
  const normal = new Float32Array(position.length);
  const index = new Uint32Array(ROUND * OUT * 6);
  let n = 0;
  for (let j = 0; j <= OUT; j++) {
    const r = 1.2 * Math.exp((Math.log(9000 / 1.2) * j) / OUT);
    for (let i = 0; i <= ROUND; i++) {
      const a = -1.0 + (1.9 * i) / ROUND;
      const [x, z] = [Math.sin(a) * r, -Math.cos(a) * r];
      const k = (j * (ROUND + 1) + i) * 3;
      const e = Math.max(0.12, r * 0.006);
      const y = groundAt(x, z);
      // (Two samples, not four: it is made while the film waits.)
      const [gx, gz] = [(groundAt(x + e, z) - y) / e, (groundAt(x, z + e) - y) / e];
      const l = Math.hypot(gx, 1, gz);
      position[k] = x;
      position[k + 1] = y;
      position[k + 2] = z;
      normal[k] = -gx / l;
      normal[k + 1] = 1 / l;
      normal[k + 2] = -gz / l;
      if (i === ROUND || j === OUT) continue;
      const o = j * (ROUND + 1) + i;
      for (const v of [o, o + 1, o + ROUND + 1, o + 1, o + ROUND + 2, o + ROUND + 1]) index[n++] = v;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Where the arch stands: its two feet, and how high it is. */
export const ARCH = Object.freeze({ x: 62, z: -560, wide: 64, tall: 74 });

/** An arch of rock and a stack beside it, worn by the sea. */
export function archMesh() {
  /** @type {THREE.BufferGeometry[]} */
  const parts = [];
  const worn = (/** @type {THREE.BufferGeometry} */ g, /** @type {number} */ much) => {
    const p = g.getAttribute("position");
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const s = (rough(x * 0.07 + 9, y * 0.16 + z * 0.07, 4) - 0.46) * much;
      const l = Math.hypot(x, z) || 1;
      p.setXYZ(k, x + (x / l) * s, y + s * 0.4, z + (z / l) * s + s * 0.5);
    }
    g.computeVertexNormals();
    return g.toNonIndexed();
  };
  const line = new THREE.CatmullRomCurve3([[-0.58, -0.16], [-0.5, 0.35], [-0.30, 0.78], [0.02, 0.96], [0.32, 0.74], [0.42, 0.34], [0.46, -0.16]].map(([x, y]) => new THREE.Vector3(x * ARCH.wide, y * ARCH.tall, 0)));
  const tube = new THREE.TubeGeometry(line, 60, 1, 18, false);
  const p = tube.getAttribute("position");
  for (let j = 0; j <= 60; j++) {
    const c = line.getPointAt(j / 60);
    const thick = 7 + 8 * Math.abs(j / 30 - 1) ** 1.6 + (j < 30 ? 3 : 0);
    for (let i = 0; i <= 18; i++) {
      const k = j * 19 + i;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * thick, c.y + (p.getY(k) - c.y) * thick, c.z + (p.getZ(k) - c.z) * thick * 1.2);
    }
  }
  parts.push(worn(tube, 13));
  parts.push(worn(new THREE.CylinderGeometry(4, 11, 46, 16, 14).translate(ARCH.wide * 0.98, 12, 8), 8));
  const count = parts.reduce((s, g) => s + g.getAttribute("position").count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal"]) {
    const all = new Float32Array(count * 3);
    let at = 0;
    for (const g of parts) {
      all.set(/** @type {Float32Array} */ (g.getAttribute(name).array), at);
      at += g.getAttribute(name).array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return out.translate(ARCH.x, 0, ARCH.z);
}
