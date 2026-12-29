// @ts-check
// Pure audio decisions, kept apart from Web Audio so they can be tested: where a sound sits in the
// stereo field and how loud it is, how often each kind may play, the music's scale and chords for a
// world, and the music's mood from what is happening in the game.

import { Rng } from "../core/rng.js";

/**
 * Loudness and stereo position of a sound at an offset from the camera, in screen pixels.
 * Sounds fade to silence past `reach` and pan with their horizontal position.
 * @param {number} dx
 * @param {number} dy
 * @param {number} reach pixels from the centre at which a sound is silent
 * @returns {{ gain: number, pan: number }}
 */
export function placeSound(dx, dy, reach) {
  const d = Math.hypot(dx, dy);
  const t = Math.max(0, 1 - d / reach);
  return { gain: t * t, pan: Math.max(-1, Math.min(1, dx / reach)) };
}

/** Per-kind minimum spacing and a cap on sounds playing at once, so a busy pool never turns to noise. */
export class RateLimiter {
  /**
   * @param {Record<string, number>} spacing minimum seconds between two sounds of a kind
   * @param {number} maxVoices most one-shot sounds alive at once
   */
  constructor(spacing, maxVoices) {
    this.spacing = spacing;
    this.maxVoices = maxVoices;
    /** @type {Map<string, number>} */
    this.last = new Map();
    /** End times of the sounds currently playing. */
    /** @type {number[]} */
    this.playing = [];
  }

  /**
   * Whether a sound of `kind` may start at `time` and last `duration` seconds; records it if so.
   * @param {string} kind
   * @param {number} time
   * @param {number} duration
   */
  allow(kind, time, duration) {
    this.playing = this.playing.filter((end) => end > time);
    if (this.playing.length >= this.maxVoices) return false;
    const last = this.last.get(kind) ?? -Infinity;
    if (time - last < (this.spacing[kind] ?? 0)) return false;
    this.last.set(kind, time);
    this.playing.push(time + duration);
    return true;
  }
}

