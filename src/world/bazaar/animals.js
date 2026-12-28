import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blobShadow } from '../people.js';
import { within } from '../lean.js';
import { SIGHT } from '../sight.js';
import { placed } from './kit.js';

// The animals of the street: zebu cows, street dogs, goats, pigeons and crows. Every kind is one shape
// that knows three poses; the vertex shader picks the pose, walks the legs and turns heads, tails and wings.

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), TAU = Math.PI * 2;
const NECK = 5, TAIL = 6, JAW = 7, WING = 9; // what a part does; 1 to 4 are legs, a quarter of a stride apart
const FIRST = 1, SECOND = 2, DARK = 0x1f1a17, HORN = 0x5a5146, HOOF = 0x2a241f; // FIRST, SECOND: of the animal's own two colours
const v3 = () => new THREE.Vector3(), _t = v3(), _u = v3(), _s = v3(), _c = new THREE.Color();

/** Skins a row of rings [x, y, z, half width, half height, how far it bends, colour]: corner positions and normals. */
function skin(rings, sides, hint) {
  const p = [], at = (k) => _s.fromArray(rings[Math.max(0, Math.min(rings.length - 1, k))]);
  rings.forEach(([x, y, z, w, h], k) => {
    _t.copy(at(k + 1)).sub(at(k - 1)).normalize();
    if (hint) _u.copy(hint).addScaledVector(_t, -hint.dot(_t)).normalize(); else _u.crossVectors(_t, X).normalize();
    _s.crossVectors(_u, _t);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * TAU, c = Math.cos(a) * w, s = Math.sin(a) * h;
      p.push(x + _s.x * c + _u.x * s, y + _s.y * c + _u.y * s, z + _s.z * c + _u.z * s);
    }
  });
  p.push(...rings[0].slice(0, 3), ...rings[rings.length - 1].slice(0, 3));
  const index = [], n = rings.length, a = n * sides;
  for (let k = 0; k < n; k++) for (let i = 0; i < sides; i++) {
    const b = k * sides + i, c = k * sides + ((i + 1) % sides);
    if (k < n - 1) index.push(b, c, b + sides, c, c + sides, b + sides);
    if (k === 0) index.push(a, c, b);
    if (k === n - 1) index.push(a + 1, b, c);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** parts: { rings, down, curl, sides, does, pivot, hint, flat, worn, both, extra }. down and curl: the rings in the other two poses. */
function beast(parts, fine = true) {
  const list = [];
  for (const part of parts) for (const side of part.both ? [1, -1] : [1]) {
    if (!fine && part.extra) continue;
    const sides = fine ? part.sides : Math.max(3, Math.ceil(part.sides * 0.5));
    const flip = (rings) => rings.filter((_, i) => fine || i % 2 === 0 || i === rings.length - 1).map(([x, ...rest]) => [x * side, ...rest]);
    const down = part.down || part.rings, curl = part.curl || down, hint = part.hint && new THREE.Vector3(...part.hint);
    const own = flip(part.rings), g = skin(own, sides, hint), others = [skin(flip(down), sides, part.flat ? Y : hint), skin(flip(curl), sides, part.curl ? Y : part.flat ? Y : hint)];
    others.forEach((o, k) => {
      const q = o.attributes.position;
      if (!part.flies) for (let i = 0; i < q.count; i++) q.setY(i, Math.max(0.008, q.getY(i))); // the ground is hard
      g.setAttribute(`p${k + 2}`, q); g.setAttribute(`n${k + 2}`, o.attributes.normal);
    });
    const n = g.attributes.position.count, color = [], limb = [];
    const does = Array.isArray(part.does) ? part.does[side > 0 ? 0 : 1] : part.does || 0;
    for (let i = 0; i < n; i++) {
      const r = own[i >= n - 2 ? (i - n + 2) * (own.length - 1) : Math.floor(i / sides)], tint = r[6] ?? part.color ?? FIRST;
      const fixed = tint > 2, up = 0.9 + 0.1 * g.attributes.normal.getY(i); // a little darker below
      color.push(..._c.set(fixed ? tint : 0xffffff).multiplyScalar(up).toArray(), fixed ? 0 : tint); // the fourth says which colour it takes
      limb.push(...(part.pivot || [0, 0]), r[5] ?? (part.does ? 1 : 0), part.worn ? -does : does);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4)); g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 4));
    list.push(g);
  }
  return mergeGeometries(list);
}
const by = (rings, dx, dy, dz) => rings.map(([x, y, z, ...rest]) => [x + dx, y + dy, z + dz, ...rest]);
const eye = (x, y, z, r, pivot) => ({ rings: [[x - r * 0.4, y, z, r * 0.7, r * 0.7], [x + r * 0.35, y, z, r, r], [x + r * 0.8, y, z, r * 0.4, r * 0.4]], sides: 6, does: NECK, pivot, both: true, color: 0x14110f, hint: [0, 1, 0], extra: true });

