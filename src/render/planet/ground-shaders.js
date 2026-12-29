// @ts-check
// The ground's texture, per pixel: what each spot is made of (`vGround`, `vGround2`, see ground-paint.js)
// drawn with the grain of ground-noise.js at a few scales, with bumps that catch the light. Sizes are world
// units; a creature is a few units long.

/** The grain and the lines that run over a whole world, for the ground's shader and the sea's. */
export const GRAIN = /* glsl */ `
uniform highp sampler3D uGrain;

// The grain at a place, one repeat to 'size' world units, turned so that no two scales line up.
vec4 grain(mat3 turn, vec3 p, float size, vec3 px, vec3 py) {
  return textureGrad(uGrain, turn * p / size, turn * px / size, turn * py / size);
}

const mat3 TURN_A = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
const mat3 TURN_B = mat3(0.80, 0.36, -0.48, -0.36, 0.93, 0.09, 0.48, 0.09, 0.87);
const mat3 TURN_C = mat3(0.36, -0.48, 0.80, 0.80, 0.60, 0.00, -0.48, 0.64, 0.60);
`;

/** Arcs of fracture over a whole world, for ice on land and sea. Needs `snoise`. */
export const LINEAE = /* glsl */ `
// Long, nearly straight fractures crossing a whole world, as on an ice moon: each follows its own great circle,
// wandering a little and breaking off. \`pixel\` is a pixel's width in radians.
float lineae(vec3 up, vec3 turn, float pixel) {
  float line = 0.0;
  for (int k = 0; k < 7; k++) {
    float a = float(k) * 2.4 + turn.x * 6.0;
    float y = fract(float(k) * 0.618 + turn.y) * 1.7 - 0.85;
    vec3 axis = vec3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y));
    float wander = snoise(up * 3.0 + float(k) * 7.3) * 0.07 + snoise(up * 11.0 + float(k) * 3.1) * 0.016;
    float off = abs(dot(up, axis) + wander);
    float width = 0.0018 + 0.004 * fract(float(k) * 0.381 + turn.z);
    float w = max(width, pixel);
    // Doubled ridges with a pale seam between, where it is wide enough to see.
    float band = (1.0 - smoothstep(w * 0.6, w * 1.4, off)) * (1.0 - 0.45 * (1.0 - smoothstep(0.0, width * 0.5, off)));
    float broken = smoothstep(-0.35, 0.15, snoise(up * 2.2 + float(k) * 13.7));
    line = max(line, band * broken * width / w);
  }
  return line;
}
`;

