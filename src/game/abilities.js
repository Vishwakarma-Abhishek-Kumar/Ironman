import * as THREE from 'three';
import { bodied } from './glow.js';
import { clamp, lerp, rand, angleDiff, segPointDist } from '../core/util.js';
import { carKit } from '../world/vehicles.js';
import { Arsenal } from './arsenal.js';
import { SuitPower } from './powers.js';

// The 'Suit abilities' of controls.js (palm bolts stay in game.js). Each frame the game calls
// before(), then player.update() with movement blanked while `locked`, then after().

const Z = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _c = new THREE.Color();

// [energy, seconds before it can be used again]; shock ring and dive slam share `burst`
const COST = {
  corebeam: [18, 8], salvo: [14, 5], sweep: [24, 10], ward: [20, 9], grapple: [0, 0.5],
  cloak: [24, 16], inferno: [28, 12], freeze: [26, 14], blink: [12, 3.5], gravity: [30, 15], surge: [6, 18], overdrive: [40, 28], // of the suits, in place of ward: see powers.js
  disc: [12, 3], bow: [10, 1.6], mace: [18, 6], // Vikrant's, in place of salvo, jets and fracture
  shockring: [22, 3.6], slam: [24, 3.6], fracture: [16, 6], carthrow: [14, 6],
};
const BEAM_DRAIN = 9, JET_DRAIN = 12; // energy a second
const TICK = 0.12; // how often a held beam or flame does its harm
const REACH = 155; // grapple line
const SALVO = 6;
const GUN_HOLD = 0.35; // how long the arm stays up after the last bolt
const MISSILE_GLOW = 0xffb348; // one off the usual missile's, so these small ones are pooled apart
const PROBES = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const CAR_MID = 0.85; // height of a car's centre above its wheels

const glow = (opacity, extra) => new THREE.MeshBasicMaterial({ transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, ...extra });
const vec = () => new THREE.Vector3();

export class Abilities {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    const add = (mesh) => { mesh.visible = false; mesh.frustumCulled = false; this.group.add(mesh); return mesh; };

