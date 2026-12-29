// @ts-check
// The galaxy drawn in three.js: every star as a point, a glowing haze of cloudy puffs that follows the
// arms (warm in the bulge, blue and violet along the arms, pink where stars are born), dark dust lanes,
// nebulae, and far galaxies beyond. Also the player's reach: held systems, their territory and routes, and
// the ring of a ship's range. Render-side only: it reads the galaxy and the Space stage, never changes them.
//
// From the far view the haze carries the galaxy's shape; up close it opens into nebulae that the stars hang
// in, as in Spore. Seen from inside a system it is the night sky.

import * as THREE from "three";
import { OWN_HUE } from "../../core/space/empires.js";
import { Rng } from "../../core/rng.js";
import { STAR_CLASSES } from "../../core/space/stars.js";
import { emptyPlace, placeInto } from "../../core/space/galaxy.js";
import { onRoute } from "./freighters.js";
import { cloudTexture, farGalaxyTexture } from "./space-textures.js";

/** @typedef {import("../../core/space/galaxy.js").Galaxy} Galaxy */

const STAR_VERTEX = /* glsl */ `
attribute vec3 color;
attribute float bright;
attribute float starId;
uniform float uPixel;
uniform float uLimit;
uniform float uMaxSize;
uniform float uHideId;
uniform float uHide;
uniform float uFar;
varying vec3 vColor;
varying float vAlpha;
varying float vBright;
void main() {
  vBright = bright;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1e-5, -mv.z);
  // A star's drawn size: a fixed share of a light year, so near stars swell and far ones shrink to a point.
  float px = 0.32 * (0.35 + bright) * uPixel / dist;
  // From afar the bright young stars stay a few pixels wide, so the arms sparkle as Spore's do.
  float size = min(uMaxSize, max(clamp(px * 6.0 * (1.0 + smoothstep(0.7, 1.4, bright)), 2.0, 34.0), (1.2 + 2.6 * pow(min(bright, 1.4) / 1.4, 3.0)) * uFar));
  // Sub-pixel stars keep a little light, more for bright ones, so the far galaxy glitters.
  float a = clamp(px * 1.5, 0.0, 1.0);
  a = max(a, (0.08 + 0.7 * min(1.0, bright * bright)) * uFar);
  // Seen from inside a system only stars bright enough from here show, as in a night sky (several hundred,
  // by brightness over distance squared, in light years); the rest fill in as the view pulls out.
  float flux = bright / (dist * dist);
  if (uLimit > 0.0) {
    float seen = smoothstep(uLimit * 0.3, uLimit * 2.5, flux);
    // Those that pass shine by how bright they look from here: most faint, a handful brilliant.
    float shine = smoothstep(uLimit, uLimit * 40.0, flux);
    a = max(a, 0.3 + 0.7 * shine) * seen;
    size = max(size, 2.0 + 4.0 * shine);
  }
  // The star the system layer draws itself.
  if (abs(starId - uHideId) < 0.5) a *= 1.0 - uHide;
  vAlpha = a;
  vColor = color;
  gl_PointSize = size;
  gl_Position = projectionMatrix * mv;
}`;

const STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vBright;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d2 = dot(p, p) * 4.0;
  // Bright stars: a small hot core in a wide glow, with faint rays; faint ones a soft dot.
  float big = smoothstep(0.6, 1.3, vBright);
  float core = exp(-d2 * mix(18.0, 40.0, big));
  float halo = exp(-d2 * mix(5.0, 3.0, big)) * mix(0.45, 0.7, big);
  float rays = big * 0.35 * (exp(-abs(p.x) * 60.0) + exp(-abs(p.y) * 60.0)) * (1.0 - d2);
  float shape = core + halo + max(rays, 0.0);
  if (shape < 0.004) discard;
  vec3 c = mix(vColor, vec3(1.0), core * 0.6);
  gl_FragColor = vec4(c, shape * vAlpha);
}`;

const SPRITE_VERTEX = /* glsl */ `
attribute vec3 offset;
attribute vec4 tint;
attribute float size;
attribute float spin;
uniform float uFade;
uniform float uNear;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vec4 mv = modelViewMatrix * vec4(offset, 1.0);
  float dist = -mv.z;
  // Puffs the camera is in or right beside fade away, so nebulae part as you fly through them.
  float near = smoothstep(size * uNear * 0.35, size * uNear * 1.4, dist);
  float c = cos(spin);
  float s = sin(spin);
  vec2 corner = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  mv.xy += corner * size;
  vUv = position.xy * 0.5 + 0.5;
  vTint = vec4(tint.rgb, tint.a * near * uFade);
  gl_Position = projectionMatrix * mv;
}`;

const SPRITE_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  float a = texture2D(uMap, vUv).a * vTint.a;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vTint.rgb, a);
}`;

