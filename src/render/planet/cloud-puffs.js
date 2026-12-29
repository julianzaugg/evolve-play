// @ts-check
// Clouds as Spore drew them: clumps of round, sunlit puffs heaped in layers, floating above the planet and
// standing out past its rim, drifting with the wind bands. Clumps gather where the planet's air is moist.
// Each puff is a camera-facing quad shaded as a soft sphere. The clumps also cast soft shadows, drawn into a
// small latitude-longitude texture the terrain reads. Render-side only.

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { emptySample, PLANET_RADIUS } from "../../core/world.js";
import { PUFF_FRAGMENT, PUFF_VERTEX } from "./planet-shaders.js";

/** @typedef {import("../../core/world.js").World} World */
/** @typedef {import("../../core/planet.js").PlanetParams} PlanetParams */

/** Clumps generated; the cloud cover shows a share of them. */
const CLUMPS = 300;
/** Size of the cloud-shadow texture (longitude across, latitude up). */
const SHADOW_W = 512;
const SHADOW_H = 256;

/**
 * Angular speed of the wind at a latitude, radians of longitude per unit of planet time: easterly trades,
 * westerlies, polar easterlies. The puffs' vertex shader uses the same rule.
 * @param {number} lat radians
 */
export function windRate(lat) {
  return -Math.cos(lat * 3) * 0.006;
}

/**
 * @typedef {object} Clump
 * @property {number[]} dir unit direction of its centre
 * @property {number} ax half its extent along the wind (east), world units
 * @property {number} ay half its extent across the wind
 * @property {number} opacity of its shadow, 0..1
 * @property {number} rank its place in the cover order, 0..1
 */

/**
 * @typedef {object} PuffField
 * @property {number} count puffs
 * @property {Float32Array} centre the clump's unit direction, per puff
 * @property {Float32Array} offset east, north and up from the clump's centre on the cloud layer, world units
 * @property {Float32Array} size the puff's radius across the wind, world units
 * @property {Float32Array} rank the clump's place in the cover order, 0..1 (shown when below the cover)
 * @property {Float32Array} seed per puff, for its edge's wobble
 * @property {Float32Array} style per puff: stretch along the wind, opacity, wispiness (how torn its body is)
 * @property {Clump[]} clumps
 */

/**
 * Where the clumps and their puffs are: deterministic from the seed, clumps more likely in moist air. Three
 * kinds, as in Spore's skies: thin wisps strung out along the wind (most), small scattered puffs, and a few
 * heaped cumulus.
 * @param {World} world
 * @param {PlanetParams} p
 * @param {string} seed
 * @returns {PuffField}
 */
