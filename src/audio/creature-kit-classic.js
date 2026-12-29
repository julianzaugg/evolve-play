// @ts-check
// The creature sounds as they were first made, from live Web Audio voices (`creature-voice.js`). The game plays
// `creature-kit-modelled.js`; these are kept to compare with on `spikes/sound-lab.html` while that one is improved.
// Both kits answer the same calls, so `CreatureSounds` and the lab need not know which they hold.

import { brush, thud, utter } from "./creature-voice.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {import("./creature-voice.js").Voice} Voice */
/** @typedef {{ gain: number, pan: number, far: number }} At how loud, which side, and how far off (0 near .. 1) */

/**
 * @typedef {object} CreatureKit
 * @property {(v: Voice, at: At) => void} call to its own kind
 * @property {(v: Voice, at: At) => void} whimper a young one's cry for food
 * @property {(v: Voice, at: At) => void} hurt
 * @property {(at: At) => void} bite
 * @property {(v: Voice, at: At, held: boolean, mine: boolean) => void} grip a grab that takes hold, or misses
 * @property {(v: Voice, at: At) => void} display a threat
 * @property {(at: At, killed: boolean) => void} fall a body going down
 * @property {(v: Voice, at: At) => void} hatch
 * @property {(v: Voice, at: At) => void} follow agreeing to come along
 * @property {(at: At, heft: number) => void} step
 * @property {(meat: boolean) => void} chew one's own mouthful
 * @property {(danger: number) => void} heartbeat
 * @property {(dt: number) => void} breeze the open air, every frame
 * @property {() => void} stop silence what goes on by itself
 * @property {() => unknown} [prepare] work out ahead of time what would otherwise stall the first frame
 */

