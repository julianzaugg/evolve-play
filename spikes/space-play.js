// @ts-check
// Test page for the Space stage: the real game in a frame, started from a ready-made scene
// (src/core/stages/space-scenes.js), beside controls that reach into its stage and a readout of what it is
// doing. URL: ?scene=war&seed=evolve. Debug hook: window.__spacePlay.

import { relationOf } from "../src/core/people/deeds.js";
import { ARMS } from "../src/core/space/arms.js";
import { SPACE_SCENES } from "../src/core/stages/space-scenes.js";
import { ofYou, withYou } from "../src/core/space/ties.js";
import { levelOf, temperatureOf } from "../src/core/space/terraform.js";

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const slider = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ ($(id));
const query = new URLSearchParams(location.search);
const frame = /** @type {HTMLIFrameElement} */ ($("game"));
const seed = query.get("seed") || "evolve";
let scene = SPACE_SCENES.some((s) => s.key === query.get("scene")) ? String(query.get("scene")) : "terraform";
let endless = false;
let speed = 1;

/** The game's own debug hook, once it is up. */
const game = () => /** @type {any} */ (frame.contentWindow)?.__evolve ?? null;
/** The stage, once it has begun. @returns {import("../src/core/stages/space.js").SpaceStage | null} */
const stage = () => game()?.spaceStage ?? null;

/** @param {string} key */
function start(key) {
  scene = key;
  const q = new URLSearchParams({ jump: "space", seed, scene: key });
  frame.src = `../?${q}`;
  for (const b of $("scenes").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.key === key));
  $("scene-hint").textContent = SPACE_SCENES.find((s) => s.key === key)?.hint ?? "";
  query.set("scene", key);
  history.replaceState(null, "", `?${query}`);
}
for (const s of SPACE_SCENES) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.key = s.key;
  b.textContent = s.label;
  b.title = s.hint;
  b.addEventListener("click", () => start(s.key));
  $("scenes").append(b);
}
// A press on this panel is not one in the game's frame, so it is passed on: a scene chosen here is heard at once.
const wake = () => game()?.audio.start();
window.addEventListener("pointerdown", wake);
window.addEventListener("keydown", wake);
$("sound").addEventListener("click", () => {
  game()?.command?.host.toggleSound();
  frame.contentWindow?.focus();
});
/** The game whose sound was last started: each scene is a new page, silent until it is asked. @type {any} */
let woken = null;

// The keys belong to the game, not to the button last pressed.
frame.addEventListener("load", () => frame.contentWindow?.focus());

// The climate of the world below, by hand.
for (const key of /** @type {const} */ (["heat", "air", "water"])) {
  slider(key).addEventListener("input", () => {
    const s = stage()?.scene?.state;
    if (!s) return;
    s.climate[key] = Number(slider(key).value);
    s.touched = true;
  });
}
slider("arms").addEventListener("input", () => {
  for (const e of stage()?.empires ?? []) e.arms = { level: Number(slider("arms").value), learnt: 0 };
});
slider("speed").addEventListener("input", () => (speed = Number(slider("speed").value)));
$("endless").addEventListener("click", () => {
  endless = !endless;
  $("endless").setAttribute("aria-pressed", String(endless));
});
$("stock").addEventListener("click", () => {
  const s = stage();
  if (!s) return;
  s.stats.hold = Math.max(s.stats.hold, 9);
  for (const l of s.worldAt(s.home.star, s.home.world).lines) s.load(l.species, 5);
});
$("fill").addEventListener("click", () => {
  stage()?.lay("antimatter", 3);
  stage()?.lay("heavy", 3);
});
$("yard").addEventListener("click", () => {
  game()?.command?.openYard();
  frame.contentWindow?.focus();
});
/** Which people was visited last. */
let people = -1;
$("people").addEventListener("click", () => {
  const s = stage();
  if (!s?.empires.length) return;
  game().contact?.close();
  people = (people + 1) % s.empires.length;
  const e = s.empires[people];
  s.trip = null;
  s.leave();
  s.ship.star = e.home.star;
  s.time += 100;
  game().nav.goTo("system", { star: e.home.star });
  game().command.speak(e.id);
});
$("raid").addEventListener("click", () => {
  const s = stage();
  const under = s?.scene?.state.cities.find((c) => c.owner === 0 && c.dir)?.dir;
  if (!s?.scene || !under || !s.empires.length) return;
  s.provoke(s.empires[0].id);
  s.scene.launch(s.empires[0].id, 3, [under[0] + 0.1, under[1] + 0.08, under[2]].map((v, _, a) => v / Math.hypot(...a)));
});

