// The launch reel, "8 suits, 1 hero": every suit-up of the Hangar, each cut to its best moments and to the theme's beat.
// Runs in the page of studio.mjs. Film first, then put it together, with sound and lettering, as an MP4 that the
// browser itself encodes: nothing but Chrome is needed.
//   node tools/reel/studio.mjs <folder>          then, by POST to http://localhost:5297/eval:
//   const R = await import('/tools/reel/allsuits.js'); await R.ready(); return await R.film('omega');
const { hangar: H, renderer } = window.__sf, A = H.audio;
const THREE = await import(location.origin + (await (await fetch('/src/ui/hangar.js')).text()).match(/from "([^"]*three[^"]*)"/)[1]);
const { SUITS, headsOf } = await import('/src/suits/suits.js'), { buildSuit } = await import('/src/suits/model.js');
export const B = 60 / 130, FPS = 30, W = 1080, HH = 1920, OVER = 1.5; // drawn larger than it is kept, for clean edges
const HAND = 'http://localhost:5297', nap = (ms) => new Promise((r) => setTimeout(r, ms)), chance = Math.random;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
export const save = (to, body) => fetch(`${HAND}/save?to=${encodeURIComponent(to)}`, { method: 'POST', body: new Blob([body], { type: 'text/plain' }) });
function seed(n) { Math.random = () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Each suit: its cuts, and in each [beat of the suit's own part, second of its suit-up, how near] points; all of it runs
// evenly between them, so a blow can be put on a beat. Near 1 is the show's own camera on a phone, less is closer.
// `name`: the beat on which its name is struck.
export const PLAN = {
  vikrant: { beats: 16, name: 12.5, cuts: [[[0, 1.42, 0.95], [5, 5.7, 0.95]], [[5, 6.2, 0.8], [8, 7.9, 0.66]], [[8, 8.5, 0.72], [9, 8.95, 0.72], [12, 11.7, 0.7], [16, 14.0, 0.6]]] },
  shadow: { beats: 8, name: 5.2, cuts: [[[0, 1.6, 0.72], [4, 5.2, 0.68]], [[4, 6.55, 0.6], [4.7, 7.75, 0.6], [5.3, 8.35, 0.6], [8, 9.9, 0.6]]] },
  firestorm: { beats: 8, name: 5, cuts: [[[0, 1.2, 0.72], [4, 5.0, 0.68]], [[4, 6.9, 0.72], [5, 7.45, 0.72], [6, 8.1, 0.66], [8, 9.3, 0.48]]] },
  frost: { beats: 8, name: 4, cuts: [[[0, 1.0, 0.72], [3, 4.4, 0.72]], [[3, 5.3, 0.72], [4, 5.75, 0.72], [5, 6.5, 0.66]], [[5, 7.5, 0.66], [6, 7.9, 0.66], [8, 9.3, 0.5]]] },
  quantum: { beats: 8, name: 5, cuts: [[[0, 1.0, 0.76], [3.5, 4.9, 0.68]], [[3.5, 5.9, 1.04], [4, 6.37, 1.04], [5, 7.24, 1.04], [6, 8.13, 1.0], [7, 9.17, 0.8], [8, 9.9, 0.56]]] },
  void: { beats: 8, name: 5, cuts: [[[0, 1.0, 0.68], [4, 5.2, 0.66]], [[4, 7.3, 0.85], [6, 8.97, 0.85], [6.6, 9.35, 0.68], [8, 10.2, 0.48]]] },
  celestial: { beats: 8, name: 5, cuts: [[[0, 1.1, 0.72], [4, 5.0, 0.68]], [[4, 6.9, 0.95], [5, 7.9, 0.95], [8, 9.5, 0.8]]] },
  omega: { beats: 12, name: 7, cuts: [[[0, 1.3, 0.72], [1, 1.7, 0.72], [2, 3.2, 0.72], [3, 4.7, 0.72], [5, 6.0, 0.72]], [[5, 6.9, 0.76], [7, 8.42, 0.72], [8, 9.0, 0.7], [12, 11.2, 0.5]]] },
};

// ---- what the game asked its mixer for, and when
let log = null, clock = 0;
const HEARD = ['zap', 'boom', 'hit', 'crash', 'roll', 'lock', 'ignite', 'debris', 'hear', 'tone', 'burst', 'chime', 'charge', 'land'];
for (const name of HEARD) A[name] = (...args) => { log?.push({ t: clock, name, args: args.map((a) => (a instanceof AudioNode ? undefined : a)) }); };

export async function ready() {
  if (!document.querySelector('#loading').hidden && !window.__in) { window.__in = true; document.getElementById('btnEnter')?.click(); }
  for (let i = 0; i < 1000 && window.__sf.state !== 'menu'; i++) await nap(50);
  if (!window.__own) { window.__own = H.update.bind(H); H.update = () => {}; H.mayPrepare = () => false; } // the page's own loop waits
  for (let i = 0; i < 100 && H.scene.environmentIntensity > 0.5; i++) await nap(50); // the studio's reflections
  H.phoneLift = () => 0; H.setLayout('hangar'); H.active = false; window.__sf.game.stop();
  return window.__sf.state;
}
const size = (k) => { renderer.setPixelRatio(1); renderer.setSize(W * k, HH * k, false); H.camera.clearViewOffset(); H.camera.aspect = W / HH; H.camera.updateProjectionMatrix(); };
const small = document.createElement('canvas'), waits = [];
async function grab(to, scale) {
  small.width = W * scale; small.height = HH * scale; const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(renderer.domElement, 0, 0, small.width, small.height);
  const kept = new Promise((r) => small.toBlob(r, 'image/jpeg', 0.96)).then((b) => save(to, b)); waits.push(kept); if (waits.length > 3) await waits.shift(); // the next is drawn while these are written
}
export async function dress(id, head) {
  const def = SUITS.find((s) => s.id === id), suit = buildSuit(def); await suit.ready;
  H.change = null; H.setSuit(def, suit, head || headsOf(def)[def.id === 'vikrant' ? 2 : 0]); return suit;
}
function aim(near) { // the show's own camera, closer
  const c = H.show.run.camera(H.show.t), d = c.dist * 1.75 * near, cam = H.camera; cam.fov = 32;
  if (!c.view) { cam.position.set(Math.sin(c.az) * Math.min(8.2, d), Math.max(0.12, c.y + c.el * d) + 0.29, Math.cos(c.az) * Math.min(8.2, d)); cam.lookAt(0, c.y + 0.29, 0); }
  cam.clearViewOffset(); cam.aspect = W / HH; cam.updateProjectionMatrix();
}

/** Films a suit's part. `sheet`: instead, every so many frames small, as one picture. */
export async function film(id, { sheet = 0, across = 8, plan = PLAN[id], name = id } = {}) {
  const began = performance.now(), { beats, cuts } = plan, over = sheet ? 0.5 : OVER;
  await dress(id); seed(7); size(over); H.playSuitUp();
  for (let i = 0; i < 600 && !H.show?.run; i++) await nap(50);
  const show = H.show, frames = Math.round(beats * B * FPS), pics = []; log = null; H.glare = 0.4;
  const step = (to) => { while (show.t < to - 1e-5 && H.show === show) window.__own(Math.min(1 / 40, to - show.t)); };
  const events = []; let last = null;
  for (let i = 0; i < frames; i++) {
    const b = i / FPS / B, cut = cuts.findLast((c) => b >= c[0][0] - 1e-6), k = cut.findLastIndex(([x]) => x <= b + 1e-6), [x, t, n] = cut[k], [x2, t2, n2] = cut[k + 1] || [x + 1, t + B, n], f = (b - x) / (x2 - x);
    const to = t + (t2 - t) * f; clock = i / FPS;
    if (cut !== last) { log = null; step(to - 1 / 30); last = cut; } // what is left out is not heard
    log = events; step(to); aim(mix(n, n2, ease(f)));
    if (sheet && i % sheet) continue;
    renderer.render(H.scene, H.camera);
    if (sheet) { const c = document.createElement('canvas'); c.width = 216; c.height = 384; const g = c.getContext('2d'); g.drawImage(renderer.domElement, 0, 0, 216, 384); g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.fillText(`${b.toFixed(1)} ${show.t.toFixed(1)}s`, 6, 18); pics.push(c); }
    else await grab(`${name}/${String(i).padStart(4, '0')}.jpg`, 1);
  }
  await Promise.all(waits); log = null; H.stopSuitUp(); Math.random = chance;
  if (sheet) await sheetOf(`sheet-${name}.jpg`, pics, across); else await save(`${name}/sound.json`, JSON.stringify(events));
  return `${id} ${frames} frames, ${events.length} sounds, ${((performance.now() - began) / 1000).toFixed(0)} s`;
}
async function sheetOf(to, pics, across) {
  const w = pics[0].width, h = pics[0].height, c = document.createElement('canvas'); c.width = w * across; c.height = h * Math.ceil(pics.length / across); const g = c.getContext('2d');
  pics.forEach((p, i) => g.drawImage(p, (i % across) * w, Math.floor(i / across) * h)); await save(to, await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)));
}

