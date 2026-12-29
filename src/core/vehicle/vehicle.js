// @ts-check
// A vehicle as data: where it goes, what its frame is made of, the pieces it is put together from, and what it can do,
// worked out from its working parts: their kind, their number and their size (the user, 2026-12-22: a vehicle's design
// does change what it does). Its body's shape only nudges that (the user, 2026-12-23): a roomy one holds more, a slim one
// is faster, neither by more than BODY_MOST. Its details and its paint are looks. Nothing is free (pillar 2): every working part weighs, and weight is paid for in speed and fuel. Pure.
//
// Space: x ahead, y up, z right; one unit is how tall the people stand.

import { Reader, packPieces } from "../build/pack.js";
import { measure } from "../build/measure.js";
import { placeOf, pointAt } from "../build/loft.js";
import { carry, copiesOf, formOf, halfOf, into, joined, outOf, plumb, settle, tidy } from "../build/pieces.js";
import { facing, mul, normalise } from "../build/turn.js";
import { KNOW_HOW, knows } from "./know-how.js";
import { isVehiclePart, vehiclePart } from "./vehicle-parts.js";

/** @typedef {import("../build/pieces.js").Piece} Piece */
/** @typedef {import("../build/turn.js").Vec3} Vec3 */
/** @typedef {import("./vehicle-parts.js").Realm} Realm */
/** @typedef {import("./vehicle-parts.js").VehicleGives} VehicleGives */
/** @typedef {{ main: number, second: number, glow: number, finish: string }} VehiclePaint colours 0xRRGGBB, and one of FINISHES */
/** @typedef {"timber" | "iron" | "steel" | "alloy"} FrameKey */

/**
 * @typedef {object} VehicleDesign
 * @property {string} key
 * @property {string} name
 * @property {string} note
 * @property {Realm} kind
 * @property {FrameKey} frame what its frame is made of
 * @property {readonly Piece[]} pieces
 * @property {VehiclePaint} paint
 */

/**
 * @typedef {object} VehicleKind
 * @property {Realm} kind
 * @property {string} name
 * @property {number} long the bay its body is built in; what is fitted to it may stick out
 * @property {number} wide
 * @property {number} tall
 * @property {number} mass of a timber frame
 * @property {number} room inside a middling body
 * @property {number} front how broad a middling body is from ahead
 * @property {number} wind how much of its speed the broadest front takes, or the slimmest gives
 */

/** @type {Readonly<Record<Realm, VehicleKind>>} */
export const VEHICLES = Object.freeze({
  land: Object.freeze({ kind: "land", name: "Land", long: 5.6, wide: 2.8, tall: 3.2, mass: 0.8, room: 2.8, front: 1.1, wind: 0.02 }),
  sea: Object.freeze({ kind: "sea", name: "Sea", long: 9, wide: 3.6, tall: 3.6, mass: 1.1, room: 8, front: 1.8, wind: 0.05 }),
  deep: Object.freeze({ kind: "deep", name: "Undersea", long: 8, wide: 4.4, tall: 3.4, mass: 0.9, room: 5, front: 1.5, wind: 0.07 }),
  air: Object.freeze({ kind: "air", name: "Air", long: 7, wide: 3.2, tall: 3.2, mass: 0.5, room: 1.8, front: 0.8, wind: 0.07 }),
});

/**
 * What a frame is made of. Each is best at something: timber is cheap and quick, iron is tough and heavy, steel bears the
 * most, alloy is light and dear. `depth` is how far down a hull of it bears the water, metres: the seas
 * are about 40 deep where they are deepest (`oceanDepth` in planet.js).
 * @type {Readonly<Record<FrameKey, { label: string, needs: string, mass: number, tough: number, bears: number, depth: number, price: { wood: number, metal: number }, work: number, note: string }>>}
 */
export const FRAMES = Object.freeze({
  timber: Object.freeze({ label: "Timber", needs: "", mass: 1, tough: 40, bears: 3.6, depth: 13, price: Object.freeze({ wood: 4, metal: 0 }), work: 1, note: "Cheap and quick to build; bears little" }),
  iron: Object.freeze({ label: "Iron", needs: "iron", mass: 2, tough: 105, bears: 6.5, depth: 22, price: Object.freeze({ wood: 0, metal: 5 }), work: 1.4, note: "Tough, and heavy" }),
  steel: Object.freeze({ label: "Steel", needs: "steel", mass: 1.5, tough: 95, bears: 10, depth: 32, price: Object.freeze({ wood: 0, metal: 8 }), work: 1.8, note: "Bears the most; much metal" }),
  alloy: Object.freeze({ label: "Alloy", needs: "flight", mass: 0.7, tough: 55, bears: 7, depth: 26, price: Object.freeze({ wood: 0, metal: 12 }), work: 2.6, note: "Light; dear and slow to build" }),
});
const FRAME_KEYS = /** @type {FrameKey[]} */ (Object.keys(FRAMES));

