// @ts-check
// A creature's skin as surfaces that know whose they are: the trunk's, and one for every limb and other part that grows
// flesh. Pure (no three), for the mesh worker.
//
// Meshed as one surface, the whole skin welds wherever two pieces of flesh touch as the body is built: legs set close
// together, a leg lying along the belly. Those welds are webs, and they tear when the pieces move apart. So each part is
// meshed with the trunk alone and never with another part, all on one grid:
//   - Near its root a part is the smooth union with the trunk, so its fillet is part of its surface. Where that union is
//     just the trunk, its cells have the trunk's own corner values, so it takes the trunk's own vertices: the two surfaces
//     are one there, with no seam. The trunk's skin under the part is left out.
//   - Away from its root (`rootOf`) the trunk sinks out of the union, and the part is its own flesh only: it passes beside
//     the trunk, or into it, without joining it.
// Two parts that touch simply pass through each other, with a clean crease between them.
// Where two parts' roots run into each other, or a root runs out of reach still in the trunk, the trunk's skin is kept
// beneath them, so that no gap can open when they move.

import { compileField, evalField, smin } from "../../core/anatomy/field.js";
import { EDGES, dist2, dropCrumbs, groupCorners, unpinch } from "./surface-nets.js";

/** @typedef {import("../../core/anatomy/field.js").Field} Field */
/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Prim} Prim */

/**
 * Where a part leaves the trunk: its middle line there, as balls and rods.
 * @typedef {object} Root
 * @property {number} group the part's blend group (`Prim.group`)
 * @property {number} join how widely it blends into the trunk
 * @property {number} keep how far from its flesh the root holds: past the blend, and past the cells the surfaces are welded in
 * @property {number} radius its thickest there
 * @property {{ a: number[], b: number[], r: number }[]} rods
 */

/**
 * @typedef {object} BodyMesh
 * @property {Float32Array} positions
 * @property {Float32Array} normals
 * @property {Uint32Array} indices
 * @property {Int32Array} owner per vertex, the blend group whose surface it is on; 0 the trunk's, and every vertex a part shares with it
 * @property {Map<number, Root>} roots by group
 * @property {number} cell
 */

/** How far past its blend a part's root reaches, in the root's thicknesses and in cells, and over how much more the trunk sinks away, in thicknesses. */
const REACH = Object.freeze({ keep: 0.35, cells: 2.5, sink: 0.6 });
/** A part has left the trunk when its middle line stands this far out of it, or has run this far since coming out, in its own thicknesses. */
const LEFT = Object.freeze({ out: 0.8, run: 1.5 });

/** How thick a primitive is at each end. @param {Prim} p @returns {[number, number]} */
const thickness = (p) => (p.kind === "tube" ? [Math.max(...p.ea), Math.max(...p.eb)] : p.kind === "cone" ? [p.ra, p.rb] : [Math.max(...p.r), Math.max(...p.r)]);

/**
 * Where a part leaves the trunk: the flesh on its first bones, followed from where it starts until it is clear.
 * @param {Pick<Anatomy, "prims"> & Partial<Pick<Anatomy, "bones">>} anatomy
 * @param {number} group
 * @param {Prim[]} prims its own
 * @param {(x: number, y: number, z: number) => number} trunk the trunk's field
 * @param {number} cell
 * @returns {Root}
 */
