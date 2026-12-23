import * as THREE from 'three';
import { segPointDist, rand, glowColor, damp } from '../core/util.js';
import { HALF, PITCH, N } from '../world/city.js';

const Z = new THREE.Vector3(0, 0, 1);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Color();
const hitInfo = { hit: false };

// ------------------------------------------------------------------
// Projectiles
// ------------------------------------------------------------------
export class Projectiles {
  constructor(scene, fx, audio) {
    this.scene = scene; this.fx = fx; this.audio = audio;
    this.list = [];
    this.pool = new Map();
    this.boltGeo = new THREE.BoxGeometry(0.22, 0.22, 3.2);
    this.eBoltGeo = new THREE.SphereGeometry(0.55, 10, 8).scale(1, 1, 2.6);
    this.missileGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.6, 8).rotateX(Math.PI / 2);
    this.mats = new Map();
    this.onEnemyHit = null;
    this.onPlayerHit = null;
  }

  mat(hex) {
    if (!this.mats.has(hex)) this.mats.set(hex, new THREE.MeshBasicMaterial({ color: glowColor(hex, 3) }));
    return this.mats.get(hex);
  }

  getMesh(kind, hex) {
    const key = kind + hex;
    const arr = this.pool.get(key);
    if (arr && arr.length) { const m = arr.pop(); m.visible = true; return m; }
    const geo = kind === 'missile' ? this.missileGeo : kind === 'ebolt' ? this.eBoltGeo : this.boltGeo;
    const m = new THREE.Mesh(geo, kind === 'missile' ? this.mat(0xdfe6ee) : this.mat(hex));
    m.userData.key = key;
    this.scene.add(m);
    return m;
  }
  release(m) {
    m.visible = false;
    const k = m.userData.key;
    if (!this.pool.has(k)) this.pool.set(k, []);
    this.pool.get(k).push(m);
  }

  spawn(o) {
    const kind = o.kind || 'bolt';
    const p = {
      kind, owner: o.owner, pos: o.pos.clone(), prev: o.pos.clone(), dir: o.dir.clone().normalize(),
      speed: o.speed, damage: o.damage, life: o.life ?? 2.5, color: o.color, target: o.target || null,
      splash: o.splash || 0, mesh: this.getMesh(kind, o.color), glow: new THREE.Color(o.color).multiplyScalar(2.5),
    };
    p.mesh.position.copy(p.pos);
    p.mesh.quaternion.setFromUnitVectors(Z, p.dir);
    this.list.push(p);
    return p;
  }

  update(dt, player, enemies, city) {
    const fx = this.fx;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.prev.copy(p.pos);
      if (p.kind === 'missile') {
        p.speed = Math.min(210, p.speed + 260 * dt);
        if (p.target && p.target.alive) {
          _v.subVectors(p.target.pos, p.pos).normalize();
          p.dir.lerp(_v, Math.min(1, 4.2 * dt)).normalize();
        }
        _c.setRGB(2.4, 1.6, 0.8);
        fx.emit(p.pos.x, p.pos.y, p.pos.z, rand(-2, 2), rand(-2, 2), rand(-2, 2), _c, 0.35, 1.3, 2);
        _c.setRGB(0.5, 0.5, 0.55);
        fx.emit(p.pos.x, p.pos.y, p.pos.z, rand(-1, 1), rand(0, 2), rand(-1, 1), _c, 1.0, 2.2, 1);
      }
      p.pos.addScaledVector(p.dir, p.speed * dt);
      p.life -= dt;
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.setFromUnitVectors(Z, p.dir);

      let dead = p.life <= 0;
      let impact = false;
      if (!dead && p.owner === 'player') {
        for (const e of enemies.list) {
          if (!e.alive) continue;
          if (segPointDist(p.prev, p.pos, e.pos) < e.radius + 1.2) {
            if (p.splash) this.explode(p, enemies);
            else { enemies.damage(e, p.damage, p.pos); fx.sparks(p.pos, p.glow, 8); }
            dead = true; impact = true; break;
          }
        }
      } else if (!dead && p.owner === 'enemy' && player.alive) {
        if (segPointDist(p.prev, p.pos, player.pos) < player.radius * 1.15) {
          if (!(player.rollT > 0 && Math.random() < 0.7)) {
            player.damage(p.damage, p.pos);
            fx.sparks(p.pos, p.glow, 12);
            if (this.onPlayerHit) this.onPlayerHit(p);
            dead = true; impact = true;
          }
        }
      }
      if (!dead && city.pointInside(p.pos)) {
        dead = true; impact = true;
        if (p.splash) this.explode(p, enemies);
        else fx.sparks(p.pos, p.glow, 6);
      }
      if (dead) {
        if (!impact && p.splash) this.explode(p, enemies);
        this.release(p.mesh);
        this.list.splice(i, 1);
      }
    }
  }

  explode(p, enemies) {
    this.fx.explosion(p.pos, 0.8);
    this.audio.boom(0.8);
    for (const e of enemies.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(p.pos);
      if (d < p.splash + e.radius) enemies.damage(e, p.damage * (1 - 0.5 * d / (p.splash + e.radius)), p.pos);
    }
  }

  clear() {
    for (const p of this.list) this.release(p.mesh);
    this.list.length = 0;
  }
}

