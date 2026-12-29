// @ts-check
// The title screen's own page over the drifting world: the game's name, the main menu, and the pages that
// open in its place (a new game, options, development). The world behind it is `opening.js`'s.

import { HOME_KINDS } from "../../core/home.js";
import { AUTOSAVE_ID, listSaves } from "../save-store.js";
import { DEV_LINKS } from "./dev-links.js";
import { wordmark } from "./wordmark.js";

/**
 * @typedef {object} TitleHandlers
 * @property {(id: string) => Promise<void>} resume go on with a saved game
 * @property {(seed: string, intro: boolean, kind: string) => void} begin a new game on a world of a kind
 * @property {() => string} newSeed a name for a world nobody has seen
 * @property {() => void} openSaves
 * @property {() => void} watchIntro
 * @property {() => void} openPlanet the planet of the current seed, straight away
 * @property {(root: HTMLElement) => void} mountOptions
 * @property {(root: HTMLElement) => void} mountJump
 */

/** @typedef {"main" | "new" | "options" | "dev"} TitlePage */

export class TitleScreen {
  /**
   * @param {HTMLElement} root
   * @param {TitleHandlers} handlers
   */
  constructor(root, handlers) {
    this.root = root;
    this.handlers = handlers;
    /** @type {TitlePage} */
    this.page = "main";
    /** The newest saved game, once looked for. @type {Awaited<ReturnType<typeof listSaves>>[number] | null} */
    this.newest = null;
    /** Told apart from an older look at the saves that ends later. */
    this.looked = 0;
  }

  /** Look for the newest save, then show the menu, so Continue is there from the start and nothing moves. */
  async open() {
    const look = ++this.looked;
    /** @type {typeof this.newest} */
    let newest = null;
    try {
      newest = (await listSaves())[0] ?? null;
    } catch {
      // No storage in this browser: there is nothing to continue.
    }
    if (look !== this.looked) return;
    this.newest = newest;
    this.root.hidden = false;
    this.page = "main";
    this.show("main");
  }

  close() {
    this.looked++;
    this.root.hidden = true;
    this.root.replaceChildren();
  }

