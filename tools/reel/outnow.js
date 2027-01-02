// The "out now" reel: a short film. A warship comes over the city at night, one man suits up, and it ends with where to play.
// Cut to the last 88 beats of the theme, its second drop on beat 20, where he lands. Runs in the page of studio.mjs:
//   1. allsuits.js: film('vikrant', { name: 'suitup', plan: SUITUP }), hook(), group({ beats: 8 })
//   2. reload the page, then here: await film('arrive'), and so on for each of FLIGHTS; await sounds(); await make()
export const B = 60 / 130, FPS = 30, W = 1080, HH = 1920, BEATS = 88;
const HAND = 'http://localhost:5297', LINK = 'vikrant.abh-is-hek.workers.dev';
export const SUITUP = { beats: 8, cuts: [[[0, 0.55, 0.62], [2, 1.35, 0.55]], [[2, 1.45, 0.62], [4, 2.7, 0.6]], [[4, 3.0, 0.66], [5, 3.5, 0.66]], [[5, 6.85, 0.5], [6.2, 7.3, 0.46], [8, 8.0, 0.4]]] };
// [what was filmed, its first beat here, second of it at which it starts]
const CUT = [['arrive', 0, 0], ['suitup', 6, 0], ['slam', 14, 0], ['chase', 23, 0], ['ride', 28, 0], ['mace', 34, 0], ['hook', 38, 0], ['group', 42, 0], ['climb', 49, 0], ['core', 54, 0], ['fall', 60, 0], ['land', 67, 0.3], ['end', 75, 0]];
export const FLIGHTS = ['arrive', 'slam', 'chase', 'ride', 'mace', 'climb', 'core', 'fall', 'land'];
const until = (i) => CUT[i + 1]?.[1] ?? BEATS, at = (beat) => Math.round(beat * B * FPS);
const load = async (path) => { const r = await fetch(`${HAND}/file?from=${path}`); if (!r.ok) throw new Error(`not there: ${path}`); return r; };
const put = (path, body) => fetch(`${HAND}/save?to=${path}`, { method: 'POST', body: new Blob([body], { type: 'text/plain' }) });

// ---- the city: battle.js's shots, and one of his motorbike
async function stage() {
  if (window.__sf.state === 'loading' && !window.__in) { window.__in = true; document.getElementById('btnEnter').click(); } // nothing is loaded until he is let in
  for (let i = 0; i < 600 && window.__sf.state !== 'menu'; i++) await new Promise((r) => setTimeout(r, 100));
  const D = window.__D ||= await import('/tools/reel/director.js'), S = await import('/tools/reel/battle.js'), g = window.__sf.game, { v, ease, mix } = D;
  if (!window.__set) { window.__set = true; D.setup('high'); await D.settle(500); }
  const list = S.shots(D), X = 104 - 3.6, Z = 420;
  list.ride = { time: 'dusk', exposure: 0.7, at: [X + 1, 0.98, Z], air: false, seconds: 6 * B + 0.1,
    set: () => {
      const { garage } = g, item = garage.make(9, X, 0, Z, Math.PI, g.fx.flash.color.clone().setHex(0x1b3fd0), 0); garage.left.push(item);
      g.driving.enter({ ref: item, source: 'left', index: 0, name: 'motorbike' }); g.driving.phase = 'drive'; Object.assign(g.driving.sat, { inn: 1, door: 0 }); g.driving.ride.vz = -24; g.driving.sound.start(g.driving.kind);
      g.shield.offence = () => {}; for (const c of g.city.traffic.cars) if (Math.abs((c.axis === 'z' ? c.line : c.s) - 104) < 9) c.hidden = true;
    },
    act: (t, k) => { k.hold('KeyW'); },
    cam: (t, c) => { const r = g.driving.ride; if (!r) return; const k = ease(t / (6 * B)), a = mix(0.55, -0.5, k), d = mix(3.6, 4.4, k);
      c.position.set(r.x + Math.sin(a) * d, r.h + mix(0.5, 1.15, k), r.z - Math.cos(a) * d); c.up.set(Math.sin(mix(0.1, -0.08, k)), 1, 0); c.lookAt(r.x, r.h + 1.0, r.z); c.fov = 58; c.near = 0.2; c.position.x += Math.sin(t * 31) * 0.012; c.position.y += Math.sin(t * 37) * 0.012; } };
  // the warship alone: he is not there yet
  const { arrive } = list; list.arrive = { ...arrive, cam: (t, c, P) => { arrive.cam(t, c, P); P.model.root.visible = false; } };
  list.land.seconds = 8 * B + 0.5; // film slam and mace before it: they clear the street
  return { D, list };
}
export async function film(name, options = {}) { const { D, list } = await stage(); return JSON.stringify(await D.flight(`${options.every ? 't-' : ''}${name}`, { ...list[name], ...options })); }

