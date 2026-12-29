// @ts-check
// Skinning weights and pattern coordinates for the meshed skin. Pure (no three), for the mesh worker.
//
// Each vertex is weighted to the bones whose primitives are near it: a bone's weight falls off as
// exp(-gap / k) with the gap between its nearest primitive and the vertex's nearest, k a share of the
// bone's own radius; the four heaviest are kept and normalised, so fillets between a limb and the trunk
// bend smoothly. A vertex goes only with flesh it is joined to (limb-nets.js): a limb's and the trunk's
// bones reach across to each other at the limb's root and nowhere else, so a leg lying along the belly
// does not drag it, and one leg never pulls at another. (The lower jaw is its own mesh, weighted wholly to the jaw bone: see `mouth-kit.js`.)
// `aRegion` holds (u, v, region, thickness): u along the body (body lengths, 0 at the nose) or, on a
// limb, along it; v round the body from the back (0) to the belly (1), the same on both flanks; the
// region (trunk, head, limb, keratin, plate, mouth); and the flesh's thickness, for translucency.

import { REGION } from "../../core/anatomy/build.js";
import { toBodyFrame } from "../../core/anatomy/pose.js";
import { PRIM_OFFSETS, PRIM_STRIDE, primDistance, primParam } from "../../core/anatomy/field.js";
import { beyondRoot } from "./limb-nets.js";

/** @typedef {import("../../core/anatomy/field.js").Field} Field */
/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */

/** Bones kept per vertex. */
const KEEP = 4;

/** Over how far beyond a root's reach a limb and the trunk let go of each other, in the root's thicknesses. */
const LET_GO = 5;
/** How much faster one part's hold on another's root falls off with the way out of the trunk's skin than its own. */
const APART = 4;
/** Over how much of a limb's thickness at its root the trunk's hold on it fades, where the trunk's own is more. */
const HOLD = 1;
/** Flesh this many of its bone's radii further off than the nearest has no weight to speak of. */
const FAINT = 3.2;

