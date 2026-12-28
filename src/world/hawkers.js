import * as THREE from 'three';
import { LEAN, within } from './lean.js';
import { SIGHT } from './sight.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Hand carts of fruit, green coconuts and flowers. They stand in loose groups along the kerb of the
// market streets, where cars would otherwise park.

const NEAR = 28, FAR = 340, HIGH = 320, MOST = 32; // at most so many in full detail
const GROUPS = 4, REACH = 24.5; // to a side of a block, and how far from its middle they may stand
const KERB = 10.5; // from the middle of the road, close in to the kerb at 12
const TURN = 0.2; // the most a cart is turned, about 12 degrees
const HALF_LONG = 0.97, HALF_WIDE = 0.52; // of a cart up to the tray
const TAU = Math.PI * 2;
const CLOTHS = [0xc27a16, 0xa82a22, 0x2f7a3e, 0x23619a, 0xb0456c, 0x1f7a78, 0x9a4a1a].map((c) => new THREE.Color(c));
const CREAM = 0xbcae92, WOOD = 0x6b4426, TYRE = 0x17181a, POLE = 0x7d8184, CANE = 0x8a6236, BAMBOO = 0x9a7a44;
const BED = 0.855, RIM = 0.98; // of the tray: what lies in it stands on BED
// what a corner belongs to. 0 is drawn on every cart, the others only on those that have it
const UMBRELLA = 1, AWNING = 2, GOODS = 3; // GOODS + kind: fruit, coconuts, flowers
// how the cart's own colours dye it: by the cloth's colour, as its second stripe, or as a painted board
const CLOTH = 1, STRIPE = 2, BOARD = 3;
// the roofs each kind of cart goes about with, 0 being none
const ROOFS = [[UMBRELLA, UMBRELLA, AWNING, UMBRELLA], [AWNING, UMBRELLA, 0, UMBRELLA, 0], [UMBRELLA, AWNING, AWNING, 0]];

const _c = new THREE.Color(), _side = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _q = new THREE.Quaternion();

