// @ts-check
// The lineage's stores of scarce goods on the ship's panel, and what they can be spent on. Plain DOM; it reads
// the stage and gives it orders, and every rule is in src/core/stages/space-works.js.

import { GOOD_KEYS, GOODS, loadsOf, sourceAt, STORE_MOST } from "../core/space/goods.js";
import { undoWork, work, works } from "../core/stages/space-works.js";
import { closeRoute } from "../core/stages/space-routes.js";
import { starDistance } from "../core/space/galaxy.js";
import { withYou } from "../core/space/ties.js";
import { freighters } from "./empire-card.js";
import { goodIcon, loadsText } from "./good-icon.js";

/** @typedef {import("../core/stages/space.js").SpaceStage} SpaceStage */

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** @param {string} text @param {() => void} press @param {string} [className] */
function button(text, press, className) {
  const b = /** @type {HTMLButtonElement} */ (el("button", className, text));
  b.type = "button";
  b.addEventListener("click", () => {
    b.blur();
    press();
  });
  return b;
}

export class SpaceStores {
  /** @param {HTMLElement} root the dashboard, which the panel opens over @param {HTMLElement} box the ship's own panel */
  constructor(root, box) {
    this.open = button("", () => this.toggle(), "ss-open");
    this.open.title = "What your lineage has laid by, and what to spend it on (U)";
    this.counts = GOOD_KEYS.map((good) => {
      const n = el("b");
      const chip = el("span", "ss-count");
      chip.append(goodIcon(good), n);
      this.open.append(chip);
      return { good, n };
    });
    this.open.append(el("span", "ss-word", "Stores"));
    box.append(this.open);
    this.panel = el("section", "ss-panel panel");
    this.panel.setAttribute("aria-label", "Stores");
    this.panel.hidden = true;
    root.append(this.panel);
    this.key = "";
    /** @type {SpaceStage | null} */
    this.stage = null;
  }

  toggle(on = this.panel.hidden) {
    this.panel.hidden = !on;
    this.open.setAttribute("aria-expanded", String(on));
    this.key = "";
    if (this.stage) this.update(this.stage);
  }

  /** @param {SpaceStage} stage */
  update(stage) {
    this.stage = stage;
    for (const { good, n } of this.counts) {
      const text = String(loadsOf(stage.store, good));
      if (n.textContent !== text) n.textContent = text;
    }
    this.open.setAttribute("aria-label", `Stores: ${GOOD_KEYS.map((good) => loadsText(good, loadsOf(stage.store, good))).join(", ")}`);
    if (this.panel.hidden) return;
    const all = works(stage);
    const sources = GOOD_KEYS.map((good) => stage.colonies.filter((c) => sourceAt(stage.galaxy, c.star, c.planet).goods.includes(good)));
    const key = JSON.stringify([all, sources.map((s) => s.length), GOOD_KEYS.map((good) => loadsOf(stage.store, good)), stage.empires.map((e) => withYou(e).route).map((r) => r && [r.sends, freighters(r), r.mine, r.theirs])]);
    if (key !== this.key) {
      this.key = key;
      this.build(stage, all, sources);
    }
    // The load being made, as it grows.
    this.fills?.forEach(({ good, fill }) => (fill.style.width = `${(100 * stage.store[good]) / STORE_MOST}%`));
    this.legs?.forEach(({ route, fill }) => (fill.style.width = `${100 * route.t}%`));
  }

  /** @param {SpaceStage} stage @param {import("../core/stages/space-works.js").Work[]} all @param {import("../core/stages/space.js").ColonySite[][]} sources */
  build(stage, all, sources) {
    const head = el("header");
    head.append(el("h2", undefined, "Stores"), button("Close", () => this.toggle(false)));
    const list = el("div", "ss-goods");
    this.fills = GOOD_KEYS.map((good, k) => {
      const row = el("div", "ss-good");
      const track = el("span", "sh-track");
      const fill = el("i");
      track.append(fill);
      const names = sources[k].map((c) => stage.planetOf(c.star, c.planet)?.name ?? "");
      const from = names.length ? `Made on ${names.slice(0, 2).join(" and ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}` : `Nobody makes it for you yet: found ${GOODS[good].source}, or trade for it`;
      const text = el("div");
      text.append(el("strong", undefined, GOODS[good].label), el("span", "ss-of", `${loadsOf(stage.store, good)} of ${STORE_MOST}`), track, el("small", undefined, from));
      row.append(goodIcon(good), text);
      list.append(row);
      return { good, fill };
    });
    const trade = this.routes(stage);
    const uses = el("div", "ss-works");
    for (const w of all) {
      const row = el("div", "ss-work");
      const text = el("div");
      text.append(el("strong", undefined, w.label));
      if (w.most) {
        const pips = el("span", "ss-pips");
        pips.setAttribute("role", "img");
        pips.setAttribute("aria-label", `${w.steps} of ${w.most} steps`);
        for (let k = 0; k < w.most; k++) pips.append(el("i", k < w.steps ? "on" : undefined));
        text.append(pips);
      }
      text.append(el("small", undefined, w.hint));
      const row2 = el("div", "ss-do");
      const go = button("", () => {
        work(stage, w.key);
        this.update(stage);
      }, "primary ss-go");
      go.append(goodIcon(w.good), String(w.loads));
      go.setAttribute("aria-label", `${w.label}, for ${loadsText(w.good, w.loads)}`);
      go.disabled = w.why !== "";
      row2.append(go);
      if (w.undo) {
        const off = button("Take off", () => {
          undoWork(stage, /** @type {"plating" | "guns"} */ (w.key));
          this.update(stage);
        });
        off.title = "Two of the three loads come back";
        row2.append(off);
      }
      // The line is there even when nothing stands in the way, so no button moves under the pointer.
      row.append(text, row2, el("small", "ss-why", w.why));
      uses.append(row);
    }
    const jump = el("p", "ss-note", "A jump longer than your ship can make burns antimatter by itself: one load for every 20 light years more, three at most.");
    this.panel.replaceChildren(head, list, ...trade, uses, jump);
  }

  /** The trade routes, each with how far its freighters have come. @param {SpaceStage} stage */
  routes(stage) {
    /** @type {{ route: import("../core/space/pacts.js").Route, fill: HTMLElement }[]} */
    this.legs = [];
    const out = [];
    for (const e of stage.empires) {
      const r = withYou(e).route;
      if (!r) continue;
      const row = el("div", "ss-route");
      const head = el("div", "ss-swap");
      const dot = el("span", "empire-dot");
      dot.style.background = `hsl(${e.hue} 80% 62%)`;
      head.append(dot, el("strong", undefined, e.name), goodIcon(r.sends), "for", goodIcon(r.brings));
      head.setAttribute("aria-label", `Route with the ${e.name}: your ${GOODS[r.sends].label.toLowerCase()} for their ${GOODS[r.brings].label.toLowerCase()}`);
      const track = el("span", "sh-track");
      const fill = el("i");
      track.append(fill);
      const end = button("End", () => {
        closeRoute(stage, e, "ended");
        this.update(stage);
      });
      end.title = "Call the freighters home. What is under way comes back";
      row.append(head, end, track, el("small", undefined, `${freighters(r)}. ${Math.round(starDistance(stage.galaxy, r.mine.star, r.theirs.star))} light years, ${Math.round(r.seconds)} s a leg`));
      this.legs.push({ route: r, fill });
      out.push(row);
    }
    if (!out.length) return [];
    const box = el("div", "ss-routes");
    box.append(el("h3", undefined, "Trade routes"), ...out);
    return [box];
  }
}