function rootOf(anatomy, group, prims, trunk, cell) {
  const { bones } = anatomy;
  const first = prims.filter((p) => {
    const bone = bones?.[p.bone];
    return !bone || bone.parent < 0 || bones[bone.parent].part !== bone.part;
  });
  /** @type {Root["rods"]} */
  const rods = [];
  /** @type {number[] | null} */
  let end = null;
  let run = 0;
  let left = false;
  for (const p of first.length ? first : prims) {
    const [ra, rb] = thickness(p);
    const b = p.kind === "ellipsoid" ? p.a : p.b;
    // Flesh that does not go on from the last piece starts anew (the rays of a fin, each from its own place).
    if (!end || Math.hypot(p.a[0] - end[0], p.a[1] - end[1], p.a[2] - end[2]) > 0.5 * ra) {
      run = 0;
      left = rods.length > 0 && trunk(p.a[0], p.a[1], p.a[2]) > LEFT.out * ra;
    }
    end = b;
    if (left) continue;
    const len = Math.hypot(b[0] - p.a[0], b[1] - p.a[1], b[2] - p.a[2]);
    const steps = Math.max(1, Math.ceil(len / (0.5 * Math.max(ra, rb, 1e-9))));
    let at = p.a;
    for (let k = 0; k <= steps && !left; k++) {
      const t = k / steps;
      const q = [0, 1, 2].map((i) => p.a[i] + (b[i] - p.a[i]) * t);
      const r = ra + (rb - ra) * t;
      const out = trunk(q[0], q[1], q[2]);
      if (out > 0 && k) run += len / steps;
      at = /** @type {[number, number, number]} */ (q);
      left = out > LEFT.out * r || run > LEFT.run * r;
    }
    rods.push({ a: p.a, b: at, r: Math.max(ra, rb) });
  }
  const radius = Math.max(...rods.map((r) => r.r));
  const keep = prims[0].blend + REACH.keep * radius + REACH.cells * cell;
  return { group, join: prims[0].blend, keep, radius, rods };
}

/** How far a point is beyond where a part's root holds, in the root's thicknesses; 0 at the root. @param {Root} root @param {number} x @param {number} y @param {number} z */
export function beyondRoot(root, x, y, z) {
  let best = Infinity;
  for (const { a, b, r } of root.rods) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const l2 = dx * dx + dy * dy + dz * dz;
    const t = l2 > 1e-18 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / l2)) : 0;
    const ex = px - dx * t;
    const ey = py - dy * t;
    const ez = pz - dz * t;
    const d = Math.sqrt(ex * ex + ey * ey + ez * ez) - r;
    if (d < best) best = d;
  }
  return Math.max(0, best - root.keep) / root.radius;
}

/** Corners marked: on the part's side of its blend with the trunk, and beyond its root's reach. Unmarked, the trunk's own. */
const OWN = 1;
const FAR = 2;

/** Cells per brick edge of the search for the surface, and how far from it (in a brick's half diagonals) a brick's middle may be and still be meshed: as in `surface-nets.js`, but wider where the trunk sinks, which it does faster than a distance grows. */
const B = 4;
const MARGIN = 1.25;
const MARGIN_PART = 1.9;

/** The vertices of all the surfaces, as they are made. */
class Vertices {
  constructor() {
    this.count = 0;
    this.pos = new Float32Array(4096 * 3);
    /** @type {number[]} */
    this.owner = [];
  }

  /** @param {number} x @param {number} y @param {number} z @param {number} owner */
  add(x, y, z, owner) {
    if ((this.count + 1) * 3 > this.pos.length) {
      const grown = new Float32Array(this.pos.length * 2);
      grown.set(this.pos);
      this.pos = grown;
    }
    this.pos.set([x, y, z], this.count * 3);
    this.owner.push(owner);
    return this.count++;
  }
}

/** One surface on its box of the shared grid: its corners' values and marks, and the vertices of its cells. */
class Sheet {
  /**
   * @param {{ origin: number[], h: number }} grid
   * @param {number[]} lo the box's first cell
   * @param {number[]} size its cells
   * @param {(x: number, y: number, z: number, i: number, j: number, k: number) => number} value at a corner: its place, and its numbers on the grid
   * @param {(() => number) | null} mark the marks of the corner `value` was last asked for
   */
  constructor(grid, lo, size, value, mark) {
    this.grid = grid;
    this.lo = lo;
    this.size = size;
    this.value = value;
    this.mark = mark;
    const [nx, ny, nz] = size;
    this.values = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(NaN);
    this.marks = mark ? new Uint8Array(this.values.length) : null;
    this.vert = new Int32Array(nx * ny * nz).fill(-1);
    /** For cells with several sheets of surface: the vertex of each corner. @type {Map<number, Int32Array>} */
    this.split = new Map();
    /** Cells the surface passes through, three numbers each. @type {number[]} */
    this.cells = [];
  }