/** Colours a shape, with shade(x, y, z) working on _c at each corner. */
function paint(g, hex, dye = 0, part = 0, shade = null) {
  g.deleteAttribute('uv');
  const p = g.attributes.position, n = p.count, color = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    _c.set(hex);
    if (shade) shade(p.getX(i), p.getY(i), p.getZ(i));
    _c.toArray(color, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('dye', new THREE.BufferAttribute(new Float32Array(n).fill(dye), 1));
  g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  return g;
}
const box = (w, h, d, x, y, z, hex, dye = 0, part = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, dye, part);
const rod = (r, h, x, y, z, hex, sides = 6, part = 0) => paint(new THREE.CylinderGeometry(r, r, h, sides, 1, true).translate(x, y, z), hex, 0, part);

/** A cloth or the like through at(u, v), 0 to 1 each way. Seen from outside, v runs to the left of u. */
function sheet(cols, rows, at) {
  const v = [], index = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) v.push(...at(i / cols, j / rows));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    index.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Eight panels in two colours fall from the point to the rim and hang over it; each is `fine` pieces wide. */
function umbrella(fine, hang) {
  const rings = fine > 1 ? [[0, 2.72], [0.45, 2.655], [0.95, 2.47], [1.4, 2.16]] : [[0, 2.72], [0.75, 2.56], [1.4, 2.16]];
  const parts = [], n = 8 * fine, corner = (k, r, y) => [Math.sin((k / n) * TAU) * r, y, Math.cos((k / n) * TAU) * r];
  for (let p = 0; p < 8; p++) {
    const v = [], normal = [], index = [];
    rings.forEach(([r, y], j) => {
      const [ra, ya] = rings[Math.max(0, j - 1)], [rb, yb] = rings[Math.min(rings.length - 1, j + 1)];
      for (let i = 0; i <= fine; i++) {
        v.push(...corner(p * fine + i, r, y));
        normal.push(..._dir.set(...corner(p * fine + i, ya - yb, rb - ra)).normalize().toArray()); // round, though the pieces are flat
        if (i === fine || !j) continue;
        const a = (j - 1) * (fine + 1) + i, c = a + fine + 1;
        index.push(a, c, c + 1);
        if (j > 1) index.push(a, c + 1, a + 1);
      }
    });
    if (hang) {
      const top = v.length / 3;
      for (const low of [0, 1]) for (let i = 0; i <= fine; i++) {
        const dip = Math.sin((i / fine) * Math.PI) * 0.045; // scalloped between the ribs
        v.push(...corner(p * fine + i, 1.4 - low * 0.02, low ? 2.02 - dip : 2.16));
        normal.push(...corner(p * fine + i, 1, 0));
        if (low && i < fine) index.push(top + i, top + fine + 1 + i, top + fine + 2 + i, top + i, top + fine + 2 + i, top + i + 1);
      }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setIndex(index);
    parts.push(p % 2 ? paint(g, CREAM, STRIPE, UMBRELLA) : paint(g, 0xffffff, CLOTH, UMBRELLA));
  }
  return parts;
}

/** A striped cloth on four bamboo posts, sagging between them and lower over the customers. */
function awning(fine) {
  const parts = [], W = 1.16, D = 0.74, cols = 7;
  const y = (u, v) => 2.32 - v * 0.2 - (fine ? 0.07 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) : 0);
  for (let c = 0; c < cols; c++) {
    const at = (u) => (c + u) / cols, dye = c % 2 ? STRIPE : CLOTH, hex = c % 2 ? CREAM : 0xffffff;
    parts.push(paint(sheet(1, fine ? 4 : 1, (u, v) => [(at(1 - u) * 2 - 1) * W, y(at(1 - u), v), (v * 2 - 1) * D]), hex, dye, AWNING));
    if (fine) for (const s of [0, 1]) { // the edge that hangs down, before and behind
      parts.push(paint(sheet(2, 1, (u, v) => {
        const k = at(s ? u : 1 - u);
        return [(k * 2 - 1) * W, y(k, s) - (1 - v) * (0.1 + 0.05 * Math.sin(u * Math.PI)), (s * 2 - 1) * D];
      }), hex, dye, AWNING));
    }
  }
  for (const x of [-0.92, 0.92]) for (const z of [-0.46, 0.46]) {
    const top = 2.185 - (z / D) * 0.1, low = BED - 0.04; // they stand on the tray
    parts.push(rod(fine ? 0.021 : 0.03, top - low, x, (top + low) / 2, z, BAMBOO, fine ? 6 : 3, AWNING));
  }
  return parts;
}

/** A thin round tyre on a rim, ten spokes and a hub. */
function wheel(x, z) {
  const R = 0.276, tube = 0.022, y = R + tube;
  const parts = [paint(new THREE.TorusGeometry(R, tube, 5, 22), TYRE, 0, 0, (a, b) => { if (Math.hypot(a, b) < R - tube * 0.7) _c.set(POLE); }),
    paint(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 10).rotateX(Math.PI / 2), 0x4a4c4e)];
  for (let k = 0; k < 5; k++) parts.push(paint(new THREE.CylinderGeometry(0.006, 0.006, R * 2 - 0.03, 4, 1, true).rotateZ((k / 5) * Math.PI + x), POLE));
  return parts.map((g) => g.translate(x, y, z));
}

/** A crate of slats on four corner posts, open at the top; the ground shows between them. */
function crate(w, h, d, x, z, turn, hex) {
  const parts = [], dark = new THREE.Color(hex).multiplyScalar(0.72).getHex(), rows = 3, high = (h / rows) * 0.72;
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * (h / rows);
    for (const s of [-1, 1]) {
      parts.push(box(w, high, 0.012, 0, y, (s * d) / 2, r % 2 ? hex : dark));
      parts.push(box(0.012, high, d - 0.012, (s * w) / 2, y, 0, r % 2 ? dark : hex));
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) parts.push(box(0.03, h, 0.03, a * (w / 2 - 0.021), h / 2, b * (d / 2 - 0.021), dark));
  parts.push(paint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, 0.02, 0), dark));
  return parts.map((g) => g.rotateY(turn).translate(x, 0, z));
}

/**
 * The outer side of a round fruit, facing (dx, dy, dz) out of its heap: nobody sees the rest.
 * Darker below, where its neighbours shade it, and with a cheek of a second colour.
 */
