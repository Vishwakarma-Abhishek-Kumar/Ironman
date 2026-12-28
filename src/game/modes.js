import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rand, glowColor, clamp } from '../core/util.js';
import { HALF, CORE, PITCH, SHORE, isRiver, deckAt } from '../world/city.js';

export const DIFFICULTY = {
  rookie: { label: 'ROOKIE', dmg: 0.55, rate: 0.7, hp: 0.8, speed: 0.85, count: 0.75, time: 1.25, xp: 1 },
  veteran: { label: 'VETERAN', dmg: 1, rate: 1, hp: 1, speed: 1, count: 1, time: 1, xp: 1.5 },
  ace: { label: 'ACE', dmg: 1.5, rate: 1.3, hp: 1.25, speed: 1.15, count: 1.3, time: 0.82, xp: 2.2 },
};

export const MODES = [
  {
    id: 'free', name: 'FREE FLIGHT', short: 'Explore the city at your own pace',
    desc: 'No enemies and no clock. Learn the suit, chase the skyline, and collect the data shards scattered across the city.',
    objectives: ['Collect glowing data shards (+150 each)', 'Clear every shard for a bonus wave', 'Open the pause menu to end the flight'],
    icon: '<svg viewBox="0 0 24 24"><path d="M2 16l20-8-8 12-2-6z"/></svg>',
    music: 'flight', hasDifficulty: false,
  },
  {
    id: 'race', name: 'RING RUSH', short: 'Thread the rings against the clock',
    desc: 'A course of rings winds between the towers. Fly through each one in order before time runs out. Higher difficulties mean smaller rings, longer courses, and less time.',
    objectives: ['Pass through rings in order', 'Beat the course timer', 'Set a personal best time'],
    icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
    music: 'flight', hasDifficulty: true,
  },
  {
    id: 'siege', name: 'DRONE SIEGE', short: 'Survive escalating drone waves',
    desc: 'Hostile drone swarms are converging on the city. Hold the airspace through every wave. Heavy drones join from wave 3, and a carrier arrives on wave 5.',
    objectives: ['Destroy every drone in each wave', 'Survive all waves', 'Chain kills for a combo multiplier'],
    icon: '<svg viewBox="0 0 24 24"><path d="M12 3l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6L3 10l6-1z"/></svg>',
    music: 'combat', hasDifficulty: true,
  },
  {
    id: 'patrol', name: 'STREET PATROL', short: 'Neutralize rogue machines',
    desc: 'Rogue rooftop turrets and armored crawlers have taken over the district. Hunt down every marked target before the clock runs out.',
    objectives: ['Destroy all marked turrets and crawlers', 'Finish before time runs out', 'Time left on the clock adds bonus points'],
    icon: '<svg viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/></svg>',
    music: 'combat', hasDifficulty: true,
  },
];

/** An upright power cell: a blue-hot rod in blue glass, steel ends, and a soft glow all round. */
function energyCell() {
  const cell = new THREE.Group();
  const add = (geometry, material) => cell.add(new THREE.Mesh(geometry, material));
  const light = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  add(new THREE.CylinderGeometry(0.13, 0.13, 0.86, 12), new THREE.MeshBasicMaterial({ color: glowColor(0x3fb0ff, 1.1) }));
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.86, 20, 1, true), light(0x1f7dff, 0.55));
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa4b5, metalness: 0.9, roughness: 0.3 });
  // caps and rings are merged, so a cell costs five draws however many parts it shows
  add(mergeGeometries([-1, 1].flatMap((end) => [
    new THREE.CylinderGeometry(0.34, 0.34, 0.16, 20).translate(0, end * 0.5, 0),
    new THREE.CylinderGeometry(0.14, 0.14, 0.12, 12).translate(0, end * 0.63, 0),
  ])), steel);
  add(mergeGeometries([-0.2, 0.2].map((y) => new THREE.TorusGeometry(0.4, 0.025, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0))), light(0x7fd0ff, 0.9));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'), fade = c.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, 'rgba(50,150,255,0.55)'); fade.addColorStop(0.4, 'rgba(35,120,255,0.24)'); fade.addColorStop(1, 'rgba(30,110,255,0)');
  c.fillStyle = fade; c.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(2.8);
  cell.add(glow);
  return cell;
}