/** The most pieces, so that a whole army of them can be drawn. */
export const PIECES_MOST = 60;
/** The least and most a side of a solid and a fitting may be. */
export const VEHICLE_LIMITS = Object.freeze({ solid: Object.freeze([0.1, 9]), fitting: Object.freeze([0.25, 3]) });
/** How a fitting's weight and gifts grow with its size: together, so one big one is as good a bargain as two small. */
const BULK = 2.4;
/** The most a body's shape changes any figure by, either way: enough to notice, never enough to spoil a look. */
export const BODY_MOST = 0.15;
/** How much more the roomiest body holds, of goods and of fuel, and how much heavier it is to move. */
const ROOM = Object.freeze({ load: BODY_MOST, tank: BODY_MOST, air: BODY_MOST, heft: 0.08, depth: -0.12 });
/** What a hull bears and takes on the water, and under it, against the same frame on land. @type {Readonly<Record<Realm, number>>} */
const HULL = Object.freeze({ land: 1, sea: 1.4, deep: 1.25, air: 1 });
/** A flyer must hold up more than it weighs, a submersible take down and bring up as much: by how much more is how well it climbs or dives. */
const SPARE = 3;

/**
 * @typedef {object} VehicleStats
 * @property {number} mass
 * @property {number} bears the most its frame holds
 * @property {number} speed metres a second, on its own ground: a road, a calm sea, under it, the air
 * @property {number} grit 0..1, of that speed: what it keeps off the road, or in a rough sea; in the air, lift to spare; under water, ballast to spare
 * @property {number} turn how quickly it answers, 1 a middling one
 * @property {number} tough
 * @property {number} harm against groups in the open
 * @property {number} breach against walls
 * @property {number} load goods it carries
 * @property {number} range km on what it stores; Infinity when it needs no fuel
 * @property {number} fuel burnt in a kilometre
 * @property {number} depth how far down its hull can go, metres; 0 for what stays above
 * @property {number} air hours those aboard can stay under; 0 without any, and for what stays above
 * @property {number} hands crew it has places for
 * @property {number} uses crew its oars, treadwheels and weapons want
 * @property {{ wood: number, metal: number }} price
 * @property {number} work days to build
 */
/** @typedef {{ stats: VehicleStats, faults: string[], hints: string[], loose: Set<number>, body: BodyShape, complete: boolean }} VehicleSurvey */
/** @typedef {{ roomy: number, broad: number }} BodyShape against a middling body, each -1 (cramped, slim) to 1 (roomy, broad) */

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));
const kindOf = vehiclePart;

/** Bodies as they are measured: an open one is as roomy as it is up to its rim. @type {Map<string, import("./vehicle-parts.js").VehiclePart>} */
const filled = new Map();
const filledOf = (/** @type {string} */ kind) => {
  const had = filled.get(kind);
  if (had) return had;
  const k = kindOf(kind);
  const now = k.loft?.carve ? { ...k, loft: { ...k.loft, carve: undefined } } : k;
  filled.set(kind, now);
  return now;
};
/** Where a size stands beside a middling one: 0 the same, 0.6 twice it, -0.6 half of it, never past 1. */
const beside = (/** @type {number} */ v, /** @type {number} */ middling) => {
  const r = (v / middling) ** 2;
  return (r - 1) / (r + 1);
};
/** @param {readonly Piece[]} pieces @param {VehicleKind} realm @returns {BodyShape} */
function bodyShape(pieces, realm) {
  const { volume, front } = measure(pieces, filledOf);
  return volume ? { roomy: beside(volume, realm.room), broad: beside(front, realm.front) } : { roomy: 0, broad: 0 };
}

/** A design is never changed in place. @type {WeakMap<object, VehicleSurvey>} */
const surveyed = new WeakMap();

