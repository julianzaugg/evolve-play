// @ts-check
// Homology: the first creature body read from a Cell-stage organism's genome, with no random draws.
// Every structure the organism had becomes the simplest structure of its kind: its spine profile becomes
// the trunk, its eyes eyespots or cup eyes where the eye placement put them, its swimmers a fin fold at
// the tail (and a pair of folds behind the head if they sat forward), its cilia the webbing of those
// folds, its spines a spike row in their band, its darts a stinging feeler, its toxin venom, its diet the
// mouth (a hunter has a hinged jaw), its pseudopods the gape, its wall plating and its colour the paint.
// Nothing starts above rung 1 of any ladder: everything higher is earned.

import { G, hasParts } from "../genome.js";
import { spineProfile } from "../phenotype.js";
import { A, STATIONS, bodyFromGenes, canonicalise, clamp01, createAnatomy, mouthsFromGenes, setSlot, spineFromLegacy } from "./genes.js";

/** @typedef {import("./genes.js").AnatomyGenes} AnatomyGenes */

/** @param {number} a @param {number} b @param {number} t */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The anatomy genes a Cell-stage genome grows into.
 * @param {ArrayLike<number>} genome
 * @returns {AnatomyGenes}
 */
export function anatomyFromGenome(genome) {
  const a = createAnatomy();
  const g = (/** @type {string} */ k) => genome[G[k]];

  // Header.
  a[A.header.size] = lerp(0.12, 0.4, g("size"));
  const profile = spineProfile(genome, 1);
  a[A.legacyBody.vertebrae] = clamp01((profile.spineRadii.length - 5) / 12);
  a[A.legacyBody.length] = lerp(0.3, 0.8, g("elongation"));
  a[A.header.muscle] = lerp(0.3, 0.6, g("flagella"));
  a[A.header.stiffness] = lerp(0.25, 0.6, g("membrane"));
  a[A.header.respiration] = lerp(0, 0.4, g("landAdapt"));
  a[A.header.bladder] = 0.1;
  a[A.header.venom] = g("toxin") >= 0.2 ? lerp(0.3, 0.8, g("toxin")) : 0.05;

  // The trunk: the spine profile resampled into the stations, as girth relative to its widest.
  const radii = profile.spineRadii;
  const widest = Math.max(...radii);
  for (let i = 0; i < STATIONS; i++) {
    const s = (i / (STATIONS - 1)) * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(s));
    const r = lerp(radii[k], radii[k + 1], s - k) / widest;
    // Inverse of the girth mapping in build.js (0.08 + 1.82 * gene times the body radius), so a profile
    // peak of 1 is a girth of about 0.5.
    a[A.legacySpine.girth(i)] = clamp01((r * 0.95 - 0.08) / 1.82);
    a[A.legacySpine.depth(i)] = 0.5;
    a[A.legacySpine.lift(i)] = 0.5;
  }
  // The nose closes to a point the head fills.
  a[A.legacySpine.girth(0)] = Math.min(a[A.legacySpine.girth(0)], 0.3);
  // The body's shape in real values, from what was written in the unit interval above.
  bodyFromGenes(a);

  // Head and mouth: a hunter's mouth is a hinged jaw; a grazer's is jawless, a filter if it fanned food in.
  const hunter = g("diet") > 0.5;
  a[A.head.width] = lerp(0.3, 0.7, g("headSize"));
  a[A.head.depth] = lerp(0.35, 0.65, g("headSize"));
  // Its one mouth, on the face (mouth slot 0, unseated).
  const m = A.mouth(0);
  a[m.snout] = hunter ? 0.45 : 0.3;
  a[m.gape] = clamp01(lerp(0.25, 0.6, g("headSize")) + 0.3 * g("pseudopods"));
  a[m.jaw] = hunter ? lerp(0.4, 0.6, g("diet")) : 0.12;
  a[m.teeth] = hunter ? 0.25 : 0.1;
  a[m.beak] = 0.05;
  a[m.filter] = !hunter && g("cilia") > 0.45 ? 0.6 : 0.2;
  a[m.mouthAt] = 0.5;
  a[A.head.crest] = 0.1;
  a[A.head.cheek] = 0.2;
  a[m.jawMuscle] = hunter ? lerp(0.3, 0.6, g("diet")) : 0.2;

  // Swimmers: a fin fold at the tail; if they sat forward, a pair of folds behind the head as well.
  const swimmers = hasParts(/** @type {any} */ (genome), "flagella");
  const swimAt = 1 - g("flagellaAt");
  let app = 0;
  if (swimmers || g("cilia") > 0.3) {
    setSlot(a, "app", app++, {
      present: 1,
      at: 1,
      around: 0,
      sweep: 1,
      elevation: 0.5,
      length: lerp(0.2, 0.45, g("flagella")),
      girth: 0.2,
      taper: 0.55,
      joints: 0,
      bend: 0.5,
      skeleton: 0.08,
      webbing: lerp(0.5, 0.95, g("cilia")),
      rays: 0.15,
      spread: lerp(0.5, 0.8, g("flagella")),
      keratin: 0,
      pad: 0,
    });
  }
  if (swimmers && swimAt < 0.6) {
    setSlot(a, "app", app++, {
      present: 1,
      at: lerp(0.18, 0.4, swimAt / 0.6),
      around: 0.55,
      sweep: 0.6,
      elevation: 0.45,
      length: lerp(0.15, 0.3, g("flagella")),
      girth: 0.15,
      taper: 0.6,
      joints: 0,
      bend: 0.5,
      skeleton: 0.08,
      webbing: lerp(0.5, 0.95, g("cilia")),
      rays: 0.1,
      spread: 0.5,
      keratin: 0,
      pad: 0,
    });
  }

  // Eyes: eyespots, or cup eyes with keen senses, from beside the mouth back along the flanks.
  if (hasParts(/** @type {any} */ (genome), "eyes")) {
    const eyeAt = g("eyeSpread") * 0.5;
    setSlot(a, "eye", 0, {
      present: 1,
      at: clamp01(lerp(0.05, 0.6, eyeAt)),
      around: lerp(0.28, 0.45, g("eyeSpread")),
      size: lerp(0.25, 0.6, g("senses")),
      grade: g("senses") >= 0.5 ? 0.37 : 0.12,
      bulge: 0.3,
    });
  }

  // Darts: a stinging feeler beside the mouth.
  if (g("extrusomes") >= 0.2) {
    setSlot(a, "feeler", 0, { present: 1, at: 0.05, around: 0.6, length: lerp(0.3, 0.6, g("extrusomes")), girth: 0.3, sting: 0.75 });
  }

  // Spines: a spike row in their band.
  if (hasParts(/** @type {any} */ (genome), "spines")) {
    const centre = g("spineAt");
    setSlot(a, "detail", 0, {
      present: 1,
      kind: 0.37,
      at: clamp01(centre),
      around: 0.3,
      length: lerp(0.25, 0.6, g("spines")),
      size: 0.35,
      count: lerp(0.2, 0.7, g("spines")),
      span: lerp(0.1, 0.9, g("spineSpread")),
      sweep: 0.6,
    });
  }

  // Paint: the look genes, and the wall as plating.
  const P = A.paint;
  a[P.baseHue] = g("hue");
  a[P.baseSat] = g("saturation");
  a[P.baseLight] = g("lightness");
  a[P.coatHue] = g("patternHue");
  a[P.coatSat] = clamp01(g("saturation") + 0.1);
  a[P.coatLight] = clamp01(1 - g("lightness"));
  a[P.coatPattern] = g("pattern");
  a[P.coatScale] = g("patternScale");
  a[P.coatAmount] = g("pattern") < 0.34 ? 0.15 : 0.7;
  a[P.coatWarp] = 0.4;
  a[P.detailHue] = (g("hue") + 0.5) % 1;
  a[P.detailSat] = 0.4;
  a[P.detailLight] = 0.6;
  a[P.detailPattern] = 0.5;
  a[P.detailScale] = 0.5;
  a[P.detailAmount] = 0.2;
  a[P.countershade] = 0.6;
  a[P.bellyLight] = 0.6;
  a[P.finTint] = 0.5;
  a[P.sheen] = 0.4;
  a[P.scaleSize] = 0.4;
  a[P.scaleRelief] = 0.1;
  a[P.wetness] = 0.8;
  a[P.plating] = lerp(0, 0.5, g("membrane"));
  // A pigment the cells carried colours the skin a little: green for chloroplasts, orange for carotenoid.
  if (g("chlorophyll") >= 0.3) a[P.detailHue] = 0.3;
  else if (g("carotenoid") >= 0.3) a[P.detailHue] = 0.07;
  // The founder's mouth takes the shape its genes gave (its handles, layout 8).
  mouthsFromGenes(a);
  // The body, written the old way above, becomes its chain of vertebrae (and every part's place moves onto it).
  spineFromLegacy(a);
  return canonicalise(a);
}
