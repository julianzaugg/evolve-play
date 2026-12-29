// @ts-check
// The Creature stage's screen (creature-hud.css): its body's bars, what it can do, the one thing worth doing now, marks over
// what matters about it, how far its kind has come, and the round map (creature-map.js). It is told what is so, and shows it.

import { AWARE } from "../../core/stages/creature-person.js";
import { DEEDS, STEPS, needsOf } from "../../core/stages/creature-steps.js";
import { icon } from "./creature-icons.js";

/** An icon for each step a line climbs. */
const STEP_ICONS = Object.freeze({ instinct: "paw", memory: "map", company: "greet", hands: "hold", tools: "use", tribe: "tribe" });
/** How a hunter that stands so towards one is marked. */
const MARKED = Object.freeze(["unaware", "noticed", "stalks", "chases"]);
const EYES = Object.freeze(["asleep", "eye", "eye", "alarm"]);

/** Marks stand no higher than this, pixels: the task is written there. */
const CLEAR = 142;

/** @param {string} kind @param {string} [html] our own markup only @param {string} [tag] */
function make(kind, html = "", tag = "div") {
  const e = document.createElement(tag);
  e.className = kind;
  e.innerHTML = html;
  return e;
}

/** @typedef {{ key: string, code: string, label: string, sign: string, held?: boolean }} Act what a creature can do: the key as shown, as the keyboard has it, and whether it is held down */

