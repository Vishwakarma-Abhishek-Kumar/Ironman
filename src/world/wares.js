import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Everything the street sellers have out: a market stall's fruit, jars, juice and bread, a news
// kiosk's coffee, papers, magazines and chocolate, and a food cart's hot dogs, pretzels and lemonade.
// All of it is built here in code, in the seller's own space, as indexed
// geometry with a colour at every corner: one material and no textures.

const TAU = Math.PI * 2;
const _c = new THREE.Color();
const _d = new THREE.Color();
const tint = (a, b = a, t = 0) => _c.set(a).lerp(_d.set(b), THREE.MathUtils.clamp(t, 0, 1));
const speck = (x, y, z) => {
  const s = Math.sin(x * 1271 + y * 3117 + z * 747) * 43758.5453;
  return s - Math.floor(s);
};

function solid(pos, col, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Skins a stack of rings. A ring of one point closes an end. shade(x, y, z, ring, angle) colours
 * each corner. Rings run anticlockwise about the way the stack goes, so faces look outward.
 */
function skin(rings, shade) {
  const pos = [], col = [], index = [];
  const ids = rings.map((ring, i) => ring.map(([x, y, z], k) => {
    const c = shade(x, y, z, i, (k / ring.length) * TAU);
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  }));
  for (let i = 1; i < ids.length; i++) {
    const low = ids[i - 1], high = ids[i], sides = Math.max(low.length, high.length);
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      if (low.length > 1) index.push(low[k], low[n], high[high.length > 1 ? k : 0]);
      if (high.length > 1) index.push(low[low.length > 1 ? n : 0], high[n], high[k]);
    }
  }
  return solid(pos, col, index);
}

/** A round thing about the y axis: profile [[radius, height]], radius 0 closing an end. */
const turned = (profile, sides, shade, scale = 1) => skin(profile.map(([r, y]) => (r === 0
  ? [[0, y * scale, 0]]
  : Array.from({ length: sides }, (_, k) => [Math.sin((k / sides) * TAU) * r * scale, y * scale, Math.cos((k / sides) * TAU) * r * scale]))), shade);

/** A curved, tapering rod through points in the xy plane, as thick as `radii` at each. */
function rod(line, radii, sides, shade) {
  const rings = line.map(([x, y, z = 0], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, r = radii[i];
    if (!r) return [[x, y, z]];
    return Array.from({ length: sides }, (_, k) => {
      const c = Math.cos((k / sides) * TAU) * r, s = Math.sin((k / sides) * TAU) * r;
      return [x + ty * s, y - tx * s, z + c];
    });
  });
  return skin(rings, shade);
}

const merged = (parts) => mergeGeometries(parts, false);

const stalk = (from, to, r = 0.004) => rod([from, to], [r, r * 0.8], 4, () => tint(0x4a2e12));

