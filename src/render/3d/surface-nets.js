// @ts-check
// Surface nets: the field's zero surface as a triangle mesh. Pure (no three), for the mesh worker.
//
// Chosen over marching cubes: smoother vertices (one per cell, at the mean of its edge crossings, then
// snapped onto the surface with one Newton step), and watertight for a closed field. A cell where two
// sheets of surface pass (its inside corners fall into separate groups along the cell's edges) gets one
// vertex per group, and each quad takes the vertex of the group holding the inside end of its edge, so
// every edge of the mesh is shared by exactly two triangles.
// Only a narrow band is evaluated: the grid is cut into bricks of 8 cells, and a brick whose centre is
// further from the surface than its half-diagonal (with a margin, since the field is only nearly a
// distance) cannot hold any of it. Normals come from the field's gradient, not from the triangles.
// This meshes one field as one surface; a creature's skin, whose limbs each have their own, is `limb-nets.js`.

import { evalField } from "../../core/anatomy/field.js";

/** @typedef {import("../../core/anatomy/field.js").Field} Field */

/**
 * @typedef {object} Mesh
 * @property {Float32Array} positions
 * @property {Float32Array} normals
 * @property {Uint32Array} indices
 * @property {number} cell grid spacing
 * @property {number} ms time taken
 */

/** Cells per brick edge: small bricks keep the band of evaluated cells thin. */
const B = 4;
/**
 * How near, as a share of its half-diagonal, a brick's centre must be to the surface to be meshed. The
 * field is a lower bound of the true distance (see `Field.floor`), so a little over 1 is safe.
 */
