// @ts-check
// Going on as kin (the user, 2026-12-22): when a person's creature dies they wake as a living relative, the youngest at its
// nest first, then the nearest elsewhere, then whatever hatches next from its kind's eggs. With none left, the line is over.

import { redesign } from "./creature-species.js";
import { select } from "./creature-steps.js";

/** @typedef {import("./creature.js").CreatureStage} CreatureStage */

export class Kin {
  constructor() {
    /** What the last of a person's creatures was, to know its kin by. */
    this.line = -1;
    this.homeId = 0;
    this.x = 0;
    this.y = 0;
    /** The egg a person waits for (its id), 0 for none. */
    this.egg = 0;
    /** Whether a person's line has ended. */
    this.over = false;
  }

  /** A person's creature is about to die. @param {CreatureStage} s @param {number} i */
  remember(s, i) {
    const A = s.agents;
    this.line = A.lineage[i];
    this.homeId = A.homeId[i];
    this.x = A.x[i];
    this.y = A.y[i];
  }

  /** Find who a person goes on as. @param {CreatureStage} s */
  inherit(s) {
    const A = s.agents;
    let heir = -1;
    let best = Infinity;
    for (let j = 0; j < A.highWater; j++) {
      if (!A.alive[j] || A.lineage[j] !== this.line) continue;
      // Nestmates come first, the youngest of them before the rest; others by how near they are.
      const worth = this.homeId && A.homeId[j] === this.homeId ? A.growth[j] - 10 : Math.hypot(A.x[j] - this.x, A.y[j] - this.y);
      if (worth >= best) continue;
      best = worth;
      heir = j;
    }
    this.egg = 0;
    s.playerId = heir >= 0 ? A.id[heir] : 0;
    if (heir >= 0) this.change(s);
    if (heir >= 0) return s.tell({ type: "heir", id: A.id[heir], x: A.x[heir], y: A.y[heir] });
    const E = s.nests.eggs;
    let oldest = -1;
    for (let e = 0; e < E.capacity; e++) if (E.id[e] && !E.carrier[e] && E.lineage[e] === this.line && (oldest < 0 || E.age[e] > E.age[oldest])) oldest = e;
    if (oldest >= 0) this.egg = E.id[oldest];
    else {
      this.over = true;
      s.tell({ type: "over", x: this.x, y: this.y });
    }
  }

  /** What the line was selected for in the generations gone by, and the new body a person shaped for it, come with the one they go on as. @param {CreatureStage} s */
  change(s) {
    select(s);
    const d = s.design;
    if (!d) return;
    s.design = null;
    redesign(s, d.line, d.from, d.to);
    s.tell({ type: "redesign", id: s.playerId, lineage: d.line });
  }

  /** @param {CreatureStage} s @param {number} egg its id @param {number} slot who came of it */
  hatched(s, egg, slot) {
    if (egg !== this.egg) return;
    this.egg = 0;
    s.playerId = s.agents.id[slot];
    this.change(s);
    s.tell({ type: "heir", id: s.playerId, x: s.agents.x[slot], y: s.agents.y[slot] });
  }

  /** The egg waited for may be eaten: look again. @param {CreatureStage} s */
  tick(s) {
    if (!this.egg) return;
    const E = s.nests.eggs;
    for (let e = 0; e < E.capacity; e++) if (E.id[e] === this.egg) return;
    this.inherit(s);
  }
}
