// The moves on the flight manual's 'Flight' tab: thrusters off, above the clouds, the pier and plaza
// jumps, the rooftop launch, air brake, drift, air dash and the hero landing.
// Each frame: before(dt, input), player.update() (no movement input while `locked`), after(dt).
import * as THREE from 'three';
import { clamp, damp, angleDiff, rand } from '../core/util.js';
import { SHORE, CEILING, deckAt } from '../world/city.js';

const GRAVITY = 24, TERMINAL = 58;
const HURT_FALL = 70;            // only landings faster than this hurt, so a plain free-fall never does
const WATER_Y = -0.35;           // where the soles ride over water, as in player.js
const CLOUD_LINE = 430, CLOUD_TOP = CEILING - 70;
const LAUNCH_HOLD = 0.6, LAUNCH_ROOF = 20;
const BRAKE_SPEED = 140 / 3.6;
const DRIFT_SPEED = 25;
const DASH_TIME = 0.28, DASH_CD = 2.5; // as long as the reversal's
const KNEEL_MIN = 3, KNEEL_MAX = 25, KNEEL_HOLD = 1;

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = { x: 0, y: 0, z: 0 };
const RING = new THREE.Color(0.5, 0.75, 1.1); // the air giving way

const footOf = (P) => 0.98 * P.def.build.scale;
/** Moves joint.rotation[axis] towards `to` by the weight w. */
const turn = (joint, axis, to, w) => { joint.rotation[axis] += (to - joint.rotation[axis]) * w; };

export class Maneuvers {
  constructor(game) {
    this.game = game;
    this.w = { fall: 0, climb: 0, charge: 0, brake: 0, drift: 0, dash: 0, kneel: 0 }; // pose weights
    this.reset();
  }

  reset() {
    this.cancel();
    this.clearPose();
    this.held = false;
    this.lastYaw = null;
    this.game.dashCd = 0;
  }

  /** True while a move has the controls. */
  get locked() { return this.off || !!this.climb || this.charge > 0 || !!this.kneel; }

  /** A trick or a melee move is flying the suit: brake, drift and dash keep their hands off. */
  get busy() { return !!(this.game.tricks?.locked || this.game.melee?.move || this.game.abilities?.locked); }

  cancel() {
    this.off = false; this.fallV = 0; this.recover = 0;
    this.climb = null; this.charge = 0; this.braking = false; this.noBrake = 0;
    this.drift = null; this.dash = null; this.kneel = null; this.cHold = -1;
  }

  clearPose() {
    for (const k in this.w) this.w[k] = 0;
    // animate() resets every joint the poses use except the head's tilt
    if (this.bowed) { const m = this.game.player?.model; if (m) m.joints.head.rotation.x = 0; this.bowed = false; }
  }

  // ------------------------------------------------------------ before the player moves
  before(dt, input) {
    const g = this.game, P = g.player;
    g.dashCd = Math.max(0, (g.dashCd || 0) - dt);
    if (!P?.model) return;
    const forward = input.forward, strafe = input.strafe, boost = input.boost;
    const moving = Math.abs(forward) + Math.abs(strafe) + Math.abs(input.vertical) > 0.05 || boost;
    const released = this.held && !moving;
    this.held = moving;
    const yawRate = this.lastYaw === null || dt <= 0 ? 0 : angleDiff(this.lastYaw, P.yaw) / dt;
    this.lastYaw = P.yaw;
    this.y0 = P.pos.y; this.e0 = P.energy;
    if (!P.alive || g.freezePlayer) { this.cancel(); return; }

    if (input.hit('KeyG')) { this.toPier(); return; }
    if (input.hit('KeyI') || input.hit('Home')) { this.toHome(); return; }
    if (input.hit('KeyF') && (this.off || !this.busy)) this.toggleThrusters();
    if (input.hit('Digit7')) this.startClimb();
    if (input.hit('KeyB')) this.startDash();

    this.noBrake -= dt;
    this.chargeLaunch(dt, forward, boost);
    this.watchKneel(dt, input, forward, strafe, boost);
    this.runDrift(dt, input, strafe, yawRate);
    this.runBrake(dt, input, moving, released);

    if (this.recover > 0) { this.recover -= dt; P.vel.y = damp(P.vel.y, 0, 12, dt); }
    // scripted vertical movement is applied in after(), so update() never sees a fall to punish
    if (this.off) P.vel.y = 0;
    if (this.climb || this.kneel) P.vel.set(0, 0, 0);
    if (this.dash) {
      const D = this.dash, want = D.speed * dt;
      const room = this.clearAhead(D.dir, want);
      D.blocked = room < want;
      D.now = dt > 0 ? room / dt : 0;
      P.vel.copy(D.dir).multiplyScalar(D.now);
      P.fly = 1; // lifts update()'s cap on vertical speed
    }
  }

