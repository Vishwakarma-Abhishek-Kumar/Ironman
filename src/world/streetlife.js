import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from '../core/util.js';
import { blobShadow } from './people.js';

// The part of the crowd that follows the player. Blocks are peopled as they come near, from
// their position alone, and emptied once left behind: passers-by wherever the designed city
// ends, and everywhere the people at work (street vendors, road crews, bus queues) and a
// pool of delivery riders on the roads round about.

const REACH = 300;      // blocks closer than this are peopled (inside the crowd's own range)
const DROP = 370;       // and emptied beyond this
const PER_FRAME = 3;    // new blocks a frame
const RIDERS = 26;
const RIDE_REACH = 260; // a rider further off than this is sent round to a road nearby
const RIDER_LANE = 6.4; // metres from the middle of the road: between traffic and parked cars

const PI = Math.PI;
const FOOTPRINT = { cart: [2.5, 1.6], cone: [0.8, 0.8], jack: [0.6, 0.6] }; // ground shadows of the props
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _size = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const colors = (list) => list.map((c) => new THREE.Color(c));
const TOPS = colors([0x2d3a55, 0x743a37, 0xbab6ad, 0x26262a, 0x475747, 0x8f744e, 0x505a66, 0x5b4a60, 0x3a5b6c]);
const PANTS = colors([0x1c2230, 0x2a2a2c, 0x4a5a78, 0x6b5f4c, 0x3a3d42]);
const SKIN = colors([0xe8b996, 0xc68a62, 0x8d5a3b, 0xf1c9a5, 0x6b4229]);
const HAIR = colors([0x15100c, 0x3a2416, 0x6e4a24, 0x101012, 0x9a9690]);
const APRONS = colors([0xc73b2e, 0x2f7d4f, 0x2f6fb0, 0xe3a22d]);
const HIVIS = colors([0xff7a12, 0xcfee1f]);
const HARDHATS = colors([0xf5c518, 0xf2f2ee, 0xff7a12]);
const JACKETS = colors([0xb8412f, 0x23795a, 0xc4842a, 0x33609f]);

const tint = (g, hex) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};
const box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const rod = (r, h, x, y, z, hex) => tint(new THREE.CylinderGeometry(r, r, h, 8).translate(x, y, z), hex);
const soft = (w, h, d, r, x, y, z, hex) => tint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), hex);
const ball = (r, x, y, z, hex) => tint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), hex);
/** A straight tube from point a to point b. */
const strut = (r, a, b, hex) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), length = d.length();
  const g = new THREE.CylinderGeometry(r, r, length, 6).translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(length)));
  return tint(g.translate(...a), hex);
};

