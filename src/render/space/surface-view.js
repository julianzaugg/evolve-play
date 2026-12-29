// @ts-check
// Everything of the Space stage that is drawn over a planet's ground: the ship, the cities, the herds,
// raiders, shots, beams and bursts. It lives inside the planet view's own scene (`PlanetView.guests`), so
// hills hide what is behind them. As in Spore the ship keeps its size on the screen as the view pulls out,
// and animals and craft grow a little too, so they can still be read. Reads the stage and never changes it.
//
// Space: the planet frame (world units, the planet's centre at the origin).

import * as THREE from "three";
import { freighterOf } from "./freighters.js";
import { beside, tangentAt } from "../../core/space/sphere-walk.js";
import { ANIMALS_MOST, CITY_RADIUS } from "../../core/stages/space-surface.js";
import { PLIGHT, TOSS } from "../../core/stages/space-tossed.js";
import { BLOWS, beamWidth, topSpeed } from "../../core/stages/space-tools.js";
import { buildingMaterial } from "../building/building-mesh.js";
import { buildCity, cityLook, dropCity } from "./city-mesh.js";
import { CityShield } from "./city-shield.js";
import { BEAMS } from "./fx/beam.js";
import { ShipFx, drawnLength } from "./fx/ship-fx.js";
import { HerdCast } from "./herd-cast.js";
import { HerdView } from "./herd-view.js";
import { ShipMesh, clayLights, setStudio } from "./ship-mesh.js";
import { SpeciesSkins, speciesBody } from "./species-bodies.js";

/** @typedef {import("../../core/stages/space.js").SpaceStage} SpaceStage */
/** @typedef {import("../../core/stages/space-surface.js").SpaceSurface} SpaceSurface */

/** Farther than this from the view, world units, herds are only marks on the map. */
export const HERDS_SEEN = 1300;
/** Clear ground round a city's wall, world units: the wall's own towers and a path. */
const VERGE = 5;

/** Over this much height an animal in the air leaves the rise and fall of the ground below it behind. */
const CLEAR_OF_HILLS = 300;
/** Farther off than this, one in the air is drawn as if it were no farther, so that it can be followed to the top of its flight. */
const STAYS_SEEN = 850;
/** How quickly an animal is drawn catching up with where the stage has it, and turning to face its way, 1/s: the stage moves them only thirty times a second, and turns them in an instant. */
const CATCHES_UP = 18;
const TURNS = 5;
/** How quickly its height and tilt follow the ground, 1/s. */
const SETTLES = 8;
/** Farther behind than this, world units, it is drawn there at once. */
const LEFT_BEHIND = 12;

const Y = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const e1 = new THREE.Euler();
const e2 = new THREE.Vector3();
const dir3 = [0, 0, 0];
const way3 = [0, 0, 0];

/** @param {THREE.Matrix4} out @param {THREE.Vector3} ahead @param {THREE.Vector3} up both unit, square to each other */
function frame(out, ahead, up) {
  v3.crossVectors(ahead, up);
  return out.makeBasis(ahead, up, v3);
}