export const GROUND = /* glsl */ `
${GRAIN}
// cracks, ripples, pebbles, strata
uniform vec4 uGroundA;
// craters, veins, plates, flecks
uniform vec4 uGroundB;
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform vec3 uFleck;
uniform vec3 uVein;
uniform vec3 uWind;
// 1 where the world's fractures are long arcs rather than a net.
uniform float uArcs;
// plants, sand, ice, rock
varying vec4 vGround;
// dry, fallen leaves, wet shore, hot
varying vec4 vGround2;
varying float vHeight;

// A little crater in the middle of a grain cell, from the distance to it: a bowl and a raised lip.
vec2 pock(float d, float r) {
  float t = d / r;
  float bowl = t < 1.0 ? t * t - 1.0 : 0.0;
  float lip = exp(-(t - 1.0) * (t - 1.0) * 14.0);
  return vec2(bowl * 0.8 + lip * 0.35, lip);
}

// The material's weight with a ragged edge, so its borders do not fade like paint.
float ragged(float w, float noise) {
  return smoothstep(0.3, 0.7, w + (noise - 0.5) * 0.9 * step(0.02, w) * step(w, 0.98));
}

// A line along the zero of a noise, \`width\` across in its own units, never thinner than a pixel but fading
// instead, so it neither breaks up nor sparkles from far off.
float fracture(vec3 q, float width, float pixel) {
  float w = max(width, pixel);
  return (1.0 - smoothstep(w * 0.35, w, abs(snoise(q)))) * width / w;
}

${LINEAE}
// A layer of the grain, here and a texel towards the sun: a bump's slope that way is how much its height
// differs between the two, which changes smoothly. Taken from the picture's own pixels instead, the
// texture's steps show as stripes.
struct Layer { vec4 at; vec4 on; float run; };

// Its bumps flatten away as a pixel nears \`lost\` world units, so that no edge of them crosses the ground
// while zooming; past that the second look is saved.
Layer layer(mat3 turn, vec3 p, vec3 toSun, float size, vec3 px, vec3 py, float pix, float lost) {
  float run = size / 64.0;
  vec4 at = grain(turn, p, size, px, py);
  float bumps = 1.0 - smoothstep(lost * 0.6, lost, pix);
  return Layer(at, bumps > 0.0 ? mix(at, grain(turn, p + toSun * run, size, px, py), bumps) : at, run);
}

float crag(float v) { return 1.0 - min(1.0, abs(v - 0.5) * 4.0); }
float stone_(float d) { return sqrt(max(0.0, 1.0 - d * 2.2)); }

// Lays the ground's texture over its colour, adds up how fast its bumps rise towards the sun, and what glows.
void texture_ground(inout vec3 albedo, inout float slope, out vec3 glow, vec3 up, vec3 toSun, float dist, float steep) {
  glow = vec3(0.0);
  // Not vWorld, which moves through the grain as the zoom draws the relief taller or lower.
  vec3 p = vTrue;
  vec3 px = dFdx(p);
  vec3 py = dFdy(p);
  // Seen at a slant, the long way of a pixel would pick a level so coarse that the grain blurs away: hold it to twice the short way.
  float lx = length(px);
  float ly = length(py);
  float most = 2.0 * max(min(lx, ly), 1e-6);
  px *= min(1.0, most / max(lx, 1e-6));
  py *= min(1.0, most / max(ly, 1e-6));
  float pix = uPixel * dist;
  // How much of a feature this size still shows.
  #define SEEN(size) (1.0 - smoothstep((size) * 0.25, (size) * 0.9, pix))
  // The rise of a height worked out from a layer's two samples.
  #define RISE(l, h, k) ((h(l.on.k) - h(l.at.k)) / l.run)

  vec4 far = grain(TURN_C, p, 610.0, px, py);
  Layer broad = layer(TURN_A, p, toSun, 97.0, px, py, pix, 5.0);
  Layer mid = layer(TURN_B, p, toSun, 23.0, px, py, pix, 1.2);
  Layer fine = layer(TURN_C, p, toSun, 5.3, px, py, pix, 0.28);
  vec4 close = grain(TURN_A, p, 1.37, px, py);

  float cover = ragged(vGround.x, mid.at.r);
  float sand = ragged(vGround.y, broad.at.g * 0.6 + mid.at.g * 0.4);
  float ice = ragged(vGround.z, mid.at.r * 0.5 + broad.at.r * 0.5);
  float rock = clamp(max(vGround.w, steep), 0.0, 1.0);
  float dry = vGround2.x * (1.0 - sand * 0.7) * (1.0 - cover * 0.7);
  float litter = vGround2.y;
  float wet = vGround2.z;
  float hot = vGround2.w;
  float soil = clamp(1.0 - cover - sand - ice, 0.0, 1.0);

  // Mottling at every scale, and patches of the world's two other minerals.
  albedo *= 1.0 + (far.r - 0.5) * 0.28 + (broad.at.r - 0.5) * 0.32 + (mid.at.g - 0.5) * 0.3 + (fine.at.r - 0.5) * 0.24 + (close.g - 0.5) * 0.18;
  float patchy = (1.0 - cover * 0.8) * (1.0 - ice * 0.6);
  albedo = mix(albedo, albedo * uTintA, smoothstep(0.54, 0.7, broad.at.g * 0.7 + mid.at.r * 0.3) * 0.75 * patchy);
  albedo = mix(albedo, albedo * uTintB, smoothstep(0.55, 0.72, mid.at.r * 0.6 + broad.at.r * 0.4) * 0.65 * patchy);
  slope += (broad.on.r - broad.at.r) / broad.run * 0.9 + (mid.on.r - mid.at.r) / mid.run * 0.45 + (fine.on.g - fine.at.g) / fine.run * 0.1;

  // Grit underfoot: pale and dark crumbs, standing a little proud.
  float grit = (1.0 - cover) * (1.0 - ice * 0.8) * SEEN(0.12);
  if (grit > 0.01) {
    albedo *= 1.0 + (1.0 - smoothstep(0.16, 0.34, close.b)) * (close.r - 0.45) * 1.1 * grit;
    slope += (grain(TURN_A, p + toSun * 0.0214, 1.37, px, py).r - close.r) / 0.0214 * 0.035 * grit;
  }

  if (cover > 0.001) {
    // Clumps of low growth, dark between them.
    float tuft = 1.0 - smoothstep(0.15, 0.75, fine.at.b);
    albedo *= mix(1.0, 0.6 + 0.75 * tuft, cover * SEEN(0.9));
    // Close up the tufts break into leaves with dark gaps between, and blades and dead stalks catch the light.
    float leaves = 1.0 - smoothstep(0.2, 0.62, close.b + (close.g - 0.5) * 0.5);
    albedo *= mix(1.0, 0.5 + 1.0 * leaves, cover * SEEN(0.2));
    albedo = mix(albedo, albedo * vec3(2.3, 1.9, 0.8), cover * smoothstep(0.56, 0.74, close.g) * smoothstep(0.4, 0.6, fine.at.r) * 0.8 * SEEN(0.12));
    albedo = mix(albedo, albedo * vec3(1.24, 1.08, 0.72), cover * smoothstep(0.55, 0.72, mid.at.g) * 0.6);
    albedo = mix(albedo, albedo * vec3(0.68, 0.92, 0.82), cover * smoothstep(0.55, 0.72, broad.at.a + mid.at.b * 0.5) * 0.7);
    slope += (smoothstep(0.75, 0.15, fine.on.b) - smoothstep(0.75, 0.15, fine.at.b)) / fine.run * 0.14 * cover * SEEN(0.9);
  }
  // Flowers on living ground, lichen on bare.
  float bed = smoothstep(0.57, 0.68, mid.at.r * 0.7 + broad.at.g * 0.3) * uGroundB.w * max(cover, (soil + rock) * 0.6 * step(uGroundB.w, 0.85)) * (1.0 - ice);
  if (bed > 0.005) {
    vec4 heads = grain(TURN_B, p, 2.9, px, py);
    float off = heads.b + (close.g - 0.5) * 0.16;
    float dot_ = (1.0 - smoothstep(0.14, 0.22, off)) * smoothstep(0.42, 0.62, heads.r);
    // A head is a ring of petals round a golden eye.
    vec3 head = mix(uFleck * (0.8 + 0.5 * close.r), vec3(0.75, 0.5, 0.05), (1.0 - smoothstep(0.05, 0.1, off)) * step(0.5, uGroundB.w));
    albedo = mix(albedo, head, bed * mix(0.02, dot_, SEEN(0.14)) * 0.95);
  }
  if (litter > 0.001) {
    float leaf = smoothstep(0.52, 0.66, fine.at.g * 0.6 + close.r * 0.4);
    albedo = mix(albedo, albedo * vec3(1.6, 1.05, 0.55), litter * leaf * 0.8);
    albedo *= 1.0 - litter * smoothstep(0.55, 0.3, close.g) * 0.35;
  }

  // Sand: ripples across the wind, warped, and longer swells under them.
  if (sand > 0.001) {
    float along = dot(p, uWind);
    float phase = along * 3.7 + broad.at.r * 16.0 + mid.at.g * 7.0;
    float show = sand * uGroundA.y * (1.0 - smoothstep(1.0, 2.6, fwidth(phase)));
    float wave = 0.5 + 0.5 * sin(phase);
    albedo *= 1.0 + (pow(wave, 1.6) - 0.4) * 0.24 * show;
    slope += 1.6 * pow(wave, 0.6) * 0.5 * cos(phase) * 3.7 * dot(uWind, toSun) * 0.07 * show;
    float swell = along * 0.47 + broad.at.g * 11.0 + far.r * 6.0;
    float long_ = sand * uGroundA.y * (1.0 - smoothstep(1.0, 2.6, fwidth(swell)));
    float crest = 0.5 + 0.5 * sin(swell);
    albedo *= 1.0 + (pow(crest, 2.2) - 0.35) * 0.18 * long_;
    slope += 2.2 * pow(crest, 1.2) * 0.5 * cos(swell) * 0.47 * dot(uWind, toSun) * 0.6 * long_;
    albedo *= 1.0 + (close.r - 0.5) * 0.3 * sand;
  }

  // Dry ground split into plates, small ones inside large.
  float split = dry * uGroundA.x;
  if (split > 0.001) {
    Layer small_ = layer(TURN_B, p, toSun, 7.1, px, py, pix, 0.4);
    float where = smoothstep(0.34, 0.56, broad.at.b + mid.at.g * 0.3) * split;
    float lines = max(mid.at.a * SEEN(0.5), small_.at.a * 0.8 * SEEN(0.18));
    albedo *= 1.0 - lines * 0.5 * where;
    slope -= ((mid.on.a - mid.at.a) / mid.run * 0.12 * SEEN(0.5) + (small_.on.a - small_.at.a) / small_.run * 0.05 * SEEN(0.18)) * where;
  }

  // Loose stones, in drifts of them.
  float strewn = smoothstep(0.5, 0.66, mid.at.g * 0.7 + broad.at.b * 0.3) * uGroundA.z * (1.0 - cover) * (1.0 - ice);
  if (strewn > 0.001) {
    float there = smoothstep(0.4, 0.56, mid.at.r * 0.4 + fine.at.r * 0.6);
    float stone = (1.0 - smoothstep(0.24, 0.36, fine.at.b + (close.g - 0.5) * 0.24)) * there * SEEN(0.4);
    albedo = mix(albedo, albedo * (0.6 + 0.95 * close.r) * mix(vec3(1.0), uTintB, 0.5), stone * strewn);
    albedo *= 1.0 - smoothstep(0.62, 0.44, fine.at.b) * (1.0 - stone) * 0.22 * strewn * SEEN(0.4);
    slope += RISE(fine, stone_, b) * 0.13 * there * strewn * SEEN(0.4);
  }

  // Rock: beds of it showing as bands by height, and broken faces.
  if (rock > 0.001) {
    float bed = vHeight * 1.9 + (broad.at.r - 0.5) * 9.0 + (mid.at.g - 0.5) * 2.0;
    float show = uGroundA.w * smoothstep(0.25, 0.8, rock) * (1.0 - smoothstep(1.2, 3.0, fwidth(bed)));
    float layers = sin(bed) * 0.6 + sin(bed * 2.7 + 1.3) * 0.4;
    albedo *= 1.0 + layers * 0.3 * show;
    albedo = mix(albedo, albedo * uTintA, smoothstep(0.3, 0.9, sin(bed * 0.43 + 0.7)) * show);
    albedo *= 1.0 - mid.at.a * 0.3 * rock * SEEN(0.5);
    slope += (RISE(mid, crag, r) * 0.6 + RISE(fine, crag, r) * 0.16) * rock;
  }

  // Snow and ice: wind-carved drifts, blue in the hollows, and glints.
  if (ice > 0.001) {
    albedo = mix(albedo, albedo * vec3(0.76, 0.88, 1.07), ice * smoothstep(0.54, 0.32, mid.at.r * 0.7 + fine.at.g * 0.3) * 0.8);
    float phase = dot(p, uWind) * 1.6 + broad.at.g * 18.0 + mid.at.r * 9.0;
    float show = ice * uGroundA.y * (1.0 - smoothstep(1.0, 2.6, fwidth(phase))) * smoothstep(0.4, 0.62, broad.at.a + mid.at.g * 0.5);
    float wave = 0.5 + 0.5 * sin(phase);
    slope += wave * cos(phase) * 1.6 * dot(uWind, toSun) * 0.24 * show;
    slope += (broad.on.r - broad.at.r) / broad.run * 1.2 * ice;
    albedo *= 1.0 + (1.0 - smoothstep(0.08, 0.15, close.b)) * smoothstep(0.6, 0.75, close.r) * 0.4 * ice * SEEN(0.08);
  }

  // Small craters, thick in some places and none in others, their sizes varying from place to place.
  if (uGroundB.x > 0.0) {
    float wide = mix(0.26, 0.56, smoothstep(0.35, 0.65, broad.at.r)) + (close.r - 0.5) * 0.07 + (fine.at.g - 0.5) * 0.12;
    float thick = smoothstep(0.5, 0.68, broad.at.g * 0.6 + far.g * 0.4);
    vec2 big = pock(broad.at.b, 0.5) * SEEN(4.0) * smoothstep(0.45, 0.6, far.g);
    vec2 middle = pock(mid.at.b, wide) * SEEN(1.2) * thick;
    vec2 small_ = pock(fine.at.b, wide * 0.8) * SEEN(0.3) * smoothstep(0.52, 0.68, mid.at.g);
    slope += ((pock(broad.on.b, 0.5).x - pock(broad.at.b, 0.5).x) / broad.run * 1.6 * SEEN(4.0) * smoothstep(0.45, 0.6, far.g)
      + (pock(mid.on.b, wide).x - pock(mid.at.b, wide).x) / mid.run * 0.45 * SEEN(1.2) * thick
      + (pock(fine.on.b, wide * 0.8).x - pock(fine.at.b, wide * 0.8).x) / fine.run * 0.1 * SEEN(0.3) * smoothstep(0.52, 0.68, mid.at.g)) * uGroundB.x;
    albedo *= 1.0 + (big.y * 0.18 + middle.y * 0.2 + small_.y * 0.15) * uGroundB.x;
    albedo *= 1.0 + (min(0.0, big.x) * 0.14 + min(0.0, middle.x) * 0.18) * uGroundB.x;
  }

  // A crust in slabs, with fire in the seams where it is hot.
  if (uGroundB.z > 0.0) {
    Layer slab = layer(TURN_B, p, toSun, 61.0, px, py, pix, 3.0);
    float seam = max(mid.at.a * SEEN(0.9), slab.at.a * SEEN(2.4));
    albedo *= 1.0 - seam * 0.45 * uGroundB.z;
    slope -= ((mid.on.a - mid.at.a) / mid.run * 0.25 * SEEN(0.9) + (slab.on.a - slab.at.a) / slab.run * 0.6 * SEEN(2.4)) * uGroundB.z;
    float heat = smoothstep(0.45, 0.9, hot + (broad.at.g - 0.5) * 0.8) * uGroundB.z;
    float far_ = 1.0 - SEEN(2.4);
    glow += vec3(1.0, 0.2, 0.025) * heat * (smoothstep(0.35, 0.9, seam) * 1.5 + far_ * 0.07);
    glow += vec3(1.0, 0.55, 0.12) * heat * smoothstep(0.82, 1.0, seam) * 0.8;
    glow *= 0.85 + 0.15 * sin(uTime * 1.7 + mid.at.r * 20.0);
  }

  // Fractures running over the whole world.
  if (uGroundB.y > 0.0 && uArcs > 0.5) {
    float line = lineae(up, uWind, pix / uR) * min(1.0, uGroundB.y * 1.2);
    albedo = mix(albedo, uVein, line * 0.8);
  } else if (uGroundB.y > 0.0) {
    vec3 q = up * (uR / 330.0) + uWind * 3.0;
    q += 0.45 * vec3(far.r - 0.5, far.g - 0.5, broad.at.r - 0.5);
    float across = pix / 150.0;
    float line = fracture(q, 0.035, across);
    line = max(line, fracture(q * 2.3 + 11.0, 0.03, across * 2.3) * 0.75 * smoothstep(0.45, 0.6, far.b));
    line = max(line, fracture(q * 5.7 + 31.0 + (mid.at.r - 0.5) * 0.2, 0.026, across * 5.7) * 0.55 * smoothstep(0.5, 0.65, far.g));
    line *= uGroundB.y;
    bool fiery = uVein.r > 0.9;
    albedo = mix(albedo, fiery ? albedo * 0.3 : uVein, line * 0.8);
    if (fiery) glow += uVein * line * (0.35 + 0.9 * smoothstep(0.2, 0.8, hot));
  }

  // Wet ground at the water's edge.
  albedo *= 1.0 - wet * 0.34;
  #undef SEEN
  #undef RISE
}
`;
