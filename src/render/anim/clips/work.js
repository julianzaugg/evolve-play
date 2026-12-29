// @ts-check
// Work, talk and play, each with a way of standing and moving of its own, so that what somebody is about is known by the
// outline (docs/design/animation-clips.md, "Work"). A tool in the hand goes where the hand does (`Hold.gestureOf`).

import { clip, eyes, flat, hands, head, keys, mouth, pulse, tail, trunk, wave, whole } from "../clip.js";

const ON = Object.freeze({ loop: true, blend: { in: 0.3, out: 0.25 } });
const STANDS = Object.freeze({ ...ON, legs: /** @type {const} */ ("planted") });

/** Felling: wound up over the shoulder, held, and brought down and across with the whole trunk. */
export const CHOP = clip({
  name: "work.chop",
  duration: 1.35,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, 0], [0.38, 0.15], [0.5, 0.14], [0.6, -0.17], [0.7, 0.02], [1, 0]) }),
    trunk({ bow: keys([0, 0.14], [0.36, -0.36], [0.5, -0.4], [0.6, 0.42], [0.74, 0.36], [1, 0.14]), twist: keys([0, -0.1], [0.36, -0.6], [0.5, -0.65], [0.6, 0.5], [0.74, 0.4], [1, -0.1]), ahead: keys([0, 0], [0.45, -0.05], [0.6, 0.06], [0.75, 0.04], [1, 0]) }),
    head({ pitch: keys([0, 0.1], [0.45, -0.1], [0.6, 0.35], [0.75, 0.2], [1, 0.1]) }),
    hands("right", [[0, 0.6, 0, -0.2], [0.36, 0.05, 0.6, 0.72], [0.5, 0, 0.62, 0.74], [0.6, 0.88, 0.2, -0.18], [0.74, 0.8, 0.15, -0.22], [1, 0.6, 0, -0.2]], { grip: flat(0.9) }),
    hands("left", [[0, 0.6, -0.12, -0.25], [0.36, 0.2, -0.05, 0.7], [0.5, 0.15, -0.05, 0.72], [0.6, 0.85, -0.2, -0.25], [0.74, 0.78, -0.2, -0.3], [1, 0.6, -0.12, -0.25]], { grip: flat(0.9) }),
    mouth({ open: keys([0, 0], [0.45, 0.1], [0.6, 0.6], [0.8, 0], [1, 0]) }),
    eyes({ squint: keys([0, 0], [0.5, 0.3], [0.6, 1], [0.8, 0], [1, 0]) }),
  ],
  events: [{ t: 0.6, name: "work.strike" }],
});

/** Breaking stone, or splitting a log on the ground: straight up overhead, up on the toes, and down before the feet. */
export const POUND = clip({
  name: "work.pound",
  duration: 1.55,
  ...STANDS,
  channels: [
    whole({ hop: keys([0, 0], [0.4, 0], [0.5, 0.05], [0.6, 0], [1, 0]), stretch: keys([0, 0], [0.35, 0.18], [0.5, 0.22], [0.6, -0.22], [0.7, 0.03], [1, 0]) }),
    trunk({ bow: keys([0, 0.3], [0.36, -0.42], [0.5, -0.46], [0.6, 0.72], [0.76, 0.66], [1, 0.3]) }),
    head({ pitch: keys([0, 0.2], [0.42, -0.35], [0.6, 0.35], [0.76, 0.3], [1, 0.2]) }),
    hands("both", [[0, 0.6, -0.1, -0.35], [0.36, 0.05, 0, 0.95], [0.5, -0.12, 0.02, 0.95], [0.6, 0.75, -0.12, -0.55], [0.76, 0.7, -0.12, -0.55], [1, 0.6, -0.1, -0.35]], { grip: flat(0.9) }),
    mouth({ open: keys([0, 0], [0.45, 0.2], [0.6, 0.8], [0.8, 0], [1, 0]) }),
    eyes({ squint: keys([0, 0], [0.5, 0.2], [0.6, 1], [0.8, 0], [1, 0]) }),
  ],
  events: [{ t: 0.6, name: "work.strike" }],
});

