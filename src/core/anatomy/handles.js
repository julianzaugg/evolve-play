// @ts-check
// Shape handles on parts (docs/design/part-handles.md): the player's reshaping of a placed rigblock, as Spore's deform
// handles were. A handle is one number, 0 to 1, that scrubs an authored pose of the part's bones (location, rotation,
// scale) and shape keys; between the pose's keys it is eased. Handle values are player data on the part (the anatomy
// block's handle section), inherited as they are and never mutated; what they change about function is paid for
// through the shaped geometry the physiology reads, never through the handle's number.
//
// The definitions come from each rigblock's manifest (written by its Blender build), through the generated
// `part-rigs.js`; this file never reads a glb. Plain data and pure functions, shared by the anatomy and the renderer, so
// both pose a part the same way.

import { RIGS } from "./part-rigs.js";
import { HANDLES_PER_SLOT, HANDLE_UNSET } from "./genes.js";

export { HANDLES_PER_SLOT, HANDLE_UNSET };

/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {[Vec3, Vec3, Vec3]} Basis a frame's x, y and z axes */

/**
 * A bone's pose in a handle key: `loc` a move in the bone's own rest frame (x along the bone, z its up), in the part's
 * units; `rot` Euler degrees about the bone's own x, then y, then z (intrinsic); `scale` along, across (y) and up (z)
 * the bone's own axes, about its head. A bone's scale is its own: its children move with it but keep their size.
 * @typedef {{ loc?: number[], rot?: number[], scale?: number[] }} BonePose
 */
/** @typedef {{ bones?: Record<string, BonePose>, shapes?: Record<string, number> }} Pose */
/**
 * @typedef {object} HandleDef
 * @property {string} name an axis (`forward`, `left`, `up`, `back`, `right`) or a role (`teeth`); one of its family's
 *   names (`FAMILY_HANDLES`), which says where its value is kept
 * @property {string} label what the editor calls it
 * @property {number} default the progress the part is built with
 * @property {Vec3} dir which way its cone points and a drag moves it, in the part's own frame
 * @property {{ at: number, pose: Pose }[]} keys poses at progress values, 0 to 1, in order, at least two
 * @property {"smooth" | "linear"} [ease] between keys (smoothstep unless linear)
 * @property {Vec3} start where its cone sits at 0, in the part's frame
 * @property {Vec3} end where its cone sits at 1
 */
/** @typedef {{ parent: string | null, head: Vec3, tail: Vec3, up: Vec3 }} RigBone */
/**
 * @typedef {object} PartRig
 * @property {string} family
 * @property {Record<string, RigBone>} bones at every shape key 0
 * @property {Record<string, Record<string, { head: Vec3, tail: Vec3 }>>} keys each shape key's joints at its extreme
 * @property {{ name: string, at: Vec3, bone?: string }[]} points the part's contacts and points (sole pads, bite, gaze)
 * @property {HandleDef[]} handles
 */

/**
 * Each family's handle names in the order their values are kept on a slot. A part declares a subset; keeping the
 * family's order means a foot's "longer toes" stays its "longer toes" when the genes pick another foot.
 */
export const FAMILY_HANDLES = Object.freeze({
  foot: Object.freeze(["forward", "left", "back"]),
  hand: Object.freeze(["forward", "left", "back", "up"]),
  mouth: Object.freeze(["forward", "left", "teeth"]),
  eye: Object.freeze(["left", "up", "back"]),
});

/**
 * The mouth's handles carry what were its `snout`, `gape` and `teeth` genes (decided 2026-12-12): each is linear in its
 * progress, so a mouth's shaping is the same number whether a rigblock or the procedural mouth draws it, and an older
 * block's gene values carry over as they are. Defaults for a mouth with no value yet.
 */
export const MOUTH_HANDLE_GENES = Object.freeze({ forward: "snout", left: "gape", teeth: "teeth" });
export const MOUTH_HANDLE_DEFAULTS = Object.freeze({ forward: 0.3, left: 0.5, teeth: 0.4 });

/** A rigblock's rig and handles, or null. @param {string | null | undefined} id @returns {PartRig | null} */
export const partRig = (id) => (id ? /** @type {Record<string, PartRig>} */ (RIGS)[id] ?? null : null);

