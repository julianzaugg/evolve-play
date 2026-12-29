// @ts-check
// The parts' own small motions, from what the body does: an ear that flicks back as the head starts forward, a tail that
// swings behind a turn, a wing that opens to run and beats, a jaw that opens to bite, a snarl, a sniff, a gill that breathes.
// A part says only the names of its ports (docs/design/rigblocks.md, "Ports"); this says what moves each kind of port, once,
// for every part that has one. Anything loose is a spring thrown by the bone it stands on, as the body's own free bones are
// (`swing.js`), so it lags, overshoots and settles; the rest follow the rig.
//
// Render-side: no three. Deterministic: each part's idle twitches come from its own stream.

import { Rng } from "../../core/rng.js";
import { clamp, lerp, qconj, qrot } from "./math.js";
import { SecondOrder, sizeTempo } from "./second-order.js";

/** @typedef {import("./rig.js").BodyRig} BodyRig */
/** @typedef {import("./math.js").Vec3} Vec3 */

/**
 * A part that moves: a name to ask for it by, the bone it stands on, its side of the body, and its ports.
 * @typedef {{ key: string, bone: number, side?: number, ports: string[], kind?: "hand" | "foot" | "mouth" | "wing" }} Movable
 */

/**
 * How a loose port is thrown: its spring (Hz, damping), how much by the bone's own starts and stops ahead, sideways and up,
 * where it rests, how far it goes each way, and whether it twitches when nothing happens.
 * @type {Readonly<Record<string, { hz: number, damp: number, by: Vec3, rest: number, to: [number, number], twitch: number }>>}
 */
const LOOSE = Object.freeze({
  flick: { hz: 2.2, damp: 0.32, by: [0.5, 0, 0.35], rest: 0.08, to: [-0.25, 1], twitch: 0.75 },
  swing: { hz: 1.1, damp: 0.3, by: [0, 1.1, 0], rest: 0, to: [-1, 1], twitch: 0.25 },
  strike: { hz: 1.4, damp: 0.4, by: [0.35, 0, 0.3], rest: 0.12, to: [-0.1, 1], twitch: 0 },
});

/** How fast a part feels its bone thrown, 1/s: slower than a frame, or every step and every tick of the simulation is a kick. */
const FELT = 14;
/** How a soft part curls after what is asked of it: Hz, and critically damped, so it trails and never shakes. */
const CURL = Object.freeze({ hz: 0.6, damp: 1 });
/**
 * How a wing beats, in beats a second and as a share of its whole stroke: on land nothing flies, so it is held out for
 * balance at a run and only dips; shown off it beats slowly; in water it drives the body.
 */
const BEAT = Object.freeze({ run: { hz: 0.8, by: 0.12 }, show: { hz: 1.3, by: 0.4 }, swim: { hz: 1.6, by: 0.6 } });
/** How much a wing with no fold of its own stirs at rest. */
const STIR = 0.05;

/** How far a trunk or a feeler is curled at rest. */
const CURLED = 0.32;

/** Seconds between idle twitches, least and most. */
const TWITCH = Object.freeze([2.5, 9]);

/** @typedef {{ m: Movable, springs: Map<string, SecondOrder>, rng: Rng, next: number, pulse: number, was: Vec3 | null, v: Vec3, a: Vec3 }} Mover */

export class PartPorts {
  /**
   * @param {BodyRig} rig
   * @param {Movable[]} parts
   * @param {string} [seed]
   */
  constructor(rig, parts, seed = "parts") {
    this.rig = rig;
    this.time = 0;
    this.beat = 0;
    this.open = 0;
    /** How far a beat goes now. */
    this.stroke = STIR;
    const tempo = (this.tempo = sizeTempo(rig.L));
    /** @type {Mover[]} */
    this.movers = parts.map((m, i) => {
      const rng = new Rng(`${seed}:${m.key}:${i}`);
      const springs = new Map(m.ports.filter((p) => LOOSE[p]).map((p) => [p, new SecondOrder(LOOSE[p].hz * tempo, LOOSE[p].damp, 0, LOOSE[p].rest)]));
      if (m.ports.includes("curl")) springs.set("curl", new SecondOrder(CURL.hz * tempo, CURL.damp, 0, CURLED));
      return { m, springs, rng, next: rng.range(0.5, TWITCH[1]), pulse: 0, was: null, v: [0, 0, 0], a: [0, 0, 0] };
    });
    /** Each part's port values, by its name. @type {Map<string, Record<string, number>>} */
    this.values = new Map(parts.map((m) => [m.key, {}]));
  }

  /**
   * The ports as the body moves now; call it after the rig's own frame.
   * @param {number} dt seconds
   */
  update(dt) {
    const { rig, tempo } = this;
    this.time += dt;
    const fast = clamp(Math.abs(rig.speed) / Math.max(1e-6, rig.maxSpeed), 0, 1);
    // Wings open for a run, a display or a swim, and beat as each asks (`BEAT`).
    const ports = rig.ports ?? {};
    const run = clamp((fast - 0.6) / 0.3, 0, 1);
    const raise = ports.raise ?? 0;
    const spread = Math.max(run, raise, rig.afloat);
    this.open += (spread - this.open) * (1 - Math.exp(-3.5 * dt));
    const hz = lerp(lerp(BEAT.run.hz, BEAT.show.hz, raise), BEAT.swim.hz * (0.6 + 0.8 * fast), rig.afloat);
    const by = lerp(Math.max(STIR, BEAT.run.by * run, BEAT.show.by * raise), BEAT.swim.by, rig.afloat);
    this.stroke += (by - this.stroke) * (1 - Math.exp(-3.5 * dt));
    this.beat += dt * tempo * hz;
    for (const mover of this.movers) {
      const { m } = mover;
      const out = /** @type {Record<string, number>} */ (this.values.get(m.key));
      const thrown = this.thrown(mover, dt);
      if ((mover.next -= dt) <= 0) {
        mover.next = mover.rng.range(TWITCH[0], TWITCH[1]);
        mover.pulse = 1;
      }
      mover.pulse = Math.max(0, mover.pulse - 5 * tempo * dt);
      for (const port of m.ports) out[port] = this.value(mover, port, thrown, dt);
    }
  }

