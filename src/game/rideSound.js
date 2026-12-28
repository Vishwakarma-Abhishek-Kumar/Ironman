import { mulberry32, clamp } from '../core/util.js';

// What driving sounds like: the engine, the tyres, the road, the wind, and what is hit. Every sound is
// worked out once into a short buffer; after that it is only played faster, slower, louder or duller.
// An engine is a row of bangs in a pipe, so that is how it is made: three loops a vehicle, for low,
// middling and high revs. Each holds a whole number of turns and they start together, so their bangs
// stay in step while one fades into the next.

const SR = 24000;         // samples a second in the made sounds: plenty for these, and half the work
const TICK = 0.03;        // seconds between changes of level
const SPARE = 3;          // milliseconds of a frame that may go on making them
const TAU = Math.PI * 2;

// at: revs of the three loops; fire: bangs in two turns; rough: how unlike each other the cylinders are;
// uneven: how unlike one bang is to the next; width: length of a bang against the gap between two;
// pipe: [Hz, sharpness, level] of the exhaust and body; clack: the same for the hard knock of a diesel
// or the valves; breath: air through it; whine: [turns of the belt, level]; loud, bright: in the mix
const ENGINES = {
  0: { at: [950, 2500, 5000], fire: 4, rough: 0.05, uneven: 0.05, width: 0.2, pipe: [[88, 1.6, 1], [215, 1.6, 0.8], [540, 1.5, 0.5]], clack: [[1900, 3, 0.05]], breath: 0.16, drive: 1.1, loud: 0.9, bright: 0.85 },
  1: { at: [850, 2100, 4200], fire: 4, rough: 0.14, uneven: 0.1, width: 0.13, pipe: [[70, 1.7, 1], [165, 1.8, 0.8], [430, 1.6, 0.55]], clack: [[1250, 4, 0.5], [2350, 5, 0.42], [3600, 5, 0.2]], breath: 0.2, drive: 1.6, loud: 1, bright: 1.1 },
  2: { at: [800, 1900, 3700], fire: 4, rough: 0.2, uneven: 0.13, width: 0.12, pipe: [[62, 1.8, 1], [140, 1.8, 0.9], [370, 1.6, 0.6]], clack: [[1050, 4, 0.7], [1950, 5, 0.6], [3100, 5, 0.3]], breath: 0.22, drive: 1.8, loud: 1.05, bright: 1.15 },
  3: { at: [1000, 2600, 5100], fire: 4, rough: 0.09, uneven: 0.07, width: 0.15, pipe: [[125, 1.6, 0.9], [330, 2.2, 0.8], [840, 2.4, 0.5]], clack: [[2300, 3, 0.09]], breath: 0.18, drive: 1.2, loud: 0.8, bright: 1.05 },
  scooter: { at: [1700, 3900, 6700], fire: 1, rough: 0, uneven: 0.12, width: 0.05, pipe: [[165, 2, 0.9], [470, 2.6, 0.8], [1150, 3, 0.4]], clack: [[2700, 3, 0.16]], breath: 0.2, drive: 1.4, whine: [38, 0.5], loud: 0.75, bright: 1.15 },
  motorbike: { at: [1500, 3900, 7800], fire: 1, rough: 0, uneven: 0.09, width: 0.055, pipe: [[82, 2.2, 1.2], [205, 2.6, 0.9], [560, 2.6, 0.42]], clack: [[2100, 3, 0.12]], breath: 0.2, drive: 1.9, loud: 1, bright: 1 },
};

const two = (kind) => kind === 'scooter' || kind === 'motorbike';
const num = (v, or = 0) => (Number.isFinite(v) ? v : or);

// ------------------------------------------------------------ making the sounds: arrays only

/** Adds `x` rung at `freq` to `out`. `x` is a loop, so it is run round twice and the end meets the start. */
function ring(x, freq, q, level, out) {
  const n = x.length, r = Math.exp((-Math.PI * freq) / (q * SR)), a = 2 * r * Math.cos((TAU * freq) / SR), b = r * r, g = (level * (1 - b)) / 2;
  let y1 = 0, y2 = 0;
  for (let lap = 0; lap < 2; lap++) for (let i = 0; i < n; i++) {
    const y = x[i] - x[i < 2 ? i + n - 2 : i - 2] + a * y1 - b * y2;
    y2 = y1; y1 = y;
    if (lap) out[i] += y * g;
  }
}

