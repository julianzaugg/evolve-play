// @ts-check
// The trial page for creature parts drawn by code (src/render/3d/clay-parts/): the whole set in white clay, one part with
// its dials, the parts on real bodies, and each beside what the game draws now. See clay-parts.html for the address
// options. Debug hook: window.__clayParts = { set(options), state, bodies, items, camera, controls, stats(), freeze(on) }.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ClayObject } from "../src/render/3d/clay-parts/clay-material.js";
import { LEGS } from "../src/render/3d/clay-parts/leg-shapes.js";
import { formOf } from "../src/render/3d/clay-parts/clay-wear.js";
import { CLAY_PARTS, clayMesh, clayPart } from "../src/render/3d/clay-parts/parts.js";
import { SCULPTS } from "../src/core/anatomy/sculpts.js";
import { BEST_PITCH, bestYaw, framed, upright } from "../src/render/3d/clay-parts/clay-show.js";
import { BEAKS, BODIES, DRESSED, DressedBody, LIMBS, PLACE, triedOn, triers, tryPlace } from "./clay-parts-bodies.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
const params = new URLSearchParams(location.search);
const number = (/** @type {string} */ k, /** @type {number} */ d) => (params.has(k) ? Number(params.get(k)) : d);

/** @type {{ view: string, part: string, a: number, b: number, open: number, also: number, colour: string, wear: string, move: boolean, walk: boolean, hold: boolean }} */
const state = {
  view: params.get("view") ?? "set",
  part: CLAY_PARTS.some((p) => p.id === params.get("part")) ? /** @type {string} */ (params.get("part")) : "ramHorn",
  a: number("a", 0.5), b: number("b", 0.5), open: number("open", 0), also: number("also", 0),
  colour: params.get("colour") ?? "clay", wear: params.get("wear") ?? "dressed", move: params.get("move") === "1", walk: params.get("walk") === "1", hold: params.get("hold") === "1",
};

/** A few of the set alone, larger: `?only=beak,pincer`. */
const only = params.get("only")?.split(",") ?? null;

const canvas = /** @type {HTMLCanvasElement} */ (/** @type {unknown} */ ($("view")));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = backdrop();
const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xe9f0f4, 0x6a5a4c, 1.5));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
sun.position.set(4, 7, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.012;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0xbcd6ee, 1.1);
rim.position.set(-5, 3, -6);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }));
floor.receiveShadow = true;
scene.add(floor);

/** A soft sky over a warm floor. */
function backdrop() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const fill = g.createLinearGradient(0, 0, 0, 256);
  fill.addColorStop(0, "#5d727d");
  fill.addColorStop(0.55, "#8fa0a3");
  fill.addColorStop(1, "#6d7672");
  g.fillStyle = fill;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A thing on show with a line under it. @typedef {{ group: THREE.Group, tag: HTMLElement, low: number, turn: THREE.Group | null, pick?: string }} Item */
/** The whole set, laid out by family to scroll through; a part is made when it first comes near. @typedef {{ cells: { id: string, x: number, y: number, made: boolean }[], heads: Item[], high: number, tall: number, at: number }} Shelf */
/** @type {Shelf | null} */
let shelf = null;
/** @type {Item[]} */
let items = [];
/** @type {ClayObject[]} */
let clays = [];
/** Which part each is. @type {WeakMap<ClayObject, import("../src/render/3d/clay-parts/list.js").ClayPart>} */
const made = new WeakMap();
/** @type {DressedBody[]} */
let bodies = [];
let showing = 0;

/** @param {THREE.Group} group @param {string} label @param {string} [small] @param {number} [low] how far under it the label goes @param {THREE.Group | null} [turn] */
function item(group, label, small = "", low = 0, turn = null) {
  const tag = document.createElement("div");
  tag.className = "tag";
  tag.textContent = label;
  if (small) tag.append(Object.assign(document.createElement("small"), { textContent: small }));
  $("tags").append(tag);
  scene.add(group);
  /** @type {Item} */
  const it = { group, tag, low, turn };
  items.push(it);
  return it;
}

