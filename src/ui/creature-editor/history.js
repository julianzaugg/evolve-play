// @ts-check
// Undo and redo for the Creature editor: snapshots of the anatomy block, one per edit (a whole drag is one
// entry), capped so a long session stays small. Each may also keep where the creature stood on the pedestal with it
// (a spine drag moves the body so its pinned end holds still, and undoing it puts the body back).

/** @typedef {Float32Array} Snapshot */
/** @typedef {[number, number, number]} Place where the creature stood: its offset on the pedestal (x, z) and its height */

export class History {
  /**
   * @param {Float32Array} first the block the session starts from
   * @param {number} [cap] most snapshots kept
   */
  constructor(first, cap = 200) {
    this.cap = cap;
    /** @type {Snapshot[]} */
    this.stack = [new Float32Array(first)];
    /** @type {(Place | null)[]} */
    this.places = [null];
    this.at = 0;
  }

  /** Where the creature stood with the block now, if known. */
  get place() {
    return this.places[this.at];
  }

  /**
   * Note where the creature stands with the block now (once known), without a new step.
   * @param {Place} place
   */
  placeNow(place) {
    this.places[this.at] = [place[0], place[1], place[2]];
  }

  /** The block now. */
  get current() {
    return this.stack[this.at];
  }

  get canUndo() {
    return this.at > 0;
  }

  get canRedo() {
    return this.at + 1 < this.stack.length;
  }

  /**
   * A new state: what was undone is forgotten. Nothing is recorded if it equals the current one.
   * @param {Float32Array} anat
   * @param {Place | null} [place] where the creature stands with it
   */
  push(anat, place = null) {
    if (sameBlock(anat, this.current)) return false;
    this.stack.length = this.at + 1;
    this.places.length = this.at + 1;
    this.stack.push(new Float32Array(anat));
    this.places.push(place ? [place[0], place[1], place[2]] : null);
    if (this.stack.length > this.cap) {
      this.stack.shift();
      this.places.shift();
    }
    this.at = this.stack.length - 1;
    return true;
  }

  /**
   * Change the current state in place, as part of the edit that made it (a correction the editor makes once the edit is
   * drawn, such as a leg re-planted on the stone): no new undo step.
   * @param {Float32Array} anat
   */
  amend(anat) {
    this.stack[this.at] = new Float32Array(anat);
  }

  undo() {
    if (this.canUndo) this.at--;
    return this.current;
  }

  redo() {
    if (this.canRedo) this.at++;
    return this.current;
  }
}

/**
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 */
export function sameBlock(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
