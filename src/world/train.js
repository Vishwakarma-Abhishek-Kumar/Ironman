import * as THREE from 'three';
import { tint, box, merge, along, mirrored } from './pieces.js';

// The metro's trains: stainless steel cars with a rounded nose, windows to see in by, benches along
// the walls, poles, straps and passengers, on wheels, with a current collector on the roof.
// Heights below are above the rail unless they say otherwise; a car's middle is over z = 0.

export const RAIL = 10.35; // height of the track
export const CAR = 19.6;   // length of a car

const PI = Math.PI, HALF = CAR / 2;
const W = 1.42;            // half as wide as they are
const SKIRT = 0.7, FLOOR = 1.02, CEILING = 3.42, EAVES = 3.1;
const SILL = 1.86, HEAD = 2.92; // of the windows
const DOOR = 0.7, LINTEL = 3.02; // half the width of a doorway, and its height
const NOSE = HALF - 1.9;   // where the nose of an end car begins
const BULKHEAD = NOSE - 0.75; // the wall behind the driver

const STEEL = 0x9aa1a9, WHITE = 0xd9dad6, BLUE = 0x1f4f9c, SAFFRON = 0xe08a1e, DARK = 0x2b2d31, BLACK = 0x07090c, RUBBER = 0x17191c;
// the roof's curve, from the top of the wall to the middle: [half width, height]
const ROOF = [[W, EAVES], [W - 0.035, 3.27], [W - 0.13, 3.45], [W - 0.33, 3.62], [W - 0.68, 3.75], [W - 1.1, 3.83], [0, 3.85]];
const DOORS = { true: [-7.3, -2.9, 1.5, 5.9], false: [-7.2, -2.4, 2.4, 7.2] };

/** Collects flat four-cornered faces, each with a colour. */
class Faces {
  constructor() { this.at = []; this.normal = []; this.tone = []; this.c = new THREE.Color(); }

  /** Corners anticlockwise as seen from outside; `n` where it is not simply square on to the face. */
  add(corners, hex, n) {
    this.c.set(hex);
    if (!n) {
      const [a, b, d] = corners, u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]);
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...x) || 1;
      n = corners.map(() => x.map((v) => v / l));
    }
    for (const i of [0, 1, 2, 0, 2, 3]) { this.at.push(...corners[i]); this.normal.push(...n[i]); this.tone.push(this.c.r, this.c.g, this.c.b); }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.tone, 3));
    return g;
  }
}

/**
 * An upright wall along z at `x`, seen from the side `face` (1: from +x), in bands of colour
 * [from, to, colour], with holes [z0, z1, bottom, top] left open.
 */
function wall(out, x, face, z0, z1, bands, holes) {
  const sheet = (a, b, y0, y1, hex) => {
    if (b - a < 1e-3 || y1 - y0 < 1e-3) return;
    const [p, q] = face > 0 ? [b, a] : [a, b];
    out.add([[x, RAIL + y0, p], [x, RAIL + y0, q], [x, RAIL + y1, q], [x, RAIL + y1, p]], hex);
  };
  let at = z0;
  for (const [a, b, low, high] of [...holes].sort((m, n) => m[0] - n[0]).concat([[z1, z1, 0, 0]])) {
    for (const [y0, y1, hex] of bands) {
      sheet(at, a, y0, y1, hex);
      sheet(a, b, y0, Math.min(y1, low), hex);
      sheet(a, b, Math.max(y0, high), y1, hex);
    }
    at = b;
  }
}

const doorways = (lead) => DOORS[lead].map((z) => [z - DOOR, z + DOOR, FLOOR, LINTEL]);
/** The windows, between the doors and beyond the last of them. */
function windows(lead) {
  const doors = DOORS[lead], end = lead ? BULKHEAD : HALF, list = [];
  for (let i = 0; i <= doors.length; i++) {
    const a = i ? doors[i - 1] + DOOR + 0.32 : -HALF + 0.55, b = i < doors.length ? doors[i] - DOOR - 0.32 : end - 0.5;
    if (b - a < 0.6) continue;
    if (b - a > 2.4) { const m = (a + b) / 2; list.push([a, m - 0.06, SILL, HEAD], [m + 0.06, b, SILL, HEAD]); } else list.push([a, b, SILL, HEAD]);
  }
  return list;
}

