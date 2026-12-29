// @ts-check
// Trade that goes on by itself (docs/design/tribal-stage.md, "Trade"): one tribe's carriers walk to another's hearth and back
// with one good for another, for as long as both like it. What they are given is settled anew each time by what the others
// are short of, so a route is worth most where it is needed and dwindles as the need is met. It has to be walked, so it can
// be robbed: a band lies in wait by the way, or fighters are sent at it, and guards go with it.

import { lapse, sustain } from "../people/deeds.js";
import { goodWord } from "../people/goods.js";
import { TRIBE_GOODS } from "../people/resources.js";
import { PROVISIONS, choose, learn, record, relation, setOut, worthOf } from "./tribal-dealings.js";
import { GROWN, LOADS, face, trot, walk } from "./tribal-folk.js";
import { back } from "./tribal-war.js";

/** @typedef {import("./tribal.js").TribalStage} TribalStage */
/** @typedef {import("./tribal.js").Tribe} Tribe */
/** @typedef {import("./tribal.js").TribeGood} TribeGood */
/** @typedef {import("./tribal-war.js").Party} Party */

/**
 * @typedef {object} Route
 * @property {number} id
 * @property {number} from the tribe whose people walk it
 * @property {number} to
 * @property {TribeGood} give what they take there
 * @property {TribeGood} want and what they bring home
 * @property {number} people how many carry
 * @property {number} guards how many fighters go with them
 * @property {Party | null} party those on the way now
 * @property {number[]} members who went last, by id
 * @property {number} wait seconds until they set out again
 * @property {number} trips swaps made
 * @property {{ gave: number, got: number } | null} last the last of them
 * @property {number} brought loads brought home in all
 * @property {number} robbed loads lost to robbers in all
 * @property {number} dull how often in a row it came to nothing
 * @property {boolean} agreed whether the others have said yes
 * @property {string} held why nobody is on the way, "" when somebody is or soon will be
 * @property {number[][]} path places along the way, [x, y], from the one hearth to the other
 */

/** Loads a carrier takes, and of those it may bring back, how many more. */
export const PACK = 8;
const HOMEWARD = 1.6;
/** Most of one thing that anybody gives for a load of another. */
const DEAREST = 2.5;
/** Carriers and guards on one route at most, and routes a tribe keeps. */
export const MOST_CARRIERS = 5;
export const MOST_GUARDS = 4;
export const MOST_ROUTES = 3;
/** Trust below which nobody trades for long. */
export const TRADES_AT = -20;
/** Seconds of its meals a tribe does not part with at any time, and loads of anything else. */
const MEALS = 70;
const KEEPS = 5;
/** Food each takes for the way: less than others do, for they are fed where they go. */
const SNACK = 1;
/** Trips after which the way is well trodden, and how much faster it is then. */
const TRODDEN = 3;
const FASTER = 1.2;
/** How near those lying in wait let carriers come, metres, and how long they lie there, seconds. */
const SPRINGS = 12;
const LIES = 150;
/** How far from either hearth they lie, so that nobody hears of it in time. */
const LONELY = 34;
/** How far round a fallen carrier robbers reach its load, metres, and how much one takes. */
const REACHES = 18;
const ARMFUL = 14;

/** What a tribe could part with of a good. @param {TribalStage} s @param {Tribe} t @param {TribeGood} good */
export function spareOf(s, t, good) {
  const { k, left } = s.season;
  // Before a lean quarter, enough to come through it, and in it, enough for what is left.
  const { hard, lengths } = s.almanac;
  const ahead = k === 0 ? 0 : k === 1 ? 20 : k === 2 ? lengths[3] - 60 : left - 30;
  const keeps = good === "food" ? ((MEALS + hard * ahead) * t.goods.food) / Math.max(1e-6, s.foodLasts(t)) : KEEPS;
  return Math.max(0, t.goods[good] - keeps);
}