// ---- the zebu: 1.3 m at the back, a hump over the forelegs, a dewlap from chin to chest, long ears that hang
function cow(fine) {
  const D = -0.53, N = [1.1, 0.5], look = eye(0.112, 1.42, 1.09, 0.026, N);
  const body = [[0, 1.12, -1.0, 0.07, 0.09], [0, 1.05, -0.95, 0.2, 0.22], [0, 1.0, -0.78, 0.275, 0.31], [0, 0.96, -0.5, 0.27, 0.32], [0, 0.93, -0.15, 0.315, 0.355], [0, 0.94, 0.2, 0.3, 0.36], [0, 0.98, 0.45, 0.25, 0.35, 0, 1.3], [0, 1.01, 0.64, 0.17, 0.27, 0, 1.4], [0, 1.03, 0.74, 0.08, 0.14, 0, 1.4]];
  const hump = [[0, 1.2, -0.06, 0.04, 0.05, 0, 1.1], [0, 1.21, 0.05, 0.12, 0.16, 0, 1.3], [0, 1.23, 0.17, 0.15, 0.26, 0, 1.6], [0, 1.24, 0.31, 0.145, 0.265, 0, 1.6], [0, 1.23, 0.45, 0.11, 0.19, 0, 1.45], [0, 1.22, 0.6, 0.04, 0.07, 0, 1.3]];
  const neck = [[0, 1.06, 0.34, 0.17, 0.24, 0, 1.35], [0, 1.17, 0.66, 0.155, 0.225, 0.2, 1.4], [0, 1.29, 0.85, 0.12, 0.17, 0.6, 1.35], [0, 1.38, 0.99, 0.105, 0.13, 1, 1.2]];
  const head = [[0, 1.5, 0.9, 0.06, 0.06], [0, 1.475, 0.96, 0.115, 0.115], [0, 1.41, 1.07, 0.125, 0.13], [0, 1.31, 1.2, 0.085, 0.1], [0, 1.215, 1.31, 0.068, 0.08], [0, 1.15, 1.385, 0.085, 0.078, 1, 0x4a4039], [0, 1.1, 1.435, 0.07, 0.055, 1, 0x2c2624]];
  const jaw = [[0, 1.33, 1.04, 0.07, 0.07], [0, 1.22, 1.17, 0.06, 0.055], [0, 1.115, 1.32, 0.062, 0.036, 1, 0x3a322d], [0, 1.085, 1.385, 0.045, 0.02, 1, 0x3a322d]];
  const flap = [[0, 1.23, 1.05, 0.02, 0.03, 0.95], [0, 1.1, 0.95, 0.028, 0.09, 0.65, 1.2], [0, 0.93, 0.86, 0.03, 0.13, 0.35, 1.2], [0, 0.79, 0.75, 0.036, 0.13, 0.12, 1.2], [0, 0.7, 0.56, 0.05, 0.1, 0, 1.2], [0, 0.68, 0.32, 0.05, 0.07, 0, 1.2]];
  const ear = [[0.09, 1.47, 0.95, 0.022, 0.03], [0.18, 1.455, 0.955, 0.04, 0.06], [0.27, 1.37, 0.965, 0.048, 0.068], [0.325, 1.26, 0.97, 0.034, 0.045, 1, 1.6], [0.35, 1.17, 0.975, 0.006, 0.01, 1, 2]];
  const horn = [[0.06, 1.53, 0.93, 0.036, 0.036], [0.13, 1.61, 0.915, 0.032, 0.032], [0.175, 1.72, 0.91, 0.026, 0.026], [0.17, 1.83, 0.94, 0.018, 0.018, 1, DARK], [0.14, 1.9, 0.97, 0.004, 0.004, 1, DARK]];
  const fore = [[0.1, 1.08, 0.38, 0.04, 0.06], [0.16, 0.86, 0.42, 0.085, 0.13], [0.165, 0.58, 0.4, 0.062, 0.075], [0.16, 0.42, 0.41, 0.055, 0.058], [0.155, 0.36, 0.41, 0.043, 0.045], [0.155, 0.15, 0.4, 0.038, 0.042], [0.155, 0.1, 0.41, 0.048, 0.055], [0.155, 0.075, 0.42, 0.052, 0.062, 1, HOOF], [0.155, 0, 0.43, 0.06, 0.075, 1, HOOF]];
  const hind = [[0.1, 1.15, -0.72, 0.06, 0.08], [0.175, 0.9, -0.69, 0.1, 0.2], [0.185, 0.66, -0.68, 0.075, 0.12], [0.165, 0.48, -0.8, 0.05, 0.065], [0.16, 0.4, -0.82, 0.045, 0.058], [0.155, 0.15, -0.77, 0.038, 0.042], [0.155, 0.1, -0.76, 0.048, 0.055], [0.155, 0.075, -0.75, 0.052, 0.062, 1, HOOF], [0.155, 0, -0.74, 0.06, 0.075, 1, HOOF]];
  const tail = [[0, 1.2, -0.94, 0.035, 0.035, 0], [0, 1.13, -1.04, 0.03, 0.03, 0.1], [0, 0.85, -1.08, 0.02, 0.02, 0.5], [0, 0.56, -1.07, 0.017, 0.017, 0.85], [0, 0.5, -1.07, 0.04, 0.045, 0.9, DARK], [0, 0.36, -1.07, 0.042, 0.045, 1, DARK], [0, 0.22, -1.07, 0.006, 0.006, 1, DARK]];
  const rope = [];
  for (let k = 0; k <= 28; k++) { // marigolds, two and two
    const a = (k / 28) * TAU, r = k % 2 ? 0.05 : 0.026, drop = (1 - Math.cos(a)) / 2;
    rope.push([Math.sin(a) * (0.19 - drop * 0.03), 1.41 - drop * 0.66, 0.6 + drop * 0.3, r, r, 0.2, Math.floor(k / 2) % 2 ? 0x9a4408 : 0xa06a0e]);
  }
  const low = (rings) => by(rings, 0, D, 0);
  return beast([
    { rings: body, down: low(body).map(([x, y, z, w, h, ...r]) => [x, y, z, w * 1.12, h, ...r]), sides: 12 }, { rings: hump, down: low(hump), sides: 8 },
    { rings: neck, down: low(neck), sides: 10, does: NECK, pivot: N }, { rings: head, down: low(head), sides: 10, does: NECK, pivot: N }, { rings: jaw, down: low(jaw), sides: 6, does: JAW, pivot: N, extra: true },
    { rings: flap, down: low(flap), sides: 6, does: NECK, pivot: N }, { rings: ear, down: low(ear), sides: 6, does: NECK, pivot: N, both: true, hint: [0, 0.55, 0.83] },
    { rings: horn, down: low(horn), sides: 6, does: NECK, pivot: N, both: true, color: HORN, hint: [0, 0, 1] },
    { ...look, down: low(look.rings) },
    { rings: fore, down: [[0.12, 0.5, 0.36, 0.04, 0.06], [0.2, 0.26, 0.44, 0.09, 0.12], [0.2, 0.13, 0.62, 0.065, 0.07], [0.19, 0.08, 0.8, 0.055, 0.058], [0.18, 0.05, 0.78, 0.043, 0.045], [0.14, 0.045, 0.58, 0.038, 0.042], [0.13, 0.05, 0.53, 0.045, 0.045], [0.13, 0.05, 0.5, 0.045, 0.045], [0.12, 0.05, 0.42, 0.045, 0.045]], sides: 7, does: [2, 4], pivot: [0.88, 0.42], both: true },
    { rings: hind, down: [[0.14, 0.52, -0.7, 0.06, 0.08], [0.27, 0.3, -0.62, 0.11, 0.2], [0.35, 0.2, -0.36, 0.08, 0.12], [0.39, 0.08, -0.62, 0.05, 0.06], [0.4, 0.06, -0.66, 0.045, 0.05], [0.41, 0.05, -0.42, 0.038, 0.042], [0.41, 0.05, -0.36, 0.045, 0.045], [0.41, 0.05, -0.33, 0.045, 0.045], [0.4, 0.05, -0.25, 0.045, 0.045]], sides: 7, does: [1, 3], pivot: [0.95, -0.7], both: true },
    { rings: tail, down: [[0, 0.67, -0.94, 0.035, 0.035], [0, 0.56, -1.05, 0.03, 0.03], [0.05, 0.25, -1.08, 0.02, 0.02], [0.14, 0.04, -1.1, 0.017, 0.017], [0.19, 0.04, -1.1, 0.03, 0.045], [0.3, 0.04, -1.04, 0.03, 0.045], [0.4, 0.03, -0.96, 0.006, 0.006]], sides: 5, does: TAIL, pivot: [1.18, -0.95] },
    { rings: rope, down: low(rope), sides: 5, does: NECK, pivot: N, worn: true, hint: [0, 0.45, 0.89], extra: true },
  ], fine);
}

