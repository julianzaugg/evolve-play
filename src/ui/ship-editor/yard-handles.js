// @ts-check
// The yard's handles: those of anything built of pieces (../build-editor/piece-handles.js), for the ship's own.

import { carry } from "../../core/build/pieces.js";
import { shipPart } from "../../core/space/ship-parts.js";
import * as general from "../build-editor/piece-handles.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */

/** The least and most a side of a solid and a fitting may be. */
export const SHIP_LIMITS = Object.freeze({ solid: Object.freeze([0.12, 4.6]), fitting: Object.freeze([0.18, 2]) });

/** @param {Piece} p @param {import("../../core/build/pieces.js").Copy} c @param {general.Box | null} box @param {boolean} axes a ring for each axis */
export const yardHandles = (p, c, box, axes) => general.pieceHandles(p, shipPart(p.kind), c, box, axes);
/** The piece as a pulled handle leaves it. @param {Piece} p @param {string} name @param {number} pull @param {number} [gain] */
export const pulled = (p, name, pull, gain) => general.pulled(p, shipPart(p.kind), SHIP_LIMITS, name, pull, gain);
/** A piece a share larger or smaller. @param {Piece} p @param {number} by */
export const sized = (p, by) => general.sized(p, shipPart(p.kind), SHIP_LIMITS, by);
/** @param {readonly Piece[]} pieces @param {Piece} now */
export const carried = (pieces, now) => carry(pieces, now, shipPart);
