// @ts-check
// Sounds of the Creature editor, after Spore's as measured from its tutorial (docs/log/2026-12-24-spine-pull.md): a click as
// a part or a handle is taken hold of (two tiny ticks 30 ms apart, ringing near 5.8 kHz), a softer one as it is set down, and
// a ratchet of dry ticks while anything is drawn longer or bigger, one for each step of the way, so a slow pull creaks and
// a fast one zips. Like all audio it only listens.

import { noiseBurst, tone } from "./voices.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

/** How much something grows or shrinks between two creaks (a log2 ratio: about 3%). */
const STEP = 0.045;
/** The least time between two creaks, seconds, however fast the pull. */
const SPACING = 0.034;

/**
 * The creak's pitch (Hz) for something drawn out to `at` (a log2 ratio of the size it had): tighter as it is drawn out,
 * slack as it is let in. Spore's ticks lie between about 1.2 and 3 kHz.
 * @param {number} at
 */
export const creakPitch = (at) => 1250 * 2 ** (0.6 * Math.max(-1, Math.min(1.6, at)));

export class ShapingSounds {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    /** Where the last creak was, and when. */
    this.at = 0;
    this.last = -1;
  }

  get ready() {
    return this.engine.running;
  }

  /** A part, a handle or a vertebra is taken hold of. */
  click() {
    this.at = 0;
    if (!this.ready) return;
    for (const [gain, delay] of [[0.35, 0], [1, 0.03]]) {
      tone(this.engine, 0.3 * gain, 0, "sine", 5900, 5600, 0.022, 0.02, delay);
      noiseBurst(this.engine, 0.55 * gain, 0, "bandpass", 5200, 0.018, 0.02, delay);
      // A little body under the tick, for speakers and ears that miss the top.
      tone(this.engine, 0.16 * gain, 0, "triangle", 2100, 1500, 0.02, 0.02, delay);
    }
    this.engine.log("click");
  }

  /** It is set down. */
  setDown() {
    if (!this.ready) return;
    noiseBurst(this.engine, 0.14, 0, "bandpass", 1500, 0.03, 0.05);
    tone(this.engine, 0.2, 0, "sine", 620, 340, 0.07, 0.08);
    this.engine.log("set-down");
  }

  /**
   * What is in hand is now this big: creaks if that is a step from the last creak.
   * @param {number} at log2 of its size over the size it had when it was taken hold of
   */
  stretch(at) {
    const by = at - this.at;
    if (!this.ready || Math.abs(by) < STEP || this.engine.now - this.last < SPACING) return;
    this.at = at;
    this.last = this.engine.now;
    const hz = creakPitch(at);
    // A dry, woody tick, and under it a breath of rubber sliding the way it is pulled.
    noiseBurst(this.engine, 0.75, 0, "bandpass", hz * 1.9, 0.03, 0.03);
    tone(this.engine, 0.24, 0, "triangle", hz * 1.12, hz, 0.032, 0.03);
    tone(this.engine, 0.13, 0, "sine", hz * 1.95, hz * 1.8, 0.026, 0.03);
    tone(this.engine, 0.07, 0, "sine", hz / 3, (hz / 3) * (by > 0 ? 1.2 : 0.84), 0.07, 0.05);
    this.engine.log("stretch");
  }
}
