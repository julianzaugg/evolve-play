// @ts-check
// Measures how fluid the Creature editor's drags are, on the real component with real pointer events: for each standard
// gesture (a vertebra bent, a tail drawn out, a leg dragged from the palette over the skin, a placed part moved, a knee and
// a foot dragged) the frame intervals, the main thread's time a frame, and how far what is drawn trails the pointer's edit.
// Run it from the playtest page: `await __creatureEditor.measure()` (docs/reference/debugging-and-gotchas.md). Frame rates
// are true only while the page is shown.

/** @typedef {import("../src/ui/creature-editor/creature-editor.js").CreatureEditor} CreatureEditor */

/** @param {number[]} a @param {number} q */
const quantile = (a, q) => {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10;
const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

const pointer = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ button, /** @type {number} */ buttons) => ({ clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, button, buttons });

/**
 * Drag from a target along a path, one move a frame, and time every frame.
 * @param {CreatureEditor} editor
 * @param {EventTarget} target what the press lands on
 * @param {[number, number][]} path client points
 * @param {number} frames
 */
export async function timedDrag(editor, target, path, frames = 90) {
  const at = (/** @type {number} */ t) => {
    const s = t * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(s));
    const f = s - i;
    return /** @type {[number, number]} */ ([path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]);
  };
  const v = editor.view;
  let skins = 0;
  const skin0 = v.meshed;
  /** @type {number[]} */
  const gaps = [];
  /** @type {number[]} */
  const work = [];
  // The main thread's own work: whatever runs in a frame's tasks, seen as how late a zero timer posted in it fires.
  target.dispatchEvent(new PointerEvent("pointerdown", pointer(...path[0], 0, 1)));
  let last = performance.now();
  for (let i = 1; i <= frames; i++) {
    const p = at(i / frames);
    window.dispatchEvent(new PointerEvent("pointermove", pointer(...p, -1, 1)));
    await frame();
    const now = performance.now();
    gaps.push(now - last);
    last = now;
    const t = performance.now();
    await new Promise((r) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => r(undefined);
      c.port2.postMessage(0);
    });
    work.push(performance.now() - t);
  }
  const during = v.meshed - skin0;
  skins = during;
  window.dispatchEvent(new PointerEvent("pointerup", pointer(...path[path.length - 1], 0, 0)));
  gaps.shift();
  const total = gaps.reduce((a, b) => a + b, 0);
  return { fps: r1((1000 * gaps.length) / total), p50: r1(quantile(gaps, 0.5)), p95: r1(quantile(gaps, 0.95)), worst: r1(Math.max(...gaps)), late: gaps.filter((g) => g > 25).length, work50: r1(quantile(work, 0.5)), work95: r1(quantile(work, 0.95)), skins, frames: gaps.length };
}

/**
 * The standard gestures on the body now open. Each is undone after.
 * @param {any} hook `window.__creatureEditor`
 * @param {string[]} [only] some of the gestures
 */
export async function measure(hook, only) {
  /** @type {CreatureEditor} */
  const editor = hook.editor;
  const canvas = editor.view.canvas;
  /** @type {Record<string, unknown>} */
  const out = { visible: document.visibilityState };
  const run = async (/** @type {string} */ name, /** @type {() => Promise<unknown>} */ fn) => {
    if (only && !only.includes(name)) return;
    const before = editor.block;
    try {
      out[name] = await fn();
    } catch (e) {
      out[name] = String(e);
    }
    await wait(500);
    if (editor.block !== before) editor.undo();
    await wait(500);
  };
  // At rest first: the display's own rate here.
  {
    /** @type {number[]} */
    const gaps = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      await frame();
      gaps.push(performance.now() - last);
      last = performance.now();
    }
    out.rest = { fps: r1((1000 * 60) / gaps.reduce((a, b) => a + b, 0)), p95: r1(quantile(gaps, 0.95)) };
  }
  await run("vertebra", async () => {
    hook.torso();
    await wait(300);
    const p = hook.plates();
    const q = p[Math.floor(p.length * 0.3)];
    return timedDrag(editor, canvas, [[q.x, q.y], [q.x + 30, q.y - 90], [q.x - 60, q.y - 60], [q.x, q.y + 60]]);
  });
  await run("tail", async () => {
    hook.torso();
    await wait(300);
    const e = hook.handles().find((/** @type {any} */ x) => x.key === "arrow:tail");
    return timedDrag(editor, canvas, [[e.x, e.y], [e.x - 130, e.y + 40], [e.x + 60, e.y]]);
  });
  await run("tileLeg", async () => {
    editor.setTab("limbs");
    await wait(300);
    const tile = /** @type {HTMLElement} */ (editor.grid.querySelector("[data-preset=leg]"));
    const t = tile.getBoundingClientRect();
    const r = canvas.getBoundingClientRect();
    const sp = hook.spine();
    const v = editor.view;
    const mid = v.project(sp.points[Math.floor(sp.points.length / 2)]);
    const tail = v.project(sp.points[sp.points.length - 2]);
    const nose = v.project(sp.points[2]);
    return timedDrag(editor, tile, [[t.left + t.width / 2, t.top + t.height / 2], [r.left + tail.x, r.top + tail.y + 25], [r.left + mid.x, r.top + mid.y + 30], [r.left + nose.x, r.top + nose.y + 25]], 120);
  });
  for (const [name, kind] of /** @type {[string, string][]} */ ([["moveEye", "eye"], ["moveMouth", "mouth"]])) {
    await run(name, async () => {
      const part = editor.anatomy?.parts.find((p) => p.kind === kind && p.side <= 0);
      if (!part) return "none";
      hook.select(kind, part.slot);
      const r = canvas.getBoundingClientRect();
      const span = kind === "mouth" ? editor.view.mouthSpan(part.slot) : null;
      const at = editor.view.project(span ? /** @type {any} */ ([0, 1, 2].map((i) => (span[0][i] + span[1][i]) / 2)) : part.frame.origin);
      const sp = hook.spine();
      const mid = editor.view.project(sp.points[Math.floor(sp.points.length / 2)]);
      return timedDrag(editor, canvas, [[r.left + at.x, r.top + at.y], [r.left + mid.x, r.top + mid.y], [r.left + at.x, r.top + at.y]]);
    });
  }
  for (const [name, pick] of /** @type {[string, (b: any[]) => any][]} */ ([["knee", (b) => b[0]], ["foot", (b) => b[b.length - 1]]])) {
    await run(name, async () => {
      const part = editor.anatomy?.parts.find((p) => p.kind === "app" && p.side <= 0);
      if (!part) return "none";
      hook.select("app", part.slot);
      await wait(200);
      const b = pick(hook.handles().filter((/** @type {any} */ x) => x.name.startsWith("joint")));
      return timedDrag(editor, canvas, [[b.x, b.y], [b.x + 60, b.y - 20], [b.x - 40, b.y - 50], [b.x, b.y]]);
    });
  }
  return out;
}
