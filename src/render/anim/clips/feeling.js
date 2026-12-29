// @ts-check
// What a body feels, acted out large enough to be read from far off (docs/design/animation-clips.md, "Feelings"): every one
// winds up, holds a pose anybody would know by its outline, goes a little past it and settles, with the whole body in it.
// Each binds to any body: one without free arms does it with its trunk, head and tail.

import { clip, eyes, flat, hands, head, keys, mouth, pulse, tail, trunk, wave, whole } from "../clip.js";

/** Joy: down, and twice up into the air with the arms thrown high. */
export const CHEER = clip({
  name: "feel.cheer",
  duration: 1.9,
  blend: { in: 0.1, out: 0.3 },
  channels: [
    whole({
      hop: keys([0, 0], [0.16, 0], [0.3, 0.42], [0.44, 0], [0.54, 0], [0.68, 0.34], [0.82, 0], [1, 0]),
      stretch: keys([0, 0], [0.13, -0.26], [0.21, 0.24], [0.3, 0.06], [0.4, 0.14], [0.47, -0.24], [0.6, 0.2], [0.68, 0.05], [0.79, 0.12], [0.86, -0.2], [0.94, 0.05], [1, 0]),
    }),
    trunk({ bow: keys([0, 0], [0.12, 0.3], [0.24, -0.35], [0.44, 0.1], [0.62, -0.32], [0.85, 0.08], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.12, 0.35], [0.26, -0.5], [0.45, -0.1], [0.64, -0.5], [0.85, 0], [1, 0]) }),
    hands("both", [[0, 0.3, 0.2, -0.6], [0.13, -0.2, 0.4, -0.75], [0.26, 0.15, 0.4, 0.9], [0.44, 0.35, 0.5, 0.35], [0.62, 0.1, 0.4, 0.92], [0.86, 0.3, 0.4, 0.1], [1, 0.3, 0.3, -0.5]], { grip: flat(0.1), weight: keys([0, 0], [0.1, 1], [0.86, 1], [1, 0]) }),
    mouth({ open: keys([0, 0], [0.2, 1], [0.75, 0.9], [1, 0]) }),
    tail({ pitch: keys([0, 0], [0.25, -0.7], [0.75, -0.6], [1, 0]), yaw: keys([0, 0], [0.2, 0.4], [0.4, -0.4], [0.6, 0.4], [0.8, -0.4], [1, 0]) }),
  ],
  events: [{ t: 0.2, name: "call.voice" }],
});

/** Laughing: the head thrown back and the whole body shaking, then doubled up, slapping its knees. */
export const LAUGH = clip({
  name: "feel.laugh",
  duration: 2.6,
  blend: { in: 0.15, out: 0.35 },
  channels: [
    whole({ stretch: keys([0, 0], [0.1, -0.1], [0.2, 0.12], [0.26, -0.02], [0.32, 0.1], [0.38, -0.04], [0.44, 0.08], [0.52, -0.16], [0.6, -0.04], [0.67, -0.17], [0.74, -0.05], [0.81, -0.15], [0.9, 0.03], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.08, 0.15], [0.2, -0.42], [0.44, -0.4], [0.56, 0.5], [0.82, 0.48], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.18, -0.7], [0.26, -0.55], [0.32, -0.75], [0.38, -0.55], [0.44, -0.7], [0.56, 0.2], [0.63, 0], [0.7, 0.2], [0.77, 0], [0.84, 0.15], [1, 0]) }),
    hands("both", [[0, 0.3, 0.1, -0.6], [0.2, 0.32, -0.2, -0.4], [0.5, 0.32, -0.2, -0.4], [0.57, 0.6, 0.15, -0.7], [0.64, 0.55, 0.2, -0.35], [0.71, 0.6, 0.15, -0.72], [0.78, 0.55, 0.2, -0.35], [0.85, 0.6, 0.15, -0.7], [1, 0.3, 0.2, -0.6]], { grip: flat(0.2), weight: keys([0, 0], [0.12, 1], [0.86, 1], [1, 0]) }),
    mouth({ open: keys([0, 0], [0.15, 1], [0.23, 0.4], [0.29, 1], [0.35, 0.4], [0.41, 1], [0.5, 0.5], [0.58, 0.95], [0.66, 0.4], [0.74, 0.9], [0.84, 0.4], [1, 0]) }),
    eyes({ squint: pulse(1, 0.15, 0.85, 1) }),
  ],
  events: [{ t: 0.15, name: "call.voice" }],
});

