import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Tiled } from './tiles.js';

// Cars (saloon, SUV, van and pickup) and boats (river launch and barge; yacht, ferry and
// container ship at sea), modelled in code. Both face +Z.

const PI = Math.PI;
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const round = (w, h, d, r, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z);

/** Extrudes a side silhouette (z forward, y up) across a vehicle's width with rounded edges. */
function profile(points, width, bevel) {
  const shape = new THREE.Shape();
  points.forEach(([z, y, cz, cy], i) => {
    if (i === 0) shape.moveTo(z, y);
    else if (cz !== undefined) shape.quadraticCurveTo(cz, cy, z, y);
    else shape.lineTo(z, y);
  });
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 3 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g.rotateY(-PI / 2); // shape x becomes +z (forward)
}

// ------------------------------------------------------------------
// Cars
// ------------------------------------------------------------------
const CARS = {
  saloon: {
    wheels: [-1.45, 1.45],
    body: [[-2.3, 0.42], [2.25, 0.42], [2.34, 0.74, 2.38, 0.45], [1.9, 0.98, 2.32, 0.94], [0.95, 1.08, 1.5, 1.05], [-1.55, 1.14], [-2.28, 1.02, -2.2, 1.16], [-2.3, 0.42]],
    glass: [[-1.55, 1.1], [1.02, 1.06], [0.2, 1.62, 0.58, 1.48], [-0.98, 1.64, -0.4, 1.74], [-1.55, 1.1, -1.35, 1.48]],
    roof: [[-0.98, 1.59], [0.2, 1.59], [0.27, 1.65, 0.3, 1.59], [-0.98, 1.65, -0.4, 1.76]],
    pillars: [-0.35],
  },
  suv: {
    wheels: [-1.4, 1.45],
    body: [[-2.25, 0.5], [2.2, 0.5], [2.32, 0.85, 2.36, 0.52], [1.9, 1.12, 2.3, 1.08], [1.05, 1.22, 1.5, 1.18], [-2.1, 1.26], [-2.3, 1.05, -2.3, 1.26], [-2.25, 0.5]],
    glass: [[-2.12, 1.22], [1.1, 1.2], [0.35, 1.9, 0.68, 1.75], [-1.85, 1.92, -0.7, 2], [-2.12, 1.22, -2.1, 1.75]],
    roof: [[-1.86, 1.87], [0.34, 1.86], [0.4, 1.93, 0.45, 1.87], [-1.86, 1.95, -0.7, 2.04]],
    pillars: [-0.35, -1.35],
    rack: 2.02,
  },
  van: {
    wheels: [-1.55, 1.6],
    body: [[-2.4, 0.5], [2.35, 0.5], [2.45, 0.85, 2.48, 0.52], [2.0, 1.2, 2.42, 1.14], [1.55, 1.28], [-2.4, 1.28], [-2.4, 0.5]],
    glass: [[0.2, 1.26], [1.6, 1.26], [1.05, 2.1, 1.25, 1.95], [0.2, 2.12], [0.2, 1.26]],
    roof: [[-2.4, 1.26], [0.2, 1.26], [0.2, 2.08], [1.0, 2.08], [1.06, 2.16, 1.12, 2.1], [-2.4, 2.24, -0.7, 2.28], [-2.4, 1.26]],
    pillars: [],
  },
  pickup: {
    wheels: [-1.55, 1.55],
    body: [[-2.45, 0.52], [2.3, 0.52], [2.42, 0.9, 2.46, 0.54], [2.0, 1.16, 2.4, 1.12], [1.15, 1.24], [-0.55, 1.24], [-0.6, 0.95], [-2.45, 0.95], [-2.45, 0.52]],
    glass: [[-0.5, 1.22], [1.2, 1.2], [0.5, 1.88, 0.8, 1.74], [-0.45, 1.9], [-0.5, 1.22]],
    roof: [[-0.55, 1.85], [0.5, 1.84], [0.56, 1.91, 0.62, 1.85], [-0.55, 1.95, 0.0, 2]],
    pillars: [0.2],
    bed: true,
  },
};

