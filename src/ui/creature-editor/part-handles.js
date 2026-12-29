// @ts-check
// Which handles the picked part shows and where they stand (docs/design/creature-editor.md, "Handles"), after Spore's: a
// limb a ball on its root, its knee and its end, and a pair of cones to thicken it; an eye, a mouth, a foot or a hand a ring
// to spin it, a ball on a stalk to point it, cones for its shape handles and a pair of cones to resize it; the torso a red
// arrow at each end. In the creature's space, for `EditorHandles` to draw. Pure: no DOM, no three.

import { limbHandles, limbShapeJoints } from "../../core/anatomy/limb-pose.js";
import { turnFrame } from "../../core/anatomy/turns.js";
import * as V from "../../core/anatomy/vec3.js";

/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */
/** @typedef {import("../../core/anatomy/build.js").Part} Part */
/** @typedef {import("../../core/anatomy/turns.js").Frame} Frame */
/** @typedef {import("../../render/3d/editor-handles.js").HandleSpec} HandleSpec */
/** @typedef {{ kind: string, slot: number, side: number }} Owner */
/** @typedef {HandleSpec & { owner: Owner, name: string }} PartHandle */
/** @typedef {{ name: string, label: string, index: number, value: number, default: number, from: Vec3, to: Vec3, at: Vec3 }} ShapeHandle */

/**
 * How a part that turns stands: its middle, which the ring and the ball turn it about, the frame it was set down in, the
 * frame it has been turned to, its reach from the middle, and where its ball stands in its own frame.
 * @typedef {object} Pivot
 * @property {Vec3} at
 * @property {Frame} seat
 * @property {Frame} frame
 * @property {number} reach
 * @property {Vec3} ball unit, in the part's own frame
 * @property {Vec3} spin the ring's axis, unit, in the part's own frame
 */

/** How far beyond its part a cone floats, as a share of the part's reach. */
const FLOAT = 0.55;

/**
 * @param {Part} part
 * @param {boolean} end the limb's foot or hand rather than the limb
 * @param {ArrayLike<number> | null} turn
 * @param {[Vec3, Vec3] | null} span a mouth's hinge and nose, as drawn
 * @returns {Pivot | null}
 */
export function pivotOf(part, end, turn, span) {
  if (!part.seat) return null;
  const frame = turnFrame(part.seat, turn, part.side < 0);
  if (part.kind === "eye") return { at: part.joints[0], seat: part.seat, frame, reach: part.size, ball: [1, 0, 0], spin: [1, 0, 0] };
  if (part.kind === "mouth") {
    const [hinge, nose] = span ?? [part.joints[0], part.joints[1]];
    const reach = Math.max(V.distance(hinge, nose), 0.5 * part.size);
    return { at: hinge, seat: part.seat, frame, reach, ball: V.normalize([1, 0, 0.9]), spin: [1, 0, 0] };
  }
  if (!end) return null;
  const reach = Math.max(...part.rays.map((r) => r.length), 1e-3);
  // A foot stands on its sole: it only turns about the upright. A hand turns any way about the wrist.
  const hand = part.planned?.end === "hand" || part.planned?.end === "pincer";
  return { at: part.fanOrigin, seat: part.seat, frame, reach, ball: [1, 0, 0], spin: hand ? [1, 0, 0] : [0, 0, 1] };
}

/** Whether a limb's end is a hand (it turns any way about its wrist; a foot only about the upright). @param {Part} part */
export const isHand = (part) => part.planned?.end === "hand" || part.planned?.end === "pincer";

/** A vector of a frame's own, in the space the frame is in. @param {Frame} f @param {Vec3} v @returns {Vec3} */
export const inFrame = (f, v) => V.add(V.scale(f.x, v[0]), V.add(V.scale(f.y, v[1]), V.scale(f.z, v[2])));
/** A vector's parts along a frame's axes. @param {Frame} f @param {Vec3} v @returns {Vec3} */
export const ofFrame = (f, v) => [V.dot(v, f.x), V.dot(v, f.y), V.dot(v, f.z)];