function clear() {
  for (const i of items) {
    i.group.removeFromParent();
    i.tag.remove();
  }
  for (const c of clays) c.dispose();
  for (const b of bodies) b.dispose();
  shelf = null;
  items = [];
  clays = [];
  bodies = [];
}

const paintOf = () => (state.colour === "body" ? /** @type {Record<string, number>} */ ({ ...PLAIN, ...SCULPTS.hound.paint }) : null);
/** Paint genes the reference bodies leave out. */
const PLAIN = { baseHue: 0.1, baseSat: 0.5, baseLight: 0.5, coatHue: 0.06, coatSat: 0.55, coatLight: 0.28, coatPattern: 0.6, coatScale: 0.5, coatAmount: 0.5, coatWarp: 0.4, detailHue: 0.55, detailSat: 0.5, detailLight: 0.75, detailPattern: 0.6, detailScale: 0.6, detailAmount: 0.2, countershade: 0.8, bellyLight: 0.8, finTint: 0.5, sheen: 0.4, scaleSize: 0.3, scaleRelief: 0.15, wetness: 0.6, plating: 0.05 };

/** One part alone, its middle at the group's origin, sized to `span` across. @param {string} id @param {number} span @param {number} [a] @param {number} [b] @param {number} [form] */
function alone(id, span, a = 0.5, b = 0.5, form = 0) {
  const mesh = clayMesh(id, a, b, form);
  const part = new ClayObject(mesh, { paint: paintOf(), length: 3, scale: 3 });
  clays.push(part);
  made.set(part, clayPart(id));
  const stand = upright(clayPart(id).seat, id === "ramHorn");
  stand.add(part.object);
  return framed(stand, part.object, span, bestYaw(id), BEST_PITCH[id]);
}

/** Frames the same view again, for a pane of another shape. @type {() => void} */
let refit = () => {};
/** Look at a box from a side, everything in. @param {THREE.Vector3} centre @param {number} w @param {number} h @param {[number, number, number]} from */
function look(centre, w, h, from) {
  refit = () => look(centre, w, h, from);
  const half = Math.tan((camera.fov * Math.PI) / 360);
  const d = Math.max(h / 2 / half, w / 2 / half / camera.aspect);
  controls.target.copy(centre);
  camera.position.copy(centre).addScaledVector(new THREE.Vector3(...from).normalize(), d);
  camera.near = d / 60;
  camera.far = d * 12;
  camera.updateProjectionMatrix();
  controls.update();
}

/** The sun's shadow box round what is shown. @param {number} r */
function shadowOver(r) {
  for (const [k, v] of /** @type {const} */ ([["left", -r], ["right", r], ["top", r], ["bottom", -r]])) sun.shadow.camera[k] = v;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.updateProjectionMatrix();
}

/** Set the families out one under another, as many across as there is room for. */
function layOut() {
  const across = Math.max(2, Math.min(12, Math.floor(canvas.clientWidth / 142)));
  shelf = { cells: [], heads: [], high: 0, tall: across / camera.aspect, at: scrolled };
  let y = 0;
  for (const group of new Set(CLAY_PARTS.map((p) => p.group))) {
    const own = CLAY_PARTS.filter((p) => p.group === group && (!only || only.includes(p.id)));
    if (!own.length) continue;
    const head = item(new THREE.Group(), group, "", 0.001);
    head.tag.classList.add("head");
    head.group.position.set(-across / 2 + 0.08, -y - 0.12, 0);
    shelf.heads.push(head);
    y += 0.42;
    own.forEach((p, i) => shelf?.cells.push({ id: p.id, x: (i % across) - (across - 1) / 2, y: -(y + 0.5 + Math.floor(i / across) * 1.2), made: false }));
    y += Math.ceil(own.length / across) * 1.2 + 0.1;
  }
  shelf.high = y;
  scrollTo(shelf.at);
  look(new THREE.Vector3(0, controls.target.y, 0), across, shelf.tall, [0, 0, 1]);
  shadowOver(Math.max(across, shelf.tall) / 2 + 1);
  stock(1e9);
}

