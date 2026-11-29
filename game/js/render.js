'use strict';
/* Rendering — warm paper-and-wood look, flat vector parts with subtle
   canvas-drawn shading. Stress colours beams from wood green to red. */

const PAPER = '#f3e9d2';
const WOOD_DARK = '#8a5a2b';
const WOOD = '#b07f3e';

function stressColor(stress) {
  // 0 = calm green-brown, 0.5 = amber, 1 = red
  const t = Math.max(0, Math.min(1, stress));
  if (t < 0.5) {
    const u = t / 0.5;
    return mixColor([122, 158, 75], [224, 165, 58], u);
  }
  const u = (t - 0.5) / 0.5;
  return mixColor([224, 165, 58], [201, 58, 42], u);
}

function mixColor(a, b, t) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return 'rgb(' + r + ',' + g + ',' + bl + ')';
}

function drawWorld(ctx, world, view) {
  const W = world.width;
  const H = world.height;

  // --- paper background with faint dot grid ---
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  // demo camera: zoom into the action (screenshots only; play stays 1x)
  if (view.camera) {
    ctx.translate(W / 2, H / 2);
    ctx.scale(view.camera.zoom, view.camera.zoom);
    ctx.translate(-view.camera.cx, -view.camera.cy);
  }
  ctx.fillStyle = 'rgba(120, 90, 40, 0.10)';
  for (let x = 20; x < W; x += 40) {
    for (let y = 20; y < world.groundY; y += 40) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // --- sky label for the flag zone ---
  if (world.flagX) drawFlag(ctx, world.flagX, world.groundY);

  // --- ground: wooden planks, with a gap for the bridge challenge ---
  drawGround(ctx, world);

  // --- anchor posts at the bridge gap edges ---
  if (world.anchors) {
    for (const a of world.anchors) {
      ctx.fillStyle = '#6d4420';
      ctx.fillRect(a.x - 5, a.y - 2, 10, world.groundY - a.y + 2);
      ctx.fillStyle = '#ffb63d';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5b3f1a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // --- wind streaks ---
  if (world.wind !== 0) drawWind(ctx, world);

  // --- parts ---
  for (const part of world.parts) {
    drawPart(ctx, part);
  }

  // --- the falling weight (bridge challenge) ---
  if (view.weight) drawWeight(ctx, view.weight);

  // --- break puffs ---
  drawPuffs(ctx, view.puffs || []);

  // --- wood-chip debris from snapped beams ---
  drawDebris(ctx, view.debris || []);

  // --- drag preview ---
  if (view.preview) drawPreview(ctx, view.preview);

  // --- quake shake indicator ---
  if (world.quakeT > 0) {
    ctx.fillStyle = 'rgba(201, 58, 42, 0.9)';
    ctx.font = 'bold 22px Trebuchet MS, Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ QUAKE! ⚠', W / 2, 60);
  }
  ctx.restore();

  // --- screen-space overlays: challenge progress bar, stress + breaks ---
  if (view.progress) drawProgressBar(ctx, view.progress);
  drawStatusChip(ctx, view);
}

function drawGround(ctx, world) {
  const gy = world.groundY;
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(0, gy, world.width, world.height - gy);
  // plank lines
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  for (let x = 0; x < world.width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, world.height);
    ctx.stroke();
  }
  ctx.strokeStyle = '#6d4420';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, gy);
  ctx.lineTo(world.width, gy);
  ctx.stroke();
  // grass strip on top
  ctx.fillStyle = '#7a9e4b';
  ctx.fillRect(0, gy - 5, world.width, 6);
  // gap edges
  if (world.gap) {
    ctx.fillStyle = '#3a2c18';
    ctx.font = 'bold 15px Trebuchet MS, Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GAP — span it!', (world.gap[0] + world.gap[1]) / 2, gy + 34);
  }
}

function drawFlag(ctx, x, gy) {
  ctx.strokeStyle = '#3a2c18';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, gy);
  ctx.lineTo(x, gy - 110);
  ctx.stroke();
  ctx.fillStyle = '#c93a2a';
  ctx.beginPath();
  ctx.moveTo(x, gy - 110);
  ctx.lineTo(x + 52, gy - 94);
  ctx.lineTo(x, gy - 78);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a2c18';
  ctx.font = 'bold 15px Trebuchet MS, Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FLAG', x + 6, gy - 118);
}

