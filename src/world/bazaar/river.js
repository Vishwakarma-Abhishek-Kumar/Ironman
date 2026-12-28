import * as THREE from 'three';
import { mulberry32 } from '../../core/util.js';
import { tinted, box, tube, rod, join, placed } from './kit.js';

// The river front between the bridges: bathing platforms with umbrellas and shrines at the end of the city's own
// steps, jetties past its green banks, boats at rest, and what floats. All that lies between two bridges is one
// shape and so one draw. There are four such shapes, because the steps change sides every four gaps (districts.js).
//
// Over a bank, d is how far out from the wall and u how far along from the middle, the steps being at u > 0.
// The city's boats keep to d 14 to 18 and 29 to 35, and lie still at d 3 to 6 (u 3 to 26) and near d 24.

const MID = -572, HALF = 40, WATER = -1.2, TOP = 0.04; // TOP: of a platform, just over the feet of a man skimming the water
const STONE = 0x8a7f69, SLAB = 0x968a70, OCHRE = 0x8e4b34, LIME = 0xaca18a, WET = 0x3a382c, WOOD = 0x7a5a3a, PLANK = 0x8d6e49, BAMBOO = 0x8f7848, BRASS = 0xa8792c;
const MARIGOLD = 0xc27220, YELLOW = 0xb08c36, RED = 0x8f3329, TEAL = 0x2a6d69, INDIGO = 0x34426c, GREEN = 0x4f6f3c, PINK = 0x964862, CREAM = 0xb8ad92, STRAW = 0x9c8354, CANE = 0x85683f, DARK = 0x2a221c;
const CLOTHS = [MARIGOLD, RED, TEAL, PINK, INDIGO, YELLOW, GREEN, 0x7a3f6a];

const turnOf = (gap, s) => ((gap * 5 + (s > 0 ? 0 : 3)) % 4 < 2 ? -1 : 1); // which way along the wall its steps lie, as in districts.js
const _c = new THREE.Color();
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

/** A sheet of flat pieces through at(u, v), 0 to 1 each way, hue(i, j) colouring each. */
function sheet(cols, rows, at, hue) {
  const pos = new Float32Array(cols * rows * 18), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), grid = [], line = rows + 1;
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) grid.push(at(i / cols, j / rows));
  let n = 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const k = i * line + j, a = grid[k], b = grid[k + line], e = grid[k + line + 1], f = grid[k + 1], c = _c.set(hue(i, j));
    for (const [p, q] of [[b, e], [e, f]]) {
      const [ux, uy, uz, vx, vy, vz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2], q[0] - a[0], q[1] - a[1], q[2] - a[2]], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, long = Math.hypot(x, y, z) || 1;
      for (const v of [a, p, q]) { pos.set(v, n); nor[n] = x / long; nor[n + 1] = y / long; nor[n + 2] = z / long; c.toArray(col, n); n += 3; }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.BufferAttribute(array, 3));
  return g;
}

/** Cords crossing each other over the same kind of surface, with the air showing between them. */
function net(nu, nv, long, tall, at, hex) {
  const a = 0.032 / long, b = 0.032 / tall;
  return join([...Array(nu + 1)].map((_, k) => sheet(4, 1, (p, q) => at((k / nu) * (1 - a) + q * a, p), () => hex)).concat([...Array(nv + 1)].map((_, k) => sheet(6, 1, (p, q) => at(p, (k / nv) * (1 - b) + q * b), () => hex))));
}

/** A tower through outlines of one plan: rings of [height, size, colour below it]. */
function loft(plan, rings) {
  const n = plan.length;
  return sheet(n, rings.length - 1, (u, v) => { const [y, s] = rings[Math.round(v * (rings.length - 1))], [x, z] = plan[Math.round(u * n) % n]; return [x * s, y, z * s]; }, (i, j) => rings[j + 1][2]);
}

/** Copies of shapes in one, from [shape, x, y, z, yaw, size, phase, how much it rocks]: by hand, as three.js takes many times as long. */
function pour(list, rocks) {
  const n = list.reduce((sum, [g]) => sum + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), rock = new Float32Array(rocks ? n * 4 : 0);
  let i = 0, k = 0;
  for (const [g, x = 0, y = 0, z = 0, yaw = 0, size = 1, phase = 0, much = 0] of list) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, c = Math.cos(yaw), s = Math.sin(yaw), [sx, sy, sz] = size.length ? size : [size, size, size];
    col.set(g.attributes.color.array, i);
    for (let a = 0; a < p.length; a += 3, i += 3) {
      const px = p[a] * sx, pz = p[a + 2] * sz;
      pos[i] = x + px * c + pz * s; pos[i + 1] = y + sy * p[a + 1]; pos[i + 2] = z + pz * c - px * s;
      nor[i] = q[a] * c + q[a + 2] * s; nor[i + 1] = q[a + 1]; nor[i + 2] = q[a + 2] * c - q[a] * s;
      if (rocks) { rock[k++] = x; rock[k++] = z; rock[k++] = phase; rock[k++] = much; }
    }
  }
  const all = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['rock', rock, 4]]) if (array.length) all.setAttribute(name, new THREE.BufferAttribute(array, size));
  return all;
}

const kept = new Map();
/** A shape made the first time it is asked for, and the same one after that. */
const once = (name, make) => { if (!kept.has(name)) kept.set(name, make()); return kept.get(name); };
/** An upright tube without its ends. */
const ring = (r0, r1, h, x, y, z, hex, sides) => tinted(new THREE.CylinderGeometry(r1, r0, h, sides, 1, true).translate(x, y + h / 2, z), hex);
/** A small four-sided point: a flower, a flame. */
const bud = (r, h, x, y, z, hex) => tinted(new THREE.ConeGeometry(r, h, 4, 1, true).translate(x, y + h / 2, z), hex);
/** Turned round its middle: [radius, height] from the foot up. */
const turned = (points, sides, hex, lower) => tinted(new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(...p)), sides), hex, lower);

