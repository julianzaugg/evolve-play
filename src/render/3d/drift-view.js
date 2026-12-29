// @ts-check
// What hangs in the Cell stage's water besides the living pool: the glassy skeletons and shells of other plankton
// (radiolarian lattices, spoked wheels, silver diatom frustules) and big clear bubbles, as Spore's cell stage has
// them (the user's playthrough video, 7:15 and 14:10). They are what a cell measures itself against: each step of
// the line has its own, of sizes from a speck to a good part of the view, some just under the play plane, some far
// down and soft, a few close over the lens. They keep their own size in the pool, so what towers over a line at one
// step is a speck to it two steps on. The water carries them, each layer's its own way, and those near the play plane sway
// in the wake of whoever swims by; the bigger they are the slower they turn, so slowness reads as size.
// Two sorts (the user, 2026-12-28): the shells on the play plane are the stage's own (`CellStage.shells`), solid, drawn
// where they are, sharp, rolling as they go; the rest, the shells far below and every bubble, is decoration laid out here
// from the stage's seed, always out of focus or clear, so what can be touched is told from what cannot. What lies far
// below is big: the depths show what is to come, never what is small (the user, 2026-12-28).

import * as THREE from "three";
import { Rng } from "../../core/rng.js";
import { wrapCoord, wrapDelta } from "../../core/spatial.js";
import { SIZE_TIERS } from "../../core/stages/cell-parts.js";
import { depthOfRadius } from "../../core/stages/depth.js";
import { SHELL, SHELL_REACH } from "../../core/stages/shells.js";
import { DEPTH_STEPS, homeView, seenDepth } from "../cell-descent.js";

/** @typedef {import("../camera.js").Camera} Camera */
/** @typedef {import("../draw-cell-stage.js").CellStageRenderer} CellStageRenderer */
/** @typedef {import("../../core/stages/cell.js").CellStage} CellStage */


/** The kinds of thing, as the shader draws them: the shells' own (`SHELL`), and bubbles. */
const KIND = Object.freeze({ ...SHELL, bubble: 3 });
/** What hangs in each step's water, each named as often as it is common there. */
const MIXES = Object.freeze([
  [KIND.bubble, KIND.bubble, KIND.wheel],
  [KIND.lattice, KIND.lattice, KIND.wheel, KIND.bubble, KIND.bubble],
  [KIND.frustule, KIND.frustule, KIND.bubble, KIND.bubble, KIND.lattice],
  [KIND.wheel, KIND.lattice, KIND.bubble, KIND.bubble, KIND.frustule],
  [KIND.frustule, KIND.bubble, KIND.bubble],
  [KIND.bubble, KIND.bubble, KIND.frustule],
]);
/** How many hang in a home view of each step's water. */
const IN_VIEW = Object.freeze([5, 9, 9, 8, 7, 4]);
/** Their radii, over the step's home view top to bottom: most are small. */
const SIZES = Object.freeze([0.008, 0.1]);
/** The least of them that show below the water they belong to, over that step's home view: only what is big. */
const DEEP_LEAST = 0.05;
/** How much of a swimmer's wake one just under the play plane takes up, and the deepest that feels any. */
const WAKE_TAKEN = 0.55;
const WAKE_DEPTH = 0.3;
/** The most a shell is tipped from lying flat, radians. */
const TIPPED = 0.5;
/** How far a drifting shell goes, in its own radii, for a radian of its rolling. */
const ROLL = 2.2;
const TAU = Math.PI * 2;
/** How far out a disc's edge is drawn, of its square. */
const DISC = 0.9;
/** The share of them that hang over the lens, soft and faint. */
const OVERHEAD = 0.1;
/** A view's shape its share of the pool is counted by, width over height. */
const SHAPE = 1.7;

