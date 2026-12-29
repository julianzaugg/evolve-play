// @ts-check
// Small pictures of the three ways of living (`src/core/stages/ways.js`), drawn as inline SVG: a leaf, a leaf and a
// drumstick of flesh, a pair of jaws. Used wherever a way is named: the pool's HUD, the Cell editor, the start.

const svg = (/** @type {string} */ body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const LEAF = `<path d="M4 20C3 10 9 4 20 4c.6 10-5 16-13 15.600Z" fill="currentColor"/><path d="M4.500 20.500C8 15 12 11.500 16 8.500" fill="none" stroke="var(--way-line, #0d1b2c)" stroke-width="1.700" stroke-linecap="round"/>`;

/** @type {Readonly<Record<import("../core/stages/ways.js").WayKey, string>>} */
export const WAY_ICONS = Object.freeze({
  herbivore: svg(LEAF),
  omnivore: svg(
    `<g transform="translate(-1 6) scale(.68)">${LEAF}</g><path d="M14.200 4.200c3-2.400 7.400-1.200 8 2.200.6 3.300-2.200 5.800-5.200 5.800l-2.300 2.700c.6 1.500-1.300 2.900-2.500 1.700-1.400.2-2-1.900-.6-2.700l2-2.900c-1-2.300-1-5.100.6-6.800Z" fill="currentColor"/>`,
  ),
  carnivore: svg(
    `<path d="M3 5c3.500-1.700 14.500-1.700 18 0l-1.700 5.500-2.400-2.400-2.400 3.200L12 8l-2.500 3.300-2.400-3.200-2.400 2.400L3 5Zm0 14.500c3.500 1.700 14.500 1.700 18 0L19.600 14l-2.700 2.200-2.400-3-2.500 3-2.500-3-2.400 3L4.400 14 3 19.500Z" fill="currentColor"/>`,
  ),
});
/** Each way's colour, as Spore has them: green for plants, blue for both, red for meat. */
export const WAY_COLOURS = Object.freeze({ herbivore: "#7fd45f", omnivore: "#6cc3f0", carnivore: "#ff7d66" });