// ------------------------------------------------------------------
// Pickups (shards + repair cells)
// ------------------------------------------------------------------
export class Pickups {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    // gold, so that nobody takes one for a blue energy cell; each face its own shade, as cut crystal has
    this.shardGeo = new THREE.OctahedronGeometry(1.35, 0).scale(0.8, 1.25, 0.8);
    const shades = [1.5, 0.75, 1.15, 0.5, 0.65, 1.3, 0.55, 0.95], tint = new Float32Array(72);
    for (let i = 0; i < 24; i++) tint.fill(shades[Math.floor(i / 3)], i * 3, i * 3 + 3);
    this.shardGeo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    this.shardMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffb000, 1.3), vertexColors: true });
    this.shardHaloMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffb000, 1.3) });
    this.repairGeo = new THREE.IcosahedronGeometry(0.9, 0);
    this.repairMat = new THREE.MeshBasicMaterial({ color: glowColor(0x22e070, 1.3) });
    this.haloGeo = new THREE.TorusGeometry(1.8, 0.08, 6, 32);
    this.cell = energyCell();
    this.powerT = 0;
  }
  add(type, pos) {
    const g = new THREE.Group();
    let core, halo = null;
    if (type === 'power') g.add(core = this.cell.clone());
    else {
      const [geo, mat] = type === 'repair' ? [this.repairGeo, this.repairMat] : [this.shardGeo, this.shardMat];
      core = new THREE.Mesh(geo, mat);
      halo = new THREE.Mesh(this.haloGeo, type === 'shard' ? this.shardHaloMat : mat);
      g.add(core, halo);
    }
    g.position.copy(pos);
    this.scene.add(g);
    const p = { type, mesh: g, core, halo, pos: g.position, alive: true, t: Math.random() * 10, life: type === 'repair' ? 20 : Infinity };
    this.list.push(p);
    return p;
  }
  update(dt, player, onCollect) {
    for (const p of this.list) {
      if (!p.alive) continue;
      p.t += dt; p.life -= dt;
      p.core.rotation.y += dt * 2;
      if (p.halo) {
        p.core.rotation.x += dt * 0.7;
        p.halo.rotation.x = Math.PI / 2 + Math.sin(p.t) * 0.4; p.halo.rotation.y += dt;
        p.core.position.y = Math.sin(p.t * 2) * 0.4;
      } else { // an energy cell stays upright and only breathes
        p.core.position.y = Math.sin(p.t * 2) * 0.15;
        p.core.scale.setScalar(1 + Math.sin(p.t * 5) * 0.04);
      }
      if (p.life <= 0) { this.remove(p); continue; }
      if (player.alive && p.pos.distanceTo(player.pos) < 4.5 + player.radius) { this.remove(p); onCollect(p); }
    }
    this.list = this.list.filter((p) => p.alive);
  }
  /** Keeps power cells standing in the streets around the player, wherever they roam. */
  keepPower(dt, focus, city) {
    this.powerT -= dt;
    if (this.powerT > 0) return;
    this.powerT = 1;
    let near = 0;
    for (const p of this.list) {
      if (!p.alive || p.type !== 'power') continue;
      if (Math.hypot(p.pos.x - focus.x, p.pos.z - focus.z) > 450) this.remove(p); else near++;
    }
    this.list = this.list.filter((p) => p.alive);
    const spot = new THREE.Vector3();
    for (let tries = 0; near < 16 && tries < 200; tries++) {
      // a point on a street: the first few close by, the rest further out
      const reach = near < 4 ? 130 : 320;
      const x = focus.x + rand(-reach, reach), z = focus.z + rand(-reach, reach);
      const line = (v) => Math.round((v + HALF) / PITCH) * PITCH - HALF + (Math.random() < 0.5 ? -5 : 5); // beside the planted strip
      if (Math.random() < 0.5) spot.set(line(x), 0, z); else spot.set(x, 0, line(z));
      if (Math.hypot(spot.x - focus.x, spot.z - focus.z) < 35 || spot.x > SHORE - 10) continue;
      const deck = deckAt(spot.x, spot.z);
      if (isRiver(spot.x) && !deck) continue;
      spot.y = deck + 2;
      if (city.pointInside(spot)) continue;
      this.add('power', spot);
      near++;
    }
  }
  /** The closest power cell, or null. */
  nearestPower(from) {
    let best = null, d = Infinity;
    for (const p of this.list) {
      if (!p.alive || p.type !== 'power') continue;
      const q = p.pos.distanceToSquared(from);
      if (q < d) { d = q; best = p; }
    }
    return best;
  }
  remove(p) { p.alive = false; this.scene.remove(p.mesh); }
  clear() { for (const p of this.list) this.scene.remove(p.mesh); this.list = []; }
  count(type) { return this.list.filter((p) => p.alive && p.type === type).length; }
}

