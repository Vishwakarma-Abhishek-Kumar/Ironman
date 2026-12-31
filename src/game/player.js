import * as THREE from 'three';
import { buildSuit } from '../suits/model.js';
import { deriveStats } from '../suits/suits.js';
import { clamp, damp, angleDiff } from '../core/util.js';
import { CEILING } from '../world/city.js';
import { blobShadow } from '../world/people.js';

// power used per second with Shift held: in the air, and on foot
const BOOST_DRAIN = 9.8, SPRINT_DRAIN = 4.9;
const HOVER_Y = -0.35; // where the soles ride over water, which lies at -1.2
const SPRAY = new THREE.Vector3();
const JUMP = 10.5, GRAVITY = 22; // two and a half metres up
const HOLD = 0.3;     // seconds Space is held in a jump before he flies
const JUMP_TOP = 8;   // metres above where he jumped: something else has taken him up, and he flies

const UP = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _h = new THREE.Vector3();
const _fw = new THREE.Vector3();
function dampAngle(a, b, l, dt) { return a + angleDiff(a, b) * (1 - Math.exp(-l * dt)); }
const hitInfo = { hit: false, nx: 0, ny: 0, nz: 0 };

export class Player {
  constructor(scene, fx, audio) {
    this.scene = scene; this.fx = fx; this.audio = audio;
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.model = null;
    this.alive = true;
    this.time = 0;
    this.shake = 0;
    this.perk = null; // { kind, t } from something bought on foot
    this.studio = null; // the Hangar's reflections, which the armour wears in play too
    this.gloss = 0.9;
    this.shade = new THREE.Mesh(...blobShadow()); // under his feet, where the sun's shadow is too coarse to join on to them
    this.shade.scale.setScalar(1.25);
    scene.add(this.shade);
  }

  setHead(wears) { this.head = wears; this.model?.setHead(wears); }
  setStudio(env) { this.studio = env; this.shine(); }
  setGloss(level) { this.gloss = level; this.shine(); }
  shine() { if (this.studio && this.model) this.model.reflect(this.studio, this.gloss); }

