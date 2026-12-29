// @ts-check
// The Cell stage's 3D camera, bridged from its 2D one: a perspective camera looking straight down on the
// pool whose picture of the play plane (y = 0) is exactly the 2D `Camera`'s, pixel for pixel, so 2D
// overlays drawn on a canvas above line up with the 3D bodies under them. A world point (x, y) of the
// simulation is (x, 0, y) in 3D; screen-up is -z. Render-only.

/** @typedef {import("../camera.js").Camera} Camera */

/** The pool camera's vertical field of view, degrees: narrow, so bodies' height barely changes their size. */
export const POOL_FOV = 30;

/**
 * Where the pool's 3D camera stands for a 2D view: over the view's centre, at the height at which the
 * play plane fills the view at the 2D camera's zoom.
 * @param {Camera} cam the 2D camera (x, y and zoom in pixels per world unit)
 * @param {number} width viewport width in CSS pixels
 * @param {number} height viewport height in CSS pixels
 */
export function poolView(cam, width, height) {
  const half = ((POOL_FOV / 2) * Math.PI) / 180;
  const above = height / cam.zoom / 2 / Math.tan(half);
  return {
    x: cam.x,
    z: cam.y,
    /** Height of the camera above the play plane, world units. */
    above,
    fov: POOL_FOV,
    aspect: width / Math.max(1, height),
    // Room for the depth layers below the play plane and the bubbles above it.
    near: above * 0.05,
    far: above * 8,
  };
}

/**
 * Point a three.js perspective camera as the 2D camera sees the pool.
 * @param {import("three").PerspectiveCamera} camera3d
 * @param {Camera} cam
 * @param {number} width
 * @param {number} height
 */
export function fitPoolCamera(camera3d, cam, width, height) {
  const v = poolView(cam, width, height);
  camera3d.fov = v.fov;
  camera3d.aspect = v.aspect;
  camera3d.near = v.near;
  camera3d.far = v.far;
  camera3d.up.set(0, 0, -1);
  camera3d.position.set(v.x, v.above, v.z);
  camera3d.lookAt(v.x, 0, v.z);
  camera3d.updateProjectionMatrix();
  camera3d.updateMatrixWorld();
}