  toggleThrusters() {
    const P = this.game.player;
    if (this.off) {
      this.off = false;
      this.recover = 0.6;
      P.vel.y = this.fallV;
      P.shake += 0.3;
      this.game.audio.roll();
      this.sparks(14);
    } else if (!P.grounded && !P.leap && !P.powerless) {
      this.cancel();
      this.off = true;
      this.fallV = Math.min(P.vel.y, 25);
      this.game.audio.click();
    }
  }

  chargeLaunch(dt, forward, boost) {
    const P = this.game.player;
    // roofs only: on the ground of a hill, W + Shift is an ordinary run
    const feet = P.pos.y - footOf(P), roof = feet > LAUNCH_ROOF && feet > this.game.city.hillAt(P.pos.x, P.pos.z) + 2;
    const ready = P.grounded && !this.kneel && roof && forward > 0.5 && boost && P.energy > 0;
    if (!ready) { this.charge = 0; return; }
    if (!this.charge) this.game.audio.charge(LAUNCH_HOLD);
    this.charge += dt;
    P.shake = Math.max(P.shake, 0.2 * Math.min(1, this.charge / LAUNCH_HOLD));
    if (this.charge < LAUNCH_HOLD - 1e-6) return;
    this.charge = 0;
    this.noBrake = 0.8;
    P.pitch = Math.max(P.pitch, 0.4); // boost follows the camera: look up, or it drives back into the roof
    P.lookDir(_d);
    P.grounded = false;
    P.fly = 1;
    P.vel.copy(_d).multiplyScalar(Math.max(60, P.stats.maxSpeed));
    P.shake = Math.min(1.5, P.shake + 0.9);
    this.dust(P.pos.y - footOf(P), 26, 9);
    this.ring(P.pos.y - footOf(P), 9);
    this.sparks(30);
    this.game.audio.boom(0.7);
    this.game.audio.missile();
  }

  watchKneel(dt, input, forward, strafe, boost) {
    const P = this.game.player, city = this.game.city;
    const calm = !P.grounded && !this.off && !this.climb && !this.dash && !this.kneel && !P.powerless && !this.busy
      && Math.abs(forward) < 0.05 && Math.abs(strafe) < 0.05 && !boost && !input.fire;
    if (!calm) { this.cHold = -1; return; }
    const height = P.pos.y - footOf(P) - city.heightAt(P.pos.x, P.pos.z, P.pos.y);
    if (input.hit('KeyC') && P.speed < 9 && height >= KNEEL_MIN && height <= KNEEL_MAX) this.cHold = 0;
    if (this.cHold < 0) return;
    if (!input.down('KeyC')) { this.cHold = -1; return; } // a tap only dips
    this.cHold += dt;
    if (this.cHold < 0.15) return;
    this.cHold = -1;
    const { x, y, z } = P.pos;
    const ground = city.heightAt(x, z, y);
    const street = !city.waterAt(x, z, 0) && (ground < 0.5 || Math.abs(ground - deckAt(x, z)) < 0.01);
    if (!street) return;
    this.cancel();
    this.kneel = { down: false, v: 10, t: 0 };
    this.game.audio.roll();
  }

