// @ts-check
// The creature's implicit surface: the anatomy's primitives compiled into a signed distance field.
// Pure (no three, no DOM), so the mesh worker can import it and the anatomy itself can ask where its skin is
// (to set a mouth on the snout). It lives in core because the anatomy layer uses it.
//
// Primitives are packed into one Float64Array with a fixed stride; `add` primitives fold together by a
// polynomial smooth-min in list order (blend 0 is a hard union, used between trunk tubes so their joins
// leave no rings), then `sub` primitives carve with a smooth max.
// Blend groups (Spore kept limbs apart: two legs set side by side stay two legs): a primitive's `group` is 0 for the
// body (trunk, head, girdles) and one per part otherwise. A part's primitives fold among themselves, and the part joins
// the body by its first primitive's blend, never another part: the field is min over parts of smin(body, part, join). Space is cut into bricks, each listing
// only the primitives that can touch it, so an evaluation reads a handful of primitives, not all of them.

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Prim} Prim */

/** Floats per packed primitive. */
const STRIDE = 32;
// Offsets in a packed primitive.
const KIND = 0; // 0 tube, 1 cone, 2 ellipsoid
const OP = 1; // 0 add, 1 sub
const BLEND = 2;
const BONE = 3;
const REGION = 4;
const AX = 5; // a (3)
const UX = 8; // unit axis (3) for tube and cone; ellipsoid frame x
const LEN = 11;
const R1 = 12; // tube: ea (2) then eb (2); cone: ra, rb; ellipsoid: radii (3)
const VX = 16; // tube/cone: up (3); ellipsoid frame y (3)
const SX = 19; // tube/cone: side (3); ellipsoid frame z (3)
const U0 = 22;
const U1 = 23;
// Round cone precomputation.
const C_RR = 24; // ra - rb
const C_A2 = 25; // len^2 - (ra - rb)^2
const C_IL2 = 26; // 1 / len^2
const GROUP = 27; // blend group: 0 the body, else one per part
const JOIN = 28; // the group's join to the body: its first primitive's blend
const FLAT = 29; // a tube with flat ends (1) rather than ellipsoidal caps (0)
/** Most blend groups one brick can hold (parts crowding one brick beyond it fold into the last). */
const MAX_GROUPS = 32;
const groupId = new Int32Array(MAX_GROUPS);
const groupAcc = new Float64Array(MAX_GROUPS);
const groupJoin = new Float64Array(MAX_GROUPS);

/**
 * @typedef {object} Field
 * @property {Float64Array} data packed primitives
 * @property {number} count
 * @property {Float64Array} min bounds of the bricks
 * @property {Float64Array} max
 * @property {number} brick brick edge length
 * @property {number} bx bricks along x
 * @property {number} by
 * @property {number} bz
 * @property {Int32Array} start for each brick, where its list starts in `lists` (and the next ends it)
 * @property {Int32Array} lists primitive indices, in fold order
 * @property {Float64Array} floor for each brick, a lower bound of the distance from anywhere in it to the
 *   adding primitives it does not list; asked for a bound, the field is never reported above it, so it
 *   stays a lower bound of the true distance wherever it is positive (which the mesher's culling relies
 *   on). Surface values are left exact.
 * @property {Float64Array} boxes each primitive's bounding box (min xyz, max xyz)
 * @property {number} maxBlend
 */