function carParts(def) {
  const body = [profile(def.body, 2.02, 0.22), profile(def.roof, 1.6, 0.08)];
  const trim = [], rims = [];
  for (const z of def.pillars) {
    const top = Math.max(...def.roof.map((p) => p[1])) - 0.05;
    body.push(box(1.72, top - 1.1, 0.09, 0, (top + 1.1) / 2, z));
  }
  if (def.bed) {
    for (const s of [-1, 1]) body.push(round(0.14, 0.34, 1.85, 0.05, s * 0.93, 1.1, -1.5));
    body.push(round(2, 0.34, 0.14, 0.05, 0, 1.1, -2.38));
    trim.push(box(1.7, 0.04, 1.75, 0, 0.98, -1.5));
  }
  if (def.rack) for (const s of [-0.62, 0.62]) trim.push(box(0.06, 0.06, 1.9, s, def.rack + 0.05, -0.7));
  for (const side of [-1, 1]) {
    for (const z of def.wheels) {
      // tyre, wheel arch, then an alloy: ring, five spokes and hub
      trim.push(new THREE.CylinderGeometry(0.44, 0.44, 0.32, 12).rotateZ(PI / 2).translate(side * 0.9, 0.44, z));
      trim.push(new THREE.TorusGeometry(0.5, 0.07, 3, 8, PI).rotateY(PI / 2).translate(side * 1.0, 0.45, z));
      rims.push(new THREE.TorusGeometry(0.25, 0.035, 3, 10).rotateY(PI / 2).translate(side * 1.07, 0.44, z));
      rims.push(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 6).rotateZ(PI / 2).translate(side * 1.08, 0.44, z));
      for (let k = 0; k < 5; k++) rims.push(box(0.04, 0.25, 0.07, 0, 0.125, 0).rotateX((k * PI * 2) / 5).translate(side * 1.06, 0.44, z));
    }
    trim.push(box(0.2, 0.14, 0.16, side * 1.1, 1.24, 0.9), box(0.14, 0.05, 0.06, side * 1.02, 1.2, 0.9)); // mirrors
    trim.push(box(0.02, 0.62, 0.025, side * 1.015, 0.84, 0.45), box(0.02, 0.62, 0.025, side * 1.015, 0.84, -0.6)); // door seams
    rims.push(box(0.03, 0.05, 0.2, side * 1.02, 0.98, 0.15), box(0.03, 0.05, 0.2, side * 1.02, 0.98, -0.9)); // handles
  }
  const front = Math.max(...def.body.map((p) => p[0])), back = Math.min(...def.body.map((p) => p[0]));
  trim.push(round(2.06, 0.24, 0.22, 0.08, 0, 0.55, front - 0.04), round(2.06, 0.24, 0.22, 0.08, 0, 0.57, back + 0.04));
  trim.push(box(0.8, 0.18, 0.05, 0, 0.8, front - 0.01)); // grille
  rims.push(box(0.56, 0.13, 0.03, 0, 0.56, front + 0.08), box(0.56, 0.13, 0.03, 0, 0.62, back - 0.08)); // plates
  return {
    body: merge(body),
    glass: profile(def.glass, 1.7, 0.1),
    trim: merge(trim),
    rims: merge(rims),
    head: merge([-0.68, 0.68].map((x) => box(0.44, 0.15, 0.08, x, 0.84, front - 0.03))),
    tail: merge([-0.76, 0.76].map((x) => box(0.34, 0.2, 0.08, x, 0.94, back + 0.02))),
  };
}

let cars;
/** { types: [geometry sets], materials, colors }. Built once. */
export function carKit() {
  return (cars ??= {
    types: Object.values(CARS).map(carParts),
    materials: {
      body: new THREE.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x0c1218, roughness: 0.04, metalness: 0.9 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.75 }),
      rims: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.25, metalness: 0.95 }),
      head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 1.6 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a12, emissiveIntensity: 1.3 }),
    },
    colors: [0xe9ebee, 0x14161a, 0x8d9299, 0x8a1620, 0x17386b, 0xc4a14a, 0x33503c, 0x5a5f66].map((c) => new THREE.Color(c)),
  });
}

