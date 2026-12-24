import * as THREE from 'three';
import { Tiled } from './tiles.js';
import { treeKit, speciesOf } from './vegetation.js';
import { carKit } from './vehicles.js';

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


export class Traffic {
  constructor(group, { N, PITCH, ROAD, HALF, deck = () => 0 }) {
    this.deck = deck; // bridge surfaces to drive over
    this.HALF = HALF; this.ROAD = ROAD; this.PITCH = PITCH; this.N = N; this.span = N * PITCH + ROAD;
    this.clock = 0;
    const cars = [];
    for (let k = 0; k <= N; k++) {
      const line = -HALF + k * PITCH;
      for (const axis of ['x', 'z']) {
        for (const dir of [1, -1]) {
          // one speed per lane so cars never drive through each other
          const speed = 9 + Math.random() * 7;
          const n = 6 + Math.floor(Math.random() * 6);
          const gap = this.span / n;
          const lane = [];
          for (let c = 0; c < n; c++) {
            lane.push(cars.length);
            cars.push({ axis, dir, line: line + dir * 3.6 * (axis === 'x' ? 1 : -1), s: -HALF + (c + Math.random() * 0.7) * gap, speed });
          }
          // each car follows the next one along; the order never changes
          lane.forEach((ci, c) => { cars[ci].ahead = lane[dir > 0 ? (c + 1) % n : (c - 1 + n) % n]; });
        }
      }
    }
    this.cars = cars;
    this.near = []; // those close enough to the player to bump into
    const kit = carKit();
    cars.forEach((c, i) => { c.type = i % kit.types.length; c.color = kit.colors[Math.floor(Math.random() * kit.colors.length)]; });
    // one set of instanced meshes per body style
    this.types = kit.types.map((type) => Object.entries(type).map(([name, geometry]) => {
      const m = new THREE.InstancedMesh(geometry, kit.materials[name], Math.ceil(cars.length / kit.types.length));
      m.frustumCulled = false;
      m.castShadow = name === 'body';
      m.receiveShadow = name === 'body';
      if (name === 'body') { m.setColorAt(0, kit.colors[0]); m.userData.paint = true; }
      group.add(m);
      return m;
    }));
    this.update(0);
  }

  /** Metres a car may still advance before its stop line, or Infinity if it has right of way. */
  signal(c, phase) {
    const green = c.axis === 'x' ? phase < 9 : phase >= 13 && phase < 22;
    if (green) return Infinity;
    const { HALF, PITCH, N, ROAD } = this;
    const stop = ROAD / 2 + 5.5; // car centre, measured back from the middle of the junction
    const u = (c.s + c.dir * stop + HALF) / PITCH;
    const k = c.dir > 0 ? Math.ceil(u - 0.02) : Math.floor(u + 0.02);
    if (k < 0 || k > N) return Infinity;
    return (-HALF + k * PITCH - c.dir * stop - c.s) * c.dir;
  }

  /** Every car drives, but only those near the focus are drawn. */
  update(dt, focus) {
    const { HALF, ROAD, span } = this;
    const shown = this.types.map(() => 0);
    this.clock += dt;
    // 9 s for one direction, 4 s all red to clear the junction, then the other
    const phase = this.clock % 26;
    this.near.length = 0;
    this.cars.forEach((c, i) => {
      const lead = this.cars[c.ahead];
      let gap = (((lead.s - c.s) * c.dir) % span + span) % span;
      if (gap < 0.01) gap = span;
      let room = Math.max(0, Math.min(gap - 7, this.signal(c, phase)));
      // brake for the suit standing in the road
      if (focus && Math.abs((c.axis === 'x' ? focus.z : focus.x) - c.line) < 1.9 && focus.y - this.deck(focus.x, focus.z) < 3) {
        const ahead = ((c.axis === 'x' ? focus.x : focus.z) - c.s) * c.dir;
        if (ahead > 0 && ahead < 14) room = Math.min(room, Math.max(0, ahead - 4.5));
      }
      const want = Math.min(c.speed, room * 0.9);
      c.v = c.v === undefined ? c.speed : c.v + (want - c.v) * Math.min(1, dt * (want < c.v ? 6 : 1.6));
      c.s += c.dir * Math.min(c.v * dt, room);
      if (c.s > HALF + ROAD / 2) c.s -= span;
      if (c.s < -HALF - ROAD / 2) c.s += span;
      const px = c.axis === 'x' ? c.s : c.line, pz = c.axis === 'x' ? c.line : c.s;
      // none are visible as more than a dot from high up
      if (focus && (focus.y > 160 || (px - focus.x) ** 2 + (pz - focus.z) ** 2 > 450 * 450)) return;
      const yaw = c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      _q.setFromAxisAngle(UP, yaw);
      if (c.axis === 'x') _p.set(c.s, 0, c.line); else _p.set(c.line, 0, c.s);
      const y = this.deck(px, pz);
      if (focus && Math.abs(px - focus.x) < 9 && Math.abs(pz - focus.z) < 9) {
        this.near.push({ x: px, z: pz, yaw, hw: 1, hl: 2.35, y0: y, y1: y + 1.7 });
      }
      if (y) {
        // on a bridge: sit on the arch and pitch with it
        _p.y = y;
        if (c.axis === 'x') _q.multiply(_k2.setFromAxisAngle(RIGHT, -Math.atan((this.deck(px + c.dir, pz) - this.deck(px - c.dir, pz)) / 2)));
      }
      _m.compose(_p, _q, _s.set(1, 1, 1));
      const n = shown[c.type]++;
      for (const mesh of this.types[c.type]) {
        mesh.setMatrixAt(n, _m);
        if (mesh.userData.paint) mesh.setColorAt(n, c.color);
      }
    });
    this.types.forEach((meshes, t) => {
      for (const mesh of meshes) {
        mesh.count = shown[t];
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.userData.paint) mesh.instanceColor.needsUpdate = true;
      }
    });
  }
}

/** Trees in three species: leafy near the player, simple shapes further off. */
export function plantTrees(group, list) {
  const kit = treeKit();
  const by = [[], [], []];
  list.forEach(([x, z, s], k) => {
    const kind = speciesOf(x, z);
    _q.setFromAxisAngle(UP, k * 2.4);
    by[kind].push({ x, z, matrix: new THREE.Matrix4().compose(_p.set(x, 0, z), _q, _s.setScalar(s)), color: kit.greens[kind][k % kit.greens[kind].length] });
  });
  const tiled = [];
  kit.species.forEach((sp, kind) => {
    const items = by[kind];
    if (!items.length) return;
    tiled.push(new Tiled(group, items, [
      { geometry: sp.near, material: sp.leaf, to: 210, shadow: true },
      { geometry: sp.far, material: kit.farMat, from: 210, to: 1500 },
    ], 416));
    tiled.push(new Tiled(group, items.map(({ x, z, matrix }) => ({ x, z, matrix })), [{ geometry: sp.trunk, material: sp.bark, to: 300, shadow: true }], 416));
  });
  return { update: (focus) => { for (const t of tiled) t.update(focus); } };
}
