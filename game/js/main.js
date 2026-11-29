'use strict';
/* Tumbleworks — main game: loop, HUD, title/menu screens, demo scenes
   for screenshots (?shot=bridge|tower|rover|freeplay) and a scripted
   self-test (?selftest=1) that reports into #selftest-result. */

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.world = new World(1280, 720);
    this.sound = new SoundFX();
    this.challenges = new ChallengeManager(this.world, this);
    this.input = new InputHandler(this);
    this.running = false;
    this.speed = 1;
    this.puffs = [];
    this.debris = [];   // wood chips flung off by snapped beams
    this.breaks = 0;    // beams broken this attempt
    this.maxForce = 0;
    this.lastTime = 0;
    this.acc = 0;
    this.world.onBreak = (c) => this.onBeamBreak(c);
    this.bindHud();
    this.input.setTool('beam');
    this.refreshHud();
  }

  /* ---------- HUD + screens ---------- */

  bindHud() {
    document.getElementById('btn-play').addEventListener('click', () => this.toggleRunning());
    document.getElementById('btn-speed').addEventListener('click', () => this.cycleSpeed());
    document.getElementById('btn-wind').addEventListener('click', () => this.toggleWind());
    document.getElementById('btn-quake').addEventListener('click', () => this.doQuake());
    document.getElementById('btn-test').addEventListener('click', () => this.challenges.startTest());
    document.getElementById('btn-reset').addEventListener('click', () => this.resetChallenge());
    document.getElementById('btn-menu').addEventListener('click', () => this.showMenu());
    document.getElementById('btn-start').addEventListener('click', () => {
      document.getElementById('title-screen').classList.add('hidden');
      document.getElementById('menu-screen').classList.remove('hidden');
    });
    document.querySelectorAll('.challenge-card').forEach((b) => {
      b.addEventListener('click', () => this.pickChallenge(b.dataset.mode));
    });
  }

  pickChallenge(mode) {
    document.getElementById('menu-screen').classList.add('hidden');
    this.world.clearParts();
    this.debris = [];
    this.breaks = 0;
    this.challenges.setMode(mode);
    this.setRunning(false);
    this.refreshHud();
  }

  showMenu() {
    this.setRunning(false);
    document.getElementById('menu-screen').classList.remove('hidden');
    this.hideBanner();
  }

  setRunning(v) {
    this.running = v;
    document.getElementById('btn-play').textContent = v ? '⏸ Pause' : '▶ Play';
  }

  toggleRunning() { this.setRunning(!this.running); }

  cycleSpeed() {
    this.speed = this.speed === 1 ? 2 : 1;
    document.getElementById('btn-speed').textContent = 'Speed ' + this.speed + '×';
  }

  toggleWind() {
    this.world.wind = this.world.wind === 0 ? 1 : (this.world.wind === 1 ? -1 : 0);
    const b = document.getElementById('btn-wind');
    b.textContent = this.world.wind === 0 ? 'Wind: off' : (this.world.wind === 1 ? 'Wind: →' : 'Wind: ←');
    b.classList.toggle('on', this.world.wind !== 0);
  }

  doQuake() {
    this.world.startQuake(3);
    this.sound.quake();
    this.setRunning(true);
  }

  resetChallenge() {
    this.world.clearParts();
    this.challenges.setMode(this.challenges.mode);
    this.setRunning(false);
    this.puffs = [];
    this.debris = [];
    this.breaks = 0;
    this.refreshHud();
  }

  clearAll() {
    this.world.clearParts();
    this.challenges.setMode(this.challenges.mode);
    this.setRunning(false);
    this.puffs = [];
    this.debris = [];
    this.breaks = 0;
    this.refreshHud();
  }

  refreshHud() {
    const info = CHALLENGE_INFO[this.challenges.mode];
    document.getElementById('hud-challenge').textContent = info.name;
    document.getElementById('hud-parts').textContent = 'Parts: ' + this.world.parts.length;
    document.getElementById('btn-test').textContent = info.testLabel;
    document.getElementById('hud-progress').textContent = this.challenges.progressText();
    const f = this.maxForce;
    document.getElementById('hud-force').textContent = f > 0 ? 'Peak stress: ' + Math.round(f * 100) + '%' : '';
  }

  showBanner(won, reason, score) {
    const b = document.getElementById('banner');
    b.classList.toggle('fail', !won);
    b.innerHTML =
      '<h2>' + (won ? '🎉 Success!' : '💥 It broke!') + '</h2>' +
      '<p>' + reason + '</p>' +
      (won ? '<p class="score">Score: ' + score + '</p>' : '') +
      '<div class="banner-btns">' +
      '<button id="banner-retry">Try again</button>' +
      '<button id="banner-menu" class="alt">Change challenge</button>' +
      '</div>';
    b.classList.remove('hidden');
    document.getElementById('banner-retry').addEventListener('click', () => this.resetChallenge());
    document.getElementById('banner-menu').addEventListener('click', () => this.showMenu());
  }

  hideBanner() {
    document.getElementById('banner').classList.add('hidden');
  }

  onBeamBreak(c) {
    this.puffs.push({
      x: (c.a.x + c.b.x) / 2,
      y: (c.a.y + c.b.y) / 2,
      age: 0, life: 40,
    });
    // the break is the payoff: fling wood chips off the snap point
    this.breaks++;
    const mx = (c.a.x + c.b.x) / 2;
    const my = (c.a.y + c.b.y) / 2;
    for (let i = 0; i < 6; i++) {
      this.debris.push({
        x: mx, y: my,
        vx: (Math.random() - 0.5) * 4.5,
        vy: -Math.random() * 3 - 1,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        age: 0, life: 55 + Math.random() * 20,
        size: 4 + Math.random() * 5,
      });
    }
    this.sound.breakSound();
  }

  /* ---------- loop ---------- */

  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(100, t - (this.lastTime || t));
    this.lastTime = t;
    if (this.running) {
      this.acc += dt * this.speed;
      const stepMs = 1000 / 60;
      let n = 0;
      while (this.acc >= stepMs && n < 12) {
        this.world.step();
        driveMotors(this.world, this.challenges.phase === 'testing' || this.challenges.mode === 'free');
        updateWheelAngles(this.world);
        this.challenges.update(1 / 60);
        this.acc -= stepMs;
        n++;
      }
      if (n === 12) this.acc = 0;
    }
    // track peak beam stress for the readout
    let peak = 0;
    for (const c of this.world.constraints) {
      if (c.kind === 'beam' && c.stress > peak) peak = c.stress;
    }
    this.maxForce = Math.max(this.maxForce * 0.995, peak);
    // age puffs
    for (const pf of this.puffs) pf.age++;
    this.puffs = this.puffs.filter((pf) => pf.age < pf.life);
    // debris tumbles, falls and fades
    for (const d of this.debris) {
      d.age++;
      d.vy += 0.25;
      d.x += d.vx;
      d.y += d.vy;
      d.rot += d.vr;
      if (d.y > this.world.groundY - 2) {
        d.y = this.world.groundY - 2;
        d.vy *= -0.3;
        d.vx *= 0.7;
      }
    }
    this.debris = this.debris.filter((d) => d.age < d.life);
    // challenge progress for the on-canvas bar (testing phase only)
    const ch = this.challenges;
    let progress = null;
    if (ch.phase === 'testing') {
      if (ch.mode === 'bridge') {
        progress = {
          label: ch.holdTime > 0
            ? 'HOLDING ' + ch.holdTime.toFixed(1) + 's / 5s'
            : 'WEIGHT FALLING…',
          frac: Math.min(1, ch.holdTime / 5),
        };
      } else if (ch.mode === 'tower') {
        progress = ch.world.quakeT > 0
          ? { label: 'QUAKE! HOLD ON', frac: Math.min(1, ch.testTime / 3) }
          : {
              label: 'STANDING ' + ch.observeTime.toFixed(1) + 's / 10s',
              frac: Math.min(1, ch.observeTime / 10),
            };
      } else if (ch.mode === 'rover') {
        progress = {
          label: 'ROLLING ' + Math.round(ch.maxPartX()) + ' / ' + ch.world.flagX + ' TO FLAG',
          frac: Math.min(1, ch.maxPartX() / ch.world.flagX),
        };
      }
    }
    // draw
    drawWorld(this.ctx, this.world, {
      weight: this.challenges.weight,
      puffs: this.puffs,
      preview: this.input.preview,
      camera: this.camera || null,
      progress: progress,
      debris: this.debris,
      stress: this.maxForce,
      breaks: this.breaks,
    });
    this.refreshHud(); // always: the part count must track builds too
  }

  start() {
    requestAnimationFrame((t) => this.frame(t));
  }
}

