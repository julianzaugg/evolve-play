// @ts-check
// The 3D cell batch's shaders (cell-batch.js), and the texture layout they read: each cell is one row of a
// float texture, its membrane outline in the first 64 columns, then its pose and its colours. The vertex
// shaders shape every body and place every part from its cell's row; nothing here holds state.
// Frame: a cell's nose along +x, its right flank along +z, its back up +y (see cell-batch.js).

import * as THREE from "three";

/** How high the body's back stands, over its radius: a puffy pebble, as Spore's cells are. */
export const THICK = 0.62;
/** Outline points per cell, round the membrane; the body grids sample these columns. */
export const COLUMNS = 64;
/** Texture columns after the outline: the cell's pose, then what never changes for it. */
export const COL = Object.freeze({
  /** x, depth, y (three's x, y, z), heading */
  place: 64,
  /** growth scale, radius, aspect as drawn (1 when round), the eyes' glance phase */
  size: 65,
  /** beat, stroke, bite, fed */
  motion: 66,
  /** gaze on (0/1), gaze, darts loaded, toxin charged */
  state: 67,
  /** mood code (`MOOD_CODES`), jet pulse, the spine's width at the tail, how far a body's swimming wave throws it, in radii */
  mood: 68,
  /** body colour, the cytoplasm's opacity */
  base: 69,
  /** pattern colour, pattern kind (0 none, 1 stripes, 2 spots) */
  pattern: 70,
  /** rim light colour, pellicle ridges */
  rim: 71,
  /** pattern scale, pattern seed, flagellum length */
  look: 72,
  /** membrane colour */
  membrane: 73,
  /** parts' colour (knobs, cilia, snout), theca plates' opacity */
  dark: 74,
  /** iris colour, theca seed */
  iris: 75,
  /** mouth's inside colour */
  hole: 76,
  /** theca colour */
  theca: 77,
  /** theca seams' colour */
  seam: 78,
  /** how wide the body's spine makes it at its first four joints (the fifth is in `mood`.z) */
  form: 79,
  /** a tissue body's cells as drawn (0 for a lone cell), how hard its tentacles hold, its muscles' flex, its bend */
  tissue: 80,
});
export const WIDTH = 81;

/** GLSL both stages share: the cell texture and how to read it. */
export const COMMON_GLSL = /* glsl */ `
  uniform highp sampler2D uCells;
  uniform float uTime;
  varying vec3 vPartColour;
  varying vec3 vPartGlow;
  varying vec3 vCellPos;
  flat varying float vRow;
  vec4 cellTexel(int row, int col) { return texelFetch(uCells, ivec2(col, row), 0); }
`;

/** GLSL for the vertex stage: placing a body's vertex, or a part, from its cell's row. */
export const VERTEX_GLSL = /* glsl */ `
  ${COMMON_GLSL}
  attribute vec4 aI0;
  uniform vec3 uCream;
  #define CELL_THICK ${THICK.toFixed(2)}
  #define CELL_TAU 6.28318530718

  // The outline at an angle from the nose, between columns: (x, y) in the cell's frame, its radial scale.
  vec3 cellRim(int row, float a) {
    float u = fract(a / CELL_TAU) * 64.0;
    int i0 = int(floor(u)) & 63;
    float f = u - floor(u);
    return mix(cellTexel(row, i0).xyz, cellTexel(row, (i0 + 1) & 63).xyz, f);
  }

  // How high the body stands at a place along it (x from the middle, the nose positive), against a plain
  // oval's: it rises and falls with the width its spine gives it there, so a slim tail is slim all round.
  float cellHeight(int row, float x) {
    vec4 size = cellTexel(row, ${COL.size});
    vec4 form = cellTexel(row, ${COL.form});
    float at = clamp(0.5 - 0.5 * x / (size.y * size.z), 0.0, 1.0) * 4.0;
    int j = min(3, int(at));
    float f = at - float(j);
    f = f * f * (3.0 - 2.0 * f);
    float next = j < 3 ? form[j + 1] : cellTexel(row, ${COL.mood}).z;
    return clamp(mix(1.0, mix(form[j], next, f), 0.75), 0.35, 1.3);
  }

  // A point on the body's back, f of the way out from the middle (0) to the rim (1).
  vec3 cellSurface(int row, float a, float f) {
    vec3 rim = cellRim(row, a);
    float r = cellTexel(row, ${COL.size}).y;
    return vec3(rim.x * f, r * CELL_THICK * (1.0 + 0.2 * (rim.z - 1.0) * f * f) * sqrt(max(0.0, 1.0 - f * f)) * cellHeight(row, rim.x * f), rim.y * f);
  }

  // The body's back over a point of its plane: how high it stands there.
  float cellBack(int row, vec2 c) {
    vec4 size = cellTexel(row, ${COL.size});
    float f = min(0.96, length(c) / max(0.001, length(cellRim(row, atan(c.y / size.y, c.x / (size.y * size.z))).xy)));
    return size.y * CELL_THICK * sqrt(1.0 - f * f) * cellHeight(row, c.x);
  }

  // How far a point of a body has swung round with it, for its normal (cellFlex sets it, cellTurn reads it).
  float cellSwing = 0.0;
  // A body of many cells is limber: it bends round its turns like an animal, and swims by a wave that runs down it,
  // widest at the tail. The whole of it goes, parts and organs too. One cell does the same, shorter and stiffer.
  vec3 cellFlex(int row, vec3 v) {
    float bend = cellTexel(row, ${COL.tissue}).w;
    float wave = cellTexel(row, ${COL.mood}).w;
    cellSwing = 0.0;
    if (bend == 0.0 && wave == 0.0) return v;
    vec4 size = cellTexel(row, ${COL.size});
    float half_ = size.y * size.z;
    // Along its middle line, an arc; what trails past the ends goes on straight.
    float s = clamp(v.x, -half_ * 1.05, half_ * 1.05);
    float k = bend / half_;
    float a = k * s;
    vec2 mid = abs(k) < 1e-5 ? vec2(s, 0.0) : vec2(sin(a) / k, (1.0 - cos(a)) / k);
    float u = 0.5 - 0.5 * s / half_;
    float phase = cellTexel(row, ${COL.motion}).x * 0.35 - u * 4.4;
    float throwOut = wave * size.y * (0.12 + 0.88 * u * u);
    mid.y += sin(phase) * throwOut;
    a += cos(phase) * throwOut * 2.2 / half_;
    cellSwing = a;
    vec2 along = vec2(cos(a), sin(a));
    return vec3(mid + along * (v.x - s) + vec2(-along.y, along.x) * v.z, v.y).xzy;
  }

  // From the cell's own frame, at adult size, to the batch's: flexed, grown, turned and placed.
  vec3 cellToBatch(int row, vec3 v) {
    v = cellFlex(row, v);
    vec4 at = cellTexel(row, ${COL.place});
    float s = cellTexel(row, ${COL.size}).x;
    float c = cos(at.w);
    float sn = sin(at.w);
    v *= s;
    return vec3(at.x + v.x * c - v.z * sn, at.y + v.y, at.z + v.x * sn + v.z * c);
  }
  vec3 cellTurn(int row, vec3 n) {
    float h = cellTexel(row, ${COL.place}).w + cellSwing;
    float c = cos(h);
    float sn = sin(h);
    return vec3(n.x * c - n.z * sn, n.y, n.x * sn + n.z * c);
  }

  // A rotation taking +y to d.
  mat3 cellAim(vec3 d) {
    vec3 helper = abs(d.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t = normalize(cross(helper, d));
    return mat3(t, d, cross(t, d));
  }
  // A rotation about +y, as three's rotation.y.
  mat3 cellRotY(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  }

  // A part's vertex: its unit geometry scaled by s, turned by m, scaled again by g (a group's scale, as a
  // mouth opens), and set at centre in the cell's frame.
  void cellPart(int row, vec3 centre, mat3 m, vec3 s, vec3 g, out vec3 pos, out vec3 nrm) {
    vec3 local = centre + g * (m * (position * s));
    vCellPos = local;
    pos = cellToBatch(row, local);
    nrm = cellTurn(row, normalize((m * (normal / s)) / g));
  }
`;

