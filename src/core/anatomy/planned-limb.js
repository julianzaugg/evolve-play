// @ts-check
// A leg laid along limb plans (limb-plans.js): the rigblock standard's "the body takes its proportions from the part"
// (docs/design/rigblocks.md). The thigh, shin and metatarsus run exactly along the limb plan's joints at one uniform
// scale, the two fan bones along the end plan's palm and middle digit, and the rays point at the end plan's pads, so the
// walk stands the foot on them. The authored glbs are modelled to the same plans, so the renderer fits them with one
// uniform scale and never stretches a bone. A hip or shoulder mass (the plan's girdle) gives the leg something to turn
// against. The flesh primitives here only stand in for the authored part where it is not drawn (the Canvas backend).
// Plain data and pure functions, deterministic: no glb is read.

import { handleValues, shapedPart } from "./handles.js";
import { PLANS, limbJoints, limbShape, limbSkinRings, planKeys, planScale } from "./limb-plans.js";
import { rungOf } from "./ladders.js";
import { appendageTags, placeTags } from "./tags.js";
import { rotateDir } from "./pose.js";
import { turnFrame } from "./turns.js";
import * as V from "./vec3.js";

/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {import("./limb-plans.js").LimbPlan} LimbPlan */
/** @typedef {import("./limb-plans.js").EndPlan} EndPlan */

/**
 * Which rigblocks a body is built from. A reference body's sculpt names them (`leg`, `mouth`, `eye`: every leg with a
 * foot takes that plan pair); with `genes`, each part's genes pick its rigblock where a signed-off one fits them
 * (`legPlanOf`, and the mouth and eye rules in build.js), so any body can carry them. Unset parts are built as before.
 * @typedef {object} RigblockChoice
 * @property {{ limb: string, end: string }} [leg]
 * @property {string} [mouth] an authored mouth's id (`archive/parts/mouth/<id>.glb`)
 * @property {string} [eye] an authored eye's id (`archive/parts/eye/<id>.glb`)
 * @property {boolean} [genes] the parts were picked by their genes; then `eyeGrade` is the least eye grade the eye
 *   rigblock takes
 * @property {number} [eyeGrade]
 * @property {Record<string, string>} [ends] a playtest swap: an end plan the choice picks, drawn as another (`hand` to
 *   `pincer`), so a part can be judged on bodies before any genes pick it (the anim lab's `?end=hand:pincer`)
 */

/**
 * What the renderer needs to fit a planned leg's glbs: the plans, their key values and scales (metres per unit).
 * @typedef {object} PlannedLeg
 * @property {string} limb
 * @property {string} end
 * @property {Record<string, number>} limbKeys
 * @property {Record<string, number>} endKeys
 * @property {number} limbScale the limb's length, metres
 * @property {number} endScale the end part's unit, metres
 * @property {number[]} [handles] the slot's kept shape-handle values (layout 8) for its end part
 * @property {Record<string, number>} [endHandles] the end part's handle values by name (defaults filled in), as shaped
 */

/**
 * The pose a planned limb hangs in at rest: the Walking leg preset's `sweep`, `elevation` and `bend`. At these genes a
 * limb hangs exactly as its plan does; `sweep` leans it back (less, forward) about the root, `elevation` swings it out
 * from the body (less, in under it), and `bend` flexes every joint deeper (less, straighter), each bone keeping its length.
 * The editor's joint balls write these genes (limb-pose.js).
 */
export const LIMB_REST = Object.freeze({ sweep: 0.35, elevation: 0.3, bend: 0.55 });
/** Radians of lean per unit of `sweep`, of swing per unit of `elevation`, and flex per unit of `bend`, from the rest. */
export const LIMB_POSE_RANGE = Object.freeze({ sweep: 1.4, elevation: 1.6, bend: 1.6 });

/**
 * A planned limb's pose from its genes: the lean back and the swing out (radians) and the flex (1 at rest).
 * @param {Record<string, number>} g
 */
export function plannedPose(g) {
  // Genes are stored as 32-bit floats, so the rest pose is matched within their precision: a body at rest is exact.
  const off = (/** @type {keyof typeof LIMB_REST} */ k) => {
    const d = (g[k] ?? LIMB_REST[k]) - LIMB_REST[k];
    return Math.abs(d) < 1e-6 ? 0 : d;
  };
  return {
    lean: off("sweep") * LIMB_POSE_RANGE.sweep,
    swing: off("elevation") * LIMB_POSE_RANGE.elevation,
    flex: Math.max(0, 1 + off("bend") * LIMB_POSE_RANGE.bend),
  };
}

