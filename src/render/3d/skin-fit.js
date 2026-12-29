// @ts-check
// One skin for all of a kind. Kin have the same parts on the same bones and differ a little in measure
// (src/core/stages/creature-species.js), so a skin meshed for one is fitted to another by moving it with the bones: each
// vertex by how the bones that hold it lie, how long they are and how thick in the other body. Takes about a millisecond,
// where meshing takes over a hundred. Pure (no three).

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/build.js").Bone} Bone */
/** @typedef {import("./mesh-job.js").SkinMesh} SkinMesh */

/** A bone's frame at rest, along it first. @param {Bone} b @returns {[number[], number[], number[], number]} its axes and its length */
function frameOf(b) {
  const d = [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]];
  const length = Math.hypot(d[0], d[1], d[2]);
  const x = length > 1e-9 ? d.map((v) => v / length) : [1, 0, 0];
  const dot = b.up[0] * x[0] + b.up[1] * x[1] + b.up[2] * x[2];
  let z = [0, 1, 2].map((k) => b.up[k] - x[k] * dot);
  let l = Math.hypot(z[0], z[1], z[2]);
  if (l < 1e-6) {
    z = Math.abs(x[2]) < 0.9 ? [-x[0] * x[2], -x[1] * x[2], 1 - x[2] * x[2]] : [1 - x[0] * x[0], -x[0] * x[1], -x[0] * x[2]];
    l = Math.hypot(z[0], z[1], z[2]);
  }
  z = z.map((v) => v / l);
  return [x, [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z, length];
}

/**
 * How unlike two bodies may be and still share a skin: how far off a bone may start, in body lengths, and how much thicker
 * or thinner it may be for its body's length (as a logarithm). After twenty generations apart kin differ by 0.003 and 0.06;
 * a daughter line with a part moved or grown, by up to 0.4 of each.
 */
const UNLIKE = Object.freeze({ place: 0.02, thick: 0.15 });

/** What a body wears that its skin is shaped to. @typedef {Anatomy & { worn?: readonly { id: string, slot?: number, limb?: string, a?: number, b?: number }[] }} WornAnatomy */

/** Whether a skin meshed for one body can be fitted to another: the same bones, parts and wear, near enough in measure. @param {WornAnatomy} a @param {WornAnatomy} b */
export function alike(a, b) {
  if (a === b) return true;
  if (a.bones.length !== b.bones.length || a.prims.length !== b.prims.length) return false;
  const [worn, others] = [a.worn ?? [], b.worn ?? []];
  if (worn.length !== others.length) return false;
  for (let i = 0; i < worn.length; i++) {
    const [w, o] = [worn[i], others[i]];
    if (w.id !== o.id || w.slot !== o.slot || w.limb !== o.limb || Math.abs((w.a ?? 0.5) - (o.a ?? 0.5)) > 0.02 || Math.abs((w.b ?? 0.5) - (o.b ?? 0.5)) > 0.02) return false;
  }
  const [o, q] = [a.bones[0].tail, b.bones[0].tail];
  for (let i = 0; i < a.bones.length; i++) {
    const [m, n] = [a.bones[i], b.bones[i]];
    if (m.name !== n.name || m.parent !== n.parent || m.part !== n.part) return false;
    const off = Math.hypot(...[0, 1, 2].map((k) => (n.head[k] - q[k]) / b.length - (m.head[k] - o[k]) / a.length));
    if (off > UNLIKE.place) return false;
    if (m.radius > 1e-9 && n.radius > 1e-9 && Math.abs(Math.log((n.radius * a.length) / (m.radius * b.length))) > UNLIKE.thick) return false;
  }
  return true;
}

/**
 * Fit a skin to a body like the one it was meshed for.
 * @param {SkinMesh} skin left as it is; what does not change with measure is shared
 * @param {Anatomy} from the body it was meshed for
 * @param {Anatomy} to one `alike`
 * @returns {SkinMesh}
 */
export function fitSkin(skin, from, to) {
  const n = from.bones.length;
  // Each bone's own map, three rows of four; and the turn and swelling normals go by.
  const maps = new Float64Array(n * 12);
  const turns = new Float64Array(n * 9);
  for (let i = 0; i < n; i++) {
    const [a, b] = [from.bones[i], to.bones[i]];
    const [ax, ay, az, al] = frameOf(a);
    const [bx, by, bz, bl] = frameOf(b);
    const thick = a.radius > 1e-9 && b.radius > 1e-9 ? b.radius / a.radius : to.length / from.length;
    const long = al > 1e-9 && bl > 1e-9 ? bl / al : thick;
    for (let r = 0; r < 3; r++) {
      let moved = b.head[r];
      for (let c = 0; c < 3; c++) {
        const m = bx[r] * long * ax[c] + by[r] * thick * ay[c] + bz[r] * thick * az[c];
        maps[i * 12 + r * 4 + c] = m;
        moved -= m * a.head[c];
        turns[i * 9 + r * 3 + c] = (bx[r] * ax[c]) / long + (by[r] * ay[c] + bz[r] * az[c]) / thick;
      }
      maps[i * 12 + r * 4 + 3] = moved;
    }
  }
  const { skinIndex, skinWeight } = skin;
  const positions = new Float32Array(skin.positions.length);
  const normals = new Float32Array(skin.normals.length);
  for (let v = 0; v < positions.length; v += 3) {
    const x = skin.positions[v];
    const y = skin.positions[v + 1];
    const z = skin.positions[v + 2];
    const nx = skin.normals[v];
    const ny = skin.normals[v + 1];
    const nz = skin.normals[v + 2];
    const w4 = (v / 3) * 4;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[w4 + k];
      if (!w) continue;
      const m = skinIndex[w4 + k] * 12;
      const t = skinIndex[w4 + k] * 9;
      for (let r = 0; r < 3; r++) {
        positions[v + r] += w * (maps[m + r * 4] * x + maps[m + r * 4 + 1] * y + maps[m + r * 4 + 2] * z + maps[m + r * 4 + 3]);
        normals[v + r] += w * (turns[t + r * 3] * nx + turns[t + r * 3 + 1] * ny + turns[t + r * 3 + 2] * nz);
      }
    }
    const l = Math.hypot(normals[v], normals[v + 1], normals[v + 2]) || 1;
    for (let r = 0; r < 3; r++) normals[v + r] /= l;
  }
  // How thick the flesh is, for the light through it, is in metres.
  const region = new Float32Array(skin.region);
  for (let v = 3; v < region.length; v += 4) region[v] *= to.length / from.length;
  return { ...skin, positions, normals, region };
}

/** The skins meshed of late, for any body like one of theirs. */
export class SharedSkins {
  /** @param {number} most kept at once: about 0.4 MB each */
  constructor(most) {
    this.most = most;
    /** The last used at the end. @type {{ anatomy: WornAnatomy, skin: SkinMesh }[]} */
    this.kept = [];
  }

  /** A skin for a body, fitted from one there is, or null if there is none like it. @param {WornAnatomy} anatomy @returns {SkinMesh | null} */
  find(anatomy) {
    const i = this.kept.findIndex((k) => alike(k.anatomy, anatomy));
    if (i < 0) return null;
    const [k] = this.kept.splice(i, 1);
    this.kept.push(k);
    return fitSkin(k.skin, k.anatomy, anatomy);
  }

  /** Keep a skin as it was meshed (never one that was fitted, or small errors would add up). @param {WornAnatomy} anatomy @param {SkinMesh} skin */
  keep(anatomy, skin) {
    this.kept.push({ anatomy, skin });
    if (this.kept.length > this.most) this.kept.shift();
  }
}
