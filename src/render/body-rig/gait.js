// @ts-check
// The gait: how a body with legs walks, after the gait system of Hecker et al. 2008 (Spore). From the paper:
// legs are found as chains from a foot up to a hip on the spine; legs are clustered into groups of roughly
// equal hip position and harmonised by approximating their length ratios with small rational ratios, which
// give each group's relative step frequency; each foot has a duty factor (the share of the cycle it is on
// the ground) and a step trigger (the point in the cycle where it lifts); gait styles change with speed;
// a foot's flight path is an arc scaled by the leg; and the hips are translated and rotated as the feet
// are moved, for believable torso motion. Feet never slide, whatever the input.
//
// What this adds to the paper's outline, because the paper leaves it to authored data: the flight arc and
// the styles are generated, not authored (Evolve has no animators), and the torso's motion is solved from
// where the feet are standing (the hips are held where the planted legs want them: up when a leg is under
// them, down when it is stretched, tilted by the difference fore and aft, side to side, and twisted by
// the way the feet pass each other), rather than keyed.
//
// Render-side, free of three and of randomness; driven by `BodyRig`, which calls `torsoStep` before it
// poses the body and `step` after.

import { STAND, findLegs } from "./legs.js";
import { add, addScaled, clamp, cross, scale as scaleV, dist, dot, lerp, norm, qaxis, qconj, qfromBasis, qfromTo, qmul, qrot, smooth, sub } from "./math.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("./math.js").Vec3} Vec3 */
/** @typedef {import("./math.js").Quat} Quat */

/** @typedef {import("./legs.js").Foot} Foot */
/** @typedef {import("./legs.js").Group} Group */


export class Gait {
  /**
   * @param {Anatomy} anatomy
   * @param {{ restQ: Quat[], restHead: Vec3[], qloc: Quat[], ploc: Vec3[] }} rest each bone's rest rotation and
   *   head, and both in its parent's frame
   */
  constructor(anatomy, rest) {
    this.anatomy = anatomy;
    this.rest = rest;
    this.L = anatomy.length;
    /** @type {Foot[]} */
    this.feet = [];
    /** @type {Group[]} */
    this.groups = [];
    /** Where the walking feet touch the ground, in the anatomy's space (null for a body with no walking legs). @type {number | null} */
    this.groundZ = null;
    /** The least the torso may be lifted by. */
    this.liftMin = -Infinity;
    this.build(rest.restQ, rest.restHead);
    /** Two legs, one each side: a walker that swings its pelvis and shoulders against each other. */
    this.biped = this.feet.length === 2 && this.feet[0].side !== this.feet[1].side;
    /** Gait clock, in cycles of the longest legs; never wrapped. */
    this.clock = 0;
    this.rate = 0;
    this.style = "wave";
    this.speedFrac = 0;
    this.ready = false;
    /** The torso, as the feet ask for it: lift, tilt, roll, sideways shift, and a twist per group. */
    this.torso = { dz: 0, pitch: 0, roll: 0, shift: 0, twist: /** @type {number[]} */ ([]) };
    this.torso.twist = this.groups.map(() => 0);
  }

  /** Find the legs, their groups and each leg's standing pose. @param {Quat[]} restQ @param {Vec3[]} restHead */
  build(restQ, restHead) {
    const found = findLegs(this.anatomy, restQ, restHead);
    this.feet = found.feet;
    this.groups = found.groups;
    this.groundZ = found.groundZ;
    this.liftMin = found.liftMin;
    for (const f of this.feet) f.want = f.offset = this.styleOffset(f, "wave");
  }

  /**
   * A foot's place in the cycle for a gait style. "wave" is a lateral-sequence walk (a quadruped's left
   * hind, left fore, right hind, right fore; more legs make a wave from the back); "alternate" is a trot
   * or a tripod: neighbouring legs on a side, and opposite legs, half a cycle apart.
   * @param {Foot} f
   * @param {"wave" | "alternate"} style
   */
  styleOffset(f, style) {
    const rank = f.rank ?? 0;
    const n = f.rankOf ?? 1;
    // A wave runs from the back along each side, the two sides half a cycle apart; a trot or a tripod puts neighbours
    // on a side, and opposite legs, half a cycle apart.
    if (style === "wave") return (f.side === 1 ? 0 : 0.5) + (rank / n) * 0.5;
    return ((rank + (f.side === 1 ? 0 : 1)) % 2) * 0.5;
  }

