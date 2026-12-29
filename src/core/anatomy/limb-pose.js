// @ts-check
// Shaping a limb by its joint balls, as Spore's editor does (docs/design/creature-editor.md, "Joint balls"): a placed limb
// shows three balls, on its root, its knee or elbow and its end (a joint between knee and end, such as an ankle, is
// carried along). Dragging the knee ball moves that joint anywhere, its bones stretching
// to reach it; dragging the end ball moves the end and the joints follow as an IK chain (folding within the limb's
// reach, stretching beyond it). "Pull and manipulate to get any shape you want." The result is the limb's shape (`writeShape`, the anatomy
// block's shape values), laid exactly by the builder.
//
// Limbs never pass through one another or back into the body: the shape is pushed clear (decided 2026-11-16, see
// docs/reference/decisions.md). After each move the limb is checked against the body's skin and every other limb; where
// it intrudes, the moved ball is pushed out by the depth and the limb built again. Placement never refuses; Spore lets
// limbs cross freely, but the user asked for arms not to clip into legs.
//
// Pure and deterministic: no DOM, no randomness.

import { compileField, evalField } from "./field.js";
import { toBodyFrame } from "./pose.js";
import { segmentsOf } from "./tags.js";

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {import("./vec3.js").Vec3} Vec3 */

/**
 * How far a limb may sink into the body or another limb before it is pushed clear, as a share of its radius: negative, a gap
 * it must keep (0.4 of its radius, about 4 mm on a 0.26 m body). The skin is one connected shell and its mesh cells are about
 * that wide, so two parts closer than this bridge into one, and the bridge tears when they move (it was 0.15, a sink allowed;
 * found by tools/rig-audit.js and the user's links).
 */
export const CLEARANCE_SLACK = -0.4;

/** The old allowance (a sink of 0.15 of its radius), kept for the first stretch of a limb against the body: a thigh lies against the flank by design. */
export const ROOT_SLACK = 0.15;
/** How far along a limb (0 root, 1 end) its first stretch runs. */
export const ROOT_SHARE = 0.35;

/** Fields compiled once per anatomy: the body's own skin, and per limb its own flesh and every other limb's. @type {WeakMap<Anatomy, Map<string, import("./field.js").Field>>} */
const fieldCache = new WeakMap();

/**
 * A field of some of an anatomy's primitives, exact near them: compiled into one brick, because a bricked field returns
 * only a lower bound in its empty bricks (enough to sphere-trace, but it reads as a false intrusion with no way out).
 * @param {Anatomy} anatomy
 * @param {string} key
 * @param {(group: number) => boolean} groups which blend groups (0 the body, a part's index + 1) to take
 */
function fieldOf(anatomy, key, groups) {
  let m = fieldCache.get(anatomy);
  if (!m) fieldCache.set(anatomy, (m = new Map()));
  let f = m.get(key);
  if (!f) {
    const prims = anatomy.prims.filter((p) => p.op === "add" && groups(p.group ?? 0));
    f = prims.length ? compileField({ prims, length: anatomy.length, bounds: anatomy.bounds }, { bricks: 1 }) : undefined;
    if (f) m.set(key, f);
  }
  return f ?? null;
}

/** @param {number} v */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Whether a limb has bones and joints (a leg or an arm), so its end ball sits on the wrist or ankle and each joint has a
 * ball; the rest (fins, tentacles, wings without bone) have their end ball at the tip and one ball midway.
 * @param {Part} part
 */
export function isJointedLimb(part) {
  return part.kind === "app" && (!!part.planned || (part.genes.skeleton >= 0.5 && segmentsOf(part.genes.joints) >= 2 && !(part.genes.webbing < 0.2 && part.genes.skeleton < 0.5)));
}

/**
 * The joints a limb's shape keeps, as indices into `part.joints`: each joint after the root of a jointed limb (its end
 * last), or the joint midway and the end of any other (a fin's, a tentacle's).
 * @param {Part} part
 * @returns {number[]}
 */