/** A single leaf, with its own corners for each face so that both are lit. */
function leaf(x, y, size) {
  const at = [[x, y, 0], [x + size * 0.5, y + size * 0.12, size * 0.32], [x + size, y + size * 0.05, 0], [x + size * 0.5, y + size * 0.12, -size * 0.32]];
  const pos = [...at, ...at].flat(), col = [];
  tint(0x4f8a26);
  for (let i = 0; i < 8; i++) col.push(_c.r, _c.g, _c.b);
  return solid(pos, col, [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
}

// darker underneath, where the neighbours in a heap would shade it
const under = (y, r) => 0.55 + 0.45 * THREE.MathUtils.clamp(y / r + 0.75, 0, 1);

function apple(rng) {
  const r = 0.066, side = rng() * TAU, pale = 0.2 + rng() * 0.7;
  const body = turned([[0, -0.7], [0.36, -0.9], [0.8, -0.68], [1, -0.08], [0.98, 0.36], [0.76, 0.74], [0.38, 0.87], [0, 0.66]], 10,
    (x, y, z, i, a) => tint(0x9c0a16, 0xd9a22c, pale * (0.5 - 0.5 * Math.cos(a - side)) + (speck(x, y, z) - 0.6) * 0.45).multiplyScalar(under(y, r)), r);
  const parts = [body, stalk([0, r * 0.62], [r * 0.22, r * 1.3])];
  if (rng() < 0.45) parts.push(leaf(r * 0.08, r * 0.92, 0.055));
  return merged(parts);
}

function orange(rng) {
  const r = 0.065, deep = rng();
  const body = turned([[0, -0.95], [0.52, -0.84], [0.88, -0.5], [1, 0], [0.88, 0.5], [0.52, 0.84], [0, 0.95]], 10,
    (x, y, z) => tint(0xe86a04, 0xfaa013, deep * 0.7 + (speck(x, y, z) - 0.5) * 0.4).multiplyScalar(under(y, r)), r);
  const button = turned([[0, 0.93], [0.17, 0.95], [0.08, 1.02], [0, 1.02]], 6, () => tint(0x55661c), r);
  return merged([body, button]);
}

function pear(rng) {
  const r = 0.059, ripe = rng();
  const body = turned([[0, -0.9], [0.55, -0.98], [0.93, -0.66], [1, -0.22], [0.82, 0.22], [0.55, 0.62], [0.43, 0.98], [0.31, 1.26], [0, 1.37]], 9,
    (x, y, z) => {
      tint(0x8fae26, 0xe0c23c, ripe + (speck(z, x, y) - 0.5) * 0.3);
      if (speck(x, y, z) > 0.86) _c.lerp(_d.set(0x8a6420), 0.4); // a fleck of russet
      return _c.multiplyScalar(under(y, r));
    }, r);
  return merged([body, stalk([0, r * 1.32], [r * 0.3, r * 1.9])]);
}

/** A hand of bananas, stalk end at -x. */
function bananas(rng) {
  const line = [], n = 7;
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1) - 0.5;
    line.push([s * 0.23, s * s * 0.2 - 0.012]);
  }
  const ripe = rng();
  const one = () => rod(line, [0.009, 0.019, 0.025, 0.026, 0.024, 0.017, 0.006], 6, (x, y, z, i) => (i === n - 1 ? tint(0x3a2a10)
    : tint(0xf4c81a, 0x9aa31c, i === 0 ? 0.8 : i === 1 ? 0.45 : ripe * 0.18).multiplyScalar(0.8 + 0.2 * THREE.MathUtils.clamp(z * 40 + 0.8, 0, 1))));
  const hand = [0, 1, 2, 3].map((k) => one().translate(0.115, 0, 0).rotateY((k - 1.5) * 0.2)
    .translate(-0.115, k === 1 || k === 2 ? 0.012 : 0, (k - 1.5) * 0.012));
  hand.push(rod([[-0.145, 0.03], [-0.108, 0.04]], [0.011, 0.014], 5, () => tint(0x6e6218)));
  return merged(hand);
}

/** A bunch of grapes lying down, broad end at -x. */
function grapes(rng) {
  const green = rng() < 0.35, parts = [];
  const berry = (x, y, z) => {
    const deep = rng();
    parts.push(turned([[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1]], 6,
      () => (green ? tint(0x86a82a, 0xc3cf5c, deep) : tint(0x2e0f42, 0x71296b, deep)), 0.02).translate(x, y, z));
  };
  [3, 4, 3, 3, 2, 1].forEach((wide, i) => {
    for (let k = 0; k < wide; k++) berry(-0.075 + i * 0.03, rng() * 0.008, (k - (wide - 1) / 2) * 0.033 + (rng() - 0.5) * 0.008);
  });
  [2, 2, 1].forEach((wide, i) => {
    for (let k = 0; k < wide; k++) berry(-0.055 + i * 0.038, 0.028, (k - (wide - 1) / 2) * 0.034);
  });
  parts.push(stalk([-0.09, 0.012], [-0.13, 0.05], 0.005));
  return merged(parts);
}

function melon(rng) {
  const r = 0.102, deep = rng() * 0.3;
  const rings = [[0, -1], [0.44, -0.9], [0.76, -0.65], [0.94, -0.34], [1, 0], [0.94, 0.34], [0.76, 0.65], [0.44, 0.9], [0, 1]];
  // eight dark stripes end to end, one side of the ring in two
  return turned(rings, 16, (x, y, z, i, a) => tint(0x123a0e, 0x5f9230, 0.5 + 0.5 * Math.cos(a * 8) - deep + (speck(x, y, z) - 0.5) * 0.6), r)
    .scale(1, 1.25, 1).rotateZ(Math.PI / 2);
}

function jar(fill, cap) {
  const r = 0.056;
  const glass = turned([[0, 0], [0.95, 0.04], [1, 0.27], [1, 1.72], [0.78, 2.05], [0.78, 2.18], [0, 2.18]], 10, (x, y) => tint(fill).multiplyScalar(0.7 + 3 * y), r);
  const label = turned([[1.02, 0.55], [1.02, 1.24], [1.02, 1.26], [1.02, 1.46]], 10, (x, y, z, i) => tint(i < 2 ? 0xf0e6ca : cap), r);
  const lid = turned([[0, 2.14], [0.88, 2.14], [0.88, 2.52], [0.8, 2.62], [0, 2.62]], 10, () => tint(cap), r);
  return merged([glass, label, lid]);
}