function drawWind(ctx, world) {
  ctx.strokeStyle = 'rgba(90, 130, 160, 0.55)';
  ctx.lineWidth = 3;
  const dir = world.wind;
  const t = world.time * 260;
  for (let i = 0; i < 6; i++) {
    const y = 90 + i * 90;
    let x = ((t * (0.6 + i * 0.13) + i * 211) % (world.width + 240)) - 120;
    if (dir < 0) x = world.width - x;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 46 * dir, y);
    ctx.stroke();
  }
}

function drawPart(ctx, part) {
  if (part.kind === 'beam') drawBeam(ctx, part);
  else if (part.kind === 'block') drawBlock(ctx, part);
  else if (part.kind === 'wheel') drawWheel(ctx, part);
  else if (part.kind === 'ball') drawBall(ctx, part);
  else if (part.kind === 'rope') drawRope(ctx, part);
  else if (part.kind === 'spring') drawSpring(ctx, part);
}

function drawBeam(ctx, part) {
  const c = part.constraints[0];
  if (!c || c.broken) return; // a snapped beam is gone: only its debris + puff mark the spot
  const stress = c.stress || 0;
  ctx.strokeStyle = stressColor(stress);
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  // lighter core so the plank reads as wood
  ctx.strokeStyle = 'rgba(255, 240, 200, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  // crack marks on a beam that is close to breaking: the warning is
  // readable in the frame, not just in the colour
  if (stress > 0.6) {
    const dx = c.b.x - c.a.x;
    const dy = c.b.y - c.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.strokeStyle = 'rgba(40, 20, 5, 0.85)';
    ctx.lineWidth = 2;
    const cracks = stress > 0.85 ? [0.3, 0.5, 0.7] : [0.5];
    for (const t of cracks) {
      const cxp = c.a.x + dx * t;
      const cyp = c.a.y + dy * t;
      ctx.beginPath();
      ctx.moveTo(cxp - nx * 5, cyp - ny * 5);
      ctx.lineTo(cxp + nx * 2, cyp + ny * 2);
      ctx.lineTo(cxp - nx * 2, cyp - ny * 2);
      ctx.lineTo(cxp + nx * 5, cyp + ny * 5);
      ctx.stroke();
    }
  }
  drawJoint(ctx, c.a);
  drawJoint(ctx, c.b);
}

function drawJoint(ctx, p) {
  ctx.fillStyle = '#5b3f1a';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6ecd4';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawBlock(ctx, part) {
  const pts = part.points;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = '#c98f4a';
  ctx.fill();
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 3;
  ctx.stroke();
  // cross planks
  ctx.strokeStyle = 'rgba(90, 60, 20, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[2].x, pts[2].y);
  ctx.moveTo(pts[1].x, pts[1].y); ctx.lineTo(pts[3].x, pts[3].y);
  ctx.stroke();
}

function drawWheel(ctx, part) {
  const p = part.points[0];
  const r = part.radius;
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d1d1d';
  ctx.lineWidth = 3;
  ctx.stroke();
  // spokes rotate with the wheel
  ctx.strokeStyle = '#f6ecd4';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const a = part.angle + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(a) * (r - 3), p.y + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  ctx.fillStyle = '#c93a2a';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
  ctx.fill();
  if (part.motor) {
    ctx.fillStyle = '#ffb63d';
    ctx.font = 'bold 13px Trebuchet MS, Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('M', p.x, p.y - r - 8);
  }
}