/**
 * The handles of a part.
 * @param {object} o
 * @param {Owner} o.owner
 * @param {Part} o.part
 * @param {ArrayLike<number> | null} o.turn
 * @param {ShapeHandle[]} o.shapes its shape handles, as fitted
 * @param {[Vec3, Vec3] | null} o.span
 * @param {boolean} o.locked between leaps: a part keeps its shape and turn, so only what moves it shows
 * @param {boolean} [o.axes] show a ring about each axis (Tab), for turning it any way
 * @returns {PartHandle[]}
 */
export function handlesOf({ owner, part, turn, shapes, span, locked, axes }) {
  /** @type {PartHandle[]} */
  const out = [];
  const id = `${owner.kind}${owner.slot}${owner.side}/`;
  const add = (/** @type {string} */ name, /** @type {Omit<HandleSpec, "key">} */ h) => out.push({ key: id + name, owner, name, ...h });
  if (owner.kind === "app") {
    const r = part.rootRadius;
    add("root", { shape: "ball", at: part.joints[0], size: 0.36 * r, label: "Move" });
    const joints = limbShapeJoints(part);
    const handles = limbHandles(part);
    if (!locked) {
      handles.forEach((h, i) => {
        const end = i === handles.length - 1;
        add(`joint${i}`, { shape: "ball", at: part.joints[joints[h]], size: (end ? 0.72 : 0.46) * r, label: end ? "Pull to lengthen" : "Bend" });
      });
      // Beside the first stretch, square to it, on the side the limb bends away from.
      const a = part.joints[0];
      const b = part.joints[joints[handles[0]]];
      const mid = V.lerp3(a, b, handles.length > 1 ? 0.62 : 0.5);
      const along = V.normalize(V.sub(b, a));
      const out1 = V.perpendicular(along, V.cross(along, [0, 1, 0]));
      const tip = part.joints[part.joints.length - 1];
      const away = V.dot(out1, V.sub(tip, b)) > 0 ? V.scale(out1, -1) : out1;
      add("thick", { shape: "size", at: V.addScaled(mid, away, 1.02 * r), dir: away, size: 0.8 * r, label: "Thickness" });
    }
    return out;
  }
  if (locked) return out;
  const p = pivotOf(part, owner.kind === "end", turn, span);
  for (const h of shapes) {
    const way = V.normalize(V.sub(h.to, h.from));
    // Out past the part, so it covers none of it.
    add(`shape:${h.name}`, { shape: "cone", at: V.addScaled(h.at, way, FLOAT * (p?.reach ?? part.size)), dir: way, size: 0.5 * (p?.reach ?? part.size), label: h.label });
  }
  if (!p) return out;
  const foot = owner.kind === "end" && !isHand(part);
  const ring = foot ? 1.12 * p.reach : part.kind === "eye" ? 1.75 * p.reach : part.kind === "mouth" ? 0.78 * p.reach : 0.7 * p.reach;
  if (axes && !foot) for (const [k, v] of /** @type {[string, Vec3][]} */ ([["x", [1, 0, 0]], ["y", [0, 1, 0]], ["z", [0, 0, 1]]])) add(`turn:${k}`, { shape: "ring", at: p.at, dir: inFrame(p.frame, v), size: ring * 1.25, label: "Turn" });
  else add("spin", { shape: "ring", at: p.at, dir: inFrame(p.frame, p.spin), size: ring, label: foot ? "Turn" : "Spin" });
  if (!foot) add("aim", { shape: "ball", at: V.addScaled(p.at, inFrame(p.frame, p.ball), (part.kind === "eye" ? 3.1 : 1.75) * p.reach), stem: p.at, size: 0.32 * p.reach, label: "Point" });
  if (owner.kind !== "end") {
    // On the ring's lower rim, on the side away from the cones.
    const down = V.normalize(inFrame(p.frame, [0, -0.6, -0.8]));
    add("size", { shape: "size", at: V.addScaled(p.at, down, ring * 1.28), dir: down, size: 0.5 * p.reach, label: "Size" });
  }
  return out;
}