// ---- sound
/** Each shot's log through the game's own mixer; and one more of blows under the cuts and the titles. */
export async function sounds() {
  const { D } = await stage(), out = [];
  for (const [i, [name]] of CUT.entries()) {
    if (['hook', 'group', 'end'].includes(name)) continue; const s = await (await load(`${name}/sound.json`)).json();
    const log = Array.isArray(s) ? s : s.log; out.push([name, (await D.sound(name, { log, seconds: (until(i) - CUT[i][1]) * B + CUT[i][2], tail: 1 })).peak]);
  }
  const log = [], say = (b, name, ...args) => log.push({ t: b * B, name, args }), thud = (b, k = 1) => { say(b, 'tone', 'sine', 70, 30, 0.9 * k, 0.5); say(b, 'burst', { f0: 500, f1: 90, vol: 0.3 * k, d: 0.35, brown: true }); };
  thud(0.01, 1); thud(7, 0.7); thud(20, 1.6); thud(24); thud(28.5); thud(34.5); for (let j = 0; j < 8; j++) say(38 + j / 2, 'hit'); for (let j = 0; j < 8; j++) { say(42 + j / 2, 'roll'); say(42 + j / 2, 'tone', 'sine', 120, 45, 0.3, 0.2); } thud(46, 1.2); thud(60, 1.5); thud(76, 1.6); thud(78, 1.3);
  for (const b of [6, 14, 23, 28, 34, 49, 54]) say(b - 0.5, 'burst', { type: 'bandpass', f0: 500, f1: 3800, q: 0.9, vol: 0.16, a: 0.2, d: 0.06 });
  out.push(['blows', (await D.sound('blows', { log, seconds: BEATS * B, tail: 0 })).peak]); return out;
}
async function mixdown({ loudness, RATE }) {
  const n = Math.ceil(BEATS * B * RATE), ctx = new OfflineAudioContext(2, n, RATE), song = await ctx.decodeAudioData(await (await fetch('/sounds/theme.mp3')).arrayBuffer());
  const music = ctx.createGain(), fx = ctx.createGain(); music.gain.value = 0.8; fx.gain.value = 0.6; music.connect(ctx.destination); fx.connect(ctx.destination);
  const s = ctx.createBufferSource(); s.buffer = song; s.connect(music); s.start(0, 48.66 - 20 * B); music.gain.setValueAtTime(0, 0); music.gain.linearRampToValueAtTime(0.8, 0.25); music.gain.setValueAtTime(0.8, (BEATS - 2) * B); music.gain.linearRampToValueAtTime(0, BEATS * B);
  const play = async (name, beat, from, long) => {
    const pcm = new Int16Array(await (await load(`${name}/sound.s16`)).arrayBuffer()), b = ctx.createBuffer(2, pcm.length / 2, RATE); for (const c of [0, 1]) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = pcm[i * 2 + c] / 32768; }
    const q = ctx.createBufferSource(), e = ctx.createGain(), t = beat * B; q.buffer = b; q.connect(e); e.connect(fx); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.005); e.gain.setValueAtTime(1, t + long * B); e.gain.linearRampToValueAtTime(0, t + long * B + 0.6); q.start(t, from, long * B + 0.65);
  };
  for (const [i, [name, a, from]] of CUT.entries()) if (!['hook', 'group', 'end'].includes(name)) await play(name, a, from, until(i) - a);
  await play('blows', 0, 0, BEATS);
  const o = await ctx.startRendering(), raw = [0, 1].map((c) => o.getChannelData(c).slice()), TOP = 0.84; let k = 10 ** ((-14 - await loudness(o)) / 20), now = 0;
  for (let turn = 0; turn < 4; turn++) { // brought to -14 LUFS, by a limiter that looks ahead: nothing over -1.5 dB
    const need = new Float32Array(n); for (let i = 0; i < n; i++) need[i] = Math.min(1, TOP / Math.max(1e-9, Math.abs(raw[0][i] * k), Math.abs(raw[1][i] * k)));
    for (let i = n - 2, up = 1 / (0.004 * RATE); i >= 0; i--) need[i] = Math.min(need[i], need[i + 1] + up); for (let i = 1, up = 1 / (0.09 * RATE); i < n; i++) need[i] = Math.min(need[i], need[i - 1] + up);
    for (const c of [0, 1]) { const d = o.getChannelData(c); for (let i = 0; i < n; i++) d[i] = raw[c][i] * k * need[i]; } now = await loudness(o); if (Math.abs(now + 14) < 0.2) break; k *= 10 ** ((-14 - now) / 20);
  }
  return { buf: o, lufs: now };
}

