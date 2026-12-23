import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _k = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);

/** Extrudes a side silhouette (z forward, y up) across the car's width with rounded edges. */
function profile(points, width, bevel) {
  const shape = new THREE.Shape();
  points.forEach(([z, y, cz, cy], i) => {
    if (i === 0) shape.moveTo(z, y);
    else if (cz !== undefined) shape.quadraticCurveTo(cz, cy, z, y);
    else shape.lineTo(z, y);
  });
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // shape x becomes +z (forward)
  return g;
}

function carGeometries() {
  const body = merge([
    profile([[-2.25, 0.42], [2.2, 0.42], [2.3, 0.72, 2.34, 0.44], [1.95, 0.98, 2.3, 0.95], [0.95, 1.1, 1.5, 1.08], [-1.55, 1.14], [-2.22, 1.0, -2.1, 1.14], [-2.25, 0.42]], 2.0, 0.2),
    // roof panel
    profile([[-0.95, 1.6], [0.2, 1.6], [0.28, 1.66, 0.3, 1.6], [-0.3, 1.72, 0.0, 1.73], [-0.98, 1.66, -0.7, 1.72]], 1.56, 0.07),
  ]);
  const glass = profile([[-1.55, 1.1], [1.02, 1.08], [0.22, 1.64, 0.55, 1.5], [-0.98, 1.66, -0.4, 1.76], [-1.55, 1.1, -1.35, 1.5]], 1.68, 0.1);
  const tyres = [], rims = [];
  for (const x of [-0.92, 0.92]) {
    for (const z of [-1.42, 1.4]) {
      tyres.push(new THREE.CylinderGeometry(0.44, 0.44, 0.34, 12).rotateZ(Math.PI / 2).translate(x, 0.44, z));
      rims.push(new THREE.CylinderGeometry(0.27, 0.27, 0.36, 8).rotateZ(Math.PI / 2).translate(x, 0.44, z));
    }
  }
  const trim = [
    new RoundedBoxGeometry(2.04, 0.22, 0.2, 1, 0.08).translate(0, 0.52, 2.2),
    new RoundedBoxGeometry(2.04, 0.22, 0.2, 1, 0.08).translate(0, 0.54, -2.2),
  ];
  for (const x of [-1.06, 1.06]) trim.push(new RoundedBoxGeometry(0.22, 0.14, 0.12, 1, 0.05).translate(x, 1.17, 0.85));
  const head = merge([-0.68, 0.68].map((x) => new RoundedBoxGeometry(0.46, 0.14, 0.08, 1, 0.04).translate(x, 0.82, 2.28)));
  const tail = merge([-0.7, 0.7].map((x) => new RoundedBoxGeometry(0.44, 0.14, 0.08, 1, 0.04).translate(x, 0.9, -2.25)));
  return { body, glass, tyres: merge([...tyres, ...trim]), rims: merge(rims), head, tail };
}

export class Traffic {
  constructor(group, { N, PITCH, ROAD, HALF }) {
    this.HALF = HALF; this.ROAD = ROAD; this.PITCH = PITCH; this.N = N; this.span = N * PITCH + ROAD;
    this.clock = 0;
    const colors = [0xe9ebee, 0x14161a, 0x8d9299, 0x8a1620, 0x17386b, 0xc4a14a, 0x33503c, 0x5a5f66].map((c) => new THREE.Color(c));
    const cars = [];
    for (let k = 0; k <= N; k++) {
      const line = -HALF + k * PITCH;
      for (const axis of ['x', 'z']) {
        for (const dir of [1, -1]) {
          // one speed per lane so cars never drive through each other
          const speed = 9 + Math.random() * 7;
          const n = 3 + Math.floor(Math.random() * 3);
          const gap = this.span / n;
          const lane = [];
          for (let c = 0; c < n; c++) {
            lane.push(cars.length);
            cars.push({ axis, dir, line: line + dir * 3.6 * (axis === 'x' ? 1 : -1), s: -HALF + (c + Math.random() * 0.7) * gap, speed, color: colors[Math.floor(Math.random() * colors.length)] });
          }
          // each car follows the next one along; the order never changes
          lane.forEach((ci, c) => { cars[ci].ahead = lane[dir > 0 ? (c + 1) % n : (c - 1 + n) % n]; });
        }
      }
    }
    this.cars = cars;
    const G = carGeometries();
    const mats = {
      body: new THREE.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0c1218, roughness: 0.04, metalness: 0.9 }),
      tyres: new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.85 }),
      rims: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.25, metalness: 0.95 }),
      head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 1.6 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a12, emissiveIntensity: 1.3 }),
    };
    this.meshes = Object.keys(mats).map((k) => {
      const m = new THREE.InstancedMesh(G[k], mats[k], cars.length);
      m.frustumCulled = false;
      m.castShadow = k === 'body';
      m.receiveShadow = k === 'body';
      if (k === 'body') cars.forEach((c, i) => m.setColorAt(i, c.color));
      group.add(m);
      return m;
    });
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

  update(dt) {
    const { HALF, ROAD, span } = this;
    this.clock += dt;
    // 9 s for one direction, 4 s all red to clear the junction, then the other
    const phase = this.clock % 26;
    this.cars.forEach((c, i) => {
      const lead = this.cars[c.ahead];
      let gap = (((lead.s - c.s) * c.dir) % span + span) % span;
      if (gap < 0.01) gap = span;
      const room = Math.max(0, Math.min(gap - 7, this.signal(c, phase)));
      const want = Math.min(c.speed, room * 0.9);
      c.v = c.v === undefined ? c.speed : c.v + (want - c.v) * Math.min(1, dt * (want < c.v ? 6 : 1.6));
      c.s += c.dir * Math.min(c.v * dt, room);
      if (c.s > HALF + ROAD / 2) c.s -= span;
      if (c.s < -HALF - ROAD / 2) c.s += span;
      const yaw = c.axis === 'z' ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      _q.setFromAxisAngle(UP, yaw);
      if (c.axis === 'x') _p.set(c.s, 0, c.line); else _p.set(c.line, 0, c.s);
      _m.compose(_p, _q, _s.set(1, 1, 1));
      for (const mesh of this.meshes) mesh.setMatrixAt(i, _m);
    });
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
}

