'use strict';
/* Tumbleworks physics engine — verlet point masses, distance constraints,
   gravity, ground + part collisions, friction, breakable beams.
   Written from scratch; no external physics library. */

const GRAVITY = 0.30;
const SOLVE_ITERATIONS = 6;
const AIR_DRAG = 0.999;

/* A single verlet point. px/py are the previous position; velocity is
   implied by (x - px). */
class PhysPoint {
  constructor(x, y, opts) {
    opts = opts || {};
    this.x = x; this.y = y;
    this.px = x; this.py = y;
    this.mass = opts.mass || 1;
    this.radius = opts.radius || 4;
    this.pinned = !!opts.pinned;
    this.bouncy = !!opts.bouncy;
    this.restitution = opts.restitution || 0;
    this.partId = opts.partId || 0;
    this.joint = !!opts.joint;   // beam endpoints may snap to this point
    this.rolling = !!opts.rolling; // wheels: low ground friction, they roll
    this.grounded = false;
    this.invMass = this.pinned ? 0 : 1 / this.mass;
  }
  addForce(ax, ay) {
    // accumulate as an offset applied during integrate
    this.fx = (this.fx || 0) + ax;
    this.fy = (this.fy || 0) + ay;
  }
  integrate(windX, quakeX) {
    if (this.pinned) { this.fx = 0; this.fy = 0; return; }
    const vx = (this.x - this.px) * AIR_DRAG;
    const vy = (this.y - this.py) * AIR_DRAG;
    this.px = this.x;
    this.py = this.y;
    const ax = (this.fx || 0) + windX + quakeX;
    const ay = (this.fy || 0) + GRAVITY;
    this.x += vx + ax;
    this.y += vy + ay;
    this.fx = 0; this.fy = 0;
    this.grounded = false;
  }
}

/* A distance constraint between two points.
   kind: 'beam' (rigid, breakable), 'rope' (max length only),
         'spring' (soft, bouncy), 'strut' (rigid, unbreakable). */
class Constraint {
  constructor(a, b, kind, opts) {
    opts = opts || {};
    this.a = a; this.b = b;
    this.kind = kind;
    this.rest = opts.rest !== undefined ? opts.rest : Math.hypot(b.x - a.x, b.y - a.y);
    // beams break when stretched past this many pixels, sustained;
    // a single-frame impact spike does not break them
    this.breakStretch = opts.breakStretch !== undefined ? opts.breakStretch : 3.5;
    this.stiffness = opts.stiffness !== undefined ? opts.stiffness : 1;
    this.stress = 0;          // 0..1 smoothed, drives the stress colour
    this.overFrames = 0;      // consecutive frames past the break stretch
    this.broken = false;
    this.partId = opts.partId || 0;
  }
  // absolute stretch in pixels before solving: how far the link is pulled
  strain() {
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    return Math.abs(d - this.rest);
  }
  solve() {
    if (this.broken) return 0;
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    if (this.kind === 'rope' && d <= this.rest) return 0;
    const diff = (d - this.rest) / d;
    const w = this.a.invMass + this.b.invMass;
    if (w === 0) return 0;
    const k = this.kind === 'spring' ? 0.22 : this.stiffness;
    const offx = dx * diff * k;
    const offy = dy * diff * k;
    const wa = this.a.invMass / w;
    const wb = this.b.invMass / w;
    this.a.x += offx * wa;
    this.a.y += offy * wa;
    this.b.x -= offx * wb;
    this.b.y -= offy * wb;
    return Math.abs(diff);
  }
}

/* The world: points, constraints, ground (with an optional gap),
   wind and quake forces, collisions. */
