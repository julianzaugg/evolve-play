// @ts-check
// The game's name, drawn: thin strokes, and the O a world with its star coming round it.

const E = (/** @type {number} */ x) => `<path d="M${x + 50} 6h-50v88h50M${x} 50h42"/>`;
const V = (/** @type {number} */ x) => `<path d="M${x} 6l37 88l37 -88"/>`;

/** The wordmark as an SVG element. */
export function wordmark() {
  const holder = document.createElement("div");
  holder.innerHTML = `<svg class="wordmark" viewBox="-14 -14 610 128" role="img" aria-label="Evolve" fill="none" stroke="currentColor" stroke-width="5">
    <defs>
      <linearGradient id="wm-limb" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0.35" stop-color="#9fd0ff" stop-opacity="0.16"/>
        <stop offset="0.72" stop-color="#bfe2ff" stop-opacity="0.9"/>
        <stop offset="1" stop-color="#ffffff"/>
      </linearGradient>
      <radialGradient id="wm-star">
        <stop offset="0" stop-color="#ffffff"/>
        <stop offset="0.2" stop-color="#fff3d2" stop-opacity="0.9"/>
        <stop offset="1" stop-color="#ffd98a" stop-opacity="0"/>
      </radialGradient>
    </defs>
    ${E(3)}${V(84)}
    <circle cx="238" cy="50" r="45" stroke="url(#wm-limb)"/>
    <circle cx="270" cy="18" r="17" fill="url(#wm-star)" stroke="none"/>
    <path d="M324 3v91h48"/>
    ${V(400)}${E(510)}
  </svg>`;
  return /** @type {SVGElement} */ (/** @type {unknown} */ (holder.firstElementChild));
}
