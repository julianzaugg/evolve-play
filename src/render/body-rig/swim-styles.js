// @ts-check
// Swimming strokes as data, in the same generalised form as the gait styles (`gait-styles.js`): written once, for no
// particular body, as looped curves over a cycle that starts with the power stroke. A stroke poses a limb by six numbers
// that mean the same thing on any limb, so any limb can play any stroke and none is ever asked for more than its reach:
//
// - `swing`   where the limb's end points, radians about the hip: 0 straight out along the limb's own way (down for a
//             dog's leg, out for a lizard's), positive forward, negative back along the body;
// - `reach`   how far its end is from the hip, as a share of the limb's length (folded in small, stretched near 1);
// - `spread`  radians further out from the body than the limb stands at rest;
// - `flex`    the foot or hand against the shin or forearm, radians: positive toes ahead (bent up), negative toes trailing;
// - `feather` 0 the blade broadside to the way it sweeps (it catches the water), 1 edge on (it slips through);
// - `close`   how far toes curl and fingers close: spread flat to push, loosely shut to come back.
//
// The shape every stroke shares is what makes it drive: long and broadside on the way back, short and slim on the way
// forward, with the change made at either end where the limb is slowest. `push` is the thrust that goes with it, 0 to 1,
// which the body's surge, pitch, roll and bob are taken from.
//
// Render-side, pure.

import { looped } from "./curves.js";

/** @typedef {(t: number) => number} Curve */

/**
 * @typedef {object} Stroke
 * @property {Curve} swing
 * @property {Curve} reach
 * @property {Curve} spread
 * @property {Curve} flex
 * @property {Curve} feather
 * @property {Curve} close
 * @property {Curve} push thrust, 0 .. 1
 * @property {number} power the share of the cycle the power stroke takes (it starts at 0)
 */

/** The numbers a limb is posed by, in this order wherever they are kept as an array. */
export const POSE_KEYS = /** @type {const} */ (["swing", "reach", "spread", "flex", "feather", "close"]);

/** A smooth push over the first `power` of the cycle, nothing after. @param {number} power @returns {Curve} */
const pushOver = (power) => (t) => {
  const p = t - Math.floor(t);
  return p < power ? Math.sin((Math.PI * p) / power) ** 2 : 0;
};

/**
 * The paddle: a dog's stroke, under the body. The leg reaches ahead, sweeps down and back nearly straight with the
 * sole of the paw turned back against the water, then folds up under the body with the paw trailing and comes forward again.
 * @type {Stroke}
 */
export const PADDLE = {
  swing: looped([[0, 0.6], [0.12, 0.34], [0.27, -0.28], [0.4, -0.76], [0.5, -0.82], [0.68, -0.28], [0.85, 0.38], [0.94, 0.59]]),
  reach: looped([[0, 0.9], [0.12, 0.94], [0.28, 0.94], [0.42, 0.84], [0.56, 0.66], [0.72, 0.6], [0.88, 0.76]]),
  spread: looped([[0, 0.02], [0.25, 0.1], [0.5, 0.08], [0.75, -0.02]]),
  flex: looped([[0, 0.45], [0.14, 0.3], [0.3, 0.22], [0.42, 0], [0.55, -0.55], [0.72, -0.6], [0.88, 0.1]]),
  feather: looped([[0, 0]]),
  close: looped([[0, 0.05], [0.2, 0], [0.38, 0.05], [0.55, 0.7], [0.75, 0.75], [0.92, 0.15]]),
  push: pushOver(0.42),
  power: 0.42,
};

/**
 * The oar: a sprawled leg's stroke, out to the side (a turtle, a water beetle). The limb sweeps back level and straight
 * with its blade upright, then lifts and comes forward half folded with the blade flat.
 * @type {Stroke}
 */
export const ROW = {
  swing: looped([[0, 0.75], [0.12, 0.42], [0.27, -0.25], [0.4, -0.8], [0.5, -0.85], [0.68, -0.25], [0.86, 0.5], [0.95, 0.74]]),
  reach: looped([[0, 0.88], [0.14, 0.94], [0.32, 0.95], [0.45, 0.85], [0.6, 0.66], [0.76, 0.64], [0.92, 0.8]]),
  spread: looped([[0, 0.12], [0.14, -0.1], [0.32, -0.16], [0.5, 0.08], [0.66, 0.32], [0.84, 0.34]]),
  flex: looped([[0, 0.25], [0.2, 0.35], [0.38, 0.05], [0.55, -0.45], [0.75, -0.4], [0.92, 0.05]]),
  feather: looped([[0, 0.2], [0.1, 0], [0.34, 0], [0.5, 0.75], [0.62, 1], [0.8, 1], [0.92, 0.7]]),
  close: looped([[0, 0.05], [0.2, 0], [0.4, 0.1], [0.6, 0.6], [0.8, 0.6], [0.94, 0.15]]),
  push: pushOver(0.42),
  power: 0.42,
};

/**
 * The frog kick: both legs draw up with the knees out, whip back and together, and trail straight through the glide.
 * @type {Stroke}
 */