function fruit(r, sides, rows, x, y, z, [dx, dy, dz], hex, cheek, rng, long = 1) {
  const g = new THREE.SphereGeometry(r, sides, rows, 0, TAU, 0, 2.55).rotateY(rng() * TAU).scale(1, long, 1);
  g.applyQuaternion(_q.setFromUnitVectors(_up, _dir.set(dx, dy, dz).normalize()));
  const side = rng() * TAU, light = 0.86 + rng() * 0.2, other = new THREE.Color(cheek), much = 0.25 + rng() * 0.6;
  return paint(g, hex, 0, 0, (a, b, c) => {
    _c.lerp(other, much * (0.5 + 0.5 * Math.sin(Math.atan2(c, a) + side)) * Math.min(1, Math.hypot(a, c) / r));
    _c.multiplyScalar(light * (0.6 + 0.4 * THREE.MathUtils.clamp(b / r + 0.7, 0, 1)));
  }).translate(x, y, z);
}

/** Fruit piled in ever smaller layers, `nx` by `nz` at the bottom, round a dark core instead of the hidden ones. */
function heap(cx, cz, nx, nz, layers, r, hex, cheek, rng, long = 1) {
  const parts = [], step = r * 1.97, rise = r * 1.42, core = new THREE.Color(hex).multiplyScalar(0.3).getHex();
  const wide = (n) => Math.max(0.2, n - 1.2) * step * Math.SQRT1_2;
  const g = new THREE.CylinderGeometry(1, 1, (layers - 0.5) * rise, 4, 1, true).rotateY(Math.PI / 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const l = p.getY(i) > 0 ? layers - 1 : 0;
    p.setX(i, p.getX(i) * wide(nx - l)); p.setZ(i, p.getZ(i) * wide(nz - l));
  }
  parts.push(paint(g.translate(cx, BED + ((layers - 0.5) * rise) / 2, cz), core));
  for (let l = 0; l < layers; l++) for (let i = 0; i < nx - l; i++) for (let j = 0; j < nz - l; j++) {
    if (l < layers - 1 && i && j && i < nx - l - 1 && j < nz - l - 1) continue;
    const u = i - (nx - l - 1) / 2, v = j - (nz - l - 1) / 2, loose = () => (rng() - 0.5) * r * 0.22;
    const out = [(u / nx) * 1.6 + loose(), 0.55 + l * 0.12, (v / nz) * 1.6 + loose()];
    parts.push(fruit(r * (0.95 + rng() * 0.09), l ? 14 : 12, 5, cx + u * step + loose(), BED + r * 0.96 + l * rise + loose() * 0.5, cz + v * step + loose(), out, hex, cheek, rng, long));
  }
  return parts;
}

/** Five bananas from one stalk, bending forward over what lies below. */
function bananas(x, y, z, turn, rng) {
  const radii = [0.009, 0.018, 0.021, 0.017, 0.005], parts = [], ripe = rng();
  for (let k = 0; k < 5; k++) {
    const fan = (k - 2) * 0.03;
    // round each ring, so that the outside is where sheet() has it
    const g = sheet(6, 4, (u, v) => {
      const a = u * TAU, r = radii[Math.round(v * 4)];
      return [fan * (0.5 + v * 0.75) + Math.cos(a) * r, 0.05 * Math.sin(0.5 + v * 2.4) + Math.sin(a) * r, v * 0.2 - 0.1];
    });
    parts.push(paint(g, 0xb08410, 0, 0, (a, b, c) => {
      _c.lerp(_side.set(0x74801c), c < -0.06 ? 0.7 : (1 - ripe) * 0.35);
      if (c > 0.09) _c.set(0x4a3412);
      _c.multiplyScalar(0.72 + 0.28 * THREE.MathUtils.clamp(b * 22, 0, 1));
    }));
  }
  return parts.map((g) => g.rotateY(turn).translate(x, y, z));
}

