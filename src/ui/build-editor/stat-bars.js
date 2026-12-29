// @ts-check
// What the thing being built can do, as bars beside the numbers, each marked with where it stood when the editor opened,
// so what a piece gives and what it costs are seen together.

import { setAttr, setStyle, setText } from "../dom.js";

/** `may` for what a thing can do without altogether: faint while it has none. @typedef {{ key: string, label: string, most: number, show: (v: number) => string, hint: string, may?: boolean }} Bar */

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class StatBars {
  /** @param {HTMLElement} root @param {readonly Bar[]} bars @param {{ hint: string, lines: number }} load the lines of small print under them */
  constructor(root, bars, { hint, lines }) {
    this.rows = bars.map((b) => {
      const row = el("div", "se-bar");
      const track = el("span", "se-track");
      const fill = el("i");
      const mark = el("b");
      track.append(fill, mark);
      const value = el("span", "se-value");
      const label = el("span", "se-label", b.label);
      row.append(label, track, value);
      root.append(row);
      return { bar: b, row, label, fill, mark, value };
    });
    this.setBars(bars);
    const load = el("div", "se-load");
    load.title = hint;
    this.lines = Array.from({ length: lines }, () => el("span"));
    load.append(...this.lines);
    this.load = load;
    this.faults = el("div", "se-faults");
    this.faults.setAttribute("role", "status");
    root.append(load, this.faults);
  }

  /** The same rows, meaning something else. @param {readonly Bar[]} bars as many as before */
  setBars(bars) {
    this.rows.forEach((r, i) => {
      r.bar = bars[i];
      setText(r.label, bars[i].label);
      r.row.title = bars[i].hint;
    });
  }

  /**
   * @param {any} now numbers by the bars' keys @param {any} was
   * @param {{ lines: readonly string[], faults: readonly string[], hints: readonly string[] }} more faults stop it being finished, hints do not
   */
  show(now, was, { lines, faults, hints }) {
    for (const { bar, row, fill, mark, value } of this.rows) {
      const v = now[bar.key];
      const w = was[bar.key];
      setStyle(fill, "width", `${Math.min(100, (100 * v) / bar.most).toFixed(1)}%`);
      setStyle(mark, "left", `${Math.min(100, (100 * w) / bar.most).toFixed(1)}%`);
      setText(value, bar.show(v));
      setAttr(row, "data-none", bar.may && !v ? "1" : "");
      setAttr(row, "data-change", v > w * 1.005 ? "up" : v < w * 0.995 ? "down" : "");
    }
    this.lines.forEach((l, i) => setText(l, lines[i] ?? ""));
    setText(this.faults, [...faults, ...hints].join(". "));
    setAttr(this.faults, "data-stop", faults.length ? "1" : "");
  }
}