function bottle(cap) {
  const r = 0.041;
  const juice = turned([[0, 0], [0.94, 0.1], [1, 0.5], [1, 3.4], [0.8, 4.1], [0.42, 4.8], [0.4, 5.4], [0, 5.4]], 9, (x, y) => tint(0xe87b06, 0xffa915, y * 6), r);
  const label = turned([[1.03, 1.2], [1.03, 2], [1.03, 2.02], [1.03, 2.7]], 9, (x, y, z, i) => tint(i < 2 ? 0xf7efd8 : 0xef8412), r);
  const top = turned([[0, 5.35], [0.52, 5.35], [0.52, 5.85], [0, 5.9]], 8, () => tint(cap), r);
  return merged([juice, label, top]);
}

/** A crusty loaf lying along x, scored across the top. */
function loaf(long, thick) {
  const n = 18, profile = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * 2 - 1;
    profile.push([i === 0 || i === n ? 0 : thick * Math.pow(1 - s * s * s * s, 0.5), (s * long) / 2]);
  }
  const g = turned(profile, 12, () => tint(0xffffff)).rotateZ(-Math.PI / 2);
  const p = g.attributes.position, col = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), top = y / thick;
    const cut = top > 0.35 && ((((x + z * 0.8) / 0.07) % 1) + 1) % 1 < 0.3;
    if (cut) tint(0xe9c27c);
    else tint(0xc98d3a, 0x87490f, top * 0.9 + (speck(x, y, z) - 0.5) * 0.5);
    col.setXYZ(i, _c.r, _c.g, _c.b);
  }
  return g.scale(1, 0.85, 1).translate(0, thick * 0.85, 0);
}

/** A woven basket with buns in it. */
function basket(rng) {
  const sides = 18, rows = 4, h = 0.085, pos = [], col = [], index = [], parts = [];
  const at = (k, j) => {
    const a = (k / sides) * TAU, r = 0.094 + (0.03 * j) / rows;
    return [Math.sin(a) * r, (h * j) / rows, Math.cos(a) * r];
  };
  const quad = (corners, color, flip) => {
    const n = pos.length / 3;
    for (const c of corners) { pos.push(...c); col.push(color.r, color.g, color.b); }
    index.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((i) => n + i));
  };
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < sides; k++) {
      const corners = [at(k, j), at(k + 1, j), at(k + 1, j + 1), at(k, j + 1)];
      const light = (j + k) % 2 === 0;
      quad(corners, tint(light ? 0xbb873a : 0x74491a), false);
      quad(corners, tint(light ? 0x76521f : 0x4a2f10), true); // the inside
    }
  }
  parts.push(solid(pos, col, index));
  const rim = new THREE.TorusGeometry(0.125, 0.012, 5, sides).rotateX(Math.PI / 2).translate(0, h, 0);
  rim.deleteAttribute('uv');
  tint(0x8a5a22);
  rim.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: rim.attributes.position.count }, () => [_c.r, _c.g, _c.b]).flat(), 3));
  parts.push(rim);
  for (const [x, y, z] of [[-0.047, 0.045, -0.035], [0.05, 0.045, -0.03], [0.002, 0.045, 0.05], [0.004, 0.085, 0.002]]) {
    const brown = rng();
    parts.push(turned([[0, -0.2], [0.8, 0], [1, 0.35], [0.82, 0.85], [0.42, 1.12], [0, 1.18]], 10,
      (px, py) => tint(0xd9a152, 0x9a5a1a, py * 18 + brown * 0.3 - 0.2), 0.047).translate(x, y, z));
  }
  return merged(parts);
}

/** A round lump of one colour: what the goods come to from across the square. */
const blob = (color, wide, high) => turned([[0, 0], [1, 0.3], [0.7, 0.85], [0, 1]], 6, () => tint(color)).scale(wide, high, wide);

let kit;
function models() {
  if (kit) return kit;
  const rng = mulberry32(5);
  const some = (make, n = 5) => Array.from({ length: n }, () => make(rng));
  kit = {
    apple: some(apple), orange: some(orange), pear: some(pear),
    bananas: some(bananas, 3), grapes: some(grapes, 4), melon: some(melon, 3),
    jar: [[0x86101c, 0xc9a24a], [0xd07d0c, 0xa8322a], [0x3b1650, 0xe8e2d2], [0xc98e10, 0x2f6b45]].map(([fill, cap]) => jar(fill, cap)),
    bottle: [bottle(0x2f6b45), bottle(0xf2eee4)],
    loaf: loaf(0.28, 0.07), baguette: loaf(0.37, 0.034),
    basket: some(basket, 2),
    coffee: coffee(), paper: broadsheet(), magazine: magazine(1), chocolate: unwrapped(),
    hotdog: hotdog(), lemonade: lemonadeCup(), pretzel: pretzel(rng),
  };
  return kit;
}

const FAR_COLOR = { apple: 0xa3121a, orange: 0xee820c, pear: 0xaeb52e, bananas: 0xe8c31c, grapes: 0x4a1d55, melon: 0x2c5c1c };