/** Pride: it draws itself up as tall as it goes, chest out, hands at its sides, and looks about it. */
export const PROUD = clip({
  name: "feel.proud",
  duration: 2.6,
  blend: { in: 0.2, out: 0.4 },
  channels: [
    whole({ stretch: keys([0, 0], [0.1, -0.12], [0.25, 0.17], [0.34, 0.12], [0.8, 0.12], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.1, 0.15], [0.26, -0.4], [0.8, -0.34], [1, 0]), up: keys([0, 0], [0.25, 0.04], [0.8, 0.04], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.1, 0.2], [0.26, -0.35], [0.8, -0.3], [1, 0]), yaw: keys([0, 0], [0.32, 0], [0.45, 0.6], [0.56, 0.55], [0.7, -0.6], [0.8, -0.5], [1, 0]) }),
    hands("both", [[0, 0.1, 0.4, -0.6], [0.25, -0.12, 0.62, -0.42], [0.8, -0.12, 0.62, -0.42], [1, 0.1, 0.4, -0.6]], { grip: flat(0.9), weight: pulse(1, 0.2, 0.82, 1) }),
    tail({ pitch: pulse(-0.6, 0.25, 0.8, 1) }),
    eyes({ squint: pulse(0.5, 0.3, 0.8, 1) }),
  ],
});

/** Wonder: it leans in, then back with its hands coming up, the head up to look, and gives a little jump. */
export const WONDER = clip({
  name: "feel.wonder",
  duration: 2.4,
  blend: { in: 0.15, out: 0.35 },
  channels: [
    whole({ hop: keys([0, 0], [0.62, 0], [0.7, 0.16], [0.78, 0], [1, 0]), stretch: keys([0, 0], [0.15, -0.08], [0.36, 0.14], [0.55, 0.12], [0.61, -0.18], [0.68, 0.16], [0.8, -0.16], [0.9, 0.03], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.15, 0.22], [0.36, -0.42], [0.56, -0.4], [0.62, 0], [0.72, -0.2], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.15, 0.2], [0.36, -0.6], [0.58, -0.6], [0.8, -0.2], [1, 0]), roll: keys([0, 0], [0.4, 0.25], [0.55, -0.2], [0.7, 0], [1, 0]) }),
    hands("both", [[0, 0.3, 0.1, -0.5], [0.15, 0.6, 0, -0.35], [0.36, 0.35, 0.7, 0.4], [0.58, 0.35, 0.75, 0.48], [0.7, 0.2, 0.4, 0.88], [0.85, 0.3, 0.4, 0], [1, 0.3, 0.2, -0.5]], { grip: flat(0), weight: pulse(1, 0.12, 0.86, 1) }),
    mouth({ open: keys([0, 0], [0.3, 0.85], [0.6, 0.8], [0.72, 1], [1, 0]) }),
  ],
});

/** Grief: bowed over, the face in the hands, rocking slowly from side to side. */
export const GRIEVE = clip({
  name: "feel.grieve",
  duration: 4,
  loop: true,
  blend: { in: 0.7, out: 0.6 },
  channels: [
    whole({ stretch: wave(0.035, 2, 0, -0.1), roll: wave(0.06, 1) }),
    trunk({ bow: wave(0.05, 2, 0, 0.34), roll: wave(0.09, 1), side: wave(0.03, 1) }),
    head({ pitch: wave(0.1, 2, 0.1, 0.75), yaw: wave(0.16, 1, 0.1) }),
    hands("both", [[0, 0.62, -0.18, 0.1], [0.25, 0.6, -0.18, 0.16], [0.5, 0.62, -0.18, 0.1], [0.75, 0.6, -0.18, 0.16], [1, 0.62, -0.18, 0.1]], { grip: flat(0.25) }),
    tail({ pitch: flat(0.5) }),
    eyes({ blink: keys([0, 1], [0.4, 1], [0.45, 0.45], [0.55, 0.45], [0.6, 1], [1, 1]) }),
  ],
});

