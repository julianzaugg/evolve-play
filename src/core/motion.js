// @ts-check
// Swimming with momentum. A body pushes along a direction towards a target speed; water drag slows
// whatever it is not pushing. Speeding up is quick (flagella bite hard), while coasting is slow, so a
// cell glides after a stroke and slides a little as it turns, as Spore's cells do. Sideways sliding is
// damped harder than coasting, more so for long bodies, which track like a keel.
// Pure functions on plain numbers.

/**
 * Share of a gap closed in `dt` by exponential relaxation with time constant `tau`; stable for any dt.
 * @param {number} dt
 * @param {number} tau seconds
 */
export function relaxRate(dt, tau) {
  return tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
}

/**
 * Relax a velocity towards `target` along a unit direction, in place.
 * @param {Float64Array | number[]} v velocity [vx, vy], updated
 * @param {number} dirX unit direction the body pushes; (0, 0) means it does not push at all
 * @param {number} dirY
 * @param {number} target speed pushed towards along the direction (0 or more)
 * @param {number} kThrust share of the gap closed this tick while speeding up
 * @param {number} kCoast share of the excess shed this tick while slowing
 * @param {number} kSlip share of sideways velocity shed this tick
 */
export function relaxVelocity(v, dirX, dirY, target, kThrust, kCoast, kSlip) {
  if (dirX === 0 && dirY === 0) {
    v[0] -= v[0] * kCoast;
    v[1] -= v[1] * kCoast;
    return;
  }
  const along = v[0] * dirX + v[1] * dirY;
  const sideX = v[0] - along * dirX;
  const sideY = v[1] - along * dirY;
  const next = along + (target - along) * (along < target ? kThrust : kCoast);
  const keep = 1 - kSlip;
  v[0] = next * dirX + sideX * keep;
  v[1] = next * dirY + sideY * keep;
}
