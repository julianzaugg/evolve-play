// @ts-check
// The two tiny synthesiser voices every sound effect is built from: a burst of filtered noise and a
// pitched blip with a glide. Shared by the Cell stage's soundscape and the editor's sounds.

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */

/**
 * A short burst of filtered noise. Returns the filter, so a caller can sweep it, or null when muted.
 * @param {AudioEngine} e
 * @param {number} gain
 * @param {number} pan
 * @param {BiquadFilterType} type
 * @param {number} freq
 * @param {number} duration
 * @param {number} [wet]
 * @param {number} [delay] seconds from now
 */
export function noiseBurst(e, gain, pan, type, freq, duration, wet = 0.15, delay = 0) {
  const ctx = /** @type {AudioContext} */ (e.ctx);
  const out = e.output(gain, pan, wet);
  if (!out) return null;
  const t = e.now + delay;
  const source = ctx.createBufferSource();
  source.buffer = e.noise;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(1, t + 0.005);
  env.gain.exponentialRampToValueAtTime(0.001, t + duration);
  source.connect(filter).connect(env).connect(out);
  source.start(t, Math.abs(Math.sin(t * 7.3)) * 1.5);
  source.stop(t + duration + 0.05);
  return filter;
}

/**
 * A pitched blip with a pitch glide.
 * @param {AudioEngine} e
 * @param {number} gain
 * @param {number} pan
 * @param {OscillatorType} type
 * @param {number} from Hz
 * @param {number} to Hz
 * @param {number} duration
 * @param {number} [wet]
 * @param {number} [delay] seconds from now
 */
export function tone(e, gain, pan, type, from, to, duration, wet = 0.2, delay = 0) {
  const ctx = /** @type {AudioContext} */ (e.ctx);
  const out = e.output(gain, pan, wet);
  if (!out) return;
  const t = e.now + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(1, t + 0.008);
  env.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(env).connect(out);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}
