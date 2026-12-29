// @ts-check
// The introduction, scene by scene: it stages the space camera for the parts that are the game's own galaxy,
// system and planet, draws what those cannot show, and puts all of it through one finishing pass (`finish.js`), so that
// a galaxy, a cell and a shore are one film. It also says how the game's own views are to be drawn meanwhile.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { systemOf } from "../../core/space/system.js";
import { worldTurn } from "../space/system-view.js";
import { Cosmos } from "./cosmos.js";
import { Deep } from "./deep.js";
import { Finish } from "./finish.js";
import { FirstLife } from "./first-life.js";
import { Leaving } from "./leaving.js";
import { Nebula } from "./nebula.js";
import { Shore } from "./shore.js";
import { BANG, FILM_SECONDS, HEADING, SCENES, ease, fallAt } from "./voyage.js";
import { YoungWorld } from "./young-world.js";

/** The young world's size against the living one's, to cover its mountains. */
const COVER = 1.05;
/** Seconds one scene takes to give way to the next. */
const CROSS = 0.6;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The middle of the widest water near where the camera comes down, with land not far off.
 * @param {string} seed
 * @param {import("../../core/world.js").World} world
 */
function openSea(seed, world) {
  const rng = new Rng(seed).fork("film-sea");
  const best = new THREE.Vector3(1, 0, 0);
  let most = -Infinity;
  for (let k = 0; k < 400; k++) {
    const y = rng.range(-0.15, 0.4);
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - y * y);
    const d = [Math.cos(a) * r, y, Math.sin(a) * r];
    if (world.elevation(d[0], d[1], d[2], 5) > -0.12) continue;
    let sea = 0;
    let shore = 0;
    for (let n = 0; n < 16; n++) {
      const [far, round] = [n < 8 ? 0.2 : 0.75, (n % 8) * (Math.PI / 4)];
      const [e, u] = [Math.cos(round) * far, Math.sin(round) * far];
      const x = [d[0] - Math.sin(a) * e - Math.cos(a) * y * u, y + r * u, d[2] + Math.cos(a) * e - Math.sin(a) * y * u];
      const l = Math.hypot(x[0], x[1], x[2]);
      const wet = world.elevation(x[0] / l, x[1] / l, x[2] / l, 5) < 0;
      if (n < 8) sea += wet ? 1 : 0;
      else shore += wet ? 0 : 1;
    }
    const worth = sea * 2 + Math.min(4, shore) - 4 * Math.abs(y - 0.12);
    if (worth > most) {
      most = worth;
      best.set(d[0], d[1], d[2]);
    }
  }
  return best;
}

/**
 * @typedef {object} FilmHost
 * @property {import("../space/space-camera.js").SpaceNavigator} nav
 * @property {THREE.Vector3} sun the direction of the sun in the planet's frame
 * @property {() => string} seed
 * @property {() => import("../../core/world.js").World} world the home world's fields
 */

/**
 * The scenes, once made.
 * @typedef {object} Sets
 * @property {Finish} finish @property {Cosmos} cosmos @property {Nebula} nebula @property {YoungWorld} young
 * @property {FirstLife} life @property {Deep} deep @property {Shore} shore @property {Leaving} leaving
 */

/** Moments of the shore and the sea drawn once in the dark, so that nothing stutters when its turn comes. */
const TRIALS = [1, 6, 12, 17, 21, 26, 30.5, 34, 38.5, 43, 48, 52.5, 56];
/** Longest the dark at the start is drawn out for what is still being made, seconds. */
const PATIENCE = 9;

export class Film {
  /** @param {FilmHost} host */
  constructor(host) {
    this.host = host;
    this.time = 0;
    /** @type {Sets | null} */
    this.sets = null;
    this.fall = fallAt(0);
    this.at = new THREE.Vector3();
    this.turn = new THREE.Quaternion();
    /** The time of the orbits while the camera falls: nothing goes round meanwhile, so that the way in is one line. */
    this.hour = 0;
    /** The sun, in the planet's frame, when the camera comes down over open sea. */
    this.noon = new THREE.Vector3(1, 0, 0);
    /** What is still to be tried out in the dark, and how long the film has been held for it. */
    this.trials = 0;
    this.held = 0;
  }