/** Building: quick knocks at the height of the chest, two and a look at it. */
export const HAMMER = clip({
  name: "work.hammer",
  duration: 1.7,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, 0], [0.12, 0.09], [0.22, -0.1], [0.36, 0.09], [0.46, -0.1], [0.6, 0], [1, 0]) }),
    trunk({ bow: keys([0, 0.12], [0.12, -0.1], [0.22, 0.24], [0.36, -0.1], [0.46, 0.26], [0.64, -0.1], [0.85, -0.08], [1, 0.12]), twist: keys([0, 0], [0.12, -0.35], [0.22, 0.25], [0.36, -0.35], [0.46, 0.25], [0.65, 0], [1, 0]) }),
    head({ roll: keys([0, 0], [0.5, 0], [0.66, 0.4], [0.78, -0.3], [0.92, 0], [1, 0]), pitch: keys([0, 0.1], [0.5, 0.15], [0.7, -0.1], [1, 0.1]) }),
    hands("right", [[0, 0.5, 0.15, 0], [0.12, 0.1, 0.4, 0.6], [0.22, 0.88, 0, 0.05], [0.36, 0.1, 0.4, 0.6], [0.46, 0.88, 0, 0.05], [0.64, 0.45, 0.3, -0.35], [0.85, 0.45, 0.3, -0.35], [1, 0.5, 0.15, 0]], { grip: flat(0.9) }),
    hands("left", [[0, 0.8, 0.1, -0.1], [0.5, 0.82, 0.1, -0.1], [0.68, 0.75, 0.2, 0.2], [0.82, 0.75, 0.05, -0.05], [1, 0.8, 0.1, -0.1]], { grip: flat(0.3) }),
    eyes({ squint: keys([0, 0], [0.22, 0.8], [0.3, 0.1], [0.46, 0.8], [0.6, 0], [1, 0]) }),
  ],
  events: [{ t: 0.22, name: "work.strike" }, { t: 0.46, name: "work.strike" }],
});

/** Gathering: bent double, one hand after the other to the ground and up over the shoulder into a pack. */
export const GATHER = clip({
  name: "work.gather",
  duration: 2.4,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, -0.06], [0.2, -0.1], [0.38, 0.06], [0.5, -0.06], [0.7, -0.1], [0.88, 0.06], [1, -0.06]) }),
    trunk({ bow: keys([0, 0.6], [0.2, 0.84], [0.4, 0.2], [0.5, 0.6], [0.7, 0.84], [0.9, 0.2], [1, 0.6]), twist: keys([0, 0], [0.2, 0.25], [0.4, -0.35], [0.5, 0], [0.7, -0.25], [0.9, 0.35], [1, 0]) }),
    head({ pitch: keys([0, 0.2], [0.2, 0.3], [0.4, 0], [0.5, 0.2], [0.7, 0.3], [0.9, 0], [1, 0.2]), yaw: keys([0, 0], [0.38, -0.3], [0.5, 0], [0.88, 0.3], [1, 0]) }),
    hands("right", [[0, 0.5, 0.1, -0.5], [0.2, 0.55, 0, -0.8], [0.4, -0.3, 0.3, 0.62], [0.5, 0.2, 0.3, 0], [0.7, 0.4, 0.2, -0.5], [1, 0.5, 0.1, -0.5]], { grip: keys([0, 0], [0.18, 0], [0.24, 1], [0.38, 1], [0.44, 0], [1, 0]) }),
    hands("left", [[0, 0.2, 0.3, 0], [0.2, 0.4, 0.2, -0.5], [0.5, 0.5, 0.1, -0.5], [0.7, 0.55, 0, -0.8], [0.9, -0.3, 0.3, 0.62], [1, 0.2, 0.3, 0]], { grip: keys([0, 0], [0.68, 0], [0.74, 1], [0.88, 1], [0.94, 0], [1, 0]) }),
  ],
});

/** Digging and hoeing: reach out, bite the ground, and drag it in with a rock back. */
export const HOE = clip({
  name: "work.hoe",
  duration: 1.9,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, 0], [0.28, 0.12], [0.42, -0.12], [0.75, 0.04], [1, 0]) }),
    trunk({ bow: keys([0, 0.25], [0.26, -0.1], [0.42, 0.7], [0.55, 0.62], [0.8, 0.16], [1, 0.25]), ahead: keys([0, 0], [0.42, 0.07], [0.8, -0.07], [1, 0]) }),
    head({ pitch: keys([0, 0.25], [0.26, 0], [0.42, 0.3], [0.8, 0.35], [1, 0.25]) }),
    hands("both", [[0, 0.5, -0.05, -0.45], [0.26, 0.55, 0, 0.55], [0.42, 0.9, -0.1, -0.3], [0.8, 0.35, -0.1, -0.6], [1, 0.5, -0.05, -0.45]], { grip: flat(0.9), point: [1, 0, -0.35] }),
  ],
  events: [{ t: 0.42, name: "work.strike" }],
});

