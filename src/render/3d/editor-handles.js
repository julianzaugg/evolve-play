// @ts-check
// The Creature editor's handles, as Spore drew its own (docs/design/creature-editor.md, "Handles"): solid things in the
// scene, not marks on a panel. A ball moves a joint or aims a part, a ring spins one, a cone draws a shape out along its
// way, a pair of cones back to back makes a part bigger or a limb thicker, and red arrows lengthen the spine. Lavender at
// rest, yellow under the pointer, green in hand; while one is in hand the others are gone. Drawn after the scene over
// everything, never smaller on the screen than a finger can find. Render-side only: the UI says which there are and where.

import * as THREE from "three";

/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */

/**
 * A handle: where it is and which way it goes, in the creature's space, sizes in metres there.
 * @typedef {object} HandleSpec
 * @property {string} key
 * @property {"ball" | "ring" | "cone" | "size" | "arrow"} shape
 * @property {Vec3} at its middle
 * @property {Vec3} [dir] unit: a cone's, an arrow's or a size handle's way; a ring's axis
 * @property {number} size a ball's radius, a ring's radius, a cone's length
 * @property {string} label what it does, for the tip by the pointer
 * @property {Vec3} [stem] a ball's stalk: where it is joined to its part
 */

const COLOURS = { rest: 0x9aa4ee, hover: 0xffe93b, held: 0x7fe08a, arrow: 0xf0371f, arrowHover: 0xff9d2e };
/** The least a ball's radius, a cone's length and a ring's radius may be on the screen, and how near a press must be (CSS pixels). */
const LEAST = { ball: 8, cone: 22, size: 24, arrow: 24, ring: 34 };
const REACH = 9;
/** Most a handle grows on the screen when the camera is near (CSS pixels). */
const MOST = { ball: 20, cone: 46, size: 40, arrow: 48, ring: 190 };
/** Seconds a handle takes to come or go. */
const FADE = 0.12;
const RING_POINTS = 64;