/** How much of one good a tribe gives for a load of another, brought by somebody. @param {TribalStage} s @param {Tribe} t who gives @param {Tribe} by @param {TribeGood} brings @param {TribeGood} takes */
export function priceOf(s, t, by, brings, takes) {
  const kind = 1 + relation(s, t, by) / 250;
  const fair = (t.lore.has("counting") || by.lore.has("counting") ? 0.95 : 1.1) * (by.lore.has("tokens") ? 0.8 : 1) * (s.kept(by, "market") ? 0.9 : 1);
  return Math.min(DEAREST, (worthOf(s, t, brings) * kind) / (worthOf(s, t, takes) * fair));
}

/** What would change hands today, were so many loads brought. @param {TribalStage} s @param {Tribe} t who is brought them @param {Tribe} by @param {TribeGood} brings @param {TribeGood} takes @param {number} n */
export function dealFor(s, t, by, brings, takes, n) {
  const price = priceOf(s, t, by, brings, takes);
  const room = Math.min(n, Math.max(0, t.room - t.goods[brings]));
  const got = Math.min(room * price, spareOf(s, t, takes) * 0.5, n * HOMEWARD);
  return { gave: Math.min(room, got / price), got, price };
}

/** The way between two hearths, as it is walked. @param {TribalStage} s @param {Tribe} t @param {Tribe} o */
function pathOf(s, t, o) {
  const out = new Float64Array(2);
  const path = [[t.x, t.y]];
  let [x, y] = path[0];
  for (let k = 0; k < 160 && Math.hypot(o.x - x, o.y - y) > 9; k++) {
    if (!s.valley.towards(x, y, o.x, o.y, t.lore.has("rafts"), out)) break;
    const d = Math.hypot(out[0] - x, out[1] - y);
    if (d < 0.01) break;
    [x, y] = [out[0], out[1]];
    path.push([x, y]);
  }
  path.push([o.x, o.y]);
  return path;
}

/** Why a tribe cannot open a route, or "". @param {TribalStage} s @param {Tribe} t @param {{ to: number, give: TribeGood, want: TribeGood }} r */
export function routeWhy(s, t, r) {
  const o = s.tribes[r.to];
  if (!o?.alive || o === t) return "There is nobody there";
  if (r.give === r.want) return "Ask for something else in return";
  if (s.routes.some((q) => q.from === t.id && q.to === o.id)) return "Your carriers go there already";
  if (s.routes.filter((q) => q.from === t.id).length >= MOST_ROUTES) return `${MOST_ROUTES} routes are all your people can keep up`;
  if (relation(s, o, t) < TRADES_AT) return "They do not trust you enough";
  if (s.valley.pathLength(t.x, t.y, o.x, o.y, t.lore.has("rafts")) === Infinity) return "There is no way there";
  return "";
}

/** @param {TribalStage} s @param {Tribe} t @param {{ to: number, give: TribeGood, want: TribeGood, people: number, guards?: number }} o @returns {Route | null} */
export function openRoute(s, t, { to, give, want, people, guards = 0 }) {
  if (routeWhy(s, t, { to, give, want })) return null;
  /** @type {Route} */
  const r = {
    id: s.nextRoute++, from: t.id, to, give, want, people: Math.max(1, Math.min(MOST_CARRIERS, people)), guards: Math.max(0, Math.min(MOST_GUARDS, guards)),
    party: null, members: [], wait: 0, trips: 0, last: null, brought: 0, robbed: 0, dull: 0, agreed: false, held: "", path: pathOf(s, t, s.tribes[to]),
  };
  s.routes.push(r);
  return r;
}

/** Nobody walks it any more; those on the way come home. @param {TribalStage} s @param {Route} r @param {string} [why] */
export function endRoute(s, r, why = "") {
  const at = s.routes.indexOf(r);
  if (at < 0) return;
  s.routes.splice(at, 1);
  if (r.party && r.party.phase !== "back") back(r.party);
  if (r.party) s.asks = s.asks.filter((a) => a.party !== r.party?.id);
  const [t, o] = [s.tribes[r.from], s.tribes[r.to]];
  if (!s.routes.some((q) => (q.from === t.id && q.to === o.id) || (q.from === o.id && q.to === t.id))) for (const [a, b] of [[t, o], [o, t]]) lapse(s.mindOf(a, b), "route", `The ${a.name} and the ${b.name} used to trade`);
  s.tell({ type: "routeend", tribe: t.id, other: o.id, what: why, x: t.x, y: t.y });
}

