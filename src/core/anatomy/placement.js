// @ts-check
// Where things go on a body, for the editor: the inverse of how `anatomyOf` places a part (at, around, side
// from a point on the skin), which part a point is nearest, and the length gene that gives a part a wanted
// length. Pure, so the editor's picking and handles are tested without a renderer.

import { dirToBody, rotatePoint, toBodyFrame, toWorldFrame } from "./pose.js";
import { segmentsOf } from "./tags.js";
import { compileField, evalField } from "./field.js";

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {import("./vec3.js").Vec3} Vec3 */

/** Limb length as a share of the body: a gene of 0 to 1 gives this range (build.js: `lerp(0.06, 0.5 | 0.8, length)`). */
export const LIMB_LENGTH = Object.freeze({ min: 0.06, max: 0.5, tentacleMax: 0.8 });
/** A feeler's: `lerp(0.04, 0.55, length)`. */
export const FEELER_LENGTH = Object.freeze({ min: 0.04, max: 0.55 });

/**
 * The shortest step a ray takes finding the skin, in body lengths: the field's distance bound falls to 0 off the skin
 * near long primitives, and a step this short never passes through skin the mesher draws.
 */
export const RAY_STEP = 0.002;

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The (at, around, side) a part placed at a point on the skin would have: `at` along the body (0 nose, 1 tail),
 * `around` from the back (0) to the belly (1) and the side the point is on (1 left, -1 right, 0 on the midline).
 * @param {Anatomy} anatomy
 * @param {Vec3} p a point in the creature's space
 * @returns {{ at: number, around: number, side: number }}
 */
export function placementAt(anatomy, point) {
  // In the frame the body was built in, lying along x; the spine there may still turn any way in its side plane.
  const p = toBodyFrame(anatomy, point);
  const j = anatomy.spine.joints.map((q) => toBodyFrame(anatomy, q));
  const { k, t } = nearestOnSpine(j, p);
  const a = j[k];
  const c = j[k + 1];
  const cx = a[0] + (c[0] - a[0]) * t;
  const cz = a[2] + (c[2] - a[2]) * t;
  // The back is square to the spine in its side plane (as the trunk is built).
  const tan = norm3([c[0] - a[0], 0, c[2] - a[2]]);
  const up = [tan[2], 0, -tan[0]];
  const dz = (p[0] - cx) * up[0] + (p[2] - cz) * up[2];
  const around = Math.atan2(Math.abs(p[1]), dz) / Math.PI;
  const side = Math.abs(p[1]) < 1e-6 ? 0 : p[1] > 0 ? 1 : -1;
  const us = anatomy.spine.u;
  const u = us[k] + (us[k + 1] - us[k]) * t;
  return { at: clamp(u, 0, 1), around: clamp(around, 0, 1), side };
}

/**
 * The spine segment (from joint k to k + 1) a point is nearest, and how far along it (in the side plane: a point beside
 * the body is measured from the spine's line, not across to the other flank).
 * @param {readonly Vec3[]} j the spine's joints
 * @param {ArrayLike<number>} p
 * @returns {{ k: number, t: number }}
 */
export function nearestOnSpine(j, p) {
  let best = Infinity;
  let k = 0;
  let t = 0;
  for (let i = 0; i + 1 < j.length; i++) {
    const a = j[i];
    const c = j[i + 1];
    const dx = c[0] - a[0], dz = c[2] - a[2];
    const len2 = dx * dx + dz * dz;
    // The ends run on, so a point past the nose or the tail tip still finds them.
    let s = len2 > 1e-18 ? ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len2 : 0;
    s = clamp(s, i === 0 ? -Infinity : 0, i + 2 === j.length ? Infinity : 1);
    const d = (a[0] + dx * s - p[0]) ** 2 + (a[2] + dz * s - p[2]) ** 2;
    if (d < best) (best = d), (k = i), (t = s);
  }
  return { k, t: clamp(t, 0, 1) };
}

