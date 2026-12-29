// @ts-check
// One continuous zoom from the ground to the whole galaxy, as in Spore: the planet's own camera up to a
// whole-globe view, then an orbit camera round the star system, then one over the galaxy.
//
// Each scale has its own frame and units, so precision holds across ten orders of magnitude:
// - the planet frame: world units, the planet's centre at the origin (`PlanetCamera` drives it);
// - the system frame: system units (the home world's radius), the star at the origin, y up;
// - the galaxy frame: light years, the galaxy's centre at the origin, y up.
// The camera lives in one frame at a time (its anchor) and is handed over at fixed distances, re-expressed
// in the next frame; the other frames' cameras are derived from it every frame, so each layer draws the
// same view in its own units. A planet frame is turned against the system frame (`planetTurn`) so that its
// fixed sun lies towards the star.

import * as THREE from "three";
import { SYSTEM, WORLD_TYPES, splitKey, systemOf, worldOf, worldPosition } from "../../core/space/system.js";
import { nearestStar } from "../../core/space/galaxy.js";
import { drawnPosition, worldTurn } from "./system-view.js";

/** @typedef {import("../../core/space/galaxy.js").Galaxy} Galaxy */
/** @typedef {import("../planet/planet-camera.js").PlanetCamera} PlanetCamera */
/** @typedef {"planet" | "system" | "galaxy"} Anchor */

/**
 * Below this distance from a world's centre, in its radii, the planet's own camera takes over (just past
 * the whole-globe view, which `PlanetCamera.maxDist` sets at 4.5 radii above the ground).
 */
export const PLANET_HANDOVER = 5.4;
/**
 * The planet frame draws its world whole (rather than its picture) closer than this many of its radii,
 * and no further than 40 system units, where the system view starts drawing worlds larger (`worldScale`).
 */
export const PLANET_LAYER_DIST = 36;
/**
 * How fast the galaxy turns, radians per second of space time: once in twenty minutes, slow enough to be
 * felt rather than watched. The galaxy keeps its own frame (stars never move in it); the galaxy camera and
 * the far sky turn against it instead, so it turns on screen, arms trailing.
 */
export const GALAXY_SPIN = (Math.PI * 2) / 1200;

/**
 * How much slower worlds move on their orbits seen from close to a planet than from across the system.
 * The planet frame turns once a year to keep its sun on the star, so at full pace its sky would wheel
 * round in four minutes; slowed, it holds still, while the system view still shows the worlds moving.
 */
const NEAR_PACE = 1 / 40;

/** A world's own fields are made ready this much further out than its planet frame starts drawing it. */
const PRELOAD = 1.6;

/**
 * Whether a world has ground the planet renderer can draw, so the camera can go down to it.
 * @param {import("../../core/space/system.js").Planet | undefined | null} p
 */
export function landable(p) {
  return !!p && WORLD_TYPES[p.type].land !== null;
}

/**
 * Closer than this (system units) a world with ground is drawn whole by a planet renderer of its own.
 * @param {number} radius a world's radius, system units
 */
export const layerDist = (radius) => Math.min(40, PLANET_LAYER_DIST * radius);
/** Farthest the galaxy view goes, light years. */
export const GALAXY_MAX = 3400;
/** Within this distance of the plane's focus, zooming in draws the focus to the nearest star. */
const MAGNET = 70;
/** How fast flights zoom, in e-folds of distance per second. */
const FLIGHT_ZOOM = 3.2;

/** Preferred pitch above the plane for the system and galaxy views. */
const SYSTEM_PITCH = 0.75;
const GALAXY_PITCH = 0.95;

/**
 * The distance (system units) beyond which a system hands over to the galaxy.
 * @param {import("../../core/space/system.js").StarSystem} system
 */
export function systemMax(system) {
  return Math.max(700, system.extent * 2.6);
}

/**
 * The distance that frames a system: its inner worlds fill the view, as Spore's system view does.
 * @param {import("../../core/space/system.js").StarSystem} system
 */
export function systemFraming(system) {
  const n = system.planets.length;
  if (!n) return system.star.radius * 30;
  return Math.min(systemMax(system) * 0.7, system.planets[Math.min(n - 1, 3)].a * 2.4);
}

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const pos = { x: 0, y: 0, z: 0 };
const pos2 = { x: 0, y: 0, z: 0 };

