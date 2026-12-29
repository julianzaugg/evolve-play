// @ts-check
// Sounds of a building site: wood on wood, a saw's breath, a brush. The same calls as the yard's.

import { noiseBurst, tone } from "./voices.js";
import { YardSounds } from "./yard-sounds.js";

export class SiteSounds extends YardSounds {
  /** @param {number} heavy 0..1 */
  lift(heavy) {
    if (!this.ready) return;
    tone(this.engine, 0.13, 0, "sine", 300 - 120 * heavy, 380 - 140 * heavy, 0.08, 0.1);
    noiseBurst(this.engine, 0.05, 0, "bandpass", 1400, 0.05, 0.1);
  }

  /** Set down: a knock with nothing ringing after it. @param {number} heavy 0..1 */
  set(heavy) {
    if (!this.ready) return;
    const hz = 260 - 150 * heavy;
    tone(this.engine, 0.24, 0, "sine", hz * 1.6, hz, 0.07, 0.15);
    tone(this.engine, 0.1, 0, "triangle", hz * 3.1, hz * 2.6, 0.035, 0.1);
    noiseBurst(this.engine, 0.14, 0, "bandpass", 900 - 400 * heavy, 0.045, 0.12);
  }

  away() {
    if (!this.ready) return;
    noiseBurst(this.engine, 0.12, 0, "lowpass", 900, 0.2, 0.2);
    tone(this.engine, 0.08, 0, "sine", 240, 110, 0.14, 0.2);
  }

  /** The house is up. */
  launch() {
    if (!this.ready) return;
    for (const [k, hz] of [262, 330, 392, 523].entries()) {
      tone(this.engine, 0.09, 0, "triangle", hz, hz, 0.35, 0.4, 0.09 * k);
      noiseBurst(this.engine, 0.06, 0, "bandpass", 1100, 0.03, 0.2, 0.09 * k);
    }
  }
}