/** Afraid: crouched as low as it goes, the arms over its head, trembling, with quick looks out from under them. */
export const COWER = clip({
  name: "feel.cower",
  duration: 2.4,
  loop: true,
  blend: { in: 0.15, out: 0.4 },
  channels: [
    whole({ stretch: wave(0.03, 8, 0, -0.2), roll: wave(0.02, 10) }),
    trunk({ bow: wave(0.03, 9, 0, 0.45), side: wave(0.006, 11), up: flat(-0.06), ahead: flat(-0.04) }),
    head({ pitch: flat(0.2), yaw: keys([0, 0.1], [0.12, 0.7], [0.32, 0.65], [0.42, -0.65], [0.7, -0.6], [0.82, 0.1], [1, 0.1]) }),
    hands("both", [[0, 0.42, 0.05, 0.62], [0.5, 0.45, 0.02, 0.58], [1, 0.42, 0.05, 0.62]], { grip: flat(0.35) }),
    tail({ pitch: flat(0.7) }),
    mouth({ open: wave(0.12, 6, 0, 0.3), snarl: flat(0.5) }),
  ],
});

/** A start: it jumps back with its arms and legs wide, and stays so, stiff, for a moment. */
export const STARTLE = clip({
  name: "feel.startle",
  duration: 1.1,
  blend: { in: 0.03, out: 0.3 },
  channels: [
    whole({ hop: keys([0, 0], [0.06, 0], [0.18, 0.26], [0.32, 0], [1, 0]), stretch: keys([0, 0], [0.06, -0.2], [0.16, 0.28], [0.34, -0.2], [0.44, 0.08], [0.7, 0.04], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.16, -0.5], [0.7, -0.38], [1, 0]), ahead: keys([0, 0], [0.2, -0.08], [0.7, -0.07], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.14, -0.4], [0.7, -0.15], [1, 0]) }),
    hands("both", [[0, 0.3, 0.3, -0.4], [0.15, 0.4, 0.85, 0.35], [0.7, 0.45, 0.75, 0.25], [1, 0.3, 0.3, -0.4]], { grip: flat(0), weight: pulse(1, 0.1, 0.72, 1) }),
    mouth({ open: keys([0, 0], [0.12, 1], [0.7, 0.7], [1, 0]) }),
    tail({ pitch: pulse(-0.8, 0.15, 0.7, 1) }),
  ],
});

/** Anger: leaning in with its teeth bared, it stamps and shakes its fists. */
export const RAGE = clip({
  name: "feel.rage",
  duration: 2.3,
  blend: { in: 0.1, out: 0.3 },
  channels: [
    whole({ hop: keys([0, 0], [0.16, 0], [0.22, 0.1], [0.29, 0], [0.38, 0], [0.44, 0.1], [0.51, 0], [0.6, 0], [0.66, 0.1], [0.73, 0], [1, 0]), stretch: keys([0, 0], [0.12, 0.16], [0.21, 0.1], [0.31, -0.2], [0.43, 0.1], [0.53, -0.2], [0.65, 0.1], [0.75, -0.2], [0.85, 0.06], [1, 0]), roll: keys([0, 0], [0.22, 0.14], [0.44, -0.14], [0.66, 0.14], [0.85, 0], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.12, -0.3], [0.3, 0.3], [0.42, 0.12], [0.52, 0.32], [0.64, 0.12], [0.74, 0.32], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.12, -0.5], [0.3, 0], [0.8, 0], [1, 0]), yaw: keys([0, 0], [0.3, 0.25], [0.4, -0.25], [0.5, 0.25], [0.6, -0.25], [0.7, 0.2], [0.85, 0], [1, 0]) }),
    hands("both", [[0, 0.3, 0.3, -0.4], [0.12, 0.05, 0.6, 0.72], [0.29, 0.62, 0.3, -0.1], [0.42, 0.1, 0.55, 0.72], [0.51, 0.62, 0.3, -0.1], [0.64, 0.1, 0.55, 0.72], [0.73, 0.62, 0.3, -0.1], [1, 0.3, 0.3, -0.4]], { grip: flat(1), weight: pulse(1, 0.08, 0.8, 1) }),
    mouth({ open: keys([0, 0], [0.12, 0.8], [0.8, 0.7], [1, 0]), snarl: pulse(1, 0.08, 0.85, 1) }),
    eyes({ squint: pulse(0.7, 0.1, 0.8, 1) }),
    tail({ yaw: wave(0.5, 3) }),
    { select: { cap: "display" }, ports: { raise: pulse(1, 0.1, 0.85, 1) } },
  ],
  events: [{ t: 0.15, name: "display.hiss" }],
});