  /** Forget all motion: the feet are planted at home afresh on the next step, the torso stands as the legs put it. */
  reset() {
    this.clock = 0;
    this.ready = false;
    this.style = "wave";
    this.speedFrac = 0;
    const t = this.torso;
    t.dz = t.pitch = t.roll = t.shift = 0;
    t.twist = this.groups.map(() => 0);
    for (const f of this.feet) {
      f.offset = f.want = this.styleOffset(f, "wave");
      f.crossed = 0;
      f.swinging = false;
      f.progress = 0;
    }
  }

  /** The most the body's speed may be, from the legs: a leg that must keep up is not hurried past this. */
  get speedCap() {
    return this.feet.length ? 3.2 * Math.max(...this.feet.map((f) => f.reach)) : Infinity;
  }

  /**
   * The torso's lift, tilt, roll, shift and twist, eased towards where the planted legs want the hips:
   * for each foot on the ground the hip is held a fixed share of the leg above it, so a hip over its
   * foot rises and a hip with its foot stretched ahead or behind sinks, and a plane fitted through the
   * hips' errors tilts the body; the way the standing feet sit about the body shifts it over them; and
   * the feet passing each other fore and aft twist the body between the groups.
   * @param {number} dt
   * @param {Vec3[]} P bone positions from the last frame
   * @param {number} psi heading
   * @param {Vec3} anchor the neck anchor from the last frame
   */
  torsoStep(dt, P, psi, anchor) {
    const t = this.torso;
    if (!this.ready) return;
    const cs = Math.cos(psi);
    const sn = Math.sin(psi);
    // Unknowns: lift (dz) and the slopes fore-aft (a) and sideways (b) of the error in each standing hip's
    // height, fitted by least squares with a pull towards no tilt.
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    let se = 0;
    let sex = 0;
    let sey = 0;
    let latSum = 0;
    for (const f of this.feet) {
      if (f.swinging) continue;
      // The leg that carries the body leads: a foot's say in where the hips are is greatest in mid-stance and least as
      // it lands and as it leaves, so the hips ride over each leg in turn (the inverted pendulum of a walk).
      const w = Math.max(0.04, Math.sin(Math.PI * f.stanceT));
      const hip = P[f.limb[0]];
      const rx = hip[0] - anchor[0];
      const ry = hip[1] - anchor[1];
      const bx = rx * cs + ry * sn;
      const by = -rx * sn + ry * cs;
      const d = Math.hypot(f.plant[0] - hip[0], f.plant[1] - hip[1]);
      // The height the hip should have above this foot, from the leg's working length.
      const want = f.plant[2] + Math.sqrt(Math.max((STAND * f.reach) ** 2 - d * d, (0.3 * f.reach) ** 2));
      const err = clamp(want - hip[2], -0.5 * f.reach, 0.5 * f.reach);
      n += w;
      sx += w * bx;
      sy += w * by;
      sxx += w * bx * bx;
      syy += w * by * by;
      sxy += w * bx * by;
      se += w * err;
      sex += w * err * bx;
      sey += w * err * by;
      const fx = f.plant[0] - anchor[0];
      const fy = f.plant[1] - anchor[1];
      latSum += w * (-fx * sn + fy * cs - (f.side === 1 ? 1 : -1) * f.lat);
    }
    if (n > 0) {
      // Normal equations for [dz, a, b], with ridge on the slopes.
      const ridge = n * (0.35 * this.L) ** 2;
      const m = [
        [n, sx, sy],
        [sx, sxx + ridge, sxy],
        [sy, sxy, syy + ridge],
      ];
      const r = [se, sex, sey];
      const sol = solve3(m, r);
      const g = 1 - Math.exp(-16 * dt);
      // The hips' height must keep up with the vault of a step, which is quicker for short legs.
      const gz = 1;
      t.dz = Math.max(t.dz + sol[0] * gz, this.liftMin);
      // Positive pitch tips the nose down, so a hip ahead needing to rise means a negative pitch step.
      t.pitch += clamp(-sol[1], -0.4, 0.4) * g * 0.6;
      t.roll += clamp(sol[2], -0.4, 0.4) * g * 0.6;
      t.pitch = clamp(t.pitch, -0.35, 0.35);
      t.roll = clamp(t.roll, -0.3, 0.3);
      // The feet that are down pull the body over themselves, a little.
      t.shift += (clamp((latSum / n) * 0.5, -0.1 * this.L, 0.1 * this.L) - t.shift) * (1 - Math.exp(-8 * dt));
    }
    // Twist: a foot ahead of its home on one side and behind on the other turns the shoulders (or the
    // hips) about the vertical, and the next group does the opposite as its feet are half a cycle behind.
    this.groups.forEach((grp, gi) => {
      let left = 0;
      let right = 0;
      let nl = 0;
      let nr = 0;
      for (const f of grp.feet) {
        if (f.side === 1) {
          left += f.slideX;
          nl++;
        } else {
          right += f.slideX;
          nr++;
        }
      }
      const diff = (nl ? left / nl : 0) - (nr ? right / nr : 0);
      // A foot ahead of home turns its side's hip forward (a left foot ahead is a clockwise turn, seen from above), which lengthens the stride.
      const want = clamp(-0.45 * (diff / Math.max(grp.reach, 1e-9)), -0.3, 0.3) * clamp(this.speedFrac * 4, 0, 1);
      t.twist[gi] += (want - t.twist[gi]) * (1 - Math.exp(-14 * dt));
    });
  }

