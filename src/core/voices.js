// Voices made from nothing but numbers: a buzzing throat, pushed through the shapes a mouth makes.
// They have the tune and rhythm of talk without any words in them. The words come from the computer's
// own speaking voices: see speech.js.

const RATE = 22050;
// the first three resonances of a mouth saying each vowel, for a man; a woman's lie about a sixth higher
const VOWELS = [[730, 1090, 2440], [570, 1840, 2480], [300, 2250, 3000], [480, 900, 2400], [330, 880, 2240], [600, 1200, 2400]];
const WIDTH = [90, 110, 160], LOUD = [1, 0.6, 0.28];

/** Runs `source(i, t)` through a mouth whose shape is `shape(t)`, one entry per resonance. */
function mouth(n, source, shape) {
  const out = new Float32Array(n), mem = [[0, 0], [0, 0], [0, 0]], k = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) {
    if (i % 110 === 0) { // the mouth moves slowly next to the throat
      shape(i / RATE).forEach((f, j) => {
        const r = Math.exp((-Math.PI * WIDTH[j]) / RATE), w = (2 * Math.PI * f) / RATE;
        k[j][0] = 2 * r * Math.cos(w); k[j][1] = -r * r; k[j][2] = (1 - r) * LOUD[j] * 2;
      });
    }
    const x = source(i, i / RATE);
    for (let j = 0; j < 3; j++) {
      const m = mem[j], y = k[j][2] * x + k[j][0] * m[0] + k[j][1] * m[1];
      m[1] = m[0]; m[0] = y;
      out[i] += y;
    }
  }
  return out;
}

function level(a, to) {
  let sum = 0, n = 0;
  for (const v of a) if (Math.abs(v) > 1e-4) { sum += v * v; n++; }
  const g = to / Math.sqrt(sum / Math.max(1, n));
  for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * g);
  return a;
}

/** Some seconds of one person talking. It begins and ends in silence, so it can go round and round. */
export function talk(woman, seconds, rng) {
  const base = woman ? 185 + rng() * 45 : 105 + rng() * 35, size = woman ? 1.17 : 1;
  const beats = []; // one per syllable
  let t = 0.05, tune = 1;
  while (t < seconds - 0.5) {
    const count = 3 + Math.floor(rng() * 8); // one breath
    for (let i = 0; i < count && t < seconds - 0.4; i++) {
      const long = (i === count - 1 ? 0.2 : 0.1) + rng() * 0.09;
      tune = 1.16 - 0.3 * (i / count) + (rng() - 0.5) * 0.22 + (i === count - 1 && rng() < 0.35 ? 0.3 : 0); // some end on a question
      beats.push({ t, long, f: base * tune, v: VOWELS[Math.floor(rng() * VOWELS.length)], loud: 0.6 + rng() * 0.4, hiss: rng() < 0.4 ? rng() : 0 });
      t += long + 0.015 + rng() * 0.035;
    }
    t += 0.18 + rng() * 0.6;
  }
  const n = Math.floor(seconds * RATE), pitch = new Float32Array(n), loud = new Float32Array(n), breath = new Float32Array(n);
  let shapeAt = 0;
  for (const b of beats) {
    const a = Math.floor(b.t * RATE), e = Math.min(n, Math.floor((b.t + b.long) * RATE));
    for (let i = a; i < e; i++) {
      const u = (i - a) / (e - a);
      pitch[i] = b.f * (1 + 0.05 * Math.sin(u * 3.1));
      loud[i] = b.loud * Math.min(1, u * 6, (1 - u) * 4);
      if (u < 0.25) breath[i] = b.hiss * 0.5 * Math.sin(u * 4 * Math.PI);
    }
  }
  const now = [...VOWELS[5]];
  let phase = 0;
  const voiced = mouth(n, (i) => {
    phase += (pitch[i] || base) / RATE;
    if (phase >= 1) phase -= 1;
    const throat = phase < 0.6 ? Math.sin((phase / 0.6) * Math.PI) ** 2 * (1 - phase) : -0.25;
    return (throat + (rng() - 0.5) * 0.12) * loud[i];
  }, (at) => {
    while (shapeAt < beats.length - 1 && at > beats[shapeAt].t + beats[shapeAt].long) shapeAt++;
    const goal = beats[shapeAt]?.v || VOWELS[5];
    for (let j = 0; j < 3; j++) now[j] += (goal[j] * size - now[j]) * 0.12;
    return now;
  });
  level(voiced, 0.22);
  let last = 0;
  for (let i = 0; i < n; i++) { const w = rng() - 0.5; voiced[i] += (w - last) * breath[i] * 0.3; last = w; } // s, sh, t
  return voiced;
}

/** One frightened shout. */
export function scream(woman, rng) {
  const long = 0.6 + rng() * 0.7, n = Math.floor((long + 0.1) * RATE), top = (woman ? 760 : 430) * (0.9 + rng() * 0.3), size = woman ? 1.17 : 1;
  const v = VOWELS[rng() < 0.75 ? 0 : 1].map((f) => f * size * 1.08);
  let phase = 0, rough = 0;
  return level(mouth(n, (i, t) => {
    const u = t / long;
    if (u >= 1) return 0;
    if (i % 60 === 0) rough = (rng() - 0.5) * 0.09;
    phase += (top * (0.72 + 0.34 * Math.min(1, u * 5) - 0.3 * u * u) * (1 + rough + 0.02 * Math.sin(t * 40))) / RATE;
    if (phase >= 1) phase -= 1;
    return ((phase < 0.45 ? Math.sin((phase / 0.45) * Math.PI) : -0.4) + (rng() - 0.5) * 0.35) * Math.min(1, u * 18, (1 - u) * 3.5);
  }, () => v), 0.3);
}

export function buffer(ctx, ...sides) {
  const b = ctx.createBuffer(sides.length, sides[0].length, RATE);
  sides.forEach((s, i) => b.copyToChannel(s, i));
  return b;
}

/** Many at once, all round the listener, from a few voices heard at other speeds and other moments. */
export function crowd(voices, seconds, count, rng) {
  const n = Math.floor(seconds * RATE), L = new Float32Array(n), R = new Float32Array(n);
  for (let k = 0; k < count; k++) {
    const v = voices[k % voices.length], speed = 0.88 + rng() * 0.26, from = Math.floor(rng() * n), pan = rng(), loud = 0.35 + rng() * 0.65;
    const l = Math.cos(pan * Math.PI / 2) * loud, r = Math.sin(pan * Math.PI / 2) * loud;
    for (let i = 0; i < n; i++) {
      const at = i * speed, j = Math.floor(at);
      if (j + 1 >= v.length) break;
      const s = v[j] + (v[j + 1] - v[j]) * (at - j), to = (from + i) % n;
      L[to] += s * l; R[to] += s * r;
    }
  }
  return [level(L, 0.2), level(R, 0.2)];
}
