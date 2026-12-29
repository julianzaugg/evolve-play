// @ts-check
// Where an authored part sits on the body's skin, and the socket of skin it sits in (docs/design/rigblocks.md, "Parts
// sit on the skin"). Pure (no three), so the skin's mesher (`skinAnatomy`, the worker) and the rigblocks share it.
//
// A part's back is flat and the skin under it is round, so a part laid on the skin touches it at one point and its rim
// stands off it, a plate with a gap you see through (the user, 2026-12-14, a beak on a round head). Spore's parts read as
// grown from the body: the skin rises to meet them. So each part seated on the skin gets a socket: a short flat-topped
// boss of body flesh under its back, as wide as its back, reaching down into the body and blended into it by a fillet.
// The part is laid exactly as before; only the skin changes, and only in the 3D skin (the core's stats never see it).

import { bodySurfaceOnRay } from "../../core/anatomy/placement.js";
import { headDirToWorld, headToWorldFrame, rotatePoint, toBodyFrame } from "../../core/anatomy/pose.js";
import { combinedPose, handleValues, partRig, poseRig } from "../../core/anatomy/handles.js";
import { turnFrame } from "../../core/anatomy/turns.js";
import { REGION } from "../../core/anatomy/build.js";
import { qfromBasis } from "../body-rig/math.js";
import { mouthCovered, mouthRigblock } from "./rigblock-select.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Prim} Prim */
/** @typedef {import("../../core/anatomy/build.js").Mouth} Mouth */
/** @typedef {import("../body-rig/math.js").Quat} Quat */
/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */

