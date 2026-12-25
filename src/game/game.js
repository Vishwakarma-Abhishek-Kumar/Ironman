import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { City, HALF } from '../world/city.js';
import { loadHDR, SKY_FILES } from '../world/assets.js';
import { Sky, Rain, TIME_PRESETS } from '../world/sky.js';
import { FX } from './fx.js';
import { Player } from './player.js';
import { Projectiles, Enemies, surfacePoint } from './combat.js';
import { Pickups, RingCourse, createMode, MODES, DIFFICULTY } from './modes.js';
import { Shield } from './shield.js';
import { Wrecks } from './wrecks.js';
import { Net } from './net.js';
import { Maneuvers } from './maneuvers.js';
import { Tricks } from './tricks.js';
import { Melee } from './melee.js';
import { Abilities } from './abilities.js';
import { Errands } from './errands.js';
import { createFinish } from '../world/finish.js';
import { damp, clamp, rand, lerp } from '../core/util.js';

const UP = new THREE.Vector3(0, 1, 0);
const SHADOW_HALF = 120; // metres of shadow to each side of the player
const _f = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _r = new THREE.Vector3();
const _near = new THREE.Vector3();
const _c = new THREE.Color();

import { applyEnvironment } from '../world/lighting.js';
import { makeStudioEnv } from '../core/studio.js';