  /** Make every scene for the world as it is now. It takes a moment, and is done while the screen is dark. */
  begin() {
    this.end();
    const { nav, seed, world, sun } = this.host;
    const system = systemOf(nav.galaxy, nav.homeStar);
    this.time = 0;
    this.trials = 0;
    this.held = 0;
    this.hour = nav.time;
    nav.updateTurn();
    this.noon.copy(sun);
    this.overSea(openSea(seed(), world()), nav.framePosition);
    this.sets = {
      finish: new Finish(),
      cosmos: new Cosmos(nav.galaxy),
      nebula: new Nebula(seed(), system),
      young: new YoungWorld(),
      life: new FirstLife(),
      deep: new Deep(),
      shore: new Shore(),
      leaving: new Leaving(seed(), world(), system, nav.homePlanet, nav.starPosition(nav.homeStar).negate()),
    };
  }

  /**
   * Turn the world, for the end of the fall, so that open sea lies where the camera comes down. The camera keeps to its
   * line; the world does the turning.
   * @param {THREE.Vector3} sea in the planet's frame @param {THREE.Vector3} place the world's, in the system's frame
   */
  overSea(sea, place) {
    const { pitch } = fallAt(SCENES.fall[1]);
    const yaw = Math.atan2(-place.x, -place.z) + HEADING;
    const over = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const from = this.noon.clone();
    const sun = new THREE.Vector3();
    let best = -2;
    for (let k = 0; k < 720; k++) {
      sun.copy(from).applyAxisAngle(UP, (k / 720) * Math.PI * 2);
      const d = this.at.copy(sea).applyQuaternion(worldTurn(sun, place, this.turn)).dot(over);
      if (d <= best) continue;
      best = d;
      this.noon.copy(sun);
    }
  }

  /** Let go of everything it made. */
  end() {
    if (!this.sets) return;
    for (const s of Object.values(this.sets)) s.dispose();
    this.sets = null;
    // The orbits go on from where they were: the title and the planet are as they would be without it.
    this.host.nav.time = this.hour;
  }

  /** Whether the dark is to last a little longer: not all is made yet. @param {number} t seconds into the film @param {number} dt */
  waits(t, dt) {
    if (!this.sets || t < BANG - 1 || t > BANG - 0.5 || this.trials > TRIALS.length || this.held > PATIENCE) return false;
    this.held += dt;
    return true;
  }

  /** One small piece of what is still to be made or tried, while there is nothing to be seen. @param {THREE.WebGLRenderer} renderer */
  prepare(renderer) {
    const { shore, deep, finish, life, cosmos, nebula, young, leaving } = /** @type {Sets} */ (this.sets);
    const { nav } = this.host;
    if (this.trials > TRIALS.length) return;
    if (!shore.dressing.ready) return shore.dressing.make();
    if (!this.trials) {
      life.render(renderer, finish.picture, 0.5);
      deep.set(5);
      deep.render(renderer, finish.picture);
      for (const [scene, camera] of /** @type {const} */ ([[cosmos.scene, cosmos.camera], [cosmos.gathering, cosmos.near], [cosmos.fireScene, cosmos.camera], [nebula.scene, nav.systemCamera], [nebula.gritScene, nav.systemCamera], [nebula.rockScene, nav.systemCamera], [young.scene, nav.systemCamera], [leaving.scene, leaving.camera]])) if (scene && camera) renderer.compile(scene, camera);
    } else {
      shore.set(TRIALS[this.trials - 1]);
      shore.render(renderer, finish.picture);
    }
    this.trials++;
  }

  /** Whether the space views are hidden whole, so that they need not be drawn. */
  get covered() {
    const t = this.time;
    return t < SCENES.fall[0] || (t > SCENES.life[0] + CROSS && t < SCENES.leaving[0] - 0.05);
  }

  /** Whether the camera is over the night side (it is put there while it cannot be seen). */
  get late() {
    return this.time > SCENES.life[1];
  }

  /** How the system and the planet are to be drawn (`SystemView.update`, `PlanetView`). */
  get look() {
    if (this.late) return { starlight: 1, flare: 0, worlds: 1, covers: false, bare: 0 };
    const f = this.fall;
    return { starlight: f.starlight, flare: f.flare, worlds: f.worlds, covers: f.rock > 0, bare: 1 };
  }

  /**
   * Put the space camera and the sun where a moment has them.
   * @param {number} t seconds
   */
  place(t) {
    this.time = t;
    const { nav, sun } = this.host;
    if (!this.sets) return;
    if (this.late) {
      const { leaving } = this.sets;
      nav.time = leaving.season;
      sun.copy(leaving.sun);
      nav.updateTurn();
      leaving.place(Math.max(0, t - SCENES.leaving[0]), this.at, this.turn);
      nav.placeFree(this.at.multiplyScalar(nav.frameWorld?.radius ?? 1).add(nav.framePosition), this.turn);
      return;
    }
    const f = (this.fall = fallAt(t));
    nav.time = this.hour;
    sun.copy(this.noon).applyAxisAngle(UP, f.days * Math.PI * 2);
    nav.updateTurn();
    nav.place(f);
  }

