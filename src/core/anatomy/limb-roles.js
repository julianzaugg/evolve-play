// @ts-check
// What a limb is for, read from the body and never from the part alone (docs/design/limb-roles.md): a tentacle, a hand or
// a claw may be a leg or an arm, and where the player put it settles which.
//
// - A limb with a true foot (a paw, a hoof, a talon) is a leg. Only one with claws, which can hold, is an arm, where it cannot
//   reach the ground and is set high on a body that stands without it.
// - A limb that could be either is a leg when it reaches the ground the body stands on and either the body needs it (it does
//   not stand without it) or it hangs from the underside; set on the upper body it is an arm.
// - A limb the player shaped says so itself: its tip put on the ground makes it a leg, its tip held up an arm. So does an
//   arm of bone: one built down to the ground walks on its hand, as an ape's.
//
// The body is judged in its own posture: "upper" is up from the ground, whichever way the spine runs. Pure and
// deterministic, once a build: the roles are read by the physiology (through the `foot` tag), the editor and the rig.

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */
/** @typedef {"leg" | "arm"} LimbRole */

/** The highest a limb the body needs may be rooted and still carry it, as a share of the trunk's height off its lowest point. */
export const NEEDED_BELOW = 0.6;
/** The highest a limb may be rooted on a body that stands without it and still be one more leg. */
export const SPARE_BELOW = 0.45;
/** How far down a spare limb's seat on the skin must face for it to hang under the body (0 sideways, 1 straight down). */
export const UNDERSIDE = 0.45;
/** Share of its length a limb may use to reach the ground. */
const REACH = 0.97;
/** A shaped limb's tip is on the ground within this, and held up beyond that (shares of the body's scale). */
const ON_GROUND = 0.06;
const HELD_UP = 0.12;
/** The highest a hand that rests on the ground may be rooted and walk on it: an ape's shoulder. */
const HAND_BELOW = 0.7;
/** How far ahead of or behind its feet a body's weight may lie for them to balance it, a share of its length. */
const BALANCE = 0.18;

/** Whether a limb may walk or hold, by its form: a tentacle or a hand, not a wing, a fin or a tail. @param {Part} p */
export const couldBeEither = (p) =>
  p.kind === "app" && !p.tags.includes("wing") && !p.tags.includes("fin") && !p.tags.includes("caudal") && (p.tags.includes("tentacle") || p.tags.includes("grasper"));

/** How far a limb stretches, root to tip. @param {Part} p */
function stretch(p) {
  let l = 0;
  for (let k = 0; k + 1 < p.joints.length; k++) l += Math.hypot(p.joints[k + 1][0] - p.joints[k][0], p.joints[k + 1][1] - p.joints[k][1], p.joints[k + 1][2] - p.joints[k][2]);
  return p.tags.includes("tentacle") ? l + (p.rays[0]?.length ?? 0) : l;
}

/** The lowest point of a limb's end as the body is built. @param {Part} p */
function lowest(p) {
  let z = p.fanOrigin[2];
  for (const r of p.rays) z = Math.min(z, p.fanOrigin[2] + r.dir[2] * r.length);
  return z;
}

/**
 * The role of every limb that walks or holds, by its part's index. Wings, fins and tails have none.
 * @param {Anatomy} an
 * @returns {Map<number, LimbRole>}
 */
export function limbRoles(an) {
  /** @type {Map<number, LimbRole>} */
  const out = new Map();
  /** @type {number[]} */
  const legs = [];
  /** @type {number[]} */
  const open = [];
  an.parts.forEach((p, i) => {
    if (p.kind !== "app" || !p.joints.length) return;
    if (couldBeEither(p)) open.push(i);
    else if (p.tags.includes("foot")) legs.push(i);
  });
  if (!legs.length && !open.length) return out;

  // The trunk's height, and where its weight lies along the ground.
  let low = Infinity;
  let high = -Infinity;
  let mass = 0;
  let com = 0;
  const J = an.spine.joints;
  J.forEach((j, k) => {
    const r = an.spine.radii[Math.min(k, an.spine.radii.length - 1)] ?? 0;
    low = Math.min(low, j[2] - r);
    high = Math.max(high, j[2] + r);
    mass += r * r;
    com += r * r * j[0];
  });
  com /= mass || 1;
  const tall = Math.max(high - low, 1e-9);
  /** @param {Part} p */
  const heightOf = (p) => (p.joints[0][2] - low) / tall;

  // The ground is where the true feet stand; a body with none stands on whatever of the rest hangs lowest.
  const sure = legs.length > 0;
  const ground = Math.min(...(sure ? legs : open).map((i) => lowest(an.parts[i])));
  /** A limb of bone brings its ankle or wrist down to stand on the end below it; a tentacle its tip. @param {Part} p */
  const reaches = (p) => lowest(p) - ground < ON_GROUND * an.scale || p.joints[0][2] - ground - (p.tags.includes("tentacle") ? 0 : p.fanOrigin[2] - lowest(p)) <= REACH * stretch(p);

  // Whether the true legs hold the body up by themselves: its weight over or between their feet.
  let from = Infinity;
  let to = -Infinity;
  for (const i of legs) {
    const p = an.parts[i];
    if (!reaches(p)) continue;
    for (const x of [p.joints[0][0], p.fanOrigin[0]]) {
      from = Math.min(from, x);
      to = Math.max(to, x);
    }
  }
  const room = BALANCE * an.length;
  const stands = sure && com >= from - room && com <= to + room;

  for (const i of legs) {
    const p = an.parts[i];
    const spare = p.tags.includes("claw") && stands && !reaches(p) && heightOf(p) > 0.5 && -p.frame.normal[2] < UNDERSIDE;
    out.set(i, spare ? "arm" : "leg");
  }
  for (const i of open) {
    const p = an.parts[i];
    const walks = p.tags.includes("foot");
    /** @type {LimbRole} */
    let role = "arm";
    if (walks && reaches(p)) {
      const h = heightOf(p);
      const up = (lowest(p) - ground) / an.scale;
      // An arm of bone built down to the ground (an ape's) walks on its hand; so does any limb the player put there.
      if ((p.shaped || (!p.tags.includes("tentacle") && h <= HAND_BELOW)) && sure && up < ON_GROUND) role = "leg";
      else if (p.shaped && stands && up > HELD_UP) role = "arm";
      else if (stands) role = h <= SPARE_BELOW && -p.frame.normal[2] >= UNDERSIDE ? "leg" : "arm";
      else role = h <= NEEDED_BELOW ? "leg" : "arm";
    }
    out.set(i, role);
  }
  // A pair works as one.
  for (const [i, role] of out) {
    const p = an.parts[i];
    if (p.side <= 0 || role === "leg") continue;
    const twin = an.parts.findIndex((q) => q.kind === "app" && q.slot === p.slot && q.side === -p.side);
    if (twin >= 0 && out.get(twin) === "leg") out.set(i, "leg");
  }
  return out;
}