/**
 * What a design can do, what keeps it from being built, what of it goes to waste, and which pieces hang loose (they
 * weigh, and give nothing).
 * @param {VehicleDesign} d
 * @returns {VehicleSurvey}
 */
export function survey(d) {
  const had = surveyed.get(d);
  if (had) return had;
  const frame = FRAMES[d.frame];
  const realm = VEHICLES[d.kind];
  const held = joined(d.pieces, kindOf);
  /** @type {Set<number>} */
  const loose = new Set();
  let mass = realm.mass * frame.mass;
  const price = { wood: frame.price.wood * realm.mass, metal: frame.price.metal * realm.mass };
  /** @type {Required<VehicleGives>} */
  const sum = { hands: 0, uses: 0, power: 0, thirst: 0, drive: 0, push: 0, roll: 0, rough: 0, steady: 0, slip: 0, lift: 0, drag: 0, dive: 0, brace: 0, air: 0, turn: 0, harm: 0, breach: 0, load: 0, tank: 0, armour: 0 };
  let [soaring, whirling, rotors, trodden, rowed, burning] = [0, 0, 0, 0, 0, 0];
  for (const p of d.pieces) {
    const k = kindOf(p.kind);
    if (!held.has(p.id)) loose.add(p.id);
    if (k.loft) continue;
    const n = copiesOf(p, k).length;
    const much = n * Math.pow(p.size[0] / k.usual[0], BULK);
    mass += k.mass * much;
    price.wood += k.price.wood * much;
    price.metal += k.price.metal * much;
    // What is of no use here weighs all the same.
    if (loose.has(p.id) || !k.realms.includes(d.kind)) continue;
    const g = k.gives;
    for (const key of /** @type {const} */ (["power", "drive", "push", "steady", "slip", "drag", "dive", "brace", "air", "turn", "harm", "breach", "load", "tank", "armour"])) sum[key] += (g[key] ?? 0) * much;
    // Seats and jobs are counted, not weighed: a big bench is only a big bench.
    sum.hands += (g.hands ?? 0) * n;
    sum.uses += (g.uses ?? 0) * n;
    if (g.uses && g.push) rowed += g.push * much;
    if (g.uses && g.power) trodden += g.power * much;
    burning += (g.thirst ?? 0) * (g.power ?? g.push ?? 0) * much;
    sum.roll += (g.roll ?? 0) * (g.drive ?? 0) * much;
    sum.rough += (g.rough ?? 0) * (g.drive ?? 0) * much;
    if (k.way === "wing") soaring += (g.lift ?? 0) * much;
    else if (g.drive && g.lift) {
      whirling += g.lift * much;
      rotors += much;
    } else sum.lift += (g.lift ?? 0) * much;
  }
  // Crew are shared out: with half of what is needed everything they work does half as much.
  const manned = sum.uses ? Math.min(1, sum.hands / sum.uses) : 1;
  const made = sum.power - (1 - manned) * trodden;
  // What holds a rotor up is not there to push with.
  const spare = Math.max(0, made - 0.7 * rotors);
  const used = Math.min(spare, sum.drive);
  const push = (d.kind === "sea" || d.kind === "deep" ? 1.4 : 0.9) * used + sum.push - (1 - manned) * rowed;
  const body = bodyShape(d.pieces.filter((p) => held.has(p.id)), realm);
  const wheels = Math.max(1e-6, sum.drive);
  const pace = (/** @type {number} */ heft) => {
    if (d.kind === "land") {
      const v = sum.drive ? (19 * push) / (0.45 + 0.42 * heft * (sum.roll / wheels)) : 0;
      // Nothing on wheels goes much faster than a road lets it.
      return v / (1 + v / 55);
    }
    if (d.kind === "sea") return (9 * push) / (0.6 + 0.36 * heft * (1 - clamp(sum.slip, -0.3, 0.7)));
    // Under water there is more to push aside, but no waves to climb.
    if (d.kind === "deep") return (8 * push) / (0.65 + 0.3 * heft);
    // A flyer nobody drives goes with the wind.
    return (34 * (push + 0.08)) / (0.5 + 0.2 * heft + sum.drag);
  };
  // With a middling body. Whether it can be built, what its wings lift and what it burns go by this one, so that a
  // body's shape never stands in the way of a design.
  const plain = pace(mass);
  const heft = mass * (1 + ROOM.heft * body.roomy);
  const speed = pace(heft) * (1 - realm.wind * body.broad);
  let grit = 0;
  let lift = sum.lift;
  if (d.kind === "land") grit = clamp(sum.rough / wheels, 0, 1);
  else if (d.kind === "sea") grit = clamp(0.2 + 0.035 * mass + sum.steady, 0.05, 1);
  else if (d.kind === "deep") grit = clamp((sum.dive / mass - 1) / SPARE, 0, 1);
  else {
    lift += soaring * clamp(plain / 22, 0, 1) + whirling * clamp(made / Math.max(1e-6, rotors), 0, 1);
    grit = clamp((lift / mass - 1) / SPARE, 0, 1);
  }
  const share = sum.power ? (used + made - spare) / Math.max(1e-6, sum.power) : 1;
  const drink = burning * (sum.power ? Math.max(0.35, share) : 1);
  const fuel = drink > 0 && plain > 0 ? drink / plain : 0;
  const stats = {
    mass,
    bears: frame.bears * HULL[d.kind],
    speed,
    grit,
    turn: clamp((0.55 + sum.turn) / Math.sqrt(Math.max(0.5, heft) / 2), 0.1, 3),
    tough: frame.tough * HULL[d.kind] + 100 * sum.armour,
    harm: 60 * sum.harm * manned,
    breach: 60 * sum.breach * manned,
    load: Math.round(100 * sum.load * (1 + ROOM.load * body.roomy)) / 10,
    range: fuel ? (1.6 * (0.35 + sum.tank) * (1 + ROOM.tank * body.roomy)) / fuel : Infinity,
    fuel,
    depth: d.kind === "deep" ? frame.depth * (1 + sum.brace) * (1 + ROOM.depth * body.roomy) : 0,
    air: d.kind === "deep" && sum.hands ? (sum.air / sum.hands) * (1 + ROOM.air * body.roomy) : 0,
    hands: sum.hands,
    uses: sum.uses,
    price: { wood: Math.ceil(price.wood - 1e-6), metal: Math.ceil(price.metal - 1e-6) },
    work: Math.max(1, Math.round(2.2 * mass * frame.work)),
  };
  /** @type {string[]} */
  const faults = [];
  if (!d.pieces.some((p) => kindOf(p.kind).loft)) faults.push("It needs a body");
  if (!sum.hands) faults.push("It needs a seat for somebody to steer from");
  if (d.kind === "land" && !sum.drive) faults.push("It needs something to go on: wheels, runners, tracks or legs");
  else if (d.kind !== "air" && push < 0.05) faults.push(d.kind === "land" ? "It needs something to drive it: an engine, a treadwheel or a sail" : sum.power ? d.kind === "deep" ? "Its engine needs a tail or a screw to turn" : "Its engine needs a paddle wheel or a screw to turn" : sum.drive ? "It needs an engine" : d.kind === "deep" ? "It needs flippers, or something to turn a tail or a screw" : "It needs oars, a sail or an engine");
  if (d.kind === "deep" && !sum.dive) faults.push("It needs ballast to take it down: stones or tanks");
  else if (d.kind === "deep" && sum.dive < mass) faults.push("Too heavy for its ballast to bring up again");
  if (d.kind === "air" && !(sum.lift + soaring + whirling)) faults.push("It needs something to hold it up: a balloon, wings or a rotor");
  else if (d.kind === "air" && lift < mass) faults.push(soaring > 0 && plain < 22 ? "Too slow for its wings to hold it up" : "Too heavy to leave the ground");
  if (d.pieces.length > PIECES_MOST) faults.push(`More than ${PIECES_MOST} pieces`);
  if (mass > stats.bears) faults.push(`Too heavy for its ${frame.label.toLowerCase()} frame`);
  /** @type {string[]} */
  const hints = [];
  if (manned < 1) hints.push(`${sum.uses - sum.hands} more ${sum.uses - sum.hands === 1 ? "seat" : "seats"} would man everything on it`);
  if (sum.power > 0.05 && used < 0.7 * spare) hints.push(sum.drive ? `${Math.round(100 * (1 - used / spare))}% of its power is wasted: it needs more ${d.kind === "land" ? "wheels" : d.kind === "sea" ? "paddles or screws" : d.kind === "deep" ? "tails or screws" : "airscrews"}, or bigger ones` : d.kind === "air" ? "Its engine has nothing to turn" : "");
  if (d.pieces.some((p) => !kindOf(p.kind).realms.includes(d.kind) && !kindOf(p.kind).loft)) hints.push("Some of its parts are of no use here");
  if (loose.size) hints.push(loose.size === 1 ? "One piece hangs loose and does nothing" : `${loose.size} pieces hang loose and do nothing`);
  const out = { stats, faults, hints: hints.filter(Boolean), loose, body, complete: faults.length === 0 };
  surveyed.set(d, out);
  return out;
}

