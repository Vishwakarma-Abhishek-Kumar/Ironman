import { mulberry32, clamp } from '../core/util.js';

// What driving sounds like: the engine, the tyres, the road, the wind, and what is hit. An engine is several
// recordings of a real one turning at different speeds. The two nearest to the revs asked for are heard together,
// each played a little faster or slower to match, and one more, of an engine pulling hard, comes in with the throttle.

const SR = 24000;         // samples a second in the sounds still made here
const TICK = 0.03;        // seconds between changes of level
const TAU = Math.PI * 2;

// bands: recordings, and how many times a second each one beats; pull: the same, under load; idle, red: beats a
// second at each end of the rev counter; start: the recording of it starting, and when in that it has caught
const CAR = { bands: [['car0', 13.3], ['car1', 32.6], ['car2', 61]], pull: ['carPull', 56], start: 'carStart', caught: 0.75 };
const ENGINES = {
  0: { ...CAR, idle: 13.3, red: 92, loud: 0.95, bright: 0.95 },
  1: { ...CAR, bands: [['car0', 13.3], ['van1', 30], ['car2', 61]], idle: 11.4, red: 78, loud: 1.05, bright: 0.95 },
  2: { ...CAR, bands: [['car0', 13.3], ['van1', 30], ['car2', 61]], idle: 10.2, red: 66, loud: 1.1, bright: 0.9 },
  3: { ...CAR, idle: 15, red: 100, loud: 0.85, bright: 1.1 },
  scooter: { bands: [['scoot0', 12], ['scoot1', 28], ['scoot2', 47.6]], pull: null, start: 'scootStart', caught: 0.7, idle: 11.5, red: 72, loud: 0.75, bright: 1.15 },
  // one engine throughout, let down to the slow thump of a big single
  motorbike: { bands: [['bike0', 15], ['bike1', 29.6], ['bike2', 38.5]], pull: ['bikePull', 34], start: 'bikeStart', caught: 0.9, idle: 10.6, red: 52, loud: 1.1, bright: 1.1 },
};

const two = (kind) => kind === 'scooter' || kind === 'motorbike';
const num = (v, or = 0) => (Number.isFinite(v) ? v : or);

// ------------------------------------------------------------ the few still made here: arrays only

/** Centres it and brings it to this loudness, or as near as its peaks allow. */
function level(x, rms, most = 0.92) {
  let mean = 0, sum = 0, top = 0;
  for (const v of x) mean += v;
  mean /= x.length;
  for (let i = 0; i < x.length; i++) { const v = (x[i] -= mean); sum += v * v; top = Math.max(top, Math.abs(v)); }
  const g = top ? Math.min(rms / Math.sqrt(sum / x.length), most / top) : 0;
  for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}

const HITS = {
  // the weight of it
  thud(rng, x) {
    let low = 0, a = 0;
    for (let i = 0; i < x.length; i++) {
      const s = i / SR;
      a += (TAU * (42 + 75 * Math.exp(-s * 22))) / SR;
      low += (rng() * 2 - 1 - low) * (0.03 + 0.2 * Math.exp(-s * 30));
      x[i] = Math.min(1, s * 900) * (Math.sin(a) * Math.exp(-s * 9) + low * 2.4 * Math.exp(-s * 13));
    }
  },
  unlatch(rng, x) { clicks(rng, x, [[0.002, 1, 2300, 260], [0.045, 0.8, 1500, 200], [0.05, 0.5, 260, 60], [0.12, 0.25, 420, 45]]); },
  shut(rng, x) { clicks(rng, x, [[0.002, 1.1, 88, 24], [0.004, 0.6, 175, 38], [0.006, 0.4, 1250, 150], [0.034, 0.5, 1900, 190], [0.05, 0.22, 640, 70]]); },
};
const LONG = { thud: 0.55, unlatch: 0.28, shut: 0.36 };

function clicks(rng, x, list) {
  for (const [when, g, f, fade] of list) for (let i = Math.floor(when * SR); i < x.length; i++) {
    const s = i / SR - when;
    x[i] += (Math.sin(TAU * f * s) + (rng() * 2 - 1) * 0.5 * Math.exp(-s * 150)) * g * Math.exp(-s * fade) * Math.min(1, Math.max(0, s) * 2500);
  }
}

