// @ts-check
// The planet camera, as in Spore: one continuous zoom from a whole-globe view, looking straight down at the
// planet's centre, to a few units above the ground, tilting towards the horizon as it nears the surface.
// Its state is a focus point on the surface, a heading (a tangent carried with the focus, so the poles are
// not special) and a distance; dragging turns the globe at orbit and pans across the ground close up.

import * as THREE from "three";

/** Tilt from straight down, at the ground, in radians. */
const MAX_TILT = 1.3;
/** Below this distance the camera is fully tilted; above the next, it looks straight down. */
const TILT_FULL = 12;
const TILT_NONE = 1400;
/** Below this height above the ground trunks are solid to the camera; higher up it is over them. */
const SOLID_BELOW = 20;
/** Radius of the room the camera keeps about itself, world units: enough that no trunk meets the lens. */
const EYE = 1.1;

/** @param {number} a @param {number} b @param {number} v */
const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Tilt from straight down for a distance to the focus: zero at orbit, rising smoothly (in log distance)
 * towards the ground.
 * @param {number} dist
 */
export function tiltFor(dist) {
  return MAX_TILT * (1 - smoothstep(Math.log(TILT_FULL), Math.log(TILT_NONE), Math.log(dist)));
}

const q = new THREE.Quaternion();
const axis = new THREE.Vector3();
const move = new THREE.Vector3();
const from = new THREE.Vector3();
const right = new THREE.Vector3();
const target = new THREE.Vector3();
const offset = new THREE.Vector3();

export class PlanetCamera {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {number} radius planet sea-level radius
   * @param {(x: number, y: number, z: number) => number} surfaceRadius ground or sea radius for a direction
   */
  constructor(camera, radius, surfaceRadius) {
    this.camera = camera;
    this.radius = radius;
    this.surfaceRadius = surfaceRadius;
    this.focus = new THREE.Vector3(0, 0, 1);
    this.forward = new THREE.Vector3(0, 1, 0);
    this.minDist = 2.5;
    this.maxDist = radius * 4.5;
    this.dist = radius * 3.2;
    this.distTarget = this.dist;
    /** Extra tilt the player adds with a right-drag, in radians. */
    this.tiltBias = 0;
    /** Least tilt from straight down, radians, up to about the whole globe: a ship is flown looking ahead. */
    this.lean = 0;
    this.groundRadius = radius;
    this.altitude = this.dist;
    this.clearance = 0.8;
    /**
     * What stands in the way near the ground, if anything: trunks and boulders, which the view then goes round
     * instead of through (see src/core/solids.js). Asked anew each time, since worlds change.
     * @type {(() => import("../../core/solids.js").Solids | null) | null}
     */
    this.solids = null;
    /** Radius of a body that walks at the focus, world units; 0 when it is the camera itself that moves. */
    this.walker = 0;
    /**
     * A flight in progress: the focus turns along the great circle while the distance changes in log
     * space, so every scale passes at the same pace.
     * @type {{ from: THREE.Vector3, to: THREE.Vector3, fromDist: number, toDist: number, t: number, seconds: number } | null}
     */
    this.flight = null;
    /**
     * Called when the player zooms out past the whole globe (the space views take over from there).
     * @type {((factor: number) => void) | null}
     */
    this.onZoomOut = null;
  }

  /**
   * Fly smoothly to a focus and distance.
   * @param {{ focus: THREE.Vector3 | number[], dist: number }} view
   * @param {number} seconds
   */
  flyTo(view, seconds) {
    const to = Array.isArray(view.focus) ? new THREE.Vector3(view.focus[0], view.focus[1], view.focus[2]) : view.focus.clone();
    this.flight = { from: this.focus.clone(), to: to.normalize(), fromDist: this.dist, toDist: view.dist, t: 0, seconds: Math.max(1e-3, seconds) };
    this.tiltBias = 0;
  }

  /** Whether a flight is under way. */
  get flying() {
    return this.flight !== null;
  }

  /** Stop a flight where it is (the player took the controls). */
  cancelFlight() {
    if (!this.flight) return;
    this.flight = null;
    this.distTarget = this.dist;
  }

  /** @param {number} radius a new body's sea-level radius */
  setRadius(radius) {
    this.radius = radius;
    this.maxDist = radius * 4.5;
    this.groundRadius = radius;
  }

  /**
   * Jump to a view.
   * @param {{ focus: THREE.Vector3, forward?: THREE.Vector3, dist: number }} view
   */
  set(view) {
    this.focus.copy(view.focus).normalize();
    if (view.forward) this.forward.copy(view.forward);
    this.orthonormalise();
    this.dist = this.distTarget = Math.max(this.minDist, Math.min(this.maxDist, view.dist));
    this.tiltBias = 0;
    this.groundRadius = this.surfaceRadius(this.focus.x, this.focus.y, this.focus.z);
  }

  orthonormalise() {
    this.forward.addScaledVector(this.focus, -this.forward.dot(this.focus));
    if (this.forward.lengthSq() < 1e-8) {
      // Heading lost (only if set straight along the focus): pick any tangent.
      this.forward.set(this.focus.y, -this.focus.x, 0);
      if (this.forward.lengthSq() < 1e-8) this.forward.set(1, 0, 0);
      this.forward.addScaledVector(this.focus, -this.forward.dot(this.focus));
    }
    this.forward.normalize();
  }