// ------------------------------------------------------------------
// Rings
// ------------------------------------------------------------------
export class RingCourse {
  constructor(scene) {
    this.scene = scene;
    this.rings = [];
    this.matNext = new THREE.MeshBasicMaterial({ color: glowColor(0xffb347, 2.8) });
    this.matLater = new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 1.6), transparent: true, opacity: 0.55 });
    this.matDone = new THREE.MeshBasicMaterial({ color: glowColor(0x5cff9d, 1.4), transparent: true, opacity: 0.2 });
    this.guide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0xffb347, dashSize: 4, gapSize: 4, transparent: true, opacity: 0.5 }));
    this.guide.frustumCulled = false;
    scene.add(this.guide);
    this.guide.visible = false;
  }
  build(start, yaw, count, radius, city) {
    this.clear();
    const pts = [];
    let p = start.clone();
    let heading = yaw;
    let alt = clamp(start.y + 25, 40, 140);
    for (let i = 0; i < count; i++) {
      // centre line plus room above and to both sides, so the flight path never grazes a wall
      const clear = (from, to) => {
        const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
        const sx = (-(to.z - from.z) / len) * 5, sz = ((to.x - from.x) / len) * 5;
        return [[0, 0, 0], [0, 4, 0], [sx, 0, sz], [-sx, 0, -sz]].every(([x, y, z]) => city.lineClear(_a.set(from.x + x, from.y + y, from.z + z), _b.set(to.x + x, to.y + y, to.z + z), 3));
      };
      let q = null, turn = heading;
      // try several headings and heights before ever climbing over an obstacle
      for (let tries = 0; tries < 40; tries++) {
        turn = heading + rand(-0.85, 0.85) * (1 + tries / 20);
        const dist = rand(110, 185);
        if (Math.abs(p.x - Math.sin(turn) * dist) > HALF - 80 || Math.abs(p.z - Math.cos(turn) * dist) > HALF - 80) {
          turn = Math.atan2(p.x, p.z) + rand(-0.4, 0.4); // turn back toward the center
        }
        alt = clamp(p.y + rand(-55, 40), 30, 170);
        q = new THREE.Vector3(p.x - Math.sin(turn) * dist, alt, p.z - Math.cos(turn) * dist);
        const roof = Math.max(city.heightAt(q.x, q.z), city.heightAt(q.x + radius, q.z), city.heightAt(q.x - radius, q.z), city.heightAt(q.x, q.z + radius), city.heightAt(q.x, q.z - radius));
        if (roof + radius + 6 > q.y) continue;
        if (city.spire && Math.hypot(q.x - city.spire.x, q.z - city.spire.z) < 40) continue;
        if (clear(p, q)) break;
      }
      heading = turn;
      for (let k = 0; k < 30 && !clear(p, q); k++) q.y += 10;
      pts.push(q);
      p = q;
    }
    const geo = new THREE.TorusGeometry(radius, 0.55, 10, 48);
    let total = start.distanceTo(pts[0]);
    pts.forEach((c, i) => {
      const m = new THREE.Mesh(geo, this.matLater);
      m.position.copy(c);
      const nxt = pts[i + 1] || c.clone().add(c.clone().sub(pts[i - 1] || start));
      const prv = pts[i - 1] || start;
      const dir = nxt.clone().sub(prv).normalize();
      m.lookAt(c.clone().add(dir));
      this.scene.add(m);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
      m.add(inner);
      this.rings.push({ mesh: m, inner, pos: c, normal: dir, radius, passed: false });
      if (i > 0) total += pts[i - 1].distanceTo(c);
    });
    this.totalDistance = total;
    this.index = 0;
    this.refresh();
    this.guide.visible = true;
  }
  refresh() {
    this.rings.forEach((r, i) => {
      r.mesh.material = r.passed ? this.matDone : i === this.index ? this.matNext : this.matLater;
      r.mesh.visible = r.passed ? i >= this.index - 1 : i <= this.index + 4;
      r.inner.material.opacity = i === this.index ? 0.1 : 0;
    });
  }
  get next() { return this.rings[this.index]; }
  check(prev, cur) {
    const r = this.next;
    if (!r) return false;
    const s0 = _a.subVectors(prev, r.pos).dot(r.normal);
    const s1 = _b.subVectors(cur, r.pos).dot(r.normal);
    if ((s0 <= 0 && s1 > 0) || (s0 >= 0 && s1 < 0)) {
      const t = s0 / (s0 - s1);
      _a.lerpVectors(prev, cur, t);
      if (_a.distanceTo(r.pos) < r.radius + 0.6) {
        r.passed = true;
        this.index++;
        this.refresh();
        return true;
      }
    }
    return false;
  }
  update(dt, t, player) {
    const r = this.next;
    if (r) {
      r.mesh.scale.setScalar(1 + Math.sin(t * 6) * 0.04);
      const arr = this.guide.geometry.attributes.position.array;
      arr[0] = player.pos.x; arr[1] = player.pos.y - 1; arr[2] = player.pos.z;
      arr[3] = r.pos.x; arr[4] = r.pos.y; arr[5] = r.pos.z;
      this.guide.geometry.attributes.position.needsUpdate = true;
      this.guide.computeLineDistances();
    } else this.guide.visible = false;
    for (const ring of this.rings) ring.mesh.rotation.z += dt * 0.4;
  }
  clear() {
    for (const r of this.rings) { this.scene.remove(r.mesh); r.inner.geometry.dispose(); r.inner.material.dispose(); }
    if (this.rings[0]) this.rings[0].mesh.geometry.dispose();
    this.rings = [];
    this.index = 0;
    this.guide.visible = false;
  }
}
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