    // a tube one unit long along +Z, stretched to fit: two palm beams, the core beam, the sweep
    const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.5) });
    this.glowMat = bodied(glow(0.75), 'core', 1.7);
    this.beams = [0, 1, 2, 3].map(() => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(tube, this.coreMat), new THREE.Mesh(tube, this.glowMat));
      return add(g);
    });

    this.cable = add(new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.3, 1.5) })));
    this.hook = add(new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), this.glowMat));
    this.orb = add(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.glowMat)); // the core beam's light, gathering and where it leaves him

    this.shellMat = bodied(glow(0.1), 'shell', 2.2);
    this.wireMat = glow(0.1, { wireframe: true });
    this.ward = add(new THREE.Group());
    this.ward.add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.shellMat), new THREE.Mesh(new THREE.IcosahedronGeometry(1.02, 1), this.wireMat));

    this.ringMat = glow(1);
    this.domeMat = bodied(glow(0.5), 'shell', 2.4);
    this.ring = add(new THREE.Group());
    this.ring.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.02, 6, 72).rotateX(Math.PI / 2), this.ringMat), new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.domeMat));

    this.crackMat = new THREE.MeshBasicMaterial({ transparent: true });
    this.cracks = add(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.crackMat, 40));
    this.tips = [];

    this.lent = []; // traffic cars taken off the road, to be put back later
    this.carMesh = null;
    this.arsenal = new Arsenal(game, this);
    this.suit = new SuitPower(game, this);
    this.reset();
  }

  reset() {
    this.cd = { corebeam: 0, salvo: 0, sweep: 0, ward: 0, grapple: 0, burst: 0, fracture: 0, carthrow: 0 };
    this.slam = this.reel = this.core = this.sweeping = null;
    this.beamsOn = this.jetsOn = false;
    this.recoverT = this.strikeT = this.burstT = this.throwT = 0;
    this.wardT = this.wardHits = this.wardFlash = 0;
    this.queue = this.queueT = 0; this.marks = [];
    this.tick = this.jetAcc = this.civT = 0;
    this.ringT = this.crackT = -1;
    this.pose = null; this.poseW = 0; this.angle = 0; this.elev = 0;
    this.gunT = this.gunW = this.kick = 0;
    Object.assign(this.cd, { disc: 0, bow: 0, mace: 0, cloak: 0, inferno: 0, freeze: 0, blink: 0, gravity: 0, surge: 0, overdrive: 0 });
    this.arsenal.reset();
    this.suit.reset();
    for (const { car } of this.lent) car.hidden = false;
    this.lent.length = 0;
    this.removeCar();
    for (const mesh of this.group.children) mesh.visible = false;
  }

  /** While true the game gives the player no movement input. */
  get locked() { return !!(this.slam || this.reel || this.core || this.sweeping) || this.recoverT > 0 || this.strikeT > 0 || this.arsenal.locked; }

  /** Both hands full: the game may hold its fire. */
  get carrying() { return this.car?.state === 'held'; }

  /** The left-click bolts wait for this: the right arm is as good as up. */
  get armed() { return this.gunW >= 0.8; }

  /** Damage on its way to the suit. The ward takes three hits whole. */
  absorb(amount) {
    amount = this.suit.absorb(amount);
    if (amount <= 0) return 0;
    if (this.wardT <= 0 || this.wardHits <= 0) return amount;
    this.wardHits--;
    this.wardFlash = 1;
    if (!this.wardHits) this.wardT = Math.min(this.wardT, 0.25);
    this.game.audio.lock();
    return 0;
  }

  // ------------------------------------------------------------
  // Input and movement, ahead of the player's own update
  // ------------------------------------------------------------
  before(dt, input) {
    const G = this.game, P = G.player, use = (power, ...keys) => input.hit(`Power:${power}`, ...keys); // see picker.js
    for (const k in this.cd) this.cd[k] -= dt;
    this.recoverT -= dt; this.strikeT -= dt; this.burstT -= dt; this.throwT -= dt;
    this.gunT = input.fire && !this.carrying ? GUN_HOLD : this.gunT - dt;
    P.gunUp = this.gunT > 0 && !G.melee?.move;
    if (!P.alive || P.powerless || G.freezePlayer) { this.cancel(); return; }

    const hero = this.arsenal.has;
    if (this.slam) this.stepSlam(dt, input);
    else if (this.reel) this.stepReel(dt, input);

    const own = this.suit.name;
    if (own !== 'ward') { if (use(own, 'Digit5') && this.spend(own)) this.suit.start(); }
    else if (use('ward', 'Digit5') && this.spend('ward')) { this.suit.start(); this.wardT = 3.2; this.wardHits = 3; this.wardFlash = 1; G.audio.chime(); }

    // one new move at a time, and none while another has hold of the suit
    if (!this.locked && !(G.tricks?.locked || G.maneuvers?.locked || G.melee?.move)) {
      const full = this.carrying;
      if (full && input.hit('KeyE')) this.drop();
      else if (use('slam')) { if (full) this.drop(); else this.startSlam(); }
      else if (use('carthrow', 'KeyT')) { if (!full) this.lift(); else if (this.car.t >= 0.45) this.throwCar(); }
      else if (use('shockring')) this.shockRing();
      else if (hero && use('disc', 'Digit2')) { if (!full) this.arsenal.startDisc(); }
      else if (!hero && use('salvo', 'Digit2') && this.spend('salvo')) { this.queue = SALVO; this.queueT = 0; this.marks = this.markTargets(); }
      else if (full) { /* the rest need a free hand */ }
      else if (use('corebeam', 'Digit1') && this.spend('corebeam')) { this.core = { t: 0 }; G.audio.charge(0.25); }
      else if (use('sweep', 'Digit4') && this.spend('sweep')) this.startSweep();
      else if (use('grapple', 'Digit6')) this.startGrapple();
      else if (use(hero ? 'mace' : 'fracture', 'KeyX')) { if (hero) this.arsenal.startMace(); else this.fracture(); }
    }

    const hands = !this.locked && !this.carrying && !G.melee?.move; // RMB is melee's follow-up then
    if (hero) this.arsenal.holdBow(dt, input.down('Power:bow', 'Digit3'), hands && !this.arsenal.locked);
    const jets = hands && !hero && input.down('Power:jets', 'Digit3') && P.energy > (this.jetsOn ? 0.2 : 4);
    const beams = hands && !jets && !this.arsenal.pose && input.down('Power:beams') && P.energy > 0.2;
    if (jets && !this.jetsOn) G.audio.missile();
    if (beams && !this.beamsOn) G.audio.zap();
    this.jetsOn = jets; this.beamsOn = beams;
    if (jets) P.energy = Math.max(0, P.energy - JET_DRAIN * P.thrift * dt);
    if (beams) P.energy = Math.max(0, P.energy - BEAM_DRAIN * P.thrift * dt);
  }

  // ------------------------------------------------------------
  // Pose and effects, once the player has moved
  // ------------------------------------------------------------
  after(dt) {
    const G = this.game, P = G.player;
    for (const beam of this.beams) beam.visible = false;
    this.cable.visible = this.hook.visible = this.orb.visible = false;
    P.model.charge = 0; // how hard the core in his chest is working, on top of flight: see model.js
    this.glowMat.color.set(P.def.colors.glow).multiplyScalar(1.1);

    if (P.alive) {
      this.animate(dt);
      const held = this.beamsOn || this.jetsOn || (this.core && this.core.t + dt >= 0.25);
      G.audio.beaming = !!held;
      this.tick = held ? this.tick - dt : 0;
      const bite = held && this.tick <= 0;
      if (bite) this.tick += TICK;
      if (this.beamsOn) this.twinBeams(bite);
      if (this.jetsOn) this.fireJets(dt, bite);
      if (this.core) this.coreBeam(dt, bite);
      if (this.sweeping) this.sunSweep(dt);
      if (this.reel) this.drawCable();
      if (this.queue) this.launch(dt);
    }
    if (this.arsenal.has) this.arsenal.update(dt);

    this.updateWard(dt);
    this.suit.update(dt);
    this.updateCar(dt);
    this.updateRing(dt);
    this.updateCracks(dt);
    this.returnCars(dt);
  }

  /** He is about to have another suit on: what this one was at ends. */
  changeSuit() { this.cancel(); this.suit.reset(); this.wardT = this.wardHits = 0; }

  cancel() {
    this.slam = this.reel = this.core = this.sweeping = null;
    this.beamsOn = this.jetsOn = false;
    this.queue = 0;
    this.arsenal.cancel();
    if (this.carrying) this.drop();
  }

  /** For the display: how much of its wait is left, 1 to 0, and whether there is too little energy for it. */
  stateOf(move) {
    const P = this.game.player;
    if (!COST[move]) return { wait: 0, poor: P.energy <= 4 }; // beams and jets use it up as they go
    const slot = move === 'shockring' || move === 'slam' ? 'burst' : move;
    return { wait: clamp(this.cd[slot] / COST[move][1], 0, 1), poor: P.energy < this.costOf(move) };
  }

  costOf(move) { return COST[move][0] * this.game.player.thrift; }

  spend(move) {
    const P = this.game.player, energy = this.costOf(move), cool = COST[move][1];
    const slot = move === 'shockring' || move === 'slam' ? 'burst' : move;
    if (this.cd[slot] > 0) return false;
    if (P.energy < energy) { this.game.flashSub('LOW POWER'); return false; }
    P.energy -= energy;
    this.cd[slot] = cool;
    return true;
  }

  // ------------------------------------------------------------
  // Shared helpers
  // ------------------------------------------------------------
  /** The spot under the crosshair, or well out along the sight line. */
  aimPoint(out) {
    const G = this.game;
    G.camera.getWorldDirection(_d);
    if (G.aim?.point && out.subVectors(G.aim.point, G.player.pos).dot(_d) > 2) return out.copy(G.aim.point);
    return out.copy(G.camera.position).addScaledVector(_d, 80);
  }

  /** How far a line from `from` gets before it meets something solid, up to `max`. */
  castRay(from, dir, max) {
    const city = this.game.city;
    let lo = 0;
    while (lo < max) {
      let hi = Math.min(max, lo + 2.5);
      if (city.pointInside(_p.copy(from).addScaledVector(dir, hi), true)) {
        for (let i = 0; i < 4; i++) {
          const mid = (lo + hi) / 2;
          if (city.pointInside(_p.copy(from).addScaledVector(dir, mid), true)) hi = mid; else lo = mid;
        }
        return lo;
      }
      lo = hi;
    }
    return max;
  }

  /** What is under something whose lowest point is `foot` below pos: roofs, streets or water. */
  floorAt(pos, foot) {
    const city = this.game.city, feet = pos.y - foot, R = this.game.player.radius;
    if (city.waterAt(pos.x, pos.z, feet)) return { y: -0.35, wet: true };
    let y = 0;
    for (const [dx, dz] of PROBES) { // round the edges too, so a ledge is not clipped on the way down
      const h = city.heightAt(pos.x + dx * R, pos.z + dz * R, pos.y);
      if (h > y && h <= feet + 0.5) y = h;
    }
    return { y, wet: false };
  }

  hurtEnemies(at, radius, damage) {
    const enemies = this.game.enemies;
    for (const e of enemies.list) {
      if (!e.alive) continue;
      const d = Math.max(0, e.pos.distanceTo(at) - e.radius);
      if (d < radius) enemies.damage(e, damage * (1 - 0.5 * d / radius), at);
    }
  }

  /** A blast that reaches passers-by and vehicles, `force` being how many bolts' worth it is to a vehicle. */
  harm(at, radius, force = 4) {
    if (force > 2) this.game.city.splash(at, Math.min(1, radius / 13));
    this.game.wrecks.blast(at, radius * 0.75, force);
    this.bystanders(at, radius);
  }

  bystanders(at, radius) {
    const G = this.game;
    const caught = G.city.people?.blast(at, radius) || [];
    for (const { point } of caught.slice(0, 8)) G.fx.blood(point, _d.set(point.x - at.x, 0, point.z - at.z).normalize(), point.y - 1.1);
    if (caught.length) G.proj.onCivilian?.(caught.length, at);
  }

  /** A beam does not pass through passers-by either, and does `force` bolts' worth of harm to a vehicle. */
  strikeBeam(from, end, dir, force = 0.5) {
    const G = this.game, people = G.city.people;
    const struck = people?.strike(from, end);
    const car = struck?.who.act === 'ride' ? G.wrecks.under(struck.who) : G.wrecks.strike(from, _s.copy(end).addScaledVector(dir, 0.4))?.car;
    if (car) G.wrecks.hit(car, force, dir);
    if (struck?.who.act === 'ride') return;
    if (!struck || !people.fell(struck.who, from)) return;
    G.fx.blood(struck.point, dir, Math.max(0, struck.who.atY));
    G.proj.onCivilian?.(1, struck.point);
  }

  draw(beam, from, dir, length, width) {
    const flicker = 0.85 + Math.random() * 0.3, [core, halo] = beam.children;
    beam.visible = true;
    beam.position.copy(from);
    beam.quaternion.setFromUnitVectors(Z, dir);
    core.scale.set(width * 0.45 * flicker, width * 0.45 * flicker, length);
    halo.scale.set(width * 2.3 * flicker, width * 2.3 * flicker, length);
    const { city, fx } = this.game;
    _p.copy(from).addScaledVector(dir, length);
    if (_p.y < -0.8 && city.waterAt(_p.x, _p.z, -1.2)) { // it boils where it goes in
      city.waves.press(_p.x, _p.z, _p.x, _p.z, 0.45 + width, 0.07 + width * 0.12, 2.6, 0.04);
      fx.smoke.puff(_p.setY(-1.1), Math.random() - 0.5, 1.5 + Math.random() * 3, Math.random() - 0.5, 0.92, 0.5 + Math.random() * 0.6, 0.3, 1.3, 0.4, 0.6);
    }
  }

  chest(out) {
    const P = this.game.player;
    P.model.joints.torso.getWorldPosition(out);
    out.y += 0.2 * P.def.build.scale;
    return out;
  }

  // ------------------------------------------------------------
  // Beams and fire
  // ------------------------------------------------------------
  twinBeams(bite) {
    const G = this.game, P = G.player;
    const aim = this.aimPoint(vec());
    for (let i = 0; i < 2; i++) {
      const from = P.model.palms[i].getWorldPosition(vec());
      const dir = aim.clone().sub(from);
      const want = dir.length();
      dir.normalize();
      let length = this.castRay(from, dir, Math.min(220, want + 3)), hit = null;
      for (const e of G.enemies.list) {
        if (!e.alive) continue;
        const t = _a.subVectors(e.pos, from).dot(dir);
        if (t > 0 && t < length + e.radius * 0.5 && _a.addScaledVector(dir, -t).length() < e.radius + 0.5) { length = Math.max(0, t - e.radius * 0.6); hit = e; }
      }
      const met = G.wrecks.strike(from, _a.copy(from).addScaledVector(dir, length));
      if (met) { length = from.distanceTo(met.point); hit = null; }
      this.draw(this.beams[i], from, dir, length, 0.09 * P.def.build.scale);
      if (!bite) continue;
      const end = from.clone().addScaledVector(dir, length);
      if (hit) G.enemies.damage(hit, P.stats.boltDamage * 5.5 * TICK, end);
      this.strikeBeam(from, end, dir);
      G.fx.sparks(end, _c.copy(this.glowMat.color), 3);
    }
  }

  fireJets(dt, bite) {
    const G = this.game, P = G.player, fx = G.fx;
    const aim = this.aimPoint(vec());
    this.jetAcc += dt * 380; // flames a second from each hand
    const n = Math.floor(this.jetAcc);
    this.jetAcc -= n;
    const drag = P.speed > 30 ? 0 : 1.6; // at speed the flames keep the suit's own pace
    for (const palm of P.model.palms) {
      const from = palm.getWorldPosition(vec());
      const dir = aim.clone().sub(from).normalize();
      for (let i = 0; i < n; i++) {
        const v = rand(26, 44);
        _c.setRGB(rand(2.6, 4.2), rand(0.7, 1.9), 0.15);
        fx.emit(from.x, from.y, from.z, P.vel.x + dir.x * v + rand(-4, 4), P.vel.y + dir.y * v + rand(-4, 4), P.vel.z + dir.z * v + rand(-4, 4), _c, rand(0.22, 0.48), rand(0.35, 1.3), drag, -3);
      }
      if (Math.random() < dt * 10) fx.smoke.puff(_a.copy(from).addScaledVector(dir, rand(9, 13)), P.vel.x * 0.5, 1.5, P.vel.z * 0.5, 0.05, rand(0.8, 1.3), 0.8, 3.2, 0.32);
    }
    const ahead = aim.sub(P.pos).normalize();
    if (bite) {
      for (const e of G.enemies.list) {
        if (!e.alive) continue;
        const d = _a.subVectors(e.pos, P.pos).length();
        if (d < 22 + e.radius && (d < e.radius + 4 || _a.dot(ahead) / d > 0.93)) G.enemies.damage(e, P.stats.missileDamage * 1.2 * TICK, e.pos);
      }
    }
    this.civT -= dt;
    if (this.civT <= 0) {
      this.civT = 0.35;
      for (const reach of [6, 12]) {
        const at = P.pos.clone().addScaledVector(ahead, reach);
        if (at.y < 3 && this.castRay(P.pos, ahead, reach) >= reach) this.harm(at, 3, 1);
      }
    }
  }

  coreBeam(dt, bite) {
    const G = this.game, P = G.player, sc = P.def.build.scale;
    const c = this.core;
    c.t += dt;
    const from = this.chest(vec());
    const dir = this.aimPoint(vec()).sub(from).normalize();
    from.addScaledVector(dir, 0.3 * sc);
    P.model.charge = Math.min(1, c.t / 0.25);
    this.orb.visible = true;
    this.orb.position.copy(from);
    this.orb.scale.setScalar(sc * (c.t < 0.25 ? 0.08 + 0.9 * c.t : 0.3 + Math.random() * 0.05));
    G.fx.glowAt(_a.copy(from).addScaledVector(dir, 2), 0.9);
    if (c.t < 0.25) { // light gathering at the chest
      _c.copy(this.glowMat.color);
      for (let i = 0; i < 6; i++) {
        _a.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
        G.fx.emit(from.x + _a.x, from.y + _a.y, from.z + _a.z, P.vel.x - _a.x * 6, P.vel.y - _a.y * 6, P.vel.z - _a.z * 6, _c, 0.16, 0.5, 0);
      }
      return;
    }
    if (!c.fired) { c.fired = true; G.audio.boom(0.8); G.audio.zap(); G.fx.ring(from, 5, _c.copy(this.glowMat.color), 0.35, dir, P.vel); }
    const length = this.castRay(from, dir, 260);
    const end = from.clone().addScaledVector(dir, length);
    this.draw(this.beams[2], from, dir, length, 0.42 * sc);
    G.fx.sparks(end, _c.copy(this.glowMat.color), 4);
    if (length < 260) G.fx.emit(end.x, end.y, end.z, 0, 0, 0, _c, 0.06, 5, 0);
    P.shake = Math.max(P.shake, 0.3);
    if (bite) { // it goes clean through everything in its way
      for (const e of G.enemies.list) {
        if (e.alive && segPointDist(from, end, e.pos) < e.radius + 1) G.enemies.damage(e, P.stats.missileDamage * 3 * TICK, e.pos);
      }
      this.strikeBeam(from, end, dir, 1.6);
      if (length < 260) {
        G.fx.smoke.puff(end, rand(-2, 2), 3, rand(-2, 2), 0.08, 1.2, 1, 4, 0.4);
        if (end.y < 4) this.harm(end, 4);
      }
    }
    if (c.t >= 1.25) this.core = null;
  }

  startSweep() {
    const P = this.game.player;
    // from the street the arc is held level enough not to bury itself at once
    this.sweeping = { t: 0, yaw: P.yaw, pitch: P.grounded ? Math.max(P.pitch, -0.02) : P.pitch, last: 1.05, hit: new Set() };
    this.angle = 1.05;
    this.game.audio.boom(0.7);
  }

  sunSweep(dt) {
    const G = this.game, P = G.player, s = this.sweeping, sc = P.def.build.scale;
    s.t += dt;
    const angle = this.angle = 1.05 - 2.1 * clamp((s.t - 0.15) / 0.85, 0, 1);
    if (s.t > 0.15) {
      const flat = Math.cos(s.pitch), yaw = s.yaw + angle;
      const dir = new THREE.Vector3(-Math.sin(yaw) * flat, Math.sin(s.pitch), -Math.cos(yaw) * flat);
      const from = this.chest(vec()).addScaledVector(dir, 0.4 * sc);
      const length = this.castRay(from, dir, 90);
      const end = from.clone().addScaledVector(dir, length);
      this.draw(this.beams[3], from, dir, length, 0.3 * sc);
      G.fx.sparks(end, _c.setRGB(5, 3, 0.8), 6);
      this.strikeBeam(from, end, dir, dt * 60);
      for (const e of G.enemies.list) {
        if (!e.alive || s.hit.has(e)) continue;
        _a.subVectors(e.pos, from);
        const d = Math.hypot(_a.x, _a.z), margin = e.radius / Math.max(d, 1) + 0.03;
        const bearing = angleDiff(s.yaw, Math.atan2(-_a.x, -_a.z));
        if (d > 90 + e.radius || bearing > s.last + margin || bearing < angle - margin) continue;
        if (Math.abs(Math.atan2(_a.y, d) - s.pitch) > 0.3 + margin || !G.city.lineClear(from, e.pos, 6)) continue;
        s.hit.add(e);
        G.enemies.damage(e, P.stats.missileDamage * 1.5, e.pos);
      }
      s.last = angle;
    }
    if (s.t >= 1.05) this.sweeping = null;
  }

  // ------------------------------------------------------------
  // Missiles
  // ------------------------------------------------------------
  /** Up to six enemies near the crosshair, closest to it first. */
  markTargets() {
    const cam = this.game.camera, look = cam.getWorldDirection(vec());
    return this.game.enemies.list
      .filter((e) => e.alive)
      .map((e) => { _a.subVectors(e.pos, cam.position); const d = _a.length(); return { e, d, dot: _a.dot(look) / d }; })
      .filter((o) => o.d < 240 && o.dot > 0.82)
      .sort((x, y) => y.dot - x.dot)
      .slice(0, SALVO)
      .map((o) => o.e);
  }

  launch(dt) {
    const G = this.game, P = G.player, k = P.def.build.scale;
    this.queueT -= dt;
    while (this.queue > 0 && this.queueT <= 0) {
      this.queueT += 0.07;
      const i = SALVO - this.queue--, hand = i % 2 ? 1 : -1;
      const side = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(hand);
      const origin = P.pos.clone().addScaledVector(UP, 0.75 * k).addScaledVector(side, 0.36 * k);
      const target = this.marks.length ? this.marks[i % this.marks.length] : null;
      const aim = this.aimPoint(vec());
      if (!target) aim.add(_a.set(rand(-4, 4), rand(-2, 2), rand(-4, 4)));
      const dir = aim.clone().sub(origin).normalize().addScaledVector(side, 0.2 + 0.12 * (i >> 1)).addScaledVector(UP, rand(0.15, 0.35));
      const p = G.proj.spawn({ owner: 'player', kind: 'missile', pos: origin, dir, aim, speed: 60, damage: P.stats.missileDamage * 0.4, splash: 7, target, color: MISSILE_GLOW, life: 4 });
      p.mesh.scale.setScalar(0.6);
      G.fx.smoke.puff(origin, side.x * 3, 1, side.z * 3, 0.55, 0.5, 0.2, 0.9, 0.25);
      G.audio.missile();
    }
  }

  // ------------------------------------------------------------
  // Grapple line
  // ------------------------------------------------------------
  startGrapple() {
    const G = this.game, P = G.player, cam = G.camera;
    if (this.cd.grapple > 0) return;
    const dir = cam.getWorldDirection(vec());
    const from = cam.position.clone().addScaledVector(dir, G.camOffset.length() + 1);
    const d = this.castRay(from, dir, REACH + 10);
    const anchor = from.addScaledVector(dir, d);
    const stop = anchor.clone().addScaledVector(dir, -(P.radius + 0.8));
    if (d >= REACH + 10 || anchor.y < 2 || anchor.distanceTo(P.pos) > REACH || !G.city.lineClear(P.pos, stop, 3)) { G.flashSub('NO ANCHOR'); return; }
    if (!this.spend('grapple')) return;
    this.reel = { t: 0, anchor, stop };
    G.fx.sparks(anchor, _c.setRGB(4, 3, 2), 14);
    G.audio.zap();
  }

  stepReel(dt, input) {
    const P = this.game.player, r = this.reel;
    r.t += dt;
    if (!input.down('Power:grapple', 'Digit6')) { this.reel = null; this.cd.grapple = COST.grapple[1]; return; } // let go and coast
    P.grounded = false;
    _a.subVectors(r.stop, P.pos);
    const d = _a.length();
    // eases off on arrival, well under the speed at which a wall hurts
    if (d < 0.4) P.vel.set(0, 0, 0);
    else P.vel.copy(_a).multiplyScalar(Math.min(68, 22 + r.t * 160, d * 2.5) / d);
  }

  drawCable() {
    const P = this.game.player, from = P.model.palms[1].getWorldPosition(vec());
    const dir = this.reel.anchor.clone().sub(from);
    const length = dir.length();
    this.cable.visible = this.hook.visible = true;
    this.cable.position.copy(from);
    this.cable.quaternion.setFromUnitVectors(Z, dir.normalize());
    this.cable.scale.set(0.03, 0.03, length);
    this.hook.position.copy(this.reel.anchor);
  }

  // ------------------------------------------------------------
  // Shock ring, dive slam, fracture
  // ------------------------------------------------------------
  shock(at, radius, color) {
    this.ring.position.copy(at);
    this.ringR = radius;
    this.ringT = 0;
    this.ringMat.color.copy(color);
    this.domeMat.color.copy(color);
    this.game.fx.ring(at, radius * 1.3, color, 0.65); // and a slower, softer one after it
  }

  shockRing() {
    const G = this.game, P = G.player;
    if (!this.spend('shockring')) return;
    const at = P.pos.clone();
    this.shock(at, 22, _c.set(P.def.colors.glow).multiplyScalar(2.2));
    G.fx.burst(at, _c, 60, 45, 0.45, 0.7);
    this.hurtEnemies(at, 22, P.stats.missileDamage * 1.1);
    this.harm(at, 14);
    this.burstT = 0.35;
    P.shake = Math.max(P.shake, 0.6);
    G.audio.boom(1.2);
  }

  startSlam() {
    const P = this.game.player, foot = 0.98 * P.def.build.scale;
    if (P.grounded || P.pos.y - foot - this.floorAt(P.pos, foot).y < 3) { this.game.flashSub('DIVE SLAM NEEDS HEIGHT'); return; }
    if (!this.spend('slam')) return;
    this.slam = { t: 0 };
    this.game.audio.roll();
  }

  stepSlam(dt, input) {
    const P = this.game.player, s = this.slam, foot = 0.98 * P.def.build.scale;
    s.t += dt;
    if (input.hit('Space')) { this.slam = null; P.vel.set(P.vel.x * 0.4, 6, P.vel.z * 0.4); return; }
    const floor = this.floorAt(P.pos, foot);
    const fall = Math.min(85, 25 + Math.max(0, s.t - 0.12) * 260);
    // stopped here, before the player's update can count it as a crash landing
    if (P.grounded || P.pos.y - foot - floor.y <= fall * dt * 1.6 + 0.6 || s.t > 6) { this.land(floor, foot); return; }
    P.vel.set(-Math.sin(P.yaw) * 9, s.t < 0.12 ? 4 : -fall, -Math.cos(P.yaw) * 9);
  }

  land(floor, foot) {
    const G = this.game, P = G.player;
    this.slam = null;
    this.recoverT = 0.55;
    P.pos.y = floor.y + foot;
    P.vel.set(0, 0, 0);
    P.fly = 0;
    P.grounded = !floor.wet;
    P.shake = Math.min(1.5, P.shake + 1.1);
    const at = new THREE.Vector3(P.pos.x, floor.y + 0.3, P.pos.z);
    this.shock(at, 18, _c.setRGB(3.2, 1.8, 0.8));
    G.fx.sparks(at, _c.setRGB(4, 2.4, 1), 40);
    G.fx.glowAt(at, 22);
    G.closeUp = 1;
    if (!floor.wet) G.fx.rubble(_a.set(at.x, floor.y, at.z), 26, 15, 0.6);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, v = rand(9, 18);
      G.fx.smoke.puff(at, Math.cos(a) * v, rand(0.5, 4), Math.sin(a) * v, floor.wet ? 0.9 : 0.35, rand(0.7, 1.4), 0.6, rand(2.5, 4), 0.55);
    }
    this.hurtEnemies(at, 18, P.stats.missileDamage * 2);
    this.harm(at, 13);
    G.audio.crash();
    G.audio.boom(1.5);
  }

  /** `mace`: struck by Vikrant's mace, which has been paid for: wider, harder and blue. */
  fracture(mace = false) {
    const G = this.game, P = G.player, city = G.city, foot = 0.98 * P.def.build.scale;
    const ground = this.floorAt(P.pos, foot);
    if (ground.wet) { G.flashSub('NO SOLID GROUND'); return; }
    if (P.pos.y - foot - ground.y > 14) { G.flashSub('TOO HIGH TO STRIKE'); return; }
    if (!mace && !this.spend('fracture')) return;
    this.cold = mace;
    this.strikeT = 0.5;
    P.vel.set(0, P.grounded ? 0 : -18, 0);
    P.shake = Math.max(P.shake, 0.9);

    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), mesh = this.cracks;
    let n = 0;
    this.tips.length = 0;
    const slab = (x0, z0, x1, z1, y, width) => {
      _q.setFromAxisAngle(UP, Math.atan2(x1 - x0, z1 - z0));
      mesh.setMatrixAt(n++, _m.compose(_a.set((x0 + x1) / 2, y, (z0 + z1) / 2), _q, _s.set(width, 0.3, Math.hypot(x1 - x0, z1 - z0) + width * 0.5)));
      this.tips.push(new THREE.Vector3(x1, y + 0.2, z1));
    };
    // a jagged line running ahead with short forks; it stops at a wall, a drop or water
    let x = P.pos.x + fx, z = P.pos.z + fz, y = ground.y, reach = 1;
    for (let i = 1; i <= 12; i++) {
      const along = 1 + i * 2.1, off = (i % 2 ? 1 : -1) * rand(0.15, 0.8);
      const nx = P.pos.x + fx * along - fz * off, nz = P.pos.z + fz * along + fx * off;
      const ny = city.heightAt(nx, nz, y + 1);
      if (Math.abs(ny - y) > 1.5 || city.waterAt(nx, nz, ny + 0.1)) break;
      const width = 0.55 * (1 - i / 16);
      slab(x, z, nx, nz, (y + ny) / 2, width);
      if (i % 2 === 0) {
        const turn = i % 4 ? 1 : -1, out = rand(1.5, 3), on = rand(0.5, 2);
        slab(nx, nz, nx - fz * turn * out + fx * on, nz + fx * turn * out + fz * on, ny, width * 0.5);
      }
      x = nx; z = nz; y = ny; reach = along;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.count = 0;
    this.crackN = n;
    this.crackT = 0;

    for (const e of G.enemies.list) {
      if (!e.alive) continue;
      const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, up = e.pos.y - ground.y;
      const along = dx * fx + dz * fz, off = Math.abs(dz * fx - dx * fz);
      if (along > -e.radius && along < reach + e.radius && off < 4.5 + e.radius && up > -4 && up < 9 + e.radius) G.enemies.damage(e, P.stats.missileDamage * (mace ? 1.9 : 1.6), e.pos);
    }
    if (mace) {
      const at = new THREE.Vector3(P.pos.x + fx * 1.4, ground.y + 0.3, P.pos.z + fz * 1.4);
      this.shock(at, 11, _c.set(P.def.colors.glow).multiplyScalar(2.4));
      G.fx.burst(at, _c, 50, 30, 0.4, 0.6);
      G.fx.rubble(_a.set(at.x, ground.y, at.z), 14, 11, 0.45);
      this.hurtEnemies(at, 11, P.stats.missileDamage * 0.7);
    }
    for (let d = 3; d <= reach + 2; d += 6) this.harm(new THREE.Vector3(P.pos.x + fx * d, ground.y + 0.2, P.pos.z + fz * d), 4.5);
    G.audio.crash();
    G.audio.boom(1.1);
  }

  // ------------------------------------------------------------
  // Car throw
  // ------------------------------------------------------------
  lift() {
    const G = this.game, P = G.player, traffic = G.city.traffic;
    if (this.cd.carthrow > 0) return;
    const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
    let best = null, near = 16;
    for (const c of traffic.cars) {
      if (c.hidden) continue;
      const x = (c.axis === 'x' ? c.s : c.line) + (c.ox || 0), z = (c.axis === 'x' ? c.line : c.s) + (c.oz || 0);
      const dx = x - P.pos.x, dz = z - P.pos.z, d = Math.hypot(dx, dz);
      if (d >= near || (d > 3.5 && (dx * fx + dz * fz) / d < 0.45)) continue;
      const y = traffic.deck(x, z);
      if (Math.abs(P.pos.y - y) > 9) continue;
      best = { c, x, y, z };
      near = d;
    }
    if (!best) { G.flashSub('NO CAR IN REACH'); return; }
    if (!this.spend('carthrow')) return;
    this.cd.carthrow = 0; // the wait starts once it has left the hands

    const { c } = best, kit = carKit();
    this.removeCar(); // one still lying about from last time
    if (!this.carMesh) {
      this.paint = kit.materials.body.clone();
      this.carMesh = new THREE.Group();
      this.carMesh.rotation.order = 'YXZ';
      const shell = new THREE.Group();
      shell.position.y = -CAR_MID;
      for (const name in kit.types[0]) {
        const mesh = new THREE.Mesh(kit.types[0][name], name === 'body' ? this.paint : kit.materials[name]);
        mesh.name = name;
        mesh.castShadow = name === 'body';
        shell.add(mesh);
      }
      this.carMesh.add(shell);
      this.group.add(this.carMesh);
    }
    for (const mesh of this.carMesh.children[0].children) mesh.geometry = kit.types[c.type][mesh.name];
    this.paint.color.copy(c.color);
    const yaw = c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.carMesh.position.set(best.x, best.y + CAR_MID, best.z);
    this.carMesh.rotation.set(0, yaw, 0);
    this.carMesh.visible = true;
    c.hidden = true;
    this.lent.push({ car: c, t: 0 });
    this.car = { state: 'held', t: 0, source: c, yaw, from: this.carMesh.position.clone(), vel: vec() };
    G.audio.roll();
  }

  throwCar() {
    const G = this.game, P = G.player, car = this.car;
    const d = this.aimPoint(vec()).sub(this.carMesh.position);
    if (d.length() < 6) P.lookDir(d).multiplyScalar(20);
    const t = clamp(d.length() / 50, 0.2, 2);
    car.vel.copy(d).divideScalar(t);
    car.vel.y += 12 * t; // make up for the drop on the way
    car.vel.clampLength(0, 75);
    car.state = 'thrown';
    car.t = 0;
    this.cd.carthrow = COST.carthrow[1];
    this.throwT = 0.35;
    G.audio.roll();
  }

  drop() {
    const P = this.game.player, car = this.car;
    car.vel.set(P.vel.x * 0.4 - Math.sin(P.yaw) * 6, 2, P.vel.z * 0.4 - Math.cos(P.yaw) * 6);
    car.state = 'dropped';
    car.t = 0;
    this.cd.carthrow = COST.carthrow[1];
  }

  removeCar() {
    this.car = null;
    if (this.carMesh) this.carMesh.visible = false;
  }

  updateCar(dt) {
    const car = this.car;
    if (!car) return;
    const G = this.game, P = G.player, city = G.city, mesh = this.carMesh, at = mesh.position;
    car.t += dt;
    if (car.state === 'held') {
      const k = Math.min(1, car.t / 0.45), e = k * k * (3 - 2 * k);
      at.lerpVectors(car.from, _a.copy(P.pos).addScaledVector(UP, 2.3 * P.def.build.scale), e);
      at.y += Math.sin(e * Math.PI) * 0.8;
      mesh.rotation.set(0, car.yaw + angleDiff(car.yaw, P.bodyYaw + Math.PI / 2) * e, 0); // held crosswise
      return;
    }
    if (car.state === 'rest') { if (car.t > 5) this.removeCar(); return; }

    const prev = at.clone();
    car.vel.y -= 24 * dt;
    at.addScaledVector(car.vel, dt);
    mesh.rotation.z += (car.state === 'thrown' ? 5 : 1.2) * dt;
    if (at.y < 0 && city.waterAt(at.x, at.z, at.y - CAR_MID)) {
      city.splash(_a.set(at.x, -1.2, at.z), 1);
      this.removeCar();
      return;
    }
    const top = city.heightAt(at.x, at.z, prev.y);
    const landed = at.y - CAR_MID <= top && prev.y - CAR_MID >= top - 0.5;
    const walled = !landed && city.pointInside(at);

    if (car.state === 'thrown') {
      const hit = G.enemies.list.some((e) => e.alive && segPointDist(prev, at, e.pos) < e.radius + 1.8);
      if (walled) at.copy(prev);
      if (hit || walled || landed || car.t > 5) {
        if (landed) at.y = top + CAR_MID;
        this.explodeCar(at.clone());
      }
    } else if (landed) {
      at.y = top + CAR_MID;
      mesh.rotation.z = 0;
      car.state = 'rest';
      car.t = 0;
      this.harm(at.clone(), 3);
      G.fx.sparks(at, _c.setRGB(3, 2.2, 1), 16);
      G.audio.crash();
    } else if (walled) { // against a wall: straight down from here
      at.copy(prev);
      car.vel.x = car.vel.z = 0;
    } else if (car.t > 6) this.removeCar();
  }

  explodeCar(at) {
    const G = this.game, P = G.player, { source, vel } = this.car;
    // it ends as a burning wreck, thrown on a little the way it was going
    G.wrecks.launch({ x: at.x, y: Math.max(0, at.y - CAR_MID), z: at.z, yaw: this.carMesh.rotation.y, type: source.type, color: source.color }, clamp(vel.x * 0.12, -5, 5), clamp(vel.z * 0.12, -5, 5));
    G.audio.boom(1.6);
    this.hurtEnemies(at, 12, P.stats.missileDamage * 3);
    this.harm(at, 9);
    const near = 1 - at.distanceTo(P.pos) / 60;
    if (near > 0) P.shake = Math.max(P.shake, near * 1.2);
    this.removeCar();
  }

  /** Lifted cars rejoin the traffic once nobody is near enough to see them appear. */
  returnCars(dt) {
    const P = this.game.player;
    for (let i = this.lent.length - 1; i >= 0; i--) {
      const loan = this.lent[i], c = loan.car;
      loan.t += dt;
      if (this.car?.source === c) continue;
      const d = Math.hypot((c.axis === 'x' ? c.s : c.line) - P.pos.x, (c.axis === 'x' ? c.line : c.s) - P.pos.z);
      if ((loan.t > 15 && d > 110) || (loan.t > 60 && d > 40)) { c.hidden = false; this.lent.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------
  // Effects that run on by themselves
  // ------------------------------------------------------------
  updateWard(dt) {
    const P = this.game.player;
    this.wardT -= dt;
    this.wardFlash = Math.max(0, this.wardFlash - dt * 4);
    this.ward.visible = this.wardT > 0 && P.alive;
    if (!this.ward.visible) return;
    this.ward.position.copy(P.pos);
    this.ward.rotation.y += dt * 1.4;
    this.ward.scale.setScalar(P.def.build.scale * (1.45 + Math.sin(this.wardT * 14) * 0.03 + this.wardFlash * 0.2));
    this.shellMat.color.set(P.def.colors.glow).multiplyScalar(1.6);
    this.wireMat.color.copy(this.shellMat.color);
    this.shellMat.opacity = 0.34 + this.wardFlash * 0.5;
    this.wireMat.opacity = (0.12 + this.wardHits * 0.07) + this.wardFlash * 0.4; // thins as it is used up
  }

  updateRing(dt) {
    if (this.ringT < 0) return;
    this.ringT += dt;
    const k = this.ringT / 0.45;
    this.ring.visible = k < 1;
    if (k >= 1) { this.ringT = -1; return; }
    this.ring.scale.setScalar(this.ringR * (0.12 + 0.88 * Math.sqrt(k)));
    this.ringMat.opacity = 1 - k;
    this.domeMat.opacity = (1 - k) * 0.5;
  }

  updateCracks(dt) {
    if (this.crackT < 0) return;
    this.crackT += dt;
    const t = this.crackT, mesh = this.cracks;
    mesh.visible = t < 3;
    if (t >= 3) { this.crackT = -1; return; }
    const shown = Math.min(this.crackN, Math.ceil((this.crackN * t) / 0.25));
    for (let i = mesh.count; i < shown; i++) { // rubble thrown up as the split runs on
      const p = this.tips[i];
      this.game.fx.sparks(p, this.cold ? _c.setRGB(0.6, 2, 4) : _c.setRGB(4, 2, 0.6), 7);
      this.game.fx.smoke.puff(p, rand(-1.5, 1.5), rand(2, 7), rand(-1.5, 1.5), 0.25, rand(0.8, 1.5), 0.5, rand(1.8, 3), 0.5);
    }
    mesh.count = shown;
    const cool = Math.min(1, t / 1.6);
    this.crackMat.color.setRGB(lerp(4.5, 0.06, cool), lerp(1.5, 0.03, cool), lerp(0.3, 0.02, cool));
    if (this.cold) this.crackMat.color.setRGB(this.crackMat.color.b, this.crackMat.color.g, this.crackMat.color.r);
    this.crackMat.opacity = Math.min(1, 3 - t);
  }

  // ------------------------------------------------------------
  // Posing the suit
  // ------------------------------------------------------------
  poseName() {
    if (this.slam) return 'dive';
    if (this.arsenal.pose) return this.arsenal.pose;
    if (this.recoverT > 0 || this.strikeT > 0) return 'kneel';
    if (this.carrying) return 'carry';
    if (this.throwT > 0) return 'hurl';
    if (this.core) return 'core';
    if (this.sweeping) return 'sweep';
    if (this.reel) return 'grapple';
    if (this.beamsOn || this.jetsOn) return 'aim';
    if (this.burstT > 0) return 'burst';
    if (this.wardT > 2.75) return 'ward';
    if (this.queue) return 'salvo';
    return null;
  }

  animate(dt) {
    const P = this.game.player, m = P.model;
    const name = this.poseName();
    if (name) this.pose = name;
    this.poseW = clamp(this.poseW + dt * (name ? 11 : -7), 0, 1);
    if (name && !['dive', 'burst', 'ward', 'salvo'].includes(name)) { // square up to what is being aimed at
      let yaw = P.yaw;
      if (name === 'sweep') yaw = this.sweeping.yaw;
      if (name === 'grapple') {
        _a.subVectors(this.reel.anchor, P.pos);
        yaw = Math.atan2(-_a.x, -_a.z);
        this.elev = Math.atan2(_a.y, Math.hypot(_a.x, _a.z));
      }
      P.bodyYaw += angleDiff(P.bodyYaw, yaw) * (1 - Math.exp(-18 * dt));
      m.root.rotation.y = P.bodyYaw + Math.PI;
    }
    if (this.poseW > 0) this.applyPose(this.pose, this.poseW);
    this.gunW = clamp(this.gunW + dt * (this.gunT > 0 ? 18 : -6), 0, 1);
    this.kick = Math.max(0, this.kick - dt * 12);
    // any other move that has the arms keeps them
    if (this.gunW > 0 && !name && !this.game.melee?.move) this.aimHand(dt, this.gunW);
    m.root.updateMatrixWorld(true);
  }

  /** The left-click bolts all leave the right palm, so the right arm comes up and points like a pistol. */
  aimHand(dt, w) {
    const D = this.game.driving;
    if (D?.active) { D.rider.aim(w, this.kick); return; } // from the seat, only the arm moves
    const P = this.game.player, m = P.model, { arms, torso } = m.joints, a = arms[1];
    const turn = angleDiff(P.bodyYaw, P.yaw);
    // walking or sat down, the legs stay as they are and the chest turns to the target; otherwise all of him does
    if ((P.grounded && P.stride > 0.2) || this.game.errands?.locked) torso.rotation.y += clamp(turn, -1.7, 1.7) * w;
    else {
      P.bodyYaw += turn * (1 - Math.exp(-18 * dt * w));
      m.root.rotation.y = P.bodyYaw + Math.PI;
    }
    const mix = (rotation, axis, to) => { rotation[axis] = lerp(rotation[axis], to, w); };
    // along the line of aim however the suit is leaning, with a jerk back for each bolt
    mix(a.sh.rotation, 'x', -Math.PI / 2 - P.pitch - P.bodyPitch - this.kick * 0.05);
    mix(a.sh.rotation, 'z', a.side * 0.02); // the elbow's own shape already carries the hand a little wide
    mix(a.el.rotation, 'x', -0.05 - this.kick * 0.16);
    mix(a.el.rotation, 'y', 0);
    mix(a.hand.rotation, 'x', -1.3); // wrist back, palm to the target
    if (w > 0.5) a.jet.visible = false; // its flame would otherwise shoot up out of the raised hand
  }

  applyPose(name, w) {
    const P = this.game.player, m = P.model, { arms, legs, torso } = m.joints, sc = P.def.build.scale;
    const mix = (rotation, axis, to) => { rotation[axis] = lerp(rotation[axis], to, w); };
    // swing forward is negative; `out` is away from the body
    const arm = (i, swing, out, elbow) => {
      const a = arms[i];
      mix(a.sh.rotation, 'x', swing); mix(a.sh.rotation, 'z', a.side * out); mix(a.el.rotation, 'x', elbow);
    };
    const leg = (i, hip, knee, foot) => {
      const l = legs[i];
      mix(l.hip.rotation, 'x', hip); mix(l.knee.rotation, 'x', knee); mix(l.ankle.rotation, 'x', foot);
    };
    // straight along a line `e` radians above level, however far the body is leaning
    const point = (e) => -Math.PI / 2 - e - P.bodyPitch;
    switch (name) {
      case 'throw': case 'bow': case 'mace': this.arsenal.strike(name, { arm, leg, mix, point }, w); break;
      case 'aim': arm(0, point(P.pitch), 0.08, -0.05); arm(1, point(P.pitch), 0.08, -0.05); break;
      case 'core': arm(0, 0.45, 0.65, -0.3); arm(1, 0.45, 0.65, -0.3); torso.rotation.x -= 0.18 * w; break;
      case 'sweep': arm(1, point(P.pitch), 0.1, -0.05); arm(0, 0.45, 0.5, -0.4); torso.rotation.y += this.angle * 0.85 * w; break;
      case 'grapple': arm(1, point(this.elev), 0.04, 0); arm(0, 0.35, 0.2, -0.4); leg(0, -0.15, 0.5, 0.3); leg(1, 0.25, 0.95, 0.5); break;
      case 'carry': arm(0, -2.95, 0.3, -0.2); arm(1, -2.95, 0.3, -0.2); break;
      case 'hurl': arm(0, -1.1, 0.1, -0.1); arm(1, -1.1, 0.1, -0.1); torso.rotation.x += 0.4 * w; break;
      case 'dive': arm(0, 0.5, 0.8, -0.4); arm(1, -2.8, 0.2, -1.3); leg(0, -0.95, 1.35, 0.2); leg(1, 0.1, 0.9, 0.5); m.body.rotation.x += 0.35 * w; break;
      case 'kneel': // one knee down, fist to the ground
        leg(0, -1.45, 1.5, -0.05); leg(1, 0.05, 1.75, 0.45);
        arm(1, -0.7, 0.08, -0.1); arm(0, 0.6, 0.6, -0.5);
        torso.rotation.x += 0.5 * w;
        m.body.position.y -= 0.4 * sc * w;
        break;
      case 'burst': arm(0, -0.2, 1.45, -0.15); arm(1, -0.2, 1.45, -0.15); break;
      case 'ward': arm(0, -1.1, -0.12, -1.6); arm(1, -1.1, -0.12, -1.6); break;
      case 'salvo': arm(0, 0.3, 0.45, -0.4); arm(1, 0.3, 0.45, -0.4); torso.rotation.x += 0.15 * w; break;
    }
  }
}