/** @param {number} a @param {number} b @param {number} k */
export function smin(a, b, k) {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * Compile an anatomy's primitives into a field.
 * @param {Pick<Anatomy, "prims" | "length" | "bounds">} anatomy only its primitives, length and bounds are read
 * @param {{ bricks?: number, minRadius?: number, margin?: number }} [options] bricks along the longest axis; the thinnest
 *   limb or tube to mesh (thinner ones are fattened to it, see `minRadiusFor`); `margin` (metres) lists each
 *   primitive in every brick within that distance of it too, so the field is exact that far out from the skin. A
 *   mesher passes a couple of its cells: a cell with a corner in an empty brick reads that corner's floor, a lower
 *   bound well under the true distance, and placed its crossing too far out (a flat shelf where a brick face ran just
 *   above the skin).
 * @returns {Field}
 */
export function compileField(anatomy, options = {}) {
  const prims = anatomy.prims;
  const margin = options.margin ?? 0;
  const count = prims.length;
  const thin = options.minRadius ?? 0;
  const data = new Float64Array(count * STRIDE);
  const boxes = new Float64Array(count * 6);
  let maxBlend = 0;
  /** Each group's first blend, its join to the body. @type {Record<number, number>} */
  const firstBlend = {};
  for (let i = 0; i < count; i++) {
    const p = prims[i];
    const o = i * STRIDE;
    data[o + KIND] = p.kind === "tube" ? 0 : p.kind === "cone" ? 1 : 2;
    data[o + OP] = p.op === "sub" ? 1 : 0;
    data[o + BLEND] = p.blend;
    data[o + BONE] = p.bone;
    data[o + REGION] = p.region;
    data[o + AX] = p.a[0];
    data[o + AX + 1] = p.a[1];
    data[o + AX + 2] = p.a[2];
    data[o + U0] = p.u[0];
    data[o + U1] = p.u[1];
    const group = p.group ?? 0;
    data[o + GROUP] = group;
    if (group && !(group in firstBlend)) firstBlend[group] = p.blend;
    data[o + JOIN] = group ? firstBlend[group] : 0;
    data[o + FLAT] = p.kind === "tube" && p.flat ? 1 : 0;
    maxBlend = Math.max(maxBlend, p.blend);
    let reach = 0;
    if (p.kind === "ellipsoid") {
      for (let k = 0; k < 3; k++) {
        data[o + UX + k] = p.axes[0][k];
        data[o + VX + k] = p.axes[1][k];
        data[o + SX + k] = p.axes[2][k];
        data[o + R1 + k] = p.r[k];
      }
      reach = Math.max(p.r[0], p.r[1], p.r[2]);
      for (let k = 0; k < 3; k++) {
        boxes[i * 6 + k] = p.a[k] - reach;
        boxes[i * 6 + 3 + k] = p.a[k] + reach;
      }
    } else {
      const d = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
      const len = Math.hypot(d[0], d[1], d[2]) || 1e-9;
      const u = [d[0] / len, d[1] / len, d[2] / len];
      // The cross-section's height axis: `up` made perpendicular to the axis.
      let up = [p.up[0], p.up[1], p.up[2]];
      const dp = up[0] * u[0] + up[1] * u[1] + up[2] * u[2];
      up = [up[0] - u[0] * dp, up[1] - u[1] * dp, up[2] - u[2] * dp];
      let ul = Math.hypot(up[0], up[1], up[2]);
      if (ul < 1e-6) {
        up = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
        const q = up[0] * u[0] + up[1] * u[1] + up[2] * u[2];
        up = [up[0] - u[0] * q, up[1] - u[1] * q, up[2] - u[2] * q];
        ul = Math.hypot(up[0], up[1], up[2]);
      }
      up = [up[0] / ul, up[1] / ul, up[2] / ul];
      const side = [up[1] * u[2] - up[2] * u[1], up[2] * u[0] - up[0] * u[2], up[0] * u[1] - up[1] * u[0]];
      for (let k = 0; k < 3; k++) {
        data[o + UX + k] = u[k];
        data[o + VX + k] = up[k];
        data[o + SX + k] = side[k];
      }
      data[o + LEN] = len;
      let ra;
      let rb;
      if (p.kind === "tube") {
        data[o + R1] = Math.max(p.ea[0], thin);
        data[o + R1 + 1] = Math.max(p.ea[1], thin);
        data[o + R1 + 2] = Math.max(p.eb[0], thin);
        data[o + R1 + 3] = Math.max(p.eb[1], thin);
        ra = Math.max(data[o + R1], data[o + R1 + 1]);
        rb = Math.max(data[o + R1 + 2], data[o + R1 + 3]);
      } else {
        // Carving keeps its true size; only what adds flesh is fattened.
        ra = p.op === "add" ? Math.max(p.ra, thin) : p.ra;
        rb = p.op === "add" ? Math.max(p.rb, thin) : p.rb;
        data[o + R1] = ra;
        data[o + R1 + 1] = rb;
        data[o + C_RR] = ra - rb;
        data[o + C_A2] = len * len - (ra - rb) ** 2;
        data[o + C_IL2] = 1 / (len * len);
      }
      for (let k = 0; k < 3; k++) {
        boxes[i * 6 + k] = Math.min(p.a[k] - ra, p.b[k] - rb);
        boxes[i * 6 + 3 + k] = Math.max(p.a[k] + ra, p.b[k] + rb);
      }
    }
  }

  // Bricks over the anatomy's bounds, padded by the widest blend.
  const pad = maxBlend + 0.02 * anatomy.length;
  const min = new Float64Array(3);
  const max = new Float64Array(3);
  for (let k = 0; k < 3; k++) {
    min[k] = anatomy.bounds.min[k] - pad;
    max[k] = anatomy.bounds.max[k] + pad;
  }
  const longest = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const brick = longest / (options.bricks ?? 28);
  const bx = Math.max(1, Math.ceil((max[0] - min[0]) / brick));
  const by = Math.max(1, Math.ceil((max[1] - min[1]) / brick));
  const bz = Math.max(1, Math.ceil((max[2] - min[2]) / brick));
  /** @type {number[][]} */
  const per = Array.from({ length: bx * by * bz }, () => []);
  // Adds first, in list order, then the carving: each brick's list keeps that order.
  const order = [];
  for (let i = 0; i < count; i++) if (data[i * STRIDE + OP] === 0) order.push(i);
  for (let i = 0; i < count; i++) if (data[i * STRIDE + OP] === 1) order.push(i);
  for (const i of order) {
    // A primitive can change the field as far as its own box plus its blend (and a smooth union lowers
    // its neighbours by at most a quarter of that).
    const grow = data[i * STRIDE + BLEND] + margin + 1e-9;
    const i0 = Math.max(0, Math.floor((boxes[i * 6] - grow - min[0]) / brick));
    const i1 = Math.min(bx - 1, Math.floor((boxes[i * 6 + 3] + grow - min[0]) / brick));
    const j0 = Math.max(0, Math.floor((boxes[i * 6 + 1] - grow - min[1]) / brick));
    const j1 = Math.min(by - 1, Math.floor((boxes[i * 6 + 4] + grow - min[1]) / brick));
    const k0 = Math.max(0, Math.floor((boxes[i * 6 + 2] - grow - min[2]) / brick));
    const k1 = Math.min(bz - 1, Math.floor((boxes[i * 6 + 5] + grow - min[2]) / brick));
    for (let kk = k0; kk <= k1; kk++) for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) per[ii + bx * (jj + by * kk)].push(i);
  }
  const start = new Int32Array(per.length + 1);
  let total = 0;
  for (let b = 0; b < per.length; b++) {
    start[b] = total;
    total += per[b].length;
  }
  start[per.length] = total;
  const lists = new Int32Array(total);
  for (let b = 0; b < per.length; b++) lists.set(per[b], start[b]);
  // Floors are worked out the first time a brick is evaluated (most bricks never are): -1 until then.
  const floor = new Float64Array(per.length).fill(-1);
  return { data, count, min, max, brick, bx, by, bz, start, lists, floor, boxes, maxBlend };
}

