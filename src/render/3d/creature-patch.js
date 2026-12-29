// @ts-check
// The ground of a Creature stage's patch as it is drawn for now: the land by its height, coloured by what grows on it; tufts
// of plants that shrink as they are eaten; trunks and crowns; nests on their mounds and the eggs in them. Plain
// stand-ins until the stage is drawn on the planet itself. Reads the simulation and never changes it.
//
// The scene's x is the chart's east, y up, z south, its middle the patch's middle, metres.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createNoise3D } from "../../core/noise.js";
import { Rng } from "../../core/rng.js";
import { MOUND } from "../../core/stages/creature-nests.js";

/** @typedef {import("../../core/stages/creature.js").CreatureStage} CreatureStage */

/** Tufts drawn, and in how many turns they are brought up to date. */
const TUFTS = 12000;
const TURNS = 6;

/** A bowl of laid sticks, its rim at radius 1. */
function nestShape() {
  const r = new Rng("nest");
  const parts = [new THREE.SphereGeometry(0.86, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.1, 1)];
  const shades = [0.62];
  for (let k = 0; k < 92; k++) {
    const a = r.next() * Math.PI * 2;
    const up = r.next();
    const long = r.range(0.55, 0.95);
    const stick = new THREE.CylinderGeometry(0.014, 0.026, long, 5).rotateX(Math.PI / 2 + r.range(-0.22, 0.22)).rotateY(-a + r.range(-0.35, 0.35));
    const out = 0.8 + up * 0.14 + r.range(-0.05, 0.05);
    parts.push(stick.translate(Math.cos(a) * out, 0.03 + up * 0.24, Math.sin(a) * out));
    shades.push(r.range(0.6, 1.25));
  }
  const whole = /** @type {THREE.BufferGeometry} */ (mergeGeometries(parts));
  const shade = new Float32Array(whole.attributes.position.count * 3);
  let at = 0;
  parts.forEach((p, k) => {
    const n = p.attributes.position.count * 3;
    shade.fill(shades[k], at, at + n);
    at += n;
  });
  whole.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return whole;
}

/** A leafy crown: a few rough balls in one. */
function crownShape() {
  const r = new Rng("crown");
  const parts = [new THREE.IcosahedronGeometry(0.78, 2)];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + r.range(-0.3, 0.3);
    parts.push(new THREE.IcosahedronGeometry(r.range(0.4, 0.56), 1).translate(Math.cos(a) * 0.62, r.range(-0.3, 0.3), Math.sin(a) * 0.62));
  }
  return /** @type {THREE.BufferGeometry} */ (mergeGeometries(parts));
}

