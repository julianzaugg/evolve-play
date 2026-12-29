// @ts-check
// Sound effects for the Cell stage, each a tiny synthesiser voice: the swish of swimming, pops when
// eating, crunches, gulps, spine pings, dart zips, toxin hisses, chimes for dividing and fragments, and
// a low throb while a big predator is near. It reads the stage's effects log and events and never
// writes to the simulation.

import { FX } from "../core/stages/effects.js";
import { RateLimiter, midiToHz, placeSound } from "./mix.js";
import { noiseBurst, tone } from "./voices.js";

/** @typedef {import("./engine.js").AudioEngine} AudioEngine */
/** @typedef {import("../core/stages/cell.js").CellStage} CellStage */
/** @typedef {import("../core/stages/cell.js").StageEvent} StageEvent */

/** Minimum seconds between two sounds of each kind. */
const SPACING = { eat: 0.07, meat: 0.12, bite: 0.09, engulf: 0.15, spine: 0.12, dart: 0.08, cloud: 0.3, prick: 0.1, burst: 0.08 };
/** Most one-shot sounds playing at once. */
const MAX_VOICES = 14;

export class CellSoundscape {
  /**
   * @param {AudioEngine} engine
   * @param {CellStage} stage
   */
  constructor(engine, stage) {
    this.engine = engine;
    this.stage = stage;
    this.limiter = new RateLimiter(SPACING, MAX_VOICES);
    /** First effects-log entry not yet heard. */
    this.seq = stage.effects.seq;
    /** @type {{ source: AudioBufferSourceNode, filter: BiquadFilterNode, gain: GainNode } | null} */
    this.swim = null;
    /** @type {{ osc: OscillatorNode, lfo: OscillatorNode, gain: GainNode } | null} */
    this.throb = null;
  }

  /**
   * Play what happened since last frame and keep the continuous sounds in step.
   * @param {{ x: number, y: number, zoom: number }} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {boolean} running whether the simulation is advancing
   */
  update(camera, width, height, running) {
    const e = this.engine;
    if (!e.running) {
      this.seq = this.stage.effects.seq;
      return;
    }
    const s = this.stage;
    const E = s.effects;
    const reach = Math.hypot(width, height) * 0.6;
    for (let q = Math.max(this.seq, E.oldest); q < E.seq; q++) {
      const k = E.index(q);
      // Fights in another layer of the water are not heard, as they are not seen.
      if (E.z[k] >= 0 && s.playerSlot >= 0 && !s.sameLayer(s.agents.z[s.playerSlot], E.z[k])) continue;
      const dx = (wrapNear(E.x[k] - camera.x, s.width)) * camera.zoom;
      const dy = (wrapNear(E.y[k] - camera.y, s.height)) * camera.zoom;
      const mine = E.who[k] === s.playerId;
      const { gain, pan } = placeSound(dx, dy, reach);
      if (gain < 0.02 && !mine) continue;
      this.play(E.kind[k], mine ? Math.max(gain, 0.8) : gain, pan, E.size[k]);
    }
    this.seq = E.seq;
    this.updateSwim(running);
    this.updateThrob(running);
  }

  /**
   * @param {number} kind effects-log kind
   * @param {number} gain
   * @param {number} pan
   * @param {number} size world units, for pitch
   */
  play(kind, gain, pan, size) {
    const e = this.engine;
    const t = e.now;
    // Bigger bodies make deeper sounds.
    const depth = Math.max(0.5, Math.min(2, 10 / Math.max(3, size)));
    if (kind === FX.bite && this.limiter.allow("bite", t, 0.15)) this.crunch(gain, pan, depth);
    else if (kind === FX.engulf && this.limiter.allow("engulf", t, 0.4)) this.gulp(gain, pan, depth);
    else if (kind === FX.spine && this.limiter.allow("spine", t, 0.3)) this.ping(gain, pan);
    else if (kind === FX.prick && this.limiter.allow("prick", t, 0.25)) this.tick(gain, pan);
    else if (kind === FX.burst && this.limiter.allow("burst", t, 0.12)) this.burst(gain, pan, depth);
    else if (kind === FX.dart && this.limiter.allow("dart", t, 0.15)) this.zip(gain, pan);
    else if (kind === FX.cloud && this.limiter.allow("cloud", t, 0.8)) this.hiss(gain, pan);
    else if (kind === FX.eat && this.limiter.allow("eat", t, 0.1)) this.pop(gain * 0.6, pan, 1);
    else if (kind === FX.meat && this.limiter.allow("meat", t, 0.12)) this.pop(gain * 0.6, pan, 0.6);
    else if (kind === FX.jet && this.limiter.allow("jet", t, 0.35)) this.whoosh(gain, pan, depth);
    else if (kind === FX.lunge && this.limiter.allow("lunge", t, 0.4)) this.whoosh(gain * 0.9, pan, depth * 0.6);
    else if (kind === FX.grab && this.limiter.allow("grab", t, 0.3)) this.clasp(gain, pan, depth);
    else if (kind === FX.graze && this.limiter.allow("graze", t, 0.4)) this.pop(gain * 0.3, pan, 1.5);
  }

