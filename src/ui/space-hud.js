// @ts-check
// The ship's dashboard: the world below (map, climate dial, food web), the tools, the hold and the ship's
// state, with news as it happens. Plain DOM; it reads the stage and calls back for actions.

import { WORLD_TYPES } from "../core/space/system.js";
import { LINK } from "../core/space/biota.js";
import { dialAt, levelOf, nativeClimate, temperatureOf, wants } from "../core/space/terraform.js";
import { calling, canSpeak, sameVisit } from "../core/stages/space-contact.js";
import { LOW, TOOLS } from "../core/stages/space-tools.js";
import { latLonOf } from "../core/world.js";
import { PACTS } from "../core/space/pacts.js";
import { withYou } from "../core/space/ties.js";
import { standing } from "./empire-card.js";
import { SpaceSide } from "./space-side.js";
import { SpaceStores } from "./space-stores.js";

/** @typedef {import("../core/stages/space.js").SpaceStage} SpaceStage */

/** The key that picks each tool. */
export const TOOL_KEYS = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({ warm: "z", cool: "x", thicken: "c", thin: "v", flood: "b", drain: "n", take: "f", set: "g", settle: "t", guns: "4", laser: "r", bomb: "y", missiles: "j", asteroid: "p", raise: "i", lower: "k", level: "l", volcano: "o", canyon: "9", buster: "0" }));
const GROUPS = /** @type {const} */ ([["climate", "Climate"], ["land", "Land"], ["life", "Life"], ["colony", "Colony"], ["weapon", "Weapons"]]);
/** A picture for each tool, and for sound: strokes in a 24 by 24 box. */
const ICONS = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  warm: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 1.5v2.5M12 20v2.5M1.5 12h2.5M20 12h2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8",
  cool: "M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 3.8l3 2.6l3-2.6M9 20.2l3-2.6l3 2.6",
  thicken: "M7 15h10a3.6 3.6 0 0 0 .3-7.2A5.4 5.4 0 0 0 7 7.4A3.9 3.9 0 0 0 7 15M12 22v-5M9.5 19l2.5-2.5l2.5 2.5",
  thin: "M7 13h10a3.6 3.6 0 0 0 .3-7.2A5.4 5.4 0 0 0 7 5.4A3.9 3.9 0 0 0 7 13M8 18h8",
  flood: "M12 2.5c3.5 4.4 5.4 7.2 5.4 9.6a5.4 5.4 0 0 1-10.8 0c0-2.4 1.900-5.200 5.400-9.600M2.500 21.500c2-1.600 3.500-1.600 5 0c1.500 1.600 3 1.600 4.500 0c1.500-1.600 3-1.600 4.500 0c1.500 1.600 3 1.600 5 0",
  drain: "M12 3c3.200 4 4.900 6.600 4.900 8.800a4.900 4.900 0 0 1-9.800 0c0-2.200 1.700-4.800 4.900-8.800M3 21L21 5",
  take: "M7 4h10M9 4L5 20h14L15 4M12 17V9M9.500 11.500L12 9l2.500 2.500",
  set: "M7 4h10M9 4L5 20h14L15 4M12 8v8M9.500 13.500L12 16l2.500-2.500",
  settle: "M4 20h16M6 20v-6a6 6 0 0 1 12 0v6M12 8V3M12 3l4 1.500L12 6M10 20v-4h4v4",
  raise: "M2 20h20M4 20c3-1 4-8 8-8s5 7 8 8M12 9V2M9 5l3-3l3 3",
  lower: "M2 11h4c2 0 3 9 6 9s4-9 6-9h4M12 2v11M9 10l3 3l3-3",
  level: "M2 17h20M12 3v9M4 13l3-3M20 13l-3-3M4 9v4h4M20 9v4h-4",
  volcano: "M2 21L9 10h6l7 11zM9 10l1.500 3l1.500-2l1.500 2l1.500-3M12 7V2M8 6L6 3M16 6l2-3",
  canyon: "M2 6h5l2 5l-1 4l2 5M22 6h-5l-2 4l1 5l-3 5M4 11h3M17 11h3",
  buster: "M12 3a9 9 0 1 0 9 9M12 3l-1.500 5l3 2l-2 3l3 1l5-1.500M16 3h.1M20 5h.1M18 8h.1",
  missiles: "M4 20l3-3M7 13l4 4L20 8c1-2 1-4 1-5c-1 0-3 0-5 1zM7 13l-3 0M11 17v3",
  asteroid: "M9 11a5.500 5.500 0 1 0 0 11a5.500 5.500 0 1 0 0-11M13 10l7-7M15 13l6-6M10 8l5-5M8 16h.1M11 18h.1",
  guns: "M3 9h9l2 2h7M3 15h9l2-2h7M3 7v10M17 8v1.500M17 14.500v1.500",
  laser: "M3 21L17 7M14 4l6 6M19.500 2.500v3M22 5h-3",
  sound: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11",
  silent: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5",
  bomb: "M10.500 9a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13M15 10.500l2.500-2.500M17.500 8c0-3 3-2 3-5",
}));

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
/** @param {string} key */
function icon(key) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", ICONS[key]);
  svg.append(p);
  return svg;
}

