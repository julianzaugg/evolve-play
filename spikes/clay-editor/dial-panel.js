// @ts-check
// The sliders of the part picked in the editor's trial of the parts made in code: its two dials, and how it stands. DOM only.

import { el } from "../../src/ui/creature-editor/panels.js";

/**
 * @typedef {object} Dial
 * @property {string} key
 * @property {string} label
 * @property {number} value
 * @property {number} [max] 1 unless said
 * @property {number} [min] 0 unless said
 * @property {number} [step]
 * @property {boolean} [counts] shows its number
 */
/** A part's own sliders under its name. @typedef {{ title: string, note?: string, dials: Dial[] }} DialGroup */

export class DialPanel {
  /** @param {HTMLElement} root @param {(key: string, value: number, done: boolean) => void} moved `done` when the slider is let go */
  constructor(root, moved) {
    this.box = el("div", "ce-dials");
    this.box.hidden = true;
    root.append(this.box);
    this.moved = moved;
    this.shown = "";
    /** @type {Map<string, { input: HTMLInputElement, count: HTMLElement | null }>} */
    this.inputs = new Map();
  }

  /** @param {DialGroup[]} groups */
  show(groups) {
    this.box.hidden = !groups.length;
    const shown = JSON.stringify(groups.map((g) => [g.title, g.note, g.dials.map((d) => [d.key, d.label])]));
    if (shown !== this.shown) {
      this.shown = shown;
      this.box.textContent = "";
      this.inputs.clear();
      for (const g of groups) {
        const head = el("div", "ce-dials-head");
        head.textContent = g.title;
        if (g.note) head.append(Object.assign(document.createElement("small"), { textContent: g.note }));
        this.box.append(head);
        for (const d of g.dials) {
          const row = /** @type {HTMLLabelElement} */ (el("label", "ce-dial"));
          const input = document.createElement("input");
          Object.assign(input, { type: "range", min: String(d.min ?? 0), max: String(d.max ?? 1), step: String(d.step ?? 0.02) });
          const count = d.counts ? el("b", "") : null;
          row.append(Object.assign(document.createElement("span"), { textContent: d.label }), input, ...(count ? [count] : []));
          input.oninput = () => {
            if (count) count.textContent = input.value;
            this.moved(d.key, Number(input.value), false);
          };
          input.onchange = () => {
            this.moved(d.key, Number(input.value), true);
            // The keys are the editor's again.
            input.blur();
          };
          this.box.append(row);
          this.inputs.set(d.key, { input, count });
        }
      }
    }
    for (const d of groups.flatMap((g) => g.dials)) {
      const got = this.inputs.get(d.key);
      if (!got) continue;
      got.input.value = String(d.value);
      if (got.count) got.count.textContent = String(d.value);
    }
  }
}
