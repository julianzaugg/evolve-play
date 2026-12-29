// @ts-check
// What tribes do to and for one another besides fighting (docs/design/peoples.md, "Other peoples"): gifts, swaps, feasts,
// demands, and becoming one. Somebody has to walk there with it. Each tribe remembers what each other has done, with the
// same list of deeds as the Space stage's empires (`people/deeds.js`), and trust is nothing but the sum of it.

import { lapse, relationOf, remember } from "../people/deeds.js";
import { goodWord } from "../people/goods.js";
import { isOut, workName } from "../people/works.js";
import { GROWN } from "./tribal-folk.js";
import { arriveBy, swap } from "./tribal-routes.js";
import { back, shareOut } from "./tribal-war.js";

/** @typedef {import("./tribal.js").TribalStage} TribalStage */
/** @typedef {import("./tribal.js").Tribe} Tribe */
/** @typedef {import("./tribal.js").Building} Building */
/** @typedef {import("./tribal-war.js").Party} Party */
/** @typedef {import("./tribal-war.js").Lot} Lot */

/**
 * @typedef {object} Errand
 * @property {string} kind one of ERRANDS
 * @property {number} to a tribe
 * @property {number} people how many go
 * @property {readonly number[]} [ids] these, if they can
 * @property {Lot | null} [give]
 * @property {Lot | null} [want]
 * @property {number} [target] a raid's: an outpost to take, instead of robbing their store
 */

/**
 * @typedef {object} Ask somebody at the person's hearth, waiting for an answer
 * @property {number} id
 * @property {number} party
 * @property {number} from the tribe that asks
 * @property {string} kind
 * @property {Lot | null} give
 * @property {Lot | null} want
 * @property {number} until when they give up, seconds
 */

/** @type {Readonly<Record<string, { label: string, says: string, people: number }>>} */
export const ERRANDS = Object.freeze({
  gift: Object.freeze({ label: "Gift", says: "Give them something. They will remember it", people: 2 }),
  trade: Object.freeze({ label: "Swap", says: "Offer one thing for another. What either is short of is worth more", people: 2 }),
  feast: Object.freeze({ label: "Feast", says: "Eat and sing together: trust, and each may learn from the other", people: 4 }),
  demand: Object.freeze({ label: "Demand", says: "Ask for goods, or else. Only the much weaker give in, and they remember", people: 6 }),
  raid: Object.freeze({ label: "Raid", says: "Go for their store. Everybody will hear of it", people: 8 }),
  join: Object.freeze({ label: "Unite", says: "Two tribes at one hearth. Needs close trust", people: 3 }),
});
/** Relation from which two tribes may become one, and below which nobody will eat with you. */
export const JOIN_AT = 55;
const FEAST_AT = -20;
/** Loads of food each of a party takes for the road. */
export const PROVISIONS = 3;
/** Seconds a person has to answer. */
const PATIENCE = 60;
/** How near works to another's hearth feel like a slight, metres. */
const DOORSTEP = 48;

/** How a tribe stands to another: what it remembers of it. @param {TribalStage} s @param {Tribe} t @param {Tribe} of */
export const relation = (s, t, of) => relationOf(s.mindOf(t, of));

/**
 * One tribe does something another remembers.
 * @param {TribalStage} s @param {Tribe} who remembers @param {Tribe} of whose deed it was
 * @param {import("../people/deeds.js").DeedKey | import("../people/deeds.js").TribeDeedKey} kind @param {number} scale @param {string} text
 */
export function record(s, who, of, kind, scale, text) {
  return remember(s.mindOf(who, of), kind, scale, text, s.time) !== null;
}

/** What a load of a good is worth to a tribe: more, the shorter they are of it. @param {TribalStage} s @param {Tribe} t @param {import("./tribal.js").TribeGood} good */
export function worthOf(s, t, good) {
  const lean = s.season.k >= 2 ? 1 + 0.4 * s.almanac.hard : 1;
  const wants = good === "food" ? t.people * 3.2 * lean : good === "wood" ? 18 + t.people * 0.9 * lean : 14 + t.people * 0.5;
  const has = t.goods[good] / Math.min(wants, t.room * 0.8);
  return 0.45 + 1.7 * Math.max(0, 1 - has * 0.8);
}

/** What a feast takes from whoever brings it. @param {Tribe} t @param {Tribe} to */
export const feastCost = (t, to) => Math.round((7 + 0.3 * (t.people + to.people) * 0.5) * (t.lore.has("song") ? 1.3 : 1));