/** Takes the edge off a loop, in place. */
function soften(x, freq) {
  const k = 1 - Math.exp((-TAU * freq) / SR);
  let y = 0;
  for (let lap = 0; lap < 2; lap++) for (let i = 0; i < x.length; i++) { y += (x[i] - y) * k; if (lap) x[i] = y; }
  return x;
}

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

/** The longer ones are made in stages, so that a slow phone can spread them over many frames. */
const whole = (work) => { let w; do w = work.next(); while (!w.done); return w.value; };

const hiss = (n, rng) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rng() * 2 - 1; return x; };

/** One loop of an engine; band 0, 1, 2 is low, middling, high revs. `rev` is what it turns at as made. */
export const engineLoop = (kind, band) => whole(engineWork(kind, band));
function* engineWork(kind, band) {
  const E = ENGINES[kind] || ENGINES[0], rng = mulberry32(31 + band * 7 + E.at[0]);
  const long = (SR * 120) / E.at[band], turns = Math.max(6, Math.round(((band ? 0.8 : 1.2) * SR) / long));
  const n = Math.round(turns * long), cycle = n / turns, gap = cycle / E.fire;
  const push = new Float32Array(n), hard = new Float32Array(n), out = new Float32Array(n), air = hiss(n, rng);
  const own = Array.from({ length: E.fire }, () => 1 + (rng() * 2 - 1) * E.rough * 1.6);
  const w = gap * E.width * (1 + band * 0.25), steady = 1 - band * 0.3, knock = SR * 0.0011;
  yield;
  for (let c = 0; c < turns; c++) for (let k = 0; k < E.fire; k++) {
    if (!k && c % 3 === 2) yield;
    const loud = own[k] * (1 + (rng() * 2 - 1) * E.uneven * steady), at = (c + k / E.fire) * cycle + (rng() * 2 - 1) * gap * E.uneven * 0.12 * steady;
    const first = Math.ceil(at), sharp = 0.7 + rng() * 0.6;
    const die = Math.exp(-1 / w), soon = Math.exp(-1 / knock);
    for (let i = first, end = first + Math.min(n - 1, w * 8), g = Math.exp(1 - (first - at) / w) * loud; i < end; i++, g *= die) {
      const j = (i + n) % n, p = ((i - at) / w) * g;
      push[j] += p + p * air[j] * E.breath;
    }
    for (let i = first, end = first + knock * 7, g = sharp * loud; i < end; i++, g *= soon) { const j = (i + n) % n; hard[j] += air[(j * 7 + 13) % n] * g; }
    // the valves, between the bangs
    for (let i = Math.ceil(at + gap / 2), end = i + knock * 4, g = 0.4; i < end; i++, g *= soon * soon) { const j = (i + n) % n; hard[j] += air[(j * 5 + 7) % n] * g; }
  }
  // what leaves the end of a pipe is the change in the flow, not the flow: that is where the rasp comes from
  const slow = soften(push.slice(), 700);
  for (let i = 0; i < n; i++) push[i] -= slow[i] * 0.985;
  for (const [f, q, g] of E.pipe) { yield; ring(push, f, q, g, out); }
  yield;
  ring(push, 1500, 0.7, 0.35, out); // the open end of the pipe
  for (const [f, q, g] of E.clack) { yield; ring(hard, f, q, g * [2.2, 1.1, 0.6][band], out); } // it drowns as the revs rise
  yield;
  let sum = 0;
  for (const v of out) sum += v * v;
  const hot = (E.drive * 0.42) / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * hot);
  yield;
  if (E.whine && band) {
    const [teeth, g] = E.whine, sway = soften(hiss(n, rng), 9);
    level(sway, 0.5, 2);
    for (let i = 0; i < n; i++) { const v = Math.sin((TAU * teeth * i) / cycle + sway[i] * 0.8); out[i] += (v + v * v * 0.4) * g * (0.1 + 0.07 * band) * (1 + sway[i] * 0.5); }
    yield;
  }
  return { data: level(soften(out, 5200), 0.22), rev: (120 * SR) / cycle };
}