/** Seconds of stage time owed beyond the game's own pace. */
let owed = 0;
let last = performance.now();
let fps = 60;
let shown = 0;
/** @param {number} now */
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(1e-3, dt) - fps) * 0.05;
  const s = stage();
  if (!s) return;
  const { audio } = game();
  if (woken !== audio && navigator.userActivation?.hasBeenActive) {
    woken = audio;
    audio.start();
  }
  const heard = audio.heard ? "Sound is on" : audio.muted ? "Sound is off: press to hear it" : "Press for sound";
  if ($("sound").textContent !== heard) $("sound").textContent = heard;
  owed = Math.min(3, owed + dt * (speed - 1));
  while (owed > 1 / 30) {
    owed -= 1 / 30;
    s.tick(1 / 30);
  }
  if (endless) {
    s.ship.energy = s.stats.energy;
    s.ship.hull = s.stats.hull;
  }
  if (now - shown < 200) return;
  shown = now;
  const e = game();
  const c = s.scene?.state.climate;
  for (const key of /** @type {const} */ (["heat", "air", "water"])) {
    const input = slider(key);
    input.disabled = !c;
    if (!c) continue;
    if (document.activeElement !== input) input.value = String(c[key]);
    $(`${key}-v`).textContent = key === "heat" ? `${c.heat > 0 ? "+" : ""}${Math.round(c.heat)}°` : c[key].toFixed(2);
  }
  $("speed-v").textContent = `${speed}x`;
  const first = s.empires[0]?.arms.level ?? 0;
  if (document.activeElement !== slider("arms")) slider("arms").value = String(first);
  $("arms-v").textContent = `${first + 1} of ${ARMS.length}`;
  const v = e.planetView;
  const lines = [`${fps.toFixed(0)} fps, ${Math.floor(s.time / 60)} min ${Math.floor(s.time % 60)} s of space time`];
  if (s.scene && c) {
    const p = s.scene.planet;
    lines.push(
      `${p.name}: T${levelOf(p, c)}, ${Math.round(temperatureOf(p, c) - 273)}°C, web ${s.scene.state.links} of 3`,
      ...s.scene.state.lines.map((l) => `  ${l.species.role.padEnd(7)}${l.species.name.padEnd(11)}${(l.pop * 100).toFixed(0).padStart(3)}%`),
      `animals ${s.scene.count}, raiders ${s.scene.craft.length}, shots ${s.scene.shots.length}`,
      `ground ${v.staged ? "being rebuilt" : "settled"}, ${v.drawn.length} pieces, ${v.stats().flora.plants} plants`,
    );
  } else lines.push(s.trip ? "under way" : "not over a world");
  lines.push(`worlds held ${s.colonies.length}, yard ${s.yard.toFixed(2)}x`);
  lines.push(`antimatter ${s.store.antimatter.toFixed(1)}, heavy elements ${s.store.heavy.toFixed(1)}`);
  /** A route's state in a line. @param {import("../src/core/space/pacts.js").Route} r */
  const flown = (r) => `${r.sends} for ${r.brings}, ${r.sailing ? `${Math.round(r.t * 100)}% of the way` : r.why || "loading"}, ${r.legs} legs${r.held ? ", stopped" : ""}`;
  for (const q of s.empires) {
    const { known, war, pacts, route, ask } = withYou(q);
    const { deeds, weary } = ofYou(q);
    lines.push(`${q.name}, ${q.worlds.length} worlds, antimatter ${q.store.antimatter.toFixed(1)}, heavy ${q.store.heavy.toFixed(1)}`);
    lines.push(`  to you ${String(relationOf(deeds)).padStart(4)}, understood ${Math.round(known * 100)}%${war ? `, at war, weary ${weary.toFixed(2)}` : ""}${pacts.length ? `, ${pacts.map((p) => p.kind).join(" ")}` : ""}`);
    lines.push(`  ${ARMS[q.arms.level].label}, ${Math.round(q.arms.learnt * 100)}% to the next`);
    if (route) lines.push(`  route ${flown(route)}`);
    if (ask) lines.push(`  asks ${ask.role || ask.good}${ask.promised ? ", promised" : ""}`);
    const w = q.work;
    if (w) lines.push(`  tends ${s.planetOf(w.star, w.world)?.name}: T${s.levelAt(w.star, w.world)} of T${w.level}${w.lacks || w.short ? `, wants ${w.lacks || w.short}` : ""}${w.coming ? ", life under way" : ""}`);
    q.ties.forEach((tie, id) => {
      const o = id ? s.empireOf(id) : null;
      if (o && tie.met) lines.push(`  ${o.name} ${relationOf(tie.theirs.deeds)}/${relationOf(tie.ours.deeds)}${tie.war ? " WAR" : ""} ${tie.pacts.map((p) => p.kind).join(" ")}${tie.route ? ` route ${flown(tie.route)}` : ""}`);
    });
  }
  $("readout").textContent = lines.join("\n");
}

start(scene);
requestAnimationFrame(tick);

/** @type {any} */ (window).__spacePlay = { start, game, stage, scenes: SPACE_SCENES.map((s) => s.key) };