/** Street pieces, x along the kerb and z towards the road, except the scooter, which faces +z. */
function pieces() {
  // a spoked cart wheel in the x-y plane, facing the pavement and the road
  const spoked = (r, x, z) => [
    tint(new THREE.TorusGeometry(r - 0.035, 0.035, 6, 16).translate(x, r, z), 0x141518),
    tint(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 8).rotateX(PI / 2).translate(x, r, z), 0xc9ccd1),
    ...[0, 1, 2, 3].map((i) => tint(new THREE.BoxGeometry(2 * r - 0.1, 0.022, 0.022).rotateZ((i * PI) / 4).translate(x, r, z), 0x9aa0a6)),
  ];
  const cart = [
    soft(1.55, 0.56, 0.68, 0.05, 0, 0.68, 0, 0xb8332c),
    ...[-0.5, 0, 0.5].flatMap((x) => [box(0.42, 0.36, 0.012, x, 0.68, 0.345, 0xf2e6c8), box(0.34, 0.28, 0.014, x, 0.68, 0.347, 0xc9473a)]),
    soft(1.74, 0.07, 0.84, 0.025, 0, 1.0, 0, 0xb98a55),
    ...spoked(0.3, -0.52, 0.41), ...spoked(0.3, 0.52, 0.41), ...spoked(0.3, -0.52, -0.41), ...spoked(0.3, 0.52, -0.41),
    strut(0.022, [0.78, 0.9, -0.27], [1.14, 1.02, -0.27], 0x9aa0a6), strut(0.022, [0.78, 0.9, 0.27], [1.14, 1.02, 0.27], 0x9aa0a6),
    strut(0.028, [1.14, 1.02, -0.3], [1.14, 1.02, 0.3], 0x23262b),
    ...[-0.8, 0.8].flatMap((x) => [-0.36, 0.36].map((z) => strut(0.018, [x, 1.0, z], [x, z > 0 ? 2.12 : 2.26, z], 0x9aa0a6))),
    // a sloping striped awning with a scalloped edge
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => {
      const x = -0.84 + i * 0.24, hex = i % 2 ? 0xf2ede0 : 0xc73b2e;
      return [
        tint(new THREE.BoxGeometry(0.24, 0.035, 1.02).rotateX(0.16).translate(x, 2.21, 0), hex),
        box(0.24, 0.1, 0.02, x, 2.08, 0.505, hex),
        tint(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 8, 1, false, -PI / 2, PI).rotateX(PI / 2).translate(x, 2.035, 0.505), hex),
      ];
    }),
    // a crate of fruit, pots with lids, bottles and a stack of cups
    box(0.46, 0.09, 0.4, -0.55, 1.08, 0, 0x7a5532),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ball(0.07, -0.69 + (i % 3) * 0.14, 1.16, -0.12 + Math.floor(i / 3) * 0.12, [0xf08a1d, 0xe8b820, 0xc8362a][Math.floor(i / 3)])),
    ...[-0.08, 0.24].flatMap((x) => [rod(0.13, 0.17, x, 1.12, -0.05, 0xaeb4ba), rod(0.14, 0.025, x, 1.215, -0.05, 0x5b6066), ball(0.03, x, 1.25, -0.05, 0x141518)]),
    ...[0, 1, 2].map((i) => rod(0.033, 0.22, 0.48 + i * 0.09, 1.145, 0.18, [0x2f7d4f, 0xc8362a, 0xe3a22d][i])),
    rod(0.05, 0.2, 0.7, 1.135, -0.12, 0xf4f4ef),
    box(0.5, 0.3, 0.025, 0, 1.86, 0.4, 0x23262b), box(0.36, 0.035, 0.03, 0, 1.91, 0.4, 0xf2ede0), box(0.28, 0.03, 0.03, 0, 1.83, 0.4, 0xe3a22d),
  ];
  const steel = 0x9aa0a6, frame = 0x3b3f46;
  const shelter = [
    ...[-1.95, -0.65, 0.65, 1.95].map((x) => rod(0.04, 2.45, x, 1.225, -0.56, frame)),
    ...[-1.95, 1.95].map((x) => rod(0.04, 2.45, x, 1.225, 0.5, frame)),
    soft(4.25, 0.11, 1.5, 0.045, 0, 2.52, -0.02, 0xd9dde1), box(4.27, 0.05, 1.52, 0, 2.46, -0.02, 0x1f6fd0),
    ...[1.99, 0.35].map((y) => box(3.9, 0.06, 0.07, 0, y, -0.56, frame)),
    ...[-1.95, 1.95].flatMap((x) => [1.99, 0.35].map((y) => box(0.06, 0.06, 1.06, x, y, -0.03, frame))),
    // slatted bench with a backrest
    ...[-0.42, -0.31, -0.2].map((z) => box(2.3, 0.04, 0.09, -0.3, 0.48, z, 0x9a6a3c)),
    ...[0.68, 0.82].map((y) => box(2.3, 0.09, 0.035, -0.3, y, -0.5, 0x9a6a3c)),
    ...[-1.35, 0.75].flatMap((x) => [box(0.06, 0.46, 0.28, x, 0.23, -0.3, frame), box(0.05, 0.4, 0.04, x, 0.66, -0.53, frame)]),
    // lit poster and route map
    box(0.95, 1.45, 0.08, 1.35, 1.22, -0.52, 0x23262b), box(0.83, 1.31, 0.1, 1.35, 1.22, -0.52, 0xf2e6c8),
    box(0.83, 0.5, 0.11, 1.35, 1.6, -0.52, 0xe8602a), ball(0.2, 1.35, 1.12, -0.49, 0x2f7d4f),
    box(0.5, 0.06, 0.11, 1.35, 0.76, -0.52, 0x2c3440),
    // the stop's flag: a disc with a little bus on it, and a timetable
    rod(0.035, 2.75, 2.35, 1.375, 0.6, steel),
    tint(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16).rotateX(PI / 2).translate(2.35, 2.82, 0.6), 0x1f6fd0),
    ...[-0.032, 0.032].flatMap((dz) => [
      box(0.32, 0.22, 0.01, 2.35, 2.83, 0.6 + dz, 0xf4f4ef), box(0.26, 0.08, 0.014, 2.35, 2.87, 0.6 + dz, 0x2c3440),
      ...[-0.09, 0.09].map((x) => box(0.06, 0.06, 0.014, 2.35 + x, 2.71, 0.6 + dz, 0xf4f4ef)),
    ]),
    box(0.3, 0.42, 0.04, 2.35, 1.5, 0.6, 0xf4f4ef), box(0.3, 0.08, 0.05, 2.35, 1.69, 0.6, 0x1f6fd0),
    ...[0, 1, 2, 3].map((i) => box(0.22, 0.018, 0.05, 2.35, 1.58 - i * 0.06, 0.6, 0x5b6066)),
    // litter bin
    rod(0.2, 0.7, -2.4, 0.4, -0.3, 0x2f5d46), rod(0.22, 0.06, -2.4, 0.78, -0.3, 0x23262b),
  ];
  // the panes are a mesh of their own, so they can be seen through
  const glass = [
    box(3.86, 1.58, 0.02, 0, 1.17, -0.56, 0x9fc4d8),
    ...[-1.95, 1.95].map((x) => box(0.02, 1.58, 1.02, x, 1.17, -0.03, 0x9fc4d8)),
  ];
  const works = [
    // a barrier across the start of the patch: red and white boards on splayed legs, with lamps
    ...[-0.6, 0.6].flatMap((z) => [
      strut(0.025, [2.82, 0, z], [3, 1.05, z], steel), strut(0.025, [3.18, 0, z], [3, 1.05, z], steel),
      ball(0.07, 3, 1.12, z, 0xffa81f),
    ]),
    ...[0.92, 0.55].flatMap((y) => [0, 1, 2, 3, 4, 5].map((i) => box(0.05, 0.19, 0.25, 3, y, -0.625 + i * 0.25, i % 2 ? 0xf2f2ee : 0xd8342a))),
    // the cut in the road: dark earth, ragged broken edges, a pipe and lifted slabs
    box(2.2, 0.02, 1.2, 0, 0.012, 0, 0x2a1d12),
    ...Array.from({ length: 26 }, (_, i) => {
      const long = i < 18, k = long ? Math.floor(i / 2) : (i - 18) >> 1, side = i % 2 ? 1 : -1;
      const x = long ? -1 + k * 0.25 : side * 1.12, z = long ? side * 0.63 : -0.45 + k * 0.3;
      return tint(new THREE.DodecahedronGeometry(0.1 + (i % 3) * 0.025, 0).scale(1.2, 0.45, 1).rotateY(i * 1.7).translate(x, 0.035, z), i % 4 ? 0x4a4c50 : 0x6b5f4c);
    }),
    strut(0.09, [-1.05, 0.04, -0.15], [1.05, 0.04, -0.15], 0x3d6ea8),
    ...[0, 1].map((i) => tint(new THREE.BoxGeometry(0.62, 0.09, 0.46).rotateY(0.3 + i * 0.5).rotateZ(i * 0.18).translate(1.75, 0.07 + i * 0.1, -0.35), 0x55585e)),
    // the spoil heap, lumpy, with a spare shovel stuck in it
    tint(new THREE.ConeGeometry(0.72, 0.5, 11, 2).translate(-1.9, 0.25, -0.1), 0x5a4230),
    ...Array.from({ length: 16 }, (_, i) => {
      const a = i * 2.4, r = 0.2 + (i % 5) * 0.13;
      return ball(0.06 + (i % 3) * 0.025, -1.9 + Math.sin(a) * r, Math.max(0.04, 0.48 - r * 0.68), -0.1 + Math.cos(a) * r, i % 3 ? 0x66503a : 0x8a7a62);
    }),
    strut(0.022, [-1.82, 0.5, -0.1], [-1.6, 1.4, -0.1], 0x9a6a3c), strut(0.02, [-1.69, 1.42, -0.1], [-1.51, 1.38, -0.1], 0x23262b),
    tint(new THREE.BoxGeometry(0.22, 0.3, 0.025).rotateZ(-0.24).translate(-1.86, 0.36, -0.1), 0x6e7178),
  ];
  // the jackhammer, its grips out towards whoever is holding it
  const jack = [
    strut(0.022, [0, 0, 0.03], [0, 0.34, 0.01], 0x5b6066),
    soft(0.17, 0.46, 0.17, 0.05, 0, 0.56, 0.01, 0xe8a81f),
    rod(0.05, 0.2, 0, 0.88, 0.01, 0x3b3f46),
    strut(0.022, [-0.27, 0.99, -0.02], [0.27, 0.99, -0.02], 0x3b3f46),
    ...[-0.24, 0.24].map((x) => strut(0.033, [x - 0.06, 0.99, -0.02], [x + 0.06, 0.99, -0.02], 0x141518)),
    strut(0.018, [0.08, 0.7, 0.08], [0.5, 0.03, 0.3], 0x141518),
  ];
  const cone = [
    soft(0.38, 0.05, 0.38, 0.015, 0, 0.025, 0, 0x1f1f22),
    tint(new THREE.CylinderGeometry(0.032, 0.14, 0.66, 12).translate(0, 0.38, 0), 0xf2621a),
    tint(new THREE.CylinderGeometry(0.072, 0.092, 0.12, 12, 1, true).translate(0, 0.45, 0), 0xf4f4ef),
    tint(new THREE.CylinderGeometry(0.108, 0.12, 0.07, 12, 1, true).translate(0, 0.2, 0), 0xf4f4ef),
  ];
  const tyre = (z) => [
    tint(new THREE.TorusGeometry(0.19, 0.075, 6, 14).rotateY(PI / 2).translate(0, 0.265, z), 0x141518),
    tint(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10).rotateZ(PI / 2).translate(0, 0.265, z), 0xaeb4ba),
    // mudguard over the wheel
    tint(new THREE.TorusGeometry(0.3, 0.04, 4, 8, PI * 0.7).rotateZ(PI * 0.15).rotateY(PI / 2).scale(2.2, 1, 1).translate(0, 0.265, z), 0xd8dade),
  ];
  const scooter = [
    ...tyre(0.68), ...tyre(-0.62),
    soft(0.34, 0.34, 0.74, 0.14, 0, 0.53, -0.42, 0x2f8f9d),
    soft(0.3, 0.07, 0.62, 0.03, 0, 0.33, 0.12, 0x23262b),
    soft(0.27, 0.11, 0.66, 0.05, 0, 0.73, -0.34, 0x0d0e10),
    tint(new RoundedBoxGeometry(0.36, 0.72, 0.12, 2, 0.055).rotateX(-0.24).translate(0, 0.66, 0.5), 0x2f8f9d),
    ...[-0.075, 0.075].map((x) => strut(0.022, [x, 0.265, 0.68], [x * 0.6, 0.98, 0.54], 0xaeb4ba)),
    soft(0.24, 0.16, 0.18, 0.065, 0, 0.99, 0.55, 0x2f8f9d),
    tint(new THREE.SphereGeometry(0.055, 8, 6).translate(0, 0.99, 0.64), 0xfff1d0),
    strut(0.018, [-0.3, 1.04, 0.5], [0.3, 1.04, 0.5], 0x3b3f46),
    ...[-1, 1].flatMap((s) => [
      strut(0.028, [s * 0.22, 1.04, 0.5], [s * 0.34, 1.04, 0.5], 0x0d0e10),
      strut(0.009, [s * 0.17, 1.05, 0.52], [s * 0.3, 1.24, 0.5], 0x3b3f46),
      ball(0.05, s * 0.3, 1.25, 0.5, 0x23262b),
    ]),
    strut(0.045, [0.17, 0.3, -0.3], [0.19, 0.33, -0.85], 0x8b9299),
    soft(0.14, 0.08, 0.05, 0.02, 0, 0.62, -0.8, 0xd8342a), box(0.16, 0.09, 0.015, 0, 0.5, -0.81, 0xf4f4ef),
    box(0.08, 0.05, 0.4, 0, 0.8, -0.72, 0x3b3f46),
    soft(0.55, 0.48, 0.48, 0.06, 0, 1.11, -0.8, 0xe8402a), soft(0.57, 0.09, 0.5, 0.035, 0, 1.38, -0.8, 0x23262b),
    ...[-1, 1].map((s) => box(0.012, 0.16, 0.3, s * 0.278, 1.13, -0.8, 0xf4f4ef)), box(0.3, 0.16, 0.012, 0, 1.13, -1.042, 0xf4f4ef),
  ];
  const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  return { cart: merge(cart), shelter: merge(shelter), glass: merge(glass), works: merge(works), jack: merge(jack), cone: merge(cone), scooter: merge(scooter) };
}

