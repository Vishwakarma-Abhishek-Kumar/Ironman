import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Everything the street sellers have out: a fruit stall's heaps, pickles, greens and coconuts, a paan
// and juice shop's biscuits, sweet paan, juice, papers and strings of snacks, and a chai stall's kettle,
// glasses, samosas and vada pav. All of it is built here in code, in the seller's own space, as indexed
// geometry with a colour at every corner: one material and no textures. The yellows and pale tones are
// darker than life, or the glow pass sets them off in the sun.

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
 * each corner. Rings run anticlockwise about the way the stack goes, so faces look outward. The same
 * ring given twice makes a sharp edge there, in shape and in colour.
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
    if (low.length === high.length && rings[i][0].every((v, k) => v === rings[i - 1][0][k])) continue;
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

/** Moves every corner a little in or out, for lumps and dents. */
function lumpy(g, by) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (speck(p.getX(i) * 3, p.getY(i) * 3, p.getZ(i) * 3) - 0.5) * by;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Colours what is already made once more: shade(x, y, z) works on the colour that is there. */
function toned(g, shade) {
  const p = g.attributes.position, col = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    _c.fromBufferAttribute(col, i);
    shade(p.getX(i), p.getY(i), p.getZ(i));
    col.setXYZ(i, _c.r, _c.g, _c.b);
  }
  return g;
}

const stalk = (from, to, r = 0.004) => rod([from, to], [r, r * 0.8], 4, () => tint(0x4a2e12));

/** A single leaf, with its own corners for each face so that both are lit. */
function leaf(x, y, size, color = 0x4f8a26) {
  const at = [[x, y, 0], [x + size * 0.5, y + size * 0.12, size * 0.32], [x + size, y + size * 0.05, 0], [x + size * 0.5, y + size * 0.12, -size * 0.32]];
  const pos = [...at, ...at].flat(), col = [];
  tint(color);
  for (let i = 0; i < 8; i++) col.push(_c.r, _c.g, _c.b);
  return solid(pos, col, [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
}

// darker underneath, where the neighbours in a heap would shade it
const under = (y, r) => 0.55 + 0.45 * THREE.MathUtils.clamp(y / r + 0.75, 0, 1);

// ------------------------------------------------------------ fruit and greens

function apple(rng) {
  const r = 0.066, side = rng() * TAU, pale = 0.2 + rng() * 0.7;
  const body = turned([[0, -0.7], [0.36, -0.9], [0.8, -0.68], [1, -0.08], [0.98, 0.36], [0.76, 0.74], [0.38, 0.87], [0, 0.66]], 10,
    (x, y, z, i, a) => tint(0x9c0a16, 0xb8862a, pale * (0.5 - 0.5 * Math.cos(a - side)) + (speck(x, y, z) - 0.6) * 0.45).multiplyScalar(under(y, r)), r);
  return merged([body, stalk([0, r * 0.62], [r * 0.22, r * 1.3]), leaf(r * 0.08, r * 0.92, 0.055)]);
}

/** A mango lying down, its beak at +x: gold, green about the stalk, one cheek red. */
function mango(rng) {
  const r = 0.059, side = rng() * TAU, ripe = rng();
  const g = turned([[0, -1.16], [0.5, -1.04], [0.92, -0.56], [1, 0.02], [0.86, 0.56], [0.5, 1.02], [0, 1.3]], 9, (x, y, z, i, a) => {
    tint(0xae7a08, 0xb98e16, ripe + (speck(x, y, z) - 0.5) * 0.5);
    _c.lerp(_d.set(0x6f7a1c), THREE.MathUtils.clamp(-0.1 - y / r, 0, 1) * (1.1 - ripe * 0.8));
    return _c.lerp(_d.set(0x9a2c10), Math.max(0, Math.cos(a - side)) * 0.65 * (1 - Math.abs(y / r - 0.1) * 0.5));
  }, r);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * 0.86 + (p.getY(i) / r) ** 2 * r * 0.17); // flatter one way, and bent
  g.rotateZ(-Math.PI / 2).rotateX(rng() * TAU).computeVertexNormals();
  return merged([toned(g, (x, y) => _c.multiplyScalar(under(y, r))), stalk([-r * 1.05, 0], [-r * 1.4, r * 0.12])]);
}

function orange(rng) {
  const r = 0.065, deep = rng();
  const body = turned([[0, -0.95], [0.52, -0.84], [0.88, -0.5], [1, 0], [0.88, 0.5], [0.52, 0.84], [0, 0.95]], 9,
    (x, y, z) => tint(0xb84c04, 0xc4760c, deep * 0.7 + (speck(x, y, z) - 0.5) * 0.4).multiplyScalar(under(y, r)), r);
  return merged([body, turned([[0, 0.93], [0.17, 0.95], [0.08, 1.02], [0, 1.02]], 5, () => tint(0x55661c), r)]);
}

function guava(rng) {
  const r = 0.06, ripe = rng();
  const body = lumpy(turned([[0, -0.94], [0.5, -0.88], [0.9, -0.48], [1, 0], [0.88, 0.5], [0.56, 0.86], [0.2, 1]], 9,
    (x, y, z) => tint(0x6f8a2a, 0xa09c3e, ripe * 0.9 + (speck(z, x, y) - 0.5) * 0.35).multiplyScalar(under(y, r)), r), 0.045);
  // the dry crown the flower left
  return merged([body, turned([[0.2, 0.97], [0.27, 1.09], [0, 0.99]], 6, (x, y, z, i) => tint(i === 1 ? 0x6a5a2c : 0x33291a), r)]);
}

function pomegranate(rng) {
  const r = 0.066, side = rng() * TAU, pale = rng();
  const body = turned([[0, -0.92], [0.55, -0.84], [0.93, -0.46], [1, 0.04], [0.86, 0.54], [0.5, 0.88], [0.2, 0.98]], 10,
    (x, y, z, i, a) => tint(0x861616, 0xb05a2c, pale * (0.45 - 0.45 * Math.cos(a - side)) + (speck(x, y, z) - 0.6) * 0.5).multiplyScalar(under(y, r)), r);
  return merged([body, turned([[0.2, 0.96], [0.15, 1.14], [0.3, 1.38], [0, 1.08]], 6, (x, y, z, i) => tint(i === 2 ? 0xa86a34 : 0x7a2a18), r)]);
}

/** One cut across to show the seeds, its face up. */
function cutPomegranate() {
  const r = 0.066;
  return turned([[0, -0.92], [0.55, -0.84], [0.93, -0.46], [1, 0], [1, 0], [0.86, 0.02], [0.58, 0.07], [0.3, 0.06], [0, 0.07]], 12, (x, y, z, i, a) => (i < 4 ? tint(0x861616, 0x9c4a24, speck(x, y, z) * 0.6)
    : i === 4 || Math.round((a / TAU) * 12) % 4 === 0 ? tint(0xb09468) : tint(0x6e0a16, 0xa82430, speck(z, y, x))), r);
}

/** A hand of small bananas, stalk end at -x. */
function bananas(rng) {
  const line = [], n = 6;
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1) - 0.5;
    line.push([s * 0.2, s * s * 0.22 - 0.012]);
  }
  const ripe = rng();
  const one = () => rod(line, [0.009, 0.02, 0.026, 0.026, 0.019, 0.006], 6, (x, y, z, i) => (i === n - 1 ? tint(0x3a2a10)
    : tint(0xb98408, 0x7f8a1c, i === 0 ? 0.9 : i === 1 ? 0.5 : (1 - ripe) * 0.35).lerp(_d.set(0x5a3a10), speck(x, y, z) > 0.84 ? 0.5 : 0)
      .multiplyScalar(0.8 + 0.2 * THREE.MathUtils.clamp(z * 40 + 0.8, 0, 1))));
  const hand = [0, 1, 2, 3, 4].map((k) => one().translate(0.1, 0, 0).rotateY((k - 2) * 0.2)
    .translate(-0.1, k === 0 || k === 4 ? 0 : 0.012, (k - 2) * 0.012));
  hand.push(rod([[-0.13, 0.034], [-0.09, 0.044]], [0.012, 0.016], 5, () => tint(0x55501a)));
  return merged(hand);
}

