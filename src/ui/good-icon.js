// @ts-check
// A picture and a colour for each scarce good, and for the other things that change hands between species.

import { GOODS } from "../core/space/goods.js";

/** Strokes in a 24 by 24 box, and a colour. @type {Readonly<Record<string, [string, string]>>} */
const PICTURES = Object.freeze({
  antimatter: ["M12 9.200a2.800 2.800 0 1 0 0 5.600a2.800 2.800 0 1 0 0-5.600M12 2c5.500 0 5.500 20 0 20s-5.500-20 0-20M3.300 7c2.800-4.800 20.200 5.200 17.400 10s-20.200-5.200-17.400-10", "#d59bff"],
  heavy: ["M7 10h10l3 9H4zM9.500 4h5l2.500 6H7zM12 10v9", "#ffb06a"],
  ship: ["M12 2.500c3 2.600 4.500 6 4.500 10.500v4h-9v-4c0-4.500 1.500-7.900 4.500-10.500M7.500 13L4 18.500l3.500-1M16.500 13l3.500 5.500l-3.500-1M10 20.500h4", "#ffe08a"],
  word: ["M4 5h16v10h-9l-4.500 4.500V15H4zM8 10h8", "#8ecbf0"],
  pact: ["M3 8l4-2.500l5 1.500l5-1.500L21 8v7l-3 1.500l-5.500 3.500l-6-4L3 15zM12 7l-3.500 4c1.500 1.500 3 1 4.500-.500l4.500 4.500", "#8fe39b"],
  route: ["M3 8h15M14 4l4 4l-4 4M21 16H6M10 12l-4 4l4 4", "#ffe08a"],
  plant: ["M12 21V9M12 13c-5 0-7-3-7-7c5 0 7 3 7 7M12 11c0-4 2.500-6.500 7-6.500c0 4.500-2.500 6.500-7 6.500", "#7fd08d"],
  grazer: ["M5 19v-6c0-3 2-4.500 5-4.500h4.500L17 5l2 1.500V11h-2.500l-1 2.500V19M9.500 14v5", "#ffe08a"],
  hunter: ["M4 7l3 1.500L10 5l2 3h6l2 3.500l-5 1l-1.500 2.500H8.500L4 19zM13 13.500l1 2M10.500 14l.500 2", "#ff8d78"],
});

/** @param {string} key a good, `ship`, `word`, `pact`, `route` or a role in the food web */
export function goodIcon(key) {
  const [d, colour] = PICTURES[key];
  const s = document.createElement("span");
  s.className = "good-icon";
  s.style.color = colour;
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  return s;
}

/** Loads of a good, as it is told: "3 antimatter". @param {import("../core/space/goods.js").GoodKey} good @param {number} n */
export const loadsText = (good, n) => `${n} ${GOODS[good].label.toLowerCase()}`;
