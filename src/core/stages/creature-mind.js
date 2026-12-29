// @ts-check
// What a wild creature does next. Each option is scored from its needs (hunger, fear, tiredness, readiness to breed) and
// from what it senses; it takes the best, and holds to what it is doing until another beats it by a margin. How much each
// option is worth to it comes from its genes (taste, sociality, wits) and its body (mouth, size, pace, sight), never from a
// species or a role: a creature hunts because meat pays it well and what it sees looks catchable.
//
// Called a few times a second for each creature, staggered. Allocates nothing.

import { GREET_WITHIN, MINGLE_HUNGER, MINGLE_WITHIN, SHOW_RANGE, atEase, bears, cowed, display, greet, mingle } from "./creature-company.js";
import { HOLDS, weightOf } from "./creature-grips.js";
import { YOUNG } from "./creature-nests.js";
import { DO, TISSUE } from "./creature-agents.js";
import { FOOD_CELL } from "./creature-food.js";
import { MAX_QUERY } from "./creature-ground.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

/** Looks closer than this (squared) are one's own kind. */
export const KIN2 = 0.27 ** 2;
/** Another option must beat the present one by this much. */
const HOLD = 1.25;
/** Anything this close is noticed whichever way one faces, metres. */
const FEEL = 4;
/** How much sooner a creature sees one that walks than one that creeps up on it, or lies still. */
const CREEPING = 0.4;
const LYING = 0.6;
/** How much less far one is seen, and how much less it is scented and felt near by, when wholly hidden among plants. */
const UNSEEN = 0.85;
const UNSCENTED = 0.7;
/** With young at the nest: how far off the grown range freely, over how much further the pull home comes to its full, metres. */
const RANGES = 22;
const PULL = 22;
/**
 * How full a grown creature must be to share its food with the young of its nest, and what it keeps for itself. A hatchling's
 * whole store is a tenth of its parent's, so even a hungry one can spare a meal.
 */
const SHARES = 0.32;
export const KEEPS = 0.22;
/** How far a frightened young one runs for a hiding place, metres. */
const TO_COVER = 9;
/** Head down feeding, or asleep, a creature sees this share as far. */
const FEEDING_SIGHT = 0.6;
const RESTING_SIGHT = 0.5;
/** Out of breath past this a hunter gives up the chase. */
const SPENT = 0.03;
/** Seconds a hunter gathers itself, in plain sight, before it breaks cover. */
export const GATHERS = 0.6;
/** Hunters close to within this many seconds of a burst before they break cover. */
const POUNCE = 3.2;
/** How far carrion is smelled, and how far a hungry meat eater can follow the scent of the living, metres. */
export const SMELL = 40;
export const SCENT = 50;
/** How near its nest a young one keeps, and how far from theirs the grown come back to guard, metres. */
const YARD = 12;
const GUARD = 30;
/** How long a young one's cry for food is remembered, seconds. */
const CRY_MEMORY = 25;
/** How near its leader a follower keeps, metres, and how much more dangerous each follower at hand makes a hunter. */
const BESIDE = 5;
const PACK = 0.45;
/** How much less a creature minds a meat eater that never harmed its kin and is not after it, and more one that did. */
const UNHARMED = 0.55;
const GRUDGED = 1.4;
/** How far off a carcass is worth dragging home from, how near the nest is near enough, metres, and the heaviest for its hauler's weight. */
const HAULS = 60;
const AT_HOME = 5;
const HAULED = 1.4;
/** How much one wants to keep company: at first, by its sociality, and once it is at it. With more to fear than this it does neither. */
const MINGLE = 0.95;
const MINGLING = 0.95;
const UNEASY = 0.12;
/** How long a call is remembered, seconds. */
export const CALL_MEMORY = 14;

/** @param {number} v */
const unit = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * What a creature could do to another in a fight: its bite against the other's hide and hit points.
 * @param {import("./creature-agents.js").CreatureStore} A
 * @param {number} i
 * @param {number} j
 */
