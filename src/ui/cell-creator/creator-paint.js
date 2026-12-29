// @ts-check
// The Cell editor's paint mode, as Spore's: a strip of colours over a grid of little cells, each a pattern
// and a shade in the design's own colours, on the right of the dish. Paint is the player's and costs nothing.

import { L } from "../../core/cell-layout.js";

/** Colours to paint, as the hue gene's values. */
export const HUES = Object.freeze([0, 0.05, 0.1, 0.15, 0.22, 0.3, 0.38, 0.46, 0.53, 0.6, 0.67, 0.74, 0.82, 0.91]);
export const SHADES = Object.freeze([
  { name: "Pale", saturation: 0.35, lightness: 0.78 },
  { name: "Bright", saturation: 0.75, lightness: 0.55 },
  { name: "Deep", saturation: 0.85, lightness: 0.3 },
]);
/** The patterns on offer: the pattern gene's value, and its scale. */
export const PATTERNS = Object.freeze([
  { name: "Plain", pattern: 0.1, scale: 0.5 },
  { name: "Broad bands", pattern: 0.5, scale: 0.1 },
  { name: "Fine bands", pattern: 0.5, scale: 0.75 },
  { name: "Big spots", pattern: 0.85, scale: 0.05 },
  { name: "Freckles", pattern: 0.85, scale: 0.95 },
]);
/** The pattern's colour, as steps round from the body's own. */
export const PATTERN_HUES = Object.freeze([0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95]);

/** @param {number} hue 0..1 @param {number} s @param {number} l */
const css = (hue, s, l) => `hsl(${(((hue * 360) % 360) + 360) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
/** The pattern's hue for a body hue and the pattern hue gene (as `patternHue` in phenotype.js). */
const patternHue = (/** @type {number} */ hue, /** @type {number} */ g) => hue + ((g - 0.5) * 220) / 360;

const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.02;

/**
 * Fill the paint panel for a design as it is now.
 * @param {HTMLElement} el
 * @param {Float32Array} layout
 * @param {(values: Record<number, number>) => void} paint
 */
export function fillPaint(el, layout, paint) {
  el.replaceChildren();
  const hue = layout[L.hue];
  const strip = row(el, "paint-hues", "Colour");
  for (const h of HUES) strip.append(button("paint-hue", css(h, 0.72, 0.56), "Colour", near(h, hue), () => paint({ [L.hue]: h })));
  const shades = row(el, "paint-shades", "Shade");
  for (const s of SHADES) shades.append(button("paint-shade", css(hue, s.saturation, s.lightness), s.name, near(s.lightness, layout[L.lightness]), () => paint({ [L.saturation]: s.saturation, [L.lightness]: s.lightness })));
  const patterns = row(el, "paint-patterns", "Pattern");
  const body = css(hue, layout[L.saturation], layout[L.lightness]);
  for (const p of PATTERNS) {
    const mark = css(patternHue(hue, layout[L.patternHue]), 0.7, layout[L.lightness] < 0.5 ? layout[L.lightness] + 0.22 : layout[L.lightness] - 0.24);
    const kind = layout[L.pattern] < 0.34 ? 0 : layout[L.pattern] < 0.67 ? 1 : 2;
    const on = (p.pattern < 0.34 ? 0 : p.pattern < 0.67 ? 1 : 2) === kind && (kind === 0 || Math.abs(p.scale - layout[L.patternScale]) < 0.36);
    const b = button("paint-pattern", "", p.name, on, () => paint({ [L.pattern]: p.pattern, [L.patternScale]: p.scale }));
    b.innerHTML = swatchCell(p, body, mark);
    patterns.append(b);
  }
  const second = row(el, "paint-hues second", "Pattern colour");
  for (const h of PATTERN_HUES) second.append(button("paint-hue", css(patternHue(hue, h), 0.72, 0.56), "Pattern colour", near(h, layout[L.patternHue]), () => paint({ [L.patternHue]: h })));
}

/**
 * A little cell wearing a pattern, with the wide eyes of Spore's paint swatches.
 * @param {(typeof PATTERNS)[number]} p
 * @param {string} body
 * @param {string} mark
 */
function swatchCell(p, body, mark) {
  let marks = "";
  if (p.pattern > 0.34 && p.pattern < 0.67) {
    const n = Math.round(2 + p.scale * 5);
    for (let k = 0; k < n; k++) marks += `<rect x="${30 + (k + 0.25) * (62 / n)}" y="0" width="${31 / n}" height="60" fill="${mark}"/>`;
  } else if (p.pattern >= 0.67) {
    const r = 3 + (1 - p.scale) * 5;
    for (const [x, y] of [[44, 18], [60, 40], [74, 20], [86, 36], [52, 30], [68, 28], [40, 42], [80, 46], [60, 12]]) marks += `<circle cx="${x}" cy="${y}" r="${r}" fill="${mark}"/>`;
  }
  const id = `sw-${p.name.replace(/\s/g, "")}`;
  return `<svg viewBox="0 0 104 60" aria-hidden="true"><defs><clipPath id="${id}"><path d="M20 30C20 12 40 6 62 8c22 2 36 10 36 22S84 50 62 52C40 54 20 48 20 30Z"/></clipPath></defs><g clip-path="url(#${id})"><rect width="104" height="60" fill="${body}"/>${marks}<path d="M20 34C30 56 80 60 100 30V60H14Z" fill="#000" opacity=".16"/><ellipse cx="60" cy="15" rx="26" ry="5" fill="#fff" opacity=".28"/></g>${[17, 43]
    .map((y) => `<circle cx="22" cy="${y}" r="10" fill="#fbf6e6"/><circle cx="20" cy="${y}" r="5.5" fill="#1b2430"/><circle cx="18" cy="${y - 2}" r="1.8" fill="#fff"/>`)
    .join("")}</svg>`;
}

/** @param {HTMLElement} el @param {string} name @param {string} label */
function row(el, name, label) {
  const r = document.createElement("div");
  r.className = name;
  r.setAttribute("role", "group");
  r.setAttribute("aria-label", label);
  el.append(r);
  return r;
}

/**
 * @param {string} name @param {string} colour @param {string} label @param {boolean} on @param {() => void} pick
 */
function button(name, colour, label, on, pick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = name;
  if (colour) b.style.background = colour;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.setAttribute("aria-pressed", String(on));
  b.addEventListener("click", pick);
  return b;
}
