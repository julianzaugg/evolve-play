// @ts-check
// How a walking vehicle's legs go. A foot that is down stays where it stands on the ground while the body passes over
// it; one that is up swings to where the body will want it next. Hip, knee and ankle follow from where the foot is.
// Slow, most feet are down at once; fast, there are moments when none is. Render-side only.

import * as THREE from "three";

/** @typedef {import("../build/piece-view.js").Shown} Shown */
/** @typedef {"thigh" | "shin" | "foot" | "sleeve" | "piston"} LimbRole */
/** Where a leg's joints are at rest, in its own space; `sole` how far the ankle is over the ground. @typedef {{ knee: [number, number, number], ankle: [number, number, number], sole: number }} LimbRest */
/**
 * One leg as it goes: where its foot is, where it left the ground and how high it was carried, in the scenery.
 * @typedef {{ shown: Shown, copy: number, rest: LimbRest, size: number, beat: number, foot: THREE.Vector3, from: THREE.Vector3, down: boolean, lifted: number }} Leg
 */
/** How the body goes: its place, which way it looks, its speed along that and how fast it comes round. @typedef {{ x: number, z: number, yaw: number, speed: number, turning: number }} Going */

const clamp01 = (/** @type {number} */ v) => Math.max(0, Math.min(1, v));
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ u) => a + (b - a) * u;
const soft = (/** @type {number} */ u) => u * u * (3 - 2 * u);

const home = new THREE.Vector3();
const way = new THREE.Vector3();
const goal = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const flat = new THREE.Matrix3();
const [hip, knee, ankle, pole, dir] = Array.from({ length: 5 }, () => new THREE.Vector3());
const [bx, by, bz] = Array.from({ length: 3 }, () => new THREE.Vector3());
const [m1, m2] = [new THREE.Matrix4(), new THREE.Matrix4()];
const [q1, q2] = [new THREE.Quaternion(), new THREE.Quaternion()];
const Z = new THREE.Vector3(0, 0, 1);

/** The turn that takes a bone from how it was drawn to how it lies, its hinge along with it. @param {THREE.Quaternion} out @param {THREE.Vector3} was @param {THREE.Vector3} wasHinge @param {THREE.Vector3} now @param {THREE.Vector3} nowHinge */
function boneTurn(out, was, wasHinge, now, nowHinge) {
  bx.copy(was).normalize();
  bz.copy(wasHinge).normalize();
  q1.setFromRotationMatrix(m1.makeBasis(bx, by.crossVectors(bz, bx), bz));
  bx.copy(now).normalize();
  bz.copy(nowHinge).normalize();
  q2.setFromRotationMatrix(m2.makeBasis(bx, by.crossVectors(bz, bx), bz));
  return out.copy(q2).multiply(q1.invert());
}

/**
 * Where the knee goes for an ankle: two bones of fixed length, bent towards `toward`. The ankle is brought within reach.
 * @param {THREE.Vector3} out @param {THREE.Vector3} foot changed if it is out of reach @param {number} upper @param {number} lower @param {THREE.Vector3} toward
 */
export function kneeFor(out, foot, upper, lower, toward) {
  const far = Math.max(Math.abs(upper - lower) * 1.02, Math.min((upper + lower) * 0.995, foot.length()));
  foot.setLength(far);
  dir.copy(foot).divideScalar(far);
  const along = (upper * upper - lower * lower + far * far) / (2 * far);
  pole.copy(toward).addScaledVector(dir, -toward.dot(dir)).normalize();
  return out.copy(dir).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
}

/** How the legs go at a speed, for legs of a size: how far a foot is passed over, the share of a stride it is down, and strides a second. @param {number} speed @param {number} size */
export function gaitAt(speed, size) {
  const sweep = size * mix(0.55, 1.3, clamp01(speed / (7 * size)));
  const duty = mix(0.68, 0.32, clamp01(speed / (13 * size)));
  return { sweep, duty, rate: (speed * duty) / sweep };
}

export class Walker {
  constructor() {
    /** @type {Leg[]} */
    this.legs = [];
    this.phase = 0;
    /** How far the body is carried up or down by its stride. */
    this.bob = 0;
    /** Feet that came down this time. @type {THREE.Vector3[]} */
    this.landed = [];
  }

  /** Take up the legs of a vehicle, every foot under its hip. @param {Iterable<Shown>} shown @param {Going} at */
  begin(shown, at) {
    this.phase = this.bob = 0;
    this.legs = [];
    const pairs = [...shown].filter((s) => s.moving.some((m) => m.move.limb)).sort((a, b) => a.piece.at[0] - b.piece.at[0]);
    pairs.forEach((s, i) => {
      const { rest } = /** @type {{ rest: LimbRest }} */ (s.moving.find((m) => m.move.limb)?.move.limb);
      // Those at opposite corners go together.
      s.copies.forEach((_, copy) => this.legs.push({ shown: s, copy, rest, size: s.piece.size[0], beat: ((i + copy) % 2) * 0.5, foot: new THREE.Vector3(), from: new THREE.Vector3(), down: true, lifted: 0 }));
    });
    for (const l of this.legs) l.foot.copy(this.homeOf(l, at));
  }

  /** Where a foot would stand if the vehicle stood still, the ankle's place over the ground. @param {Leg} l @param {Going} g */
  homeOf(l, g) {
    home.set(...l.rest.ankle).applyMatrix4(l.shown.copies[l.copy].matrix);
    const [c, s] = [Math.cos(g.yaw), Math.sin(g.yaw)];
    return home.set(g.x + c * home.x - s * home.z, l.rest.sole * l.size, g.z + s * home.x + c * home.z);
  }

