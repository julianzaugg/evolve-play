// @ts-check
// What a person's creature knows of the food about it: the plants worth walking to, the dead it can smell and the living it
// could bring down. The same senses the wild ones choose by (`creature-mind.js`), put as answers, for the signs a person is
// shown. It reads the simulation and changes nothing that matters to it.

import { DO } from "./creature-agents.js";
import { KIN2, SCENT, SMELL, strength } from "./creature-mind.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

/** A meal: where, how far, and which (a square of plants, a carcass or a creature's slot). @typedef {{ x: number, y: number, far: number, at: number }} Meal */

/** Bodies that get less than this from a kind of food are not shown it. */
export const LIVES_ON = 0.2;
/** Plants worth stopping for, joules in a square. */
export const WORTH = 40;
/** How far plants are noticed at least, metres: greenery is seen further than a creature. */
const GREEN = 30;
/** The least chance in a fight that makes something prey. */
const ODDS = 0.5;

/** Where nobody can cross, a meal counts as so many times further off: the way round is long, but there may be nothing else. */
const ROUND = 2.5;
/** What a metre of water adds to the way: one swims slowly. */
const SWUM = 1.6;

/** How long the way is to a place, metres, as far as one can tell. @param {CreatureStage} s @param {number} i @param {number} x @param {number} y */
function wayTo(s, i, x, y) {
  const A = s.agents;
  const d = Math.hypot(x - A.x[i], y - A.y[i]);
  let wet = 0;
  for (let k = 2; k < d - 1; k += 2) {
    const [px, py] = [A.x[i] + ((x - A.x[i]) * k) / d, A.y[i] + ((y - A.y[i]) * k) / d];
    if (s.ground.isOpen(px, py)) continue;
    if (!s.ground.canCross(px, py)) return d * ROUND;
    wet += 2;
  }
  return Math.min(d * ROUND, d + wet * SWUM);
}

/** The square of plants that would pay best. @param {CreatureStage} s @param {number} i @returns {Meal | null} */
export function bestPlants(s, i) {
  const { agents: A, food } = s;
  if (A.plant[i] < LIVES_ON) return null;
  const eats = A.intake[i] * A.plant[i] * A.size[i] * A.size[i];
  const enough = Math.max(WORTH, A.store[i] - A.energy[i]);
  if (!food.find(A.x[i], A.y[i], Math.max(GREEN, A.sight[i]), A.reach[i] * A.size[i], A.digests[i], enough, A.walk[i] * Math.sqrt(A.size[i]), eats)) return null;
  const { cell, x, y } = food.found;
  return { x, y, far: Math.hypot(x - A.x[i], y - A.y[i]), at: cell };
}

/** The nearest dead body on the wind. @param {CreatureStage} s @param {number} i @returns {Meal | null} */
export function nearestCarcass(s, i) {
  const { agents: A, carcasses: C } = s;
  if (A.meat[i] < LIVES_ON) return null;
  let best = -1;
  let near = Infinity;
  for (let c = 0; c < C.capacity; c++) {
    if (C.energy[c] <= 0) continue;
    const d = Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]);
    if (d > SMELL || d >= near) continue;
    const way = wayTo(s, i, C.x[c], C.y[c]);
    if (way < near) [near, best] = [way, c];
  }
  return best < 0 ? null : { x: C.x[best], y: C.y[best], far: Math.hypot(C.x[best] - A.x[i], C.y[best] - A.y[i]), at: best };
}

/** How good a creature is to hunt: one it would beat, near, slow, hurt or not looking; 0 for none of its business. @param {CreatureStage} s @param {number} i @param {number} j @param {number} d */
function gameWorth(s, i, j, d) {
  const A = s.agents;
  // What keeps still among leaves is not to be found from afar.
  if (d > SCENT * (1 - 0.85 * A.hidden[j]) || A.unlike(i, j) < KIN2) return 0;
  const odds = strength(A, i, j);
  if (odds < ODDS) return 0;
  const runs = A.sprint[j] * Math.sqrt(A.size[j]) * (0.5 + (0.5 * A.health[j]) / A.toughness[j]);
  const slow = Math.min(1.5, (A.sprint[i] * Math.sqrt(A.size[i])) / Math.max(0.1, runs));
  const off = A.doing[j] === DO.rest || A.eating[j] ? 1.3 : 1;
  return odds * slow * slow * off * (0.3 + 0.7 * Math.min(1, A.mass[j] / A.mass[i])) * (1 - d / (SCENT + 15));
}

/**
 * The creature that would be the best thing to hunt, seen or on the wind.
 * @param {CreatureStage} s
 * @param {number} i
 * @param {number} [hunted] id of the one it is after already, which is not dropped for one hardly better
 * @returns {Meal | null}
 */
export function bestPrey(s, i, hunted = 0) {
  const A = s.agents;
  if (A.meat[i] < LIVES_ON) return null;
  let best = -1;
  let most = 0;
  let far = 0;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i) continue;
    const d = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    const worth = gameWorth(s, i, j, d) * (A.id[j] === hunted ? 1.5 : 1);
    if (worth > most && (wayTo(s, i, A.x[j], A.y[j]) <= d || worth > most * ROUND)) [most, best, far] = [worth, j, d];
  }
  return best < 0 ? null : { x: A.x[best], y: A.y[best], far, at: best };
}

/** The nearest few creatures it could bring down. @param {CreatureStage} s @param {number} i @param {number} most @returns {Meal[]} */
export function preyAbout(s, i, most) {
  const A = s.agents;
  /** @type {Meal[]} */
  const out = [];
  if (A.meat[i] < LIVES_ON) return out;
  for (let j = 0; j < A.highWater; j++) {
    if (!A.alive[j] || j === i) continue;
    const far = Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]);
    if (gameWorth(s, i, j, far) > 0) out.push({ x: A.x[j], y: A.y[j], far, at: j });
  }
  return out.sort((a, b) => a.far - b.far).slice(0, most);
}
