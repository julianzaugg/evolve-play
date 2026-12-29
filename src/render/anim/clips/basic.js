// @ts-check
// The first clips (docs/design/animation-clips.md, "The first clips"): idles, look, bite, eat from the ground, call,
// flinch, a display, and the nod every action falls back to. Hand-written data in the generalised form: positions in
// body lengths or as shares of the way to the ground or a target, turns in radians, ports from 0 to 1, over normalised
// time. Head pitch is positive nose down.

import { clip, flat, hands, keys, pulse, trunk, whole } from "../clip.js";

/** Breathing and a slow weight shift: additive, always on under everything else. */
export const IDLE_BREATHE = clip({
  name: "idle.breathe",
  duration: 3.4,
  loop: true,
  blend: { in: 0.6, out: 0.6 },
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.45, 0.006], [1, 0]) } },
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.5, -0.03], [1, 0]) } },
    { select: { cap: "mouth" }, ports: { open: keys([0, 0.02], [0.5, 0.08], [1, 0.02]) } },
  ],
});

/** Looking about: the head turns one way, holds, the other way, holds, and comes back. */
export const IDLE_LOOK_AROUND = clip({
  name: "idle.lookAround",
  duration: 4.2,
  blend: { in: 0.3, out: 0.4 },
  channels: [
    { select: { cap: "head" }, space: "size", rot: { yaw: keys([0, 0], [0.18, 0.55], [0.4, 0.5], [0.58, -0.5], [0.8, -0.45], [1, 0]), pitch: keys([0, 0], [0.2, -0.08], [0.6, 0.06], [1, 0]) } },
    { select: { cap: "eye" }, ports: { blink: pulse(1, 0.46, 0.5, 0.54) } },
  ],
});

/** Settling: the body sinks a little, the head tilts and shakes off. */
export const IDLE_SHIFT = clip({
  name: "idle.shift",
  duration: 2.6,
  blend: { in: 0.3, out: 0.4 },
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.3, -0.025], [0.7, -0.02], [1, 0]) } },
    { select: { cap: "head" }, space: "size", rot: { roll: keys([0, 0], [0.3, 0.22], [0.5, -0.12], [0.62, 0.08], [0.75, 0], [1, 0]) } },
  ],
});

/** Watching the focus: the head (and through it the neck) aims at it while the clip plays. */
export const LOOK = clip({
  name: "look",
  duration: 1,
  loop: true,
  blend: { in: 0.35, out: 0.5 },
  channels: [{ select: { cap: "head" }, space: "look", weight: keys([0, 1], [1, 1]) }],
});

/** A bite at the focus: the head draws back, lunges with the mouth open and snaps shut on it. */
export const BITE = clip({
  name: "bite",
  duration: 0.75,
  blend: { in: 0.06, out: 0.2 },
  require: ["mouth"],
  channels: [
    { select: { cap: "mouth" }, space: "target", pos: { x: keys([0, 0], [0.2, 0], [0.42, 0.95], [0.55, 1], [1, 0]) }, ports: { open: keys([0, 0], [0.2, 0.3], [0.38, 1], [0.5, 0.05], [1, 0]), snarl: keys([0, 0], [0.15, 1], [0.6, 0.8], [1, 0]) } },
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.18, -0.18], [0.36, 0], [1, 0]) } },
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.2, -0.02], [0.45, 0.01], [1, 0]) } },
    { select: { cap: "eye" }, ports: { squint: keys([0, 0], [0.3, 0.8], [0.7, 0.6], [1, 0]) } },
  ],
  events: [{ t: 0.5, name: "bite.close" }],
});

/** Eating from the ground: the feet stay put, the body drops, the neck takes the mouth to the ground and it chews. */
export const EAT_GROUND = clip({
  name: "eat.ground",
  duration: 3.2,
  legs: "planted",
  blend: { in: 0.25, out: 0.35 },
  require: ["mouth"],
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.2, -0.08], [0.8, -0.08], [1, 0]) } },
    { select: { cap: "mouth" }, space: "ground", pos: { z: keys([0, 0], [0.22, 0.97], [0.8, 0.97], [1, 0]), x: keys([0, 0], [0.22, 0.12], [0.8, 0.12], [1, 0]) }, ports: { open: keys([0, 0], [0.2, 0.5], [0.3, 0.1], [0.4, 0.5], [0.5, 0.1], [0.6, 0.5], [0.7, 0.1], [0.8, 0.3], [1, 0]), chew: keys([0, 0], [0.3, 1], [0.75, 1], [1, 0]) } },
  ],
  events: [{ t: 0.3, name: "eat.bite" }, { t: 0.5, name: "eat.bite" }, { t: 0.7, name: "eat.bite" }],
});

