// @ts-check
// Two drawn creatures doing something with each other (docs/design/animation-together.md). A stage says who and what
// (`CreatureCast.meet`); this has them walk up to one another, stand as the act asks, start their halves of it in the same
// moment, touch where the other really is, and go back to where the simulation has them. All of it is drawing: the simulation
// has them stand where they stood, and the moment it moves either of them, or anything urgent comes up, they break off.
//
// Points are taken from the bodies as they were drawn last, whatever they were doing then, squashed and tipped as they were.

import * as THREE from "three";
import { EXCHANGES, fitting, inWorld, lengthOf, measureOf, parted, passes, placing, standing, walk, wrap } from "../anim/exchanges.js";
import { Solid, parting } from "./creature-solid.js";
import { weaponMaterial } from "../tribal/weapon-models.js";

/** @typedef {import("./creature-cast.js").Actor} Actor */
/** @typedef {import("../anim/exchanges.js").Pose} Pose */

/** Slower than this the simulation has one stand, metres a second. */
const STILL = 0.12;
/** The furthest either walks for it, in lengths as they are drawn, and the longest they take over it, seconds. */
const FAR = 6;
const LATE = 7;
/** How soon one is back where the simulation has it once that moves it on, 1/s, and how much faster than it walks it goes for that. */
const BACK = 3;
const HURRIES = 1.1;
/** How far off its place one lets itself fall behind before it breaks off, in lengths as drawn. */
const BEHIND = 6;
/** When, in the exchange, a thing is out of the first's hands and in the second's. */
const PASSES = Object.freeze([0.46, 0.51]);
/** The most two part, along the line between them and each aside, and the least that is worth a step, in lengths. */
const APART = Object.freeze({ along: 0.7, aside: 0.45, least: 0.012 });
/** Those who are fond go past each other's face rather than stand off, if it is no further than this, in lengths. */
const ASIDE = 0.32;
/** @type {Map<string, import("../anim/exchanges.js").Gap>} */
const GAPS = new Map();
/** How much of a gap that has opened between two who should be touching they close at each look, in lengths. */
const CLOSES = 0.03;
/** Seconds between two looks whether one is in the other. */
const LOOKS = 0.07;
/** Pairs whose gap is kept, so that they stand right from the start the next time. */
const KNOWN = 400;
/** How much of its walking pace one comes at. */
const PACE = 0.9;

/**
 * @typedef {object} Meeting
 * @property {string} what a key of `EXCHANGES`
 * @property {[Actor, Actor]} who
 * @property {[number, number]} ids theirs, for a body is given to others
 * @property {boolean} on whether it has begun
 * @property {number} t seconds since it was set up, or since it began
 * @property {number} span seconds it takes
 * @property {{ x: number, y: number, turn: number, stand: [Pose, Pose] }} frame
 * @property {[Pose, Pose]} stand how they would stand if they were as slim as their skeletons
 * @property {import("../anim/exchanges.js").Gap} gap what they keep between them, so that neither is in the other
 * @property {string} known which pair of bodies and which act the gap is for
 * @property {[Pose, Pose]} to where each is to stand
 * @property {THREE.Mesh | null} thing what goes from one to the other
 */

const V = new THREE.Vector3();
const M = new THREE.Matrix4();
/** @typedef {[number, number, number]} V3 */

