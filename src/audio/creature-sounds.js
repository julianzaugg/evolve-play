// @ts-check
// What the Creature stage sounds like: voices, bites, chewing, footfalls and the wind. Few sounds at a time, and quiet ones:
// one hears what is near and what matters, and a crowd is a murmur, not a din. Each creature's voice comes from its body
// and genes (`creature-voice.js`). This decides what is heard and how loud; a kit (`creature-kit-*.js`) makes the sounds.
// Render-side, and never changes the simulation.

import { DEATH } from "../core/stages/creature-agents.js";
import { YOUNG } from "../core/stages/creature-nests.js";
import { RateLimiter } from "./mix.js";
import { brush, voiceOf } from "./creature-voice.js";
import { ModelledKit } from "./creature-kit-modelled.js";

/** @typedef {import("../core/stages/creature.js").CreatureStage} CreatureStage */
/** @typedef {{ x: number, y: number, yaw: number }} Ear where one listens from, and which way one looks (chart heading) */
/** @typedef {import("./creature-kit-classic.js").CreatureKit} CreatureKit */

/** How far a sound carries, metres. */
const CARRIES = 38;
/** Least seconds between two sounds of a kind; others' calls are kept rare. */
const SPACING = { mine: 0.3, call: 1.7, bite: 0.12, hurt: 0.5, show: 0.6, death: 0.8, hatch: 1, step: 0.05 };
const MAX_VOICES = 12;

export class CreatureSounds {
  /** @param {import("./engine.js").AudioEngine} engine @param {CreatureStage} stage @param {CreatureKit} [kit] */
  constructor(engine, stage, kit = new ModelledKit(engine)) {
    this.kit = kit;
    this.engine = engine;
    this.stage = stage;
    this.limiter = new RateLimiter(SPACING, MAX_VOICES);
    this.munch = 0;
    this.beat = 0;
    /** Ground covered since each creature's last footfall, metres. */
    this.walked = new Float64Array(stage.agents.capacity);
  }

  /** While something loads: see `CreatureKit.prepare`. */
  prepare() {
    this.kit.prepare?.();
  }

  /** Change what the sounds are made with, in mid-play. @param {CreatureKit} kit */
  use(kit) {
    this.kit.stop();
    this.kit = kit;
    this.prepare();
  }

  /** @param {number} i a slot @returns {import("./creature-voice.js").Voice} */
  voice(i) {
    const A = this.stage.agents;
    return voiceOf(A.genomeOf(i), A.mass[i], A.meat[i]);
  }

  /** Loudness, side and distance of a place for the listener. @param {number} x @param {number} y @param {Ear} ear */
  place(x, y, ear) {
    const dx = x - ear.x;
    const dy = y - ear.y;
    const d = Math.hypot(dx, dy);
    const far = Math.min(1, d / CARRIES);
    const right = d > 0.5 ? (dx * Math.sin(ear.yaw) - dy * Math.cos(ear.yaw)) / d : 0;
    return { gain: (1 - far) ** 2 / (1 + d * 0.12), pan: right * 0.6 * Math.min(1, d / 4), far };
  }

  /** @param {readonly import("../core/stages/creature.js").CreatureEvent[]} events @param {Ear} ear */
  hear(events, ear) {
    const e = this.engine;
    if (!e.running) return;
    const s = this.stage;
    const A = s.agents;
    const now = e.now;
    for (const v of events) {
      if (!("x" in v)) continue;
      const { gain, pan, far } = this.place(v.x, v.y, ear);
      if (far >= 1) continue;
      const i = "id" in v ? s.slotOf(v.id) : -1;
      const mine = "id" in v && v.id === s.playerId;
      const at = (/** @type {number} */ level = 1) => ({ gain: level * gain, pan, far });
      if (v.type === "call" && i >= 0 && this.limiter.allow(mine ? "mine" : "call", now, 1.1)) {
        if (A.growth[i] < YOUNG) this.kit.whimper(this.voice(i), at(mine ? 0.5 : 0.3));
        else this.kit.call(this.voice(i), at(mine ? 0.6 : 0.34));
      } else if (v.type === "bite" && this.limiter.allow("bite", now, 0.2)) {
        this.kit.bite(at());
        const j = s.slotOf(v.target);
        if (j >= 0 && this.limiter.allow("hurt", now, 0.3)) this.kit.hurt(this.voice(j), at());
      } else if ((v.type === "hold" || v.type === "missed") && i >= 0 && this.limiter.allow("hold", now, 0.25)) {
        this.kit.grip(this.voice(i), at(), v.type === "hold", mine);
      } else if (v.type === "show" && i >= 0 && this.limiter.allow("show", now, 1.2)) {
        this.kit.display(this.voice(i), at(mine ? 0.7 : 0.45));
      } else if (v.type === "death" && this.limiter.allow("death", now, 1)) {
        this.kit.fall(at(), v.cause === DEATH.killed);
      } else if (v.type === "birth" && i >= 0 && this.limiter.allow("hatch", now, 0.8)) {
        this.kit.hatch(this.voice(i), at());
      } else if (v.type === "follow" && i >= 0 && v.leader === s.playerId) {
        this.kit.follow(this.voice(i), at());
      }
    }
  }