/** A call: the head rises, the mouth opens wide and holds, the chest swells. */
export const CALL = clip({
  name: "call",
  duration: 1.8,
  blend: { in: 0.2, out: 0.3 },
  require: ["mouth"],
  channels: [
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.25, -0.55], [0.75, -0.6], [1, 0]) } },
    { select: { cap: "mouth" }, ports: { open: keys([0, 0], [0.25, 1], [0.7, 0.9], [0.85, 0], [1, 0]) } },
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.25, 0.025], [0.75, 0.025], [1, 0]) } },
    whole({ stretch: keys([0, 0], [0.12, -0.08], [0.28, 0.1], [0.75, 0.07], [0.88, -0.03], [1, 0]) }),
    { select: { cap: "eye" }, ports: { squint: keys([0, 0], [0.3, 1], [0.75, 1], [1, 0]) } },
  ],
  events: [{ t: 0.25, name: "call.voice" }],
});

/** A flinch from a hit: the body ducks, the head jerks up and back, the eyes shut. Quick and additive. */
export const FLINCH = clip({
  name: "flinch",
  duration: 0.6,
  blend: { in: 0.03, out: 0.2 },
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.12, -0.04], [0.5, -0.01], [1, 0]) } },
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.12, -0.3], [0.45, -0.05], [1, 0]), yaw: keys([0, 0], [0.12, 0.2], [0.5, 0], [1, 0]) } },
    { select: { cap: "eye" }, ports: { blink: pulse(1, 0.08, 0.3, 0.45) } },
    { select: { cap: "mouth" }, ports: { open: pulse(0.4, 0.1, 0.25, 0.5) } },
  ],
});

/** A threat display: the body rises, the head lifts and faces the focus, the lips draw back, a crest or frill raises. */
export const DISPLAY = clip({
  name: "display.loom",
  duration: 2.2,
  legs: "planted",
  blend: { in: 0.25, out: 0.35 },
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, 0], [0.25, 0.05], [0.8, 0.05], [1, 0]) } },
    whole({ stretch: keys([0, 0], [0.12, -0.1], [0.28, 0.14], [0.36, 0.1], [0.8, 0.1], [1, 0]) }),
    trunk({ bow: keys([0, 0], [0.12, 0.12], [0.28, -0.35], [0.8, -0.3], [1, 0]) }),
    hands("both", [[0, 0.3, 0.3, -0.4], [0.28, 0.25, 0.75, 0.5], [0.8, 0.25, 0.7, 0.45], [1, 0.3, 0.3, -0.4]], { grip: flat(0.1), weight: pulse(1, 0.2, 0.82, 1) }),
    { select: { cap: "head" }, space: "look", weight: keys([0, 0], [0.2, 0.9], [0.85, 0.9], [1, 0]) },
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.25, -0.2], [0.85, -0.2], [1, 0]) } },
    { select: { cap: "mouth" }, ports: { open: keys([0, 0], [0.3, 0.45], [0.8, 0.45], [1, 0]), snarl: keys([0, 0], [0.25, 1], [0.85, 1], [1, 0]) } },
    { select: { cap: "display" }, ports: { raise: keys([0, 0], [0.2, 1], [0.85, 1], [1, 0]) } },
  ],
  events: [{ t: 0.3, name: "display.hiss" }],
});

/** Asleep: the body sinks onto folded legs, the head goes down, the eyes shut, and it breathes slowly. */
export const REST = clip({
  name: "rest",
  duration: 4.6,
  loop: true,
  legs: "planted",
  blend: { in: 0.9, out: 0.6 },
  channels: [
    { select: { cap: "root" }, space: "size", pos: { z: keys([0, -0.16], [0.45, -0.145], [1, -0.16]) } },
    { select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0.5], [0.45, 0.46], [1, 0.5]) } },
    { select: { cap: "eye" }, ports: { blink: keys([0, 1], [1, 1]) } },
  ],
});

/** The fallback every action ends with: a nod, which any body can play. */
export const NOD = clip({
  name: "nod",
  duration: 0.8,
  blend: { in: 0.1, out: 0.2 },
  channels: [{ select: { cap: "head" }, space: "size", rot: { pitch: keys([0, 0], [0.3, 0.25], [0.6, -0.05], [1, 0]) } }],
});
