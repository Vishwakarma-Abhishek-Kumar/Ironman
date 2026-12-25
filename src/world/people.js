import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, uploadUsed } from '../core/util.js';
import { Tiled } from './tiles.js';
import { matrix } from './districts.js';
import { Bodies } from './crowdBodies.js';

// People going about their day: walking and shopping, jogging, walking dogs, sitting at café
// tables and on park benches, chatting in groups and crossing the road when the lights allow.
// One jointed figure is instanced for everyone; only those near the player are posed and drawn.

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _k = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const _tip = new THREE.Quaternion();
const _roll = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(0xffffff);
const _body = new THREE.Matrix4();
const _limb = new THREE.Matrix4();
const _fore = new THREE.Matrix4();
const _foot = new THREE.Matrix4();
const _hips = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _clip = new THREE.Matrix4();
const _ball = new THREE.Sphere();
const _hsl = {};

const SHOULDER = 0.212, HIP = 0.1; // how far out from the middle the arms and legs are hung
const UPPER = 0.29, GRIP = 0.345;  // shoulder to elbow, elbow to the middle of a closed hand
const HANDY = new Set(['ride', 'drill', 'vendor', 'dig']); // whose hands have something to be on
const _aim = new THREE.Vector3();
const _turned = new THREE.Quaternion();

/**
 * Turns one arm so that its hand closes on (x, y, z), in the figure's own space: the elbow
 * bends by as much as the distance asks, then the shoulder swings the whole arm onto it.
 */
function reach(pose, j, chest, x, y, z, out) {
  const s = j ? 1 : -1;
  // the same point as the leaning, turning upper body sees it, measured from the shoulder
  _aim.set(x - pose.shift, y - 0.99, z).applyQuaternion(_turned.setFromEuler(_e.set(pose.lean, pose.twist, pose.sway)).invert());
  _aim.x -= s * SHOULDER * chest; _aim.y += 0.99 - 1.395;
  const d = Math.min(UPPER + GRIP - 0.004, Math.max(0.12, _aim.length()));
  _aim.setLength(d);
  const bend = (d * d - UPPER * UPPER - GRIP * GRIP) / (2 * UPPER * GRIP);
  const vy = -(UPPER + GRIP * bend), most = Math.sqrt(Math.max(0, 1 - bend * bend));
  const sin = Math.min(most, Math.max(-most, (-s * (_aim.x + vy * Math.sin(s * out))) / (Math.cos(s * out) * GRIP)));
  const cos = Math.sqrt(1 - sin * sin), vx = -s * GRIP * sin;
  const elbow = -Math.acos(Math.min(1, Math.max(-1, bend / (cos || 1))));
  // the elbow goes out as far as asked, unless a nearly straight arm would then miss sideways
  const a = -Math.acos(Math.min(1, Math.max(-1, _aim.x / Math.hypot(vx, vy)))) - Math.atan2(vy, vx);
  pose.arm[j] = Math.atan2(_aim.z, _aim.y) - Math.atan2(-GRIP * cos * Math.sin(elbow), vx * Math.sin(a) + vy * Math.cos(a));
  pose.elbow[j] = elbow; pose.out[j] = s * a; pose.cross[j] = Math.asin(sin);
}

const washed = new Map();
/** Everyday clothes: the palette's colour, greyer and a little darker. High-visibility gear skips this. */
function mute(c) {
  let m = washed.get(c);
  if (!m) {
    c.getHSL(_hsl, THREE.SRGBColorSpace);
    washed.set(c, m = new THREE.Color().setHSL(_hsl.h, _hsl.s * 0.62, _hsl.l * (_hsl.l > 0.6 ? 0.85 : 0.93), THREE.SRGBColorSpace));
  }
  return m;
}

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 1, 6);
const colors = (list) => list.map((c) => new THREE.Color(c));

/**
 * A smooth tube of elliptical rings [y, rx, rz, z?], top ring first. `top` and `bottom`
 * close an end to a point at that height; null leaves it open (hidden inside a neighbour).
 */
function loft(rings, seg, top = null, bottom = null) {
  const pos = [], index = [];
  for (const [y, rx, rz, z = 0] of rings) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.sin(a) * rx, y, z + Math.cos(a) * rz);
    }
  }
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < seg; i++) {
      const a = r * seg + i, b = r * seg + ((i + 1) % seg);
      index.push(a, a + seg, b + seg, a, b + seg, b);
    }
  }
  const cap = (y, ring, up) => {
    const c = pos.length / 3, first = ring * seg;
    pos.push(0, y, rings[ring][3] || 0);
    for (let i = 0; i < seg; i++) {
      const a = first + i, b = first + ((i + 1) % seg);
      if (up) index.push(c, a, b); else index.push(a, c, b);
    }
  };
  if (top !== null) cap(top, 0, true);
  if (bottom !== null) cap(bottom, rings.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * Turns the normals of a tube's rings straight outwards. Two limb segments that end in the
 * same ring at a joint then shade as one surface, with no seam between them.
 */
function seamless(g, seg, ...rings) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (const r of rings) {
    let zc = 0;
    for (let i = r * seg; i < (r + 1) * seg; i++) zc += p.getZ(i) / seg;
    for (let i = r * seg; i < (r + 1) * seg; i++) {
      const x = p.getX(i), z = p.getZ(i) - zc, l = Math.hypot(x, z);
      n.setXYZ(i, x / l, 0, z / l);
    }
  }
  return g;
}

