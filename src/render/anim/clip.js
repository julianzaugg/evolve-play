// @ts-check
// The generalised clip format (docs/design/animation-clips.md, "The clip format"): a clip is written once, for no
// particular body, as channels that select parts by what they are, mean their numbers in a space (relative to the body,
// the ground or a target) and key them over normalised time. `clip()` checks a definition and compiles its keys into
// curves; `keys()` writes keys readably. Render-side data only: `src/core/` never sees a clip.

import { keyed } from "../body-rig/curves.js";

/** @typedef {[number, number][]} Keys */

/** The capabilities a channel or a clip's `require` may name. */
export const CAPS = Object.freeze(["root", "whole", "head", "neck", "spine", "tail", "mouth", "eye", "ear", "antenna", "grasper", "foot", "wing", "fin", "display"]);
/** The spaces a channel's numbers may be meant in (Spore's movement modes, our own). */
export const SPACES = Object.freeze(["rest", "size", "ground", "target", "look", "reach"]);
/** The ports (named 0..1 deforms) clips may drive; a part without one ignores it. */
export const PORTS = Object.freeze(["open", "snarl", "chew", "blink", "squint", "dilate", "grip", "point", "spread", "toeCurl", "raise", "flare", "fold"]);

/**
 * @typedef {object} ChannelDef
 * @property {{ cap: string, side?: "left" | "right" | "centre", one?: boolean }} select which bodies the channel moves
 * @property {string} [space] how its numbers are meant (default "rest")
 * @property {string} [target] the named focus a `target` or `look` space aims at (default "focus")
 * @property {Keys} [stretch] on `whole`: how much taller the body is drawn, a share of itself (negative squashes it); it
 *   narrows as it grows, and widens as it is squashed
 * @property {{ x?: Keys, y?: Keys, z?: Keys }} [pos] positions: ahead, to the left and up. A `grasper`'s in the `reach` space are
 *   ahead of its shoulder, out to its own side and up, as shares of its reach. Else in body lengths (rest, size), as 0..1 shares to the
 *   ground for z (ground), or as a 0..1 share of the way to the target for x (target)
 * @property {{ pitch?: Keys, yaw?: Keys, roll?: Keys }} [rot] turns in radians, in the heading's frame. On `spine` the pitch is how
 *   far the trunk stoops, 0..1 of all it can with its feet where they are, or how far it is thrown back (negative, radians)
 * @property {{ target: string, share: Keys }} [onto] on a `grasper`: how much of the way to a named target the hand goes instead (0..1), so that
 *   it really comes down on what it strikes
 * @property {[number, number, number]} [point] on a `grasper`: the way what it holds points meanwhile: ahead, out and up. Else the way the arm goes
 * @property {Record<string, Keys>} [ports]
 * @property {Keys} [weight] the channel's own envelope (default 1 throughout)
 * @property {"add" | "override"} [mode]
 */

/**
 * @typedef {object} ClipDef
 * @property {string} name
 * @property {number} duration seconds at the reference body length (`REF_LENGTH`); scaled by the root of the length ratio
 * @property {boolean} [loop]
 * @property {boolean} [beat] a loop that keeps time with all others that play it (a dance): it runs by the player's shared
 *   `clock` and is as long as it says on every body
 * @property {"locomote" | "planted" | "free"} [legs] whether the stride keeps the feet (default "locomote")
 * @property {{ in?: number, out?: number }} [blend] seconds
 * @property {string[]} [require] capabilities without which the clip does not bind
 * @property {{ armed?: boolean, hasGraspers?: boolean, hasNeck?: boolean, legs?: [number, number], upright?: boolean }} [when]
 * @property {ChannelDef[]} channels
 * @property {{ t: number, name: string }[]} [events]
 */

/** Body length (m) at which a clip's duration is as written: about the size of the reference bodies. */
export const REF_LENGTH = 0.6;

/**
 * Keys written as [t, value] pairs: `keys([0, 0], [0.3, 1], [1, 0])`.
 * @param {...[number, number]} k
 * @returns {Keys}
 */
export const keys = (...k) => k;

/**
 * A pulse: 0, rising to `v` by `a`, held to `b`, back to 0 at `c`.
 * @param {number} v @param {number} a @param {number} b @param {number} c
 * @returns {Keys}
 */