/** GLSL for a body layer's vertex: the grid's vertex on the cell's outline, and its normal. */
export const BODY_GLSL = /* glsl */ `
  attribute vec2 aGrid;
  uniform float uInflate;
  void cellBody(int row, out vec3 local, out vec3 nrm) {
    float col = aGrid.x;
    float th = aGrid.y;
    float r = cellTexel(row, ${COL.size}).y;
    float st = sin(th);
    float ct = cos(th);
    float h = r * CELL_THICK;
    if (col < 0.0) {
      float d = r * 0.05;
      local = vec3(0.0, ct * h * cellHeight(row, 0.0), 0.0);
      nrm = normalize(vec3(-h * (cellHeight(row, d) - cellHeight(row, -d)) / (2.0 * d), sign(ct), 0.0));
      return;
    }
    int i = int(col + 0.5);
    vec3 o = cellTexel(row, i).xyz;
    vec3 next = cellTexel(row, (i + 1) & 63).xyz;
    vec3 prev = cellTexel(row, (i + 63) & 63).xyz;
    // Taller towards where the outline bulges, evenly from none at the middle of the back, so the back has no
    // crease there.
    float swell = 1.0 + 0.2 * (o.z - 1.0) * st * st;
    local = vec3(o.x * st, ct * h * swell, o.y * st);
    vec3 alongTheta = vec3(o.x * ct, -st * h * swell + ct * h * 0.4 * (o.z - 1.0) * st * ct, o.y * ct);
    vec3 alongColumn = vec3((next.x - prev.x) * st, ct * h * 0.2 * (next.z - prev.z) * st * st, (next.y - prev.y) * st);
    // The spine's width there raises or lowers the back.
    float tall = cellHeight(row, local.x);
    float e = r * 0.05;
    float slope = (cellHeight(row, local.x + e) - cellHeight(row, local.x - e)) / (2.0 * e);
    alongTheta.y = alongTheta.y * tall + local.y * slope * alongTheta.x;
    alongColumn.y = alongColumn.y * tall + local.y * slope * alongColumn.x;
    local.y *= tall;
    nrm = normalize(cross(alongColumn, alongTheta));
  }
`;

/** The body layers' placement, run at the top of the vertex shader's main. */
export const BODY_PLACE = /* glsl */ `
  vec3 local;
  vec3 nl;
  cellBody(row, local, nl);
  vCellPos = local;
  cellPos = cellToBatch(row, local * uInflate);
  cellNormal = cellTurn(row, nl);
`;

/**
 * A lit material whose vertices are placed by `place` (GLSL run first in main, with `row` its cell's row,
 * setting `cellPos` and `cellNormal` in the batch's frame and `vPartColour`, and optionally `vPartGlow`).
 * `colour` and `emissive` replace the fragment's colour and add to its glow (default: the part's colour,
 * and its glow).
 * @param {string} key program cache key, unique to the shader's source
 * @param {THREE.MeshPhysicalMaterialParameters} params
 * @param {Record<string, THREE.IUniform>} uniforms shared by the batch, and the material's own
 * @param {{ place: string, vertex?: string, fragment?: string, colour?: string, emissive?: string }} glsl
 */
export function cellMaterial(key, params, uniforms, glsl) {
  const material = new THREE.MeshPhysicalMaterial({ ...params, vertexColors: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_GLSL}\n${glsl.vertex ?? ""}`)
      .replace(
        "#include <color_vertex>",
        `int row = int(aI0.x + 0.5);
        vRow = aI0.x;
        vec3 cellPos = vec3(0.0);
        vec3 cellNormal = vec3(0.0, 1.0, 0.0);
        vPartColour = vec3(1.0);
        vPartGlow = vec3(0.0);
        vCellPos = vec3(0.0);
        { ${glsl.place} }`,
      )
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = cellNormal;")
      .replace("#include <begin_vertex>", "vec3 transformed = cellPos;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON_GLSL}\n${glsl.fragment ?? ""}`)
      .replace("#include <color_fragment>", glsl.colour ?? "diffuseColor.rgb = vPartColour;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${glsl.emissive ?? "totalEmissiveRadiance += vPartGlow;"}`);
  };
  material.customProgramCacheKey = () => `evolve-cell-batch-${key}`;
  return material;
}

/** The body's fragment helpers: a hash for the spots. */
export const PATTERN_FRAGMENT = /* glsl */ `
  uniform float uGlow;
  float cellHash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
  float softNoise(vec2 q) {
    vec2 i = floor(q);
    vec2 f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cellHash(i), cellHash(i + vec2(1.0, 0.0)), f.x), mix(cellHash(i + vec2(0.0, 1.0)), cellHash(i + 1.0), f.x), f.y);
  }
  // Tissue seen inside a body of many cells, as it looks alive: soft, uneven cells whose nuclei show more than
  // their walls, many of them run together with a neighbour and no wall between (a syncytium, as most of a
  // rotifer is). Returns how much of a wall a point is on, how much of a nucleus, its cell's own shade, and how
  // near the middle of its cell it is (each 0..1).
  vec4 tissueAt(int row, vec2 at, float radius, float bodyLength, float count) {
    float a = atan(at.y / radius, at.x / bodyLength);
    float u = fract(a / 6.28318530718) * 64.0;
    int i0 = int(floor(u)) & 63;
    vec2 rim = mix(cellTexel(row, i0).xy, cellTexel(row, (i0 + 1) & 63).xy, u - floor(u));
    // Out from the middle, 0 to 1 at the rim, whatever shape the spine gives the body; laid on its round back, so
    // the cells narrow as it curves away.
    float f = clamp(length(at) / max(1e-3, length(rim)), 0.0, 0.999);
    float seed = cellTexel(row, ${COL.look}).y;
    vec2 q = 0.72 * asin(f) * vec2(cos(a), sin(a)) * sqrt(count) * 0.8 + seed;
    // Nothing in it is straight.
    q += 0.12 * vec2(sin(q.y * 1.9 + seed), sin(q.x * 1.7 - seed)) + 0.03 * vec2(sin(q.y * 6.7), sin(q.x * 7.1));
    float grain = max(length(dFdx(q)), length(dFdy(q)));
    vec2 i = floor(q);
    vec2 g = fract(q);
    float d1 = 8.0;
    float d2 = 8.0;
    vec2 near = vec2(0.0);
    vec2 next = vec2(0.0);
    vec2 toNear = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 h = vec2(cellHash(i + o), cellHash(i + o + 17.0));
      // They jostle a little, as living cells do.
      vec2 c = o + 0.12 + 0.76 * h + 0.04 * sin(uTime * 0.6 + h * 40.0) - g;
      float d = length(c);
      if (d < d1) { d2 = d1; next = near; d1 = d; near = i + o; toNear = c; } else if (d < d2) { d2 = d; next = i + o; }
    }
    // The same for the pair from either side: a wall between them, a trace of one, or none.
    float pair = cellHash(near + next + 0.5);
    // The first few are whole, every one.
    float apart = max(smoothstep(0.3, 0.7, pair), 1.0 - smoothstep(6.0, 26.0, count));
    float wall = mix(0.12, 1.0, apart) * (1.0 - smoothstep(0.0, 0.15 + grain, d2 - d1));
    // An oval nucleus, its own size and slant, soft at the edge.
    float own = cellHash(near + 5.0);
    float slant = own * 6.28318;
    vec2 n = vec2(toNear.x * cos(slant) + toNear.y * sin(slant), (toNear.y * cos(slant) - toNear.x * sin(slant)) * 1.35);
    float size = 0.16 + 0.06 * own;
    float nucleus = 1.0 - smoothstep(size * 0.7, size * 1.2 + grain * 0.4, length(n));
    // Too fine to see from further off, both fade rather than shimmer.
    float seen = 1.0 - smoothstep(0.22, 0.6, grain);
    float granules = softNoise(q * 8.0);
    return vec4(wall * seen, nucleus * mix(0.35, 1.0, seen), mix(cellHash(near + 9.0), granules, 0.4), 1.0 - smoothstep(0.0, 0.75, d1));
  }
`;

