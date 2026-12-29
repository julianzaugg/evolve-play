// @ts-check
// The Creature editor's paint: four pages, as Spore kept colour, pattern and texture apart. Colour: what to paint (body,
// markings, spots, belly), a chart of hues in four tones and the set colours from white to black. Pattern: how the
// markings lie. Skin: the hide's texture, its grain, and the finish. Horn and bone: what horns, claws, teeth and plates
// are like. Every swatch is drawn with the creature's own materials. DOM only; what it shows is handed to it.

import { FINISHES, HARDS, HIDES, MARKINGS, TINTS, lookIndex, lookValue } from "../../core/anatomy/looks.js";
import { LookSwatches } from "../../render/3d/look-swatches.js";
import { TINT_HSL, anatomyPalette, css } from "../../render/palette.js";
import { el } from "./panels.js";

/** @typedef {Record<string, number>} Values */

/** The chart's hues, from red round to rose, and its tones, each as the saturation and lightness genes. */
const HUES = [0.0, 0.045, 0.085, 0.13, 0.22, 0.34, 0.47, 0.56, 0.63, 0.73, 0.83, 0.93];
const TONES = Object.freeze([
  { name: "pale", sat: 0.72, light: 1 },
  { name: "bright", sat: 1, light: 0.66 },
  { name: "soft", sat: 0.36, light: 0.55 },
  { name: "deep", sat: 0.82, light: 0.1 },
]);

/** What can be painted: its colour genes (none for the belly, which only takes a set colour) and its set colour's. */
const WELLS = /** @type {const} */ ([
  { key: "base", label: "Body", hue: "baseHue", sat: "baseSat", light: "baseLight", tint: "baseTint" },
  { key: "coat", label: "Markings", hue: "coatHue", sat: "coatSat", light: "coatLight", tint: "coatTint" },
  { key: "detail", label: "Spots", hue: "detailHue", sat: "detailSat", light: "detailLight", tint: "detailTint" },
  { key: "belly", label: "Belly", hue: null, sat: null, light: null, tint: "bellyTint" },
]);

/** The patterns: the coat gene's own four at a few sizes, then the rest. @type {readonly [string, Values][]} */
const PATTERNS = Object.freeze([
  ["Plain", { marking: 0, coatAmount: 0.05 }],
  ["Spots", { marking: 0, coatPattern: 0.6, coatScale: 0.5, coatAmount: 0.75 }],
  ["Stripes", { marking: 0, coatPattern: 0.35, coatScale: 0.5, coatAmount: 0.75 }],
  ["Blotches", { marking: 0, coatPattern: 0.1, coatScale: 0.7, coatAmount: 0.85 }],
  ["Speckles", { marking: 0, coatPattern: 0.6, coatScale: 0.1, coatAmount: 0.75 }],
  ["Bands", { marking: 0, coatPattern: 0.35, coatScale: 0.85, coatAmount: 0.95 }],
  ["Net", { marking: 0, coatPattern: 0.9, coatScale: 0.5, coatAmount: 0.85 }],
  ...MARKINGS.slice(1).map((key, i) => /** @type {[string, Values]} */ ([title(key), { marking: lookValue(i + 1), coatScale: 0.5, coatAmount: 0.95 }])),
]);

/** The second layer over the markings. @type {readonly [string, Values][]} */
const FLECKS = Object.freeze([
  ["None", { detailAmount: 0 }],
  ["Freckles", { detailAmount: 0.8, detailPattern: 0.6, detailScale: 0.1 }],
  ["Dots", { detailAmount: 0.8, detailPattern: 0.6, detailScale: 0.7 }],
  ["Veins", { detailAmount: 0.6, detailPattern: 0.9, detailScale: 0.6 }],
]);

const PAGES = /** @type {const} */ ([["colour", "Colour"], ["pattern", "Pattern"], ["skin", "Skin"], ["hard", "Horn & bone"]]);

/** @param {string} s */
function title(s) {
  return s[0].toUpperCase() + s.slice(1);
}

/** @param {string} label @param {string} cls @param {() => void} act @returns {HTMLButtonElement} */
function button(label, cls, act) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.onclick = act;
  return b;
}