const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 1, 6);

/** Pedestrians walking laps of the pavements, with swinging arms and legs. */
export class Crowd {
  constructor(group, { N, PITCH, ROAD, HALF }, count = 700) {
    const people = [];
    const block = PITCH - ROAD;
    for (let i = 0; i < count; i++) {
      // bias towards the centre of the city where the player starts
      const pick = () => Math.min(N - 1, Math.max(0, Math.floor(N / 2 + (Math.random() + Math.random() + Math.random() - 1.5) * N * 0.55)));
      const half = block / 2 - 2.0 - Math.random() * 1.6; // inside the line of street furniture
      people.push({
        cx: -HALF + PITCH / 2 + pick() * PITCH,
        cz: -HALF + PITCH / 2 + pick() * PITCH,
        half,
        s: Math.random() * half * 8,
        dir: Math.random() < 0.5 ? 1 : -1,
        speed: 1.1 + Math.random() * 0.7,
        scale: 0.92 + Math.random() * 0.14,
        phase: Math.random() * 6.28,
      });
    }
    this.people = people;
    const torso = merge([capsule(0.2, 0.36).scale(1.15, 1, 0.75).translate(0, 1.22, 0), capsule(0.17, 0.08).scale(1.1, 1, 0.8).translate(0, 0.95, 0)]);
    const head = merge([new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1.12, 1).translate(0, 1.67, 0), new THREE.CylinderGeometry(0.055, 0.065, 0.12, 6).translate(0, 1.53, 0)]);
    const hair = new THREE.SphereGeometry(0.14, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.02, 1.1, 1.08).translate(0, 1.69, -0.012);
    // limbs pivot at their top
    const thigh = capsule(0.09, 0.3).translate(0, -0.21, 0);
    const shin = merge([capsule(0.07, 0.32).translate(0, -0.21, 0), new RoundedBoxGeometry(0.15, 0.09, 0.28, 1, 0.04).translate(0, -0.44, 0.06)]);
    const upper = capsule(0.062, 0.22).translate(0, -0.15, 0);
    const fore = capsule(0.05, 0.22).translate(0, -0.14, 0);
    const make = (geo, n, palette, rough = 0.85) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough }), n);
      m.frustumCulled = false;
      const per = n / count;
      for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(palette[Math.floor((Math.floor(i / per) * 7 + palette.length) % palette.length)]));
      group.add(m);
      return m;
    };
    const tops = [0x2d3a55, 0x8b2e2e, 0xd8d4cb, 0x1f1f22, 0x40614a, 0xb9894c, 0x54606e, 0x6d4a72, 0x2f6d8a];
    const pants = [0x1c2230, 0x2a2a2c, 0x4a5a78, 0x6b5f4c, 0x3a3d42];
    const skin = [0xe8b996, 0xc68a62, 0x8d5a3b, 0xf1c9a5, 0x6b4229];
    const hairs = [0x15100c, 0x3a2416, 0x6e4a24, 0x101012, 0x9a9690];
    this.torso = make(torso, count, tops);
    this.head = make(head, count, skin, 0.7);
    this.hair = make(hair, count, hairs);
    this.thighs = make(thigh, count * 2, pants);
    this.shins = make(shin, count * 2, pants);
    this.arms = make(upper, count * 2, tops);
    this.forearms = make(fore, count * 2, tops);
    this.torso.castShadow = this.thighs.castShadow = this.shins.castShadow = true;
    this.t = 0;
    this.update(0, null, true);
  }

  update(dt, focus, all = false) {
    this.t += dt;
    for (let i = 0; i < this.people.length; i++) {
      const P = this.people[i];
      // only animate people near the player; far ones are sub-pixel anyway
      if (!all && focus && Math.abs(P.cx - focus.x) + Math.abs(P.cz - focus.z) > 420) continue;
      const side = P.half * 2;
      const per = side * 4;
      P.s = (((P.s + P.dir * P.speed * dt) % per) + per) % per;
      const k = Math.floor(P.s / side), u = P.s - k * side - P.half;
      let x, z, dx, dz;
      if (k === 0) { x = u; z = -P.half; dx = 1; dz = 0; }
      else if (k === 1) { x = P.half; z = u; dx = 0; dz = 1; }
      else if (k === 2) { x = -u; z = P.half; dx = -1; dz = 0; }
      else { x = -P.half; z = -u; dx = 0; dz = -1; }
      _q.setFromAxisAngle(UP, Math.atan2(dx * P.dir, dz * P.dir));
      // one full stride cycle per ~1.5 m, so feet do not skate
      const ph = P.phase + this.t * P.speed * 4.1;
      _p.set(P.cx + x, Math.cos(ph * 2) * 0.022, P.cz + z);
      _m.compose(_p, _q, _s.setScalar(P.scale));
      this.torso.setMatrixAt(i, _m); this.head.setMatrixAt(i, _m); this.hair.setMatrixAt(i, _m);
      for (let j = 0; j < 2; j++) {
        const s = j ? 1 : -1;
        const g = ph + (j ? Math.PI : 0);
        const hip = -Math.sin(g) * 0.42;
        const knee = 0.05 + Math.max(0, Math.cos(g + 0.25)) ** 2 * 1.05 + Math.max(0, Math.cos(g - 2.1)) ** 4 * 0.16;
        _n.makeRotationFromEuler(_e.set(hip, 0, 0)).setPosition(s * 0.11, 0.93, 0).premultiply(_m);
        this.thighs.setMatrixAt(i * 2 + j, _n);
        _k.makeRotationFromEuler(_e.set(knee, 0, 0)).setPosition(0, -0.43, 0).premultiply(_n);
        this.shins.setMatrixAt(i * 2 + j, _k);
        const arm = Math.sin(g) * 0.3; // opposite to the leg on the same side
        _n.makeRotationFromEuler(_e.set(arm, 0, s * 0.07)).setPosition(s * 0.28, 1.43, 0).premultiply(_m);
        this.arms.setMatrixAt(i * 2 + j, _n);
        _k.makeRotationFromEuler(_e.set(-0.18 - Math.max(0, -arm) * 1.1, 0, 0)).setPosition(0, -0.3, 0).premultiply(_n);
        this.forearms.setMatrixAt(i * 2 + j, _k);
      }
    }
    for (const m of [this.torso, this.head, this.hair, this.thighs, this.shins, this.arms, this.forearms]) m.instanceMatrix.needsUpdate = true;
  }
}

