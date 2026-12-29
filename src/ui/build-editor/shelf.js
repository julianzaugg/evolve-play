// @ts-check
// The shelf of designs: those that are ready, the player's own kept ones, and one put together by chance. Kept in
// the browser, so they are there in every world.

/** @typedef {{ key: string, name: string, note: string }} Named */

const MOST = 40;

/**
 * The player's own designs of one sort, kept in the browser.
 * @template {Named} D
 */
export class Kept {
  /** @param {string} key where they are kept @param {(d: D) => string} pack @param {(text: string) => D} unpack throws at what is not one */
  constructor(key, pack, unpack) {
    this.key = key;
    this.pack = pack;
    this.unpack = unpack;
  }

  /** Oldest first. @returns {D[]} */
  all() {
    try {
      const list = JSON.parse(localStorage.getItem(this.key) ?? "[]");
      return Array.isArray(list)
        ? list.flatMap((text, i) => {
            try {
              return [{ ...this.unpack(String(text)), key: `own-${i}` }];
            } catch {
              return [];
            }
          })
        : [];
    } catch {
      return [];
    }
  }

  /** @param {readonly D[]} designs */
  store(designs) {
    try {
      localStorage.setItem(this.key, JSON.stringify(designs.slice(-MOST).map(this.pack)));
      return true;
    } catch {
      return false;
    }
  }

  /** Keep a design; one of the same name is replaced. @param {D} d */
  keep(d) {
    return this.store([...this.all().filter((s) => s.name !== d.name), d]);
  }
  /** @param {string} name */
  drop(name) {
    return this.store(this.all().filter((s) => s.name !== name));
  }
}

/** @param {string} tag @param {string} [cls] @param {string} [text] */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** @template {Named} D */
export class Shelf {
  /**
   * @param {HTMLElement} root
   * @param {{ kept: () => D[], ready: () => readonly D[], suggested?: () => readonly D[], groups?: () => readonly { label: string, designs: readonly D[] }[], drop: (name: string) => void, take: (d: D) => void, chance: () => void, empty: () => void, keep: () => void, picture: (d: D) => HTMLCanvasElement, rest: () => void, words: { keep: string, ready: string, suggested?: string } }} hooks `suggested` comes before the ready ones; `groups` sets those out under headings of their own instead of `ready`
   */
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    root.hidden = true;
  }

  get open() {
    return !this.root.hidden;
  }

  toggle(open = !this.open) {
    this.root.hidden = !open;
    if (open) this.draw();
  }

  /** @param {string} label @param {() => void} press @param {string} [cls] */
  button(label, press, cls = "se-plain") {
    const b = /** @type {HTMLButtonElement} */ (el("button", cls, label));
    b.type = "button";
    b.addEventListener("click", press);
    return b;
  }

  draw() {
    const { hooks } = this;
    const card = (/** @type {D} */ d, /** @type {boolean} */ own) => {
      const c = el("div", "se-card");
      const b = this.button("", () => {
        this.toggle(false);
        hooks.take(d);
      }, "se-take");
      b.title = d.note || d.name;
      b.append(hooks.picture(d), el("strong", undefined, d.name), el("small", undefined, d.note));
      c.append(b);
      if (own) {
        const x = this.button("×", () => {
          hooks.drop(d.name);
          this.draw();
        }, "se-drop");
        x.setAttribute("aria-label", `Scrap ${d.name}`);
        x.title = `Scrap ${d.name}`;
        c.append(x);
      }
      return c;
    };
    const kept = hooks.kept().reverse();
    const mine = el("div", "se-cards");
    mine.append(...kept.map((d) => card(d, true)));
    const ready = (hooks.groups?.() ?? [{ label: hooks.words.ready, designs: hooks.ready() }]).flatMap(({ label, designs }) => {
      const cards = el("div", "se-cards");
      cards.append(...designs.map((d) => card(d, false)));
      return [el("h3", undefined, label), cards];
    });
    const offers = hooks.suggested?.() ?? [];
    const suggested = el("div", "se-cards");
    suggested.append(...offers.map((d) => card(d, false)));
    const row = el("div", "se-row");
    row.append(
      this.button(hooks.words.keep, () => {
        hooks.keep();
        this.draw();
      }),
      this.button("Surprise me", () => {
        this.toggle(false);
        hooks.chance();
      }),
      this.button("Start from nothing", () => {
        this.toggle(false);
        hooks.empty();
      }),
    );
    this.root.replaceChildren(row, ...(kept.length ? [el("h3", undefined, "Yours"), mine] : []), ...(offers.length ? [el("h3", undefined, hooks.words.suggested), suggested] : []), ...ready);
    hooks.rest();
  }
}