  /** @param {number} factor multiply the distance (smoothed) */
  zoom(factor) {
    if (factor > 1 && this.onZoomOut && this.distTarget >= this.maxDist * 0.999) {
      this.onZoomOut(factor);
      return;
    }
    this.distTarget = Math.max(this.minDist, Math.min(this.maxDist, this.distTarget * factor));
  }

  /**
   * Drag the ground under the pointer.
   * @param {number} dx pixels
   * @param {number} dy pixels
   * @param {number} viewHeight pixels
   */
  pan(dx, dy, viewHeight) {
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    // Ground per pixel at the focus; capped so a drag at orbit turns the globe at a sensible rate.
    const perPixel = (2 * Math.min(this.dist, this.radius * 2) * Math.tan(fov / 2)) / viewHeight;
    right.crossVectors(this.forward, this.focus);
    move.copy(right).multiplyScalar(-dx).addScaledVector(this.forward, dy);
    const len = move.length();
    if (len < 1e-9) return;
    const angle = (len * perPixel) / this.groundRadius;
    axis.crossVectors(this.focus, move).normalize();
    q.setFromAxisAngle(axis, angle);
    this.goRound(q);
    this.focus.applyQuaternion(q).normalize();
    this.forward.applyQuaternion(q);
    // The camera goes along, so a second drag in the same frame starts from where it is.
    this.camera.position.applyQuaternion(q);
    this.orthonormalise();
  }

  /**
   * Bend a move round what stands in the way, in place.
   * @param {THREE.Quaternion} turn the move, as a turn about the planet's centre
   */
  goRound(turn) {
    if (!this.walker && this.altitude > SOLID_BELOW) return;
    const solids = this.solids?.();
    if (!solids) return;
    from.copy(this.walker ? this.focus : this.camera.position).normalize();
    move.copy(from).applyQuaternion(turn);
    const to = [move.x, move.y, move.z];
    const met = this.walker ? solids.move([from.x, from.y, from.z], to, this.walker) : solids.move([from.x, from.y, from.z], to, EYE, Math.max(0, this.altitude - EYE));
    if (met) turn.setFromUnitVectors(from, move.set(to[0], to[1], to[2]));
  }

  /** @param {number} angle radians, turns the heading about the focus */
  turn(angle) {
    q.setFromAxisAngle(this.focus, angle);
    this.forward.applyQuaternion(q);
    this.orthonormalise();
  }

  /** @param {number} delta radians added to the automatic tilt */
  tilt(delta) {
    this.tiltBias = Math.max(-0.6, Math.min(0.5, this.tiltBias + delta));
  }

  /** @param {number} dt seconds */
  update(dt) {
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const e = f.t * f.t * (3 - 2 * f.t);
      // Turn the focus (and the heading with it) to its place along the great circle.
      const angle = f.from.angleTo(f.to);
      axis.crossVectors(f.from, f.to);
      // Exactly opposite points have no single great circle: go over the heading's.
      if (axis.lengthSq() < 1e-12) axis.crossVectors(f.from, this.forward);
      const next = angle < 1e-9 ? f.to.clone() : f.from.clone().applyAxisAngle(axis.normalize(), angle * e);
      q.setFromUnitVectors(this.focus, next.normalize());
      this.focus.copy(next);
      this.forward.applyQuaternion(q);
      this.orthonormalise();
      this.dist = this.distTarget = Math.exp(Math.log(f.fromDist) + (Math.log(f.toDist) - Math.log(f.fromDist)) * e);
      if (f.t >= 1) this.flight = null;
    }
    const k = 1 - Math.exp(-dt * 9);
    this.dist += (this.distTarget - this.dist) * k;
    const f = this.focus;
    const ground = this.surfaceRadius(f.x, f.y, f.z);
    this.groundRadius += (ground - this.groundRadius) * (1 - Math.exp(-dt * 12));
    const lean = this.lean * (1 - smoothstep(Math.log(this.radius * 0.9), Math.log(this.radius * 3), Math.log(this.dist)));
    const tilt = Math.max(lean, tiltFor(this.dist));
    const t = Math.max(0, Math.min(1.45, tilt + this.tiltBias * (tilt / MAX_TILT)));
    target.copy(f).multiplyScalar(this.groundRadius);
    offset.copy(f).multiplyScalar(Math.cos(t)).addScaledVector(this.forward, -Math.sin(t)).multiplyScalar(this.dist);
    const cam = this.camera;
    cam.position.copy(target).add(offset);
    // Never inside the ground: lift the camera clear of whatever is under it.
    const camR = cam.position.length();
    const under = this.surfaceRadius(cam.position.x / camR, cam.position.y / camR, cam.position.z / camR);
    const minR = under + this.clearance;
    if (camR < minR) cam.position.multiplyScalar(minR / camR);
    this.altitude = cam.position.length() - under;
    cam.up.copy(f).multiplyScalar(Math.sin(t)).addScaledVector(this.forward, Math.cos(t));
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }

  /** The view as plain data, for links and tests. */
  view() {
    return {
      focus: this.focus.toArray(),
      forward: this.forward.toArray(),
      dist: this.dist,
      altitude: this.altitude,
      tilt: tiltFor(this.dist) + this.tiltBias,
    };
  }
}
