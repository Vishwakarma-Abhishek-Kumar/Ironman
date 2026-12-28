import { TAKEOFF_MIN } from '../game/player.js';
import * as THREE from 'three';
import { fmtTime } from '../core/util.js';
import { MODES } from '../game/modes.js';

const $ = (id) => document.getElementById(id);
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();

const GOLD = '#ffc52e'; // data shards; energy cells are blue

export class Hud {
  constructor() {
    this.el = {
      mode: $('hudMode'), obj: $('hudObj'), score: $('hudScore'), combo: $('hudCombo'), timer: $('hudTimer'), sub: $('hudSub'),
      suit: $('hudSuit'), hpFill: $('hpFill'), hpText: $('hpText'), enFill: $('enFill'), enText: $('enText'),
      speed: $('hudSpeed'), alt: $('hudAlt'), boost: $('wpnBoost'), missile: $('wpnMissile'),
      banner: $('banner'), vignette: $('vignette'), lockHint: $('lockHint'),
    };
    this.hpBar = this.el.hpFill.closest('.bar');
    this.overlay = $('overlay');
    this.ctx = this.overlay.getContext('2d');
    this.mini = $('minimap');
    this.mctx = this.mini.getContext('2d');
    this.cache = {};
    this.bannerT = 0;
    this.hitT = 0;
    this.killT = 0;
    this.pops = [];
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.overlay.width = innerWidth * dpr;
    this.overlay.height = innerHeight * dpr;
  }

  set(key, el, val) { if (this.cache[key] !== val) { this.cache[key] = val; el.textContent = val; } }
  setW(key, el, pct) { const v = `${pct.toFixed(1)}%`; if (this.cache[key] !== v) { this.cache[key] = v; el.style.width = v; } }

  reset(game) {
    this.cache = {};
    const m = MODES.find((x) => x.id === game.modeId);
    this.set('mode', this.el.mode, m.name + (m.hasDifficulty ? ` · ${game.diff.label}` : ''));
    this.set('suit', this.el.suit, game.player.def.name);
    this.el.timer.classList.remove('warn');
    this.el.banner.classList.remove('show');
    this.el.vignette.style.opacity = 0;
    this.pops = [];
  }

  banner(title, sub) {
    this.el.banner.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    this.el.banner.classList.add('show');
    this.bannerT = 2.2;
  }
  flash(text) { this.banner('', text); this.bannerT = 1.1; }
  popScore(pts, label) { this.pops.push({ text: `+${pts}${label ? '  ' + label : ''}`, t: 1.4 }); }
  damageFlash() { this.hurtPulse = 1; }
  hitMarker(kill) { if (kill) this.killT = 0.35; else this.hitT = 0.15; }

  update(game, dt) {
    const P = game.player;
    const S = P.stats;
    const info = game.mode.hud();
    this.set('obj', this.el.obj, info.objective || '');
    this.set('score', this.el.score, game.score.toLocaleString());
    this.set('combo', this.el.combo, game.mult > 1 ? `×${game.mult} COMBO` : '');
    if (info.timer != null) this.set('timer', this.el.timer, fmtTime(info.timer));
    this.set('sub', this.el.sub, info.sub || '');
    const warn = !!info.warn;
    if (this.cache.warn !== warn) { this.cache.warn = warn; this.el.timer.classList.toggle('warn', warn); }

    const hpPct = (P.hp / S.maxHp) * 100;
    this.setW('hp', this.el.hpFill, hpPct);
    this.set('hpT', this.el.hpText, String(Math.ceil(P.hp)));
    const low = hpPct < 30;
    if (this.cache.low !== low) { this.cache.low = low; this.hpBar.classList.toggle('low', low); }
    this.setW('en', this.el.enFill, (P.energy / S.maxEnergy) * 100);
    this.set('enT', this.el.enText, String(Math.floor(P.energy)));
    const S_ = game.shield;
    const wanted = S_.level ? `${S_.level}|${S_.losing ? Math.ceil(S_.losing) : ''}|${S_.charge}` : '';
    if (this.cache.wanted !== wanted) {
      this.cache.wanted = wanted;
      const el = document.getElementById('wanted');
      el.hidden = !wanted;
      el.classList.toggle('losing', !!S_.losing);
      document.getElementById('wantedStars').textContent = '★'.repeat(S_.level) + '☆'.repeat(3 - S_.level);
      document.getElementById('wantedText').textContent = S_.losing ? `LOSING THEM · ${Math.ceil(S_.losing)}` : 'S.H.I.E.L.D. IS HUNTING YOU';
      document.getElementById('wantedWhy').textContent = S_.charge;
    }

    const power = P.netted ? '' : P.powerless ? (P.overWater ? 'NO POWER · DRIFTING ASHORE' : 'NO POWER · EMERGENCY LANDING')
      : P.energy < TAKEOFF_MIN && P.grounded ? 'POWER DRAINED · COLLECT THE BLUE CELLS'
      : P.energy < S.maxEnergy * 0.25 ? 'LOW POWER · POWER IS DRAINING' : '';
    if (this.cache.pw !== power) {
      this.cache.pw = power;
      const el = document.getElementById('powerWarn');
      el.textContent = power; el.hidden = !power;
    }
    this.set('spd', this.el.speed, String(Math.round(P.speed * 3.6)));
    this.set('alt', this.el.alt, String(Math.round(P.pos.y)));
    const bOn = P.boosting;
    if (this.cache.b !== bOn) { this.cache.b = bOn; this.el.boost.classList.toggle('on', bOn); }
    const mReady = game.missileCd <= 0 && P.energy >= 14;
    if (this.cache.m !== mReady) { this.cache.m = mReady; this.el.missile.classList.toggle('ready', mReady); }

    this.hurtPulse = Math.max(0, (this.hurtPulse || 0) - dt * 2.5);
    const vig = Math.max(this.hurtPulse * 0.9, low ? 0.35 + Math.sin(game.clock * 6) * 0.15 : 0, P.alive ? 0 : 0.8);
    this.el.vignette.style.opacity = vig.toFixed(2);

    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.el.banner.classList.remove('show'); }
    this.hitT -= dt; this.killT -= dt;


