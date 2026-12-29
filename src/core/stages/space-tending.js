// @ts-check
// How the other empires tend their worlds in the Space stage: each takes one at a time and slowly makes it better,
// with the goods it has, and brings life there from its other worlds. What it cannot find it wants from somebody
// else: that is where every request comes from (space-asks.js), and much of what they do among themselves
// (space-among.js). Numbers and climate are in src/core/space/tending.js. Nothing here looks at where the player
// is, or draws a random number.

import { founding, links, speciesOf } from "../space/biota.js";
import { forEachStarNear, starDistance } from "../space/galaxy.js";
import { GOOD_KEYS, loadsOf, makes } from "../space/goods.js";
import { systemOf } from "../space/system.js";
import { levelOf, nativeClimate, temperatureOf } from "../space/terraform.js";
import { aimOf, behind, bestOf, push, takes, TENDING } from "../space/tending.js";
import { called, withYou } from "../space/ties.js";
import { news } from "./space-news.js";

/** @typedef {import("./space.js").SpaceStage} SpaceStage */
/** @typedef {import("./space.js").WorldState} WorldState */
/** @typedef {import("../space/empires.js").Empire} Empire */
/** @typedef {import("../space/ties.js").Party} Party */
/** @typedef {import("../space/biota.js").Role} Role */
/** @typedef {import("../space/tending.js").Work} Work */

/** Individuals brought at once, as many as the player hands over. */
const HANDFUL = 4;
/** Seconds they get to take hold, and seconds under way: some time to gather them, and more for each light year. */
const TAKES_HOLD = 150;
const GATHERS = 25;
const PER_LY = 0.5;
/** How well a living thing must be sure to do before they look no further for a better one (`takes`). */
const SURELY = 1.6;
/** Seconds between two times they think about it. */
const THINKS = 2;
const ROLES = /** @type {const} */ (["plant", "grazer", "hunter"]);

/** @param {{ star: number, world: number }} w */
const keyOf = (w) => `${w.star}:${w.world}`;

/** An empire's own work for a while. @param {SpaceStage} stage @param {Empire} e @param {number} dt seconds */
export function tend(stage, e, dt) {
  const w = e.work;
  if (!w) {
    e.rest -= dt;
    if (e.rest <= 0) begin(stage, e);
    return;
  }
  if (!e.worlds.some((o) => o.star === w.star && o.world === w.world)) return leave(e);
  const s = stage.worldAt(w.star, w.world);
  refuel(stage, e, w, s);
  push(s.climate, w, dt);
  if (Math.floor(stage.time / THINKS) !== Math.floor((stage.time - dt) / THINKS)) consider(stage, e, w, s);
}

/** Loads go into the work as they are needed, but for what is kept back. @param {SpaceStage} stage @param {Empire} e @param {Work} w @param {WorldState} s */
function refuel(stage, e, w, s) {
  const c = s.climate;
  // Even a climate that is where it should be must be held there until something living does it.
  const wants = { antimatter: Math.abs(w.heat) > 3 || Math.abs(c.heat - w.heat) > 3, heavy: true };
  for (const good of GOOD_KEYS) {
    if (w.fuel[good] > 0 || !wants[good]) continue;
    const kept = makes(stage.galaxy, e.worlds, good) ? TENDING.spare : TENDING.keep;
    if (loadsOf(e.store, good) <= kept) continue;
    e.store[good]--;
    w.fuel[good] = TENDING.lasts;
  }
}

/** Take the world in hand that is most worth it. @param {SpaceStage} stage @param {Empire} e */
function begin(stage, e) {
  /** @type {{ at: { star: number, world: number }, aim: { heat: number, level: number } } | null} */
  let best = null;
  let most = -Infinity;
  for (const at of e.worlds) {
    if (e.left.includes(keyOf(at))) continue;
    const p = stage.planetOf(at.star, at.world);
    const aim = p && aimOf(p);
    if (!p || !aim) continue;
    const s = stage.worlds.get(keyOf(at));
    const level = s?.touched ? levelOf(p, s.climate) : levelOf(p, nativeClimate(p));
    const held = s?.touched ? links(s.lines) >= level : p.life;
    if (level >= aim.level && held) continue;
    // Home before all else; then what gains most for the least heat, and what lies nearest.
    const worth = (at === e.worlds[0] ? 100 : 0) + 3 * aim.level + 2 * (aim.level - level) - Math.abs(aim.heat) / 25 - starDistance(stage.galaxy, at.star, e.home.star) / 60;
    if (worth > most) [best, most] = [{ at, aim }, worth];
  }
  if (!best) {
    e.rest = TENDING.idle;
    // What was given up may be tried again, now that there is nothing else to do.
    e.left = [];
    return;
  }
  e.work = { ...best.at, ...best.aim, until: stage.time + TENDING.patience, held: links(stage.worldAt(best.at.star, best.at.world).lines), fuel: { antimatter: 0, heavy: 0 }, short: "", lacks: "", asked: 0, grow: 0, coming: null, sent: 0, search: { role: "", seen: 0, best: null }, looked: 0 };
  stage.worldAt(best.at.star, best.at.world).touched = true;
}

