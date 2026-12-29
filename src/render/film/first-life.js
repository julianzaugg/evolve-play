// @ts-check
// Life begins: in dark water with one light above it, a dim cell parts, and its daughters part, each time sooner, until
// they fill the view. They are plain: a skin, something thicker within, and grains; no nucleus, as the first had none.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { NOISE, screenPass } from "./film-noise.js";
import { ease } from "./voyage.js";

const MOST = 40;
/** When each parting ends, seconds into the scene. */
export const PARTINGS = Object.freeze([2.3, 3.7, 4.7, 5.5, 6.2]);
export const LIFE_SECONDS = 8;
/** Seconds a cell takes to draw itself in two. */
const TAKES = 1.7;
const TICK = 1 / 60;

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uZoom;
  uniform float uIn;
  uniform int uCount;
  uniform vec4 uCells[${MOST}];
  uniform vec4 uMore[${MOST}];
  ${NOISE}
  float joined(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
  void main() {
    vec2 screen = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
    vec2 lamp = vec2(0.75, 1.55);
    float s = length(screen - lamp);
    vec3 c = mix(vec3(0.0015, 0.005, 0.012), vec3(0.012, 0.034, 0.060), exp(-s * 0.9));
    float turn = atan(screen.y - lamp.y, screen.x - lamp.x);
    float beam = noise(vec3(turn * 9.0, uTime * 0.10, 2.0)) * 0.65 + noise(vec3(turn * 21.0, uTime * 0.17, 6.0)) * 0.35;
    c += vec3(1.0, 0.45, 0.15) * (0.16 * exp(-s * 1.7) + 0.16 * pow(beam, 3.0) * exp(-s * 0.9));
    c *= 0.7 + 0.6 * fbm(vec3(screen * 1.3, 4.0 + uTime * 0.05));
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= uCount) break;
      vec4 q = uCells[i];
      vec4 more = uMore[i];
      vec2 v = screen * uZoom - q.xy;
      float r = q.z;
      if (length(v) > r * 2.4 + 0.2) continue;
      float blur = (0.012 + abs(q.w) * 0.09) * uZoom;
      float seed = more.z + more.w;
      // Drawn out along its own way, and nipped in the middle, till it is two.
      vec2 way = vec2(cos(more.x), sin(more.x));
      vec2 w = vec2(dot(v, way), dot(v, vec2(-way.y, way.x)));
      float apart = more.y * r * 0.80;
      float small = r * (1.0 - 0.2 * more.y);
      float wob = 0.03 * r * (noise(vec3(normalize(v + 1e-4) * 1.6, seed + uTime * 0.35)) - 0.5);
      float d = joined(length(w - vec2(apart, 0.0)) - small, length(w + vec2(apart, 0.0)) - small, 0.24 * r * (1.0 - 0.8 * more.y)) + wob;
      vec2 near = w.x > 0.0 ? w - vec2(apart, 0.0) : w + vec2(apart, 0.0);
      near = near.x * way + near.y * vec2(-way.y, way.x);
      vec2 u = mix(v, near, smoothstep(0.2, 0.8, more.y)) / small;
      float in01 = 1.0 - smoothstep(-blur, blur * 0.6, d);
      if (in01 <= 0.0) continue;
      float edge = clamp(1.0 + d / small, 0.0, 1.0);
      vec2 light = normalize(lamp * uZoom - q.xy);
      float faces = clamp(0.5 + 0.5 * dot(normalize(u + 1e-4), light), 0.0, 1.0);
      float milk = fbm(vec3(u * 2.2 + seed, uTime * 0.12));
      float grains = smoothstep(0.52, 0.80, fbm(vec3(u * 5.0 + 1.5 * milk + seed, 7.0 + uTime * 0.10)));
      vec3 body = c * (0.55 + 0.25 * milk) + vec3(0.010, 0.026, 0.042) * (0.4 + milk);
      // Light goes through it and gathers on the far side, and catches the skin on the near one.
      body += vec3(1.0, 0.44, 0.15) * (pow(edge, 7.0) * pow(faces, 2.5) * 0.75 + (1.0 - edge * 0.5) * pow(1.0 - faces, 2.0) * 0.10 * (0.5 + milk));
      body += vec3(0.16, 0.34, 0.52) * pow(edge, 5.0) * (1.0 - faces) * 0.16;
      body += vec3(1.0, 0.60, 0.30) * grains * 0.15 * (1.0 - edge) * (1.0 - abs(q.w));
      body *= 1.0 - 0.45 * (1.0 - smoothstep(0.05, 0.42, length(u + vec2(0.08, -0.05)) + 0.25 * (milk - 0.5)));
      c = mix(c, body, in01 * (0.96 - 0.35 * abs(q.w)));
    }
    gl_FragColor = vec4(c * uIn, 1.0);
  }
