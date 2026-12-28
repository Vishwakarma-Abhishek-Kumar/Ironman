import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wareInHand } from '../world/wares.js';

// What each place sells, what it does, and what it looks like in the hand.
// An entry is [name, shape, colour, effect, use]; an effect is { hp, energy, perk }, and `use` is only
// there when it is not used as others of its shape are (USE).

export const PERK_TIME = 60;
export const PERKS = {
  swift: { name: 'SWIFT', text: 'faster flight' },
  thrift: { name: 'THRIFT', text: 'less energy drain' },
  guard: { name: 'GUARD', text: 'less damage' },
};

export function describe({ hp, energy, perk }) {
  const out = [];
  if (hp) out.push(`+${hp} ARMOR`);
  if (energy) out.push(`+${energy} ENERGY`);
  if (perk) out.push(`${PERKS[perk].text.toUpperCase()} ${PERK_TIME} S`);
  return out.join(' · ');
}

/** Shops, by the trade number facade.js letters their signs with. */
export const SHOPS = [
  { hello: 'Namaste! The jalebi is still hot.', goods: [ // sweets and bakery
    ['Jalebi', 'jalebi', 0xb8610c, { hp: 25 }], ['Gulab jamun', 'gulab', 0x5a2410, { hp: 40 }], ['Badam milk', 'badam', 0xa8925c, { energy: 35 }]] },
  { hello: 'Looking for anything in particular?', goods: [ // books and stationery
    ['Atlas of India', 'book', 0x1f4a68, { perk: 'thrift' }], ['Armor manual', 'book', 0x6a1f1f, { perk: 'guard' }], ['Cricket bat grip', 'grip', 0x2a5a8a, { perk: 'swift' }]] },
  { hello: 'Come, come. What can I get you?', goods: [ // kirana and provisions
    ['Peanut chikki', 'chikki', 0x7a3c0c, { hp: 35 }], ['Nimbu soda', 'bottle', 0x8f9a3c, { energy: 45 }], ['Shimla apple', 'apple', 0xb8202c, { hp: 15, energy: 10 }]] },
  { hello: 'Let us see what suits you. Again.', goods: [ // sarees and tailors
    ['Silk dupatta', 'cloth', 0xa82a62, { perk: 'swift' }], ['Quilted lining', 'cloth', 0x2f4f74, { perk: 'guard' }], ['Cotton saree', 'cloth', 0xa8640e, { perk: 'thrift' }]] },
  { hello: 'Rough day out there?', goods: [ // medical store
    ['Pain balm', 'tin', 0x2a7a4a, { hp: 55 }], ['ORS drink', 'bottle', 0xc0660e, { energy: 40 }], ['Turmeric soap', 'box', 0xa87a10, { hp: 25 }]] },
  { hello: 'Namaste! Take a seat... or just stand there, shining.', goods: [ // saloon
    ['Coconut hair oil', 'oil', 0x2a5a9a, { perk: 'swift' }], ['Visor cleaner', 'oil', 0x2a8a7a, { perk: 'thrift' }, 'wipe'], ['Hot towel', 'cloth', 0xb8b2a4, { hp: 20 }, 'wipe']] },
  { hello: 'Fresh off the tawa! What will it be?', goods: [ // tiffin and dosa
    ['Masala dosa', 'dosa', 0xa8702a, { hp: 45 }], ['Idli and sambar', 'idli', 0xb5b09c, { hp: 15, energy: 30 }], ['Filter coffee', 'coffee', 0x8a5a30, { energy: 40 }]] },
  { hello: 'Namaste! Something bright for you?', goods: [ // flowers
    ['Red rose', 'flower', 0xb4182c, { perk: 'guard' }], ['Marigold garland', 'garland', 0xb8640a, { perk: 'thrift' }], ['Jasmine string', 'garland', 0xb8b4a2, { perk: 'swift' }]] },
];

export const STREET = {
  stall: { name: 'the fruit stall', hello: 'Namaste! Picked this morning.' }, // what it sells: stallGoods()
  kiosk: { name: 'the paan shop', hello: 'Sweet paan? Fresh juice?', goods: [
    ['Fresh juice', 'juice', 0xb8560a, { energy: 35 }], ['Newspaper', 'paper', 0xc2bdae, { perk: 'thrift' }], ['Biscuits', 'biscuits', 0xa2702f, { hp: 20 }],
    ['Sweet paan', 'paan', 0x2f5c1a, { perk: 'swift' }]] },
  cart: { name: 'the chai stall', hello: 'Namaste! Hot chai, hot samosas.', goods: [
    ['Vada pav', 'vadapav', 0x9a6a34, { hp: 30 }], ['Masala chai', 'chai', 0x94541f, { energy: 30 }], ['Samosa', 'samosa', 0xa1743a, { hp: 20 }]] },
};

