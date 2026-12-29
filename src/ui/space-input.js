// @ts-check
// Pointer control of the system and galaxy views: drag turns the system or pans across the galaxy,
// right-drag or shift-drag turns the galaxy, the wheel zooms through every scale, a click selects and a
// double-click flies there. The planet's own input handles the planet frame.

/** @typedef {import("../render/space/space-camera.js").SpaceNavigator} SpaceNavigator */

/**
 * @param {HTMLElement} element
 * @param {SpaceNavigator} nav
 * @param {{ active: () => boolean, click: (x: number, y: number) => void, double: (x: number, y: number) => void, wheel: () => boolean }} options
 *   `active` whether this input drives the view; `wheel` whether the wheel is ours (it also works at
 *   the planet frame, where it zooms the planet camera through the navigator)
 */
export function attachSpaceInput(element, nav, options) {
  /** @type {{ x: number, y: number, startX: number, startY: number, turn: boolean, moved: boolean } | null} */
  let drag = null;
  element.addEventListener("pointerdown", (e) => {
    if (!options.active()) return;
    element.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, turn: e.button === 2 || e.shiftKey, moved: false };
  });
  element.addEventListener("pointermove", (e) => {
    if (!drag || !options.active()) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
    drag.moved = true;
    const rect = element.getBoundingClientRect();
    nav.drag(dx, dy, element.clientHeight, drag.turn, { x: e.clientX - rect.left, y: e.clientY - rect.top, w: element.clientWidth });
  });
  const up = (/** @type {PointerEvent} */ e) => {
    if (drag && !drag.moved && options.active() && e.type === "pointerup") {
      const rect = element.getBoundingClientRect();
      options.click(e.clientX - rect.left, e.clientY - rect.top);
    }
    drag = null;
    if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId);
  };
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", up);
  element.addEventListener("dblclick", (e) => {
    if (!options.active()) return;
    const rect = element.getBoundingClientRect();
    options.double(e.clientX - rect.left, e.clientY - rect.top);
  });
  element.addEventListener(
    "wheel",
    (e) => {
      if (!options.wheel()) return;
      e.preventDefault();
      const scale = e.deltaMode === 1 ? 30 : 1;
      // The galaxy spans far more scale than a system, so its wheel is quicker.
      const speed = nav.anchor === "galaxy" ? 2.4 : nav.anchor === "system" ? 1.5 : 1;
      nav.zoom(Math.exp(e.deltaY * scale * 0.0015 * speed));
    },
    { passive: false },
  );
}
