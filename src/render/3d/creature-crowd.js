// @ts-check
// A crowd of creatures drawn cheaply: each body as its own bones, fleshed as stretched balls, all in one instanced draw. It
// is the plain form for a creature far off (and, until light meshes of the authored parts exist, for all of them on the
// playtest page): the size, build, legs and colours are the creature's own, the detail is not. Legs swing from the hip in
// time with the ground covered. Reads the simulation and never changes it.
//
// Space: x east, y up, z south (the stage's chart has y north), metres.

import * as THREE from "three";
import { ANATOMY_LENGTH } from "../../core/anatomy/genes.js";
import { develop } from "../../core/stages/creature-agents.js";
import { SHOWS } from "../../core/stages/creature-company.js";
import { anatomyPalette } from "../palette.js";

/** @typedef {import("../../core/stages/creature-agents.js").CreatureStore} CreatureStore */

/** The dead drawn at most, and what they fade to as they are eaten. */
const DEAD = 96;
const IVORY = new THREE.Color(0xe6dabf);
/** Balls a body may use; the smallest bones are dropped past it. */
const MOST = 36;
/** And past this far from the camera, metres, only its biggest few. */
const PLAIN_FROM = 40;
const FEW = 14;

/**
 * @typedef {object} Plain a body's plain form
 * @property {Float32Array} place 16 numbers a ball, in the body's space
 * @property {Float32Array} colour 3 a ball
 * @property {Int8Array} leg which leg a ball belongs to, or -1
 * @property {Float32Array} hips 3 numbers a leg: where it turns
 * @property {Float32Array} phase radians, a leg
 * @property {number} n
 * @property {number} stride metres one leg swings through
 * @property {number} lowest height of the soles in the body's space
 * @property {number} thick half its trunk's width
 */

const X = new THREE.Vector3(1, 0, 0);
const [M0, M1] = [new THREE.Matrix4(), new THREE.Matrix4()];
const V = new THREE.Vector3();
const COL = new THREE.Color();

/** The body's space (x ahead, y left, z up) in the scene's (x ahead, y up, z right). @param {ArrayLike<number>} v */
const turned = (v) => new THREE.Vector3(v[0], v[2], -v[1]);

/**
 * @param {import("../../core/anatomy/genes.js").AnatomyGenes} genes
 * @returns {Plain}
 */
export function plainForm(genes) {
  const { anatomy } = develop(genes);
  const pal = anatomyPalette(anatomy.paint);
  const rgb = (/** @type {readonly number[]} */ c) => new THREE.Color().setHSL((((c[0] % 360) + 360) % 360) / 360, c[1], c[2], THREE.SRGBColorSpace);
  const [base, coat, belly] = [rgb(pal.base), rgb(pal.coat), rgb(pal.belly)];
  const white = rgb(pal.sclera);
  const dark = new THREE.Color(0x14120f);
  /** @type {{ m: THREE.Matrix4, c: THREE.Color, leg: number, size: number }[]} */
  const balls = [];
  /** @type {Map<number, number>} */
  const legOf = new Map();
  /** @type {number[]} */
  const hips = [];
  /** @type {number[]} */
  const phase = [];
  let stride = 0.1;
  let pair = 0;
  anatomy.parts.forEach((p, k) => {
    if (p.kind === "app" && p.tags.includes("foot") && p.joints.length) {
      legOf.set(k, phase.length);
      const h = turned(p.joints[0]);
      hips.push(h.x, h.y, h.z);
      // Legs go in diagonals: each pair against the last, each side against the other.
      phase.push((((p.slot + (p.side > 0 ? 1 : 0)) % 2) * Math.PI) + pair * 0.15);
      pair++;
      stride = Math.max(stride, Math.abs(p.joints[0][2] - p.joints[p.joints.length - 1][2]) * 1.1);
    }
    if (p.kind === "eye" && p.joints.length) {
      const at = turned(p.joints[p.joints.length - 1]);
      const r = Math.max(0.012, p.size);
      const out = turned(p.frame.normal).normalize();
      balls.push({ m: new THREE.Matrix4().makeScale(r, r, r).setPosition(at), c: white, leg: -1, size: 4 });
      balls.push({ m: new THREE.Matrix4().makeScale(r * 0.6, r * 0.6, r * 0.6).setPosition(at.addScaledVector(out, r * 0.55).add(new THREE.Vector3(r * 0.25, 0, 0))), c: dark, leg: -1, size: 4 });
    }
  });
  const q = new THREE.Quaternion();
  for (const b of anatomy.bones) {
    if (!(b.radius > 0)) continue;
    const from = turned(b.head);
    const to = turned(b.tail);
    const along = to.clone().sub(from);
    const length = along.length();
    if (length > 1e-6) q.setFromUnitVectors(X, along.divideScalar(length));
    else q.identity();
    const trunk = b.part < 0;
    // Overlapping balls read as one body; the limbs' are longer than their bones so the joints close up.
    const size = new THREE.Vector3(length * (trunk ? 0.75 : 0.56) + b.radius * 0.55, b.radius, b.radius);
    const c = trunk ? base.clone().lerp(coat, balls.length % 2 ? 0.45 : 0.1) : base.clone().lerp(belly, 0.18);
    balls.push({ m: new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), q, size), c, leg: trunk ? -1 : (legOf.get(b.part) ?? -1), size: trunk ? 5 + b.radius : b.radius * (length + b.radius) });
  }
  balls.sort((a, b) => b.size - a.size);
  const n = Math.min(MOST, balls.length);
  const place = new Float32Array(n * 16);
  const colour = new Float32Array(n * 3);
  const leg = new Int8Array(n);
  for (let k = 0; k < n; k++) {
    balls[k].m.toArray(place, k * 16);
    balls[k].c.toArray(colour, k * 3);
    leg[k] = balls[k].leg;
  }
  return { place, colour, leg, hips: Float32Array.from(hips), phase: Float32Array.from(phase), n, stride, lowest: anatomy.bounds.min[2], thick: anatomy.radius };
}