function fruitGoods(rng) {
  const parts = [
    ...heap(-0.69, 0.03, 3, 5, 3, 0.07, 0xb8641c, 0xb8862a, rng), // oranges
    ...heap(-0.24, 0.03, 3, 5, 3, 0.07, 0x86201a, 0xa8602a, rng), // apples
    ...heap(0.21, 0.03, 3, 5, 3, 0.07, 0x66803a, 0x9a963e, rng), // guavas
  ];
  for (const [x, y, z, turn] of [[0.57, 0.03, 0.02, 0.1], [0.78, 0.03, 0.04, -0.12], [0.57, 0.04, 0.29, -0.08], [0.79, 0.04, 0.3, 0.1], [0.68, 0.1, 0.17, 0.05]]) parts.push(...bananas(x, BED + y, z, turn, rng));
  // the scales, with a round pan
  parts.push(box(0.17, 0.1, 0.15, 0.72, BED + 0.05, -0.3, 0x7a2018), rod(0.02, 0.05, 0.72, BED + 0.12, -0.3, POLE),
    paint(new THREE.CylinderGeometry(0.14, 0.09, 0.035, 14).translate(0.72, BED + 0.16, -0.3), POLE));
  return [...parts, ...crate(0.5, 0.27, 0.34, -0.3, 0.05, 0.2, CANE), ...crate(0.42, 0.25, 0.32, 0.34, -0.04, -0.1, 0x2a5a86)];
}

function coconutGoods(rng) {
  const green = 0x4c6a22, pale = 0x86883a, r = 0.095;
  const parts = [
    ...heap(-0.3, 0, 6, 4, 3, r, green, pale, rng, 1.1),
    paint(new THREE.CylinderGeometry(0.17, 0.18, 0.07, 14).translate(0.67, BED + 0.035, 0.2), 0x80603a), // the block they are cut on
    paint(new THREE.CylinderGeometry(0.045, 0.036, 0.13, 10, 1, true).translate(0.72, BED + 0.065, -0.28), 0x8a9490),
  ];
  [0xa82a22, 0x23619a, 0xb8962a, 0xa82a22].forEach((hex, k) => parts.push(paint(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 4, 1, true) // straws
    .rotateZ((k - 1.5) * 0.13).rotateY(k * 1.9).translate(0.72, BED + 0.16, -0.28), hex)));
  for (const [x, y, z] of [[0.61, 0.07, 0.26], [0.75, 0.07, 0.13], [0.52, 0, -0.18]]) { // opened, ready to drink
    parts.push(paint(new THREE.SphereGeometry(r, 12, 4, 0, TAU, 0.55, 1.75).translate(x, BED + y + r * 0.85, z), green, 0, 0, (a, b) => _c.multiplyScalar(0.7 + (b - BED - y) * 2)));
    parts.push(paint(new THREE.CircleGeometry(r * 0.523, 12).rotateX(-Math.PI / 2).translate(x, BED + y + r * 1.7, z), 0xa89e80));
  }
  const full = [];
  for (const [x, z] of [[-0.17, -0.08], [0.02, -0.09], [0.19, -0.07], [-0.1, 0.09], [0.1, 0.08]]) full.push(fruit(r, 12, 4, x, 0.25, z, [x, 1, z], green, pale, rng));
  return [...parts, ...full.map((g) => g.rotateY(0.12).translate(-0.12, 0, 0.02)), ...crate(0.58, 0.28, 0.4, -0.12, 0.02, 0.12, CANE)];
}