const DIAL = 124;
const MAP_W = 220;
const MAP_H = 110;
const ROLES = /** @type {const} */ ([["plant", "Plants"], ["grazer", "Plant eaters"], ["hunter", "Hunters"]]);

/**
 * @typedef {object} SpaceHudHandlers
 * @property {(tool: string) => void} pick
 * @property {(id: string) => void} choose a kind in the hold
 * @property {() => void} yard open the ship editor
 * @property {(dir: [number, number]) => void} goTo a place on the map: longitude, latitude in degrees
 * @property {() => void} takeCity
 * @property {(breaks: boolean) => void} decide whether to break a promise
 * @property {() => void} menu
 * @property {() => void} sound turn it on or off
 * @property {(empire: number) => void} speak
 * @property {(star: number) => void} showStar on the galaxy map
 */

export class SpaceHud {
  /** @param {HTMLElement} root @param {SpaceHudHandlers} handlers */
  constructor(root, handlers) {
    this.root = root;
    this.handlers = handlers;
    root.replaceChildren();
    this.toasts = el("div", "sh-toasts");
    this.toasts.setAttribute("role", "status");
    this.prompt = el("div", "sh-prompt panel");
    this.prompt.hidden = true;
    this.bar = el("div", "sh-bar");
    /** Somebody who can be spoken with. */
    this.call = /** @type {HTMLButtonElement} */ (el("button", "sh-call"));
    this.call.type = "button";
    this.call.hidden = true;
    this.callKey = "";
    this.call.addEventListener("click", () => {
      this.call.blur();
      handlers.speak(this.caller);
    });
    this.caller = 0;
    root.append(this.call, this.prompt, this.bar);
    this.side = new SpaceSide(root, this.toasts, { show: (star) => handlers.showStar(star) });

    // The world.
    this.world = el("section", "sh-world panel");
    this.name = el("h2");
    this.sub = el("p", "sh-sub");
    this.map = /** @type {HTMLCanvasElement} */ (el("canvas", "sh-map"));
    this.map.setAttribute("aria-label", "Map of the world below");
    this.dial = /** @type {HTMLCanvasElement} */ (el("canvas", "sh-dial"));
    this.dial.setAttribute("role", "img");
    this.facts = el("p", "sh-facts");
    this.web = el("div", "sh-web");
    /** @type {Record<string, { row: HTMLElement, fill: HTMLElement, names: HTMLElement }>} */
    this.rows = {};
    for (const [role, label] of ROLES) {
      const row = el("div", "sh-role");
      const fill = el("i");
      const track = el("span", "sh-track");
      const mark = el("b");
      mark.style.left = `${LINK[role] * 100}%`;
      track.append(fill, mark);
      const names = el("small");
      row.append(el("span", "sh-label", label), track, names);
      this.web.append(row);
      this.rows[role] = { row, fill, names };
    }
    const head = el("header");
    head.append(this.name, this.sub);
    const right = el("div", "sh-life");
    right.append(this.facts, this.web);
    const body = el("div", "sh-cols");
    body.append(this.map, this.dial, right);
    this.world.append(head, body);
    this.map.addEventListener("click", (e) => {
      const r = this.map.getBoundingClientRect();
      handlers.goTo([((e.clientX - r.left) / r.width) * 360 - 180, 90 - ((e.clientY - r.top) / r.height) * 180]);
    });

    // The tools.
    this.tools = el("section", "sh-tools panel");
    /** @type {Record<string, HTMLButtonElement>} */
    this.buttons = {};
    const groups = el("div", "sh-groups");
    for (const [group, label] of GROUPS) {
      const set = el("fieldset");
      set.append(el("legend", undefined, label));
      for (const t of TOOLS.filter((k) => k.group === group)) {
        const b = /** @type {HTMLButtonElement} */ (el("button", "sh-tool"));
        b.type = "button";
        b.title = `${t.label}: ${t.hint}`;
        b.setAttribute("aria-label", t.label);
        b.append(icon(t.key), el("kbd", undefined, TOOL_KEYS[t.key].toUpperCase()));
        b.addEventListener("click", () => handlers.pick(t.key));
        this.buttons[t.key] = b;
        set.append(b);
      }
      groups.append(set);
    }
    this.hint = el("p", "sh-hint");
    this.hold = el("div", "sh-hold");
    this.tools.append(groups, this.hint, this.hold);

    // The ship.
    this.shipBox = el("section", "sh-ship panel");
    this.design = /** @type {HTMLButtonElement} */ (el("button", "sh-design"));
    this.design.type = "button";
    this.shipName = el("strong");
    this.design.append(this.shipName, el("span", undefined, "Edit"));
    this.design.addEventListener("click", () => {
      this.design.blur();
      handlers.yard();
    });
    this.hull = this.meter("Hull", "hull");
    this.energy = this.meter("Energy", "energy");
    this.where = el("p", "sh-where");
    const menu = /** @type {HTMLButtonElement} */ (el("button", "sh-menu", "Menu and scenes"));
    menu.type = "button";
    menu.title = "The game menu: jump to another scene or stage, sound, help";
    menu.addEventListener("click", () => {
      menu.blur();
      handlers.menu();
    });
    this.shipBox.append(this.design, this.hull.row, this.energy.row, this.where);
    this.stores = new SpaceStores(root, this.shipBox);
    this.sound = /** @type {HTMLButtonElement} */ (el("button", "sh-sound"));
    this.sound.type = "button";
    this.sound.addEventListener("click", () => {
      this.sound.blur();
      handlers.sound();
    });
    const foot = el("div", "sh-foot");
    foot.append(menu, this.sound);
    this.shipBox.append(foot);

    this.bar.append(this.world, this.tools, this.shipBox);
    this.holdKey = "";
    this.promptKey = "";
    this.slow = 0;
  }