// ---- the street dog: lean, sharp ears, a tail that curls over its back. Its other poses: sitting, and asleep in a ring
function dog() {
  const N = [0.47, 0.24], sit = [0, 0.05, -0.17];
  const ring = (deg, y, w, h, r = 0.2) => [Math.sin(deg / 57.3) * r, y, Math.cos(deg / 57.3) * r, w, h];
  const head = [[0, 0.67, 0.33, 0.035, 0.04], [0, 0.68, 0.38, 0.066, 0.064], [0, 0.665, 0.44, 0.056, 0.055], [0, 0.64, 0.49, 0.034, 0.037], [0, 0.62, 0.56, 0.028, 0.028, 1, 1.5], [0, 0.625, 0.585, 0.014, 0.014, 1, DARK]];
  const ear = [[0.04, 0.71, 0.375, 0.03, 0.014], [0.054, 0.765, 0.38, 0.024, 0.01], [0.062, 0.82, 0.395, 0.003, 0.003, 1, 1.6]], look = eye(0.042, 0.685, 0.435, 0.013, N);
  return beast([
    { rings: [[0, 0.46, -0.33, 0.04, 0.05], [0, 0.45, -0.27, 0.085, 0.1], [0, 0.44, -0.08, 0.075, 0.08], [0, 0.42, 0.1, 0.09, 0.115], [0, 0.42, 0.22, 0.085, 0.125], [0, 0.46, 0.31, 0.05, 0.075]],
      down: [[0, 0.06, -0.3, 0.05, 0.05], [0, 0.13, -0.23, 0.11, 0.11], [0, 0.25, -0.11, 0.09, 0.09], [0, 0.36, 0, 0.09, 0.11], [0, 0.44, 0.07, 0.08, 0.11], [0, 0.51, 0.13, 0.05, 0.075]],
      curl: [ring(-175, 0.09, 0.05, 0.05), ring(-150, 0.1, 0.1, 0.1), ring(-105, 0.1, 0.09, 0.095), ring(-55, 0.11, 0.1, 0.11), ring(-15, 0.11, 0.095, 0.11), ring(12, 0.1, 0.07, 0.08)], sides: 8 },
    { rings: [[0, 0.46, 0.22, 0.07, 0.09, 0], [0, 0.56, 0.31, 0.056, 0.07, 0.5], [0, 0.64, 0.37, 0.05, 0.06, 1]], down: [[0, 0.46, 0.06, 0.07, 0.09], [0, 0.59, 0.13, 0.056, 0.07], [0, 0.69, 0.2, 0.05, 0.06]],
      curl: [ring(0, 0.11, 0.075, 0.085), ring(35, 0.1, 0.06, 0.07), ring(65, 0.09, 0.05, 0.06)], sides: 7, does: NECK, pivot: N },
    { rings: head, down: by(head, ...sit), curl: [ring(55, 0.09, 0.035, 0.04), ring(70, 0.085, 0.066, 0.064), ring(88, 0.075, 0.056, 0.055), ring(104, 0.055, 0.034, 0.037, 0.19), ring(125, 0.04, 0.028, 0.028, 0.17), ring(134, 0.04, 0.014, 0.014, 0.16)], sides: 7, does: NECK, pivot: N },
    { rings: ear, down: by(ear, ...sit), curl: [[0.19, 0.13, 0.075, 0.03, 0.014], [0.2, 0.17, 0.05, 0.024, 0.01], [0.2, 0.2, 0.01, 0.003, 0.003]], sides: 4, does: NECK, pivot: N, both: true, hint: [0, 0, 1] },
    { ...look, down: by(look.rings, ...sit), curl: by(look.rings, 0, -0.68, -0.44) },
    { rings: [[0.055, 0.44, 0.23, 0.035, 0.06], [0.066, 0.34, 0.22, 0.034, 0.045], [0.063, 0.22, 0.225, 0.023, 0.025], [0.063, 0.05, 0.23, 0.018, 0.02], [0.063, 0.03, 0.24, 0.024, 0.035, 1, 2], [0.063, 0, 0.25, 0.024, 0.038, 1, 2]],
      down: [[0.05, 0.44, 0.06, 0.035, 0.06], [0.062, 0.34, 0.08, 0.034, 0.045], [0.06, 0.22, 0.1, 0.023, 0.025], [0.06, 0.05, 0.13, 0.018, 0.02], [0.06, 0.03, 0.14, 0.024, 0.035], [0.06, 0, 0.15, 0.024, 0.038]],
      curl: [[-0.06, 0.08, 0.15, 0.03, 0.04], [-0.02, 0.05, 0.1, 0.03, 0.03], [0.02, 0.03, 0.04, 0.02, 0.02], [0.03, 0.03, 0, 0.018, 0.02], [0.03, 0.03, -0.03, 0.02, 0.02], [0.03, 0.03, -0.05, 0.02, 0.02]], sides: 6, does: [3, 1], pivot: [0.42, 0.23], both: true },
    { rings: [[0.05, 0.48, -0.26, 0.04, 0.07], [0.072, 0.38, -0.25, 0.042, 0.072], [0.068, 0.27, -0.25, 0.028, 0.04], [0.063, 0.18, -0.325, 0.018, 0.022], [0.063, 0.05, -0.3, 0.017, 0.02], [0.063, 0.03, -0.285, 0.024, 0.035, 1, 2], [0.063, 0, -0.275, 0.024, 0.038, 1, 2]],
      down: [[0.07, 0.16, -0.24, 0.05, 0.07], [0.105, 0.14, -0.17, 0.05, 0.09], [0.125, 0.15, -0.07, 0.034, 0.05], [0.12, 0.06, -0.15, 0.022, 0.026], [0.12, 0.03, -0.12, 0.018, 0.02], [0.12, 0.025, -0.04, 0.024, 0.024], [0.12, 0.02, 0.0, 0.024, 0.02]],
      curl: [[-0.1, 0.1, -0.15, 0.04, 0.06], [-0.08, 0.09, -0.12, 0.05, 0.07], [-0.02, 0.06, -0.08, 0.03, 0.04], [0, 0.04, -0.12, 0.02, 0.02], [0.05, 0.03, -0.1, 0.018, 0.02], [0.08, 0.03, -0.08, 0.02, 0.02], [0.1, 0.03, -0.06, 0.02, 0.02]], sides: 6, does: [1, 3], pivot: [0.46, -0.26], both: true },
    { rings: [[0, 0.51, -0.31, 0.024, 0.024, 0], [0, 0.6, -0.39, 0.026, 0.026, 0.4], [0, 0.69, -0.385, 0.027, 0.027, 0.7], [0, 0.73, -0.31, 0.022, 0.022, 1, 1.4], [0, 0.69, -0.26, 0.005, 0.005, 1, 1.6]],
      down: [[0, 0.06, -0.32, 0.024, 0.024], [0.05, 0.035, -0.41, 0.026, 0.026], [0.13, 0.03, -0.45, 0.027, 0.027], [0.21, 0.03, -0.43, 0.022, 0.022], [0.26, 0.03, -0.39, 0.005, 0.005]],
      curl: [ring(-178, 0.07, 0.024, 0.024, 0.24), ring(170, 0.05, 0.026, 0.026, 0.27), ring(150, 0.04, 0.027, 0.027, 0.28), ring(130, 0.035, 0.022, 0.022, 0.28), ring(118, 0.03, 0.005, 0.005, 0.27)], sides: 5, does: TAIL, pivot: [0.5, -0.31], hint: [1, 0, 0] },
  ]);
}