function flowerGoods(rng) {
  const ORANGE = 0xb8620f, GOLD = 0xb07c10, ROSE = 0x8e1c30, PINK = 0xa8446c, WHITE = 0xb4ac98, parts = [];
  [[ORANGE, 0xb07c10], [ROSE, 0x6a1220], [GOLD, 0xb8620f], [PINK, 0x8a2c54]].forEach(([hex, deep], k) => {
    const x = -0.67 + k * 0.447, z = 0.2 + (k % 2) * 0.05, dark = new THREE.Color(deep);
    parts.push(paint(new THREE.CylinderGeometry(0.205, 0.165, 0.1, 16, 1, true).translate(x, BED + 0.05, z), CANE, 0, 0, (a, b) => { if (b < BED + 0.05) _c.multiplyScalar(0.6); }));
    // petals heaped in a basket, whole blossoms on top
    parts.push(paint(new THREE.SphereGeometry(1, 14, 4, 0, TAU, 0, Math.PI / 2).scale(0.198, 0.12, 0.198).translate(x, BED + 0.085, z), hex, 0, 0, () => _c.lerp(dark, rng()).multiplyScalar(0.62 + rng() * 0.25)));
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, out = Math.sqrt((i + 0.4) / 12) * 0.86, up = Math.sqrt(1 - out * out), dx = Math.sin(a) * out, dz = Math.cos(a) * out;
      parts.push(fruit(0.043, 8, 3, x + dx * 0.19, BED + 0.09 + up * 0.12, z + dz * 0.19, [dx, up + 0.3, dz], hex, deep, rng, 0.75));
    }
  });
  // strings of jasmine, coiled
  for (const [x, z] of [[-0.42, -0.24], [0.02, -0.27], [0.44, -0.24]]) parts.push(paint(new THREE.TorusGeometry(0.1, 0.03, 6, 14).rotateX(Math.PI / 2).translate(x, BED + 0.03, z), WHITE, 0, 0, () => _c.multiplyScalar(0.72 + rng() * 0.28)));
  // garlands on a bar at the back, clear of the seller's face in the middle
  for (const x of [-0.84, 0.84]) parts.push(rod(0.017, 0.9, x, 1.29, -0.43, BAMBOO));
  parts.push(paint(new THREE.CylinderGeometry(0.014, 0.014, 1.76, 6, 1, true).rotateZ(Math.PI / 2).translate(0, 1.72, -0.43), BAMBOO));
  [[-0.74, ORANGE, GOLD], [-0.63, WHITE, ROSE], [-0.52, GOLD, GOLD], [-0.41, ORANGE, ORANGE], [0.41, GOLD, ORANGE], [0.52, ROSE, WHITE], [0.63, ORANGE, ORANGE], [0.74, GOLD, GOLD]].forEach(([x, a, b], k) => {
    const beads = 9 + (k % 3), one = 0.056, r = 0.036, line = [];
    for (let i = 0; i < beads * 2; i++) line.push(new THREE.Vector2(i % 2 ? r : r * 0.55, (i * one) / 2));
    const y0 = 1.72 - beads * one;
    parts.push(paint(new THREE.LatheGeometry(line, 6).translate(x, y0, -0.43), a, 0, 0, (px, py) => {
      const i = Math.round(((py - y0) * 2) / one);
      if ((i >> 1) % 3 === 2) _c.set(b);
      _c.multiplyScalar(i % 2 ? 1 : 0.5);
    }));
  });
  return [...parts, ...crate(0.5, 0.27, 0.34, 0.24, 0.02, -0.16, CANE)];
}

/** The customers' side faces +z. */
function nearCart(goods, seed) {
  const parts = [box(1.9, 0.05, 1.0, 0, BED - 0.025, 0, 0x5c3a20), rod(0.024, 1.86, 0, 1.79, -0.12, POLE, 8, UMBRELLA), ...umbrella(3, true), ...awning(true)];
  // two boards to each side of the tray
  for (const y of [RIM - 0.13, RIM - 0.043]) {
    for (const s of [-1, 1]) parts.push(box(1.92, 0.08, 0.03, 0, y, s * 0.495, WOOD, BOARD), box(0.03, 0.08, 0.96, s * 0.945, y, 0, WOOD, BOARD));
  }
  for (const z of [-0.39, 0.39]) parts.push(box(1.7, 0.055, 0.055, 0, 0.6, z, WOOD));
  for (const x of [-0.72, 0.72]) {
    parts.push(box(0.05, 0.05, 0.84, x, 0.55, 0, WOOD)); // over the axle
    parts.push(paint(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 6, 1, true).rotateX(Math.PI / 2).translate(x, 0.298, 0), 0x4a4c4e));
    for (const z of [-0.46, 0.46]) parts.push(box(0.05, 0.54, 0.05, x, 0.56, z * 0.85, WOOD), ...wheel(x, z));
  }
  return mergeGeometries([...parts, ...goods(mulberry32(seed))]);
}

