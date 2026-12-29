// @ts-check
// The game menu, opened with Escape: resume, save and load games (each save with a picture of the screen),
// the help pages, options, the planet, starting over and the main menu. It pauses the game while open.

import { createGenome } from "../core/genome.js";
import { HELP_PAGES } from "./help-pages.js";
import { dormantGeneNames, fillGlossary } from "./gene-glossary.js";
import { deleteSave, listSaves } from "./save-store.js";

/**
 * @typedef {object} MenuHandlers
 * @property {() => boolean} canSave whether there is a game to save
 * @property {(id: string | null) => Promise<void>} onSave save to a record (null for a new one)
 * @property {(id: string) => Promise<void>} onLoad
 * @property {(action: "planet" | "restart" | "title") => void} onAction
 * @property {(root: HTMLElement) => void} mountOptions draw the options into a page
 * @property {() => Float32Array | null} genome the player's genome, for the gene glossary
 * @property {(open: boolean) => void} onOpenChange
 * @property {(root: HTMLElement) => void} mountJump draw the play-test jump panel into a page
 */

/** @param {number} ms */
function when(ms) {
  const d = new Date(ms);
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** @param {number} seconds */
function played(seconds) {
  const m = Math.floor(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export class GameMenu {
  /** @param {MenuHandlers} handlers */
  constructor(handlers) {
    this.handlers = handlers;
    this.root = document.createElement("div");
    this.root.className = "modal";
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    document.body.append(this.root);
    /** @type {"main" | "save" | "load" | "help" | "options" | "jump"} */
    this.view = "main";
    this.topic = HELP_PAGES[0].key;
    /** A save card pressed once, waiting for a second press to overwrite or delete. */
    this.armed = "";
    /** @type {string[]} object URLs of thumbnails shown, revoked when the view changes */
    this.urls = [];
    this.root.addEventListener("pointerdown", (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.isOpen || e.key !== "Escape") return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.view === "main" || this.direct) this.close();
        else this.show("main");
      },
      true,
    );
  }

  get isOpen() {
    return !this.root.hidden;
  }

  /**
   * @param {"main" | "save" | "load" | "help" | "options" | "jump"} [view]
   * @param {string} [topic] a help page's key
   */
  open(view = "main", topic) {
    // Opened straight to a page (the HUD's help button), Escape closes rather than going back.
    this.direct = view !== "main";
    if (topic) this.topic = topic;
    if (!this.isOpen) {
      this.root.hidden = false;
      this.handlers.onOpenChange(true);
    }
    this.show(view);
  }

  close() {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.revoke();
    this.root.replaceChildren();
    this.handlers.onOpenChange(false);
  }

  revoke() {
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls.length = 0;
  }

  /** @param {"main" | "save" | "load" | "help" | "options" | "jump"} view */
  show(view) {
    this.view = view;
    this.armed = "";
    this.revoke();
    if (view === "main") this.renderMain();
    else if (view === "help") this.renderHelp();
    else if (view === "options") this.renderOptions();
    else if (view === "jump") this.renderJump();
    else this.renderSaves(view);
  }

  /**
   * A panel with a heading, a back button (or Close) and a body.
   * @param {string} title
   * @param {boolean} narrow
   */
  panel(title, narrow) {
    const panel = document.createElement("div");
    panel.className = `modal-panel${narrow ? " narrow" : ""}`;
    const head = document.createElement("header");
    head.className = "modal-head";
    const h = document.createElement("h2");
    h.textContent = title;
    const spacer = document.createElement("span");
    spacer.className = "spacer";
    head.append(h, spacer);
    if (this.view !== "main" && !this.direct) head.append(this.button("Back", () => this.show("main")));
    head.append(this.button("Close", () => this.close(), "Esc"));
    panel.append(head);
    this.root.replaceChildren(panel);
    return panel;
  }

  /**
   * @param {string} label
   * @param {() => void} onClick
   * @param {string} [key]
   */
  button(label, onClick, key) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (key) {
      const k = document.createElement("kbd");
      k.textContent = key;
      b.append(" ", k);
    }
    b.addEventListener("click", onClick);
    return b;
  }

  renderMain() {
    const panel = this.panel("Evolve", true);
    const list = document.createElement("div");
    list.className = "menu-list";
    const save = this.button("Save game", () => this.show("save"));
    save.disabled = !this.handlers.canSave();
    const restart = this.button("Start over", () => {
      this.close();
      this.handlers.onAction("restart");
    });
    restart.disabled = !this.handlers.canSave();
    const sep = () => document.createElement("hr");
    list.append(
      this.button("Resume", () => this.close()),
      sep(),
      save,
      this.button("Load game", () => this.show("load")),
      sep(),
      this.button("Help", () => this.show("help")),
      this.button("Options", () => this.show("options")),
      sep(),
      restart,
      this.button("Back to the planet", () => {
        this.close();
        this.handlers.onAction("planet");
      }),
      this.button("Main menu", () => {
        this.close();
        this.handlers.onAction("title");
      }),
      sep(),
      this.button("Play-test: jump to a stage", () => this.show("jump")),
    );
    panel.append(list);
    /** @type {HTMLElement | null} */ (list.querySelector("button"))?.focus({ preventScroll: true });
  }

  renderOptions() {
    const panel = this.panel("Options", true);
    const body = document.createElement("div");
    body.className = "modal-body";
    panel.append(body);
    this.handlers.mountOptions(body);
  }

  /** The play-test jump panel, as a page of its own. */
  renderJump() {
    const panel = this.panel("Jump to a stage", true);
    panel.classList.add("jump-page");
    const body = document.createElement("div");
    body.className = "modal-body";
    panel.append(body);
    this.handlers.mountJump(body);
  }

  renderHelp() {
    const panel = this.panel("Help", false);
    const help = document.createElement("div");
    help.className = "help";
    const topics = document.createElement("nav");
    topics.className = "help-topics";
    const page = document.createElement("article");
    page.className = "help-page";
    const draw = () => {
      for (const b of topics.querySelectorAll("button")) b.setAttribute("aria-current", b.dataset.key === this.topic ? "page" : "false");
      const p = HELP_PAGES.find((x) => x.key === this.topic) ?? HELP_PAGES[0];
      page.innerHTML = `<h3>${p.title}</h3>${p.html}`;
      if (p.key === "genes") this.fillGenes(page);
      page.scrollTop = 0;
    };
    for (const p of HELP_PAGES) {
      const b = this.button(p.title, () => {
        this.topic = p.key;
        draw();
      });
      b.dataset.key = p.key;
      topics.append(b);
    }
    help.append(topics, page);
    panel.append(help);
    draw();
  }

  /** @param {HTMLElement} page */
  fillGenes(page) {
    const genome = this.handlers.genome();
    const intro = document.createElement("p");
    intro.textContent = genome
      ? "Every gene a cell uses, with your cell's value (0 to 1) and what it trades: no gene is free."
      : "Every gene a cell uses, and what it trades: no gene is free.";
    const list = document.createElement("dl");
    list.className = "glossary";
    if (genome) fillGlossary(list, genome, null, { values: true, classes: { delta: "gene-value", tag: "gene-tag" } });
    else fillGlossary(list, createGenome(), null, { classes: { delta: "gene-value", tag: "gene-tag" } });
    const note = document.createElement("p");
    note.className = "glossary-note";
    note.textContent = `Asleep in a single cell, so their mutations are silent: ${dormantGeneNames().join(", ")}.`;
    page.append(intro, list, note);
  }

  /** @param {"save" | "load"} view */
  async renderSaves(view) {
    const panel = this.panel(view === "save" ? "Save game" : "Load game", false);
    const body = document.createElement("div");
    body.className = "modal-body";
    const grid = document.createElement("div");
    grid.className = "saves";
    const status = document.createElement("p");
    status.className = "menu-status";
    status.textContent = "Looking for saved games...";
    body.append(grid, status);
    panel.append(body);
    /** @type {Awaited<ReturnType<typeof listSaves>>} */
    let saves = [];
    try {
      saves = await listSaves();
    } catch (err) {
      status.textContent = `Saved games are unavailable in this browser: ${err instanceof Error ? err.message : err}`;
      return;
    }
    if (this.view !== view) return;
    status.textContent = "";
    if (view === "save") {
      const slot = document.createElement("div");
      slot.className = "save-slot";
      const fresh = document.createElement("button");
      fresh.type = "button";
      fresh.className = "save-card";
      fresh.innerHTML = `<span class="save-blank">+</span><span class="save-text"><b>New save</b>Keep this moment</span>`;
      fresh.addEventListener("click", () => this.save(null, status));
      slot.append(fresh);
      grid.append(slot);
    } else if (saves.length === 0) {
      const empty = document.createElement("p");
      empty.className = "saves-empty";
      empty.textContent = "No saved games yet. Press Esc while playing and choose Save game.";
      grid.replaceWith(empty);
      return;
    }
    for (const s of saves) {
      const card = document.createElement("div");
      card.className = "save-slot";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "save-card";
      if (s.thumb) {
        const img = document.createElement("img");
        const url = URL.createObjectURL(s.thumb);
        this.urls.push(url);
        img.src = url;
        img.alt = "";
        open.append(img);
      } else {
        const blank = document.createElement("span");
        blank.className = "save-blank";
        blank.textContent = "?";
        open.append(blank);
      }
      const text = document.createElement("span");
      text.className = "save-text";
      const title = document.createElement("b");
      title.textContent = `${s.id === "autosave" ? "Autosave: " : ""}${s.species}`;
      text.append(title, `${s.phase}, generation ${s.generation}`, document.createElement("br"), `${played(s.time)} in, ${when(s.savedAt)}`);
      open.append(text);
      open.title = s.place;
      open.addEventListener("click", () => {
        if (view === "load") {
          status.textContent = "Loading...";
          this.handlers.onLoad(s.id).then(
            () => this.close(),
            (err) => (status.textContent = `Could not load: ${err instanceof Error ? err.message : err}`),
          );
          return;
        }
        if (this.armed !== `over:${s.id}`) {
          this.arm(grid, card, `over:${s.id}`);
          status.textContent = "Press again to save over this game.";
          return;
        }
        this.save(s.id, status);
      });
      card.append(open);
      if (view === "load") {
        const actions = document.createElement("div");
        actions.className = "save-actions";
        const del = this.button("Delete", () => {
          if (this.armed !== `del:${s.id}`) {
            this.arm(grid, card, `del:${s.id}`);
            status.textContent = "Press Delete again to delete this save for good.";
            return;
          }
          deleteSave(s.id).then(() => this.show("load"));
        });
        actions.append(del);
        card.append(actions);
      }
      grid.append(card);
    }
  }

  /**
   * @param {HTMLElement} grid
   * @param {HTMLElement} card
   * @param {string} key
   */
  arm(grid, card, key) {
    for (const c of grid.querySelectorAll(".armed")) c.classList.remove("armed");
    card.classList.add("armed");
    this.armed = key;
  }

  /**
   * @param {string | null} id
   * @param {HTMLElement} status
   */
  save(id, status) {
    status.textContent = "Saving...";
    this.handlers.onSave(id).then(
      () => this.close(),
      (err) => (status.textContent = `Could not save: ${err instanceof Error ? err.message : err}`),
    );
  }
}