// ---- the goat: deep body, thin legs, long flat ears, a beard and swept horns
function goat() {
  const N = [0.6, 0.28], D = -0.33, low = (rings) => by(rings, 0, D, 0), look = eye(0.05, 0.89, 0.5, 0.016, N);
  const body = [[0, 0.58, -0.42, 0.05, 0.06], [0, 0.55, -0.36, 0.115, 0.14], [0, 0.52, -0.12, 0.145, 0.175], [0, 0.52, 0.12, 0.135, 0.17], [0, 0.56, 0.29, 0.1, 0.14], [0, 0.6, 0.37, 0.05, 0.07]];
  const parts = [[body, 9], [[[0, 0.6, 0.27, 0.085, 0.12, 0], [0, 0.72, 0.36, 0.062, 0.085, 0.5], [0, 0.82, 0.42, 0.052, 0.066, 1]], 7, NECK],
    [[[0, 0.89, 0.37, 0.035, 0.035], [0, 0.89, 0.42, 0.056, 0.06], [0, 0.86, 0.5, 0.05, 0.056], [0, 0.8, 0.59, 0.036, 0.042], [0, 0.765, 0.65, 0.034, 0.034, 1, 1.5], [0, 0.75, 0.675, 0.018, 0.016, 1, DARK]], 7, NECK],
    [[[0, 0.79, 0.57, 0.016, 0.03], [0, 0.72, 0.575, 0.014, 0.025], [0, 0.64, 0.57, 0.003, 0.003]], 4, NECK]].map(([rings, sides, does]) => ({ rings, down: low(rings), sides, does, pivot: N }));
  const ear = [[0.045, 0.9, 0.42, 0.01, 0.018], [0.095, 0.865, 0.43, 0.01, 0.035], [0.12, 0.78, 0.44, 0.009, 0.038], [0.125, 0.71, 0.445, 0.003, 0.012]];
  const horn = [[0.028, 0.93, 0.42, 0.02, 0.02], [0.04, 1.0, 0.385, 0.017, 0.017], [0.06, 1.04, 0.31, 0.012, 0.012], [0.08, 1.04, 0.25, 0.003, 0.003]], tail = [[0, 0.61, -0.4, 0.026, 0.02, 0], [0, 0.69, -0.46, 0.028, 0.016, 0.7], [0, 0.74, -0.45, 0.005, 0.005, 1]];
  return beast([...parts, { rings: ear, down: low(ear), sides: 5, does: NECK, pivot: N, both: true, hint: [0, 0.4, 0.92] }, { rings: horn, down: low(horn), sides: 5, does: NECK, pivot: N, both: true, color: HORN }, { ...look, down: low(look.rings) },
    { rings: [[0.07, 0.58, 0.24, 0.04, 0.07], [0.085, 0.42, 0.23, 0.04, 0.055], [0.08, 0.27, 0.23, 0.027, 0.03], [0.078, 0.06, 0.225, 0.02, 0.022], [0.078, 0.045, 0.23, 0.026, 0.032, 1, HOOF], [0.078, 0, 0.24, 0.028, 0.036, 1, HOOF]],
      down: [[0.08, 0.24, 0.24, 0.04, 0.07], [0.11, 0.12, 0.28, 0.04, 0.055], [0.1, 0.05, 0.42, 0.027, 0.03], [0.08, 0.03, 0.3, 0.02, 0.022], [0.075, 0.03, 0.27, 0.024, 0.024], [0.07, 0.03, 0.23, 0.024, 0.024]], sides: 6, does: [2, 4], pivot: [0.5, 0.24], both: true },
    { rings: [[0.07, 0.6, -0.29, 0.05, 0.09], [0.09, 0.46, -0.27, 0.048, 0.09], [0.085, 0.33, -0.27, 0.034, 0.05], [0.08, 0.22, -0.35, 0.023, 0.028], [0.078, 0.06, -0.325, 0.02, 0.022], [0.078, 0.045, -0.32, 0.026, 0.032, 1, HOOF], [0.078, 0, -0.31, 0.028, 0.036, 1, HOOF]],
      down: [[0.08, 0.26, -0.29, 0.05, 0.09], [0.13, 0.14, -0.25, 0.05, 0.09], [0.16, 0.08, -0.13, 0.034, 0.05], [0.17, 0.035, -0.27, 0.023, 0.028], [0.17, 0.03, -0.15, 0.02, 0.022], [0.17, 0.03, -0.12, 0.024, 0.024], [0.17, 0.03, -0.08, 0.024, 0.024]], sides: 6, does: [1, 3], pivot: [0.52, -0.28], both: true },
    { rings: tail, down: low(tail), sides: 4, does: TAIL, pivot: [0.61, -0.4] }]);
}