/** Vertex colours; on an instanced mesh they multiply the person's own colour. */
function shade(g, r, gr = r, b = r) {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([r, gr, b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Darkens a garment along its height: collar, belt and cuffs. */
function dim(g, at) {
  const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) a.fill(at(p.getY(i)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** A shoe seen side on: heel, a high ankle, the instep falling to a rounded toe, on a darker sole. */
function shoeGeometry() {
  const rings = [[-0.078, 0.047, 0.074], [-0.022, 0.058, 0.112], [0.085, 0.064, 0.066], [0.178, 0.043, 0.038]] // z, half width, height
    .map(([z, w, h]) => [[-w, 0], [w, 0], [w, 0.024], [w * 0.66, h], [-w * 0.66, h], [-w, 0.024]].map(([x, y]) => [x, y - 0.5, z]));
  const pos = [], col = [];
  const tri = (tone, ...points) => { for (const p of points) { pos.push(...p); col.push(tone, tone, tone); } };
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6, a = rings[r], b = rings[r + 1], tone = i < 2 || i === 5 ? 0.38 : 1;
      tri(tone, a[i], a[j], b[j]);
      tri(tone, a[i], b[j], b[i]);
    }
  }
  const heel = rings[0], toe = rings[rings.length - 1];
  for (let k = 1; k < 5; k++) { tri(0.85, heel[0], heel[k + 1], heel[k]); tri(1, toe[0], toe[k], toe[k + 1]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** The strip of shirt that shows down the front of an open jacket, laid on the torso. */
function shirtFront() {
  const rows = [[1.505, 0.04, 0.1, 0.068], [1.455, 0.062, 0.228, 0.1], [1.4, 0.05, 0.262, 0.112], [1.31, 0.034, 0.215, 0.132], [1.14, 0.022, 0.158, 0.1], [1.0, 0.022, 0.17, 0.112]];
  const pos = [], index = [];
  for (const [y, w, rx, z] of rows) {
    const edge = z * (1 - (0.414 * w) / rx) + 0.004;
    pos.push(-w, y, edge, 0, y, z + 0.004, w, y, edge);
  }
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let i = 0; i < 2; i++) {
      const a = r * 3 + i;
      index.push(a, a + 3, a + 4, a, a + 4, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Adds one more of something to its instanced mesh, if there is room. */
function put(mesh, matrix, color) {
  const i = mesh.count;
  if (i === mesh.instanceMatrix.count) return;
  mesh.setMatrixAt(i, matrix);
  mesh.setColorAt(i, color);
  mesh.count = i + 1;
}

/** A head with eyes, brows, nose and mouth, the neck reaching down into the collar. */
function headGeometry() {
  const flat = (w, h, x, y, z) => new THREE.PlaneGeometry(w, h).translate(x, y, z);
  return merge([
    shade(loft([[1.49, 0.062, 0.062], [1.575, 0.056, 0.058], [1.595, 0.062, 0.073, 0.014], [1.64, 0.09, 0.098, 0.009],
      [1.705, 0.1, 0.11], [1.765, 0.088, 0.098, -0.004]], 8, 1.808), 1),
    shade(new THREE.ConeGeometry(0.019, 0.04, 4, 1, true).rotateX(1.25).translate(0, 1.666, 0.115), 0.92, 0.82, 0.8),
    ...[-0.036, 0.036].flatMap((x) => [
      shade(flat(0.027, 0.017, x, 1.692, 0.107), 0.04, 0.03, 0.03),
      shade(flat(0.043, 0.012, x, 1.715, 0.11), 0.14, 0.1, 0.08),
    ]),
    shade(flat(0.042, 0.01, 0, 1.631, 0.11), 0.55, 0.25, 0.25),
  ]);
}

/** A soft round dark patch for the ground under somebody's feet, a cart or a cone. */
export function blobShadow() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      data[(y * n + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, 1 - d) / 0.65) ** 1.2);
    }
  }
  const map = new THREE.DataTexture(data, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, map, transparent: true, opacity: 0.68, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  return [new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material];
}

const TOPS = colors([0x2d3a55, 0x743a37, 0xbab6ad, 0x26262a, 0x475747, 0x8f744e, 0x505a66, 0x5b4a60, 0x3a5b6c]);
const SPORT = colors([0xff5a36, 0x1fc8a9, 0xf2e53a, 0xe8407a, 0x3d8bff]);
const PANTS = colors([0x1c2230, 0x2a2a2c, 0x4a5a78, 0x6b5f4c, 0x3a3d42]);
const SKIN = colors([0xe8b996, 0xc68a62, 0x8d5a3b, 0xf1c9a5, 0x6b4229]);
const HAIR = colors([0x15100c, 0x3a2416, 0x6e4a24, 0x101012, 0x9a9690]);
const BAGS = colors([0xd94f3d, 0xf0ead8, 0x2f6fb0, 0x3f8f5a, 0xe3a22d]);
const SHOES = colors([0x0e0e10, 0x6b4428, 0xd9d6cf, 0x7a2c26, 0x7d828a, 0xa88458, 0x39404d]);
const SHIRTS = colors([0xe8e6e0, 0x9bb7d4, 0xd9cfb6, 0xb8433a, 0x8d9096]);
const CAPS = colors([0x1d2b52, 0x8b2e2e, 0x222226, 0x3f6b48, 0xc9b48a]);

// How people differ. Those who stand together are numbered (P.variant) and step through
// these lists, so that no two neighbours match; everyone else draws from them by chance.
const STYLES = [0, 1, 2, 3, 4, 5, 6];
const BODIES = [[1, 1, 1], [1.08, 1.12, 1.03], [0.9, 0.93, 0.92], [1.17, 1.08, 1.07], [0.95, 0.95, 0.94]]; // girth, shoulders, hips
const HEIGHTS = [0.92, 1.05, 0.98, 1.1, 0.9];
const HEADS = [[0.93, 1.02], [1.03, 0.95], [0.9, 1.07], [1, 1]]; // width, length
const HAIRDOS = ['crop', 'long', 'curly', 'bun', 'crop', 'cap', 'tail', 'bald', 'long', 'curly', 'crop', 'tail'];
const DOGS = colors([0x8a5a2b, 0x2a2420, 0xd9c29a, 0xf0ece4, 0x6b4a34]);

// ---------------- The figure seen close to ----------------
// The jointed pieces above are enough from across the street. The nearest few are drawn
// instead as one mesh between them: each a copy of the same sculpted figure, bent smoothly at
// its joints here on the processor and painted with that person's colours when they take a
// place. Folds, features and hairlines are all shape and vertex colour, so it needs no texture
// and no extra shader work, and adds one draw call.

const NEAR = 28;   // metres from the player
const SLOTS = 16;  // at most so many at once, the nearest first
const TAU = Math.PI * 2;

// what a vertex is painted with; each person fills these in with their own colours
const Z = { FIXED: 0, SKIN: 1, TOP: 2, HIPS: 3, LEG: 4, FOREARM: 5, SHIRT: 6, SHIRTBAND: 7, LAPEL: 8, HEM: 9, BAND: 10, STRAP: 11, SMOCK: 12, BEARD: 13, HAIR: 14, SHOE: 15, HAT: 16, PACK: 17 };
const BRIGHT = new THREE.Color(0.82, 0.84, 0.82); // reflective tape

// bones: pelvis, chest, head, then thigh, shin and foot of each leg (3 + j * 3), then the
// upper arm and forearm of each arm (9 + j * 2); j = 0 is the side at -x
const BONES = 13;
const JOINTS = [
  [0, 0, 0], [0, 0, 0], [0, 0, 0],
  ...[-1, 1].flatMap((s) => [[s * HIP, 0.93, 0], [s * HIP, 0.5, 0], [s * HIP, 0.05, 0]]),
  ...[-1, 1].flatMap((s) => [[s * SHOULDER, 1.395, 0], [s * SHOULDER, 1.105, 0]]),
];

const mirrored = (half) => [...half, ...half.slice(1, -1).reverse().map((a) => TAU - a)];
const even = (n) => Array.from({ length: n }, (_, i) => (i / n) * TAU);
// the torso's rings; the columns beside the front follow the edge of an open jacket, `e`
const torsoAngles = (e) => mirrored([0, e / 2, e, e + 0.13, 0.82, 1.2, 1.57, 1.98, 2.45, 2.85, Math.PI]);
const TORSO_A = torsoAngles(0.3);
// height, half width, depth to the front and to the back, and where its middle lies
const TORSO = [[1.548, 0.062, 0.058, 0.062, -0.011], [1.528, 0.092, 0.07, 0.074, -0.011], [1.502, 0.147, 0.08, 0.085, -0.012],
  [1.475, 0.2, 0.094, 0.101, -0.012], [1.448, 0.23, 0.104, 0.112, -0.01], [1.415, 0.228, 0.118, 0.116, -0.006], [1.38, 0.204, 0.129, 0.116, 0],
  [1.33, 0.184, 0.137, 0.113, 0.004], [1.29, 0.173, 0.133, 0.106, 0.006], [1.245, 0.163, 0.119, 0.1, 0.004], [1.21, 0.156, 0.112, 0.097, 0.003],
  [1.17, 0.149, 0.107, 0.093, 0.002], [1.14, 0.146, 0.104, 0.093, 0], [1.105, 0.145, 0.102, 0.095, 0], [1.07, 0.147, 0.104, 0.098, 0],
  [1.038, 0.153, 0.107, 0.104, 0], [1.005, 0.163, 0.115, 0.111, 0], [0.975, 0.167, 0.118, 0.116, -0.002], [0.935, 0.177, 0.121, 0.125, -0.004],
  [0.895, 0.178, 0.108, 0.127, -0.006], [0.855, 0.152, 0.08, 0.108, -0.006], [0.828, 0.09, 0.048, 0.074, -0.004], [0.812, 0.004, 0.004, 0.004, 0]];
// how far the chest reaches forward at x, y
const chest = (x, y) => { const [rx, fore, , z] = lookup(TORSO, y); return z + fore * Math.max(0, 1 - Math.abs(x / rx) ** 2.33) ** 0.43; };
const torsoBind = ([x, y]) => {
  if (y > 1.36 && y < 1.49 && Math.abs(x) > 0.145) return [1, x > 0 ? 11 : 9, 0.72]; // the shoulder goes with its arm
  if (y >= 1.14) return [1, 1, 1];
  return y <= 0.975 ? [0, 0, 1] : [1, 0, (y - 0.975) / 0.165];
};
const HEAD_A = mirrored([0, 0.17, 0.36, 0.6, 0.88, 1.2, 1.55, 2, 2.55, Math.PI]);
// the skull: height, half width, depth to the front and to the back, and where its middle lies
const HEAD = [[1.822, 0.004, 0.004, 0.004, -0.008], [1.815, 0.038, 0.042, 0.048, -0.008], [1.795, 0.062, 0.07, 0.08, -0.008],
  [1.765, 0.076, 0.086, 0.098, -0.008], [1.735, 0.08, 0.093, 0.102, -0.006], [1.712, 0.08, 0.097, 0.101, -0.004],
  [1.697, 0.077, 0.09, 0.099, -0.004], [1.678, 0.079, 0.091, 0.094, -0.004], [1.655, 0.073, 0.092, 0.085, -0.002],
  [1.63, 0.065, 0.092, 0.07, 0], [1.61, 0.055, 0.091, 0.052, 0.002], [1.595, 0.04, 0.088, 0.036, 0.002], [1.583, 0.022, 0.064, 0.03, 0]];
// hairlines: angle from the face, height
const LINES = {
  crop: [[0, 1.766], [0.36, 1.77], [0.6, 1.752], [0.88, 1.744], [1.2, 1.668], [1.36, 1.704], [1.55, 1.718], [2, 1.668], [2.55, 1.636], [Math.PI, 1.63]],
  neat: [[0, 1.77], [0.6, 1.757], [0.88, 1.736], [1.2, 1.69], [1.55, 1.716], [2, 1.664], [Math.PI, 1.632]],
  long: [[0, 1.764], [0.36, 1.758], [0.6, 1.742], [0.88, 1.71], [1.2, 1.6], [1.55, 1.522], [2, 1.49], [Math.PI, 1.468]],
  curly: [[0, 1.757], [0.6, 1.742], [0.88, 1.716], [1.2, 1.655], [1.55, 1.662], [2, 1.625], [Math.PI, 1.6]],
  crash: [[0, 1.73], [0.88, 1.724], [1.2, 1.65], [Math.PI, 1.625]],
};

const front = (a) => { const b = a % TAU; return b > Math.PI ? TAU - b : b; }; // angle away from the face
const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const noise = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const rigid = (bone) => { const v = [bone, bone, 1]; return () => v; };

/** A table's other columns at height y; rows run downwards. */
function lookup(table, y) {
  let i = 0;
  while (i + 2 < table.length && table[i + 1][0] > y) i++;
  const a = table[i], b = table[i + 1];
  const k = Math.min(1, Math.max(0, (a[0] - y) / (a[0] - b[0])));
  return a.slice(1).map((v, c) => v + (b[c + 1] - v) * k);
}

/** A ring of points round (x, y, z); `square` below 1 flattens its sides. */
const oval = (angles, x, y, z, rx, fore, aft = fore, square = 1) => angles.map((a) => {
  const s = Math.sin(a), c = Math.cos(a);
  return [x + Math.sign(s) * Math.abs(s) ** square * rx, y, z + Math.sign(c) * Math.abs(c) ** square * (c > 0 ? fore : aft)];
});

const blank = () => ({ pos: [], nrm: [], tone: [], zone: [], bone: [], weight: [], index: [] });

function vertex(g, p, n, zone, tint, bind, light = 1) {
  g.pos.push(p[0], p[1], p[2]);
  g.nrm.push(n[0], n[1], n[2]);
  if (typeof tint === 'number') g.tone.push(tint * light, tint * light, tint * light);
  else g.tone.push(tint[0] * light, tint[1] * light, tint[2] * light);
  g.zone.push(zone);
  g.bone.push(bind[0], bind[1]);
  g.weight.push(bind[2]);
  return g.zone.length - 1;
}

/**
 * Stitches rings into a smooth skin. Rings run downwards (or heel to toe), their points round
 * from the front towards +x, which faces the skin outwards. paint(y, a) gives each face
 * [zone, tint], so that colours change sharply; shade(x, y, z, a) darkens or lifts single
 * points, for folds and hollows; bind(p) names the two bones a point follows.
 */
function surface(g, angles, rows, paint, bind, shade) {
  const R = rows.length, C = angles.length, normals = new Float32Array(R * C * 3);
  for (let r = 0; r + 1 < R; r++) {
    for (let c = 0; c < C; c++) {
      const d = (c + 1) % C, a = rows[r][c], b = rows[r + 1][c], e = rows[r + 1][d], f = rows[r][d];
      const ux = e[0] - a[0], uy = e[1] - a[1], uz = e[2] - a[2], vx = f[0] - b[0], vy = f[1] - b[1], vz = f[2] - b[2];
      for (const k of [r * C + c, (r + 1) * C + c, (r + 1) * C + d, r * C + d]) {
        normals[k * 3] += uy * vz - uz * vy;
        normals[k * 3 + 1] += uz * vx - ux * vz;
        normals[k * 3 + 2] += ux * vy - uy * vx;
      }
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
  }
  const seen = new Map();
  for (let r = 0; r + 1 < R; r++) {
    for (let c = 0; c < C; c++) {
      const d = (c + 1) % C;
      const y = (rows[r][c][1] + rows[r + 1][c][1] + rows[r + 1][d][1] + rows[r][d][1]) / 4;
      const [zone, tint] = paint(y, front((angles[c] + (d ? angles[d] : TAU)) / 2), Math.min(c, C - 1 - c));
      const [i, j, k, l] = [[r, c], [r + 1, c], [r + 1, d], [r, d]].map(([row, col]) => {
        const key = `${row * C + col}|${zone}|${tint}`;
        let id = seen.get(key);
        if (id === undefined) {
          const p = rows[row][col], n = (row * C + col) * 3;
          id = vertex(g, p, [normals[n], normals[n + 1], normals[n + 2]], zone, tint, bind(p), shade ? shade(p[0], p[1], p[2], front(angles[col])) : 1);
          seen.set(key, id);
        }
        return id;
      });
      g.index.push(i, j, k, i, k, l);
    }
  }
}

/** A flat patch, turned to face the way given. */
function poly(g, points, facing, zone, tint, bind) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  let list = points, l = Math.hypot(nx, ny, nz) || 1;
  if (nx * facing[0] + ny * facing[1] + nz * facing[2] < 0) { list = [...points].reverse(); l = -l; }
  const ids = list.map((p) => vertex(g, p, [nx / l, ny / l, nz / l], zone, tint, bind(p)));
  for (let i = 1; i + 1 < ids.length; i++) g.index.push(ids[0], ids[i], ids[i + 1]);
}

/** Chest, belly and seat in one, so that a lean or a twist creases it rather than breaking it. */
function sculptTorso(g) {
  const rows = TORSO.map(([y, rx, fore, aft, z]) => {
    const fold = y > 1.02 && y < 1.2 ? 0.022 : 0, angles = torsoAngles(0.11 + 0.34 * smooth((y - 1.02) / 0.43));
    return oval(angles, 0, y, z, rx, fore, aft, 0.86).map(([x, , pz], c) => {
      const k = 1 + fold * Math.sin(y * 92 + angles[c] * 2);
      return [x * k, y, z + (pz - z) * k];
    });
  });
  // `column` counts faces from the front of the chest round to the spine
  const paint = (y, a, column) => {
    if (y > 1.515) return [Z.TOP, 0.66]; // collar
    if (y > 0.975 && y < 1.005) return [Z.FIXED, column < 1 ? 0.22 : 0.016]; // belt and buckle
    if (y < 0.975) {
      if (a < 0.1 && y > 0.86) return [Z.HIPS, 0.74]; // fly seam
      if (a > 2.1 && a < 2.9 && y > 0.91 && y < 0.95) return [Z.HIPS, 0.78]; // back pockets
      return [Z.HIPS, 1];
    }
    const band = (y > 1.17 && y < 1.21) || (y > 1.29 && y < 1.33);
    if (column < 2) return [band ? Z.SHIRTBAND : Z.SHIRT, 1];
    if (band) return [Z.BAND, 1];
    if (column === 2 && y > 1.03) return [Z.LAPEL, 1];
    if (y > 1.28 && column === 3) return [Z.STRAP, 1];
    return [Z.TOP, y < 1.038 ? 0.82 : 1];
  };
  const shade = (x, y, z, a) => {
    let t = 0.78 + 0.3 * smooth((y - 1) / 0.45);
    if (a > 1.1 && a < 2.1) t *= y > 1.28 && y < 1.42 ? 0.66 : 0.84; // the flanks, darkest under the arms
    if (y > 1.02 && y < 1.2) t *= 0.9 + 0.18 * Math.sin(y * 92 + a * 2); // creases at the waist
    if (y > 1.22 && y < 1.27 && a < 1.1) t *= 0.82; // under the chest
    if (y > 1.46 && y < 1.51 && a < 0.6) t *= 0.82; // under the chin
    if (a > 3 && y > 1.05 && y < 1.4) t *= 0.8; // the spine
    if (y < 0.9) t *= 0.8;
    return t;
  };
  surface(g, TORSO_A, rows, paint, torsoBind, shade);
  // closed in from the top ring to inside the neck, so that the neck leaves the collar in one clean line
  const inner = rows[0].map(([x, y, z]) => [x * 0.6, y - 0.002, -0.012 + (z + 0.012) * 0.6]);
  surface(g, TORSO_A, [inner, rows[0]], () => [Z.TOP, 0.5], torsoBind);
  // the two points of a collar, lying on the chest
  for (const s of [-1, 1]) {
    poly(g, [[0.008, 1.502], [0.036, 1.534], [0.07, 1.5], [0.03, 1.47]].map(([x, y]) => [s * x, y, chest(x, y) + 0.008]), [0, 0.4, 1], Z.SHIRT, 1, torsoBind);
  }
}

/** A trouser leg from hip to ankle in one piece: thigh, knee, calf and a hem bunched on the shoe. */
function sculptLeg(g, j) {
  const s = j ? 1 : -1, x = s * HIP, thigh = 3 + j * 3, shin = thigh + 1, A = even(10);
  const rings = [[0.98, 0.02, 0.022, 0], [0.95, 0.066, 0.076, -0.004], [0.88, 0.08, 0.09, -0.004], [0.79, 0.077, 0.087, 0.002],
    [0.67, 0.064, 0.073, 0.004], [0.575, 0.055, 0.062, 0.004], [0.535, 0.055, 0.061, 0.007], [0.5, 0.056, 0.06, 0.007], [0.465, 0.053, 0.058, 0.002],
    [0.42, 0.057, 0.066, -0.01], [0.345, 0.055, 0.065, -0.014], [0.25, 0.046, 0.052, -0.008], [0.185, 0.044, 0.047, -0.002],
    [0.145, 0.052, 0.055, 0], [0.115, 0.049, 0.052, 0.002], [0.09, 0.054, 0.059, 0.004], [0.065, 0.04, 0.045, 0]];
  const rows = rings.map(([y, rx, rz, z]) => {
    const fold = y > 0.08 && y < 0.2 ? 0.045 : y > 0.44 && y < 0.58 ? 0.028 : 0;
    const thick = y > 0.85 ? 0.88 : y > 0.75 ? 1.12 : 1.2; // inside the seat where it tucks in, or it saws through
    return A.map((a) => { const k = thick * (1 + fold * Math.sin(y * 190 + a * 2 + j * 3)); return [x + Math.sin(a) * rx * k, y, z + Math.cos(a) * rz * k]; });
  });
  const paint = (y, a) => [Z.LEG, y < 0.09 ? 0.7 : a < 0.35 && y < 0.82 ? 1.1 : 1];
  const shade = (px, y, pz, a) => {
    let t = (0.76 + 0.3 * smooth((y - 0.05) / 0.75)) * ((px - x) * s < -0.03 && y < 0.9 ? 0.68 : 1); // dim near the ground and inside the leg
    if (a > 2.2 && y > 0.44 && y < 0.56) t *= 0.66; // behind the knee
    if (y > 0.44 && y < 0.6 && a < 2.2) t *= 0.92 + 0.15 * Math.sin(y * 160 + a);
    if (y < 0.2) t *= 0.86 + 0.24 * Math.sin(y * 190 + a * 2 + j * 3);
    if (y > 0.75) t = Math.min(t, 1); // the same tone as the seat above
    return t;
  };
  const bind = ([, y]) => (y > 0.89 ? [0, thigh, smooth((y - 0.89) / 0.09)]
    : y > 0.57 ? [thigh, thigh, 1] : y > 0.43 ? [thigh, shin, smooth((y - 0.43) / 0.14)] : [shin, shin, 1]);
  surface(g, A, rows, paint, bind, shade);
}

/** Shoulder to wrist in one piece, the deltoid rounding into the torso. */
function sculptArm(g, j) {
  const s = j ? 1 : -1, upper = 9 + j * 2, fore = upper + 1, A = even(9);
  // height, thickness, how far in towards the neck
  const rings = [[1.462, 0.01, 0.038], [1.452, 0.03, 0.029], [1.43, 0.046, 0.018], [1.385, 0.053, 0.005], [1.32, 0.047, 0], [1.25, 0.044, 0],
    [1.22, 0.043, 0], [1.165, 0.037, 0], [1.13, 0.035, 0], [1.105, 0.036, 0], [1.078, 0.036, 0], [1.04, 0.041, 0], [0.975, 0.039, 0],
    [0.89, 0.028, 0], [0.866, 0.03, 0], [0.856, 0.02, 0]];
  const rows = rings.map(([y, r, inward]) => oval(A, s * (SHOULDER - inward), y, 0, r * 1.2, r * 1.3));
  const paint = (y) => (y > 1.25 ? [Z.TOP, 1] : y > 1.22 ? [Z.HEM, 1] : y > 0.89 ? [Z.FOREARM, 1] : [Z.FOREARM, 0.78]);
  const shade = (px, y, pz, a) => {
    let t = (px - s * SHOULDER) * s < -0.02 && y > 1.2 ? 0.64 : y < 1.2 ? 0.9 : 1; // against the ribs
    if (y > 1.05 && y < 1.17 && a < 1.6) t *= 0.9 + 0.17 * Math.sin(y * 220); // creases inside the elbow
    return t;
  };
  const bind = ([, y]) => (y > 1.37 ? [upper, 1, 1 - 0.75 * smooth((y - 1.37) / 0.095)]
    : y > 1.17 ? [upper, upper, 1] : y > 1.04 ? [upper, fore, smooth((y - 1.04) / 0.13)] : [fore, fore, 1]);
  surface(g, A, rows, paint, bind, shade);
}

/** Palm, four curled fingers and a thumb, the palm towards the leg. */
function sculptHand(g, j) {
  const s = j ? 1 : -1, x = s * SHOULDER, bind = rigid(10 + j * 2), skin = () => [Z.SKIN, 1];
  const A = even(8), F = even(5);
  surface(g, A, [[0.87, 0.015, 0.021, 0], [0.842, 0.018, 0.032, 0.002], [0.806, 0.017, 0.04, 0.004], [0.779, 0.013, 0.039, 0.004], [0.768, 0.003, 0.028, 0.004]]
    .map(([y, t, w, z]) => oval(A, x, y, z, t * 1.15, w * 1.12, w * 1.12, 0.75)), skin, bind, (px, y) => (y < 0.785 ? 0.84 : 1));
  for (const [z, length] of [[0.029, 0.07], [0.01, 0.08], [-0.01, 0.076], [-0.029, 0.062]]) {
    surface(g, F, [[0, 0, 0.0098], [0.5, 0.006, 0.0088], [0.85, 0.019, 0.0078], [0.98, 0.026, 0.002]]
      .map(([t, curl, r]) => oval(F, x - s * curl, 0.784 - length * t, z * 1.12 + 0.004, r * 1.14, r * 1.14)), skin, bind, (px, y) => (y > 0.76 ? 0.82 : 1));
  }
  surface(g, F, [[0.843, 0.006, 0.022, 0.014], [0.814, 0.012, 0.046, 0.012], [0.782, 0.02, 0.058, 0.01], [0.768, 0.022, 0.06, 0.002]]
    .map(([y, inward, z, r]) => oval(F, x - s * inward, y, z, r, r)), skin, bind);
}

/** A shoe: heel cup, laced instep and rounded toe on a darker sole. */
function sculptShoe(g, j) {
  const x = (j ? 1 : -1) * HIP, A = even(10);
  const section = [[0, 1], [0.62, 0.93], [0.95, 0.63], [1, 0.25], [0.96, 0], [0, 0], [-0.96, 0], [-1, 0.25], [-0.95, 0.63], [-0.62, 0.93]];
  const rows = [[-0.085, 0, 0.03], [-0.084, 0.014, 0.046], [-0.076, 0.043, 0.08], [-0.038, 0.051, 0.104], [0.008, 0.051, 0.094], [0.068, 0.056, 0.064],
    [0.124, 0.054, 0.05], [0.164, 0.042, 0.038], [0.182, 0.01, 0.022], [0.183, 0, 0.012]].map(([z, w, h]) => section.map(([u, v]) => [x + u * w * 1.14, v * h, z]));
  surface(g, A, rows, (y) => [Z.SHOE, y < 0.016 ? 0.28 : 1], rigid(5 + j * 3), (px, y, z, a) => (a < 0.7 && z > 0 && z < 0.1 ? 0.55 : 1));
}

/** Skull, jaw, neck, ears and a face with eyes that have lids and pupils. */
function sculptHead(g) {
  const head = rigid(2);
  const rows = HEAD.map(([y, rx, fore, aft, z]) => oval(HEAD_A, 0, y, z, rx, fore, aft));
  // the lower face takes a beard on those who have one
  const paint = (y, a) => ((y < 1.648 && a < 1.6) || (y < 1.69 && a > 1.05 && a < 1.4) ? [Z.BEARD, 1] : [Z.SKIN, 1]);
  const shade = (x, y, z, a) => {
    let t = 1;
    if (z > 0.05 && y > 1.68 && y < 1.705 && Math.abs(x) > 0.012 && Math.abs(x) < 0.055) t = 0.66; // eye sockets
    if (y < 1.598) t = 0.6; // under the chin
    else if (y > 1.63 && y < 1.66 && a > 0.55 && a < 1) t = 0.82; // hollow of the cheek
    else if (y > 1.695 && y < 1.75 && a > 1 && a < 1.6) t = 0.88; // temples
    return t;
  };
  surface(g, HEAD_A, rows, paint, head, shade);
  const A = even(9);
  // the neck stays well inside the collar: where the two surfaces crossed, the neckline came out torn
  surface(g, A, [[1.65, 0.049], [1.6, 0.052], [1.565, 0.05], [1.532, 0.05], [1.5, 0.05]].map(([y, r]) => oval(A, 0, y, -0.012, r, r)),
    () => [Z.SKIN, 0.82], ([, y]) => (y >= 1.6 ? [2, 2, 1] : y <= 1.51 ? [1, 1, 1] : [2, 1, (y - 1.51) / 0.09]), (x, y) => (y > 1.56 ? 0.7 : 1));

  const skull = (x, y) => { const [rx, fore, , z] = lookup(HEAD, y); return z + fore * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)); };
  const ahead = [0, 0, 1];
  const patch = (x, y, points, lift, zone, tint) => poly(g, points.map(([dx, dy]) => [x + dx, y + dy, skull(x + dx, y + dy) + lift]), ahead, zone, tint, head);
  for (const s of [-1, 1]) {
    const x = s * 0.031, y = 1.693;
    patch(x, y, [[-0.0145, 0], [-0.007, 0.0064], [0.007, 0.0064], [0.0145, 0], [0.007, -0.0054], [-0.007, -0.0054]], 0.003, Z.FIXED, [0.5, 0.45, 0.42]);
    patch(x, y, even(8).map((a) => [Math.sin(a) * 0.0063, Math.cos(a) * 0.0063]), 0.0042, Z.FIXED, [0.022, 0.012, 0.008]);
    patch(x, y, [[-0.0155, 0.0012], [0, 0.0058], [0.0155, 0.0012], [0.0155, 0.0048], [0, 0.0105], [-0.0155, 0.0048]], 0.0048, Z.FIXED, [0.045, 0.022, 0.015]); // lid and lashes
    patch(x, y, [[-0.02 * s, 0.0158], [0, 0.0178], [0.022 * s, 0.014], [0.023 * s, 0.022], [0, 0.0288], [-0.02 * s, 0.0245]], 0.0045, Z.HAIR, 0.42); // brow
    // ears
    const [rx] = lookup(HEAD, 1.685), ear = (out, shrink) => [[0.002, 1.708], [-0.022, 1.706], [-0.028, 1.685], [-0.016, 1.664], [-0.002, 1.668], [0.006, 1.69]]
      .map(([z, ey]) => [s * (rx + out + (z < -0.01 ? 0.008 : 0)), 1.686 + (ey - 1.686) * shrink, -0.012 + (z + 0.012) * shrink]);
    poly(g, ear(0.004, 1), [s, 0, 0], Z.SKIN, 0.94, head);
    poly(g, ear(0.004, 1), [-s, 0, 0], Z.SKIN, 0.8, head);
    poly(g, ear(0.0052, 0.55), [s, 0, 0], Z.SKIN, 0.66, head);
  }
  const bridge = [0, 1.698, skull(0, 1.698) + 0.002], tip = [0, 1.66, skull(0, 1.66) + 0.021], base = [0, 1.649, skull(0, 1.649) + 0.004];
  const [left, right] = [-1, 1].map((s) => [s * 0.016, 1.653, skull(s * 0.016, 1.653) + 0.002]);
  poly(g, [bridge, left, tip], [-1, 0, 1], Z.SKIN, 0.92, head);
  poly(g, [bridge, tip, right], [1, 0, 1], Z.SKIN, 1.02, head);
  poly(g, [left, base, tip], [-0.3, -1, 0.4], Z.SKIN, 0.68, head);
  poly(g, [tip, base, right], [0.3, -1, 0.4], Z.SKIN, 0.68, head);
  patch(0, 1.628, [[-0.022, 0.0022], [-0.008, 0.0062], [0, 0.005], [0.008, 0.0062], [0.022, 0.0022], [0, 0.0004]], 0.003, Z.SKIN, [0.68, 0.43, 0.43]);
  patch(0, 1.628, [[-0.021, 0.0012], [0, -0.0006], [0.021, 0.0012], [0.01, -0.0086], [-0.01, -0.0086]], 0.003, Z.SKIN, [0.84, 0.57, 0.55]);
  patch(0, 1.628, [[-0.023, 0.0032], [0, 0.0008], [0.023, 0.0032], [0.023, 0.0018], [0, -0.0012], [-0.023, 0.0018]], 0.0042, Z.FIXED, [0.09, 0.032, 0.028]);
}

/**
 * A covering over the skull down to a hairline; also the rider's helmet. Hair is fuller on one
 * side of a parting, thins out to nothing at its edge and is streaked from the crown down.
 */
function shell(line, thick, zone, bumps = 0, rag = 0) {
  const g = blank(), top = 1.822 + thick, gloss = zone === Z.HAT;
  const at = (a, t, tuck) => {
    const f = front(a), side = gloss ? 0 : Math.sin(a);
    let i = 0;
    while (i + 2 < line.length && line[i + 1][0] < f) i++;
    const [a0, y0] = line[i], [a1, y1] = line[i + 1];
    // a ragged edge: locks reaching down between others drawn back
    const lock = rag && rag * (f > 2.2 ? 0.3 : 1) * (noise(a * 5, 2, thick * 90) - 0.5 + (HEAD_A.indexOf(a) % 2 ? -0.4 : 0.4)); // neater at the nape
    const sweep = side * 0.016 * Math.max(0, 1 - f / 1.3); // the fringe swept across the brow
    const low = y0 + (y1 - y0) * Math.min(1, (f - a0) / (a1 - a0)) + lock + sweep;
    if (t === 0) return [0, top, -0.008];
    const y = top - (top - low) * t + tuck;
    const [rx, fore, aft, z] = lookup(HEAD, Math.min(1.815, Math.max(1.66, y)));
    const drop = Math.max(0, 1.66 - y), c = Math.cos(a);
    const taper = gloss ? (t === 1 ? 0.6 : 1) : t === 1 ? 0.18 : t > 0.8 ? 0.72 : 1;
    const grow = tuck ? -0.005 - drop * 0.1 : thick * taper * (1 + 0.55 * side) * (1 + bumps * (noise(a, t, 3) - 0.4));
    return [Math.sin(a) * (rx + grow + drop * 0.12), y, z + c * ((c > 0 ? fore : aft) + grow) - drop * 0.2 * Math.max(0, 0.4 - c)];
  };
  const rows = [0, 0.1, 0.24, 0.42, 0.62, 0.82, 1].map((t) => HEAD_A.map((a) => at(a, t, 0)));
  rows.push(HEAD_A.map((a) => at(a, 1, 0.002)));
  const curls = bumps > 1;
  const strand = (x, y, z, a) => {
    const tone = curls ? 0.62 + 0.72 * noise(x * 9, y * 7, z * 9) : 0.6 + 0.66 * noise(a * 13, x > 0 ? 1 : 2, 5);
    return tone * (0.78 + 0.22 * smooth((y - 1.6) / 0.18)) + 0.32 * Math.max(0, 1 - Math.abs(y - 1.778) / 0.03); // light along the crown
  };
  // a helmet has a pale stripe front and back
  surface(g, HEAD_A, rows, (y, a) => (gloss && (a < 0.15 || a > 2.8) ? [Z.FIXED, 0.62] : [zone, 1]),
    ([, y]) => (y >= 1.6 ? [2, 2, 1] : [2, 1, 0.5 + 0.5 * smooth((y - 1.5) / 0.1)]), gloss ? undefined : strand);
  return g;
}

/** Loose ends of a fringe lying on the forehead, so that the hairline is not one clean rim. */
function wisps(g) {
  const lie = ([x, y]) => { const [rx, fore, , z] = lookup(HEAD, y); return [x, y, z + fore * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) + 0.011]; };
  for (const [tone, ...points] of [[1.15, [-0.052, 1.776], [-0.014, 1.781], [-0.062, 1.73]], [0.8, [-0.016, 1.78], [0.022, 1.781], [-0.03, 1.744]],
    [1, [0.028, 1.778], [0.058, 1.766], [0.066, 1.728]]]) poly(g, points.map(lie), [0, 0.3, 1], Z.HAIR, tone, rigid(2));
}

/** A visor pushed up over the brow and straps buckled under the chin. */
function strapUp(g) {
  const on = (a, y) => { const [rx, fore, , z] = lookup(HEAD, y); return [Math.sin(a) * (rx + 0.043), y, z + Math.cos(a) * (fore + 0.043)]; };
  const spread = [-1, -0.62, -0.3, 0, 0.3, 0.62, 1];
  for (let i = 0; i + 1 < spread.length; i++) {
    const a = spread[i], b = spread[i + 1], facing = [Math.sin((a + b) / 2), 0.3, Math.cos((a + b) / 2)];
    poly(g, [on(a, 1.736), on(b, 1.736), on(b, 1.772), on(a, 1.772)], facing, Z.FIXED, i === 2 ? [0.11, 0.18, 0.3] : [0.014, 0.022, 0.038], rigid(2));
  }
  const line = [[0.096, 1.7, -0.01], [0.074, 1.632, 0.022], [0.048, 1.592, 0.07], [0.002, 1.576, 0.084]];
  for (const s of [-1, 1]) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0, z0] = line[i], [x1, y1, z1] = line[i + 1];
      poly(g, [[s * x0, y0, z0 - 0.007], [s * x1, y1, z1 - 0.007], [s * x1, y1, z1 + 0.007], [s * x0, y0, z0 + 0.007]], [s, -0.3, 0.3], Z.FIXED, 0.012, rigid(2));
    }
  }
}

