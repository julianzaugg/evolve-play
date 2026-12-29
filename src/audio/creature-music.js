// @ts-check
// Plays the Creature stage's tune (`creature-score.js`) on made-up instruments of wood, reed and skin: thumb piano, music
// box, marimba, plucked bass, a clay pipe, sticks and a seed rattle. Under water it is heard as through water. Scheduled a
// little ahead of the audio clock. Render-side only: it reads the game and never changes it.

import { Rng } from "../core/rng.js";
import { midiToHz } from "./mix.js";
import { STEPS, barOf, moodOf, scoreFor, stepOf } from "./creature-score.js";

const LOOKAHEAD = 0.45;
/** Loudness of each instrument at full strength. @type {Readonly<Record<import("./creature-score.js").Voice, number>>} */
const LEVEL = Object.freeze({ reed: 0.1, box: 0.075, wood: 0.11, bass: 0.2, pad: 0.022, pipe: 0.085, tick: 0.06, shake: 0.03, drum: 0.3 });
/** What is left of the sound's height when swimming, Hz, and on land. */
const UNDER = 1100;
const OPEN = 15000;

/** Struck and plucked things: each partial's pitch over the note, its loudness, and how long it rings, seconds. */
const STRUCK = Object.freeze({
  reed: [[1, 1, 0.9], [2.0, 0.22, 0.5], [5.4, 0.12, 0.12]],
  box: [[1, 1, 1.6], [3.0, 0.25, 0.7], [6.3, 0.1, 0.25]],
  wood: [[1, 1, 0.32], [3.93, 0.3, 0.1], [9.2, 0.08, 0.04]],
  tick: [[1, 1, 0.07], [2.7, 0.6, 0.035]],
  bass: [[1, 1, 0.75], [2, 0.45, 0.4], [3, 0.2, 0.2]],
});

export class CreatureMusic {
  /** @param {import("./engine.js").AudioEngine} engine @param {string} seed */
  constructor(engine, seed) {
    this.engine = engine;
    this.score = scoreFor(seed);
    // For the small unevenness of a hand only; never the simulation's streams.
    this.rng = new Rng(`${seed}/creature-music`);
    /** @type {GainNode | null} */
    this.bus = null;
    /** @type {BiquadFilterNode | null} */
    this.water = null;
    this.next = 0;
    this.step = 0;
    this.bar = 0;
    /** @type {import("./creature-score.js").Mood} */
    this.mood = { mode: "calm", growth: 0, kin: 0 };
    /** @type {import("./creature-score.js").Note[]} */
    this.notes = [];
  }

  /**
   * Keep it playing, to suit the moment. Call every frame.
   * @param {{ danger: number, growth: number, followers: number, swimming: boolean, quiet: boolean }} now
   */
  update(now) {
    const e = this.engine;
    if (!e.running) return;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    if (!this.bus || !this.water) {
      const out = e.output(1, 0, 0.3, "music");
      if (!out) return;
      this.water = ctx.createBiquadFilter();
      this.water.type = "lowpass";
      this.water.frequency.value = OPEN;
      this.bus = ctx.createGain();
      this.bus.gain.value = 0;
      this.bus.connect(this.water).connect(out);
      this.next = ctx.currentTime + 0.3;
    }
    const t = ctx.currentTime;
    this.bus.gain.setTargetAtTime(now.quiet ? 0.3 : 1, t, 0.7);
    this.water.frequency.setTargetAtTime(now.swimming ? UNDER : OPEN, t, 0.25);
    const mood = moodOf(now, this.mood.mode);
    // Danger breaks in on the next beat; calm comes back at a bar, from the top.
    if (mood.mode !== this.mood.mode && (mood.mode === "hunted" || this.step === 0)) {
      this.step = this.bar = 0;
      this.mood = mood;
    } else if (this.step === 0) this.mood = mood;
    // Nothing overdue is played all at once.
    this.next = Math.max(this.next, t);
    while (this.next < t + LOOKAHEAD) {
      if (this.step === 0) this.notes = barOf(this.score, this.bar, this.mood);
      const beat = stepOf(this.mood);
      const swing = this.step % 2 && this.mood.mode === "calm" ? beat * 0.12 : 0;
      for (const n of this.notes) if (n.step === this.step) this.play(n, this.next + swing + this.rng.next() * 0.008, beat);
      this.next += beat;
      this.step = (this.step + 1) % STEPS;
      if (this.step === 0) this.bar++;
    }
  }

