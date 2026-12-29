// @ts-check
// Where the Creature editor stands, after Spore's own (claude_references/videos): a pale stone dais in a clearing of round
// clay trees, blue trees and lavender hills behind them in the haze, a lilac sky with fat white clouds. All made here from a
// seed: no image assets. It never changes, so it is a handful of merged meshes, lit by the scene's lights and casting no
// shadows of its own. Render-side only.

import * as THREE from "three";

/** The dais: its radius and the height of its top, scene units. */
export const DAIS = Object.freeze({ radius: 1.28, height: 0.14 });
/** The colour the distance fades to. */
const HAZE = new THREE.Color(0x8f9fcb);

/** A small deterministic generator. @param {number} seed */
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Clay noise: three crossed sines, smooth and cheap. @param {number} x @param {number} y @param {number} z */
const lumps = (x, y, z) => (Math.sin(x * 1.7 + y * 2.3) + Math.sin(y * 1.9 - z * 2.1 + 1.3) + Math.sin(z * 1.6 + x * 2.7 + 4.1)) / 3;

/** Geometries joined into one, each with its own colour a vertex. */
class Pile {
  constructor() {
    /** @type {number[]} */
    this.p = [];
    /** @type {number[]} */
    this.n = [];
    /** @type {number[]} */
    this.c = [];
    /** @type {number[]} */
    this.i = [];
  }