const sub3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
const add3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => /** @type {Vec3} */ ([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const scale3 = (/** @type {Vec3} */ a, /** @type {number} */ k) => /** @type {Vec3} */ ([a[0] * k, a[1] * k, a[2] * k]);
const dot3 = (/** @type {Vec3} */ a, /** @type {Vec3} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (/** @type {Vec3} */ a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return /** @type {Vec3} */ ([a[0] / l, a[1] / l, a[2] / l]);
};

/**
 * A rigblock's bones posed by its shape handles (docs/design/part-handles.md), in the part's own frame, by the same
 * function the anatomy shapes the part with (src/core/anatomy/handles.js): each bone's head, turn and own scale, and the
 * shape keys (the genes' and the handles' together). A right part is the left one posed, then mirrored across y (no
 * rigblock bone's `up` leans sideways, so the mirrored frames are the glb's mirrored bind). Null for a part with no handles.
 * @param {string} id
 * @param {Record<string, number>} keys the shape keys the genes set
 * @param {Record<string, number>} values the handles' values by name
 * @param {boolean} mirror
 * @returns {{ keys: Record<string, number>, bones: Record<string, { head: Vec3, q: Quat, scale: Vec3 }> } | null}
 */
export function shapedBones(id, keys, values, mirror) {
  const rig = partRig(id);
  if (!rig?.handles.length) return null;
  const pose = combinedPose(rig.handles, values);
  /** @type {Record<string, number>} */
  const all = { ...keys };
  for (const [k, w] of Object.entries(pose.shapes)) all[k] = Math.min(1, Math.max(0, (all[k] ?? 0) + w));
  const shaped = poseRig(rig, { bones: pose.bones, shapes: all });
  /** @type {Record<string, { head: Vec3, q: Quat, scale: Vec3 }>} */
  const bones = {};
  const m = (/** @type {Vec3} */ v) => /** @type {Vec3} */ ([v[0], mirror ? -v[1] : v[1], v[2]]);
  for (const [n, b] of Object.entries(shaped.posed)) {
    const x = m(b.basis[0]);
    const z = m(b.basis[2]);
    const y = /** @type {Vec3} */ ([z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]);
    bones[n] = { head: m(b.head), q: qfromBasis(x, y, z), scale: b.scale };
  }
  return { keys: all, bones };
}

/**
 * The carnivore jaw's back plate, in the part's units about its hinge (see `back` in
 * archive/blender-parts/parts/carnivore_jaw.py): its back face's distance behind the hinge, its centre's height
 * above it, and its half-width (before the gape key widens it) and half-height.
 */
const JAW_PLATE = { back: 0.018, z: 0.045, w: 0.41, h: 0.27 };
/**
 * What each mouth rigblock needs to be seated: its width at unit size (`unit`, the part's units across), the back plate
 * about its hinge (`plate`), and its length behind its nose at the snout key 0. The grinding mouth's plate is its flat
 * back (modelled to a tall oval, hinge at the middle of its height; archive/blender-parts/parts/grinding_mouth.py).
 * A beak's unit is its collar's width, its hinge the gape's back corner, its plate the collar's back (beaklib.py:
 * `collar` (0.5, 0.47, 0.1), cut flat 0.06 behind the hinge); its length at the short key is about 0.78.
 * `sink` overrides JAW_SINK: a beak's collar is tall, so on a rounded face its rim sank the beak half into the head, hiding
 * its collar, plate line and rear nostril; it sinks only a little, its collar standing on the face as Spore's beaks do.
 * @type {Record<string, { unit: number, plate: { back: number, z: number, w: number, h: number }, length: number, sink?: number }>}
 */
export const MOUTH_PARTS = {
  carnivore_jaw: { unit: 0.96, plate: JAW_PLATE, length: 0.93 },
  grinding_mouth: { unit: 1.3, plate: { back: 0.02, z: 0, w: 0.6, h: 0.44 }, length: 0.78 },
  beak: { unit: 1.0, plate: { back: 0.06, z: 0.1, w: 0.5, h: 0.47 }, length: 0.78, sink: 0.05 },
  hook_beak: { unit: 1.04, plate: { back: 0.06, z: 0.15, w: 0.52, h: 0.5 }, length: 0.72, sink: 0.05 },
};
/** The most of the jaw's length that may sink into the face to seat its plate on a rounded face (it never falls in). */
const JAW_SINK = 0.4;

/**
 * Where a part's flat back meets the skin: the skin's distance ahead of `plate` (a point inside the body on the part's
 * axis, at its plate's height) along `fwd` at the plate's centre, and how far the part sinks so most of the plate's rim
 * meets the skin too (on a rounded face the rim would stand off it), never more than `limit`; and how far behind the back
 * the skin lies under each point of the rim, so a socket can reach it. Rays from ahead along -fwd find the skin
 * (`bodySurfaceOnRay`: the body's own skin, never a part).
 * @param {Anatomy} anatomy
 * @param {Vec3} plate
 * @param {Vec3} fwd
 * @param {Vec3} side
 * @param {Vec3} up
 * @param {number} w the plate's half-width
 * @param {number} h the plate's half-height
 * @param {number} limit the most the part sinks
 * @returns {{ centre: number, sink: number, gap: number }} `gap`: the deepest the skin lies behind the seated back under
 *   the plate's rim (0 where the rim is on the skin), or `limit` past a rim that has no skin behind it
 */
function seatOn(anatomy, plate, fwd, side, up, w, h, limit) {
  const far = 4 * anatomy.scale;
  /** The skin's distance ahead of `plate` along fwd, on a line offset across it by `off`, or null when it misses. @param {Vec3} off */
  const skinAt = (off) => {
    const from = add3(add3(plate, off), scale3(fwd, far));
    const hit = bodySurfaceOnRay(anatomy, from, scale3(fwd, -1));
    return hit ? dot3(sub3(hit, plate), fwd) : null;
  };
  const centre = skinAt([0, 0, 0]) ?? 0;
  // The rim, a little inside the plate's outline: the deepest rim point that has skin behind it within the sink limit.
  let sink = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 2 * Math.PI;
    const d = skinAt(add3(scale3(side, w * 0.8 * Math.cos(a)), scale3(up, h * 0.8 * Math.sin(a))));
    sink = Math.max(sink, d === null ? limit : Math.min(limit, centre - d));
  }
  // Under the whole rim (not 0.8 of it), as seated: how far behind the back the skin is.
  let gap = 0;
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * 2 * Math.PI;
    const d = skinAt(add3(scale3(side, w * Math.cos(a)), scale3(up, h * Math.sin(a))));
    gap = Math.max(gap, d === null ? limit : centre - sink - d);
  }
  return { centre, sink, gap: Math.max(0, gap) };
}

