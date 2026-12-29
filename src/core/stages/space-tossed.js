// @ts-check
// Animals the ship has let go of: flung or dropped from the beam, or set down where they cannot live. Every
// world pulls by its size, so what goes up comes down, sooner on a great world than on a moon. Where one comes
// down decides the rest: hard ground kills, open water drowns, and without air a body swells and bursts.
//
// Positions are world units from the planet's centre; heights are above the ground, or the sea over it.

import { dot, tangentAt, unit } from "../space/sphere-walk.js";
import { BOILS, SKY_FROM } from "../space/terraform.js";
import { lifted } from "./space-empires.js";

/** @typedef {import("./space-surface.js").SpaceSurface} SpaceSurface */
/** @typedef {import("../space/biota.js").Species} Species */
/** @typedef {"burst" | "drowned" | "burnt" | "fell"} Fate */

/** What an animal is going through. */
export const PLIGHT = Object.freeze({ none: 0, air: 1, water: 2, swelling: 3 });

export const TOSS = Object.freeze({
  /** Pull at the ground of a world the size of home, world units a second each second. It goes with the radius, as for worlds of one density. */
  gravity: 40,
  /** Fastest an animal leaves the beam, as a share of the speed that would keep it circling the world: with the little rise it has, it always comes back. */
  fastest: 1,
  /** A hard swing, in ship's heights a second. */
  swing: 4.5,
  /** It flies on the way it was swung, as fast as it was going, with this share of that upwards as the beam lets go. */
  rise: 0.35,
  /** A swing of less than this share of the hardest only lets it drop. */
  least: 0.06,
  /** Fastest it falls in home's air near the ground, and how high that air reaches. */
  terminal: 130,
  airHeight: 240,
  /** Hitting the ground faster than this kills; faster than `bounces` it bounces first. */
  deadly: 90,
  bounces: 32,
  /** It tumbles on for as long as it still goes along faster than this, and at most so many times. */
  tumbles: 30,
  tumblesMost: 5,
  /** How much of its way along counts towards how hard it hits, and is left after each bounce. */
  scrapes: 0.4,
  keeps: 0.55,
  /** Seconds an animal keeps afloat, the last of them going under, and seconds until one without air bursts. */
  drowns: 6.5,
  sinks: 1.6,
  swells: 1.1,
  /** Air gone from over a herd, each bursts within about this many seconds. */
  staggers: 2.5,
  /** In the air for longer than this, where it came down is news. */
  far: 5,
});

/** How quickly the animal in the beam comes along with it, and how quickly its pace is forgotten, a second. */
const FOLLOWS = 14;
const FORGETS = 16;

export class Tossed {
  /** @param {SpaceSurface} scene */
  constructor(scene) {
    this.scene = scene;
    const n = scene.alive.length;
    /** One of `PLIGHT` for each animal. */
    this.plight = new Uint8Array(n);
    /** Seconds it has been so. */
    this.since = new Float64Array(n);
    /** Where it is and how fast it goes: in the air, itself; in the beam, the ground under it, against the ship's own way. */
    this.p = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    /** Height above the ground, and the highest it has been. */
    this.high = new Float64Array(n);
    this.peak = new Float64Array(n);
    this.bounced = new Uint8Array(n);
    /** Where the ship was a tick ago. */
    this.from = [0, 0, 0];
    this.d = [0, 0, 0];
    this.q = [0, 0, 0];
  }

  /** Whether there is too little air here for an animal to hold together. */
  get airless() {
    const { state } = this.scene;
    return !!state.broken || state.climate.air < SKY_FROM;
  }

  /** The world's pull at its ground, world units a second each second. */
  get pull() {
    return TOSS.gravity * this.scene.planet.radius;
  }

  /** Radius of the ground, or of the water over it. @param {ArrayLike<number>} d */
  stand(d) {
    const { ground, radius } = this.scene;
    return ground.standRadius ? ground.standRadius(d[0], d[1], d[2], 1.5) : radius;
  }

  /** @param {number} i */
  forget(i) {
    this.plight[i] = PLIGHT.none;
    this.since[i] = this.high[i] = this.peak[i] = this.bounced[i] = 0;
    this.v.fill(0, i * 3, i * 3 + 3);
  }

  /** @param {number} i @param {number} plight */
  enter(i, plight) {
    this.plight[i] = plight;
    this.since[i] = 0;
    this.scene.speed[i] = 0;
  }

  // --- In the beam -------------------------------------------------------------------------------------

  /** Where an animal hangs between the ground and the ship, into `q`. @param {number} i */
  hang(i) {
    const { scene, d, q } = this;
    const { ship } = scene.stage;
    for (let k = 0; k < 3; k++) d[k] = scene.dir[i * 3 + k];
    const low = this.stand(d);
    const top = this.stand(ship.dir) + ship.height;
    const u = scene.lift[i] ** 2;
    for (let k = 0; k < 3; k++) q[k] = d[k] * low * (1 - u) + ship.dir[k] * top * u;
    return q;
  }