/** Cold: hugging itself, hunched, shivering, now and then a stamp. */
export const SHIVER = clip({
  name: "feel.shiver",
  duration: 2.8,
  loop: true,
  blend: { in: 0.4, out: 0.4 },
  channels: [
    whole({ stretch: wave(0.015, 14, 0, -0.1), roll: wave(0.022, 16), hop: keys([0, 0], [0.7, 0], [0.75, 0.05], [0.8, 0], [0.85, 0.05], [0.9, 0], [1, 0]) }),
    trunk({ bow: wave(0.015, 15, 0, 0.13), side: wave(0.007, 17) }),
    head({ pitch: flat(0.3), yaw: wave(0.07, 14) }),
    hands("both", [[0, 0.36, -0.42, -0.22], [0.25, 0.34, -0.42, -0.08], [0.5, 0.36, -0.42, -0.22], [0.75, 0.34, -0.42, -0.08], [1, 0.36, -0.42, -0.22]], { grip: flat(0.5) }),
    eyes({ squint: flat(0.8) }),
    mouth({ open: wave(0.08, 14, 0, 0.1) }),
    tail({ pitch: flat(0.5) }),
  ],
});

/** Hungry: sagging, its hands on its belly, the head hanging. */
export const HUNGER = clip({
  name: "feel.hunger",
  duration: 3.8,
  loop: true,
  blend: { in: 0.6, out: 0.5 },
  channels: [
    whole({ stretch: wave(0.03, 1, 0, -0.08), roll: wave(0.05, 1, 0.2) }),
    trunk({ bow: wave(0.05, 1, 0, 0.17), side: wave(0.03, 1), roll: wave(0.05, 1) }),
    head({ pitch: wave(0.12, 1, 0.3, 0.45), roll: wave(0.15, 1) }),
    hands("both", [[0, 0.4, -0.28, -0.5], [0.25, 0.44, -0.18, -0.42], [0.5, 0.4, -0.28, -0.36], [0.75, 0.36, -0.36, -0.44], [1, 0.4, -0.28, -0.5]], { grip: flat(0.3) }),
    mouth({ open: wave(0.1, 1, 0, 0.18) }),
    eyes({ blink: flat(0.4) }),
    tail({ pitch: flat(0.45) }),
  ],
});

/** Hurt or worn out: it drags itself along, bent to one side, holding it. */
export const LIMP = clip({
  name: "feel.limp",
  duration: 1.7,
  loop: true,
  blend: { in: 0.4, out: 0.4 },
  channels: [
    whole({ roll: keys([0, 0.04], [0.3, 0.17], [0.55, 0.03], [1, 0.04]), stretch: keys([0, -0.02], [0.3, -0.12], [0.55, 0], [1, -0.02]) }),
    trunk({ bow: flat(0.1), roll: flat(0.22) }),
    head({ pitch: keys([0, 0.3], [0.3, 0.55], [0.6, 0.25], [1, 0.3]), roll: flat(0.2) }),
    hands("right", [[0, 0.3, -0.25, -0.42], [1, 0.3, -0.25, -0.42]], { grip: flat(0.4) }),
    eyes({ squint: flat(0.8) }),
    tail({ pitch: flat(0.45) }),
  ],
});

/** A greeting: up on its toes, one arm waving high. */
export const GREET = clip({
  name: "feel.greet",
  duration: 2,
  blend: { in: 0.12, out: 0.3 },
  channels: [
    whole({ hop: keys([0, 0], [0.12, 0], [0.2, 0.1], [0.3, 0], [1, 0]), stretch: keys([0, 0], [0.1, -0.14], [0.2, 0.16], [0.32, -0.08], [0.42, 0.06], [0.8, 0.04], [1, 0]), roll: keys([0, 0], [0.3, -0.05], [0.42, 0.07], [0.54, -0.05], [0.66, 0.07], [0.78, -0.03], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.1, 0.12], [0.25, -0.15], [0.8, -0.12], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.1, 0.2], [0.25, -0.2], [0.5, 0.05], [0.7, -0.2], [1, 0]), roll: keys([0, 0], [0.3, 0.3], [0.5, -0.1], [0.7, 0.3], [1, 0]) }),
    { select: { cap: "head" }, space: "look", weight: pulse(0.8, 0.2, 0.8, 1) },
    hands("right", [[0, 0.3, 0.2, -0.5], [0.22, 0.15, 0.35, 0.9], [0.34, 0.15, 0.68, 0.7], [0.46, 0.15, 0.08, 0.95], [0.58, 0.15, 0.68, 0.7], [0.7, 0.15, 0.08, 0.95], [0.8, 0.15, 0.5, 0.8], [1, 0.3, 0.2, -0.5]], { grip: flat(0), weight: pulse(1, 0.12, 0.84, 1) }),
    mouth({ open: keys([0, 0], [0.2, 0.7], [0.45, 0.2], [0.6, 0.7], [0.85, 0.1], [1, 0]) }),
    tail({ pitch: pulse(-0.5, 0.2, 0.8, 1), yaw: wave(0.45, 3) }),
  ],
  events: [{ t: 0.2, name: "call.voice" }],
});