/** Where the set was left, to come back to. */
let scrolled = 0;
/** Bring another part of the set into view. @param {number} to how far down, in cells */
function scrollTo(to) {
  if (!shelf) return;
  shelf.at = scrolled = Math.max(0, Math.min(to, shelf.high - shelf.tall));
  const y = -shelf.at - shelf.tall / 2;
  camera.position.y += y - controls.target.y;
  controls.target.y = y;
  // The light goes along, so its shadows stay where they are looked at.
  sun.position.set(4, 7 + y, 6);
  sun.target.position.set(0, y, 0);
}

/** Make the parts that have come near, the nearest first, for so many milliseconds. @param {number} ms */
function stock(ms) {
  if (!shelf) return;
  const [middle, t0] = [-shelf.at - shelf.tall / 2, performance.now()];
  const off = (/** @type {{ y: number }} */ c) => Math.abs(c.y - middle) - shelf_(shelf) / 2;
  for (const c of shelf.cells.filter((c) => !c.made && off(c) < (ms > 1e6 ? 0.6 : 2.5)).sort((p, q) => off(p) - off(q))) {
    c.made = true;
    const p = clayPart(c.id);
    const { group, turn } = alone(c.id, 0.94, state.a, state.b, 1);
    group.position.set(c.x, c.y, 0);
    item(group, p.label, p.noSheet ? "no sheet" : "", 0.48, turn).pick = c.id;
    if (performance.now() - t0 > ms) return;
  }
}
const shelf_ = (/** @type {Shelf | null} */ s) => s?.tall ?? 0;

async function show() {
  const mine = ++showing;
  clear();
  controls.enableRotate = state.view !== "set" && state.view !== "one";
  floor.visible = false;
  sun.position.set(4, 7, 6);
  sun.target.position.set(0, 0, 0);
  panel();
  const said = $("note").textContent;
  if (state.view === "bodies" || state.view === "beside") $("note").textContent = "Making the bodies...";
  if (state.view === "set") {
    layOut();
  } else if (state.view === "one") {
    // Large, to turn; and small and still, from three sides, as the part sheets show them.
    const wide = camera.aspect > 1.1;
    const { group, turn } = alone(state.part, 1, state.a, state.b);
    item(group, clayPart(state.part).label, tris(clays[0].mesh.index.length / 3) + (clayPart(state.part).noSheet ? ", no sheet" : ""), 0.53, turn);
    for (const [i, [name, yaw, pitch]] of /** @type {[string, number, number][]} */ ([["Front", -Math.PI / 2, 0], ["Side", 0, 0], ["Top", 0, Math.PI / 2]]).entries()) {
      const small = alone(state.part, 0.36, state.a, state.b);
      small.turn.rotation.set(pitch, 0, 0);
      small.turn.children[0].rotation.set(0, yaw, 0);
      if (wide) small.group.position.set(0.86, 0.44 - 0.42 * i, 0);
      else small.group.position.set((i - 1) * 0.42, -0.9, 0);
      item(small.group, name, "", 0.17);
    }
    if (wide) look(new THREE.Vector3(0.25, -0.05, 0), 1.75, 1.32, [0, 0, 1]);
    else look(new THREE.Vector3(0, -0.28, 0), 1.3, 1.75, [0, 0, 1]);
    shadowOver(1.4);
  } else if (state.view === "bodies") {
    floor.visible = true;
    const keys = state.wear === "dressed" ? Object.keys(DRESSED) : triers(state.part);
    keys.forEach((key, i) => {
      const worn = state.wear === "dressed" ? DRESSED[key] : triedOn(key, { id: state.part, a: state.a, b: state.b, ...tryPlace(state.part) });
      const body = new DressedBody(key, worn);
      // Six stand in two rows, the back one between those in front.
      place(body, i < 3 ? (i - 1) * 1.36 : (i - 4) * 1.6 + 0.35, i < 3 ? 0 : -1.75);
    });
    if (keys.length > 3) look(new THREE.Vector3(0.1, 0.42, -0.8), 5.1, 2.3, [0.04, 0.42, 1]);
    else look(new THREE.Vector3(0, 0.42, 0), 4.25, 1.5, [0.04, 0.2, 1]);
    shadowOver(keys.length > 3 ? 4.2 : 3.2);
    await Promise.all(bodies.map((b) => b.ready));
    if (mine !== showing) return;
    bodies.forEach((b) => item(b.group, BODIES[b.key].label, state.wear === "dressed" ? "" : clayPart(state.part).label, b.group.position.z < -1 ? -1.12 : 0));
  } else {
    await beside(mine);
  }
  if (mine !== showing) return;
  $("note").textContent = said;
  document.documentElement.dataset.ready = `${state.view}:${state.part}`;
}