/** Rubber sliding on tar: two tyres that grab and let go, never quite steadily, in a rush of air. */
export const squeal = () => whole(squealWork());
function* squealWork() {
  const n = Math.round(SR * 1.3), rng = mulberry32(5), out = new Float32Array(n), air = hiss(n, rng), rush = new Float32Array(n);
  for (const [f, g, sway] of [[745, 1, 5.5], [893, 0.7, 7]]) {
    yield;
    const waves = Math.round((f * n) / SR), slow = level(soften(hiss(n, rng), 14), 1, 9);
    yield;
    const quick = level(soften(hiss(n, rng), 90), 1, 9), amp = level(soften(hiss(n, rng), 11), 1, 9);
    yield;
    for (let i = 0; i < n; i++) {
      const a = (TAU * waves * i) / n + slow[i] * sway + quick[i] * 0.55, s = Math.sin(a);
      out[i] += (s + s * s + 0.3 * s * s * s) * g * Math.max(0.12, 1 + amp[i] * 0.45);
    }
  }
  yield;
  ring(air, 900, 1.1, 2.2, rush); ring(air, 2300, 1.2, 1.1, rush);
  yield;
  for (let i = 0; i < n; i++) out[i] = Math.tanh((out[i] * 0.5 + rush[i]) * 0.9);
  return level(soften(out, 6000), 0.22);
}

/** Sheet metal dragged along a wall or the road. */
export const scraping = () => whole(scrapeWork());
function* scrapeWork() {
  const n = Math.round(SR * 1.5), rng = mulberry32(9), out = new Float32Array(n), x = hiss(n, rng);
  yield;
  const slow = level(soften(hiss(n, rng), 22), 1, 9), grit = level(soften(hiss(n, rng), 160), 1, 9);
  for (let i = 0; i < n; i++) x[i] *= Math.max(0.08, 0.6 + slow[i] * 0.35 + grit[i] * 0.35);
  for (const [f, q, g] of [[310, 3, 0.9], [870, 9, 1.1], [1430, 14, 1.2], [2210, 16, 1.1], [3370, 14, 0.9], [4900, 5, 0.6]]) { yield; ring(x, f, q, g * Math.sqrt(q), out); }
  return level(out, 0.2);
}

/** Two discs buzzing a third apart in a car, one thin one on a bike. Half a second is a whole number of waves. */
export function hooter(small) {
  const n = SR / 2, x = new Float32Array(n), out = new Float32Array(n);
  for (const [f, g] of small ? [[640, 1], [644, 0.45]] : [[416, 1], [520, 0.85]]) for (let i = 0; i < n; i++) {
    const s = Math.sin((TAU * f * i) / SR);
    x[i] += Math.tanh(s * 3 + 0.8) * g;
  }
  for (const [f, q, g] of small ? [[700, 1, 0.6], [2700, 3, 1.3], [4100, 4, 0.7]] : [[480, 1, 0.8], [1900, 2.5, 1], [2900, 3.5, 0.8]]) ring(x, f, q, g, out);
  return level(out, 0.25);
}