/** The routes, by the second: who sets out, and what comes of it. @param {TribalStage} s @param {number} dt */
export function trade(s, dt) {
  for (const r of [...s.routes]) {
    const [t, o] = [s.tribes[r.from], s.tribes[r.to]];
    if (!t.alive || !o.alive) {
      endRoute(s, r, "gone");
      continue;
    }
    if (r.trips > 0) {
      const text = `The ${t.name} and the ${o.name} trade`;
      sustain(s.mindOf(t, o), "route", 1, text, dt, s.time);
      sustain(s.mindOf(o, t), "route", 1, text, dt, s.time);
    }
    if (r.party) {
      if (s.parties.includes(r.party)) continue;
      // Home again, or none of them came back.
      if (!r.party.home) r.wait = 30;
      else for (const l of r.party.has) if (l.good === r.want) r.brought += l.n;
      r.party = null;
    }
    if ((r.wait -= dt) > 0) continue;
    depart(s, r, t);
    if (!r.party) r.wait = 4;
  }
}

/** They set out, if there is something to take and somebody to take it. @param {TribalStage} s @param {Route} r @param {Tribe} t */
function depart(s, r, t) {
  r.held = "";
  if (t.alarm > 0) return void (r.held = "They wait until the raiders are gone");
  const n = PACK * r.people;
  if (spareOf(s, t, r.give) < n) return void (r.held = r.give === "food" && s.season.k > 1 && s.almanac.kind !== "even" ? `The food is kept for ${s.almanac.said[3]}` : `Too little ${r.give} to send`);
  if (t.room - t.goods[r.want] < PACK) return void (r.held = `No room for more ${goodWord(r.want, t.age)}`);
  const F = s.folk;
  /** The same as before, as far as they can, and then whoever has least to do. @param {number} many @param {boolean} armed @param {number[]} had */
  const some = (many, armed, had) => {
    const fit = (/** @type {number} */ i) => (F.arm[i] > 0) === armed;
    const again = had.length ? choose(s, t, had.length, had).filter(fit) : [];
    const rest = again.length < many ? choose(s, t, t.grown, [], armed).filter((i) => fit(i) && !again.includes(i)) : [];
    return [...again, ...rest].slice(0, many);
  };
  const carry = some(r.people, false, r.members);
  if (carry.length < Math.min(2, r.people)) return void (r.held = "Nobody is free to go");
  const guard = r.guards ? some(r.guards, true, r.members) : [];
  const p = setOut(s, t, s.tribes[r.to], "route", [...carry, ...guard], [{ good: r.give, n: PACK * carry.length }], SNACK);
  p.route = r.id;
  r.party = p;
  r.members = [...p.members];
  // Their places at home are for others while they are away.
  for (const i of carry) F.job[i] = 0;
}

/** Carriers have come to the hearth they were bound for. @param {TribalStage} s @param {Party} p @param {number} patience seconds a person has to answer the first time */
export function arriveBy(s, p, patience) {
  const r = s.routes.find((q) => q.id === p.route);
  if (!r) return back(p);
  const [t, o] = [s.tribes[r.from], s.tribes[r.to]];
  const n = p.has.find((l) => l.good === r.give)?.n ?? 0;
  if (o.id === s.me && !r.agreed) {
    s.asks.push({ id: p.id, party: p.id, from: t.id, kind: "route", give: { good: r.give, n }, want: { good: r.want, n: dealFor(s, o, t, r.give, r.want, n).got }, until: s.time + patience });
    s.tell({ type: "asks", tribe: o.id, other: t.id, what: "route", x: o.x, y: o.y });
    return;
  }
  swap(s, p, relation(s, o, t) >= TRADES_AT);
}

