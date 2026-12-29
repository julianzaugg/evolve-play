// @ts-check
// A thing being built, on show in an editor: turned by the pointer, each piece a mesh of its own so only what changes
// is built again. Picks by ray and draws the handles and marks. What stands round it, how a piece is drawn and what it
// is painted with are the maker's of each thing (`YardView`, `PlotView`). It holds no editing state: it draws the
// design it is given.
//
// Space: the thing's own (x ahead, y up, z right) within `holder`.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { copiesOf } from "../../core/build/pieces.js";
import { EditorHandles } from "../3d/editor-handles.js";
import { PaintedKit, finishMaterial } from "./finish.js";
import { glassMaterial, glowSprite, standing } from "./piece-mesh.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/pieces.js").PieceKind} PieceKind */
/** @typedef {import("./maker.js").PartMesh} PartMesh */
/** @typedef {{ id: number, copy: number, point: [number, number, number], normal: [number, number, number], distance: number }} Hit */
/** What is built: any design made of pieces. @typedef {{ readonly pieces: readonly Piece[] }} Built */

const MARK_VERTEX = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const MARK_FRAGMENT = /* glsl */ `
uniform vec3 uColour; uniform float uFill; varying vec3 vN; varying vec3 vV;
void main() { float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uColour, min(1.0, uFill + rim * 0.95)); }`;
/** @param {number} colour @param {number} fill */
const markMaterial = (colour, fill) =>
  new THREE.ShaderMaterial({ uniforms: { uColour: { value: new THREE.Color(colour) }, uFill: { value: fill } }, vertexShader: MARK_VERTEX, fragmentShader: MARK_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m3 = new THREE.Matrix3();

/**
 * One piece as drawn.
 * @typedef {object} Shown
 * @property {Piece} piece
 * @property {string} shape what its mesh was built for
 * @property {THREE.Group[]} copies
 * @property {THREE.BufferGeometry} geometry
 * @property {{ geometry: THREE.BufferGeometry, move: import("./maker.js").Move, meshes: THREE.Mesh[] }[]} moving bits of it that move, a mesh for each copy
 * @property {{ at: [number, number, number], way: [number, number, number] }[]} muzzles where it lets go, if it is a weapon
 * @property {any} [extra] what the view of this thing keeps with it
 */

export class PieceView {
  /** @param {HTMLCanvasElement} canvas @param {{ fov?: number, from?: [number, number, number], near?: number, far?: number }} [o] */
  constructor(canvas, { fov = 32, from = [5.4, 2.7, 6.9], near = 0.05, far = 400 } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;
    this.scene = new THREE.Scene();
    this.fov = fov;
    this.camera = new THREE.PerspectiveCamera(fov, 1, near, far);
    this.camera.position.set(...from);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.material = finishMaterial();
    this.glass = glassMaterial();
    /** @type {Map<number, Shown>} */
    this.shown = new Map();
    /** @type {any} */
    this.design = null;
    this.handles = new EditorHandles();
    this.marks = { hover: markMaterial(0xbfe9ff, 0.1), picked: markMaterial(0xffe070, 0.03), loose: markMaterial(0xff5a3c, 0.14), off: markMaterial(0xff5a3c, 0.45) };
    this.markGroup = new THREE.Group();
    this.holder.add(this.markGroup);
    this.markKey = "";
    /** What to mark. @type {{ hover: number, picked: number, loose: Set<number>, off: number }} */
    this.mark = { hover: -1, picked: -1, loose: new Set(), off: -1 };
    /** @type {{ left: number, top: number, right: number, bottom: number }} */
    this.free = { left: 0, top: 0, right: 0, bottom: 0 };
    this.turning = false;
    this.controls.addEventListener("start", () => (this.turning = true));
    this.controls.addEventListener("end", () => (this.turning = false));
    /** @type {((dt: number) => void)[]} */
    this.hooks = [];
    this.running = false;
    this.last = 0;
    this.width = 0;
    this.height = 0;
  }

  // ---- For the view of each thing to say -----------------------------------------------------------------

  /** @param {string} kind @returns {PieceKind} */
  kindOf(kind) {
    throw new Error(`no piece ${kind}`);
  }
  /** A piece in its own space: a solid drawn out, a fitting at size 1. @param {Piece} p @returns {PartMesh} */
  meshOf(p) {
    throw new Error(`no piece ${p.kind}`);
  }
  /** @param {Piece} p @returns {(coat: import("./finish.js").Coat) => import("./finish.js").Coat} */
  coatOf(p) {
    throw new Error(`no paint for ${p.kind}`);
  }
  /** Everything of the design's paint, so that a change of it is seen. */
  paintKey() {
    return "";
  }
  glowNow() {
    return 0xffffff;
  }
  /** Whatever else a copy of a piece has. @param {THREE.Group} _g @param {PartMesh} _mesh @param {Shown} _s */
  dress(_g, _mesh, _s) {}
  /** A piece has been put somewhere, or made another size. @param {Shown} _s @param {Piece} _p @param {PieceKind} _k */
  placed(_s, _p, _k) {}
  /** Before the frame is drawn. @param {number} _dt */
  live(_dt) {}

  // ---- Running -------------------------------------------------------------------------------------------

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (/** @type {number} */ now) => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  /** The part of the canvas panels cover, CSS pixels: the thing is framed in the rest. @param {{ left: number, top: number, right: number, bottom: number }} free */
  setFree(free) {
    this.free = free;
    this.width = 0;
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h || (w === this.width && h === this.height)) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const { left, right, top, bottom } = this.free;
    // The middle of the picture goes to the middle of what is free, and what is free sets how wide it sees.
    this.camera.fov = Math.min(58, this.fov * Math.max(1, (0.92 * h) / Math.max(200, w - left - right)));
    this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  // ---- The thing -----------------------------------------------------------------------------------------

  /** Draw a design; only what differs from the one before is built. @param {Built} design */
  set(design) {
    this.design = design;
    const here = new Set(design.pieces.map((p) => p.id));
    for (const [id, s] of this.shown) {
      if (here.has(id)) continue;
      this.drop(s);
      this.shown.delete(id);
    }
    const all = this.paintKey();
    for (const p of design.pieces) {
      const k = this.kindOf(p.kind);
      const shape = [p.kind, k.loft ? p.size.join() : "", p.form.join(), all, p.coat ? JSON.stringify(p.coat) : ""].join("|");
      const copies = copiesOf(p, k);
      let s = this.shown.get(p.id);
      if (s && (s.shape !== shape || s.copies.length !== copies.length)) {
        this.drop(s);
        s = undefined;
      }
      if (!s) {
        s = this.build(p, shape, copies.length);
        this.shown.set(p.id, s);
      }
      if (s.piece !== p || !s.copies[0].userData.placed) {
        copies.forEach((c, i) => {
          const g = /** @type {Shown} */ (s).copies[i];
          standing(p, c, k, g.matrix);
          g.matrixWorldNeedsUpdate = true;
          g.userData.placed = true;
        });
        this.placed(s, p, k);
        s.piece = p;
      }
    }
    this.markKey = "";
  }

  /** @param {Piece} p @param {string} shape @param {number} copies @returns {Shown} */
  build(p, shape, copies) {
    const mesh = this.meshOf(p);
    const geometry = new PaintedKit().addKit(mesh.kit, new THREE.Matrix4(), this.coatOf(p)).build();
    /** @type {Shown} */
    const s = { piece: p, shape, copies: [], geometry, moving: [], muzzles: mesh.muzzles ?? [] };
    for (const move of mesh.moves ?? []) s.moving.push({ geometry: new PaintedKit().addKit(move.kit, new THREE.Matrix4(), this.coatOf(p)).build(), move, meshes: [] });
    if (s.moving.length) {
      // Its box is of all of it, at rest: the handles stand clear of that.
      geometry.computeBoundingBox();
      for (const { geometry: g, move } of s.moving) {
        g.computeBoundingBox();
        /** @type {THREE.Box3} */ (geometry.boundingBox).union(/** @type {THREE.Box3} */ (g.boundingBox).clone().translate(v1.set(...move.at)));
      }
    }
    for (let i = 0; i < copies; i++) {
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      const body = new THREE.Mesh(geometry, this.material);
      body.castShadow = body.receiveShadow = true;
      body.userData = { id: p.id, copy: i };
      g.add(body);
      for (const m of s.moving) {
        const bit = new THREE.Mesh(m.geometry, this.material);
        bit.position.set(...m.move.at);
        bit.castShadow = bit.receiveShadow = true;
        bit.userData = { id: p.id, copy: i };
        g.add(bit);
        m.meshes.push(bit);
      }
      for (const pane of mesh.glass) {
        const m = new THREE.Mesh(pane, this.glass);
        m.renderOrder = 2;
        m.userData = { id: p.id, copy: i };
        g.add(m);
      }
      for (const l of mesh.lights) {
        const spot = glowSprite(this.glowNow());
        spot.position.set(...l.at);
        spot.scale.setScalar(l.r * 2.4);
        spot.material.opacity = 0.6;
        g.add(spot);
      }
      this.dress(g, mesh, s);
      this.holder.add(g);
      s.copies.push(g);
    }
    return s;
  }

  /** @param {Shown} s */
  drop(s) {
    for (const g of s.copies) {
      g.removeFromParent();
      g.traverse((o) => {
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
    }
    s.geometry.dispose();
    for (const m of s.moving) m.geometry.dispose();
  }

  // ---- Where the pointer is ----------------------------------------------------------------------------

  /** @param {number} x CSS pixels in the canvas @param {number} y */
  aim(x, y) {
    ndc.set((x / Math.max(1, this.width)) * 2 - 1, 1 - (y / Math.max(1, this.height)) * 2);
    ray.setFromCamera(ndc, this.camera);
  }

  /**
   * What of the thing is under the pointer, in its space.
   * @param {number} x @param {number} y @param {ReadonlySet<number>} [except] pieces to see through
   * @returns {Hit | null}
   */
  pick(x, y, except) {
    this.aim(x, y);
    this.holder.updateMatrixWorld();
    /** @type {THREE.Object3D[]} */
    const all = [];
    for (const [id, s] of this.shown) if (!except?.has(id)) for (const g of s.copies) for (const o of g.children) if (o instanceof THREE.Mesh) all.push(o);
    const hit = ray.intersectObjects(all, false)[0];
    if (!hit?.face) return null;
    v1.copy(hit.normal ?? hit.face.normal).applyNormalMatrix(m3.getNormalMatrix(hit.object.matrixWorld));
    // The side that is seen, whichever way the skin was wound.
    if (v1.dot(ray.ray.direction) > 0) v1.negate();
    this.holder.worldToLocal(v2.copy(hit.point));
    const { id, copy } = hit.object.userData;
    return { id, copy, point: [v2.x, v2.y, v2.z], normal: [v1.x, v1.y, v1.z], distance: hit.distance };
  }

  /** Where the pointer's line meets a plane that faces the view through a point of the thing. @param {number} x @param {number} y @param {ArrayLike<number>} through @param {ArrayLike<number>} [normal] another way for it to face @returns {[number, number, number] | null} */
  onPlane(x, y, through, normal) {
    this.aim(x, y);
    this.holder.updateMatrixWorld();
    const p = this.holder.localToWorld(v1.set(through[0], through[1], through[2]));
    if (normal) v2.set(normal[0], normal[1], normal[2]);
    else this.camera.getWorldDirection(v2);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(v2, p);
    const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    this.holder.worldToLocal(hit);
    return [hit.x, hit.y, hit.z];
  }

  /** A point of the thing on the canvas, CSS pixels. @param {ArrayLike<number>} p */
  screenOf(p) {
    this.holder.updateMatrixWorld();
    v1.set(p[0], p[1], p[2]);
    this.holder.localToWorld(v1).project(this.camera);
    return { x: ((v1.x + 1) / 2) * this.width, y: ((1 - v1.y) / 2) * this.height, seen: v1.z < 1 };
  }

  // ---- Each frame ----------------------------------------------------------------------------------------

  drawMarks() {
    const { hover, picked, loose, off } = this.mark;
    const key = `${hover}|${picked}|${off}|${[...loose].join()}`;
    if (key === this.markKey) return;
    this.markKey = key;
    this.markGroup.clear();
    for (const [id, s] of this.shown) {
      const m = id === off ? this.marks.off : loose.has(id) ? this.marks.loose : id === picked ? this.marks.picked : id === hover ? this.marks.hover : null;
      if (!m) continue;
      for (const g of s.copies) {
        const over = new THREE.Mesh(s.geometry, m);
        over.matrixAutoUpdate = false;
        // Shared, so it follows the piece it marks.
        over.matrix = g.matrix;
        over.renderOrder = 4;
        this.markGroup.add(over);
        for (const bit of s.moving) {
          const moved = new THREE.Mesh(bit.geometry, m);
          moved.matrixAutoUpdate = false;
          moved.matrix.multiplyMatrices(g.matrix, new THREE.Matrix4().makeTranslation(...bit.move.at));
          moved.renderOrder = 4;
          this.markGroup.add(moved);
        }
      }
    }
  }

  /** @param {number} dt */
  frame(dt) {
    this.resize();
    if (!this.width) return;
    for (const h of this.hooks) h(dt);
    this.live(dt);
    this.drawMarks();
    this.holder.updateMatrixWorld();
    this.handles.update(dt, this.camera, this.holder.matrixWorld, 1, this.width, this.height);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.handles.render(this.renderer, this.camera);
  }

  dispose() {
    this.stop();
    for (const s of this.shown.values()) this.drop(s);
    this.handles.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