const HITS = {
  // the weight of it
  *thud(rng, x) {
    let low = 0, a = 0;
    for (let i = 0; i < x.length; i++) {
      const s = i / SR;
      a += (TAU * (42 + 75 * Math.exp(-s * 22))) / SR;
      low += (rng() * 2 - 1 - low) * (0.03 + 0.2 * Math.exp(-s * 30));
      x[i] = Math.min(1, s * 900) * (Math.sin(a) * Math.exp(-s * 9) + low * 2.4 * Math.exp(-s * 13));
    }
  },
  // panels folding: a crowd of small cracks, then the sheet ringing dully
  *crunch(rng, x) {
    const n = x.length, hit = new Float32Array(n);
    for (let k = 0; k < 46; k++) {
      const at = Math.floor(rng() ** 2.2 * n * 0.55), g = (0.35 + rng()) * Math.exp((-at / SR) * 6), w = SR * (0.0008 + rng() * 0.004);
      for (let i = at; i < Math.min(n, at + w * 7); i++) hit[i] += (rng() * 2 - 1) * g * Math.exp((at - i) / w);
    }
    hit.fill(0, n - 2);
    for (const [f, q, g] of [[190, 3, 1.4], [420, 5, 1.6], [760, 7, 1.6], [1340, 8, 1.4], [2250, 6, 1.1], [3900, 3, 0.8]]) { yield; struck(hit, f, q, g, x); }
  },
  // the burst, then the pieces coming down
  *glass(rng, x) {
    const n = x.length;
    let last = 0;
    for (let i = 0; i < n; i++) { const v = rng() * 2 - 1; x[i] = (v - last) * 0.5 * Math.min(1, (i / SR) * 1500) * Math.exp((-i / SR) * 26); last = v; }
    for (let k = 0; k < 34; k++) {
      if (k % 5 === 0) yield;
      const at = Math.floor((k < 10 ? rng() * 0.05 : 0.04 + rng() ** 1.6 * 0.75) * SR), f = 2600 + rng() * 6200, g = (0.12 + rng() * 0.3) * Math.exp((-at / SR) * 2.4), fade = 45 + rng() * 120;
      for (let i = at; i < Math.min(n, at + (SR * 7) / fade); i++) { const s = (i - at) / SR; x[i] += Math.sin(TAU * f * s) * g * Math.exp(-s * fade) * Math.min(1, s * 3000); }
    }
  },
  *unlatch(rng, x) { yield* clicks(rng, x, [[0.002, 1, 2300, 260], [0.045, 0.8, 1500, 200], [0.05, 0.5, 260, 60], [0.12, 0.25, 420, 45]]); },
  *shut(rng, x) { yield* clicks(rng, x, [[0.002, 1.1, 88, 24], [0.004, 0.6, 175, 38], [0.006, 0.4, 1250, 150], [0.034, 0.5, 1900, 190], [0.05, 0.22, 640, 70]]); },
  // the starter motor heaving the engine over: it slows at each squeeze, then the engine catches
  *crank(rng, x) { yield* churn(rng, x, 9, 330); },
  *crankSmall(rng, x) { yield* churn(rng, x, 7, 560); },
};
const LONG = { thud: 0.55, crunch: 0.6, glass: 1, unlatch: 0.28, shut: 0.36, crank: 0.72, crankSmall: 0.5 };

/** As ring(), for a sound that happens once. */
function struck(x, freq, q, g, out) {
  const r = Math.exp((-Math.PI * freq) / (q * SR)), a = 2 * r * Math.cos((TAU * freq) / SR), b = r * r, k = (g * (1 - b)) / 2;
  let y1 = 0, y2 = 0;
  for (let i = 2; i < x.length; i++) { const y = x[i] - x[i - 2] + a * y1 - b * y2; y2 = y1; y1 = y; out[i] += y * k; }
}

function* clicks(rng, x, list) {
  for (const [when, g, f, fade] of list) { yield; for (let i = Math.floor(when * SR); i < x.length; i++) {
    const s = i / SR - when;
    x[i] += (Math.sin(TAU * f * s) + (rng() * 2 - 1) * 0.5 * Math.exp(-s * 150)) * g * Math.exp(-s * fade) * Math.min(1, Math.max(0, s) * 2500);
  } }
}

function* churn(rng, x, squeezes, pitch) {
  let a = 0, turn = 0, low = 0;
  const end = x.length / SR;
  for (let i = 0; i < x.length; i++) {
    if (i % 4000 === 0) yield;
    const s = i / SR, load = 0.5 + 0.5 * Math.sin(turn), up = Math.min(1, s * 12);
    turn += (TAU * (squeezes / end) * (0.75 + 0.5 * (s / end))) / SR;
    a += (TAU * pitch * up * (1 - load * 0.22) * (1 + 0.25 * (s / end))) / SR;
    low += (rng() * 2 - 1 - low) * 0.12;
    const saw = Math.sin(a) + 0.6 * Math.sin(a * 2 + 0.4) + 0.45 * Math.sin(a * 3) + 0.25 * Math.sin(a * 5);
    x[i] = Math.tanh((saw * (0.3 + 0.25 * load) + low * (0.5 + load * 2)) * 0.9) * Math.min(1, s * 60);
  }
}

/** Something heard once: thud, crunch, glass, unlatch, shut, crank, crankSmall. */
export const strike = (name) => whole(strikeWork(name));
function* strikeWork(name) {
  const x = new Float32Array(Math.round(LONG[name] * SR));
  yield* HITS[name](mulberry32(name.length * 101 + 3), x);
  yield;
  level(x, 1, 0.9);
  for (let i = 1, n = Math.round(SR * 0.03); i <= n; i++) x[x.length - i] *= (i - 1) / n; // ends in silence
  return x;
}

