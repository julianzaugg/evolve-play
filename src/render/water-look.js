// @ts-check
// The colours of a pool's water, step by step down (the user, 2026-12-28: the water was too colourful; Spore's is clearer
// and quieter, and the colours should come from the planet life begins on). Every step is a tone of the planet's own sea:
// the hue lies between its deep and its shallows, and the steps are told apart mostly by how light and how calm they are.
// The last is the planet's own ground under a little water. The place tells too: cold water is paler, rich water greener.
// Worked out in OKLab, where equal steps look equal. Pure data and functions, no DOM and no three.js.

/** @typedef {[number, number, number]} Rgb sRGB, 0..255 */
/** @typedef {{ shallow: Rgb, deep: Rgb, ground: Rgb }} SeaLook of a planet's look (`PlanetLook` in core/planet.js) */
/** @typedef {{ temperature: number, nutrients: number }} Place 0..1 each */

/**
 * How each step is made: `light` its lightness (OKLab, 0..1), `colour` the share of the sea's own colour it has, `towards`
 * its hue, 0 the deep's to 1 the shallows', and `ground` how much of its colour is the ground's; then how much lighter its
 * lit pools are (`lit`) and darker its shade (`shaded`). Measured from the Spore video at 2:50, 7:00, 10:10, 13:40, 16:40
 * and 17:40: the water is dark and deep, and what light there is glows in it. (Paler and greyer it looked like fog.)
 * @typedef {{ light: number, colour: number, towards: number, ground: number, lit: number, shaded: number }} Tone
 */
/** @type {readonly Readonly<Tone>[]} */
const TONES = Object.freeze([
  { light: 0.67, colour: 0.52, towards: 0, ground: 0, lit: 0.14, shaded: 0.15 },
  { light: 0.375, colour: 0.98, towards: 0, ground: 0, lit: 0.17, shaded: 0.075 },
  { light: 0.365, colour: 0.92, towards: 0.3, ground: 0, lit: 0.185, shaded: 0.13 },
  { light: 0.4, colour: 0.82, towards: 0.4, ground: 0, lit: 0.14, shaded: 0.12 },
  { light: 0.62, colour: 0.98, towards: 1, ground: 0.03, lit: 0.17, shaded: 0.12 },
  { light: 0.655, colour: 0.45, towards: 0.8, ground: 0.86, lit: 0.1, shaded: 0.095 },
]);
/** How far a lit pool's hue goes on towards the shallows, and how much stronger its colour is. */
const LIT_TOWARDS = 0.24;
const LIT_COLOUR = 1.22;
/** The water laid over the play plane's floor: how much of it, by step. */
const LAID = Object.freeze([0.6, 0.6, 0.6, 0.6, 0.5, 0.4]);
/** The green that a rich pool's life lends its water, and how much at most. */
const LIFE = Object.freeze(/** @type {Rgb} */ ([74, 128, 74]));
const LIVELY = 0.05;

/** @param {number} c 0..255 */
const linear = (c) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
/** @param {number} c 0..1 */
const coded = (c) => 255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));

/** @param {Readonly<Rgb>} rgb @returns {[number, number, number]} lightness, a, b */
export function toLab([r8, g8, b8]) {
  const [r, g, b] = [linear(r8), linear(g8), linear(b8)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** @param {readonly [number, number, number]} lab @returns {Rgb} */
export function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    Math.round(coded(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    Math.round(coded(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    Math.round(coded(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
  ];
}

/** @param {readonly number[]} a @param {readonly number[]} b @param {number} t */
const mix = (a, b, t) => /** @type {[number, number, number]} */ (a.map((v, k) => v + (b[k] - v) * t));

/**
 * The colours of every step of a pool's water.
 * @param {SeaLook} sea the planet's
 * @param {Place} [place] the pool's water
 * @returns {{ haze: Rgb, light: Rgb, shade: Rgb, tint: [number, number, number, number] }[]} one for each step
 */
export function waterColours(sea, place = { temperature: 0.7, nutrients: 0.7 }) {
  const deep = toLab(sea.deep);
  const shallow = toLab(sea.shallow);
  const ground = toLab(sea.ground);
  const life = toLab(LIFE);
  const cold = Math.max(0, 0.55 - place.temperature);
  return TONES.map((tone, k) => {
    // A sea of pale ice or of fire is not brought all the way to a home sea's lightness.
    const own = (mix(deep, shallow, 0.5)[0] - 0.42) * 0.35;
    const lively = LIVELY * Math.max(0, place.nutrients - 0.3);
    /** @param {number} off lighter or darker by @param {number} towards @param {number} colour */
    const at = (off, towards, colour) => {
      // Between two hues the colour would grey out on the straight way across: it keeps the strength of both.
      const strength = Math.hypot(deep[1], deep[2]) * (1 - towards) + Math.hypot(shallow[1], shallow[2]) * towards;
      const [, a, b] = mix(deep, shallow, towards);
      const now = Math.hypot(a, b);
      const keep = now > 1e-6 ? (strength / now) * colour * (1 - 0.45 * cold) : 0;
      const water = [tone.light + own + 0.05 * cold + off, a * keep + (life[1] - a * keep) * lively, b * keep + (life[2] - b * keep) * lively];
      return fromLab(mix(water, [ground[0] - 0.12 + off * 1.3, ground[1] * 0.85, ground[2] * 0.85], tone.ground));
    };
    const haze = at(0, tone.towards, tone.colour);
    return { haze, light: at(tone.lit, Math.min(1, tone.towards + LIT_TOWARDS), tone.colour * LIT_COLOUR), shade: at(-tone.shaded, tone.towards, tone.colour * 0.9), tint: [haze[0], haze[1], haze[2], LAID[k]] };
  });
}
