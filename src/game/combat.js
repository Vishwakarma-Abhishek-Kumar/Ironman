import * as THREE from 'three';
import { bodied } from './glow.js';
import { segPointDist, rand, glowColor, damp } from '../core/util.js';
import { HALF, PITCH, N, CORE, deckAt, laneOf } from '../world/city.js';
import { MachineKit, animate } from './machines.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MISSILE_FORCE } from './wrecks.js';

const Z = new THREE.Vector3(0, 0, 1);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _half = new THREE.Vector3();
const _c = new THREE.Color();
const hitInfo = { hit: false };

/** Where the line from a (outside) to b (inside) meets a surface, so a blast is not buried in a wall. */
export function surfacePoint(city, a, b, out) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    if (city.pointInside(_w.lerpVectors(a, b, mid), true)) hi = mid; else lo = mid;
  }
  return out.lerpVectors(a, b, lo);
}

/** A small rocket: white body, red nose, four dark fins, lit nozzle. Points along +Z. */
function missileGeometry() {
  const paint = (geo, r, g, b) => {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    const colors = new Float32Array(flat.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return flat;
  };
  const along = (geo, z) => geo.rotateX(Math.PI / 2).translate(0, 0, z);
  const parts = [
    paint(along(new THREE.CylinderGeometry(0.13, 0.13, 1.0, 10), 0), 0.75, 0.77, 0.8),
    paint(along(new THREE.ConeGeometry(0.13, 0.38, 10), 0.69), 0.6, 0.03, 0.02),
    paint(along(new THREE.CylinderGeometry(0.135, 0.135, 0.09, 10), 0.3), 0.6, 0.03, 0.02),
    paint(along(new THREE.CylinderGeometry(0.11, 0.09, 0.14, 10), -0.57), 2.6, 1.3, 0.4),
    paint(new THREE.BoxGeometry(0.56, 0.025, 0.24).translate(0, 0, -0.38), 0.06, 0.07, 0.09),
    paint(new THREE.BoxGeometry(0.025, 0.56, 0.24).translate(0, 0, -0.38), 0.06, 0.07, 0.09),
  ];
  return mergeGeometries(parts);
}

// ------------------------------------------------------------------
// Projectiles
// ------------------------------------------------------------------
export class Projectiles {
  constructor(scene, fx, audio) {
    this.scene = scene; this.fx = fx; this.audio = audio;
    this.list = [];
    this.pool = new Map();
    this.boltGeo = new THREE.SphereGeometry(0.13, 8, 8).scale(1, 1, 13);
    this.boltHalo = new THREE.SphereGeometry(0.42, 10, 8).scale(1, 1, 5);
    this.halos = new Map();
    this.eBoltGeo = new THREE.SphereGeometry(0.55, 10, 8).scale(1, 1, 2.6);
    this.missileGeo = missileGeometry();
    this.missileMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.onBlast = null;
    this.wrecks = null; // vehicles, which the player's fire can blow up
    this.onCivilian = null; // told where and how many, when the player's fire hits people
    this.city = null;
    this.mats = new Map();
    this.onEnemyHit = null;
    this.onPlayerHit = null;
  }

  mat(hex) {
    if (!this.mats.has(hex)) this.mats.set(hex, new THREE.MeshBasicMaterial({ color: glowColor(hex, 3) }));
    return this.mats.get(hex);
  }

  /** The light round a bolt. */
  halo(hex) {
    if (!this.halos.has(hex)) this.halos.set(hex, bodied(new THREE.MeshBasicMaterial({ color: glowColor(hex, 1.5), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 'core', 2));
    return this.halos.get(hex);
  }

  getMesh(kind, hex) {
    const key = kind + hex;
    const arr = this.pool.get(key);
    if (arr && arr.length) { const m = arr.pop(); m.visible = true; return m; }
    const geo = kind === 'missile' ? this.missileGeo : kind === 'ebolt' ? this.eBoltGeo : this.boltGeo;
    const m = new THREE.Mesh(geo, kind === 'missile' ? this.missileMat : this.mat(hex));
    m.userData.key = key;
    if (kind === 'bolt') m.add(new THREE.Mesh(this.boltHalo, this.halo(hex)));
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
      aim: o.aim ? o.aim.clone() : null, age: 0, trail: 0, seen: null, targetVel: new THREE.Vector3(),
    };
    p.mesh.position.copy(p.pos);
    p.mesh.quaternion.setFromUnitVectors(Z, p.dir);
    this.list.push(p);
    return p;
  }

  update(dt, player, enemies, city) {
    const fx = this.fx;
    this.city = city;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.prev.copy(p.pos);
      if (p.kind === 'missile') this.guide(p, dt);
      p.pos.addScaledVector(p.dir, p.speed * dt);
      p.life -= dt;
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.setFromUnitVectors(Z, p.dir);
      if (p.kind === 'missile') this.exhaust(p);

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
      // the player's fire does not pass through passers-by
      let struck = !dead && p.owner === 'player' && city.people && city.people.strike(p.prev, p.pos);
      // nor through vehicles; a rider who is hit goes up with the scooter
      let hit = !dead && p.owner === 'player' && this.wrecks ? this.wrecks.strike(p.prev, p.pos) : null;
      if (struck && struck.who.act === 'ride') { hit = { car: this.wrecks.under(struck.who), point: struck.point }; struck = null; }
      if (hit && !(struck && p.prev.distanceToSquared(struck.point) < p.prev.distanceToSquared(hit.point))) {
        struck = null;
        p.pos.copy(hit.point);
        dead = true; impact = true;
        if (p.splash) this.explode(p, enemies);
        else { fx.sparks(p.pos, p.glow, 12); this.wrecks.hit(hit.car, 1, p.dir); }
      }
      if (struck && city.people.fell(struck.who, p.prev)) {
        p.pos.copy(struck.point);
        dead = true; impact = true;
        fx.blood(struck.point, p.dir, Math.max(0, struck.who.atY));
        this.audio.from(struck.point, () => this.audio.hit());
        if (p.splash) this.explode(p, enemies);
        if (this.onCivilian) this.onCivilian(1, struck.point);
      }
      // a missile that reaches the spot under the crosshair goes off there
      if (!dead && p.aim && !(p.target && p.target.alive) && segPointDist(p.prev, p.pos, p.aim) < 1.5) {
        p.pos.copy(p.aim);
        dead = true; impact = true;
        this.explode(p, enemies);
      }
      // looked at half way too: a bolt covers more in a frame than the depth of a small house
      const end = dead ? null : city.pointInside(_half.lerpVectors(p.prev, p.pos, 0.5), true) ? _half : city.pointInside(p.pos, true) ? p.pos : null;
      if (end) {
        dead = true; impact = true;
        surfacePoint(city, p.prev, end, p.pos);
        if (p.splash) p.pos.addScaledVector(p.dir, -1.5); // out of the wall, where it can be seen
        if (p.splash) this.explode(p, enemies);
        else if (!(p.pos.y < -0.8 && city.splash(p.pos, 0.1))) fx.sparks(p.pos, p.glow, 6);
      }
      if (dead) {
        if (!impact && p.splash) this.explode(p, enemies);
        this.release(p.mesh);
        this.list.splice(i, 1);
      }
    }
  }

  /** Turns a missile toward the spot it was aimed at, or to where its target is about to be. */
  guide(p, dt) {
    p.age += dt;
    p.speed = Math.min(210, p.speed + 260 * dt);
    if (p.target && p.target.alive) {
      if (p.seen) p.targetVel.lerp(_w.subVectors(p.target.pos, p.seen).divideScalar(Math.max(dt, 1e-3)), Math.min(1, 8 * dt));
      else p.seen = new THREE.Vector3();
      p.seen.copy(p.target.pos);
      const lead = Math.min(2, p.pos.distanceTo(p.target.pos) / Math.max(p.speed, 150));
      (p.aim ||= new THREE.Vector3()).copy(p.target.pos).addScaledVector(p.targetVel, lead);
    }
    if (!p.aim) return;
    _v.subVectors(p.aim, p.pos);
    const d = _v.length();
    if (d < 1e-3) return;
    // turns harder as it gets going, and as it closes in, so it cannot circle its mark
    const turn = Math.max((3 + p.age * 30) * dt, (p.speed * dt * 2.5) / d);
    p.dir.lerp(_v.divideScalar(d), Math.min(1, turn)).normalize();
  }

  /** Flame at the nozzle and an unbroken smoke trail, however far it moved this frame. */
  exhaust(p) {
    const fx = this.fx, length = p.prev.distanceTo(p.pos), step = 0.5;
    p.trail += length;
    while (p.trail > step) {
      p.trail -= step;
      _w.lerpVectors(p.pos, p.prev, p.trail / length).addScaledVector(p.dir, -0.9);
      fx.smoke.puff(_w, rand(-0.5, 0.5), rand(-0.2, 0.9), rand(-0.5, 0.5), rand(0.6, 0.85), rand(0.8, 1.4), 0.3, rand(1.1, 1.7), 0.34);
    }
    // a short, solid tongue of flame behind the nozzle, redrawn every frame
    for (let i = 0; i < 9; i++) {
      _w.copy(p.pos).addScaledVector(p.dir, -0.7 - i * 0.24);
      _c.setRGB(5, 2.8 - i * 0.22, 1.1 - i * 0.1);
      fx.emit(_w.x, _w.y, _w.z, 0, 0, 0, _c, 0.05, 1.5 - i * 0.13, 0);
    }
  }

  explode(p, enemies) {
    this.fx.explosion(p.pos, 1.9);
    this.audio.from(p.pos, () => this.audio.boom(1.3), 90);
    this.city?.splash(p.pos, Math.min(1.1, p.splash / 13));
    if (this.onBlast) this.onBlast(p.pos, p.splash);
    if (p.owner === 'player') this.wrecks?.blast(p.pos, p.splash * 0.6, p.splash > 10 ? MISSILE_FORCE : MISSILE_FORCE * 0.45);
    if (p.owner === 'player' && this.city?.people) {
      const caught = this.city.people.blast(p.pos, 7);
      for (const { point } of caught.slice(0, 14)) this.fx.blood(point, _v.set(point.x - p.pos.x, 0, point.z - p.pos.z).normalize(), point.y - 1.1);
      if (caught.length && this.onCivilian) this.onCivilian(caught.length, p.pos);
    }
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
    this.boost = 1; // what Omega's overdrive does to every blow
    this.kit = new MachineKit();
  }

  clear() {
    for (const e of this.list) this.scene.remove(e.mesh);
    this.list.length = 0;
  }

  /** Mission targets still standing: VYUH units do not count toward a mission. */
  get aliveCount() { let n = 0; for (const e of this.list) if (e.alive && !e.shield) n++; return n; }

  add(e) {
    e.alive = true; e.hitT = 0; e.seed = Math.random() * 100;
    e.pos = e.mesh.position;
    e.vel = e.vel || new THREE.Vector3();
    this.scene.add(e.mesh);
    this.list.push(e);
    return e;
  }

  spawnDrone(pos, heavy = false, diff) {
    const parts = this.kit.drone(heavy);
    const s = heavy ? 1.7 : 1;
    parts.mesh.position.copy(pos);
    const hp = (heavy ? 110 : 34) * diff.hp;
    return this.add({
      type: heavy ? 'heavy' : 'drone', ...parts, radius: 2.3 * s, hp, maxHp: hp,
      speed: (heavy ? 34 : 48) * diff.speed, orbitA: Math.random() * Math.PI * 2, orbitSpd: rand(0.25, 0.6) * (Math.random() < 0.5 ? -1 : 1),
      orbitR: rand(45, 85), orbitH: rand(-10, 30), fireCd: rand(1.5, 3.5), dmg: heavy ? 9 : 6, score: heavy ? 300 : 100,
    });
  }

  spawnCarrier(pos, diff) {
    const parts = this.kit.carrier();
    parts.mesh.position.copy(pos);
    const hp = 900 * diff.hp;
    return this.add({ type: 'carrier', ...parts, radius: 17, hp, maxHp: hp, fireCd: 3, spawnCd: 6, orbitA: 0, center: pos.clone(), dmg: 7, score: 2500, boss: true });
  }

  spawnTurret(roof, diff) {
    const parts = this.kit.turret();
    const y = roof.stand ?? roof.y; // on top of the roof slab, not sunk into it
    parts.mesh.position.set(roof.x, y, roof.z);
    const hp = 70 * diff.hp;
    const e = this.add({ type: 'turret', ...parts, radius: 3.4, hp, maxHp: hp, fireCd: rand(1, 3), burst: 0, dmg: 7, score: 250, target: true });
    e.aimPos = new THREE.Vector3(roof.x, y + 3, roof.z);
    return e;
  }

  spawnCrawler(city, diff) {
    const parts = this.kit.crawler(), g = parts.mesh;
    // crawlers stay in the central blocks, within reach of the mission
    const reach = Math.floor(CORE / PITCH);
    const k = N / 2 - reach + Math.floor(Math.random() * (reach * 2 + 1));
    const line = -HALF + k * PITCH;
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const s = -HALF + PITCH * (N / 2 - reach + Math.floor(Math.random() * reach * 2)) + PITCH / 2;
    if (axis === 'x') g.position.set(s, 0, line); else g.position.set(line || PITCH, 0, s); // the metro's pillars stand down the street at x = 0
    const hp = 90 * diff.hp;
    return this.add({
      type: 'crawler', ...parts, radius: 4, hp, maxHp: hp, fireCd: rand(2, 4), dmg: 10, score: 250, target: true,
      axis, dir: Math.random() < 0.5 ? 1 : -1, moveSpeed: 9 * diff.speed, lastCell: null,
    });
  }

  spawnTruck(city, diff, spot) {
    const parts = this.kit.truck();
    parts.mesh.position.set(spot.x, deckAt(spot.x, spot.z), spot.z);
    const hp = 130 * diff.hp;
    return this.add({ type: 'truck', ...parts, radius: 3.2, hp, maxHp: hp, fireCd: rand(1.5, 3), dmg: 7, score: 200, axis: spot.axis, dir: spot.dir, moveSpeed: 17 * diff.speed, junction: null });
  }

  /** Keeps to the street grid, turning toward the suit at each junction, and pulls up in range. */
  drive(e, dt, P, city) {
    const along = e.axis === 'x' ? 'x' : 'z', across = along === 'x' ? 'z' : 'x';
    const line = -HALF + Math.round((e.pos[across] + HALF) / PITCH) * PITCH;
    if (Math.hypot(P.x - e.pos.x, P.z - e.pos.z) > 32) {
      const from = e.pos[along], to = from + e.dir * e.moveSpeed * dt;
      const k0 = Math.floor((from + HALF) / PITCH), k1 = Math.floor((to + HALF) / PITCH);
      e.pos[along] = to;
      const junction = -HALF + Math.max(k0, k1) * PITCH;
      const here = `${along}${junction}:${line}`;
      if (k0 !== k1 && here !== e.junction) {
        const ahead = P[along] - junction, side = P[across] - e.pos[across];
        if (Math.abs(side) > Math.abs(ahead) && Math.abs(side) > PITCH / 2) {
          e.pos[along] = junction;
          e.junction = `${across}${line}:${junction}`;
          e.axis = across;
          e.dir = Math.sign(side);
        } else {
          e.junction = here;
          e.dir = Math.sign(ahead) || e.dir;
        }
      }
      if (e.axis === along) { // into the left lane by the time the planted strip begins
        const step = e.moveSpeed * dt * 0.45;
        e.pos[across] += Math.max(-step, Math.min(step, line + laneOf(e.axis, e.dir) - e.pos[across]));
      }
      // never into the water
      if (city.waterAt(e.pos.x, e.pos.z, deckAt(e.pos.x, e.pos.z))) { e.pos[along] = from; e.dir = -e.dir; }
    }
    const alongX = e.axis === 'x';
    e.pos.y = deckAt(e.pos.x, e.pos.z);
    e.mesh.rotation.order = 'YXZ';
    e.mesh.rotation.y = alongX ? (e.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (e.dir > 0 ? 0 : Math.PI);
    e.mesh.rotation.x = alongX ? -Math.atan((deckAt(e.pos.x + e.dir * 2, e.pos.z) - deckAt(e.pos.x - e.dir * 2, e.pos.z)) / 4) : 0;
    e.turret.rotation.y = Math.atan2(P.x - e.pos.x, P.z - e.pos.z) - e.mesh.rotation.y;
  }

  damage(e, amount, at) {
    if (!e.alive) return;
    e.hp -= amount * this.boost * (e.frozen > 0 ? 1.5 : 1);
    e.hitT = 0.12;
    this.audio.from(e.pos, () => this.audio.hit(), 120); // so that a hit far off still answers
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    e.alive = false;
    const scale = e.type === 'carrier' ? 3 : e.type === 'heavy' ? 1.5 : e.type === 'drone' ? 0.9 : 1.2;
    this.fx.explosion(e.pos, scale);
    this.audio.from(e.pos, () => this.audio.boom(scale), 90);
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
      if (e.frozen > 0) { e.frozen -= dt; continue; } // in ice: see powers.js
      const dist = e.pos.distanceTo(P);
      const goal = e.quarry || (player.hidden && player.lastSeen) || P; // what it heads for: the suit, or where it was last seen
      if (e.type === 'drone' || e.type === 'heavy') {
        e.orbitA += dt * e.orbitSpd;
        _v.set(goal.x + Math.cos(e.orbitA) * e.orbitR, goal.y + e.orbitH + Math.sin(time * 0.7 + e.seed) * 8, goal.z + Math.sin(e.orbitA) * e.orbitR);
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
        e.mesh.lookAt(goal);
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
          if (e.burstT <= 0) { e.burstT = 0.16; e.burst--; e.recoil = 1; this.fireAt(e, player, proj, 1, 150, diff, e.aimPos); }
        }
      } else if (e.type === 'truck') {
        this.drive(e, dt, goal, city);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          e.fireCd = rand(1.4, 2.4) / diff.rate;
          _w.copy(e.pos); _w.y += 3.6;
          if (dist < 200 && city.lineClear(_w, P, 8)) this.fireAt(e, player, proj, 2, 130, diff, _w);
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
          if ((Math.random() < 0.35 || edge) && !(e.axis === 'x' && cross === 0)) { // no turning in among the metro's pillars
            const other = e.axis === 'x' ? e.pos.z : e.pos.x;
            if (e.axis === 'x') { e.pos.x = cross; e.axis = 'z'; } else { e.pos.z = cross; e.axis = 'x'; }
            const lineOther = other;
            e.dir = Math.abs(lineOther) > CORE ? -Math.sign(lineOther) : (Math.random() < 0.5 ? 1 : -1);
            if (edge && e.axis === (e.axis)) { /* turned */ }
          }
        }
        e.mesh.rotation.y = e.axis === 'z' ? (e.dir > 0 ? 0 : Math.PI) : (e.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        // climb the arched bridges
        e.pos.y = deckAt(e.pos.x, e.pos.z);
        e.mesh.rotation.order = 'YXZ';
        e.mesh.rotation.x = e.axis === 'x' ? -Math.atan((deckAt(e.pos.x + e.dir * 2, e.pos.z) - deckAt(e.pos.x - e.dir * 2, e.pos.z)) / 4) : 0;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && player.alive) {
          e.fireCd = rand(2.2, 3.4) / diff.rate;
          _w.copy(e.pos); _w.y += 3.5;
          if (dist < 220 && city.lineClear(_w, P, 10)) this.fireAt(e, player, proj, 1, 110, diff, _w);
        }
      }
      animate(e, dt, P);
    }
  }

  fireAt(e, player, proj, count, speed, diff, origin = null) {
    if (player.netted && e.shield) return; // they want him alive
    if (player.hidden) return;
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
    this.audio.from(o, () => this.audio.enemyZap(), 55);
  }
}
