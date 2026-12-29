// @ts-check
// The page of random creatures that walk, and take, carry and use things (spikes/creature-moves.html, which has the address
// options and the debug hook): one tile each, all moving at once; press one to look round it.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PLAN_KEYS, PLANS, TENTACLES, randomBody } from "./shared/random-bodies.js";
import { DESIGN_KEYS, stageBody } from "./shared/stage-bodies.js";
import { MovingBody } from "./creature-moves-body.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const params = new URLSearchParams(location.search);
const PER_PAGE = 8;

/** Random builds, or with `of=stage` the Creature stage's own designs. */
const STAGE = params.get("of") === "stage";
const KEYS = STAGE ? DESIGN_KEYS : PLAN_KEYS;

const state = {
  seed: params.get("seed") ?? "a",
  page: Number(params.get("page") ?? 0),
  do: params.get("do") ?? (STAGE ? "walk" : "all"),
  one: KEYS.includes(params.get("one") ?? "") ? /** @type {string} */ (params.get("one")) : "",
  bones: params.get("bones") === "1",
  slow: params.get("slow") === "1",
  water: params.get("water") === "1",
  tentacle: TENTACLES.includes(params.get("tentacle") ?? "") ? /** @type {string} */ (params.get("tentacle")) : "",
};
/** The builds with tentacles to walk on or to hold with. */
const SOFT = PLAN_KEYS.filter((k) => PLANS[k].of === "tentacle" || PLANS[k].armed === "tentacle");

const canvas = /** @type {HTMLCanvasElement} */ (/** @type {unknown} */ ($("view")));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x82959b);
scene.add(new THREE.HemisphereLight(0xe9f0f4, 0x6a5a4c, 1.5));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.012;
for (const [k, v] of /** @type {const} */ ([["left", -2], ["right", 2], ["top", 2], ["bottom", -2]])) sun.shadow.camera[k] = v;
scene.add(sun, sun.target);

/** Ground with marks on it, so that a foot that slides is seen to. */
function groundMarks() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  g.fillStyle = "#a99a80";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#9b8c73";
  for (const [x, y] of [[0, 0], [128, 128]]) g.fillRect(x, y, 128, 128);
  g.fillStyle = "#86785f";
  for (const [x, y, r] of [[40, 60, 5], [180, 30, 4], [90, 200, 6], [220, 190, 4], [150, 110, 3]]) g.fillRect(x - r, y - r, 2 * r, 2 * r);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const marks = groundMarks();
const FLOOR = 14;
marks.repeat.set(FLOOR, FLOOR);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: marks, roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
scene.fog = new THREE.Fog(0x82959b, 6, 11);

/** The scene on land, or under water: the light blue, the ground far down and soon lost. @param {boolean} water */
function under(water) {
  const colour = water ? 0x2f7f96 : 0x82959b;
  /** @type {THREE.Color} */ (scene.background).set(colour);
  /** @type {THREE.Fog} */ (scene.fog).color.set(colour);
  /** @type {THREE.Fog} */ (scene.fog).near = water ? 3 : 6;
  /** @type {THREE.Fog} */ (scene.fog).far = water ? 8 : 11;
  floor.position.y = water ? -0.55 : 0;
  $("water").setAttribute("aria-pressed", String(water));
}

const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
const controls = new OrbitControls(camera, canvas);
controls.enabled = false;
controls.enableDamping = true;

/** @typedef {{ body: MovingBody, tile: HTMLButtonElement, note: HTMLElement, scale: number, bones: THREE.LineSegments | null }} Shown */
/** @type {Shown[]} */
let shown = [];

function plans() {
  if (state.one) return [state.one];
  // A club is for striking, not for walking on.
  if (state.tentacle) return SOFT.filter((k) => state.tentacle !== "clubTentacle" || PLANS[k].arms);
  const from = (state.page * PER_PAGE) % KEYS.length;
  return Array.from({ length: PER_PAGE }, (_, i) => KEYS[(from + i) % KEYS.length]);
}