  /**
   * @param {string} key
   * @returns {boolean} whether it was used
   */
  key(key) {
    if (this.root.hidden) return false;
    if (key === "Escape" && this.page !== "main") {
      this.show("main");
      return true;
    }
    if (this.page === "main" && (key === "ArrowDown" || key === "ArrowUp")) {
      const items = /** @type {HTMLButtonElement[]} */ ([...this.root.querySelectorAll(".title-menu button")]);
      const at = items.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
      const step = key === "ArrowDown" ? 1 : -1;
      items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length]?.focus();
      return true;
    }
    return false;
  }

  /** @param {TitlePage} page */
  show(page) {
    const from = this.page;
    this.page = page;
    const column = document.createElement("div");
    column.className = "title-column";
    column.dataset.page = page;
    const name = document.createElement("h1");
    name.append(wordmark());
    column.append(name);
    this.root.replaceChildren(column);
    if (page === "main") this.renderMain(column, from);
    else if (page === "new") this.renderNew(this.sheet(column, "New game"));
    else if (page === "options") this.handlers.mountOptions(this.sheet(column, "Options"));
    else this.renderDev(this.sheet(column, "Development"));
  }

  /**
   * A page in place of the menu: a way back, a heading and room for what it holds.
   * @param {HTMLElement} column
   * @param {string} title
   */
  sheet(column, title) {
    const sheet = document.createElement("section");
    sheet.className = "title-sheet";
    const head = document.createElement("header");
    const back = button("Back", () => this.show("main"));
    back.className = "title-back";
    const h = document.createElement("h2");
    h.textContent = title;
    head.append(h, back);
    const body = document.createElement("div");
    body.className = "title-sheet-body";
    sheet.append(head, body);
    column.append(sheet);
    back.focus({ preventScroll: true });
    return body;
  }

  /**
   * @param {HTMLElement} column
   * @param {TitlePage} from the page come back from, whose entry takes the focus
   */
  renderMain(column, from) {
    const menu = document.createElement("nav");
    menu.className = "title-menu";
    menu.setAttribute("aria-label", "Main menu");
    /** @param {string} label @param {() => void} act @param {string} [about] */
    const item = (label, act, about) => {
      const b = button(label, act);
      if (about) {
        const small = document.createElement("small");
        small.textContent = about;
        b.append(small);
      }
      menu.append(b);
      return b;
    };
    const { newest } = this;
    if (newest) {
      const on = item("Continue", () => {
        on.disabled = true;
        this.handlers.resume(newest.id).catch((err) => {
          on.disabled = false;
          const small = on.querySelector("small");
          if (small) small.textContent = `Could not load: ${err instanceof Error ? err.message : err}`;
        });
      }, `${newest.species}: ${newest.phase.charAt(0).toLowerCase()}${newest.phase.slice(1)}, generation ${newest.generation}${newest.id === AUTOSAVE_ID ? "" : " (saved)"}`);
    }
    const fresh = item("New game", () => this.show("new"));
    if (newest) item("Load game", () => this.handlers.openSaves());
    const options = item("Options", () => this.show("options"));
    item("Introduction", () => this.handlers.watchIntro());
    const dev = item("Development", () => this.show("dev"));
    dev.classList.add("quiet");
    // Browsers hold sound back until the first press or key; say so while they do (`body[data-waiting]`).
    const hint = document.createElement("p");
    hint.className = "title-hint";
    hint.textContent = window.matchMedia("(hover: none)").matches ? "Tap for sound" : "Click or press any key for sound";
    column.append(menu, hint);
    const focus = from === "new" ? fresh : from === "options" ? options : from === "dev" ? dev : menu.querySelector("button");
    focus?.focus({ preventScroll: true });
  }

  /** @param {HTMLElement} body */
  renderNew(body) {
    const form = document.createElement("form");
    form.className = "title-new";
    const about = document.createElement("p");
    about.textContent = "Every name is a different world. The same name and type are always the same one.";
    const label = document.createElement("label");
    label.textContent = "World";
    const input = document.createElement("input");
    input.name = "world";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 40;
    input.value = this.handlers.newSeed();
    label.append(input);
    const another = button("Another", () => {
      input.value = this.handlers.newSeed();
    });
    const row = document.createElement("div");
    row.className = "title-world";
    row.append(label, another);
    const kinds = document.createElement("fieldset");
    kinds.className = "title-kinds";
    const legend = document.createElement("legend");
    legend.textContent = "Planet type";
    const meaning = document.createElement("small");
    kinds.append(legend);
    for (const kind of HOME_KINDS) {
      const choice = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "kind";
      radio.value = kind.key;
      radio.checked = kind === HOME_KINDS[0];
      radio.addEventListener("change", () => {
        meaning.textContent = kind.about;
      });
      const name = document.createElement("span");
      name.textContent = kind.label;
      choice.append(radio, name);
      kinds.append(choice);
    }
    meaning.textContent = HOME_KINDS[0].about;
    kinds.append(meaning);
    const chosen = () => /** @type {HTMLInputElement} */ (kinds.querySelector("input:checked")).value;
    const go = document.createElement("button");
    go.type = "submit";
    go.className = "title-go";
    go.textContent = "Begin";
    const straight = button("Begin without the introduction", () => this.handlers.begin(input.value, false, chosen()));
    straight.className = "title-straight";
    form.append(about, row, kinds, go, straight);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handlers.begin(input.value, true, chosen());
    });
    body.append(form);
    go.focus({ preventScroll: true });
  }

  /** @param {HTMLElement} body */
  renderDev(body) {
    const planet = button("Open the planet", () => this.handlers.openPlanet());
    const about = document.createElement("small");
    about.textContent = "This world's globe, its pools and the seed box, with no introduction";
    planet.append(about);
    planet.className = "dev-link";
    const jump = document.createElement("details");
    jump.className = "title-jump";
    jump.open = true;
    const summary = document.createElement("summary");
    summary.textContent = "Jump to a stage";
    const panel = document.createElement("div");
    jump.append(summary, panel);
    this.handlers.mountJump(panel);
    const links = document.createElement("div");
    links.className = "dev-links";
    links.append(planet);
    for (const { href, name, about: text } of DEV_LINKS) {
      const a = document.createElement("a");
      a.className = "dev-link";
      a.href = href;
      a.textContent = name;
      const small = document.createElement("small");
      small.textContent = text;
      a.append(small);
      links.append(a);
    }
    body.append(jump, links);
  }
}

/**
 * @param {string} label
 * @param {() => void} act
 */
function button(label, act) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", act);
  return b;
}
