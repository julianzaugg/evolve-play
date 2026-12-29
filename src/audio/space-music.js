// @ts-check
// The planet's sky music: what the generative score becomes as the camera climbs from the ground to orbit.
// A low drone on the world's tonic that breathes through a slowly moving filter, a faint wind of filtered
// noise drifting across the stereo field, shimmering high chords that swell open and close again, sparse
// glassy notes echoing left and right in a ping-pong delay, and now and then a slow gliding tone passing
// overhead like a comet. It plays the score's own chords in the world's key, so climbing out of the pool
// and diving back in crossfade within one piece. Render-side: it reads the game and never changes it.

import { Rng } from "../core/rng.js";
import { midiToHz } from "./mix.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {ReturnType<typeof import("./mix.js").themeFor>} Theme */

/** Below this sky level nothing new is scheduled; what is sounding fades with the layer. */
const QUIET = 0.04;
/** Seconds the layer takes to follow the camera (time constant), so zooming never jolts the music. */
const FOLLOW = 1.6;
/** Loudness of the drone, the wind and the layer's notes at full sky. */
const DRONE_GAIN = 0.07;
const WIND_GAIN = 0.035;
const NOTES_GAIN = 0.9;
/** Seconds between glassy notes at full sky, before randomness. */
const GLASS_EVERY = [3.5, 9];
/** Seconds between comets at full sky. */
const COMET_EVERY = [35, 75];

export class SpaceLayer {
  /**
   * @param {AudioEngine} engine
   * @param {string} seed the world's seed
   * @param {Theme} theme
   */
  constructor(engine, seed, theme) {
    this.engine = engine;
    this.theme = theme;
    // Its own render-side stream, so the pool's phrases do not shift when the sky plays.
    this.rng = new Rng(`${seed}/music-space`);
    /** Where the notes go: dry, into the ping-pong delay and into the reverb. */
    /** @type {GainNode | null} */
    this.out = null;
    /** @type {GainNode | null} */
    this.droneOut = null;
    /** @type {GainNode | null} */
    this.windOut = null;
    /** @type {OscillatorNode[]} the drone's oscillators, retuned when the world changes */
    this.drone = [];
    this.level = 0;
    this.nextGlass = 0;
    this.nextComet = 0;
  }

  /**
   * @param {string} seed
   * @param {Theme} theme
   */
  setTheme(seed, theme) {
    this.theme = theme;
    this.rng = new Rng(`${seed}/music-space`);
    this.tuneDrone(this.engine.now);
  }

  /** Build the layer's lasting voices and effects, once the audio context exists. */
  build() {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    const music = /** @type {GainNode} */ (e.music);
    const reverb = /** @type {ConvolverNode} */ (e.reverb);
    const t = ctx.currentTime;

    this.out = /** @type {GainNode} */ (e.output(0, 0, 0.9, "music"));
    // A ping-pong delay: each echo answers from the other side, a little darker than the last.
    const delayIn = ctx.createGain();
    delayIn.gain.value = 0.5;
    const left = ctx.createDelay(3);
    left.delayTime.value = 0.66;
    const right = ctx.createDelay(3);
    right.delayTime.value = 0.99;
    const darken = ctx.createBiquadFilter();
    darken.type = "lowpass";
    darken.frequency.value = 2600;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.48;
    const panLeft = ctx.createStereoPanner();
    panLeft.pan.value = -0.85;
    const panRight = ctx.createStereoPanner();
    panRight.pan.value = 0.85;
    const echoes = ctx.createGain();
    const echoVerb = ctx.createGain();
    echoVerb.gain.value = 0.5;
    this.out.connect(delayIn).connect(left).connect(panLeft).connect(echoes);
    left.connect(right).connect(panRight).connect(echoes);
    right.connect(darken).connect(feedback).connect(left);
    echoes.connect(music);
    echoes.connect(echoVerb).connect(reverb);

    // The drone: the tonic two octaves down, and an octave and fifth above it through a low-pass filter
    // that opens and closes over half a minute, as if the planet were breathing.
    this.droneOut = /** @type {GainNode} */ (e.output(0, 0, 0.35, "music"));
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 260;
    droneFilter.Q.value = 3;
    droneFilter.connect(this.droneOut);
    this.lfo(1 / 31, 160, droneFilter.frequency, t);
    const swell = ctx.createGain();
    swell.gain.value = 0.85;
    swell.connect(droneFilter);
    this.lfo(1 / 19, 0.15, swell.gain, t);
    /** @type {[OscillatorType, number, number][]} wave, level, detune in cents */
    const voices = [
      // The sub is felt on good speakers; the octave above carries the drone on small ones.
      ["sine", 0.5, 0],
      ["triangle", 0.9, -4],
      ["sawtooth", 0.22, 5],
      ["sawtooth", 0.16, -3],
    ];
    this.drone = voices.map(([type, level, detune]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(swell);
      osc.start(t);
      return osc;
    });
    this.tuneDrone(t);

    // The wind: looping noise through a wandering band-pass, drifting slowly from side to side.
    this.windOut = /** @type {GainNode} */ (e.output(0, 0, 0.6, "music"));
    const noise = ctx.createBufferSource();
    noise.buffer = e.noise;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 520;
    band.Q.value = 1.4;
    this.lfo(1 / 23, 320, band.frequency, t);
    const drift = ctx.createStereoPanner();
    this.lfo(1 / 37, 0.6, drift.pan, t);
    noise.connect(band).connect(drift).connect(this.windOut);
    noise.start(t);

    this.nextGlass = t + 2;
    this.nextComet = t + this.rng.range(14, 26);
  }