/** Who would go, by slot. @param {TribalStage} s @param {Tribe} t @param {number} n @param {readonly number[]} [ids] @param {boolean} [war] fighters first; otherwise last */
export function choose(s, t, n, ids = [], war = false) {
  const A = s.agents;
  const F = s.folk;
  const can = (/** @type {number} */ i) => A.alive[i] && A.lineage[i] === t.id && A.growth[i] >= GROWN && !F.party[i] && A.health[i] > 0.5 * A.toughness[i] && F.fleeing[i] <= 0;
  const out = ids.map((id) => s.slotOf(id)).filter((i) => i >= 0 && can(i));
  if (ids.length) return out.slice(0, n);
  /** Those with nothing to do first, then the strongest. @type {{ i: number, w: number }[]} */
  const rest = [];
  for (let i = 0; i < A.highWater; i++) if (can(i)) rest.push({ i, w: (F.job[i] || F.builds[i] || F.scout[i] || F.chops[i] ? 0 : 10) + (F.arm[i] ? (war ? 100 : -100) : 0) + A.health[i] / A.toughness[i] + A.mass[i] / s.norm.mass });
  rest.sort((a, b) => b.w - a.w || a.i - b.i);
  return rest.slice(0, n).map((r) => r.i);
}

/** @param {TribalStage} s @param {Tribe} t @param {Errand} e */
export function sendWhy(s, t, e) {
  const to = s.tribes[e.to];
  if (!to?.alive || to === t || !ERRANDS[e.kind]) return "There is nobody there";
  if (s.valley.pathLength(t.x, t.y, to.x, to.y, t.lore.has("rafts")) === Infinity) return "There is no way there";
  if (choose(s, t, e.people, e.ids, e.kind === "raid" || e.kind === "demand").length < Math.min(2, e.people)) return "Nobody is free to go";
  if (e.kind === "gift" || e.kind === "trade") {
    if (!e.give || e.give.n < 1) return "Bring something";
    if (t.goods[e.give.good] < e.give.n) return `Not enough ${goodWord(e.give.good, t.age)}`;
  }
  if (e.kind === "trade" && (!e.want || e.want.n < 1 || e.want.good === e.give?.good)) return "Ask for something else in return";
  if (e.kind === "feast") {
    if (t.goods.food < feastCost(t, to)) return `A feast takes ${feastCost(t, to)} food`;
    if (relation(s, to, t) < FEAST_AT) return "They would not eat with you";
  }
  if (e.kind === "join" && relation(s, to, t) < JOIN_AT) return "They do not trust you that much";
  if (s.parties.some((p) => p.tribe === t.id && p.to === to.id && p.kind === e.kind && p.phase !== "back")) return "Some are on their way already";
  return "";
}

/** @param {TribalStage} s @param {Tribe} t @param {Errand} e @returns {Party | null} */
export function send(s, t, e) {
  if (sendWhy(s, t, e)) return null;
  const to = s.tribes[e.to];
  const give = e.kind === "feast" ? /** @type {Lot} */ ({ good: "food", n: feastCost(t, to) }) : (e.give ?? null);
  const brings = give && (e.kind === "gift" || e.kind === "trade" || e.kind === "feast") ? [give] : [];
  const p = setOut(s, t, to, e.kind, choose(s, t, e.people, e.ids, e.kind === "raid" || e.kind === "demand"), brings, PROVISIONS);
  Object.assign(p, { give, want: e.want ?? null, target: e.target ?? 0 });
  s.tell({ type: "sent", tribe: t.id, other: to.id, what: e.kind, n: p.began, x: t.x, y: t.y });
  return p;
}

/**
 * Some of a tribe leave for another's hearth, with goods out of the store.
 * @param {TribalStage} s @param {Tribe} t @param {Tribe} to @param {string} kind @param {readonly number[]} who slots @param {Lot[]} has @param {number} food each takes for the road
 * @returns {Party}
 */
export function setOut(s, t, to, kind, who, has, food) {
  const F = s.folk;
  /** @type {Party} */
  const p = { id: s.nextParty++, tribe: t.id, to: to.id, kind, members: [], began: 0, phase: "out", t: 0, give: null, want: null, has, target: 0, seen: false, struck: false, looted: 0, x: t.x, y: t.y, by: -1, home: false, route: 0, prey: 0 };
  for (const l of has) t.goods[l.good] -= l.n;
  for (const i of who) {
    F.party[i] = p.id;
    F.posted[i] = F.foe[i] = F.builds[i] = F.amount[i] = F.load[i] = F.scout[i] = F.storm[i] = F.chops[i] = F.tree[i] = 0;
    // A meal before they go, and food for the road.
    const eats = Math.min(t.goods.food, food);
    t.goods.food -= eats;
    F.fed[i] = Math.min(1, F.fed[i] + eats * 0.3);
    p.members.push(s.agents.id[i]);
  }
  p.began = p.members.length;
  s.parties.push(p);
  shareOut(s, p);
  return p;
}

