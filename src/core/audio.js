import { loadSounds, LEAD } from './sounds.js';

/** Engines, jets, weapons, blasts and the street are recordings; the music and the interface are made here. */
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicVol = 0.45;
    this.sfxVol = 0.8;
    this.musicMode = null;
    this.step = 0;
    this.nextNoteTime = 0;
    this.last = {}; // when each throttled effect last played
    this.eActive = false; this.eBoost = false; this.eAt = 0;
    this.cityOn = false; this.nextCity = 0;
    this.cityNear = 1; // 1 down in the streets, less from high above them
    this.real = {}; this.ready = false; // the recordings, once they are here
    this.jets = null;
    this.ear = null; // where the suit is and which way is right: set by streetSound.js
    this.street = null;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1;
    this.comp = ctx.createDynamicsCompressor();
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    // only the loudest moments are held back, so that a blast stands out from a shot
    this.comp.threshold.value = -14; this.comp.knee.value = 12; this.comp.ratio.value = 7; this.comp.attack.value = 0.004; this.comp.release.value = 0.22;
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.master);
    this.out = this.sfx; // where effects go: see from()
    this.world = ctx.createGain(); this.world.gain.value = 0; this.world.connect(this.sfx); // the living city, silent out of play
    this.music = ctx.createGain(); this.music.gain.value = this.musicVol; this.music.connect(this.master);

    // shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // reverb-ish delay for music
    this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.36;
    this.fb = ctx.createGain(); this.fb.gain.value = 0.32;
    this.delayOut = ctx.createGain(); this.delayOut.gain.value = 0.35;
    this.delay.connect(this.fb); this.fb.connect(this.delay); this.delay.connect(this.delayOut); this.delayOut.connect(this.music);

    // brown noise: the low, heavy half of roars, rumbles and traffic
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const br = this.brown.getChannelData(0);
    for (let i = 0, v = 0; i < len; i++) { v = (v + 0.02 * d[i]) / 1.02; br[i] = v * 3.5; }
    const drift = br[len - 1] - br[0];
    for (let i = 0; i < len; i++) br[i] -= (drift * i) / (len - 1); // no click at the loop point

    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.sfx); // the city from afar
    loadSounds(ctx).then((got) => { this.real = got; this.ready = true; this.wire(); });

    this.scheduler = setInterval(() => this.schedule(), 50);
    if (this.pendingMusic) this.playMusic(this.pendingMusic);
  }

  /** The jets, the wind and the traffic run all the time, silent until engine() raises them. */
  wire() {
    this.jets = {
      idle: this.loop('jetIdle', { type: 'lowpass', freq: 5000 }), roar: this.loop('jetRoar'), full: this.loop('jetFull'), whine: this.loop('jetWhine'),
      wind: this.loop('wind'), gale: this.loop('gale'),
    };
    this.loop('traffic', { gain: 0.3, dest: this.amb, type: 'lowpass', freq: 2600 });
  }

  /** A recording going round and round. It works, silently, even if the recording never came. */
  loop(name, { gain = 0, dest = this.sfx, rate = 1, type = null, freq = 1000, q = 0.6 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), rec = this.real[name];
    let filter = null;
    g.gain.value = gain; src.loop = true; src.playbackRate.value = rate;
    if (rec) { src.buffer = rec.buffer; src.loopStart = LEAD; src.loopEnd = LEAD + rec.round; }
    if (type) { filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q; src.connect(filter); filter.connect(g); } else src.connect(g);
    g.connect(dest); src.start(0, LEAD + (rec ? Math.random() * rec.round : 0));
    return { src, filter, gain: g };
  }

  /** One of these recordings, once: never the same one twice running if there is a choice. */
  hear(names, vol, { when = 0, rate = 1, vary = 0.06, dest = this.out } = {}) {
    if (!this.ctx) return;
    let list = [].concat(names).filter((n) => this.real[n]);
    if (list.length > 1) list = list.filter((n) => n !== this.last.heard);
    if (!list.length) return;
    const name = (this.last.heard = list[Math.floor(Math.random() * list.length)]);
    this.play(this.real[name].buffer, vol, when, rate * (1 + (Math.random() * 2 - 1) * vary), dest);
  }

  setMuted(m) { this.muted = m; if (m) this.street?.hush(); if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (this.ctx) { this.music.gain.setTargetAtTime(this.musicMode ? music : 0, this.ctx.currentTime, 0.05); this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05); }
  }

  /** -1 all the way left, 1 all the way right, for something dx, dz away. */
  side(dx, dz) {
    const d = Math.hypot(dx, dz);
    return d < 0.5 ? 0 : ((dx * this.ear.rx + dz * this.ear.rz) / d) * Math.min(1, d / 7) * 0.85;
  }

  /**
   * Whatever effects `play` starts are heard from the place `at`: from its side, fainter and duller
   * the farther off it is, and a moment late. `reach` is how many metres halve it.
   */
  from(at, play, reach = 60) {
    const ear = this.ear, ctx = this.ctx;
    if (!ctx || !ear || !at) return play();
    const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, at.y - ear.y, dz);
    if (d > reach * 12) return;
    const late = ctx.createDelay(1), dull = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    late.delayTime.value = Math.min(0.9, d / 340);
    dull.type = 'lowpass'; dull.frequency.value = Math.max(260, 18000 * Math.exp(-d / 110)); dull.Q.value = 0.3;
    g.gain.value = 1 / (1 + (Math.max(0, d - 6) / reach) ** 1.4);
    pan.pan.value = this.side(dx, dz);
    late.connect(dull); dull.connect(g); g.connect(pan); pan.connect(this.sfx);
    this.out = late;
    try { play(); } finally { this.out = this.sfx; }
  }

  /** A buffer, once. */
  play(buf, vol, when = 0, rate = 1, dest = this.out) {
    const t = this.ctx.currentTime + when, s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(dest); s.start(t);
  }

  /** thrust 0..1, speed in m/s, boost bool; afoot, the jets only tick over */
  engine(thrust, speed, boost, active = true, afoot = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // called every frame: about 30 updates a second is plenty for smooth ramps
    if (active === this.eActive && boost === this.eBoost && t - this.eAt < 0.03) return;
    if (active && boost && !this.eBoost) this.ignite();
    if (active !== this.eActive) { this.world.gain.setTargetAtTime(active ? 1 : 0, t, active ? 0.4 : 0.08); if (!active) this.street?.hush(); }
    this.eActive = active; this.eBoost = boost; this.eAt = t;
    const a = active ? 1 : 0, b = boost ? 1 : 0;
    const w = Math.min(1, speed / 200), push = Math.max(0, Math.min(1, thrust)), J = this.jets;
    const set = (param, v, tc = 0.1) => param.setTargetAtTime(v, t, tc);

    if (J) {
      // ticking over; the roar as he pushes; the full-power recording on top of it with the boost; and the
      // turbine's whistle, which climbs with the thrust. Afoot only the first is left, and faint.
      const run = afoot ? 0.12 : 1;
      set(J.idle.gain.gain, a * run * (0.17 - 0.05 * push), 0.15);
      set(J.idle.src.playbackRate, 0.86 + 0.2 * push + 0.1 * b, 0.35);
      set(J.roar.gain.gain, a * run * (0.03 + 0.4 * push * push + 0.1 * push), 0.12);
      set(J.roar.src.playbackRate, 0.82 + 0.2 * push + 0.12 * b, 0.35);
      set(J.full.gain.gain, a * b * 0.95, b ? 0.09 : 0.25);
      set(J.full.src.playbackRate, 0.92 + 0.14 * w, 0.3);
      set(J.whine.gain.gain, a * run * (0.02 + 0.08 * push + 0.12 * b), 0.2);
      set(J.whine.src.playbackRate, 0.72 + 0.34 * push + 0.2 * b + 0.12 * w, 0.45);
      set(J.wind.gain.gain, a * w * w * 0.7, 0.2);
      set(J.wind.src.playbackRate, 0.85 + 0.5 * w, 0.3);
      set(J.gale.gain.gain, a * w * w * w * 0.45, 0.2);
      set(J.gale.src.playbackRate, 1 + 0.5 * w, 0.3);
    }

    // the city is loudest at a hover and drowns under the wind at speed
    this.cityOn = !!active;
    set(this.amb.gain, a * (1 - w * 0.75) * this.cityNear, active ? 0.8 : 0.12);
  }

  /** the kick of the afterburners lighting */
  ignite() {
    if (this.recently('ignite', 0.5)) return;
    this.hear('jetLight', 0.5);
  }

  env(node, t, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(type, f0, f1, dur, vol, dest = this.out, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** one filtered noise layer: cutoff sweeps f0 to f1, attack a, decay d, starting `when` seconds from now */
  burst({ type = 'lowpass', f0 = 1000, f1 = f0, q = 1, vol = 0.2, a = 0.003, d = 0.2, when = 0, brown = false }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = brown ? this.brown : this.noise; s.loop = true;
    s.playbackRate.value = 0.85 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    const g = ctx.createGain(); this.env(g, t, a, vol, d);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
  }
  /** loose pieces rattling down after an impact */
  debris(count, vol, spread) {
    for (let i = 0; i < count; i++) {
      this.burst({ type: 'bandpass', f0: 900 + Math.random() * 3000, q: 3, vol, a: 0.001, d: 0.025 + Math.random() * 0.05, when: 0.1 + Math.random() * spread });
    }
  }
  /** true if `key` played less than `gap` seconds ago; otherwise marks it as playing now */
  recently(key, gap) {
    const t = this.ctx.currentTime;
    if (t - this.last[key] < gap) return true;
    this.last[key] = t;
    return false;
  }

  /** his palm bolt: the crack of a big electric discharge on the thump of a charge going off */
  zap() { this.hear(['zap0', 'zap1'], 0.4, { rate: 1.05, vary: 0.09 }); }
  enemyZap() { this.hear('enemy', 0.22, { rate: 1.1, vary: 0.12 }); }
  missile() { this.hear(['missile0', 'missile1'], 0.44); }
  boom(size = 1) {
    if (!this.ctx) return;
    const s = Math.max(0.3, Math.min(1.8, size)), stacked = this.recently('boom', 0.08); // chain kills are quieter one by one
    const near = s < 0.8 ? ['boomS0', 'boomS1'] : s < 1.25 ? ['boomM', 'boomS0', 'boomS1'] : ['boomL0', 'boomL1'];
    this.hear(near, Math.min(1, 0.38 + 0.33 * s) * (s < 0.8 ? 0.7 : 1) * (stacked ? 0.5 : 1), { rate: 1.16 - 0.13 * s });
    if (!stacked) this.tone('sine', 52, 24, 1 + s * 0.4, 0.26 * Math.min(1.4, s)); // the one felt in the chest, which old microphones missed
  }
  hit() {
    if (!this.ctx || this.recently('hit', 0.04)) return;
    this.hear(['hit0', 'hit1', 'hit2'], 0.24, { rate: 1.15, vary: 0.14 });
  }
  hurt() {
    this.hear(['hit0', 'hit1', 'hit2'], 0.38, { rate: 0.72, vary: 0.08 });
    this.tone('sine', 120, 40, 0.25, 0.15);
  }
  crash() {
    if (!this.ctx || this.recently('crash', 0.1)) return;
    this.hear(['crash0', 'crash1'], 0.42);
    this.tone('sine', 95, 32, 0.35, 0.26);
  }
  chime() { [0, 0.07, 0.14].forEach((w, i) => this.tone('triangle', [880, 1108, 1318][i], [880, 1108, 1318][i], 0.35, 0.09, this.sfx, w)); }
  pickup() { this.tone('sine', 660, 1320, 0.18, 0.12); this.tone('triangle', 990, 1980, 0.22, 0.05, this.sfx, 0.05); }
  click() { this.tone('square', 900, 700, 0.04, 0.04); }
  hover() { this.tone('sine', 1400, 1500, 0.03, 0.02); }
  lock() { this.tone('square', 1800, 1800, 0.05, 0.03); }
  roll() { this.hear('puff', 0.26, { rate: 1.1, vary: 0.12 }); }
  alarm() { this.tone('square', 740, 740, 0.12, 0.05); this.tone('square', 560, 560, 0.12, 0.05, this.sfx, 0.14); }
  /** Something hitting water: 0.1 is a bolt, 1 a missile. */
  splash(power) {
    this.burst({ type: 'bandpass', f0: 1900 - 1100 * power, f1: 500, q: 0.6, vol: 0.05 + 0.24 * power, a: 0.006, d: 0.16 + 0.8 * power });
    if (power > 0.4) this.tone('sine', 90, 38, 0.3, 0.14 * power);
  }
  // ---- the net: a rising warning, the shot, the catch, each heave at it, and it giving way
  netAim(step) { const f = 900 + step * 130; this.tone('square', f, f, 0.07, 0.05); this.tone('sine', f * 2, f * 2, 0.05, 0.03); }
  netFire() { this.hear('puff', 0.6, { rate: 0.85 }); this.tone('sine', 160, 45, 0.22, 0.2); }
  netCatch() { this.hear('crunch0', 0.6); this.hear('enemy', 0.2, { rate: 0.7 }); }
  netTug(torn) {
    const f = 240 + torn * 380;
    this.tone('triangle', f, f * 1.35, 0.09, 0.1);
    this.burst({ type: 'bandpass', f0: 1200 + torn * 1600, q: 2.2, vol: 0.14, a: 0.002, d: 0.08 });
  }
  netRip() { this.hear('crunch1', 0.7, { rate: 1.15 }); this.debris(6, 0.07, 0.35); }
  countdown(final) { this.tone('sine', final ? 1320 : 660, final ? 1320 : 660, final ? 0.5 : 0.18, 0.15); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.1, this.sfx, i * 0.12)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.98, 0.45, 0.06, this.sfx, i * 0.16)); }

  // --------------- Generative music -----------------
  playMusic(mode) {
    if (!this.ctx) { this.pendingMusic = mode; return; }
    if (this.musicMode === mode) return;
    this.music.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.3);
    this.musicMode = mode;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
  }
  /** Gone in half a second, along with the notes still ringing. */
  stopMusic() {
    this.musicMode = this.pendingMusic = null;
    if (this.ctx) this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
  }

  // --------------- City ambience --------------------
  cityEvents() {
    if (!this.cityOn) { this.nextCity = 0; return; }
    const t = this.ctx.currentTime;
    if (this.nextCity && t < this.nextCity) return;
    if (this.nextCity) { if (Math.random() < 0.85) this.horn(); else this.siren(t); }
    this.nextCity = t + 4 + Math.random() * 8;
  }

  /** a horn a few streets away */
  horn() {
    const ctx = this.ctx, lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    lp.type = 'lowpass'; lp.frequency.value = 900 + Math.random() * 1500; pan.pan.value = Math.random() * 1.6 - 0.8;
    lp.connect(pan); pan.connect(this.amb);
    this.hear(['horn0', 'horn1', 'horn2', 'horn3'], 0.05 + Math.random() * 0.08, { dest: lp });
  }

  /** a far-off siren, swelling and fading */
  siren(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(620, t);
    for (let i = 0; i < 3; i++) {
      o.frequency.linearRampToValueAtTime(930, t + i * 1.6 + 0.7);
      o.frequency.linearRampToValueAtTime(620, t + i * 1.6 + 1.6);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.02, t + 1.8);
    g.gain.linearRampToValueAtTime(0, t + 4.8);
    o.connect(g); g.connect(this.amb); o.start(t); o.stop(t + 4.85);
  }

  /** a small bird, somewhere in the trees */
  chirp() {
    const n = 2 + Math.floor(Math.random() * 4), f = 2600 + Math.random() * 1800, up = Math.random() < 0.5 ? 1.35 : 0.74;
    for (let i = 0; i < n; i++) this.tone('sine', f, f * up, 0.07, 0.05, this.out, i * (0.11 + Math.random() * 0.03));
  }
  /** the crows of every Indian street */
  crow() {
    const n = 2 + Math.floor(Math.random() * 2), v = 0.9 + Math.random() * 0.2;
    for (let i = 0; i < n; i++) {
      this.burst({ type: 'bandpass', f0: 1500 * v, f1: 1050 * v, q: 5, vol: 0.2, a: 0.03, d: 0.24, when: i * 0.42 });
      this.tone('sawtooth', 520 * v, 400 * v, 0.26, 0.022, this.out, i * 0.42);
    }
  }

  schedule() {
    if (!this.ctx) return;
    this.cityEvents();
    if (!this.musicMode) return;
    const combat = this.musicMode === 'combat';
    const bpm = this.musicMode === 'menu' ? 84 : combat ? 128 : 108;
    const stepDur = 60 / bpm / 4;
    while (this.nextNoteTime < this.ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextNoteTime, stepDur, combat);
      this.nextNoteTime += stepDur;
      this.step++;
    }
  }

  playStep(step, t, sd, combat) {
    // A minor: Am – F – C – G (each 16 steps)
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = prog[bar];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const menu = this.musicMode === 'menu';

    if (s === 0) {
      for (const n of chord) this.pad(mtof(n), t, sd * 16, menu ? 0.05 : 0.035);
    }
    // bass
    if (!menu && (s % 4 === 0 || (combat && s % 4 === 2))) this.bass(mtof(chord[0] - 24), t, sd * 1.6);
    if (menu && s === 0) this.bass(mtof(chord[0] - 24), t, sd * 14, 0.08);
    // arp
    const arpOn = menu ? s % 2 === 0 : true;
    if (arpOn) {
      const order = [0, 1, 2, 1, 2, 0, 1, 2];
      const n = chord[order[(s >> (menu ? 1 : 0)) % order.length]] + 12 + ((s % 8 === 7) ? 12 : 0);
      this.pluck(mtof(n), t, sd * (menu ? 3 : 1.5), menu ? 0.03 : 0.025);
    }
    // drums
    if (!menu) {
      if (s % 4 === 0) this.kick(t);
      if (combat && (s === 4 || s === 12)) this.snare(t);
      if (s % 2 === 1) this.hat(t, combat ? 0.03 : 0.018);
    }
  }

  pad(f, t, dur, vol) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    lp.connect(g); g.connect(this.music); g.connect(this.delay);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur * 1.1);
    }
  }
  bass(f, t, dur, vol = 0.12) {
    const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.05);
  }
  pluck(f, t, dur, vol) {
    const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(400, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(this.music); g.connect(this.delay);
    o.start(t); o.stop(t + dur + 0.05);
  }
  kick(t) {
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.35);
  }
  snare(t) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(f); f.connect(g); g.connect(this.music); s.start(t, Math.random()); s.stop(t + 0.2);
  }
  hat(t, vol) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f); f.connect(g); g.connect(this.music); s.start(t, Math.random()); s.stop(t + 0.06);
  }
}