  runDrift(dt, input, strafe, yawRate) {
    const P = this.game.player;
    const alt = input.down('AltLeft', 'AltRight');
    const can = !P.grounded && !this.off && !this.climb && !this.dash && !this.kneel && !P.powerless && !this.busy;
    let D = this.drift;
    if (!D) {
      const turning = Math.abs(strafe) > 0.1 || Math.abs(yawRate) > 0.7;
      if (!alt || !can || !turning || P.speed < DRIFT_SPEED) return;
      D = this.drift = { v: P.vel.clone(), t: 0, side: 0 };
      this.braking = false;
      this.game.audio.roll();
    }
    if (!can || D.v.length() < 12) { this.drift = null; return; }
    if (!alt) {
      // boost out along the new heading, harder the longer it was held
      this.drift = null;
      if (D.t < 0.35) return;
      const speed = Math.min(D.v.length() + 15 + 30 * Math.min(D.t, 1.5), P.stats.maxSpeed * 2.1);
      P.lookDir(_d);
      P.vel.copy(_d).multiplyScalar(speed);
      P.fly = 1;
      P.shake = Math.min(1.5, P.shake + 0.5);
      this.noBrake = 1;
      this.sparks(30);
      this.game.audio.missile();
      return;
    }
    D.t += dt;
    P.yaw -= strafe * 1.3 * dt; // the nose swings round faster than usual...
    const speed = D.v.length() * Math.exp(-0.22 * dt);
    _d.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)).multiplyScalar(speed);
    D.v.lerp(_d, 1 - Math.exp(-0.9 * dt)).setY(D.v.y * Math.exp(-3 * dt)).setLength(speed); // ...than the path does
    D.side = Math.sign(Math.sin(angleDiff(Math.atan2(-D.v.x, -D.v.z), P.yaw))) || D.side;
    P.vel.copy(D.v);
  }

  runBrake(dt, input, moving, released) {
    const P = this.game.player;
    const can = !P.grounded && !this.off && !this.climb && !this.dash && !this.drift && !this.kneel && !P.powerless && !P.leap && !(P.rollT > 0) && !this.busy;
    // any new key hands control straight back
    if (!can || moving || input.pressed?.size) { this.braking = false; return; }
    if (released && this.noBrake <= 0 && P.speed > BRAKE_SPEED) {
      this.braking = true;
      P.shake = Math.min(1.5, P.shake + 0.35);
      this.game.audio.roll();
    }
    if (!this.braking) return;
    P.vel.multiplyScalar(Math.exp(-5 * dt));
    P.fly = damp(P.fly, 0, 6, dt);
    if (P.speed < 3) this.braking = false;
  }

  startDash() {
    const g = this.game, P = g.player;
    if (this.off || this.kneel || this.busy || P.grounded || P.powerless || g.dashCd > 0 || P.energy < 5) return;
    this.cancel();
    g.dashCd = DASH_CD;
    P.energy -= 5;
    const dir = P.lookDir(new THREE.Vector3());
    // skimming the ground, a dash stays level instead of diving into it
    if (dir.y < 0 && P.pos.y - footOf(P) - g.city.heightAt(P.pos.x, P.pos.z, P.pos.y) < 3) dir.setY(0).normalize();
    const speed = Math.min(Math.max(P.speed + 40, 110), P.stats.maxSpeed * 2.1 + 40);
    this.dash = { t: DASH_TIME, dir, speed, now: speed, blocked: false };
    this.noBrake = DASH_TIME + 0.4;
    P.shake = Math.min(1.5, P.shake + 0.35);
    this.sparks(24);
    g.fx.ring(P.pos, 6, RING, 0.4, dir, P.vel);
    g.audio.roll();
  }

  /** How far the suit can go along dir, up to `want`, before reaching a building or the ground. */
  clearAhead(dir, want) {
    const P = this.game.player, city = this.game.city;
    const reach = P.radius + 0.3, foot = footOf(P);
    for (let s = 0; s < want + 0.5; s += 0.5) {
      const at = Math.min(s, want);
      _q.x = P.pos.x + dir.x * (at + reach); _q.y = P.pos.y + dir.y * (at + reach); _q.z = P.pos.z + dir.z * (at + reach);
      let stop = city.pointInside(_q);
      if (!stop && dir.y < 0) {
        const x = P.pos.x + dir.x * at, z = P.pos.z + dir.z * at, feet = P.pos.y + dir.y * at - foot;
        const floor = city.waterAt(x, z, feet) ? WATER_Y : city.heightAt(x, z, P.pos.y);
        stop = feet < floor + 0.5;
      }
      if (stop) return Math.max(0, at - 0.5);
    }
    return want;
  }

  startClimb() {
    const g = this.game, P = g.player;
    if (this.climb || this.busy || P.powerless || P.energy < 6 || P.pos.y > CLOUD_TOP - 20) return;
    if (!this.openSky()) { g.flashSub?.('NO ROOM OVERHEAD'); return; }
    this.cancel();
    P.energy -= 6;
    P.grounded = false;
    this.climb = { v: 40 };
    P.shake = Math.min(1.5, P.shake + 0.6);
    this.dust(P.pos.y - footOf(P), 18, 7);
    this.ring(P.pos.y - footOf(P), 11);
    g.audio.missile();
  }

  openSky() {
    const P = this.game.player, city = this.game.city;
    const { x, y, z } = P.pos, r = P.radius + 0.4;
    if (deckAt(x, z) > y) return false;
    const around = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]];
    for (let h = y + 1; h < CLOUD_TOP; h += 1.5) {
      for (const [dx, dz] of around) {
        _q.x = x + dx; _q.y = h; _q.z = z + dz;
        if (city.pointInside(_q)) return false;
      }
    }
    return true;
  }

  // ------------------------------------------------------------ jumps
  toPier() {
    const x = SHORE + 120;
    this.teleport(x, Math.max(2, this.game.city.heightAt(x, 0)), 0, -Math.PI / 2); // facing out to sea
  }

  toHome() {
    const plaza = this.game.city.plaza || { x: 0, z: 0 };
    const x = plaza.x, z = plaza.z + 10; // the spot every flight starts from
    this.teleport(x, this.game.city.heightAt(x, z), z, Math.PI * 0.25);
  }

  teleport(x, floor, z, yaw) {
    const g = this.game, P = g.player;
    this.cancel();
    this.clearPose();
    g.tricks?.reset(); g.melee?.reset(); g.abilities?.cancel(); // nothing carries on from the old place
    P.pos.set(x, floor + footOf(P), z);
    P.prevPos.copy(P.pos);
    P.vel.set(0, 0, 0);
    P.yaw = P.prevYaw = P.bodyYaw = this.lastYaw = yaw;
    P.pitch = -0.05;
    P.grounded = true; P.powerless = false;
    P.groundAmt = 1; P.fly = 0; P.bodyPitch = 0; P.bankAngle = 0; P.rollT = 0;
    this.y0 = P.pos.y;
    g.snapCamera = true;
    g.audio.roll();
  }

  // ------------------------------------------------------------ after the player has moved
  after(dt) {
    const g = this.game, P = g.player;
    if (!P?.model) return;
    if (!P.alive) { this.cancel(); this.clearPose(); return; }
    if (this.off) this.fall(dt);
    else if (this.climb) this.rise(dt);
    else if (this.kneel) this.drop(dt);
    else if (this.dash) this.streak(dt);
    else if (this.drift) this.slide();
    P.model.root.position.copy(P.pos);
    this.pose(dt);
  }

  fall(dt) {
    const g = this.game, P = g.player, foot = footOf(P);
    this.fallV = this.fallV < -TERMINAL ? damp(this.fallV, -TERMINAL, 0.6, dt) : Math.max(this.fallV - GRAVITY * dt, -TERMINAL);
    const wet = g.city.waterAt(P.pos.x, P.pos.z, this.y0 - foot);
    const floor = wet ? WATER_Y : g.city.heightAt(P.pos.x, P.pos.z, this.y0);
    const y = this.y0 + this.fallV * dt;
    P.energy = Math.max(P.energy, this.e0); // jets that are off draw nothing
    if (y > floor + foot && !(P.grounded && !wet)) {
      P.pos.y = Math.min(y, CEILING);
      P.vel.y = this.fallV;
      P.grounded = false;
      return;
    }
    const impact = -this.fallV;
    this.off = false; this.fallV = 0;
    P.pos.y = floor + foot;
    P.vel.set(P.vel.x * 0.3, 0, P.vel.z * 0.3);
    P.grounded = !wet; // over water the boots light again and hold the suit just above it
    if (!wet) { P.fly = 0; P.bodyPitch = 0; }
    P.shake = Math.min(1.5, P.shake + impact / 45);
    if (wet) g.city.splash(_p.set(P.pos.x, -1.2, P.pos.z), Math.min(1, 0.25 + impact / 70));
    else this.dust(floor, 22, 3 + impact * 0.12, 0.45);
    if (impact > 12) g.audio.crash(); else g.audio.roll();
    if (impact > HURT_FALL) P.damage((impact - HURT_FALL) * 2, null, true);
  }

  rise(dt) {
    const P = this.game.player, C = this.climb;
    C.v = damp(C.v, 230, 4, dt);
    const y = Math.min(this.y0 + C.v * dt, CLOUD_TOP);
    if (this.y0 < CLOUD_LINE && y >= CLOUD_LINE) this.dust(CLOUD_LINE, 40, 22, 0.95, 4); // bursting through
    P.pos.y = y;
    P.vel.set(0, C.v, 0);
    P.grounded = false; P.fly = 0;
    _p.set(P.pos.x, y - footOf(P), P.pos.z);
    this.game.fx.smoke.puff(_p, rand(-1, 1), -6, rand(-1, 1), 0.85, rand(0.8, 1.4), 0.4, 2.6, 0.4);
    if (y >= CLOUD_TOP) { P.vel.y = 6; this.climb = null; }
  }

  drop(dt) {
    const g = this.game, P = g.player, K = this.kneel, foot = footOf(P);
    if (K.down) {
      K.t += dt;
      if (K.t >= KNEEL_HOLD) this.kneel = null;
      return;
    }
    K.v = Math.min(K.v + 90 * dt, 42);
    const floor = g.city.heightAt(P.pos.x, P.pos.z, this.y0);
    const y = this.y0 - K.v * dt;
    if (y > floor + foot && !P.grounded) {
      P.pos.y = y;
      P.vel.set(0, -K.v, 0);
      return;
    }
    K.down = true;
    P.pos.y = floor + foot;
    P.vel.set(0, 0, 0);
    P.grounded = true; P.groundAmt = 1; P.fly = 0; P.bodyPitch = 0; P.stride = 0;
    P.shake = Math.min(1.5, P.shake + 1.1);
    this.w.kneel = 0.7; // hit the pose at once
    this.dust(floor, 36, 11);
    this.ring(floor, 12);
    g.fx.rubble(_p.set(P.pos.x, floor, P.pos.z), 16, 11, 0.45);
    g.audio.crash();
    g.audio.boom(0.5);
  }

  streak(dt) {
    const P = this.game.player, D = this.dash;
    P.vel.copy(D.dir).multiplyScalar(D.now);
    P.fly = 1;
    this.game.fx.smoke.puff(P.pos, -D.dir.x * 4, -D.dir.y * 4, -D.dir.z * 4, 0.8, 0.45, 0.3, 1.5, 0.35);
    D.t -= dt;
    if (D.t > 0 && !D.blocked) return;
    P.vel.setLength(D.blocked ? 0 : Math.min(D.speed * 0.5, P.stats.maxSpeed));
    this.dash = null;
  }

  slide() {
    const P = this.game.player, D = this.drift;
    // a wall or a bounce wins over the slide
    if (P.grounded || P.vel.length() < D.v.length() * 0.75 || P.vel.dot(D.v) < 0.85 * P.vel.length() * D.v.length()) {
      this.drift = null;
      return;
    }
    P.vel.copy(D.v);
    this.sparks(2);
  }

  // ------------------------------------------------------------ poses
  pose(dt) {
    const P = this.game.player, m = P.model, w = this.w;
    const to = (k, v, rate) => (w[k] = damp(w[k], v, rate, dt));
    to('fall', this.off ? 1 : 0, 6);
    to('climb', this.climb ? 1 : 0, 9);
    to('charge', Math.min(1, this.charge / LAUNCH_HOLD), 14);
    to('brake', this.braking ? 1 : 0, 10);
    to('drift', this.drift ? 1 : 0, 8);
    to('dash', this.dash ? 1 : 0, 16);
    to('kneel', this.kneel ? 1 : 0, this.kneel ? 24 : 9);
    if (this.off) m.setFlamesVisible(false);
    else if (this.charge > 0) m.setFlamesVisible(true);

    const { arms, legs, torso, head } = m.joints;
    const each = (fn) => { for (let i = 0; i < 2; i++) fn(arms[i], legs[i], i); };
    if (w.fall > 0.01) {
      turn(m.body, 'x', 1.25, w.fall);
      each((a, l) => {
        const flail = Math.sin(P.time * 7 + a.side * 2) * 0.12;
        turn(a.sh, 'z', a.side * (1.35 + flail), w.fall); turn(a.sh, 'x', -0.5 + flail, w.fall); turn(a.el, 'x', -0.9, w.fall);
        turn(l.hip, 'z', a.side * 0.24, w.fall); turn(l.hip, 'x', -0.2 - flail, w.fall); turn(l.knee, 'x', 0.9 + flail, w.fall);
      });
    }
    if (w.climb > 0.01) {
      turn(m.body, 'x', 0, w.climb);
      each((a, l, i) => {
        turn(a.sh, 'x', i ? -3.05 : 0.15, w.climb); turn(a.sh, 'z', a.side * 0.08, w.climb); turn(a.el, 'x', -0.05, w.climb); // one fist leads
        turn(l.hip, 'x', 0.03, w.climb); turn(l.knee, 'x', i ? 0.06 : 0.3, w.climb); turn(l.ankle, 'x', 0.55, w.climb);
      });
    }
    if (w.brake > 0.01) {
      turn(m.body, 'x', -0.3, w.brake);
      each((a, l) => {
        turn(a.sh, 'x', -1.35, w.brake); turn(a.sh, 'z', a.side * 0.3, w.brake); turn(a.el, 'x', -0.25, w.brake); turn(a.hand, 'x', -1, w.brake);
        turn(l.hip, 'x', -0.7, w.brake); turn(l.knee, 'x', 0.3, w.brake);
      });
    }
    if (w.drift > 0.01) {
      const side = this.drift?.side || 0;
      m.bank.rotation.z -= side * 0.6 * w.drift;
      turn(m.body, 'x', 0.7, w.drift);
      each((a, l, i) => {
        turn(a.sh, 'z', a.side * 1, w.drift); turn(a.sh, 'x', 0.35, w.drift);
        turn(l.hip, 'x', i ? -0.6 : 0.15, w.drift); turn(l.knee, 'x', i ? 1.1 : 0.2, w.drift);
      });
    }
    if (w.dash > 0.01) {
      turn(m.body, 'x', clamp(Math.PI / 2 - 0.1 - P.pitch * 0.95, 0.1, 2.9), w.dash);
      turn(arms[1].sh, 'x', -2.95, w.dash); turn(arms[1].el, 'x', 0, w.dash);
      turn(arms[0].sh, 'x', 0.35, w.dash);
    }
    this.groundPose(w.charge, w.kneel, arms, legs, torso);
    if (w.kneel > 0.01) { head.rotation.x = -0.25 * w.kneel; this.bowed = true; }
    else if (this.bowed) { head.rotation.x = 0; this.bowed = false; }
  }

  /** The crouch before a launch and the one-knee landing, with the suit set down on the floor. */
  groundPose(charge, kneel, arms, legs, torso) {
    const P = this.game.player, m = P.model;
    const down = this.kneel ? this.kneel.down : true;
    if ((charge <= 0.01 && kneel <= 0.01) || !P.grounded || !down) {
      // still dropping: draw the legs up ready for the landing
      if (kneel > 0.01) for (let i = 0; i < 2; i++) { turn(legs[i].hip, 'x', i ? 0.1 : -1, kneel); turn(legs[i].knee, 'x', i ? 1.2 : 1.3, kneel); }
      return;
    }
    const sc = P.def.build.scale;
    const floor = P.pos.y - footOf(P);
    const heightOf = (joint) => joint.getWorldPosition(_a).y - floor;
    m.root.updateMatrixWorld(true);
    const ankle = clamp(Math.min(heightOf(legs[0].ankle), heightOf(legs[1].ankle)), 0.04 * sc, 0.22 * sc);

    if (charge > 0.01) {
      turn(m.body, 'x', 0.55, charge);
      for (let i = 0; i < 2; i++) {
        turn(legs[i].hip, 'x', i ? -0.75 : -1.25, charge); turn(legs[i].knee, 'x', 1.5, charge); turn(legs[i].ankle, 'x', i ? -0.75 : -0.25, charge);
        turn(arms[i].sh, 'x', 0.95, charge); turn(arms[i].sh, 'z', arms[i].side * 0.3, charge); turn(arms[i].el, 'x', -0.35, charge);
      }
    }
    if (kneel > 0.01) {
      turn(m.body, 'x', 0.2, kneel);
      turn(torso, 'x', 0.55, kneel);
      // left foot planted, right knee on the ground
      turn(legs[0].hip, 'x', -1.65, kneel); turn(legs[0].knee, 'x', 1.7, kneel); turn(legs[0].ankle, 'x', -0.25, kneel);
      turn(legs[1].hip, 'x', -0.2, kneel); turn(legs[1].knee, 'x', 1.75, kneel); turn(legs[1].ankle, 'x', 0.7, kneel);
      // right fist down, left arm thrown back
      turn(arms[1].sh, 'x', -0.8, kneel); turn(arms[1].sh, 'z', -0.1, kneel); turn(arms[1].el, 'x', -0.1, kneel);
      turn(arms[0].sh, 'x', 0.8, kneel); turn(arms[0].sh, 'z', 0.55, kneel); turn(arms[0].el, 'x', -0.45, kneel);
    }

    m.root.updateMatrixWorld(true);
    // whichever of feet and knees is lowest comes to rest on the floor
    let lift = -Infinity;
    for (const l of legs) lift = Math.max(lift, ankle - heightOf(l.ankle), 0.1 * sc - heightOf(l.knee));
    m.body.position.y += lift * Math.min(1, Math.max(charge, kneel) * 3);
  }

  // ------------------------------------------------------------ effects
  sparks(n) {
    const P = this.game.player;
    _p.set(P.pos.x, P.pos.y - footOf(P) * 0.8, P.pos.z);
    this.game.fx.sparks(_p, _c.set(P.def.colors.glow).multiplyScalar(2.5), n);
  }

  /** The air pushed out of the way, as a ring at height y. */
  ring(y, size) {
    const P = this.game.player;
    this.game.fx.ring(_p.set(P.pos.x, y + 0.25, P.pos.z), size, RING, 0.5);
  }

  /** A ring of puffs thrown outwards at height y: dust, spray or cloud. */
  dust(y, n, speed, tint = 0.45, size = 1) {
    const P = this.game.player, smoke = this.game.fx.smoke;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(0, 0.3), v = speed * rand(0.5, 1);
      _p.set(P.pos.x + Math.cos(a) * 0.5, y + 0.2, P.pos.z + Math.sin(a) * 0.5);
      smoke.puff(_p, Math.cos(a) * v, rand(0.3, 1.8), Math.sin(a) * v, tint, rand(0.7, 1.4), 0.5 * size, rand(1.6, 2.8) * size, 0.55, 0.3);
    }
  }
}

const _c = new THREE.Color();
