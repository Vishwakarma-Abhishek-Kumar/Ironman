import '../dash.css';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RAD = Math.PI / 180;
const SWEEP = 270, FROM = -135; // the dial runs from lower left, over the top, to lower right
const HELD = ['gas', 'brake', 'hand', 'horn', 'fire', 'missile'];

/** How the drawn controls turn, in degrees at full lock: what is seen, and how far a thumb goes round for it. */
const CAR = { seen: 110, round: 110 }, BARS = { seen: 26, round: 55 };

/** A thumb put down at (ox, oy) from the middle of a wheel of radius R, which stands at v (-1..1, + = left). */
export const grab = (ox, oy, R, v) => ({ x0: ox, y0: oy, x: ox, y: oy, R, v, way: '' });

/**
 * The thumb moved on to (ox, oy). Up or down one side of the rim takes the wheel round with it; anything
 * else counts sideways only, so right is right even under the hub, where the rim itself would go left.
 */
export function pull(g, ox, oy, round) {
  if (!g.way) {
    const dx = Math.abs(ox - g.x0), dy = Math.abs(oy - g.y0), side = Math.abs(g.x0);
    if (dx * dx + dy * dy < 25) return g.v;
    const onRim = side > g.R * 0.5 && side > Math.abs(g.y0) && Math.hypot(g.x0, g.y0) < g.R * 1.5;
    g.way = onRim && dy > dx ? 'round' : 'across';
  }
  let right;
  if (g.way === 'round') {
    const near = g.R * 0.3; // so close to the hub a hair's breadth would be half a turn
    right = Math.hypot(ox, oy) < near || Math.hypot(g.x, g.y) < near ? 0 : Math.atan2(g.x * oy - g.y * ox, g.x * ox + g.y * oy) / (round * RAD);
  } else right = (ox - g.x) / Math.max(62, g.R * 0.9);
  g.x = ox; g.y = oy;
  g.v = clamp(g.v - right, -1.2, 1.2); // a little past the lock, no more, so turning back answers at once
  return g.v;
}

/** Gentle about the middle, full at the ends. */
export const eased = (v) => { const c = clamp(v, -1, 1); return c * (0.72 + 0.28 * Math.abs(c)); };

/** Let go, the wheel runs back to straight in just under half a second. */
export const spring = (v, dt) => { const n = v * Math.exp(-dt * 11); return Math.abs(n) < 0.005 ? 0 : n; };

const WHEEL = `<svg class="dash-wheel" viewBox="-100 -100 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="dashRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5468"/><stop offset=".5" stop-color="#232b3b"/><stop offset="1" stop-color="#141a28"/></linearGradient>
    <linearGradient id="dashSpoke" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d687e"/><stop offset="1" stop-color="#252d3f"/></linearGradient>
    <linearGradient id="dashGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c8"/><stop offset=".45" stop-color="#e5b768"/><stop offset="1" stop-color="#9a6526"/></linearGradient>
  </defs>
  <path d="M-80 -13C-56 -16 -40 -22 -28 -24L28 -24C40 -22 56 -16 80 -13L80 9C58 9 42 14 30 24L15 34 12 82 -12 82 -15 34 -30 24C-42 14 -58 9 -80 9Z" fill="url(#dashSpoke)" stroke="#0b111f" stroke-width="2"/>
  <circle r="84" fill="none" stroke="#080d18" stroke-width="25"/>
  <circle r="84" fill="none" stroke="url(#dashRim)" stroke-width="21"/>
  <circle r="90.5" fill="none" stroke="#8c9ab5" stroke-opacity=".55" stroke-width="1.6"/>
  <circle r="75.5" fill="none" stroke="#c6d2e8" stroke-opacity=".5" stroke-width="1.2" stroke-dasharray="4 3.2"/>
  <path d="M-10 -94.6A95 95 0 0 1 10 -94.6L8 -73.6A74 74 0 0 0 -8 -73.6Z" fill="url(#dashGold)"/>
  <circle r="29" fill="#111a2e" stroke="url(#dashGold)" stroke-width="2.6"/>
  <path d="M-17 -12H-7.5L0 5 7.5 -12H17L0 18Z" fill="url(#dashGold)"/>
</svg>`;