// ------------------------------------------------------------------
// Mode controllers
// ------------------------------------------------------------------
export function createMode(id, game, diffKey) {
  const diff = DIFFICULTY[diffKey] || DIFFICULTY.veteran;
  switch (id) {
    case 'race': return new RaceMode(game, diff, diffKey);
    case 'siege': return new SiegeMode(game, diff, diffKey);
    case 'patrol': return new PatrolMode(game, diff, diffKey);
    default: return new FreeMode(game, diff, diffKey);
  }
}

class BaseMode {
  constructor(game, diff, diffKey) { this.game = game; this.diff = diff; this.diffKey = diffKey; this.time = 0; this.done = false; }
  get def() { return MODES.find((m) => m.id === this.id); }
  start() {}
  update() {}
  onKill() {}
  hud() { return {}; }
}

class FreeMode extends BaseMode {
  constructor(...a) { super(...a); this.id = 'free'; this.collected = 0; this.waveNo = 1; }
  start() {
    this.spawnShards(30);
    this.game.banner('FREE FLIGHT', 'COLLECT THE DATA SHARDS');
  }
  spawnShards(n) {
    const g = this.game;
    for (let i = 0; i < n; i++) {
      let p;
      if (Math.random() < 0.55) { const r = g.city.randomRoof(HALF - 40); p = new THREE.Vector3(r.x, r.y + 8, r.z); }
      else {
        p = new THREE.Vector3(rand(-HALF + 60, HALF - 60), rand(30, 260), rand(-HALF + 60, HALF - 60));
        const h = g.city.heightAt(p.x, p.z); if (p.y < h + 8) p.y = h + 8 + rand(0, 40);
      }
      g.pickups.add('shard', p);
    }
    this.total = n;
  }
  update(dt) {
    this.time += dt;
    if (this.game.pickups.count('shard') === 0) {
      this.game.addScore(1000, 'SET CLEARED');
      this.waveNo++;
      this.spawnShards(30);
      this.game.banner('NEW SHARDS DETECTED', `SET ${this.waveNo}`);
    }
  }
  onPickup(p) { if (p.type === 'shard') { this.collected++; this.game.addScore(150); } }
  hud() {
    const left = this.game.pickups.count('shard');
    return { objective: `Collect data shards · ${this.total - left}/${this.total}`, timer: this.time, timerMode: 'up', sub: `SET ${this.waveNo}` };
  }
  markers() {
    const shards = this.game.pickups.list.filter((p) => p.type === 'shard' && p.alive), me = this.game.player.pos;
    let best = null, d = Infinity;
    for (const p of shards) { const q = p.pos.distanceTo(me); if (q < d) { d = q; best = p; } }
    // the arrow stays with one shard until another is clearly nearer, so that it never flickers between two
    if (!this.aim?.alive || d < this.aim.pos.distanceTo(me) * 0.8) this.aim = best;
    return shards.map((p) => ({ pos: p.pos, kind: 'shard', nearest: p === this.aim }));
  }
  results() {
    return { title: 'FLIGHT LOGGED', sub: 'Free flight complete.', win: true, stats: [['SHARDS', this.collected], ['FLIGHT TIME', fmt(this.time)]] };
  }
}

