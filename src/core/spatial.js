// @ts-check
// Uniform spatial grid over a toroidal (wrap-around) arena, rebuilt each tick with a counting sort.
// Gives "everything within r of (x, y)" queries in roughly constant time per neighbour.

/**
 * Shortest signed offset on a wrapped axis.
 * @param {number} d raw difference
 * @param {number} size axis length
 */
export function wrapDelta(d, size) {
  if (d > size / 2) return d - size;
  if (d < -size / 2) return d + size;
  return d;
}

/**
 * @param {number} v
 * @param {number} size
 */
export function wrapCoord(v, size) {
  return ((v % size) + size) % size;
}

export class SpatialGrid {
  /**
   * @param {number} width arena width (wraps)
   * @param {number} height arena height (wraps)
   * @param {number} cellSize target cell edge; actual cells divide the arena exactly
   * @param {number} capacity maximum number of items
   */
  constructor(width, height, cellSize, capacity) {
    this.width = width;
    this.height = height;
    this.cols = Math.max(1, Math.floor(width / cellSize));
    this.rows = Math.max(1, Math.floor(height / cellSize));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    this.cellStart = new Int32Array(this.cols * this.rows + 1);
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
    /** Per-cell insertion cursor, reused across builds. */
    this.cursor = new Int32Array(this.cols * this.rows);
    this.count = 0;
  }

  /**
   * Rebuild from a list of item indices.
   * @param {Int32Array} ids item indices
   * @param {number} count how many of `ids` to use
   * @param {Float64Array} xs positions indexed by item
   * @param {Float64Array} ys
   */
  build(ids, count, xs, ys) {
    const { cols, rows, cellStart, items, cellOf } = this;
    cellStart.fill(0);
    for (let k = 0; k < count; k++) {
      const i = ids[k];
      const cx = Math.min(cols - 1, Math.floor(xs[i] / this.cellW));
      const cy = Math.min(rows - 1, Math.floor(ys[i] / this.cellH));
      const c = cy * cols + cx;
      cellOf[k] = c;
      cellStart[c + 1]++;
    }
    for (let c = 0; c < cols * rows; c++) cellStart[c + 1] += cellStart[c];
    const cursor = this.cursor;
    cursor.set(cellStart.subarray(0, cols * rows));
    for (let k = 0; k < count; k++) items[cursor[cellOf[k]]++] = ids[k];
    this.count = count;
  }

  /**
   * Collect items within radius r of (x, y) into scratch arrays, with wrapped offsets from the query
   * point. Allocation-free, so it is safe to call for every agent every tick.
   * @param {number} x
   * @param {number} y
   * @param {number} r
   * @param {Float64Array} xs
   * @param {Float64Array} ys
   * @param {Neighbours} out
   * @returns {number} number of items found (capped at the scratch capacity)
   */
  gather(x, y, r, xs, ys, out) {
    const { cols, rows, cellStart, items, width, height } = this;
    const r2 = r * r;
    const cap = out.index.length;
    let n = 0;
    const c0 = Math.floor((x - r) / this.cellW);
    let c1 = Math.floor((x + r) / this.cellW);
    const r0 = Math.floor((y - r) / this.cellH);
    let r1 = Math.floor((y + r) / this.cellH);
    // Never visit a wrapped column or row twice.
    if (c1 - c0 + 1 > cols) c1 = c0 + cols - 1;
    if (r1 - r0 + 1 > rows) r1 = r0 + rows - 1;
    for (let cy = r0; cy <= r1; cy++) {
      const row = ((cy % rows) + rows) % rows;
      for (let cx = c0; cx <= c1; cx++) {
        const c = row * cols + (((cx % cols) + cols) % cols);
        for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
          const i = items[k];
          const dx = wrapDelta(xs[i] - x, width);
          const dy = wrapDelta(ys[i] - y, height);
          const d2 = dx * dx + dy * dy;
          if (d2 > r2 || n >= cap) continue;
          out.index[n] = i;
          out.dx[n] = dx;
          out.dy[n] = dy;
          out.d2[n] = d2;
          n++;
        }
      }
    }
    return n;
  }
}

/** Scratch buffers for `SpatialGrid.gather`. */
export class Neighbours {
  /** @param {number} capacity */
  constructor(capacity) {
    this.index = new Int32Array(capacity);
    this.dx = new Float64Array(capacity);
    this.dy = new Float64Array(capacity);
    this.d2 = new Float64Array(capacity);
  }
}