const DISC_VERTEX = /* glsl */ `
attribute vec3 offset;
attribute float size;
attribute vec3 tint;
varying vec2 vP;
varying vec3 vTint;
void main() {
  vP = position.xz;
  vTint = tint;
  vec3 p = offset + vec3(position.x, 0.0, position.z) * size;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const DISC_FRAGMENT = /* glsl */ `
uniform float uAlpha;
varying vec2 vP;
varying vec3 vTint;
void main() {
  float d = length(vP);
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.86, d) * uAlpha;
  gl_FragColor = vec4(vTint, a);
}`;

const UP = new THREE.Vector3(0, 1, 0);
/**
 * The faintest star seen from inside a system, as brightness over distance squared (light years): about
 * seven hundred stars pass it from a home system on an arm (sixty or so in view).
 */
const SKY_LIMIT = 1.2e-5;

/** Half the width of a trade route's arc, light years. */
const ROUTE_WIDE = 0.14;

/** The player's colour in the galaxy: held systems, territory and routes. */
export const EMPIRE_COLOUR = new THREE.Color().setHSL(OWN_HUE / 360, 0.8, 0.62);

/**
 * Instanced camera-facing puffs.
 * @param {{ offset: number[], tint: number[], size: number[], spin: number[] }} data
 * @param {THREE.Texture} map
 * @param {THREE.Blending} blending
 */
function spriteMesh(data, map, blending) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("offset", new THREE.InstancedBufferAttribute(new Float32Array(data.offset), 3));
  geo.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(data.tint), 4));
  geo.setAttribute("size", new THREE.InstancedBufferAttribute(new Float32Array(data.size), 1));
  geo.setAttribute("spin", new THREE.InstancedBufferAttribute(new Float32Array(data.spin), 1));
  geo.instanceCount = data.size.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uFade: { value: 1 }, uNear: { value: 1 } },
    vertexShader: SPRITE_VERTEX,
    fragmentShader: SPRITE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

export class GalaxyView {
  /** @param {Galaxy} galaxy */
  constructor(galaxy) {
    this.scene = new THREE.Scene();
    this.background = new THREE.Scene();
    this.backgroundCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.starUniforms = {
      uPixel: { value: 500 },
      uHideId: { value: -1 },
      uHide: { value: 0 },
      uFar: { value: 1 },
      uLimit: { value: 0 },
      uMaxSize: { value: 34 },
    };
    /** @type {THREE.Object3D[]} */
    this.built = [];
    this.empire = new THREE.Group();
    /** Territory's opacity: gone from inside a system, so it never washes over the view. */
    this.discUniforms = { uAlpha: { value: 0.2 } };
    this.scene.add(this.empire);
    this.buildBackground();
    this.setGalaxy(galaxy);
  }

  /** @param {Galaxy} galaxy */
  setGalaxy(galaxy) {
    for (const o of this.built) {
      this.scene.remove(o);
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose();
    }
    this.built = [];
    this.galaxy = galaxy;
    this.buildHaze(galaxy);
    this.buildStars(galaxy);
  }

  /** @param {Galaxy} g */
  buildStars(g) {
    const n = g.count;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const bright = new Float32Array(n);
    const ids = new Float32Array(n);

    const rng = new Rng(g.seed).fork("galaxy-render").fork("stars");
    for (let k = 0; k < n; k++) {
      pos[k * 3] = g.x[k];
      pos[k * 3 + 1] = g.y[k];
      pos[k * 3 + 2] = g.z[k];
      const c = STAR_CLASSES[g.cls[k]];
      // Light from a star is a little whiter than its tint, so colours read without going muddy.
      col[k * 3] = (c.colour[0] / 255) ** 1.6;
      col[k * 3 + 1] = (c.colour[1] / 255) ** 1.6;
      col[k * 3 + 2] = (c.colour[2] / 255) ** 1.6;
      // Real stars span a great range of brightness: most faint, a few blazing.
      bright[k] = Math.min(1.6, c.brightness * Math.exp(rng.normal() * 0.45) * (rng.chance(0.025) ? 2.2 : 1));
      // Some stars a little whiter, some deeper in colour.
      const white = rng.range(-0.15, 0.35);
      for (let m = 0; m < 3; m++) col[k * 3 + m] = Math.min(1, Math.max(0, col[k * 3 + m] + (1 - col[k * 3 + m]) * white));
      ids[k] = k;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("bright", new THREE.BufferAttribute(bright, 1));
    geo.setAttribute("starId", new THREE.BufferAttribute(ids, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 5;
    this.scene.add(this.stars);
    this.built.push(this.stars);
  }

  /**
   * The galaxy's glow, dust and nebulae, placed by its density.
   * @param {Galaxy} g
   */
  buildHaze(g) {
    const rng = new Rng(g.seed).fork("galaxy-render").fork("haze");
    const place = emptyPlace();
    const R = g.radius;
    const glow = { offset: /** @type {number[]} */ ([]), tint: /** @type {number[]} */ ([]), size: /** @type {number[]} */ ([]), spin: /** @type {number[]} */ ([]) };
    const dust = { offset: /** @type {number[]} */ ([]), tint: /** @type {number[]} */ ([]), size: /** @type {number[]} */ ([]), spin: /** @type {number[]} */ ([]) };
    const nebula = { offset: /** @type {number[]} */ ([]), tint: /** @type {number[]} */ ([]), size: /** @type {number[]} */ ([]), spin: /** @type {number[]} */ ([]) };
    /**
     * @param {typeof glow} into
     * @param {number} x @param {number} y @param {number} z
     * @param {number[]} rgb linear 0..1 @param {number} alpha @param {number} size
     */
    const add = (into, x, y, z, rgb, alpha, size) => {
      into.offset.push(x, y, z);
      into.tint.push(rgb[0], rgb[1], rgb[2], alpha);
      into.size.push(size);
      into.spin.push(rng.range(0, Math.PI * 2));
    };
    // The haze: puffs drawn where the stars are, so it follows the arms and the bulge.
    const step = Math.max(1, Math.floor(g.count / 5200));
    for (let k = rng.int(0, step); k < g.count; k += step) {
      const x = g.x[k] + rng.normal() * 12;
      const z = g.z[k] + rng.normal() * 12;
      placeInto(g.shape, x, z, place);
      const r = Math.hypot(x, z) / R;
      const warm = Math.min(1, place.bulge * 1.6);
      // Arms run from blue on their crests to violet at their edges.
      const violet = Math.min(1, Math.max(0, 1 - place.arm * 1.4));
      const arm = [0.22 + 0.25 * violet, 0.2 + 0.05 * violet, 0.95];
      const rgb = [arm[0] + (1.0 - arm[0]) * warm, arm[1] + (0.82 - arm[1]) * warm, arm[2] + (0.55 - arm[2]) * warm];
      const alpha = (0.035 + 0.1 * place.arm) * (1 - 0.4 * r) * (1 - 0.65 * warm);
      add(glow, x, g.y[k] * 0.5, z, rgb, alpha, rng.range(40, 85) * (1 + warm * 0.6));
      // Pink knots where stars are being born, on the arms' crests.
      if (place.arm > 0.6 && rng.chance(0.06)) add(glow, x, g.y[k] * 0.5, z, [1.0, 0.45, 0.8], 0.12, rng.range(12, 26));
    }
    // A bright core.
    for (let k = 0; k < 10; k++) add(glow, rng.normal() * 20, rng.normal() * 6, rng.normal() * 20, [1.0, 0.86, 0.62], 0.07, rng.range(60, 140) * g.shape.bulge * 6);
    // Dust lanes along the inner edges of the arms, dark against the haze.
    for (let k = 0; k < 2600; k++) {
      const r = Math.sqrt(rng.next()) * R * 0.95;
      const a = rng.range(0, Math.PI * 2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      placeInto(g.shape, x, z, place);
      if (place.arm < 0.12 || place.arm > 0.5 || r < R * 0.15) continue;
      add(dust, x, rng.normal() * 4, z, [0.02, 0.015, 0.04], 0.32, rng.range(26, 55));
    }
    // Nebulae: clusters of brighter, saturated puffs along the arms, seen as clouds when zoomed in.
    const nebulaColours = [[0.95, 0.35, 0.75], [0.45, 0.4, 1.0], [0.3, 0.75, 0.95], [0.85, 0.4, 0.95]];
    for (let k = 0; k < 70; k++) {
      const s = rng.int(0, g.count);
      placeInto(g.shape, g.x[s], g.z[s], place);
      if (place.arm < 0.4) continue;
      const rgb = rng.pick(nebulaColours);
      const n = rng.int(5, 11);
      for (let m = 0; m < n; m++) add(nebula, g.x[s] + rng.normal() * 10, g.y[s] + rng.normal() * 3, g.z[s] + rng.normal() * 10, rgb, rng.range(0.1, 0.2), rng.range(8, 20));
    }
    this.glow = spriteMesh(glow, cloudTexture(0), THREE.AdditiveBlending);
    this.glow.renderOrder = 1;
    // Haze stays until the camera is well inside a puff, so a neighbourhood of stars hangs in nebulae.
    /** @type {THREE.ShaderMaterial} */ (this.glow.material).uniforms.uNear.value = 0.3;
    this.dust = spriteMesh(dust, cloudTexture(1), THREE.NormalBlending);
    this.dust.renderOrder = 2;
    this.nebulae = spriteMesh(nebula, cloudTexture(2), THREE.AdditiveBlending);
    this.nebulae.renderOrder = 3;
    this.scene.add(this.glow, this.dust, this.nebulae);
    this.built.push(this.glow, this.dust, this.nebulae);
  }

  /** Far galaxies and faint stars at infinity, drawn with a camera that only turns. */
  buildBackground() {
    const rng = new Rng("evolve-far-sky");
    for (let k = 0; k < 26; k++) {
      const y = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      const mat = new THREE.SpriteMaterial({ map: farGalaxyTexture(k % 6), transparent: true, opacity: rng.range(0.2, 0.45), depthWrite: false, blending: THREE.AdditiveBlending, rotation: rng.range(0, 6.3) });
      const s = new THREE.Sprite(mat);
      s.position.set(Math.cos(a) * r * 50, y * 50, Math.sin(a) * r * 50);
      const size = rng.range(0.5, 1.7);
      s.scale.set(size, size * rng.range(0.35, 1), 1);
      this.background.add(s);
    }
    const n = 1800;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const y = rng.range(-1, 1);
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 50, y * 50, Math.sin(a) * r * 50], k * 3);
      const b = Math.pow(rng.next(), 4) * 0.5 + 0.05;
      col.set([b * 0.85, b * 0.85, b], k * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.background.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: false, vertexColors: true, depthWrite: false })));
  }

  /**
   * Who holds what: territory round each held system and routes between them, for the player and for the other
   * empires in their own colours, and the ring of a ship's range round one system, with a fainter one at `far`, as
   * far as it gets on the antimatter there is. Trade routes stand over it all, each an arc between two stars.
   * @param {{ stars: number[], range: number, far?: number, ringAt: number, others?: { stars: number[], hue: number }[], routes?: { from: number, to: number, hue: number, by?: number }[], fronts?: { from: number, to: number }[] } | null} reach
   *   the player's held stars; ringAt a star or -1; a route runs from a star of the player's, or of a people of the
   *   hue `by`, to one of a people of that hue; a front between two at war
   */
  setEmpire(reach) {
    for (const o of [...this.empire.children]) {
      this.empire.remove(o);
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) o.geometry.dispose();
    }
    if (!reach || !this.galaxy) return;
    const g = this.galaxy;
    this.addTerritory(reach.stars, EMPIRE_COLOUR);
    for (const o of reach.others ?? []) this.addTerritory(o.stars, new THREE.Color().setHSL(o.hue / 360, 0.75, 0.55));
    const lane = (/** @type {number} */ hue) => new THREE.Color().setHSL(hue / 360, 0.8, 0.62);
    // What others fly between themselves is drawn fainter than the player's own.
    for (const r of reach.routes ?? []) this.addRoute(r.from, r.to, r.by === undefined ? EMPIRE_COLOUR : lane(r.by), lane(r.hue), r.by === undefined ? 0.85 : 0.4);
    for (const f of reach.fronts ?? []) this.addFront(f.from, f.to);
    if (reach.ringAt >= 0) {
      this.addRing(reach.ringAt, reach.range, 0.75);
      if (reach.far && reach.far > reach.range) this.addRing(reach.ringAt, reach.far, 0.3);
    }
  }

  /** Two peoples at war: a broken red line between the nearest of their stars. @param {number} from @param {number} to stars */
  addFront(from, to) {
    const g = /** @type {import("../../core/space/galaxy.js").Galaxy} */ (this.galaxy);
    const [a, b] = [from, to].map((s) => new THREE.Vector3(g.x[s], g.y[s], g.z[s]));
    const way = b.clone().sub(a);
    const length = way.length();
    const n = Math.max(3, Math.round(length / 5));
    const dash = new THREE.CylinderGeometry(ROUTE_WIDE, ROUTE_WIDE, 1, 5);
    const line = new THREE.InstancedMesh(dash, new THREE.MeshBasicMaterial({ color: 0xff5a48, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }), n);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
    const size = new THREE.Vector3(1, (length / n) * 0.58, 1);
    for (let k = 0; k < n; k++) line.setMatrixAt(k, new THREE.Matrix4().compose(a.clone().addScaledVector(way, (k + 0.5) / n), turn, size));
    line.renderOrder = 8;
    line.frustumCulled = false;
    this.empire.add(line);
  }

  /** A trade route: an arc that runs from the colour of the one into the other's. @param {number} from @param {number} to stars @param {THREE.Color} first @param {THREE.Color} colour @param {number} opacity */
  addRoute(from, to, first, colour, opacity) {
    const g = /** @type {import("../../core/space/galaxy.js").Galaxy} */ (this.galaxy);
    const n = 48;
    const sides = 5;
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, k) => onRoute(new THREE.Vector3(), g, from, to, k / n)));
    const geo = new THREE.TubeGeometry(curve, n, ROUTE_WIDE, sides);
    const col = new Float32Array((n + 1) * (sides + 1) * 3);
    const c = new THREE.Color();
    for (let k = 0; k < col.length / 3; k++) c.copy(first).lerp(colour, Math.floor(k / (sides + 1)) / n).toArray(col, k * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, depthTest: false, depthWrite: false }));
    line.renderOrder = 8;
    line.frustumCulled = false;
    this.empire.add(line);
  }

  /** A dashed ring round a star. @param {number} s @param {number} range light years @param {number} opacity */
  addRing(s, range, opacity) {
    const g = /** @type {import("../../core/space/galaxy.js").Galaxy} */ (this.galaxy);
    /** @type {number[]} */
    const pts = [];
    for (let k = 0; k <= 160; k++) {
      const a = (k / 160) * Math.PI * 2;
      pts.push(g.x[s] + Math.cos(a) * range, g.y[s], g.z[s] + Math.sin(a) * range);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
    const ring = new THREE.Line(rg, new THREE.LineDashedMaterial({ color: 0xd8cfa8, dashSize: 3.2, gapSize: 2.2, transparent: true, opacity, depthTest: false, depthWrite: false }));
    ring.computeLineDistances();
    ring.renderOrder = 7;
    ring.frustumCulled = false;
    this.empire.add(ring);
  }

  /**
   * One empire's systems: overlapping soft discs, and the routes between them.
   * @param {number[]} stars
   * @param {THREE.Color} colour
   */
  addTerritory(stars, colour) {
    if (!stars.length || !this.galaxy) return;
    const g = this.galaxy;
    // Territory: overlapping soft discs on the plane, merging into one region as in Spore.
    const geo = new THREE.InstancedBufferGeometry();
    const circle = new THREE.CircleGeometry(1, 48);
    circle.rotateX(-Math.PI / 2);
    geo.setAttribute("position", circle.getAttribute("position"));
    geo.setIndex(circle.getIndex());
    const off = new Float32Array(stars.length * 3);
    const size = new Float32Array(stars.length);
    const tint = new Float32Array(stars.length * 3);
    stars.forEach((s, k) => {
      off.set([g.x[s], g.y[s], g.z[s]], k * 3);
      size[k] = 9;
      tint.set([colour.r * 0.5, colour.g * 0.5, colour.b * 0.5], k * 3);
    });
    geo.setAttribute("offset", new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute("size", new THREE.InstancedBufferAttribute(size, 1));
    geo.setAttribute("tint", new THREE.InstancedBufferAttribute(tint, 3));
    geo.instanceCount = stars.length;
    const mat = new THREE.ShaderMaterial({ uniforms: this.discUniforms, vertexShader: DISC_VERTEX, fragmentShader: DISC_FRAGMENT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
    const discs = new THREE.Mesh(geo, mat);
    discs.frustumCulled = false;
    discs.renderOrder = 4;
    this.empire.add(discs);
    // Routes: each held system joined to the nearest one held before it.
    /** @type {number[]} */
    const seg = [];
    for (let k = 1; k < stars.length; k++) {
      let best = 0;
      let bd = Infinity;
      for (let m = 0; m < k; m++) {
        const d = (g.x[stars[k]] - g.x[stars[m]]) ** 2 + (g.z[stars[k]] - g.z[stars[m]]) ** 2;
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      if (stars[best] === stars[k]) continue;
      seg.push(g.x[stars[k]], g.y[stars[k]], g.z[stars[k]], g.x[stars[best]], g.y[stars[best]], g.z[stars[best]]);
    }
    if (seg.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(seg), 3));
      const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }));
      lines.renderOrder = 6;
      lines.frustumCulled = false;
      this.empire.add(lines);
    }
  }

  /**
   * @param {THREE.PerspectiveCamera} camera in galaxy units
   * @param {{ viewHeight: number, hideStar: number, hide: number, focusDist?: number, spin?: number }} view viewHeight in device pixels;
   *   `spin` how far the galaxy has turned, radians;
   *   `focusDist` the scale of the view: the camera's distance from what it looks at, light years;
   *   `hideStar` a star drawn by the system layer instead, faded out by `hide`
   */
  update(camera, view) {
    const fov = THREE.MathUtils.degToRad(camera.fov);
    this.starUniforms.uPixel.value = view.viewHeight / (2 * Math.tan(fov / 2));
    this.starUniforms.uHideId.value = view.hideStar;
    this.starUniforms.uHide.value = view.hide;
    // The scale of the view sets how much of the galaxy shows: from inside a system a sparse sky of the
    // brighter stars and faint haze; pulling out, the stars fill in and the haze and nebulae swell, until
    // the whole galaxy glows.
    const focus = Math.max(1e-6, view.focusDist ?? 1e9);
    const near = THREE.MathUtils.smoothstep(Math.log(focus), Math.log(0.3), Math.log(60));
    const far = THREE.MathUtils.smoothstep(Math.log(focus), Math.log(30), Math.log(1500));
    // The night sky's brightness limit: about seven hundred stars from a system on an arm, no limit from afar.
    this.starUniforms.uLimit.value = SKY_LIMIT * (1 - near) * (1 - near);
    this.starUniforms.uMaxSize.value = 10 + 24 * near;
    this.starUniforms.uFar.value = 0.2 + 0.15 * near + 0.65 * far;
    this.discUniforms.uAlpha.value = 0.16 * THREE.MathUtils.smoothstep(focus, 6, 40);
    // Routes and the range ring read only from outside the plane's crowd: from within, they are lines
    // across the sky.
    this.empire.visible = focus > 3;
    /** @type {THREE.ShaderMaterial} */ (this.glow.material).uniforms.uFade.value = 0.1 + 0.45 * near + 0.45 * far;
    /** @type {THREE.ShaderMaterial} */ (this.nebulae.material).uniforms.uFade.value = 0.2 + 0.8 * near;
    /** @type {THREE.ShaderMaterial} */ (this.dust.material).uniforms.uFade.value = 0.3 + 0.7 * near;
    // The far sky stays put while the galaxy turns (the camera turns with the galaxy's frame).
    this.backgroundCamera.quaternion.setFromAxisAngle(UP, view.spin ?? 0).multiply(camera.quaternion);
    this.backgroundCamera.fov = camera.fov;
    this.backgroundCamera.aspect = camera.aspect;
    if (camera.view?.enabled) {
      const v = camera.view;
      this.backgroundCamera.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
    } else this.backgroundCamera.clearViewOffset();
    this.backgroundCamera.updateProjectionMatrix();
  }

  /**
   * Draw the far sky and the galaxy (the caller clears first).
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.PerspectiveCamera} camera
   */
  render(renderer, camera) {
    renderer.render(this.background, this.backgroundCamera);
    renderer.render(this.scene, camera);
  }
}
