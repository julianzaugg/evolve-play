// @ts-check
// Calling a mate: how the player reaches the Cell editor, as in Spore (docs/design/cell-editor.md). Eating only
// ever grows the line; to change its parts the player calls, a relative of its own line answers from some way
// off and swims slowly towards the call, and when the two have touched for a moment they trade genes: ciliates'
// conjugation, which makes no young but remakes the cells that do it. So the editor opens when the player wants
// it and has made the trip, never because a bar filled up.
// This holds the call's state (plain numbers, so a save keeps it) and its timings; the stage finds and steers
// the mate (`CellStage.callMate`, `CellStage.court`).

/** Seconds the two must stay together for the exchange. */
export const COURT_SECONDS = 1.4;
/** How far apart, edge to edge, still counts as together, in world units. */
export const COURT_REACH = 7;
/**
 * How far off a mate answers from (world units, centre to centre): beyond the edge of the view at every size,
 * so reaching it is a trip across the pool, with whatever hunts there. A relative nearer than this is no answer:
 * the sister beside a cell that has just divided would make the call free.
 */
export const MATE_FROM = 300;
export const MATE_TO = 460;
/** How fast a mate swims towards the call, as a share of its top speed: the player does most of the travelling. */
export const MATE_PACE = 0.22;
/** Seconds before calling again after an exchange. */
export const CALL_REST = 20;
/** Seconds between the rings of a call, for drawing and sound. */
export const CALL_EVERY = 2.4;

export class Courtship {
  constructor() {
    /** Whether the player is calling. */
    this.calling = false;
    /** Id of the relative that answered, 0 for none. */
    this.mateId = 0;
    /** Stage time the call began. */
    this.since = -Infinity;
    /** Seconds the two have been together. */
    this.together = 0;
    /** Stage time before which the player cannot call again. */
    this.restUntil = 0;
  }

  /** Stop calling, whatever came of it. */
  end() {
    this.calling = false;
    this.mateId = 0;
    this.together = 0;
  }

  /**
   * The two together for another moment, or apart.
   * @param {boolean} touching
   * @param {number} dt seconds
   * @returns {boolean} whether the exchange is done
   */
  meet(touching, dt) {
    // Jostled apart, they lose the time no faster than they gained it.
    this.together = Math.max(0, this.together + (touching ? dt : -dt));
    return this.together >= COURT_SECONDS;
  }
}
