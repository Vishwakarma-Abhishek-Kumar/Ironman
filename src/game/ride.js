import { clamp } from '../core/util.js';
import { deckAt } from '../world/city.js';
import { resolve } from '../world/solids.js';

// How a car, a scooter or a motorbike moves. The body has weight and rides on a spring at each wheel;
// each tyre pushes on the road only as hard as the weight on it allows, sideways and along together.
// Everything else comes out of that: it dives when braked, leans out of a bend, slides when asked for
// too much, runs down a slope. A two-wheeler is the same thing on two wheels, which has to lean before
// it will turn. Own axes: +z ahead, +x to its left, yaw anticlockwise from above, as the models face.

const G = 9.81;
const STEP = 1 / 240;     // seconds in one step of the sums
const BITE = 1.42;        // shape of the tyre's grip as it slips: it peaks, then fades a little
const REVERSE = 8;        // m/s backwards at most

// m: kg with him in it; power: watts; pull: most the engine can push with, N; drag: N per (m/s)^2;
// lock: most the front wheels turn; tall: height of its weight; drive: share at the front wheels;
// stiff: how fast the tyres bite; bob, still: springs in cycles a second, and how soon they settle
export const RIDES = {
  0: { m: 1480, power: 92e3, pull: 6800, drag: 0.46, mu: 1.02, lock: 0.6, tall: 0.5, drive: 0, stiff: 11, bob: 1.55, still: 0.42, brake: 0.98, gears: [3.4, 2.05, 1.38, 1.03, 0.82], idle: 800, red: 6200, hard: 1 },
  1: { m: 1800, power: 104e3, pull: 8600, drag: 0.6, mu: 0.96, lock: 0.58, tall: 0.68, drive: 0.5, stiff: 9.5, bob: 1.35, still: 0.38, brake: 0.92, gears: [3.7, 2.1, 1.36, 1, 0.8], idle: 750, red: 5400, hard: 1.25 },
  2: { m: 2150, power: 84e3, pull: 7900, drag: 0.8, mu: 0.88, lock: 0.6, tall: 0.78, drive: 0, stiff: 8.5, bob: 1.3, still: 0.36, brake: 0.84, gears: [4, 2.2, 1.4, 1, 0.8], idle: 700, red: 4600, hard: 1.3 },
  3: { m: 1130, power: 61e3, pull: 5200, drag: 0.4, mu: 0.98, lock: 0.62, tall: 0.52, drive: 1, stiff: 10.5, bob: 1.6, still: 0.42, brake: 0.95, gears: [3.5, 1.95, 1.3, 0.97, 0.78], idle: 850, red: 6200, hard: 0.85 },
  scooter: { two: true, m: 245, power: 7.6e3, pull: 900, drag: 0.34, mu: 1.12, lock: 0.7, tall: 0.6, drive: 0, stiff: 15, bob: 1.9, still: 0.4, brake: 0.86, lean: 0.74, quick: 6.2, gears: [2.2], idle: 1500, red: 7600, single: true, hard: 0.42 },
  motorbike: { two: true, m: 285, power: 24e3, pull: 1750, drag: 0.32, mu: 1.24, lock: 0.62, tall: 0.62, drive: 0, stiff: 16, bob: 1.9, still: 0.4, brake: 0.95, lean: 0.86, quick: 5.6, gears: [2.9, 1.95, 1.42, 1.12, 0.92], idle: 1300, red: 9500, single: true, hard: 0.5 },
};

const out = { hit: false, nx: 0, ny: 0, nz: 0 };
const q = { x: 0, y: 0, z: 0 };

