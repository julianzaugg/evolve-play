// @ts-check
// What the Creature editor lights: a white line round the part the player has picked, a violet wash over the one under the
// pointer (Spore's two marks), and which part that is, read back from a picture of the creature in flat colours, one per
// part, drawn at the pointer's pixel alone. A mesh pick on the processor cost 8 ms on the skin and tens on a jaw, too much
// for every move of the pointer. Render-side only.

import * as THREE from "three";

/** @typedef {import("./creature-mesh.js").CreatureMesh} CreatureMesh */
/** @typedef {{ kind: string, slot: number, side: number }} Owner a part, by its slot; `torso` for the body's own skin */

/** The layer the marks are drawn on, which the scene's own pass never sees. */
const MARKS = 1;
/** The outline's width, CSS pixels. */
const LINE = 2.2;

/** Where the trunk gives way to a limb's flesh (the region coordinate: 1 the head, 2 a limb): the outline and the wash stop there, while the mask takes the whole skin in, so no line is ever drawn across a limb. */
const CUT = { rim: "1.06", wash: "1.6", mask: "9.0" };

/**
 * A plain material whose mesh may be the body's skin, of which only the trunk and head are meant (never the limbs' flesh).
 * @param {THREE.MeshBasicMaterialParameters & Record<string, any>} params
 * @param {boolean} torso
 * @param {keyof typeof CUT} cut
 * @param {{ value: THREE.Vector2 } | null} [grow] push the surface out along its normal by this much of the screen
 */
