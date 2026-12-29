// @ts-check
// What one people remembers of another: a short list of deeds, each with a worth that fades at its own pace.
// The relation between them is nothing but the sum, so it can always be told why it is what it is. Deeds of
// one kind share a line with a ceiling: ten small kindnesses are not ten friendships. Pure plain data.

/**
 * @typedef {object} DeedKind
 * @property {number} worth to somebody of a middling manner, -100..100
 * @property {number} most ceiling of the line, either side of nothing
 * @property {number} half seconds until half of it is forgotten
 * @property {number} [grows] seconds it takes to grow to its worth, of a thing that lasts
 * @property {number} [every] seconds before the same kind counts again: a held beam is one attack, not thirty a second
 */

/** @satisfies {Readonly<Record<string, DeedKind>>} */
export const DEEDS = Object.freeze({
  /** The first greeting: how it went is remembered for good. */
  met: { worth: 10, most: 16, half: Infinity },
  /** Living things given; what each is worth to them comes with it (`by`). */
  gift: { worth: 1, most: 25, half: 300 },
  /** A fair swap; what was paid over the odds comes with it (`by`). */
  dealt: { worth: 2, most: 12, half: 600 },
  /** A threat they did not heed. */
  warned: { worth: -6, most: 18, half: 600 },
  /** Life the player brought has taken hold on a world of theirs. */
  brought: { worth: 20, most: 40, half: 1800 },
  /** Their world was made kinder by a level, or harsher: always worth less than the harm, whatever their manner, so spoiling a climate to mend it never pays. */
  improved: { worth: 6, most: 18, half: 1800 },
  spoiled: { worth: -18, most: 50, half: 1800 },
  /** Animals lifted from a world of theirs, if anybody saw. */
  animals: { worth: -4, most: 30, half: 600 },
  /** Living things on a world of theirs killed by a bomb. */
  scorched: { worth: -8, most: 40, half: 1200, every: 2 },
  /** A colony founded near one of their worlds. */
  close: { worth: -8, most: 30, half: 1200 },
  attacked: { worth: -65, most: 100, half: 1800, every: 8 },
  took: { worth: -40, most: 80, half: 3600 },
  burnt: { worth: -100, most: 100, half: 7200 },
  /** A city of somebody else's burnt. */
  burntOther: { worth: -12, most: 40, half: 1800 },
  /** Freighters fly between the two, and a pact is kept: both grow while they last (`sustain`), and fade after. */
  route: { worth: 15, most: 20, half: 900, grows: 600 },
  pact: { worth: 15, most: 20, half: 900, grows: 900 },
  /** What they had asked for was brought to them; or promised, and never came. */
  helped: { worth: 10, most: 24, half: 1800 },
  letdown: { worth: -12, most: 30, half: 1200 },
  /** Whoever did it trades with a people they are at war with: it weighs for as long as that lasts, and is soon forgotten after. */
  enemy: { worth: -10, most: 10, half: 120 },
  /** A pact ended openly; a word broken to them, and to somebody else. */
  ended: { worth: -5, most: 15, half: 600 },
  broke: { worth: -50, most: 100, half: 3600 },
  brokeOther: { worth: -20, most: 60, half: 1800 },
});

/** What tribes of one people do to each other (tribal-dealings.js), beside gifts and swaps: not known in space.
 * @satisfies {Readonly<Record<string, DeedKind>>} */
export const TRIBE_DEEDS = Object.freeze({
  /** Grown up at one hearth; a feast shared; goods handed over under a threat; a raid
   *  on them, and on somebody else; one of theirs killed; works put up at their very door, for as long as they stand. */
  kin: { worth: 18, most: 30, half: 3600 },
  feasted: { worth: 14, most: 36, half: 1500 },
  tribute: { worth: -26, most: 50, half: 1500 },
  raided: { worth: -42, most: 90, half: 1500, every: 60 },
  raidedOther: { worth: -9, most: 27, half: 1200, every: 60 },
  /** Carriers of theirs waylaid. */
  robbed: { worth: -24, most: 60, half: 1200, every: 40 },
  tookLand: { worth: -34, most: 80, half: 2400 },
  slain: { worth: -9, most: 45, half: 1800 },
  crowded: { worth: -14, most: 14, half: 300 },
});

/** @type {Readonly<Record<string, DeedKind>>} */
const ALL = Object.freeze({ ...DEEDS, ...TRIBE_DEEDS });

/** @typedef {keyof typeof DEEDS} DeedKey */
/** @typedef {keyof typeof TRIBE_DEEDS} TribeDeedKey */

