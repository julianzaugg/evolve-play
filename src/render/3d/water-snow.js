// @ts-check
// What hangs suspended in the Cell stage's water and makes it read as water: tiny bubbles seen as rings, bright specks, and
// soft motes out of focus, thick in some places and nearly absent in others, as in Spore's cell stage (the playthrough at
// 7:00 and 10:10; the user, 2026-12-28: the water still did not look like the video's). They hang at every depth and slide
// past each other as the view moves; each depth goes with its own current, and a swimmer's wake draws them after it.
// Drawn only. They fill a patch of water of a fixed size, repeated over the view, so zooming only brings them nearer.

import * as THREE from "three";
import { hash01 } from "../procedural.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */

const TAU = Math.PI * 2;
/** The sorts of thing, how many of each to a patch, and their radii, over the step's home view. */
const RING = 0;
const MOTE = 1;
const SPECK = 2;
const SORTS = Object.freeze([
  { kind: RING, count: 900, size: [0.0042, 0.0098], deep: [0.35, 1] },
  { kind: MOTE, count: 120, size: [0.011, 0.042], deep: [0, 1] },
  { kind: SPECK, count: 600, size: [0.0014, 0.0034], deep: [0.1, 1] },
]);
const TOTAL = SORTS.reduce((n, s) => n + s.count, 0);
/** The patch over the home view, and that view's shape. */
const ROOM = 1.25;
const HOME_SHAPE = 1.6;
/** They go in this many sheets, each with the current so much deeper (`depth.js`) than the last. */
const SHEETS = 4;
const SHEET_DEPTH = 0.2;
/** Seconds of a wake's motion that shift one near the lens, and the furthest it is shifted, over the home view. */
const WAKE_PULL = 0.5;
const WAKE_MOST = 0.045;

/** One thing of the patch, worked out once. */
const THINGS = Object.freeze(
  SORTS.flatMap((sort, s) =>
    Array.from({ length: sort.count }, (_, k) => {
      const q = (s + 1) * 1000 + k;
      const deep = sort.deep[0] + (sort.deep[1] - sort.deep[0]) * hash01(q, 81);
      return { kind: sort.kind, u: hash01(q, 82), v: hash01(q, 84), deep, wander: hash01(q, 83) - 0.5, size: sort.size[0] + (sort.size[1] - sort.size[0]) * hash01(q, 85) ** 1.7, gate: hash01(q, 86), seed: hash01(q, 87) * 10 };
    }),
  ),
);

/**
 * How thick the snow is at a point of the pool, 0 to 1: plumes a good part of a view across, winding, and open water
 * between them. In whole waves round the pool, so it wraps.
 * @param {number} x
 * @param {number} y
 * @param {number} W
 * @param {number} H
 * @param {number} home
 * @param {number} time
 */
export function plume(x, y, W, H, home, time) {
  const a = (Math.max(1, Math.round(W / (home * 1.5))) * TAU) / W;
  const b = (Math.max(1, Math.round(H / (home * 1.3))) * TAU) / H;
  const bend = 1.3 * Math.sin(y * b + time * 0.03) + 0.7 * Math.sin(x * a * 2 - time * 0.02 + 2);
  const v = 0.5 + 0.28 * Math.sin(x * a + bend) + 0.22 * Math.sin(y * b * 2 + 1.4 * Math.sin(x * a + 1) + time * 0.025);
  const t = Math.max(0, Math.min(1, (v - 0.46) / 0.4));
  return t * t * (3 - 2 * t);
}

function snowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uPale: { value: new THREE.Color() }, uSoft: { value: new THREE.Color() } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aAt;
      attribute vec4 aLook;
      varying vec2 vUv;
      varying vec4 vLook;
      void main() {
        vUv = position.xy;
        vLook = aLook;
        gl_Position = projectionMatrix * viewMatrix * vec4(aAt.x + position.x * aAt.w, aAt.y, aAt.z + position.y * aAt.w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uPale, uSoft;
      varying vec2 vUv;
      varying vec4 vLook;
      void main() {
        float r = length(vUv);
        float px = fwidth(r);
        vec3 c = uPale;
        float a;
        if (vLook.x < 0.5) {
          // A tiny bubble: its rim, a little brighter on one side, and barely anything within.
          float turn = atan(vUv.y, vUv.x);
          float wide = max(0.13, px * 0.8);
          float rim = smoothstep(wide * 1.5, wide * 0.3, abs(r - 0.74));
          a = rim * (0.6 + 0.4 * sin(turn + vLook.z * 3.0)) + 0.1 * smoothstep(0.74, 0.5, r);
        } else if (vLook.x < 1.5) {
          // A mote far out of focus: a soft disc.
          a = smoothstep(1.0, 0.15, r);
          c = uSoft;
        } else {
          a = smoothstep(1.0, 0.2, r);
        }
        gl_FragColor = vec4(c, a * vLook.y);
      }`,
  });
}

export class WaterSnow {
  /** @param {THREE.Group} group */
  constructor(group) {
    this.material = snowMaterial();
    /** @type {{ geometry: THREE.InstancedBufferGeometry, mesh: THREE.Mesh, at: THREE.InstancedBufferAttribute, look: THREE.InstancedBufferAttribute }[]} */
    this.sheets = [];
    /** Under the cells and over them. */
    for (const order of [-1, 4]) {
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      geometry.setIndex([0, 2, 1, 0, 3, 2]);
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      group.add(mesh);
      this.sheets.push({ geometry, mesh, at: new THREE.InstancedBufferAttribute(new Float32Array(0), 4), look: new THREE.InstancedBufferAttribute(new Float32Array(0), 4) });
      this.grow(this.sheets.length - 1, TOTAL * 2);
    }
    this.count = [0, 0];
    /** How far each sheet has been carried, x and y. */
    this.carried = new Float64Array(SHEETS * 2);
    this.flow = new Float64Array(2);
  }

  /** @param {number} s @param {number} most */
  grow(s, most) {
    const sheet = this.sheets[s];
    for (const key of /** @type {const} */ (["at", "look"])) {
      const next = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
      /** @type {Float32Array} */ (next.array).set(/** @type {Float32Array} */ (sheet[key].array));
      sheet[key] = next;
      sheet.geometry.setAttribute(key === "at" ? "aAt" : "aLook", next);
    }
  }

  /**
   * Go on with the currents.
   * @param {import("../../core/stages/cell.js").CellStage} s
   * @param {Camera} camera
   * @param {number} dt
   */
  carry(s, camera, dt) {
    for (let k = 0; k < SHEETS; k++) {
      s.currentAt(camera.x, camera.y, this.flow, Math.min(1, s.water.z + k * SHEET_DEPTH));
      this.carried[k * 2] += this.flow[0] * dt;
      this.carried[k * 2 + 1] += this.flow[1] * dt;
    }
  }

  begin() {
    this.count[0] = this.count[1] = 0;
  }

  /**
   * Lay out one step's snow over the view.
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} halfW half the view, world units
   * @param {number} halfH
   * @param {number} home the step's home view, world units top to bottom
   * @param {number} size a share of their full size, 0..1
   */
  hang(view, camera, halfW, halfH, home, size) {
    const s = view.stage;
    const { width: W, height: H, time } = s;
    const roomX = home * HOME_SHAPE * ROOM;
    const roomY = home * ROOM;
    // How fast one slides past, fitted so that it is where it was when the view comes round the pool.
    const slide = (/** @type {number} */ past, /** @type {number} */ room, /** @type {number} */ pool) => Math.max(1, Math.round((past * pool) / room)) / pool;
    const v = this.flow;
    for (const d of THINGS) {
      const past = 0.55 + 0.6 * d.deep;
      const sheet = Math.min(SHEETS - 1, Math.floor((1 - d.deep) * SHEETS));
      const u = d.u + (1.2 * d.wander * (home / 120) * time + this.carried[sheet * 2]) / roomX - camera.x * slide(past, roomX, W);
      const w = d.v + (-0.25 * (0.3 + d.deep) * (home / 120) * time + this.carried[sheet * 2 + 1]) / roomY - camera.y * slide(past, roomY, H);
      const r = home * size * d.size;
      const x0 = (u - Math.floor(u)) * roomX;
      const y0 = (w - Math.floor(w)) * roomY;
      for (let i = Math.ceil((-halfW - r - x0) / roomX); x0 + i * roomX <= halfW + r; i++) {
        for (let j = Math.ceil((-halfH - r - y0) / roomY); y0 + j * roomY <= halfH + r; j++) {
          let x = camera.x + x0 + i * roomX;
          let y = camera.y + y0 + j * roomY;
          // Where the water is thick with it all of it shows; in the open only a few.
          const thick = plume(x, y, W, H, home, time);
          const show = Math.max(0, Math.min(1, (0.07 + 0.98 * thick - d.gate) * 5));
          if (show <= 0.02) continue;
          view.water.sample(x, y, v);
          const pull = WAKE_PULL * d.deep;
          const far = Math.min(1, (home * WAKE_MOST) / Math.max(1e-6, Math.hypot(v[0], v[1]) * pull)) * pull;
          x += v[0] * far;
          y += v[1] * far;
          const over = d.deep > 0.8 && d.kind !== MOTE ? 1 : 0;
          const n = this.count[over]++;
          if (n >= this.sheets[over].at.count) this.grow(over, this.sheets[over].at.count * 2);
          const to = this.sheets[over];
          to.at.setXYZW(n, x, over ? r * 4 : -4 - r, y, r);
          to.look.setXYZW(n, d.kind, show * (d.kind === MOTE ? 0.3 + 0.3 * d.seed / 10 : d.kind === SPECK ? 0.35 + 0.4 * d.deep : 0.5 + 0.5 * d.deep), d.seed, 0);
        }
      }
    }
  }

  /** @param {readonly number[]} light the water's own light, 0..255 */
  end(light) {
    // Laid down as they are to look (the material leaves its colours unconverted).
    const u = this.material.uniforms;
    u.uPale.value.setRGB(...pale(light, [226, 236, 255], 0.72));
    u.uSoft.value.setRGB(...pale(light, [158, 160, 236], 0.62));
    this.sheets.forEach((sheet, s) => {
      sheet.geometry.instanceCount = this.count[s];
      sheet.at.needsUpdate = sheet.look.needsUpdate = true;
    });
  }

  dispose() {
    for (const s of this.sheets) s.geometry.dispose();
    this.material.dispose();
  }
}

/** @param {readonly number[]} a @param {readonly number[]} b @param {number} t @returns {[number, number, number]} 0..1 */
function pale(a, b, t) {
  return /** @type {[number, number, number]} */ ([0, 1, 2].map((c) => (a[c] + (b[c] - a[c]) * t) / 255));
}
