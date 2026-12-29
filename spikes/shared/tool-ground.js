// @ts-check
// A line that has come as far as hands, for trying sticks and stones at once (`creature-play.html?try=tools`): its founder,
// and one of them grown with a stick by it at the foot of a fruit tree. For trying things out: the game never does this.

import { G } from "../../src/core/genome.js";
import { Rng } from "../../src/core/rng.js";
import { DESIGNS, founderOf } from "../../src/core/stages/creature-designs.js";
import { TOOL } from "../../src/core/stages/creature-tools.js";

/** An upright gatherer, quick and sociable enough for all but the last step. */
export function withHands() {
  const f = founderOf(DESIGNS.findIndex((d) => d.key === "gatherer"), new Rng("hands"));
  f.genome[G.intellect] = 0.62;
  f.genome[G.sociality] = 0.6;
  return f;
}

/** @param {import("../../src/core/stages/creature.js").CreatureStage} s @param {number} id whose */
export function handThem(s, id) {
  const A = s.agents;
  const i = s.slotOf(id);
  const { food: { forage: F }, things: T, nests: N } = s;
  if (i < 0 || !F) return;
  A.growth[i] = 1;
  A.rescale(i);
  A.health[i] = A.toughness[i];
  A.energy[i] = A.store[i] * 0.55;
  const home = N.homeOf(s, i);
  let best = -1;
  let near = Infinity;
  for (let k = 0; k < F.count; k++) {
    const d = home < 0 ? 0 : Math.hypot(F.x[k] - N.x[home], F.y[k] - N.y[home]);
    // Well inside the country, or one starts with one's back to its edge.
    if (F.tall[k] && Math.hypot(F.x[k] - s.ground.size / 2, F.y[k] - s.ground.size / 2) < 85 && d < near) [near, best] = [d, k];
  }
  if (best < 0) return;
  A.x[i] = A.prevX[i] = F.x[best] + 3;
  A.y[i] = A.prevY[i] = F.y[best];
  A.heading[i] = A.prevHeading[i] = Math.PI;
  for (const [kind, dx, dy] of [[TOOL.stick, 2.1, 0.7], [TOOL.stone, 2.6, -0.9]]) {
    const k = T.kind.findIndex((q) => q === kind);
    T.x[k] = F.x[best] + dx;
    T.y[k] = F.y[best] + dy;
  }
}