/** Cars standing at the kerb: items [{x, z, yaw}]. Returns something with update(focus). */
export function parkedCars(group, items) {
  const kit = carKit(), tiled = [], q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  kit.types.forEach((type, t) => {
    const placed = items.map((c, i) => ({ c, i })).filter(({ i }) => i % kit.types.length === t).map(({ c, i }) => ({
      x: c.x, z: c.z, color: kit.colors[(i * 5) % kit.colors.length],
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), q.setFromAxisAngle(up, c.yaw), one),
    }));
    if (!placed.length) return;
    for (const [name, geometry] of Object.entries(type)) {
      const list = name === 'body' ? placed : placed.map(({ x, z, matrix }) => ({ x, z, matrix }));
      tiled.push(new Tiled(group, list, [{ geometry, material: kit.materials[name], to: 220, shadow: name === 'body' }], 416));
    }
  });
  return { update: (focus) => { for (const t of tiled) t.update(focus); } };
}

// ------------------------------------------------------------------
// Boats
// ------------------------------------------------------------------
/** A hull lofted through cross-sections [z, half width at deck, deck height]. */
function hull(sections, keel = 0.55) {
  const points = sections.map(([z, w, h]) => [[-w, h, z], [-w * keel, -0.5, z], [w * keel, -0.5, z], [w, h, z]]);
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    for (let k = 0; k < 4; k++) quad(a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]);
  }
  for (const end of [points[0], points[points.length - 1]]) quad(...end);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

const tint = (g, hex) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};
const WHITE = 0xeceae4, GLASS = 0x14232f, DECK = 0x9a7650, STEEL = 0x8b9299, DARK = 0x23262b, RED = 0xa4332a;

/** Guard rail round the deck between two ends. */
function rail(w, y, z0, z1) {
  const parts = [];
  for (const s of [-1, 1]) {
    parts.push(box(0.07, 0.07, z1 - z0, s * w, y + 0.7, (z0 + z1) / 2));
    for (let z = z0; z <= z1; z += 2) parts.push(box(0.07, 0.7, 0.07, s * w, y + 0.35, z));
  }
  parts.push(box(w * 2, 0.07, 0.07, 0, y + 0.7, z0));
  return parts.map((p) => tint(p, STEEL));
}

/** A white deckhouse with a band of windows and an overhanging roof. */
const house = (w, h, d, y, z) => [
  tint(round(w, h, d, 0.25, 0, y + h / 2, z), WHITE),
  tint(box(w + 0.04, h * 0.34, d * 0.86, 0, y + h * 0.62, z), GLASS),
  tint(box(w * 0.86, h * 0.34, d + 0.04, 0, y + h * 0.62, z), GLASS),
  tint(box(w + 0.25, 0.14, d + 0.35, 0, y + h + 0.05, z), STEEL),
];

