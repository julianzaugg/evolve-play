// @ts-check
// The year at a place: how warm and how wet each quarter of it is, and so how green, how long, what it is called and what
// work it is good for. It follows from three things only: how far the planet leans, how far from the equator the place lies,
// and its own climate (docs/design/tribal-stage.md, "The shape of a year"). Plain data, pure.
//
// Every year has four quarters, whatever they are called: 0 to sow, 1 to tend, 2 to reap, and 3, the lean one, when least
// grows. In mild country the lean one is winter, near the equator it is the dry season, and where nothing changes it is
// hardly lean at all.

const clamp01 = (/** @type {number} */ v) => Math.max(0, Math.min(1, v));
const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A lean like the Earth's, radians: seasons are measured against it. */
const EARTH = 0.41;
/** How much warmer summer is than the mean at a pole of a world that leans so (1 is 42 degrees), and winter colder. */
const SWING = 0.42;
/** Cooler than this one wants a fire, and how fast it bites below. */
const MILD = 0.63;
const BITES = 1.4;
/** Below the first nothing grows, above the second everything does. */
const FROST = 0.25;
const GROWS = 0.5;
/** Seconds of the lean quarter where it is not lean, what a hard one adds, and what one of deep cold adds to that. */
const LEAST = 60;
const LEAN = 135;
const DEEP = 75;
/** How the rest of the year is shared between the other three. */
const SHARES = [150 / 420, 150 / 420, 120 / 420];
/** Less lean than this, nobody would call it a season. */
const FELT = 0.3;

/** What the quarters are called, as a heading and in the middle of a sentence. */
const NAMES = Object.freeze({
  cold: { names: ["Spring", "Summer", "Autumn", "Winter"], said: ["spring", "summer", "autumn", "winter"] },
  dry: { names: ["First rains", "High rains", "Ripening", "Dry season"], said: ["the first rains", "the high rains", "the ripening", "the dry season"] },
  even: { names: ["Sowing time", "Growing time", "Reaping time", "Resting time"], said: ["sowing time", "growing time", "reaping time", "resting time"] },
});

/** How readily children come in each quarter of a year with a hard lean one. */
const BIRTHS = [1.7, 1.15, 0.8, 0.25];
/** What berries and roots give in each quarter, were all of them equally green. */
const FRUIT = [0.95, 1.15, 1.35, 1.1];

/**
 * @typedef {object} Almanac
 * @property {"cold" | "dry" | "even"} kind what the lean quarter is: a winter, a dry season, or hardly anything
 * @property {number} hard how lean it is beside the rest of the year, 0..1
 * @property {readonly number[]} lengths seconds of each quarter
 * @property {readonly string[]} names
 * @property {readonly string[]} said the names in the middle of a sentence
 * @property {readonly number[]} warm how warm each is, 0..1 as the world has it
 * @property {readonly number[]} chill how hard its cold is on a body with neither fire nor roof, 0..1
 * @property {readonly number[]} dry how much of its rain fails, 0..1
 * @property {readonly number[]} green how much grows, 0..1
 * @property {number} crops what a field gives here, as a share of what it could
 * @property {readonly number[]} births how readily children come
 * @property {readonly number[]} rot how fast food goes off, 1 in mild country
 * @property {readonly number[]} snow how much of it lies, 0..1
 * @property {number} lean the planet's, radians
 */

/**
 * The year at a place.
 * @param {{ tilt: number, lat: number, warm: number, wet: number, year: number }} place `tilt` in radians; `lat` 0 at the
 *   equator and 1 at a pole; `warm` and `wet` its climate over the year, 0..1; `year` seconds
 * @returns {Almanac}
 */
export function almanacOf({ tilt, lat, warm, wet, year }) {
  // Seasons come soon with a lean and grow slowly with more of it.
  const leans = Math.min(1.2, (Math.max(0, tilt) / EARTH) ** 0.7);
  const swing = SWING * leans * Math.sin((lat * Math.PI) / 2);
  // The belt of rain follows the sun north and south: near the equator each side has its months without it, and wet country
  // has the shortest of them.
  const drought = clamp01(leans * (0.7 + 0.3 * smooth(0, 0.08, lat)) * (1 - smooth(0.3, 0.46, lat)) * Math.max(0.35, Math.min(1, 1.7 - wet)));

  const warmth = [0, 1, 0, -1].map((k) => clamp01(warm + k * swing));
  const chill = warmth.map((w) => Math.min(0.9, BITES * Math.max(0, MILD - w)));
  const dry = [0.25, 0, 0.1, 1].map((k) => k * drought);
  const green = warmth.map((w, k) => smooth(FROST, GROWS, w) * (1 - dry[k]));
  const rest = (green[0] + green[1] + green[2]) / 3;
  const hard = rest > 0.02 ? clamp01(1 - green[3] / rest) : 0;
  const kind = hard < FELT ? "even" : smooth(FROST, GROWS, warmth[3]) < 1 - dry[3] ? "cold" : "dry";

  const lean = Math.round(LEAST + LEAN * hard + DEEP * hard * clamp01((chill[3] - 0.5) / 0.3));
  const lengths = SHARES.map((q) => Math.round((year - lean) * q));
  lengths.push(year - lengths[0] - lengths[1] - lengths[2]);
  return Object.freeze({
    kind, hard, ...NAMES[kind], lengths, warm: warmth, chill, dry, green,
    crops: Math.max(0.5, Math.min(1, rest / 0.8)),
    births: BIRTHS.map((b) => 1 + (b - 1) * hard),
    rot: warmth.map((w, k) => (0.5 + 0.9 * w) * (1 - 0.5 * dry[k])),
    snow: warmth.map((w) => clamp01((0.47 - w) * 4)),
    lean: tilt,
  });
}

/** How a quarter treats a kind of work: 1 is a good day's. @param {Almanac} a @param {string} work a key of WORKS @param {number} k */
export function yieldOf(a, work, k) {
  const frost = Math.min(1, a.chill[k] / 0.5);
  switch (work) {
    case "gatherers": return FRUIT[k] * (0.1 + 0.9 * a.green[k]);
    case "woodcutters": return 1 - 0.2 * frost;
    case "pickers": return 1 - 0.3 * frost;
    // Ice on the water, or hardly any water.
    case "fishers": return 1 - 0.35 * frost - 0.4 * a.dry[k];
    case "canoes": return 1 - 0.4 * frost - 0.25 * a.dry[k];
    case "pen": return 1 - 0.35 * (1 - a.green[k]);
    default: return 1;
  }
}

/** The year in a sentence or two, for whoever is about to live there. @param {Almanac} a */
export function describe(a) {
  if (a.kind === "cold") return a.chill[3] > 0.62
    ? "Long, hard winters and short summers. Lay in food and wood, hunt, and never let the fire go out."
    : a.chill[3] > 0.2 ? "Four seasons. Little grows in winter, and the cold wears bodies down: lay in food and wood." : "Four seasons, and a mild winter: little grows, but it is hardly cold.";
  if (a.kind === "dry") return "Rains, then a dry season. Berries fail, streams shrink, and game gathers where there is water: lay in food, and live near a stream.";
  return a.chill[3] > 0.2 ? "Cold all the year round, and no season harder than another: keep a fire, and hunt." : "Hardly any seasons: something grows all year. What runs short is room, and what the land holds.";
}
