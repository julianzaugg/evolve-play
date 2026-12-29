// @ts-check
// The table between two species: what you could give on one side, what you could ask on the other, and a beam
// between them that leans towards whoever has the better of it. No prices are shown: the beam and their words
// are all there is to go by. Plain DOM; every rule is in src/core/stages/space-barter.js.

import { deal, emptyOffer, snag, wares, weigh } from "../../core/stages/space-barter.js";
import { goodIcon } from "../good-icon.js";

/** @typedef {import("../../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {import("../../core/space/empires.js").Empire} Empire */
/** @typedef {import("../../core/stages/space-barter.js").Ware} Ware */
/** @typedef {import("../../core/stages/space-contact.js").Heard} Heard */

/** Most the beam tilts, degrees. */
const TILT = 17;

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string} [cls] @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The balance: a post, a beam that turns on it and two pans that hang level. */
function balance() {
  const box = el("div", "tt-balance");
  box.setAttribute("role", "img");
  box.innerHTML = `<svg viewBox="0 0 200 112"><path class="tt-post" d="M100 24V98M72 102h56"/><g class="tt-beam"><path d="M26 24H174"/><g class="tt-pan" style="transform-origin:26px 24px"><path d="M26 24L8 66h36z"/><path class="tt-bowl" d="M5 66h42a21 12 0 0 1-42 0z"/></g><g class="tt-pan" style="transform-origin:174px 24px"><path d="M174 24l-18 42h36z"/><path class="tt-bowl" d="M153 66h42a21 12 0 0 1-42 0z"/></g></g><circle cx="100" cy="24" r="5"/></svg>`;
  return box;
}

export class TradeTable {
  /**
   * @param {HTMLElement} root emptied and filled
   * @param {object} on
   * @param {(h: Heard) => void} on.words they have looked at the table
   * @param {(h: Heard, from: number) => void} on.struck a deal is done; `from` where its news begins in the stage's
   * @param {() => void} on.leave
   */
  constructor(root, on) {
    this.root = root;
    this.on = on;
    this.offer = emptyOffer();
    /** @type {{ stage: SpaceStage, e: Empire } | null} */
    this.at = null;
  }

  /** @param {SpaceStage} stage @param {Empire} e @param {string} [asked] a promise that lies on the table from the start, on whichever side it belongs */
  open(stage, e, asked = "") {
    this.at = { stage, e };
    this.offer = emptyOffer();
    if (asked) this.offer[wares(stage, e).give.some((w) => w.key === asked) ? "give" : "ask"][asked] = 1;
    /** @type {Record<"give" | "ask", HTMLElement>} */
    this.lists = { give: el("ul"), ask: el("ul") };
    const side = (/** @type {"give" | "ask"} */ key, /** @type {string} */ title) => {
      const s = el("section", `tt-side tt-${key}`);
      const h = el("h3", undefined, title);
      s.append(h, /** @type {any} */ (this.lists)[key]);
      return s;
    };
    this.balance = balance();
    this.agree = el("button", "primary", "Agree");
    this.agree.type = "button";
    this.agree.addEventListener("click", () => this.strike());
    this.why = el("p", "tt-why");
    this.why.setAttribute("aria-live", "polite");
    this.clear = el("button", undefined, "Clear the table");
    this.clear.type = "button";
    this.clear.addEventListener("click", () => {
      this.offer = emptyOffer();
      this.refresh();
    });
    const leave = el("button", "ct-leave");
    leave.type = "button";
    leave.append(el("kbd", undefined, "Esc"), " Something else");
    leave.addEventListener("click", () => this.on.leave());
    const middle = el("div", "tt-middle");
    middle.append(this.balance, this.why, this.agree, this.clear, leave);
    this.root.replaceChildren(side("give", "You give"), middle, side("ask", `The ${e.name} give`));
    this.refresh();
    this.root.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Bring everything up to date with what lies on the table, and hear them on it. */
  refresh() {
    if (!this.at || !this.lists) return;
    const { stage, e } = this.at;
    const all = wares(stage, e);
    const focus = /** @type {HTMLElement | null} */ (document.activeElement)?.dataset.at;
    for (const side of /** @type {const} */ (["give", "ask"])) this.lists[side].replaceChildren(...all[side].map((w) => this.row(side, w)));
    if (focus) /** @type {HTMLButtonElement | null} */ (this.root.querySelector(`[data-at="${CSS.escape(focus)}"]:not(:disabled)`))?.focus({ preventScroll: true });
    const { lean, takes, heard } = weigh(stage, e, this.offer);
    const bare = !Object.values({ ...this.offer.give, ...this.offer.ask }).some((n) => n > 0) && !Object.values(this.offer.ask).some((n) => n > 0);
    const stuck = bare ? "" : snag(stage, e, this.offer);
    // Their side sinks as they are given more.
    this.root.style.setProperty("--tilt", `${-lean * TILT}deg`);
    const words = bare ? "Nothing on the table" : takes ? "They would take it" : "They would not take it";
    /** @type {HTMLElement} */ (this.balance).setAttribute("aria-label", words);
    /** @type {HTMLElement} */ (this.balance).dataset.takes = String(takes && !stuck);
    /** @type {HTMLButtonElement} */ (this.agree).disabled = !takes || stuck !== "";
    /** @type {HTMLButtonElement} */ (this.agree).textContent = takes && !Object.values(this.offer.ask).some((n) => n > 0) && Object.entries(this.offer.give).some(([k, n]) => n > 0 && !k.includes("pact:") && !k.includes("route:")) ? "Give it to them" : "Agree";
    /** @type {HTMLButtonElement} */ (this.clear).disabled = bare;
    /** @type {HTMLElement} */ (this.why).textContent = bare ? "Put something on either side" : stuck || words;
    /** @type {HTMLElement} */ (this.why).dataset.mood = bare ? "" : takes && !stuck ? "good" : "bad";
    this.on.words(heard);
  }

  /** @param {"give" | "ask"} side @param {Ware} w */
  row(side, w) {
    const of = this.offer[side];
    const n = of[w.key] ?? 0;
    const li = el("li", w.why ? "tt-none" : n ? "tt-laid" : undefined);
    const text = el("div", "tt-text");
    text.append(el("span", undefined, w.label), el("small", undefined, w.why || w.hint));
    const change = (/** @type {number} */ by) => {
      of[w.key] = n + by;
      this.refresh();
    };
    const step = (/** @type {string} */ sign, /** @type {number} */ by, /** @type {string} */ says, /** @type {boolean} */ off) => {
      const b = el("button", "tt-step", sign);
      b.type = "button";
      b.disabled = off;
      b.dataset.at = `${side}${sign}${w.key}`;
      b.setAttribute("aria-label", `${says} ${w.label}`);
      b.addEventListener("click", () => change(by));
      return b;
    };
    li.append(goodIcon(w.kind === "good" ? w.key.slice(5) : w.kind === "life" ? w.role : w.kind), text);
    if (!w.why) li.append(step("-", -1, "Take back", n <= 0), el("b", undefined, w.most > 1 ? `${n} of ${w.most}` : String(n)), step("+", 1, "Put down", n >= w.most));
    return li;
  }

  strike() {
    if (!this.at) return;
    const { stage, e } = this.at;
    const from = stage.events.length;
    const h = deal(stage, e.id, this.offer);
    if (!h) return;
    this.offer = emptyOffer();
    this.refresh();
    this.on.struck(h, from);
  }
}