/** The cytoplasm's colour: the body colour with its stripes or spots and a firm pellicle's ridges. */
export const PATTERN_COLOUR = /* glsl */ `{
  int row = int(vRow + 0.5);
  vec4 size = cellTexel(row, ${COL.size});
  vec4 base = cellTexel(row, ${COL.base});
  vec4 pattern = cellTexel(row, ${COL.pattern});
  vec4 look = cellTexel(row, ${COL.look});
  float ridges = cellTexel(row, ${COL.rim}).w;
  float radius = size.y;
  float bodyLength = size.y * size.z;
  diffuseColor = vec4(base.rgb, base.a * opacity);
  vec3 q = vCellPos / radius;
  float paint = 0.0;
  if (pattern.w > 0.5 && pattern.w < 1.5) {
    // Bands across the body, as many as the 2D renderer draws, softened at their edges.
    float bands = floor(2.0 + look.x * 5.0 + 0.5);
    float u = (vCellPos.x / bodyLength * 0.5 + 0.5) * bands;
    paint = smoothstep(0.32, 0.22, abs(fract(u) - 0.5));
  } else if (pattern.w > 1.5) {
    // Round spots scattered over the back.
    vec2 g = q.xz * (2.2 + (1.0 - look.x) * 1.2) + look.y;
    vec2 i = floor(g);
    vec2 f = fract(g);
    float d = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 c = o + 0.2 + 0.6 * vec2(cellHash(i + o), cellHash(i + o + 17.0)) - f;
      d = min(d, length(c));
    }
    float spot = 0.16 + (1.0 - look.x) * 0.14;
    paint = smoothstep(spot + 0.05, spot - 0.03, d);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, pattern.rgb, paint * 0.8);
  float count = cellTexel(row, ${COL.tissue}).x;
  if (count > 0.5) {
    vec4 tissue = tissueAt(row, vCellPos.xz, radius, bodyLength, count);
    // Each cell a slightly different shade of the body, grainy, fuller in its middle; the walls no more than a
    // paler haze between them.
    vec3 flesh = diffuseColor.rgb * (0.7 + 0.48 * tissue.z) * (0.9 + 0.16 * tissue.w);
    // The first few of a body just become many are big and plain to see: each its own ball, a deep furrow between.
    float few = 1.0 - smoothstep(6.0, 26.0, count);
    flesh *= 1.0 + 0.35 * few * (tissue.w - 0.4);
    flesh = mix(flesh, flesh * 0.2 + vec3(0.06, 0.09, 0.15), tissue.y * mix(0.8, 0.95, few));
    vec3 wall = mix(mix(cellTexel(row, ${COL.membrane}).rgb, vec3(1.0), 0.2), cellTexel(row, ${COL.base}).rgb * 0.22, few);
    diffuseColor.rgb = mix(flesh, wall, tissue.x * mix(0.5, 0.9, few));
    diffuseColor.a = mix(diffuseColor.a, 1.0, 0.45);
  }
  else {
    // One cell's skin, close to: a dark back paling to its flanks, mottled, freckled, with a row of pale plates
    // down the middle of an unpatterned back, as Spore's cells have.
    float seed = look.y;
    vec2 at = vec2(vCellPos.x / bodyLength, q.z);
    float mottle = 0.62 * softNoise(q.xz * 2.7 + seed) + 0.38 * softNoise(q.xz * 7.0 - seed);
    vec3 skin = diffuseColor.rgb * (0.74 + 0.5 * mottle);
    float flank = smoothstep(0.3, 1.0, length(at));
    skin = mix(skin * 0.9, mix(skin, cellTexel(row, ${COL.membrane}).rgb, 0.55), flank);
    if (pattern.w < 0.5) {
      float along = (at.x * 0.5 + 0.5) * 6.0;
      float n = floor(along);
      if (n > 0.5 && n < 5.0) {
        vec2 plate = vec2((fract(along) - 0.5) / 0.36, q.z / (0.2 - 0.022 * abs(n - 2.5)));
        skin = mix(skin, mix(pattern.rgb, cellTexel(row, ${COL.membrane}).rgb, 0.6), 0.5 * smoothstep(1.0, 0.55, length(plate)));
      }
    }
    vec2 g = q.xz * 7.5 + seed * 3.0;
    vec2 fi = floor(g);
    float own = cellHash(fi + 3.0);
    float freckle = smoothstep(0.24, 0.1, length(fract(g) - 0.25 - 0.5 * vec2(cellHash(fi), cellHash(fi + 17.0)))) * step(0.5, own);
    float fine = max(length(dFdx(g)), length(dFdy(g)));
    skin = mix(skin, own > 0.78 ? skin * 0.5 : min(vec3(1.0), skin * 1.35 + 0.08), freckle * 0.65 * (1.0 - smoothstep(0.25, 0.7, fine)));
    diffuseColor.rgb = skin;
  }
  if (ridges > 0.0) {
    // A firm pellicle's ridges, running nose to tail round the body.
    float around = atan(vCellPos.z, vCellPos.y);
    float line = smoothstep(0.08, 0.0, abs(fract(around * 3.5) - 0.5) - 0.42);
    diffuseColor.rgb *= 1.0 - 0.22 * ridges * line;
  }
}`;

/** The cytoplasm's light: darker towards the edge, a thin rim light, and its own colour glowing through. */
export const PATTERN_EMISSIVE = /* glsl */ `
  {
    int row = int(vRow + 0.5);
    float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
    diffuseColor.rgb *= 1.0 - 0.38 * smoothstep(0.35, 0.9, edge);
    totalEmissiveRadiance += cellTexel(row, ${COL.rim}).rgb * pow(edge, 5.0) * 0.3;
    // Through its own skin, so what is painted on it stays plain to see.
    totalEmissiveRadiance += diffuseColor.rgb * uGlow;
  }
`;

/** A theca's plates: a 3D Voronoi of the shell's own coordinates, dark seams, a girdle across the middle. */
export const THECA_FRAGMENT = /* glsl */ `
  vec3 thecaHash(vec3 q) {
    q = vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)));
    return fract(sin(q) * 43758.5453);
  }
`;
export const THECA_COLOUR = /* glsl */ `{
  int row = int(vRow + 0.5);
  vec4 size = cellTexel(row, ${COL.size});
  float bodyLength = size.y * size.z;
  vec3 q = vec3(vCellPos.x / bodyLength, vCellPos.y / size.y, vCellPos.z / size.y) * 2.2 + cellTexel(row, ${COL.iris}).w;
  vec3 i = floor(q);
  vec3 f = fract(q);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 c = o + 0.15 + 0.7 * thecaHash(i + o) - f;
    float d = dot(c, c);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  float seam = smoothstep(0.09, 0.02, sqrt(d2) - sqrt(d1));
  float girdle = smoothstep(0.05, 0.015, abs(vCellPos.x / bodyLength + 0.05));
  float line = max(seam, girdle);
  diffuseColor.rgb = mix(cellTexel(row, ${COL.theca}).rgb, cellTexel(row, ${COL.seam}).rgb, line);
  diffuseColor.a = mix(cellTexel(row, ${COL.dark}).w, 0.95, line) * opacity;
}`;

/** The halo: a bright rim where the membrane is seen edge on, as phase contrast shows a cell. */
export function haloMaterial(/** @type {Record<string, THREE.IUniform>} */ uniforms, /** @type {number} */ strength) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...uniforms, uStrength: { value: strength }, uColour: { value: new THREE.Color(0.75, 1, 0.95) } },
    vertexShader: /* glsl */ `
      ${VERTEX_GLSL}
      ${BODY_GLSL}
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        int row = int(aI0.x + 0.5);
        vRow = aI0.x;
        vPartColour = vec3(0.0);
        vPartGlow = vec3(0.0);
        vec3 cellPos;
        vec3 cellNormal;
        ${BODY_PLACE}
        vec4 mv = modelViewMatrix * vec4(cellPos, 1.0);
        vNormal = normalize(normalMatrix * cellNormal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      uniform vec3 uColour;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
        float a = pow(edge, 2.6) * uStrength;
        gl_FragColor = vec4(uColour * a, a);
      }`,
  });
}

// Parts. Each places its unit geometry from its instance's numbers (aI0, and aI1 where it has eight).

/**
 * What a placed part's instance carries beyond its place: its size, its turn from straight out of the
 * membrane, and its level (1 to 3). Every part's shader starts with these.
 */
export const PART_VERTEX = /* glsl */ `
  attribute vec4 aI1;
  #define partSize aI1.x
  #define partTurn aI1.y
  #define partLevel aI1.z
`;

/**
 * A whip: a tapering tube whose centreline beats as a travelling wave, for flagella and a mouth's feeding
 * tendrils. Given its root `b`, direction `d`, length `len`, root width `width`, sweep `amp`, waves along it
 * `waves` and phase `w`, it sets the vertex.
 */
const WHIP = /* glsl */ `
  vec2 n = vec2(-d.y, d.x);
  float t = aTube.x;
  float wave = sin(w - t * waves) * amp * t;
  float lift = sin(w * 0.7 - t * 4.0) * r * 0.08 * t + r * rise;
  vec2 c = b + d * t * len + n * wave;
  float slope = -cos(w - t * waves) * waves * amp * t + sin(w - t * waves) * amp;
  vec3 tangent = normalize(vec3(d.x * len + n.x * slope, 0.0, d.y * len + n.y * slope));
  vec3 side = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, tangent);
  vec3 centre = vec3(c.x, lift, c.y);
  vec3 local;
  vec3 nl;
  if (aTube.z > 0.5) {
    local = centre + tangent * width * 0.3;
    nl = tangent;
  } else {
    vec3 radial = side * cos(aTube.y) + up * sin(aTube.y);
    local = centre + radial * width * (1.0 - 0.86 * t);
    nl = radial;
  }
  vCellPos = local;
  cellPos = cellToBatch(row, local);
  cellNormal = cellTurn(row, nl);
`;

/**
 * A flagellum: a fleshy whip, body-coloured at the root and cream at the tip, with a pale band round its root
 * for each level.
 */