const LIVERY = [[SKIRT, 0.86, 0x53575d], [0.86, 1.36, STEEL], [1.36, 1.68, BLUE], [1.68, 1.74, SAFFRON], [1.74, 3.0, STEEL], [3.0, EAVES, BLUE]];

/** The roof, drawn out along z. */
function roof(z0, z1) {
  const half = ROOF.map(([x, y], i) => [x, RAIL + y, i < 2 ? STEEL : 0x8b9299]).reverse();
  return along(mirrored([[0, RAIL + 3.6, DARK], [W, RAIL + EAVES - 0.01, STEEL], ...half.reverse().slice(1)]), z0, z1);
}

// ------------------------------------------------------------------
// The nose
// ------------------------------------------------------------------
// how far it reaches forward at each height
const REACH = [[SKIRT, 1.5], [1.0, 1.72], [1.7, 1.7], [2.3, 1.46], [3.0, 1.02], [3.27, 0.8], [3.45, 0.62], [3.62, 0.44], [3.75, 0.27], [3.83, 0.13], [3.85, 0]];
const look = (table, y) => {
  let i = 0;
  while (i < table.length - 2 && table[i + 1][0] < y) i++;
  const [a, u] = table[i], [b, v] = table[i + 1];
  return u + (v - u) * Math.min(1, Math.max(0, (y - a) / (b - a)));
};
const HALFWIDTH = [[0, W], ...ROOF.map(([x, y]) => [y, x])];
/** The point of it at an angle from straight ahead and a height. */
function onNose(turn, y, out = 0) {
  const s = Math.sin(turn), c = Math.max(0, Math.cos(turn));
  return [look(HALFWIDTH, y) * Math.sign(s) * Math.abs(s) ** 0.72 + Math.sin(turn) * out, RAIL + y, NOSE + look(REACH, y) * c ** 0.62 + c * out];
}
function noseNormal(turn, y) {
  const t = Math.min(1.5, Math.max(-1.5, turn)), h = Math.min(3.8, Math.max(SKIRT + 0.05, y)), e = 0.03;
  const a = onNose(t - e, h), b = onNose(t + e, h), c = onNose(t, h - e), d = onNose(t, h + e);
  const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - c[i]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
  if (Math.abs(turn) > 1.55) return [Math.sign(turn), 0, 0]; // runs on into the side of the car
  return n.map((v) => v / l);
}
/** A patch of it, `out` metres proud: put(corners, normals, u, v, u1, v1) for each piece. */
function patch(a, b, y0, y1, out, across, up, put) {
  for (let i = 0; i < across; i++) for (let j = 0; j < up; j++) {
    const t = a + ((b - a) * i) / across, u = a + ((b - a) * (i + 1)) / across, y = y0 + ((y1 - y0) * j) / up, v = y0 + ((y1 - y0) * (j + 1)) / up;
    const q = [[t, y], [u, y], [u, v], [t, v]];
    put(q.map((k) => onNose(...k, out)), q.map((k) => noseNormal(...k)), i / across, j / up, (i + 1) / across, (j + 1) / up);
  }
}
const SCREEN = 1.02, MASK = 1.2; // how far round the windscreen and its surround go, as angles
function nose(rough) {
  const out = new Faces();
  const heights = rough ? [SKIRT, 0.95, 1.68, 1.74, 2.9, EAVES, 3.45, 3.75, 3.85] : [SKIRT, 0.82, 0.95, 1.15, 1.36, 1.52, 1.68, 1.74, 1.84, 2.0, 2.2, 2.4, 2.6, 2.78, 2.9, 3.0, EAVES, 3.27, 3.45, 3.62, 3.75, 3.83, 3.85];
  const half = rough ? [0, 0.5, SCREEN, MASK, PI / 2] : [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, SCREEN, 1.11, MASK, 1.3, 1.4, 1.48, 1.53, PI / 2];
  const turns = [...half.slice(1).map((v) => -v).reverse(), ...half];
  for (let j = 0; j + 1 < heights.length; j++) for (let i = 0; i + 1 < turns.length; i++) {
    const q = [[turns[i], heights[j]], [turns[i + 1], heights[j]], [turns[i + 1], heights[j + 1]], [turns[i], heights[j + 1]]];
    const y = (heights[j] + heights[j + 1]) / 2, t = Math.abs(turns[i] + turns[i + 1]) / 2;
    const hex = y < 0.95 ? DARK : y < 1.68 ? BLUE : y < 1.74 ? SAFFRON : y < EAVES && t < MASK ? BLACK : y > 3.3 ? 0x8b9299 : WHITE;
    out.add(q.map((k) => onNose(...k)), hex, q.map((k) => noseNormal(...k)));
  }
  const list = [out.geometry()];
  if (!rough) {
    list.push(box(0.15, 0.15, 1.3, 0, RAIL + 0.56, HALF - 0.6, 0x3a3d42), box(0.3, 0.26, 0.2, 0, RAIL + 0.56, HALF + 0.05, 0x4a4d52), box(0.1, 0.12, 0.06, 0.06, RAIL + 0.56, HALF + 0.17, 0x23252a)); // the coupler
    for (const s of [-1, 1]) list.push(tint(new THREE.BoxGeometry(0.95, 0.3, 0.05).rotateY(s * 0.32).translate(s * 0.72, RAIL + 0.56, HALF - 0.55), DARK)); // guards, to clear the rails
    const trim = new Faces(), line = (a, b, y0, y1, hex, n = 6) => patch(a, b, y0, y1, 0.012, n, 1, (q, m) => trim.add(q, hex, m));
    line(-0.012, 0.012, 1.86, 2.76, 0x1d2126, 1); // the middle of the windscreen
    line(-SCREEN, SCREEN, 1.79, 1.83, 0x3a3f45, 14);
    for (const s of [-1, 1]) line(Math.min(s * 0.98, s * 0.5), Math.max(s * 0.98, s * 0.5), 1.02, 1.32, BLACK, 5); // the lamps' housings
    list.push(trim.geometry());
    for (const s of [-1, 1]) { // wipers
      const [x, y, z] = onNose(s * 0.3, 2.1, 0.035);
      list.push(tint(new THREE.BoxGeometry(0.025, 0.62, 0.02).rotateZ(s * 0.5).rotateX(-0.36).translate(x, y, z), 0x2a2d31));
    }
  }
  return merge(list);
}
function lamps() {
  const out = new Faces();
  for (const s of [-1, 1]) for (const [a, b, y0, y1] of [[0.56, 0.7, 1.08, 1.26], [0.76, 0.9, 1.08, 1.26]]) {
    for (const [e, hex, proud] of [[0, 0x6e6e68, 0.022], [0.03, 0xffffff, 0.034]]) patch(Math.min(s * (a + e * 0.8), s * (b - e * 0.8)), Math.max(s * (a + e * 0.8), s * (b - e * 0.8)), y0 + e, y1 - e, proud, 3, 1, (q, n) => out.add(q, hex, n)); // a rim round the glass
  }
  return out.geometry();
}