export function limbShapeJoints(part) {
  if (part.kind !== "app") return [];
  const n = part.joints.length - 1;
  if (isJointedLimb(part)) return Array.from({ length: n }, (_, k) => k + 1);
  return n >= 2 ? [n >> 1, n] : [n];
}

/**
 * The balls the editor shows on a limb beyond its root, as indices into `limbShapeJoints(part)`: a jointed limb has three
 * points, as Spore's did (the root on the body, the knee or elbow, the end where the foot or hand goes on), so a leg
 * with an ankle between knee and foot bends at the knee only and carries the ankle with it (`dragHandle`), rather than
 * folding like a second knee. Any other limb has its midway joint and its end.
 * @param {Part} part
 * @returns {number[]}
 */
export function limbHandles(part) {
  const n = limbShapeJoints(part).length;
  if (n === 0) return [];
  return n >= 2 ? [isJointedLimb(part) ? 0 : n - 2, n - 1].filter((v, i, a) => a.indexOf(v) === i) : [n - 1];
}

/** Where a limb's end ball sits: the end of its joint chain (the wrist or ankle of a leg or arm). @param {Part} part */
export function limbEnd(part) {
  return part.joints[part.joints.length - 1];
}

/**
 * The shape a limb's balls at these places make: each ball from the limb's root, in body lengths, in the body's own
 * frame for the left side (`writeShape`'s form).
 * @param {Anatomy} anatomy
 * @param {Part} part
 * @param {Vec3[]} balls where the balls are, in the creature's space
 * @returns {Vec3[]}
 */
export function shapeFromBalls(anatomy, part, balls) {
  const root = toBodyFrame(anatomy, part.joints[0]);
  // A shape is kept in units of the body's scale (build.js, `shapeJoints`).
  const L = anatomy.scale;
  const mirror = part.side < 0 ? -1 : 1;
  return balls.map((q) => {
    const b = toBodyFrame(anatomy, q);
    return /** @type {Vec3} */ ([(b[0] - root[0]) / L, ((b[1] - root[1]) / L) * mirror, (b[2] - root[2]) / L]);
  });
}

/**
 * The balls after one is dragged to a point. A joint ball moves alone (its bones stretch to it). The end ball leads the
 * limb as an IK chain: within the limb's reach the joints fold to follow it and every bone keeps its length; pulled
 * beyond it, the limb turns to point there and its bones stretch, all by the same share, so the end is where it is put.
 * @param {Vec3} root
 * @param {Vec3[]} balls
 * @param {number} which the dragged ball's index in `balls`
 * @param {Vec3} target
 * @returns {Vec3[]}
 */
export function dragBall(root, balls, which, target) {
  if (which !== balls.length - 1) return balls.map((b, i) => (i === which ? target : b));
  const chain = [root, ...balls];
  const lens = balls.map((b, i) => Math.hypot(...sub(b, chain[i])));
  const total = lens.reduce((a, b) => a + b, 0);
  const want = Math.hypot(...sub(target, root));
  if (want >= total || balls.length === 1) {
    // Beyond reach: straighten no further than the limb already is, turn it to the target and stretch it.
    const c0 = sub(balls[which], root);
    const l0 = Math.hypot(...c0) || 1e-9;
    const turn = turner(scale(c0, 1 / l0), scale(sub(target, root), 1 / (want || 1e-9)));
    return balls.map((b, i) => (i === which ? target : add(root, scale(turn(sub(b, root)), want / l0))));
  }
  // FABRIK (Aristidou and Lasenby 2011): forward from the end, back from the root, a few times.
  const p = chain.map((q) => /** @type {Vec3} */ ([...q]));
  const n = p.length - 1;
  for (let it = 0; it < 64; it++) {
    p[n] = [...target];
    for (let i = n - 1; i >= 0; i--) p[i] = toward(p[i + 1], p[i], lens[i]);
    p[0] = [...root];
    for (let i = 1; i <= n; i++) p[i] = toward(p[i - 1], p[i], lens[i - 1]);
    if (Math.hypot(...sub(p[n], target)) < 1e-7) break;
  }
  return p.slice(1);
}

