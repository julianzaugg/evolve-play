// @ts-check
// The audio engine: one AudioContext, a master bus with a gentle compressor, a reverb whose impulse
// response is synthesised from noise, and separate buses for effects and music. Everything is synthesised
// (there are no sound files). Audio is render-side: it reads the game and never changes it.

const STORAGE_VOLUME = "evolve.audio.volume";
/** Set for one page change, so that sound turned off stays off on the page the game goes on to. */
const CARRY_MUTED = "evolve.audio.carry-muted";

/** Whether the page before this one handed on its silence. Asked once. */
function carriedMute() {
  try {
    const carried = sessionStorage.getItem(CARRY_MUTED) === "1";
    sessionStorage.removeItem(CARRY_MUTED);
    return carried;
  } catch {
    return false;
  }
}
const STORAGE_MUSIC = "evolve.audio.music";
const STORAGE_EFFECTS = "evolve.audio.effects";
/** How loud the two parts are against each other when both are all the way up. */
const EFFECTS_GAIN = 0.9;
const MUSIC_GAIN = 0.55;

/**
 * @param {string} key
 * @returns {string | null}
 */
function load(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private windows, blocked site data); settings then last a session.
  }
}

/**
 * A kept volume, 0..1, or what it is when none is kept.
 * @param {string} key
 * @param {number} otherwise
 */
function loadVolume(key, otherwise) {
  const kept = load(key);
  const v = Number(kept);
  return kept !== null && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : otherwise;
}

/**
 * The next number of a fixed sequence, whole 32-bit arithmetic. (It was a plain multiplication until 2026-12-22, whose lost
 * low digits made it repeat within an eighth of a second: noise throbbed, and one side of the reverb buzzed at 115 Hz.)
 * @param {number} s
 */
export const nextNoise = (s) => (Math.imul(s, 1664525) + 1013904223) >>> 0;