  /**
   * The twist of the body at a place along it (0 nose, 1 tail), from the groups' twists.
   * @param {number} u
   */
  twistAt(u) {
    const g = this.groups;
    if (!g.length) return 0;
    const tw = this.torso.twist;
    // A biped's shoulders turn against its pelvis, over the length of the trunk.
    if (this.biped) return tw[0] * (u >= g[0].u ? 1 : lerp(1, -0.9, clamp((g[0].u - u) / 0.3, 0, 1)));
    if (g.length === 1 || u <= g[0].u) return tw[0];
    for (let i = 0; i + 1 < g.length; i++) {
      if (u <= g[i + 1].u) return lerp(tw[i], tw[i + 1], (u - g[i].u) / Math.max(1e-9, g[i + 1].u - g[i].u));
    }
    return tw[g.length - 1];
  }

  /**
   * Walk every foot after the body has been posed (`P`, `Q` hold the pose before the legs are reached):
   * advance the gait clock, lift feet at their step triggers, fly them along their arcs, plant them, and
   * reach each leg to its foot.
   * @param {number} dt
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ speed: number, omega: number, psi: number, anchor: Vec3, speedFrac: number, yawOf: (bone: number) => number }} body
   */
  step(dt, pose, body) {
    const { P, Q } = pose;
    const fwd = /** @type {Vec3} */ ([Math.cos(body.psi), Math.sin(body.psi), 0]);
    this.speedFrac = body.speedFrac;
    // Homes first: where each foot would stand now, and how fast the ground moves under it.
    let travel = 0;
    for (const f of this.feet) {
      const home = /** @type {Vec3} */ (addScaled(P[f.parent], qrot(Q[f.parent], f.ankleLocal), 1));
      home[2] = f.restZ;
      f.home = home;
      if (!this.ready) {
        f.plant = [home[0], home[1], f.restZ];
        f.lift = [...f.plant];
        f.target = [...f.plant];
      }
      const rx = home[0] - body.anchor[0];
      const ry = home[1] - body.anchor[1];
      const vx = fwd[0] * body.speed - body.omega * ry;
      const vy = fwd[1] * body.speed + body.omega * rx;
      travel = Math.max(travel, Math.hypot(vx, vy));
      f.slideX = (f.plant[0] - home[0]) * fwd[0] + (f.plant[1] - home[1]) * fwd[1];
    }

    // The style follows speed (with a little hysteresis): a wave when slow, an alternating gait when fast.
    if (body.speedFrac > 0.62) this.style = "alternate";
    else if (body.speedFrac < 0.45) this.style = "wave";
    const fast = this.style === "alternate";
    // The gait's proportions follow from the speed against the leg, as animals' do (dynamic similarity): the Froude number
    // v^2 / (g L) sets how long a stride is, in legs, and how much of it a foot spends on the ground.
    const longestLeg = Math.max(...this.groups.map((g) => g.reach));
    const froude = (travel * travel) / (9.81 * Math.max(STAND * longestLeg, 1e-6));
    const duty = clamp(0.8 - 0.4 * Math.sqrt(froude) + (this.feet.length > 2 ? 0.1 : 0), 0.4, 0.86);
    void fast;
    for (const f of this.feet) {
      f.want = this.styleOffset(f, this.style);
      // Ease towards it round the circle the short way, slowly, so a change of style is not a lurch.
      let d = f.want - f.offset;
      d -= Math.round(d);
      f.offset += clamp(d, -0.6 * dt, 0.6 * dt);
    }

    // The clock's rate: a stride is as long as the legs and the speed make it, no longer than the foot can reach round
    // its home through the stance; a group's steps come that often, the longest legs' once a cycle and shorter
    // legs' a small whole ratio more often.
    let rate = 0;
    for (const g of this.groups) {
      const range = Math.min(...g.feet.map((f) => f.range));
      const work = STAND * g.reach;
      const fr = (travel * travel) / (9.81 * Math.max(work, 1e-6));
      const stride = clamp(1.6 * work * Math.pow(Math.max(fr, 1e-4) / 0.2, 0.38), 0.5 * work, Math.max(0.5 * work, (1.7 * range) / duty));
      rate = Math.max(rate, travel / (g.ratio * stride));
    }
    this.clock += rate * dt;
    /** Cycles a second of the longest legs, for what swings with them. */
    this.rate = rate;

    for (const f of this.feet) {
      const g = this.groups[f.group];
      const groupRate = Math.max(rate * g.ratio, 0.5);
      f.swingTime = clamp((1 - duty) / groupRate, 0.03, 0.7);
      const u = g.ratio * this.clock + f.offset;
      // How far through its stance the foot is (0 at touchdown, 1 at toe-off), for the hips to follow the leg that carries them.
      f.stanceT = f.swinging ? 0 : clamp((u - Math.floor(u)) / Math.max(duty, 1e-6), 0, 1);
      const crossed = Math.floor(u - duty);
      const lifted = !f.swinging && (this.ready ? crossed > f.crossed : false);
      f.crossed = crossed;
      // A planted foot stretched out of its range steps early, whatever the clock says.
      // ... or whose leg would have to be longer than it is.
      const hipNow = P[f.limb[0]];
      const stretched = !f.swinging && (Math.hypot(f.plant[0] - f.home[0], f.plant[1] - f.home[1]) > Math.max(0.25 * f.reach, 0.92 * f.range) || Math.hypot(f.plant[0] - hipNow[0], f.plant[1] - hipNow[1], f.restZ - hipNow[2]) > 0.975 * f.reach);
      if (!f.swinging && (lifted || stretched) && (travel > 1e-3 || stretched)) this.lift(f, body, P, rate * g.ratio, duty, fwd);
      let at;
      if (!f.swinging) at = /** @type {Vec3} */ ([f.plant[0], f.plant[1], f.restZ]);
      else {
        f.progress += dt / f.swingTime;
        if (f.progress >= 1) {
          f.swinging = false;
          f.progress = 1;
          f.plant = [f.target[0], f.target[1], f.restZ];
          at = /** @type {Vec3} */ ([...f.plant]);
        } else {
          const ts = f.progress;
          // A foot lifts quickly and settles slowly: the arc peaks early, and it reaches ahead before it lands.
          const e = smooth(ts) * 0.85 + ts * 0.15;
          const height = (0.16 * f.reach + 0.015 * this.L) * (0.55 + 0.45 * clamp(body.speedFrac * 2, 0, 1));
          const arc = height * Math.pow(Math.sin(Math.PI * Math.pow(ts, 0.75)), 1.1);
          at = [lerp(f.lift[0], f.target[0], e), lerp(f.lift[1], f.target[1], e), f.restZ + arc];
          f.plant = [at[0], at[1], f.restZ];
        }
      }
      // The foot rolls through a step: toes up as it lands, flat under the body, then heel up and toes down as it leaves,
      // and stays toes-down as it swings, coming level again as it nears the ground. Standing, it is flat.
      const rollAmp = clamp(body.speedFrac * 3, 0, 1);
      let roll = 0;
      if (f.swinging) roll = lerp(0.6, -0.3, smooth(clamp(f.progress, 0, 1)));
      else if (f.stanceT < 0.15) roll = lerp(-0.3, 0, f.stanceT / 0.15);
      else if (f.stanceT > 0.6) roll = 0.6 * smooth((f.stanceT - 0.6) / 0.4);
      f.roll += (roll * rollAmp - f.roll) * (1 - Math.exp(-20 * dt));
      const ploc = this.rest.ploc[f.fan[1]];
      f.rollLift = Math.hypot(ploc[0], ploc[1]) * Math.sin(Math.max(0, f.roll));
      if (!f.swinging) at[2] = f.restZ + f.rollLift;
      if (f.swinging || f.progress >= 1) {
        // A foot in flight, or just down, is held within its leg's reach of the hip it is under now: a body that turns or
        // has not yet sunk to meet a long step cannot land a foot where the leg cannot get to.
        const hip = P[f.limb[0]];
        const up = hip[2] - f.restZ;
        const room = Math.sqrt(Math.max(0, (0.97 * f.reach) ** 2 - up * up));
        const ox = at[0] - hip[0];
        const oy = at[1] - hip[1];
        const od = Math.hypot(ox, oy);
        if (od > room && od > 1e-9) {
          at[0] = hip[0] + (ox / od) * room;
          at[1] = hip[1] + (oy / od) * room;
          if (!f.swinging) f.plant = [at[0], at[1], f.restZ];
        }
      }
      this.reach(f, at, pose, body, f.swinging ? f.progress : 0);
    }
    this.ready = true;
  }

