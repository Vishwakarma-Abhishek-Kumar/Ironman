import * as THREE from 'three';
import { Tiled } from './tiles.js';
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


const NEAR = 75;  // vehicles closer than this are drawn in full
const SEEN = 450; // and beyond this not at all

/** What a vehicle in the stream is: mostly private cars, then yellow cabs and the odd bus. */
function pick(kit) {
  const r = Math.random(), mix = Math.random();
  const bus = r < 0.055, taxi = !bus && r < 0.27;
  const type = bus ? kit.civil : taxi ? 0 : mix < 0.3 ? 0 : mix < 0.65 ? 1 : mix < 0.85 ? 2 : 3;
  const colors = bus ? kit.bus : kit.colors;
  return { type, taxi, color: taxi ? kit.taxi : colors[Math.floor(Math.random() * colors.length)], ...kit.size[type] };
}

export class Traffic {
  constructor(group, { N, PITCH, ROAD, HALF, deck = () => 0 }) {
    this.deck = deck; // bridge surfaces to drive over
    this.HALF = HALF; this.ROAD = ROAD; this.PITCH = PITCH; this.N = N; this.span = N * PITCH + ROAD;
    this.clock = 0;
    const kit = carKit();
    const cars = [];
    for (let k = 0; k <= N; k++) {
      const line = -HALF + k * PITCH;
      for (const axis of ['x', 'z']) {
        for (const dir of [1, -1]) {
          // one speed per lane so cars never drive through each other
          const speed = 9 + Math.random() * 7;
          const n = 24 + Math.floor(Math.random() * 20); // about one a block each way
          const gap = this.span / n;
          const lane = [];
          for (let c = 0; c < n; c++) {
            lane.push(cars.length);
            cars.push({ axis, dir, line: line + dir * 3.6 * (axis === 'x' ? 1 : -1), s: -HALF + (c + Math.random() * 0.7) * gap, speed, v: speed, ...pick(kit) });
          }
          // each car follows the next one along; the order never changes
          lane.forEach((ci, c) => { cars[ci].ahead = lane[dir > 0 ? (c + 1) % n : (c - 1 + n) % n]; });
        }
      }
    }
    this.cars = cars;
    this.near = []; // those close enough to the player to bump into
    this.shown = []; // those drawn this frame: the ones a shot can hit
    this.blocks = []; // wrecks in the road: { x, z, hx, hz }, half as far across as they reach
    this.fleet = new Fleet(group, kit.types.map((_, t) => cars.filter((c) => c.type === t).length));
    this.signs = new THREE.InstancedMesh(kit.sign, kit.materials.lamps, cars.filter((c) => c.taxi).length || 1);
    this.signs.count = 0;
    this.signs.frustumCulled = false;
    group.add(this.signs);
    // two turns of the lights before anyone looks, so that queues have already formed
    for (let i = 0; i < 520; i++) this.drive(0.1);
  }

  /** Metres a car may still advance before its stop line, or Infinity if it has right of way. */
  signal(c, phase) {
    const green = c.axis === 'x' ? phase < 9 : phase >= 13 && phase < 22;
    if (green) return Infinity;
    const { HALF, PITCH, N, ROAD } = this;
    // vehicle centre, measured back from the middle of the junction: longer ones stop earlier
    const stop = ROAD / 2 + 5.5 + (c.hl ? c.hl - 2.35 : 0);
    const u = (c.s + c.dir * stop + HALF) / PITCH;
    const k = c.dir > 0 ? Math.ceil(u - 0.02) : Math.floor(u + 0.02);
    if (k < 0 || k > N) return Infinity;
    return (-HALF + k * PITCH - c.dir * stop - c.s) * c.dir;
  }

  /** Metres a vehicle may still advance before it would run into a wreck. */
  obstacle(c) {
    let room = Infinity;
    for (const b of this.blocks) {
      const alongX = c.axis === 'x';
      if (Math.abs((alongX ? b.z : b.x) - c.line) > (c.hw || 0.4) + (alongX ? b.hz : b.hx)) continue;
      const ahead = ((alongX ? b.x : b.z) - c.s) * c.dir;
      if (ahead > 0.5 && ahead < 60) room = Math.min(room, Math.max(0, ahead - (c.hl || 1.1) - (alongX ? b.hx : b.hz) - 1.8));
    }
    return room;
  }

