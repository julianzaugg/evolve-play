// @ts-check
// Headless measurements of the Creature stage: populations, deaths by cause, and how traits move. Run from the repo:
//
//   deno run -A tools/creature-metrics.js                       ten seeds, 30 simulated minutes each
//   deno run -A tools/creature-metrics.js --seeds=a,b --minutes=10 --trace
//   deno run -A tools/creature-metrics.js --seeds=30 --arrive=0      thirty seeds, nobody coming in from outside
//
// or in the browser: `(await import("/tools/creature-metrics.js")).measure({ seed: "a", minutes: 5 })`.

import { createFlora } from "../src/core/flora.js";
import { homeBody, homeKindOf } from "../src/core/home.js";
import { createSurface, worldOfBody } from "../src/core/planet.js";
import { createRocks } from "../src/core/rocks.js";
import { createSolids } from "../src/core/solids.js";
import { DEATH, DOING } from "../src/core/stages/creature-agents.js";
import { CREATURE_TICK, CreatureStage } from "../src/core/stages/creature.js";

/** The traits followed. */
const TRAITS = /** @type {const} */ (["adultMass", "walk", "sprint", "sight", "plant", "meat", "taste", "social", "defence", "upkeep"]);

/**
 * A stage on a seed's home planet.
 * @param {string} seed
 * @param {Partial<ConstructorParameters<typeof CreatureStage>[0]> & { world?: string }} [options] `world` the home
 *   world's kind (see `HOME_KINDS`)
 */
export function stageOf(seed, { world, ...options } = {}) {
  const body = homeBody(seed, homeKindOf(world));
  const surface = createSurface(worldOfBody(seed, body), body);
  const flora = createFlora(surface);
  return new CreatureStage({ seed, flora, solids: createSolids(flora, createRocks(surface)), ...options });
}

/** Means of the living, whole and by line. @param {CreatureStage} s */
export function census(s) {
  const A = s.agents;
  /** @type {Record<string, number>} */
  const mean = Object.fromEntries(TRAITS.map((t) => [t, 0]));
  /** @type {number[]} */
  const lines = s.founders.map(() => 0);
  /** Those of each line that were born here. @type {number[]} */
  const native = s.founders.map(() => 0);
  const doing = DOING.map(() => 0);
  let hunters = 0;
  let generation = 0;
  for (let i = 0; i < A.highWater; i++) {
    if (!A.alive[i]) continue;
    for (const t of TRAITS) mean[t] += A[t][i] / A.count;
    lines[A.lineage[i]]++;
    if (A.generation[i] > 0) native[A.lineage[i]]++;
    doing[A.doing[i]]++;
    generation += A.generation[i] / A.count;
    if (A.meat[i] * (0.15 + 0.85 * A.taste[i]) > A.plant[i] * (1 - 0.8 * A.taste[i])) hunters++;
  }
  return { count: A.count, lines, native, hunters, generation, mean, doing };
}

/** Minutes a line must have held on, and with how many born here, to count as living here: a band that walked in and only
 * grows old does not. */
const HELD = 5;
const FEW = 5;

/**
 * Which lines have held on through the last minutes, and whether plant and meat eaters both have.
 * @param {{ native: number[], hunters: number, count: number }[]} samples
 */
export function lasting(samples) {
  const late = samples.slice(-HELD - 1);
  const lines = late[0].native.map((_, k) => k).filter((k) => late.every((q) => q.native[k] >= FEW));
  return { lines, bothDiets: late.every((q) => q.hunters >= FEW && q.count - q.hunters >= FEW) };
}

/**
 * Run a patch and sample it each simulated minute.
 * @param {{ seed?: string, minutes?: number, stage?: CreatureStage }} [options]
 */