  /**
   * Lift a foot: its flight starts where it stands and lands half a stance ahead of home.
   * @param {Foot} f
   * @param {{ speed: number, omega: number, psi: number, anchor: Vec3 }} body
   * @param {Vec3[]} P
   * @param {number} groupRate cycles a second
   * @param {number} duty
   * @param {Vec3} fwd
   */
  lift(f, body, P, groupRate, duty, fwd) {
    f.swinging = true;
    f.progress = 0;
    f.lift = [...f.plant];
    const rx = f.home[0] - body.anchor[0];
    const ry = f.home[1] - body.anchor[1];
    const vx = fwd[0] * body.speed - body.omega * ry;
    const vy = fwd[1] * body.speed + body.omega * rx;
    const stanceTime = duty / Math.max(groupRate, 1e-3);
    const lead = Math.min(f.swingTime + 0.5 * stanceTime, 0.8);
    f.target = [f.home[0] + vx * lead, f.home[1] + vy * lead, f.restZ];
    // Never further from where home will be at touchdown than the stride allows: the hips go lower to meet it, but only so far.
    const hx = f.home[0] + vx * f.swingTime;
    const hy = f.home[1] + vy * f.swingTime;
    const ox = f.target[0] - hx;
    const oy = f.target[1] - hy;
    const od = Math.hypot(ox, oy);
    const maxOff = 0.98 * f.range;
    if (od > maxOff) {
      f.target[0] = hx + (ox / od) * maxOff;
      f.target[1] = hy + (oy / od) * maxOff;
    }
  }