function melon(rng) {
  const r = 0.102, deep = rng() * 0.3;
  const rings = [[0, -1], [0.44, -0.9], [0.76, -0.65], [0.94, -0.34], [1, 0], [0.94, 0.34], [0.76, 0.65], [0.44, 0.9], [0, 1]];
  // eight dark stripes end to end, one side of the ring in two
  return turned(rings, 16, (x, y, z, i, a) => tint(0x123a0e, 0x5f8a30, 0.5 + 0.5 * Math.cos(a * 8) - deep + (speck(x, y, z) - 0.5) * 0.6), r)
    .scale(1, 1.25, 1).rotateZ(Math.PI / 2);
}

/** Half a melon, its red face up. */
function cutMelon() {
  const r = 0.102, parts = [turned([[0, -1.1], [0.5, -0.92], [0.82, -0.58], [1, 0], [1, 0], [0.92, 0.01], [0.92, 0.01], [0.84, 0.012], [0.4, 0.02], [0, 0.02]], 16,
    (x, y, z, i, a) => (i < 4 ? tint(0x123a0e, 0x5f8a30, 0.5 + 0.5 * Math.cos(a * 8)) : i < 6 ? tint(0xa9b07a) : i === 6 ? tint(0xb56a58) : tint(0xa82018, 0x8e1410, speck(x, y, z))), r)];
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4, far = (0.3 + (k % 3) * 0.2) * r;
    parts.push(card(0.005, 0.01, 0x1c100c).rotateX(-Math.PI / 2).rotateY(a).translate(Math.sin(a) * far, r * 0.024, Math.cos(a) * far));
  }
  return merged(parts);
}

/** A tender green coconut, faintly three-sided; `open` has its top cut to a pale point, ready to drink. */
function coconut(rng, open = false) {
  const r = 0.092, deep = rng(), three = rng() * TAU;
  const profile = [[0, -1.04], [0.5, -0.96], [0.9, -0.52], [1, 0], [0.9, 0.52], [0.62, 0.88], ...(open ? [[0.62, 0.88], [0.27, 1.2], [0.27, 1.2], [0, 1.2]] : [[0.24, 1.08], [0, 1.1]])];
  const g = turned(profile, 12, (x, y, z, i) => (i < 6 ? tint(0x3f5c1c, 0x7f8a34, deep * 0.6 + (speck(x, y, z) - 0.4) * 0.5).multiplyScalar(under(y, r))
    : open ? (i < 8 ? tint(0xa39468, 0x8a8a4a, speck(x, y, z) * 0.8) : tint(0xb8ae94)) : tint(0x6a4c22)), r);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + 0.06 * Math.cos(3 * Math.atan2(p.getX(i), p.getZ(i)) + three);
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return open ? merged([g, rod([[0, 0.09], [0.022, 0.185]], [0.0045, 0.0045], 6, () => tint(0xa82a22))]) : g;
}

function cucumber(rng) {
  const ripe = rng() * 0.5;
  return rod([[-0.105, 0.004], [-0.095, 0.002], [-0.05, 0], [0, -0.002], [0.05, 0], [0.095, 0.004], [0.108, 0.006]], [0, 0.012, 0.0185, 0.0195, 0.0185, 0.0125, 0], 8,
    (x, y, z) => tint(0x24481a, 0x7f9444, ripe * 0.5 + (Math.round((Math.atan2(y, z) / TAU) * 8) % 2 ? 0.45 : 0) + Math.max(0, x) * 2));
}

/** A tied bunch of coriander lying down, its leaves to the front. */
function herbs(rng) {
  const parts = [turned([[0, -0.03], [0.034, -0.008], [0.03, 0.018], [0, 0.034]], 7, () => tint(0x1c3a12)),
    rod([[-0.05, 0], [0.05, 0]], [0.02, 0.014], 6, (x) => tint(0x8a8f52, 0x4c6a28, x * 8 + 0.4)).rotateY(Math.PI / 2).translate(0, -0.008, -0.055)];
  for (let k = 0; k < 13; k++) { // sprays all round and over the top
    parts.push(leaf(0.018, 0, 0.042 + rng() * 0.014, [0x3f6a1e, 0x567e2a, 0x2f5418][k % 3]).rotateX(rng() - 0.5).rotateZ(0.15 + rng() * 1.1).rotateY(k * 2.4));
  }
  return merged(parts);
}

/** A woven basket; what is in it stands from about y = 0.05 to its rim at 0.085. */
function basket() {
  const sides = 16, rows = 4, h = 0.085, pos = [], col = [], index = [];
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
      quad(corners, tint(light ? 0xa87a38 : 0x74491a), false);
      if (j === rows - 1) quad(corners, tint(light ? 0x76521f : 0x4a2f10), true); // the inside, as far down as is seen
    }
  }
  return merged([solid(pos, col, index), painted(new THREE.TorusGeometry(0.125, 0.012, 4, sides).rotateX(Math.PI / 2).translate(0, h, 0), 0x8a5a22)]);
}