/**
 * The joints after one of a limb's handles is dragged to a point: the handles move as `dragBall` moves balls (the end
 * leading an IK chain through the other handles, a middle handle moving alone), and each joint between two handles (an
 * ankle between knee and foot) is carried along with the stretch between them, turned and scaled with it, so it keeps
 * its place in the bend.
 * @param {Vec3} root
 * @param {Vec3[]} joints every joint after the root (`limbShapeJoints`), where they are
 * @param {number[]} handles which of `joints` are handles, in order, the end last
 * @param {number} which the dragged handle's index in `handles`
 * @param {Vec3} target
 * @returns {Vec3[]}
 */
export function dragHandle(root, joints, handles, which, target) {
  const moved = dragBall(root, handles.map((i) => joints[i]), which, target);
  const out = joints.map((q) => /** @type {Vec3} */ ([...q]));
  let from = -1;
  let a0 = root;
  let a1 = root;
  handles.forEach((hi, k) => {
    const b0 = joints[hi];
    const b1 = moved[k];
    const carry = carrier(a0, b0, a1, b1);
    for (let i = from + 1; i < hi; i++) out[i] = carry(joints[i]);
    out[hi] = b1;
    from = hi;
    a0 = b0;
    a1 = b1;
  });
  return out;
}

/**
 * The map taking a stretch from a0 to b0 onto one from a1 to b1: the point's place along the stretch (its share of the
 * way from a0 to b0) is kept, and it lies on the new stretch. A joint between two handles (the hock) therefore lies on
 * the straight line between them: a leg has the three points the player sees (root, knee, end) and bends at the knee
 * only, never at a second visible joint, as in Spore.
 * @param {Vec3} a0
 * @param {Vec3} b0
 * @param {Vec3} a1
 * @param {Vec3} b1
 * @returns {(p: Vec3) => Vec3}
 */
function carrier(a0, b0, a1, b1) {
  const v0 = sub(b0, a0);
  const v1 = sub(b1, a1);
  const l0 = Math.hypot(...v0);
  const l1 = Math.hypot(...v1);
  if (l0 < 1e-12 || l1 < 1e-12) return (p) => add(a1, sub(p, a0));
  return (p) => add(a1, scale(v1, Math.max(0, Math.min(1, (sub(p, a0)[0] * v0[0] + sub(p, a0)[1] * v0[1] + sub(p, a0)[2] * v0[2]) / (l0 * l0)))));
}

/**
 * The point at a distance from `from` towards `to`.
 * @param {Vec3} from
 * @param {Vec3} to
 * @param {number} d
 * @returns {Vec3}
 */
function toward(from, to, d) {
  const v = sub(to, from);
  const l = Math.hypot(...v) || 1e-9;
  return add(from, scale(v, d / l));
}

/**
 * A function turning a vector by the turn that takes one unit direction to another.
 * @param {Vec3} from
 * @param {Vec3} to
 * @returns {(v: Vec3) => Vec3}
 */
export function turner(from, to) {
  const axis = cross(from, to);
  const sn = Math.hypot(...axis);
  if (sn < 1e-9) return (v) => v;
  const k = scale(axis, 1 / sn);
  const c = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  // Rodrigues.
  return (v) => {
    const kv = cross(k, v);
    const kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    return [v[0] * c + kv[0] * sn + k[0] * kd * (1 - c), v[1] * c + kv[1] * sn + k[1] * kd * (1 - c), v[2] * c + kv[2] * sn + k[2] * kd * (1 - c)];
  };
}

/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** @param {Vec3} a @param {number} s @returns {Vec3} */
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The part a slot builds on one side (or its only one).
 * @param {Anatomy} anatomy
 * @param {number} slot
 * @param {number} side
 * @returns {Part | null}
 */
