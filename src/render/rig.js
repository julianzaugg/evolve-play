// @ts-check
// Procedural locomotion rig: a follow-the-leader spine chain, legs driven by a phase-based gait cycle,
// and optional arms with hands. Render-side animation state derived from a phenotype.
// It works in a 2D ground plane (x, y) so the 2D renderer and the 3D renderer (plane = ground, plus
// terrain height and vertical IK) share it. No randomness, no DOM.
//
// Gait model: a gait phase advances with distance travelled divided by stride length, so planted feet
// never slide. Each leg has a phase offset (biped alternation, quadruped lateral-sequence walk, or a
// metachronal wave for many legs). A leg is in stance for the first `duty` fraction of its cycle (foot
// fixed on the ground) and swings for the rest, landing where the hip will be half a stance ahead.

import { spineSegment } from "../core/phenotype.js";

/** @typedef {import("../core/phenotype.js").Phenotype} Phenotype */

/**
 * @typedef {object} Limb
 * @property {"leg" | "arm"} kind
 * @property {number} joint spine joint index the hip or shoulder attaches to
 * @property {1 | -1} side +1 = left of travel direction, -1 = right
 * @property {number} pair index among limbs of the same kind, 0 = front
 * @property {boolean} hind true for rear legs (knee bends forward)
 * @property {number} phase gait phase offset in [0, 1)
 * @property {number} splay rest position fore (+) or aft (-), as a fraction of limb length
 * @property {number} upper thigh or upper-arm length
 * @property {number} lower shin or forearm length
 * @property {number} meta raised foot (metatarsal) length for digitigrade legs, else 0
 * @property {number} hipX hip or shoulder
 * @property {number} hipY
 * @property {number} kneeX knee or elbow, as projected on the ground plane
 * @property {number} kneeY
 * @property {number} ankleX ankle (equals the foot for plantigrade legs) or wrist
 * @property {number} ankleY
 * @property {number} footX foot contact point or hand
 * @property {number} footY
 * @property {number} footAngle direction the foot or hand points
 * @property {number} fromX swing start
 * @property {number} fromY
 * @property {boolean} swinging
 * @property {number} settle progress of an idle repositioning step in [0, 1], or -1
 * @property {number} lift 0 planted .. 1 highest point of the swing
 * @property {number} grip hand closure 0 open .. 1 fist (arms only)
 * @property {number} drop how far the hand hangs below the shoulder (arms only), keeping the arm's length
 * @property {Limb | null} partner the same pair on the other side
 * @property {Limb[]} neighbours adjacent legs on the same side
 */

const TAU = Math.PI * 2;

/** @param {number} a */
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

/** @param {number} t */
const smoothstep = (t) => t * t * (3 - 2 * t);
/** @param {number} a @param {number} b @param {number} v */
const smoothstepRange = (a, b, v) => smoothstep(Math.max(0, Math.min(1, (v - a) / (b - a))));
/** @param {number} v */
const frac = (v) => v - Math.floor(v);
/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Gait phase offset for a leg.
 * @param {number} pair 0 = front
 * @param {1 | -1} side
 * @param {number} legPairs
 */
export function gaitOffset(pair, side, legPairs) {
  if (legPairs === 1) return side === 1 ? 0 : 0.5;
  // Quadrupeds: lateral-sequence walk (LH, LF, RH, RF). More legs: a metachronal wave from the rear.
  const w = legPairs === 2 ? 0.25 : 1 / legPairs;
  return frac((legPairs - 1 - pair) * w + (side === 1 ? 0 : 0.5));
}

export class CreatureRig {
  /**
   * @param {Phenotype} p
   * @param {number} x head position
   * @param {number} y
   * @param {number} heading radians
   */
  constructor(p, x, y, heading) {
    this.p = p;
    const n = p.spineRadii.length;
    this.n = n;
    this.radii = p.spineRadii;
    /** Distance from joint i-1 to joint i (index 0 unused). */
    this.segment = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      this.segment[i] = spineSegment(p.spineRadii[i], p.radius, p.spineSpacing);
    }
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    /** Direction joint i faces (towards joint i-1). */
    this.angle = new Float64Array(n);
    /**
     * Pose actually drawn, projected on the ground plane: the chain plus swimming undulation, biped sway,
     * and the foreshortening of a reared-up torso.
     */
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    /** Height of each joint above a level body, from rearing up (used by the 3D backend). */
    this.rise = new Float64Array(n);
    this.maxBend = 0.42;
    this.distance = 0;
    this.speed = 0;
    this.time = 0;
    /** Gait phase; advances one per stride. */
    this.gait = 0;
    this.duty = 0.7;
    this.stride = p.limbLength;
    /** Vertical body bob in [-1, 1] and lateral sway in [-1, 1], for renderers. */
    this.bob = 0;
    this.sway = 0;