function drawBall(ctx, part) {
  const p = part.points[0];
  ctx.fillStyle = '#c93a2a';
  ctx.beginPath();
  ctx.arc(p.x, p.y, part.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a1f14';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(p.x - 4, p.y - 5, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawRope(ctx, part) {
  const c = part.constraints[0];
  if (!c) return;
  ctx.strokeStyle = '#4a3312';
  ctx.lineWidth = 3;
  ctx.beginPath();
  // slight sag: quadratic curve through the midpoint, dipped by slack
  const mx = (c.a.x + c.b.x) / 2;
  const my = (c.a.y + c.b.y) / 2;
  const d = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
  const slack = Math.max(0, c.rest - d) * 0.5;
  ctx.moveTo(c.a.x, c.a.y);
  ctx.quadraticCurveTo(mx, my + slack + 6, c.b.x, c.b.y);
  ctx.stroke();
  drawJoint(ctx, c.a);
  drawJoint(ctx, c.b);
}

function drawSpring(ctx, part) {
  const c = part.constraints[0];
  if (!c) return;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const len = Math.hypot(dx, dy) || 0.0001;
  const nx = -dy / len;
  const ny = dx / len;
  const coils = 6;
  ctx.strokeStyle = '#3f6d8a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  for (let i = 1; i < coils; i++) {
    const t = i / coils;
    const off = (i % 2 === 0 ? 1 : -1) * 8;
    ctx.lineTo(c.a.x + dx * t + nx * off, c.a.y + dy * t + ny * off);
  }
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  drawJoint(ctx, c.a);
  drawJoint(ctx, c.b);
}

function drawWeight(ctx, w) {
  ctx.fillStyle = '#555';
  ctx.beginPath();
  ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px Trebuchet MS, Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('10t', w.x, w.y + 5);
}

function drawPuffs(ctx, puffs) {
  for (const pf of puffs) {
    const a = 1 - pf.age / pf.life;
    ctx.fillStyle = 'rgba(120, 90, 40,' + (a * 0.7).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(pf.x, pf.y, 4 + pf.age * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawDebris(ctx, debris) {
  for (const d of debris) {
    const a = Math.max(0, 1 - d.age / d.life);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.fillStyle = 'rgba(138, 90, 43,' + a.toFixed(2) + ')';
    ctx.fillRect(-d.size / 2, -d.size / 4, d.size, d.size / 2);
    ctx.restore();
  }
}

/* Challenge progress bar, top-centre of the canvas (screen space, so it
   reads in screenshots too): a labelled bar that fills as the goal
   advances — holding the weight, standing after the quake, rolling
   toward the flag. */
function drawProgressBar(ctx, prog) {
  const W = 1280;
  const bw = 320;
  const bx = W / 2 - bw / 2;
  const by = 16;
  ctx.font = 'bold 14px Trebuchet MS, Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#3a2c18';
  ctx.fillText(prog.label, W / 2, by + 11);
  ctx.fillStyle = 'rgba(58, 44, 24, 0.55)';
  ctx.fillRect(bx - 2, by + 16, bw + 4, 16);
  ctx.fillStyle = '#efe6cd';
  ctx.fillRect(bx, by + 18, bw, 12);
  const frac = Math.max(0, Math.min(1, prog.frac));
  ctx.fillStyle = frac > 0.8 ? '#c93a2a' : (frac > 0.45 ? '#e0a53a' : '#7a9e4b');
  if (frac > 0) ctx.fillRect(bx, by + 18, bw * frac, 12);
}

/* Top-left status chip: a peak-stress meter plus the break count, so the
   destruction the player caused is visible in the frame. */
function drawStatusChip(ctx, view) {
  const stress = view.stress || 0;
  const breaks = view.breaks || 0;
  const x = 14;
  const y = 16;
  ctx.font = 'bold 13px Trebuchet MS, Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#3a2c18';
  ctx.fillText('PEAK STRESS', x, y);
  ctx.fillStyle = 'rgba(58, 44, 24, 0.55)';
  ctx.fillRect(x - 2, y + 5, 114, 12);
  ctx.fillStyle = '#efe6cd';
  ctx.fillRect(x, y + 7, 110, 8);
  if (stress > 0) {
    ctx.fillStyle = stressColor(stress);
    ctx.fillRect(x, y + 7, 110 * Math.min(1, stress), 8);
  }
  ctx.fillStyle = '#3a2c18';
  ctx.fillText('BREAKS: ' + breaks, x, y + 34);
}

function drawPreview(ctx, pv) {
  ctx.strokeStyle = 'rgba(90, 60, 20, 0.7)';
  ctx.lineWidth = 4;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(pv.x1, pv.y1);
  ctx.lineTo(pv.x2, pv.y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#c93a2a';
  ctx.beginPath();
  ctx.arc(pv.x2, pv.y2, 5, 0, Math.PI * 2);
  ctx.fill();
}
