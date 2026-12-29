// @ts-check
// The space views' controls: a bar to fly between the planet, its system and the galaxy, and a card on
// the star or world selected (what it is, how warm, whether life could live there, and colonising it in the
// Space stage). Plain DOM; it reads the navigator and the stage and calls back for actions.

import { starClassOf, starDistance, starName } from "../core/space/galaxy.js";
import { GOODS, loadsOf, sourceAt } from "../core/space/goods.js";
import { WORLD_TYPES, moonKey, splitKey, systemOf, worldOf } from "../core/space/system.js";
import { canSpeak } from "../core/stages/space-contact.js";
import { within } from "../core/stages/space-pacts.js";
import { empireCard, empireKey } from "./empire-card.js";
import { goodIcon } from "./good-icon.js";

/** @typedef {import("../render/space/space-camera.js").SpaceNavigator} SpaceNavigator */
/** @typedef {import("../core/stages/space.js").SpaceStage} SpaceStage */

/**
 * @typedef {object} SpacePanelHandlers
 * @property {(level: "planet" | "system" | "galaxy") => void} go
 * @property {(star: number) => void} visit fly into a star's system
 * @property {(planet: number) => void} closeIn fly to a world of the system in view
 * @property {(planet: number) => void} selectWorld
 * @property {(star: number, planet: number) => void} colonise
 * @property {(star: number) => void} jump send the ship to a star
 * @property {(planet: number) => void} approach send the ship to a world of its system
 * @property {(empire: number) => void} speak open a talk with another species
 */

/** @param {number} k kelvin */
const celsius = (k) => `${Math.round(k - 273)}°C`;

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

export class SpacePanel {
  /**
   * @param {HTMLElement} bar the scale bar
   * @param {HTMLElement} card the selection card
   * @param {SpacePanelHandlers} handlers
   */
  constructor(bar, card, handlers) {
    this.bar = bar;
    this.card = card;
    this.handlers = handlers;
    this.signature = "";
    /** @type {Record<string, HTMLButtonElement>} */
    this.levels = {};
    const levels = /** @type {const} */ ([
      ["planet", "Planet", "1"],
      ["system", "System", "2"],
      ["galaxy", "Galaxy", "3"],
    ]);
    for (const [key, label, k] of levels) {
      const b = /** @type {HTMLButtonElement} */ (el("button"));
      b.type = "button";
      b.append(label, " ", el("kbd", undefined, k));
      b.addEventListener("click", () => handlers.go(key));
      this.levels[key] = b;
      bar.append(b);
    }
  }

