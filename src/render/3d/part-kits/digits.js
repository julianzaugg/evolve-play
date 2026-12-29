// @ts-check
// The digit kit: toes and fingers laid on the skin. A limb's flesh is blended into the body's implicit surface,
// but a digit is thinner than the mesher's cells and has to be a shape of its own, so each digit is a swept
// tube with a round tip and a knuckle, riding on the limb's last bone, its skin pattern continuing the limb's.
// Nothing is carved and nothing depends on the mesher. Pure (no three).

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../../core/anatomy/build.js").Rigid} Rigid */
/** @typedef {import("../mouth-kit.js").PartMesh} PartMesh */
/** @typedef {import("../../../core/anatomy/vec3.js").Vec3} Vec3 */

/** Rings along a digit, caps' rings, and points round it. */
const ALONG = 8;
const CAP = 4;
const AROUND = 10;
/** How far a digit's end droops, as a share of its length (toes curl down to the ground, fingers curl in). */
const DROOP = 0.2;

/** The limb skin region the shader reads (see `REGION` in build.js). */
const LIMB = 2;

/**
 * One digit: a tube from its base along its direction, bending down a little, wider at the knuckle, with a
 * round tip.
 * @param {Rigid} r a rigid piece of kind "digit": base, direction, length, radius, bone, `u` at its base
 * @param {number} bodyLength the body's length, metres (patterns run in body lengths)
 * @returns {PartMesh}
 */
export function digitMesh(r, bodyLength) {
  const rows = ALONG + 1 + CAP;
  const nv = rows * AROUND;
  const positions = new Float32Array(nv * 3);
  const normals = new Float32Array(nv * 3);
  const region = new Float32Array(nv * 4);
  const [dx, dy, dz] = r.dir;
  // A frame round the digit: a side axis, and one up (the digit's normal); the droop goes against gravity's way.
  let sx = dy;
  let sy = -dx;
  let sz = 0;
  let sl = Math.hypot(sx, sy, sz);
  if (sl < 1e-6) {
    sx = 0;
    sy = 1;
    sz = 0;
    sl = 1;
  }
  sx /= sl;
  sy /= sl;
  sz /= sl;
  // up = dir x side, pointing mostly up
  let ux = dy * sz - dz * sy;
  let uy = dz * sx - dx * sz;
  let uz = dx * sy - dy * sx;
  if (uz < 0) {
    ux = -ux;
    uy = -uy;
    uz = -uz;
  }
  const centre = (/** @type {number} */ t) => {
    // The path bends towards -z (down) as t grows.
    const l = r.length * t;
    const d = DROOP * r.length * t * t;
    return [r.base[0] + dx * l - ux * d, r.base[1] + dy * l - uy * d, r.base[2] + dz * l - uz * d];
  };
  const tangent = (/** @type {number} */ t) => {
    const k = DROOP * 2 * t;
    const tx = dx * r.length - ux * k * r.length;
    const ty = dy * r.length - uy * k * r.length;
    const tz = dz * r.length - uz * k * r.length;
    const l = Math.hypot(tx, ty, tz) || 1;
    return [tx / l, ty / l, tz / l];
  };
  const radiusAt = (/** @type {number} */ t) => r.radius * (1 + 0.1 * Math.exp(-(((t - 0.33) / 0.2) ** 2)) - 0.22 * t);
  for (let i = 0; i < rows; i++) {
    /** @type {number} */
    let t;
    /** @type {number} */
    let rad;
    let t1;
    if (i <= ALONG) {
      t = i / ALONG;
      rad = radiusAt(t);
      t1 = t;
    } else {
      // The cap: a quarter of a circle closing the tube.
      const phi = ((i - ALONG) / CAP) * (Math.PI / 2);
      t1 = 1 + (Math.sin(phi) * radiusAt(1)) / r.length;
      t = 1;
      rad = radiusAt(1) * Math.cos(phi);
    }
    const c = centre(Math.min(t1, 1.3));
    const tg = tangent(Math.min(t, 1));
    // Cross-section axes: side and the normal to the tangent in the up direction.
    const s0 = [sx, sy, sz];
    const n0 = [tg[1] * s0[2] - tg[2] * s0[1], tg[2] * s0[0] - tg[0] * s0[2], tg[0] * s0[1] - tg[1] * s0[0]];
    for (let k = 0; k < AROUND; k++) {
      const ang = (k / AROUND) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const v = i * AROUND + k;
      const nx = s0[0] * cs + n0[0] * sn;
      const ny = s0[1] * cs + n0[1] * sn;
      const nz = s0[2] * cs + n0[2] * sn;
      // On the cap the normal tilts to the tangent as the radius closes.
      const cap = i > ALONG ? (i - ALONG) / CAP : 0;
      const cosC = Math.cos(cap * (Math.PI / 2));
      const sinC = Math.sin(cap * (Math.PI / 2));
      const px = c[0] + nx * rad;
      const py = c[1] + ny * rad;
      const pz = c[2] + nz * rad;
      positions[v * 3] = px;
      positions[v * 3 + 1] = py;
      positions[v * 3 + 2] = pz;
      normals[v * 3] = nx * cosC + tg[0] * sinC;
      normals[v * 3 + 1] = ny * cosC + tg[1] * sinC;
      normals[v * 3 + 2] = nz * cosC + tg[2] * sinC;
      region[v * 4] = (r.u ?? 0) + (t * r.length) / bodyLength;
      region[v * 4 + 1] = k / AROUND;
      region[v * 4 + 2] = LIMB;
      region[v * 4 + 3] = r.radius;
    }
  }
  /** @type {number[]} */
  const idx = [];
  for (let i = 0; i + 1 < rows; i++) {
    for (let k = 0; k < AROUND; k++) {
      const a = i * AROUND + k;
      const b = i * AROUND + ((k + 1) % AROUND);
      const a1 = (i + 1) * AROUND + k;
      const b1 = (i + 1) * AROUND + ((k + 1) % AROUND);
      idx.push(a, a1, b, b, a1, b1);
    }
  }
  // Wind the triangles to face the way the normals do.
  let flip = false;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3;
    const b = idx[t + 1] * 3;
    const d = idx[t + 2] * 3;
    const e1 = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
    const e2 = [positions[d] - positions[a], positions[d + 1] - positions[a + 1], positions[d + 2] - positions[a + 2]];
    const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(g[0], g[1], g[2]) < 1e-18) continue;
    flip = g[0] * normals[a] + g[1] * normals[a + 1] + g[2] * normals[a + 2] < 0;
    break;
  }
  if (flip) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  return { positions, normals, indices: new Uint32Array(idx), region, shade: null, bone: r.bone };
}