/** Sowing: walking on the spot upright, a hand to the pouch and a wide throw. */
export const SOW = clip({
  name: "work.sow",
  duration: 1.8,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, 0], [0.3, -0.08], [0.55, 0.1], [0.8, 0], [1, 0]) }),
    trunk({ bow: keys([0, 0.1], [0.3, 0.2], [0.55, -0.08], [1, 0.1]), twist: keys([0, 0], [0.3, 0.5], [0.58, -0.6], [0.75, -0.5], [1, 0]) }),
    head({ yaw: keys([0, 0], [0.3, 0.3], [0.6, -0.4], [1, 0]), pitch: flat(0.15) }),
    hands("right", [[0, 0.4, 0, -0.4], [0.28, 0.35, -0.4, -0.4], [0.45, 0.75, -0.2, 0], [0.6, 0.55, 0.75, 0.15], [0.75, 0.3, 0.8, -0.05], [1, 0.4, 0, -0.4]], { grip: keys([0, 0.2], [0.26, 1], [0.44, 1], [0.52, 0], [1, 0.2]) }),
    hands("left", [[0, 0.35, -0.1, -0.5], [1, 0.35, -0.1, -0.5]], { grip: flat(0.8) }),
  ],
});

/** Fishing: bent over the water without a move, and then a stab. */
export const FISH = clip({
  name: "work.fish",
  duration: 3.4,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, -0.04], [0.6, -0.06], [0.7, 0.14], [0.77, -0.16], [0.88, 0.03], [1, -0.04]) }),
    trunk({ bow: keys([0, 0.4], [0.3, 0.44], [0.58, 0.42], [0.7, -0.1], [0.77, 0.75], [0.86, 0.6], [1, 0.4]), side: keys([0, 0], [0.3, 0.02], [0.6, -0.02], [1, 0]) }),
    head({ pitch: flat(0.35), yaw: keys([0, 0], [0.2, 0.3], [0.42, -0.25], [0.58, 0], [1, 0]) }),
    hands("right", [[0, 0.6, 0.5, 0.2], [0.58, 0.58, 0.5, 0.24], [0.7, 0.25, 0.6, 0.7], [0.77, 0.85, 0.2, -0.45], [0.88, 0.75, 0.3, -0.15], [1, 0.6, 0.5, 0.2]], { grip: flat(0.9), point: [0.55, 0, -0.85] }),
    hands("left", [[0, 0.55, 0.5, -0.25], [0.6, 0.55, 0.55, -0.2], [0.77, 0.1, 0.8, 0.2], [1, 0.55, 0.5, -0.25]], { grip: flat(0.1) }),
  ],
  events: [{ t: 0.77, name: "work.strike" }],
});

/** At the bench: small quick strokes close to the chest, the head down over them, then held up to look at. */
export const CRAFT = clip({
  name: "work.craft",
  duration: 3.2,
  ...STANDS,
  channels: [
    whole({ stretch: keys([0, -0.07], [0.1, -0.03], [0.2, -0.08], [0.3, -0.03], [0.4, -0.08], [0.5, -0.03], [0.6, -0.07], [0.74, 0.08], [0.88, 0.06], [1, -0.07]) }),
    trunk({ bow: keys([0, 0.22], [0.58, 0.25], [0.72, -0.12], [0.88, -0.1], [1, 0.22]) }),
    head({ pitch: keys([0, 0.45], [0.58, 0.48], [0.72, -0.25], [0.88, -0.22], [1, 0.45]), roll: keys([0, 0], [0.6, 0], [0.76, 0.35], [0.86, -0.25], [1, 0]) }),
    hands("right", [[0, 0.5, -0.05, -0.1], [0.08, 0.5, 0, 0.18], [0.16, 0.52, -0.1, -0.22], [0.24, 0.5, 0, 0.18], [0.32, 0.52, -0.1, -0.22], [0.4, 0.5, 0, 0.18], [0.48, 0.52, -0.1, -0.22], [0.6, 0.4, 0.1, -0.2], [1, 0.5, -0.05, -0.1]], { grip: flat(0.9) }),
    hands("left", [[0, 0.52, -0.15, -0.3], [0.58, 0.52, -0.15, -0.3], [0.73, 0.55, 0, 0.55], [0.88, 0.55, 0.1, 0.55], [1, 0.52, -0.15, -0.3]], { grip: flat(0.7) }),
    eyes({ squint: keys([0, 0.6], [0.6, 0.6], [0.72, 0], [0.9, 0.2], [1, 0.6]) }),
  ],
  events: [{ t: 0.16, name: "work.strike" }, { t: 0.32, name: "work.strike" }, { t: 0.48, name: "work.strike" }],
});

