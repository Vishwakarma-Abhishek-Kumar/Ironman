// Dev-only: pictures and tests of driving. In the dev server's page:
//   const d = await import('/tools/drive.js'); await d.models('m1');   // each vehicle up close
// Saves to .shots/. Nothing here ships.
import * as THREE from 'three';
import { Bodywork } from '/src/world/driven.js';

export const save = (file, canvas) => fetch('/__shot', { method: 'POST', headers: { 'x-name': file }, body: canvas.toDataURL('image/jpeg', 0.92) });

/** One frame from `cam` towards `look`, at w x h. */
export async function shoot(file, cam, look, { fov = 50, w = 1280, h = 720 } = {}) {
  const { game: g, renderer } = window.__sf, c = g.camera, size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  c.position.set(...cam); c.near = 0.05; c.fov = fov; c.aspect = w / h; c.updateProjectionMatrix(); c.lookAt(...look); c.updateMatrixWorld();
  g.sun.shadow.needsUpdate = true;
  g.resize(w, h); g.render();
  const url = renderer.domElement;
  await save(file, url);
  renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false); g.resize(size.x, size.y);
}

const AT = [98.5, 0, 40];
export async function models(prefix, only, views, look = { fine: true }) {
  const { game: g } = window.__sf, suit = g.player.def || (await import('/src/suits/suits.js')).SUITS[0];
  g.start('free', 'veteran', suit); g.applyQuality();
  g.player.pos.set(AT[0] + 16, 0.98, AT[2] - 8);
  for (let i = 0; i < 20; i++) g.update(1 / 30);
  g.paused = true;
  const near = (c) => Math.hypot((c.axis === 'x' ? c.s : c.line) - AT[0], (c.axis === 'x' ? c.line : c.s) - AT[2]) < 9;
  for (const c of g.city.traffic.cars) if (near(c)) c.hidden = true;
  g.city.traffic.draw(g.player.pos);
  const colors = { scooter: 0x1d3a68, motorbike: 0x7a1218, 0: 0xb0afa9, 1: 0x494d53, 2: 0xb0afa9, 3: 0x6c1420 };
  const made = [];
  for (const kind of only || [0, 1, 2, 3, 'scooter', 'motorbike']) {
    const b = new Bodywork(kind, new THREE.Color(colors[kind]), look);
    b.root.position.set(...AT); b.root.rotation.y = Math.PI;
    g.scene.add(b.root);
    const small = typeof kind !== 'number', k = small ? 0.55 : 1;
    const put = async (name, x, y, z, lx, ly, lz, opt) => shoot(`${prefix}-${kind}-${name}`, [AT[0] - x, AT[1] + y, AT[2] - z], [AT[0] - lx, AT[1] + ly, AT[2] - lz], opt);
    b.pose({ steer: 0.35, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], door: 0 });
    if (!views || views.includes('front')) await put('front', -4.2 * k, 1.7 * k + 0.2, 4.6 * k, 0, 0.7, 0.2);
    if (!views || views.includes('back')) await put('back', 4.2 * k, 1.8 * k + 0.2, -4.4 * k, 0, 0.7, -0.2);
    if (!small) {
      b.pose({ steer: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], door: 1 });
      await put('door', -3.2, 1.65, 0.2, 0, 0.8, 0.1);
      const { x, y, z } = b.kit.seat;
      await put('inside', x * 0.6, y + 0.75, z - 0.35, x * 0.5, y + 0.2, z + 1, { fov: 80 });
    } else await put('side', -2.3, 0.9, 0, 0, 0.6, 0, { fov: 48 });
    made.push(b);
    b.root.removeFromParent();
  }
  g.paused = false;
  for (const c of g.city.traffic.cars) c.hidden = false;
  for (const b of made) b.dispose();
  g.stop();
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const HELD = { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', hand: 'Space', horn: 'KeyQ' };

/** A new flight with him already at the wheel of `kind` at (x, z), pointing along `yaw`. */
export async function board(kind, x, z, yaw, { color = 0x7a1218, speed = 0, suit, harm = 0 } = {}) {
  const { game: g } = window.__sf, D = g.driving;
  if (D.phase) { const { body } = D; D.reset(); body?.dispose(); }
  if (!g.running || suit) {
    const list = (await import('/src/suits/suits.js')).SUITS;
    g.start('free', 'veteran', suit ? list.find((s) => s.id === suit) || list[suit] || list[0] : g.player.def || list[0]);
    g.applyQuality();
    await g.player.model.ready;
  }
  g.player.pos.set(x + 1.6 * Math.cos(yaw + Math.PI), 0.98, z - 1.6 * Math.sin(yaw + Math.PI)); g.player.grounded = true; g.player.vel.set(0, 0, 0);
  g.player.yaw = yaw - Math.PI; g.snapCamera = true;
  g.update(1 / 60);
  const take = D.garage.take, body = new Bodywork(kind, new THREE.Color(color), { fine: /high|ultra/.test(g.settings.quality) });
  D.garage.take = () => ({ body, kind, x, y: 0, z, yaw, harm });
  D.enter({ name: typeof kind === 'number' ? 'car' : kind });
  D.garage.take = take;
  D.t = 9; g.update(1 / 60); g.update(1 / 60);
  D.ride.vx = Math.sin(yaw) * speed; D.ride.vz = Math.cos(yaw) * speed;
  return D;
}

/** Plays `seconds` with keys held: hold(t, D) returns e.g. { gas: 1, left: 1 }. each(D, t) sees every frame. */
export function run(seconds, hold, each, step = 1 / 60) {
  const { game: g } = window.__sf, { keys } = g.input, D = g.driving;
  for (let t = 0; t < seconds; t += step) {
    const h = hold(t, D) || {};
    for (const [name, code] of Object.entries(HELD)) if (h[name]) keys.add(code); else keys.delete(code);
    g.update(step); g.input.endFrame();
    if (each?.(D, t) === false) break;
  }
  for (const code of Object.values(HELD)) keys.delete(code);
}

/** How deep two upright boxes { x, z, yaw, hw, hl } are in one another, in metres; 0 or less when apart. */
function overlap(a, b) {
  let least = Infinity;
  for (const o of [a, b]) for (const turn of [0, Math.PI / 2]) {
    const nx = Math.sin(o.yaw + turn), nz = Math.cos(o.yaw + turn);
    const half = (q) => q.hl * Math.abs(Math.sin(q.yaw) * nx + Math.cos(q.yaw) * nz) + q.hw * Math.abs(Math.cos(q.yaw) * nx - Math.sin(q.yaw) * nz);
    least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * nx + (a.z - b.z) * nz));
  }
  return least;
}