/**
 * The parts of a body, nearest to a point first, within a distance: for picking a placed part by clicking it.
 * A part is its joints and tips and the bodies it carries; eyes, details and the mouth are points.
 * @param {Anatomy} anatomy
 * @param {Vec3} p
 * @param {number} maxDistance metres
 * @returns {{ index: number, distance: number }[]}
 */
export function partsNear(anatomy, p, maxDistance) {
  /** @type {{ index: number, distance: number }[]} */
  const out = [];
  anatomy.parts.forEach((part, index) => {
    if (part.kind === "mouth") return;
    const d = distanceToPart(part, p);
    if (d <= maxDistance) out.push({ index, distance: d });
  });
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

/**
 * The parts a ray passes near, nearest first: for clicking a part on screen, where thin parts need a margin of a
 * few pixels. Distances are from the part's skeleton, less its radius. Mouths are parts like any other (a mouth's
 * skeleton runs from its hinge to its tip), so a placed mouth can be picked, moved, turned and resized.
 * @param {Anatomy} anatomy
 * @param {Vec3} origin
 * @param {Vec3} dir unit
 * @param {number} tolerance metres of margin (grows the reach of every part by this much)
 * @returns {{ index: number, distance: number, along: number }[]}
 */
export function partsNearRay(anatomy, origin, dir, tolerance) {
  /** @type {{ index: number, distance: number, along: number }[]} */
  const out = [];
  anatomy.parts.forEach((part, index) => {
    const pts = partPoints(part);
    let best = Infinity;
    let along = 0;
    for (let i = 0; i + (pts.length > 1 ? 1 : 0) < pts.length; i++) {
      const a = pts[i];
      const b = pts.length > 1 ? pts[i + 1] : pts[i];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        const w = [q[0] - origin[0], q[1] - origin[1], q[2] - origin[2]];
        const s = w[0] * dir[0] + w[1] * dir[1] + w[2] * dir[2];
        if (s < 0) continue;
        const d = Math.hypot(w[0] - dir[0] * s, w[1] - dir[1] * s, w[2] - dir[2] * s);
        if (d < best) {
          best = d;
          along = s;
        }
      }
    }
    const reach = best - (part.kind === "eye" ? part.size : 0.5 * part.rootRadius);
    if (reach <= tolerance) out.push({ index, distance: Math.max(0, reach), along });
  });
  out.sort((a, b) => a.distance - b.distance || a.along - b.along);
  return out;
}

/**
 * The points that stand for a part: joints, tips and the middle of what it carries.
 * @param {Part} part
 * @returns {Vec3[]}
 */
function partPoints(part) {
  /** @type {Vec3[]} */
  const pts = [...part.joints];
  if (part.kind === "app") {
    pts.push(part.fanOrigin);
    const mid = part.rays[(part.rays.length - 1) >> 1];
    if (mid) pts.push([part.fanOrigin[0] + mid.dir[0] * mid.length, part.fanOrigin[1] + mid.dir[1] * mid.length, part.fanOrigin[2] + mid.dir[2] * mid.length]);
  } else if (part.kind === "detail") {
    pts.push(part.frame.origin, [part.frame.origin[0] + part.frame.dir[0] * part.size, part.frame.origin[1] + part.frame.dir[1] * part.size, part.frame.origin[2] + part.frame.dir[2] * part.size]);
  }
  return pts;
}

/**
 * @param {Part} part
 * @param {Vec3} p
 */
function distanceToPart(part, p) {
  /** @type {Vec3[]} */
  const pts = [...part.joints];
  if (part.kind === "app") {
    pts.push(part.fanOrigin);
    for (const r of part.rays) pts.push([part.fanOrigin[0] + r.dir[0] * r.length, part.fanOrigin[1] + r.dir[1] * r.length, part.fanOrigin[2] + r.dir[2] * r.length]);
  } else if (part.kind === "detail") {
    pts.push(part.frame.origin, [part.frame.origin[0] + part.frame.dir[0] * part.size, part.frame.origin[1] + part.frame.dir[1] * part.size, part.frame.origin[2] + part.frame.dir[2] * part.size]);
  }
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    best = Math.min(best, Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]));
    if (i + 1 < pts.length) best = Math.min(best, segmentDistance(p, pts[i], pts[i + 1]));
  }
  return Math.max(0, best - (part.kind === "eye" ? part.size : 0.5 * part.rootRadius));
}

