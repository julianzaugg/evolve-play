// @ts-check
// The clip player (docs/design/animation-clips.md, "The runtime"): binds clips to one creature's rig, plays them as
// layers with blend envelopes, and turns them each frame into an `AnimFrame` the rig meets (`BodyRig.update`'s
// `input.anim`): additive head turns, a body drop or lift, goals for the mouth given relative to where locomotion put it
// (an offset, a share of the way to the ground or to a target, so nothing feeds back from last frame), a look target,
// port values and whether the feet stay planted. Render-side: it never touches the simulation, and its randomness is its
// own generator seeded from the creature (for idle choices), never the core's.

import { ACTIONS } from "./library.js";
import { REF_LENGTH } from "./clip.js";
import { smoothstep } from "../body-rig/curves.js";

/** @typedef {import("./clip.js").Clip} Clip */
/** @typedef {import("../body-rig/math.js").Vec3} Vec3 */

/**
 * What the rig is asked to meet this frame.
 * @typedef {object} AnimFrame
 * @property {{ pitch: number, yaw: number, roll: number }} head additive turns of the head (radians; pitch nose down)
 * @property {number} drop how far the body lowers (metres; negative lifts)
 * @property {{ offset: Vec3, ground: number, toward: number, target: Vec3 | null, weight: number, nod?: boolean }} mouth the mouth's goal:
 *   locomotion's mouth point moved by `offset` (metres, heading frame), then `ground` of the way to the ground, then
 *   `toward` of the way to `target`; `weight` 0 leaves the mouth where locomotion put it; `nod`: the head turns towards the target too
 * @property {{ target: Vec3 | null, weight: number }} look
 * @property {Record<string, number>} ports
 * @property {"locomote" | "planted" | "free"} legs
 * @property {string[]} events events whose time passed this frame
 * @property {{ bow: number, arch: number, twist: number, roll: number, ahead: number, side: number, up: number }} [trunk] how the trunk is held over
 *   planted feet: how far it stoops (0..1 of what it can), is thrown back, turned at the waist (left) and tipped (to its
 *   right), radians, and how far it goes ahead and to the left, metres
 *   and up on its legs or down on its haunches (`up`), level
 * @property {{ lift: number, wag: number }} [tail] how far the tail is raised and swung to the left, radians
 * @property {{ side: number, at: Vec3, weight: number, shut: number | null, point: Vec3 | null, onto?: { p: Vec3, share: number } | null }[]} [hands] where free hands go: `side` 1 the left ones, -1 the
 *   right, 0 all; `at` ahead of the shoulder, out to its own side and up, as shares of the reach; a later one goes over an earlier
 * @property {Whole} [whole] what is done to the body as drawn, feet and all: the caller's to lay on (`wholeMatrix` in whole.js)
 */
/** @typedef {{ hop: number, ahead: number, stretch: number, pitch: number, roll: number, yaw: number }} Whole up and ahead, metres; taller by a share; nose down, to the right and to the left about the feet, radians */

/** The most a body is squashed, stretched, and its head turned, whatever is asked. */
const SQUASH = 0.32;
const STRETCH = 0.38;
/** An angle within half a turn either way. */
const round = (/** @type {number} */ a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const HEAD_MOST = Object.freeze({ pitch: 1.15, yaw: 1.25, roll: 0.75 });
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));

/** A frame that asks for nothing. @returns {AnimFrame} */
export const stillFrame = () => ({
  head: { pitch: 0, yaw: 0, roll: 0 },
  drop: 0,
  mouth: { offset: [0, 0, 0], ground: 0, toward: 0, target: null, weight: 0 },
  look: { target: null, weight: 0 },
  ports: {},
  legs: "locomote",
  events: [],
});

/**
 * The capabilities a rig's body has, for binding (`require`, channel selection).
 * @param {import("../body-rig/rig.js").BodyRig} rig
 */
export function capabilitiesOf(rig) {
  const an = rig.anatomy;
  /** @type {Set<string>} */
  const caps = new Set(["root", "whole", "head", "spine"]);
  if (rig.neckChain && rig.neckChain.length >= 2) caps.add("neck");
  if (an.mouth && an.mouth.muzzle) caps.add("mouth");
  if (an.parts.some((p) => p.kind === "eye")) caps.add("eye");
  if (rig.hands.length || rig.hold?.armed || rig.hold?.raises.length) caps.add("grasper");
  if (rig.feet.length) caps.add("foot");
  if (rig.stride && rig.stride.tailK.length) caps.add("tail");
  if (rig.wings.length) caps.add("wing");
  if (rig.fins.length) caps.add("fin");
  return caps;
}