/** @implements {CreatureKit} */
export class ClassicKit {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    /** @type {{ source: AudioBufferSourceNode, gain: GainNode, filter: BiquadFilterNode } | null} */
    this.wind = null;
    this.clock = 0;
  }

  /** @param {Voice} v @param {At} at */
  call(v, { gain, pan, far }) {
    const long = 0.26 + 0.42 * v.size;
    const up = 1 + 0.5 * v.lilt;
    utter(this.engine, v, { time: 0, length: long, gain, pitch: [[0, 0.9], [0.35, up], [1, 0.95]], open: [[0, 0.1], [0.3, 0.8], [1, 0.2]] }, pan, far);
    utter(this.engine, v, { time: long * 1.12, length: long * 1.5, gain: gain * 0.9, pitch: [[0, 1], [0.25, up * 1.12], [0.7, up], [1, 0.75]], open: [[0, 0.2], [0.3, 1], [0.8, 0.7], [1, 0]] }, pan, far);
  }

  /** Small, bent notes. @param {Voice} v @param {At} at */
  whimper(v, { gain, pan, far }) {
    for (const [k, t] of [[1, 0], [1.08, 0.27], [0.96, 0.52]]) utter(this.engine, v, { time: t, length: 0.21, gain, pitch: [[0, 1.05 * k], [0.3, 1.45 * k], [1, 0.95 * k]], open: [[0, 0.1], [0.4, 0.9], [1, 0.3]] }, pan, far);
  }

  /** @param {Voice} v @param {At} at */
  hurt(v, { gain, pan, far }) {
    utter(this.engine, v, { time: 0.05, length: 0.2, gain: 0.42 * gain, pitch: [[0, 1.5], [0.2, 2], [1, 1.1]], open: [[0, 0.6], [0.3, 1], [1, 0.3]], growl: 0.2 }, pan, far);
  }

  /** @param {At} at */
  bite({ gain, pan }) {
    const e = this.engine;
    thud(e, 0.5 * gain, pan, 0.35);
    brush(e, 0.4 * gain, pan, 1100, 1.2, 0.05);
    brush(e, 0.22 * gain, pan, 1900, 2, 0.035, 0.045);
  }

  /** A clutch, and a grunt with the effort; a miss is only the swish of it. @param {Voice} v @param {At} at @param {boolean} held @param {boolean} mine */
  grip(v, { gain, pan, far }, held, mine) {
    const e = this.engine;
    brush(e, 0.4 * gain, pan, held ? 700 : 1500, 1, 0.08);
    if (!held) return;
    thud(e, 0.35 * gain, pan, 0.4);
    utter(e, v, { time: 0.03, length: 0.18, gain: (mine ? 0.4 : 0.25) * gain, pitch: [[0, 0.8], [1, 0.62]], open: [[0, 0.2], [0.4, 0.45], [1, 0]], growl: 0.7 }, pan, far);
  }

  /** @param {Voice} v @param {At} at */
  display(v, { gain, pan, far }) {
    utter(this.engine, v, { time: 0, length: 1.15, gain, pitch: [[0, 0.5], [0.3, 0.62], [1, 0.46]], open: [[0, 0], [0.35, 0.7], [1, 0.15]], growl: 1 }, pan, far);
  }

  /** @param {At} at @param {boolean} killed */
  fall({ gain, pan }, killed) {
    thud(this.engine, 0.6 * gain, pan, 0.9, killed ? 0.35 : 0);
    brush(this.engine, 0.18 * gain, pan, 600, 0.7, 0.3, 0.3);
  }

  /** @param {Voice} v @param {At} at */
  hatch(v, { gain, pan, far }) {
    const e = this.engine;
    brush(e, 0.3 * gain, pan, 2600, 3, 0.03);
    brush(e, 0.25 * gain, pan, 2100, 3, 0.03, 0.11);
    utter(e, v, { time: 0.3, length: 0.2, gain: 0.26 * gain, pitch: [[0, 1], [0.4, 1.4], [1, 1.1]], open: [[0, 0.1], [0.5, 0.8], [1, 0.2]] }, pan, far);
  }

  /** @param {Voice} v @param {At} at */
  follow(v, { gain, pan, far }) {
    utter(this.engine, v, { time: 0.1, length: 0.3, gain: 0.4 * gain, pitch: [[0, 0.9], [0.5, 1.15], [1, 1.3]], open: [[0, 0], [0.5, 0.4], [1, 0.1]] }, pan, far);
  }

  /** @param {At} at @param {number} heft */
  step({ gain, pan }, heft) {
    thud(this.engine, gain, pan, heft);
    brush(this.engine, gain * 0.35, pan, 1500 - 700 * heft, 0.8, 0.07);
  }

  /** Stalks tear, then two soft closings of the jaw. */
  chew() {
    const e = this.engine;
    const k = Math.abs(Math.sin(e.now * 7.7));
    for (let q = 0; q < 4; q++) brush(e, 0.1 + 0.05 * k, 0, 900 + 500 * Math.abs(Math.sin(q * 2.3 + e.now)), 2.2, 0.028, q * 0.024);
    brush(e, 0.13, 0, 480, 1.2, 0.07, 0.2);
    brush(e, 0.1, 0, 430, 1.2, 0.07, 0.36);
  }

  /** @param {number} danger 0..1 */
  heartbeat(danger) {
    thud(this.engine, 0.35 + 0.35 * danger, 0, 0.95);
    thud(this.engine, 0.25 + 0.25 * danger, 0, 1, 0.17);
  }

  /** Wind in the leaves, rising and falling. @param {number} dt */
  breeze(dt) {
    const e = this.engine;
    const ctx = e.ctx;
    if (!ctx || !e.noise || !e.sfx) return;
    if (!this.wind) {
      const source = ctx.createBufferSource();
      source.buffer = e.noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 300;
      filter.Q.value = 0.2;
      const soft = ctx.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(soft).connect(gain).connect(e.sfx);
      source.start();
      this.wind = { source, gain, filter };
    }
    this.clock += dt;
    const c = this.clock;
    const gust = 0.5 + 0.28 * Math.sin(c * 0.23) + 0.22 * Math.sin(c * 0.61 + 1.3);
    this.wind.gain.gain.setTargetAtTime(0.018 + 0.045 * gust, e.now, 1.2);
    this.wind.filter.frequency.setTargetAtTime(220 + 330 * gust, e.now, 1.5);
  }

  stop() {
    this.wind?.source.stop();
    this.wind?.gain.disconnect();
    this.wind = null;
  }
}