export function limbOf(anatomy, slot, side) {
  const parts = anatomy.parts.filter((p) => p.kind === "app" && p.slot === slot);
  return parts.find((p) => p.side === side) ?? parts[0] ?? null;
}

/**
 * The lowest point of a limb as the anatomy builds it (z, the creature's space): over its flesh, its digits' rays and its
 * rigid pieces (claws, hooves). A rigblock end is drawn from its plan, whose contacts are its rays, so a planned foot's
 * sole is its rays' lowest point (a test holds each glb's sole to its plan). What a renderer draws past this is learnt
 * from the drawing (the editor's `soleGap`), never assumed here.
 * @param {Anatomy} anatomy
 * @param {Part} part
 * @returns {number}
 */
export function limbLowest(anatomy, part) {
  const index = anatomy.parts.indexOf(part);
  let low = Infinity;
  for (const p of anatomy.prims) {
    const bone = anatomy.bones[p.bone];
    if (p.op !== "add" || bone?.part !== index) continue;
    // A planned leg's end is its rigblock, drawn from its plan, whose sole is the rays below: the flesh on its fan bones
    // is not drawn (and its turned ellipsoids would read lower than they are).
    if (part.planned && bone.tags.includes("fan")) continue;
    if (p.kind === "ellipsoid") low = Math.min(low, p.a[2] - Math.hypot(p.r[0] * p.axes[0][2], p.r[1] * p.axes[1][2], p.r[2] * p.axes[2][2]));
    else if (p.kind === "tube") low = Math.min(low, p.a[2] - Math.max(p.ea[0], p.ea[1]), p.b[2] - Math.max(p.eb[0], p.eb[1]));
    else low = Math.min(low, p.a[2] - p.ra, p.b[2] - p.rb);
  }
  for (const r of part.rays) low = Math.min(low, part.fanOrigin[2] + r.dir[2] * r.length);
  for (const r of anatomy.rigid) if (r.part === index && !(part.planned && anatomy.bones[r.bone]?.tags.includes("fan"))) low = Math.min(low, rigidLowest(r));
  for (const j of part.joints) low = Math.min(low, j[2]);
  return low;
}

/**
 * The lowest point of a rigid piece as the anatomy describes it: a solid about its direction from its base, its radius
 * across at the base, narrowing to its tip. How a renderer draws it (a claw's curl, a hoof's cap) is not known here; the
 * editor learns that gap from what is drawn.
 * @param {import("./build.js").Rigid} r
 */
function rigidLowest(r) {
  const tip = r.base[2] + r.dir[2] * r.length;
  if (r.kind === "membrane") return Math.min(r.base[2], tip);
  return Math.min(r.base[2] - r.radius * Math.sqrt(Math.max(0, 1 - r.dir[2] * r.dir[2])), tip);
}

/**
 * A limb shaped so its lowest point stands on the ground (Spore's editor: a leg dropped on a floating body reaches down to
 * the pedestal, the body never moves). Its end ball is led straight down or up by the gap, as a drag of the end ball
 * would (`dragHandle`: the joints fold within reach, the bones stretch beyond it), and the gap measured again on the
 * built body, a few times, since a foot that turns as the leg folds changes its own height.
 * @template G
 * @param {object} o
 * @param {Anatomy} o.anatomy
 * @param {Part} o.part
 * @param {number} o.ground the ground's height (z, the creature's space)
 * @param {(points: Vec3[]) => G | null} o.write the block with the limb's shape set (null if refused)
 * @param {(anat: G) => Anatomy} o.build
 * @param {number} [o.tries]
 * @returns {{ anat: G, anatomy: Anatomy } | null} null when the limb cannot reach down (its root is under the ground) or
 *   a shape is refused
 */