// ---- pigeon and crow: one bird in two colours. Its other pose is in the air, wings out and feet drawn up
function bird() {
  const N = [0.15, 0.05];
  return beast([
    { rings: [[0, 0.09, -0.2, 0.03, 0.005, 0, 2], [0, 0.11, -0.12, 0.034, 0.018, 0, 1.4], [0, 0.125, -0.05, 0.05, 0.045], [0, 0.135, 0.02, 0.056, 0.058], [0, 0.155, 0.075, 0.042, 0.048, 0, 1.6], [0, 0.175, 0.095, 0.02, 0.025, 0, 2]], sides: 6, flies: true },
    { rings: [[0, 0.16, 0.07, 0.036, 0.042, 0, 2], [0, 0.2, 0.09, 0.025, 0.028, 0.6, 2], [0, 0.23, 0.1, 0.03, 0.028, 1, 1.3], [0, 0.228, 0.125, 0.018, 0.018, 1, 1.3], [0, 0.222, 0.135, 0.008, 0.008, 1, DARK], [0, 0.212, 0.165, 0.002, 0.002, 1, DARK]], sides: 5, does: NECK, pivot: N, flies: true },
    { rings: [[0.04, 0.155, 0.055, 0.012, 0.025, 1, 1.1], [0.055, 0.14, -0.02, 0.012, 0.042, 1, 1.05], [0.045, 0.12, -0.1, 0.01, 0.025, 1, 2], [0.02, 0.105, -0.17, 0.004, 0.006, 1, 2]],
      down: [[0.03, 0.16, 0.02, 0.055, 0.012], [0.15, 0.17, 0.035, 0.06, 0.008], [0.25, 0.17, 0.0, 0.045, 0.005], [0.34, 0.165, -0.06, 0.006, 0.002]], sides: 4, does: WING, pivot: [0.16, 0], both: true, flat: true, flies: true },
    { rings: [[0.02, 0.1, 0.0, 0.006, 0.006], [0.022, 0.0, 0.005, 0.006, 0.012]], down: [[0.015, 0.11, -0.04, 0.006, 0.006], [0.015, 0.1, -0.09, 0.005, 0.005]], sides: 3, both: true, color: 0x7a3a2c, flies: true },
  ]);
}