  /** How hard the bone under a part is thrown, in the bone's own frame: ahead, to its left and up, of what the walk throws it. @param {Mover} mover @param {number} dt @returns {Vec3} */
  thrown(mover, dt) {
    const { rig } = this;
    const b = mover.m.bone;
    const p = rig.P[b];
    /** @type {Vec3} */
    let a = [0, 0, 0];
    if (mover.was && dt > 0) {
      const v = /** @type {Vec3} */ ([0, 1, 2].map((i) => (p[i] - /** @type {Vec3} */ (mover.was)[i]) / dt));
      const g = 9.81 * rig.L * 2.5;
      const now = /** @type {Vec3} */ ([0, 1, 2].map((i) => clamp((v[i] - mover.v[i]) / dt / g + (0.12 * v[i]) / rig.L, -2, 2)));
      const k = 1 - Math.exp(-FELT * dt);
      mover.a = a = /** @type {Vec3} */ (mover.a.map((x, i) => x + (now[i] - x) * k));
      mover.v = v;
    }
    mover.was = [...p];
    const [x, y, z] = qrot(qconj(rig.Q[b]), a);
    // Turning throws what trails behind to the outside.
    return [x, y - 0.35 * rig.omega, z];
  }

  /** @param {Mover} mover @param {string} port @param {Vec3} thrown @param {number} dt */
  value(mover, port, thrown, dt) {
    const { rig, tempo } = this;
    const ports = rig.ports ?? {};
    const loose = LOOSE[port];
    if (loose) {
      const side = port === "swing" ? 1 : 0;
      // A tail also goes from side to side with the steps.
      const walk = side && rig.stride ? 0.3 * Math.min(1, Math.abs(rig.speed) / (0.3 * rig.L)) * Math.sin(2 * Math.PI * rig.stride.clock) : 0;
      const idle = side ? 0.12 * Math.sin(1.3 * this.time) : 0;
      const pushed = loose.by[0] * thrown[0] + loose.by[1] * thrown[1] + loose.by[2] * thrown[2];
      const want = loose.rest + pushed + walk + idle + loose.twitch * (mover.pulse > 0.5 ? 1 : 0);
      return clamp(/** @type {SecondOrder} */ (mover.springs.get(port)).update(dt, clamp(want, 2 * loose.to[0], 2 * loose.to[1])), loose.to[0], loose.to[1]);
    }
    const jaw = rig.jaw;
    switch (port) {
      case "open":
        // A pincer is a hand: it shuts to hold.
        return mover.m.kind === "hand" ? 1 - this.grip(mover.m) : jaw;
      case "grip":
        return this.grip(mover.m);
      case "snarl":
        return Math.max(ports.snarl ?? 0, rig.bite, 0.5 * (ports.squint ?? 0));
      case "fill":
        return clamp(0.8 * jaw + 0.06 * (1 + Math.sin(2 * this.time)), 0, 1);
      case "blink":
        return rig.gaze.blink;
      case "frown":
        return Math.max(ports.snarl ?? 0, rig.hold.busy ? 0.4 : 0);
      case "flap":
        // Skin wings beat from the shoulder once they are open; one with no fold of its own always stirs a little.
        return (mover.m.ports.includes("fold") || mover.m.ports.includes("spread") ? this.open : 1) * this.stroke * Math.sin(2 * Math.PI * this.beat);
      case "fold":
        return mover.m.kind === "wing" ? 1 - this.open : 0.25 + 0.2 * Math.sin(0.9 * this.time) - 0.45 * (ports.raise ?? 0);
      case "spread":
        return this.open;
      case "raise":
        return ports.raise ?? 0;
      case "sniff":
        // Two quick breaths, and a rest.
        return Math.max(0, Math.sin(9 * tempo * this.time)) * (Math.sin(1.1 * this.time) > 0.3 ? 1 : 0.15);
      case "close":
        return 0.25 + 0.25 * Math.sin(1.7 * this.time);
      case "uncoil":
        return Math.max(jaw, 0.08 * (1 + Math.sin(0.8 * this.time)));
      case "curl": {
        // A trunk or a feeler curls up at rest, straightens to feed, sways, and trails what its bone does.
        const want = CURLED + 0.22 * Math.sin(0.9 * this.time + (mover.m.side ?? 0)) + 0.4 * thrown[0] - 0.5 * jaw;
        return clamp(/** @type {SecondOrder} */ (mover.springs.get("curl")).update(dt, clamp(want, -0.5, 1.5)), 0, 1);
      }
      default:
        return 0;
    }
  }

  /** How far a hand is shut. @param {Movable} m */
  grip(m) {
    const part = this.rig.anatomy.bones[m.bone]?.part;
    const g = this.rig.hold.graspers.find((h) => h.part === part && h.part >= 0);
    const idle = 0.25 + 0.1 * Math.sin(0.9 * this.time + (m.side ?? 0));
    return g ? idle + (g.shut - idle) * g.weight : idle;
  }
}