function show() {
  for (const s of shown) {
    s.body.dispose();
    s.tile.remove();
    s.bones?.removeFromParent();
  }
  const list = plans();
  const wide = innerWidth > 720;
  const across = state.one ? 1 : wide ? 4 : 2;
  $("tiles").style.gridTemplate = `repeat(${Math.ceil(list.length / across)}, minmax(0, 1fr)) / repeat(${across}, minmax(0, 1fr))`;
  $("tiles").classList.toggle("one", !!state.one);
  $("tiles").style.pointerEvents = state.one ? "none" : "";
  $("back").hidden = !state.one;
  $("next").hidden = !!state.one || !!state.tentacle;
  /** @type {HTMLSelectElement} */ ($("tentacle")).value = state.tentacle;
  shown = list.map((plan, n) => {
    const seed = `${state.seed}${state.page >= KEYS.length / PER_PAGE ? `+${Math.floor((state.page * PER_PAGE) / KEYS.length)}` : ""}`;
    const body = new MovingBody(STAGE ? stageBody(seed, plan) : randomBody(seed, plan, state.tentacle || null), state.water ? "water" : "land", n);
    body.asked = /** @type {any} */ (state.do);
    const an = body.anatomy;
    const size = Math.max(an.bounds.max[0] - an.bounds.min[0], (an.bounds.max[2] - an.bounds.min[2]) * 1.15, 0.7 * an.scale);
    const scale = 1.25 / size;
    body.group.scale.setScalar(scale);
    scene.add(body.group);
    const tile = document.createElement("button");
    tile.className = "tile";
    tile.append(Object.assign(document.createElement("b"), { textContent: body.body.label }), Object.assign(document.createElement("span"), { textContent: "Making its skin..." }));
    tile.onclick = () => set({ one: plan });
    $("tiles").append(tile);
    return { body, tile, note: /** @type {HTMLElement} */ (tile.lastChild), scale, bones: null };
  });
  controls.enabled = !!state.one;
  under(state.water);
  controls.target.set(0, 0.45, 0);
  camera.position.set(1.7, 1.25, 3.1);
  camera.fov = 26;
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-do]"))) b.setAttribute("aria-pressed", String(b.dataset.do === state.do));
  $("slow").setAttribute("aria-pressed", String(state.slow));
  $("bones").setAttribute("aria-pressed", String(state.bones));
  history.replaceState(null, "", `?${new URLSearchParams({ ...(STAGE ? { of: "stage" } : {}), seed: state.seed, ...(state.page ? { page: String(state.page) } : {}), do: state.do, ...(state.one ? { one: state.one } : {}), ...(state.bones ? { bones: "1" } : {}), ...(state.slow ? { slow: "1" } : {}), ...(state.tentacle ? { tentacle: state.tentacle } : {}), ...(state.water ? { water: "1" } : {}) })}`);
  delete document.documentElement.dataset.ready;
  const mine = shown;
  void Promise.all(shown.map((s) => s.body.ready)).then(() => {
    if (mine === shown) document.documentElement.dataset.ready = "1";
  });
}

/** @param {Partial<typeof state>} next */
function set(next) {
  const same = Object.keys(next).every((k) => k === "do" || k === "slow" || k === "bones");
  Object.assign(state, next);
  if (!same) return show();
  if (next.do) for (const s of shown) s.body.ask(/** @type {any} */ (next.do));
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-do]"))) b.setAttribute("aria-pressed", String(b.dataset.do === state.do));
  $("slow").setAttribute("aria-pressed", String(state.slow));
  $("bones").setAttribute("aria-pressed", String(state.bones));
}

