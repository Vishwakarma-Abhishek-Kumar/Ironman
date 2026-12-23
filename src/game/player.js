import * as THREE from 'three';
import { buildSuit } from '../suits/model.js';
import { deriveStats } from '../suits/suits.js';
import { clamp, damp, angleDiff } from '../core/util.js';
import { CEILING } from '../world/city.js';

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
  }

  setSuit(def) {
    if (this.model) { this.scene.remove(this.model.root); this.model.dispose(); }
    this.def = def;
    this.model = buildSuit(def);
    this.model.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.model.root);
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
    this.lastHit = -10; this.boostLock = 0; this.boosting = false; this.thrust = 0;
    this.hurt = 0; this.shake = 0; this.time = 0;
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

  update(dt, input, city, settings) {
    this.time += dt;
    this.prevPos.copy(this.pos);
    const S = this.stats;

    // Look
    const [lx, ly] = input.takeLook();
    const sens = 0.0021 * settings.sens;
    this.yaw -= lx * sens;
    this.pitch -= ly * sens * (settings.invert ? -1 : 1);
    if (input.cursorSteer) {
      // cursor offset from screen center sets turn rate (yaw) and target pitch
      const dz = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.07) / 0.93;
      const nx = dz(input.mouseNX), ny = dz(input.mouseNY);
      this.yaw -= nx * Math.abs(nx) * 2.6 * settings.sens * dt;
      const tp = -ny * 1.15 * (settings.invert ? -1 : 1);
      this.pitch = damp(this.pitch, tp, 3, dt);
    }
    this.pitch = clamp(this.pitch, -1.38, 1.38);

    if (!this.alive) {
      this.vel.y -= 30 * dt;
      this.vel.multiplyScalar(Math.exp(-0.8 * dt));
      this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y < 1) { this.pos.y = 1; this.vel.set(0, 0, 0); }
      return;
    }

    const F = clamp(input.forward, -1, 1);
    const St = clamp(input.strafe, -1, 1);
    const V = clamp(input.vertical, -1, 1);
    this.lookDir(_f);
    _r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _h.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); // camera forward, flattened
    const sc = this.def.build.scale;
    const foot = 0.98 * sc;

    // Boost & energy (boost only works in the air; on foot Shift = sprint)
    this.boostLock -= dt;
    const wantBoost = input.boost && this.energy > 1 && !this.grounded;
    this.boosting = wantBoost && this.boostLock <= 0;
    if (this.boosting) {
      this.energy -= 24 * dt;
      if (this.energy <= 0) { this.energy = 0; this.boostLock = 1.2; this.boosting = false; }
      this.regenDelay = 0.7;
    } else {
      this.regenDelay = (this.regenDelay || 0) - dt;
      if (this.regenDelay <= 0) this.energy = Math.min(S.maxEnergy, this.energy + S.regen * dt);
    }

    this.rollCd -= dt;
    if (this.rollT > 0) this.rollT -= dt;
    const r = this.radius;

    if (this.grounded) {
      // ---------------- On foot ----------------
      const run = input.boost;
      const spd = (run ? 8.5 : 2.6) * (sc > 1.2 ? 0.85 : 1);
      _t.copy(_h).multiplyScalar(F).addScaledVector(_r, St);
      const m = Math.min(1, _t.length());
      if (m > 0.05) {
        _t.normalize();
        this.bodyYaw = dampAngle(this.bodyYaw, Math.atan2(-_t.x, -_t.z), 12, dt);
      }
      this.vel.x = damp(this.vel.x, _t.x * spd * m, 9, dt);
      this.vel.z = damp(this.vel.z, _t.z * spd * m, 9, dt);
      this.vel.y = 0;
      this.pos.addScaledVector(this.vel, dt);
      // walls (small sphere at chest height so roofs/floors don't interfere)
      this.pos.y += 0.25 * sc;
      city.collideSphere(this.pos, 0.45 * sc, hitInfo);
      this.pos.y -= 0.25 * sc;
      const gy = city.heightAt(this.pos.x, this.pos.z);
      if (gy < this.pos.y - foot - 1.2) { this.grounded = false; this.vel.y = -2; } // stepped off a ledge
      else this.pos.y = gy + foot;
      const hs = Math.hypot(this.vel.x, this.vel.z);
      this.stride = Math.min(1, hs / 2.2);
      this.running = run && hs > 4.5;
      // radians of gait cycle per metre: ~1.9 m per walking cycle, ~4 m per running cycle
      this.walkPhase += (hs * dt * (this.running ? 1.55 : 3.3)) / sc;
      this.thrust = 0;
      this.fly = damp(this.fly, 0, 8, dt);
      if (V > 0) { // take off
        this.grounded = false;
        this.vel.y = 12;
        this.audio.roll();
      }
    } else {
      // ---------------- Airborne ----------------
      this.bodyYaw = dampAngle(this.bodyYaw, this.yaw, 10, dt);
      const a = S.accel;
      const bm = this.boosting ? 2.3 : 1;
      // hovering: W moves level; at speed the suit follows the camera's pitch
      _fw.copy(_h).lerp(_f, Math.max(this.fly, this.boosting ? 1 : 0)).normalize();
      _t.set(0, 0, 0);
      const fwdIn = this.boosting ? Math.max(F, 1) : F;
      _t.addScaledVector(_fw, fwdIn * a * bm);
      _t.addScaledVector(_r, St * a * 0.75);
      _t.addScaledVector(UP, V * a * 0.85);
      this.vel.addScaledVector(_t, dt);
      const maxS = this.boosting ? S.maxSpeed * 2.1 : S.maxSpeed;
      let k = (a * bm) / maxS;
      const idle = Math.abs(F) + Math.abs(St) + Math.abs(V) < 0.05 && !this.boosting;
      if (idle) k *= 1.7;
      this.vel.multiplyScalar(Math.exp(-k * dt));
      // vertical speed cap keeps altitude control precise (fast dives still possible in full flight)
      const vCap = this.boosting || this.fly > 0.6 ? 140 : 26;
      if (Math.abs(this.vel.y) > vCap) this.vel.y = damp(this.vel.y, Math.sign(this.vel.y) * vCap, 6, dt);
      this.thrust = clamp(Math.abs(fwdIn) + Math.abs(St) * 0.5 + Math.abs(V) * 0.6, 0, 1);
      this.stride = 0;

      if ((input.rollLeft || input.rollRight) && this.rollCd <= 0 && this.energy >= 10) {
        this.rollDir = input.rollLeft ? -1 : 1;
        this.rollT = 0.55; this.rollCd = 0.9; this.energy -= 10;
        this.vel.addScaledVector(_r, this.rollDir * 38);
        this.audio.roll();
      }

      this.pos.addScaledVector(this.vel, dt);

      city.collideSphere(this.pos, r, hitInfo);
      if (hitInfo.hit) {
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
      const gy = city.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < gy + foot) {
        if (this.vel.y < -32) { this.damage((-this.vel.y - 32) * 0.6, null, true); this.audio.crash(); this.shake += 0.8; this.fx.sparks(this.pos, new THREE.Color(3, 2.2, 1), 20); }
        this.pos.y = gy + foot;
        if (this.vel.y < 0) this.vel.y = 0;
      }
      // land when close to the ground, not climbing and not flying fast
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (this.pos.y - gy - foot < 0.35 && this.vel.y <= 1 && V <= 0 && hs < 28 && !this.boosting) {
        this.grounded = true;
        this.pos.y = gy + foot;
        this.vel.y = 0;
        this.fly = 0;
        if (hs > 12) this.shake += 0.25;
      }
      if (this.pos.y > CEILING) { this.pos.y = CEILING; if (this.vel.y > 0) this.vel.y *= -0.3; }
    }

    const dc = Math.hypot(this.pos.x, this.pos.z);
    if (dc > 1900) { const s = 1900 / dc; this.pos.x *= s; this.pos.z *= s; this.vel.x *= -0.4; this.vel.z *= -0.4; }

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

  syncModel(dt, F = 0, St = 0) {
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.y = this.bodyYaw + Math.PI;
    const yawRate = dt > 0 ? angleDiff(this.prevYaw ?? this.yaw, this.yaw) / dt : 0;
    this.prevYaw = this.yaw;
    const g = this.groundAmt;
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
    m.setFlamesVisible(this.alive && g < 0.5);
    m.animate(this.time, dt, this.fly, this.alive ? this.thrust : 0, this.boosting ? 1 : 0, St, { ground: g, phase: this.walkPhase, stride: this.stride, run: this.running });
  }

  damage(amount, from, crash = false) {
    if (!this.alive || amount <= 0) return;
    if (this.rollT > 0 && !crash) amount *= 0.35;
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
