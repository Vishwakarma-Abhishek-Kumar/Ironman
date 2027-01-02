import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { City, HALF, topAt } from '../world/city.js';
import { ViewRoom } from './viewRoom.js';
import { loadHDR, SKY_FILES, SKY_LIGHT } from '../world/assets.js';
import { Sky, Rain, TIME_PRESETS } from '../world/sky.js';
import { FX } from './fx.js';
import { FlightFx } from './flightFx.js';
import { Player } from './player.js';
import { Projectiles, Enemies, surfacePoint } from './combat.js';
import { Pickups, RingCourse, createMode, DIFFICULTY } from './modes.js';
import { Shield } from './shield.js';
import { Wrecks } from './wrecks.js';
import { Net } from './net.js';
import { Maneuvers } from './maneuvers.js';
import { Tricks } from './tricks.js';
import { Melee } from './melee.js';
import { Abilities } from './abilities.js';
import { Errands } from './errands.js';
import { Driving } from './driving.js';
import { StreetSound } from './streetSound.js';
import { createFinish } from '../world/finish.js';
import { createShade } from '../world/shade.js';
import { createRush } from '../world/rush.js';
import { createFocus } from '../world/focus.js';
import { setUltra, setPlain } from '../world/ultra.js';
import { Mirror } from '../world/mirror.js';
import { SIGHT } from '../world/sight.js';
import { photographTrees } from '../world/vegetation.js';
import { damp, clamp, rand, lerp } from '../core/util.js';

const UP = new THREE.Vector3(0, 1, 0);
const NO_AIR = { amount: 0 };
const SHADOW_HALF = 120; // metres of shadow to each side of the player
const _f = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _r = new THREE.Vector3();
const _near = new THREE.Vector3(), _mid = new THREE.Vector3();
const _c = new THREE.Color();
const NOTHING = new Set();
const _from = new THREE.Vector3();

import { Picker } from './picker.js';
import { Wardrobe } from './wardrobe.js';
import { applyEnvironment, fetchSkies } from '../world/lighting.js';
import { makeStudioEnv } from '../core/studio.js';

export class Game {
  constructor(renderer, audio, input, settings) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    // what Player.update sees while a move has the suit: the look still works, the movement keys do not
    this.still = Object.create(input, {
      forward: { value: 0 }, strafe: { value: 0 }, vertical: { value: 0 }, boost: { value: false }, jump: { value: false },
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
    s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size: SKY_LIGHT }).texture;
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
    this.room = new ViewRoom(this.city, topAt);
    await this.city.build(progress);
    photographTrees(this.renderer);

    this.fx = new FX(s);
    this.fx.wet = (p) => this.city.waterAt(p.x, p.z, p.y);
    this.proj = new Projectiles(s, this.fx, this.audio);
    this.enemies = new Enemies(s, this.fx, this.audio);
    this.pickups = new Pickups(s);
    this.rings = new RingCourse(s);
    this.player = new Player(s, this.fx, this.audio);
    // the armour keeps the studio reflections it was chosen with
    loadHDR(this.renderer, 'studio_small_03_1k.hdr').then((sky) => this.player.setStudio(sky ? sky.env : makeStudioEnv(this.renderer)));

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
    this.driving = new Driving(this);
    this.flightFx = new FlightFx(this);
    this.picker = new Picker(this);
    this.wardrobe = new Wardrobe(this);
    this.moves = [this.errands, this.maneuvers, this.tricks, this.melee, this.abilities];
    // a raised guard takes its share of a hit first, and the ward only counts what gets through
    this.player.absorb = (amount, from) => {
      const left = this.melee.absorb(this.driving.absorb(amount), from);
      return left > 0 ? this.abilities.absorb(left) : 0;
    };

    this.enemies.onKill = (e) => this.handleKill(e);
    this.streetSound = new StreetSound(this);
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