  /** A corner's place in the arrays, whether or not its value is known (NaN); the grid's own numbers in. @param {number} i @param {number} j @param {number} k */
  at(i, j, k) {
    return i - this.lo[0] + (this.size[0] + 1) * (j - this.lo[1] + (this.size[1] + 1) * (k - this.lo[2]));
  }

  /** The same, its value worked out. @param {number} i @param {number} j @param {number} k */
  corner(i, j, k) {
    const at = this.at(i, j, k);
    if (this.values[at] !== this.values[at]) {
      const { origin, h } = this.grid;
      this.values[at] = this.value(origin[0] + i * h, origin[1] + j * h, origin[2] + k * h, i, j, k);
      if (this.marks && this.mark) this.marks[at] = this.mark();
    }
    return at;
  }

  /** @param {number} i @param {number} j @param {number} k @returns {number} the cell's place, or -1 outside the box */
  cell(i, j, k) {
    const [a, b, c] = [i - this.lo[0], j - this.lo[1], k - this.lo[2]];
    if (a < 0 || b < 0 || c < 0 || a >= this.size[0] || b >= this.size[1] || c >= this.size[2]) return -1;
    return a + this.size[0] * (b + this.size[1] * c);
  }

  /** All the marks round a cell, together. @param {number} i @param {number} j @param {number} k */
  marksOf(i, j, k) {
    if (!this.marks || this.cell(i, j, k) < 0) return 0;
    let m = 0;
    for (let n = 0; n < 8; n++) m |= this.marks[this.corner(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1))];
    return m;
  }

  /** The vertex of a cell on the sheet of surface round one of its inside corners. @param {number} i @param {number} j @param {number} k @param {number} gi @param {number} gj @param {number} gk the corner */
  vertex(i, j, k, gi, gj, gk) {
    const cell = this.cell(i, j, k);
    if (cell < 0) return -1;
    const map = this.split.get(cell);
    return map ? map[(gi - i) | ((gj - j) << 1) | ((gk - k) << 2)] : this.vert[cell];
  }

  /**
   * Find the surface and give its cells their vertices.
   * @param {Vertices} out @param {number} owner
   * @param {(x: number, y: number, z: number, half: number) => boolean} near whether the surface may be within a brick, by its middle and half diagonal
   * @param {Sheet | null} trunk whose vertices an unmarked cell takes
   */
  fill(out, owner, near, trunk) {
    const { origin, h } = this.grid;
    const half = (Math.sqrt(3) * B * h) / 2;
    const c = new Float64Array(8);
    const group = new Int8Array(8);
    const end = this.lo.map((l, k) => l + this.size[k]);
    for (let bk = this.lo[2]; bk < end[2]; bk += B) for (let bj = this.lo[1]; bj < end[1]; bj += B) for (let bi = this.lo[0]; bi < end[0]; bi += B) {
      if (!near(origin[0] + (bi + B / 2) * h, origin[1] + (bj + B / 2) * h, origin[2] + (bk + B / 2) * h, half)) continue;
      for (let k = bk; k < Math.min(end[2], bk + B); k++) for (let j = bj; j < Math.min(end[1], bj + B); j++) for (let i = bi; i < Math.min(end[0], bi + B); i++) {
        let mask = 0;
        let marks = 0;
        for (let n = 0; n < 8; n++) {
          const at = this.corner(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1));
          c[n] = this.values[at];
          if (c[n] < 0) mask |= 1 << n;
          if (this.marks) marks |= this.marks[at];
        }
        if (mask === 0 || mask === 255) continue;
        const cell = this.cell(i, j, k);
        this.cells.push(i, j, k);
        if (trunk && !marks) {
          const own = trunk.cell(i, j, k);
          const map = trunk.split.get(own);
          this.vert[cell] = trunk.vert[own];
          if (map) this.split.set(cell, map);
          continue;
        }
        // One vertex for each group of inside corners, at the mean of the crossings on the edges that touch it.
        const groups = groupCorners(mask, group);
        const map = groups > 1 ? new Int32Array(8).fill(-1) : null;
        for (let g = 0; g < groups; g++) {
          let [x, y, z, m] = [0, 0, 0, 0];
          for (let e = 0; e < 12; e++) {
            const a = EDGES[e * 2];
            const b = EDGES[e * 2 + 1];
            const inside = (mask >> a) & 1;
            if (inside === ((mask >> b) & 1) || group[inside ? a : b] !== g) continue;
            const t = c[a] / (c[a] - c[b]);
            x += (a & 1) + ((b & 1) - (a & 1)) * t;
            y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
            z += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
            m++;
          }
          const v = out.add(origin[0] + (i + x / m) * h, origin[1] + (j + y / m) * h, origin[2] + (k + z / m) * h, owner);
          if (g === 0) this.vert[cell] = v;
          if (map) for (let n = 0; n < 8; n++) if (group[n] === g) map[n] = v;
        }
        if (map) this.split.set(cell, map);
      }
    }
  }

  /**
   * Every quad of the surface: one across each edge of the grid where the sign changes.
   * @param {(v: [number, number, number, number], axis: number, i: number, j: number, k: number) => void} put its corners, wound to face out, and the edge
   */
  quads(put) {
    for (let q = 0; q < this.cells.length; q += 3) {
      const at = [this.cells[q], this.cells[q + 1], this.cells[q + 2]];
      const inside = this.values[this.corner(at[0], at[1], at[2])] < 0;
      for (let axis = 0; axis < 3; axis++) {
        const to = [...at];
        to[axis]++;
        if (inside === this.values[this.corner(to[0], to[1], to[2])] < 0) continue;
        // Each of the four cells round the edge gives the vertex of the sheet that holds the edge's inside end.
        const end = inside ? at : to;
        const v = /** @type {[number, number, number, number]} */ (AROUND[axis].map(([a, b, c]) => this.vertex(at[0] + a, at[1] + b, at[2] + c, end[0], end[1], end[2])));
        if (v.some((x) => x < 0)) continue;
        put(inside ? v : [v[0], v[3], v[2], v[1]], axis, at[0], at[1], at[2]);
      }
    }
  }

  /** All the marks round an edge's four cells. @param {number} axis @param {number} i @param {number} j @param {number} k */
  marksRound(axis, i, j, k) {
    let any = 0;
    for (const [a, b, c] of AROUND[axis]) any |= this.marksOf(i + a, j + b, k + c);
    return any;
  }
}