/** Cucumbers in a basket, a little coriander tucked in at the back. */
function greens(rng) {
  const parts = [basket(), herbs(rng).translate(-0.045, 0.098, -0.055), herbs(rng).rotateY(0.5).translate(0.05, 0.096, -0.058)];
  [[0.012, 0.075, 0.07, 0.05], [0, 0.078, 0.03, -0.08], [-0.01, 0.08, -0.012, 0.1], [0.008, 0.108, 0.05, 0.12], [-0.004, 0.11, 0.012, -0.1]]
    .forEach(([x, y, z, turn]) => parts.push(cucumber(rng).rotateY(turn).translate(x, y, z)));
  return merged(parts);
}

// ------------------------------------------------------------ jars, glasses and pans

const GLASS = 0x86908c, CLEAR = 0xa7aba2;
// the bright streak a round glass has down one side
const streak = (a) => _c.lerp(_d.set(0xb9b8ac), Math.max(0, Math.cos(a - 0.75)) ** 14 * 0.55);
// steel and aluminium: light and dark standing round it, as the street does in the real thing
const steel = (a, dark = 0) => tint(0x4a5058, 0xa3a9ae, 0.5 + 0.5 * Math.cos(a * 3 + 0.9) - dark);

/** A jar of pickle in oil under a screw lid, with a small label. */
function pickle([fill, lump, cap]) {
  const r = 0.056;
  const body = turned([[0, 0], [0.95, 0.04], [1, 0.27], [1, 0.75], [1, 1.25], [1, 1.72], [0.78, 2.05], [0.78, 2.18]], 9,
    (x, y, z, i, a) => { tint(fill, lump, i > 5 ? 0 : (speck(x, y, z) - 0.25) * 1.3).multiplyScalar(0.75 + 2.4 * y); return streak(a); }, r);
  const label = turned([[1.02, 0.6], [1.02, 1.05], [1.02, 1.05], [1.02, 1.22]], 9, (x, y, z, i) => tint(i < 2 ? 0xb5ac94 : cap), r);
  return merged([body, label, turned([[0.88, 2.14], [0.88, 2.52], [0.8, 2.62], [0, 2.62]], 9, () => tint(cap), r)]);
}

/** The old glazed crock for pickle, a red cloth tied over its mouth. */
function crock() {
  const r = 0.056;
  return merged([
    turned([[0, 0], [0.78, 0], [0.98, 0.4], [1.02, 0.95], [1.02, 0.95], [0.95, 1.45], [0.62, 1.85], [0.6, 2]], 12, (x, y, z, i, a) => { tint(i < 4 ? 0x5a3418 : 0xa99c80).multiplyScalar(0.8 + y * 2); return streak(a); }, r),
    turned([[0.8, 1.86], [0.68, 2.02], [0.72, 2.12], [0.5, 2.3], [0, 2.34]], 12, (x, y, z, i, a) => tint((Math.round((a / TAU) * 12) + i) % 2 ? 0x8e1f1a : 0xa88e78), r),
  ]);
}

const FILLS = { biscuit: [0x9a6630, 0x5e3a16], rusk: [0xa5672a, 0x7c4214], khari: [0xb08a50, 0x865c28], toffee: [0xa02a20, 0x2c6a48], cashew: [0xab8a5c, 0x7c5a30], chilli: [0x8a1c12, 0xa8660e] };

/** A shopkeeper's glass jar, full to the shoulder: biscuits stacked in rounds, or sweets as they fell. */
function jar(kind, cap, layers = 5, sides = 8) {
  const [pale, dark] = FILLS[kind], stacked = kind === 'biscuit' || kind === 'rusk', r = 0.056, rings = [[0, 0], [0.95, 0.03]];
  for (let i = 0; i <= layers * 2; i++) rings.push([i % 2 && stacked ? 0.93 : 1, 0.15 + (i / (layers * 2)) * 2.35]);
  rings.push([1, 2.5], [0.98, 2.75], [0.74, 2.98]);
  const full = rings.length - 3;
  const body = turned(rings, sides, (x, y, z, i, a) => {
    if (i >= full) tint(GLASS);
    else tint(pale, dark, stacked ? (i % 2 ? 0.9 : 0.05) + (speck(x, y, z) - 0.5) * 0.3 : speck(x, y, z) * 1.1).multiplyScalar(0.72 + y * 1.8);
    return streak(a);
  }, r);
  return merged([body, turned([[0.8, 2.94], [0.8, 3.22], [0.72, 3.32], [0, 3.34]], sides, () => tint(cap), r)]);
}

/** A glass of something, ribbed as chai glasses are, wider at the lip. */
function glassful(r, h, drink, froth, sides = 12, straw = 0) {
  const wide = (k) => r * (0.78 + 0.22 * k), full = 0.84;
  const g = turned([[0, 0], [wide(0), 0], [wide(0.08), h * 0.08], [wide(0.08), h * 0.08], [wide(full), h * full], [wide(full), h * full], [r, h], [r * 0.92, h], [wide(full) * 0.94, h * full], [wide(full) * 0.94, h * full], [0, h * full]], sides,
    (x, y, z, i, a) => {
      if (i > 8) return tint(froth);
      if (i < 3 || i > 4) tint(GLASS, CLEAR, i === 6 ? 1 : 0);
      else tint(drink).multiplyScalar(Math.round((a / TAU) * sides) % 2 ? 1 : 0.72);
      return streak(a);
    });
  return straw ? merged([g, rod([[0.004, h * 0.7], [r * 0.8, h * 1.5]], [0.004, 0.004], 5, () => tint(straw))]) : g;
}
const chai = () => glassful(0.031, 0.086, 0x94541f, 0xa06a34);
const juice = (color = 0xb8560a, froth = 0xbd7a22) => glassful(0.034, 0.118, color, froth, 10, 0xa82a22);

/** The big aluminium kettle, sooty below, spout at +x. */
function kettle() {
  const soot = (y) => THREE.MathUtils.clamp(0.75 - y * 9, 0, 0.75), black = () => tint(0x1c1a19);
  return merged([
    turned([[0, 0], [0.108, 0], [0.13, 0.03], [0.133, 0.07], [0.118, 0.118], [0.082, 0.15], [0.074, 0.156], [0.074, 0.156], [0.08, 0.164], [0.05, 0.182], [0.012, 0.188], [0.018, 0.204], [0.01, 0.214], [0, 0.215]], 14,
      (x, y, z, i, a) => (i > 9 ? black() : steel(a, i === 6 ? 0.8 : 0).lerp(_d.set(0x241f1b), soot(y)))),
    rod([[0.1, 0.05], [0.155, 0.075], [0.185, 0.125], [0.222, 0.158]], [0.034, 0.026, 0.017, 0.013], 8, (x, y, z) => steel(Math.atan2(z, y - 0.09))),
    rod([[-0.105, 0.125], [-0.098, 0.205], [-0.055, 0.262], [0.055, 0.262], [0.098, 0.205], [0.105, 0.125]], [0.0055, 0.0055, 0.0055, 0.0055, 0.0055, 0.0055], 5, () => tint(0x767a7c)),
    rod([[-0.05, 0.262], [0.05, 0.262]], [0.0135, 0.0135], 7, () => tint(0x3c2414)),
  ]);
}

