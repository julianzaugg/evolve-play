// @ts-check
// The creature sounds computed sample by sample (`synth/`): a throat that models folds and mouth, contacts
// built from knocks, cracks and wetness, and wind and leaves as long stereo loops. Each sound is worked out
// when it is wanted and played once, so none is ever heard twice the same. What the game plays; the first
// sounds (`creature-kit-classic.js`) are kept to compare with on `spikes/sound-lab.html`.

import { Rng } from "../core/rng.js";
import { renderLeaves, renderWind } from "./synth/air.js";
import { renderCry } from "./synth/cries.js";
import { renderBite, renderChewMeat, renderFall, renderGrab, renderGraze, renderHatch, renderHeartbeat, renderStep } from "./synth/foley.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {import("./creature-voice.js").Voice} Voice */
/** @typedef {import("./creature-kit-classic.js").At} At */
/** @typedef {import("./synth/cries.js").CryKind} CryKind */

/** Gains that sit these sounds at the loudness of the classic ones, so the two are judged on their sound. */
const LEVEL = { voice: 1.55, bite: 1.05, contact: 0.55, miss: 0.75, fall: 1.4, step: 2, chew: 0.3, heart: 1.1 };
/** Samples a second of the voices and of the background: enough for what is in them, and quicker to work out. */
const VOICE_RATE = 32000;
const AIR_RATE = 24000;
/** Steps are many and alike: this many are kept of each weight and drawn from. */
const STEPS_KEPT = 6;