// ------------------------------------------------------------ playing them

export class RideSound {
  constructor(audio) {
    this.audio = audio;
    this.made = {};      // buffers, kept for the next vehicle
    this.half = {};      // sounds begun and not finished
    this.revs = {};      // what each engine loop turns at as made
    this.jobs = [];      // what is still to be made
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
    const small = two(kind);
    this.jobs = [`${kind}:0`, `${kind}:1`, `${kind}:2`, 'live', small ? 'hooterSmall' : 'hooter', 'squeal', 'thud', 'crunch', 'scraping', 'glass', 'shut', 'unlatch'];
    this.step(); // the first part now; the rest while the starter turns
  }

  /** A made sound as a buffer. If it is not there yet it is made now, unless `spread`: then a stage of it is. */
  get(name, spread) {
    if (this.made[name]) return this.made[name];
    const cut = name.indexOf(':');
    const work = (this.half[name] ??= cut > 0 ? engineWork(name.slice(0, cut), +name.slice(cut + 1)) : name === 'squeal' ? squealWork() : name === 'scraping' ? scrapeWork() : name.startsWith('hooter') ? null : strikeWork(name));
    let data = null;
    if (work && spread) { const w = work.next(); if (!w.done) return null; data = w.value; } else if (work) data = whole(work);
    else data = hooter(name !== 'hooter');
    delete this.half[name];
    if (cut > 0) { this.revs[name] = data.rev; data = data.data; }
    const b = this.audio.ctx.createBuffer(1, data.length, SR);
    b.getChannelData(0).set(data);
    return (this.made[name] = b);
  }

  /** Goes on making what is still to be made, for as long as this frame can spare. */
  step() {
    if (!this.audio.ctx) return;
    const until = performance.now() + SPARE;
    while (this.jobs.length && performance.now() < until) {
      const job = this.jobs[0], b = job === 'live' ? null : this.get(job, true);
      if (job !== 'live' && !b) continue;
      this.jobs.shift();
      if (job === 'live') this.wire();
      const L = this.live;
      if (L && job === 'squeal') L.tyre = this.loop(b, 'highpass', 300);
      if (L && job === 'scraping') { L.metal = this.loop(b, null); this.scrape(this.scraping); }
      if (L && job.startsWith('hooter')) {
        L.horn = this.loop(b, null, 0, { 1: 0.94, 2: 0.88, 3: 1.06, scooter: 1.1 }[this.kind] || 1);
        if (this.hooting) this.horn(true);
      }
    }
  }

  loop(buf, type, freq = 0, rate = 1, dest = this.live.out) {
    const ctx = this.audio.ctx, src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf; src.loop = true; src.playbackRate.value = rate; gain.gain.value = 0;
    let filter = null;
    if (type) { filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = 0.6; src.connect(filter); filter.connect(gain); } else src.connect(gain);
    gain.connect(dest); src.start(ctx.currentTime);
    this.live.srcs.push(src);
    return { src, filter, gain };
  }

  /** Everything that sounds for as long as he drives. */
  wire() {
    const A = this.audio, ctx = A.ctx, out = ctx.createGain(), tone = ctx.createBiquadFilter(), engine = ctx.createGain();
    out.connect(A.world); // silent whenever the city is: paused, or out of play
    tone.type = 'lowpass'; tone.frequency.value = 500; tone.Q.value = 0.5; engine.gain.value = 0;
    tone.connect(engine); engine.connect(out);
    const L = (this.live = { out, tone, engine, srcs: [], bands: [], tyre: null, metal: null, horn: null });
    const from = ENGINES[this.kind].at[0];
    for (let k = 0; k < 3; k++) {
      const rev = this.revs[`${this.kind}:${k}`], band = this.loop(this.get(`${this.kind}:${k}`), null, 0, from / rev, tone);
      band.rev = rev; L.bands.push(band);
    }
    L.road = this.loop(A.brown, 'lowpass', 200);
    L.wind = this.loop(A.noise, 'bandpass', 500);
    L.spray = this.loop(A.noise, 'highpass', 2200, 0.8);
  }