/** One stall's goods: { near, far }, ready to be turned and placed with the stall. */
export function stallWares(rng) {
  const m = models(), near = [], far = [];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const lay = (g, x, y, z, turn = 0, tip = 0, size = 1) => near.push(g.clone().scale(size, size, size).rotateX(tip * (rng() - 0.5)).rotateZ(tip * (rng() - 0.5)).rotateY(turn).translate(x, y, z));
  const off = (by) => (rng() - 0.5) * by;

  // the crates: what the stall sells (apples, pears, oranges for juice) and one thing more
  const crates = ['apple', 'orange', 'pear', pick(['bananas', 'grapes', 'melon'])];
  for (let i = crates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [crates[i], crates[j]] = [crates[j], crates[i]];
  }
  crates.forEach((kind, k) => {
    const cx = -0.9 + k * 0.6, cz = 0.15, top = 1.06;
    // rows across, rows deep, spacing across and deep, height of each layer above the crate
    const [layers, sx, sz] = kind === 'bananas' ? [[[2, 4, 0.03], [2, 3, 0.085]], 0.25, 0.165]
      : kind === 'grapes' ? [[[2, 4, 0.022], [1, 3, 0.078]], 0.235, 0.16]
        : kind === 'melon' ? [[[2, 3, 0.098], [1, 2, 0.24]], 0.262, 0.212]
          : [[[4, 5, 0.06], [3, 4, 0.152], [2, 2, 0.24]], 0.127, 0.128];
    layers.forEach(([nx, nz, high], layer) => {
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          if (layer === 0 && i > 0 && i < nx - 1 && j > 0 && j < nz - 1) continue; // buried: never seen
          const x = cx + (i - (nx - 1) / 2) * sx + off(0.016), z = cz + (j - (nz - 1) / 2) * sz + off(0.016);
          // long things lie side by side; round ones sit any way round
          const long = kind === 'bananas' || kind === 'grapes' || kind === 'melon';
          const turn = long ? (rng() < 0.5 ? 0 : Math.PI) + off(kind === 'grapes' ? 1.3 : 0.5) : rng() * TAU;
          lay(pick(m[kind]), x, top + high, z, turn, long ? 0.18 : 0.7, 0.94 + rng() * 0.12);
        }
      }
    });
    far.push(blob(FAR_COLOR[kind], 0.26, 0.24).scale(1, 1, 1.25).translate(cx, top, cz));
  });

  // the shelf, six places along it
  const shelf = ['jar', 'jar', 'bottle', 'bread', 'bread', 'basket'];
  for (let i = shelf.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shelf[i], shelf[j]] = [shelf[j], shelf[i]];
  }
  let jars = Math.floor(rng() * m.jar.length), loaves = 0;
  shelf.forEach((kind, k) => {
    const x = -1 + k * 0.4, y = 1.35, z = -0.55;
    let color = 0xb9782c;
    if (kind === 'jar') {
      const g = m.jar[jars++ % m.jar.length];
      color = jars % 2 ? 0x86101c : 0xd07d0c;
      for (const [dx, dy, dz] of [[-0.115, 0, 0.05], [0, 0, 0.055], [0.115, 0, 0.05], [-0.058, 0, -0.07], [0.058, 0, -0.07], [0, 0.147, -0.01]]) {
        lay(g, x + dx, y + dy, z + dz, rng() * TAU);
      }
    } else if (kind === 'bottle') {
      const g = pick(m.bottle);
      color = 0xee8a10;
      for (const dz of [-0.075, 0.045]) for (const dx of [-0.105, -0.01, 0.085]) lay(g, x + dx + off(0.012), y, z + dz, rng() * TAU);
    } else if (kind === 'bread') {
      if (loaves++ % 2) for (let b = 0; b < 4; b++) lay(m.baguette, x + off(0.02), y + (b === 3 ? 0.052 : 0), z + (b === 3 ? 0 : (b - 1) * 0.068), off(0.12));
      else for (const dz of [-0.075, 0.07]) lay(m.loaf, x + off(0.03), y, z + dz, off(0.35));
    } else {
      color = 0xa8752f;
      lay(pick(m.basket), x, y, z, rng() * TAU, 0, 1.12);
    }
    far.push(blob(color, 0.15, 0.17).translate(x, y, z));
  });
  return { near: merged(near), far: merged(far), extra: crates.find((kind) => !['apple', 'orange', 'pear'].includes(kind)) };
}

// ------------------------------------------------------------ news kiosks and food carts