export class CreatureHud {
  /**
   * @param {HTMLElement} root an element to fill
   * @param {readonly Act[]} acts
   * @param {(code: string, down: boolean) => void} press told when one is pressed on the screen, and let go
   */
  constructor(root, acts, press) {
    this.root = root;
    root.classList.add("chud");
    this.edges = Object.fromEntries(["hurt", "hunted", "hidden"].map((k) => [k, make(`chud-edge ${k}`)]));
    this.marksAt = make("chud-marks");
    root.append(...Object.values(this.edges), this.marksAt);

    this.task = make("chud-task slab", `<span class="sign"></span><span><b></b><small></small></span>`);
    this.task.setAttribute("role", "status");
    root.append(this.task);

    this.kind = make("chud-kind slab", `<div class="head"><b></b><span></span></div><div class="chud-steps">${STEPS.map((s) => `<i title="${s.name}">${icon(STEP_ICONS[/** @type {keyof typeof STEP_ICONS} */ (s.key)])}</i>`).join("")}</div>`, "button");
    this.kind.setAttribute("aria-expanded", "false");
    this.kind.title = "How your kind is changing (Tab)";
    this.line = make("chud-line slab");
    this.line.hidden = true;
    this.kind.onclick = () => this.showLine(this.line.hidden);
    root.append(this.kind, this.line);

    this.body = make("chud-body slab");
    /** @type {Record<string, HTMLElement>} */
    this.bars = {};
    for (const [k, sign, name] of [["health", "heart", "Health"], ["food", "leaf", "Food"], ["breath", "breath", "Breath"], ["growth", "paw", "Growth"]]) {
      const b = make(`chud-bar ${k}`, `<span class="sign">${icon(sign)}</span><span class="well"><u></u><b></b></span>`);
      b.setAttribute("role", "meter");
      b.setAttribute("aria-label", name);
      b.title = name;
      this.body.append((this.bars[k] = b));
    }
    this.has = make("chud-has", `<span class="sign"></span><span></span>`);
    this.body.append(this.has);
    root.append(this.body);

    const row = make("chud-acts");
    /** @type {Record<string, { el: HTMLElement, label: HTMLElement, sign: HTMLElement, drawn: string }>} */
    this.acts = {};
    for (const a of acts) {
      const el = make("chud-act slab", `<span class="sign">${icon(a.sign)}</span><span></span><kbd></kbd>`, "button");
      /** @type {HTMLButtonElement} */ (el).type = "button";
      el.tabIndex = -1;
      const [sign, label, kbd] = /** @type {HTMLElement[]} */ ([...el.children]);
      label.textContent = a.label;
      kbd.textContent = a.key;
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        el.classList.add("down");
        press(a.code, true);
      });
      for (const up of ["pointerup", "pointercancel"]) el.addEventListener(up, () => (el.classList.remove("down"), press(a.code, false)));
      row.append(el);
      this.acts[a.key] = { el, label, sign, drawn: a.sign };
    }
    root.append(row);

    const map = make("chud-map", "<canvas></canvas>");
    map.setAttribute("aria-label", "Map");
    root.append(map);
    this.map = /** @type {HTMLCanvasElement} */ (map.firstElementChild);

    this.meal = make("chud-meal", `<div class="slab"><span class="dial"><span class="sign"></span></span><span><b></b><small></small></span></div>`);
    this.meal.hidden = true;
    root.append(this.meal);
    /** @type {Record<string, HTMLElement>} */
    this.marks = {};
    this.drawnLine = "";
  }

  /** @param {boolean} on whether the panel on its kind is open */
  showLine(on) {
    this.line.hidden = !on;
    this.kind.setAttribute("aria-expanded", String(on));
  }

  /** How full a bar is, 0..1, and under what share it is a worry. @param {string} key @param {number} v @param {number} [low] @param {string} [sign] */
  bar(key, v, low = 0, sign = "") {
    const b = this.bars[key];
    const wide = `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`;
    for (const e of /** @type {NodeListOf<HTMLElement>} */ (b.querySelectorAll(".well > *"))) e.style.width = wide;
    b.classList.toggle("low", v < low);
    b.setAttribute("aria-valuenow", String(Math.round(v * 100)));
    if (sign && b.dataset.sign !== sign) {
      b.dataset.sign = sign;
      /** @type {HTMLElement} */ (b.firstElementChild).innerHTML = icon(sign);
    }
  }

  /** What it has in its hands. @param {string} sign "" for nothing @param {string} [text] */
  holding(sign, text = "") {
    this.has.hidden = !sign;
    if (!sign || this.has.dataset.sign === sign + text) return;
    this.has.dataset.sign = sign + text;
    /** @type {HTMLElement} */ (this.has.firstElementChild).innerHTML = icon(sign);
    /** @type {HTMLElement} */ (this.has.lastElementChild).textContent = text;
  }

  /** The one thing worth doing now; nothing hides it. @param {{ sign: string, title: string, text?: string, mood?: "" | "warn" | "bad" } | null} t */
  say(t) {
    this.task.style.opacity = t ? "1" : "0";
    if (!t) return;
    const now = `${t.sign}|${t.title}|${t.text ?? ""}|${t.mood ?? ""}`;
    if (this.task.dataset.now === now) return;
    this.task.dataset.now = now;
    this.task.className = `chud-task slab ${t.mood ?? ""}`;
    /** @type {HTMLElement} */ (this.task.querySelector(".sign")).innerHTML = icon(t.sign);
    /** @type {HTMLElement} */ (this.task.querySelector("b")).textContent = t.title;
    const small = /** @type {HTMLElement} */ (this.task.querySelector("small"));
    small.textContent = t.text ?? "";
    small.hidden = !t.text;
  }

  /** @param {string} key @param {{ can: boolean, best?: boolean, shown?: boolean, label?: string, sign?: string }} how */
  act(key, { can, best = false, shown = true, label, sign }) {
    const a = this.acts[key];
    a.el.hidden = !shown;
    a.el.classList.toggle("can", can);
    a.el.classList.toggle("best", best);
    if (label && a.label.textContent !== label) a.label.textContent = label;
    if (sign && a.drawn !== sign) a.sign.innerHTML = icon((a.drawn = sign));
  }

  /** @param {{ hurt: number, hunted: number, hidden: number }} edge each 0..1 */
  edge(edge) {
    for (const [k, v] of Object.entries(edge)) this.edges[k].style.opacity = v.toFixed(2);
  }

  /**
   * How far its kind has come.
   * @param {string} who @param {string} age @param {number} step
   * @param {import("../../core/stages/creature-steps.js").Line} line
   * @param {import("../../core/stages/creature-steps.js").Lived} lived
   */
  climb(who, age, step, line, lived) {
    const favours = lived.favours();
    const deeds = Object.entries(lived.deeds);
    const now = `${who}|${age}|${step}|${line.wits.toFixed(2)}|${line.social.toFixed(2)}|${line.grasps}|${line.uses}|${deeds.join(";")}`;
    if (now === this.drawnLine) return;
    this.drawnLine = now;
    /** @type {HTMLElement} */ (this.kind.querySelector("b")).textContent = who;
    /** @type {HTMLElement} */ (this.kind.querySelector(".head span")).textContent = age;
    [...this.kind.querySelectorAll(".chud-steps i")].forEach((e, k) => (e.className = k < step ? "got" : k === step ? "now" : ""));
    this.line.textContent = "";
    const add = (/** @type {string} */ tag, /** @type {string} */ text, kind = "", to = this.line) => {
      const e = document.createElement(tag);
      e.textContent = text;
      if (kind) e.className = kind;
      to.append(e);
      return e;
    };
    add("h2", "How your kind is changing");
    add("p", "Each brood stands for many generations. What you live by is what they are selected for.");
    const ol = add("ol", "");
    STEPS.forEach((s, k) => {
      const li = add("li", "", k <= step ? "got" : k === step + 1 ? "next" : "", ol);
      li.append(make("sign", icon(k <= step ? "done" : STEP_ICONS[/** @type {keyof typeof STEP_ICONS} */ (s.key)]), "span"));
      const words = add("div", "", "", li);
      add("b", s.name, "", words);
      add("span", s.gives, "", words);
      if (k === step + 1) for (const n of needsOf(k, line)) add("div", n.text, `need ${n.met ? "met" : ""}`, words);
    });
    add("h2", "This life favours");
    const by = (/** @type {number} */ v) => (v > 0.09 ? "much" : v > 0.045 ? "a good deal" : "a little");
    add("p", `Quicker wits ${by(favours.wits)}, closer company ${by(favours.social)}, in your next brood.`);
    const list = add("div", "", "deeds");
    for (const [k, n] of deeds) add("span", `${DEEDS[k].text}${n > 1 ? ` ×${n}` : ""}`, "", list);
    if (!deeds.length) add("p", "Nothing yet: find fruit, meet other kinds, slip a hunter, keep company.");
  }

  /** What it is eating, and how much is left. @param {{ x: number, y: number, sign: string, title: string, text: string, left: number, tone: string } | null} m x and y on the screen, pixels */
  eating(m) {
    this.meal.hidden = !m;
    if (!m) return;
    // Clear of what is written along the top.
    this.meal.style.transform = `translate(${m.x}px, ${Math.max(CLEAR, m.y)}px)`;
    this.meal.style.setProperty("--left", m.left.toFixed(3));
    this.meal.style.setProperty("--tone", m.tone);
    const now = m.sign + m.title + m.text;
    if (this.meal.dataset.now === now) return;
    this.meal.dataset.now = now;
    /** @type {HTMLElement} */ (this.meal.querySelector(".sign")).innerHTML = icon(m.sign);
    /** @type {HTMLElement} */ (this.meal.querySelector("b")).textContent = m.title;
    /** @type {HTMLElement} */ (this.meal.querySelector("small")).textContent = m.text;
  }

  /** Put every mark away, to be set again this frame. */
  clearMarks() {
    for (const m of Object.values(this.marks)) m.style.display = "none";
  }

  /**
   * @param {string} name its own @param {string} kind its look @param {string} sign
   * @param {number} x on the screen, pixels @param {number} y @param {string} [note]
   */
  mark(name, kind, sign, x, y, note = "") {
    let m = this.marks[name];
    if (!m) {
      m = this.marks[name] = make("chud-mark", `<div><div class="pin"><span class="ring"></span><span class="way"></span><span class="sign"></span></div><em></em></div>`);
      this.marksAt.append(m);
    }
    m.style.display = "block";
    m.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(CLEAR, y).toFixed(1)}px)`;
    if (m.dataset.now === kind + sign + note) return m;
    m.dataset.now = kind + sign + note;
    m.className = `chud-mark ${kind}`;
    /** @type {HTMLElement} */ (m.querySelector(".sign")).innerHTML = icon(sign);
    /** @type {HTMLElement} */ (m.querySelector("em")).textContent = note;
    return m;
  }

  /** A hunter, by whether it knows. @param {number} k @param {number} aware `AWARE` @param {number} x @param {number} y @param {number | null} way which way it lies when it is not on the screen, radians clockwise from up */
  danger(k, aware, x, y, way) {
    const m = this.mark(`danger${k}`, `danger ${MARKED[aware]}${way !== null ? " off" : ""}`, EYES[aware], x, y, aware === AWARE.noticed ? "sees you" : aware === AWARE.stalks ? "creeping up" : "");
    if (way !== null) /** @type {HTMLElement} */ (m.querySelector(".way")).style.transform = `rotate(${way}rad)`;
  }
}