`;

/** @typedef {{ x: number, y: number, r: number, full: number, far: number, seed: number, angle: number, split: number, own: number, drift: number }} Cell `own` how its insides come to differ, `far` how far behind the plane in focus, `split` 0..1 how far it has parted */

export class FirstLife {
  constructor() {
    this.cells = Array.from({ length: MOST }, () => new THREE.Vector4());
    this.more = Array.from({ length: MOST }, () => new THREE.Vector4());
    const pass = screenPass(FRAGMENT, { uTime: { value: 0 }, uAspect: { value: 1 }, uZoom: { value: 1 }, uIn: { value: 0 }, uCount: { value: 0 }, uCells: { value: this.cells }, uMore: { value: this.more } }, { transparent: false });
    this.material = pass.material;
    this.mesh = pass.mesh;
    this.scene = new THREE.Scene();
    this.scene.add(pass.mesh);
    this.camera = new THREE.Camera();
    this.reset();
  }

  reset() {
    this.rng = new Rng("evolve-first-life");
    this.clock = 0;
    this.zoom = 1;
    /** @type {Cell[]} */
    this.live = [{ x: -0.05, y: -0.05, r: 0.34, full: 0.36, far: 0, seed: 1.3, angle: -0.5, split: 0, own: 0, drift: 0.1 }];
    this.parted = 0;
  }

  /** A step of the scene's own time: cells grow, part and press on each other. */
  tick() {
    this.clock += TICK;
    const s = this.clock;
    const next = PARTINGS[this.parted];
    const wait = Math.min(TAKES, this.parted ? (next - PARTINGS[this.parted - 1]) * 0.95 : TAKES);
    for (const c of this.live) {
      c.r += (c.full - c.r) * TICK * 2.2;
      c.own += c.drift * TICK;
      if (next !== undefined) c.split = ease(next - wait, next, s);
    }
    if (next !== undefined && s >= next) this.part();
    for (let i = 0; i < this.live.length; i++) {
      const a = this.live[i];
      for (let j = i + 1; j < this.live.length; j++) {
        const b = this.live[j];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const d = Math.hypot(dx, dy) || 1e-3;
        // Those at other depths pass over each other.
        const over = (a.r * (1 + 0.6 * a.split) + b.r * (1 + 0.6 * b.split)) * (0.98 - 0.5 * Math.min(1, Math.abs(a.far - b.far))) - d;
        if (over <= 0) continue;
        const push = (over * TICK * 1.6) / d;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
    this.zoom = 1 + 0.85 * ease(1.8, 7.6, s);
  }

  part() {
    /** @type {Cell[]} */
    const next = [];
    for (const c of this.live) {
      if (next.length + (this.live.length - this.live.indexOf(c)) >= MOST) {
        next.push({ ...c, split: 0 });
        continue;
      }
      // Each half is where the drawing of it had come to: nothing jumps.
      const [x, y] = [Math.cos(c.angle) * c.r * 0.8, Math.sin(c.angle) * c.r * 0.8];
      for (const way of [1, -1]) {
        const far = Math.max(-0.5, Math.min(1, c.far + this.rng.range(-0.16, 0.26)));
        next.push({ x: c.x + x * way, y: c.y + y * way, r: c.r * 0.8, full: 0.34 * this.rng.range(0.85, 1.08) * (1 - 0.25 * far), far: this.parted > 0 ? far : c.far, seed: c.seed, angle: c.angle + Math.PI / 2 + this.rng.range(-0.7, 0.7), split: 0, own: c.own, drift: this.rng.range(-0.9, 0.9) });
      }
    }
    this.live = next;
    this.parted++;
  }

  /**
   * @param {THREE.WebGLRenderer} renderer @param {THREE.WebGLRenderTarget} to
   * @param {number} s seconds from the scene's start
   */
  render(renderer, to, s) {
    if (s + 0.001 < this.clock) this.reset();
    while (this.clock + TICK <= s) this.tick();
    const u = this.material.uniforms;
    const aspect = to.width / to.height;
    u.uTime.value = s;
    u.uAspect.value = aspect;
    u.uZoom.value = this.zoom * Math.max(1, 1.15 / aspect);
    u.uIn.value = ease(0, 1.8, s);
    u.uCount.value = this.live.length;
    // The farthest first.
    [...this.live].sort((a, b) => b.far - a.far).forEach((c, i) => {
      this.cells[i].set(c.x, c.y, c.r, c.far);
      this.more[i].set(c.angle, c.split, c.seed, c.own);
    });
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
