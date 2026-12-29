// @ts-check
// The Creature editor's panels as Spore laid them out: what the creature can do as small coloured badges at the top right
// (the name and the number on hover), and the shades left to pick from between leaps (the paint itself is
// paint-panel.js). DOM only; what they show is handed to them.

import { icon } from "./icons.js";

/**
 * @param {string} tag
 * @param {string} className
 */
export function el(tag, className) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

/** @param {string} s */
export const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** @param {string} label @param {string} name @param {string} cls @returns {HTMLButtonElement} */
export function iconButton(label, name, cls) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = icon(name);
  return b;
}

/**
 * The badges, in Spore's groups: what it does to the world in blue, its fighting in red, its feeding in green, its pace
 * apart. Each: its key, its name, the value that fills its five levels, how its number reads, and what it means.
 * @type {readonly { group: string, stats: readonly [string, string, number, (v: number) => string, string][] }[]}
 */
const BADGES = Object.freeze([
  { group: "sense", stats: [
    ["sight", "Sight", 24, (v) => `${v.toFixed(0)} body lengths`, "How far it sees"],
    ["agility", "Agility", 6, (v) => `${v.toFixed(1)} a second`, "How tightly it turns"],
    ["grip", "Grip", 2.5, (v) => v.toFixed(2), "How well its limbs hold"],
  ] },
  { group: "fight", stats: [
    ["bite", "Bite", 8, (v) => `${v.toFixed(1)} times its weight`, "How hard it bites"],
    ["defence", "Defence", 1, (v) => v.toFixed(2), "How well it turns a bite"],
  ] },
  { group: "feed", stats: [
    ["herbivore", "Plants", 1, (v) => v.toFixed(2), "How well it feeds on plants"],
    ["carnivore", "Meat", 1, (v) => v.toFixed(2), "How well it feeds on meat"],
    ["filter", "Plankton", 1, (v) => v.toFixed(2), "How well it sieves plankton"],
  ] },
  { group: "pace", stats: [["speed", "Speed", 3, (v) => `${v.toFixed(1)} body lengths a second`, "How fast it moves"]] },
]);

/** Level 0 to 5 of a stat. @param {number} v @param {number} full */
const level = (v, full) => Math.max(0, Math.min(5, Math.ceil((v / full) * 5 - 0.25)));

export class Badges {
  /** @param {HTMLElement} root */
  constructor(root) {
    /** @type {Map<string, { badge: HTMLElement, number: HTMLElement }>} */
    this.items = new Map();
    for (const { group, stats } of BADGES) {
      const row = el("div", `ce-badges ${group}`);
      for (const [key] of stats) {
        const badge = el("div", "ce-badge");
        badge.innerHTML = icon(key);
        const number = el("b", "");
        badge.append(number);
        row.append(badge);
        this.items.set(key, { badge, number });
      }
      root.append(row);
    }
  }

  /**
   * @param {Record<string, number>} now
   * @param {Record<string, number>} start the values when the session opened
   */
  show(now, start) {
    for (const { stats } of BADGES) {
      for (const [key, name, full, text, tip] of stats) {
        const { badge, number } = /** @type {{ badge: HTMLElement, number: HTMLElement }} */ (this.items.get(key));
        const n = level(now[key], full);
        const was = level(start[key] ?? now[key], full);
        const value = String(n);
        if (number.textContent !== value) number.textContent = value;
        badge.classList.toggle("none", n === 0);
        badge.classList.toggle("up", n > was);
        badge.classList.toggle("down", n < was);
        const title = `${name}: ${text(now[key])}\n${tip}`;
        if (badge.title !== title) badge.title = title;
      }
    }
  }
}

/**
 * The paint between leaps: only what mutation reached this time, as swatches spread over just that.
 * @param {HTMLElement} box emptied
 * @param {(gene: string) => number} read a paint gene of the block now
 * @param {(values: Record<string, number>) => void} apply
 * @param {(gene: string) => [number, number]} within the least and most a paint gene may be
 */
export function shadePanel(box, read, apply, within) {
  box.textContent = "";
  shades(box, read, apply, within);
}

/** What can be shaded between leaps: the gene, its name, and how a swatch of it looks. */
const SHADES = /** @type {const} */ ([
  ["baseHue", "Colour", (/** @type {(g: string) => number} */ r, /** @type {number} */ v) => hsl(v, r("baseSat"), r("baseLight"))],
  ["baseLight", "Lightness", (/** @type {(g: string) => number} */ r, /** @type {number} */ v) => hsl(r("baseHue"), r("baseSat"), v)],
  ["coatHue", "Markings", (/** @type {(g: string) => number} */ r, /** @type {number} */ v) => hsl(v, r("coatSat"), r("coatLight"))],
  ["coatAmount", "How marked", (/** @type {(g: string) => number} */ r, /** @type {number} */ v) => `linear-gradient(90deg, ${hsl(r("baseHue"), r("baseSat"), r("baseLight"))} ${Math.round(100 - v * 80)}%, ${hsl(r("coatHue"), r("coatSat"), r("coatLight"))} 0)`],
]);
const STEPS = 7;
/** @param {number} h @param {number} s @param {number} l each 0..1 */
const hsl = (h, s, l) => `hsl(${h * 360} ${20 + s * 60}% ${15 + l * 65}%)`;

/** @param {HTMLElement} box @param {(gene: string) => number} read @param {(values: Record<string, number>) => void} apply @param {(gene: string) => [number, number]} within */
function shades(box, read, apply, within) {
  for (const [gene, name, look] of SHADES) {
    const [lo, hi] = within(gene);
    const title = el("div", "ce-shade-name");
    title.textContent = name;
    const row = el("div", "ce-hues");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", name);
    const now = Math.round(((read(gene) - lo) / Math.max(hi - lo, 1e-6)) * (STEPS - 1));
    for (let k = 0; k < STEPS; k++) {
      const v = lo + ((hi - lo) * k) / (STEPS - 1);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ce-hue";
      b.style.background = look(read, v);
      b.setAttribute("aria-label", `${name} ${k + 1} of ${STEPS}`);
      b.setAttribute("aria-pressed", String(k === now));
      b.onclick = () => apply({ [gene]: v });
      row.append(b);
    }
    box.append(title, row);
  }
}