/** Under a load: bent forward, both hands back over the shoulders to hold it, rolling from foot to foot. */
export const HAUL = clip({
  name: "work.haul",
  duration: 1.1,
  loop: true,
  blend: { in: 0.35, out: 0.3 },
  channels: [
    whole({ roll: wave(0.06, 1), stretch: wave(0.035, 2, 0.1, -0.06) }),
    trunk({ bow: flat(0.16) }),
    head({ pitch: wave(0.06, 2, 0, -0.05) }),
    hands("both", [[0, -0.15, 0.3, 0.42], [1, -0.15, 0.3, 0.42]], { grip: flat(0.9) }),
    mouth({ open: wave(0.12, 1, 0, 0.2) }),
    eyes({ squint: flat(0.5) }),
  ],
});

/** After game: low, long and quiet, the hands forward. */
export const STALK = clip({
  name: "work.stalk",
  duration: 1.8,
  loop: true,
  blend: { in: 0.3, out: 0.2 },
  channels: [
    whole({ stretch: wave(0.02, 1, 0, -0.13) }),
    trunk({ bow: wave(0.02, 1, 0, 0.3), up: flat(-0.06), ahead: flat(0.03) }),
    head({ pitch: flat(-0.25), yaw: wave(0.12, 1) }),
    hands("left", [[0, 0.72, 0.3, -0.15], [0.5, 0.78, 0.3, -0.1], [1, 0.72, 0.3, -0.15]], { grip: flat(0.2) }),
    hands("right", [[0, 0.1, 0.45, 0.25], [1, 0.1, 0.45, 0.25]], { grip: flat(0.9), point: [1, 0, -0.05] }),
    tail({ pitch: flat(0.15), yaw: wave(0.2, 1) }),
    eyes({ squint: flat(0.6) }),
  ],
});

/** On guard: straight as a post, the chin up, the head going slowly from side to side, and a thump of the foot. */
export const GUARD = clip({
  name: "work.guard",
  duration: 6,
  ...ON,
  channels: [
    whole({ stretch: keys([0, 0.08], [0.5, 0.09], [0.84, 0.08], [0.87, 0.13], [0.9, -0.06], [0.94, 0.09], [1, 0.08]), hop: keys([0, 0], [0.84, 0], [0.87, 0.05], [0.9, 0], [1, 0]) }),
    trunk({ bow: flat(-0.2), up: flat(0.03) }),
    head({ pitch: flat(-0.12), yaw: keys([0, 0], [0.1, 0.7], [0.32, 0.7], [0.45, -0.7], [0.7, -0.7], [0.82, 0], [1, 0]) }),
    hands("right", [[0, 0.45, 0.45, -0.1], [0.84, 0.45, 0.45, -0.1], [0.87, 0.45, 0.45, 0.1], [0.9, 0.45, 0.45, -0.18], [1, 0.45, 0.45, -0.1]], { grip: flat(0.95), point: [0.08, 0, 1] }),
    hands("left", [[0, -0.1, 0.55, -0.5], [1, -0.1, 0.55, -0.5]], { grip: flat(0.9) }),
    tail({ pitch: flat(-0.25) }),
  ],
});

/** Facing a foe: low and wide, weaving, the weapon back and the other hand out. */
export const READY = clip({
  name: "work.ready",
  duration: 1.1,
  loop: true,
  blend: { in: 0.15, out: 0.2 },
  channels: [
    whole({ hop: wave(0.015, 2, -0.25, 0.015), stretch: wave(0.05, 2, 0.1, -0.08) }),
    trunk({ bow: flat(0.12), side: wave(0.045, 1), roll: wave(0.08, 1), twist: flat(-0.25) }),
    head({ pitch: flat(-0.1) }),
    { select: { cap: "head" }, space: "look", weight: flat(0.8) },
    hands("right", [[0, -0.05, 0.6, 0.3], [0.5, 0, 0.6, 0.4], [1, -0.05, 0.6, 0.3]], { grip: flat(0.95), point: [1, -0.12, 0.02] }),
    hands("left", [[0, 0.68, 0.45, 0.05], [0.5, 0.75, 0.4, 0.12], [1, 0.68, 0.45, 0.05]], { grip: flat(0.4) }),
    mouth({ open: wave(0.1, 1, 0, 0.35), snarl: flat(1) }),
    eyes({ squint: flat(0.7) }),
    tail({ pitch: flat(-0.4), yaw: wave(0.35, 1) }),
    { select: { cap: "display" }, ports: { raise: flat(1) } },
  ],
});