/** @param {DressedBody} body @param {number} x @param {number} [z] */
function place(body, x, z = 0) {
  const s = 1.05 / body.anatomy.scale / 1.25;
  body.group.scale.setScalar(s);
  body.group.position.set(x, 0, z);
  body.group.rotation.y = -0.62;
  // Each is seen as soon as its skin is made.
  scene.add(body.group);
  bodies.push(body);
}

/** The part made by code beside what the older code draws, on the same body. @param {number} mine */
async function beside(mine) {
  const p = clayPart(state.part);
  floor.visible = true;
  /** @type {import("../src/render/3d/clay-parts/clay-wear.js").Worn[]} */
  const worn = [{ id: p.id, a: state.a, b: state.b, ...tryPlace(p.id) }];
  const key = p.seat === "hand" || LEGS[p.id]?.on === "apeArm" ? "hunter" : ["Tails", "Wings", "Fins and flippers"].includes(p.group) ? triers(p.id)[0] : "grazer";
  const legs = !!p.beside && "legs" in p.beside;
  /** A foot or a hand the older code draws comes with its whole limb. */
  const end = p.seat === "foot" || p.seat === "hand";
  const old = p.beside && "preset" in p.beside && p.seat !== "mouth" && !end ? { key: p.beside.preset, put: p.seat === "tail" ? {} : { at: PLACE[p.id]?.at ?? 0.1, around: PLACE[p.id]?.around ?? 0.2, ...(PLACE[p.id]?.row ? { at: 0.52, span: 0.7, count: 0.7 } : {}) } } : null;
  const mouth = BEAKS.has(p.id) ? "beak" : "jaw";
  // A mouth the older code draws is had by the body's own genes.
  const oldMouth = p.seat === "mouth" && p.beside ? ("preset" in p.beside ? p.beside.preset : "rigblock" in p.beside && p.beside.rigblock === "carnivore_jaw" ? "teeth" : mouth) : mouth;
  // A part whose older form was a Blender one has nothing to stand beside: those are retired and not loaded.
  const blend = !!p.beside && "rigblock" in p.beside;
  // Both wear the same plain face, unless the face is what is compared.
  const face = p.seat === "mouth" || p.seat === "eye" ? [] : triedOn(key, worn[0]).slice(1);
  const now = p.beside && !blend ? new DressedBody(key, face, { preset: old, mouth: oldMouth, pincers: p.id === "pincer", foot: p.on, ...(end && p.beside && "preset" in p.beside ? { foot: undefined, limb: { key: p.beside.preset, arms: p.seat === "hand" } } : {}) }) : null;
  if (now) place(now, -0.72);
  const code = new DressedBody(key, [...worn, ...face], { mouth });
  place(code, now ? 0.72 : 0);
  look(new THREE.Vector3(0, 0.42, 0), 2.7, 1.35, [0.03, 0.16, 1]);
  shadowOver(2.6);
  await Promise.all(bodies.map((b) => b.ready));
  if (mine !== showing) return;
  if (now) item(now.group, legs ? `Now: ${/** @type {{ legs: string }} */ (p.beside).legs}` : `Now: ${/** @type {{ note: string }} */ (p.beside).note}`, "on a body", 0);
  item(code.group, "Made in code", now || blend ? "on a body" : `Nothing draws a ${p.label.toLowerCase()} in the game yet`, 0);
}