// ------------------------------------------------------------------
// Under and over the car
// ------------------------------------------------------------------
function running(list, lead) {
  for (const z of [-6.6, 6.6]) {
    for (const e of [-1.1, 1.1]) {
      list.push(tint(new THREE.CylinderGeometry(0.07, 0.07, 1.7, 8).rotateZ(PI / 2).translate(0, RAIL + 0.42, z + e), 0x3b3d41));
      for (const s of [-1, 1]) {
        list.push(tint(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 22).rotateZ(PI / 2).translate(s * 0.74, RAIL + 0.42, z + e), 0x47423d));
        list.push(tint(new THREE.CylinderGeometry(0.3, 0.33, 0.03, 18).rotateZ(-s * PI / 2).translate(s * 0.815, RAIL + 0.42, z + e), 0x5f5c58));
        list.push(box(0.2, 0.26, 0.34, s * 1.0, RAIL + 0.42, z + e, 0x35373b)); // axle boxes
        for (const k of [-0.24, 0.24]) list.push(tint(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8).translate(s * 1.0, RAIL + 0.6, z + e + k), 0xa8842c)); // springs
      }
    }
    for (const s of [-1, 1]) list.push(box(0.16, 0.2, 2.9, s * 1.0, RAIL + 0.63, z, 0x3f4247), box(0.1, 0.13, 0.7, s * 1.02, RAIL + 0.46, z, 0x55585d));
    list.push(box(1.8, 0.2, 0.5, 0, RAIL + 0.6, z, 0x3f4247));
  }
  // what hangs between them: boxes of gear, a tank, pipes
  for (const s of [-1, 1]) {
    for (const [z, l, hex] of [[-3.3, 1.5, 0x4a4e54], [-1.1, 2.2, 0x5a5e64], [1.4, 1.7, 0x43474d]]) {
      list.push(box(0.55, 0.42, l, s * 1.0, RAIL + 0.5, z, hex));
      for (let i = 0; i < 4; i++) list.push(box(0.02, 0.26, 0.05, s * 1.285, RAIL + 0.5, z + (i - 1.5) * l * 0.2, 0x2a2c30));
    }
    list.push(tint(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 12).rotateX(PI / 2).translate(s * 1.02, RAIL + 0.48, 3.4), 0x6a6e74));
  }
  const front = lead ? NOSE + 0.3 : HALF - 0.2;
  list.push(box(2.7, 0.08, front + HALF - 0.2, 0, RAIL + 0.75, (front - HALF + 0.2) / 2, DARK));
  if (lead) list.push(box(1.7, 0.08, 1.2, 0, RAIL + 0.75, NOSE + 0.85, DARK));
}
function overhead(list, lead) {
  for (const z of lead ? [-5.6, 1.6] : [-6.2, 6.2]) { // air conditioning, with its two fans
    const g = new THREE.BoxGeometry(2.0, 0.3, 3.4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.86); p.setZ(i, p.getZ(i) * 0.94); }
    g.computeVertexNormals();
    list.push(tint(g.translate(0, RAIL + 3.93, z), 0xa3a8ac));
    for (const e of [-0.8, 0.8]) list.push(tint(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 18).translate(0, RAIL + 4.09, z + e), 0x2c2f33), tint(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 10).translate(0, RAIL + 4.1, z + e), 0x8d9296));
  }
  if (lead) return;
  const rod = (y0, z0, y1, z1, x, w = 0.05) => list.push(tint(new THREE.BoxGeometry(w, w, Math.hypot(y1 - y0, z1 - z0)).rotateX(-Math.atan2(y1 - y0, z1 - z0)).translate(x, RAIL + (y0 + y1) / 2, (z0 + z1) / 2), 0x9c2f26));
  list.push(box(1.1, 0.08, 1.5, 0, RAIL + 3.98, 0, 0x55595e));
  for (const s of [-1, 1]) for (const z of [-0.6, 0.6]) list.push(tint(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 8).translate(s * 0.45, RAIL + 3.9, z), 0x6e3b26));
  for (const s of [-1, 1]) { rod(4.02, 0.55, 4.32, -0.5, s * 0.3); rod(4.32, -0.5, 4.68, 0.45, s * 0.3 * 0.8, 0.04); }
  for (const z of [0.3, 0.6]) list.push(box(1.5, 0.045, 0.07, 0, RAIL + 4.71, z, 0x34363a));
}

