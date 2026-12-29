// @ts-check
// What stands on the introduction's shore in each of its ages, all of it made for the film: its growth, its houses from
// huts to towers, its boats, mills and trains, and the one ship. Who lives there is in `film-folk.js` and what they do in
// `film-acts.js`; when each age is seen is in `ages.js`.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { AGES, COMPANY, LIFT, STRIKE } from "./ages.js";
import { ashore, battle, hearth, raising, straight, tall, together, trek } from "./film-acts.js";
import { burnt, smoke } from "./film-bits.js";
import { coatMaterial } from "./film-coat.js";
import { Flesh } from "./film-flesh.js";
import { trees, tufts } from "./film-growth.js";
import { HOMES, boat, flyer, sails, train } from "./film-homes.js";
import { edgeAt, groundAt, rough, soft } from "./film-land.js";
import { solidMaterial } from "./film-light.js";
import { Launch } from "./film-ship.js";
import { ease } from "./voyage.js";

/** @typedef {import("./film-light.js").LightUniforms} LightUniforms */
/** @typedef {ReturnType<typeof import("./ages.js").shoreAt>} State */
/** @typedef {import("./shore.js").Shore} Shore */

/** Where the ship stands: on low ground left of the arch, with nothing before it. */
export const PAD = Object.freeze({ x: -78, z: -430 });
/** The railway's line: out of the hills on the left, across the shore, and over the bay on arches, before the great arch. */
const RAILS = straight(-330, -372, 0.035);
/** How high its rails are over the sea, metres, and over the foot of its arches. */
const [DECK, STANDS] = [17.5, 15];

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** @param {THREE.Matrix4} out @param {number} x @param {number} y @param {number} z @param {number} way @param {number} size */
const placed = (out, x, y, z, way, size) => out.compose(p.set(x, y, z), q.setFromAxisAngle(UP, way), s3.setScalar(size));

export class Dressing {
  /** @param {THREE.Group} world @param {LightUniforms} light */
  constructor(world, light) {
    this.world = world;
    this.light = light;
    /** How much of each age's things there is. @type {Record<string, { value: number }>} */
    this.shown = Object.fromEntries(["wild", ...Object.keys(AGES)].map((k) => [k, { value: 0 }]));
    /** @type {Record<string, THREE.Group>} */
    this.sets = {};
    for (const k of Object.keys(this.shown)) world.add((this.sets[k] = new THREE.Group()));
    /** How tall the growth is, 0..1. */
    this.rise = { value: 0 };
    this.low = { value: 0 };
    /** How brightly windows are lit. @type {{ value: number }} */
    this.lamps = { value: 0 };
    /** All that lives or moves, laid out afresh each frame. */
    this.flesh = new Flesh(light, 120000, { fill: 0.2 });
    world.add(this.flesh.mesh, this.flesh.shadow);
    /** @type {{ of: string, mesh: THREE.Mesh, x: number, z: number, speed: number, high: number }[]} */
    this.craft = [];
    /** @type {{ of: string, at: number[], way: number, size: number }[]} */
    this.mills = [];
    /** Where houses stand already, by age. @type {Record<string, number[][]>} */
    this.taken = {};
    /** @type {Launch | null} */
    this.launch = null;
    /** What is still to be made, each a piece small enough for one frame. @type {(() => void)[]} */
    this.todo = [];
    this.plan();
  }

  /** Whether all of it has been made. */
  get ready() {
    return !this.todo.length;
  }

  /** Make the next piece. */
  make() {
    this.todo.shift()?.();
  }