/** A tuft: blades leaning out from one root, dark at the foot. */
function tuftShape() {
  const r = new Rng("tuft");
  const parts = [];
  for (let k = 0; k < 7; k++) {
    const lean = r.range(0.1, 0.55);
    parts.push(new THREE.ConeGeometry(0.075, r.range(0.65, 1), 4).translate(0, 0.42, 0).rotateZ(lean).rotateY((k / 7) * Math.PI * 2 + r.range(-0.3, 0.3)));
  }
  const g = /** @type {THREE.BufferGeometry} */ (mergeGeometries(parts));
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) c.fill(0.55 + 0.6 * Math.max(0, p.getY(k)), k * 3, k * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

export class CreaturePatch {
  /**
   * @param {THREE.Scene} scene
   * @param {CreatureStage} stage
   * @param {{ airy?: boolean, on?: ((x: number, y: number) => number) | null }} [options] `airy`: low, see-through crowns and
   *   no tufts, to watch from above; `on`: the height of a ground something else draws, with its own trees and plants
   */
  constructor(scene, stage, { airy = true, on = null } = {}) {
    const { ground, food } = stage;
    const half = ground.size / 2;
    /** Ground height between the tiles' own, so nothing steps. @param {number} x @param {number} y */
    function heightAt(x, y) {
      if (on) return on(x, y);
      const i = Math.floor(x / 2 - 0.5);
      const j = Math.floor(y / 2 - 0.5);
      const a = x / 2 - 0.5 - i;
      const b = y / 2 - 0.5 - j;
      const h = (/** @type {number} */ u, /** @type {number} */ v) => ground.heightAt((u + 0.5) * 2, (v + 0.5) * 2);
      return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
    }

    const SEG = 130;
    const land = new THREE.PlaneGeometry(260, 260, SEG, SEG).rotateX(-Math.PI / 2);
    const landColour = new THREE.BufferAttribute(new Float32Array(land.attributes.position.count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    {
      const p = land.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const r = Math.hypot(p.getX(k), p.getZ(k));
        // Past the rim the land runs on, out of play.
        if (r > 138) {
          p.setX(k, (p.getX(k) / r) * 138);
          p.setZ(k, (p.getZ(k) / r) * 138);
        }
        p.setY(k, heightAt(p.getX(k) + half, half - p.getZ(k)));
      }
      land.setAttribute("color", landColour);
      land.computeVertexNormals();
    }
    const landMesh = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    landMesh.receiveShadow = true;
    if (!on) scene.add(landMesh);

    const GRASS = new THREE.Color(0x7d9a55);
    const LUSH = new THREE.Color(0x4f7d3d);
    const BARE = new THREE.Color(0xa99368);
    const WATER = new THREE.Color(0x4f86a0);
    const OUT = new THREE.Color(0x93a07c);
    const tint = new THREE.Color();
    /** Colour the ground by the plants standing on it, or by what is left of them. */
    function paint(showFood = false) {
      if (on) return;
      const p = land.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + half;
        const y = half - p.getZ(k);
        if (!ground.isOpen(x, y)) tint.copy(Math.hypot(x - half, y - half) > ground.radius ? OUT : WATER);
        else {
          const c = food.cellAt(x, y);
          const full = food.cap[0][c] + food.cap[1][c];
          const left = full > 0 ? (food.stock[0][c] + food.stock[1][c]) / full : 0;
          if (showFood) tint.copy(BARE).lerp(LUSH, left);
          else tint.copy(GRASS).lerp(LUSH, Math.min(1, full / 7000)).lerp(BARE, (1 - left) * 0.8);
        }
        landColour.setXYZ(k, tint.r, tint.g, tint.b);
      }
      landColour.needsUpdate = true;
    }

    // What is solid: trunks and boulders.
    {
      const { x, y, radius, count } = ground.solids;
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 1, 1, 9), new THREE.MeshStandardMaterial({ color: airy ? 0x7a6248 : 0xa08560, roughness: 1 }), count);
      const crowns = new THREE.InstancedMesh(airy ? new THREE.IcosahedronGeometry(1, 1) : crownShape(), new THREE.MeshStandardMaterial({ color: airy ? 0x5d8a48 : 0x78ad58, roughness: 1, ...(airy ? { transparent: true, opacity: 0.55, depthWrite: false } : {}) }), count);
      const m = new THREE.Matrix4();
      for (let k = 0; k < count; k++) {
        const h = heightAt(x[k], y[k]);
        const tall = airy ? 1.2 + radius[k] * 5 : 2.6 + radius[k] * 8;
        m.makeScale(radius[k], tall, radius[k]).setPosition(x[k] - half, h + tall / 2 - 0.2, half - y[k]);
        trunks.setMatrixAt(k, m);
        const c = airy ? 0.7 + radius[k] * 2.2 : 1.1 + radius[k] * 3;
        m.makeScale(c, c * 0.7, c).setPosition(x[k] - half, h + tall + c * 0.3, half - y[k]);
        crowns.setMatrixAt(k, m);
      }
      trunks.castShadow = trunks.receiveShadow = true;
      crowns.castShadow = !airy;
      if (!on) scene.add(trunks, crowns);
    }

    // Nests: a mound of pale earth to be seen from afar, a bowl of sticks in the middle, and the eggs in it.
    const mound = new THREE.BufferGeometry();
    /** Height of a nest's mound above the ground, a share of its bowl's radius. @param {number} r 0..1 out from the middle */
    const rise = (r) => 0.3 * (r < 0.2 ? 1 : 0.5 + 0.5 * Math.cos(((r - 0.2) / 0.8) * Math.PI));
    {
      const p = [];
      const at = [];
      const RINGS = 30;
      const ROUND = 120;
      // Trodden earth: pale by the nest, darker and ragged out at the rim where it gives way to the ground,
      // strewn with crumbs and bits of straw.
      const grit = new Rng("mound");
      const blot = createNoise3D(grit.fork("blots"));
      const earth = [];
      const pale = new THREE.Color(0xc4a274);
      const damp = new THREE.Color(0x6f5c36);
      const shade = new THREE.Color();
      for (let r = 0; r <= RINGS; r++) for (let k = 0; k <= ROUND; k++) {
        const a = (k / ROUND) * Math.PI * 2;
        const out = Math.min(1, r / (RINGS - 1)) * (r === RINGS ? 1.05 : 1) * (1 + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7));
        p.push(Math.cos(a) * out * MOUND, r === RINGS ? -2.2 : rise(r / (RINGS - 1)), Math.sin(a) * out * MOUND);
        const [vx, vz] = [p[p.length - 3], p[p.length - 1]];
        // Damp blotches that grow to all of it at the rim, and finer mottling over everything.
        const rim = Math.max(0, Math.min(1, (r / (RINGS - 1) - 0.3) * 1.5 + blot(vx * 1.1, 0, vz * 1.1) * 1.3));
        shade.copy(pale).lerp(damp, rim).multiplyScalar(Math.max(0.5, 1 + blot(vx * 2.6, 5, vz * 2.6) * 0.2 + blot(vx * 8, 9, vz * 8) * 0.16 + grit.range(-0.1, 0.08)));
        // It thins out into the ground at a ragged rim.
        const thin = Math.max(0, Math.min(1, (r / (RINGS - 1) - 0.7 + blot(vx * 0.9, 11, vz * 0.9) * 0.16) / 0.24));
        earth.push(shade.r, shade.g, shade.b, on ? 1 - thin * thin * (3 - 2 * thin) : 1);
        if (r < RINGS && k < ROUND) {
          const q = r * (ROUND + 1) + k;
          at.push(q, q + 1, q + ROUND + 1, q + 1, q + ROUND + 2, q + ROUND + 1);
        }
      }
      mound.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      mound.setAttribute("color", new THREE.Float32BufferAttribute(earth, 4));
      mound.setIndex(at);
      mound.computeVertexNormals();
    }
    const moundClay = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: !!on });
    // Crumbs and grit finer than its corners could carry.
    moundClay.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vEarth;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvEarth = position.xz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec2 vEarth;
          float dust(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float grit(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dust(i), dust(i + vec2(1.0, 0.0)), f.x), mix(dust(i + vec2(0.0, 1.0)), dust(i + 1.0), f.x), f.y); }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          float seen = 1.0 - smoothstep(0.006, 0.03, fwidth(vEarth.x) + fwidth(vEarth.y));
          float crumb = grit(vEarth * 19.0) * 0.5 + grit(vEarth * 47.0) * 0.5;
          diffuseColor.rgb *= 1.0 + (crumb - 0.5) * 0.5 * seen;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.42, 0.3), smoothstep(0.86, 0.93, grit(vEarth * 13.0 + 40.0)) * 0.5 * seen);`);
    };
    /** Level under the bowl, and lying as the ground does further out. @param {number} k @param {number} x @param {number} y @param {number} r 0..1 out */
    const mounded = (k, x, y, r) => {
      const t = Math.max(0, Math.min(1, (r - 0.24) / 0.5));
      const lies = t * t * (3 - 2 * t);
      const N = stage.nests;
      return (lies < 1 ? heightAt(N.x[k], N.y[k]) * (1 - lies) : 0) + (lies > 0 ? heightAt(x, y) * lies : 0) + N.radius[k] * rise(r);
    };
    /** A mound of its own for each nest, shaped to the ground it is on. @type {Map<number, { mesh: THREE.Mesh, at: number }>} */
    const mounds = new Map();
    let looks = 0;
    /** @param {number} k */
    function shapeMound(k) {
      const N = stage.nests;
      let m = mounds.get(k);
      if (!m) {
        const g = mound.clone();
        m = { mesh: new THREE.Mesh(g, moundClay), at: -1 };
        m.mesh.castShadow = m.mesh.receiveShadow = true;
        m.mesh.frustumCulled = false;
        scene.add(m.mesh);
        mounds.set(k, m);
      }
      m.at = N.id[k];
      const from = mound.attributes.position;
      const to = m.mesh.geometry.attributes.position;
      for (let q = 0; q < from.count; q++) {
        const [px, pz] = [from.getX(q), from.getZ(q)];
        const [x, y] = [N.x[k] + px * N.radius[k], N.y[k] - pz * N.radius[k]];
        const r = Math.min(1, Math.hypot(px, pz) / MOUND);
        to.setXYZ(q, x - half, from.getY(q) < -1 ? heightAt(x, y) - 0.25 : mounded(k, x, y, r) + 0.02 * (1 - r), half - y);
      }
      to.needsUpdate = true;
      m.mesh.geometry.computeVertexNormals();
    }
    /** How high the bowl of a nest stands, scene metres. @param {number} k */
    const nestTop = (k) => heightAt(stage.nests.x[k], stage.nests.y[k]) + stage.nests.radius[k] * rise(0);
    const NEST_BROWN = new THREE.Color(0x7d6142);
    const nestMesh = new THREE.InstancedMesh(nestShape(), new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }), stage.nests.capacity);
    const eggMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10).scale(0.78, 1, 0.78), new THREE.MeshStandardMaterial({ roughness: 0.55 }), stage.nests.eggs.capacity);
    for (const o of [nestMesh, eggMesh]) {
      o.frustumCulled = false;
      o.castShadow = o.receiveShadow = true;
      scene.add(o);
    }
    const eggColour = new THREE.Color();
    /** Where a foot stands: the ground, or a nest's mound on it. @param {number} x @param {number} y */
    function standAt(x, y) {
      const N = stage.nests;
      const h = heightAt(x, y);
      let up = h;
      for (let k = 0; k < N.capacity; k++) {
        if (!N.id[k]) continue;
        const r = Math.hypot(N.x[k] - x, N.y[k] - y) / (N.radius[k] * MOUND);
        if (r < 1) up = Math.max(up, mounded(k, x, y, r));
      }
      return up;
    }

    // Tufts where there is food, as big as there is of it.
    const tufts = new THREE.InstancedMesh(tuftShape(), new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }), airy || on ? 1 : TUFTS);
    tufts.count = 0;
    tufts.frustumCulled = false;
    tufts.receiveShadow = true;
    /** @type {{ x: number, y: number, h: number, cell: number, size: number, turn: number }[]} */
    const places = [];
    if (!airy && !on) {
      const r = new Rng("tufts");
      const c = new THREE.Color();
      for (let k = 0; k < TUFTS * 2 && places.length < TUFTS; k++) {
        const a = r.next() * Math.PI * 2;
        const d = Math.sqrt(r.next()) * ground.radius;
        const [x, y] = [half + Math.cos(a) * d, half + Math.sin(a) * d];
        const cell = ground.isOpen(x, y) ? food.cellAt(x, y) : -1;
        if (cell < 0) continue;
        const rich = Math.min(1, (food.cap[0][cell] + food.cap[1][cell]) / 7000);
        if (r.next() > 0.15 + rich) continue;
        tufts.setColorAt(places.length, r.next() < 0.07 ? c.setHSL(r.next() < 0.5 ? 0.13 : 0.92, 0.7, 0.62) : c.setHSL(0.24 + r.next() * 0.07, 0.42, 0.28 + r.next() * 0.12));
        places.push({ x, y, h: heightAt(x, y), cell, size: (0.16 + 0.27 * rich) * r.range(0.7, 1.35), turn: r.next() * 6.28 });
      }
      tufts.count = places.length;
      scene.add(tufts);
    }
    const m4 = new THREE.Matrix4();
    const turn = new THREE.Matrix4();
    let round = 0;
    let begun = false;
    function growTufts() {
      if (!places.length) return;
      for (let k = begun ? round : 0; k < places.length; k += begun ? TURNS : 1) {
        const p = places[k];
        const full = food.cap[0][p.cell] + food.cap[1][p.cell];
        const left = full > 0 ? (food.stock[0][p.cell] + food.stock[1][p.cell]) / full : 0;
        // Nothing grows on a nest.
        let clear = 1;
        const N = stage.nests;
        for (let q = 0; q < N.capacity && clear; q++) if (N.id[q] && (N.x[q] - p.x) ** 2 + (N.y[q] - p.y) ** 2 < (N.radius[q] * MOUND * 0.95) ** 2) clear = 0;
        const s = clear * p.size * (0.18 + 0.82 * Math.sqrt(left));
        tufts.setMatrixAt(k, m4.makeScale(s, s, s).multiply(turn.makeRotationY(p.turn)).setPosition(p.x - half, p.h - 0.02, half - p.y));
      }
      begun = true;
      round = (round + 1) % TURNS;
      tufts.instanceMatrix.needsUpdate = true;
    }

    /** Smooth height of the bare ground, and where a foot stands (a nest's mound counted), scene metres. */
    this.heightAt = heightAt;
    this.standAt = standAt;
    this.half = half;
    this.paint = paint;
    this.growTufts = growTufts;
    /**
     * Nests and eggs as they are now.
     * @param {(line: number) => THREE.Color} [tintOf] an egg's colour by its line
     */
    this.update = (tintOf) => {
      const N = stage.nests;
      let n = 0;
      for (let k = 0; k < N.capacity; k++) {
        if (!N.id[k]) continue;
        nestMesh.setColorAt(n, NEST_BROWN);
        nestMesh.setMatrixAt(n++, m4.makeScale(N.radius[k], N.radius[k], N.radius[k]).setPosition(N.x[k] - half, nestTop(k), half - N.y[k]));
        const m = mounds.get(k);
        // Again now and then, for ground that has come to be drawn more finely, and as the frame of the scene moves on.
        if (!m || m.at !== N.id[k] || (looks + k * 7) % 40 === 0) shapeMound(k);
        /** @type {{ mesh: THREE.Mesh }} */ (mounds.get(k)).mesh.visible = true;
      }
      looks++;
      for (const [k, m] of mounds) if (!N.id[k]) m.mesh.visible = false;
      nestMesh.count = n;
      n = 0;
      for (let e = 0; e < N.eggs.capacity; e++) {
        if (!N.eggs.id[e] || N.eggs.carrier[e]) continue;
        const r = N.eggs.size[e];
        eggMesh.setColorAt(n, tintOf ? tintOf(N.eggs.lineage[e]) : eggColour.setHSL((N.eggs.lineage[e] * 0.618) % 1, 0.25, 0.82));
        eggMesh.setMatrixAt(n++, m4.makeScale(r, r, r).setPosition(N.eggs.x[e] - half, nestTop(N.eggs.nest[e]) + r * 0.8, half - N.eggs.y[e]));
      }
      eggMesh.count = n;
      for (const o of [nestMesh, eggMesh]) {
        o.instanceMatrix.needsUpdate = true;
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
      }
    };
  }
}