// ---- the cold open and the group
/** Eight helmets, half a beat each. */
export async function hook({ sheet = 0 } = {}) {
  const order = ['firestorm', 'celestial', 'void', 'frost', 'shadow', 'quantum', 'vikrant', 'omega'], frames = Math.round(4 * B * FPS), pics = []; size(sheet ? 0.5 : OVER); let on = -1;
  for (let i = 0; i < frames; i++) {
    const j = Math.min(7, Math.floor(i / FPS / B * 2 + 1e-6)), k = i / FPS / B * 2 - j;
    if (j !== on) { on = j; await dress(order[j]); H.studio(); H.glare = 0.5; H.t = 2; H.rotY = 0; for (let n = 0; n < 40; n++) { window.__own(1 / 30); } }
    window.__own(1 / 30); const c = H.camera, s = j % 2 ? 1 : -1, d = mix(1.75, 1.5, k); c.fov = 32; c.clearViewOffset(); c.aspect = W / HH; c.position.set(s * mix(0.5, 0.38, k), 1.86, d); c.lookAt(0, 1.86, 0); c.updateProjectionMatrix();
    renderer.render(H.scene, c);
    if (!sheet) await grab(`hook/${String(i).padStart(4, '0')}.jpg`, 1); else if (i % sheet === 0) { const p = document.createElement('canvas'); p.width = 216; p.height = 384; p.getContext('2d').drawImage(renderer.domElement, 0, 0, 216, 384); pics.push(p); }
  }
  if (sheet) await sheetOf('sheet-hook.jpg', pics, 8);
  await Promise.all(waits); return `hook ${frames}`;
}
// who, where (right, up, towards the camera), from the last to the first; those off the floor hover on their jets
const PLACES = [['omega', 0, 2.3, -2.2], ['void', -0.62, 1.6, -1.4], ['celestial', 0.62, 1.6, -1.4], ['frost', -0.98, 0.78, -0.4], ['quantum', 0.98, 0.78, -0.4], ['shadow', -0.66, 0, 0.4], ['firestorm', 0.66, 0, 0.4], ['vikrant', 0, 0, 1.2]];
/** All eight together: they arrive one by one, half a beat each, and stay. */
export async function group({ sheet = 0, beats = 20 } = {}) {
  await dress('vikrant'); seed(5); size(sheet ? 0.5 : OVER); const mine = [], pics = [], frames = Math.round(beats * B * FPS);
  for (const [id, x, y, z] of PLACES) {
    const def = SUITS.find((s) => s.id === id), s = id === 'vikrant' ? H.suit : buildSuit(def); await s.ready; if (id !== 'vikrant') H.scene.add(s.root);
    s.setHead(headsOf(def)[id === 'vikrant' ? 2 : 0], true); s.setFlamesVisible(y > 0); s.root.position.set(x, 0.29 + 0.98 + y, z); s.root.rotation.y = -x * 0.16;
    s.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material.envMap = H.scene.environment; o.material.envMapIntensity = 0.62; } });
    mine.push({ s, def, x, y, z, stand: y ? null : { ground: 1, phase: 0, stride: 0, run: false } });
  }
  const key = H.keyLight.intensity; H.keyLight.intensity = key * 1.5; H.rimLight.color.set(0x5aa9ff); let t = 5;
  for (let i = -30; i < frames; i++) {
    const b = i / FPS / B; t += 1 / 30; H.room.update(t); H.room.dim(0.55); H.sparks.update(1 / 30, t, HH * (sheet ? 0.5 : OVER));
    mine.forEach((m, j) => {
      const at = j * 0.5, come = ease((b - at) / 0.5), here = i < 0 || b >= at; m.s.root.visible = here; m.s.glowing(true);
      m.s.animate(t + j * 1.7, 1 / 30, 0, 0.35 + (1 - come) * 0.6, 0, 0, m.stand); m.s.root.position.y = 0.29 + 0.98 + m.y + (m.y ? (1 - come) * 0.5 : 0);
      if (!m.in && i >= 0 && here) { m.in = true; const c = new THREE.Color(m.def.colors.glow).multiplyScalar(1.6); for (let n = 0; n < 50; n++) { const a = Math.random() * 6.283, v = 1 + Math.random() * 1.6; H.sparks.add(m.x + Math.sin(a) * 0.25, 0.4 + m.y + Math.random() * 1.7, m.z + Math.cos(a) * 0.25, Math.sin(a) * v, Math.random() - 0.3, Math.cos(a) * v, c, 0.5 + Math.random() * 0.6, 0.03 + Math.random() * 0.03); } }
    });
    if (i < 0) continue;
    const c = H.camera, k = ease(b / 8), far = mix(8.1, 7.5, k) + Math.max(0, b - 8) * 0.03; c.fov = 36; c.clearViewOffset(); c.aspect = W / HH; c.position.set(mix(-0.9, 0.15, k), mix(1.3, 2.0, k), far); c.lookAt(0, 2.12, 0); c.updateProjectionMatrix();
    renderer.render(H.scene, c);
    if (!sheet) await grab(`group/${String(i).padStart(4, '0')}.jpg`, 1); else if (i % sheet === 0) { const p = document.createElement('canvas'); p.width = 324; p.height = 576; p.getContext('2d').drawImage(renderer.domElement, 0, 0, 324, 576); pics.push(p); }
  }
  for (const m of mine) if (m.s !== H.suit) { H.scene.remove(m.s.root); m.s.dispose(); } H.keyLight.intensity = key; Math.random = chance;
  if (sheet) await sheetOf('sheet-group.jpg', pics, 5);
  await Promise.all(waits); return `group ${frames}`;
}

