// The 'Tricks' tab of the flight manual (controls.js): aerobatics and the skid landing. Each
// frame before() picks and drives a move, Player.update runs with movement blanked while `locked`,
// then after() places the suit and adds to the pose that update() and animate() made.
import * as THREE from 'three';
import { clamp, angleDiff } from '../core/util.js';
import { CEILING } from '../world/city.js';

const TAU = Math.PI * 2;
const HOVER_Y = -0.35;      // as in player.js: where the soles ride over water
const TAP = 0.3;            // most seconds between the two taps of a barrel roll
const DASH_COOLDOWN = 2.5;  // shared with air dash, which counts game.dashCd down
const SIDES = [[-1, ['KeyA', 'ArrowLeft']], [1, ['KeyD', 'ArrowRight']]];
const UP = new THREE.Vector3(0, 1, 0);
const SPARK = new THREE.Color(3, 2.2, 1);
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const contact = { hit: false, nx: 0, ny: 0, nz: 0 };

const ease = (u) => u * u * (3 - 2 * u);
/** 0 to 1 over the first `edge` of a move, and back to 0 over the last. */
const swell = (u, edge = 0.2) => ease(clamp(Math.min(u, 1 - u) / edge, 0, 1));
const hit = (input, ...codes) => codes.some((c) => input.hit(c));
const down = (input, ...codes) => codes.some((c) => input.down(c));
const heading = (yaw) => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));

export class Tricks {
  constructor(game) {
    this.game = game;
    this.last = new THREE.Vector3(); // where the last move left the suit
    this.reset();
  }

  reset() {
    this.unspin();
    this.move = null;
    this.clock = 0;
    this.cooldown = 0;
    this.taps = [-9, -9];
  }

  get locked() { return this.move !== null; }

  before(dt, input) {
    const g = this.game, P = g.player;
    this.unspin();
    this.clock += dt;
    this.cooldown -= dt;
    // nothing to do tricks with, or a Flight-tab move (free fall, hero landing) has the suit
    if (!P.alive || P.powerless || g.freezePlayer || g.maneuvers?.locked || g.melee?.move || g.abilities?.locked) { this.move = null; return; }
    // moved by something else (a jump across town, a restart): the move is off
    if (this.move && P.pos.distanceToSquared(this.last) > 64) this.move = null;
    if (this.move?.skid && input.hit('Space')) this.end(); // jump out of the slide
    this.barrelRoll(input);
    if (!this.move && this.cooldown <= 0) this.choose(input);
    const m = this.move;
    if (m) m.drive?.(Math.min(1, (m.t + dt) / m.dur));
  }

  after(dt) {
    const m = this.move, P = this.game.player;
    if (!m) return;
    if (!P.alive) { this.move = null; return; }
    m.t += dt;
    const u = Math.min(1, m.t / m.dur);
    m.settle(u, dt);
    P.model.root.position.copy(P.pos);
    this.last.copy(P.pos);
    if (this.move === m && u >= 1) this.end();
  }

  // ---------------- choosing ----------------
  barrelRoll(input) {
    const P = this.game.player;
    SIDES.forEach(([dir, codes], i) => {
      if (!hit(input, ...codes)) return;
      const again = this.clock - this.taps[i] <= TAP;
      this.taps[i] = this.clock;
      if (P.grounded || this.move) this.taps[i] = -9;
      else if (again && P.startRoll(dir)) this.taps[i] = -9;
    });
  }

  choose(input) {
    const P = this.game.player;
    if (P.grounded || P.rollT > 0) return; // every trick starts in the air
    if (input.hit('KeyU')) this.loop();
    else if (input.hit('KeyZ')) this.reversal();
    else if (input.hit('KeyV')) {
      const side = (down(input, 'KeyD', 'ArrowRight') ? 1 : 0) - (down(input, 'KeyA', 'ArrowLeft') ? 1 : 0);
      if (down(input, 'KeyS', 'ArrowDown')) this.flip(-1);
      else if (side) this.corkscrew(side);
      else this.flip(1);
    } else if (input.hit('Space')) this.wallKick();
    else if (down(input, 'KeyW', 'ArrowUp') && down(input, 'KeyC', 'ControlLeft', 'ControlRight')) this.skid();
  }

