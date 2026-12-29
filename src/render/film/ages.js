// @ts-check
// The one shore's ages, as plain numbers over time: where its sun is, what grows, what stands there, and the times it
// was nearly all undone. Pure (no three.js, no DOM), so its shape is tested; `shore.js` draws it.

import { curve, ease } from "./voyage.js";

/**
 * When each age is seen, seconds from the scene's start: from when it comes to when it is gone.
 * @type {Readonly<Record<string, readonly [number, number]>>}
 */
export const AGES = Object.freeze({
  /** Rock and sea. */
  bare: [0, 5],
  /** Something hauls itself out. */
  ashore: [3.35, 8.75],
  /** Tall growth, and great shapes. */
  tall: [7.95, 16.6],
  /** A light falls, and it all burns. */
  blow: [15.4, 19.6],
  ice: [18.75, 23.95],
  /** A thaw, and those who go about together. */
  together: [23.15, 28.8],
  /** The first fire, by night. */
  fire: [28.05, 31.95],
  /** Huts and fields. */
  huts: [31.5, 36.5],
  /** Walls, towers and sails. */
  town: [35.75, 46.45],
  /** And war comes to it. */
  war: [40.35, 46.45],
  /** What is built after: chimneys and wire. */
  works: [45.7, 50.85],
  /** Towers of light, before the dawn. (It does not go: the view leaves it.) */
  city: [50.05, 64],
});
/**
 * When those who live there are there. They do not come and go by halves as houses may, so one company gives way to the
 * next at one moment, when it is darkest and nobody can be seen to.
 */
export const COMPANY = Object.freeze({
  ashore: Object.freeze([3.6, 8.3]),
  tall: Object.freeze([8.3, 15.52]),
  ice: Object.freeze([19.2, 23.45]),
  together: Object.freeze([23.45, 28.2]),
  fire: Object.freeze([28.2, 31.95]),
  huts: Object.freeze([31.95, 36.15]),
  war: Object.freeze([40.6, 46.12]),
});
/** When the light strikes, and when the one ship leaves. */
export const STRIKE = 15.4;
export const LIFT = 53.5;
export const SHORE_SECONDS = 62;

/** Where the sun is on its round, degrees since the first dawn: 0 it rises before the camera, 180 it sets behind. */
const round = curve([
  [0, 3.6], [2.6, 8], [3.9, 345], [4.6, 363.5], [7.2, 368.5], [8.5, 705], [9.2, 724], [15.4, 729.5], [18, 734], [19.3, 1064], [20, 1083], [22.4, 1087],
  [23.7, 1425], [24.4, 1444.6], [27, 1449], [28.8, 1780], [31.8, 1787], [33.2, 1806], [35, 1811], [36.3, 2145], [37, 2165], [39.4, 2170], [41.2, 2512.5], [44.9, 2516], [46.3, 2868], [47, 2887], [49, 2891], [50.8, 3230.5], [62, 3239]]);

const RAD = Math.PI / 180;
/** Where it rises, and the highest it goes: degrees round to the right of the view, and up. */
export const PATH = Object.freeze({ east: 13, high: Object.freeze([-128, 62]) });
/** How high the sun is, degrees, at a place on its round. @param {number} turn degrees */
export function heightOf(turn) {
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const up = Math.sin(PATH.high[1] * RAD);
  const across = Math.cos((PATH.high[0] - PATH.east) * RAD) * Math.cos(PATH.high[1] * RAD);
  return Math.asin((up * s) / Math.sqrt(1 + 2 * c * s * across)) / RAD;
}
/**
 * How light the sky is, 0..1. The sun may race, but the light comes and goes over half a second at the least: days that
 * pass are a slow swell of light, never a flicker.
 * @param {number} s
 */
function daylight(s) {
  let sum = 0;
  for (let k = -6; k <= 6; k++) sum += ease(-9, 2.5, heightOf(round(s + k * 0.05))) * (7 - Math.abs(k));
  return sum / 49;
}

/** @param {readonly [number, number]} span @param {number} s @param {number} come @param {number} go */
const during = ([a, b], s, come = 0.75, go = 0.75) => ease(a, a + come, s) * (1 - ease(b - go, b, s));

/**
 * How closely it is looked at: 1 the whole shore, less a part of it. The camera stays where it is and only its lens
 * draws in, on what is small, and out again, while the days race by.
 */
const lens = curve([[0, 1], [3.6, 0.94], [6, 0.6], [7.6, 0.66], [9, 1], [20, 1], [22, 0.68], [26, 0.56], [28.4, 0.46], [31.4, 0.4], [33, 0.56], [35, 0.66], [36.6, 0.94], [39.4, 0.9], [41.2, 0.72], [44.6, 0.62], [46.8, 0.94], [50, 1], [50.4, 1], [52.2, 0.52], [55.4, 0.52], [58.6, 0.8], [62, 1]]);

/**
 * The shore at a moment.
 * @param {number} s seconds from the scene's start
 */
export function shoreAt(s) {
  const blown = s < STRIKE ? 0 : 1;
  const fire = blown * (1 - ease(STRIKE + 1.5, STRIKE + 4, s));
  const war = during(AGES.war, s, 1.2, 1.2);
  return {
    /** The sun's round, degrees. */
    sun: round(s),
    light: daylight(s),
    /** How far growth covers the land. */
    grown: s < STRIKE + 0.12 ? 0.52 * ease(2.8, 5, s) + 0.48 * ease(8, 10, s) : 0.86 * ease(23.2, 25, s) - 0.25 * ease(45, 50, s),
    ash: blown * (1 - ease(18.4, 20, s)) + 0.22 * war,
    ice: ease(18.8, 20, s) * (1 - ease(22.6, 24, s)),
    cloud: 0.25 + 0.7 * blown * (1 - ease(20, 24, s)) + 0.25 * war,
    /** Fire on the sky. */
    glow: 1.0 * fire + 0.34 * war,
    /** The white of the strike. */
    flash: s < STRIKE ? 0 : Math.exp(-(s - STRIKE) * 5.5),
    /** The falling light, 0..1 of its way down. */
    falling: ease(STRIKE - 1.7, STRIKE, s) * (s < STRIKE ? 1 : 0),
    /** The launch, seconds since. */
    since: s - LIFT,
    /** How far the view has turned to the ship, 0..1: it goes there while the city sleeps, and stays with it. */
    to: ease(50.4, 52.2, s),
    /** How much of each age's own things there is. */
    shown: /** @type {Record<string, number>} */ (Object.fromEntries(Object.entries(AGES).map(([k, span]) => [k, k === "tall" ? during(span, s) * (1 - blown) : k === "blow" ? (1 - ease(span[1] - 0.75, span[1], s)) * blown : during(span, s)]))),
    lens: lens(s),
    /** How far it looks towards the town, not the near shore. */
    town: war,
    /** Closer, very slowly, all along. */
    near: s / SHORE_SECONDS,
  };
}