/** Colours a ready-made indexed shape all over. */
function painted(g, color) {
  g.deleteAttribute('uv');
  tint(color);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [_c.r, _c.g, _c.b]).flat(), 3));
  return g;
}
const slab = (w, h, d, color, x = 0, y = 0, z = 0) => painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
const card = (w, h, color, x = 0, y = 0, z = 0) => painted(new THREE.PlaneGeometry(w, h).translate(x, y, z), color);
const disc = (r, color, x, y, z) => painted(new THREE.CircleGeometry(r, 14).translate(x, y, z), color);

/** A flat shape facing +z, from corners given anticlockwise. */
function flat(corners, color, z) {
  const pos = corners.flatMap(([x, y]) => [x, y, z]), col = [], index = [];
  tint(color);
  for (let i = 0; i < corners.length; i++) col.push(_c.r, _c.g, _c.b);
  for (let i = 2; i < corners.length; i++) index.push(0, i - 1, i);
  return solid(pos, col, index);
}

/** A takeaway coffee with a sleeve, lidded unless it waits in the stack. */
function coffee(lidded = true) {
  const parts = [
    turned([[0, 0], [0.033, 0], [0.046, 0.11], [0, 0.11]], 12, () => tint(0xf3efe4)),
    turned([[0.0392, 0.028], [0.0438, 0.078]], 12, () => tint(0xa9743c)),
  ];
  if (lidded) parts.push(turned([[0, 0.108], [0.05, 0.108], [0.05, 0.118], [0.04, 0.126], [0.038, 0.134], [0, 0.134]], 12, () => tint(0x2a2522)));
  return merged(parts);
}

/** A steel coffee urn with its tap to the front. */
function urn() {
  return merged([
    turned([[0, 0], [0.105, 0], [0.105, 0.03], [0, 0.03]], 16, () => tint(0x1d1f22)),
    turned([[0, 0.03], [0.095, 0.03], [0.1, 0.05], [0.1, 0.27], [0.084, 0.296], [0.03, 0.31], [0, 0.31]], 16, (x) => tint(0xd5dae0, 0x8b929b, Math.abs(x) * 8)),
    turned([[0, 0.31], [0.022, 0.315], [0.022, 0.335], [0, 0.342]], 8, () => tint(0x1d1f22)),
    slab(0.022, 0.022, 0.05, 0x1d1f22, 0, 0.092, 0.118), slab(0.014, 0.046, 0.014, 0x1d1f22, 0, 0.11, 0.142),
    card(0.082, 0.056, 0x4a2a16, 0, 0.19, 0.1015), disc(0.016, 0xf0e4c8, 0, 0.19, 0.103),
  ]);
}

/** A front page facing +z: name, headline, picture and columns. */
function page(w, h, z) {
  const ink = 0x25262a, parts = [
    card(w * 0.86, h * 0.1, ink, 0, h * 0.39, z), card(w * 0.6, h * 0.022, 0xe6e2d4, 0, h * 0.39, z + 0.001),
    card(w * 0.82, h * 0.05, ink, 0, h * 0.27, z),
    card(w * 0.44, h * 0.27, 0x6f8294, -w * 0.19, h * 0.07, z), card(w * 0.44, h * 0.09, 0x4a5846, -w * 0.19, -h * 0.02, z + 0.001),
  ];
  for (let line = 0; line < 6; line++) parts.push(card(w * 0.34, h * 0.014, 0x77746c, w * 0.23, h * (0.19 - line * 0.045), z));
  for (const x of [-0.27, 0, 0.27]) for (let line = 0; line < 7; line++) parts.push(card(w * 0.23, h * 0.014, 0x77746c, w * x, -h * (0.13 + line * 0.045), z));
  return merged(parts);
}

/** A newspaper held up to read, its front page to the street. */
const broadsheet = () => merged([slab(0.23, 0.3, 0.008, 0xe6e2d4), page(0.23, 0.3, 0.0048)]);

/** A pile of papers lying on the counter. */
function papers(rng) {
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push(slab(0.23, 0.009, 0.3, i % 2 ? 0xd6d2c4 : 0xe6e2d4).rotateY((rng() - 0.5) * 0.09).translate(0, 0.0046 + i * 0.0095, 0));
  parts.push(page(0.23, 0.3, 0).rotateX(-Math.PI / 2).translate(0, 0.0585, 0));
  return merged(parts);
}

const COVERS = [[0xa8231f, 0xf4efe2], [0x1d4e89, 0xf2c230], [0x1f6a4a, 0xf4efe2], [0xe9e4d8, 0xb8232b], [0x2a2b30, 0x59c8e8], [0xd98a1c, 0x23242a]];

