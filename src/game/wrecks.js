import * as THREE from 'three';
import { clamp, rand } from '../core/util.js';
import { deckAt } from '../world/city.js';
import { carKit } from '../world/vehicles.js';
import { ROWS, SCOOTER_KIND } from '../world/driven.js';
import { SCOOTER, MOTORBIKE, wreckKit, wreckMaterial, scraps, scorchTexture } from '../world/wreckage.js';

// Everything on the road can be shot: moving cars, cabs and buses, cars at the kerb, and delivery
// scooters. Enough harm and one goes up: thrown into the air, it comes down as a burning wreck that
// blocks its lane, burns out, and is cleared away once nobody is looking. Those he has driven, and the
// one he is in, are 'own': see garage.js.

// Harm is counted in palm bolts. A missile does up to 4.5, so one is enough for a car and two for a bus.
export const TOUGH = 3, SCOOTER_TOUGH = 1;
const BUS_TOUGH = 8;
export const MISSILE_FORCE = 4.5;
const MAX = 12;       // wrecks at once
const GAP = 0.09;     // seconds between two blasts, so that a street full of them never goes in one frame
const BURN = 20;      // seconds alight
const LINGER = 42;    // and gone by then, even if you stand and watch
const G = 20;
const SHEETS = 90, WHEELS = 16;

const UP = new THREE.Vector3(0, 1, 0), ALONG = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4();
const _c = new THREE.Color();
const ONE = new THREE.Vector3(1, 1, 1);
const NONE = [];
export const yawOf = (c) => (c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2));

/** One vehicle still in one piece, whichever list it is kept in. Also what a missile can be sent after. */
class Vehicle {
  constructor(kind, ref) { this.kind = kind; this.ref = ref; this.at = new THREE.Vector3(); }
  get alive() { const r = this.ref; return !(r.doomed || r.hidden || r.gone || r.down); }
  get type() { return this.kind === 'rider' ? SCOOTER : this.ref.type; }
  get tough() { return this.type >= SCOOTER ? SCOOTER_TOUGH : this.ref.type === carKit().civil ? BUS_TOUGH : TOUGH; }
  get yaw() { return this.kind === 'rider' ? yawOf(this.ref) : this.ref.yaw; }
  /** On the road, under its middle. */
  get foot() { const r = this.ref; return this.at.set(r.x, this.kind === 'rider' ? r.floor || 0 : r.y, r.z); }
  get pos() { const at = this.foot; at.y += this.kind === 'rider' ? 0.9 : this.ref.h * 0.5; return at; }
  /** Metres a second along x and z. */
  velocity(out) {
    const r = this.ref;
    if (this.kind === 'own') return out.set(r.vx, 0, r.vz);
    const v = this.kind === 'traffic' ? r.v : this.kind === 'rider' ? r.speed : 0;
    return out.set(r.axis === 'x' ? v * r.dir : 0, 0, r.axis === 'z' ? v * r.dir : 0);
  }
}

export class Wrecks {
  constructor(game) {
    this.game = game;
    const { city, scene } = game;
    this.kit = wreckKit(city.people.life.scooter);
    this.group = new THREE.Group();
    scene.add(this.group);
    const mark = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blot = scorchTexture();
    this.slots = Array.from({ length: MAX }, () => {
      const { material, shadow, u } = wreckMaterial();
      const mesh = new THREE.Mesh(this.kit.near[0], material);
      mesh.customDepthMaterial = shadow;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      const scorch = new THREE.Mesh(mark, new THREE.MeshBasicMaterial({ color: 0x040404, alphaMap: blot, map: blot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
      scorch.visible = false;
      this.group.add(mesh, scorch);
      return { state: 'off', mesh, scorch, u, pos: new THREE.Vector3(), vel: new THREE.Vector3(), turn: new THREE.Quaternion(), solid: { x: 0, z: 0, yaw: 0, hw: 1, hl: 2, y0: 0, y1: 1 }, block: { x: 0, z: 0, hx: 1, hz: 1 } };
    });

    // loose pieces: sheets of bodywork and the odd wheel
    const { sheet, wheel } = scraps();
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.45, side: THREE.DoubleSide });
    this.bits = [[sheet, SHEETS], [wheel, WHEELS]].map(([geometry, n]) => {
      const mesh = new THREE.InstancedMesh(geometry, metal, n);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.count = 0;
      mesh.setColorAt(0, _c.set(0xffffff));
      this.group.add(mesh);
      return { mesh, next: 0, list: Array.from({ length: n }, () => ({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), turn: new THREE.Quaternion(), axis: new THREE.Vector3(), color: new THREE.Color(), size: new THREE.Vector3() })) };
    });

    this.waiting = []; // about to go up
    this.away = [];    // taken off the street, to be put back out of sight
    this.hurt = new Set();
    this.smoking = [];
    this.clock = this.nextBlast = 0;
    city.solids.movers.push((p) => this.solidsNear(p));
  }

