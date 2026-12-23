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
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1;
    this.comp = ctx.createDynamicsCompressor();
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.master);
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

    // thruster loop
    this.thr = this.loopNoise('lowpass', 400, 0);
    this.wind = this.loopNoise('bandpass', 600, 0);
    this.wind.filter.Q.value = 0.7;
    this.hum = ctx.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 55;
    this.humF = ctx.createBiquadFilter(); this.humF.type = 'lowpass'; this.humF.frequency.value = 200;
    this.humG = ctx.createGain(); this.humG.gain.value = 0;
    this.hum.connect(this.humF); this.humF.connect(this.humG); this.humG.connect(this.sfx); this.hum.start();

    this.scheduler = setInterval(() => this.schedule(), 50);
    if (this.pendingMusic) this.playMusic(this.pendingMusic);
  }

  loopNoise(type, freq, gain) {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(this.sfx); src.start();
    return { src, filter, gain: g };
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  setVolumes(music, sfx) {
    this.musicVol = music; this.sfxVol = sfx;
    if (this.ctx) { this.music.gain.setTargetAtTime(music, this.ctx.currentTime, 0.05); this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05); }
  }

  /** thrust 0..1, speed in m/s, boost bool */
  engine(thrust, speed, boost, active = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const a = active ? 1 : 0;
    this.thr.gain.gain.setTargetAtTime(a * (0.08 + thrust * 0.22 + (boost ? 0.25 : 0)), t, 0.08);
    this.thr.filter.frequency.setTargetAtTime(300 + thrust * 900 + (boost ? 1600 : 0), t, 0.1);
    const w = Math.min(1, speed / 200);
    this.wind.gain.gain.setTargetAtTime(a * w * w * 0.5, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(400 + speed * 9, t, 0.15);
    this.humG.gain.setTargetAtTime(a * (0.025 + thrust * 0.03), t, 0.1);
    this.hum.frequency.setTargetAtTime(48 + thrust * 30 + (boost ? 25 : 0), t, 0.2);
  }

  env(node, t, a, peak, d) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(type, f0, f1, dur, vol, dest = this.sfx, when = 0) {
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
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain(); this.env(g, t, 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  zap() { this.tone('square', 1300 + Math.random() * 200, 320, 0.11, 0.08); this.noiseHit('highpass', 3000, 0.06, 0.05); }
  enemyZap() { this.tone('sawtooth', 600, 180, 0.16, 0.05); }
  missile() { this.noiseHit('bandpass', 500, 0.7, 0.25, 0.8, 2400); this.tone('sawtooth', 120, 60, 0.4, 0.06); }
  boom(size = 1) {
    this.noiseHit('lowpass', 900 * size, 0.9 + size * 0.4, Math.min(0.9, 0.35 * size + 0.2), 0.7, 60);
    this.tone('sine', 110, 30, 0.6 + size * 0.3, 0.35 * Math.min(1.5, size));
  }
  hit() { this.noiseHit('bandpass', 1800, 0.12, 0.2, 2); this.tone('triangle', 220, 120, 0.12, 0.08); }
  hurt() { this.tone('sawtooth', 180, 70, 0.25, 0.15); this.noiseHit('lowpass', 600, 0.25, 0.25); }
  crash() { this.noiseHit('lowpass', 500, 0.5, 0.5, 0.5, 80); this.tone('square', 90, 40, 0.3, 0.12); }
  chime() { [0, 0.07, 0.14].forEach((w, i) => this.tone('triangle', [880, 1108, 1318][i], [880, 1108, 1318][i], 0.35, 0.09, this.sfx, w)); }
  pickup() { this.tone('sine', 660, 1320, 0.18, 0.12); this.tone('triangle', 990, 1980, 0.22, 0.05, this.sfx, 0.05); }
  click() { this.tone('square', 900, 700, 0.04, 0.04); }
  hover() { this.tone('sine', 1400, 1500, 0.03, 0.02); }
  lock() { this.tone('square', 1800, 1800, 0.05, 0.03); }
  roll() { this.noiseHit('bandpass', 900, 0.35, 0.18, 1.2, 2600); }
  alarm() { this.tone('square', 740, 740, 0.12, 0.05); this.tone('square', 560, 560, 0.12, 0.05, this.sfx, 0.14); }
  countdown(final) { this.tone('sine', final ? 1320 : 660, final ? 1320 : 660, final ? 0.5 : 0.18, 0.15); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.1, this.sfx, i * 0.12)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.98, 0.45, 0.06, this.sfx, i * 0.16)); }

  // --------------- Generative music -----------------
  playMusic(mode) {
    if (!this.ctx) { this.pendingMusic = mode; return; }
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
  }
  stopMusic() { this.musicMode = null; }

  schedule() {
    if (!this.ctx || !this.musicMode) return;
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
