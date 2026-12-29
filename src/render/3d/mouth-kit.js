// @ts-check
// The mouth kit: a mouth is a part laid on the head, as Spore laid its mouths (Hecker et al. 2008 call such
// parts bodies, with capabilities): it has jaws of its own and is set on the snout's tip with its back inside
// the head. Nothing is cut from the head's skin, which stays whole; and nothing depends on the mesher,
// because the part is built from the mouth genes' numbers (`anatomy.mouth`) alone. Pure (no three).
//
// The muzzle is two half-ellipsoid shells, shaped by a profile along its length (rounded for a jaw, pointed
// and hooked for a beak), each closed by a flat inner face, the roof or the floor of the mouth, which is
// shaded from a pale front to a dark back. The upper jaw rides on the head bone and the lower on the jaw
// bone, which turns about a line across the muzzle's back, inside the head. Lips (rolls of skin, or keratin
// for a beak) run round the muzzle's rim, teeth stand along both jaws, and a tongue lies on the lower one.
// A sucker, which has no jaws, gets a ring lip round a dark disc.
//
// The named animation port is `mouth.open` (`jawAngle`, `core/anatomy/mouth.js`): the rig turns the jaw
// bone, and everything on it follows, so a part laid on the head never slips against it.
// Genes stay continuous: a jaw becomes a beak by degrees, in the profile's exponents and the hook.

import { REGION } from "../../core/anatomy/build.js";
import { headDirToWorld, headToWorldFrame, toBodyFrame } from "../../core/anatomy/pose.js";
import { bodyCoords } from "./skin-weights.js";

/** @typedef {import("../../core/anatomy/build.js").Anatomy} Anatomy */
/** @typedef {import("../../core/anatomy/vec3.js").Vec3} Vec3 */
/** @typedef {import("../../core/anatomy/build.js").Mouth} Mouth */

/**
 * @typedef {object} PartMesh a mesh riding on one bone
 * @property {Float32Array} positions
 * @property {Float32Array} normals
 * @property {Uint32Array} indices
 * @property {Float32Array} region (u, v, region, thickness) per vertex, for the skin shader
 * @property {Float32Array | null} shade grey per vertex (a lining's pale front to dark back), or null for skin
 * @property {number} bone
 */

/**
 * @typedef {object} MouthKit
 * @property {PartMesh[]} meshes jaw shells, linings, lips
 * @property {{ bone: number, base: Vec3, dir: Vec3, length: number, radius: number, top?: number }[]} teeth keratin cones
 *   (`top` the share of the base's radius left at the tip: a blunt tooth is flat-topped, a fang is a point)
 * @property {{ bone: number, base: Vec3, dir: Vec3, length: number, width: number, thickness: number }[]} plates thin keratin
 *   blades (a filter mouth's baleen)
 * @property {{ bone: number, centre: Vec3, radii: Vec3 } | null} tongue
 */

/** Points round a lip's cross-section. */
const LIP_SIDES = 12;
/** Samples along the muzzle, and round it. */
const ALONG = 30;
const AROUND = 22;

/**
 * The muzzle's radius at a place along it, t from -1 (back) to 1 (front): zero at both ends, one at its fullest.
 * @param {number} t
 * @param {number} a how sharply the front closes (0.5 round, near 1 pointed)
 * @param {number} b how sharply the back does
 */
function profile(t, a, b) {
  const c = Math.max(-1, Math.min(1, t));
  const peak = (b - a) / (a + b);
  const norm = Math.pow(1 - peak, a) * Math.pow(1 + peak, b);
  return (Math.pow(1 - c, a) * Math.pow(1 + c, b)) / norm;
}

/**
 * Build the mouth part for an anatomy.
 * @param {Anatomy} anatomy
 * @returns {MouthKit | null}
 */