/** Thanks, or homage: a deep bow with the arms spread. */
export const BOW = clip({
  name: "feel.bow",
  duration: 2.2,
  legs: "planted",
  blend: { in: 0.15, out: 0.35 },
  channels: [
    whole({ stretch: keys([0, 0], [0.14, 0.12], [0.34, -0.1], [0.65, -0.08], [0.85, 0.05], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.12, -0.2], [0.34, 0.66], [0.65, 0.64], [0.88, -0.08], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.12, -0.25], [0.36, 0.55], [0.65, 0.5], [0.86, -0.15], [1, 0]) }),
    hands("both", [[0, 0.3, 0.2, -0.5], [0.13, 0.4, 0.6, 0.35], [0.36, 0.45, 0.8, -0.2], [0.65, 0.45, 0.8, -0.2], [1, 0.3, 0.2, -0.5]], { grip: flat(0.05), weight: pulse(1, 0.12, 0.72, 1) }),
    eyes({ blink: pulse(1, 0.32, 0.62, 0.75) }),
  ],
});

/** Fondness: it leans over with its arms round the other, and sways. */
export const HUG = clip({
  name: "feel.hug",
  duration: 3,
  legs: "planted",
  blend: { in: 0.25, out: 0.4 },
  channels: [
    whole({ stretch: keys([0, 0], [0.12, 0.1], [0.25, -0.08], [0.5, -0.04], [0.85, -0.05], [1, 0]), roll: keys([0, 0], [0.25, 0.1], [0.42, -0.1], [0.6, 0.1], [0.78, -0.08], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.1, -0.2], [0.25, 0.25], [0.85, 0.24], [1, 0]), ahead: keys([0, 0], [0.25, 0.06], [0.85, 0.06], [1, 0]) }),
    head({ roll: keys([0, 0], [0.3, 0.45], [0.8, 0.4], [1, 0]), pitch: pulse(0.15, 0.3, 0.8, 1) }),
    hands("both", [[0, 0.3, 0.3, -0.4], [0.12, 0.45, 0.75, 0.2], [0.28, 0.75, 0, 0], [0.8, 0.75, -0.05, 0], [1, 0.3, 0.3, -0.4]], { grip: flat(0.4), weight: pulse(1, 0.1, 0.84, 1) }),
    eyes({ blink: pulse(1, 0.3, 0.8, 0.92) }),
    tail({ yaw: wave(0.35, 3) }),
  ],
});

/** Who knows: the shoulders go up, the hands out, the head to one side. */
export const SHRUG = clip({
  name: "feel.shrug",
  duration: 1.5,
  blend: { in: 0.12, out: 0.3 },
  channels: [
    whole({ stretch: keys([0, 0], [0.15, -0.1], [0.32, 0.1], [0.62, 0.08], [0.8, -0.06], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.3, -0.12], [0.62, -0.1], [1, 0]), roll: pulse(0.12, 0.3, 0.62, 1) }),
    head({ roll: keys([0, 0], [0.32, 0.5], [0.64, 0.45], [1, 0]), pitch: pulse(0.12, 0.3, 0.6, 1) }),
    hands("both", [[0, 0.3, 0.2, -0.5], [0.15, 0.35, 0.05, -0.45], [0.33, 0.5, 0.75, -0.1], [0.62, 0.5, 0.75, -0.1], [1, 0.3, 0.2, -0.5]], { grip: flat(0), weight: pulse(1, 0.12, 0.7, 1) }),
    mouth({ open: pulse(0.25, 0.3, 0.6, 0.9) }),
  ],
});