export class SurfaceView {
  /** @param {import("../../core/space/ship.js").ShipDesign} design */
  constructor(design) {
    this.group = new THREE.Group();
    this.lights = clayLights();
    this.group.add(this.lights.sun, this.lights.sun.target, this.lights.sky);
    this.ship = new ShipMesh(design);
    this.group.add(this.ship.group);
    this.shipAt = new THREE.Vector3();
    this.shipSize = 8;
    this.lens = new THREE.Vector3();
    /** @type {Map<string, { look: string, group: THREE.Group }>} */
    this.cities = new Map();
    /** The ground they stand on, for the planet to keep its plants off. @type {import("../planet/flora/clearings.js").Clearing[]} */
    this.clearings = [];
    /** @type {Map<string, CityShield>} */
    this.shields = new Map();
    /** The animals: the nearest in view with live bodies, the rest frozen. */
    const skins = new SpeciesSkins();
    this.cast = new HerdCast(skins);
    this.herds = new HerdView(skins);
    this.group.add(this.cast.group, this.herds.group);
    /** Where each is drawn and which way it faces, and which animal that was. */
    this.at = new Float64Array(ANIMALS_MOST * 3);
    this.way = new Float64Array(ANIMALS_MOST * 3);
    this.drawn = new Int32Array(ANIMALS_MOST);
    /** Ground radius under each animal and the lie of the ground there, as looked up again when it moves, and as drawn, easing to that. */
    this.stoodTo = new Float64Array(ANIMALS_MOST);
    this.lieTo = new Float32Array(ANIMALS_MOST * 3);
    this.stood = new Float64Array(ANIMALS_MOST);
    this.lie = new Float32Array(ANIMALS_MOST * 3);
    this.stoodAt = new Float64Array(ANIMALS_MOST * 3);
    this.stoodRelief = 0;
    /** @type {Map<number, ShipMesh>} */
    this.craft = new Map();
    /** The freighter raiders are after. @type {{ route: number, mesh: ShipMesh } | null} */
    this.freight = null;
    /** Fire, smoke, beams and blows. */
    this.fx = new ShipFx();
    this.group.add(this.fx.group);
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.aimRing.renderOrder = 7;
    this.group.add(this.aimRing);
    this.aim = new THREE.Vector3();
    /** Whether that is a craft in the air. */
    this.aloft = false;
    this.time = 0;
  }

  /**
   * @param {object} now
   * @param {SpaceStage} now.stage
   * @param {THREE.PerspectiveCamera} now.camera
   * @param {THREE.Vector3} now.sun
   * @param {(x: number, y: number, z: number) => number} now.groundRadius ground as drawn, with its relief of the moment
   * @param {number} now.relief
   * @param {number} now.dist the camera's distance from the ground it looks at
   * @param {number} now.dt
   * @param {(owner: number) => number} now.hueOf
   * @param {number} now.soil the colour of the bare ground, for dust and stones
   * @param {number} now.turn -1..1 how hard the ship turns
   */
  update({ stage, camera, sun, groundRadius, relief, dist, dt, hueOf, soil, turn }) {
    const scene = stage.scene;
    this.group.visible = !!scene;
    if (!scene) return;
    this.time += dt;
    const { ship } = stage;
    this.lights.sun.position.copy(sun).multiplyScalar(scene.radius * 4);
    // By night the clay goes dim, but never so dark it cannot be seen.
    const day = THREE.MathUtils.smoothstep(v1.set(ship.dir[0], ship.dir[1], ship.dir[2]).dot(sun), -0.2, 0.25);
    this.lights.sky.intensity = 0.55 + 0.8 * day;
    setStudio(day);
    buildingMaterial.userData.uniforms.uStudio.value = 0.1 + 0.35 * day;
    this.lights.sky.position.set(ship.dir[0], ship.dir[1], ship.dir[2]);

    Object.assign(this.fx.now, { dist, groundRadius, radius: scene.radius, soil });

    // The ship.
    if (this.ship.design !== ship.design) this.ship.setDesign(ship.design);
    const up = new THREE.Vector3(ship.dir[0], ship.dir[1], ship.dir[2]);
    const ahead = new THREE.Vector3(ship.heading[0], ship.heading[1], ship.heading[2]);
    // Ground that heaves under it lifts the ship softly.
    const under = groundRadius(up.x, up.y, up.z);
    const seen = this.under && Math.abs(under - this.under) < 700 ? this.under + (under - this.under) * (1 - Math.exp(-dt * 14)) : under;
    this.under = seen;
    this.shipAt.copy(up).multiplyScalar(seen + ship.height);
    this.shipSize = Math.max(7, dist * 0.092);
    frame(m1, ahead, up);
    this.ship.group.quaternion.setFromRotationMatrix(m1);
    this.ship.group.position.copy(this.shipAt);
    this.ship.group.scale.setScalar(this.shipSize);
    this.ship.update(dt, Math.min(1.7, ship.speed / topSpeed(stage.stats, ship.height)), turn);
    this.ship.group.updateMatrixWorld();
    // The laser burns from the lance's tip, every other beam from the lens.
    const tip = stage.input.tool === "laser" ? this.ship.mouth(["lance", "stinger"]) : null;
    if (tip) this.lens.copy(tip.at);
    else this.lens.copy(/** @type {THREE.Vector3} */ (this.ship.lens)).applyMatrix4(this.ship.body.matrixWorld);

    this.drawCities(scene, groundRadius, stage.levelAt(ship.star, ship.world), hueOf, dt);
    this.drawShields(scene, dt);
    this.drawHerds(scene, camera, groundRadius, relief, dist, sun, dt);
    this.drawCraft(scene, groundRadius, dist, dt);
    this.drawFreight(scene, groundRadius, dist, dt, hueOf);
    this.pointAt(stage, groundRadius, dist);
    this.fx.update({ stage, camera, sun, day, aim: this.aim, aloft: this.aloft, lens: this.lens, dt, ship: this.ship, craft: this.craft });
  }

