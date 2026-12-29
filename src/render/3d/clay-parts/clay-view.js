// @ts-check
// The Creature editor's view with parts made in code on the creature: it hangs what an anatomy is said to wear (`worn`), has
// the skin meshed to meet it, tells which of them is under the pointer, marks the one picked, and moves them, at rest a
// little when put on, in the test drive by what the body does. The editor's own view does all the rest.

import * as THREE from "three";
import { PartPorts } from "../../body-rig/part-ports.js";
import { dressOf, undrawn } from "./clay-dress.js";
import { ClayWear, bodyFor, seatsOf, skinFor } from "./clay-wear.js";
import { clayMesh, clayPart, groupOf } from "./parts.js";
import { CreatureMesh } from "../creature-mesh.js";
import { EditorHighlight } from "../editor-highlight.js";
import { EditorView } from "../editor-view.js";
import { MeshClient } from "../mesh-client.js";

/** @typedef {import("../../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../editor-highlight.js").Owner} Owner */
/** Something worn: `uid` tells it from another of the same kind. @typedef {import("./clay-wear.js").Worn & { uid?: number }} Piece */
/** A body and what it wears. @typedef {Anatomy & { worn?: Piece[] }} WornAnatomy */
/** @typedef {ClayWear["parts"][number]} Hung */

/** The length of the scene's creature, as the editor's view shows one. */
const SHOWN_LENGTH = 1.5;
/** Seconds a part just put on takes to try itself out. */
const TRY = 1.1;

/** Whose a hung part is, as the editor names parts: on the skin or the tail, by its own number. @param {Hung} p @returns {Owner} */
export function ownerOf(p) {
  const g = groupOf(p.id);
  if (p.w.of) return { ...p.w.of, side: p.side };
  if (g === "skin" || g === "tail") return { kind: g, slot: /** @type {Piece} */ (p.w).uid ?? -1, side: p.side };
  return { kind: g, slot: p.slot, side: p.side };
}
/** @param {Owner} a @param {Owner} b */
const same = (a, b) => a.kind === b.kind && a.slot === b.slot && (a.side === b.side || a.kind === "mouth");

/** Meshes a body's skin with the seats of what it wears, and its limbs in the shapes they wear. */
export class WornMesher extends MeshClient {
  /** @override @param {WornAnatomy} anatomy @param {"draft" | "live" | "refine"} quality */
  mesh(anatomy, quality) {
    return super.mesh(anatomy.worn?.length ? skinFor(anatomy, anatomy.worn) : anatomy, quality);
  }
}

/** Parts that never bear weight, so a long tail does not lift the body off its feet. @type {WeakMap<THREE.BufferGeometry, Uint8Array>} */
const UNPLANTED = new WeakMap();

/** A creature that hangs what its anatomy is said to wear. */
export class WornCreature extends CreatureMesh {
  /** @override @param {WornAnatomy} anatomy @param {{ carry?: boolean, end?: "nose" | "tail" | null }} [options] */
  setAnatomy(anatomy, options = {}) {
    super.setAnatomy(anatomy, options);
    // The first time this runs inside the parent's constructor, before any field of this class's own.
    /** @type {ClayWear | undefined} */
    this.hung = new ClayWear(this, anatomy.worn ?? [], this.hung ?? null);
    /** What the body last said its parts do. @type {{ blink: number, ports: ReadonlyMap<string, Record<string, number>> | null } | undefined} */
    this.felt = { blink: 0, ports: null };
    for (const { part, id } of this.wear.parts) {
      if (groupOf(id) === "end") continue;
      const g = part.object.geometry;
      if (!UNPLANTED.has(g)) UNPLANTED.set(g, new Uint8Array(g.attributes.position.count).fill(1));
      part.object.userData.unplanted = UNPLANTED.get(g);
    }
  }

  /** @returns {ClayWear} */
  get wear() {
    return /** @type {ClayWear} */ (this.hung);
  }