const smooth = (/** @type {number} */ t) => t * t * (3 - 2 * t);
const clamp01 = (/** @type {number} */ v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * One handle's pose at a progress: the keys either side of it, eased.
 * @param {HandleDef} h
 * @param {number} v
 * @returns {{ bones: Record<string, { loc: Vec3, rot: Vec3, scale: Vec3 }>, shapes: Record<string, number> }}
 */
export function handlePose(h, v) {
  const keys = h.keys;
  const x = clamp01(v);
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1].at) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const t0 = b.at > a.at ? clamp01((x - a.at) / (b.at - a.at)) : 1;
  const t = h.ease === "linear" ? t0 : smooth(t0);
  /** @type {Record<string, { loc: Vec3, rot: Vec3, scale: Vec3 }>} */
  const bones = {};
  const names = new Set([...Object.keys(a.pose.bones ?? {}), ...Object.keys(b.pose.bones ?? {})]);
  for (const n of names) {
    const pa = a.pose.bones?.[n] ?? {};
    const pb = b.pose.bones?.[n] ?? {};
    const mix = (/** @type {number[] | undefined} */ u, /** @type {number[] | undefined} */ w, /** @type {number} */ rest) =>
      /** @type {Vec3} */ ([0, 1, 2].map((k) => (u?.[k] ?? rest) + ((w?.[k] ?? rest) - (u?.[k] ?? rest)) * t));
    bones[n] = { loc: mix(pa.loc, pb.loc, 0), rot: mix(pa.rot, pb.rot, 0), scale: mix(pa.scale, pb.scale, 1) };
  }
  /** @type {Record<string, number>} */
  const shapes = {};
  for (const k of new Set([...Object.keys(a.pose.shapes ?? {}), ...Object.keys(b.pose.shapes ?? {})])) {
    const u = a.pose.shapes?.[k] ?? 0;
    shapes[k] = u + ((b.pose.shapes?.[k] ?? 0) - u) * t;
  }
  return { bones, shapes };
}

/**
 * Every handle's pose at its value, together: moves and turns add, scales multiply, shape-key weights add (held to 0 .. 1).
 * @param {readonly HandleDef[]} defs
 * @param {Readonly<Record<string, number>>} values by handle name; a missing one is at its default
 */
export function combinedPose(defs, values) {
  /** @type {Record<string, { loc: Vec3, rot: Vec3, scale: Vec3 }>} */
  const bones = {};
  /** @type {Record<string, number>} */
  const shapes = {};
  for (const h of defs) {
    const p = handlePose(h, values[h.name] ?? h.default);
    for (const [n, bp] of Object.entries(p.bones)) {
      const o = (bones[n] ??= { loc: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] });
      for (let k = 0; k < 3; k++) {
        o.loc[k] += bp.loc[k];
        o.rot[k] += bp.rot[k];
        o.scale[k] *= bp.scale[k];
      }
    }
    for (const [k, w] of Object.entries(p.shapes)) shapes[k] = clamp01((shapes[k] ?? 0) + w);
  }
  return { bones, shapes };
}

const sub = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
const dot = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
const norm = (/** @type {Vec3} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l < 1e-12 ? /** @type {Vec3} */ ([0, 0, 0]) : /** @type {Vec3} */ ([a[0] / l, a[1] / l, a[2] / l]);
};
/** A vector given in a frame, in the frame's parent space. @param {Basis} B @param {number[]} v @returns {Vec3} */
const out = (B, v) => [B[0][0] * v[0] + B[1][0] * v[1] + B[2][0] * v[2], B[0][1] * v[0] + B[1][1] * v[1] + B[2][1] * v[2], B[0][2] * v[0] + B[1][2] * v[1] + B[2][2] * v[2]];
/** A vector of the parent space in a frame. @param {Basis} B @param {Vec3} v @returns {Vec3} */
const into = (B, v) => [dot(B[0], v), dot(B[1], v), dot(B[2], v)];
/** A frame turned by a rotation given in the frame itself (its columns turned). @param {Basis} B @param {Basis} L @returns {Basis} */
const compose = (B, L) => [out(B, L[0]), out(B, L[1]), out(B, L[2])];

/** A bone's rest frame: x along it, z its up made square to x, y = z cross x (as the renderer's `restQuat`). @param {RigBone} b @returns {Basis} */
export function restBasis(b) {
  let x = sub(b.tail, b.head);
  x = Math.hypot(...x) < 1e-7 ? [1, 0, 0] : norm(x);
  /** @type {Vec3} */
  let z = [b.up[0] - x[0] * dot(b.up, x), b.up[1] - x[1] * dot(b.up, x), b.up[2] - x[2] * dot(b.up, x)];
  if (Math.hypot(...z) < 1e-5) z = [-x[0] * x[2], -x[1] * x[2], 1 - x[2] * x[2]];
  if (Math.hypot(...z) < 1e-5) z = [0, 1, 0];
  z = norm(z);
  return [x, norm(cross(z, x)), z];
}

