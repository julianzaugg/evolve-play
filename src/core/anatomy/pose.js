// @ts-check
// A creature's posture: the whole body pitched about its hips, so an ape stands upright or a eel-like body
// rears up. `anatomyOf` builds every body lying along the x axis (its u coordinate is read from x), then bakes
// the pitch into the finished anatomy, so the rig, the gait and the physiology all see the body as it stands.
// What is body-frame stays so (the mouth muzzle, which its kit builds lying down and rotates when it draws).
// These are the maps between the two frames. Pure.

/** @typedef {import("./vec3.js").Vec3} Vec3 */
/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Mouth} Mouth */

/**
 * The body's pose: pitch in radians (positive lifts the nose), about a point on the spine.
 * @typedef {object} Pose
 * @property {number} pitch
 * @property {Vec3} pivot
 * @property {{ pitch: number, pivot: Vec3 }} [neck] the head's own tilt about the neck, in the body's frame, applied
 *   before the pitch (a standing ape's spine is upright and its face looks ahead)
 */

/**
 * Rotate a point about the pivot by the pitch.
 * @param {Vec3} p
 * @param {number} pitch positive lifts the nose (x towards z)
 * @param {Vec3} pivot
 * @returns {Vec3}
 */
export function rotatePoint(p, pitch, pivot) {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  const x = p[0] - pivot[0];
  const z = p[2] - pivot[2];
  return [pivot[0] + x * c - z * s, p[1], pivot[2] + x * s + z * c];
}

/**
 * Rotate a direction by the pitch.
 * @param {Vec3} d
 * @param {number} pitch
 * @returns {Vec3}
 */
export function rotateDir(d, pitch) {
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
}

/**
 * A point of the standing body in the frame it was built in (lying along x).
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} p
 * @returns {Vec3}
 */
export function toBodyFrame(an, p) {
  if (an.pose.pitch === 0) return [p[0], p[1], p[2]];
  return rotatePoint([p[0], p[1], p[2]], -an.pose.pitch, an.pose.pivot);
}

/**
 * A point of the body's own frame in the standing body's.
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} p
 * @returns {Vec3}
 */
export function toWorldFrame(an, p) {
  if (an.pose.pitch === 0) return [p[0], p[1], p[2]];
  return rotatePoint([p[0], p[1], p[2]], an.pose.pitch, an.pose.pivot);
}

/**
 * A direction of the body's frame in the standing body's.
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} d
 * @returns {Vec3}
 */
export function dirToWorld(an, d) {
  return an.pose.pitch === 0 ? [d[0], d[1], d[2]] : rotateDir([d[0], d[1], d[2]], an.pose.pitch);
}

/**
 * A direction of the standing body in the body's own frame.
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} d
 * @returns {Vec3}
 */
export function dirToBody(an, d) {
  return an.pose.pitch === 0 ? [d[0], d[1], d[2]] : rotateDir([d[0], d[1], d[2]], -an.pose.pitch);
}

/**
 * Pitch the pieces of a finished anatomy in place.
 * @param {Pick<Anatomy, "bones" | "prims" | "parts" | "rigid" | "spine" | "head" | "mouth"> & { mouths?: Mouth[] }} an
 * @param {Pose} pose
 */
export function bakePose(an, pose) {
  const { pitch, pivot } = pose;
  if (pitch === 0) return;
  const P = (/** @type {Vec3} */ p) => rotatePoint(p, pitch, pivot);
  const D = (/** @type {Vec3} */ d) => rotateDir(d, pitch);
  for (const b of an.bones) {
    b.head = P(b.head);
    b.tail = P(b.tail);
    b.up = D(b.up);
  }
  for (const q of an.prims) {
    q.a = P(q.a);
    q.b = P(q.b);
    q.up = D(q.up);
    q.axes = /** @type {[Vec3, Vec3, Vec3]} */ (q.axes.map(D));
  }
  for (const r of an.rigid) {
    r.base = P(r.base);
    r.dir = D(r.dir);
    if (r.up) r.up = D(r.up);
  }
  for (const part of an.parts) {
    const f = part.frame;
    f.origin = P(f.origin);
    f.normal = D(f.normal);
    f.dir = D(f.dir);
    f.chord = D(f.chord);
    f.plane = D(f.plane);
    if (part.seat) part.seat = { x: D(part.seat.x), y: D(part.seat.y), z: D(part.seat.z) };
    part.joints = part.joints.map(P);
    part.fanOrigin = P(part.fanOrigin);
    for (const ray of part.rays) ray.dir = D(ray.dir);
    if (part.anchor) part.anchor = P(part.anchor);
    if (part.run) for (const s of part.run) {
      s.p = P(s.p);
      s.n = D(s.n);
    }
  }
  an.spine.joints = an.spine.joints.map(P);
  an.head.centre = P(an.head.centre);
  for (const m of mouthsOf(an)) moveMouth(m, P, D);
}