export const FLAGELLUM_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec4 motion = cellTexel(row, ${COL.motion});
  float len = cellTexel(row, ${COL.look}).z * (0.35 + 0.65 * partSize);
  float a = aI0.y;
  float front = aI0.w;
  vec2 b = cellRim(row, a).xy * 0.94;
  // Pointing out from the membrane, swept towards the tail unless it pulls from the front, then turned.
  vec2 d = vec2(cos(a), sin(a));
  if (front < 0.85) { d.x -= 0.8 * (1.0 - front); d = normalize(d); }
  d = vec2(d.x * cos(partTurn) - d.y * sin(partTurn), d.x * sin(partTurn) + d.y * cos(partTurn));
  float w = motion.x + aI0.z;
  float amp = r * 0.32 * motion.y * sqrt(partSize);
  float width = r * (0.088 + 0.014 * partLevel) * (0.4 + 0.6 * partSize);
  float waves = 7.0;
  float rise = 0.04;
  ${WHIP}
  vec3 root = cellTexel(row, ${COL.base}).rgb;
  float bands = t < 0.09 * partLevel + 0.05 ? smoothstep(0.35, 0.5, abs(fract((t - 0.05) / 0.09) - 0.5)) * step(0.05, t) : 0.0;
  vPartColour = mix(mix(root, uCream, clamp((t - 0.25) / 0.6, 0.0, 1.0)), uCream, bands * 0.75);
`;

/** A flagellum's socket, where it leaves the membrane. */
export const KNOB_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec2 b = cellRim(row, aI0.y).xy * 0.95;
  float s = r * (0.135 + 0.012 * partLevel) * (0.4 + 0.6 * partSize);
  cellPart(row, vec3(b.x, r * 0.06, b.y), mat3(1.0), vec3(s, s * 0.85, s), vec3(1.0), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.dark}).rgb;
`;

/**
 * Cilia: fleshy lashes, a comb of long ones or two rows of short, paler at their tips, beating in a metachronal wave
 * (aI0: row, angle, which row of the patch, place in it; aI1.w their length, in radii).
 */
export const CILIUM_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec4 motion = cellTexel(row, ${COL.motion});
  float a = aI0.y;
  bool rim = aI0.z < 0.5;
  vec3 at = cellSurface(row, a, rim ? 1.0 : 0.9);
  if (rim) at.y = 0.0;
  // A comb beats nearly as one, so its tips never bunch; along a fringe the beat runs as a wave.
  float comb = smoothstep(0.38, 0.58, aI1.w);
  float swing = sin(motion.x * 0.62 - aI0.w * mix(0.45, 0.16, comb) - aI0.z - a * comb);
  float tilt = (swing > 0.0 ? swing * 0.7 : swing * 0.3) * min(1.6, motion.y) * mix(1.0, 0.7, comb);
  float da = a + partTurn + tilt;
  vec3 dir = normalize(vec3(cos(da), rim ? 0.15 : 0.55, sin(da)));
  float wide = r * (0.018 + 0.045 * aI1.w + 0.004 * partLevel) * sqrt(partSize);
  // Each a limber lash, curling the more towards its tip, back on the way forward and out on the stroke.
  float len = r * (0.9 + 0.1 * partLevel) * aI1.w * partSize * (rim ? 1.0 : 0.75);
  float curl = (0.25 + 0.55 * swing) * (sin(a) < 0.0 ? 1.0 : -1.0);
  at += vec3(-dir.z, 0.0, dir.x) * curl * len * position.y * position.y;
  cellPart(row, at, cellAim(dir), vec3(wide, len, wide), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(cellTexel(row, ${COL.dark}).rgb, uCream, smoothstep(0.0, 0.9, position.y) * 0.8);
`;

/**
 * Spikes: a horn swept back a little, dark where it leaves its socket and cream to the tip, a shorter one
 * either side of it (aI0: row, angle, width, length; aI1.w which of the three).
 */
export const SPINE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec3 at = cellSurface(row, a, 0.95);
  at.y = r * 0.08;
  float sweep = partTurn - 0.18 * (sin(a) < 0.0 ? -1.0 : 1.0) * (cos(a) > -0.95 ? 1.0 : 0.0) * (cos(a) < 0.95 ? 1.0 : 0.0);
  float da = a + sweep;
  vec3 dir = normalize(vec3(cos(da), 0.12, sin(da)));
  cellPart(row, at, cellAim(dir), vec3(aI0.z, aI0.w, aI0.z), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(uHorn, uCream, smoothstep(0.02, 0.5, position.y));
`;
/** A spike's socket: a collar of the cell's own flesh, one for each horn's root. */
export const SOCKET_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec2 b = cellRim(row, aI0.y).xy * 0.96;
  float s = aI0.z * 1.5;
  cellPart(row, vec3(b.x, r * 0.07, b.y), mat3(1.0), vec3(s, s * 0.8, s), vec3(1.0), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.dark}).rgb;
`;

/** A dart sac: a clear swelling in the membrane, holding the darts ready. */
export const SAC_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec3 at = cellSurface(row, a, 0.84);
  at.y *= 0.7;
  cellPart(row, at, cellRotY(-a - partTurn), vec3(0.2, 0.14, 0.3 + 0.03 * partLevel) * r * partSize, vec3(1.0), cellPos, cellNormal);
  vPartColour = uSac;
  vPartGlow = uSac * 0.22;
`;

/** Darts: spindle capsules in their sac, tips out through the membrane; loaded ones glow, spent ones lie dim. */
export const DART_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec3 at = cellSurface(row, a, 0.92);
  at.y = at.y * 0.55 + r * 0.05;
  float da = a + partTurn;
  cellPart(row, at, cellAim(normalize(vec3(cos(da), 0.2, sin(da)))), vec3(r * 0.052, r * 0.1, r * 0.052) * partSize, vec3(1.0), cellPos, cellNormal);
  // Fire order goes round the cell, so a partly reloaded battery shows which have refilled.
  bool loaded = aI0.z < floor(cellTexel(row, ${COL.state}).z * aI0.w + 0.5);
  vPartColour = loaded ? uDartLoaded : uDartSpent;
  vPartGlow = loaded ? uDartGlow : vec3(0.0);
`;

/** Where an eye is and where it looks; shared by its four pieces. */
export const EYE_VERTEX = /* glsl */ `
  float eyeR;
  float eyeSize;
  float eyeOut;
  float eyeMood;
  vec3 eyeCentre;
  vec3 eyeLook;
  vec3 eyeRoot;
  void cellEye(int row) {
    vec4 size = cellTexel(row, ${COL.size});
    vec4 state = cellTexel(row, ${COL.state});
    eyeR = size.y;
    eyeMood = cellTexel(row, ${COL.mood}).x;
    float a = aI0.y;
    eyeSize = aI0.w * eyeR * partSize;
    vec3 at = cellSurface(row, a, aI0.z > 0.5 ? 0.5 : 0.74);
    eyeRoot = at * vec3(0.92, 0.55, 0.92);
    eyeCentre = at + vec3(0.0, eyeSize * 0.25, 0.0);
    // On a stalk, it stands off the flank and sways a little.
    if (aI1.w > 0.0) {
      float lean = a + partTurn + sin(uTime * 1.3 + a * 3.0 + size.w) * 0.09;
      eyeCentre += vec3(cos(lean), 0.3, sin(lean)) * eyeR * aI1.w * partSize;
    }
    // Hurt eyes tremble.
    if (abs(eyeMood - 2.0) < 0.5) eyeCentre.x += sin(uTime * 40.0 + a * 7.0) * eyeSize * 0.08;
    eyeOut = atan(sin(a), cos(a) * size.z) + partTurn;
    // Glancing about, or watching something.
    float glance = sin(uTime * 0.7 + size.w) * 0.35;
    float toward = state.x > 0.5 ? state.y : eyeOut + glance;
    eyeLook = normalize(vec3(cos(toward) * 0.55, 0.85, sin(toward) * 0.55));
  }
  // Wide in alarm.
  float eyeBall() { return abs(eyeMood - 3.0) < 0.5 ? 1.2 : 1.0; }
`;
/** An eye's stalk, from the flank to the ball: nothing for one that sits in the body. */
export const EYE_STALK_PLACE = /* glsl */ `
  cellEye(row);
  vec3 along = eyeCentre - eyeRoot;
  float wide = aI1.w > 0.0 ? eyeSize * 0.62 : 0.0;
  cellPart(row, eyeRoot, cellAim(normalize(along)), vec3(max(1e-4, wide), max(1e-4, wide > 0.0 ? length(along) : 0.0), max(1e-4, wide)), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(cellTexel(row, ${COL.base}).rgb, cellTexel(row, ${COL.dark}).rgb, 0.4);
`;
export const EYE_BALL_PLACE = /* glsl */ `
  cellEye(row);
  cellPart(row, eyeCentre, mat3(1.0), vec3(eyeSize * eyeBall()), vec3(1.0), cellPos, cellNormal);
  vPartColour = uWhite;
`;
export const EYE_IRIS_PLACE = /* glsl */ `
  cellEye(row);
  cellPart(row, eyeCentre + eyeLook * eyeSize * 0.82 * eyeBall(), cellAim(eyeLook), vec3(0.58, 0.24, 0.58) * eyeSize, vec3(1.0), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.iris}).rgb;