export class StreetLife {
  /**
   * opts: { PITCH, ROAD, HALF, kind(x, z), deck(x, z), dry(x, z), solids }. kind says what
   * stands on the block centred there: 'town', 'park', 'country', null for nothing at all,
   * or undefined while it has not been built yet.
   */
  constructor(group, opts) {
    this.o = opts;
    this.blocks = new Map();
    this.riders = [];
    this.people = [];
    this.stale = false;
    this.rng = mulberry32(41);
    this.geo = pieces();
    this.scooter = this.geo.scooter;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.15 });
    this.material = material;
    const capacity = { cart: 40, shelter: 30, glass: 30, works: 24, jack: 24, cone: 140, shadow: 204 };
    const [blob, shade] = blobShadow();
    const glazing = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.32, depthWrite: false });
    this.meshes = Object.fromEntries(Object.entries(capacity).map(([name, n]) => {
      const flat = name === 'shadow';
      const m = new THREE.InstancedMesh(flat ? blob : this.geo[name], flat ? shade : name === 'glass' ? glazing : material, n);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = name !== 'glass' && !flat;
      m.receiveShadow = !flat;
      group.add(m);
      return [name, m];
    }));
  }

  person(rng, act, props) {
    return {
      act, phase: rng() * 6.28, scale: 0.92 + rng() * 0.14, offset: rng() * 40, dir: rng() < 0.5 ? 1 : -1,
      top: TOPS[Math.floor(rng() * TOPS.length)], pants: PANTS[Math.floor(rng() * PANTS.length)],
      skin: SKIN[Math.floor(rng() * SKIN.length)], hair: HAIR[Math.floor(rng() * HAIR.length)], ...props,
    };
  }

  /** Everyone and everything on the block at grid position i, j. */
  make(i, j, kind) {
    const { PITCH, ROAD, HALF, solids } = this.o;
    const cx = -HALF + PITCH / 2 + i * PITCH, cz = -HALF + PITCH / 2 + j * PITCH;
    const edge = (PITCH - ROAD) / 2;
    const rng = mulberry32((i * 92821) ^ (j * 68917) ^ 1301);
    const block = { x: cx, z: cz, people: [], props: [], solids: [] };
    if (!kind) return block;
    // numbered along the block, so that people standing together never look alike
    const number = ((i * 7 + j * 13) % 60 + 60) % 60;
    const add = (act, props) => {
      const v = number + block.people.length;
      block.people.push(this.person(rng, act, {
        variant: v, top: TOPS[(v * 4) % TOPS.length], pants: PANTS[(v * 2) % PANTS.length],
        skin: SKIN[(v * 3 + 1) % SKIN.length], hair: HAIR[(v * 3) % HAIR.length],
        bag: (act === 'queue' || act === 'buy') && v % 3 === 1 ? APRONS[v % APRONS.length] : undefined, ...props,
      }));
    };
    const outside = Math.abs(cx) > HALF || Math.abs(cz) > HALF;
    // the designed city already has its own strollers
    if (outside) {
      const lap = (act, half, speed, extra) => add(act, { cx, cz, half, speed, s: rng() * half * 8, ...extra });
      const walkers = kind === 'country' ? (rng() < 0.3 ? 1 : 0) : 4 + Math.floor(rng() * 4);
      for (let k = 0; k < walkers; k++) lap('walk', edge - 1.8 - rng() * 1.2, 1.1 + rng() * 0.6);
      if (rng() < 0.3) lap('jog', edge - 7 - rng() * 2, 2.8 + rng() * 1.2);
      if (kind !== 'country' && rng() < 0.25) lap('dog', edge - 3, 1 + rng() * 0.4, { coat: PANTS[3] });
    }
    if (kind === 'country') return block;

    // each job takes a stretch of one side that the lamps, benches and parked cars leave free
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const first = Math.floor(rng() * 4);
    const frame = (k) => {
      const [nx, nz] = sides[(first + k) % 4];
      const face = Math.atan2(nx, nz);
      // t = along the kerb, o = out from the kerb (negative = on the pavement)
      const at = (t, o) => ({ x: cx + nx * (edge + o) - nz * t, z: cz + nz * (edge + o) + nx * t });
      return { face, along: Math.atan2(-nz, nx), at };
    };
    const prop = (name, p, yaw) => block.props.push({ name, x: p.x, z: p.z, yaw });
    const solid = (p, yaw, hw, hl, h) => block.solids.push(solids.block(p.x, p.z, yaw, hw, hl, h));

    if (rng() < 0.3) { // a vendor and whoever has stopped to buy
      const { face, at } = frame(0);
      const cart = at(-31, -1);
      prop('cart', cart, face);
      solid(cart, face, 0.9, 0.42, 1.1);
      const apron = APRONS[Math.floor(rng() * APRONS.length)];
      add('vendor', { ...at(-31, -0.25), yaw: face + PI, apron, cap: apron });
      const buyers = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < buyers; k++) add('buy', { ...at(-31.5 + k * 0.7, -1.95 - (k % 2) * 0.3), yaw: face + (rng() - 0.5) * 0.4 });
    }
    if (kind === 'park') return block;
    if (rng() < 0.13) { // a road crew in the parking lane
      const { face, along, at } = frame(1);
      const patch = at(33, 1.7);
      prop('works', patch, face);
      solid(at(30, 1.7), face, 0.08, 0.7, 1);
      solid(at(34.9, 1.6), face, 0.6, 0.6, 0.55);
      for (const t of [29.6, 31.4, 33.2, 35, 36.6]) prop('cone', at(t, 3.1), 0);
      prop('cone', at(36.8, 1.4), 0);
      const hat = () => HARDHATS[Math.floor(rng() * HARDHATS.length)];
      const vest = () => HIVIS[Math.floor(rng() * HIVIS.length)];
      add('dig', { ...at(32.2, 0.75), yaw: face, top: vest(), hat: hat(), vest: true });
      const driller = at(32.3, 2.7); // on the road beside the trench, clear of the pipe
      add('drill', { ...driller, yaw: along, top: vest(), hat: hat(), vest: true });
      prop('jack', { x: driller.x + Math.sin(along) * 0.5, z: driller.z + Math.cos(along) * 0.5 }, along);
      if (rng() < 0.7) add('chat', { ...at(31, 0.5), yaw: along, top: vest(), hat: hat(), vest: true, turnTaking: 0, group: 2 });
    }
    if (rng() < 0.22) { // a bus stop and its queue
      const { face, along, at } = frame(2);
      const stop = at(27, -0.85);
      prop('shelter', stop, face);
      prop('glass', stop, face);
      solid(at(27, -1.41), face, 1.95, 0.08, 2.4);
      const waiting = 2 + Math.floor(rng() * 4);
      // an arm's length and more apart, and not in a ruled line
      for (let k = 0; k < waiting; k++) add('queue', { ...at(28.5 - k * 1.2, -0.65 + (rng() - 0.5) * 0.26), yaw: along + (rng() - 0.5) * 0.3 });
    }
    return block;
  }

  drop(block) {
    for (const s of block.solids) this.o.solids.remove(s);
  }

  /** Puts a delivery rider on a road near the player, out past `from` metres. */
  place(R, focus, from) {
    const { PITCH, HALF, ROAD } = this.o, rng = this.rng;
    for (let tries = 0; tries < 12; tries++) {
      const axis = rng() < 0.5 ? 'x' : 'z', dir = rng() < 0.5 ? 1 : -1;
      const across = axis === 'x' ? focus.z : focus.x, ahead = axis === 'x' ? focus.x : focus.z;
      const road = -HALF + (Math.round((across + HALF) / PITCH) + Math.floor(rng() * 3) - 1) * PITCH;
      const line = road + dir * RIDER_LANE * (axis === 'x' ? 1 : -1);
      const s = ahead + (rng() < 0.5 ? -1 : 1) * (from + rng() * (RIDE_REACH - 20 - from));
      // a road exists only where a built block stands beside it
      const bx = axis === 'x' ? s : road + ROAD, bz = axis === 'x' ? road + ROAD : s;
      const snap = (v) => -HALF + (Math.floor((v + HALF) / PITCH) + 0.5) * PITCH;
      const kind = this.o.kind(snap(bx), snap(bz));
      if (kind !== 'town' && kind !== 'park') continue;
      Object.assign(R, { axis, dir, line, s, x: axis === 'x' ? s : line, z: axis === 'x' ? line : s, down: null, idle: false });
      return;
    }
    R.idle = true;
  }

  update(focus) {
    if (!focus) return;
    const { PITCH, HALF } = this.o;
    const at = (v) => Math.floor((v + HALF) / PITCH);
    const centre = (i) => -HALF + (i + 0.5) * PITCH;
    for (const [key, block] of this.blocks) {
      if (Math.hypot(block.x - focus.x, block.z - focus.z) < DROP) continue;
      this.drop(block);
      this.blocks.delete(key);
      this.stale = true;
    }
    const n = Math.ceil(REACH / PITCH), missing = [];
    for (let i = at(focus.x) - n; i <= at(focus.x) + n; i++) {
      for (let j = at(focus.z) - n; j <= at(focus.z) + n; j++) {
        const d = Math.hypot(centre(i) - focus.x, centre(j) - focus.z);
        if (d < REACH && !this.blocks.has(`${i},${j}`)) missing.push([d, i, j]);
      }
    }
    missing.sort((a, b) => a[0] - b[0]);
    // the first time round, or after a jump across town, fill the streets at once
    let budget = this.blocks.size ? PER_FRAME : Infinity;
    for (const [, i, j] of missing) {
      if (budget <= 0) break;
      const kind = this.o.kind(centre(i), centre(j));
      if (kind === undefined) continue;
      this.blocks.set(`${i},${j}`, this.make(i, j, kind));
      this.stale = true;
      budget--;
    }

    while (this.riders.length < RIDERS) {
      const R = this.person(this.rng, 'ride', {
        top: JACKETS[Math.floor(this.rng() * JACKETS.length)], hat: JACKETS[Math.floor(this.rng() * JACKETS.length)],
        speed: 6 + this.rng() * 3.5,
      });
      this.place(R, focus, 20);
      this.riders.push(R);
      this.stale = true;
    }
    for (const R of this.riders) {
      const wet = !R.idle && !this.o.dry(R.x, R.z);
      if (!R.idle && !wet && Math.hypot(R.x - focus.x, R.z - focus.z) < RIDE_REACH) continue;
      const was = R.idle;
      this.place(R, focus, 120);
      if (R.idle !== was) this.stale = true;
    }

    if (this.stale) this.refresh();
  }

  refresh() {
    this.stale = false;
    this.people.length = 0;
    const counts = Object.fromEntries(Object.keys(this.meshes).map((k) => [k, 0]));
    for (const block of this.blocks.values()) {
      this.people.push(...block.people);
      for (const p of block.props) {
        const mesh = this.meshes[p.name];
        if (counts[p.name] >= mesh.instanceMatrix.count) continue;
        _q.setFromAxisAngle(UP, p.yaw);
        mesh.setMatrixAt(counts[p.name]++, _m.compose(_p.set(p.x, 0, p.z), _q, _one));
        const size = FOOTPRINT[p.name];
        if (size && counts.shadow < this.meshes.shadow.instanceMatrix.count) {
          this.meshes.shadow.setMatrixAt(counts.shadow++, _m.compose(_p.set(p.x, 0.045, p.z), _q, _size.set(size[0], 1, size[1])));
        }
      }
    }
    for (const R of this.riders) if (!R.idle) this.people.push(R);
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = counts[name];
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setVisible(on) {
    for (const m of Object.values(this.meshes)) m.visible = on;
  }
}
