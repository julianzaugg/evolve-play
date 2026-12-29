// @ts-check
// The game's options, shown on the title screen and in the Escape menu: sound and picture. Each is kept in
// the browser and takes effect as it is changed.

const SHARP = "evolve.picture.sharp";

/** Whether the picture is drawn at the screen's full resolution; off, it is softer and much lighter to draw. */
export function sharpPicture() {
  try {
    return localStorage.getItem(SHARP) !== "0";
  } catch {
    return true;
  }
}

/** Device pixels to draw for each css pixel, as the options have it. */
export const pixelRatio = () => (sharpPicture() ? Math.min(2, window.devicePixelRatio || 1) : 1);

/**
 * @typedef {object} OptionsHost
 * @property {import("../audio/engine.js").AudioEngine} audio
 * @property {() => void} toggleSound
 * @property {() => void} onPicture the picture's sharpness changed
 */

/**
 * Draw the options into an element.
 * @param {HTMLElement} root
 * @param {OptionsHost} host
 */
export function mountOptions(root, host) {
  const { audio } = host;
  const list = document.createElement("div");
  list.className = "options";
  root.append(list);

  /** @param {string} name @param {HTMLElement} control */
  const row = (name, control) => {
    const label = document.createElement("label");
    const text = document.createElement("span");
    text.textContent = name;
    label.append(text, control);
    list.append(label);
  };
  /** @param {string} name @param {() => boolean} get @param {() => void | Promise<void>} flip */
  const toggle = (name, get, flip) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.setAttribute("role", "switch");
    box.checked = get();
    box.addEventListener("change", async () => {
      await flip();
      box.checked = get();
    });
    row(name, box);
  };
  /** @param {string} name @param {number} value @param {(v: number) => void} set */
  const slider = (name, value, set) => {
    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.value = String(Math.round(value * 100));
    const show = () => range.style.setProperty("--at", `${range.value}%`);
    range.addEventListener("input", () => {
      set(Number(range.value) / 100);
      show();
    });
    show();
    row(name, range);
  };

  toggle("Sound", () => !audio.muted, () => audio.setMuted(!audio.muted));
  slider("Volume", audio.volume, (v) => audio.setVolume(v));
  slider("Music", audio.musicVolume, (v) => audio.setPart("music", v));
  slider("Effects", audio.effectsVolume, (v) => audio.setPart("effects", v));
  toggle("Sharp picture", sharpPicture, () => {
    try {
      localStorage.setItem(SHARP, sharpPicture() ? "0" : "1");
    } catch {
      // Storage can be unavailable; the picture then stays sharp.
    }
    host.onPicture();
  });
  if (document.fullscreenEnabled) {
    toggle("Full screen", () => document.fullscreenElement !== null, async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        // The browser may refuse; the switch then goes back.
      }
    });
  }
}