/** @param {VehicleDesign} d @returns {VehicleStats} */
export const vehicleStats = (d) => survey(d).stats;

// ---- What is known -----------------------------------------------------------------------------------------

/** What a people would still have to learn to build it, as keys of KNOW_HOW. @param {VehicleDesign} d @param {ReadonlySet<string>} known */
export function unknownIn(d, known) {
  const needs = [FRAMES[d.frame].needs, ...d.pieces.map((p) => kindOf(p.kind).needs)];
  return [...new Set(needs.filter((n) => !knows(n, known)))];
}
/** The same in words, "" when nothing is wanting. @param {VehicleDesign} d @param {ReadonlySet<string>} known */
export function wants(d, known) {
  const list = unknownIn(d, known).map((n) => KNOW_HOW[n].label);
  return list.length ? `Your people do not know ${list.length > 1 ? `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}` : list[0]} yet` : "";
}

/** What a people breathes: under water, only those who breathe air must take it along. @typedef {"air" | "water"} Breath */
/** Why those aboard could not live in it, "" when they can. @param {VehicleDesign} d @param {Breath} [breath] */
export const breathless = (d, breath = "air") => (d.kind === "deep" && breath === "air" && vehicleStats(d).hands > 0 && !vehicleStats(d).air ? "Its crew have nothing to breathe: it needs a bell, casks or bottles of air" : "");