class RaceMode extends BaseMode {
  constructor(...a) {
    super(...a); this.id = 'race';
    const cfg = { rookie: [12, 10, 30], veteran: [18, 8, 39], ace: [24, 6.5, 50] }[this.diffKey];
    [this.count, this.radius, this.refSpeed] = cfg;
    this.countdown = 3.5; this.started = false; this.elapsed = 0;
  }
  start() {
    const g = this.game;
    g.rings.build(g.player.pos, g.player.yaw, this.count, this.radius, g.city);
    this.limit = g.rings.totalDistance / this.refSpeed + 18;
    this.lastCount = 4;
    g.freezePlayer = true;
  }
  update(dt) {
    const g = this.game;
    g.rings.update(dt, g.clock, g.player);
    if (!this.started) {
      this.countdown -= dt;
      const c = Math.ceil(this.countdown);
      if (c !== this.lastCount && c >= 0) {
        this.lastCount = c;
        if (c > 0 && c <= 3) { g.banner(String(c), 'GET READY'); g.audio.countdown(false); }
        if (c === 0) { g.banner('GO!', `${this.count} RINGS`); g.audio.countdown(true); this.started = true; g.freezePlayer = false; }
      }
      return;
    }
    this.elapsed += dt;
    if (g.rings.check(g.player.prevPos, g.player.pos)) {
      g.audio.chime();
      g.addScore(200);
      g.stats.rings++;
      const left = this.count - g.rings.index;
      if (left === 0) {
        const bonus = Math.max(0, Math.round((this.limit - this.elapsed) * 50));
        g.addScore(bonus);
        g.finish(true);
      } else g.flashSub(`RING ${g.rings.index}/${this.count}`);
    }
    if (this.elapsed > this.limit) g.finish(false, 'OUT OF TIME');
  }
  hud() {
    const left = this.limit - this.elapsed;
    return { objective: `Fly through the rings · ${this.game.rings.index}/${this.count}`, timer: this.started ? this.elapsed : 0, timerMode: 'up', sub: this.started ? `LIMIT ${fmt(this.limit)}` : 'STAND BY', warn: this.started && left < 10, countdownLeft: left };
  }
  markers() { const n = this.game.rings.next; return n ? [{ pos: n.pos, kind: 'ring' }] : []; }
  results(win) {
    return {
      title: win ? 'COURSE COMPLETE' : 'COURSE FAILED',
      sub: win ? `Finished in ${fmt(this.elapsed)}` : `Reached ring ${this.game.rings.index} of ${this.count}`,
      win, best: win ? { key: `race_${this.diffKey}`, value: this.elapsed, lower: true } : null,
      stats: [['TIME', fmt(this.elapsed)], ['RINGS', `${this.game.rings.index}/${this.count}`], ['LIMIT', fmt(this.limit)]],
    };
  }
}