export function strength(A, i, j) {
  const deals = (A.bite[i] * (1 - 0.75 * A.defence[j])) / A.toughness[j];
  const takes = (A.bite[j] * (1 - 0.75 * A.defence[i])) / A.toughness[i];
  return deals / (deals + takes + 1e-9);
}

/** How far a creature sees now, metres: less while small, feeding or asleep. @param {import("./creature-agents.js").CreatureStore} A @param {number} i */
export const sightOf = (A, i) => A.sight[i] * (0.75 + 0.25 * A.size[i]) * (A.eating[i] ? FEEDING_SIGHT : A.doing[i] === DO.rest ? RESTING_SIGHT : 1);

/**
 * Whether one creature notices another: near by it feels and scents it, further off it must see it.
 * @param {import("./creature-agents.js").CreatureStore} A
 * @param {number} i who looks @param {number} j at whom
 * @param {number} dx from the one to the other, metres @param {number} dy @param {number} d how far that is
 * @param {number} sight see `sightOf`
 */
export function notices(A, i, j, dx, dy, d, sight) {
  if (d <= FEEL * (1 - UNSCENTED * A.hidden[j])) return true;
  const does = A.doing[j];
  const seen = sight * Math.min(1, 0.45 + A.length[j] * A.size[j]) * (does === DO.stalk ? CREEPING : does === DO.rest ? LYING : 1) * (1 - UNSEEN * A.hidden[j]);
  return d <= seen && (dx * Math.cos(A.heading[i]) + dy * Math.sin(A.heading[i])) / d >= A.view[i];
}

/**
 * Decide what creature `i` does, and write it into its state.
 * @param {CreatureStage} s
 * @param {number} i
 */
