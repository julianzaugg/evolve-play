// @ts-check
// Things to take hold of, set out round a person's creature on the play page (`creature-play.html?try=grab`): a carcass, a
// small creature and a big one, and more as they are eaten or run away. For trying things out: the game never does this.

import { DEATH } from "../../src/core/stages/creature-agents.js";
import { KIN2 } from "../../src/core/stages/creature-mind.js";

/** @typedef {import("../../src/core/stages/creature.js").CreatureStage} CreatureStage */

/** How near one is still there to be tried, metres. */
const NEAR = 16;

/** @param {CreatureStage} s @param {boolean} [first] make the person's creature grown and fed */
export function setOut(s, first = false) {
  const A = s.agents;
  const C = s.carcasses;
  const i = s.slotOf(s.playerId);
  if (i < 0) return;
  if (first) {
    A.growth[i] = 1;
    A.rescale(i);
    A.health[i] = A.toughness[i];
    A.energy[i] = A.store[i] * 0.55;
  }
  /** One of another kind to copy, a plant eater, grown to about this weight or no more than a little heavier than it. @param {number} mass kilograms */
  const like = (mass) => {
    let best = -1;
    let off = Infinity;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || A.unlike(i, j) < KIN2) continue;
      const d = Math.abs(Math.log(A.adultMass[j] / mass)) + (A.meat[j] > A.plant[j] ? 2 : 0);
      if (d < off) [off, best] = [d, j];
    }
    return best;
  };
  /** Put one down a little way off. @param {number} mass @param {number} turn from where it faces, radians @param {number} far */
  const put = (mass, turn, far) => {
    const j = like(mass);
    if (j < 0) return -1;
    for (let k = 0; k < 12; k++) {
      const a = A.heading[i] + turn + k * 0.5;
      const [x, y] = [A.x[i] + Math.cos(a) * far, A.y[i] + Math.sin(a) * far];
      if (!s.ground.isOpen(x, y)) continue;
      const growth = Math.max(0.05, Math.min(1, mass / A.adultMass[j]));
      return A.spawn({ genome: A.genomeOf(j), anatomy: A.anatomyOf(j), x, y, heading: a + 1.4, lineage: A.lineage[j], growth, fed: 0.8 });
    }
    return -1;
  };
  const about = (/** @type {number} */ from, /** @type {number} */ to) => {
    for (let j = 0; j < A.highWater; j++) {
      const w = A.mass[j] / A.mass[i];
      if (j !== i && A.alive[j] && w > from && w < to && A.unlike(i, j) >= KIN2 && Math.hypot(A.x[j] - A.x[i], A.y[j] - A.y[i]) < NEAR) return true;
    }
    return false;
  };
  let lies = false;
  for (let c = 0; c < C.capacity; c++) if (C.energy[c] > C.full[c] * 0.2 && Math.hypot(C.x[c] - A.x[i], C.y[c] - A.y[i]) < NEAR) lies = true;
  if (!lies) {
    const j = put(A.mass[i] * 0.8, 0, first ? 2.4 : 7);
    if (j >= 0) s.die(j, DEATH.aged);
  }
  if (!about(0.02, 0.3)) put(A.mass[i] * 0.15, 0.9, first ? 3.5 : 9);
  if (!about(1, 9)) put(A.mass[i] * 2, -0.9, first ? 5 : 10);
}
