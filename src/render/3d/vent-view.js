// @ts-check
// The pool's hydrothermal vents, seen from above: chimneys of mineral crust rising out of the depths, their
// lips just under the play plane where the heat is felt, their flanks sinking away into the water's haze. They are
// part of the depths (`DepthStack`), so they are soft and take the water's colour, as everything under the play
// plane does. There is no glow: a vent gives off heat, not light. What wells out of them is drawn by
// vent-bubbles.js. Render-only: it reads the stage's terrain and never writes it.

import * as THREE from "three";
import { VENT_CORE } from "../../core/stages/terrain.js";
import { wrapDelta } from "../../core/spatial.js";
import { hash01 } from "../procedural.js";
import { LIGHT } from "./ground-view.js";

/** @typedef {import("../../core/stages/terrain.js").Terrain} Terrain */

/** Points round a chimney. */
const AROUND = 64;
/** How far down a chimney's flanks go before the water hides them, in heights of the camera over the play plane. */
const VENT_HEIGHT = 0.3;
/** How much of the water's haze lies over a chimney's lip, and over its throat and foot. */
const VENT_HAZE = [0.14, 0.4];
/**
 * A chimney's profile from the bottom of its throat, over the lip and down to its foot: how far out (1 is the edge
 * of the vent's scalding core), how high (0 the lip, -1 the foot), and how pale the crust is there.
 * @type {readonly (readonly [number, number, number])[]}
 */
const PROFILE = Object.freeze(/** @type {[number, number, number][]} */ ([
  [0, -0.75, 0.3],
  [0.35, -0.62, 0.32],
  [0.58, -0.36, 0.42],
  [0.76, -0.14, 0.62],
  [0.9, -0.03, 0.9],
  [1.02, 0, 1.1],
  [1.16, -0.04, 1.02],
  [1.4, -0.15, 0.88],
  [1.75, -0.32, 0.78],
  [2.25, -0.56, 0.7],
  [2.9, -0.8, 0.64],
  [3.7, -1, 0.6],
]));

/**
 * One vent's chimney, in its own outline (`Terrain.ventShape`), lumpy with crust. World units across; its height is 1.
 * @param {Terrain} T
 * @param {number} v
 */
export function ventGeometry(T, v) {
  const at = [];
  const pale = [];
  const index = [];
  // A few broad lumps and gullies down the flanks, of the vent's own.
  const lump = (/** @type {number} */ a, /** @type {number} */ t) => {
    let m = 0;
    for (let k = 0; k < 4; k++) m += Math.sin(a * (3 + k * 2) + hash01(v * 13 + k, 21) * 6.28 + t * (1.5 + k)) / (2 + k);
    return m;
  };
  for (let i = 0; i < PROFILE.length; i++) {
    const [out, up, light] = PROFILE[i];
    const t = i / (PROFILE.length - 1);
    for (let k = 0; k <= AROUND; k++) {
      const a = ((k % AROUND) / AROUND) * Math.PI * 2;
      const m = lump(a, t * 3);
      // The lip keeps to the core's edge, which burns; the flanks wander more the lower they are.
      const r = out * VENT_CORE * T.ventShape(v, a) * (1 + m * (0.03 + 0.1 * Math.max(0, out - 1)));
      at.push(Math.cos(a) * r, up + m * 0.035, Math.sin(a) * r);
      pale.push(light * (1 + 0.16 * lump(a + 1.7, t * 5)));
    }
  }
  const row = AROUND + 1;
  for (let i = 0; i < PROFILE.length - 1; i++) {
    for (let k = 0; k < AROUND; k++) {
      const p = i * row + k;
      index.push(p, p + 1, p + row, p + 1, p + row + 1, p + row);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("aPale", new THREE.Float32BufferAttribute(pale, 1));
  g.setIndex(index);
  // Its slopes are lit as if it stood about as tall as it is wide, at every zoom.
  g.scale(1, VENT_CORE * 3, 1);
  g.computeVertexNormals();
  g.scale(1, 1 / (VENT_CORE * 3), 1);
  return g;
}

function ventMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uHaze: { value: new THREE.Color() } },
    vertexShader: /* glsl */ `
      attribute float aPale;
      varying vec3 vNormalW;
      varying float vPale, vDown, vOut;
      void main() {
        vNormalW = normal;
        vPale = aPale;
        vDown = -position.y;
        vOut = length(position.xz) / ${VENT_CORE.toFixed(1)};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHaze;
      varying vec3 vNormalW;
      varying float vPale, vDown, vOut;
      void main() {
        float lit = pow(dot(normalize(vNormalW), ${LIGHT}) * 0.5 + 0.5, 1.4);
        // Rusty below, sulphur-pale at the lip.
        vec3 crust = mix(vec3(0.1, 0.055, 0.035), vec3(0.5, 0.38, 0.2), smoothstep(0.5, 1.1, vPale)) * vPale;
        vec3 c = crust * (0.22 + 1.2 * lit);
        c = mix(c, uHaze, mix(${VENT_HAZE[0]}, ${VENT_HAZE[1]}, smoothstep(0.0, 0.7, vDown)));
        // Its foot is lost in the water; its throat is not, it only darkens.
        float seen = 1.0 - smoothstep(1.15, 3.3, vOut);
        gl_FragColor = vec4(c, seen);
      }`,
  });
}

/** The vents, for the depths' scene. Build once; `update` each frame. */
export class VentView {
  constructor() {
    /** Everything the view draws; add it to the depths' scene. */
    this.group = new THREE.Group();
    this.material = ventMaterial();
    /** @type {THREE.Mesh[]} */
    this.vents = [];
    this.terrain = /** @type {Terrain | null} */ (null);
  }

  /** Forget the last terrain's vents. */
  clear() {
    for (const m of this.vents) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this.vents = [];
  }

  /**
   * @param {Terrain} T
   * @param {THREE.Color} haze linear
   * @param {{ x: number, y: number }} camera
   * @param {number} above the camera's height over the play plane, world units
   */
  update(T, haze, camera, above) {
    if (this.terrain !== T) {
      this.clear();
      this.terrain = T;
      for (let v = 0; v < T.ventCount; v++) {
        const mesh = new THREE.Mesh(ventGeometry(T, v), this.material);
        mesh.frustumCulled = false;
        // After the ground and what lies on it.
        mesh.renderOrder = 5;
        this.vents.push(mesh);
        this.group.add(mesh);
      }
    }
    this.material.uniforms.uHaze.value.copy(haze);
    this.vents.forEach((mesh, v) => {
      mesh.position.set(camera.x + wrapDelta(T.ventX[v] - camera.x, T.width), 0, camera.y + wrapDelta(T.ventY[v] - camera.y, T.height));
      mesh.scale.set(1, above * VENT_HEIGHT, 1);
    });
  }

  dispose() {
    this.clear();
    this.material.dispose();
  }
}
