// @ts-check
// Streets as they are drawn on the ground (docs/design/town-and-city.md, "Streets"): a small map says how far each spot
// lies within the edge of a street and what that is laid with, and one piece of shader turns it into cobbles, setts, or a
// road between pavements. The planet's ground and the building editor's plot both read it, so a town looks the same in
// both. Render-side only.

/** How far to either side of an edge the map can tell, in heights of a person: past it a street is all street. */
export const EDGE = 3.2;
/** Kinds of paving, as `layOf` numbers them, 0 for none, share the map's last byte. */
const LAYS = 5;

/** How far within a street its edge is taken to be where a yard comes up to it, as the map has it. */
const SEAM = 140;

/** @typedef {{ line: readonly { x: number, y: number }[], wide: number, lay: number, yard?: boolean }} Laid a stretch of street, or with one point a round place; `wide` to either side of its middle; a `yard` lies under a building, and gives way to streets */

/**
 * Draw streets into a square map of four bytes a spot, into the last two.
 * @param {Uint8Array} data @param {number} side squares @param {number} per squares to one unit of length @param {{ x: number, y: number }} at the middle of the map
 * @param {number} size how tall people stand, units of length @param {readonly Laid[]} laid
 */
export function drawStreets(data, side, per, at, size, laid) {
  const reach = EDGE * size;
  // Yards last: they fill what the streets have left.
  for (const s of [...laid.filter((q) => !q.yard), ...laid.filter((q) => q.yard)]) {
    if (!s.lay) continue;
    for (let k = s.line.length > 1 ? 1 : 0; k < s.line.length; k++) {
      const [a, b] = [s.line[Math.max(0, k - 1)], s.line[k]];
      const [ax, ay, bx, by] = [(a.x - at.x) * per + side / 2, (a.y - at.y) * per + side / 2, (b.x - at.x) * per + side / 2, (b.y - at.y) * per + side / 2];
      const out = (s.wide + reach) * per;
      const [i0, i1] = [Math.max(1, Math.floor(Math.min(ax, bx) - out)), Math.min(side - 2, Math.ceil(Math.max(ax, bx) + out))];
      const [j0, j1] = [Math.max(1, Math.floor(Math.min(ay, by) - out)), Math.min(side - 2, Math.ceil(Math.max(ay, by) + out))];
      const [dx, dy] = [bx - ax, by - ay];
      const l2 = dx * dx + dy * dy || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const [px, py] = [i + 0.5 - ax, j + 0.5 - ay];
        const u = Math.max(0, Math.min(1, (px * dx + py * dy) / l2));
        // Metres within the edge, less than nothing outside it.
        const within = s.wide - Math.hypot(px - dx * u, py - dy * u) / per;
        if (within < -reach) continue;
        const v = Math.round(127.5 + (127.5 * Math.min(1, within / reach)));
        const q = (j * side + i) * 4 + 2;
        if (s.yard && data[q] > 127) {
          // Up against a street the two run together, with no grass in the seam.
          if (within > 0) data[q] = Math.max(data[q], Math.min(v, SEAM));
          continue;
        }
        // A square is a square to its very edge, whatever streets run in under it.
        if (s.line.length === 1 && !s.yard && within > 0) data[q + 1] = Math.round((s.lay * 255) / LAYS);
        if (v <= data[q]) continue;
        data[q] = v;
        data[q + 1] = Math.round((s.lay * 255) / LAYS);
      }
    }
  }
}

