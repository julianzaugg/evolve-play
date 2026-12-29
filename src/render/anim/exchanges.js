// @ts-check
// Who does what in each thing two bodies do together, and how they stand to each other for it (docs/design/animation-together.md).
// The clips are in `clips/together.js`; the walking up to one another and the touching are in
// `src/render/3d/creature-meetings.js`. Free of three and of the DOM.
//
// A stance is worked out from the two bodies as they are built (`measureOf`), so a long neck and a round belly both come out
// touching: how far ahead the mouth is, where the chest ends, how far the arms reach.

import { qrot } from "../body-rig/math.js";
import { ACTIONS } from "./library.js";

/**
 * @typedef {object} Exchange
 * @property {[string, string]} acts what the first and the second do, a one-shot of `ACTIONS` each
 * @property {"hug" | "cheek" | "nose" | "arms" | "hand" | "apart" | "flank" | "leap" | "side" | "ear"} stance how they stand (`standing`)
 * @property {boolean} [stays] the second keeps its place (and only turns), and the first comes to it. Else each comes half way
 * @property {"a" | "both"} [grasps] who must have something free to take hold with
 * @property {string} [or] what they do instead if they have not
 * @property {number} [turns] how many times they go round each other meanwhile
 * @property {[number, number]} [touching] between which moments, 0..1, they keep close: a gap that opens between them is closed
 * @property {boolean} [passes] whether a thing goes from the first to the second
 */

/** @type {Readonly<Record<string, Exchange>>} */
export const EXCHANGES = Object.freeze({
  hug: { acts: ["embrace", "embraced"], stance: "hug", grasps: "both", or: "nuzzle" },
  nuzzle: { acts: ["nuzzle", "nuzzled"], stance: "cheek" },
  sniff: { acts: ["sniff", "sniffed"], stance: "nose" },
  groom: { acts: ["groom", "groomed"], stance: "flank", stays: true },
  comfort: { acts: ["comfort", "comforted"], stance: "side", stays: true },
  slap: { acts: ["slap", "slapped"], stance: "arms", grasps: "both", or: "sniff" },
  joke: { acts: ["whisper", "tickled"], stance: "ear", stays: true },
  gift: { acts: ["give", "take"], stance: "hand", passes: true },
  twirl: { acts: ["twirl", "twirled"], stance: "arms", grasps: "both", or: "hug", turns: 1 },
  wrestle: { acts: ["wrestle", "tumble"], stance: "arms", touching: [0.12, 0.58] },
  pounce: { acts: ["pounce", "rolled"], stance: "leap", stays: true },
  standoff: { acts: ["loom", "quail"], stance: "apart" },
});

/** What stands for what: what two bodies such as these really do, given who has anything free to hold with. @param {string} what @param {Measure} a @param {Measure} b @returns {string} */
export function fitting(what, a, b) {
  const e = EXCHANGES[what];
  // Feet that are lifted to hold with are needed again to go round.
  const has = (/** @type {Measure} */ m) => (e.turns ? m.armed : m.free);
  return e.grasps && e.or && !(has(a) && (e.grasps === "a" || has(b))) ? fitting(e.or, a, b) : what;
}

/** Seconds a pair takes over it, both of the reference length. @param {string} what */
export const lengthOf = (what) => ACTIONS[EXCHANGES[what].acts[0]].choices[0].clip.duration;

/**
 * How a body is made, as far as standing by another goes: metres in its own space from its own place, life size.
 * @typedef {object} Measure
 * @property {number} L
 * @property {[number, number, number]} mouth
 * @property {number} chest how far ahead its trunk ends
 * @property {number} middle how far ahead the middle of its trunk is (behind is under 0)
 * @property {number} round its thickest radius
 * @property {number} face half the width of its head
 * @property {number} [tip] how far its snout goes on past `mouth`, as drawn
 * @property {number} long its head, from the neck to the lips
 * @property {number} flank half its width, feet and all
 * @property {[number, number, number]} shoulder of its left arm, or where its neck begins
 * @property {number} reach how far that arm goes, 0 with none
 * @property {boolean} armed whether it has arms it does not stand on
 * @property {boolean} free whether it has anything free to take hold with, or to lift for it
 */