  /**
   * The animal in the beam comes along as the beam moves.
   * @param {number} i
   * @param {ArrayLike<number>} aim
   * @param {number} dt
   * @returns {number} how hard it is swung: 1 or more sends it as fast as it can go
   */
  carry(i, aim, dt) {
    const { scene, d, p, v, from } = this;
    const ship = scene.stage.ship.dir;
    const o = i * 3;
    const fresh = scene.lift[i] === 0;
    if (fresh) this.forget(i);
    const along = fresh ? 0 : 1 - Math.exp(-FOLLOWS * dt);
    for (let k = 0; k < 3; k++) d[k] = scene.dir[o + k] + (aim[k] - scene.dir[o + k]) * along;
    unit(d);
    scene.dir.set(d, o);
    const way = scene.way.subarray(o, o + 3);
    tangentAt(way, d);
    const keep = Math.exp(-FORGETS * dt);
    for (let k = 0; k < 3; k++) {
      const at = d[k] * scene.radius;
      if (!fresh) v[o + k] = v[o + k] * keep + ((at - p[o + k] - (ship[k] - from[k]) * scene.radius) / dt) * (1 - keep);
      p[o + k] = at;
      from[k] = ship[k];
    }
    return this.swing(i);
  }

  /** How hard an animal in the beam is swung, measured by what the ship sees below it, so that the same sweep of the hand does the same from any height. @param {number} i */
  swing(i) {
    const o = i * 3;
    unit(this.sub(i, this.d));
    const { d, v } = this;
    const up = v[o] * d[0] + v[o + 1] * d[1] + v[o + 2] * d[2];
    const pace = Math.hypot(v[o] - d[0] * up, v[o + 1] - d[1] * up, v[o + 2] - d[2] * up);
    return pace / (TOSS.swing * Math.max(12, this.scene.stage.ship.height));
  }

  /** @param {number} i @param {number[]} out */
  sub(i, out) {
    for (let k = 0; k < 3; k++) out[k] = this.p[i * 3 + k];
    return out;
  }

  /** The beam lets go: swung, the animal flies off; held still, it drops. @param {number} i */
  loose(i) {
    const { scene, v } = this;
    const o = i * 3;
    this.p.set(this.hang(i), o);
    const hard = Math.min(1, this.swing(i));
    const d = unit(this.sub(i, this.d));
    const up = v[o] * d[0] + v[o + 1] * d[1] + v[o + 2] * d[2];
    for (let k = 0; k < 3; k++) v[o + k] -= d[k] * up;
    const pace = Math.hypot(v[o], v[o + 1], v[o + 2]);
    if (hard < TOSS.least || pace < 1e-6) v.fill(0, o, o + 3);
    else {
      // Its own speed: part way up the beam it swings that much less than the beam's foot on the ground does.
      const most = (TOSS.fastest * Math.sqrt(this.pull * scene.radius)) / Math.hypot(1, TOSS.rise);
      const fast = Math.min(most, pace * (1 - scene.lift[i] ** 2));
      for (let k = 0; k < 3; k++) v[o + k] = (v[o + k] / pace + d[k] * TOSS.rise) * fast;
      scene.stage.events.push({ type: "flung", dir: [...d], hard: fast / most });
    }
    scene.lift[i] = 0;
    this.bounced[i] = 0;
    this.peak[i] = 0;
    this.enter(i, PLIGHT.air);
    this.place(i);
  }

  // --- In the air --------------------------------------------------------------------------------------

  /** Read off where an animal in the air is: over what, and how high. @param {number} i */
  place(i) {
    const { scene } = this;
    const d = this.sub(i, this.d);
    const r = Math.hypot(d[0], d[1], d[2]);
    unit(d);
    scene.dir.set(d, i * 3);
    tangentAt(scene.way.subarray(i * 3, i * 3 + 3), d);
    this.high[i] = r - this.stand(d);
    this.peak[i] = Math.max(this.peak[i], this.high[i]);
    return r;
  }

  /** @param {number} i @param {number} dt */
  fly(i, dt) {
    const { scene, p, v } = this;
    const o = i * 3;
    let r = Math.hypot(p[o], p[o + 1], p[o + 2]);
    const g = this.pull * (scene.radius / r) ** 2;
    for (let k = 0; k < 3; k++) v[o + k] -= (p[o + k] / r) * g * dt;
    const rising = p[o] * v[o] + p[o + 1] * v[o + 1] + p[o + 2] * v[o + 2] > 0;
    // The beam's push carries it out through the air; on the way back the air holds it up.
    if (!rising) {
      const thick = scene.state.climate.air * Math.exp(-Math.max(0, this.high[i]) / TOSS.airHeight);
      const pace = Math.hypot(v[o], v[o + 1], v[o + 2]);
      const k = 1 / (1 + ((TOSS.gravity * thick) / TOSS.terminal ** 2) * pace * dt);
      for (let j = 0; j < 3; j++) v[o + j] *= k;
    }
    for (let k = 0; k < 3; k++) p[o + k] += v[o + k] * dt;
    r = this.place(i);
    if (this.high[i] > 0) return;
    const d = this.d;
    for (let k = 0; k < 3; k++) p[o + k] = d[k] * (r - this.high[i]);
    this.high[i] = 0;
    const down = -dot(v.subarray(o, o + 3), d);
    if (down <= 0) return;
    const dry = scene.isLand(d);
    const along = Math.hypot(v[o] + d[0] * down, v[o + 1] + d[1] * down, v[o + 2] + d[2] * down);
    const hit = Math.hypot(down, along * TOSS.scrapes);
    if (dry && hit <= TOSS.deadly && ((down > TOSS.bounces && !this.bounced[i]) || (along > TOSS.tumbles && this.bounced[i] < TOSS.tumblesMost))) {
      this.bounced[i]++;
      const up = Math.max(down * 0.35, along * 0.15);
      for (let k = 0; k < 3; k++) v[o + k] = (v[o + k] + d[k] * down) * TOSS.keeps + d[k] * up;
      scene.stage.events.push({ type: "thud", dir: [...d] });
      return;
    }
    this.arrive(i, hit);
  }

