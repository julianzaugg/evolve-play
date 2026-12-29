// @ts-check
// The introduction's own sounds, under its music (`opening-music.js`): the first blast, a star taking light, the
// rumble of a molten world, rain, the hush under water, the wind on a shore, what falls and burns there, and the ship.

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

/**
 * A slow wash of filtered noise: it rises, holds and dies away while its filter glides.
 * @param {AudioEngine} e
 * @param {{ gain: number, type: BiquadFilterType, from: number, to: number, rise: number, hold: number, fall: number, wet?: number }} w
 *   `from` and `to` Hz; `rise`, `hold` and `fall` seconds
 * @param {GainNode[]} live washes sounding, to cut short
 */
function wash(e, w, live) {
  const out = e.output(1, 0, w.wet ?? 0.4);
  if (!out) return;
  const ctx = /** @type {AudioContext} */ (e.ctx);
  const t = e.now;
  const end = t + w.rise + w.hold + w.fall;
  const source = ctx.createBufferSource();
  source.buffer = e.noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = w.type;
  filter.frequency.setValueAtTime(w.from, t);
  filter.frequency.exponentialRampToValueAtTime(w.to, end);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(w.gain, t + w.rise);
  env.gain.setValueAtTime(w.gain, t + w.rise + w.hold);
  env.gain.linearRampToValueAtTime(0, end);
  source.connect(filter).connect(env).connect(out);
  source.start(t);
  source.stop(end);
  live.push(out);
  source.onended = () => {
    out.disconnect();
    live.splice(live.indexOf(out), 1);
  };
}

/** What sounds when, seconds into the introduction. */
const CUES = Object.freeze([
  { at: 8.5, name: "first light", wash: { gain: 0.85, type: "lowpass", from: 2400, to: 45, rise: 0.04, hold: 1.2, fall: 8 } },
  { at: 35, name: "falling in", wash: { gain: 0.24, type: "lowpass", from: 60, to: 260, rise: 4.5, hold: 0.6, fall: 5 } },
  { at: 50, name: "ignition", wash: { gain: 0.42, type: "lowpass", from: 900, to: 70, rise: 0.12, hold: 0.6, fall: 5 } },
  { at: 54, name: "fire", wash: { gain: 0.55, type: "lowpass", from: 50, to: 110, rise: 5, hold: 4, fall: 4 } },
  { at: 64, name: "rain", wash: { gain: 0.08, type: "highpass", from: 2600, to: 1500, rise: 2.5, hold: 2, fall: 3 } },
  { at: 70.2, name: "under water", wash: { gain: 0.28, type: "lowpass", from: 420, to: 160, rise: 1, hold: 16, fall: 2.4 } },
  { at: 89, name: "the shore", wash: { gain: 0.05, type: "bandpass", from: 700, to: 520, rise: 1.4, hold: 11, fall: 3 } },
  { at: 102.8, name: "it falls", wash: { gain: 0.16, type: "bandpass", from: 240, to: 1500, rise: 1.7, hold: 0.05, fall: 0.1 } },
  { at: 104.6, name: "the strike", wash: { gain: 0.8, type: "lowpass", from: 1500, to: 40, rise: 0.04, hold: 0.8, fall: 4.6 } },
  { at: 108.4, name: "a cold wind", wash: { gain: 0.07, type: "bandpass", from: 420, to: 900, rise: 1.4, hold: 2, fall: 2 } },
  { at: 117.4, name: "a small fire", wash: { gain: 0.03, type: "highpass", from: 1700, to: 2300, rise: 0.8, hold: 2, fall: 1.2 } },
  { at: 129.4, name: "a town burns", wash: { gain: 0.32, type: "lowpass", from: 130, to: 380, rise: 1.6, hold: 2.2, fall: 1.8 } },
  { at: 140.7, name: "it leaves", wash: { gain: 0.62, type: "lowpass", from: 60, to: 620, rise: 1.6, hold: 5.6, fall: 4.4 } },
]);

export class IntroSounds {
  /** @param {AudioEngine} engine */
  constructor(engine) {
    this.engine = engine;
    /** @type {GainNode[]} */
    this.live = [];
  }

  /**
   * Play what falls between two moments of the introduction.
   * @param {number} before
   * @param {number} now
   */
  play(before, now) {
    if (!this.engine.running) return;
    for (const cue of CUES) {
      if (before >= cue.at || now < cue.at) continue;
      this.engine.log(`intro: ${cue.name}`);
      wash(this.engine, /** @type {any} */ (cue.wash), this.live);
    }
  }

  /** Fade out whatever still sounds. */
  stop() {
    for (const out of this.live) out.gain.setTargetAtTime(0, this.engine.now, 0.25);
  }
}
