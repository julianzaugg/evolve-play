// @ts-check
// Finding the legs of a body: the anatomy analysis the locomotion stands on, shared by the stride
// (`stride.js`) and the legacy gait (`gait.js`). Legs are chains from a foot up to a hip on the spine
// (Hecker et al. 2008); each gets its reach, its standing pose, how far its foot reaches below its ankle,
// and how far fore and aft of home it can step. The ground is where the lowest walking foot touches; a limb
// that cannot reach it beside the others is not a walking leg (it is an arm). Legs whose hips are near each
// other form a group, and each group's step frequency is a small whole ratio of the longest legs'.
//
// Render-side, free of three and of randomness.

import { couldBeEither } from "../../core/anatomy/limb-roles.js";
import { query } from "../../core/anatomy/tags.js";
import { dist, qconj, qrot, restQuat, sub } from "./math.js";
import { foldChain } from "./fold-ik.js";
import { bowChain, bowSign } from "./soft-limb.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/**
 * @typedef {object} Foot
 * @property {number} part index into `anatomy.parts`
 * @property {number} side 1 left, -1 right
 * @property {number} group index of its leg group, front (0) to back
 * @property {number} [rank] its place among its side's feet, from the back
 * @property {number} [rankOf] how many feet its side has
 * @property {number[]} limb the limb's bones, root first
 * @property {number[]} fan the foot's two fan bones
 * @property {number[]} segLen lengths of the limb's segments
 * @property {number} split the joint the leg bends at (the knee): the one nearest the middle of its length
 * @property {number} reach straight-leg length
 * @property {number} parent the spine bone the limb hangs from
 * @property {Vec3} ankleLocal the standing ankle in the parent's rest frame
 * @property {Vec3} hipRest the hip at rest
 * @property {number} restZ the height the ankle stands at on the ground (the ground, plus how far the foot reaches below its ankle)
 * @property {number} upSign which way the limb bends in its bend plane (0 until first set)
 * @property {boolean} soft a tentacle that walks: it bows to its place (`soft-limb.js`), its tip lying out along the ground
 * @property {number} dx0 how far ahead of its hip its foot is built
 * @property {number} bowed which way round it bends to bow outwards (`bowSign`)
 * @property {number} drop how far the foot's lowest point (toe tip, claw) reaches below its ankle
 * @property {number} lat sideways distance from hip to ankle at rest
 * @property {number} dx how far fore or aft of the hip the foot stands
 * @property {number} stand the hip's height above the ankle when standing
 * @property {boolean} asBuilt the leg stands as it was built (`stand` is its own rest height, not a share of its reach)
 * @property {number} foldMin the nearest the fold solver can bring the ankle to the hip (the deepest fold it allows): a body
 *   held lower than this over the foot buries the foot in the ground
 * @property {number} step the leg's length for stepping: how high a foot lifts and how far it sweeps are shares of it. Its
 *   reach, except for a leg the player shaped, which steps as long as it stands (a long leg folded into a crouch takes
 *   steps for its height, not for its stretched length, so a swing never lifts its foot up to its hip)
 * @property {number} range how far fore and aft of home the foot can reach, standing
 * @property {number} offset the foot's place in the gait cycle, now (it eases to `want`)
 * @property {number} want the place its style asks for
 * @property {number} crossed how many times its clock has passed its step trigger
 * @property {boolean} swinging
 * @property {number} stanceT 0 .. 1 through the current stance
 * @property {number} progress 0 .. 1 through the current swing
 * @property {number} swingTime seconds the current swing takes
 * @property {Vec3} plant world position planted at (or flying through)
 * @property {Vec3} lift where this swing began
 * @property {Vec3} target where it will land
 * @property {Vec3} home where the foot would stand now, under the body
 * @property {number} slideX fore-aft offset of the planted foot from home, along the heading
 * @property {number} roll how far the foot is rolled about its lateral axis, toes down positive (heel strike, flat, toe-off)
 * @property {number} rollLift how far the ankle is raised by the roll, the foot pivoting on its toes
 * @property {number} [yaw] the heading the foot lies on: held where it landed while planted, turned through the swing
 * @property {number} [liftYaw] the heading it lifted on, for the swing's turn
 * @property {number} [curl] how far its toes are curled down now, radians (the swing's toe curl)
 * @property {boolean} [curlByPort] its toes are an authored part's, curled by the part's `toeCurl` port rather than by
 *   turning the toe bone
 * @property {number} [off] how far the planted foot stands from its home (the stride's settle check)
 * @property {number} [out] how far it has stepped out to the side under a stooping trunk, metres (stride)
 * @property {boolean} [fresh] its swing has just begun and its landing is not yet aimed (stride)
 * @property {number} [stanceTime] seconds its stance takes at the current cadence (stride)
 * @property {number} [fold] how folded the leg is (0 straight, 1 its rest bend; stride)
 * @property {number} [stretch] its goal's distance from the hip against its reach (stride)
 * @property {number} [prevRoll] its roll last frame, for the roll's rate limit (stride)
 */

/**
 * @typedef {object} Group
 * @property {number} u mean position along the body (0 nose, 1 tail)
 * @property {number} reach mean leg length
 * @property {number} ratio relative step frequency, a small rational ratio of the longest legs'
 * @property {Foot[]} feet
 */

/** Step frequencies relative to the longest legs: 1:1, 3:2, 2:1 and 3:1. */
export const RATIOS = [1, 1.5, 2, 3];
/** The most a leg is stood folded, as a share of its reach: a leg built more crouched than this stands at this. */
const CROUCHEST = 0.8;
/** The most a leg the player shaped is stood folded, as a share of its reach (it stands as built down to this). */
const SHAPED_CROUCHEST = 0.15;
/** The most a leg is stood straight, as a share of its reach: a leg built straighter stands at this (it has room to swing). */
const STRAIGHTEST = 0.9;
/** Share of a leg's length the hip stands above the foot when walking. */
export const STAND = 0.92;

/** The furthest apart two hips may be and still work as one group, in body scales (`anatomy.scale`). */
const GROUP_NEAR = 0.2;

/** The least half-sweep of a foot about its home, as a share of its step length (see where `range` is set). */
const RANGE_FLOOR = 0.3;

/** How far up from the ground a walking tentacle's tip starts, as a share of the tip's length: it comes down along it. */
export const SOFT_TIP = 0.3;

/**
 * The way a walking tentacle bows in the body's own frame: up and out to its side, and a little the way it reaches.
 * @param {number} side
 * @param {Vec3} hip
 * @param {Vec3} foot
 * @returns {Vec3}
 */
export const softOut = (side, hip, foot) => [side === 0 ? 0.6 : 0.35 * Math.sign(foot[0] - hip[0] || 1), side, 0.75];

/**
 * The nearest the fold solver brings a leg's ankle to its hip: ask it to reach the hip itself and see where the end stops.
 * @param {Vec3[]} joints the leg's rest joints, hip first, ankle last
 * @param {number} reach
 */
function foldDepth(joints, reach) {
  // Ask for a goal just under the hip (the goal at the hip itself is degenerate): the end stops where it can fold no more.
  const hip = joints[0];
  const sol = foldChain(joints.map((p) => /** @type {Vec3} */ ([...p])), [hip[0], hip[1], hip[2] - 1e-4 * reach], [0, 1, 0], reach);
  return dist(sol.points[0], sol.points[sol.points.length - 1]);
}

/**
 * Find the legs, their groups and each leg's standing pose.
 * @param {Anatomy} anatomy
 * @param {Quat[]} restQ each bone's rest rotation
 * @param {Vec3[]} restHead each bone's rest head
 * @returns {{ feet: Foot[], groups: Group[], groundZ: number | null, liftMin: number }}
 */
export function findLegs(anatomy, restQ, restHead) {
  /** @type {{ feet: Foot[], groups: Group[], groundZ: number | null, liftMin: number, hanging: Foot[] }} */
  const out = { feet: [], groups: [], groundZ: null, liftMin: -Infinity, hanging: [] };
  const an = anatomy;
  // A limb the body says is an arm (limb-roles.js) is never a leg, however long.
  const parts = query(an, { tag: "foot", region: "app" }).filter((p) => p.role !== "arm");
  /** @type {Foot[]} */
  let all = [];
  /** The lowest rest point of each foot. @type {Map<Foot, number>} */
  const lows = new Map();
  for (const part of parts) {
    const segs = part.bones.length - 2;
    const limb = part.bones.slice(0, segs);
    const segLen = part.joints.slice(0, -1).map((p, k) => dist(p, part.joints[k + 1]));
    const parent = an.bones[limb[0]].parent;
    const hip = /** @type {Vec3} */ (part.joints[0]);
    const restAnkle = /** @type {Vec3} */ (part.joints[segs]);
    // The leg's reach is its two halves' chords, not the sum of its segments (a jointed leg is folded at rest).
    let half = 1;
    let cum = 0;
    const total = segLen.reduce((q, v) => q + v, 0);
    let nearest = Infinity;
    segLen.forEach((v, k) => {
      cum += v;
      if (k + 1 < segs && Math.abs(cum - total / 2) < nearest) {
        nearest = Math.abs(cum - total / 2);
        half = k + 1;
      }
    });
    const reach = segs > 1 ? dist(part.joints[0], part.joints[half]) + dist(part.joints[half], part.joints[segs]) : segLen.reduce((s, v) => s + v, 0);
    // A foot that stands well fore or aft of its hip has little room to swing that way: it stands half
    // as far, nearer under the hip, which also gives the gait the same room each way.
    const shift = (restAnkle[0] - hip[0]) * 0.5;
    const ankle = /** @type {Vec3} */ ([restAnkle[0] - shift, restAnkle[1], restAnkle[2]]);
    const lat = Math.abs(ankle[1] - hip[1]);
    const dx = Math.abs(ankle[0] - hip[0]);
    // Standing, the hip is a fixed share of the leg above the foot (the body crouches or rises to it).
    // A leg stands as it was built (the editor's pose is the walker's standing pose, so Test drive shows the leg the player
    // shaped), except that it is never stood straighter or more crouched than a walking leg can swing from.
    const built = restAnkle[2] < hip[2] && !part.tags.includes("grasper") ? hip[2] - restAnkle[2] : 0;
    const straightest = Math.sqrt(Math.max((STRAIGHTEST * reach) ** 2 - lat * lat - dx * dx, (0.25 * reach) ** 2));
    const crouchest = Math.sqrt(Math.max((CROUCHEST * reach) ** 2 - lat * lat - dx * dx, (0.25 * reach) ** 2));
    // A leg the player shaped stands exactly as shaped, however crouched (a grasshopper's hind leg folded to a fifth of
    // its reach): the body keeps the height the editor showed, so short legs beside it still reach the ground. Only legs
    // nobody shaped are held to a walking leg's range (wider ranges broke the random-walker grid's foot-slip check).
    const stand =
      built > 0
        ? part.shaped
          ? Math.max(SHAPED_CROUCHEST * reach, Math.min(built, straightest))
          : Math.max(crouchest, Math.min(built, straightest))
        : Math.sqrt(Math.max((STAND * reach) ** 2 - lat * lat - dx * dx, (0.25 * reach) ** 2));
    // The foot's lowest point at rest: its digits' tips, its claws, the ankle itself.
    // A foot stands on its toe pads (the underside of its digits' tips) or its hooves, never on its claws:
    // claws point ahead along the toes and at most graze the ground, as a dog's or a lizard's do.
    let low = restAnkle[2];
    let digits = false;
    for (const r of an.rigid) {
      if (r.part !== an.parts.indexOf(part)) continue;
      if (r.kind === "digit") {
        digits = true;
        low = Math.min(low, r.base[2] + r.dir[2] * r.length - r.radius * 0.75);
      }
      // A hoof's sole sits a little below its digit's tip.
      else if (r.kind === "hoof") low = Math.min(low, r.base[2] + r.dir[2] * r.length - r.radius * 0.7);
    }
    const soft = part.tags.includes("tentacle");
    const tip = an.bones[part.bones[segs]].radius;
    // A tentacle lies on its side at the end, its tip along the ground.
    if (soft) low = restAnkle[2] - 1.4 * tip - SOFT_TIP * (part.rays[0]?.length ?? 0);
    else if (!digits) for (const r of part.rays) low = Math.min(low, part.fanOrigin[2] + r.dir[2] * r.length);
    const f = {
      part: an.parts.indexOf(part),
      side: part.side,
      group: 0,
      limb,
      fan: part.bones.slice(segs),
      segLen,
      split: half,
      reach,
      parent,
      ankleLocal: qrot(qconj(restQ[parent]), sub(ankle, restHead[parent])),
      hipRest: hip,
      restZ: ankle[2],
      soft,
      dx0: restAnkle[0] - hip[0],
      bowed: soft ? bowSign(an.bones[limb[0]].up, bowChain(segLen, hip, ankle, softOut(part.side, hip, ankle)).normal) : 1,
      drop: Math.max(0, restAnkle[2] - low),
      upSign: 0,
      lat,
      dx,
      stand,
      asBuilt: built > 0,
      foldMin: segs > 1 ? foldDepth(part.joints.slice(0, segs + 1), reach) : 0,
      step: part.shaped && built > 0 ? Math.min(reach, stand / STAND) : reach,
      range: 0,
      offset: 0,
      want: 0,
      crossed: 0,
      swinging: false,
      stanceT: 0.5,
      progress: 0,
      swingTime: 0.3,
      plant: /** @type {Vec3} */ ([0, 0, 0]),
      lift: /** @type {Vec3} */ ([0, 0, 0]),
      target: /** @type {Vec3} */ ([0, 0, 0]),
      home: /** @type {Vec3} */ ([0, 0, 0]),
      slideX: 0,
      roll: 0,
      rollLift: 0,
    };
    lows.set(f, low);
    all.push(f);
  }

  // The ground is where the lowest foot touches; the body stands as its legs hold it. A limb that cannot
  // reach that ground at that height (a short arm beside long legs) is not a walking leg: it hangs.
  /** @type {number | null} */
  let ground = null;
  let lift = 0;
  for (let pass = 0; pass < 6 && all.length; pass++) {
    ground = Math.min(...all.map((f) => /** @type {number} */ (lows.get(f))));
    lift = all.reduce((s, f) => s + (ground + f.drop + f.stand - f.hipRest[2]), 0) / all.length;
    const g = /** @type {number} */ (ground);
    const kept = all.filter((f) => Math.hypot(f.lat, f.dx, f.hipRest[2] + lift - (g + f.drop)) <= 0.97 * f.reach);
    if (kept.length === all.length) break;
    out.hanging.push(...all.filter((f) => !kept.includes(f)));
    all = kept;
  }
  out.groundZ = all.length ? ground : null;
  out.feet = all;
  for (const f of all) {
    f.restZ = /** @type {number} */ (ground) + f.drop;
    // How far fore or aft of home the foot may be: with the working leg a constant length, the hip rides a vault, highest
    // over the foot and lower as the foot goes ahead or behind. A walk's hips do not sink more than about 14 per cent
    // of their height, which is as far as the foot may be from home (so strides are about one and a half legs).
    const work = STAND * f.step;
    const mid = Math.sqrt(Math.max(0, work * work - f.lat * f.lat));
    // The floor: a leg built with its foot well ahead of or behind its hip (a shaped hind leg folded forward) has that offset
    // taken off the sweep on both sides, and its tiny range capped the whole creature (a 0.26 m body with physiology 0.96 m/s
    // walked at 0.27, found by tools/rig-audit.js and a user's link). A foot may always sweep this share of its step either way.
    f.range = Math.max(RANGE_FLOOR * f.step, Math.sqrt(1 - 0.86 * 0.86) * mid - f.dx);
  }
  // The body must not sink into that ground: its lowest primitive (leaving out the legs) sets a floor
  // under how far the torso may drop.
  const legBones = new Set(parts.flatMap((p) => p.bones));
  let bodyLow = Infinity;
  for (const p of an.prims) {
    if (legBones.has(p.bone) || p.op === "sub") continue;
    const low = p.kind === "ellipsoid" ? p.a[2] - (p.axes[2][2] > 0.99 ? p.r[2] : Math.max(...p.r)) : p.kind === "tube" ? Math.min(p.a[2] - p.ea[1], p.b[2] - p.eb[1]) : Math.min(p.a[2] - p.ra, p.b[2] - p.rb);
    bodyLow = Math.min(bodyLow, low);
  }
  /** The lowest the torso may be lifted by, so that the body clears the ground. */
  out.liftMin = out.groundZ === null || !Number.isFinite(bodyLow) ? -Infinity : out.groundZ + 0.01 * anatomy.length - bodyLow;

  // Groups: legs whose hips are within a quarter of the body of the group's first, front to back. A long neck or tail makes the
  // body longer but its legs no nearer each other, so the body's scale bounds it too.
  const near = Math.min(0.25 * anatomy.length, GROUP_NEAR * anatomy.scale);
  const byX = [...out.feet].sort((a, b) => b.hipRest[0] - a.hipRest[0]);
  for (const f of byX) {
    const g = out.groups[out.groups.length - 1];
    if (g && g.feet[0].hipRest[0] - f.hipRest[0] < near) g.feet.push(f);
    else out.groups.push({ u: 0, reach: 0, ratio: 1, feet: [f] });
    f.group = out.groups.length - 1;
  }
  // Each side's feet from the back: legs that stand close together are still in step one after another.
  for (const side of [1, -1, 0]) {
    const mine = out.feet.filter((f) => f.side === side).sort((a, b) => a.hipRest[0] - b.hipRest[0]);
    mine.forEach((f, i) => {
      f.rank = i;
      f.rankOf = mine.length;
    });
  }
  const longest = Math.max(0, ...out.groups.map((g) => g.feet.reduce((s, f) => s + f.step, 0) / g.feet.length));
  for (const g of out.groups) {
    g.reach = g.feet.reduce((s, f) => s + f.step, 0) / g.feet.length;
    g.u = 0.5 - g.feet.reduce((s, f) => s + f.hipRest[0], 0) / g.feet.length / anatomy.length;
    // Natural step frequency goes as one over the root of the leg's length; snapped to a small ratio.
    const want = Math.sqrt(longest / Math.max(g.reach, 1e-9));
    g.ratio = RATIOS.reduce((best, r) => (Math.abs(r - want) < Math.abs(best - want) ? r : best), 1);
  }
  return out;
}


/** How near to full stretch a leg may be held standing (a share of its reach): past it the foot is left hanging. */
const STRETCH_ROOM = 0.97;
/** How much deeper than its deepest fold a leg is asked to reach: the hips are held no lower than this over a foot. */
export const FOLD_ROOM = 1.03;

/**
 * The lifts of a body (metres above its rest height) at which a set of legs can all stand: no lower than the deepest fold
 * of the most crouched, no higher than the nearly full stretch of the most reaching. Empty (floor above ceil) when no
 * height lets them stand.
 * @param {Foot[]} feet
 * @param {boolean} [exact] the true extremes (deepest fold, full reach), not the margins the rig keeps from them: for asking
 *   whether a body can stand at all (a leg built nearly straight has no slack left between the margins)
 * @returns {{ floor: number, ceil: number }}
 */
export function liftRange(feet, exact = false) {
  const fold = exact ? 1 : FOLD_ROOM;
  const stretch = exact ? 1 : STRETCH_ROOM;
  let floor = -Infinity;
  let ceil = Infinity;
  for (const f of feet) {
    floor = Math.max(floor, f.restZ + Math.sqrt(Math.max(0, (fold * f.foldMin) ** 2 - f.lat * f.lat)) - f.hipRest[2]);
    ceil = Math.min(ceil, f.restZ + Math.sqrt(Math.max(0, (stretch * f.reach) ** 2 - f.lat * f.lat)) - f.hipRest[2]);
  }
  return { floor, ceil };
}

/**
 * Whether all of a body's walking legs can stand on the ground at one body height (the limit the editor holds builds to):
 * how much room there is, as a share of the body's length, between the lowest height that lets the most crouched legs
 * stand and the highest that lets the most reaching reach. Negative when no height serves them all (a long straight front
 * pair beside a short, splayed rear pair): the spine can pitch the groups a little apart, not by this much, and the
 * creature walks with its feet in the air or under the ground. -1 when a leg (not an arm) cannot reach the ground at all
 * beside the others and would hang. Infinity for a body with no walking legs.
 * @param {Anatomy} anatomy
 * @returns {number}
 */
export function standRoom(anatomy) {
  const bones = anatomy.bones;
  const restQ = bones.map(restQuat);
  const restHead = bones.map((b) => /** @type {Vec3} */ (b.head));
  const found = findLegs(anatomy, restQ, restHead);
  if (!found.feet.length) return Infinity;
  // A leg that cannot reach the ground beside the others hangs in the air (a limb that may be an arm is meant to; a leg is
  // not): no room at all.
  if (found.hanging.some((f) => !couldBeEither(anatomy.parts[f.part]))) return -1;
  const { floor, ceil } = liftRange(found.feet, true);
  return (ceil - floor) / anatomy.length;
}