export function buildMouth(anatomy) {
  if (!anatomy.pose || (anatomy.pose.pitch === 0 && !anatomy.pose.neck?.pitch)) return buildMouthFlat(anatomy);
  // The kit lays the mouth down along x, as the body was built; what it makes is then pitched with the body.
  const flat = /** @type {Anatomy} */ ({ ...anatomy, pose: { pitch: 0, pivot: [0, 0, 0] }, spine: { ...anatomy.spine, joints: anatomy.spine.joints.map((j) => toBodyFrame(anatomy, j)) } });
  const kit = buildMouthFlat(flat);
  if (!kit) return kit;
  for (const m of kit.meshes) {
    for (let i = 0; i < m.positions.length; i += 3) {
      const p = headToWorldFrame(anatomy, [m.positions[i], m.positions[i + 1], m.positions[i + 2]]);
      m.positions[i] = p[0];
      m.positions[i + 1] = p[1];
      m.positions[i + 2] = p[2];
      const n = headDirToWorld(anatomy, [m.normals[i], m.normals[i + 1], m.normals[i + 2]]);
      m.normals[i] = n[0];
      m.normals[i + 1] = n[1];
      m.normals[i + 2] = n[2];
    }
  }
  for (const t of kit.teeth) {
    t.base = headToWorldFrame(anatomy, t.base);
    t.dir = headDirToWorld(anatomy, t.dir);
  }
  for (const t of kit.plates) {
    t.base = headToWorldFrame(anatomy, t.base);
    t.dir = headDirToWorld(anatomy, t.dir);
  }
  if (kit.tongue) kit.tongue.centre = headToWorldFrame(anatomy, kit.tongue.centre);
  return kit;
}

/**
 * Every mouth's kit, merged: the face's laid on the head as `buildMouth` lays it, each seated mouth built lying along
 * its own frame's x and set where it sits (its frame is in the standing body's, so it needs no further pitch).
 * @param {Anatomy} anatomy
 * @param {(m: Mouth) => boolean} [skip] mouths drawn otherwise (a rigblock)
 * @returns {MouthKit & { tongues: NonNullable<MouthKit["tongue"]>[] } | null}
 */
export function buildMouths(anatomy, skip = () => false) {
  /** @type {MouthKit & { tongues: NonNullable<MouthKit["tongue"]>[] }} */
  const out = { meshes: [], teeth: [], plates: [], tongue: null, tongues: [] };
  let any = false;
  for (const m of anatomy.mouths ?? [anatomy.mouth]) {
    if (skip(m)) continue;
    const one = /** @type {Anatomy} */ ({ ...anatomy, mouth: m });
    const kit = m.frame ? buildMouthFlat(one) : buildMouth(one);
    if (!kit) continue;
    if (m.frame) placeKit(kit, m.frame);
    any = true;
    out.meshes.push(...kit.meshes);
    out.teeth.push(...kit.teeth);
    out.plates.push(...(kit.plates ?? []));
    if (kit.tongue) out.tongues.push(kit.tongue);
  }
  out.tongue = out.tongues[0] ?? null;
  return any ? out : null;
}

/**
 * Carry a kit built in a mouth's own frame (x along the mouth, z its up) to where that frame stands.
 * @param {MouthKit} kit modified in place
 * @param {{ o: Vec3, x: Vec3, y: Vec3, z: Vec3 }} f
 */
function placeKit(kit, f) {
  /** @param {ArrayLike<number>} q @returns {Vec3} */
  const P = (q) => [f.o[0] + f.x[0] * q[0] + f.y[0] * q[1] + f.z[0] * q[2], f.o[1] + f.x[1] * q[0] + f.y[1] * q[1] + f.z[1] * q[2], f.o[2] + f.x[2] * q[0] + f.y[2] * q[1] + f.z[2] * q[2]];
  /** @param {ArrayLike<number>} q @returns {Vec3} */
  const D = (q) => [f.x[0] * q[0] + f.y[0] * q[1] + f.z[0] * q[2], f.x[1] * q[0] + f.y[1] * q[1] + f.z[1] * q[2], f.x[2] * q[0] + f.y[2] * q[1] + f.z[2] * q[2]];
  for (const m of kit.meshes) {
    for (let i = 0; i < m.positions.length; i += 3) {
      const p = P([m.positions[i], m.positions[i + 1], m.positions[i + 2]]);
      const n = D([m.normals[i], m.normals[i + 1], m.normals[i + 2]]);
      for (let k = 0; k < 3; k++) {
        m.positions[i + k] = p[k];
        m.normals[i + k] = n[k];
      }
    }
  }
  for (const t of [...kit.teeth, ...(kit.plates ?? [])]) {
    t.base = P(t.base);
    t.dir = D(t.dir);
  }
  if (kit.tongue) kit.tongue.centre = P(kit.tongue.centre);
}