/** Euler degrees about x, then y, then z of a frame, as a basis in that frame. @param {Vec3} deg @returns {Basis} */
function eulerBasis(deg) {
  const [a, b, c] = deg.map((d) => (d * Math.PI) / 180);
  /** @type {(B: Basis, axis: number, t: number) => Basis} */
  const turn = (B, axis, t) => {
    if (!t) return B;
    const cs = Math.cos(t);
    const sn = Math.sin(t);
    const u = (axis + 1) % 3;
    const w = (axis + 2) % 3;
    /** @type {Basis} */
    const R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    R[u] = /** @type {Vec3} */ ([0, 0, 0]);
    R[w] = /** @type {Vec3} */ ([0, 0, 0]);
    R[u][u] = cs;
    R[u][w] = sn;
    R[w][u] = -sn;
    R[w][w] = cs;
    return compose(B, R);
  };
  return turn(turn(turn([[1, 0, 0], [0, 1, 0], [0, 0, 1]], 0, a), 1, b), 2, c);
}

/**
 * A part's bones posed by its shape keys' joints and its handles' pose, in the part's own frame (a left part).
 * @param {PartRig} rig
 * @param {{ bones: Record<string, { loc: Vec3, rot: Vec3, scale: Vec3 }>, shapes: Record<string, number> }} pose
 * @returns {{ names: string[], zero: Record<string, { head: Vec3, basis: Basis, length: number }>, rest: Record<string, { head: Vec3, basis: Basis, length: number }>, posed: Record<string, { head: Vec3, basis: Basis, scale: Vec3, length: number }> }}
 *   `zero` is the rig with every shape key at 0, `rest` the bind (the shape keys' joints), `posed` adds the handles' bone poses
 */
export function poseRig(rig, pose) {
  const names = depthOrder(rig.bones);
  /** @type {Record<string, { head: Vec3, basis: Basis, length: number }>} */
  const zero = {};
  /** @type {Record<string, { head: Vec3, basis: Basis, length: number }>} */
  const rest = {};
  for (const n of names) {
    const b = rig.bones[n];
    const head = /** @type {Vec3} */ ([...b.head]);
    const tail = /** @type {Vec3} */ ([...b.tail]);
    for (const [k, w] of Object.entries(pose.shapes)) {
      const j = rig.keys[k]?.[n];
      if (!j || !w) continue;
      for (let c = 0; c < 3; c++) {
        head[c] += w * (j.head[c] - b.head[c]);
        tail[c] += w * (j.tail[c] - b.tail[c]);
      }
    }
    zero[n] = { head: [...b.head], basis: restBasis(b), length: Math.hypot(...sub(b.tail, b.head)) };
    rest[n] = { head, basis: restBasis({ ...b, head, tail }), length: Math.hypot(...sub(tail, head)) };
  }
  /** @type {Record<string, { head: Vec3, basis: Basis, scale: Vec3, length: number }>} */
  const posed = {};
  for (const n of names) {
    const r = rest[n];
    const bp = pose.bones[n];
    const p = rig.bones[n].parent;
    /** @type {Vec3} */
    let head;
    /** @type {Basis} */
    let frame;
    if (p && posed[p]) {
      // Carried by the parent: its offset in the parent's rest frame, scaled by the parent and turned as it is posed.
      const pr = rest[p];
      const pp = posed[p];
      const o = into(pr.basis, sub(r.head, pr.head));
      const d = out(pp.basis, [o[0] * pp.scale[0], o[1] * pp.scale[1], o[2] * pp.scale[2]]);
      head = [pp.head[0] + d[0], pp.head[1] + d[1], pp.head[2] + d[2]];
      // The parent's turn since rest, carried to this bone.
      frame = /** @type {Basis} */ (r.basis.map((ax) => out(pp.basis, into(pr.basis, ax))));
    } else {
      head = [...r.head];
      frame = r.basis;
    }
    if (bp) {
      const m = out(frame, bp.loc);
      head = [head[0] + m[0], head[1] + m[1], head[2] + m[2]];
      frame = compose(frame, eulerBasis(bp.rot));
    }
    posed[n] = { head, basis: frame, scale: bp ? bp.scale : [1, 1, 1], length: r.length };
  }
  return { names, zero, rest, posed };
}

