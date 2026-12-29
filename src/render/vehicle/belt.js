// @ts-check
// Runs a track round its wheels: each link of the mesh is moved along the closed line it was laid on. Render-side only.

/** @typedef {import("../build/piece-view.js").Shown["moving"][number]} Moving */

/** The mesh as it was laid. @type {WeakMap<import("three").BufferGeometry, { position: Float32Array, normal: Float32Array }>} */
const laid = new WeakMap();

/** @param {Moving} m @param {number} shift how far along the line it has run */
export function runBelt(m, shift) {
  const { belt } = m.move;
  if (!belt) return;
  const position = m.geometry.getAttribute("position");
  const normal = m.geometry.getAttribute("normal");
  let was = laid.get(m.geometry);
  if (!was) laid.set(m.geometry, (was = { position: Float32Array.from(position.array), normal: Float32Array.from(normal.array) }));
  // One link on is the same belt again.
  const by = ((shift % belt.pitch) + belt.pitch) % belt.pitch;
  const each = position.count / belt.links;
  for (let k = 0; k < belt.links; k++) {
    const a = belt.place(k * belt.pitch);
    const b = belt.place(k * belt.pitch + by);
    const [c, s] = [Math.cos(b.t - a.t), Math.sin(b.t - a.t)];
    for (let i = k * each; i < (k + 1) * each; i++) {
      const [x, y] = [was.position[3 * i] - a.x, was.position[3 * i + 1] - a.y];
      position.setXY(i, b.x + c * x - s * y, b.y + s * x + c * y);
      const [nx, ny] = [was.normal[3 * i], was.normal[3 * i + 1]];
      normal.setXY(i, c * nx - s * ny, s * nx + c * ny);
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
}
