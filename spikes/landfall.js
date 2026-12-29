// @ts-check
// The way out of the pool by itself: the real `LandfallScreen`, on lines of every sort the Cell stage's play-test jumps
// know. `?line=hunter` opens one at once. Hook: `window.__landfall`.

import { AudioEngine } from "../src/audio/engine.js";
import { ShapingSounds } from "../src/audio/shaping-sounds.js";
import { createGenome } from "../src/core/genome.js";
import { PLAYER_PRESETS, jumpSpec, playerGenomeFor } from "../src/core/stages/jumps.js";
import { LandfallScreen } from "../src/ui/landfall-screen.js";
import { keepLine } from "../src/ui/line-store.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const engine = new AudioEngine();
const screen = new LandfallScreen($("landfall"), new ShapingSounds(engine));
addEventListener("pointerdown", () => engine.start());

/** @param {string} preset a key of PLAYER_PRESETS */
function leave(preset) {
  const genome = playerGenomeFor(createGenome(), jumpSpec("creature", { from: "preset", preset }));
  $("start").hidden = true;
  screen.open({ genome, name: "Your creature" }, (founder, name) => {
    $("start").hidden = false;
    $("play").hidden = !founder;
    $("said").textContent = founder ? `${name} is ready.` : "It stays in the pool.";
    if (founder) keepLine({ seed: "b", name, near: null, founder });
  });
}
for (const p of PLAYER_PRESETS) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = p.label;
  b.onclick = () => leave(p.key);
  $("lines").append(b);
}
const asked = new URLSearchParams(location.search).get("line");
if (PLAYER_PRESETS.some((p) => p.key === asked)) leave(/** @type {string} */ (asked));

/** @type {any} */ (window).__landfall = { screen, leave };
