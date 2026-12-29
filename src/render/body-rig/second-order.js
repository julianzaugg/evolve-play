// @ts-check
// A second-order response: a value that follows its target like a mass on a damped spring, so it can overshoot and
// settle, lag or anticipate, where `x += (target - x) * k dt` can only creep up on it. The formulation is t3ssel8r's
// ("Giving Personality to Procedural Animations using Math"), three numbers an animator can reason about:
// - `f` the natural frequency, Hz: how fast it responds (and how fast it wobbles);
// - `zeta` the damping: 0 rings forever, below 1 overshoots and settles, 1 just meets the target, above 1 creeps;
// - `r` the initial response: 0 starts slowly, 1 moves at once, above 1 overshoots at the start (anticipation), below
//   0 first moves the other way (a wind-up).
// Run it on positions or angles, never on quaternion components. Render-side, pure, deterministic.

/** @typedef {import("./math.js").Vec3} Vec3 */

export class SecondOrder3 {
  /**
   * @param {number} f natural frequency, Hz
   * @param {number} zeta damping ratio
   * @param {number} r initial response
   * @param {Vec3} [start] where it starts, at rest
   */
  constructor(f, zeta, r, start = [0, 0, 0]) {
    this.k1 = zeta / (Math.PI * f);
    this.k2 = 1 / ((2 * Math.PI * f) * (2 * Math.PI * f));
    this.k3 = (r * zeta) / (2 * Math.PI * f);
    this.reset(start);
  }

  /** Jump to a value, at rest. @param {Vec3} v */
  reset(v) {
    /** The output. @type {Vec3} */
    this.y = [v[0], v[1], v[2]];
    /** Its rate. @type {Vec3} */
    this.yd = [0, 0, 0];
    /** The previous target, for its rate. @type {Vec3} */
    this.xp = [v[0], v[1], v[2]];
  }

  /**
   * Follow a target for a step.
   * @param {number} dt seconds
   * @param {Vec3} x the target
   * @returns {Vec3} the output
   */
  update(dt, x) {
    if (dt <= 0) return this.y;
    // Held stable for any step: the spring's constant never falls below what an explicit step can integrate.
    const k2 = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1);
    for (let i = 0; i < 3; i++) {
      const xd = (x[i] - this.xp[i]) / dt;
      this.xp[i] = x[i];
      this.y[i] += dt * this.yd[i];
      this.yd[i] += (dt * (x[i] + this.k3 * xd - this.y[i] - this.k1 * this.yd[i])) / k2;
    }
    return this.y;
  }
}

/**
 * A second-order response on one number (an angle, a lean, a share): `SecondOrder3` for a scalar.
 */
export class SecondOrder {
  /**
   * @param {number} f natural frequency, Hz
   * @param {number} zeta damping ratio
   * @param {number} r initial response
   * @param {number} [start] where it starts, at rest
   */
  constructor(f, zeta, r, start = 0) {
    this.k1 = zeta / (Math.PI * f);
    this.k2 = 1 / ((2 * Math.PI * f) * (2 * Math.PI * f));
    this.k3 = (r * zeta) / (2 * Math.PI * f);
    this.reset(start);
  }

  /** Jump to a value, at rest. @param {number} v */
  reset(v) {
    /** The output. */
    this.y = v;
    /** Its rate. */
    this.yd = 0;
    /** The previous target, for its rate. */
    this.xp = v;
  }

  /**
   * Follow a target for a step.
   * @param {number} dt seconds
   * @param {number} x the target
   * @returns {number} the output
   */
  update(dt, x) {
    if (dt <= 0) return this.y;
    const k2 = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1);
    const xd = (x - this.xp) / dt;
    this.xp = x;
    this.y += dt * this.yd;
    this.yd += (dt * (x + this.k3 * xd - this.y - this.k1 * this.yd)) / k2;
    return this.y;
  }
}

/**
 * How fast a body of this length responds, as a factor on a spring's frequency: dynamic similarity (a response time
 * goes as the square root of size), about 1 at the reference body length of 0.6 m, held to a sane range so a tiny body
 * does not buzz and a huge one does not wallow.
 * @param {number} length body length, metres
 */
export function sizeTempo(length) {
  return Math.min(1.6, Math.max(0.55, Math.sqrt(0.6 / Math.max(length, 0.05))));
}