/**
 * The mouth part for a body lying along x.
 * @param {Anatomy} anatomy
 * @returns {MouthKit | null}
 */
function buildMouthFlat(anatomy) {
  const m = anatomy.mouth;
  if (m.pit) return buildSucker(anatomy);
  if (!m.muzzle) return null;
  const { c, rx, w, hu, hl } = m.muzzle;
  const kind = m.kind;
  const beak = kind === "beak";
  const hook = m.hook ?? 0;
  // Each kind is its own shape. Front and back exponents of the outline in width and in height: a beak closes
  // to a point; fangs sit in a pointed muzzle; a filter's mouth is blunt and wide; a jaw is round.
  const [aW, bW, aH, bH] = beak ? [0.92, 0.42, 0.78, 0.42] : kind === "teeth" ? [0.74, 0.5, 0.62, 0.5] : kind === "filter" ? [0.4, 0.62, 0.38, 0.62] : [0.52, 0.5, 0.5, 0.5];
  const regionId = beak ? REGION.keratin : REGION.head;
  /** @type {PartMesh[]} */
  const meshes = [];
  const coords = new Float64Array(3);
  const along = (/** @type {number} */ i) => -1 + (2 * i) / ALONG;
  /** The lower mandible of a beak is shorter, shallower and narrower than the upper; a filter's lower jaw is a pouch. */
  const jawShape = (/** @type {boolean} */ upper) => ({
    reach: beak && !upper ? 0.86 : 1,
    h: (upper ? hu : hl) * (beak ? (upper ? 1 : 0.55) : kind === "filter" && !upper ? 1.4 : 1),
    wid: beak && !upper ? 0.86 : 1,
  });
  // The upper bill droops at its tip, much more with the hook gene; the lower one rises to meet it.
  const droop = beak ? hu * (0.3 + 1.7 * hook) : 0;
  const bend = (/** @type {number} */ t, /** @type {boolean} */ upper) => (upper ? -droop * Math.pow(Math.max(0, t), 3) : 0.3 * droop * Math.pow(Math.max(0, t), 3));
  const outlineW = (/** @type {number} */ t, /** @type {boolean} */ upper) => w * jawShape(upper).wid * profile(t, aW, bW);
  const outlineH = (/** @type {number} */ t) => profile(t, aH, bH);

  for (const upper of [true, false]) {
    const sgn = upper ? 1 : -1;
    const js = jawShape(upper);
    const bone = upper ? (m.segment ?? 0) : m.bone;
    // A shorter lower mandible keeps its back at the hinge.
    const x0 = c[0] - (1 - js.reach) * rx;
    meshes.push(
      surface(
        (i, j) => {
          const t = along(i);
          const psi = (Math.PI * j) / AROUND;
          return [x0 + rx * js.reach * t, outlineW(t, upper) * Math.cos(psi), c[2] + sgn * js.h * outlineH(t) * Math.sin(psi) + bend(t, upper)];
        },
        ALONG,
        AROUND,
        [0, 0, sgn],
        anatomy,
        regionId,
        bone,
        coords,
        false,
        along,
      ),
    );
    // The inner face: flat, in the mouth plane, facing the other jaw.
    meshes.push(
      surface(
        (i, j) => {
          const t = along(i);
          return [x0 + rx * js.reach * t, outlineW(t, upper) * (-1 + (2 * j) / AROUND), c[2] + sgn * 0.0005 * w + bend(t, upper) * 0.0];
        },
        ALONG,
        AROUND,
        [0, 0, -sgn],
        anatomy,
        REGION.mouth,
        bone,
        coords,
        true,
        along,
      ),
    );
  }

  // Lips round the rim: a roll of skin on each jaw (thick for a jaw and a filter, thin for fangs, a fine edge for a beak).
  const lipR = Math.min(0.16 * w, 0.4 * Math.min(hu, hl)) * (beak ? 0.32 : kind === "teeth" ? 0.5 : kind === "filter" ? 1.2 : 1);
  const steps = 56;
  for (const upper of [true, false]) {
    const sgn = upper ? 1 : -1;
    const js = jawShape(upper);
    const x0 = c[0] - (1 - js.reach) * rx;
    /** @type {Vec3[]} */
    const outline = [];
    /** @type {Vec3[]} */
    const outward = [];
    for (let k = 0; k < steps; k++) {
      const th = (k / steps) * Math.PI * 2;
      const t = Math.cos(th);
      const side = Math.sin(th) >= 0 ? 1 : -1;
      const y = outlineW(t, upper) * side;
      outline.push([x0 + rx * js.reach * t, y, c[2] + bend(t, upper)]);
      const nx = t / (rx * js.reach);
      const ny = y / (w * w);
      const l = Math.hypot(nx, ny) || 1;
      outward.push([nx / l, ny / l, 0]);
    }
    const centres = outline.map((p, k) => /** @type {Vec3} */ ([p[0] + outward[k][0] * lipR * 0.2, p[1] + outward[k][1] * lipR * 0.2, p[2] + sgn * lipR * 0.45]));
    meshes.push(sweep(anatomy, centres, centres.map(() => /** @type {Vec3} */ ([0, 0, sgn])), outward, centres.map(() => lipR), bone(upper, m), regionId));
  }

  /** @type {MouthKit["teeth"]} */
  const teeth = [];
  if (m.teeth && !beak && kind !== "filter") {
    const count = m.teeth.count;
    const tl = m.teeth.length;
    const fangs = kind === "teeth";
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count;
      for (const side of [1, -1]) {
        // Along the front of the rim, just inside the lips, pointing across the gap.
        const th = side * f * 1.35;
        const t = Math.cos(th);
        const y = outlineW(t, true) * (Math.sin(th) >= 0 ? 1 : -1) * 0.84;
        for (const upper of [true, false]) {
          const sgn = upper ? 1 : -1;
          // Fangs: the front ones are long canines; the rest are a row of sharp teeth. A jaw has small blunt ones.
          const canine = fangs && i === Math.min(2, count - 1) ? 2.3 : 1;
          teeth.push({ bone: upper ? (m.segment ?? 0) : m.bone, base: [c[0] + rx * t * 0.92, y, c[2] + sgn * lipR * 0.2], dir: [0.05, 0, -sgn], length: tl * (fangs ? (canine > 1 ? canine : 0.6) : 0.7), radius: tl * (fangs ? 0.36 : 0.62), top: fangs ? 0 : 0.5 });
        }
      }
    }
  }

  // A filter's baleen: rows of thin plates hanging from the upper jaw's rim, pale, like a comb.
  /** @type {MouthKit["plates"]} */
  const plates = [];
  if (kind === "filter") {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = -0.55 + (1.45 * i) / (n - 1);
      for (const side of [1, -1]) {
        const y = outlineW(t, true) * side * 0.8;
        plates.push({ bone: m.segment ?? 0, base: [c[0] + rx * t, y, c[2] - lipR * 0.1], dir: [0, 0, -1], length: Math.min(hl * 1.3, hu * 1.6) * (1 - 0.35 * Math.abs(t)), width: rx * 0.1, thickness: rx * 0.018 });
      }
    }
  }
  const tongue = beak || kind === "filter" ? null : { bone: m.bone, centre: /** @type {Vec3} */ ([c[0] + 0.1 * rx, 0, c[2] - 0.3 * hl]), radii: /** @type {Vec3} */ ([0.55 * rx, 0.45 * w, 0.3 * hl]) };
  return { meshes, teeth, tongue, plates };
}