  /** Fade out for good. */
  stop() {
    const { bus, engine } = this;
    if (!bus || !engine.ctx) return;
    bus.gain.setTargetAtTime(0, engine.ctx.currentTime, 0.15);
    setTimeout(() => bus.disconnect(), 1500);
    this.bus = null;
  }

  /** @param {import("./creature-score.js").Note} n @param {number} t @param {number} beat seconds a step lasts */
  play({ voice, midi, level, long }, t, beat) {
    const gain = LEVEL[voice] * level * (0.9 + 0.2 * this.rng.next());
    if (voice === "pad") this.pad(midi, t, long * beat, gain);
    else if (voice === "pipe") this.pipe(midi, t, Math.min(long * beat, 1.6), gain);
    else if (voice === "shake") this.hiss(t, gain, 0.06, "highpass", 5200);
    else if (voice === "drum") this.skin(t, gain);
    else {
      this.strike(STRUCK[voice], midiToHz(midi), t, gain);
      if (voice === "wood" || voice === "reed") this.hiss(t, gain * 0.25, 0.02, "bandpass", 2400);
    }
  }

  /** @param {readonly number[][]} partials @param {number} hz @param {number} t @param {number} gain */
  strike(partials, hz, t, gain) {
    for (const [ratio, level, rings] of partials) this.ring(hz * ratio, hz * ratio, t, gain * level, rings);
  }

  /** A drum of stretched skin; its overtones carry it on small speakers. @param {number} t @param {number} gain */
  skin(t, gain) {
    for (const [ratio, level, rings] of [[1, 1, 0.3], [1.59, 0.55, 0.18], [2.9, 0.3, 0.08]]) this.ring(82 * ratio * 1.5, 82 * ratio, t, gain * level, rings);
    this.hiss(t, gain * 0.2, 0.03, "bandpass", 800);
  }

  /** One dying tone. @param {number} from Hz @param {number} to Hz @param {number} t @param {number} gain @param {number} rings seconds */
  ring(from, to, t, gain, rings) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0002, t + rings);
    o.connect(g).connect(/** @type {GainNode} */ (this.bus));
    o.start(t);
    o.stop(t + rings + 0.02);
  }

  /** @param {number} t @param {number} gain @param {number} long @param {BiquadFilterType} type @param {number} hz */
  hiss(t, gain, long, type, hz) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const s = ctx.createBufferSource();
    s.buffer = this.engine.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0002, t + long);
    s.connect(f).connect(g).connect(/** @type {GainNode} */ (this.bus));
    s.start(t, this.rng.next() * 1.5);
    s.stop(t + long + 0.02);
  }

  /** A clay pipe, breathed into. @param {number} midi @param {number} t @param {number} long @param {number} gain */
  pipe(midi, t, long, gain) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.05);
    env.gain.setTargetAtTime(gain * 0.6, t + 0.05, 0.25);
    env.gain.setTargetAtTime(0, t + long * 0.85, 0.06);
    env.connect(/** @type {GainNode} */ (this.bus));
    const waver = ctx.createOscillator();
    waver.frequency.value = 5.3;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(hz * 0.007, t + Math.min(long, 0.6));
    waver.connect(depth);
    const ends = t + long * 0.85 + 0.45;
    waver.start(t);
    waver.stop(ends);
    // A closed round pipe has little but its own note.
    for (const [ratio, level] of [[1, 1], [2, 0.08], [3, 0.12]]) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(hz * ratio * 0.975, t);
      o.frequency.linearRampToValueAtTime(hz * ratio, t + 0.06);
      depth.connect(o.frequency);
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(env);
      o.start(t);
      o.stop(ends);
    }
    this.hiss(t, gain * 0.3, Math.min(0.25, long), "bandpass", hz * 2);
  }

  /** Something warm under it. @param {number} midi @param {number} t @param {number} long @param {number} gain */
  pad(midi, t, long, gain) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + long * 0.3);
    g.gain.linearRampToValueAtTime(0, t + long * 1.15);
    f.connect(g).connect(/** @type {GainNode} */ (this.bus));
    for (const cents of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = midiToHz(midi);
      o.detune.value = cents;
      o.connect(f);
      o.start(t);
      o.stop(t + long * 1.15 + 0.05);
    }
  }
}
