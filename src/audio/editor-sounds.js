// @ts-check
// Sounds for the Cell editor: tactile, wet and organic, and in the music's key so handling parts sounds
// musical rather than clicky. Picking a part up bloops, dragging it ticks up and down the world's scale,
// pulling it past its reach creaks, and setting it down plops. Like all audio it only listens.

import { PART_TIMBRES, RateLimiter, dragGain, midiToHz, placementNote, stretchBend, themeFor } from "./mix.js";
import { noiseBurst, tone } from "./voices.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {keyof typeof PART_TIMBRES} PartSound */

/** Minimum seconds between two sounds of each kind, so fast drags never stack up voices. */
const SPACING = { tick: 0.05, creak: 0.12, shimmer: 0.4, card: 0.06, splice: 0.08 };

export class EditorSounds {
  /**
   * @param {AudioEngine} engine
   * @param {string} seed the world's seed, for its musical key
   */
  constructor(engine, seed) {
    this.engine = engine;
    this.theme = themeFor(seed);
    this.limiter = new RateLimiter(SPACING, 8);
    /** The last note a drag played, so ticks sound only when the note changes. */
    this.lastNote = -1;
  }

  /** @param {string} seed */
  setSeed(seed) {
    this.theme = themeFor(seed);
  }

  get ready() {
    return this.engine.running;
  }

  /**
   * A soft, wet bloop as a part is picked up, coloured by what kind of part it is.
   * @param {PartSound} part
   * @param {number} position 0 nose .. 1 tail
   */
  pickUp(part, position) {
    if (!this.ready) return;
    const t = PART_TIMBRES[part];
    const hz = midiToHz(placementNote(position, this.theme)) * t.pitch;
    noiseBurst(this.engine, 0.12, 0, t.noise, t.noiseHz, 0.08, 0.2);
    tone(this.engine, 0.22, 0, t.wave, hz * 0.7, hz, t.length, 0.3);
    this.lastNote = -1;
    this.engine.log("pick-up");
  }

  /**
   * Quiet viscous ticks while dragging, stepping through the scale as the part moves round the body.
   * @param {PartSound} part
   * @param {number} position
   * @param {number} speed drag speed in CSS pixels per second
   */
  drag(part, position, speed) {
    if (!this.ready) return;
    const note = placementNote(position, this.theme);
    if (note === this.lastNote) return;
    this.lastNote = note;
    if (!this.limiter.allow("tick", this.engine.now, 0.08)) return;
    const hz = midiToHz(note) * PART_TIMBRES[part].pitch;
    const gain = 0.1 * dragGain(speed);
    tone(this.engine, gain, 0, "sine", hz, hz * 1.02, 0.07, 0.25);
    noiseBurst(this.engine, gain * 0.5, 0, "bandpass", 900, 0.04, 0.1);
    this.engine.log("tick");
  }

  /**
   * A rubbery creak that sags in pitch as a part is pulled past the end of its reach.
   * @param {number} overshoot share of the range past the reach
   */
  stretch(overshoot) {
    if (!this.ready || !this.limiter.allow("creak", this.engine.now, 0.12)) return;
    const bend = stretchBend(overshoot);
    const hz = midiToHz(this.theme.root) * bend;
    tone(this.engine, 0.12, 0, "sawtooth", hz * 1.06, hz, 0.12, 0.05);
    noiseBurst(this.engine, 0.05, 0, "lowpass", 400 * bend, 0.1, 0.05);
    this.engine.log("creak");
  }

  /**
   * A satisfying plop as a part settles where it is set down; a new part adds a short rising chime.
   * @param {PartSound} part
   * @param {number} position
   * @param {boolean} fresh whether this part has only just appeared
   */
  drop(part, position, fresh) {
    if (!this.ready) return;
    const t = PART_TIMBRES[part];
    const hz = midiToHz(placementNote(position, this.theme)) * t.pitch;
    tone(this.engine, 0.28, 0, "sine", hz * 1.6, hz * 0.8, 0.12, 0.2);
    tone(this.engine, 0.12, 0, t.wave, hz, hz, t.length, 0.4, 0.05);
    noiseBurst(this.engine, 0.08, 0, "lowpass", 700, 0.1, 0.15);
    if (fresh) {
      [0, 2, 4].forEach((step, k) => {
        const n = this.theme.melody[step] ?? this.theme.root + 24;
        tone(this.engine, 0.1, 0, "sine", midiToHz(n), midiToHz(n), 0.5, 0.5, 0.1 + k * 0.08);
      });
    }
    this.lastNote = -1;
    this.engine.log(fresh ? "drop-new" : "drop");
  }

  /** A dissolving fizz and pop as a knocked-out part is dragged off the cell. */
  lose() {
    if (!this.ready) return;
    const filter = noiseBurst(this.engine, 0.16, 0, "highpass", 3000, 0.45, 0.35);
    if (filter) filter.frequency.exponentialRampToValueAtTime(800, this.engine.now + 0.45);
    const hz = midiToHz(this.theme.root + 12);
    tone(this.engine, 0.2, 0, "sine", hz * 1.5, hz * 0.6, 0.18, 0.2, 0.25);
    this.engine.log("lose");
  }

  /**
   * A gentle pluck as a mutation card is chosen, a different note for each card.
   * @param {number} index
   */
  card(index) {
    if (!this.ready || !this.limiter.allow("card", this.engine.now, 0.3)) return;
    const n = this.theme.melody[index % this.theme.melody.length];
    tone(this.engine, 0.16, 0, "triangle", midiToHz(n), midiToHz(n), 0.4, 0.45);
    tone(this.engine, 0.06, 0, "sine", midiToHz(n + 12), midiToHz(n + 12), 0.25, 0.45);
    this.engine.log("card");
  }

  /**
   * A short DNA zip: upward as a fragment is spliced in, downward as it is taken out.
   * @param {boolean} spliced
   */
  splice(spliced) {
    if (!this.ready || !this.limiter.allow("splice", this.engine.now, 0.2)) return;
    const lo = midiToHz(this.theme.root + 12);
    const hi = midiToHz(this.theme.root + 24);
    tone(this.engine, 0.1, 0, "sawtooth", spliced ? lo : hi, spliced ? hi : lo, 0.14, 0.2);
    noiseBurst(this.engine, 0.05, 0, "bandpass", spliced ? 2500 : 1200, 0.12, 0.15);
    this.engine.log(spliced ? "splice" : "unsplice");
  }

  /** A faint shimmer as the reach of a part lights up under the pointer. */
  shimmer() {
    if (!this.ready || !this.limiter.allow("shimmer", this.engine.now, 0.5)) return;
    for (let k = 0; k < 3; k++) {
      const n = this.theme.melody[(k * 2) % this.theme.melody.length] + 12;
      tone(this.engine, 0.035, 0, "sine", midiToHz(n), midiToHz(n), 0.4, 0.6, k * 0.05);
    }
    this.engine.log("shimmer");
  }

  /** A squelchy split as the cell divides (the division chime follows from the soundscape). */
  divide() {
    if (!this.ready) return;
    const hz = midiToHz(this.theme.root);
    tone(this.engine, 0.25, 0, "sine", hz * 2, hz, 0.22, 0.2);
    noiseBurst(this.engine, 0.12, 0, "bandpass", 600, 0.22, 0.2);
    this.engine.log("split");
  }

  /** A soft, damped thud: this part cannot move this time. */
  refuse() {
    if (!this.ready) return;
    const hz = midiToHz(this.theme.root - 12);
    tone(this.engine, 0.18, 0, "sine", hz * 1.2, hz, 0.12, 0.05);
    this.engine.log("refuse");
  }
}