/** The newest a kind can become with what is known; itself when there is nothing newer. @param {string} kind @param {ReadonlySet<string>} known */
export function newest(kind, known) {
  let best = kind;
  // A step nobody knows may lead to one they do.
  for (let next = kindOf(kind).next; next; next = kindOf(next).next) if (knows(kindOf(next).needs, known)) best = next;
  return best;
}

/**
 * The same vehicle with every part replaced by what it has become, in its place and as big for its kind, and a better
 * frame if the old one can no longer bear it. The design itself when there is nothing newer.
 * @param {VehicleDesign} d @param {ReadonlySet<string>} known
 * @returns {VehicleDesign}
 */
export function modernise(d, known) {
  let changed = false;
  const pieces = d.pieces.map((p) => {
    const kind = newest(p.kind, known);
    if (kind === p.kind) return p;
    changed = true;
    const [was, now] = [kindOf(p.kind), kindOf(kind)];
    const s = clamp((now.usual[0] * p.size[0]) / was.usual[0], VEHICLE_LIMITS.fitting[0], VEHICLE_LIMITS.fitting[1]);
    /** @type {Vec3} */
    const at = [...p.at];
    // On the same ground, whatever its size.
    if (was.foot && now.foot) at[1] += (now.box?.[1] ?? 0) * s - (was.box?.[1] ?? 0) * p.size[0];
    return { ...p, kind, at, size: /** @type {Vec3} */ ([s, s, s]) };
  });
  if (!changed) return d;
  const out = { ...d, pieces };
  const { mass, bears } = vehicleStats(out);
  if (mass <= bears) return out;
  const frame = FRAME_KEYS.find((f) => knows(FRAMES[f].needs, known) && vehicleStats({ ...out, frame: f }).mass <= vehicleStats({ ...out, frame: f }).bears);
  return frame ? { ...out, frame } : out;
}

// ---- Putting it together --------------------------------------------------------------------------------------

/** A solid kept in its bay: moved in, and made smaller if it cannot fit at all. @param {Piece} p @param {VehicleKind} bay @returns {Piece} */
export function inBay(p, bay) {
  const k = kindOf(p.kind);
  const room = [bay.long / 2, bay.tall / 2, bay.wide / 2];
  const half = k.loft ? halfOf(p, k) : [0, 0, 0];
  const f = Math.min(1, ...half.map((h, i) => room[i] / Math.max(1e-6, h)));
  const q = f < 0.9999 ? { ...p, size: /** @type {Vec3} */ (p.size.map((s) => s * f)) } : p;
  // Fittings may stand out of it, though not far.
  const slack = k.loft ? 0 : 1.5;
  const at = /** @type {Vec3} */ (q.at.map((v, i) => clamp(v, half[i] * f - room[i] - slack, room[i] + slack - half[i] * f)));
  return q === p && at.every((v, i) => Math.abs(v - p.at[i]) < 1e-9) ? p : { ...q, at };
}

