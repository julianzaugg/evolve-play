// @ts-check
// The ship in the player's hands. It joins the Space stage to the views: the ship follows the view into a
// world of its system and the view follows the ship over the ground; keys and pointer become the stage's
// input; a world whose climate has moved is built again and swapped in; and the ship is drawn at every scale.
// The stage holds every rule; nothing here changes it but through `input` and its orders.

import * as THREE from "three";
import { ShipSounds } from "../audio/ship-sounds.js";
import { starName } from "../core/space/galaxy.js";
import { WORLD_TYPES, bodyOf, systemOf } from "../core/space/system.js";
import { OWN_HUE } from "../core/space/empires.js";
import { GOODS } from "../core/space/goods.js";
import { groundKey, groundMoved, plantsOutgrown } from "../core/space/terraform.js";
import { yardTime } from "../core/space/ship.js";
import { canSpeak } from "../core/stages/space-contact.js";
import { CITY_RADIUS } from "../core/stages/space-surface.js";
import { decide } from "../core/stages/space-pacts.js";
import { directionOf } from "../core/world.js";
import { BodyMaker } from "../render/planet/body-maker.js";
import { Freighters } from "../render/space/freighters.js";
import { ShipFar } from "../render/space/ship-far.js";
import { PLIGHT } from "../core/stages/space-tossed.js";
import { HITS_CRAFT, topSpeed } from "../core/stages/space-tools.js";
import { screenOf, tag } from "../render/space/space-overlay.js";
import { BREAKS_IN } from "../render/space/fx/ship-fx.js";
import { HERDS_SEEN, SurfaceView } from "../render/space/surface-view.js";
import { drawnPosition } from "../render/space/system-view.js";
import { CraftAim } from "./space-aim.js";
import { SpaceHud, TOOL_KEYS } from "./space-hud.js";

/** @typedef {import("../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {import("../render/space/space-camera.js").SpaceNavigator} SpaceNavigator */
/** @typedef {import("../render/planet/planet-camera.js").PlanetCamera} PlanetCamera */

/**
 * The world the planet frame holds, as main keeps it.
 * @typedef {object} HostView
 * @property {number} star
 * @property {number} index
 * @property {import("../core/world.js").World} world
 * @property {import("../core/planet.js").PlanetParams} body
 * @property {import("../core/planet.js").Surface} ground
 * @property {import("../render/planet/planet-view.js").PlanetView} view
 * @property {THREE.Texture} texture
 */

/**
 * @typedef {object} CommandHost
 * @property {SpaceNavigator} nav
 * @property {PlanetCamera} planet
 * @property {THREE.PerspectiveCamera} planetCamera
 * @property {THREE.Vector3} sun
 * @property {HTMLCanvasElement} canvas
 * @property {import("../audio/engine.js").AudioEngine} audio
 * @property {() => HostView} frame
 * @property {(star: number, world: number) => HostView | null} viewOf a world that has a renderer now, or null
 * @property {(view: HostView, made: import("../render/planet/body-maker.js").MadeBody, done: () => void) => void} remade a world was built again: take its new fields
 * @property {(view: HostView, picture: Uint8ClampedArray) => void} pictured a world's picture from afar was made again
 * @property {(session: import("./ship-editor/ship-editor.js").OpenShip) => void} openYard the ship editor, over the game, which waits
 * @property {(session: { stage: SpaceStage, id: number, onClose: () => void }) => boolean} openContact a talk with another species, over the game, which waits
 * @property {() => void} toggleSound
 * @property {() => void} openMenu the game's menu, whose jump page leads to every scene and stage
 * @property {() => boolean} active whether the space views have the player's attention
 */

/** Tilt of the view behind the ship, radians, and how close and far it is flown from. */
const LEAN = 0.92;
const NEAREST = 48;
const ARRIVES_AT = 620;
/** The ship's height for the view's distance, and the least. */
const HEIGHT = 0.17;
/** Farthest the ship gets from noon, radians. */
const DAY_WITHIN = 0.95;

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const p3 = new THREE.Vector3();
const at0 = { x: 0, y: 0, z: 0 };