function markMaterial(params, torso, cut, grow = null) {
  const m = new THREE.MeshBasicMaterial(params);
  m.onBeforeCompile = (s) => {
    s.uniforms.uTorso = { value: torso ? 1 : 0 };
    if (grow) s.uniforms.uGrow = grow;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${torso ? "attribute vec4 aRegion;" : ""}\nvarying float vReg;\n${grow ? "uniform vec2 uGrow;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\nvReg = ${torso ? "aRegion.z" : "0.0"};${grow ? "\nvec2 way = (projectionMatrix * vec4(transformedNormal, 0.0)).xy;\ngl_Position.xy += normalize(way + 1e-6) * uGrow * gl_Position.w;" : ""}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vReg;\nuniform float uTorso;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\nif (uTorso > 0.5 && vReg > ${CUT[cut]}) discard;`);
  };
  m.customProgramCacheKey = () => `mark${torso ? 1 : 0}${cut}`;
  return m;
}

/** A part's flat colour in the pick picture: which mesh, and on the skin which bone and whether it is a limb's flesh. */
const idMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uId: { value: 0 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      attribute vec4 aRegion;
      flat varying vec2 vTag;
      void main() {
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinbase_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vTag = vec2(0.0);
        #ifdef USE_SKINNING
          vTag = vec2(skinIndex.x, aRegion.z > 1.2 ? 1.0 : 0.0);
        #endif
      }`,
    fragmentShader: /* glsl */ `
      uniform float uId;
      flat varying vec2 vTag;
      void main() { gl_FragColor = vec4(uId / 255.0, vTag.x / 255.0, vTag.y, 1.0); }`,
    toneMapped: false,
  });

export class EditorHighlight {
  constructor() {
    /** @type {{ value: THREE.Vector2 }} */
    this.grow = { value: new THREE.Vector2() };
    const mask = { colorWrite: false, depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
    const rim = { color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, toneMapped: false };
    const wash = { color: 0x6a4fd0, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false };
    this.materials = [false, true].map((torso) => ({ mask: markMaterial(mask, torso, "mask"), rim: markMaterial(rim, torso, "rim", this.grow), wash: markMaterial({ ...wash, ...(torso ? { color: 0x2a1236, opacity: 0.34 } : {}) }, torso, "wash") }));
    /** @type {Owner | null} */
    this.picked = null;
    /** @type {Owner | null} */
    this.hovered = null;
    /** The marks' meshes, kept from frame to frame, each on the geometry and bones of the mesh it marks. @type {THREE.SkinnedMesh[]} */
    this.pool = [];
    this.target = new THREE.WebGLRenderTarget(1, 1, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
    this.pixel = new Uint8Array(4);
    /** @type {THREE.ShaderMaterial[]} */
    this.ids = [];
  }

  /** The meshes that draw a part. @param {CreatureMesh} cr @param {Owner} o @returns {THREE.SkinnedMesh[]} */
  meshesOf(cr, o) {
    if (o.kind === "torso") return cr.body.visible ? [cr.body] : [];
    // A foot or hand is its limb's end; a limb's own flesh is part of the skin and is marked by its balls.
    const kind = o.kind === "end" ? "app" : o.kind;
    if (o.kind === "app" && !cr.rigblocks.parts.some((p) => p.chain && p.owner?.slot === o.slot)) return [];
    return cr.rigblocks.parts.filter((p) => p.owner?.kind === kind && p.owner.slot === o.slot && (kind === "mouth" || p.owner.side === o.side)).flatMap((p) => p.ap.meshes);
  }

  /**
   * Draw the marks over the scene just drawn.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   * @param {CreatureMesh} cr
   * @param {number} width the canvas, CSS pixels
   * @param {number} height
   */
  render(renderer, camera, cr, width, height) {
    this.grow.value.set((2 * LINE) / width, (2 * LINE) / height);
    let n = 0;
    const lay = (/** @type {THREE.SkinnedMesh} */ on, /** @type {THREE.Material} */ material, /** @type {number} */ order) => {
      let m = this.pool[n];
      if (!m) {
        m = new THREE.SkinnedMesh(on.geometry, material);
        m.frustumCulled = false;
        m.layers.set(MARKS);
        this.pool.push(m);
      }
      n++;
      m.geometry = on.geometry;
      m.material = material;
      m.morphTargetInfluences = on.morphTargetInfluences;
      m.morphTargetDictionary = on.morphTargetDictionary;
      m.renderOrder = order;
      m.visible = true;
      if (m.parent !== on.parent) on.parent?.add(m);
      m.bindMode = on.bindMode;
      m.skeleton = on.skeleton;
      m.bindMatrix.copy(on.bindMatrix);
      m.bindMatrixInverse.copy(on.bindMatrixInverse);
      m.updateMatrixWorld(true);
    };
    const { hovered, picked } = this;
    if (hovered) for (const mesh of this.meshesOf(cr, hovered)) lay(mesh, this.materials[hovered.kind === "torso" ? 1 : 0].wash, 0);
    if (picked) {
      const mats = this.materials[picked.kind === "torso" ? 1 : 0];
      const meshes = this.meshesOf(cr, picked);
      for (const mesh of meshes) lay(mesh, mats.mask, 1);
      for (const mesh of meshes) lay(mesh, mats.rim, 2);
    }
    for (let i = n; i < this.pool.length; i++) if (this.pool[i].parent) this.pool[i].removeFromParent();
    if (!n) return;
    renderer.clearStencil();
    const layers = camera.layers.mask;
    const shadows = renderer.shadowMap.autoUpdate;
    camera.layers.set(MARKS);
    renderer.shadowMap.autoUpdate = false;
    renderer.render(cr.group, camera);
    camera.layers.mask = layers;
    renderer.shadowMap.autoUpdate = shadows;
  }

  /**
   * What part of the creature is drawn at a point of the canvas, or null.
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   * @param {CreatureMesh} cr
   * @param {number} x CSS pixels from the canvas's top left
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @returns {Owner | null}
   */
  pick(renderer, camera, cr, x, y, width, height) {
    if (!cr.body.visible || x < 0 || y < 0 || x >= width || y >= height) return null;
    /** @type {{ mesh: THREE.Mesh, material: THREE.Material | THREE.Material[] }[]} */
    const swapped = [];
    /** @type {(Owner | null)[]} */
    const owners = [null];
    const mark = (/** @type {THREE.Mesh} */ mesh, /** @type {number} */ id) => {
      this.ids[id] ??= idMaterial();
      this.ids[id].uniforms.uId.value = id;
      swapped.push({ mesh, material: mesh.material });
      mesh.material = this.ids[id];
    };
    owners.push({ kind: "torso", slot: 0, side: 0 });
    mark(cr.body, 1);
    for (const p of cr.rigblocks.parts) {
      const id = owners.length;
      owners.push(p.owner ? { kind: p.owner.kind === "app" && !p.chain ? "end" : p.owner.kind, slot: p.owner.slot, side: p.owner.side } : null);
      for (const m of p.ap.meshes) mark(m, id);
    }
    const marks = this.pool.filter((m) => m.parent);
    for (const m of marks) m.visible = false;
    // The camera looking at that one pixel, within whatever part of the view it shows already.
    const view = camera.view ? { ...camera.view } : null;
    const full = view?.enabled ? view : { fullWidth: width, fullHeight: height, offsetX: 0, offsetY: 0, width, height };
    camera.setViewOffset(full.fullWidth, full.fullHeight, full.offsetX + (x / width) * full.width, full.offsetY + (y / height) * full.height, full.width / width, full.height / height);
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(cr.group, camera);
    renderer.readRenderTargetPixels(this.target, 0, 0, 1, 1, this.pixel);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = shadows;
    if (view?.enabled) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
    else camera.clearViewOffset();
    for (const s of swapped) s.mesh.material = s.material;
    for (const m of marks) m.visible = true;
    const [id, bone, limb] = this.pixel;
    const owner = owners[id] ?? null;
    if (id !== 1 || limb < 128) return owner;
    // A limb's flesh is the skin's: whose it is, its bone says.
    const an = cr.skinOf ?? cr.anatomy;
    const part = an.parts[an.bones[bone]?.part ?? -1];
    return part ? { kind: part.kind, slot: part.slot, side: part.side } : owner;
  }

  dispose() {
    for (const m of this.pool) m.removeFromParent();
    for (const m of this.materials) for (const x of Object.values(m)) x.dispose();
    for (const m of this.ids) m?.dispose();
    this.target.dispose();
  }
}
