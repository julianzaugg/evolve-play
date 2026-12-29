// @ts-check
// The palette's pictures: every piece in white clay, as Spore showed its blocks, drawn once by a small renderer of
// their own that is let go of when the last is done.

import * as THREE from "three";
import { finishIndex } from "../../core/build/finishes.js";
import { PaintedKit, finishMaterial } from "./finish.js";
import { MAIN, SECOND } from "./maker.js";
import { atRest, glassMaterial } from "./piece-mesh.js";

/** @typedef {import("../../core/build/pieces.js").Piece} Piece */
/** @typedef {import("../../core/build/pieces.js").PieceKind} PieceKind */

const SIZE = 168;
const WHITE = new THREE.Color(0xf2f1ec);
const GREY = new THREE.Color(0xc9cbc9);
const GLOW = new THREE.Color(0xffc35a);

function lit() {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
  const sky = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a48, 1.5);
  sun.position.set(2, 5, 4);
  return scene.add(sun, sky);
}

/** The scene of one piece. @param {PieceKind} k @param {(p: Piece) => import("./maker.js").PartMesh} meshOf */
function sceneOf(k, meshOf) {
  /** @type {Piece} */
  const p = { id: 0, kind: k.kind, at: [0, 0, 0], turn: [0, 0, 0, 1], size: k.loft ? k.usual : [1, 1, 1], form: [0, 0, 0], sym: 0, on: -1 };
  const mesh = meshOf(p);
  const scene = lit();
  const paint = (/** @type {import("./finish.js").Coat} */ c) => (c.main === MAIN ? { ...c, main: WHITE } : c.main === SECOND ? { ...c, main: GREY, finish: 0 } : c.finish === 22 ? { ...c, main: GLOW } : c);
  const g = new PaintedKit().addKit(atRest(mesh), new THREE.Matrix4(), paint).build();
  scene.add(new THREE.Mesh(g, finishMaterial({ clay: true })));
  for (const pane of mesh.glass) scene.add(new THREE.Mesh(pane, glassMaterial()));
  return scene;
}

export class PiecePictures {
  constructor() {
    /** @type {Map<string, HTMLCanvasElement>} */
    this.done = new Map();
    /** @type {THREE.WebGLRenderer | null} */
    this.renderer = null;
  }

  /** @param {string} key @param {() => THREE.Scene} make @param {THREE.Vector3} from @param {number} [away] */
  draw(key, make, from, away = 4.6) {
    const had = this.done.get(key);
    if (had) return had;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.renderer.setSize(SIZE, SIZE, false);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
    }
    const scene = make();
    const ball = new THREE.Box3().setFromObject(scene).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 100);
    camera.position.copy(ball.center).addScaledVector(from.normalize(), ball.radius * away);
    camera.lookAt(ball.center);
    this.renderer.render(scene, camera);
    const out = document.createElement("canvas");
    out.width = out.height = SIZE;
    /** @type {CanvasRenderingContext2D} */ (out.getContext("2d")).drawImage(this.renderer.domElement, 0, 0);
    // Glass shares its geometry with the parts that will be used: only the merged body is let go.
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && !(/** @type {THREE.Material} */ (o.material).opacity < 1)) o.geometry.dispose();
    });
    this.done.set(key, out);
    return out;
  }

  /** @param {PieceKind} k @param {(p: Piece) => import("./maker.js").PartMesh} meshOf */
  of(k, meshOf) {
    return this.draw(k.kind, () => sceneOf(k, meshOf), k.seat === "wing" ? new THREE.Vector3(0.75, 0.95, 0.75) : new THREE.Vector3(0.62, 0.5, 1));
  }

  /** A ball in a finish. @param {string} finish @param {number} main @param {number} second */
  finish(finish, main, second) {
    return this.draw(`finish/${finish}/${main}/${second}`, () => {
      const scene = lit();
      const coat = { main: new THREE.Color(main), second: new THREE.Color(second), finish: finishIndex(finish) };
      scene.add(new THREE.Mesh(new PaintedKit().add(new THREE.SphereGeometry(0.5, 48, 32), coat).build(), finishMaterial()));
      return scene;
    }, new THREE.Vector3(0.7, 0.45, 1), 5.2);
  }

  /** A whole design. @param {string} key says which it is @param {() => THREE.Object3D} make @param {number} [away] */
  whole(key, make, away = 3.3) {
    return this.draw(`whole/${key}`, () => lit().add(make()), new THREE.Vector3(0.85, 0.5, 1), away);
  }

  /** Nothing more to draw for now. */
  rest() {
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }
}