/** The big umbrella of the ghats on its leaning pole: palm leaf with a ragged rim, or cloth with a hanging edge. */
function umbrella(lo, hexes, leaf) {
  const n = lo ? 6 : leaf ? 12 : 16, R = leaf ? 1.75 : 1.5, turns = [0, 0.5, 1];
  const at = (u, v) => {
    const a = u * Math.PI * 2, r = v > 0.99 ? R + (leaf && Math.round(u * n) % 2 ? 0.13 : 0) : v * R;
    return [Math.sin(a) * r, 2.95 - (leaf ? 0.52 : 0.66) * (r / R) ** 1.35, Math.cos(a) * r];
  };
  const parts = [sheet(n, lo ? 1 : 2, (u, v) => at(u, turns[Math.round(v * (lo ? 1 : 2)) * (lo ? 2 : 1)]), (i, j) => shade(hexes[(leaf || lo ? i : i >> 1) % hexes.length], leaf ? 0.86 + 0.09 * j + 0.1 * (i % 3) : 1))];
  if (!leaf) parts.push(sheet(n, 1, (u, v) => { const p = at(u, 1); return [p[0] * 1.01, p[1] - v * (Math.round(u * n) % 2 ? 0.3 : 0.2), p[2] * 1.01]; }, (i) => hexes[((i >> (lo ? 0 : 1)) + 1) % hexes.length]));
  parts.push(rod([0, -0.1, 0], [0, 3.15, 0], 0.045, BAMBOO, lo ? 3 : 5));
  if (!lo) parts.push(bud(0.1, 0.24, 0, 2.92, 0, leaf ? CANE : BRASS));
  const g = join(parts).rotateX(0.2);
  return lo ? g : join([g, box(0.42, 0.24, 0.42, 0, -0.02, 0, STONE, 0.4)]);
}

/** A little temple with a curved tower, w wide at the walls; its doorway looks along +z. */
function shrine(lo, w, body, trim) {
  const h = w * 0.95, k = w / 2, a = 0.46, b = 0.8, wall = [[-k, -k], [k, -k], [k, k], [-k, k]];
  const plan = lo ? wall : [[a, 1], [a, b], [b, b], [b, a], [1, a], [1, -a], [b, -a], [b, -b], [a, -b], [a, -1], [-a, -1], [-a, -b], [-b, -b], [-b, -a], [-1, -a], [-1, a], [-b, a], [-b, b], [-a, b], [-a, 1]].map(([x, z]) => [x * k, z * k]);
  const y = 0.4 + h, T = w * 1.75, curve = (lo ? [0, 0.5, 1] : [0, 0.24, 0.3, 0.56, 0.62, 0.84, 1]).map((t, i) => [y + 0.16 + t * T, 0.94 * (1 - 0.72 * t ** 1.9), i % 2 || lo || !i ? body : shade(body, 0.7)]);
  const parts = [box(w * 1.35, 0.4, w * 1.35, 0, -0.02, 0, trim, 0, shade(trim, 0.7)), box(w, h, w, 0, 0.38, 0, body, 0, shade(body, 0.8)), box(w * 1.14, 0.16, w * 1.14, 0, y, 0, trim), loft(plan, curve)];
  const top = y + 0.16 + T;
  parts.push(tube(w * 0.2, w * 0.2, w * 0.1, 0, top + 0.02, 0, trim, lo ? 4 : 8), bud(w * 0.1, w * 0.34, 0, top + w * 0.1, 0, BRASS));
  parts.push(rod([w * 0.1, top - 0.1, 0], [w * 0.1, top + w * 0.95, 0], 0.02, BAMBOO, 3), sheet(3, 1, (u, v) => [w * 0.1 + u * w * 0.62, top + w * 0.9 - v * w * 0.42 * (1 - u) - u * w * 0.16, Math.sin(u * 5) * 0.06], () => MARIGOLD));
  const f = w / 2 + 0.012;
  parts.push(box(w * 0.42, h * 0.74, 0.02, 0, 0.4, f, DARK));
  if (lo) return join(parts);
  for (const s of [-1, 1]) parts.push(box(w * 0.09, h * 0.8, 0.09, s * w * 0.27, 0.38, f + 0.03, trim));
  for (const [x, z] of [[f, 0], [-f, 0], [0, -f]]) parts.push(box(x ? 0.05 : w * 0.4, h * 0.6, x ? w * 0.4 : 0.05, x, 0.38 + h * 0.2, z, trim), box(x ? 0.07 : w * 0.28, h * 0.46, x ? w * 0.28 : 0.07, x, 0.38 + h * 0.23, z, shade(body, 0.5))); // blind niches
  parts.push(box(w * 0.66, 0.1, 0.16, 0, 0.38 + h * 0.8, f + 0.03, trim), box(w * 0.5, 0.2, 0.34, 0, -0.02, w * 0.675 + 0.17, STONE));
  // marigolds looped over the doorway, and a lamp burning before it
  for (const s of [-1, 1]) parts.push(...garland([s * w * 0.27, 0.36 + h * 0.8, f + 0.1], [0, 0.36 + h * 0.8, f + 0.1], 0.14, 5));
  parts.push(bud(0.09, 0.16, 0, 0.18, w * 0.78, 0xc8983c));
  return join(parts);
}