/** The four cells round an edge along each axis, in order round it, from the cell the edge starts in. */
const AROUND = [
  [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]],
  [[-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]],
  [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]],
];

/** The box round some flesh. @param {Prim[]} prims */
function boundsOf(prims) {
  /** @type {[number, number, number]} */
  const min = [Infinity, Infinity, Infinity];
  /** @type {[number, number, number]} */
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) {
    const [ra, rb] = thickness(p);
    for (const [q, r] of /** @type {[number[], number][]} */ (p.kind === "ellipsoid" ? [[p.a, ra]] : [[p.a, ra], [p.b, rb]])) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], q[k] - r);
      max[k] = Math.max(max[k], q[k] + r);
    }
  }
  return { min, max };
}

/**
 * Mesh a creature's skin, each part on its own surface joined to the trunk at its root.
 * @param {Pick<Anatomy, "prims" | "length" | "bounds"> & Partial<Pick<Anatomy, "bones">>} anatomy
 * @param {number} res cells along the longest side
 * @param {number} minRadius the thinnest flesh is meshed (`minRadiusFor`)
 * @returns {BodyMesh}
 */
export function meshLimbs(anatomy, res, minRadius) {
  /** @type {Map<number, Prim[]>} */
  const flesh = new Map([[0, []]]);
  for (const p of anatomy.prims) {
    // What carves, carves the trunk.
    const g = p.op === "sub" ? 0 : (p.group ?? 0);
    const list = flesh.get(g);
    if (list) list.push(p);
    else flesh.set(g, [p]);
  }
  const own = /** @type {Prim[]} */ (flesh.get(0));
  const widest = Math.max(0, ...[...flesh].filter(([g]) => g).map(([, prims]) => prims[0].blend));
  // Exact as far out as any part's blend reads it.
  const exact = 1.4 * minRadius;
  const body = own.some((p) => p.op !== "sub") ? compileField({ prims: own, length: anatomy.length, bounds: anatomy.bounds }, { minRadius, margin: exact + widest }) : null;
  const trunkAt = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => (body ? evalField(body, x, y, z) : 1e3);

  /** No point is further inside the trunk than this. */
  const deepest = Math.max(0, ...own.map((p) => Math.max(...thickness(p)) + p.blend));

  // The grid, a cell clear of the flesh on every side so that every surface closes.
  const pad = Math.max(0, ...anatomy.prims.map((p) => p.blend)) + 0.02 * anatomy.length;
  const low = anatomy.bounds.min.map((x) => x - pad);
  const high = anatomy.bounds.max.map((x) => x + pad);
  const h = Math.max(...high.map((x, k) => x - low[k])) / res;
  const grid = { origin: low.map((x) => x - h), h };
  const cells = high.map((x, k) => Math.ceil((x - low[k]) / h) + 2);

  const out = new Vertices();
  const trunk = new Sheet(grid, [0, 0, 0], cells, trunkAt, null);
  if (body) trunk.fill(out, 0, (x, y, z, half) => Math.abs(evalField(body, x, y, z, true)) < half * MARGIN + h, null);

  /** @type {number[]} */
  const index = [];
  const put = (/** @type {[number, number, number, number]} */ [a, b, c, d]) => {
    // Split along the shorter diagonal.
    if (dist2(out.pos, a, c) <= dist2(out.pos, b, d)) index.push(a, b, c, a, c, d);
    else index.push(a, b, d, b, c, d);
  };

  /** @type {Map<number, Root>} */
  const roots = new Map();
  /** Each part's own field, to set its vertices by. @type {Map<number, (x: number, y: number, z: number) => number>} */
  const fields = new Map([[0, trunkAt]]);
  /** @type {Sheet[]} */
  const sheets = [];
  for (const [g, prims] of flesh) {
    if (!g) continue;
    const root = rootOf(anatomy, g, prims, trunkAt, h);
    roots.set(g, root);
    const bounds = boundsOf(prims);
    const field = compileField({ prims, length: anatomy.length, bounds }, { bricks: 14, minRadius, margin: exact + root.join });
    let marks = 0;
    /** The part with the trunk, the trunk's own value there given if it is known. */
    const value = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, known = NaN) => {
      const d = evalField(field, x, y, z);
      const far = beyondRoot(root, x, y, z);
      const sunk = root.radius * (far / REACH.sink) ** 2;
      // Down the limb the trunk has sunk clear of it wherever it is, and need not be asked.
      if (sunk - deepest > d + root.join) {
        marks = OWN | FAR;
        return d;
      }
      const t = (known === known ? known : Math.fround(trunkAt(x, y, z))) + sunk;
      marks = (t > d - root.join ? OWN : 0) | (far > 0 ? FAR : 0);
      return smin(t, d, root.join);
    };
    fields.set(g, value);
    const reach = root.join + minRadius + 2 * h;
    const lo = bounds.min.map((x, k) => Math.max(0, Math.floor((x - reach - grid.origin[k]) / h)));
    const hi = bounds.max.map((x, k) => Math.min(cells[k], Math.ceil((x + reach - grid.origin[k]) / h)));
    const sheet = new Sheet(grid, lo, hi.map((x, k) => Math.max(0, x - lo[k])), (x, y, z, i, j, k) => value(x, y, z, trunk.values[trunk.at(i, j, k)]), () => marks);
    sheet.fill(out, g, (x, y, z, half) => evalField(field, x, y, z, true) < half * MARGIN + h + root.join && Math.abs(value(x, y, z)) < half * MARGIN_PART + h, body ? trunk : null);
    // Only what is the part's: the rest is the trunk, as it is or sunk out of the way.
    sheet.quads((v, axis, i, j, k) => {
      if (!body || sheet.marksRound(axis, i, j, k) & OWN) put(v);
    });
    sheets.push(sheet);
  }

  // The trunk's skin, but for what lies under one part's root and no other's.
  /** @type {{ v: [number, number, number, number], under: number[], stays: boolean }[]} */
  const covered = [];
  trunk.quads((v, axis, i, j, k) => {
    /** @type {number[]} */
    const under = [];
    let stays = false;
    sheets.forEach((sheet, s) => {
      const marks = sheet.marksRound(axis, i, j, k);
      if (!(marks & OWN)) return;
      under.push(s);
      if (marks & FAR) stays = true;
    });
    if (under.length) covered.push({ v, under, stays });
    else put(v);
  });
  const parent = new Map();
  const find = (/** @type {number} */ a) => {
    while ((parent.get(a) ?? a) !== a) a = parent.get(a);
    return a;
  };
  for (const { v } of covered) for (let k = 1; k < 4; k++) {
    const [a, b] = [find(v[0]), find(v[k])];
    if (a !== b) parent.set(b, a);
  }
  /** Each patch of covered skin: the one part over it, or null if it stays. @type {Map<number, number | null>} */
  const patches = new Map();
  for (const { v, under, stays } of covered) {
    const p = find(v[0]);
    const over = patches.get(p);
    patches.set(p, stays || under.length > 1 || over === null || (over !== undefined && over !== under[0]) ? null : under[0]);
  }
  for (const { v } of covered) if (patches.get(find(v[0])) === null) put(v);

  // Normals from each surface's own field, and a step onto it.
  const positions = out.pos.slice(0, out.count * 3);
  const normals = new Float32Array(out.count * 3);
  const eps = 0.5 * h;
  for (let v = 0; v < out.count; v++) {
    const at = /** @type {(x: number, y: number, z: number) => number} */ (fields.get(out.owner[v]));
    const [x, y, z] = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];
    const d = at(x, y, z);
    const g = [at(x + eps, y, z) - d, at(x, y + eps, z) - d, at(x, y, z + eps) - d];
    const l = Math.hypot(g[0], g[1], g[2]) || 1;
    const step = Math.max(-0.5 * h, Math.min(0.5 * h, (d * eps) / l));
    for (let k = 0; k < 3; k++) {
      normals[v * 3 + k] = g[k] / l;
      positions[v * 3 + k] -= (g[k] / l) * step;
    }
  }
  const mesh = unpinchOwned(dropCrumbs({ positions, normals, indices: new Uint32Array(index) }), out.owner);
  return { ...compact(mesh), roots, cell: h };
}

/** Split the vertices where more than two triangles share an edge, each copy its original's owner. @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }} mesh @param {number[]} owner */
function unpinchOwned(mesh, owner) {
  const { copies, ...whole } = unpinch(mesh.positions, mesh.normals, mesh.indices);
  return { ...whole, owner: [...owner, ...copies.map((v) => owner[v])] };
}

/** Leave out the vertices no triangle uses. @param {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array, owner: number[] }} mesh */
function compact(mesh) {
  const place = new Int32Array(mesh.owner.length).fill(-1);
  /** @type {number[]} */
  const kept = [];
  const indices = mesh.indices.map((v) => (place[v] < 0 ? (place[v] = kept.push(v) - 1) : place[v]));
  const pick = (/** @type {Float32Array} */ from) => {
    const to = new Float32Array(kept.length * 3);
    kept.forEach((v, i) => to.set(from.subarray(v * 3, v * 3 + 3), i * 3));
    return to;
  };
  return { positions: pick(mesh.positions), normals: pick(mesh.normals), indices, owner: Int32Array.from(kept, (v) => mesh.owner[v]) };
}