    let cx = x;
    let cy = y;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        cx -= Math.cos(heading) * this.segment[i];
        cy -= Math.sin(heading) * this.segment[i];
      }
      this.x[i] = cx;
      this.y[i] = cy;
      this.angle[i] = heading;
    }
    this.px.set(this.x);
    this.py.set(this.y);
    const { legs, arms } = buildLimbs(p);
    /** @type {Limb[]} */
    this.legs = legs;
    /** @type {Limb[]} */
    this.arms = arms;
    /** How far the torso rears up (from the uprightness gene); 0 keeps the body horizontal. */
    this.upright = p.uprightness;
    /** Spine joint at the front legs: the torso in front of it rears up (hips of a biped, withers of a centaur). */
    this.hipJoint = legs.length ? legs[0].joint : 0;
    this.rearUp();
    this.updateLimbs(0, true);
  }

  /**
   * Pitch the torso in front of the hips upwards: on the ground plane it foreshortens towards the hips,
   * and `rise` records the height it gains.
   */
  rearUp() {
    const h = this.hipJoint;
    if (this.upright === 0 || h === 0) return;
    const maxPitch = this.upright * 1.15;
    // Walk forward from the hips, pitching each segment up. The torso is pitched fully; the neck bends
    // forward again so the head looks ahead rather than at the sky.
    let px = this.px[h];
    let py = this.py[h];
    let rise = 0;
    for (let i = h - 1; i >= 0; i--) {
      const s = (h - i) / h;
      const pitch = maxPitch * (1 - smoothstepRange(0.45, 1, s) * 1.12);
      const dx = this.x[i] - this.x[i + 1];
      const dy = this.y[i] - this.y[i + 1];
      const d = Math.hypot(dx, dy) || 1;
      const seg = this.segment[i + 1];
      px += (dx / d) * seg * Math.cos(pitch);
      py += (dy / d) * seg * Math.cos(pitch);
      rise += seg * Math.sin(pitch);
      this.px[i] = px;
      this.py[i] = py;
      this.rise[i] = rise;
    }
  }

  /** Total leg length. */
  get legLength() {
    return this.p.limbLength;
  }

  /**
   * Move the head to a new position; the body and limbs follow.
   * @param {number} dt seconds
   * @param {number} hx
   * @param {number} hy
   * @param {number} [heading] which way the head faces; by default, the way it moved. A body that can
   *   turn on the spot or be shoved backwards (a fused organism) passes its own heading.
   */
  update(dt, hx, hy, heading) {
    const { x, y, angle, segment, n, p } = this;
    const dx = hx - x[0];
    const dy = hy - y[0];
    const d = Math.hypot(dx, dy);
    if (heading !== undefined) angle[0] = heading;
    else if (d > 1e-6) angle[0] = Math.atan2(dy, dx);
    x[0] = hx;
    y[0] = hy;
    this.distance += d;
    this.time += dt;
    if (dt > 0) this.speed += (d / dt - this.speed) * Math.min(1, dt * 8);

    for (let i = 1; i < n; i++) {
      let a = Math.atan2(y[i - 1] - y[i], x[i - 1] - x[i]);
      const bend = wrapAngle(a - angle[i - 1]);
      if (bend > this.maxBend) a = angle[i - 1] + this.maxBend;
      else if (bend < -this.maxBend) a = angle[i - 1] - this.maxBend;
      angle[i] = a;
      x[i] = x[i - 1] - Math.cos(a) * segment[i];
      y[i] = y[i - 1] - Math.sin(a) * segment[i];
    }

    // Gait timing: faster means longer strides and less time with each foot on the ground.
    const L = p.limbLength;
    const pace = Math.min(1.5, this.speed / (L * 2.5));
    this.stride = L * lerp(0.5, 1.05, Math.min(1, pace)) * lerp(0.9, 1.15, p.posture);
    this.duty = p.legPairs === 1 ? lerp(0.64, 0.52, Math.min(1, pace)) : lerp(0.74, 0.55, Math.min(1, pace));
    if (p.legPairs > 0) this.gait += d / this.stride;

    // Body motion: a bob at every foot strike and, for bipeds, a sway over the stance foot.
    const moving = Math.min(1, this.speed / (L * 0.3 + 1e-6));
    const strikes = p.legPairs === 1 ? 2 : 2 * Math.min(2, p.legPairs);
    this.bob = p.legPairs > 0 ? Math.cos(this.gait * TAU * strikes) * moving : 0;
    this.sway = p.legPairs === 1 ? Math.sin(this.gait * TAU) * moving : 0;

    // Limbless bodies swim with a travelling wave; bipeds sway side to side.
    const wave = p.legPairs === 0 ? p.radius * 0.35 * Math.min(1, this.speed / 20) : 0;
    const sway = this.sway * p.radius * 0.18;
    const phase = this.distance / Math.max(1, p.spineSpacing * 2.2);
    for (let i = 0; i < n; i++) {
      const w = wave * (i / n) * Math.sin(phase - i * 0.9) + sway;
      this.px[i] = x[i] - Math.sin(angle[i]) * w;
      this.py[i] = y[i] + Math.cos(angle[i]) * w;
    }
    this.rearUp();

    this.updateLimbs(dt, false);
  }

  /**
   * Neutral position for a foot (legs) or hand (arms) in the current pose.
   * @param {Limb} limb
   * @returns {[number, number]}
   */
  restPoint(limb) {
    const a = this.angle[limb.joint];
    const fx = Math.cos(a);
    const fy = Math.sin(a);
    const L = limb.upper + limb.lower + limb.meta;
    // Arms hang beside the body when upright and reach forward when the body leans.
    const lateral =
      limb.kind === "arm"
        ? this.radii[limb.joint] * 0.25 + L * 0.08
        : this.radii[limb.joint] * 0.6 + L * lerp(0.55, 0.12, this.p.posture);
    const ahead = limb.kind === "arm" ? L * lerp(0.45, 0.06, this.upright) : L * limb.splay;
    return [limb.hipX - fy * limb.side * lateral + fx * ahead, limb.hipY + fx * limb.side * lateral + fy * ahead];
  }

  /**
   * @param {number} dt
   * @param {boolean} snap place every foot at rest (initialisation)
   */
  updateLimbs(dt, snap) {
    const p = this.p;
    for (const limb of [...this.legs, ...this.arms]) {
      const i = limb.joint;
      const a = this.angle[i];
      const inset = limb.kind === "arm" ? 0.7 : lerp(0.78, 0.5, p.posture);
      const r = this.radii[i] * inset;
      limb.hipX = this.px[i] - Math.sin(a) * limb.side * r;
      limb.hipY = this.py[i] + Math.cos(a) * limb.side * r;
    }

    const L = p.limbLength;
    const moving = this.speed > L * 0.12;
    for (const leg of this.legs) {
      const [rx, ry] = this.restPoint(leg);
      const a = this.angle[leg.joint];
      if (snap) {
        leg.footX = rx;
        leg.footY = ry;
        leg.footAngle = a;
        leg.swinging = false;
        leg.settle = -1;
        leg.lift = 0;
      } else if (leg.settle >= 0) {
        // Idle repositioning step (turning on the spot, or recovering from a stretch).
        leg.settle = Math.min(1, leg.settle + dt / 0.16);
        this.swingTo(leg, rx, ry, leg.settle, a);
        if (leg.settle >= 1) {
          leg.settle = -1;
          leg.lift = 0;
        }
      } else if (moving) {
        const t = frac(this.gait + leg.phase);
        if (t < this.duty) {
          if (leg.swinging) {
            leg.swinging = false;
            leg.lift = 0;
            leg.footAngle = a;
          }
        } else {
          const s = (t - this.duty) / (1 - this.duty);
          if (!leg.swinging) {
            leg.swinging = true;
            leg.fromX = leg.footX;
            leg.fromY = leg.footY;
          }
          // Land half a stance ahead of where the rest point will be at touchdown.
          const ahead = (1 - s) * (1 - this.duty) * this.stride + (this.duty * this.stride) / 2;
          this.swingTo(leg, rx + Math.cos(a) * ahead, ry + Math.sin(a) * ahead, s, a);
        }
      } else if (leg.swinging) {
        // Stopped mid-swing: finish the step onto the rest point.
        leg.swinging = false;
        leg.settle = 0;
      } else {
        const drift = Math.hypot(rx - leg.footX, ry - leg.footY);
        const busy = (leg.partner?.settle ?? -1) >= 0 || leg.neighbours.some((l) => l.settle >= 0);
        if (drift > L * 0.3 && !busy) this.startSettle(leg);
      }
      // Never let a planted foot overstretch the leg (sharp turns): replant it.
      const reach = leg.upper + leg.lower + leg.meta;
      if (!leg.swinging && leg.settle < 0 && Math.hypot(leg.footX - leg.hipX, leg.footY - leg.hipY) > reach * 0.98) {
        this.startSettle(leg);
      }
      solveLimb(leg, Math.cos(a), Math.sin(a), p.posture);
    }

    for (const arm of this.arms) {
      const [rx, ry] = this.restPoint(arm);
      const a = this.angle[arm.joint];
      // Arms swing against the legs on the same side, and hands slowly flex.
      const opposite = this.legs.find((l) => l.side === arm.side);
      const swing = opposite && moving ? Math.sin((this.gait + opposite.phase + 0.5) * TAU) : 0;
      const length = arm.upper + arm.lower;
      const reach = length * 0.2 * swing;
      arm.footX = rx + Math.cos(a) * reach;
      arm.footY = ry + Math.sin(a) * reach;
      arm.footAngle = a + arm.side * 0.25;
      arm.lift = 0.5 + 0.5 * swing;
      arm.grip = moving ? 0.75 : 0.35 + 0.3 * Math.sin(this.time * 1.3 + arm.side);
      // The hand hangs as low as an almost-straight arm allows, given its horizontal reach.
      const horizontal = Math.hypot(arm.footX - arm.hipX, arm.footY - arm.hipY);
      arm.drop = Math.sqrt(Math.max(0, (length * 0.92) ** 2 - horizontal * horizontal));
      // Seen from above, a hanging arm projects like an erect leg.
      solveLimb(arm, Math.cos(a), Math.sin(a), lerp(0.3, 1, this.upright));
    }
  }

  /** @param {Limb} leg */
  startSettle(leg) {
    leg.settle = 0;
    leg.swinging = false;
    leg.fromX = leg.footX;
    leg.fromY = leg.footY;
  }

  /**
   * Move a foot along its swing towards a target.
   * @param {Limb} leg
   * @param {number} tx
   * @param {number} ty
   * @param {number} s swing progress in [0, 1]
   * @param {number} angle direction to point the foot on landing
   */
  swingTo(leg, tx, ty, s, angle) {
    const e = smoothstep(s);
    leg.footX = leg.fromX + (tx - leg.fromX) * e;
    leg.footY = leg.fromY + (ty - leg.fromY) * e;
    leg.lift = Math.sin(Math.PI * s);
    leg.footAngle += wrapAngle(angle - leg.footAngle) * Math.min(1, e + 0.1);
  }
}

