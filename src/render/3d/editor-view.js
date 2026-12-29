// @ts-check
// The Creature editor's view: a creature on a stone dais in a clay glade, orbited by the pointer, meshed in a
// worker (a draft while a part is dragged, a refinement when it rests), picked by ray, and projected for the
// handles the UI draws over it. Render-side only: it holds no editing state, it draws the anatomy it is given.
// three.js lives here so that `src/ui/creature-editor/` stays DOM.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { BodyRig } from "../body-rig/rig.js";
import { MAX_VERTEBRAE } from "../../core/anatomy/genes.js";
import { physiologyOf } from "../../core/anatomy/physiology.js";
import { spinePoint, trunkReach } from "../../core/anatomy/placement.js";
import { headDirToWorld } from "../../core/anatomy/pose.js";
import { CreatureMesh } from "./creature-mesh.js";
import { PartAnimator } from "../anim/part-animator.js";
import { AnimPlayer } from "../anim/player.js";
import { Gaze } from "../body-rig/gaze.js";
import { MeshClient } from "./mesh-client.js";
import { onAuthoredReady } from "./authored-select.js";
import { DAIS, makeGlade } from "./editor-glade.js";
import { EditorHandles } from "./editor-handles.js";
import { EditorHighlight } from "./editor-highlight.js";
import { vertebraGeometry } from "./vertebra-mesh.js";

/** Keys that ask a driven creature for an action (`src/render/anim/library.js`). */
const DRIVE_ACTIONS = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({ c: "call", f: "eat", r: "display" }));
/** Seconds a driven creature stands before an idle plays, at least, and how much longer at most. */
const IDLE_EVERY = 3;
const IDLE_SPREAD = 4;

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */

/** How long the creature is shown, in scene units, whatever its size. */
const SHOWN_LENGTH = 1.5;
/** How far up the trunk (a share of its half-height) the vertebrae and the spine line sit: the strip along the back. */
const DORSAL = 0.5;
/** The pedestal's radius and top height. */
const PEDESTAL = DAIS;

/** The test drive's field: its radius (scene units), and the grid it is moved on with the body. */
const FIELD_RADIUS = 60;
const FIELD_CELL = 4;
/** How far under the body the sea floor lies in open water (scene units). */
const SEABED_DEPTH = 3;

/** How stout the vertebrae are drawn: a bone's rims across, over the trunk's half-height. */
const BONE_ACROSS = 0.42;
/** How much of the bones' depth, from one to the next and through each, is kept as they are lifted out to the skin. */
const BONE_FLAT = 0.25;
/** The vertebrae's colours: at rest, and under the pointer or in hand. */
const BONE = { rest: { colour: 0xf0e2c4, glow: 0.05 }, lit: { colour: 0xa9aef0, glow: 0.25 } };
/** Seconds the spine takes to show or hide. */
const SPINE_FADE = 0.12;