/** A point of a body in the scene, as it was last drawn. @param {Actor} a @param {ArrayLike<number>} p */
const drawn = (a, p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(a.mesh.group.matrix);

export class Meetings {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.parent = parent;
    /** @type {Meeting[]} */
    this.list = [];
    /** What is handed over, one across: a stage's to say. @type {(() => THREE.BufferGeometry) | null} */
    this.gift = null;
    /** Who is never moved from its place, by id: the one a person plays. */
    this.rooted = 0;
    /** What pairs of bodies have come to keep between them, by what they are and what they did. @type {Map<string, import("../anim/exchanges.js").Gap>} */
    this.gaps = GAPS;
    /** Whether one that is moved on, by slot, has nothing pressing: it finishes first, and then comes after. A stage's to say. */
    this.patient = (/** @type {number} */ i) => i < 0;
  }

  /** The one a creature is in, or null. @param {Actor} a */
  of(a) {
    for (const m of this.list) if (m.who[0] === a || m.who[1] === a) return m;
    return null;
  }

  /**
   * Have two do something together, if they can.
   * @param {Actor | undefined} a @param {Actor | undefined} b @param {string} what
   * @returns {number} about how many seconds they will be at it, or 0 if they cannot
   */
  begin(a, b, what) {
    if (!a || !b || a === b) return 0;
    for (const o of [a, b]) if (!o.ready || !o.posed || o.died >= 0 || !o.mesh.group.visible || this.of(o)) return 0;
    for (const o of [a, b]) this.know(o);
    if (!a.measure || !b.measure) return 0;
    const as = fitting(what, a.measure, b.measure);
    const e = EXCHANGES[as];
    const stand = standing(e.stance, a.measure, b.measure, a.at.size, b.at.size);
    const known = `${as} ${[a, b].map((o) => `${o.make} ${(o.at.size * o.rig.L).toFixed(1)}`).join(" ")}`;
    const gap = { ...(this.gaps.get(known) ?? this.clear(e, stand, a, b)) };
    const from = [a, b].map((o) => ({ x: o.at.x, y: o.at.y, heading: o.at.heading }));
    // Someone who plays one of them keeps it where it is.
    const frame = placing(e.stays || b.id !== this.rooted ? e : { ...e, stays: true }, parted(e, stand, gap), from[0], from[1]);
    if (a.id === this.rooted) {
      const at = inWorld(frame, frame.stand[0]);
      frame.x += from[0].x - at.x;
      frame.y += from[0].y - at.y;
    }
    // The other way round for one who is come at from its right.
    /** @type {[Pose, Pose]} */
    const bare = parted(e, frame.stand, { along: -gap.along, aside: -gap.aside });
    /** @type {[Pose, Pose]} */
    const to = [inWorld(frame, frame.stand[0]), inWorld(frame, frame.stand[1])];
    const walks = to.map((p, k) => Math.hypot(p.x - from[k].x, p.y - from[k].y));
    if (walks[0] > FAR * a.rig.L * a.at.size || walks[1] > FAR * b.rig.L * b.at.size) return 0;
    const span = (lengthOf(as) * (a.player.timeScale + b.player.timeScale)) / 2;
    this.list.push({ what: as, who: [a, b], ids: [a.id, b.id], on: false, t: 0, span, frame, stand: bare, gap, known, to, thing: null });
    return 0.8 + Math.max(walks[0] / paceOf(a), walks[1] / paceOf(b)) + span;
  }

  /** Get to know a body: what it measures and how thick it is all over. @param {Actor} a */
  know(a) {
    if (a.solid || !a.ready) return;
    a.measure = measureOf(a.rig);
    a.solid = new Solid(a);
    const { tip, wide } = a.solid.snout(a.rig, a.measure);
    // It stands by what it is seen to be.
    a.measure.tip = tip;
    a.measure.face = wide;
  }

  /** What two must keep between them as they stand at rest. @param {import("../anim/exchanges.js").Exchange} e @param {[Pose, Pose]} stand @param {Actor} a @param {Actor} b @returns {import("../anim/exchanges.js").Gap} */
  clear(e, stand, a, b) {
    const gap = { along: 0, aside: 0 };
    // Leapt at, it is not there yet.
    const [sa, sb] = [/** @type {Solid} */ (a.solid), /** @type {Solid} */ (b.solid)];
    for (let k = 0; k < 2; k++) {
      const [p, q] = parted(e, stand, gap);
      sa.stand(a.rig, p, a.at.size);
      sb.stand(b.rig, q, b.at.size);
      if (!this.widen(e, gap, sa, sb, 0, Math.max(a.rig.L * a.at.size, b.rig.L * b.at.size))) break;
    }
    return gap;
  }

  /**
   * More of a gap, if one is in the other as they are now.
   * @param {import("../anim/exchanges.js").Exchange} e @param {import("../anim/exchanges.js").Gap} gap @param {Solid} a @param {Solid} b @param {number} turn of their frame @param {number} long
   */
  widen(e, gap, a, b, turn, long) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const along = parting(a, b, c, -s);
    if (along < APART.least * long) return false;
    if (passes(e)) {
      // The second goes to the first's right.
      const aside = parting(a, b, s, c);
      if (aside < Math.max(1.4 * along, ASIDE * long) && gap.aside + aside < APART.aside * long) {
        gap.aside += aside;
        return true;
      }
    }
    const was = gap.along;
    gap.along = Math.min(APART.along * long, gap.along + along);
    return gap.along > was + 1e-6;
  }

  /** As they go on, they step apart if one comes to be in the other. @param {Meeting} m */
  part(m) {
    const [a, b] = m.who;
    if (!a.solid || !b.solid || !a.there || !b.there) return;
    const e = EXCHANGES[m.what];
    a.solid.follow(a);
    b.solid.follow(b);
    const long = Math.max(a.rig.L * a.at.size, b.rig.L * b.at.size);
    const turn = m.frame.turn + spun(m);
    if (!this.widen(e, m.gap, a.solid, b.solid, turn, long)) {
      const u = m.t / m.span;
      if (!e.touching || u < e.touching[0] || u > e.touching[1]) return;
      // Nothing between them but air: nearer, unless that would be too near. The arms alone may keep them off.
      const closer = CLOSES * Math.min(a.rig.L * a.at.size, b.rig.L * b.at.size);
      if (parting(a.solid, b.solid, Math.cos(turn), -Math.sin(turn), 2 * closer) > 0) return;
      const apart = Math.hypot(m.to[0].x - m.to[1].x, m.to[0].y - m.to[1].y);
      if (apart - closer < 0.25 * long || (e.stance === "arms" && a.measure?.armed && b.measure?.armed)) return;
      m.gap.along -= closer;
    }
    if (this.gaps.size > KNOWN) this.gaps.clear();
    this.gaps.set(m.known, { ...m.gap });
    m.frame.stand = parted(e, m.stand, m.gap);
    // Whoever keeps its place keeps it still.
    const kept = m.who.findIndex((o) => o.id === this.rooted);
    const was = kept >= 0 ? m.to[kept] : null;
    m.to = [inWorld(m.frame, m.frame.stand[0]), inWorld(m.frame, m.frame.stand[1])];
    if (was) {
      const [dx, dy] = [was.x - m.to[kept].x, was.y - m.to[kept].y];
      m.frame.x += dx;
      m.frame.y += dy;
      m.to = [inWorld(m.frame, m.frame.stand[0]), inWorld(m.frame, m.frame.stand[1])];
    }
  }

  /** Break it off. @param {Meeting} m */
  end(m) {
    const { acts } = EXCHANGES[m.what];
    m.who.forEach((a, k) => a.id === m.ids[k] && m.on && a.player.stop(acts[k]));
    m.thing?.removeFromParent();
    this.list = this.list.filter((o) => o !== m);
  }

  /**
   * Go on with them all, and bring everybody who has left its place back to it. After the simulation has said where they
   * are (`Actor.at`), and before they are drawn.
   * @param {import("./creature-cast.js").CreatureStage} s @param {readonly Actor[]} actors @param {number} dt
   */
  step(s, actors, dt) {
    const A = s.agents;
    const goes = (/** @type {Actor} */ a) => A.speed[a.slot] > STILL;
    const moves = (/** @type {Actor} */ a) => (goes(a) && !(a.id !== this.rooted && this.patient(a.slot) && Math.hypot(a.off.x, a.off.y) < BEHIND * a.rig.L * a.at.size)) || A.aloft?.[a.slot] === 1 || A.heldBy?.[a.slot] > 0 || A.holds?.[a.slot] > 0;
    for (const m of [...this.list]) {
      m.t += dt;
      const lost = m.who.some((a, k) => a.id !== m.ids[k] || !a.ready || a.died >= 0 || !a.mesh.group.visible || moves(a) || A.wounds[a.slot] !== a.wounds || URGENT.has(a.wants));
      // Now and then: it takes a third of a millisecond.
      if (!lost && m.on && Math.floor(m.t / LOOKS) !== Math.floor((m.t - dt) / LOOKS)) this.part(m);
      if (lost || (m.on && m.t >= m.span) || (!m.on && m.t > LATE)) this.end(m);
    }
    for (const a of actors) {
      if (!a.id || a.died >= 0) continue;
      const m = this.of(a);
      const { off, at } = a;
      if (!m && !off.x && !off.y && !off.heading) {
        a.there = true;
        continue;
      }
      if (goes(a) && !m) {
        // After its own place, which goes on, a little faster than it walks, facing the way it really goes.
        const far = Math.hypot(off.x, off.y);
        const long = a.rig.L * at.size;
        const less = a.id === this.rooted ? far : Math.min(far, Math.max(far * (1 - Math.exp(-BACK * dt)) * (far < 0.3 * long ? 1 : 0), HURRIES * paceOf(a) * dt));
        const [ux, uy] = far > 1e-9 ? [off.x / far, off.y / far] : [0, 0];
        const v = A.speed[a.slot];
        const way = far > 0.4 * long ? Math.atan2(v * Math.sin(at.heading) - (uy * less) / Math.max(dt, 1e-3), v * Math.cos(at.heading) - (ux * less) / Math.max(dt, 1e-3)) : at.heading;
        off.x -= ux * less;
        off.y -= uy * less;
        off.heading = wrap(off.heading + wrap(way - at.heading - off.heading) * (1 - Math.exp(-2 * BACK * dt)));
        if (Math.hypot(off.x, off.y) < 1e-3 && Math.abs(off.heading) < 1e-2) off.x = off.y = off.heading = 0;
      } else {
        const p = { x: at.x + off.x, y: at.y + off.y, heading: at.heading + off.heading };
        let to = m ? m.to[m.who.indexOf(a)] : at;
        let pace = paceOf(a);
        const e = m ? EXCHANGES[m.what] : null;
        if (m?.on && e?.turns) {
          // Round and round each other: the place itself goes, and they step after it.
          to = inWorld({ ...m.frame, turn: m.frame.turn + spun(m) }, m.frame.stand[m.who.indexOf(a)]);
          pace *= 4;
        }
        a.there = walk(p, to, pace, a.rig.L * at.size, dt);
        off.x = p.x - at.x;
        off.y = p.y - at.y;
        off.heading = wrap(p.heading - at.heading);
        if (a.there && !m) off.x = off.y = off.heading = 0;
      }
      at.x += off.x;
      at.y += off.y;
      at.heading += off.heading;
    }
    for (const m of this.list) {
      if (m.on || !m.who.every((a) => a.there)) continue;
      m.on = true;
      m.t = 0;
      const { acts } = EXCHANGES[m.what];
      m.who.forEach((a, k) => a.player.play(acts[k], m.span));
    }
  }

  /**
   * Where the other's body is now, for the clips to aim at (`AnimPlayer.targets`), in one's own space.
   * @param {Actor} a @param {Actor} b the other
   */
  aim(a, b) {
    if (!a.posed || !b.posed) return;
    const back = M.copy(a.mesh.group.matrix).invert();
    const { targets } = a.player;
    /** @param {string} name @param {THREE.Vector3} p in the scene */
    const set = (name, p) => {
      p.applyMatrix4(back);
      targets[name] = [p.x, p.y, p.z];
    };
    const { rig } = b;
    const mb = (b.measure ??= measureOf(b.rig));
    const ma = (a.measure ??= measureOf(a.rig));
    /** How far short of a place its lips stop, for its snout to come to it and not go in. */
    const short = (ma.tip ?? 0) * a.at.size;
    const size = b.at.size;
    const lips = drawn(b, mouthOf(b));
    const head = drawn(b, rig.P[rig.spineBones[0]]);
    set("focus", head.clone().lerp(lips, 0.5));
    const spine = rig.spineBones;
    const k = Math.min(rig.neckChain.length, spine.length - 2);
    const neck = drawn(b, rig.P[spine[k]]);
    const trunk = neck.clone().lerp(drawn(b, rig.P[spine[Math.max(k + 1, Math.round(0.75 * (spine.length - 1)))]]), 0.5);
    // From it to this one, level, and this one's own left.
    const near = V.set(a.at.x - b.at.x, 0, -(a.at.y - b.at.y)).normalize().clone();
    const left = new THREE.Vector3(-Math.sin(a.at.heading), 0, -Math.cos(a.at.heading));
    const r = mb.round * size;
    const up = new THREE.Vector3(0, 1, 0);
    const top = trunk.clone().addScaledVector(up, 0.75 * r).addScaledVector(near, 0.55 * r);
    set("back", top.clone());
    set("hide", top.clone().addScaledVector(near, 0.25 * r + short));
    set("mouth", lips.clone().addScaledVector(near, short + (mb.tip ?? 0) * size));
    set("groom left", top.clone().addScaledVector(left, 0.4 * r));
    set("groom right", top.clone().addScaledVector(left, -0.4 * r));
    // Behind it, from here: where arms meet round it.
    const behind = neck.clone().addScaledVector(near, -0.75 * r).addScaledVector(up, -0.1 * r);
    set("round left", behind.clone().addScaledVector(left, 0.5 * r));
    set("round right", behind.clone().addScaledVector(left, -0.5 * r));
    // The nearest of its flesh.
    set("flesh", trunk.clone().addScaledVector(near, 0.8 * r));
    set("shoulders", neck.clone().addScaledVector(up, 0.6 * r).addScaledVector(near, -0.35 * r));
    set("shoulder", neck.clone().addScaledVector(up, 0.35 * r).addScaledVector(near, 0.7 * r));

    // Half way, by how far each reaches: from how they are built and where they stand, or they would chase each other's.
    /** A point of a standing body. @param {Actor} o @param {ArrayLike<number>} p ahead, to its left and up, life size */
    const stood = (o, p) => {
      const [c, s] = [Math.cos(o.at.heading), Math.sin(o.at.heading)];
      const z = o.at.size;
      return new THREE.Vector3(o.scene.x + (c * p[0] - s * p[1]) * z, o.scene.y + p[2] * z, o.scene.z - (s * p[0] + c * p[1]) * z);
    };
    const between = stood(a, ma.mouth).lerp(stood(b, mb.mouth), 0.5);
    set("between", between.clone().addScaledVector(near, 0.01 * ma.L * a.at.size + short));
    set("beside", between.clone().addScaledVector(left, 0.52 * (ma.face * a.at.size + mb.face * size)).addScaledVector(near, -0.2 * mb.long * size));
    const [ra, rb] = [ma.reach * a.at.size, mb.reach * size];
    const w = ra + rb > 0 ? ra / (ra + rb) : 0.5;
    /** @param {number} mine which side of this one, 1 its left @param {number} its @param {number} lift */
    const palm = (mine, its, lift) => {
      const p = stood(a, [ma.shoulder[0], mine * ma.shoulder[1], ma.shoulder[2]]).lerp(stood(b, [mb.shoulder[0], its * mb.shoulder[1], mb.shoulder[2]]), w);
      p.y += lift * Math.min(ra || rb, rb || ra);
      return p;
    };
    set("palms left", palm(1, -1, 0.12));
    set("palms right", palm(-1, 1, 0.12));
    set("palm", palm(-1, -1, 0.35));
    set("gift", palm(0, 0, -0.05));
  }

  /** What is handed over is where it is held. Once both are drawn. */
  carry() {
    for (const m of this.list) {
      if (!m.on || !EXCHANGES[m.what].passes || !this.gift) continue;
      if (!m.thing) {
        m.thing = new THREE.Mesh(this.gift(), weaponMaterial);
        m.thing.castShadow = true;
        this.parent.add(m.thing);
      }
      const u = m.t / m.span;
      const [a, b] = m.who;
      const e = Math.max(0, Math.min(1, (u - PASSES[0]) / (PASSES[1] - PASSES[0])));
      const size = Math.min(...m.who.map((o) => o.rig.L * o.at.size)) * 0.3;
      m.thing.position.copy(held(a)).lerp(held(b), e * e * (3 - 2 * e));
      // Brought out as it begins, and put away.
      m.thing.scale.setScalar(size * Math.max(1e-3, Math.min(1, u / 0.07, (1 - u) / 0.06)));
      m.thing.position.y -= 0.25 * size;
    }
  }
}