`;
export const EYE_PUPIL_PLACE = /* glsl */ `
  cellEye(row);
  if (eyeMood > 3.5) {
    // Squeezed shut: no pupil, but the crease where the lids meet, lying outward across the ball.
    cellPart(row, eyeCentre + vec3(0.0, eyeSize * 1.06, 0.0), cellRotY(-eyeOut), vec3(0.78, 0.09, 0.075) * eyeSize, vec3(1.0), cellPos, cellNormal);
    vPartColour = cellTexel(row, ${COL.dark}).rgb * 0.45;
  } else {
  // Pinned when hurt, narrowed in alarm.
  float pupil = abs(eyeMood - 2.0) < 0.5 ? 0.47 : abs(eyeMood - 3.0) < 0.5 ? 0.7 : 1.0;
  cellPart(row, eyeCentre + eyeLook * eyeSize * 0.95 * eyeBall(), cellAim(eyeLook), vec3(0.4, 0.13, 0.4) * eyeSize * vec3(pupil, 1.0, pupil), vec3(1.0), cellPos, cellNormal);
  vPartColour = uPupil;
  }
`;
export const EYE_CUP_PLACE = /* glsl */ `
  cellEye(row);
  // The pigment cup lies behind the eye, open towards where it looks; content after a meal, it comes up
  // from behind over the back of the eye in the body's own skin, a lid drooping; in a blink it closes it.
  bool happy = abs(eyeMood - 1.0) < 0.5;
  bool blink = eyeMood > 3.5;
  vec3 dir = blink ? vec3(-0.35, 1.0, 0.0) : happy ? vec3(-1.0, -0.8, 0.0) : vec3(-cos(eyeOut) * 0.6, -0.8, -sin(eyeOut) * 0.6);
  cellPart(row, eyeCentre, cellAim(normalize(dir)), vec3(eyeSize * 1.12 * eyeBall()), vec3(1.0), cellPos, cellNormal);
  vPartColour = blink ? mix(cellTexel(row, ${COL.base}).rgb, cellTexel(row, ${COL.membrane}).rgb, 0.45) : happy ? mix(cellTexel(row, ${COL.base}).rgb, cellTexel(row, ${COL.dark}).rgb, 0.5) : cellTexel(row, ${COL.dark}).rgb * 0.8;
`;

/**
 * Where a mouth sits: `aI0.y` radians round the membrane. Each mouth is placed as if at the nose, its front
 * the outline's reach there so it rides the breathing membrane, then turned round to where it sits, and
 * turned and sized there as the body plan has it.
 */
export const MOUTH_VERTEX = /* glsl */ `
  // A filter mouth's face, turned up from straight ahead by about 50 degrees.
  const mat3 MOUTH_TIP = mat3(0.64, 0.77, 0.0, -0.77, 0.64, 0.0, 0.0, 0.0, 1.0);
  float mouthFront(int row) { return length(cellRim(row, aI0.y).xy); }
  void mouthPart(int row, vec3 centre, mat3 m, vec3 s, out vec3 pos, out vec3 nrm) {
    // Sized and turned about where it meets the membrane, then carried round to its place.
    vec2 rim = cellRim(row, aI0.y).xy;
    vec3 hinge = vec3(rim.x, 0.0, rim.y);
    mat3 round = cellRotY(-atan(rim.y, rim.x) - partTurn);
    vec3 off = centre - vec3(length(rim), 0.0, 0.0);
    cellPart(row, hinge + round * (off * partSize), round * m, s * partSize, vec3(1.0), pos, nrm);
  }
`;
/**
 * A filter mouth: a cream lip round a dark opening, tipped up a little so it is seen from above, which widens and
 * pushes out as it feeds, ringed by feeding tendrils that sweep the water in.
 */
export const LIP_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float bite = cellTexel(row, ${COL.motion}).z;
  float wide = r * (0.17 + 0.09 * bite);
  mouthPart(row, vec3(mouthFront(row) + r * (0.02 + 0.08 * bite), r * 0.2, 0.0), MOUTH_TIP * cellRotY(1.5707963), vec3(wide, wide, r * 0.14), cellPos, cellNormal);
  vPartColour = uCream;
`;
export const RING_HOLE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float bite = cellTexel(row, ${COL.motion}).z;
  float wide = r * (0.155 + 0.09 * bite);
  mouthPart(row, vec3(mouthFront(row) + r * (0.02 + 0.08 * bite), r * 0.2, 0.0), MOUTH_TIP, vec3(r * 0.05, wide, wide), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.hole}).rgb;
`;
/**
 * A mouth's whisker (aI0: row, angle, which side of the middle it stands, phase): spread like the fingers of a hand as
 * food comes near, then curled shut round it into a loop. Its middle line is an arc, straight at rest.
 */
export const TENDRIL_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec4 motion = cellTexel(row, ${COL.motion});
  float grip = cellTexel(row, 3).w;
  float closed = max(0.0, grip);
  float wide = max(0.0, -grip);
  float side0 = aI0.z;
  float hand = side0 < 0.0 ? -1.0 : 1.0;
  float out0 = abs(side0);
  float at = aI0.y + side0 * 0.17 * partSize;
  vec2 b = cellRim(row, at).xy * 0.97;
  // They face the way the lip does: from the middle of the body to where the mouth sits.
  vec2 lip = cellRim(row, aI0.y).xy;
  float w = motion.x * 0.45 + aI0.w;
  float da = atan(lip.y, lip.x) + partTurn + hand * (out0 * (0.5 + 0.28 * wide) + 0.42 * closed) + 0.07 * sin(w) * (1.0 - closed);
  // How far it turns along its length: a little outwards when spread, right round inwards when shut.
  float turn = hand * mix(0.35 - 0.5 * wide, -(3.9 - 0.7 * out0), closed) + 0.25 * sin(w * 0.7 + 1.3) * (1.0 - closed);
  if (abs(turn) < 0.02) turn = 0.02;
  float len = r * (0.86 - 0.12 * out0) * (1.0 + 0.2 * wide) * partSize;
  float t = aTube.x;
  float way = da + turn * t;
  vec2 c = b + len / turn * vec2(sin(way) - sin(da), cos(da) - cos(way));
  vec3 tangent = vec3(cos(way), 0.0, sin(way));
  vec3 side = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
  vec3 centre = vec3(c.x, r * (0.14 + 0.12 * closed * t), c.y);
  float width = r * 0.056 * (0.4 + 0.6 * partSize);
  vec3 local;
  vec3 nl;
  if (aTube.z > 0.5) {
    local = centre + tangent * width * 0.3;
    nl = tangent;
  } else {
    nl = side * cos(aTube.y) + vec3(0.0, 1.0, 0.0) * sin(aTube.y);
    local = centre + nl * width * (1.0 - 0.75 * t);
  }
  vCellPos = local;
  cellPos = cellToBatch(row, local);
  cellNormal = cellTurn(row, nl);
  vPartColour = mix(cellTexel(row, ${COL.dark}).rgb, uCream, clamp(0.35 + t, 0.0, 1.0));
`;
/** A hunter's jaw: a stub of the cell's flesh, its dark throat, and two horny mandibles that gape and snap. */
export const SNOUT_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float wide = r * 0.38;
  // The lathe's axis, +y, turned to point along the nose, +x.
  mouthPart(row, vec3(mouthFront(row) - r * 0.12, r * 0.08, 0.0), mat3(0.0, -1.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0), vec3(wide * 0.8, aI0.z * 0.6 + r * 0.12, wide), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.dark}).rgb;
`;
export const OPENING_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float bite = cellTexel(row, ${COL.motion}).z;
  mouthPart(row, vec3(mouthFront(row) + aI0.z * 0.6 - r * 0.02, r * 0.14, 0.0), mat3(1.0), vec3(0.09, 0.1 + 0.06 * bite, 0.18 + 0.16 * bite) * r, cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.hole}).rgb;
`;
/**
 * A mandible: a claw curved inwards, one geometry for each side (aI0.w the side, 1 or -1). It
 * breathes a little open and shut, and gapes as the cell bites.
 */
