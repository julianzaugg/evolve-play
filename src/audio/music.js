// @ts-check
// Generative music, in the spirit of Brian Eno's generative score for Spore's cell stage: slow pad chords
// and sparse, bell-like plucks over a long reverb. Each world has its own theme (root and chord cycle
// from its seed), and the music follows the game: darker and pulsing when a big predator is near,
// fuller harmony as your body grows, quieter while the editor is open. On the planet it rises into the
// sky layer (`space-music.js`) as the camera climbs: drone, shimmer and glassy echoes over the same chords.
// Notes are scheduled a little ahead of the audio clock, so timing never depends on the frame rate.

import { Rng } from "../core/rng.js";
import { midiToHz, moodFor, themeFor } from "./mix.js";
import { SpaceLayer } from "./space-music.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

/** Seconds each chord lasts. */
const CHORD_SECONDS = 9;
/** How far ahead of the audio clock notes are scheduled. */
const LOOKAHEAD = 0.5;

export class Music {
  /**
   * @param {AudioEngine} engine
   * @param {string} seed the world's seed
   */
  constructor(engine, seed) {
    this.engine = engine;
    this.theme = themeFor(seed);
    // Render-side randomness for which notes and when; never the simulation's streams.
    this.rng = new Rng(`${seed}/music-phrases`);
    /** @type {GainNode | null} */
    this.bus = null;
    this.nextChord = 0;
    this.nextPluck = 0;
    this.nextPulse = 0;
    this.chordIndex = 0;
    /** @type {ReturnType<typeof moodFor>} */
    this.mood = { mode: "calm", voices: 3, plucks: 3, volume: 1, space: 0 };
    this.space = new SpaceLayer(engine, seed, this.theme);
  }

  /** @param {string} seed */
  setSeed(seed) {
    this.theme = themeFor(seed);
    this.rng = new Rng(`${seed}/music-phrases`);
    this.space.setTheme(seed, this.theme);
  }

  /**
   * Keep the music scheduled and in the right mood.
   * @param {Parameters<typeof moodFor>[0] & { hushed?: boolean }} state `hushed` while other music plays
   */
  update(state) {
    const e = this.engine;
    if (!e.running) return;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    if (!this.bus) {
      this.bus = /** @type {GainNode} */ (e.output(0, 0, 0.7, "music"));
      this.bus.gain.value = 0;
      this.nextChord = this.nextPluck = this.nextPulse = ctx.currentTime + 0.2;
    }
    if (state.hushed) {
      this.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
      this.space.update(0, ctx.currentTime, ctx.currentTime);
      this.nextChord = this.nextPluck = this.nextPulse = ctx.currentTime + 0.2;
      return;
    }
    const mood = moodFor(state);
    if (mood.mode !== this.mood.mode) this.nextChord = Math.min(this.nextChord, ctx.currentTime + 0.3);
    this.mood = mood;
    this.bus.gain.setTargetAtTime(mood.volume, ctx.currentTime, 1.2);
    const now = ctx.currentTime;
    const horizon = now + LOOKAHEAD;
    // A stalled frame or a long pause must not release a burst of overdue notes.
    this.nextChord = Math.max(this.nextChord, now - 0.5);
    this.nextPluck = Math.max(this.nextPluck, now - 0.5);
    this.space.update(mood.space, now, horizon);
    while (this.nextChord < horizon) this.scheduleChord(this.nextChord);
    while (this.nextPluck < horizon) this.schedulePluck(this.nextPluck);
    if (mood.mode === "tense") {
      while (this.nextPulse < horizon) this.schedulePulse(this.nextPulse);
    } else {
      this.nextPulse = horizon;
    }
  }

  /** A swell when multicellular life is reached: the whole tonic chord, up high. */
  swell() {
    const e = this.engine;
    if (!e.running || !this.bus) return;
    const t = e.now + 0.1;
    for (const n of this.theme.calm[0]) {
      this.pad(n + 12, t, 7, 0.07);
      this.pad(n + 24, t + 0.6, 6, 0.04);
    }
  }

  /** @param {number} t */
  scheduleChord(t) {
    const tense = this.mood.mode === "tense";
    const cycle = tense ? this.theme.tense : this.theme.calm;
    const chord = cycle[this.chordIndex % cycle.length];
    this.chordIndex++;
    // Chords move more slowly the higher the planet's camera: the sky is unhurried.
    const length = tense ? CHORD_SECONDS * 0.6 : CHORD_SECONDS * (1 + 0.7 * this.mood.space);
    // Root, triad and, as the body grows, octave doublings above.
    const notes = [chord[0] - 12, ...chord, chord[1] + 12, chord[2] + 12].slice(0, this.mood.voices + 1);
    notes.forEach((n, k) => this.pad(n, t + k * 0.08, length * 1.25, k === 0 ? 0.06 : 0.035));
    if (!tense) this.space.chord(chord, t, length);
    this.nextChord = t + length;
  }

  /** @param {number} t */
  schedulePluck(t) {
    const rng = this.rng;
    const tense = this.mood.mode === "tense";
    const scale = this.theme.melody;
    const note = scale[rng.int(0, scale.length)] + (tense ? -12 : rng.chance(0.3) ? 12 : 0);
    this.pluck(note, t, tense ? 0.035 : 0.05);
    // Sometimes an echoing second note a step away.
    if (!tense && rng.chance(0.35)) this.pluck(scale[rng.int(0, scale.length)] + 12, t + rng.range(0.25, 0.6), 0.03);
    this.nextPluck = t + (10 / Math.max(0.5, this.mood.plucks)) * rng.range(0.5, 1.5);
  }

  /** @param {number} t */
  schedulePulse(t) {
    // A low, slow heartbeat under tense music.
    this.pluck(this.theme.root - 12, t, 0.07, 0.5);
    this.pluck(this.theme.root - 12, t + 0.28, 0.045, 0.4);
    this.nextPulse = t + 1.4;
  }

  /**
   * A soft pad voice: two detuned triangles through a gentle low-pass, slow in and slow out.
   * @param {number} midi
   * @param {number} t start
   * @param {number} length seconds
   * @param {number} gain
   */
  pad(midi, t, length, gain) {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    const bus = /** @type {GainNode} */ (this.bus);
    const hz = midiToHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + length * 0.35);
    env.gain.linearRampToValueAtTime(0, t + length);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900 + hz;
    filter.connect(env).connect(bus);
    for (const detune of [-6, 7]) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = hz;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.1);
    }
  }

  /**
   * A bell-like pluck: a sine with a quiet inharmonic partial, quick to strike and slow to fade.
   * @param {number} midi
   * @param {number} t
   * @param {number} gain
   * @param {number} [decay] seconds
   */
  pluck(midi, t, gain, decay = 2.2) {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    const bus = /** @type {GainNode} */ (this.bus);
    const hz = midiToHz(midi);
    for (const [ratio, level] of [
      [1, 1],
      [2.76, 0.18],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = hz * ratio;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(gain * level, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay / ratio);
      osc.connect(env).connect(bus);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
  }
}
