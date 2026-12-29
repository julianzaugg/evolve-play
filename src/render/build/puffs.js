// @ts-check
// Smoke, dust and spray: soft round puffs that rise, spread and fade, all in one draw; or, under water, bubbles.
// Render-side only.

import * as THREE from "three";
import { glowTexture } from "./piece-mesh.js";

const MOST = 700;

const SOFT = "float a = texture2D(uMap, gl_PointCoord).a * vTint.a; if (a < 0.004) discard; gl_FragColor = vec4(vTint.rgb, a);";
/** A skin of air: nothing in the middle, a bright rim, and the light caught high on one side. */
const BUBBLE = "vec2 q = gl_PointCoord * 2.0 - 1.0; float d = length(q); float w = fwidth(d); float rim = smoothstep(0.55, 0.9, d) * (1.0 - smoothstep(0.96 - w, 0.96, d)); float shine = 1.0 - smoothstep(0.1, 0.26, length(q - vec2(-0.34, -0.38))); float a = clamp(0.1 * step(d, 0.96) + 0.75 * rim + shine, 0.0, 1.0) * vTint.a; if (a < 0.01) discard; gl_FragColor = vec4(vTint.rgb + 0.35 * shine, a);";

export class Puffs {
  /** @param {{ bubbles?: boolean }} [o] */
  constructor({ bubbles = false } = {}) {
    this.position = new Float32Array(MOST * 3);
    this.colour = new Float32Array(MOST * 4);
    this.size = new Float32Array(MOST);
    /** Each puff's pace (3), age, life, size at first, growth and thickness. */
    this.state = new Float32Array(MOST * 8);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.position, 3));
    g.setAttribute("tint", new THREE.BufferAttribute(this.colour, 4));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1));
    this.scale = { value: 600 };
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: glowTexture() }, uScale: this.scale },
        vertexShader: "attribute vec4 tint; attribute float size; uniform float uScale; varying vec4 vTint; void main() { vTint = tint; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(500.0, size * uScale / max(0.1, -mv.z)); gl_Position = projectionMatrix * mv; }",
        fragmentShader: `uniform sampler2D uMap; varying vec4 vTint; void main() { ${bubbles ? BUBBLE : SOFT}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  /** @param {THREE.Vector3} at @param {[number, number, number]} pace units a second @param {{ life: number, size: number, grow: number, tint: [number, number, number], thick: number }} o */
  puff(at, pace, { life, size, grow, tint, thick }) {
    const k = this.next;
    this.next = (k + 1) % MOST;
    at.toArray(this.position, k * 3);
    this.state.set([...pace, 0, life, size, grow, thick], k * 8);
    this.colour.set([...tint, thick], k * 4);
  }

  /** @param {number} dt @param {THREE.PerspectiveCamera} camera @param {number} height of the canvas, real pixels */
  update(dt, camera, height) {
    this.scale.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const { state, position, colour, size } = this;
    for (let k = 0; k < MOST; k++) {
      const s = k * 8;
      if (!state[s + 4]) continue;
      state[s + 3] += dt;
      const u = state[s + 3] / state[s + 4];
      if (u >= 1) {
        state[s + 4] = size[k] = 0;
        continue;
      }
      const slow = Math.exp(-dt * 1.3);
      for (let i = 0; i < 3; i++) {
        position[k * 3 + i] += state[s + i] * dt;
        state[s + i] *= i === 1 ? 1 : slow;
      }
      size[k] = state[s + 5] + state[s + 6] * u;
      colour[k * 4 + 3] = state[s + 7] * (1 - u) ** 1.4 * Math.min(1, u * 10);
    }
    for (const a of ["position", "tint", "size"]) this.points.geometry.getAttribute(a).needsUpdate = true;
  }

  clear() {
    this.state.fill(0);
    this.size.fill(0);
  }
  dispose() {
    this.points.geometry.dispose();
    /** @type {THREE.Material} */ (this.points.material).dispose();
  }
}
