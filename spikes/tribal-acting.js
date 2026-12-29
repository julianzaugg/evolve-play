// @ts-check
// Feelings and work acted out by the six peoples that can lead a tribe (spikes/tribal-acting.html, which has the address options
// and the debug hook): the game's own cast (`CreatureCast`) over a few creatures that stand in rows and are told what to act.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Rng } from "../src/core/rng.js";
import { CreatureStore } from "../src/core/stages/creature-agents.js";
import { DESIGNS, founderOf } from "../src/core/stages/creature-designs.js";
import { ACTIONS } from "../src/render/anim/library.js";
import { setAuthoredEnabled } from "../src/render/3d/authored-select.js";
import { CreatureCast } from "../src/render/3d/creature-cast.js";
import { useRigblockFrames } from "../src/render/3d/rigblocks.js";
import { TOOL_FOR } from "../src/render/tribal/acting.js";
import { actingAt, bodySwell } from "../src/render/tribal/drawn-size.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
const params = new URLSearchParams(location.search);
export const PEOPLES = ["gatherer", "gleaner", "knuckler", "raptor", "mantis", "drifter"];
/** What there is to see, by what it is about, and what it is called here. @type {Record<string, Record<string, string>>} */
const ACTS = {
  Feelings: { cheer: "Joy", laugh: "Laughing", proud: "Pride", wonder: "Wonder", greet: "Greeting", hug: "Fondness", bow: "Thanks", shrug: "Who knows", yawn: "Yawn", heed: "Yes, at once", startle: "Startled", cower: "Afraid", rage: "Angry", grieve: "Grief", shiver: "Cold", hunger: "Hungry", limp: "Hurt" },
  Work: { chop: "Felling", pound: "Breaking stone", hammer: "Building", gather: "Gathering", hoe: "Hoeing", sow: "Sowing", fish: "Fishing", craft: "Making tools", haul: "Carrying", stalk: "Stalking", peer: "Scouting", guard: "On guard", ready: "Fighting", flee: "Fleeing" },
  "By the fire": { sit: "Sitting", talk: "Telling", listen: "Listening", clap: "Clapping", dance: "Dancing", drum: "Drumming", skip: "Skipping", play: "Playing" },
};
const SHEETS = { feelings: "Feelings", work: "Work", fire: "By the fire" };
const state = {
  does: params.get("does") ?? "cheer",
  sheet: params.get("sheet") ?? "",
  people: params.get("people") ?? "all",
  far: Number(params.get("far") ?? 5.5),
  strength: Number(params.get("strength") ?? 0),
  walk: Number(params.get("walk") ?? 0),
  slow: params.get("slow") === "1",
};

setAuthoredEnabled(false);
useRigblockFrames();
const canvas = /** @type {HTMLCanvasElement} */ (/** @type {unknown} */ ($("view")));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.toneMapping = THREE.LinearToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fb2ba);
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6d7650, 1.1));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
sun.position.set(5, 11, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
for (const [k, v] of /** @type {const} */ ([["left", -12], ["right", 12], ["top", 12], ["bottom", -12]])) sun.shadow.camera[k] = v;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.015;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x86985a, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = 1.5;

const CAPACITY = 40;
const HALF = 50;
const A = new CreatureStore(CAPACITY);
/** As much of a stage as the cast reads. @type {any} */
const stage = { agents: A, playerId: 0, carcasses: { id: new Int32Array(0), capacity: 0, holder: [] }, slotOf: (/** @type {number} */ id) => A.id.subarray(0, A.highWater).indexOf(id) };
let cast = new CreatureCast(scene, CAPACITY);
/** What each acts, and the name under it. @type {{ act: string, el: HTMLElement, x: number, y: number, part: import("../src/render/3d/creature-cast.js").Part, rest: number }[]} */
let shown = [];
const step = { span: 1.6, tall: 0.6 };

function show() {
  for (const a of cast.actors) a.mesh.group.removeFromParent();
  cast = new CreatureCast(scene, CAPACITY);
  A.alive.fill(0);
  A.count = A.highWater = 0;
  for (const s of shown) s.el.remove();
  const who = PEOPLES.includes(state.people) ? state.people : state.sheet ? PEOPLES[0] : "";
  /** @type {[string, string, string][]} */
  const all = state.sheet ? Object.entries(ACTS[/** @type {"Feelings"} */ (SHEETS[/** @type {"work"} */ (state.sheet)])]).map(([k, label]) => [who, k, label]) : (who ? [who] : PEOPLES).map((p) => [p, state.does, DESIGNS.find((d) => d.key === p)?.label ?? p]);
  const across = all.length > 9 ? 6 : all.length > 6 ? 4 : all.length > 3 ? 3 : all.length;
  const swell = bodySwell(state.far, 0.35);
  step.span = (state.sheet ? 0.95 : 1.25) * swell;
  shown = all.map(([p, act, label], n) => {
    const f = founderOf(DESIGNS.findIndex((d) => d.key === p), new Rng(`acting/${p}`));
    const row = Math.floor(n / across);
    const many = Math.min(across, all.length - row * across);
    const x = HALF + ((n % across) - (many - 1) / 2) * step.span;
    const y = HALF - (row - (Math.ceil(all.length / across) - 1) / 2) * step.span * (state.sheet ? 1.45 : 2);
    const i = A.spawn({ genome: f.genome, anatomy: f.anatomy, style: f.style, x, y, heading: -1.1, lineage: 0, growth: act === "skip" || act === "play" ? 0.35 : 1 });
    const el = document.createElement("span");
    el.textContent = label;
    $("names").append(el);
    return { act, el, x: A.x[i], y: A.y[i], part: { does: "", once: "", eats: false, looks: null, beat: 0, at: 0 }, rest: 0.2 };
  });
  cast.partOf = (i) => shown[i]?.part ?? null;
  cast.toolOf = (i) => TOOL_FOR[shown[i]?.act ?? ""] ?? "";
  for (let i = 0; i < A.highWater; i++) cast.cast(stage, i, false, null);
  view();
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-does]"))) b.setAttribute("aria-pressed", String(!state.sheet && b.dataset.does === state.does));
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-sheet]"))) b.setAttribute("aria-pressed", String(b.dataset.sheet === state.sheet));
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-people]"))) b.setAttribute("aria-pressed", String(b.dataset.people === (state.sheet ? who : who || "all")));
  $("slow").setAttribute("aria-pressed", String(state.slow));
}
function view() {
  camera.position.set(0, Math.sin(0.72) * state.far, Math.cos(0.72) * state.far);
  controls.target.set(0, 0.35, 0);
  controls.update();
  dials();
}
function dials() {
  const q = strengthNow();
  $("far").value = String(state.far);
  $("farOut").textContent = `${Math.round(state.far)} m`;
  $("strength").value = String(q);
  $("strengthOut").textContent = `${q.toFixed(2)}${state.strength ? "" : " (as in play)"}`;
  $("walk").value = String(state.walk);
  $("walkOut").textContent = state.walk ? `${Math.round(state.walk * 100)}%` : "stands";
}
const strengthNow = () => state.strength || actingAt(state.far);
/** @param {Partial<typeof state>} change */
function set(change) {
  Object.assign(state, change);
  /** @type {Record<string, string>} */
  const q = { ...(state.sheet ? { sheet: state.sheet } : { does: state.does }), people: state.people, far: String(state.far) };
  if (state.strength) q.strength = String(state.strength);
  if (state.walk) q.walk = String(state.walk);
  if (state.slow) q.slow = "1";
  history.replaceState(null, "", `?${new URLSearchParams(q)}`);
  show();
}