/** The swap at the far end, or none. @param {TribalStage} s @param {Party} p @param {boolean} yes */
export function swap(s, p, yes) {
  back(p);
  const r = s.routes.find((q) => q.id === p.route);
  if (!r) return;
  const [t, o] = [s.tribes[r.from], s.tribes[r.to]];
  if (!yes) return endRoute(s, r, "refused");
  r.agreed = true;
  const n = p.has.find((l) => l.good === r.give)?.n ?? 0;
  const { gave, got } = dealFor(s, o, t, r.give, r.want, n);
  if (got < 1.5 || got < 0.15 * n) {
    r.dull++;
    r.wait = 45;
    s.tell({ type: "dull", tribe: t.id, other: o.id, what: r.want, x: o.x, y: o.y });
    return;
  }
  r.dull = 0;
  o.goods[r.give] += gave;
  o.came[r.give] += gave;
  o.goods[r.want] -= got;
  p.has = [{ good: r.want, n: got }];
  if (n - gave > 0.5) p.has.push({ good: r.give, n: n - gave });
  r.last = { gave, got };
  r.trips++;
  record(s, o, t, "dealt", 0.5, `The ${t.name} brought ${r.give} for ${r.want}`);
  record(s, t, o, "dealt", 0.5, `The ${o.name} gave ${r.want} for ${r.give}`);
  for (const q of [t, o]) q.did.trade = (q.did.trade ?? 0) + 3;
  // Those who come and go hear things.
  learn(s, t, o, 0.05);
  learn(s, o, t, 0.05);
  s.tell({ type: "routed", tribe: t.id, other: o.id, what: r.want, n: got, x: o.x, y: o.y });
}

/** How fast a party of carriers goes, against others: a way walked often is a road. @param {TribalStage} s @param {Party} p */
export const roadPace = (s, p) => ((s.routes.find((q) => q.id === p.route)?.trips ?? 0) >= TRODDEN ? FASTER : 1);

// ---- Robbers ----

/** Where one tribe would lie in wait by a route: the place nearest home that is far from both its hearths, or null. @param {TribalStage} s @param {Tribe} t @param {Route} r */
export function lairOn(s, t, r) {
  let best = null;
  let least = 170;
  for (const [x, y] of r.path) {
    if (!s.ground.isOpen(x, y) || [r.from, r.to].some((k) => s.homeDistance(s.tribes[k], x, y) < LONELY)) continue;
    const d = s.homeDistance(t, x, y);
    if (d < least) [least, best] = [d, { x, y }];
  }
  return best;
}

/** Whether a tribe knows of a route: it has seen some of the way, and somebody has walked it. @param {Tribe} t @param {Route} r */
export const knowsOf = (t, r) => r.from === t.id || r.to === t.id || (r.trips > 0 && r.path.some(([x, y]) => t.sight.knows(x, y)));

/** Send a band to lie in wait by a route of others. @param {TribalStage} s @param {Tribe} t @param {number} id the route @param {number} people @param {readonly number[]} [ids] @returns {Party | null} */
export function waylay(s, t, id, people, ids = []) {
  const r = s.routes.find((q) => q.id === id);
  const lair = r && r.from !== t.id && r.to !== t.id ? lairOn(s, t, r) : null;
  if (!r || !lair || s.parties.some((p) => p.tribe === t.id && p.kind === "ambush" && p.phase !== "back")) return null;
  const band = choose(s, t, people, ids, true);
  if (band.length < 2) return null;
  const p = setOut(s, t, s.tribes[r.from], "ambush", band, [], PROVISIONS);
  p.route = r.id;
  p.spot = lair;
  return p;
}