const MARGIN = 1.25;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * Cells along the longest axis for a body: fine enough to put several cells across its typical
 * thickness (6 for a draft, 10 for the editor's skin while a drag goes on, 14 when refined), within a budget of vertices
 * over its skin that bounds the cost. The editor's live skin is near the refined one, so letting go changes nothing the eye
 * catches; its body follows the pointer without waiting for it (`CreatureMesh.carrySkin`).
 * @param {import("../../core/anatomy/build.js").Anatomy} anatomy
 * @param {"draft" | "live" | "refine"} quality
 */
export function resolutionFor(anatomy, quality) {
  const t = anatomy.spine.radii.map((r, i) => 2 * Math.min(r, anatomy.spine.depths[i])).sort((a, b) => a - b);
  const q = QUALITY[quality];
  // The cell for the body's thickness, but no finer than a vertex budget over its skin allows.
  const area = skinArea(anatomy);
  const h = Math.max(t[Math.floor(t.length / 2)] / q.across, Math.sqrt(area / q.vertices));
  const want = longestSide(anatomy) / h;
  return Math.round(Math.min(q.most, Math.max(q.least, want)));
}

/** Cells across the body's thickness, the skin's vertex budget, and the least and most cells along the longest side. */
const QUALITY = Object.freeze({
  draft: { across: 6, vertices: 1100, least: 28, most: 64 },
  live: { across: 10, vertices: 4500, least: 52, most: 128 },
  refine: { across: 14, vertices: 9000, least: 72, most: 180 },
});

/**
 * Roughly the skin's area, from the primitives.
 * @param {import("../../core/anatomy/build.js").Anatomy} anatomy
 */
function skinArea(anatomy) {
  let area = 0;
  for (const p of anatomy.prims) {
    if (p.op === "sub") continue;
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
    if (p.kind === "tube") area += Math.PI * ((p.ea[0] + p.ea[1] + p.eb[0] + p.eb[1]) / 2) * len;
    else if (p.kind === "cone") area += Math.PI * (p.ra + p.rb) * len;
    else area += 4 * Math.PI * Math.cbrt(p.r[0] * p.r[1] * p.r[2]) ** 2 * 0.5;
  }
  return area;
}

/**
 * The thinnest a primitive may be meshed at a resolution, so a limb thinner than the cells never breaks
 * into beads: compile the field with it as `minRadius` (a level of detail; drafts show limbs a touch fat).
 * @param {import("../../core/anatomy/build.js").Anatomy} anatomy
 * @param {number} res
 */
export function minRadiusFor(anatomy, res) {
  return (longestSide(anatomy) * 1.3) / res;
}

/** @param {import("../../core/anatomy/build.js").Anatomy} anatomy */
function longestSide(anatomy) {
  const { min, max } = anatomy.bounds;
  return Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

/**
 * Mesh a field's zero surface.
 * @param {Field} f
 * @param {number} res cells along the bounds' longest axis
 * @param {{ snap?: boolean }} [options]
 * @returns {Mesh}
 */
export function polygonise(f, res, options = {}) {
  const t0 = now();
  const snap = options.snap ?? true;
  const ex = f.max[0] - f.min[0];
  const ey = f.max[1] - f.min[1];
  const ez = f.max[2] - f.min[2];
  const h = Math.max(ex, ey, ez) / res;
  // Corners; one cell of margin each side keeps the surface off the grid's edge, so it closes.
  const ox = f.min[0] - h;
  const oy = f.min[1] - h;
  const oz = f.min[2] - h;
  const cx = Math.ceil(ex / h) + 2;
  const cy = Math.ceil(ey / h) + 2;
  const cz = Math.ceil(ez / h) + 2;
  const nx = cx + 1;
  const ny = cy + 1;
  const nz = cz + 1;
  const values = new Float32Array(nx * ny * nz).fill(NaN);
  const gx = Math.ceil(cx / B);
  const gy = Math.ceil(cy / B);
  const gz = Math.ceil(cz / B);
  const active = new Uint8Array(gx * gy * gz);
  const half = (Math.sqrt(3) * B * h) / 2;
  for (let bk = 0; bk < gz; bk++) {
    for (let bj = 0; bj < gy; bj++) {
      for (let bi = 0; bi < gx; bi++) {
        const x = ox + (bi * B + B / 2) * h;
        const y = oy + (bj * B + B / 2) * h;
        const z = oz + (bk * B + B / 2) * h;
        const d = evalField(f, x, y, z, true);
        if (Math.abs(d) < half * MARGIN + h) active[bi + gx * (bj + gy * bk)] = 1;
      }
    }
  }

  // Corner values in active bricks.
  const corner = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ k) => {
    const idx = i + nx * (j + ny * k);
    let v = values[idx];
    if (v !== v) {
      v = evalField(f, ox + i * h, oy + j * h, oz + k * h);
      values[idx] = v;
    }
    return v;
  };

  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  /** For cells with more than one vertex: the vertex of each corner (by local corner index). */
  /** @type {Map<number, Int32Array>} */
  const split = new Map();
  const group = new Int8Array(8);
  let cap = 4096;
  let pos = new Float32Array(cap * 3);
  let vcount = 0;
  /** @type {number[]} */
  const cells = [];
  const c = new Float64Array(8);
  for (let bk = 0; bk < gz; bk++) {
    for (let bj = 0; bj < gy; bj++) {
      for (let bi = 0; bi < gx; bi++) {
        if (!active[bi + gx * (bj + gy * bk)]) continue;
        const i1 = Math.min(cx, (bi + 1) * B);
        const j1 = Math.min(cy, (bj + 1) * B);
        const k1 = Math.min(cz, (bk + 1) * B);
        for (let k = bk * B; k < k1; k++) {
          for (let j = bj * B; j < j1; j++) {
            for (let i = bi * B; i < i1; i++) {
              let mask = 0;
              for (let n = 0; n < 8; n++) {
                const v = corner(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1));
                c[n] = v;
                if (v < 0) mask |= 1 << n;
              }
              if (mask === 0 || mask === 255) continue;
              // Group the inside corners along the cell's edges.
              const groups = groupCorners(mask, group);
              const cell = i + cx * (j + cy * k);
              /** @type {Int32Array | null} */
              const map = groups > 1 ? new Int32Array(8).fill(-1) : null;
              for (let gi = 0; gi < groups; gi++) {
                // The mean of the crossings on the edges that touch this group.
                let sx = 0;
                let sy = 0;
                let sz = 0;
                let m = 0;
                for (let e = 0; e < 12; e++) {
                  const a = EDGES[e * 2];
                  const b = EDGES[e * 2 + 1];
                  const ia = (mask >> a) & 1;
                  if (ia === ((mask >> b) & 1)) continue;
                  if (group[ia ? a : b] !== gi) continue;
                  const t = c[a] / (c[a] - c[b]);
                  sx += (a & 1) + ((b & 1) - (a & 1)) * t;
                  sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
                  sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
                  m++;
                }
                if (vcount >= cap) {
                  cap *= 2;
                  const grown = new Float32Array(cap * 3);
                  grown.set(pos);
                  pos = grown;
                }
                pos[vcount * 3] = ox + (i + sx / m) * h;
                pos[vcount * 3 + 1] = oy + (j + sy / m) * h;
                pos[vcount * 3 + 2] = oz + (k + sz / m) * h;
                if (gi === 0) cellVert[cell] = vcount;
                if (map) for (let n = 0; n < 8; n++) if (group[n] === gi) map[n] = vcount;
                vcount++;
              }
              if (map) split.set(cell, map);
              cells.push(i, j, k);
            }
          }
        }
      }
    }
  }

  // Quads across every edge where the sign changes, wound so they face out.
  let icap = vcount * 6 + 16;
  let idx = new Uint32Array(icap);
  let icount = 0;
  /** The vertex of cell (i, j, k) on the sheet through its corner at grid corner (gi, gj, gk). */
  const vAt = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ k, /** @type {number} */ gi, /** @type {number} */ gj, /** @type {number} */ gk) => {
    if (i < 0 || j < 0 || k < 0) return -1;
    const cell = i + cx * (j + cy * k);
    const map = split.get(cell);
    if (!map) return cellVert[cell];
    return map[(gi - i) | ((gj - j) << 1) | ((gk - k) << 2)];
  };
  const quad = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ cc, /** @type {number} */ d, /** @type {boolean} */ flip) => {
    if (a < 0 || b < 0 || cc < 0 || d < 0) return;
    if (icount + 6 > icap) {
      icap *= 2;
      const grown = new Uint32Array(icap);
      grown.set(idx);
      idx = grown;
    }
    if (flip) {
      const t = b;
      b = d;
      d = t;
    }
    // Split along the shorter diagonal.
    const dac = dist2(pos, a, cc);
    const dbd = dist2(pos, b, d);
    if (dac <= dbd) {
      idx[icount++] = a;
      idx[icount++] = b;
      idx[icount++] = cc;
      idx[icount++] = a;
      idx[icount++] = cc;
      idx[icount++] = d;
    } else {
      idx[icount++] = a;
      idx[icount++] = b;
      idx[icount++] = d;
      idx[icount++] = b;
      idx[icount++] = cc;
      idx[icount++] = d;
    }
  };
  for (let q = 0; q < cells.length; q += 3) {
    const i = cells[q];
    const j = cells[q + 1];
    const k = cells[q + 2];
    const v0 = values[i + nx * (j + ny * k)];
    const inside = v0 < 0;
    // Each quad uses, in every cell round the edge, the vertex of the sheet holding the edge's inside end.
    if (inside !== values[i + 1 + nx * (j + ny * k)] < 0) {
      const gi = inside ? i : i + 1;
      quad(vAt(i, j - 1, k - 1, gi, j, k), vAt(i, j, k - 1, gi, j, k), vAt(i, j, k, gi, j, k), vAt(i, j - 1, k, gi, j, k), !inside);
    }
    if (inside !== values[i + nx * (j + 1 + ny * k)] < 0) {
      const gj = inside ? j : j + 1;
      quad(vAt(i - 1, j, k - 1, i, gj, k), vAt(i - 1, j, k, i, gj, k), vAt(i, j, k, i, gj, k), vAt(i, j, k - 1, i, gj, k), !inside);
    }
    if (inside !== values[i + nx * (j + ny * (k + 1))] < 0) {
      const gk = inside ? k : k + 1;
      quad(vAt(i - 1, j - 1, k, i, j, gk), vAt(i, j - 1, k, i, j, gk), vAt(i, j, k, i, j, gk), vAt(i - 1, j, k, i, j, gk), !inside);
    }
  }

  // Normals from the gradient, and a Newton step onto the surface.
  const positions = pos.slice(0, vcount * 3);
  const normals = new Float32Array(vcount * 3);
  const eps = h * 0.5;
  for (let v = 0; v < vcount; v++) {
    let x = positions[v * 3];
    let y = positions[v * 3 + 1];
    let z = positions[v * 3 + 2];
    // Forward differences: four evaluations a vertex instead of seven.
    const d0 = evalField(f, x, y, z);
    const nxv = evalField(f, x + eps, y, z) - d0;
    const nyv = evalField(f, x, y + eps, z) - d0;
    const nzv = evalField(f, x, y, z + eps) - d0;
    const gl = Math.hypot(nxv, nyv, nzv) || 1;
    const gnx = nxv / gl;
    const gny = nyv / gl;
    const gnz = nzv / gl;
    if (snap) {
      // The gradient's length over eps is the field's slope; step by distance over slope, at most half a cell.
      const slope = gl / eps || 1;
      const step = Math.max(-0.5 * h, Math.min(0.5 * h, d0 / slope));
      x -= gnx * step;
      y -= gny * step;
      z -= gnz * step;
      positions[v * 3] = x;
      positions[v * 3 + 1] = y;
      positions[v * 3 + 2] = z;
    }
    normals[v * 3] = gnx;
    normals[v * 3 + 1] = gny;
    normals[v * 3 + 2] = gnz;
  }
  const mesh = dropCrumbs(unpinch(positions, normals, idx.slice(0, icount)));
  return { positions: mesh.positions, normals: mesh.normals, indices: mesh.indices, cell: h, ms: now() - t0 };
}