/** A hat: rings [y, half width, front, back] over the crown. */
function dome(g, rings, zone) {
  surface(g, HEAD_A, rings.map(([y, rx, fore, aft]) => oval(HEAD_A, 0, y, -0.007, rx, fore, aft)), (y, a) => [zone, a < 0.12 || a > 3.02 ? 1.14 : y < 1.752 ? 0.72 : 1], rigid(2));
}

const slab = (g, x0, x1, y0, y1, z0, z1, zone, tint, bind) => {
  const p = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
  for (const [quad, n] of [
    [[p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], [0, 0, 1]], [[p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0)], [0, 0, -1]],
    [[p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], [-1, 0, 0]], [[p(1, 0, 0), p(1, 0, 1), p(1, 1, 1), p(1, 1, 0)], [1, 0, 0]],
    [[p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)], [0, 1, 0]], [[p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [0, -1, 0]],
  ]) poly(g, quad, n, zone, tint, bind);
};

/** Every part a near figure can be made of, ready to be copied, bent and painted. */
function figureKit() {
  const body = blank();
  sculptTorso(body);
  for (let j = 0; j < 2; j++) { sculptLeg(body, j); sculptArm(body, j); sculptHand(body, j); sculptShoe(body, j); }
  sculptHead(body);

  const hair = {
    crop: shell(LINES.crop, 0.008, Z.HAIR, 0.8, 0.024), long: shell(LINES.long, 0.016, Z.HAIR, 0.5, 0.055), curly: shell(LINES.curly, 0.027, Z.HAIR, 1.2, 0.036),
    bun: shell(LINES.neat, 0.009, Z.HAIR, 0.45, 0.018), tail: shell(LINES.neat, 0.011, Z.HAIR, 0.45, 0.022),
  };
  for (const g of [hair.crop, hair.long, hair.bun, hair.tail]) wisps(g);
  const lock = () => [Z.HAIR, 0.92], A = even(8), strand = (x, y, z) => 0.8 + 0.4 * noise(x * 9, y * 7, z * 9);
  surface(hair.bun, A, [[1.816, 0.003], [1.806, 0.031], [1.775, 0.046], [1.744, 0.033], [1.732, 0.003]].map(([y, r]) => oval(A, 0, y, -0.116, r, r)), lock, rigid(2), strand);
  surface(hair.tail, A, [[1.775, 0.008, -0.1], [1.748, 0.034, -0.128], [1.69, 0.04, -0.142], [1.6, 0.031, -0.14], [1.52, 0.018, -0.134], [1.475, 0.002, -0.13]]
    .map(([y, r, z]) => oval(A, 0, y, z, r, r * 0.8)), lock, ([, y]) => [2, 1, 0.5 + 0.5 * smooth((y - 1.5) / 0.2)], strand);

  const cap = blank();
  dome(cap, [[1.85, 0.003, 0.003, 0.003], [1.843, 0.048, 0.054, 0.062], [1.818, 0.08, 0.088, 0.102], [1.782, 0.09, 0.104, 0.114], [1.748, 0.092, 0.106, 0.116], [1.75, 0.076, 0.09, 0.1]], Z.HAT);
  const peak = [[-0.076, 1.754, 0.07], [-0.062, 1.748, 0.148], [-0.025, 1.746, 0.174], [0.025, 1.746, 0.174], [0.062, 1.748, 0.148], [0.076, 1.754, 0.07]];
  poly(cap, peak, [0, 1, 0], Z.HAT, 0.9, rigid(2));
  poly(cap, peak.map(([x, y, z]) => [x, y - 0.006, z]), [0, -1, 0], Z.HAT, 0.45, rigid(2));
  const helmet = blank();
  dome(helmet, [[1.872, 0.003, 0.003, 0.003], [1.864, 0.05, 0.057, 0.064], [1.838, 0.084, 0.095, 0.108], [1.8, 0.099, 0.111, 0.123], [1.757, 0.102, 0.115, 0.126],
    [1.75, 0.119, 0.14, 0.144], [1.742, 0.116, 0.136, 0.14], [1.75, 0.084, 0.095, 0.106]], Z.HAT);
  const crash = shell(LINES.crash, 0.031, Z.HAT);
  strapUp(crash);

  const glasses = blank(), rim = (x0, x1, y0, y1) => poly(glasses, [[x0, y0, 0.103], [x1, y0, 0.103], [x1, y1, 0.103], [x0, y1, 0.103]], [0, 0, 1], Z.FIXED, 0.012, rigid(2));
  for (const s of [-1, 1]) {
    for (const [y0, y1] of [[1.705, 1.708], [1.68, 1.683]]) rim(s * 0.031 - 0.019, s * 0.031 + 0.019, y0, y1);
    for (const x of [-0.019, 0.016]) rim(s * 0.031 + x, s * 0.031 + x + 0.003, 1.68, 1.708);
    poly(glasses, [[s * 0.05, 1.7, 0.103], [s * 0.088, 1.702, -0.012], [s * 0.088, 1.697, -0.012], [s * 0.05, 1.695, 0.103]], [s, 0, 0], Z.FIXED, 0.012, rigid(2));
  }
  rim(-0.012, 0.012, 1.699, 1.702);

  const skirt = blank(), K = even(18);
  surface(skirt, K, [[1.02, 0.169, 0.123, 0.121], [0.94, 0.199, 0.142, 0.158], [0.8, 0.226, 0.165, 0.178], [0.62, 0.25, 0.188, 0.196], [0.625, 0.232, 0.17, 0.178]]
    .map(([y, rx, fore, aft]) => oval(K, 0, y, -0.004, rx, fore, aft).map(([x, , z], i) => {
      const k = 1 + (y < 0.9 ? (i % 2 ? 0.045 : -0.03) : 0); // pleats
      return [x * k, y, z * k];
    })), (y) => [Z.HIPS, y < 0.65 ? 0.72 : 1], ([x, y]) => (y > 0.95 ? [0, 0, 1] : [x > 0 ? 6 : 3, 0, smooth((0.95 - y) / 0.3) * Math.min(0.85, 0.3 + Math.abs(x) * 5)]),
  (x, y, z, a) => (0.74 + 0.3 * smooth((y - 0.62) / 0.36)) * (1 + 0.2 * Math.cos(a * 9)));

  // the tails of a coat, from the waist to the knee, falling open down the front
  const coat = blank();
  // height, half width, front, back, how far round the opening reaches
  const tails = [[1.125, 0.15, 0.108, 0.1, 0.05], [1.0, 0.182, 0.134, 0.13, 0.08], [0.86, 0.218, 0.16, 0.17, 0.16], [0.7, 0.238, 0.176, 0.19, 0.24],
    [0.54, 0.256, 0.19, 0.208, 0.3], [0.545, 0.236, 0.172, 0.19, 0.3]];
  const flare = (open) => mirrored([0, open, open + 0.16, 0.9, 1.57, 2.25, 2.75, Math.PI]);
  surface(coat, flare(0.1), tails.map(([y, rx, fore, aft, open]) => oval(flare(open), 0, y, -0.004, rx, fore, aft, 0.86)),
    (y, a, column) => (column === 0 && y < 1 ? [Z.HIPS, 0.55] : column === 1 ? [Z.LAPEL, 1] : [Z.TOP, y < 0.6 ? 0.7 : 1]),
    ([x, y]) => (y > 0.975 ? torsoBind([x, y]) : [x > 0 ? 6 : 3, 0, smooth((0.975 - y) / 0.35) * Math.min(0.85, 0.3 + Math.abs(x) * 5)]),
    (x, y, z, a) => (0.74 + 0.3 * smooth((y - 0.55) / 0.5)) * (1 + 0.09 * Math.cos(a * 7)) * (a > 1.2 && a < 2 ? 0.86 : 1));

  const pack = blank(), B = even(12);
  surface(pack, B, [[1.432, 0.02, 0.01, 0.01, -0.14], [1.418, 0.088, 0.03, 0.045, -0.15], [1.36, 0.114, 0.045, 0.066, -0.162], [1.2, 0.12, 0.05, 0.076, -0.168],
    [1.11, 0.108, 0.045, 0.062, -0.158], [1.085, 0.03, 0.012, 0.016, -0.14]].map(([y, rx, fore, aft, z]) => oval(B, 0, y, z, rx, fore, aft, 0.7)),
  (y, a) => [Z.PACK, a > 2.2 && y < 1.26 ? 0.66 : 1], rigid(1));

  const apron = blank();
  const smock = ([x, y]) => (y > 0.96 ? torsoBind([x, y]) : [x > 0 ? 6 : 3, 0, smooth((0.96 - y) / 0.35) * 0.6]);
  const levels = [[1.37, 0.075], [1.29, 0.08], [1.19, 0.084], [1.09, 0.092], [1.0, 0.14], [0.86, 0.15], [0.72, 0.155], [0.6, 0.158]]; // height, half width
  const hang = (k, u) => {
    const [y, w] = levels[k], x = u * w;
    return [x, y, y > 0.96 ? chest(x, y) + 0.011 : 0.128 + (0.96 - y) * 0.05 - Math.abs(x) * 0.14];
  };
  for (let k = 0; k + 1 < levels.length; k++) {
    for (const [u, v] of [[-1, -0.34], [-0.34, 0.34], [0.34, 1]]) {
      const quad = [hang(k, u), hang(k, v), hang(k + 1, v), hang(k + 1, u)];
      poly(apron, quad, [0, 0, 1], Z.SMOCK, u === -0.34 ? 1 : 0.86, smock);
      poly(apron, quad, [0, 0, -1], Z.SMOCK, 0.5, smock);
    }
  }
  for (const s of [-1, 1]) { // straps up to the neck
    poly(apron, [[0.073, 1.368], [0.052, 1.368], [0.036, 1.5], [0.052, 1.505]].map(([x, y]) => [s * x, y, chest(x, y) + 0.012]), [0, 0.3, 1], Z.SMOCK, 0.7, smock);
  }

  const phone = blank(); // in the palm of the hand at +x
  slab(phone, SHOULDER - 0.032, SHOULDER - 0.023, 0.722, 0.852, -0.028, 0.042, Z.FIXED, 0.014, rigid(12));
  slab(phone, SHOULDER - 0.0325, SHOULDER - 0.032, 0.732, 0.842, -0.022, 0.036, Z.FIXED, [0.12, 0.2, 0.32], rigid(12));

  const pack16 = (g) => ({
    count: g.zone.length, pos: new Float32Array(g.pos), nrm: new Float32Array(g.nrm), tone: new Float32Array(g.tone),
    zone: new Uint8Array(g.zone), bone: new Uint8Array(g.bone), weight: new Float32Array(g.weight), index: new Uint16Array(g.index),
  });
  const done = Object.fromEntries(Object.entries({ body, cap, helmet, crash, glasses, skirt, coat, pack, apron, phone }).map(([k, g]) => [k, pack16(g)]));
  done.hair = Object.fromEntries(Object.entries(hair).map(([k, g]) => [k, pack16(g)]));
  return done;
}