  /**
   * Reach one leg to a foot position with a two-bone solve, after the paper's limb solver: a leg is a thigh and a shin
   * (a limb of more segments is two rigid halves, each keeping the bends the body gave it, joined at the middle), so
   * the knee is where the law of cosines puts it: the hip and the goal fix the distance, the two lengths fix the
   * angle, and the side the knee points to is the side the leg's rest shape bulges to, carried with the body, so it
   * can never flip. Each bone then takes the rotation of its half turned onto the new chord (and its bend plane
   * onto the new one) from its rest orientation, so a bone's roll is the skin's own. The sole stays level on the
   * ground and follows the leg in flight.
   * @param {Foot} f
   * @param {Vec3} target
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ yawOf: (bone: number) => number }} body
   * @param {number} flight 0 on the ground .. 1 in the air
   */
  reach(f, target, pose, body, flight) {
    const { P, Q } = pose;
    const segs = f.limb.length;
    /** @type {Vec3[]} */
    const pre = f.limb.map((b) => [...P[b]]);
    pre.push([...P[f.fan[0]]]);
    const preQ = f.limb.map((b) => /** @type {Quat} */ ([...Q[b]]));
    const hip = pre[0];
    const s = Math.max(1, Math.min(segs - 1, f.split));
    const knee0 = pre[Math.min(s, segs)];
    const end0 = pre[segs];
    const a = dist(hip, knee0);
    const b = dist(knee0, end0);
    // The goal, no further than the two halves reach, and no nearer than the difference of their lengths.
    const toGoal = sub(target, hip);
    const dg = Math.hypot(toGoal[0], toGoal[1], toGoal[2]) || 1e-9;
    const d = clamp(dg, Math.abs(a - b) + 1e-4, a + b - 1e-4);
    const unitNew = /** @type {Vec3} */ ([toGoal[0] / dg, toGoal[1] / dg, toGoal[2] / dg]);
    const T = addScaled(hip, unitNew, d);
    const axisPre = sub(end0, hip);
    const lenPre = Math.hypot(axisPre[0], axisPre[1], axisPre[2]) || 1e-9;
    const unitPre = /** @type {Vec3} */ ([axisPre[0] / lenPre, axisPre[1] / lenPre, axisPre[2] / lenPre]);
    const aim = qfromTo(unitPre, unitNew);
    if (segs < 2 || a < 1e-9 || b < 1e-9) {
      // One bone: it is turned onto the goal.
      for (let k = 0; k < segs; k++) {
        Q[f.limb[k]] = qmul(aim, preQ[k]);
        P[f.limb[k]] = addScaled(hip, qrot(aim, sub(pre[k], hip)), 1);
      }
      this.sole(f, P[f.limb[segs - 1]] ? T : T, aim, pose, body, flight);
      return;
    }
    // The side the knee points to: the way the rest knee lies off the hip-ankle line, carried onto the new line.
    const off = sub(sub(knee0, hip), scaleV(unitPre, dot(sub(knee0, hip), unitPre)));
    const offLen = Math.hypot(off[0], off[1], off[2]);
    const poleRest = offLen > 1e-6 * this.L ? /** @type {Vec3} */ ([off[0] / offLen, off[1] / offLen, off[2] / offLen]) : norm(cross(unitPre, [0, 0, 1]));
    // The knee points at a fixed side of the body (the way it bulged at rest), turned to lie square to the new chord: so a
    // foot reaching ahead or behind never swings the knee through the chord to the wrong side.
    const pd = dot(poleRest, unitNew);
    const squared = /** @type {Vec3} */ ([poleRest[0] - unitNew[0] * pd, poleRest[1] - unitNew[1] * pd, poleRest[2] - unitNew[2] * pd]);
    const sqLen = Math.hypot(squared[0], squared[1], squared[2]);
    const pole = sqLen > 0.2 ? /** @type {Vec3} */ ([squared[0] / sqLen, squared[1] / sqLen, squared[2] / sqLen]) : qrot(aim, poleRest);
    const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const knee = addScaled(addScaled(hip, unitNew, a * cosA), pole, a * sinA);
    // The bend plane's normal, before and after.
    const zRest = norm(cross(unitPre, poleRest));
    const zNew = norm(cross(unitNew, pole));
    /**
     * The rotation that takes a rest half (chord `from`, in the rest bend plane) onto the new chord `to`, its plane onto the new one.
     * @param {Vec3} from
     * @param {Vec3} to
     * @returns {Quat}
     */
    const turn = (from, to) => {
      const yr = norm(cross(zRest, from));
      const yn = norm(cross(zNew, to));
      return qmul(qfromBasis(to, yn, zNew), qconj(qfromBasis(from, yr, zRest)));
    };
    const upper = turn(norm(sub(knee0, hip)), norm(sub(knee, hip)));
    const lower = turn(norm(sub(end0, knee0)), norm(sub(T, knee)));
    for (let k = 0; k < segs; k++) {
      if (k < s) {
        Q[f.limb[k]] = qmul(upper, preQ[k]);
        P[f.limb[k]] = addScaled(hip, qrot(upper, sub(pre[k], hip)), 1);
      } else {
        Q[f.limb[k]] = qmul(lower, preQ[k]);
        P[f.limb[k]] = addScaled(knee, qrot(lower, sub(pre[k], knee0)), 1);
      }
    }
    this.sole(f, T, aim, pose, body, flight);
  }

