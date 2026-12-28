import * as THREE from 'three';
import { Tiled } from './tiles.js';
import { LEAN, within } from './lean.js';
import { treeKit, speciesOf } from './vegetation.js';
import { carKit, Fleet } from './vehicles.js';

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _k = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const _k2 = new THREE.Quaternion();


const NEAR = 55;  // vehicles closer than this are drawn in full
const SEEN = 450; // and beyond this not at all
const ROUND = 14; // blocks of each street that have traffic, with the player in the middle
const SPACE = 1.8;  // metres left in front of whatever is standing in the lane
const FORESEEN = 1.6; // seconds ahead that someone about to cut across is noticed
const SHOVE = 1.2, SPUN = 0.44; // the furthest a knock moves a car, metres and radians
const CLEAR = 2.2;  // metres from the middle of a lane towards the oncoming side that a knocked car may take up
const WATCHED = 200; // metres round the player in which junctions are kept clear of cars that queue behind him
const REJOIN = 9;   // metres it takes to get back into its lane afterwards

/** What a vehicle in the stream is: autos before all else, then hatchbacks, a few other cars and cabs, and the odd bus. */
function pick(kit) {
  const r = Math.random(), mix = Math.random();
  const bus = r < 0.07, taxi = !bus && r < 0.13, auto = r > 0.5;
  const type = bus ? kit.civil : auto ? kit.auto : taxi ? 0 : mix < 0.6 ? 3 : mix < 0.76 ? 0 : mix < 0.91 ? 1 : 2;
  const colors = bus ? kit.bus : auto ? [kit.own] : kit.colors;
  // they do not all come into sight at one distance; the big ones do first
  const see = SEEN * (bus ? 1 : 0.65 + Math.random() * 0.35);
  return { type, taxi, see, color: taxi ? kit.taxi : colors[Math.floor(Math.random() * colors.length)], ...kit.size[type] };
}