/** A pan of tea and milk on the boil, the ladle standing in it. */
function pan() {
  return merged([
    turned([[0, 0], [0.1, 0], [0.112, 0.02], [0.114, 0.1], [0.128, 0.104], [0.128, 0.11], [0.108, 0.108], [0.107, 0.084], [0.107, 0.084], [0.07, 0.087], [0, 0.084]], 14,
      (x, y, z, i, a) => (i < 8 ? steel(a, i === 7 ? 0.5 : 0).lerp(_d.set(0x241f1b), THREE.MathUtils.clamp(0.6 - y * 9, 0, 0.6)) : tint(0x9a6232, 0xb08a5c, i === 9 ? speck(x, y, z) : 0.15))),
    rod([[0.03, 0.07], [0.115, 0.215]], [0.005, 0.005], 5, () => tint(0x8d9090)),
  ]);
}

/** A gas ring on a low iron frame, h high. */
const burner = (h = 0.062) => merged([
  ...[-1, 1].flatMap((s) => [slab(0.21, 0.012, 0.014, 0x26282b, 0, h - 0.006, s * 0.062), slab(0.014, 0.012, 0.21, 0x26282b, s * 0.062, h - 0.012, 0)]),
  ...[-1, 1].flatMap((s) => [-1, 1].map((t) => slab(0.014, h, 0.014, 0x26282b, s * 0.1, h / 2, t * 0.062))),
  turned([[0.05, 0.012], [0.05, 0.03], [0.03, 0.034], [0, 0.034]], 10, (x, y, z, i) => tint(i === 1 ? 0x2a4c84 : 0x3a3226)),
]);

const plate = (r, color = 0) => turned([[0, 0], [r * 0.8, 0], [r, 0.011], [r * 0.98, 0.013], [r * 0.8, 0.005], [0, 0.005]], 14, (x, y, z, i, a) => (color && i > 3 ? tint(color) : steel(a, i > 3 ? 0.25 : 0)));
const bowl = (r, h, inside) => turned([[0, 0], [r * 0.7, 0], [r, h], [r * 0.93, h], [r * 0.88, h * 0.78], [r * 0.88, h * 0.78], [0, h * 0.8]], 12, (x, y, z, i, a) => (i > 4 ? tint(inside) : steel(a)));

// ------------------------------------------------------------ hot snacks and sweets

/** A samosa: a plump three-cornered parcel, blistered, darker along its seams. */
function samosa(rng) {
  const rings = [[0, 0], [0.8, 0], [1, 0.14], [0.9, 0.46], [0.6, 0.9], [0.24, 1.2], [0, 1.27]].map(([r, y]) => (r === 0 ? [[0, y * 0.049, 0]] : Array.from({ length: 9 }, (_, k) => {
    const a = (k / 9) * TAU, out = (k % 3 ? 0.84 : 1.14) * r * 0.047;
    return [Math.sin(a) * out, y * 0.049, Math.cos(a) * out];
  })));
  const brown = rng() * 0.35;
  return lumpy(skin(rings, (x, y, z, i, a) => tint(0xa1743a, 0x653a18, brown + (Math.round((a / TAU) * 9) % 3 ? 0 : 0.4) + (speck(x, y, z) - 0.5) * 0.6)), 0.06);
}