  /**
   * @param {THREE.BufferGeometry} g
   * @param {THREE.Matrix4} m
   * @param {(v: THREE.Vector3, n: THREE.Vector3, k: number) => THREE.Color} colour from a vertex and its normal, as placed, and its index
   */
  add(g, m, colour) {
    const base = this.p.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const { position, normal } = g.attributes;
    for (let k = 0; k < position.count; k++) {
      v.fromBufferAttribute(position, k).applyMatrix4(m);
      n.fromBufferAttribute(normal, k).applyMatrix3(nm).normalize();
      const c = colour(v, n, k);
      this.p.push(v.x, v.y, v.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(c.r, c.g, c.b);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
    else for (let k = 0; k < position.count; k++) this.i.push(base + k);
  }

  /** @param {THREE.Material} material */
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return new THREE.Mesh(g, material);
  }
}

/** A round clump of leaves: a ball scalloped all over, as Spore's trees were modelled. @param {number} detail */
function clumpGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  // Leaf centres spread evenly over the ball; the surface is highest over each and creased between them.
  const N = 90;
  const leaves = Array.from({ length: N }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / N;
    const a = i * 2.399963;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  const crease = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let best = -1;
    for (const l of leaves) best = Math.max(best, l.dot(v));
    const d = Math.acos(Math.min(1, best)) / 0.21;
    const bump = Math.sqrt(Math.max(0, 1 - d * d * 0.8));
    crease[i] = bump;
    const r = 0.9 + 0.1 * bump + 0.05 * lumps(v.x * 2, v.y * 2, v.z * 2);
    pos.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  // The ball's faces share no vertices; smooth normals come from the ball itself, tipped a little by each leaf.
  const nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let best = -1;
    let leaf = leaves[0];
    for (const l of leaves) {
      const d = l.dot(v);
      if (d > best) (best = d), (leaf = l);
    }
    v.addScaledVector(v.clone().sub(leaf), 2.2).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  g.userData.crease = crease;
  return g;
}

/**
 * The glade.
 * @returns {{ group: THREE.Group, sky: THREE.Texture, fog: THREE.Fog, dais: THREE.Group }}
 */
export function makeGlade() {
  const group = new THREE.Group();
  const rnd = lcg(20081);
  const clay = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });

  // The ground: warm earth round the dais, grass beyond it, mottled, rising a little to the trees.
  {
    const g = new THREE.CircleGeometry(46, 96, 0, Math.PI * 2);
    const rings = new THREE.RingGeometry(0.01, 46, 120, 70);
    g.dispose();
    const pos = rings.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const earth = new THREE.Color(0x7d6238);
    const grass = new THREE.Color(0x66743a);
    const deep = new THREE.Color(0x4c5c30);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // Rings nearer the middle are finer.
      const r0 = Math.hypot(x, y) / 46;
      const r = 46 * r0 * r0;
      const a = Math.atan2(y, x);
      const px = Math.cos(a) * r;
      const pz = Math.sin(a) * r;
      const mott = lumps(px * 0.9, pz * 0.9, 2) * 0.5 + lumps(px * 2.6, 1, pz * 2.6) * 0.5;
      const green = THREE.MathUtils.smoothstep(r + mott * 1.3, 2.1, 3.6);
      c.copy(earth).lerp(grass, green).lerp(deep, green * THREE.MathUtils.clamp(mott * 0.9 + 0.15, 0, 0.8));
      c.multiplyScalar(1 + 0.13 * lumps(px * 4.1, pz * 3.7, 5));
      col.set([c.r, c.g, c.b], i * 3);
      pos.setXYZ(i, px, pz, r > 3 ? 0.05 * lumps(px * 0.6, pz * 0.6, 0) + 0.012 * (r - 3) : 0);
    }
    rings.setAttribute("color", new THREE.BufferAttribute(col, 3));
    // Laid flat: the ring's y runs away along the ground.
    rings.rotateX(-Math.PI / 2);
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -pos.getZ(i));
    const idx = /** @type {THREE.BufferAttribute} */ (rings.index);
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, b);
    }
    rings.computeVertexNormals();
    const ground = new THREE.Mesh(rings, clay);
    ground.receiveShadow = true;
    group.add(ground);
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const clump = clumpGeometry(9);
  const farClump = clumpGeometry(3);
  const limb = new THREE.CylinderGeometry(0.72, 1, 1, 9, 1);
  limb.translate(0, 0.5, 0);
  const up = new THREE.Vector3(0, 1, 0);

  /** @param {Pile} pile @param {THREE.Vector3} a @param {THREE.Vector3} b @param {number} r @param {THREE.Color} bark */
  const branch = (pile, a, b, r, bark) => {
    const d = b.clone().sub(a);
    m4.compose(a, q.setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(r, d.length(), r));
    pile.add(limb, m4, (v, n) => bark.clone().multiplyScalar(0.72 + 0.28 * n.x + 0.1 * Math.sin(v.x * 40 + v.z * 40)));
  };

  // The trees round the clearing: a trunk that forks, and clumps of leaves at the ends.
  const near = new Pile();
  const bark = new THREE.Color(0x6b4f31);
  const lit = new THREE.Color(0x9ab544);
  const dark = new THREE.Color(0x566d2a);
  const leafColour = (/** @type {number} */ y0, /** @type {number} */ y1, crease = /** @type {Float32Array} */ (clump.userData.crease)) => (/** @type {THREE.Vector3} */ v, /** @type {THREE.Vector3} */ n, /** @type {number} */ k) => {
    const h = THREE.MathUtils.clamp((v.y - y0) / (y1 - y0), 0, 1);
    return dark.clone().lerp(lit, THREE.MathUtils.clamp(0.42 + 0.34 * n.y + 0.42 * h, 0, 1)).multiplyScalar(0.62 + 0.42 * crease[k]);
  };
  /** @param {number} x @param {number} z @param {number} s */
  const tree = (x, z, s) => {
    const foot = new THREE.Vector3(x, 0, z);
    const fork = new THREE.Vector3(x + (rnd() - 0.5) * 0.5 * s, 1.25 * s, z + (rnd() - 0.5) * 0.4 * s);
    branch(near, foot, fork, 0.2 * s, bark);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.7;
      const out = (i === 0 ? 0.2 : 1.05 + 0.45 * rnd()) * s;
      const end = new THREE.Vector3(fork.x + Math.cos(a) * out, fork.y + (i === 0 ? 1.75 : 0.35 + 1.05 * rnd()) * s, fork.z + Math.sin(a) * out);
      branch(near, fork, end, 0.09 * s, bark);
      const r = (0.72 + 0.34 * rnd()) * s;
      m4.compose(end, q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), new THREE.Vector3(r, r * 0.88, r));
      near.add(clump, m4, leafColour(end.y - r, end.y + r));
    }
  };
  const ring = 13;
  for (let i = 0; i < ring; i++) {
    const a = ((i + 0.5) / ring) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
    const r = 9.5 + rnd() * 4.5;
    tree(Math.cos(a) * r, Math.sin(a) * r, 0.85 + rnd() * 0.45);
  }
  // Bushes at the grass's edge.
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 12.5 + rnd() * 5;
    const s = 0.4 + rnd() * 0.5;
    m4.compose(new THREE.Vector3(Math.cos(a) * r, 0.2 * s, Math.sin(a) * r), q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0)), new THREE.Vector3(s * 1.4, s * 0.8, s));
    near.add(farClump, m4, leafColour(-0.2, s, farClump.userData.crease));
  }
  group.add(near.mesh(clay));

  // The blue wood and the hills behind it, already half sky.
  const far = new Pile();
  const blue = new THREE.Color(0x587092);
  const blueLit = new THREE.Color(0x8199bb);
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + (rnd() - 0.5) * 0.1;
    const r = 21 + rnd() * 7;
    const s = 1.15 + rnd() * 0.8;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    branch(far, new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 1.7 * s, z), 0.12 * s, new THREE.Color(0x4f5f86));
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Vector3(x + (rnd() - 0.5) * 2 * s, (1.5 + rnd() * 1.4) * s, z + (rnd() - 0.5) * 2 * s);
      const b = (0.75 + 0.35 * rnd()) * s;
      m4.compose(c, q.identity(), new THREE.Vector3(b, b * 0.9, b));
      far.add(farClump, m4, (_v, n) => blue.clone().lerp(blueLit, 0.45 + 0.45 * n.y));
    }
  }
  const hill = new THREE.SphereGeometry(1, 26, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  const hillLow = new THREE.Color(0x8f93c8);
  const hillHigh = new THREE.Color(0xb9b3e2);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    const r = 38 + rnd() * 8;
    const w = 4.5 + rnd() * 4;
    const h = 6 + rnd() * 7;
    m4.compose(new THREE.Vector3(Math.cos(a) * r, -0.5, Math.sin(a) * r), q.setFromEuler(new THREE.Euler(0, rnd() * 6, (rnd() - 0.5) * 0.14)), new THREE.Vector3(w, h, w * 0.8));
    far.add(hill, m4, (v, n) => hillLow.clone().lerp(hillHigh, THREE.MathUtils.clamp(v.y / 18 + 0.25 * n.x + 0.1, 0, 1)));
  }
  const white = new THREE.Color(0xf4f2fb);
  const under = new THREE.Color(0xc6bfe6);
  const puff = new THREE.IcosahedronGeometry(1, 3);
  {
    const pn = puff.attributes.normal;
    const pp = puff.attributes.position;
    for (let i = 0; i < pn.count; i++) pn.setXYZ(i, pp.getX(i), pp.getY(i), pp.getZ(i));
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
    const r = 34 + rnd() * 6;
    const y = 9 + rnd() * 6;
    const s = 1.1 + rnd() * 0.9;
    for (let k = 0; k < 6; k++) {
      const b = (0.8 + rnd() * 0.9) * s;
      const along = (k - 2.5) * 1.15 * s;
      m4.compose(new THREE.Vector3(Math.cos(a) * r - Math.sin(a) * along, y + rnd() * 0.5 * s, Math.sin(a) * r + Math.cos(a) * along), q.identity(), new THREE.Vector3(b * 1.3, b * 0.78, b));
      far.add(puff, m4, (_v, n) => under.clone().lerp(white, THREE.MathUtils.clamp(0.6 + 0.6 * n.y, 0, 1)));
    }
  }
  // Unlit: the haze has taken their light.
  const farMesh = far.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  group.add(farMesh);

  // Tufts of grass on the green.
  {
    const blade = new THREE.ConeGeometry(0.02, 1, 4, 3);
    blade.translate(0, 0.5, 0);
    const bp = blade.attributes.position;
    for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) + 0.22 * bp.getY(i) ** 2);
    blade.computeVertexNormals();
    const tufts = new Pile();
    const g0 = new THREE.Color(0x5d6f38);
    const g1 = new THREE.Color(0xa9b661);
    for (let i = 0; i < 150; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 3.6 + rnd() * rnd() * 8;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      for (let k = 0; k < 7; k++) {
        const h = 0.14 + rnd() * 0.24;
        m4.compose(new THREE.Vector3(x + (rnd() - 0.5) * 0.16, 0, z + (rnd() - 0.5) * 0.16), q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5)), new THREE.Vector3(1, h, 1));
        tufts.add(blade, m4, (v) => g0.clone().lerp(g1, Math.min(1, v.y / 0.3)));
      }
    }
    group.add(tufts.mesh(clay));
  }

  const dais = makeDais();
  group.add(dais);
  return { group, sky: skyTexture(), fog: new THREE.Fog(HAZE, 14, 52), dais };
}