/**
 * @param {Vec3} p
 * @param {Vec3} a
 * @param {Vec3} b
 */
function segmentDistance(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = l2 < 1e-18 ? 0 : clamp((ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2, 0, 1);
  return Math.hypot(p[0] - (a[0] + ab[0] * t), p[1] - (a[1] + ab[1] * t), p[2] - (a[2] + ab[2] * t));
}

/**
 * The `length` gene that gives a part a wanted length, for the parts whose length is a plain range of the
 * body's (limbs, tentacles and tails, and feelers); null for the rest.
 * @param {Anatomy} anatomy
 * @param {Part} part
 * @param {number} metres
 * @returns {number | null}
 */
export function lengthGeneFor(anatomy, part, metres) {
  // A part's length is reckoned against the body's scale, as build.js sizes it.
  const L = anatomy.scale;
  if (part.kind === "app") {
    const g = part.genes;
    const tentacle = g.webbing < 0.2 && g.skeleton < 0.5;
    const r = LIMB_LENGTH;
    return clamp((metres / L - r.min) / ((tentacle ? r.tentacleMax : r.max) - r.min), 0, 1);
  }
  if (part.kind === "feeler") return clamp((metres / L - FEELER_LENGTH.min) / (FEELER_LENGTH.max - FEELER_LENGTH.min), 0, 1);
  return null;
}

/** Whether a part's pieces number to a jointed limb (a handle may bend it). @param {Part} part */
export function isJointed(part) {
  return part.kind === "app" && segmentsOf(part.genes.joints) >= 2;
}

/**
 * The pitch (radians, nose up positive) that points a body's nose along a direction of the standing body's space.
 * @param {Vec3} dir
 */
export function pitchToward(dir) {
  return Math.atan2(dir[2], Math.abs(dir[0]) < 1e-9 && Math.abs(dir[2]) < 1e-9 ? 1 : dir[0]);
}

/**
 * The sweep and elevation genes that point a limb along a direction, the inverse of how `anatomyOf` aims it:
 * the direction leaves the skin along the normal and leans back by `sweep`, then up or down by `elevation`.
 * Found by search, so it is exact only where the genes can reach.
 * @param {Anatomy} anatomy
 * @param {Part} part a limb
 * @param {Vec3} wanted a direction of the standing body's space
 * @returns {{ sweep: number, elevation: number, error: number }}
 */
export function aimGenes(anatomy, part, wanted) {
  const n = norm3(dirToBody(anatomy, part.frame.normal));
  const back = /** @type {Vec3} */ ([-1, 0, 0]);
  const rej = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => {
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return /** @type {Vec3} */ ([a[0] - b[0] * d, a[1] - b[1] * d, a[2] - b[2] * d]);
  };
  const backPerp = norm3(rej(back, n));
  const want = norm3(dirToBody(anatomy, wanted));
  const midline = part.side === 0;
  let best = { sweep: part.genes.sweep, elevation: part.genes.elevation, error: Infinity };
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const sweep = i / steps;
    const a = sweep * (Math.PI / 2) * 0.95;
    const d0 = /** @type {Vec3} */ ([n[0] * Math.cos(a) + backPerp[0] * Math.sin(a), n[1] * Math.cos(a) + backPerp[1] * Math.sin(a), n[2] * Math.cos(a) + backPerp[2] * Math.sin(a)]);
    for (let j = 0; j <= (midline ? 0 : steps); j++) {
      const elevation = midline ? part.genes.elevation : j / steps;
      const d = midline ? d0 : norm3([d0[0], d0[1], d0[2] + (elevation - 0.5) * 1.6]);
      const err = Math.acos(clamp(d[0] * want[0] + d[1] * want[1] + d[2] * want[2], -1, 1));
      if (err < best.error) best = { sweep, elevation, error: err };
    }
  }
  return best;
}