  reset() {
    for (const s of this.slots) this.free(s);
    for (const { mesh, list } of this.bits) { mesh.count = 0; for (const b of list) b.life = 0; }
    for (const { kind, ref } of this.away) if (kind !== 'rider') this.game.city.clearCar(kind, ref, false);
    for (const ref of this.hurt) ref.harm = 0, ref.doomed = false;
    this.away.length = this.waiting.length = this.smoking.length = 0;
    this.hurt.clear();
    this.unblock();
  }

  free(s) {
    s.state = 'off';
    s.mesh.visible = s.scorch.visible = false;
    s.mesh.frustumCulled = true;
  }

  // ------------------------------------------------------------
  // Being hit
  // ------------------------------------------------------------
  /**
   * The first vehicle or wreck the line from a to b passes through: { car, point }, `car` being
   * null for a wreck; or null. `grow` fattens the living ones, for aiming. `past` is one of his own
   * to look past; what starts at the one he is in, as his own shots do, never strikes it either.
   */
  strike(a, b, grow = 0.12, past = null) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, reach = Math.hypot(dx, dz) / 2 + 6;
    let kind = null, found = null, best = 1.0001;
    /** Where along the line it enters this box, if that is sooner than anything so far. */
    const test = (x, y0, z, yaw, hw, hl, y1, fat) => {
      if (Math.abs(x - mx) > reach || Math.abs(z - mz) > reach) return false;
      const c = Math.cos(yaw), s = Math.sin(yaw), ox = a.x - x, oz = a.z - z;
      let t0 = 0, t1 = best;
      const clip = (o, d, lo, hi) => {
        if (Math.abs(d) < 1e-7) return o >= lo && o <= hi;
        let p = (lo - o) / d, q = (hi - o) / d;
        if (p > q) [p, q] = [q, p];
        t0 = Math.max(t0, p); t1 = Math.min(t1, q);
        return t0 < t1;
      };
      if (!clip(ox * c - oz * s, dx * c - dz * s, -hw - fat, hw + fat) || !clip(ox * s + oz * c, dx * s + dz * c, -hl - fat, hl + fat)) return false;
      if (!clip(a.y, dy, y0, y1 + fat)) return false;
      best = t0;
      return true;
    };
    const { traffic, parked, outskirts, people } = this.game.city, garage = this.game.garage, inside = garage?.driven;
    if (inside && Math.hypot(a.x - inside.x, a.z - inside.z) < inside.hl + 2 && Math.abs(a.y - inside.y) < inside.h + 2) past = inside;
    for (const [name, list] of [['traffic', traffic.shown], ['parked', parked.shown], ['outer', outskirts.parked], ['own', garage?.targets || NONE]]) {
      for (const c of list) if (c !== past && !c.doomed && !c.gone && !c.hidden && test(c.x, c.y + 0.15, c.z, c.yaw, c.hw, c.hl, c.y + c.h, grow)) { kind = name; found = c; }
    }
    for (const r of people.life.riders) if (!r.doomed && !r.down && !r.idle && test(r.x, (r.floor || 0) + 0.1, r.z, yawOf(r), 0.42, 1.05, (r.floor || 0) + 1.8, grow)) { kind = 'rider'; found = r; }
    for (const s of this.slots) {
      if (s.state === 'rest' ? test(s.solid.x, s.solid.y0, s.solid.z, s.solid.yaw, s.solid.hw, s.solid.hl, s.solid.y1, 0) : s.state === 'air' && test(s.pos.x, s.pos.y - 0.7, s.pos.z, 0, 1.1, 1.1, s.pos.y + 0.7, 0)) kind = found = null;
    }
    if (best > 1) return null;
    return { car: found && new Vehicle(kind, found), point: new THREE.Vector3(a.x + dx * best, a.y + dy * best, a.z + dz * best) };
  }

  /** `force` palm bolts' worth of harm to one vehicle, going along `dir`. */
  hit(car, force, dir) {
    if (!car?.alive) return;
    const { ref } = car, G0 = this.game;
    if (ref.onHarm) { ref.onHarm(force, dir); return; } // the one he is in: the driving sees to it
    const before = ref.harm || 0;
    ref.harm = before + force;
    this.hurt.add(ref);
    if (ref.harm >= car.tough) {
      this.doom(car, dir);
      return;
    }
    G0.audio.hit();
    G0.hud?.hitMarker(false);
    this.smoulders(car);
  }

  /** It goes up as soon as its turn comes, thrown along `dir`. */
  doom(car, dir) {
    car.ref.doomed = true;
    const flat = _a.set(dir?.x || 0, 0, dir?.z || 0), l = flat.length();
    this.nextBlast = Math.max(this.nextBlast, this.clock);
    this.waiting.push({ car, at: this.nextBlast, x: l ? flat.x / l : rand(-0.7, 0.7), z: l ? flat.z / l : rand(-0.7, 0.7) });
    this.nextBlast += GAP;
  }

  /** Past halfway it smokes, which says it will not take much more. */
  smoulders(car) {
    if (car.ref.harm / car.tough > 0.3 && !this.smoking.some((s) => s.car.ref === car.ref)) this.smoking.push({ car, t: 0, acc: 0 });
  }

  /** The same for one of his own, which brings its harm with it. */
  smoke(item) { this.smoulders(this.own(item)); }

  /** Harm to everything on wheels within `radius` metres of a blast, falling off with distance. */
  blast(at, radius, force) {
    const { traffic, parked, outskirts, people } = this.game.city;
    const reach = radius + 5.5;
    const consider = (kind, c, y, h, hw, hl) => {
      const dx = at.x - c.x, dz = at.z - c.z;
      if (c.doomed || c.gone || c.hidden || c.down || c.idle || Math.abs(dx) > reach || Math.abs(dz) > reach) return;
      const yaw = kind === 'rider' ? yawOf(c) : c.yaw, cos = Math.cos(yaw), sin = Math.sin(yaw);
      // from the side that faces the blast, not from the middle, or a bus would shrug off a near miss
      const d = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - hw), Math.max(0, Math.abs(dx * sin + dz * cos) - hl), Math.max(0, at.y - y - h, y - at.y));
      if (d < radius) this.hit(new Vehicle(kind, c), force * (1 - d / radius), _b.set(-dx, 0, -dz));
    };
    for (const c of traffic.shown) consider('traffic', c, c.y, c.h, c.hw, c.hl);
    for (const c of parked.shown) consider('parked', c, 0, c.h, c.hw, c.hl);
    for (const c of outskirts.parked) consider('outer', c, 0, c.h, c.hw, c.hl);
    for (const c of this.game.garage?.targets || NONE) consider('own', c, c.y, c.h, c.hw, c.hl);
    for (const r of people.life.riders) consider('rider', r, r.floor || 0, 1.6, 0.4, 1);
  }

  /** The scooter under a rider who has been hit. */
  under(rider) { return new Vehicle('rider', rider); }

  /** One of garage.targets, to hit or to blow up. */
  own(item) { return new Vehicle('own', item); }

  // ------------------------------------------------------------
  // Going up
  // ------------------------------------------------------------
  blow({ car, x, z }) {
    const { kind, ref } = car, { city, shield, abilities, audio, player: P, hud } = this.game;
    const foot = car.foot.clone(), own = car.velocity(new THREE.Vector3());
    if (kind === 'rider') {
      if (ref.down) return;
      city.people.fell(ref, _b.set(foot.x - x * 3, 0, foot.z - z * 3));
      ref.down.bare = true;
      this.game.fx.blood(_b.set(ref.x, foot.y + 1.1, ref.z), _p.set(x, 0, z), foot.y);
      shield.offence(1, 'people');
      ref.doomed = false; // up and riding again in a while, on another
      ref.harm = 0;
    } else if (kind !== 'own') {
      city.clearCar(kind, ref, true);
      this.away.push({ kind, ref, t: 0 });
    }
    const row = kind === 'own' || kind === 'rider' ? null : ROWS[car.type];
    if (row) { // each of them by itself, as many as there is room for
      const type = row.kind === SCOOTER_KIND ? SCOOTER : MOTORBIKE, sin = Math.sin(ref.yaw), cos = Math.cos(ref.yaw);
      const room = Math.max(1, this.slots.filter((s) => s.state === 'off').length);
      for (const [at, yaw, hex] of row.list.slice(0, room)) {
        this.launch({ x: foot.x + sin * at, y: foot.y, z: foot.z + cos * at, yaw: ref.yaw + yaw, type, color: hex === null ? ref.color : _c.set(hex) }, x * rand(2, 4.5) + sin * at, z * rand(2, 4.5) + cos * at);
      }
    } else this.launch({ x: foot.x, y: foot.y, z: foot.z, yaw: car.yaw, type: car.type, color: kind === 'rider' ? ref.paint : ref.color, lift: ref.lift }, x * rand(2, 4.5) + own.x * 0.45, z * rand(2, 4.5) + own.z * 0.45);

    const bus = car.type === carKit().civil, at = foot.setY(foot.y + 0.8);
    audio.from(at, () => audio.boom(bus ? 1.8 : kind === 'rider' ? 0.9 : 1.5), 90);
    const near = 1 - at.distanceTo(P.pos) / 75;
    if (near > 0) P.shake = Math.max(P.shake, near * (bus ? 1.6 : 1.2));
    hud?.hitMarker(true);
    shield.offence(bus ? 2 : 1, 'vehicles');
    abilities.bystanders(at, kind === 'rider' ? 3.5 : 6.5);
    abilities.hurtEnemies(at, 8, P.stats.missileDamage);
    this.blast(at, bus ? 6.5 : 4.5, 1); // the ones beside it are hurt, and a third bolt then finishes them
    if (kind === 'own') this.game.garage?.lost(ref);
  }

  /** A slot for a new wreck: a free one, or else the one that has lain there longest. */
  slot() {
    return this.slots.find((s) => s.state === 'off') || this.slots.reduce((a, b) => (b.t > a.t ? b : a));
  }

  /**
   * Throws a vehicle into the air from where it stands, on fire, at vx and vz metres a second.
   * `lift` says how hard, in metres a second upwards: under 5 it only hops, and does not turn over.
   */
  launch({ x, y, z, yaw, type, color, scale = 1, lift }, vx = 0, vz = 0) {
    const fx = this.game.fx, s = this.slot(), size = this.kit.size[type], low = this.game.settings.quality === 'low';
    this.free(s);
    const { hw, hl, h } = size, big = type === carKit().civil, small = type >= SCOOTER;
    Object.assign(s, { state: 'air', t: 0, fire: 0, smoke: 0, type, scale, yaw, big, small, hw: hw * scale, hl: hl * scale, h: h * scale, mid: h * scale * (big ? 0.42 : 0.5), hop: 0, landed: false, thud: false, faded: 0 });
    s.pos.set(x, y + s.mid, z);
    s.vel.set(vx, 0, vz);
    s.lift = lift ?? (big ? rand(5.2, 6.4) : small ? rand(8, 10.5) : rand(9, 12));
    // how it comes down: on its wheels, its roof or its side, and which way it tumbles to get there
    const roll = Math.random(), hand = Math.random() < 0.5 ? 1 : -1;
    const [turn, way] = lift < 5 ? (small ? [Math.PI / 2, 'side'] : [0.0001, 'wheels']) : big ? (roll < 0.55 ? [Math.PI / 2, 'side'] : [0.0001, 'wheels'])
      : small ? [Math.PI * 2.5, 'side']
      : roll < 0.42 ? [Math.PI * 2, 'wheels'] : roll < 0.8 ? [Math.PI, 'roof'] : [Math.PI * 1.5, 'side'];
    s.spin = turn * hand;
    s.axis = way !== 'side' && !big && Math.random() < 0.4 ? ACROSS : ALONG; // end over end, or about its length
    s.rest = way === 'side' ? s.hw * 0.86 : way === 'roof' ? s.h * 0.86 - s.mid : s.mid - (small ? 0 : 0.1 * scale);
    s.way = way;
    s.twist = rand(-0.9, 0.9) * (big ? 0.15 : 1); // turned a little on the road as well
    s.lean = way === 'wheels' && !small ? [-0.035, 0.05] : [rand(-0.05, 0.05), rand(-0.04, 0.04)]; // down on the corner with no wheel
    s.time = (s.lift + Math.sqrt(s.lift ** 2 + 2 * G * Math.max(0, s.mid - s.rest))) / G;
    s.u.uSeed.value = Math.random();
    s.u.uTall.value = h;
    s.u.uDent.value = 0.45;
    s.u.uChar.value = 0.35;
    s.u.uHeat.value = 1;
    s.u.uGone.value = 0;
    if (color) s.u.uPaint.value.copy(color); else s.u.uPaint.value.set(0xffffff);
    s.mesh.visible = true;
    s.scorch.visible = true;
    s.scorch.scale.set((s.way === 'side' ? s.h * 1.1 : s.hw * 2) + 2.2, 1, s.hl * 2 + 2.2);
    this.place(s, 0);

    fx.fireball(_a.set(x, y + 0.7, z), big ? 1.5 : small ? 0.55 : 1, low ? 0.55 : 1);
    this.scatter(s, y, vx, vz, low);
    return s;
  }

  /** Sheets of its bodywork and a wheel, thrown clear. */
  scatter(s, ground, vx, vz, low) {
    const [sheets, wheels] = this.bits;
    const fling = (bits, count, size, colour) => {
      for (let i = 0; i < count; i++) {
        const b = bits.list[bits.next]; bits.next = (bits.next + 1) % bits.list.length;
        const a = rand(0, 6.283), v = rand(3, 12);
        b.life = rand(7, 11); b.ground = ground; b.still = false;
        b.pos.set(s.pos.x + Math.cos(a) * s.hw, s.pos.y + rand(0, 0.6), s.pos.z + Math.sin(a) * s.hw);
        b.vel.set(Math.cos(a) * v + vx * 0.5, rand(5, 15), Math.sin(a) * v + vz * 0.5);
        b.axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
        b.turn.setFromAxisAngle(b.axis, rand(0, 6));
        b.rate = rand(5, 16);
        size(b.size);
        colour(b.color);
      }
    };
    const paint = s.u.uPaint.value;
    fling(sheets, (s.small ? 5 : s.big ? 18 : 11) * (low ? 0.5 : 1), (v) => { const k = Math.random() < 0.3 ? rand(0.8, 1.35) : rand(0.18, 0.6); v.set(k, k * rand(0.6, 1.1), k); if (s.small) v.multiplyScalar(0.5); },
      (c) => (Math.random() < 0.45 ? c.copy(paint).multiplyScalar(0.6) : c.setScalar(rand(0.01, 0.09))));
    fling(wheels, 1, (v) => v.setScalar(s.small ? 0.62 : s.big ? 1.25 : 1), (c) => c.set(0xffffff));
  }

  // ------------------------------------------------------------
  // Each frame
  // ------------------------------------------------------------
  update(dt) {
    this.clock += dt;
    while (this.waiting.length && this.waiting[0].at <= this.clock) this.blow(this.waiting.shift());
    this.smoulder(dt);
    let best = null, near = 90;
    const cam = this.game.camera.position;
    for (const s of this.slots) {
      if (s.state === 'off') continue;
      this.step(s, dt);
      if (s.state === 'off') continue;
      const d = s.pos.distanceTo(cam);
      s.mesh.geometry = this.kit[d < 75 ? 'near' : 'far'][s.type];
      this.burn(s, dt, d);
      if (s.t < BURN && d < near) { near = d; best = s; }
    }
    // the light of the nearest fire, flickering on whatever stands round it
    if (best) this.game.fx.glowAt(_a.copy(best.pos).setY(best.pos.y + 2.4), this.strength(best) * (0.8 + Math.sin(this.clock * 23) * 0.13 + Math.sin(this.clock * 37) * 0.1 + rand(-0.08, 0.08)));
    this.tumble(dt);
    this.putBack(dt);
  }

  /** 1 while it blazes, down to 0 as it burns out. */
  strength(s) { return clamp((BURN - s.t) / 7, 0, 1) * (s.small ? 0.5 : 1); }

  step(s, dt) {
    const { city, camera, fx, audio } = this.game;
    s.t += dt;
    const { u } = s;
    u.uChar.value = Math.min(1, 0.35 + s.t * 0.3);
    u.uHeat.value = clamp((BURN + 3 - s.t) / 12, 0, 1) * (0.75 + 0.25 * Math.sin(this.clock * 7 + u.uSeed.value * 40));
    s.scorch.material.opacity = Math.min(1, s.t * 3) * 0.95 * (1 - s.faded);

    if (s.state === 'air' || s.hop > 0) {
      // sliding on over the road, unless something solid is in the way
      const k = s.state === 'air' ? 1 : 0.45;
      _p.set(s.pos.x + s.vel.x * dt * k, 0, s.pos.z + s.vel.z * dt * k);
      const ground = deckAt(_p.x, _p.z), reach = Math.sign(s.vel.x) * 0.9, over = Math.sign(s.vel.z) * 0.9;
      if (city.pointInside(_b.set(_p.x + reach, ground + 0.5, _p.z + over)) || city.waterAt(_p.x, _p.z, ground)) s.vel.set(0, 0, 0);
      else { s.pos.x = _p.x; s.pos.z = _p.z; }
    }
    if (s.state === 'air') {
      this.place(s, Math.min(1, s.t / s.time));
      if (s.t >= s.time) {
        s.state = 'rest';
        s.hop = s.hopFor = s.big ? 0.22 : 0.42;
        u.uDent.value = 1;
        this.settle(s);
        audio.from(s.pos, () => audio.crash());
        fx.sparks(_a.copy(s.pos).setY(s.floor + 0.3), _c.setRGB(4, 2.4, 0.9), 26);
        for (let i = 0; i < 14; i++) { // dust and flame squeezed out from under it
          const a = (i / 14) * 6.283, v = rand(4, 9);
          fx.smoke.puff(_a.set(s.pos.x, s.floor + 0.3, s.pos.z), Math.cos(a) * v, rand(0.4, 2.4), Math.sin(a) * v, i % 3 ? 0.22 : 0.03, rand(0.6, 1.2), 0.6, rand(2, 3.4), 0.5, 0.8, i % 3 ? 0 : 0.9, 1.8);
        }
        const near = 1 - s.pos.distanceTo(this.game.player.pos) / 40;
        if (near > 0) this.game.player.shake = Math.max(this.game.player.shake, near * 0.7);
      }
    } else {
      if (s.hop > 0) { s.hop -= dt; this.place(s, 1); if (s.hop <= 0) this.settle(s); }
      else if (s.t < s.time + 2) this.place(s, 1); // still rocking
      // cleared away when it has burnt out and nobody is looking, or in the end whoever is
      const d = s.pos.distanceTo(camera.position);
      const seen = d < 170 && _a.subVectors(s.pos, camera.position).dot(camera.getWorldDirection(_b)) > d * 0.35;
      if (!s.faded && (s.t > LINGER || (s.t > BURN + 2 && !seen))) {
        if (!seen) { this.free(s); this.unblock(); return; }
        s.faded = 0.001;
        for (let i = 0; i < 10; i++) fx.smoke.puff(_a.set(s.pos.x + rand(-1, 1), s.floor + 0.5, s.pos.z + rand(-1, 1)), rand(-2, 2), rand(1, 3), rand(-2, 2), 0.14, rand(1.2, 2), 1, rand(3, 4.5), 0.5);
      }
      if (s.faded) {
        s.faded = Math.min(1, s.faded + dt / 1.4);
        u.uGone.value = s.faded;
        if (s.faded >= 1) { this.free(s); this.unblock(); }
      }
    }
  }

  /** Its matrix, `k` of the way through the throw (1 once down). */
  place(s, k) {
    const ground = deckAt(s.pos.x, s.pos.z);
    s.floor = ground;
    const t = k * s.time;
    let y = k < 1 ? s.mid + s.lift * t - (G * t * t) / 2 : s.rest;
    let rock = 0;
    if (k >= 1) {
      const after = s.t - s.time, h = s.hop > 0 ? 1 - s.hop / s.hopFor : 1;
      y += (s.big ? 0.12 : 0.34) * 4 * h * (1 - h);
      rock = Math.exp(-after * 4) * Math.sin(after * 15) * (s.big ? 0.05 : 0.13);
    }
    s.pos.y = ground + Math.max(y, s.rest * 0.6);
    // its shadow while it is up, and the burnt road under it afterwards
    s.scorch.position.set(s.pos.x, ground + 0.05, s.pos.z);
    s.scorch.rotation.y = s.yaw + s.twist * k;
    // lying on whatever slope the road has here
    const e = k * k * (3 - 2 * k), slope = (deckAt(s.pos.x + 1, s.pos.z) - deckAt(s.pos.x - 1, s.pos.z)) / 2;
    s.turn.setFromUnitVectors(UP, _a.set(-slope * e, 1, 0).normalize());
    s.turn.multiply(_q.setFromAxisAngle(UP, s.yaw + s.twist * e));
    s.turn.multiply(_q.setFromAxisAngle(ACROSS, s.lean[0] * e + rock * 0.5)).multiply(_q.setFromAxisAngle(ALONG, s.lean[1] * e + rock));
    s.turn.multiply(_q.setFromAxisAngle(s.axis, s.spin * k));
    s.mesh.matrix.compose(s.pos, s.turn, _s.setScalar(s.scale)).multiply(_m.makeTranslation(0, -s.mid / s.scale, 0));
    s.mesh.matrixWorldNeedsUpdate = true;
  }

  /** Down for good: something to walk into, and for the traffic to pull up behind. */
  settle(s) {
    const side = s.way === 'side', yaw = s.yaw + s.twist, hw = side ? s.h / 2 : s.hw;
    Object.assign(s.solid, { x: s.pos.x, z: s.pos.z, yaw, hw, hl: s.hl, y0: s.floor, y1: s.floor + (side ? s.hw * 2 : s.h * 0.85) });
    const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw));
    Object.assign(s.block, { x: s.pos.x, z: s.pos.z, hx: hw * c + s.hl * n, hz: hw * n + s.hl * c });
    this.unblock();
  }

  /** Tells the traffic which wrecks are lying about now. */
  unblock() { this.game.city.traffic.blocks = this.slots.filter((s) => s.state === 'rest').map((s) => s.block); }

  solidsNear(p) {
    return this.slots.filter((s) => s.state === 'rest' && Math.abs(s.pos.x - p.x) < 9 && Math.abs(s.pos.z - p.z) < 9).map((s) => s.solid);
  }

  /** Flames out of its windows and bonnet, and a column of black smoke. */
  burn(s, dt, d) {
    const fx = this.game.fx, power = this.strength(s), air = s.state === 'air';
    const share = clamp(1.25 - d / 260, 0, 1) * (this.game.settings.quality === 'low' ? 0.55 : 1);
    if (!share) return;
    const size = s.small ? 0.5 : s.big ? 1.5 : 1;
    const spot = (up) => _a.set(rand(-0.75, 0.75) * s.hw, up, (Math.random() < 0.55 ? rand(0.2, 0.8) : rand(-0.7, 0.2)) * s.hl);
    s.fire += dt * power * share * (air ? 95 : 62) * (s.big ? 1.6 : 1);
    while (s.fire > 1) {
      s.fire--;
      // from inside the body, whichever way up that has ended
      const at = spot(rand(-0.15, 0.35) * s.h).applyQuaternion(s.turn).add(s.pos);
      const tongue = rand(0.9, 1.5) * size * (0.5 + 0.5 * power);
      fx.smoke.puff(at, rand(-0.5, 0.5), rand(1.5, 3.4), rand(-0.5, 0.5), rand(0.015, 0.035), rand(0.45, 0.95), tongue * 1.2, tongue * 0.55, 0.9, 5.5, rand(0.6, 1), 0.95);
    }
    const reek = s.t < BURN ? 0.35 + 0.65 * power : clamp(1 - (s.t - BURN) / 12, 0, 1) * 0.3;
    s.smoke += dt * share * reek * (air ? 34 : 17);
    while (s.smoke > 1) {
      s.smoke--;
      const at = spot(0.4 * s.h).applyQuaternion(s.turn).add(s.pos);
      at.y += 0.5 * size;
      fx.smoke.puff(at, rand(-0.4, 0.9), rand(2, 4), rand(-0.4, 0.9), rand(0.02, 0.06), rand(2.8, 4.8), rand(0.9, 1.4) * size, rand(3.2, 5.6) * size, 0.55 * (0.4 + 0.6 * reek), 1.6, s.t < BURN * 0.7 ? 0.42 : 0, 6);
    }
    if (power > 0.3 && Math.random() < dt * 14 * share) {
      _c.setRGB(2.4, 0.7, 0.06);
      fx.emit(s.pos.x + rand(-1, 1) * size, s.pos.y + 0.6, s.pos.z + rand(-1, 1) * size, rand(-1.5, 1.5), rand(3, 6), rand(-1.5, 1.5), _c, rand(0.7, 1.6), 0.09, 0.7, -1);
    }
  }

  /** Those hurt but not yet done for trail smoke from under the bonnet. */
  smoulder(dt) {
    const fx = this.game.fx;
    for (let i = this.smoking.length - 1; i >= 0; i--) {
      const s = this.smoking[i], { car } = s;
      s.t += dt;
      if (!car.alive || s.t > 25) { this.smoking.splice(i, 1); continue; }
      const { ref } = car, worn = ref.harm / car.tough;
      s.acc += dt * (6 + 12 * worn);
      while (s.acc > 1) {
        s.acc--;
        const f = (ref.hl || 1) * 0.75, yaw = car.yaw, at = car.foot;
        _a.set(at.x + Math.sin(yaw) * f + rand(-0.3, 0.3), at.y + (ref.h || 1) * 0.6, at.z + Math.cos(yaw) * f + rand(-0.3, 0.3));
        fx.smoke.puff(_a, rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), worn > 0.6 ? 0.06 : 0.4, rand(1, 1.8), 0.35, rand(1.2, 2), 0.4, 1, worn > 0.6 && Math.random() < 0.4 ? 0.8 : 0, 2.5);
      }
    }
  }

  /** The loose pieces: up, over and over, two bounces, and still. */
  tumble(dt) {
    for (const { mesh, list } of this.bits) {
      let n = 0;
      for (const b of list) {
        if (b.life <= 0) continue;
        b.life -= dt;
        if (b.life <= 0) continue;
        if (!b.still) {
          b.vel.y -= 24 * dt;
          b.pos.addScaledVector(b.vel, dt);
          b.turn.premultiply(_q.setFromAxisAngle(b.axis, b.rate * dt));
          const low = b.ground + 0.07 * b.size.x;
          if (b.pos.y < low) {
            b.pos.y = low;
            if (b.vel.y > -4) { // flat on the road
              b.still = true;
              _a.set(0, 0, 1).applyQuaternion(b.turn);
              b.turn.premultiply(_r.setFromUnitVectors(_a, UP));
            }
            b.vel.y *= -0.35; b.vel.x *= 0.55; b.vel.z *= 0.55; b.rate *= 0.6;
          }
        }
        const k = Math.min(1, b.life * 2); // shrinks away at the very end
        mesh.setMatrixAt(n, _n.compose(b.pos, b.turn, _s.copy(b.size).multiplyScalar(k)));
        mesh.setColorAt(n++, b.color);
      }
      mesh.count = n;
      if (!n) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  /** What was blown up is back on the street once nobody is near enough to see it appear. */
  putBack(dt) {
    const { player: P, city, garage } = this.game;
    for (let i = this.away.length - 1; i >= 0; i--) {
      const { kind, ref } = this.away[i], a = this.away[i];
      a.t += dt;
      if (a.t < BURN + 5) continue;
      const x = kind === 'traffic' && ref.axis === 'x' ? ref.s : kind === 'traffic' ? ref.line : ref.x;
      const z = kind === 'traffic' && ref.axis === 'z' ? ref.s : kind === 'traffic' ? ref.line : ref.z;
      const d = Math.hypot(x - P.pos.x, z - P.pos.z);
      // one at the kerb has to wait for its own wreck to have gone
      if (d < 130 || this.slots.some((s) => s.state !== 'off' && Math.hypot(s.pos.x - x, s.pos.z - z) < 7)) continue;
      if (kind !== 'traffic' && garage) { // nor on top of one he has left there, and what he took not before his eyes
        if (garage.holds(ref, x, z) || (a.taken && garage.sees(x, z))) continue;
        garage.release(ref);
      }
      ref.harm = 0; ref.doomed = false;
      this.hurt.delete(ref);
      city.clearCar(kind, ref, false);
      this.away.splice(i, 1);
    }
  }

  /** One of each in front of the camera, for the loading screen to draw: see Game.warmUp. */
  prime(ahead) {
    for (let type = 0; type <= MOTORBIKE; type++) {
      const at = ahead(type * 4 - 10, 0, -18 - type * 2);
      this.launch({ x: at.x, y: 0, z: at.z, yaw: 0, type, color: _c.set(0xffffff) }).mesh.frustumCulled = false;
    }
  }
}