  setSuit(def) {
    if (this.model) { this.scene.remove(this.model.root); this.model.dispose(); }
    this.def = def;
    this.model = buildSuit(def);
    this.model.setHead(this.head);
    this.model.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.model.root);
    const model = this.model; // plates arrive later; their shadow then comes from simple stand-ins
    model.ready.then(() => { model.castWithStandIns(); this.shine(); });
    this.stats = deriveStats(def);
    this.radius = this.stats.radius;
  }

  reset(pos, yaw = 0) {
    this.pos.copy(pos); this.prevPos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = -0.05; this.prevYaw = yaw;
    this.hp = this.stats.maxHp; this.energy = this.stats.maxEnergy;
    this.alive = true; this.fly = 0; this.bankAngle = 0; this.bodyPitch = 0;
    this.rollT = 0; this.rollDir = 1; this.rollCd = 0;
    this.perk = null; this.netted = this.leap = false;
    this.lastHit = -10; this.powerless = false; this.boostLock = 0; this.boosting = false; this.thrust = 0; this.gunUp = false;
    this.hurt = 0; this.shake = 0; this.time = 0; this.aloft = 0; this.fell = 0; // how hard he last came down, to 1
    this.distance = 0; this.topSpeed = 0;
    this.bodyYaw = yaw; this.walkPhase = 0; this.stride = 0; this.running = false;
    const fy = 0.98 * this.def.build.scale;
    this.grounded = pos.y <= fy + 0.6; this.groundAmt = this.grounded ? 1 : 0;
    if (this.grounded) this.pos.y = fy;
    this.model.root.visible = true;
    this.syncModel(0);
  }

  lookDir(out) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  get speed() { return this.vel.length(); }

  /** Turns the view by what the mouse or thumb has moved since last time. */
  look(dt, input, settings) {
    const [lx, ly] = input.takeLook();
    const sens = 0.0021 * settings.sens, yaw = this.yaw;
    this.yaw -= lx * sens;
    this.pitch -= ly * sens * (settings.invert ? -1 : 1);
    if (input.edgeTurn) {
      const [ex, ey] = input.edgeTurn;
      this.yaw -= ex * 2.2 * settings.sens * dt;
      this.pitch -= ey * 1.2 * settings.sens * dt * (settings.invert ? -1 : 1);
    }
    this.pitch = clamp(this.pitch, -1.38, 1.38);
    this.looked = Math.abs(this.yaw - yaw) + Math.abs(ly) * sens;
  }

  /** In or on something he is driving: he looks about and recovers, and where he is comes from that (driving.js). */
  ride(dt, input, settings) {
    this.time += dt;
    this.prevPos.copy(this.pos);
    this.look(dt, input, settings);
    const S = this.stats;
    this.grounded = true;
    this.powerless = this.boosting = this.running = false;
    this.thrust = this.stride = this.fly = 0;
    this.rollT = Math.max(0, this.rollT - dt);
    if (this.time - this.lastHit > 5) this.hp = Math.min(S.maxHp, this.hp + 3.5 * dt);
    this.distance += this.speed * dt;
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.groundAmt = damp(this.groundAmt, 1, 7, dt);
    this.syncModel(dt);
    this.shade.visible = false; // the vehicle has its own
  }

  update(dt, input, city, settings) {
    this.time += dt;
    this.prevPos.copy(this.pos);
    const S = this.stats;
    this.look(dt, input, settings);

    if (!this.alive) {
      this.vel.y -= 30 * dt;
      this.vel.multiplyScalar(Math.exp(-0.8 * dt));
      this.pos.addScaledVector(this.vel, dt);
      const rest = 1 + city.hillAt(this.pos.x, this.pos.z);
      if (this.pos.y < rest) { this.pos.y = rest; this.vel.set(0, 0, 0); }
      return;
    }

    // no steering while the suit is coming down without power
    const St = this.powerless ? 0 : clamp(input.strafe, -1, 1);
    this.upT = this.leap && input.vertical > 0 ? this.upT + dt : 0;
    // Space held on in a jump: fly
    if (this.upT >= HOLD && !this.grounded && !this.powerless) { this.leap = false; this.vel.y = 12; this.audio.roll(); }
    if (this.grounded || this.netted) this.leap = false;
    const F = this.powerless ? 0 : clamp(input.forward, -1, 1);
    const V = this.powerless || this.leap ? 0 : clamp(input.vertical, -1, 1);
    this.lookDir(_f);
    _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _h.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); // camera forward, flattened
    const sc = this.def.build.scale;
    const foot = 0.98 * sc;

    // Power: only boosting and sprinting use it up, besides the weapons, and only what is collected puts it back.
    // At zero he still walks and flies, but no faster.
    this.boostLock -= dt;
    if (this.grounded) this.powerless = false;
    else if (this.netted) this.powerless = true; // a net brings him down
    this.boosting = input.boost && this.energy > 0 && !this.grounded && !this.leap && !this.powerless && this.boostLock <= 0;
    const run = input.boost && this.energy > 0;
    const sprinting = run && (this.grounded || this.leap) && Math.hypot(F, St) > 0.05;
    const thrift = this.perk?.kind === 'thrift' ? 0.65 : 1;
    this.energy = Math.max(0, this.energy - (this.boosting ? BOOST_DRAIN : sprinting ? SPRINT_DRAIN : 0) * thrift * dt);

    this.rollCd -= dt;
    if (this.rollT > 0) this.rollT -= dt;
    const r = this.radius;

    if (this.grounded) {
      // ---------------- On foot ----------------
      const spd = (run ? 8.5 : 2.6) * (sc > 1.2 ? 0.85 : 1);
      _t.copy(_h).multiplyScalar(F).addScaledVector(_r, St);
      const m = Math.min(1, _t.length());
      let back = false;
      if (m > 0.05) {
        _t.normalize();
        // backing off while shooting: keep facing the target and step backwards
        back = !!this.gunUp && _t.dot(_h) < -0.3;
        this.bodyYaw = dampAngle(this.bodyYaw, back ? this.yaw : Math.atan2(-_t.x, -_t.z), 12, dt);
      }
      this.vel.x = damp(this.vel.x, _t.x * spd * m, 9, dt);
      this.vel.z = damp(this.vel.z, _t.z * spd * m, 9, dt);
      this.vel.y = 0;
      const x0 = this.pos.x, z0 = this.pos.z;
      this.pos.addScaledVector(this.vel, dt);
      // walls (small sphere at chest height so roofs/floors don't interfere)
      this.pos.y += 0.25 * sc;
      city.collideSphere(this.pos, 0.45 * sc, hitInfo);
      this.pos.y -= 0.25 * sc;
      city.block(this.pos, 0.4 * sc, this.pos.y - foot + 0.8, this.pos.y + 0.7 * sc); // over a parapet, but not through a cart
      city.solids.push(this.pos, 0.36 * sc, this.pos.y - foot + 0.3, this.pos.y + 0.9 * sc, this.vel);
      city.walk(x0, z0, this.pos, this.vel, dt);
      const gy = Math.max(city.heightAt(this.pos.x, this.pos.z, this.pos.y), city.solids.standAt(this.pos, this.pos.y - foot));
      // there is no walking on water: the boots fire and hold the suit just above it
      if (city.waterAt(this.pos.x, this.pos.z, this.pos.y - foot)) { this.grounded = false; this.vel.y = 0; this.audio.roll(); }
      else if (gy < this.pos.y - foot - 1.2) { this.grounded = false; this.vel.y = -2; } // stepped off a ledge
      else this.pos.y = Math.max(foot, Math.min(gy + foot, this.pos.y + Math.max(0.3, 9 * dt, Math.hypot(this.vel.x, this.vel.z) * 4 * dt))); // up a step quickly, never in one jump
      const hs = Math.hypot(this.vel.x, this.vel.z);
      this.stride = Math.min(1, hs / 2.2);
      this.running = run && hs > 4.5;
      // radians of gait cycle per metre: ~1.9 m per walking cycle, ~4 m per running cycle
      this.walkPhase += ((back ? -1 : 1) * hs * dt * (this.running ? 1.55 : 3.5)) / sc;
      this.thrust = 0;
      this.fly = damp(this.fly, 0, 8, dt);
      if (V > 0 && input.t.up) { // the touch button takes off at once
        this.grounded = false;
        this.vel.y = 12;
        this.audio.roll();
      } else if (input.jump && this.grounded) {
        this.grounded = false;
        this.leap = true;
        this.leapY = this.pos.y;
        this.vel.y = JUMP;
      }
    } else {
      // ---------------- Airborne ----------------
      if (this.leap && this.pos.y > this.leapY + JUMP_TOP) this.leap = false;
      if (this.leap) this.jumping(dt, F, St, sc, run);
      else this.flying(dt, F, St, V);
      if (input.rollLeft || input.rollRight) this.startRoll(input.rollLeft ? -1 : 1); // the touch button

      const water = city.waterAt(this.pos.x, this.pos.z, this.pos.y - foot);
      this.overWater = water;
      const floor = () => (city.waterAt(this.pos.x, this.pos.z, this.pos.y - foot) ? HOVER_Y : city.heightAt(this.pos.x, this.pos.z, this.pos.y));
      // out of power over water: the last of the reserve carries the suit straight to the nearest bank
      const rescue = this.powerless && water;
      if (rescue) { this.vel.x = Math.sign(city.shoreFrom(this.pos.x) - this.pos.x) * 14; this.vel.z = 0; }

      if (this.powerless) {
        // fall fast while high, and ease off for a safe touchdown
        const height = this.pos.y - foot - floor();
        const drop = -clamp(height * 1.4, 6, 70);
        this.vel.y = height < 25 ? drop : damp(this.vel.y, drop, 4, dt);
        this.thrust = 0;
      }
      const above = this.pos.y;
      // in steps shorter than the suit is wide, so that nothing is so thin that it can be shot through
      const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / (0.8 * r)));
      let touched = false;
      for (let i = 0; i < steps; i++) {
        this.pos.addScaledVector(this.vel, dt / steps);
        hitInfo.hit = false;
        if (rescue) continue;
        city.collideSphere(this.pos, r, hitInfo);
        city.solids.push(this.pos, 0.4 * sc, this.pos.y - foot + 0.3, this.pos.y + 0.9 * sc, this.vel);
        if (!hitInfo.hit) continue;
        touched = true;
        _n.set(hitInfo.nx, hitInfo.ny, hitInfo.nz);
        const vn = this.vel.dot(_n);
        if (vn < 0) {
          const impact = -vn;
          this.vel.addScaledVector(_n, -vn * (hitInfo.ny > 0.7 ? 1 : 1.35));
          this.vel.multiplyScalar(0.85);
          if (impact > 32) {
            this.damage((impact - 32) * 0.65, null, true);
            this.audio.crash();
            this.fx.sparks(this.pos, new THREE.Color(3, 2.2, 1), 24);
            this.shake = Math.min(1.5, this.shake + impact / 60);
          }
        }
      }
      hitInfo.hit = touched;
      const wet = city.waterAt(this.pos.x, this.pos.z, this.pos.y - foot);
      const gy = Math.max(floor(), city.solids.standAt(this.pos, above - foot)); // on the ground, a roof, or a car
      if (wet) {
        // ride just over the surface when left alone, with spray kicked up by the boots
        const height = this.pos.y - foot - HOVER_Y;
        if (height < 1.5) this.leap = false; // nowhere to stand: the boots hold him
        if (V === 0 && !this.powerless && height < 1.5 && Math.abs(this.vel.y) < 4) this.pos.y = damp(this.pos.y, HOVER_Y + foot + Math.sin(this.time * 2.4) * 0.07, 4, dt);
        if (height < 3.5) {
          // droplets thrown outward that fall back, rather than a cloud
          if (this.vel.y < -12) city.splash(SPRAY.set(this.pos.x, -1.2, this.pos.z), clamp(-this.vel.y / 70, 0.25, 1)); // out of a dive
          for (let i = 0; i < 4; i++) {
            const a = Math.random() * 6.28, out = 1.5 + Math.random() * 4;
            SPRAY.set(this.pos.x + Math.cos(a) * 0.4, -1, this.pos.z + Math.sin(a) * 0.4);
            this.fx.smoke.puff(SPRAY, Math.cos(a) * out, 1.5 + Math.random() * 2.5, Math.sin(a) * out, 0.95, 0.35 + Math.random() * 0.35, 0.05, 0.05 + Math.random() * 0.22, 0.6, -11);
          }
          this.vel.y *= 0.2;
        }
      }
      if (this.pos.y < gy + foot) {
        if (!wet && this.vel.y < -32) { this.damage((-this.vel.y - 32) * 0.6, null, true); this.audio.crash(); this.shake += 0.8; this.fx.sparks(this.pos, new THREE.Color(3, 2.2, 1), 20); }
        this.pos.y = gy + foot;
        if (this.vel.y < 0) this.vel.y = 0;
      }
      // coming down, but the edge of a roof holds him up with nothing underfoot: on to it, or he would hang there
      const held = hitInfo.hit && !wet && (this.powerless || this.leap || V < 0) && this.pos.y > above - dt && this.pos.y - gy - foot >= 0.35;
      this.heldT = held ? (this.heldT || 0) + dt : 0;
      if (this.heldT > 0.2) {
        const way = city.footing(this.pos.x, this.pos.z, this.pos.y, this.pos.y - foot);
        if (way !== null) { this.pos.x += Math.cos(way) * 3 * dt; this.pos.z += Math.sin(way) * 3 * dt; }
      }
      // land when close to the ground, not climbing and not flying fast
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (!wet && this.pos.y - gy - foot < 0.35 && this.vel.y <= 1 && V <= 0 && hs < 28 && !this.boosting) {
        this.grounded = true;
        this.leap = false;
        this.pos.y = gy + foot;
        this.vel.y = 0;
        this.fly = 0;
        if (hs > 12) this.shake += 0.25;
      }
      if (this.pos.y > CEILING) { this.pos.y = CEILING; if (this.vel.y > 0) this.vel.y *= -0.3; }
    }


    // Shield regen
    if (this.time - this.lastHit > 5) this.hp = Math.min(S.maxHp, this.hp + 3.5 * dt);

    const sp = this.speed;
    this.distance += sp * dt;
    this.topSpeed = Math.max(this.topSpeed, sp);
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.groundAmt = damp(this.groundAmt, this.grounded ? 1 : 0, 7, dt);

    // Flight posture
    if (!this.grounded) {
      const fwdSpeed = this.vel.dot(_f);
      this.fly = damp(this.fly, fwdSpeed > 24 ? 1 : 0, 3.2, dt);
    }
    this.syncModel(dt, F, St);
  }

  /** On the jets. */
  flying(dt, F, St, V) {
    const S = this.stats;
    this.yaw -= St * S.turn * 1.4 * dt; // A / D turn the camera; on foot they still sidestep
    this.bodyYaw = dampAngle(this.bodyYaw, this.yaw, 10, dt);
    const a = S.accel;
    const bm = this.boosting ? 2.3 : 1;
    // hovering: W moves level; at speed the suit follows the camera's pitch
    _fw.copy(_h).lerp(_f, Math.max(this.fly, this.boosting ? 1 : 0)).normalize();
    _t.set(0, 0, 0);
    const fwdIn = this.boosting ? Math.max(F, 1) : F;
    _t.addScaledVector(_fw, fwdIn * a * bm);
    _t.addScaledVector(UP, V * a * 0.85);
    this.vel.addScaledVector(_t, dt);
    const maxS = (this.boosting ? S.maxSpeed * 2.1 : S.maxSpeed) * (this.perk?.kind === 'swift' ? 1.15 : 1);
    let k = (a * bm) / maxS;
    const idle = Math.abs(F) + Math.abs(V) < 0.05 && !this.boosting;
    if (idle) k *= 1.7;
    this.vel.multiplyScalar(Math.exp(-k * dt));
    // vertical speed cap keeps altitude control precise (fast dives still possible in full flight)
    const vCap = this.boosting || this.fly > 0.6 ? 140 : 26;
    if (Math.abs(this.vel.y) > vCap) this.vel.y = damp(this.vel.y, Math.sign(this.vel.y) * vCap, 6, dt);
    this.thrust = clamp(Math.abs(fwdIn) + Math.abs(St) * 0.5 + Math.abs(V) * 0.6, 0, 1);
    this.stride = 0;
  }

  /** A jump, without the jets: the way he goes can be bent a little, and he comes back down. */
  jumping(dt, F, St, sc, run) {
    _t.copy(_h).multiplyScalar(F).addScaledVector(_r, St);
    const m = Math.min(1, _t.length());
    if (m > 0.05) {
      const spd = (run ? 8.5 : 2.6) * (sc > 1.2 ? 0.85 : 1) * m;
      _t.normalize();
      this.bodyYaw = dampAngle(this.bodyYaw, Math.atan2(-_t.x, -_t.z), 6, dt);
      this.vel.x = damp(this.vel.x, _t.x * spd, 2.5, dt);
      this.vel.z = damp(this.vel.z, _t.z * spd, 2.5, dt);
    }
    this.vel.y = Math.max(-30, this.vel.y - GRAVITY * dt); // short of what would hurt
    this.thrust = this.stride = 0;
  }

  syncModel(dt, F = 0, St = 0) {
    if (dt > 0) this.touchDown(dt);
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.bodyYaw + Math.PI;
    const yawRate = dt > 0 ? angleDiff(this.prevYaw ?? this.yaw, this.yaw) / dt : 0;
    this.prevYaw = this.yaw;
    const g = this.groundAmt;
    this.shade.visible = this.grounded && m.root.visible;
    this.shade.position.set(this.pos.x, this.pos.y - 0.98 * this.def.build.scale + 0.03, this.pos.z);
    this.shade.material.opacity = 0.55 * g;
    const hoverLean = F * 0.18 * (1 - g);
    const flyPitch = Math.PI / 2 - 0.1 - this.pitch * 0.95;
    const targetPitch = hoverLean * (1 - this.fly) + clamp(flyPitch, 0.1, 2.9) * this.fly + (this.running ? 0.12 : 0.02) * g * this.stride;
    this.bodyPitch = dt > 0 ? damp(this.bodyPitch, targetPitch, 6, dt) : targetPitch;
    m.body.rotation.x = this.bodyPitch;
    const bankT = (clamp(-yawRate * 0.22 * (0.35 + this.fly), -0.95, 0.95) + St * 0.32) * (1 - g);
    this.bankAngle = dt > 0 ? damp(this.bankAngle, bankT, 5, dt) : 0;
    let spin = 0;
    if (this.rollT > 0) spin = this.rollDir * (1 - this.rollT / 0.55) * Math.PI * 2;
    m.bank.rotation.z = this.bankAngle + spin;
    m.setFlamesVisible(this.alive && g < 0.5 && !this.leap);
    m.animate(this.time, dt, this.fly, this.alive ? this.thrust : 0, this.boosting ? 1 : 0, St, { ground: g, phase: this.walkPhase, stride: this.stride, run: this.running, fell: this.fell });
  }

  /** Dust and a thud under his boots when he has been off the ground for a while. */
  touchDown(dt) {
    if (!this.grounded || !this.alive) { this.aloft += dt; this.fell = clamp(-this.vel.y / 18, 0.15, 1); return; }
    if (this.aloft > 0.35) {
      const force = this.fell, y = this.pos.y - 0.98 * this.def.build.scale + 0.2;
      this.audio.land(force);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283, v = 2.5 + 4 * force;
        this.fx.smoke.puff(SPRAY.set(this.pos.x + Math.cos(a) * 0.4, y, this.pos.z + Math.sin(a) * 0.4), Math.cos(a) * v, 0.6, Math.sin(a) * v, 0.45, 0.6 + Math.random() * 0.4, 0.3, 1 + force, 0.4 * force + 0.1, 0.3);
      }
    }
    this.aloft = 0;
  }

  /** A barrel roll, -1 to the left or 1 to the right. False if it cannot start. */
  startRoll(dir) {
    if (!this.alive || this.grounded || this.powerless || this.rollCd > 0 || this.energy < 6) return false;
    this.rollDir = dir;
    this.rollT = 0.55; this.rollCd = 0.9; this.energy -= 6;
    this.vel.x += Math.cos(this.yaw) * dir * 38;
    this.vel.z -= Math.sin(this.yaw) * dir * 38;
    this.audio.roll();
    return true;
  }

  damage(amount, from, crash = false) {
    if (!this.alive || amount <= 0) return;
    // guard, parry and ward fields take their share first
    if (!crash && this.absorb) amount = this.absorb(amount, from);
    if (amount <= 0) return;
    if (this.rollT > 0 && !crash) amount *= 0.35;
    if (this.perk?.kind === 'guard') amount *= 0.75;
    this.hp -= amount;
    this.lastHit = this.time;
    this.hurt = Math.min(1, this.hurt + amount / 25);
    this.shake = Math.min(1.2, this.shake + amount / 40);
    if (!crash) this.audio.hurt();
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.fx.explosion(this.pos, 1.4);
      this.audio.boom(1.6);
      this.model.setFlamesVisible(false);
    }
  }

  heal(n) { this.hp = Math.min(this.stats.maxHp, this.hp + n); }
}