/** The bone a jaw's mesh rides: the head for the upper, the jaw bone for the lower. @param {boolean} upper @param {Mouth} m */
function bone(upper, m) {
  return upper ? (m.segment ?? 0) : m.bone;
}

/**
 * A sucker's kit: a ring lip round a dark disc, on the snout's tip, facing forward.
 * @param {Anatomy} anatomy
 * @returns {MouthKit}
 */
function buildSucker(anatomy) {
  const m = anatomy.mouth;
  const { a, radius } = /** @type {{ a: Vec3, radius: number }} */ (m.pit);
  const lipR = radius * 0.3;
  const steps = 40;
  /** @type {Vec3[]} */
  const centres = [];
  /** @type {Vec3[]} */
  const ups = [];
  /** @type {Vec3[]} */
  const norms = [];
  for (let k = 0; k < steps; k++) {
    const th = (k / steps) * Math.PI * 2;
    const out = /** @type {Vec3} */ ([0, Math.cos(th), Math.sin(th)]);
    centres.push([a[0], a[1] + out[1] * radius, a[2] + out[2] * radius]);
    // Across the lip: forward; out of it: away from the axis.
    ups.push([1, 0, 0]);
    norms.push(out);
  }
  const coords = new Float64Array(3);
  const lip = sweep(anatomy, centres, ups, norms, centres.map(() => lipR), m.segment ?? 0, REGION.head);
  // Rings of small teeth on the disc, pointing in to its middle: a lamprey's rasp.
  /** @type {MouthKit["teeth"]} */
  const teeth = [];
  for (const [ring, count, len] of /** @type {[number, number, number][]} */ ([[0.82, 18, 0.34], [0.5, 11, 0.28]])) {
    for (let k = 0; k < count; k++) {
      const th = (k / count) * Math.PI * 2 + (ring < 0.6 ? 0.2 : 0);
      const out = /** @type {Vec3} */ ([0, Math.cos(th), Math.sin(th)]);
      teeth.push({ bone: m.segment ?? 0, base: [a[0] - lipR * 0.15, a[1] + out[1] * radius * ring, a[2] + out[2] * radius * ring], dir: [0.45, -out[1] * 0.9, -out[2] * 0.9], length: radius * len, radius: radius * 0.065, top: 0 });
    }
  }
  // The disc: a shallow dome facing forward, dark at the rim and darker still at the centre.
  const disc = surface(
    (i, j) => {
      const rho = i / 8;
      const th = (j / AROUND) * Math.PI * 2;
      return [a[0] - lipR * 0.2 + lipR * 0.3 * (1 - rho * rho), a[1] + radius * 0.98 * rho * Math.cos(th), a[2] + radius * 0.98 * rho * Math.sin(th)];
    },
    8,
    AROUND,
    [1, 0, 0],
    anatomy,
    REGION.mouth,
    m.segment ?? 0,
    coords,
    true,
    (i) => 1 - (2 * i) / 8,
  );
  return { meshes: [disc, lip], teeth, tongue: null, plates: [] };
}