/** All three kinds in one: each cart shows its own goods and roof. */
function farCart() {
  const heaps = (kind, list) => list.map(([x, w, h, hex, d = 0.8, z = 0.03]) => {
    const big = h > 0.3, g = new THREE.CylinderGeometry(0, 0.68, h, 4, big ? 2 : 1, true), p = g.attributes.position;
    if (big) for (let i = 5; i < 10; i++) p.setXYZ(i, p.getX(i) * 1.45, h * 0.22, p.getZ(i) * 1.45); // fuller than a point
    g.rotateY(Math.PI / 4).scale(w, 1, d).computeVertexNormals();
    return paint(g.translate(x, BED + 0.02 + h / 2, z), hex, 0, GOODS + kind);
  });
  const disc = (x, turn) => paint(new THREE.CircleGeometry(0.298, 12).translate(0, 0.298, 0.47), TYRE, 0, 0, (a, b) => { if (Math.hypot(a, b - 0.298) < 0.1) _c.set(0x6a6d6f); })
    .rotateY(turn).translate(x, 0, 0);
  const tray = box(1.92, 0.17, 1.0, 0, RIM - 0.085, 0, WOOD, BOARD);
  for (let i = 8; i < 12; i++) tray.attributes.dye.setX(i, 0); // the top stays bare wood
  return mergeGeometries([
    tray, box(1.7, 0.08, 0.84, 0, 0.6, 0, WOOD), rod(0.035, 1.8, 0, 1.8, -0.12, POLE, 3, UMBRELLA),
    ...[-0.72, 0.72].flatMap((x) => [disc(x, 0), disc(x, Math.PI)]),
    ...heaps(0, [[-0.69, 0.42, 0.33, 0xb0641e], [-0.24, 0.42, 0.33, 0x86281c], [0.21, 0.42, 0.33, 0x6c803a], [0.68, 0.54, 0.24, 0xa07a14, 0.9]]),
    ...heaps(1, [[-0.3, 1.15, 0.45, 0x506a26], [0.67, 0.5, 0.27, 0x6e7a34, 0.7]]),
    ...heaps(2, [[-0.67, 0.58, 0.27, 0xb0600f, 0.68, 0.15], [-0.22, 0.58, 0.27, 0x86203a, 0.68, 0.15], [0.23, 0.58, 0.27, 0xa8760f, 0.68, 0.15], [0.67, 0.58, 0.27, 0xa0406a, 0.68, 0.15]]),
    ...umbrella(1, false), ...awning(false),
  ]);
}

/** Four groups of two or three carts along the side of a block: places from its middle, and what each cart is like. */
function rank(rng) {
  const sizes = Array.from({ length: GROUPS }, () => (rng() < 0.2 ? 3 : 2)), list = [];
  const inner = sizes.map((n) => Array.from({ length: n - 1 }, () => 3.1 + rng() * 0.6));
  const share = Array.from({ length: GROUPS + 1 }, (_, i) => (i % GROUPS ? 0.7 + rng() * 0.6 : rng() * 0.4));
  const slack = (REACH * 2 - inner.flat().reduce((a, b) => a + b, 0)) / share.reduce((a, b) => a + b, 0);
  let t = -REACH;
  sizes.forEach((n, g) => {
    t += share[g] * slack;
    const kind = Math.floor(rng() * 3), way = rng() < 0.5 ? 1 : 2, cloth = Math.floor(rng() * CLOTHS.length), skip = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) { // no two of a kind or colour together
      if (i) t += inner[g][i - 1];
      const own = (kind + i * way) % 3, roofs = ROOFS[own];
      list.push({
        t, kind: own, cloth: (cloth + i * skip) % CLOTHS.length, roof: roofs[Math.floor(rng() * roofs.length)], tone: [0, 0, 1, 0.4][Math.floor(rng() * 4)],
        board: Math.floor(rng() * 3), turn: (rng() * 2 - 1) * TURN, size: 0.95 + rng() * 0.1, near: rng() * 0.25, n: Math.floor(rng() * 1000),
      });
    }
  });
  return list;
}

/**
 * Sorts the parking spaces of the town, [{x, z, yaw}], into those that keep their cars and those
 * on market streets, and sets out carts along each market street. `market(cx, cz, nx, nz)` says
 * whether the side of a block that faces (nx, nz) is one; `free(x, z)` whether a cart may stand there.
 * Each cart has its half size along the world's axes, turned as it is, in hx and hz.
 */
