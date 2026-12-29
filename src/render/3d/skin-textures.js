// @ts-check
// The textures of a creature's skin and hard parts, as shader code: no image assets.
// Hides (looks.js `HIDES`) are cells and noise in the body's own rest space (metres over the body's scale), so a grain
// keeps its size on a thick trunk and a thin leg, has no seam, and runs on from the skin onto the parts laid on it.
// What has a direction (scales, fur, feathers, plates of shell) follows `flow`: towards the tail on the trunk, out along
// a limb. Each gives a height (for the bump and the shade in its hollows), a tone, and how rough and glossy it is, and
// fades out before its grain is finer than the pixels, so creatures seen from afar do not shimmer.
// Patterns (`MARKINGS`) say how much of the marking's colour is at a point; hard surfaces (`HARDS`) texture horn,
// claws, teeth, plates and bone.

/** Value noise and cells in three dimensions. */
export const NOISE_3D = /* glsl */ `
vec3 skHash3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
float skHash31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float skNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(skHash31(i), skHash31(i + vec3(1.0, 0.0, 0.0)), u.x), mix(skHash31(i + vec3(0.0, 1.0, 0.0)), skHash31(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(skHash31(i + vec3(0.0, 0.0, 1.0)), skHash31(i + vec3(1.0, 0.0, 1.0)), u.x), mix(skHash31(i + vec3(0.0, 1.0, 1.0)), skHash31(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z);
}
// Cells: the two nearest distances, the nearest cell's own number, and the way from the point to its middle.
struct SkCell { float f1; float f2; float id; vec3 r; };
SkCell skCells(vec3 p) {
  vec3 i = floor(p - 0.5);
  SkCell c = SkCell(8.0, 8.0, 0.0, vec3(0.0));
  for (int k = 0; k < 8; k++) {
    vec3 g = i + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 h = skHash3(g);
    vec3 r = g + 0.5 + (h - 0.5) * 0.7 - p;
    float d = dot(r, r);
    if (d < c.f1) { c.f2 = c.f1; c.f1 = d; c.r = r; c.id = h.x; }
    else if (d < c.f2) c.f2 = d;
  }
  c.f1 = sqrt(c.f1);
  c.f2 = sqrt(c.f2);
  return c;
}
`;

/**
 * The hides. `skHide` adds one grain to the material's globals `skH` (height, metres over the body's scale), `skTone` (times the
 * colour), `skRough`, `skGloss` (a clearcoat) and `skFuzz` (a soft pale rim).
 */