/** Vada pav: a tall square roll, cut nearly through and gaping at the front round a spiced potato fritter, a fried chilli on top. */
function vadaPav(rng) {
  const brown = rng() * 0.25;
  const half = (profile, shade) => {
    const g = turned(profile, 8, shade), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { // a pav bakes against its neighbours and comes out square
      const k = 1 - 0.15 * Math.cos(4 * Math.atan2(p.getX(i), p.getZ(i)));
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  return merged([
    half([[0, 0], [0.043, 0], [0.047, 0.006], [0.047, 0.026], [0.047, 0.026], [0, 0.028]], (x, y, z, i) => (i < 2 ? tint(0x7c4c22) : tint(0xa88e60, 0x94764a, speck(x, y, z) * 0.6))),
    lumpy(turned([[0, -0.017], [0.026, -0.012], [0.035, 0], [0.026, 0.013], [0, 0.017]], 9, (x, y, z) => tint(0xa87618, 0x71420f, speck(x, y, z)), 1), 0.12).translate(0, 0.036, 0.016),
    // the upper half, flat on top and brown, hinged at the back
    half([[0, 0], [0.047, 0], [0.047, 0], [0.047, 0.018], [0.047, 0.018], [0.045, 0.032], [0.034, 0.037], [0, 0.038]], (x, y, z, i) => (i < 4 ? tint(0xa88e60, 0x94764a, speck(x, y, z) * 0.6) : tint(0x7c4c22, 0x5a2e10, brown + (i > 5 ? 0.35 : 0))))
      .translate(0, 0, 0.044).rotateX(-0.26).translate(0, 0.031, -0.044),
    rod([[-0.036, 0.004], [0.004, 0], [0.042, 0.003]], [0.0035, 0.0055, 0], 5, () => tint(0x3c5a1c)).rotateX(-0.26).rotateY(0.5).translate(0, 0.081, 0.004), // a fried chilli on top
  ]);
}

/** A sweet paan: the leaf folded to a three-cornered parcel, pinned with a cherry. */
function paan() {
  return merged([
    turned([[0, 0], [0.036, 0.001], [0.036, 0.001], [0.028, 0.016], [0.006, 0.032], [0, 0.032]], 3, (x, y, z, i) => tint(0x1f4a14, 0x4a7426, i > 3 ? 0.9 : i * 0.12)),
    turned([[0, 0.028], [0.0085, 0.035], [0.007, 0.042], [0, 0.045]], 6, () => tint(0x9a1420)),
  ]);
}

const biscuit = () => turned([[0, 0], [0.03, 0], [0.034, 0.004], [0.031, 0.009], [0, 0.0105]], 12, (x, y, z, i, a) => tint(0xa2702f, 0x74451a, i === 4 ? 0 : i === 3 ? 0.15 : 0.5 + 0.3 * (Math.round((a / TAU) * 12) % 2)));

/** Coils of fried batter soaked in syrup, upright, 12 cm across. */
function jalebi() {
  const points = [], thick = [], n = 58;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU * 3.1, r = 0.011 + 0.047 * (i / n) + Math.sin(a * 1.37) * 0.004;
    points.push([Math.cos(a) * r, Math.sin(a) * r, Math.sin(a * 2.1) * 0.0035]);
    thick.push(i === 0 || i === n ? 0.003 : 0.0068 + speck(i, 1, 2) * 0.0015);
  }
  points.push([0.012, 0.012, 0.007], [-0.034, -0.022, 0.006]); // and one stroke back across
  thick.push(0.006, 0.003);
  return rod(points, thick, 6, (x, y, z) => tint(0xb0480a, 0xbc7010, speck(x, y, z)));
}

function gulabJamun() {
  const ball = (x, y, z) => turned([[0, -1], [0.7, -0.7], [1, 0], [0.7, 0.7], [0, 1]], 10, (px, py, pz) => tint(0x3c1608, 0x6e2e10, speck(px, py, pz) * 0.6 + py * 12), 0.021).translate(x, y, z);
  return merged([bowl(0.058, 0.04, 0x7c4312), ball(-0.022, 0.04, 0.012), ball(0.023, 0.041, 0.01), ball(0, 0.042, -0.025), ball(0.001, 0.066, 0.004)]);
}

/** A dosa rolled over its potato filling, with sambar and coconut chutney, on a steel plate. */
function dosa() {
  const roll = rod([[-0.135, 0], [-0.13, 0], [-0.06, 0], [0, 0], [0.06, 0], [0.13, 0], [0.135, 0]], [0.018, 0.026, 0.028, 0.029, 0.028, 0.026, 0.018], 12,
    (x, y, z) => tint(0xb07a2c, 0x7a3a0e, (speck(x, y, z) - 0.3) * 1.2)).scale(1, 0.72, 1.15);
  return merged([plate(0.115), roll.rotateY(0.2).translate(0, 0.026, -0.012), bowl(0.026, 0.026, 0x94400e).translate(-0.045, 0.006, 0.062), bowl(0.026, 0.026, 0xb4b09c).translate(0.02, 0.006, 0.07)]);
}

function idli() {
  const one = (x, y, z) => turned([[0, -0.011], [0.026, -0.008], [0.036, 0.002], [0.027, 0.012], [0, 0.0145]], 12, (px, py, pz) => tint(0xb9b39f, 0xa49d86, speck(px, py, pz) * 0.7)).translate(x, y, z);
  return merged([plate(0.1), one(-0.038, 0.018, -0.022), one(0.034, 0.018, -0.03), one(-0.002, 0.036, -0.028), bowl(0.032, 0.03, 0x94400e).translate(0.014, 0.006, 0.05), bowl(0.02, 0.02, 0x5c7434).translate(-0.05, 0.006, 0.045)]);
}

/** Filter coffee: a steel tumbler standing in its wide dish. */
const coffee = () => merged([
  turned([[0, 0], [0.04, 0], [0.05, 0.032], [0.056, 0.033], [0.046, 0.03], [0.038, 0.004], [0, 0.004]], 14, (x, y, z, i, a) => steel(a, i > 3 ? 0.35 : 0)),
  turned([[0, 0.004], [0.027, 0.004], [0.033, 0.088], [0.038, 0.09], [0.031, 0.089], [0.03, 0.08], [0.03, 0.08], [0.018, 0.084], [0, 0.085]], 14, (x, y, z, i, a) => (i > 5 ? tint(0x8a5a30, 0xb09468, i === 8 ? 0.2 : speck(x, y, z)) : steel(a + 1))),
]);

/** Peanuts set in jaggery, broken off in a slab. */
function chikki() {
  const parts = [slab(0.13, 0.095, 0.013, 0x7a3c0c)];
  for (let k = 0; k < 20; k++) parts.push(turned([[0, -1.3], [0.9, -0.5], [0.9, 0.5], [0, 1.3]], 5, () => tint(0xa06a2c, 0x8a4a18, speck(k, 3, 1)), 0.0095).rotateZ(k * 1.9).translate(((k % 5) - 2) * 0.026 + (speck(k, 1, 7) - 0.5) * 0.008, (Math.floor(k / 5) - 1.5) * 0.023, 0.006));
  return merged(parts);
}

// ------------------------------------------------------------ the fruit stall

/** A round lump of one colour: what the goods come to from across the square. */
const blob = (color, wide, high) => turned([[0, 0], [1, 0.3], [0.7, 0.85], [0, 1]], 6, () => tint(color)).scale(wide, high, wide);

let kit;
function models() {
  if (kit) return kit;
  const rng = mulberry32(5);
  const some = (make, n = 5) => Array.from({ length: n }, () => make(rng));
  kit = {
    mango: some(mango, 6), orange: some(orange), guava: some(guava),
    bananas: some(bananas, 3), pomegranate: some(pomegranate), melon: some(melon, 3),
    coconut: [coconut(rng), coconut(rng), coconut(rng), coconut(rng, true)],
    pickle: [[0x7e2606, 0xa8620c, 0x8e1f1a], [0x6e1408, 0x9a3c10, 0x9a6a10], [0x6a5a10, 0x9a8a2c, 0x2a6040]].map(pickle), crock: crock(),
    greens: some(greens, 2), herbs: some(herbs, 3),
    cut: { pomegranate: cutPomegranate(), melon: cutMelon() },
  };
  return kit;
}

const FAR_COLOR = { mango: 0xb26c0c, orange: 0xb85e08, guava: 0x86963a, bananas: 0xb08410, pomegranate: 0x8c241a, melon: 0x2c5c1c };

let stalls = 0; // so that neighbours differ in their fourth crate

/**
 * One stall's goods: { near, far, extra, crates }, ready to be turned and placed with the stall.
 * `extra` is the one crate that differs from stall to stall, `crates` all four from left to right.
 */
export function stallWares(rng) {
  const m = models(), near = [], far = [];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const lay = (g, x, y, z, turn = 0, tip = 0, size = 1) => near.push(g.clone().scale(size, size, size).rotateX(tip * (rng() - 0.5)).rotateZ(tip * (rng() - 0.5)).rotateY(turn).translate(x, y, z));
  const off = (by) => (rng() - 0.5) * by;

  // the crates: what every stall sells (mangoes, guavas, oranges) and one thing more
  const crates = ['mango', 'orange', 'guava', ['melon', 'pomegranate', 'bananas'][stalls++ % 3]];
  for (let i = crates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [crates[i], crates[j]] = [crates[j], crates[i]];
  }
  crates.forEach((kind, k) => {
    const cx = -0.9 + k * 0.6, cz = 0.15, top = 1.06;
    // rows across, rows deep and the height of each layer above the crate; then the spacing across and deep
    const [layers, sx, sz] = kind === 'bananas' ? [[[2, 4, 0.03], [2, 3, 0.085], [1, 2, 0.14]], 0.25, 0.155]
      : kind === 'melon' ? [[[2, 3, 0.098], [1, 2, 0.24]], 0.262, 0.212]
        : [[[4, 5, 0.056], [3, 4, 0.15], [2, 3, 0.236], [1, 2, 0.316]], 0.127, 0.124]; // heaped to a ridge
    layers.forEach(([nx, nz, high], layer) => {
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          if (i > 0 && i < nx - 1 && j > 0 && j < nz - 1) continue; // buried: never seen
          if (layer && layer < layers.length - 1 && nx === 2 && j === 1) continue; // under the ridge
          const x = cx + (i - (nx - 1) / 2) * sx + off(0.016), z = cz + (j - (nz - 1) / 2) * sz + off(0.016);
          // one cut open at the front of the heap, its face tipped to the street
          if (m.cut[kind] && layer === layers.length - 1 && j === nz - 1) {
            near.push(m.cut[kind].clone().rotateX(0.75).rotateY(off(0.5)).translate(x, top + high, z));
            continue;
          }
          // long things lie side by side; round ones sit any way round
          const long = kind === 'bananas' || kind === 'melon';
          const turn = long ? (rng() < 0.5 ? 0 : Math.PI) + off(0.5) : rng() * TAU;
          lay(pick(m[kind]), x, top + high, z, turn, long ? 0.18 : 0.7, 0.94 + rng() * 0.12);
        }
      }
    });
    far.push(blob(FAR_COLOR[kind], 0.27, kind === 'bananas' ? 0.2 : 0.38).scale(1, 1, 1.25).translate(cx, top, cz));
  });

  // the shelf, six places along it
  const shelf = ['pickle', 'pickle', 'crock', 'greens', 'greens', 'herbs'];
  for (let i = shelf.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shelf[i], shelf[j]] = [shelf[j], shelf[i]];
  }
  let jars = Math.floor(rng() * m.pickle.length);
  shelf.forEach((kind, k) => {
    const x = -1 + k * 0.4, y = 1.35, z = -0.55;
    if (kind === 'pickle') {
      const g = m.pickle[jars++ % m.pickle.length];
      for (const [dx, dy, dz] of [[-0.115, 0, 0.05], [0, 0, 0.055], [0.115, 0, 0.05], [-0.058, 0, -0.07], [0.058, 0, -0.07], [0, 0.147, -0.01]]) lay(g, x + dx, y + dy, z + dz, rng() * TAU);
    } else if (kind === 'crock') {
      for (const [dx, dz, size] of [[-0.09, 0.02, 1.25], [0.075, 0.03, 1.1], [0.01, -0.09, 1.3]]) lay(m.crock, x + dx, y, z + dz, rng() * TAU, 0, size);
    } else if (kind === 'greens') {
      lay(pick(m.greens), x, y, z, off(0.6), 0, 1.12);
    } else {
      for (const [dx, dy, dz] of [[-0.12, 0.045, 0.06], [0, 0.045, 0.07], [0.12, 0.045, 0.06], [-0.06, 0.11, 0], [0.06, 0.11, 0]]) lay(pick(m.herbs), x + dx, y + dy, z + dz, off(0.5), 0.2, 1.6);
    }
    far.push(blob({ pickle: 0x7e3408, crock: 0x8a6e4c, greens: 0x4a5c24, herbs: 0x3c5c1e }[kind], 0.15, 0.2).translate(x, y, z));
  });

  // tender coconuts heaped on the boxes at the side, one cut ready
  [[-1.75, 0.82, -0.36], [-1.52, 0.82, -0.35], [-1.74, 0.82, -0.15], [-1.51, 0.82, -0.14], [-1.63, 0.955, -0.25]]
    .forEach(([x, y, z], k) => lay(k === 4 ? m.coconut[3] : pick(m.coconut.slice(0, 3)), x, y, z, rng() * TAU, k === 4 ? 0.2 : 1.6));
  far.push(blob(0x55702a, 0.24, 0.3).translate(-1.63, 0.73, -0.25));
  return { near: merged(near), far: merged(far), extra: crates.find((kind) => !['mango', 'orange', 'guava'].includes(kind)), crates };
}