/**
 * A brick's floor (see `Field.floor`), worked out on first use.
 * @param {Field} f
 * @param {number} b
 */
export function floorOf(f, b) {
  const known = f.floor[b];
  if (known >= 0) return known;
  const ii = b % f.bx;
  const jj = Math.floor(b / f.bx) % f.by;
  const kk = Math.floor(b / (f.bx * f.by));
  const x0 = f.min[0] + ii * f.brick;
  const y0 = f.min[1] + jj * f.brick;
  const z0 = f.min[2] + kk * f.brick;
  const x1 = x0 + f.brick;
  const y1 = y0 + f.brick;
  const z1 = z0 + f.brick;
  const s0 = f.start[b];
  const s1 = f.start[b + 1];
  const boxes = f.boxes;
  let best = Infinity;
  for (let i = 0; i < f.count; i++) {
    if (f.data[i * STRIDE + OP] !== 0) continue;
    let listed = false;
    for (let s = s0; s < s1; s++) {
      if (f.lists[s] === i) {
        listed = true;
        break;
      }
    }
    if (listed) continue;
    const o = i * 6;
    const gx = Math.max(boxes[o] - x1, x0 - boxes[o + 3], 0);
    const gy = Math.max(boxes[o + 1] - y1, y0 - boxes[o + 4], 0);
    const gz = Math.max(boxes[o + 2] - z1, z0 - boxes[o + 5], 0);
    const d = Math.sqrt(gx * gx + gy * gy + gz * gz) - f.data[i * STRIDE + BLEND] * 0.25;
    if (d < best) best = d;
  }
  const v = Math.max(0, best === Infinity ? 1e3 : best);
  f.floor[b] = v;
  return v;
}