/** The hide all of them wear. size: how small its patches are; wag: how fast the tail goes; peck: how eagerly it pecks. */
const clock = { value: 0 };
function hide(size, wag, peck = 0) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), ways = { value: new THREE.Vector3(size, wag, peck) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock; shader.uniforms.uWays = ways;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
uniform float uTime; uniform vec3 uWays;
attribute vec3 p2, n2, p3, n3; attribute vec4 limb; // where it turns (height, depth), how much, and what part it is: below zero if of the garland
attribute vec4 pose;  // stride so far, its length, head down, head aside
attribute vec4 coat;  // first colour; which pose, and 10 more if garlanded
attribute vec4 trim;  // second colour; a whole number of its own, and how much of the hide that colour covers
varying vec4 vHide; varying vec3 vTrim;
vec3 bent, face;
void turnBy(float a, vec2 pivot, inout vec2 p, inout vec2 n) {
  mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  p = m * (p - pivot) + pivot; n = m * n;
}`).replace('#include <beginnormal_vertex>', `
float state = mod(coat.w, 10.0), own = floor(trim.w), does = abs(limb.w);
bool stands = state < 0.5;
bent = position; face = stands ? normal : state < 1.5 ? n2 : n3;
vec3 moved = stands ? vec3(0.0) : (state < 1.5 ? p2 : p3) - position; // bent as it stands, then moved into its pose
if (does < 0.5) bent.x *= 1.0 + 0.012 * sin(uTime * 1.7 + own);
else if (does < 4.5) {
  if (stands) {
    float at = pose.x + does * 1.5708, lift = max(0.0, -cos(at)) * pose.y;
    if (bent.y < limb.x * 0.53) turnBy(lift * 1.7, vec2(limb.x * 0.5, limb.y), bent.yz, face.yz);
    turnBy(sin(at) * pose.y - lift * 0.35, limb.xy, bent.yz, face.yz);
  }
} else if (does < 5.5 || (does > 6.5 && does < 7.5)) {
  if (does > 6.0) bent += vec3(0.014 * sin(uTime * 5.0 + own), 0.008 * cos(uTime * 5.0 + own), 0.0) * step(own, 40.0); // chewing
  float awake = state < 1.5 ? 1.0 : 0.0, near = pow(max(0.0, sin(uTime * 2.6 + own * 1.7)), 5.0) * uWays.z;
  turnBy((pose.z + 0.05 * sin(uTime * 0.8 + own) + near) * limb.z * awake, limb.xy, bent.yz, face.yz);
  turnBy(-(pose.w + 0.22 * sin(uTime * 0.31 + own)) * limb.z * limb.z * awake, vec2(0.0, limb.y), bent.xz, face.xz);
} else if (does < 6.5) {
  float flick = pow(max(0.0, sin(uTime * 0.6 + own * 2.1)), 6.0) * 0.6 * sin(uTime * 5.0);
  turnBy((0.2 * sin(uTime * uWays.y + own) + flick) * limb.z * (stands ? 1.0 : 0.15), vec2(0.0, limb.x), bent.xy, face.xy);
} else if (!stands) {
  bent += moved; moved = vec3(0.0);
  turnBy(sign(p2.x) * pose.y * sin(pose.x), vec2(sign(p2.x) * 0.03, limb.x), bent.xy, face.xy);
}
bent += moved;
if (limb.w < 0.0 && coat.w < 9.5) bent = vec3(0.0, limb.x, limb.y); // no garland: shrunk to nothing inside the neck
vec3 objectNormal = face;`).replace('#include <begin_vertex>', 'vec3 transformed = bent;').replace('#include <color_vertex>', `#include <color_vertex>
vColor = vec4(color.a < 0.5 ? color.rgb : color.rgb * mix(coat.rgb, trim.rgb, color.a - 1.0), 1.0);
vTrim = trim.rgb;
vHide = vec4(position * uWays.x + floor(trim.w) * vec3(1.7, 0.9, 2.3), color.a > 0.5 ? fract(trim.w) : 0.0);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vHide; varying vec3 vTrim;').replace('#include <color_fragment>', `#include <color_fragment>
float blotch = sin(vHide.x) + sin(vHide.y * 1.3 + vHide.x * 0.7) + sin(vHide.z * 1.1 - vHide.y * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vTrim, smoothstep(-0.07, 0.07, blotch - 3.2 + 5.0 * vHide.w));`);
  };
  return material;
}

const linear = (list) => list.map((c) => new THREE.Color(c));
// each: the coat, its second colour (hump and neck, ear tips, blotches), and how much of it is blotched
const COWS = [[0xa09c94, 0x77736c, 0], [0xa39c8e, 0x7c766b, 0], [0x827e78, 0x504c48, 0], [0x57341f, 0x38211a, 0], [0x5c3620, 0xa09886, 0.4], [0xa09a8d, 0x25211f, 0.46], [0x2b2624, 0x9c958a, 0.42]];
const DOGS = [[0x7e5a35, 0x553a22, 0], [0x8a7050, 0x614730, 0], [0x67462a, 0x9a907c, 0.36], [0x9a917f, 0x634530, 0.42], [0x2f2723, 0x7a6244, 0.33]];
const GOATS = [[0x26211f, 0x1e1a18, 0], [0x533522, 0x32241b, 0], [0x9d9688, 0x4a3224, 0.44], [0x2a2523, 0x9a9284, 0.42], [0x99907f, 0x766a59, 0]];
const PIGEONS = [[0x666f7c, 0x34434c, 0], [0x6f7680, 0x3b464e, 0], [0x555b65, 0x313b42, 0], [0x8a867c, 0x63493b, 0.4]], CROWS = [[0x211f1e, 0x4a4744, 0]];
const coats = (list) => list.map(([a, b, much]) => [...linear([a, b]), much]);

const SEEN = 95, SMALL = 65;           // metres: cows, and everything lesser
const MOST = { near: 4, cow: 10, dog: 11, goat: 9, bird: 52, blob: 34 }; // 120 matrices a frame at the most
const smooth = (x) => { const k = x < 0 ? 0 : x > 1 ? 1 : x; return k * k * (3 - 2 * k); };

export function animals(plan) {
  const { city } = plan, rng = plan.rng(7741), pick = (list) => list[Math.floor(rng() * list.length)];
  const herd = [], flocks = []; // everything on legs; and the birds, by the flock
  const looks = { cow: coats(COWS), dog: coats(DOGS), goat: coats(GOATS), pigeon: coats(PIGEONS), crow: coats(CROWS) };

  /** Room for something r wide: kept from the other parts, and clear of kiosks and posts that only the solids know of. */
  const room = (x, z, r) => {
    let clear = plan.free(x, z, r);
    if (clear) city.solids.near({ x, z }, r + 1, (s) => { if (Math.hypot(s.x - x, s.z - z) < r + (s.r ?? Math.min(s.hw, s.hl))) clear = false; });
    return clear;
  };
  const own = (x, z, r) => room(x, z, r) && (plan.take(x, z, r), true);
  const animal = (kind, p, yaw, more) => {
    const [coat, trim, much] = pick(looks[kind]), a = { kind, x: p.x, z: p.z, yaw, size: 0.92 + rng() * 0.16, pose: 0, phase: 0, stride: 0, down: 0, aside: 0, seed: 1 + Math.floor(rng() * 80), coat, trim, much, garland: false, ...more };
    herd.push(a);
    return a;
  };
  const still = (a) => {
    a.matrix = placed(a.x, 0, a.z, a.yaw, a.size);
    if (a.kind === 'cow') plan.block(a.x, a.z, a.yaw, 0.32 * a.size, 1.1 * a.size, (a.pose ? 0.8 : 1.35) * a.size);
    else if (a.kind === 'goat') plan.post(a.x, a.z, 0.22, 0.75 * a.size);
  };
  /** Somebody who ambles up and down the parking strip, if a clear run of it can be found from t on. */
  const walker = (kind, side, t, r, least, most, more) => {
    let long = 0;
    for (let p = side.at(t, 1.75); long <= most && t + long < 31 && room(p.x, p.z, r); p = side.at(t + long, 1.75)) long += r * 0.8;
    long -= r * 0.8;
    if (long < least) return false;
    for (let s = 0; s <= long; s += r) { const p = side.at(t + s, 1.75); plan.take(p.x, p.z, r); }
    const from = side.at(t, 1.75), to = side.at(t + long, 1.75);
    const a = animal(kind, from, 0, { way: { x: from.x, z: from.z, dx: (to.x - from.x) / long, dz: (to.z - from.z) / long, long, yaw: Math.atan2(to.x - from.x, to.z - from.z) }, matrix: new THREE.Matrix4(), ...more });
    if (kind === 'cow') a.solid = { x: from.x, z: from.z, yaw: 0, hw: 0.32, hl: 1.1, y0: 0, y1: 1.35 };
    return true;
  };
  /** at: the middle, on something y high; wide, deep: how far they are strewn, along the way `yaw` looks aside and ahead. */
  const flock = (kind, count, x, y, z, yaw, wide, deep, ox = x, oz = z) => {
    const birds = [], c = Math.cos(yaw), s = Math.sin(yaw);
    for (let k = 0; k < count; k++) {
      const a = (rng() - rng()) * wide, b = (rng() - rng()) * deep, [coat, trim, much] = pick(looks[kind]);
      birds.push({ x: x + c * a + s * b, z: z - s * a + c * b, yaw: deep ? rng() * TAU : yaw + (rng() < 0.7 ? 0 : Math.PI) + (rng() - 0.5), size: (kind === 'crow' ? 1.45 : 1.12) * (0.92 + rng() * 0.16), lag: rng(), seed: 1 + Math.floor(rng() * 80), coat, trim, much });
    }
    flocks.push({ x, y, z, ox, oz, birds, up: 0, calm: 9, turn: rng() < 0.5 ? 1 : -1 });
  };

  for (const side of plan.sides) {
    const busy = side.market ? 1 : side.old ? 0.75 : side.harbour ? 0.12 : 0.32, along = side.face + Math.PI / 2, dice = () => rng() * 54 - 27;
    if (rng() < busy * 0.35) walker('cow', side, dice(), 1.15, 5, 16, { garland: rng() < 0.4 });
    if (rng() < busy * 0.8) { // a few cows that have found each other
      let t = dice();
      for (let n = 1 + Math.floor(rng() * 3), tries = 0; n && tries < 9; tries++, t += 1.3) {
        const lies = rng() < 0.45, p = side.at(t, 1.6 + rng() * 0.3), ahead = along + (rng() < 0.5 ? 0 : Math.PI);
        if (Math.abs(t) > 31 || !own(p.x, p.z, 1.15)) continue;
        const a = animal('cow', p, ahead + (rng() - 0.5) * (lies ? 0.7 : 1.9), { pose: lies ? 1 : 0, down: lies ? 0 : rng() < 0.4 ? 0.75 : 0.05, aside: (rng() - 0.5) * 0.7, garland: rng() < 0.35 });
        still(a);
        if (!lies && rng() < 0.3) flock('crow', 1, p.x - Math.sin(a.yaw) * 0.3, 1.255 * a.size, p.z - Math.cos(a.yaw) * 0.3, a.yaw + 1, 0, 0);
        n--; t += 1.2;
      }
    }
    for (let n = rng() < busy * 0.8 ? 1 + Math.floor(rng() * 3) : 0, t = dice(); n; n--, t += 1.5 + rng() * 2) { // dogs
      if (Math.abs(t) > 31) break;
      const does = rng();
      if (does < 0.22) { walker('dog', side, t, 0.7, 7, 22); continue; }
      const p = side.at(t, does < 0.45 ? -3.68 : does < 0.7 ? -0.8 : 0.9 + rng());
      if (own(p.x, p.z, 0.45)) still(animal('dog', p, rng() < 0.7 ? side.face + (rng() - 0.5) * 1.6 : rng() * TAU, { pose: does < 0.6 ? 2 : does < 0.85 ? 1 : 0, aside: (rng() - 0.5) * 0.8 }));
    }
    if (side.old && rng() < 0.45) { // goats, close together, a kid or two among them
      const t = dice();
      for (let k = 0, n = 3 + Math.floor(rng() * 3); k < n; k++) {
        const a = (k / n) * TAU, p = side.at(t + Math.cos(a) * (1.1 + rng() * 0.5), 1.8 + Math.sin(a) * 1.05), pose = rng() < 0.25 ? 1 : 0;
        if (own(p.x, p.z, 0.42)) still(animal('goat', p, rng() * TAU, { pose, down: pose ? 0 : rng() < 0.45 ? 1 : 0, aside: (rng() - 0.5) * 0.9, size: rng() < 0.25 ? 0.6 : 0.9 + rng() * 0.2 }));
      }
    }
    if (rng() < busy * 0.55) {
      const p = side.at(dice(), 1.8);
      if (own(p.x, p.z, 1.5)) flock('pigeon', 9 + Math.floor(rng() * 6), p.x, 0, p.z, side.face, 2.2, 1.2, p.x + side.nx * 9, p.z + side.nz * 9);
    }
  }
  for (const p of city.parks) if (p.plaza || p.square) for (let k = 0; k < 14; k++) { // the paved squares
    const x = p.x + (rng() - 0.5) * 66, z = p.z + (rng() - 0.5) * 66;
    if (own(x, z, 1.8)) flock('pigeon', 12, x, 0, z, rng() * TAU, 2.2, 2.2);
  }
  for (const w of plan.walls) { // along the top of the parapet, which stands out a little from the wall
    if (w.h < 5 || w.h > 17 || rng() > (w.market ? 0.3 : 0.12)) continue;
    const crows = rng() < 0.4, off = (rng() - 0.5) * w.w * 0.5;
    flock(crows ? 'crow' : 'pigeon', crows ? 1 + Math.floor(rng() * 3) : 5 + Math.floor(rng() * 6), w.x + w.nx * 0.2 + w.nz * off, w.h + 1.55, w.z + w.nz * 0.2 - w.nx * off, w.face, Math.min(w.w * 0.22, 2), 0, w.x + w.nx * 9, w.z + w.nz * 9);
  }

  const make = (geometry, material, most) => {
    const g = geometry.clone(), m = new THREE.InstancedMesh(g, material, most);
    for (const name of material.vertexColors ? ['pose', 'coat', 'trim'] : []) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage));
    m.frustumCulled = false; m.count = 0;
    city.group.add(m);
    return m;
  };
  const cowhide = hide(3.6, 1.3), coat = hide(9, 3), feathers = hide(16, 1, 1.5), [patch, dark] = blobShadow();
  const mesh = { near: make(cow(true), cowhide, MOST.near), cow: make(cow(false), cowhide, MOST.cow), dog: make(dog(), coat, MOST.dog), goat: make(goat(), coat, MOST.goat), bird: make(bird(), feathers, MOST.bird), blob: make(patch, dark, MOST.blob) };
  const all = Object.values(mesh);

  const put = (m, matrix, a, phase, stride, down, aside, pose) => {
    const k = m.count++, { pose: P, coat: C, trim: T } = m.geometry.attributes;
    matrix.toArray(m.instanceMatrix.array, k * 16);
    P.setXYZW(k, phase, stride, down, aside);
    C.setXYZW(k, a.coat.r, a.coat.g, a.coat.b, pose + (a.garland ? 10 : 0));
    T.setXYZW(k, a.trim.r, a.trim.g, a.trim.b, a.seed + a.much);
  };
  const _q = new THREE.Quaternion(), _p = v3(), _k = v3(), _m = new THREE.Matrix4();
  const stand = (m, x, y, z, yaw, sx, sz = sx) => m.compose(_p.set(x, y, z), _q.setFromAxisAngle(Y, yaw), _k.set(sx, sx, sz));

  /** Up and down their run, resting at both ends: where they are follows from the clock alone. */
  const amble = (a, t) => {
    const big = a.kind === 'cow', speed = big ? 0.5 : 1.5, rest = big ? 9 : 4, turn = big ? 5 : 1.2, w = a.way, go = w.long / speed;
    const u = (t + a.seed * 7) % (2 * (go + rest + turn)), back = u >= go + rest + turn, v = back ? u - go - rest - turn : u, s = Math.min(v, go) * speed, at = back ? w.long - s : s;
    const round = Math.max(0, v - go - rest), full = big ? 0.34 : 0.5;
    a.x = w.x + w.dx * at; a.z = w.z + w.dz * at;
    a.yaw = w.yaw + (back ? Math.PI : 0) + smooth(round / turn) * Math.PI;
    a.stride = round ? full * 0.45 * Math.min(1, (turn - round) * 3, round * 3) : full * Math.max(0, Math.min(1, v * 2, (go - v) * 2));
    a.phase = round ? round * 4 : (s * TAU) / (4 * full * (big ? 0.88 : 0.42) * a.size); // so that the feet do not slide
    stand(a.matrix, a.x, 0, a.z, a.yaw, a.size);
    if (a.solid) { a.solid.x = a.x; a.solid.z = a.z; a.solid.yaw = a.yaw; }
  };

  // Who is about: gathered again whenever the focus has gone a few metres.
  const last = v3().set(1e9, 0, 0), was = v3(), about = [], aloft = [], solid = [];
  const gather = (focus) => {
    last.copy(focus);
    about.length = aloft.length = solid.length = 0;
    for (const a of herd) {
      a.far = Math.hypot(a.x - focus.x, focus.y, a.z - focus.z) - (a.way ? 8 : 0);
      if (a.far < within(a.kind === 'cow' ? SEEN : SMALL)) { about.push(a); if (a.solid) solid.push(a.solid); }
    }
    about.sort((a, b) => a.far - b.far); // the nearest come first where there is not room for all
    for (const f of flocks) if ((f.far = Math.hypot(f.x - focus.x, f.y - focus.y, f.z - focus.z)) < within(SMALL)) aloft.push(f);
    aloft.sort((a, b) => a.far - b.far);
  };
  city.solids.movers.push(() => solid);

  let speed = 0;
  plan.moves((dt, focus, t) => {
    clock.value = t;
    if (dt > 0) speed = Math.min(80, focus.distanceTo(was) / dt);
    was.copy(focus);
    if (last.distanceToSquared(focus) > 25) gather(focus);
    for (const m of all) m.count = 0;

    for (const a of about) {
      if (a.way) amble(a, t);
      if (!SIGHT.sees(a.x, 0.7, a.z, 1.5)) continue;
      const big = a.kind === 'cow', close = big && Math.hypot(a.x - focus.x, focus.y, a.z - focus.z) < 22 && mesh.near.count < MOST.near;
      const m = close ? mesh.near : mesh[a.kind];
      if (m.count >= m.instanceMatrix.count) continue;
      put(m, a.matrix, a, a.phase, a.stride, a.down, a.aside, a.pose);
      if (mesh.blob.count < MOST.blob) {
        const wide = (big ? 1.25 : a.kind === 'goat' ? 0.6 : 0.42) * a.size, long = (big ? 2.7 : a.kind === 'goat' ? 1.15 : a.pose === 2 ? 0.7 : 0.95) * a.size;
        stand(_m, a.x, 0.02, a.z, a.yaw, wide, long).toArray(mesh.blob.instanceMatrix.array, mesh.blob.count++ * 16);
      }
    }

    for (const f of aloft) {
      const scare = speed > 9 ? 15 : 6.5, near = Math.hypot(f.x - focus.x, (f.y - focus.y) * 0.8, f.z - focus.z) < scare;
      let shy = near;
      if (!shy) for (const e of city.others?.() || []) if (e.alive && Math.hypot(f.x - e.pos.x, f.y - e.pos.y, f.z - e.pos.z) < 7) shy = true;
      f.calm = shy ? 0 : f.calm + dt;
      f.up = Math.max(0, Math.min(1.3, f.up + (f.calm < 6 ? dt / 1.1 : -dt / 3.2)));
      if (!SIGHT.sees(f.x, f.y + 4, f.z, 14)) continue;
      for (const b of f.birds) {
        if (mesh.bird.count >= MOST.bird) break;
        const w = smooth(f.up - b.lag * 0.3); // some are off before the others
        if (w <= 0) { stand(_m, b.x, f.y, b.z, b.yaw, b.size); put(mesh.bird, _m, b, 0, 0, 0, 0, 0); continue; }
        const a = f.turn * (t * 1.25 + b.lag * 1.9), r = 4.5 + ((b.seed * 7) % 10) * 0.32, tx = f.ox + Math.cos(a) * r, tz = f.oz + Math.sin(a) * r, ty = f.y + 6.5 + ((b.seed * 3) % 7) * 0.45 + Math.sin(t * 0.9 + b.seed) * 0.6;
        const rise = f.calm < 6 ? 1 : -1, dx = -Math.sin(a) * f.turn * w + (tx - b.x) * 0.25 * (1 - w) * rise, dz = Math.cos(a) * f.turn * w + (tz - b.z) * 0.25 * (1 - w) * rise;
        stand(_m, b.x + (tx - b.x) * w, f.y + (ty - f.y) * Math.sqrt(w), b.z + (tz - b.z) * w, Math.atan2(dx, dz), b.size * 1.1);
        put(mesh.bird, _m, b, t * (w < 1 ? 38 : 27) + b.seed, 0.95, 0, 0, 1);
      }
    }

    for (const m of all) {
      m.instanceMatrix.needsUpdate = true;
      if (m !== mesh.blob) for (const name of ['pose', 'coat', 'trim']) m.geometry.attributes[name].needsUpdate = true;
    }
  });
  console.warn('TRIS', JSON.stringify(Object.fromEntries(Object.entries(mesh).map(([k, m]) => [k, m.geometry.index.count / 3]))), 'N', herd.length, flocks.length);
  const nearest = (list, x, z, ok) => list.filter(ok).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 4).map((a) => `${a.x.toFixed(1)},${(a.y || 0).toFixed(1)},${a.z.toFixed(1)},${(a.yaw || 0).toFixed(2)}`).join(' | ');
  for (const [n, l, ok] of [['stand', herd, (a) => a.kind === 'cow' && !a.pose && !a.way], ['lie', herd, (a) => a.kind === 'cow' && a.pose], ['walk', herd, (a) => a.kind === 'cow' && a.way], ['sleep', herd, (a) => a.kind === 'dog' && a.pose === 2], ['sit', herd, (a) => a.kind === 'dog' && a.pose === 1], ['trot', herd, (a) => a.kind === 'dog' && a.way], ['goat', herd, (a) => a.kind === 'goat'], ['pigeon', flocks, (a) => a.y === 0], ['roof', flocks, (a) => a.y > 5], ['back', flocks, (a) => a.y > 1 && a.y < 2]]) console.warn(n, nearest(l, n === 'goat' ? -720 : 60, n === 'goat' ? 0 : -160, ok));
}