export class AudioEngine {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** Never kept: every visit begins with the sound on, and turning it off lasts until the page is left. */
    this.muted = carriedMute();
    this.volume = loadVolume(STORAGE_VOLUME, 0.8);
    /** The music's and the effects' own volumes, under `volume`. */
    this.musicVolume = loadVolume(STORAGE_MUSIC, 1);
    this.effectsVolume = loadVolume(STORAGE_EFFECTS, 1);
    /** Names of recent sounds, newest last, for debugging and automated checks. */
    /** @type {{ name: string, time: number }[]} */
    this.recent = [];
    /** @type {GainNode | null} */
    this.master = null;
    /** @type {GainNode | null} */
    this.sfx = null;
    /** @type {GainNode | null} */
    this.music = null;
    /** @type {ConvolverNode | null} */
    this.reverb = null;
    /** @type {AudioBuffer | null} */
    this.noise = null;
    /** When sound was last asked to start, ms: see `waking`. */
    this.asked = -Infinity;
    /** Told when sound starts or stops, for whatever shows it. */
    this.onChange = () => {};
    /** Whether `ctx` is the one that plays, made by `start`, and not one given to `build` to measure in. */
    this.live = false;
    // A finger going down is not yet permission to play on a phone: iOS takes it only as the finger lifts. So
    // whatever asked on the way down is asked again on the way up, on every page.
    if (typeof window !== "undefined") {
      for (const type of ["pointerup", "touchend", "click"]) window.addEventListener(type, () => this.wake(), true);
    }
  }

  /** Resume the live context if something has asked for sound and it is not yet running. */
  wake() {
    if (this.live && this.ctx && this.ctx.state !== "running") this.ctx.resume();
  }

  /** Whether anything can be heard: it runs and is not turned off. A page is silent until its first press or key. */
  get heard() {
    return this.running && !this.muted;
  }
  /**
   * Whether it is silent, or was until this very press: a press on a sound button starts sound by being a press, so what
   * the player saw was silence, and the button must not then turn off what it has only just turned on.
   */
  get waking() {
    return !this.running || performance.now() - this.asked < 700;
  }

  /** Whether sound can play (the context exists and is running). */
  get running() {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Current audio time in seconds. */
  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /**
   * Create or resume the audio context. Browsers only allow this from a user gesture, so call it from
   * a click or key handler.
   */
  start() {
    const Ctor = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
    if (!Ctor) return;
    if (!this.running) this.asked = performance.now();
    if (!this.ctx) {
      this.live = true;
      const ctx = /** @type {AudioContext} */ (new Ctor());
      ctx.onstatechange = () => this.onChange();
      this.build(ctx);
    }
    this.wake();
  }

  /**
   * Set up the buses in a context: the live one, or an offline one to render and measure sounds in.
   * @param {AudioContext} ctx
   */
  build(ctx) {
    this.ctx = ctx;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.3;
    this.master = ctx.createGain();
    this.master.connect(compressor).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = EFFECTS_GAIN * this.effectsVolume;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = MUSIC_GAIN * this.musicVolume;
    this.music.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.reverb.connect(wet).connect(this.master);
    this.noise = this.whiteNoise(2);
    this.applyVolume();
  }

  /**
   * Pause all sound while the page is hidden and pick it up again when it shows: the music is scheduled
   * from the frame loop, which stops in a hidden tab, so its lasting voices would otherwise drone on alone.
   * @param {boolean} hidden
   */
  setHidden(hidden) {
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend();
    else this.ctx.resume();
  }

  /** Call before going on to another page of the game. */
  carryMute() {
    try {
      if (this.muted) sessionStorage.setItem(CARRY_MUTED, "1");
    } catch {
      // Without storage the next page simply begins with sound.
    }
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this.muted = muted;
    this.applyVolume();
  }

  /** @param {number} volume 0..1 */
  setVolume(volume) {
    this.volume = Math.max(0, Math.min(1, volume));
    save(STORAGE_VOLUME, String(this.volume));
    this.applyVolume();
  }

  /**
   * Set the music's or the effects' own volume.
   * @param {"music" | "effects"} part
   * @param {number} volume 0..1
   */
  setPart(part, volume) {
    const v = Math.max(0, Math.min(1, volume));
    if (part === "music") this.musicVolume = v;
    else this.effectsVolume = v;
    save(part === "music" ? STORAGE_MUSIC : STORAGE_EFFECTS, String(v));
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx || !this.master) return;
    this.music?.gain.setTargetAtTime(MUSIC_GAIN * this.musicVolume, this.ctx.currentTime, 0.05);
    this.sfx?.gain.setTargetAtTime(EFFECTS_GAIN * this.effectsVolume, this.ctx.currentTime, 0.05);
    const target = this.muted ? 0 : this.volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  /**
   * Note that a sound played, for `recent`.
   * @param {string} name
   */
  log(name) {
    this.recent.push({ name, time: this.now });
    if (this.recent.length > 40) this.recent.shift();
  }

  /**
   * Seconds of white noise, generated once and reused by every noisy sound.
   * @param {number} seconds
   */
  whiteNoise(seconds) {
    const ctx = /** @type {AudioContext} */ (this.ctx);
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed linear-congruential sequence: no Math.random, and the same texture every time.
    let s = 12345;
    for (let i = 0; i < data.length; i++) {
      s = nextNoise(s);
      data[i] = (s / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  /**
   * A reverb impulse response: decaying stereo noise, like a large, soft, watery room.
   * @param {number} seconds
   */
  impulse(seconds) {
    const ctx = /** @type {AudioContext} */ (this.ctx);
    const length = Math.round(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let s = 777 + c * 999;
      for (let i = 0; i < length; i++) {
        s = nextNoise(s);
        const decay = Math.pow(1 - i / length, 2.6);
        data[i] = ((s / 0xffffffff) * 2 - 1) * decay;
      }
    }
    return buffer;
  }

  /**
   * An output for one sound: gain then stereo pan into a bus, with an optional send to the reverb.
   * @param {number} gain
   * @param {number} pan -1..1
   * @param {number} [wet] reverb send 0..1
   * @param {"sfx" | "music"} [bus]
   * @returns {GainNode | null}
   */
  output(gain, pan, wet = 0.2, bus = "sfx") {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.music || !this.reverb) return null;
    const g = ctx.createGain();
    g.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    g.connect(panner).connect(bus === "music" ? this.music : this.sfx);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      panner.connect(send).connect(this.reverb);
    }
    return g;
  }
}