/**
 * Every mouth of an anatomy under construction, once each (the first is also `mouth`).
 * @param {{ mouth: Mouth, mouths?: Mouth[] }} an
 */
function mouthsOf(an) {
  return an.mouths ?? [an.mouth];
}

/**
 * Carry a mouth's points (and a seated one's frame) by a rigid motion.
 * @param {Mouth} m
 * @param {(p: Vec3) => Vec3} P
 * @param {(d: Vec3) => Vec3} D
 * @param {boolean} [height] also set its height from its tip (the body's pitch does; the neck's tilt never did)
 */
function moveMouth(m, P, D, height = true) {
  m.tip = P(m.tip);
  m.joint = P(m.joint);
  if (height) m.z = m.tip[2];
  if (m.frame) m.frame = { o: P(m.frame.o), x: D(m.frame.x), y: D(m.frame.y), z: D(m.frame.z), n: D(m.frame.n) };
}

/**
 * A point of the head, built lying along x, in the standing body's frame: tilted at the neck, then pitched.
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} p
 * @returns {Vec3}
 */
export function headToWorldFrame(an, p) {
  const n = an.pose.neck;
  const q = n && n.pitch !== 0 ? rotatePoint([p[0], p[1], p[2]], n.pitch, n.pivot) : /** @type {Vec3} */ ([p[0], p[1], p[2]]);
  return toWorldFrame(an, q);
}

/**
 * A direction of the head, built lying along x, in the standing body's frame.
 * @param {{ pose: Pose }} an
 * @param {ArrayLike<number>} d
 * @returns {Vec3}
 */
export function headDirToWorld(an, d) {
  const n = an.pose.neck;
  const q = n && n.pitch !== 0 ? rotateDir([d[0], d[1], d[2]], n.pitch) : /** @type {Vec3} */ ([d[0], d[1], d[2]]);
  return dirToWorld(an, q);
}

/**
 * Tilt the head's pieces about the neck, in place: the bones, primitives, rigid pieces and parts the head carries.
 * @param {Pick<Anatomy, "bones" | "prims" | "parts" | "rigid" | "spine" | "head" | "mouth"> & { mouths?: Mouth[] }} an
 * @param {{ pitch: number, pivot: Vec3 }} neck
 * @param {ReadonlySet<number>} headBones
 */
export function bakeNeck(an, neck, headBones) {
  const { pitch, pivot } = neck;
  if (pitch === 0) return;
  const P = (/** @type {Vec3} */ p) => rotatePoint(p, pitch, pivot);
  const D = (/** @type {Vec3} */ d) => rotateDir(d, pitch);
  an.bones.forEach((b, i) => {
    if (!headBones.has(i)) return;
    b.head = P(b.head);
    b.tail = P(b.tail);
    b.up = D(b.up);
  });
  // The first spine bone's tail is the neck joint itself: it stays put.
  if (an.bones[0]) an.bones[0].tail = an.spine.joints[1] ?? an.bones[0].tail;
  for (const q of an.prims) {
    if (!headBones.has(q.bone)) continue;
    q.a = P(q.a);
    q.b = P(q.b);
    q.up = D(q.up);
    q.axes = /** @type {[Vec3, Vec3, Vec3]} */ (q.axes.map(D));
  }
  for (const r of an.rigid) {
    if (!headBones.has(r.bone)) continue;
    r.base = P(r.base);
    r.dir = D(r.dir);
    if (r.up) r.up = D(r.up);
  }
  for (const part of an.parts) {
    if (part.kind !== "mouth" && part.segment !== 0) continue;
    const f = part.frame;
    f.origin = P(f.origin);
    f.normal = D(f.normal);
    f.dir = D(f.dir);
    f.chord = D(f.chord);
    f.plane = D(f.plane);
    if (part.seat) part.seat = { x: D(part.seat.x), y: D(part.seat.y), z: D(part.seat.z) };
    part.joints = part.joints.map(P);
    part.fanOrigin = P(part.fanOrigin);
    for (const ray of part.rays) ray.dir = D(ray.dir);
    if (part.anchor) part.anchor = P(part.anchor);
    if (part.run) for (const s of part.run) {
      s.p = P(s.p);
      s.n = D(s.n);
    }
  }
  an.spine.joints[0] = P(an.spine.joints[0]);
  an.head.centre = P(an.head.centre);
  // The face's mouth, and any mouth seated on the head, tilt with it.
  for (const m of mouthsOf(an)) if (m.segment === 0) moveMouth(m, P, D, false);
}
