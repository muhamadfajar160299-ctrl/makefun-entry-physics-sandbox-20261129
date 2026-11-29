'use strict';
/* Parts — the buildable pieces of Tumbleworks.
   Every part owns its points and constraints and registers in world.parts.
   Beams snap their endpoints to nearby joint points and connect. */

let nextPartId = 1;
const SNAP_RADIUS = 14;

function newPartId() { return nextPartId++; }

/* Find a joint point near (x, y) to snap to, or null. */
function nearestJoint(world, x, y, radius) {
  let best = null;
  let bestD = radius;
  for (const p of world.points) {
    if (!p.joint) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/* Get or create a joint point at (x, y): reuse a nearby joint, else new. */
function jointAt(world, x, y) {
  const near = nearestJoint(world, x, y, SNAP_RADIUS);
  if (near) return near;
  const p = new PhysPoint(x, y, { joint: true, radius: 4, mass: 1 });
  world.addPoint(p);
  return p;
}

function registerPart(world, kind, points, constraints, extra) {
  const part = Object.assign({
    id: newPartId(),
    kind: kind,
    points: points,
    constraints: constraints,
    motor: false,
    angle: 0,
  }, extra || {});
  for (const p of points) p.partId = part.id;
  for (const c of constraints) c.partId = part.id;
  world.parts.push(part);
  return part;
}

/* A rigid bar between two points. Long beams are weaker per unit length. */
function makeBeam(world, x1, y1, x2, y2) {
  const a = jointAt(world, x1, y1);
  const b = jointAt(world, x2, y2);
  if (a === b) return null;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 18) return null;
  // a beam that already links these two joints is a duplicate
  for (const c of world.constraints) {
    if (c.kind === 'beam' && ((c.a === a && c.b === b) || (c.a === b && c.b === a))) return null;
  }
  const c = new Constraint(a, b, 'beam', { breakStretch: 3.5 });
  world.addConstraint(c);
  return registerPart(world, 'beam', [a, b], [c], { len: len });
}

/* A heavy square crate, 60x60, corners + edges + diagonals.
   Corners snap to nearby existing joints, so a crate built onto a
   chassis (or a beam built onto a crate) shares the joint. */
function makeBlock(world, cx, cy) {
  const s = 30;
  const pts = [
    jointAt(world, cx - s, cy - s),
    jointAt(world, cx + s, cy - s),
    jointAt(world, cx + s, cy + s),
    jointAt(world, cx - s, cy + s),
  ];
  // crate corners are heavy and jointed
  for (const p of pts) { p.mass = 2; p.invMass = p.pinned ? 0 : 1 / 2; p.radius = 4; p.joint = true; }
  const cons = [];
  const link = (i, j) => {
    const c = new Constraint(pts[i], pts[j], 'strut', {});
    world.addConstraint(c);
    cons.push(c);
  };
  link(0, 1); link(1, 2); link(2, 3); link(3, 0); link(0, 2); link(1, 3);
  return registerPart(world, 'block', pts, cons, { cx: cx, cy: cy, size: s * 2 });
}

/* A wheel that rolls. The centre point carries the collision radius;
   the motor flag makes it drive when it touches the ground. */
function makeWheel(world, cx, cy) {
  const c = new PhysPoint(cx, cy, { mass: 3, radius: 22, joint: true, rolling: true });
  world.addPoint(c);
  return registerPart(world, 'wheel', [c], [], { radius: 22 });
}

/* A bouncy ball. */
function makeBall(world, cx, cy) {
  const p = new PhysPoint(cx, cy, { mass: 1.5, radius: 14, bouncy: true, restitution: 0.55 });
  world.addPoint(p);
  return registerPart(world, 'ball', [p], [], { radius: 14 });
}

/* A flexible link: only stops the ends getting further apart. */
function makeRope(world, x1, y1, x2, y2) {
  const a = jointAt(world, x1, y1);
  const b = jointAt(world, x2, y2);
  if (a === b) return null;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 18) return null;
  const c = new Constraint(a, b, 'rope', { breakStretch: Infinity });
  world.addConstraint(c);
  return registerPart(world, 'rope', [a, b], [c], { len: len });
}

/* A bouncy link that stretches and pulls back. */
function makeSpring(world, x1, y1, x2, y2) {
  const a = jointAt(world, x1, y1);
  const b = jointAt(world, x2, y2);
  if (a === b) return null;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 18) return null;
  const c = new Constraint(a, b, 'spring', { breakStretch: 25 });
  world.addConstraint(c);
  return registerPart(world, 'spring', [a, b], [c], { len: len });
}

/* Toggle the motor on the wheel nearest (x, y). Returns the wheel or null. */
function toggleMotorAt(world, x, y) {
  let best = null;
  let bestD = 46;
  for (const part of world.parts) {
    if (part.kind !== 'wheel') continue;
    const p = part.points[0];
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = part; }
  }
  if (best) best.motor = !best.motor;
  return best;
}

/* The part whose points or links are nearest (x, y), within radius. */
function partAt(world, x, y, radius) {
  let best = null;
  let bestD = radius;
  for (const part of world.parts) {
    for (const p of part.points) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = part; }
    }
    for (const c of part.constraints) {
      const d = distToSegment(x, y, c.a.x, c.a.y, c.b.x, c.b.y);
      if (d < bestD) { bestD = d; best = part; }
    }
  }
  return best;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 0.0001;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/* Delete a whole part: its constraints, then points that nothing else uses. */
function deletePart(world, part) {
  if (!part) return;
  world.constraints = world.constraints.filter((c) => c.partId !== part.id);
  for (const p of part.points) {
    const stillUsed = world.constraints.some((c) => c.a === p || c.b === p);
    const shared = world.parts.some((q) => q !== part && q.points.indexOf(p) !== -1);
    if (!stillUsed && !shared) {
      world.points = world.points.filter((q) => q !== p);
    }
  }
  world.parts = world.parts.filter((q) => q !== part);
}

/* Motor drive: a motorized wheel touching the ground pushes itself forward.
   Called once per frame from the game loop. */
function driveMotors(world, enabled) {
  if (!enabled) return;
  for (const part of world.parts) {
    if (part.kind !== 'wheel' || !part.motor) continue;
    const p = part.points[0];
    if (!p.grounded) continue;
    p.addForce(0.30, 0);
    part.angle += 0.12;
  }
}

/* Roll visual: wheels spin with their horizontal speed. */
function updateWheelAngles(world) {
  for (const part of world.parts) {
    if (part.kind !== 'wheel') continue;
    const p = part.points[0];
    const vx = p.x - p.px;
    part.angle += vx / part.radius;
  }
}