/** How low a wheel or a leg reaches. @param {Piece} p */
export const footOf = (p) => p.at[1] - (kindOf(p.kind).box?.[1] ?? 0) * p.size[0];
/** What faces back when it is put on behind. */
const FACES_OUT = new Set(["airscrew", "bumper", "figurehead", "glassnose", "ram"]);
/** Nearer than this to the ground the others stand on, a wheel is put on it. */
const LEVEL = 0.3;

/**
 * How far out a body's side is at a height, abreast of a point of its skin, so that a wheel hung lower than it was
 * dropped still meets the body where it curves in.
 * @param {Piece} p @param {import("./vehicle-parts.js").VehiclePart} k @param {Vec3} point @param {number} y
 */
function sideOf(p, k, point, y) {
  const loft = /** @type {import("../build/loft.js").Loft} */ (k.loft);
  if (loft.axis !== "x") return point[2];
  const { t } = placeOf(loft, formOf(p), into(p, point));
  let best = 0;
  let off = Infinity;
  for (let a = -80; a <= 80; a += 5) {
    const q = outOf(p, pointAt(loft, formOf(p), t, (a * Math.PI) / 180, 1));
    const d = Math.abs(q[1] - y);
    // Of the two sides of a wall, the outer.
    if (q[2] > 0 && (d < off - 0.03 || (d < off + 0.03 && q[2] > best))) [best, off] = [q[2], Math.min(d, off)];
  }
  return best || point[2];
}

/**
 * Where something that stands goes when it was let go on a body: over its top, or on the floor of an open one, even if
 * the pointer met the wall; and in the middle when it is near it.
 * @template {{ point: Vec3, normal: Vec3, on: number, sym: number }} S
 * @param {S} spot @param {readonly Piece[]} others @returns {S}
 */
function onDeck(spot, others) {
  const under = others.find((p) => p.id === spot.on);
  const ku = under && kindOf(under.kind);
  if (!under || ku?.loft?.axis !== "x") return spot;
  const { point, normal } = spot;
  const wide = under.size[2];
  const side = point[2] - under.at[2];
  const wall = normal[1] < 0.5;
  // One of a pair keeps to its side, and a single one goes to the middle.
  const z = Math.abs(side) < 0.2 * wide || (wall && spot.sym !== 1) ? 0 : wall ? Math.sign(side) * 0.25 * wide : side;
  if (z === side) return spot;
  const { t } = placeOf(ku.loft, formOf(under), into(under, point));
  const [top, half] = [90, 0].map((a) => outOf(under, pointAt(/** @type {import("../build/loft.js").Loft} */ (ku.loft), formOf(under), t, (a * Math.PI) / 180, 1)));
  const share = z / Math.max(1e-6, half[2] - under.at[2]);
  return { ...spot, point: /** @type {Vec3} */ ([top[0], ku.loft.carve ? top[1] : top[1] - 0.12 * share * share * under.size[1], under.at[2] + z]), normal: /** @type {Vec3} */ ([0, 1, 0]) };
}

/**
 * Set a piece down on another: a point of its skin and which way that faces.
 * @param {Piece} was @param {{ point: Vec3, normal: Vec3, on: number, sym: number, hub?: [number, number] }} spot
 * @param {readonly Piece[]} others the rest of the vehicle @param {boolean} fresh whether it comes from the palette
 * @returns {Piece}
 */
