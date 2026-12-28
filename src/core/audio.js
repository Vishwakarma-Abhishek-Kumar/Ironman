/** All sound is synthesized with the Web Audio API: no audio files needed. */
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

    // thrusters: deep rumble, mid roar, high jet hiss, turbine hum and whine
    this.rumble = this.loopNoise('lowpass', 120, 0, this.brown);
    this.thr = this.loopNoise('lowpass', 400, 0);
    this.hiss = this.loopNoise('bandpass', 4200, 0);
    this.hiss.filter.Q.value = 0.8;
    // wind: body, high rush and low buffeting
    this.wind = this.loopNoise('bandpass', 600, 0);
    this.wind.filter.Q.value = 0.7;
    this.air = this.loopNoise('highpass', 2500, 0);
    this.buffet = this.loopNoise('lowpass', 110, 0, this.brown);
    this.hum = ctx.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 55;
    this.hum2 = ctx.createOscillator(); this.hum2.type = 'sawtooth'; this.hum2.frequency.value = 83;
    this.humF = ctx.createBiquadFilter(); this.humF.type = 'lowpass'; this.humF.frequency.value = 200;
    this.humG = ctx.createGain(); this.humG.gain.value = 0;
    this.hum.connect(this.humF); this.hum2.connect(this.humF); this.humF.connect(this.humG); this.humG.connect(this.sfx);
    this.hum.start(); this.hum2.start();
    this.whine = ctx.createOscillator(); this.whine.type = 'sine'; this.whine.frequency.value = 900;
    this.whineG = ctx.createGain(); this.whineG.gain.value = 0;
    this.whine.connect(this.whineG); this.whineG.connect(this.sfx); this.whine.start();

    // random wobble, so that the loops never sound static. It sits in its own gain stage
    // ahead of each level, which keeps a silenced layer silent.
    const wobble = (rate, cutoff) => {
      const s = ctx.createBufferSource(); s.buffer = this.brown; s.loop = true; s.playbackRate.value = rate;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
      s.connect(f); s.start(0, Math.random() * 2);
      return f;
    };
    const modulate = (from, to, depth) => { const g = ctx.createGain(); g.gain.value = depth; from.connect(g); g.connect(to); };
    const unsteady = (layer, from, depth) => {
      const g = ctx.createGain();
      layer.filter.disconnect(); layer.filter.connect(g); g.connect(layer.gain);
      modulate(from, g.gain, depth);
    };
    const flutter = wobble(1, 18), gust = wobble(0.05, 2);
    unsteady(this.thr, flutter, 3);
    unsteady(this.rumble, flutter, 4);
    unsteady(this.wind, gust, 3);
    modulate(gust, this.wind.filter.frequency, 1800);

    // city ambience: distant traffic and a faint wash, with horns and sirens from schedule()
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.sfx);
    const traffic = this.loopNoise('lowpass', 380, 0.1, this.brown, this.amb);
    const wash = this.loopNoise('bandpass', 900, 0.028, this.noise, this.amb);
    wash.filter.Q.value = 0.4;
    unsteady(traffic, gust, 4);

    this.scheduler = setInterval(() => this.schedule(), 50);
    if (this.pendingMusic) this.playMusic(this.pendingMusic);
  }

  loopNoise(type, freq, gain, buffer = this.noise, dest = this.sfx) {
    const src = this.ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(dest); src.start(0, Math.random() * 2);
    return { src, filter, gain: g };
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

  /** A made sound, once. */
  play(buf, vol, when = 0, rate = 1) {
    const t = this.ctx.currentTime + when, s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(this.out); s.start(t);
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
    const w = Math.min(1, speed / 200), idle = afoot ? 0.15 : 1;
    const set = (param, v, tc = 0.1) => param.setTargetAtTime(v, t, tc);

    set(this.rumble.gain.gain, a * (0.07 * idle + thrust * 0.13 * idle + b * 0.17), 0.1);
    set(this.rumble.filter.frequency, 90 + thrust * 90 + b * 110);
    set(this.thr.gain.gain, a * (0.07 * idle + thrust * 0.2 * idle + b * 0.22), 0.08);
    set(this.thr.filter.frequency, 300 + thrust * 900 + b * 1600);
    set(this.hiss.gain.gain, a * (0.004 * idle + thrust * 0.022 * idle + b * 0.045), 0.08);
    set(this.hiss.filter.frequency, 3200 + thrust * 1400 + b * 1800);

    set(this.humG.gain, a * (0.018 + thrust * 0.022) * idle);
    const f = 48 + thrust * 30 + b * 25;
    set(this.hum.frequency, f, 0.2);
    set(this.hum2.frequency, f * 1.51, 0.25);
    set(this.whineG.gain, a * (0.0015 + thrust * 0.004 + b * 0.004), 0.15);
    set(this.whine.frequency, 820 + thrust * 620 + b * 520 + w * 300, 0.3);

    set(this.wind.gain.gain, a * w * w * 0.45, 0.15);
    set(this.wind.filter.frequency, 400 + speed * 9, 0.15);
    set(this.air.gain.gain, a * w * w * w * 0.11, 0.2);
    set(this.air.filter.frequency, 1800 + speed * 10, 0.2);
    set(this.buffet.gain.gain, a * w * w * 0.26, 0.2);

    // the city is loudest at a hover and drowns under the wind at speed
    this.cityOn = !!active;
    set(this.amb.gain, a * (1 - w * 0.75) * this.cityNear, active ? 0.8 : 0.12);
  }

  /** the kick of the afterburners lighting */
  ignite() {
    if (this.recently('ignite', 0.5)) return;
    this.burst({ brown: true, f0: 160, f1: 750, vol: 0.3, a: 0.05, d: 0.45 });
    this.burst({ type: 'bandpass', f0: 600, f1: 2800, q: 0.8, vol: 0.09, a: 0.09, d: 0.35 });
    this.tone('sine', 85, 38, 0.3, 0.18);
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

  noiseHit(type, freq, dur, vol, q = 1, sweepTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain(); this.env(g, t, 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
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
  /** inharmonic partials: struck metal */
  ring(freqs, vol, dur) { for (const f of freqs) this.tone('sine', f, f * 0.985, dur * (0.7 + Math.random() * 0.6), vol); }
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

  zap() {
    if (!this.ctx) return;
    const v = 0.9 + Math.random() * 0.2;
    this.tone('sine', 1900 * v, 380, 0.12, 0.08); // energy chirp
    this.tone('sawtooth', 430 * v, 90, 0.16, 0.06); // plasma body
    this.tone('sine', 170, 42, 0.22, 0.5); // recoil thump
    this.burst({ type: 'bandpass', f0: 4200 * v, f1: 600, q: 0.9, vol: 0.42, d: 0.2 }); // blast of air
    if (!this.recently('echo', 0.3)) this.burst({ type: 'bandpass', f0: 1300, f1: 350, q: 0.7, vol: 0.05, a: 0.02, d: 0.4, when: 0.13 }); // back off the walls
    this.burst({ type: 'highpass', f0: 5000, vol: 0.06, a: 0.001, d: 0.025 }); // snap
  }
  enemyZap() {
    this.tone('sawtooth', 620, 170, 0.17, 0.07);
    this.tone('sine', 1100, 260, 0.14, 0.05);
    this.burst({ type: 'bandpass', f0: 1800, f1: 500, q: 1.5, vol: 0.12, d: 0.17 });
  }
  missile() {
    this.tone('sine', 140, 40, 0.24, 0.4); // launch kick
    this.burst({ type: 'highpass', f0: 2500, vol: 0.09, a: 0.001, d: 0.08 }); // ignition
    this.burst({ type: 'bandpass', f0: 450, f1: 2600, q: 0.7, vol: 0.36, a: 0.08, d: 0.75 }); // whoosh
    this.burst({ brown: true, f0: 900, f1: 160, vol: 0.34, a: 0.03, d: 0.95 }); // motor receding
    this.burst({ type: 'highpass', f0: 6000, f1: 2500, vol: 0.03, a: 0.05, d: 0.6 }); // hiss
  }
  boom(size = 1) {
    if (!this.ctx) return;
    const s = Math.max(0.3, Math.min(1.8, size));
    const vol = Math.min(1.1, 0.42 * s + 0.25);
    const stacked = this.recently('boom', 0.08); // chain kills get the body only
    this.burst({ f0: 2600 * s, f1: 70, q: 0.6, vol, d: 0.6 + s * 0.4 });
    this.tone('sine', 95, 28, 0.6 + s * 0.3, 0.45 * Math.min(1.5, s));
    if (stacked) return;
    this.tone('sine', 52, 24, 1 + s * 0.4, 0.35 * Math.min(1.4, s)); // the one felt in the chest
    this.burst({ type: 'highpass', f0: 1800, vol: vol * 0.55, a: 0.001, d: 0.06 }); // crack
    this.burst({ brown: true, f0: 320, f1: 50, vol: vol * 0.9, a: 0.05, d: 1 + s * 0.9 }); // rolling rumble
    this.burst({ brown: true, f0: 700, f1: 120, vol: vol * 0.35, a: 0.02, d: 0.5 + s * 0.3, when: 0.17 + Math.random() * 0.08 }); // echo off the towers
    this.debris(4, vol * 0.16, 0.7);
  }
  hit() {
    if (!this.ctx || this.recently('hit', 0.04)) return;
    const v = 0.85 + Math.random() * 0.3;
    this.burst({ type: 'bandpass', f0: 2400 * v, q: 1.5, vol: 0.17, a: 0.001, d: 0.07 });
    this.tone('sine', 190, 70, 0.1, 0.1);
    this.ring([640 * v, 1730 * v, 2890 * v], 0.022, 0.15);
  }
  hurt() {
    this.tone('sawtooth', 180, 70, 0.22, 0.08);
    this.tone('sine', 120, 40, 0.25, 0.15);
    this.burst({ brown: true, f0: 900, f1: 150, vol: 0.3, d: 0.25 });
    this.ring([310, 865, 1490], 0.028, 0.3);
  }
  crash() {
    if (!this.ctx || this.recently('crash', 0.1)) return;
    this.tone('sine', 95, 32, 0.35, 0.26);
    this.burst({ brown: true, f0: 600, f1: 70, vol: 0.45, d: 0.6 });
    this.burst({ f0: 3200, f1: 300, vol: 0.18, a: 0.001, d: 0.18 }); // crunch
    this.ring([230, 575, 1180], 0.028, 0.4);
    this.debris(4, 0.05, 0.4);
  }
  chime() { [0, 0.07, 0.14].forEach((w, i) => this.tone('triangle', [880, 1108, 1318][i], [880, 1108, 1318][i], 0.35, 0.09, this.sfx, w)); }
  pickup() { this.tone('sine', 660, 1320, 0.18, 0.12); this.tone('triangle', 990, 1980, 0.22, 0.05, this.sfx, 0.05); }
  click() { this.tone('square', 900, 700, 0.04, 0.04); }
  hover() { this.tone('sine', 1400, 1500, 0.03, 0.02); }
  lock() { this.tone('square', 1800, 1800, 0.05, 0.03); }
  roll() { this.noiseHit('bandpass', 900, 0.35, 0.18, 1.2, 2600); }
  alarm() { this.tone('square', 740, 740, 0.12, 0.05); this.tone('square', 560, 560, 0.12, 0.05, this.sfx, 0.14); }
  /** Something hitting water: 0.1 is a bolt, 1 a missile. */
  splash(power) {
    this.burst({ type: 'bandpass', f0: 1900 - 1100 * power, f1: 500, q: 0.6, vol: 0.05 + 0.24 * power, a: 0.006, d: 0.16 + 0.8 * power });
    if (power > 0.4) this.tone('sine', 90, 38, 0.3, 0.14 * power);
  }
  // ---- the net: a rising warning, the shot, the catch, each heave at it, and it giving way
  netAim(step) { const f = 900 + step * 130; this.tone('square', f, f, 0.07, 0.05); this.tone('sine', f * 2, f * 2, 0.05, 0.03); }
  netFire() {
    this.tone('sine', 160, 45, 0.22, 0.2);
    this.burst({ type: 'bandpass', f0: 700, f1: 3400, q: 0.8, vol: 0.22, a: 0.01, d: 0.5 });
  }
  netCatch() {
    this.burst({ type: 'bandpass', f0: 3000, f1: 500, q: 1, vol: 0.3, d: 0.25 });
    this.tone('sawtooth', 90, 55, 0.5, 0.09);
    this.ring([410, 990, 2100], 0.035, 0.5);
  }
  netTug(torn) {
    const f = 240 + torn * 380;
    this.tone('triangle', f, f * 1.35, 0.09, 0.1);
    this.burst({ type: 'bandpass', f0: 1200 + torn * 1600, q: 2.2, vol: 0.14, a: 0.002, d: 0.08 });
  }
  netRip() {
    this.burst({ type: 'bandpass', f0: 900, f1: 5200, q: 0.7, vol: 0.34, a: 0.01, d: 0.35 });
    this.tone('sine', 120, 480, 0.3, 0.16);
    this.debris(6, 0.07, 0.35);
  }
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
    if (this.nextCity) { if (Math.random() < 0.85) this.horn(t); else this.siren(t); }
    this.nextCity = t + 4 + Math.random() * 8;
  }

  /** a car horn a few streets away */
  horn(t) {
    const ctx = this.ctx;
    const dur = 0.18 + Math.random() * 0.4, f = 340 + Math.random() * 120, vol = 0.022 + Math.random() * 0.028;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
    lp.connect(g); g.connect(pan); pan.connect(this.amb);
    for (const k of [1, 1.26]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * k;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.1);
    }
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