/** @param {Lot} l */
export const lotText = (l, age = 0) => `${Math.round(l.n)} ${goodWord(l.good, age)}`;

/** Whether a tribe would take a swap: what it gets, weighed against what it gives. @param {TribalStage} s @param {Tribe} t whoever is asked @param {Tribe} from @param {Lot} gets @param {Lot} gives */
export function weigh(s, t, from, gets, gives) {
  const kind = 1 + relation(s, t, from) / 250;
  // Without counting, both sides give a little away.
  const fair = (t.lore.has("counting") || from.lore.has("counting") ? 0.95 : 1.1) * (from.lore.has("tokens") ? 0.8 : 1) * (s.kept(from, "market") ? 0.9 : 1);
  const room = Math.max(0, t.room - t.goods[gets.good]);
  return (Math.min(gets.n, room) * worthOf(s, t, gets.good) * kind) / Math.max(0.01, gives.n * worthOf(s, t, gives.good) * fair);
}

/** A party has come to the hearth it was sent to. @param {TribalStage} s @param {Party} p */
export function arrive(s, p) {
  const from = s.tribes[p.tribe];
  const to = s.tribes[p.to];
  if (p.kind === "route") return arriveBy(s, p, PATIENCE);
  // A gift is taken without asking; the rest a person answers for themself.
  if (to.id === s.me && p.kind !== "gift") {
    s.asks.push({ id: p.id, party: p.id, from: from.id, kind: p.kind, give: p.give, want: p.want, until: s.time + PATIENCE });
    s.tell({ type: "asks", tribe: to.id, other: from.id, what: p.kind, x: to.x, y: to.y });
    return;
  }
  settle(s, p, accepts(s, p, from, to));
}

/** Whether a tribe that nobody directs says yes. @param {TribalStage} s @param {Party} p @param {Tribe} from @param {Tribe} to */
function accepts(s, p, from, to) {
  if (p.kind === "gift") return true;
  if (p.kind === "feast") return relation(s, to, from) >= FEAST_AT;
  if (p.kind === "join") return relation(s, to, from) >= JOIN_AT && from.people >= to.people * 0.8;
  if (p.kind === "demand") return s.powerOf(from) > s.powerOf(to) * (1.7 + to.temper) && relation(s, to, from) > -60;
  return !!p.give && !!p.want && to.goods[p.want.good] >= p.want.n && weigh(s, to, from, p.give, p.want) >= 1;
}

/** The person has answered, or has let them wait too long. @param {TribalStage} s @param {number} id @param {boolean} yes */
export function answer(s, id, yes) {
  const k = s.asks.findIndex((a) => a.id === id);
  if (k < 0) return;
  const [a] = s.asks.splice(k, 1);
  const p = s.parties.find((q) => q.id === a.party);
  if (!p) return;
  if (p.kind === "route") {
    swap(s, p, yes);
    shareOut(s, p);
    return;
  }
  const me = s.tribes[p.to];
  if (yes && a.want && (p.kind === "trade" || p.kind === "demand") && me.goods[a.want.good] < a.want.n) yes = false;
  settle(s, p, yes);
}

