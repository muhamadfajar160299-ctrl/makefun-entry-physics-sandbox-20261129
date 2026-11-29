'use strict';
/* Input — mouse and keyboard for building.
   Tools: beam/rope/spring drag between two points (snapping to joints),
   block/wheel/ball click to place, motor click to toggle, move drags a
   part, eraser (or right-click) deletes a part. */

class InputHandler {
  constructor(game) {
    this.game = game;
    this.canvas = game.canvas;
    this.tool = 'beam';
    this.dragging = null;   // {kind, x1, y1, part, point}
    this.preview = null;    // {x1, y1, x2, y2} shown while dragging a link
    this.mouse = { x: 0, y: 0, down: false };
    this.bind();
  }

  setTool(tool) {
    this.tool = tool;
    this.dragging = null;
    this.preview = null;
    document.querySelectorAll('.tool[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === tool);
    });
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onDown(e));
    c.addEventListener('mousemove', (e) => this.onMove(e));
    c.addEventListener('mouseup', (e) => this.onUp(e));
    c.addEventListener('mouseleave', () => this.onUp(null));
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const p = this.toWorld(e);
      const part = partAt(this.game.world, p.x, p.y, 26);
      if (part) {
        deletePart(this.game.world, part);
        this.game.sound.erase();
        this.game.refreshHud();
      }
    });
    document.addEventListener('keydown', (e) => this.onKey(e));
    document.querySelectorAll('.tool[data-tool]').forEach((b) => {
      b.addEventListener('click', () => this.setTool(b.dataset.tool));
    });
    document.getElementById('clear-btn').addEventListener('click', () => {
      this.game.clearAll();
    });
  }

  toWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = this.canvas.width / rect.width;
    const sy = this.canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * sx,
      y: (e.clientY - rect.top) * sy,
    };
  }

  onKey(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const tools = ['beam', 'block', 'wheel', 'rope', 'spring', 'motor', 'ball', 'move', 'eraser'];
    const idx = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].indexOf(e.key);
    if (idx >= 0) { this.setTool(tools[idx]); return; }
    if (e.key === ' ') { e.preventDefault(); this.game.toggleRunning(); }
    else if (e.key === 'w' || e.key === 'W') { this.game.toggleWind(); }
    else if (e.key === 'q' || e.key === 'Q') { this.game.doQuake(); }
    else if (e.key === 'r' || e.key === 'R') { this.game.resetChallenge(); }
    else if (e.key === 'Escape') { this.game.showMenu(); }
  }

  onDown(e) {
    if (e.button === 2) return; // right-click handled by contextmenu
    const p = this.toWorld(e);
    this.mouse.down = true;
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.game.sound.ensure();
    const world = this.game.world;

    if (this.tool === 'beam' || this.tool === 'rope' || this.tool === 'spring') {
      this.dragging = { kind: this.tool, x1: p.x, y1: p.y };
      this.preview = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else if (this.tool === 'block') {
      makeBlock(world, p.x, p.y);
      this.game.sound.place();
      this.game.refreshHud();
    } else if (this.tool === 'wheel') {
      makeWheel(world, p.x, p.y);
      this.game.sound.place();
      this.game.refreshHud();
    } else if (this.tool === 'ball') {
      makeBall(world, p.x, p.y);
      this.game.sound.place();
      this.game.refreshHud();
    } else if (this.tool === 'motor') {
      const w = toggleMotorAt(world, p.x, p.y);
      if (w) {
        this.game.sound.motor();
        this.game.refreshHud();
      }
    } else if (this.tool === 'eraser') {
      const part = partAt(world, p.x, p.y, 26);
      if (part) {
        deletePart(world, part);
        this.game.sound.erase();
        this.game.refreshHud();
      }
    } else if (this.tool === 'move') {
      const part = partAt(world, p.x, p.y, 30);
      if (part) {
        // grab the nearest point of the part and drag it
        let best = null;
        let bestD = 1e9;
        for (const pt of part.points) {
          const d = Math.hypot(pt.x - p.x, pt.y - p.y);
          if (d < bestD) { bestD = d; best = pt; }
        }
        this.dragging = { kind: 'move', point: best, part: part };
      }
    }
  }

  onMove(e) {
    const p = this.toWorld(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    if (!this.mouse.down) return;
    if (this.dragging && (this.dragging.kind === 'beam' || this.dragging.kind === 'rope' || this.dragging.kind === 'spring')) {
      this.preview = { x1: this.dragging.x1, y1: this.dragging.y1, x2: p.x, y2: p.y };
    } else if (this.dragging && this.dragging.kind === 'move' && this.dragging.point) {
      const pt = this.dragging.point;
      pt.x = p.x;
      pt.y = p.y;
      pt.px = p.x;
      pt.py = p.y;
    }
  }

  onUp(e) {
    if (this.dragging && (this.dragging.kind === 'beam' || this.dragging.kind === 'rope' || this.dragging.kind === 'spring')) {
      const p = e ? this.toWorld(e) : { x: this.mouse.x, y: this.mouse.y };
      const world = this.game.world;
      let made = null;
      if (this.dragging.kind === 'beam') made = makeBeam(world, this.dragging.x1, this.dragging.y1, p.x, p.y);
      else if (this.dragging.kind === 'rope') made = makeRope(world, this.dragging.x1, this.dragging.y1, p.x, p.y);
      else made = makeSpring(world, this.dragging.x1, this.dragging.y1, p.x, p.y);
      if (made) {
        this.game.sound.snap();
        this.game.refreshHud();
      }
    }
    this.dragging = null;
    this.preview = null;
    this.mouse.down = false;
  }
}