const BAR = `<svg class="dash-wheel" viewBox="-100 -100 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="dashRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4ebf7"/><stop offset=".5" stop-color="#8b98b0"/><stop offset="1" stop-color="#465067"/></linearGradient>
    <linearGradient id="dashGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0c8"/><stop offset=".45" stop-color="#e5b768"/><stop offset="1" stop-color="#9a6526"/></linearGradient>
  </defs>
  <g fill="none" stroke-linecap="round">
    <path d="M-46 -8L-60 -46M46 -8L60 -46" stroke="#0b111f" stroke-width="7"/><path d="M-46 -8L-60 -46M46 -8L60 -46" stroke="#76839c" stroke-width="3.6"/>
    <path d="M-88 -4C-74 -14 -62 -15 -50 -10M88 -4C74 -14 62 -15 50 -10" stroke="#0b111f" stroke-width="8"/><path d="M-88 -4C-74 -14 -62 -15 -50 -10M88 -4C74 -14 62 -15 50 -10" stroke="#c3cee0" stroke-width="4"/>
    <path d="M-84 20C-62 8 -46 2 -30 8L-16 18H16L30 8C46 2 62 8 84 20" stroke="#0b111f" stroke-width="16"/>
    <path d="M-84 20C-62 8 -46 2 -30 8L-16 18H16L30 8C46 2 62 8 84 20" stroke="url(#dashRim)" stroke-width="11"/>
    <path d="M-88 22L-58 7M88 22L58 7" stroke="#0b111f" stroke-width="23"/><path d="M-88 22L-58 7M88 22L58 7" stroke="#2c3548" stroke-width="18"/>
    <path d="M-88 22L-58 7M88 22L58 7" stroke="#69758d" stroke-width="16" stroke-linecap="butt" stroke-dasharray="1.6 4"/>
  </g>
  <ellipse cx="-66" cy="-55" rx="20" ry="13" fill="#9fb6d6" stroke="#1a2336" stroke-width="5"/><ellipse cx="66" cy="-55" rx="20" ry="13" fill="#9fb6d6" stroke="#1a2336" stroke-width="5"/>
  <path d="M-78 -57L-66 -64M54 -57L66 -64" stroke="#e9f2ff" stroke-width="3" fill="none"/>
  <circle cy="16" r="27" fill="#111a2e" stroke="url(#dashGold)" stroke-width="2.6"/>
  <path d="M-15 5H-6.5L0 20 6.5 5H15L0 32Z" fill="url(#dashGold)"/>
</svg>`;

const TOUCH = `
  <div class="dash-steer" data-d="steer" aria-label="Steer"><div class="dash-hub"></div></div>
  <button class="dash-ped gas" data-d="gas" type="button"><i></i><b>GAS</b></button>
  <button class="dash-ped brake" data-d="brake" type="button"><i></i><b>BRAKE<small>REVERSE</small></b></button>
  <button class="tb dash-fire" data-d="fire" type="button">FIRE</button>
  <button class="tb dash-msl" data-d="missile" type="button"><svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27" pathLength="100"/></svg>MSL</button>
  <button class="tb dash-small out" data-d="out" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4H5v16h8M10 12h10M16.5 8.5 20 12l-3.5 3.5"/></svg>GET OUT</button>
  <button class="tb dash-small horn" data-d="horn" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l8 4V6l-8 4zM18.5 9a4.5 4.5 0 0 1 0 6"/></svg>HORN</button>
  <button class="tb dash-small hand" data-d="hand" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><path d="M12 8.6v4M12 15.3v.1M3.6 6a10.5 10.5 0 0 0 0 12M20.4 6a10.5 10.5 0 0 1 0 12"/></svg>HAND</button>`;

const KEYS = [['W', 'Gas'], ['S', 'Brake · Reverse'], ['A D', 'Steer'], ['Space', 'Handbrake'], ['Q', 'Horn'], ['Mouse', 'Look around'], ['Left-click', 'Fire'], ['Right-click', 'Missile'], ['F', 'Get out']]
  .map(([k, what]) => `<div><span class="hk-keys">${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${what}</span></div>`).join('');

