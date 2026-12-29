// @ts-check
// What the Creature editor does to limbs of its own accord, so an edit elsewhere never spoils them: a leg set down reaches
// to the stone, a standing foot stays where it stands while the spine bends over it, an arm hangs, and a limb set down
// inside another is posed or slid clear. Pure functions on the anatomy block: no DOM, no three.

import { A, clamp01, onMidline } from "./genes.js";
import { applyEdit } from "./edit.js";
import { dragHandle, isJointedLimb, limbHandles, limbIntrusion, limbLowest, limbOf, limbShapeJoints, shapeFromBalls, shapeLimb, turner } from "./limb-pose.js";
import * as V from "./vec3.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */
/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {import("./edit.js").EditSession} EditSession */
/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {{ build: (a: AnatomyGenes) => Anatomy, session: EditSession }} Shop how bodies are built, and the session's rules */

/** How much deeper an edit may leave a limb in the body or another limb before it is posed clear (a share of the body's length). */
const WORSE = 6e-3;
/** A limb set down deeper into another than this (a share of the body's length) is slid along the body, in steps of `SLIDE_STEP` of `at`, up to `SLIDE_STEPS` each way. */
const SLIDE_DEPTH = 0.02;
const SLIDE_STEP = 0.015;
const SLIDE_STEPS = 8;
/** A foot is on the stone within this (a share of the body's length). */
const STANDS = 0.03;
/** The most and least a leg may be drawn out or folded to keep its foot where it stands, as a share of its reach before. */
const STRETCH = [0.45, 1.5];

/** Which side of a slot the player shapes: the right one, or the only one. @param {AnatomyGenes} anat @param {number} slot */
export const sideOf = (anat, slot) => (onMidline(anat[A.app(slot).around]) ? 0 : -1);

/**
 * A limb shaped clear of the body and the other limbs, if it passes through them: its end is pushed out (limb-pose.js).
 * @param {Shop} shop
 * @param {AnatomyGenes} anat
 * @param {number} slot
 * @param {boolean} [full] clear everything it touches now, not only what a move made worse
 * @param {Anatomy} [built] the body `anat` builds, if at hand
 * @returns {{ anat: AnatomyGenes, anatomy: Anatomy }}
 */
export function clearLimb(shop, anat, slot, full = false, built = shop.build(anat)) {
  const part = limbOf(built, slot, sideOf(anat, slot));
  if (!part || !limbIntrusion(built, part)) return { anat, anatomy: built };
  const balls = limbShapeJoints(part).map((j) => part.joints[j]);
  const handles = limbHandles(part);
  const r = shapeLimb({
    anatomy: built,
    part,
    balls,
    handles,
    which: handles.length - 1,
    clear: full,
    target: balls[balls.length - 1],
    build: shop.build,
    write: (points) => shaped(shop, anat, slot, points),
  });
  return r ? { anat: r.anat, anatomy: r.anatomy } : { anat, anatomy: built };
}

/** @param {Shop} shop @param {AnatomyGenes} anat @param {number} slot @param {Vec3[]} points @returns {AnatomyGenes | null} */
function shaped(shop, anat, slot, points) {
  const w = applyEdit(anat, { op: "shape", slot, points }, shop.session);
  return w.ok ? w.anat : null;
}

/**
 * Limbs an edit has pushed well into the body or another limb (a spine bent or thickened under them) posed clear again. One
 * that sinks no deeper than it did is left exactly as the player has it.
 * @param {Shop} shop
 * @param {AnatomyGenes} was the block before the edit
 * @param {AnatomyGenes} anat the block about to be committed
 * @returns {AnatomyGenes}
 */
export function clearGrown(shop, was, anat) {
  const before = shop.build(was);
  const after = shop.build(anat);
  let out = anat;
  for (const p of after.parts) {
    if (p.kind !== "app" || p.side > 0 || !isJointedLimb(p)) continue;
    const old = limbOf(before, p.slot, p.side);
    const oldDepth = old ? (limbIntrusion(before, old)?.depth ?? 0) : 0;
    if ((limbIntrusion(after, p)?.depth ?? 0) > oldDepth + WORSE * after.length) out = clearLimb(shop, out, p.slot, true).anat;
  }
  return out;
}

/**
 * A limb just set down where its skin passes through another's, two roots so close that no pose can part them: slid along
 * the body to the nearest place where it does not. A limb that is clear where it is stays there.
 * @param {Shop} shop
 * @param {AnatomyGenes} anat
 * @param {number} slot
 * @returns {AnatomyGenes}
 */
export function slideApart(shop, anat, slot) {
  const side = sideOf(anat, slot);
  const depthOf = (/** @type {Anatomy} */ an) => {
    const p = limbOf(an, slot, side);
    return p ? (limbIntrusion(an, p)?.depth ?? 0) : 0;
  };
  const here = shop.build(anat);
  const enough = SLIDE_DEPTH * here.length;
  let best = anat;
  let low = depthOf(here);
  const at0 = anat[A.app(slot).at];
  for (let k = 1; k <= SLIDE_STEPS && low > enough; k++) {
    for (const dir of [-1, 1]) {
      const moved = applyEdit(anat, { op: "setSlot", kind: "app", slot, values: { at: clamp01(at0 + dir * k * SLIDE_STEP) } }, shop.session);
      if (!moved.ok) continue;
      const r = clearLimb(shop, moved.anat, slot);
      const depth = depthOf(r.anatomy);
      if (depth >= low) continue;
      best = r.anat;
      low = depth;
      if (depth <= enough) break;
    }
  }
  return best;
}