/**
 * A limb's swing out from the body (radians), held so that a pair keeps clear of the midline: a limb its genes swing in
 * under the body stops with its foot beside the other's (an ape's long arms, their `elevation` 0, crossed), and at the
 * least hangs straight down. Hands are wide, so arms also stand out as far as their hands need, side by side.
 * @param {Vec3} end the limb's end in the plan's frame, at unit length
 * @param {{ lean: number, swing: number }} pose
 * @param {number} out how far out from the midline the limb's root is, in limb lengths
 * @param {number} room how far in from its socket the end part reaches, in limb lengths
 * @param {boolean} hand
 */
function uncrossed(end, pose, out, room, hand) {
  // How far down the end hangs once leaned back: the swing turns that sideways (`turn` in buildPlannedLeg).
  const down = end[0] * Math.sin(pose.lean) - end[2] * Math.cos(pose.lean);
  if (down <= 0) return pose.swing;
  const least = Math.asin(Math.max(-1, Math.min(0.5, (room - out) / down)));
  return Math.max(pose.swing, hand ? least : Math.min(0, least));
}

const coneVolume = (/** @type {number} */ h, /** @type {number} */ r1, /** @type {number} */ r2) => (Math.PI / 3) * h * (r1 * r1 + r1 * r2 + r2 * r2);

/**
 * The plan pair a leg's genes call for, where a signed-off one fits them, or null (it stays procedural). Function picks
 * it, as for every part (pillar 2): a jointed walking leg, not a hand, wing or fin, standing on a padded foot with short
 * claws and no hoof is the mammal leg on the padded paw; on a foot of three or four toes with long claws and few pads
 * (the bird and clawed feet), no hoof and no web, it is the same leg on the talon foot (2026-11-24); on a split hoof
 * (digits partly fused, no pads), it is the same leg on the cloven hoof (2026-11-24). A single hoof, webbed and insect
 * feet wait for their rigblocks.
 * @param {Record<string, number>} g
 * @param {number} side
 * @returns {{ limb: string, end: string } | null}
 */
export function legPlanOf(g, side) {
  const tags = appendageTags(g, side);
  if (!tags.includes("foot") || tags.includes("wing") || tags.includes("fin")) return null;
  if (tags.includes("grasper")) return null;
  if (g.fuse >= 0.4) return g.fuse < 0.8 && g.pad < 0.5 ? { limb: "quadLeg", end: "hoof" } : null;
  if (g.keratin >= 0.5 && g.pad < 0.5 && g.rays >= 0.4 && g.rays <= 0.8 && (g.webbing ?? 0) < 0.2) return { limb: "quadLeg", end: "talon" };
  if (g.pad < 0.5 || g.keratin >= 0.5) return null;
  return { limb: "quadLeg", end: "paw" };
}

/**
 * The plan pair an arm's genes call for, or null: a grasper (spread, many-jointed fingers on a jointed limb near the front)
 * with short claws and no hoof is the ape arm on the five-fingered hand (2026-12-14). Long claws make a raptor's claw arm,
 * which waits for its rigblock.
 * @param {Record<string, number>} g
 * @param {number} side
 * @returns {{ limb: string, end: string } | null}
 */
export function armPlanOf(g, side) {
  const tags = appendageTags(g, side);
  if (!tags.includes("grasper") || tags.includes("wing") || tags.includes("fin") || tags.includes("tentacle")) return null;
  if (g.keratin >= 0.5 || (g.fuse ?? 0) >= 0.4) return null;
  return { limb: "apeArm", end: "hand" };
}

/**
 * The plan pair a limb's genes call for, arm or leg, or null (it stays procedural).
 * @param {Record<string, number>} g
 * @param {number} side
 */
export function limbPlanOf(g, side) {
  return armPlanOf(g, side) ?? legPlanOf(g, side);
}

/**
 * The chain plan a soft limb's genes call for, where a signed-off tentacle fits them, or null (it stays procedural): a
 * tentacle (neither bone nor web) with suckers (`studs`) and no club (`fuse`) is the sucker tentacle (2026-11-24).
 * @param {Record<string, number>} g
 * @returns {string | null}
 */
export function tentaclePlanOf(g) {
  if (!(g.webbing < 0.2 && g.skeleton < 0.5) || g.fuse >= 0.5 || !(g.studs >= 0.4)) return null;
  return "suckerTentacle";
}