/** A magazine stood facing +z: masthead, a picture (a face, a skyline or hills) and two cover lines. */
function magazine(k) {
  const [paper, ink] = COVERS[k % COVERS.length], w = 0.25, h = 0.33, z = 0.0062;
  const parts = [slab(w, h, 0.012, paper), card(w * 0.84, h * 0.14, ink, 0, h * 0.37, z), card(w * 0.84, h * 0.52, 0x8fb4d0, 0, h * 0.02, z)];
  const base = -h * 0.24;
  if (k % 3 === 0) {
    parts.push(flat([[-0.075, base], [0.075, base], [0.045, base + 0.075], [-0.045, base + 0.075]], 0x30343c, z + 0.001), disc(0.04, 0xd9a57c, 0, base + 0.115, z + 0.002),
      flat([[-0.042, base + 0.122], [0.042, base + 0.122], [0.026, base + 0.162], [-0.026, base + 0.162]], 0x3a2416, z + 0.003));
  } else if (k % 3 === 1) {
    [0.07, 0.13, 0.1, 0.155, 0.085].forEach((tall, i) => parts.push(card(w * 0.15, tall, i % 2 ? 0x2c3a4c : 0x44566c, w * 0.166 * (i - 2), base + tall / 2, z + 0.001)));
  } else {
    parts.push(disc(0.024, 0xf6d14a, w * 0.22, base + 0.13, z + 0.001),
      flat([[-w * 0.42, base], [w * 0.2, base], [-w * 0.14, base + 0.11]], 0x3f6e3c, z + 0.002), flat([[-w * 0.05, base], [w * 0.42, base], [w * 0.2, base + 0.085]], 0x2e5330, z + 0.003));
  }
  parts.push(card(w * 0.7, h * 0.045, ink, -w * 0.05, -h * 0.32, z), card(w * 0.5, h * 0.028, ink, -w * 0.15, -h * 0.39, z));
  return merged(parts);
}

/** A wrapped chocolate bar, standing. */
const wrapped = (color) => merged([slab(0.052, 0.13, 0.018, color), slab(0.054, 0.036, 0.019, 0xf1e7cc, 0, 0.012, 0), slab(0.054, 0.007, 0.0195, 0xd8ac3a, 0, -0.016, 0)]);

/** A bar with its wrapper torn down, the squares showing. */
function unwrapped() {
  const parts = [slab(0.064, 0.15, 0.012, 0x4a2412), slab(0.068, 0.062, 0.018, 0x5b2a7a, 0, -0.045, 0), slab(0.069, 0.012, 0.019, 0xc9ced4, 0, -0.011, 0)];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) parts.push(slab(0.026, 0.022, 0.008, 0x5c2e18, (i - 0.5) * 0.03, 0.008 + j * 0.026, 0.0075));
  return merged(parts);
}

/** A cardboard display of bars leaning back, three across and two deep. */
function chocolates(rng) {
  const card1 = 0xb98a52, parts = [slab(0.2, 0.01, 0.14, card1, 0, 0.005, 0), slab(0.2, 0.04, 0.008, card1, 0, 0.02, 0.07), slab(0.008, 0.07, 0.14, card1, -0.1, 0.035, 0), slab(0.008, 0.07, 0.14, card1, 0.1, 0.035, 0)];
  const wrappers = [0x5b2a7a, 0x9a1b1b, 0xc79a2b, 0x1f3f7a];
  for (const [row, z] of [[0, -0.035], [1, 0.03]]) {
    for (let i = 0; i < 3; i++) parts.push(wrapped(wrappers[Math.floor(rng() * wrappers.length)]).rotateX(-0.22).translate((i - 1) * 0.062, 0.072 - row * 0.012, z));
  }
  return merged(parts);
}

const KNOT = [[-0.45, -0.66], [-0.08, -0.24], [0.26, 0.22], [0.56, 0.56], [0.88, 0.5], [1, 0.08], [0.84, -0.46], [0.42, -0.76], [0, -0.82], [-0.42, -0.76], [-0.84, -0.46], [-1, 0.08], [-0.88, 0.5], [-0.56, 0.56], [-0.26, 0.22], [0.08, -0.24], [0.45, -0.66]];

/** A salted pretzel, upright, 13 cm across. */
function pretzel(rng) {
  const half = 0.064, way = new THREE.CatmullRomCurve3(KNOT.map(([u, v], i) => new THREE.Vector3(u * half, v * half, i < 8 ? 0.005 : -0.005)));
  const points = way.getPoints(44), thick = points.map((_, i) => (i === 0 || i === 44 ? 0.004 : 0.0115));
  const parts = [rod(points.map((p) => [p.x, p.y, p.z]), thick, 7, (x, y, z) => tint(0xa85c1c, 0x6e3208, (speck(x, y, z) - 0.3) * 0.8))];
  for (let i = 0; i < 16; i++) {
    const p = way.getPoint((i + 0.3 + rng() * 0.4) / 16);
    parts.push(slab(0.0045, 0.0045, 0.004, 0xf4eedf, p.x + (rng() - 0.5) * 0.006, p.y + (rng() - 0.5) * 0.006, p.z + 0.012));
  }
  return merged(parts);
}