export function think(s, i) {
  const { agents: A, near, food, carcasses: C } = s;
  const x = A.x[i];
  const y = A.y[i];
  const was = A.doing[i];
  const sight = sightOf(A, i);
  const hunger = 1 - unit(A.energy[i] / A.store[i]);
  const meatLove = A.meat[i] * (0.15 + 0.85 * A.taste[i]);
  const plantLove = A.plant[i] * (1 - 0.8 * A.taste[i]);

  // ---- Who is about ----
  const hunting = meatLove > 0.25 && hunger > 0.25;
  let trail = -1;
  let trailWorth = 0;
  const found = s.grid.gather(x, y, Math.min(MAX_QUERY, Math.max(FEEL, sight, hunting ? SCENT : 0)), A.x, A.y, near);
  let fear = 0;
  let fromX = 0;
  let fromY = 0;
  let kin = 0;
  let kinX = 0;
  let kinY = 0;
  let prey = -1;
  let preyWorth = 0;
  let mate = -1;
  let mateNear = Infinity;
  let foe = -1;
  let foeWorth = 0;
  const ready = s.isReady(i);
  const { nests } = s;
  const home = nests.homeOf(s, i);
  const homeFar = home >= 0 ? Math.hypot(nests.x[home] - x, nests.y[home] - y) : Infinity;
  const isYoung = A.growth[i] < YOUNG;
  const guards = home >= 0 && !isYoung && homeFar < GUARD && nests.brood[home] > 0;
  const canGive = home >= 0 && !isYoung && A.energy[i] > A.store[i] * (was === DO.feed ? KEEPS + 0.02 : SHARES);
  const leader = A.leader[i] ? s.slotOf(A.leader[i]) : -1;
  // Those who hunt together dare more: the followers near by count in a fight, for the leader and for each of them.
  let pack = 0;
  let greetable = false;
  /** Whom it might keep company with, and how near that one is. */
  let friend = -1;
  let friendNear = MINGLE_WITHIN;
  const seeks = A.mingleWait[i] <= 0 && hunger < MINGLE_HUNGER && atEase(A, i);
  let hungryOne = -1;
  let hungriest = 0.8;
  let fedOne = -2;
  for (let k = 0; k < found; k++) {
    const j = near.index[k];
    if (j === i || !A.alive[j]) continue;
    const dx = near.dx[k];
    const dy = near.dy[k];
    const d = Math.sqrt(near.d2[k]) + 1e-6;
    if (!notices(A, i, j, dx, dy, d, sight)) {
      // Out of sight, but on the wind: something to follow up, if it could be beaten.
      if (hunting && A.unlike(i, j) >= KIN2 && strength(A, i, j) > 0.5) {
        const worth = Math.min(1, A.mass[j] / A.mass[i] + 0.2) * (1 - d / (SCENT + 15)) * (1 - UNSCENTED * A.hidden[j]);
        if (worth > trailWorth) {
          trailWorth = worth;
          trail = j;
        }
      }
      continue;
    }
    const nearness = 1 - Math.min(1, d / (sight + 1));
    if (A.unlike(i, j) < KIN2) {
      // One being fed is fed full before another, or it would run from mouth to mouth and fill none.
      const mid = was === DO.feed && A.goalId[i] === A.id[j] && A.energy[j] < A.store[j] * 0.9;
      if (canGive && hungryOne !== fedOne && A.growth[j] < YOUNG && A.homeId[j] === A.homeId[i] && (mid || A.energy[j] / A.store[j] < hungriest)) {
        if (mid) fedOne = j;
        hungriest = Math.min(0.5, A.energy[j] / A.store[j]);
        hungryOne = j;
      }
      if (d < 15 && (A.leader[j] === A.id[i] || (leader >= 0 && (j === leader || A.leader[j] === A.leader[i])))) pack++;
      // One that a person plays is left alone unless it stands about.
      if (seeks && d < friendNear && A.mingles[j] <= 0 && A.mingleWait[j] <= 0 && atEase(A, j) && (j !== s.person || (A.speed[j] < 0.1 && A.pace[j] === 0))) {
        friendNear = d;
        friend = j;
      }
      if (d < GREET_WITHIN && !A.leader[j] && A.growth[j] > 0.9) greetable = true;
      kin++;
      kinX += dx;
      kinY += dy;
      // Fear is catching, among those who keep together.
      if (A.doing[j] === DO.flee && A.id[j] !== A.id[i]) {
        const caught = 0.5 * A.social[i] * nearness;
        if (caught > fear) {
          fear = caught;
          fromX = -Math.cos(A.heading[j]) * d;
          fromY = -Math.sin(A.heading[j]) * d;
        }
      }
      if (ready && d < mateNear && A.sameKind(i, j) && s.isReady(j)) {
        mateNear = d;
        mate = j;
      }
      // One's own under attack: stand by it if the attacker can be beaten together.
      if (A.sinceBitten[j] < 4 && A.social[i] > 0.3) {
        const b = s.slotOf(A.biterId[j]);
        if (b >= 0) {
          const worth = A.social[i] * unit(strength(A, i, b) * 1.6) * 0.9;
          if (worth > foeWorth) {
            foeWorth = worth;
            foe = b;
          }
        }
      }
      continue;
    }
    const edge = strength(A, i, j);
    // How dangerous it looks: a meat eater's mouth on a body that would win, closing in, or one that has bitten already.
    const after = A.goalId[j] === A.id[i] && (A.doing[j] === DO.chase || A.doing[j] === DO.stalk);
    const bit = A.biterId[i] === A.id[j] && A.sinceBitten[i] < 8;
    const known = bears(A, i, j) ? GRUDGED : after ? 1 : UNHARMED;
    const menace = (1 - edge) * A.meat[j] * (0.2 + 0.8 * A.taste[j]) * (after ? 1.5 : 0.75) * known * (0.15 + 0.85 * nearness) * (bit ? 2 : 1);
    if (menace > fear) {
      fear = menace;
      fromX = dx;
      fromY = dy;
    }
    if (A.shows[j] > 0 && d < SHOW_RANGE) {
      let beside = 0;
      for (let q = 0; q < found; q++) {
        const m = near.index[q];
        if (m !== j && A.alive[m] && (A.x[m] - A.x[j]) ** 2 + (A.y[m] - A.y[j]) ** 2 < 64 && A.unlike(j, m) < KIN2) beside++;
      }
      const c = cowed(A, i, j, beside);
      if (c > fear) {
        fear = c;
        fromX = dx;
        fromY = dy;
      }
    }
    // A meat eater by the nest is driven off, if it can be.
    if (guards && A.meat[j] * A.taste[j] > 0.25 && Math.hypot(A.x[j] - nests.x[home], A.y[j] - nests.y[home]) < YARD) {
      const worth = (0.3 + 0.7 * A.social[i]) * unit(edge * 1.6) * 0.9;
      if (worth > foeWorth) {
        foeWorth = worth;
        foe = j;
      }
    }
    // What it would be worth as a meal: enough meat, a fight that can be won, and legs that can catch it.
    const odds = Math.min(1, edge * (1 + PACK * Math.min(3, pack)));
    if (meatLove > 0.12 && odds > 0.45) {
      const meal = unit((A.mass[j] * TISSUE) / (A.store[i] * 0.4));
      const gain = A.sprint[i] * Math.sqrt(A.size[i]) - A.sprint[j] * Math.sqrt(A.size[j]);
      const reachable = unit(0.5 + gain * 0.35) * (0.4 + 0.6 * nearness) * unit(A.breath[i] * 1.5);
      const worth = meatLove * meal * unit((odds - 0.35) * 2) * reachable * (A.goalId[i] === A.id[j] ? 1.3 : 1);
      if (worth > preyWorth) {
        preyWorth = worth;
        prey = j;
      }
    }
  }
  // Many together fear less, and watch for each other.
  if (kin > 0) fear *= 1 - 0.35 * A.social[i] * unit(kin / 6);

  // ---- What each option is worth ----
  let best = DO.wander;
  let want = 0.06;
  let gx = A.goalX[i];
  let gy = A.goalY[i];
  let goal = -1;
  let goalId = 0;
  let pace = 0.7;
  /** Whether an option beats the best so far; the present one is held to. @param {number} option @param {number} worth */
  const beats = (option, worth) => {
    const w = option === was ? worth * HOLD : worth;
    if (w <= want) return false;
    want = w;
    best = option;
    goal = -1;
    goalId = 0;
    return true;
  };

  const hungry = hunger * (0.4 + hunger);
  // With young at home, one that has eaten goes back to share it, the surer the fuller it is.
  const drawn = !isYoung && home >= 0 && nests.brood[home] > 0 ? unit((homeFar - RANGES) / PULL) : 0;
  if (drawn > 0 && canGive && beats(DO.home, (0.8 + 0.7 * A.social[i]) * drawn * unit((0.7 - hunger) * 3))) {
    gx = nests.x[home];
    gy = nests.y[home];
    pace = 1.1;
  }
  if (plantLove > 0.08 && hunger > 0.08 && food.find(x, y, 9 + Math.min(24, sight), A.reach[i] * A.size[i], A.digests[i], A.store[i] * 0.6, A.walk[i], Math.max(1, A.intake[i] * A.plant[i] * A.size[i] * A.size[i]))) {
    const f = food.found;
    if (beats(DO.graze, hungry * plantLove * 1.5 * (0.35 + 0.65 * f.value))) {
      goal = f.cell;
      // Not all at the middle of a square: each comes to it from its own side.
      const side = (A.id[i] % 7) / 7 * Math.PI * 2;
      const k = food.forage && food.fruitAt(f.cell, A.reach[i] * A.size[i]) > 60 ? food.forage.at(f.cell) : -1;
      // To fruit it goes right up.
      const off = k >= 0 ? A.radius[i] * 0.7 + 0.55 : FOOD_CELL * 0.3;
      gx = (k >= 0 && food.forage ? food.forage.x[k] : f.x) + Math.cos(side) * off;
      gy = (k >= 0 && food.forage ? food.forage.y[k] : f.y) + Math.sin(side) * off;
      pace = 0.9;
    }
  }
  if (meatLove > 0.08 && hunger > 0.08) {
    for (let c = 0; c < C.capacity; c++) {
      if (C.energy[c] <= 0) continue;
      const d = Math.hypot(C.x[c] - x, C.y[c] - y);
      if (d > SMELL) continue;
      if (beats(DO.scavenge, hungry * meatLove * 2.2 * unit(C.energy[c] / (A.store[i] * 0.2)) * (1 - 0.6 * (d / SMELL)))) {
        goal = c;
        gx = C.x[c];
        gy = C.y[c];
        pace = 1.1;
      }
    }
  }
  // With young at the nest, one that has eaten takes them the rest of it, and leaves it there.
  if (meatLove > 0.2 && !isYoung && home >= 0 && nests.brood[home] > 0 && homeFar < HAULS) {
    const holding = A.holds[i] === HOLDS.carcass ? A.held[i] : -1;
    for (let c = 0; c < C.capacity; c++) {
      if (C.energy[c] <= A.store[i] * 0.06 || (holding >= 0 ? c !== holding : C.holder[c])) continue;
      const d = Math.hypot(C.x[c] - x, C.y[c] - y);
      const far = Math.hypot(C.x[c] - nests.x[home], C.y[c] - nests.y[home]);
      const w = weightOf(C, c) / A.mass[i];
      if (d > SMELL * 0.5 || far < (holding >= 0 ? AT_HOME * 0.6 : AT_HOME * 2) || w > HAULED) continue;
      if (beats(DO.haul, (0.75 + 0.7 * A.social[i]) * unit((0.72 - hunger) * 3) * (1 - 0.4 * (w / HAULED)) * (1 - d / SMELL))) {
        goal = c;
        gx = holding >= 0 ? nests.x[home] : C.x[c];
        gy = holding >= 0 ? nests.y[home] : C.y[c];
        pace = 1.1;
      }
    }
  }
  if (meatLove > 0.08 && hunger > 0.15) {
    const E = nests.eggs;
    for (let e = 0; e < E.capacity; e++) {
      if (!E.id[e] || E.carrier[e]) continue;
      const d = Math.hypot(E.x[e] - x, E.y[e] - y);
      if (d > sight || nests.unlike(A, i, e) < KIN2) continue;
      if (beats(DO.raid, hungry * meatLove * 2 * unit(E.energy[e] / (A.store[i] * 0.15)) * (1 - 0.6 * (d / (sight + 1))))) {
        goal = e;
        gx = E.x[e];
        gy = E.y[e];
        pace = 1;
      }
    }
  }
  if (prey >= 0 && hunger > 0.2) {
    const d = Math.hypot(A.x[prey] - x, A.y[prey] - y);
    const pounce = d < Math.max(2, A.sprint[i] * POUNCE) || (was === DO.chase && A.goalId[i] === A.id[prey]);
    // Spent, it lets this one go rather than trot after it.
    const spent = was === DO.chase && A.breath[i] < SPENT;
    if (!spent && beats(pounce ? DO.chase : DO.stalk, hungry * preyWorth * 4.5 * (was === DO.stalk ? HOLD : 1))) {
      goal = prey;
      goalId = A.id[prey];
      gx = A.x[prey];
      gy = A.y[prey];
      pace = pounce ? 9 : 0.8;
    }
  }
  if (trail >= 0 && beats(DO.stalk, hungry * meatLove * trailWorth * 1.6)) {
    // The scent gives a way to go, not a creature to run at: it is followed afresh at each thought.
    gx = A.x[trail];
    gy = A.y[trail];
    pace = 1;
  }
  // Eggs go home before anything but flight.
  if (A.carrying[i] && home >= 0 && beats(DO.nest, 0.85)) {
    gx = nests.x[home];
    gy = nests.y[home];
    pace = 1.1;
  }
  if (isYoung && home >= 0 && beats(DO.home, 0.7 * unit((homeFar - YARD) / YARD))) {
    gx = nests.x[home];
    gy = nests.y[home];
    pace = 1.1;
  }
  // A young one of the nest cried for food, somewhere out of sight.
  if (hungryOne < 0 && canGive && A.cried[i] && A.sinceHeard[i] < CRY_MEMORY) {
    const c = s.slotOf(A.cried[i]);
    if (c >= 0 && A.growth[c] < YOUNG && A.energy[c] / A.store[c] < hungriest) {
      hungryOne = c;
      hungriest = Math.min(hungriest, 0.4);
    }
  }
  if (isYoung && home >= 0 && hunger > 0.72 && A.callWait[i] <= 0) s.call(i);
  if (hungryOne >= 0 && beats(DO.feed, (0.4 + 0.7 * A.social[i]) * (1 - hungriest) * 1.4)) {
    goal = hungryOne;
    goalId = A.id[hungryOne];
    gx = A.x[hungryOne];
    gy = A.y[hungryOne];
    pace = 1;
  }
  if (ready) {
    if (mate >= 0 && beats(DO.court, 0.75)) {
      goal = mate;
      goalId = A.id[mate];
      gx = A.x[mate];
      gy = A.y[mate];
      pace = 1.1;
    } else if (mate < 0 && beats(DO.court, 0.42)) {
      // Nobody in sight: go to the last call heard, or call and look about.
      if (A.sinceHeard[i] < CALL_MEMORY) {
        gx = A.heardX[i];
        gy = A.heardY[i];
        pace = 1.1;
      } else {
        s.call(i);
        gx = A.goalX[i];
        gy = A.goalY[i];
        pace = 0.8;
      }
    }
  } else if (!A.cried[i] && A.sinceHeard[i] < CALL_MEMORY && meatLove > 0.3 && hunger > 0.4 && beats(DO.stalk, hungry * meatLove * 0.5)) {
    // A stranger's call is a meal's whereabouts to a hungry hunter.
    gx = A.heardX[i];
    gy = A.heardY[i];
    pace = 0.9;
  }
  if (kin > 0) {
    const away = Math.hypot(kinX / kin, kinY / kin);
    if (beats(DO.herd, 0.4 * A.social[i] * unit((away - 5) / 15))) {
      gx = x + kinX / kin;
      gy = y + kinY / kin;
      pace = 0.9;
    }
  }
  const mingler = A.mingles[i] > 0 ? s.slotOf(A.mingler[i]) : -1;
  if (fear > UNEASY || A.sinceBitten[i] < 2) A.mingles[i] = 0;
  else if (mingler >= 0 ? beats(DO.mingle, MINGLING) : friend >= 0 && beats(DO.mingle, MINGLE * A.social[i] * (1 - hunger))) {
    goal = mingler >= 0 ? mingler : friend;
    goalId = A.id[goal];
    gx = A.x[goal];
    gy = A.y[goal];
    pace = 0.8;
  }
  const tired = Math.max(A.fatigue[i], 0.8 * (1 - A.breath[i]));
  if (beats(DO.rest, tired * tired * 1.1 * (1 - 0.6 * hunger) + (1 - unit(A.health[i] / A.toughness[i])) * 0.35)) {
    gx = x;
    gy = y;
    pace = 0;
  }
  // Setting out to hunt, or with young to guard, a sociable one asks others along.
  if (greetable && !A.leader[i] && A.greetWait[i] <= 0 && A.social[i] > 0.35 && (best === DO.stalk || best === DO.chase || (foe >= 0 && guards))) greet(s, i);
  if (leader >= 0) {
    const quarry = A.doing[leader] === DO.chase || A.doing[leader] === DO.defend ? A.goal[leader] : -1;
    const d = Math.hypot(A.x[leader] - x, A.y[leader] - y);
    // What the leader goes for, they go for; else they keep by it, and feed there.
    if (quarry >= 0 && A.alive[quarry] && A.id[quarry] === A.goalId[leader] && A.unlike(i, quarry) >= KIN2 && beats(A.doing[leader], 0.8)) {
      goal = quarry;
      goalId = A.id[quarry];
      gx = A.x[quarry];
      gy = A.y[quarry];
      pace = 9;
    } else if (beats(DO.follow, 0.6 * unit((d - BESIDE) / BESIDE))) {
      gx = A.x[leader];
      gy = A.y[leader];
      pace = d > 15 ? 9 : 1.1;
    }
  }
  if (foe >= 0 && foeWorth > want && A.showWait[i] <= 0 && Math.hypot(A.x[foe] - x, A.y[foe] - y) < SHOW_RANGE * 0.8 && Math.hypot(A.x[foe] - x, A.y[foe] - y) > 2 && display(s, i) && beats(DO.show, foeWorth)) {
    // First it makes itself big; the bite comes after.
    gx = A.x[foe];
    gy = A.y[foe];
    pace = 0;
  } else if (foe >= 0 && beats(DO.defend, foeWorth)) {
    goal = foe;
    goalId = A.id[foe];
    gx = A.x[foe];
    gy = A.y[foe];
    pace = 9;
  }
  // Fear outweighs hunger once it is real; the starving take more risks, and the quick-witted judge it more finely.
  if (fear > 0.1 + 0.12 * A.wits[i] && beats(DO.flee, fear * (2.4 - 1.1 * hunger))) {
    const d = Math.hypot(fromX, fromY) + 1e-6;
    const still = A.hidden[i] > 0.4;
    // A young one cannot outrun much: it makes for leaves to hide in, unless what it fears is upon it or nearer to them.
    if (isYoung && d > FEEL && (still || (s.cover.find(x, y, Math.min(TO_COVER, d), A.reach[i] * A.size[i], A.length[i] * A.size[i]) && Math.hypot(s.cover.found.x - x - fromX, s.cover.found.y - y - fromY) > s.cover.found.far))) {
      best = DO.hide;
      gx = still ? x : s.cover.found.x;
      gy = still ? y : s.cover.found.y;
      pace = still ? 0 : 9;
    } else {
      s.wayOut(i, -fromX / d, -fromY / d);
      gx = s.out[0];
      gy = s.out[1];
      pace = fear > 0.22 ? 9 : 1.2;
    }
  }
  if (best === DO.wander) {
    // On to somewhere else, once there or tired of trying.
    if (was !== DO.wander || Math.hypot(gx - x, gy - y) < 3 || s.minds.chance(0.02)) {
      const turn = A.heading[i] + s.minds.normal() * 0.9;
      s.wayOut(i, Math.cos(turn), Math.sin(turn));
      gx = s.out[0];
      gy = s.out[1];
    }
    pace = 0.55 + 0.35 * hunger;
  }

  if (best === DO.mingle && A.mingles[i] <= 0) {
    mingle(s, i, friend);
    // The other is asked at once, and this one goes on as it has just decided.
    A.nextThought[i] = 1;
  }
  if (best === DO.chase && was !== DO.chase && !A.leader[i]) A.gathers[i] = GATHERS;
  A.doing[i] = best;
  A.want[i] = want;
  A.goalX[i] = gx;
  A.goalY[i] = gy;
  A.goal[i] = goal;
  A.goalId[i] = goalId;
  A.pace[i] = pace;
}