  /** @param {SpaceSurface} scene @param {(x: number, y: number, z: number) => number} groundRadius @param {number} level @param {(owner: number) => number} hueOf @param {number} dt */
  drawCities(scene, groundRadius, level, hueOf, dt) {
    /** @type {Set<string>} */
    const seen = new Set();
    this.clearings = [];
    for (const c of scene.state.cities) {
      if (!c.dir) continue;
      seen.add(c.name);
      this.clearings.push({ dir: c.dir, radius: CITY_RADIUS + VERGE });
      const look = cityLook(c, level < 2);
      let has = this.cities.get(c.name);
      if (!has || has.look !== look) {
        if (has) dropCity(has.group);
        has = { look, group: buildCity(c, hueOf(c.owner), level < 2) };
        this.cities.set(c.name, has);
        this.group.add(has.group);
        up3(v1, c.dir);
        has.group.quaternion.setFromUnitVectors(Y, v1);
      }
      up3(v1, c.dir);
      // It stands clear of the highest ground under it, on its deep footing.
      let top = groundRadius(v1.x, v1.y, v1.z);
      if (scene.far(c.dir, scene.stage.ship.dir) < 2400) {
        const t = tangentAt([0.3, 0.9, 0.2], c.dir);
        for (const share of [0.55, 1]) {
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const q = beside(c.dir, t, (Math.cos(a) * CITY_RADIUS * share) / scene.radius, (Math.sin(a) * CITY_RADIUS * share) / scene.radius);
            // The flat disc lies this much above the curve of the world out at its edge.
            top = Math.max(top, groundRadius(q[0], q[1], q[2]) - (CITY_RADIUS * share) ** 2 / (2 * scene.radius));
          }
        }
      }
      has.group.position.copy(v1).multiplyScalar(top + 0.8);
      const hurt = c.fallen ? 0.9 : 1 - c.hp / scene.stage.cityHull(c);
      if (hurt > 0.25 && scene.far(c.dir, scene.stage.ship.dir) < 2400) this.fx.burning(has.group.position, CITY_RADIUS, c.fallen === 2 ? 0.45 : hurt, dt);
      // Under fire it trembles.
      if (c.quiet < 0.2 && c.fallen < 2) has.group.position.add(v2.set(Math.sin(this.time * 61), Math.sin(this.time * 53), Math.sin(this.time * 71)).multiplyScalar(0.7));
    }
    for (const [name, c] of this.cities) {
      if (seen.has(name)) continue;
      dropCity(c.group);
      this.cities.delete(name);
    }
  }

  /** A shield stands wherever its city was put. @param {SpaceSurface} scene @param {number} dt */
  drawShields(scene, dt) {
    for (const c of scene.state.cities) {
      const city = this.cities.get(c.name);
      if (!c.cover || !city) continue;
      let s = this.shields.get(c.name);
      if (!s) {
        s = new CityShield(CITY_RADIUS * 1.18);
        this.shields.set(c.name, s);
        this.group.add(s.mesh);
      }
      s.mesh.position.copy(city.group.position);
      s.mesh.quaternion.copy(city.group.quaternion);
      s.update(c.shield / c.cover, dt);
    }
    for (const [name, s] of this.shields) {
      if (scene.state.cities.some((c) => c.name === name && c.cover)) continue;
      s.dispose();
      this.shields.delete(name);
    }
  }

  /**
   * Bring where an animal is drawn up to where the stage has it.
   * @param {SpaceSurface} scene @param {number} i @param {number} dt
   */
  follow(scene, i, dt) {
    const o = i * 3;
    const { at, way } = this;
    const behind = Math.hypot(scene.dir[o] - at[o], scene.dir[o + 1] - at[o + 1], scene.dir[o + 2] - at[o + 2]) * scene.radius;
    if (this.drawn[i] !== scene.id[i] || scene.lift[i] > 0 || behind > LEFT_BEHIND) {
      this.drawn[i] = scene.id[i];
      this.stood[i] = 0;
      for (let k = 0; k < 3; k++) {
        at[o + k] = scene.dir[o + k];
        way[o + k] = scene.way[o + k];
      }
      return;
    }
    const near = 1 - Math.exp(-CATCHES_UP * dt);
    for (let k = 0; k < 3; k++) at[o + k] += (scene.dir[o + k] - at[o + k]) * near;
    const up = v1.set(at[o], at[o + 1], at[o + 2]).normalize();
    up.toArray(at, o);
    // It comes round to its new way about its own up, however sharp the turn.
    const now = v2.set(way[o], way[o + 1], way[o + 2]).projectOnPlane(up).normalize();
    const want = v3.set(scene.way[o], scene.way[o + 1], scene.way[o + 2]);
    const off = Math.atan2(up.dot(e2.crossVectors(now, want)), now.dot(want));
    now.applyAxisAngle(up, off * (1 - Math.exp(-TURNS * dt)));
    now.toArray(way, o);
  }

  /**
   * Look up the ground under an animal, and how it lies.
   * @param {number} i @param {number} radius of the world @param {number} reach world units either side @param {(x: number, y: number, z: number) => number} groundRadius
   */
  stand(i, radius, reach, groundRadius) {
    const o = i * 3;
    const up = v1.fromArray(this.at, o);
    const ahead = v2.fromArray(this.way, o);
    const right = e2.crossVectors(ahead, up);
    const rise = (/** @type {THREE.Vector3} */ along, /** @type {number} */ by) => {
      v3.copy(up).addScaledVector(along, by / radius).normalize();
      return groundRadius(v3.x, v3.y, v3.z);
    };
    this.stoodTo[i] = groundRadius(up.x, up.y, up.z);
    // Most of the way with the slope, as the Creature stage lays its bodies.
    const on = (0.8 * (rise(ahead, reach) - rise(ahead, -reach))) / (2 * reach);
    const over = (0.8 * (rise(right, reach) - rise(right, -reach))) / (2 * reach);
    v3.copy(up).addScaledVector(ahead, -on).addScaledVector(right, -over).normalize().toArray(this.lieTo, o);
    this.stoodAt.set([up.x, up.y, up.z], o);
  }

  /**
   * Ease an animal's footing to what was last looked up, so that walking over a rise it does not jerk.
   * @param {number} i @param {number} dt
   */
  settle(i, dt) {
    const k = 1 - Math.exp(-SETTLES * dt);
    // One just come upon stands there at once.
    const near = this.stood[i] && Math.abs(this.stoodTo[i] - this.stood[i]) < LEFT_BEHIND ? k : 1;
    this.stood[i] += (this.stoodTo[i] - this.stood[i]) * near;
    for (let j = i * 3; j < i * 3 + 3; j++) this.lie[j] += (this.lieTo[j] - this.lie[j]) * near;
  }

  /** Draw an animal where the matrix says, live if it can be. @param {SpaceSurface} scene @param {number} i @param {number} size how long it is drawn @param {"ground" | "water" | "flail"} on */
  put(scene, i, size, on) {
    const species = /** @type {import("../../core/space/biota.js").Species} */ (scene.species[i]);
    const o = i * 3;
    for (let k = 0; k < 3; k++) {
      dir3[k] = this.at[o + k];
      way3[k] = this.way[o + k];
    }
    if (!this.cast.put({ id: scene.id[i], species, dir: dir3, way: way3, radius: scene.radius, size, on }, m1)) this.herds.put(species, m1);
  }

  /** @param {SpaceSurface} scene @param {THREE.PerspectiveCamera} camera @param {(x: number, y: number, z: number) => number} groundRadius @param {number} relief @param {number} dist @param {THREE.Vector3} sun @param {number} dt */
  drawHerds(scene, camera, groundRadius, relief, dist, sun, dt) {
    const { tossed } = scene;
    const settled = Math.abs(relief - this.stoodRelief) < 0.004;
    this.stoodRelief = relief;
    this.herds.begin(dt);
    this.cast.begin(dt, camera, sun, window.innerHeight * Math.min(2, window.devicePixelRatio));
    for (let i = 0; i < scene.highWater; i++) {
      if (!scene.alive[i]) continue;
      const o = i * 3;
      const plight = tossed.plight[i];
      if (plight === PLIGHT.air) {
        this.drawFlying(scene, i, camera, groundRadius, dist, dt);
        continue;
      }
      const away = Math.hypot(scene.dir[o] * scene.radius - camera.position.x, scene.dir[o + 1] * scene.radius - camera.position.y, scene.dir[o + 2] * scene.radius - camera.position.z);
      if (away > HERDS_SEEN) continue;
      this.follow(scene, i, dt);
      const sp = /** @type {import("../../core/space/biota.js").Species} */ (scene.species[i]);
      const lift = scene.lift[i];
      const s = drawnLength(sp.length, dist) * (1 - 0.65 * lift);
      const moved = Math.abs(this.at[o] - this.stoodAt[o]) + Math.abs(this.at[o + 1] - this.stoodAt[o + 1]) + Math.abs(this.at[o + 2] - this.stoodAt[o + 2]);
      if (!settled || !this.stood[i] || moved * scene.radius > 0.6) this.stand(i, scene.radius, Math.max(2, s * 0.4), groundRadius);
      this.settle(i, dt);
      const up = v1.fromArray(this.at, o);
      // On the ground it lies with the slope; in water or in the beam it is level.
      const tilt = plight === PLIGHT.water || lift > 0 ? up : e2.fromArray(this.lie, o);
      frame(m1, v2.fromArray(this.way, o).projectOnPlane(tilt).normalize(), tilt);
      const live = this.cast.has(scene.id[i], sp);
      // Frozen, a step is a hop and a sway; live, its legs do that.
      const step = !live && scene.speed[i] > 0 && !lift ? scene.walked[i] * 1.5 + i : 0;
      // In the beam it turns helplessly.
      if (lift > 0) m1.multiply(m2.makeRotationY(this.time * 5 + i));
      else if (step) m1.multiply(m2.makeRotationFromEuler(e1.set(Math.sin(step) * 0.09, Math.sin(step) * 0.07, Math.cos(step * 2) * 0.05)));
      let above = step ? Math.abs(Math.sin(step)) * s * 0.05 : 0;
      const since = tossed.since[i];
      /** @type {"ground" | "water" | "flail"} */
      let on = lift > 0 ? "flail" : "ground";
      if (plight === PLIGHT.water) {
        // It paddles with its nose up, bobbing, and at the last goes under tail first.
        on = "water";
        const under = THREE.MathUtils.smoothstep(since, TOSS.drowns - TOSS.sinks, TOSS.drowns);
        const tired = 1 - 0.6 * (since / TOSS.drowns);
        const rock = live ? 0.4 : 1;
        m1.multiply(m2.makeRotationFromEuler(e1.set(Math.sin(this.time * 9 + i) * 0.22 * tired * rock, Math.sin(this.time * 2.3 + i) * 0.5, (live ? 0.12 : 0.35) + 0.75 * under + Math.sin(this.time * 7 + i) * 0.13 * tired * rock)));
        const tall = speciesBody(sp).tall;
        // A live one floats itself; a frozen one is set down to its shoulders.
        above = -s * ((live ? 0 : tall * 0.68) + 0.04 * Math.sin(this.time * 5 + i) + (0.6 + tall) * under);
        this.fx.paddling(v3.copy(up).multiplyScalar(this.stood[i]), s, under, dt);
      } else if (plight === PLIGHT.swelling) {
        // It blows up like a balloon, trembling harder and harder.
        on = "flail";
        const much = Math.min(1, since / TOSS.swells);
        const shiver = much * 0.09 * Math.sin(this.time * 70 + i);
        m1.multiply(m2.makeRotationFromEuler(e1.set(shiver, shiver * 0.7, -shiver)));
        const wide = 1 + 1.6 * much * much + shiver * 0.5;
        m1.scale(v3.set(1 + 0.25 * much * much, 1 + 0.95 * much * much, wide));
        above = s * 0.12 * much;
      }
      m1.scale(v3.set(s, s, s));
      v3.fromArray(this.at, o).multiplyScalar(this.stood[i] + above);
      if (lift > 0) v3.lerp(this.lens, lift * lift);
      m1.setPosition(v3);
      this.put(scene, i, s, on);
    }
    this.cast.end();
    this.herds.end(sun, camera);
  }

  /**
   * An animal on its way through the air, turning over and over, larger the farther off it is so that it can be followed.
   * @param {SpaceSurface} scene @param {number} i @param {THREE.PerspectiveCamera} camera @param {(x: number, y: number, z: number) => number} groundRadius @param {number} dist @param {number} dt
   */
  drawFlying(scene, i, camera, groundRadius, dist, dt) {
    const { tossed } = scene;
    const o = i * 3;
    const sp = /** @type {import("../../core/space/biota.js").Species} */ (scene.species[i]);
    const at = up3(new THREE.Vector3(), tossed.p.subarray(o, o + 3));
    const r = at.length();
    const up = v1.copy(at).divideScalar(r);
    const high = tossed.high[i];
    // Near the ground it keeps to the ground as drawn; high up it flies true.
    const hills = groundRadius(up.x, up.y, up.z) - (r - high);
    at.setLength(r + hills * (1 - THREE.MathUtils.smoothstep(high, 0, CLEAR_OF_HILLS)));
    const s = drawnLength(sp.length, dist) * Math.max(1, at.distanceTo(camera.position) / STAYS_SEEN);
    const v = up3(new THREE.Vector3(), tossed.v.subarray(o, o + 3));
    const pace = v.length();
    frame(m1, v2.set(scene.way[o], scene.way[o + 1], scene.way[o + 2]), up);
    const turn = this.time * Math.min(7, 1.2 + pace * 0.03) + i;
    m1.multiply(m2.makeRotationFromEuler(e1.set(turn * 0.63, turn * 0.31, turn)));
    // It turns about its middle, not its feet.
    m1.scale(v3.set(s, s, s)).setPosition(at).multiply(m2.makeTranslation(0, -0.3, 0));
    // It comes down where the stage says, not where it was last drawn on foot.
    this.drawn[i] = 0;
    up.toArray(this.at, o);
    for (let k = 0; k < 3; k++) this.way[o + k] = scene.way[o + k];
    this.put(scene, i, s, "flail");
    const thick = scene.state.climate.air * Math.exp(-high / TOSS.airHeight);
    this.fx.hurtling(at, s, v, thick, dt);
  }

  /** The freighter the raiders are after. @param {SpaceSurface} scene @param {(x: number, y: number, z: number) => number} groundRadius @param {number} dist @param {number} dt @param {(owner: number) => number} hueOf */
  drawFreight(scene, groundRadius, dist, dt, hueOf) {
    const f = scene.freight;
    if (this.freight && this.freight.route !== f?.route) {
      this.freight.mesh.clear();
      this.freight.mesh.group.removeFromParent();
      this.freight = null;
    }
    if (!f) return;
    if (!this.freight) {
      this.freight = { route: f.route, mesh: new ShipMesh(freighterOf(f.route, hueOf(f.route))) };
      this.group.add(this.freight.mesh.group);
    }
    const { group } = this.freight.mesh;
    const up = up3(v1, f.dir);
    frame(m1, up3(v2, f.heading), up);
    group.quaternion.setFromRotationMatrix(m1);
    group.position.copy(up).multiplyScalar(groundRadius(up.x, up.y, up.z) + f.height);
    group.scale.setScalar(Math.max(9, dist * 0.075));
    this.freight.mesh.update(dt, 0.4, 0);
  }

  /** @param {SpaceSurface} scene @param {(x: number, y: number, z: number) => number} groundRadius @param {number} dist @param {number} dt */
  drawCraft(scene, groundRadius, dist, dt) {
    /** @type {Set<number>} */
    const seen = new Set();
    for (const c of scene.craft) {
      seen.add(c.id);
      let mesh = this.craft.get(c.id);
      if (!mesh) {
        mesh = new ShipMesh(c.design);
        this.craft.set(c.id, mesh);
        this.group.add(mesh.group);
      }
      const up = up3(v1, c.dir);
      frame(m1, up3(v2, c.heading), up);
      mesh.group.quaternion.setFromRotationMatrix(m1);
      mesh.group.position.copy(up).multiplyScalar(groundRadius(up.x, up.y, up.z) + c.height);
      mesh.group.scale.setScalar(Math.max(6, dist * 0.055));
      mesh.update(dt, 0.8, 0);
    }
    for (const [id, mesh] of this.craft) {
      if (seen.has(id)) continue;
      mesh.clear();
      mesh.group.removeFromParent();
      this.craft.delete(id);
    }
  }

  /** The mark on the ground under the pointer: as wide as what the tool would do there. @param {SpaceStage} stage @param {(x: number, y: number, z: number) => number} groundRadius @param {number} dist */
  pointAt(stage, groundRadius, dist) {
    const { tool, aim, active } = stage.input;
    const foe = stage.scene?.targeted();
    const mesh = foe && this.craft.get(foe.id);
    this.aloft = !!mesh;
    if (mesh) {
      // Brackets on the screen mark it (src/ui/space-aim.js).
      this.aim.copy(mesh.group.position);
      this.aimRing.visible = false;
      return;
    }
    this.aimRing.visible = !!aim && !!tool;
    if (!aim) return;
    const d = up3(v1, aim);
    this.aim.copy(d).multiplyScalar(groundRadius(d.x, d.y, d.z) + 0.6);
    this.aimRing.position.copy(this.aim);
    this.aimRing.quaternion.setFromUnitVectors(Y, d);
    // A colony shows the ground it would cover, red where it cannot stand.
    const settling = tool === "settle";
    const refused = stage.blocked || (settling && !(stage.scene?.footing(aim).dry ?? true));
    const wide = { settle: CITY_RADIUS, raise: beamWidth(stage.ship.height), lower: beamWidth(stage.ship.height), level: beamWidth(stage.ship.height), volcano: BLOWS.volcano.radius, asteroid: BLOWS.asteroid.radius, bomb: BLOWS.bomb.radius, buster: dist * 0.09 }[/** @type {"settle"} */ (tool)];
    this.aimRing.scale.setScalar(wide ?? dist * (active ? 0.03 : 0.036));
    if (tool === "canyon") {
      // It lies along the way the canyon would run.
      this.aimRing.quaternion.setFromRotationMatrix(frame(m1, up3(v2, tangentAt([...stage.input.forward], aim)), d));
      this.aimRing.scale.set(BLOWS.canyon.long / 2, 1, BLOWS.canyon.radius * 1.3);
    }
    /** @type {THREE.MeshBasicMaterial} */ (this.aimRing.material).color.setHex(refused ? 0xff6a5a : (BEAMS[tool]?.colour ?? 0xffffff));
  }
}

/** @param {THREE.Vector3} out @param {ArrayLike<number>} a */
function up3(out, a) {
  return out.set(a[0], a[1], a[2]);
}
