// @ts-check
// GLSL for what plants and rocks are covered in, seen close by: bark that splits, ringed trunks, veined and lined
// leaves, massed foliage, sprays of needles, spined ribs, gilled caps, pored flesh and stone. Each is drawn from
// where on its piece a point lies (`skin`, see SKIN in plant-parts.js), as a tone on the plant's own colour and
// a relief that catches the light: soft and thumbed, Spore's clay rather than a photograph.
//
// Every pattern keeps to a mean of about 1, so a plant is the same colour near and far, and fades out before it
// shrinks to a couple of pixels, so nothing sparkles.

import { SKIN } from "./plant-parts.js";

/** `surface()` changes a point's colour, normal and sheen. Needs the noise in COMMON before it. */
export const SURFACE = /* glsl */ `
uniform float uPixel;
varying vec3 vWorld;
varying vec3 vBody;
varying vec4 vSkin;
// The plant's own random number, so no two trunks are marked alike.
varying float vOwn;

// 1 while a pattern of so many features a world unit can be seen, 0 once they are under a few pixels.
float shows(float pixel, float often) { return 1.0 - smoothstep(0.12, 0.42, pixel * often); }

vec3 hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// The nearest of points scattered one to a cell: how far it is, how far the next, and a
// number of its own; and which way it lies.
vec3 scatter(vec3 p, out vec3 off) {
  vec3 base = floor(p - 0.5);
  off = vec3(0.0);
  float d1 = 9.0;
  float d2 = 9.0;
  float own = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 cell = base + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 h = hash3(cell);
    vec3 to = cell + 0.22 + 0.56 * h - p;
    float d = dot(to, to);
    if (d < d1) { d2 = d1; d1 = d; off = to; own = fract(h.x * 7.0 + h.y * 3.0); }
    else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d1), sqrt(d2), own);
}
vec3 scatter(vec3 p) { vec3 off; return scatter(p, off); }

// Tilts a normal by a height field over the surface, in world units, from how it changes between pixels.
vec3 raised(vec3 n, float h) {
  vec3 dx = dFdx(vWorld);
  vec3 dy = dFdy(vWorld);
  vec3 a = cross(dy, n);
  vec3 b = cross(n, dx);
  float det = dot(dx, a);
  vec3 grad = (dFdx(h) * a + dFdy(h) * b) * sign(det) / max(abs(det), 1e-9);
  // No steeper than clay would be thumbed.
  float steep = length(grad);
  return normalize(n - grad * min(1.0, 0.9 / max(steep, 1e-4)));
}

void surface(inout vec3 albedo, inout vec3 n, inout float gloss, vec3 up, float dist) {
  float pixel = uPixel * dist;
  int kind = int(vSkin.w + 0.0005);
  float size = max(fract(vSkin.w + 0.0005) * 8.0, 0.004);
  float tone = 1.0;
  float h = 0.0;
  if (kind == FOLIAGE) {
    // Massed leaves: broad dabs, and close by each breaks up into leaves that overlap.
    float broad = shows(pixel, 1.0 / size);
    if (broad <= 0.0) return;
    vec3 q = vBody / size;
    float fine = shows(pixel, 2.6 / size);
    float leafy = shows(pixel, 6.5 / size);
    float a = snoise(q);
    float b = fine > 0.0 ? snoise(q * 2.6) * fine : 0.0;
    float dab = a * 0.42 + b * 0.5 * (1.0 - 0.5 * leafy);
    tone += dab * 0.3 * broad;
    h += dab * 0.075 * size * broad;
    if (leafy > 0.0) {
      // Two layers of leaves, each leaf tilted its own way, so each catches the light for itself.
      vec3 to;
      vec3 s = scatter(q * 6.2 + vec3(b, a, -b) * 0.3, to);
      float tilt = dot(to, hash3(vec3(s.z * 91.0, s.z * 37.0, 5.0)) - 0.5);
      vec3 t = scatter(q.zxy * 9.0 + 17.0, to);
      tilt += dot(to, hash3(vec3(t.z * 83.0, t.z * 41.0, 9.0)) - 0.5) * 0.6;
      float gap = smoothstep(0.0, 0.16, s.y - s.x);
      tone += ((s.z - 0.5) * 0.34 + (t.z - 0.5) * 0.26 + tilt * 0.5 + (gap - 0.8) * 0.3) * leafy;
      h += (tilt * 0.16 + gap * 0.012) * size * leafy;
      // New leaves among the old.
      albedo *= mix(vec3(1.0), vec3(1.16, 1.1, 0.82), step(0.78, s.z) * leafy);
    }
  } else if (kind == BARK) {
    // Plates between furrows that run up the trunk and join.
    float often = 1.4 / size;
    float seen = shows(pixel, often);
    if (seen <= 0.0) return;
    vec3 q = vec3(vSkin.xy * 2.1, vSkin.z * 0.55) + vOwn * 40.0;
    float bent = snoise(q * 0.8);
    float f = snoise(q * vec3(1.25, 1.25, 1.0) + bent * 0.35);
    float furrow = 1.0 - smoothstep(0.02, 0.34, abs(f));
    float close = shows(pixel, often * 3.0);
    float rough = close > 0.0 ? snoise(q * vec3(3.6, 3.6, 5.0)) * close : 0.0;
    tone += (0.17 - furrow * 0.55 + bent * 0.1 + rough * 0.13) * seen;
    h += (rough * 0.035 - furrow * 0.13) * size * seen;
  } else if (kind == RINGS) {
    float often = 1.5 / size;
    float seen = shows(pixel, often);
    if (seen <= 0.0) return;
    float s = vSkin.z * 1.5 + 0.22 * snoise(vec3(vSkin.xy * 1.3, vSkin.z * 0.4) + vOwn * 40.0);
    float at = fract(s);
    // Each ring stands out at its top and is undercut by the next.
    float lip = smoothstep(0.0, 0.16, at) * (1.0 - smoothstep(0.86, 1.0, at));
    float fibre = snoise(vec3(vSkin.xy * 5.0, vSkin.z * 0.8)) * shows(pixel, often * 3.0);
    tone += ((lip - 0.84) * 0.55 + (at - 0.5) * 0.16 + fibre * 0.1 + (hash3(vec3(floor(s), 1.0, 2.0)).x - 0.5) * 0.14) * seen;
    h += lip * (0.05 + 0.05 * at) * size * seen;
  } else if (kind == STALK) {
    float seen = shows(pixel, 1.2 / size);
    if (seen <= 0.0) return;
    float fibre = snoise(vec3(vSkin.xy * 2.4, vSkin.z * 0.12) + vOwn * 40.0);
    tone += fibre * 0.16 * seen;
    h += fibre * 0.05 * size * seen;
    gloss = 0.05;
  } else if (kind == LEAF) {
    float seen = shows(pixel, 1.0 / size);
    if (seen <= 0.0) return;
    float u = vSkin.x;
    float side = abs(u);
    float rib = 1.0 - smoothstep(0.03, 0.12, side);
    // Side veins leave the midrib by turns and sweep towards the tip.
    float p = vSkin.y * 5.0 - side * 1.5 + step(0.0, u) * 0.5;
    float veiny = shows(pixel, 2.6 / size);
    float vein = (1.0 - smoothstep(0.0, 0.14, abs(fract(p) - 0.5))) * veiny * (1.0 - smoothstep(0.75, 1.0, side));
    float swell = sin((fract(p) - 0.25) * 6.2831853) * -0.5 * veiny;
    float blot = snoise(vec3(u * 1.4, vSkin.y * 1.6, vSkin.z * 30.0 + vOwn * 40.0));
    tone += (rib * 0.26 + vein * 0.12 - 0.05 + swell * 0.03 + blot * 0.1 + (vSkin.z - 0.5) * 0.16) * seen;
    // Paler at the rim, where the light comes through, and on the back.
    tone += (smoothstep(0.72, 1.0, side) * 0.16 + (gl_FrontFacing ? 0.0 : 0.1)) * seen;
    h += (rib * 0.07 + vein * 0.012 + swell * 0.014) * size * seen;
    gloss = 0.07;
  } else if (kind == GRASS) {
    float seen = shows(pixel, 1.6 / size);
    float whole = shows(pixel, 0.6 / size);
    if (whole <= 0.0) return;
    float lines = cos(vSkin.x * 9.42478);
    float streak = snoise(vec3(vSkin.x * 1.5, vSkin.y * 0.35, vSkin.z * 30.0 + vOwn * 40.0));
    tone += lines * 0.055 * seen + (streak * 0.13 + (vSkin.z - 0.5) * 0.2) * whole;
    h += lines * 0.02 * size * seen;
    gloss = 0.05;
  } else if (kind == NEEDLES) {
    // Sprays laid over one another like tiles, each row covering the gaps in the last.
    float r = length(vSkin.xy);
    float often = 7.0 / size;
    float seen = shows(pixel, often);
    if (seen <= 0.0) return;
    float a = atan(vSkin.y, vSkin.x) / 6.2831853;
    float wob = snoise(vBody * 1.1);
    float row = r * 6.0 + wob * 0.35;
    float k = floor(row);
    float down = fract(row);
    float x = a * 26.0 + mod(k, 2.0) * 0.5;
    float across = abs(fract(x) - 0.5) * 2.0;
    // Pointed tips: the edge of a spray hangs lowest at its middle.
    float edge = down + across * across * 0.55;
    float tip = 1.0 - smoothstep(0.72, 1.0, edge);
    float own = hash3(vec3(mod(floor(x), 26.0), k, 3.0)).x;
    float fine = shows(pixel, often * 3.2);
    float needle = cos((across * 3.0 - down * 1.6) * 6.2831853) * fine;
    tone += ((tip - 0.76) * 0.62 + (down - 0.5) * 0.3 * tip + (own - 0.5) * 0.24 + needle * 0.09 + wob * 0.08) * seen;
    h += (tip * (0.4 + down) * 0.028 + needle * 0.003) * size * seen;
  } else if (kind == SPINES) {
    // Woolly buttons up each crest, with spines spread from them.
    float often = 1.3 / size;
    float seen = shows(pixel, often);
    if (seen <= 0.0) return;
    float x = fract(vSkin.x + 0.5) - 0.5;
    float y = vSkin.y * 1.7 + mod(floor(vSkin.x + 0.5), 2.0) * 0.5;
    vec2 at = vec2(x * 1.5, (fract(y) - 0.5) * 0.9);
    float d = length(at);
    float button = 1.0 - smoothstep(0.07, 0.13, d);
    float star = pow(abs(cos(atan(at.y, at.x) * 3.5)), 9.0) * (1.0 - smoothstep(0.2, 0.42, d)) * smoothstep(0.08, 0.13, d) * shows(pixel, often * 4.0);
    float open = 1.0 - smoothstep(0.55, 0.95, vSkin.z);
    float marks = max(button, star * 0.8) * seen * open;
    float skinny = snoise(vBody * 5.0) * shows(pixel, 5.0);
    tone += (skinny * 0.07 - smoothstep(0.3, 0.5, abs(x)) * 0.14 + 0.04) * seen;
    float pale = dot(albedo, vec3(0.3, 0.6, 0.1));
    albedo = mix(albedo, vec3(pale * 1.5 + 0.2) * vec3(1.0, 0.94, 0.78), marks * 0.75);
    h += (button * 0.07 - smoothstep(0.1, 0.3, d) * 0.03) * size * seen * open;
    gloss = 0.06;
  } else if (kind == CAP) {
    float r = length(vSkin.xy);
    float a = atan(vSkin.y, vSkin.x);
    if (vSkin.z > 0.5) {
      float seen = shows(pixel, 9.0 / (size * max(r, 0.15)));
      float gill = cos(a * 56.0);
      tone += gill * 0.3 * seen;
      h += gill * 0.012 * size * r * seen;
    } else {
      // Streaked out from the crown, with flakes of the skin it burst from.
      float seen = shows(pixel, 4.0 / size);
      if (seen <= 0.0) return;
      float streak = snoise(vec3(vSkin.xy / max(r, 0.05) * 5.0, r * 1.3 + vOwn * 40.0)) * smoothstep(0.1, 0.5, r);
      vec3 s = scatter(vec3(vSkin.xy * 5.5, vOwn * 40.0));
      float flake = (1.0 - smoothstep(0.2, 0.3, s.x)) * step(0.45, s.z);
      tone += (streak * 0.12 + flake * 0.3 - 0.05) * seen;
      h += (flake * 0.006 + streak * 0.006) * size * seen;
      gloss = 0.08;
    }
  } else if (kind == ROCK) {
    float broad = shows(pixel, 1.6);
    if (broad <= 0.0) return;
    float a = snoise(vBody * 1.6);
    float b = snoise(vBody * vec3(4.4, 5.6, 4.4)) * shows(pixel, 5.0);
    float c = snoise(vBody * 13.0) * shows(pixel, 13.0);
    float crack = (1.0 - smoothstep(0.0, 0.07, abs(snoise(vBody * vec3(1.1, 1.7, 1.1) + a * 0.3)))) * shows(pixel, 4.0);
    tone += (a * 0.12 + b * 0.12 + c * 0.1 - crack * 0.34 + 0.03) * broad;
    h += (b * 0.022 + c * 0.006 - crack * 0.045) * broad;
    // Lichen in rounds on what faces the sky, where anything lives.
    float lichen = smoothstep(0.35, 0.5, snoise(vBody * 2.3 + 7.0)) * smoothstep(0.1, 0.6, dot(n, up)) * airy() * broad;
    float pale = dot(albedo, vec3(0.3, 0.6, 0.1));
    albedo = mix(albedo, vec3(pale * 1.3 + 0.04) * vec3(1.02, 1.04, 0.82), lichen * 0.5);
  } else {
    // Flesh: mottled, with a scatter of small pores.
    float seen = shows(pixel, 2.0 / size);
    if (seen <= 0.0) return;
    vec3 q = vBody / size;
    float a = snoise(q * 1.8);
    float pores = shows(pixel, 12.0 / size);
    float pore = pores > 0.0 ? (1.0 - smoothstep(0.1, 0.24, scatter(q * 9.0).x)) * pores : 0.0;
    tone += (a * 0.12 - pore * 0.2 + 0.015 * pores) * seen;
    h += (a * 0.02 - pore * 0.01) * size * seen;
    gloss = 0.1;
  }
  albedo *= clamp(tone, 0.35, 1.7);
  n = raised(n, h);
}
`.replace(/kind == ([A-Z]+)/g, (_, name) => `kind == ${SKIN[/** @type {keyof typeof SKIN} */ (name.toLowerCase())]}`);