  plan() {
    this.todo.push(() => this.growth(), () => this.burn(), () => this.fumes());
    this.build("huts", "hut", 27, 1.1, [105, 290], [18, 95], 13);
    this.build("town", "dome", 3, 1.9, [260, 460], [40, 130], 44);
    this.build("town", "mill", 3, 1.05, [210, 420], [16, 90], 34);
    this.build("town", "watch", 10, 1.15, [170, 520], [16, 130], 18);
    this.build("town", "cottage", 150, 0.82, [150, 560], [12, 190], 10);
    // The town has been built over: brick blocks far taller than its houses, works taller than those, and its old
    // domes still among them.
    this.build("works", "dome", 3, 1.9, [260, 460], [40, 130], 44, "town");
    this.build("works", "furnace", 6, 1.5, [255, 620], [60, 210], 78);
    this.build("works", "gas", 6, 1.15, [240, 640], [20, 180], 44);
    this.build("works", "works", 15, 1.9, [225, 760], [56, 260], 66);
    this.build("works", "block", 78, 0.95, [200, 860], [50, 280], 34);
    this.build("city", "tower", 60, 1.5, [560, 1500], [24, 620], 66);
    this.build("city", "block", 27, 0.95, [190, 420], [30, 240], 34);
    this.todo.push(() => this.railway());
    for (const [of, sort, x, z, speed, size] of /** @type {[string, "sail" | "steam" | "fly", number, number, number, number][]} */ ([
      ["town", "sail", 74, -250, -1.4, 1.1], ["town", "sail", 150, -390, -1.2, 1.3], ["town", "sail", 52, -480, 1, 1.2],
      ["works", "steam", 96, -290, -2.4, 1.6], ["works", "steam", 215, -560, 2.4, 2.3], ["works", "steam", 64, -450, 2, 1.8], ["works", "fly", -40, -420, 3.4, 1.5],
      ["city", "fly", -210, -560, 3.2, 1.5], ["city", "fly", 150, -800, -3, 1.5],
    ])) this.todo.push(() => {
      const mesh = new THREE.Mesh(sort === "fly" ? flyer(this.light) : boat(this.light, sort === "steam"), coatMaterial(this.light, { shown: this.shown[of], shine: this.lamps, fill: 0.12, rough: 1.5 }));
      mesh.scale.setScalar(size);
      mesh.frustumCulled = false;
      this.sets[of].add(mesh);
      this.craft.push({ of, mesh, x, z, speed, high: sort === "fly" ? 92 + size * 14 : 0 });
    });
    this.todo.push(() => {
      this.launch = new Launch(this.light, { x: PAD.x, y: Math.max(2, groundAt(PAD.x, PAD.z)), z: PAD.z });
      this.sets.city.add(this.launch.group);
    });
  }

  // ---- What is made --------------------------------------------------------------------------------------

  growth() {
    const rng = new Rng("evolve-film-own-growth");
    /** @param {THREE.BufferGeometry} g @param {number} many @param {{ value: number }} rise @param {number} sway @param {() => [number, number, number] | null} where */
    const strew = (g, many, rise, sway, where) => {
      const mesh = new THREE.InstancedMesh(g, coatMaterial(this.light, { rise, sway, fill: 0.08, rough: 1 }), many);
      let k = 0;
      for (let tries = 0; k < many && tries < many * 40; tries++) {
        const at = where();
        // Nothing tall is before the ship.
        if (!at || groundAt(at[0], at[1]) < 0.7 || Math.hypot(at[0] - PAD.x, at[1] - PAD.z) < 85 || (at[2] > 6 && at[1] > PAD.z && Math.abs(at[0] / -at[1] - PAD.x / -PAD.z) < 0.09)) continue;
        mesh.setMatrixAt(k++, placed(m, at[0], groundAt(at[0], at[1]) - 0.05, at[1], rng.range(0, 6.28), at[2]));
      }
      mesh.userData.all = mesh.count = k;
      mesh.frustumCulled = false;
      this.sets.wild.add(mesh);
    };
    // Woods on the left and up the slopes, and a few tall ones apart by the water.
    trees(this.light, "evolve-film-own-trees").forEach((g, k) => strew(g, 44, this.rise, 0.5, () => {
      const lone = k !== 1 && k !== 4 && rng.chance(0.06);
      const d = lone ? rng.range(170, 420) : 120 + 620 * rng.next() ** 1.3;
      const back = lone ? rng.range(12, 40) : 75 + d * rng.range(0.05, 0.75);
      const x = edgeAt(d) - back;
      if (!lone && rough(x * 0.012, d * 0.012, 2) < 0.33) return null;
      return [x, -d, (k < 2 ? 34 : 27) * rng.range(0.55, 1.2)];
    }));
    tufts(this.light, "evolve-film-own-tufts").forEach((g) => strew(g, 120, this.low, 0.8, () => {
      const d = 13 + 190 * rng.next() ** 1.5;
      const x = rng.range(-0.62, 0.5) * d;
      // Room for those who go along here.
      if (soft(x * 0.11, d * 0.11) < 0.5 || (d > 44 && x > edgeAt(d) - 46)) return null;
      return [x, -d, rng.range(1, 2.8) * (d < 30 ? 0.45 : 1)];
    }));
  }

  burn() {
    const rng = new Rng("evolve-film-burnt");
    for (let kind = 0; kind < 5; kind++) {
      const mesh = new THREE.InstancedMesh(burnt(rng), solidMaterial(this.light, { shown: this.shown.blow, tint: [0.4, 0.4, 0.4] }), 34);
      for (let k = 0; k < 34; k++) {
        const d = 80 + 560 * rng.next() ** 1.3;
        const x = edgeAt(d) - 30 - d * rng.range(0.02, 0.6);
        mesh.setMatrixAt(k, placed(m, x, groundAt(x, -d) - 0.3, -d, rng.range(0, 6.28), 30 * rng.range(0.35, 0.95)));
      }
      mesh.frustumCulled = false;
      this.sets.blow.add(mesh);
    }
  }