/**
 * What the renderer needs to fit a chain rigblock: its plan, the uniform scale (metres per plan unit) and its shape keys.
 * @typedef {object} ChainFit
 * @property {string} plan
 * @property {number} scale
 * @property {Record<string, number>} keys
 */

/**
 * The plan pair a slot's leg is laid along under a choice, or null: the sculpt's pair for every leg with a foot, or the
 * genes' pick.
 * @param {Record<string, number>} g
 * @param {number} side
 * @param {RigblockChoice | null | undefined} choice
 * @returns {{ limb: string, end: string } | null}
 */
export function legPlanFor(g, side, choice) {
  if (!choice) return null;
  const pick = choice.leg ? (appendageTags(g, side).includes("foot") ? choice.leg : null) : choice.genes ? limbPlanOf(g, side) : null;
  const swap = pick && choice.ends?.[pick.end];
  return swap ? { ...pick, end: swap } : pick;
}

/**
 * Whether a slot's leg is laid along plans under a choice.
 * @param {Record<string, number>} g
 * @param {number} side
 * @param {RigblockChoice | null | undefined} choice
 */
export function isPlannedLeg(g, side, choice) {
  return !!legPlanFor(g, side, choice);
}

/**
 * Build one planned leg into the anatomy under construction.
 * @param {{
 *   L: number,
 *   S: number,
 *   bones: import("./build.js").Bone[],
 *   prim: (p: any) => unknown,
 *   surface: (u: number, around: number, side: number) => { p: Vec3, n: Vec3 },
 *   segmentAt: (u: number) => number,
 *   region: { trunk: number, limb: number },
 *   partIndex: number,
 *   shape?: (root: Vec3, nseg: number) => Vec3[] | null,
 *   pitch?: number,
 *   handles?: number[],
 *   turn?: ArrayLike<number> | null,
 *   arm?: boolean,
 * }} ctx the build's context: `L` the trunk's length (what `u` spans), `S` the body's scale (what the limb is sized by); `shape` gives the joints of a limb the player shaped by its joint balls; `pitch` the body's posture, which is baked into the whole body afterwards: a foot is laid against it so that it stands level on the ground whatever the body's pitch (a hand is not)
 * @param {number} slot
 * @param {Record<string, number>} g the slot's genes
 * @param {number} side 1 left, -1 right, 0 a single limb on the belly's midline (it hangs straight down, its toes spread both ways)
 * @param {{ limb: string, end: string }} choice
 * @returns {import("./build.js").Part}
 */