export function buildPuffs(world, p, seed) {
  const rng = new Rng(seed).fork("cloud-puffs");
  const scale = p.radius / PLANET_RADIUS;
  const s = emptySample();
  /** @type {Clump[]} */
  const clumps = [];
  /** @type {number[][]} */
  const puffs = [];
  /**
   * @param {number[]} dir
   * @param {number} rank
   * @param {number} ox
   * @param {number} oy
   * @param {number} up
   * @param {number} size
   * @param {number} stretch
   * @param {number} opacity
   * @param {number} wisp
   */
  const puff = (dir, rank, ox, oy, up, size, stretch, opacity, wisp) =>
    puffs.push([...dir, ox, oy, up, size * scale, rank, rng.next(), stretch, opacity, wisp]);
  for (let tries = 0; clumps.length < CLUMPS && tries < CLUMPS * 30; tries++) {
    const y = rng.range(-0.97, 0.97);
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(1 - y * y);
    const dir = [Math.cos(a) * r, y, Math.sin(a) * r];
    world.sampleInto(s, dir[0], dir[1], dir[2], 4);
    const wet = Math.max(0, Math.min(1, (s.moisture - 0.25) / 0.55));
    if (rng.next() > 0.08 + 0.92 * wet * wet) continue;
    const rank = rng.next();
    const kind = rng.next();
    if (kind < 0.5) {
      // A wisp: faint, torn puffs strung along a gently bending band down the wind, overlapping so the band
      // reads as one streak of varying width.
      const length = rng.range(200, 480) * scale;
      const bend = rng.range(-0.3, 0.3);
      const n = Math.round(5 + length / (34 * scale));
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1) - 0.5;
        const taper = 1 - Math.abs(t) * 1.5;
        const side = rng.range(-0.1, 0.1) * length;
        puff(dir, rank, t * length + rng.range(-12, 12) * scale, bend * t * t * 2 * length + side, rng.range(0, 8) * scale,
          rng.range(30, 58) * (0.55 + 0.45 * taper), rng.range(1.25, 1.9), rng.range(0.4, 0.7) * (0.55 + 0.45 * taper), rng.range(0.5, 0.9));
      }
      clumps.push({ dir, ax: length * 0.55, ay: length * 0.16, opacity: 0.3, rank });
    } else if (kind < 0.8) {
      // Scattered small puffs.
      const spread = rng.range(60, 150) * scale;
      const n = Math.round(rng.range(3, 7));
      for (let k = 0; k < n; k++) {
        const ang = rng.range(0, Math.PI * 2);
        const rr = Math.sqrt(rng.next()) * spread;
        puff(dir, rank, Math.cos(ang) * rr * 1.4, Math.sin(ang) * rr, rng.range(0, 12) * scale, rng.range(16, 38), rng.range(1, 1.6), rng.range(0.45, 0.85), rng.range(0.3, 0.7));
      }
      clumps.push({ dir, ax: spread * 1.4, ay: spread, opacity: 0.4, rank });
    } else {
      // A heaped cumulus: overlapping puffs rising in layers to a crown.
      const spread = rng.range(90, 200) * scale;
      const n = Math.round(6 + spread / (30 * scale));
      for (let k = 0; k < n; k++) {
        const ang = rng.range(0, Math.PI * 2);
        const rr = Math.sqrt(rng.next()) * spread * 0.7;
        const central = 1 - rr / (spread * 0.7);
        const size = 40 + 60 * central * rng.range(0.7, 1.2) + rng.range(0, 15);
        puff(dir, rank, Math.cos(ang) * rr * 1.5, Math.sin(ang) * rr * 0.85, (central * size * rng.range(0.4, 0.9) + rng.range(0, 10)) * scale,
          size, rng.range(1, 1.3), rng.range(0.75, 0.95), rng.range(0.1, 0.35));
      }
      clumps.push({ dir, ax: spread * 1.1, ay: spread * 0.7, opacity: 0.85, rank });
    }
  }
  const count = puffs.length;
  const field = {
    count,
    centre: new Float32Array(count * 3),
    offset: new Float32Array(count * 3),
    size: new Float32Array(count),
    rank: new Float32Array(count),
    seed: new Float32Array(count),
    style: new Float32Array(count * 3),
    clumps,
  };
  puffs.forEach((q, i) => {
    field.centre.set(q.slice(0, 3), i * 3);
    field.offset.set(q.slice(3, 6), i * 3);
    field.size[i] = q[6];
    field.rank[i] = q[7];
    field.seed[i] = q[8];
    field.style.set(q.slice(9, 12), i * 3);
  });
  return field;
}

export class CloudPuffs {
  /**
   * @param {Record<string, { value: any }>} uniforms the planet's shared uniforms
   */
  constructor(uniforms) {
    this.uniforms = uniforms;
    uniforms.uSunView = { value: new THREE.Vector3() };
    this.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: PUFF_VERTEX,
      fragmentShader: PUFF_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.canvas = document.createElement("canvas");
    this.canvas.width = SHADOW_W;
    this.canvas.height = SHADOW_H;
    this.shadow = new THREE.CanvasTexture(this.canvas);
    this.shadow.wrapS = THREE.RepeatWrapping;
    this.shadow.generateMipmaps = false;
    this.shadow.minFilter = THREE.LinearFilter;
    uniforms.uCloudShadow = { value: this.shadow };
    /** @type {PuffField | null} */
    this.field = null;
    /** Puff centres' heights about the cloud layer and the smallest puff, at the size drawn near the ground. */
    this.extent = { lowest: 0, highest: 0, smallest: Infinity };
    this.shadowTime = -Infinity;
    this.shadowCover = -1;
  }