/* ---------- preset demo scenes (for screenshots + self-test) ---------- */

function buildBridgeScene(game) {
  const w = game.world;
  // a long, deliberately weak bridge across the gap, anchored at BOTH
  // posts: 60px spans, light triangles, two heavy blocks as extra load.
  // The deck must end ON the right post (980) — a deck that runs past it
  // to 1000 is anchored on the left only, sags away from under the weight
  // and the weight falls through empty space.
  const deckY = 600;
  for (let x = 760; x < 980; x += 60) {
    makeBeam(w, x, deckY, Math.min(x + 60, 980), deckY);
  }
  for (let x = 760; x < 980; x += 120) {
    makeBeam(w, x, deckY, x + 60, deckY - 34);
    makeBeam(w, x + 60, deckY, Math.min(x + 120, 980), deckY - 34);
  }
  makeBlock(w, 830, 560);
  makeBlock(w, 920, 560);
}

function buildTowerScene(game) {
  const w = game.world;
  // a tall, slightly leaning tower of blocks and beams
  let y = 600;
  for (let i = 0; i < 5; i++) {
    makeBlock(w, 620 + (i % 2 ? 8 : -6), y);
    y -= 58;
  }
  makeBeam(w, 590, 620, 650, 330);
  makeBeam(w, 650, 620, 590, 330);
  makeBall(w, 700, 200);
}