/** @param {Empire} e */
function leave(e) {
  e.work = null;
  e.rest = TENDING.rest;
}

/** How the work stands, and what is next. @param {SpaceStage} stage @param {Empire} e @param {Work} w @param {WorldState} s */
function consider(stage, e, w, s) {
  const p = /** @type {import("../space/system.js").Planet} */ (stage.planetOf(w.star, w.world));
  const c = s.climate;
  if (w.coming && stage.time >= w.coming.at) settle(stage, w, s, p);
  const n = links(s.lines);
  // It comes on: that is worth some more patience.
  if (n > w.held) {
    w.held = n;
    w.until += TENDING.more;
  }
  if (n >= w.level && levelOf(p, c) >= w.level) {
    leave(e);
    news(stage, e, null, 1, `${called(e, true)} have made ${p.name} livable, and life holds it`);
    return;
  }
  // They wait for whoever has promised to help.
  if (stage.time >= w.until) {
    e.left.push(keyOf(w));
    leave(e);
    news(stage, e, null, 1, `${called(e, true)} have given up on ${p.name}, and it slips back`);
    return;
  }
  const wanted = w.lacks || w.short;
  w.short = behind(c, w);
  if (w.short && (loadsOf(e.store, w.short) > TENDING.keep || w.fuel[w.short] > 0)) w.short = "";
  w.lacks = "";
  look(stage, e, w, s, n);
  if ((w.lacks || w.short) !== wanted) w.asked = stage.time;
}

/** With the climate as it should be, the next living thing it needs is found, or wanted. @param {SpaceStage} stage @param {Empire} e @param {Work} w @param {WorldState} s @param {number} n links of the food web that hold */
function look(stage, e, w, s, n) {
  const c = s.climate;
  if (w.coming || stage.time < w.grow || behind(c, w)) return;
  const role = ROLES[Math.min(n, 2)];
  // What is there already may only need more time.
  const kelvin = temperatureOf(/** @type {import("../space/system.js").Planet} */ (stage.planetOf(w.star, w.world)), c);
  if (s.lines.some((l) => l.species.role === role && takes({ ...l.species, ideal: l.ideal }, s.lines.filter((o) => o !== l), kelvin, c) >= 1)) return;
  // One of its worlds at a time, from home outward: to know what lives on one takes a while.
  const { search } = w;
  if (w.sent) w.lacks = role;
  if (search.role !== role) Object.assign(search, { role, seen: 0, best: null });
  if (search.seen < e.worlds.length && (search.best?.fares ?? 0) < SURELY) {
    const more = lifeOf(stage, e, w, role, search.seen++, 1);
    if (more && more.fares > (search.best?.fares ?? 0)) search.best = more;
    return;
  }
  if (search.best) {
    send(stage, w, search.best, e.id);
    search.role = "";
    return;
  }
  w.lacks = role;
  // Whoever has been promised it waits for that, and looks no further.
  if (withYou(e).ask?.promised) return;
  if (!w.sent) w.sent = stage.time + TENDING.search;
  else if (stage.time >= w.sent) lookWild(stage, e, w, role);
}

/** A living thing that would do somewhere: whose world it is of, and how surely it would hold on (`takes`). @typedef {{ star: number, world: number, id: string, fares: number }} Found */

/**
 * The living thing among somebody's own that would do best on the world an empire works on, or null.
 * @param {SpaceStage} stage
 * @param {Party & { species?: string }} from its own kind (`species`) is never given away
 * @param {{ star: number, world: number }} at
 * @param {Role} role
 * @param {number} [first] of their worlds to look at, home being 0, and how many
 * @param {number} [count]
 */