/**
 * Signed distance from one primitive (approximate for tubes and ellipsoids, exact for round cones).
 * @param {Float64Array} data
 * @param {number} i
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
export function primDistance(data, i, x, y, z) {
  const o = i * STRIDE;
  const px = x - data[o + AX];
  const py = y - data[o + AX + 1];
  const pz = z - data[o + AX + 2];
  const kind = data[o + KIND];
  if (kind === 2) {
    // Ellipsoid in its frame (Inigo Quilez's bound).
    const lx = (px * data[o + UX] + py * data[o + UX + 1] + pz * data[o + UX + 2]) / data[o + R1];
    const ly = (px * data[o + VX] + py * data[o + VX + 1] + pz * data[o + VX + 2]) / data[o + R1 + 1];
    const lz = (px * data[o + SX] + py * data[o + SX + 1] + pz * data[o + SX + 2]) / data[o + R1 + 2];
    const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
    const k1 = Math.sqrt((lx * lx) / (data[o + R1] * data[o + R1]) + (ly * ly) / (data[o + R1 + 1] * data[o + R1 + 1]) + (lz * lz) / (data[o + R1 + 2] * data[o + R1 + 2]));
    const deepest = Math.min(data[o + R1], data[o + R1 + 1], data[o + R1 + 2]);
    if (k1 < 1e-12) return -deepest;
    // Inside, the bound overstates depth in thin ellipsoids (it matters for carving); no point lies deeper
    // than the smallest radius.
    return Math.max((k0 * (k0 - 1)) / k1, -deepest);
  }
  const len = data[o + LEN];
  const along = px * data[o + UX] + py * data[o + UX + 1] + pz * data[o + UX + 2];
  if (kind === 1) {
    // Round cone (Quilez): exact.
    const ra = data[o + R1];
    const rb = data[o + R1 + 1];
    const rr = data[o + C_RR];
    const a2 = data[o + C_A2];
    const il2 = data[o + C_IL2];
    if (a2 <= 0) {
      // One end's sphere holds the other: the cone is just the bigger sphere.
      if (ra >= rb) return Math.sqrt(px * px + py * py + pz * pz) - ra;
      const qx = px - data[o + UX] * len;
      const qy = py - data[o + UX + 1] * len;
      const qz = pz - data[o + UX + 2] * len;
      return Math.sqrt(qx * qx + qy * qy + qz * qz) - rb;
    }
    const l2 = len * len;
    const xx = px * l2 - data[o + UX] * along * len * len;
    const xy = py * l2 - data[o + UX + 1] * along * len * len;
    const xz = pz * l2 - data[o + UX + 2] * along * len * len;
    const x2 = xx * xx + xy * xy + xz * xz;
    const yv = along * len - l2;
    const y2 = yv * yv * l2;
    const z2 = along * len * along * len * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(yv * len) * a2 * y2 > k) return Math.sqrt(x2 + y2) * il2 - rb;
    if (Math.sign(along * len) * a2 * z2 < k) return Math.sqrt(x2 + z2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + along * len * rr) * il2 - ra;
  }
  // Tube: elliptical cross-section, interpolated along the segment, with ellipsoidal caps.
  const t = along / len;
  const tc = t < 0 ? 0 : t > 1 ? 1 : t;
  const ry = data[o + R1] + (data[o + R1 + 2] - data[o + R1]) * tc;
  const rz = data[o + R1 + 1] + (data[o + R1 + 3] - data[o + R1 + 1]) * tc;
  const ex = along - tc * len;
  const sy = px * data[o + SX] + py * data[o + SX + 1] + pz * data[o + SX + 2];
  const sz = px * data[o + VX] + py * data[o + VX + 1] + pz * data[o + VX + 2];
  if (data[o + FLAT] === 1) {
    // Flat ends: the elliptical wall's distance (Quilez's bound, in the cross-section) and the ends' planes, as a box's,
    // its rims rounded by a fifth of the cross-section (a sharp rim meshes as a row of steps).
    const round = Math.min(0.2 * Math.min(ry, rz), 0.25 * len);
    const ey = ry - round;
    const ez = rz - round;
    const qy = sy / ey;
    const qz = sz / ez;
    const q0 = Math.sqrt(qy * qy + qz * qz);
    const q1 = Math.sqrt((qy * qy) / (ey * ey) + (qz * qz) / (ez * ez));
    const wall = q1 < 1e-12 ? -Math.min(ey, ez) : Math.max((q0 * (q0 - 1)) / q1, -Math.min(ey, ez));
    const ends = Math.max(-along, along - len) + round;
    const ow = wall > 0 ? wall : 0;
    const oe = ends > 0 ? ends : 0;
    return Math.sqrt(ow * ow + oe * oe) + Math.min(Math.max(wall, ends), 0) - round;
  }
  const rx = ry < rz ? ry : rz;
  const lx = ex / rx;
  const ly = sy / ry;
  const lz = sz / rz;
  const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
  const k1 = Math.sqrt((lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) + (lz * lz) / (rz * rz));
  if (k1 < 1e-12) return -rx;
  return Math.max((k0 * (k0 - 1)) / k1, -rx);
}

/**
 * The brick a point falls in, or -1 outside them.
 * @param {Field} f
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
export function brickAt(f, x, y, z) {
  const i = Math.floor((x - f.min[0]) / f.brick);
  const j = Math.floor((y - f.min[1]) / f.brick);
  const k = Math.floor((z - f.min[2]) / f.brick);
  if (i < 0 || j < 0 || k < 0 || i >= f.bx || j >= f.by || k >= f.bz) return -1;
  return i + f.bx * (j + f.by * k);
}

/**
 * The field at a point. Where no primitive reaches, it is a lower bound of the distance (positive),
 * which is all the mesher's sign tests need; with `bound`, it is a lower bound everywhere it is positive,
 * for culling.
 * @param {Field} f
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {boolean} [bound]
 */