/**
 * A mouth a rigblock draws, seated: its rigblock, handles and shape keys, its frame (`fwd` out of the face, `side`,
 * `up`), its scale, its hinge, and its back plate as seated (`back`: the centre of its back face; `w`, `h`: its half-width
 * and half-height; `gap`: how far behind the back the skin lies under its rim).
 * @typedef {object} MouthSeat
 * @property {Mouth} m
 * @property {string} id
 * @property {Record<string, number>} handles
 * @property {Vec3} fwd
 * @property {Vec3} side
 * @property {Vec3} up
 * @property {number} s
 * @property {Vec3} hinge
 * @property {Vec3} back
 * @property {Vec3} down the way into the body from the back
 * @property {number} w
 * @property {number} h
 * @property {number} gap
 */

/**
 * Every mouth a rigblock draws, seated on the skin (as a part dropped on the body is: parts sit on the skin and never sink
 * into it): its back plate stands on the skin, and it sinks only as far as its plate's rim needs to meet a rounded surface.
 * @param {Anatomy} anatomy
 * @returns {MouthSeat[]}
 */
export function mouthSeats(anatomy) {
  // Asked for by the skin's sockets and by the rigblocks, and each seat casts some twenty rays at the body.
  const key = (anatomy.mouths ?? [anatomy.mouth]).map((m) => mouthCovered(anatomy, m)).join();
  const kept = seatCache.get(anatomy);
  if (kept?.key === key) return kept.seats;
  const seats = seatMouths(anatomy);
  seatCache.set(anatomy, { key, seats });
  return seats;
}

/** @type {WeakMap<Anatomy, { key: string, seats: MouthSeat[] }>} */
const seatCache = new WeakMap();

/** @param {Anatomy} anatomy @returns {MouthSeat[]} */
function seatMouths(anatomy) {
  const rb = anatomy.rigblocks;
  /** @type {MouthSeat[]} */
  const out = [];
  for (const m of (anatomy.mouths ?? [anatomy.mouth]).filter((mm) => mouthCovered(anatomy, mm))) {
    const id = /** @type {string} */ (mouthRigblock(m, rb));
    const mp = MOUTH_PARTS[id] ?? MOUTH_PARTS.carnivore_jaw;
    const mz = /** @type {NonNullable<typeof m.muzzle>} */ (m.muzzle);
    /** @type {Vec3} */
    let fwd;
    /** @type {Vec3} */
    let side;
    /** @type {Vec3} */
    let up;
    /** @type {Vec3} */
    let axis;
    let width;
    /** The way to the skin the part stands on, when it has been turned off it. @type {{ x: Vec3, y: Vec3, z: Vec3 } | null} */
    let stand = null;
    if (m.frame) {
      // A mouth the player seated: along its own frame, sized by its muzzle, from a point inside the skin under it.
      fwd = m.frame.x;
      side = m.frame.y;
      up = m.frame.z;
      width = 2 * mz.w;
      const n = m.frame.n;
      axis = add3(m.frame.o, scale3(n, -0.5 * width));
      if (dot3(n, fwd) < 1 - 1e-6) {
        const y = norm3(sub3(side, scale3(n, dot3(side, n))));
        stand = { x: n, y, z: [n[1] * y[2] - n[2] * y[1], n[2] * y[0] - n[0] * y[2], n[0] * y[1] - n[1] * y[0]] };
      }
    } else {
      // On the front of the face, facing along the mouth, sized to the head (Spore's mouths sit on the face and are about
      // as wide as it; the part's unit is its width, about 0.96 at the hinge); its jaw turns about that hinge, carried by
      // the head; its keys from the mouth's genes. It is laid in the head's own frame, as the head was built, then tilted
      // with the head about the neck and pitched with the body, as the mouth kit is.
      const hd = anatomy.head;
      width = Math.max(2 * mz.w, 1.5 * hd.radii[1]);
      fwd = norm3(headDirToWorld(anatomy, [1, 0, 0]));
      side = /** @type {Vec3} */ ([0, 1, 0]);
      up = norm3(headDirToWorld(anatomy, [0, 0, 1]));
      const n = anatomy.pose.neck;
      const c0 = toBodyFrame(anatomy, hd.centre);
      const hc = n && n.pitch !== 0 ? rotatePoint(c0, -n.pitch, n.pivot) : c0;
      axis = headToWorldFrame(anatomy, [hc[0], 0, mz.hinge[2]]);
      if (m.turn) {
        stand = { x: fwd, y: side, z: up };
        ({ x: fwd, y: side, z: up } = turnFrame(stand, m.turn));
      }
    }
    const s = width / mp.unit;
    // Its shape is the player's: its handles (the snout, the gape and the teeth, which were genes), moving its keys.
    const handles = handleValues(id, m.handles ?? []);
    const shapes = shapedBones(id, {}, handles, false)?.keys ?? {};
    const on = stand ?? { x: fwd, y: side, z: up };
    const plate = add3(axis, scale3(on.z, mp.plate.z * s));
    const w = mp.plate.w * (1 + 0.2 * (shapes.gape ?? 0)) * s;
    const h = mp.plate.h * s;
    // A mouth turned off its skin stays where it stands and leans there, its back lifting on one side: the socket reaches.
    const seat = seatOn(anatomy, plate, on.x, on.y, on.z, w, h, (mp.sink ?? JAW_SINK) * mp.length * s);
    const lift = stand ? Math.max(w, h) * Math.sqrt(Math.max(0, 1 - dot3(stand.x, fwd) ** 2)) : 0;
    // The socket goes in half way between the way the part faces and the way into the body: straight back from a mouth
    // turned up it would come out at the chin.
    const down = stand ? scale3(norm3(add3(scale3(stand.x, 2), fwd)), -1) : scale3(fwd, -1);
    const back = add3(plate, scale3(on.x, seat.centre - seat.sink));
    const hinge = add3(add3(back, scale3(fwd, mp.plate.back * s)), scale3(up, -mp.plate.z * s));
    out.push({ m, id, handles, fwd, side, up, s, hinge, back, down, w, h, gap: seat.gap + 0.5 * lift });
  }
  return out;
}