/**
 * A parametric surface as a mesh: points `at(i, j)` for i in 0..ni and j in 0..nj, normals from the
 * surface's own derivatives, wound to face `outward` at the middle. A flat face passes `flat` for a shade
 * from a pale front to a dark back (by `along(i)`), and is drawn with the lining's material.
 * @param {(i: number, j: number) => Vec3} at
 * @param {number} ni
 * @param {number} nj
 * @param {Vec3} outward which way the middle of the surface should face
 * @param {Anatomy} anatomy
 * @param {number} regionId
 * @param {number} bone
 * @param {Float64Array} coords scratch
 * @param {boolean} flat
 * @param {(i: number) => number} along -1 at the back to 1 at the front, for the shade
 * @returns {PartMesh}
 */
function surface(at, ni, nj, outward, anatomy, regionId, bone, coords, flat, along) {
  const nv = (ni + 1) * (nj + 1);
  const positions = new Float32Array(nv * 3);
  const normals = new Float32Array(nv * 3);
  const region = new Float32Array(nv * 4);
  const shade = flat ? new Float32Array(nv * 3) : null;
  const eps = 1e-3;
  /** Normal at (i, j) from central differences along both parameters, or null where they are degenerate. */
  const normalAt = (/** @type {number} */ i, /** @type {number} */ j) => {
    const p = (/** @type {number} */ x, /** @type {number} */ y) => at(Math.max(0, Math.min(ni, x)), Math.max(0, Math.min(nj, y)));
    const a = p(i + eps, j);
    const b = p(i - eps, j);
    const c = p(i, j + eps);
    const d = p(i, j - eps);
    const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    const n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    return l < 1e-14 ? null : [n[0] / l, n[1] / l, n[2] / l];
  };
  // Which way do the derivatives' normals face at the middle? Flip everything if it is the wrong way.
  const mid = normalAt(Math.floor(ni / 2) + 0.5, Math.floor(nj / 2) + 0.5) ?? [0, 0, 1];
  const flip = mid[0] * outward[0] + mid[1] * outward[1] + mid[2] * outward[2] < 0 ? -1 : 1;
  for (let i = 0; i <= ni; i++) {
    for (let j = 0; j <= nj; j++) {
      const v = i * (nj + 1) + j;
      const p = at(i, j);
      positions.set(p, v * 3);
      // Near a pole the derivative vanishes: borrow from a little way in.
      let n = normalAt(i, j);
      if (!n) n = normalAt(i === 0 ? 0.3 : i === ni ? ni - 0.3 : i, j === 0 ? 0.3 : j === nj ? nj - 0.3 : j);
      if (!n) n = [outward[0], outward[1], outward[2]];
      normals.set([n[0] * flip, n[1] * flip, n[2] * flip], v * 3);
      bodyCoords(anatomy, p[0], p[1], p[2], coords);
      region[v * 4] = coords[0];
      region[v * 4 + 1] = coords[1];
      region[v * 4 + 2] = regionId;
      region[v * 4 + 3] = coords[2];
      if (shade) {
        const f = (along(i) + 1) / 2;
        const g = 0.12 + 0.88 * Math.pow(f, 1.6);
        shade.set([g, g, g], v * 3);
      }
    }
  }
  /** @type {number[]} */
  const idx = [];
  for (let i = 0; i < ni; i++) {
    for (let j = 0; j < nj; j++) {
      const a = i * (nj + 1) + j;
      const b = (i + 1) * (nj + 1) + j;
      const c = (i + 1) * (nj + 1) + j + 1;
      const d = i * (nj + 1) + j + 1;
      if (flip > 0) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
    }
  }
  return { positions, normals, indices: new Uint32Array(idx), region, shade, bone };
}

