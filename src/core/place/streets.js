// @ts-check
// The streets of a place, found from where its buildings stand (docs/design/town-and-city.md, "Streets"): each door is led
// to the nearest street there is already, round whatever stands in between, so that a camp's paths, a town's lanes and a
// city's roads grow as the place does and nobody has to lay them. The same places always give the same streets. Pure: it
// changes nothing in the simulation, whose people walk as they please.
//
// Lengths are in whatever the caller measures in; `size` says how tall its people stand in that.

/** @typedef {{ x: number, y: number, room: number, turn: number, main?: boolean }} Door a building: its middle, how far it reaches, which way it faces, and whether many go there */
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ line: Point[], main: boolean }} Street from a door to where it joins another street or the square */

/** Squares of the plan to one height of a person. */
const FINE = 1.1;
/** The most squares a side: a place is no larger than a few minutes' walk. */
const MOST = 220;
/** What a step costs beside a wall, over ground nobody would build on, and along a street that is there. */
const TIGHT = 2.6;
const ROUGH = 9;

/**
 * @param {{ middle: Point, square: number, doors: readonly Door[], size: number, open?: (x: number, y: number) => boolean }} o
 *   `square`: how far the open middle reaches; `open`: whether it is dry and level enough there to walk
 * @returns {Street[]}
 */
export function streetsOf({ middle, square, doors, size, open = () => true }) {
  if (!doors.length) return [];
  const far = Math.max(square, ...doors.map((d) => Math.hypot(d.x - middle.x, d.y - middle.y) + d.room)) + size * 4;
  const n = Math.min(MOST, Math.ceil((2 * far * FINE) / size));
  const step = (2 * far) / n;
  const [x0, y0] = [middle.x - far, middle.y - far];
  const at = (/** @type {Point} */ p) => [Math.max(1, Math.min(n - 2, Math.floor((p.x - x0) / step))), Math.max(1, Math.min(n - 2, Math.floor((p.y - y0) / step)))];
  const point = (/** @type {number} */ c) => ({ x: x0 + ((c % n) + 0.5) * step, y: y0 + (Math.floor(c / n) + 0.5) * step });

  // What it costs to cross each square, 0 where something stands.
  const cost = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cost[j * n + i] = i && j && i < n - 1 && j < n - 1 ? (open(x0 + (i + 0.5) * step, y0 + (j + 0.5) * step) ? 1 : ROUGH) : 0;
  const block = (/** @type {Door} */ d, /** @type {number} */ r, /** @type {(c: number, near: number) => void} */ put) => {
    const [i0, j0] = at({ x: d.x - r, y: d.y - r });
    const [i1, j1] = at({ x: d.x + r, y: d.y + r });
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const near = Math.hypot(x0 + (i + 0.5) * step - d.x, y0 + (j + 0.5) * step - d.y);
      if (near < r) put(j * n + i, near);
    }
  };
  for (const d of doors) block(d, d.room + size * 1.6, (c) => cost[c] && (cost[c] = Math.max(cost[c], TIGHT)));
  for (const d of doors) block(d, d.room * 0.92, (c) => (cost[c] = 0));

  const street = new Uint8Array(n * n);
  block({ ...middle, room: 0, turn: 0 }, square * 0.92, (c) => ((street[c] = 1), (cost[c] ||= 1)));

  const best = new Float64Array(n * n);
  const from = new Int32Array(n * n);
  /** @type {Street[]} */
  const out = [];
  // What many go to first, and then from the middle outwards: whoever comes later joins what is there.
  const order = [...doors].sort((a, b) => Number(!!b.main) - Number(!!a.main) || Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y) || a.x - b.x || a.y - b.y);
  for (const d of order) {
    const reach = d.room + step * 1.5;
    const door = { x: d.x + Math.cos(d.turn) * reach, y: d.y + Math.sin(d.turn) * reach };
    const [i, j] = at(door);
    const path = seek(j * n + i, n, cost, street, best, from);
    if (!path) continue;
    for (const c of path) street[c] = 1;
    const line = ease([{ x: d.x + Math.cos(d.turn) * d.room * 0.7, y: d.y + Math.sin(d.turn) * d.room * 0.7 }, ...path.map(point)], step, (p) => {
      const [a, b] = at(p);
      return cost[b * n + a] > 0 && cost[b * n + a] < ROUGH;
    });
    // On to the middle of the square, or one would see where it stops.
    const end = line[line.length - 1];
    const off = Math.hypot(end.x - middle.x, end.y - middle.y);
    if (off < square * 1.1 && off > 0) line.push({ x: middle.x + ((end.x - middle.x) / off) * square * 0.6, y: middle.y + ((end.y - middle.y) / off) * square * 0.6 });
    out.push({ line, main: !!d.main });
  }
  return out;
}

const NEXT = Object.freeze([[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]]);