/** Drives about at random (or, with `street`, fast along the roads) and counts the frames in which any corner of it was inside something. */
export async function fuzz(kind, seconds = 60, seed = 1, start = [98.5, 40, Math.PI], street = false) {
  const { game: g } = window.__sf, { city } = g;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = { kind, frames: 0, inWall: 0, deep: 0, where: [], far: 0, top: 0, knocked: 0, thrown: 0, ends: {}, slow: 0, worst: 0, bad: 0 };
  const knock = city.people.knock;
  city.people.knock = function (...a) { const r = knock.apply(this, a); if (r) out.knocked++; return r; };
  let D = await board(kind, ...start), want = {}, next = 0, was = 'drive', t0 = 0, stuck = 0, back = 0;
  out.km = 0; out.bodies = 0;
  for (; t0 < seconds; t0 += 2) {
    if (!g.driving.phase || !g.driving.ride || g.driving.harm > 0.8) {
      const why = g.driving.phase || 'out'; out.ends[why] = (out.ends[why] || 0) + 1;
      g.player.hp = g.player.stats.maxHp; g.shield.standDown(false);
      D = await board(kind, start[0] + (rnd() < 0.5 ? 0 : -104), start[1] + Math.floor(rnd() * 5) * 104, start[2]);
    }
    run(2, (t) => { if (t0 + t > next || t === 0) { next = t0 + t + 0.4 + rnd() * 1.6; const s = rnd(); want = { gas: rnd() < 0.82, brake: rnd() < 0.12, left: s < 0.3, right: s > 0.7, hand: rnd() < 0.06 }; if (want.brake) want.gas = false; } if (back > 0) { back -= 1 / 60; return { brake: 1, left: want.right, right: want.left }; }
      if (street && g.driving.ride) { const r = g.driving.ride, q = Math.PI / 2, off = Math.atan2(Math.sin(r.yaw - Math.round(r.yaw / q) * q), Math.cos(r.yaw - Math.round(r.yaw / q) * q)); const turn = want.brake && r.speed > 6; return { gas: !turn, brake: turn, left: turn ? want.left : off < -0.03, right: turn ? !want.left : off > 0.03 }; }
      return want; }, (d) => {
      out.frames++;
      const at = performance.now(); if (out.last) { const ms = at - out.last; if (ms > 25) out.slow++; out.worst = Math.max(out.worst, ms); } out.last = at;
      if (d.phase === 'thrown' && was !== 'thrown') out.thrown++;
      was = d.phase;
      const r = d.ride; if (!r) return;
      if (![r.x, r.z, r.h, r.yaw, r.pitch, r.roll].every(Number.isFinite)) { out.bad++; return false; }
      out.top = Math.max(out.top, r.speed * 3.6); out.km += r.speed / 60000;
      stuck = r.speed < 1 && d.phase === 'drive' ? stuck + 1 / 60 : 0;
      if (stuck > 1) { stuck = 0; back = 1.8; } // nose against something: back out of it
      const { hw, hl } = r.kit.size;
      let hit = null;
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const [px, pz] = r.at(x * Math.max(0.05, hw - 0.22), z * (hl - 0.22));
        if (city.pointInside({ x: px, y: r.h + 1, z: pz })) hit = [px, r.h, pz];
      }
      const mine = { x: r.x, z: r.z, yaw: r.yaw, hw, hl };
      for (const b of city.traffic.near) { const deep = overlap(mine, b); if (deep > 0.12) { out.bodies++; out.deep = Math.max(out.deep, +deep.toFixed(2)); } }
      if (hit) { out.inWall++; if (out.where.length < 6) out.where.push(hit.map((v) => +v.toFixed(1))); }
    });
    out.last = 0;
    await wait(0);
  }
  city.people.knock = knock;
  delete out.last;
  return out;
}