  /**
   * Draw the film over the space views, and put all of it through its finishing pass.
   * @param {THREE.WebGLRenderer} renderer
   * @param {import("../space/system-view.js").SystemView} system
   * @param {number} aspect
   */
  render(renderer, system, aspect) {
    const s = this.sets;
    if (!s) return;
    const t = this.time;
    const { finish } = s;
    finish.setSize(renderer.domElement.width, renderer.domElement.height);
    this.prepare(renderer);
    if (t < BANG) return finish.render(renderer, t, { fade: 1 });
    const now = /** @type {(keyof typeof SCENES)[]} */ (Object.keys(SCENES)).filter((k) => t >= SCENES[k][0] && t < SCENES[k][1] && k !== "cosmos");
    // The threads and the fall are one picture.
    if (t < SCENES.fall[0]) now.unshift("fall");
    let mix = 1;
    now.forEach((k, n) => {
      if (n) {
        finish.keep(renderer);
        mix = ease(SCENES[k][0], SCENES[k][0] + CROSS, t);
      }
      this.draw(k, renderer, system, aspect);
    });
    const shore = t >= SCENES.shore[0] && t < SCENES.leaving[0] ? s.shore.state : null;
    // The world is the player's own, and its colours are for later: here it is only a world.
    const own = t < SCENES.life[1] ? ease(62, 66, t) : t >= SCENES.leaving[0] ? 1 : 0;
    finish.render(renderer, t, { mix, unify: 0.45 + 0.27 * own, fade: ease(FILM_SECONDS - 5, FILM_SECONDS - 0.6, t), flash: Math.max(shore?.flash ?? 0, t < BANG + 4 ? 0.9 * Math.exp(-(t - BANG) * 2.2) : 0) });
  }

  /** @param {keyof typeof SCENES} scene @param {THREE.WebGLRenderer} renderer @param {import("../space/system-view.js").SystemView} system @param {number} aspect */
  draw(scene, renderer, system, aspect) {
    const s = /** @type {Sets} */ (this.sets);
    const t = this.time;
    const { nav } = this.host;
    const { picture } = s.finish;
    const since = t - SCENES[scene][0];
    if (scene === "life") return s.life.render(renderer, picture, since);
    if (scene === "deep") {
      s.deep.set(since);
      return s.deep.render(renderer, picture);
    }
    if (scene === "shore") {
      s.shore.set(since);
      return s.shore.render(renderer, picture);
    }
    if (scene === "leaving") {
      s.finish.grab(renderer);
      return s.leaving.render(renderer, picture, nav.systemCamera, nav.framePosition, nav.frameWorld?.radius ?? 1, nav.planetTurn, since);
    }
    const f = this.fall;
    if (f.cloud > 0 || f.ring > 0 || f.rock > 0 || f.steam > 0) this.making(s, renderer, system, f);
    if (t < SCENES.cosmos[1]) s.cosmos.renderFire(renderer, t, aspect);
    s.finish.grab(renderer);
    // The game's own galaxy comes up as the gathered one, star for star in the same places, goes.
    if (t < SCENES.cosmos[1]) {
      if (f.given < 1 && !this.covered) s.finish.dim(renderer, f.given);
      s.cosmos.render(renderer, picture, t, nav.galaxyCamera, f);
    }
  }

  /** The star's cloud, the ring and the young world, on the screen. @param {Sets} s @param {THREE.WebGLRenderer} renderer @param {import("../space/system-view.js").SystemView} system @param {ReturnType<typeof fallAt>} f */
  making(s, renderer, system, f) {
    const { nav } = this.host;
    const t = this.time;
    const size = (nav.frameWorld?.radius ?? 1) * COVER * f.size;
    s.nebula.renderCloud(renderer, nav.systemCamera, t, f, nav.framePosition, size);
    if ((f.rock > 0 && f.size > 0.01) || f.steam > 0) {
      const entry = system.planets.find((p) => p.planet.index === nav.homePlanet);
      const moons = (entry?.moonPositions ?? []).map((position, k) => ({ position, radius: entry?.moonRadii[k] ?? 0 }));
      s.young.update(f, t, nav.framePosition, size, nav.planetTurn, moons);
      renderer.clearDepth();
      s.young.render(renderer, nav.systemCamera);
    }
    s.nebula.renderRing(renderer, nav.systemCamera, t, f.ring, nav.framePosition, size);
  }
}