/** What will not wait till a hug is over. */
const URGENT = new Set(["cower", "flee", "ready", "stalk", "haul"]);

/** How far round each other they have gone, radians. @param {Meeting} m */
function spun(m) {
  const { turns } = EXCHANGES[m.what];
  if (!turns || !m.on) return 0;
  const u = Math.max(0, Math.min(1, (m.t / m.span - 0.12) / 0.74));
  return turns * 2 * Math.PI * u * u * (3 - 2 * u);
}

/** Metres a second one walks at, as large as it is drawn. @param {Actor} a */
const paceOf = (a) => PACE * a.rig.physiology.walkSpeed * a.at.size;

/** Its lips, in its own space. @param {Actor} a @returns {V3} */
function mouthOf(a) {
  const { rig } = a;
  const g = rig.hold.graspers.find((q) => q.kind === "mouth");
  return g ? g.grip(rig, 0).p : rig.P[rig.spineBones[0]];
}

/** Where one has what it holds up: between its hands, or at its lips. @param {Actor} a */
function held(a) {
  const { rig } = a;
  const hands = rig.hold.graspers.filter((g) => g.kind !== "mouth" && (!g.foot || rig.hold.raises.includes(g))).slice(0, 2);
  if (!hands.length) return drawn(a, mouthOf(a));
  const p = new THREE.Vector3();
  for (const g of hands) p.add(drawn(a, g.grip(rig, 0).p));
  return p.divideScalar(hands.length);
}
