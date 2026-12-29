// @ts-check
// The Cell editor's icons, drawn as inline SVG so they stay crisp and take the page's colours: the two modes,
// the tools, the stat bars, and the sticky coat, which has no picture of its own on a cell.

/** @param {string} body @param {string} [box] */
const svg = (body, box = "0 0 24 24") => `<svg viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const line = (/** @type {string} */ d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

export const ICONS = Object.freeze({
  // A mallet and a brush, as Spore's two modes.
  // The palette's tabs, solid as the later editors' are: an open mouth, a tail, a spike, an eye, a gut, a cell.
  mouths: svg(`<path d="M12 3C6.500 3 3 6.600 3 12s3.500 9 9 9c3.700 0 6.500-1.600 8-4.300L13 12l7-4.700C18.500 4.600 15.700 3 12 3Zm.4 3.400a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3Z" fill="currentColor" fill-rule="evenodd"/>`),
  movement: svg(`<ellipse cx="7" cy="12" rx="5" ry="4.200" fill="currentColor"/><path d="M11.500 12c2-3.500 3.800-3.500 5.200 0s3 3.200 5.300 0" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>`),
  weapons: svg(`<path d="M12 2c1.800 5 3 9.500 3.600 13.500H8.400C9 11.500 10.200 7 12 2ZM5 20c0-2 2.500-3.200 7-3.200s7 1.200 7 3.200-14 2-14 0Z" fill="currentColor"/>`),
  eyes: svg(`<path fill-rule="evenodd" d="M1.800 12C4.600 7.200 8 5 12 5s7.400 2.200 10.200 7c-2.800 4.800-6.200 7-10.200 7S4.600 16.800 1.800 12Zm10.200 4.600a4.600 4.600 0 1 0 0-9.200 4.600 4.600 0 0 0 0 9.200Z" fill="currentColor"/><circle cx="12" cy="12" r="2.500" fill="currentColor"/>`),
  organs: svg(`<path d="M9 2.500v4C6 7 4 9.300 4 12.600 4 17 7.300 21 12 21c4.500 0 8-3 8-7.200 0-3.500-2.200-6-5.500-6-1 0-1.900.2-2.500.6V2.500H9Zm2 9.500c.8-1.200 2-1.700 3.300-1.500 1.700.2 2.700 1.500 2.700 3.200 0 2.500-2 4.300-4.700 4.300" fill="currentColor"/>`),
  body: svg(`<path fill-rule="evenodd" d="M12 3c6 0 9.500 3.600 9.500 9S18 21 12 21s-9.500-3.600-9.500-9S6 3 12 3Zm0 2.600C7.700 5.600 5.200 8 5.200 12s2.500 6.400 6.800 6.400 6.800-2.400 6.800-6.400S16.300 5.600 12 5.600Z" fill="currentColor"/><circle cx="13.500" cy="12.500" r="3" fill="currentColor"/><circle cx="8.700" cy="10" r="1.300" fill="currentColor"/>`),
  build: svg(`<path d="M4 8.5 9.5 3l6 4.2-2 2 1 1-2.6 2.6-1-1L9 13.7 4 8.5Z" fill="currentColor"/>${line("m13 12 7 7.5")}`),
  paint: svg(`<path d="M20.5 3.5c-4 1-8.5 5-10.3 8.3l2.2 2.2C15.8 12.2 19.7 7.6 20.5 3.5Z" fill="currentColor"/><path d="M9 13.2c-2.5-.2-3.6 1.5-3.8 3.3-.1 1.2-.7 2-1.7 2.6 3 1.4 7.6.6 7.8-3.5L9 13.2Z" fill="currentColor"/>`),
  // Try it, as the later editors' round play button.
  swim: svg(`<path d="M8 4.6v14.800c0 .8.9 1.300 1.600.8l10.800-7.400c.6-.4.6-1.200 0-1.600L9.600 3.800C8.900 3.300 8 3.800 8 4.600Z" fill="currentColor"/>`),
  copy: svg(`<rect x="4" y="4" width="11" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2.200"/><rect x="9" y="9" width="11" height="11" rx="3" fill="currentColor"/>`),
  cancel: svg(line("m6 6 12 12M18 6 6 18").replace('2.2', '3.4')),
  undo: svg(line("M9 5 4.5 9.5 9 14M5 9.5h8.5a5 5 0 0 1 0 10H9")),
  redo: svg(line("m15 5 4.5 4.5L15 14M19 9.5h-8.5a5 5 0 0 0 0 10H15")),
  mirror: svg(`${line("M12 3v2M12 8v2M12 13v2M12 18v2")}<path d="M9 7 3 17h6V7Z" fill="currentColor"/><path d="m15 7 6 10h-6V7Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`),
  done: svg(`<path d="m5 12.5 4.7 4.7L19.5 7" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  remove: svg(line("M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5")),
  speed: svg(line("m4 6 6 6-6 6M12 6l6 6-6 6")),
  turn: svg(line("M19 12a7 7 0 1 1-2.5-5.3M17 3v4h-4")),
  sense: svg(`${line("M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12Z")}<circle cx="12" cy="12" r="3" fill="currentColor"/>`),
  attack: svg(`<path d="M5 4c1 5 3 8 7 9.5C16 12 18 9 19 4c2.5 6 1 13-7 16.5C4 17 2.5 10 5 4Z" fill="currentColor"/>`),
  defence: svg(`<path d="M12 3 5 5.5V11c0 4.7 2.7 8 7 10 4.3-2 7-5.3 7-10V5.5L12 3Z" fill="currentColor"/>`),
  lasts: svg(`<path d="M12 20.5C5.5 16 3 12.7 3 9.2 3 6.3 5.2 4.5 7.5 4.5c1.9 0 3.5 1 4.5 2.7 1-1.7 2.6-2.7 4.5-2.7 2.3 0 4.5 1.8 4.5 4.7 0 3.5-2.5 6.8-9 11.3Z" fill="currentColor"/>`),
});

/** A soft cream cell's shading, for the drawn pictures below. */
const CREAM = `<radialGradient id="g" cx=".4" cy=".32" r=".75"><stop offset="0" stop-color="#fff6d8"/><stop offset=".55" stop-color="#e8c987"/><stop offset="1" stop-color="#9c7440"/></radialGradient>`;
/** @param {string} body @param {string} [defs] */
const picture = (body, defs = "") => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs>${CREAM}${defs}</defs>${body}</svg>`)}`;
const bean = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ turn) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><ellipse rx="13" ry="7.5" fill="#2f8f3a"/><ellipse cx="-2" cy="-2" rx="9" ry="3.6" fill="#7fd45f"/><path d="M-8 1.5h16" stroke="#1d6527" stroke-width="1.6" stroke-linecap="round"/></g>`;
const drop = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f07b16"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.35}" fill="#ffd9a0"/>`;

/**
 * Pictures of what a body is made of, drawn rather than rendered where a cell of its own would not show it at a
 * tile's size: by the body kind's key (`BODY_KINDS`).
 */
export const BODY_PICTURES = Object.freeze({
  // Green beans of chloroplast.
  chloroplasts: picture(`<circle cx="48" cy="48" r="36" fill="url(#g)" opacity=".55"/>${bean(36, 34, -25)}${bean(60, 44, 35)}${bean(37, 60, 12)}`),
  // Orange droplets under a small sun.
  shield: picture(
    `<circle cx="44" cy="54" r="33" fill="url(#g)" opacity=".7"/>${drop(34, 46, 8)}${drop(52, 56, 9.5)}${drop(33, 66, 6)}${drop(56, 38, 5)}<g stroke="#ffd23f" stroke-width="4" stroke-linecap="round"><path d="M76 6v5M76 33v5M60 22h5M87 22h5M64.5 10.5l3.5 3.5M84 30l3.5 3.5M87.5 10.5 84 14M68 30l-3.5 3.5"/></g><circle cx="76" cy="22" r="8" fill="#ffd23f"/>`,
  ),
  // Two cells held together by their coats.
  sticky: picture(
    `<path d="M30 26C44 30 52 30 66 26M28 70c14-5 26-5 40 0" stroke="#f3d998" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M38 40c7 5 13 5 20 0v18c-7-5-13-5-20 0Z" fill="#f3d998"/><circle cx="28" cy="48" r="21" fill="url(#g)"/><circle cx="68" cy="48" r="21" fill="url(#g)"/><circle cx="28" cy="50" r="7" fill="#7b5a30" opacity=".55"/><circle cx="68" cy="50" r="7" fill="#7b5a30" opacity=".55"/>`,
  ),
  // A body of many cells, each kind to its own work.
  specialised: picture(
    [
      [48, 48, "#e8c987"],
      [48, 20, "#8ed07a"],
      [73, 34, "#e98b6f"],
      [73, 62, "#8ed07a"],
      [48, 76, "#e8c987"],
      [23, 62, "#e98b6f"],
      [23, 34, "#7fb6dd"],
    ]
      .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="15" fill="${c}"/><circle cx="${Number(x) - 4}" cy="${Number(y) - 5}" r="5" fill="#fff" opacity=".4"/><circle cx="${Number(x) + 2}" cy="${Number(y) + 3}" r="4.5" fill="#4a3520" opacity=".5"/>`)
      .join(""),
  ),
  // An open mouth between a leaf and a morsel of meat.
  mouth: picture(
    `<circle cx="48" cy="54" r="32" fill="url(#g)"/><path d="M30 46c0 24 36 24 36 0-9 5-27 5-36 0Z" fill="#5a2c1c"/><path d="M30 46c9 5 27 5 36 0" stroke="#fff3cf" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M12 28C10 12 24 6 36 10c0 14-9 24-24 18Z" fill="#6cc454"/><path d="M13 27C20 22 27 16 34 12" stroke="#2f7f30" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M66 14c8-6 20-1 21 8s-8 14-16 11-13-13-5-19Z" fill="#d9503f"/><circle cx="76" cy="22" r="4.5" fill="#ffd9c9"/>`,
  ),
});