export const HIDE_GLSL = /* glsl */ `
// How much of a grain of \`freq\` cells a unit can still be told apart at this point.
float skSharp(vec3 p, float freq) { return 1.0 - smoothstep(0.18, 0.55, length(fwidth(p)) * freq); }
void skAdd(float sharp, float depth, float freq, float h, float tone, float rough, float gloss) {
  // The shade and tint of a grain are kept gentler than its relief, so the creature's colours and markings still lead.
  float k = sharp * min(depth, 1.0) * 0.85;
  skH += sharp * depth * h / freq;
  skTone *= mix(1.0, tone, k);
  skRough += rough * min(depth, 1.0);
  skGloss = max(skGloss, gloss * min(depth, 1.0));
}
// The grain is measured from the body's own nose, many cells away, so a flow that turns even slightly from point to
// point would smear it. Cells and plates take whichever of the body's three axes the flow is nearest (the boundary
// ragged, as where a leg's feathers meet the body's); fur blends between them.
vec3 skAxis(vec3 flow, vec3 p) {
  vec3 a = abs(flow) + 0.3 * (skNoise3(p * 14.0) - 0.5);
  vec3 axis = a.x >= a.y && a.x >= a.z ? vec3(1.0, 0.0, 0.0) : a.z >= a.y ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  return axis * (dot(flow, axis) < 0.0 ? -1.0 : 1.0);
}
// Combed hairs at \`q\`, drawn out along \`axis\`: the hair (x, only where \`fine\`) and the lock it lies in (y).
vec2 skHairs(vec3 q, vec3 axis, vec3 wave, bool fine) {
  vec3 comb = q - axis * dot(q, axis) * 0.8 + wave;
  float hair = fine ? skNoise3(comb) * 0.6 + skNoise3(comb * 2.1 + 11.0) * 0.4 : 0.5;
  float lock = skNoise3(comb * 0.16 + 5.0) * 0.65 + skNoise3(comb * 0.37 + 31.0) * 0.35;
  return vec2(hair, lock);
}
// Rounded scales or feathers that overlap like tiles. Each is a disc that rises towards its free edge (down the flow), and
// what shows at a point is whichever stands highest there: a free edge stands over the root of the one behind it. The
// height is the highest of them and the rest is blended towards it, so there is no step anywhere to sparkle. \`stretch\`
// draws them out along the flow. \`along\` is -1 at a disc's root .. 1 at its free edge, \`at\` the point from its middle.
struct SkTile { float h; float along; float cover; float id; vec3 at; };
SkTile skTiles(vec3 q, vec3 flow, float stretch, float radius) {
  q -= flow * dot(q, flow) * (1.0 - 1.0 / stretch);
  vec3 i = floor(q - 0.5);
  SkTile t = SkTile(0.0, 0.0, 0.0, 0.0, vec3(0.0));
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = i + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 h = skHash3(g);
    // Jittered little enough that no disc from outside these eight cells reaches the point.
    vec3 from = q - (g + 0.5 + (h - 0.5) * 0.32);
    float d = length(from) / radius;
    float cover = 1.0 - smoothstep(0.74, 1.0, d);
    if (cover <= 0.0) continue;
    float along = clamp(dot(from, flow) / radius, -1.0, 1.0);
    float high = (0.24 * (0.5 + 0.5 * along) + 0.1 * (1.0 - d * d) + 0.07) * cover;
    float w = cover * exp(34.0 * high);
    t.h = max(t.h, high);
    t.along += w * along;
    t.id += w * h.x;
    t.at += w * from;
    t.cover = max(t.cover, cover);
    sum += w;
  }
  if (sum > 0.0) {
    t.along /= sum;
    t.id /= sum;
    t.at /= sum;
  }
  return t;
}
void skScales(vec3 p, vec3 flow, float freq, float depth) {
  float sharp = skSharp(p, freq);
  if (sharp <= 0.0) return;
  flow = skAxis(flow, p);
  SkTile t = skTiles(p * freq, flow, 1.25, 0.82);
  float tone = mix(0.66, 0.8 + 0.36 * (0.5 + 0.5 * t.along) + 0.16 * (t.id - 0.5), t.cover);
  skAdd(sharp, depth, freq, t.h, tone, -0.2 * t.cover, 0.4 * t.cover);
}
void skHide(int kind, float size, float depth, vec3 p, vec3 flow, vec3 n) {
  if (kind == 1) {
    // Leather: a net of creases with a finer one inside it.
    float freq = mix(38.0, 15.0, size);
    float sharp = skSharp(p, freq);
    if (sharp <= 0.0) return;
    vec3 q = p * freq;
    q += 0.6 * (vec3(skNoise3(q * 0.9), skNoise3(q * 0.9 + 17.0), skNoise3(q * 0.9 + 31.0)) - 0.5);
    SkCell c = skCells(q);
    SkCell d = skCells(q * 2.6 + 5.0);
    float big = smoothstep(0.0, 0.2, c.f2 - c.f1);
    // The finer net goes first as the creature draws away, or it would turn to freckles.
    float small = mix(0.7, smoothstep(0.0, 0.22, d.f2 - d.f1), skSharp(p, freq * 2.6));
    float tone = mix(0.66, 1.03, big) * mix(0.86, 1.02, small) + 0.14 * (c.id - 0.5);
    skAdd(sharp, depth, freq, 0.17 * big + 0.05 * small + 0.08 * skNoise3(q * 1.7), tone, 0.04, 0.0);
  } else if (kind == 2) {
    // Pebbled: close-set round beads.
    float freq = mix(52.0, 20.0, size);
    float sharp = skSharp(p, freq);
    if (sharp <= 0.0) return;
    SkCell c = skCells(p * freq);
    float gap = smoothstep(0.02, 0.24, c.f2 - c.f1);
    float dome = sqrt(max(0.0, 1.0 - pow(c.f1 / 0.72, 2.0))) * gap;
    skAdd(sharp, depth, freq, 0.34 * dome, mix(0.6, 1.1, dome) + 0.22 * (c.id - 0.5), -0.14 * dome, 0.25 * dome);
  } else if (kind == 3) {
    skScales(p, flow, mix(54.0, 20.0, size), depth);
  } else if (kind == 4) {
    // Fur: fine combed hairs gathered into soft locks.
    float freq = mix(120.0, 56.0, size);
    float sharp = skSharp(p, freq * 0.7);
    float lockSharp = skSharp(p, freq * 0.14);
    skFuzz = 1.0;
    skRough += 0.4;
    if (lockSharp <= 0.0) return;
    vec3 q = p * freq;
    vec3 wave = (vec3(skNoise3(p * 9.0), skNoise3(p * 9.0 + 9.0), skNoise3(p * 9.0 + 23.0)) - 0.5) * freq * 0.07;
    // Most of the body lies along one axis; only where the grain turns are two or three combed and mixed.
    vec3 w = pow(abs(flow), vec3(4.0));
    w /= w.x + w.y + w.z;
    w = max(w - 0.12, 0.0);
    w /= w.x + w.y + w.z;
    bool fine = sharp > 0.0;
    vec2 fur = vec2(0.0);
    if (w.x > 0.0) fur += w.x * skHairs(q, vec3(1.0, 0.0, 0.0), wave, fine);
    if (w.y > 0.0) fur += w.y * skHairs(q, vec3(0.0, 1.0, 0.0), wave, fine);
    if (w.z > 0.0) fur += w.z * skHairs(q, vec3(0.0, 0.0, 1.0), wave, fine);
    float hair = smoothstep(0.25, 0.75, fur.x);
    skAdd(sharp, depth, freq, 0.22 * hair, 0.6 + 0.8 * hair, 0.0, 0.0);
    // Locks a few dozen hairs across, which still tell from further off than the hairs do.
    float lock = smoothstep(0.2, 0.8, fur.y);
    skAdd(lockSharp, depth, freq * 0.16, 0.14 * lock, 0.7 + 0.6 * lock, 0.0, 0.0);
  } else if (kind == 5) {
    // Feathers: long overlapping vanes, each with its quill and fine barbs slanting off it.
    float freq = mix(36.0, 15.0, size);
    float sharp = skSharp(p, freq);
    if (sharp <= 0.0) return;
    flow = skAxis(flow, p);
    SkTile t = skTiles(p * freq, flow, 2.0, 0.82);
    vec3 side = t.at - flow * dot(t.at, flow) - n * dot(t.at, n);
    float lat = length(side);
    float quill = (1.0 - smoothstep(0.015, 0.09, lat)) * t.cover * (1.0 - smoothstep(0.55, 0.95, t.along));
    float barb = sin((t.along * 1.5 - lat * 2.4) * 17.0) * skSharp(p, freq * 5.0) * t.cover;
    float tone = mix(0.66, 0.76 + 0.44 * (0.5 + 0.5 * t.along) + 0.18 * (t.id - 0.5), t.cover) + 0.3 * quill + 0.055 * barb;
    skAdd(sharp, depth, freq, t.h + 0.04 * quill + 0.006 * barb, tone, 0.12, 0.0);
  } else if (kind == 6) {
    // Shell: hard segments that ring the body and the limbs, pitted and polished.
    float freq = mix(9.0, 3.5, size);
    float sharp = skSharp(p, freq * 2.0);
    if (sharp <= 0.0) return;
    vec3 q = p * freq;
    float a = dot(q, skAxis(flow, p * 0.2)) + 0.3 * skNoise3(q * 0.8);
    float seg = fract(a);
    float seam = smoothstep(0.0, 0.1, seg) * (1.0 - smoothstep(0.9, 1.0, seg));
    SkCell c = skCells(q * 6.0);
    float pit = (1.0 - smoothstep(0.1, 0.3, c.f1)) * step(0.55, c.id) * skSharp(p, freq * 6.0);
    float tone = mix(0.45, 1.0, seam) * (0.9 + 0.24 * seg) - 0.18 * pit + 0.1 * (skNoise3(q * 2.0) - 0.5);
    skAdd(sharp, depth, freq, 0.2 * pow(seg, 0.6) * seam - 0.015 * pit, tone, -0.36, 0.85);
  } else if (kind == 7) {
    // Warts: knobs of many sizes over a pored skin.
    float freq = mix(22.0, 9.0, size);
    float sharp = skSharp(p, freq);
    if (sharp <= 0.0) return;
    vec3 q = p * freq;
    SkCell c = skCells(q);
    float has = step(0.35, c.id);
    float rad = 0.24 + 0.3 * fract(c.id * 7.13);
    float dome = has * sqrt(max(0.0, 1.0 - pow(c.f1 / rad, 2.0)));
    float ring = has * (1.0 - smoothstep(0.0, 0.1, abs(c.f1 - rad)));
    float pore = skNoise3(q * 4.0);
    skAdd(sharp, depth, freq, 0.36 * dome + 0.05 * pore, 0.93 + 0.28 * dome - 0.28 * ring + 0.16 * (pore - 0.5), -0.1 * dome, 0.2 * dome);
  } else if (kind == 8) {
    // Slick: wet rolls of skin beaded with droplets of slime.
    float freq = mix(10.0, 4.0, size);
    float sharp = skSharp(p, freq);
    skRough -= 0.5 * min(depth, 1.0);
    skGloss = max(skGloss, min(depth, 1.0));
    if (sharp <= 0.0) return;
    float roll = skNoise3(p * freq);
    SkCell c = skCells(p * freq * 3.2);
    float drop = step(0.7, c.id) * sqrt(max(0.0, 1.0 - pow(c.f1 / 0.36, 2.0))) * skSharp(p, freq * 3.2);
    skAdd(sharp, depth, freq, 0.09 * roll + 0.1 * drop, 0.9 + 0.2 * roll + 0.1 * drop, 0.0, 0.0);
  }
}
`;