/** Running for its life: the arms up and flailing, the head thrown back. */
export const FLEE = clip({
  name: "work.flee",
  duration: 0.75,
  loop: true,
  blend: { in: 0.12, out: 0.3 },
  channels: [
    whole({ hop: wave(0.025, 2, -0.25, 0.025), stretch: wave(0.05, 2), roll: wave(0.07, 1), pitch: flat(0.08) }),
    trunk({ bow: flat(-0.12) }),
    head({ pitch: flat(-0.25), yaw: wave(0.3, 1) }),
    hands("right", [[0, 0.1, 0.45, 0.85], [0.25, 0.4, 0.3, 0.8], [0.5, 0.1, 0.65, 0.65], [0.75, -0.1, 0.6, 0.75], [1, 0.1, 0.45, 0.85]], { grip: flat(0) }),
    hands("left", [[0, 0.1, 0.65, 0.65], [0.25, -0.1, 0.6, 0.75], [0.5, 0.1, 0.45, 0.85], [0.75, 0.4, 0.3, 0.8], [1, 0.1, 0.65, 0.65]], { grip: flat(0) }),
    mouth({ open: flat(0.9) }),
    tail({ pitch: flat(-0.5), yaw: wave(0.3, 1) }),
  ],
});

/** Looking out: a hand over the eyes, up tall, turning to see all round. */
export const PEER = clip({
  name: "work.peer",
  duration: 3.6,
  ...ON,
  channels: [
    whole({ stretch: keys([0, 0.04], [0.2, 0.13], [0.5, 0.11], [0.7, 0.14], [1, 0.04]) }),
    trunk({ bow: keys([0, 0], [0.2, 0.12], [0.8, 0.1], [1, 0]), twist: keys([0, 0], [0.22, 0.5], [0.45, 0.45], [0.65, -0.5], [0.85, -0.45], [1, 0]), up: flat(0.03) }),
    head({ pitch: flat(-0.12), yaw: keys([0, 0], [0.22, 0.5], [0.45, 0.45], [0.65, -0.5], [0.85, -0.45], [1, 0]) }),
    hands("right", [[0, 0.55, -0.12, 0.42], [1, 0.55, -0.12, 0.42]], { grip: flat(0.1) }),
    eyes({ squint: flat(0.6) }),
  ],
});

/** Sitting on the ground, the hands in the lap or out to the fire. */
export const SIT = clip({
  name: "rest.sit",
  duration: 5,
  loop: true,
  legs: "planted",
  blend: { in: 0.7, out: 0.35 },
  channels: [
    trunk({ up: wave(0.008, 2, 0, -0.34), bow: wave(0.03, 1, 0, -0.32), side: wave(0.012, 1) }),
    whole({ stretch: wave(0.012, 2, 0, -0.06) }),
    head({ pitch: wave(0.06, 1, 0, 0.08), yaw: keys([0, 0], [0.3, 0.35], [0.5, 0.3], [0.65, -0.3], [0.85, -0.25], [1, 0]) }),
    hands("both", [[0, 0.5, 0.05, -0.45], [0.35, 0.5, 0.05, -0.45], [0.45, 0.8, 0.1, -0.1], [0.75, 0.8, 0.06, -0.12], [0.88, 0.5, 0.05, -0.45], [1, 0.5, 0.05, -0.45]], { grip: keys([0, 0.4], [0.35, 0.4], [0.45, 0], [0.75, 0], [0.9, 0.4], [1, 0.4]) }),
    tail({ pitch: flat(-0.2) }),
  ],
});

