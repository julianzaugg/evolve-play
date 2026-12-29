// @ts-check
// Gait styles: the authored half of the locomotion, the part Spore's animators keyed in Spasm (Hecker et
// al. 2008, "Gait styles"). Evolve has no animators, so this file is that work, written once as data in a
// form that generalises to any body: every length is a share of the leg (its reach) or of the hip's height,
// every curve runs over a normalised phase (0 .. 1 through a swing or a stance), and the body's motion is
// keyed to each foot's own stance, so it plays on two legs or ten. `stride.js` specialises it onto a body.
//
// The style is chosen by the Froude number (speed squared over gravity times hip height), as animals
// change gait (Alexander 2003): a walk below about 0.4, a trot or jog to about 1.5, a run above. Styles
// blend by weight across those bands. Which styles a body has depends on its legs, as Spore authored gait
// parameters per foot count: a body on one leg only hops, four legs in two pairs gallop where others run.
// The hop and the gallop are ballistic: the body really leaves the ground and flies an arc.
//
// The numbers are deliberately larger than a real animal's: Spore's creatures read from across a room, so
// feet lift high, hips bob and sway, shoulders roll and tails swing, the way an animator exaggerates.
//
// Render-side, pure.

import { keyed, smoothstep } from "./curves.js";

/**
 * @typedef {object} GaitStyle
 * @property {string} name
 * @property {GaitPattern} pattern footfall order: a lateral-sequence walk (left hind, left fore, right hind, right
 *   fore; a wave from the back on more legs), diagonal pairs (a trot, a hexapod's tripod), every foot of a group
 *   together (a hop), or a gallop (each pair a beat apart, the hind pair half a cycle ahead of the fore)
 * @property {number} duty share of the cycle a foot is on the ground (four or more legs add `dutyMany`)
 * @property {number} dutyMany extra duty for bodies with more than two legs (they keep more feet down)
 * @property {number} lift peak height of a foot in flight, as a share of its leg's reach
 * @property {number} bob how far the hips rise and fall, as a share of the hip's height
 * @property {"vault" | "spring" | "ballistic"} bobKind a walk vaults over the stance leg (hips highest mid-stance);
 *   a trot or run springs (hips lowest mid-stance, highest in flight); a hop or gallop is ballistic: each group's hips
 *   fly a parabola while its feet are off the ground and sink on a crouch while they are down, timed from the clock
 *   (`air` and `crouch` bound how high and how low; `bob` is not used)
 * @property {number} sway sideways shift of the body over the stance foot, as a share of hip height
 * @property {number} roll the hips' roll, radians: the side of the leg in flight drops
 * @property {number} twist the hips' turn about the vertical, radians: the side of the leg ahead comes forward
 * @property {number} lean forward lean of the body, radians (nose down), at this gait
 * @property {number} heelStrike how far the toes point up as a foot lands, radians
 * @property {number} toeOff how far the heel is up (toes down) as a foot leaves, radians
 * @property {number} arms how far arms swing, -1 .. 1 of their range
 * @property {number} air ballistic styles: the highest the hips fly above standing, as a share of the hip's height
 * @property {number} crouch ballistic styles: the deepest the hips sink as the feet take the landing, a share of hip height
 * @property {number} tuck ballistic styles: how far a foot in the air is carried up with its hips (1 the whole leg
 *   flies as it stood, 0 the foot keeps to its own swing): the leg hangs under the body and tucks, never trails
 * @property {number} flex how far the spine arches between leg groups and stretches out again, radians a bone (a
 *   gallop's gather and reach)
 * @property {number} pitch how far a body on one leg group tips nose up as it rises and nose down as it falls, radians
 * @property {number} surge how far the body runs ahead and falls back along its path through each step, as a share of the
 *   hip's height: it slows over the stance leg (a walk's vault, a run's braking) and catches up as the next foot lands
 *   (Spore's `MaxSagittalOffset`)
 * @property {number} nod how far a body on one leg group pitches nose down as a foot takes its weight and back up as it
 *   pushes off, radians (Spore's `MaxPitchAngle`; on several groups the spine's pitch comes from their heights)
 * @property {GaitLag} lag how far each of the body's motions trails the feet that drive it
 * @property {number} splay how far a foot swings out from the body as it lifts, as a share of how high it is (Spore's swing
 *   arc: the feet move outward as they lift and come back in to land)
 * @property {number} track how far the feet land in towards the body's midline, a share of their sideways stance (Spore's
 *   `TrackWidthReduction`: the faster the gait the narrower the track, as a running animal's feet fall near one line)
 * @property {number} curl how far the toes curl down in the swing, radians at the peak (Spore's `ToeCurlMax`)
 */