// ---- the cut: [what was filmed, first beat, beat after the last]
const CUT = [['hook', 0, 4], ...['vikrant', 'shadow', 'firestorm', 'frost', 'quantum', 'void', 'celestial', 'omega'].reduce((l, id) => [...l, [id, l.at(-1)?.[2] ?? 4, (l.at(-1)?.[2] ?? 4) + PLAN[id].beats]], []), ['group', 80, 100]];
const BEATS = 100, CARD = 88, LOGO = `<svg viewBox="0 0 120 100"><defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#ffc940"/><stop offset="1" stop-color="#ee9212"/></linearGradient></defs><path d="M0 4 34 4 60 62 86 4 120 4 60 100Z" fill="url(#gold)"/><path d="M16 13 30 13 60 78 90 13 104 13 60 86Z" fill="#0b1430"/><path d="M34 4 46 4 60 38 74 4 86 4 60 62Z" fill="url(#gold)" opacity=".75"/></svg>`;

// ---- lettering, drawn in the site's own face
const GOLD = ['#fff0b8', '#ffd155', '#f59f18', '#ffd98a'], hex = (c) => `#${c.toString(16).padStart(6, '0')}`, out3 = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;
const pad = 90, cards = new Map();
/** A line of lettering with its own glow, kept as a picture. `fill`: a colour, or four of them from top to bottom. */
function line(text, { size: s, weight = 900, italic = true, space = 0, fill = '#fff', glow = null }) {
  const key = JSON.stringify([text, s, weight, italic, space, fill, glow]); if (cards.has(key)) return cards.get(key);
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = `${italic ? 'italic ' : ''}${weight} ${s}px "Exo 2"`; g.font = font; g.letterSpacing = `${space}px`;
  c.width = Math.ceil(g.measureText(text).width - space + pad * 2 + s * 0.12); c.height = Math.ceil(s * 1.1 + pad * 2);
  g.font = font; g.letterSpacing = `${space}px`; g.textBaseline = 'alphabetic'; const y = pad + s * 0.88; let paint = fill;
  if (Array.isArray(fill)) { paint = g.createLinearGradient(0, y - s * 0.74, 0, y + s * 0.02); fill.forEach((f, i) => paint.addColorStop(i / (fill.length - 1), f)); }
  g.fillStyle = paint; g.shadowColor = 'rgba(2,5,20,.95)'; g.shadowBlur = s * 0.16; g.shadowOffsetY = s * 0.03; g.fillText(text, pad, y); g.fillText(text, pad, y);
  if (glow) { g.shadowOffsetY = 0; g.shadowColor = glow; g.shadowBlur = Math.min(pad * 0.8, s * 0.35); g.fillText(text, pad, y); }
  g.shadowColor = 'transparent'; g.fillText(text, pad, y); cards.set(key, c); return c;
}
/** Struck into the picture `t` seconds ago, its middle at x, y; it goes in the last of its `long` seconds. */
function strike(g, pic, x, y, t, long = 99, { hard = 0.5, fit = 960 } = {}) {
  if (t < 0 || t > long) return; const k = (1 + hard * (1 - out3(t / 0.22)) + 0.012 * t) * Math.min(1, fit / (pic.width - pad * 2)), a = Math.min(1, t / 0.07) * Math.min(1, (long - t) / 0.12);
  g.save(); g.globalAlpha = Math.max(0, a); g.translate(x, y); g.scale(k, k); g.drawImage(pic, -pic.width / 2, -pic.height / 2);
  if (t < 0.3) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = a * Math.exp(-t * 12); g.drawImage(pic, -pic.width / 2, -pic.height / 2); } g.restore();
}
// the two lines under it: before the launch nothing says that it can be played already, nor where
const CALL = { tomorrow: ['PLAY FREE TOMORROW', 'IN YOUR BROWSER'], now: ['PLAY FREE IN YOUR BROWSER', 'vikrant.abh-is-hek.workers.dev'] };
const LAUNCH = { tomorrow: 'LAUNCHING TOMORROW', now: 'OUT NOW' };
let logo = null;
async function letters() {
  for (const f of ['italic 900', 'italic 800', '700', '600']) await document.fonts.load(`${f} 100px "Exo 2"`);
  if (!document.fonts.check('italic 900 100px "Exo 2"')) throw new Error('the lettering has not loaded');
  logo = new Image(); logo.src = `data:image/svg+xml,${encodeURIComponent(LOGO.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1000" '))}`; await logo.decode();
}
/** VIKRANT as on the site: its V is the mark. */
function name(s) {
  const key = `logo${s}`; if (cards.has(key)) return cards.get(key); const word = line('IKRANT', { size: s, fill: GOLD, glow: 'rgba(255,160,30,.7)' }), w = s * 1.63, h = s * 1.36, c = document.createElement('canvas');
  c.width = Math.ceil(word.width + w - s * 0.1); const left = w - s * 0.16; c.height = word.height + s * 0.6; const g = c.getContext('2d'), base = pad + s * 0.88 + s * 0.45; g.drawImage(word, left, s * 0.45);
  g.shadowColor = 'rgba(255,160,30,.6)'; g.shadowBlur = s * 0.2; g.drawImage(logo, pad, base - h + s * 0.12, w, h); cards.set(key, c); return c;
}