/** Telling a tale: both hands at it, leaning in, drawing back, big shapes in the air. */
export const TALK = clip({
  name: "social.talk",
  duration: 3.6,
  blend: { in: 0.25, out: 0.35 },
  channels: [
    whole({ stretch: keys([0, 0], [0.12, 0.08], [0.25, -0.06], [0.45, 0.1], [0.6, -0.08], [0.78, 0.06], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.2, 0.22], [0.45, -0.22], [0.65, 0.26], [0.85, -0.05], [1, 0]), twist: keys([0, 0], [0.2, 0.25], [0.45, -0.25], [0.7, 0.2], [1, 0]) }),
    { select: { cap: "head" }, space: "look", weight: pulse(0.9, 0.12, 0.88, 1) },
    head({ pitch: keys([0, 0], [0.12, -0.2], [0.24, 0.15], [0.36, -0.15], [0.5, 0.15], [0.62, -0.2], [0.75, 0.12], [1, 0]), roll: keys([0, 0], [0.25, 0.25], [0.5, -0.25], [0.75, 0.2], [1, 0]) }),
    hands("right", [[0, 0.3, 0.2, -0.5], [0.14, 0.6, 0.3, 0.1], [0.26, 0.75, 0, -0.2], [0.44, 0.4, 0.7, 0.55], [0.6, 0.75, 0, 0], [0.76, 0.5, 0.5, 0.2], [1, 0.3, 0.2, -0.5]], { grip: flat(0.15), weight: pulse(1, 0.1, 0.86, 1) }),
    hands("left", [[0, 0.3, 0.2, -0.5], [0.2, 0.55, 0.2, -0.25], [0.44, 0.4, 0.7, 0.55], [0.62, 0.6, 0.2, -0.3], [0.78, 0.7, 0.1, 0.1], [1, 0.3, 0.2, -0.5]], { grip: flat(0.15), weight: pulse(1, 0.14, 0.86, 1) }),
    mouth({ open: keys([0, 0], [0.1, 0.6], [0.17, 0.1], [0.25, 0.7], [0.33, 0.15], [0.42, 0.9], [0.52, 0.1], [0.6, 0.7], [0.68, 0.2], [0.76, 0.7], [0.86, 0], [1, 0]) }),
  ],
});

/** Listening: leaning in, slow nods. */
export const LISTEN = clip({
  name: "social.listen",
  duration: 3.2,
  blend: { in: 0.3, out: 0.35 },
  channels: [
    trunk({ bow: pulse(0.16, 0.2, 0.85, 1) }),
    { select: { cap: "head" }, space: "look", weight: pulse(0.9, 0.12, 0.88, 1) },
    head({ roll: keys([0, 0], [0.2, 0.32], [0.45, 0.3], [0.6, -0.25], [0.85, -0.2], [1, 0]), pitch: keys([0, 0], [0.3, 0], [0.38, 0.32], [0.46, 0], [0.54, 0.32], [0.62, 0], [0.8, 0], [0.87, 0.3], [1, 0]) }),
    hands("right", [[0, 0.3, 0.2, -0.5], [0.2, 0.45, -0.2, 0.08], [0.8, 0.45, -0.2, 0.08], [1, 0.3, 0.2, -0.5]], { grip: flat(0.6), weight: pulse(1, 0.15, 0.8, 1) }),
  ],
});

/** Clapping in time. */
export const CLAP = clip({
  name: "dance.clap",
  duration: 2,
  loop: true,
  beat: true,
  blend: { in: 0.3, out: 0.3 },
  channels: [
    whole({ stretch: wave(0.05, 4, 0.25), roll: wave(0.06, 1) }),
    trunk({ side: wave(0.04, 1), twist: wave(0.15, 1), bow: flat(-0.06) }),
    head({ pitch: wave(0.14, 4, 0.25), roll: wave(0.2, 1) }),
    hands("both", Array.from({ length: 17 }, (_, i) => /** @type {[number, number, number, number]} */ ([i / 16, 0.7, i % 4 === 0 ? -0.22 : i % 4 === 2 ? 0.4 : 0.15, 0.12])), { grip: flat(0) }),
    mouth({ open: wave(0.2, 2, 0, 0.3) }),
    tail({ yaw: wave(0.4, 2), pitch: flat(-0.3) }),
  ],
});

/** Dancing: a bounce on every beat, the arms up on one side and then the other, and right round once. */
export const DANCE = clip({
  name: "dance.round",
  duration: 4,
  loop: true,
  beat: true,
  blend: { in: 0.3, out: 0.35 },
  channels: [
    whole({ hop: Array.from({ length: 17 }, (_, i) => /** @type {[number, number]} */ ([i / 16, i % 2 ? 0.13 : 0])), stretch: Array.from({ length: 33 }, (_, i) => /** @type {[number, number]} */ ([i / 32, [-0.17, 0.12, 0.03, 0.1][i % 4]])), roll: wave(0.15, 4), yaw: keys([0, 0], [0.5, 0], [0.56, -0.15], [0.94, 6.45], [1, 2 * Math.PI]) }),
    trunk({ side: wave(0.05, 4), twist: wave(0.35, 4), bow: wave(0.1, 4, 0.25, -0.08) }),
    head({ roll: wave(0.3, 4), pitch: wave(0.18, 8, 0.25, -0.1) }),
    hands("right", Array.from({ length: 9 }, (_, i) => /** @type {[number, number, number, number]} */ (i % 2 ? [i / 8, 0.4, 0.45, -0.25] : [i / 8, 0.15, 0.4, 0.88])), { grip: flat(0.1) }),
    hands("left", Array.from({ length: 9 }, (_, i) => /** @type {[number, number, number, number]} */ (i % 2 ? [i / 8, 0.15, 0.4, 0.88] : [i / 8, 0.4, 0.45, -0.25])), { grip: flat(0.1) }),
    mouth({ open: wave(0.3, 4, 0, 0.45) }),
    tail({ yaw: wave(0.6, 4), pitch: flat(-0.4) }),
  ],
});

