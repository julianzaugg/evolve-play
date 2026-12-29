// @ts-check
// The freighters of the trade routes: what they look like, the arc they follow between two stars, and both of a
// route's under way on the galaxy map. Reads the stage and never changes it.

import * as THREE from "three";
import { Builder } from "../../core/build/builder.js";
import { hueColour } from "../../core/build/finishes.js";
import { OWN_HUE } from "../../core/space/empires.js";
import { lanes } from "../../core/stages/space-map.js";
import { shipPart } from "../../core/space/ship-parts.js";
import { ShipFar } from "./ship-far.js";

/** @typedef {import("../../core/space/ship.js").ShipDesign} ShipDesign */
/** @typedef {import("../../core/space/galaxy.js").Galaxy} Galaxy */

/** How high the arc of a route stands over the middle of the way, a share of its length. */
const ARC = 0.13;
/** A freighter's size on the galaxy map, a share of the view's height. */
const SIZE = 0.04;
/** How far to the side of the arc one flies, a share of its distance from the eye. */
const LANE = 0.011;
/** From this far out they would be larger than the way they fly, light years. */
const SEEN_WITHIN = 900;

const UP = new THREE.Vector3(0, 1, 0);
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const before = new THREE.Vector3();
const at = new THREE.Vector3();
const way = new THREE.Vector3();
const light = new THREE.Vector3();
const after = new THREE.Vector3();

/** @type {Map<string, ShipDesign>} */
const made = new Map();

/** A people's freighter: a train of cargo pods behind a cab, in their colour. @param {number} owner @param {number} hue */
export function freighterOf(owner, hue) {
  const key = `${owner}-${Math.round(hue)}`;
  const hit = made.get(key);
  if (hit) return hit;
  const pods = hueColour(hue, 0.62, 0.52);
  const b = new Builder(shipPart);
  const spine = b.solid("barge", { size: [3.1, 0.46, 0.62] });
  for (const x of [-0.92, -0.16, 0.6]) b.solid("drum", { at: [x, 0.02, 0.5], size: [0.66, 0.6, 0.6], coat: { main: pods } });
  b.put("bridge", spine, { t: 0.86, angle: 90, size: 0.95 });
  b.put("greatbell", spine, { t: 0, size: 1.2 });
  b.put("aerial", spine, { t: 0.3, angle: 90, size: 0.8 });
  b.put("lamp", spine, { t: 0.97, angle: 90, size: 0.7 });
  /** @type {ShipDesign} */
  const d = { key: "freighter", name: "Freighter", note: "", pieces: b.pieces, paint: { main: 0xc9ccc4, second: pods, glow: 0xffc070, finish: "panels" } };
  made.set(key, d);
  return d;
}

/**
 * A place on the way between two stars.
 * @param {THREE.Vector3} out
 * @param {Galaxy} g
 * @param {number} a a star
 * @param {number} b
 * @param {number} t 0..1
 */
export function onRoute(out, g, a, b, t) {
  from.set(g.x[a], g.y[a], g.z[a]);
  to.set(g.x[b], g.y[b], g.z[b]);
  const rise = 4 * ARC * from.distanceTo(to) * t * (1 - t);
  out.copy(from).lerp(to, t);
  out.y += rise;
  return out;
}

export class Freighters {
  constructor() {
    /** Two ships for each route, by the two it is between, and how far along they are drawn. @type {Map<string, { ours: ShipFar, theirs: ShipFar, t: number }>} */
    this.pairs = new Map();
  }

  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera the galaxy's
   * @param {import("../../core/stages/space.js").SpaceStage} stage
   * @param {number} dist the scale of the view, light years
   * @param {number} dt
   */
  render(renderer, camera, stage, dist, dt) {
    const g = stage.galaxy;
    const all = lanes(stage);
    const keyOf = (/** @type {typeof all[0]} */ l) => `${l.low}-${l.high}`;
    for (const key of this.pairs.keys()) if (!all.some((l) => keyOf(l) === key)) this.pairs.delete(key);
    const shipOf = (/** @type {number} */ id) => new ShipFar(freighterOf(id, id ? (stage.empireOf(id)?.hue ?? 0) : OWN_HUE));
    for (const l of all) {
      const r = l.route;
      let pair = this.pairs.get(keyOf(l));
      if (!pair) this.pairs.set(keyOf(l), (pair = { ours: shipOf(l.low), theirs: shipOf(l.high), t: r.t }));
      if (!r.sailing) {
        pair.t = 0;
        continue;
      }
      // One stopped by raiders comes in over a moment, not at a stroke.
      pair.t += Math.min(Math.max(r.t - pair.t, 0), Math.max(dt * 0.6, dt / r.seconds));
      if (dist > SEEN_WITHIN) continue;
      // They change ends with every leg, so each comes back the way it went.
      const [there, back] = r.legs % 2 ? [pair.theirs, pair.ours] : [pair.ours, pair.theirs];
      this.put(renderer, camera, there, g, r.mine.star, r.theirs.star, pair.t, dt);
      this.put(renderer, camera, back, g, r.theirs.star, r.mine.star, pair.t, dt);
    }
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.PerspectiveCamera} camera @param {ShipFar} ship @param {Galaxy} g @param {number} a @param {number} b @param {number} t @param {number} dt */
  put(renderer, camera, ship, g, a, b, t, dt) {
    onRoute(at, g, a, b, t);
    way.copy(onRoute(before, g, a, b, Math.min(1, t + 0.01))).sub(onRoute(after, g, a, b, Math.max(0, t - 0.01)));
    // Each keeps to its right, so that they pass beside each other.
    at.addScaledVector(before.crossVectors(way, UP).normalize(), camera.position.distanceTo(at) * LANE);
    // It grows out of the star it leaves and into the one it reaches.
    const near = THREE.MathUtils.smoothstep(Math.min(t, 1 - t), 0, 0.05);
    if (near < 0.05) return;
    ship.render(renderer, camera, { position: at, towards: way, light: light.copy(at).add(before.set(0.3, 1, 0.5)), size: SIZE * near, push: 0.7, design: /** @type {ShipDesign} */ (ship.mesh.design), dt });
  }
}