/** Something heard once: thud, unlatch, shut. */
function strike(name) {
  const x = new Float32Array(Math.round(LONG[name] * SR));
  HITS[name](mulberry32(name.length * 101 + 3), x);
  level(x, 1, 0.9);
  for (let i = 1, n = Math.round(SR * 0.03); i <= n; i++) x[x.length - i] *= (i - 1) / n; // ends in silence
  return x;
}

// ------------------------------------------------------------ playing them

export class RideSound {
  constructor(audio) {
    this.audio = audio;
    this.made = {};      // what strike() made, kept
    this.kind = null; this.live = null;
    this.hooting = false; this.scraping = 0;
    this.dead = this.seen = false;
    this.at = 0; this.catchAt = 0; this.load = 0; this.t = 0; this.since = 0;
    this.hitAt = -1; this.hitHard = 0; this.crying = 0;
  }

  /** From here on `kind` is being driven. Its engine is running, unless starter() follows. */
  start(kind) {
    if (!ENGINES[kind]) kind = 0;
    if (this.kind === kind) { if (this.dead) this.revive(); return; }
    if (this.kind !== null) this.stop();
    this.kind = kind;
    this.dead = this.seen = false; this.load = 0; this.scraping = 0; this.at = -1;
    if (this.audio.ready) this.wire(); // or as soon as the recordings are here: see update()
  }

  loop(buf, type, freq, rate = 1, dest = this.live.out) {
    const ctx = this.audio.ctx, src = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    src.buffer = buf; src.loop = true; src.playbackRate.value = rate; gain.gain.value = 0;
    filter.type = type; filter.frequency.value = freq; filter.Q.value = 0.6;
    src.connect(filter); filter.connect(gain); gain.connect(dest); src.start(ctx.currentTime);
    this.live.srcs.push(src);
    return { src, filter, gain };
  }

  /** The same of a recording. */
  real(name, opts = {}) {
    const made = this.audio.loop(name, { dest: this.live.out, ...opts });
    this.live.srcs.push(made.src);
    return made;
  }

  /** Everything that sounds for as long as he drives. */
  wire() {
    const A = this.audio, ctx = A.ctx, out = ctx.createGain(), tone = ctx.createBiquadFilter(), engine = ctx.createGain();
    out.connect(A.world); // silent whenever the city is: paused, or out of play
    tone.type = 'lowpass'; tone.frequency.value = 500; tone.Q.value = 0.5; engine.gain.value = 0;
    tone.connect(engine); engine.connect(out);
    const L = (this.live = { out, tone, engine, srcs: [], bands: [], pull: null, tyre: null, metal: null, horn: null });
    const E = ENGINES[this.kind], bike = two(this.kind);
    L.bands = E.bands.map(([name, beat]) => ({ ...this.real(name, { dest: tone, rate: E.idle / beat }), beat }));
    if (E.pull) L.pull = { ...this.real(E.pull[0], { dest: tone }), beat: E.pull[1] };
    L.tyre = this.real('skid', { type: 'highpass', freq: 300 });
    L.metal = this.real('scrape');
    L.horn = this.real(bike ? 'hornBike' : 'hornCar', { rate: { 1: 0.94, 2: 0.88, 3: 1.06, scooter: 1.12 }[this.kind] || 1 });
    this.scrape(this.scraping);
    if (this.hooting) this.horn(true);
    L.road = this.loop(A.brown, 'lowpass', 200);
    L.wind = this.loop(A.noise, 'bandpass', 500);
    L.spray = this.loop(A.noise, 'highpass', 2200, 0.8);
  }