const ballGeometry = new THREE.SphereGeometry(1, 28, 20);
/** A cone with a short neck behind it, pointing along +y, one unit long from its neck to its tip. */
const coneGeometry = (() => {
  const profile = [
    [0, 0], [0.1, 0.0], [0.1, 0.3], [0.36, 0.3], [0.38, 0.35], [0.05, 0.97], [0, 1],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(profile, 24);
  g.translate(0, -0.5, 0);
  return g;
})();
/** Two cones back to back on a short bar, along y. */
const sizeGeometry = (() => {
  const profile = [
    [0, -0.5], [0.05, -0.48], [0.26, -0.17], [0.25, -0.13], [0.09, -0.13], [0.09, 0.13], [0.25, 0.13], [0.26, 0.17], [0.05, 0.48], [0, 0.5],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(profile, 24);
})();
const stemGeometry = new THREE.CylinderGeometry(1, 1, 1, 10);
const UP = new THREE.Vector3(0, 1, 0);

/**
 * One handle's mesh and how it stands on the screen.
 * @typedef {object} Shown
 * @property {HandleSpec} spec
 * @property {THREE.Mesh} mesh
 * @property {THREE.Mesh | null} stem
 * @property {THREE.MeshStandardMaterial} material
 * @property {number} alpha
 * @property {boolean} going leaving the screen
 * @property {{ x: number, y: number, r: number, seen: boolean, ring: { x: number, y: number }[] | null, ax: number, ay: number }} screen
 * @property {number} tube a ring's thickness as built, against its radius
 */

export class EditorHandles {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8fd0, 2.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(1.5, 4, 3);
    this.scene.add(key);
    /** @type {Map<string, Shown>} */
    this.shown = new Map();
    /** @type {string | null} */
    this.hover = null;
    /** The handle in hand: the only one drawn. @type {string | null} */
    this.held = null;
    /** Whether every handle is out of the way (the camera turning, a part in hand). */
    this.hidden = false;
  }

  /**
   * The handles there are now. One that stays keeps its mesh; one that goes fades out.
   * @param {HandleSpec[]} specs
   */
  set(specs) {
    const keys = new Set();
    for (const spec of specs) {
      keys.add(spec.key);
      const had = this.shown.get(spec.key);
      if (had && had.spec.shape === spec.shape) {
        had.spec = spec;
        had.going = false;
        continue;
      }
      if (had) this.drop(had);
      const material = new THREE.MeshStandardMaterial({ color: COLOURS.rest, roughness: 0.42, metalness: 0, transparent: true, opacity: 0 });
      const geometry = spec.shape === "ball" ? ballGeometry : spec.shape === "size" ? sizeGeometry : spec.shape === "ring" ? new THREE.TorusGeometry(1, 0.05, 12, RING_POINTS) : coneGeometry;
      const mesh = new THREE.Mesh(geometry, material);
      const stem = spec.stem ? new THREE.Mesh(stemGeometry, material) : null;
      this.scene.add(mesh);
      if (stem) this.scene.add(stem);
      this.shown.set(spec.key, { spec, mesh, stem, material, alpha: 0, going: false, screen: { x: 0, y: 0, r: 0, seen: false, ring: null, ax: 0, ay: 0 }, tube: 0.05 });
    }
    for (const [k, h] of this.shown) if (!keys.has(k)) h.going = true;
  }

  /** @param {Shown} h */
  drop(h) {
    h.mesh.removeFromParent();
    h.stem?.removeFromParent();
    h.material.dispose();
    if (h.spec.shape === "ring") h.mesh.geometry.dispose();
    this.shown.delete(h.spec.key);
  }

  /**
   * Lay every handle in the scene for this frame.
   * @param {number} dt
   * @param {THREE.PerspectiveCamera} camera
   * @param {THREE.Matrix4} frame the creature's placement (its space to the scene)
   * @param {number} scale scene units a metre
   * @param {number} width the canvas, CSS pixels
   * @param {number} height
   */
  update(dt, camera, frame, scale, width, height) {
    const p = new THREE.Vector3();
    const d = new THREE.Vector3();
    const q = new THREE.Vector3();
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const toPx = (/** @type {THREE.Vector3} */ v) => {
      const s = v.clone().project(camera);
      return { x: ((s.x + 1) / 2) * width, y: ((1 - s.y) / 2) * height, seen: s.z < 1 && s.z > -1 };
    };
    for (const h of [...this.shown.values()]) {
      const { spec, mesh, stem, material } = h;
      const wanted = !h.going && !this.hidden && (!this.held || this.held === spec.key);
      h.alpha = Math.max(0, Math.min(1, h.alpha + (wanted ? dt : -dt) / FADE));
      if (h.going && h.alpha === 0) {
        this.drop(h);
        continue;
      }
      const red = spec.shape === "arrow";
      material.color.setHex(this.held === spec.key ? COLOURS.held : this.hover === spec.key ? (red ? COLOURS.arrowHover : COLOURS.hover) : red ? COLOURS.arrow : COLOURS.rest);
      material.emissive.copy(material.color).multiplyScalar(this.hover === spec.key || this.held === spec.key ? 0.32 : 0.14);
      material.opacity = 0.94 * h.alpha;
      p.set(...spec.at).applyMatrix4(frame);
      const perPx = (2 * camera.position.distanceTo(p) * tan) / height;
      const size = Math.min(MOST[spec.shape] * perPx, Math.max(LEAST[spec.shape] * perPx, spec.size * scale));
      mesh.position.copy(p);
      mesh.scale.setScalar(size * (this.hover === spec.key && !this.held ? 1.12 : 1));
      if (spec.dir) {
        d.set(...spec.dir).transformDirection(frame);
        mesh.quaternion.setFromUnitVectors(spec.shape === "ring" ? new THREE.Vector3(0, 0, 1) : UP, d);
      }
      mesh.visible = h.alpha > 0;
      const at = toPx(p);
      h.screen = { x: at.x, y: at.y, r: size / perPx, seen: at.seen, ring: null, ax: 0, ay: 0 };
      if (spec.shape === "ring") {
        // As thick on the screen whatever its size, and thick enough to take hold of.
        const tube = Math.max(0.035, (3.4 * perPx) / size);
        if (Math.abs(tube - h.tube) > 0.15 * h.tube) {
          mesh.geometry.dispose();
          mesh.geometry = new THREE.TorusGeometry(1, tube, 12, RING_POINTS);
          h.tube = tube;
        }
        mesh.updateMatrixWorld(true);
        h.screen.ring = Array.from({ length: 40 }, (_, i) => {
          const a = (i / 40) * Math.PI * 2;
          return toPx(q.set(Math.cos(a), Math.sin(a), 0).applyMatrix4(mesh.matrixWorld));
        });
      } else if (spec.dir) {
        const tip = toPx(q.copy(p).addScaledVector(d, size));
        const l = Math.hypot(tip.x - at.x, tip.y - at.y) || 1;
        h.screen.ax = (tip.x - at.x) / l;
        h.screen.ay = (tip.y - at.y) / l;
      }
      if (stem && spec.stem) {
        const from = new THREE.Vector3(...spec.stem).applyMatrix4(frame);
        const way = p.clone().sub(from);
        const len = way.length();
        stem.visible = mesh.visible;
        stem.position.copy(from).addScaledVector(way, 0.5);
        stem.quaternion.setFromUnitVectors(UP, way.normalize());
        stem.scale.set(1.6 * perPx, len, 1.6 * perPx);
      }
    }
  }

  /**
   * The handle under a point of the canvas: the nearest within reach, balls and cones before the ring they may lie on.
   * @param {number} x CSS pixels from the canvas's top left
   * @param {number} y
   * @returns {HandleSpec | null}
   */
  pick(x, y) {
    if (this.hidden) return null;
    /** @type {HandleSpec | null} */
    let best = null;
    let low = REACH;
    for (const h of this.shown.values()) {
      if (h.going || !h.screen.seen) continue;
      const s = h.screen;
      let d;
      if (s.ring) {
        d = Infinity;
        for (let i = 0; i < s.ring.length; i++) d = Math.min(d, segment(x, y, s.ring[i], s.ring[(i + 1) % s.ring.length]));
        // Whatever else is within reach comes first.
        d = d - 3 + (d < 6 ? 4 : 6);
      } else if (h.spec.shape === "ball") d = Math.hypot(x - s.x, y - s.y) - s.r;
      else {
        const half = s.r * 0.5;
        d = segment(x, y, { x: s.x - s.ax * half, y: s.y - s.ay * half }, { x: s.x + s.ax * half, y: s.y + s.ay * half }) - s.r * 0.22;
      }
      if (d < low) {
        low = d;
        best = h.spec;
      }
    }
    return best;
  }

  /** Where a handle is on the canvas (CSS pixels), or null. @param {string} key */
  screenOf(key) {
    const h = this.shown.get(key);
    if (!h || h.going) return null;
    // A ring is taken hold of on its rim: its lowest point, clear of the balls above it.
    const s = h.screen;
    if (s.ring) return s.ring.reduce((a, b) => (b.y > a.y ? b : a));
    return { x: s.x, y: s.y };
  }

  /** @param {THREE.WebGLRenderer} renderer @param {THREE.Camera} camera */
  render(renderer, camera) {
    let any = false;
    for (const h of this.shown.values()) any ||= h.alpha > 0;
    if (!any) return;
    renderer.clearDepth();
    renderer.render(this.scene, camera);
  }

  dispose() {
    for (const h of [...this.shown.values()]) this.drop(h);
  }
}

/** The distance from a point to a segment, on the screen. @param {number} x @param {number} y @param {{ x: number, y: number }} a @param {{ x: number, y: number }} b */
function segment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
}
