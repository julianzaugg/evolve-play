// @ts-check
// Actions: what the stage asks a creature to do, each a weighted choice of clips (Spore's choice lists). The clips that
// bind to the creature are the candidates; one is picked by weight with the player's own seeded generator. Every action
// but the always-on layers ends with the nod, so no action ever plays nothing.

import * as C from "./clips/basic.js";
import * as F from "./clips/feeling.js";
import * as T from "./clips/together.js";
import * as W from "./clips/work.js";

/** @typedef {import("./clip.js").Clip} Clip */

/**
 * @typedef {object} Action
 * @property {0 | 1 | 2} layer 0 idle (under everything), 1 a mood or attention layer, 2 a one-shot action
 * @property {boolean} [whole] it takes the whole body: what goes on under it is laid aside for as long
 * @property {{ clip: Readonly<Clip>, weight: number }[]} choices
 */

/** Something done once, over whatever it is about. @param {...Readonly<Clip>} clips @returns {Action} */
const once = (...clips) => ({ layer: 2, whole: true, choices: clips.map((clip) => ({ clip, weight: 1 })) });
/** Something it goes on with until it is told to stop. @param {...Readonly<Clip>} clips @returns {Action} */
const goes = (...clips) => ({ layer: 1, choices: clips.map((clip) => ({ clip, weight: 1 })) });

/** @type {Readonly<Record<string, Action>>} */
export const ACTIONS = Object.freeze({
  breathe: { layer: 0, choices: [{ clip: C.IDLE_BREATHE, weight: 1 }] },
  idle: { layer: 1, choices: [{ clip: C.IDLE_LOOK_AROUND, weight: 2 }, { clip: C.IDLE_SHIFT, weight: 1 }] },
  look: { layer: 1, choices: [{ clip: C.LOOK, weight: 1 }] },
  rest: { layer: 1, choices: [{ clip: C.REST, weight: 1 }] },
  bite: { layer: 2, choices: [{ clip: C.BITE, weight: 1 }, { clip: C.NOD, weight: 0 }] },
  eat: { layer: 2, choices: [{ clip: C.EAT_GROUND, weight: 1 }, { clip: C.NOD, weight: 0 }] },
  call: { layer: 2, choices: [{ clip: C.CALL, weight: 1 }, { clip: C.NOD, weight: 0 }] },
  flinch: { layer: 2, choices: [{ clip: C.FLINCH, weight: 1 }] },
  display: { layer: 2, choices: [{ clip: C.DISPLAY, weight: 1 }, { clip: C.NOD, weight: 0 }] },
  nod: { layer: 2, choices: [{ clip: C.NOD, weight: 1 }] },
  // Feelings: as they come over it, and how it goes about while they last.
  cheer: once(F.CHEER),
  laugh: once(F.LAUGH),
  proud: once(F.PROUD),
  wonder: once(F.WONDER),
  startle: once(F.STARTLE),
  rage: once(F.RAGE),
  greet: once(F.GREET),
  bow: once(F.BOW),
  hug: once(F.HUG),
  shrug: once(F.SHRUG),
  heed: once(F.HEED),
  yawn: once(F.YAWN),
  grieve: goes(F.GRIEVE),
  cower: goes(F.COWER),
  shiver: goes(F.SHIVER),
  hunger: goes(F.HUNGER),
  limp: goes(F.LIMP),
  smell: goes(F.SMELL),
  // Work.
  chop: goes(W.CHOP),
  pound: goes(W.POUND),
  hammer: goes(W.HAMMER),
  gather: goes(W.GATHER),
  hoe: goes(W.HOE),
  sow: goes(W.SOW),
  fish: goes(W.FISH),
  craft: goes(W.CRAFT),
  haul: goes(W.HAUL),
  stalk: goes(W.STALK),
  guard: goes(W.GUARD),
  ready: goes(W.READY),
  flee: goes(W.FLEE),
  peer: goes(W.PEER),
  // At the fire.
  sit: goes(W.SIT),
  talk: once(W.TALK),
  listen: once(W.LISTEN),
  clap: goes(W.CLAP),
  dance: goes(W.DANCE, W.STAMP),
  drum: goes(W.DRUM),
  skip: goes(W.SKIP),
  play: once(W.PLAY),
  // With another, each half of a pair (exchanges.js).
  embrace: once(T.EMBRACE),
  embraced: once(T.EMBRACED),
  nuzzle: once(T.NUZZLE),
  nuzzled: once(T.NUZZLED),
  sniff: once(T.SNIFF),
  sniffed: once(T.SNIFFED),
  groom: { layer: 2, whole: true, choices: [{ clip: T.GROOM, weight: 1 }, { clip: T.NIBBLE, weight: 0 }] },
  groomed: once(T.GROOMED),
  comfort: once(T.COMFORT),
  comforted: once(T.COMFORTED),
  slap: once(T.SLAP),
  slapped: once(T.SLAPPED),
  whisper: once(T.WHISPER),
  tickled: once(T.TICKLED),
  give: once(T.GIVE),
  take: once(T.TAKE),
  twirl: once(T.TWIRL),
  twirled: once(T.TWIRLED),
  wrestle: once(T.WRESTLE),
  tumble: once(T.TUMBLE),
  pounce: once(T.POUNCE),
  rolled: once(T.ROLLED),
  loom: once(T.LOOM),
  quail: once(T.QUAIL),
  woo: goes(T.WOO),
  beg: goes(T.BEG),
  feeds: goes(T.FEEDS),
  struckBack: { layer: 2, choices: [{ clip: T.REEL_BACK, weight: 1 }] },
  struckOn: { layer: 2, choices: [{ clip: T.REEL_ON, weight: 1 }] },
  struckLeft: { layer: 2, choices: [{ clip: T.REEL_LEFT, weight: 1 }] },
  struckRight: { layer: 2, choices: [{ clip: T.REEL_RIGHT, weight: 1 }] },
});

/** Every clip in the library, by name (for the anim lab and the validation grid). */
export const CLIPS = Object.freeze(Object.fromEntries([C, F, W, T].flatMap((m) => Object.values(m)).map((c) => [c.name, c])));