/** What comes of an errand. @param {TribalStage} s @param {Party} p @param {boolean} yes */
function settle(s, p, yes) {
  const from = s.tribes[p.tribe];
  const to = s.tribes[p.to];
  const told = { tribe: from.id, other: to.id, what: p.kind, x: to.x, y: to.y };
  if (p.kind === "gift" && p.give) {
    const worth = (p.give.n * worthOf(s, to, p.give.good) * 14) / Math.max(10, to.people);
    to.goods[p.give.good] = Math.min(to.room, to.goods[p.give.good] + p.give.n);
    record(s, to, from, "gift", Math.min(16, worth), `The ${from.name} gave ${lotText(p.give, from.age)}`);
    learn(s, from, to, 0.05);
    p.has = [];
    s.tell({ type: "given", n: p.give.n, ...told });
  } else if (p.kind === "trade" && p.give && p.want) {
    if (yes) {
      to.goods[p.want.good] -= p.want.n;
      to.goods[p.give.good] = Math.min(to.room, to.goods[p.give.good] + p.give.n);
      // Whoever gives more than is asked is thought well of.
      const over = Math.max(0, Math.min(3, weigh(s, to, from, p.give, p.want) - 1));
      record(s, to, from, "dealt", 1 + over, `The ${from.name} swapped ${lotText(p.give, from.age)} for ${lotText(p.want, from.age)}`);
      record(s, from, to, "dealt", 1, `The ${to.name} swapped ${lotText(p.want, from.age)} for ${lotText(p.give, from.age)}`);
      p.has = [p.want];
      for (const t of [from, to]) t.did.trade = (t.did.trade ?? 0) + 3;
      learn(s, from, to, 0.1);
      learn(s, to, from, 0.1);
    }
    s.tell({ type: yes ? "dealt" : "refused", ...told });
  } else if (p.kind === "feast") {
    if (yes) {
      const scale = from.lore.has("song") || to.lore.has("song") ? 1.45 : 1;
      const hall = s.has(from, "hall") ? 1.2 : 1;
      record(s, to, from, "feasted", scale * hall, `The ${from.name} and the ${to.name} feasted together`);
      record(s, from, to, "feasted", scale * hall, `The ${from.name} and the ${to.name} feasted together`);
      for (const t of [from, to]) t.did.feast = (t.did.feast ?? 0) + 25;
      learn(s, from, to, 0.2);
      learn(s, to, from, 0.2);
      p.has = [];
    }
    s.tell({ type: yes ? "feasted" : "refused", ...told });
  } else if (p.kind === "demand" && p.want) {
    if (yes) {
      const n = Math.min(p.want.n, to.goods[p.want.good]);
      to.goods[p.want.good] -= n;
      p.has = [{ good: p.want.good, n }];
      record(s, to, from, "tribute", 1, `The ${from.name} took ${lotText({ good: p.want.good, n }, from.age)} by threats`);
    } else record(s, to, from, "warned", 1.5, `The ${from.name} came with threats`);
    s.tell({ type: yes ? "yielded" : "refused", ...told });
  } else if (p.kind === "join") {
    if (yes) {
      back(p);
      // Those who came to ask lead; when they came to a person, the person does.
      if (to.id === s.me) s.merge(from, to, true);
      else s.merge(to, from, true);
      return;
    }
    s.tell({ type: "refused", ...told });
  }
  shareOut(s, p);
  back(p);
}

/** One tribe picks up something another knows. @param {TribalStage} s @param {Tribe} t @param {Tribe} from @param {number} share */
export function learn(s, t, from, share) {
  const could = [...from.lore.known].filter((k) => t.lore.open(k));
  if (!could.length) return;
  // What the elders ask about, if the others know it.
  const k = could.includes(t.lore.concern) ? t.lore.concern : could[s.minds.int(0, could.length)];
  t.lore.gain(k, share);
  s.tell({ type: "heard", tribe: t.id, other: from.id, what: k });
}

/** New works by somebody's door are noticed. @param {TribalStage} s @param {Tribe} t @param {Building} b */
export function crowd(s, t, b) {
  for (const o of s.tribes) {
    if (o === t || !o.alive || s.homeDistance(o, b.x, b.y) > DOORSTEP || s.homeDistance(o, b.x, b.y) > s.homeDistance(t, b.x, b.y)) continue;
    record(s, o, t, "crowded", 1, `The ${t.name} work ${workName(b.kind, t.age).toLowerCase()} by the ${o.name}' hearth`);
    s.tell({ type: "crowded", tribe: o.id, other: t.id, x: b.x, y: b.y });
  }
}

/** @param {import("../people/deeds.js").Deed} d */
const isCrowding = (d) => /** @type {string} */ (d.kind) === "crowded";

/** What goes on by itself: asks that ran out, and works by a door that is not theirs. @param {TribalStage} s */
export function linger(s) {
  for (const a of [...s.asks]) if (s.time > a.until) answer(s, a.id, false);
  for (const o of s.tribes) {
    for (const t of s.tribes) {
      if (o === t || !o.alive || !t.alive || !s.mindOf(o, t).some(isCrowding)) continue;
      const still = s.buildings.some((b) => b.tribe === t.id && isOut(b) && s.homeDistance(o, b.x, b.y) < DOORSTEP && s.homeDistance(o, b.x, b.y) < s.homeDistance(t, b.x, b.y));
      const d = s.mindOf(o, t).find(isCrowding);
      if (d && still) d.lasts = true;
      else if (d?.lasts) lapse(s.mindOf(o, t), "crowded", `The ${t.name} worked by the ${o.name}' hearth`);
    }
  }
}