export class CreatureCrowd {
  /** @param {number} capacity */
  constructor(capacity) {
    this.capacity = capacity;
    const material = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), material, (capacity + DEAD) * MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((capacity + DEAD) * MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    /** Each slot's creature and its form, and how far it has walked. */
    this.ids = new Int32Array(capacity);
    this.shapes = new Int32Array(capacity);
    /** @type {(Plain | null)[]} */
    this.forms = new Array(capacity).fill(null);
    this.walked = new Float64Array(capacity);
    /** How deep the water is that one goes through, metres, by place and slot. A stage's to say. */
    this.depthAt = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ i) => (i < -9 ? x + y : 0);
    /** How many times life size they are drawn: see `CreatureCast.swell`. */
    this.swell = 1;
    /** How high one leaps, a share of its length, by slot. A stage's to say. */
    this.leapOf = (/** @type {number} */ i) => /** @type {number} */ (i < -9 ? 1 : 0);
    /** The slot each ball belongs to, for picking. */
    this.slots = new Int32Array((capacity + DEAD) * MOST);
    /** The forms of the dead, by id. @type {Map<number, Plain>} */
    this.dead = new Map();
  }

  /**
   * Draw the living, `mix` of the way from the last tick to this one.
   * @param {CreatureStore} A
   * @param {(x: number, y: number) => number} heightAt smooth ground height at a chart point
   * @param {number} half half the chart's size: the scene's origin is its centre
   * @param {number} mix 0..1
   * @param {THREE.Vector3} eye where it is seen from
   * @param {(i: number) => THREE.Color | null} [tint] a colour in place of a creature's own
   * @param {(id: number) => boolean} [skip] those drawn by something else
   * @param {import("../../core/stages/creature.js").CreatureStage["carcasses"] | null} [dead] the dead, who lie where they fell
   */
  update(A, heightAt, half, mix, eye, tint = () => null, skip = () => false, dead = null) {
    const out = this.mesh.instanceMatrix.array;
    const col = /** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).array;
    let n = 0;
    for (let i = 0; i < A.highWater; i++) {
      if (!A.alive[i] || skip(A.id[i])) continue;
      if (this.ids[i] !== A.id[i] || this.shapes[i] !== A.shape[i]) {
        this.ids[i] = A.id[i];
        this.shapes[i] = A.shape[i];
        this.forms[i] = plainForm(A.anatomyOf(i));
        this.walked[i] = A.id[i] * 0.37;
      }
      const f = /** @type {Plain} */ (this.forms[i]);
      const x = A.prevX[i] + (A.x[i] - A.prevX[i]) * mix;
      const y = A.prevY[i] + (A.y[i] - A.prevY[i]) * mix;
      const turn = A.heading[i] - A.prevHeading[i];
      const h = A.prevHeading[i] + (turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2))) * mix;
      // Puffed up, a body swells and sinks back.
      const life = A.size[i] * (A.shows[i] > 0 ? 1 + 0.35 * Math.sin(Math.min(1, A.shows[i] / SHOWS) * Math.PI) : 1);
      const s = life * this.swell;
      const lies = A.doing[i] === 6 && A.speed[i] < 0.05 ? 0.3 : 0;
      // In water up to its shoulders at the most: past that it swims.
      const up = heightAt(x, y) - Math.min(this.depthAt(x, y, i), (f.thick * 0.6 - f.lowest) * s) - f.lowest * s * (1 - lies) + this.leapOf(i) * A.length[i] * s;
      const c = Math.cos(h) * s;
      const sn = Math.sin(h) * s;
      const own = tint(i);
      const phase = this.walked[i] / (f.stride * life);
      const swing = Math.min(1, A.speed[i] / Math.max(0.05, A.walk[i])) * 0.5;
      const balls = Math.hypot(x - half - eye.x, up - eye.y, half - y - eye.z) > PLAIN_FROM ? Math.min(FEW, f.n) : f.n;
      for (let k = 0; k < balls; k++) {
        const a = k * 16;
        const o = n * 16;
        const leg = f.leg[k];
        const P = f.place;
        // A leg turns about its hip, fore and aft.
        let cs = 1;
        let ss = 0;
        let hx = 0;
        let hy = 0;
        if (leg >= 0) {
          const w = Math.sin(phase * 2 + f.phase[leg]) * swing;
          cs = Math.cos(w);
          ss = Math.sin(w);
          hx = f.hips[leg * 3];
          hy = f.hips[leg * 3 + 1];
        }
        for (let q = 0; q < 16; q += 4) {
          const point = q === 12 ? 1 : 0;
          let px = P[a + q] - hx * point;
          let py = P[a + q + 1] - hy * point;
          const pz = P[a + q + 2];
          const rx = px * cs - py * ss;
          py = px * ss + py * cs + hy * point;
          px = rx + hx * point;
          // Heading: chart east is x, chart north is -z.
          out[o + q] = px * c + pz * sn + (point ? x - half : 0);
          out[o + q + 1] = py * s + (point ? up : 0);
          out[o + q + 2] = -px * sn + pz * c + (point ? half - y : 0);
          out[o + q + 3] = point;
        }
        if (own) own.toArray(col, n * 3);
        else {
          col[n * 3] = f.colour[k * 3];
          col[n * 3 + 1] = f.colour[k * 3 + 1];
          col[n * 3 + 2] = f.colour[k * 3 + 2];
        }
        this.slots[n] = i;
        n++;
      }
    }
    if (dead) n = this.lay(dead, heightAt, half, mix, n, skip);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    /** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).needsUpdate = true;
  }

  /**
   * The dead on their sides, thinner and paler as they are eaten. Returns how many balls are drawn by then.
   * @param {import("../../core/stages/creature.js").CreatureStage["carcasses"]} C @param {(x: number, y: number) => number} heightAt
   * @param {number} half @param {number} mix @param {number} n @param {(id: number) => boolean} skip
   */
  lay(C, heightAt, half, mix, n, skip) {
    for (const id of this.dead.keys()) if (!C.id.includes(id)) this.dead.delete(id);
    for (let c = 0; c < C.capacity; c++) {
      const id = C.id[c];
      if (!id || skip(id)) continue;
      let f = this.dead.get(id);
      if (!f) this.dead.set(id, (f = plainForm(C.anatomies.subarray(c * ANATOMY_LENGTH, (c + 1) * ANATOMY_LENGTH))));
      const left = C.energy[c] / C.full[c];
      const s = C.size[c] * this.swell;
      const x = C.prevX[c] + (C.x[c] - C.prevX[c]) * mix;
      const y = C.prevY[c] + (C.y[c] - C.prevY[c]) * mix;
      const thin = 0.35 + 0.65 * left;
      M0.makeRotationY(C.heading[c]).multiply(M1.makeRotationX((id % 2 ? 1 : -1) * Math.PI * 0.47)).scale(V.setScalar(s));
      M0.setPosition(x - half, heightAt(x, y) + 0.8 * f.thick * s * thin, half - y);
      for (let k = 0; k < f.n; k++) {
        M1.fromArray(f.place, k * 16).scale(V.set(1, thin, thin)).premultiply(M0).toArray(this.mesh.instanceMatrix.array, n * 16);
        COL.fromArray(f.colour, k * 3).lerp(IVORY, 1 - left).toArray(/** @type {THREE.InstancedBufferAttribute} */ (this.mesh.instanceColor).array, n * 3);
        this.slots[n++] = -1;
      }
    }
    return n;
  }

  /** Count the ground covered in a tick, which the legs keep time with: longer legs take fewer steps. @param {CreatureStore} A */
  step(A) {
    for (let i = 0; i < A.highWater; i++) if (A.alive[i]) this.walked[i] += Math.hypot(A.x[i] - A.prevX[i], A.y[i] - A.prevY[i]) / this.swell;
  }

  dispose() {
    this.mesh.geometry.dispose();
    /** @type {THREE.Material} */ (this.mesh.material).dispose();
    this.mesh.dispose();
  }
}