/**
 * @typedef {object} Deed
 * @property {DeedKey} kind the tribes' own among them
 * @property {number} worth what is left of it, for or against
 * @property {number} count how often it was done
 * @property {number} at when last, seconds
 * @property {string} text the latest of them in words, to the one who did it: "You burnt Teshoa"
 * @property {boolean} [lasts] whether it still goes on, and so is not forgotten
 */

/** Less than this and it is forgotten. */
const GONE = 0.5;

/**
 * Remember a deed.
 * @param {Deed[]} deeds changed in place
 * @param {DeedKey | TribeDeedKey} kind
 * @param {number} scale how much this people minds it: see `minds` in manner.js. Below nothing turns it round
 * @param {string} text
 * @param {number} time seconds
 * @returns {{ change: number, fresh: boolean } | null} what it moved, and whether the line is new; null if it did not count
 */
export function remember(deeds, kind, scale, text, time) {
  /** @type {DeedKind} */
  const k = ALL[kind];
  const had = deeds.find((d) => d.kind === kind);
  if (had && time - had.at < (k.every ?? 0)) return null;
  const was = had?.worth ?? 0;
  const worth = Math.max(-k.most, Math.min(k.most, was + k.worth * scale));
  // Too slight to be remembered at all.
  if (!had && Math.abs(worth) < GONE) return null;
  if (had) Object.assign(had, { worth, count: had.count + 1, at: time, text });
  else deeds.push({ kind: /** @type {DeedKey} */ (kind), worth, count: 1, at: time, text });
  return { change: worth - was, fresh: !had };
}

/**
 * Something good goes on, and is thought better of the longer it does.
 * @param {Deed[]} deeds changed in place
 * @param {DeedKey | TribeDeedKey} kind one that `grows`
 * @param {number} scale how much this people minds it
 * @param {string} text
 * @param {number} dt seconds
 * @param {number} time seconds
 */
export function sustain(deeds, kind, scale, text, dt, time) {
  /** @type {DeedKind} */
  const k = ALL[kind];
  const full = Math.min(k.most, k.worth * scale);
  let d = deeds.find((o) => o.kind === kind);
  if (!d) deeds.push((d = { kind: /** @type {DeedKey} */ (kind), worth: 1, count: 1, at: time, text }));
  d.worth = Math.max(d.worth, Math.min(full, d.worth + (full * dt) / (k.grows ?? 1)));
  Object.assign(d, { at: time, text, lasts: true });
}

/** What was done still goes on: it stands as it is until it ends. @param {Deed[]} deeds @param {DeedKey | TribeDeedKey} kind */
export function lasting(deeds, kind) {
  const d = deeds.find((o) => o.kind === kind);
  if (d) d.lasts = true;
}

/** What went on is over: from now it fades. @param {Deed[]} deeds @param {DeedKey | TribeDeedKey} kind @param {string} text */
export function lapse(deeds, kind, text) {
  const d = deeds.find((o) => o.kind === kind);
  if (d?.lasts) Object.assign(d, { lasts: false, text });
}

/** Let what is held against somebody weigh less, all of it alike, until the relation is no worse than this. @param {Deed[]} deeds changed in place @param {number} relation */
export function forgive(deeds, relation) {
  let good = 0;
  let bad = 0;
  for (const d of deeds) d.worth > 0 ? (good += d.worth) : (bad += d.worth);
  if (good + bad >= relation) return;
  const k = Math.max(0, (relation - good) / bad);
  for (const d of deeds) if (d.worth < 0) d.worth *= k;
}

/**
 * Time passes, and what was done is slowly forgotten.
 * @param {Deed[]} deeds changed in place
 * @param {number} dt seconds
 * @param {number} memory how long this people remembers, 1 a middling one
 */
export function forget(deeds, dt, memory) {
  for (let i = deeds.length - 1; i >= 0; i--) {
    const d = deeds[i];
    if (d.lasts) continue;
    d.worth *= Math.pow(0.5, dt / (ALL[d.kind].half * memory));
    if (Math.abs(d.worth) < GONE) deeds.splice(i, 1);
  }
}

/** What a deed counts for, in whole points as it is shown. @param {Deed} d */
export const pointsOf = (d) => Math.round(d.worth);

/** How they stand to the one who did these, -100..100: exactly the sum of what is shown. @param {readonly Deed[]} deeds */
export function relationOf(deeds) {
  let sum = 0;
  for (const d of deeds) sum += pointsOf(d);
  return Math.max(-100, Math.min(100, sum));
}

/** Relation at which a people goes to war. */
export const WAR_AT = -40;

/** @typedef {"hostile" | "cross" | "neutral" | "friendly" | "close"} Mood */

/** @param {number} relation @returns {Mood} */
export function moodOf(relation) {
  if (relation <= WAR_AT) return "hostile";
  if (relation <= -10) return "cross";
  if (relation < 10) return "neutral";
  return relation < 45 ? "friendly" : "close";
}