export class EditorView {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ client?: MeshClient }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.client = options.client ?? new MeshClient();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const glade = makeGlade();
    this.scene.background = glade.sky;
    this.scene.fog = glade.fog;
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 8;
    // Never under the ground.
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.enablePan = false;

    // An overcast bright afternoon, as in Spore's editor: soft sky all round, a warm sun high in front.
    this.scene.add(new THREE.HemisphereLight(0xe9ecff, 0x7c6a4a, 1.75));
    this.key = new THREE.DirectionalLight(0xfff3dd, 2.5);
    this.key.position.set(1.1, 6, 2.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    for (const k of /** @type {const} */ (["left", "bottom"])) this.key.shadow.camera[k] = -3.5;
    for (const k of /** @type {const} */ (["right", "top"])) this.key.shadow.camera[k] = 3.5;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.01;
    this.scene.add(this.key, this.key.target);
    this.rim = new THREE.DirectionalLight(0xcfd8ff, 0.9);
    this.rim.position.set(-3, 2, -4);
    this.scene.add(this.rim);

    /** The clearing it all stands in, and the dais in it. */
    this.glade = glade.group;
    this.scene.add(this.glade);

    /** Creature space (z up) to the scene (y up), scaled to a standard length. */
    this.holder = new THREE.Group();
    this.holder.rotation.x = -Math.PI / 2;
    this.scene.add(this.holder);
    /** Where the creature stands on the pedestal (the player may move it): x and z of the scene. */
    this.offset = new THREE.Vector2(0, 0);
    /** The handles on the part picked (editor-handles.js), and the marks on the one picked and the one under the pointer. */
    this.handles = new EditorHandles();
    this.marks = new EditorHighlight();
    /** The part of the canvas no panel covers (CSS pixels), which the creature is framed in. @type {{ left: number, top: number, right: number, bottom: number }} */
    this.free = { left: 0, top: 0, right: 0, bottom: 0 };
    /** Whether the camera is being turned by hand (the handles stand aside meanwhile, as in Spore). */
    this.turning = false;
    this.controls.addEventListener("start", () => (this.turning = true));
    this.controls.addEventListener("end", () => (this.turning = false));
    /** Whether the spine is wanted on show, and how much of it shows now (it fades in and out). */
    this.spineOn = false;
    this.spineAlpha = 0;
    /** The spine drawn over the back, as Spore draws it: a bone for each vertebra, to bend it by. */
    this.spine = new THREE.Group();
    this.spine.visible = false;
    this.holder.add(this.spine);
    /** @type {THREE.Mesh[]} */
    this.vertebrae = [];
    /** @type {THREE.MeshStandardMaterial[]} */
    this.boneMaterials = [];
    /** How much nearer the camera each bone counts as being (scene units): see `liftBones`. @type {{ value: number }[]} */
    this.boneLifts = [];
    /** @type {{ nose: { p: Vec3, out: Vec3 }, tail: { p: Vec3, out: Vec3 } } | null} */
    this.endAxes = null;
    /** Where to stand the creature once a given anatomy's skin is shown (`offsetOnShow`). @type {Map<Anatomy, [number, number, number | undefined, boolean?]>} */
    this.pendingOffsets = new Map();
    /** Where to stand the creature once the next anatomy's skin is shown, whichever it is: x, z, the height if set, and whether off the pedestal is allowed. @type {[number, number, (number | undefined)?, boolean?] | null} */
    this.nextOffset = null;
    /** Each overlay piece at rest against the spine bone it rides on (`rememberSpineRest`). @type {{ anatomy: Anatomy, pieces: { m: THREE.Object3D, bone: number, rest: THREE.Matrix4 }[]} | null} */
    this.spineRest = null;
    this.buildSpineOverlay();
    /** @type {CreatureMesh | null} */
    this.creature = null;
    /** @type {Anatomy | null} */
    this.anatomy = null;
    this.scale = 1;
    /**
     * The height the creature's origin is held at over the scene's floor (scene units), as in Spore's editor: set when a
     * body is opened (`standFor`). A body without legs floats over the pedestal and keeps its height as parts come and go
     * (it rises only so nothing sinks into the stone); once it has a foot it rests on its lowest drawn point, so it never
     * floats on legs, which keep their own length (the player lengthens them). Eased so that never jumps.
     */
    this.lift = 0;
    this.liftTarget = 0;
    /**
     * Told where each limb's sole is drawn each time a mesh is shown (`drawnSoles`); returns true when it changes the body
     * to fix them (a leg re-planted), so the body is not lifted meanwhile.
     * @type {((anatomy: Anatomy, soles: Map<number, number>) => boolean) | null}
     */
    this.onDrawn = null;
    /** Until the first finer mesh after `standFor`, a body that stands on its own feet settles onto what is drawn. */
    this.settleOnDrawn = false;
    /** Idle animation of the creature's own parts (tentacles sway, wings beat) when it is at rest. */
    this.idle = true;
    /** The test drive in progress (`startDrive`), or null. @type {{ env: THREE.Group, medium: "land" | "water", keys: Set<string>, bite: boolean, player: AnimPlayer | null, action: string | null, still: number, idleIn: number, psi: number, saved: { position: THREE.Vector3, target: THREE.Vector3, background: THREE.Color | THREE.Texture | null, fog: THREE.Fog | THREE.FogExp2 | null, minDistance: number, maxPolarAngle: number }, off: (() => void) }  | null} */
    this.drive = null;
    /** @type {BodyRig | null} */
    this.rig = null;
    /** The authored parts' own motions: a part just put on is tried out, and parts fidget at rest (`part-animator.js`). */
    this.partAnim = new PartAnimator("editor");
    /** Whether ports were laid on the parts last frame (so they are set back to rest once when the motion ends). */
    this.portsShown = false;
    /** Whether the body on show is a draft (a drag's preview), during which its parts hold still. */
    this.previewing = false;
    /** A part just put on, which the eyes look at until `until` (ms, `performance.now`). @type {{ at: Vec3, until: number } | null} */
    this.reactLook = null;
    this.lastTick = performance.now();
    this.job = 0;
    /** The creature's height and length when last framed (metres), for `reframeIfOutgrown`. @type {[number, number] | null} */
    this.framed = null;
    /** The part floating under the pointer while it is dragged in from the palette. @type {{ holder: THREE.Group, mesh: CreatureMesh, centre: Vec3, shown: boolean, bare: boolean, size: number } | null} */
    this.ghost = null;
    /** The body the floating parts are drawn with, kept from drag to drag. @type {{ holder: THREE.Group, mesh: CreatureMesh, glow: THREE.Sprite } | null} */
    this.floating = null;
    /**
     * The floating part is drawn on its own transparent canvas laid over the whole editor, panels included, so it is
     * seen from the moment it leaves its tile (drawn in the creature's canvas it was hidden behind the palette until it
     * cleared it). Made on the first drag. @type {{ canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, drawn: boolean } | null}
     */
    this.ghostLayer = null;
    /**
     * Floating parts' meshes, by a key the UI gives (the part and the paint), so a part picked up again, or one meshed
     * ahead while its tab was open, is under the pointer at once. Meshed one at a time on a worker of their own: the
     * creature's worker drops a waiting job when a newer one comes, which lost the floating part's mesh as soon as the
     * body under it was previewed. @type {Map<string, Promise<import("./mesh-job.js").SkinMesh>>}
     */
    this.ghostCache = new Map();
    /** @type {{ anatomy: Anatomy, resolve: (m: import("./mesh-job.js").SkinMesh) => void }[]} */
    this.ghostJobs = [];
    this.ghostBusy = false;
    /** @type {MeshClient | null} */
    this.ghostClient = null;
    /** The newest mesh job on show. */
    this.shownJob = 0;
    /** The newest job whose body went on show before its skin (`setAnatomy`'s `live`). */
    this.liveJob = 0;
    /** How many skins have been shown. */
    this.meshed = 0;
    this.pointerOverCanvas = false;
    /** The pointer over the canvas, in client pixels, and when it last moved (ms), for the creature's eyes to follow; null off it. @type {{ x: number, y: number, at: number } | null} */
    this.gazePointer = null;
    /** Where a body shown still looks (`stillGaze`). @type {Gaze | null} */
    this.gazer = null;
    /** Called each frame after drawing (the UI moves its handles). @type {(() => void)[]} */
    this.frameHooks = [];
    this.raycaster = new THREE.Raycaster();
    this.disposed = false;
    this.frames = 0;
    /** @type {{ draft: number, live: number, refine: number }} */
    this.lastMeshMs = { draft: 0, live: 0, refine: 0 };
    // An authored part's glb arrives (or authored parts are switched on or off): draw the body again without or with its flesh.
    onAuthoredReady(() => {
      if (this.anatomy && !this.disposed) void this.setAnatomy(this.anatomy, "refine");
    });
    this.resize();
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onGazePointer);
    canvas.addEventListener("pointerleave", this.onGazeLeave);
    this.camera.position.set(0.9, 1.25, 3.9);
    this.controls.target.set(0, 0.8, 0);
    this.controls.update();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  onResize = () => this.resize();

  /** @param {PointerEvent} e */
  onGazePointer = (e) => {
    const r = this.canvas.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    this.gazePointer = inside ? { x: e.clientX, y: e.clientY, at: performance.now() } : null;
  };

  onGazeLeave = () => {
    this.gazePointer = null;
  };

  /**
   * A body shown as built (no idle rig: it has limbs) still looks about: its eyes follow the pointer, glance at the
   * camera and blink, on its rest pose, while the body itself never moves.
   * @param {number} dt
   * @param {CreatureMesh} cr
   * @param {ReadonlyMap<string, Record<string, number>> | null} [ports] the authored parts' ports, laid on with the gaze
   * @returns {boolean} whether the eyes (and the ports with them) were set
   */
  stillGaze(dt, cr, ports = null) {
    const an = this.anatomy;
    if (!an) return false;
    const eyes = an.rigid.filter((r) => r.kind === "eye");
    if (!eyes.length) return false;
    /** @type {Vec3} */
    const eye = [0, 0, 0];
    for (const e of eyes) for (let i = 0; i < 3; i++) eye[i] += e.base[i] / eyes.length;
    if (!this.gazer || this.gazer.L !== an.length) this.gazer = new Gaze("editor", an.length);
    const { interest, viewer } = this.gazeInput(eye);
    this.gazer.update(dt, { eye, forward: [1, 0, 0], interest, viewer, moving: false });
    cr.setGaze(this.gazer.point, this.gazer.blink, ports);
    return true;
  }

  /**
   * What the creature's eyes have to look at, in its own space: the pointer while it moves over the canvas (as Spore's
   * creatures watch the cursor and the part being dragged in), for a couple of seconds after it rests; and the camera,
   * for a glance now and then.
   * @param {Vec3 | null} [near] where the eyes are (else the rig's head)
   * @returns {{ interest: Vec3 | null, viewer: Vec3 | null }}
   */
  gazeInput(near = null) {
    const cr = this.creature;
    const rig = this.rig;
    if (!cr || (!rig && !near)) return { interest: null, viewer: null };
    cr.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(cr.group.matrixWorld).invert();
    const cam = this.camera.position.clone().applyMatrix4(inv);
    /** @type {Vec3 | null} */
    let interest = null;
    const p = this.gazePointer;
    if (p && performance.now() - p.at < 2500) {
      this.setRay(p.x, p.y);
      const o = this.raycaster.ray.origin.clone().applyMatrix4(inv);
      const d = this.raycaster.ray.direction.clone().transformDirection(inv);
      // The point on the pointer's ray nearest the head: the eyes look at the pointer, as if it were beside the creature.
      const h = rig ? rig.spineBones[0] : 0;
      const head = near || !rig ? new THREE.Vector3(...(near ?? [0, 0, 0])) : new THREE.Vector3(rig.positions[h * 3], rig.positions[h * 3 + 1], rig.positions[h * 3 + 2]);
      const t = Math.max(0, head.clone().sub(o).dot(d));
      const at = o.addScaledVector(d, t);
      interest = [at.x, at.y, at.z];
    }
    // A part just put on is looked at while it is tried out (Spore's creature turned to its new hand), unless the pointer
    // is moving now.
    const r = this.reactLook;
    if (r && performance.now() < r.until && !(p && performance.now() - p.at < 400)) interest = r.at;
    return { interest, viewer: [cam.x, cam.y, cam.z] };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    this.renderer.setSize(w, h, false);
    this.fitGhostLayer();
    this.camera.aspect = w / h;
    // The middle of the picture is the middle of what the panels leave free: the creature turns about it, clear of them.
    const f = this.free;
    this.camera.setViewOffset(w, h, (f.right - f.left) / 2, (f.bottom - f.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Say how much of the canvas the panels cover on each side (CSS pixels).
   * @param {{ left?: number, top?: number, right?: number, bottom?: number }} covered
   */
  setFree(covered) {
    this.free = { left: 0, top: 0, right: 0, bottom: 0, ...covered };
    this.resize();
  }

  /**
   * Show an anatomy. The skin follows from the mesher (a quick draft, then a finer mesh when `settle()` is called,
   * which the UI does when the pointer rests), and the bones and parts change with it, so a part never stands away
   * from a skin that has not caught up (a paw ahead of its leg while a limb is dragged). Every answer newer than the
   * one on show is shown, so a continuous drag keeps updating rather than waiting for the pointer to rest.
   * With `live`, the body changes at once and the skin on show is carried onto it (`CreatureMesh.carrySkin`), so a drag is
   * as smooth as the screen; the mesh that follows only refines it.
   * @param {Anatomy} anatomy
   * @param {"draft" | "live" | "refine"} [quality]
   * @param {{ live?: boolean, end?: "nose" | "tail" | null }} [options] `end`: the end of the spine that is being drawn out
   * @returns {Promise<void>} resolves when that mesh is on show (or was replaced by a newer one)
   */
  setAnatomy(anatomy, quality = "draft", options = {}) {
    this.anatomy = anatomy;
    if (!this.creature) {
      this.scale = SHOWN_LENGTH / anatomy.length;
      this.holder.scale.setScalar(this.scale);
      this.creature = new CreatureMesh(anatomy);
      this.holder.add(this.creature.group);
      this.creature.restPose();
    }
    this.rig = null;
    // A draft is a preview of a drag in progress: the body is being worked on, and its parts hold still.
    this.previewing = quality !== "refine";
    // The overlay and any move of the creature that goes with this body wait for its skin, so none runs ahead of it.
    const offset = this.pendingOffsets.get(anatomy) ?? this.nextOffset;
    this.pendingOffsets.clear();
    this.nextOffset = null;
    if (!this.shownJob) this.placeSpineOverlay(anatomy);
    // The body stays where it is as parts come and go: only what is drawn (below) may raise it, so nothing sinks into
    // the stone. The anatomy's bounds are not used for that: a paw's pads sit above its plan's lowest point, so they would
    // lift a body standing on its drawn soles each time a part changed.
    if (this.lift === 0) this.lift = this.liftTarget = PEDESTAL.height - anatomy.bounds.min[2] * this.scale;
    const job = ++this.job;
    const creature = this.creature;
    const place = () => {
      if (!offset) return;
      this.moveCreature(offset[0], offset[1], offset[3] ?? false);
      if (offset[2] !== undefined) this.liftTarget = this.lift = offset[2];
    };
    const end = options.end ?? null;
    if (options.live && creature.skinOf) {
      this.liveJob = job;
      creature.setAnatomy(anatomy, { carry: true, end });
      creature.restPose();
      place();
      this.placeSpineOverlay(anatomy);
    }
    return this.client.mesh(anatomy, quality).then((m) => {
      if (job <= this.shownJob || creature !== this.creature) return;
      this.shownJob = job;
      this.lastMeshMs[quality] = m.stats.ms;
      this.meshed++;
      if (this.liveJob > job) {
        // The drag has moved on since: this skin is carried onto the body as it is now.
        creature.setSkin(m, anatomy, end);
        return;
      }
      if (creature.anatomy !== anatomy) {
        creature.setAnatomy(anatomy);
        creature.restPose();
      }
      creature.setSkin(m);
      if (this.liveJob !== job) place();
      this.placeSpineOverlay(anatomy);
      creature.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.castShadow = true;
      });
      // Stand on what is drawn: the anatomy's bounds miss the rigblocks' own soles (a paw's pads sit above its plan's
      // lowest point, so a body on paws floated) and procedural toes reaching below them (those sank into the stone).
      // Only the finer mesh is measured: the draft's coarser skin sits up to about 1% of the body's length off it at a
      // foot, and chasing it re-planted legs back and forth. The UI is told where each limb's sole is drawn first: it
      // re-plants a leg whose foot misses the stone (the body is never moved for that), and then nothing is left to
      // lift for.
      creature.restPose();
      const fine = quality === "refine";
      const replanting = fine && this.onDrawn ? this.onDrawn(anatomy, this.drawnSoles(anatomy)) : false;
      // A body opened standing on its feet settles onto them as drawn, once; after that the drawn skin only keeps it from
      // sinking (a trunk made deeper than the space under it).
      const feet = anatomy.parts.some((p) => p.kind === "app" && p.tags.includes("foot"));
      const low = replanting || (!fine && !feet) ? null : this.drawnLowest();
      if (low !== null) {
        const stand = PEDESTAL.height - low;
        if (this.settleOnDrawn) {
          this.liftTarget = stand;
          this.lift = stand;
        } else if (anatomy.parts.some((p) => p.kind === "app" && p.tags.includes("foot"))) {
          // A body on legs rests on them: it sits down onto the legs it has, never floats over the stone, and the legs keep
          // the length they have (the player lengthens them).
          this.liftTarget = stand;
        } else this.liftTarget = Math.max(this.liftTarget, stand);
      }
      if (quality === "refine") this.settleOnDrawn = false;
      if (quality === "refine" && this.idle && !this.drive && job === this.job) this.rig = this.idleRig(anatomy);
      // The parts that are new since the last finished body (dropped from the palette, or moved) are tried out, as Spore's
      // creature tried out a part the player had just added: the part moves by its ports, the body stays still.
      if (quality === "refine" && job === this.job) {
        const fresh = this.partAnim.sync(creature.animatedParts);
        if (this.idle && !this.drive) {
          for (const k of fresh) this.partAnim.react(k);
          const at = fresh.map((k) => creature.rigblocks.where(k)).find((x) => x);
          if (at) this.reactLook = { at, until: performance.now() + 1800 };
        }
      }
    });
  }

  /** Begin with another creature: the next body is shown at its own scale, in the middle of the dais. */
  reset() {
    this.creature?.dispose();
    this.creature = null;
    this.rig = null;
    this.spineRest = null;
    this.endAxes = null;
    this.reactLook = null;
    this.pendingOffsets.clear();
    this.nextOffset = null;
    this.lift = this.liftTarget = 0;
    this.offset.set(0, 0);
    this.camera.position.set(0.9, 1.25, 3.9);
    this.controls.target.set(0, 0.8, 0);
  }

  /**
   * How far below the creature's placement its lowest drawn point is (scene units, negative below): over the skin and
   * every rigblock, as posed now. Null before anything is drawn.
   * @returns {number | null}
   */
  drawnLowest() {
    const cr = this.creature;
    if (!cr) return null;
    this.holder.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let low = Infinity;
    cr.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible || !o.geometry?.attributes?.position) return;
      const pos = o.geometry.attributes.position;
      // Claws never bear weight (`AuthoredPart`'s `unplanted`): a foot stands on its pads.
      const unplanted = /** @type {Uint8Array | undefined} */ (o.userData.unplanted);
      // Every vertex of a part, every third of the skin (dense, and smooth at its lowest).
      const step = pos.count > 20000 ? 3 : 1;
      for (let i = 0; i < pos.count; i += step) {
        if (unplanted?.[i]) continue;
        if (o instanceof THREE.SkinnedMesh) o.getVertexPosition(i, v);
        else v.fromBufferAttribute(pos, i);
        v.applyMatrix4(o.matrixWorld);
        if (v.y < low) low = v.y;
      }
    });
    return Number.isFinite(low) ? low - this.holder.position.y : null;
  }

  /**
   * Where a newly opened body is held (the UI calls it after `setAnatomy`): its lowest point `low` (metres, the creature's
   * space) on the pedestal. A body with legs stands on them; a body without floats, its `low` being where a leg would
   * reach, so legs dropped on it reach down to the stone (as in Spore's editor).
   * @param {number} low
   * @param {boolean} standing whether `low` is the body's own feet (it then settles onto them as drawn)
   */
  standFor(low, standing) {
    this.liftTarget = PEDESTAL.height - low * this.scale;
    this.lift = this.liftTarget;
    this.settleOnDrawn = standing;
  }

  /** The dais's top in the creature's space (metres, z), where the body is held now or at another height. @param {number} [lift] */
  groundZ(lift = this.liftTarget) {
    return (PEDESTAL.height - lift) / this.scale;
  }

  /** A point of the creature's space in the scene, where the creature stands now. @param {Vec3} p @returns {Vec3} */
  toScene(p) {
    const s = this.scale;
    // The holder's quarter turn takes z up to y up.
    return [p[0] * s + this.offset.x, p[2] * s + this.liftTarget, -p[1] * s + this.offset.y];
  }

  /** A point of the scene in the creature's space, as it would stand at a place (x, z, height). @param {Vec3} q @param {[number, number, number]} place @returns {Vec3} */
  fromScene(q, place) {
    const s = this.scale;
    return [(q[0] - place[0]) / s, -(q[2] - place[1]) / s, (q[1] - place[2]) / s];
  }

  /**
   * Where each limb's sole is as drawn (metres, z in the creature's space), by the limb's index in `anatomy.parts`: the
   * lowest point of whatever is drawn under its foot (skin, rigblock, claws, digits), with nothing assumed about how any
   * part is drawn. Each drawn point under the body is given to the limb whose foot is nearest it across the ground, if it
   * lies below that limb's root and within a share of its reach of its foot.
   * @param {Anatomy} anatomy
   * @returns {Map<number, number>}
   */
  drawnSoles(anatomy) {
    /** @type {Map<number, number>} */
    const out = new Map();
    const cr = this.creature;
    if (!cr) return out;
    const feet = [];
    for (let i = 0; i < anatomy.parts.length; i++) {
      const p = anatomy.parts[i];
      if (p.kind !== "app" || p.joints.length < 2) continue;
      const end = p.rays.length ? p.fanOrigin : p.joints[p.joints.length - 1];
      const root = p.joints[0];
      const reach = Math.hypot(end[0] - root[0], end[1] - root[1], end[2] - root[2]);
      feet.push({ i, x: end[0], y: end[1], top: root[2], r2: (0.6 * reach) ** 2 });
    }
    if (!feet.length) return out;
    const top = Math.max(...feet.map((f) => f.top));
    this.holder.updateMatrixWorld(true);
    const toCreature = this.holder.matrixWorld.clone().invert();
    const v = new THREE.Vector3();
    cr.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible || !o.geometry?.attributes?.position) return;
      const pos = o.geometry.attributes.position;
      const unplanted = /** @type {Uint8Array | undefined} */ (o.userData.unplanted);
      const step = pos.count > 20000 ? 3 : 1;
      for (let k = 0; k < pos.count; k += step) {
        if (unplanted?.[k]) continue;
        if (o instanceof THREE.SkinnedMesh) o.getVertexPosition(k, v);
        else v.fromBufferAttribute(pos, k);
        v.applyMatrix4(o.matrixWorld).applyMatrix4(toCreature);
        if (v.z >= top) continue;
        let best = -1;
        let bestD = Infinity;
        for (const f of feet) {
          if (v.z >= f.top) continue;
          const d = (v.x - f.x) ** 2 + (v.y - f.y) ** 2;
          if (d < bestD && d <= f.r2) {
            bestD = d;
            best = f.i;
          }
        }
        if (best >= 0 && v.z < (out.get(best) ?? Infinity)) out.set(best, v.z);
      }
    });
    return out;
  }

  /** The finer mesh, and the idle animation, once the pointer rests. */
  settle() {
    return this.anatomy ? this.setAnatomy(this.anatomy, "refine") : Promise.resolve();
  }

  /**
   * @param {Anatomy} anatomy
   * @param {boolean} [still] the idle rig of the editor holds the body still; the test drive's walks
   */
  makeRig(anatomy, still = true, medium = "land") {
    try {
      return new BodyRig(this.creature?.anatomy === anatomy ? this.creature.rigAnatomy() : anatomy, physiologyOf(anatomy, medium), { medium, still });
    } catch {
      return null;
    }
  }

  /**
   * The rig that animates a body at rest in the editor (tentacles sway, wings stir), or null for a body on limbs. The
   * walker stands a body on its legs by its own reckoning (the body lifted to a stance, each leg folded to reach the
   * stone, each foot turned to it), which is a different pose from the one the player shaped: the balls then sat off the
   * drawn joints and a dragged leg kinked, its foot tilting off the ground. Such a body is shown exactly as its
   * anatomy has it, as Spore's editor does; only the test drive walks it.
   * @param {Anatomy} anatomy
   */
  idleRig(anatomy) {
    if (anatomy.parts.some((p) => p.kind === "app" && (p.planned || p.tags.includes("foot") || p.tags.includes("grasper")))) return null;
    return this.makeRig(anatomy);
  }

  /** @param {boolean} on */
  setIdle(on) {
    this.idle = on;
    if (!on) {
      this.rig = null;
      this.creature?.restPose();
    } else if (this.anatomy && this.creature?.body.visible) this.rig = this.idleRig(this.anatomy);
  }

  /** The creature's placement now, to read a drag's pointer in while the body rises under it. */
  creatureFrame() {
    this.holder.updateMatrixWorld(true);
    return this.holder.matrixWorld.clone();
  }

  /**
   * What the camera frames: from the pedestal's top to the creature's top (the body may float over the stone), its length
   * and width, in metres of the creature.
   * @param {Anatomy} an
   */
  framedExtent(an) {
    const bottom = Math.min(an.bounds.min[2], this.groundZ());
    return { bottom, height: an.bounds.max[2] - bottom, length: an.bounds.max[0] - an.bounds.min[0], width: an.bounds.max[1] - an.bounds.min[1] };
  }

  /**
   * Frame the creature again if what is shown has grown or shrunk a lot since it was framed. A leg dropped on a floating
   * body reaches down to the stone, so it changes nothing framed.
   */
  reframeIfOutgrown() {
    const an = this.anatomy;
    if (!an || !this.framed) return;
    const [h0, l0] = this.framed;
    const { height: h, length: l } = this.framedExtent(an);
    const big = Math.max(h0, l0 * 0.5);
    if (Math.abs(h - h0) > 0.25 * big || l > l0 * 1.25 || l < l0 * 0.7) this.frame();
  }

  /** Put the whole creature in view, from the pedestal up. */
  frame() {
    const an = this.anatomy;
    if (!an) return;
    const s = this.scale;
    const ext = this.framedExtent(an);
    const height = ext.height * s;
    const length = ext.length * s;
    const width = ext.width * s;
    this.framed = [ext.height, ext.length];
    // The diagonal of the body's side view: a floating body and the stone under it are framed together.
    const radius = Math.max(Math.hypot(height, length * 0.6), length * 0.8, width) * 0.5 + 0.25;
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const f = this.free;
    // It fits what is free of the canvas, up and across.
    const dist = Math.max(radius / (tan * Math.max(0.3, (h - f.top - f.bottom) / h)), radius / (tan * Math.max(0.15, (w - f.left - f.right) / h)));
    // On the creature where it stands (a spine drag may have moved it off the pedestal's middle).
    const mid = new THREE.Vector3((an.bounds.min[0] + an.bounds.max[0]) / 2, (an.bounds.min[1] + an.bounds.max[1]) / 2, 0).applyQuaternion(this.holder.quaternion).multiplyScalar(s);
    const target = new THREE.Vector3(this.offset.x + mid.x, this.liftTarget + ext.bottom * s + height * 0.46, this.offset.y + mid.z);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (!isFinite(dir.x) || dir.lengthSq() < 0.5) dir.set(0.22, 0.13, 0.97).normalize();
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
  }

  /**
   * Where the skin is under a screen point: its place in the creature's space and its outward normal, or null.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ point: Vec3, normal: Vec3, distance: number } | null}
   */
  pick(clientX, clientY) {
    const cr = this.creature;
    if (!cr || !cr.body.visible) return null;
    this.setRay(clientX, clientY);
    this.holder.updateMatrixWorld(true);
    const hits = this.raycaster.intersectObject(cr.body, false);
    if (!hits.length || !hits[0].face) return null;
    const p = cr.group.worldToLocal(hits[0].point.clone());
    const n = hits[0].face.normal.clone();
    return { point: [p.x, p.y, p.z], normal: [n.x, n.y, n.z], distance: hits[0].distance };
  }

  /**
   * The part a rigblock draws under a screen point, as drawn (`Rigblocks.ownerOnRay`), unless the body's skin is in
   * front of it by more than `slack` (creature units: a part seated on the skin meets the ray about where the skin
   * does), or null. A mesh pick: for presses and the wheel, not for every pointer move.
   * @param {number} clientX
   * @param {number} clientY
   * @param {number} slack
   * @returns {{ kind: "app" | "eye" | "mouth", slot: number, side: number } | null}
   */
  pickRigblock(clientX, clientY, slack) {
    const cr = this.creature;
    if (!cr || !cr.group.visible) return null;
    this.setRay(clientX, clientY);
    this.holder.updateMatrixWorld(true);
    const drawn = cr.rigblocks.ownerOnRay(this.raycaster);
    if (!drawn) return null;
    const skin = cr.body.visible ? this.raycaster.intersectObject(cr.body, false)[0] : undefined;
    const scale = cr.group.getWorldScale(new THREE.Vector3()).x;
    return !skin || drawn.distance <= skin.distance + slack * scale ? drawn.owner : null;
  }

  /** A mouth a rigblock draws, as its hinge and nose (`Rigblocks.mouthSpan`), or null. @param {number} slot */
  mouthSpan(slot) {
    return this.creature?.rigblocks.mouthSpan(slot) ?? null;
  }

  /** The parts the creature's rigblocks draw whole (mouths and eyes), by kind, slot and side. */
  rigblockParts() {
    return this.creature?.rigblocks.drawnWhole ?? [];
  }

  /**
   * @param {number} clientX
   * @param {number} clientY
   */
  setRay(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  /**
   * The pointer's ray in the creature's space.
   * @param {number} clientX
   * @param {number} clientY
   * @param {THREE.Matrix4 | null} [frame] the creature's placement to use (as it was when a drag began), not where it is now
   * @returns {{ origin: Vec3, dir: Vec3 }}
   */
  rayInCreature(clientX, clientY, frame = null) {
    this.setRay(clientX, clientY);
    this.holder.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(frame ?? this.holder.matrixWorld).invert();
    const o = this.raycaster.ray.origin.clone().applyMatrix4(inv);
    const d = this.raycaster.ray.direction.clone().transformDirection(inv);
    return { origin: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  /**
   * A point of the creature's space on the screen (CSS pixels from the canvas's top left), and whether it is in
   * front of the camera and not hidden behind the body.
   * @param {Vec3} p
   * @returns {{ x: number, y: number, visible: boolean }}
   */
  project(p) {
    const cr = this.creature;
    if (!cr) return { x: 0, y: 0, visible: false };
    const w = cr.group.localToWorld(new THREE.Vector3(...p));
    const v = w.clone().project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    const visible = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height, visible };
  }

  /** The distance from the camera to a point of the creature's space. @param {Vec3} p */
  depthOf(p) {
    const cr = this.creature;
    return cr ? this.camera.position.distanceTo(cr.group.localToWorld(new THREE.Vector3(...p))) : 0;
  }

  /**
   * Metres in the creature's space for a pixel at a point's depth.
   * @param {Vec3} p
   */
  metresPerPixel(p) {
    const d = this.depthOf(p);
    const h = 2 * d * Math.tan((this.camera.fov * Math.PI) / 360);
    return h / (this.canvas.clientHeight || 1) / this.scale;
  }

  /** The spine's pieces: a bone (`vertebraGeometry`) for each of the chain's vertebrae (the red arrows at its ends are handles). */
  buildSpineOverlay() {
    const bone = vertebraGeometry();
    const material = (/** @type {{ value: number }} */ lift) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, transparent: true, opacity: 0, fog: false });
      // The bones show through the trunk they lie in but not through what stands in front of it (an eye, a near leg): each
      // counts as standing where the body ends towards the camera (`liftBones`), its own depth pressed flat there.
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uLift = lift;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uLift;").replace("#include <project_vertex>", `#include <project_vertex>\nfloat far0 = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);\nfloat far = length(mvPosition.xyz);\nfloat shown = far0 - uLift + ${BONE_FLAT.toFixed(2)} * (far - far0);\nvec4 nearer = projectionMatrix * vec4(mvPosition.xyz * max(0.05, shown / far), 1.0);\ngl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
      };
      return m;
    };
    for (let i = 0; i < MAX_VERTEBRAE; i++) {
      const m = new THREE.Mesh(bone, material((this.boneLifts[i] = { value: 0 })));
      m.userData = { kind: "vertebra", index: i };
      this.boneMaterials.push(/** @type {THREE.MeshStandardMaterial} */ (m.material));
      m.renderOrder = 5;
      this.spine.add(m);
      this.vertebrae.push(m);
    }
    this.setHoverVertebra(-1);
  }

  /**
   * Stand the creature here when this anatomy's skin is shown (`setAnatomy`), not before.
   * @param {Anatomy} anatomy
   * @param {number} x
   * @param {number} z
   * @param {number} [lift] the height too, for a body that floats
   * @param {boolean} [free] stand it there even off the pedestal (a spine drag holds a vertebra under the pointer)
   */
  offsetOnShow(anatomy, x, z, lift, free = false) {
    this.pendingOffsets.set(anatomy, [x, z, lift, free]);
  }

  /**
   * Lay the overlay along an anatomy's back: the one whose skin is on show.
   * @param {Anatomy | null} [an]
   */
  placeSpineOverlay(an = this.anatomy) {
    if (!an) return;
    const frame = (/** @type {THREE.Mesh} */ m, /** @type {Vec3} */ p, /** @type {Vec3} */ tangent, /** @type {Vec3} */ up, /** @type {number} */ len, /** @type {number} */ wid, /** @type {number} */ thick) => {
      const x = new THREE.Vector3(...tangent);
      const z = new THREE.Vector3(...up);
      const y = new THREE.Vector3().crossVectors(z, x).normalize();
      z.crossVectors(x, y).normalize();
      m.position.set(...p);
      m.setRotationFromMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      m.scale.set(len, wid, thick);
    };
    // One bone on each vertebra of the chain (Spore's: the player drags these), along the top of the spine, square to it.
    const ch = an.vertebrae;
    const count = ch.count;
    let hw = 0;
    let hh = 0;
    for (let i = 0; i <= 10; i++) {
      const c = spinePoint(an, i / 10, 0);
      hw += c.width / 11;
      hh += c.depth / 11;
    }
    const rows = ch.points.slice(0, count).map((p, i) => {
      const a = ch.points[Math.max(0, i - 1)];
      const b = ch.points[Math.min(count - 1, i + 1)];
      const t = [b[0] - a[0], 0, b[2] - a[2]];
      const tl = Math.hypot(t[0], t[2]) || 1;
      const tangent = /** @type {Vec3} */ ([t[0] / tl, 0, t[2] / tl]);
      const up = /** @type {Vec3} */ ([tangent[2], 0, -tangent[0]]);
      // On the spine's own depth there (not the meshed skin, whose small bumps would set the bones bobbing).
      const { depth } = spinePoint(an, ch.u[i], 0);
      return { tangent, up, depth, top: /** @type {Vec3} */ ([p[0] + up[0] * depth * DORSAL, p[1], p[2] + up[2] * depth * DORSAL]) };
    });
    const between = (/** @type {number} */ i) => Math.hypot(rows[i + 1].top[0] - rows[i].top[0], rows[i + 1].top[2] - rows[i].top[2]);
    this.vertebrae.forEach((m, i) => {
      m.visible = i < count;
      if (i >= count) return;
      m.userData.u = ch.u[i];
      const { tangent, up, depth, top } = rows[i];
      // End to end with the next, a thin seam between them (along the back, where a bend spreads or crowds them), and as
      // stout as the body is there: heavy down the middle, slim at the ends.
      const room = ((i > 0 ? between(i - 1) : between(i)) + (i + 1 < count ? between(i) : between(i - 1))) / 2;
      const across = BONE_ACROSS * (0.35 * hh + 0.65 * depth);
      frame(m, top, tangent, up, Math.min(room * 0.95, 4 * hw), across, across);
    });
    const tail = spinePoint(an, 1, 0);
    // The nose's arrow stands just past the mouth, pointing the way the face looks (the head's own forward, tilted with
    // it), so it never hides the mouth and a lifted or lowered head does not leave it floating off the face.
    const noseOut = headDirToWorld(an, [1, 0, 0]);
    const fm = (an.mouths ?? [an.mouth]).find((m) => !m.frame && m.slot >= 0) ?? null;
    const span = fm ? this.mouthSpan(fm.slot) : null;
    const nose = an.spine.joints[0];
    // Past whatever mouth is drawn on the face, on the line the face looks along.
    const reach = span ? Math.max(0, (span[1][0] - nose[0]) * noseOut[0] + (span[1][2] - nose[2]) * noseOut[2]) : 0;
    const S = an.scale;
    const skin = an.spine.depths[0];
    const clear = 0.11 * S;
    /** Where each end's arrow stands and the way it points (the UI shows them as handles). */
    this.endAxes = {
      nose: { p: [nose[0] + noseOut[0] * (Math.max(reach, skin) + clear), nose[1], nose[2] + noseOut[2] * (Math.max(reach, skin) + clear)], out: noseOut },
      tail: { p: [tail.p[0] + tail.tangent[0] * (tail.depth + clear), tail.p[1], tail.p[2] + tail.tangent[2] * (tail.depth + clear)], out: tail.tangent },
    };
    this.rememberSpineRest(an);
  }

  /**
   * Note where each overlay piece sits against the spine bone it rides on, at rest, so that `followSpine` can carry it
   * with the bone while the body breathes and shifts (otherwise the vertebrae stand still as the trunk moves).
   * @param {Anatomy} an
   */
  rememberSpineRest(an) {
    const sp = an.spine;
    const boneAt = (/** @type {number} */ u) => {
      let k = 0;
      while (k + 1 < sp.bones.length && sp.u[k + 1] <= u) k++;
      return sp.bones[k];
    };
    /** @type {{ m: THREE.Object3D, bone: number, rest: THREE.Matrix4 }[]} */
    const pieces = [];
    this.vertebrae.forEach((m) => {
      if (!m.visible) return;
      m.updateMatrix();
      pieces.push({ m, bone: boneAt(m.userData.u), rest: m.matrix.clone() });
    });
    this.spineRest = { anatomy: an, pieces };
  }

  /** Carry the overlay with the posed spine bones (see `rememberSpineRest`). */
  followSpine() {
    const cr = this.creature;
    const r = this.spineRest;
    if (!cr || !r || cr.anatomy !== r.anatomy || cr.rest.length !== cr.bones.length) return;
    /** @type {Map<number, THREE.Matrix4>} */
    const moved = new Map();
    const one = new THREE.Vector3(1, 1, 1);
    const delta = (/** @type {number} */ k) => {
      let d = moved.get(k);
      if (!d) {
        const b = cr.bones[k];
        d = new THREE.Matrix4().compose(b.position, b.quaternion, one).multiply(cr.rest[k].clone().invert());
        moved.set(k, d);
      }
      return d;
    };
    for (const p of r.pieces) new THREE.Matrix4().multiplyMatrices(delta(p.bone), p.rest).decompose(p.m.position, p.m.quaternion, p.m.scale);
  }

  /**
   * How far each bone is lifted towards the camera to show through the trunk, from whichever side it is seen: as far as the
   * trunk reaches between them, end on as well as side on. A bone in front stays in front of those behind it.
   */
  liftBones() {
    const an = this.anatomy;
    if (!an) return;
    this.holder.updateMatrixWorld(true);
    const eye = this.holder.worldToLocal(this.camera.position.clone());
    const seen = this.vertebrae.flatMap((m, i) => {
      if (!m.visible) return [];
      const to = eye.clone().sub(m.position);
      const far = to.length();
      return [{ i, far, shown: far - Math.min(0.9 * far, trunkReach(an, m.position.toArray(), to.divideScalar(far).toArray())) }];
    });
    seen.sort((a, b) => b.far - a.far);
    seen.forEach((b, k) => {
      const behind = seen[k - 1];
      if (behind) b.shown = Math.min(b.shown, behind.shown - BONE_FLAT * (behind.far - b.far));
      this.boneLifts[b.i].value = (b.far - b.shown) * this.scale;
    });
  }

  /** @param {boolean} on */
  showSpine(on) {
    this.spineOn = on;
  }

  /**
   * The vertebra whose plate is under a screen point, or -1: the nearest whose middle is within its own size on the screen,
   * with a few pixels to spare, so a thin plate is as easy to take hold of as a thick one.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {number}
   */
  vertebraAt(clientX, clientY) {
    if (!this.spineOn) return -1;
    const r = this.canvas.getBoundingClientRect();
    this.holder.updateMatrixWorld(true);
    let best = -1;
    let low = Infinity;
    const v = new THREE.Vector3();
    this.vertebrae.forEach((m, i) => {
      if (!m.visible) return;
      const at = v.setFromMatrixPosition(m.matrixWorld).project(this.camera);
      const x = r.left + ((at.x + 1) / 2) * r.width;
      const y = r.top + ((1 - at.y) / 2) * r.height;
      const half = (0.5 * Math.max(m.scale.x, m.scale.z)) / this.metresPerPixel(/** @type {Vec3} */ (m.position.toArray()));
      const d = Math.hypot(clientX - x, clientY - y);
      if (d < low && d < Math.max(13, half * 1.25)) {
        low = d;
        best = i;
      }
    });
    return best;
  }

  /**
   * Show a part alone under the pointer, as it is dragged in from the palette (Spore's editor shows the part floating
   * there until it reaches the body), or hide it with null. The part is meshed once a drag; moving it is free.
   * @param {{ anatomy: Anatomy, centre: Vec3, size: number, mouth?: boolean } | null} part from `partAlone` (a mouth
   *   is drawn alone, with no flesh to mesh)
   * @param {string} [key] names the part and its paint, so its mesh is kept for the next time (`warmGhost`)
   */
  setGhost(part, key) {
    if (this.ghost) {
      this.ghost.holder.visible = false;
      this.ghost = null;
    }
    if (!part) return;
    const { holder, mesh } = this.ghostBody(part.anatomy);
    mesh.appearance = { noMouth: !part.mouth };
    // At the size it will have on this body: a part's size goes with its body's scale.
    holder.scale.setScalar(this.scale * (this.anatomy ? this.anatomy.scale / part.anatomy.scale : 1));
    mesh.setAnatomy(part.anatomy);
    mesh.restPose();
    mesh.body.visible = false;
    holder.visible = false;
    const ghost = { holder, mesh, centre: part.centre, shown: false, bare: !!part.mouth, size: part.size };
    this.ghost = ghost;
    if (part.mouth) return;
    void this.ghostMesh(part.anatomy, key, true).then((m) => {
      if (this.ghost !== ghost) return;
      mesh.setSkin(m);
      ghost.bare = true;
      holder.visible = ghost.shown;
    });
  }

  /** The one body that floating parts are drawn with, on its own layer. @param {Anatomy} anatomy any, the first time */
  ghostBody(anatomy) {
    if (!this.floating) {
      const holder = new THREE.Group();
      holder.rotation.x = -Math.PI / 2;
      const mesh = new CreatureMesh(anatomy, { look: { noMouth: true } });
      holder.add(mesh.group);
      holder.visible = false;
      // A warm glow behind it, as Spore lit a part in hand and off the body.
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), depthWrite: false, transparent: true, toneMapped: false }));
      glow.renderOrder = -1;
      this.ghostLayerOn().scene.add(glow, holder);
      this.floating = { holder, mesh, glow };
    }
    this.fitGhostLayer();
    return this.floating;
  }

  /**
   * Make ready to drag parts in, a little at each idle moment: the floating part's layer, and the meshes of the rigblocks
   * the palette shows, for it and for the creature.
   * @param {readonly string[]} ids
   * @returns {boolean} whether there may be more to do
   */
  warmParts(ids) {
    const cr = this.creature;
    if (!cr) return true;
    const first = !this.floating;
    const { mesh } = this.ghostBody(cr.anatomy);
    if (first) {
      const gl = this.ghostLayerOn();
      gl.renderer.compile(gl.scene, this.camera);
      return true;
    }
    return mesh.rigblocks.warm(ids) || cr.rigblocks.warm(ids);
  }

  /**
   * Mesh a floating part ahead of its drag (the UI does so for the tiles on show), so it is ready when picked up.
   * @param {Anatomy} anatomy
   * @param {string} key
   */
  warmGhost(anatomy, key) {
    void this.ghostMesh(anatomy, key, false);
  }

  /** Whether a floating part's mesh is kept or on its way. @param {string} key */
  hasGhost(key) {
    return this.ghostCache.has(key);
  }

  /**
   * A floating part's draft mesh: the kept one, or one queued (first when it is wanted now).
   * @param {Anatomy} anatomy
   * @param {string | undefined} key
   * @param {boolean} urgent
   * @returns {Promise<import("./mesh-job.js").SkinMesh>}
   */
  ghostMesh(anatomy, key, urgent) {
    const kept = key ? this.ghostCache.get(key) : undefined;
    if (kept) {
      // Wanted now: move it to the front if it is still waiting.
      if (urgent) {
        const i = this.ghostJobs.findIndex((j) => j.anatomy === anatomy || /** @type {any} */ (j).key === key);
        if (i > 0) this.ghostJobs.unshift(...this.ghostJobs.splice(i, 1));
      }
      return kept;
    }
    /** @type {Promise<import("./mesh-job.js").SkinMesh>} */
    const job = new Promise((resolve) => {
      const entry = /** @type {any} */ ({ anatomy, resolve, key });
      if (urgent) this.ghostJobs.unshift(entry);
      else this.ghostJobs.push(entry);
    });
    if (key) {
      this.ghostCache.set(key, job);
      // Kept for the parts of a few tabs; the oldest go first.
      while (this.ghostCache.size > 160) this.ghostCache.delete(/** @type {string} */ (this.ghostCache.keys().next().value));
    }
    this.pumpGhosts();
    return job;
  }

  /** Mesh the next floating part, one at a time, so the worker never drops one for a newer. */
  pumpGhosts() {
    if (this.ghostBusy || this.disposed) return;
    const next = this.ghostJobs.shift();
    if (!next) return;
    this.ghostBusy = true;
    this.ghostClient ??= new MeshClient();
    void this.ghostClient.mesh(next.anatomy, "draft").then((m) => {
      next.resolve(m);
      this.ghostBusy = false;
      this.pumpGhosts();
    });
  }

  /** The layer the floating part is drawn on, made the first time and laid over the creature's canvas. */
  ghostLayerOn() {
    if (!this.ghostLayer) {
      const canvas = document.createElement("canvas");
      canvas.className = "ce-ghost-layer";
      // Over every panel, and never in the pointer's way.
      canvas.style.cssText = "position:fixed;pointer-events:none;z-index:1000;left:0;top:0;";
      document.body.append(canvas);
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(this.renderer.getPixelRatio());
      renderer.toneMapping = this.renderer.toneMapping;
      renderer.toneMappingExposure = this.renderer.toneMappingExposure;
      renderer.setClearColor(0x000000, 0);
      const scene = new THREE.Scene();
      // Lit as the creature is.
      for (const light of this.scene.children) if (light instanceof THREE.Light) scene.add(light.clone());
      this.ghostLayer = { canvas, renderer, scene, drawn: false };
    }
    this.fitGhostLayer();
    return this.ghostLayer;
  }

  /** The ghost layer covers exactly the creature's canvas, so the creature's camera draws on it. */
  fitGhostLayer() {
    const gl = this.ghostLayer;
    if (!gl) return;
    const r = this.canvas.getBoundingClientRect();
    gl.canvas.style.left = `${r.left}px`;
    gl.canvas.style.top = `${r.top}px`;
    gl.canvas.style.width = `${r.width}px`;
    gl.canvas.style.height = `${r.height}px`;
    gl.renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
  }

  /**
   * Put the floating part under the pointer, as far from the camera as the creature is, or hide it.
   * @param {number | null} clientX null hides it
   * @param {number} [clientY]
   */
  moveGhost(clientX, clientY = 0) {
    const g = this.ghost;
    if (!g) return;
    g.shown = clientX !== null;
    g.holder.visible = g.shown && g.bare;
    if (clientX === null) return;
    this.setRay(clientX, clientY);
    const ray = this.raycaster.ray;
    const depth = this.camera.position.distanceTo(this.holder.getWorldPosition(new THREE.Vector3()));
    const at = ray.origin.clone().addScaledVector(ray.direction, depth);
    g.holder.position.set(0, 0, 0);
    g.holder.updateMatrixWorld(true);
    const centre = g.holder.localToWorld(new THREE.Vector3(...g.centre));
    // Lit like the creature.
    g.mesh.setLight(this.rim.position.clone().normalize().negate(), this.camera);
    g.holder.position.copy(at).sub(centre);
    const glow = this.floating?.glow;
    if (glow) {
      glow.position.copy(at).addScaledVector(ray.direction, 0.6);
      glow.scale.setScalar(2.6 * Math.min(0.55, Math.max(0.16, g.size * g.holder.scale.x)));
    }
  }

  /** Light up one vertebra, or none (-1). @param {number} index */
  setHoverVertebra(index) {
    this.boneMaterials.forEach((m, i) => {
      const look = i === index ? BONE.lit : BONE.rest;
      m.color.setHex(look.colour);
      m.emissive.setHex(look.colour);
      m.emissiveIntensity = look.glow;
    });
  }

  /**
   * The camera's right and up directions in the creature's space.
   * @returns {{ right: Vec3, up: Vec3 }}
   */
  screenAxes() {
    this.holder.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.holder.matrixWorld).invert();
    const right = new THREE.Vector3(1, 0, 0).transformDirection(this.camera.matrixWorld).transformDirection(inv);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(this.camera.matrixWorld).transformDirection(inv);
    return { right: [right.x, right.y, right.z], up: [up.x, up.y, up.z] };
  }

  /**
   * Where a screen point meets the pedestal's top (scene units), or null.
   * @param {number} clientX
   * @param {number} clientY
   */
  groundPoint(clientX, clientY) {
    this.setRay(clientX, clientY);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PEDESTAL.height);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p) ? p : null;
  }

  /**
   * Where a screen point meets the plane through the creature that faces the camera (scene units), or null. Dragging
   * the body along it moves it up, down and across the screen as the pointer goes, as in Spore.
   * @param {number} clientX
   * @param {number} clientY
   */
  cameraPlanePoint(clientX, clientY) {
    this.setRay(clientX, clientY);
    const n = this.camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, this.holder.position);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p) ? p : null;
  }

  /** The lowest height the creature may be held at: its lowest drawn point on the stone. */
  restHeight() {
    const low = this.drawnLowest();
    return low === null ? this.liftTarget : PEDESTAL.height - low;
  }

  /**
   * Hold the creature at a place in space: across the pedestal (as `moveCreature`) and up or down, never lower than
   * `lowest` (the height at which its lowest drawn point touches the stone).
   * @param {number} x
   * @param {number} y height of the creature's placement above the scene's floor
   * @param {number} z
   * @param {number} lowest
   */
  floatCreature(x, y, z, lowest) {
    this.moveCreature(x, z);
    const top = PEDESTAL.height + SHOWN_LENGTH * 2.2;
    this.liftTarget = Math.max(lowest, Math.min(top, y));
    this.lift = this.liftTarget;
  }

  /**
   * Stand the creature somewhere on the pedestal (or anywhere, `free`).
   * @param {number} x
   * @param {number} z
   * @param {boolean} [free]
   */
  moveCreature(x, z, free = false) {
    const r = Math.hypot(x, z);
    const max = PEDESTAL.radius * 0.8;
    const k = r > max && !free ? max / r : 1;
    this.offset.set(x * k, z * k);
  }

  loop() {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    // Closed, it costs nothing: whatever it was opened from needs the graphics card.
    if (!this.canvas.clientWidth) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.lift += (this.liftTarget - this.lift) * Math.min(1, dt * 9);
    this.holder.position.set(this.offset.x, this.lift, this.offset.y);
    this.controls.update();
    const cr = this.creature;
    if (this.drive && cr) this.driveFrame(dt);
    else if (cr) {
      // While the body is being worked on (a drag's preview, a part floating in from the palette) its parts hold still; at
      // rest they fidget now and then.
      const holding = this.previewing || !!this.ghost?.holder.visible;
      if (holding && this.partAnim.busy) this.partAnim.halt();
      const ports = this.partAnim.update(dt, { fidget: this.idle && !holding });
      if (this.rig) {
        this.rig.update(dt, this.gazeInput());
        cr.setPose(this.rig.positions, this.rig.rotations, this.rig.gaze, ports);
        if (this.spine.visible) this.followSpine();
      } else if (!this.stillGaze(dt, cr, ports) && (ports.size || this.portsShown)) cr.setPorts(ports);
      this.portsShown = ports.size > 0;
      cr.setLight(this.rim.position.clone().normalize().negate(), this.camera);
    }
    if (this.spine.visible) this.liftBones();
    this.renderer.render(this.scene, this.camera);
    this.drawMarks(dt);
    const gl = this.ghostLayer;
    if (gl) {
      // The floating part, over the panels; cleared once when it goes.
      const showing = !!this.ghost?.holder.visible;
      if (this.floating) this.floating.glow.visible = showing;
      if (showing || gl.drawn) gl.renderer.render(gl.scene, this.camera);
      gl.drawn = showing;
    }
    this.frames++;
    for (const f of this.frameHooks) f();
  }

  /** The marks and handles over the scene just drawn. @param {number} dt */
  drawMarks(dt) {
    const cr = this.creature;
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const spine = this.spineOn && !this.drive ? 1 : 0;
    this.spineAlpha += Math.max(-dt / SPINE_FADE, Math.min(dt / SPINE_FADE, spine - this.spineAlpha));
    this.spine.visible = this.spineAlpha > 0;
    this.boneMaterials.forEach((m) => (m.opacity = this.spineAlpha));
    if (!cr || this.drive) return;
    this.holder.updateMatrixWorld(true);
    this.renderer.autoClear = false;
    this.marks.render(this.renderer, this.camera, cr, w, h);
    this.handles.hidden = this.turning;
    this.handles.update(dt, this.camera, this.holder.matrixWorld, this.scale, w, h);
    this.handles.render(this.renderer, this.camera);
    this.renderer.autoClear = true;
  }

  /**
   * The part of the creature drawn at a screen point (`EditorHighlight.pick`): an eye, a mouth, a limb, its end (a foot or
   * hand), or the torso; or null.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {import("./editor-highlight.js").Owner | null}
   */
  partAt(clientX, clientY) {
    const cr = this.creature;
    if (!cr) return null;
    const r = this.canvas.getBoundingClientRect();
    return this.marks.pick(this.renderer, this.camera, cr, clientX - r.left, clientY - r.top, r.width, r.height);
  }

  // ---- Test drive ------------------------------------------------------------------------------------------------

  /** Whether the body is being driven about a field (`startDrive`). */
  get driving() {
    return !!this.drive;
  }

  /**
   * Test drive, as in Spore's editor: the pedestal gives way to a field and the body is walked about it with the keys
   * (W and S forward and back, A and D turn, Space bites), the camera following. The same rig that idles it here
   * walks it; nothing is opened in another page.
   * @param {"land" | "water"} [medium] a field to walk, or open water to swim (Q and E rise and sink)
   * @returns {boolean} whether it started
   */
  startDrive(medium = "land") {
    const cr = this.creature;
    const an = this.anatomy;
    if (this.drive || !cr || !an) return false;
    const rig = this.makeRig(an, false, medium);
    if (!rig) return false;
    const water = medium === "water";
    const sky = new THREE.Color(water ? 0x2f7f9c : 0x9cc4d4);
    const env = water ? this.makeSeabed() : this.makeField();
    // The field is the ground the rig stands the feet on (from each foot's plan: its pads, never its claws), so what is
    // drawn at the moment the drive starts (a claw curled by a fidget) cannot move it. A body with no feet floats or
    // crawls, and its ground is its lowest drawn point.
    const low = rig.feet.length && !water ? rig.groundZ * this.scale : this.drawnLowest();
    env.position.y = (low === null ? PEDESTAL.height : this.lift + low) - (water ? SEABED_DEPTH : 0);
    this.scene.add(env);
    this.glade.visible = false;
    const keys = new Set();
    const drive = {
      env,
      medium,
      keys,
      bite: false,
      /** @type {AnimPlayer | null} */
      player: null,
      /** An action a key asked for, played on the next frame. @type {string | null} */
      action: null,
      /** Seconds the creature has stood, and how long it stands before an idle. */
      still: 0,
      idleIn: IDLE_EVERY,
      psi: 0,
      saved: { position: this.camera.position.clone(), target: this.controls.target.clone(), background: this.scene.background, fog: this.scene.fog, minDistance: this.controls.minDistance, maxPolarAngle: this.controls.maxPolarAngle },
      off: () => {},
    };
    const down = (/** @type {KeyboardEvent} */ e) => {
      const k = e.key.toLowerCase();
      if (!["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", " ", ...Object.keys(DRIVE_ACTIONS)].includes(k)) return;
      e.preventDefault();
      if (k === " ") drive.bite = true;
      else if (DRIVE_ACTIONS[k]) {
        if (!e.repeat) drive.action = DRIVE_ACTIONS[k];
      } else keys.add(k);
    };
    const up = (/** @type {KeyboardEvent} */ e) => keys.delete(e.key.toLowerCase());
    const blur = () => keys.clear();
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", blur);
    drive.off = () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", blur);
    };
    this.drive = drive;
    this.rig = rig;
    this.scene.background = sky;
    this.scene.fog = new THREE.FogExp2(sky.getHex(), water ? 0.12 : 0.035);
    this.controls.minDistance = 1.2;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    rig.update(0.0001, {});
    cr.setPose(rig.positions, rig.rotations);
    // Behind, to a side and above, looking at the body's middle.
    const focus = this.focusWorld();
    this.controls.target.copy(focus);
    this.camera.position.copy(focus).add(new THREE.Vector3(-4.2, 1.6, 2.2));
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    return true;
  }

  /** Back to the pedestal and the idle body. */
  stopDrive() {
    const d = this.drive;
    if (!d) return;
    d.off();
    this.drive = null;
    this.scene.remove(d.env);
    d.env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = /** @type {THREE.Material | THREE.Material[]} */ (o.material);
        for (const mat of Array.isArray(m) ? m : [m]) mat.dispose();
      }
    });
    this.scene.fog = d.saved.fog;
    this.scene.background = d.saved.background;
    this.glade.visible = true;
    this.controls.minDistance = d.saved.minDistance;
    this.controls.maxPolarAngle = d.saved.maxPolarAngle;
    this.camera.position.copy(d.saved.position);
    this.controls.target.copy(d.saved.target);
    this.controls.update();
    this.key.position.set(1.1, 6, 2.2);
    this.key.target.position.set(0, 0, 0);
    this.rig = this.idle && this.anatomy ? this.idleRig(this.anatomy) : null;
    this.creature?.restPose();
  }

  /** The middle of the body's spine in the scene while driving, which the camera looks at and the light follows. */
  focusWorld() {
    this.holder.updateMatrixWorld(true);
    const r = this.rig;
    const v = new THREE.Vector3();
    const bones = r?.spineBones ?? [];
    if (r && bones.length) {
      for (const b of bones) v.add(new THREE.Vector3(r.positions[b * 3], r.positions[b * 3 + 1], r.positions[b * 3 + 2]));
      v.multiplyScalar(1 / bones.length);
    }
    return v.applyMatrix4(this.holder.matrixWorld);
  }

  /**
   * The authored parts' ports while driving: the clips' (a snarl, a grip, a squint; not the jaw's opening, which the rig
   * already turns), with the parts' own fidgets on top while the creature stands, and the stride's toe curl on each
   * authored foot in its swing.
   * @param {number} dt
   * @param {Record<string, number>} clipPorts
   * @param {boolean} moving
   * @returns {ReadonlyMap<string, Record<string, number>> | null}
   */
  drivePorts(dt, clipPorts, moving) {
    const own = this.partAnim.update(dt, { fidget: !moving });
    const { open, ...shared } = clipPorts;
    const anyShared = Object.keys(shared).length > 0;
    const gait = this.creature && this.rig?.stride ? this.creature.toeCurlPorts(this.rig.stride.feet) : new Map();
    // The rig's hands closing (`hand.close`, a clip's grip or their slow idle open and close) on the authored hands.
    const hands = this.creature && this.rig ? this.creature.gripPorts(this.rig.grips) : new Map();
    if (!anyShared && !own.size && !gait.size && !hands.size) return null;
    /** @type {Map<string, Record<string, number>>} */
    const out = new Map();
    for (const p of this.creature?.animatedParts ?? []) {
      const mine = own.get(p.key);
      const step = { ...gait.get(p.key), ...hands.get(p.key) };
      // A clip's or fidget's own toe curl or grip wins over the step's and the rig's.
      if (anyShared || mine || Object.keys(step).length) out.set(p.key, { ...step, ...shared, ...mine });
    }
    return out;
  }

  /**
   * One frame of the drive: walk the rig by the keys, pose the body, carry the camera and the light along with the body.
   * @param {number} dt
   */
  driveFrame(dt) {
    const d = /** @type {NonNullable<EditorView["drive"]>} */ (this.drive);
    const cr = /** @type {CreatureMesh} */ (this.creature);
    if (!this.rig && this.anatomy) this.rig = this.makeRig(this.anatomy, false, d.medium);
    const rig = this.rig;
    if (!rig) return;
    const k = d.keys;
    const held = (/** @type {string[]} */ ...ks) => ks.some((q) => k.has(q));
    const throttle = (held("w", "arrowup") ? 1 : 0) - (held("s", "arrowdown") ? 1 : 0);
    const steer = (held("a", "arrowleft") ? 1 : 0) - (held("d", "arrowright") ? 1 : 0);
    // What the creature does besides moving (`animation-clips.md`): breathing always, an idle now and then once it has
    // stood a while, and the actions the keys ask for. A clip that plants the feet holds the walk until it ends.
    if (!d.player || d.player.rig !== rig) {
      d.player = new AnimPlayer(rig, { seed: 11 });
      d.player.play("breathe");
    }
    const player = d.player;
    if (d.action) {
      player.play(d.action);
      d.action = null;
    }
    const moving = throttle !== 0 || steer !== 0 || Math.abs(rig.speed) > 0.05 * rig.L;
    if (moving) {
      d.still = 0;
      if (player.playing("idle")) player.stop("idle");
    } else if ((d.still += dt) > d.idleIn && !player.busy) {
      player.play("idle");
      d.still = 0;
      d.idleIn = IDLE_EVERY + IDLE_SPREAD * this.partAnim.rng.next();
    }
    const anim = player.update(dt);
    const free = anim.legs === "locomote";
    rig.update(dt, {
      throttle: free ? throttle : 0,
      steer: free ? steer : 0,
      rise: d.medium === "water" ? (held("e") ? 1 : 0) - (held("q") ? 1 : 0) : 0,
      bite: d.bite,
      viewer: this.gazeInput().viewer,
      anim,
    });
    d.bite = false;
    cr.setPose(rig.positions, rig.rotations, rig.gaze, this.drivePorts(dt, anim.ports, moving));
    // The camera keeps its place about the body, and turns with the body, so a turn is followed.
    const head = this.focusWorld();
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rig.psi - d.psi);
    d.psi = rig.psi;
    this.controls.target.copy(head);
    this.camera.position.copy(head).add(offset);
    this.key.position.copy(head).add(new THREE.Vector3(2.5, 5, 3.5));
    this.key.target.position.copy(head);
    // The plain follows the body, a whole tile at a time, so there is always ground under it and the mottling never slides.
    const plain = /** @type {THREE.Object3D} */ (d.env.userData.plain);
    plain.position.x = Math.round(head.x / FIELD_CELL) * FIELD_CELL;
    plain.position.z = Math.round(head.z / FIELD_CELL) * FIELD_CELL;
  }

  /**
   * The sea floor under open water: a sandy plain that follows the body a tile at a time, a few ridges of pebbles, and the
   * water itself as the fog (the sky and fog are the water's colour). Its origin is its floor.
   * @returns {THREE.Group}
   */
  makeSeabed() {
    const env = new THREE.Group();
    const tex = mottleTexture();
    tex.repeat.set(FIELD_RADIUS / 2, FIELD_RADIUS / 2);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(FIELD_RADIUS, 64), new THREE.MeshStandardMaterial({ map: tex, color: 0xd9c9a0, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    env.add(floor);
    env.userData.plain = floor;
    const rnd = lcg(23);
    const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x8a9a96, roughness: 0.9, flatShading: true }), 300);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 300; i++) {
      const size = 0.03 + rnd() * rnd() * 0.16;
      q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
      m4.compose(new THREE.Vector3((rnd() - 0.5) * FIELD_RADIUS * 1.4, size * 0.2, (rnd() - 0.5) * FIELD_RADIUS * 1.4), q, new THREE.Vector3(size * (1 + rnd()), size * (1 + rnd()), size * 0.7));
      stones.setMatrixAt(i, m4);
    }
    stones.castShadow = true;
    env.add(stones);
    return env;
  }

  /**
   * The field the body is driven on: a mottled green plain that follows the body a tile at a time (so it never ends), with
   * pebbles and tufts scattered over the ground round the start. Its origin is its ground.
   * @returns {THREE.Group}
   */
  makeField() {
    const env = new THREE.Group();
    const tex = mottleTexture();
    tex.repeat.set(FIELD_RADIUS / 2, FIELD_RADIUS / 2);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(FIELD_RADIUS, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    env.add(ground);
    env.userData.plain = ground;
    const rnd = lcg(11);
    const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x9a9a8c, roughness: 0.9, flatShading: true }), 420);
    const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.4, 6, 1), new THREE.MeshStandardMaterial({ color: 0x4e8a3c, roughness: 0.8 }), 900);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scatter = (/** @type {THREE.InstancedMesh} */ mesh, /** @type {number} */ n, /** @type {(r: () => number) => [number, number, number, number]} */ one) => {
      for (let i = 0; i < n; i++) {
        const [x, z, size, lift] = one(rnd);
        q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
        m4.compose(new THREE.Vector3(x, lift * size, z), q, new THREE.Vector3(size * (1 + rnd()), size * (1 + rnd()), size * 0.7 * (1 + rnd() * 0.3)));
        mesh.setMatrixAt(i, m4);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    };
    scatter(pebbles, 420, (r) => [(r() - 0.5) * FIELD_RADIUS * 1.4, (r() - 0.5) * FIELD_RADIUS * 1.4, 0.025 + r() * r() * 0.12, 0.2]);
    for (let i = 0; i < 900; i++) {
      const size = 0.02 + rnd() * 0.04;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3));
      m4.compose(new THREE.Vector3((rnd() - 0.5) * FIELD_RADIUS * 1.4, size * 1.2, (rnd() - 0.5) * FIELD_RADIUS * 1.4), q, new THREE.Vector3(size, size * (1 + rnd()), size));
      tufts.setMatrixAt(i, m4);
    }
    tufts.castShadow = true;
    env.add(pebbles, tufts);
    return env;
  }

  dispose() {
    this.disposed = true;
    this.drive?.off();
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onGazePointer);
    this.canvas.removeEventListener("pointerleave", this.onGazeLeave);
    this.controls.dispose();
    this.handles.dispose();
    this.marks.dispose();
    this.creature?.dispose();
    this.renderer.dispose();
    this.floating?.mesh.dispose();
    this.ghostClient?.worker?.terminate();
    this.client.worker?.terminate();
    if (this.ghostLayer) {
      this.ghostLayer.renderer.dispose();
      this.ghostLayer.canvas.remove();
      this.ghostLayer = null;
    }
  }
}

/** A soft round glow, amber. */
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, "rgba(255, 176, 72, 0.75)");
  r.addColorStop(0.45, "rgba(255, 132, 44, 0.36)");
  r.addColorStop(1, "rgba(255, 110, 30, 0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A small deterministic generator for scattering the field's pebbles and tufts. @param {number} seed */
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** A mottled green plain, drawn once on a small canvas and repeated. */
function mottleTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  g.fillStyle = "#6f9a54";
  g.fillRect(0, 0, 128, 128);
  const rnd = lcg(5);
  for (const col of ["#82ab5c", "#5b8446", "#8c9a5a", "#a08c62", "#6f9a54"]) {
    g.fillStyle = col;
    for (let i = 0; i < 26; i++) {
      const x = rnd() * 128;
      const y = rnd() * 128;
      const r = 4 + rnd() * 14;
      g.globalAlpha = 0.35;
      // Drawn at the edges too, so the tile repeats without a seam.
      for (const dx of [-128, 0, 128]) for (const dy of [-128, 0, 128]) {
        g.beginPath();
        g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