/** Those lying in wait. @param {TribalStage} s @param {Party} p @param {readonly number[]} here @param {number} dt */
export function lurk(s, p, here, dt) {
  const { agents: A, folk: F } = s;
  const spot = p.spot ?? { x: p.x, y: p.y };
  let nerve = 0;
  for (const i of here) nerve += F.nerve[i] / here.length;
  const prey = s.parties.find((q) => q.id === p.prey);
  if (nerve < 0.42 || here.length < p.began * 0.4) {
    s.tell({ type: "drivenoff", tribe: p.to, other: p.tribe, x: p.x, y: p.y });
    return back(p);
  }
  // Done, once nobody is left to rob.
  if (p.prey && !(prey && prey.has.length)) return back(p);
  if (!p.prey && s.ticks % 5 === 0) {
    const q = s.parties.find((o) => o.kind === "route" && o.tribe !== p.tribe && o.to !== p.tribe && o.has.length > 0 && Math.hypot(o.x - p.x, o.y - p.y) < SPRINGS);
    if (q) {
      p.prey = q.id;
      p.t = 0;
      p.struck = true;
      s.tell({ type: "ambush", tribe: q.tribe, other: p.tribe, x: q.x, y: q.y, n: here.length });
    }
  }
  if (p.t > (p.prey ? 60 : LIES)) return back(p);
  if (prey && s.ticks % 3 === 0) {
    const marks = prey.members.map((id) => s.slotOf(id)).filter((i) => i >= 0 && F.fleeing[i] <= 0);
    // Whoever fights is dealt with first.
    const near = (/** @type {number} */ i, /** @type {number} */ j) => Math.hypot(A.x[i] - A.x[j], A.y[i] - A.y[j]) - (F.arm[j] ? 5 : 0);
    for (const i of here) if (!F.foe[i] && marks.length) F.foe[i] = A.id[marks.reduce((a, b) => (near(i, b) < near(i, a) ? b : a))];
  }
  here.forEach((i, k) => {
    if (F.foe[i]) return;
    const a = k * 2.4;
    const r = 1 + Math.sqrt(k) * 0.8;
    if (walk(s, i, spot.x + Math.cos(a) * r, spot.y + Math.sin(a) * r, trot(s, i), 0.8, dt) === 1) face(s, i, spot.x + Math.cos(a) * 9, spot.y + Math.sin(a) * 9, dt);
  });
}

/** What a party has with it goes to whoever has driven off or killed some of those who carried it. @param {TribalStage} s @param {Party} p @param {number} share of it, 0..1 @param {number} x @param {number} y */
export function spoils(s, p, share, x, y) {
  const lots = p.has.map((l) => ({ good: l.good, n: l.n * share })).filter((l) => l.n > 0.05);
  p.has = p.has.map((l) => ({ good: l.good, n: l.n * (1 - share) })).filter((l) => l.n > 0.05);
  const by = s.tribes[p.by];
  if (!lots.length || !by) return;
  const { agents: A, folk: F } = s;
  const total = lots.reduce((n, l) => n + l.n, 0);
  const r = s.routes.find((q) => q.id === p.route);
  if (r) r.robbed += total;
  const from = s.tribes[p.tribe];
  record(s, from, by, "robbed", 1, `The ${by.name} robbed carriers of the ${from.name}`);
  if (p.kind === "route" && s.tribes[p.to] !== by) record(s, s.tribes[p.to], by, "robbed", 0.4, `The ${by.name} robbed those who came to trade`);
  s.tell({ type: "robbed", tribe: p.tribe, other: by.id, what: lots[0].good, n: Math.round(total), x, y });
  // A band carries it together; fighters sent there each take an armful home.
  const band = s.parties.find((q) => q.tribe === by.id && q.kind === "ambush" && q.phase !== "back" && Math.hypot(q.x - x, q.y - y) < REACHES * 1.5);
  if (band) {
    for (const l of lots) {
      const had = band.has.find((q) => q.good === l.good);
      if (had) had.n += l.n;
      else band.has.push(l);
    }
    return;
  }
  for (let i = 0; i < A.highWater; i++) {
    if (!lots.length) return;
    if (!A.alive[i] || A.lineage[i] !== by.id || A.growth[i] < GROWN || F.amount[i] > 0 || F.party[i] || F.fleeing[i] > 0 || Math.hypot(A.x[i] - x, A.y[i] - y) > REACHES) continue;
    const [l] = lots;
    const n = Math.min(ARMFUL, l.n);
    F.load[i] = LOADS[l.good];
    F.fare[i] = 0;
    F.amount[i] = n;
    // With their hands full they go home.
    F.posted[i] = 0;
    if ((l.n -= n) < 0.05) lots.shift();
  }
}

/** Every pair of goods, for whoever looks for the best. */
export const PAIRS = Object.freeze(TRIBE_GOODS.flatMap((give) => TRIBE_GOODS.filter((want) => want !== give).map((want) => Object.freeze({ give, want }))));
