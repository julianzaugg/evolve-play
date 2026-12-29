// @ts-check
// A delay measured in gait cycles, not seconds: a signal written against the stride's clock and read back a share of
// a cycle earlier. It is how each of the body's motions trails the feet that drive it by its own phase (Spore's
// per-axis phase offsets, `GaitLag` in gait-styles.js), at whatever cadence the body walks.
//
// While the clock stands still (a body standing) the delay holds no history to trail, so it reads the latest value:
// a motion never lags behind a body that has stopped. Render-side, allocation-free after construction.

export class PhaseDelay {
  /** @param {number} [capacity] how many samples are kept: enough for the longest lag at the slowest cadence */
  constructor(capacity = 256) {
    this.at = new Float64Array(capacity);
    this.value = new Float64Array(capacity);
    /** Samples held. */
    this.count = 0;
    /** Index of the newest sample. */
    this.head = -1;
  }

  reset() {
    this.count = 0;
    this.head = -1;
  }

  /**
   * Write a sample at a clock reading. A clock that has not moved since the last sample overwrites it.
   * @param {number} clock in cycles, never decreasing
   * @param {number} value
   */
  push(clock, value) {
    const n = this.at.length;
    if (this.count && clock <= this.at[this.head] + 1e-9) {
      this.value[this.head] = value;
      return;
    }
    this.head = (this.head + 1) % n;
    this.at[this.head] = clock;
    this.value[this.head] = value;
    this.count = Math.min(this.count + 1, n);
  }

  /**
   * The signal as it was `lag` cycles before the newest sample, interpolated between samples; the oldest kept if
   * the history is shorter than the lag.
   * @param {number} lag cycles, 0 or more
   */
  read(lag) {
    if (!this.count) return 0;
    const n = this.at.length;
    const want = this.at[this.head] - lag;
    let i = this.head;
    for (let k = 1; k < this.count; k++) {
      const j = (i - 1 + n) % n;
      if (this.at[j] <= want) {
        const span = this.at[i] - this.at[j];
        const t = span > 1e-12 ? (want - this.at[j]) / span : 1;
        return this.value[j] + (this.value[i] - this.value[j]) * t;
      }
      i = j;
    }
    return this.value[i];
  }
}
