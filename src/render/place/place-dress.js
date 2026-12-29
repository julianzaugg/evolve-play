// @ts-check
// A place's streets furniture, yards and traffic on the ground (src/core/place/dressing.js): every kind of thing drawn
// once for as many as there are. It is told how high the ground is and moves nothing in the simulation. Render-side only.
//
// The plan is a chart, x east and y north; the scene has y up and z south.

import { Driven } from "../vehicle/driven.js";
import { townCarModel } from "./town-cars.js";
import * as THREE from "three";
import { roundTrip } from "../../core/place/dressing.js";
import { buildingMaterial } from "../building/building-mesh.js";
import { propModel } from "./props.js";

/** @typedef {import("../../core/place/dressing.js").Prop} Prop */
/** @typedef {import("../../core/place/streets.js").Point} Point */

/** Heights of a person a van goes in a second, and how many there are at most. */
const PACE = 1.9;
const VANS = 4;
/** Shortest street a van goes along, heights of a person. */
const DRIVES = 9;

const M = new THREE.Matrix4();
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const LEAN = new THREE.Vector3();
const TILT = new THREE.Quaternion();

const strokeMaterial = new THREE.MeshLambertMaterial({ color: 0xf1ead6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
/** Shared by every place, and never given back. */
const strokeShape = new THREE.PlaneGeometry(0.62, 0.13).rotateX(-Math.PI / 2);

/** @typedef {{ line: Point[], ends: number[], long: number, at: number }} Trip */

/** How long a vehicle is drawn, heights of a person. */
const LONG = 2.15;
/** Where one is on a round trip. @param {Trip} t @param {number} at metres along it @returns {[number, number]} */
function along(t, at) {
  let q = 1;
  while (q < t.ends.length - 1 && t.ends[q] < at) q++;
  const u = (at - t.ends[q - 1]) / Math.max(1e-6, t.ends[q] - t.ends[q - 1]);
  const [a, b] = [t.line[q - 1], t.line[q]];
  return [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u];
}

export class PlaceDress {
  /** @param {THREE.Object3D} scene @param {number} size how tall people stand, in the scene's measure @param {number} hue whose place it is @param {THREE.Material} [material] */
  constructor(scene, size, hue, material = buildingMaterial) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.size = size;
    this.hue = hue;
    this.material = material;
    /** @type {Map<string, THREE.InstancedMesh>} */
    this.meshes = new Map();
    /** @type {Map<string, Prop[]>} */
    this.props = new Map();
    /** @type {{ x: number, y: number, way: number }[]} */
    this.strokes = [];
    /** @type {Trip[]} */
    this.trips = [];
    /** Its vehicles, those parked first. @type {Driven[]} */
    this.cars = [];
    /** Which age's they are. */
    this.age = 4;
    this.stale = true;
  }

  /** @param {string} kind @param {number} n */
  mesh(kind, n) {
    let o = this.meshes.get(kind);
    if (o && o.instanceMatrix.count >= n) return o;
    if (o) {
      o.removeFromParent();
      o.dispose();
    }
    const flat = kind === "stroke";
    o = new THREE.InstancedMesh(flat ? strokeShape : propModel(kind, this.hue), flat ? strokeMaterial : this.material, Math.ceil(n * 1.3) + 2);
    o.frustumCulled = false;
    o.receiveShadow = true;
    o.castShadow = !flat;
    this.meshes.set(kind, o);
    this.group.add(o);
    return o;
  }

  /**
   * @param {readonly Prop[]} props @param {readonly { x: number, y: number, way: number }[]} strokes
   * @param {readonly { line: readonly Point[], wide: number, main: boolean }[]} roads those that vans go along
   */
  set(props, strokes, roads) {
    this.props.clear();
    for (const p of props) {
      const all = this.props.get(p.kind);
      if (all) all.push(p);
      else this.props.set(p.kind, [p]);
    }
    this.strokes = [...strokes];
    const was = this.trips.map((t) => t.at);
    this.trips = roads
      .map((r) => ({ r, long: r.line.reduce((n, p, k) => (k ? n + Math.hypot(p.x - r.line[k - 1].x, p.y - r.line[k - 1].y) : 0), 0) }))
      .filter(({ long }) => long > DRIVES * this.size)
      .sort((a, b) => b.long - a.long)
      .slice(0, VANS)
      .map(({ r }, k) => {
        const line = roundTrip(r.line, r.wide * 0.36);
        const ends = [0];
        for (let q = 1; q < line.length; q++) ends.push(ends[q - 1] + Math.hypot(line[q].x - line[q - 1].x, line[q].y - line[q - 1].y));
        const long = ends[ends.length - 1];
        return { line, ends, long, at: (was[k] ?? long * 0.31 * (k + 1)) % long };
      });
    for (const [kind, o] of this.meshes) o.visible = kind === "stroke" ? strokes.length > 0 : this.props.has(kind);
    this.stale = true;
  }

  /**
   * @param {number} dt seconds @param {(x: number, y: number) => number} high how high the ground is in the scene
   * @param {{ x: number, y: number }} zero the place on the chart that is the scene's x and z of 0
   * @param {number} grown how many times their own size buildings are drawn @param {boolean} moved whether the ground has shifted under the scene
   */
  update(dt, high, zero, grown, moved) {
    const { size } = this;
    if (this.stale || moved) {
      this.stale = false;
      for (const [kind, all] of this.props) {
        if (kind === "van") continue;
        const o = this.mesh(kind, all.length);
        all.forEach((p, k) => {
          // What belongs to a building moves out with its walls.
          const [x, y] = [p.ox + (p.x - p.ox) * grown, p.oy + (p.y - p.oy) * grown];
          o.setMatrixAt(k, M.compose(P.set(x - zero.x, high(x, y), zero.y - y), Q.setFromAxisAngle(UP, p.turn), S.setScalar(size * p.size * grown)));
        });
        o.count = all.length;
        o.instanceMatrix.needsUpdate = true;
      }
      if (this.strokes.length) {
        const o = this.mesh("stroke", this.strokes.length);
        this.strokes.forEach((p, k) => this.lay(o, k, p.x, p.y, p.way, size, high, zero, 0.035 * size));
        o.count = this.strokes.length;
        o.instanceMatrix.needsUpdate = true;
      }
    }
    this.drive(dt, high, zero, grown);
  }

  /** The people's own vehicles: those parked beside a building, and those that go up and down the streets. @param {number} dt @param {(x: number, y: number) => number} high @param {{ x: number, y: number }} zero @param {number} grown */
  drive(dt, high, zero, grown) {
    const { size } = this;
    const parked = this.props.get("van") ?? [];
    const n = parked.length + this.trips.length;
    while (this.cars.length > n) this.cars.pop()?.dispose();
    for (let k = 0; k < n; k++) {
      const m = townCarModel(this.hue, this.age, k);
      if (this.cars[k]?.model === m) continue;
      this.cars[k]?.dispose();
      this.cars[k] = new Driven(this.group, m);
    }
    parked.forEach((p, k) => {
      const [x, y] = [p.ox + (p.x - p.ox) * grown, p.oy + (p.y - p.oy) * grown];
      this.park(this.cars[k], x, y, p.turn + Math.PI / 2, LONG * size * grown, high, zero);
    });
    this.trips.forEach((t, k) => {
      const way = dt * PACE * size;
      t.at = (t.at + way) % t.long;
      const [x, y] = along(t, t.at);
      // Looked at a little ahead, so that it turns and does not jump round.
      const [tx, ty] = along(t, (t.at + size * 0.7) % t.long);
      const car = this.cars[parked.length + k];
      this.park(car, x, y, Math.atan2(ty - y, tx - x), LONG * size * 0.9, high, zero);
      car.step(dt, way, LONG * size * 0.9, true);
    });
  }

  /** @param {Driven} car @param {number} x @param {number} y @param {number} way @param {number} long @param {(x: number, y: number) => number} high @param {{ x: number, y: number }} zero */
  park(car, x, y, way, long, high, zero) {
    const r = this.size * 0.5;
    LEAN.set(high(x - r, y) - high(x + r, y), 2 * r, high(x, y + r) - high(x, y - r)).normalize();
    car.group.quaternion.setFromUnitVectors(UP, LEAN).multiply(Q.setFromAxisAngle(UP, way));
    car.group.position.set(x - zero.x, high(x, y) + 0.012, zero.y - y);
    car.group.scale.setScalar(long);
  }

  /** Put something flat on the ground as it lies. @param {THREE.InstancedMesh} o @param {number} k @param {number} x @param {number} y @param {number} way @param {number} scale @param {(x: number, y: number) => number} high @param {{ x: number, y: number }} zero @param {number} up */
  lay(o, k, x, y, way, scale, high, zero, up) {
    const r = this.size * 0.5;
    LEAN.set(high(x - r, y) - high(x + r, y), 2 * r, high(x, y + r) - high(x, y - r)).normalize();
    TILT.setFromUnitVectors(UP, LEAN).multiply(Q.setFromAxisAngle(UP, way));
    o.setMatrixAt(k, M.compose(P.set(x - zero.x, high(x, y) + up, zero.y - y), TILT, S.setScalar(scale)));
  }

  dispose() {
    for (const c of this.cars) c.dispose();
    this.group.removeFromParent();
    for (const o of this.meshes.values()) o.dispose();
    this.meshes.clear();
  }
}