export function shareKerbs(spaces, pitch, half, market, free) {
  const centre = (v) => -half + (Math.floor((v + half) / pitch) + 0.5) * pitch;
  const cars = spaces.filter((s) => {
    const cx = centre(s.x), cz = centre(s.z), dx = s.x - cx, dz = s.z - cz, along = Math.abs(dx) > Math.abs(dz);
    return !market(cx, cz, along ? Math.sign(dx) : 0, along ? 0 : Math.sign(dz));
  });
  const carts = [];
  for (let cx = centre(-half); cx < half; cx += pitch) for (let cz = centre(-half); cz < half; cz += pitch) {
    for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      if (!market(cx, cz, nx, nz)) continue;
      const rng = mulberry32(Math.imul(Math.round(cx) + 5000, 73856093) ^ Math.imul(Math.round(cz) + 5000, 19349663) ^ ((nx * 3 + nz + 5) * 83492791));
      for (const { t, turn, near, ...c } of rank(rng)) {
        const out = pitch / 2 - KERB - near, x = cx + nx * out - nz * t, z = cz + nz * out + nx * t;
        const yaw = Math.atan2(-nx, -nz) + turn, cos = Math.abs(Math.cos(yaw)) * c.size, sin = Math.abs(Math.sin(yaw)) * c.size;
        const hx = cos * HALF_LONG + sin * HALF_WIDE, hz = sin * HALF_LONG + cos * HALF_WIDE;
        if ([[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => free(x + a * hx, z + b * hz))) carts.push({ x, z, cx, cz, yaw, nx, nz, hx, hz, ...c });
      }
    }
  }
  return { cars, carts };
}

/** Leaves out of a cart the goods and the roof it does not have. */
const choose = (shader) => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float part;\nattribute vec4 pick;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( part > 0.5 && abs( part - pick.x ) > 0.5 && abs( part - pick.y ) > 0.5 ) transformed = vec3( 0.0 );');
};

export class Hawkers {
  constructor(group, carts) {
    this.carts = carts;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      choose(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float dye;')
        .replace('#include <color_vertex>', `vec3 tinted = color;
if ( dye > 2.5 ) tinted = pick.w < 0.5 ? color : pick.w < 1.5 ? vec3( 0.028, 0.13, 0.21 ) : vec3( 0.05, 0.13, 0.045 );
else if ( dye > 1.5 ) tinted = mix( color, instanceColor * 0.6, pick.z );
else if ( dye > 0.5 ) tinted = color * instanceColor;
vColor = vec4( tinted, 1.0 );`);
    };
    const shadow = new THREE.MeshDepthMaterial();
    shadow.onBeforeCompile = choose;
    const make = (geometry, n) => {
      const m = new THREE.InstancedMesh(geometry, material, n);
      geometry.setAttribute('pick', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      m.setColorAt(0, CLOTHS[0]);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    this.near = [fruitGoods, coconutGoods, flowerGoods].map((goods, k) => {
      const m = make(nearCart(goods, 40 + k), MOST);
      m.castShadow = true;
      m.customDepthMaterial = shadow;
      return m;
    });
    this.far = make(farCart(), Math.max(1, carts.length));
    const q = new THREE.Quaternion(), size = new THREE.Vector3();
    for (const c of carts) c.matrix = new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), q.setFromAxisAngle(_up, c.yaw), size.setScalar(c.size));
    this.last = new THREE.Vector3(1e9, 0, 0);
  }

  update(focus) {
    if (this.last.distanceToSquared(focus) < 36 && this.turn === SIGHT.turn) return;
    this.last.copy(focus); this.turn = SIGHT.turn;
    const all = [...this.near, this.far];
    let close = 0;
    for (const m of all) m.count = 0;
    for (const c of this.carts) {
      const d2 = (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2;
      if (focus.y >= HIGH || d2 >= within(FAR * LEAN.reach) ** 2) continue;
      const m = d2 + focus.y ** 2 < (NEAR * LEAN.reach) ** 2 && close < MOST ? this.near[c.kind] : this.far;
      if (m !== this.far) close++;
      else if (!SIGHT.sees(c.x, 1.5, c.z, 4)) continue;
      m.setMatrixAt(m.count, c.matrix);
      m.geometry.attributes.pick.setXYZW(m.count, c.roof, GOODS + c.kind, c.tone, c.board);
      m.setColorAt(m.count++, CLOTHS[c.cloth]);
    }
    for (const m of all) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.geometry.attributes.pick.needsUpdate = true;
    }
  }
}