/**
 * An arm hangs from where it is set, as Spore's do: its end swung down under its root, a little forward and out.
 * @param {Shop} shop
 * @param {AnatomyGenes} anat
 * @param {number} slot
 * @returns {AnatomyGenes}
 */
export function hangArm(shop, anat, slot) {
  const an = shop.build(anat);
  const part = limbOf(an, slot, -1) ?? limbOf(an, slot, 1);
  if (!part) return anat;
  const shape = shapeFromBalls(an, part, limbShapeJoints(part).map((j) => part.joints[j]));
  const turn = turner(V.normalize(shape[shape.length - 1]), V.normalize([0.25, 0.15, -1]));
  return shaped(shop, anat, slot, shape.map((p) => turn(p))) ?? anat;
}

/**
 * A limb's shape with its end led to a point, as a drag of its end ball leads it.
 * @param {Anatomy} an
 * @param {Part} part
 * @param {Vec3} end
 */
const ledTo = (an, part, end) => {
  const joints = limbShapeJoints(part).map((j) => part.joints[j]);
  const handles = limbHandles(part);
  return shapeFromBalls(an, part, dragHandle(part.joints[0], joints, handles, handles.length - 1, end));
};

/** Whether a part is a leg: a limb with a foot, not a hand (an arm hangs, though it may be long enough to walk on). @param {Part} p */
export const isLeg = (p) => p.kind === "app" && p.tags.includes("foot") && isJointedLimb(p) && !["hand", "pincer"].includes(p.planned?.end ?? "");

/**
 * A leg set down reaches down (or folds up) to the stone, the body staying where it is, as in Spore's editor.
 * @param {Shop} shop
 * @param {AnatomyGenes} anat
 * @param {number} slot
 * @param {number} ground the stone's height in the creature's space
 * @returns {{ anat: AnatomyGenes, anatomy: Anatomy }}
 */
export function plantLeg(shop, anat, slot, ground) {
  const an = shop.build(anat);
  const part = limbOf(an, slot, sideOf(anat, slot));
  if (!part || !isLeg(part)) return { anat, anatomy: an };
  const end = part.joints[part.joints.length - 1];
  const root = part.joints[0];
  const foot = end[2] - limbLowest(an, part);
  const z = ground + foot;
  // A body lying on the stone has no room under it to stand in.
  if (root[2] - z < 0.05 * an.scale || Math.abs(z - end[2]) < 1e-4 * an.length) return { anat, anatomy: an };
  const next = shaped(shop, anat, slot, ledTo(an, part, [end[0], end[1], z]));
  return next ? { anat: next, anatomy: shop.build(next) } : { anat, anatomy: an };
}

/**
 * A standing foot, by where its limb's end is in a space that stays still while the body changes (the scene).
 * @typedef {{ slot: number, end: Vec3, reach: number }} Footing
 */

/**
 * The feet that stand on the stone.
 * @param {Anatomy} an
 * @param {number} ground
 * @param {(p: Vec3) => Vec3} toScene
 * @returns {Footing[]}
 */
export function footingsOf(an, ground, toScene) {
  return an.parts
    .filter((p) => p.kind === "app" && isJointedLimb(p) && p.side <= 0 && limbLowest(an, p) - ground < STANDS * an.length)
    .map((p) => ({ slot: p.slot, end: toScene(p.joints[p.joints.length - 1]), reach: V.distance(p.joints[0], p.joints[p.joints.length - 1]) }));
}

/**
 * A body changed over its standing feet: each leg led back to where its foot stood, drawn out or folded as far as a leg may
 * be; past that its foot comes along over the stone.
 * @param {Shop} shop
 * @param {AnatomyGenes} anat
 * @param {Anatomy} an the body it builds
 * @param {Footing[]} feet
 * @param {(p: Vec3) => Vec3} fromScene the scene to the changed body's own space, where it will stand
 * @returns {{ anat: AnatomyGenes, anatomy: Anatomy }}
 */
export function keepFeet(shop, anat, an, feet, fromScene) {
  let out = anat;
  for (const f of feet) {
    const part = limbOf(an, f.slot, sideOf(anat, f.slot));
    if (!part) continue;
    const root = part.joints[0];
    let end = fromScene(f.end);
    const way = V.sub(end, root);
    const far = Math.hypot(way[0], way[1]);
    const most = STRETCH[1] * f.reach;
    const flat = Math.sqrt(Math.max(0, most * most - way[2] * way[2]));
    if (V.length(way) > most && far > 1e-9) end = [root[0] + (way[0] * flat) / far, root[1] + (way[1] * flat) / far, end[2]];
    // Its hip brought down to its foot: the foot moves out rather than the leg folding into itself.
    const least = STRETCH[0] * f.reach;
    const w = V.sub(end, root);
    if (V.length(w) < least) {
      const side = part.side === 0 ? 0 : part.side;
      const room = Math.sqrt(Math.max(0, least * least - w[2] * w[2]));
      end = [end[0], root[1] + (side || 1) * Math.max(Math.abs(w[1]), room), end[2]];
    }
    out = shaped(shop, out, f.slot, ledTo(an, part, end)) ?? out;
  }
  return out === anat ? { anat, anatomy: an } : { anat: out, anatomy: shop.build(out) };
}