  /** Every frame of driving. */
  update(dt, s) {
    if (this.kind === null || !this.audio.ctx) return;
    if (!this.live && this.audio.ready) this.wire();
    const L = this.live, now = this.audio.ctx.currentTime;
    this.t += dt; this.since += dt;
    if (!L || (now - this.at < TICK && this.at >= 0)) return;
    const gone = Math.min(0.2, this.since);
    this.at = now; this.since = 0;
    if (s.alive === false) { if (!this.dead) this.die(); this.seen = true; } else if (this.dead && this.seen) this.revive();

    const E = ENGINES[this.kind], bike = two(this.kind), set = (param, v, tc = 0.05) => param.setTargetAtTime(v, now, tc);
    const speed = Math.abs(num(s.speed)), air = s.air > 0 || s.air === true, wet = clamp(+s.wet || 0, 0, 1), changing = num(s.shift) > 0.04;
    const slip = air ? 0 : clamp(num(s.slip), 0, 1), spin = air ? 0 : clamp(num(s.wheelspin), 0, 1);

    if (!this.dead) {
      const idle = num(s.idle, 800), red = Math.max(idle + 500, num(s.red, 6000)), gas = clamp(num(s.gas), 0, 1);
      const high = clamp((num(s.rev, idle) - idle) / (red - idle), -0.05, 1.08), up = clamp(high, 0, 1), calm = (1 - up) ** 4;
      this.load += ((changing ? 0 : gas) - this.load) * Math.min(1, gone * (changing ? 30 : 14));
      if (now < this.catchAt && gas > 0.2) this.catchAt = now; // he is off before it has settled
      const since = now - this.catchAt;
      let beat = E.idle + (E.red - E.idle) * high;
      beat *= 1 + calm * (1 - gas) * 0.012 * (Math.sin(this.t * 5.3) + Math.sin(this.t * 8.9 + 1)); // it hunts a little at rest
      this.turn(beat, this.load * (0.35 + 0.65 * up), now, 0.045);
      const lift = 0.27 + 0.2 * up + this.load * (0.16 + 0.42 * up);
      set(L.engine.gain, clamp(since / 0.5, 0, 1) * 0.38 * E.loud * lift * (changing ? 0.6 : 1), changing ? 0.025 : 0.05);
      set(L.tone.frequency, (1900 + 1300 * up + this.load * (1800 + 4500 * up)) * E.bright, changing ? 0.03 : 0.07);
    }

    const w = clamp(speed / 40, 0, 1), rolls = air ? 0 : 1;
    set(L.road.gain.gain, rolls * (bike ? 0.13 : 0.24) * w ** 0.8, 0.1);
    set(L.road.filter.frequency, 130 + w * 520, 0.15);
    set(L.wind.gain.gain, (bike ? 0.17 : 0.075) * w * w, 0.15);
    set(L.wind.filter.frequency, 380 + w * 900, 0.15);
    const slide = clamp((slip - 0.12) / 0.6, 0, 1) * clamp(speed / 5, 0, 1), burn = clamp((spin - 0.1) / 0.6, 0, 1) * 0.8, cry = Math.max(slide, burn);
    set(L.spray.gain.gain, rolls * wet * (0.055 * w + 0.07 * cry), 0.08);
    this.crying = cry;
    if (L.tyre) {
      set(L.tyre.gain.gain, 0.22 * cry * (1 - 0.85 * wet) * (bike ? 0.7 : 1), cry > 0 ? 0.045 : 0.06);
      set(L.tyre.src.playbackRate, (bike ? 1.12 : 0.92) + 0.16 * cry + 0.1 * w - (burn > slide ? 0.12 : 0), 0.09);
    }
  }

  /** Sets how fast the engine beats, and how hard it is pulling (0..1). */
  turn(beat, pulling, now, tc) {
    const { bands: B, pull } = this.live;
    const k = beat < B[1].beat ? 0 : 1, f = clamp(Math.log(beat / B[k].beat) / Math.log(B[k + 1].beat / B[k].beat), 0, 1);
    const hard = pull ? pulling * 0.8 : 0, rest = Math.sqrt(1 - hard * hard * 0.7);
    B.forEach((band, i) => {
      const share = i === k ? Math.cos(f * Math.PI / 2) : i === k + 1 ? Math.sin(f * Math.PI / 2) : 0; // as loud half way as at either end
      band.src.playbackRate.setTargetAtTime(beat / band.beat, now, tc);
      band.gain.gain.setTargetAtTime(share * rest, now, 0.06);
    });
    if (!pull) return;
    pull.src.playbackRate.setTargetAtTime(Math.max(0.5, beat / pull.beat), now, tc);
    pull.gain.gain.setTargetAtTime(hard, now, 0.07);
  }

  /** He gets out: gone in a fifth of a second. The buffers are kept. */
  stop() {
    const L = this.live;
    this.kind = this.live = null;
    this.hooting = false; this.scraping = 0; this.dead = this.seen = false; this.catchAt = 0;
    if (!L) return;
    const now = this.audio.ctx.currentTime;
    L.out.gain.setTargetAtTime(0, now, 0.035);
    for (const src of L.srcs) src.stop(now + 0.22);
    L.srcs[0].onended = () => L.out.disconnect();
  }