// ------------------------------------------------------------------
// Inside
// ------------------------------------------------------------------
const SKINS = [0xa06a44, 0x7d5233, 0x8f5f3d, 0xb07b52], HAIRS = [0x14100e, 0x1b1512, 0x241a15, 0x5d5a57];
const CLOTHES = [0xc4bfb0, 0x8f3a30, 0x3f6480, 0xb98a3a, 0x47705a, 0x6d3f62, 0xb0673a, 0x37415c, 0xb5ad9a, 0x3a6d70, 0x94405a, 0x737d62];
/** A passenger facing +z before `turn`, plain enough for what shows through a window. */
function rider(k, x, z, turn, sits) {
  const list = [], skin = SKINS[k % 4], cloth = CLOTHES[(k * 5) % 12], woman = k % 3 === 1, hair = HAIRS[(k * 3) % 7 % 4], legs = woman ? CLOTHES[(k * 7 + 3) % 12] : [0x2b3140, 0x3a3630, 0x4b4f57][k % 3];
  const rise = sits ? 0 : 0.42, tall = 0.97 + ((k * 37) % 9) * 0.012;
  const blob = (r, sx, sy, sz, px, py, pz, hex, detail = 1) => list.push(tint(new THREE.IcosahedronGeometry(r, detail).scale(sx, sy, sz).translate(px, py, pz), hex));
  const limb = (a, b, r, hex) => {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length();
    list.push(tint(new THREE.CylinderGeometry(r, r * 0.82, l, 6, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), hex));
  };
  const hip = 0.48 + rise, neck = hip + 0.56;
  list.push(tint(new THREE.CylinderGeometry(0.172, woman ? 0.14 : 0.155, 0.5, 8, 1, true).scale(1, 1, 0.66).translate(0, hip + 0.27, 0), cloth)); // body and shoulders
  blob(0.18, 1.08, 0.46, 0.68, 0, hip + 0.5, 0, cloth);
  if (woman) limb([-0.13, neck - 0.06, -0.085], [0.12, hip + 0.06, -0.085], 0.07, legs); // the end of a sari, or a dupatta
  else if (k % 4 === 0) limb([-0.13, neck - 0.07, -0.1], [0.14, hip + 0.1, -0.105], 0.022, 0x2a2624); // the strap of a bag
  limb([0, neck - 0.05, 0], [0, neck + 0.1, 0.01], 0.05, skin);
  blob(0.108, 0.86, 1.14, 0.98, 0, neck + 0.18, 0.02, skin);
  blob(0.112, 0.92, 0.98, 0.98, 0, neck + 0.232, -0.02, hair);
  if (woman) blob(0.075, 1, 1.5, 0.7, 0, neck + 0.08, -0.095, hair, 0);
  for (const s of [-1, 1]) {
    if (sits) { limb([s * 0.09, hip, 0.05], [s * 0.1, hip, 0.46], 0.085, legs); limb([s * 0.1, hip, 0.44], [s * 0.1, 0.05, 0.47], 0.065, legs); } else limb([s * 0.09, hip + 0.05, 0], [s * 0.1, 0.04, 0], 0.085, legs);
    const holds = !sits && s > 0; // on to a strap
    const elbow = holds ? [s * 0.3, neck + 0.12, 0.12] : [s * 0.23, hip + 0.22, 0.05], hand = holds ? [s * 0.2, neck + 0.42, 0.16] : sits ? [s * 0.12, hip + 0.12, 0.27] : [s * 0.25, hip - 0.02, 0.1];
    limb([s * 0.185, neck - 0.09, 0], elbow, 0.05, cloth);
    limb(elbow, hand, 0.04, skin);
  }
  return merge(list).scale(tall, tall, tall).rotateY(turn).translate(x, RAIL + FLOOR, z);
}
function interior(lead) {
  const out = new Faces(), list = [], end = lead ? BULKHEAD : HALF - 0.06, back = -HALF + 0.06, X = W - 0.09, holes = [...doorways(lead), ...windows(lead)];
  for (const s of [-1, 1]) wall(out, s * X, -s, back, end, [[FLOOR, 1.8, 0xb9bcbb], [1.8, CEILING, 0xd6d6d0]], holes);
  const flat = (y, up, x0, x1, hex) => { const q = [[x0, RAIL + y, end], [x1, RAIL + y, end], [x1, RAIL + y, back], [x0, RAIL + y, back]]; out.add(up ? q : q.reverse(), hex); };
  flat(FLOOR, true, -X, X, 0x5d6a76);
  flat(CEILING, false, -X, X, 0xd9d9d4);
  for (const s of [-1, 1]) flat(CEILING - 0.02, false, Math.min(s * 0.5, s * 0.68), Math.max(s * 0.5, s * 0.68), 0xffffff); // the lights
  for (const [z, f] of [[end, -1], [back, 1]]) { const q = [[-X, RAIL + FLOOR, z], [X, RAIL + FLOOR, z], [X, RAIL + CEILING, z], [-X, RAIL + CEILING, z]]; out.add(f > 0 ? q : q.reverse(), 0xc6c9c8); }
  list.push(out.geometry());
  for (const [z, f] of [[end, -1], [back, 1]]) if (!(lead && f < 0)) list.push(box(0.9, 1.95, 0.03, 0, RAIL + FLOOR + 0.98, z + f * 0.03, 0x24272b)); // the way through to the next car
  const doors = DOORS[lead];
  let k = lead ? 3 : 40;
  for (const s of [-1, 1]) {
    for (let i = 0; i <= doors.length; i++) { // a bench along the wall, a glass screen and a pole at each end of it
      const a = i ? doors[i - 1] + DOOR + 0.24 : back + 0.1, b = i < doors.length ? doors[i] - DOOR - 0.24 : end - 0.1;
      if (b - a < 0.8) continue;
      const m = (a + b) / 2, l = b - a;
      list.push(box(0.46, 0.07, l, s * (X - 0.25), RAIL + FLOOR + 0.43, m, 0x2f6cb4), box(0.06, 0.42, l, s * (X - 0.05), RAIL + FLOOR + 0.68, m, 0x2f6cb4), box(0.3, 0.36, l, s * (X - 0.17), RAIL + FLOOR + 0.2, m, 0x7f8589));
      list.push(box(0.03, 0.03, l, s * (X - 0.5), RAIL + 2.98, m, 0xd8b12c)); // the rail overhead, and its straps
      for (let z = a + 0.3; z < b - 0.1; z += 0.55) list.push(box(0.012, 0.2, 0.03, s * (X - 0.5), RAIL + 2.87, z, 0x2a2c30), box(0.02, 0.09, 0.12, s * (X - 0.5), RAIL + 2.74, z, 0xd9d9d4));
      for (const z of [a, b]) list.push(tint(new THREE.CylinderGeometry(0.018, 0.018, CEILING - FLOOR, 6, 1, true).translate(s * (X - 0.5), RAIL + (CEILING + FLOOR) / 2, z), 0xd8b12c), box(0.5, 0.75, 0.025, s * (X - 0.26), RAIL + FLOOR + 0.82, z, 0x9fb4be));
      for (let z = a + 0.32; z < b - 0.2; z += 0.52) if ((k++ * 7) % 10 < 7) list.push(rider(k, s * (X - 0.24), z, -s * PI / 2, true));
    }
    for (const z of doors) if (k++ % 3) list.push(rider(k + 5, s * (0.42 + (k % 4) * 0.08), z + ((k % 5) - 2) * 0.16, s * PI / 2 + (k % 3 - 1) * 0.5, false));
  }
  for (const z of doors) list.push(tint(new THREE.CylinderGeometry(0.02, 0.02, CEILING - FLOOR, 6, 1, true).translate(0, RAIL + (CEILING + FLOOR) / 2, z), 0xd8b12c));
  return merge(list);
}