/** Dancing low: stamping from foot to foot, bent, the elbows out, then up with a shout. */
export const STAMP = clip({
  name: "dance.stamp",
  duration: 4,
  loop: true,
  beat: true,
  blend: { in: 0.3, out: 0.35 },
  channels: [
    whole({ hop: keys([0, 0], [0.0625, 0.07], [0.125, 0], [0.1875, 0.07], [0.25, 0], [0.3125, 0.07], [0.375, 0], [0.4375, 0.07], [0.5, 0], [0.5625, 0.07], [0.625, 0], [0.6875, 0.07], [0.75, 0], [0.8, 0], [0.88, 0.32], [0.96, 0], [1, 0]), stretch: keys([0, -0.12], [0.0625, 0], [0.125, -0.14], [0.1875, 0], [0.25, -0.14], [0.3125, 0], [0.375, -0.14], [0.4375, 0], [0.5, -0.14], [0.5625, 0], [0.625, -0.14], [0.6875, 0], [0.75, -0.14], [0.79, -0.26], [0.84, 0.24], [0.9, 0.05], [0.97, -0.2], [1, -0.12]), roll: keys([0, 0], [0.0625, 0.2], [0.1875, -0.2], [0.3125, 0.2], [0.4375, -0.2], [0.5625, 0.2], [0.6875, -0.2], [0.78, 0], [1, 0]) }),
    trunk({ bow: keys([0, 0.4], [0.7, 0.44], [0.79, 0.5], [0.86, -0.4], [0.95, 0.2], [1, 0.4]), twist: wave(0.2, 4) }),
    head({ pitch: keys([0, 0], [0.7, 0], [0.79, 0.3], [0.86, -0.5], [1, 0]), yaw: keys([0, 0], [0.0625, 0.4], [0.1875, -0.4], [0.3125, 0.4], [0.4375, -0.4], [0.5625, 0.4], [0.6875, -0.4], [0.8, 0], [1, 0]) }),
    hands("both", [[0, 0.4, 0.65, -0.1], [0.125, 0.5, 0.7, 0.1], [0.25, 0.4, 0.65, -0.1], [0.375, 0.5, 0.7, 0.1], [0.5, 0.4, 0.65, -0.1], [0.625, 0.5, 0.7, 0.1], [0.75, 0.4, 0.6, -0.2], [0.79, 0, 0.5, -0.6], [0.86, 0.1, 0.4, 0.92], [0.94, 0.3, 0.5, 0.3], [1, 0.4, 0.65, -0.1]], { grip: flat(0.6) }),
    mouth({ open: keys([0, 0.1], [0.75, 0.2], [0.85, 1], [0.95, 0.4], [1, 0.1]) }),
    tail({ yaw: wave(0.5, 4), pitch: flat(-0.2) }),
  ],
});

/** When a drummer's hand is on the skin: every other beat, from `first`. @param {number} first @returns {import("../clip.js").Keys} */
const BEATS = (first) => Array.from({ length: 9 }, (_, i) => [i / 8, i % 2 === first ? 1 : 0]);

