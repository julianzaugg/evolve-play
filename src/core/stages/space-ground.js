// @ts-check
// What the ship does to the ground itself: beams that raise, lower and level it, volcanoes, and the craters its
// heaviest weapons leave. Each lays marks on the world (src/core/ground-marks.js), which last; what lived or
// stood there pays for it. Runs at the stage's fixed tick, as part of the ground under the ship.

import { heightOf } from "../planet.js";
import { beside, dot, tangentAt } from "../space/sphere-walk.js";
import { temperatureOf } from "../space/terraform.js";
import { CITY_RADIUS } from "./space-surface.js";
import { BLOWS, SHAPING, beamWidth } from "./space-tools.js";
import { changed, lay } from "./space-upheavals.js";

/** @typedef {import("../ground-marks.js").Mark} Mark */
/** @typedef {import("./space.js").City} City */
/** @typedef {import("./space-surface.js").Shot} Shot */

/** A new mark is laid when a shaping beam has moved this share of its width from the last. */
const STROKE = 0.3;

export class GroundWorks {
  /** @param {import("./space-surface.js").SpaceSurface} scene */
  constructor(scene) {
    this.scene = scene;
    this.stage = scene.stage;
    this.state = scene.state;
    /** The mark a shaping beam is making, the height it levels to, and seconds since the change was last told. @type {{ mark: Mark | null, height: number, told: number }} */
    this.stroke = { mark: null, height: NaN, told: 0 };
  }

  /** Why a tool is not used on a place: what of the player's own stands there. Empty when nothing does. @param {string} tool @param {number[]} aim */
  spares(tool, aim) {
    if (tool === "buster") return this.state.cities.some((c) => c.owner === 0 && c.fallen < 2) ? "People of yours live on this world" : "";
    if (tool === "canyon") {
      const m = this.canyonAt(aim);
      return this.state.cities.some((c) => c.owner === 0 && c.dir && c.fallen < 2 && this.offLine(m, c.dir) < CITY_RADIUS + m.radius * 1.6) ? "It would run through a city of yours" : "";
    }
    const blow = tool === "asteroid" ? BLOWS.asteroid : tool === "volcano" ? BLOWS.volcano : null;
    const shapes = tool === "raise" || tool === "lower" || tool === "level";
    if (!blow && !shapes) return "";
    const reach = blow ? blow.radius * 1.4 : beamWidth(this.stage.ship.height);
    const near = this.state.cities.some((c) => c.owner === 0 && c.dir && c.fallen < 2 && this.scene.far(c.dir, aim) < CITY_RADIUS + reach);
    return near ? "Too close to a city of yours" : "";
  }

  /** The body's height at a place, from its elevation. @param {number[]} dir */
  heightAt(dir) {
    const { params } = this.scene.ground;
    const e = this.scene.ground.elevation(dir[0], dir[1], dir[2], 8);
    return params ? heightOf(params, e) : e * 100;
  }

  /** Lay a mark on the ground. @param {Mark} m */
  mark(m) {
    lay(this.stage, this.state, m);
  }

  /** The ground under a mark is not what it was. @param {Mark} m */
  changed(m) {
    changed(this.stage, this.state, m);
  }

  /** Whatever lived where there is water now is lost. @param {number[]} dir @param {number} reach of the change, world units */
  drown(dir, reach) {
    const { scene } = this;
    if (!scene.wet) return;
    for (let i = 0; i < scene.highWater; i++) {
      if (!scene.alive[i] || scene.lift[i] > 0 || scene.tossed.plight[i]) continue;
      const d = [scene.dir[i * 3], scene.dir[i * 3 + 1], scene.dir[i * 3 + 2]];
      if (scene.far(d, dir) < reach && !scene.isLand(d)) scene.kill(i);
    }
    scene.herds = scene.herds.filter((h) => scene.far(h.centre, dir) >= reach || scene.isLand(h.centre) || scene.herdLives(h.id));
  }

  /**
   * A shaping beam at work. Held still it makes one mark grow; drawn along it leaves a string of them. Ground a
   * city stands on is held by its footings until the city has been shaken down.
   * @param {"raise" | "lower" | "level"} tool
   * @param {number[]} aim
   * @param {number} dt
   */
  shape(tool, aim, dt) {
    const { stage, stroke } = this;
    const radius = beamWidth(stage.ship.height);
    const city = this.scene.cityAt(aim, radius * 0.4);
    if (city && city.owner !== 0) this.scene.hurtCity(city, SHAPING.shakes * dt, true);
    if (this.scene.builtOn(aim, radius * 0.6)) return;
    const kind = tool === "raise" ? "mound" : tool === "lower" ? "pit" : "level";
    if (Number.isNaN(stroke.height)) stroke.height = this.heightAt(aim);
    let m = stroke.mark;
    if (!m || m.kind !== kind || Math.abs(m.radius - radius) > radius * 0.2 || this.scene.far(m.dir, aim) > m.radius * STROKE) {
      if (m) this.changed(m);
      m = stroke.mark = { kind, dir: [...aim], radius, amount: kind === "level" ? stroke.height : 0, share: kind === "level" ? 0 : 1, burn: 0 };
      this.mark(m);
      stroke.told = 0;
    }
    const strength = 0.6 + 0.4 * stage.stats.land;
    if (kind === "level") m.share = Math.min(1, m.share + SHAPING.levels * strength * dt);
    else m.amount = Math.min(m.radius * SHAPING.most, m.amount + Math.min(SHAPING.quickest, m.radius * SHAPING.rise) * strength * dt);
    stroke.told += dt;
    // The ground is built again a few times a second, not at every tick.
    if (stroke.told > 0.14) {
      stroke.told = 0;
      this.changed(m);
    }
  }