class SiegeMode extends BaseMode {
  constructor(...a) {
    super(...a); this.id = 'siege';
    this.totalWaves = { rookie: 5, veteran: 8, ace: 10 }[this.diffKey];
    this.wave = 0; this.intermission = 2.5; this.kills = 0;
  }
  start() { this.game.banner('DRONE SIEGE', `${this.totalWaves} WAVES INBOUND`); }
  spawnWave() {
    const g = this.game;
    this.wave++;
    const w = this.wave;
    const drones = Math.round((3 + w * 1.6) * this.diff.count);
    const heavies = w >= 3 ? Math.round(Math.floor((w - 1) / 2) * this.diff.count) : 0;
    const P = g.player.pos;
    const spawnAround = (dist) => {
      const a = Math.random() * Math.PI * 2;
      return new THREE.Vector3(P.x + Math.cos(a) * dist, clamp(P.y + rand(20, 90), 50, 260), P.z + Math.sin(a) * dist);
    };
    for (let i = 0; i < drones; i++) g.enemies.spawnDrone(spawnAround(rand(220, 380)), false, this.diff);
    for (let i = 0; i < heavies; i++) g.enemies.spawnDrone(spawnAround(rand(260, 400)), true, this.diff);
    if (w % 5 === 0) g.enemies.spawnCarrier(spawnAround(350).setY(200), this.diff);
    g.banner(`WAVE ${w}`, w % 5 === 0 ? 'CARRIER DETECTED' : `${drones + heavies} HOSTILES`);
    g.audio.alarm();
  }
  update(dt) {
    const g = this.game;
    this.time += dt;
    if (this.intermission > 0) {
      this.intermission -= dt;
      if (this.intermission <= 0) this.spawnWave();
      return;
    }
    if (g.enemies.aliveCount === 0) {
      g.enemies.prune();
      g.addScore(500 * this.wave, 'WAVE CLEARED');
      if (this.wave >= this.totalWaves) { g.finish(true); return; }
      this.intermission = 4;
      g.banner('WAVE CLEARED', `NEXT WAVE IN 4`);
      g.player.heal(g.player.stats.maxHp * 0.25);
    }
  }
  onKill(e) { this.kills++; }
  hud() {
    const n = this.game.enemies.aliveCount;
    return { objective: this.intermission > 0 ? 'Regroup. Next wave incoming' : `Destroy all hostiles · ${n} remaining`, timer: this.time, timerMode: 'up', sub: `WAVE ${Math.max(1, this.wave)}/${this.totalWaves}` };
  }
  markers() { return this.game.enemies.list.filter((e) => e.alive).map((e) => ({ pos: e.pos, kind: e.boss ? 'boss' : 'enemy', e })); }
  results(win) {
    return {
      title: win ? 'AIRSPACE SECURED' : 'SUIT OFFLINE', sub: win ? `All ${this.totalWaves} waves repelled.` : `Fell on wave ${this.wave} of ${this.totalWaves}.`,
      win, best: { key: `siege_${this.diffKey}`, value: this.game.score, lower: false },
      stats: [['WAVES', `${win ? this.wave : this.wave - 1}/${this.totalWaves}`], ['KILLS', this.kills], ['TIME', fmt(this.time)]],
    };
  }
}

class PatrolMode extends BaseMode {
  constructor(...a) {
    super(...a); this.id = 'patrol';
    const cfg = { rookie: [5, 3, 260], veteran: [8, 5, 230], ace: [11, 7, 200] }[this.diffKey];
    [this.turrets, this.crawlers, this.limit] = cfg;
    this.kills = 0;
  }
  start() {
    const g = this.game;
    const used = new Set();
    for (let i = 0; i < this.turrets; i++) {
      let r; let tries = 0;
      do { r = g.city.randomRoof(CORE - 80); tries++; } while ((used.has(r) || r.y > 230 || r.y < 18) && tries < 60);
      used.add(r);
      g.enemies.spawnTurret(r, this.diff);
    }
    for (let i = 0; i < this.crawlers; i++) g.enemies.spawnCrawler(g.city, this.diff);
    this.total = this.turrets + this.crawlers;
    g.banner('STREET PATROL', `${this.total} TARGETS MARKED`);
  }
  update(dt) {
    const g = this.game;
    this.time += dt;
    const left = this.limit - this.time;
    if (left <= 10 && Math.ceil(left) !== this.lastWarn && left > 0) { this.lastWarn = Math.ceil(left); g.audio.alarm(); }
    if (g.enemies.aliveCount === 0) {
      g.addScore(Math.round(left) * 20, 'DISTRICT CLEAR');
      g.finish(true);
    } else if (left <= 0) g.finish(false, 'OUT OF TIME');
  }
  onKill() { this.kills++; }
  hud() {
    const left = this.limit - this.time;
    return { objective: `Neutralize targets · ${this.kills}/${this.total}`, timer: left, timerMode: 'down', sub: 'TIME REMAINING', warn: left < 20 };
  }
  markers() { return this.game.enemies.list.filter((e) => e.alive).map((e) => ({ pos: e.pos, kind: 'target', e })); }
  results(win) {
    return {
      title: win ? 'DISTRICT SECURED' : 'PATROL FAILED', sub: win ? `All targets neutralized in ${fmt(this.time)}.` : `${this.kills} of ${this.total} targets neutralized.`,
      win, best: { key: `patrol_${this.diffKey}`, value: this.game.score, lower: false },
      stats: [['TARGETS', `${this.kills}/${this.total}`], ['TIME', fmt(Math.min(this.time, this.limit))]],
    };
  }
}

function fmt(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), cs = Math.floor((s * 100) % 100);
  return `${m}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