/**
 * How far each of the body's six motions trails the feet that drive it, a share of the cycle (Spore's per-axis
 * `VerticalPhaseOffset`, `LateralPhaseOffset`, ...: each motion has its own phase against the step). A motion that
 * trails reads as weight carried through: the hips roll and twist a beat after the foot lands, not with it.
 * @typedef {object} GaitLag
 * @property {number} bob the hips' rise and fall
 * @property {number} sway the body's shift over the stance foot
 * @property {number} surge the body's run ahead and fall back (`surge`)
 * @property {number} nod a one-group body's pitch (`nod`)
 * @property {number} roll the hips' roll
 * @property {number} twist the hips' turn about the vertical
 */

/** @typedef {"lateral" | "diagonal" | "together" | "gallop"} GaitPattern */

/**
 * Which gaits a body has, from its legs, as Spore authored gait parameters per foot count (Hecker et al. 2008, "Gait
 * styles"): one foot only hops; four legs in a front and a back pair at one cadence walk, trot and gallop; any other
 * body walks, trots (a biped jogs) and runs.
 * @typedef {"lone" | "quad" | "any"} GaitPlan
 */

/** A walk: feet lift clearly and land ahead, hips vault over each stance leg, the body sways over it. */
export const WALK = /** @type {GaitStyle} */ ({
  name: "walk",
  pattern: "lateral",
  duty: 0.62,
  dutyMany: 0.08,
  lift: 0.2,
  bob: 0.055,
  bobKind: "vault",
  sway: 0.07,
  roll: 0.09,
  twist: 0.16,
  lean: 0.03,
  heelStrike: 0.3,
  toeOff: 0.75,
  arms: 0.9,
  air: 0,
  crouch: 0,
  tuck: 0,
  flex: 0,
  pitch: 0,
  surge: 0.03,
  nod: 0.035,
  lag: { bob: 0, sway: 0.04, surge: 0, nod: 0.04, roll: 0.06, twist: 0.08 },
  splay: 0.3,
  track: 0,
  curl: 0.5,
});

/** A trot (a jog on two legs): diagonal pairs, a springy bounce, longer and higher steps. */
export const TROT = /** @type {GaitStyle} */ ({
  name: "trot",
  pattern: "diagonal",
  duty: 0.44,
  dutyMany: 0.04,
  lift: 0.26,
  bob: 0.075,
  bobKind: "spring",
  sway: 0.025,
  roll: 0.06,
  twist: 0.12,
  lean: 0.09,
  heelStrike: 0.2,
  toeOff: 0.9,
  arms: 1,
  air: 0,
  crouch: 0,
  tuck: 0,
  flex: 0,
  pitch: 0,
  surge: 0.02,
  nod: 0.045,
  lag: { bob: 0.02, sway: 0.03, surge: 0, nod: 0.04, roll: 0.05, twist: 0.06 },
  splay: 0.22,
  track: 0.15,
  curl: 0.6,
});

/**
 * A run: short contact and a real flight phase between steps, the body leaning into it. Ballistic, like the hop: the
 * hips fly between steps and sink as each foot takes the landing, so they are never high while a foot is planted far
 * ahead or behind (a spring bob put them there, and straight legs could not reach).
 */