/** Semitone steps of the modes the music uses. */
export const MODES = Object.freeze({
  lydian: [0, 2, 4, 6, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
});

/**
 * Frequency of a MIDI note number.
 * @param {number} midi
 */
export function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * A world's musical theme, deterministic from its seed: a root note, and a cycle of chords built on
 * the Lydian mode (bright and floating) with a darker Dorian set for danger.
 * @param {string} seed
 */
export function themeFor(seed) {
  const rng = new Rng(`${seed}/music`);
  const root = 48 + rng.int(0, 7); // C3 .. F#3
  /** @param {number[]} mode @param {number} degree */
  const triad = (mode, degree) => [0, 2, 4].map((k) => {
    const i = degree + k;
    return root + mode[i % mode.length] + 12 * Math.floor(i / mode.length);
  });
  // Calm progressions move between the tonic, the bright raised fourth and the second.
  const calmDegrees = [0, 3, 1, 4, 0, 5, 1, 3];
  const offset = rng.int(0, calmDegrees.length);
  const calm = calmDegrees.map((_, k) => triad(MODES.lydian, calmDegrees[(k + offset) % calmDegrees.length]));
  const tense = [0, 3, 0, 6].map((d) => triad(MODES.dorian, d).map((n) => n - 12));
  return { root, calm, tense, melody: MODES.pentatonic.map((s) => root + 24 + s) };
}

/** Camera altitude (world units) at and below which the planet's music is all ground: the creature's scale. */
export const SPACE_LOW = 15;
/** Share of the planet's radius at and above which the planet's music is all sky: a whole continent in view. */
export const SPACE_HIGH = 0.8;

/**
 * How far the planet's music has gone from the ground to the sky for a camera altitude: 0 down among the
 * creatures, 1 when a continent or the whole globe is in view, eased in between on a log scale, so each
 * zoom step changes the music about as much as the last.
 * @param {number} altitude camera height above the ground, world units
 * @param {number} radius the planet's radius, world units
 * @returns {number} 0..1
 */
export function spaceFor(altitude, radius) {
  const lo = Math.log(SPACE_LOW);
  const hi = Math.log(Math.max(SPACE_LOW * 2, radius * SPACE_HIGH));
  const t = Math.max(0, Math.min(1, (Math.log(Math.max(1, altitude)) - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

/**
 * The music's mood from the state of play.
 * @param {{ danger: number, cells: number, editor: boolean, achieved: boolean, inPool: boolean, space?: number }} state
 *   `danger` 0..1 (a big predator closing in), `cells` the cells in the player's body, `space` 0..1 how high
 *   the planet's camera is (see `spaceFor`; ignored in the pool)
 * @returns {{ mode: "calm" | "tense", voices: number, plucks: number, volume: number, space: number }}
 *   `voices` pad voices sounding, `plucks` melody notes per ten seconds, `volume` 0..1 of the pool's
 *   score, `space` 0..1 how much the planet's sky layer has taken over from it
 */
export function moodFor(state) {
  const tense = state.inPool && state.danger > 0.35;
  const space = state.inPool ? 0 : Math.max(0, Math.min(1, state.space ?? 1));
  // A growing body fills out the harmony: one more voice per few cells, up to five.
  const voices = Math.min(5, 3 + Math.floor((state.cells - 1) / 4));
  // On the planet the pool's plucks thin out as the sky's glassy notes take over.
  const plucks = !state.inPool ? 1.5 * (1 - 0.8 * space) : tense ? 1 : state.achieved ? 6 : 3 + Math.min(3, state.cells / 4);
  // The sky layer carries the harmony up high, so the pool's warm pads step back under it.
  const volume = state.editor ? 0.45 : state.inPool ? 1 : 0.8 * (1 - 0.6 * space);
  return { mode: tense ? "tense" : "calm", voices, plucks, volume, space };
}

/**
 * The note for a position around a cell's membrane in the editor, stepped through the world's
 * pentatonic melody over two octaves, so dragging a part plays a little run in the music's key.
 * @param {number} position 0 at the nose .. 1 at the tail
 * @param {{ melody: number[] }} theme
 * @returns {number} MIDI note
 */
export function placementNote(position, theme) {
  const notes = [...theme.melody.map((n) => n - 12), ...theme.melody];
  const p = Math.max(0, Math.min(1, position));
  // Higher towards the nose: parts at the front sound brighter.
  return notes[Math.round((1 - p) * (notes.length - 1))];
}

/**
 * How loud a drag tick is for a drag speed, in CSS pixels per second: gentle drags barely whisper.
 * @param {number} speed
 */
export function dragGain(speed) {
  return Math.min(1, 0.15 + Math.max(0, speed) / 900);
}

/**
 * Pitch ratio of the rubbery creak when a part is pulled past the end of its reach: it sags as the pull
 * grows, so the limit can be heard.
 * @param {number} overshoot how far past the reach, as a share of the whole range (0..1)
 */
export function stretchBend(overshoot) {
  return 1 - 0.45 * Math.min(1, Math.max(0, overshoot) * 3);
}

/**
 * The timbre each kind of part makes when picked up or set down: an oscillator, a pitch multiplier on
 * its note, and a filtered noise colour for the wet, organic edge.
 * @type {Readonly<Record<"spines" | "flagella" | "eyes" | "jet" | "organ", { wave: OscillatorType, pitch: number, noise: BiquadFilterType, noiseHz: number, length: number }>>}
 */
export const PART_TIMBRES = Object.freeze({
  // Glassy, bright clicks for silica needles.
  spines: { wave: "triangle", pitch: 2, noise: "highpass", noiseHz: 4200, length: 0.09 },
  // A whippy swish for flagella.
  flagella: { wave: "sine", pitch: 1, noise: "bandpass", noiseHz: 1400, length: 0.2 },
  // A soft glassy bell for eyespots.
  eyes: { wave: "sine", pitch: 2.5, noise: "highpass", noiseHz: 6000, length: 0.35 },
  // A breathy pulse for the jet's vacuole.
  jet: { wave: "sine", pitch: 0.5, noise: "lowpass", noiseHz: 900, length: 0.25 },
  // A low, wet squelch for a body's organs.
  organ: { wave: "triangle", pitch: 0.375, noise: "lowpass", noiseHz: 600, length: 0.3 },
});