export const pulse = (v, a, b, c) => [[0, 0], [a, v], [b, v], [c, 0], ...(c < 1 ? /** @type {Keys} */ ([[1, 0]]) : [])];

/**
 * @typedef {object} Channel
 * @property {ChannelDef["select"]} select
 * @property {string} space
 * @property {string} target
 * @property {"add" | "override"} mode
 * @property {{ x?: (t: number) => number, y?: (t: number) => number, z?: (t: number) => number }} pos
 * @property {{ pitch?: (t: number) => number, yaw?: (t: number) => number, roll?: (t: number) => number }} rot
 * @property {Record<string, (t: number) => number>} ports
 * @property {((t: number) => number) | undefined} stretch
 * @property {[number, number, number] | null} point
 * @property {{ target: string, share: (t: number) => number } | null} onto
 * @property {(t: number) => number} weight
 */

/**
 * @typedef {object} Clip
 * @property {string} name
 * @property {number} duration
 * @property {boolean} loop
 * @property {boolean} beat
 * @property {"locomote" | "planted" | "free"} legs
 * @property {number} blendIn
 * @property {number} blendOut
 * @property {string[]} require
 * @property {NonNullable<ClipDef["when"]>} when
 * @property {Channel[]} channels
 * @property {{ t: number, name: string }[]} events
 */

/** @param {Keys | undefined} k */
const curve = (k) => (k ? keyed(k) : undefined);

/**
 * Check and compile a clip definition. Throws on a definition that names an unknown cap, space or port, or keys out
 * of order, so a typo fails at load, not silently at play.
 * @param {ClipDef} def
 * @returns {Readonly<Clip>}
 */
export function clip(def) {
  const where = `clip ${def.name}`;
  if (!(def.duration > 0)) throw new Error(`${where}: duration must be positive`);
  for (const c of def.require ?? []) if (!CAPS.includes(c)) throw new Error(`${where}: unknown required cap ${c}`);
  /** @param {Keys | undefined} k @param {string} what */
  const check = (k, what) => {
    if (!k) return;
    for (let i = 0; i < k.length; i++) {
      if (k[i][0] < 0 || k[i][0] > 1) throw new Error(`${where}: ${what} key time ${k[i][0]} outside 0..1`);
      if (i && k[i][0] <= k[i - 1][0]) throw new Error(`${where}: ${what} keys out of order`);
    }
  };
  const channels = def.channels.map((ch, i) => {
    const w = `${where} channel ${i}`;
    if (!CAPS.includes(ch.select.cap)) throw new Error(`${w}: unknown cap ${ch.select.cap}`);
    const space = ch.space ?? "rest";
    if (!SPACES.includes(space)) throw new Error(`${w}: unknown space ${space}`);
    for (const [a, k] of Object.entries(ch.pos ?? {})) check(k, `${w} pos.${a}`);
    for (const [a, k] of Object.entries(ch.rot ?? {})) check(k, `${w} rot.${a}`);
    /** @type {Record<string, (t: number) => number>} */
    const ports = {};
    for (const [p, k] of Object.entries(ch.ports ?? {})) {
      if (!PORTS.includes(p)) throw new Error(`${w}: unknown port ${p}`);
      check(k, `${w} port ${p}`);
      ports[p] = keyed(k);
    }
    check(ch.stretch, `${w} stretch`);
    check(ch.weight, `${w} weight`);
    return Object.freeze({
      select: ch.select,
      space,
      target: ch.target ?? "focus",
      stretch: curve(ch.stretch),
      point: ch.point ?? null,
      onto: ch.onto ? { target: ch.onto.target, share: keyed(ch.onto.share) } : null,
      mode: ch.mode ?? (space === "rest" || space === "size" ? "add" : "override"),
      pos: { x: curve(ch.pos?.x), y: curve(ch.pos?.y), z: curve(ch.pos?.z) },
      rot: { pitch: curve(ch.rot?.pitch), yaw: curve(ch.rot?.yaw), roll: curve(ch.rot?.roll) },
      ports,
      weight: ch.weight ? keyed(ch.weight) : () => 1,
    });
  });
  return Object.freeze({
    name: def.name,
    duration: def.duration,
    loop: def.loop ?? false,
    beat: def.beat ?? false,
    legs: def.legs ?? "locomote",
    blendIn: def.blend?.in ?? 0.15,
    blendOut: def.blend?.out ?? 0.2,
    require: def.require ?? [],
    when: def.when ?? {},
    channels,
    events: (def.events ?? []).slice().sort((a, b) => a.t - b.t),
  });
}