// the one crate that differs from stall to stall
const EXTRA = {
  bananas: ['Bananas', 'bananas', 0xb98408, { hp: 5, energy: 20 }],
  pomegranate: ['Pomegranate', 'pomegranate', 0x861616, { hp: 10, energy: 20 }],
  melon: ['Watermelon', 'melon', 0x2c5c1c, { hp: 25, energy: 10 }],
};

/** A fruit stall sells what lies on it: the fruit first, then what is on the shelf and the boxes beside it. */
export function stallGoods(extra) {
  return [
    ['Mango', 'mango', 0xb5740c, { hp: 15, energy: 10 }],
    ['Guava', 'guava', 0x86963a, { hp: 20 }],
    ['Orange', 'orange', 0xb85e08, { hp: 10, energy: 15 }],
    EXTRA[extra],
    ['Coconut water', 'coconut', 0x5f7a28, { energy: 30 }],
    ['Mango pickle', 'pickle', 0x8a3a08, { energy: 25 }],
    ['Salted cucumber', 'cucumber', 0x3c5c22, { hp: 30 }],
  ].filter(Boolean);
}

/** How a thing is used. */
export const USE = { bottle: 'drink', badam: 'drink', coffee: 'drink', chai: 'drink', juice: 'drink', coconut: 'drink',
  jalebi: 'eat', gulab: 'eat', chikki: 'eat', dosa: 'eat', idli: 'eat', vadapav: 'eat', samosa: 'eat', paan: 'eat', biscuits: 'eat',
  apple: 'eat', mango: 'eat', guava: 'eat', orange: 'eat', bananas: 'eat', pomegranate: 'eat', melon: 'eat', cucumber: 'eat', pickle: 'eat',
  book: 'read', paper: 'read', garland: 'wear', cloth: 'wear', flower: 'wear', grip: 'fit', oil: 'head', tin: 'rub', box: 'rub' };

/** A string of flowers hung in a loop, longer than it is wide, its knot at the top. */
function garland(leaves) {
  const list = [];
  for (let k = 0; k < 18; k++) {
    const a = ((k + 0.5) / 18) * Math.PI * 2, x = Math.sin(a) * 0.075, y = Math.cos(a) * 0.13 - 0.02;
    if (leaves) { if (k % 6 === 2) list.push(new THREE.OctahedronGeometry(0.02, 0).scale(1.5, 0.5, 0.8).rotateZ(-a).translate(x * 1.16, y * 1.12, 0)); }
    else list.push(new THREE.IcosahedronGeometry(0.0225, 0).rotateY(k * 1.7).rotateX(k).scale(1, 1, 0.9).translate(x, y, k % 2 ? 0.005 : -0.005));
  }
  return mergeGeometries(list);
}