  /**
   * Tune the drone to the current theme's tonic, two octaves down and an octave and fifth above that.
   * @param {number} t
   */
  tuneDrone(t) {
    if (this.drone.length === 0) return;
    const root = this.theme.root - 24;
    [root, root + 12, root + 19, root + 12].forEach((midi, k) => this.drone[k].frequency.setTargetAtTime(midiToHz(midi), t, 0.5));
  }

  /**
   * A slow sine wobble added to a parameter.
   * @param {number} hz
   * @param {number} depth
   * @param {AudioParam} param
   * @param {number} t
   */
  lfo(hz, depth, param, t) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(param);
    osc.start(t);
  }

  /**
   * Follow the camera and keep the sky's notes scheduled up to `horizon`.
   * @param {number} level 0..1 how far towards the sky the music is (see `spaceFor`)
   * @param {number} now audio time
   * @param {number} horizon schedule notes up to this audio time
   */
  update(level, now, horizon) {
    if (!this.out) this.build();
    const out = /** @type {GainNode} */ (this.out);
    if (level !== this.level) {
      out.gain.setTargetAtTime(level * NOTES_GAIN, now, FOLLOW);
      /** @type {GainNode} */ (this.droneOut).gain.setTargetAtTime(level * DRONE_GAIN, now, FOLLOW);
      // The wind belongs to the high sky: it comes in late on the way up.
      /** @type {GainNode} */ (this.windOut).gain.setTargetAtTime(level * level * WIND_GAIN, now, FOLLOW);
      this.level = level;
    }
    if (level < QUIET) {
      this.nextGlass = Math.max(this.nextGlass, horizon);
      this.nextComet = Math.max(this.nextComet, horizon + this.rng.range(10, 20));
      return;
    }
    // A stalled frame or a long pause must not release a burst of overdue notes.
    this.nextGlass = Math.max(this.nextGlass, now - 0.5);
    this.nextComet = Math.max(this.nextComet, now - 0.5);
    while (this.nextGlass < horizon) this.scheduleGlass(this.nextGlass, level);
    if (level > 0.5) {
      while (this.nextComet < horizon) this.scheduleComet(this.nextComet);
    } else {
      this.nextComet = Math.max(this.nextComet, horizon);
    }
  }

  /**
   * The sky's harmony for one of the score's chords: high voices that swell open and close again,
   * spread out in time so the chord blooms rather than strikes.
   * @param {number[]} chord the score's triad, MIDI notes
   * @param {number} t start
   * @param {number} length seconds the chord lasts
   */
  chord(chord, t, length) {
    if (!this.out || this.level < QUIET) return;
    const rng = this.rng;
    const notes = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 24];
    if (rng.chance(0.4)) notes.push(chord[2] + 24);
    for (const n of notes) {
      const start = t + rng.range(0, length * 0.25);
      this.shimmer(n, start, length * 1.45, n > chord[0] + 20 ? 0.026 : 0.038, rng.range(-0.55, 0.55));
    }
  }

  /**
   * A shimmering pad voice: three detuned saws whose low-pass opens as the note swells and closes as it
   * fades, so it glows rather than buzzes.
   * @param {number} midi
   * @param {number} t start
   * @param {number} length seconds
   * @param {number} gain
   * @param {number} pan -1..1
   */
  shimmer(midi, t, length, gain, pan) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + length * 0.45);
    env.gain.linearRampToValueAtTime(0, t + length);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 2.5;
    filter.frequency.setValueAtTime(hz * 1.1, t);
    filter.frequency.linearRampToValueAtTime(hz * 3.2, t + length * 0.5);
    filter.frequency.linearRampToValueAtTime(hz * 1.1, t + length);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    filter.connect(env).connect(panner).connect(/** @type {GainNode} */ (this.out));
    for (const detune of [-11, 0, 12]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = hz;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.1);
    }
  }

  /**
   * @param {number} t
   * @param {number} level
   */
  scheduleGlass(t, level) {
    const rng = this.rng;
    const scale = this.theme.melody;
    let k = rng.int(0, scale.length);
    const up = rng.chance(0.25) ? 24 : 12;
    this.glass(scale[k] + up, t, 0.065, rng.range(-0.7, 0.7));
    // Sometimes a short falling run of two or three, like stars coming out one after another.
    if (rng.chance(0.4)) {
      const steps = rng.int(1, 3);
      let at = t;
      for (let s = 0; s < steps; s++) {
        k = (k + scale.length - 1) % scale.length;
        at += rng.range(0.35, 0.8);
        this.glass(scale[k] + up, at, 0.045, rng.range(-0.7, 0.7));
      }
    }
    this.engine.log("music:glass");
    this.nextGlass = t + rng.range(GLASS_EVERY[0], GLASS_EVERY[1]) / Math.max(0.3, level);
  }

  /**
   * A glassy note: a sine with a soft octave and a faint high inharmonic partial, a gentle strike and a
   * long ring.
   * @param {number} midi
   * @param {number} t
   * @param {number} gain
   * @param {number} pan -1..1
   */
  glass(midi, t, gain, pan) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const hz = midiToHz(midi);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(/** @type {GainNode} */ (this.out));
    for (const [ratio, level, decay] of [
      [1, 1, 5],
      [2, 0.22, 3],
      [4.07, 0.06, 1.2],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = hz * ratio;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(gain * level, t + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(env).connect(panner);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
  }

  /**
   * A comet: a soft tone that rises a fifth with a slow vibrato while it crosses from one side to the other.
   * @param {number} t
   */
  scheduleComet(t) {
    const ctx = /** @type {AudioContext} */ (this.engine.ctx);
    const rng = this.rng;
    const scale = this.theme.melody;
    const from = scale[rng.int(0, scale.length)];
    const length = rng.range(6, 9);
    const side = rng.chance(0.5) ? 1 : -1;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(midiToHz(from), t);
    osc.frequency.setValueAtTime(midiToHz(from), t + length * 0.2);
    osc.frequency.exponentialRampToValueAtTime(midiToHz(from + 7), t + length * 0.6);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 4.5;
    const depth = ctx.createGain();
    depth.gain.value = 9;
    vibrato.connect(depth).connect(osc.detune);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.04, t + length * 0.35);
    env.gain.linearRampToValueAtTime(0, t + length);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(-0.7 * side, t);
    panner.pan.linearRampToValueAtTime(0.7 * side, t + length);
    osc.connect(env).connect(panner).connect(/** @type {GainNode} */ (this.out));
    for (const o of [osc, vibrato]) {
      o.start(t);
      o.stop(t + length + 0.1);
    }
    this.engine.log("music:comet");
    this.nextComet = t + rng.range(COMET_EVERY[0], COMET_EVERY[1]);
  }
}