const PARTS = CUT.slice(1, -1).map(([id, a, b], i) => ({ id, a, b, n: i + 1, at: a + PLAN[id].name, def: SUITS.find((s) => s.id === id) }));
const HITS = [0, 4, ...PARTS.map((p) => p.at), 84, CARD, 91, 93]; // beats at which the picture jumps a little
const BLOWS = [16, 33, 40, 42, 58, 65, 75, 84];                   // and those at which it goes white for a moment
const work = Object.fromEntries(['main', 'half', 'tiny'].map((k, i) => { const c = document.createElement('canvas'); c.width = [W, 270, 136][i]; c.height = [HH, 480, 240][i]; return [k, c.getContext('2d', { willReadFrequently: false })]; }));
function compose(f, i, launch) {
  const g = work.main, b = i / FPS / B + 1e-6, since = (at) => (b - at) * B, hit = HITS.reduce((m, at) => (since(at) >= 0 ? Math.max(m, Math.exp(-since(at) * 11)) : m), 0), end = b >= CARD ? out3((b - CARD) * B / 0.5) : 0;
  const z = 1 + 0.045 * hit; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = end ? `blur(${(14 * end).toFixed(1)}px) brightness(${1 - 0.5 * end})` : 'contrast(1.06) saturate(1.08)';
  const grow = z + 0.06 * end; g.drawImage(f, W / 2 * (1 - grow), HH / 2 * (1 - grow), W * grow, HH * grow); g.filter = 'none';
  if (!end) for (const [k, blur, much] of [['half', 7, 0.34], ['tiny', 11, 0.36]]) { // what is bright spills its colour round it, as through a lens
    const s = work[k]; s.filter = `brightness(.82) contrast(2.3) blur(${blur}px)`; s.drawImage(g.canvas, 0, 0, s.canvas.width, s.canvas.height); g.globalCompositeOperation = 'screen'; g.globalAlpha = much; g.imageSmoothingQuality = 'high'; g.drawImage(s.canvas, 0, 0, W, HH);
  }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  const edge = g.createRadialGradient(W / 2, HH * 0.47, HH * 0.3, W / 2, HH * 0.47, HH * 0.66); edge.addColorStop(0, 'rgba(0,0,8,0)'); edge.addColorStop(1, 'rgba(0,0,8,.5)'); g.fillStyle = edge; g.fillRect(0, 0, W, HH);
  const white = BLOWS.reduce((m, at) => (since(at) >= 0 ? Math.max(m, Math.exp(-since(at) * 13)) : m), 0) * 0.5; if (white > 0.01) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(200,220,255,${white})`; g.fillRect(0, 0, W, HH); g.globalCompositeOperation = 'source-over'; }
  const shade = (y, h, a) => { const s = g.createLinearGradient(0, y - h, 0, y + h); s.addColorStop(0, 'rgba(2,5,20,0)'); s.addColorStop(0.5, `rgba(2,5,20,${a})`); s.addColorStop(1, 'rgba(2,5,20,0)'); g.fillStyle = s; g.fillRect(0, y - h, W, h * 2); };
  // what is said
  if (b < 4) { shade(1330, 330, 0.62); strike(g, line('8 SUITS', { size: 250, fill: GOLD, glow: 'rgba(255,160,30,.6)' }), W / 2, 1330, since(0) + 0.1, 4 * B + 0.1); }
  else if (b < 8.2) { shade(1400, 260, 0.5); strike(g, line('1 HERO', { size: 210, fill: '#ffffff', glow: 'rgba(80,170,255,.8)' }), W / 2, 1400, since(4.5), 3.5 * B); }
  for (const p of PARTS) {
    const t = since(p.at), long = (p.b - p.at) * B; if (t < 0 || t > long) continue; const c = hex(p.def.colors.glow), a = Math.min(1, t / 0.1) * Math.min(1, (long - t) / 0.12), word = line(p.def.name, { size: 176, fill: ['#ffffff', '#ffffff', c], glow: c });
    g.globalAlpha = a; shade(1400, 300, 0.66); g.globalAlpha = 1;
    strike(g, line(`${p.n} / 8`, { size: 60, weight: 700, italic: false, space: 8 }), W / 2, 1236, t - 0.06, long - 0.06, { hard: 0 });
    strike(g, word, W / 2, 1378, t, long); strike(g, line(p.def.title.toUpperCase(), { size: 50, weight: 700, italic: false, space: 9 }), W / 2, 1494, t - 0.12, long - 0.12, { hard: 0.12 });
  }
  if (b >= 84 && b < CARD) { shade(1560, 260, 0.72); strike(g, line('WHICH ONE ARE YOU?', { size: 104, fill: GOLD, glow: 'rgba(255,160,30,.5)' }), W / 2, 1540, since(84), 4 * B, { fit: 920 }); }
  if (end) {
    strike(g, name(178), W / 2, 700, since(CARD), 99, { fit: 860 });
    strike(g, line('8 SUITS. UNLOCK THEM ALL.', { size: 56, weight: 700, italic: false, space: 5 }), W / 2, 905, since(89.5), 99, { hard: 0.12, fit: 900 });
    strike(g, line(LAUNCH[launch], { size: launch === 'now' ? 150 : 92, fill: GOLD, glow: 'rgba(255,160,30,.5)' }), W / 2, 1090, since(91), 99, { fit: 900 });
    strike(g, line(CALL[launch][0], { size: 52, weight: 700, italic: false, space: 5 }), W / 2, 1255, since(93), 99, { hard: 0.12, fit: 900 });
    strike(g, line(CALL[launch][1], { size: 48, weight: 600, italic: false, space: 1, fill: '#9fd0ff' }), W / 2, 1340, since(93.5), 99, { hard: 0.12, fit: 900 });
  }
  return g.canvas;
}
/** The pictures of the reel in order: what was filmed, and its number. */
const frames = () => CUT.flatMap(([id, a, b]) => Array.from({ length: Math.round(b * B * FPS) - Math.round(a * B * FPS) }, (_, i) => [id, i]));
const load = async ([id, i]) => { // a part may be a picture short of its beats: its last one stands a moment longer
  for (let n = i; n >= i - 2 && n >= 0; n--) { const r = await fetch(`${HAND}/file?from=${id}/${String(n).padStart(4, '0')}.jpg`); if (r.ok) return createImageBitmap(await r.blob()); }
  throw new Error(`not filmed: ${id} ${i}`);
};
/** Finished pictures at these beats, as one sheet. */
export async function proof(beats, { launch = 'tomorrow', across = 6, to = 'proof.jpg', w = 270 } = {}) {
  await letters(); const all = frames(), pics = [];
  for (const b of beats) { const i = Math.min(all.length - 1, Math.round(b * B * FPS)), c = document.createElement('canvas'); c.width = w; c.height = w * 16 / 9; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(compose(await load(all[i]), i, launch), 0, 0, c.width, c.height); pics.push(c); }
  await sheetOf(to, pics, across); return pics.length;
}

// ---- sound
const RATE = 48000;
/** What the game asked for, through a fresh copy of its own mixer; with blows of our own under the cuts. */
async function effects() {
  const ctx = new OfflineAudioContext(2, Math.ceil(BEATS * B * RATE), RATE), AC = window.AudioContext, { AudioSys } = await import('/src/core/audio.js?reel'); window.AudioContext = function () { return ctx; };
  const S = new AudioSys(); try { S.theme.track.volume = 0; Object.defineProperty(S, 'scheduler', { set(x) { clearInterval(x); } }); S.init(); } finally { window.AudioContext = AC; }
  for (let i = 0; i < 400 && !S.ready; i++) await nap(50); S.sfx.gain.value = 0.8; S.cityEvents = () => {};
  const events = []; for (const [id, a] of CUT.slice(1, -1)) for (const e of JSON.parse(await (await fetch(`${HAND}/file?from=${id}/sound.json`)).text())) events.push({ ...e, t: e.t + a * B });
  const say = (beat, name, ...args) => events.push({ t: beat * B, name, args }), thud = (beat, k = 1) => { say(beat, 'tone', 'sine', 70, 30, 0.9 * k, 0.5); say(beat, 'burst', { f0: 500, f1: 90, vol: 0.3 * k, d: 0.35, brown: true }); };
  for (let j = 0; j < 8; j++) say(j / 2, 'hit'); thud(0); thud(4, 1.4); for (const p of PARTS) { thud(p.at, 0.9); if (p.a > 4) say(p.a - 0.5, 'burst', { type: 'bandpass', f0: 500, f1: 3800, q: 0.9, vol: 0.16, a: 0.2, d: 0.06 }); } // a breath before each cut
  for (let j = 0; j < 8; j++) { say(80 + j / 2, 'roll'); say(80 + j / 2, 'tone', 'sine', 120, 45, 0.3, 0.2); } say(84, 'boom', 1.3); thud(CARD, 1.5); thud(91, 1.2);
  const by = new Map(); for (const e of events) { const q = Math.max(0, Math.round(e.t * RATE / 128) * 128 / RATE); (by.get(q) || by.set(q, []).get(q)).push(e); }
  seed(3); const run = (l) => { for (const e of l) S[e.name](...e.args.map((a) => a ?? undefined)); };
  for (const [q, l] of by) { if (q >= BEATS * B) continue; if (!q) run(l); else ctx.suspend(q).then(() => { run(l); ctx.resume(); }); }
  const done = await ctx.startRendering(); Math.random = chance; return done;
}
/** How loud it is to an ear, in LUFS (ITU-R BS.1770). */
async function loudness(buf) {
  const c = new OfflineAudioContext(2, buf.length, RATE), s = c.createBufferSource(); s.buffer = buf;
  const shelf = c.createIIRFilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]), low = c.createIIRFilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]); s.connect(shelf); shelf.connect(low); low.connect(c.destination); s.start();
  const o = await c.startRendering(), n = 0.4 * RATE, power = []; for (let p = 0; p + n <= o.length; p += n / 4) { let e = 0; for (const ch of [0, 1]) { const d = o.getChannelData(ch); for (let i = p; i < p + n; i++) e += d[i] * d[i]; } power.push(e / n); }
  const L = (x) => -0.691 + 10 * Math.log10(x), mean = (l) => l.reduce((a, x) => a + x, 0) / l.length, loud = power.filter((x) => L(x) > -70), gate = L(mean(loud)) - 10; return L(mean(loud.filter((x) => L(x) > gate)));
}
// where in the theme each stretch is from: [beat of the reel, beat of the theme counted from its second drop]
const SONG = [[0, -64], [4, -12], [32, 0], [BEATS, 68]], DROP = 48.66;
export async function mixdown() {
  const own = await effects(), ctx = new OfflineAudioContext(2, own.length, RATE), song = await ctx.decodeAudioData(await (await fetch('/sounds/theme.mp3')).arrayBuffer()), bus = ctx.createGain(), fx = ctx.createGain(); bus.gain.value = 0.8; fx.gain.value = 0.62;
  SONG.slice(0, -1).forEach(([b, from], i) => { const s = ctx.createBufferSource(), g = ctx.createGain(), a = b * B, z = SONG[i + 1][0] * B, x = 0.012; s.buffer = song; s.connect(g); g.connect(bus); g.gain.setValueAtTime(i ? 0 : 1, Math.max(0, a - x)); if (i) g.gain.linearRampToValueAtTime(1, a); g.gain.setValueAtTime(1, z - x); g.gain.linearRampToValueAtTime(0, z); s.start(Math.max(0, a - x), DROP + from * B - (i ? x : 0), z - a + 2 * x); });
  const s = ctx.createBufferSource(); s.buffer = own; s.connect(fx); bus.connect(ctx.destination); fx.connect(ctx.destination); s.start(); bus.gain.setValueAtTime(0.8, (BEATS - 2) * B); bus.gain.linearRampToValueAtTime(0, BEATS * B);
  const o = await ctx.startRendering(), was = await loudness(o); let k = 10 ** ((-14 - was) / 20), now = 0;
  const raw = [0, 1].map((c) => o.getChannelData(c).slice()), TOP = 0.84, hold = Math.round(0.004 * RATE); // a limiter that looks ahead: nothing over -1.5 dB
  for (let turn = 0; turn < 3; turn++) {
    const n = o.length, need = new Float32Array(n); for (let i = 0; i < n; i++) need[i] = Math.min(1, TOP / Math.max(1e-9, Math.abs(raw[0][i] * k), Math.abs(raw[1][i] * k)));
    for (let i = n - 2, up = 1 / hold; i >= 0; i--) need[i] = Math.min(need[i], need[i + 1] + up); for (let i = 1, up = 1 / (0.09 * RATE); i < n; i++) need[i] = Math.min(need[i], need[i - 1] + up);
    for (const c of [0, 1]) { const d = o.getChannelData(c); for (let i = 0; i < n; i++) d[i] = raw[c][i] * k * need[i]; } now = await loudness(o); if (Math.abs(now + 14) < 0.2) break; k *= 10 ** ((-14 - now) / 20);
  }
  let peak = 0; for (const c of [0, 1]) for (const x of o.getChannelData(c)) peak = Math.max(peak, Math.abs(x)); return { buf: o, lufs: now, peak };
}

// ---- the file: an MP4 with its index first, so that it starts at once
const text = (s) => [...s].map((c) => c.charCodeAt(0)), u32 = (...l) => l.flatMap((n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]), u16 = (...l) => l.flatMap((n) => [(n >> 8) & 255, n & 255]);
const join = (parts) => { const all = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p))), o = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of all) { o.set(p, at); at += p.length; } return o; };
const box = (type, ...parts) => { const d = join(parts); return join([u32(d.length + 8), text(type), d]); }, full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const UNIT = [...u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)];
function mp4(video, audio, { avcC, asc, prime }) {
  const tracks = [{ id: 1, list: video, scale: 30000, step: 1000, kind: 'vide', start: 0 }, { id: 2, list: audio, scale: RATE, step: 1024, kind: 'soun', start: prime }], long = Math.round(video.length / FPS * 1000), chunks = [];
  for (const t of tracks) t.at = []; let size = 0; // half a second of pictures, then half a second of sound
  for (let s = 0; s * 0.5 < long / 1000 + 1; s++) for (const t of tracks) { const a = Math.ceil(s * 0.5 * t.scale / t.step), l = t.list.slice(a, Math.ceil((s + 1) * 0.5 * t.scale / t.step)); if (l.length) { t.at.push([size, l.length]); for (const x of l) { chunks.push(x.data); size += x.data.length; } } }
  const esds = (() => { const d = (tag, ...p) => { const b = join(p); return [tag, b.length, ...b]; }; return full('esds', 0, d(3, u16(2), [0], d(4, [0x40, 0x15, 0, 0, 0], u32(256000, 192000), d(5, asc)), d(6, [2]))); })();
  const moov = (base) => box('moov', full('mvhd', 0, u32(0, 0, 1000, long, 0x10000), u16(0x100, 0), u32(0, 0), UNIT, u32(0, 0, 0, 0, 0, 0, 3)), ...tracks.map((t) => {
    const v = t.kind === 'vide', n = t.list.length, runs = []; t.at.forEach(([, c], i) => { if (runs.at(-1)?.[1] !== c) runs.push([i + 1, c]); });
    const entry = v ? box('avc1', u32(0), u16(0, 1, 0, 0), u32(0, 0, 0), u16(W, HH), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', avcC), box('colr', text('nclx'), u16(1, 1, 1), [0])) : box('mp4a', u32(0), u16(0, 1), u32(0, 0), u16(2, 16, 0, 0), u32(RATE * 65536), esds);
    return box('trak', full('tkhd', 3, u32(0, 0, t.id, 0, long, 0, 0), u16(0, 0, v ? 0 : 0x100, 0), UNIT, u32(v ? W * 65536 : 0, v ? HH * 65536 : 0)), box('edts', full('elst', 0, u32(1, long, t.start, 0x10000))),
      box('mdia', full('mdhd', 0, u32(0, 0, t.scale, n * t.step), u16(0x55c4, 0)), full('hdlr', 0, u32(0), text(t.kind), u32(0, 0, 0), text(v ? 'Video\0' : 'Sound\0')),
        box('minf', v ? full('vmhd', 1, u16(0, 0, 0, 0)) : full('smhd', 0, u16(0, 0)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, n, t.step)), ...(v ? [full('stss', 0, u32(t.list.filter((x) => x.key).length, ...t.list.flatMap((x, i) => (x.key ? [i + 1] : []))))] : []),
            full('stsc', 0, u32(runs.length, ...runs.flatMap(([a, c]) => [a, c, 1]))), full('stsz', 0, u32(0, n, ...t.list.map((x) => x.data.length))), full('stco', 0, u32(t.at.length, ...t.at.map(([o]) => o + base)))))));
  }));
  const top = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41')), head = top.length + moov(0).length + 8; return new Blob([top, moov(head), Uint8Array.from([...u32(size + 8), ...text('mdat')]), ...chunks]);
}
/** A picture in the colours of television (BT.709, 16 to 235), worked out here: left to itself the browser writes the full range, which some players show too hard. */
const planes = new Uint8Array(W * HH * 3 / 2);
function yuv(canvas) {
  const d = new Uint32Array(canvas.getContext('2d').getImageData(0, 0, W, HH).data.buffer), U = W * HH, V = U + U / 4;
  for (let i = 0; i < U; i++) { const p = d[i]; planes[i] = (11966 * (p & 255) + 40254 * ((p >> 8) & 255) + 4064 * ((p >> 16) & 255) + 1081344) >> 16; }
  for (let y = 0, o = 0; y < HH; y += 2) for (let x = 0, i = y * W; x < W; x += 2, i += 2, o++) {
    const a = d[i], b = d[i + 1], c = d[i + W], e = d[i + W + 1], R = (a & 255) + (b & 255) + (c & 255) + (e & 255), G = ((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((e >> 8) & 255), L = ((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((e >> 16) & 255);
    planes[U + o] = (-6596 * R - 22189 * G + 28784 * L + 33685504) >> 18; planes[V + o] = (28784 * R - 26145 * G - 2639 * L + 33685504) >> 18;
  }
  return planes;
}
/** Opens a finished file as a player would, and tells how far its pictures are from what was composed (0 to 255), and how it seems to run. */
export async function check(launch, beats = [0.5, 9, 17.5, 33.5, 66, 86, 97]) {
  await letters(); const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([await (await fetch(`${HAND}/file?from=vikrant-8-suits-${launch}.mp4`)).arrayBuffer()], { type: 'video/mp4' })); await new Promise((r, no) => { v.onloadeddata = r; v.onerror = () => no(new Error(v.error.message)); });
  const all = frames(), off = [], c = document.createElement('canvas'); c.width = W / 4; c.height = HH / 4; const g = c.getContext('2d', { willReadFrequently: true }), read = (from) => { g.drawImage(from, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; };
  for (const b of beats) { const i = Math.round(b * B * FPS); v.currentTime = (i + 0.5) / FPS; await new Promise((r) => (v.onseeked = r)); await nap(60); const x = read(v), y = read(compose(await load(all[i]), i, launch)); let sum = 0; for (let n = 0; n < x.length; n++) sum += Math.abs(x[n] - y[n]); off.push(+(sum / x.length * 4 / 3).toFixed(2)); }
  return { size: [v.videoWidth, v.videoHeight], seconds: v.duration, off };
}
export async function make(launch = 'tomorrow', { bits = 16e6 } = {}) {
  const began = performance.now(); await letters(); const { buf, lufs, peak } = await mixdown(), all = frames(), video = [], audio = []; let avcC, asc, space, bad = null;
  const V = new VideoEncoder({ error: (e) => { bad = e; }, output: (c, m) => { if (m?.decoderConfig) { avcC = new Uint8Array(m.decoderConfig.description); space = m.decoderConfig.colorSpace; } const d = new Uint8Array(c.byteLength); c.copyTo(d); video.push({ data: d, key: c.type === 'key', t: c.timestamp }); } });
  const how = { codec: 'avc1.640028', width: W, height: HH, bitrate: bits, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } }; if (!(await VideoEncoder.isConfigSupported(how)).supported) throw new Error('no H.264 here'); V.configure(how);
  let ahead = []; for (let i = 0; i < all.length; i++) {
    while (ahead.length < 6 && i + ahead.length < all.length) ahead.push(load(all[i + ahead.length])); const pic = await ahead.shift(), f = new VideoFrame(yuv(compose(pic, i, launch)), { format: 'I420', codedWidth: W, codedHeight: HH, timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
    pic.close(); V.encode(f, { keyFrame: i % FPS === 0 }); f.close(); while (V.encodeQueueSize > 8) await nap(2); if (bad) throw bad;
  }
  await V.flush(); if (video.some((x, i) => i && x.t <= video[i - 1].t)) throw new Error('pictures out of order');
  const S = new AudioEncoder({ error: (e) => { bad = e; }, output: (c, m) => { if (m?.decoderConfig?.description) asc = new Uint8Array(m.decoderConfig.description); const d = new Uint8Array(c.byteLength); c.copyTo(d); audio.push({ data: d }); } }); S.configure({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 });
  for (let p = 0; p < buf.length; p += 4800) { const n = Math.min(4800, buf.length - p), d = new Float32Array(n * 2); for (const c of [0, 1]) d.set(buf.getChannelData(c).subarray(p, p + n), c * n); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(p / RATE * 1e6), data: d }); S.encode(a); a.close(); }
  await S.flush(); if (bad) throw bad; const put = (prime) => mp4(video, audio, { avcC, asc, prime });
  // the encoder puts a little silence before the sound: how much is found by listening to it again
  const back = await new OfflineAudioContext(2, 48000, RATE).decodeAudioData(await put(0).arrayBuffer()), x = buf.getChannelData(0), y = back.getChannelData(0), from = Math.round(16 * B * RATE); let prime = 0, best = -1;
  for (let q = -2200; q <= 4400; q++) { let sum = 0; for (let i = 0; i < 24000; i += 3) sum += x[from + i] * y[from + i + q]; if (sum > best) { best = sum; prime = q; } }
  const file = put(Math.max(0, prime)); await fetch(`${HAND}/save?to=vikrant-8-suits-${launch}.mp4`, { method: 'POST', body: new Blob([file], { type: 'text/plain' }) });
  return { launch, frames: all.length, seconds: all.length / FPS, megabytes: +(file.size / 1e6).toFixed(1), lufs: +lufs.toFixed(1), peak: +peak.toFixed(2), prime, space, took: Math.round((performance.now() - began) / 1000) };
}

// for outnow.js, which is lettered, levelled and packed the same way
export { letters, line, strike, name, loudness, mp4, yuv, sheetOf, GOLD, RATE };
