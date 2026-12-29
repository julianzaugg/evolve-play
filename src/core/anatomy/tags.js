// @ts-check
// Capability tags, after Hecker et al. 2008 (Spore's animation paper): a part says what it can do (mouth,
// eye, fin, foot, grasper, caudal, soft) and where it is (front, back, left, right, midline), and the rig,
// the stats and later gameplay query tags, never slot indices. Tags are read from the continuous axes,
// so a part midway up the fin-to-leg ladder can be both a fin and a foot.

/** @typedef {import("./build.js").Anatomy} Anatomy */
/** @typedef {import("./build.js").Part} Part */

/** @param {number} e0 @param {number} e1 @param {number} x */
export const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The least `around` (0 the back, 1 the belly) at which a jointed limb is a foot: a leg set higher on the flank hangs through
 * the body, so it is no foot and draws as the old procedural limb. The editor keeps legs and arms below it.
 */
export const FOOT_AROUND = 0.35;

/** Segments of an appendage from its `joints` gene (1 to 4; a walking leg needs at least 2). */
export const segmentsOf = (/** @type {number} */ joints) => 1 + Math.round(joints * 3);

/**
 * Tags for an appendage from its axes.
 * @param {Record<string, number>} g the slot's genes
 * @param {number} side -1 right, 0 midline, 1 left
 * @returns {string[]}
 */
export function appendageTags(g, side) {
  const tags = ["appendage"];
  if (g.webbing >= 0.3) tags.push("fin");
  if (g.skeleton < 0.2 && g.webbing >= 0.3) tags.push("soft");
  // Neither bone nor web: a tentacle, a soft chain that sways and curls.
  if (g.webbing < 0.2 && g.skeleton < 0.5) tags.push("tentacle", "soft");
  // Skin stretched from the limb back to the body.
  if (side !== 0 && g.membrane >= 0.12) tags.push("wing");
  const jointed = segmentsOf(g.joints) >= 2;
  // A single limb on the belly's midline (Spore's lone leg or arm) stands and grasps as a pair's do, wherever along the
  // belly it is set (right back to the rear end); only a limb on the top of the tail's tip is not a foot.
  const lone = side === 0 && (g.at < 0.9 || g.around >= 0.5);
  if ((side !== 0 || lone) && g.skeleton >= 0.55 && jointed && (g.pad >= 0.3 || g.keratin >= 0.4 || g.fuse >= 0.4) && g.around >= FOOT_AROUND) tags.push("foot");
  // A thick, long tentacle hanging from the underside carries weight like a leg (an octopus walking on its arms), unless it coils: it is a
  // foot too, and the gait treats it as a leg or, where it cannot reach the ground beside the legs, an arm.
  if (tags.includes("tentacle") && (side !== 0 || lone) && g.girth >= 0.3 && g.length >= 0.45 && g.around >= FOOT_AROUND && g.fuse < 0.5 && g.curl < 0.5) tags.push("foot");
  // A hand has many fingers spread wide; past the middle of the body, where a broad foot is as likely, more of both.
  const behind = g.at >= 0.45;
  if ((side !== 0 || lone) && g.skeleton >= 0.7 && jointed && g.rays >= (behind ? 0.9 : 0.75) && g.spread >= (behind ? 0.87 : 0.65)) tags.push("grasper");
  if (side === 0 && g.at >= 0.9 && !tags.includes("foot")) tags.push("caudal");
  if (g.keratin >= 0.5 && g.skeleton >= 0.55 && g.fuse < 0.4) tags.push("claw");
  if (g.fuse >= 0.4 && g.skeleton >= 0.55) tags.push("hoof");
  return tags;
}

/**
 * Where-tags: front or back half, and side.
 * @param {number} at
 * @param {number} side
 */
export function placeTags(at, side) {
  return [at < 0.5 ? "front" : "back", side > 0 ? "left" : side < 0 ? "right" : "midline"];
}

/**
 * @typedef {object} TagQuery
 * @property {string} [tag]
 * @property {"left" | "right" | "midline"} [side]
 * @property {string} [region] a part kind: "app", "eye", "feeler", "detail" or "mouth"
 * @property {"front" | "back"} [order] sort front to back, or back to front
 */

/**
 * Parts with a tag (and side and kind), optionally ordered along the body.
 * @param {Anatomy} anatomy
 * @param {TagQuery} q
 * @returns {Part[]}
 */
export function query(anatomy, q) {
  const out = anatomy.parts.filter(
    (p) => (!q.tag || p.tags.includes(q.tag)) && (!q.side || p.tags.includes(q.side)) && (!q.region || p.kind === q.region),
  );
  if (q.order === "front") out.sort((a, b) => a.at - b.at || b.side - a.side);
  else if (q.order === "back") out.sort((a, b) => b.at - a.at || b.side - a.side);
  return out;
}

/**
 * The limb modifier: a part's bones from its tip up to the spine bone it hangs from.
 * @param {Anatomy} anatomy
 * @param {Part} part
 * @returns {number[]} bone indices, tip first, the spine bone last
 */
export function toSpine(anatomy, part) {
  const chain = [...part.bones].reverse();
  chain.push(anatomy.spine.bones[part.segment]);
  return chain;
}

/**
 * @typedef {object} BranchPoint
 * @property {number} joint index into `anatomy.spine.joints`
 * @property {number} u along the body
 * @property {Part[]} parts the parts that hang there
 * @property {"head" | "limbs" | "tail" | "virtual"} kind
 */

/**
 * The spine joints where something hangs (the head, each appendage's root, the tail tip), front to back.
 * The pose solver puts its particles here; with `maxGap`, virtual points fill gaps longer than that many
 * joints, against overshoot between far-apart branch points.
 * @param {Anatomy} anatomy
 * @param {number} [maxGap]
 * @returns {BranchPoint[]}
 */
export function branchPoints(anatomy, maxGap = Infinity) {
  const n = anatomy.spine.joints.length;
  /** @type {Map<number, BranchPoint>} */
  const at = new Map();
  at.set(0, { joint: 0, u: anatomy.spine.u[0], parts: [], kind: "head" });
  for (const p of anatomy.parts) {
    if (p.kind !== "app") continue;
    // A part hangs from the joint at the front of its segment, unless it sits nearer the back one.
    const j = Math.min(n - 1, p.segment + (p.at > (anatomy.spine.u[p.segment] + anatomy.spine.u[p.segment + 1]) / 2 ? 1 : 0));
    const b = at.get(j) ?? { joint: j, u: anatomy.spine.u[j], parts: [], kind: /** @type {"limbs"} */ ("limbs") };
    b.parts.push(p);
    at.set(j, b);
  }
  if (!at.has(n - 1)) at.set(n - 1, { joint: n - 1, u: anatomy.spine.u[n - 1], parts: [], kind: "tail" });
  const sorted = [...at.values()].sort((a, b) => a.joint - b.joint);
  if (!Number.isFinite(maxGap)) return sorted;
  /** @type {BranchPoint[]} */
  const out = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const a = out[out.length - 1].joint;
    const b = sorted[i].joint;
    const gaps = Math.ceil((b - a) / maxGap);
    for (let k = 1; k < gaps; k++) {
      const j = Math.round(a + ((b - a) * k) / gaps);
      out.push({ joint: j, u: anatomy.spine.u[j], parts: [], kind: "virtual" });
    }
    out.push(sorted[i]);
  }
  return out;
}