/** Flowers threaded from a to b, sagging by dip. */
function garland(a, b, dip, n, r = 0.05) {
  const flower = (hex) => once(`${hex} ${r}`, () => tinted(new THREE.OctahedronGeometry(r), hex));
  return [pour([...Array(n + 1)].map((_, k) => { const t = k / n; return [flower(k % 3 ? MARIGOLD : YELLOW), ...a.map((v, i) => v + (b[i] - v) * t - (i === 1 ? 4 * dip * t * (1 - t) : 0))]; }))];
}

/** A pole in two colours with a long pennant. */
function flag(lo, high, one, two, cloth) {
  const n = lo ? 3 : 7, parts = [];
  for (let k = 0; k < n; k++) parts.push(rod([0, (k / n) * high, 0], [0, ((k + 1) / n) * high, 0], 0.055, k % 2 ? two : one, lo ? 3 : 5));
  parts.push(sheet(lo ? 1 : 4, 1, (u, v) => [0.05 + u * 1.7, high - 0.1 - v * 0.8 * (1 - u) - u * 0.42, Math.sin(u * 7) * 0.13 * u], (i) => shade(cloth, i % 2 ? 0.9 : 1)));
  if (!lo) parts.push(box(0.6, 0.24, 0.6, 0, -0.02, 0, LIME), bud(0.09, 0.22, 0, high, 0, BRASS));
  return join(parts);
}

/** A low wooden bed under an umbrella: a mat, trays of flowers, brass pots. */
function bed(pot) {
  const parts = [box(1.9, 0.09, 1.25, 0, 0.36, 0, PLANK), sheet(3, 1, (u, v) => [-0.8 + u * 1.66, 0.46, 0.5 - v], (i) => (i === 1 ? CREAM : RED))];
  for (const x of [-0.8, 0.8]) parts.push(box(0.1, 0.38, 1.1, x, -0.01, 0, WOOD));
  for (const [x, hex] of [[-0.55, MARIGOLD], [-0.1, PINK], [0.3, YELLOW]]) parts.push(ring(0.14, 0.2, 0.08, x, 0.46, 0.2, CANE, 6), tinted(new THREE.ConeGeometry(0.19, 0.16, 6, 1, true).translate(x, 0.6, 0.2), hex));
  return join([...parts, pot.clone().scale(0.8, 0.8, 0.8).translate(0.68, 0.46, -0.15)]);
}

/** Washing between two bamboo posts, L long. */
function line(L, hues) {
  const parts = [-1, 1].flatMap((s) => [rod([s * L / 2, 0, 0], [s * L / 2, 2.25, 0], 0.045, BAMBOO)]), n = hues.length, sag = (x) => 2.15 - 0.22 * (1 - (x / (L / 2)) ** 2);
  parts.push(sheet(8, 1, (u, v) => [(u - 0.5) * L, sag((u - 0.5) * L) + v * 0.025, 0], () => DARK));
  hues.forEach((hex, k) => {
    const w = (L / n) * (0.7 + 0.2 * (k % 2)), x0 = -L / 2 + (k + 0.5) * (L / n) - w / 2, long = [1.5, 0.95, 1.25][k % 3];
    parts.push(sheet(4, 3, (u, v) => { const x = x0 + u * w; return [x, sag(x) + 0.02 - v * long, 0.05 * Math.sin(u * 9 + k) * (0.3 + v) + v * v * 0.16]; }, (i, j) => (j === 2 ? hues[(k + 1) % n] : shade(hex, i % 2 ? 0.88 : 1))));
  });
  return join(parts);
}

/** A boat's shell from [z, half width, height of the edge, height of the keel], painted in three bands, with a floor. */
function hull(stations, hexes, floor) {
  const n = stations.length - 1, pick = (u) => { const f = u * n, i = Math.min(n - 1, Math.floor(f + 1e-6)), t = f - i; return stations[i].map((v, k) => v + (stations[i + 1][k] - v) * t); };
  const parts = [];
  for (const s of [-1, 1]) parts.push(sheet(n, 4, (u, v) => {
    const [z, w, top, keel] = pick(u), tall = top - keel, [x, y] = [[w + 0.05, top], [w, top - 0.13], [w * 0.93, top - 0.13 - tall * 0.24], [w * 0.7, keel + tall * 0.2], [0, keel]][Math.round(v * 4)];
    return [s * x, y, z];
  }, (i, j) => hexes[j]));
  parts.push(sheet(n - 2, 1, (u, v) => { const [z, w, top, keel] = pick((1 + u * (n - 2)) / n), y = Math.max(floor, keel + 0.2 * (top - keel)), f = (y - keel) / (top - keel); return [(v * 2 - 1) * w * (0.6 + 0.3 * f), y, z]; }, (i) => (i % 2 ? PLANK : WOOD)));
  return parts;
}