/** River craft stay under 4.2 high and 3.4 wide so they pass beneath the bridges. */
export function boatTypes() {
  const launch = {
    hull: hull([[-8, 2.5, 1.2], [-3, 2.9, 1.15], [3, 2.7, 1.2], [6.5, 1.6, 1.4], [8.8, 0.08, 1.6]]),
    fittings: [
      tint(box(4.4, 0.08, 9.5, 0, 1.23, -2.8), DECK), ...house(3.6, 1.5, 6, 1.25, -1.5), ...rail(2.45, 1.2, -8, -4),
      tint(box(0.09, 1.2, 0.09, 0, 3.4, -0.5), STEEL), tint(box(0.5, 0.3, 0.04, 0, 3.8, -0.75), RED),
      tint(box(0.12, 0.5, 1.4, 0, 1.6, 6), STEEL),
    ],
  };
  const barge = {
    hull: hull([[-9, 3, 1.1], [-7, 3.2, 1.1], [6, 3.2, 1.1], [8.2, 2.4, 1.15], [9, 1.4, 1.2]], 0.8),
    fittings: [
      ...[0, 1, 2, 3].flatMap((i) => [-1.3, 1.3].map((x, k) => tint(round(2.3, 1.2 + ((i + k) % 2) * 0.5, 2.6, 0.1, x, 1.75 + ((i + k) % 2) * 0.25, -2 + i * 2.8),
        [0x2f6d8a, 0xb4642f, 0x4c7a4a, RED][(i + k * 2) % 4]))),
      ...house(3, 1.8, 2.6, 1.15, -6.4), ...rail(3, 1.1, -9, -8),
      tint(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 8).translate(0.9, 3.4, -7), DARK),
    ],
  };
  const yacht = {
    hull: hull([[-8.5, 2.6, 1.3], [-2, 3.1, 1.35], [3, 2.6, 1.6], [7, 1.2, 1.9], [9.4, 0.05, 2.2]], 0.45),
    fittings: [
      tint(box(4.6, 0.08, 9, 0, 1.38, -3.4), DECK),
      tint(profile([[-3.6, 1.4], [4.2, 1.6], [1.4, 3.0, 2.8, 2.7], [-3.0, 3.05], [-3.6, 1.4]], 4, 0.3), WHITE),
      tint(box(4.04, 0.5, 4.6, 0, 2.4, -0.4), GLASS),
      tint(profile([[-2.6, 3.0], [0.8, 3.0], [-0.6, 4.1, 0.2, 3.9], [-2.2, 4.1], [-2.6, 3.0]], 2.8, 0.2), WHITE),
      tint(box(2.85, 0.35, 1.7, 0, 3.55, -1.1), GLASS),
      tint(box(0.08, 1.4, 0.08, 0, 4.8, -2), STEEL), ...rail(2.5, 1.35, -8.5, -4.5), ...rail(1.3, 1.85, 5, 7),
    ],
  };
  const ferry = {
    hull: hull([[-9, 3, 1.6], [-6, 3.4, 1.6], [5, 3.4, 1.6], [7.8, 2.2, 1.8], [9.2, 0.4, 2]], 0.7),
    fittings: [
      ...house(6.2, 2.2, 13, 1.65, -1), ...house(5.2, 1.9, 10, 3.95, -1.6), ...house(3.6, 1.5, 3, 5.95, 2),
      tint(box(6.9, 0.35, 16, 0, 1.1, -0.5), RED),
      ...[-3.6, -1].flatMap((z) => [tint(new THREE.CylinderGeometry(0.7, 0.85, 2.2, 12).translate(0, 7, z), RED), tint(new THREE.CylinderGeometry(0.72, 0.72, 0.4, 12).translate(0, 8.2, z), DARK)]),
      ...rail(3.3, 1.6, -9, -7.8), ...rail(2.9, 5.95, -6.4, -1),
      tint(box(0.1, 2, 0.1, 0, 8.4, 2), STEEL),
    ],
  };
  const stacks = [];
  for (let i = 0; i < 4; i++) for (const x of [-2.2, 0, 2.2]) {
    const n = 1 + ((i * 3 + Math.round(x) + 5) % 3);
    for (let k = 0; k < n; k++) {
      stacks.push(tint(box(2.05, 1.2, 2.9, x, 2.2 + k * 1.24, -2.6 + i * 3.05), [0x2f6d8a, RED, 0xc98d2a, 0x4c7a4a, 0x6b7077][(i * 2 + k + Math.round(x) + 7) % 5]));
    }
  }
  const cargo = {
    hull: hull([[-9, 3.1, 1.6], [-7, 3.4, 1.55], [6, 3.4, 1.55], [8.3, 2.3, 2], [9.4, 0.5, 2.4]], 0.75),
    fittings: [
      ...stacks, ...house(5, 2.4, 2.8, 1.6, -6.6), ...house(6.4, 1.2, 2, 4.05, -6.3),
      tint(new THREE.CylinderGeometry(0.55, 0.7, 2, 10).translate(0, 6.3, -7.6), DARK),
      tint(box(6.9, 0.4, 16.5, 0, 0.05, -0.8), RED),
      tint(box(0.12, 2.4, 0.12, 0, 3.6, 8), STEEL),
    ],
  };
  const done = (b) => ({ hull: b.hull, fittings: merge(b.fittings) });
  return { river: [done(launch), done(barge)], sea: [done(yacht), done(ferry), done(cargo)] };
}