  start(dur, move) {
    this.move = { t: 0, dur, ...move };
    this.last.copy(this.game.player.pos);
  }

  end() { this.move = null; this.cooldown = 0.25; }

  // ---------------- the world around the suit ----------------
  get foot() { return 0.98 * this.game.player.def.build.scale; }

  floorAt(x, y, z) {
    const city = this.game.city;
    return city.waterAt(x, z, y - this.foot) ? HOVER_Y : city.heightAt(x, z, y);
  }

  /** Clear air under the boots. */
  height() {
    const p = this.game.player.pos;
    return p.y - this.foot - this.floorAt(p.x, p.y, p.z);
  }

  inside(x, y, z) { return this.game.city.pointInside(_p.set(x, y, z)); }

  /** Room for the whole suit at p: under the ceiling, above the floor and clear of walls. */
  open(p) {
    const r = this.game.player.radius + 0.6;
    if (p.y > CEILING - 2 || p.y - this.foot < this.floorAt(p.x, p.y, p.z) - 0.1) return false;
    return ![[0, 0, 0], [r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [0, r, 0]].some(([x, y, z]) => this.inside(p.x + x, p.y + y, p.z + z));
  }

  /** True if carrying on at `v` for `secs` would run into a building or the ground. */
  blocked(v, secs = 0.15) {
    const { pos, radius } = this.game.player, speed = v.length();
    if (speed < 0.5) return false;
    const far = speed * secs + radius + 0.5;
    for (let d = 1; ; d += 2) {
      const k = Math.min(d, far) / speed;
      if (this.inside(pos.x + v.x * k, pos.y + v.y * k, pos.z + v.z * k)) return true;
      if (d >= far) return false;
    }
  }

  /** Keeps an airborne move from ending in a landing half way round. */
  aloft() {
    const P = this.game.player, p = P.pos;
    const least = this.floorAt(p.x, p.y, p.z) + this.foot + 0.45;
    P.grounded = false;
    if (p.y < least && least - p.y < 1.5 && !this.inside(p.x, least, p.z)) p.y = least;
  }

  /** The way out from a wall within reach on any side, or null. */
  wall() {
    const { pos, radius } = this.game.player;
    for (let reach = radius + 0.4; reach <= radius + 1.6; reach += 0.4) {
      const out = new THREE.Vector3();
      for (let i = 0; i < 16; i++) {
        const x = Math.cos((i / 16) * TAU), z = Math.sin((i / 16) * TAU);
        if (this.inside(pos.x + x * reach, pos.y, pos.z + z * reach)) { out.x -= x; out.z -= z; }
      }
      if (out.lengthSq() > 0.01) return out.normalize();
    }
    return null;
  }

  // ---------------- posing ----------------
  face(yaw) {
    const P = this.game.player;
    P.bodyYaw = yaw;
    P.model.root.rotation.y = yaw + Math.PI;
  }

  /** Adds to this frame's pose. `leg` returns [hip, knee]; `arm` returns [forward, out, elbow]. */
  pose({ lean = 0, torso = 0, leg, arm }) {
    const { body, joints } = this.game.player.model;
    body.rotation.x += lean;
    joints.torso.rotation.x += torso;
    if (leg) joints.legs.forEach((l, i) => {
      const [hip, knee] = leg(l, i);
      l.hip.rotation.x += hip;
      l.knee.rotation.x += knee;
    });
    if (arm) joints.arms.forEach((a, i) => {
      const [x, z, elbow] = arm(a, i);
      a.sh.rotation.x += x;
      a.sh.rotation.z += z;
      a.el.rotation.x += elbow;
    });
  }

  lowestAnkle() {
    const { root, joints } = this.game.player.model;
    root.updateWorldMatrix(true, true);
    return Math.min(...joints.legs.map((l) => l.ankle.getWorldPosition(_p).y));
  }

  /** animate() never resets body.rotation.y, so a corkscrew's spin is taken back here. */
  unspin() {
    if (this.spun) this.spun.body.rotation.y -= this.spun.angle;
    this.spun = null;
  }

  // ---------------- the moves ----------------
  loop() {
    const P = this.game.player;
    if (this.height() < 0.8) return;
    const h = heading(P.yaw), from = P.pos.clone(), yaw = P.yaw, fly = P.fly;
    const speed = Math.hypot(P.vel.x, P.vel.z), pace = clamp(speed, 28, 70);
    const at = (R, u, out) => out.copy(from).addScaledVector(h, R * (Math.sin(u * TAU) + 1.2 * u)).addScaledVector(UP, R * (1 - Math.cos(u * TAU)));
    const fits = (R) => {
      for (let i = 0; i <= 48; i++) if (!this.open(at(R, i / 48, _v))) return false;
      return true;
    };
    const wide = clamp(pace * 0.22, 9, 15);
    const R = [wide, wide * 0.7, 5.5].find(fits);
    if (!R) { this.game.flashSub?.('NO ROOM TO LOOP'); return; }
    const dur = clamp((TAU * R) / pace, 1.1, 1.9);
    const along = (u, out) => out.copy(h).multiplyScalar(R * (TAU * Math.cos(u * TAU) + 1.2)).addScaledVector(UP, R * TAU * Math.sin(u * TAU)).divideScalar(dur);
    this.start(dur, {
      drive: (u) => { along(u, P.vel); P.fly = fly; },
      settle: (u) => {
        at(R, u, _v);
        if (this.inside(_v.x, _v.y, _v.z)) { P.vel.multiplyScalar(0.3); this.end(); return; }
        P.pos.copy(_v);
        this.game.city.collideSphere(P.pos, P.radius, contact);
        this.game.city.solids.push(P.pos, 0.4 * P.def.build.scale, P.pos.y - this.foot + 0.3, P.pos.y + 0.9 * P.def.build.scale, P.vel);
        along(u, P.vel);
        if (u >= 1) P.vel.copy(h).multiplyScalar(speed); // level out at the speed you came in with
        P.grounded = false;
        P.thrust = 1;
        this.face(yaw);
        // nose along the circle: prone going out, upright climbing, on its back over the top
        const k = swell(u), base = P.model.body.rotation.x;
        P.model.bank.rotation.z *= 1 - k;
        this.pose({ lean: -u * TAU + (Math.PI / 2 - base) * k, arm: () => [0.3 * k, 0, 0] });
      },
    });
    this.game.audio.roll();
  }

  corkscrew(side) {
    const P = this.game.player, height = this.height();
    if (height < 0.8) return;
    const f = P.lookDir(new THREE.Vector3());
    if (height < 4 && f.y < 0) f.setY(0).normalize();
    const speed = clamp(P.vel.length() + 18, 42, 110);
    if (this.blocked(_v.copy(f).multiplyScalar(speed), 0.25)) return;
    const right = new THREE.Vector3().crossVectors(f, UP).normalize(), over = new THREE.Vector3().crossVectors(right, f);
    const yaw = P.yaw;
    this.start(0.9, {
      drive: (u) => {
        const a = TAU * 2 * ease(u), w = 10 * swell(u);
        P.vel.copy(f).multiplyScalar(speed).addScaledVector(right, side * Math.sin(a) * w).addScaledVector(over, Math.cos(a) * w);
        if (P.vel.y < 0 && this.height() < 1.5) P.vel.y = 0;
        if (this.blocked(P.vel, 0.12)) { P.vel.multiplyScalar(0.25); this.end(); }
      },
      settle: (u) => {
        this.aloft();
        P.thrust = 1;
        this.face(yaw);
        const k = swell(u), { body } = P.model;
        this.pose({
          lean: (Math.PI / 2 - Math.asin(f.y) - body.rotation.x) * k,
          arm: (a) => [a.side === -side ? (-2.9 - a.sh.rotation.x) * k : 0, 0, 0], // leading fist out front
        });
        // Euler XYZ turns about y before x: a spin about the suit's own long axis
        this.spun = { body, angle: side * TAU * 2 * ease(u) };
        body.rotation.y += this.spun.angle;
      },
    });
    this.game.audio.roll();
  }

  /** way: 1 front flip, -1 back vault */
  flip(way) {
    const P = this.game.player;
    if (this.height() < 0.8) return;
    const keep = P.vel.clone(), fly = P.fly, yaw = P.yaw;
    if (way < 0) {
      const h = heading(yaw);
      keep.set(keep.x * 0.5 - h.x * 5, 11, keep.z * 0.5 - h.z * 5);
    } else keep.y = clamp(keep.y, 3, 12);
    this.start(way < 0 ? 0.75 : 0.65, {
      drive: (u) => {
        P.vel.set(keep.x, 0, keep.z);
        if (this.blocked(P.vel)) keep.x = keep.z = P.vel.x = P.vel.z = 0;
        P.vel.y = keep.y * (1 - 0.8 * u);
        P.fly = fly;
      },
      settle: (u) => {
        this.aloft();
        this.face(yaw);
        const k = swell(u, 0.3);
        this.pose({
          lean: way * TAU * ease(u),
          torso: 0.35 * way * k,
          leg: () => (way > 0 ? [-1.4 * k, 1.9 * k] : [-0.6 * k, 1.1 * k]),
          arm: () => (way > 0 ? [-0.8 * k, 0, -1.1 * k] : [-2.4 * k, 0.3 * k, 0]),
        });
      },
    });
    this.game.audio.roll();
  }

  wallKick() {
    const P = this.game.player, out = this.wall();
    if (!out) return;
    // keep the speed along the wall, and swap the speed into it for a shove away
    const v = P.vel, into = v.x * out.x + v.z * out.z;
    v.set((v.x - out.x * into) * 0.8 + out.x * 22, 13, (v.z - out.z * into) * 0.8 + out.z * 22);
    const fly = P.fly, yaw = Math.atan2(-out.x, -out.z);
    this.start(0.45, {
      drive: () => { P.fly = fly; },
      settle: (u) => {
        this.aloft();
        this.face(yaw);
        const k = swell(u, 0.25);
        this.pose({
          lean: 0.4 * k,
          leg: (l, i) => (i ? [0.7 * k, 0.2 * k] : [-1.2 * k, 1.7 * k]),
          arm: (a, i) => [(i ? -1.3 : 0.7) * k, a.side * 0.5 * k, -0.5 * k],
        });
      },
    });
    this.game.audio.roll();
  }

  reversal() {
    const g = this.game, P = g.player;
    if (g.dashCd > 0) return;
    g.dashCd = DASH_COOLDOWN;
    const from = P.vel.clone(), flat = Math.hypot(from.x, from.z), pitch = P.pitch;
    let turn = angleDiff(P.yaw, flat > 4 ? Math.atan2(from.x, from.z) : P.yaw + Math.PI);
    if (Math.abs(turn) < 0.6) turn = Math.PI; // flying backwards: still come about
    const to = heading(P.yaw + turn).multiplyScalar(clamp(flat * 0.85, 16, 60));
    to.y = clamp(-from.y, -10, 20);
    let done = 0;
    this.start(0.32, {
      drive: (u) => {
        const k = ease(u);
        P.yaw += turn * (k - done); // added, so that the mouse still steers
        P.pitch -= 2 * pitch * (k - done);
        done = k;
        P.vel.lerpVectors(from, to, k);
        if (this.blocked(P.vel)) P.vel.set(0, 0, 0);
      },
      settle: (u) => {
        this.aloft();
        this.face(P.yaw);
        const k = swell(u, 0.4);
        this.pose({ lean: -0.45 * k, leg: () => [-0.9 * k, 1.3 * k], arm: (a) => [-0.4 * k, a.side * 0.8 * k, -0.4 * k] });
      },
    });
    g.audio.roll();
  }

  skid() {
    const { player: P, city, fx, audio } = this.game;
    const speed = Math.hypot(P.vel.x, P.vel.z);
    if (speed < 18 || this.height() > 7 || city.waterAt(P.pos.x, P.pos.z, P.pos.y - this.foot)) return;
    const dir = new THREE.Vector3(P.vel.x / speed, 0, P.vel.z / speed);
    if (this.blocked(_v.copy(dir).multiplyScalar(speed), 0.25)) return;
    let s = Math.min(speed, 45), landed = false;
    const leave = () => { P.grounded = false; this.end(); };
    this.start(6, {
      skid: true,
      drive: () => P.vel.set(0, 0, 0), // update() stands still; the slide is all done below
      settle: (u, dt) => {
        const sc = P.def.build.scale, foot = this.foot, pos = P.pos;
        s = Math.max(0, s - (s * 1.1 + 9) * dt);
        P.vel.copy(dir).multiplyScalar(s);
        this.face(Math.atan2(-dir.x, -dir.z));
        for (let left = s * dt; left > 0; left -= 0.5) {
          const step = Math.min(left, 0.5), x = pos.x + dir.x * step, z = pos.z + dir.z * step;
          if (this.inside(x + dir.x * P.radius, pos.y, z + dir.z * P.radius)) { P.vel.set(0, 0, 0); break; }
          if (city.waterAt(x, z, pos.y - foot)) { leave(); return; }
          pos.x = x; pos.z = z;
        }
        pos.y += 0.25 * sc;
        city.collideSphere(pos, 0.45 * sc, contact);
        pos.y -= 0.25 * sc;
        city.solids.push(pos, 0.36 * sc, pos.y - foot + 0.3, pos.y + 0.9 * sc, P.vel);
        s = clamp(P.vel.dot(dir), 0, s);
        const floor = city.heightAt(pos.x, pos.z, pos.y), gap = pos.y - foot - floor;
        if (landed && gap > 1.2) { P.vel.y = -2; leave(); return; } // slid off a ledge
        if (gap >= -0.6) { // further down than that, the "floor" is something overhead
          if (landed || gap <= 30 * dt) {
            pos.y = floor + foot;
            if (!landed) {
              P.shake += 0.35;
              fx.sparks(_v.set(pos.x, floor + 0.1, pos.z), SPARK, 14);
              audio.roll();
            }
            landed = true;
          } else pos.y -= 30 * dt;
        }
        P.grounded = landed;
        if (landed && s > 5) {
          _v.set(pos.x, pos.y - foot + 0.1, pos.z);
          fx.sparks(_v, SPARK, 1);
          fx.smoke.puff(_v, -dir.x * 1.5, 0.6, -dir.z * 1.5, 0.55, 0.6, 0.15, 0.9, 0.3);
        }
        // lean back on a leading leg, then straighten up as the slide runs out
        const k = Math.min(1, this.move.t / 0.15) * (landed ? ease(clamp((s - 1.5) / 8, 0, 1)) : 1);
        P.model.root.position.copy(pos);
        const sole = this.lowestAnkle();
        this.pose({
          lean: -0.4 * k,
          torso: 0.3 * k,
          leg: (l, i) => (i ? [-0.15 * k, 1.3 * k] : [-0.6 * k, 0.25 * k]),
          arm: (a) => [-0.3 * k, a.side * 0.8 * k, -0.6 * k],
        });
        P.model.body.position.y += sole - this.lowestAnkle(); // bent knees must not lift or sink the boots
        if (s < 1.5) { if (landed) P.vel.set(0, 0, 0); this.end(); }
      },
    });
  }
}