  // --- On the ground -----------------------------------------------------------------------------------

  /** An animal is down, whether it was let down or fell. @param {number} i @param {number} [down] how fast it hit */
  arrive(i, down = 0) {
    const { scene } = this;
    const { stage } = scene;
    const d = [scene.dir[i * 3], scene.dir[i * 3 + 1], scene.dir[i * 3 + 2]];
    const flew = this.plight[i] === PLIGHT.air && this.since[i] > TOSS.far;
    const dry = scene.isLand(d);
    const news = (/** @type {boolean} */ alive) => {
      if (flew) stage.events.push({ type: "came-down", name: /** @type {Species} */ (scene.species[i]).name, peak: this.peak[i], alive, dry });
    };
    scene.lift[i] = 0;
    if (dry && down > TOSS.deadly) {
      news(false);
      this.end(i, "fell");
    } else if (this.airless) this.enter(i, PLIGHT.swelling);
    else if (!dry && this.molten) this.end(i, "burnt");
    else if (!dry) {
      stage.events.push({ type: "splash", dir: d, hard: Math.min(1, down / TOSS.deadly) });
      news(true);
      this.enter(i, PLIGHT.water);
    } else {
      news(true);
      this.settle(i);
    }
  }

  /** Whether the seas here are of molten rock. */
  get molten() {
    const { stage, state } = this.scene;
    return stage.kelvinAt(state.star, state.world) > BOILS * 1.5;
  }

  /** It lives: one brought here joins its kind, and any other gets its breath back and walks home. @param {number} i */
  settle(i) {
    const { scene } = this;
    this.forget(i);
    scene.speed[i] = 0;
    scene.wait[i] = 1.2;
    if (scene.herd[i]) return;
    const o = i * 3;
    const species = /** @type {Species} */ (scene.species[i]);
    scene.herd[i] = scene.herdNear(species, [scene.dir[o], scene.dir[o + 1], scene.dir[o + 2]]);
    scene.stage.establish(species);
  }

  /** It dies. @param {number} i @param {Fate} how */
  end(i, how) {
    const { scene } = this;
    const { stage, state } = scene;
    const o = i * 3;
    const species = /** @type {Species} */ (scene.species[i]);
    stage.events.push({ type: "animal-lost", how, species, dir: [scene.dir[o], scene.dir[o + 1], scene.dir[o + 2]] });
    this.forget(i);
    // One from the hold was never of this world's own.
    if (!scene.herd[i]) {
      scene.alive[i] = 0;
      return;
    }
    scene.kill(i);
    lifted(stage, state.star, state.world);
  }

  /** @param {number} dt */
  tick(dt) {
    const { scene, plight, since } = this;
    const { airless } = this;
    for (let i = 0; i < scene.highWater; i++) {
      if (!scene.alive[i]) continue;
      if (!plight[i]) {
        if (airless && scene.lift[i] === 0 && scene.rng.chance(dt / TOSS.staggers)) this.enter(i, PLIGHT.swelling);
        continue;
      }
      since[i] += dt;
      if (plight[i] === PLIGHT.air) this.fly(i, dt);
      else if (plight[i] === PLIGHT.swelling) {
        if (since[i] >= TOSS.swells) this.end(i, "burst");
      } else if (since[i] >= TOSS.drowns) this.end(i, "drowned");
      else if (scene.isLand([scene.dir[i * 3], scene.dir[i * 3 + 1], scene.dir[i * 3 + 2]])) this.settle(i);
    }
  }

  /** The ship leaves: whatever is still on its way down is down, for better or worse. */
  letFall() {
    const { scene } = this;
    for (let i = 0; i < scene.highWater; i++) {
      if (!scene.alive[i] || (!this.plight[i] && !scene.lift[i])) continue;
      const o = i * 3;
      scene.lift[i] = scene.falling[i] = 0;
      if (this.airless) this.end(i, "burst");
      else if (!scene.isLand([scene.dir[o], scene.dir[o + 1], scene.dir[o + 2]])) this.end(i, "drowned");
      else this.settle(i);
    }
  }
}