/**
 * Knee (or elbow) and ankle positions as projected on the ground plane.
 * Sprawling limbs bend outwards in the plane; erect limbs stand under the body, so seen from above the
 * knee sits close to the hip-foot line (front elbows back, hind knees forward).
 * @param {Limb} limb
 * @param {number} fx forward unit x of the attachment joint
 * @param {number} fy forward unit y
 * @param {number} posture 0 sprawl .. 1 erect
 */
function solveLimb(limb, fx, fy, posture) {
  // Digitigrade legs lift the ankle behind the toes.
  if (limb.meta > 0) {
    const back = limb.meta * 0.5;
    limb.ankleX = limb.footX - Math.cos(limb.footAngle) * back;
    limb.ankleY = limb.footY - Math.sin(limb.footAngle) * back;
  } else {
    limb.ankleX = limb.footX;
    limb.ankleY = limb.footY;
  }
  const { upper: u, lower: l } = limb;
  const dx = limb.ankleX - limb.hipX;
  const dy = limb.ankleY - limb.hipY;
  const d = Math.min(u + l - 1e-3, Math.max(Math.abs(u - l) + 1e-3, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx);
  const bend = Math.acos(Math.min(1, Math.max(-1, (u * u + d * d - l * l) / (2 * u * d))));
  const k1x = limb.hipX + Math.cos(base + bend) * u;
  const k1y = limb.hipY + Math.sin(base + bend) * u;
  const k2x = limb.hipX + Math.cos(base - bend) * u;
  const k2y = limb.hipY + Math.sin(base - bend) * u;
  const ahead1 = (k1x - limb.hipX) * fx + (k1y - limb.hipY) * fy;
  const ahead2 = (k2x - limb.hipX) * fx + (k2y - limb.hipY) * fy;
  const forward = limb.hind;
  const useFirst = forward ? ahead1 > ahead2 : ahead1 < ahead2;
  const sx = useFirst ? k1x : k2x;
  const sy = useFirst ? k1y : k2y;
  // Erect: knee near the midpoint of hip and ankle, nudged fore or aft.
  const nudge = (u + l) * 0.12 * (forward ? 1 : -1);
  const ex = (limb.hipX + limb.ankleX) / 2 + fx * nudge;
  const ey = (limb.hipY + limb.ankleY) / 2 + fy * nudge;
  let kx = lerp(sx, ex, posture) - limb.hipX;
  let ky = lerp(sy, ey, posture) - limb.hipY;
  // A projected bone can look shorter than it is, never longer.
  const k = Math.hypot(kx, ky);
  if (k > u) {
    kx *= u / k;
    ky *= u / k;
  }
  limb.kneeX = limb.hipX + kx;
  limb.kneeY = limb.hipY + ky;
}

/**
 * @param {Phenotype} p
 * @returns {{ legs: Limb[], arms: Limb[] }}
 */
function buildLimbs(p) {
  const last = Math.max(1, p.bodyJoints - 1);
  /** @type {Limb[]} */
  const legs = [];
  /** @type {Limb[]} */
  const arms = [];

  /**
   * @param {"leg" | "arm"} kind
   * @param {number} joint
   * @param {1 | -1} side
   * @param {number} pair
   * @param {number} pairs
   * @returns {Limb}
   */
  const make = (kind, joint, side, pair, pairs) => {
    const L = kind === "arm" ? p.armLength : p.limbLength;
    const digitigrade = kind === "leg" && p.digitigrade;
    return {
      kind,
      joint,
      side,
      pair,
      hind: kind === "leg" && (pairs === 1 || pair >= pairs / 2),
      phase: kind === "leg" ? gaitOffset(pair, side, pairs) : 0,
      // Front feet reach forward and hind feet back, so legs on short bodies fan out.
      splay: kind === "arm" ? 0.45 : pairs === 1 ? 0.05 : 0.3 - (0.6 * pair) / (pairs - 1),
      upper: L * (digitigrade ? 0.42 : 0.5),
      lower: L * (digitigrade ? 0.36 : 0.5),
      meta: digitigrade ? L * 0.22 : 0,
      hipX: 0,
      hipY: 0,
      kneeX: 0,
      kneeY: 0,
      ankleX: 0,
      ankleY: 0,
      footX: 0,
      footY: 0,
      footAngle: 0,
      fromX: 0,
      fromY: 0,
      swinging: false,
      settle: -1,
      lift: 0,
      grip: 0.5,
      drop: 0,
      partner: null,
      neighbours: [],
    };
  };

  if (p.armPairs > 0) {
    for (const side of /** @type {const} */ ([1, -1])) arms.push(make("arm", Math.min(1, last), side, 0, 1));
  }
  const pairs = p.legPairs;
  if (pairs > 0) {
    // Bipeds balance on their hips: a long tail counterweights a trunk out in front (raptor), while a
    // tailless biped stands on hips at the end of its trunk (ape, human). Otherwise legs spread along it.
    const first = p.armPairs > 0 ? Math.min(last, 2) : 1;
    const tail = Math.min(1, (p.spineRadii.length - p.bodyJoints - 1) / 6);
    const hips = lerp(1, 0.55, tail);
    /** @type {Limb[][]} */
    const bySide = [[], []];
    for (let k = 0; k < pairs; k++) {
      const j =
        pairs === 1 ? Math.round(last * hips) : Math.round(first + (k * (last - first)) / Math.max(1, pairs - 1));
      const joint = Math.min(last, Math.max(1, j));
      const left = make("leg", joint, 1, k, pairs);
      const right = make("leg", joint, -1, k, pairs);
      left.partner = right;
      right.partner = left;
      legs.push(left, right);
      bySide[0].push(left);
      bySide[1].push(right);
    }
    for (const side of bySide) {
      side.forEach((leg, i) => {
        if (i > 0) leg.neighbours.push(side[i - 1]);
        if (i < side.length - 1) leg.neighbours.push(side[i + 1]);
      });
    }
  }
  return { legs, arms };
}