if (STAGE) {
  document.title = "The Creature stage's creatures";
  /** @type {HTMLElement} */ (document.querySelector("h1")).textContent = "The Creature stage's creatures";
  $("fresh").textContent = "Other individuals";
  $("next").textContent = "More designs";
  $("tentacle").hidden = $("water").hidden = true;
}
for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-do]"))) b.onclick = () => set({ do: b.dataset.do });
// The one place the page is not told what to show: a seed nobody chose.
$("fresh").onclick = () => set({ seed: Math.floor(performance.now() * 1000).toString(36).slice(-5), page: 0 });
$("next").onclick = () => set({ page: state.page + 1 });
$("back").onclick = () => set({ one: "" });
$("water").onclick = () => set({ water: !state.water });
$("tentacle").onchange = () => set({ tentacle: /** @type {HTMLSelectElement} */ ($("tentacle")).value, one: "" });
$("slow").onclick = () => set({ slow: !state.slow });
$("bones").onclick = () => set({ bones: !state.bones });

/** The skeleton over the skin. @param {Shown} s */
function drawBones(s) {
  const { rig } = s.body;
  const an = rig.anatomy;
  if (!s.bones) {
    s.bones = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2b1a55, depthTest: false }));
    s.bones.renderOrder = 10;
    s.bones.frustumCulled = false;
    s.bones.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(an.bones.length * 6), 3));
    s.body.holder.add(s.bones);
  }
  s.bones.visible = state.bones;
  if (!state.bones) return;
  const at = /** @type {THREE.BufferAttribute} */ (s.bones.geometry.getAttribute("position"));
  an.bones.forEach((b, i) => {
    const p = rig.P[i];
    const q = new THREE.Quaternion(...rig.Q[i]);
    const l = Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]);
    const t = new THREE.Vector3(l, 0, 0).applyQuaternion(q);
    at.setXYZ(2 * i, p[0], p[1], p[2]);
    at.setXYZ(2 * i + 1, p[0] + t.x, p[1] + t.y, p[2] + t.z);
  });
  at.needsUpdate = true;
}

const LIGHT = new THREE.Vector3(-3, -6, -4).normalize();
let frozen = false;
let last = performance.now();

/** @param {number} dt */
function step(dt) {
  for (const s of shown) s.body.step(dt);
}

function draw() {
  const box = canvas.getBoundingClientRect();
  if (canvas.width !== Math.round(box.width * renderer.getPixelRatio()) || canvas.height !== Math.round(box.height * renderer.getPixelRatio())) renderer.setSize(box.width, box.height, false);
  if (state.one) controls.update();
  for (const s of shown) s.body.group.visible = false;
  for (const s of shown) {
    const r = s.tile.getBoundingClientRect();
    const w = r.width;
    const h = r.height;
    const y = box.bottom - r.bottom;
    renderer.setViewport(r.left - box.left, y, w, h);
    renderer.setScissor(r.left - box.left, y, w, h);
    camera.aspect = w / h;
    // A tall tile stands further back.
    camera.fov = 26 * Math.max(1, 1.25 / camera.aspect);
    camera.updateProjectionMatrix();
    if (!state.one) camera.lookAt(0, 0.45, 0);
    s.body.group.visible = true;
    marks.offset.set((s.body.rig.x * s.scale) % 1, (s.body.rig.y * s.scale) % 1);
    drawBones(s);
    s.body.setLight(LIGHT, camera);
    renderer.render(scene, camera);
    s.body.group.visible = false;
    const says = s.body.creature ? s.body.doing || state.do : "Making its skin...";
    if (s.note.textContent !== says) s.note.textContent = says;
  }
}

function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) step(dt * (state.slow ? 0.25 : 1));
  draw();
  requestAnimationFrame(frame);
}

show();
requestAnimationFrame(frame);

/** @type {any} */ (window).__moves = {
  get bodies() {
    return shown.map((s) => s.body);
  },
  state,
  set,
  camera,
  controls,
  /** Run on by itself, at 60 frames a second. @param {number} seconds */
  advance(seconds) {
    for (let i = 0; i < Math.round(seconds * 60); i++) step(1 / 60);
    draw();
  },
  freeze(on = true) {
    frozen = on;
  },
  measures: () => shown.map((s) => ({ key: s.body.body.key, ...s.body.watch.done() })),
};