const spot = (deg, r) => { const a = (deg - 90) * RAD; return `${(100 + Math.cos(a) * r).toFixed(2)} ${(100 + Math.sin(a) * r).toFixed(2)}`; };
const arc = (r, a, b) => `M${spot(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${spot(b, r)}`;
const REV_R = 91, RED_AT = 0.87; // the last stretch of the rev arc is red

function face(top) {
  let thin = '', bold = '', words = '';
  for (let v = 0; v <= top; v += 10) {
    const a = FROM + (v / top) * SWEEP, big = v % 40 === 0;
    if (big) {
      const [x, y] = spot(a, 62).split(' ');
      bold += `M${spot(a, 84)}L${spot(a, 74)}`; words += `<text x="${x}" y="${y}" dy=".35em">${v}</text>`;
    } else if (v % 20 === 0 || top <= 160) thin += `M${spot(a, 84)}L${spot(a, 78)}`;
  }
  const red = FROM + SWEEP * RED_AT;
  return `<circle class="df-back" cx="100" cy="100" r="98"/><path class="df-rev" d="${arc(REV_R, FROM, red - 1)}"/><path class="df-rev red" d="${arc(REV_R, red + 1, FROM + SWEEP)}"/>
    <path class="df-thin" d="${thin}"/><path class="df-bold" d="${bold}"/>${words}`;
}

const topOf = (kit) => (kit.kind === 'scooter' ? 120 : kit.kind === 'motorbike' ? 160 : kit.type === 2 ? 200 : 240);

