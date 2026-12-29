// @ts-check
// A brood just laid, for trying the redesign at once (`creature-play.html?try=brood`): the person's creature grown, a mate of
// its kind beside it, a clutch in its nest, and a few other lines met. For trying things out: the game never does this.

import { conceive } from "../../src/core/stages/creature-breeding.js";
import { Rng } from "../../src/core/rng.js";

/** @typedef {import("../../src/core/stages/creature.js").CreatureStage} CreatureStage */

/** @param {CreatureStage} s @returns {boolean} whether there is a clutch */
export function broodReady(s) {
  const A = s.agents;
  const i = s.slotOf(s.playerId);
  if (i < 0) return false;
  const me = { genome: A.genomeOf(i), anatomy: A.anatomyOf(i), style: A.style[i] };
  const j = A.spawn({ ...conceive(me, me, new Rng(`${s.seed}/mate`)), x: A.x[i] + A.radius[i] * 2.5, y: A.y[i], heading: 3, lineage: A.lineage[i], growth: 1 });
  for (const k of [i, j]) {
    if (k < 0) return false;
    A.growth[k] = 1;
    A.rescale(k);
    A.health[k] = A.toughness[k];
    A.energy[k] = A.store[k];
    A.breedWait[k] = 0;
  }
  let met = 0;
  for (let k = 0; k < A.highWater && met < 3; k++) {
    if (!A.alive[k] || A.lineage[k] === A.lineage[i] || s.known.met.has(A.lineage[k])) continue;
    s.known.learn(s, A.lineage[k], new Float32Array(A.anatomyOf(k)), A.x[i], A.y[i]);
    met++;
  }
  s.person = i;
  s.breed(i, j);
  if (s.nests.homeOf(s, i) < 0) s.makeHome(i);
  const home = s.nests.homeOf(s, i);
  if (!A.carrying[i] || home < 0) return false;
  s.nests.lay(s, i, home);
  return true;
}
