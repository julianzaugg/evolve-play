// @ts-check
// Plays the authored parts' own motions (`part-clips.js`) on one creature: a part just put on is tried out, and while
// the creature rests each part fidgets now and then. The output is port values per part, by the part's key
// (`Rigblocks.animated`), which the mesh lays on whatever pose the body holds; the body itself never moves for them,
// so the editor's rule that the body stays still holds.
//
// Render-side: it never touches the simulation. Its randomness (when each part fidgets, and which fidget) is its own
// generator, seeded, so the same creature fidgets the same way each time.

import { Rng } from "../../core/rng.js";
import { PART_CLIPS } from "./part-clips.js";

/** @typedef {import("./part-clips.js").PartClip} PartClip */

/** Seconds a part rests between fidgets: the least, and how much longer at most. */
const FIDGET_GAP = 3;
const FIDGET_SPREAD = 7;
/** How far into its first wait a part starts, at most, so parts on a new body do not all fidget together. */
const FIRST_WAIT = 0.6;

/**
 * @typedef {object} PartState
 * @property {string} family
 * @property {{ clip: Readonly<PartClip>, time: number } | null} playing
 * @property {number} wait seconds until its next fidget
 */

export class PartAnimator {
  /** @param {string} [seed] */
  constructor(seed = "parts") {
    this.rng = new Rng(seed);
    /** @type {Map<string, PartState>} */
    this.parts = new Map();
    /** Whether `sync` has seen a body yet (the parts of the first body are not "new"). */
    this.synced = false;
    /** The ports this frame, by part key (reused frame to frame). @type {Map<string, Record<string, number>>} */
    this.ports = new Map();
  }

  /**
   * Take the creature's animated parts as they are now (after a rebuild). Parts kept from before keep what they were
   * doing; parts gone are dropped. Returns the keys of the parts that are new since the last body (none the first time).
   * @param {{ key: string, family: string | null }[]} parts
   * @returns {string[]}
   */
  sync(parts) {
    const seen = new Set();
    /** @type {string[]} */
    const fresh = [];
    for (const p of parts) {
      if (!p.family || !PART_CLIPS[p.family]) continue;
      seen.add(p.key);
      if (this.parts.has(p.key)) continue;
      this.parts.set(p.key, { family: p.family, playing: null, wait: this.nextWait() * (this.synced ? 1 : this.rng.range(FIRST_WAIT, 1)) });
      if (this.synced) fresh.push(p.key);
    }
    for (const k of [...this.parts.keys()]) if (!seen.has(k)) this.parts.delete(k);
    this.synced = true;
    return fresh;
  }

  /** Seconds to the next fidget. */
  nextWait() {
    return FIDGET_GAP + this.rng.next() * FIDGET_SPREAD;
  }

  /**
   * Try a part out (it has just been put on): its family's `try`, over whatever it was doing.
   * @param {string} key
   * @returns {boolean} whether the part has a reaction
   */
  react(key) {
    const s = this.parts.get(key);
    if (!s) return false;
    s.playing = { clip: PART_CLIPS[s.family].try, time: 0 };
    s.wait = this.nextWait();
    return true;
  }

  /** Stop every motion at once and start the waits again (the player picked the body up). */
  halt() {
    for (const s of this.parts.values()) {
      s.playing = null;
      s.wait = this.nextWait();
    }
  }

  /**
   * Advance and return this frame's ports by part key (only parts in motion have an entry).
   * @param {number} dt seconds
   * @param {{ fidget?: boolean }} [opts] `fidget`: parts at rest may start a fidget (off while the player is busy)
   * @returns {ReadonlyMap<string, Record<string, number>>}
   */
  update(dt, opts = {}) {
    const fidget = opts.fidget ?? true;
    this.ports.clear();
    for (const [key, s] of this.parts) {
      if (!s.playing && fidget) {
        s.wait -= dt;
        const list = PART_CLIPS[s.family].fidgets;
        if (s.wait <= 0) {
          s.wait = this.nextWait();
          if (list.length) s.playing = { clip: list[this.rng.int(0, list.length)], time: 0 };
        }
      }
      const p = s.playing;
      if (!p) continue;
      p.time += dt;
      const u = p.time / p.clip.duration;
      if (u >= 1) {
        s.playing = null;
        continue;
      }
      /** @type {Record<string, number>} */
      const out = {};
      for (const [name, f] of Object.entries(p.clip.ports)) out[name] = f(u);
      this.ports.set(key, out);
    }
    return this.ports;
  }

  /** Whether any part is in motion. */
  get busy() {
    for (const s of this.parts.values()) if (s.playing) return true;
    return false;
  }
}