/** @param {Vec3} a @returns {Vec3} */
function norm3(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * A point on the body's back at u along it (0 nose, 1 tail), standing off the skin by a share of its depth, with the
 * spine's direction there (towards the tail) and the back's direction; all in the standing body's space.
 * @param {Anatomy} anatomy
 * @param {number} u
 * @param {number} [lift] share of the body's half height above the middle line (1 is the skin)
 * @returns {{ p: Vec3, tangent: Vec3, up: Vec3, depth: number, width: number }}
 */
export function spinePoint(anatomy, u, lift = 0) {
  const sp = anatomy.spine;
  const us = sp.u;
  let k = 0;
  while (k + 2 < us.length && us[k + 1] < u) k++;
  const t = clamp((u - us[k]) / ((us[k + 1] - us[k]) || 1), 0, 1);
  const a = sp.joints[k];
  const b = sp.joints[k + 1];
  const tangent = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  // The back is square to the spine in its side plane (the body's side is y however it stands), as the trunk is built.
  const up = norm3([tangent[2], 0, -tangent[0]]);
  const depth = sp.depths[k] + (sp.depths[k + 1] - sp.depths[k]) * t;
  const width = sp.radii[k] + (sp.radii[k + 1] - sp.radii[k]) * t;
  const base = /** @type {Vec3} */ ([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  return { p: [base[0] + up[0] * depth * lift, base[1] + up[1] * depth * lift, base[2] + up[2] * depth * lift], tangent, up, depth, width };
}

/** How far past its own radii the trunk is taken to reach (`trunkReach`): its skin blends out over them a little. */
const SKIN_OVER = 1.15;

/**
 * How far along a ray from a point in the trunk the trunk last reaches, whatever gaps lie between (a neck, then the head).
 * @param {Anatomy} anatomy
 * @param {readonly number[]} from
 * @param {readonly number[]} dir unit
 * @returns {number} 0 when the ray never meets it
 */
export function trunkReach(anatomy, from, dir) {
  const { joints, radii, depths } = anatomy.spine;
  let last = 0;
  // Each stretch of the spine as a row of ellipsoids: as wide as the body to the side, as deep as it is in the side plane.
  for (let k = 0; k + 1 < joints.length; k++) {
    const [a, b] = [joints[k], joints[k + 1]];
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const w = SKIN_OVER * (radii[k] + (radii[k + 1] - radii[k]) * t) || 1e-9;
      const d = SKIN_OVER * (depths[k] + (depths[k + 1] - depths[k]) * t) || 1e-9;
      const o = [0, 1, 2].map((c) => (from[c] - a[c] - (b[c] - a[c]) * t) / (c === 1 ? w : d));
      const v = [0, 1, 2].map((c) => dir[c] / (c === 1 ? w : d));
      const vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      const ov = o[0] * v[0] + o[1] * v[1] + o[2] * v[2];
      const under = ov * ov - vv * (o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1);
      if (under > 0) last = Math.max(last, (Math.sqrt(under) - ov) / vv);
    }
  }
  return last;
}

/**
 * The vertebra of the spine's chain nearest a point on the body (`anatomy.vertebrae`), and how far along (0 at the nose
 * to 1 at the tail) the point is.
 * @param {Anatomy} anatomy
 * @param {Vec3} point
 * @returns {{ vertebra: number, u: number }}
 */
export function vertebraNear(anatomy, point) {
  const u = placementAt(anatomy, point).at;
  const n = anatomy.vertebrae.count;
  return { vertebra: Math.max(0, Math.min(n - 1, Math.round(u * (n - 1)))), u };
}

void toWorldFrame;

/**
 * Where a ray passes by the body, for dragging a part about it: the point of the ray nearest the spine, if it
 * passes within `reach` of it (a multiple of the body's thickness there), else null. A part dragged over a thin limb or
 * the air beside the body then keeps following it, and only leaves it when the pointer is well away.
 * @param {Anatomy} anatomy
 * @param {Vec3} origin
 * @param {Vec3} dir unit
 * @param {number} [reach] in thicknesses of the body
 * @returns {Vec3 | null}
 */
export function bodyPointNearRay(anatomy, origin, dir, reach = 1.8) {
  const sp = anatomy.spine;
  let best = Infinity;
  /** @type {Vec3 | null} */
  let point = null;
  for (let k = 0; k + 1 < sp.joints.length; k++) {
    const a = sp.joints[k];
    const b = sp.joints[k + 1];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const w = [q[0] - origin[0], q[1] - origin[1], q[2] - origin[2]];
      const s = w[0] * dir[0] + w[1] * dir[1] + w[2] * dir[2];
      if (s < 0) continue;
      const along = [origin[0] + dir[0] * s, origin[1] + dir[1] * s, origin[2] + dir[2] * s];
      const d = Math.hypot(along[0] - q[0], along[1] - q[1], along[2] - q[2]);
      const thick = Math.max(sp.radii[k], sp.depths[k]) * reach;
      if (d < thick && d / thick < best) {
        best = d / thick;
        point = /** @type {Vec3} */ (along);
      }
    }
  }
  return point;
}

/**
 * How many segments the body's spine has, the head's included.
 * @param {Anatomy} anatomy
 */
export function spineSegmentsOf(anatomy) {
  let n = 0;
  for (const b of anatomy.bones) if (b.part < 0 && (b.name === "head" || /^spine\d+$/.test(b.name))) n++;
  return n;
}

/** The body's own surface (trunk, head, girdles: blend group 0) as a field, once per anatomy. @type {WeakMap<Anatomy, import("./field.js").Field>} */
const bodyFields = new WeakMap();

/**
 * The body's own skin (the trunk, head and girdles, never a part) as a field: a lower bound of the distance to it.
 * @param {Anatomy} anatomy
 * @returns {import("./field.js").Field}
 */
export function bodyFieldOf(anatomy) {
  let field = bodyFields.get(anatomy);
  if (!field) {
    const prims = anatomy.prims.filter((p) => (p.group ?? 0) === 0 && p.op === "add");
    field = compileField({ prims, length: anatomy.length, bounds: anatomy.bounds });
    bodyFields.set(anatomy, field);
  }
  return field;
}

/**
 * Where a ray first meets the body's own skin (the trunk and head, never a part), or null. The editor places parts on
 * this while a part is dragged: picking the mesh on show would catch the dragged part itself (it is in the preview), so
 * the part chased the pointer and the body jittered; nor are parts ever placed on other parts by accident.
 * Sphere-traced: each step is the field's lower bound of the distance (`evalField`'s `bound`; the mesher's field may count
 * only the primitives listed in a brick and overstate the distance, so a step leapt through a rounded stretch of skin and a
 * drop on the crown of an upright head landed 15 mm inside it). That bound is only a box's distance near a long primitive
 * and may fall to 0 well off the skin, so a step is never shorter than `RAY_STEP`, a hit is only where the exact field
 * says so, and a step that crossed the skin is halved back onto it.
 * @param {Anatomy} anatomy
 * @param {Vec3} origin
 * @param {Vec3} dir unit
 * @returns {Vec3 | null}
 */
export function bodySurfaceOnRay(anatomy, origin, dir) {
  const field = bodyFieldOf(anatomy);
  const L = anatomy.length;
  const far = 20 * L;
  const eps = 1e-4 * L;
  const least = RAY_STEP * L;
  /** @param {number} t */
  const at = (t) => /** @type {Vec3} */ ([origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t]);
  /** @param {number} t */
  const exact = (t) => {
    const p = at(t);
    return evalField(field, p[0], p[1], p[2]);
  };
  let before = 0;
  let t = 0;
  for (let i = 0; i < 4096 && t < far; i++) {
    const d = exact(t);
    if (d < eps) {
      if (d > -eps || t === 0) return at(t);
      // Crossed the skin in the last step: halve back onto it.
      let lo = before;
      let hi = t;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (exact(mid) < 0) hi = mid;
        else lo = mid;
      }
      return at(hi);
    }
    const p = at(t);
    before = t;
    t += Math.max(evalField(field, p[0], p[1], p[2], true), least);
  }
  return null;
}