/** Long and low with a curtained canopy, cushions and painted boards, for trips on the river. */
function shikara(lo, hue, trim) {
  const parts = hull([[-4.7, 0.1, 0.85, 0.5], [-3.9, 0.45, 0.6, 0.05], [-2.2, 0.82, 0.5, -0.25], [0, 0.9, 0.48, -0.3], [2.2, 0.8, 0.5, -0.25], [3.9, 0.4, 0.66, 0.05], [5.1, 0.06, 1.05, 0.62]], [trim, hue, trim, DARK], 0.12);
  const n = lo ? 1 : 6, y = (v) => 1.95 + 0.3 * Math.sin(v * Math.PI);
  parts.push(sheet(n, lo ? 2 : 4, (u, v) => [(v * 2 - 1) * 1.02, y(v), -1.9 + u * 3.7], (i) => (i % 2 ? CREAM : hue)));
  for (const s of [-1, 1]) {
    parts.push(sheet(lo ? 1 : 12, 1, (u, v) => [s * 1.03, 1.96 - v * (Math.round(u * 12) % 2 ? 0.3 : 0.16), -1.9 + u * 3.7], (i) => ((i >> 1) % 2 ? trim : MARIGOLD)));
    for (const z of lo ? [-1.7, 1.6] : [-1.75, 0, 1.65]) parts.push(rod([s * 0.84, 0.35, z], [s * 0.94, 1.98, z], 0.035, BRASS, lo ? 3 : 4));
    if (!lo) for (const z of [-1.7, 1.3]) parts.push(sheet(2, 2, (u, v) => [s * (0.95 - v * 0.07 + (u % 1) * 0.12), 1.9 - v * 1.35, z + u * (0.42 - 0.2 * Math.sin(v * 3))], (i) => shade(RED, i % 2 ? 0.82 : 1)));
  }
  if (lo) return join(parts);
  parts.push(box(1.5, 0.22, 0.85, 0, 0.12, -1.15, RED), box(1.5, 0.55, 0.2, 0, 0.3, -1.65, RED), box(1.4, 0.2, 0.8, 0, 0.12, 0.8, PINK));
  parts.push(...garland([-0.95, 2.02, 1.86], [0.95, 2.02, 1.86], 0.3, 10, 0.07), rod([0.5, 0.45, -4.3], [-0.2, 0.5, -1.9], 0.03, WOOD, 4));
  return join(parts);
}

/** A working boat whose bow curves up high, a cane shelter amidships and the net hung from its mast to dry. */
function fisher(lo, hue, trim) {
  const parts = hull([[-3.9, 0.35, 1.15, 0.4], [-3, 0.7, 0.75, 0], [-1, 1, 0.55, -0.3], [1, 0.98, 0.58, -0.3], [2.6, 0.62, 0.95, -0.05], [3.6, 0.28, 1.6, 0.55], [4.2, 0.07, 2.35, 1.5]], [trim, hue, YELLOW, DARK], 0.15);
  parts.push(sheet(lo ? 1 : 4, lo ? 3 : 6, (u, v) => { const a = v * Math.PI; return [Math.cos(a) * 0.93, 0.5 + Math.sin(a) * 0.95, -2.6 + u * 2.1]; }, (i, j) => shade(CANE, 0.8 + 0.2 * ((i + j) % 2))));
  const mast = 4.1;
  parts.push(rod([0, 0, 0.7], [0, mast, 0.7], 0.055, BAMBOO, lo ? 3 : 6), rod([0, mast - 0.5, 0.7], [0, 1.6, -3.9], 0.03, BAMBOO, 3), rod([0, mast, 0.7], [0, 2.3, 4.15], 0.012, DARK, 3));
  const hang = (u, v) => { const z = 0.7 - 4.6 * u, y = mast - 0.5 - 2 * u - 0.12 * Math.sin(u * 9); return [0.1 + v * (0.85 - 0.2 * u) + 0.08 * Math.sin(u * 14), y - v * (y - 1.45) * (0.8 + 0.12 * Math.sin(u * 11)), z]; };
  parts.push(lo ? sheet(3, 1, hang, () => shade(TEAL, 0.9)) : once('net', () => net(8, 4, 4.6, 1.5, hang, 0x3a827a)));
  parts.push(sheet(2, 1, (u, v) => [0, mast - 0.05 - v * 0.34 * (1 - u), 0.7 + u * 0.75], () => RED));
  if (lo) return join(parts);
  for (const s of [-1, 1]) parts.push(tinted(new THREE.CircleGeometry(0.15, 8).rotateY(s * Math.PI / 2).rotateY(-s * 0.42).translate(s * 0.63, 0.7, 2.72), CREAM), tinted(new THREE.CircleGeometry(0.075, 6).rotateY(s * Math.PI / 2).rotateY(-s * 0.42).translate(s * 0.645, 0.7, 2.73), DARK));
  parts.push(...garland([-0.2, 1.75, 3.65], [0.2, 1.75, 3.65], 0.35, 6, 0.06), box(1.5, 0.07, 0.3, 0, 0.42, 1.5, PLANK), basket(true).translate(0.35, 0.15, 0.9));
  return join(parts);
}

/** A cane basket, full of fish or of folded net. */
function basket(fish) {
  const parts = [ring(0.26, 0.38, 0.2, 0, 0, 0, shade(CANE, 0.8), 8), ring(0.38, 0.41, 0.13, 0, 0.2, 0, CANE, 8)];
  if (!fish) parts.push(tinted(new THREE.SphereGeometry(0.36, 8, 2, 0, 6.2832, 0, 1.6).scale(1, 0.55, 1).translate(0, 0.31, 0), TEAL, INDIGO));
  else for (let k = 0; k < 5; k++) parts.push(tinted(new THREE.OctahedronGeometry(1).scale(0.055, 0.045, 0.19).rotateY(k * 1.9).translate(Math.sin(k * 2.4) * 0.17, 0.36 + (k % 3) * 0.03, Math.cos(k * 2.4) * 0.17), 0xb0aea2, 0x6d767a));
  return join(parts);
}