  /**
   * The foot's own bones, after the leg is placed: the sole flat on the ground (the parent's heading only), easing to
   * the leg's own pose in flight, and the toes after it.
   * @param {Foot} f
   * @param {Vec3} ankle
   * @param {Quat} aim
   * @param {{ P: Vec3[], Q: Quat[] }} pose
   * @param {{ yawOf: (bone: number) => number }} body
   * @param {number} flight
   */
  sole(f, ankle, aim, pose, body, flight) {
    const { P, Q } = pose;
    const [f0, f1] = f.fan;
    P[f0] = [...ankle];
    const yaw = body.yawOf(f.parent);
    const level = qmul(qaxis([0, 0, 1], yaw), this.rest.restQ[f0]);
    // The sole is level on the ground, rolled about the body's lateral axis by the step, and in flight follows the leg a little.
    const rolled = qmul(qaxis([-Math.sin(yaw), Math.cos(yaw), 0], f.roll), level);
    Q[f0] = slerpQ(rolled, qmul(aim, Q[f0]), 0.3 * Math.sin(Math.PI * flight));
    const off = qrot(Q[f0], this.rest.ploc[f1]);
    P[f1] = [P[f0][0] + off[0], P[f0][1] + off[1], P[f0][2] + off[2]];
    Q[f1] = qmul(Q[f0], this.rest.qloc[f1]);
  }
}

/**
 * Spherical interpolation of two unit quaternions.
 * @param {Quat} a
 * @param {Quat} b
 * @param {number} t
 * @returns {Quat}
 */
export function slerpQ(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  /** @type {Quat} */
  let bb = b;
  if (d < 0) {
    d = -d;
    bb = [-b[0], -b[1], -b[2], -b[3]];
  }
  if (d > 0.9995) {
    const q = /** @type {Quat} */ ([lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), lerp(a[2], bb[2], t), lerp(a[3], bb[3], t)]);
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  const th = Math.acos(d);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}

/**
 * Solve a 3x3 linear system by Cramer's rule.
 * @param {number[][]} m
 * @param {number[]} r
 * @returns {[number, number, number]}
 */
function solve3(m, r) {
  const det = (/** @type {number[][]} */ a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  if (Math.abs(d) < 1e-18) return [r[0] / Math.max(1e-9, m[0][0]), 0, 0];
  const col = (/** @type {number} */ c) => m.map((row, i) => row.map((v, j) => (j === c ? r[i] : v)));
  return [det(col(0)) / d, det(col(1)) / d, det(col(2)) / d];
}