/**
 * Whether a clip binds to a body with these capabilities.
 * @param {Readonly<Clip>} clip
 * @param {Set<string>} caps
 * @param {import("../body-rig/rig.js").BodyRig} rig
 */
export function binds(clip, caps, rig) {
  if (!clip.require.every((c) => caps.has(c))) return false;
  const w = clip.when;
  // Whether it has anything to take hold with that it need not stand on.
  if (w.armed !== undefined && w.armed !== !!rig.hold?.armed) return false;
  if (w.hasGraspers !== undefined && w.hasGraspers !== caps.has("grasper")) return false;
  if (w.hasNeck !== undefined && w.hasNeck !== caps.has("neck")) return false;
  if (w.legs && (rig.feet.length < w.legs[0] || rig.feet.length > w.legs[1])) return false;
  return true;
}

/** A small seeded generator (mulberry32), render-side. @param {number} seed */
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @typedef {object} Layer
 * @property {Readonly<Clip>} clip
 * @property {string} action
 * @property {boolean} whole whether what is under it is laid aside (ACTIONS' whole)
 * @property {number} level 0, 1 or 2 (ACTIONS' layer)
 * @property {number} time seconds since it started
 * @property {number} span the clip's length on this body, seconds
 * @property {number | null} stopping seconds since it was asked to stop (a loop's fade), or null
 * @property {number} lastU normalised time last frame, for events
 */

export class AnimPlayer {
  /**
   * @param {import("../body-rig/rig.js").BodyRig} rig
   * @param {{ seed?: number }} [opts]
   */
  constructor(rig, opts = {}) {
    this.rig = rig;
    this.caps = capabilitiesOf(rig);
    this.random = generator(opts.seed ?? 1);
    /** @type {Layer[]} */
    this.layers = [];
    /** Named points in the world clips aim at (`focus` by default). @type {Record<string, Vec3>} */
    this.targets = {};
    /** How strongly it acts: the turns, leans, hops and squashes of every clip times this. 1 for a body seen from near. */
    this.strength = 1;
    /** The time all who dance together share, seconds: its own unless somebody keeps it for them. */
    this.clock = 0;
    /** The clock factor: a big creature plays a clip more slowly (dynamic similarity). */
    this.timeScale = Math.sqrt(Math.max(rig.L, 0.05) / REF_LENGTH);
  }

  /**
   * Start an action: the first of its clips that binds, chosen by weight among those that bind with weight. Returns the
   * clip's name, or null if nothing binds. A new action replaces the one playing on its level (which fades out).
   * @param {string} action
   * @param {number} [span] seconds it is to take, for what two do together: else by the body's own length
   * @returns {string | null}
   */
  play(action, span = 0) {
    const a = ACTIONS[action];
    if (!a) throw new Error(`unknown action ${action}`);
    const bound = a.choices.filter((c) => binds(c.clip, this.caps, this.rig));
    if (!bound.length) return null;
    const weighted = bound.filter((c) => c.weight > 0);
    let pick = bound[0];
    if (weighted.length) {
      const total = weighted.reduce((s, c) => s + c.weight, 0);
      let r = this.random() * total;
      pick = weighted.find((c) => (r -= c.weight) < 0) ?? weighted[weighted.length - 1];
    }
    for (const l of this.layers) if (l.level === a.layer && l.stopping === null) l.stopping = 0;
    this.layers.push({ clip: pick.clip, action, whole: !!a.whole, level: a.layer, time: 0, span: span || pick.clip.duration * (pick.clip.beat ? 1 : this.timeScale), stopping: null, lastU: 0 });
    this.layers.sort((x, y) => x.level - y.level);
    return pick.clip.name;
  }

  /** Fade out every layer playing an action. @param {string} action */
  stop(action) {
    for (const l of this.layers) if (l.action === action && l.stopping === null) l.stopping = 0;
  }

  /**
   * Keep a loop in step with something that comes round every so many seconds: `u`, where in the clip it should be now. It is
   * brought there little by little.
   * @param {string} action @param {number} period seconds @param {number} u 0..1 @param {number} dt
   */
  pace(action, period, u, dt) {
    for (const l of this.layers) {
      if (l.action !== action || l.stopping !== null || l.clip.beat) continue;
      const now = l.time / l.span;
      const off = u - now;
      l.span = period;
      l.time = (now + (off - Math.round(off)) * Math.min(1, 3 * dt)) * period;
    }
  }

  /** Whether an action is playing (and not fading out). @param {string} action */
  playing(action) {
    return this.layers.some((l) => l.action === action && l.stopping === null);
  }

  /** The level-2 action playing, if any. */
  get busy() {
    return this.layers.some((l) => l.level === 2 && l.stopping === null);
  }

  /**
   * The envelope of a layer: in over blendIn, out over blendOut before a one-shot's end or after a stop.
   * @param {Layer} l
   */
  envelope(l) {
    const c = l.clip;
    const inW = c.blendIn > 0 ? smoothstep(0, c.blendIn, l.time) : 1;
    let outW = 1;
    if (!c.loop) outW = c.blendOut > 0 ? smoothstep(0, c.blendOut, l.span - l.time) : l.time < l.span ? 1 : 0;
    if (l.stopping !== null) outW = Math.min(outW, 1 - smoothstep(0, Math.max(c.blendOut, 1e-3), l.stopping));
    return inW * outW;
  }

  /**
   * Advance the layers and build this frame's goals.
   * @param {number} dt seconds
   * @returns {AnimFrame}
   */
  update(dt) {
    const L = this.rig.L;
    const S = this.strength;
    const f = stillFrame();
    const trunk = (f.trunk = { bow: 0, arch: 0, twist: 0, roll: 0, ahead: 0, side: 0, up: 0 });
    const tail = (f.tail = { lift: 0, wag: 0 });
    const whole = (f.whole = { hop: 0, ahead: 0, stretch: 0, pitch: 0, roll: 0, yaw: 0 });
    f.hands = [];
    this.clock += dt;
    for (const l of this.layers) {
      l.time += dt;
      if (l.stopping !== null) l.stopping += dt;
    }
    this.layers = this.layers.filter((l) => {
      if (l.stopping !== null && l.stopping >= Math.max(l.clip.blendOut, 1e-3)) return false;
      return l.clip.loop || l.time < l.span;
    });
    /** How much of what goes on underneath is left by what takes the whole body. */
    const left = 1 - Math.max(0, ...this.layers.map((l) => (l.whole ? this.envelope(l) : 0)));
    for (const l of this.layers) {
      const env = this.envelope(l) * (l.level === 1 ? left : 1);
      const raw = (l.clip.beat ? this.clock : l.time) / l.span;
      const u = l.clip.loop ? raw - Math.floor(raw) : Math.min(1, raw);
      // Events whose time passed (a loop wraps).
      for (const e of l.clip.events) {
        const passed = l.clip.loop && u < l.lastU ? e.t > l.lastU || e.t <= u : e.t > l.lastU && e.t <= u;
        if (passed && l.stopping === null) f.events.push(e.name);
      }
      l.lastU = u;
      if (env <= 0) continue;
      if (l.clip.legs !== "locomote" && env > 0.05) f.legs = l.clip.legs;
      for (const ch of l.clip.channels) {
        if (!this.caps.has(ch.select.cap)) continue;
        const w = env * ch.weight(u);
        if (w <= 0) continue;
        const cap = ch.select.cap;
        // Ports: each layer overrides the ones below it by its weight.
        for (const [p, fn] of Object.entries(ch.ports)) f.ports[p] = (f.ports[p] ?? 0) * (1 - w) + fn(u) * w;
        const target = this.targets[ch.target] ?? null;
        if (ch.space === "look") {
          if (target) {
            f.look.target = target;
            f.look.weight = f.look.weight * (1 - w) + w;
          }
          continue;
        }
        if (cap === "head" || cap === "neck") {
          f.head.pitch += (ch.rot.pitch?.(u) ?? 0) * w * S;
          f.head.yaw += (ch.rot.yaw?.(u) ?? 0) * w * S;
          f.head.roll += (ch.rot.roll?.(u) ?? 0) * w * S;
        } else if (cap === "whole") {
          whole.hop += (ch.pos.z?.(u) ?? 0) * L * w * S;
          whole.ahead += (ch.pos.x?.(u) ?? 0) * L * w;
          whole.stretch += (ch.stretch?.(u) ?? 0) * w * S;
          whole.pitch += (ch.rot.pitch?.(u) ?? 0) * w * S;
          // Right round is where it began: so it neither unwinds as the clip fades nor goes further the stronger it is done.
          const roll = round(ch.rot.roll?.(u) ?? 0);
          whole.roll += roll * w * (S + (1 - S) * smoothstep(0.4, 0.9, Math.abs(roll)));
          whole.yaw += round(ch.rot.yaw?.(u) ?? 0) * w;
        } else if (cap === "root" || cap === "spine") {
          // A root's z in body lengths: down is a drop.
          if (cap === "spine") trunk.up += (ch.pos.z?.(u) ?? 0) * L * w;
          else f.drop += -(ch.pos.z?.(u) ?? 0) * L * w * S;
          trunk.ahead += (ch.pos.x?.(u) ?? 0) * L * w * S;
          trunk.side += (ch.pos.y?.(u) ?? 0) * L * w * S;
          const p = (ch.rot.pitch?.(u) ?? 0) * w * S;
          // Bowed deeper, all look alike: it grows less than the rest.
          trunk.bow += Math.max(0, p) / Math.sqrt(Math.max(S, 1));
          trunk.arch += Math.max(0, -p);
          trunk.twist += (ch.rot.yaw?.(u) ?? 0) * w * S;
          trunk.roll += (ch.rot.roll?.(u) ?? 0) * w * S;
        } else if (cap === "tail") {
          tail.lift += -(ch.rot.pitch?.(u) ?? 0) * w * S;
          tail.wag += (ch.rot.yaw?.(u) ?? 0) * w * S;
        } else if (cap === "grasper") {
          const side = ch.select.side === "left" ? 1 : ch.select.side === "right" ? -1 : 0;
          if (ch.space === "reach") {
            const share = ch.onto ? Math.max(0, Math.min(1, ch.onto.share(u))) : 0;
            /** @type {(which: string, side: number) => void} */
            const send = (which, side) => {
              const p = ch.onto && this.targets[which];
              f.hands?.push({ side, at: [ch.pos.x?.(u) ?? 0, ch.pos.y?.(u) ?? 0, ch.pos.z?.(u) ?? 0], weight: w, shut: ch.ports.grip?.(u) ?? null, point: ch.point, onto: p ? { p, share } : null });
            };
            // Where there is a place for each hand (`palms left` and `palms right` for `palms`), each goes to its own.
            const to = ch.onto?.target ?? "";
            if (!side && this.targets[`${to} left`]) {
              send(`${to} left`, 1);
              send(`${to} right`, -1);
            } else send(to, side);
          }
        } else if (cap === "mouth") {
          const m = f.mouth;
          if (ch.space === "ground") {
            m.ground = m.ground * (1 - w) + (ch.pos.z?.(u) ?? 0) * w;
            m.offset = [m.offset[0] + (ch.pos.x?.(u) ?? 0) * L * w, m.offset[1] + (ch.pos.y?.(u) ?? 0) * L * w, m.offset[2]];
            m.weight = Math.max(m.weight, w);
          } else if (ch.space === "target") {
            if (target) {
              m.target = target;
              m.toward = m.toward * (1 - w) + (ch.pos.x?.(u) ?? 0) * w;
              m.weight = Math.max(m.weight, w);
            }
          } else if (ch.pos.x || ch.pos.y || ch.pos.z) {
            m.offset = [m.offset[0] + (ch.pos.x?.(u) ?? 0) * L * w, m.offset[1] + (ch.pos.y?.(u) ?? 0) * L * w, m.offset[2] + (ch.pos.z?.(u) ?? 0) * L * w];
            m.weight = Math.max(m.weight, w);
          }
        }
      }
    }
    for (const k of /** @type {const} */ (["pitch", "yaw", "roll"])) f.head[k] = clamp(f.head[k], -HEAD_MOST[k], HEAD_MOST[k]);
    // Bowed and thrown back at once, the one takes from the other.
    [trunk.bow, trunk.arch] = [clamp(trunk.bow - trunk.arch, 0, 1), clamp(trunk.arch - trunk.bow, 0, 0.9)];
    trunk.twist = clamp(trunk.twist, -0.9, 0.9);
    trunk.roll = clamp(trunk.roll, -0.4, 0.4);
    whole.stretch = clamp(whole.stretch, -SQUASH, STRETCH);
    whole.hop = Math.max(0, whole.hop);
    return f;
  }
}