export function setDown(was, spot, others, fresh) {
  const k = kindOf(was.kind);
  const { point, normal, on, sym } = spot;
  if (sym < 3 && point[2] < 0) {
    // On the left it is worked out as on the right, and seen in the mirror.
    const seen = others.map((p) => ({ ...p, at: /** @type {Vec3} */ ([p.at[0], p.at[1], -p.at[2]]) }));
    const there = setDown(was, { ...spot, point: [point[0], point[1], -point[2]], normal: [normal[0], normal[1], -normal[2]] }, seen, fresh);
    return sym === 0 && there.at[2] > 0 ? { ...there, sym: -1 } : there;
  }
  const s = was.size[0];
  const put = (/** @type {Vec3} */ at, /** @type {import("../build/turn.js").Quat} */ turn) => {
    /** @type {Piece} */
    const p = { ...was, at, turn: was.own ? normalise(mul(turn, was.own)) : turn, on, sym };
    delete p.hub;
    return tidy(p, k);
  };
  if (k.way === "side" && sym < 3) {
    const under = others.find((p) => p.id === on);
    const ku = under && kindOf(under.kind);
    const at = /** @type {Vec3} */ ([point[0], point[1], point[2] + (k.sink ?? 0) * s]);
    if (k.foot) {
      const reach = (k.box?.[1] ?? 0) * s;
      const level = others.filter((p) => kindOf(p.kind).foot && p.id !== was.id).map(footOf)[0];
      // A new one is hung by the foot of the body; all of them reach the same ground.
      if (fresh && level === undefined && under && ku) at[1] = under.at[1] - halfOf(under, ku)[1] * 0.75;
      else if (level !== undefined && (fresh || Math.abs(at[1] - reach - level) < LEVEL)) at[1] = level + reach;
      if (under && ku?.loft) at[2] = Math.min(at[2], sideOf(under, ku, point, at[1]) + (k.sink ?? 0) * s);
    }
    return put(at, [0, 0, 0, 1]);
  }
  if (k.way === "stand") return plumb(settle(was, k, sym < 3 ? onDeck(spot, others) : spot), normal);
  if (k.way === "hang" && sym < 3) {
    const at = /** @type {Vec3} */ ([...point]);
    if (at[2] < 0.12) at[2] = 0;
    return put(at, [0, 0, 0, 1]);
  }
  if (k.way === "tail" && sym < 3) {
    const back = normal[0] < -0.6;
    const ends = Math.abs(normal[0]) > 0.6;
    // Further out along a side than behind, but never so far that it no longer touches what it is on.
    const touches = 0.75 * s * Math.max(...normal.map((v, i) => Math.abs(v) * (k.box?.[i] ?? 0)));
    const out = Math.min((k.sink ?? 0) * s * (ends ? 1 : 1.7), touches);
    const at = /** @type {Vec3} */ (point.map((v, i) => v + normal[i] * out));
    if (at[2] < 0.12) at[2] = 0;
    // An engine or a rudder looks ahead from anywhere; an airscrew behind a body pushes.
    return put(at, FACES_OUT.has(k.kind) && back ? facing([-1, 0, 0], [0, 1, 0]) : [0, 0, 0, 1]);
  }
  return settle(was, k, spot);
}

/**
 * Put a changed piece back among the others: what rests on it goes along, and a wheel made bigger goes on standing on
 * the same ground.
 * @param {readonly Piece[]} pieces @param {Piece} now @param {VehicleKind} bay
 * @returns {Piece[]}
 */
export function carryVehicle(pieces, now, bay) {
  const was = pieces.find((p) => p.id === now.id);
  if (was && kindOf(now.kind).foot && was.size[0] !== now.size[0] && now.at === was.at) now = { ...now, at: [now.at[0], now.at[1] + footOf(was) - footOf(now), now.at[2]] };
  return carry(pieces, inBay(now, bay), kindOf);
}

// ---- As text ---------------------------------------------------------------------------------------------------

const reader = new Reader("vehicle");

/** A design as a short text, for a link or to keep. @param {VehicleDesign} d */
export const packVehicle = (d) => JSON.stringify([1, d.kind, d.name, d.frame, packPieces(d.pieces, kindOf), d.paint]);

/** The design in a text, whoever wrote it: throws if it is not one. @param {string} text @returns {VehicleDesign} */
export function unpackVehicle(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data[0] !== 1 || !Object.hasOwn(VEHICLES, data[1]) || !Object.hasOwn(FRAMES, data[3])) reader.refuse();
  const bay = VEHICLES[/** @type {Realm} */ (data[1])];
  const pieces = reader.pieces(data[4], { isKind: isVehiclePart, most: PIECES_MOST, far: 9, size: 9 }).map((p) => inBay(p, bay));
  const paint = data[5] ?? {};
  return {
    key: "own",
    kind: bay.kind,
    name: String(data[2]).slice(0, 24) || "Vehicle",
    note: "",
    frame: data[3],
    pieces,
    paint: { main: reader.colour(paint.main), second: reader.colour(paint.second), glow: reader.colour(paint.glow), finish: String(paint.finish).slice(0, 20) },
  };
}