/** The nearest people, all in one mesh: a fixed run of vertices and faces each. */
class Figures {
  constructor(group, bodies) {
    this.bodies = bodies; // full people, who take a place over once their body has been built
    this.full = new Array(SLOTS).fill(false);
    bodies.onReady = () => this.redressAll();
    const kit = this.kit = figureKit();
    const choices = [[kit.body], Object.values(kit.hair), [kit.cap, kit.helmet, kit.crash], [kit.glasses], [kit.skirt, kit.coat], [kit.pack], [kit.apron], [kit.phone]];
    this.V = choices.reduce((n, list) => n + Math.max(...list.map((p) => p.count)), 0);
    this.I = choices.reduce((n, list) => n + Math.max(...list.map((p) => p.index.length)), 0);
    const g = this.geometry = new THREE.BufferGeometry();
    const attribute = (name) => {
      const a = new THREE.BufferAttribute(new Float32Array(SLOTS * this.V * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = attribute('position'); this.nrm = attribute('normal'); this.col = attribute('color');
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(SLOTS * this.I), 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
    group.add(this.mesh);
    this.slots = new Array(SLOTS).fill(null);
    this.worn = new Array(SLOTS); // the parts each place is made of
    this.bones = Array.from({ length: SLOTS }, () => new Float32Array(BONES * 12));
    this.posed = new Int32Array(SLOTS);
    this.zones = Array.from({ length: Object.keys(Z).length }, () => new THREE.Color(1, 1, 1));
  }

  /** Marks the nearest of those seen last frame as drawn in full this one (P.hd, P.slot). */
  choose(people, focus, frame, look) {
    const found = [];
    for (const P of people) {
      const d = (P.atX - focus.x) ** 2 + (P.atZ - focus.z) ** 2 + (P.atY - (focus.y || 0)) ** 2;
      const limit = P.hd === frame - 1 ? NEAR + 3 : NEAR; // no flickering at the edge
      if (d < limit * limit) found.push([d, P]);
    }
    found.sort((a, b) => a[0] - b[0]);
    if (found.length > SLOTS) found.length = SLOTS;
    for (const [, P] of found) P.hd = frame;
    for (let i = 0; i < SLOTS; i++) if (this.slots[i] && this.slots[i].hd !== frame) this.release(i);
    for (const [, P] of found) {
      if (this.slots[P.slot] === P) continue;
      const i = this.slots.indexOf(null);
      this.slots[i] = P;
      P.slot = i;
      this.dress(i, P, look(P));
    }
    this.x = Math.round(focus.x); this.z = Math.round(focus.z);
  }

  release(i) {
    this.slots[i] = null;
    this.bodies.release(i);
    this.full[i] = false;
    this.geometry.index.array.fill(i * this.V, i * this.I, (i + 1) * this.I);
    this.changed(this.geometry.index, i * this.I, this.I);
  }

  /** Only the run that changed goes to the graphics card. */
  changed(attribute, start, count) {
    attribute.addUpdateRange(start, count);
    attribute.needsUpdate = true;
  }

  /** Puts together one person's parts and paints them. */
  dress(i, P, L) {
    const kit = this.kit, riding = P.act === 'ride', seated = P.act === 'sit';
    const skirted = L.skirt && !riding && !seated, coated = L.coat && !riding && !seated, packed = L.pack && !riding && !seated;
    const style = L.hairdo === 'cap' || (P.hat && L.hairdo === 'curly') ? 'crop' : P.hat && (L.hairdo === 'bun' || L.hairdo === 'long') ? 'tail' : L.hairdo;
    const onPhone = !!P.meet || ((L.style === 2 || L.style === 5) && ['walk', 'shop', 'cross', 'chat', 'queue', 'buy'].includes(P.act));
    this.full[i] = this.bodies.dress(i, P, L, onPhone);
    if (this.full[i]) { // nothing of this person is left for the shared mesh to draw
      this.worn[i] = [];
      this.geometry.index.array.fill(i * this.V, i * this.I, (i + 1) * this.I);
      this.changed(this.geometry.index, i * this.I, this.I);
      return;
    }
    const worn = this.worn[i] = [
      kit.body, kit.hair[style], P.hat ? (riding ? kit.crash : kit.helmet) : L.hairdo === 'cap' && kit.cap,
      L.glasses && kit.glasses, skirted && kit.skirt, coated && kit.coat, packed && kit.pack, P.apron && kit.apron, onPhone && kit.phone,
    ].filter(Boolean);

    const zone = this.zones, set = (k, c, f = 1) => zone[k].copy(c).multiplyScalar(f);
    const top = L.top, apron = L.apron;
    set(Z.FIXED, WHITE);
    set(Z.SKIN, P.skin);
    set(Z.TOP, top);
    set(Z.HIPS, skirted && L.bare ? top : P.pants);
    set(Z.LEG, skirted && L.bare ? P.skin : P.pants);
    set(Z.FOREARM, L.short && !P.hat && !riding ? P.skin : top);
    set(Z.SHIRT, L.shirt || top);
    set(Z.SHIRTBAND, P.vest ? BRIGHT : zone[Z.SHIRT]);
    set(Z.LAPEL, top, L.shirt ? 0.62 : 1);
    set(Z.HEM, L.short && !P.hat && !riding ? top : zone[Z.TOP], L.short && !P.hat && !riding ? 0.72 : 1);
    set(Z.BAND, P.vest ? BRIGHT : top);
    set(Z.STRAP, top, packed ? 0.25 : 1);
    set(Z.SMOCK, apron || P.pants);
    if (L.beard) set(Z.BEARD, P.hair, 0.9); else set(Z.BEARD, P.skin, L.skirt || L.hairdo === 'long' ? 1 : 0.9);
    set(Z.HAIR, P.hair);
    set(Z.SHOE, L.shoes);
    set(Z.HAT, L.hat || L.cap);
    set(Z.PACK, L.cap, 0.8);

    const color = this.col.array, index = this.geometry.index.array;
    let v = i * this.V, f = i * this.I;
    for (const part of worn) {
      for (let k = 0; k < part.count; k++) {
        const c = zone[part.zone[k]], o = (v + k) * 3;
        color[o] = c.r * part.tone[k * 3];
        color[o + 1] = c.g * part.tone[k * 3 + 1];
        color[o + 2] = c.b * part.tone[k * 3 + 2];
      }
      for (let k = 0; k < part.index.length; k++) index[f + k] = v + part.index[k];
      v += part.count;
      f += part.index.length;
    }
    index.fill(i * this.V, f, (i + 1) * this.I);
    this.changed(this.col, i * this.V * 3, this.V * 3);
    this.changed(this.geometry.index, i * this.I, this.I);
  }

  redressAll() {
    for (let i = 0; i < SLOTS; i++) if (this.slots[i]) this.dress(i, this.slots[i], this.slots[i].look);
  }

  /** Puts the parts together again, when what somebody is holding has changed. */
  redress(P) {
    if (this.slots[P.slot] === P) this.dress(P.slot, P, P.look);
  }

  /** Where one bone of the person in place i has got to this frame. */
  bone(i, b, matrix) {
    const e = matrix.elements, M = this.bones[i], o = b * 12, [x, y, z] = JOINTS[b];
    M[o] = e[0]; M[o + 1] = e[1]; M[o + 2] = e[2];
    M[o + 3] = e[4]; M[o + 4] = e[5]; M[o + 5] = e[6];
    M[o + 6] = e[8]; M[o + 7] = e[9]; M[o + 8] = e[10];
    M[o + 9] = e[12] - e[0] * x - e[4] * y - e[8] * z - this.x;
    M[o + 10] = e[13] - e[1] * x - e[5] * y - e[9] * z;
    M[o + 11] = e[14] - e[2] * x - e[6] * y - e[10] * z - this.z;
  }

  skin(i) {
    const M = this.bones[i], P = this.pos.array, N = this.nrm.array;
    let o = i * this.V * 3;
    for (const part of this.worn[i]) {
      const { pos, nrm, bone, weight, count } = part;
      for (let k = 0; k < count; k++, o += 3) {
        const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], u = nrm[k * 3], v = nrm[k * 3 + 1], w = nrm[k * 3 + 2];
        const a = bone[k * 2] * 12, t = weight[k];
        let px = M[a] * x + M[a + 3] * y + M[a + 6] * z + M[a + 9];
        let py = M[a + 1] * x + M[a + 4] * y + M[a + 7] * z + M[a + 10];
        let pz = M[a + 2] * x + M[a + 5] * y + M[a + 8] * z + M[a + 11];
        let nx = M[a] * u + M[a + 3] * v + M[a + 6] * w;
        let ny = M[a + 1] * u + M[a + 4] * v + M[a + 7] * w;
        let nz = M[a + 2] * u + M[a + 5] * v + M[a + 8] * w;
        if (t < 1) {
          const b = bone[k * 2 + 1] * 12, r = 1 - t;
          px = px * t + (M[b] * x + M[b + 3] * y + M[b + 6] * z + M[b + 9]) * r;
          py = py * t + (M[b + 1] * x + M[b + 4] * y + M[b + 7] * z + M[b + 10]) * r;
          pz = pz * t + (M[b + 2] * x + M[b + 5] * y + M[b + 8] * z + M[b + 11]) * r;
          nx = nx * t + (M[b] * u + M[b + 3] * v + M[b + 6] * w) * r;
          ny = ny * t + (M[b + 1] * u + M[b + 4] * v + M[b + 7] * w) * r;
          nz = nz * t + (M[b + 2] * u + M[b + 5] * v + M[b + 8] * w) * r;
        }
        P[o] = px; P[o + 1] = py; P[o + 2] = pz;
        N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
      }
    }
  }

  /** Bends everyone posed this frame and hands the mesh over to be drawn. */
  flush(frame) {
    let used = 0;
    for (let i = 0; i < SLOTS; i++) {
      if (!this.slots[i]) continue;
      if (this.posed[i] !== frame) { this.release(i); continue; }
      this.skin(i);
      if (this.worn[i].length) used = i + 1;
    }
    this.mesh.visible = used > 0;
    this.geometry.setDrawRange(0, used * this.I);
    if (!used) return;
    this.mesh.position.set(this.x, 0, this.z); // vertices are kept small, about the player
    for (const a of [this.pos, this.nrm]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, used * this.V * 3);
      a.needsUpdate = true;
    }
  }
}

const SPARE = 520;   // room for the people who follow the player about
const RANGE = 330;   // people further than this (metres) are not drawn
const HEIGHT = 120;  // nor any of them from higher up than this
const CYCLE = 26;    // the traffic lights' cycle, seconds

export class Crowd {
  /**
   * opts: { N, PITCH, ROAD, HALF, parks: [{x, z, plaza, square}], skip(x, z) }.
   * skip says which blocks have no pavement life (water, the central spire).
   */
  constructor(group, opts) {
    this.o = opts;
    this.t = 0;
    this.people = [];
    this.furniture = { chair: [], table: [], umbrella: [], bench: [] };
    this.near = []; // those close enough to the player to bump into
    this.drawn = []; // everyone in view this frame: the ones who can be hit
    this.life = opts.life;
    this.frame = 0;
    this.populate(mulberry32(5));
    this.build(group);
    this.figures = new Figures(group, new Bodies(group, SLOTS));
    this.update(0, null, 0);
  }