  /** What it wears, as `PartPorts` takes it, each by its number in `wear.parts`. @returns {import("../../body-rig/part-ports.js").Movable[]} */
  movables() {
    return this.wear.parts.map((p, i) => {
      const part = clayPart(p.id);
      const bone = Math.max(0, this.bones.findIndex((b) => b === p.part.object.parent));
      return { key: String(i), bone, side: Math.sign(p.side), ports: [part.port, part.also].filter((x) => !!x).map(String), kind: part.seat === "hand" || part.seat === "foot" || part.seat === "mouth" ? part.seat : /wing/i.test(part.id) ? "wing" : undefined };
    });
  }

  /** @override @param {Float32Array | Float64Array} positions @param {Float32Array | Float64Array} rotations @param {{ point: number[] | null, blink: number } | null} [gaze] @param {ReadonlyMap<string, Record<string, number>> | null} [ports] */
  setPose(positions, rotations, gaze = null, ports = null) {
    super.setPose(positions, rotations, gaze, ports);
    this.felt = { blink: gaze?.blink ?? 0, ports };
  }

  /** @override @param {number[] | null} point @param {number} blink @param {ReadonlyMap<string, Record<string, number>> | null} [ports] */
  setGaze(point, blink, ports = null) {
    super.setGaze(point, blink, ports);
    this.felt = { blink, ports };
  }

  /** @override @param {ReadonlyMap<string, Record<string, number>>} ports */
  setPorts(ports) {
    super.setPorts(ports);
    this.felt = { blink: 0, ports };
  }

  /** @override @param {THREE.Vector3} direction @param {THREE.Camera} camera */
  setLight(direction, camera) {
    super.setLight(direction, camera);
    this.wear.setLight(direction, camera);
  }

  /** @override */
  dispose() {
    this.wear.dispose();
    super.dispose();
  }
}