export function buildPlannedLeg(ctx, slot, g, side, choice) {
  const lp = /** @type {LimbPlan} */ (PLANS[choice.limb]);
  const ep = /** @type {EndPlan} */ (PLANS[choice.end]);
  if (lp?.kind !== "limb" || ep?.kind !== "end") throw new Error(`no plans ${choice.limb} + ${choice.end}`);
  const { L, S, bones, prim, surface, segmentAt, region, partIndex } = ctx;
  const tags = [...appendageTags(g, side), ...placeTags(g.at, side)];
  const name = (/** @type {string | number} */ k) => `app${slot}${side > 0 ? "L" : side < 0 ? "R" : "M"}${k}`;
  const parent = segmentAt(g.at);

  // The limb: its length from the plan's scale range (the length gene), its shape from its keys (genes).
  const pose = plannedPose(g);
  const limbKeys = { ...planKeys(lp, g), flex: pose.flex };
  const len = S * planScale(lp, g.length);
  const { radii } = limbShape(lp, limbKeys);
  const { p: base, n } = surface(g.at, side === 0 ? (g.around < 0.5 ? 0 : 1) : g.around, side);
  const collarR = lp.collar.radius * len;
  const root = V.addScaled(base, n, -collarR * lp.collar.inset);
  // The plan hangs down in its own x-z plane (x forward), in the body's own frame on either side, leaned back about the
  // root by `sweep` and swung out from the body by `elevation`.
  const cl = Math.cos(pose.lean);
  const sl = Math.sin(pose.lean);
  const inner = ep.inner ?? Math.max(0, ...ep.contacts.map((c) => -c.at[1])) + 0.05;
  const room = (inner * radii[radii.length - 1]) / ep.socketRadius;
  const swing = side === 0 ? pose.swing : uncrossed(limbJoints(lp, limbKeys)[lp.shares.length], pose, Math.abs(root[1]) / len, room, ep.socket === "hand");
  const cs = Math.cos(swing * side);
  const ss = Math.sin(swing * side);
  /** A direction of the plan's frame, turned into the body's. @param {Vec3} q @returns {Vec3} */
  const turn = (q) => {
    const x = q[0] * cl + q[2] * sl;
    const z0 = -q[0] * sl + q[2] * cl;
    return [x, q[1] * cs - z0 * ss, q[1] * ss + z0 * cs];
  };
  /** A point of the plan at unit length, placed on the body. @param {Vec3} q @returns {Vec3} */
  const place = (q) => V.addScaled(root, turn(q), len);
  const sideways = turn([0, 1, 0]);
  const planPts = limbJoints(lp, limbKeys).map(place);
  // Shaped by the player: the joints are where they were put, each bone stretched or turned to reach them (as Spore's
  // limbs were), and the flesh on each bone goes with it.
  const shaped = ctx.shape?.(root, planPts.length - 1) ?? null;
  const pts = shaped ?? planPts;
  const onBone = boneMaps(planPts, pts);
  const nseg = pts.length - 1;
  /** @type {number[]} */
  const partBones = [];
  let flesh = 0;
  const uRoot = 0.5 - root[0] / L;
  let along = 0;
  for (let k = 0; k < nseg; k++) {
    const bi = bones.length;
    partBones.push(bi);
    bones.push({ name: name(k), parent: k === 0 ? parent : bi - 1, head: pts[k], tail: pts[k + 1], up: sideways, radius: radii[k] * len, tags: ["limb", ...tags], part: partIndex });
    if (lp.style) continue;
    const h = V.distance(pts[k], pts[k + 1]);
    const ra = radii[k] * len;
    const rb = radii[k + 1] * len;
    const volume = coneVolume(h, ra, rb);
    flesh += volume;
    // A joint, never a melt: the root blends into the body by a quarter of the collar's radius.
    prim({ kind: "cone", a: pts[k], b: pts[k + 1], ra, rb, blend: k === 0 ? collarR * 0.25 : ra * 0.35, bone: bi, region: region.limb, u: [uRoot + along / L, uRoot + (along + h) / L], up: sideways, volume });
    along += h;
  }
  if (lp.style) {
    // A skinned limb style: the body's skin over the limb's bones, one elliptical tube from each of the style's smoothed
    // rings to the next, owned
    // by the bone it lies on (so the skin's weights follow the bones, as Spore's did). Only the rings that meet the trunk
    // blend with it, by the style's fillet; the rest join one another hard, which leaves no blend bulges along the limb.
    const rings = limbSkinRings(lp, limbKeys).map((r) => {
      const m = onBone[Math.min(nseg - 1, r.seg)];
      return { ...r, c: m.point(place(r.c)), fwd: m.dir(turn(r.fwd)) };
    });
    const fillet = lp.style.fillet * collarR;
    for (let i = 0; i + 1 < rings.length; i++) {
      const a = rings[i];
      const b = rings[i + 1];
      // Owned by the bone its first ring lies on (the rings are fine, so a tube crosses a joint only by a sliver).
      const seg = Math.min(nseg - 1, a.seg);
      const ea = /** @type {[number, number]} */ ([a.hw * len, a.hd * len]);
      const eb = /** @type {[number, number]} */ ([b.hw * len, b.hd * len]);
      const h = V.distance(a.c, b.c);
      const volume = (Math.PI * h * (ea[0] * ea[1] + eb[0] * eb[1] + Math.sqrt(ea[0] * ea[1] * eb[0] * eb[1]))) / 3;
      flesh += volume;
      const up = V.normalize(V.add(a.fwd, b.fwd));
      prim({ kind: "tube", a: a.c, b: b.c, ea, eb, up, blend: a.s < lp.style.exit ? fillet : 0, bone: partBones[seg], region: region.limb, u: [uRoot + (a.s * len) / L, uRoot + (b.s * len) / L], volume });
    }
    along = len;
  }

  // The girdle: a hip or shoulder mass at the root, inside the trunk, for the leg's swing to read against.
  const gd = lp.girdle;
  const gr = /** @type {Vec3} */ ([gd.depth * len * 0.5, gd.width * len * 0.25, gd.height * len * 0.5]);
  const gc = V.addScaled(root, n, -gr[1] * 0.6);
  const girdleVolume = (4 / 3) * Math.PI * gr[0] * gr[1] * gr[2];
  prim({ kind: "ellipsoid", a: gc, r: gr, blend: gr[1] * 0.8, bone: parent, region: region.trunk, u: [uRoot, uRoot], volume: girdleVolume });

  // The end part: sized so its collar meets the limb's end ring, its socket on the ankle; a left part is mirrored for the
  // right side. Its two fan bones follow the palm and the middle digit; its rays point at its pads (the walk stands on them).
  const endKeys = planKeys(ep, g);
  const s = (radii[nseg] * len) / ep.socketRadius;
  const ankle = pts[nseg];
  // The end part's frame: where its own x (forward), y (outward on a left part; a right part is the left one mirrored) and
  // z (up) point on the body. The body's pitch turns the whole leg with it when it is baked in; a foot is laid in the
  // opposite turn about its ankle so that, once baked, it is the plan's own pose against the ground: always flat to the
  // ground, as in Spore. A hand on a limb that walks and stands down to the ground lies palm down the same way; on an arm that does not walk, or reaches out, it hangs on along the
  // forearm, its palm turned in to the body and its thumb forward, as Spore's arms hold their hands (`endFrame`).
  const sgn = side < 0 ? -1 : 1;
  // The player may have turned it about its ankle or wrist (`A.turn`).
  const seat = endFrame(ep, ctx.arm ? tags.filter((t) => t !== "foot") : tags, V.sub(ankle, pts[nseg - 1]), sgn, -(ctx.pitch ?? 0));
  const frame = turnFrame(seat, ctx.turn ?? null, side < 0);
  const at = (/** @type {Vec3} */ q) => {
    const d = V.add(V.add(V.scale(frame.x, q[0] * s), V.scale(frame.y, q[1] * sgn * s)), V.scale(frame.z, (q[2] - ep.socketHeight) * s));
    return V.add(ankle, d);
  };
  // Its shape handles (docs/design/part-handles.md) move the plan's points with the end part's bones: the palm stays on
  // its plan (the palm bone never moves), the tip and the contacts go where the shaped part has them.
  const endHandles = handleValues(choice.end, ctx.handles ?? []);
  const shapedEnd = shapedPart(choice.end, endHandles, [
    { name: "plan.palm", at: ep.palm, bone: "palm" },
    { name: "plan.tip", at: ep.tip },
  ]);
  const pt = (/** @type {string} */ name, /** @type {Vec3} */ q) => /** @type {Vec3} */ (shapedEnd?.points[name] ?? q);
  const palm = at(pt("plan.palm", ep.palm));
  const tip = at(pt("plan.tip", ep.tip));
  const f0 = bones.length;
  const fanTags = ["fan", ...tags];
  // A foot's fan bones keep the body's side as their up (the stride lays the sole by them); a hand's carry its frame (its
  // back), so the hand's rigblock is fitted with its roll, palm in or palm down.
  const fanUp = ep.socket === "hand" ? frame.z : frame.y;
  bones.push({ name: name("f0"), parent: partBones[nseg - 1], head: ankle, tail: palm, up: fanUp, radius: ep.socketRadius * s, tags: fanTags, part: partIndex });
  bones.push({ name: name("f1"), parent: f0, head: palm, tail: tip, up: fanUp, radius: ep.socketRadius * s * 0.6, tags: fanTags, part: partIndex });
  partBones.push(f0, f0 + 1);
  const rays = ep.contacts.map((c) => {
    const d = V.sub(at(pt(c.name, c.at)), ankle);
    return { dir: V.normalize(d), length: V.length(d), web: 0 };
  });
  // A stand-in foot for where the authored one is not drawn. Its flesh (the end part's mass and drag) follows the shaped
  // part: as long as its palm-to-tip reach and as wide as its contacts' spread, against the plan's own.
  const spreadOf = (/** @type {(c: { name: string, at: Vec3 }) => Vec3} */ f) => Math.max(1e-6, ...ep.contacts.map((c) => Math.abs(f(c)[1])));
  const longer = V.distance(pt("plan.tip", ep.tip), pt("plan.palm", ep.palm)) / Math.max(1e-6, V.distance(ep.tip, ep.palm));
  const wider = ep.contacts.length > 1 ? spreadOf((c) => pt(c.name, c.at)) / spreadOf((c) => c.at) : 1;
  const fr = /** @type {Vec3} */ ([0.24 * s * longer, 0.22 * s * wider, 0.12 * s]);
  const footVolume = (4 / 3) * Math.PI * fr[0] * fr[1] * fr[2];
  flesh += footVolume;
  prim({ kind: "ellipsoid", a: at([0.2, 0, 0.11]), r: fr, blend: fr[2] * 0.6, bone: f0, region: region.limb, u: [uRoot + along / L, uRoot + along / L], volume: footVolume, standIn: true });

  return {
    kind: "app",
    slot,
    side,
    at: g.at,
    around: g.around,
    genes: g,
    tags,
    bones: partBones,
    segment: parent,
    frame: { origin: base, normal: n, dir: V.normalize(V.sub(ankle, root)), chord: turn([1, 0, 0]), plane: sideways },
    ladder: "limb",
    rung: rungOf("limb", g.skeleton),
    length: len,
    rootRadius: collarR,
    joints: pts,
    shaped: !!shaped,
    fanOrigin: ankle,
    rays,
    area: 0,
    flesh,
    keratin: 0,
    plate: 0,
    size: len,
    anchor: null,
    anchorBone: parent,
    digitFlesh: 0,
    planned: { limb: choice.limb, end: choice.end, limbKeys, endKeys, limbScale: len, endScale: s, handles: ctx.handles ?? [], endHandles },
    girdleVolume,
    seat,
  };
}