  populate(rng) {
    const { N, PITCH, ROAD, HALF, parks, skip } = this.o;
    const block = PITCH - ROAD, edge = block / 2;
    const centre = (i) => -HALF + PITCH / 2 + i * PITCH;
    // busiest in the middle of town, where the player starts
    const near = () => Math.min(N - 1, Math.max(0, Math.floor(N / 2 + (rng() + rng() + rng() - 1.5) * N * 0.5)));
    const inPark = (x, z) => parks.some((p) => Math.abs(p.x - x) < 1 && Math.abs(p.z - z) < 1);
    const blockSpot = (wantPark = false) => {
      for (let t = 0; t < 40; t++) {
        const x = centre(near()), z = centre(near());
        if (!skip(x, z) && (!wantPark || inPark(x, z))) return [x, z];
      }
      return [centre(N / 2), centre(N / 2)];
    };
    const person = (act, props) => {
      const P = { act, phase: rng() * 6.28, scale: 0.92 + rng() * 0.14, offset: rng() * 40, dir: rng() < 0.5 ? 1 : -1, ...props };
      P.top = (act === 'jog' ? SPORT : TOPS)[Math.floor(rng() * (act === 'jog' ? SPORT.length : TOPS.length))];
      P.pants = PANTS[Math.floor(rng() * PANTS.length)];
      P.skin = SKIN[Math.floor(rng() * SKIN.length)];
      P.hair = HAIR[Math.floor(rng() * HAIR.length)];
      const v = P.variant;
      if (v !== undefined) {
        P.top = TOPS[(v * 4) % TOPS.length]; P.pants = PANTS[(v * 2) % PANTS.length];
        P.skin = SKIN[(v * 3 + 1) % SKIN.length]; P.hair = HAIR[(v * 3) % HAIR.length];
      }
      this.people.push(P);
      return P;
    };
    // a lap of a square path round a block
    const lap = (act, [cx, cz], half, speed, extra) => person(act, { cx, cz, half, speed, s: rng() * half * 8, ...extra });

    for (let i = 0; i < 850; i++) lap('walk', blockSpot(), edge - 1.8 - rng() * 1.2, 1.1 + rng() * 0.6);
    for (let i = 0; i < 260; i++) {
      lap('shop', blockSpot(), edge - 2.4 - rng() * 0.8, 0.9 + rng() * 0.4, { bag: BAGS[i % BAGS.length], twoBags: rng() < 0.35 });
    }
    for (let i = 0; i < 80; i++) lap('dog', blockSpot(rng() < 0.5), edge - 3, 1 + rng() * 0.4, { coat: DOGS[i % DOGS.length] });
    for (let i = 0; i < 110; i++) lap('jog', blockSpot(rng() < 0.75), edge - 7 - rng() * 2, 2.8 + rng() * 1.2);

    // café tables outside the buildings, one side of a block at a time
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let i = 0; i < 130; i++) {
      const [cx, cz] = blockSpot();
      if (inPark(cx, cz)) continue;
      const [nx, nz] = sides[Math.floor(rng() * 4)];
      const along = (rng() - 0.5) * (block - 24), d = edge - 3.8;
      const x = cx + nx * d + nz * along, z = cz + nz * d - nx * along;
      this.furniture.table.push({ x, z, yaw: 0 });
      if (rng() < 0.6) this.furniture.umbrella.push({ x, z, yaw: rng() * 3, color: BAGS[i % BAGS.length] });
      for (const s of [-1, 1]) {
        const px = x + nz * s * 0.75, pz = z - nx * s * 0.75;
        const yaw = Math.atan2(x - px, z - pz); // facing across the table
        this.furniture.chair.push({ x: px, z: pz, yaw });
        if (rng() < 0.85) person('sit', { x: px, z: pz, yaw, cafe: true });
      }
    }
    // park benches facing into the green, mostly with someone on them
    for (const p of parks) {
      for (const [nx, nz] of sides) {
        if (rng() < 0.35) continue;
        const along = (rng() - 0.5) * 36, d = edge - 9;
        const x = p.x + nx * d + nz * along, z = p.z + nz * d - nx * along;
        const yaw = Math.atan2(-nx, -nz);
        this.furniture.bench.push({ x, z, yaw });
        for (const s of [-0.5, 0.5]) if (rng() < 0.65) person('sit', { x: x + Math.cos(yaw) * s, z: z - Math.sin(yaw) * s, yaw });
      }
    }
    // groups standing and talking: in the parks and on street corners
    const trees = this.o.trees || [];
    const underTree = (x, z) => trees.some(([tx, tz]) => Math.abs(tx - x) < 2.2 && Math.abs(tz - z) < 2.2);
    for (let i = 0; i < 90; i++) {
      const park = rng() < 0.45;
      const [cx, cz] = blockSpot(park);
      const corner = edge - 3.4;
      const x = park ? cx + (rng() - 0.5) * 44 : cx + (rng() < 0.5 ? -corner : corner);
      const z = park ? cz + (rng() - 0.5) * 44 : cz + (rng() < 0.5 ? -corner : corner);
      const n = 2 + Math.floor(rng() * 3), turn = rng() * 6.28;
      if (underTree(x, z)) continue;
      for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * Math.PI * 2;
        person('chat', { x: x + Math.sin(a) * 0.75, z: z + Math.cos(a) * 0.75, yaw: a + Math.PI, turnTaking: k, group: n, variant: i * 3 + k });
      }
    }
    // crossing at the zebra stripes, which lie 14 m either side of each junction
    for (let i = 0; i < 280; i++) {
      const axis = rng() < 0.5 ? 'x' : 'z'; // which way the road being crossed runs
      const line = -HALF + PITCH * Math.max(1, near()), junction = -HALF + PITCH * Math.max(1, near());
      const at = junction + (rng() < 0.5 ? -14 : 14) + (rng() - 0.5) * 2;
      if (skip(at, line) || skip(line, at)) continue;
      person('cross', { axis, line, at, speed: 1.7, lag: rng() * 2.2, side: rng() < 0.5 ? 1 : -1 });
    }
  }

  build(group) {
    // legs and body: every end either closes in a point or sits inside its neighbour
    const hips = dim(loft([[1.04, 0.127, 0.084], [0.95, 0.182, 0.13], [0.86, 0.194, 0.132]], 8, null, 0.79), (y) => (y > 1 ? 0.5 : 1));
    // the shoulders are part of the torso, wide enough to take in the tops of the arms
    const torso = dim(loft([[1.548, 0.054, 0.052], [1.505, 0.14, 0.082], [1.455, 0.232, 0.104], [1.4, 0.262, 0.116], [1.31, 0.215, 0.128, 0.008],
      [1.14, 0.158, 0.104], [0.965, 0.192, 0.133]], 8), (y) => (y > 1.54 ? 0.55 : y < 0.98 ? 0.78 : 1));
    // full trouser legs: a heavy thigh, a calf swelling at the back and a hem over the shoe
    const thigh = seamless(loft([[0, 0.096, 0.108], [-0.19, 0.099, 0.108, 0.004], [-0.43, 0.077, 0.08]], 6, 0.028, -0.475), 6, 2);
    const shin = seamless(loft([[0, 0.077, 0.08], [-0.13, 0.082, 0.089, -0.012], [-0.31, 0.06, 0.065, -0.004], [-0.455, 0.063, 0.069]], 6, 0.045), 6, 0);
    const shoe = shoeGeometry();
    // arms hang from the shoulder and the elbow
    const upper = seamless(loft([[0, 0.076, 0.083], [-0.14, 0.067, 0.072], [-0.29, 0.059, 0.062]], 5, 0.042, -0.322), 5, 2);
    const nu = upper.attributes.normal; // the shoulder's catches the light as the torso does
    for (let i = 0; i < 5; i++) nu.setXYZ(i, nu.getX(i) * 0.82, 0.57, nu.getZ(i) * 0.82);
    const fore = seamless(loft([[0, 0.059, 0.062], [-0.09, 0.059, 0.06], [-0.27, 0.039, 0.042]], 5, 0.032), 5, 0, 2);
    const hand = seamless(loft([[-0.27, 0.039, 0.042], [-0.335, 0.025, 0.045]], 5, null, -0.395), 5, 0);
    const hair = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.58).rotateX(-0.5).scale(0.114, 0.118, 0.127).translate(0, 1.701, -0.007);
    const longHair = loft([[1.74, 0.116, 0.074, -0.046], [1.62, 0.128, 0.062, -0.064], [1.49, 0.112, 0.042, -0.078]], 6, null, 1.46);
    const curly = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateX(-0.48).scale(0.147, 0.14, 0.147).translate(0, 1.728, -0.018);
    const bun = new THREE.IcosahedronGeometry(0.056, 0).translate(0, 1.775, -0.11);
    const tail = loft([[1.75, 0.03, 0.028, -0.125], [1.68, 0.052, 0.042, -0.155], [1.53, 0.026, 0.022, -0.15]], 5, 1.775, 1.49);
    const cap = merge([
      new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.122, 0.105, 0.135).translate(0, 1.728, -0.006),
      new THREE.CircleGeometry(0.1, 5, 0, Math.PI).rotateX(Math.PI / 2).scale(0.95, 1, 1.05).translate(0, 1.736, 0.1),
    ]);
    const beard = loft([[1.622, 0.089, 0.1, 0.011], [1.588, 0.069, 0.082, 0.017]], 8, null, 1.558);
    const glasses = merge([
      ...[-0.038, 0.038].map((x) => new THREE.PlaneGeometry(0.05, 0.027).translate(x, 1.692, 0.119)),
      new THREE.PlaneGeometry(0.028, 0.006).translate(0, 1.7, 0.119),
      ...[-1, 1].map((x) => new THREE.PlaneGeometry(0.085, 0.008).rotateY(x * 1.4).translate(x * 0.092, 1.697, 0.077)),
    ]);
    const skirt = loft([[1.05, 0.17, 0.12], [0.93, 0.212, 0.155], [0.6, 0.252, 0.2]], 8); // skirts and, further off, coats
    const pack = loft([[1.4, 0.1, 0.045, -0.148], [1.3, 0.128, 0.072, -0.168], [1.11, 0.115, 0.064, -0.152]], 6, 1.43, 1.085);
    const helmet = merge([
      new THREE.SphereGeometry(0.132, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.95, 1.08).translate(0, 1.728, -0.006),
      new THREE.CylinderGeometry(0.143, 0.157, 0.016, 8, 1, true).scale(1, 1, 1.12).translate(0, 1.729, 0.004),
    ]);
    const bands = merge([
      loft([[1.21, 0.188, 0.118, 0.003], [1.17, 0.175, 0.112, 0.002]], 8),
      loft([[1.34, 0.238, 0.129, 0.006], [1.29, 0.216, 0.131, 0.007]], 8),
    ]);
    const apron = merge([
      new THREE.BoxGeometry(0.27, 0.5, 0.014).translate(0, 0.87, 0.132),
      new THREE.BoxGeometry(0.17, 0.27, 0.014).translate(0, 1.245, 0.137),
      loft([[1.06, 0.179, 0.122], [1.015, 0.188, 0.13]], 8), // the tie round the waist
    ]);
    const wood = new THREE.Color(0x9a6a3c), steel = new THREE.Color(0x8d939b);
    const shovel = merge([
      shade(new THREE.CylinderGeometry(0.018, 0.018, 1, 5).translate(0, 0.5, 0), wood.r, wood.g, wood.b),
      shade(new THREE.BoxGeometry(0.19, 0.24, 0.018).translate(0, 1.08, 0), steel.r, steel.g, steel.b),
    ]);
    const bag = merge([new THREE.BoxGeometry(0.13, 0.28, 0.3).translate(0, -0.5, 0), new THREE.TorusGeometry(0.08, 0.012, 4, 8, Math.PI).rotateY(Math.PI / 2).translate(0, -0.36, 0)]);
    const dog = merge([
      capsule(0.13, 0.34).rotateX(Math.PI / 2).translate(0, 0.38, 0),
      new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.55, 0.32),
      new THREE.BoxGeometry(0.08, 0.07, 0.14).translate(0, 0.52, 0.44),
      new THREE.ConeGeometry(0.045, 0.11, 5).translate(-0.07, 0.68, 0.3),
      new THREE.ConeGeometry(0.045, 0.11, 5).translate(0.07, 0.68, 0.3),
      new THREE.CylinderGeometry(0.02, 0.035, 0.24, 5).rotateX(-0.9).translate(0, 0.52, -0.34),
      ...[[-0.08, 0.18], [0.08, 0.18], [-0.08, -0.18], [0.08, -0.18]].map(([x, z]) => new THREE.CylinderGeometry(0.035, 0.03, 0.3, 5).translate(x, 0.15, z)),
    ]);
    const leash = new THREE.BoxGeometry(0.012, 1, 0.012).translate(0, 0.5, 0);

    const count = this.people.length + SPARE;
    const make = (geo, n, rough = 0.85, extra) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough, ...extra }), n);
      m.frustumCulled = false;
      m.setColorAt(0, TOPS[0]);
      group.add(m);
      return m;
    };
    const [blob, blobMaterial] = blobShadow();
    const shadows = new THREE.InstancedMesh(blob, blobMaterial, count);
    shadows.frustumCulled = false;
    shadows.setColorAt(0, WHITE);
    group.add(shadows);
    const some = (share) => Math.ceil(count * share);
    const tinted = { vertexColors: true }, both = { side: THREE.DoubleSide };
    this.parts = {
      shadows,
      hips: make(hips, count, 0.85, tinted), torso: make(torso, count, 0.85, tinted), head: make(headGeometry(), count, 0.7, tinted),
      hair: make(hair, count, 0.85, both), longHair: make(longHair, some(0.3)), curly: make(curly, some(0.3), 0.95, both),
      buns: make(bun, some(0.2)), tails: make(tail, some(0.3)), caps: make(cap, some(0.3), 0.8, both),
      beards: make(beard, some(0.25)), glasses: make(glasses, some(0.25), 0.3, both),
      thighs: make(thigh, count * 2), shins: make(shin, count * 2), shoes: make(shoe, count * 2, 0.55, tinted),
      arms: make(upper, count * 2), forearms: make(fore, count * 2), hands: make(hand, count * 2, 0.7),
      shirts: make(shirtFront(), some(0.6)), skirts: make(skirt, some(0.55), 0.85, both), packs: make(pack, some(0.3)),
      bags: make(bag, count, 0.6), dogs: make(dog, 100), leashes: make(leash, 100),
      hats: make(helmet, SPARE, 0.45, both),
      // riders wear a deep, glossy moped helmet, not a hard hat
      crash: make(new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateX(-0.22).scale(1, 1, 1.1).translate(0, 1.722, -0.008), 40, 0.18, both),
      bands: make(bands, 120, 0.3, { emissive: 0x55585c }), aprons: make(apron, 60), shovels: make(shovel, 40, 0.6, tinted),
      scooters: make(this.life.scooter, 40),
    };
    this.parts.scooters.material = this.life.material;
    this.parts.scooters.castShadow = true;
    this.parts.torso.castShadow = this.parts.thighs.castShadow = this.parts.shins.castShadow = this.parts.dogs.castShadow = true;

    // street furniture for the people who sit
    const std = (extra) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...extra });
    const legs = (w, d, h) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.BoxGeometry(0.05, h, 0.05).translate((x * w) / 2, h / 2, (z * d) / 2));
    const kinds = {
      chair: [merge([new THREE.BoxGeometry(0.46, 0.05, 0.44).translate(0, 0.46, -0.05), new THREE.BoxGeometry(0.46, 0.46, 0.05).translate(0, 0.72, -0.27), ...legs(0.4, 0.38, 0.45)]), std({ color: 0x3b3f46, metalness: 0.5 })],
      table: [merge([new THREE.CylinderGeometry(0.4, 0.4, 0.04, 14).translate(0, 0.72, 0), new THREE.CylinderGeometry(0.035, 0.035, 0.72, 6).translate(0, 0.36, 0), new THREE.CylinderGeometry(0.2, 0.22, 0.04, 10).translate(0, 0.02, 0), new THREE.CylinderGeometry(0.04, 0.035, 0.11, 8).translate(0.16, 0.8, 0.05)]), std({ color: 0xd9d4c8 })],
      umbrella: [merge([new THREE.ConeGeometry(1.25, 0.45, 10, 1, true).translate(0, 2.35, 0), new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6).translate(0, 1.5, 0)]), std({ side: THREE.DoubleSide })],
      bench: [merge([new THREE.BoxGeometry(1.8, 0.07, 0.48).translate(0, 0.46, -0.05), new THREE.BoxGeometry(1.8, 0.34, 0.06).translate(0, 0.78, -0.31), ...legs(1.66, 0.36, 0.44)]), std({ color: 0x7a5532 })],
    };
    this.tiles = Object.entries(this.furniture).map(([kind, list]) => new Tiled(group,
      list.map((f) => ({ x: f.x, z: f.z, matrix: matrix(f.x, 0, f.z, 1, 1, 1, f.yaw), color: f.color })),
      [{ geometry: kinds[kind][0], material: kinds[kind][1], to: 260 }]));
  }

  /** Where this person is right now and what their body is doing. */
  routine(P, dt, clock, pose) {
    const t = this.t + P.offset;
    this.still(pose);
    pose.y = 0; pose.lean = 0;
    pose.hip[0] = pose.hip[1] = 0; pose.knee[0] = pose.knee[1] = 0.04;
    pose.arm[0] = pose.arm[1] = 0; pose.elbow[0] = pose.elbow[1] = -0.15;
    pose.nod = 0;
    let moving = false, run = false;
    if (P.act === 'ride') return this.ride(P, dt, clock, pose);

    const scared = P.flee && P.flee.t > 0;
    if (P.half !== undefined) { // walking, shopping, dog walking, jogging
      // shoppers and dog walkers stop now and then, unless they are running for it
      const pause = !scared && (P.act === 'shop' ? t % 17 < 4.5 : P.act === 'dog' ? t % 23 < 4 : false);
      const per = P.half * 8, side = P.half * 2;
      if (!pause) P.s = (((P.s + P.dir * (scared ? 4.6 : P.speed) * dt) % per) + per) % per;
      const k = Math.floor(P.s / side), u = P.s - k * side - P.half;
      let x, z, dx, dz;
      if (k === 0) { x = u; z = -P.half; dx = 1; dz = 0; }
      else if (k === 1) { x = P.half; z = u; dx = 0; dz = 1; }
      else if (k === 2) { x = -u; z = P.half; dx = -1; dz = 0; }
      else { x = -P.half; z = -u; dx = 0; dz = -1; }
      pose.x = P.cx + x; pose.z = P.cz + z;
      pose.yaw = Math.atan2(dx * P.dir, dz * P.dir);
      if (pause && P.act === 'shop') pose.yaw = Math.atan2(-(dz !== 0 ? dz : 0), dx !== 0 ? dx : 0); // turn to the window
      if (pause) pose.nod = Math.sin(t * 1.3) * 0.12;
      moving = !pause; run = scared || P.act === 'jog';
      if (pause) this.stance(P, pose, t);
    } else if (P.act === 'cross') {
      // cross while that road's traffic is held at red, wait at the far kerb, then come back
      const shifted = clock + (P.axis === 'z' ? CYCLE / 2 : 0) - 11 - P.lag;
      const turn = Math.floor(shifted / CYCLE), into = shifted - turn * CYCLE;
      const progress = Math.min(1, into / (26 / P.speed));
      const way = (turn & 1 ? -1 : 1) * P.side;
      const across = way * (progress * 26 - 13);
      pose.x = P.axis === 'x' ? P.at : P.line + across;
      pose.z = P.axis === 'x' ? P.line + across : P.at;
      pose.yaw = P.axis === 'x' ? (way > 0 ? 0 : Math.PI) : (way > 0 ? Math.PI / 2 : -Math.PI / 2);
      moving = progress < 1;
      if (!moving) this.stance(P, pose, t);
    } else {
      pose.x = P.x; pose.z = P.z; pose.yaw = P.yaw;
      if (P.act === 'buy' || P.act === 'queue' || P.act === 'chat') this.stance(P, pose, t);
      if (P.act === 'sit') {
        pose.y = -0.415;
        pose.hip[0] = pose.hip[1] = -1.5;
        pose.knee[0] = pose.knee[1] = 1.45;
        pose.arm[0] = pose.arm[1] = -0.35;
        pose.elbow[0] = pose.elbow[1] = -0.95;
        // a sip of coffee now and then
        const sip = P.cafe ? Math.max(0, Math.sin(t * 0.55)) ** 8 : 0;
        pose.arm[1] -= sip * 0.55; pose.elbow[1] -= sip * 1.1;
        pose.nod = Math.sin(t * 0.7) * 0.1;
        pose.lean = P.cafe ? 0.06 : -0.08;
      } else if (P.act === 'vendor') { // hands busy over the cart, now and then holding something out
        const serve = Math.max(0, Math.sin(t * 0.5)) ** 4;
        pose.arm[0] = -0.5 + Math.sin(t * 2.6) * 0.15; pose.elbow[0] = -1.1 + Math.sin(t * 3.4) * 0.3;
        pose.arm[1] = -0.5 - serve * 0.6; pose.elbow[1] = -1.1 + serve * 0.7;
        pose.lean = 0.12; pose.nod = Math.sin(t * 0.8) * 0.12;
        pose.shift = Math.sin(t * 0.23) * 0.045; pose.roll = pose.shift * 1.5; pose.sway = -pose.shift; // from one foot to the other
      } else if (P.act === 'buy') { // waits, nods, reaches for the change
        const reach = Math.max(0, Math.sin(t * 0.6)) ** 6;
        if (reach > 0.02) { pose.arm[1] += (-1.1 - pose.arm[1]) * reach; pose.elbow[1] += (-0.7 - pose.elbow[1]) * reach; pose.cross[1] *= 1 - reach; }
        pose.nod = Math.max(0, Math.sin(t * 1.9)) * 0.1;
      } else if (P.act === 'queue') { // shifts from foot to foot, looks up the road now and then
        if (Math.sin(t * 0.21) > 0.55) pose.turn = 0.8;
        else pose.yaw += Math.max(0, Math.sin(t * 0.5)) * 0.2;
        pose.yaw += (P.look || this.look(P)).face * 0.5; // nobody in a line faces quite the same way
        // nothing is held out in front, where it would poke whoever is ahead
        for (let j = 0; j < 2; j++) {
          if (pose.arm[j] < -0.15 && pose.cross[j] < 1) { pose.arm[j] = -0.1; pose.elbow[j] = -2.2; pose.cross[j] = 0.65; }
        }
      } else if (P.act === 'dig') { // bent to the work, one foot forward; hold() puts the hands on the shovel
        const stroke = Math.sin(t * 2.6);
        pose.lean = 0.55 + stroke * 0.12; pose.twist = -0.12; pose.y = -0.06;
        pose.hip[0] = -0.5; pose.knee[0] = 0.6; pose.hip[1] = 0.2; pose.knee[1] = 0.3;
        pose.splay[0] = pose.splay[1] = 0.06; pose.nod = 0.2;
      } else if (P.act === 'drill') { // weight over the tool, knees giving; hold() puts the hands on its grips
        const shake = Math.sin(t * 34) * (Math.sin(t * 0.45) > -0.3 ? 1 : 0);
        pose.lean = 0.24 + shake * 0.012; pose.y = -0.03 + shake * 0.012;
        pose.hip[0] = -0.36; pose.knee[0] = 0.45; pose.hip[1] = 0.12; pose.knee[1] = 0.2; pose.splay[0] = pose.splay[1] = 0.1;
        pose.nod = 0.32;
      } else { // chat: take turns speaking with the hands, the others nod
        const speaking = Math.floor(t * 0.28) % P.group === P.turnTaking;
        if (speaking) {
          pose.cross[0] = pose.cross[1] = 0;
          pose.out[0] = pose.out[1] = 0.12;
          pose.arm[1] = -0.35 + Math.sin(t * 3.1) * 0.22; pose.elbow[1] = -1.25 + Math.sin(t * 4.3) * 0.35;
          pose.arm[0] = -0.1 + Math.sin(t * 2.2) * 0.1; pose.elbow[0] = -0.5;
        } else pose.nod = Math.max(0, Math.sin(t * 2.4)) * 0.14;
        pose.lean = Math.sin(t * 0.9) * 0.03;
      }
    }

    if (moving) this.gait(P, pose, scared && P.half !== undefined ? 4.6 : P.speed, run);
  }

  /** Clears the finer parts of a pose. */
  still(pose) {
    for (let j = 0; j < 2; j++) { pose.out[j] = 0.1; pose.cross[j] = 0; pose.splay[j] = 0.015; }
    pose.turn = pose.twist = pose.sway = pose.tilt = pose.shift = pose.roll = 0;
    pose.toe = 0.08; // feet turned out a little
    pose.flat = 1;   // and how level with the ground they stay
  }

  /** How somebody stands when going nowhere: each has a habit of their own. */
  stance(P, pose, t) {
    const L = P.look || this.look(P), side = L.style & 1, other = 1 - side, over = other ? 1 : -1;
    // weight on one leg: hips across and tipped up over it, shoulders tipped the other way
    pose.shift = over * 0.05 + Math.sin(t * 0.37) * 0.012;
    pose.roll = over * 0.08;
    pose.sway = -over * 0.055 + Math.sin(t * 0.37) * 0.015;
    pose.splay[0] = pose.splay[1] = 0.02 + (L.style % 3) * 0.02;
    pose.splay[side] += 0.08;
    pose.knee[side] = 0.4; pose.hip[side] = -0.23; // the other leg idle, its foot turned out
    pose.toe = 0.1 + Math.abs(L.face) * 0.35;
    pose.twist = L.face * 0.22; // chest not quite square to the hips, the head partly back again
    pose.turn = Math.sin(t * 0.23) * Math.sin(t * 0.11) * 0.9 + L.face * 0.25;
    pose.tilt = L.face * 0.18 + Math.sin(t * 0.31) * 0.04;
    pose.lean = (L.style - 3) * 0.012 + Math.sin(t * 1.6) * 0.006; // breathing
    if (L.style === 0) { // arms folded
      for (let j = 0; j < 2; j++) { pose.arm[j] = -0.2; pose.elbow[j] = -1.5 - j * 0.22; pose.cross[j] = 1.45; pose.out[j] = 0.14; }
    } else if (L.style === 1) { // hand on hip
      pose.arm[side] = 0.25; pose.out[side] = 0.55; pose.elbow[side] = -0.95; pose.cross[side] = 1.35;
      pose.arm[other] = -0.05; pose.elbow[other] = -0.2;
    } else if (L.style === 2) { // looking at a phone
      pose.arm[1] = -0.45; pose.elbow[1] = -1.55; pose.cross[1] = 0.35; pose.nod = 0.3; pose.turn = 0;
    } else if (L.style === 3 && !L.skirt) { // hands clasped behind
      for (let j = 0; j < 2; j++) { pose.arm[j] = 0.55; pose.elbow[j] = -0.2; pose.out[j] = 0.12; pose.cross[j] = 0.9; }
    } else if (L.style === 5) { // on a call
      pose.arm[side] = -0.75; pose.elbow[side] = -2.7; pose.cross[side] = 0.45; pose.out[side] = 0.2;
      pose.turn *= 0.3;
    } else if (L.style === 6 && !L.skirt) { // hands in pockets
      for (let j = 0; j < 2; j++) { pose.arm[j] = 0.08; pose.elbow[j] = -0.35; pose.cross[j] = 0.35; pose.out[j] = 0.07; }
    } else { // loose, one arm swung a little forward and more bent than the other
      pose.arm[0] = 0.12 + L.face * 0.15; pose.arm[1] = -0.24; pose.elbow[0] = -0.3; pose.elbow[1] = -0.68;
      pose.out[0] = 0.17; pose.out[1] = 0.11; pose.cross[1] = 0.16;
    }
    if (P.bag) { pose.arm[0] = 0.04; pose.elbow[0] = -0.12; pose.cross[0] = 0; pose.out[0] = 0.15; }
  }

  /** Build, head, hair, clothes and habits, fixed for life and taken from the person's own numbers. */
  look(P) {
    const h = (k) => { const x = Math.sin(P.phase * 127.1 + P.offset * 311.7 + k * 74.7) * 43758.5453; return x - Math.floor(x); };
    const v = P.variant;
    const of = (list, step, k) => list[v === undefined ? Math.floor(h(k) * list.length) : (v * step) % list.length];
    const trousers = P.pants.getHSL(_hsl, THREE.SRGBColorSpace).l;
    const fits = SHOES.filter((c) => Math.abs(c.getHSL(_hsl, THREE.SRGBColorSpace).l - trousers) > 0.06);
    const [wide, chest, hip] = of(BODIES, 2, 3);
    const hairdo = P.cap ? 'cap' : of(HAIRDOS, 5, 5);
    const flowing = hairdo === 'long' || hairdo === 'tail' || hairdo === 'bun';
    const plain = !P.hat && !P.vest && !P.apron; // in their own clothes, not dressed for a job
    const skirt = plain && flowing && P.act !== 'jog' && h(14) < 0.55;
    const coat = plain && !skirt && P.act !== 'jog' && h(20) < 0.45;
    return (P.look = {
      top: P.vest ? P.top : mute(P.top), apron: P.apron && mute(P.apron), bag: P.bag && mute(P.bag),
      hat: P.hat, // hard hats and crash helmets stay bright, so that neither passes for hair
      shoes: P.vest ? SHOES[1] : mute(fits[Math.floor(h(1) * fits.length)]),
      style: of(STYLES, 3, 2), wide, chest, hip, hairdo,
      tall: v === undefined ? 0.95 + h(4) * 0.1 : of(HEIGHTS, 3, 4) / P.scale,
      head: of(HEADS, 3, 8), volume: 0.96 + h(16) * 0.14,
      face: (h(17) - 0.5) * 1.1, swing: 0.75 + h(7) * 0.55,
      beard: !flowing && h(9) < 0.25, glasses: h(10) < 0.18, pack: plain && h(11) < 0.2 && P.act !== 'jog',
      shirt: plain && P.act !== 'jog' && (coat || h(12) < 0.4) ? mute(SHIRTS[Math.floor(h(18) * SHIRTS.length)]) : null, // a coat hangs open over one
      cap: P.cap ? mute(P.cap) : CAPS[Math.floor(h(19) * CAPS.length)],
      skirt, coat, bare: h(15) < 0.5,
      short: !coat && h(6) < 0.3,
    });
  }

  /** A delivery rider: astride the scooter, stopping at red lights. */
  ride(P, dt, clock, pose) {
    P.hurry = Math.max(0, (P.hurry || 0) - dt);
    const room = P.hurry ? Infinity : Math.max(0, this.o.signal(P, clock));
    P.s += P.dir * Math.min(P.speed * (P.hurry ? 1.8 : 1) * dt, room);
    const x = P.axis === 'x' ? P.s : P.line, z = P.axis === 'x' ? P.line : P.s;
    P.x = x; P.z = z;
    pose.x = x; pose.z = z;
    pose.yaw = P.axis === 'z' ? (P.dir > 0 ? 0 : Math.PI) : (P.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    P.floor = this.o.deck(x, z);
    pose.y = P.floor / P.scale - 0.105; // thick enough now to sit a touch higher
    pose.hip[0] = pose.hip[1] = -1.3;
    pose.knee[0] = pose.knee[1] = 1.25;
    pose.arm[0] = pose.arm[1] = -0.75;
    pose.elbow[0] = pose.elbow[1] = -0.9;
    pose.splay[0] = pose.splay[1] = 0.1;
    pose.out[0] = pose.out[1] = 0.04; // broader shoulders, the same handlebars
    pose.lean = 0.12;
    pose.nod = -0.08;
  }

  /**
   * Puts the hands of whoever is working or riding on what they hold. Only for those in view.
   * Where the shovel lies is left in this.haft and this.blade, in the figure's own space.
   */
  hold(P, pose, L, tall, wide) {
    if (!HANDY.has(P.act)) return;
    // a point so far across, up and ahead in metres from the feet, as the unscaled figure sees it
    const at = (j, x, y, z, out) => reach(pose, j, L.chest, x / wide, (y - pose.y * P.scale) / tall, z / wide, out);
    if (P.act === 'ride') for (let j = 0; j < 2; j++) at(j, j ? 0.27 : -0.27, P.floor + 1.05, 0.49, 0.22); // handlebar grips
    else if (P.act === 'drill') for (let j = 0; j < 2; j++) at(j, j ? 0.235 : -0.235, 1.0, 0.48, 0.3); // the jackhammer's
    else if (P.act === 'vendor') { // over the near edge of the counter, one hand stirring, one now and then lifted
      const t = this.t + P.offset, serve = Math.max(0, Math.sin(t * 0.5)) ** 4;
      at(0, -0.2 + Math.sin(t * 2.6) * 0.05, 1.11, 0.45 + Math.cos(t * 2.6) * 0.04, 0.3);
      at(1, 0.2, 1.1 + serve * 0.18, 0.4 + serve * 0.08, 0.3);
    } else if (P.act === 'dig') { // one hand on the end of the shaft, the other a third of the way down
      const stroke = Math.sin((this.t + P.offset) * 2.6);
      const haft = (this.haft ??= new THREE.Vector3()).set(-0.14, 1.1 - 0.06 * stroke, 0.12 + 0.08 * stroke);
      const blade = (this.blade ??= new THREE.Vector3()).set(0.24, 0.12 + Math.max(0, -stroke) * 0.12, 0.95 + 0.1 * stroke);
      reach(pose, 0, L.chest, haft.x, haft.y, haft.z, 0.35);
      reach(pose, 1, L.chest, haft.x + (blade.x - haft.x) * 0.3, haft.y + (blade.y - haft.y) * 0.3, haft.z + (blade.z - haft.z) * 0.3, 0.22);
    }
  }

  /** Legs and arms of someone on the move. */
  gait(P, pose, speed, run) {
    // one full stride cycle per ~1.5 m walking, ~2.6 m running, so feet do not skate
    const ph = P.phase + this.t * speed * (run ? 2.4 : 4.1);
    pose.y = Math.abs(Math.cos(ph)) * (run ? 0.09 : 0.03);
    const L = P.look || this.look(P);
    pose.lean = run ? 0.18 : 0.02 + L.style * 0.012;
    pose.twist = Math.sin(ph) * (run ? 0.14 : 0.08) * L.swing;
    pose.flat = 0.65;
    for (let j = 0; j < 2; j++) {
      const g = ph + j * Math.PI;
      pose.hip[j] = -Math.sin(g) * (run ? 0.7 : 0.42);
      pose.knee[j] = 0.05 + Math.max(0, Math.cos(g + 0.25)) ** 2 * (run ? 1.6 : 1.05) + Math.max(0, Math.cos(g - 2.1)) ** 4 * 0.16;
      pose.arm[j] = Math.sin(g) * (run ? 0.75 : 0.3 * L.swing);
      pose.elbow[j] = run ? -1.45 : -0.18 - Math.max(0, -pose.arm[j]) * 1.1;
    }
    if (run) return;
    if (L.style === 2) { pose.arm[1] = -0.45; pose.elbow[1] = -1.55; pose.cross[1] = 0.35; pose.nod = 0.28; }
    else if (L.style === 6 && !L.skirt && !P.bag && !P.coat) {
      for (let j = 0; j < 2; j++) { pose.arm[j] = 0.08; pose.elbow[j] = -0.35; pose.cross[j] = 0.35; pose.out[j] = 0.07; }
    }
  }

  /** Someone who was not on a set path runs from the trouble, then makes their way back. */
  run(P, dt, pose) {
    const f = P.flee;
    f.t -= dt;
    if (P.half !== undefined) { if (f.t <= 0) P.flee = null; return; }
    if (f.t > 0) {
      const x = f.x + f.dx * 4.2 * dt, z = f.z + f.dz * 4.2 * dt;
      if (!this.o.blocked?.(pose.x + x, pose.z + z)) { f.x = x; f.z = z; }
    } else {
      const d = Math.hypot(f.x, f.z);
      if (d < 0.1) { P.flee = null; return; }
      const k = Math.max(0, 1 - (1.4 * dt) / d);
      f.x *= k; f.z *= k;
    }
    pose.x += f.x; pose.z += f.z;
    this.still(pose);
    pose.yaw = f.t > 0 ? Math.atan2(f.dx, f.dz) : Math.atan2(-f.x, -f.z);
    pose.nod = 0;
    this.gait(P, pose, f.t > 0 ? 4.2 : 1.4, f.t > 0);
  }

  /** Falls backwards, lies still, and after a while the street goes on without them lying there. */
  lie(P, dt, pose) {
    const d = P.down;
    d.t += dt;
    const k = Math.min(1, d.t / 0.55), e = k * k;
    this.still(pose);
    pose.out[0] = 0.1 + 0.5 * e; pose.splay[1] = 0.2 * e; pose.turn = 0.6 * e;
    pose.x = d.x; pose.z = d.z; pose.yaw = d.yaw;
    pose.y = d.floor + (d.y - d.floor) * (1 - e); pose.tip = 1.52 * e; pose.lean = 0; pose.nod = -0.25 * e;
    pose.hip[0] = -0.3 * e; pose.hip[1] = 0.05; pose.knee[0] = 0.6 * e; pose.knee[1] = 0.12;
    pose.arm[0] = -2.5 * e; pose.arm[1] = -0.5 * e; pose.elbow[0] = -0.4; pose.elbow[1] = -0.7 * e;
    if (d.t > 45) P.down = null;
  }

  /** The first person the segment a to b passes through: { who, point }, or null. */
  strike(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = dx * dx + dz * dz;
    const reach = Math.sqrt(flat) / 2 + 1, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, R = 0.42;
    let best = null, bestT = 2, bestY = 0;
    for (const P of this.drawn) {
      if (P.down || Math.abs(P.atX - mx) > reach || Math.abs(P.atZ - mz) > reach) continue;
      const t = flat > 1e-6 ? Math.min(1, Math.max(0, ((P.atX - a.x) * dx + (P.atZ - a.z) * dz) / flat)) : 0;
      const off = Math.hypot(a.x + dx * t - P.atX, a.z + dz * t - P.atZ);
      if (off > R) continue;
      // the stretch of the line that is inside this person's footprint, and the heights it covers
      const half = flat > 1e-6 ? Math.sqrt((R * R - off * off) / flat) : 1;
      const t0 = Math.max(0, t - half), t1 = Math.min(1, t + half);
      const low = Math.max(0, P.atY), high = P.atY + 1.85 * P.scale * (P.look?.tall || 1);
      const y0 = a.y + dy * t0, y1 = a.y + dy * t1;
      if (Math.max(y0, y1) < low || Math.min(y0, y1) > high || t0 >= bestT) continue;
      best = P; bestT = t0;
      bestY = Math.min(high - 0.15, Math.max(low + 0.2, a.y + dy * t));
    }
    if (!best) return null;
    return { who: best, point: new THREE.Vector3(best.atX, bestY, best.atZ) };
  }

  /** Stops someone to take a picture of whoever is standing at `at`. */
  greet(P, at, seconds) {
    P.meet = { t: seconds, x: P.atX, z: P.atZ, yaw: Math.atan2(at.x - P.atX, at.z - P.atZ) };
    P.flee = null;
    this.figures.redress(P);
  }

  /** Standing still, facing them, with the phone held up in both hands. */
  photographing(P, dt, pose) {
    const M = P.meet;
    this.still(pose);
    pose.x = M.x; pose.z = M.z; pose.yaw = M.yaw; pose.y = 0;
    pose.hip[0] = pose.hip[1] = 0; pose.knee[0] = pose.knee[1] = 0.04;
    this.stance(P, pose, this.t + P.offset);
    pose.arm[0] = -1.05; pose.elbow[0] = -1.45; pose.cross[0] = 0.75; pose.out[0] = 0.1;
    pose.arm[1] = -1.3; pose.elbow[1] = -1.35; pose.cross[1] = 0.5; pose.out[1] = 0.1;
    pose.turn = pose.tilt = pose.lean = pose.twist = 0; pose.nod = 0.04;
    if ((M.t -= dt) <= 0) { P.meet = null; this.figures.redress(P); }
  }

  /** Knocks someone down, facing away from where it came from, and scatters those around. */
  fell(P, from) {
    if (P.down) return false;
    P.down = { t: 0, x: P.atX, y: Math.max(0, P.atY), floor: (P.floor || 0) / P.scale, z: P.atZ, yaw: Math.atan2(from.x - P.atX, from.z - P.atZ) };
    P.flee = P.meet = null;
    this.panic(P.down, 40);
    return true;
  }

  /** Everyone within `radius` of a blast goes down. */
  blast(at, radius) {
    if (at.y > radius) return [];
    const hit = this.drawn.filter((P) => !P.down && Math.hypot(P.atX - at.x, P.atZ - at.z) < radius);
    for (const P of hit) this.fell(P, at);
    this.panic(at, 55);
    return hit.map((P) => ({ who: P, point: new THREE.Vector3(P.atX, Math.max(0, P.atY) + 1.1, P.atZ) }));
  }

  panic(at, radius) {
    for (const P of this.drawn) {
      if (P.down) continue;
      if (P.act === 'ride') { if (Math.hypot(P.atX - at.x, P.atZ - at.z) < radius) P.hurry = 6; continue; }
      const dx = P.atX - at.x, dz = P.atZ - at.z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius || Math.hypot(dx, dz) > radius) continue;
      const across = Math.abs(dx) > Math.abs(dz);
      P.meet = null;
      P.flee = { t: 5 + Math.random() * 4, x: P.flee?.x || 0, z: P.flee?.z || 0, dx: across ? Math.sign(dx) : 0, dz: across ? 0 : Math.sign(dz) || 1 };
      if (P.half !== undefined) { // go round the block whichever way leads away
        const k = Math.floor(P.s / (P.half * 2)) % 4;
        const [tx, tz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
        P.dir = tx * dx + tz * dz >= 0 ? 1 : -1;
      }
    }
  }

  update(dt, focus, clock) {
    this.t += dt;
    const M = this.parts, figures = this.figures, frame = ++this.frame;
    const low = !focus || (focus.y || 0) < HEIGHT;
    // who the camera can see: the rest go on living, but are not posed or drawn
    const view = this.camera;
    if (view) _frustum.setFromProjectionMatrix(_clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    const seen = view ? (x, y, z) => {
      _ball.center.set(x, y + 1, z);
      _ball.radius = 4 + 0.15 * _ball.center.distanceTo(view.position); // room for a shadow and a turn of the head
      return _frustum.intersectsSphere(_ball);
    } : null;
    // who gets the full figure is settled from where everyone was a moment ago
    const shown = !low ? [] : seen ? this.drawn.filter((P) => seen(P.atX, P.atY, P.atZ)) : this.drawn;
    if (focus) figures.choose(shown, focus, frame, (P) => P.look || this.look(P));
    figures.bodies.begin();
    this.drawn.length = 0;
    if (focus) for (const t of this.tiles) t.update(focus);
    this.life.update(focus);
    this.life.setVisible(low);
    for (const mesh of Object.values(M)) mesh.count = 0;
    this.near.length = 0;
    const pose = this.pose ??= { hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [0, 0], out: [0, 0], cross: [0, 0], splay: [0, 0] };

    for (const list of low ? [this.people, this.life.people] : []) for (const P of list) {
      // judged from the block they belong to, so someone out of range costs nothing
      const ax = P.cx ?? P.x ?? (P.axis === 'x' ? P.at : P.line), az = P.cz ?? P.z ?? (P.axis === 'x' ? P.line : P.at);
      if (focus && (ax - focus.x) ** 2 + (az - focus.z) ** 2 > RANGE * RANGE) continue;
      if (P.down) this.lie(P, dt, pose);
      else {
        this.routine(P, P.meet ? 0 : dt, clock, pose); // whoever has stopped for a picture stays put
        if (P.meet) this.photographing(P, dt, pose);
        else if (P.flee) this.run(P, dt, pose);
      }
      const fallen = !!P.down;
      P.atX = pose.x; P.atY = pose.y * P.scale; P.atZ = pose.z;
      this.drawn.push(P);
      if (!fallen && focus && Math.abs(pose.x - focus.x) < 6 && Math.abs(pose.z - focus.z) < 6) {
        this.near.push({ x: pose.x, z: pose.z, r: 0.28, y0: pose.y, y1: pose.y + 1.75, who: P });
      }
      if (seen && P.hd !== frame && !seen(pose.x, P.atY, pose.z)) continue;

      const L = P.look || this.look(P);
      _q.setFromAxisAngle(UP, pose.yaw);
      // the ground shadow; a rider's lies under the scooter, someone knocked over casts a long one
      const back = fallen ? Math.sin(pose.tip) * 0.8 : 0, riding = P.act === 'ride';
      _p.set(pose.x - Math.sin(pose.yaw) * back, (P.floor || 0) + 0.045, pose.z - Math.cos(pose.yaw) * back);
      put(M.shadows, _n.compose(_p, _q, _s.set(L.wide, 1, (riding ? 2.4 : 0.92) + back * 1.6)), WHITE);
      if (fallen) _q.multiply(_tip.setFromAxisAngle(RIGHT, -pose.tip));
      const tall = P.scale * (riding ? 1 : L.tall), wide = P.scale * L.wide;
      _m.compose(_p.set(pose.x, pose.y * P.scale + (fallen ? pose.tip * 0.1 : 0), pose.z), _q, _s.set(wide, tall, wide));
      const working = !fallen && !P.flee && !P.meet;
      if (working) this.hold(P, pose, L, tall, wide);

      const skirted = L.skirt && !riding && P.act !== 'sit', coated = L.coat && !riding && P.act !== 'sit';
      // close by, only the bones are noted here; further off, the pieces are placed
      const i = P.hd === frame ? P.slot : -1, full = i >= 0;
      if (full) figures.posed[i] = frame;
      const body = full && figures.full[i];
      if (body) figures.bodies.pose(i, P, pose, _m, dt, this.camera);
      // the hips go across and tip when somebody rests their weight on one leg
      _hips.makeRotationZ(pose.roll).setPosition(pose.shift + 0.93 * Math.sin(pose.roll), 0.93 * (1 - Math.cos(pose.roll)), 0).premultiply(_m);
      _n.copy(_hips).scale(_s.set(L.hip, 1, 1));
      const skirtColour = L.bare ? L.top : P.pants;
      if (full) figures.bone(i, 0, _n);
      else {
        put(M.hips, _n, skirted ? skirtColour : P.pants);
        if (skirted) put(M.skirts, _n, skirtColour);
        else if (coated) put(M.skirts, _n, L.top);
      }
      // the upper body leans, twists and settles from the hips
      _body.makeRotationFromEuler(_e.set(pose.lean, pose.twist, pose.sway));
      _a.set(0, 0.99, 0).applyMatrix4(_body);
      _body.setPosition(pose.shift - _a.x, 0.99 - _a.y, -_a.z).premultiply(_m);
      _n.copy(_body).scale(_s.set(L.chest, 1, 1));
      if (full) figures.bone(i, 1, _n);
      else {
        put(M.torso, _n, L.top);
        if (P.vest) put(M.bands, _n, WHITE);
        if (P.apron) put(M.aprons, _n, L.apron);
        if (L.shirt) put(M.shirts, _n, L.shirt);
        if (L.pack && !riding && P.act !== 'sit') put(M.packs, _n, L.cap);
      }

      // the head turns on the neck, each one its own shape
      _k.makeRotationFromEuler(_e.set(pose.nod, pose.turn, pose.tilt)).scale(_s.set(L.head[0], L.head[1], L.head[0]));
      _a.set(0, 1.52, 0).applyMatrix4(_k);
      _k.setPosition(-_a.x, 1.52 - _a.y, -_a.z).premultiply(_body);
      const hairdo = L.hairdo;
      if (full) figures.bone(i, 2, _k);
      else {
        put(M.head, _k, P.skin);
        if (L.beard) put(M.beards, _k, P.hair);
        if (L.glasses) put(M.glasses, _k, PANTS[1]);
        if (P.hat) put(P.act === 'ride' ? M.crash : M.hats, _k, L.hat);
        else if (hairdo === 'cap') put(M.caps, _k, L.cap);
        else if (hairdo === 'curly') put(M.curly, _k, P.hair);
        if (hairdo === 'long') put(M.longHair, _k, P.hair);
        else if (hairdo === 'tail') put(M.tails, _k, P.hair);
        else if (hairdo === 'bun' && !P.hat) put(M.buns, _k, P.hair);
        if (hairdo !== 'bald' && (hairdo !== 'curly' || P.hat)) {
          // fuller on some than on others, measured from the crown
          _n.makeScale(1, P.hat || hairdo === 'cap' ? 1 : L.volume, 1).setPosition(0, P.hat || hairdo === 'cap' ? 0 : 1.7 * (1 - L.volume), 0).premultiply(_k);
          put(M.hair, _n, P.hair);
        }
      }

      if (riding) {
        // stays under the rider, or lies on its side where they came off
        _q.setFromAxisAngle(UP, pose.yaw);
        if (fallen) _q.multiply(_roll.setFromAxisAngle(FORWARD, 1.35));
        _n.compose(_p.set(pose.x + (fallen ? 0.7 : 0), (P.floor || 0) + (fallen ? 0.22 : 0), pose.z), _q, _s.setScalar(1));
        if (!P.down?.bare) put(M.scooters, _n, WHITE); // blown up under them: nothing left to draw
        _q.setFromAxisAngle(UP, pose.yaw);
        if (fallen) _q.multiply(_tip.setFromAxisAngle(RIGHT, -pose.tip));
      }

      const leg = skirted && L.bare ? P.skin : P.pants;
      for (let j = 0; j < 2; j++) {
        const s = j ? 1 : -1, splay = s * pose.splay[j] - pose.shift / 0.9; // the feet stay put as the hips move
        _n.makeRotationFromEuler(_e.set(pose.hip[j], 0, splay - pose.roll)).setPosition(s * HIP * L.hip, 0.93, 0).premultiply(_hips);
        _limb.makeRotationFromEuler(_e.set(pose.knee[j], 0, 0)).setPosition(0, -0.43, 0).premultiply(_n);
        if (full) {
          figures.bone(i, 3 + j * 3, _n);
          figures.bone(i, 4 + j * 3, _limb);
          // the ankle gives, so that the sole stays near level however the leg is bent
          _foot.makeRotationFromEuler(_e.set(-(pose.hip[j] + pose.knee[j]) * pose.flat, s * pose.toe, -splay)).setPosition(0, -0.45, 0).premultiply(_limb);
          figures.bone(i, 5 + j * 3, _foot);
        } else {
          put(M.thighs, _n, leg);
          put(M.shins, _limb, leg);
          put(M.shoes, _limb, L.shoes);
        }
        _n.makeRotationFromEuler(_e.set(pose.arm[j], 0, s * pose.out[j])).setPosition(s * SHOULDER * L.chest, 1.395, 0).premultiply(_body);
        _fore.makeRotationFromEuler(_e.set(pose.elbow[j], 0, -s * pose.cross[j])).setPosition(0, -0.29, 0).premultiply(_n);
        if (full) {
          figures.bone(i, 9 + j * 2, _n);
          figures.bone(i, 10 + j * 2, _fore);
        } else {
          put(M.arms, _n, L.top);
          put(M.forearms, _fore, L.short && !P.hat && !riding ? P.skin : L.top);
          put(M.hands, _fore, P.skin);
        }
        if (P.act === 'dig' && working && j === 1) {
          // the shaft runs through both hands to the blade in the hole, a little past the upper one
          _a.copy(this.haft).applyMatrix4(_m);
          _b.copy(this.blade).applyMatrix4(_m).sub(_a);
          const length = _b.length();
          _a.addScaledVector(_b.divideScalar(length), -0.07);
          put(M.shovels, _n.compose(_a, _q.setFromUnitVectors(UP, _b), _s.set(1, (length + 0.07) / 1.08, 1)), WHITE);
          _q.setFromAxisAngle(UP, pose.yaw);
        }
        if (P.bag && !fallen && (j === 0 || P.twoBags)) {
          // hangs straight down from the hand, whatever the arm is doing
          if (body) figures.bodies.grip(i, j, _a); else _a.set(0, -0.33, 0).applyMatrix4(_fore);
          put(M.bags, _n.compose(_a.addScaledVector(UP, 0.3 * P.scale), _q, _s.setScalar(P.scale)), L.bag);
        }
        if (P.coat && !fallen && j === 1 && M.dogs.count < M.dogs.instanceMatrix.count) {
          if (body) figures.bodies.grip(i, j, _a); else _a.set(0, -0.33, 0).applyMatrix4(_fore); // the hand holding the lead
          const sniff = Math.sin(this.t * 1.7 + P.phase) * 0.18;
          _b.set(0.45 + sniff, 0, 1.15).applyQuaternion(_q).add(_p.set(pose.x, 0, pose.z));
          put(M.dogs, _n.compose(_b, _q, _s.setScalar(1)), P.coat);
          _b.y = 0.5;
          const length = _b.sub(_a).length();
          put(M.leashes, _n.compose(_a, _q.setFromUnitVectors(UP, _b.divideScalar(length)), _s.set(1, length, 1)), PANTS[1]);
          _q.setFromAxisAngle(UP, pose.yaw);
        }
      }
    }

    figures.flush(frame);
    for (const mesh of Object.values(M)) uploadUsed(mesh);
  }
}