  /** Every frame of driving. */
  update(dt, s) {
    if (this.kind === null || !this.audio.ctx) return;
    if (this.jobs.length) this.step();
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
      let rev = clamp(num(s.rev, idle), idle * 0.6, red * 1.1);
      const high = clamp((rev - idle) / (red - idle), 0, 1), calm = (1 - high) ** 4;
      this.load += ((changing ? 0 : gas) - this.load) * Math.min(1, gone * (changing ? 30 : 14));
      rev *= 1 + calm * (1 - gas) * 0.014 * (Math.sin(this.t * 5.3) + Math.sin(this.t * 8.9 + 1)); // it hunts a little at rest
      const since = now - this.catchAt;
      if (since < 1.2) rev *= 1 + 0.55 * calm * Math.min(1, Math.max(0, since) * 12) * Math.exp(-Math.max(0, since) * 4); // the flare as it catches
      this.turn(rev, now, 0.035);
      const lift = 0.38 + 0.18 * high + this.load * (0.16 + 0.42 * high);
      set(L.engine.gain, since < 0 ? 0 : 0.35 * E.loud * lift * (changing ? 0.6 : 1), changing ? 0.025 : 0.05);
      set(L.tone.frequency, (1000 + 900 * high + this.load * (1100 + 2600 * high)) * E.bright, changing ? 0.03 : 0.07);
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

  /** Sets what the engine turns at. All three loops change by the same share, which keeps them in step. */
  turn(rev, now, tc) {
    const B = this.live.bands;
    const k = rev < B[1].rev ? 0 : 1, f = clamp(Math.log(rev / B[k].rev) / Math.log(B[k + 1].rev / B[k].rev), 0, 1);
    for (let i = 0; i < 3; i++) {
      const share = i === k ? 1 - f : i === k + 1 ? f : 0;
      B[i].src.playbackRate.setTargetAtTime(rev / B[i].rev, now, tc);
      B[i].gain.gain.setTargetAtTime(share ** 0.7, now, 0.05);
    }
  }

  /** He gets out: gone in a fifth of a second. The buffers are kept. */
  stop() {
    const L = this.live;
    this.kind = this.live = null; this.jobs.length = 0;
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
    const small = two(this.kind);
    this.revive();
    this.catchAt = this.audio.ctx.currentTime + (small ? 0.4 : 0.6);
    this.live?.engine.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.02);
    this.once(small ? 'crankSmall' : 'crank', small ? 0.13 : 0.19);
  }

  /** Running into something at `speed` m/s; metal (0..1 or true) if it was metal too. */
  knock(speed, metal) {
    if (!this.audio.ctx) return;
    const v = Math.abs(num(speed)), now = this.audio.ctx.currentTime, hard = clamp(v / 20, 0, 1);
    if (v < 0.4 || (now - this.hitAt < 0.12 && hard < this.hitHard * 1.6)) return; // one crash is several touches
    this.hitAt = now; this.hitHard = hard;
    const bike = two(this.kind), m = clamp(+metal || 0, 0, 1), big = hard ** 0.7, pitch = bike ? 1.25 : 1;
    this.once('thud', (bike ? 0.55 : 0.75) * big, pitch);
    if (v > 1.5) this.once('crunch', (0.28 + 0.24 * m) * big, pitch * (1.15 - 0.25 * hard));
    if (v > (bike ? 9 : 7)) this.once('glass', (bike ? 0.1 : 0.2) * (0.4 + 0.6 * hard), 1, 0.02);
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
    this.turn(ENGINES[this.kind].at[0] * 0.3, now, 0.3);
    L.tone.frequency.setTargetAtTime(320, now, 0.15);
    const g = L.engine.gain;
    for (const [when, v] of [[0, 0.05], [0.16, 0.13], [0.26, 0.04], [0.42, 0.09], [0.52, 0]]) g.setTargetAtTime(v, now + when, 0.035); // two last coughs
  }

  revive() {
    this.dead = this.seen = false;
    this.live?.engine.gain.cancelScheduledValues(this.audio.ctx.currentTime); // coughs still to come
  }

  once(name, vol, rate = 1, when = 0) {
    if (this.audio.ctx) this.audio.play(this.get(name), vol, when, rate * (0.95 + Math.random() * 0.1));
  }
}