    const { time, weather } = this.settings;
    if (time !== 'day' || weather !== 'clear') await loadHDR(this.renderer, SKY_FILES[time] || SKY_FILES.dusk); // a clear day has a drawn sky
    this.applyEnvironment();
  }

  applyEnvironment() { applyEnvironment(this); }
  fetchSkies() { return fetchSkies(this); }

  applyQuality() {
    const q = this.settings.quality;
    this.sun.castShadow = q !== 'low';
    this.city?.waves.setQuality(this.renderer, q);
    if (this.city && this.city.street) this.city.street.setEnabled(q !== 'low');
    this.city?.setLean?.(q === 'low', this.player?.pos);
    const ultra = q === 'ultra', map = ultra ? 2048 : q === 'high' ? 1536 : 1024;
    setUltra(ultra);
    setPlain(q === 'low');
    if (ultra && this.city) this.mirror ||= new Mirror(this);
    this.mirror?.tag(ultra); // setLean has just put the layers back
    this.sun.shadow.mapSize.set(map, map);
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
    this.runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`; // a mission is paid for once: see progress.js
    this.diffKey = diffKey;
    this.diff = DIFFICULTY[diffKey] || DIFFICULTY.veteran;
    this.score = 0; this.combo = 0; this.comboT = 0; this.mult = 1;
    this.stats = { kills: 0, rings: 0, shards: 0, shots: 0, hits: 0, powers: 0 };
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
  }

  /**
   * Stages the opening scene behind the loading bar, for warmUp to draw once. Without this the first
   * frame after Launch has to build the shaders for shadows, crowds, traffic, street props,
   * drones and effects itself, and the page freezes while it does.
   */
  async stage() {
    this.start('free', 'veteran', this.player.def);
    await this.city.street?.ready;
    const ahead = (x, y, z) => this.player.pos.clone().add(new THREE.Vector3(x, y, z));
    this.enemies.spawnDrone(ahead(-6, 6, -25), false, this.diff);
    this.enemies.spawnDrone(ahead(6, 8, -30), true, this.diff);
    this.rings.build(this.player.pos, this.player.yaw, 3, 8, this.city);
    this.fx.explosion(ahead(0, 3, -20), 1);
    this.fx.rubble(ahead(0, 0, -20), 1, 1);
    this.wrecks.prime(ahead);
    this.net.prime();
    this.driving.prime(ahead);
    for (const flight of [false, true]) (this.rush ||= createRush(this.renderer)).render(this.camera, null, /high|ultra/.test(this.settings.quality) ? 7 : 4, null, flight);
    this.city.waves.prime(this.renderer, this.player.pos);
    this.backstage = true; // nobody is flying yet: the city keeps quiet
    try { this.update(1 / 30); } finally { this.backstage = false; }
    this.flightFx.prime(this.player.pos);
    this.closeUp = 1; // and the lens
  }

  /** Builds the shaders of what stage() has set out. The graphics card may take half a minute the first time: the menu is open meanwhile. It rests while `hold()` says so. */
  async warmUp(hold = () => false) {
    const { renderer, scene, camera } = this, seen = new Set(), busy = new Set();
    const breath = async () => { do await new Promise((r) => setTimeout(r, 16)); while (hold()); };
    // handed over one by one: all at once, nothing on the page would move until the card had been through them
    const meshes = [];
    scene.traverse((o) => { if (o.material && !o.children.length && !seen.has(o.material)) { seen.add(o.material); meshes.push(o); } });
    for (const mesh of meshes) {
      const had = renderer.info.programs.length;
      renderer.compile(mesh, camera, scene);
      if (renderer.info.programs.length === had) continue;
      for (const program of renderer.info.programs.slice(had)) busy.add(program);
      do { // never more than a few ahead of the card, or it could not rest when asked to
        await breath();
        for (const program of busy) if (program.isReady()) busy.delete(program);
      } while (busy.size > 4);
    }
    await renderer.compileAsync(scene, camera).catch(() => {}); // what is left, and until all are there
    // the first look into each holds the page up for a moment: all of them in one go would be seconds
    for (const program of [...renderer.info.programs]) {
      const from = performance.now();
      program.getUniforms(); program.getAttributes();
      if (performance.now() - from > 4) await breath();
    }
    await breath();
    renderer.render(scene, camera); // shadow shaders and uploads only happen on a real draw
    this.finishFrame(); // and the glow builds its own shaders now rather than on the first frame of play
    this.stop();
  }

  /** Builds the shaders a change to or from Ultra needs, without holding up the page while the graphics card does it. */
  async prepare() {
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
  }

  clearWorld() {
    this.wardrobe.reset();
    this.driving.reset();
    for (const move of this.moves) move.reset();
    this.enemies.clear();
    this.proj.clear();
    this.pickups.clear();
    this.rings.clear();
    this.fx.clear();
    this.flightFx.clear();
    this.closeUp = 0; // 1 as he lands a dive slam or falls: Ultra's lens then holds on him alone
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
  movePlayer(dt) {
    const P = this.player;
    const caught = this.net.caught;
    this.net.before(this.input);
    const D = this.driving;
    D.before(dt, this.input);
    this.picker.before(this.input, P.alive && !caught && !D.active && !this.freezePlayer);
    for (const move of this.moves) move.before(dt, caught ? this.bound : D.active ? D.seat : this.input);
    if (this.freezePlayer) {
      P.vel.set(0, 0, 0);
      const fwd = this.input.forward; // allow look only
      P.update(dt, { ...stubInput, takeLook: () => this.input.takeLook() }, this.city, this.settings);
    } else if (D.active) D.move(dt);
    else {
      P.update(dt, caught || this.moves.some((m) => m.locked) ? this.still : this.input, this.city, this.settings);
    }
    for (const move of this.moves) move.after(dt);
    this.net.after(dt);
    if (this.input.boostOn && (!P.alive || D.active || P.netted)) this.input.keepBoost(false);
  }

  update(rawDt) {
    if (!this.running || this.paused) return;
    const dt = Math.min(rawDt, 0.1) * this.timeScale;
    this.clock += dt;
    const P = this.player;

    this.wardrobe.update(dt, this.input);

    // The suit moves in steps of 50 ms at most. A slow frame gets two, rather than the time past the
    // first being dropped, which would put the whole game in slow motion.
    if (dt <= 0.05) this.movePlayer(dt);
    else {
      this.movePlayer(dt / 2);
      const input = this.input, { pressed, altPressed } = input, from = _from.copy(P.prevPos);
      input.pressed = NOTHING; input.altPressed = false; // a key is pressed once
      this.movePlayer(dt / 2);
      input.pressed = pressed; input.altPressed = altPressed;
      P.prevPos.copy(from); // rings and pickups look at the whole way flown
    }

    this.updateCamera(dt);
    if (!this.freezePlayer && !this.net.caught) this.updateWeapons(dt);

    this.enemies.update(dt, { player: P, proj: this.proj, city: this.city, diff: this.diff, time: this.clock });
    this.proj.update(dt, P, this.enemies, this.city);
    this.driving.update(dt);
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

    SIGHT.look(this.camera);
    this.city.people.camera = this.camera; // only the people in view are posed and drawn
    this.city.people.wet = this.settings.weather === 'rain';
    this.city.update(dt, this.clock, this.player.pos);
    this.city.conceal(SIGHT.eye, P.pos, this.sunDir, SHADOW_HALF, this.settings.quality === 'ultra');
    this.city.waves.update(dt, { player: P, camera: this.camera, city: this.city, renderer: this.renderer, rain: this.settings.weather === 'rain' });
    this.flightFx.update(dt);
    this.closeUp = this.player.alive ? Math.max(0, this.closeUp - dt * 1.1) : Math.min(1, this.closeUp + dt * 0.8);
    this.fx.update(dt);
    // Low, and a struggling device on any setting, draws the suit with fewer triangles while the camera is some way off
    P.model?.light?.((this.settings.quality === 'low' || this.city.far < 0.9) && this.camera.position.distanceTo(P.pos) > 2.8 * P.def.build.scale);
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
    this.shadowTurn = ((this.shadowTurn || 0) + 1) % (this.city.far < 0.5 ? 3 : 2); // every third when the game is struggling
    if (P.pos.y < 260 && (!this.shadowTurn || (P.grounded && P.speed > 0.5))) this.sun.shadow.needsUpdate = true;
    this.sun.position.copy(_v).addScaledVector(this.sunDir, 600);
    this.sun.target.position.copy(_v);

    if (!this.backstage) this.audio.engine(P.alive ? P.thrust : 0, this.driving.active ? 0 : P.speed, P.boosting, P.alive, P.grounded); // a car has its own wind
    if (!this.backstage) this.streetSound.update(dt);
    this.picker.show(!this.input.isTouch && P.alive && !this.driving.active && !this.net.caught);
    if (this.hud) this.hud.update(this, dt);
  }

  updateCamera(dt) {
    const P = this.player;
    const sc = P.def.build.scale;
    P.lookDir(_f);
    const speed = P.speed;
    const g = P.groundAmt || 0;
    const D = this.driving.chase; // behind a car there is more to see round
    const dist = D ? D.dist : lerp((3.6 + Math.min(speed, 260) * 0.014) * Math.max(1, sc * 0.9), 3.3 * Math.max(1, sc * 0.85), g);
    const target = _v.copy(P.pos).addScaledVector(UP, D ? D.up : lerp(0.55, 0.75, g) * sc);
    // over-the-shoulder offset on foot
    const side = _r.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(D ? 0 : 0.55 * sc * g);
    target.add(side);
    const desired = _w.copy(target).addScaledVector(_f, -dist).addScaledVector(UP, (D ? D.over : lerp(0.75, 0.35, g) * sc) * (1 - Math.abs(_f.y) * 0.4));
    // kept out of everything solid, moving or not: see viewRoom.js
    const room = this.room, R = 0.35, middle = _mid.copy(P.pos).addScaledVector(UP, D ? D.up : lerp(0.35, 0.6, g) * sc);
    room.look(P.pos, dist + 3);
    const shoulder = _near.copy(target);
    if (desired.y < 0.8) desired.y = 0.8;
    room.place(middle, shoulder, desired, R, sc);
    // smoothing works on the offset from the suit, so the camera can never fall behind or overshoot at speed
    desired.sub(P.pos);
    if (this.snapCamera) { this.camOffset.copy(desired); this.snapCamera = false; }
    else this.camOffset.lerp(desired, 1 - Math.exp(-16 * dt));
    const eye = this.camera.position.copy(P.pos).add(this.camOffset);
    // smoothing can leave it trailing through a slope: ride just over the ground instead
    const buried = this.city.hillAt(eye.x, eye.z) + 0.4 - eye.y;
    if (buried > 0 && buried < 3) eye.y += buried;
    // ...and through a corner, or something has moved into it: in at once, and out again gently
    room.slide(eye, R);
    if (room.pull(shoulder, eye, R) < 1) this.camOffset.subVectors(eye, P.pos);
    const look = target.addScaledVector(_f, 40);
    this.camera.lookAt(look);
    if (P.shake > 0) {
      const s = P.shake * 0.25;
      this.camera.position.x += rand(-s, s); this.camera.position.y += rand(-s, s); this.camera.position.z += rand(-s, s);
    }
    const fovT = 70 + (P.boosting ? 14 : 0) + (D ? D.fov : Math.min(10, speed * 0.04));
    this.camera.fov = damp(this.camera.fov, fovT, 4, dt);
    // depth precision is what stops distant surfaces flickering: push the near plane out as we climb
    // ...but never so far that it slices into the suit
    // ...nor into a wall or a train beside it
    this.camera.near = room.lens(eye, this.camera, Math.max(0.4, Math.min(eye.y / 100, 2.5, this.camOffset.length() * 0.35)));
    this.camera.updateProjectionMatrix();
  }

  /** Point the crosshair is aimed at, with light aim-assist toward enemies near the reticle. */
  computeAim() {
    const cam = this.camera;
    cam.getWorldDirection(_camDir);
    // a thumb is less exact than a mouse: by touch, a shot finds its mark from further off
    let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(this.input.isTouch ? 9 : 4.5));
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
    const from = cam.position.clone().addScaledVector(_camDir, this.camOffset.length() + (this.driving.ride ? 3 : 1.5));
    // someone under the crosshair is what the shot goes to, or a vehicle, ahead of it if it is moving
    const onto = (end) => {
      const point = this.city.people?.strike(from, end)?.point, met = this.wrecks.strike(from, end, 0.35, this.driving.garage.driven);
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
    const inp = this.driving.active ? this.driving.seat : this.input;
    this.fireCd -= dt;
    this.missileCd = Math.max(this.missileCd - dt, this.abilities.cd.salvo); // the HUD's missile light
    const aim = this.computeAim();
    this.aim = aim;
    if (!P.alive) return;
    P.model.root.updateMatrixWorld(true);
    // a shot asked for is held the few frames it takes the arm to come up, so that a tap still fires
    if (inp.fire) this.pending = true;
    else if (this.abilities.gunT <= 0) this.pending = false;
    if (this.pending && this.abilities.armed && this.fireCd <= 0 && !this.abilities.carrying) {
      this.pending = false;
      this.fireCd = P.stats.fireRate / (P.free ? 1.5 : 1);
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
      P.energy -= 6 * P.thrift;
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
    this.city.lights?.update(this.renderer, this.camera);
    this.drawFrame(this.camera);
    this.finishFrame();
  }

  /** The world as `camera` sees it; on Ultra what the water and the puddles mirror is drawn first. */
  drawFrame(camera) {
    const { scene, renderer } = this;
    const first = this.settings.quality === 'ultra' && this.mirror?.render(renderer, scene, camera, this.settings.weather === 'rain');
    if (first) scene.matrixWorldAutoUpdate = false; // everything has just been put in its place
    renderer.render(scene, camera);
    scene.matrixWorldAutoUpdate = true;
  }

  /** High and Ultra: the glow and vignette, laid over the frame just drawn, with the corner shade under them; and Ultra's lit air and lens. */
  finishFrame(camera = this.camera) {
    const q = this.settings.quality;
    if (q !== 'high' && q !== 'ultra') { this.blur(camera, 4); return; }
    this.shade ||= createShade(this.renderer);
    if (q === 'high') this.shade.render(camera, this.sun, NO_AIR);
    else {
      const { time, weather } = this.settings, lit = this.airGlow ||= { color: new THREE.Color(), way: this.sunDir, amount: 0 };
      // screen colours, as the haze is; no brighter than the glow pass lets by
      if (time === 'night') lit.color.setRGB(0.3, 0.37, 0.52); else if (time === 'dusk') lit.color.setRGB(0.88, 0.6, 0.42); else lit.color.setRGB(0.94, 0.76, 0.5);
      lit.way = this.sunDir;
      // the shadow map is not kept up from high above
      lit.amount = (time === 'night' ? 0.35 : 1) * (weather === 'clear' ? 1 : 0.4) * clamp((255 - this.player.pos.y) / 80, 0, 1);
      this.shade.render(camera, this.sun, lit);
      if (this.closeUp > 0.02 && camera === this.camera) (this.focus ||= createFocus(this.renderer)).render(camera, camera.position.distanceTo(this.player.pos), this.closeUp, this.shade.depths);
    }
    this.blur(camera, 7);
    this.glow ||= createFinish(this.renderer);
    this.glow.render();
  }

  /** The street rushing past while he drives fast, on every setting, and the city while he flies fast, on all but Low; a machine that is struggling goes without. */
  blur(camera, looks) {
    const motion = camera === this.camera && !this.struggling && (this.driving.motion || (this.settings.quality !== 'low' && this.flightFx.motion));
    if (motion) (this.rush ||= createRush(this.renderer)).render(camera, motion, looks, /high|ultra/.test(this.settings.quality) ? this.shade.depths : null);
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