export const KICK = {
  swing: looped([[0, -0.4], [0.1, -0.72], [0.22, -1.2], [0.32, -1.36], [0.55, -1.34], [0.72, -1.05], [0.9, -0.5]]),
  reach: looped([[0, 0.5], [0.1, 0.72], [0.22, 0.95], [0.34, 0.96], [0.56, 0.94], [0.74, 0.68], [0.9, 0.5]]),
  spread: looped([[0, 0.72], [0.1, 0.78], [0.22, 0.42], [0.34, 0.02], [0.56, 0], [0.74, 0.3], [0.9, 0.62]]),
  flex: looped([[0, 1.05], [0.1, 0.8], [0.24, 0.05], [0.36, -0.25], [0.56, -0.2], [0.76, 0.35], [0.9, 0.95]]),
  feather: looped([[0, 0]]),
  close: looped([[0, 0], [0.2, 0], [0.38, 0.5], [0.6, 0.5], [0.85, 0.15]]),
  push: pushOver(0.3),
  power: 0.3,
};

/**
 * The breaststroke pull: the arms reach ahead through the glide, sweep out and back with the palms pushing, tuck in under
 * the chest and shoot forward again.
 * @type {Stroke}
 */
export const PULL = {
  swing: looped([[0, 1.1], [0.12, 0.78], [0.25, 0.1], [0.35, -0.3], [0.45, -0.05], [0.58, 0.68], [0.7, 1.08], [0.85, 1.15]]),
  reach: looped([[0, 0.94], [0.12, 0.93], [0.25, 0.88], [0.36, 0.6], [0.46, 0.5], [0.58, 0.68], [0.72, 0.94], [0.86, 0.95]]),
  spread: looped([[0, 0.15], [0.12, 0.68], [0.24, 0.92], [0.35, 0.45], [0.46, 0.1], [0.6, 0.06], [0.8, 0.12]]),
  flex: looped([[0, 0.05], [0.14, 0.45], [0.28, 0.4], [0.4, -0.15], [0.55, -0.1], [0.75, 0]]),
  feather: looped([[0, 0.35], [0.1, 0], [0.3, 0], [0.42, 0.7], [0.6, 0.6], [0.8, 0.5]]),
  close: looped([[0, 0.12], [0.12, 0], [0.3, 0], [0.45, 0.45], [0.62, 0.3], [0.8, 0.12]]),
  push: pushOver(0.36),
  power: 0.36,
};

/** Treading water with a leg: an easy pedal under the body. @type {Stroke} */
export const TREAD_LEG = {
  swing: looped([[0, 0.42], [0.25, -0.02], [0.5, -0.36], [0.75, 0.08]]),
  reach: looped([[0, 0.72], [0.22, 0.88], [0.45, 0.8], [0.7, 0.6]]),
  spread: looped([[0, 0.1], [0.3, 0.18], [0.6, 0.14], [0.8, 0.06]]),
  flex: looped([[0, 0.45], [0.25, 0.35], [0.5, 0], [0.75, -0.3]]),
  feather: looped([[0, 0]]),
  close: looped([[0, 0.1], [0.25, 0], [0.55, 0.45], [0.8, 0.45]]),
  push: pushOver(0.5),
  power: 0.5,
};

/**
 * Treading water with an arm: a scull, the palm sweeping out and in ahead of the chest and tilting over at either end so
 * both ways press down.
 * @type {Stroke}
 */
export const TREAD_ARM = {
  swing: looped([[0, 0.5], [0.25, 0.42], [0.5, 0.34], [0.75, 0.46]]),
  reach: looped([[0, 0.74], [0.25, 0.82], [0.5, 0.86], [0.75, 0.78]]),
  spread: looped([[0, 0.22], [0.25, 0.62], [0.5, 0.98], [0.75, 0.6]]),
  flex: looped([[0, 0.3], [0.25, 0.55], [0.5, 0.3], [0.75, 0.55]]),
  feather: looped([[0, 0.35], [0.25, 0.7], [0.5, 0.35], [0.75, 0.05]]),
  close: looped([[0, 0.1]]),
  push: pushOver(0.5),
  power: 0.5,
};

/**
 * @typedef {object} Held a pose held, not stroked, in the same numbers
 * @property {number} swing
 * @property {number} reach
 * @property {number} spread
 * @property {number} flex
 * @property {number} feather
 * @property {number} close
 */

/** Coasting: legs trail behind, slim; arms reach ahead. @type {Record<"front" | "hind" | "arm", Held>} */
export const GLIDE = {
  front: { swing: -0.82, reach: 0.72, spread: -0.02, flex: -0.45, feather: 0, close: 0.45 },
  hind: { swing: -1.1, reach: 0.9, spread: 0, flex: -0.35, feather: 0, close: 0.45 },
  arm: { swing: 1.1, reach: 0.93, spread: 0.12, flex: 0, feather: 0.5, close: 0.15 },
};

/** Limbs a tail or a wave leaves idle at speed: laid back along the body, out of the flow (a crocodile's). @type {Held} */
export const TUCK = { swing: -1.25, reach: 0.86, spread: 0.02, flex: -0.4, feather: 0, close: 0.6 };

/**
 * A pectoral fin's row (labriform swimmers): the fin's angle back from straight out (`back`, radians), how far it is
 * raised, and how far its blade is turned to catch the water (`catch`, 1 broadside). Back broadside, forward edge on.
 */
export const FIN_ROW = {
  back: looped([[0, -0.5], [0.1, -0.35], [0.25, 0.4], [0.38, 0.95], [0.5, 1], [0.7, 0.35], [0.88, -0.35]]),
  raise: looped([[0, 0.22], [0.2, -0.05], [0.4, -0.2], [0.6, 0.1], [0.8, 0.3]]),
  catch: looped([[0, 0.55], [0.1, 1], [0.32, 1], [0.46, 0.4], [0.6, 0], [0.85, 0]]),
  push: pushOver(0.4),
};
