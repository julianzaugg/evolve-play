// @ts-check
// Sounds of the yard: metal on metal, a hum while a piece is drawn out, air when paint goes on. Like all audio
// it only listens.

import { noiseBurst, tone } from "./voices.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

export class YardSounds {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    this.next = 0;
    this.struck = 0;
  }

  get ready() {
    return this.engine.running;
  }

  /** @param {number} heavy 0..1 */
  lift(heavy) {
    if (!this.ready) return;
    tone(this.engine, 0.12, 0, "triangle", 240 - 90 * heavy, 420 - 130 * heavy, 0.12, 0.2);
    noiseBurst(this.engine, 0.05, 0, "highpass", 2600, 0.05, 0.1);
  }

  /** Set down: a clank with a ring to it, deeper for a big piece. @param {number} heavy 0..1 */
  set(heavy) {
    if (!this.ready) return;
    const hz = 520 - 330 * heavy;
    noiseBurst(this.engine, 0.16, 0, "bandpass", hz * 3, 0.05, 0.25);
    tone(this.engine, 0.13, 0, "square", hz, hz * 0.96, 0.05, 0.3);
    tone(this.engine, 0.08, 0, "sine", hz * 2.76, hz * 2.74, 0.35, 0.5);
  }

  /** A notch while a handle is drawn. @param {number} at 0..1 how far drawn */
  notch(at) {
    if (!this.ready || this.engine.now < this.next) return;
    this.next = this.engine.now + 0.045;
    const hz = 300 * Math.pow(2, Math.max(0, Math.min(1, at)) * 1.5);
    tone(this.engine, 0.035, 0, "triangle", hz, hz * 1.01, 0.04, 0.1);
  }

  away() {
    if (!this.ready) return;
    tone(this.engine, 0.12, 0, "triangle", 420, 130, 0.2, 0.3);
    noiseBurst(this.engine, 0.09, 0, "bandpass", 700, 0.2, 0.3);
  }

  spray() {
    if (!this.ready) return;
    noiseBurst(this.engine, 0.07, 0, "highpass", 4200, 0.16, 0.12);
  }

  tap() {
    if (!this.ready) return;
    tone(this.engine, 0.06, 0, "sine", 660, 700, 0.05, 0.1);
  }

  /** The ship leaves the yard. */
  launch() {
    if (!this.ready) return;
    noiseBurst(this.engine, 0.22, 0, "lowpass", 500, 0.9, 0.5);
    tone(this.engine, 0.16, 0, "sawtooth", 60, 190, 0.8, 0.4);
    for (const [k, hz] of [330, 415, 494, 659].entries()) tone(this.engine, 0.08, 0, "sine", hz, hz, 0.5, 0.5, 0.08 * k);
  }

  /** A weapon of a vehicle goes off, each as it would. @param {string} kind */
  fire(kind) {
    if (!this.ready) return;
    const e = this.engine;
    // Loudness is balanced as heard on small speakers, which give nothing under about 250 Hz.
    if (kind === "lance" || kind === "stinger") tone(e, 0.3, 0, "sawtooth", 620, 590, 0.2, 0.15);
    else if (kind === "ballista") {
      tone(e, 0.3, 0, "triangle", 420, 190, 0.24, 0.15);
      noiseBurst(e, 0.45, 0, "bandpass", 1900, 0.09, 0.1);
    } else if (kind === "catapult") {
      noiseBurst(e, 0.35, 0, "bandpass", 800, 0.18, 0.1);
      tone(e, 0.4, 0, "triangle", 300, 110, 0.16, 0.15, 0.13);
      noiseBurst(e, 0.6, 0, "lowpass", 1300, 0.09, 0.15, 0.13);
    } else if (kind === "cannon" || kind === "turret") {
      const deep = kind === "cannon" ? 1 : 1.5;
      tone(e, 0.5, 0, "sine", 150 * deep, 38 * deep, 0.4, 0.5);
      noiseBurst(e, 0.9, 0, "lowpass", 1700 * deep, 0.4, 0.5);
      noiseBurst(e, 0.5, 0, "bandpass", 2200, 0.06, 0.2);
    } else if (kind === "harpoon") {
      // A thump, and the line running out.
      tone(e, 0.4, 0, "triangle", 330, 120, 0.14, 0.2);
      noiseBurst(e, 0.3, 0, "bandpass", 1500, 0.5, 0.2, 0.04);
    } else if (kind === "torpedo" || kind === "minelayer") {
      const big = kind === "torpedo" ? 1 : 0.6;
      noiseBurst(e, 0.7 * big, 0, "lowpass", 900, 0.6, 0.35);
      tone(e, 0.3 * big, 0, "sine", 260, 90, 0.35, 0.3);
      if (kind === "torpedo") tone(e, 0.07, 0, "sawtooth", 130, 230, 1.1, 0.3, 0.15);
    } else if (kind === "repeater") {
      noiseBurst(e, 1.1, 0, "bandpass", 1500, 0.07, 0.12);
      tone(e, 0.3, 0, "triangle", 560, 190, 0.07, 0.1);
    } else if (kind === "rack") {
      noiseBurst(e, 0.7, 0, "bandpass", 1100, 0.65, 0.3);
      tone(e, 0.09, 0, "sawtooth", 160, 380, 0.4, 0.2);
    } else {
      noiseBurst(e, 0.4, 0, "bandpass", 1200, 0.05, 0.1);
      tone(e, 0.16, 0, "square", 240, 160, 0.06, 0.1);
      tone(e, 0.09, 0, "sine", 1250, 460, 0.9, 0.3, 0.08);
    }
  }
  /** What was fired comes down. @param {string} shot @param {boolean} wet */
  strike(shot, wet) {
    if (!this.ready || this.engine.now < this.struck) return;
    this.struck = this.engine.now + 0.05;
    const e = this.engine;
    const bursts = shot === "shell" || shot === "rocket" || shot === "bomb" || shot === "torpedo" || shot === "mine";
    if (bursts) {
      const big = shot === "bomb" ? 1.25 : 0.85;
      tone(e, 0.45 * big, 0, "sine", 110, 32, 0.55, 0.5);
      noiseBurst(e, 0.8 * big, 0, "lowpass", 1300, 0.7, 0.5);
    }
    if (wet) noiseBurst(e, shot === "bullet" ? 0.12 : 0.4, 0, "bandpass", 1300, 0.35, 0.3);
    else if (!bursts) {
      const small = shot === "bullet" || shot === "arrow" || shot === "harpoon";
      tone(e, small ? 0.22 : 0.35, 0, "triangle", small ? 420 : 280, small ? 200 : 90, 0.09, 0.12);
      noiseBurst(e, small ? 0.2 : 0.5, 0, "lowpass", 1500, 0.07, 0.1);
    }
  }

  /** @param {number} pan */
  shot(pan) {
    if (!this.ready || this.engine.now < this.next) return;
    this.next = this.engine.now + 0.06;
    tone(this.engine, 0.09, pan, "sawtooth", 1100, 260, 0.12, 0.2);
  }
}