  /** Sounds for as long as it is on. */
  horn(on) {
    this.hooting = !!on;
    const g = this.live?.horn?.gain.gain;
    if (g) g.setTargetAtTime(on ? 0.36 : 0, this.audio.ctx.currentTime, on ? 0.008 : 0.025);
  }

  /** Metal against something: 0 none, 1 hard. Holds until it is told otherwise. */
  scrape(on) {
    const v = (this.scraping = clamp(+on || 0, 0, 1)), L = this.live?.metal;
    if (!L || (v === L.was && v === 0)) return;
    const now = this.audio.ctx.currentTime;
    if (v && L.was && now - L.when < TICK) return;
    L.was = v; L.when = now;
    L.gain.gain.setTargetAtTime(0.32 * v ** 0.8, now, v ? 0.03 : 0.05);
    L.src.playbackRate.setTargetAtTime(0.8 + 0.35 * v, now, 0.08);
  }

  door(open) { this.once(open ? 'unlatch' : 'shut', open ? 0.2 : 0.4); }

  /** The starter motor; the engine is heard once it has caught. */
  starter() {
    if (!this.audio.ctx) return;
    const E = ENGINES[this.kind], small = two(this.kind);
    this.revive();
    this.catchAt = this.audio.ctx.currentTime + E.caught;
    this.live?.engine.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.02);
    this.audio.hear(E.start, small ? 0.2 : 0.22, { dest: this.audio.world, vary: 0.03 });
  }

  /** Running into something at `speed` m/s; metal (0..1 or true) if it was metal too. */
  knock(speed, metal) {
    if (!this.audio.ctx) return;
    const v = Math.abs(num(speed)), now = this.audio.ctx.currentTime, hard = clamp(v / 20, 0, 1);
    if (v < 0.4 || (now - this.hitAt < 0.12 && hard < this.hitHard * 1.6)) return; // one crash is several touches
    this.hitAt = now; this.hitHard = hard;
    const bike = two(this.kind), m = clamp(+metal || 0, 0, 1), big = hard ** 0.7, pitch = bike ? 1.25 : 1;
    this.once('thud', (bike ? 0.55 : 0.75) * big, pitch);
    if (v > 1.5) this.audio.hear(v > 9 ? ['crash0', 'crash1'] : ['crunch0', 'crunch1'], (0.4 + 0.3 * m) * big, { rate: pitch * (1.15 - 0.2 * hard) });
    if (v > (bike ? 9 : 7)) this.audio.hear(['glass0', 'glass1'], (bike ? 0.16 : 0.32) * (0.4 + 0.6 * hard), { when: 0.03 });
  }

  /** The tyres let go of their slide: the squeal is cut off with one last chirp. */
  skidStop() {
    const L = this.live?.tyre;
    if (!L) return;
    const now = this.audio.ctx.currentTime;
    L.gain.gain.setTargetAtTime(0, now, 0.025);
    if (this.crying > 0.1) L.src.playbackRate.setTargetAtTime(0.72, now, 0.04);
  }

  /** The engine gives out: it runs down and stops. Silent until starter(), or until it is alive again. */
  die() {
    if (this.dead) return;
    this.dead = true; this.seen = false;
    const L = this.live;
    if (!L) return;
    const now = this.audio.ctx.currentTime;
    this.turn(ENGINES[this.kind].idle * 0.35, 0, now, 0.3);
    L.tone.frequency.setTargetAtTime(320, now, 0.15);
    const g = L.engine.gain;
    for (const [when, v] of [[0, 0.05], [0.16, 0.13], [0.26, 0.04], [0.42, 0.09], [0.52, 0]]) g.setTargetAtTime(v, now + when, 0.035); // two last coughs
  }

  revive() {
    this.dead = this.seen = false;
    this.live?.engine.gain.cancelScheduledValues(this.audio.ctx.currentTime); // coughs still to come
  }

  /** A made sound, once. */
  once(name, vol, rate = 1) {
    const { audio: A } = this;
    if (!A.ctx) return;
    if (!this.made[name]) {
      const data = strike(name), b = (this.made[name] = A.ctx.createBuffer(1, data.length, SR));
      b.getChannelData(0).set(data);
    }
    A.play(this.made[name], vol, 0, rate * (0.95 + Math.random() * 0.1));
  }
}