export function evalField(f, x, y, z, bound = false) {
  const b = brickAt(f, x, y, z);
  if (b >= 0) return evalBrick(f, b, x, y, z, bound);
  // Outside the bricks (which hold the whole surface): at least the distance to them, and at least the
  // field at the nearest point of them less that distance.
  const cx = Math.min(Math.max(x, f.min[0]), f.max[0] - 1e-9);
  const cy = Math.min(Math.max(y, f.min[1]), f.max[1] - 1e-9);
  const cz = Math.min(Math.max(z, f.min[2]), f.max[2] - 1e-9);
  const out = Math.hypot(x - cx, y - cy, z - cz);
  const inner = brickAt(f, cx, cy, cz);
  const near = inner >= 0 ? evalBrick(f, inner, cx, cy, cz, true) - out : 0;
  return Math.max(out, near) + 1e-6;
}

/**
 * The field at a point known to lie in brick `b`.
 * @param {Field} f
 * @param {number} b
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {boolean} [bound] see `evalField`
 */
export function evalBrick(f, b, x, y, z, bound = false) {
  const data = f.data;
  const lists = f.lists;
  const end = f.start[b + 1];
  let s = f.start[b];
  if (s === end || data[f.lists[s] * STRIDE + OP] === 1) return floorOf(f, b) + 1e-6;
  // The body folds as one run; each part folds into its own accumulator, joined to the body at the end.
  let d = Infinity;
  let groups = 0;
  for (; s < end; s++) {
    const i = lists[s];
    const o = i * STRIDE;
    if (data[o + OP] === 1) break;
    const p = primDistance(data, i, x, y, z);
    const g = data[o + GROUP];
    if (g === 0) {
      d = d === Infinity ? p : smin(d, p, data[o + BLEND]);
      continue;
    }
    let k = 0;
    while (k < groups && groupId[k] !== g) k++;
    if (k === groups) {
      if (groups < MAX_GROUPS) {
        groupId[groups] = g;
        groupAcc[groups] = p;
        groupJoin[groups] = data[o + JOIN];
        groups++;
        continue;
      }
      k = MAX_GROUPS - 1;
    }
    groupAcc[k] = smin(groupAcc[k], p, data[o + BLEND]);
  }
  if (groups) {
    let best = d;
    for (let k = 0; k < groups; k++) {
      const joined = d === Infinity ? groupAcc[k] : smin(d, groupAcc[k], groupJoin[k]);
      if (joined < best) best = joined;
    }
    d = best;
  }
  // Primitives this brick does not list are at least its floor away.
  if (bound && d > 0) {
    const fl = floorOf(f, b);
    if (d > fl) d = fl + 1e-6;
  }
  for (; s < end; s++) {
    const i = lists[s];
    const o = i * STRIDE;
    if (data[o + OP] !== 1) continue;
    d = -smin(-d, primDistance(data, i, x, y, z), data[o + BLEND]);
  }
  return d;
}