/** An egret standing in the shallows, or bent over the water. */
function egret(bent) {
  const W = 0xd0c9b6, neck = bent ? [[0, 0.72, 0.2], [0, 0.84, 0.42], [0, 0.66, 0.6], [0, 0.42, 0.7]] : [[0, 0.72, 0.2], [0, 0.92, 0.34], [0, 1.08, 0.24], [0, 1.26, 0.32]], [, y, z] = neck[3];
  const parts = [tinted(new THREE.SphereGeometry(1, 6, 4).scale(0.13, 0.15, 0.32).rotateX(-0.35).translate(0, 0.62, 0), W, 0xa8a596), tinted(new THREE.ConeGeometry(0.09, 0.34, 4, 1, true).rotateX(-1.95).translate(0, 0.52, -0.34), 0xbdb6a4)];
  neck.slice(1).forEach((p, k) => parts.push(rod(neck[k], p.map((v, i) => v + (v - neck[k][i]) * 0.1), 0.045 - k * 0.007, W, 4)));
  parts.push(tinted(new THREE.OctahedronGeometry(1).scale(0.045, 0.05, 0.09).translate(0, y, z + 0.03), W), tinted(new THREE.ConeGeometry(0.022, 0.22, 3, 1, true).rotateX(bent ? 2.6 : 1.7).translate(0, y - (bent ? 0.12 : 0.02), z + (bent ? 0.09 : 0.19)), YELLOW));
  for (const s of [-1, 1]) parts.push(rod([s * 0.05, -0.1, s * 0.05], [s * 0.05, 0.53, 0], 0.013, DARK, 3));
  return join(parts);
}

/** A raft of water hyacinth about 2.6 m across: cupped leaves in rosettes, some in flower. */
function hyacinth(lo, rng) {
  const parts = [], edge = [...Array(11)].map(() => 0.75 + rng() * 0.5);
  parts.push(sheet(lo ? 6 : 11, 1, (u, v) => { const a = u * Math.PI * 2, r = v * 0.95 * edge[Math.round(u * (lo ? 6 : 11)) % (lo ? 6 : 11)]; return [Math.sin(a) * r, 0.015, Math.cos(a) * r]; }, (i) => shade(0x3b5429, 0.8 + 0.12 * (i % 3))));
  for (let k = 0; k < (lo ? 3 : 11); k++) {
    const a = k * 2.4, r = 1.15 * Math.sqrt(k / (lo ? 4 : 11)), x = Math.sin(a) * r, z = Math.cos(a) * r, big = (lo ? 0.5 : 0.31) * (0.8 + rng() * 0.5), hex = [0x587a38, 0x688640, 0x4b6c33][k % 3];
    for (let j = 0; j < 4; j++) {
      const b = j * 1.571 + rng(), [s, c] = [Math.sin(b), Math.cos(b)], at = (f, side, y) => [x + (s * f + c * side) * big, y * big, z + (c * f - s * side) * big];
      parts.push(sheet(1, 1, (u, v) => (u ? (v ? at(0.62, -0.46, 0.42) : at(1.08, 0, 0.6)) : v ? at(0.1, 0, 0.12) : at(0.62, 0.46, 0.42)), () => shade(hex, 0.85 + 0.06 * j)));
    }
    if (!lo && k % 4 === 1) parts.push(bud(0.12, 0.42, x, 0.18, z, 0x8a74a2));
  }
  return join(parts);
}

/** Leaf cups with a flame in each, a string of marigolds and loose petals: an offering adrift. */
function offering(rng) {
  const parts = [], bend = 1.6 + rng();
  for (let k = 0; k < 18; k++) { const t = k / 17; parts.push(bud(0.12, 0.07, (t - 0.5) * 2.6 + 0.35 * Math.sin(t * 9), 0, 0.55 * Math.sin(t * 3.1 * bend), k % 4 ? MARIGOLD : YELLOW)); }
  for (let k = 0; k < 4; k++) {
    const a = k * 1.9, r = 0.5 + rng() * 1.6, x = Math.sin(a) * r, z = Math.cos(a) * r;
    parts.push(tinted(new THREE.ConeGeometry(0.22, 0.13, 6, 1, true).rotateX(Math.PI).translate(x, 0.045, z), 0x5d7838, 0x3a4c26), bud(0.08, 0.1, x + 0.08, 0.05, z, PINK), bud(0.045, 0.18, x - 0.05, 0.08, z, 0xd0a850));
  }
  for (let k = 0; k < 8; k++) { const x = (rng() - 0.5) * 3.6, z = (rng() - 0.5) * 3; parts.push(sheet(1, 1, (u, v) => [x + u * 0.12, 0.02, z + v * 0.1 + u * 0.04], () => [MARIGOLD, PINK, YELLOW][k % 3])); }
  return join(parts);
}