// ------------------------------------------------------------------
// Enemies
// ------------------------------------------------------------------
export class Enemies {
  constructor(scene, fx, audio) {
    this.scene = scene; this.fx = fx; this.audio = audio;
    this.list = [];
    this.onKill = null;
    this.metal = new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.75, roughness: 0.38 });
    this.plate = new THREE.MeshStandardMaterial({ color: 0x5c1620, metalness: 0.6, roughness: 0.45 });
    this.sand = new THREE.MeshStandardMaterial({ color: 0x6b6a62, metalness: 0.5, roughness: 0.6 });
    this.eye = new THREE.MeshBasicMaterial({ color: glowColor(0xff2a3a, 3.2) });
    this.eyeAmber = new THREE.MeshBasicMaterial({ color: glowColor(0xff8a1a, 3.2) });
    this.geo = {
      droneBody: new THREE.SphereGeometry(1.3, 18, 12),
      droneRing: new THREE.TorusGeometry(2.1, 0.22, 6, 28),
      droneEye: new THREE.SphereGeometry(0.45, 12, 8),
      fin: new THREE.BoxGeometry(0.15, 1.2, 1.4),
    };
  }

  clear() {
    for (const e of this.list) this.scene.remove(e.mesh);
    this.list.length = 0;
  }

  get aliveCount() { let n = 0; for (const e of this.list) if (e.alive) n++; return n; }

  add(e) {
    e.alive = true; e.hitT = 0; e.seed = Math.random() * 100;
    e.pos = e.mesh.position;
    e.vel = e.vel || new THREE.Vector3();
    this.scene.add(e.mesh);
    this.list.push(e);
    return e;
  }

  spawnDrone(pos, heavy = false, diff) {
    const g = new THREE.Group();
    const s = heavy ? 1.7 : 1;
    const body = new THREE.Mesh(this.geo.droneBody, heavy ? this.plate : this.metal); g.add(body);
    const ring = new THREE.Mesh(this.geo.droneRing, this.metal); g.add(ring);
    const eye = new THREE.Mesh(this.geo.droneEye, heavy ? this.eyeAmber : this.eye); eye.position.z = 1.05; g.add(eye);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(this.geo.fin, this.metal);
      const a = (i / 4) * Math.PI * 2;
      f.position.set(Math.cos(a) * 1.4, Math.sin(a) * 1.4, -0.4); f.rotation.z = a; g.add(f);
    }
    g.scale.setScalar(s);
    g.position.copy(pos);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const hp = (heavy ? 110 : 34) * diff.hp;
    return this.add({
      type: heavy ? 'heavy' : 'drone', mesh: g, ring, radius: 2.3 * s, hp, maxHp: hp,
      speed: (heavy ? 34 : 48) * diff.speed, orbitA: Math.random() * Math.PI * 2, orbitSpd: rand(0.25, 0.6) * (Math.random() < 0.5 ? -1 : 1),
      orbitR: rand(45, 85), orbitH: rand(-10, 30), fireCd: rand(1.5, 3.5), dmg: heavy ? 9 : 6, score: heavy ? 300 : 100,
    });
  }

  spawnCarrier(pos, diff) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 5, 8), this.metal); g.add(hull);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(8, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.plate); dome.position.y = 2.5; g.add(dome);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(16.5, 0.6, 6, 8), this.eye); rim.rotation.x = Math.PI / 2; g.add(rim);
    const under = new THREE.Mesh(new THREE.CylinderGeometry(5, 3, 4, 8), this.metal); under.position.y = -4; g.add(under);
    const core = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8), this.eye); core.position.y = -6.4; g.add(core);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const pod = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 7), this.plate); pod.position.set(Math.cos(a) * 16, 0, Math.sin(a) * 16); pod.rotation.y = -a; g.add(pod);
    }
    g.position.copy(pos);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const hp = 900 * diff.hp;
    return this.add({ type: 'carrier', mesh: g, rim, radius: 17, hp, maxHp: hp, fireCd: 3, spawnCd: 6, orbitA: 0, center: pos.clone(), dmg: 7, score: 2500, boss: true });
  }

  spawnTurret(roof, diff) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 2, 8), this.sand); base.position.y = 1; g.add(base);
    const head = new THREE.Group(); head.position.y = 3; g.add(head);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 14, 10), this.metal); head.add(dome);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 4, 8).rotateX(Math.PI / 2), this.metal); barrel.position.set(0, 0.2, 2.4); head.add(barrel);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), this.eye); eye.position.set(0, 0.9, 1.3); head.add(eye);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 6), this.eye); beacon.position.y = 5; g.add(beacon);
    g.position.set(roof.x, roof.y, roof.z);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const hp = 70 * diff.hp;
    const e = this.add({ type: 'turret', mesh: g, head, radius: 3.4, hp, maxHp: hp, fireCd: rand(1, 3), burst: 0, dmg: 7, score: 250, target: true });
    e.aimPos = new THREE.Vector3(roof.x, roof.y + 3, roof.z);
    return e;
  }

  spawnCrawler(city, diff) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2, 6.4), this.sand); body.position.y = 1.6; g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 3), this.metal); top.position.set(0, 3.2, -0.4); g.add(top);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 3.4, 8).rotateX(Math.PI / 2), this.metal); gun.position.set(0, 3.4, 1.8); g.add(gun);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 0.2), this.eye); bar.position.set(0, 2.2, 3.25); g.add(bar);
    for (const sx of [-1, 1]) for (const sz of [-2, 0, 2]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 10).rotateZ(Math.PI / 2), this.metal);
      w.position.set(sx * 2.25, 0.75, sz); g.add(w);
    }
    const k = 1 + Math.floor(Math.random() * (N - 1));
    const line = -HALF + k * PITCH;
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const s = -HALF + PITCH * (1 + Math.floor(Math.random() * (N - 2))) + PITCH / 2;
    if (axis === 'x') g.position.set(s, 0, line); else g.position.set(line, 0, s);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const hp = 90 * diff.hp;
    return this.add({
      type: 'crawler', mesh: g, radius: 4, hp, maxHp: hp, fireCd: rand(2, 4), dmg: 10, score: 250, target: true,
      axis, dir: Math.random() < 0.5 ? 1 : -1, moveSpeed: 9 * diff.speed, lastCell: null,
    });
  }

  damage(e, amount, at) {
    if (!e.alive) return;
    e.hp -= amount;
    e.hitT = 0.12;
    this.audio.hit();
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    e.alive = false;
    const scale = e.type === 'carrier' ? 3 : e.type === 'heavy' ? 1.5 : e.type === 'drone' ? 0.9 : 1.2;
    this.fx.explosion(e.pos, scale);
    this.audio.boom(scale);
    this.scene.remove(e.mesh);
    if (this.onKill) this.onKill(e);
  }

  prune() { this.list = this.list.filter((e) => e.alive); }

  update(dt, ctx) {
    const { player, proj, city, diff, time } = ctx;
    const P = player.pos;
    for (const e of this.list) {
      if (!e.alive) continue;
      e.hitT -= dt;
      const dist = e.pos.distanceTo(P);
      if (e.type === 'drone' || e.type === 'heavy') {
        e.orbitA += dt * e.orbitSpd;
        _v.set(P.x + Math.cos(e.orbitA) * e.orbitR, P.y + e.orbitH + Math.sin(time * 0.7 + e.seed) * 8, P.z + Math.sin(e.orbitA) * e.orbitR);
        _v.y = Math.max(_v.y, city.heightAt(_v.x, _v.z) + 14, 14);
        _v.sub(e.pos);
        const dl = _v.length();
        _v.multiplyScalar(dl > 1 ? (e.speed * Math.min(1, dl / 30)) / dl : 0);
        e.vel.x = damp(e.vel.x, _v.x, 1.6, dt);
        e.vel.y = damp(e.vel.y, _v.y, 1.6, dt);
        e.vel.z = damp(e.vel.z, _v.z, 1.6, dt);
        _w.copy(e.pos).addScaledVector(e.vel, 0.8);
        if (city.pointInside(_w)) e.vel.y += 90 * dt;
        e.pos.addScaledVector(e.vel, dt);
        city.collideSphere(e.pos, e.radius, hitInfo);
        if (e.pos.y < 6) e.pos.y = 6;
        e.mesh.lookAt(P);
        e.ring.rotation.z += dt * 3;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          e.fireCd = rand(1.7, 3.0) / diff.rate;
          if (dist < 190 && city.lineClear(e.pos, P, 10)) this.fireAt(e, player, proj, e.type === 'heavy' ? 3 : 1, 140, diff);
        }
      } else if (e.type === 'carrier') {
        e.orbitA += dt * 0.06;
        _v.set(e.center.x + Math.cos(e.orbitA) * 160, 190 + Math.sin(time * 0.3) * 20, e.center.z + Math.sin(e.orbitA) * 160);
        e.pos.lerp(_v, 1 - Math.exp(-0.5 * dt));
        e.mesh.rotation.y += dt * 0.3;
        e.rim.material.color.setRGB(3 * (0.6 + 0.4 * Math.sin(time * 4)), 0.3, 0.3);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          e.fireCd = 2.6 / diff.rate;
          if (dist < 320) this.fireAt(e, player, proj, 6, 120, diff);
        }
        e.spawnCd -= dt;
        if (e.spawnCd <= 0) {
          e.spawnCd = 9;
          let drones = 0; for (const o of this.list) if (o.alive && o.type === 'drone') drones++;
          if (drones < 8) for (let k = 0; k < 2; k++) {
            const d = this.spawnDrone(_w.copy(e.pos).add(new THREE.Vector3(rand(-6, 6), -8, rand(-6, 6))), false, diff);
            d.score = 50;
            if (this.onSpawn) this.onSpawn(d);
          }
        }
      } else if (e.type === 'turret') {
        const yaw = Math.atan2(P.x - e.pos.x, P.z - e.pos.z);
        e.head.rotation.y = yaw;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          if (dist < 270 && city.lineClear(e.aimPos, P, 10)) {
            e.burst = 3; e.fireCd = 2.4 / diff.rate;
          } else e.fireCd = 0.6;
        }
        if (e.burst > 0) {
          e.burstT = (e.burstT || 0) - dt;
          if (e.burstT <= 0) { e.burstT = 0.16; e.burst--; this.fireAt(e, player, proj, 1, 150, diff, e.aimPos); }
        }
      } else if (e.type === 'crawler') {
        const prev = e.axis === 'x' ? e.pos.x : e.pos.z;
        const next = prev + e.dir * e.moveSpeed * dt;
        // intersection check: road lines at -HALF + k*PITCH
        const kPrev = Math.floor((prev + HALF) / PITCH), kNext = Math.floor((next + HALF) / PITCH);
        if (e.axis === 'x') e.pos.x = next; else e.pos.z = next;
        if (kPrev !== kNext) {
          const cross = -HALF + Math.max(kPrev, kNext) * PITCH;
          const edge = Math.max(kPrev, kNext) <= 1 || Math.max(kPrev, kNext) >= N - 1;
          if (Math.random() < 0.35 || edge) {
            const other = e.axis === 'x' ? e.pos.z : e.pos.x;
            if (e.axis === 'x') { e.pos.x = cross; e.axis = 'z'; } else { e.pos.z = cross; e.axis = 'x'; }
            const lineOther = other;
            e.dir = Math.abs(lineOther) > HALF - PITCH * 1.5 ? -Math.sign(lineOther) : (Math.random() < 0.5 ? 1 : -1);
            if (edge && e.axis === (e.axis)) { /* turned */ }
          }
        }
        e.mesh.rotation.y = e.axis === 'z' ? (e.dir > 0 ? 0 : Math.PI) : (e.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          e.fireCd = rand(2.2, 3.4) / diff.rate;
          _w.copy(e.pos); _w.y += 3.5;
          if (dist < 220 && city.lineClear(_w, P, 10)) this.fireAt(e, player, proj, 1, 110, diff, _w);
        }
      }
    }
  }

  fireAt(e, player, proj, count, speed, diff, origin = null) {
    const P = player.pos;
    const o = origin ? origin.clone() : e.pos.clone();
    const d = o.distanceTo(P);
    const lead = _v.copy(P).addScaledVector(player.vel, (d / speed) * 0.75);
    const spread = (1.5 + d * 0.022) * player.stats.evasion;
    for (let i = 0; i < count; i++) {
      const aim = _w.copy(lead).add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spread * (count > 1 ? 1.6 : 1)));
      const dir = aim.sub(o).normalize();
      proj.spawn({ owner: 'enemy', kind: 'ebolt', pos: o.clone().addScaledVector(dir, e.radius + 0.5), dir, speed, damage: e.dmg * diff.dmg, color: e.type === 'heavy' ? 0xff8a1a : 0xff2a3a, life: 3 });
    }
    this.audio.enemyZap();
  }
}