/**
 * Drop crumbs: tiny pieces cut off from the body (a sliver of lip where the mouth is carved, a blob of a
 * limb too thin for the cells), and inward-facing shells round bubbles carved inside it. Pieces under 2%
 * of the largest, or enclosing negative volume, go; their vertices stay but are unused.
 * @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }} mesh
 */
export function dropCrumbs(mesh) {
  const { indices } = mesh;
  const n = mesh.positions.length / 3;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (/** @type {number} */ x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const a = find(indices[t]);
    const b = find(indices[t + 1]);
    if (a !== b) parent[b] = a;
    const c = find(indices[t + 2]);
    const a2 = find(a);
    if (a2 !== c) parent[c] = a2;
  }
  const size = new Int32Array(n);
  const volume = new Float64Array(n);
  const p = mesh.positions;
  for (let t = 0; t < indices.length; t += 3) {
    const root = find(indices[t]);
    size[root]++;
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    volume[root] += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  let largest = 0;
  for (let i = 0; i < n; i++) largest = Math.max(largest, size[i]);
  const keep = Math.max(8, largest * 0.02);
  let out = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const root = find(indices[t]);
    if (size[root] < keep || volume[root] < 0) continue;
    indices[out++] = indices[t];
    indices[out++] = indices[t + 1];
    indices[out++] = indices[t + 2];
  }
  return { ...mesh, indices: out === indices.length ? indices : indices.slice(0, out) };
}