/**
 * A tube of skin swept round a closed loop of centres, its cross-section a little flattened against the
 * surface it lies on.
 * @param {Anatomy} anatomy
 * @param {Vec3[]} centres
 * @param {Vec3[]} ups the cross-section's first axis
 * @param {Vec3[]} norms its second axis (out of the loop)
 * @param {number[]} radii
 * @param {number} bone
 * @param {number} regionId the skin region it wears (a beak's is keratin)
 * @returns {PartMesh}
 */
function sweep(anatomy, centres, ups, norms, radii, bone, regionId) {
  const n = centres.length;
  const positions = new Float32Array(n * LIP_SIDES * 3);
  const normals = new Float32Array(n * LIP_SIDES * 3);
  const region = new Float32Array(n * LIP_SIDES * 4);
  const coords = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    const up = ups[i];
    const nr = norms[i];
    const rr = radii[i];
    for (let k = 0; k < LIP_SIDES; k++) {
      const ang = (k / LIP_SIDES) * Math.PI * 2;
      const cu = Math.cos(ang);
      const cn = Math.sin(ang);
      const v = i * LIP_SIDES + k;
      const p = /** @type {Vec3} */ ([centres[i][0] + up[0] * cu * rr + nr[0] * cn * rr * 0.75, centres[i][1] + up[1] * cu * rr + nr[1] * cn * rr * 0.75, centres[i][2] + up[2] * cu * rr + nr[2] * cn * rr * 0.75]);
      positions.set(p, v * 3);
      normals.set([up[0] * cu + nr[0] * cn, up[1] * cu + nr[1] * cn, up[2] * cu + nr[2] * cn], v * 3);
      bodyCoords(anatomy, p[0], p[1], p[2], coords);
      region[v * 4] = coords[0];
      region[v * 4 + 1] = coords[1];
      region[v * 4 + 2] = regionId;
      region[v * 4 + 3] = coords[2];
    }
  }
  /** @type {number[]} */
  const indices = [];
  for (let i = 0; i < n; i++) {
    const i1 = (i + 1) % n;
    for (let k = 0; k < LIP_SIDES; k++) {
      const a = i * LIP_SIDES + k;
      const b = i * LIP_SIDES + ((k + 1) % LIP_SIDES);
      const a1 = i1 * LIP_SIDES + k;
      const b1 = i1 * LIP_SIDES + ((k + 1) % LIP_SIDES);
      indices.push(a, a1, b, b, a1, b1);
    }
  }
  // Wind them to face the way the normals do, by the first triangle that is not degenerate.
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, d] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const e1 = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
    const e2 = [positions[d] - positions[a], positions[d + 1] - positions[a + 1], positions[d + 2] - positions[a + 2]];
    const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(g[0], g[1], g[2]) < 1e-14) continue;
    if (g[0] * normals[a] + g[1] * normals[a + 1] + g[2] * normals[a + 2] < 0) for (let k = 0; k < indices.length; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2], indices[k + 1]];
    break;
  }
  return { positions, normals, indices: new Uint32Array(indices), region, shade: null, bone };
}