/**
 * Every digit of an anatomy, merged into one mesh per bone.
 * @param {Anatomy} anatomy
 * @returns {PartMesh[]}
 */
export function buildDigits(anatomy) {
  /** @type {Map<number, PartMesh[]>} */
  const byBone = new Map();
  for (const r of anatomy.rigid) {
    if (r.kind !== "digit") continue;
    const list = byBone.get(r.bone) ?? [];
    list.push(digitMesh(r, anatomy.length));
    byBone.set(r.bone, list);
  }
  return [...byBone.values()].map(mergeMeshes);
}

/**
 * Concatenate meshes that ride on the same bone.
 * @param {PartMesh[]} list
 * @returns {PartMesh}
 */
export function mergeMeshes(list) {
  let nv = 0;
  let ni = 0;
  for (const m of list) {
    nv += m.positions.length / 3;
    ni += m.indices.length;
  }
  const positions = new Float32Array(nv * 3);
  const normals = new Float32Array(nv * 3);
  const region = new Float32Array(nv * 4);
  const indices = new Uint32Array(ni);
  let vo = 0;
  let io = 0;
  for (const m of list) {
    positions.set(m.positions, vo * 3);
    normals.set(m.normals, vo * 3);
    region.set(m.region, vo * 4);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vo;
    vo += m.positions.length / 3;
    io += m.indices.length;
  }
  return { positions, normals, indices, region, shade: null, bone: list[0].bone };
}