export class Traffic {
  constructor(group, { N, PITCH, ROAD, HALF, deck = () => 0 }) {
    this.deck = deck; // bridge surfaces to drive over
    // Each lane is a ring this long that goes with the player: whoever falls out at one end of it comes
    // in at the other, both far out of sight. In whole blocks, so that a queue at a light lands at a light.
    this.HALF = HALF; this.ROAD = ROAD; this.PITCH = PITCH; this.N = N; this.span = Math.min(ROUND, N) * PITCH;
    this.clock = this.frame = 0;
    this.lanes = [];
    const kit = carKit();
    const cars = [];
    for (let k = 0; k <= N; k++) {
      const line = -HALF + k * PITCH;
      for (const axis of ['x', 'z']) {
        for (const dir of [1, -1]) {
          // one speed per lane so cars never drive through each other; everyone keeps to the left
          const speed = 9 + Math.random() * 7;
          const n = 24 + Math.floor(Math.random() * 20); // two or three a block each way
          const gap = this.span / n;
          const lane = [];
          for (let c = 0; c < n; c++) {
            lane.push(cars.length);
            cars.push({ axis, dir, line: line + dir * 3.6 * (axis === 'x' ? -1 : 1), s: (c + Math.random() * 0.7) * gap - this.span / 2, speed, v: speed, ...pick(kit), ox: 0, oz: 0, oyaw: 0, tx: 0, tz: 0, tyaw: 0, knocked: false, wait: 0, back: 0, halted: false, held: 0, fed: 4 });
          }
          // each car follows the next one along; the order never changes
          lane.forEach((ci, c) => { cars[ci].ahead = lane[dir > 0 ? (c + 1) % n : (c - 1 + n) % n]; });
          this.lanes.push({ axis, line, cars: lane.map((ci) => cars[ci]), late: 0 });
        }
      }
    }
    this.cars = cars;
    this.near = []; // those close enough to the player to bump into
    this.shown = []; // those drawn this frame: the ones a shot can hit
    this.blocks = []; // wrecks in the road: { x, z, hx, hz }, half as far across as they reach
    this.others = []; // the hero's own vehicle and those he has left: the same, and { vx, vz } while they move
    this.halted = []; // cars standing where others may cross: knocked aside, or caught in a junction by a queue
    this.onHorn = null; // called with a car whose driver has had enough of waiting behind him
    this.hush = this.step = 0;
    this.wall = this.his = Infinity; // what the last look ahead found: room to what stands still, and to a vehicle of his
    this.fleet = new Fleet(group, kit.types.map((_, t) => cars.filter((c) => c.type === t).length));
    this.signs = [[kit.sign, kit.materials.lamps], [kit.cabTop, kit.materials.body]].map(([geometry, material]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, cars.filter((c) => c.taxi).length || 1);
      mesh.count = 0;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    });
    // two turns of the lights before anyone looks, so that queues have already formed
    for (let i = 0; i < 520; i++) this.drive(0.1);
  }

  /** Metres a car may still advance before its stop line, or Infinity if it has right of way. */
  signal(c, phase) {
    const green = c.axis === 'x' ? phase < 9 : phase >= 13 && phase < 22;
    return green ? Infinity : this.toLine(c);
  }

  /** Metres to the next stop line, whatever the light says, or Infinity past the last one. */
  toLine(c) {
    const { HALF, PITCH, N, ROAD } = this;
    // vehicle centre, measured back from the middle of the junction: longer ones stop earlier
    const stop = ROAD / 2 + 7.2 + (c.hl ? c.hl - 2.35 : 0);
    const u = (c.s + c.dir * stop + HALF) / PITCH;
    const k = c.dir > 0 ? Math.ceil(u - 0.001) : Math.floor(u + 0.001);
    if (k < 0 || k > N) return Infinity;
    return (-HALF + k * PITCH - c.dir * stop - c.s) * c.dir;
  }

  /** Metres a vehicle may still advance before it would run into a wreck, a vehicle of the hero's or a halted car. */
  obstacle(c) {
    let room = Infinity;
    for (const b of this.blocks) {
      const alongX = c.axis === 'x';
      if (Math.abs((alongX ? b.z : b.x) - c.line) > (c.hw || 0.4) + (alongX ? b.hz : b.hx)) continue;
      const ahead = ((alongX ? b.x : b.z) - c.s) * c.dir;
      if (ahead > 0.5 && ahead < 60) room = Math.min(room, Math.max(0, ahead - (c.hl || 1.1) - (alongX ? b.hx : b.hz) - 1.8));
    }
    this.wall = room;
    this.his = Infinity;
    if (!this.others.length && !this.halted.length) return room;
    let free = Infinity;
    for (const b of this.others) free = Math.min(free, this.yields(c, b.x, b.z, b.hx, b.hz, b.vx || 0, b.vz || 0));
    this.his = free;
    for (const k of this.halted) {
      if (k === c || k.hidden || (k.axis === c.axis && k.line === c.line)) continue; // its own lane it follows anyway
      const alongX = k.axis === 'x', turned = Math.abs(k.oyaw), long = k.hl + k.hw * turned, wide = k.hw + k.hl * turned;
      free = Math.min(free, this.yields(c, (alongX ? k.s : k.line) + k.ox, (alongX ? k.line : k.s) + k.oz, alongX ? long : wide, alongX ? wide : long, 0, 0));
    }
    // riders have no speed of their own to ease off, only so far to go this frame
    if (c.hw === undefined && free < Infinity) free *= 0.9 * this.step;
    return Math.min(room, free);
  }

  /** Whether anything of his, or a halted car, is near enough to this lane to matter to it. */
  meets(lane) {
    const alongX = lane.axis === 'x';
    for (const b of this.others) if (Math.abs((alongX ? b.z : b.x) - lane.line) < 60) return true;
    for (const k of this.halted) if (Math.abs((k.axis === 'x') === alongX ? k.line - lane.line : k.s - lane.line) < 20) return true;
    return false;
  }

  /**
   * Room that leaves `c` a gentle stop behind a box at (x, z), or a natural gap if the box is moving on ahead.
   * Infinity if they will not meet.
   */
  yields(c, x, z, hx, hz, vx, vz) {
    const alongX = c.axis === 'x', hw = c.hw || 0.4, hl = c.hl || 1.1;
    const aside = (alongX ? c.oz : c.ox) || 0, on = (alongX ? c.ox : c.oz) || 0;
    const ahead = ((alongX ? x : z) - c.s - on) * c.dir, pace = (alongX ? vx : vz) * c.dir, long = alongX ? hx : hz;
    if (ahead <= 0 || ahead > 60 + long + Math.max(0, -pace) * 2) return Infinity;
    const across = (alongX ? z : x) - c.line, wide = alongX ? hz : hx, bare = ahead - hl - long;
    // beside it already: only a real overlap holds the car, or it could never drive past
    if (bare <= 0) {
      if (Math.abs(across - aside) >= hw + wide) return Infinity;
      this.wall = 0;
      return 0;
    }
    // a car that was knocked aside sweeps all of the way back to its lane
    const side = across - aside / 2, off = Math.abs(side) - hw - wide - Math.abs(aside) / 2 - hl * Math.abs(c.oyaw || 0);
    let room = bare - SPACE;
    if (off > 0.25) {
      const closing = -Math.sign(side) * (alongX ? vz : vx);
      // not coming this way, or with time to stop, or only once this car is past
      if (closing < 0.5 || off > closing * FORESEEN || closing * closing < 8 * off) return Infinity;
      if ((bare + 2 * (hl + long)) / Math.max(0.1, c.v ?? c.speed) < off / closing) return Infinity;
    } else if (Math.abs(pace) < 1) this.wall = Math.min(this.wall, Math.max(0, room));
    room = Math.max(0, room + Math.min(0, pace) * 1.2);
    return Math.min(room, Math.sqrt(Math.max(0, pace) ** 2 + 9 * room) / 0.9);
  }

  /**
   * A moving car was hit by something going (vx, vz), metres a second, touching it at (x, z): by the nearest of
   * `others` if that is left out. It is shoved aside, stands there for a while, then finds its way back.
   */
  crash(c, vx, vz, x, z) {
    const hit = Math.hypot(vx, vz);
    if (c.hidden || !(hit > 1)) return;
    const alongX = c.axis === 'x', cx = (alongX ? c.s : c.line) + c.ox, cz = (alongX ? c.line : c.s) + c.oz;
    if (x === undefined) {
      x = cx; z = cz;
      let near = 100;
      for (const b of this.others) {
        const d = (b.x - cx) ** 2 + (b.z - cz) ** 2;
        if (d < near) { near = d; x = b.x; z = b.z; }
      }
    }
    const heavy = Math.min(1, 2.35 / c.hl), force = Math.min(1, hit / 14) * heavy, ux = vx / hit, uz = vz / hit;
    if (!c.knocked || c.wait <= 0) { c.tx = c.ox; c.tz = c.oz; c.tyaw = c.oyaw; } // from wherever it has got to
    c.tx += ux * SHOVE * force; c.tz += uz * SHOVE * force;
    const far = Math.hypot(c.tx, c.tz) / (SHOVE * heavy);
    if (far > 1) { c.tx /= far; c.tz /= far; }
    // clear of the pillars and islands down the middle of the road
    const out = c.dir * (alongX ? -1 : 1), spare = CLEAR - c.hw;
    const side = Math.max(-spare * 0.55, (alongX ? c.tz : c.tx) * out);
    if (alongX) c.tz = side * out; else c.tx = side * out;
    // not into whoever is in front or behind
    const lead = this.cars[c.ahead];
    let front = Infinity, rear = Infinity;
    if (lead !== c) front = this.between(c, lead);
    for (const o of this.cars) if (o !== c && this.cars[o.ahead] === c) { rear = this.between(o, c); break; }
    const now = alongX ? c.ox : c.oz, most = Math.max(0, front - 0.4), least = -Math.max(0, rear - 0.4);
    const on = now + c.dir * Math.min(most, Math.max(least, ((alongX ? c.tx : c.tz) - now) * c.dir));
    if (alongX) c.tx = on; else c.tz = on;
    // the further from its middle, the more it is turned
    const long = alongX ? c.hl : c.hw, wide = alongX ? c.hw : c.hl;
    const rx = Math.max(-long, Math.min(long, x - cx)), rz = Math.max(-wide, Math.min(wide, z - cz));
    const turn = Math.max(-1, Math.min(1, (rz * ux - rx * uz) / c.hl * 1.3));
    const bent = Math.min(SPUN * heavy, (spare + side) / c.hl);
    c.tyaw = Math.max(-bent, Math.min(bent, c.tyaw + SPUN * force * turn));
    const push = (alongX ? vx : vz) * c.dir;
    c.v = Math.max(0, Math.min(Math.max(c.v, c.speed), c.v + push * (push < 0 ? 1 : 0.4) * heavy));
    c.wait = 8 + Math.random() * 4;
    c.back = 0;
    c.knocked = true;
    this.halt(c, true);
  }

  /** Metres from the nose of `c` to the tail of the one in front of it. */
  between(c, lead) {
    const { span } = this, alongX = c.axis === 'x';
    return (((lead.s - c.s) * c.dir) % span + span) % span + (alongX ? lead.ox - c.ox : lead.oz - c.oz) * c.dir - c.hl - lead.hl;
  }

  halt(c, on) {
    if (c.halted === on) return;
    c.halted = on;
    if (on) { this.halted.push(c); return; }
    const last = this.halted.pop();
    if (last !== c) this.halted[this.halted.indexOf(c)] = last;
  }

  /** Moves a knocked car aside, or back into its lane as it drives on by `step` metres. */
  recover(c, dt, step) {
    if (c.wait > 0) {
      const k = Math.min(1, dt * 9);
      c.ox += (c.tx - c.ox) * k; c.oz += (c.tz - c.oz) * k; c.oyaw += (c.tyaw - c.oyaw) * k;
      c.wait -= dt;
      if (c.wait <= 0) { c.tx = c.ox; c.tz = c.oz; c.tyaw = c.oyaw; }
      return;
    }
    c.back += step;
    const u = c.back / REJOIN;
    if (u >= 1 || c.hidden) {
      c.ox = c.oz = c.oyaw = c.back = c.wait = 0;
      c.knocked = false;
      return;
    }
    const k = 1 - u * u * (3 - 2 * u), left = c.axis === 'x' ? -c.tz * c.dir : c.tx * c.dir;
    c.ox = c.tx * k; c.oz = c.tz * k;
    c.oyaw = c.tyaw * k + Math.atan(-left * 6 * u * (1 - u) / REJOIN); // nose turned the way it goes
  }

  /** Whether a car that was caught in the junction ahead is only now on its way across in front of `c`. */
  crossed(c, line) {
    const middle = c.s + c.dir * (line + this.ROAD / 2 + 7.2 + c.hl - 2.35);
    for (const k of this.halted) {
      if (k.axis === c.axis || k.hidden || k.v < 0.05 || Math.abs(k.line - middle) > this.ROAD / 2) continue;
      const left = (c.line - k.s) * k.dir;
      if (left > -k.hl - c.hw - 0.5 && left < this.ROAD) return true;
    }
    return false;
  }

  /** Further rules of the road, for while something of the hero's stands or drives in it. Returns the room left. */
  mind(c, lead, room, dt, focus) {
    const line = this.toLine(c), box = this.ROAD + 7.2 + (c.hl - 2.35) + c.hl;
    let wall = c.hidden ? Infinity : this.wall;
    if (lead.v < 1 && lead !== c) wall = Math.min(wall, Math.max(0, this.between(c, lead) - 2.3));
    // no entering a junction without room to leave it, unless too late to stop
    if (((wall > line && wall < line + box) || (line < 25 && this.crossed(c, line))) && (c.v < 1 || line * 8 > c.v * c.v)) room = Math.min(room, Math.max(0, line), Math.sqrt(9 * Math.max(0, line)) / 0.9);
    const past = this.PITCH - line; // once caught in a junction it counts as in the way until it is out
    this.halt(c, c.knocked || ((c.v < 1 || c.halted) && past > 0.2 && past < box));
    // stuck behind him, or behind someone who is, and not merely at a red light
    const stuck = !c.hidden && !c.knocked && c.v < 0.5 && room < 3 && line > 0.5 && (this.his < 3 || (lead.held > 0 && lead !== c));
    if (!stuck) { c.held = 0; c.fed = 4; return room; }
    c.held += dt;
    if (c.held > c.fed && this.hush <= 0 && (!focus || Math.abs((c.axis === 'x' ? focus.x : focus.z) - c.s) + Math.abs((c.axis === 'x' ? focus.z : focus.x) - c.line) < 90)) {
      c.fed = c.held + 5 + Math.random() * 7;
      this.hush = 3;
      this.onHorn?.(c);
    }
    return room;
  }

  /** Every car drives, but only those near the focus are drawn. */
  update(dt, focus) {
    this.drive(dt, focus);
    this.draw(focus);
  }

  drive(dt, focus) {
    this.clock += dt;
    this.frame++;
    this.step = dt;
    this.hush -= dt;
    if (!this.others.length) for (let i = this.halted.length - 1; i >= 0; i--) if (!this.halted[i].knocked) this.halt(this.halted[i], false);
    // 9 s for one direction, 4 s all red to clear the junction, then the other
    const phase = this.clock % 26;
    const afoot = !!focus && focus.y - this.deck(focus.x, focus.z) < 3;
    for (const [i, lane] of this.lanes.entries()) {
      lane.late += dt;
      // streets too far off to be seen take turns, one frame in six
      if (focus && Math.abs((lane.axis === 'x' ? focus.z : focus.x) - lane.line) > SEEN + 170 && (this.frame + i) % 6) continue;
      this.driveLane(lane, lane.late, phase, focus, afoot);
      lane.late = 0;
    }
  }

  driveLane(lane, dt, phase, focus, afoot) {
    const { HALF, ROAD, span, cars } = this, edge = Math.max(0, HALF + ROAD / 2 - span / 2);
    // the middle of the ring: the player, or as near as it can be without leaving town
    const middle = Math.min(edge, Math.max(-edge, focus ? (lane.axis === 'x' ? focus.x : focus.z) : 0));
    const busy = this.others.length > 0 || this.halted.length > 0, alongX = lane.axis === 'x';
    const local = busy && (!focus || Math.abs((alongX ? focus.z : focus.x) - lane.line) < WATCHED); // the finer points only where they can be seen
    const met = busy && this.meets(lane);
    this.wall = this.his = Infinity;
    for (const c of lane.cars) {
      const lead = cars[c.ahead];
      let gap = (((lead.s - c.s) * c.dir) % span + span) % span;
      if (gap < 0.01) gap = span;
      if (c.knocked || lead.knocked) gap += (c.axis === 'x' ? lead.ox - c.ox : lead.oz - c.oz) * c.dir;
      let room = Math.max(0, Math.min(gap - c.hl - lead.hl - 2.3, this.signal(c, phase)));
      if ((met || this.blocks.length) && !c.hidden) room = Math.min(room, this.obstacle(c));
      if (local && (!focus || Math.abs((alongX ? focus.x : focus.z) - c.s) < WATCHED)) room = this.mind(c, lead, room, dt, focus);
      else if (c.halted && !c.knocked) this.halt(c, false);
      // brake for the suit standing in the road
      if (afoot && !c.hidden && Math.abs((c.axis === 'x' ? focus.z : focus.x) - c.line) < c.hw + 0.9) {
        const ahead = ((c.axis === 'x' ? focus.x : focus.z) - c.s) * c.dir;
        if (ahead > 0 && ahead < c.hl + 11.65) room = Math.min(room, Math.max(0, ahead - c.hl - 2.15));
      }
      const want = c.wait > 0 ? 0 : Math.min(c.speed, room * 0.9);
      c.v += (want - c.v) * Math.min(1, dt * (want < c.v ? 6 : 1.6));
      const step = Math.min(c.v * dt, room);
      c.s += c.dir * step;
      if (c.knocked) this.recover(c, dt, step);
      if (Math.abs(c.s - middle) > span / 2) c.s -= Math.round((c.s - middle) / span) * span;
    }
  }

  draw(focus) {
    const { fleet, signs } = this;
    let cabs = 0;
    this.near.length = this.shown.length = 0;
    const range = LEAN.reach, close = (NEAR * range) ** 2;
    fleet.begin();
    // from very high up there is nothing to see
    if (focus && focus.y < 320) for (const lane of this.lanes) if (Math.abs((lane.axis === 'x' ? focus.z : focus.x) - lane.line) < SEEN * range + 5) for (const c of lane.cars) {
      if (c.hidden) continue; // lifted by the suit: it keeps its place in the queue, unseen
      const px = (c.axis === 'x' ? c.s : c.line) + c.ox, pz = (c.axis === 'x' ? c.line : c.s) + c.oz;
      const dx = px - focus.x, dz = pz - focus.z, flat = dx * dx + dz * dz, sight = within(c.see * range) ** 2;
      if (flat > sight) continue;
      const yaw = (c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2)) + c.oyaw;
      _q.setFromAxisAngle(UP, yaw);
      _p.set(px, 0, pz);
      const y = this.deck(px, pz), reach = 6.65 + c.hl;
      c.x = px; c.y = y; c.z = pz; c.yaw = yaw;
      this.shown.push(c);
      if (Math.abs(dx) < reach && Math.abs(dz) < reach) {
        const box = c.box ??= { x: 0, z: 0, yaw: 0, hw: c.hw, hl: c.hl, y0: 0, y1: 0, car: c };
        box.x = px; box.z = pz; box.yaw = yaw; box.y0 = y; box.y1 = y + c.h;
        this.near.push(box);
      }
      if (y) {
        // on a bridge: sit on the arch and pitch with it
        _p.y = y;
        if (c.axis === 'x') _q.multiply(_k2.setFromAxisAngle(RIGHT, -Math.atan((this.deck(px + c.dir, pz) - this.deck(px - c.dir, pz)) / 2)));
      }
      // grown over the last stretch, instead of popping up
      _m.compose(_p, _q, _s.setScalar(Math.min(1, 0.15 + (1 - flat / sight) * 9)));
      fleet.add(c.type, _m, c.color, flat + (focus.y - y) ** 2 < close);
      if (c.taxi) { for (const mesh of signs) mesh.setMatrixAt(cabs, _m); cabs++; }
    }
    fleet.end();
    for (const mesh of signs) {
      mesh.count = cabs;
      mesh.visible = cabs > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const FLAT = 260; // from here on a tree is a flat picture

/** Trees in three species: leafy near the player, simple shapes further off. */
export function plantTrees(group, list) {
  const kit = treeKit();
  const by = [[], [], []];
  list.forEach(([x, z, s], k) => {
    const kind = speciesOf(x, z);
    _q.setFromAxisAngle(UP, k * 2.4);
    // no two quite the same shape: some broad and low, some narrow and tall
    const v = Math.abs(Math.sin(x * 39.35 + z * 11.14) * 24634.63) % 1, u = (v * 7.31) % 1;
    const wide = s * (0.78 + 0.46 * v), tall = s * (0.8 + 0.42 * u);
    by[kind].push({ x, z, matrix: new THREE.Matrix4().compose(_p.set(x, 0, z), _q, _s.set(wide, tall, wide)), color: kit.greens[kind][k % kit.greens[kind].length] });
  });
  const tiled = [];
  kit.species.forEach((sp, kind) => {
    const items = by[kind];
    if (!items.length) return;
    tiled.push(new Tiled(group, items, [
      { geometry: sp.near, material: sp.leaf, to: 110, shadow: true },
      { geometry: sp.mid || sp.far, material: sp.mid ? sp.leaf : kit.farMat, from: 110, to: FLAT, shadow: false }, // fewer and larger sprays of the same leaves
      { geometry: sp.card.geometry, material: sp.card.material, from: FLAT, to: 1500, join: 4 }, // a picture of it, trunk and all
    ], 104));
    tiled.push(new Tiled(group, items.map(({ x, z, matrix }) => ({ x, z, matrix })), [{ geometry: sp.trunk, material: sp.bark, to: FLAT, shadow: true }], 104));
  });
  return { groups: tiled.map((t) => t.group), refresh: () => { for (const t of tiled) t.refresh(); }, conceal: (hides) => { for (const t of tiled) t.conceal(hides); }, update: (focus) => { for (const t of tiled) t.update(focus); } };
}