/** Trees with lumpy, leafy crowns instead of plain cones. */
export function plantTrees(group, list) {
  if (!list.length) return;
  const blobs = [[0, 4.7, 0, 2.0], [1.25, 4.2, 0.4, 1.35], [-1.15, 4.4, -0.5, 1.45], [0.2, 5.9, -0.2, 1.35], [-0.3, 4.0, 1.2, 1.2]];
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const leaves = [];
  for (const [x, y, z, r] of blobs) {
    // scatter small leaf cards over each blob
    for (let i = 0; i < 45; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, rr = r * (0.72 + rnd() * 0.38), h = Math.sqrt(1 - u * u);
      const leaf = new THREE.TetrahedronGeometry(0.46 + rnd() * 0.24).scale(1, 0.45, 1);
      leaf.rotateX(rnd() * 3); leaf.rotateY(rnd() * 3);
      leaf.translate(x + Math.cos(a) * h * rr, y + u * rr, z + Math.sin(a) * h * rr);
      leaves.push(leaf);
    }
    leaves.push(new THREE.IcosahedronGeometry(r * 0.72, 0).translate(x, y, z));
  }
  const crownGeo = merge(leaves);
  const trunkGeo = merge([
    new THREE.CylinderGeometry(0.2, 0.34, 3.6, 8).translate(0, 1.8, 0),
    new THREE.CylinderGeometry(0.09, 0.14, 1.8, 6).rotateZ(0.6).translate(-0.5, 3.6, 0),
    new THREE.CylinderGeometry(0.09, 0.14, 1.8, 6).rotateZ(-0.6).translate(0.5, 3.5, 0.1),
  ]);
  const crown = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), list.length);
  const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), list.length);
  const greens = [0x3d6b2c, 0x4f7a2f, 0x335c2e, 0x5b7d34];
  list.forEach(([x, z, s], k) => {
    _q.setFromAxisAngle(UP, k * 2.4);
    _m.compose(_p.set(x, 0, z), _q, _s.setScalar(s));
    crown.setMatrixAt(k, _m); trunk.setMatrixAt(k, _m);
    crown.setColorAt(k, new THREE.Color(greens[k % greens.length]));
  });
  crown.castShadow = trunk.castShadow = true;
  group.add(trunk, crown);
}