  /**
   * Sounds for the player's own story: division, fragments, milestones.
   * @param {StageEvent} event
   */
  onEvent(event) {
    if (!this.engine.running) return;
    if (event.type === "player-divided" || event.type === "player-remade") this.sweep();
    else if (event.type === "mate-answers") {
      // A call, and its answer from further off.
      this.chime([67, 74], 0.24, 0.16);
      this.tone(0.07, 0.4, "sine", midiToHz(74), midiToHz(79), 0.5, 0.8, 0.7);
    } else if (event.type === "mate-lost") this.tone(0.1, 0, "triangle", midiToHz(62), midiToHz(55), 0.6, 0.6);
    else if (event.type === "fragment") this.chime([79, 83, 86, 91], 0.25, 0.07);
    else if (event.type === "multicellular" || event.type === "creature-ready") this.milestone(event.type);
  }

  /**
   * A step on the way to a body, each its own little cue: a rising arpeggio over a soft swell when the body
   * first grows as tissue, and for a body ready to become a creature a deep bloom that rises through the
   * arpeggio into a shimmer.
   * @param {"multicellular" | "creature-ready"} kind
   */
  milestone(kind) {
    const swell = (/** @type {number} */ gain, /** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ seconds) => {
      const filter = this.noiseBurst(gain, 0, "lowpass", from, seconds, 0.7);
      if (filter) filter.frequency.exponentialRampToValueAtTime(to, this.engine.now + seconds);
    };
    if (kind === "multicellular") {
      swell(0.08, 250, 2200, 1.6);
      this.chime([72, 76, 79, 84, 88], 0.4, 0.16, "");
    } else {
      // A deep bloom, then the arpeggio climbing out of it, and a shimmer at the top.
      this.tone(0.22, 0, "sine", midiToHz(36), midiToHz(48), 2.6, 0.7);
      this.tone(0.1, 0, "triangle", midiToHz(48), midiToHz(55), 2.2, 0.7, 0.1);
      swell(0.1, 180, 3200, 2.4);
      this.chime([60, 67, 72, 76, 79, 84, 88, 91], 0.38, 0.13, "");
      for (let k = 0; k < 6; k++) this.tone(0.04, (k % 2 ? 1 : -1) * 0.5, "sine", midiToHz(96 + (k % 3) * 2), midiToHz(96 + (k % 3) * 2), 0.6, 0.8, 1.1 + k * 0.09);
    }
    this.engine.log(kind);
  }

  /** Release the continuous voices, e.g. when leaving the pool. */
  stop() {
    const t = this.engine.now;
    for (const v of [this.swim, this.throb]) {
      if (!v) continue;
      v.gain.gain.setTargetAtTime(0, t, 0.1);
    }
  }

  // --- Continuous sounds -------------------------------------------------------------------------

  /** @param {boolean} running */
  updateSwim(running) {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    if (!this.swim) {
      const source = ctx.createBufferSource();
      source.buffer = e.noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 0.8;
      filter.frequency.value = 400;
      const gain = /** @type {GainNode} */ (e.output(0, 0, 0.1));
      gain.gain.value = 0;
      source.connect(filter).connect(gain);
      source.start();
      this.swim = { source, filter, gain };
    }
    const s = this.stage;
    const me = s.playerSlot;
    let level = 0;
    let sprint = 0;
    if (running && me >= 0) {
      const top = s.topSpeed(me);
      const effort = top > 0 ? s.agents.speed[me] / top : 0;
      level = Math.min(1.5, effort);
      sprint = Math.max(0, effort - 1);
    }
    const t = e.now;
    // A soft, watery swish that grows with effort and brightens in a sprint.
    this.swim.gain.gain.setTargetAtTime(0.05 * level + 0.05 * sprint, t, 0.15);
    this.swim.filter.frequency.setTargetAtTime(320 + 260 * level + 600 * sprint, t, 0.2);
  }

  /** @param {boolean} running */
  updateThrob(running) {
    const e = this.engine;
    const ctx = /** @type {AudioContext} */ (e.ctx);
    if (!this.throb) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 52;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 1.6;
      const depth = ctx.createGain();
      depth.gain.value = 0.5;
      const gain = /** @type {GainNode} */ (e.output(0, 0, 0.15));
      gain.gain.value = 0;
      const tremolo = ctx.createGain();
      tremolo.gain.value = 0.5;
      lfo.connect(depth).connect(tremolo.gain);
      osc.connect(tremolo).connect(gain);
      osc.start();
      lfo.start();
      this.throb = { osc, lfo, gain };
    }
    const s = this.stage;
    // Closer predators throb louder and faster: a heartbeat for the hunted.
    const near = running && s.dangerSlot >= 0 ? Math.max(0, 1 - s.dangerDist / 400) : 0;
    const t = e.now;
    this.throb.gain.gain.setTargetAtTime(0.32 * near, t, 0.3);
    this.throb.lfo.frequency.setTargetAtTime(1.2 + 1.8 * near, t, 0.3);
  }

  // --- Voices ------------------------------------------------------------------------------------

  /**
   * A short burst of filtered noise (see voices.js).
   * @param {number} gain
   * @param {number} pan
   * @param {BiquadFilterType} type
   * @param {number} freq
   * @param {number} duration
   * @param {number} [wet]
   */
  noiseBurst(gain, pan, type, freq, duration, wet = 0.15) {
    return noiseBurst(this.engine, gain, pan, type, freq, duration, wet);
  }

  /**
   * A pitched blip with a pitch glide (see voices.js).
   * @param {number} gain
   * @param {number} pan
   * @param {OscillatorType} type
   * @param {number} from Hz
   * @param {number} to Hz
   * @param {number} duration
   * @param {number} [wet]
   * @param {number} [delay]
   */
  tone(gain, pan, type, from, to, duration, wet = 0.2, delay = 0) {
    tone(this.engine, gain, pan, type, from, to, duration, wet, delay);
  }

  /** @param {number} gain @param {number} pan @param {number} pitch */
  pop(gain, pan, pitch) {
    this.tone(gain * 0.5, pan, "sine", 520 * pitch, 900 * pitch, 0.07, 0.1);
    this.engine.log(pitch < 1 ? "meat" : "eat");
  }

  /** @param {number} gain @param {number} pan @param {number} depth */
  crunch(gain, pan, depth) {
    this.noiseBurst(gain * 0.45, pan, "bandpass", 1500 * depth, 0.09);
    this.tone(gain * 0.35, pan, "triangle", 160 * depth, 90 * depth, 0.08, 0.05);
    this.engine.log("bite");
  }

  /** @param {number} gain @param {number} pan @param {number} depth */
  gulp(gain, pan, depth) {
    this.tone(gain * 0.55, pan, "sine", 340 * depth, 70 * depth, 0.3, 0.25);
    this.noiseBurst(gain * 0.15, pan, "lowpass", 500, 0.25, 0.2);
    this.engine.log("engulf");
  }

  /** @param {number} gain @param {number} pan */
  ping(gain, pan) {
    this.tone(gain * 0.3, pan, "triangle", 2100, 1700, 0.25, 0.35);
    this.tone(gain * 0.18, pan, "sine", 3150, 2900, 0.18, 0.35);
    this.tone(gain * 0.4, pan, "sine", 140, 70, 0.14, 0.05, 0.03);
    this.engine.log("spine");
  }

  /**
   * A prick: a short, dry scratch, lighter than a stab's ping.
   * @param {number} gain
   * @param {number} pan
   */
  tick(gain, pan) {
    this.noiseBurst(gain * 0.22, pan, "highpass", 3200, 0.035);
    this.tone(gain * 0.12, pan, "triangle", 1800, 1400, 0.05, 0.02);
    this.engine.log("prick");
  }

  /**
   * A cell bursting: a wet pop, a falling bloop as its insides spill, and a few bubbles.
   * @param {number} gain
   * @param {number} pan
   * @param {number} depth
   */
  burst(gain, pan, depth) {
    this.noiseBurst(gain * 0.5, pan, "bandpass", 1100 * depth, 0.05, 0.25);
    this.tone(gain * 0.55, pan, "sine", 620 * depth, 120 * depth, 0.16, 0.3);
    this.tone(gain * 0.25, pan, "triangle", 260 * depth, 80 * depth, 0.22, 0.35, 0.02);
    for (let k = 0; k < 3; k++) this.tone(gain * 0.08, pan, "sine", (900 + k * 230) * depth, (1300 + k * 260) * depth, 0.04, 0.4, 0.07 + k * 0.05);
    this.engine.log("burst");
  }

  /** @param {number} gain @param {number} pan */
  zip(gain, pan) {
    this.tone(gain * 0.22, pan, "sawtooth", 2600, 500, 0.12, 0.1);
    this.engine.log("dart");
  }

  /**
   * Tentacles closing on something: a soft slap and a rubbery slide downwards.
   * @param {number} gain
   * @param {number} pan
   * @param {number} depth
   */
  clasp(gain, pan, depth) {
    this.noiseBurst(gain * 0.4, pan, "bandpass", 700 * depth, 0.06, 0.2);
    this.tone(gain * 0.4, pan, "triangle", 420 * depth, 150 * depth, 0.22, 0.25);
    this.tone(gain * 0.25, pan, "sine", 210 * depth, 95 * depth, 0.3, 0.3, 0.05);
    this.engine.log("grab");
  }

  /**
   * A jet jump: a rushing squirt of water rising in pitch, a soft thump, and a trail of bubbles.
   * @param {number} gain
   * @param {number} pan
   * @param {number} depth
   */
  whoosh(gain, pan, depth) {
    const filter = this.noiseBurst(gain * 0.4, pan, "bandpass", 500 * depth, 0.4, 0.3);
    if (filter) {
      filter.Q.value = 1.4;
      filter.frequency.exponentialRampToValueAtTime(2400 * depth, this.engine.now + 0.3);
    }
    this.tone(gain * 0.35, pan, "sine", 150 * depth, 55 * depth, 0.18, 0.1);
    for (let k = 0; k < 3; k++) this.tone(gain * 0.1, pan, "sine", (600 + k * 140) * depth, (950 + k * 160) * depth, 0.05, 0.3, 0.12 + k * 0.07);
    this.engine.log("jet");
  }

  /** @param {number} gain @param {number} pan */
  hiss(gain, pan) {
    const filter = this.noiseBurst(gain * 0.3, pan, "lowpass", 2400, 0.9, 0.4);
    if (filter) filter.frequency.exponentialRampToValueAtTime(300, this.engine.now + 0.9);
    // Bubbles rising through the cloud.
    for (let k = 0; k < 5; k++) this.tone(gain * 0.12, pan, "sine", 420 + k * 90, 800 + k * 110, 0.06, 0.3, 0.1 + k * 0.11);
    this.engine.log("cloud");
  }

  /**
   * Bell-like notes, struck one after another.
   * @param {number[]} notes MIDI
   * @param {number} gain
   * @param {number} [gap] seconds between notes
   * @param {string} [name] what the engine logs it as (by default, from how many notes it has)
   */
  chime(notes, gain, gap = 0.12, name) {
    notes.forEach((n, k) => {
      const hz = midiToHz(n);
      this.tone(gain * 0.4, 0, "sine", hz, hz, 1.2, 0.5, k * gap);
      this.tone(gain * 0.12, 0, "sine", hz * 2.76, hz * 2.76, 0.5, 0.5, k * gap);
    });
    if (name !== "") this.engine.log(name ?? (notes.length > 2 ? "fragment" : "ready"));
  }

  sweep() {
    this.tone(0.2, 0, "sine", 260, 880, 0.6, 0.5);
    this.tone(0.1, 0, "triangle", 390, 1320, 0.6, 0.5, 0.05);
    this.engine.log("divide");
  }
}

/**
 * The shortest offset across a wrap-around axis, for any distance.
 * @param {number} d
 * @param {number} size
 */
function wrapNear(d, size) {
  return d - size * Math.round(d / size);
}