// ------------------------------------------------------------ paan shops and chai stalls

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

/** A front page facing +z: name, headline, picture and columns. */
function page(w, h, z) {
  const ink = 0x25262a, parts = [
    card(w * 0.86, h * 0.1, 0x7a1a16, 0, h * 0.39, z), card(w * 0.6, h * 0.022, 0xc2bdae, 0, h * 0.39, z + 0.001),
    card(w * 0.82, h * 0.05, ink, 0, h * 0.27, z),
    card(w * 0.44, h * 0.27, 0x6f8294, -w * 0.19, h * 0.07, z), card(w * 0.44, h * 0.09, 0x4a5846, -w * 0.19, -h * 0.02, z + 0.001),
  ];
  for (let line = 0; line < 6; line++) parts.push(card(w * 0.34, h * 0.014, 0x6c6962, w * 0.23, h * (0.19 - line * 0.045), z));
  for (const x of [-0.27, 0, 0.27]) for (let line = 0; line < 7; line++) parts.push(card(w * 0.23, h * 0.014, 0x6c6962, w * x, -h * (0.13 + line * 0.045), z));
  return merged(parts);
}

/** A newspaper held up to read, its front page to the street. */
const broadsheet = () => merged([slab(0.23, 0.3, 0.008, 0xc2bdae), page(0.23, 0.3, 0.0048)]);

/** A pile of papers lying on the counter. */
function papers(rng) {
  const parts = [];
  for (let i = 0; i < 5; i++) parts.push(slab(0.23, 0.0105, 0.3, i % 2 ? 0xb0ab9c : 0xc2bdae).rotateY((rng() - 0.5) * 0.09).translate(0, 0.0053 + i * 0.011, 0));
  parts.push(page(0.23, 0.3, 0).rotateX(-Math.PI / 2).translate(0, 0.0565, 0));
  return merged(parts);
}

const COVERS = [[0x9c211e, 0xbdb6a2], [0x1d4e89, 0xb88c18], [0x1f6a4a, 0xbdb6a2], [0xbab4a4, 0xa8232b], [0x7a2360, 0xb88c18], [0xb0640e, 0x23242a]];