/**
 * The field's gradient at a point (central differences), normalised; the outward normal on the surface.
 * @param {Field} f
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} eps
 * @param {Float32Array | Float64Array} out written at `at`
 * @param {number} at
 */
export function gradient(f, x, y, z, eps, out, at) {
  const gx = evalField(f, x + eps, y, z) - evalField(f, x - eps, y, z);
  const gy = evalField(f, x, y + eps, z) - evalField(f, x, y - eps, z);
  const gz = evalField(f, x, y, z + eps) - evalField(f, x, y, z - eps);
  const l = Math.hypot(gx, gy, gz) || 1;
  out[at] = gx / l;
  out[at + 1] = gy / l;
  out[at + 2] = gz / l;
}

/**
 * Where a point sits on a primitive: how far along it (t, 0..1), how far round it (v, 0 at its up side
 * to 1 opposite, the same on both flanks) and its local radius.
 * @param {Field} f
 * @param {number} i
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {Float64Array} out [t, v, radius]
 */
export function primParam(f, i, x, y, z, out) {
  const data = f.data;
  const o = i * STRIDE;
  const px = x - data[o + AX];
  const py = y - data[o + AX + 1];
  const pz = z - data[o + AX + 2];
  const kind = data[o + KIND];
  const ax = px * data[o + UX] + py * data[o + UX + 1] + pz * data[o + UX + 2];
  const up = px * data[o + VX] + py * data[o + VX + 1] + pz * data[o + VX + 2];
  const sd = px * data[o + SX] + py * data[o + SX + 1] + pz * data[o + SX + 2];
  if (kind === 2) {
    out[0] = 0.5 + 0.5 * Math.max(-1, Math.min(1, ax / data[o + R1]));
    // An ellipsoid's own "up" is its third axis; v measures round from it.
    out[1] = Math.acos(Math.max(-1, Math.min(1, sd / (Math.hypot(up, sd) || 1)))) / Math.PI;
    out[2] = Math.min(data[o + R1], data[o + R1 + 1], data[o + R1 + 2]);
    return;
  }
  const len = data[o + LEN];
  const t = Math.max(0, Math.min(1, ax / len));
  out[0] = t;
  out[1] = Math.acos(Math.max(-1, Math.min(1, up / (Math.hypot(up, sd) || 1)))) / Math.PI;
  out[2] = kind === 0 ? Math.min(data[o + R1] + (data[o + R1 + 2] - data[o + R1]) * t, data[o + R1 + 1] + (data[o + R1 + 3] - data[o + R1 + 1]) * t) : data[o + R1] + (data[o + R1 + 1] - data[o + R1]) * t;
}

/**
 * Packed fields of a primitive the skinning needs.
 * @param {Field} f
 * @param {number} i
 */
export function primInfo(f, i) {
  const o = i * STRIDE;
  return { op: f.data[o + OP], bone: f.data[o + BONE], region: f.data[o + REGION], u0: f.data[o + U0], u1: f.data[o + U1], blend: f.data[o + BLEND] };
}

export const PRIM_STRIDE = STRIDE;
export const PRIM_OFFSETS = Object.freeze({ OP, BONE, REGION, U0, U1, BLEND, GROUP });
