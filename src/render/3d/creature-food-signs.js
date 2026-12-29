// @ts-check
// Which plants close to a person's creature it can eat, shown when it is asked: a small light over each of the nearest, gone
// when its square is eaten down and back as it regrows. Meat eaters get the same over what lies dead, further off.
// Render-side: it reads the simulation and changes nothing.

import * as THREE from "three";
import { LIVES_ON, WORTH } from "../../core/stages/creature-senses.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */

/** How far off the lights show, metres, over plants and over the dead, and over how many plants at most. */
const RANGE = 9;
const SMELLED = 40;
const PLANTS = 14;
const MOST = 60;
/** Seconds between looks at what there is. */
const EVERY = 0.4;
const LEAF = new THREE.Color(0xd9ff6a);
const MEAT = new THREE.Color(0xff7a52);

export class CreatureFoodSigns {
  /**
   * @param {THREE.Object3D} parent
   * @param {CreatureStage} stage
   * @param {(x: number, y: number) => number} standAt height of the ground
   * @param {number} half
   */
  constructor(parent, stage, standAt, half) {
    this.stage = stage;
    this.standAt = standAt;
    this.half = half;
    /** Every plant with something to eat, by the square of food it is part of. @type {Map<number, { x: number, y: number, reach: number, tall: number, edible: number }[]>} */
    this.plants = new Map();
    const { ground, food } = stage;
    const p = [0, 0];
    for (const q of stage.flora.near(ground.site.dir, ground.radius)) {
      if (!(q.edible > 0)) continue;
      ground.chart.fromDir(q.x, q.y, q.z, p);
      if (!ground.isOpen(p[0], p[1])) continue;
      const c = food.cellAt(p[0], p[1]);
      const list = this.plants.get(c) ?? [];
      if (!list.length) this.plants.set(c, list);
      list.push({ x: p[0], y: p[1], reach: q.reach, tall: q.height, edible: q.edible });
    }
    for (const list of this.plants.values()) list.sort((a, b) => b.edible - a.edible);

    const g = new THREE.BufferGeometry();
    this.at = new THREE.BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colour = new THREE.BufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.at);
    g.setAttribute("tint", this.colour);
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uShow: { value: 0 }, uPixels: { value: 800 } },
      vertexShader: `
        attribute vec4 tint; varying vec4 vTint; uniform float uTime, uPixels;
        void main() {
          vTint = tint;
          vec3 p = position;
          float own = fract(sin(dot(position.xz, vec2(12.99, 78.23))) * 437.5) * 6.28;
          p.y += 0.05 * sin(uTime * 2.1 + own);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vTint.a *= 0.8 + 0.2 * sin(uTime * 2.7 + own * 2.0);
          // Drawn as if a little nearer, so a plant's own leaves do not hide it.
          gl_Position = projectionMatrix * v;
          vec4 near = projectionMatrix * vec4(v.xy, min(v.z + 1.2, -0.1), 1.0);
          gl_Position.z = near.z / near.w * gl_Position.w;
          gl_PointSize = clamp(0.26 * uPixels * projectionMatrix[1][1] * 0.5 / -v.z, 6.0, 24.0);
        }`,
      fragmentShader: `
        varying vec4 vTint; uniform float uShow;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float core = 1.0 - smoothstep(0.38, 0.46, r);
          // A dark rim, or it is lost against bright leaves.
          float rim = (1.0 - smoothstep(0.6, 0.95, r)) * 0.55;
          float a = max(core, rim) * vTint.a * uShow;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.02, 0.05, 0.01), mix(vTint.rgb, vec3(1.0), 0.25), core), a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    parent.add(this.points);
    this.wait = 0;
  }

  /** The plant in a square with most on it that a mouth reaches. @param {number} cell @param {number} reach */
  bestIn(cell, reach) {
    return this.plants.get(cell)?.find((q) => q.reach <= reach) ?? null;
  }

  /** The square of the nearest plant a creature can eat from where it stands, else of the grass under it, or -1. @param {number} i */
  within(i) {
    const { agents: A, food } = this.stage;
    if (A.plant[i] < LIVES_ON) return -1;
    const up = A.reach[i] * A.size[i];
    // The grass it stands on will do.
    const under = food.cellAt(A.x[i], A.y[i]);
    let best = food.leavesAt(under, up, A.digests[i]) >= WORTH && food.cap[2][under] > 0 ? under : -1;
    let near = Math.min(2.9, A.length[i] * A.size[i] * 0.6 + 1.1);
    for (const ox of [-3, 0, 3]) {
      for (const oy of [-3, 0, 3]) {
        const cell = food.cellAt(A.x[i] + ox, A.y[i] + oy);
        if (food.stockAt(cell, up, A.digests[i]) < WORTH) continue;
        for (const q of this.plants.get(cell) ?? []) {
          const d = Math.hypot(q.x - A.x[i], q.y - A.y[i]);
          if (d < near && q.reach <= up) [near, best] = [d, cell];
        }
      }
    }
    return best;
  }

  /**
   * @param {number} i the creature's slot, or -1
   * @param {number} want 1 while they are asked for, else 0
   * @param {number} dt seconds
   * @param {number} pixels height of the picture
   */
  update(i, want, dt, pixels) {
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uPixels.value = pixels;
    u.uShow.value += ((i < 0 ? 0 : want) - u.uShow.value) * (1 - Math.exp(-dt * 9));
    this.points.visible = u.uShow.value > 0.02;
    if ((this.wait -= dt) > 0 || i < 0) return;
    this.wait = EVERY;
    const { agents: A, food, carcasses: C } = this.stage;
    const [x, y] = [A.x[i], A.y[i]];
    let n = 0;
    const put = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ up, /** @type {THREE.Color} */ c, /** @type {number} */ d, reaches = RANGE) => {
      if (n >= MOST) return;
      this.at.setXYZ(n, px - this.half, this.standAt(px, py) + up, this.half - py);
      // They thin out with distance rather than end at a line.
      this.colour.setXYZW(n++, c.r, c.g, c.b, Math.min(1, (reaches - d) / 3));
    };
    if (A.meat[i] >= LIVES_ON) {
      for (let c = 0; c < C.capacity; c++) {
        const d = Math.hypot(C.x[c] - x, C.y[c] - y);
        if (C.energy[c] <= 0 || d >= SMELLED) continue;
        for (let k = 0; k < 3; k++) put(C.x[c] + Math.cos(k * 2.09) * C.length[c] * 0.45, C.y[c] + Math.sin(k * 2.09) * C.length[c] * 0.45, 0.3 + 0.12 * (k % 2) + C.length[c] * 0.25, MEAT, d, SMELLED);
      }
    }
    if (A.plant[i] >= LIVES_ON) {
      const reach = A.reach[i] * A.size[i];
      /** @type {{ q: { x: number, y: number, reach: number, tall: number }, d: number }[]} */
      const close = [];
      for (const [cell, list] of this.plants) {
        const [fx, fy] = [list[0].x - x, list[0].y - y];
        if (fx * fx + fy * fy > (RANGE + 9) ** 2 || food.stockAt(cell, reach, A.digests[i]) < WORTH) continue;
        for (const q of list) {
          const d = Math.hypot(q.x - x, q.y - y);
          if (d < RANGE && q.reach <= reach) close.push({ q, d });
        }
      }
      close.sort((a, b) => a.d - b.d).length = Math.min(close.length, PLANTS);
      for (const { q, d } of close) put(q.x, q.y, Math.min(q.tall * 0.75, Math.max(q.reach + 0.3, 0.9)) + 0.1, LEAF, d);
    }
    this.at.needsUpdate = this.colour.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
  }
}