/** Yes, at once: a straight back, a hand up, a sharp nod. */
export const HEED = clip({
  name: "feel.heed",
  duration: 0.95,
  blend: { in: 0.05, out: 0.25 },
  channels: [
    whole({ hop: keys([0, 0], [0.12, 0], [0.24, 0.07], [0.36, 0], [1, 0]), stretch: keys([0, 0], [0.1, -0.12], [0.24, 0.16], [0.38, -0.05], [0.5, 0.05], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.25, -0.16], [0.7, -0.1], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.22, -0.3], [0.5, 0.4], [0.7, -0.05], [1, 0]) }),
    hands("right", [[0, 0.3, 0.2, -0.4], [0.25, 0.3, 0.3, 0.82], [0.6, 0.3, 0.3, 0.8], [1, 0.3, 0.2, -0.4]], { grip: flat(0.1), weight: pulse(1, 0.14, 0.66, 1) }),
    mouth({ open: pulse(0.6, 0.18, 0.35, 0.55) }),
  ],
});

/** A stretch and a yawn. */
export const YAWN = clip({
  name: "feel.yawn",
  duration: 3.2,
  blend: { in: 0.3, out: 0.4 },
  channels: [
    whole({ stretch: keys([0, 0], [0.15, -0.08], [0.45, 0.2], [0.62, 0.18], [0.78, -0.12], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.15, 0.15], [0.45, -0.45], [0.62, -0.42], [0.8, 0.2], [1, 0]), twist: keys([0, 0], [0.4, 0.2], [0.6, -0.2], [0.8, 0], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.4, -0.55], [0.64, -0.5], [0.8, 0.3], [1, 0]) }),
    hands("both", [[0, 0.3, 0.2, -0.5], [0.2, 0.35, 0.2, 0.1], [0.45, 0, 0.55, 0.8], [0.62, -0.05, 0.75, 0.62], [0.8, 0.2, 0.4, -0.5], [1, 0.3, 0.2, -0.5]], { grip: keys([0, 0.3], [0.4, 1], [0.6, 0], [1, 0.3]), weight: pulse(1, 0.18, 0.82, 1) }),
    mouth({ open: keys([0, 0], [0.25, 0.3], [0.45, 1], [0.6, 1], [0.72, 0.1], [1, 0]) }),
    eyes({ blink: pulse(1, 0.35, 0.66, 0.8) }),
  ],
});

/** Nose to the ground and along it: down and sweeping from side to side in quick sniffs, then up to try the air, and down again. */
export const SMELL = clip({
  name: "feel.smell",
  duration: 2.6,
  loop: true,
  blend: { in: 0.18, out: 0.3 },
  channels: [
    trunk({ bow: keys([0, 0.34], [0.3, 0.42], [0.55, 0.36], [0.68, -0.16], [0.86, -0.12], [1, 0.34]), ahead: keys([0, 0.05], [0.3, 0.08], [0.6, 0.05], [0.7, 0.02], [1, 0.05]) }),
    head({
      pitch: keys([0, 0.42], [0.06, 0.5], [0.12, 0.42], [0.18, 0.5], [0.24, 0.42], [0.3, 0.5], [0.36, 0.42], [0.42, 0.5], [0.5, 0.44], [0.66, -0.5], [0.71, -0.42], [0.76, -0.52], [0.81, -0.42], [0.86, -0.5], [1, 0.42]),
      yaw: keys([0, 0], [0.13, 0.5], [0.38, -0.5], [0.55, 0], [0.7, 0.16], [0.84, -0.16], [1, 0]),
    }),
    mouth({ open: keys([0, 0.05], [0.06, 0.18], [0.12, 0.03], [0.18, 0.18], [0.24, 0.03], [0.3, 0.18], [0.36, 0.03], [0.42, 0.18], [0.5, 0.03], [0.7, 0.2], [0.75, 0.04], [0.8, 0.2], [0.86, 0.04], [1, 0.05]) }),
    eyes({ squint: keys([0, 0.4], [0.5, 0.4], [0.66, 0.65], [0.86, 0.6], [1, 0.4]) }),
    tail({ pitch: keys([0, 0.12], [0.5, 0.2], [0.7, -0.35], [0.86, -0.3], [1, 0.12]), yaw: keys([0, 0], [0.2, 0.25], [0.45, -0.25], [0.7, 0.2], [1, 0]) }),
  ],
  events: [{ t: 0.06, name: "smell.sniff" }, { t: 0.18, name: "smell.sniff" }, { t: 0.3, name: "smell.sniff" }, { t: 0.42, name: "smell.sniff" }, { t: 0.7, name: "smell.sniff" }, { t: 0.8, name: "smell.sniff" }],
});