/** How steeply (the cosine from straight down) a walking arm's forearm must point down for its hand to lie palm down. */
const HAND_STANDS = 0.6;

/**
 * The frame an end part is laid in on the body (before the body's pitch is baked in): its forward, outward (a left
 * part's +y; mirrored parts read it as their own) and up axes. A foot, and a hand on a limb that walks (tagged a foot),
 * lie level with the ground, a foot against the body's pitch (`level`). A hand on an arm that does not walk, or whose
 * forearm reaches out rather than down, continues the forearm: forward along it, its back facing out from the body (the
 * palm in), its thumb (the plan's inner side) forward.
 * @param {EndPlan} ep
 * @param {string[]} tags the limb's tags
 * @param {Vec3} forearm the last limb bone's direction (wrist minus the joint above it)
 * @param {number} sgn 1 a left (or midline) part, -1 a right one
 * @param {number} level the turn that holds a foot level against the pitch the body bakes into the limb (its own, and the
 *   head's tilt for a limb on the head)
 * @returns {{ x: Vec3, y: Vec3, z: Vec3 }} where the part's forward, `sgn` times its +y, and up point (y = z cross x)
 */
export function endFrame(ep, tags, forearm, sgn, level) {
  const x0 = V.normalize(forearm);
  // A hand stands on its palm only where it can: on a limb that walks, its forearm pointing down to the ground once the
  // body (and the head, for a limb on it) is pitched.
  if (ep.socket === "hand" && (!tags.includes("foot") || rotateDir(x0, -level)[2] > -HAND_STANDS)) {
    const x = x0;
    const out = /** @type {Vec3} */ ([0, sgn, 0]);
    let z = V.addScaled(out, x, -V.dot(out, x));
    z = V.length(z) < 1e-6 ? /** @type {Vec3} */ ([0, 0, 1]) : V.normalize(z);
    // Right-handed (x cross y = z): a part's own +y is `sgn` times this (a right part is the left one mirrored).
    return { x, y: V.cross(z, x), z };
  }
  return { x: rotateDir([1, 0, 0], level), y: [0, 1, 0], z: rotateDir([0, 0, 1], level) };
}