/**
 * The trunk's cross-section at u along it (0 nose, 1 tail), measured on the body's own skin: its middle and its half
 * height and width, across the spine. For drawing the spine inside the trunk (the editor's vertebrae).
 * @param {Anatomy} anatomy
 * @param {number} u
 * @returns {{ centre: Vec3, halfHeight: number, halfWidth: number }}
 */
export function trunkSection(anatomy, u) {
  const sp = spinePoint(anatomy, u, 0);
  const side = norm3([sp.up[1] * sp.tangent[2] - sp.up[2] * sp.tangent[1], sp.up[2] * sp.tangent[0] - sp.up[0] * sp.tangent[2], sp.up[0] * sp.tangent[1] - sp.up[1] * sp.tangent[0]]);
  const R = 2 * Math.max(sp.depth, sp.width) + 0.1 * anatomy.length;
  /** Where the skin is met coming in from far out along a direction, as a distance from the spine point along it. @param {Vec3} d */
  const reach = (d) => {
    const hit = bodySurfaceOnRay(anatomy, [sp.p[0] + d[0] * R, sp.p[1] + d[1] * R, sp.p[2] + d[2] * R], [-d[0], -d[1], -d[2]]);
    return hit ? (hit[0] - sp.p[0]) * d[0] + (hit[1] - sp.p[1]) * d[1] + (hit[2] - sp.p[2]) * d[2] : null;
  };
  const top = reach(sp.up) ?? sp.depth;
  const bottom = -(reach([-sp.up[0], -sp.up[1], -sp.up[2]]) ?? sp.depth);
  const left = reach(side) ?? sp.width;
  const right = -(reach([-side[0], -side[1], -side[2]]) ?? sp.width);
  const mid = (top + bottom) / 2;
  const lat = (left + right) / 2;
  return {
    centre: [sp.p[0] + sp.up[0] * mid + side[0] * lat, sp.p[1] + sp.up[1] * mid + side[1] * lat, sp.p[2] + sp.up[2] * mid + side[2] * lat],
    halfHeight: Math.max(1e-4, (top - bottom) / 2),
    halfWidth: Math.max(1e-4, (left - right) / 2),
  };
}