/** A magazine stood facing +z: masthead, a picture (a face, a cricketer's bat and ball, or hills) and two cover lines. */
function magazine(k) {
  const [paper, ink] = COVERS[k % COVERS.length], w = 0.25, h = 0.33, z = 0.0062;
  const parts = [slab(w, h, 0.012, paper), card(w * 0.84, h * 0.14, ink, 0, h * 0.37, z), card(w * 0.84, h * 0.52, k % 3 === 1 ? 0x4a7a34 : 0x7f9cb2, 0, h * 0.02, z)];
  const base = -h * 0.24;
  if (k % 3 === 0) {
    parts.push(flat([[-0.075, base], [0.075, base], [0.045, base + 0.075], [-0.045, base + 0.075]], k % 2 ? 0xa02a58 : 0x24466a, z + 0.001), disc(0.04, 0x8e5c3a, 0, base + 0.115, z + 0.002),
      flat([[-0.044, base + 0.118], [0.044, base + 0.118], [0.03, base + 0.164], [-0.03, base + 0.164]], 0x17110e, z + 0.003));
  } else if (k % 3 === 1) {
    parts.push(card(0.034, 0.1, 0xb09058, 0, 0, z + 0.001).rotateZ(-0.6).translate(0.012, base + 0.06, 0), card(0.012, 0.055, 0x2a2420, 0, 0, z + 0.001).rotateZ(-0.6).translate(0.055, base + 0.123, 0), disc(0.017, 0x8e1a16, -0.05, base + 0.13, z + 0.002));
  } else {
    parts.push(disc(0.024, 0xb88a20, w * 0.22, base + 0.13, z + 0.001),
      flat([[-w * 0.42, base], [w * 0.2, base], [-w * 0.14, base + 0.11]], 0x3f6e3c, z + 0.002), flat([[-w * 0.05, base], [w * 0.42, base], [w * 0.2, base + 0.085]], 0x2e5330, z + 0.003));
  }
  parts.push(card(w * 0.7, h * 0.045, ink, -w * 0.05, -h * 0.32, z), card(w * 0.5, h * 0.028, ink, -w * 0.15, -h * 0.39, z));
  return merged(parts);
}

const FOILS = [[0x8e1c1a, 0xb0861c], [0x1d4678, 0xa8a496], [0x2a6230, 0xb0861c], [0xa8620c, 0x7a1a16], [0x64286a, 0xa8a496]];

/** A string of little packets (crisps, saunf, mouth fresheners) hanging down from y = 0, facing +z. */
function packets(k, many = 5) {
  const [foil, band] = FOILS[k % FOILS.length], w = 0.074, h = 0.092, parts = [];
  for (let i = 0; i < many; i++) {
    const y = -h * (i + 0.5), tip = i % 2 ? 0.1 : -0.08;
    parts.push(card(w, h * 0.94, foil).rotateX(tip).translate(0, y, 0), card(w, h * 0.94, foil).rotateY(Math.PI).rotateX(tip).translate(0, y, 0), card(w * 0.8, h * 0.3, band, 0, h * 0.08, 0.002).rotateX(tip).translate(0, y, 0));
  }
  return merged(parts);
}

/** A paan shop's goods in its own space (it serves from +z): the counter, the shelves inside, the strings and both side racks. */
export function kioskWares(rng) {
  const near = [], far = [], m = models();
  const lay = (g, x, y, z, turn = 0) => near.push(g.rotateY(turn).translate(x, y, z));
  const top = 1.16;
  // the counter, left to right: biscuits, sweet paan, the papers, juice and the oranges for it
  for (const [kind, cap, x, z] of [['biscuit', 0x8e1f1a, -0.94, 1.17], ['rusk', 0x2a6040, -0.79, 1.18], ['khari', 0x8e1f1a, -0.865, 1.31]]) lay(jar(kind, cap, 5, 9), x, top, z, rng() * TAU);
  lay(plate(0.14, 0x7a1c1c), -0.55, top, 1.25);
  for (let i = 0; i < 6; i++) lay(paan(), -0.55 + Math.sin(i * 1.047) * 0.082, top + 0.006, 1.25 + Math.cos(i * 1.047) * 0.082, i * 1.047);
  lay(paan(), -0.55, top + 0.012, 1.25, 0.4);
  for (const x of [-0.24, 0.03]) lay(papers(rng), x, top, 1.23, (rng() - 0.5) * 0.12);
  lay(slab(0.34, 0.01, 0.2, 0x828a8f, 0, 0.005, 0), 0.4, top, 1.27);
  for (const [x, z, color, froth] of [[0.29, 1.31, 0xb8560a, 0xbd7a22], [0.4, 1.3, 0x9a7a1c, 0xa8964a], [0.51, 1.31, 0xb8560a, 0xbd7a22], [0.35, 1.215, 0x8a1626, 0xa8525a], [0.46, 1.21, 0xb8560a, 0xbd7a22]]) lay(juice(color, froth), x, top + 0.01, z, rng() * TAU);
  for (const [x, y, z] of [[0.68, 0.06, 1.3], [0.81, 0.06, 1.31], [0.94, 0.06, 1.3], [0.75, 0.155, 1.255], [0.88, 0.155, 1.25]]) near.push(m.orange[Math.floor(rng() * m.orange.length)].clone().rotateY(rng() * TAU).translate(x, top + y, z));
  // two shelves of jars inside, on the boards plazas.js puts there
  const kinds = ['toffee', 'cashew', 'biscuit', 'chilli', 'khari', 'rusk'], caps = [0x8e1f1a, 0x2a6040, 0x9a6a10, 0x1d4678];
  let k = Math.floor(rng() * 6);
  for (const y of [1.45, 1.79]) for (let i = 0; i < 6; i++) lay(jar(kinds[k % 6], caps[k++ % 4], 2, 7).scale(1.3, 1.2, 1.3), -0.78 + i * 0.312, y, 0.5, rng() * TAU);
  // strings of packets across the front, and bananas on a hook
  [-0.93, -0.84, -0.75, -0.66, 0.42, 0.51, 0.6].forEach((x, i) => lay(packets(i + k, i % 3 ? 5 : 4), x, 2.12, 1.09));
  for (const [y, turn] of [[1.98, 0.3], [1.87, 2.2]]) lay(m.bananas[y > 1.9 ? 0 : 1].clone().rotateZ(-Math.PI / 2), 0.86, y, 1.13, turn);
  lay(rod([[0, 0], [0, 0.42]], [0.005, 0.005], 4, () => tint(0x4a3a20)), 0.86, 1.72, 1.13);
  for (const [color, x, y] of [[0x8a5424, -0.86, 0.19], [0x2c5a1c, -0.55, 0.05], [0xaaa595, -0.1, 0.06], [0xb8640e, 0.4, 0.13], [0xb85e08, 0.81, 0.2]]) far.push(blob(color, 0.15, y).translate(x, top, 1.24));
  for (const y of [1.45, 1.79]) far.push(slab(1.7, 0.2, 0.1, 0x7a4a26, 0, y + 0.1, 0.5));
  for (const [x, color] of [[-0.8, 0x7a2a22], [0.51, 0x2a5a4a]]) far.push(slab(0.34, 0.42, 0.01, color, x, 1.9, 1.09));
  // the sides: papers and magazines in the two lower racks, more strings from the top one
  k = Math.floor(rng() * COVERS.length);
  for (const side of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 5; i++) {
        k += 1 + Math.floor(rng() * 4);
        const x = side * 1.277, y = 0.81 + row * 0.46, z = -0.66 + i * 0.33;
        lay(magazine(k), x, y, z, (side * Math.PI) / 2);
        far.push(slab(0.012, 0.33, 0.25, COVERS[k % COVERS.length][0], x, y, z));
      }
    }
    for (let i = 0; i < 9; i++) lay(packets(k + i * 3, 4), side * 1.3, 1.93, -0.72 + i * 0.18, (side * Math.PI) / 2);
    far.push(slab(0.012, 0.35, 1.5, 0x7a4a2c, side * 1.29, 1.75, 0));
  }
  return { near: merged(near), far: merged(far) };
}