// the things out of the shops that are not made in wares.js: pieces, each in its own colour or, at 0, the entry's
const parts = {
  bottle: [ // a glass soda bottle, waisted below the shoulder, with a paper label
    [() => new THREE.LatheGeometry([[0, -0.085], [0.034, -0.085], [0.036, -0.075], [0.036, 0.02], [0.03, 0.045], [0.0145, 0.07], [0.0135, 0.098], [0.017, 0.1], [0.017, 0.108], [0, 0.108]].map(([x, y]) => new THREE.Vector2(x, y)), 14), 0],
    [() => new THREE.CylinderGeometry(0.0368, 0.0368, 0.045, 14, 1, true).translate(0, -0.025, 0), 0xb5ae9a],
    [() => new THREE.CylinderGeometry(0.0185, 0.0185, 0.012, 12).translate(0, 0.108, 0), 0x8a2a1e],
  ],
  oil: [ // a flat-shouldered plastic bottle with a screw cap
    [() => new THREE.LatheGeometry([[0, -0.085], [0.03, -0.085], [0.034, -0.078], [0.034, 0.035], [0.028, 0.052], [0.012, 0.058], [0.012, 0.066]].map(([x, y]) => new THREE.Vector2(x, y)), 14).scale(1.15, 1, 0.72), 0],
    [() => new THREE.CylinderGeometry(0.0345, 0.0345, 0.055, 14, 1, true).scale(1.15, 1, 0.72).translate(0, -0.02, 0), 0xb5ae9a],
    [() => new THREE.CylinderGeometry(0.0145, 0.0155, 0.026, 12).translate(0, 0.074, 0), 0x2f3538],
  ],
  book: [
    [() => new THREE.BoxGeometry(0.17, 0.22, 0.035), 0], [() => new THREE.BoxGeometry(0.155, 0.205, 0.028).translate(0.012, 0, 0), 0xb8b2a0],
    [() => new THREE.BoxGeometry(0.11, 0.03, 0.037).translate(0.005, 0.06, 0), 0xb8902e], [() => new THREE.BoxGeometry(0.08, 0.012, 0.037).translate(0.005, 0.025, 0), 0xb8902e],
  ],
  grip: [ // a ribbed rubber sleeve for a bat's handle
    [() => new THREE.CylinderGeometry(0.017, 0.019, 0.24, 12, 1, true), 0], [() => new THREE.CylinderGeometry(0.0145, 0.0165, 0.24, 12).translate(0, 0.0005, 0), 0x1a1c1e],
    [() => mergeGeometries(Array.from({ length: 11 }, (_, k) => new THREE.TorusGeometry(0.0185, 0.0028, 4, 12).rotateX(Math.PI / 2 + 0.16).translate(0, -0.1 + k * 0.02, 0))), 0],
  ],
  box: [[() => new THREE.BoxGeometry(0.105, 0.065, 0.04), 0], [() => new THREE.BoxGeometry(0.107, 0.024, 0.042), 0x8a2a1e], [() => new THREE.BoxGeometry(0.05, 0.012, 0.044), 0xb5ae9a]],
  tin: [
    [() => new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18), 0], [() => new THREE.CylinderGeometry(0.052, 0.052, 0.014, 18).translate(0, 0.02, 0), 0],
    [() => new THREE.CylinderGeometry(0.036, 0.036, 0.002, 18).translate(0, 0.028, 0), 0xb8902e],
  ],
  cloth: [ // folded flat, its border and one gold thread showing at the fold
    [() => mergeGeometries([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.17 - k * 0.003, 0.0125, 0.125 - k * 0.004).translate(0, k * 0.0145 - 0.02, k * 0.001))), 0],
    [() => mergeGeometries([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.026, 0.0129, 0.1254 - k * 0.004).translate(0.058, k * 0.0145 - 0.02, k * 0.001))), 0x6a1a2c],
    [() => mergeGeometries([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.005, 0.0131, 0.1258 - k * 0.004).translate(0.039, k * 0.0145 - 0.02, k * 0.001))), 0xb8902e],
  ],
  garland: [[() => garland(false), 0], [() => garland(true), 0x3c6a24]],
  flower: [
    [() => new THREE.CylinderGeometry(0.005, 0.006, 0.24, 6).translate(0, 0.02, 0), 0x2f6b34],
    [() => new THREE.OctahedronGeometry(0.028, 0).scale(1.5, 0.25, 0.8).rotateZ(0.5).translate(0.035, 0.05, 0), 0x3c6a24],
    // petals round a bud: three rings, each a little wider open
    [() => mergeGeometries([[0.014, 0.05, 0.175], [0.026, 0.044, 0.168], [0.036, 0.034, 0.158]].map(([r, h, y], k) => new THREE.CylinderGeometry(r, r * 0.45, h, 7 + k, 1, true).rotateY(k).translate(0, y, 0))
      .concat(new THREE.SphereGeometry(0.02, 8, 6).translate(0, 0.17, 0))), 0],
  ],
};
const geometries = {}, materials = new Map();

// Where a string of flowers and a length of cloth lie on the chest, in the torso's own space: points of a
// closed loop. The big suit has a body of its own; all the others share one.
const LOOPS = {
  man: {
    garland: [[0, 0.49, -0.2], [0.12, 0.5, -0.04], [0.14, 0.42, 0.15], [0.1, 0.24, 0.25], [0, 0.12, 0.25], [-0.1, 0.24, 0.25], [-0.14, 0.42, 0.15], [-0.12, 0.5, -0.04]],
    cloth: [[0.14, 0.49, -0.02], [0.12, 0.42, 0.18], [0.02, 0.27, 0.26], [-0.12, 0.1, 0.22], [-0.21, 0.02, 0.04], [-0.14, 0.08, -0.2], [0, 0.25, -0.285], [0.1, 0.41, -0.275], [0.14, 0.5, -0.16]],
  },
  giant: {
    garland: [[0, 0.62, -0.3], [0.32, 0.64, -0.08], [0.38, 0.54, 0.34], [0.26, 0.2, 0.58], [0, 0.02, 0.62], [-0.26, 0.2, 0.58], [-0.38, 0.54, 0.34], [-0.32, 0.64, -0.08]],
    cloth: [[0.38, 0.62, 0], [0.36, 0.5, 0.42], [0.12, 0.2, 0.62], [-0.3, -0.04, 0.54], [-0.6, -0.16, 0.04], [-0.36, -0.02, -0.46], [0, 0.24, -0.58], [0.32, 0.52, -0.42]],
  },
};
const loop = (points) => new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), true);

