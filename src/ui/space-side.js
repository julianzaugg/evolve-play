// @ts-check
// The left side of the ship's dashboard: what the player has promised others and how long there is left, and news
// of what other peoples do among themselves. News comes one line at a time with a pause between; when much happens
// at once the small things are left out, and the last of it can be read again. Plain DOM; reads the stage only.

import { openPromises } from "../core/stages/space-asks.js";

/** @typedef {import("../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {{ text: string, weight: number, at: number }} Item `at` space time */

/** Seconds a line stays, the least between two, how long small news waits its turn, and how much can wait and be read again. */
const STAYS = 9;
const APART = 5;
const STALE = 25;
const WAITING = 4;
const KEPT = 14;

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Seconds as minutes and seconds. @param {number} s */
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export class SpaceSide {
  /** @param {HTMLElement} root @param {HTMLElement} messages the ship's own, which take their place in the column @param {{ show: (star: number) => void }} handlers */
  constructor(root, messages, handlers) {
    this.handlers = handlers;
    this.box = el("aside", "sh-side");
    this.promises = el("div", "sh-promises");
    this.promises.setAttribute("aria-label", "What you have promised");
    this.line = el("p", "sh-news");
    this.line.setAttribute("role", "status");
    this.toggle = /** @type {HTMLButtonElement} */ (el("button", "sh-newsbook", "News"));
    this.toggle.type = "button";
    this.toggle.hidden = true;
    this.toggle.setAttribute("aria-expanded", "false");
    this.toggle.title = "What others have been doing";
    this.toggle.addEventListener("click", () => {
      this.toggle.blur();
      this.open(this.book.hidden);
    });
    this.book = el("ol", "sh-newslist panel");
    this.book.hidden = true;
    this.box.append(this.promises, this.toggle, this.line, messages, this.book);
    root.append(this.box);
    /** @type {Item[]} */
    this.waiting = [];
    /** @type {Item[]} */
    this.told = [];
    /** Seconds the line still stays; it fades in the second after. */
    this.shown = -1;
    this.since = 99;
    this.slow = 0;
    this.key = "";
  }

  /** @param {boolean} on */
  open(on) {
    this.book.hidden = !on;
    this.toggle.setAttribute("aria-expanded", String(on));
    this.key = "";
    this.slow = 0;
  }

  /** Something others did. @param {{ text: string, weight: number }} v @param {number} time space time */
  hear(v, time) {
    const item = { text: v.text, weight: v.weight, at: time };
    this.told.unshift(item);
    this.told.length = Math.min(this.told.length, KEPT);
    this.toggle.hidden = false;
    this.waiting.push(item);
    // What matters most first; what matters least is left out.
    this.waiting.sort((a, b) => b.weight - a.weight || a.at - b.at);
    this.waiting.length = Math.min(this.waiting.length, WAITING);
    this.key = "";
  }

  /** @param {SpaceStage} stage @param {number} dt seconds */
  update(stage, dt) {
    this.since += dt;
    if (this.shown > -1) {
      this.shown -= dt;
      if (this.shown <= 0) this.line.classList.remove("on");
      if (this.shown <= -1) this.line.textContent = "";
    }
    if (this.since > APART) {
      this.waiting = this.waiting.filter((n) => n.weight > 1 || stage.time - n.at < STALE);
      const next = this.waiting.shift();
      if (next) {
        this.line.textContent = next.text;
        this.line.dataset.weight = String(next.weight);
        this.line.classList.add("on");
        this.shown = STAYS;
        this.since = 0;
      }
    }
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.25;
    const open = openPromises(stage);
    const key = open.map(({ e, request: r }) => `${e.id}${r.needs}${Math.floor(r.left)}${r.answers[0].key}`).join("|") + `/${this.book.hidden ? "" : Math.floor(stage.time / 60)}`;
    if (key === this.key) return;
    this.key = key;
    this.promises.replaceChildren(...open.map(({ e, request: r }) => {
      const b = /** @type {HTMLButtonElement} */ (el("button", "sh-promise"));
      b.type = "button";
      b.title = `${r.where}. ${r.such || `They give ${r.gives}`}. Click to see where they live`;
      const dot = el("span", "empire-dot");
      dot.style.background = `hsl(${e.hue} 80% 62%)`;
      const left = el("b", r.left < 120 ? "soon" : undefined, clock(r.left));
      const ready = r.answers[0].key === "give";
      b.append(dot, el("span", undefined, `The ${e.name}: ${r.needs}`), left, el("small", undefined, ready ? "You have it with you: speak with them" : r.such || "Promised"));
      b.addEventListener("click", () => {
        b.blur();
        this.handlers.show(e.home.star);
      });
      return b;
    }));
    if (this.book.hidden) return;
    this.book.replaceChildren(...this.told.map((n) => {
      const li = el("li");
      const ago = Math.floor((stage.time - n.at) / 60);
      li.dataset.weight = String(n.weight);
      li.append(el("small", undefined, ago ? `${ago} min ago` : "Just now"), n.text);
      return li;
    }));
  }
}
