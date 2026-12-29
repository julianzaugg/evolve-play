// @ts-check
// What drives a body through water: read once from the anatomy and the physiology, and followed by the animation
// (`swim.js`). The physiology's swim mode says how the trunk, tail and fins work (an eel's wave, a tuna's tail, a ray's
// flaps, an octopus's jet); it says nothing about legs and arms, so a hound came out as a stiff fish. This adds the
// limbs: which ones can stroke, in what rhythm, and how much of the work is theirs against the wave's.
//
// Render-side, pure.

import { bladeArea, strokes } from "../../core/anatomy/physiology.js";
import { clamp, dist } from "./math.js";
import { smoothstep } from "./curves.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Part} Part */
/** @typedef {import("../../core/anatomy/physiology.js").Physiology} Physiology */

/**
 * The rhythm the limbs keep:
 * - `paddle`: two pairs of legs in diagonal pairs, as a trot (a dog);
 * - `alternate`: one pair, left then right (a duck);
 * - `breast`: arms pull together, then the legs kick together, then a glide (a frog, a swimming ape);
 * - `wave`: three pairs or more, each pair rowing together a beat after the pair behind it (a beetle, a krill);
 * - `single`: one limb on the midline;
 * - `none`: no limb strokes.
 * @typedef {"paddle" | "alternate" | "breast" | "wave" | "single" | "none"} StrokeRhythm
 */

/**
 * @typedef {object} SwimLimb a limb that can stroke
 * @property {number} part index into `anatomy.parts`
 * @property {"front" | "hind" | "arm"} role which strokes and poses it plays: `arm` ends in a hand
 * @property {number} side 1 left, -1 right, 0 midline
 * @property {number} pair its pair's place, front (0) to back
 * @property {number} reach its length, hip to ankle, metres
 * @property {number} blade how much water its end moves, as a share of the body's length squared: its foot or hand, more
 *   when broad or webbed
 * @property {number} offset its place in the cycle, in cycles (added to the clock)
 */

/**
 * @typedef {object} SwimPlan
 * @property {StrokeRhythm} stroke
 * @property {SwimLimb[]} limbs
 * @property {number} pairs how many pairs (or midline limbs) stroke
 * @property {number} limbShare 0 .. 1, how much of the drive is the limbs'
 * @property {number} waveShare 0 .. 1, how much of its swim mode's wave the trunk plays (a hound hardly any, an eel all)
 * @property {number} tailFrom where along the body (0 nose, 1 tail) the tail behind the last limbs begins, 1 for none
 * @property {number} tail 0 .. 1, how much of a tail there is to sweep behind the last limbs
 * @property {number} sweep how far a limb sweeps, as a share of its stroke's full sweep: less for a `wave`'s long limbs set
 *   close, which would cross
 * @property {"row" | "flap" | "steer"} fins what its paired fins do: row it along, flap (a ray), or steer
 */

/** The wave a body driven wholly by its limbs keeps, as a share of its mode's: enough to look alive, no more. */
const WAVE_FLOOR = 0.1;
/** How far apart two limbs' roots may be and still be a pair in one place, as a share of the body's length. */
const PAIR_GAP = 0.12;

/**
 * @param {Anatomy} anatomy
 * @param {Physiology} physiology
 * @returns {SwimPlan}
 */