export const MANDIBLE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float bite = cellTexel(row, ${COL.motion}).z;
  float hand = aI0.w;
  float open = 0.06 + 0.06 * sin(uTime * 1.6 + aI0.x) + 0.95 * bite;
  float reach = (aI0.z * 1.7 + r * 0.55) * (0.86 + 0.09 * partLevel);
  float co = cos(open * hand);
  float so = sin(open * hand);
  // Swung open about its root, in the play plane.
  mat3 swing = mat3(co, 0.0, so, 0.0, 1.0, 0.0, -so, 0.0, co);
  mouthPart(row, vec3(mouthFront(row) - r * 0.02, r * 0.14, hand * r * 0.27), swing, vec3(reach, r * 0.8, reach), cellPos, cellNormal);
  vPartColour = mix(uHorn, uCream, smoothstep(0.0, 0.35, position.x));
`;

/**
 * A toxin gland: a swollen sac in the membrane where it sits, glowing while its toxin is ready, with a small
 * blister beside it for each level past the first (aI0.z which of them, 0 the sac itself).
 */
export const GLAND_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  float n = aI0.z;
  float beside = n > 0.5 ? (n > 1.5 ? 0.34 : -0.34) * partSize : 0.0;
  vec3 at = cellSurface(row, a + beside, n > 0.5 ? 0.8 : 0.86);
  at.y *= 0.8;
  float swell = (1.0 + 0.07 * sin(uTime * 2.2 + a * 3.0 + n)) * (n > 0.5 ? 0.55 : 1.15) * partSize;
  cellPart(row, at, cellRotY(-a), vec3(0.17, 0.14, 0.16) * r * swell, vec3(1.0), cellPos, cellNormal);
  float ready = cellTexel(row, ${COL.state}).w;
  // A pale crown, so it reads as a sac and not a spot.
  vPartColour = mix(uGland, vec3(0.93, 0.8, 0.98), smoothstep(0.75, 1.0, position.y) * 0.5);
  vPartGlow = uGlandGlow * ready;
`;

/**
 * A jet: a siphon standing out of the membrane where it sits, a bulb drawn in to a neck and flared to a pale
 * lip, squeezing as it fires; and the dark bore inside its lip (aI0.z 1).
 */
export const JET_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec2 b = cellRim(row, a).xy * 0.93;
  float da = a + partTurn;
  vec3 out3 = normalize(vec3(cos(da), 0.0, sin(da)));
  float pulse = cellTexel(row, ${COL.mood}).y;
  float s = r * (0.92 + 0.08 * partLevel) * partSize;
  cellPart(row, vec3(b.x, r * 0.1, b.y), cellAim(out3), vec3(s * 0.23 * (1.0 - 0.25 * pulse), s * 0.46 * (1.0 + 0.12 * pulse), s * 0.21 * (1.0 - 0.25 * pulse)), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(cellTexel(row, ${COL.dark}).rgb, uCream, smoothstep(0.68, 0.95, position.y));
  vPartGlow = uJetGlow * pulse;
`;
export const BORE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec2 b = cellRim(row, a).xy * 0.93;
  float da = a + partTurn;
  vec3 out3 = normalize(vec3(cos(da), 0.0, sin(da)));
  float pulse = cellTexel(row, ${COL.mood}).y;
  float s = r * (0.92 + 0.08 * partLevel) * partSize;
  cellPart(row, vec3(b.x, r * 0.1, b.y) + out3 * s * 0.44, cellAim(out3), vec3(0.15, 0.035, 0.14) * s, vec3(1.0), cellPos, cellNormal);
  vPartColour = cellTexel(row, ${COL.hole}).rgb;
  vPartGlow = uJetGlow * pulse;
`;

/**
 * A stylet: a long hollow needle standing out of the membrane, horn-brown at the root and pale at the tip; it
 * stabs forward as the cell bites, and works in and out a little at rest.
 */
export const STYLET_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  float bite = cellTexel(row, ${COL.motion}).z;
  float stab = 0.16 * bite + 0.02 * sin(uTime * 2.3 + aI0.x);
  vec2 b = cellRim(row, a).xy;
  float da = a + partTurn;
  vec3 out3 = normalize(vec3(cos(da), 0.02, sin(da)));
  float wide = r * (0.075 + 0.012 * partLevel) * (0.5 + 0.5 * partSize);
  // Drawn in a little below its own tip where it narrows, so it reads as a tube, not a thorn.
  float narrow = mix(1.0, 0.72, smoothstep(0.0, 0.25, position.y));
  cellPart(row, vec3(b.x * 0.93, r * 0.2, b.y * 0.93) + out3 * r * stab, cellAim(out3), vec3(wide * narrow, r * (0.86 + 0.1 * partLevel) * partSize, wide * narrow), vec3(1.0), cellPos, cellNormal);
  float band = smoothstep(0.35, 0.5, abs(fract(position.y * 7.0) - 0.5)) * (1.0 - smoothstep(0.1, 0.55, position.y));
  vPartColour = mix(mix(uHorn * 1.7, vec3(0.93, 0.68, 0.36), smoothstep(0.0, 0.4, position.y)), uCream, smoothstep(0.35, 0.85, position.y));
  vPartColour *= 1.0 - 0.4 * band;
`;
/** The fleshy bulb a stylet stands in. */
export const STYLET_BULB_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float a = aI0.y;
  vec2 b = cellRim(row, a).xy * 0.94;
  float da = a + partTurn;
  float s = r * (0.17 + 0.015 * partLevel) * (0.5 + 0.5 * partSize);
  cellPart(row, vec3(b.x, r * 0.16, b.y), cellAim(vec3(cos(da), 0.0, sin(da))), vec3(s, s * 1.1, s), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(cellTexel(row, ${COL.dark}).rgb, uCream, smoothstep(0.55, 0.95, position.y) * 0.6);
`;

/**
 * Pseudopods: each an arm of the body's own flesh, thick, soft and round-ended (the user, 2026-12-28: a bulge in the
 * outline said nothing). At rest it lengthens, draws in and sways as if feeling about; reaching (how far and where to,
 * in the spare numbers of the outline's columns), it stretches out past what it is after and bends in round it, so a
 * pair of them clasps it. A weak one is a stub and only the best a full arm, so a Crawler is told from the many cells
 * with a little of the gene. aI0: row, angle, phase.
 */
export const POD_VERTEX = /* glsl */ `
  attribute vec3 aTube;
  vec3 podLine(int row, float t) {
    float r = cellTexel(row, ${COL.size}).y;
    vec2 rim = cellRim(row, aI0.y).xy;
    float out_ = atan(rim.y, rim.x) + partTurn;
    float reach = cellTexel(row, 4).w;
    float off = cellTexel(row, 5).w - aI0.y;
    off = atan(sin(off), cos(off));
    reach *= 1.0 - smoothstep(1.2, 1.5, abs(off));
    float idle = 1.0 - 0.75 * reach;
    float long_ = r * (0.5 + 0.32 * partLevel) * sqrt(partSize) * (0.86 + 0.14 * sin(uTime * 0.9 + aI0.z) + 0.3 * reach);
    // Out a little wide of what it wants, then in round it.
    float hand = off < 0.0 ? -1.0 : 1.0;
    float at = out_ + 0.22 * idle * sin(uTime * 1.1 + aI0.z) + reach * clamp(off - hand * 1.0, -0.6, 0.6);
    float curl = 0.75 * idle * sin(uTime * 0.8 + aI0.z * 1.7) + reach * hand * 1.7;
    curl = abs(curl) < 0.01 ? 0.01 : curl;
    vec2 arc = vec2(sin(curl * t), 1.0 - cos(curl * t)) / curl * long_;
    vec2 d = vec2(cos(at), sin(at));
    vec2 c = rim * 0.72 + d * arc.x + vec2(-d.y, d.x) * arc.y;
    // Over what it holds, so that it is seen to hold it.
    return vec3(c.x, r * (0.05 + 0.2 * reach * sin(min(1.0, t * 1.2) * 3.14159)), c.y);
  }
`;
export const POD_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float t = aTube.x;
  vec3 centre = podLine(row, t);
  vec3 tangent = normalize(podLine(row, t + 0.02) - podLine(row, t - 0.02));
  vec3 side = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, tangent);
  // Broad where it leaves the body, a little fuller again before its round end, with the flow running along it.
  float end = clamp((t - 0.8) / 0.2, 0.0, 1.0);
  float width = r * (0.105 + 0.02 * partLevel) * sqrt(partSize) * (1.0 + 0.75 * (1.0 - smoothstep(0.0, 0.45, t)) + 0.12 * smoothstep(0.5, 0.8, t) + 0.05 * sin(t * 14.0 - uTime * 2.6 + aI0.z));
  float round_ = sqrt(max(0.0, 1.0 - end * end));
  vec3 local = centre;
  vec3 nl = tangent;
  if (aTube.z < 0.5) {
    vec3 ring = side * cos(aTube.y) + up * sin(aTube.y);
    nl = normalize(ring * max(0.05, round_) + tangent * end);
    local = centre + ring * width * round_;
  }
  vCellPos = local;
  cellPos = cellToBatch(row, local);
  cellNormal = cellTurn(row, nl);
  // Clearer to its end, where the flowing edge of an amoeba holds nothing.
  vPartColour = mix(cellTexel(row, ${COL.base}).rgb, cellTexel(row, ${COL.membrane}).rgb, 0.25 + 0.6 * smoothstep(0.35, 1.0, t));
  vPartGlow = vPartColour * 0.08;