  /**
   * Some of one kind of house, in three shapes of it.
   * @param {string} of the age @param {string} kind @param {number} many @param {number} size @param {[number, number]} far how far ahead @param {[number, number]} back how far from the water @param {number} apart metres
   * @param {string} [as] the age whose places they keep, if they are the same houses still standing
   */
  build(of, kind, many, size, far, back, apart, as = of) {
    const rng = new Rng(`evolve-film-own-${as}-${kind}`);
    for (let v = 0; v < 3; v++) this.todo.push(() => {
      const mine = (this.taken[of] ??= []);
      /** @type {Parameters<typeof smoke>[2]} */ const smokes = [];
      const each = Math.ceil(many / 3);
      const mesh = new THREE.InstancedMesh(HOMES[kind](this.light, rng.fork(`shape-${v}`)), coatMaterial(this.light, { shown: this.shown[of], shine: this.lamps, fill: 0.11, rough: 1.2 }), each);
      let k = 0;
      for (let tries = 0; k < each && tries < each * 40; tries++) {
        const d = rng.range(far[0], far[1]);
        const x = edgeAt(d) - rng.range(back[0], back[1]);
        const y = groundAt(x, -d);
        // The ship stands clear, and so does the line of sight to it.
        const clear = of === "city" && (Math.hypot(x - PAD.x, d + PAD.z) < 120 || (d < -PAD.z && Math.abs(x / d - PAD.x / -PAD.z) < 0.17));
        if (y < 0.9 || y > 60 || clear || mine.some(([a, b, r]) => Math.hypot(a - x, b - d) < (r + apart) * 0.5)) continue;
        const [way, big] = [rng.range(-0.8, 0.5), size * rng.range(0.85, 1.25)];
        // Nothing stands on the rails.
        if (of === "works" && Math.abs(d - 372) < 6 + apart * 0.36) continue;
        mine.push([x, d, apart]);
        if (kind === "works") smokes.push({ x: x - 4, y: y + 30 * big, z: -d - 8 * big, wide: 17, tall: 120, much: 0.26, drift: 0.9, puffs: 34, takes: 13 });
        if (kind === "furnace") smokes.push({ x, y: y + 44 * big, z: -d, wide: 22, tall: 130, much: 0.32, drift: 0.9, puffs: 38, takes: 13 });
        if (kind === "hut" && k < 3) smokes.push({ x, y: y + 5, z: -d, wide: 1.6, tall: 20, much: 0.2, puffs: 12, takes: 8 });
        if (kind === "mill") this.mills.push({ of, at: [x + Math.sin(way) * 4.3 * big, y - 0.2 + 12.6 * big, -d + Math.cos(way) * 4.3 * big], way, size: big });
        mesh.setMatrixAt(k++, placed(m, x, y - 0.2, -d, way, big));
      }
      mesh.count = k;
      mesh.frustumCulled = false;
      this.sets[of].add(mesh);
      if (smokes.length) this.sets[of].add(smoke(this.light, rng, smokes, { tint: kind === "hut" ? [0.35, 0.33, 0.33] : [0.20, 0.18, 0.18], hot: kind === "furnace" ? 0.7 : 0, shown: this.shown[of] }));
    });
  }

  /** A railway on arches. */
  railway() {
    const many = 50;
    const mesh = new THREE.InstancedMesh(HOMES.arch(this.light, new Rng("evolve-film-arch")), coatMaterial(this.light, { shown: this.shown.works, fill: 0.11, rough: 1.2 }), many);
    for (let k = 0; k < many; k++) {
      const at = RAILS(k * 16);
      mesh.setMatrixAt(k, placed(m, at.x, DECK - STANDS + 0.4, at.z, at.way, 1));
    }
    mesh.frustumCulled = false;
    this.sets.works.add(mesh);
  }