const tris = (/** @type {number} */ n) => `${Math.round(n).toLocaleString("en")} triangles`;

// ---- The panel ---------------------------------------------------------------------------------------

for (const group of new Set(CLAY_PARTS.map((p) => p.group))) {
  const own = CLAY_PARTS.filter((q) => q.group === group);
  const box = document.createElement("details");
  box.name = "family";
  box.append(Object.assign(document.createElement("summary"), { textContent: `${group} (${own.length})` }));
  // Opening a family brings it up in the set.
  box.ontoggle = () => {
    if (!box.open || state.view !== "set" || !shelf) return;
    const head = shelf.heads.find((h) => h.tag.textContent === group);
    if (head) scrollTo(-head.group.position.y - 0.12);
  };
  for (const p of own) {
    const b = Object.assign(document.createElement("button"), { textContent: p.label });
    b.dataset.part = p.id;
    b.onclick = () => set({ part: p.id, a: 0.5, b: 0.5, open: 0, also: 0, ...(state.view === "set" ? { view: "one" } : state.view === "bodies" ? { wear: "part" } : {}) });
    box.append(b);
  }
  $("list").append(box);
}
for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-view]"))) b.onclick = () => set({ view: b.dataset.view, ...(b.dataset.view === "set" ? { a: 0.5, b: 0.5 } : {}) });
for (const k of /** @type {const} */ (["a", "b"])) $(k).oninput = () => reshape({ [k]: Number($(k).value) });
$("open").oninput = () => {
  state.open = Number($("open").value);
  state.move = $("move").checked = false;
};
$("also").oninput = () => (state.also = Number($("also").value));
$("move").onchange = () => (state.move = $("move").checked);
$("walk").onchange = () => (state.walk = $("walk").checked);
$("hold").onchange = () => (state.hold = $("hold").checked);
$("colour").onclick = () => set({ colour: state.colour === "clay" ? "body" : "clay" });
$("wearAll").onclick = () => set({ wear: "dressed" });
$("wearOne").onclick = () => set({ wear: "part" });