const V = new THREE.Vector3();
/** @param {number} dt */
function advance(dt) {
  if (state.slow) dt *= 0.25;
  shown.forEach((s, i) => {
    const goes = ACTIONS[s.act]?.layer === 1;
    s.part.once = "";
    if (goes) s.part.does = s.act;
    else if ((s.rest -= dt) <= 0) {
      s.part.once = s.act;
      s.rest = 3.6;
    }
    // Round in a ring, so that it stays in sight.
    const pace = state.walk * A.walk[i] * 1.6;
    A.speed[i] = pace;
    A.prevX[i] = A.x[i];
    A.prevY[i] = A.y[i];
    A.prevHeading[i] = A.heading[i];
    if (pace) {
      A.heading[i] += (pace / 0.8) * dt;
      A.x[i] += Math.cos(A.heading[i]) * pace * dt;
      A.y[i] += Math.sin(A.heading[i]) * pace * dt;
    }
  });
  cast.swell = bodySwell(state.far, 0.35);
  cast.acting = strengthNow();
  cast.height = canvas.height;
  camera.updateMatrixWorld();
  cast.update(stage, dt, 1, () => 0, HALF, camera);
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  shown.forEach((s, i) => {
    V.set(A.x[i] - HALF, 0, HALF - A.y[i] + 0.28 * step.span).project(camera);
    s.el.style.left = `${((V.x + 1) / 2) * w}px`;
    s.el.style.top = `${((1 - V.y) / 2) * h}px`;
  });
}
let last = performance.now();
let held = false;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  controls.update();
  const far = camera.position.distanceTo(controls.target);
  if (Math.abs(far - state.far) > 0.05) {
    state.far = far;
    dials();
  }
  if (!held) advance(Math.min(0.05, (now - last) / 1000));
  last = now;
  renderer.render(scene, camera);
}
function resize() {
  const { clientWidth: w, clientHeight: h } = /** @type {HTMLElement} */ (canvas.parentElement);
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);

/** @param {HTMLElement} to @param {string} key @param {string} value @param {string} label */
const button = (to, key, value, label) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.dataset[key] = value;
  b.onclick = () => set(key === "does" ? { does: value, sheet: "" } : { [key]: value });
  to.append(b);
};
for (const [title, acts] of Object.entries(ACTS)) {
  const h = document.createElement("h2");
  h.textContent = title;
  const box = document.createElement("div");
  box.className = "keys";
  for (const [k, label] of Object.entries(acts)) button(box, "does", k, label);
  $("acts").append(h, box);
}
for (const [k, label] of Object.entries(SHEETS)) button($("sheets"), "sheet", k, `All ${label.toLowerCase()}`);
button($("peoples"), "people", "all", "All six");
for (const p of PEOPLES) button($("peoples"), "people", p, DESIGNS.find((d) => d.key === p)?.label ?? p);
$("far").oninput = () => set({ far: Number($("far").value) });
$("strength").oninput = () => ((state.strength = Number($("strength").value)), dials());
$("walk").oninput = () => ((state.walk = Number($("walk").value)), dials());
$("slow").onclick = () => ((state.slow = !state.slow), $("slow").setAttribute("aria-pressed", String(state.slow)));
$("again").onclick = () => shown.forEach((s) => (s.rest = 0));
resize();
show();
frame();
/** @type {any} */ (window).__acting = {
  get cast() {
    return cast;
  },
  stage, state, set, acts: ACTS, renderer, camera,
  /** So many seconds at once, and a frame drawn; the page then waits. @param {number} s */
  advance(s) {
    held = true;
    for (let t = 0; t < s; t += 1 / 60) advance(1 / 60);
    renderer.render(scene, camera);
  },
  go: (on = true) => (held = !on),
  ready: () => cast.actors.length > 0 && cast.actors.every((a) => a.ready),
};