/** The driver's instruments, and on a touch screen his wheel, pedals and buttons. */
export class Dash {
  constructor(input) {
    this.input = input;
    this.shown = false;
    this.hud = document.getElementById('hud');
    this.touch = document.getElementById('touch');

    const dial = (this.dial = document.createElement('div'));
    dial.className = 'dash-dial'; dial.hidden = true;
    dial.innerHTML = `<div class="dash-face"><svg class="df" viewBox="0 0 200 200" aria-hidden="true"><g></g><path class="df-lit" d="${arc(REV_R, FROM, FROM + SWEEP)}" pathLength="270" stroke-dasharray="0 999"/></svg>
      <svg class="df-needle" viewBox="0 0 200 200" aria-hidden="true"><path d="M97.4 78 99 21h2l1.6 57Z"/></svg><b class="dash-gear">N</b><span class="dash-kmh mono">0</span><small>KM/H</small></div>
      <div class="dash-state"><span class="dash-name"></span><div class="dash-bar"><i></i></div></div><div class="wpn dash-ready">MISSILE</div>`;
    const q = (s) => dial.querySelector(s);
    this.el = { scale: q('.df g'), lit: q('.df-lit'), needle: q('.df-needle'), gear: q('.dash-gear'), kmh: q('.dash-kmh'), name: q('.dash-name'), state: q('.dash-state'), bar: q('.dash-bar i'), ready: q('.dash-ready') };
    const over = document.getElementById('banner'); // the messages, the red edge and the arrest screen go on top
    over.before(dial);

    this.keys = document.createElement('div');
    this.keys.className = 'hud-keys dash-keys'; this.keys.hidden = true;
    this.keys.setAttribute('aria-label', 'Driving controls');
    this.keys.innerHTML = KEYS;
    over.before(this.keys);

    this.pad = document.createElement('div');
    this.pad.className = 'dash-touch'; this.pad.hidden = true;
    this.pad.innerHTML = TOUCH;
    this.touch.append(this.pad);
    this.hub = this.pad.querySelector('.dash-hub');
    this.ring = this.pad.querySelector('.dash-msl circle');
    this.msl = this.pad.querySelector('.dash-msl');
    this.knob = {};
    this.pad.querySelectorAll('[data-d]').forEach((b) => { this.knob[b.dataset.d] = b; });

    this.fingers = new Map(); // pointer id -> what it holds
    this.count = { steer: 0, gas: 0, brake: 0, hand: 0, horn: 0, fire: 0, missile: 0, out: 0 };
    this.grip = null; this.gripId = -1;
    this.v = 0; // where the drawn wheel stands, + = left
    this.last = {};
    this.zero();

    this.pad.addEventListener('pointerdown', (e) => this.press(e));
    this.pad.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no long-press menu, no made-up mouse clicks
    this.pad.addEventListener('contextmenu', (e) => e.preventDefault());
    // heard at the window, so a finger lifted after the controls have gone still counts
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.lift(e.pointerId, e));
    window.addEventListener('pointercancel', (e) => this.lift(e.pointerId, null));
    this.pad.addEventListener('lostpointercapture', (e) => this.lift(e.pointerId, null));
    window.addEventListener('blur', () => this.letGo());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.letGo(); });
  }

  /** kit: a driveKit. opts: { onOut, touch (default: this device's), top (km/h at the end of the dial) }. */
  show(kit, opts = {}) {
    this.letGo();
    this.onOut = opts.onOut || null;
    this.byTouch = opts.touch ?? this.input.isTouch;
    const two = kit.kind === 'scooter' || kit.kind === 'motorbike', top = opts.top || topOf(kit);
    this.how = two ? BARS : CAR;
    if (this.two !== two) { this.two = two; this.hub.innerHTML = two ? BAR : WHEEL; this.hub.classList.toggle('bars', two); this.wheel = this.hub.firstElementChild; }
    if (this.top !== top) { this.top = top; this.el.scale.innerHTML = face(top); }
    this.last = {};
    this.v = 0; this.angle = 0; this.revs = 0;
    this.shown = true;
    this.name(kit.name || '');
    this.hud.classList.add('driving'); this.touch.classList.add('driving');
    this.dial.hidden = false; this.pad.hidden = !this.byTouch; this.keys.hidden = this.byTouch;
  }

  hide() {
    this.letGo();
    this.shown = false; this.v = 0; this.onOut = null;
    this.hud.classList.remove('driving'); this.touch.classList.remove('driving');
    this.dial.hidden = this.pad.hidden = this.keys.hidden = true;
  }

  zero() { const t = this.input.t; t.steer = 0; for (const k of HELD) t[k] = false; }

  /** Everything up, whatever the fingers are doing. */
  letGo() {
    this.fingers.clear();
    for (const k in this.count) { this.count[k] = 0; this.knob[k].classList.remove('active'); }
    this.grip = null; this.gripId = -1;
    if (this.shown) this.zero();
  }

  hold(k, by) {
    const n = (this.count[k] += by), t = this.input.t;
    this.knob[k].classList.toggle('active', n > 0);
    if (k !== 'steer' && k !== 'out') t[k] = n > 0;
  }

  press(e) {
    const b = e.target.closest('[data-d]');
    if (!b || !this.shown || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (e.isPrimary) this.letGo(); // the first finger down: any other still on the list was lost by the browser
    const k = b.dataset.d;
    if (k === 'steer') {
      if (this.grip) return; // one thumb on the wheel
      const r = this.hub.getBoundingClientRect();
      this.cx = r.left + r.width / 2; this.cy = r.top + r.height / 2;
      this.grip = grab(e.clientX - this.cx, e.clientY - this.cy, r.width / 2, this.v);
      this.gripId = e.pointerId;
    } else if (k === 'gas' || k === 'brake') {
      this.split = (this.knob.gas.getBoundingClientRect().left + this.knob.brake.getBoundingClientRect().right) / 2;
    } else if (k === 'missile') this.input.pressed.add('TouchMissile');
    else if (k === 'fire') { this.aimX = e.clientX; this.aimY = e.clientY; }
    this.fingers.set(e.pointerId, k);
    this.hold(k, 1);
    try { b.setPointerCapture(e.pointerId); } catch { /* the finger is already up again */ }
  }

  move(e) {
    const k = this.fingers.get(e.pointerId);
    if (!k) return;
    if (k === 'steer') { if (this.grip && e.pointerId === this.gripId) this.v = pull(this.grip, e.clientX - this.cx, e.clientY - this.cy, this.how.round); return; }
    // the thumb that shoots aims as well, as in flight (input.js)
    if (k === 'fire') { this.input.lookX += (e.clientX - this.aimX) * 1.6; this.input.lookY += (e.clientY - this.aimY) * 1.6; this.aimX = e.clientX; this.aimY = e.clientY; return; }
    // a thumb may roll from one pedal to the other without coming up
    if (k !== 'gas' && k !== 'brake') return;
    const over = e.clientX > this.split + 8 ? 'gas' : e.clientX < this.split - 8 ? 'brake' : k;
    if (over !== k) { this.hold(k, -1); this.hold(over, 1); this.fingers.set(e.pointerId, over); }
  }

  lift(id, e) {
    const k = this.fingers.get(id);
    if (!k) return;
    this.fingers.delete(id);
    this.hold(k, -1);
    if (k === 'steer') { this.grip = null; this.gripId = -1; }
    if (k === 'out' && e && this.onOut) {
      const r = this.knob.out.getBoundingClientRect();
      if (e.clientX > r.left - 10 && e.clientX < r.right + 10 && e.clientY > r.top - 10 && e.clientY < r.bottom + 10) this.onOut();
    }
  }

  name(text) { if (this.last.name !== text) { this.last.name = text; this.el.name.textContent = text; } }

  /** s: { kmh, rev, idle, red, gear, harm, steer, gas, brake, hand, name, missile, wanted }. Nothing is written that has not changed. */
  update(dt, s) {
    if (!this.shown) return;
    const L = this.last, el = this.el, t = this.input.t;

    if (this.byTouch) {
      if (this.fingers.size && this.touch.classList.contains('netted')) this.letGo(); // TEAR has taken the buttons' place
      if (!this.grip) this.v = spring(this.v, dt);
      t.steer = eased(this.v);
      for (const k of HELD) t[k] = this.count[k] > 0; // a finger still down after a pause goes on counting
      const goal = -(this.grip || this.v ? clamp(this.v, -1, 1) : s.steer || 0) * this.how.seen;
      this.angle += (goal - this.angle) * (1 - Math.exp(-dt * 30));
      const a = Math.round(this.angle * 5) / 5;
      if (L.a !== a) { L.a = a; this.wheel.style.transform = `rotate(${a}deg)`; }
    }

    const fast = Math.abs(s.kmh || 0), kmh = Math.round(fast);
    if (L.kmh !== kmh) { L.kmh = kmh; el.kmh.textContent = kmh; }
    const n = Math.round((FROM + Math.min(fast / this.top, 1.02) * SWEEP) * 4) / 4;
    if (L.n !== n) { L.n = n; el.needle.style.transform = `rotate(${n}deg)`; }

    const full = s.red > 0 ? clamp((s.rev || 0) / (s.red / RED_AT), 0, 1) : 0;
    this.revs += (full - this.revs) * (1 - Math.exp(-dt * 18));
    const lit = Math.round((this.revs * SWEEP) / 3) * 3, hot = this.revs > RED_AT - 0.02;
    if (L.lit !== lit) { L.lit = lit; el.lit.setAttribute('stroke-dasharray', `${lit} 999`); }
    if (L.hot !== hot) { L.hot = hot; el.lit.classList.toggle('hot', hot); }

    if (L.gear !== s.gear) { L.gear = s.gear; el.gear.textContent = s.gear ?? 'N'; el.gear.classList.toggle('back', s.gear === 'R'); }
    if (s.name) this.name(s.name);

    const well = Math.round((1 - clamp(s.harm || 0, 0, 1)) * 100), state = well <= 28 ? 'bad' : well <= 60 ? 'worn' : '';
    if (L.well !== well) { L.well = well; el.bar.style.transform = `scaleX(${well / 100})`; }
    if (L.state !== state) { L.state = state; el.state.dataset.state = state; }

    const load = Math.round(clamp(s.missile ?? 1, 0, 1) * 20) * 5;
    if (L.load !== load) {
      L.load = load;
      if (this.byTouch) { this.ring.setAttribute('stroke-dasharray', `${load} 999`); this.msl.classList.toggle('empty', load < 100); }
      el.ready.classList.toggle('ready', load === 100);
    }
    const chased = s.wanted > 0;
    if (L.chased !== chased) { L.chased = chased; this.dial.classList.toggle('chased', chased); }
  }
}
