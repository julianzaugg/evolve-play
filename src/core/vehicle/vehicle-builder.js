// @ts-check
// Puts vehicles together in code as a hand does in the editor (`Builder`), by the rules pieces are set down with. Pure.

import { Builder, skinAt } from "../build/builder.js";
import { hubOf } from "../build/pieces.js";
import { NO_TURN, scale } from "../build/turn.js";
import { setDown } from "./vehicle.js";
import { vehiclePart } from "./vehicle-parts.js";

export class VehicleBuilder extends Builder {
  constructor() {
    super(vehiclePart);
  }

  /**
   * A fitting on the skin of a solid; `lift` puts it higher or lower than it came to stand.
   * @override
   * @param {string} kind @param {number} on @param {Parameters<Builder["put"]>[2] & { lift?: number }} o
   */
  put(kind, on, { t, angle = 90, out = 0, size = 1, dials = [0, 0], sym = 1, lift = 0, coat }) {
    const k = vehiclePart(kind);
    const base = this.pieces[on];
    const spot = skinAt(base, vehiclePart(base.kind), t, (angle * Math.PI) / 180, out);
    const id = this.pieces.length;
    const p = setDown({ id, kind, at: [0, 0, 0], turn: NO_TURN, size: scale(k.usual, size), form: [dials[0], dials[1], 0], sym, on, ...(coat ? { coat } : {}) }, { ...spot, on, sym, hub: hubOf(base) }, this.pieces, true);
    this.pieces.push(lift ? { ...p, at: [p.at[0], p.at[1] + lift, p.at[2]] } : p);
    return id;
  }
}