/** `skMarking`: how much of the marking's colour is at a point, 0..1; kinds are `MARKINGS` past `classic`. */
export const MARKING_GLSL = /* glsl */ `
// q: along the body and round it (units of the body's scale); v: 0 back .. 1 belly; u: 0 nose .. 1 tail tip.
float skMarking(int kind, float freq, vec2 q, float u, float v, float limb, vec3 p) {
  vec3 wob = vec3(skNoise3(p * 3.0), skNoise3(p * 3.0 + 13.0), skNoise3(p * 3.0 + 27.0)) - 0.5;
  if (kind == 1) {
    // Tiger: ragged stripes from the back, thinning out down the flanks.
    float s = sin(6.2832 * (q.x * freq * 0.34 + 1.1 * skNoise3(p * 3.4) + 0.35 * v));
    float reach = 1.0 - smoothstep(0.45, 0.85, v + 0.5 * wob.x) * (1.0 - limb);
    float cut = mix(0.35, 0.98, smoothstep(0.1, 0.8, v) * (1.0 - limb));
    return smoothstep(cut - 0.12, cut + 0.12, s) * reach;
  }
  if (kind == 2) {
    // Rosettes: broken rings round a warmer middle.
    SkCell c = skCells(p * freq * 0.75 + wob * 0.7);
    float ring = smoothstep(0.2, 0.27, c.f1) * (1.0 - smoothstep(0.4, 0.47, c.f1));
    float broken = smoothstep(0.3, 0.45, skNoise3(p * freq * 2.6 + 5.0));
    return max(ring * broken, 0.3 * (1.0 - smoothstep(0.2, 0.27, c.f1)));
  }
  if (kind == 3) {
    // Patches: broad plates of colour with pale lines between, as a giraffe's.
    SkCell c = skCells(p * freq * 0.5 + wob * 0.5);
    return smoothstep(0.07, 0.13, c.f2 - c.f1);
  }
  if (kind == 4) {
    // Lines: along the body, from the back to the flanks.
    float n = 2.0 + floor(freq * 0.25);
    float d = abs(fract(v * n + 0.25 * wob.x) - 0.5);
    return (1.0 - smoothstep(0.13, 0.19, d)) * (1.0 - smoothstep(0.6, 0.75, v) * (1.0 - limb));
  }
  if (kind == 5) {
    // Marble: winding veins.
    vec3 w = p * freq * 0.32 + 1.8 * vec3(skNoise3(p * 4.0), skNoise3(p * 4.0 + 7.0), skNoise3(p * 4.0 + 19.0));
    return 1.0 - smoothstep(0.03, 0.17, abs(skNoise3(w) - 0.5));
  }
  if (kind == 6) {
    // Dipped: the legs, the face and the tail's tip.
    float edge = 0.08 * skNoise3(p * 9.0);
    float face = 1.0 - smoothstep(0.1, 0.14, u + edge);
    float tail = smoothstep(0.82, 0.86, u + edge);
    return max(smoothstep(0.45, 0.6, limb + edge), max(face, tail) * (1.0 - limb));
  }
  // Saddle: a blanket of colour over the back.
  float cover = 1.0 - smoothstep(0.38, 0.43, v + 0.16 * wob.y);
  return cover * smoothstep(0.2, 0.26, u + 0.1 * wob.x) * (1.0 - smoothstep(0.66, 0.72, u + 0.1 * wob.z)) * (1.0 - limb);
}
`;