/**
 * How much of a part's back its socket covers (a little inside its outline, so the skin's edge tucks under the part's
 * rim and never shows past it).
 */
export const SOCKET_COVER = 0.92;
/** The socket's fillet into the body, as a share of the back's smaller half-size. */
export const SOCKET_FILLET = 0.45;
/** How far the socket widens from the part's back to where it enters the body (a flare, as a neck meets a head). */
export const SOCKET_FLARE = 1.12;

/**
 * The sockets of skin the parts seated on the body sit in: for each, a flat-topped elliptical boss of body flesh whose
 * top is the part's back (a little inside its outline) and which reaches down past the skin under its rim, blended into
 * the body by a fillet. Body flesh (blend group 0) on the bone the part rides, so it moves and is painted as the skin
 * round it. Empty when no seated part stands off the skin.
 * @param {Anatomy} anatomy
 * @returns {Prim[]}
 */
export function socketPrims(anatomy) {
  /** @type {Prim[]} */
  const out = [];
  for (const seat of mouthSeats(anatomy)) {
    const r = Math.min(seat.w, seat.h);
    // Past the skin under the rim, by a share of the back so the fillet has flesh to blend into; never much deeper than
    // the part is wide (a part wider than the body there would push a long plug out of the far side).
    const depth = Math.min(Math.max(seat.gap + 0.35 * r, 0.3 * r), 1.4 * Math.max(seat.w, seat.h));
    const part = anatomy.parts.find((p) => p.kind === "mouth" && p.slot === seat.m.slot);
    const at = part?.at ?? 0;
    const top = /** @type {[number, number]} */ ([seat.w * SOCKET_COVER, seat.h * SOCKET_COVER]);
    out.push({
      kind: "tube",
      op: "add",
      flat: true,
      a: add3(seat.back, scale3(seat.down, depth)),
      b: seat.back,
      ea: [top[0] * SOCKET_FLARE, top[1] * SOCKET_FLARE],
      eb: top,
      up: seat.up,
      ra: 0,
      rb: 0,
      r: [0, 0, 0],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      blend: SOCKET_FILLET * r,
      bone: seat.m.segment ?? 0,
      region: REGION.head,
      u: [at, at],
      volume: 0,
      group: 0,
    });
  }
  return out;
}