/** What a port is called on the page. @type {Record<string, string>} */
const MOVES = { blink: "Blink", grip: "Grip", toeCurl: "Curl", fold: "Fold", curl: "Curl", uncoil: "Uncoil", raise: "Raise", flick: "Flick", sniff: "Sniff", close: "Close", swing: "Swing", strike: "Strike", flap: "Flap", spread: "Spread" };
/** And a second one. @type {Record<string, string>} */
const ALSO = { snarl: "Snarl", fill: "Fill", frown: "Frown", flap: "Flap" };
/** Show the controls that do something in this view. */
function panel() {
  const p = clayPart(state.part);
  const { view } = state;
  $("tags").parentElement?.setAttribute("data-view-now", view);
  const single = view === "one" || view === "beside" || (view === "bodies" && state.wear === "part");
  $("rowA").hidden = $("rowB").hidden = !single;
  $("nameA").textContent = p.dials[0];
  $("nameB").textContent = p.dials[1];
  $("a").value = String(state.a);
  $("b").value = String(state.b);
  /** Whether it is a limb of the body it is on: the body moves it then, and not its own port. */
  const limb = (view === "beside" || (view === "bodies" && state.wear === "part")) && LIMBS.has(p.id);
  const moves = !limb && (!single || !!p.port);
  $("rowOpen").hidden = $("rowMove").hidden = !moves;
  $("rowAlso").hidden = !single || !p.also;
  $("nameAlso").textContent = ALSO[p.also ?? ""] ?? "";
  $("also").value = String(state.also);
  if (single) for (const d of /** @type {NodeListOf<HTMLDetailsElement>} */ (document.querySelectorAll("#list details"))) {
    d.open = !!d.querySelector(`[data-part="${p.id}"]`);
    // On a narrow pane the families run along the top: bring this one round.
    if (d.open) d.querySelector(`[data-part="${p.id}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  $("nameOpen").textContent = !single ? "Open and blink" : MOVES[p.port ?? ""] ?? "Open";
  $("open").value = String(state.open);
  $("move").checked = state.move;
  $("rowWalk").hidden = view === "set" || view === "one";
  $("walk").checked = state.walk;
  $("rowHold").hidden = $("more").hidden = !limb;
  $("hold").checked = state.hold;
  /** @type {any} */ ($("more")).href = `./creature-moves.html?tentacle=${p.id}`;
  $("colour").hidden = view === "bodies" || view === "beside";
  $("colour").setAttribute("aria-pressed", String(state.colour === "body"));
  $("wearAll").hidden = $("wearOne").hidden = view !== "bodies";
  $("wearAll").setAttribute("aria-pressed", String(state.wear === "dressed"));
  $("wearOne").setAttribute("aria-pressed", String(state.wear === "part"));
  $("note").textContent = view === "set" ? "Scroll for the rest. Drag to turn them all. Press one to see it large." : view === "one" ? "Drag to turn it." : "Drag to look round, scroll to come closer.";
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-view]"))) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-part]"))) b.setAttribute("aria-pressed", String(single && b.dataset.part === state.part));
  const q = new URLSearchParams({ view, part: state.part, ...(state.a !== 0.5 ? { a: String(state.a) } : {}), ...(state.b !== 0.5 ? { b: String(state.b) } : {}), ...(state.colour !== "clay" ? { colour: state.colour } : {}), ...(view === "bodies" ? { wear: state.wear } : {}), ...(only ? { only: only.join() } : {}) });
  history.replaceState(null, "", `?${q}`);
}

/** @param {Partial<typeof state>} next */
function set(next) {
  Object.assign(state, next);
  delete document.documentElement.dataset.ready;
  return show();
}

/** @type {number | undefined} */
let settle;
/** A dial moved: the part follows at once; a body's skin follows when it is let go. @param {Partial<typeof state>} next */
function reshape(next) {
  Object.assign(state, next);
  const mesh = clayMesh(state.part, state.a, state.b);
  for (const c of clays) c.setMesh(mesh);
  for (const b of bodies) for (const p of b.wear?.parts ?? []) if (p.id === state.part && p.limb === undefined) p.part.setMesh(clayMesh(p.id, state.a, state.b, formOf(p.w)));
  const small = items.at(state.view === "one" ? 0 : -1)?.tag.querySelector("small");
  if (clays.length && small) small.textContent = tris(mesh.index.length / 3);
  if (!bodies.length) return;
  clearTimeout(settle);
  settle = setTimeout(() => {
    for (const b of bodies) for (const w of b.worn) if (w.id === state.part) Object.assign(w, { a: state.a, b: state.b });
    // A tentacle is laid afresh along its limb, and the limb is as thick as it.
    if (LIMBS.has(state.part)) return void show();
    if (clayPart(state.part).seat === "leg") for (const b of bodies) if (b.worn.some((w) => w.id === state.part)) void b.reskin();
  }, 200);
}

// ---- Turning the pieces, and time --------------------------------------------------------------------

/** How the pieces shown alone are turned. */
const turned = { yaw: 0.42, pitch: 0.34 };
/** @type {{ x: number, y: number, moved: number } | null} */
let drag = null;
canvas.addEventListener("wheel", (e) => {
  if (!shelf) return;
  e.preventDefault();
  scrollTo(shelf.at + (e.deltaY * (e.deltaMode ? 16 : 1) * shelf.tall) / canvas.clientHeight);
}, { passive: false });
canvas.addEventListener("pointerdown", (e) => {
  if (state.view === "set" || state.view === "one") {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
  turned.yaw += dx * 0.008;
  turned.pitch = Math.max(-1.5, Math.min(1.5, turned.pitch + dy * 0.008));
  drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
});
canvas.addEventListener("pointerup", (e) => {
  const pressed = drag && drag.moved < 5;
  drag = null;
  if (!pressed || state.view !== "set") return;
  const r = canvas.getBoundingClientRect();
  const v = new THREE.Vector3();
  let best = 1e9;
  let id = "";
  for (const i of items) {
    v.copy(i.group.position).project(camera);
    const d = Math.hypot(((v.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - v.y) / 2) * r.height - (e.clientY - r.top));
    if (d < best) [best, id] = [d, i.pick ?? ""];
  }
  if (id) void set({ view: "one", part: id, a: 0.5, b: 0.5, open: 0, also: 0 });
});

function resize() {
  const r = /** @type {HTMLElement} */ (canvas.parentElement).getBoundingClientRect();
  if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  camera.updateProjectionMatrix();
}
/** @type {number | undefined} */
let fitting;
new ResizeObserver(() => {
  resize();
  clearTimeout(fitting);
  if (state.view === "set" || state.view === "one") fitting = setTimeout(() => void show(), 120);
  else refit();
}).observe(/** @type {HTMLElement} */ (canvas.parentElement));

const light = new THREE.Vector3();
const spot = new THREE.Vector3();
let last = performance.now();
let frozen = false;
let clock = 0;
/** @param {number} dt */
function step(dt) {
  clock += dt;
  if (state.move) $("open").value = String((state.open = 0.5 - 0.5 * Math.cos(clock * 2.4)));
  for (const i of items) i.turn?.rotation.set(turned.pitch, turned.yaw, 0);
  stock(10);
  for (const c of clays) {
    const p = made.get(c);
    c.setPort(p?.port ?? "", state.open);
    c.setPort(p?.also ?? "", state.also);
  }
  light.copy(sun.target.position).sub(sun.position).normalize();
  for (const b of bodies) {
    b.walking = state.walk ? 0.5 : 0;
    if (b.holds) b.give(state.hold);
    b.flex = state.open;
    b.step(dt);
    b.wear?.setPorts(state.open, state.also);
    if (b.creature && !b.worn.some((w) => w.id === state.part)) b.creature.rigblocks.repose(null, new Map(b.creature.rigblocks.animated.map((p) => [p.key, { open: state.open, blink: state.open, ...(state.part === "pincer" ? { grip: -state.open } : { grip: state.open, toeCurl: state.open }) }])));
    b.setLight(light, camera);
  }
  for (const c of clays) c.setLight(light, camera);
}

function draw() {
  controls.update();
  renderer.render(scene, camera);
  const r = canvas.getBoundingClientRect();
  for (const i of items) {
    if (shelf) {
      i.group.visible = Math.abs(i.group.position.y + shelf.at + shelf.tall / 2) < shelf.tall / 2 + 0.9;
      i.tag.hidden = !i.group.visible;
      if (i.tag.hidden) continue;
    }
    spot.copy(i.group.position);
    spot.y -= i.low + (i.low ? 0 : 0.1);
    spot.project(camera);
    i.tag.style.left = `${((spot.x + 1) / 2) * r.width}px`;
    i.tag.style.top = `${((1 - spot.y) / 2) * r.height}px`;
  }
}

function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) step(dt);
  draw();
  requestAnimationFrame(frame);
}

/** Triangles of the clay parts on show, and of the whole picture. */
function stats() {
  return { parts: clays.map((c) => c.mesh.index.length / 3), worn: bodies.map((b) => b.wear?.triangles ?? 0), drawn: renderer.info.render.triangles, calls: renderer.info.render.calls };
}

resize();
void show();
requestAnimationFrame(frame);
/** @type {any} */ (window).__clayParts = {
  set, reshape, state, stats, camera, controls, turned, step, draw, scrollTo,
  get bodies() {
    return bodies;
  },
  get items() {
    return items;
  },
  freeze(/** @type {boolean} */ on) {
    frozen = on;
  },
};