/** The dais: a low round of pale stone, worn rings on its top and a stepped rim. */
function makeDais() {
  const g = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const x = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const mid = 512;
  const shade = x.createRadialGradient(mid, mid, 40, mid, mid, 512);
  shade.addColorStop(0, "#b3b7b9");
  shade.addColorStop(0.8, "#a9adb0");
  shade.addColorStop(1, "#c2c5c6");
  x.fillStyle = shade;
  x.fillRect(0, 0, 1024, 1024);
  const rnd = lcg(77);
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "70,76,84"}, ${0.025 + rnd() * 0.04})`;
    const r = 2 + rnd() * 12;
    x.beginPath();
    x.arc(rnd() * 1024, rnd() * 1024, r, 0, 7);
    x.fill();
  }
  // Turned rings, each with a shadow on one side and a light on the other.
  for (const [r, w] of [[92, 3], [140, 2], [196, 4], [246, 2], [300, 3], [352, 2], [404, 4]]) {
    x.lineWidth = w;
    x.strokeStyle = "rgba(78, 84, 92, 0.42)";
    x.beginPath();
    x.arc(mid, mid, r, 0, 7);
    x.stroke();
    x.strokeStyle = "rgba(255, 255, 255, 0.4)";
    x.beginPath();
    x.arc(mid, mid, r + w, 0, 7);
    x.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const { radius: R, height: H } = DAIS;
  const top = new THREE.Mesh(new THREE.CircleGeometry(R * 0.93, 96), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = H;
  top.receiveShadow = true;
  const profile = [
    [R * 0.93, H], [R * 0.935, H + 0.012], [R * 0.985, H + 0.014], [R, H - 0.004], [R * 1.005, H * 0.62], [R * 1.05, H * 0.55], [R * 1.075, H * 0.48], [R * 1.08, 0],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  const stone = new THREE.MeshStandardMaterial({ color: 0xb4b8ba, roughness: 0.82, side: THREE.DoubleSide });
  const rim = new THREE.Mesh(new THREE.LatheGeometry(profile, 128), stone);
  rim.receiveShadow = true;
  g.add(top, rim);
  return g;
}

/** The sky: slate blue overhead, lilac, then a rose glow over the hills. */
function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 512;
  const x = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const g = x.createLinearGradient(0, 0, 0, 512);
  // An equirectangular picture: the horizon is half way down.
  g.addColorStop(0, "#54718f");
  g.addColorStop(0.24, "#7f94bd");
  g.addColorStop(0.38, "#a9abdd");
  g.addColorStop(0.46, "#cdbfe8");
  g.addColorStop(0.5, "#e4c8e6");
  g.addColorStop(0.53, "#8f9fcb");
  g.addColorStop(1, "#5c6a58");
  x.fillStyle = g;
  x.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