/** A frankfurter in a split roll with a line of mustard, lying along x. */
function hotdog() {
  const roll = () => turned([[0, -0.1], [0.022, -0.092], [0.029, -0.062], [0.03, 0], [0.029, 0.062], [0.022, 0.092], [0, 0.1]], 10,
    (x) => tint(0xd99a48, 0xb4702a, Math.abs(x) * 25)).rotateZ(-Math.PI / 2).scale(1, 0.85, 1);
  const meat = rod([[-0.116, 0], [-0.108, 0], [-0.08, 0], [0, 0], [0.08, 0], [0.108, 0], [0.116, 0]], [0, 0.012, 0.0165, 0.0168, 0.0165, 0.012, 0], 9,
    (x, y, z) => tint(0xb0461f, 0x7c2a12, (speck(x, y, z) - 0.4) * 0.9)).translate(0, 0.03, 0);
  const zig = Array.from({ length: 13 }, (_, i) => [-0.09 + i * 0.015, i % 2 ? 0.008 : -0.008]);
  const mustard = rod(zig, zig.map(() => 0.0036), 5, () => tint(0xf2c010)).rotateX(-Math.PI / 2).translate(0, 0.048, 0);
  return merged([roll().translate(0, 0.022, 0.022), roll().translate(0, 0.022, -0.022), meat, mustard]);
}

/** A cup of lemonade with a straw and a slice on the rim. */
function lemonadeCup() {
  return merged([
    turned([[0, 0], [0.031, 0], [0.042, 0.11], [0, 0.11]], 12, (x, y) => tint(0xf6d63a, 0xfff0a0, y * 5)),
    turned([[0.0428, 0.108], [0.0445, 0.116]], 12, () => tint(0xf4f4f0)),
    rod([[0.004, 0.07], [0.022, 0.18]], [0.004, 0.004], 6, () => tint(0xd02a2a)),
    disc(0.022, 0xf2c81a, -0.032, 0.116, 0.008), disc(0.016, 0xfbeb8a, -0.032, 0.116, 0.009),
  ]);
}

/** A glass dispenser of lemonade with slices floating against the side. */
function dispenser() {
  const parts = [
    turned([[0, 0], [0.108, 0], [0.108, 0.024], [0, 0.024]], 16, () => tint(0x24262a)),
    turned([[0, 0.024], [0.092, 0.024], [0.1, 0.05], [0.1, 0.25], [0.086, 0.272], [0, 0.272]], 16, (x, y) => tint(0xe8b81a, 0xfbe46a, y * 3.4)),
    turned([[0, 0.27], [0.094, 0.27], [0.094, 0.292], [0.024, 0.306], [0.018, 0.32], [0, 0.322]], 16, () => tint(0xb9bfc6)),
    slab(0.024, 0.024, 0.04, 0xb9bfc6, 0, 0.055, 0.115),
  ];
  for (const [x, y] of [[-0.035, 0.19], [0.03, 0.13], [-0.012, 0.09]]) parts.push(disc(0.027, 0xf4c61c, x, y, 0.101 - Math.abs(x) * 0.12), disc(0.02, 0xfdf0a8, x, y, 0.102 - Math.abs(x) * 0.12));
  return merged(parts);
}

const lemon = () => turned([[0, -0.052], [0.012, -0.043], [0.031, -0.024], [0.035, 0], [0.031, 0.024], [0.012, 0.043], [0, 0.052]], 10,
  (x, y, z) => tint(0xf6d21c, 0xd8a80c, (speck(x, y, z) - 0.4) * 0.8)).rotateZ(Math.PI / 2);

const squeeze = (color) => turned([[0, 0], [0.028, 0], [0.031, 0.09], [0.024, 0.125], [0.007, 0.145], [0.003, 0.172], [0, 0.172]], 10, () => tint(color));

/** A news kiosk's goods in its own space (it serves from +z): the counter and both side racks. */
export function kioskWares(rng) {
  const near = [], far = [];
  const lay = (g, x, y, z, turn = 0) => near.push(g.rotateY(turn).translate(x, y, z));
  const top = 1.16;
  lay(urn(), -0.84, top, 1.19);
  for (const [x, z] of [[-0.62, 1.34], [-0.5, 1.21], [-0.42, 1.35], [-0.34, 1.22]]) lay(coffee(), x, top, z, rng() * TAU);
  for (let i = 0; i < 4; i++) lay(coffee(false), -0.64, top + i * 0.022, 1.14);
  for (const x of [-0.11, 0.16]) lay(papers(rng), x, top, 1.23, (rng() - 0.5) * 0.12);
  for (const x of [0.5, 0.75]) lay(chocolates(rng), x, top, 1.21);
  lay(unwrapped().rotateX(-Math.PI / 2).rotateY(1.25), 0.93, top + 0.012, 1.29);
  for (const [color, x, y] of [[0xece8da, -0.84, 0.17], [0x6a3a1c, -0.47, 0.07], [0xd8d4c6, 0.03, 0.03], [0x6a2a6a, 0.63, 0.07]]) far.push(blob(color, 0.15, y).translate(x, top, 1.22));
  let k = Math.floor(rng() * COVERS.length);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 5; i++) {
        k += 1 + Math.floor(rng() * 4);
        const x = side * 1.277, y = 0.81 + row * 0.46, z = -0.66 + i * 0.33;
        lay(magazine(k), x, y, z, (side * Math.PI) / 2);
        far.push(slab(0.012, 0.33, 0.25, COVERS[k % COVERS.length][0], x, y, z));
      }
    }
  }
  return { near: merged(near), far: merged(far) };
}