// ------------------------------------------------------------------
// Whole cars
// ------------------------------------------------------------------
const uvPlane = (w, h, row, x, y, z, turn) => {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + row) / 2);
  return g.rotateY(turn).translate(x, y, z);
};
/** One car in full: { paint, inside, glass, signs, lamps }. A `lead` car has the driver's cab at its +z end. */
export function carriage(lead) {
  const end = lead ? NOSE : HALF, out = new Faces(), paint = [], glass = [], signs = [], doors = doorways(lead), panes = windows(lead);
  for (const s of [-1, 1]) {
    wall(out, s * W, s, -HALF, end, LIVERY, [...doors, ...panes]);
    const frame = ([a, b, low, high], w, hex, deep = 0.1) => { // round an opening, and through the thickness of the wall
      const x = s * (W - deep / 2 + 0.012), m = (a + b) / 2, h = (low + high) / 2;
      for (const y of [low, high]) paint.push(box(deep, w, b - a + w, x, RAIL + y, m, hex));
      for (const z of [a, b]) paint.push(box(deep, high - low, w, x, RAIL + h, z, hex));
    };
    for (const p of panes) {
      frame(p, 0.05, RUBBER);
      glass.push(box(0.012, p[3] - p[2], p[1] - p[0], s * (W - 0.02), RAIL + (p[2] + p[3]) / 2, (p[0] + p[1]) / 2, 0x33424c));
    }
    for (const d of doors) {
      const m = (d[0] + d[1]) / 2;
      frame(d, 0.045, 0x5c6167, 0.12);
      for (const k of [-1, 1]) { // two leaves, set back a little, each with a tall window
        const z0 = Math.min(m + k * 0.012, m + k * DOOR), z1 = Math.max(m + k * 0.012, m + k * DOOR), hole = [z0 + 0.13, z1 - 0.13, 1.72, 2.86];
        wall(out, s * (W - 0.05), s, z0, z1, [[FLOOR, 1.36, STEEL], [1.36, 1.68, BLUE], [1.68, 1.74, SAFFRON], [1.74, LINTEL, STEEL]], [hole]);
        frame(hole, 0.035, RUBBER, 0.13);
        glass.push(box(0.012, hole[3] - hole[2], hole[1] - hole[0], s * (W - 0.06), RAIL + (hole[2] + hole[3]) / 2, (hole[0] + hole[1]) / 2, 0x33424c));
      }
      paint.push(box(0.02, LINTEL - FLOOR, 0.03, s * (W - 0.045), RAIL + (LINTEL + FLOOR) / 2, m, RUBBER), box(0.14, 0.04, DOOR * 2 + 0.1, s * (W + 0.02), RAIL + FLOOR - 0.03, m, 0x7f8589));
      paint.push(box(0.03, 0.07, 0.07, s * (W + 0.01), RAIL + LINTEL + 0.08, m, 0xd9861a)); // the lamp over it
    }
    if (lead) { // the driver's own door, with its window
      const m = 7.38, x = s * (W + 0.004);
      paint.push(box(0.02, 0.92, 0.56, x, RAIL + 2.34, m, RUBBER), box(0.03, 0.84, 0.48, x, RAIL + 2.34, m, 0x1d272e));
      for (const z of [m - 0.36, m + 0.36]) paint.push(box(0.016, LINTEL - FLOOR, 0.022, x, RAIL + (LINTEL + FLOOR) / 2, z, 0x3a3f45));
      paint.push(box(0.016, 0.022, 0.74, x, RAIL + LINTEL, m, 0x3a3f45), box(0.04, 0.62, 0.03, s * (W + 0.018), RAIL + 1.6, m - 0.44, 0x6f757b));
    }
    const between = DOORS[lead].slice(1).map((z, i) => (z + DOORS[lead][i]) / 2);
    for (const z of [between[0], between[2]]) signs.push(uvPlane(2.5, 0.3, 0, s * (W + 0.006), RAIL + 1.52, z, s * PI / 2));
  }
  paint.push(out.geometry(), roof(-HALF, end));
  running(paint, lead);
  overhead(paint, lead);
  for (const z of lead ? [-HALF] : [-HALF, HALF]) { // the end wall and half the bellows to the next car
    const f = Math.sign(z);
    paint.push(tint(new THREE.ShapeGeometry(new THREE.Shape([[W, SKIRT], ...ROOF, ...ROOF.slice(0, -1).reverse().map(([x, y]) => [-x, y]), [-W, SKIRT]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateY(f > 0 ? 0 : PI).translate(0, RAIL, z), 0x3a3d42));
    for (let i = 0; i < 6; i++) paint.push(box(i % 2 ? 2.38 : 2.56, i % 2 ? 2.56 : 2.72, 0.051, 0, RAIL + 2.2, z + f * (0.025 + i * 0.05), i % 2 ? 0x1c1e21 : 0x3c3f44));
  }
  const at = [], uv = [];
  if (lead) {
    paint.push(nose(false));
    patch(-0.55, 0.55, 2.8, 3.02, 0.014, 8, 1, (q, n, u, v, u1, v1) => { for (const i of [0, 1, 2, 0, 2, 3]) { at.push(...q[i]); uv.push([u, u1, u1, u][i], 0.5 + [v, v, v1, v1][i] / 2); } }); // where it is going
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    signs.push(g);
  }
  return { paint: merge(paint), inside: interior(lead), glass: merge(glass), signs: merge(signs), lamps: lead ? lamps() : null };
}

/** The same car from further off: the outside alone, its windows dark. */
export function plainCarriage(lead) {
  const end = lead ? NOSE : HALF, out = new Faces(), list = [];
  for (const s of [-1, 1]) {
    wall(out, s * W, s, -HALF, end, LIVERY.slice(1), []);
    for (const [a, b, low, high] of windows(lead)) wall(out, s * (W + 0.012), s, a, b, [[low, high, 0x1b2329]], []);
    for (const z of DOORS[lead]) wall(out, s * (W + 0.012), s, z - DOOR, z + DOOR, [[FLOOR, 1.72, 0x8f959b], [1.72, 2.86, 0x20282e], [2.86, LINTEL, 0x8f959b]], []);
  }
  list.push(out.geometry(), roof(-HALF, end), box(2.0, 0.55, CAR - 1, 0, RAIL + 0.45, 0, DARK));
  for (const z of lead ? [-5.6, 1.6] : [-6.2, 6.2]) list.push(box(1.9, 0.3, 3.3, 0, RAIL + 3.93, z, 0xa3a8ac));
  if (lead) list.push(nose(true));
  list.push(box(2.5, 2.66, 0.3, 0, RAIL + 2.2, -HALF - 0.15, 0x2c2f33));
  return { paint: merge(list) };
}

/** What is written on them: where they are going, and whose they are. */
export function trainSigns() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d'), face = '"Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#050505'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ff9d1c'; g.font = `bold 84px ${face}`;
  g.fillText('राम बाग', 270, 70, 440); g.fillText('RAM BAGH', 745, 70, 470);
  g.fillStyle = '#1f4f9c'; g.fillRect(0, 128, 1024, 128);
  g.fillStyle = '#f2efe6'; g.font = `bold 74px ${face}`;
  g.beginPath(); g.arc(70, 192, 46, 0, PI * 2); g.fill();
  g.fillText('नगर मेट्रो', 330, 198, 380); g.fillText('NAGAR METRO', 760, 198, 480);
  g.fillStyle = '#1f4f9c'; g.fillText('M', 70, 198);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.5 });
}