/** The prepared shots, upright and sideways. */
export async function shots(prefix, only) {
  const { game: g } = window.__sf, D = () => g.driving, sizes = [['up', 1080, 1920], ['side', 1920, 1080]];
  const near = (d) => { for (const c of g.city.traffic.cars) { const x = c.axis === 'x' ? c.s : c.line, z = c.axis === 'x' ? c.line : c.s; c.hidden = Math.hypot(x - g.player.pos.x, z - g.player.pos.z) < d; } };
  const own = async (name) => { for (const [s, w, h] of sizes) { g.camera.aspect = w / h; g.snapCamera = true; g.updateCamera(0.001); const c = g.camera, l = new THREE.Vector3(); c.getWorldDirection(l).add(c.position); await shoot(`${prefix}-${name}-${s}`, c.position.toArray(), l.toArray(), { fov: s === 'up' ? 82 : 66, w, h }); } };
  const from = async (name, x, y, z, ly = 0.8, fov = 42) => { const r = D().ride, near = r.at(x, z), back = r.at(x * 1.5, z * 1.5); for (const [s, w, h] of sizes) { const [cx, cz] = s === 'up' ? back : near; await shoot(`${prefix}-${name}-${s}`, [cx, r.h + y * (s === 'up' ? 1.2 : 1), cz], [r.x, r.h + ly, r.z], { fov: s === 'up' ? fov * 1.5 : fov, w, h }); } };
  const list = {
    async saloon() { await board(0, 98.5, 60, Math.PI, { speed: 9, color: 0x8c1a1f }); near(16); run(1.5, () => ({ gas: 1 })); await own('saloon-chase'); await from('saloon-front', -2.6, 1.35, 5.2); },
    async hatch() { await board(3, 98.5, 60, Math.PI, { speed: 6, color: 0xb9bcc0, suit: 3 }); near(16); run(0.6, () => ({ gas: 1, right: 1 })); await from('hatch-side', -4.2, 1.25, 0.8, 0.85); await from('hatch-driver', -1.7, 1.35, 1.7, 0.95, 50); },
    async suv() { await board(1, 98.5, 60, Math.PI, { speed: 8, color: 0x23405e }); near(16); run(1, () => ({ gas: 1 })); await from('suv-back', 3.4, 1.7, -5); },
    async bike() { await board('motorbike', 98.5, 60, Math.PI, { speed: 15, color: 0x101418 }); near(16); run(0.55, () => ({ gas: 0.5, left: 1 })); await own('bike-lean'); await from('bike-front', -1.5, 1.1, 3.6); await from('bike-side', -3.2, 1, 0, 0.75); },
    async scooter() { await board('scooter', 98.5, 60, Math.PI, { speed: 7, color: 0x1d6a68, suit: 5 }); near(16); run(1, () => ({ gas: 1 })); await own('scooter-chase'); await from('scooter-front', 1.3, 1.2, 3.2); },
    async door() { const d = await board(0, 98.5, 60, Math.PI, { color: 0xb9bcc0 }); near(16); d.phase = 'in'; d.t = 0.5; { const [x, z] = d.ride.at(-1.7, 0.4); d.from = g.player.pos.clone().set(x, 0.98, z); } g.update(0.001); await from('door', -3.6, 1.5, 1.6, 0.9); },
    async climb() { // the whole of getting in, a moment at a time
      const d = await board(0, 98.5, 60, Math.PI, { color: 0xb9bcc0 }), hs = [0.12, 0.3, 0.45, 0.6, 0.75, 0.9]; near(16);
      d.phase = 'in'; d.t = 0; { const [x, z] = d.ride.at(-1.7, 0.4); d.from = g.player.pos.clone().set(x, 0.98, z); }
      for (let t = 0, i = 0; i < hs.length && t < 3; t += 1 / 60) { g.update(1 / 60); g.input.endFrame(); if (d.phase !== 'in' || d.t >= hs[i] * 1.15) { await from(`climb${i}`, -3.4, 1.5, 1.2, 0.9); i++; } }
    },
    async shoot() { await board(0, 98.5, 60, Math.PI, { speed: 7, color: 0x23405e }); near(16); g.input.mouseFire = true; run(0.8, () => ({})); await from('shoot-car', -4.2, 1.5, 0.9, 1); await board('motorbike', 98.5, 60, Math.PI, { speed: 9 }); near(16); run(0.8, () => ({ gas: 0.4 })); await from('shoot-bike', -3.4, 1.4, 0.7, 1.1); g.input.mouseFire = false; },
    async crash() { await board(0, 98.5, 60, Math.PI, { speed: 17, color: 0x2c5a34 }); near(16); run(3, () => ({ gas: 1, left: 1 }), (d) => (d.harm > 0 ? false : undefined)); D().harm = Math.max(0.8, D().harm); run(1.2, () => ({})); await from('crash', 3, 1.6, 5.4); await own('crash-chase'); },
    async skid() { await board(0, 98.5, 60, Math.PI, { speed: 17, color: 0xd0a21c }); near(24); run(1.3, (t) => ({ left: t < 0.9, hand: t > 0.2 })); await own('skid'); },
  };
  for (const [name, take] of Object.entries(list)) if (!only || only.includes(name)) { await take(); await wait(0); }
  for (const c of g.city.traffic.cars) c.hidden = false;
  const { body } = g.driving; g.driving.reset(); body?.dispose(); g.stop(); // its body is nobody's: the next shots would find it in the road
}