  /**
   * Bring the bar and card up to date (rebuilt only when what they show changes).
   * @param {SpaceNavigator} nav
   * @param {SpaceStage | null} stage
   */
  update(nav, stage) {
    for (const [key, b] of Object.entries(this.levels)) b.setAttribute("aria-pressed", String(nav.anchor === key));
    const ships = stage ? `${stage.ships}|${Math.ceil(stage.nextShip)}|${stage.colonies.length}|${stage.ship.star}|${stage.ship.world}|${stage.trip ? 1 : 0}|${stage.canJump(Math.max(0, nav.selectedStar)).reason}|${stage.ship.design.name}|${loadsOf(stage.store, "antimatter")}|${stage.rush > 0}` : "";
    const holder = this.holder(nav, stage);
    const signature = `${nav.anchor}|${nav.star}|${nav.selectedStar}|${nav.selectedPlanet}|${ships}|${holder && stage ? `${empireKey(holder, stage)}|${canSpeak(stage, holder.id).reason}` : ""}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.card.replaceChildren();
    this.card.hidden = nav.anchor === "planet";
    if (nav.anchor === "galaxy") this.starCard(nav, stage);
    else if (nav.anchor === "system") {
      if (nav.selectedPlanet >= 0) this.worldCard(nav, stage);
      else this.systemCard(nav, stage);
    }
    if (holder && stage) {
      const card = empireCard(holder, stage);
      const check = canSpeak(stage, holder.id);
      const b = /** @type {HTMLButtonElement} */ (el("button", check.ok ? "primary" : undefined, "Speak with them"));
      b.type = "button";
      b.disabled = !check.ok;
      b.addEventListener("click", () => this.handlers.speak(holder.id));
      const row = el("div", "space-actions");
      row.append(b);
      card.append(row);
      if (!check.ok) card.append(el("p", "space-reason", check.reason));
      this.card.append(card);
    }
    if (stage && nav.anchor !== "planet") {
      const yard = el("p", "space-ships");
      yard.textContent = `Colony ships ready: ${stage.ships}` + (stage.nextShip > 0 ? ` · next in ${Math.ceil(stage.nextShip)} s` : "") + (stage.rush > 0 ? ", hurrying" : "");
      this.card.append(yard);
    }
  }

  /** The empire that holds what the card is about, or null. @param {SpaceNavigator} nav @param {SpaceStage | null} stage */
  holder(nav, stage) {
    if (!stage || nav.anchor === "planet") return null;
    const star = nav.anchor === "galaxy" ? nav.selectedStar : nav.star;
    if (star < 0) return null;
    const world = nav.anchor === "system" ? nav.selectedPlanet : -1;
    return stage.empireOf(world >= 0 ? stage.ownerOf(star, world) : stage.rivalAt(star));
  }

  /**
   * @param {SpaceNavigator} nav
   * @param {SpaceStage | null} stage
   */
  starCard(nav, stage) {
    const s = nav.selectedStar;
    if (s < 0) {
      this.card.append(el("p", "space-hint", "Click a star to see its system; double-click to fly there."));
      return;
    }
    const g = nav.galaxy;
    const system = systemOf(g, s);
    this.card.append(el("h2", undefined, starName(g, s)));
    const home = s === nav.homeStar;
    const sub = `${starClassOf(g, s).label}` + (home ? " · home" : ` · ${starDistance(g, s, nav.homeStar).toFixed(0)} light years from home`);
    this.card.append(el("p", "space-sub", sub));
    this.card.append(this.worldList(nav, stage, s, system, false));
    if (stage) this.card.append(el("p", "space-reach", stage.held.has(s) ? "Held by your lineage" : stage.rivalAt(s) ? `Held by the ${stage.empireOf(stage.rivalAt(s))?.name}` : stage.reachable(s) ? "Within a ship's jump" : "Beyond a ship's jump"));
    const row = el("div", "space-actions");
    if (stage && s !== stage.ship.star) {
      const check = stage.canJump(s);
      const jump = /** @type {HTMLButtonElement} */ (el("button", "primary", check.ok ? `Jump (${Math.ceil(check.cost)} energy)` : "Jump"));
      jump.type = "button";
      jump.disabled = !check.ok;
      jump.addEventListener("click", () => this.handlers.jump(s));
      row.append(jump);
      if (!check.ok) this.card.append(el("p", "space-reason", check.reason));
      else if (check.burn) this.card.append(el("p", "space-reason", `Beyond the ship's own range: burns ${check.burn} antimatter`));
    }
    const go = /** @type {HTMLButtonElement} */ (el("button", stage ? undefined : "primary", stage ? "Look" : "Visit system"));
    go.type = "button";
    go.addEventListener("click", () => this.handlers.visit(s));
    row.append(go);
    this.card.append(row);
  }

  /**
   * @param {SpaceNavigator} nav
   * @param {SpaceStage | null} stage
   */
  systemCard(nav, stage) {
    const system = nav.system;
    this.card.append(el("h2", undefined, system.name));
    this.card.append(el("p", "space-sub", system.star.label));
    this.card.append(this.worldList(nav, stage, nav.star, system, true));
  }

  /**
   * @param {SpaceNavigator} nav
   * @param {SpaceStage | null} stage
   * @param {number} star
   * @param {import("../core/space/system.js").StarSystem} system
   * @param {boolean} pickable
   */
  worldList(nav, stage, star, system, pickable) {
    const list = el("ul", "space-worlds");
    if (!system.planets.length) list.append(el("li", "space-hint", "No worlds"));
    for (const p of system.planets) {
      const li = el("li");
      const held = stage?.isColony(star, p.index) ?? false;
      const home = star === nav.homeStar && p.index === nav.homePlanet;
      const level = stage ? stage.levelAt(star, p.index) : p.habitability;
      const rival = stage?.empireOf(stage.ownerOf(star, p.index));
      const badge = el("span", `space-t t${WORLD_TYPES[p.type].rocky ? level : "g"}`, WORLD_TYPES[p.type].rocky ? `T${level}` : "G");
      const name = el("span", "space-name", p.name);
      // What a colony there would make.
      if (stage) {
        for (const good of sourceAt(stage.galaxy, star, p.index).goods) {
          const mark = goodIcon(good);
          mark.title = `A colony here makes ${GOODS[good].label.toLowerCase()}`;
          name.append(mark);
        }
      }
      li.append(badge, name, el("span", "space-kind", home ? "Home" : held ? "Colony" : rival ? rival.name : (stage?.kindOf(star, p.index) ?? WORLD_TYPES[p.type].label)));
      if (pickable) {
        li.classList.add("pick");
        li.addEventListener("click", () => this.handlers.selectWorld(p.index));
      }
      list.append(li);
    }
    return list;
  }

  /**
   * @param {SpaceNavigator} nav
   * @param {SpaceStage | null} stage
   */
  worldCard(nav, stage) {
    const system = nav.system;
    const p = worldOf(system, nav.selectedPlanet);
    if (!p) return;
    const type = WORLD_TYPES[p.type];
    const home = nav.star === nav.homeStar && p.index === nav.homePlanet;
    const parent = splitKey(p.index);
    const moon = parent.moon >= 0;
    this.card.append(el("h2", undefined, p.name));
    this.card.append(el("p", "space-sub", moon ? `${type.label}, a moon of ${system.planets[parent.planet].name}` : `${stage?.kindOf(nav.star, p.index) ?? type.label} of ${system.name}`));
    const facts = el("dl", "space-facts");
    /** @param {string} k @param {string} v */
    const fact = (k, v) => facts.append(el("dt", undefined, k), el("dd", undefined, v));
    fact("Surface", type.rocky ? celsius(stage ? stage.kelvinAt(nav.star, p.index) : p.temperature) : `${celsius(p.temperature)} cloud tops`);
    fact("Size", `${p.radius.toFixed(1)} × home`);
    if (!moon) fact("Year", `${(p.period / 240).toFixed(1)} × home`);
    const level = stage ? stage.levelAt(nav.star, p.index) : p.habitability;
    fact("Habitability", type.rocky ? `T${level} of 3` : "No ground");
    const rival = stage?.empireOf(stage.ownerOf(nav.star, p.index));
    if (rival) fact("Held by", rival.name);
    const lines = stage?.worlds.get(`${nav.star}:${p.index}`)?.lines ?? [];
    fact("Life", home ? "Your lineage" : p.life ? "Native life" : lines.some((l) => l.founders) ? "Brought here" : "None found");
    if (p.rings) fact("Rings", "Yes");
    if (stage) for (const good of sourceAt(stage.galaxy, nav.star, p.index).goods) fact("A colony makes", GOODS[good].label);
    this.card.append(facts);
    // A planet's moons, each a world to pick and land on.
    if (p.moons.length) {
      const list = el("ul", "space-worlds");
      p.moons.forEach((m, k) => {
        const li = el("li", "pick");
        li.append(el("span", "space-t t" + (m.type === "ice" ? 1 : 0), m.type === "ice" ? "T1" : "T0"), el("span", "space-name", m.name), el("span", "space-kind", "Moon"));
        li.addEventListener("click", () => this.handlers.selectWorld(moonKey(p.index, k)));
        list.append(li);
      });
      this.card.append(el("p", "space-sub", p.moons.length === 1 ? "One moon" : `${p.moons.length} moons`), list);
    }
    const row = el("div", "space-actions");
    const ground = WORLD_TYPES[p.type].land !== null;
    const look = /** @type {HTMLButtonElement} */ (el("button", undefined, home ? "Down to the planet" : ground ? "Land" : "Close in"));
    look.type = "button";
    look.addEventListener("click", () => (home ? this.handlers.go("planet") : this.handlers.closeIn(p.index)));
    row.append(look);
    const here = stage?.ship.star === nav.star;
    if (stage && here && !type.rocky && stage.ship.world !== p.index) {
      const skim = /** @type {HTMLButtonElement} */ (el("button", "primary", "Skim for fuel"));
      skim.type = "button";
      skim.disabled = stage.trip !== null;
      skim.addEventListener("click", () => this.handlers.approach(p.index));
      row.append(skim);
    }
    if (stage && !home && !here) this.card.append(el("p", "space-reason", "Your ship is at another star."));
    else if (stage && !home && type.rocky) {
      const check = stage.canColonise(nav.star, p.index);
      const held = stage.isColony(nav.star, p.index);
      const b = /** @type {HTMLButtonElement} */ (el("button", "primary", held ? "Colony" : "Colonise"));
      b.type = "button";
      b.disabled = !check.ok;
      if (!check.ok && !held) b.title = check.reason;
      b.addEventListener("click", () => this.handlers.colonise(nav.star, p.index));
      row.append(b);
      if (!check.ok && !held) this.card.append(el("p", "space-reason", check.reason));
      const sworn = check.ok ? within(stage, nav.star) : null;
      if (sworn) this.card.append(el("p", "space-reason", `Within the borders you promised the ${sworn.name}`));
    } else if (!stage && !home && type.rocky) {
      this.card.append(el("p", "space-reason", "Colonising other worlds comes with the Space stage."));
    }
    this.card.append(row);
  }
}
