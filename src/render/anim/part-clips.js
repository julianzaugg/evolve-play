// @ts-check
// The authored parts' own motions: what a foot, a hand, a mouth, an eye or a tentacle does by itself, through its ports
// (docs/design/rigblocks.md, "Ports"), with the body held still. Spore's creature turned to a part the player had just
// added and tried it out (flexed the new hand, worked the new jaw); these are those reactions (`try`), and the small
// fidgets a part makes now and then at rest (`fidget`), so a creature in the editor is never a statue.
//
// Data in the generalised form: per part family, port curves as keys over normalised time and a duration in seconds;
// a port a part does not declare does nothing on it. A negative value turns a port the other way (toes lifting where
// `toeCurl` presses them down). Render-side, pure.

import { keyed } from "../body-rig/curves.js";

/**
 * @typedef {object} PartClip
 * @property {string} name
 * @property {number} duration seconds
 * @property {Readonly<Record<string, (t: number) => number>>} ports port curves over t in [0, 1]
 */

/**
 * @param {string} name
 * @param {number} duration
 * @param {Record<string, [number, number][]>} ports keys per port; every curve should start and end at 0, so a clip
 *   starts and ends at the part's rest
 * @returns {Readonly<PartClip>}
 */
function partClip(name, duration, ports) {
  /** @type {Record<string, (t: number) => number>} */
  const curves = {};
  for (const [p, k] of Object.entries(ports)) {
    if (k[0][0] !== 0 || k[k.length - 1][0] !== 1) throw new Error(`part clip ${name}: port ${p} must be keyed from 0 to 1`);
    if (k[0][1] !== 0 || k[k.length - 1][1] !== 0) throw new Error(`part clip ${name}: port ${p} must start and end at rest`);
    curves[p] = keyed(k);
  }
  return Object.freeze({ name, duration, ports: Object.freeze(curves) });
}

/**
 * Per part family: `try`, played when the part has just been put on (or moved), and `fidgets`, chosen from at random
 * while the creature rests. A family with no fidgets keeps still between reactions.
 * @type {Readonly<Record<string, { try: Readonly<PartClip>, fidgets: Readonly<PartClip>[] }>>}
 */
export const PART_CLIPS = Object.freeze({
  foot: {
    // The new foot is tried: the toes spread and lift, press down, spread and lift again, and settle.
    try: partClip("foot.try", 1.5, {
      spread: [[0, 0], [0.18, 1], [0.42, 0.1], [0.62, 0.9], [0.85, 0.15], [1, 0]],
      toeCurl: [[0, 0], [0.16, -0.7], [0.36, 0.25], [0.56, -0.6], [0.76, 0.2], [1, 0]],
    }),
    fidgets: [
      partClip("foot.tap", 0.7, { toeCurl: [[0, 0], [0.3, -0.45], [0.55, 0.2], [1, 0]] }),
      partClip("foot.splay", 1.1, { spread: [[0, 0], [0.35, 0.7], [0.65, 0.6], [1, 0]] }),
    ],
  },
  hand: {
    // The new hand is looked over: it closes and opens twice, spreads its fingers, then points.
    try: partClip("hand.try", 1.9, {
      grip: [[0, 0], [0.12, 0.95], [0.24, 0.05], [0.36, 0.9], [0.48, 0], [1, 0]],
      spread: [[0, 0], [0.5, 0], [0.58, 1], [0.66, 0.9], [0.72, 0], [1, 0]],
      point: [[0, 0], [0.72, 0], [0.8, 1], [0.92, 1], [1, 0]],
    }),
    fidgets: [
      partClip("hand.flex", 0.9, { grip: [[0, 0], [0.4, 0.45], [0.6, 0.4], [1, 0]] }),
      partClip("hand.drum", 1.1, { spread: [[0, 0], [0.25, 0.6], [0.5, 0], [0.75, 0.5], [1, 0]] }),
    ],
  },
  mouth: {
    // The new mouth is worked: three chomps under a snarl.
    try: partClip("mouth.try", 1.4, {
      open: [[0, 0], [0.12, 1], [0.24, 0], [0.4, 0.85], [0.52, 0], [0.68, 0.9], [0.8, 0], [1, 0]],
      snarl: [[0, 0], [0.1, 1], [0.82, 1], [1, 0]],
    }),
    fidgets: [
      partClip("mouth.gape", 1.6, { open: [[0, 0], [0.4, 0.55], [0.6, 0.5], [1, 0]] }),
      partClip("mouth.champ", 0.8, { open: [[0, 0], [0.25, 0.35], [0.5, 0], [0.75, 0.3], [1, 0]] }),
      partClip("mouth.lip", 1.2, { snarl: [[0, 0], [0.3, 0.7], [0.7, 0.6], [1, 0]] }),
    ],
  },
  eye: {
    // A new eye blinks twice and narrows, as if trying itself out. Blinks at rest come from the gaze, not from here.
    try: partClip("eye.try", 1.1, {
      blink: [[0, 0], [0.08, 1], [0.18, 0], [0.3, 1], [0.4, 0], [1, 0]],
      squint: [[0, 0], [0.45, 0], [0.6, 1], [0.85, 1], [1, 0]],
    }),
    fidgets: [],
  },
  tentacle: {
    // A new tentacle coils, uncoils the other way, and sweeps.
    try: partClip("tentacle.try", 2.2, {
      curl: [[0, 0], [0.25, 1], [0.55, -0.6], [0.8, 0.3], [1, 0]],
      sweep: [[0, 0], [0.2, 0.7], [0.45, -0.7], [0.7, 0.5], [1, 0]],
    }),
    fidgets: [
      partClip("tentacle.coil", 2.4, { curl: [[0, 0], [0.4, 0.5], [0.7, 0.3], [1, 0]] }),
      partClip("tentacle.sway", 2.6, { sweep: [[0, 0], [0.3, 0.45], [0.7, -0.4], [1, 0]] }),
    ],
  },
});