/** The cheapest way from a square to any street, both ends included, or null. @param {number} start @param {number} n @param {Float32Array} cost @param {Uint8Array} street @param {Float64Array} best @param {Int32Array} from */
function seek(start, n, cost, street, best, from) {
  best.fill(Infinity);
  best[start] = 0;
  from[start] = -1;
  /** A heap of squares, the cheapest on top. @type {number[]} */
  const heap = [start];
  /** @type {number[]} */
  const worth = [0];
  while (heap.length) {
    const c = heap[0];
    const w = worth[0];
    const [lastC, lastW] = [heap.pop() ?? 0, worth.pop() ?? 0];
    if (heap.length) sink(heap, worth, lastC, lastW);
    if (w > best[c]) continue;
    if (street[c]) {
      const path = [c];
      for (let q = from[c]; q >= 0; q = from[q]) path.push(q);
      return path.reverse();
    }
    for (const [dx, dy, far] of NEXT) {
      const q = c + dx + dy * n;
      if (!cost[q]) continue;
      // No cutting across the corner of a house.
      if (dx && dy && (!cost[c + dx] || !cost[c + dy * n])) continue;
      const v = w + far * cost[q];
      if (v >= best[q]) continue;
      best[q] = v;
      from[q] = c;
      rise(heap, worth, q, v);
    }
  }
  return null;
}

/** @param {number[]} heap @param {number[]} worth @param {number} c @param {number} w */
function rise(heap, worth, c, w) {
  let k = heap.length;
  while (k) {
    const up = (k - 1) >> 1;
    if (worth[up] <= w) break;
    heap[k] = heap[up];
    worth[k] = worth[up];
    k = up;
  }
  heap[k] = c;
  worth[k] = w;
}
/** Put one in at the top and let it find its place. @param {number[]} heap @param {number[]} worth @param {number} c @param {number} w */
function sink(heap, worth, c, w) {
  let k = 0;
  for (;;) {
    let q = k * 2 + 1;
    if (q >= heap.length) break;
    if (q + 1 < heap.length && worth[q + 1] < worth[q]) q++;
    if (worth[q] >= w) break;
    heap[k] = heap[q];
    worth[k] = worth[q];
    k = q;
  }
  heap[k] = c;
  worth[k] = w;
}

/** Straighten a way that goes by squares, as far as nothing stands on it, and round its corners. @param {Point[]} way @param {number} step @param {(p: Point) => boolean} free */
function ease(way, step, free) {
  const clear = (/** @type {Point} */ a, /** @type {Point} */ b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (step * 0.6));
    for (let k = 1; k < n; k++) if (!free({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })) return false;
    return true;
  };
  // Never far at a time: a street bends with what it passes, and is no ruled line.
  const line = [way[0]];
  // The first step leads out of the door, whatever stands there.
  for (let k = Math.min(1, way.length - 1); k < way.length; ) {
    line.push(way[k]);
    if (k === way.length - 1) break;
    let to = k + 1;
    for (let q = Math.min(way.length - 1, k + 9); q > k + 1; q--) if (clear(way[k], way[q])) {
      to = q;
      break;
    }
    k = to;
  }
  let out = line;
  for (let pass = 0; pass < 2 && out.length > 2; pass++) {
    const next = [out[0]];
    for (let k = 0; k < out.length - 1; k++) {
      const [a, b] = [out[k], out[k + 1]];
      if (k) next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      if (k < out.length - 2) next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

/** Every so far along a line: where, which way it runs, and how far along. @param {readonly Point[]} line @param {number} every @param {number} [first] @returns {{ x: number, y: number, way: number, along: number }[]} */
export function alongLine(line, every, first = every / 2) {
  const out = [];
  let [next, gone] = [first, 0];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    while (next <= gone + long && long > 0) {
      const u = (next - gone) / long;
      out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, way: Math.atan2(b.y - a.y, b.x - a.x), along: next });
      next += every;
    }
    gone += long;
  }
  return out;
}

/** How far a place is from a line. @param {readonly Point[]} line @param {number} x @param {number} y */
export function offLine(line, x, y) {
  let least = Infinity;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x - a.x - dx * u, y - a.y - dy * u));
  }
  return least;
}

/** How wide a street is to either side in an age, in heights of a person. @param {number} age @param {boolean} main */
export const halfWide = (age, main) => [1.05, 1.15, 1.35, 1.5, 1.75, 1.95][age] * (main ? 1.25 : 1);
/** What it is laid with: 0 trodden earth, 1 cobbles, 2 dressed setts, 3 the flags of a square, 4 a road between pavements. In this order what meets lies next to one another, for the map they are drawn from runs from one into the next. */
export const layOf = (/** @type {number} */ age, square = false) => (age < 2 ? 0 : age === 2 ? 1 : square ? 3 : age === 3 ? 2 : 4);

/** What the ground round a building's walls is laid with, as in `layOf`, and how far past its plot that reaches, heights of a person: earth in a camp, then paving that comes to meet the street. */
export const yardOf = (/** @type {number} */ age) => ({ lay: [0, 0, 1, 2, 3, 3][age], out: [0, 0, 0.1, 0.25, 0.55, 0.8][age] });