/** What lies on a food cart, in the cart's own space: hot dogs, pretzels, lemonade. */
export function cartWares() {
  const rng = mulberry32(11), near = [], far = [];
  const lay = (g, x, y, z, turn = 0) => near.push(g.rotateY(turn).translate(x, y, z));
  const top = 1.035;
  lay(slab(0.5, 0.016, 0.42, 0xaeb4ba), -0.56, top + 0.008, 0.02);
  for (const z of [-0.11, 0.02, 0.15]) lay(hotdog(), -0.56, top + 0.016, z, (rng() - 0.5) * 0.12);
  // a rail of pretzels along the front
  for (const x of [-0.24, 0.42]) lay(slab(0.018, 0.29, 0.018, 0x6a4526), x, top + 0.145, 0.33);
  lay(slab(0.68, 0.016, 0.016, 0x6a4526), 0.09, top + 0.28, 0.33);
  for (let i = 0; i < 4; i++) lay(pretzel(rng), -0.15 + i * 0.16, top + 0.212, 0.345);
  lay(dispenser(), 0.69, top, -0.1);
  for (const [x, z, turn] of [[0.56, 0.12, 0.4], [0.65, 0.17, -0.7], [0.6, 0.15, 1.9]]) lay(lemon(), x, top + (turn > 1 ? 0.093 : 0.035), z, turn);
  lay(lemonadeCup(), 0.78, top, 0.14);
  lay(lemonadeCup(), 0.77, top, 0.27, 0.8);
  lay(squeeze(0xc0231c), 0.5, top, 0.25);
  lay(squeeze(0xf0bc10), 0.57, top, 0.29);
  far.push(blob(0xb8702c, 0.22, 0.08).translate(-0.56, top, 0.02), blob(0x8a4a14, 0.3, 0.06).scale(1, 3, 0.2).translate(0.09, top + 0.14, 0.34), blob(0xf0c830, 0.11, 0.32).translate(0.69, top, -0.1));
  // laid out above facing +z; a cart's buyers stand on the pavement, which is its -z side
  return { near: merged(near).rotateY(Math.PI), far: merged(far).rotateY(Math.PI) };
}

// ------------------------------------------------------------ in the hand

// what a buyer holds is the very shape that lay there, under the name the menu gives it
const IN_HAND = {
  apple: 'apple', pear: 'pear', orange: 'orange', bananas: 'bananas', grapes: 'grapes', melon: 'melon', juice: 'bottle', jam: 'jar', loaf: 'loaf',
  coffee: 'coffee', paper: 'paper', magazine: 'magazine', chocolate: 'chocolate', hotdog: 'hotdog', lemonade: 'lemonade', pretzel: 'pretzel',
};
const held = new Map();
let skins;

/** One of them to hold, centred on its middle, or undefined if the stall has no such thing. */
export function wareInHand(name) {
  const kind = IN_HAND[name];
  if (!kind) return undefined;
  if (!held.has(name)) {
    const made = models()[kind], g = (Array.isArray(made) ? made[0] : made).clone();
    g.center();
    if (name === 'melon') g.scale(0.75, 0.75, 0.75); // a small one, for one hand
    held.set(name, g);
  }
  if (!skins) { // duller than on the counter, or the sun on a thing held up to the face blooms
    skins = makeWareMaterial();
    skins.roughness = 0.75;
    skins.color.setScalar(0.65);
  }
  return new THREE.Mesh(held.get(name), skins);
}

/** Skins and crusts: a little gloss, and grain about a centimetre across that fades before it can crawl. */
export function makeWareMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWare;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWare = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWare;
float wareGrain(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= 1.0 + 0.24 * (wareGrain(floor(vWare * 120.0)) - 0.5) * (1.0 - smoothstep(0.4, 1.1, length(fwidth(vWare)) * 120.0));`);
  };
  material.customProgramCacheKey = () => 'wares';
  return material;
}
