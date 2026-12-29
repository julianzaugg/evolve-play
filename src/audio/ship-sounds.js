// @ts-check
// What flying a ship sounds like: engines that rise with its pace, the hum of each beam while it works, and
// short sounds for what happens. Synthesised, render-side, and never changes the simulation.

import { RateLimiter } from "./mix.js";
import { noiseBurst, tone } from "./voices.js";

/** Pitch of each beam's hum, how rough it is, and how loud: even to the ear on small speakers, which lose the low ones. @type {Readonly<Record<string, [number, OscillatorType, number]>>} */
const HUMS = Object.freeze({ warm: [110, "sawtooth", 1], cool: [330, "sine", 0.45], thicken: [165, "triangle", 1], thin: [247, "triangle", 0.8], flood: [82, "sawtooth", 1], drain: [220, "triangle", 0.8], take: [294, "triangle", 0.5], raise: [98, "sawtooth", 1], lower: [73, "sawtooth", 1.1], level: [131, "triangle", 1.3], laser: [523, "sawtooth", 0.75] });

export class ShipSounds {
  /** @param {import("./engine.js").AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    this.limiter = new RateLimiter({ hit: 0.12, burst: 0.08, gun: 0.1, chime: 0.25, other: 0.1 }, 14);
    /** @type {{ hum: OscillatorNode, humGain: GainNode, wind: AudioBufferSourceNode, filter: BiquadFilterNode, windGain: GainNode } | null} */
    this.steady = null;
  }

  /** The sounds that go on, made when sound first runs. */
  voices() {
    const e = this.engine;
    if (this.steady || !e.running || !e.ctx || !e.sfx) return this.steady;
    const ctx = e.ctx;
    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    humGain.gain.value = 0;
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 900;
    hum.connect(soft).connect(humGain).connect(e.sfx);
    hum.start();
    const wind = ctx.createBufferSource();
    wind.buffer = e.noise;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 160;
    filter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(filter).connect(windGain).connect(e.sfx);
    wind.start();
    this.steady = { hum, humGain, wind, filter, windGain };
    return this.steady;
  }

  /**
   * @param {{ push: number, beam: string }} now `push` 0..1 how fast it goes; `beam` the tool at work or ""
   */
  update({ push, beam }) {
    const s = this.voices();
    if (!s) return;
    const t = this.engine.now;
    s.windGain.gain.setTargetAtTime(0.17 * push, t, 0.12);
    s.filter.frequency.setTargetAtTime(140 + 420 * push, t, 0.15);
    const hum = HUMS[beam];
    s.humGain.gain.setTargetAtTime(hum ? 0.1 * hum[2] : 0, t, 0.05);
    if (hum) {
      if (s.hum.type !== hum[1]) s.hum.type = hum[1];
      s.hum.frequency.setTargetAtTime(hum[0], t, 0.03);
    }
  }

  /** Fall silent (the stage is left). */
  stop() {
    this.update({ push: 0, beam: "" });
  }

  /** @param {readonly { type: string }[]} events */
  hear(events) {
    const e = this.engine;
    if (!e.running) return;
    const chime = (/** @type {number[]} */ notes, gain = 0.08) => notes.forEach((f, k) => tone(e, gain, 0, "sine", f, f * 1.004, 0.5, 0.5, k * 0.09));
    for (const v of /** @type {any[]} */ (events)) {
      if (v.type === "asteroid") {
        const f = noiseBurst(e, 0.4, 0, "bandpass", 2600, v.seconds, 0.4);
        f?.frequency.exponentialRampToValueAtTime(180, e.now + v.seconds);
        tone(e, 0.12, 0, "sine", 1400, 90, v.seconds, 0.4);
      } else if (v.type === "burst" && v.kind === "asteroid") {
        noiseBurst(e, 1, 0, "lowpass", 150, 4, 0.7);
        noiseBurst(e, 0.6, 0, "lowpass", 900, 0.8, 0.5);
        tone(e, 0.4, 0, "sine", 80, 22, 2.4, 0.4);
      } else if (v.type === "canyon") {
        const f = noiseBurst(e, 0.8, 0, "lowpass", 900, 3.2, 0.5);
        f?.frequency.exponentialRampToValueAtTime(120, e.now + 3);
        tone(e, 0.25, 0, "sine", 70, 34, 2.6, 0.3);
      } else if (v.type === "buster-away") {
        for (let k = 0; k < 7; k++) tone(e, 0.08, 0, "square", 660, 655, 0.12, 0.3, k * 0.5);
        tone(e, 0.12, 0, "sine", 900, 70, v.seconds, 0.4);
      } else if (v.type === "world-broken") {
        // The world groans for as long as it takes to come apart.
        const f = noiseBurst(e, 0.5, 0, "lowpass", 110, 6, 0.6);
        f?.frequency.linearRampToValueAtTime(420, e.now + 4.5);
        tone(e, 0.3, 0, "sawtooth", 26, 62, 4.6, 0.5);
      } else if (v.type === "world-apart") {
        noiseBurst(e, 1, 0, "lowpass", 220, 8, 0.8);
        noiseBurst(e, 0.8, 0, "lowpass", 1400, 1.2, 0.6);
        tone(e, 0.5, 0, "sine", 90, 18, 5, 0.6);
      } else if (v.type === "eruption") {
        noiseBurst(e, 0.8, 0, "lowpass", 190, 7, 0.6);
        tone(e, 0.3, 0, "sine", 60, 26, 3, 0.4);
      } else if (v.type === "missiles") {
        for (let k = 0; k < 6; k++) noiseBurst(e, 0.5, 0, "bandpass", 900 + k * 130, 0.45, 0.2, k * 0.09);
      } else if (v.type === "gun" && this.limiter.allow("gun", e.now, 0.4)) {
        // A crack with a knock under it, high enough for small speakers.
        tone(e, 0.36, 0, "triangle", 620, 170, 0.1, 0.12);
        noiseBurst(e, 1.1, 0, "bandpass", 1700, 0.1, 0.12);
      } else if (v.type === "burst" && this.limiter.allow("burst", e.now, 0.6)) {
        noiseBurst(e, v.big ? 0.9 : 0.8, 0, "lowpass", v.big ? 900 : 1700, v.big ? 1.1 : 0.32, 0.3);
        tone(e, v.big ? 0.4 : 0.14, 0, "sine", v.big ? 120 : 210, v.big ? 36 : 80, v.big ? 0.7 : 0.2, 0.3);
      } else if (v.type === "hit" && this.limiter.allow("hit", e.now, 0.3)) {
        noiseBurst(e, 0.8, 0, "bandpass", 900, 0.22, 0.2);
        tone(e, 0.2, 0, "square", 260, 90, 0.2, 0.1);
      } else if (v.type === "flung" && this.limiter.allow("other", e.now, 0.5)) {
        // A whoosh that climbs with it.
        const f = noiseBurst(e, 0.5 + 0.35 * v.hard, 0, "bandpass", 420, 0.5 + 0.6 * v.hard, 0.35);
        f?.frequency.exponentialRampToValueAtTime(900 + 1900 * v.hard, e.now + 0.35 + 0.5 * v.hard);
        tone(e, 0.12, 0, "sine", 240, 420 + 700 * v.hard, 0.35 + 0.5 * v.hard, 0.3);
      } else if (v.type === "splash" && this.limiter.allow("other", e.now, 0.5)) {
        noiseBurst(e, 0.75, 0, "lowpass", 1500, 0.55, 0.35);
        noiseBurst(e, 0.45, 0, "bandpass", 3200, 0.35, 0.3, 0.05);
        tone(e, 0.16, 0, "sine", 300, 110, 0.22, 0.2);
      } else if (v.type === "thud" && this.limiter.allow("other", e.now, 0.4)) {
        tone(e, 0.4, 0, "sine", 150, 60, 0.22, 0.15);
        noiseBurst(e, 0.6, 0, "lowpass", 600, 0.16, 0.15);
      } else if (v.type === "animal-lost" && this.limiter.allow("burst", e.now, 0.6)) {
        if (v.how === "burst") {
          // A balloon's pop, and what falls after it.
          noiseBurst(e, 1.1, 0, "bandpass", 1500, 0.09, 0.2);
          tone(e, 0.34, 0, "triangle", 520, 90, 0.14, 0.2);
          for (let k = 0; k < 4; k++) tone(e, 0.07, 0, "sine", 300 - k * 35, 150, 0.07, 0.2, 0.28 + k * 0.09);
        } else if (v.how === "drowned") for (let k = 0; k < 5; k++) tone(e, 0.16, 0, "sine", 210 + k * 45, 420 + k * 70, 0.09, 0.3, k * 0.13);
        else if (v.how === "burnt") noiseBurst(e, 0.8, 0, "bandpass", 2600, 0.9, 0.4);
        else {
          tone(e, 0.45, 0, "sine", 130, 42, 0.35, 0.2);
          noiseBurst(e, 0.9, 0, "lowpass", 800, 0.28, 0.2);
        }
      } else if (v.type === "aboard" && this.limiter.allow("chime", e.now, 0.5)) chime([523, 784]);
      else if (v.type === "set-down" && this.limiter.allow("chime", e.now, 0.5)) chime([784, 587], 0.06);
      else if (["level", "web", "colony", "city-taken", "pact", "route-open", "route-saved"].includes(v.type)) chime([392, 523, 659, 784]);
      else if (["raid", "war", "ship-lost", "pact-broken", "route-robbed"].includes(v.type)) [220, 175, 220, 175].forEach((f, k) => tone(e, 0.1, 0, "sawtooth", f, f * 0.98, 0.22, 0.4, k * 0.24));
      else if (v.type === "jump") {
        const f = noiseBurst(e, 0.3, 0, "bandpass", 220, 1.6, 0.5);
        f?.frequency.exponentialRampToValueAtTime(2400, e.now + 1.2);
        tone(e, 0.09, 0, "sine", 110, 660, 1.3, 0.5);
      } else if (v.type === "bomb-away") tone(e, 0.16, 0, "sine", 1100, 260, 0.9, 0.2);
      else if (v.type === "city-falls") noiseBurst(e, 0.5, 0, "lowpass", 160, 1.4, 0.4);
    }
  }
}