/** How far a point is from a primitive's box. @param {Float64Array} boxes @param {number} i @param {number} x @param {number} y @param {number} z */
function boxGap(boxes, i, x, y, z) {
  const o = i * 6;
  const dx = Math.max(boxes[o] - x, x - boxes[o + 3], 0);
  const dy = Math.max(boxes[o + 1] - y, y - boxes[o + 4], 0);
  const dz = Math.max(boxes[o + 2] - z, z - boxes[o + 5], 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** What is added to the gap to flesh across a root: nothing at the root, growing without end to where it lets go. @param {import("./limb-nets.js").Root | undefined} root @param {number} x @param {number} y @param {number} z */
function acrossRoot(root, x, y, z) {
  if (!root) return Infinity;
  const t = beyondRoot(root, x, y, z) / LET_GO;
  return t >= 1 ? Infinity : (root.radius * t * t) / (1 - t);
}

/** @param {number} e0 @param {number} e1 @param {number} x */
const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The spine's joints in the body's own frame, once per anatomy. @type {WeakMap<object, number[][]>} */
const jointCache = new WeakMap();
/** @param {Anatomy} anatomy @returns {number[][]} */
function bodyJoints(anatomy) {
  let j = jointCache.get(anatomy);
  if (!j) {
    j = anatomy.spine.joints.map((p) => (anatomy.pose && anatomy.pose.pitch !== 0 ? toBodyFrame(anatomy, p) : p));
    jointCache.set(anatomy, j);
  }
  return j;
}

/**
 * How far a point is ahead of the neck joint, measured along the spine (the body's own frame): positive on the head's side,
 * negative behind. Measuring along the spine and not along x keeps the head's skin the head's when the spine is bent: with the
 * spine turned up, much of the trunk stands "ahead" of the neck in x and was pinned to the head bone (found by
 * tools/rig-audit.js on a body stood upright by its spine stations: the whole trunk tore).
 * @param {Anatomy} anatomy
 * @param {number} x
 * @param {number} y
 * @param {number} z a point in the body's own frame
 */
function aheadOfNeck(anatomy, x, y, z) {
  const j = bodyJoints(anatomy);
  if (j.length < 3) return x - (j[1] ? j[1][0] : -Infinity);
  let best = Infinity;
  let at = 0;
  let along = 0;
  for (let k = 0; k + 1 < j.length; k++) {
    const a = j[k];
    const c = j[k + 1];
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
    const len2 = dx * dx + dy * dy + dz * dz;
    const len = Math.sqrt(len2);
    let t = len2 > 1e-14 ? ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / len2 : 0;
    // The ends run on: a point beyond the nose is still the head's.
    if (k > 0) t = Math.max(0, t);
    t = Math.min(1, t);
    const px = a[0] + dx * t - x, py = a[1] + dy * t - y, pz = a[2] + dz * t - z;
    const d2 = px * px + py * py + pz * pz;
    if (d2 < best) {
      best = d2;
      at = k;
      along = t * len;
    }
  }
  const len0 = Math.hypot(j[1][0] - j[0][0], j[1][1] - j[0][1], j[1][2] - j[0][2]);
  // On the head's segment: the way from the neck joint towards the nose. Behind: minus the way from the neck joint.
  if (at === 0) return len0 - along;
  let back = along;
  for (let k = 1; k < at; k++) back += Math.hypot(j[k + 1][0] - j[k][0], j[k + 1][1] - j[k][1], j[k + 1][2] - j[k][2]);
  return -back;
}

/**
 * How far along the spine itself a point is, in body lengths from the nose: with the soft finish the pattern runs by this,
 * so that stripes go round a raised neck and not straight down through it.
 * @param {Anatomy} anatomy @param {number} x @param {number} y @param {number} z a point in the body's own frame
 */
function alongSpine(anatomy, x, y, z) {
  const j = bodyJoints(anatomy);
  let best = Infinity;
  let far = 0;
  let from = 0;
  for (let k = 0; k + 1 < j.length; k++) {
    const [a, c] = [j[k], j[k + 1]];
    const [dx, dy, dz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const len = Math.hypot(dx, dy, dz) || 1e-9;
    let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (len * len);
    // The ends run on past the nose and the tail.
    if (k > 0) t = Math.max(0, t);
    if (k + 2 < j.length) t = Math.min(1, t);
    const d2 = (a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2 + (a[2] + dz * t - z) ** 2;
    if (d2 < best) {
      best = d2;
      far = from + t * len;
    }
    from += len;
  }
  return far / anatomy.length;
}
/** Whether the pattern runs so. @param {Anatomy} anatomy */
const bySpine = (anatomy) => (anatomy.paint?.soft ?? 0) > 0.5;

/**
 * The body's own pattern coordinates at a point: u along the body from the nose (body lengths), round it
 * from the back (0) to the belly (1), and the flesh's thickness there.
 * @param {Anatomy} anatomy
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {Float64Array | Float32Array | number[]} out written [u, around, thickness]
 */
export function bodyCoords(anatomy, x, y, z, out) {
  // The body's own frame, lying along x (a pitched body is turned back first).
  if (anatomy.pose && anatomy.pose.pitch !== 0) [x, y, z] = toBodyFrame(anatomy, [x, y, z]);
  const joints = bodyJoints(anatomy);
  const L = anatomy.length;
  out[0] = Math.max(-0.2, Math.min(1.2, bySpine(anatomy) ? alongSpine(anatomy, x, y, z) : 0.5 - x / L));
  let k = 0;
  while (k + 2 < joints.length && joints[k + 1][0] > x) k++;
  const a = joints[k];
  const c = joints[k + 1];
  const t = a[0] === c[0] ? 0 : Math.max(0, Math.min(1, (a[0] - x) / (a[0] - c[0])));
  const cz = a[2] + (c[2] - a[2]) * t;
  out[1] = Math.acos(Math.max(-1, Math.min(1, (z - cz) / (Math.hypot(y, z - cz) || 1)))) / Math.PI;
  out[2] = Math.min(anatomy.spine.radii[k] + (anatomy.spine.radii[k + 1] - anatomy.spine.radii[k]) * t, anatomy.spine.depths[k] + (anatomy.spine.depths[k + 1] - anatomy.spine.depths[k]) * t);
}

/**
 * @param {Field} field
 * @param {Anatomy} anatomy
 * @param {Float32Array} positions
 * @param {number} cell the mesh's cell size: vertices within it of a carving lie on the carved surface
 * @param {{ owner: Int32Array, roots: Map<number, import("./limb-nets.js").Root> }} surfaces whose surface each vertex is on, and where each part joins the trunk
 * @returns {{ skinIndex: Uint16Array, skinWeight: Float32Array, region: Float32Array, flow: Float32Array }}
 */
export function skinWeights(field, anatomy, positions, cell, { owner, roots }) {
  const n = positions.length / 3;
  const skinIndex = new Uint16Array(n * KEEP);
  const skinWeight = new Float32Array(n * KEEP);
  const region = new Float32Array(n * 4);
  // Which way the hide's grain runs at each vertex: along its bones, towards the tail and out along a limb.
  const flow = new Float32Array(n * 3);
  const grain = anatomy.bones.map((b) => {
    const d = [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]];
    const l = (Math.hypot(d[0], d[1], d[2]) || 1) * (b.name === "jaw" ? -1 : 1);
    return [d[0] / l, d[1] / l, d[2] / l];
  });
  const data = field.data;
  const L = anatomy.length;
  const boneRadius = anatomy.bones.map((b) => Math.max(b.radius, 0.004 * L));
  // Per vertex scratch: nearest gap per bone touched.
  const touched = new Int32Array(anatomy.bones.length);
  const gap = new Float64Array(anatomy.bones.length).fill(Infinity);
  const param = new Float64Array(3);
  const coords = new Float64Array(3);
  /** The flesh by whose it is, the trunk's first, with the box round it and how far off it still has weight. @type {{ group: number, prims: number[], box: Float64Array, reach: number }[]} */
  const flesh = [];
  const pieceOf = (/** @type {number} */ group) => {
    let f = flesh.find((o) => o.group === group);
    if (!f) flesh.push((f = { group, prims: [], box: new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]), reach: 0 }));
    return f;
  };
  const trunk = pieceOf(0);
  for (let i = 0; i < field.count; i++) {
    const f = pieceOf(data[i * PRIM_STRIDE + PRIM_OFFSETS.GROUP]);
    f.prims.push(i);
    f.reach = Math.max(f.reach, FAINT * boneRadius[data[i * PRIM_STRIDE + PRIM_OFFSETS.BONE]]);
    for (let k = 0; k < 3; k++) {
      f.box[k] = Math.min(f.box[k], field.boxes[i * 6 + k]);
      f.box[k + 3] = Math.max(f.box[k + 3], field.boxes[i * 6 + k + 3]);
    }
  }
  /** Each surface's own flesh first, so that what is out of reach is known at once. @type {Map<number, typeof flesh>} */
  const orders = new Map();
  for (const f of flesh) orders.set(f.group, [f, ...flesh.filter((o) => o !== f)]);

  // Where a limb's own way along begins, against where its flesh was built to say it does.
  const ahead = anatomy.parts.map((p) => {
    if (!bySpine(anatomy) || !p.joints.length) return 0;
    bodyCoords(anatomy, p.joints[0][0], p.joints[0][1], p.joints[0][2], coords);
    return coords[0] - (0.5 - (anatomy.pose?.pitch ? toBodyFrame(anatomy, p.joints[0]) : p.joints[0])[0] / L);
  });

  for (let v = 0; v < n; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    let count = 0;
    let best = Infinity;
    let bestPrim = -1;
    let carved = -1;
    let body = Infinity;
    const on = owner[v];
    const root = roots.get(on);
    // The trunk's flesh, from a part's surface; and how far out of the trunk that is.
    const toTrunk = on ? acrossRoot(root, x, y, z) : 0;
    let skin = -1;
    const outOfTrunk = () => {
      if (skin >= 0) return skin;
      let d = Infinity;
      for (const i of trunk.prims) if (data[i * PRIM_STRIDE + PRIM_OFFSETS.OP] !== 1 && boxGap(field.boxes, i, x, y, z) < d) d = Math.min(d, primDistance(data, i, x, y, z));
      return (skin = Math.max(0, d));
    };
    // Every piece of flesh in reach is looked at, not only what the field lists for the brick the vertex is in: a stout trunk's
    // hold on a thigh, cut off at a brick's face, tore the thigh across there.
    for (const { group, prims, box, reach } of orders.get(on) ?? flesh) {
      if (group && boxGap(box, 0, x, y, z) > best + reach) continue;
      let far = 0;
      if (group !== on) {
        far = on ? toTrunk : 0;
        if (group && far < Infinity) far += acrossRoot(roots.get(group), x, y, z);
        if (far === Infinity) continue;
        if (group && on) far += APART * outOfTrunk();
      }
      for (const i of prims) {
        const o = i * PRIM_STRIDE;
        const bone = data[o + PRIM_OFFSETS.BONE];
        const carves = data[o + PRIM_OFFSETS.OP] === 1;
        if (!carves && boxGap(field.boxes, i, x, y, z) + far > best + FAINT * boneRadius[bone]) continue;
        const d = primDistance(data, i, x, y, z) + far;
        if (carves) {
          // On a carved surface the carving's own distance is about zero.
          if (Math.abs(d) < cell * 0.6 && carved < 0) carved = i;
          continue;
        }
        if (d < best) {
          best = d;
          bestPrim = i;
        }
        if (data[o + PRIM_OFFSETS.REGION] !== REGION.limb && d < body) body = d;
        if (gap[bone] === Infinity) touched[count++] = bone;
        if (d < gap[bone]) gap[bone] = d;
      }
    }
    // Weights by gap from the nearest primitive, top four.
    /** @type {[number, number][]} */
    const ws = [];
    for (let t = 0; t < count; t++) {
      const bone = touched[t];
      // On a limb the trunk's hold fades over the limb's own thickness: over a stout trunk's it would reach the knee.
      const soft = root && anatomy.bones[bone].part !== anatomy.bones[data[bestPrim * PRIM_STRIDE + PRIM_OFFSETS.BONE]].part ? Math.min(boneRadius[bone], HOLD * root.radius) : boneRadius[bone];
      const w = Math.exp(-Math.max(0, gap[bone] - best) / (0.45 * soft));
      ws.push([bone, w]);
      gap[bone] = Infinity;
    }
    ws.sort((p, q) => q[1] - p[1]);
    if (!ws.length) ws.push([0, 1]);
    ws.length = Math.min(ws.length, KEEP);
    let sum = 0;
    for (const [, w] of ws) sum += w;
    for (const p of ws) p[1] /= sum;
    // The head's skin, ahead of the neck joint, belongs wholly to the head bone. Eyes and the mouth part ride
    // on that bone, so skin blended with the neck's would turn differently from them when the head turns,
    // and an eye would sink into it.
    // Only the head's own skin: a limb or a part that stands out of the body ahead of that joint (a front leg set near the
    // head, an arm reaching forward) keeps its own bones, else the head's turn drags it off its root (found by
    // tools/rig-audit.js: legs dropped near the head tore at every head turn).
    const bodyPoint = anatomy.pose && anatomy.pose.pitch !== 0 ? toBodyFrame(anatomy, [x, y, z]) : [x, y, z];
    let limbness = 0;
    if (bestPrim >= 0 && data[bestPrim * PRIM_STRIDE + PRIM_OFFSETS.REGION] === REGION.limb) {
      const lb = data[bestPrim * PRIM_STRIDE + PRIM_OFFSETS.BONE];
      limbness = smoothstep(0, 1.2 * boneRadius[lb], body - best);
    }
    const toHead = smoothstep(-0.02 * L, 0.04 * L, aheadOfNeck(anatomy, bodyPoint[0], bodyPoint[1], bodyPoint[2])) * (1 - limbness);
    if (toHead > 0) {
      for (const p of ws) p[1] *= 1 - toHead;
      const h = ws.findIndex((p) => p[0] === 0);
      if (h >= 0) ws[h][1] += toHead;
      else if (ws.length < KEEP) ws.push([0, toHead]);
      else ws[KEEP - 1] = [0, toHead];
      let t = 0;
      for (const p of ws) t += p[1];
      for (const p of ws) p[1] /= t || 1;
    }
    for (let k = 0; k < KEEP; k++) {
      skinIndex[v * KEEP + k] = k < ws.length ? ws[k][0] : 0;
      skinWeight[v * KEEP + k] = k < ws.length ? ws[k][1] : 0;
    }
    for (const [bone, w] of ws) for (let c = 0; c < 3; c++) flow[v * 3 + c] += grain[bone][c] * w;

    // Region and pattern coordinates.
    let reg = bestPrim >= 0 ? data[bestPrim * PRIM_STRIDE + PRIM_OFFSETS.REGION] : REGION.trunk;
    if (carved >= 0) reg = data[carved * PRIM_STRIDE + PRIM_OFFSETS.REGION];
    // Along the body by x, round it from the spine's centre line there.
    bodyCoords(anatomy, x, y, z, coords);
    let u = coords[0];
    let around = coords[1];
    let thick = coords[2];
    if (reg === REGION.limb && bestPrim >= 0) {
      // On a limb: along it (continuing from the body's u at the root) and round it, blended in from the
      // body's coordinates over its first segment so the skin has no seam.
      primParam(field, bestPrim, x, y, z, param);
      const o = bestPrim * PRIM_STRIDE;
      const along = data[o + PRIM_OFFSETS.U0] + (data[o + PRIM_OFFSETS.U1] - data[o + PRIM_OFFSETS.U0]) * param[0] + (ahead[anatomy.bones[data[o + PRIM_OFFSETS.BONE]].part] ?? 0);
      // How far out of the body's own skin the vertex stands, against the limb's thickness there.
      const blend = smoothstep(0, param[2] * 1.2, body - best);
      u = u + (along - u) * blend;
      // Not into the belly's pale, though (`around` past 0.45, skin-material.js): on a thigh, which faces out and up into the
      // light, that lay as a ragged white cuff.
      const flank = Math.min(around, 0.45);
      const limbAround = Math.min(param[1], 0.45 + 0.55 * blend);
      around = around + (flank - around) * smoothstep(0, 0.2 * param[2], body - best);
      around = around + (limbAround - around) * blend;
      thick = thick + (param[2] - thick) * blend;
      // The region carries the blend too, so the shader eases a limb's colour in.
      reg = REGION.trunk + (REGION.limb - REGION.trunk) * blend;
    }
    region[v * 4] = u;
    region[v * 4 + 1] = around;
    region[v * 4 + 3] = thick;
    region[v * 4 + 2] = reg;
  }
  return { skinIndex, skinWeight, region, flow };
}