// ---- the picture
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: w === W }); };
const main = canvas(W, HH), half = canvas(270, 480), tiny = canvas(136, 240), grain = [];
const out3 = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3, soft = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const HITS = [20, 23, 28, 34, 38, 42, 46, 49, 54, 60, 67, 76, 78], WHITE = [20, 60], HANGAR = new Set(['suitup', 'hook', 'group']);
const EMBERS = Array.from({ length: 110 }, (_, i) => { const r = (k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }; return { x: r(1) * W, y: r(2) * HH, up: 45 + r(3) * 150, side: (r(4) - 0.5) * 50, size: 1.5 + r(5) * 3.5, lit: 0.35 + r(6) * 0.65, turn: r(7) * 6.28 }; });
function compose(L, pic, shot, i) {
  const g = main, b = i / FPS / B + 1e-6, since = (beat) => (b - beat) * B, hit = HITS.reduce((m, a) => (b >= a ? Math.max(m, Math.exp(-since(a) * 10)) : m), 0), end = out3(since(75) / 0.7);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = end ? `blur(${(16 * end).toFixed(1)}px) brightness(${(1 - 0.62 * end).toFixed(3)})` : HANGAR.has(shot) ? 'contrast(1.06) saturate(1.06)' : 'contrast(1.03) saturate(1.1)';
  const z = 1 + 0.05 * hit + 0.08 * end + Math.max(0, since(75)) * 0.012; g.drawImage(pic, W / 2 * (1 - z), HH / 2 * (1 - z), W * z, HH * z); g.filter = 'none';
  if (!end) for (const [s, blur, much] of [[half, 7, 0.3], [tiny, 11, 0.3]]) { s.filter = `brightness(.8) contrast(2.3) blur(${blur}px)`; s.drawImage(g.canvas, 0, 0, s.canvas.width, s.canvas.height); g.globalCompositeOperation = 'screen'; g.globalAlpha = much; g.imageSmoothingQuality = 'high'; g.drawImage(s.canvas, 0, 0, W, HH); }
  // cool shadows and warm lights
  g.globalAlpha = 1; g.globalCompositeOperation = 'soft-light'; const tone = g.createLinearGradient(0, 0, 0, HH); tone.addColorStop(0, 'rgba(20,90,150,.22)'); tone.addColorStop(1, 'rgba(255,150,60,.16)'); g.fillStyle = tone; g.fillRect(0, 0, W, HH); g.globalCompositeOperation = 'source-over';
  const edge = g.createRadialGradient(W / 2, HH * 0.48, HH * 0.28, W / 2, HH * 0.48, HH * 0.64); edge.addColorStop(0, 'rgba(0,0,8,0)'); edge.addColorStop(1, 'rgba(0,0,8,.55)'); g.fillStyle = edge; g.fillRect(0, 0, W, HH);
  const white = WHITE.reduce((m, a) => (b >= a ? Math.max(m, Math.exp(-since(a) * 12)) : m), 0) * 0.5; if (white > 0.01) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(215,228,255,${white})`; g.fillRect(0, 0, W, HH); g.globalCompositeOperation = 'source-over'; }
  if (end) { g.globalCompositeOperation = 'lighter'; const t = since(75); for (const e of EMBERS) { const x = (e.x + e.side * t + 14 * Math.sin(t * 1.5 + e.turn) + W) % W, y = (((e.y - e.up * t) % HH) + HH) % HH, a = e.lit * end * (0.6 + 0.4 * Math.sin(t * 7 + e.turn)); const s = g.createRadialGradient(x, y, 0, x, y, e.size * 3); s.addColorStop(0, `rgba(255,190,90,${a})`); s.addColorStop(0.35, `rgba(255,120,30,${a * 0.5})`); s.addColorStop(1, 'rgba(255,80,10,0)'); g.fillStyle = s; g.fillRect(x - 12, y - 12, 24, 24); } g.globalCompositeOperation = 'source-over'; }
  if (!grain.length) for (let n = 0; n < 6; n++) { const c = canvas(540, 540), d = c.createImageData(540, 540); for (let p = 0; p < d.data.length; p += 4) { const q = 128 + (Math.random() - 0.5) * 70; d.data[p] = d.data[p + 1] = d.data[p + 2] = q; d.data[p + 3] = 255; } c.putImageData(d, 0, 0); grain.push(c.canvas); }
  g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.08; for (let y = 0; y < HH; y += 540) for (let x = 0; x < W; x += 540) g.drawImage(grain[i % 6], x, y); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  // the bars of a cinema screen: open at the drop, and back for the last fight
  const bars = 170 * Math.max(1 - out3(since(20) / 0.35), soft(since(59) / 0.45) * (1 - soft(since(74.4) / 0.5))); if (bars > 0.5) { g.fillStyle = '#000'; g.fillRect(0, 0, W, bars); g.fillRect(0, HH - bars, W, bars); }
  const shade = (y, h, a) => { const s = g.createLinearGradient(0, y - h, 0, y + h); s.addColorStop(0, 'rgba(2,5,16,0)'); s.addColorStop(0.5, `rgba(2,5,16,${a})`); s.addColorStop(1, 'rgba(2,5,16,0)'); g.fillStyle = s; g.fillRect(0, y - h, W, h * 2); };
  /** A line spoken quietly, as in a film: it comes up, drifts and goes. */
  const tell = (text, a, z2) => { const t = since(a), long = (z2 - a) * B; if (t < 0 || t > long) return; const k = Math.min(soft(t / 0.35), soft((long - t) / 0.25)), w = L.line(text, { size: 62, weight: 700, italic: false, space: 10 }); g.globalAlpha = k; shade(1430, 200, 0.6); const q = Math.min(1, 900 / (w.width - 180)) * (1 + 0.02 * t); g.drawImage(w, W / 2 - w.width * q / 2, 1430 - w.height * q / 2, w.width * q, w.height * q); g.globalAlpha = 1; };
  const shout = (text, a, z2, opt = {}) => { const t = since(a), long = (z2 - a) * B; if (t < 0 || t > long) return; g.globalAlpha = Math.min(1, t / 0.1, (long - t) / 0.12); shade(1420, 260, 0.5); g.globalAlpha = 1; L.strike(g, L.line(text, { size: 210, fill: L.GOLD, glow: 'rgba(255,160,30,.6)', ...opt }), W / 2, 1420, t, long, { fit: 900 }); };
  tell('THEY CAME FOR OUR CITY', 1, 5.8); tell('ONE MAN STOOD UP', 6.4, 9.8);
  shout('FLY', 23.5, 27.8); shout('RIDE', 28.5, 33.8); shout('FIGHT', 34.5, 37.8); shout('8 SUITS', 38.2, 42); shout('UNLOCK THEM ALL', 45.5, 48.8);
  if (b < 0.9) { g.fillStyle = `rgba(0,0,0,${1 - soft(since(0) / 0.4)})`; g.fillRect(0, 0, W, HH); }
  if (b >= 75) {
    L.strike(g, L.name(190), W / 2, 690, since(76), 99, { fit: 880 });
    L.strike(g, L.line('OUT NOW', { size: 190, fill: '#ffffff', glow: 'rgba(80,170,255,.8)' }), W / 2, 960, since(78), 99, { fit: 880 });
    L.strike(g, L.line('PLAY FREE IN YOUR BROWSER', { size: 54, weight: 700, italic: false, space: 5 }), W / 2, 1140, since(79.5), 99, { hard: 0.12, fit: 900 });
    const t = since(80); if (t >= 0) { // the link, on a plate of its own
      const k = Math.min(1, t / 0.2), w = L.line(LINK, { size: 56, weight: 700, italic: false, space: 0, fill: L.GOLD }), q = Math.min(1, 800 / (w.width - 180)); g.globalAlpha = k; g.beginPath(); g.roundRect(W / 2 - 465, 1215, 930, 130, 65); g.fillStyle = 'rgba(6,14,40,.82)'; g.fill(); g.lineWidth = 3; g.strokeStyle = `rgba(255,201,64,${0.65 + 0.35 * Math.sin(t * 5)})`; g.stroke(); g.drawImage(w, W / 2 - w.width * q / 2, 1280 - w.height * q / 2, w.width * q, w.height * q); g.globalAlpha = 1;
    }
  }
  return g.canvas;
}
const frames = () => CUT.flatMap(([name, a, from], n) => Array.from({ length: at(until(n)) - at(a) }, (_, i) => (name === 'end' ? ['land', Math.round(0.3 * FPS) + at(75) - at(67) - 1] : [name, Math.round(from * FPS) + i])));
const image = async ([name, i]) => { for (let n = i; n >= i - 2; n--) try { return await createImageBitmap(await (await load(`${name}/${String(n).padStart(4, '0')}.jpg`)).blob()); } catch { /* the one before it stands a moment longer */ } throw new Error(`not filmed: ${name} ${i}`); };
const shotAt = (i) => CUT.findLast(([, a]) => at(a) <= i)[0];
/** Finished pictures at these beats, as one sheet. */
export async function proof(beats, { across = 8, to = 'proof.jpg', w = 240 } = {}) {
  const L = await import('/tools/reel/allsuits.js'), all = frames(), pics = []; await L.letters();
  for (const b of beats) { const i = Math.min(all.length - 1, at(b)), c = canvas(w, Math.round(w * 16 / 9)); c.imageSmoothingQuality = 'high'; c.drawImage(compose(L, await image(all[i]), shotAt(i), i), 0, 0, c.canvas.width, c.canvas.height); pics.push(c.canvas); }
  await L.sheetOf(to, pics, across); return pics.length;
}
export async function make({ bits = 14e6, to = 'vikrant-out-now.mp4' } = {}) {
  const began = performance.now(), L = await import('/tools/reel/allsuits.js'), { RATE, mp4, yuv } = L; await L.letters(); const { buf, lufs } = await mixdown(L), all = frames(), video = [], audio = []; let avcC, asc, bad = null;
  const V = new VideoEncoder({ error: (e) => { bad = e; }, output: (c, m) => { if (m?.decoderConfig) avcC = new Uint8Array(m.decoderConfig.description); const d = new Uint8Array(c.byteLength); c.copyTo(d); video.push({ data: d, key: c.type === 'key', t: c.timestamp }); } });
  V.configure({ codec: 'avc1.640028', width: W, height: HH, bitrate: bits, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } });
  const ahead = []; for (let i = 0; i < all.length; i++) {
    while (ahead.length < 6 && i + ahead.length < all.length) ahead.push(image(all[i + ahead.length])); const pic = await ahead.shift(), f = new VideoFrame(yuv(compose(L, pic, shotAt(i), i)), { format: 'I420', codedWidth: W, codedHeight: HH, timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
    pic.close(); V.encode(f, { keyFrame: i % FPS === 0 }); f.close(); while (V.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2)); if (bad) throw bad;
  }
  await V.flush(); if (video.some((x, i) => i && x.t <= video[i - 1].t)) throw new Error('pictures out of order');
  const S = new AudioEncoder({ error: (e) => { bad = e; }, output: (c, m) => { if (m?.decoderConfig?.description) asc = new Uint8Array(m.decoderConfig.description); const d = new Uint8Array(c.byteLength); c.copyTo(d); audio.push({ data: d }); } }); S.configure({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 });
  for (let p = 0; p < buf.length; p += 4800) { const n = Math.min(4800, buf.length - p), d = new Float32Array(n * 2); for (const c of [0, 1]) d.set(buf.getChannelData(c).subarray(p, p + n), c * n); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(p / RATE * 1e6), data: d }); S.encode(a); a.close(); }
  await S.flush(); if (bad) throw bad; const pack = (prime) => mp4(video, audio, { avcC, asc, prime });
  // the encoder puts a little silence before the sound: how much is found by listening to it again
  const back = await new OfflineAudioContext(2, 48000, RATE).decodeAudioData(await pack(0).arrayBuffer()), x = buf.getChannelData(0), y = back.getChannelData(0), from = Math.round(20 * B * RATE); let prime = 0, best = -1;
  for (let q = -2200; q <= 4400; q++) { let sum = 0; for (let i = 0; i < 24000; i += 3) sum += x[from + i] * y[from + i + q]; if (sum > best) { best = sum; prime = q; } }
  const file = pack(Math.max(0, prime)); await put(to, file); return { frames: all.length, seconds: all.length / FPS, megabytes: +(file.size / 1e6).toFixed(1), lufs: +lufs.toFixed(1), prime, took: Math.round((performance.now() - began) / 1000) };
}
/** Opens the finished file as a player would: its size, its length, and pictures from it as one sheet. */
export async function check(beats, { file = 'vikrant-out-now.mp4', across = 8, w = 240, to = 'check.jpg' } = {}) {
  const L = await import('/tools/reel/allsuits.js'), el = document.createElement('video'), pics = []; el.muted = true; el.src = URL.createObjectURL(new Blob([await (await load(file)).arrayBuffer()], { type: 'video/mp4' })); await new Promise((r, no) => { el.onloadeddata = r; el.onerror = () => no(new Error(el.error.message)); });
  for (const b of beats) { el.currentTime = Math.min(el.duration - 0.02, (at(b) + 0.5) / FPS); await new Promise((r) => (el.onseeked = r)); await new Promise((r) => setTimeout(r, 60)); const c = canvas(w, Math.round(w * 16 / 9)); c.drawImage(el, 0, 0, c.canvas.width, c.canvas.height); pics.push(c.canvas); }
  await L.sheetOf(to, pics, across); return { size: [el.videoWidth, el.videoHeight], seconds: el.duration };
}
