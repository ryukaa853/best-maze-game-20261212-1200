// Keyboard, mouse and touch input, normalised into one small state.
// Movement keys are held-state; action keys are edge-triggered queues the
// main loop drains each frame. Mouse clicks and touches are reported in
// canvas coordinates (the canvas is scaled by CSS, never by backing store).

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = [];
    this.clicks = [];
    this.touchDir = null;
    this.anyGesture = false;

    const moveKeys = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '];
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (moveKeys.includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.push(k);
      this.held.add(k);
      this.anyGesture = true;
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('pointerdown', (e) => {
      this.anyGesture = true;
      const p = this.toCanvas(e);
      if (e.pointerType === 'touch') this.touchStart = p;
      this.clicks.push({ ...p, button: e.button, pointerType: e.pointerType });
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' || !this.touchStart) return;
      const p = this.toCanvas(e);
      const dx = p.x - this.touchStart.x, dy = p.y - this.touchStart.y;
      if (Math.hypot(dx, dy) > 24)
        this.touchDir = Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
    });
    const endTouch = () => { this.touchStart = null; this.touchDir = null; };
    canvas.addEventListener('pointerup', endTouch);
    canvas.addEventListener('pointercancel', endTouch);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  toCanvas(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (this.canvas.width / r.width),
      y: (e.clientY - r.top) * (this.canvas.height / r.height),
    };
  }

  // Current movement intent: -1..1 on each axis, diagonals normalised later.
  moveVector() {
    let x = 0, y = 0;
    if (this.held.has('a') || this.held.has('arrowleft')) x -= 1;
    if (this.held.has('d') || this.held.has('arrowright')) x += 1;
    if (this.held.has('w') || this.held.has('arrowup')) y -= 1;
    if (this.held.has('s') || this.held.has('arrowdown')) y += 1;
    if (x === 0 && y === 0 && this.touchDir) { x = this.touchDir.x; y = this.touchDir.y; }
    return { x, y };
  }

  get dashing() { return this.held.has('shift'); }

  drainPressed() { const out = this.pressed; this.pressed = []; return out; }
  drainClicks() { const out = this.clicks; this.clicks = []; return out; }
}
