import * as THREE from 'three';
import { clamp, damp, angleDiff, rand } from '../core/util.js';
import { Ride } from './ride.js';
import { Rider } from './rider.js';
import { RideSound } from './rideSound.js';
import { RideFx } from './rideFx.js';
import { Garage } from './garage.js';
import { TOUGH, SCOOTER_TOUGH } from './wrecks.js';
import { Dash } from '../ui/dash.js';
import { Bodywork } from '../world/driven.js';

// Taking a parked car, scooter or motorbike and driving it. How it moves is ride.js, how he sits
// in it rider.js; here is everything between: getting in and out, the controls, what a knock does
// to it and to whoever is in the way, and what happens once it has had enough.

const REACH = 1.7;         // metres from the door at which it is offered
const IN = 1.15, OUT = 0.95; // seconds to climb in and out
const HURTS = 2.5;         // m/s from which someone is knocked down rather than stepping aside
const THROWN = 8.5;        // m/s into something that pitches a rider over the bars
const FUSE = 4.2;          // seconds alight before it goes up
const NAMES = { car: 'CAR', van: 'VAN', scooter: 'SCOOTER', motorbike: 'MOTORBIKE' };
const STOLEN = new Set(['traffic', 'rider']); // taken from under whoever was driving it (see Garage.nearest)
const TITLES = { 0: 'Saloon', 1: 'SUV', 2: 'Van', 3: 'Hatchback', scooter: 'Scooter', motorbike: 'Motorbike' };

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _at = new THREE.Vector3(), _way = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const met = { hit: false, nx: 0, ny: 0, nz: 0 };
const ease = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Driving {
  constructor(game) {
    this.game = game;
    this.garage = game.garage = new Garage(game);
    this.rider = new Rider(game.player);
    this.sound = new RideSound(game.audio);
    this.fx = new RideFx(game);
    this.dash = new Dash(game.input);
    this.loose = [];      // still rolling with nobody at the wheel
    this.touched = [];    // people it is up against this frame
    this.knocks = [];     // when he last ran into people
    this.want = { gas: 0, brake: 0, steer: 0, hand: false };
    this.sat = { steer: 0, lean: 0, gas: 0, brake: 0, speed: 0, foot: 0, shoot: 0, inn: 0, door: 0, side: -1 };
    this.heard = { rev: 0, idle: 0, red: 1, gas: 0, speed: 0, slip: 0, wheelspin: 0, shift: 0, wet: false, air: 0, alive: true };
    this.shown = { kmh: 0, rev: 0, idle: 0, red: 1, gear: 'N', harm: 0, steer: 0, gas: 0, brake: 0, hand: false, name: '', missile: 0, wanted: 0 };
    this.box = { x: 0, z: 0, hx: 1, hz: 1, vx: 0, vz: 0 };
    this.path = { x: 0, z: 0, vx: 0, vz: 0, hw: 1, hl: 1, yaw: 0, y0: 0, y1: 1 };
    this.pose = { steer: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], door: 0 };
    this.hips = new THREE.Vector3();
    // what every other move sees while he drives: he can look and shoot, and nothing else
    const { input } = game, no = { value: () => false };
    this.seat = Object.create(game.still, {
      fire: { get: () => this.phase === 'drive' && input.fire },
      missile: { get: () => this.phase === 'drive' && (input.missile || input.altPressed || input.hit('Digit2')) },
      mouseAlt: { value: false }, altPressed: { value: false }, down: no, hit: no, pressed: { value: new Set() }, keys: { value: new Set() },
    });
    this.phase = null;
  }

  get active() { return !!this.phase; }
  get locked() { return !!this.phase; }
  /** Glass and steel round him, or only a saddle under him. */
  get inside() { return !!this.ride && this.ride.kit.car && this.phase === 'drive'; }

  reset() {
    for (const body of this.made || []) body.dispose();
    this.made = null;
    if (this.phase) this.letGo();
    for (const l of this.loose) l.body.dispose();
    this.loose.length = this.knocks.length = 0;
    this.garage.reset();
    this.fx.reset();
    this.game.city?.people?.beware?.(null);
    if (this.game.city?.traffic.others) this.game.city.traffic.others.length = 0;
  }

  /** Builds one of each kind of vehicle and its shaders behind the loading bar, so that the first door opens without a pause. */
  prime(ahead) {
    this.made = [0, 1, 2, 3, 'scooter', 'motorbike'].map((kind, i) => {
      const body = new Bodywork(kind, _spark, { fine: /high|ultra/.test(this.game.settings.quality) });
      if (i < 4) body.dent({ x: 0, y: 0.7, z: 2 }, { x: 0, y: 0, z: -1 }, 0.05, 0.5); // the first on each kind takes far longer than the rest
      body.root.position.copy(ahead(i * 3 - 8, 0, -14));
      this.game.scene.add(body.root);
      return body;
    });
    this.fx.prime();
  }

  // ------------------------------------------------------------ getting in
  /** What could be driven off from where he stands, for the prompt. */
  offer() {
    const P = this.game.player;
    if (this.phase || this.game.net.caught) return null;
    const found = this.garage.nearest(P.pos, REACH + P.def.build.scale * 0.4);
    if (!found) return null;
    const giant = P.def.build.scale > 1.2, four = found.name === 'car' || found.name === 'van';
    return { kind: 'drive', found, d: found.d, giant, label: giant ? `This suit is too big for the ${found.name}` : `${STOLEN.has(found.source) ? 'Steal' : four ? 'Drive' : 'Ride'} the ${found.name}` };
  }

  enter(found) {
    const G = this.game, P = G.player;
    if (P.def.build.scale > 1.2) { G.flashSub(`TOO BIG FOR THE ${NAMES[found.name]}`); return; }
    const taken = this.garage.take(found);
    if (!taken) return;
    if (STOLEN.has(found.source)) G.shield.offence(1, 'stolen');
    const { body, kind, x, y, z, yaw, harm = 0 } = taken;
    this.body = body;
    if (!body.root.parent) G.scene.add(body.root);
    this.ride = new Ride(body.kit, x, y, z, yaw);
    this.ride.settle(G.city);
    taken.ride = this.ride;
    taken.onHarm = (force) => this.shot(force);
    this.tough = body.kit.car ? TOUGH : SCOOTER_TOUGH;
    this.kind = kind;
    this.harm = Math.min(0.9, harm / this.tough);
    this.target = null;
    this.fuse = null;
    this.hitT = 0; this.lookT = 9; this.waterT = 0; this.stillT = 0;
    this.warned = false;
    this.phase = 'in';
    this.t = 0;
    this.from = P.pos.clone();
    this.fromYaw = P.bodyYaw;
    this.view = { yaw: yaw - Math.PI };
    this.rider.mount(body.kit, body);
    this.rider.hips(body.kit, this.hips);
    // two-wheelers from whichever side he came
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.sat.side = body.kit.car ? -1 : Math.sign((P.pos.x - x) * c - (P.pos.z - z) * s) || -1;
    P.vel.set(0, 0, 0);
    G.abilities.cancel(); G.maneuvers.cancel?.();
    G.tricks.move = null; G.melee.move = null; G.melee.guarding = false;
    this.fx.start(body.kit);
    this.sound.door(true);
    this.dash.show(body.kit, { touch: G.input.isTouch, onOut: () => this.leave() });
  }

  /** Asks to get out: it is brought to a stop first. */
  leave() {
    if (this.phase === 'drive') this.wantsOut = !this.wantsOut || !!this.fuse;
  }

  /** Where he can stand beside it: by his own door if there is room, else wherever there is. */
  spot(out) {
    const { ride, body } = this, { hw, hl } = body.kit.size, k = this.game.player.def.build.scale;
    const side = this.sat.side, wide = hw + 0.42 * k;
    const own = body.kit.car ? this.rider.stand(body.kit) : { x: wide, z: body.kit.step?.z ?? 0 }; // clear of the door as it shuts
    const at = [[side * Math.abs(own.x), own.z], [-side * wide, body.kit.step?.z ?? 0], [side * wide, -hl * 0.6], [-side * wide, -hl * 0.6], [0, -hl - 0.7], [0, hl + 0.7]];
    for (let i = 0; i < at.length; i++) {
      const [x, z] = ride.at(at[i][0], at[i][1]);
      if (this.clear(x, z, k, out)) return i;
    }
    const [x, z] = ride.at(at[0][0], at[0][1]);
    out.set(x, ride.h + 0.98 * k, z);
    return -1;
  }

  clear(x, z, k, out) {
    const { city } = this.game, h = this.ride.h;
    if (city.waterAt(x, z, h)) return false;
    const floor = this.ride.road(city, x, z, h + 0.4);
    if (Math.abs(floor - h) > 0.7) return false;
    out.set(x, floor + 0.98 * k, z);
    _w.copy(out);
    city.collideSphere(_w, 0.38 * k, met);
    city.block(_w, 0.36 * k, floor + 0.4, floor + 1.7 * k);
    city.solids.push(_w, 0.34 * k, floor + 0.3, floor + 1.8 * k);
    return Math.hypot(_w.x - x, _w.z - z) < 0.06;
  }

  // ------------------------------------------------------------ each frame
  before(dt, input) {
    if (!this.phase) return;
    const P = this.game.player;
    if (!P.alive) { this.abandon(); this.phase = null; return; }
    if (this.phase === 'thrown') return;
    if (this.phase === 'drive' && input.hit('KeyF')) { input.pressed.delete('KeyF'); this.leave(); }
    this.read(input);
  }

  /** The keys, or the wheel and pedals on the glass. */
  read(input) {
    const w = this.want, t = input.t, touch = input.isTouch;
    const key = (...codes) => (input.down(...codes) ? 1 : 0);
    w.steer = clamp(key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight') + (t.steer || 0), -1, 1);
    w.gas = Math.max(key('KeyW', 'ArrowUp'), t.gas ? 1 : 0);
    w.brake = Math.max(key('KeyS', 'ArrowDown'), t.brake ? 1 : 0);
    w.hand = !!(key('Space') || t.hand);
    this.sound.horn(!!(key('KeyQ') || t.horn) && this.phase === 'drive');
    this.ride.help = touch;
    if (this.phase !== 'drive') { w.gas = w.brake = w.steer = 0; w.hand = true; return; }
    if (this.wantsOut) {
      if (w.gas && !this.fuse) this.wantsOut = false; // he has thought better of it
      else { w.gas = 0; const v = this.ride.along; w.brake = v > 0.4 ? 1 : 0; w.hand = v <= 0.4; if (v < -0.4) { w.gas = 1; } }
    }
    // a thumb is not a steering wheel: let go, and it lines itself up with the street
    if (touch && Math.abs(w.steer) < 0.05 && Math.abs(this.ride.along) > 5 && !w.hand) {
      const off = wrap((this.ride.yaw - Math.round(this.ride.yaw / (Math.PI / 2)) * (Math.PI / 2)));
      if (Math.abs(off) < 0.17) w.steer = clamp(-off * 1.5, -0.12, 0.12);
    }
  }

  /** In place of the player's own update. */
  move(dt) {
    const G = this.game, P = G.player;
    P.ride(dt, this.seat, G.settings);
    this.t += dt;
    if (this.phase === 'thrown') return this.tumble(dt);
    const { ride } = this;
    ride.wet = G.settings.weather === 'rain';
    if (this.phase === 'drive' || this.phase === 'in' || this.phase === 'out') this.roll(dt);
    if (!this.ride) return; // that was the end of it
    if (this.phase === 'in') this.climbIn();
    else if (this.phase === 'out') this.climbOut();
    if (!this.ride) return;
    this.place(this.body, ride, this.sat.door);
    this.settleHim(dt);
    this.turnView(dt);
  }

  roll(dt) {
    const G = this.game, { city } = G, { ride } = this;
    ride.dead = this.harm >= 1;
    this.meetPeople(dt);
    ride.update(dt, this.want, city, null);
    this.feelHits(dt);
    if (!this.ride || this.phase === 'thrown') return;
    if (ride.fallen) { this.throwOff(0.9); return; }
    // into the river or the sea
    if (city.waterAt(ride.x, ride.z, ride.h)) { this.sink(); return; }
    if (this.harm >= 1) {
      if (this.fuse === null) {
        this.fuse = FUSE; this.wantsOut = true;
        this.sound.die();
        G.banner('GET OUT', 'IT IS ABOUT TO BLOW');
      }
      if ((this.fuse -= dt) <= 0) { this.blowUp(this.body, this.ride, true); return; }
    }
    if (this.phase === 'drive' && this.wantsOut && ride.speed < 0.6) this.stepOut();
  }

  climbIn() {
    const k = clamp(this.t / IN, 0, 1), s = this.sat;
    s.inn = ease(clamp((k - 0.22) / 0.62, 0, 1));
    s.door = k < 0.3 ? ease(k / 0.3) : 1 - ease(clamp((k - 0.78) / 0.22, 0, 1));
    if (k > 0.8 && !this.shut) { this.shut = true; if (this.body.kit.car) this.sound.door(false); this.sound.start(this.kind); this.sound.starter(); }
    if (k < 1) return;
    this.phase = 'drive';
    this.shut = this.wantsOut = false;
    s.inn = 1; s.door = 0;
  }

  stepOut() {
    this.phase = 'out';
    this.t = 0;
    this.wantsOut = false;
    this.exit = new THREE.Vector3();
    this.exitBy = this.spot(this.exit);
    if (!this.body.kit.car && this.exitBy === 1) this.sat.side *= -1;
    if (this.harm < 1) this.sound.stop();
    this.sound.door(true);
  }

  climbOut() {
    const k = clamp(this.t / OUT, 0, 1), s = this.sat;
    s.inn = 1 - ease(clamp((k - 0.2) / 0.6, 0, 1));
    s.door = k < 0.28 ? ease(k / 0.28) : 1 - ease(clamp((k - 0.76) / 0.24, 0, 1));
    if (k < 1) return;
    if (this.body.kit.car) this.sound.door(false);
    const { body, ride, harm, fuse, exit } = this, P = this.game.player;
    this.letGo();
    P.pos.copy(exit); P.prevPos.copy(exit);
    P.grounded = true;
    this.part(body, ride, harm, fuse);
  }

  /** What becomes of it once he has got off: left standing, or still rolling, or still burning. */
  part(body, ride, harm, fuse) {
    if (ride.speed < 0.3 && !ride.fallen && harm < 1) { this.stand(body, ride, harm); return; }
    this.garage.driven = null; // free to take another meanwhile
    this.garage.refresh();
    this.loose.push({ body, ride, harm, fuse: harm >= 1 ? fuse ?? FUSE : null, t: 0 });
  }

  /** Harm is counted in palm bolts once it is left, as for everything else on the street. */
  stand(body, ride, harm) { this.garage.leave(body, ride, Math.min(0.9, harm) * (body.kit.car ? TOUGH : SCOOTER_TOUGH)); }

  /** He is himself again: every joint back as it was, the screen and the sounds put away. */
  letGo() {
    const P = this.game.player, m = P.model;
    this.phase = null;
    this.rider.leave();
    if (m) { m.root.rotation.set(0, P.bodyYaw + Math.PI, 0, 'XYZ'); m.body.rotation.z = 0; }
    this.sound.horn(false);
    this.sound.stop();
    this.dash.hide();
    this.fx.stop();
    this.body = this.ride = this.target = null;
    this.wantsOut = this.shut = false;
    this.game.city?.people?.beware?.(null);
    P.bodyPitch = 0;
  }

  /** Dead, or taken off it: it rolls on without him. */
  abandon() {
    if (!this.phase) return;
    const { body, ride, harm, fuse } = this;
    this.letGo();
    if (body) this.part(body, ride, harm, fuse);
  }

  // ------------------------------------------------------------ where he and it are
  place(body, ride, door = 0) {
    const p = ride.posture, pose = this.pose, { root, sprung } = body;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    sprung.rotation.set(-p.pitch, 0, p.roll);
    pose.steer = ride.steer; pose.door = door; pose.window = body === this.body ? this.rider.out : 0;
    ride.w.forEach((w, i) => {
      const corner = p.y + w.z * p.pitch + w.x * p.roll;
      pose.spin[i] = w.spin % (Math.PI * 2);
      pose.drop[i] = Math.max(w.ground, corner - 0.12) - p.y;
    });
    body.pose(pose);
    body.brake(ride.stop > 0.05 || ride.hand);
    if (body.foot) { // its shade lies along the road, not along the car
      const g = ride.w, n = g.length;
      let front = 0, back = 0;
      for (const w of g) if (w.front) front += w.ground / (n / 2); else back += w.ground / (n / 2);
      body.foot.rotation.x = -Math.atan((front - back) / ride.base);
      body.foot.position.y = (front + back) / 2 - p.y + 0.02;
    }
  }

  /** Puts him in the seat, and works out the joints. */
  settleHim(dt) {
    const { ride, sat } = this, P = this.game.player, m = P.model, G = this.game;
    Object.assign(sat, { steer: ride.steer, lean: ride.lean, gas: ride.gas, brake: ride.stop, speed: ride.along, shoot: G.abilities.gunW || 0 });
    const stopped = ride.kit.car ? 0 : 1 - clamp((ride.speed - 0.6) / 1.6, 0, 1);
    sat.foot = damp(sat.foot, stopped, 7, dt);
    if (!ride.kit.car) ride.lean += (stopped * 0.05 * sat.side - ride.lean) * Math.min(1, dt * 5) * stopped;
    P.bodyYaw = ride.yaw - Math.PI;
    P.stride = 0;
    const shift = this.rider.pose(dt, sat);
    _e.set(-ride.pitch, ride.yaw, ride.spec.two ? -ride.lean : ride.roll);
    _q.setFromEuler(_e);
    _v.copy(this.hips);
    if (shift) _v.add(shift);
    _v.applyQuaternion(_q);
    _v.x += ride.x; _v.y += ride.h; _v.z += ride.z;
    // walks the last step to the door, and ends where there is room for him
    const near = this.phase === 'in' ? 1 - ease(clamp(this.t / (IN * 0.3), 0, 1)) : 0;
    const away = this.phase === 'out' ? ease(clamp((this.t / OUT - 0.62) / 0.38, 0, 1)) : 0;
    if (near) _v.lerp(this.from, near);
    if (away) _v.lerp(this.exit, away);
    P.pos.copy(_v);
    P.vel.set(ride.vx, ride.vh, ride.vz);
    m.root.position.copy(P.pos);
    const upright = Math.max(near, away);
    if (upright) _q.slerp(_at2(ride.yaw), upright);
    m.root.rotation.setFromQuaternion(_q, 'YXZ'); // in this order his turn stays apart from his lean, whoever sets it again
    P.bodyPitch = 0;
  }

  /** The view swings round behind it by itself, unless he is looking somewhere. */
  turnView(dt) {
    const P = this.game.player, { ride, view } = this, v = ride.along;
    // where it is going counts as well as where it points, so a slide can be seen into
    const travel = ride.speed > 4 && v > 0 ? clamp(Math.atan2(ride.across, v), -0.5, 0.5) * 0.55 : 0;
    const goal = ride.yaw + travel - Math.PI, turn = angleDiff(view.yaw, goal) * (1 - Math.exp(-6.5 * dt));
    view.yaw += turn;
    P.yaw += turn;
    const looked = Math.abs(P.looked || 0);
    this.lookT = looked > 0.0015 || this.game.input.fire ? 0 : this.lookT + dt;
    const back = this.lookT > 1.25 && ride.speed > 1.5 ? clamp((this.lookT - 1.25) * 1.5, 0, 1) * 3.2 : this.phase === 'in' ? 3 : 0;
    if (!back) return;
    P.yaw += angleDiff(P.yaw, view.yaw) * (1 - Math.exp(-back * dt));
    P.pitch = damp(P.pitch, -0.1 + ride.pitch * 0.7, back, dt);
  }

  /** What the camera wants to know: how far back, how high, and how wide a view. */
  get chase() {
    if (!this.phase) return null;
    const c = (this.chased ??= { dist: 0, up: 0, over: 0, fov: 0 });
    const car = this.body ? this.body.kit.car : false, h = this.body ? this.body.kit.size.h : 1.2, v = this.ride ? this.ride.speed : 0;
    c.dist = (car ? 4.5 + h * 0.75 : 3.7) + Math.min(v, 40) * 0.045;
    c.up = car ? h * 0.42 : 0.62;
    c.over = car ? 0.75 + h * 0.2 : 0.55;
    c.fov = Math.min(12, v * 0.32);
    return c;
  }

  /** For the motion blur: how far it goes while a camera's shutter is open, and the box round it that stays sharp. Null when slow. */
  get motion() {
    const { ride } = this;
    if (!ride || this.phase !== 'drive' || ride.speed < 9) return null;
    const m = (this.moving ??= { shift: new THREE.Vector3(), box: new THREE.Matrix4(), road: 0 }), { hw, hl, h } = ride.kit.size, car = ride.kit.car;
    m.road = ride.h; m.tread = car ? 0.93 : 0.2;
    m.shift.set(ride.vx, 0, ride.vz).multiplyScalar(clamp((ride.speed - 9) / 11, 0, 1) / 75);
    // a rider sits higher and wider than his bike; the road under it is left out
    const high = car ? h + 0.12 : 2.1;
    _e.set(-ride.pitch, ride.yaw, ride.spec.two ? -ride.lean : ride.roll);
    _v.set(0, high / 2 + 0.04, 0).applyQuaternion(_q.setFromEuler(_e));
    _v.x += ride.x; _v.y += ride.h; _v.z += ride.z;
    m.box.compose(_v, _q, _w.set(car ? hw + 0.16 : 0.75, high / 2, hl + 0.16)).invert();
    return m;
  }

  // ------------------------------------------------------------ running into things
  feelHits(dt) {
    this.hitT -= dt;
    const { ride, body } = this;
    let worst = null;
    for (const h of ride.hits) if (!worst || h.into > worst.into) worst = h;
    this.scraping = damp(this.scraping || 0, worst && worst.slide > 2 ? 1 : 0, 10, dt);
    this.sound.scrape(this.scraping > 0.05 ? this.scraping : 0);
    if (!worst) return;
    if (worst.slide > 3) this.fx.sparks(worst.x, ride.h + 0.5, worst.z, worst.nx, worst.nz, worst.slide * 0.5);
    if (worst.into < 1.2 || this.hitT > 0) return;
    this.hitT = 0.22;
    this.struck(body, ride, worst, true);
    const P = this.game.player;
    if (!this.ride) return;
    if (!ride.kit.car && worst.into > THROWN) this.throwOff(clamp(worst.into / 16, 0.5, 1.4), worst);
    else if (!ride.kit.car && worst.into > 4.5) ride.fall(Math.sign(ride.lean) || (Math.random() < 0.5 ? 1 : -1));
    else if (ride.kit.car && worst.into > 13) P.damage((worst.into - 13) * 0.9, null, true);
  }

  /** What a knock of `h.into` metres a second does to it, and to the vehicle it met. */
  struck(body, ride, h, his) {
    const G = this.game, { city } = G, P = G.player, { into } = h;
    _at.set(h.x, ride.h + 0.62, h.z);
    this.sound.knock(into, true);
    P.shake = Math.max(P.shake, clamp(into / 14, 0, 1.3) * (his ? 1 : 0.3));
    if (into > 3) {
      this.fx.sparks(h.x, ride.h + 0.55, h.z, h.nx, h.nz, into);
      // into its own axes
      const c = Math.cos(ride.yaw), s = Math.sin(ride.yaw), dx = h.x - ride.x, dz = h.z - ride.z;
      const at = { x: dx * c - dz * s, y: rand(0.45, 0.8), z: dx * s + dz * c };
      _way.set(h.nx * c - h.nz * s, 0, h.nx * s + h.nz * c);
      body.dent(at, _way, clamp(into * 0.013, 0.03, 0.3), clamp(0.45 + into * 0.03, 0.5, 1.15));
      if (into > 11) this.fx.glass(h.x, ride.h + 1.1, h.z);
      this.hurt(clamp(((into - 3) / 17) ** 1.3 * 0.55 / ride.spec.hard, 0, 1), his);
    }
    // the other one feels it too
    const car = h.met?.car;
    if (car) {
      city.traffic.crash?.(car, -h.nx * into, -h.nz * into, h.x, h.z);
      if (into > 7) car.harm = Math.min(TOUGH * 0.6, (car.harm || 0) + into * 0.05);
      if (into > 9 && his) this.blame();
    }
  }

  hurt(amount, his = true) {
    if (!his) return;
    this.harm = Math.min(1, this.harm + amount);
    if (this.harm > 0.72 && !this.warned && this.harm < 1) { this.warned = true; this.game.flashSub('IT WILL NOT TAKE MUCH MORE'); }
  }

  /** Part of whatever is fired at him is stopped by the car. */
  absorb(amount) {
    if (!this.phase || !this.ride || this.phase === 'thrown') return amount;
    const share = this.inside ? 0.65 : 0.2;
    this.hurt((amount * share) / 130);
    return amount * (1 - share);
  }

  /** Bolts, rockets and blasts that reach it: harm in palm bolts, as wrecks.js counts it. */
  shot(force) { this.hurt(force * 0.14); }

  // ------------------------------------------------------------ people
  meetPeople() {
    const { ride, path, touched } = this, G = this.game, { people } = G.city, { hw, hl, h } = ride.kit.size;
    Object.assign(path, { x: ride.x, z: ride.z, vx: ride.vx, vz: ride.vz, hw: hw + 0.12, hl: hl + 0.12, yaw: ride.yaw, y0: ride.h, y1: ride.h + h });
    people.beware?.(path);
    if (ride.speed < HURTS || !people.touching) return;
    touched.length = 0;
    people.touching(path, touched);
    for (const P of touched) {
      if (!people.knock(P, ride.vx, ride.vz)) continue;
      ride.vx *= ride.kit.car ? 0.97 : 0.8; ride.vz *= ride.kit.car ? 0.97 : 0.8;
      this.sound.knock(Math.min(6, 2 + ride.speed * 0.2), false);
      G.player.shake = Math.max(G.player.shake, 0.25);
      if (!ride.kit.car && ride.speed > 9) ride.fall(Math.random() < 0.5 ? 1 : -1);
      this.blame();
    }
  }

  /** One accident is an accident. Three in half a minute, and S.H.I.E.L.D. comes. */
  blame() {
    const G = this.game, now = G.clock;
    this.knocks = this.knocks.filter((t) => now - t < 30);
    this.knocks.push(now);
    if (this.knocks.length === 1 && !G.shield.level) G.flashSub('WATCH THE ROAD');
    if (this.knocks.length < 3) return;
    this.knocks.length = 0;
    G.shield.offence(1, 'people');
  }

  // ------------------------------------------------------------ the end of it
  /** Off he comes, at `hard` of the speed it was doing. */
  throwOff(hard, h) {
    const { body, ride, harm, fuse } = this, P = this.game.player;
    if (!body) return;
    const from = P.pos.clone(), was = h ? _w.set(ride.vx - h.nx * -h.into, 0, ride.vz - h.nz * -h.into) : _w.set(ride.vx, 0, ride.vz);
    if (h) was.set(-h.nx * h.into, 0, -h.nz * h.into).multiplyScalar(0.55).add(_v.set(ride.vx, 0, ride.vz));
    const vel = was.clone().multiplyScalar(0.85);
    if (!ride.fallen) ride.fall(Math.sign(ride.lean) || 1);
    ride.hits.length = 0;
    this.letGo();
    this.part(body, ride, Math.min(1, harm + 0.06), fuse);
    this.phase = 'thrown';
    this.t = 0;
    this.spin = { v: clamp(vel.length() * 0.5, 1.5, 9), a: 0, down: false, yaw: Math.atan2(vel.x, vel.z), up: 1.6 + hard * 2.6 };
    P.pos.copy(from);
    P.vel.copy(vel);
    P.shake = Math.max(P.shake, 0.8);
    P.damage(2 + hard * 5, null, true);
    this.sound.knock(5 + hard * 5, true);
  }

  /** Over the bars, along the road and up again. */
  tumble(dt) {
    const G = this.game, { city } = G, P = G.player, m = P.model, S = this.spin, k = P.def.build.scale, foot = 0.98 * k;
    const steps = Math.max(1, Math.ceil((P.vel.length() * dt) / 0.3));
    for (let i = 0; i < steps; i++) {
      P.pos.x += (P.vel.x * dt) / steps; P.pos.z += (P.vel.z * dt) / steps; P.pos.y += (S.up * dt) / steps;
      _w.copy(P.pos);
      city.collideSphere(P.pos, 0.42 * k, met);
      city.block(P.pos, 0.4 * k, P.pos.y - 0.2, P.pos.y + 0.4);
      city.solids.push(P.pos, 0.36 * k, P.pos.y - 0.3, P.pos.y + 0.4, P.vel);
      if (Math.hypot(P.pos.x - _w.x, P.pos.z - _w.z) > 0.01) { P.vel.x *= 0.5; P.vel.z *= 0.5; }
    }
    if (city.waterAt(P.pos.x, P.pos.z, P.pos.y - foot)) { this.phase = null; P.grounded = false; P.groundAmt = 0; P.vel.y = 4; this.unroll(); return; }
    const ground = city.heightAt(P.pos.x, P.pos.z, P.pos.y), low = ground + 0.3 * k;
    S.up -= 17 * dt;
    if (P.pos.y <= low) {
      if (!S.down) { S.down = true; G.fx.sparks(P.pos, _spark, 14); G.audio.crash?.(); }
      P.pos.y = low;
      S.up = S.up < -4 ? -S.up * 0.22 : 0;
      const f = Math.exp(-2.6 * dt);
      P.vel.x *= f; P.vel.z *= f;
      S.v *= Math.exp(-3.4 * dt);
    }
    S.a += S.v * dt;
    // once he has stopped rolling he comes round on to his feet
    if (S.down && !S.rise && (P.vel.length() < 1.6 || this.t > 2.4)) {
      S.rise = 1e-4;
      S.a = wrap(S.a);
    }
    let up = 0;
    if (S.rise) { S.rise = Math.min(1, S.rise + dt / 0.75); up = ease(S.rise); P.vel.multiplyScalar(Math.exp(-9 * dt)); P.pos.y = low + (ground + foot - low) * up; }
    P.bodyYaw = S.yaw - Math.PI;
    const { arms, legs, torso } = m.joints, loose = 1 - up, sway = Math.sin(this.t * 13) * 0.25 * clamp(S.v / 5, 0, 1);
    m.root.position.copy(P.pos);
    _e.set((S.a * loose) + 1.35 * loose, S.yaw, 0);
    m.root.rotation.copy(_e);
    for (const a of arms) { a.sh.rotation.x = (-1.1 + sway * a.side) * loose; a.sh.rotation.z = a.side * 0.85 * loose; a.el.rotation.x = -0.9 * loose - 0.1; }
    legs.forEach((l, i) => { l.hip.rotation.x = (i ? -0.9 : -0.35) * loose + sway * loose; l.knee.rotation.x = (i ? 1.3 : 0.8) * loose + up * (1 - up) * 2; });
    torso.rotation.x = 0.35 * loose;
    if (up >= 1) { this.phase = null; P.pos.y = ground + foot; P.grounded = true; P.vel.set(0, 0, 0); this.unroll(); }
  }

  unroll() {
    const P = this.game.player, m = P.model;
    m.root.rotation.set(0, P.bodyYaw + Math.PI, 0, 'XYZ');
    P.bodyPitch = 0;
    this.spin = null;
  }

  /** Into the water: it goes down, and his boots catch him just above it. */
  sink() {
    const { body, ride, harm } = this, P = this.game.player, city = this.game.city;
    this.fx.splash(ride.x, ride.z);
    this.letGo();
    this.garage.driven = null;
    this.garage.refresh();
    this.loose.push({ body, ride, harm, fuse: null, sinking: 0, t: 0 });
    P.grounded = false; P.groundAmt = 0;
    P.pos.y = Math.max(P.pos.y, 1.2) + 0.4;
    P.vel.set(ride.vx * 0.3, 9, ride.vz * 0.3);
    this.game.flashSub('THAT ONE IS GONE');
  }

  blowUp(body, ride, his) {
    const G = this.game, P = G.player, kit = body.kit;
    const at = { x: ride.x, y: ride.h, z: ride.z, yaw: ride.yaw, type: kit.car ? kit.type : kit.kind === 'scooter' ? 8 : 9, color: body.color, lift: 4.6 };
    const vx = ride.vx, vz = ride.vz;
    if (his && this.phase) { this.letGo(); P.grounded = false; P.groundAmt = 0; P.pos.y += 1; P.vel.set(rand(-4, 4), 11, rand(-4, 4)); P.damage(18, null, true); }
    this.garage.driven = null;
    this.garage.refresh();
    body.dispose();
    G.wrecks.launch(at, vx * 0.4, vz * 0.4);
    _at.set(at.x, at.y + 0.8, at.z);
    G.audio.from(_at, () => G.audio.boom(1.4), 90);
    G.abilities.bystanders(_at, 6);
    G.abilities.hurtEnemies(_at, 8, P.stats.missileDamage);
    G.wrecks.blast(_at, 4.5, 1);
  }

  /** A net slides off a car, and pulls a rider off a bike. True if it came to nothing. */
  netted() {
    if (!this.phase || this.phase === 'thrown') return false;
    if (this.body?.kit.car) return true;
    const P = this.game.player;
    this.abandon();
    P.grounded = false; P.groundAmt = 0;
    return false;
  }

  // ------------------------------------------------------------ after everything has moved
  update(dt) {
    const G = this.game, { traffic } = G.city;
    for (let i = this.loose.length - 1; i >= 0; i--) if (this.rollOn(this.loose[i], dt)) this.loose.splice(i, 1);
    this.garage.update(dt, G.player.pos);
    if (traffic.others) {
      traffic.onHorn ??= (c) => G.audio.from(_at.set(c.x, 1, c.z), () => G.audio.hear(['horn0', 'horn1', 'horn2', 'horn3'], 0.4), 40);
      traffic.others.length = 0;
      for (const b of this.garage.boxes) traffic.others.push(b);
      if (this.ride) traffic.others.push(this.extent(this.ride, this.box));
      for (const l of this.loose) if (l.sinking === undefined) traffic.others.push(this.extent(l.ride, l.box ??= { x: 0, z: 0, hx: 1, hz: 1, vx: 0, vz: 0 }));
    }
    if (!this.ride) { this.fx.update(dt, null, null, 0); return; }
    const { ride, heard, shown } = this, { spec } = ride;
    Object.assign(heard, { rev: ride.rev, idle: spec.idle, red: spec.red, gas: ride.gas, speed: ride.speed, slip: ride.slip, wheelspin: ride.wheelspin, shift: ride.shift || 0, wet: ride.wet, air: ride.air, alive: this.harm < 1 });
    this.sound.update(dt, heard);
    this.fx.update(dt, ride, this.body, this.harm, this.fxOpts ??= {});
    Object.assign(shown, {
      kmh: ride.speed * 3.6, rev: ride.rev, idle: spec.idle, red: spec.red, gear: ride.back ? 'R' : ride.speed < 0.4 && !ride.gas ? 'N' : ride.gear + 1,
      harm: this.harm, steer: this.want.steer, gas: ride.gas, brake: ride.stop, hand: ride.hand, name: TITLES[this.kind], missile: clamp(1 - G.missileCd / 2.4, 0, 1), wanted: G.shield.level,
    });
    this.dash.update(dt, shown);
  }

  extent(ride, b) {
    const { hw, hl } = ride.kit.size, c = Math.abs(Math.cos(ride.yaw)), s = Math.abs(Math.sin(ride.yaw));
    b.x = ride.x; b.z = ride.z; b.hx = hw * c + hl * s; b.hz = hw * s + hl * c; b.vx = ride.vx; b.vz = ride.vz;
    return b;
  }

  /** One with nobody on it. True once it has been seen to. */
  rollOn(l, dt) {
    const { body, ride } = l, G = this.game;
    l.t += dt;
    if (l.sinking !== undefined) {
      l.sinking += dt;
      ride.x += ride.vx * dt; ride.z += ride.vz * dt;
      ride.vx *= Math.exp(-2 * dt); ride.vz *= Math.exp(-2 * dt);
      ride.h -= (0.5 + l.sinking * 0.9) * dt; ride.pitch -= 0.16 * dt; ride.roll += 0.05 * dt;
      for (const w of ride.w) w.ground = ride.h - 1;
      this.place(body, ride);
      if (Math.random() < dt * 5) G.city.splash(_at.set(ride.x + rand(-1, 1), -1.2, ride.z + rand(-1, 1)), 0.12);
      if (l.sinking < 3.2) return false;
      body.dispose();
      return true;
    }
    ride.dead = true;
    ride.update(dt, HANDS_OFF, G.city, null);
    let worst = null;
    for (const h of ride.hits) if (h.into > 2 && (!worst || h.into > worst.into)) worst = h;
    if (worst && !(l.hitT > l.t)) { l.hitT = l.t + 0.3; this.struck(body, ride, worst, false); }
    if (G.city.waterAt(ride.x, ride.z, ride.h)) { l.sinking = 0; G.city.splash(_at.set(ride.x, -1.2, ride.z), 0.8); }
    this.place(body, ride);
    if (l.fuse !== null) {
      if ((l.fuse -= dt) > 0) { if (Math.random() < dt * 30) G.fx.smoke.puff(_at.set(ride.x + rand(-0.5, 0.5), ride.h + 1, ride.z + rand(-0.5, 0.5)), rand(-1, 1), rand(2, 4), rand(-1, 1), 0.12, rand(0.8, 1.5), 0.6, rand(1.6, 2.6), 0.6); return false; }
      this.blowUp(body, ride, false);
      return true;
    }
    if (ride.speed > 0.15 || (ride.fallen && l.t < 1.2)) return false;
    this.stand(body, ride, l.harm);
    return true;
  }
}

const HANDS_OFF = { gas: 0, brake: 0.25, steer: 0, hand: false };
const _spark = new THREE.Color(3, 2.2, 1);
const _q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const _at2 = (yaw) => _q2.setFromAxisAngle(UP, yaw);