  /** One short breath drawn in through the nose. @param {number} x @param {number} y @param {Ear} ear */
  sniff(x, y, ear) {
    const e = this.engine;
    if (!e.running || !this.limiter.allow("sniff", e.now, 0.09)) return;
    const { gain, pan, far } = this.place(x, y, ear);
    if (far > 0.4) return;
    brush(e, 0.2 * gain, pan, 2300, 1.6, 0.075);
    brush(e, 0.09 * gain, pan, 3600, 2.4, 0.05, 0.02);
  }

  /** Footfalls of those near, by the ground each has covered this tick. @param {Ear} ear */
  steps(ear) {
    const e = this.engine;
    if (!e.running) return;
    const A = this.stage.agents;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || A.speed[i] < 0.05) continue;
      this.walked[i] += Math.hypot(A.x[i] - A.prevX[i], A.y[i] - A.prevY[i]);
      if (this.walked[i] < 0.2 + A.length[i] * A.size[i] * 0.5) continue;
      this.walked[i] = 0;
      const { gain, pan, far } = this.place(A.x[i], A.y[i], ear);
      if (far > 0.3) continue;
      const heft = Math.max(0, Math.min(1, 0.25 + 0.13 * Math.log2(Math.max(0.1, A.mass[i]))));
      const level = gain * (0.05 + 0.16 * heft) * (A.id[i] === this.stage.playerId ? 1.3 : 0.7);
      if (level < 0.01 || !this.limiter.allow("step", e.now, 0.08)) continue;
      this.kit.step({ gain: level, pan, far }, heft);
    }
  }

  /** Waking to a life: three soft notes, breathed rather than struck. */
  wake() {
    this.chord([220, 277, 330], 0.07, 0.16);
  }

  /** The end of one. */
  fall() {
    this.chord([220, 196, 147], 0.08, 0.34);
  }

  /** @param {number[]} notes @param {number} gain @param {number} apart */
  chord(notes, gain, apart) {
    const e = this.engine;
    const ctx = e.ctx;
    if (!ctx) return;
    notes.forEach((hz, k) => {
      const out = e.output(gain, (k - 1) * 0.25, 0.25);
      if (!out) return;
      const t = e.now + 0.02 + k * apart;
      for (const [m, level] of [[1, 1], [2, 0.18], [3, 0.05]]) {
        const o = ctx.createOscillator();
        o.frequency.value = hz * m;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level, t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 1.6);
      }
    });
  }

  /**
   * What goes on: the wind, one's own chewing, and a heartbeat when hunted.
   * @param {number} dt
   * @param {{ eating: boolean, danger: number }} now `danger` 0..1
   */
  update(dt, { eating, danger }) {
    const e = this.engine;
    if (!e.running) return;
    this.kit.breeze(dt);
    this.munch = eating ? this.munch - dt : 0;
    if (eating && this.munch <= 0) {
      const i = this.stage.slotOf(this.stage.playerId);
      this.munch = 0.52 + 0.14 * Math.abs(Math.sin(e.now * 7.7));
      this.kit.chew(i >= 0 && this.stage.agents.meat[i] > 0.5);
    }
    this.beat = danger > 0.05 ? this.beat - dt : 0;
    if (danger > 0.05 && this.beat <= 0) {
      this.beat = 0.95 - 0.45 * danger;
      this.kit.heartbeat(danger);
    }
  }
}