function buildRoverScene(game) {
  const w = game.world;
  // wide wheelbase + low-slung crate: a top-heavy rover tips over the
  // moment its motors bite, so the load sits low between the wheels
  const wheel1 = makeWheel(w, 280, 590);
  const wheel2 = makeWheel(w, 440, 590);
  // rigid chassis: axle + struts up to the crate's bottom corners
  makeBeam(w, 280, 590, 440, 590);
  makeBeam(w, 280, 590, 330, 550);
  makeBeam(w, 440, 590, 390, 550);
  makeBlock(w, 360, 520);
  if (wheel1) wheel1.motor = true;
  if (wheel2) wheel2.motor = true;
}

function buildFreeplayScene(game) {
  const w = game.world;
  // a block tower on the left
  let y = 600;
  for (let i = 0; i < 3; i++) { makeBlock(w, 300, y); y -= 58; }
  // an A-frame: crate first, then struts to its bottom corners
  makeBlock(w, 220, 450);
  makeBeam(w, 150, 620, 190, 480);
  makeBeam(w, 290, 620, 250, 480);
  // a ball swinging from the crate's bottom-right corner on a rope
  makeRope(w, 250, 480, 320, 570);
  makeBall(w, 320, 590);
  // a tall tower in the middle to fill the frame vertically
  let ty = 600;
  for (let i = 0; i < 3; i++) { makeBlock(w, 640, ty); ty -= 58; }
  makeBeam(w, 610, 620, 670, 426);
  makeBeam(w, 670, 620, 610, 426);
  makeBall(w, 640, 390);
  // a motorized wheel rolling across
  const wheel = makeWheel(w, 520, 580);
  if (wheel) wheel.motor = true;
  // balls dropping in from above
  makeBall(w, 700, 200);
  makeBall(w, 820, 120);
  // a spring from the tower's top corner holding a ball
  makeSpring(w, 330, 454, 420, 380);
  makeBall(w, 420, 400);
  // a beam bridge between two crates on the right, ball balanced on top
  makeBlock(w, 1000, 580);
  makeBlock(w, 1150, 580);
  makeBeam(w, 1030, 550, 1120, 550);
  makeBeam(w, 1030, 550, 1075, 500);
  makeBeam(w, 1120, 550, 1075, 500);
  makeBall(w, 1075, 460);
}

/* Step the simulation synchronously N frames (60fps): world + motors +
   challenges. Used by demo scenes so screenshots show a definite moment
   instead of depending on requestAnimationFrame timing. */
function stepSim(game, n) {
  const w = game.world;
  for (let i = 0; i < n; i++) {
    w.step();
    driveMotors(w, game.challenges.phase === 'testing' || game.challenges.mode === 'free');
    updateWheelAngles(w);
    game.challenges.update(1 / 60);
  }
}