/** One thing hanging in the water; `z` is the depth whose currents carry it. @typedef {{ x: number, y: number, z: number, r: number, kind: number, deep: number, over: boolean, seed: number, spin: number }} Drifter */

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vLook;
  uniform vec3 uHaze;
  varying vec3 vLie;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  // The key light, from the upper left and above: x right, y down the screen, z towards the lens.
  const vec3 SUN = vec3(-0.5, -0.62, 0.605);
  // How a shell lies: tipped about two axes, then turned.
  mat3 lying(vec3 t) {
    vec3 s = sin(t), c = cos(t);
    return mat3(1.0, 0.0, 0.0, 0.0, c.x, s.x, 0.0, -s.x, c.x) * mat3(c.y, 0.0, -s.y, 0.0, 1.0, 0.0, s.y, 0.0, c.y) * mat3(c.z, s.z, 0.0, -s.z, c.z, 0.0, 0.0, 0.0, 1.0);
  }
  // A smooth, glossy surface facing \`n\`: its shade, its light, a highlight, and the water's glow from below.
  vec3 shine(vec3 n, vec3 dark, vec3 light, float gloss) {
    float d = clamp(dot(n, SUN) * 0.62 + 0.38, 0.0, 1.0);
    float glint = pow(max(0.0, dot(n, normalize(SUN + vec3(0.0, 0.0, 1.0)))), gloss);
    float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.5);
    return mix(dark, light, d * d * (3.0 - 2.0 * d)) + glint * 0.6 + uHaze * rim * 0.35;
  }
  // The windows between a dish's ribs: 1 inside one, 0 on the glass; round-cornered, in rings of different depths.
  float panes(vec2 q, float n, float aa) {
    float r = length(q);
    // How far round from the middle of its window a point is.
    float at = abs(fract((atan(q.y, q.x) / 6.28318530718 + 0.5) * n) - 0.5) / n * 6.28318530718 * r;
    float open1 = 0.0;
    float from = 0.17;
    for (int k = 0; k < 5; k++) {
      float till = k == 0 ? 0.5 : k == 1 ? 0.6 : k == 2 ? 0.68 : k == 3 ? 0.87 : 0.965;
      float high = (till - from) * 0.5 - 0.013;
      // Across, a window is as wide as the ribs leave it there, and none is left near the hub.
      float wide = 3.14159265 / n * r - 0.015;
      float round1 = min(0.03, min(high, max(wide, 0.0)) * 0.7);
      vec2 d = vec2(at, abs(r - (from + till) * 0.5)) - vec2(wide, high) + round1;
      float off = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round1;
      open1 = max(open1, smoothstep(aa, -aa, off) * step(0.0, wide));
      from = till;
    }
    return open1;
  }
  void main() {
    float kind = vLook.x;
    float soft = vLook.y;
    float seed = vLook.w;
    float r = length(vUv);
    float px = fwidth(r);
    float e = max(px * 1.2, 0.03 + soft * 0.3);
    // The disc's own edge, softer the further out of focus; and how much of its fine detail is left.
    float inside = 1.0 - smoothstep(0.9 - e, 0.9 + e * 0.35, r);
    float fine = (1.0 - smoothstep(0.012, 0.05, px)) * (1.0 - smoothstep(0.1, 0.65, soft));
    // Lit from the upper left, as everything in the pool is.
    float lit = 0.5 + 0.5 * dot(vUv / max(r, 1e-3), normalize(vec2(-0.62, -0.78)));
    vec3 c;
    float alpha;
    if (kind < 2.5) {
      // A shell is a solid thing seen from above: the way it lies (\`vLie\`) turns it under the light. Its body is an
      // ellipsoid, as thick as its kind is; where the line of sight enters and leaves it is worked out in its own frame.
      vec2 p = vUv / 0.9;
      mat3 lie = lying(vLie);
      float thick = kind < 0.5 ? 0.62 : kind < 1.5 ? 0.42 : 0.6;
      vec3 squash = vec3(1.0, 1.0, 1.0 / thick);
      vec3 o = (vec3(p, 0.0) * lie) * squash;
      vec3 d = (vec3(0.0, 0.0, 1.0) * lie) * squash;
      float A = dot(d, d), B = dot(o, d), C = dot(o, o) - 1.0;
      float under = B * B - A * C;
      // Its outline, tilted, falls a little short of its circle.
      float edge = under / A;
      float body = smoothstep(-e * 0.6, e * 1.4, edge);
      float root = sqrt(max(0.0, under));
      vec3 near = o + d * ((-B + root) / A);
      vec3 far = o + d * ((-B - root) / A);
      vec3 out1 = lie * normalize(near * squash);
      vec3 out2 = lie * normalize(far * squash);
      if (kind < 0.5) {
        // A radiolarian: a thick ribbed ring of glass, round like a tyre, about a clear ball.
        float q = length(near.xy);
        vec2 way = near.xy / max(q, 1e-3);
        float round1 = clamp((q - 0.72) / 0.27, -1.0, 1.0);
        float n = 22.0 + floor(hash(seed) * 12.0);
        float turn = atan(near.y, near.x);
        float rib = cos(turn * n) * fine;
        float row = cos((q - 0.46) * 44.0) * fine;
        vec3 tube = normalize(vec3(way * round1 + vec2(-way.y, way.x) * sin(turn * n) * -0.35 * fine, sqrt(max(0.02, 1.0 - round1 * round1))));
        float ring = smoothstep(-0.06 - e, 0.05, 1.0 - abs((q - 0.72) / 0.27)) * body;
        vec3 glass = shine(lie * tube, vec3(0.5, 0.62, 0.8), vec3(0.96, 0.985, 1.0), 26.0) * (0.86 + 0.1 * rib + 0.08 * row);
        // The ball in the middle, half sunk in the ring.
        vec3 ballOut = vec3(p, sqrt(max(0.0, 0.2 - dot(p, p)))) / 0.447;
        float ball = smoothstep(0.2, 0.2 - 0.05 - e * 0.3, dot(p, p));
        vec3 jelly = shine(ballOut, vec3(0.36, 0.5, 0.74), vec3(0.82, 0.9, 1.0), 40.0);
        c = mix(jelly, glass, ring);
        alpha = max(ring * (0.72 + 0.2 * rib * 0.5 + 0.12), ball * 0.62);
        // The gap between them is in shadow.
        float gap = smoothstep(0.12, 0.0, abs(q - 0.47)) * body;
        c = mix(c, uHaze * 0.45, gap * 0.5);
        alpha = max(alpha, gap * 0.35);
      } else if (kind < 1.5) {
        // A spoked diatom's valve, a shallow glass dish: stout ribs that swell where they join, frosted panes between them,
        // an open hub, a double rim. (As bare threads round a ball it read as a net: the user, 2026-12-28.)
        float n = 17.0 + floor(hash(seed) * 6.0);
        float q = length(near.xy);
        float aa = px * 1.3 + soft * 0.03;
        float open1 = panes(near.xy, n, aa);
        float rib = 1.0 - mix(0.55, open1, fine);
        // The ribs are round: they catch the light along their middles.
        vec3 bone = shine(out1, vec3(0.36, 0.48, 0.7), vec3(0.93, 0.965, 1.0), 16.0);
        vec3 pane = mix(uHaze, shine(out1, vec3(0.3, 0.42, 0.62), vec3(0.72, 0.82, 0.95), 30.0), 0.55);
        // Frosted, and through each pane the floor of the dish is dimly seen.
        pane *= 0.92 + 0.16 * hash(floor(near.x * 34.0) + 57.0 * floor(near.y * 34.0)) * fine;
        pane = mix(pane, bone, 0.22 * (1.0 - panes(far.xy * 0.96, n, aa * 2.0)) * fine);
        // The dish deepens from its rim to its hub.
        float bowl = smoothstep(0.95, 0.2, q);
        c = mix(pane * (1.0 - 0.18 * bowl), bone, rib);
        float hub = smoothstep(0.075 + aa, 0.075 - aa, q);
        c = mix(c, uHaze * 0.5, hub * 0.8);
        alpha = body * mix(0.5, 0.96, max(rib, hub * 0.7));
        // Studs on the rim, one to a rib.
        float along = abs(fract((atan(vUv.y, vUv.x) - vLie.z) / 6.28318530718 * n + 0.5 * n) - 0.5) / n * 6.28318530718 * r;
        float stud = smoothstep(0.018 + px, 0.006, 3.14159265 / n * r - along) * (1.0 - body) * smoothstep(-0.26, -0.2, edge) * smoothstep(0.995, 0.97, r) * fine;
        c = mix(c, vec3(0.8, 0.88, 1.0), stud * (1.0 - alpha));
        alpha = max(alpha, stud * 0.7);
      } else {
        // A centric diatom: a silver box with a domed lid, brushed from the middle out, so that the light runs over it in
        // wedges as it turns; round its side a ribbed band.
        float n = 12.0 + floor(hash(seed) * 7.0);
        float q = length(near.xy);
        float turn = atan(near.y, near.x);
        float s = (turn / 6.28318530718 + 0.5) * n;
        float f = fract(s);
        // Its sectors stand high and low by turns.
        float swell = sin(f * 6.28318530718) * smoothstep(0.05, 0.3, q) * (1.0 - smoothstep(0.82, 0.95, q));
        vec3 lean = normalize(near * squash + vec3(-near.y, near.x, 0.0) / max(q, 1e-3) * swell * 0.34 * mix(0.5, 1.0, fine));
        vec3 face = lie * lean;
        c = shine(face, vec3(0.13, 0.17, 0.23), vec3(0.68, 0.72, 0.77), 24.0);
        // Brushed metal: brightest where the brushing lies across the light, in two opposite wedges.
        vec2 across = normalize((lie * vec3(-near.y, near.x, 0.0)).xy + 1e-4);
        float wedge = pow(abs(dot(across, normalize(vec2(-0.62, 0.78)))), 9.0) * smoothstep(0.04, 0.3, q);
        c += vec3(0.42, 0.44, 0.47) * wedge * (0.55 + 0.45 * hash(floor(s) + seed)) * (0.6 + 0.4 * lit);
        float score = 0.0;
        float w = 0.01 + px;
        for (int k = 1; k <= 3; k++) score = max(score, smoothstep(w * 2.0, w * 0.4, abs(q - 0.26 * float(k))));
        float seam = smoothstep(w * 2.2, w * 0.5, min(f, 1.0 - f) / n * 6.28318530718 * q);
        c = mix(c, c * 0.62, fine * 0.7 * max(score * 0.8, seam));
        // The band round its side, turned from the light but for a gleam along its lower edge.
        float side = smoothstep(0.86, 0.95, q);
        c = mix(c, c * (0.55 + 0.16 * cos(turn * n * 6.0) * fine) + uHaze * 0.18, side);
        alpha = body;
      }
      // Where it turns away from the light and the lens it takes the water's colour.
      c = mix(c, uHaze * 0.7, 0.55 * smoothstep(0.55, 0.0, out1.z) * smoothstep(0.3, -0.7, dot(out1, SUN)));
    } else {
      // A bubble: clear, dark-rimmed, a bright window above and a warm glow of light come through below.
      float rim = smoothstep(0.45, 0.9, r);
      float window = exp(-dot(vUv - vec2(-0.3, -0.38), vUv - vec2(-0.3, -0.38)) * mix(16.0, 6.0, soft));
      float through = smoothstep(0.35, 0.8, r) * (1.0 - lit) * (1.0 - lit);
      c = mix(vec3(0.42, 0.52, 0.62), vec3(0.8, 0.88, 0.94), 0.3 + 0.5 * lit * rim);
      c = mix(c, vec3(0.86, 0.72, 0.52), 0.6 * through);
      c += window * 0.9;
      alpha = inside * clamp(0.16 + 0.62 * rim + 0.85 * window, 0.0, 0.92);
    }
    // Further down, more of the water lies over it.
    c = mix(c, uHaze, soft * 0.62);
    gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0) * vLook.z);
  }`;

/** The things hanging in the water. Build once; `update` each frame. */
export class DriftView {
  constructor() {
    this.group = new THREE.Group();
    this.material = new THREE.ShaderMaterial({
      uniforms: { uHaze: { value: new THREE.Color() } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aAt;
        attribute vec4 aLook;
        attribute vec3 aLie;
        varying vec2 vUv;
        varying vec4 vLook;
        varying vec3 vLie;
        void main() {
          vec2 p = position.xy;
          vUv = p;
          vLook = aLook;
          vLie = aLie;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.x + p.x * aAt.w, aAt.y, aAt.z + p.y * aAt.w, 1.0);
        }`,
      fragmentShader: FRAGMENT,
    });
    /** Under the play plane, and over it. */
    this.under = this.sheet(-2.6);
    this.over = this.sheet(6);
    /** @type {CellStage | null} */
    this.stage = null;
    this.time = 0;
    this.flow = new Float64Array(2);
    /** What hangs in each step's water. @type {Drifter[][]} */
    this.sets = [];
  }

  /** A list of discs drawn in one call, grown as needed. @param {number} order */
  sheet(order) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    // Seen from above, y down the screen.
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    const most = 256;
    const at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const turn = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aAt", at);
    geometry.setAttribute("aLook", look);
    geometry.setAttribute("aLie", turn);
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.group.add(mesh);
    return { geometry, at, look, turn, most, count: 0 };
  }

  /**
   * Scatter each step's things over the pool.
   * @param {CellStage} stage
   */
  attach(stage) {
    this.stage = stage;
    this.time = stage.time;
    const root = new Rng(`${stage.seed}/drift`);
    this.sets = DEPTH_STEPS.map((_, step) => {
      const rng = root.fork(`step-${step}`);
      const home = homeView(step);
      const count = Math.round((IN_VIEW[step] * stage.width * stage.height) / (home * home * SHAPE));
      return Array.from({ length: count }, () => ({
        x: rng.next() * stage.width,
        y: rng.next() * stage.height,
        z: 0,
        r: home * (SIZES[0] + (SIZES[1] - SIZES[0]) * rng.next() ** 2.6),
        kind: MIXES[step][rng.int(0, MIXES[step].length)],
        deep: rng.next(),
        over: rng.chance(OVERHEAD),
        seed: Math.floor(rng.next() * 997),
        spin: rng.range(-0.05, 0.05),
      })).map((d) => ({ ...d, z: Math.min(1, depthOfRadius(SIZE_TIERS[step].from) + 0.45 * d.deep) }));
    });
  }

  /**
   * Lay out what is in view.
   * @param {CellStageRenderer} view after its `draw`
   * @param {Camera} camera
   * @param {number} width CSS pixels
   * @param {number} height
   * @param {number} above how high the lens stands over the play plane, world units
   */
  update(view, camera, width, height, above) {
    const s = view.stage;
    if (this.stage !== s) this.attach(s);
    const haze = view.descent.water.haze;
    this.material.uniforms.uHaze.value.setRGB(haze[0] / 255, haze[1] / 255, haze[2] / 255);
    const halfW = width / camera.zoom / 2;
    const halfH = height / camera.zoom / 2;
    // They hang on the simulation's clock, so they rest while the game is paused.
    const time = s.time;
    const dt = Math.max(0, Math.min(0.1, time - this.time));
    this.time = time;
    const flow = this.flow;
    const { under, over } = this;
    under.count = over.count = 0;
    for (let step = 0; step < this.sets.length; step++) {
      // This step's just under the plane; the next one's far below, coming up; those past, sinking away.
      const rel = step - view.descent.depth;
      const show = rel >= 0 ? 1 - smooth(1.1, 1.7, rel) : 1 - smooth(0.2, 0.8, -rel);
      const least = rel > 0.05 ? DEEP_LEAST * homeView(step) * smooth(0.05, 0.6, rel) : 0;
      if (show <= 0.01) continue;
      for (const d of this.sets[step]) {
        if ((d.over && rel > 0.6) || d.r < least) continue;
        const shell = d.kind !== KIND.bubble;
        // Shells here are always well below the plane: what stands on it is the stage's.
        const deep = shell ? 0.45 + 0.55 * d.deep : d.deep;
        const depth = d.over ? 0.3 + 0.2 * d.deep : -(0.05 + 0.34 * deep + 0.75 * Math.max(0, rel) + 0.35 * Math.max(0, -rel));
        const spread = 1 - depth;
        // Each bobs in the water, slowly, the bigger the slower.
        const pace = 0.12 / (1 + d.r * 0.05);
        const x = camera.x + wrapDelta(d.x + Math.sin(time * pace + d.seed) * d.r * 0.5 - camera.x, s.width);
        const y = camera.y + wrapDelta(d.y + Math.cos(time * pace * 0.8 + d.seed * 1.7) * d.r * 0.5 - camera.y, s.height);
        const r = d.over ? d.r * 0.8 : d.r;
        if (Math.abs(x - camera.x) > halfW * spread + r || Math.abs(y - camera.y) > halfH * spread + r) continue;
        if (dt > 0) {
          // Carried by its own layer's current, the big ones no faster for their size.
          s.currentAt(d.x, d.y, flow, d.z);
          let vx = flow[0];
          let vy = flow[1];
          const felt = WAKE_TAKEN * (1 - smooth(0.05, WAKE_DEPTH, Math.abs(depth))) * Math.min(1, 6 / d.r);
          if (felt > 0.01) {
            view.water.sample(x, y, flow);
            vx += flow[0] * felt;
            vy += flow[1] * felt;
          }
          d.x = wrapCoord(d.x + vx * dt, s.width);
          d.y = wrapCoord(d.y + vy * dt, s.height);
        }
        const soft = d.over ? 0.85 : Math.min(0.85, 0.02 + (shell ? 0.2 : 0) + 0.3 * deep + 0.42 * Math.abs(rel));
        const list = d.over ? over : under;
        if (list.count >= list.most) continue;
        const k = list.count++;
        list.at.setXYZW(k, x, depth * above, y, r);
        list.look.setXYZW(k, d.kind, soft, show * (d.over ? 0.3 : 1 - 0.35 * soft), d.seed);
        this.lay(list, k, d.x, d.y, d.r, d.seed, time * d.spin, s);
      }
    }
    this.solid(s, view, camera, halfW, halfH, above);
    for (const list of [under, over]) {
      list.geometry.instanceCount = list.count;
      list.at.needsUpdate = list.look.needsUpdate = list.turn.needsUpdate = true;
    }
  }

  /**
   * How a shell lies where it is: it rolls and turns as the water takes it along, the bigger the slower. Its lie follows
   * from its place alone, in whole rolls round the pool, so nothing jumps where the pool comes round.
   * @param {DriftView["under"]} list
   * @param {number} k
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {number} seed
   * @param {number} spin a turn of its own
   * @param {CellStage} s
   */
  lay(list, k, x, y, r, seed, spin, s) {
    const rolls = (/** @type {number} */ length) => (Math.max(1, Math.round(length / (r * ROLL * TAU))) * TAU) / length;
    const along = x * rolls(s.width);
    const down = y * rolls(s.height);
    list.turn.setXYZ(k, TIPPED * Math.sin(down + seed), TIPPED * Math.sin(along + seed * 1.7), seed + spin + 0.6 * Math.sin(along) + 0.6 * Math.cos(down));
  }

  /**
   * The stage's own shells: those in the way of what the player meets, sharp on the play plane; those of the water below
   * it soft and further down, coming up as the line sinks; those it has outgrown fading out.
   * @param {CellStage} s
   * @param {CellStageRenderer} view
   * @param {Camera} camera
   * @param {number} halfW half the view, world units
   * @param {number} halfH
   * @param {number} above how high the lens stands over the play plane
   */
  solid(s, view, camera, halfW, halfH, above) {
    const S = s.shells;
    if (!S) return;
    const list = this.under;
    const seen = seenDepth(s);
    for (let k = 0; k < S.count && list.count < list.most; k++) {
      const off = seen < 0 ? 0 : S.z[k] - seen;
      const past = Math.max(0, Math.abs(off) - SHELL_REACH);
      const show = 1 - smooth(off > 0 ? 0.12 : 0.02, off > 0 ? 0.3 : 0.12, past);
      if (show <= 0.01) continue;
      const depth = off > 0 ? -Math.min(0.9, past * 4) : 0;
      const spread = 1 - depth;
      const x = camera.x + wrapDelta(S.x[k] - camera.x, s.width);
      const y = camera.y + wrapDelta(S.y[k] - camera.y, s.height);
      const r = S.r[k] / DISC;
      if (Math.abs(x - camera.x) > halfW * spread + r || Math.abs(y - camera.y) > halfH * spread + r) continue;
      const n = list.count++;
      const seed = (k * 37 + 11) % 997;
      list.at.setXYZW(n, x, depth * above, y, r);
      list.look.setXYZW(n, S.kind[k], Math.min(0.85, past * 4), show, seed);
      this.lay(list, n, S.x[k], S.y[k], S.r[k], seed, 0, s);
    }
  }

  dispose() {
    this.under.geometry.dispose();
    this.over.geometry.dispose();
    this.material.dispose();
  }
}

/** @param {number} a @param {number} b @param {number} x */
function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