/**
 * A mouth's seat for a point on the skin, the inverse of how `anatomyOf` seats one: `at` along the body (in the body's
 * own coordinate), and the way from the spine's line there (`seatCentre` in build.js) to the point as `around` (all the
 * way round: 0 the back, 0.25 the left flank, 0.5 the belly, 0.75 the right) and `lean` (above 0.5 towards the nose,
 * below towards the tail). A point on the front of the face leans fully forward from the nose.
 * A seat on the head's segment is laid in the head's own frame, before the head is tilted onto the neck (`bakeNeck`), so
 * the way is measured with that tilt taken back: without it, a head held up (a long upright neck) turned every drop on
 * its face into a seat on its crown.
 * @param {Anatomy} anatomy
 * @param {Vec3} point on the skin, in the creature's space
 * @returns {{ at: number, around: number, lean: number }}
 */
export function mouthSeatAt(anatomy, point) {
  const { at } = placementAt(anatomy, point);
  const neck = anatomy.pose.neck;
  const onHead = at < (anatomy.spine.u[1] ?? 0) && neck && neck.pitch !== 0;
  /** A point of the creature's space in the frame its seat is built in. @param {Vec3} q */
  const built = (q) => {
    const b = toBodyFrame(anatomy, q);
    return onHead ? rotatePoint(b, -neck.pitch, neck.pivot) : b;
  };
  const p = built(point);
  const c = built(spinePoint(anatomy, at, 0).p);
  const d = norm3([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  const phi = Math.atan2(d[0], Math.hypot(d[1], d[2]));
  const around = (Math.atan2(d[1], d[2]) / (2 * Math.PI) + 1) % 1;
  return { at, around, lean: clamp(0.5 + phi / (0.9 * Math.PI), 0, 1) };
}