/** @param {import("../body-rig/rig.js").BodyRig} rig @returns {Measure} */
export function measureOf(rig) {
  const spine = rig.spineBones;
  const at = (/** @type {number} */ k) => rig.restHead[spine[Math.min(k, spine.length - 1)]];
  const neck = at(rig.neckChain.length);
  const tip = qrot(rig.restQ[spine[0]], rig.mouthLocal).map((v, i) => v + rig.restHead[spine[0]][i]);
  const { radii } = rig.anatomy.spine;
  const round = Math.max(...radii);
  const arms = rig.hold.graspers.filter((g) => g.kind !== "mouth" && (!g.foot || rig.hold.raises.includes(g)));
  const arm = arms.find((g) => g.side > 0) ?? arms[0];
  const ground = rig.groundZ;
  const from = Math.min(rig.neckChain.length, spine.length - 2);
  return {
    L: rig.L,
    mouth: [tip[0], tip[1], tip[2] - ground],
    chest: neck[0] + 0.8 * round,
    middle: (neck[0] + at(Math.max(from + 1, Math.round(0.75 * (spine.length - 1))))[0]) / 2,
    round,
    face: rig.anatomy.head.radii[1],
    long: Math.max(0.05 * rig.L, tip[0] - neck[0]),
    flank: rig.hold.flank,
    shoulder: arm ? [arm.root[0], Math.abs(arm.root[1]), arm.root[2] - ground] : [neck[0], 0.5 * round, neck[2] - ground],
    reach: arm ? arm.reach : 0,
    armed: rig.hold.armed,
    free: arms.length > 0,
  };
}

/** @typedef {{ x: number, y: number, heading: number }} Pose */

/**
 * How two stand for it, in a frame of their own: the first looks along x at the second, except by the second's side.
 * @param {Exchange["stance"]} stance @param {Measure} a @param {Measure} b @param {number} sa how large each is @param {number} sb
 * @returns {[Pose, Pose]}
 */
export function standing(stance, a, b, sa, sb) {
  const mean = (a.L * sa + b.L * sb) / 2;
  const noses = (a.mouth[0] + (a.tip ?? 0)) * sa + (b.mouth[0] + (b.tip ?? 0)) * sb;
  // Each to its own left, their heads go past each other.
  const faces = (/** @type {number} */ apart, /** @type {number} */ aside = 0) => /** @type {[Pose, Pose]} */ ([{ x: -apart / 2, y: aside / 2, heading: 0 }, { x: apart / 2, y: -aside / 2, heading: Math.PI }]);
  const heads = a.face * sa + b.face * sb;
  switch (stance) {
    case "hug":
      return faces(Math.max(a.chest * sa + b.chest * sb + 0.04 * mean, noses - 0.95 * Math.min((a.long + (a.tip ?? 0)) * sa, (b.long + (b.tip ?? 0)) * sb)), heads);
    case "cheek":
      return faces(noses - 0.95 * Math.min((a.long + (a.tip ?? 0)) * sa, (b.long + (b.tip ?? 0)) * sb), heads);
    case "nose":
      return faces(noses + 0.16 * mean);
    case "arms":
      return faces(Math.max(noses + (a.reach && b.reach ? 0.05 : -0.02) * mean, a.shoulder[0] * sa + b.shoulder[0] * sb + 0.72 * (a.reach * sa + b.reach * sb)));
    case "hand":
      return faces(Math.max(noses + 0.4 * mean, a.shoulder[0] * sa + b.shoulder[0] * sb + 0.9 * (a.reach * sa + b.reach * sb)));
    case "apart":
      return faces(noses + 0.32 * mean);
    case "flank":
    case "leap": {
      // Across the middle of the other's trunk.
      const skin = 0.85 * b.round * sb;
      const off = stance === "leap" ? 0.58 * a.L * sa + (a.mouth[0] + (a.tip ?? 0)) * sa : Math.max(0.9 * a.mouth[0], a.reach && a.shoulder[0] + 0.55 * a.reach) * sa;
      return [{ x: -(off + skin), y: 0, heading: 0 }, { x: 0, y: -b.middle * sb, heading: Math.PI / 2 }];
    }
    case "side":
      return [{ x: -Math.max(0.75 * (a.flank * sa + b.flank * sb), a.round * sa + b.round * sb), y: 0, heading: Math.PI / 2 }, { x: 0, y: 0, heading: Math.PI / 2 }];
    case "ear":
      return [{ x: -(a.mouth[0] * sa + b.face * sb + 0.12 * mean), y: (b.mouth[0] - 0.4 * b.long) * sb, heading: 0 }, { x: 0, y: 0, heading: Math.PI / 2 }];
  }
}

