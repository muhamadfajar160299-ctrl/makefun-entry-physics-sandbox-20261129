'use strict';
/* Challenges — Bridge, Tower, Rover and Free Play.
   Each challenge has a build phase, a test phase and a win/fail banner
   with a score. The manager only reads the world; it never fakes a result. */

const CHALLENGE_INFO = {
  free:   { name: 'Free Play', testLabel: 'Test' },
  bridge: { name: 'Bridge Challenge', testLabel: 'Drop the weight' },
  tower:  { name: 'Tower Challenge', testLabel: 'Quake!' },
  rover:  { name: 'Rover Challenge', testLabel: 'Go!' },
};

class ChallengeManager {
  constructor(world, game) {
    this.world = world;
    this.game = game;             // back-reference for banners + sound
    this.mode = 'free';
    this.phase = 'build';         // 'build' | 'testing' | 'won' | 'lost'
    this.testTime = 0;
    this.holdTime = 0;
    this.weight = null;           // bridge weight {x,y,radius,vy}
    this.towerHeightAtQuake = 0;
    this.observeTime = 0;
    this.score = 0;
    this.reason = '';
    this.roverStartX = 0;
  }

  setMode(mode) {
    this.mode = mode;
    this.phase = 'build';
    this.testTime = 0;
    this.holdTime = 0;
    this.weight = null;
    this.towerHeightAtQuake = 0;
    this.observeTime = 0;
    this.score = 0;
    this.reason = '';
    const w = this.world;
    w.gap = null;
    w.flagX = null;
    w.quakeT = 0;
    w.anchors = [];
    if (mode === 'bridge') {
      w.gap = [760, 980];
      // pinned anchor posts at the cliff edges: beams snap to these and
      // the bridge hangs from them instead of floating in mid-air
      const a1 = new PhysPoint(760, 600, { pinned: true, joint: true, radius: 5 });
      const a2 = new PhysPoint(980, 600, { pinned: true, joint: true, radius: 5 });
      w.addPoint(a1);
      w.addPoint(a2);
      w.anchors = [a1, a2];
    }
    if (mode === 'rover') w.flagX = 1150;
    this.game.hideBanner();
  }

  startTest() {
    if (this.phase !== 'build') return;
    if (this.mode === 'free') {
      this.game.setRunning(true);
      return;
    }
    this.phase = 'testing';
    this.testTime = 0;
    this.holdTime = 0;
    this.game.setRunning(true);
    if (this.mode === 'bridge') {
      // a REAL heavy weight: a physics point that falls, lands on the
      // bridge and loads it — if the bridge breaks, it falls through
      this.weight = new PhysPoint(870, 120, { mass: 8, radius: 26 });
      this.world.addPoint(this.weight);
      this.game.sound.drop();
    } else if (this.mode === 'tower') {
      this.towerHeightAtQuake = this.towerHeight();
      this.world.startQuake(3);
      this.game.sound.quake();
    } else if (this.mode === 'rover') {
      this.roverStartX = this.maxPartX();
    }
  }

  towerHeight() {
    let minY = this.world.groundY;
    for (const p of this.world.points) {
      if (p.y < minY) minY = p.y;
    }
    return this.world.groundY - minY;
  }

  maxPartX() {
    let mx = 0;
    for (const p of this.world.points) {
      if (p.x > mx) mx = p.x;
    }
    return mx;
  }

  /* Score: fewer parts and less time is better. */
  computeScore() {
    const parts = this.world.parts.length;
    const s = 1000 - parts * 12 - Math.round(this.testTime) * 5;
    return Math.max(100, s);
  }

  update(dt) {
    if (this.phase !== 'testing') return;
    this.testTime += dt;

    if (this.mode === 'bridge') this.updateBridge(dt);
    else if (this.mode === 'tower') this.updateTower(dt);
    else if (this.mode === 'rover') this.updateRover(dt);

    // hard timeout: 40 seconds of testing is enough
    if (this.phase === 'testing' && this.testTime > 40) {
      this.lose('Time ran out — the challenge was not completed.');
    }
  }

  updateBridge(dt) {
    const w = this.weight;
    if (!w) return;
    const vy = w.y - w.py;
    const overGap = w.x > this.world.gap[0] && w.x < this.world.gap[1];
    // held: essentially stationary over the gap and not yet fallen through.
    // The deck may sag under the load, so "held" is about not moving,
    // not about staying above an arbitrary line.
    if (overGap && Math.abs(vy) < 0.8 && w.y < this.world.groundY + 30) {
      this.holdTime += dt;
      if (this.holdTime >= 5) {
        this.win('The bridge held the 10-tonne weight for 5 seconds!');
      }
    } else {
      this.holdTime = 0;
    }
    // fell through the gap
    if (w.y > this.world.groundY + 30) {
      this.lose('The weight crashed through the gap — the bridge gave way.');
    }
  }

  updateTower(dt) {
    if (this.world.quakeT > 0) return; // still shaking
    this.observeTime += dt;
    const h = this.towerHeight();
    const kept = this.towerHeightAtQuake > 0 ? h / this.towerHeightAtQuake : 0;
    if (this.observeTime >= 10) {
      if (h >= 120 && kept >= 0.5) {
        this.win('Your tower stood through the quake — ' + Math.round(h) + 'px tall, ' +
          Math.round(kept * 100) + '% of its height kept!');
      } else {
        this.lose('The tower crumbled to ' + Math.round(h) + 'px (' +
          Math.round(kept * 100) + '% of its height kept). Build sturdier!');
      }
    }
  }

  updateRover(dt) {
    const mx = this.maxPartX();
    if (mx >= this.world.flagX - 12) {
      this.win('The rover reached the flag in ' + this.testTime.toFixed(1) + ' seconds!');
    }
  }

  win(reason) {
    this.phase = 'won';
    this.score = this.computeScore();
    this.reason = reason;
    this.game.showBanner(true, reason, this.score);
    this.game.sound.success();
  }

  lose(reason) {
    this.phase = 'lost';
    this.score = 0;
    this.reason = reason;
    this.game.showBanner(false, reason, 0);
    this.game.sound.fail();
  }

  progressText() {
    if (this.mode === 'free') return 'Build anything. Break it. Rebuild it.';
    if (this.phase === 'build') {
      if (this.mode === 'bridge') return 'Build across the gap, then press “Drop the weight”.';
      if (this.mode === 'tower') return 'Build your tower, then press “Quake!”.';
      if (this.mode === 'rover') return 'Build a rover with motorized wheels, then press “Go!”.';
    }
    if (this.phase === 'testing') {
      if (this.mode === 'bridge') {
        return this.holdTime > 0
          ? 'Holding… ' + this.holdTime.toFixed(1) + 's / 5s'
          : 'Weight is falling…';
      }
      if (this.mode === 'tower') {
        if (this.world.quakeT > 0) return 'Quake shaking… hold on!';
        return 'Standing… ' + this.observeTime.toFixed(1) + 's / 10s';
      }
      if (this.mode === 'rover') {
        return 'Rolling… ' + Math.round(this.maxPartX()) + ' / ' + this.world.flagX + ' to the flag';
      }
    }
    if (this.phase === 'won') return 'Challenge complete! Score ' + this.score;
    if (this.phase === 'lost') return 'Failed — build stronger and retry.';
    return '';
  }
}
