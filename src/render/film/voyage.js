// @ts-check
// Where the camera is on the title screen and through the introduction, and how far along each of its scenes
// is, as plain numbers over time. The introduction has no words: nothing, the first light, matter gathering
// into galaxies, down into one of them to a star being born, its world made, life through its ages (`ages.js`), and the
// one ship that leaves.
// Pure (no three.js, no DOM), so its shape is tested; `film.js` draws it.

/**
 * A place for the camera, round the home world.
 * @typedef {object} Place
 * @property {number} dist from the world's centre, in its radii (system units)
 * @property {number} phase the way round from the star's side, radians: 0 sees full day, pi full night
 * @property {number} pitch above the plane of the system, radians
 * @property {boolean} [held] whether the world stays the middle of the view at any distance
 */

/** The moment of the first light: all before it is black. */
export const BANG = 8.5;
/** When the star takes light. */
export const IGNITION = 50;
/**
 * When each scene begins and ends, seconds. They overlap where one becomes the next.
 */
export const SCENES = Object.freeze({
  /** The first light, the fire, and gas drawing into threads and galaxies, our own the nearest. */
  cosmos: [0, 38],
  /** One unbroken fall, that began with the threads: the galaxy, the disc round a new star, its world, the sea. */
  fall: [35, 71],
  /** One cell, and what comes of it. */
  life: [70.6, 78.6],
  /** What grows in the sea. */
  deep: [77.8, 89.8],
  /** One shore through the ages, to the launch (`ages.js`). */
  shore: [89.2, 151.2],
  /** One light that leaves the world. */
  leaving: [150.6, 172],
});
export const FILM_SECONDS = 172;

/** The whole galaxy in view, system units: the galaxy view's 2,400 light years. */
export const WHOLE_GALAXY = 2400 / 2.6e-4;

/** @param {number} a @param {number} b @param {number} v */
export const ease = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A curve through keys, smooth and never past them: monotone cubic (Fritsch and Carlson 1980), so the camera
 * never backs up between two keys that go the same way.
 * @param {readonly (readonly [number, number])[]} keys [time, value], times rising
 * @returns {(t: number) => number}
 */
export function curve(keys) {
  const n = keys.length;
  const slope = keys.slice(1).map((k, i) => (k[1] - keys[i][1]) / (k[0] - keys[i][0]));
  const m = keys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    const [a, b] = [slope[i - 1], slope[i]];
    if (a * b <= 0) return 0;
    const [h0, h1] = [keys[i][0] - keys[i - 1][0], keys[i + 1][0] - keys[i][0]];
    const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
    return (w0 + w1) / (w0 / a + w1 / b);
  });
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t >= keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const s = (t - keys[i][0]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return keys[i][1] * (2 * s3 - 3 * s2 + 1) + m[i] * h * (s3 - 2 * s2 + s) + keys[i + 1][1] * (3 * s2 - 2 * s3) + m[i + 1] * h * (s3 - s2);
  };
}

const LOG_GALAXY = Math.log(WHOLE_GALAXY);
/** Distance on a log scale: every second covers as much of the way as the last, whatever the scale. */
const far = curve([
  [BANG, LOG_GALAXY + 3.05],
  [18, LOG_GALAXY + 2.45],
  [26, LOG_GALAXY + 1.15],
  [33.5, LOG_GALAXY + 0.2],
  [38, LOG_GALAXY - 1.5],
  [42, Math.log(2700)],
  [47, Math.log(620)],
  [51.5, Math.log(250)],
  [56, Math.log(24)],
  [60, Math.log(6.2)],
  [65, Math.log(3.5)],
  [68, Math.log(2.5)],
  [71, Math.log(1.012)],
]);
/** One slow stoop from over the galaxy's plane to near the world's own, by how far there is still to go. */
const stoop = curve([[0, 0.12], [2, 0.2], [6, 0.5], [12, 0.66], [LOG_GALAXY + 3.05, 0.74]]);
/** The one heading the camera keeps, from the first threads to the sea: the star's light comes from the side. */
export const HEADING = 1.0;

/**
 * The fall from the first threads to the sea, at a time.
 * @param {number} t seconds into the film
 */
export function fallAt(t) {
  const way = far(t);
  return {
    dist: Math.exp(way),
    phase: HEADING,
    pitch: stoop(way),
    held: true,
    /** How far our own galaxy has formed, and how far its picture is handed over to the game's. */
    formed: ease(15.5, 35.5, t) * 0.4 + 0.6 * ease(20, 34.5, t),
    given: ease(35.4, 37.6, t),
    /** The cloud round the star: seen once it is large enough to be; how flat it lies; how far its star has cleared it. */
    cloud: (1 - ease(Math.log(9000), Math.log(70000), way)) * (1 - ease(58, 63, t)),
    flat: ease(42.5, 52, t),
    cleared: ease(52.5, 62, t),
    /** The star: a glow in the cloud, then alight. */
    starlight: 0.22 * ease(41, 47, t) + 0.78 * ease(IGNITION - 0.15, IGNITION + 1.1, t),
    flare: t < IGNITION ? 0 : Math.exp(-(t - IGNITION) * 1.1),
    /** The other worlds of the system, once there are any. */
    worlds: ease(53, 60, t),
    /** The world itself: its size against what it comes to, and what is left of the ring it is made of. */
    size: t < 50.5 ? 0.001 : 0.08 + 0.92 * ease(50.5, 62, t),
    ring: ease(51.5, 55.5, t) * (1 - ease(58.5, 65.5, t)),
    heat: 1 - 0.8 * ease(61.5, 66, t),
    steam: ease(62.5, 66.6, t) * (1 - ease(67.6, 70.2, t)),
    rock: t < 67.2 ? 1 : 0,
    /** Turns of the world still to go. */
    days: 1.6 * (1 - ease(50, 71, t)),
  };
}

/** The title screen's slow drift: out from the world to a dot and back, seconds for the whole round. */
export const TITLE_ROUND = 540;

/**
 * The title screen's view: the longer one stays, the smaller the world.
 * @param {number} t seconds since it opened
 * @returns {Place}
 */
export function titleAt(t) {
  const away = 0.5 - 0.5 * Math.cos((t / TITLE_ROUND) * Math.PI * 2);
  return {
    dist: Math.exp(Math.log(4) + (Math.log(90) - Math.log(4)) * away),
    // The star stands off to the right, so the lit edge is the far one and the night side is by the menu.
    phase: -1.95 + 0.9 * away,
    pitch: 0.14 + 0.06 * away,
  };
}