class World {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.groundY = 620;
    this.gap = null;            // [x0, x1] or null — bridge challenge
    this.flagX = null;          // rover finish line, or null
    this.points = [];
    this.constraints = [];
    this.parts = [];            // registry of built parts (see parts.js)
    this.wind = 0;              // -1, 0, 1
    this.windForce = 0.05;
    this.quakeT = 0;            // seconds of quake remaining
    this.quakeTime = 0;
    this.time = 0;
    this.onBreak = null;        // callback(constraint)
    this.onCollide = null;
  }

  addPoint(p) { this.points.push(p); return p; }
  addConstraint(c) { this.constraints.push(c); return c; }

  startQuake(seconds) {
    this.quakeT = seconds;
    this.quakeTime = 0;
  }

  step() {
    this.time += 1 / 60;
    // --- quake shake: horizontal ground jitter that decays ---
    let quakeX = 0;
    if (this.quakeT > 0) {
      this.quakeTime += 1 / 60;
      this.quakeT -= 1 / 60;
      const amp = 0.35 * Math.max(0, this.quakeT / 3);
      quakeX = Math.sin(this.quakeTime * 34) * amp;
    }
    const windX = this.wind * this.windForce;

    // --- integrate ---
    for (const p of this.points) p.integrate(windX, quakeX);

    // --- measure stretch before solving (drives stress + breaking) ---
    for (const c of this.constraints) {
      if (c.broken || c.kind === 'strut') continue;
      const s = c.strain();
      const target = Math.min(1, s / c.breakStretch);
      if (target > (this.peakStrainRatio || 0)) this.peakStrainRatio = target;
      c.stress = c.stress * 0.65 + target * 0.35;
      // beams break only under SUSTAINED overload: 20 frames past the
      // limit in a row, so a one-frame impact spike just flashes red
      // and the player sees the warning before the break
      if (c.kind === 'beam') {
        if (s > c.breakStretch) {
          c.overFrames++;
          if (c.overFrames >= 20) {
            c.broken = true;
            if (this.onBreak) this.onBreak(c);
          }
        } else {
          c.overFrames = 0;
        }
      }
    }

    // --- solve constraints ---
    for (let i = 0; i < SOLVE_ITERATIONS; i++) {
      for (const c of this.constraints) c.solve();
    }
    // drop broken constraints
    if (this.constraints.some((c) => c.broken)) {
      this.constraints = this.constraints.filter((c) => !c.broken);
    }

    // --- collisions ---
    this.collideGround();
    this.collideWalls();
    this.collidePoints();
    this.collideSegments();
  }

  groundAt(x) {
    // returns ground y at x, or Infinity where the gap is
    if (this.gap && x > this.gap[0] && x < this.gap[1]) return Infinity;
    return this.groundY;
  }

  collideGround() {
    for (const p of this.points) {
      if (p.pinned) continue;
      const gy = this.groundAt(p.x);
      if (p.y + p.radius > gy) {
        // falling speed before the snap, for bounce
        const vy = p.y - p.py;
        p.y = gy - p.radius;
        p.grounded = true;
        if (p.bouncy && vy > 2.5) {
          // bounce: reverse a fraction of the downward speed
          p.py = p.y + vy * p.restitution;
        } else {
          // rest on the ground: kill the vertical speed outright. Just
          // snapping y leaves py deep below the surface, which the next
          // step reads as a huge upward velocity — a point that slides
          // off a cliff edge below ground level would launch skyward.
          p.py = p.y;
          // friction: wheels roll (keep most speed), other parts slide less
          const vx = p.x - p.px;
          const retain = p.rolling ? 0.97 : 0.55;
          p.px = p.x - vx * retain;
        }
        // quake rumble on the ground
        if (this.quakeT > 0) p.px += (Math.random() - 0.5) * 0.35;
      }
    }
  }

  collideWalls() {
    for (const p of this.points) {
      if (p.pinned) continue;
      if (p.x - p.radius < 0) { p.x = p.radius; }
      if (p.x + p.radius > this.width) { p.x = this.width - p.radius; }
      if (p.y - p.radius < 0) { p.y = p.radius; }
    }
  }

  collidePoints() {
    const pts = this.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j];
        if (a.partId !== 0 && a.partId === b.partId) continue; // same part
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minD = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const w = a.invMass + b.invMass;
        if (w === 0) continue;
        const ux = dx / d, uy = dy / d;
        // velocities before the positional push
        const vax = a.x - a.px, vay = a.y - a.py;
        const vbx = b.x - b.px, vby = b.y - b.py;
        // positional separation
        const push = (minD - d) / d;
        const wa = a.invMass / w;
        const wb = b.invMass / w;
        a.x -= dx * push * wa;
        a.y -= dy * push * wa;
        b.x += dx * push * wb;
        b.y += dy * push * wb;
        // velocity: the positional push must not invent velocity. Enforce
        // the pre-push velocity with the approach component removed
        // (bouncy pairs reflect it instead). Without this, a point shoved
        // 20px out of another point gains a 20px/step velocity from nowhere.
        const rvn = (vbx - vax) * ux + (vby - vay) * uy;
        const e = Math.max(a.restitution || 0, b.restitution || 0);
        const imp = rvn < 0 ? -(1 + e) * rvn / w : 0;
        const nvax = vax - imp * a.invMass * ux;
        const nvay = vay - imp * a.invMass * uy;
        const nvbx = vbx + imp * b.invMass * ux;
        const nvby = vby + imp * b.invMass * uy;
        a.px = a.x - nvax; a.py = a.y - nvay;
        b.px = b.x - nvbx; b.py = b.y - nvby;
      }
    }
  }

  /* Point-to-segment collision: a free point resting on (or falling onto)
     a beam / rope / spring must press on the SEGMENT, not just its
     endpoints — otherwise a heavy point slips between two 60px-spaced
     deck joints and tunnels through the bridge without breaking a beam.
     Points that are an endpoint of the segment, share its part, or are
     directly linked to either endpoint are skipped (a wheel rim must not
     fight its own axle). */
  collideSegments() {
    const thickness = 4;
    // direct neighbours of every point, from the live constraints
    const neighbours = new Map();
    for (const c of this.constraints) {
      if (c.broken) continue;
      if (!neighbours.has(c.a)) neighbours.set(c.a, new Set());
      if (!neighbours.has(c.b)) neighbours.set(c.b, new Set());
      neighbours.get(c.a).add(c.b);
      neighbours.get(c.b).add(c.a);
    }
    for (const p of this.points) {
      if (p.pinned) continue;
      const near = neighbours.get(p);
      for (const c of this.constraints) {
        if (c.broken) continue;
        if (c.a === p || c.b === p) continue;
        if (p.partId !== 0 && p.partId === c.partId) continue;
        if (near && (near.has(c.a) || near.has(c.b))) continue;
        const abx = c.b.x - c.a.x;
        const aby = c.b.y - c.a.y;
        const len2 = abx * abx + aby * aby;
        if (len2 < 1e-6) continue;
        let t = ((p.x - c.a.x) * abx + (p.y - c.a.y) * aby) / len2;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const cx = c.a.x + abx * t;
        const cy = c.a.y + aby * t;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const minD = p.radius + thickness;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const w = p.invMass + c.a.invMass + c.b.invMass;
        if (w === 0) continue;
        const push = (minD - d) / d;
        const nx = dx * push;
        const ny = dy * push;
        // velocity into the segment (normal points from segment to point)
        const vx = p.x - p.px;
        const vy = p.y - p.py;
        const nLen = Math.hypot(nx, ny) || 1;
        const ux = nx / nLen;
        const uy = ny / nLen;
        const vn = vx * ux + vy * uy;
        // positional: push the point out, press the segment endpoints in
        p.x += nx * (p.invMass / w);
        p.y += ny * (p.invMass / w);
        c.a.x -= nx * (c.a.invMass / w);
        c.a.y -= ny * (c.a.invMass / w);
        c.b.x -= nx * (c.b.invMass / w);
        c.b.y -= ny * (c.b.invMass / w);
        // velocity: enforce the pre-push velocity with the normal approach
        // component removed (bouncy points reflect it), so the push itself
        // never invents velocity — a point shoved out of a segment must
        // not gain a velocity equal to the shove.
        const e = p.restitution || 0;
        const nvx = vn < 0 ? vx - (1 + e) * vn * ux : vx;
        const nvy = vn < 0 ? vy - (1 + e) * vn * uy : vy;
        p.px = p.x - nvx;
        p.py = p.y - nvy;
      }
    }
  }

  /* Remove a point and every constraint touching it. */
  removePoint(p) {
    this.points = this.points.filter((q) => q !== p);
    this.constraints = this.constraints.filter((c) => c.a !== p && c.b !== p);
  }

  clearParts() {
    this.points = [];
    this.constraints = [];
    this.parts = [];
  }
}