export const RUN = /** @type {GaitStyle} */ ({
  name: "run",
  pattern: "diagonal",
  duty: 0.32,
  dutyMany: 0.04,
  lift: 0.3,
  bob: 0,
  bobKind: "ballistic",
  sway: 0.015,
  roll: 0.05,
  twist: 0.1,
  lean: 0.16,
  heelStrike: 0.15,
  toeOff: 1,
  arms: 1,
  air: 0.1,
  crouch: 0.1,
  tuck: 0.3,
  flex: 0,
  pitch: 0,
  surge: 0.015,
  nod: 0.04,
  lag: { bob: 0, sway: 0.03, surge: 0, nod: 0.03, roll: 0.04, twist: 0.05 },
  splay: 0.15,
  track: 0.28,
  curl: 0.7,
});

/**
 * A hop, the gait of a body on one leg (Spore's monopods hop at every speed): the foot pushes off, the whole body
 * flies an arc with the leg tucked under it, and lands into a crouch that loads the next push. Short contact, so a
 * hop strides far on a leg that could only patter at a walk.
 */
export const HOP = /** @type {GaitStyle} */ ({
  name: "hop",
  pattern: "together",
  duty: 0.36,
  dutyMany: 0,
  lift: 0.1,
  bob: 0,
  bobKind: "ballistic",
  sway: 0,
  roll: 0.04,
  twist: 0.05,
  lean: 0.05,
  heelStrike: 0.25,
  toeOff: 1,
  arms: 0.5,
  air: 0.34,
  crouch: 0.2,
  tuck: 0.8,
  flex: 0,
  pitch: 0.15,
  surge: 0,
  nod: 0,
  lag: { bob: 0, sway: 0, surge: 0, nod: 0, roll: 0.04, twist: 0.04 },
  splay: 0,
  track: 0,
  curl: 0.6,
});

/**
 * A gallop, a four-legged body's fastest gait (a rotary gallop, as Spore's quadrupeds sprint): the hind pair lands a
 * beat apart and drives, the fore pair lands half a cycle later; between them the body is in the air twice, once
 * gathered with its spine arched and its hind feet reaching under it, once stretched out. Short contact makes long
 * strides.
 */
export const GALLOP = /** @type {GaitStyle} */ ({
  name: "gallop",
  pattern: "gallop",
  duty: 0.28,
  dutyMany: 0.02,
  lift: 0.3,
  bob: 0,
  bobKind: "ballistic",
  sway: 0.01,
  roll: 0.04,
  twist: 0.05,
  lean: 0.1,
  heelStrike: 0.15,
  toeOff: 1,
  arms: 1,
  air: 0.16,
  crouch: 0.12,
  tuck: 0.45,
  flex: 0.14,
  pitch: 0,
  surge: 0.01,
  nod: 0,
  lag: { bob: 0, sway: 0.03, surge: 0, nod: 0, roll: 0.04, twist: 0.04 },
  splay: 0.1,
  track: 0.12,
  curl: 0.6,
});

/** Every style, in the order of a stride's weights. */
export const STYLES = [WALK, TROT, RUN, HOP, GALLOP];

/** Where a gallop's fore pair lands after its hind pair, a share of the cycle. */
export const GALLOP_LEAD = 0.42;
/** How far apart the two feet of a galloping pair land, a share of the cycle (the left foot leads). */
export const GALLOP_PAIR = 0.08;

/**
 * How much of each style plays at a gait speed, for a body's plan: one foot hops whatever the speed; otherwise a walk
 * below a Froude number of about 0.4, a trot from there, and the plan's fastest gait (a gallop on four legs, else a
 * run) above about 1.6, with soft bands between. The stride raises the gait speed when the legs cannot keep up with a
 * slower gait (`Stride.advance`), as animals change gait when one runs out.
 * @param {number} froude
 * @param {GaitPlan} [plan]
 * @returns {number[]} a weight for each of `STYLES`, summing to one
 */
export function styleWeights(froude, plan = "any") {
  if (plan === "lone") return [0, 0, 0, 1, 0];
  const toTrot = smoothstep(0.32, 0.62, froude);
  const toFast = smoothstep(1.3, 2.2, froude);
  const fast = toTrot * toFast;
  return [1 - toTrot, toTrot * (1 - toFast), plan === "quad" ? 0 : fast, 0, plan === "quad" ? fast : 0];
}

