// @ts-check
// The light that dances under water, as shader text: the web of bright lines a rippled surface throws on whatever lies
// below it. The sea floor, and everything built on it, are lit by the same one, so they belong together. Render-side only.

/** `seaLight(p, t)`: how bright the web is at a place (world, from above), 0 to about 1.5. */
export const SEA_LIGHT = /* glsl */ `
float seaLight(vec2 at, float time) {
  vec2 p = mod(at * 0.8, 6.28318) - 250.0; vec2 i = p; float c = 1.0; float t = time * 0.42 + 23.0;
  for (int n = 0; n < 4; n++) {
    float u = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(u - i.x) + sin(u + i.y), sin(u - i.y) + cos(u + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + u) / 0.005), p.y / (cos(i.y + u) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return min(1.6, pow(abs(c), 7.0));
}`;