/**
 * A wave for a loop, that ends where it begins: `n` swings of `v` about `mid`, `at` of the way through one as it starts.
 * @param {number} v @param {number} [n] @param {number} [at] 0..1 @param {number} [mid]
 * @returns {Keys}
 */
export const wave = (v, n = 1, at = 0, mid = 0) => Array.from({ length: 8 * n + 1 }, (_, i) => [i / (8 * n), mid + v * Math.sin(2 * Math.PI * (i / 8 + at))]);
/** One value throughout. @param {number} v @returns {Keys} */
export const flat = (v) => [[0, v], [1, v]];

/**
 * Free hands on their way: keys of `[t, ahead, out, up]`, as shares of the reach from the shoulder, out to each hand's own side.
 * @param {"left" | "right" | "both"} side @param {[number, number, number, number][]} at @param {{ grip?: Keys, weight?: Keys, point?: [number, number, number], onto?: ChannelDef["onto"] }} [o]
 * @returns {ChannelDef}
 */
export const hands = (side, at, o = {}) => ({
  select: side === "both" ? { cap: "grasper" } : { cap: "grasper", side },
  space: "reach",
  pos: { x: at.map((k) => [k[0], k[1]]), y: at.map((k) => [k[0], k[2]]), z: at.map((k) => [k[0], k[3]]) },
  ...(o.grip ? { ports: { grip: o.grip } } : {}),
  ...(o.weight ? { weight: o.weight } : {}),
  ...(o.point ? { point: o.point } : {}),
  ...(o.onto ? { onto: o.onto } : {}),
});
/** The body as a whole: hops, leaps ahead (only while it is off the ground, or its feet slide), squash and stretch, and its tips and spins about the feet. @param {{ hop?: Keys, ahead?: Keys, stretch?: Keys, pitch?: Keys, roll?: Keys, yaw?: Keys }} o @returns {ChannelDef} */
export const whole = (o) => ({ select: { cap: "whole" }, space: "size", ...(o.hop || o.ahead ? { pos: { ...(o.ahead ? { x: o.ahead } : {}), ...(o.hop ? { z: o.hop } : {}) } } : {}), ...(o.stretch ? { stretch: o.stretch } : {}), rot: { ...(o.pitch ? { pitch: o.pitch } : {}), ...(o.roll ? { roll: o.roll } : {}), ...(o.yaw ? { yaw: o.yaw } : {}) } });
/** The trunk over its feet: stooped (`bow` over 0) or thrown back (under it), turned, tipped, and moved ahead, aside and up. @param {{ bow?: Keys, twist?: Keys, roll?: Keys, ahead?: Keys, side?: Keys, up?: Keys }} o @returns {ChannelDef} */
export const trunk = (o) => ({ select: { cap: "spine" }, space: "size", pos: { ...(o.ahead ? { x: o.ahead } : {}), ...(o.side ? { y: o.side } : {}), ...(o.up ? { z: o.up } : {}) }, rot: { ...(o.bow ? { pitch: o.bow } : {}), ...(o.twist ? { yaw: o.twist } : {}), ...(o.roll ? { roll: o.roll } : {}) } });
/** The head's turns: nose down, to the left, and tipped to the right. @param {{ pitch?: Keys, yaw?: Keys, roll?: Keys }} rot @returns {ChannelDef} */
export const head = (rot) => ({ select: { cap: "head" }, space: "size", rot });
/** The tail raised (under 0) or hung (over it), and swung to the left. @param {{ pitch?: Keys, yaw?: Keys }} rot @returns {ChannelDef} */
export const tail = (rot) => ({ select: { cap: "tail" }, space: "size", rot });
/** The mouth. @param {{ open?: Keys, snarl?: Keys }} ports @returns {ChannelDef} */
export const mouth = (ports) => ({ select: { cap: "mouth" }, ports: /** @type {Record<string, Keys>} */ (ports) });
/** The eyes. @param {{ blink?: Keys, squint?: Keys }} ports @returns {ChannelDef} */
export const eyes = (ports) => ({ select: { cap: "eye" }, ports: /** @type {Record<string, Keys>} */ (ports) });