/** @implements {import("./creature-kit-classic.js").CreatureKit} */
export class ModelledKit {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    // Render-side chance: how one saying differs from the next. Never the simulation's streams.
    this.rng = new Rng("creature-sounds");
    /** @type {Map<number, AudioBuffer[]>} */
    this.steps = new Map();
    /** @type {{ wind: Float32Array[], leaves: Float32Array[] } | null} */
    this.weather = null;
    /** @type {{ wind: Loop, leaves: Loop } | null} */
    this.air = null;
    this.clock = 0;
  }

  get rate() {
    return /** @type {BaseAudioContext} */ (this.engine.ctx).sampleRate;
  }

  /**
   * Work the long background loops out ahead of time, while something is still loading: left to the first
   * frame of play they would stall it for a third of a second.
   */
  prepare() {
    this.weather ??= { wind: renderWind(AIR_RATE, 13, this.rng.fork("wind")), leaves: renderLeaves(AIR_RATE, 9, this.rng.fork("leaves")) };
    return this.weather;
  }

  /** @param {Float32Array[]} channels @param {number} [rate] samples a second they were made at */
  buffer(channels, rate) {
    const ctx = /** @type {BaseAudioContext} */ (this.engine.ctx);
    const b = ctx.createBuffer(channels.length, channels[0].length, rate ?? ctx.sampleRate);
    channels.forEach((c, k) => b.getChannelData(k).set(c));
    return b;
  }

  /**
   * @param {Float32Array | AudioBuffer} sound
   * @param {number} gain @param {number} pan @param {number} far @param {number} [delay]
   */
  play(sound, gain, pan, far, delay = 0) {
    const e = this.engine;
    const ctx = /** @type {BaseAudioContext | null} */ (e.ctx);
    const out = ctx && e.output(gain, pan, 0.015 + 0.05 * far);
    if (!ctx || !out) return;
    const source = ctx.createBufferSource();
    source.buffer = sound instanceof Float32Array ? this.buffer([sound]) : sound;
    // The air takes the high sounds first.
    const air = ctx.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = 14000 * 0.1 ** far;
    source.connect(air).connect(out);
    source.start(e.now + delay + 0.008);
  }

  /** @param {CryKind} kind @param {Voice} v @param {At} at @param {number} [level] @param {number} [delay] */
  cry(kind, v, { gain, pan, far }, level = 1, delay = 0) {
    if (!this.engine.ctx) return;
    this.play(this.buffer([renderCry(kind, v, VOICE_RATE, this.rng)], VOICE_RATE), gain * level * LEVEL.voice, pan, far, delay);
  }

  /** @param {Voice} v @param {At} at */
  call(v, at) {
    this.cry("call", v, at);
  }

  /** @param {Voice} v @param {At} at */
  whimper(v, at) {
    this.cry("whimper", v, at);
  }

  /** @param {Voice} v @param {At} at */
  hurt(v, at) {
    this.cry("hurt", v, at, 0.36, 0.05);
  }

  /** @param {At} at */
  bite({ gain, pan, far }) {
    if (this.engine.ctx) this.play(renderBite(this.rate, this.rng), gain * LEVEL.bite, pan, far);
  }

  /** @param {Voice} v @param {At} at @param {boolean} held @param {boolean} mine */
  grip(v, at, held, mine) {
    if (!this.engine.ctx) return;
    this.play(renderGrab(this.rate, held, this.rng), at.gain * (held ? LEVEL.contact : LEVEL.miss), at.pan, at.far);
    if (held) this.cry("grunt", v, at, mine ? 0.45 : 0.3, 0.04);
  }

  /** @param {Voice} v @param {At} at */
  display(v, at) {
    this.cry("display", v, at, 0.55);
  }

  /** @param {At} at @param {boolean} killed */
  fall({ gain, pan, far }, killed) {
    if (this.engine.ctx) this.play(renderFall(this.rate, killed, this.rng), gain * LEVEL.fall, pan, far);
  }

  /** @param {Voice} v @param {At} at */
  hatch(v, at) {
    if (!this.engine.ctx) return;
    this.play(renderHatch(this.rate, this.rng), at.gain * LEVEL.contact * 0.7, at.pan, at.far);
    this.cry("hatch", v, at, 0.28, 0.36);
  }

  /** @param {Voice} v @param {At} at */
  follow(v, at) {
    this.cry("follow", v, at, 0.5, 0.1);
  }

  /** @param {At} at @param {number} heft */
  step({ gain, pan, far }, heft) {
    if (!this.engine.ctx) return;
    const weight = Math.round(heft * 4) / 4;
    let kept = this.steps.get(weight);
    if (!kept) this.steps.set(weight, (kept = []));
    if (kept.length < STEPS_KEPT) kept.push(this.buffer([renderStep(this.rate, weight, this.rng)]));
    this.play(this.rng.pick(kept), gain * LEVEL.step, pan, far);
  }

  /** @param {boolean} meat */
  chew(meat) {
    if (this.engine.ctx) this.play((meat ? renderChewMeat : renderGraze)(this.rate, this.rng), LEVEL.chew, 0, 0);
  }

  /** @param {number} danger 0..1 */
  heartbeat(danger) {
    if (this.engine.ctx) this.play(renderHeartbeat(this.rate, this.rng), (0.5 + 0.5 * danger) * LEVEL.heart, 0, 0);
  }

  /** @param {number} dt */
  breeze(dt) {
    const e = this.engine;
    if (!e.ctx || !e.sfx) return;
    if (!this.air) {
      const { wind, leaves } = this.prepare();
      this.air = { wind: this.loop(wind), leaves: this.loop(leaves) };
    }
    this.clock += dt;
    const c = this.clock;
    const gust = 0.5 + 0.28 * Math.sin(c * 0.23) + 0.22 * Math.sin(c * 0.61 + 1.3);
    this.air.wind.gain.gain.setTargetAtTime(0.014 + 0.026 * gust, e.now, 1.2);
    this.air.leaves.gain.gain.setTargetAtTime(0.003 + 0.02 * gust * gust, e.now, 0.9);
  }

  /**
   * @param {Float32Array[]} channels
   * @returns {Loop}
   */
  loop(channels) {
    const ctx = /** @type {BaseAudioContext} */ (this.engine.ctx);
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(channels, AIR_RATE);
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(/** @type {GainNode} */ (this.engine.sfx));
    source.start();
    return { source, gain };
  }

  stop() {
    for (const loop of this.air ? [this.air.wind, this.air.leaves] : []) {
      loop.source.stop();
      loop.gain.disconnect();
    }
    this.air = null;
  }
}

/** @typedef {{ source: AudioBufferSourceNode, gain: GainNode }} Loop */
