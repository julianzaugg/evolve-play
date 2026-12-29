// @ts-check
// Plays the score of the title screen and the introduction (`opening-score.js`) on five synthesised voices:
// strings, a distant choir, a soft piano, drops and a deep bass. The world's own music (`music.js`) is silent
// meanwhile and takes over after.

import { Rng } from "../core/rng.js";
import { midiToHz } from "./mix.js";
import { INTRO_SCORE, TITLE_CHORD, titleBar } from "./opening-score.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {import("./opening-score.js").Note} Note */

/** How loud the pieces are against the game's own music. */
const LEVEL = 1.35;
/** How far ahead of the audio clock notes are set, seconds. */
const AHEAD = 0.4;

export class OpeningMusic {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    /** What is playing now: its way out, one for each piece, so that one can fade as the next begins. */
    /** @type {{ piece: "title" | "intro", out: GainNode, left: GainNode, right: GainNode } | null} */
    this.playing = null;
    /** The next note of the introduction, or the next chord of the title. */
    this.next = 0;
    /** When the title's next chord is due on the audio clock. */
    this.due = 0;
    this.rng = new Rng("evolve-title-music");
  }

  /**
   * Keep a piece playing.
   * @param {"title" | "intro" | null} piece
   * @param {number} t seconds into the introduction
   * @param {boolean} [held] whether the introduction's time is standing still
   */
  update(piece, t, held = false) {
    const e = this.engine;
    if (!e.running) return;
    if (this.playing?.piece !== piece) {
      // The introduction rings out over what follows it; a title left is let go sooner.
      this.stop(this.playing?.piece === "intro" && this.next >= INTRO_SCORE.length ? 2.5 : 0.6);
      if (piece) this.start(piece, t);
    }
    if (piece === "title") {
      while (this.due < e.now + AHEAD) {
        // A long stall must not let loose all the chords it held up.
        this.due = Math.max(this.due, e.now);
        for (const n of titleBar(this.next++, this.rng)) this.voice(n, this.due + n.at);
        this.due += TITLE_CHORD;
      }
    } else if (piece === "intro" && !held) {
      while (this.next < INTRO_SCORE.length && INTRO_SCORE[this.next].at < t + AHEAD) {
        const n = INTRO_SCORE[this.next++];
        this.voice(n, e.now + Math.max(0, n.at - t));
      }
    }
  }

  /**
   * @param {"title" | "intro"} piece
   * @param {number} t
   */
  start(piece, t) {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    const direct = /** @type {GainNode} */ (e.output(1, 0, 0.75, "music"));
    out.connect(direct);
    // Two sides, so strings can stand wide without a panner for every note.
    const side = (/** @type {number} */ pan) => {
      const g = ctx.createGain();
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(out);
      return g;
    };
    this.playing = { piece, out, left: side(-0.55), right: side(0.55) };
    if (piece === "title") {
      this.next = 0;
      this.due = e.now + 0.1;
    } else {
      // Sound that wakes in the middle comes in where the picture is.
      this.next = INTRO_SCORE.findIndex((n) => n.at >= t);
      if (this.next < 0) this.next = INTRO_SCORE.length;
    }
    e.log(`music: ${piece}`);
  }

  /** @param {number} seconds how gently, as a time constant */
  stop(seconds) {
    const was = this.playing;
    this.playing = null;
    if (!was) return;
    const { now } = this.engine;
    was.out.gain.setTargetAtTime(0, now, seconds);
    setTimeout(() => was.out.disconnect(), seconds * 8000);
  }

  /**
   * @param {Note} n
   * @param {number} at audio time
   */
  voice(n, at) {
    if (n.voice === "strings") this.strings(n, at);
    else if (n.voice === "choir") this.choir(n, at);
    else if (n.voice === "piano") this.struck(n, at, 5.5, [1, 0.42, 0.2, 0.1, 0.05], 0.12);
    else if (n.voice === "drop") this.struck(n, at, 1.5, [1, 0.12, 0.22], 0.085);
    else if (n.voice === "bass") this.bass(n, at);
    else this.boom(n, at);
  }

  /**
   * An envelope that rises, holds and lets go slowly, as a bowed or sung note does.
   * @param {number} at @param {number} length @param {number} level @param {number} rise @param {number} fall
   */
  swelling(at, length, level, rise, fall) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const env = ctx.createGain();
    const up = Math.min(rise, length * 0.5);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + up);
    env.gain.setValueAtTime(level, at + Math.max(up, length - 0.5));
    env.gain.linearRampToValueAtTime(0, at + length + fall);
    return env;
  }

  /**
   * @param {OscillatorType} type @param {number} hz @param {number} cents
   * @param {number} at @param {number} until @param {AudioNode} into
   */
  oscillator(type, hz, cents, at, until, into) {
    const osc = /** @type {AudioContext} */ (this.engine.ctx).createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.detune.value = cents;
    osc.connect(into);
    osc.start(at);
    osc.stop(until);
    return osc;
  }

  /** A section of strings: four slightly different players, two on each side. @param {Note} n @param {number} at */
  strings(n, at) {
    const p = this.playing;
    if (!p) return;
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(n.note);
    const bright = n.bright ?? 0.3;
    const until = at + n.length + 2.6;
    for (const [side, cents] of /** @type {const} */ ([[p.left, -7], [p.right, 7]])) {
      const env = this.swelling(at, n.length, n.level * 0.026, 2.2 - 1.2 * bright, 2.5);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.4;
      const open = Math.min(9000, 260 + hz * (1.2 + 4.5 * bright));
      filter.frequency.setValueAtTime(open * 0.55, at);
      filter.frequency.linearRampToValueAtTime(open, at + Math.min(3, n.length * 0.6));
      filter.frequency.linearRampToValueAtTime(open * 0.6, until);
      filter.connect(env).connect(side);
      this.oscillator("sawtooth", hz, cents, at, until, filter);
      this.oscillator("sawtooth", hz, cents * -0.35, at, until, filter);
    }
  }

  /** Voices a long way off, on an open vowel. @param {Note} n @param {number} at */
  choir(n, at) {
    const p = this.playing;
    if (!p) return;
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(n.note);
    const until = at + n.length + 2.6;
    const env = this.swelling(at, n.length, n.level * 0.1, 1.4, 2.5);
    env.connect(p.out);
    const vowel = [[650, 1], [1080, 0.5], [2650, 0.16]].map(([centre, gain]) => {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = centre;
      f.Q.value = 7;
      const g = ctx.createGain();
      g.gain.value = gain;
      f.connect(g).connect(env);
      return f;
    });
    // Each singer's pitch wavers a little, at its own pace.
    for (const [cents, pace] of [[-9, 4.7], [8, 5.3]]) {
      const singer = ctx.createGain();
      for (const f of vowel) singer.connect(f);
      const osc = this.oscillator("sawtooth", hz, cents, at, until, singer);
      const depth = ctx.createGain();
      depth.gain.value = 9;
      depth.connect(osc.detune);
      this.oscillator("sine", pace, 0, at, until, depth);
    }
  }

  /**
   * A struck note: a few partials, the higher the sooner gone.
   * @param {Note} n @param {number} at @param {number} ring seconds its lowest partial lasts
   * @param {readonly number[]} partials their strengths @param {number} gain
   */
  struck(n, at, ring, partials, gain) {
    const p = this.playing;
    if (!p) return;
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(n.note);
    // Low notes to the left, high to the right, as a piano stands.
    const right = Math.max(0.2, Math.min(0.8, 0.5 + (n.note - 69) / 50));
    const body = ctx.createGain();
    for (const [side, share] of /** @type {const} */ ([[p.left, 1 - right], [p.right, right]])) {
      const g = ctx.createGain();
      g.gain.value = share * 1.4;
      body.connect(g).connect(side);
    }
    partials.forEach((strength, k) => {
      const f = hz * (k + 1) * (1 + 0.0004 * k * k);
      if (f > 9000) return;
      const last = (ring * (72 / Math.max(48, n.note))) / (1 + 0.8 * k);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(n.level * gain * strength, at + 0.012);
      env.gain.exponentialRampToValueAtTime(1e-5, at + last);
      env.connect(body);
      this.oscillator("sine", f, 0, at, at + last + 0.05, env);
    });
  }

  /** @param {Note} n @param {number} at */
  bass(n, at) {
    const p = this.playing;
    if (!p) return;
    const hz = midiToHz(n.note);
    const until = at + n.length + 2.1;
    const env = this.swelling(at, n.length, n.level * 0.13, 1.2, 2);
    env.connect(p.out);
    this.oscillator("sine", hz, 0, at, until, env);
    // The octave above, so small speakers have something to give.
    const upper = /** @type {AudioContext} */ (this.engine.ctx).createGain();
    upper.gain.value = 0.35;
    upper.connect(env);
    this.oscillator("triangle", hz * 2, 3, at, until, upper);
  }

  /** A great soft drum. @param {Note} n @param {number} at */
  boom(n, at) {
    const p = this.playing;
    if (!p) return;
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(n.level * 0.42, at + 0.015);
    env.gain.exponentialRampToValueAtTime(1e-4, at + 3.4);
    env.connect(p.out);
    const osc = this.oscillator("sine", 74, 0, at, at + 3.5, env);
    osc.frequency.setValueAtTime(74, at);
    osc.frequency.exponentialRampToValueAtTime(37, at + 0.5);
  }
}