/** Drumming: down behind the drum, one hand and then the other from high up. */
export const DRUM = clip({
  name: "dance.drum",
  duration: 2,
  loop: true,
  beat: true,
  legs: "planted",
  blend: { in: 0.35, out: 0.3 },
  channels: [
    trunk({ up: flat(-0.2), bow: wave(0.04, 4, 0.25, 0.06), side: wave(0.03, 1), twist: wave(0.16, 2) }),
    whole({ stretch: wave(0.045, 4, 0.25, -0.02), roll: wave(0.05, 1) }),
    head({ pitch: wave(0.2, 4, 0.25, 0.05), roll: wave(0.25, 1) }),
    hands("right", Array.from({ length: 9 }, (_, i) => /** @type {[number, number, number, number]} */ (i % 2 ? [i / 8, 0.5, 0.3, 0.62] : [i / 8, 0.72, -0.06, -0.5])), { grip: flat(0.35), onto: { target: "drum right", share: BEATS(0) } }),
    hands("left", Array.from({ length: 9 }, (_, i) => /** @type {[number, number, number, number]} */ (i % 2 ? [i / 8, 0.72, -0.06, -0.5] : [i / 8, 0.5, 0.3, 0.62])), { grip: flat(0.35), onto: { target: "drum left", share: BEATS(1) } }),
    mouth({ open: wave(0.15, 2, 0, 0.25) }),
    eyes({ blink: keys([0, 0], [0.5, 0], [0.55, 1], [0.95, 1], [1, 0]) }),
  ],
  events: [{ t: 0.001, name: "drum" }, { t: 0.125, name: "drum" }, { t: 0.25, name: "drum" }, { t: 0.375, name: "drum" }, { t: 0.5, name: "drum" }, { t: 0.625, name: "drum" }, { t: 0.75, name: "drum" }, { t: 0.875, name: "drum" }],
});

/** A child skipping along. */
export const SKIP = clip({
  name: "play.skip",
  duration: 0.8,
  loop: true,
  blend: { in: 0.2, out: 0.25 },
  channels: [
    whole({ hop: keys([0, 0], [0.25, 0.16], [0.5, 0], [0.75, 0.16], [1, 0]), stretch: keys([0, -0.13], [0.15, 0.12], [0.3, 0.02], [0.5, -0.13], [0.65, 0.12], [0.8, 0.02], [1, -0.13]), roll: wave(0.13, 1) }),
    head({ roll: wave(0.25, 1), pitch: flat(-0.15) }),
    hands("both", [[0, 0.2, 0.6, 0], [0.25, 0.2, 0.75, 0.35], [0.5, 0.2, 0.6, 0], [0.75, 0.2, 0.75, 0.35], [1, 0.2, 0.6, 0]], { grip: flat(0) }),
    mouth({ open: flat(0.5) }),
    tail({ pitch: flat(-0.4), yaw: wave(0.5, 1) }),
  ],
});

/** A child at play where it stands: a leap, a spin, and down on its haunches to look at something. */
export const PLAY = clip({
  name: "play.about",
  duration: 3.4,
  blend: { in: 0.2, out: 0.3 },
  channels: [
    whole({ hop: keys([0, 0], [0.08, 0], [0.16, 0.4], [0.24, 0], [0.32, 0], [0.4, 0.3], [0.48, 0], [1, 0]), stretch: keys([0, 0], [0.07, -0.26], [0.12, 0.24], [0.17, 0.02], [0.26, -0.22], [0.35, 0.2], [0.41, 0], [0.5, -0.22], [0.58, 0.04], [0.7, -0.08], [0.9, -0.08], [1, 0]), yaw: keys([0, 0], [0.31, 0], [0.33, -0.1], [0.49, 6.4], [0.54, 2 * Math.PI], [1, 2 * Math.PI]) }),
    trunk({ bow: keys([0, 0], [0.07, 0.25], [0.15, -0.3], [0.3, 0.1], [0.4, -0.2], [0.55, 0], [0.68, 0.74], [0.9, 0.7], [1, 0]) }),
    head({ pitch: keys([0, 0], [0.15, -0.4], [0.4, -0.2], [0.68, 0.2], [0.9, 0.2], [1, 0]), roll: keys([0, 0], [0.66, 0], [0.74, 0.45], [0.82, -0.4], [0.92, 0], [1, 0]) }),
    hands("both", [[0, 0.3, 0.3, -0.4], [0.15, 0.1, 0.5, 0.85], [0.3, 0.3, 0.6, 0], [0.4, 0.1, 0.95, 0.15], [0.55, 0.3, 0.4, -0.3], [0.7, 0.65, 0.1, -0.6], [0.9, 0.65, 0.1, -0.6], [1, 0.3, 0.3, -0.4]], { grip: flat(0.1), weight: pulse(1, 0.06, 0.92, 1) }),
    mouth({ open: keys([0, 0], [0.12, 1], [0.45, 0.8], [0.6, 0.2], [1, 0]) }),
    tail({ pitch: pulse(-0.6, 0.1, 0.5, 0.7), yaw: wave(0.5, 4) }),
  ],
});