/** @param {boolean} on @param {HTMLButtonElement} b */
const press = (on, b) => (b.setAttribute("aria-pressed", String(on)), b);

/** Whether the paint is already as `values` would make it. @param {Values} paint @param {Values} values */
const worn = (paint, values) => Object.entries(values).every(([k, v]) => Math.abs((paint[k] ?? 0) - v) < 0.02);

export class PaintPanel {
  constructor() {
    this.page = "colour";
    this.well = "base";
    /** @type {LookSwatches | null} */
    this.swatches = null;
  }

  /**
   * Fill the panel for the paint as it is now.
   * @param {HTMLElement} box emptied
   * @param {Values} paint every paint and look gene by name
   * @param {(values: Values, live?: boolean) => void} apply `live`: a slider still being dragged, so show it only
   */
  show(box, paint, apply) {
    const at = box.scrollTop;
    box.textContent = "";
    const pages = el("div", "ce-pages");
    pages.setAttribute("role", "tablist");
    for (const [key, label] of PAGES) {
      const b = button(label, "ce-page", () => {
        this.page = key;
        box.scrollTop = 0;
        this.show(box, paint, apply);
      });
      b.textContent = label;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(key === this.page));
      pages.append(b);
    }
    box.append(pages);
    if (this.page === "colour") this.colour(box, paint, apply);
    else if (this.page === "pattern") this.pattern(box, paint, apply);
    else if (this.page === "skin") this.skin(box, paint, apply);
    else this.hard(box, paint, apply);
    box.scrollTop = at;
  }

  /** @param {HTMLElement} box @param {Values} paint @param {(values: Values) => void} apply */
  colour(box, paint, apply) {
    const pal = anatomyPalette(paint);
    const wells = el("div", "ce-wells");
    for (const w of WELLS) {
      const b = button(`Paint the ${w.label.toLowerCase()}`, "ce-well", () => {
        this.well = w.key;
        this.show(box, paint, /** @type {(values: Values, live?: boolean) => void} */ (apply));
      });
      const dot = el("i", "");
      dot.style.background = css(pal[w.key]);
      b.append(dot, w.label);
      wells.append(press(w.key === this.well, b));
    }
    box.append(wells);
    const well = /** @type {(typeof WELLS)[number]} */ (WELLS.find((w) => w.key === this.well));
    // A colour put on a layer that hardly shows brings the layer out, so the choice is seen.
    /** @type {Values} */
    const shown = well.key === "coat" && paint.coatAmount < 0.3 ? { coatAmount: 0.7 } : well.key === "detail" && paint.detailAmount < 0.3 ? { detailAmount: 0.7 } : {};
    const tint = lookIndex(paint[well.tint], TINTS);
    if (well.hue) {
      const chart = el("div", "ce-hues");
      chart.setAttribute("role", "group");
      chart.setAttribute("aria-label", `${well.label} colour`);
      for (const tone of TONES) {
        for (const hue of HUES) {
          const values = { [well.hue]: hue, [well.sat]: tone.sat, [well.light]: tone.light, [well.tint]: 0 };
          const b = button(`${well.label}: ${tone.name}, ${Math.round(hue * 360)} degrees`, "ce-hue", () => apply({ ...values, ...shown }));
          b.style.background = css(anatomyPalette({ ...paint, ...values })[well.key]);
          chart.append(press(tint === 0 && worn(paint, values), b));
        }
      }
      box.append(chart);
    }
    const set = el("div", "ce-hues ce-tints");
    set.setAttribute("role", "group");
    set.setAttribute("aria-label", "Set colours");
    TINTS.forEach((name, i) => {
      // For a layer with hues of its own the chart is its own colour; the belly's own goes by the body's.
      if (i === 0 && well.hue) return;
      const b = button(i === 0 ? "Match the body" : title(name), i === 0 ? "ce-hue ce-own" : "ce-hue", () => apply({ [well.tint]: lookValue(i), ...shown }));
      b.style.background = css(i === 0 ? anatomyPalette({ ...paint, bellyTint: 0 }).belly : TINT_HSL[name]);
      set.append(press(tint === i, b));
    });
    box.append(set);
  }

  /** @param {HTMLElement} box @param {Values} paint @param {(values: Values, live?: boolean) => void} apply */
  pattern(box, paint, apply) {
    // A plain hide, so the pattern is all there is to see.
    const plain = { ...paint, hide: 0, scaleRelief: 0, plating: 0, detailAmount: 0, finish: 0 };
    this.tiles(box, "Markings", PATTERNS, paint, apply, (canvas, values) => this.draw().drawSkin(canvas, { ...plain, ...values }));
    this.slider(box, "Size", paint, "coatScale", apply);
    this.slider(box, "Strength", paint, "coatAmount", apply);
    this.slider(box, "Belly shading", paint, "countershade", apply);
    this.choices(box, "Over them", FLECKS, paint, apply);
  }

  /** @param {HTMLElement} box @param {Values} paint @param {(values: Values, live?: boolean) => void} apply */
  skin(box, paint, apply) {
    const hides = HIDES.map((name, i) => /** @type {[string, Values]} */ ([title(name), { hide: lookValue(i) }]));
    this.tiles(box, "Hide", hides, paint, apply, (canvas, values) => this.draw().drawSkin(canvas, { ...paint, ...values }));
    if (lookIndex(paint.hide, HIDES) > 0) {
      this.slider(box, "Grain size", paint, "hideSize", apply);
      this.slider(box, "Depth", paint, "hideDepth", apply);
    }
    this.choices(box, "Finish", FINISHES.map((name, i) => [title(name), { finish: lookValue(i) }]), paint, apply);
  }

  /** @param {HTMLElement} box @param {Values} paint @param {(values: Values, live?: boolean) => void} apply */
  hard(box, paint, apply) {
    const hards = HARDS.map((name, i) => /** @type {[string, Values]} */ ([title(name), { hard: lookValue(i) }]));
    this.tiles(box, "Horns, claws, teeth and plates", hards, paint, apply, (canvas, values) => this.draw().drawHorn(canvas, { ...paint, ...values }));
  }

  draw() {
    return (this.swatches ??= new LookSwatches());
  }

  /**
   * A grid of pictured choices.
   * @param {HTMLElement} box @param {string} label @param {readonly (readonly [string, Values])[]} items @param {Values} paint
   * @param {(values: Values) => void} apply @param {(canvas: HTMLCanvasElement, values: Values) => void} picture
   */
  tiles(box, label, items, paint, apply, picture) {
    const grid = el("div", "ce-looks");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", label);
    for (const [name, values] of items) {
      const b = button(name, "ce-look", () => apply(values));
      const canvas = document.createElement("canvas");
      picture(canvas, values);
      const caption = el("span", "");
      caption.textContent = name;
      b.append(canvas, caption);
      grid.append(press(worn(paint, values), b));
    }
    box.append(grid);
  }

  /** A row of named choices. @param {HTMLElement} box @param {string} label @param {readonly (readonly [string, Values])[]} items @param {Values} paint @param {(values: Values) => void} apply */
  choices(box, label, items, paint, apply) {
    const name = el("div", "ce-shade-name");
    name.textContent = label;
    const row = el("div", "ce-choices");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    for (const [text, values] of items) {
      const b = button(text, "ce-choice", () => apply(values));
      b.textContent = text;
      row.append(press(worn(paint, values), b));
    }
    box.append(name, row);
  }

  /** @param {HTMLElement} box @param {string} label @param {Values} paint @param {string} gene @param {(values: Values, live?: boolean) => void} apply */
  slider(box, label, paint, gene, apply) {
    const row = el("label", "ce-slider");
    const name = el("span", "");
    name.textContent = label;
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.max = "1";
    input.step = "0.02";
    input.value = String(paint[gene]);
    input.oninput = () => apply({ [gene]: Number(input.value) }, true);
    input.onchange = () => apply({ [gene]: Number(input.value) });
    row.append(name, input);
    box.append(row);
  }

  dispose() {
    this.swatches?.dispose();
    this.swatches = null;
  }
}
