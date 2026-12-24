/** Keyboard, mouse (pointer lock or drag), and touch input. */
export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.mouseFire = false;
    this.mouseAlt = false;
    this.altPressed = false;
    this.locked = false;
    this.lockFailed = false;
    this.fireTap = false;
    this.mouseNX = 0; this.mouseNY = 0; this.mouseInside = false;
    this.enabled = false;
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !window.matchMedia('(pointer: fine)').matches;
    this.t = { mx: 0, my: 0, up: false, down: false, boost: false, fire: false, missile: false, roll: false };
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      // Alt is held to drift, so the browser must not act on it with another key either
      if (this.enabled && (e.altKey || ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      // a lone Alt would otherwise move focus to the browser's menu
      if ((e.code === 'AltLeft' || e.code === 'AltRight') && this.enabled) e.preventDefault();
      this.keys.delete(e.code);
    });
    // Ctrl descends and W flies forward, and Ctrl+W closes the tab: ask first while in play
    window.addEventListener('beforeunload', (e) => { if (this.enabled) e.preventDefault(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseFire = false; this.mouseAlt = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.isTouch) return;
      if (!this.locked) this.requestLock();
      if (e.button === 0) { this.mouseFire = true; this.fireTap = true; }
      if (e.button === 2) { this.mouseAlt = true; this.altPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false;
      if (e.button === 2) this.mouseAlt = false;
    });
    // Without pointer lock the cursor position steers (flight-sim style).
    window.addEventListener('mousemove', (e) => {
      this.mouseNX = (e.clientX / innerWidth) * 2 - 1;
      this.mouseNY = (e.clientY / innerHeight) * 2 - 1;
      this.mouseInside = true;
      if (!this.enabled) return;
      if (this.locked) { this.lookX += e.movementX; this.lookY += e.movementY; }
    });
    document.addEventListener('mouseleave', () => { this.mouseInside = false; });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });

    if (touchRoot) this.setupTouch(touchRoot);
  }

  requestLock() {
    if (this.isTouch || !this.canvas.requestPointerLock) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { this.lockFailed = true; });
    } catch (_) { /* ignore */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  setupTouch(root) {
    const stick = root.querySelector('#stick');
    const knob = root.querySelector('#knob');
    const look = root.querySelector('#lookZone');
    let stickId = null, sx = 0, sy = 0;
    const R = 52;
    stick.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0]; stickId = t.identifier;
      const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      move(t); e.preventDefault();
    }, { passive: false });
    const move = (t) => {
      let dx = t.clientX - sx, dy = t.clientY - sy;
      const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.t.mx = dx / R; this.t.my = -dy / R;
    };
    const end = () => { stickId = null; knob.style.transform = ''; this.t.mx = 0; this.t.my = 0; };
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) move(t);
        if (t.identifier === lookId) { this.lookX += (t.clientX - lx) * 1.6; this.lookY += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: false });
    window.addEventListener('touchend', (e) => { for (const t of e.changedTouches) { if (t.identifier === stickId) end(); if (t.identifier === lookId) lookId = null; } });
    window.addEventListener('touchcancel', () => { end(); lookId = null; });

    let lookId = null, lx = 0, ly = 0;
    look.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0]; lookId = t.identifier; lx = t.clientX; ly = t.clientY; e.preventDefault();
    }, { passive: false });

    root.querySelectorAll('.tb').forEach((b) => {
      const k = b.dataset.t;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.t[k] = true; b.classList.add('active');
        if (k === 'missile') this.pressed.add('TouchMissile');
        if (k === 'roll') this.pressed.add('TouchRoll');
      }, { passive: false });
      const up = (e) => { e.preventDefault(); this.t[k] = false; b.classList.remove('active'); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
  }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }
  hit(...codes) { return codes.some((c) => this.pressed.has(c)); }

  get forward() { return (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0) + this.t.my; }
  get strafe() { return (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0) + this.t.mx; }
  get vertical() { return (this.down('Space') || this.t.up ? 1 : 0) - (this.down('KeyC', 'ControlLeft', 'ControlRight') || this.t.down ? 1 : 0); }
  get boost() { return this.down('ShiftLeft', 'ShiftRight') || this.t.boost; }
  get fire() { return this.mouseFire || this.fireTap || this.t.fire; }
  /** true when the cursor (not pointer lock) is steering */
  get cursorSteer() { return this.enabled && !this.isTouch && !this.locked && this.mouseInside; }
  // keys 2 and A A / D D are read by the move modules; these two are the touch buttons
  get missile() { return this.hit('TouchMissile'); }
  get rollLeft() { return false; }
  get rollRight() { return this.hit('TouchRoll'); }

  takeLook() { const x = this.lookX, y = this.lookY; this.lookX = 0; this.lookY = 0; return [x, y]; }
  endFrame() { this.pressed.clear(); this.altPressed = false; this.fireTap = false; }
  reset() { this.keys.clear(); this.pressed.clear(); this.lookX = this.lookY = 0; this.mouseFire = this.mouseAlt = this.fireTap = false; Object.keys(this.t).forEach((k) => (this.t[k] = typeof this.t[k] === 'number' ? 0 : false)); }
}