`;

/**
 * Where a tentacle's middle line runs, at a share t of its length: waving loosely out from its root, or, as it
 * holds something, thrown round it from its own side and over its back (the held body's place in the cell's own
 * frame and its radius lie in the first three outline columns' spare numbers).
 */
export const TENTACLE_VERTEX = /* glsl */ `
  attribute vec3 aTube;
  vec3 tentacleLine(int row, float t) {
    float r = cellTexel(row, ${COL.size}).y;
    float hold = cellTexel(row, ${COL.tissue}).y;
    float arm = aI0.z;
    vec2 b = cellRim(row, aI0.y + arm * 0.13 * partSize).xy * 0.95;
    float da = aI0.y + partTurn + arm * 0.42;
    vec2 d = vec2(cos(da), sin(da));
    float w = cellTexel(row, ${COL.motion}).x * 0.22 + uTime * 1.1 + aI0.w;
    float len = r * (1.12 - 0.12 * abs(arm)) * partSize;
    vec2 loose = b + d * t * len + vec2(-d.y, d.x) * sin(w - t * 4.6) * r * 0.2 * partSize * t;
    vec3 at = vec3(loose.x, sin(w * 0.7 - t * 4.0) * r * 0.08 * t + r * 0.1, loose.y);
    if (hold > 0.001) {
      vec3 prey = vec3(cellTexel(row, 0).w, cellTexel(row, 1).w, cellTexel(row, 2).w);
      float axis = atan(prey.y, prey.x);
      float side = prey.x * b.y - prey.y * b.x >= 0.0 ? 1.0 : -1.0;
      float flank = axis + side * 1.75;
      float end = axis + side * (0.1 + 0.42 * (arm + 1.0));
      vec2 p1 = prey.xy + vec2(cos(flank), sin(flank)) * prey.z * 1.75;
      vec2 p2 = prey.xy + vec2(cos(end), sin(end)) * prey.z * 0.98;
      vec2 c = mix(mix(b, p1, t), mix(p1, p2, t), t);
      // Over its back in the middle of the arm's length, gripping it at the end.
      at = mix(at, vec3(c.x, r * 0.1 + prey.z * 0.42 * sin(t * 2.7), c.y), hold);
    }
    return at;
  }
`;
/**
 * Tentacles: three long arms from one root (aI0: row, angle, which arm (-1, 0, 1), phase; see `tentacleLine`).
 * The body's own clear flesh, thin and beaded with stinging cells, paler to the tips, as a hydra's are.
 */
export const TENTACLE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float t = aTube.x;
  vec3 centre = tentacleLine(row, t);
  vec3 tangent = normalize(tentacleLine(row, t + 0.02) - tentacleLine(row, t - 0.02));
  vec3 side = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, tangent);
  // Beaded all along with batteries of stinging cells, as a hydra's are.
  float bead = smoothstep(0.15, 0.5, 0.5 - abs(fract(t * 13.0) - 0.5));
  float width = r * (0.058 + 0.007 * partLevel) * (0.45 + 0.55 * partSize) * (0.82 + 0.34 * bead);
  vec3 local = centre + tangent * width * 0.3;
  vec3 nl = tangent;
  if (aTube.z < 0.5) {
    nl = side * cos(aTube.y) + up * sin(aTube.y);
    local = centre + nl * width * (1.0 - 0.8 * t);
  }
  vCellPos = local;
  cellPos = cellToBatch(row, local);
  cellNormal = cellTurn(row, nl);
  vec3 skin = mix(cellTexel(row, ${COL.base}).rgb, cellTexel(row, ${COL.membrane}).rgb, 0.5);
  vPartColour = mix(skin, uCream, (0.15 + 0.4 * t) + 0.3 * bead);
`;

/**
 * The organs of a body of many cells, after the smallest real animals that have them, rotifers and gastrotrichs:
 * pale, translucent and fine, never the red meat of a big animal. Each is a tube along a middle line of its own,
 * just under the back, which `ORGAN_TUBE` builds given `organLine` and its width there, `wide`.
 */
const ORGAN_TUBE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  float t = aTube.x;
  vec3 centre = organLine(row, t);
  vec3 tangent = normalize(organLine(row, min(1.0, t + 0.01)) - organLine(row, max(0.0, t - 0.01)));
  vec3 side = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(side, tangent);
  vec3 nl = side * cos(aTube.y) + up * sin(aTube.y);
`;
const ORGAN_PLACED = /* glsl */ `
  vCellPos = local;
  cellPos = cellToBatch(row, local);
  cellNormal = cellTurn(row, nl);
`;
/**
 * Muscle as such an animal has it (aI0.z which fibre): each a single long cell, hair-thin, with a small bulge along
 * it where its nucleus lies. The first three run head to tail along the flank, drawing together where they fix to
 * the skin at either end; the rest are hoops, evenly spaced down the body, each running straight over the back to
 * meet its fellow from the other flank, so a mirrored pair makes whole rings. A copy on the middle line makes whole
 * rings by itself.
 */
export const MUSCLE_VERTEX = /* glsl */ `
  attribute vec3 aTube;
  #define MUSCLE_LONG 2.5
  float muscleFlex(int row) {
    float beat = cellTexel(row, ${COL.motion}).x;
    // The two flanks pull in turn; a hoop is one ring, so both its halves pull together.
    float phase = aI0.z < MUSCLE_LONG ? (aI0.y < 0.0 ? 3.14159 : 0.0) : aI0.z * 0.7;
    return max(cellTexel(row, ${COL.tissue}).z, 0.5 + 0.5 * sin(beat * 0.35 + phase));
  }
  vec3 organLine(int row, float t) {
    float n = aI0.z;
    float hand = aI0.y < 0.0 ? -1.0 : 1.0;
    float spread = sqrt(partSize);
    float middle = cos(aI0.y);
    vec2 c;
    if (n < MUSCLE_LONG) {
      // Lines of longitude: the same share of the way out all along, so they meet the skin at the ends.
      float x = clamp(middle + (0.5 - t) * 1.35 * spread, -0.96, 0.96);
      vec2 rim = cellRim(row, hand * acos(x)).xy;
      c = vec2(rim.x * 0.97, rim.y * (0.3 + 0.24 * n + 0.012 * sin(t * 9.0 + n * 2.0)));
    } else {
      // Evenly spaced, but as living things are, not as a net is.
      float x = clamp(middle + ((n - 6.0) * 0.17 + 0.03 * sin(n * 5.1)) * spread, -0.93, 0.93);
      vec2 skin = cellRim(row, hand * acos(x)).xy * 0.96;
      bool whole = abs(sin(aI0.y)) < 0.15;
      float across = whole ? 1.0 - 2.0 * t : 1.0 - t;
      // Bowed a little by the roundness of the back.
      c = vec2(skin.x + cellTexel(row, ${COL.size}).y * 0.025 * (1.0 - across * across), skin.y * across);
    }
    return vec3(c.x, cellBack(row, c) * 0.965, c.y);
  }
`;
export const MUSCLE_PLACE = /* glsl */ `
  ${ORGAN_TUBE}
  float flex = muscleFlex(row);
  float n = aI0.z;
  // Where along it the cell's own body bulges, a different place on each fibre.
  float seat = 0.3 + 0.4 * fract(n * 0.618 + 0.21);
  float bulge = exp(-pow((t - seat) / (n < MUSCLE_LONG ? 0.034 : 0.06), 2.0));
  float fibre = r * (0.0052 + 0.0012 * partLevel) * sqrt(partSize) * (0.85 + 0.5 * flex);
  // It splays a touch where it fixes to the skin.
  fibre *= 1.0 + 0.7 * smoothstep(0.05, 0.0, t);
  float wide = fibre + r * 0.019 * bulge;
  vec3 local = centre + side * (cos(aTube.y) * wide + r * 0.014 * bulge) + up * sin(aTube.y) * wide * 0.7;
  ${ORGAN_PLACED}
  vec3 clear = mix(cellTexel(row, ${COL.membrane}).rgb, vec3(0.97, 0.97, 0.88), 0.55 + 0.2 * flex);
  vPartColour = mix(clear, vec3(0.13, 0.18, 0.3), smoothstep(0.35, 0.75, bulge) * 0.9);
  vPartGlow = clear * (0.05 + 0.12 * flex) * (1.0 - bulge);