/**
 * `skHard`: the surface of horn, claw, tooth, plate and bone. `grow` runs 0..1 from a part's root to its tip, `facing`
 * is how square on to the eye the surface is. It changes the colour and gives a height (metres over the body's scale),
 * roughness and gloss; kinds are `HARDS`.
 */
export const HARD_GLSL = /* glsl */ `
float skHardH = 0.0, skHardRough = 0.0, skHardGloss = 0.0;
vec3 skHard(int kind, vec3 col, vec3 p, float grow, float facing) {
  float sharp = skSharp(p, 46.0);
  float grain = skNoise3(p * 46.0);
  float cloud = skNoise3(p * 13.0 + 3.0);
  if (kind == 0) {
    // Ivory: warmer and duller at the root, finely ringed, polished towards the tip.
    float ring = sin(grow * 30.0 + cloud * 7.0);
    col *= mix(vec3(0.82, 0.72, 0.6), vec3(1.07), smoothstep(0.0, 0.75, grow));
    col *= 1.0 + 0.018 * ring + 0.14 * (cloud - 0.5) + 0.1 * (grain - 0.5) * sharp;
    skHardH = (0.0002 * ring + 0.0009 * grain) * sharp;
    skHardRough = 0.14 - 0.34 * grow;
    skHardGloss = 0.35 * grow;
  } else if (kind == 1) {
    // Ringed: growth ridges, one a season.
    float r = fract(grow * 9.0 + 0.25 * cloud);
    float ridge = smoothstep(0.0, 0.55, r) * (1.0 - smoothstep(0.82, 1.0, r));
    col *= mix(0.48, 1.1, ridge) * (1.0 + 0.3 * (cloud - 0.5) + 0.16 * (grain - 0.5) * sharp);
    skHardH = 0.014 * ridge + 0.001 * grain * sharp;
    skHardRough = 0.1 - 0.15 * ridge;
  } else if (kind == 2) {
    // Dark horn: near black, streaked along, paling to amber at the very tip.
    float streak = skNoise3(p * 60.0 + vec3(0.0, 0.0, grow * 2.0));
    col *= 0.8 + 0.5 * streak + 0.3 * (cloud - 0.5);
    col = mix(col, vec3(0.3, 0.13, 0.03), smoothstep(0.68, 1.0, grow));
    skHardH = 0.0012 * streak * sharp;
    skHardRough = -0.3;
    skHardGloss = 0.85;
  } else if (kind == 3) {
    // Old bone: porous, cracked and stained.
    SkCell pore = skCells(p * 48.0);
    SkCell crack = skCells(p * 12.0 + 2.0 * vec3(cloud));
    float hole = (1.0 - smoothstep(0.15, 0.42, pore.f1)) * step(0.45, pore.id) * sharp;
    float line = (1.0 - smoothstep(0.0, 0.05, crack.f2 - crack.f1)) * step(0.45, skNoise3(p * 8.0)) * skSharp(p, 24.0);
    float stain = smoothstep(0.35, 0.75, skNoise3(p * 7.0 + 11.0));
    col *= mix(vec3(1.0), vec3(0.78, 0.62, 0.42), stain);
    col *= (1.0 - 0.55 * hole) * (1.0 - 0.6 * line) * (1.0 + 0.14 * (grain - 0.5) * sharp);
    skHardH = -0.006 * hole - 0.004 * line + 0.001 * grain * sharp;
    skHardRough = 0.32;
  } else if (kind == 4) {
    // Pearl: nacre whose colour turns with the angle it is seen at.
    float band = skNoise3(p * 9.0) * 1.6 + grow * 1.2;
    vec3 sheen = 0.5 + 0.5 * cos(6.2832 * ((1.0 - facing) * 1.3 + band + vec3(0.0, 0.33, 0.67)));
    col = mix(col, col * (0.55 + 0.9 * sheen), 0.55);
    skHardH = 0.002 * skNoise3(p * 20.0);
    skHardRough = -0.3;
    skHardGloss = 1.0;
  } else if (kind == 5) {
    // Amber: warm, clear-looking, with darker swirls and a glow round its edges.
    float swirl = skNoise3(p * 14.0 + 3.0 * vec3(cloud));
    col *= mix(vec3(0.55, 0.34, 0.2), vec3(1.18, 1.05, 0.8), smoothstep(0.25, 0.75, swirl));
    col += vec3(0.5, 0.24, 0.02) * pow(1.0 - facing, 2.0);
    float bubble = (1.0 - smoothstep(0.08, 0.16, skCells(p * 30.0).f1)) * sharp;
    col += 0.25 * bubble;
    skHardRough = -0.34;
    skHardGloss = 1.0;
  } else if (kind == 6) {
    // Stone: speckled and knapped.
    SkCell face = skCells(p * 15.0);
    float dark = smoothstep(0.6, 0.75, skNoise3(p * 62.0)) * sharp;
    float light = smoothstep(0.63, 0.78, skNoise3(p * 62.0 + 31.0)) * sharp;
    col *= 0.9 + 0.2 * face.id + 0.3 * (cloud - 0.5);
    col = mix(col, col * 0.4, dark);
    col = mix(col, col * 1.6 + 0.05, light);
    skHardH = (face.id - 0.5) * 0.012 * smoothstep(0.0, 0.2, face.f2 - face.f1) + 0.0015 * grain * sharp;
    skHardRough = 0.24;
  } else if (kind == 7) {
    // Painted: lacquered in the marking's colour.
    col *= 0.94 + 0.12 * cloud;
    skHardRough = -0.25;
    skHardGloss = 0.9;
  }
  return col;
}
`;