  /** @param {string} label @param {string} kind */
  meter(label, kind) {
    const row = el("div", `sh-meter sh-${kind}`);
    const track = el("span", "sh-track");
    const fill = el("i");
    const text = el("small");
    track.append(fill);
    row.append(el("span", "sh-label", label), track, text);
    return { row, fill, text };
  }

  /** @param {boolean} shown */
  show(shown) {
    this.root.hidden = !shown;
  }

  /**
   * News, a line at a time.
   * @param {string} text
   * @param {"" | "good" | "bad"} [mood]
   */
  say(text, mood = "") {
    // The same news twice running only refreshes it.
    const last = /** @type {HTMLElement | null} */ (this.toasts.lastElementChild);
    if (last && last.textContent === text) last.remove();
    const t = el("p", mood, text);
    this.toasts.append(t);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.classList.add("gone"), mood === "bad" ? 7000 : 4600);
    setTimeout(() => t.remove(), mood === "bad" ? 7600 : 5200);
  }

  /** Whoever can be spoken with now, and whether they are waiting for an answer. @param {SpaceStage} stage */
  offerCall(stage) {
    const id = calling(stage) || stage.rivalAt(stage.ship.star);
    const e = id && canSpeak(stage, id).ok ? stage.empireOf(id) : null;
    this.caller = e?.id ?? 0;
    const rings = !!e && !sameVisit(stage, e);
    const key = e ? `${e.id}|${rings}` : "";
    if (key === this.callKey) return;
    this.callKey = key;
    this.call.hidden = !e;
    if (!e) return;
    const dot = el("span", "empire-dot");
    dot.style.background = `hsl(${e.hue} 80% 62%)`;
    this.call.classList.toggle("rings", rings);
    this.call.replaceChildren(dot, rings ? `The ${e.name} are calling` : `Speak with the ${e.name}`, el("kbd", undefined, "H"));
  }

  /**
   * @param {SpaceStage} stage
   * @param {object} view
   * @param {boolean} view.piloting whether the ship is being flown over a world
   * @param {boolean} view.muted
   * @param {CanvasImageSource | null} view.picture the world's surface unrolled
   * @param {number} view.dt
   * @param {(owner: number) => number} view.hueOf
   */
  update(stage, { piloting, muted, picture, dt, hueOf }) {
    const { ship, stats, input } = stage;
    this.world.hidden = this.tools.hidden = !piloting;
    this.offerCall(stage);
    this.side.update(stage, dt);
    this.ask(stage, piloting);
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.1;
    this.stores.update(stage);
    // Never silent without saying so: M is beside the tools' own keys, and is remembered.
    if (this.sound.dataset.off !== String(muted)) {
      if (this.sound.dataset.off) this.say(muted ? "Sound is off: M turns it on again" : "Sound is on");
      this.sound.dataset.off = String(muted);
      this.sound.replaceChildren(icon(muted ? "silent" : "sound"));
      this.sound.setAttribute("aria-label", muted ? "Sound is off" : "Sound is on");
      this.sound.title = muted ? "Turn the music and sound on (M)" : "Turn the music and sound off (M)";
    }
    // The ship.
    if (this.shipName.textContent !== ship.design.name) this.shipName.textContent = ship.design.name;
    this.design.title = stage.atOwnCity ? "Rebuild the ship in the yard" : "Look at the ship in the yard; it can only be rebuilt at a city of yours";
    this.hull.fill.style.width = `${(100 * ship.hull) / stats.hull}%`;
    this.hull.text.textContent = `${Math.ceil(Math.max(0, ship.hull))}`;
    this.energy.fill.style.width = `${(100 * ship.energy) / stats.energy}%`;
    this.energy.text.textContent = `${Math.floor(ship.energy)}`;
    const p = ship.world >= 0 ? stage.planetOf(ship.star, ship.world) : null;
    this.where.textContent = stage.trip
      ? stage.trip.kind === "jump" ? "Between stars" : "Crossing the system"
      : piloting ? `${Math.round(ship.height)} up${ship.height > LOW ? "" : " · low enough to lift"}` : p ? (WORLD_TYPES[p.type].rocky ? `In orbit of ${p.name}` : `Skimming ${p.name}`) : "In open space";
    const scene = stage.scene;
    if (!piloting || !scene) return;
    // The world.
    const s = scene.state;
    const planet = scene.planet;
    const c = s.climate;
    const level = levelOf(planet, c);
    const kelvin = temperatureOf(planet, c);
    const owner = stage.empireOf(s.cities.find((q) => q.owner > 0 && q.fallen < 2)?.owner ?? 0);
    const mine = s.cities.some((q) => q.owner === 0 && q.fallen < 2);
    this.name.textContent = planet.name;
    this.sub.textContent = `T${level}` + (mine ? " · yours" : owner ? ` · held by the ${owner.name} (${standing(owner).toLowerCase()})` : " · unclaimed");
    this.sub.dataset.level = String(level);
    const lack = level < 3 ? wants(planet, c) : [];
    this.facts.textContent = `${Math.round(kelvin - 273)}°C · air ${c.air.toFixed(2)} · water ${Math.round(c.water * 100)}%` + (lack.length ? ` · ${lack[0]}` : "");
    for (const [role] of ROLES) {
      const lines = s.lines.filter((l) => l.species.role === role);
      const sum = Math.min(1, lines.reduce((a, l) => a + l.pop, 0));
      const r = this.rows[role];
      r.fill.style.width = `${sum * 100}%`;
      r.row.classList.toggle("holds", sum >= LINK[role]);
      r.names.textContent = lines.length ? lines.map((l) => l.species.name).slice(0, 2).join(", ") + (lines.length > 2 ? ` +${lines.length - 2}` : "") : "none";
    }
    this.drawDial(planet, c, kelvin, s.links, level);
    this.drawMap(stage, picture, hueOf);
    // The tools.
    for (const t of TOOLS) {
      const b = this.buttons[t.key];
      b.setAttribute("aria-pressed", String(input.tool === t.key));
      const lacks = stage.lacks(t.key);
      if (b.dataset.lacks === lacks) continue;
      // What the ship has no fitting for stays in its place, dimmed, and says what would do it.
      b.dataset.lacks = lacks;
      b.classList.toggle("sh-lacks", lacks !== "");
      b.title = lacks ? `${t.label}. ${lacks}` : `${t.label}: ${t.hint}`;
      b.setAttribute("aria-label", lacks ? `${t.label}, not on this ship` : t.label);
    }
    const tool = TOOLS.find((t) => t.key === input.tool);
    this.hint.textContent = stage.blocked || (tool ? `${tool.label}. ${tool.hint}` : "Pick a tool, then hold the mouse on the ground to use it.");
    this.hint.classList.toggle("bad", stage.blocked !== "");
    const cargo = ship.cargo.map((k) => `${k.species.id}:${k.count}`).join("|") + `/${input.chosen}/${stats.hold}/${stage.ships}/${stage.nextShip > 0 ? Math.ceil(stage.nextShip) : 0}/${stage.rush > 0}`;
    if (cargo !== this.holdKey) {
      this.holdKey = cargo;
      this.hold.replaceChildren();
      const yard = el("span", "sh-yard", `Colony ships ${stage.ships}` + (stage.nextShip > 0 ? `, next ${Math.ceil(stage.nextShip)} s` : "") + (stage.rush > 0 ? ", hurrying" : ""));
      const label = el("span", "sh-label", `Hold ${ship.cargo.length}/${stats.hold}`);
      this.hold.append(label);
      ship.cargo.forEach((k, i) => {
        const chosen = input.chosen ? input.chosen === k.species.id : i === 0;
        const b = /** @type {HTMLButtonElement} */ (el("button", `sh-chip sh-${k.species.role}`));
        b.type = "button";
        b.setAttribute("aria-pressed", String(chosen));
        b.title = `${k.species.name}: ${{ plant: "plant", grazer: "eats plants", hunter: "eats animals" }[k.species.role]}, at home at ${Math.round(k.species.ideal - 273)}°C`;
        b.append(k.species.name, el("b", undefined, String(k.count)));
        b.addEventListener("click", () => this.handlers.choose(k.species.id));
        this.hold.append(b);
      });
      if (!ship.cargo.length) this.hold.append(el("small", undefined, "empty"));
      this.hold.append(yard);
    }
  }

  /** A promise about to be broken, or a fallen city's fate. @param {SpaceStage} stage @param {boolean} piloting */
  ask(stage, piloting) {
    const sworn = stage.asking ? stage.empireOf(stage.asking.empire) : null;
    const city = piloting && !sworn ? stage.scene?.state.cities.find((c) => c.fallen === 1 && c.owner > 0) : null;
    const key = sworn ? `${sworn.id}!${stage.asking?.what}` : city ? city.name : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.hidden = !sworn && !city;
    this.prompt.classList.toggle("sh-oath", !!sworn);
    this.prompt.replaceChildren();
    if (sworn) {
      const settles = stage.asking?.what === "settle";
      const all = withYou(sworn).pacts.map((p) => PACTS[p.kind].label.toLowerCase()).join(", ");
      const row = el("div", "sh-choice");
      const button = (/** @type {string} */ text, /** @type {boolean} */ breaks, /** @type {string} */ cls) => {
        const b = /** @type {HTMLButtonElement} */ (el("button", cls, text));
        b.type = "button";
        b.addEventListener("click", () => {
          b.blur();
          this.handlers.decide(breaks);
        });
        row.append(b);
      };
      button(settles ? "Settle elsewhere" : "Hold fire", false, "primary");
      button("Break your word", true, "sh-breaks");
      this.prompt.append(el("p", undefined, settles ? `You promised the ${sworn.name} not to settle here.` : `You gave the ${sworn.name} your word: ${all}.`), el("p", "sh-warns", "Break it, and every pact with them is over. They will hold it against you, and so will all who hear of it."), row);
      return;
    }
    if (!city) return;
    this.prompt.append(el("p", undefined, `${city.name} has given in. Take it, or keep firing and burn it down.`));
    const b = /** @type {HTMLButtonElement} */ (el("button", "primary", "Take the city"));
    b.type = "button";
    b.addEventListener("click", () => this.handlers.takeCity());
    this.prompt.append(b);
  }

  /** @param {HTMLCanvasElement} canvas @param {number} w @param {number} h */
  context(canvas, w, h) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== w * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }

  /**
   * Cold to hot across, thin to thick air upward: the centre is where life thrives, each ring out harder. A
   * hollow dot marks where the world drifts back to with nothing living to hold it.
   * @param {import("../core/space/system.js").Planet} planet
   * @param {import("../core/space/terraform.js").Climate} c
   * @param {number} kelvin
   * @param {number} links
   * @param {number} level
   */
  drawDial(planet, c, kelvin, links, level) {
    const ctx = this.context(this.dial, DIAL, DIAL);
    const mid = DIAL / 2;
    const ring = 14.5;
    const rings = /** @type {const} */ ([[3, "#a34a35"], [2, "#c79a3a"], [1, "#5fae62"]]);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.arc(mid, mid, mid - 3, 0, 7);
    ctx.fill();
    for (const [r, colour] of rings) {
      // A ring a food web holds shows solid; the rest are only outlined.
      ctx.globalAlpha = 4 - r <= Math.min(links, level) ? 0.95 : 0.34;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(mid, mid, r * ring, 0, 7);
      if (r > 1) ctx.arc(mid, mid, (r - 1) * ring + 1.5, 7, 0, true);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = "600 9px system-ui, sans-serif";
    ctx.fillStyle = "rgba(230,236,240,0.8)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("THICK", mid, 9);
    ctx.fillText("THIN", mid, DIAL - 9);
    ctx.save();
    ctx.translate(9, mid);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("COLD", 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(DIAL - 9, mid);
    ctx.rotate(Math.PI / 2);
    ctx.fillText("HOT", 0, 0);
    ctx.restore();
    const at = (/** @type {number} */ k, /** @type {number} */ air) => {
      const d = dialAt(k, air);
      const most = 3.35;
      const f = d.r > most ? most / d.r : 1;
      return [mid + d.x * f * ring, mid - d.y * f * ring];
    };
    const n = nativeClimate(planet);
    const [nx, ny] = at(temperatureOf(planet, n), n.air);
    const [x, y] = at(kelvin, c.air);
    if (Math.hypot(x - nx, y - ny) > 5) {
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(nx, ny, 3, 0, 7);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#10161c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 7);
    ctx.fill();
    ctx.stroke();
    this.dial.setAttribute("aria-label", `Climate: ${Math.round(kelvin - 273)} degrees, air ${c.air.toFixed(2)}, livability ${level} of 3`);
  }

  /** @param {SpaceStage} stage @param {CanvasImageSource | null} picture @param {(owner: number) => number} hueOf */
  drawMap(stage, picture, hueOf) {
    const scene = stage.scene;
    if (!scene) return;
    const ctx = this.context(this.map, MAP_W, MAP_H);
    if (picture) ctx.drawImage(picture, 0, 0, MAP_W, MAP_H);
    const at = (/** @type {ArrayLike<number>} */ d) => {
      const { lat, lon } = latLonOf(d[0], d[1], d[2]);
      return [((lon + 180) / 360) * MAP_W, ((90 - lat) / 180) * MAP_H];
    };
    for (const h of scene.herds) {
      const [x, y] = at(h.centre);
      ctx.fillStyle = h.species.role === "hunter" ? "#ff8d78" : "#ffe08a";
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    for (const c of scene.state.cities) {
      if (!c.dir) continue;
      const [x, y] = at(c.dir);
      ctx.fillStyle = c.fallen === 2 ? "#444" : `hsl(${hueOf(c.owner)} 85% 62%)`;
      ctx.strokeStyle = "#0b0f13";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(x - 3, y - 3, 6, 6);
      ctx.fill();
      ctx.stroke();
    }
    if (scene.freight) {
      const [x, y] = at(scene.freight.dir);
      ctx.fillStyle = "#ffe08a";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 7);
      ctx.fill();
    }
    for (const c of scene.craft) {
      const [x, y] = at(c.dir);
      ctx.fillStyle = "#ff4a3d";
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, 7);
      ctx.fill();
    }
    const [x, y] = at(stage.ship.dir);
    const f = stage.ship.heading;
    const d = stage.ship.dir;
    const [ax, ay] = at([d[0] + f[0] * 0.03, d[1] + f[1] * 0.03, d[2] + f[2] * 0.03]);
    const a = Math.atan2(ay - y, Math.abs(ax - x) > MAP_W / 2 ? 0 : ax - x);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#0b0f13";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, 4.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