/** `paving(p, map)`: colour and cover of a street at `p`, heights of a person along the ground, from the map's last two bytes; `far` is how many of those a pixel covers. */
export const PAVING_GLSL = /* glsl */ `
float pvHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// Rounded stones: how far into its stone a spot lies, and which stone it is.
vec2 pvStones(vec2 p) {
  vec2 c = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0; float id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = 0.5 + 0.34 * (2.0 * vec2(pvHash(c + g), pvHash(c + g + 57.0)) - 1.0);
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = pvHash(c + g + 113.0); } else if (d < d2) d2 = d;
  }
  return vec2(d2 - d1, id);
}
// Flags or setts laid in courses, each course set off by half a stone.
vec2 pvCourses(vec2 p) {
  p.x += 0.5 * mod(floor(p.y), 2.0) + 0.2 * pvHash(vec2(floor(p.y), 7.0));
  vec2 e = 0.5 - abs(fract(p) - 0.5);
  return vec2(min(e.x, e.y), pvHash(floor(p) + 31.0));
}
vec4 paving(vec2 p, vec2 map, float far, float strays) {
  float lay = floor(map.y * ${LAYS}.0 + 0.5);
  float within = (map.x * 2.0 - 1.0) * ${EDGE.toFixed(1)};
  if (lay < 0.5 || map.x < 0.02) return vec4(0.0);
  float soft = clamp(far * 0.8, 0.02, 0.5);
  float fine = 1.0 - smoothstep(0.05, 0.32, far);
  vec3 c; float cover;
  if (lay < 1.5) {
    // Cobbles pressed into the earth, sparser towards the edge.
    vec2 s = pvStones(p * 2.5);
    float stone = mix(0.8, smoothstep(0.03, 0.2, s.x), fine);
    c = mix(vec3(0.40, 0.31, 0.215), mix(vec3(0.52, 0.475, 0.41), vec3(0.68, 0.625, 0.53), s.y), stone);
    float edge = within + strays * 0.8;
    cover = smoothstep(-0.32, 0.12, edge) * mix(1.0, step(0.32, s.y + edge * 1.3), fine * (1.0 - smoothstep(0.1, 0.6, edge)) * 0.75);
  } else if (lay < 2.5) {
    // Dressed setts between two rows of kerb stones.
    vec2 s = pvCourses(p * vec2(1.7, 2.3));
    c = mix(vec3(0.53, 0.5, 0.45), vec3(0.66, 0.62, 0.54), s.y) * mix(0.96, 0.7 + 0.3 * smoothstep(0.02, 0.09, s.x), fine);
    float kerb = 1.0 - smoothstep(0.2, 0.2 + soft, within);
    c = mix(c, vec3(0.72, 0.69, 0.62) * (0.94 + 0.1 * pvHash(floor(p * 1.3))), kerb);
    cover = smoothstep(-soft, soft, within + strays * 0.06);
  } else if (lay < 3.5) {
    // A square: broad flags, a darker ring now and then.
    vec2 s = pvCourses(p * 0.95);
    c = mix(vec3(0.55, 0.525, 0.47), vec3(0.67, 0.64, 0.575), s.y) * mix(0.96, 0.74 + 0.26 * smoothstep(0.012, 0.05, s.x), fine);
    c = mix(c, vec3(0.46, 0.43, 0.385), 1.0 - smoothstep(0.22, 0.22 + soft, abs(within - 1.2) + 0.08));
    c = mix(c, vec3(0.74, 0.715, 0.65), 1.0 - smoothstep(0.2, 0.2 + soft, within));
    cover = smoothstep(-soft, soft, within);
  } else {
    // A road, its kerb, and a pavement of pale flags on either side.
    vec2 s = pvCourses(p * 1.25);
    vec3 flags = mix(vec3(0.56, 0.55, 0.51), vec3(0.64, 0.62, 0.57), s.y) * mix(0.97, 0.78 + 0.22 * smoothstep(0.015, 0.05, s.x), fine);
    vec3 tar = vec3(0.335, 0.335, 0.34) * (0.93 + 0.14 * pvHash(floor(p * 9.0)) * fine + 0.1 * strays);
    float road = smoothstep(0.66 - soft, 0.66 + soft, within);
    float kerb = smoothstep(0.55 - soft, 0.55 + soft, within) * (1.0 - road);
    c = mix(mix(flags, vec3(0.75, 0.73, 0.68), kerb), tar, road);
    // The kerb's own shade lies along the road.
    c *= 1.0 - 0.3 * road * (1.0 - smoothstep(0.66, 0.9, within));
    cover = smoothstep(-soft, soft, within);
  }
  return vec4(c, clamp(cover, 0.0, 1.0));
}`;