/**
 * An orbit camera's state: a target, a heading round it and a height above the plane.
 * @typedef {object} OrbitState
 * @property {THREE.Vector3} target
 * @property {number} yaw
 * @property {number} pitch
 * @property {number} dist
 * @property {number} distTarget
 * @property {THREE.Vector3} up smoothed towards +y after a handover from a tilted planet view
 */

/** @returns {OrbitState} */
const orbitState = () => ({ target: new THREE.Vector3(), yaw: 0, pitch: SYSTEM_PITCH, dist: 100, distTarget: 100, up: new THREE.Vector3(0, 1, 0) });

/**
 * A journey the camera is making: to a planet, a system or the galaxy view.
 * @typedef {{ level: Anchor, star: number, planet: number }} Goal
 */

export class SpaceNavigator {
  /**
   * @param {{ galaxy: Galaxy, planet: PlanetCamera, planetCamera: THREE.PerspectiveCamera, sun: THREE.Vector3, radius: number }} options
   *   `planet` the planet camera's control, `planetCamera` the camera it moves, `sun` the planet frame's
   *   direction to the sun, `radius` the planet frame's world units per system unit
   */
  constructor({ galaxy, planet, planetCamera, sun, radius }) {
    this.galaxy = galaxy;
    this.planet = planet;
    this.planetCamera = planetCamera;
    this.sun = sun;
    this.radius = radius;
    /** @type {Anchor} */
    this.anchor = "planet";
    /** The star whose system is in view (or was last), and the home star and world. */
    this.star = galaxy.home;
    this.homeStar = galaxy.home;
    this.homePlanet = Math.max(0, systemOf(galaxy, galaxy.home).home);
    /**
     * The world the planet frame holds (the home world at first); landing elsewhere asks `onFrame` to load
     * that world, which then calls `setFrame`.
     */
    this.frameStar = this.homeStar;
    this.framePlanet = this.homePlanet;
    /** @type {((star: number, planet: number) => void) | null} */
    this.onFrame = null;
    /** Selection: a star in the galaxy view, a world (or -1 for the star) in the system view. */
    this.selectedStar = galaxy.home;
    this.selectedPlanet = -1;
    /** The orbit clock, seconds: worlds' places on their orbits and the galaxy's turn (see `advance`). */
    this.time = 0;
    this.sys = orbitState();
    this.gal = orbitState();
    this.gal.pitch = GALAXY_PITCH;
    /** Easing of the system view's target after the selection changes. */
    this.blend = 1;
    this.blendFrom = new THREE.Vector3();
    this.systemCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e5);
    this.galaxyCamera = new THREE.PerspectiveCamera(45, 1, 0.001, 1e5);
    /** The planet frame turned into the system frame. */
    this.planetTurn = new THREE.Quaternion();
    /** Where the planet frame's world is in its system now. */
    this.framePosition = new THREE.Vector3();
    /** @type {Goal | null} */
    this.goal = null;
    /** Seconds the galaxy view still draws its target to a star, after a zoom in. */
    this.pulling = 0;
    /** Called when a flight that ends in the planet frame arrives. */
    /** @type {(() => void) | null} */
    this.onArrive = null;
    /**
     * While set, this places the camera every frame instead of the player (see `place`): the title screen and
     * the introduction.
     * @type {((dt: number) => void) | null}
     */
    this.staged = null;
    // Zooming out past the whole globe hands over to the system.
    planet.onZoomOut = (factor) => this.leavePlanet(factor);
  }

  /** @param {Galaxy} galaxy */
  setGalaxy(galaxy) {
    this.galaxy = galaxy;
    this.star = this.homeStar = this.selectedStar = galaxy.home;
    this.homePlanet = Math.max(0, systemOf(galaxy, galaxy.home).home);
    this.frameStar = this.homeStar;
    this.framePlanet = this.homePlanet;
    this.selectedPlanet = -1;
    this.anchor = "planet";
    this.goal = null;
  }

  /** The system in view. */
  get system() {
    return systemOf(this.galaxy, this.star);
  }

  /** The galaxy-frame position of a star. */
  starPosition(/** @type {number} */ s, out = new THREE.Vector3()) {
    const g = this.galaxy;
    return out.set(g.x[s], g.y[s], g.z[s]);
  }

  /** The world the planet frame holds. */
  get frameWorld() {
    return worldOf(systemOf(this.galaxy, this.frameStar), this.framePlanet);
  }

  /** Whether the planet frame holds the home world. */
  get atHome() {
    return this.frameStar === this.homeStar && this.framePlanet === this.homePlanet;
  }

  /**
   * The planet frame now holds this world (its fields, body and renderer are loaded).
   * @param {number} star
   * @param {number} planet
   */
  setFrame(star, planet) {
    this.frameStar = star;
    this.framePlanet = planet;
    this.updateTurn();
  }

  /** Whether the camera is close enough to the planet frame's world to draw it whole. */
  get planetLayer() {
    if (this.star !== this.frameStar) return false;
    if (this.anchor === "planet") return true;
    if (this.anchor !== "system") return false;
    return this.systemCamera.position.distanceTo(this.framePosition) < layerDist(this.frameWorld?.radius ?? 1);
  }

  /** Whether the system layer is drawn: always but from far out in the galaxy view. */
  get systemLayer() {
    if (this.anchor !== "galaxy") return true;
    return this.gal.dist < systemMax(this.system) * SYSTEM.lyPerUnit * 5;
  }

  /** How much the galaxy layer hides the star the system layer draws, 0..1. */
  get starHidden() {
    if (this.anchor !== "galaxy") return 1;
    const near = systemMax(this.system) * SYSTEM.lyPerUnit;
    return 1 - THREE.MathUtils.smoothstep(this.gal.dist, near * 1.2, near * 5);
  }

  /**
   * Advance the orbit clock by a frame. Orbits are drawn, never simulated (nothing in the Space stage
   * depends on where a world is), so the clock runs at the pace of the view: full speed across a system
   * and in the galaxy, slowed near a planet (`NEAR_PACE`).
   * @param {number} dt seconds
   */
  advance(dt) {
    let pace = 1;
    if (this.anchor === "planet") pace = NEAR_PACE;
    else if (this.anchor === "system") pace = NEAR_PACE + (1 - NEAR_PACE) * THREE.MathUtils.smoothstep(Math.log(this.sys.dist), Math.log(15), Math.log(150));
    this.time += dt * pace;
  }

  /** How far the galaxy has turned under a fixed view, radians. */
  get spin() {
    return this.time * GALAXY_SPIN;
  }

  /** A name for the scale in view, for the status line. */
  scaleName() {
    if (this.anchor === "system") return this.sys.dist > 160 ? "Star system" : "Orbit";
    if (this.anchor === "galaxy") return this.gal.dist > 1200 ? "Galaxy" : this.gal.dist > 150 ? "Spiral arm" : "Stellar neighbourhood";
    return "";
  }

  // --- Input -------------------------------------------------------------------------------------------

  /** @param {number} factor multiply the distance (smoothed) */
  zoom(factor) {
    this.goal = null;
    if (this.anchor === "planet") {
      this.planet.zoom(factor);
      return;
    }
    const o = this.anchor === "system" ? this.sys : this.gal;
    const before = o.distTarget;
    o.distTarget *= factor;
    // Zooming in draws the view to a star for a moment; panning or zooming out lets go.
    this.pulling = factor < 1 ? 1.2 : 0;
    // Zooming out shows the plane from above, as in Spore.
    const pref = this.anchor === "system" ? SYSTEM_PITCH : GALAXY_PITCH;
    if (factor > 1) o.pitch += (pref - o.pitch) * Math.min(1, Math.log(factor) * 0.8);
    this.clampZoom();
    if (factor < 1 && o.distTarget >= before && this.anchor === "galaxy") this.magnet(1);
    void before;
  }

  /** Keep each view's zoom in its range (the handovers happen in `update`). */
  clampZoom() {
    if (this.anchor === "system") {
      const s = this.system;
      const sel = worldOf(s, this.selectedPlanet);
      const min = sel ? (landable(sel) ? PLANET_HANDOVER * sel.radius * 0.8 : sel.radius * 2.6) : s.star.radius * 2.8;
      this.sys.distTarget = Math.max(min, this.sys.distTarget);
    } else if (this.anchor === "galaxy") {
      this.gal.distTarget = Math.min(GALAXY_MAX, Math.max(systemMax(this.system) * SYSTEM.lyPerUnit * 0.6, this.gal.distTarget));
    }
  }

  /**
   * Drag: turn the view round its target (system), or pan over the plane (galaxy); `turn` turns the
   * galaxy view instead.
   * @param {number} dx pixels
   * @param {number} dy
   * @param {number} viewHeight
   * @param {boolean} turn
   * @param {{ x: number, y: number, w: number }} [at] the pointer now, css pixels in the view: the galaxy's
   *   plane under it then stays under it
   */
  drag(dx, dy, viewHeight, turn, at) {
    this.goal = null;
    if (this.anchor === "system" || turn) {
      const o = this.anchor === "system" ? this.sys : this.gal;
      o.yaw -= dx * 0.006;
      const lo = this.anchor === "system" ? -1.35 : 0.12;
      o.pitch = Math.max(lo, Math.min(1.5, o.pitch + dy * 0.005));
      return;
    }
    if (this.anchor !== "galaxy") return;
    const cam = this.galaxyCamera;
    if (at) {
      const from = this.onPlane(at.x - dx, at.y - dy, at.w, viewHeight, v1);
      const to = from && this.onPlane(at.x, at.y, at.w, viewHeight, v2);
      if (from && to) {
        this.gal.target.add(from).sub(to);
        this.gal.target.y = from.y;
        this.pulling = 0;
        this.clampTarget();
        // Pointer moves can come faster than frames: place the camera now, so the next one reads it.
        this.placeOrbit(cam, this.gal, 0, this.spin);
        return;
      }
    }
    const fov = THREE.MathUtils.degToRad(cam.fov);
    const perPixel = (2 * this.gal.dist * Math.tan(fov / 2)) / viewHeight;
    // The ground under the pointer follows it: across the screen along the camera's right, up the screen
    // along its heading on the plane (stretched by the pitch, as the plane recedes).
    const e = cam.matrixWorld.elements;
    v1.set(e[0], 0, e[2]).normalize();
    v2.set(-e[8], 0, -e[10]);
    if (v2.lengthSq() < 1e-8) v2.set(-e[4], 0, -e[6]).negate();
    v2.normalize();
    const along = 1 / Math.max(0.35, Math.sin(this.gal.pitch));
    this.gal.target.addScaledVector(v1, -dx * perPixel).addScaledVector(v2, dy * perPixel * along);
    // A pan is the player's: the pull towards a star waits for the next zoom in.
    this.pulling = 0;
    this.clampTarget();
  }

  /** Keep the galaxy view's target over the galaxy. */
  clampTarget() {
    const r = Math.hypot(this.gal.target.x, this.gal.target.z);
    const lim = this.galaxy.radius * 1.1;
    if (r > lim) this.gal.target.multiplyScalar(lim / r);
  }

  /**
   * Where a screen point meets the galaxy view's plane (through its target), or null above the horizon.
   * @param {number} x css pixels
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {THREE.Vector3} out
   */
  onPlane(x, y, w, h, out) {
    ray.setFromCamera(ndc.set((x / w) * 2 - 1, 1 - (y / h) * 2), this.galaxyCamera);
    const d = ray.ray.direction;
    if (Math.abs(d.y) < 0.05) return null;
    const t = (this.gal.target.y - ray.ray.origin.y) / d.y;
    if (t <= 0) return null;
    return out.copy(ray.ray.origin).addScaledVector(d, t);
  }

  /**
   * Select a star (galaxy view) or a world (system view; -1 the star).
   * @param {number} index
   */
  select(index) {
    if (this.anchor === "galaxy") this.selectedStar = index;
    else if (this.anchor === "system") this.selectPlanet(index);
  }

  /** @param {number} index a world, or -1 for the star */
  selectPlanet(index) {
    if (index === this.selectedPlanet) return;
    this.selectedPlanet = index;
    this.blendFrom.copy(this.sys.target);
    this.blend = 0;
  }

  // --- Flights -----------------------------------------------------------------------------------------

  /**
   * Fly to a level of view: the home world (or any world, when given), a system, or the galaxy.
   * @param {Anchor} level
   * @param {{ star?: number, planet?: number }} [where]
   */
  goTo(level, where = {}) {
    const star = where.star ?? (level === "planet" ? this.homeStar : this.anchor === "galaxy" ? this.selectedStar : this.star);
    const planet = where.planet ?? (level === "planet" ? this.homePlanet : -1);
    this.goal = { level, star, planet };
    if (this.anchor === "planet") this.planet.cancelFlight();
  }

  /** Whether a flight is under way. */
  get flying() {
    return this.goal !== null || (this.anchor === "planet" && this.planet.flying);
  }

  /**
   * The planet camera was asked to zoom out past the whole globe: hand over to the system.
   * @param {number} factor
   */
  leavePlanet(factor) {
    if (this.anchor !== "planet") return;
    const cam = this.planetCamera;
    this.updateTurn();
    // The camera in the system frame: the world's place plus the turned offset, in system units.
    v1.copy(cam.position).applyQuaternion(this.planetTurn).multiplyScalar(1 / this.radius);
    const dist = v1.length();
    this.star = this.frameStar;
    this.sys.target.copy(this.framePosition);
    this.sys.yaw = Math.atan2(v1.x, v1.z);
    this.sys.pitch = Math.asin(Math.max(-1, Math.min(1, v1.y / dist)));
    this.sys.dist = dist;
    this.sys.distTarget = dist * factor;
    this.sys.up.copy(cam.up).applyQuaternion(this.planetTurn);
    this.selectedPlanet = this.framePlanet;
    this.blend = 1;
    this.anchor = "system";
  }

  /** Hand over from the system to the planet frame's own camera. */
  enterPlanet() {
    const cam = this.systemCamera;
    q1.copy(this.planetTurn).invert();
    v1.copy(cam.position).sub(this.framePosition).applyQuaternion(q1);
    const centre = v1.length();
    const focus = v1.clone().normalize();
    // The planet camera looks straight down from orbit: its heading is the camera's up, on the surface.
    const forward = v2.copy(cam.up).applyQuaternion(q1);
    const ground = this.planet.radius;
    this.planet.set({ focus, forward: forward.clone(), dist: centre * this.radius - ground });
    this.planet.distTarget = Math.max(this.planet.minDist, Math.min(this.planet.maxDist, this.sys.distTarget * this.radius - ground));
    this.anchor = "planet";
  }

  /** Hand over from the system to the galaxy. */
  leaveSystem() {
    const k = SYSTEM.lyPerUnit;
    this.starPosition(this.star, this.gal.target).addScaledVector(this.sys.target, k);
    this.gal.yaw = this.sys.yaw + this.spin;
    this.gal.pitch = Math.max(0.12, this.sys.pitch);
    this.gal.dist = this.sys.dist * k;
    this.gal.distTarget = this.sys.distTarget * k;
    this.gal.up.copy(this.sys.up);
    this.selectedStar = this.star;
    this.anchor = "galaxy";
  }

  /**
   * Hand over from the galaxy to a star's system.
   * @param {number} star
   */
  enterSystem(star) {
    const k = SYSTEM.lyPerUnit;
    this.star = star;
    this.selectedStar = star;
    this.sys.target.copy(this.gal.target).sub(this.starPosition(star, v1)).multiplyScalar(1 / k);
    this.blendFrom.copy(this.sys.target);
    this.blend = 0;
    this.selectedPlanet = -1;
    this.sys.yaw = this.gal.yaw - this.spin;
    this.sys.pitch = this.gal.pitch;
    this.sys.dist = this.gal.dist / k;
    this.sys.distTarget = this.gal.distTarget / k;
    this.sys.up.copy(this.gal.up);
    this.anchor = "system";
  }

  /**
   * Draw the galaxy view's target towards a star as it zooms in.
   * @param {number} dt
   */
  magnet(dt) {
    const o = this.gal;
    if (o.distTarget > MAGNET || (this.pulling <= 0 && !this.goal)) return -1;
    const g = this.galaxy;
    let s = this.selectedStar;
    if (s < 0 || Math.hypot(g.x[s] - o.target.x, g.z[s] - o.target.z) > Math.max(MAGNET, o.dist)) {
      s = nearestStar(g, o.target.x, o.target.z, MAGNET);
      if (s >= 0) this.selectedStar = s;
    }
    if (s < 0) return -1;
    const pull = 1 - Math.exp(-dt * 7 * (1 - THREE.MathUtils.smoothstep(o.distTarget, 8, MAGNET)));
    o.target.lerp(this.starPosition(s, v1), pull);
    return s;
  }

  /**
   * Put the camera round the home world, at any scale from its clouds to the whole galaxy, with no easing:
   * for `staged`. The view leaves the world for its star, and the star for the galaxy's middle, as it goes out,
   * unless it is `held` on the world all the way.
   * @param {import("../film/voyage.js").Place} view
   */
  place({ dist, phase, pitch, held = false }) {
    const k = SYSTEM.lyPerUnit;
    this.goal = null;
    this.star = this.selectedStar = this.homeStar;
    this.selectedPlanet = this.homePlanet;
    const yaw = Math.atan2(-this.framePosition.x, -this.framePosition.z) + phase;
    const toStar = held ? 0 : THREE.MathUtils.smoothstep(Math.log(dist), Math.log(450), Math.log(4000));
    if (dist <= systemMax(this.system)) {
      this.anchor = "system";
      const o = this.sys;
      o.target.copy(this.framePosition).multiplyScalar(1 - toStar);
      Object.assign(o, { yaw, pitch, dist, distTarget: dist });
      o.up.copy(Y);
      this.placeOrbit(this.systemCamera, o, 0);
      return;
    }
    this.anchor = "galaxy";
    const o = this.gal;
    const ly = dist * k;
    const toMiddle = held ? 0 : THREE.MathUtils.smoothstep(Math.log(ly), Math.log(150), Math.log(2000));
    o.target.copy(this.framePosition).multiplyScalar((1 - toStar) * k).add(this.starPosition(this.star, v1)).multiplyScalar(1 - toMiddle);
    Object.assign(o, { yaw, pitch, dist: ly, distTarget: ly });
    o.up.copy(Y);
    this.placeOrbit(this.galaxyCamera, o, 0);
  }

  /**
   * Put the camera anywhere in the home system, turned any way: for `staged`.
   * @param {THREE.Vector3} position system units
   * @param {THREE.Quaternion} turn
   */
  placeFree(position, turn) {
    this.goal = null;
    this.anchor = "system";
    this.star = this.selectedStar = this.homeStar;
    this.selectedPlanet = this.homePlanet;
    this.sys.target.copy(this.framePosition);
    this.sys.dist = this.sys.distTarget = position.distanceTo(this.framePosition);
    this.systemCamera.position.copy(position);
    this.systemCamera.quaternion.copy(turn);
    this.systemCamera.updateMatrixWorld();
  }

  // --- Each frame --------------------------------------------------------------------------------------

  /** The planet frame's turn: its sun towards the star, its poles near the system's. */
  updateTurn() {
    worldPosition(systemOf(this.galaxy, this.frameStar), this.framePlanet, this.time, pos);
    this.framePosition.set(pos.x, pos.y, pos.z);
    worldTurn(this.sun, pos, this.planetTurn);
  }

  /**
   * Advance the cameras: flights, smoothing, handovers between frames, and the derived cameras.
   * Call after the planet camera's own update.
   * @param {number} dt seconds
   */
  update(dt) {
    this.updateTurn();
    if (this.staged) {
      this.staged(dt);
      this.derive();
      return;
    }
    this.fly(dt);
    const k = 1 - Math.exp(-dt * 9);
    if (this.anchor === "system") {
      const o = this.sys;
      this.clampZoom();
      o.dist += (o.distTarget - o.dist) * k;
      const s = this.system;
      // Close in on the selected world where it is drawn; from far out centre on what it goes round: the
      // star for a planet, its planet for a moon.
      const sel = worldOf(s, this.selectedPlanet);
      const parent = sel?.moon ? splitKey(this.selectedPlanet).planet : -1;
      if (sel) drawnPosition(s, this.selectedPlanet, this.time, this.systemCamera.position, pos);
      else pos.x = pos.y = pos.z = 0;
      if (parent >= 0) worldPosition(s, parent, this.time, pos2);
      else pos2.x = pos2.y = pos2.z = 0;
      // A world stays centred until the view takes in a good part of its orbit.
      const near = sel ? (sel.moon ? sel.radius * 20 : Math.max(sel.radius * 30, sel.a * 0.5)) : 0;
      const w = sel ? THREE.MathUtils.smoothstep(Math.log(o.dist), Math.log(near), Math.log(near * 8)) : 0;
      v1.set(pos.x + (pos2.x - pos.x) * w, pos.y + (pos2.y - pos.y) * w, pos.z + (pos2.z - pos.z) * w);
      this.blend = Math.min(1, this.blend + dt / 0.9);
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      o.target.copy(this.blendFrom).lerp(v1, e);
      this.placeOrbit(this.systemCamera, o, dt);
      // Handovers.
      if (o.distTarget > systemMax(s)) this.leaveSystem();
      else if (sel && landable(sel)) {
        const framed = this.star === this.frameStar && sel.index === this.framePlanet;
        // Closing in on a world with ground: load its fields a little before they are drawn.
        if (!framed && o.dist < layerDist(sel.radius) * PRELOAD) this.onFrame?.(this.star, sel.index);
        else if (framed && this.blend >= 1 && o.distTarget < PLANET_HANDOVER * sel.radius) this.enterPlanet();
      }
    } else if (this.anchor === "galaxy") {
      const o = this.gal;
      this.clampZoom();
      o.dist += (o.distTarget - o.dist) * k;
      this.pulling = Math.max(0, this.pulling - dt);
      const s = this.magnet(dt);
      this.placeOrbit(this.galaxyCamera, o, dt, this.spin);
      if (s >= 0) {
        this.star = s;
        const enter = systemMax(systemOf(this.galaxy, s)) * SYSTEM.lyPerUnit;
        const close = o.target.distanceTo(this.starPosition(s, v1)) < Math.max(o.dist * 0.04, 1e-4);
        if (o.distTarget < enter && close) this.enterSystem(s);
      }
    }
    this.derive();
  }

  /**
   * Steer towards the goal, a frame at a time, through the same handovers the wheel uses.
   * @param {number} dt
   */
  fly(dt) {
    const goal = this.goal;
    if (!goal) return;
    const out = Math.exp(FLIGHT_ZOOM * dt);
    if (this.anchor === "planet") {
      if (goal.level === "planet" && goal.star === this.frameStar && goal.planet === this.framePlanet) {
        this.goal = null;
        // Arrive over the day side: turn the globe most of the way towards the sun.
        const day = this.planet.focus.clone().lerp(v1.copy(this.sun).normalize(), 0.75).normalize();
        this.planet.flyTo({ focus: day, dist: this.planet.radius * 3.2 }, 1.6);
        this.onArrive?.();
        return;
      }
      // Out to the whole globe, then past it.
      if (this.planet.distTarget < this.planet.maxDist * 0.999) this.planet.distTarget = Math.min(this.planet.maxDist, this.planet.distTarget * out * out);
      else this.leavePlanet(out);
      return;
    }
    if (this.anchor === "system") {
      const s = this.system;
      if (goal.level === "galaxy" || goal.star !== this.star) {
        this.sys.distTarget *= out;
        this.sys.pitch += (SYSTEM_PITCH - this.sys.pitch) * Math.min(1, dt * 1.5);
        return;
      }
      if (goal.level === "system") {
        this.selectPlanet(-1);
        const want = systemFraming(s);
        this.sys.pitch += (SYSTEM_PITCH - this.sys.pitch) * Math.min(1, dt * 1.5);
        this.sys.distTarget = Math.exp(Math.log(this.sys.distTarget) + Math.max(-FLIGHT_ZOOM * dt, Math.min(FLIGHT_ZOOM * dt, Math.log(want / this.sys.distTarget))));
        if (Math.abs(Math.log(this.sys.dist / want)) < 0.05) this.goal = null;
        return;
      }
      // A world: select it, then close in.
      this.selectPlanet(goal.planet);
      const p = worldOf(s, goal.planet);
      if (!p) {
        this.goal = null;
        return;
      }
      const landing = landable(p);
      const want = landing ? PLANET_HANDOVER * p.radius * 0.8 : p.radius * 5;
      if (this.blend < 1) return;
      this.sys.distTarget = Math.max(want, this.sys.distTarget / out);
      if (!landing && this.sys.dist < want * 1.05) this.goal = null;
      return;
    }
    // Galaxy.
    const o = this.gal;
    if (goal.level === "galaxy") {
      o.distTarget = Math.min(2400, o.distTarget * out);
      // From far out the whole galaxy is the subject: centre on it.
      const centre = THREE.MathUtils.smoothstep(o.dist, 250, 2000);
      o.target.multiplyScalar(1 - centre * (1 - Math.exp(-dt * 2)));
      o.pitch += (GALAXY_PITCH - o.pitch) * Math.min(1, dt * 1.2);
      if (o.dist > 2300 && o.target.length() < 20) this.goal = null;
      return;
    }
    // To a star: pan over to it, pulling out to see both ends of the way, then zoom in.
    this.selectedStar = goal.star;
    const to = this.starPosition(goal.star, v2);
    const gap = o.target.distanceTo(to);
    const pan = 1 - Math.exp(-dt * 2.5);
    o.target.lerp(to, pan);
    if (gap > o.dist * 0.1) o.distTarget = Math.max(o.distTarget, Math.min(2400, gap * 1.2));
    else o.distTarget /= out;
  }

  /**
   * Place an orbit camera from its state.
   * @param {THREE.PerspectiveCamera} cam
   * @param {OrbitState} o
   * @param {number} dt
   * @param {number} [turned] how far the frame has turned under the view (the galaxy's spin), radians
   */
  placeOrbit(cam, o, dt, turned = 0) {
    const cp = Math.cos(o.pitch);
    const yaw = o.yaw - turned;
    cam.position.set(o.target.x + Math.sin(yaw) * cp * o.dist, o.target.y + Math.sin(o.pitch) * o.dist, o.target.z + Math.cos(yaw) * cp * o.dist);
    // The up vector eases back to the plane's after a handover from a tilted view.
    o.up.lerp(Y, 1 - Math.exp(-dt * 2.5)).normalize();
    // Looking straight down, +y is no use as up: use the heading.
    v1.copy(o.target).sub(cam.position).normalize();
    v2.copy(o.up).addScaledVector(v1, -o.up.dot(v1));
    if (v2.lengthSq() < 1e-6) v2.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    cam.up.copy(v2.normalize());
    cam.lookAt(o.target);
    cam.updateMatrixWorld();
  }

  /** Derive the other frames' cameras from the anchor's, so every layer draws the same view. */
  derive() {
    const k = SYSTEM.lyPerUnit;
    const pc = this.planetCamera;
    const sc = this.systemCamera;
    const gc = this.galaxyCamera;
    for (const c of [sc, gc]) {
      c.fov = pc.fov;
      c.aspect = pc.aspect;
      if (pc.view?.enabled) c.setViewOffset(pc.view.fullWidth, pc.view.fullHeight, pc.view.offsetX, pc.view.offsetY, pc.view.width, pc.view.height);
      else c.clearViewOffset();
    }
    if (this.anchor === "planet") {
      sc.position.copy(pc.position).applyQuaternion(this.planetTurn).multiplyScalar(1 / this.radius).add(this.framePosition);
      sc.quaternion.multiplyQuaternions(this.planetTurn, pc.quaternion);
      sc.updateMatrixWorld();
    }
    if (this.anchor !== "galaxy") {
      gc.position.copy(sc.position).multiplyScalar(k).add(this.starPosition(this.star, v1));
      gc.quaternion.copy(sc.quaternion);
      gc.updateMatrixWorld();
    } else {
      sc.position.copy(gc.position).sub(this.starPosition(this.star, v1)).multiplyScalar(1 / k);
      sc.quaternion.copy(gc.quaternion);
      sc.updateMatrixWorld();
    }
    if (this.anchor !== "planet" && this.star === this.frameStar) {
      q1.copy(this.planetTurn).invert();
      pc.position.copy(sc.position).sub(this.framePosition).multiplyScalar(this.radius).applyQuaternion(q1);
      pc.quaternion.multiplyQuaternions(q1, sc.quaternion);
      pc.updateMatrixWorld();
    }
    // Depth ranges that suit each layer's view.
    const sd = this.anchor === "galaxy" ? sc.position.length() : this.sys.dist;
    sc.near = Math.max(0.02, Math.min(sd * 0.05, 2));
    sc.far = sc.position.length() + this.system.extent * 2 + 2000;
    sc.updateProjectionMatrix();
    const gd = this.anchor === "galaxy" ? this.gal.dist : gc.position.distanceTo(this.starPosition(this.star, v1)) + 0.01;
    gc.near = Math.max(1e-5, gd * 0.01);
    gc.far = 8000;
    gc.updateProjectionMatrix();
  }

  /** The view as plain data, for links and tests. */
  view() {
    return {
      anchor: this.anchor,
      star: this.star,
      selectedStar: this.selectedStar,
      selectedPlanet: this.selectedPlanet,
      system: { dist: this.sys.dist, yaw: this.sys.yaw, pitch: this.sys.pitch, target: this.sys.target.toArray() },
      galaxy: { dist: this.gal.dist, yaw: this.gal.yaw, pitch: this.gal.pitch, target: this.gal.target.toArray() },
      flying: this.flying,
    };
  }
}