/** The material of all this. What floats is rocked where it is drawn: `rock` is its middle (x, z), its phase and how much. */
function afloat(time) {
  const material = new THREE.MeshStandardMaterial({ color: 0xdedede, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRock = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rock;\nuniform float uRock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec2 lean = vec2(0.035 * sin(uRock * 1.25 + rock.z), 0.012 * sin(uRock * 0.9 + rock.z * 2.0));
transformed.y += rock.w * (dot(position.xz - rock.xy, lean) + 0.035 * sin(uRock * 1.7 + rock.z));
transformed.x -= rock.w * (position.y + 1.2) * lean.x;`);
  };
  return material;
}

/** Everything between two bridges for gaps of one of the four kinds, about their middle; solid(kind, ...) hears what cannot be walked through. */
function reach(kind, lo, kit, solid) {
  const all = [], rng = mulberry32(700 + kind);
  const put = (g, x, y, z, yaw = 0, s = 1) => all.push([g, x, y, z, yaw, s]);
  const float = (g, x, z, yaw = 0, much = 1, s = 1) => all.push([g, x, WATER, z, yaw, s, rng() * 6.28, much]), add = (...shapes) => { for (const g of shapes) all.push([g]); };
  const L = lo ? 1 : 0;
  for (const s of [1, -1]) {
    const e = turnOf(kind, s), out = s * Math.PI / 2, X = (d) => s * (d - HALF), Z = (u) => e * u, along = (hue) => out + (hue % 2 ? Math.PI / 2 : -Math.PI / 2);
    const slab = (d0, d1, u0, u1, y0, y1, hex, lower) => all.push([once(`${hex} ${lower}`, () => box(1, 1, 1, 0, 0, 0, hex, 0, lower)), X((d0 + d1) / 2), y0, Z((u0 + u1) / 2), 0, [d1 - d0, y1 - y0, u1 - u0]]);
    /** A stone platform out to d1 with steps down to the water, painted by turns. */
    const platform = (d1, u0, u1, from, to) => {
      slab(0.1, d1, u0, u1, -2.4, TOP - 0.02, STONE, WET);
      const m = lo ? 3 : Math.round((u1 - u0) / 1.5), n = lo ? 2 : 5;
      add(sheet(n, m, (a, b) => [X(0.1 + a * (d1 - 0.1)), TOP, Z(u0 + b * (u1 - u0))], () => shade(SLAB, 0.8 + rng() * 0.26)));
      slab(d1 - 0.3, d1 + 0.04, u0 - 0.04, u1 + 0.04, -0.2, TOP + 0.03, OCHRE);
      for (let i = 0; i < (lo ? 3 : 6); i++) { const k = lo ? 2 : 1; slab(d1 + 0.34 * k * i, d1 + 0.34 * k * (i + 1), from, to, -2.4, TOP - 0.21 * k * (i + 1), i % 2 ? OCHRE : LIME, WET); }
      solid('floor', X(d1 / 2), Z((u0 + u1) / 2), d1 / 2, (u1 - u0) / 2);
    };
    const shadeOf = (d, u, r) => { if (!lo) add(tinted(new THREE.CircleGeometry(r, 12).rotateX(-Math.PI / 2).translate(X(d), TOP + 0.02, Z(u)), 0x6d6149)); };
    const parasol = (d, u, n, base = TOP) => {
      const yaw = rng() * 6.28, seat = rng() < 0.75, lx = Math.sin(yaw) * 0.55, lz = Math.cos(yaw) * 0.55;
      put(kit.umbrellas[n % kit.umbrellas.length][L], X(d), base, Z(u), yaw, 0.92 + rng() * 0.2);
      if (base === TOP) shadeOf(d, u, 1.35);
      if (!lo && seat) put(kit.bed, X(d) + lx * 1.6, base + 0.01, Z(u) + lz * 1.6, yaw + Math.PI / 2 + (rng() - 0.5) * 0.4);
      solid('post', X(d), Z(u), 0.16, 2.3);
      if (seat) solid('block', X(d) + lx * 1.6, Z(u) + lz * 1.6, 0.9, 0.55, base + 0.46, yaw + Math.PI / 2);
    };
    const temple = (n, d, u) => { put(kit.shrines[n][L], X(d), TOP, Z(u), out); const w = kit.shrines[n].w; solid('block', X(d), Z(u), w * 0.6, w * 0.6, w * 2.8, 0); };
    const pole = (d, u, n) => { put(kit.flags[n % 3][L], X(d), TOP, Z(u), -0.5 + rng() * 0.9); solid('post', X(d), Z(u), 0.12, 6); };
    const pots = (d, u, n) => { if (!lo) for (let k = 0; k < n; k++) put(kit.pot, X(d + (rng() - 0.5) * 0.9), TOP, Z(u + (k - n / 2) * 0.42), 0, 0.85 + rng() * 0.5); };
    const boat = (list, n, d, u, flip, size = 1) => { float(list[n % list.length][L], X(d), Z(u), (flip ? Math.PI : 0) + (rng() - 0.5) * 0.12, 1, size); solid('boat', X(d), Z(u), 1, 4.2); };
    /** A sari laid down a flight whose top edge is at d, y and whose steps are `deep` and `tall`. */
    const sari = (d, y, u, deep, tall, steps, wide) => {
      const n = Math.floor(rng() * CLOTHS.length), hex = CLOTHS[n], edge = CLOTHS[(n + 3) % CLOTHS.length];
      const cloth = once(`sari ${n} ${deep} ${steps} ${lo}`, () => sheet(lo ? 1 : 3, steps * 2, (a, b) => { const j = Math.round(b * steps * 2), i = j >> 1; return [a - 0.5 + 0.05 * Math.sin(i * 2), 0.025 - i * tall, i * deep + (j % 2 ? deep + 0.02 : 0.02)]; }, (i) => (lo || i === 1 ? hex : edge)));
      all.push([cloth, X(d), y, Z(u + wide / 2), out, [wide, 1, 1]]);
    };

    // the platform at the end of the steps, over the city's landing stage, with a round bastion at its corner
    platform(7.4, 27, 36.3, 31.2, 36.2);
    add(ring(2.2, 2.1, 2.6, X(7.5), -2.4, Z(28.9), STONE, lo ? 6 : 12), ring(2.24, 2.24, 0.16, X(7.5), 0.12, Z(28.9), OCHRE, lo ? 6 : 12), tinted(new THREE.CircleGeometry(2.24, lo ? 6 : 12).rotateX(-Math.PI / 2).translate(X(7.5), 0.28, Z(28.9)), SLAB));
    solid('post', X(7.5), Z(28.9), 2.2, 0.3);
    const v = kind * 2 + (s > 0 ? 0 : 1);
    parasol(7.6, 28.9, 0, 0.28);
    parasol(4.6, 33.6, v + 1);
    parasol(3.6, 29, v + 2);
    temple(v % 2, 1.75, 34.3);
    pole(6.7, 35.6, v); pole(0.75, 31.6, v + 1);
    if (v % 3) pole(6.6, 31.5, v + 2);
    pots(6.7, 33, 4);
    sari(7.4 + 0.34, TOP - 0.21, 32, 0.34, 0.21, 3, 1); sari(7.4 + 0.34, TOP - 0.21, 34.2, 0.34, 0.21, 3, 0.9);
    boat(kit.shikaras, v, 11.2, 32.2 - (v % 3), v % 2);

    if (s < 0 && kind % 2) {
      // no city boats lie along these steps: a broad ghat covers them
      platform(5.4, 2.5, 25, 3, 24.6);
      temple(2, 2.3, 13.5); temple(kind === 1 ? 0 : 1, 1.6, 18.2);
      for (const [d, u, n] of [[3.9, 9.6, 1], [4, 17, 0], [3.7, 21.4, 2], [1.8, 5.2, 0], [4.2, 4.6, 3]]) parasol(d, u, n + kind);
      pole(4.7, 12, 0); pole(4.7, 15, 1); pole(0.9, 24, 2);
      if (!lo) put(kit.line, X(1.5), TOP, Z(9.2), Math.PI / 2);
      for (let k = 0; k < 5; k++) sari(5.74, TOP - 0.21, 3.6 + k * 4.1 + rng() * 1.4, 0.34, 0.21, 3 + (k % 2), 0.9 + rng() * 0.5);
      pots(4.8, 19, 4);
      boat(kit.fishers, v, 9.6, 7.5, true); boat(kit.shikaras, v + 1, 10, 19, false);
    } else {
      for (let k = 0; k < 4; k++) sari(0.02, -0.42, 3 + k * 5.8 + rng() * 2.4, 0.42, 0.18, 4, 0.9 + rng() * 0.5); // washing on the city's steps
    }

    if (s > 0 ? kind !== 2 : kind % 2 === 0) {
      // a jetty on stilts past the end of the green bank, its head across the stream
      const y = 0.02, planks = (d0, d1, u0, u1, n, across) => { for (let k = 0; k < n; k++) { const a = k / n, b = (k + 0.93) / n, hex = shade(PLANK, 0.8 + Math.floor(rng() * 5) * 0.08); across ? slab(d0 + (d1 - d0) * a, d0 + (d1 - d0) * b, u0 - rng() * 0.12, u1 + rng() * 0.12, y - 0.07, y, hex) : slab(d0 - rng() * 0.1, d1 + rng() * 0.12, u0 + (u1 - u0) * a, u0 + (u1 - u0) * b, y - 0.07, y, hex); } };
      planks(0.15, 9.1, -33.4, -31.6, lo ? 1 : 13, true); planks(9.1, 12.4, -35.8, -28.8, lo ? 1 : 12, false);
      for (const u of [-33.2, -31.8]) slab(0.1, 9.2, u - 0.06, u + 0.06, y - 0.24, y - 0.07, WOOD);
      const pile = (d, u, top) => all.push([once(`pile ${lo}`, () => join([tube(0.095, 0.095, 1, 0, -1, 0, WOOD, lo ? 3 : 6), ring(0.1, 0.1, 0.75, 0, -1.75, 0, WET, lo ? 3 : 6)])), X(d), top, Z(u), 0, [1, top + 0.85, 1]]);
      for (const d of [3.4, 7]) for (const u of [-33.45, -31.55]) pile(d, u, 0.7);
      for (const d of [9.3, 12.35]) for (const u of [-35.7, -32.3, -28.9]) { pile(d, u, 0.75 + rng() * 0.35); if (d > 12) solid('post', X(d), Z(u), 0.12, 0.9); }
      solid('floor', X(4.6), Z(-32.5), 4.6, 0.9); solid('floor', X(10.75), Z(-32.3), 1.65, 3.5);
      put(kit.umbrellas[2][L], X(11.4), y, Z(-34.4), out, 0.95); solid('post', X(11.4), Z(-34.4), 0.16, 2.3);
      // poles with a net spread over them, and the catch
      for (const u of [-31.6, -29.3]) add(rod([X(9.7), y, Z(u)], [X(9.7), 2.3, Z(u)], 0.05, BAMBOO, lo ? 3 : 5));
      add(rod([X(9.7), 2.25, Z(-31.8)], [X(9.7), 2.25, Z(-29.1)], 0.04, BAMBOO, 3));
      const hang = (a, b) => [X(9.7 + b * b * 0.75 + 0.06 * Math.sin(a * 13)), 2.25 - b * 2.05 + 0.1 * Math.sin(a * Math.PI * 3) * b, Z(-31.6 + a * 2.3)];
      add(lo ? sheet(2, 1, hang, () => shade(INDIGO, 1.2)) : net(7, 6, 2.3, 2.1, hang, 0x4a5a78));
      if (!lo) { for (const [d, u, n] of [[11.7, -32, 0], [11, -31.7, 1], [7.4, -32, 1]]) put(kit.baskets[n], X(d), y, Z(u), rng() * 6); put(kit.egrets[0], X(12.35), 0.86, Z(-28.9), rng() * 6); }
      boat(kit.fishers, v + 1, 11.3, -23.6, v % 2 === 0, 0.95);
    }

    // hyacinth caught along the green bank, and egrets fishing at the edge of it
    for (const [d, u, size] of [[10.5, -16, 1.2], [9.2, -9.6, 1.25], [7.6, -5.6, 0.85]]) float(kit.hyacinth[(v + (u > -10)) % 2][L], X(d), Z(u + rng()), rng() * 6, 0.7, size);
    if (!lo) for (const [d, u, n] of [[9.3, -12, 0], [8.7, -7.9, 1], [9.8, -15.4, 1]]) put(kit.egrets[n], X(d), WATER, Z(u + rng()), out + (rng() - 0.5) * 3);
    if (!lo) { float(kit.offering, X(10.5), Z(-1.5), rng() * 6, 0.8); }
  }

  // midstream, clear of every lane: boats lying to a stake, rafts of hyacinth gone adrift, garlands
  const stake = (x, z) => add(rod([x, -2.5, z], [x + 0.12, 1.1, z], 0.06, BAMBOO, lo ? 3 : 5));
  const adrift = (list, n, x, z, yaw) => { float(list[n % list.length][L], x, z, yaw); solid('boat', x, z, 1, 4.2); stake(x + 1.3, z - 3.4); };
  adrift(kit.fishers, kind, 20.4, -31, 0.05); adrift(kit.fishers, kind + 1, -20.4, 21, Math.PI);
  adrift(kit.shikaras, kind + 1, 0.4, kind % 2 ? 31 : -19, 0.12);
  for (const [x, z, many] of [[-2.6, -30, 2], [2, -7, 2], [19.8, -20, 3], [-19.9, -12, 2], [20.4, 4, 2], [12.2, 24, 2], [3, 21, 1]]) for (let k = 0; k < many; k++) float(kit.hyacinth[k % 2][L], x + Math.sin(k * 2.1 + x) * 1.1 * (k ? 1 : 0), z + k * 1.9, rng() * 6, 0.7, 1 - k * 0.17);
  if (!lo) for (const [x, z] of [[-1.8, -10], [20, -24.8], [2.6, 12], [-12, 9]]) float(kit.offering, x, z, rng() * 6, 0.8, 1.1);
  return pour(all, true);
}

/** A platform with its umbrellas, a shrine and a boat for when they are a few pixels high. */
function speck() {
  const cone = (x, z, hex, y = 2.4) => tinted(new THREE.ConeGeometry(1.7, 0.7, 5).translate(x, y, z), hex);
  return pour([box(9, 1.6, 9.3, 4.4, -1.6, 0, SLAB, 0, WET), cone(7.6, -2.6, STRAW, 2.8), cone(4.6, 2, MARIGOLD), cone(3.6, -2.6, STRAW), box(1.6, 2, 1.6, 1.8, 0, 2.7, LIME), tinted(new THREE.ConeGeometry(1.1, 2.9, 4).translate(1.8, 3.4, 2.7), OCHRE), box(1.7, 0.6, 9, 11.2, -1.2, 0, TEAL), box(2, 0.2, 3.7, 11.2, 0.8, 0, RED)].map((g) => [g]), true);
}

export function river(plan) {
  const { city } = plan, rng = plan.rng(41), time = { value: 0 }, material = afloat(time), both = (make, ...rest) => [make(false, ...rest), make(true, ...rest)];
  const pot = turned([[0.09, 0], [0.2, 0.15], [0.09, 0.31], [0.15, 0.38]], 7, BRASS, 0x7a5420);
  const kit = {
    pot, bed: bed(pot), line: line(4.6, [PINK, CREAM, INDIGO, MARIGOLD, TEAL]), baskets: [basket(true), basket(false)], egrets: [egret(false), egret(true)], offering: offering(rng),
    umbrellas: [both(umbrella, [STRAW, 0x8e7646, 0xa68f62], true), both(umbrella, [MARIGOLD, CREAM], false), both(umbrella, [0x947c50, STRAW, 0x846c40], true), both(umbrella, [RED, YELLOW], false), both(umbrella, [TEAL, CREAM], false)],
    shrines: [[1.5, 0xa28266, CREAM], [1.45, 0x9c5c3e, CREAM], [2.3, 0xa3947a, OCHRE]].map(([w, body, trim]) => Object.assign(both(shrine, w, body, trim), { w })),
    flags: [both(flag, 6, OCHRE, CREAM, MARIGOLD), both(flag, 5.2, MARIGOLD, CREAM, RED), both(flag, 6.6, RED, YELLOW, MARIGOLD)],
    shikaras: [both(shikara, TEAL, YELLOW), both(shikara, RED, CREAM), both(shikara, INDIGO, MARIGOLD)],
    fishers: [both(fisher, INDIGO, RED), both(fisher, TEAL, MARIGOLD), both(fisher, 0x3f6b3c, CREAM)],
    hyacinth: [both(hyacinth, rng), both(hyacinth, rng)],
  };
  const far = [];
  for (let kind = 0; kind < 4; kind++) {
    const solids = [], near = reach(kind, false, kit, (...it) => solids.push(it)), plain = reach(kind, true, kit, () => {}), items = [];
    for (let gap = kind; gap < 28; gap += 4) {
      const mid = -1404 + gap * 104;
      items.push({ x: MID, z: mid, matrix: placed(MID, 0, mid) });
      for (const s of [1, -1]) { const z = mid + turnOf(gap, s) * 31.6, x = MID - s * HALF; far.push({ x: x + s, z, matrix: placed(x, 0, z, s > 0 ? 0 : Math.PI) }); }
      for (const [what, x, z, a, b, high, yaw] of solids) {
        if (what === 'floor') city.addBox(MID + x - a, MID + x + a, mid + z - b, mid + z + b, -3, TOP, false); // walked on, not waded
        else if (what === 'post') plan.post(MID + x, mid + z, a, b, -1.5);
        else if (what === 'boat') plan.block(MID + x, mid + z, 0, a, b, 0.2, -1.5);
        else plan.block(MID + x, mid + z, yaw, a, b, high, -1.5);
      }
    }
    plan.scatter(items, [{ geometry: near, material, to: 20 }, { geometry: plain, material, from: 20, to: 260 }]);
  }
  plan.scatter(far, [{ geometry: speck(), material, from: 260, to: 900, join: 32 }]);
  kept.clear();
  plan.moves((dt) => { time.value = (time.value + dt) % 6283; });
}
