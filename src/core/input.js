/** Keyboard, mouse (pointer lock or drag), and touch input. */
const NO_TURN = [0, 0];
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
    this.asking = 0; // tries left at taking the mouse
    this.fireTap = false;
    this.mouseNX = 0; this.mouseNY = 0; this.mouseInside = false;
    this.enabled = false;
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !window.matchMedia('(pointer: fine)').matches;
    this.t = { mx: 0, my: 0, up: false, down: false, boost: false, fire: false, missile: false, roll: false, steer: 0, gas: false, brake: false, hand: false, horn: false };
    this.boostOn = false; // the BOOST button was tapped, and goes on by itself
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      // Alt is held to drift and Ctrl to come down, so the browser must not act on them with another
      // key either: Ctrl+S would save the page. Reloading with Ctrl+R stays the browser's.
      if (this.enabled && (e.altKey || (e.ctrlKey && e.code !== 'KeyR') || ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code))) e.preventDefault();
      if (this.enabled) this.keys.add(e.code); // a key still held after a pause goes on counting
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
    // Not passive: with Ctrl held, to come down, the wheel would otherwise zoom the page. A mouse sends about 100
    // for a notch and a touchpad a stream of small amounts, so they are added up.
    this.scroll = this.scrolled = this.scrollAt = 0;
    window.addEventListener('wheel', (e) => {
      if (!this.enabled || this.isTouch) return;
      e.preventDefault();
      this.scrolled += e.deltaY * (e.deltaMode ? 33 : 1);
      if (Math.abs(this.scrolled) < 50 || e.timeStamp - this.scrollAt < 60) return;
      this.scroll += Math.sign(this.scrolled);
      this.scrolled = 0; this.scrollAt = e.timeStamp;
    }, { passive: false });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false;
      if (e.button === 2) this.mouseAlt = false;
    });
    // Moving the mouse turns the view whether or not the browser has handed the pointer over. Without it
    // the cursor stops at the window's edge, so resting it there goes on turning: see edgeTurn.
    window.addEventListener('mousemove', (e) => {
      this.mouseNX = (e.clientX / innerWidth) * 2 - 1;
      this.mouseNY = (e.clientY / innerHeight) * 2 - 1;
      this.mouseInside = true;
      if (!this.enabled) return;
      if (this.isTouch) return;
      // now and then a browser reports one leap across the screen as the pointer is taken or given back
      if (Math.abs(e.movementX) > innerWidth * 0.4 || Math.abs(e.movementY) > innerHeight * 0.4) return;
      this.lookX += e.movementX; this.lookY += e.movementY;
      this.moved = true;
    });
    document.addEventListener('mouseleave', () => { this.mouseInside = false; });
    document.addEventListener('pointerlockerror', () => this.refused());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) { this.asking = 0; this.lockFailed = false; }
      if (this.onLockChange) this.onLockChange(this.locked);
    });

    if (touchRoot) this.setupTouch(touchRoot);
  }

  requestLock() {
    if (this.isTouch || !this.canvas.requestPointerLock) return;
    this.asking = 8;
    this.ask();
  }
  ask() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {}); // refused() hears of it as well
    } catch (_) { this.refused(); }
  }
  /** For a second or so after Esc the browser will not give the mouse back: keep asking. */
  refused() {
    this.lockFailed = true;
    clearTimeout(this.again);
    if (this.asking > 0) this.asking--;
    if (this.asking > 0) this.again = setTimeout(() => { if (this.enabled && !this.locked && this.asking > 0) this.ask(); }, 250);
  }
  exitLock() { this.asking = 0; clearTimeout(this.again); if (document.pointerLockElement) document.exitPointerLock(); }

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
        const from = looks.get(t.identifier);
        if (from) { this.lookX += (t.clientX - from.x) * 1.6; this.lookY += (t.clientY - from.y) * 1.6; turnBy(t); }
      }
    }, { passive: false });
    window.addEventListener('touchend', (e) => { for (const t of e.changedTouches) { if (t.identifier === stickId) end(); looks.delete(t.identifier); } });
    window.addEventListener('touchcancel', () => { end(); looks.clear(); });

    const looks = new Map(); // the fingers that turn the view, and where each was last
    const turnBy = (t) => looks.set(t.identifier, { x: t.clientX, y: t.clientY });
    look.addEventListener('touchstart', (e) => {
      turnBy(e.changedTouches[0]); e.preventDefault();
    }, { passive: false });

    this.boostButton = root.querySelector('.tb.boost');
    let boostAt = 0;
    const tray = root.querySelector('#powerTray'), opener = root.querySelector('#btnPowers');
    opener.addEventListener('click', () => { tray.hidden = !tray.hidden; opener.ariaExpanded = !tray.hidden; opener.classList.toggle('on', !tray.hidden); });
    root.querySelectorAll('.tb').forEach((b) => {
      const k = b.dataset.t, key = b.dataset.key;
      if (!k && !key) return;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (k) this.t[k] = true;
        if (k === 'boost') boostAt = e.timeStamp;
        if (k === 'down') this.keepBoost(false); // he cannot land while he boosts
        if (k === 'fire' || k === 'beams' || key === 'Digit1') turnBy(e.changedTouches[0]); // the thumb that shoots aims as well
        if (key) { this.keys.add(key); this.pressed.add(key); } // the same as the key on a keyboard
        if (k === 'beams') { this.keys.add('Power:beams'); this.altPressed = true; }
        b.classList.add('active');
        if (k === 'missile') this.pressed.add('TouchMissile');
        if (k === 'roll') this.pressed.add('TouchRoll');
      }, { passive: false });
      const up = (e) => { e.preventDefault(); if (k) this.t[k] = false; if (key) this.keys.delete(key); if (k === 'beams') this.keys.delete('Power:beams'); b.classList.remove('active');
        if (k === 'boost') this.keepBoost(e.type === 'touchend' && e.timeStamp - boostAt < 250 && !this.boostOn); // a tap keeps it on, a second one or a hold ends it
      };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
  }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }
  hit(...codes) { return codes.some((c) => this.pressed.has(c)); }

  get forward() { return (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0) + this.t.my; }
  get strafe() { return (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0) + this.t.mx; }
  get vertical() { return (this.down('Space') || this.t.up ? 1 : 0) - (this.down('KeyC', 'ControlLeft', 'ControlRight') || this.t.down ? 1 : 0); }
  get jump() { return this.hit('Space'); }
  get boost() { return this.down('ShiftLeft', 'ShiftRight') || this.t.boost || this.boostOn; }
  get fire() { return this.mouseFire || this.fireTap || this.t.fire; }
  /** How hard a free cursor resting at the window's edge turns the view, -1 to 1 each way: [across, down]. */
  get edgeTurn() {
    if (!this.enabled || this.isTouch || this.locked || !this.moved || !this.mouseInside) return NO_TURN;
    const push = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.88) / 0.12;
    return [push(this.mouseNX), push(this.mouseNY)];
  }
  // keys 2 and A A / D D are read by the move modules; these two are the touch buttons
  get missile() { return this.hit('TouchMissile'); }
  get rollLeft() { return false; }
  get rollRight() { return this.hit('TouchRoll'); }

  keepBoost(on) { this.boostOn = on; this.boostButton?.classList.toggle('on', on); }
  /** Notches of the mouse wheel since last asked: down is more than 0. */
  takeScroll() { const n = this.scroll; this.scroll = 0; return n; }
  takeLook() { const x = this.lookX, y = this.lookY; this.lookX = 0; this.lookY = 0; return [x, y]; }
  endFrame() { this.pressed.clear(); this.altPressed = false; this.fireTap = false; }
  reset() { this.keepBoost(false); this.moved = false; this.keys.clear(); this.pressed.clear(); this.lookX = this.lookY = this.scroll = this.scrolled = 0; this.mouseFire = this.mouseAlt = this.fireTap = false; Object.keys(this.t).forEach((k) => (this.t[k] = typeof this.t[k] === 'number' ? 0 : false)); }
}