/** A garland worn: flowers all along the loop, and a leaf after every few. */
function strung(points, size, leaves) {
  const curve = loop(points), n = Math.round(curve.getLength() / (0.036 * size)), list = [];
  for (let k = 0; k < n; k++) {
    const p = curve.getPointAt(k / n);
    if (leaves) { if (k % 5 === 2) list.push(new THREE.OctahedronGeometry(0.026 * size, 0).scale(1.4, 0.6, 0.9).rotateZ(k * 2.1).translate(p.x * 1.05, p.y - 0.012 * size, p.z * 1.05)); }
    else list.push(new THREE.IcosahedronGeometry(0.026 * size, 0).rotateY(k * 1.7).rotateX(k).translate(p.x, p.y, p.z));
  }
  return mergeGeometries(list);
}

/** A sash along the loop, from `a` to `b` across its width (0 to 1), standing `lift` off the chest. */
function sash(points, size, a, b, lift) {
  const curve = loop(points), N = 64, W = 6, position = [], index = [];
  const middle = new THREE.Vector3(0, points[0][1] * 0.45, 0), out = new THREE.Vector3(), across = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const p = curve.getPointAt((i % N) / N);
    out.subVectors(p, middle).normalize();
    across.crossVectors(curve.getTangentAt((i % N) / N), out).normalize();
    for (let j = 0; j <= W; j++) {
      const u = a + ((b - a) * j) / W, fold = Math.sin(u * 19 + Math.sin((i / N) * 6.283) * 1.2) * 0.006 * size;
      const w = (u - 0.5) * 0.13 * size;
      position.push(p.x + across.x * w + out.x * (fold + lift), p.y + across.y * w + out.y * (fold + lift), p.z + across.z * w + out.z * (fold + lift));
      if (i < N && j < W) { const q = i * (W + 1) + j; index.push(q, q + 1, q + W + 1, q + 1, q + W + 2, q + W + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The thing as it is worn, to go on the chest (or, for a grip, on the left forearm); shared like makeItem's. */
export function makeWorn(shape, color, giant) {
  const body = giant ? 'giant' : 'man', size = giant ? 2.4 : 1, item = new THREE.Group();
  if (shape === 'garland' || shape === 'cloth') {
    const points = LOOPS[body][shape];
    const made = geometries[`${shape} ${body}`] ??= shape === 'garland'
      ? [[strung(points, size, false), 0], [strung(points, size, true), 0x3c6a24]]
      : [[sash(points, size, 0, 1, 0), 0], [sash(points, size, 0.03, 0.09, 0.002 * size), 0xb8902e], [sash(points, size, 0.91, 0.97, 0.002 * size), 0xb8902e]];
    for (const [geometry, own] of made) item.add(new THREE.Mesh(geometry, material(own || color)));
    return item;
  }
  item.add(makeItem(shape, color));
  if (shape === 'flower') { // tucked in on the left of the chest
    item.position.set(...(giant ? [0.26, 0.16, 0.68] : [0.1, 0.27, 0.3]));
    item.rotation.set(-0.35, 0, -0.25);
    item.scale.setScalar(0.75 * (giant ? 1.7 : 1));
  } else { // a grip, pulled over the forearm
    item.position.set(...(giant ? [-0.2, -0.35, 0] : [0, -0.16, 0.01]));
    item.scale.set(...(giant ? [15, 1.4, 15] : [5, 0.5, 5]));
  }
  return item;
}

const material = (color) => {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide }));
  return materials.get(color);
};

/** A small model of the thing, standing upright on its own y axis. Geometry and paint are shared. */
export function makeItem(shape, color) {
  const ware = wareInHand(shape);
  if (ware) return ware;
  const made = geometries[shape] ??= parts[shape].map(([build, own]) => [build(), own]);
  const item = new THREE.Group();
  for (const [geometry, own] of made) item.add(new THREE.Mesh(geometry, material(own || color)));
  return item;
}