  /** The beam is let go. */
  endStroke() {
    const { stroke } = this;
    if (stroke.mark) this.changed(stroke.mark);
    stroke.mark = null;
    stroke.height = NaN;
  }

  /** A volcano breaks out: nothing outlives it that stands there. @param {number[]} aim */
  erupt(aim) {
    this.state.upheavals.push({ kind: "volcano", dir: [...aim], t: 0 });
    this.stage.events.push({ type: "eruption", dir: [...aim] });
    const { radius, kills } = BLOWS.volcano;
    for (const c of this.state.cities) if (c.dir && c.owner !== 0 && c.fallen < 2 && this.scene.far(c.dir, aim) < CITY_RADIUS + radius * 0.7) this.crush(c);
    this.scene.blast(aim, kills);
  }

  /** The canyon that would open at a place: it runs the way the view faces. @param {number[]} aim @returns {Mark} */
  canyonAt(aim) {
    const { radius, depth, long } = BLOWS.canyon;
    return { kind: "canyon", dir: [...aim], way: tangentAt([...this.stage.input.forward], aim), long, radius, amount: depth, share: 0.05, burn: 0.4 };
  }

  /** How far a place lies from the straight line a canyon follows. @param {Mark} m @param {number[]} dir */
  offLine(m, dir) {
    const R = this.scene.radius;
    const half = (m.long ?? 0) / 2;
    const along = Math.max(-half, Math.min(half, dot(dir, /** @type {number[]} */ (m.way)) * R));
    return this.scene.far(dir, beside(m.dir, /** @type {number[]} */ (m.way), along / R, 0));
  }

  /** The land is torn open. @param {number[]} aim */
  tear(aim) {
    const m = this.canyonAt(aim);
    const { kills, long } = BLOWS.canyon;
    this.stage.events.push({ type: "canyon", dir: [...aim] });
    for (const c of this.state.cities) if (c.dir && c.owner !== 0 && c.fallen < 2 && this.offLine(m, c.dir) < CITY_RADIUS * 0.8 + m.radius) this.crush(c);
    for (let u = -long / 2 + kills; u < long / 2; u += kills) this.scene.blast(beside(m.dir, /** @type {number[]} */ (m.way), u / this.scene.radius, 0), kills);
    // A city its shield saved holds the ground together.
    if (this.state.cities.some((c) => c.dir && c.fallen < 2 && this.offLine(m, c.dir) < CITY_RADIUS + m.radius)) return;
    this.mark(m);
    this.state.upheavals.push({ kind: "canyon", dir: [...aim], t: 0 });
  }

  /** The world is broken: everything on it is gone, for good. @param {number[]} aim */
  breakWorld(aim) {
    const { state, stage, scene } = this;
    const b = BLOWS.buster;
    if (state.broken) return;
    const { planet } = scene;
    state.broken = { dir: [...aim], radius: scene.radius * b.radius, depth: scene.radius * b.depth };
    const stood = state.cities.filter((c) => c.dir && c.fallen < 2).map((c) => /** @type {number[]} */ (c.dir));
    for (const c of [...state.cities]) if (c.fallen < 2) stage.ruin(state, c);
    stage.scorched(state);
    scene.alive.fill(0);
    scene.herds = [];
    scene.craft = [];
    state.upheavals = [];
    state.cities = [];
    state.lines = [];
    state.flora = null;
    // The marks list is shared with the ground that is drawn, so it is emptied and not replaced.
    state.marks.length = 0;
    Object.assign(state.climate, { air: 0, water: 0, life: 0 });
    state.climate.heat += b.heat - temperatureOf(planet, state.climate);
    state.level = state.links = 0;
    state.touched = true;
    stage.lifting = -1;
    stage.events.push({ type: "world-broken", dir: [...aim], name: planet.name, cities: stood });
  }

  /** A blow no walls stand up to; a shield takes it once. @param {City} city */
  crush(city) {
    const shielded = city.shield > 0;
    this.scene.hurtCity(city, shielded ? city.shield + 40 : 1e4, true);
  }

  /** What a bomb or an asteroid does where it falls. @param {Shot} s */
  strike(s) {
    const { state, stage } = this;
    const big = s.kind === "asteroid";
    const blow = big ? BLOWS.asteroid : BLOWS.bomb;
    if (big) {
      for (const c of state.cities) if (c.dir && c.owner !== 0 && c.fallen < 2 && this.scene.far(c.dir, s.to) < CITY_RADIUS + blow.radius) this.crush(c);
      state.climate.heat -= BLOWS.asteroid.chill;
      for (const l of state.lines) l.pop *= BLOWS.asteroid.thins;
      stage.scorched(state);
    } else {
      const city = this.scene.cityAt(s.to, 30);
      if (city && city.owner !== 0) this.scene.hurtCity(city, s.damage, true);
    }
    this.scene.blast(s.to, blow.kills);
    if (!this.scene.builtOn(s.to, blow.radius * 0.4)) this.mark({ kind: "crater", dir: [...s.to], radius: blow.radius, amount: blow.depth, share: 1, burn: big ? 1 : 0.9 });
  }
}