export function lifeOf(stage, from, at, role, first = 0, count = 4) {
  const s = stage.worldAt(at.star, at.world);
  const fares = faresAt(stage, s);
  const there = new Set(s.lines.map((l) => l.species.id));
  /** @type {Found | null} */
  let best = null;
  for (const w of from.worlds.slice(first, first + count)) {
    // From home outward, and no further than to something that will surely do.
    if (best && best.fares > SURELY) break;
    if (w.star === at.star && w.world === at.world) continue;
    const state = stage.worlds.get(keyOf(w));
    if (state?.touched) {
      for (const l of state.lines) {
        if (l.species.role !== role || l.pop < 0.1 || there.has(l.species.id) || l.species.id === from.species) continue;
        const f = fares(l.species);
        if (f >= Math.max(1, best?.fares ?? 0)) best = { star: l.species.star, world: l.species.world, id: l.species.id, fares: f };
      }
      continue;
    }
    // An untouched world is as the seed made it, whoever has looked at it.
    const p = stage.planetOf(w.star, w.world);
    const hit = p && bestOf(w.star, p, role, (k) => (there.has(k.id) ? 0 : fares(k)), from.species);
    if (hit && hit.fares >= (best?.fares ?? 0)) best = { star: hit.star, world: hit.world, id: hit.id, fares: hit.fares };
  }
  return best;
}

/** How a species would fare on a world as it is now. @param {SpaceStage} stage @param {WorldState} s @returns {(k: Pick<import("../space/biota.js").Species, "role" | "width" | "ideal">) => number} */
export function faresAt(stage, s) {
  const p = /** @type {import("../space/system.js").Planet} */ (stage.planetOf(s.star, s.world));
  const kelvin = temperatureOf(p, s.climate);
  return (k) => takes(k, s.lines, kelvin, s.climate);
}

/** Living things set out for the world an empire works on. @param {SpaceStage} stage @param {Work} w @param {{ star: number, world: number, id: string }} what @param {number} by whose they were */
export function send(stage, w, what, by) {
  w.coming = { star: what.star, world: what.world, id: what.id, by, at: stage.time + GATHERS + PER_LY * starDistance(stage.galaxy, what.star, w.star) };
  w.lacks = "";
}

/** They have come, and are let go. @param {SpaceStage} stage @param {Work} w @param {WorldState} s @param {import("../space/system.js").Planet} p */
function settle(stage, w, s, p) {
  const { star, world, id, by } = /** @type {NonNullable<Work["coming"]>} */ (w.coming);
  w.coming = null;
  w.grow = stage.time + TAKES_HOLD;
  w.sent = 0;
  const from = stage.planetOf(star, world);
  const species = from && speciesOf(star, from).find((k) => k.id === id);
  if (!species || s.lines.some((l) => l.species.id === id)) return;
  s.lines.push({ species, pop: founding(species.role, HANDFUL), ideal: species.ideal, founders: HANDFUL, by });
  if (species.role === "plant" && !p.life && !s.flora) s.flora = { star, world };
}

/** Their ships look over one wild world after another, the nearest first. @param {SpaceStage} stage @param {Empire} e @param {Work} w @param {Role} role */
function lookWild(stage, e, w, role) {
  const g = stage.galaxy;
  /** @type {[number, number][]} */
  const near = [];
  forEachStarNear(g, g.x[w.star], g.z[w.star], TENDING.ranges, (k) => {
    const d = starDistance(g, k, w.star);
    if (d <= TENDING.ranges && !stage.held.has(k) && !stage.rivalAt(k)) near.push([d, k]);
  });
  near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const wild = near.flatMap(([, star]) => systemOf(g, star).planets.filter((p) => p.life || (role === "plant" && p.type === "cold")).map((p) => ({ star, p })));
  const next = wild[w.looked++];
  if (!next) {
    // Nothing for it out there: it is waited for from others until their patience is at an end.
    w.until = Math.min(w.until, stage.time + 60);
    return;
  }
  const hit = bestOf(next.star, next.p, role, faresAt(stage, stage.worldAt(w.star, w.world)));
  if (hit) send(stage, w, hit, e.id);
}