/** A flat mark over a part made in code: its mask, the line round it, the wash over it, or its number in the pick picture. @param {THREE.ShaderMaterialParameters} more @param {string} colour glsl @param {{ value: THREE.Vector2 }} grow */
const flat = (more, colour, grow) =>
  new THREE.ShaderMaterial({
    uniforms: { uGrow: grow, uId: { value: 0 } },
    vertexShader: /* glsl */ `uniform vec2 uGrow;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec2 way = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy;
        gl_Position.xy += normalize(way + 1e-6) * uGrow * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `uniform float uId;\nvoid main() { gl_FragColor = ${colour}; }`,
    toneMapped: false,
    ...more,
  });

/** The first number of a part made in code in the pick picture; the editor's own count up from 1. */
const FIRST = 100;
const MARKS = 1;

/** The editor's marks, for parts made in code too. */
class WornMarks extends EditorHighlight {
  /** @param {boolean} fixed */
  constructor(fixed) {
    super();
    this.fixed = fixed;
    const none = { value: new THREE.Vector2() };
    const over = { transparent: true, depthWrite: false };
    const stencil = { depthTest: false, stencilWrite: true, stencilRef: 1 };
    this.flat = {
      mask: flat({ ...over, ...stencil, colorWrite: false, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }, "vec4(1.0)", none),
      rim: flat({ ...over, ...stencil, stencilFunc: THREE.NotEqualStencilFunc }, "vec4(1.0)", this.grow),
      wash: flat({ ...over, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, "vec4(0.42, 0.31, 0.82, 0.3)", none),
    };
    /** @type {THREE.ShaderMaterial[]} */
    this.numbers = [];
    this.none = none;
    /** @type {THREE.Mesh[]} */
    this.over = [];
  }

  /** What is made in code of a part. @param {CreatureMesh} cr @param {Owner | null} o @returns {Hung[]} */
  hung(cr, o) {
    return o && cr instanceof WornCreature ? cr.wear.parts.filter((p) => same(ownerOf(p), o)) : [];
  }

  /** @override @param {CreatureMesh} cr @param {Owner} o */
  meshesOf(cr, o) {
    return this.hung(cr, o).length ? [] : super.meshesOf(cr, o);
  }

  /** @override @param {THREE.WebGLRenderer} renderer @param {THREE.PerspectiveCamera} camera @param {CreatureMesh} cr @param {number} width @param {number} height */
  render(renderer, camera, cr, width, height) {
    super.render(renderer, camera, cr, width, height);
    const picked = this.hung(cr, this.picked);
    const hovered = this.hung(cr, this.hovered);
    let n = 0;
    const lay = (/** @type {Hung} */ p, /** @type {THREE.Material} */ material, /** @type {number} */ order) => {
      const m = (this.over[n] ??= new THREE.Mesh());
      n++;
      m.layers.set(MARKS);
      m.frustumCulled = false;
      m.geometry = p.part.object.geometry;
      m.material = material;
      m.renderOrder = order;
      p.part.object.add(m);
      m.updateMatrixWorld(true);
    };
    for (const p of hovered) lay(p, this.flat.wash, 0);
    for (const p of picked) lay(p, this.flat.mask, 1);
    for (const p of picked) lay(p, this.flat.rim, 2);
    if (n) {
      renderer.clearStencil();
      const layers = camera.layers.mask;
      const shadows = renderer.shadowMap.autoUpdate;
      camera.layers.set(MARKS);
      renderer.shadowMap.autoUpdate = false;
      // The editor's own marks are drawn already.
      const drawn = this.pool.filter((m) => m.visible);
      for (const m of drawn) m.visible = false;
      renderer.render(cr.group, camera);
      for (const m of drawn) m.visible = true;
      camera.layers.mask = layers;
      renderer.shadowMap.autoUpdate = shadows;
    }
    for (const m of this.over) m.removeFromParent();
  }

  /** @override @param {THREE.WebGLRenderer} renderer @param {THREE.PerspectiveCamera} camera @param {CreatureMesh} cr @param {number} x @param {number} y @param {number} width @param {number} height @returns {Owner | null} */
  pick(renderer, camera, cr, x, y, width, height) {
    const parts = cr instanceof WornCreature ? cr.wear.parts : [];
    const own = parts.map((p) => p.part.object.material);
    parts.forEach((p, i) => {
      const m = (this.numbers[i] ??= flat({}, "vec4(uId / 255.0, 0.0, 0.0, 1.0)", this.none));
      m.uniforms.uId.value = FIRST + i;
      p.part.object.material = /** @type {any} */ (m);
    });
    this.pixel[0] = 0;
    const got = super.pick(renderer, camera, cr, x, y, width, height);
    parts.forEach((p, i) => (p.part.object.material = own[i]));
    const p = parts[this.pixel[0] - FIRST];
    if (!p) return got;
    const owner = ownerOf(p);
    return this.fixed && (owner.kind === "skin" || owner.kind === "tail") ? null : owner;
  }

  /** @override */
  dispose() {
    super.dispose();
    for (const m of [...Object.values(this.flat), ...this.numbers]) m.dispose();
  }
}

/**
 * A body as its style dresses it (clay-dress.js): what the creature, its rig and its skin are made from.
 * @param {Anatomy} anatomy as developed @param {number} style @returns {WornAnatomy}
 */
export function dressed(anatomy, style) {
  const { worn, drawn } = dressOf(anatomy, style);
  return { ...bodyFor(undrawn(anatomy, drawn), worn), worn };
}

export class ClayView extends EditorView {
  /** @param {HTMLCanvasElement} canvas @param {{ fixed?: boolean }} [options] `fixed`: what stands on the skin cannot be picked up, only the parts the genes' own handles move */
  constructor(canvas, { fixed = false } = {}) {
    super(canvas, { client: new WornMesher() });
    this.marks.dispose();
    this.marks = new WornMarks(fixed);
    this.ghostClient = new WornMesher();
    /** When each piece was put on or changed (ms), to try itself out. @type {Map<number, number>} */
    this.tried = new Map();
    /** How much each part moves: a part with a mark on it holds still. @type {WeakMap<object, number>} */
    this.lively = new WeakMap();
    /** @type {{ rig: object, ports: PartPorts } | null} */
    this.driven = null;
    this.stirred = performance.now();
    this.frameHooks.push(() => this.stir());
  }

  /** @returns {ClayWear | null} */
  get wear() {
    return this.creature instanceof WornCreature ? this.creature.wear : null;
  }

  /** @override @param {WornAnatomy} anatomy @param {"draft" | "live" | "refine"} [quality] @param {{ live?: boolean, end?: "nose" | "tail" | null }} [options] */
  setAnatomy(anatomy, quality = "draft", options = {}) {
    if (!this.creature) {
      // As the editor's own view begins one.
      this.scale = SHOWN_LENGTH / anatomy.length;
      this.holder.scale.setScalar(this.scale);
      this.creature = new WornCreature(anatomy);
      this.holder.add(this.creature.group);
      this.creature.restPose();
    }
    return super.setAnatomy(anatomy, quality, options);
  }

  /** @override @param {Anatomy} anatomy */
  ghostBody(anatomy) {
    const f = super.ghostBody(anatomy);
    if (!(f.mesh instanceof WornCreature)) {
      f.mesh.dispose();
      f.mesh = new WornCreature(anatomy, { look: { noMouth: true } });
      f.holder.add(f.mesh.group);
    }
    return f;
  }

  /** What the camera frames takes in the wings, the horns and the tail. @param {() => void} go */
  whole(go) {
    /** @type {WornAnatomy | null} */
    const an = this.anatomy;
    if (!an?.worn?.length) return go();
    const min = /** @type {[number, number, number]} */ ([...an.bounds.min]);
    const max = /** @type {[number, number, number]} */ ([...an.bounds.max]);
    for (const { w, seat } of seatsOf(an, an.worn)) {
      const { position } = clayMesh(w.id, w.a, w.b, 2);
      for (let i = 0; i < position.length; i += 3) for (let k = 0; k < 3; k++) {
        const v = seat.at[k] + seat.size * (position[i] * seat.axes[0][k] + position[i + 1] * seat.axes[1][k] + position[i + 2] * seat.axes[2][k]);
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      }
    }
    this.anatomy = { ...an, bounds: { min, max } };
    go();
    this.anatomy = an;
  }

  /** @override */
  frame() {
    this.whole(() => super.frame());
  }

  /** @override */
  reframeIfOutgrown() {
    this.whole(() => super.reframeIfOutgrown());
  }

  /** Have a piece try itself out. @param {number} uid */
  tryOut(uid) {
    this.tried.set(uid, performance.now());
  }

  /** Move the parts, once a frame. */
  stir() {
    const cr = this.creature;
    if (!(cr instanceof WornCreature)) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.stirred) / 1000);
    this.stirred = now;
    const { felt = { blink: 0, ports: null }, wear } = cr;
    if (this.drive && this.rig && this.driven?.rig !== this.rig) {
      const { rig } = this;
      this.driven = { rig, ports: new PartPorts(rig, cr.movables(), "editor") };
    }
    if (!this.drive) this.driven = null;
    this.driven?.ports.update(dt);
    wear.parts.forEach((p, i) => {
      const { port, also } = clayPart(p.id);
      const own = felt.ports?.get(p.key);
      const drive = this.driven?.ports.values.get(String(i));
      const owner = ownerOf(p);
      const marked = [this.marks.picked, this.marks.hovered].some((o) => o && same(o, owner));
      const lively = Math.max(0, Math.min(1, (this.lively.get(p.part) ?? 1) + (marked && !drive ? -dt : dt) / 0.12));
      this.lively.set(p.part, lively);
      const t = (now - (this.tried.get(/** @type {Piece} */ (p.w).uid ?? -1) ?? -1e9)) / 1000 / TRY;
      const go = t < 1 ? Math.sin(Math.PI * t) ** 2 : 0;
      for (const q of [port, also]) {
        if (!q) continue;
        const body = q === "blink" ? Math.max(felt.blink, own?.blink ?? 0) : (own?.[q] ?? 0);
        const driven = drive && q !== "grip" && q !== "toeCurl" ? drive[q] : body;
        p.part.setPort(q, drive ? driven : lively * body + (q === port ? go : 0) * (1 - body * lively));
      }
    });
  }
}