export function swimPlan(anatomy, physiology) {
  const L = anatomy.length;
  const mode = physiology.swimMode;
  /** @type {SwimPlan["fins"]} */
  const fins = mode === "rajiform" ? "flap" : mode === "labriform" ? "row" : "steer";
  /** @type {(SwimLimb & { x: number })[]} */
  const limbs = [];
  anatomy.parts.forEach((part, i) => {
    if (!strokes(part)) return;
    const segs = part.bones.length - 2;
    let reach = 0;
    for (let k = 0; k < segs; k++) reach += dist(part.joints[k], part.joints[k + 1]);
    if (reach < 0.03 * L) return;
    limbs.push({ part: i, role: part.tags.includes("grasper") ? "arm" : "hind", side: part.side, pair: 0, reach, blade: bladeArea(part) / (L * L), offset: 0, x: part.at });
  });
  // Pairs, front to back, by where along the body they grow.
  limbs.sort((a, b) => a.x - b.x || b.side - a.side);
  let pairs = 0;
  /** @type {(typeof limbs)[]} */
  const sets = [];
  for (const l of limbs) {
    const last = sets[sets.length - 1];
    if (last && l.x - last[0].x < PAIR_GAP && !last.some((o) => o.side === l.side)) last.push(l);
    else sets.push([l]);
    l.pair = sets.length - 1;
  }
  pairs = sets.length;
  const legs = limbs.filter((l) => l.role !== "arm");
  const arms = limbs.length - legs.length;
  const legPairs = new Set(legs.map((l) => l.pair)).size;
  for (const l of legs) if (l.pair < pairs - 1 && legPairs > 1 && l.pair === Math.min(...legs.map((o) => o.pair))) l.role = "front";

  /** @type {StrokeRhythm} */
  let stroke = "none";
  if (limbs.length === 1 || (limbs.length && limbs.every((l) => l.side === 0))) stroke = "single";
  else if (arms && legPairs <= 1) stroke = "breast";
  else if (pairs === 1) stroke = "alternate";
  else if (pairs === 2) stroke = "paddle";
  else if (pairs > 2) stroke = "wave";
  const { sweep, lag } = stroke === "wave" ? waveFit(sets.map((s) => ({ x: s[0].x * L, reach: Math.max(...s.map((l) => l.reach)) }))) : { sweep: 1, lag: 0 };
  for (const l of limbs) l.offset = strokeOffset(stroke, l, pairs, lag);

  // The physiology says how far the limbs outdo the body's own wave; past a clear lead they do all the work.
  const last = limbs.length ? Math.max(...limbs.map((l) => l.x)) : 0;
  const tail = limbs.length ? smoothstep(0.12, 0.5, 1 - last) : 0;
  const limbShare = limbs.length ? smoothstep(0.1, 0.7, physiology.limbDrive) : 0;
  const waveShare = clamp(1 - limbShare * 1.15, WAVE_FLOOR, 1);
  return {
    stroke,
    limbs: limbs.map(({ x, ...l }) => (void x, l)),
    pairs,
    sweep,
    limbShare,
    waveShare: limbs.length ? waveShare : 1,
    tailFrom: limbs.length ? Math.min(1, last + 0.04) : 1,
    tail,
    fins,
  };
}

/** How long after the pair behind it each pair of a `wave` strokes, in cycles: the most, and the least that still reads as a wave. */
const WAVE_LAG = 0.24;
const WAVE_LAG_MIN = 0.13;
/** The least a `wave`'s limbs sweep, as a share of a full stroke. */
const SWEEP_MIN = 0.55;

/**
 * How far a wave's limbs may sweep and how far apart in time, so that no pair's feet cross the next pair's: two feet a lag
 * apart come nearer each other by up to twice their swing times the sine of half that lag's turn.
 * @param {{ x: number, reach: number }[]} pairs where each pair grows along the body and how long its limbs are, front to back
 * @returns {{ sweep: number, lag: number }}
 */
function waveFit(pairs) {
  const gap = Math.min(...pairs.slice(1).map((p, i) => p.x - pairs[i].x));
  const longest = Math.max(...pairs.map((p) => p.reach));
  const most = Math.min(WAVE_LAG, 0.8 / pairs.length);
  // Half of a full stroke's travel at the foot, against the room there is.
  const half = 0.7 * longest;
  const sweep = clamp((1.6 * gap) / (2 * half), SWEEP_MIN, 1);
  const lag = Math.asin(clamp((0.8 * gap) / (2 * half * sweep), 0, 1)) / Math.PI;
  return { sweep, lag: clamp(lag, Math.min(WAVE_LAG_MIN, most), most) };
}

/** When in a `breast` cycle the kick starts, the pull starting at 0. */
const KICK_AT = 0.48;

/**
 * A limb's place in the cycle for a rhythm, in cycles: its stroke starts when the clock plus this passes a whole number.
 * @param {StrokeRhythm} stroke
 * @param {{ role: string, side: number, pair: number }} l
 * @param {number} pairs
 * @param {number} [lag] a `wave`'s lag from pair to pair, cycles
 */
export function strokeOffset(stroke, l, pairs, lag = WAVE_LAG) {
  const right = l.side < 0 ? 0.5 : 0;
  switch (stroke) {
    case "paddle":
      // Diagonals together, the hind foot of each a touch behind its fore foot so four limbs never move as two.
      return (l.pair % 2 ? 0.5 : 0) + right - (l.pair ? 0.07 : 0);
    case "alternate":
      return right;
    case "breast":
      return l.role === "arm" ? 0 : -KICK_AT;
    case "wave":
      return -(pairs - 1 - l.pair) * lag;
    default:
      return 0;
  }
}