/** What lies on a chai stall, in the stall's own space: the kettle, the pan, chai, biscuits, samosas and vada pav. */
export function cartWares() {
  const rng = mulberry32(11), near = [], far = [];
  const lay = (g, x, y, z, turn = 0) => near.push(g.rotateY(turn).translate(x, y, z));
  const top = 1.035;
  // the snacks in a glass case, drawn as its metal edges only: vada pav below, samosas on the shelf above
  const frame = 0x747c82, cx = -0.56, cz = 0.02;
  lay(slab(0.5, 0.016, 0.42, 0x828a8f), cx, top + 0.008, cz);
  for (const x of [-0.24, 0.24]) for (const z of [-0.2, 0.2]) lay(slab(0.013, 0.3, 0.013, frame), cx + x, top + 0.166, cz + z);
  for (const z of [-0.2, 0.2]) lay(slab(0.493, 0.013, 0.013, frame), cx, top + 0.312, cz + z);
  lay(slab(0.48, 0.007, 0.39, 0x8a9296), cx, top + 0.158, cz);
  lay(slab(0.5, 0.008, 0.42, 0x7c8a8c), cx, top + 0.322, cz);
  for (let i = 0; i < 3; i++) for (const z of [-0.09, 0.08]) lay(vadaPav(rng), cx - 0.15 + i * 0.15 + (rng() - 0.5) * 0.02, top + 0.016, cz + z, (rng() - 0.5) * 0.7);
  for (let i = 0; i < 4; i++) for (const z of [-0.1, 0, 0.1]) if (z > 0 || i % 2) lay(samosa(rng), cx - 0.168 + i * 0.112, top + 0.161, cz + z, rng() * TAU);
  // tea on the boil and the kettle at the seller's end, its spout along the counter
  lay(burner(), 0.02, top, -0.15);
  lay(pan(), 0.02, top + 0.062, -0.15, 0.5);
  lay(burner(), 0.46, top, -0.13);
  lay(kettle(), 0.46, top + 0.062, -0.13, 0.25);
  // chai poured out on a steel tray, by the street
  lay(slab(0.36, 0.01, 0.22, 0x828a8f), 0.02, top + 0.005, 0.2);
  for (let i = 0; i < 4; i++) for (const z of [0.145, 0.245]) if (i < 3 || z > 0.2) lay(chai(), -0.105 + i * 0.083, top + 0.01, z + (rng() - 0.5) * 0.012, rng() * TAU);
  // biscuits to go with it
  for (const [kind, cap, x, z] of [['khari', 0x8e1f1a, 0.4, 0.24], ['rusk', 0x2a6040, 0.54, 0.245], ['biscuit', 0x9a6a10, 0.68, 0.23]]) lay(jar(kind, cap, 6, 10).scale(1.08, 1.02, 1.08), x, top, z, rng() * TAU);
  far.push(slab(0.48, 0.13, 0.36, 0x865020, cx, top + 0.08, cz), slab(0.48, 0.1, 0.36, 0x85521a, cx, top + 0.22, cz), slab(0.5, 0.01, 0.42, 0x8e9896, cx, top + 0.32, cz),
    blob(0x7a7d7c, 0.13, 0.28).translate(0.46, top, -0.13), blob(0x7c6c5a, 0.13, 0.17).translate(0.02, top, -0.15), slab(0.3, 0.08, 0.16, 0x8a5226, 0.02, top + 0.05, 0.2), slab(0.38, 0.18, 0.11, 0x8a5c2c, 0.54, top + 0.09, 0.24));
  // laid out above facing +z; a cart's buyers stand on the pavement, which is its -z side
  return { near: merged(near).rotateY(Math.PI), far: merged(far).rotateY(Math.PI) };
}

// ------------------------------------------------------------ in the hand

// what a buyer holds, under the name the menu gives it: from the street, the very shape that lay there
const IN_HAND = {
  mango: () => models().mango[0], guava: () => models().guava[0], orange: () => models().orange[0], bananas: () => models().bananas[0],
  pomegranate: () => models().pomegranate[0], melon: () => models().cut.melon.clone().scale(0.75, 0.75, 0.75).rotateX(0.6), // a small one, for one hand
  coconut: () => models().coconut[3].clone().scale(0.8, 0.8, 0.8), pickle: () => models().pickle[0], cucumber: () => cucumber(mulberry32(3)),
  juice: () => juice(), paper: broadsheet, paan: () => paan().scale(1.35, 1.35, 1.35),
  biscuits: () => merged([0, 1, 2].map((k) => biscuit().rotateX(Math.PI / 2 - 0.12 * k).rotateZ(k).translate((k - 1) * 0.024, k === 1 ? 0.012 : 0, k * 0.012))),
  chai, samosa: () => samosa(mulberry32(2)).scale(1.2, 1.2, 1.2), vadapav: () => vadaPav(mulberry32(4)),
  // and from the shops
  apple: () => apple(mulberry32(5)), jalebi, gulab: gulabJamun, badam: () => glassful(0.036, 0.13, 0xa8925c, 0xb09a68, 12), chikki, dosa, idli, coffee,
};
const held = new Map();
let skins;

/** One of them to hold, centred on its middle, or undefined if no seller has such a thing. */
export function wareInHand(name) {
  if (!Object.hasOwn(IN_HAND, name)) return undefined;
  if (!held.has(name)) held.set(name, IN_HAND[name]().clone().center());
  if (!skins) { // duller than on the counter, or the sun on a thing held up to the face blooms
    skins = makeWareMaterial();
    skins.roughness = 0.75;
    skins.color.setScalar(0.65);
  }
  return new THREE.Mesh(held.get(name), skins);
}

/** Skins, crusts and glass: a little gloss, and grain about a centimetre across that fades before it can crawl. */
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
