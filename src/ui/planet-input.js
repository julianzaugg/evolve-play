// @ts-check
// Pointer and keyboard control of the planet camera: drag turns the globe (or pans across the ground up
// close), right-drag or shift-drag turns the heading and tilts, the wheel zooms, and WASD or the arrows
// pan, Q and E turn. Shared by the game and the planet spike.

/** @typedef {import("../render/planet/planet-camera.js").PlanetCamera} PlanetCamera */

/**
 * @param {HTMLElement} element receives the pointer and wheel
 * @param {PlanetCamera} control
 * @param {{ active?: () => boolean }} [options] active=false ignores input (a dialog is open, a flight runs)
 */
export function attachPlanetInput(element, control, options = {}) {
  const active = options.active ?? (() => true);
  /** @type {{ x: number, y: number, turn: boolean } | null} */
  let drag = null;
  /** @type {Set<string>} */
  const keys = new Set();

  const onContext = (/** @type {Event} */ e) => e.preventDefault();
  const onDown = (/** @type {PointerEvent} */ e) => {
    if (!active()) return;
    element.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, turn: e.button === 2 || e.shiftKey };
  };
  const onMove = (/** @type {PointerEvent} */ e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!active()) return;
    control.cancelFlight();
    if (drag.turn) {
      control.turn(dx * 0.006);
      control.tilt(-dy * 0.004);
    } else control.pan(dx, dy, element.clientHeight);
  };
  const onUp = (/** @type {PointerEvent} */ e) => {
    drag = null;
    if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId);
  };
  const onWheel = (/** @type {WheelEvent} */ e) => {
    if (!active()) return;
    e.preventDefault();
    control.cancelFlight();
    const scale = e.deltaMode === 1 ? 30 : 1;
    control.zoom(Math.exp(e.deltaY * scale * 0.0015));
  };
  const onKeyDown = (/** @type {KeyboardEvent} */ e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    keys.add(e.key.toLowerCase());
  };
  const onKeyUp = (/** @type {KeyboardEvent} */ e) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();

  element.addEventListener("contextmenu", onContext);
  element.addEventListener("pointerdown", onDown);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  return {
    /**
     * Apply held keys for a frame.
     * @param {number} dt seconds
     */
    step(dt) {
      if (!active() || !keys.size) return;
      const pan = 420 * dt;
      const h = element.clientHeight;
      let moved = false;
      const held = (/** @type {string[]} */ ...names) => names.some((n) => keys.has(n));
      if (held("w", "arrowup")) (control.pan(0, pan, h), (moved = true));
      if (held("s", "arrowdown")) (control.pan(0, -pan, h), (moved = true));
      if (held("a", "arrowleft")) (control.pan(pan, 0, h), (moved = true));
      if (held("d", "arrowright")) (control.pan(-pan, 0, h), (moved = true));
      if (held("q")) (control.turn(-1.4 * dt), (moved = true));
      if (held("e")) (control.turn(1.4 * dt), (moved = true));
      if (moved) control.cancelFlight();
    },
    /** Forget held keys (when the view changes hands). */
    release() {
      keys.clear();
      drag = null;
    },
    detach() {
      element.removeEventListener("contextmenu", onContext);
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onUp);
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    },
  };
}