/**
 * Where two cells either side of an ambiguous face both join its diagonal corners (a thin wedge, such as
 * the corner of a carved mouth), four triangles share one edge. Split each vertex on such an edge into one
 * copy per fan of triangles around it, so every edge has two triangles.
 * @param {Float32Array} positions
 * @param {Float32Array} normals
 * @param {Uint32Array} indices modified in place
 * @returns {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array, copies: number[] }} `copies`: which vertex each one added at the end is a copy of
 */
export function unpinch(positions, normals, indices) {
  const vcount = positions.length / 3;
  const tris = indices.length / 3;
  /** @type {Map<number, number>} */
  const uses = new Map();
  const key = (/** @type {number} */ a, /** @type {number} */ b) => (a < b ? a * vcount + b : b * vcount + a);
  for (let t = 0; t < tris; t++) {
    for (let e = 0; e < 3; e++) {
      const k = key(indices[t * 3 + e], indices[t * 3 + ((e + 1) % 3)]);
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
  }
  /** @type {Set<number>} */
  const bad = new Set();
  for (const [k, n] of uses) {
    if (n <= 2) continue;
    bad.add(Math.floor(k / vcount));
    bad.add(k % vcount);
  }
  if (!bad.size) return { positions, normals, indices, copies: [] };
  /** @type {Map<number, number[]>} */
  const around = new Map();
  for (const v of bad) around.set(v, []);
  for (let t = 0; t < tris; t++) for (let e = 0; e < 3; e++) around.get(indices[t * 3 + e])?.push(t);
  /** @type {number[]} */
  const extra = [];
  let next = vcount;
  for (const [v, list] of around) {
    // Fans: triangles round v joined across edges (v, w) that two triangles share.
    const fan = new Int32Array(list.length).fill(-1);
    let fans = 0;
    for (let s = 0; s < list.length; s++) {
      if (fan[s] >= 0) continue;
      fan[s] = fans;
      const stack = [s];
      while (stack.length) {
        const a = /** @type {number} */ (stack.pop());
        for (let o = 0; o < list.length; o++) {
          if (fan[o] >= 0) continue;
          const w = sharedOther(indices, list[a], list[o], v);
          if (w < 0 || (uses.get(key(v, w)) ?? 0) !== 2) continue;
          fan[o] = fans;
          stack.push(o);
        }
      }
      fans++;
    }
    for (let f = 1; f < fans; f++) {
      const copy = next++;
      extra.push(v);
      for (let s = 0; s < list.length; s++) {
        if (fan[s] !== f) continue;
        for (let e = 0; e < 3; e++) if (indices[list[s] * 3 + e] === v) indices[list[s] * 3 + e] = copy;
      }
    }
  }
  const p = new Float32Array(next * 3);
  const n = new Float32Array(next * 3);
  p.set(positions);
  n.set(normals);
  extra.forEach((v, i) => {
    for (let k = 0; k < 3; k++) {
      p[(vcount + i) * 3 + k] = positions[v * 3 + k];
      n[(vcount + i) * 3 + k] = normals[v * 3 + k];
    }
  });
  return { positions: p, normals: n, indices, copies: extra };
}

/**
 * The vertex other than `v` that two triangles share, or -1.
 * @param {Uint32Array} indices
 * @param {number} t1
 * @param {number} t2
 * @param {number} v
 */
function sharedOther(indices, t1, t2, v) {
  for (let i = 0; i < 3; i++) {
    const a = indices[t1 * 3 + i];
    if (a === v) continue;
    for (let j = 0; j < 3; j++) if (indices[t2 * 3 + j] === a) return a;
  }
  return -1;
}

/**
 * Group a cell's inside corners into sets joined along the cell's edges.
 * @param {number} mask bit n set when corner n is inside
 * @param {Int8Array} group written: each inside corner's group (outside corners -1)
 * @returns {number} how many groups
 */
export function groupCorners(mask, group) {
  group.fill(-1);
  let groups = 0;
  for (let n = 0; n < 8; n++) {
    if (!((mask >> n) & 1) || group[n] >= 0) continue;
    // Flood along edges between inside corners.
    group[n] = groups;
    const stack = [n];
    while (stack.length) {
      const c = /** @type {number} */ (stack.pop());
      for (let axis = 0; axis < 3; axis++) {
        const o = c ^ (1 << axis);
        if ((mask >> o) & 1 && group[o] < 0) {
          group[o] = groups;
          stack.push(o);
        }
      }
    }
    groups++;
  }
  return groups;
}

/** The 12 edges of a cell as pairs of its corners (bit 0 x, bit 1 y, bit 2 z). */
export const EDGES = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]);

/**
 * @param {Float32Array} p
 * @param {number} a
 * @param {number} b
 */
export function dist2(p, a, b) {
  const dx = p[a * 3] - p[b * 3];
  const dy = p[a * 3 + 1] - p[b * 3 + 1];
  const dz = p[a * 3 + 2] - p[b * 3 + 2];
  return dx * dx + dy * dy + dz * dz;
}