export function measure({ seed = "a", minutes = 30, stage = stageOf(seed) } = {}) {
  const t0 = performance.now();
  const samples = [{ minute: 0, ...census(stage) }];
  const doing = DOING.map(() => 0);
  // Energy eaten as meat and as plants would need the tick's help; deaths and doings tell enough.
  for (let m = 1; m <= minutes && stage.agents.count; m++) {
    for (let k = 0; k < 60 / CREATURE_TICK; k++) {
      stage.tick();
      if (k % 50 === 0) for (let i = 0; i < stage.agents.highWater; i++) if (stage.agents.alive[i]) doing[stage.agents.doing[i]]++;
    }
    stage.events.length = 0;
    samples.push({ minute: m, ...census(stage) });
  }
  const total = doing.reduce((a, b) => a + b, 0) || 1;
  return {
    seed,
    samples,
    born: stage.born,
    branched: stage.branched,
    deaths: Object.fromEntries(Object.entries(DEATH).map(([k, v]) => [k, stage.deaths[v]])),
    doing: Object.fromEntries(DOING.map((k, i) => [k, doing[i] / total])),
    food: stage.food.totals(),
    ms: performance.now() - t0,
  };
}

/** @param {ReturnType<typeof measure>} r */
function line(r) {
  const a = r.samples[0];
  const z = r.samples[r.samples.length - 1];
  const f = (/** @type {number} */ v, n = 1) => v.toFixed(n);
  const lines = z.lines.filter((n) => n > 0).length;
  const held = lasting(r.samples).lines;
  const share = Object.entries(r.doing).map(([k, v]) => `${k} ${Math.round(v * 100)}`).join(" ");
  return [
    `${r.seed.padEnd(8)} ${String(z.count).padStart(3)} alive, ${lines} lines [${z.lines.join(" ")}], ${held.length} lasting (${held.filter((k) => k >= a.lines.length).length} of ${z.lines.length - a.lines.length} later ones, ${r.branched} of those born here), ${z.hunters} mostly meat, generation ${f(z.generation)}; born ${r.born}, starved ${r.deaths.starved}, killed ${r.deaths.killed}, aged ${r.deaths.aged}; food left ${Math.round((100 * r.food.now) / r.food.full)}%; ${f(r.ms / 1000)} s`,
    `         ${TRAITS.map((t) => `${t} ${f(a.mean[t], 2)}>${f(z.mean[t], 2)}`).join(", ")}`,
    `         doing % ${share}`,
  ].join("\n");
}

if (/** @type {any} */ (import.meta).main) {
  const D = /** @type {any} */ (globalThis).Deno;
  const arg = (/** @type {string} */ k) => D.args.find((/** @type {string} */ a) => a.startsWith(`--${k}=`))?.split("=")[1];
  // A list, or how many.
  const asked = arg("seeds") ?? "a,b,c,d,e,f,g,h,i,j";
  const seeds = /^\d+$/.test(asked) ? Array.from({ length: Number(asked) }, (_, k) => (k < 26 ? String.fromCharCode(97 + k) : `s${k}`)) : asked.split(",");
  const arrive = arg("arrive");
  const minutes = Number(arg("minutes") ?? 30);
  const jobs = Number(arg("jobs") ?? 5);
  /** One seed in this process. @param {string} seed */
  const one = (seed) => {
    const r = measure({ seed, minutes, stage: stageOf(seed, arrive === undefined ? {} : { arriveEvery: Number(arrive) }) });
    const z = r.samples[r.samples.length - 1];
    console.log(line(r));
    if (D.args.includes("--trace")) for (const q of r.samples) console.log(`   ${q.minute}: ${q.count} [${q.lines.join(" ")}] meat ${q.hunters} mass ${q.mean.adultMass.toFixed(1)}`);
    const held = lasting(r.samples);
    return held.lines.length >= 3 && held.bothDiets;
  };
  if (seeds.length === 1) console.log(one(seeds[0]) ? "KEPT" : "LOST");
  else {
    // A process a seed, a few at a time.
    const queue = [...seeds];
    let good = 0;
    const work = async () => {
      for (let seed = queue.shift(); seed !== undefined; seed = queue.shift()) {
        const out = await new D.Command(D.execPath(), { args: ["run", "-A", new URL(import.meta.url).pathname, `--seeds=${seed}`, ...D.args.filter((/** @type {string} */ a) => !a.startsWith("--seeds") && !a.startsWith("--jobs"))] }).output();
        const text = new TextDecoder().decode(out.stdout);
        if (!out.success) console.log(seed, "FAILED", new TextDecoder().decode(out.stderr));
        else console.log(text.replace(/\n(KEPT|LOST)\n$/, ""));
        if (text.includes("KEPT")) good++;
      }
    };
    await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, work));
    console.log(`${good} of ${seeds.length} keep three lasting lines or more, with both plant and meat eaters`);
  }
}
