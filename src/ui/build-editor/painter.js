// @ts-check
// The painter: a few colours and a finish, for the whole thing or for the one piece that is picked.

import { hueColour } from "../../core/build/finishes.js";

/** Colours by well, and finishes by name. @typedef {Record<string, any>} Paint */
/**
 * One colour to fill, with the finishes that go with it: `finish` is where the paint keeps the one chosen.
 * @typedef {{ key: string, label: string, finish?: string, finishes?: readonly { key: string, label: string }[] }} Well
 */

/** Twelve hues in five shades, and greys. */
export const SWATCHES = Object.freeze(
  (() => {
    /** @type {number[]} */
    const out = [];
    const shades = [[0.55, 0.82], [0.72, 0.62], [0.78, 0.46], [0.62, 0.31], [0.5, 0.18]];
    for (const [s, l] of shades) for (let h = 0; h < 12; h++) out.push(hueColour(h * 30 + (h > 6 ? 4 : 0), s, l));
    for (let k = 0; k < 12; k++) out.push(hueColour(212, 0.09, 0.97 - k * 0.082));
    return out;
  })(),
);

export const css = (/** @type {number} */ c) => `#${c.toString(16).padStart(6, "0")}`;

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** @param {string} cls @param {string} label @param {() => void} press */
function button(cls, label, press) {
  const b = /** @type {HTMLButtonElement} */ (el("button", cls));
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.addEventListener("click", press);
  return b;
}

export class Painter {
  /**
   * @param {HTMLElement} root
   * @param {string} thing what the whole is called
   * @param {{ paint: (change: Paint) => void, whole: () => void, plain: () => void, picture: (finish: string, main: number, second: number) => HTMLCanvasElement }} hooks
   */
  constructor(root, thing, hooks) {
    this.hooks = hooks;
    this.thing = thing;
    this.well = "main";
    /** @type {Paint} */
    this.paint = {};
    /** @type {readonly Well[]} */
    this.list = [];
    this.of = el("div", "se-of");
    this.title = el("strong");
    this.wholeButton = button("se-link", `Paint the whole ${thing}`, hooks.whole);
    this.wholeButton.textContent = `Whole ${thing}`;
    this.plainButton = button("se-link", `Give it the ${thing}'s colours again`, hooks.plain);
    this.plainButton.textContent = `As the ${thing}`;
    this.of.append(this.title, this.wholeButton, this.plainButton);
    this.wellBox = el("div", "se-wells");
    /** @type {Record<string, HTMLButtonElement>} */
    this.wells = {};
    const grid = el("div", "ce-hues se-swatches");
    this.swatches = SWATCHES.map((c) => {
      const b = button("ce-hue", css(c), () => hooks.paint({ [this.well]: c }));
      b.style.background = css(c);
      grid.append(b);
      return b;
    });
    this.coats = el("div", "se-finishes");
    root.append(this.of, this.wellBox, grid, this.coats);
    this.pictured = "";
  }

  /**
   * @param {Paint} paint @param {readonly Well[]} wells @param {string | null} piece the piece being painted, by name
   * @param {boolean} own whether it has paint of its own
   */
  show(paint, wells, piece, own) {
    this.paint = paint;
    this.title.textContent = piece ?? `Whole ${this.thing}`;
    this.wholeButton.hidden = !piece;
    this.plainButton.hidden = !piece || !own;
    if (wells !== this.list) {
      this.list = wells;
      this.wells = {};
      this.wellBox.replaceChildren(
        ...wells.map(({ key, label }) => {
          const b = button("se-well", `${label} colour`, () => {
            this.well = key;
            this.draw();
          });
          b.append(el("i"), el("span", undefined, label));
          this.wells[key] = b;
          return b;
        }),
      );
      if (!this.wells[this.well]) this.well = wells[0].key;
    }
    this.draw();
  }

  draw() {
    const { paint } = this;
    const well = /** @type {Well} */ (this.list.find((w) => w.key === this.well));
    for (const [key, b] of Object.entries(this.wells)) {
      b.setAttribute("aria-pressed", String(key === well.key));
      /** @type {HTMLElement} */ (b.firstElementChild).style.background = css(paint[key]);
    }
    this.swatches.forEach((b, i) => b.setAttribute("aria-pressed", String(SWATCHES[i] === paint[well.key])));
    const { finish, finishes = [] } = well;
    this.coats.hidden = !finish;
    if (!finish) return;
    // Drawn again only when what they show has changed.
    const other = this.list.find((w) => w.key !== well.key && w.finish)?.key ?? well.key;
    const key = [finish, finishes.map((f) => f.key).join(), paint[well.key], paint[other]].join("/");
    if (key !== this.pictured) {
      this.pictured = key;
      const [main, second] = well.key === "second" && finish === "finish" ? [paint[other], paint[well.key]] : [paint[well.key], paint[other]];
      this.coats.replaceChildren(
        ...finishes.map((f) => {
          const b = button("se-finish", f.label, () => this.hooks.paint({ [finish]: f.key }));
          b.dataset.finish = f.key;
          const ball = el("div", "se-ball");
          ball.append(this.hooks.picture(f.key, main, second));
          b.append(ball, el("span", undefined, f.label));
          return b;
        }),
      );
    }
    for (const b of this.coats.children) b.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (b).dataset.finish === paint[finish]));
  }
}