  /** @param {number} dt @param {Going} g */
  step(dt, g) {
    this.landed.length = 0;
    if (!this.legs.length) return;
    const size = this.legs.reduce((sum, l) => sum + l.size, 0) / this.legs.length;
    let fastest = 0;
    let astray = 0;
    for (const l of this.legs) {
      const h = this.homeOf(l, g);
      fastest = Math.max(fastest, Math.hypot(this.passing(l, g).x, way.z));
      astray = Math.max(astray, Math.hypot(l.foot.x - h.x, l.foot.z - h.z));
    }
    const { sweep, duty, rate } = gaitAt(fastest, size);
    // Standing, it still brings its feet back under it.
    const pace = Math.max(rate, astray > 0.08 * size ? 1.3 : 0);
    const was = this.phase;
    this.phase += pace * dt;
    const going = clamp01(fastest / (1.5 * size));
    const air = clamp01((0.5 - duty) / 0.18);
    this.bob = -size * going * mix(0.025, 0.075, air) * Math.cos(4 * Math.PI * (this.phase - duty / 2));
    for (const l of this.legs) {
      const u = (((this.phase + l.beat) % 1) + 1) % 1;
      const h = this.homeOf(l, g);
      const v = this.passing(l, g);
      // Half the sweep ahead of where it belongs, so that it is passed over evenly.
      const ahead = fastest > 1e-3 ? (0.5 * sweep) / fastest : 0;
      if (u < duty || this.phase === was) {
        if (!l.down) {
          l.down = true;
          l.foot.copy(h).addScaledVector(v, Math.max(0, ahead - u / Math.max(1e-3, pace)));
          if (fastest > 1) this.landed.push(l.foot);
        }
        l.lifted = 0;
        continue;
      }
      if (l.down) {
        l.down = false;
        l.from.copy(l.foot);
      }
      const s = (u - duty) / (1 - duty);
      goal.copy(h).addScaledVector(v, (1 - u) / Math.max(1e-3, pace) + ahead);
      l.foot.lerpVectors(l.from, goal, soft(s));
      l.lifted = Math.sin(Math.PI * s);
      l.foot.y = h.y + l.lifted * l.size * mix(0.14, 0.3, going);
    }
  }

  /** How fast a leg's hip goes over the ground. @param {Leg} l @param {Going} g */
  passing(l, g) {
    const [rx, rz] = [home.x - g.x, home.z - g.z];
    return way.set(Math.cos(g.yaw) * g.speed - rz * g.turning, 0, Math.sin(g.yaw) * g.speed + rx * g.turning);
  }

  /** Bend every leg to where its foot is; the vehicle must have been put in its place. @param {THREE.Object3D} holder */
  pose(holder) {
    holder.updateMatrixWorld(true);
    for (const l of this.legs) {
      const { knee: k0, ankle: a0 } = l.rest;
      const place = l.shown.copies[l.copy].matrixWorld;
      inverse.copy(place).invert();
      ankle.copy(l.foot).applyMatrix4(inverse);
      hip.set(...k0);
      const upper = hip.length();
      const lower = Math.hypot(a0[0] - k0[0], a0[1] - k0[1], a0[2] - k0[2]);
      kneeFor(knee, ankle, upper, lower, hip);
      const wasKnee = new THREE.Vector3(...k0);
      const wasAnkle = new THREE.Vector3(...a0);
      const wasHinge = new THREE.Vector3().crossVectors(wasAnkle, wasKnee);
      const hinge = new THREE.Vector3().crossVectors(ankle, knee);
      const thigh = boneTurn(new THREE.Quaternion(), wasKnee, wasHinge, knee, hinge);
      const shin = boneTurn(new THREE.Quaternion(), wasAnkle.clone().sub(wasKnee), wasHinge, ankle.clone().sub(knee), hinge);
      for (const m of l.shown.moving) {
        if (!m.move.limb) continue;
        const o = m.meshes[l.copy];
        const { role } = m.move.limb;
        if (role === "thigh") o.quaternion.copy(thigh);
        else if (role === "shin") {
          o.position.copy(knee);
          o.quaternion.copy(shin);
        } else if (role === "foot") {
          // Flat on the ground however the body leans, its toes hanging while it is carried.
          o.position.copy(ankle);
          flat.setFromMatrix4(inverse);
          by.set(0, 1, 0).applyMatrix3(flat).normalize();
          bx.set(1, 0, 0).transformDirection(holder.matrixWorld).setY(0).applyMatrix3(flat).normalize();
          bz.crossVectors(bx, by).normalize();
          bx.crossVectors(by, bz);
          o.quaternion.setFromRotationMatrix(m1.makeBasis(bx, by, bz)).multiply(q1.setFromAxisAngle(Z, -0.55 * l.lifted));
        } else {
          // A ram between the two bones: each half is fixed to its own and looks at the other.
          const { from, to } = /** @type {{ from: [number, number, number], to: [number, number, number] }} */ (m.move.limb);
          const a = new THREE.Vector3(...from).applyQuaternion(thigh);
          const b = new THREE.Vector3(...to).sub(wasKnee).applyQuaternion(shin).add(knee);
          const rest = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
          o.position.copy(role === "sleeve" ? a : b);
          o.quaternion.setFromUnitVectors(rest, b.sub(a).normalize());
        }
      }
    }
  }
}
