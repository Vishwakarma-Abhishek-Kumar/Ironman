// Runs in the page of studio.mjs: steps the game's own suit-up and flight a frame at a time, with cameras of its own.
const HAND = 'http://localhost:5297', FPS = 30, W = 1080, H = 1920;
const { game: g, hangar, renderer, input } = window.__sf;
const A = g.audio, P = g.player, V3 = P.pos.constructor;
export const v = (x, y, z) => new V3(x, y, z);
const chance = Math.random;
export const settle = (ms) => new Promise((r) => setTimeout(r, ms));
export function seed(n) { Math.random = () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export const mix = (a, b, k) => a + (b - a) * k;

export function setup(quality = 'high') {
  g.settings.quality = quality; g.settings.time = 'day'; g.settings.weather = 'clear';
  g.hud = null;
  g.applyQuality(); g.city.ease?.(1);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  g.resize(W, H); hangar.resize(W, H);
}

// sent as plain text, which the browser lets through without asking the server first
const save = (to, body) => fetch(`${HAND}/save?to=${encodeURIComponent(to)}`, { method: 'POST', body: new Blob([body], { type: 'text/plain' }) });
function grab(to, scale, quality) {
  let from = renderer.domElement;
  if (scale < 1) { const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale; c.getContext('2d').drawImage(from, 0, 0, c.width, c.height); from = c; }
  return new Promise((r, no) => from.toBlob((b) => save(to, b).then(r, no), 'image/jpeg', quality));
}

// ---- sound: what the game asked for, when; played back later by the game's own mixer, off line
let log = null, clock = 0, at = null;
const HEARD = ['zap', 'enemyZap', 'missile', 'boom', 'hit', 'hurt', 'crash', 'roll', 'lock', 'ignite', 'debris', 'splash', 'engine'];
for (const name of HEARD) A[name] = (...args) => { log?.push({ t: clock, name, args, at, ear: A.ear && { ...A.ear } }); };
A.from = (where, play) => { const was = at; at = where ? { x: where.x, y: where.y, z: where.z } : null; try { play(); } finally { at = was; } };
for (const name of ['hear', 'tone', 'burst', 'chime', 'pickup', 'alarm']) A[name] = () => {};

async function finish(name, frames) { await save(`${name}/sound.json`, JSON.stringify({ seconds: frames / FPS, log })); log = null; }

/** The suit-up, from its start to `until`, keeping the frames in `keep` ([from, to] seconds). `cam(t, camera)` may move the camera. */
export async function suitUp(name, { until = 13.9, keep = [[0, 99]], cam, every = 1, scale = 1, quality = 0.95, dress, slow = 0 } = {}) {
  seed(7);
  hangar.setLayout('hangar'); hangar.active = false; hangar.setHead('bare');
  hangar.playSuitUp();
  for (let i = 0; i < 400 && !hangar.show?.run; i++) await settle(50);
  hangar.phoneLift = () => 0.0; // there are no panels along the bottom here
  hangar.glare = 0.4;
  log = []; clock = 0;
  const show = hangar.show, t0 = performance.now(); let n = 0, shot = 0;
  dress?.();
  while (show.t < until) {
    hangar.t = show.t; clock = show.t;
    hangar.update(1 / FPS / (show.t < slow ? 2 : 1)); // half speed for the first `slow` seconds
    if (hangar.show !== show) break;
    const t = show.t;
    if (keep.some(([a, b]) => t >= a && t <= b) && n % every === 0) {
      cam?.(t, hangar.camera);
      renderer.render(hangar.scene, hangar.camera);
      await grab(`${name}/${String(n).padStart(4, '0')}.jpg`, scale, quality); shot++;
    }
    n++;
  }
  hangar.stopSuitUp();
  await finish(name, n);
  Math.random = chance;
  return { frames: shot, ms: Math.round((performance.now() - t0) / Math.max(1, shot)) };
}

// ---- flight
const own = { camera: Object.getPrototypeOf(g).updateCamera, aim: Object.getPrototypeOf(g).computeAim, point: Object.getPrototypeOf(g.abilities).aimPoint };
/**
 * A shot in the city. `at`, `yaw`, `pitch`: where he starts. `lead`: seconds run before the first frame, for the
 * street to fill. `act(t, k)`: presses keys and turns him (k.hold, k.tap). `cam(t, camera, P)`: places the camera;
 * without it the game's own follows. `aim(t)`: what he shoots at. `rate(t)`: how fast time runs.
 */
export async function flight(name, { at: from, yaw = 0, pitch = 0, vel, lead = 2, seconds = 3, head = 'helmet', air = true, set, act, cam, aim, every = 1, scale = 1, quality = 0.95, seedNo = 11, only, time = 'day', rate, exposure = 0.92 }) {
  if (g.settings.time !== time) { g.settings.time = time; g.applyEnvironment(); await settle(5000); }
  renderer.toneMappingExposure = exposure;
  seed(seedNo);
  g.start('free', 'veteran', P.def);
  g.hud = null;
  P.setHead(head); P.model.setHead(head);
  for (const p of [...g.pickups.list]) g.pickups.remove(p); g.pickups.list = []; g.pickups.keepPower = () => {}; g.mode.update = () => {}; g.pickups.add = () => {}; // nothing to collect floats about
  g.shield.offence = () => {}; // passers-by are kept out of the way instead
  P.reset(v(...from), yaw); P.pitch = pitch; if (air) { P.grounded = false; P.groundAmt = 0; }
  const k = { hold: (...codes) => codes.forEach((c) => input.keys.add(c)), tap: (c) => { input.pressed.add(c); input.keys.add(c); taps.add(c); }, free: (...codes) => codes.forEach((c) => input.keys.delete(c)), fire: (on) => { input.mouseFire = on; }, alt: (on) => { if (on) input.keys.add('Power:beams'); else input.keys.delete('Power:beams'); } };
  const taps = new Set(), dt = 1 / FPS, foes = [], target = (t) => { const e = aim?.(t); return e && (e.pos || e); };
  input.reset(); input.enabled = false;
  let t = -lead;
  g.computeAim = function () { const p = target(t); return p ? { point: p.clone(), target: null } : own.aim.call(this); };
  g.abilities.aimPoint = function (out) { const p = target(t); return p ? out.copy(p) : own.point.call(this, out); };
  g.updateCamera = function (step) {
    own.camera.call(this, step);
    if (!cam || t < -0.5) return;
    cam(t, this.camera, P);
    if (P.shake > 0) { const s = P.shake * 0.12; this.camera.position.x += (Math.random() * 2 - 1) * s; this.camera.position.y += (Math.random() * 2 - 1) * s; }
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
  };
  const drone = (x, y, z, big = false) => { const e = g.enemies.spawnDrone(v(x, y, z), big, g.diff); foes.push(e); return e; };
  const stage = { drone, foes, P, g, k };
  let n = 0, shot = 0; const t0 = performance.now(), track = [];
  try {
    const still = [...P.pos.toArray()];
    while (t < seconds - 1e-6) {
      if (t < -1e-6 && t + dt > -1e-6) { t = 0; P.pos.set(...still); P.prevPos.copy(P.pos); P.yaw = yaw; P.pitch = pitch; P.vel.set(...(vel || [0, 0, 0])); P.bodyYaw = P.prevYaw = yaw; if (air) P.grounded = false; if (vel) { P.fly = 1; P.bodyPitch = Math.PI / 2 - 0.1 - pitch * 0.95; } /* already flying flat out */ g.snapCamera = true; await set?.(stage); log = []; }
      clock = t;
      P.energy = P.stats.maxEnergy; P.hp = P.stats.maxHp;
      if (t >= 0) act?.(t, k, P, stage); else { P.pos.set(...still); P.vel.set(0, 0, 0); }
      g.update(dt * (t >= 0 && rate ? rate(t) : 1)); // under 1 is slow motion
      input.pressed.clear(); input.altPressed = false; for (const c of taps) input.keys.delete(c); taps.clear();
      if (t >= 0) {
        if (n % 6 === 0) track.push([+t.toFixed(2), ...P.pos.toArray().map((x) => +x.toFixed(1)), +P.speed.toFixed(0)]);
        if (n % every === 0 && (!only || only.includes(n))) { g.render(null); await grab(`${name}/${String(n).padStart(4, '0')}.jpg`, scale, quality); shot++; }
        n++;
      }
      t += dt;
    }
  } finally {
    const heard = log; delete g.computeAim; delete g.updateCamera; delete g.abilities.aimPoint; input.reset();
    log = heard || []; await finish(name, n);
    g.stop(); Math.random = chance;
  }
  return { frames: shot, ms: Math.round((performance.now() - t0) / Math.max(1, shot)), foes: foes.filter((e) => e.alive).length, track };
}

/** Plays a shot's log through a fresh copy of the game's mixer, faster than time, into a WAV. */
export async function sound(name, { log: events, seconds, tail = 2 }) {
  const RATE = 48000, ctx = new OfflineAudioContext(2, Math.ceil((seconds + tail) * RATE), RATE), AC = window.AudioContext;
  const { AudioSys } = await import(location.origin + '/src/core/audio.js');
  window.AudioContext = function () { return ctx; };
  const S = new AudioSys(); let suspended = ctx.state;
  try { S.theme.track.volume = 0; ctx.resume = ctx.resume.bind(ctx); Object.defineProperty(S, 'scheduler', { set(x) { clearInterval(x); } }); S.init(); } finally { window.AudioContext = AC; }
  for (let i = 0; i < 400 && !S.ready; i++) await settle(50);
  S.sfx.gain.value = 0.8; S.cityEvents = () => {};
  const by = new Map();
  for (const e of events) { const q = Math.max(0, Math.round(e.t * RATE / 128) * 128 / RATE); (by.get(q) || by.set(q, []).get(q)).push(e); }
  const run = (list) => { for (const e of list) { S.ear = e.ear || null; if (e.at) S.from(e.at, () => S[e.name](...e.args), 60); else S[e.name](...e.args); } };
  for (const [q, list] of by) { if (q >= seconds + tail) continue; if (q === 0) run(list); else ctx.suspend(q).then(() => { run(list); ctx.resume(); }); }
  const out = await ctx.startRendering(), n = out.length, pcm = new Int16Array(n * 2), l = out.getChannelData(0), r = out.getChannelData(1);
  let peak = 0;
  for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i])); pcm[i * 2] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, r[i])) * 32767; }
  await save(`${name}/sound.s16`, new Blob([pcm]));
  return { peak, suspended };
}