export class Ride {
  constructor(kit, x, y, z, yaw) {
    this.kit = kit;
    const S = (this.spec = RIDES[kit.kind === 'scooter' || kit.kind === 'motorbike' ? kit.kind : kit.type]);
    this.x = x; this.z = z; this.yaw = yaw;
    this.h = y;                      // height of the ground plane of its body
    this.vx = this.vz = this.vh = 0;
    this.turn = 0;                   // yaw, radians a second
    this.pitch = this.roll = this.vp = this.vr = 0; // nose up; left side up
    this.lean = this.vl = 0;         // two wheels: towards its left
    this.steer = 0; this.gas = this.stop = 0; this.hand = false;
    this.gear = 0; this.rev = S.idle; this.back = false;
    this.slip = 0; this.wheelspin = 0; this.skid = 0; // for the sound and the smoke
    this.fallen = null; this.lost = 0;
    this.air = 0;
    this.wet = false; this.help = false;
    this.hits = [];
    this.w = kit.wheels.map((w) => ({ x: w.x, z: w.z, r: w.r || kit.r, front: !!w.front, ground: y, squat: 0, load: 0, spin: 0, slide: 0, drop: 0 }));
    const n = this.w.length, axles = this.w.map((w) => w.z);
    this.base = Math.max(...axles) - Math.min(...axles);
    this.cg = (Math.max(...axles) + Math.min(...axles)) / 2 + (S.drive === 1 ? 0.12 : 0); // where its weight sits along it
    for (const w of this.w) { // each spring is already pressed by what stands on it at rest
      const share = (w.front ? this.cg - Math.min(...axles) : Math.max(...axles) - this.cg) / this.base / (n / 2);
      w.rest = S.m * G * share;
      w.k = (S.m * share) * (S.bob * Math.PI * 2) ** 2;
      w.c = 2 * S.still * Math.sqrt(w.k * S.m * share);
      w.give = w.rest / w.k;
    }
    this.Iyaw = S.m * (S.two ? 0.32 : (kit.size.hl ** 2 + kit.size.hw ** 2) / 3.1);
    this.Ipitch = S.m * (S.two ? 0.3 : kit.size.hl ** 2 / 3.4);
    this.Iroll = S.m * 0.34;
    this.circles = outline(kit.size, S.two);
    this.settle(9);
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  /** Metres a second straight ahead; negative backwards. */
  get along() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }
  get across() { return this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw); }

  /** The road under a wheel at (x, z) that is at height y: anything higher than a kerb is a wall, not a road. */
  road(city, x, z, y) {
    const deck = deckAt(x, z);
    let top = y > deck - 1.2 ? deck : 0;
    for (const b of city.boxesNear(x, z)) {
      if (b.deck || b.lens || b.over || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (b.hill) { top = Math.max(top, b.hill.top(x, z)); continue; }
      if (b.shape || b.maxY > y + 0.32 || b.maxY < top) continue;
      top = b.maxY;
    }
    return top;
  }

  settle(city) { if (city?.boxesNear) for (const w of this.w) { const [x, z] = this.at(w.x, w.z); w.ground = this.road(city, x, z, this.h + 0.5); } }
  /** A point of its own in the world. */
  at(x, z) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [this.x + x * c + z * s, this.z - x * s + z * c]; }

  /**
   * want: { gas 0 to 1, brake 0 to 1, steer -1 (right) to 1 (left), hand }. Moves it on by dt.
   * What it ran into is left in `hits`.
   */
  update(dt, want, city, own) {
    this.hits.length = 0;
    if (this.fallen) return this.slideDown(dt, city, own);
    this.drive(dt, want);
    // never further in one go than would let it step over something thin
    const parts = Math.max(1, Math.ceil((this.speed * dt) / 0.3)), each = dt / parts, n = Math.max(1, Math.ceil(each / STEP));
    for (let p = 0; p < parts; p++) {
      this.feel(city, each);
      for (let i = 0; i < n; i++) this.step(each / n);
      this.collide(city, own);
      if (this.fallen) return;
    }
    if (this.speed < 0.25 && !this.gas) { // stands where it was left, on a slope too
      this.vx = this.vz = this.turn = 0;
    }
  }

  // ------------------------------------------------------------ at the controls
  drive(dt, want) {
    const S = this.spec, v = this.along, fast = Math.abs(v);
    // the pedal that means "slow down" depends on which way it is rolling
    let gas = want.gas, stop = want.brake;
    if (this.back) { if (want.gas > 0 && v > -0.6) this.back = false; } else if (want.brake > 0.1 && v < 0.6 && !want.gas) this.back = true;
    if (this.back) [gas, stop] = [want.brake, want.gas];
    this.gas += clamp(gas - this.gas, -8 * dt, (S.two ? 5 : 3.6) * dt);
    this.stop += clamp(stop - this.stop, -9 * dt, 5.5 * dt);
    this.hand = want.hand;

    if (S.two) {
      // the bars: at a walk they simply turn, from there on he tips it in and it follows
      const roll = clamp((fast - 1.5) / 5, 0, 1), most = Math.min(S.lean, Math.atan(this.grip * (this.help ? 0.86 : 0.97)));
      this.tip = want.steer * most * roll * (0.35 + 0.65 * clamp(fast / 9, 0, 1));
      const slow = want.steer * S.lock * clamp(1 - fast / 7.5, 0, 1) ** 1.3;
      const lean = clamp((G * Math.tan(clamp(this.lean, -1.1, 1.1)) * this.base) / Math.max(9, v * v), -0.5, 0.5) * roll;
      const goal = clamp(slow + lean, -S.lock, S.lock) * (v < -0.3 ? 1 : 1);
      this.steer += clamp(goal - this.steer, -7 * dt, 7 * dt);
    } else {
      // no more lock than the tyres can use at this speed, and a little past it
      const useful = Math.atan((this.base * this.grip * G) / Math.max(4, v * v)) + 2.4 / S.stiff * (this.help ? 0.55 : 0.8);
      const lock = Math.min(S.lock, useful);
      const drift = fast > 3 ? clamp(Math.atan2(this.across, fast), -0.7, 0.7) : 0; // the wheels trail round into a slide by themselves
      const goal = clamp(want.steer * lock + drift * (this.help ? 1 : 0.55), -S.lock, S.lock);
      const rate = Math.abs(goal) < Math.abs(this.steer) || goal * this.steer < 0 ? 4.2 : 2.9 - 1.3 * clamp(fast / 30, 0, 1);
      this.steer += clamp(goal - this.steer, -rate * dt, rate * dt);
    }
    this.engine(dt, fast);
  }

  get grip() { return this.spec.mu * (this.wet ? 0.72 : 1); }

  /** Which gear, and how fast the engine is turning: only heard, the push comes from its power. */
  engine(dt, fast) {
    const S = this.spec, r = this.w[0].r;
    const perSecond = (fast + this.wheelspin * 5) / (2 * Math.PI * r) * 60; // of the wheels, a minute
    if (S.gears.length === 1) { // a scooter's belt: it holds its revs and lets the speed catch up
      const goal = this.gas > 0.05 ? S.idle + (S.red - S.idle) * (0.42 + 0.3 * this.gas + 0.28 * clamp(fast / 22, 0, 1)) * clamp(this.gas * 3, 0, 1) : S.idle + (S.red - S.idle) * 0.5 * clamp(fast / 22, 0, 1);
      this.rev += (goal - this.rev) * Math.min(1, dt * 4);
      return;
    }
    const axle = S.two ? 6.2 : S.red > 6000 ? 4.1 : 3.8;
    const at = (g) => perSecond * S.gears[g] * axle;
    this.shift = Math.max(0, (this.shift || 0) - dt);
    if (!this.shift && !this.back) {
      if (at(this.gear) > S.red * (0.62 + 0.33 * this.gas) && this.gear < S.gears.length - 1) { this.gear++; this.shift = 0.26; }
      else if (this.gear > 0 && at(this.gear - 1) < S.red * (0.5 + 0.25 * this.gas)) { this.gear--; this.shift = 0.22; }
    }
    const slip = fast < 6 ? this.gas * (1 - fast / 6) * S.red * 0.34 : 0; // the clutch
    const goal = clamp(at(this.gear) + slip, S.idle, S.red * 1.03);
    this.rev += (goal - this.rev) * Math.min(1, dt * 11);
  }

  // ------------------------------------------------------------ the ground
  feel(city, dt) {
    const quick = Math.max(1.6, this.speed * 1.1) * dt; // a wheel rolls up a kerb, it does not jump on to it
    for (const w of this.w) {
      const [x, z] = this.at(w.x, w.z), top = this.road(city, x, z, this.h + w.z * this.pitch + 0.05);
      w.ground += clamp(top - w.ground, -30 * dt, quick);
    }
  }

  step(h) {
    const S = this.spec, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), grip = this.grip;
    const u = this.vx * sin + this.vz * cos, s = this.vx * cos - this.vz * sin; // ahead, to the left
    const front = this.w.filter((w) => w.front), rear = this.w.filter((w) => !w.front);
    const mean = (list) => list.reduce((a, w) => a + w.ground, 0) / list.length;
    const uphill = (mean(front) - mean(rear)) / this.base;
    const left = S.two ? 0 : (this.w.reduce((a, w) => a + w.ground * Math.sign(w.x), 0) / 2) / (2 * Math.abs(this.w[0].x));

    let up = 0, tipP = 0, tipR = 0, ahead = 0, side = 0, swing = 0, down = 0;
    const push = this.shift > 0.1 && !this.help ? 0.25 : 1;
    let pull = this.gas * push * Math.min(S.pull, S.power / Math.max(1, Math.abs(u))) * (this.dead ? 0 : 1);
    if (this.back) pull = u < -REVERSE ? 0 : -pull * 0.55;
    const drag = 0.014 * S.m * G * Math.sign(u) * Math.min(1, Math.abs(u) * 2) + S.drag * u * Math.abs(u) + (this.gas < 0.05 ? S.m * 0.35 * clamp(u, -1, 1) : 0);
    let spinning = 0, sliding = 0;

    for (const w of this.w) {
      const z = w.z - this.cg, corner = this.h + w.z * this.pitch + w.x * this.roll;
      const speed = this.vh + w.z * this.vp + w.x * this.vr;
      const press = w.ground - corner + w.give; // how far this spring is pushed in
      let N = 0;
      if (press > 0) {
        N = w.k * press - w.c * speed;
        if (press > w.give + 0.1) N += w.k * 7 * (press - w.give - 0.1); // on the stops
        if (N < 0) N = 0;
        down++;
      }
      w.load = N;
      w.drop = clamp(-press + w.give, -0.11, 0.12);
      up += N; tipP += N * z; tipR += N * w.x;

      const a = w.front ? this.steer : 0, ca = Math.cos(a), sa = Math.sin(a);
      const cu = u - this.turn * w.x, cs = s + this.turn * z; // this wheel over the road
      const along = cu * ca + cs * sa, over = cs * ca - cu * sa;
      const hold = N * grip, mass = N / G;
      let F = pull * (w.front ? S.drive : 1 - S.drive) / (S.two ? 1 : 2);
      const brakes = this.stop * S.brake * hold * (w.front ? 1 : 0.82);
      const locked = this.hand && !w.front;
      if (locked) F = 0;
      if (this.stop > 0 && !locked) F -= Math.sign(along) * Math.min(brakes, (Math.abs(along) * mass) / h);
      let most = hold;
      if (Math.abs(F) > most * 0.98) { if (Math.abs(pull) > 0 && Math.abs(F) > most) spinning = Math.max(spinning, Math.abs(F) / Math.max(1, most) - 1); F = Math.sign(F) * most * (this.help ? 0.8 : 0.94); }
      let L;
      if (locked) { // dragged along with its brake on: the road pushes straight back
        const v = Math.hypot(along, over), f = Math.min(hold * 0.86, (v * mass) / h);
        F = v > 1e-3 ? (-along / v) * f : 0; L = v > 1e-3 ? (-over / v) * f : 0;
        if (v > 1.5) sliding = Math.max(sliding, 0.8);
      } else {
        const angle = Math.atan2(over, Math.max(1.2, Math.abs(along)));
        w.slide = angle;
        most = Math.sqrt(Math.max(0.06, 1 - (F / Math.max(1, hold)) ** 2)) * hold;
        L = -most * Math.sin(BITE * Math.atan(S.stiff * angle));
        const cap = (Math.abs(over) * mass * 0.7) / h;
        L = clamp(L, -cap, cap);
        if (Math.abs(along) > 3) sliding = Math.max(sliding, clamp((Math.abs(angle) - 1.9 / S.stiff) * 4, 0, 1));
      }
      const fz = F * ca - L * sa, fx = F * sa + L * ca;
      ahead += fz; side += fx;
      swing += z * fx - w.x * fz;
      w.spin += (locked ? 0 : along / w.r + (spinning && F ? spinning * 6 * (w.front === S.drive > 0.5) : 0)) * h;
    }
    ahead -= drag + up * uphill; side -= up * left;
    this.air = down ? 0 : this.air + h;

    this.vh += (up / S.m - G) * h;
    this.vp += ((tipP + ahead * S.tall * (S.two ? 0.75 : 1)) / this.Ipitch) * h;
    if (!S.two) this.vr += ((tipR + side * S.tall) / this.Iroll) * h;
    this.turn += (swing / this.Iyaw) * h;
    this.turn *= 1 - Math.min(1, (this.help ? 1.4 : 0.35) * h);
    this.h += this.vh * h; this.pitch += this.vp * h; this.roll += this.vr * h;
    if (S.two) this.balance(h, u, side / S.m);
    this.vx += ((ahead * sin + side * cos) / S.m) * h;
    this.vz += ((ahead * cos - side * sin) / S.m) * h;
    this.yaw += this.turn * h;
    this.x += this.vx * h; this.z += this.vz * h;
    // the sills touch down before the springs run out altogether
    const floor = Math.min(...this.w.map((w) => w.ground)) - 0.12;
    if (this.h < floor) { this.h = floor; this.vh = Math.max(0, this.vh); }
    const ease = Math.min(1, h * 14);
    this.wheelspin += (Math.min(1, spinning) - this.wheelspin) * ease;
    this.slip += (sliding - this.slip) * ease;
  }

  /** A two-wheeler leans to where he tips it, as long as the tyres carry it there. */
  balance(h, u, side) {
    const S = this.spec, w = S.quick * (0.75 + 0.25 * clamp(Math.abs(u) / 10, 0, 1));
    this.vl += (w * w * (this.tip - this.lean) - 2 * 0.86 * w * this.vl) * h;
    this.lean += this.vl * h;
    // leaning further than the grip can answer, it goes down on its side
    const asks = G * Math.tan(Math.min(1.2, Math.abs(this.lean))), short = asks - Math.abs(side), sliding = Math.abs(this.w[1].slide) > 0.3 || (this.hand && Math.abs(this.lean) > 0.35);
    const losing = Math.abs(u) > 6 && Math.abs(this.lean) > 0.42 && (short > 3.4 || sliding) && !this.air;
    this.lost = losing ? this.lost + h : Math.max(0, this.lost - h * 2);
    if (this.lost > (this.help ? 0.9 : 0.38)) this.fall(Math.sign(this.lean));
  }

  /** Down it goes, to its left (1) or its right (-1). */
  fall(way) {
    if (this.fallen) return;
    this.fallen = { way: way || 1, t: 0 };
    this.vl = way * 2.5;
    this.gas = this.stop = 0;
  }

  slideDown(dt, city, own) {
    const F = this.fallen, v = this.speed, slow = Math.max(0, v - 0.52 * G * (this.wet ? 0.8 : 1) * dt);
    F.t += dt;
    this.vl += F.way * 9 * dt;
    this.lean += this.vl * dt;
    if (Math.abs(this.lean) > 1.36) { this.lean = F.way * 1.36; this.vl *= -0.22; }
    if (v > 1e-3) { this.vx *= slow / v; this.vz *= slow / v; }
    this.turn *= Math.exp(-1.6 * dt);
    const parts = Math.max(1, Math.ceil((v * dt) / 0.3));
    for (let p = 0; p < parts; p++) {
      this.x += (this.vx * dt) / parts; this.z += (this.vz * dt) / parts; this.yaw += (this.turn * dt) / parts;
      this.feel(city, dt / parts);
      this.collide(city, own);
    }
    const ground = (this.w[0].ground + this.w[1].ground) / 2;
    this.vh = this.h > ground + 0.02 ? this.vh - G * dt : 0;
    this.h = Math.max(ground, this.h + this.vh * dt);
    this.pitch += ((this.w[0].ground - this.w[1].ground) / this.base - this.pitch) * Math.min(1, dt * 8);
    this.skid = clamp(slow / 9, 0, 1);
  }

  // ------------------------------------------------------------ running into things
  /** Pushes it out of everything solid it has got into, and turns the speed it had into a knock. */
  collide(city, own) {
    const { solids } = city, size = this.kit.size, low = this.h + 0.32, high = this.h + (this.spec.two ? 1.6 : size.h * 0.96);
    const reach = Math.hypot(size.hl, size.hw) + 1.5;
    const list = (this.about ??= []);
    list.length = 0;
    const note = (s) => { if ((!s.who || this.speed < 2.4) && !s.soft && s !== own && low < s.y1 && high > s.y0 && (!s.on || s.on())) list.push(s); };
    solids.near(this, reach, note);
    for (const source of solids.movers) for (const s of source(this)) note(s);
    for (let round = 0; round < 2; round++) {
      let any = false;
      for (const c of this.circles) {
        const [x, z] = this.at(c.x, c.z);
        q.x = x; q.z = z; q.y = 0;
        city.block(q, c.r, low, high);
        const slim = Math.min(c.r, 0.5);
        q.y = this.h + 1.02;
        const ox = q.x, oz = q.z;
        city.collideSphere(q, slim, out);
        if (out.ny > 0.6) { q.x = ox; q.z = oz; } // over it, not into it
        let met = null;
        for (const s of list) { const px = q.x, pz = q.z; resolve(s, q, c.r, low, high); if (px !== q.x || pz !== q.z) met = s; }
        // hills too steep to climb are walls as well
        const here = city.hillAt(this.x, this.z), there = city.hillAt(q.x, q.z);
        if (there > 0.3 && there - Math.max(here, this.h) > Math.hypot(c.x, c.z) * 0.85 + 0.25) { q.x += (this.x - q.x) * 0.12; q.z += (this.z - q.z) * 0.12; }
        const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz);
        if (d < 1e-4) continue;
        any = true;
        this.x += dx; this.z += dz;
        this.knock(dx / d, dz / d, q.x - (dx / d) * c.r, q.z - (dz / d) * c.r, met);
      }
      if (!any) break;
    }
  }

  /** Something solid at (px, pz), pushing back along (nx, nz). `met`: what, if it is one of the loose things. */
  knock(nx, nz, px, pz, met, share = 1) {
    const S = this.spec, rx = px - this.x, rz = pz - this.z;
    const vx = this.vx + this.turn * rz, vz = this.vz - this.turn * rx, into = -(vx * nx + vz * nz);
    if (into <= 0) return 0;
    const arm = rz * nx - rx * nz, bounce = into > 2 ? 0.16 : 0;
    const j = ((1 + bounce) * into * share) / (1 / S.m + (arm * arm) / this.Iyaw);
    this.vx += (j * nx) / S.m; this.vz += (j * nz) / S.m;
    this.turn += (arm * j) / this.Iyaw;
    // and scrapes along it
    const tx = -nz, tz = nx, slide = vx * tx + vz * tz, rub = clamp((-slide * S.m) / 3, -0.32 * j, 0.32 * j), turnArm = rz * tx - rx * tz;
    this.vx += (rub * tx) / S.m; this.vz += (rub * tz) / S.m; this.turn += (turnArm * rub) / this.Iyaw;
    if (!S.two && into > 3) { this.vp += (nx * Math.sin(this.yaw) + nz * Math.cos(this.yaw)) * -into * 0.05; this.vr += (nx * Math.cos(this.yaw) - nz * Math.sin(this.yaw)) * into * 0.05; }
    this.hits.push({ into, nx, nz, x: px, z: pz, met, slide: Math.abs(slide) });
    return into;
  }

  /** How it stands: for the model. */
  get posture() { return { x: this.x, y: this.h, z: this.z, yaw: this.yaw, pitch: this.pitch, roll: this.spec.two ? -this.lean : this.roll }; }
}

/** The shape it takes up on the road, as circles: full width down the middle, small ones out to the corners. */
function outline({ hw, hl }, two) {
  const list = [];
  if (two) { for (const z of [-0.72, -0.36, 0, 0.36, 0.72]) list.push({ x: 0, z: z * hl, r: 0.27 }); return list; }
  for (const z of [-1, 0, 1]) list.push({ x: 0, z: z * (hl - hw), r: hw });
  const r = 0.26;
  for (const x of [-1, 1]) for (const z of [-1, 1]) list.push({ x: x * (hw - r), z: z * (hl - r), r });
  for (const z of [-1, 1]) list.push({ x: 0, z: z * (hl - r), r });
  return list;
}
