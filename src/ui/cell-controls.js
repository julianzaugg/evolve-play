// @ts-check
// Steering input for the player's cell: hold the pointer (mouse or touch) to swim towards it, or use
// WASD and the arrow keys; hold Shift (or the HUD's Sprint button) to sprint. The wheel zooms the view.

const KEYS = {
  w: [0, -1],
  arrowup: [0, -1],
  s: [0, 1],
  arrowdown: [0, 1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

export class CellControls {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ active: () => boolean, onZoom: (factor: number) => void }} options
   */
  constructor(canvas, options) {
    this.canvas = canvas;
    this.options = options;
    this.pointerDown = false;
    this.px = 0;
    this.py = 0;
    /** @type {Set<string>} */
    this.held = new Set();
    /** Sprint held by Shift, or by the HUD's button on a touch screen. */
    this.sprintKey = false;
    this.sprintButton = false;
    /** @type {(() => void) | null} called when every input is let go at once (the window lost focus) */
    this.onReset = null;

    canvas.addEventListener("pointerdown", (e) => {
      this.sprintKey = e.shiftKey;
      if (!options.active()) return;
      this.pointerDown = true;
      this.track(e);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      this.sprintKey = e.shiftKey;
      if (options.active()) this.track(e);
    });
    const release = (/** @type {PointerEvent} */ e) => {
      this.pointerDown = false;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!options.active()) return;
        e.preventDefault();
        options.onZoom(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    // Shift's state is read from every key and pointer event, not only its own presses: a release the
    // page never hears (a system shortcut, a dialog taking focus) must not leave the cell sprinting.
    window.addEventListener("keydown", (e) => {
      this.sprintKey = e.key === "Shift" || e.shiftKey;
      if (!options.active() || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key.toLowerCase();
      if (k in KEYS) {
        this.held.add(k);
        e.preventDefault();
      }
    });
    window.addEventListener("keyup", (e) => {
      this.sprintKey = e.key !== "Shift" && e.shiftKey;
      this.held.delete(e.key.toLowerCase());
    });
    window.addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
  }

  /** Let go of everything: keys, pointer and sprint. */
  reset() {
    this.held.clear();
    this.pointerDown = false;
    this.sprintKey = false;
    this.sprintButton = false;
    this.onReset?.();
  }

  /** Whether the player is asking to sprint right now. */
  get sprinting() {
    return this.sprintKey || this.sprintButton;
  }

  /** @param {PointerEvent} e */
  track(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.px = e.clientX - rect.left;
    this.py = e.clientY - rect.top;
  }

  /**
   * Desired swim direction and strength (length 0..1), given where the player's cell is on screen.
   * Keys win over the pointer; pointer strength grows with distance from the cell.
   * @param {number} cellX screen x of the player's cell
   * @param {number} cellY
   * @returns {{ x: number, y: number, active: boolean, sprint: boolean }}
   */
  steer(cellX, cellY) {
    const sprint = this.sprinting;
    let x = 0;
    let y = 0;
    for (const k of this.held) {
      x += KEYS[/** @type {keyof typeof KEYS} */ (k)][0];
      y += KEYS[/** @type {keyof typeof KEYS} */ (k)][1];
    }
    if (x !== 0 || y !== 0) {
      const l = Math.hypot(x, y);
      return { x: x / l, y: y / l, active: true, sprint };
    }
    if (this.pointerDown) {
      const dx = this.px - cellX;
      const dy = this.py - cellY;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        const strength = Math.min(1, d / 90);
        return { x: (dx / d) * strength, y: (dy / d) * strength, active: true, sprint };
      }
    }
    return { x: 0, y: 0, active: false, sprint: false };
  }
}
