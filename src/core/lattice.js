// @ts-check
// Tools for fields known at evenly spread points on the sphere (a Fibonacci lattice): each point's
// neighbours, so water and air can move from point to point, and a smooth field resampled from the lattice
// that can be read in any direction. Pure maths, no randomness.

/** Most neighbours kept for a lattice point; most have six to eight. */
export const MAX_NEIGHBOURS = 10;

/** Neighbours are the points closer than this many lattice spacings. */
const NEIGHBOUR_REACH = 1.5;

/**
 * Neighbours of every point of a Fibonacci lattice. Being neighbours is mutual.
 * On the lattice the nearest points sit a Fibonacci number of steps along the spiral, so only those (and the
 * first few, for the poles) need testing.
 * @param {Float32Array} dir unit directions, x y z per point
 * @param {number} count
 * @returns {Int32Array} MAX_NEIGHBOURS entries per point, -1 where there are fewer
 */
export function latticeNeighbours(dir, count) {
  const steps = [4, 6, 7, 9, 10, 11];
  for (let a = 1, b = 2; a < count; [a, b] = [b, a + b]) steps.push(a);
  const reach = NEIGHBOUR_REACH * Math.sqrt((4 * Math.PI) / count);
  const limit = reach * reach;
  const out = new Int32Array(count * MAX_NEIGHBOURS).fill(-1);
  const used = new Uint8Array(count);
  for (const step of steps) {
    for (let i = 0, j = step; j < count; i++, j++) {
      const dy = dir[i * 3 + 1] - dir[j * 3 + 1];
      if (dy * dy > limit) continue;
      const dx = dir[i * 3] - dir[j * 3];
      const dz = dir[i * 3 + 2] - dir[j * 3 + 2];
      if (dx * dx + dy * dy + dz * dz > limit) continue;
      if (used[i] >= MAX_NEIGHBOURS || used[j] >= MAX_NEIGHBOURS) continue;
      out[i * MAX_NEIGHBOURS + used[i]++] = j;
      out[j * MAX_NEIGHBOURS + used[j]++] = i;
    }
  }
  return out;
}

/**
 * Where a direction falls on a cube around the sphere: the face and its two coordinates in [-1, 1], spaced
 * by angle so cells are nearly equal. Written into `out` as [face, u, v].
 * Two faces give the same place along their shared edge, so a field stored at face nodes has no seams.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number[] | Float64Array} out
 */
export function toCubeCell(x, y, z, out) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  const k = 4 / Math.PI;
  if (ax >= ay && ax >= az) {
    out[0] = x > 0 ? 0 : 1;
    out[1] = Math.atan(y / ax) * k;
    out[2] = Math.atan(z / ax) * k;
  } else if (ay >= az) {
    out[0] = y > 0 ? 2 : 3;
    out[1] = Math.atan(x / ay) * k;
    out[2] = Math.atan(z / ay) * k;
  } else {
    out[0] = z > 0 ? 4 : 5;
    out[1] = Math.atan(x / az) * k;
    out[2] = Math.atan(y / az) * k;
  }
  return out;
}

/**
 * The unit direction of a place on the cube (the inverse of `toCubeCell`).
 * @param {number} face
 * @param {number} u
 * @param {number} v
 * @param {number[] | Float64Array} out
 */
export function fromCubeCell(face, u, v, out) {
  const a = Math.tan((u * Math.PI) / 4);
  const b = Math.tan((v * Math.PI) / 4);
  const inv = 1 / Math.sqrt(1 + a * a + b * b);
  const s = face & 1 ? -inv : inv;
  if (face < 2) {
    out[0] = s;
    out[1] = a * inv;
    out[2] = b * inv;
  } else if (face < 4) {
    out[0] = a * inv;
    out[1] = s;
    out[2] = b * inv;
  } else {
    out[0] = a * inv;
    out[1] = b * inv;
    out[2] = s;
  }
  return out;
}

const cell = [0, 0, 0];

/**
 * A smooth scalar field over the sphere, stored at the nodes of a grid on each cube face.
 * Plain data (`cells`, `values`), so it can be handed to a worker.
 * @typedef {object} SphereField
 * @property {number} cells grid cells along a face's edge
 * @property {Float32Array} values (cells + 1) squared nodes per face
 */

/**
 * Resample lattice values onto sphere fields, each node the weighted mean of the lattice points round it.
 * Several at once cost little more than one: finding the points is most of the work.
 * @param {Float32Array} dir lattice directions
 * @param {number} count
 * @param {Float32Array[]} lists values, one per lattice point in each
 * @param {number} cells
 * @returns {SphereField[]} one per list
 */
export function fieldsFromLattice(dir, count, lists, cells) {
  const reach = 1.7 * Math.sqrt((4 * Math.PI) / count);
  // Lattice points binned into a box grid whose cells are as wide as the reach.
  const n = Math.max(1, Math.floor(2.0001 / reach));
  const at = (/** @type {number} */ v) => Math.max(0, Math.min(n - 1, Math.floor(((v + 1) / 2) * n)));
  const head = new Int32Array(n * n * n).fill(-1);
  const next = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const c = (at(dir[i * 3]) * n + at(dir[i * 3 + 1])) * n + at(dir[i * 3 + 2]);
    next[i] = head[c];
    head[c] = i;
  }
  const W = cells + 1;
  const outs = lists.map(() => new Float32Array(6 * W * W));
  const sums = new Float64Array(lists.length);
  const d = [0, 0, 0];
  const r2 = reach * reach;
  for (let f = 0, k = 0; f < 6; f++) {
    for (let j = 0; j < W; j++) {
      for (let i = 0; i < W; i++, k++) {
        fromCubeCell(f, (2 * i) / cells - 1, (2 * j) / cells - 1, d);
        const cx = at(d[0]);
        const cy = at(d[1]);
        const cz = at(d[2]);
        sums.fill(0);
        let norm = 0;
        for (let x = Math.max(0, cx - 1); x <= Math.min(n - 1, cx + 1); x++) {
          for (let y = Math.max(0, cy - 1); y <= Math.min(n - 1, cy + 1); y++) {
            for (let z = Math.max(0, cz - 1); z <= Math.min(n - 1, cz + 1); z++) {
              for (let p = head[(x * n + y) * n + z]; p >= 0; p = next[p]) {
                const dx = dir[p * 3] - d[0];
                const dy = dir[p * 3 + 1] - d[1];
                const dz = dir[p * 3 + 2] - d[2];
                const q = 1 - (dx * dx + dy * dy + dz * dz) / r2;
                if (q <= 0) continue;
                for (let l = 0; l < lists.length; l++) sums[l] += q * q * lists[l][p];
                norm += q * q;
              }
            }
          }
        }
        for (let l = 0; l < lists.length; l++) outs[l][k] = norm > 0 ? sums[l] / norm : 0;
      }
    }
  }
  return outs.map((values) => ({ cells, values }));
}

/**
 * Read a sphere field in a direction (need not be normalised).
 * @param {SphereField} field
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
export function readField(field, x, y, z) {
  toCubeCell(x, y, z, cell);
  const n = field.cells;
  const W = n + 1;
  const fu = ((cell[1] + 1) / 2) * n;
  const fv = ((cell[2] + 1) / 2) * n;
  const i = Math.max(0, Math.min(n - 1, Math.floor(fu)));
  const j = Math.max(0, Math.min(n - 1, Math.floor(fv)));
  const a = fu - i;
  const b = fv - j;
  const k = (cell[0] * W + j) * W + i;
  const v = field.values;
  return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + W] * (1 - a) + v[k + W + 1] * a) * b;
}