/** Bone names, parents first. @param {Record<string, RigBone>} bones */
function depthOrder(bones) {
  const depth = (/** @type {string} */ n) => {
    let d = 0;
    for (let p = bones[n].parent; p; p = bones[p]?.parent ?? null) d++;
    return d;
  };
  return Object.keys(bones).sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * The bone a point rides on: its own, else the bone whose segment passes nearest it (a sole pad rides on its toe).
 * @param {PartRig} rig
 * @param {{ at: Vec3, bone?: string }} pt
 */
export function pointBone(rig, pt) {
  if (pt.bone && rig.bones[pt.bone]) return pt.bone;
  let best = "";
  let low = Infinity;
  for (const n of depthOrder(rig.bones)) {
    const b = rig.bones[n];
    const ab = sub(b.tail, b.head);
    const t = clamp01(dot(sub(pt.at, b.head), ab) / Math.max(1e-12, dot(ab, ab)));
    const d = Math.hypot(...sub(pt.at, [b.head[0] + ab[0] * t, b.head[1] + ab[1] * t, b.head[2] + ab[2] * t]));
    if (d < low - 1e-12) {
      low = d;
      best = n;
    }
  }
  return best;
}

/**
 * Where a point of the part is once posed: carried by its bone, in the bone's rest frame, scaled and turned as the bone is.
 * @param {ReturnType<typeof poseRig>} shaped
 * @param {string} bone
 * @param {Vec3} at the point at rest (the part's frame)
 * @returns {Vec3}
 */
export function carryPoint(shaped, bone, at) {
  const k0 = shaped.zero[bone];
  const r = shaped.rest[bone];
  const p = shaped.posed[bone];
  if (!k0 || !r || !p) return [...at];
  // The point was given on the bone with every shape key at 0: the keys stretch it along the bone (a longer snout
  // carries its tip), then the handles' pose scales and turns it with the bone.
  const o = into(k0.basis, sub(at, k0.head));
  o[0] *= r.length / Math.max(1e-12, k0.length);
  const d = out(p.basis, [o[0] * p.scale[0], o[1] * p.scale[1], o[2] * p.scale[2]]);
  return [p.head[0] + d[0], p.head[1] + d[1], p.head[2] + d[2]];
}

/**
 * A rigblock shaped by its handles: its pose, its bones, and its points where the shaped part has them (a left part, in
 * its own frame, at unit size). Points the caller passes (a plan's contacts, its palm and tip) ride on the bone the
 * rig's points name, else the nearest.
 * @param {string} id
 * @param {Readonly<Record<string, number>>} values by handle name
 * @param {{ name: string, at: Vec3 }[]} [extra] more points to carry (a plan's `palm`, `tip`)
 */
export function shapedPart(id, values, extra = []) {
  const rig = partRig(id);
  if (!rig) return null;
  const pose = combinedPose(rig.handles, values);
  const shaped = poseRig(rig, pose);
  /** @type {Record<string, Vec3>} */
  const points = {};
  for (const pt of [...rig.points, ...extra]) points[pt.name] = carryPoint(shaped, pointBone(rig, pt), pt.at);
  return { rig, pose, shaped, points };
}

/**
 * A part's handle values by name from a slot's kept values (by its family's order); unset ones take the part's default.
 * @param {string | null} id the rigblock
 * @param {ArrayLike<number>} kept the slot's `HANDLES_PER_SLOT` values
 * @returns {Record<string, number>}
 */
export function handleValues(id, kept) {
  const rig = partRig(id);
  if (!rig) return {};
  const order = /** @type {Record<string, readonly string[]>} */ (FAMILY_HANDLES)[rig.family] ?? [];
  /** @type {Record<string, number>} */
  const outv = {};
  for (const h of rig.handles) {
    const i = order.indexOf(h.name);
    const v = i >= 0 ? kept[i] : HANDLE_UNSET;
    outv[h.name] = v === HANDLE_UNSET || !Number.isFinite(v) ? h.default : clamp01(v);
  }
  return outv;
}

/**
 * A mouth's shaping amounts (what were its genes `snout`, `gape`, `teeth`), 0 .. 1, from its slot's kept values.
 * @param {ArrayLike<number>} kept
 * @returns {{ snout: number, gape: number, teeth: number }}
 */
export function mouthAmounts(kept) {
  const order = FAMILY_HANDLES.mouth;
  const v = (/** @type {"forward" | "left" | "teeth"} */ n) => {
    const x = kept[order.indexOf(n)];
    return x === HANDLE_UNSET || !Number.isFinite(x) ? MOUTH_HANDLE_DEFAULTS[n] : clamp01(x);
  };
  return { snout: v("forward"), gape: v("left"), teeth: v("teeth") };
}

/**
 * The geometric scale of a shaped part against its default shape, by a bone's posed scale (an eye's ball): its
 * width and height across its forward axis. The physiology reads sight from this, never from a handle's number.
 * @param {string} id
 * @param {Readonly<Record<string, number>>} values
 * @param {string} bone
 */
export function shapedSpan(id, values, bone) {
  const at = (/** @type {Readonly<Record<string, number>>} */ v) => shapedPart(id, v)?.shaped.posed[bone]?.scale ?? /** @type {Vec3} */ ([1, 1, 1]);
  const rig = partRig(id);
  const s = at(values);
  const d = at(Object.fromEntries((rig?.handles ?? []).map((h) => [h.name, h.default])));
  return { width: s[1] / d[1], height: s[2] / d[2] };
}