  fumes() {
    const rng = new Rng("evolve-film-smoke");
    const on = (/** @type {number} */ d, /** @type {number} */ back) => ({ x: edgeAt(d) - back, y: groundAt(edgeAt(d) - back, -d) + 2, z: -d });
    this.sets.blow.add(smoke(this.light, rng, [[120, 60], [190, 120], [260, 40], [340, 160], [460, 90], [600, 200]].map(([d, b]) => ({ ...on(d, b), wide: 40, tall: 150, much: 0.36, puffs: 34, takes: 14 })), { tint: [0.10, 0.09, 0.09], hot: 1.6, shown: this.shown.blow }));
    this.sets.war.add(smoke(this.light, rng, [[150, 34], [178, 62], [215, 30], [350, 100], [430, 60]].map(([d, b]) => ({ ...on(d, b), wide: 22, tall: 110, much: 0.40, drift: 0.8, puffs: 34, takes: 12 })), { tint: [0.12, 0.10, 0.10], hot: 1.3, shown: this.shown.war }));
  }

  // ---- What it does --------------------------------------------------------------------------------------

  /** @param {number} s @param {State} a @param {Shore} shore */
  set(s, a, shore) {
    for (const [k, v] of Object.entries(a.shown)) {
      this.shown[k].value = v;
      this.sets[k].visible = v > 0.002;
    }
    // Growth stands from the first film of it till it burns, comes again after the ice, and is cut back as towns
    // spread: one by one, not worn thin.
    const again = ease(23.6, 25.4, s);
    this.rise.value = Math.max(0.001, s < STRIKE + 0.12 ? ease(7.6, 9.6, s) : again * 0.72);
    this.low.value = Math.max(0.001, s < STRIKE + 0.12 ? 0.35 * ease(4, 5.4, s) + 0.65 * ease(8, 9.5, s) : again);
    const wild = s < STRIKE + 0.12 ? 1 : again * (1 - 0.55 * ease(35.7, 36.4, s) - 0.3 * ease(45.7, 46.4, s));
    this.shown.wild.value = wild;
    this.sets.wild.visible = wild > 0.002 && this.low.value > 0.002;
    for (const o of this.sets.wild.children) if (o instanceof THREE.InstancedMesh) o.count = Math.round(o.userData.all * Math.min(1, wild));
    const night = 1 - ease(0.35, 0.95, this.light.uSunUp.value);
    this.lamps.value = 0.002 + 0.085 * night;

    for (const c of this.craft) {
      const t = s - AGES[c.of][0];
      c.mesh.position.set(c.x + c.speed * t, c.high + (c.high ? 1.5 : 0.1) * Math.sin(s * (c.high ? 0.5 : 1.1) + c.x), c.z);
      c.mesh.rotation.set(0.05 * Math.sin(s * 0.9 + c.x), c.speed > 0 ? 0 : Math.PI, 0.03 * Math.sin(s * 1.3 + c.z));
    }

    const { flesh } = this;
    const { flames } = shore;
    const stage = { flesh, flames, lit: shore.lit.bind(shore) };
    const here = (/** @type {keyof typeof COMPANY} */ k) => s >= COMPANY[k][0] && s < COMPANY[k][1];
    flesh.begin();
    const wake = shore.uniforms.uWake.value.set(0, 0, 0, 1);
    if (here("ashore")) {
      const w = ashore(stage, s);
      wake.set(w.x, w.z, w.wake, 1);
    }
    if (here("tall")) tall(stage, s);
    if (here("ice")) trek(stage, s);
    if (here("together")) together(stage, s);
    if (here("fire")) hearth(stage, s, a.shown.fire);
    if (here("huts")) raising(stage, s);
    // Its fires are out before they go, for the same reason.
    if (here("war")) battle(stage, s, a.shown.war * (1 - ease(COMPANY.war[1] - 1.1, COMPANY.war[1] - 0.1, s)));
    flesh.ground = null;
    for (const w of this.mills) if (a.shown[w.of] > 0.5) sails(flesh, w.at, w.way, w.size, s * 0.7 + w.at[0]);
    if (a.shown.works > 0.5) {
      const gone = 286 + 62 * (s - AGES.works[0]);
      const line = (/** @type {number} */ g) => ({ at: [RAILS(g).x, DECK - 0.6, RAILS(g).z] });
      train(flesh, line, gone);
      // Its steam, that hangs behind it and takes the light.
      for (let k = 0; k < 26; k++) {
        const f = (k + ((s * 9) % 1)) / 26;
        const [x, y, z] = line(gone - 3 - f * 120).at;
        flames.add(x, y + 9 + 13 * f ** 0.7 + Math.sin(k * 2.3) * 1.5 * f, z, 7 + 20 * f, 0.10 * (1 - f) * a.shown.works * Math.max(0.25, this.light.uSunUp.value), -1);
      }
    }
    flesh.end();
    if (this.launch && s >= AGES.city[0]) {
      const h = this.launch.set(s - LIFT, s, flames, stage.lit);
      shore.ship.set(PAD.x, this.launch.pad.y + 48 + h, PAD.z);
    }
  }
}