/**
 * Blend a numeric field of the styles by weight.
 * @param {ArrayLike<number>} w a weight for each of `STYLES`
 * @param {(s: GaitStyle) => number} pick
 */
export function blend(w, pick) {
  let sum = 0;
  for (let i = 0; i < STYLES.length; i++) if (w[i]) sum += w[i] * pick(STYLES[i]);
  return sum;
}

/**
 * Blend a field of the ballistic styles alone, by their share of the weights (0 when none plays).
 * @param {ArrayLike<number>} w
 * @param {(s: GaitStyle) => number} pick
 */
export function blendBallistic(w, pick) {
  let sum = 0;
  let total = 0;
  for (let i = 0; i < STYLES.length; i++) {
    if (STYLES[i].bobKind !== "ballistic" || !w[i]) continue;
    sum += w[i] * pick(STYLES[i]);
    total += w[i];
  }
  return total > 1e-9 ? sum / total : 0;
}

/** @param {ArrayLike<number>} w how much of the weight is on ballistic styles (a hop or a gallop) */
export function ballisticShare(w) {
  let total = 0;
  for (let i = 0; i < STYLES.length; i++) if (STYLES[i].bobKind === "ballistic") total += w[i];
  return total;
}

// ---- Curves over a swing (t from lift-off at 0 to touch-down at 1) ----------------------------------------

/**
 * A foot's height through its swing, a share of the style's lift: it peels up fast, peaks early (about
 * 40%), and comes down more slowly to set the foot on the ground rather than drop it.
 */
export const SWING_LIFT = keyed([
  [0, 0],
  [0.12, 0.45],
  [0.38, 1],
  [0.7, 0.72],
  [0.9, 0.22],
  [1, 0],
]);

/**
 * A foot's progress from where it lifted to where it lands: it hangs back while it peels off the ground,
 * swings through quickly, reaches a little past its landing and settles back onto it.
 */
export const SWING_REACH = keyed([
  [0, 0],
  [0.15, 0.04],
  [0.5, 0.55],
  [0.82, 1.04],
  [1, 1],
]);

/**
 * The sole's roll through a swing, from the toe-off roll (1) to the heel-strike roll (-1): toes trail down
 * as the foot leaves, the foot flattens as it swings, and the toes come up just before it lands.
 */
export const SWING_ROLL = keyed([
  [0, 1],
  [0.25, 0.55],
  [0.6, 0],
  [0.85, -0.85],
  [1, -1],
]);

/**
 * The sole's roll through a stance (s from touch-down at 0 to lift-off at 1), from heel strike (-1) to
 * flat (0) to toe-off (1): it slaps flat quickly, stays flat, then the heel peels up before it leaves.
 */
export const STANCE_ROLL = keyed([
  [0, -1],
  [0.12, 0],
  [0.55, 0],
  [0.85, 0.45],
  [1, 1],
]);

/**
 * The toe curl an authored foot's full `toeCurl` port stands for, radians: the stride's curl in radians is passed to the
 * port as a share of it, so the curliest style (a run) curls a part's toes as far as the part was built to.
 */
export const CURL_FULL = 0.7;

/**
 * How far the toes curl through a swing, a share of the style's `curl`: they curl as the foot peels off the ground,
 * most at the top of the swing, and open out again before the foot lands (Spore's `ToeCurlBegin` .. `ToeCurlEnd`).
 */
export const SWING_CURL = keyed([
  [0, 0],
  [0.2, 0.75],
  [0.45, 1],
  [0.8, 0.15],
  [0.9, 0],
  [1, 0],
]);

/**
 * How much a foot carries the body through its stance (0 .. 1): nothing at touch-down and lift-off, all
 * of it in mid-stance. The hips ride on this: up for a walk's vault, down for a run's spring.
 * @param {number} s 0 .. 1 through the stance
 */
export function support(s) {
  return s <= 0 || s >= 1 ? 0 : Math.sin(Math.PI * s);
}
