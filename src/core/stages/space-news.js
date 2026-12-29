// @ts-check
// News of what other peoples do among themselves in the Space stage. It reaches the player only of those it has
// met; how much of it is told, and when, is the dashboard's business (src/ui/space-news-line.js). Pure.

import { withYou } from "../space/ties.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("../space/ties.js").Party} Party */

/** How much a piece of news matters: 1 trade and pacts, 2 quarrels and worlds, 3 wars, cities and broken words. @typedef {1 | 2 | 3} Weight */

/** Whether the player knows somebody, and so hears of them. @param {Party} p */
const known = (p) => p.id > 0 && withYou(/** @type {import("../space/empires.js").Empire} */ (p)).met;

/**
 * Something happened between two peoples, or to one.
 * @param {SpaceStage} stage
 * @param {Party} a
 * @param {Party | null} b
 * @param {Weight} weight
 * @param {string} text
 */
export function news(stage, a, b, weight, text) {
  if (known(a) || (b && known(b))) stage.events.push({ type: "news", weight, text, of: b ? [a.id, b.id] : [a.id] });
}