/**
 * For each bone, how a point or direction laid on the plan's bone moves onto the shaped bone: along the bone by the
 * stretch, across it unscaled, all turned by the bone's turn. Identity when the limb is not shaped.
 * @param {Vec3[]} from the plan's joints
 * @param {Vec3[]} to the shaped joints
 */
function boneMaps(from, to) {
  return from.slice(1).map((_, i) => {
    const a = from[i];
    const ab = V.sub(from[i + 1], a);
    const len = V.length(ab) || 1e-9;
    const u = V.scale(ab, 1 / len);
    const b = to[i];
    const bb = V.sub(to[i + 1], b);
    const blen = V.length(bb) || 1e-9;
    const w = V.scale(bb, 1 / blen);
    const axis = V.cross(u, w);
    const sn = V.length(axis);
    const angle = Math.atan2(sn, V.dot(u, w));
    const turn = (/** @type {Vec3} */ v) => (sn < 1e-9 ? v : V.rotate(v, V.scale(axis, 1 / sn), angle));
    return {
      /** @param {Vec3} q */
      point: (q) => {
        const rel = V.sub(q, a);
        const along = V.dot(rel, u);
        return V.add(V.addScaled(b, w, (along / len) * blen), turn(V.addScaled(rel, u, -along)));
      },
      /** @param {Vec3} v */
      dir: (v) => turn(v),
    };
  });
}