export class Game {
  constructor(renderer, audio, input, settings) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    // what Player.update sees while a move has the suit: the look still works, the movement keys do not
    this.still = Object.create(input, {
      forward: { value: 0 }, strafe: { value: 0 }, vertical: { value: 0 }, boost: { value: false },
      rollLeft: { value: false }, rollRight: { value: false }, takeLook: { value: () => input.takeLook() },
    });
    this.settings = settings;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.4, 6000);
    this.camOffset = new THREE.Vector3();
    this.clock = 0;
    this.running = false;
    this.paused = false;
    this.score = 0;
    this.hud = null;
    this.onFinish = null;
    this.timeScale = 1;
  }

  async init(progress) {
    const s = this.scene;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.8);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -SHADOW_HALF; sc.right = SHADOW_HALF; sc.top = SHADOW_HALF; sc.bottom = -SHADOW_HALF; sc.near = 10; sc.far = 1400;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    s.add(this.sun, this.sun.target);

    this.sky = new Sky(s);
    this.rain = new Rain(s);
    this.fog = new THREE.Fog(0x334455, 200, 1800);
    s.fog = this.fog;

    this.city = new City(s, 1337);
    await this.city.build(progress);

    this.fx = new FX(s);
    this.proj = new Projectiles(s, this.fx, this.audio);
    this.enemies = new Enemies(s, this.fx, this.audio);
    this.pickups = new Pickups(s);
    this.rings = new RingCourse(s);
    this.player = new Player(s, this.fx, this.audio);
    // the armour keeps the studio reflections it was chosen with
    loadHDR(this.renderer, 'studio_small_03_2k.hdr').then((sky) => this.player.setStudio(sky ? sky.env : makeStudioEnv(this.renderer)));

    this.wrecks = this.proj.wrecks = new Wrecks(this);
    this.net = new Net(this);
    // what the moves see while a net has the suit: no key does anything but tear at it
    this.bound = Object.create(this.still, {
      fire: { value: false }, missile: { value: false }, mouseAlt: { value: false }, altPressed: { value: false },
      down: { value: () => false }, hit: { value: () => false }, pressed: { value: new Set() }, keys: { value: new Set() },
    });

    // the flight manual's moves, in the order they read their keys
    this.maneuvers = new Maneuvers(this);
    this.tricks = new Tricks(this);
    this.melee = new Melee(this);
    this.abilities = new Abilities(this);
    this.errands = new Errands(this); // first, so that an open menu gets the number keys
    this.moves = [this.errands, this.maneuvers, this.tricks, this.melee, this.abilities];
    // a raised guard takes its share of a hit first, and the ward only counts what gets through
    this.player.absorb = (amount, from) => {
      const left = this.melee.absorb(amount, from);
      return left > 0 ? this.abilities.absorb(left) : 0;
    };

    this.enemies.onKill = (e) => this.handleKill(e);
    this.city.others = () => this.enemies.list;
    this.city.onSplash = (x, z, power) => {
      this.fx.splash(x, z, power);
      const near = 1 - Math.hypot(x - this.player.pos.x, z - this.player.pos.z) / 260;
      if (near > 0) this.audio.splash(power * near);
    };
    this.shield = new Shield(this);
    this.proj.onCivilian = (count) => this.shield.offence(count);
    this.proj.onPlayerHit = () => { if (this.hud) this.hud.damageFlash(); };
    this.proj.onBlast = (at) => { const near = 1 - at.distanceTo(this.player.pos) / 70; if (near > 0) this.player.shake = Math.max(this.player.shake, near * 1.1); };

    await loadHDR(this.renderer, SKY_FILES[this.settings.time] || SKY_FILES.dusk);
    this.applyEnvironment();
  }

  applyEnvironment() { applyEnvironment(this); }

  applyQuality() {
    const q = this.settings.quality;
    this.sun.castShadow = q !== 'low';
    this.city?.waves.setQuality(this.renderer, q);
    if (this.city && this.city.street) this.city.street.setEnabled(q !== 'low');
    this.sun.shadow.mapSize.set(q === 'high' ? 1536 : 1024, q === 'high' ? 1536 : 1024);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.needsUpdate = true; // the new map is empty until drawn, even while paused
  }

  // ------------------------------------------------------------
  start(modeId, diffKey, suitDef) {
    this.clearWorld();
    if (!this.player.def || this.player.def.id !== suitDef.id) this.player.setSuit(suitDef);
    const plaza = this.city.plaza || { x: 0, z: 0 };
    this.player.reset(new THREE.Vector3(plaza.x, 1.5 * suitDef.build.scale, plaza.z + 10), Math.PI * 0.25);
    this.player.model.setFlamesVisible(true);
    this.modeId = modeId;
    this.diffKey = diffKey;
    this.diff = DIFFICULTY[diffKey] || DIFFICULTY.veteran;
    this.score = 0; this.combo = 0; this.comboT = 0; this.mult = 1;
    this.stats = { kills: 0, rings: 0, shards: 0, shots: 0, hits: 0 };
    this.fireCd = 0; this.missileCd = 0; this.pending = false;
    this.lock = null; this.deathT = 0; this.ended = false; this.freezePlayer = false;
    this.timeScale = 1;
    this.running = true; this.paused = false;
    this.mode = createMode(modeId, this, diffKey);
    this.snapCamera = true;
    if (this.hud) this.hud.reset(this);
    this.mode.start();
    this.pickups.powerT = 0;
    this.pickups.keepPower(0, this.player.pos, this.city);
    this.audio.playMusic(MODES.find((m) => m.id === modeId).music);
  }

  /**
   * Stages the opening scene behind the loading bar and draws it once. Without this the first
   * frame after Launch has to build the shaders for shadows, crowds, traffic, street props,
   * drones and effects itself, and the page freezes while it does.
   */
  async warmUp() {
    this.start('free', 'veteran', this.player.def);
    await this.city.street?.ready;
    const ahead = (x, y, z) => this.player.pos.clone().add(new THREE.Vector3(x, y, z));
    this.enemies.spawnDrone(ahead(-6, 6, -25), false, this.diff);
    this.enemies.spawnDrone(ahead(6, 8, -30), true, this.diff);
    this.rings.build(this.player.pos, this.player.yaw, 3, 8, this.city);
    this.fx.explosion(ahead(0, 3, -20), 1);
    this.wrecks.prime(ahead);
    this.net.prime();
    this.city.waves.prime(this.renderer, this.player.pos);
    this.update(1 / 30);
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    this.renderer.render(this.scene, this.camera); // shadow shaders and uploads only happen on a real draw
    this.finishFrame(); // and the glow builds its own shaders now rather than on the first frame of play
    this.stop();
  }

  clearWorld() {
    for (const move of this.moves) move.reset();
    this.enemies.clear();
    this.proj.clear();
    this.pickups.clear();
    this.rings.clear();
    this.fx.clear();
    this.city.waves.clear();
    this.wrecks.reset();
    this.shield.reset();
    this.net.reset();
    for (const person of [...(this.city.people?.people || []), ...(this.city.people?.life.people || [])]) person.down = person.flee = person.meet = null;
  }

  stop() {
    this.running = false;
    this.clearWorld();
    this.audio.engine(0, 0, false, false);
  }

  banner(title, sub) { if (this.hud) this.hud.banner(title, sub); }
  flashSub(text) { if (this.hud) this.hud.flash(text); }

  addScore(base, label) {
    const pts = Math.round(base);
    this.score += pts;
    if (this.hud) this.hud.popScore(pts, label);
  }

  handleKill(e) {
    this.stats.kills++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 3.2;
    this.mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 2));
    this.addScore(e.score * this.mult);
    if (this.mode.onKill && !e.shield) this.mode.onKill(e);
    const chance = this.player.hp < this.player.stats.maxHp * 0.5 ? 0.3 : 0.12;
    if (Math.random() < chance) this.pickups.add('repair', e.pos.clone().setY(Math.max(e.pos.y, 6)));
    if (this.hud) this.hud.hitMarker(true);
    // an armoured truck leaves a wreck too: the van it is built on, in its own blue
    if (e.type === 'truck') this.wrecks.launch({ x: e.pos.x, y: e.pos.y, z: e.pos.z, yaw: e.mesh.rotation.y, type: 2, color: _c.set(0x18233a), scale: 1.2 }, rand(-2, 2), rand(-2, 2));
  }

  finish(win, reason) {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    const res = this.mode.results(win);
    if (!win && reason) res.title = reason;
    res.score = this.score;
    res.modeId = this.modeId;
    res.diffKey = this.diffKey;
    res.stats.unshift(['SCORE', this.score.toLocaleString()]);
    res.stats.push(['DISTANCE', `${(this.player.distance / 1000).toFixed(2)} KM`]);
    res.stats.push(['TOP SPEED', `${Math.round(this.player.topSpeed * 3.6)} KM/H`]);
    if (this.stats.shots) res.stats.push(['ACCURACY', `${Math.round((this.stats.hits / this.stats.shots) * 100)}%`]);
    res.raw = { ...this.stats, distance: this.player.distance, time: this.player.time };
    if (win) this.audio.win(); else this.audio.lose();
    this.audio.engine(0, 0, false, false);
    setTimeout(() => this.onFinish && this.onFinish(res), win ? 900 : 300);
  }

  // ------------------------------------------------------------
  update(rawDt) {
    if (!this.running || this.paused) return;
    const dt = Math.min(rawDt, 0.05) * this.timeScale;
    this.clock += dt;
    const P = this.player;

    const caught = this.net.caught;
    this.net.before(this.input);
    for (const move of this.moves) move.before(dt, caught ? this.bound : this.input);
    if (this.freezePlayer) {
      P.vel.set(0, 0, 0);
      const fwd = this.input.forward; // allow look only
      P.update(dt, { ...stubInput, takeLook: () => this.input.takeLook() }, this.city, this.settings);
    } else {
      P.update(dt, caught || this.moves.some((m) => m.locked) ? this.still : this.input, this.city, this.settings);
    }
    for (const move of this.moves) move.after(dt);
    this.net.after(dt);

    this.updateCamera(dt);
    if (!this.freezePlayer && !this.net.caught) this.updateWeapons(dt);

    this.enemies.update(dt, { player: P, proj: this.proj, city: this.city, diff: this.diff, time: this.clock });
    this.proj.update(dt, P, this.enemies, this.city);
    this.wrecks.update(dt);
    this.shield.update(dt);
    this.net.update(dt);
    this.pickups.update(dt, P, (p) => {
      if (p.type === 'repair') { P.heal(P.stats.maxHp * 0.35); this.audio.pickup(); this.banner('', 'ARMOR REPAIRED'); }
      else if (p.type === 'power') {
        P.energy = Math.min(P.stats.maxEnergy, P.energy + P.stats.maxEnergy * 0.45);
        this.audio.pickup(); this.banner('', 'POWER CELL COLLECTED');
      } else { this.stats.shards++; this.audio.chime(); }
      if (this.mode.onPickup) this.mode.onPickup(p);
    });
    this.mode.update(dt);
    this.pickups.keepPower(dt, P.pos, this.city);

    this.comboT -= dt;
    if (this.comboT <= 0) { this.combo = 0; this.mult = 1; }

    if (!P.alive && !this.ended) {
      this.deathT += rawDt;
      this.timeScale = 0.4;
      if (this.deathT > 1.6) { this.timeScale = 1; this.finish(false, 'SUIT OFFLINE'); }
    }

    this.city.people.camera = this.camera; // only the people in view are posed and drawn
    this.city.update(dt, this.clock, this.player.pos);
    this.city.waves.update(dt, { player: P, camera: this.camera, city: this.city, renderer: this.renderer, rain: this.settings.weather === 'rain' });
    this.fx.update(dt);
    this.rain.update(dt, this.camera);
    this.sky.follow(this.camera);
    // keep the shadow frustum on the player
    // moved in whole shadow-map texels, so that shadow edges hold still instead of shimmering
    const texel = (SHADOW_HALF * 2) / this.sun.shadow.mapSize.x;
    const across = _r.crossVectors(this.sunDir, UP).normalize(), along = _w.crossVectors(across, this.sunDir);
    const a = P.pos.dot(across), b = P.pos.dot(along);
    _v.copy(P.pos).addScaledVector(across, Math.round(a / texel) * texel - a).addScaledVector(along, Math.round(b / texel) * texel - b);
    // The shadow map is redrawn every other frame, and not at all from high up. While walking it is
    // every frame, or the shadow of your own feet would lag behind them.
    this.sun.shadow.autoUpdate = false;
    this.shadowTurn = !this.shadowTurn;
    if (P.pos.y < 260 && (this.shadowTurn || (P.grounded && P.speed > 0.5))) this.sun.shadow.needsUpdate = true;
    this.sun.position.copy(_v).addScaledVector(this.sunDir, 600);
    this.sun.target.position.copy(_v);

    this.audio.engine(P.alive ? P.thrust : 0, P.speed, P.boosting, P.alive);
    if (this.hud) this.hud.update(this, dt);
  }

  updateCamera(dt) {
    const P = this.player;
    const sc = P.def.build.scale;
    P.lookDir(_f);
    const speed = P.speed;
    const g = P.groundAmt || 0;
    const dist = lerp((3.6 + Math.min(speed, 260) * 0.014) * Math.max(1, sc * 0.9), 3.3 * Math.max(1, sc * 0.85), g);
    const target = _v.copy(P.pos).addScaledVector(UP, lerp(0.55, 0.75, g) * sc);
    // over-the-shoulder offset on foot
    const side = _r.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(0.55 * sc * g);
    target.add(side);
    const desired = _w.copy(target).addScaledVector(_f, -dist).addScaledVector(UP, lerp(0.75, 0.35, g) * sc * (1 - Math.abs(_f.y) * 0.4));
    // camera collision
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const qx = target.x + (desired.x - target.x) * t, qy = target.y + (desired.y - target.y) * t, qz = target.z + (desired.z - target.z) * t;
      if (this.city.pointInside({ x: qx, y: qy, z: qz })) {
        const k = Math.max(0.12, t - 0.12);
        desired.set(target.x + (desired.x - target.x) * k, target.y + (desired.y - target.y) * k, target.z + (desired.z - target.z) * k);
        break;
      }
    }
    if (desired.y < 0.8) desired.y = 0.8;
    // smoothing works on the offset from the suit, so the camera can never fall behind or overshoot at speed
    desired.sub(P.pos);
    if (this.snapCamera) { this.camOffset.copy(desired); this.snapCamera = false; }
    else this.camOffset.lerp(desired, 1 - Math.exp(-16 * dt));
    this.camera.position.copy(P.pos).add(this.camOffset);
    // smoothing can leave it trailing through a slope: ride just over the ground instead
    const buried = this.city.hillAt(this.camera.position.x, this.camera.position.z) + 0.4 - this.camera.position.y;
    if (buried > 0 && buried < 3) this.camera.position.y += buried;
    // ...and through a corner: go straight to the clear spot found above
    if (this.city.pointInside(this.camera.position) && !this.city.pointInside(_near.copy(P.pos).add(desired))) {
      this.camOffset.copy(desired);
      this.camera.position.copy(_near);
    }
    const look = target.addScaledVector(_f, 40);
    this.camera.lookAt(look);
    if (P.shake > 0) {
      const s = P.shake * 0.25;
      this.camera.position.x += rand(-s, s); this.camera.position.y += rand(-s, s); this.camera.position.z += rand(-s, s);
    }
    const fovT = 70 + (P.boosting ? 14 : 0) + Math.min(10, speed * 0.04);
    this.camera.fov = damp(this.camera.fov, fovT, 4, dt);
    // depth precision is what stops distant surfaces flickering: push the near plane out as we climb
    // ...but never so far that it slices into the suit
    this.camera.near = Math.max(0.4, Math.min(this.camera.position.y / 100, 2.5, this.camOffset.length() * 0.35));
    this.camera.updateProjectionMatrix();
  }

  /** Point the crosshair is aimed at, with light aim-assist toward enemies near the reticle. */
  computeAim() {
    const cam = this.camera;
    cam.getWorldDirection(_camDir);
    let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(4.5));
    let lock = null, lockDot = Math.cos(THREE.MathUtils.degToRad(15));
    for (const e of this.enemies.list) {
      if (!e.alive) continue;
      _v.subVectors(e.pos, cam.position);
      const d = _v.length();
      if (d > 480) continue;
      _v.divideScalar(d);
      const dot = _v.dot(_camDir);
      if (dot > bestDot) { bestDot = dot; best = e; }
      if (dot > lockDot && d < 450) { lockDot = dot; lock = e; }
    }
    if (this.melee.focus) lock = this.melee.focus; // Tab holds its choice
    if (lock !== this.lock) { if (lock) this.audio.lock(); this.lock = lock; }
    if (best) {
      // lead the target so bolts arrive where it will be
      const t = best.pos.distanceTo(this.player.pos) / 330;
      const point = best.pos.clone();
      if (best.vel) point.addScaledVector(best.vel, t);
      return { point, target: best };
    }
    // walk the sight line to the first thing it meets, starting just past the suit
    const from = cam.position.clone().addScaledVector(_camDir, this.camOffset.length() + 1.5);
    // someone under the crosshair is what the shot goes to, or a vehicle, ahead of it if it is moving
    const onto = (end) => {
      const point = this.city.people?.strike(from, end)?.point, met = this.wrecks.strike(from, end, 0.35);
      if (!met || (point && from.distanceToSquared(point) < from.distanceToSquared(met.point))) return point && { point, target: null };
      if (met.car) met.point.addScaledVector(met.car.velocity(_v), met.point.distanceTo(this.player.pos) / 330);
      return { point: met.point, target: null, car: met.car };
    };
    const p = from.clone();
    for (let t = 0; t < 500; t += 4) {
      const last = from.clone().addScaledVector(_camDir, Math.max(0, t - 4));
      p.copy(from).addScaledVector(_camDir, t);
      if (this.city.pointInside(p, true)) {
        const at = surfacePoint(this.city, last, p, new THREE.Vector3());
        return onto(at) || { point: at, target: null };
      }
    }
    return onto(p) || { point: p, target: null };
  }

  updateWeapons(dt) {
    const P = this.player;
    const inp = this.input;
    this.fireCd -= dt;
    this.missileCd = Math.max(this.missileCd - dt, this.abilities.cd.salvo); // the HUD's missile light
    const aim = this.computeAim();
    this.aim = aim;
    if (!P.alive) return;
    P.model.root.updateMatrixWorld(true);
    // a shot asked for is held the few frames it takes the arm to come up, so that a tap still fires
    if (inp.fire) this.pending = true;
    else if (this.abilities.gunT <= 0) this.pending = false;
    if (this.pending && this.abilities.armed && this.fireCd <= 0 && P.energy >= 0.5 && !this.abilities.carrying) {
      this.pending = false;
      this.fireCd = P.stats.fireRate;
      P.energy = Math.max(0, P.energy - 0.4);
      this.abilities.kick = 1;
      const origin = P.model.palms[1].getWorldPosition(new THREE.Vector3()); // the right palm, every time
      const dir = aim.point.clone().sub(origin).normalize();
      this.proj.spawn({ owner: 'player', pos: origin, dir, speed: 330, damage: P.stats.boltDamage, color: P.def.colors.glow, life: 1.7 });
      this.stats.shots++;
      if (aim.target || aim.car) this.stats.hits++;
      _c.set(P.def.colors.glow).multiplyScalar(2.5);
      this.fx.emit(origin.x, origin.y, origin.z, dir.x * 10, dir.y * 10, dir.z * 10, _c, 0.12, 1.4, 4);
      this.audio.zap();
    }
    if (inp.missile && this.missileCd <= 0 && P.energy >= 6) {
      this.missileCd = 2.4;
      P.energy -= 6;
      // out of the shoulder, alternating sides, with a small hop before it settles on its course
      const k = P.def.build.scale;
      this.missileSide = -(this.missileSide || -1);
      const side = new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(this.missileSide);
      const origin = P.pos.clone().addScaledVector(UP, 0.75 * k).addScaledVector(side, 0.36 * k);
      const dir = aim.point.clone().sub(origin);
      const hop = dir.length() > 30 ? 1 : 0;
      dir.normalize().addScaledVector(UP, 0.1 * hop).addScaledVector(side, 0.08 * hop);
      this.proj.spawn({ owner: 'player', kind: 'missile', pos: origin, dir, aim: aim.point, speed: 70, damage: P.stats.missileDamage, splash: 14, target: this.melee.focus || aim.car || this.lock, color: 0xffb347, life: 5 });
      for (let i = 0; i < 4; i++) this.fx.smoke.puff(origin, -dir.x * rand(2, 9) + side.x * rand(0, 3), rand(-1, 2), -dir.z * rand(2, 9) + side.z * rand(0, 3), 0.55, rand(0.35, 0.7), 0.2, 1.1, 0.22);
      _c.setRGB(4, 2.4, 1);
      this.fx.emit(origin.x, origin.y, origin.z, 0, 0, 0, _c, 0.08, 2.2, 0);
      this.audio.missile();
    }
  }

  render(composer) {
    if (composer) return composer.render();
    this.renderer.render(this.scene, this.camera);
    this.finishFrame();
  }

  /** High quality only: the glow and vignette, laid over the frame just drawn. */
  finishFrame() {
    if (this.settings.quality !== 'high') return;
    this.glow ||= createFinish(this.renderer);
    this.glow.render();
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.fx) this.fx.setScale(h);
  }
}

const stubInput = {
  forward: 0, strafe: 0, vertical: 0, boost: false, fire: false, missile: false, rollLeft: false, rollRight: false,
  takeLook: () => [0, 0],
};