  /** Every car drives, but only those near the focus are drawn. */
  update(dt, focus) {
    this.drive(dt, focus);
    this.draw(focus);
  }

  drive(dt, focus) {
    const { HALF, ROAD, span, cars } = this;
    this.clock += dt;
    // 9 s for one direction, 4 s all red to clear the junction, then the other
    const phase = this.clock % 26;
    const afoot = !!focus && focus.y - this.deck(focus.x, focus.z) < 3;
    for (const c of cars) {
      const lead = cars[c.ahead];
      let gap = (((lead.s - c.s) * c.dir) % span + span) % span;
      if (gap < 0.01) gap = span;
      let room = Math.max(0, Math.min(gap - c.hl - lead.hl - 2.3, this.signal(c, phase)));
      if (this.blocks.length && !c.hidden) room = Math.min(room, this.obstacle(c));
      // brake for the suit standing in the road
      if (afoot && !c.hidden && Math.abs((c.axis === 'x' ? focus.z : focus.x) - c.line) < c.hw + 0.9) {
        const ahead = ((c.axis === 'x' ? focus.x : focus.z) - c.s) * c.dir;
        if (ahead > 0 && ahead < c.hl + 11.65) room = Math.min(room, Math.max(0, ahead - c.hl - 2.15));
      }
      const want = Math.min(c.speed, room * 0.9);
      c.v += (want - c.v) * Math.min(1, dt * (want < c.v ? 6 : 1.6));
      c.s += c.dir * Math.min(c.v * dt, room);
      if (c.s > HALF + ROAD / 2) c.s -= span;
      if (c.s < -HALF - ROAD / 2) c.s += span;
    }
  }

  draw(focus) {
    const { fleet, signs } = this;
    let cabs = 0;
    this.near.length = this.shown.length = 0;
    fleet.begin();
    // from very high up there is nothing to see
    if (focus && focus.y < 320) for (const c of this.cars) {
      if (c.hidden) continue; // lifted by the suit: it keeps its place in the queue, unseen
      const px = c.axis === 'x' ? c.s : c.line, pz = c.axis === 'x' ? c.line : c.s;
      const dx = px - focus.x, dz = pz - focus.z, flat = dx * dx + dz * dz;
      if (flat > SEEN * SEEN) continue;
      const yaw = c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      _q.setFromAxisAngle(UP, yaw);
      if (c.axis === 'x') _p.set(c.s, 0, c.line); else _p.set(c.line, 0, c.s);
      const y = this.deck(px, pz), reach = 6.65 + c.hl;
      c.x = px; c.y = y; c.z = pz; c.yaw = yaw;
      this.shown.push(c);
      if (Math.abs(dx) < reach && Math.abs(dz) < reach) {
        this.near.push({ x: px, z: pz, yaw, hw: c.hw, hl: c.hl, y0: y, y1: y + c.h });
      }
      if (y) {
        // on a bridge: sit on the arch and pitch with it
        _p.y = y;
        if (c.axis === 'x') _q.multiply(_k2.setFromAxisAngle(RIGHT, -Math.atan((this.deck(px + c.dir, pz) - this.deck(px - c.dir, pz)) / 2)));
      }
      _m.compose(_p, _q, _s.set(1, 1, 1));
      fleet.add(c.type, _m, c.color, flat + (focus.y - y) ** 2 < NEAR * NEAR);
      if (c.taxi) signs.setMatrixAt(cabs++, _m);
    }
    fleet.end();
    signs.count = cabs;
    signs.visible = cabs > 0;
    signs.instanceMatrix.needsUpdate = true;
  }
}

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
      { geometry: sp.near, material: sp.leaf, to: 210, shadow: true },
      { geometry: sp.far, material: kit.farMat, from: 210, to: 420 },
      { geometry: sp.speck, material: kit.farMat, from: 420, to: 1500 }, // a few pixels high by now
    ], 208));
    tiled.push(new Tiled(group, items.map(({ x, z, matrix }) => ({ x, z, matrix })), [{ geometry: sp.trunk, material: sp.bark, to: 300, shadow: true }], 208));
  });
  return { update: (focus) => { for (const t of tiled) t.update(focus); } };
}