/** Paint, steel and glass in one: grey is brushed metal with ribs pressed into it, near black shines like a windscreen. */
export function steelMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hi = max(vColor.r, max(vColor.g, vColor.b)), lo = min(vColor.r, min(vColor.g, vColor.b));
        float steel = step(0.24, lo) * step(hi - lo, 0.1) * step(hi, 0.5), shine = step(hi, 0.0045);
        float h = vCar.y - ${RAIL.toFixed(2)}, wide = fwidth(vCar.y);
        float rib = 0.5 + 0.5 * cos(h * 6.28318 / 0.062);
        diffuseColor.rgb *= 1.0 - 0.2 * steel * rib * step(0.88, h) * step(h, 1.34) * clamp(1.6 - wide / 0.022, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(1.5, 0.6, h) * step(h, 1.6);`) // dust from the track
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.34, steel), 0.06, shine);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.72, steel);');
  };
  m.customProgramCacheKey = () => 'metro-steel';
  return m;
}

/** The inside has its own lamps: a little by day, all there is by night. */
export function insideMaterial(night) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uInside = night;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uInside;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float bulb = step(2.97, vColor.r + vColor.g + vColor.b);
        totalEmissiveRadiance += vColor.rgb * vec3(1.0, 0.95, 0.86) * mix(0.42, 0.62, uInside) + bulb * 0.8;`);
  };
  m.customProgramCacheKey = () => 'metro-inside';
  return m;
}