    const inp = game.input;
    let hint = '';
    if (!inp.isTouch && !inp.locked) hint = 'MOVE THE MOUSE TO LOOK AROUND';
    if (game.clock > 8) hint = '';
    if (this.cache.lh !== hint) { this.cache.lh = hint; this.el.lockHint.textContent = hint; this.el.lockHint.classList.toggle('show', !!hint); }

    this.drawOverlay(game, dt);
    this.drawMinimap(game);
  }

  drawOverlay(game, dt) {
    const c = this.ctx, dpr = this.dpr;
    const W = this.overlay.width, H = this.overlay.height;
    c.clearRect(0, 0, W, H);
    c.save();
    c.scale(dpr, dpr);
    const w = innerWidth, h = innerHeight;
    const cx = w / 2, cy = h / 2;
    const cam = game.camera;
    const glow = '#' + new THREE.Color(game.player.def.colors.glow).getHexString();

    // markers
    const markers = game.mode.markers ? [...game.mode.markers()] : [];
    // running low: point the way to the closest power cell
    if (game.player.energy < game.player.stats.maxEnergy * 0.35) {
      const cell = game.pickups.nearestPower(game.player.pos);
      if (cell) markers.push({ pos: cell.pos, kind: 'power' });
    }
    if (game.net.threat) markers.push({ pos: game.net.threat, kind: 'net' }); // which way the net is coming from
    cam.getWorldDirection(_d);
    for (const m of markers) {
      _p.copy(m.pos);
      const dist = _p.distanceTo(cam.position);
      const behind = _p.clone().sub(cam.position).dot(_d) < 0;
      _p.project(cam);
      let x = (_p.x * 0.5 + 0.5) * w, y = (-_p.y * 0.5 + 0.5) * h;
      const color = m.kind === 'power' ? '#3d7bff' : m.kind === 'ring' ? '#f0c27a' : m.kind === 'shard' ? GOLD : m.kind === 'boss' ? '#ff8a1a' : '#ff4d5e';
      const onScreen = !behind && x > 20 && x < w - 20 && y > 20 && y < h - 20;
      const minor = m.kind === 'shard' && !m.nearest; // only the nearest shard has a distance and an arrow
      if (minor && (!onScreen || dist > 600)) continue;
      c.shadowColor = 'rgba(30,16,0,.95)'; c.shadowBlur = m.kind === 'shard' ? 4 : 0; // gold on a sunset needs a dark edge
      if (onScreen) {
        c.strokeStyle = color; c.fillStyle = color; c.lineWidth = m.nearest ? 2.5 : 1.5;
        const s = m.kind === 'boss' ? 16 : m.kind === 'ring' ? 12 : minor ? 5 : m.nearest ? 10 : 8;
        c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.stroke();
        if (!minor) {
          if (m.nearest) this.goldText(c, `${Math.round(dist)}m`, x, y + s + 18);
          else { c.font = '600 11px "Exo 2", sans-serif'; c.textAlign = 'center'; c.fillText(`${Math.round(dist)}m`, x, y + s + 14); }
        }
        if (m.e && m.e.hp < m.e.maxHp) {
          const bw = m.kind === 'boss' ? 60 : 28;
          c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(x - bw / 2, y - s - 9, bw, 4);
          c.fillStyle = color; c.fillRect(x - bw / 2, y - s - 9, bw * Math.max(0, m.e.hp / m.e.maxHp), 4);
        }
      } else {
        // edge arrow
        let dx = x - cx, dy = y - cy;
        if (behind) { dx = -dx; dy = -dy; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1; }
        const ang = Math.atan2(dy, dx);
        const rx = w / 2 - 40, ry = h / 2 - 40;
        const t = Math.min(rx / Math.abs(Math.cos(ang) || 1e-3), ry / Math.abs(Math.sin(ang) || 1e-3));
        const ax = cx + Math.cos(ang) * t, ay = cy + Math.sin(ang) * t;
        c.save(); c.translate(ax, ay); c.rotate(ang);
        c.fillStyle = color; c.globalAlpha = m.nearest ? 1 : 0.85; if (m.nearest) c.scale(1.4, 1.4);
        c.beginPath(); c.moveTo(12, 0); c.lineTo(-6, -8); c.lineTo(-2, 0); c.lineTo(-6, 8); c.closePath(); c.fill();
        c.restore();
        if (m.nearest) this.goldText(c, `${Math.round(dist)}m`, ax - Math.cos(ang) * 38, ay - Math.sin(ang) * 26 + 5);
      }
    }

    c.shadowBlur = 0;

    // missile lock
    if (game.lock && game.lock.alive) {
      _p.copy(game.lock.pos).project(cam);
      if (_p.z < 1) {
        const x = (_p.x * 0.5 + 0.5) * w, y = (-_p.y * 0.5 + 0.5) * h;
        const ready = game.missileCd <= 0;
        const s = 22 + Math.sin(game.clock * 10) * 2;
        c.strokeStyle = ready ? '#f0c27a' : 'rgba(240,194,122,.4)'; c.lineWidth = 2;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          c.beginPath(); c.moveTo(x + sx * s, y + sy * (s - 8)); c.lineTo(x + sx * s, y + sy * s); c.lineTo(x + sx * (s - 8), y + sy * s); c.stroke();
        }
        if (ready) { c.fillStyle = '#f0c27a'; c.font = '700 10px "Exo 2", sans-serif'; c.textAlign = 'center'; c.fillText('LOCK', x, y - s - 6); }
      }
    }

    // crosshair
    if (game.player.alive) {
      c.strokeStyle = glow; c.lineWidth = 1.5; c.globalAlpha = 0.9;
      const g = 6, l = 9;
      c.beginPath();
      c.moveTo(cx - g - l, cy); c.lineTo(cx - g, cy);
      c.moveTo(cx + g, cy); c.lineTo(cx + g + l, cy);
      c.moveTo(cx, cy + g); c.lineTo(cx, cy + g + l);
      c.stroke();
      c.beginPath(); c.arc(cx, cy, 1.5, 0, Math.PI * 2); c.fillStyle = glow; c.fill();
      // energy arc
      const P = game.player;
      c.globalAlpha = 0.5;
      c.beginPath(); c.arc(cx, cy, 26, Math.PI * 0.65, Math.PI * 0.65 + Math.PI * 0.7 * (P.energy / P.stats.maxEnergy)); c.stroke();
      c.globalAlpha = 1;
      if (this.killT > 0 || this.hitT > 0) {
        c.strokeStyle = this.killT > 0 ? '#f0c27a' : '#ffffff'; c.lineWidth = 2;
        const k = 10, o = 16;
        c.beginPath();
        c.moveTo(cx - o, cy - o); c.lineTo(cx - o + k, cy - o + k);
        c.moveTo(cx + o, cy - o); c.lineTo(cx + o - k, cy - o + k);
        c.moveTo(cx - o, cy + o); c.lineTo(cx - o + k, cy + o - k);
        c.moveTo(cx + o, cy + o); c.lineTo(cx + o - k, cy + o - k);
        c.stroke();
      }
    }

    // score pops
    c.textAlign = 'center';
    let yy = cy - 60;
    for (const p of this.pops) {
      p.t -= dt;
      c.globalAlpha = Math.max(0, Math.min(1, p.t));
      c.fillStyle = '#f0c27a';
      c.font = '700 15px "Exo 2", sans-serif';
      c.fillText(p.text, cx + 90, yy - (1.4 - p.t) * 30);
      yy -= 20;
    }
    this.pops = this.pops.filter((p) => p.t > 0);
    c.globalAlpha = 1;
    c.restore();
  }

  /** Readable on a sunset and on a pale wall alike. */
  goldText(c, text, x, y) {
    c.font = '700 15px "Exo 2", sans-serif'; c.textAlign = 'center';
    c.shadowBlur = 0; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(30,16,0,.85)';
    c.strokeText(text, x, y); c.fillStyle = '#ffe08a'; c.fillText(text, x, y);
  }

  /** A gold diamond; for the nearest shard, when it is off the map, an arrow at the rim. */
  mapShard(c, x, y, S, turn, nearest) {
    const off = Math.hypot(x, y) > S / 2 - 9;
    if (off && !nearest) return;
    c.save();
    c.fillStyle = GOLD; c.strokeStyle = '#1a1206'; c.lineWidth = 1.5;
    if (off) {
      c.rotate(Math.atan2(y, x)); c.translate(S / 2 - 13, 0);
      c.beginPath(); c.moveTo(11, 0); c.lineTo(-6, -9); c.lineTo(-2, 0); c.lineTo(-6, 9);
    } else {
      const s = nearest ? 11 : 8.5;
      c.translate(x, y); c.rotate(-turn); // upright, whichever way the map is turned
      c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.75, 0); c.lineTo(0, s); c.lineTo(-s * 0.75, 0);
    }
    c.closePath(); c.fill(); c.stroke();
    c.restore();
  }

  drawMinimap(game) {
    const c = this.mctx, S = this.mini.width;
    const city = game.city, P = game.player;
    const R = 340; // world units radius shown
    const k = S / 2 / R;
    c.save();
    c.clearRect(0, 0, S, S);
    c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#081018'; c.fillRect(0, 0, S, S);
    c.translate(S / 2, S / 2);
    c.rotate(P.yaw);
    const ms = city.mapScale;
    const img = city.mapImage;
    // world -> map px: (v - origin) * ms
    const scale = k / ms;
    c.save();
    c.scale(scale, scale);
    c.translate(-(P.pos.x - city.mapOrigin) * ms, -(P.pos.z - city.mapOrigin) * ms);
    c.globalAlpha = 0.9;
    c.drawImage(img, 0, 0);
    c.restore();
    const toMap = (x, z) => [(x - P.pos.x) * k, (z - P.pos.z) * k];
    const markers = game.mode.markers ? game.mode.markers() : [];
    for (const m of markers) {
      let [x, y] = toMap(m.pos.x, m.pos.z);
      const d = Math.hypot(x, y), lim = S / 2 - 6;
      if (m.kind === 'shard') { this.mapShard(c, x, y, S, P.yaw, m.nearest); continue; }
      if (d > lim) { x *= lim / d; y *= lim / d; }
      c.fillStyle = m.kind === 'ring' ? '#f0c27a' : '#ff4d5e';
      const r = m.kind === 'boss' ? 6 : 3.5;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    // power cells: blue dots, with the closest one held at the rim when it is off the map
    const closest = game.pickups.nearestPower(P.pos);
    for (const p of game.pickups.list) {
      if (!p.alive || p.type !== 'power') continue;
      let [x, y] = toMap(p.pos.x, p.pos.z);
      const d = Math.hypot(x, y), lim = S / 2 - 6;
      if (d > lim) { if (p !== closest) continue; x *= lim / d; y *= lim / d; }
      c.fillStyle = '#3d7bff'; c.strokeStyle = '#fff'; c.lineWidth = 1;
      c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    // beyond the pre-drawn city, plot the generated blocks directly
    c.fillStyle = 'rgba(130,175,210,0.8)';
    const reach = S / k + city.outskirts.size;
    for (const chunk of city.outskirts.chunks.values()) {
      if (Math.abs((chunk.ci + 0.5) * city.outskirts.size + city.outskirts.origin - P.pos.x) > reach ||
          Math.abs((chunk.cj + 0.5) * city.outskirts.size + city.outskirts.origin - P.pos.z) > reach) continue;
      for (const b of chunk.boxes) {
        const [x, y] = toMap(b.minX, b.minZ);
        if (b.hill) {
          const { hill } = b, [hx, hy] = toMap(hill.x, hill.z);
          c.fillStyle = 'rgba(120,190,130,0.45)';
          c.beginPath(); c.ellipse(hx, hy, hill.r * k, hill.depth * k, -hill.yaw, 0, Math.PI * 2); c.fill();
          c.fillStyle = 'rgba(130,175,210,0.8)';
        } else if (!b.shape && Math.abs(x) < S && Math.abs(y) < S) c.fillRect(x, y, (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
      }
    }
    if (city.spire) { const [x, y] = toMap(city.spire.x, city.spire.z); c.fillStyle = '#6db3ff'; c.fillRect(x - 3, y - 3, 6, 6); }
    c.restore();
    // player arrow (always up)
    c.save();
    c.translate(S / 2, S / 2);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 3); c.lineTo(-6, 7); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(109,179,255,.35)'; c.lineWidth = 1;
    c.beginPath(); c.arc(0, 0, S / 4, 0, Math.PI * 2); c.stroke();
    c.restore();
  }

  clearOverlay() { this.ctx.clearRect(0, 0, this.overlay.width, this.overlay.height); }
}