export class SpaceCommand {
  /**
   * @param {CommandHost} host
   * @param {SpaceStage} stage
   * @param {HTMLElement} root
   */
  constructor(host, stage, root) {
    this.host = host;
    this.stage = stage;
    this.maker = new BodyMaker();
    this.surface = new SurfaceView(stage.ship.design);
    this.far = new ShipFar(stage.ship.design);
    this.freighters = new Freighters();
    this.sounds = new ShipSounds(host.audio);
    this.hud = new SpaceHud(root, {
      pick: (tool) => this.pick(tool),
      choose: (id) => {
        stage.input.chosen = id;
        if (stage.input.tool !== "set") this.pick("set");
      },
      yard: () => this.openYard(),
      goTo: ([lon, lat]) => (this.heading = directionOf(Math.max(-88, Math.min(88, lat)), lon)),
      takeCity: () => {
        const city = stage.scene?.state.cities.find((c) => c.fallen === 1 && c.owner > 0);
        if (city) stage.takeCity(city);
      },
      decide: (breaks) => decide(stage, breaks),
      menu: () => host.openMenu(),
      sound: () => host.toggleSound(),
      speak: (id) => this.speak(id),
      showStar: (star) => {
        host.nav.goTo("galaxy", { star });
        host.nav.selectedStar = star;
      },
    });
    root.hidden = false;
    document.body.dataset.ship = "1";
    /** A place on the map the ship is flying to by itself. @type {number[] | null} */
    this.heading = null;
    /** @type {Set<string>} */
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, inside: false, down: false };
    /** The craft in the air that are pointed at. */
    this.aiming = new CraftAim();
    /** @type {{ x: number, y: number } | null} */
    this.turning = null;
    this.turn = 0;
    /** Where a tool held down points, while neither pointer nor ship moves. @type {{ x: number, y: number, aim: number[] } | null} */
    this.held = null;
    /** The guests' scene the ship is in now. @type {import("../render/planet/planet-view.js").PlanetView | null} */
    this.within = null;
    /** The body each planet view's plants were evolved for. @type {WeakMap<object, import("../core/planet.js").PlanetParams>} */
    this.evolved = new WeakMap();
    this.tintIn = 0;
    /** Seconds until the picture of a world whose ground was changed is made again. */
    this.pictureIn = 0;
    /** Worlds whose picture is out of date, by star and world. @type {Set<string>} */
    this.unpictured = new Set();
    /** Stage time an animal was last told lost. */
    this.mourned = -99;
    this.shipAt = new THREE.Vector3();
    this.shipWay = new THREE.Vector3(1, 0, 0);
    /** Whether the ship has only just come down, and the sun may jump to where it should be. */
    this.dawn = false;
    this.off = this.listen();
    this.hud.say("WASD to fly, Shift to go faster, scroll to climb or dive, right-drag to look round");
  }

  /** Whether the ship is flown over a world now. */
  get piloting() {
    const { nav } = this.host;
    return nav.anchor === "planet" && !!this.stage.scene && nav.frameStar === this.stage.ship.star && nav.framePlanet === this.stage.ship.world;
  }

  /** Whether a key that flies the ship is held: Shift is then its engines, not a turn of the view. */
  get moving() {
    return ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].some((k) => this.keys.has(k));
  }

  // --- Input -------------------------------------------------------------------------------------------

  listen() {
    const { canvas, planet } = this.host;
    const stop = new AbortController();
    const on = { signal: stop.signal };
    const live = () => this.piloting && this.host.active();
    canvas.addEventListener("pointerdown", (e) => {
      if (!live()) return;
      canvas.setPointerCapture(e.pointerId);
      this.place(e);
      if (e.button === 2 || (e.shiftKey && !this.moving)) this.turning = { x: e.clientX, y: e.clientY };
      else {
        this.pointer.down = true;
        this.draw();
      }
    }, on);
    canvas.addEventListener("pointermove", (e) => {
      this.place(e);
      if (!this.turning || !live()) return;
      planet.turn((e.clientX - this.turning.x) * 0.006);
      planet.tilt(-(e.clientY - this.turning.y) * 0.004);
      this.turning = { x: e.clientX, y: e.clientY };
    }, on);
    const up = (/** @type {PointerEvent} */ e) => {
      this.pointer.down = false;
      this.turning = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener("pointerup", up, on);
    canvas.addEventListener("pointercancel", up, on);
    canvas.addEventListener("pointerleave", () => (this.pointer.inside = false), on);
    canvas.addEventListener("wheel", (e) => {
      if (!live()) return;
      e.preventDefault();
      planet.cancelFlight();
      planet.zoom(Math.exp(e.deltaY * (e.deltaMode === 1 ? 30 : 1) * 0.0015));
    }, { passive: false, signal: stop.signal });
    window.addEventListener("keydown", (e) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || !this.host.active()) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === "h" && !e.repeat && this.hud.caller) this.speak(this.hud.caller);
      if (k === "u" && !e.repeat) this.hud.stores.toggle();
      if (!live()) return;
      const tool = Object.keys(TOOL_KEYS).find((n) => TOOL_KEYS[n] === k);
      if (tool && !e.repeat) this.pick(tool);
      if (k === " ") e.preventDefault();
    }, on);
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()), on);
    window.addEventListener("blur", () => this.release(), on);
    return () => stop.abort();
  }

  /** @param {PointerEvent} e */
  place(e) {
    const r = this.host.canvas.getBoundingClientRect();
    this.pointer.x = e.clientX - r.left;
    this.pointer.y = e.clientY - r.top;
    this.pointer.inside = true;
  }

  release() {
    this.keys.clear();
    this.pointer.down = false;
    this.turning = null;
  }

  /** Take a tool in hand, or put it away. @param {string} tool */
  pick(tool) {
    const input = this.stage.input;
    input.tool = input.tool === tool ? "" : tool;
  }

  /** A press on a raider with nothing in hand takes up the first weapon that can hit it. */
  draw() {
    const { input } = this.stage;
    if (input.tool || !this.aiming.under(this.pointer.x, this.pointer.y)) return;
    const weapon = HITS_CRAFT.find((t) => !this.stage.lacks(t));
    if (weapon) this.pick(weapon);
    else this.hud.say("Nothing on this ship can hit a raider: fit guns, a laser or missiles in the yard", "bad");
  }

  /** Ground as drawn now, with the relief of the moment. @param {number} x @param {number} y @param {number} z */
  groundRadius(x, y, z) {
    const f = this.host.frame();
    return f.body.radius + (f.ground.standRadius(x, y, z, 1.5) - f.body.radius) * (f.view.relief ?? 1);
  }

  /** The place on the ground under the pointer, or null over the sky. @returns {number[] | null} */
  aimed() {
    const { planetCamera, canvas } = this.host;
    if (!this.pointer.inside) return null;
    ndc.set((this.pointer.x / canvas.clientWidth) * 2 - 1, 1 - (this.pointer.y / canvas.clientHeight) * 2);
    ray.setFromCamera(ndc, planetCamera);
    const { origin: o, direction: d } = ray.ray;
    const b = o.dot(d);
    // Meet a sphere at sea level, then again at the height of the ground found there, until they agree.
    let r = this.host.frame().body.radius;
    let hit = null;
    for (let k = 0; k < 5; k++) {
      const disc = b * b - (o.lengthSq() - r * r);
      if (disc < 0) return hit;
      const t = -b - Math.sqrt(disc);
      if (t < 0) return hit;
      p1.copy(o).addScaledVector(d, t).normalize();
      hit = [p1.x, p1.y, p1.z];
      r = this.groundRadius(p1.x, p1.y, p1.z);
    }
    return hit;
  }

  /** Take the ship to the yard. Anywhere it can be looked at and drawn on; only at a city of one's own is it built. */
  openYard() {
    const { stage } = this;
    this.release();
    this.host.openYard({
      design: stage.ship.design,
      why: stage.trip ? "The ship is under way" : stage.atOwnCity ? "" : "Only a city of yours can build it. Keep it in the hangar until then",
      onDone: (d) => {
        if (d === stage.ship.design) return;
        const name = d.name;
        if (stage.refit(d)) this.hud.say(`${name} leaves the yard. The next colony ship waits ${yardTime(d)} s longer`, "good");
        this.release();
      },
      onCancel: () => this.release(),
    });
  }

  /** Speak with another species, if they answer. @param {number} id */
  speak(id) {
    const check = canSpeak(this.stage, id);
    if (!check.ok) return this.hud.say(check.reason, "bad");
    this.release();
    this.host.openContact({ stage: this.stage, id, onClose: () => this.release() });
  }

  // --- Orders ------------------------------------------------------------------------------------------

  /** Send the ship to a star; the view goes along. @param {number} star */
  jump(star) {
    const { nav } = this.host;
    if (!this.stage.jump(star)) return false;
    nav.goal = null;
    nav.selectedStar = star;
    return true;
  }

  /** @param {number} world */
  approach(world) {
    this.stage.approach(world);
  }

  /** Bring the view to the ship. */
  toShip() {
    const { ship } = this.stage;
    const p = ship.world >= 0 ? this.stage.planetOf(ship.star, ship.world) : null;
    if (p && WORLD_TYPES[p.type].land) this.host.nav.goTo("planet", { star: ship.star, planet: ship.world });
    else this.host.nav.goTo("system", { star: ship.star });
  }

  // --- Each frame --------------------------------------------------------------------------------------

  /** Set the stage's input for the ticks to come. Call before them. @param {number} dt */
  steer(dt) {
    const { stage } = this;
    const { nav, planet } = this.host;
    const { input, ship } = stage;
    const flying = this.piloting && this.host.active();
    input.active = false;
    input.aim = null;
    input.target = 0;
    input.x = input.y = 0;
    input.boost = false;
    this.keepCompany();
    if (!flying) {
      planet.lean = 0;
      planet.minDist = 2.5;
      return;
    }
    planet.minDist = NEAREST;
    planet.lean += (LEAN - planet.lean) * Math.min(1, dt * 2.5);
    const held = (/** @type {string[]} */ ...names) => (names.some((n) => this.keys.has(n)) ? 1 : 0);
    input.x = held("d", "arrowright") - held("a", "arrowleft");
    input.y = held("w", "arrowup") - held("s", "arrowdown");
    input.boost = this.keys.has("shift");
    if (held("q")) planet.turn(-1.5 * dt);
    if (held("e")) planet.turn(1.5 * dt);
    input.forward = planet.forward.toArray();
    if (input.x || input.y) this.heading = null;
    else if (this.heading) {
      // Under its own way to a place on the map: turn the view there and go.
      p1.set(this.heading[0], this.heading[1], this.heading[2]);
      p2.set(ship.dir[0], ship.dir[1], ship.dir[2]);
      const left = p1.angleTo(p2) * planet.radius;
      if (left < 60) this.heading = null;
      else {
        p3.copy(p1).addScaledVector(p2, -p1.dot(p2)).normalize();
        planet.forward.lerp(p3, Math.min(1, dt * 2.2));
        planet.orthonormalise();
        input.forward = p3.toArray();
        input.y = Math.min(1, left / Math.max(150, ship.speed * 0.8));
      }
    }
    input.height = Math.max(13, planet.distTarget * HEIGHT);
    this.turn += (input.x - this.turn) * Math.min(1, dt * 6);
    if (!input.tool) return;
    const space = this.keys.has(" ");
    const working = (space || this.pointer.down) && !this.turning;
    // Ground that rises or sinks under a still pointer would draw the aim along with it, and the beam with that.
    const still = working && this.held && ship.speed < 1 && this.held.x === this.pointer.x && this.held.y === this.pointer.y;
    input.aim = still && this.held ? [...this.held.aim] : space ? [...ship.dir] : this.aimed();
    if (HITS_CRAFT.includes(input.tool) && stage.scene) {
      const { scene } = stage;
      const { canvas, planetCamera } = this.host;
      // Where they are drawn now, not where they were when the pointer last moved.
      this.aiming.look(scene.craft, this.surface.craft, planetCamera, canvas.clientWidth, canvas.clientHeight);
      input.target = this.aiming.lock(space ? null : this.pointer, working, (c) => scene.far(c.dir, ship.dir));
    } else this.aiming.target = 0;
    this.held = working && input.aim ? { x: this.pointer.x, y: this.pointer.y, aim: input.aim } : null;
    input.active = working;
  }

  /** The ship goes where the view goes within its system, and the ground is handed over when both are there. */
  keepCompany() {
    const { stage } = this;
    const { nav, planet } = this.host;
    const { ship } = stage;
    if (stage.trip) return;
    const goal = nav.goal;
    if (goal?.level === "planet" && goal.star === ship.star && goal.planet !== ship.world) stage.approach(goal.planet);
    if (nav.anchor !== "planet") {
      if (stage.scene) stage.orbit();
      return;
    }
    if (nav.frameStar !== ship.star || nav.goal) return;
    if (ship.world !== nav.framePlanet) {
      stage.approach(nav.framePlanet);
      return;
    }
    if (stage.scene || planet.flight) return;
    const f = this.host.frame();
    stage.setGround(ship.star, ship.world, f.ground, planet.focus.toArray());
    planet.focus.set(ship.dir[0], ship.dir[1], ship.dir[2]);
    planet.forward.set(ship.heading[0], ship.heading[1], ship.heading[2]);
    planet.orthonormalise();
    this.dawn = true;
    ship.height = planet.dist * HEIGHT;
    planet.distTarget = Math.min(planet.distTarget, Math.max(260, ARRIVES_AT * Math.min(1, f.body.radius / 2600)));
  }

  /** After the ticks: the view follows the ship, and news is told. Call before the cameras update. @param {number} dt */
  follow(dt) {
    const { stage } = this;
    const { nav, planet } = this.host;
    const { ship } = stage;
    if (this.piloting && !planet.flight) {
      planet.focus.set(ship.dir[0], ship.dir[1], ship.dir[2]);
      planet.orthonormalise();
    }
    if (this.piloting) this.keepDay(dt);
    const trip = stage.trip;
    if (trip?.kind === "jump" && nav.anchor === "galaxy") {
      // Ride along.
      const g = nav.galaxy;
      const e = ease(trip.t);
      p1.set(g.x[trip.fromStar], g.y[trip.fromStar], g.z[trip.fromStar]).lerp(p2.set(g.x[trip.star], g.y[trip.star], g.z[trip.star]), e);
      nav.gal.target.lerp(p1, Math.min(1, dt * 5));
      nav.gal.distTarget = Math.min(nav.gal.distTarget, 90);
      nav.pulling = 0;
    }
    const events = stage.events.splice(0);
    // The ground may change where the ship is not: a volcano burns on after it has left.
    for (const v of /** @type {any[]} */ (events)) {
      if (v.type !== "ground") continue;
      this.unpictured.add(`${v.star}:${v.world}`);
      this.pictureIn = 3;
      this.host.viewOf(v.star, v.world)?.view.sculpt([v]);
    }
    this.tell(events);
    this.sounds.hear(events);
    this.sounds.update({ push: this.piloting ? Math.min(1, ship.speed / topSpeed(stage.stats, ship.height)) : trip ? 0.8 : 0, beam: stage.working ? stage.input.tool : "" });
    this.keepGround(dt);
  }

  /**
   * The sun keeps company with the ship. In the planet's frame it stands still, which would leave half of
   * every world in a night that never ends; so where the ship flies towards the dark, the world turns under
   * it and the sun rises.
   * @param {number} dt
   */
  keepDay(dt) {
    const { sun } = this.host;
    const d = this.stage.ship.dir;
    p1.set(d[0], d[1], d[2]);
    const past = p1.angleTo(sun) - DAY_WITHIN;
    if (past <= 0) return;
    p2.crossVectors(sun, p1);
    if (p2.lengthSq() < 1e-8) p2.set(0, 1, 0);
    // At once on arrival, gently in flight.
    const step = this.dawn ? past : Math.min(past, dt * (0.15 + past * 1.6));
    sun.applyAxisAngle(p2.normalize(), step).normalize();
    this.dawn = false;
  }

  /** The world's picture from afar and on the map is made again once its ground has been left alone a while. @param {HostView} f @param {number} dt */
  repaint(f, dt) {
    const key = `${f.star}:${f.index}`;
    if (!this.unpictured.has(key)) return;
    this.pictureIn -= dt;
    if (this.pictureIn > 0) return;
    if (this.maker.busy) {
      this.pictureIn = 0.5;
      return;
    }
    const { marks } = f.ground;
    this.unpictured.delete(key);
    this.maker.make({ seed: f.view.seed, params: f.body, seaBias: f.world.seaBias, plants: false, marks, done: (made) => this.host.frame() === f && this.host.pictured(f, made.picture) });
  }

  /** Keep the planet drawn in step with its climate: sky and seas at once, the ground as fast as it is built. @param {number} dt */
  keepGround(dt) {
    const f = this.host.frame();
    this.repaint(f, dt);
    this.tintIn -= dt;
    if (this.tintIn > 0) return;
    this.tintIn = 1 / 15;
    // While a world is coming apart it is still drawn whole, and what is left of it is made ready out of sight.
    const { breaking } = this.surface.fx;
    f.view.hold = this.piloting && !!breaking && breaking.t < BREAKS_IN;
    if (breaking && !this.piloting) this.surface.fx.breaking = null;
    if (!this.stage.worlds.get(`${f.star}:${f.index}`)?.touched) return;
    const now = this.stage.bodyOf(f.star, f.index);
    if (!now) return;
    if (this.piloting && breaking && now.breach) {
      const u = f.view.uniforms;
      const { dir, radius } = now.breach;
      u.uBreach.value.set(dir[0], dir[1], dir[2], radius);
      u.uBroken.value = Math.min(1, breaking.t / BREAKS_IN) ** 1.3;
    } else if (!!now.breach === !!f.body.breach) f.view.tint(now);
    if (this.maker.busy || f.view.staged || !groundMoved(f.body, now)) return;
    const evolvedFor = this.evolved.get(f.view) ?? f.body;
    const plants = plantsOutgrown(evolvedFor, now) || (!f.view.flora.species.length && now.look.vegetation > 0);
    this.evolved.set(f.view, plants ? now : evolvedFor);
    this.maker.make({
      seed: f.view.seed,
      params: now,
      seaBias: f.world.seaBias,
      plants,
      marks: this.stage.worldAt(f.star, f.index).marks,
      done: (made) => {
        // The view may have been let go of meanwhile.
        if (this.host.frame() === f) this.host.remade(f, made, () => {
          this.stage.setGround(f.star, f.index, made.surface);
          if (made.params.breach && this.surface.fx.breaking) this.comeApart(f, made.params);
        });
      },
    });
  }

  /** The broken world takes the whole one's place, behind the blast. @param {HostView} f @param {import("../core/planet.js").PlanetParams} body */
  comeApart(f, body) {
    const { dir, radius } = /** @type {import("../core/planet.js").Breach} */ (body.breach);
    f.view.tint(body);
    f.view.rubble.age = 0;
    this.surface.fx.comeApart(dir, radius);
    this.sounds.hear([{ type: "world-apart" }]);
  }

  /** @param {number} owner */
  hueOf(owner) {
    return owner === 0 ? OWN_HUE : (this.stage.empireOf(owner)?.hue ?? 0);
  }

  /** Bodies of this system's worlds that are no longer what the seed gives. @param {number} star */
  changedIn(star) {
    /** @type {Map<number, import("../core/planet.js").PlanetParams>} */
    const out = new Map();
    for (const w of this.stage.worlds.values()) {
      if (w.star !== star || !w.touched) continue;
      const p = this.stage.planetOf(star, w.world);
      const b = this.stage.bodyOf(star, w.world);
      if (p && b && groundKey(b) !== groundKey(/** @type {any} */ (bodyOf(p)))) out.set(w.world, b);
    }
    return out;
  }

  /** Put the ship and all that goes with it into the planet's scene. Call before the planet is drawn. @param {number} dt */
  dress(dt) {
    const f = this.host.frame();
    const { stage } = this;
    if (this.within !== f.view) {
      this.surface.group.removeFromParent();
      this.within?.plants.keepClear([]);
      this.within?.uniforms.uHeat.value.fill(0);
      if (this.within) this.within.hold = false;
      this.surface.fx.clear();
      f.view.guests.add(this.surface.group);
      this.within = f.view;
    }
    if (!this.piloting) {
      this.surface.group.visible = false;
      f.view.plants.keepClear([]);
      return;
    }
    this.surface.update({
      stage,
      camera: this.host.planetCamera,
      sun: this.host.sun,
      groundRadius: (x, y, z) => this.groundRadius(x, y, z),
      relief: f.view.relief ?? 1,
      dist: this.host.planet.dist,
      dt,
      hueOf: (o) => this.hueOf(o),
      soil: rgbHex(f.body.look.ground),
      turn: this.turn,
    });
    const { fx } = this.surface;
    fx.spots.show(f.view.uniforms);
    if (fx.shake > 0.01) {
      const t = performance.now() / 1000;
      const cam = this.host.planetCamera;
      cam.position.add(p1.set(Math.sin(t * 71), Math.sin(t * 83 + 1), Math.sin(t * 67 + 2)).multiplyScalar(fx.shake));
      cam.updateMatrixWorld();
    }
    // No tree grows up through a city's paving.
    f.view.plants.keepClear(this.surface.clearings);
  }

  /** Draw the ship over the system or the galaxy. @param {THREE.WebGLRenderer} renderer @param {number} dt */
  renderFar(renderer, dt) {
    const { nav } = this.host;
    const { stage } = this;
    const { ship, trip } = stage;
    if (this.piloting) return;
    const at = this.shipAt;
    if (nav.anchor === "galaxy" && nav.gal.dist > 0.6) {
      const g = nav.galaxy;
      if (nav.gal.dist > 3) this.freighters.render(renderer, nav.galaxyCamera, stage, nav.gal.dist, dt);
      const away = nav.gal.dist * 0.05;
      const star = (/** @type {THREE.Vector3} */ out, /** @type {number} */ s) => out.set(g.x[s], g.y[s], g.z[s]);
      star(at, ship.star);
      if (trip?.kind === "jump") {
        star(p2, trip.star);
        this.shipWay.copy(p2).sub(star(p1, trip.fromStar));
        at.copy(p1).lerp(p2, ease(trip.t));
      }
      // Beside the star, clear of its marks.
      at.addScaledVector(p1.set(1, 0, 0).applyQuaternion(nav.galaxyCamera.quaternion), -away * 1.1).addScaledVector(p1.set(0, 1, 0).applyQuaternion(nav.galaxyCamera.quaternion), away * 0.5);
      this.far.render(renderer, nav.galaxyCamera, { position: at, towards: this.shipWay, light: p3.copy(at).add(p1.set(0.3, 1, 0.5)), size: 0.075, push: trip ? 1 : 0.15, design: ship.design, dt });
      return;
    }
    if (nav.anchor === "galaxy" || nav.star !== ship.star || trip?.kind === "jump") return;
    const system = systemOf(nav.galaxy, nav.star);
    const cam = nav.systemCamera;
    const by = (/** @type {THREE.Vector3} */ out, /** @type {number} */ world) => {
      if (world < 0) return out.set(system.star.radius * 2.6, system.star.radius * 1.4, system.star.radius * 2.6);
      const p = stage.planetOf(nav.star, world);
      drawnPosition(system, world, nav.time, cam.position, at0);
      const r = (p?.radius ?? 1) * 1.9;
      return out.set(at0.x, at0.y, at0.z).addScaledVector(p1.set(0, 1, 0).applyQuaternion(cam.quaternion), r).addScaledVector(p1.set(1, 0, 0).applyQuaternion(cam.quaternion), r * 0.8);
    };
    if (trip) {
      by(at, trip.fromWorld);
      const to = by(p2, trip.world).clone();
      this.shipWay.copy(to).sub(at);
      at.lerp(to, ease(trip.t));
    } else by(at, ship.world);
    // Close to a world it is not in orbit of, it would only be in the way.
    this.far.render(renderer, cam, { position: at, towards: this.shipWay, light: p3.set(0, 0, 0), size: 0.07, push: trip ? 1 : 0.15, design: ship.design, dt });
  }

  /**
   * Marks over the picture: cities by name, what the beam would take, and the dashboard.
   * @param {CanvasRenderingContext2D} ctx css-pixel transform already set
   * @param {number} w
   * @param {number} h
   * @param {number} dt
   */
  overlay(ctx, w, h, dt) {
    const { stage } = this;
    const { planetCamera, planet, nav } = this.host;
    const scene = stage.scene;
    const picture = /** @type {CanvasImageSource | null} */ (this.host.frame().texture.image ?? null);
    this.hud.update(stage, { piloting: this.piloting, muted: this.host.audio.muted, picture, dt, hueOf: (o) => this.hueOf(o) });
    if (!this.piloting || !scene) {
      if (nav.anchor === "planet" && !stage.trip && nav.frameStar !== stage.ship.star) tag(ctx, `Looking only: your ship is at ${starName(nav.galaxy, stage.ship.star)}`, w / 2 - 150, 80);
      return;
    }
    const eye = planetCamera.position;
    const seen = (/** @type {number[]} */ d, /** @type {number} */ up) => {
      const r = this.groundRadius(d[0], d[1], d[2]) + up;
      p1.set(d[0], d[1], d[2]).multiplyScalar(r);
      // Over the horizon: the line of sight dips under the ground.
      p2.copy(p1).sub(eye);
      if (p2.dot(p1) > 0) return null;
      return screenOf(p1, planetCamera, w, h);
    };
    for (const c of scene.state.cities) {
      if (!c.dir) continue;
      const s = seen(c.dir, 78);
      if (!s) continue;
      const hue = this.hueOf(c.owner);
      const text = c.fallen === 2 ? `${c.name}, ruins` : `${c.name}  ${Math.max(1, Math.round(c.pop * 90))}k`;
      ctx.font = "500 12px system-ui, sans-serif";
      const wide = ctx.measureText(text).width + 14;
      tag(ctx, text, s[0] - wide / 2, s[1] - 14, { colour: `hsl(${hue} 80% 80%)` });
      const full = stage.cityHull(c);
      if (c.fallen === 0 && c.hp < full - 1) {
        ctx.fillStyle = "rgba(10,16,24,0.8)";
        ctx.fillRect(s[0] - 30, s[1] - 1, 60, 5);
        ctx.fillStyle = `hsl(${hue} 80% 60%)`;
        ctx.fillRect(s[0] - 29, s[1], (58 * Math.max(0, c.hp)) / full, 3);
      }
      if (c.cover && c.shield < c.cover - 1) {
        ctx.fillStyle = "rgba(10,16,24,0.8)";
        ctx.fillRect(s[0] - 30, s[1] + 5, 60, 4);
        ctx.fillStyle = "#8fdcff";
        ctx.fillRect(s[0] - 29, s[1] + 6, (58 * c.shield) / c.cover, 2);
      }
    }
    const { freight } = scene;
    const by = freight && seen(freight.dir, freight.height + 14);
    if (freight && by && !freight.saved) {
      const text = "Freighter";
      ctx.font = "500 12px system-ui, sans-serif";
      tag(ctx, text, by[0] - ctx.measureText(text).width / 2 - 7, by[1] - 20, { colour: "#ffe08a" });
      ctx.fillStyle = "rgba(10,16,24,0.8)";
      ctx.fillRect(by[0] - 30, by[1] - 7, 60, 5);
      ctx.fillStyle = "#ffe08a";
      ctx.fillRect(by[0] - 29, by[1] - 6, (58 * Math.max(0, freight.hp)) / freight.hull, 3);
    }
    this.aiming.look(scene.craft, this.surface.craft, planetCamera, w, h);
    this.aiming.draw(ctx, w, h, dt, { hueOf: (o) => this.hueOf(o), nameOf: (o) => stage.empireOf(o)?.name ?? "Unknown" });
    // An animal flying is named, with how high it is, for as long as it is up there.
    for (let i = 0; i < scene.highWater; i++) {
      if (!scene.alive[i] || scene.tossed.plight[i] !== PLIGHT.air || scene.tossed.since[i] < 0.6) continue;
      const o = i * 3;
      p1.set(scene.tossed.p[o], scene.tossed.p[o + 1], scene.tossed.p[o + 2]);
      // Not through the world: where the line of sight comes nearest its middle, it must pass clear of it.
      p2.copy(p1).sub(eye);
      const near = -eye.dot(p2) / p2.lengthSq();
      if (near < 1 && p2.multiplyScalar(near).add(eye).length() < scene.radius) continue;
      const p = screenOf(p1, planetCamera, w, h);
      if (p) tag(ctx, `${/** @type {import("../core/space/biota.js").Species} */ (scene.species[i]).name}  ${Math.round(scene.tossed.high[i])} up`, p[0] + 14, p[1] - 20, {});
    }
    // Herds too far off to be made out are dots over where they are.
    if (planet.dist > 260) {
      for (const g of scene.herds) {
        const away = Math.hypot(g.centre[0] * scene.radius - eye.x, g.centre[1] * scene.radius - eye.y, g.centre[2] * scene.radius - eye.z);
        if (away < HERDS_SEEN * 0.55) continue;
        const s = seen(g.centre, 10);
        if (!s) continue;
        ctx.fillStyle = g.species.role === "hunter" ? "rgba(255,141,120,0.9)" : "rgba(255,224,138,0.9)";
        ctx.beginPath();
        ctx.moveTo(s[0], s[1]);
        ctx.lineTo(s[0] - 4, s[1] - 7);
        ctx.lineTo(s[0] + 4, s[1] - 7);
        ctx.closePath();
        ctx.fill();
      }
    }
    const { input } = stage;
    if (input.aim && this.pointer.inside && !this.keys.has(" ")) {
      let text = stage.blocked;
      if (!text && input.tool === "take") {
        const i = stage.lifting >= 0 ? stage.lifting : scene.nearest(input.aim, scene.reach);
        const sp = i >= 0 ? scene.species[i] : null;
        text = sp ? `${sp.name}, ${sp.role === "hunter" ? "a hunter" : "a plant eater"}` : "";
      }
      // What would become of an animal there: a warning, not a refusal.
      const doomed = !text && input.tool === "set" && (stage.ship.cargo.find((c) => c.species.id === input.chosen) ?? stage.ship.cargo[0])?.species.genome;
      const fate = !doomed ? "" : scene.tossed.airless ? "No air: it will burst" : scene.isLand(input.aim) ? "" : "Water: it will drown";
      text ||= fate;
      if (text) tag(ctx, text, this.pointer.x + 16, this.pointer.y - 18, stage.blocked || fate ? { colour: "#ff9a8a" } : {});
    }
  }

  /** @param {readonly import("../core/stages/space.js").SpaceEvent[]} events */
  tell(events) {
    const { hud, stage } = this;
    const { nav } = this.host;
    for (const v of events) {
      if (v.type === "note") hud.say(v.text);
      else if (v.type === "news") hud.side.hear({ text: v.text, weight: v.weight }, stage.time);
      else if (v.type === "ask-done") hud.say(`The ${v.name} have what they asked for` + (v.gives ? `, and give you ${v.gives}` : ""), "good");
      else if (v.type === "ask-over") hud.say(`The ${v.name} no longer need what you promised them`);
      else if (v.type === "ask-late") hud.say(`You did not bring the ${v.name} what you promised`, "bad");
      else if (v.type === "arrive") {
        if (v.kind === "jump") nav.goTo("system", { star: v.star });
        else if (v.world >= 0) {
          const p = stage.planetOf(v.star, v.world);
          if (p && !WORLD_TYPES[p.type].rocky) hud.say(`Skimming ${p.name} for hydrogen: energy fills quickly`);
        }
      } else if (v.type === "rival-space") hud.say(v.war ? `${v.name} space: you are at war` : v.met ? `The ${v.name} hold this star, and have seen you` : "Somebody lives here. A ship is coming out to meet you", v.war ? "bad" : "");
      else if (v.type === "hail") hud.say(`${v.why}. The ${v.name} are calling you (H)`);
      else if (v.type === "colony") {
        hud.say(`A colony is founded on ${v.name}` + (v.goods?.length ? `. It will make ${v.goods.map((/** @type {import("../core/space/goods.js").GoodKey} */ g) => GOODS[g].label.toLowerCase()).join(" and ")}` : ""), "good");
        if (stage.input.tool === "settle") this.pick("settle");
      }
      else if (v.type === "aboard") hud.say(v.role === "plant" ? `Seeds of ${v.name} aboard` : `A ${v.name} aboard`);
      else if (v.type === "animal-lost") {
        // A whole herd at once is told of once.
        if (stage.time - this.mourned > 4) hud.say({ burst: `One of the ${v.species.name} burst: there is no air here to hold it together`, drowned: `One of the ${v.species.name} drowned`, burnt: `One of the ${v.species.name} fell into molten rock`, fell: `One of the ${v.species.name} did not survive the landing` }[/** @type {"burst"} */ (v.how)], "bad");
        this.mourned = stage.time;
      } else if (v.type === "came-down" && v.alive) hud.say(`One of the ${v.name} came down ${v.dry ? "alive" : "in water"}, from ${Math.round(v.peak / 10) * 10} up`);
      else if (v.type === "level") hud.say(`${v.world} is now T${v.level}`, "good");
      else if (v.type === "web") hud.say(["", `Plants have taken on ${v.world}`, `Plant eaters keep the green in check on ${v.world}`, `${v.world} has a whole food web: its climate will hold`][v.links], "good");
      else if (v.type === "died-out" && v.star === stage.ship.star) hud.say(`The ${v.name} have died out on ${v.world}`, "bad");
      else if (v.type === "deed") {
        const said = tellDeed(v, events);
        if (said) hud.say(said, v.worth < 0 ? "bad" : "good");
      } else if (v.type === "war") hud.say(`The ${v.name} are at war with you. ${v.text}`, "bad");
      else if (v.type === "raid") hud.say(v.freight ? `${v.by} raiders with ${v.arms} have stopped a freighter off ${v.name}, in the ${v.system} system. You have 90 seconds` : `${v.by} raiders with ${v.arms} are bound for ${v.name} in the ${v.system} system. You have 90 seconds`, "bad");
      else if (v.type === "pact") hud.say(`${v.label} agreed with the ${v.name}`, "good");
      else if (v.type === "pact-notice") hud.say(`The ${v.name} give notice: ${v.label.toLowerCase()} ends in a minute`, "bad");
      else if (v.type === "pact-over") hud.say(`${v.label} with the ${v.name} has ended`);
      else if (v.type === "pact-broken") hud.say(v.byThem ? `The ${v.name} have broken their word, and are at war with you` : `You have broken your word to the ${v.name}`, "bad");
      else if (v.type === "route-open") hud.say(`Freighters set out between you and the ${v.name}`, "good");
      else if (v.type === "route-over") hud.say(v.how === "cut" ? `Your route with the ${v.name} is cut` : v.how === "sated" ? `The ${v.name} have ${v.good} enough of their own now, and call their freighter home` : `Your route with the ${v.name} has ended`, v.how === "cut" ? "bad" : "");
      else if (v.type === "route-robbed") hud.say(`Raiders took the ${v.good} the ${v.name} sent you, and the freighter with it`, "bad");
      else if (v.type === "route-saved") hud.say(`The freighter from the ${v.name} is safe, and flies on`, "good");
      else if (v.type === "raided") hud.say(`${v.name} was raided: many are dead`, "bad");
      else if (v.type === "city-falls") hud.say(v.owner === 0 ? `${v.city} is lost` : `${v.city} gives in`, v.owner === 0 ? "bad" : "good");
      else if (v.type === "shield-down") hud.say(`The shield over ${v.city} is down`, v.owner === 0 ? "bad" : "good");
      else if (v.type === "work") hud.say({ hurry: "The yards are hurrying", plating: "The hull is plated", guns: "The guns are heavier", shield: `${v.name.replace("Shield ", "")} is under a shield` }[/** @type {"hurry"} */ (v.key)], "good");
      else if (v.type === "city-taken") hud.say(`${v.name} is yours`, "good");
      else if (v.type === "city-ruined") hud.say(`${v.name} is burnt to the ground`, "bad");
      else if (v.type === "empire-gone") hud.say(`The ${v.name} are no more`);
      else if (v.type === "world-broken") {
        hud.say(`${v.name} is coming apart`, "bad");
        // From far enough off to see all of it.
        const { planet } = this.host;
        if (this.piloting) planet.distTarget = Math.max(planet.distTarget, planet.radius * 1.5);
        if (stage.input.tool === "buster") this.pick("buster");
      }
      else if (v.type === "ship-lost") {
        hud.say("Your ship is lost, and all aboard. Another is built at home", "bad");
        this.toShip();
      }
      if (!this.piloting) continue;
      this.surface.fx.hear(v);
      if (v.type !== "city-falls" && v.type !== "city-ruined") continue;
      const dir = stage.scene?.state.cities.find((c) => c.name === (v.city ?? v.name))?.dir;
      if (dir) this.surface.fx.cityBursts(dir, CITY_RADIUS, v.type === "city-ruined");
    }
  }

  dispose() {
    this.off();
    this.maker.drop();
    this.surface.group.removeFromParent();
    this.within?.plants.keepClear([]);
    this.within?.uniforms.uHeat.value.fill(0);
    this.sounds.stop();
    this.hud.show(false);
    this.host.planet.lean = 0;
    this.host.planet.minDist = 2.5;
    delete document.body.dataset.ship;
  }
}

/**
 * What to say of a deed an empire has taken note of, or nothing: it is told when it is new or turns how they
 * feel, not at every animal. News that many hear at once is told once for all it turns the same way.
 * @param {import("../core/stages/space.js").SpaceEvent} v
 * @param {readonly import("../core/stages/space.js").SpaceEvent[]} events all that is being told
 */
function tellDeed(v, events) {
  const worth = `${v.worth > 0 ? "+" : ""}${v.worth}`;
  // What was promised is told as such.
  const own = v.kind === "burntOther" || v.kind === "helped" || v.kind === "letdown";
  if (!v.turned) return v.fresh && !own ? `The ${v.name} will remember. ${v.text} (${worth})` : "";
  const alike = events.filter((o) => o.type === "deed" && o.turned && o.text === v.text && o.mood === v.mood);
  if (alike[0] !== v) return "";
  const names = alike.map((o) => o.name);
  const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `The ${who} are now ${v.mood === "close" ? "close friends" : v.mood}. ${v.text}` + (names.length > 1 ? "" : ` (${worth})`);
}

/** @param {readonly number[]} c sRGB 0..255 */
const rgbHex = (c) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);

/** @param {number} t */
const ease = (t) => t * t * (3 - 2 * t);