function runDemoScene(game, name) {
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('menu-screen').classList.add('hidden');
  // Optional URL overrides for framing the frozen moment (?zoom=&cx=&cy=&steps=).
  // Defaults below are the tuned framing for each shot.
  const q = new URLSearchParams(window.location.search);
  const num = (key, fb) => {
    const v = q.get(key);
    if (v === null) return fb; // Number(null) is 0 — an absent param must fall back
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  if (name === 'bridge') {
    game.camera = { zoom: num('zoom', 3.6), cx: num('cx', 870), cy: num('cy', 590) };
    game.pickChallenge('bridge');
    buildBridgeScene(game);
    game.challenges.startTest();
    stepSim(game, num('steps', 58)); // peak strain: weight on the sagging deck, beams orange/red
  } else if (name === 'tower') {
    game.camera = { zoom: num('zoom', 2.9), cx: num('cx', 640), cy: num('cy', 500) };
    game.pickChallenge('tower');
    buildTowerScene(game);
    game.challenges.startTest();
    stepSim(game, num('steps', 150)); // mid-quake, tower leaning hard, one beam red
  } else if (name === 'rover') {
    game.camera = { zoom: num('zoom', 2.9), cx: num('cx', 980), cy: num('cy', 585) };
    game.pickChallenge('rover');
    buildRoverScene(game);
    game.challenges.startTest();
    stepSim(game, num('steps', 300)); // rover rolling toward the flag, flag in frame
  } else {
    game.camera = { zoom: num('zoom', 1.24), cx: num('cx', 660), cy: num('cy', 473) };
    game.pickChallenge('free');
    buildFreeplayScene(game);
    game.setRunning(true);
    stepSim(game, num('steps', 15)); // early moment: A-frame crate still upright, balls mid-air, whole build in frame
  }
  // freeze the moment: rAF keeps drawing but no longer advances the sim,
  // so the screenshot shows exactly the scripted step count
  game.setRunning(false);
}

/* ---------- scripted self-test (?selftest=1) ---------- */

function runSelfTest(game) {
  const out = [];
  const ok = (name, cond) => out.push((cond ? 'PASS' : 'FAIL') + ' ' + name);
  try {
    const w = game.world;
    game.pickChallenge('free');
    // every tool places a part
    const n0 = w.parts.length;
    makeBeam(w, 100, 500, 200, 500);
    makeBlock(w, 300, 500);
    const wheel = makeWheel(w, 450, 560);
    makeRope(w, 500, 300, 600, 400);
    makeSpring(w, 650, 300, 750, 400);
    makeBall(w, 800, 300);
    ok('all-tools-place', w.parts.length === n0 + 6);
    toggleMotorAt(w, 450, 560);
    ok('motor-toggle', wheel && wheel.motor === true);
    // run the sim: parts must fall and settle on the ground
    game.setRunning(true);
    for (let i = 0; i < 240; i++) {
      w.step();
      driveMotors(w, true);
      updateWheelAngles(w);
    }
    const settled = w.points.every((p) => p.y <= w.groundY + p.radius + 1);
    ok('sim-settles', settled);
    // a beam under a heavy load must stress and eventually break
    game.pickChallenge('bridge');
    buildBridgeScene(game);
    game.challenges.startTest();
    let maxStress = 0;
    let broke = false;
    for (let i = 0; i < 600; i++) {
      w.step();
      driveMotors(w, true);
      game.challenges.update(1 / 60);
      for (const c of w.constraints) {
        if (c.kind === 'beam') maxStress = Math.max(maxStress, c.stress);
      }
      if (game.challenges.phase === 'lost') { broke = true; break; }
    }
    ok('bridge-stresses', maxStress > 0.25 || (w.peakStrainRatio || 0) > 0.5);
    ok('bridge-can-fail', broke || game.challenges.phase !== 'won');
    // a strong bridge must win: two decks + short spans, anchored at the posts
    game.pickChallenge('bridge');
    const deckY = 600;
    for (let x = 760; x < 980; x += 20) {
      makeBeam(w, x, deckY, x + 20, deckY);
      makeBeam(w, x, deckY - 20, x + 20, deckY - 20);
    }
    for (let x = 760; x < 980; x += 40) {
      makeBeam(w, x, deckY, x + 20, deckY - 20);
      makeBeam(w, x + 20, deckY, x + 40, deckY - 20);
      makeBeam(w, x, deckY - 20, x + 20, deckY);
      makeBeam(w, x + 20, deckY - 20, x + 40, deckY);
    }
    game.challenges.startTest();
    let won = false;
    for (let i = 0; i < 60 * 12; i++) {
      w.step();
      game.challenges.update(1 / 60);
      if (game.challenges.phase === 'won') { won = true; break; }
      if (game.challenges.phase === 'lost') break;
    }
    ok('bridge-strong-wins', won);
    // rover: a motorized rover must reach the flag
    game.pickChallenge('rover');
    buildRoverScene(game);
    game.challenges.startTest();
    let roverWon = false;
    for (let i = 0; i < 60 * 30; i++) {
      w.step();
      driveMotors(w, true);
      updateWheelAngles(w);
      game.challenges.update(1 / 60);
      if (game.challenges.phase === 'won') { roverWon = true; break; }
      if (game.challenges.phase === 'lost') break;
    }
    ok('rover-wins', roverWon);
    // tower: quake runs and the challenge resolves either way
    game.pickChallenge('tower');
    buildTowerScene(game);
    game.challenges.startTest();
    for (let i = 0; i < 60 * 16; i++) {
      w.step();
      game.challenges.update(1 / 60);
      if (game.challenges.phase === 'won' || game.challenges.phase === 'lost') break;
    }
    ok('tower-resolves', game.challenges.phase === 'won' || game.challenges.phase === 'lost');
  } catch (e) {
    out.push('FAIL exception: ' + e.message);
  }
  const text = 'SELFTEST ' + out.join(' | ');
  const el = document.getElementById('selftest-result');
  el.textContent = text;
  el.classList.remove('hidden');
  document.title = text;
}

/* ---------- boot ---------- */

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  window.__game = game;
  game.start();
  const params = new URLSearchParams(window.location.search);
  if (params.get('selftest') === '1') {
    runSelfTest(game);
  } else if (params.get('shot')) {
    runDemoScene(game, params.get('shot'));
  }
});