export function plantLimb(o) {
  let anatomy = o.anatomy;
  let part = o.part;
  const root = part.joints[0];
  if (root[2] <= o.ground) return null;
  const tol = 2e-3 * anatomy.length;
  /** @type {{ anat: G, anatomy: Anatomy } | null} */
  let out = null;
  for (let k = 0; k < (o.tries ?? 3); k++) {
    const gap = limbLowest(anatomy, part) - o.ground;
    if (Math.abs(gap) < tol) break;
    const joints = limbShapeJoints(part).map((j) => part.joints[j]);
    const handles = limbHandles(part);
    const end = joints[joints.length - 1];
    // Never above the root: a leg reaches down from where it joins.
    const target = /** @type {Vec3} */ ([end[0], end[1], Math.min(end[2] - gap, root[2] - 1e-3 * anatomy.length)]);
    const shape = shapeFromBalls(anatomy, part, dragHandle(root, joints, handles, handles.length - 1, target));
    const anat = o.write(shape);
    if (!anat) return out;
    anatomy = o.build(anat);
    const next = limbOf(anatomy, part.slot, part.side);
    if (!next) return out;
    part = next;
    out = { anat, anatomy };
  }
  return out;
}

/**
 * How deep a limb sinks into the body's skin or another limb, at its worst point beyond its root, and which way is out.
 * Measured on the skin itself (the fields of the body, the limb and the other limbs), so a skinned limb style is as
 * thick as it looks, not as its bones' radii say. The limb's first stretch lies in the body by design (where it joins),
 * so the body counts only once the limb has left it; other limbs count from a quarter of the way out (two roots set close
 * together cannot be posed apart).
 * @param {Anatomy} anatomy
 * @param {Part} part
 * @returns {{ depth: number, out: Vec3, share: number, point: Vec3 } | null} `depth` in metres beyond the slack; `share`
 *   how far along the limb (0 root, 1 end) the worst point is
 */
export function limbIntrusion(anatomy, part) {
  const index = anatomy.parts.indexOf(part);
  const own = fieldOf(anatomy, `own${index}`, (g) => g === index + 1);
  if (!own) return null;
  const body = fieldOf(anatomy, "body", (g) => g === 0);
  const limbs = new Set(anatomy.parts.map((p, i) => (p.kind === "app" && i !== index ? i + 1 : -1)));
  const others = fieldOf(anatomy, `others${index}`, (g) => limbs.has(g));
  const samples = capsuleSamples(anatomy, part);
  /** @type {{ depth: number, out: Vec3, share: number, point: Vec3 } | null} */
  let worst = null;
  let left = false;
  const eps = 1e-3 * anatomy.length;
  /** @param {import("./field.js").Field} f @param {Vec3} q @returns {Vec3} */
  const outOf = (f, q) => {
    const gx = evalField(f, q[0] + eps, q[1], q[2]) - evalField(f, q[0] - eps, q[1], q[2]);
    const gy = evalField(f, q[0], q[1] + eps, q[2]) - evalField(f, q[0], q[1] - eps, q[2]);
    const gz = evalField(f, q[0], q[1], q[2] + eps) - evalField(f, q[0], q[1], q[2] - eps);
    const gl = Math.hypot(gx, gy, gz) || 1;
    return [gx / gl, gy / gl, gz / gl];
  };
  for (const s of samples) {
    const q = s.p;
    // The limb's thickness here: how deep its own axis lies in its own flesh.
    const r = -evalField(own, q[0], q[1], q[2]);
    if (!(r > 0)) continue;
    const reach = r * (1 - CLEARANCE_SLACK);
    if (body) {
      const d = evalField(body, q[0], q[1], q[2]);
      if (!left && d > r) left = true;
      const bodyReach = s.share < ROOT_SHARE ? r * (1 - ROOT_SLACK) : reach;
      if (left && bodyReach - d > (worst?.depth ?? 0)) worst = { depth: bodyReach - d, out: outOf(body, q), share: s.share, point: q };
    }
    if (others && s.share >= 0.25) {
      const d = evalField(others, q[0], q[1], q[2]);
      if (reach - d > (worst?.depth ?? 0)) worst = { depth: reach - d, out: outOf(others, q), share: s.share, point: q };
    }
  }
  return worst;
}