/** An angle within half a turn either way. @param {number} a */
export const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/**
 * Where two go for it, from where they are.
 * @param {Exchange} e @param {[Pose, Pose]} stand from `standing` @param {Pose} a @param {Pose} b
 * @returns {{ x: number, y: number, turn: number, stand: [Pose, Pose] }} the frame of the pair in the world, and how they stand in it
 */
export function placing(e, stand, a, b) {
  const [sa, sb] = stand;
  const way = Math.atan2(b.y - a.y, b.x - a.x);
  if (!e.stays) {
    const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    return { x, y, turn: way, stand };
  }
  /** @type {[Pose, Pose]} */
  let how = stand;
  let turn = way;
  if (e.stance === "flank" || e.stance === "leap") {
    // As it is, from whichever side of it the first is on.
    turn = wrap(b.heading - sb.heading);
    const left = -(a.x - b.x) * Math.sin(b.heading) + (a.y - b.y) * Math.cos(b.heading) >= 0;
    if (!left) {
      // On its right: the second the other way round in the frame.
      how = [sa, { x: sb.x, y: -sb.y, heading: -sb.heading }];
      turn = wrap(b.heading + sb.heading);
    }
  }
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return { x: b.x - (c * how[1].x - s * how[1].y), y: b.y - (s * how[1].x + c * how[1].y), turn, stand: how };
}

/** What two part by to keep out of each other: along the line between them, and each to its own left. @typedef {{ along: number, aside: number }} Gap */

/** Those for whom going past each other's face will do as well as standing further off. */
const PAST = new Set(["hug", "cheek"]);
/** @param {Exchange} e */
export const passes = (e) => PAST.has(e.stance);

/** How they stand with a gap between them: the second keeps its place if it stays. @param {Exchange} e @param {[Pose, Pose]} stand @param {Gap} gap @returns {[Pose, Pose]} */
export function parted(e, [a, b], { along, aside }) {
  if (e.stays) return [{ ...a, x: a.x - along, y: a.y + aside }, b];
  return [{ ...a, x: a.x - along / 2, y: a.y + aside / 2 }, { ...b, x: b.x + along / 2, y: b.y - aside / 2 }];
}

/** A place of the pair's frame in the world. @param {{ x: number, y: number, turn: number }} f @param {Pose} p @returns {Pose} */
export function inWorld(f, p) {
  const c = Math.cos(f.turn);
  const s = Math.sin(f.turn);
  return { x: f.x + c * p.x - s * p.y, y: f.y + s * p.x + c * p.y, heading: wrap(f.turn + p.heading) };
}

/** How fast one turns as it walks up to another, radians a second. */
const TURNS = 3.4;

/**
 * One step towards a place: it turns the way it goes and walks, and turns as it is to stand once it is there. The last bit it
 * steps aside.
 * @param {Pose} p moved @param {Pose} to @param {number} pace metres a second @param {number} long its length @param {number} dt
 * @returns {boolean} whether it is there
 */
export function walk(p, to, pace, long, dt) {
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  const d = Math.hypot(dx, dy);
  const far = d > 0.3 * long;
  const off = wrap((far ? Math.atan2(dy, dx) : to.heading) - p.heading);
  p.heading = wrap(p.heading + Math.max(-TURNS * dt, Math.min(TURNS * dt, off * Math.min(1, 8 * dt))));
  // It slows as it comes near, and while it faces another way.
  const step = Math.min(d, pace * dt * Math.min(1, 0.25 + d / (0.5 * long)) * (far ? Math.max(0.15, Math.cos(Math.min(1.5, Math.abs(off)))) : 1));
  if (d > 1e-9) {
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
  }
  return d - step < 0.03 * long && Math.abs(wrap(to.heading - p.heading)) < 0.12;
}