  /**
   * @param {World} world
   * @param {PlanetParams} p
   * @param {string} seed
   */
  build(world, p, seed) {
    const f = buildPuffs(world, p, seed);
    this.field = f;
    let lowest = Infinity;
    let highest = -Infinity;
    let smallest = Infinity;
    let side = 0;
    for (let i = 0; i < f.count; i++) {
      lowest = Math.min(lowest, f.offset[i * 3 + 2]);
      highest = Math.max(highest, f.offset[i * 3 + 2]);
      side = Math.max(side, Math.hypot(f.offset[i * 3], f.offset[i * 3 + 1]));
      smallest = Math.min(smallest, f.size[i]);
    }
    // A sideways offset lifts a centre off the layer too, by about t^2 / 2r, with t as much as half again
    // longer from orbit.
    const lift = (side * 1.55) ** 2 / (2 * p.radius);
    this.extent = f.count ? { lowest, highest: highest + lift, smallest } : { lowest: 0, highest: 0, smallest: Infinity };
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("aCentre", new THREE.InstancedBufferAttribute(f.centre, 3));
    g.setAttribute("aOffset", new THREE.InstancedBufferAttribute(f.offset, 3));
    g.setAttribute("aSize", new THREE.InstancedBufferAttribute(f.size, 1));
    g.setAttribute("aRank", new THREE.InstancedBufferAttribute(f.rank, 1));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(f.seed, 1));
    g.setAttribute("aStyle", new THREE.InstancedBufferAttribute(f.style, 3));
    g.instanceCount = f.count;
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.shadowTime = -Infinity;
  }

  /**
   * Per frame: the sun in view space, and now and then the shadows' texture.
   * @param {THREE.Camera} camera
   * @param {number} time planet time
   * @param {number} cover 0..1
   */
  update(camera, time, cover) {
    this.uniforms.uSunView.value.copy(this.uniforms.uSun.value).transformDirection(camera.matrixWorldInverse);
    if (Math.abs(time - this.shadowTime) > 0.5 || cover !== this.shadowCover) this.drawShadows(time, cover);
  }

  /**
   * Draw each shown clump's footprint where the wind has carried it.
   * @param {number} time
   * @param {number} cover
   */
  drawShadows(time, cover) {
    this.shadowTime = time;
    this.shadowCover = cover;
    const ctx = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext("2d"));
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SHADOW_W, SHADOW_H);
    if (!this.field) return;
    const R = this.uniforms.uR.value;
    const grow = 1 + 0.55 * this.uniforms.uZoom.value;
    for (const c of this.field.clumps) {
      const show = Math.max(0, Math.min(1, (cover * 1.25 - c.rank) / 0.08));
      if (show <= 0) continue;
      const lat = Math.asin(c.dir[1]);
      const lon = Math.atan2(c.dir[2], c.dir[0]) + time * windRate(lat);
      const x = ((((lon / (Math.PI * 2) + 0.5) % 1) + 1) % 1) * SHADOW_W;
      const y = (0.5 - lat / Math.PI) * SHADOW_H;
      const ry = ((c.ay * grow) / R / Math.PI) * SHADOW_H;
      const rx = Math.min(SHADOW_W / 2, ((c.ax * grow) / (R * Math.max(0.15, Math.cos(lat))) / (Math.PI * 2)) * SHADOW_W);
      for (const dx of [-SHADOW_W, 0, SHADOW_W]) {
        ctx.save();
        ctx.translate(x + dx, y);
        ctx.scale(rx, ry);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(255,255,255,${c.opacity * show})`);
        g.addColorStop(0.6, `rgba(255,255,255,${0.6 * c.opacity * show})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    this.shadow.needsUpdate = true;
  }
}