/**
 * Points along a limb's bones, with how far along it they are.
 * @param {Anatomy} anatomy
 * @param {Part} part
 */
function capsuleSamples(anatomy, part) {
  const bones = part.bones.map((bi) => anatomy.bones[bi]);
  const lens = bones.map((b) => Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  /** @type {{ p: Vec3, share: number }[]} */
  const out = [];
  let along = 0;
  bones.forEach((b, i) => {
    const steps = 5;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push({ p: [b.head[0] + (b.tail[0] - b.head[0]) * t, b.head[1] + (b.tail[1] - b.head[1]) * t, b.head[2] + (b.tail[2] - b.head[2]) * t], share: (along + lens[i] * t) / total });
    }
    along += lens[i];
  });
  const last = bones[bones.length - 1];
  if (last) out.push({ p: last.tail, share: 1 });
  return out;
}

/**
 * Shape a limb by dragging one of its balls, pushed clear of the body and the other limbs: the block with the limb's new
 * shape and the body it builds. One build for the move, and one more for each push (at most `pushes`).
 * @template G
 * @param {object} o
 * @param {(points: Vec3[]) => G | null} o.write the block with the limb's shape set (null if refused)
 * @param {(anat: G) => Anatomy} o.build
 * @param {Anatomy} o.anatomy the body the drag began on
 * @param {Part} o.part the limb on the side whose ball is dragged
 * @param {Vec3[]} o.balls where its shaped joints were when the drag began (`limbShapeJoints`)
 * @param {number[]} [o.handles] which of them are handles (`limbHandles`; every one when not given)
 * @param {number} o.which the dragged handle's index in `handles`
 * @param {Vec3} o.target where the ball is wanted, in the creature's space
 * @param {number} [o.pushes]
 * @param {boolean} [o.clear] push clear of everything the limb touches now, not only of what the move makes worse (a limb an
 *   edit elsewhere has brought into the body)
 * @returns {{ anat: G, anatomy: Anatomy, balls: Vec3[], intrusion: number } | null}
 */
export function shapeLimb(o) {
  const root = o.part.joints[0];
  // Only what the drag makes worse is pushed: a limb already touching another where the dragged ball cannot reach it
  // (a pair's feet under a thin belly) is no reason to move the ball off the pointer.
  const before = o.clear ? 0 : limbIntrusion(o.anatomy, o.part)?.depth ?? 0;
  const slack = 1e-3 * o.anatomy.length;
  let target = o.target;
  const handles = o.handles ?? o.balls.map((_, i) => i);
  /** @type {{ anat: G, anatomy: Anatomy, balls: Vec3[], intrusion: number } | null} */
  let best = null;
  for (let k = 0; k <= (o.pushes ?? 3); k++) {
    const balls = dragHandle(root, o.balls, handles, o.which, target);
    const anat = o.write(shapeFromBalls(o.anatomy, o.part, balls));
    if (!anat) return best;
    const anatomy = o.build(anat);
    const part = limbOf(anatomy, o.part.slot, o.part.side);
    const hit = part ? limbIntrusion(anatomy, part) : null;
    const r = { anat, anatomy, balls, intrusion: hit?.depth ?? 0 };
    if (!best || r.intrusion < best.intrusion) best = r;
    if (!hit || hit.depth <= before + slack) {
      best = r;
      break;
    }
    // Moving a ball moves a point part way along the limb by about that share of it (all of it for a joint ball's own
    // bones), so push the ball out by the depth over that share.
    const share = o.which === handles.length - 1 ? Math.max(0.35, hit.share) : 0.6;
    const gain = (1.2 * hit.depth) / share;
    target = [target[0] + hit.out[0] * gain, target[1] + hit.out[1] * gain, target[2] + hit.out[2] * gain];
  }
  return best;
}