`;
/**
 * A gut as a rotifer has it: one tube through the body from the mouth (aI0.z, the mouth's angle) to a vent where
 * the plan places it: a round chewing pharynx, a wide stomach that fills and browns with food, a short intestine.
 */
export const GUT_VERTEX = /* glsl */ `
  attribute vec3 aTube;
  vec3 organLine(int row, float t) {
    vec2 a = cellRim(row, aI0.z).xy * 0.8;
    vec2 b = cellRim(row, aI0.y).xy * 0.8;
    // A mouth and a vent on the same side are joined by a loop, as in many small animals.
    vec2 mid = -0.45 * (a + b) + vec2(0.0, cellTexel(row, ${COL.size}).y * 0.1 * sin(t * 6.28318 + partTurn));
    vec2 c = mix(mix(a, mid, t), mix(mid, b, t), t);
    return vec3(c.x, cellBack(row, c) * 0.88, c.y);
  }
`;
export const GUT_PLACE = /* glsl */ `
  ${ORGAN_TUBE}
  float fed = cellTexel(row, ${COL.motion}).w;
  float chew = 1.0 + 0.12 * sin(uTime * 5.0);
  float pharynx = 0.075 * chew * exp(-pow((t - 0.13) / 0.055, 2.0));
  float stomach = (0.125 + 0.055 * fed) * smoothstep(0.2, 0.34, t) * (1.0 - smoothstep(0.56, 0.74, t));
  float intestine = 0.036 * smoothstep(0.6, 0.72, t);
  float squeeze = 1.0 + 0.09 * sin(t * 17.0 - uTime * 2.0);
  float wide = r * sqrt(partSize) * (0.026 + pharynx + (stomach + intestine) * squeeze) * (1.0 - 0.6 * smoothstep(0.93, 1.0, t)) * (aTube.z > 0.5 ? 0.0 : 1.0);
  vec3 local = centre + side * cos(aTube.y) * wide + up * sin(aTube.y) * wide * 0.6;
  ${ORGAN_PLACED}
  // Clear as the rest of the body where it is empty; what it holds shows through.
  float full = smoothstep(0.24, 0.4, t) * (1.0 - 0.5 * smoothstep(0.7, 0.95, t)) * (0.55 + 0.45 * fed);
  float grain = 0.88 + 0.24 * fract(sin(dot(vec2(floor(t * 60.0), floor(aTube.y * 2.6)), vec2(12.99, 78.23))) * 43758.5);
  vPartColour = mix(mix(cellTexel(row, ${COL.membrane}).rgb, vec3(0.9, 0.86, 0.72), 0.5), vec3(0.5, 0.4, 0.12) * grain, full);
  vPartGlow = vPartColour * 0.06;
`;
/**
 * The nerves: a small pale brain of two lobes near the head (aI0.z which lobe), and the fine threads that run
 * from it, two cords back to the tail and the rest to the skin around it, a glint travelling out along them.
 */
export const NERVE_PLACE = /* glsl */ `
  float r = cellTexel(row, ${COL.size}).y;
  vec3 mid = cellSurface(row, aI0.y, 0.4) * vec3(1.0, 0.93, 1.0);
  float s = r * sqrt(partSize) * (0.062 + 0.008 * partLevel);
  float across = aI0.y + partTurn + 1.5708;
  vec3 off = vec3(cos(across), 0.0, sin(across)) * aI0.z * s * 0.8;
  float pulse = 0.5 + 0.5 * sin(uTime * 3.0 + aI0.z);
  cellPart(row, mid + off, cellRotY(-aI0.y), vec3(s * 0.85, s * 0.6, s), vec3(1.0), cellPos, cellNormal);
  vPartColour = mix(cellTexel(row, ${COL.membrane}).rgb, vec3(0.99, 0.96, 0.84), 0.8);
  vPartGlow = vPartColour * (0.12 + 0.14 * pulse);
`;
export const THREAD_VERTEX = /* glsl */ `
  attribute vec3 aTube;
  vec3 organLine(int row, float t) {
    float n = aI0.z;
    float hand = mod(n, 2.0) < 0.5 ? 1.0 : -1.0;
    vec3 from = cellSurface(row, aI0.y, 0.4) * vec3(1.0, 0.93, 1.0);
    // Two cords to the far end, then pairs of shorter threads to the skin.
    float reach = n < 1.5 ? 2.75 : n < 3.5 ? 1.45 : 0.6;
    float f = n < 1.5 ? 0.72 : 0.93;
    // Followed round the back, so a cord bows along its flank and lies on the body all the way.
    vec3 bow = cellSurface(row, aI0.y + hand * reach * mix(0.35, 1.0, t), mix(0.4, f, smoothstep(0.0, 0.6, t)));
    return mix(from, bow * vec3(0.98, 0.95, 0.98), smoothstep(0.0, 0.3, t));
  }
`;
export const THREAD_PLACE = /* glsl */ `
  ${ORGAN_TUBE}
  float wide = r * (aI0.z < 1.5 ? 0.0125 : 0.0085) * sqrt(partSize) * (1.0 - 0.6 * t);
  vec3 local = centre + nl * wide;
  ${ORGAN_PLACED}
  float glint = pow(0.5 + 0.5 * cos(t * 6.0 - uTime * 3.4 + aI0.z), 14.0);
  vPartColour = mix(cellTexel(row, ${COL.membrane}).rgb, vec3(0.99, 0.96, 0.84), 0.75);
  vPartGlow = vPartColour * (0.12 + 0.75 * glint);
`;

/** The nucleus, a slate grey whatever the cell's colour, and its nucleolus. */
export const NUCLEUS_PLACE = /* glsl */ `
  vec4 size = cellTexel(row, ${COL.size});
  float r = size.y;
  cellPart(row, vec3(-r * size.z * 0.12, 0.0, r * 0.08), mat3(1.0), vec3(0.3, 0.22, 0.27) * r, vec3(1.0), cellPos, cellNormal);
  vPartColour = uNucleus;
`;
export const NUCLEOLUS_PLACE = /* glsl */ `
  vec4 size = cellTexel(row, ${COL.size});
  float r = size.y;
  vec3 s = vec3(0.3, 0.22, 0.27) * r;
  cellPart(row, vec3(-r * size.z * 0.12, 0.0, r * 0.08) + vec3(0.2, 0.55, -0.1) * s, mat3(1.0), s * 0.45, vec3(1.0), cellPos, cellNormal);
  vPartColour = uNucleolus;
`;
/**
 * The contractile vacuole near the tail: it fills and empties on its own clock, and a jet empties it at
 * once (aI0: rate, offset, jet).
 */
export const VACUOLE_PLACE = /* glsl */ `
  vec4 size = cellTexel(row, ${COL.size});
  float r = size.y;
  float cycle = fract(uTime * aI0.y + aI0.z);
  float fill = cycle < 0.85 ? cycle / 0.85 : (1.0 - cycle) / 0.15;
  float pulse = cellTexel(row, ${COL.mood}).y;
  if (aI0.w > 0.0) fill = min(fill, 1.0 - pulse);
  float s = r * 0.13 * (1.0 + aI0.w * 1.2) * (0.25 + 0.75 * fill);
  cellPart(row, vec3(-r * size.z * 0.6, 0.0, r * 0.12), mat3(1.0), vec3(s, s * 0.7, s), vec3(1.0), cellPos, cellNormal);
  vPartColour = uVacuole;
  vPartGlow = uVacuole * (0.15 + 0.4 * pulse);
`;
/**
 * Organelles streaming round a loop (cyclosis): chloroplasts, carotenoid droplets, food vacuoles (swollen
 * when fed), toxin vesicles near the rim (bright when charged). aI0: phase, lane, size; aI1: kind, height.
 */
export const ORGANELLE_VERTEX = /* glsl */ `
  attribute vec4 aI1;
  uniform vec3 uOrganelle[5];
`;
export const ORGANELLE_PLACE = /* glsl */ `
  vec4 size = cellTexel(row, ${COL.size});
  float r = size.y;
  int kind = int(aI1.x + 0.5);
  bool toxin = kind == 3;
  // Tissue does not stream: in a body of many cells what they hold stays put.
  float a = aI0.y + (cellTexel(row, ${COL.tissue}).x > 0.5 ? 0.0 : uTime * (toxin ? 0.05 : 0.18));
  float lane = toxin ? 0.78 : aI0.z;
  vec3 centre = vec3(cos(a) * r * size.z * lane * 0.85, aI1.y * r, sin(a) * r * lane * 0.85);
  float s = r * aI0.w;
  if (kind == 2 || kind == 4) s *= 0.7 + 0.6 * cellTexel(row, ${COL.motion}).w;
  cellPart(row, centre, mat3(1.0), kind == 0 ? vec3(1.4, 0.6, 1.0) * s : vec3(s), vec3(1.0), cellPos, cellNormal);
  vPartColour = uOrganelle[kind];
  if (toxin) vPartColour *= 0.45 + 0.55 * cellTexel(row, ${COL.state}).w;
`;
