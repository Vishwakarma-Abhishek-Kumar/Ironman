import * as THREE from 'three';
import { LEAN, within } from './lean.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, uploadUsed } from '../core/util.js';
import { Tiled } from './tiles.js';
import { matrix } from './districts.js';
import { Bodies, tone } from './crowdBodies.js';
import { BROLLIES, COATS, Shelters, rainShapes, wearOf } from './rainwear.js';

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
/** Everyday clothes: the palette's colour, a little faded and darker. High-visibility gear and saris skip this. */
function mute(c) {
  let m = washed.get(c);
  if (!m) {
    c.getHSL(_hsl, THREE.SRGBColorSpace);
    washed.set(c, m = new THREE.Color().setHSL(_hsl.h, _hsl.s * 0.8, _hsl.l * (_hsl.l > 0.6 ? 0.9 : 0.95), THREE.SRGBColorSpace));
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

/** A cloth shopping bag, hung from the hand: full at the foot, drawn in to a darker hem, creased down its sides. */
function toteGeometry() {
  const rings = [[-0.352, 0.026, 0.138], [-0.392, 0.04, 0.142], [-0.52, 0.066, 0.15], [-0.615, 0.062, 0.143], [-0.645, 0.04, 0.12]], n = 10, pos = [], index = [], tones = [];
  const square = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
  rings.forEach(([y, rx, rz], r) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, sag = r && r < 4 ? (k % 2 ? 0.008 : -0.006) : 0; // the folds
      pos.push(square(Math.sin(a)) * (rx + sag), y - (r > 1 ? sag : 0), square(Math.cos(a)) * (rz + sag * 0.5));
    }
  });
  pos.push(0, -0.375, 0, 0, -0.65, 0);
  const top = n * rings.length, face = (a, b, c, tone) => { index.push(a, b, c); tones.push(...[a, b, c].map((i) => tone * (i < top && i % 2 ? 1 : 0.8))); };
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    rings.slice(1).forEach((_, r) => { const o = r * n, tone = [0.5, 1, 0.92, 0.7][r]; face(o + k, o + n + k, o + n + j, tone); face(o + k, o + n + j, o + j, tone); });
    face(top, k, j, 0.25); face(top + 1, top - n + j, top - n + k, 0.5);
  }
  const g = new THREE.BufferGeometry().setIndex(index), handle = dim(new THREE.TorusGeometry(0.08, 0.009, 3, 6, Math.PI).rotateY(Math.PI / 2).translate(0, -0.36, 0), () => 0.5);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  handle.deleteAttribute('uv');
  const cloth = g.toNonIndexed();
  cloth.setAttribute('color', new THREE.Float32BufferAttribute(tones.flatMap((t) => [t, t, t]), 3));
  return merge([cloth, handle]);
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

/** How far out the far figure's torso reaches at x, y, in front or behind: [height, half width, depth, middle]. */
const FAR_TORSO = [[1.548, 0.054, 0.052, 0], [1.505, 0.14, 0.082, 0], [1.455, 0.232, 0.104, 0], [1.4, 0.262, 0.116, 0], [1.31, 0.215, 0.128, 0.008], [1.14, 0.158, 0.104, 0], [0.965, 0.192, 0.133, 0]];
const farTorso = (x, y, side) => {
  const [rx, rz, z] = lookup(FAR_TORSO, y), u = Math.min(1, Math.abs(x) / rx);
  return z + side * rz * Math.min(1 - 0.414 * u, 2.414 * (1 - u)); // eight flat sides
};

/** Strips of cloth laid on the far figure. Each row goes from [x, y] to [x, y], on the chest (1), the back (-1) or at a given z. */
function farCloth(...strips) {
  const pos = [], tone = [], index = [];
  for (const rows of strips) {
    const first = pos.length / 3;
    rows.forEach(([[xa, ya], [xb, yb], z], r) => {
      for (const u of [0, 0.5, 1]) {
        const x = xa + (xb - xa) * u, y = ya + (yb - ya) * u;
        pos.push(x, y, Math.abs(z) === 1 ? farTorso(x, y, z) + z * 0.024 : z);
        tone.push(...Array(3).fill(r === rows.length - 1 ? 0.7 : 1));
      }
      if (r) for (const k of [first + r * 3, first + r * 3 + 1]) index.push(k - 3, k, k + 1, k - 3, k + 1, k - 2);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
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

// Light cotton shirts over dark trousers are what most people wear; the strong colours are in the
// saris, kameez and dupattas below.
const TOPS = colors([0xc6c0b4, 0x8fb1c6, 0xbfb397, 0x8d9297, 0x7a282b, 0xc2bdb3, 0x6a90b2, 0xa8adb0, 0xa98238, 0x47708c, 0xbdb49f, 0x96332a, 0x3c7068]);
const SPORT = colors([0xb8452c, 0x1b8a78, 0xb5921f, 0xa83560, 0x3a6cae]);
const PANTS = colors([0x26272b, 0x2b3850, 0x6c5e45, 0x2a2725, 0x3d3f44, 0x3f4f69, 0x4d4135]);
const SKIN = colors([0xb8835c, 0x8f5c3c, 0xa6734d, 0x71452c, 0xc49068, 0x99663f, 0x5c3824]);
const HAIR = colors([0x100c0a, 0x1a120d, 0x0d0c0d, 0x2a1b12, 0x15100d, 0x35302c, 0x1f1510, 0x5f5a55]);
const BAGS = colors([0xb8452f, 0xb9ad8c, 0x2f6496, 0x3f7f52, 0xb27a1c]);
const SHOES = colors([0x141315, 0x5e3b24, 0x9a9387, 0x6e2c24, 0x6f737a, 0x8f6c42, 0x39404d]);
const CAPS = colors([0x1d2b52, 0x7e2a2a, 0x222226, 0x3a6242, 0xa8936a]);
const sets = (list) => list.map(colors);
// what goes together: the sari, its border, the blouse
const SARIS = sets([[0x8a221f, 0x9c742c, 0x7a4a18], [0xa34c20, 0x6c1d38, 0x6c1d38], [0x822552, 0x9c742c, 0x3a2148], [0x186064, 0x8a2c48, 0x7e2742],
  [0x9c6e1a, 0x6e1f28, 0x681d26], [0x721d2b, 0xa0803a, 0x264e39], [0x405f30, 0x7e2222, 0x7e2222], [0xb5aa95, 0x8a2a22, 0x822820],
  [0x477c9e, 0x20365e, 0x20365e], [0x9e4a66, 0x2c5e40, 0x2c5e40], [0x923420, 0xa0803a, 0x6e1f28], [0xb0a48a, 0x906d26, 0x264e39], [0x843a20, 0x18565a, 0x18565a]]);
// a kameez, its trousers, the dupatta and its border
const SUITS = sets([[0x9e7124, 0x5f8398, 0xa34c20, 0x80301f], [0x82232f, 0xaea48c, 0xa27c36, 0x721d2b], [0x1a6466, 0xaea48c, 0x8a2c54, 0x9c742c], [0x8a2c58, 0x382444, 0x382444, 0xa27c36],
  [0xb4ac9c, 0x822820, 0x942b22, 0x9c742c], [0x4f7c96, 0xb4ac9c, 0x283f66, 0xb4ac9c], [0x486534, 0x9e7124, 0x9e7124, 0x3f5f2a], [0xa34c28, 0x54202e, 0x54202e, 0x9c742c], [0x263658, 0xaea48c, 0x8f7b4a, 0xaea48c]]);
// a kurta and its pyjama
const KURTAS = sets([[0xbab3a5, 0xb3ab9b], [0x8aa6b6, 0xb5ae9f], [0xb09a6c, 0xb3ab9b], [0x7c2a2c, 0xb0a894], [0xb7b0a2, 0x9c927c], [0x3d5a76, 0xb5ae9f], [0xa07828, 0xb0a894]]);

// How people differ. Those who stand together are numbered (P.variant) and step through
// these lists, so that no two neighbours match; everyone else draws from them by chance.
const STYLES = [0, 1, 2, 3, 4, 5, 6];
const BODIES = [[1, 1, 1], [1.08, 1.12, 1.03], [0.9, 0.93, 0.92], [1.17, 1.08, 1.07], [0.95, 0.95, 0.94]]; // girth, shoulders, hips
const HEIGHTS = [0.92, 1.05, 0.98, 1.1, 0.9];
const HEADS = [[0.93, 1.02], [1.03, 0.95], [0.9, 1.07], [1, 1]]; // width, length
const HAIRDOS = ['crop', 'crop', 'curly', 'bun', 'crop', 'cap', 'tail', 'crop', 'crop', 'curly', 'long', 'tail'];
const DOGS = colors([0x8a5a2b, 0x2a2420, 0xb59a6e, 0xb8ae9c, 0x6b4a34]);

// ---------------- The figure seen close to ----------------
// The jointed pieces above are enough from across the street. The nearest few are drawn
// instead as one mesh between them: each a copy of the same sculpted figure, bent smoothly at
// its joints here on the processor and painted with that person's colours when they take a
// place. Folds, features and hairlines are all shape and vertex colour, so it needs no texture
// and no extra shader work, and adds one draw call.

const NEAR = 22;   // metres from the player
const SLOTS = 16;  // at most so many at once, the nearest first
const TAU = Math.PI * 2;

// what a vertex is painted with; each person fills these in with their own colours
const Z = { FIXED: 0, SKIN: 1, TOP: 2, HIPS: 3, LEG: 4, FOREARM: 5, SHIRT: 6, SHIRTBAND: 7, LAPEL: 8, HEM: 9, BAND: 10, STRAP: 11, SMOCK: 12, BEARD: 13, HAIR: 14, SHOE: 15, HAT: 16, PACK: 17, CLOTH: 18, BORDER: 19 };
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
  surface(hair.tail, A, [[1.775, 0.008, -0.1], [1.748, 0.034, -0.128], [1.69, 0.04, -0.142], [1.6, 0.031, -0.14], [1.45, 0.025, -0.146], [1.3, 0.02, -0.142], [1.17, 0.003, -0.138]]
    .map(([y, r, z]) => oval(A, 0, y, z, r, r * 0.8)), lock, ([, y]) => [2, 1, smooth((y - 1.4) / 0.25)], strand);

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

  // a sari to the ankles, pleated in front, its end drawn up over the left shoulder
  const skirt = blank(), K = even(12);
  surface(skirt, K, [[1.02, 0.169, 0.123, 0.121], [0.93, 0.199, 0.145, 0.158], [0.76, 0.208, 0.158, 0.162], [0.5, 0.206, 0.16, 0.158], [0.16, 0.222, 0.188, 0.172], [0.08, 0.226, 0.192, 0.176]]
    .map(([y, rx, fore, aft]) => oval(K, 0, y, -0.004, rx, fore, aft).map(([x, , z], i) => {
      const k = 1 + (y < 0.9 && z > 0 ? (i % 2 ? 0.035 : -0.025) : 0);
      return [x * k, y, z * k];
    })), (y) => [y < 0.14 ? Z.BORDER : Z.CLOTH, 1], ([x, y]) => { const j = x > 0 ? 3 : 0; return y > 0.95 ? [0, 0, 1] : y > 0.55 ? [3 + j, 0, smooth((0.95 - y) / 0.2) * 0.9] : [4 + j, 3 + j, smooth((0.6 - y) / 0.2)]; },
  (x, y, z, a) => (0.8 + 0.2 * smooth((y - 0.1) / 0.6)) * (1 + (z > 0 ? 0.12 : 0.05) * Math.cos(a * 7)));
  // cloth laid on the chest, over a shoulder and down the back, in rows as farCloth's
  const laid = (g, rows) => {
    const at = ([x, y], z) => [x, y, z === 1 ? chest(x, y) + 0.017 : z];
    for (let r = 0; r + 1 < rows.length; r++) {
      const steps = rows[r][2] === 1 && rows[r + 1][2] === 1 ? 2 : 1;
      const row = (t) => [0, 0.5, 1].map((u) => {
        const [a, b] = [rows[r], rows[r + 1]].map(([p, q]) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]), z = steps > 1 ? 1 : rows[r + t][2];
        return at([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], z);
      });
      for (let k = 0; k < steps; k++) {
        const p = row(k / steps), q = row((k + 1) / steps);
        for (const c of [0, 1]) {
          const quad = [p[c], p[c + 1], q[c + 1], q[c]], back = q[1][2] < -0.1, up = p[1][1] > 1.45 && !back && steps < 2;
          poly(g, quad, [0, up ? 1 : 0.2, back ? -1 : 1], Z.CLOTH, (r + c) % 2 ? 0.93 : 1, torsoBind);
          if (back) poly(g, quad, [0, 0, 1], Z.CLOTH, 0.6, torsoBind);
        }
      }
    }
  };
  laid(skirt, [[[-0.14, 1.24], [-0.15, 1.01], 1], [[-0.06, 1.35], [-0.02, 1.1], 1], [[0.05, 1.46], [0.15, 1.24], 1], [[0.065, 1.54, 0], [0.19, 1.51], 0.02], [[0.06, 1.51], [0.185, 1.48], -0.135],
    [[0, 1.2], [0.175, 1.2], -0.14], [[-0.05, 0.93], [0.185, 0.93], -0.175], [[-0.06, 0.66], [0.19, 0.66], -0.21]]);

  // a long shirt from the waist to the knee, and the dupatta that goes with a woman's
  const coat = blank(), F = even(12);
  const tails = [[1.125, 0.15, 0.108, 0.1], [1.0, 0.182, 0.134, 0.13], [0.86, 0.21, 0.155, 0.165], [0.7, 0.222, 0.166, 0.176], [0.55, 0.232, 0.174, 0.184], [0.555, 0.212, 0.156, 0.166]];
  surface(coat, F, tails.map(([y, rx, fore, aft]) => oval(F, 0, y, -0.004, rx, fore, aft, 0.9)),
    (y, a) => (y < 0.8 && Math.abs(a - Math.PI / 2) < 0.3 ? [Z.HIPS, 0.55] : [Z.TOP, y < 0.58 ? 0.8 : 1]),
    ([x, y]) => (y > 0.975 ? torsoBind([x, y]) : [x > 0 ? 6 : 3, 0, smooth((0.975 - y) / 0.35) * Math.min(0.85, 0.3 + Math.abs(x) * 5)]),
    (x, y, z, a) => (0.78 + 0.26 * smooth((y - 0.55) / 0.5)) * (1 + 0.07 * Math.cos(a * 7)));
  const suit = { ...coat, ...Object.fromEntries(Object.entries(coat).map(([k, list]) => [k, [...list]])) };
  for (const s of [1, -1]) {
    laid(suit, [[[0, 1.36], [0, 1.25], 1], [[0.08, 1.42], [0.09, 1.3], 1], [[0.08, 1.5], [0.165, 1.41], 1], [[0.085, 1.54], [0.195, 1.51], 0.02], [[0.075, 1.51], [0.19, 1.48], -0.135], [[0.07, 1.15], [0.17, 1.15], -0.135], [[0.07, 0.83], [0.18, 0.83], -0.18]]
      .map(([[xa, ya], [xb, yb], z]) => [[s * xa, ya], [s * xb, yb], z]));
  }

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
  const done = Object.fromEntries(Object.entries({ body, cap, helmet, crash, glasses, skirt, coat, suit, pack, apron, phone }).map(([k, g]) => [k, pack16(g)]));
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
    const choices = [[kit.body], Object.values(kit.hair), [kit.cap, kit.helmet, kit.crash], [kit.glasses], [kit.skirt, kit.coat, kit.suit], [kit.pack], [kit.apron], [kit.phone]];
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
    const found = [], near = NEAR * LEAN.reach, slots = LEAN.on ? 5 : SLOTS;
    for (const P of people) {
      const d = (P.atX - focus.x) ** 2 + (P.atZ - focus.z) ** 2 + (P.atY - (focus.y || 0)) ** 2;
      const limit = P.hd === frame - 1 ? near + 3 : near; // no flickering at the edge
      if (d < limit * limit) found.push([d, P]);
    }
    found.sort((a, b) => a[0] - b[0]);
    if (found.length > slots) found.length = slots;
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
    const kit = this.kit, riding = P.act === 'ride', seated = P.act === 'sit', packed = L.pack && !riding && !seated;
    const style = L.hairdo === 'cap' || (P.hat && L.hairdo === 'curly') ? 'crop' : P.hat && (L.hairdo === 'bun' || L.hairdo === 'long') ? 'tail' : L.hairdo;
    const onPhone = !!P.meet || (!P.raised && (L.style === 2 || L.style === 5) && ['walk', 'shop', 'cross', 'chat', 'queue', 'buy'].includes(P.act));
    this.full[i] = this.bodies.dress(i, P, L, onPhone);
    if (this.full[i]) { // nothing of this person is left for the shared mesh to draw
      this.worn[i] = [];
      this.geometry.index.array.fill(i * this.V, i * this.I, (i + 1) * this.I);
      this.changed(this.geometry.index, i * this.I, this.I);
      return;
    }
    const worn = this.worn[i] = [
      kit.body, kit.hair[style], P.hat ? (riding ? kit.crash : kit.helmet) : L.hairdo === 'cap' && kit.cap,
      L.glasses && kit.glasses, !seated && (L.skirt ? kit.skirt : L.coat && (L.woman ? kit.suit : kit.coat)), packed && kit.pack, P.apron && kit.apron, onPhone && kit.phone,
    ].filter(Boolean);

    const zone = this.zones, set = (k, c, f = 1) => zone[k].copy(c).multiplyScalar(f);
    const top = L.top, apron = L.apron;
    set(Z.FIXED, WHITE);
    set(Z.SKIN, L.skin);
    set(Z.TOP, top);
    set(Z.HIPS, L.legs);
    set(Z.LEG, L.legs);
    set(Z.FOREARM, L.coat ? top : L.skin);
    set(Z.SHIRT, top);
    set(Z.SHIRTBAND, P.vest ? BRIGHT : top);
    set(Z.LAPEL, top);
    set(Z.HEM, top, L.coat ? 1 : 0.72);
    set(Z.BAND, P.vest ? BRIGHT : top);
    set(Z.CLOTH, L.cloth || top);
    set(Z.BORDER, L.border);
    set(Z.STRAP, top, packed ? 0.25 : 1);
    set(Z.SMOCK, apron || P.pants);
    if (L.beard) set(Z.BEARD, P.hair, 0.9); else set(Z.BEARD, L.skin, L.woman ? 1 : 0.9);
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

// ---------------- Out of the way of a vehicle, or knocked over by one ----------------

const WARY = { t: 0 };   // as P.flee: not running from anything, but not strolling either
const LYING = 1.55;      // how far over somebody lying down is
const SPRAWL = 1.35;     // and a scooter on its side
const RUSH = 9;          // radians a second: no joint is moved faster than this from one thing to the next
const NOBODY = [];
const _way = { gap: 0, side: 0, need: 0, x: 0, z: 0 };
const _slid = new THREE.Vector3();
const _in = { u: 0, v: 0 };                  // a place as the vehicle sees it: to its left, and ahead
const _exit = [0, 0, 0, 0];                 // how far it is out from under it: to its left, its right, ahead and behind
const LEFT = 90;         // seconds for which people still go round it once he has got out
const _shin = new THREE.Matrix4(), _low = new THREE.Vector3();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** The turn from one heading to another, the short way round. */
const wrap = (a) => a - Math.round(a / TAU) * TAU;
/** The same for something that may as well lie the other way about. */
const turnedOver = (a) => a - Math.round(a / Math.PI) * Math.PI;
const hash = (P, k) => { const x = Math.sin(P.phase * 91.7 + P.offset * 47.3 + k * 13.1) * 9631.7; return x - Math.floor(x); };

/** What somebody who is out of their routine is about, and where they are. */
const nervous = () => ({ stage: '', t: 0, x: 0, z: 0, yaw: 0, dx: 0, dz: 1, left: 0, far: 0, pace: 1, wait: 0, hold: 1, side: 1, gasp: false, best: 0, stuck: 0, exit: -1, tried: 0, walls: false });

// A whole pose as a row of numbers, to go from one to another: single values, then pairs of limbs.
const SINGLES = ['y', 'yaw', 'lean', 'nod', 'twist', 'sway', 'turn', 'tilt', 'roll', 'shift', 'toe', 'flat'];
const PAIRS = ['hip', 'knee', 'arm', 'elbow', 'out', 'cross', 'splay'];
const YAW = 1, HANDED = 4, UNHANDED = 10, LIMBS = SINGLES.length, HIPS = LIMBS, WHOLE = LIMBS + PAIRS.length * 2;
const BOW = WHOLE, GO = WHOLE + 1;
const _now = new Float64Array(WHOLE);

function noted(pose, a) {
  for (let c = 0; c < LIMBS; c++) a[c] = pose[SINGLES[c]] || 0;
  for (let c = 0; c < PAIRS.length; c++) { const pair = pose[PAIRS[c]]; a[LIMBS + c * 2] = pair[0]; a[LIMBS + c * 2 + 1] = pair[1]; }
}
function taken(pose, a) {
  for (let c = 0; c < LIMBS; c++) pose[SINGLES[c]] = a[c];
  for (let c = 0; c < PAIRS.length; c++) { const pair = pose[PAIRS[c]]; pair[0] = a[LIMBS + c * 2]; pair[1] = a[LIMBS + c * 2 + 1]; }
}

/** One moment of a fall or of getting up: bow is how far the whole body is tipped forwards, go how far the hips have moved on. */
function moment(at) {
  const a = new Float64Array(WHOLE + 2), all = { toe: 0.1, flat: 1, out: [0.12, 0.12], ...at };
  SINGLES.forEach((name, c) => { a[c] = all[name] || 0; });
  PAIRS.forEach((name, c) => { a.set(all[name] || [0, 0], LIMBS + c * 2); });
  a[BOW] = all.bow || 0; a[GO] = all.go || 0;
  return a;
}

const FLAIL = moment({ lean: 0.1, nod: -0.2, hip: [-0.6, 0.15], knee: [0.8, 0.5], arm: [-0.7, -0.3], elbow: [-0.7, -0.6], out: [0.9, 0.7], splay: [0.15, 0.2] });
const PRONE = moment({ bow: LYING, turn: 0.9, toe: 1.15, knee: [0.12, 0.2], arm: [0.05, 0.05], elbow: [-0.1, -0.1], out: [1.3, 0.45], cross: [-1.1, 0.25], splay: [0.22, 0.08] });
const SUPINE = moment({ bow: LYING, turn: 0.55, toe: 0.5, hip: [-0.42, 0], knee: [0.8, 0.06], arm: [0.06, 0.04], elbow: [-0.1, -0.15], out: [0.85, 0.45], cross: [-0.5, 0.5], splay: [0.1, 0.14] });
const CURL = moment({ bow: LYING, turn: 0.15, nod: 0.3, toe: 0.4, hip: [-0.55, -0.35], knee: [0.8, 0.6], arm: [-0.75, -0.5], elbow: [-1.3, -1.2], out: [0.1, 0.1], cross: [0.5, 0.4] });
const PUSH = moment({ bow: 1.4, nod: -0.25, toe: 0.5, hip: [-0.15, 0], knee: [0.35, 0.3], arm: [0.35, 0.3], elbow: [-1.75, -1.7], out: [0.22, 0.22], splay: [0.08, 0.08] });
const FOURS = moment({ bow: 1.22, go: -0.16, nod: -0.3, toe: 0.1, hip: [-1.25, -1.15], knee: [1.55, 1.5], arm: [-1.28, -1.2], elbow: [-0.12, -0.2], out: [0.1, 0.1], splay: [0.05, 0.05] });
const KNEEL = moment({ bow: 0.1, go: -0.06, lean: 0.35, nod: 0.05, hip: [-1.5, -0.05], knee: [1.4, 1.5], arm: [-0.95, -0.25], elbow: [-0.55, -0.5], splay: [0.06, 0.06] });
const RISE = moment({ go: 0.12, lean: 0.6, nod: 0.1, hip: [-0.95, -0.35], knee: [0.95, 0.85], arm: [-0.75, -0.2], elbow: [-0.5, -0.5], splay: [0.06, 0.05] });
const STAND = moment({ go: 0.2, lean: 0.16, nod: 0.3, hip: [-0.05, 0], knee: [0.08, 0.06], arm: [-0.15, 0], elbow: [-0.35, -0.3], splay: [0.03, 0.03] });
// when each is reached, in seconds, from lying on the back or on the front
const FROM_BACK = [[0, SUPINE], [0.55, CURL], [1.2, PUSH], [2, FOURS], [2.9, KNEEL], [3.5, RISE], [4.1, STAND]];
const FROM_FRONT = [[0, PRONE], [0.75, PUSH], [1.55, FOURS], [2.45, KNEEL], [3.05, RISE], [3.65, STAND]];
const ROLLED = 1.15; // by when somebody who lay on their back has rolled over

/** Part of the way from one moment to the next. `hand` 1 swaps left and right; `raw`: `a` is as it was seen, not to be swapped. */
function between(pose, a, b, k, hand, raw) {
  const w = (k + smooth(k)) / 2;
  for (let c = 2; c < WHOLE; c++) {
    const mirrored = c < LIMBS ? c : c ^ hand, sign = hand && c >= HANDED && c < UNHANDED ? -1 : 1;
    const from = raw ? a[c] : a[mirrored] * sign;
    _now[c] = from + (b[mirrored] * sign - from) * w;
  }
  return w;
}

/** How far below the hips the lowest part of somebody is, tipped forwards by `bow` after turning by `spin` about their own length. */
function depth(pose, bow, spin, tall, wide) {
  const c = Math.cos(bow) * tall, s = Math.sin(bow) * wide, sx = Math.sin(spin) * s, sz = -Math.cos(spin) * s;
  let low = 0;
  const dip = (m, x, y, z, r) => { _low.set(x, y, z).applyMatrix4(m); low = Math.min(low, (_low.y - 0.93) * c + _low.x * sx + _low.z * sz - r); };
  _hips.makeRotationZ(pose.roll).setPosition(pose.shift + 0.93 * Math.sin(pose.roll), 0.93 * (1 - Math.cos(pose.roll)), 0);
  _body.makeRotationFromEuler(_e.set(pose.lean, pose.twist, pose.sway));
  _a.set(0, 0.99, 0).applyMatrix4(_body);
  _body.setPosition(pose.shift - _a.x, 0.99 - _a.y, -_a.z);
  dip(_hips, 0, 0.93, 0, 0.115);
  dip(_body, 0, 1.38, 0, 0.115);
  dip(_body, 0, 1.69, 0.01, 0.105);
  for (let j = 0; j < 2; j++) {
    const side = j ? 1 : -1, splay = side * pose.splay[j] - pose.shift / 0.9;
    _n.makeRotationFromEuler(_e.set(pose.hip[j], 0, splay - pose.roll)).setPosition(side * HIP, 0.93, 0).premultiply(_hips);
    _shin.makeRotationFromEuler(_e.set(pose.knee[j], 0, 0)).setPosition(0, -0.43, 0).premultiply(_n);
    dip(_shin, 0, 0, 0, 0.062);
    _foot.makeRotationFromEuler(_e.set(-(pose.hip[j] + pose.knee[j]) * pose.flat, side * pose.toe, -splay)).setPosition(0, -0.45, 0).premultiply(_shin);
    dip(_foot, 0, -0.05, 0.16, 0);
    dip(_foot, 0, -0.05, -0.07, 0);
    _n.makeRotationFromEuler(_e.set(pose.arm[j], 0, side * pose.out[j])).setPosition(side * SHOULDER, 1.395, 0).premultiply(_body);
    _fore.makeRotationFromEuler(_e.set(pose.elbow[j], 0, -side * pose.cross[j])).setPosition(0, -0.29, 0).premultiply(_n);
    dip(_fore, 0, 0, 0, 0.045);
    dip(_fore, 0, -0.35, 0, 0.03);
  }
  return -low;
}

const SPARE = 520;   // room for the street's own people, who come and go with the blocks
const RANGE = 330;   // people further than this (metres) are not drawn
const HEIGHT = 120;  // nor any of them from higher up than this
const CYCLE = 26;    // the traffic lights' cycle, seconds
// Those on foot keep to the player's surroundings: so many of each kind.
const STROLLERS = { walk: 180, shop: 70, dog: 13, jog: 20, cross: 137 };
const CROWD = 500;   // with everybody else in range there are no more than this,
const ALOFT = 425;   // or this from above the eaves, where no houses hide any of them
const CLOSE = 110;   // most of them are within so many metres of the player,
const MOST = 0.72;   // this share, and the rest thin out as far as
const LOST = 290;    // here, beyond which they are sent round to somewhere nearer
const ARRIVE = 130;  // in view, nobody turns up nearer than this
const EAVES = 8;     // below this height the houses hide the next street
const REST = 25;     // seconds before someone who was sent somewhere may be sent on again
const JUMP = 60;     // the player moving so far in one frame has been put somewhere else,
const SETTLE = 8;    // and for so many frames people may turn up anywhere, those close by first
const USHER = 1;     // milliseconds a frame for finding the others their places: the rest wait their turn;
const HURRY = 5;     // and so many while they may turn up anywhere
const SEATED = 170;  // people sitting down are not drawn beyond this
const FINE = 65;     // nor anybody's hands, shoes and beard beyond this: they are a dot
const GLANCE = 4;    // whoever is out of view and not close by is moved on every so many frames only,
const PEEK = 6;      // and whether houses hide them is looked at as seldom
// where they walk on the pavement: so many metres from the middle of the block, between the shop
// fronts and the lamps and benches, and where nothing stands in the way as far as the kerb. They keep
// to the left, and near the player they step round each other
const WALL = 36.85, POSTS = 38.45, KERB = 39.35, STEER = 60;
const BODY = 0.62; // metres from the middle of one to the middle of the next as they pass
const CELL = 6.5, CELLS = 21, _cells = new Array(CELLS * CELLS); // who is where round the player, for steer()
// places on a crossing, side by side from the middle of the junction: two go one way, two the other, in two
// rows; none so far out that they would brush the cars at the stop line
const STRIPES = [12.75, 13.33, 13.91, 14.49], ROW = 0.45;
const STEPS = new Set(['walk', 'shop', 'dog', 'jog', 'cross', 'queue', 'chat', 'buy']); // who are free to step aside for no great reason
const WAYS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]; // turned so far from the way they would rather go
const ROUND = [0, 0.7, -0.7, 1.3, -1.3];
const SPREAD = 0.8; // half the width of somebody lying with their arms out
const _lap = { x: 0, z: 0, dx: 0, dz: 0 };

/** Where someone is who has gone s metres round a square of that half width, `veer` metres outside it, and which way is on. */
function lapAt(half, s, veer = 0) {
  const k = Math.floor(s / (half * 2)) % 4, e = s - k * half * 2 - half, bend = Math.min(5, half), out = half + veer;
  const u = e + Math.sign(e) * veer * Math.max(0, 1 - (half - Math.abs(e)) / bend); // as far out, or in, round the corner
  if (k === 0) { _lap.x = u; _lap.z = -out; _lap.dx = 1; _lap.dz = 0; }
  else if (k === 1) { _lap.x = out; _lap.z = u; _lap.dx = 0; _lap.dz = 1; }
  else if (k === 2) { _lap.x = -u; _lap.z = out; _lap.dx = -1; _lap.dz = 0; }
  else { _lap.x = -out; _lap.z = -u; _lap.dx = 0; _lap.dz = -1; }
  return _lap;
}

/** The nearest point of such a square to (u, v) from its middle, as metres gone round it. */
function roundAt(half, u, v) {
  const on = (w) => Math.min(half * 2 - 0.01, Math.max(0, w + half));
  return Math.abs(u) > Math.abs(v) ? (u > 0 ? half * 2 + on(v) : half * 6 + on(-v)) : v < 0 ? on(u) : half * 4 + on(-u);
}

/** Whether they are too far off to be drawn, judged from the block they belong to. */
function away(P, focus) {
  const x = P.cx ?? P.x ?? (P.axis === 'x' ? P.at : P.line), z = P.cz ?? P.z ?? (P.axis === 'x' ? P.line : P.at);
  return (x - focus.x) ** 2 + (z - focus.z) ** 2 > within((P.range || RANGE) * LEAN.reach) ** 2;
}

export class Crowd {
  /**
   * opts: { N, PITCH, ROAD, HALF, parks: [{x, z, plaza, square}], skip(x, z) }.
   * skip says which blocks have no pavement life (water, the central spire). `life` peoples the
   * blocks near the player: whoever works, waits or stands about there. The strollers follow the player.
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
    this.strollers = []; // those of this.people who are on foot, wherever the player is
    this.room = 0;       // how many of them there is room for
    this.dice = mulberry32(17);
    this.loops = new Map(); // the ways across each park
    this.wet = this.wasWet = false;
    this.wetAt = -1e9; // when it began to rain, or stopped
    this.shelters = new Shelters(opts.awnings || [], opts.PITCH, opts.HALF, roundAt);
    this.life.blocked = opts.blocked;
    // the bandstand and the temple tower have steps, which are lower than what `blocked` looks at
    const middles = new Map(opts.parks.map((p) => [`${p.x},${p.z}`, p.square ? 17 : p.stand ? 12 : 0]));
    this.life.middle = (cx, cz) => middles.get(`${cx},${cz}`) || 0;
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
    const blockSpot = () => {
      for (let t = 0; t < 40; t++) {
        const x = centre(near()), z = centre(near());
        if (!skip(x, z)) return [x, z];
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
    // on foot; usher() finds each of them a place once the player is there
    for (const [act, n] of Object.entries(STROLLERS)) {
      for (let i = 0; i < n; i++) {
        const extra = act === 'shop' ? { bag: BAGS[i % BAGS.length], twoBags: rng() < 0.35 } : act === 'dog' ? { coat: DOGS[i % DOGS.length] } : null;
        const P = person(act, { idle: true, range: Infinity, ...extra });
        if (act === 'cross' && i % 4 === 1) { P.bag = BAGS[i % BAGS.length]; P.twoBags = i % 8 === 1; } // home from the shops
        if (act === 'cross' && i % 12 === 3) { P.child = true; P.scale *= 0.7; }
        this.strollers.push(P);
      }
    }
    // everyone has their place in the draw, so that the kinds are mixed however few there is room for
    for (let i = this.strollers.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [this.strollers[i], this.strollers[j]] = [this.strollers[j], this.strollers[i]];
    }

    // café tables outside the buildings, one side of a block at a time
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let i = 0; i < 130; i++) {
      const [cx, cz] = blockSpot();
      if (inPark(cx, cz)) continue;
      const [nx, nz] = sides[Math.floor(rng() * 4)];
      const along = (rng() - 0.5) * (block - 24), d = edge - 3.8;
      const x = cx + nx * d + nz * along, z = cz + nz * d - nx * along;
      this.furniture.table.push({ x, z, yaw: 0 });
      const dry = rng() < 0.6;
      if (dry) this.furniture.umbrella.push({ x, z, yaw: rng() * 3, color: BAGS[i % BAGS.length] });
      for (const s of [-1, 1]) {
        const px = x + nz * s * 0.75, pz = z - nx * s * 0.75;
        const yaw = Math.atan2(x - px, z - pz); // facing across the table
        this.furniture.chair.push({ x: px, z: pz, yaw });
        if (rng() < 0.85) person('sit', { x: px, z: pz, yaw, cafe: true, dry, range: SEATED });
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
        for (const s of [-0.5, 0.5]) if (rng() < 0.65) person('sit', { x: x + Math.cos(yaw) * s, z: z - Math.sin(yaw) * s, yaw, range: SEATED });
      }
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
    const plait = loft([[1.7, 0.04, 0.034, -0.12], [1.5, 0.036, 0.03, -0.14], [1.2, 0.022, 0.02, -0.146]], 5, 1.74, 1.17);
    const cap = merge([
      new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.122, 0.105, 0.135).translate(0, 1.728, -0.006),
      new THREE.CircleGeometry(0.1, 5, 0, Math.PI).rotateX(Math.PI / 2).scale(0.95, 1, 1.05).translate(0, 1.736, 0.1),
    ]);
    const beard = loft([[1.622, 0.089, 0.1, 0.011], [1.588, 0.069, 0.082, 0.017]], 8, null, 1.558);
    // a sari's skirt; drawn half as long it is the lower part of a kurta or a kameez
    const skirt = loft([[1.05, 0.166, 0.118], [0.92, 0.206, 0.15], [0.07, 0.236, 0.196]], 8);
    // a sari's end: up across the chest, over the left shoulder and down behind
    const pallu = farCloth([[[-0.17, 1.24], [-0.19, 1.0], 1], [[-0.08, 1.34], [-0.05, 1.09], 1], [[-0.01, 1.42], [0.09, 1.2], 1], [[0.045, 1.49], [0.2, 1.35], 1], [[0.055, 1.535], [0.215, 1.48], 0],
      [[0.05, 1.47], [0.2, 1.41], -1], [[0.0, 1.25], [0.19, 1.25], -0.165], [[-0.05, 0.95], [0.2, 0.95], -0.18], [[-0.06, 0.64], [0.2, 0.64], -0.21]]);
    const dupatta = farCloth(...[1, -1].map((s) => [[[0, 1.26], [0, 1.19], 1], [[0.07, 1.33], [0.1, 1.26], 1], [[0.08, 1.49], [0.155, 1.45], 1], [[0.08, 1.535], [0.175, 1.505], 0],
      [[0.07, 1.47], [0.2, 1.41], -1], [[0.06, 1.2], [0.18, 1.2], -0.155], [[0.06, 0.82], [0.19, 0.82], -0.18]].map(([[xa, ya], [xb, yb], z]) => (s > 0 ? [[xa, ya], [xb, yb], z] : [[-xb, yb], [-xa, ya], z]))));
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
    const rain = rainShapes();
    const wood = new THREE.Color(0x9a6a3c), steel = new THREE.Color(0x8d939b);
    const shovel = merge([
      shade(new THREE.CylinderGeometry(0.018, 0.018, 1, 5).translate(0, 0.5, 0), wood.r, wood.g, wood.b),
      shade(new THREE.BoxGeometry(0.19, 0.24, 0.018).translate(0, 1.08, 0), steel.r, steel.g, steel.b),
    ]);
    const bag = toteGeometry();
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
      buns: make(bun, some(0.25)), tails: make(plait, some(0.25)), caps: make(cap, some(0.3), 0.8, both),
      beards: make(beard, some(0.25)), pallus: make(pallu, some(0.25), 0.85, { ...tinted, ...both }), dupattas: make(dupatta, some(0.25), 0.85, { ...tinted, ...both }),
      thighs: make(thigh, count * 2), shins: make(shin, count * 2), shoes: make(shoe, count * 2, 0.55, tinted),
      arms: make(upper, count * 2), forearms: make(fore, count * 2), hands: make(hand, count * 2, 0.7),
      skirts: make(skirt, some(0.55), 0.85, both), packs: make(pack, some(0.3)),
      bags: make(bag, count, 0.9, tinted), dogs: make(dog, 100), leashes: make(leash, 100),
      hats: make(helmet, SPARE, 0.45, both),
      // riders wear a deep, glossy moped helmet, not a hard hat
      crash: make(new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateX(-0.22).scale(1, 1, 1.1).translate(0, 1.722, -0.008), 40, 0.18, both),
      bands: make(bands, 120, 0.3, { emissive: 0x55585c }), aprons: make(apron, 140), shovels: make(shovel, 40, 0.6, tinted),
      brollies: make(rain.brollies, some(0.45), 0.45, tinted), capes: make(rain.capes, some(0.45), 0.48, { ...tinted, ...both }), hoods: make(rain.hoods, some(0.45), 0.48, { ...tinted, ...both }),
      scooters: make(this.life.scooter, 40), bikes: make(this.life.bike, 12),
    };
    this.parts.scooters.material = this.parts.bikes.material = this.life.material;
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
      const per = P.half * 8;
      P.eased = clamp(P.slow ?? 1, (P.eased ?? 1) - 3 * dt, (P.eased ?? 1) + 1.5 * dt); // nobody stops dead
      const speed = scared ? 4.6 : P.speed * P.eased * ((P.look || this.look(P)).skirt ? 0.86 : 1); // shorter steps in a sari
      const slowly = Math.max(speed, 0.5);
      P.paused = pause;
      if (!scared) P.behind = (P.behind || 0) + P.speed * (1 - P.eased) * dt; // so that the feet keep to the ground
      if (!pause) P.s = (((P.s + P.dir * speed * dt) % per) + per) % per;
      // a step to one side
      const shift = Math.max(-1.2 * dt, Math.min(1.2 * dt, (P.aim || 0) - (P.veer || 0)));
      P.veer = (P.veer || 0) + shift;
      const { x, z, dx, dz } = lapAt(P.half, P.s, P.veer), aside = pause || dt <= 0 ? 0 : shift / dt / slowly;
      pose.x = P.cx + x; pose.z = P.cz + z;
      pose.yaw = Math.atan2(dx * P.dir + dz * aside, dz * P.dir - dx * aside);
      if (pause && P.act === 'shop') pose.yaw = Math.atan2(-(dz !== 0 ? dz : 0), dx !== 0 ? dx : 0); // turn to the window
      if (pause) pose.nod = Math.sin(t * 1.3) * 0.12;
      moving = !pause && (scared || !P.halted); run = scared || (P.act === 'jog' && P.eased > 0.6);
      if (!moving) this.stance(P, pose, t);
    } else if (P.act === 'cross') {
      // cross while that road's traffic is held at red, wait at the far kerb, then come back
      const shifted = clock + (P.axis === 'z' ? CYCLE / 2 : 0) - 11 - P.lag;
      const turn = Math.floor(shifted / CYCLE), into = shifted - turn * CYCLE;
      const progress = Math.min(1, into / (26 / P.speed));
      const way = (turn & 1 ? -1 : 1) * P.side;
      const across = way * (progress * 2 - 1) * P.far + P.row; // whoever is in front stays in front
      pose.x = P.axis === 'x' ? P.at : P.line + across;
      pose.z = P.axis === 'x' ? P.line + across : P.at;
      pose.yaw = P.axis === 'x' ? (way > 0 ? 0 : Math.PI) : (way > 0 ? Math.PI / 2 : -Math.PI / 2);
      moving = P.midway = progress < 1;
      if (!moving) { // turns round to face the road again
        pose.yaw += Math.PI * Math.min(1, Math.max(0, (into - 26 / P.speed - P.lag) / 0.9));
        this.stance(P, pose, t);
      }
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
        pose.y = P.up || 0; // some stand on the floor of a cabin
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
    pose.splay[side] += L.skirt ? 0.03 : L.coat ? 0.05 : 0.08;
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
    const hairdo = P.cap ? 'cap' : of(HAIRDOS, 5, 5), style = of(STYLES, 3, 2);
    const child = !!P.child;
    const woman = hairdo === 'long' || hairdo === 'tail' || hairdo === 'bun' || (hairdo === 'curly' && (style & 1) === 1);
    const plain = !P.hat && !P.vest && !P.apron; // in their own clothes, not dressed for a job
    const own = plain && P.act !== 'jog' && P.act !== 'ride', kind = h(14);
    const skirt = own && !child && woman && kind < 0.34, coat = own && !skirt && kind < (woman ? 0.64 : 0.27); // a sari; a kameez or a kurta
    const set = skirt ? of(SARIS, 5, 21) : coat ? of(woman ? SUITS : KURTAS, 4, 21) : null;
    const top = set ? set[skirt ? 2 : 0] : P.vest ? P.top : mute(P.top), legs = set ? set[skirt ? 0 : 1] : P.pants;
    const trousers = legs.getHSL(_hsl, THREE.SRGBColorSpace).l;
    const fits = set ? [SHOES[1], SHOES[3], SHOES[5]] : SHOES.filter((c) => Math.abs(c.getHSL(_hsl, THREE.SRGBColorSpace).l - trousers) > 0.06);
    const [wide, chest, hip] = of(BODIES, 2, 3);
    const patterned = h(22), pale = top.getHSL(_hsl, THREE.SRGBColorSpace).l > 0.5;
    return (P.look = {
      top, skin: P.skin.clone().multiplyScalar(tone(P.skin)), apron: P.apron && mute(P.apron), bag: P.bag && mute(P.bag),
      hat: P.hat, // hard hats and crash helmets stay bright, so that neither passes for hair
      shoes: P.vest ? SHOES[1] : mute(fits[Math.floor(h(1) * fits.length)]),
      style, wide, chest, hip, woman, tee: h(6) < 0.3 && plain,
      // each body has one way of wearing its hair, so that nobody's changes as they come near
      hairdo: !woman ? hairdo : skirt ? 'bun' : coat || P.hat ? 'tail' : 'long',
      tall: v === undefined ? 0.95 + h(4) * 0.1 : of(HEIGHTS, 3, 4) / P.scale,
      head: child ? of(HEADS, 3, 8).map((k) => k * 1.2) : of(HEADS, 3, 8), volume: 0.96 + h(16) * 0.14,
      face: (h(17) - 0.5) * 1.1, swing: 0.75 + h(7) * 0.55,
      beard: !woman && !child && h(9) < 0.22, tash: !woman && !child && h(23) < 0.45, glasses: h(10) < 0.18, pack: P.act === 'ride' ? h(11) < 0.5 : plain && !skirt && !(woman && coat) && h(11) < 0.2 && P.act !== 'jog',
      cap: P.cap ? mute(P.cap) : CAPS[Math.floor(h(19) * CAPS.length)],
      skirt, coat, legs, cloth: skirt ? set[0] : coat && woman ? set[2] : null, // the sari, or the dupatta
      border: set?.[woman ? (skirt ? 1 : 3) : 0] ?? top.clone().lerp(pale ? CAPS[0] : WHITE, pale ? 0.45 : 0.22), // or a shirt's stripes
      print: !plain || P.act === 'jog' ? 0 : set ? (woman && patterned < 0.45 ? 3 : 0) : patterned < 0.18 ? 1 : patterned < 0.34 ? 2 : 0,
    });
  }

  /** Astride a scooter or a bicycle, stopping at red lights and behind whoever is in front. */
  ride(P, dt, clock, pose) {
    if (P.off && ((!P.down && !P.shy) || Math.abs(P.x - P.off.x) + Math.abs(P.z - P.off.z) > 0.05)) { P.off = P.shy = P.soft = P.flee = null; P.skew = 0; } // sent to another road meanwhile
    P.hurry = Math.max(0, (P.hurry || 0) - dt);
    let room = P.hurry ? Infinity : Math.max(0, this.o.signal(P, clock));
    if (!P.hurry) for (const o of this.life.riders) {
      if (o.line !== P.line || o.axis !== P.axis || o === P || o.idle) continue;
      const gap = (o.s - P.s) * P.dir;
      if (gap > 0 && gap < 6) room = Math.min(room, Math.max(0, gap - 2.5));
    }
    const { PITCH, HALF } = this.o, over = P.bike && Math.abs(P.s + HALF - Math.round((P.s + HALF) / PITCH) * PITCH) < 17; // a cyclist hurries over the junction, to be gone before people cross
    const step = Math.min(P.speed * (P.hurry ? 1.8 : over ? 1.6 : 1) * dt * (P.going < 1 ? 0.15 + 0.85 * (P.going += dt * 0.6) : 1), room);
    P.s += P.dir * step;
    let aside = 0; // out of somebody's way for a moment, and back to their line
    if (P.skew || P.bent > 0) {
      const most = step * 0.35;
      if (P.bent > 0) P.bent -= dt;
      aside = Math.max(-most, Math.min(most, (P.bent > 0 ? P.bend : 0) - (P.skew || 0)));
      P.skew = (P.skew || 0) + aside;
    }
    const line = P.line + (P.skew || 0), x = P.axis === 'x' ? P.s : line, z = P.axis === 'x' ? line : P.s;
    P.x = x; P.z = z;
    pose.x = x; pose.z = z;
    pose.yaw = P.axis === 'z' ? (P.dir > 0 ? 0 : Math.PI) : (P.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (aside) pose.yaw = P.axis === 'z' ? Math.atan2(aside, P.dir * step) : Math.atan2(P.dir * step, aside);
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
    if (P.bike) for (let j = 0; j < 2; j++) {
      if (!j && dt && !step) { pose.hip[0] = -0.12; pose.knee[0] = 0.2; pose.splay[0] = 0.3; continue; } // a foot down while waiting
      // the feet go round with the pedals: thigh and shin over whatever lies between hip and ankle
      const turn = P.s * P.dir * 1.3 + j * Math.PI, z = 0.1 + Math.sin(turn) * 0.15, y = 0.47 - Math.cos(turn) * 0.15, d = Math.hypot(y, z);
      pose.hip[j] = -Math.atan2(z, y) - Math.acos(Math.min(1, (d * d - 0.0176) / (0.86 * d)));
      pose.knee[j] = Math.PI - Math.acos(Math.max(-1, (0.3874 - d * d) / 0.387));
    }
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
      const t = this.t + P.offset, serve = Math.max(0, Math.sin(t * 0.5)) ** 4, up = P.up || 0;
      at(0, -0.2 + Math.sin(t * 2.6) * 0.05, 1.11 + up, 0.45 + Math.cos(t * 2.6) * 0.04, 0.3);
      at(1, 0.2, 1.1 + up + serve * 0.18, 0.4 + serve * 0.08, 0.3);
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
    const ph = P.phase + (this.t * speed - (P.behind || 0)) * (run ? 2.4 : 4.1);
    pose.y = Math.abs(Math.cos(ph)) * (run ? 0.09 : 0.03);
    const L = P.look || this.look(P), step = L.skirt ? 0.6 : L.coat ? 0.8 : 1; // less room in a sari or a long shirt
    pose.lean = run ? 0.18 : 0.02 + L.style * 0.012;
    pose.twist = Math.sin(ph) * (run ? 0.14 : 0.08) * L.swing;
    pose.flat = 0.65;
    for (let j = 0; j < 2; j++) {
      const g = ph + j * Math.PI;
      pose.hip[j] = -Math.sin(g) * (run ? 0.7 : 0.42) * step;
      pose.knee[j] = 0.05 + Math.max(0, Math.cos(g + 0.25)) ** 2 * (run ? 1.6 : 1.05) * step + Math.max(0, Math.cos(g - 2.1)) ** 4 * 0.16;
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

  /** What P has on or over them this moment: P.cover goes from 0 to 1. Returns whether they have noticed the rain, or that it goes on. */
  weather(P, dt) {
    const wet = this.t > this.wetAt + hash(P, 21) * 4 ? this.wet : !this.wet; // not everybody at once
    if (P.refuge) P.refuge.slot.seen = this.frame;
    if (!wet && !P.cover) { P.cover = 0; if (P.raised) this.lower(P, false); return wet; }
    if (P.wear === undefined) P.wear = wearOf(P, hash(P, 22));
    const want = wet && (P.wear === 'brolly' || P.wear === 'coat') ? 1 : 0;
    P.cover = P.cover === undefined ? want : clamp(want, P.cover - dt * 2.4, P.cover + dt * 2.4);
    const raised = P.wear === 'brolly' && P.cover > 0 && !P.down && !P.meet;
    if (raised !== !!P.raised) this.lower(P, raised);
    return wet;
  }

  lower(P, raised) {
    P.raised = raised;
    this.figures.redress(P); // no phone in the hand that holds the umbrella
  }

  /** The right hand holds the umbrella's handle before the shoulder. */
  raise(P, pose, L) {
    const a = pose.arm[1], e = pose.elbow[1], o = pose.out[1], c = pose.cross[1], k = smooth(P.cover * 2);
    reach(pose, 1, L.chest, 0.15, 1.17, 0.27, 0.16);
    pose.arm[1] = a + (pose.arm[1] - a) * k; pose.elbow[1] = e + (pose.elbow[1] - e) * k;
    pose.out[1] = o + (pose.out[1] - o) * k; pose.cross[1] = c + (pose.cross[1] - c) * k;
    pose.nod *= 0.4;
  }

  /** Whoever has nothing against the rain runs under the nearest awning, waits there facing the street, and goes back to what they did. */
  refuge(P, dt, wet, pose) {
    let R = P.refuge;
    if (R && R.slot.who !== P) R = P.refuge = null; // out of sight for so long that someone else has it
    if (!R) {
      if (!wet || dt <= 0 || (P.act === 'cross' && P.midway)) return; // off the road first
      const settled = P.fresh !== false && this.t > this.wetAt + 8, slot = this.shelters.claim(P, pose.x, pose.z, this.frame, (x, z, r) => this.life.clear(x, z, r), this.o.blocked);
      P.fresh = false;
      if (!slot) { P.wear = P.twoBags || P.child ? 'coat' : 'brolly'; if (settled) P.cover = 1; return; } // none to be had: something from the bag
      if (!settled) this.catch(P);
      R = P.refuge = { slot, x: pose.x, z: pose.z, yaw: pose.yaw, dir: P.dir, t: 0, stuck: 0, best: Infinity, there: false };
      if (settled) { // here since long before the player came
        R.x = slot.x; R.z = slot.z; R.yaw = Math.atan2(slot.nx, slot.nz);
        if (P.half) { P.s = roundAt(P.half, slot.x - P.cx, slot.z - P.cz); P.veer = slot.lat - P.half; }
      }
    }
    const { slot } = R, homeX = pose.x, homeZ = pose.z;
    if (!wet) {
      if (P.half) { P.dir = R.dir; P.aim = 0; this.catch(P); this.vacate(P); return; } // on along the pavement from here
      const { snap } = this.shelters;
      if (P.act !== 'cross' || (!P.midway && snap(homeX) === slot.cx && snap(homeZ) === slot.cz)) { // not while their own way is across the road
        this.startle(P, 'back');
        P.shy.best = Infinity;
        this.vacate(P);
        this.astray(P, 0, pose);
        return;
      }
    }
    R.t += dt;
    let pace = 0, yaw = Math.atan2(slot.nx, slot.nz) + (hash(P, 23) - 0.5) * 0.9;
    if (P.half) {
      const per = P.half * 8, goal = roundAt(P.half, slot.x - P.cx, slot.z - P.cz);
      let go = goal - P.s;
      go -= Math.round(go / per) * per;
      const far = Math.abs(go), want = far < 5 ? slot.lat - P.half : P.aim || 0, most = (far < 5 ? 1.7 : 0.9) * dt;
      const shift = clamp(want - (P.veer || 0), -most, most);
      P.veer = (P.veer || 0) + shift;
      if (far > 0.03) {
        pace = (far > 1.6 ? 4.1 : 1.7) * Math.max(0.6, P.slow ?? 1);
        P.dir = Math.sign(go);
        P.s = (P.s + P.dir * Math.min(far, pace * dt) + per) % per;
      }
      const { x, z, dx, dz } = lapAt(P.half, P.s, P.veer);
      R.x = P.cx + x; R.z = P.cz + z;
      if (pace) { const aside = dt > 0 ? shift / dt / pace : 0; yaw = Math.atan2(dx * P.dir + dz * aside, dz * P.dir - dx * aside); }
      else if (Math.abs(shift) > 0.4 * most && most > 0) pace = 0.9;
    } else {
      const dx = slot.x - R.x, dz = slot.z - R.z, d = Math.hypot(dx, dz);
      if (d > 0.04) {
        pace = d > 1.4 ? 4.1 : 1.7;
        const far = Math.min(d, pace * Math.min(1, 0.35 + R.t * 2) * dt), ux = dx / d, uz = dz / d;
        yaw = R.yaw;
        if (d < R.best - 0.05) { R.best = d; R.stuck = 0; } else R.stuck += dt;
        if (d < 0.5) { R.x += ux * far; R.z += uz * far; yaw = Math.atan2(ux, uz); }
        else for (const a of ROUND) { // round whatever stands there
          const c = Math.cos(a), s = Math.sin(a), vx = ux * c + uz * s, vz = uz * c - ux * s;
          if (!this.step(R, vx, vz, far)) continue;
          yaw = Math.atan2(vx, vz);
          break;
        }
        if (R.stuck > 2.5) { // no way through: back, and something from the bag
          P.wear = 'brolly';
          this.startle(P, 'back'); P.shy.best = Infinity;
          this.vacate(P);
          this.astray(P, 0, pose);
          return;
        }
      }
    }
    R.there = !pace;
    R.yaw += clamp(wrap(yaw - R.yaw), -9 * dt, 9 * dt);
    this.plain(pose);
    if (pace) {
      this.gait(P, pose, pace, pace > 2.6);
      if (pace > 2.6) { // a hand, or the bag, over the head
        const j = P.bag ? 0 : 1;
        reach(pose, j, (P.look || this.look(P)).chest, (j ? 1 : -1) * 0.06, 1.87, 0.16, 0.75);
        pose.nod = 0.22;
      }
    } else {
      const t = this.t + P.offset;
      this.stance(P, pose, t);
      const feel = Math.max(0, Math.sin(t * 0.33)) ** 10; // is it still raining?
      if (feel > 0.02 && !P.twoBags) { pose.arm[1] += (-1.15 - pose.arm[1]) * feel; pose.elbow[1] += (-0.35 - pose.elbow[1]) * feel; pose.cross[1] *= 1 - feel; pose.nod = -0.22 * feel; }
    }
    pose.x = R.x; pose.z = R.z; pose.yaw = R.yaw;
  }

  /** Leaves the place under the awning to somebody else. */
  vacate(P) {
    const { slot } = P.refuge;
    if (slot.who === P) slot.who = null;
    P.refuge = null;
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
    P.flee = P.meet = P.shy = P.off = P.soft = null;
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

  // ---------------- the hero's vehicle ----------------

  /**
   * Called every frame while he drives, with { x, z, vx, vz, hw, hl, yaw }, and with null once he does not.
   * Whoever is in its way gets out of it, or tries to.
   */
  beware(v) {
    const car = this.car ??= { on: false, x: 0, z: 0, yaw: 0, hw: 1, hl: 2, speed: 0, ux: 0, uz: 1, ahead: 2, wide: 1, left: -1e9 }, about = this.about ??= [];
    if (!v) {
      if (car.on) car.left = car.speed < 3 ? this.t : -1e9;
      car.on = false; car.speed = 0; about.length = 0;
      return;
    }
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw), speed = Math.hypot(v.vx, v.vz);
    car.x = v.x; car.z = v.z; car.yaw = v.yaw; car.hw = v.hw; car.hl = v.hl; car.speed = speed;
    car.ux = speed > 0.3 ? v.vx / speed : sin; car.uz = speed > 0.3 ? v.vz / speed : cos;
    const along = Math.abs(car.ux * sin + car.uz * cos), across = Math.abs(car.ux * cos - car.uz * sin);
    car.ahead = along * v.hl + across * v.hw; car.wide = along * v.hw + across * v.hl;
    if (!car.on || this.frame % 6 === 0) { // who is near enough to matter in the next moment
      const reach = speed * 1.9 + 9;
      about.length = 0;
      for (const P of this.drawn) if (Math.abs(P.atX - v.x) < reach && Math.abs(P.atZ - v.z) < reach) about.push(P);
    }
    car.on = true;
    if (speed < 0.7) { this.waylaid(about); return; }
    for (const P of about) if (!P.down && !P.idle) this.notice(P, car);
  }

  /** Where (x, z) is from the vehicle: metres ahead of its front, to which side, and how far to go to be clear of its path. */
  sized(car, x, z) {
    const dx = x - car.x, dz = z - car.z;
    _way.gap = dx * car.ux + dz * car.uz - car.ahead;
    _way.side = dx * car.uz - dz * car.ux;
    _way.need = car.wide + 0.5 - Math.abs(_way.side);
    return _way;
  }

  /** It stands in somebody's way: they stop short of it, and find a way round. */
  waylaid(about) {
    for (const P of about) {
      if (P.down || P.idle || P.shy || P.meet || P.act === 'ride') continue;
      const on = P.act === 'cross' || P.half ? 0.45 : 0, yaw = P.faced || 0;
      if (this.boxed(P.atX + Math.sin(yaw) * on, P.atZ + Math.cos(yaw) * on, 0.2) <= 0) continue;
      this.startle(P, 'look');
      P.shy.hold = 0.4 + hash(P, 4) * 0.6;
    }
  }

  /** Whether there is a vehicle to keep clear of: his, or the one he has just got out of. */
  get blocking() { const car = this.car; return !!car && (car.on || this.t - car.left < LEFT); }

  /** How deep (x, z) is inside the vehicle's outline, drawn `r` metres wider all round; 0 is outside. */
  boxed(x, z, r) {
    if (!this.blocking) return 0;
    const car = this.car, dx = x - car.x, dz = z - car.z, reach = car.hl + car.hw + r;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) return 0;
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    _in.u = dx * c - dz * s; _in.v = dx * s + dz * c;
    return Math.max(0, Math.min(car.hw + r - Math.abs(_in.u), car.hl + r - Math.abs(_in.v)));
  }

  /** A house or water, as pressed() has it. */
  walled(x, z) { return this.o.deck(x, z) > 0.02 ? this.pressed(x, z) > 0 : !!this.o.blocked?.(x, z); }

  /** Whether something so long and so wide (half of each) lies under the vehicle. The ways out are left in _exit. */
  under(x, z, yaw, long, wide) {
    if (!this.boxed(x, z, long + wide)) return false;
    const car = this.car, a = yaw - car.yaw, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a)), u = car.hw + s * long + c * wide, v = car.hl + c * long + s * wide;
    _exit[0] = u - _in.u; _exit[1] = u + _in.u; _exit[2] = v - _in.v; _exit[3] = v + _in.v;
    return Math.min(_exit[0], _exit[1], _exit[2], _exit[3]) > 0;
  }

  /** How deep in a wall, or else in a bench or a post, somebody lying there would be, from head to foot. `walls`: only walls and water count. */
  cramped(x, z, yaw, long, walls) {
    const s = Math.sin(yaw) * long * 0.75, c = Math.cos(yaw) * long * 0.75;
    if (walls) return this.walled(x, z) || this.walled(x + s, z + c) || this.walled(x - s, z - c) ? 9 : 0;
    return Math.max(this.pressed(x, z), this.pressed(x + s, z + c), this.pressed(x - s, z - c));
  }

  /**
   * Slides whatever is under the vehicle out from there: the shortest way, so that they are pushed along by it, and off to one side while it moves.
   * `it` keeps the way chosen. How far it has gone this frame is left in _slid, and whether it is still under returned.
   */
  shove(it, dt, x, z, yaw, long, wide) {
    _slid.set(0, 0, 0);
    if (!this.under(x, z, yaw, long, wide)) { it.exit = -1; return false; }
    const car = this.car, s = Math.sin(car.yaw), c = Math.cos(car.yaw), moving = car.speed > 0.7;
    const wayX = (i) => (i === 0 ? c : i === 1 ? -c : i === 2 ? s : -s), wayZ = (i) => (i === 0 ? -s : i === 1 ? s : i === 2 ? c : -c);
    if (!(it.exit >= 0) && !(it.tried > this.t)) {
      const a = _exit[0], b = _exit[1], f = _exit[2], g = _exit[3], costs = [a, b, f, g], far = [a, b, f, g];
      it.exit = -1;
      for (let tries = 0; tries < 8 && it.exit < 0; tries++) { // clear of everything, or if there is no such way, of walls
        it.walls = tries > 3;
        if (tries === 4) { costs[0] = a; costs[1] = b; costs[2] = f; costs[3] = g; }
        const held = this.cramped(x, z, yaw, long, it.walls);
        const i = costs.indexOf(Math.min(...costs)), dx = wayX(i), dz = wayZ(i);
        let free = true, was = held;
        for (let d = Math.min(0.3, far[i]); free; d = Math.min(far[i], d + 0.3)) {
          const now = this.cramped(x + dx * d, z + dz * d, yaw, long, it.walls);
          free = now < 0.001 || now < was;
          was = now;
          if (d >= far[i]) break;
        }
        if (free) it.exit = i; else costs[i] = Infinity;
      }
      if (it.exit < 0) it.tried = this.t + 0.15;
      this.under(x, z, yaw, long, wide);
    }
    if (!(it.exit >= 0)) return true;
    const i = it.exit, deep = _exit[i] + 0.02, far = Math.min(deep, Math.max(0.45, car.speed * dt * 1.6 + 12 * dt)), held = this.cramped(x, z, yaw, long, it.walls);
    let dx = wayX(i) * far, dz = wayZ(i) * far, now = this.cramped(x + dx, z + dz, yaw, long, it.walls);
    if (now > 0.001 && now >= held) { it.exit = -1; return true; }
    if (moving && i > 1) { // off the bumper by and by, to the nearer side
      const side = (_exit[0] < _exit[1] ? 0 : 1), off = Math.min(2.5, car.speed * 0.4) * dt, ax = dx + wayX(side) * off, az = dz + wayZ(side) * off;
      now = this.cramped(x + ax, z + az, yaw, long, it.walls);
      if (now < 0.001 || now < held) { dx = ax; dz = az; }
    }
    _slid.set(dx, 0, dz);
    if (deep <= far) it.exit = -1; // clear: the shortest way is looked for afresh next time
    return deep > far;
  }

  /** The same for a scooter on its side. */
  shoveBike(P, dt) {
    const O = P.off, flat = Math.abs(Math.sin(O.roll)), aside = -Math.sign(O.roll) * 0.63 * flat; // it lies all to one side of its wheels
    this.shove(O, dt, P.x + Math.cos(O.yaw) * aside, P.z - Math.sin(O.yaw) * aside, O.yaw, 1.05, 0.37 + 0.34 * flat);
    if (!_slid.x && !_slid.z) return;
    P.x += _slid.x; P.z += _slid.z;
    O.x = P.x; O.z = P.z; O.x0 += _slid.x; O.z0 += _slid.z;
    if (P.axis === 'x') { P.s = P.x; P.skew = P.z - P.line; } else { P.s = P.z; P.skew = P.x - P.line; }
    if (P.shy?.stage === 'lift' || P.shy?.stage === 'mount') { P.shy.x += _slid.x; P.shy.z += _slid.z; }
  }

  /** Whether the straight way from one place to another leads through the vehicle. */
  crosses(x0, z0, x1, z1) {
    const car = this.car, c = Math.cos(car.yaw), s = Math.sin(car.yaw), u = (x0 - car.x) * c - (z0 - car.z) * s, v = (x0 - car.x) * s + (z0 - car.z) * c;
    const du = (x1 - x0) * c - (z1 - z0) * s, dv = (x1 - x0) * s + (z1 - z0) * c, w = car.hw + 0.4, l = car.hl + 0.4;
    let from = 0, to = 1;
    if (Math.abs(du) < 1e-6) { if (Math.abs(u) >= w) return false; } else { const a = (-w - u) / du, b = (w - u) / du; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
    if (Math.abs(dv) < 1e-6) { if (Math.abs(v) >= l) return false; } else { const a = (-l - v) / dv, b = (l - v) / dv; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
    return to - from > 1e-4;
  }

  /** The corner of the vehicle to make for on the way from (x0, z0) to (x1, z1), into _way; false if it is not in the way. */
  round(x0, z0, x1, z1) {
    if (!this.blocking || Math.hypot(x0 - this.car.x, z0 - this.car.z) > 14 || !this.crosses(x0, z0, x1, z1)) return false;
    const car = this.car, c = Math.cos(car.yaw), s = Math.sin(car.yaw), w = car.hw + 0.5, l = car.hl + 0.5;
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const u = i === 0 || i === 3 ? w : -w, v = i < 2 ? l : -l, x = car.x + u * c + v * s, z = car.z - u * s + v * c;
      if (this.crosses(x0, z0, x, z) || this.pressed(x, z) > 0) continue;
      let on = Math.hypot(x1 - x, z1 - z);
      if (this.crosses(x, z, x1, z1)) { // and by way of the next one
        on = Infinity;
        for (const [a, b] of [[-u, v], [u, -v]]) { const nx = car.x + a * c + b * s, nz = car.z - a * s + b * c; on = Math.min(on, Math.hypot(nx - x, nz - z) + Math.hypot(x1 - nx, z1 - nz)); }
      }
      const all = Math.hypot(x - x0, z - z0) + on;
      if (all < best) { best = all; _way.x = x; _way.z = z; }
    }
    return best < Infinity;
  }

  /** Whether it is coming at (x, z), or standing on it. */
  threatened(x, z) {
    const car = this.car;
    if (!car?.on || car.speed < 0.7) return this.boxed(x, z, 0.36) > 0;
    const { gap, need } = this.sized(car, x, z);
    return need > -0.3 && gap > -2 * car.ahead - 0.6 && gap < Math.max(0.6, car.speed * 1.7);
  }

  notice(P, car) {
    const { gap, side, need } = this.sized(car, P.atX, P.atZ), S = P.shy;
    if (gap < -2 * car.ahead - 0.2 || need < -0.9) return;
    const time = Math.max(0, gap) / car.speed, by = side >= 0 ? 1 : -1;
    if (P.act === 'ride' && !P.off) { // those on two wheels pull over a little, if they are moving
      if (need > 0 && time < 1.5 && gap > 0 && this.t - (P.shied ?? -9) > 1.2) {
        P.shied = this.t;
        const x = car.uz * by, z = -car.ux * by, over = P.axis === 'x' ? z : x;
        if (Math.abs(over) > 0.6 && this.open(P.atX, P.atZ, x, z, 1.1) > 1) { P.bend = Math.sign(over) * 0.9; P.bent = 1.6; }
      }
      return;
    }
    if (S?.stage === 'dodge') { // it has turned after them: further, and faster
      if (need > 0 && S.side === by && S.left > 0 && S.left < need + 0.2) { S.left = need + 0.3; S.pace = clamp(S.left / Math.max(0.2, time - 0.1), S.pace, 5); }
      return;
    }
    if (S && (S.stage === 'dust' || S.stage === 'mount')) return;
    if (this.t - (P.shied ?? -9) < 0.3) return;
    const seen = 1.15 + 0.45 * hash(P, 1);
    if (need > 0 ? time > seen && gap > 1.5 : S || time > 0.9 || car.speed < 4 || !STEPS.has(P.act) || this.t - (P.shied ?? -9) < 5 || !this.paved(P.atX, P.atZ)) return;
    P.shied = this.t;
    // the nearer side, unless there is no room there and there is time for the other
    const x = car.uz * by, z = -car.ux * by, near = need > 0 ? need + 0.35 + hash(P, 2) * 0.4 : 0.55;
    let far = this.open(P.atX, P.atZ, x, z, near), way = by;
    if (need > 0 && far < need) {
      const round = near + 2 * Math.abs(side), other = this.open(P.atX, P.atZ, -x, -z, round);
      if (other >= round - 0.35 && round / Math.max(0.2, time) < 5.5) { far = other; way = -by; }
    }
    this.startle(P, far > 0.15 ? 'dodge' : 'look');
    const N = P.shy;
    N.side = way; N.dx = x * way * by; N.dz = z * way * by; N.left = N.far = far;
    N.pace = need > 0 ? clamp(far / Math.max(0.2, time - 0.12), 1.4, 5) : 1.1;
    N.wait = time > 0.8 ? hash(P, 3) * 0.12 : 0; N.hold = 0.7 + hash(P, 4) * 0.9;
    N.gasp = need > 0 && time < 0.6;
  }

  /** On the pavement or beyond it, not on a road. */
  paved(x, z) {
    const { PITCH, HALF, ROAD } = this.o;
    const off = (v) => Math.abs(v + HALF - Math.round((v + HALF) / PITCH) * PITCH);
    return off(x) > ROAD / 2 && off(z) > ROAD / 2;
  }

  /** How deep in something solid (or over water) somebody at (x, z) would be; 0 is clear. */
  pressed(x, z) {
    const { PITCH, HALF, ROAD } = this.o;
    if (this.o.deck(x, z) > 0.02) return Math.abs(z + HALF - Math.round((z + HALF) / PITCH) * PITCH) < ROAD / 2 - 0.8 ? 0 : 9; // on a bridge, between its rails
    if (this.o.blocked?.(x, z)) return 9;
    const solids = this.life.o.solids, movers = solids.movers;
    solids.movers = NOBODY;
    solids.push(_low.set(x, 0, z), 0.24, 0.05, 1.8);
    solids.movers = movers;
    return Math.hypot(_low.x - x, _low.z - z);
  }

  /** How many metres somebody can go from (x, z) that way, at most `far`, before something stands in the way. */
  open(x, z, dx, dz, far) {
    let held = this.pressed(x, z), at = 0; // whoever sits is in the chair to begin with
    while (at < far) {
      const next = Math.min(far, at + 0.25), now = this.pressed(x + dx * next, z + dz * next);
      if (now > 0.001 && now >= held) break;
      held = now; at = next;
    }
    return at;
  }

  /** Moves whoever is out of their routine a step, if there is room; not into the vehicle either. */
  step(S, dx, dz, far) {
    const x = S.x + dx * far, z = S.z + dz * far, now = this.pressed(x, z), inside = this.boxed(x, z, 0.3);
    if ((now > 0.001 && now >= this.pressed(S.x, S.z)) || (inside > 0.001 && inside >= this.boxed(S.x, S.z, 0.3))) return false;
    S.x = x; S.z = z;
    return true;
  }

  /** The way nearest to (dx, dz) with room for `far` metres, or for as many as there are. Left in S. */
  choose(S, dx, dz, far) {
    let best = -1;
    for (const a of WAYS) {
      const c = Math.cos(a), s = Math.sin(a), x = dx * c + dz * s, z = dz * c - dx * s, open = this.blocking && this.crosses(S.x, S.z, S.x + x * far, S.z + z * far) ? 0 : this.open(S.x, S.z, x, z, far);
      if (open <= best + 0.3) continue;
      best = open; S.dx = x; S.dz = z; S.left = S.far = open;
      if (open >= far) break;
    }
  }

  /** How somebody looks at this moment, kept so that what comes next starts from there. */
  catch(P) {
    if (P.soft && this.frame - P.softAt <= 1) return;
    const pose = this.pose, L = P.look || this.look(P);
    this.routine(P, 0, this.clock || 0, pose);
    if (P.meet) this.photographing(P, 0, pose);
    else if (P.flee?.t > 0) this.run(P, 0, pose);
    else if (!P.off) this.hold(P, pose, L, P.scale * (P.act === 'ride' ? 1 : L.tall), P.scale * L.wide);
    noted(pose, P.soft = P.softer ??= new Float64Array(WHOLE));
    P.soft[YAW] = P.faced ?? pose.yaw;
    P.softAt = this.frame;
  }

  /** Takes somebody out of their routine, from where they are. */
  startle(P, stage) {
    this.catch(P);
    if (P.meet) { P.meet = null; this.figures.redress(P); }
    if (!P.shy) {
      P.shy = P.nerves ??= nervous();
      P.shy.x = P.atX; P.shy.z = P.atZ; P.shy.yaw = P.soft[YAW];
      this.untie(P);
    }
    const S = P.shy;
    S.stage = stage; S.t = S.wait = S.left = 0; S.gasp = false;
    if (!(P.flee?.t > 0)) P.flee = WARY;
  }

  /** The dog stays where it is, and comes after them. */
  untie(P) {
    if (!P.coat) return;
    const yaw = P.soft[YAW], sin = Math.sin(yaw), cos = Math.cos(yaw), pup = P.pup ??= { x: 0, z: 0, yaw: 0 };
    pup.x = P.atX + 0.45 * cos + 1.15 * sin; pup.z = P.atZ - 0.45 * sin + 1.15 * cos; pup.yaw = yaw;
  }

  /** Upright, with nothing to do. */
  plain(pose) {
    this.still(pose);
    pose.y = pose.lean = pose.nod = 0;
    pose.hip[0] = pose.hip[1] = 0; pose.knee[0] = pose.knee[1] = 0.05;
    pose.arm[0] = pose.arm[1] = -0.05; pose.elbow[0] = pose.elbow[1] = -0.25;
  }

  /** Out of the routine: getting clear, looking after the vehicle, dusting themselves off, and back to what they did. */
  astray(P, dt, pose) {
    const S = P.shy;
    if (S.stage !== 'mount' && S.stage !== 'lift' && this.blocking) { // nudged aside by it
      this.shove(S, dt, S.x, S.z, 0, 0.26, 0.26);
      S.x += _slid.x; S.z += _slid.z;
    }
    const car = this.car, homeX = pose.x, homeZ = pose.z, homeYaw = pose.yaw, homeY = pose.y;
    if (S.stage === 'mount') { // on to the scooter again; the pose is already the rider's
      S.t += dt;
      const k = smooth(S.t / 0.6);
      pose.x = S.x + (homeX - S.x) * k; pose.z = S.z + (homeZ - S.z) * k;
      pose.y += Math.sin(k * Math.PI) * 0.12;
      if (S.t >= 0.6) { P.shy = P.flee = P.off = null; P.going = 0; }
      return;
    }
    S.t += dt;
    if (P.flee && P.flee !== WARY && S.stage !== 'dodge' && S.stage !== 'dust') { // shots: that matters more
      if (P.flee.t > 0) {
        P.flee.t -= dt;
        if (S.stage !== 'away' || S.pace !== 4.2) { S.stage = 'away'; S.wait = 0; S.pace = 4.2; this.choose(S, P.flee.dx, P.flee.dz, 6); }
        else if (S.left <= 0) this.choose(S, P.flee.dx, P.flee.dz, 6);
      } else { P.flee = null; S.left = 0; }
    }
    this.plain(pose);
    if (P.off) pose.y = (P.floor = this.o.deck(S.x, S.z)) / P.scale;
    const near = car && Math.hypot(car.x - S.x, car.z - S.z) < 30, facing = near ? Math.atan2(car.x - S.x, car.z - S.z) : S.yaw;
    if (S.stage === 'dodge') {
      if (S.t > S.wait) {
        if (P.flee === null) P.flee = WARY;
        const t = S.t - S.wait, leap = S.pace > 2.9, k = S.far > 0 ? clamp(1 - S.left / S.far, 0, 1) : 1;
        const far = Math.min(S.left, S.pace * Math.min(1, 0.4 + t * 5) * (S.left < 0.35 ? 0.55 : 1) * dt);
        if (far > 0 && this.step(S, S.dx, S.dz, far)) S.left -= far; else if (dt > 0) S.left = 0;
        // which way that is, as they see it themselves
        const yaw = P.soft ? P.soft[YAW] : S.yaw, aside = S.dx * Math.cos(yaw) - S.dz * Math.sin(yaw), on = S.dx * Math.sin(yaw) + S.dz * Math.cos(yaw);
        const ph = t * (leap ? 8 : 5 + S.pace * 2.2), room = P.look?.skirt ? 0.6 : 1;
        for (let j = 0; j < 2; j++) {
          const g = ph + j * Math.PI, lead = (j ? 1 : -1) * aside > 0;
          pose.splay[j] = 0.05 + Math.abs(aside) * room * (leap ? (lead ? 0.42 : 0.22) : Math.max(0, Math.sin(ph)) * 0.3);
          pose.hip[j] = -Math.sin(g) * 0.45 * on * room - (leap ? 0.25 : 0.05); pose.knee[j] = (leap ? 0.55 : 0.12) + Math.max(0, Math.cos(g)) * 0.45 * room;
          pose.arm[j] = leap ? -0.9 : -0.35; pose.elbow[j] = leap ? -1.1 : -0.9; pose.out[j] = leap ? 0.6 : 0.3;
        }
        pose.sway = -aside * (leap ? 0.2 : 0.09); pose.lean = leap ? 0.08 : 0.03;
        if (leap) pose.y += Math.sin(k * Math.PI) * 0.14;
      }
      S.yaw = facing;
      if (S.left <= 0) { S.stage = 'look'; S.t = 0; }
    } else if (S.stage === 'look') {
      if (near) S.yaw = facing;
      this.stance(P, pose, this.t + P.offset);
      if (S.gasp && S.t < 1.3) { // hands to the mouth
        for (let j = 0; j < 2; j++) { pose.arm[j] = -0.95; pose.elbow[j] = -2.15; pose.cross[j] = 0.55; pose.out[j] = 0.1; }
        pose.lean = -0.07; pose.turn = pose.twist = 0; pose.nod = 0.05;
      }
      const taken = S.t > S.hold && (P.off ? car?.on && car.speed > 0.7 && this.threatened(P.x, P.z) : this.threatened(homeX, homeZ) || (!!P.half && car?.speed < 0.7 && this.boxed(homeX + Math.sin(homeYaw) * 0.5, homeZ + Math.cos(homeYaw) * 0.5, 0.3) > 0));
      if (taken && P.half && car.speed < 0.7) { // it stands on their way: on from beyond it
        for (let k = 0; k < 24; k++) {
          P.s = (P.s + P.dir * 0.4 + P.half * 8) % (P.half * 8);
          const p = lapAt(P.half, P.s, P.veer);
          const x = P.cx + p.x, z = P.cz + p.z;
          if (!this.threatened(x, z) && this.boxed(x + p.dx * P.dir * 0.5, z + p.dz * P.dir * 0.5, 0.3) <= 0) break;
        }
      }
      if (S.t > S.hold && !taken) {
        S.stage = P.off ? 'bike' : 'back'; S.t = S.stuck = 0; S.best = Infinity; P.flee = null;
      }
    } else if (S.stage === 'dust') { // hands down the front of their clothes, one after the other, then a look round
      const k = Math.min(1, S.t / 0.3) * (1 - smooth((S.t - 1.5) / 0.4)), pat = S.t * 9;
      pose.lean = 0.34 * k; pose.nod = 0.35 * k;
      for (let j = 0; j < 2; j++) {
        pose.arm[j] += (-0.42 + Math.sin(pat + j * Math.PI) * 0.22) * k; pose.elbow[j] -= (0.25 + Math.max(0, Math.sin(pat + j * Math.PI)) * 0.35) * k; pose.cross[j] = 0.2 * k;
      }
      pose.turn = Math.sin(clamp((S.t - 1.3) / 0.9, 0, 1) * Math.PI) * 0.7;
      if (S.t > 2.1) {
        if (P.off) { S.stage = 'look'; S.t = 0; S.hold = 0.2; } else { // off, with their back to it
          let dx = near ? S.x - car.x : Math.sin(S.yaw), dz = near ? S.z - car.z : Math.cos(S.yaw);
          const d = Math.hypot(dx, dz) || 1;
          dx /= d; dz /= d;
          S.stage = 'away'; S.t = S.wait = 0; S.pace = 2.1; this.choose(S, dx, dz, 4 + hash(P, 5) * 2);
          P.flee = null;
        }
      }
    } else if (S.stage === 'away') {
      if (S.t < S.wait) S.yaw = facing;
      else if (S.left > 0) {
        const far = Math.min(S.left, S.pace * Math.min(1, 0.3 + (S.t - S.wait) * 2.5) * dt);
        S.yaw = Math.atan2(S.dx, S.dz);
        if (this.step(S, S.dx, S.dz, far)) S.left -= far; else if (dt > 0) S.left = 0;
        this.gait(P, pose, S.pace, S.pace > 2.6);
      }
      if (S.left <= 0 && !(P.flee?.t > 0)) {
        if (P.half) P.s = roundAt(P.half, S.x - P.cx, S.z - P.cz); // on from the nearest point of their way
        S.stage = 'look'; S.t = 0; S.gasp = false; S.hold = 0.5 + hash(P, 6);
      }
    } else { // on the way back, or to the scooter
      const bike = S.stage === 'bike', side = P.off?.side;
      let x = homeX, z = homeZ, detour = false;
      if (bike) { // from the side of its wheels, unless the vehicle stands there
        const c = Math.cos(P.off.yaw) * side, s = Math.sin(P.off.yaw) * side, out = this.boxed(P.x + c * 0.72, P.z - s * 0.72, 0.36) > 0 ? -1.6 : 0.72;
        x = P.x + c * out; z = P.z - s * out;
      }
      if (S.stage !== 'lift' && this.round(S.x, S.z, x, z)) { x = _way.x; z = _way.z; detour = true; }
      const dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz), pace = P.act === 'cross' ? 2.2 : 1.6;
      if (S.stage === 'lift') {
        const k = smooth(S.t / 1.1), O = P.off;
        O.roll = O.side * SPRAWL * (1 - k); O.yaw = O.from + wrap(O.to - O.from) * k;
        S.yaw = Math.atan2(P.x - S.x, P.z - S.z);
        const bend = 1 - smooth((S.t - 0.35) / 0.75);
        pose.lean = 0.12 + 0.75 * bend; pose.hip[0] = pose.hip[1] = -0.3 * bend; pose.knee[0] = pose.knee[1] = 0.05 + 0.55 * bend; pose.y -= 0.05 * bend;
        for (let j = 0; j < 2; j++) { pose.arm[j] = -0.75 - 0.35 * bend; pose.elbow[j] = -0.5 + 0.3 * bend; }
        if (S.t >= 1.1) { S.stage = 'mount'; S.t = 0; }
      } else if (d <= Math.max(0.03, pace * dt)) {
        S.x = x; S.z = z;
        if (detour) S.best = Infinity; else if (bike) { S.stage = 'lift'; S.t = 0; } else { // there: the routine takes over
          P.shy = P.flee = null;
          pose.x = x; pose.z = z; pose.y = homeY; pose.yaw = homeYaw;
          return;
        }
      } else if (dt > 0) {
        if (d < S.best - 0.05) { S.best = d; S.stuck = 0; } else S.stuck += dt;
        const far = pace * Math.min(1, 0.3 + S.t * 2) * dt, ux = dx / d, uz = dz / d;
        let gone = false;
        if ((S.stuck < 1.5 && d > 0.6) || detour) for (const a of ROUND) { // round whatever stands there
          const c = Math.cos(a), s = Math.sin(a), vx = ux * c + uz * s, vz = uz * c - ux * s;
          if (!(gone = this.step(S, vx, vz, far))) continue;
          S.yaw = Math.atan2(vx, vz);
          break;
        }
        if (!gone && this.boxed(S.x + ux * far, S.z + uz * far, 0.3) <= 0 && (!detour || S.stuck > 1.5)) { S.x += ux * far; S.z += uz * far; S.yaw = Math.atan2(ux, uz); gone = true; } // no way round: a squeeze
        if (gone) this.gait(P, pose, pace, false);
        else if (S.stuck > 1.5) { // the vehicle is in the way: later, or from here
          if (P.half) P.s = roundAt(P.half, S.x - P.cx, S.z - P.cz);
          S.stage = 'look'; S.t = 0; S.gasp = false; S.hold = 1.5;
        }
      }
    }
    pose.x = S.x; pose.z = S.z; pose.yaw = S.yaw;
  }

  /** Lets nobody's limbs jump from what they did to what they do now. */
  soften(P, dt, pose) {
    const a = P.soft, anew = this.frame - P.softAt > 1;
    P.softAt = this.frame;
    if (P.down || anew) { noted(pose, a); P.loose = 0; if (!P.down && !P.shy) P.soft = null; return; }
    P.loose = P.shy ? 0 : (P.loose || 0) + dt;
    const gain = 1 - Math.exp(-dt * (13 + P.loose * 45)), most = RUSH * dt;
    noted(pose, _now);
    for (let c = 0; c < WHOLE; c++) a[c] += clamp((c === YAW ? wrap(_now[c] - a[c]) : _now[c] - a[c]) * gain, -most, most);
    if (P.act === 'sit') a[0] = -0.446 * (1 - Math.cos(Math.max(0, Math.min(-a[HIPS], -a[HIPS + 1])))); // the feet stay on the ground as they rise
    taken(pose, a);
    if (P.loose > 1.2) P.soft = null;
  }

  /**
   * The vehicle has touched P at that many metres a second. They are thrown, lie there a while, get up
   * and hurry off. False if they were down already.
   */
  knock(P, vx, vz) {
    if (P.down || P.idle) return false;
    this.catch(P);
    if (P.meet) { P.meet = null; this.figures.redress(P); }
    this.untie(P);
    const speed = Math.hypot(vx, vz) || 1, ux = vx / speed, uz = vz / speed, car = this.car;
    const beside = car?.on ? (P.atX - car.x) * uz - (P.atZ - car.z) * ux : hash(P, 7) - 0.5, by = beside >= 0 ? 1 : -1;
    // out of its path altogether, to the nearer side if there is room, and some way ahead
    const far = clamp(0.7 + speed * 0.3, 1.2, 5);
    let x = P.atX, z = P.atZ, dx = ux, dz = uz, open = -1, way = by;
    for (const side of [by, -by, 0]) {
      const aside = side ? clamp((car?.on ? car.wide : 0.6) + SPREAD + 0.35 - side * Math.abs(beside) * by, 0.5, 3.6) : 0, on = Math.sqrt(Math.max(0.3, far * far - aside * aside)), all = Math.hypot(aside, on);
      const wx = (ux * on + uz * side * aside) / all, wz = (uz * on - ux * side * aside) / all, free = this.open(P.atX, P.atZ, wx, wz, all);
      if (free > open + 0.3) { open = free; dx = wx; dz = wz; way = side; }
      if (free >= all * 0.95) break;
    }
    x += dx * open; z += dz * open;
    // they lie nearly along its way, or whichever way there is room to
    let yaw = Math.atan2(ux, uz) + way * 0.22, best = -1;
    for (const a of WAYS) {
      const s = Math.sin(yaw + a), c = Math.cos(yaw + a), room = this.open(x, z, s, c, 0.8) + this.open(x, z, -s, -c, 0.8);
      if (room > best + 0.2) { best = room; dx = a; }
      if (room >= 1.6) break;
    }
    yaw += dx;
    const from = P.soft[YAW], spin = wrap(from - yaw), back = Math.abs(spin) > 1.7 || (Math.abs(spin) > 1.2 && hash(P, 8) < 0.5);
    const L = P.look || this.look(P), tall = P.scale * (P.act === 'ride' ? 1 : L.tall), wide = P.scale * L.wide, start = new Float64Array(P.soft);
    taken(this.pose, start);
    const floor = P.act === 'ride' ? P.floor || 0 : 0, land = this.o.deck(x, z);
    P.down = {
      knock: true, t: 0, x, z, yaw, px: P.atX, pz: P.atZ, rx: x - P.atX, rz: z - P.atZ, from: start, spin0: spin, spin1: back ? (spin < 0 ? -Math.PI : Math.PI) : 0, back,
      hand: hash(P, this.t) < 0.5 ? 1 : 0, fly: 0.5 + open * 0.045, hop: clamp(0.08 + speed * 0.045, 0.15, 0.85), rest: 5 + Math.random() * 1.6, floor0: floor, floor: land,
      lift: start[0] * P.scale - floor + 0.93 * tall - depth(this.pose, 0, spin, tall, wide), bow: 0, spin, high: 0, gone: 0, bag: 0, exit: -1, tried: 0, walls: false,
    };
    P.shy = P.flee = null;
    if (P.act === 'ride' && !P.off) { // the scooter goes its own way, not so far
      const on = Math.min(1.4, speed * 0.1), aside = clamp((car?.on ? car.wide : 0.6) + 0.55 - Math.abs(beside), 0.2, 2.4), all = Math.hypot(on, aside);
      const wx = (ux * on + uz * by * aside) / all, wz = (uz * on - ux * by * aside) / all, slid = this.open(P.x, P.z, wx, wz, all), turned = by * (0.3 + hash(P, 9) * 0.5);
      const lane = P.axis === 'z' ? (P.dir > 0 ? 0 : Math.PI) : P.dir * Math.PI / 2;
      P.off = { x: P.x, z: P.z, x0: P.x, z0: P.z, dx: wx * slid, dz: wz * slid, exit: -1, tried: 0, t: 0, to: lane, from: from + turned, yaw: from, roll: 0, side: (Math.cos(from) * uz - Math.sin(from) * -ux) * by > 0 ? -1 : 1 };
      P.skew ||= 0;
    }
    this.gasp(P);
    return true;
  }

  /** Those who saw it: the nearest get away from there, others stand and stare. */
  gasp(who) {
    for (const P of this.drawn) {
      const dx = P.atX - who.atX, dz = P.atZ - who.atZ;
      if (Math.abs(dx) > 10 || Math.abs(dz) > 10 || P === who || P.down || P.idle || P.act === 'ride' || P.flee?.t > 0 || P.shy) continue;
      const d = Math.hypot(dx, dz);
      if (d > 10 || (d > 2.6 && !STEPS.has(P.act))) continue;
      const run = d < 4.5;
      this.startle(P, run ? 'away' : 'look');
      const S = P.shy;
      S.gasp = true; S.wait = 0.1 + Math.random() * 0.25; S.hold = 1.6 + Math.random() * 1.4; S.pace = 3;
      if (run) this.choose(S, d > 0.05 ? dx / d : 1, d > 0.05 ? dz / d : 0, 2.6 + Math.random() * 1.8);
      else S.yaw = Math.atan2(-dx, -dz);
    }
  }

  /** Thrown, lying there, and up again by way of hands and knees. */
  tumble(P, dt, pose) {
    const d = P.down, L = P.look || this.look(P), tall = P.scale * (P.act === 'ride' ? 1 : L.tall), wide = P.scale * L.wide;
    d.t += dt;
    const t = d.t, half = d.fly * 0.5, up = d.fly + d.rest, rise = d.back ? FROM_BACK : FROM_FRONT, flat = rise[0][1], end = up + rise[rise.length - 1][0];
    const fell = clamp(t / d.fly, 0, 1), slid = clamp(t / (d.fly + 0.3), 0, 1), gone = 1 - (1 - slid) ** 2;
    let go = 0;
    d.bow = LYING * smooth(fell); d.spin = d.spin0 + (d.spin1 - d.spin0) * smooth(fell);
    if (t < half) between(pose, d.from, FLAIL, t / half, d.hand, true);
    else if (t < up) {
      between(pose, FLAIL, flat, clamp((t - half) / (half + 0.12), 0, 1), d.hand);
      const s = t - d.fly - 0.5; // breathing, and coming to
      if (s > 0) { const w = Math.min(1, s, (up - t) * 2); _now[2] += Math.sin(s * 2.4) * 0.015 * w; _now[6] *= 1 - 0.5 * w * smooth(Math.sin(s * 0.9)); _now[HIPS + 3] += 0.25 * w * smooth(Math.sin(s * 1.1)); }
    } else {
      const s = Math.min(t, end) - up;
      let i = 0;
      while (i + 2 < rise.length && rise[i + 1][0] <= s) i++;
      const [t0, a] = rise[i], [t1, b] = rise[i + 1], w = between(pose, a, b, (s - t0) / (t1 - t0), d.hand);
      d.bow = a[BOW] + (b[BOW] - a[BOW]) * w; go = a[GO] + (b[GO] - a[GO]) * w;
      d.spin = d.spin1 * (1 - smooth(s / ROLLED));
    }
    _now[0] = 0; _now[YAW] = d.yaw;
    taken(pose, _now);
    const floor = d.floor0 + (d.floor - d.floor0) * fell;
    { // on along their flight, unless they were pushed off it to where there is a wall
      const share = d.gone < 1 ? (gone - d.gone) / (1 - d.gone) : 0, x = d.px + d.rx * share, z = d.pz + d.rz * share;
      d.gone = gone;
      if (share > 0 && this.blocking && this.walled(x, z) && !this.walled(d.px, d.pz)) d.rx = d.rz = 0;
      else { d.px = x; d.pz = z; d.rx *= 1 - share; d.rz *= 1 - share; }
    }
    if (this.blocking) { // out from under the vehicle, and nobody gets up as long as they are not
      const flat = Math.sin(d.bow), sin = Math.sin(d.yaw) * go * P.scale, cos = Math.cos(d.yaw) * go * P.scale;
      const caught = this.shove(d, dt, d.px + sin, d.pz + cos, d.yaw, (0.3 + 0.7 * flat) * P.scale, 0.3 + (SPREAD - 0.3) * flat), far = Math.hypot(_slid.x, _slid.z);
      if (far > 0) { // so much less of their flight is left that way, and none of it back
        const ux = _slid.x / far, uz = _slid.z / far, on = Math.min(far, d.rx * ux + d.rz * uz);
        d.px += _slid.x; d.pz += _slid.z;
        d.rx -= ux * on; d.rz -= uz * on;
        d.floor = this.o.deck(d.px, d.pz);
      }
      if (far > 0 && fell >= 1) d.yaw += clamp(turnedOver(this.car.yaw - d.yaw), -2.5 * dt, 2.5 * dt);
      if (caught && t < up) d.t = Math.min(d.t, up - 0.1);
      pose.yaw = d.yaw;
    }
    d.x = d.px + d.rx; d.z = d.pz + d.rz;
    pose.x = d.px + Math.sin(d.yaw) * go * P.scale; pose.z = d.pz + Math.cos(d.yaw) * go * P.scale;
    pose.y = floor / P.scale; pose.tip = 0;
    d.high = floor + depth(pose, d.bow, d.spin, tall, wide) + d.lift * (1 - smooth(fell)) + d.hop * 4 * fell * (1 - fell);
    d.ground = floor;
    d.bag = Math.min(smooth(t / 0.4), smooth((end - t - 1.2) / 0.5)); // dropped, and picked up on the way
    const O = P.off;
    if (O && O.t < 0.7) {
      O.t += dt;
      const k = clamp(O.t / 0.7, 0, 1), e = 1 - (1 - k) ** 2;
      O.roll = O.side * SPRAWL * smooth(k * 1.3); O.yaw = O.to + (O.from - O.to) * e;
      const x = O.x0 + O.dx * e, z = O.z0 + O.dz * e;
      if (P.axis === 'x') { P.s = x; P.skew = z - P.line; } else { P.s = z; P.skew = x - P.line; }
      P.x = O.x = x; P.z = O.z = z;
    }
    if (t < end) return;
    P.down = P.meet = null;
    P.shy = P.nerves ??= nervous();
    const S = P.shy;
    S.stage = 'dust'; S.t = S.left = S.wait = 0; S.x = pose.x; S.z = pose.z; S.yaw = d.yaw; S.gasp = false;
    P.flee = WARY;
  }

  /** Everyone up and about who is inside that box, { x, z, yaw, hw, hl, y0, y1 }, put into `out`, which is returned. */
  touching(box, out) {
    const cos = Math.cos(box.yaw), sin = Math.sin(box.yaw), reach = Math.hypot(box.hw, box.hl) + 1.2;
    out.length = 0;
    for (const P of this.drawn) {
      const dx = P.atX - box.x, dz = P.atZ - box.z;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach || P.down || P.idle) continue;
      const low = P.act === 'sit' && !P.shy ? 0 : P.atY;
      if (low > box.y1 || low + 1.7 * P.scale < box.y0) continue;
      // a rider is as long as what they ride
      const long = P.act === 'ride' && !P.off ? 0.6 : 0, ax = P.axis === 'x' ? long : 0, az = long - ax;
      for (let k = long ? -1 : 0; k <= (long ? 1 : 0); k++) {
        const x = dx + ax * k, z = dz + az * k, u = Math.max(0, Math.abs(x * cos - z * sin) - box.hw), v = Math.max(0, Math.abs(x * sin + z * cos) - box.hl);
        if (u * u + v * v < 0.0625) { out.push(P); break; }
      }
    }
    return out;
  }

  /** How much there is to draw people to the block centred at (x, z): 0 is nobody, 1 a market street. */
  pull(x, z, kind) {
    if (kind !== 'town' && kind !== 'park') return 0;
    // the squares and parks, round the metro station, along the fruit carts
    return kind === 'park' || Math.hypot(x, z + 260) < 120 || this.life.o.stalls?.(x, z).length ? 1 : 0.55;
  }

  /** The ways across a park's green: loops clear of every tree, bench, stall and standing group. Worked out on the first visits, each until `until`; returns those found so far. */
  walks(cx, cz, until = Infinity) {
    const key = `${cx},${cz}`;
    let it = this.loops.get(key);
    if (!it) this.loops.set(key, it = { list: [], k: 0, rng: mulberry32(cx * 73 + cz * 151), middle: this.life.middle(cx, cz), still: this.life.people.filter((P) => Math.abs(P.x - cx) < 40 && Math.abs(P.z - cz) < 40) });
    const { list, rng, middle, still } = it;
    for (; it.k < 60 && list.length < 7 && performance.now() < until; it.k++) {
      const { k } = it;
      const half = 3 + rng() * 22, x = cx + (rng() * 2 - 1) * (33.5 - half), z = cz + (rng() * 2 - 1) * (33.5 - half);
      let free = true;
      for (let s = 0; free && s < half * 8; s += 0.9) {
        const p = lapAt(half, s), px = x + p.x, pz = z + p.z;
        free = Math.max(Math.abs(px - cx), Math.abs(pz - cz)) > middle && !still.some((P) => Math.abs(P.x - px) < 0.7 && Math.abs(P.z - pz) < 0.7) && this.life.clear(px, pz, 0.35);
      }
      if (free) list.push({ cx: x, cz: z, half, dir: k % 2 ? 1 : -1 });
    }
    return list;
  }

  /** The streets the player looks along: the middle of each, or null for none that way. From a roof, or in a square, they see all round. */
  streets(focus) {
    const { PITCH, HALF } = this.o;
    const line = (v) => { const l = -HALF + Math.round((v + HALF) / PITCH) * PITCH; return focus.y < EAVES && Math.abs(v - l) < 19 ? l : null; };
    const s = this.along ??= {};
    s.x = line(focus.x); s.z = line(focus.z);
    s.any = s.x !== null || s.z !== null;
    return s;
  }

  /** Whether a house of the designed city stands between the eye and (x, z). */
  screened(eye, x, z) {
    const { PITCH, HALF, blocked } = this.o;
    if (!blocked || eye.y >= EAVES || Math.max(Math.abs(eye.x), Math.abs(eye.z)) > HALF) return false;
    const dx = x - eye.x, dz = z - eye.z, n = Math.ceil(Math.hypot(dx, dz) / 5);
    for (let k = 1; k < n; k++) {
      const px = eye.x + (dx * k) / n, pz = eye.z + (dz * k) / n;
      const cx = -HALF + (Math.floor((px + HALF) / PITCH) + 0.5) * PITCH, cz = -HALF + (Math.floor((pz + HALF) / PITCH) + 0.5) * PITCH;
      if (Math.abs(px - cx) < 35 && Math.abs(pz - cz) < 35 && cx < 720 && this.life.o.kind(cx, cz) === 'town' && blocked(px, pz)) return true;
    }
    return false;
  }

  /** A place for P on a lap of the block at (x, z), or null if that is not where they would walk. */
  path(P, x, z, until) {
    const { PITCH, ROAD, HALF } = this.o, rng = this.dice, act = P.act;
    const snap = (v) => -HALF + (Math.floor((v + HALF) / PITCH) + 0.5) * PITCH;
    const bx = snap(x), bz = snap(z), kind = this.life.o.kind(bx, bz), green = kind === 'park';
    if (rng() > this.pull(bx, bz, kind) || (act === 'jog' ? !green : act === 'shop' && green)) return null;
    const pace = (k) => { const v = Math.sin(bx * 12.9 + bz * 78.2 + k * 37.7) * 43758.5; return 1.1 + (v - Math.floor(v)) * 0.45; };
    const inside = green && act === 'walk' && rng() < 0.72 ? this.walks(bx, bz, until) : [];
    if (inside.length) {
      const lane = Math.floor(rng() * inside.length), way = inside[lane];
      return { ...way, lane: 10 + lane, speed: pace(lane), s: rng() * way.half * 8, roam: 0 };
    }
    // everyone at their own pace and their own distance from the shops
    let lane = 0, dir = rng() < 0.58 ? 1 : -1, inset = dir > 0 ? 1.55 + rng() * 0.8 : 2.3 + rng() * 0.75, speed = 0.95 + rng() * 0.6, roam = 0;
    if (act === 'walk' && dir > 0 && rng() < 0.7) roam = rng() * 1.1;
    else if (act === 'shop') { lane = 3; dir = -1; inset = 2.95 + rng() * 0.2; speed = 0.8 + rng() * 0.3; }
    else if (act === 'dog') { lane = 2; dir = -1; inset = 2.6; }
    else if (act === 'jog') { lane = 4 + Math.floor(rng() * 2); inset = 7 + (lane - 4) * 1.4; dir = lane === 4 ? 1 : -1; speed = 2.8 + rng() * 0.9; }
    // the nearest point of their way, as metres gone round it
    const half = (PITCH - ROAD) / 2 - inset, s = roundAt(half, x - bx, z - bz);
    return { cx: bx, cz: bz, half, lane, dir, speed, s, roam: Math.min(roam, KERB - half) };
  }

  /** A place for P among those crossing the road near (x, z), or null if there is no crossing there or it is full. */
  crossing(P, x, z) {
    const { PITCH, HALF, N } = this.o, rng = this.dice;
    const i = Math.round((x + HALF) / PITCH), j = Math.round((z + HALF) / PITCH);
    if (i < 1 || j < 1 || i >= N || j >= N) return null;
    const lx = -HALF + i * PITCH, lz = -HALF + j * PITCH, u = x - lx, v = z - lz;
    const axis = Math.abs(u) > Math.abs(v) ? 'x' : 'z'; // which way the road being crossed runs
    const line = axis === 'x' ? lz : lx, junction = axis === 'x' ? lx : lz, sign = (axis === 'x' ? u : v) < 0 ? -1 : 1;
    let pull = 1; // someone lives on both sides of it
    for (const side of [-52, 52]) {
      const [bx, bz] = axis === 'x' ? [junction + sign * 52, line + side] : [line + side, junction + sign * 52];
      pull = Math.min(pull, this.pull(bx, bz, this.life.o.kind(bx, bz)));
    }
    if (rng() > pull) return null;
    if (!this.life.clear(axis === 'x' ? junction + sign * 14.6 : line, axis === 'x' ? line : junction + sign * 14.6, 0.3)) return null; // a pillar of the metro
    if (this.asked !== this.frame) { // those who stand talking, looked up once a frame
      this.asked = this.frame;
      this.talkers = [...this.people, ...this.life.people].filter((q) => q.act === 'chat');
    }
    // beside those already there, so that they go over in small groups
    const first = Math.floor(rng() * 8), flip = (i + j) % 2 ? 1 : -1;
    for (let k = 0; k < 8; k++) {
      const slot = (first + k) % 8, stripe = slot >> 1, at = junction + sign * STRIPES[stripe], row = slot % 2 ? ROW : -ROW;
      if (this.strollers.some((o) => o.at === at && o.line === line && o.axis === axis && o.row === row && !o.idle)) continue;
      // nor where someone waits at the same corner to go the other way
      if (this.strollers.some((o) => !o.idle && o.act === 'cross' && o.axis !== axis && Math.abs(Math.abs(o.at - line) - 12.95 - row * Math.sign(o.at - line)) < 0.4 && Math.abs(Math.abs(at - o.line) - 12.95 - o.row * Math.sign(at - o.line)) < 0.4)) continue;
      // or a group stands talking
      const taken = (q) => {
        const u = axis === 'x' ? q.x : q.z, v = (axis === 'x' ? q.z : q.x) - line - row;
        return Math.abs(u - at) < 0.6 && Math.abs(Math.abs(v) - 12.95) < 0.6;
      };
      if (this.talkers.some(taken)) continue;
      return { axis, line, at, row, side: stripe < 2 ? flip : -flip, far: 12.95, lag: (stripe * 0.37 + (i * 7 + j * 3) % 5 * 0.3) % 2, speed: 1.7 };
    }
    return null;
  }

  /** Finds P somewhere to be near the player, `close` or further off. Unless `anywhere`, nobody sees them arrive. It gives up at `until`. */
  send(P, focus, seen, close, anywhere, until = Infinity) {
    const rng = this.dice, { leadX, leadZ } = this.was, street = this.along;
    for (let tries = 0; tries < 12 && performance.now() < until; tries++) {
      const r = close ? 6 + (CLOSE - 6) * (P.act === 'cross' ? 0.6 * rng() : rng() ** 0.9) : CLOSE + (LOST - 15 - CLOSE) * rng() ** 1.5, a = rng() * 6.2832;
      let x = focus.x + leadX + Math.sin(a) * r, z = focus.z + leadZ + Math.cos(a) * r, into = 0;
      if (close && street.any && rng() < 0.85) { // on the pavements the player looks along, or about to turn into them
        const up = street.x !== null && (street.z === null || rng() < 0.5), way = rng() < 0.5 ? -r : r, side = rng() < 0.5 ? -1 : 1;
        const off = side * (anywhere || rng() < 0.4 ? 14 : 20 + rng() * 22);
        if (up) { x = street.x + off; z = focus.z + way; } else { x = focus.x + way; z = street.z + off; }
        if (Math.abs(off) > 15) { // round a corner: on the near pavement of a side street
          const { PITCH, HALF } = this.o, junction = (v) => -HALF + Math.round((v + HALF) / PITCH) * PITCH + (rng() < 0.5 ? -14 : 14);
          if (up) z = junction(z); else x = junction(x);
          into = up ? 1 : 2;
        }
      } else if (close && focus.y >= EAVES && P.act !== 'jog' && rng() < 0.5) { // seen from a roof, the nearest junction is the busy place
        const { PITCH, HALF } = this.o, junction = (v) => -HALF + Math.round((v + HALF) / PITCH) * PITCH;
        x = junction(focus.x) + (rng() - 0.5) * 76; z = junction(focus.z) + (rng() - 0.5) * 76;
      }
      const spot = P.act === 'cross' ? this.crossing(P, x, z) : this.path(P, x, z, until);
      if (!spot) continue;
      let px = spot.line, pz = spot.at;
      if (spot.axis === 'x') { px = spot.at; pz = spot.line; }
      if (spot.half) {
        const p = lapAt(spot.half, spot.s);
        px = spot.cx + p.x; pz = spot.cz + p.z;
        if (into && ((into === 1 ? (street.x - px) * p.dx : (street.z - pz) * p.dz) * spot.dir <= 0)) continue; // walking away from it
        spot.veer = 0;
        if (spot.roam > 0) { // out by the kerb, if nothing stands there
          const q = lapAt(spot.half, spot.s, spot.roam), qx = spot.cx + q.x, qz = spot.cz + q.z;
          if (this.life.clear(qx, qz, 0.3)) { px = qx; pz = qz; spot.veer = spot.roam; }
        }
        spot.aim = spot.veer; spot.slow = spot.eased = 1; spot.held = 0; spot.halted = false;
        if (this.strollers.some((o) => !o.idle && Math.abs(o.atX - px) + Math.abs(o.atZ - pz) < 1.9)) continue;
        if (!this.life.clear(px, pz, 0.2)) continue;
        if ((P.look || this.look(P)).skirt) spot.speed /= 0.86; // she keeps up, for all her shorter steps
      }
      const d = Math.hypot(px - focus.x, pz - focus.z);
      if (d > LOST - 10 || d < 3 || (!anywhere && !this.unseen(focus, seen, px, pz, d))) continue;
      Object.assign(P, spot, { idle: false, wasX: undefined, sent: this.t, wear: undefined, cover: undefined, refuge: null, fresh: anywhere, down: null, flee: null, meet: null, shy: null, soft: null, pup: null, atX: px, atY: 0, atZ: pz, veiled: undefined });
      return true;
    }
    return false;
  }

  /**
   * Those walking near the player look where they are going: round whoever is in the way, be it somebody
   * standing there or coming the other way, or slower behind them. Where ways cross, one of the two waits.
   */
  steer(focus) {
    const near = this.walking ??= [], solids = this.life.o.solids, movers = solids.movers, since = this.t - (this.steered ?? -1e9), half = CELLS >> 1;
    near.length = 0;
    this.steered = this.t;
    const cell = (v) => Math.floor(v / CELL) + half;
    _cells.fill(null);
    for (const P of this.drawn) {
      if (P.idle || P.act === 'ride') continue;
      const i = cell(P.atX - focus.x), j = cell(P.atZ - focus.z);
      if (i < 0 || j < 0 || i >= CELLS || j >= CELLS) { P.wasX = undefined; continue; }
      // how fast they have been going, whatever it is they are doing
      const vx = (P.atX - P.wasX) / since, vz = (P.atZ - P.wasZ) / since, on = vx * vx + vz * vz < 40; // not if they were elsewhere
      P.vx = on ? vx : 0; P.vz = on ? vz : 0;
      P.wasX = P.atX; P.wasZ = P.atZ;
      P.next = _cells[i * CELLS + j]; _cells[i * CELLS + j] = P;
      if (P.half && !P.refuge?.there && !P.down && !P.meet && !P.shy) near.push(P);
    }
    for (const P of this.strollers) if (P.half && !P.idle && (Math.abs(P.atX - focus.x) > STEER || Math.abs(P.atZ - focus.z) > STEER)) { P.aim = 0; P.slow = 1; P.halted = false; }
    solids.movers = NOBODY; // the people are seen to here
    for (const P of near) {
      const far = Math.max(Math.abs(P.atX - focus.x), Math.abs(P.atZ - focus.z));
      if (far > STEER) { P.aim = 0; P.slow = 1; P.halted = false; continue; }
      if (far > 30 && (P.late = !P.late)) continue; // every other time will do
      const { x: lx, z: lz, dx, dz } = lapAt(P.half, P.s, P.roam), pave = P.half > 36, pace = P.speed, veer = P.veer || 0;
      const lat = (P.atX - P.cx) * dz - (P.atZ - P.cz) * dx, hx = dx * P.dir, hz = dz * P.dir;
      let want = P.half, out = pave ? POSTS : P.half + 0.6, slow = 1;
      if (P.roam > 0) {
        const on = P.dir * 2, x = P.cx + lx, z = P.cz + lz;
        if (this.life.clear(x + dx * on, z + dz * on, 0.3) && this.life.clear(x + dx * on * 0.5, z + dz * on * 0.5, 0.3)) want = out = P.half + P.roam;
      }
      // seven ways along the pavement: the one with most room, near their own; whoever comes the other way is passed on the left
      const wall = pave ? WALL : P.half - 0.6, wide = (out - wall) / 6, crush = this.crush ??= new Array(7).fill(0);
      crush.fill(0);
      let met = false;
      const ci = cell(P.atX - focus.x), cj = cell(P.atZ - focus.z);
      for (let i = Math.max(0, ci - 1); i <= ci + 1 && i < CELLS; i++) for (let j = Math.max(0, cj - 1); j <= cj + 1 && j < CELLS; j++) for (let o = _cells[i * CELLS + j]; o; o = o.next) {
        if (o === P) continue;
        const rx = o.atX - P.atX, rz = o.atZ - P.atZ, gap = rx * hx + rz * hz, side = rx * dz - rz * dx, on = o.vx * hx + o.vz * hz, over = o.vx * dz - o.vz * dx;
        if (gap < -0.6 || gap > 6 || side > 4 || side < -4) continue;
        const apart = Math.abs(side);
        if (Math.abs(over) > 0.6 && Math.abs(over) > Math.abs(on)) { // across their way: whoever would be there second waits
          const when = clamp((gap * (pace - on) - side * over) / ((pace - on) ** 2 + over * over), 0, 2.5);
          if (gap > 0 && Math.hypot(gap - (pace - on) * when, side + over * when) < BODY + 0.1 && (o.half === undefined || o.phase > P.phase || Math.abs(o.vx) + Math.abs(o.vz) < 0.3)) slow = Math.min(slow, Math.max(0, (gap - BODY - 0.1) / pace));
          continue;
        }
        const fellow = o.half && !o.paused && o.cx === P.cx && o.cz === P.cz && Math.abs(lat + side - o.half - (o.veer || 0)) < 0.1; // on the same stretch
        const meets = on < -0.2 || (fellow && o.dir !== P.dir), stands = !meets && on < 0.3;
        if (gap > (meets || stands ? 6 : 3) || (gap < -0.2 && (meets || stands) && apart > 0.3)) continue;
        met = true;
        const to = fellow && gap > 0.7 ? o.half + (o.aim || 0) : lat + side; // where they are, or are about to be
        for (let j = 0; j < 7; j++) {
          const at = wall + j * wide;
          crush[j] += Math.max(0, 0.8 - Math.abs(to - at)) * (gap < 2 ? 4 : 2);
          if (gap < 0.75 && (at - lat) * side > 0 && Math.abs(at - lat) > apart - 0.3) crush[j] += 3; // not through whoever is beside them
          if (meets && pave) crush[j] += P.dir > 0 ? (6 - j) * 0.1 : j * 0.1;
        }
        // no faster than whoever is before them, once they are close
        if (gap > (meets ? 0.4 : 0.02) && gap < 3 && apart < BODY - 0.04) slow = Math.min(slow, Math.max(meets ? 0.25 : 0, (Math.max(0, on) + (gap - BODY - 0.08) * 1.1) / pace));
      }
      if (met) { // nobody about: straight on
        const aim = P.half + (P.aim || 0);
        for (let j = 0; j < 7; j++) {
          const at = wall + j * wide;
          crush[j] += Math.abs(at - want) * 0.5 + Math.abs(at - lat) * 0.2 + Math.abs(at - aim) * 0.25 + (Math.abs(at - aim) > 0.14 ? 0.3 : 0); // no dithering
        }
        for (let tries = 0; tries < 7; tries++) { // the best of them where nothing stands
          let best = 0;
          for (let j = 1; j < 7; j++) if (crush[j] < crush[best]) best = j;
          const at = wall + best * wide;
          if (at === P.half || this.life.clear(P.atX + dz * (at - lat) + hx * 0.8, P.atZ - dx * (at - lat) + hz * 0.8, 0.25)) { want = at; break; }
          crush[best] = Infinity;
        }
      }
      // whoever has stood waiting for long enough squeezes past
      P.held = P.paused ? 0 : slow < 0.2 ? (P.held || 0) + (far > 30 ? 2 : 1) * since : Math.max(0, (P.held || 0) - since * 0.7);
      P.aim = P.paused ? veer : want - P.half; P.slow = P.held > 3 ? Math.max(slow, 0.5) : slow;
      const aside = Math.abs(P.aim - veer), halted = !P.flee && !P.refuge && aside < 0.1 && Math.max(P.slow, P.eased ?? 1) < (P.halted ? 0.25 : 0.12);
      if (halted !== !!P.halted) { if (!P.paused) this.catch(P); P.halted = halted; } // comes to a stand, or walks on
    }
    solids.movers = movers;
  }

  /** Has the strollers take their places afresh, now that there is room for more or fewer of them. */
  resettle() { if (this.was) this.was.low = false; }

  /** Whether someone could come or go at (x, z), d metres from the player, without being noticed. */
  unseen(focus, seen, x, z, d) {
    return d >= ARRIVE || (d > 14 && seen && !seen(x, 0, z)) || (d > 14 && this.screened(this.camera?.position || focus, x, z));
  }

  /**
   * Keeps the strollers round the player. Whoever is left behind goes to a place nearby, and so do
   * those who have wandered off while it is too empty close by: always where nobody sees them come
   * or go, so many of them round the corners of the player's own street. At the start, after a jump
   * and on coming down from high up, they may turn up anywhere.
   */
  usher(dt, focus, low, seen) {
    const was = this.was ??= { x: 1e9, z: 1e9, low: false, leadX: 0, leadZ: 0, settle: 0 };
    const dx = focus.x - was.x, dz = focus.z - was.z, jump = Math.hypot(dx, dz) > JUMP, anew = jump || !was.low;
    if (jump) was.leadX = was.leadZ = 0;
    else if (dt > 0) { // where the player will be in a second and a half
      const k = Math.min(1, dt * 3), ahead = 1.5 * Math.min(1, 60 / Math.max(1, Math.hypot(dx, dz) / dt));
      was.leadX += ((dx / dt) * ahead - was.leadX) * k; was.leadZ += ((dz / dt) * ahead - was.leadZ) * k;
    }
    was.x = focus.x; was.z = focus.z; was.low = low;
    if (!low) return;
    if (anew) { was.settle = SETTLE; was.more = 2 * SETTLE; this.drawn.length = 0; }
    const anywhere = was.settle > 0;
    if (anywhere) was.settle--;
    else if (this.frame % 3) return; // soon enough
    if (anew || this.frame % 21 === 0) {
      let others = 0;
      for (const list of [this.people, this.life.people]) for (const P of list) if (P.range !== Infinity && !away(P, focus)) others++;
      const quiet = focus.x > 720 ? 0.4 : Math.max(Math.abs(focus.x), Math.abs(focus.z)) > this.o.HALF ? 0.5 : 1; // the harbour; outside town
      this.room = Math.round(Math.max(0, Math.min(this.strollers.length, (focus.y < EAVES ? CROWD : ALOFT) * LEAN.people - others)) * quiet);
    }

    const street = this.streets(focus), astray = [];
    let out = 0, near = 0;
    for (const P of this.strollers) {
      if (P.idle) continue;
      const d = Math.hypot(P.atX - focus.x, P.atZ - focus.z);
      if ((anew && !(P.down && d < LOST)) || d > RANGE || (d > LOST && !seen?.(P.atX, 0, P.atZ))) { P.idle = true; P.rest = 0; continue; }
      out++;
      if (d < CLOSE && (!street.any || (street.x !== null && Math.abs(P.atX - street.x) < 16) || (street.z !== null && Math.abs(P.atZ - street.z) < 16))) near++;
      else if (d > 20 && !P.down && !P.meet && !P.flee && !P.shy && !P.refuge && this.t - P.sent > REST) astray.push(P);
    }
    const most = MOST * this.room, short = () => near < most;
    let calls = anew ? 160 : anywhere ? 50 : 10;
    const until = jump ? Infinity : performance.now() + (anywhere ? HURRY : USHER); // a leap is a pause in any case
    // seen from a roof, the crossings come first
    const over = this.over ??= this.strollers.filter((P) => P.act === 'cross').slice(0, 48);
    for (const P of focus.y < EAVES ? this.strollers : [...over, ...this.strollers]) {
      if (out >= this.room || calls <= 0) break;
      if (performance.now() >= until) { if (anywhere && was.more-- > 0) was.settle++; break; } // and on with it in the next frame
      if (!P.idle || P.rest > this.t) continue;
      calls--;
      const close = short();
      if (this.send(P, focus, seen, close, anywhere, until) || (close && this.send(P, focus, seen, false, anywhere, until))) { out++; if (close) near++; }
      else P.rest = this.t + 0.5 + this.dice(); // no use trying again at once
    }
    // more than there is room for, or too few of them where the player is
    for (let k = 0; k < 2 && astray.length && !anywhere && dt > 0 && (out > this.room || short()); k++) {
      const P = astray.splice(Math.floor(this.dice() * astray.length), 1)[0], d = Math.hypot(P.atX - focus.x, P.atZ - focus.z);
      if (!(seen && !seen(P.atX, 0, P.atZ)) && !this.screened(this.camera?.position || focus, P.atX, P.atZ)) continue;
      if (out > this.room) { P.idle = true; out--; }
      else if (Math.hypot(was.leadX, was.leadZ) < 45 && this.send(P, focus, seen, true, false, until)) near++;
    }
  }

  update(dt, focus, clock) {
    this.t += dt;
    this.clock = clock;
    if (this.wet !== this.wasWet) { this.wasWet = this.wet; this.wetAt = this.was?.low && !this.was.settle ? this.t : -1e9; } // raining already when the player arrives: nobody is surprised
    const M = this.parts, figures = this.figures, frame = ++this.frame;
    const low = !focus || (focus.y || 0) < HEIGHT;
    if (this.car && !this.car.on && this.blocking) this.waylaid(this.drawn);
    // who the camera can see: the rest go on living, but are not posed or drawn
    const view = this.camera;
    if (view) _frustum.setFromProjectionMatrix(_clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    const seen = view ? (x, y, z) => {
      _ball.center.set(x, y + 1, z);
      _ball.radius = 4 + 0.15 * _ball.center.distanceTo(view.position); // room for a shadow and a turn of the head
      return _frustum.intersectsSphere(_ball);
    } : null;
    this.life.update(focus);
    if (focus) this.usher(dt, focus, low, seen);
    if (focus && low && dt > 0 && frame % 6 === 1) this.steer(focus);
    // who gets the full figure is settled from where everyone was a moment ago
    const shown = !low ? [] : seen ? this.drawn.filter((P) => !P.veiled && seen(P.atX, P.atY, P.atZ)) : this.drawn;
    if (focus) figures.choose(shown, focus, frame, (P) => P.look || this.look(P));
    figures.bodies.begin();
    this.drawn.length = 0;
    if (focus) for (const t of this.tiles) t.update(focus);
    this.life.setVisible(low);
    for (const mesh of Object.values(M)) mesh.count = 0;
    this.near.length = 0;
    const pose = this.pose ??= { hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [0, 0], out: [0, 0], cross: [0, 0], splay: [0, 0] };

    const fine = FINE * LEAN.reach;
    let turns = 0;
    for (const list of low ? [this.people, this.life.people] : []) for (const P of list) {
      if (P.idle || (focus && away(P, focus))) continue; // someone out of range costs nothing
      const far = seen && P.atX !== undefined ? Math.max(Math.abs(P.atX - focus.x), Math.abs(P.atZ - focus.z)) : 0;
      if (far > 20) {
        const turn = frame + turns++, out = far > 40 && !seen(P.atX, P.atY, P.atZ);
        if (out) P.veiled = undefined;
        else if (P.veiled === undefined || turn % PEEK === 0) P.veiled = this.screened(view.position, P.atX, P.atZ);
        if ((out || P.veiled) && turn % GLANCE) {
          P.owed = (P.owed || 0) + dt;
          this.drawn.push(P);
          continue;
        }
      } else P.veiled = false;
      const step = P.owed ? dt + P.owed : dt;
      P.owed = 0;
      const wet = this.weather(P, step);
      const knocked = P.down?.knock ? P.down : null; // by the hero's vehicle: up again soon
      if (knocked) this.tumble(P, step, pose);
      else if (P.down) this.lie(P, step, pose);
      else {
        this.routine(P, P.meet || P.shy || P.refuge ? 0 : step, clock, pose); // whoever has stopped for a picture stays put
        if (P.refuge && (P.shy || P.flee)) { // something worse than rain
          if (!P.half && P.flee) { P.flee.x = P.atX - pose.x; P.flee.z = P.atZ - pose.z; }
          this.vacate(P);
        }
        if (P.meet) this.photographing(P, step, pose);
        else if (P.shy) this.astray(P, step, pose);
        else if (P.flee) this.run(P, step, pose);
        else if (P.refuge || (wet && P.wear === 'run')) this.refuge(P, step, wet, pose);
      }
      if (P.down && P.refuge) this.vacate(P);
      if (P.off && this.blocking) this.shoveBike(P, step);
      const fallen = !!P.down || !!knocked;
      P.atX = pose.x; P.atY = pose.y * P.scale; P.atZ = pose.z;
      this.drawn.push(P);
      if (!fallen && focus && Math.abs(pose.x - focus.x) < 6 && Math.abs(pose.z - focus.z) < 6) {
        this.near.push({ x: pose.x, z: pose.z, r: 0.28, y0: pose.y, y1: pose.y + 1.75, who: P });
      }
      if (seen && P.hd !== frame && (P.veiled || !seen(pose.x, P.atY, pose.z))) continue;

      const L = P.look || this.look(P);
      _q.setFromAxisAngle(UP, pose.yaw);
      // the ground shadow; a rider's lies under the scooter, someone knocked over casts a long one
      const back = fallen && !knocked ? Math.sin(pose.tip) * 0.8 : 0, riding = P.act === 'ride', working = !fallen && !P.flee && !P.meet && (!P.shy || P.shy.stage === 'mount');
      const tall = P.scale * (riding ? 1 : L.tall), wide = P.scale * L.wide;
      if (P.soft) {
        if (working) this.hold(P, pose, L, tall, wide);
        if (P.raised) this.raise(P, pose, L);
        this.soften(P, dt, pose);
        _q.setFromAxisAngle(UP, pose.yaw);
      }
      P.faced = pose.yaw;
      _p.set(pose.x - Math.sin(pose.yaw) * back, (knocked ? knocked.ground : P.floor || 0) + 0.045, pose.z - Math.cos(pose.yaw) * back);
      put(M.shadows, _n.compose(_p, _q, _s.set(L.wide, 1, (riding && !P.off ? 2.4 : 0.92) + (knocked ? Math.sin(knocked.bow) * 0.9 : back * 1.6))), WHITE);
      if (knocked) _q.multiply(_tip.setFromAxisAngle(RIGHT, knocked.bow)).multiply(_roll.setFromAxisAngle(UP, knocked.spin));
      else if (fallen) _q.multiply(_tip.setFromAxisAngle(RIGHT, -pose.tip));
      if (knocked) _m.compose(_p.set(pose.x, knocked.high, pose.z).sub(_a.set(0, 0.93 * tall, 0).applyQuaternion(_q)), _q, _s.set(wide, tall, wide)); // hung from the hips
      else _m.compose(_p.set(pose.x, pose.y * P.scale + (fallen ? pose.tip * 0.1 : 0), pose.z), _q, _s.set(wide, tall, wide));
      if (working && !P.soft) this.hold(P, pose, L, tall, wide);
      if (P.raised && !P.soft) this.raise(P, pose, L);

      const seated = (P.act === 'sit' && !fallen && !P.shy && !P.refuge) || (knocked && pose.hip[0] + pose.hip[1] < -1), long = (L.skirt || L.coat) && !seated; // cloth that hangs, which sitting down would bend
      // close by, only the bones are noted here; further off, the pieces are placed
      const i = P.hd === frame ? P.slot : -1, full = i >= 0;
      if (full) figures.posed[i] = frame;
      const body = full && figures.full[i];
      if (body) figures.bodies.pose(i, P, pose, _m, dt, this.camera);
      // the hips go across and tip when somebody rests their weight on one leg
      _hips.makeRotationZ(pose.roll).setPosition(pose.shift + 0.93 * Math.sin(pose.roll), 0.93 * (1 - Math.cos(pose.roll)), 0).premultiply(_m);
      _n.copy(_hips).scale(_s.set(L.hip, 1, 1));
      if (full) figures.bone(i, 0, _n);
      else {
        put(M.hips, _n, L.coat ? L.top : L.legs);
        if (long) { // to the ankle or the knee, filling out with each stride
          const length = L.skirt ? 1 : 0.51;
          _n.scale(_s.set(1, length, 1 + Math.abs(pose.hip[0] - pose.hip[1]) * (L.skirt ? 0.35 : 0.62)));
          put(M.skirts, _n.multiply(_k.makeTranslation(0, 1.05 / length - 1.05, 0)), L.skirt ? L.legs : L.top);
        }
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
        if (L.cloth) put(L.skirt ? M.pallus : M.dupattas, _n, L.cloth);
        if (L.pack && !riding && P.act !== 'sit') put(M.packs, _n, L.cap);
      }

      const cape = P.wear === 'coat' ? smooth(P.cover) : 0;
      if (cape > 0) { // drawn down from the neck; shorter over a lap or a saddle
        const down = cape * (seated || riding ? 0.55 : 1);
        _n.copy(_body).multiply(_k.makeScale(clamp(L.chest, 0.95, 1.05), down, L.pack ? 1.3 : 1.04).setPosition(0, 1.56 * (1 - down), 0));
        put(M.capes, _n, COATS[Math.floor(hash(P, 24) * COATS.length)]);
      }

      // the head turns on the neck, each one its own shape
      _k.makeRotationFromEuler(_e.set(pose.nod, pose.turn, pose.tilt)).scale(_s.set(L.head[0], L.head[1], L.head[0]));
      _a.set(0, 1.52, 0).applyMatrix4(_k);
      _k.setPosition(-_a.x, 1.52 - _a.y, -_a.z).premultiply(_body);
      if (cape > 0.5 && !P.hat) put(M.hoods, _k, COATS[Math.floor(hash(P, 24) * COATS.length)]);
      const hairdo = L.hairdo;
      if (full) figures.bone(i, 2, _k);
      else {
        put(M.head, _k, L.skin);
        if (L.beard && far < fine) put(M.beards, _k, P.hair);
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
        const O = P.off;
        if (O) {
          _q.setFromAxisAngle(UP, O.yaw);
          put(M.shadows, _n.compose(_p.set(P.x, this.o.deck(P.x, P.z) + 0.04, P.z), _q, _s.set(1, 1, 2.2)), WHITE);
          _n.compose(_p.set(P.x, this.o.deck(P.x, P.z) + 0.22 * Math.abs(O.roll) / SPRAWL, P.z), _q.multiply(_roll.setFromAxisAngle(FORWARD, O.roll)), _s.setScalar(1));
        } else _n.compose(_p.set(pose.x + (fallen ? 0.7 : 0), (P.floor || 0) + (fallen ? 0.22 : 0), pose.z), _q, _s.setScalar(1));
        if (!P.down?.bare) put(P.bike ? M.bikes : M.scooters, _n, P.paint || WHITE); // blown up under them: nothing left to draw
        _q.setFromAxisAngle(UP, pose.yaw);
        if (fallen) _q.multiply(_tip.setFromAxisAngle(RIGHT, -pose.tip));
      }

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
          if (!L.skirt || !long) { // a sari hides all but the feet
            if (L.skirt) { _n.scale(_s.set(1.45, 1, 1)); _limb.scale(_s); } // sitting in one, its lap
            put(M.thighs, _n, L.legs);
            put(M.shins, _limb, L.legs);
            if (L.skirt) _limb.scale(_s.set(1 / 1.45, 1, 1));
          }
          if (far < fine) put(M.shoes, _limb, L.shoes);
        }
        _n.makeRotationFromEuler(_e.set(pose.arm[j], 0, s * pose.out[j])).setPosition(s * SHOULDER * L.chest, 1.395, 0).premultiply(_body);
        _fore.makeRotationFromEuler(_e.set(pose.elbow[j], 0, -s * pose.cross[j])).setPosition(0, -0.29, 0).premultiply(_n);
        if (full) {
          figures.bone(i, 9 + j * 2, _n);
          figures.bone(i, 10 + j * 2, _fore);
        } else {
          put(M.arms, _n, L.top);
          put(M.forearms, _fore, L.coat ? L.top : L.skin);
          if (far < fine) put(M.hands, _fore, L.skin);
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
        if (P.raised && j === 1) { // from the hand to above the head, wherever the arm has got to
          if (body) figures.bodies.grip(i, j, _a); else _a.set(0, -0.33, 0).applyMatrix4(_fore);
          _b.set(0.03 + Math.sin(this.t * 1.3 + P.phase) * 0.015, 2.1, 0.045).applyMatrix4(_m).sub(_a).normalize();
          const open = 0.14 + 0.86 * smooth(P.cover);
          put(M.brollies, _n.compose(_a, _q.setFromUnitVectors(UP, _b), _s.set(P.scale * open, P.scale * L.tall, P.scale * open)), BROLLIES[Math.floor(hash(P, 24) * BROLLIES.length)]);
          _q.setFromAxisAngle(UP, pose.yaw);
        }
        if (P.bag && (!fallen || knocked) && (j === 0 || P.twoBags)) {
          // hangs straight down from the hand, whatever the arm is doing
          if (body) figures.bodies.grip(i, j, _a); else _a.set(0, -0.33, 0).applyMatrix4(_fore);
          _a.addScaledVector(UP, 0.3 * P.scale);
          if (knocked) { // beside them on the ground
            const side = (j ? 0.62 : -0.62) * (knocked.hand ? -1 : 1), s = Math.sin(knocked.yaw), c = Math.cos(knocked.yaw);
            _q.setFromAxisAngle(UP, knocked.yaw);
            _a.lerp(_b.set(knocked.x + c * side + s * 0.3, knocked.floor + 0.65 * P.scale, knocked.z - s * side + c * 0.3), knocked.bag);
          }
          put(M.bags, _n.compose(_a, _q, _s.setScalar(P.scale)), L.bag);
        }
        if (P.coat && (!fallen || knocked) && j === 1 && M.dogs.count < M.dogs.instanceMatrix.count) {
          if (body) figures.bodies.grip(i, j, _a); else _a.set(0, -0.33, 0).applyMatrix4(_fore); // the hand holding the lead
          const sniff = Math.sin(this.t * 1.7 + P.phase) * 0.18;
          _q.setFromAxisAngle(UP, pose.yaw);
          _b.set(0.45 + sniff, 0, 1.15).applyQuaternion(_q).add(_p.set(pose.x, 0, pose.z));
          const pup = P.pup;
          if (pup) { // left behind for the moment
            const dx = _b.x - pup.x, dz = _b.z - pup.z, d = Math.hypot(dx, dz), far = Math.min(d, 3.2 * dt);
            if (!knocked && d > 0.01) {
              pup.x += (dx / d) * far; pup.z += (dz / d) * far;
              pup.yaw += clamp(wrap((d > 0.3 ? Math.atan2(dx, dz) : pose.yaw) - pup.yaw), -6 * dt, 6 * dt);
            }
            _b.set(pup.x, 0, pup.z); _q.setFromAxisAngle(UP, pup.yaw);
            if (!knocked && !P.shy && d < 0.06 && Math.abs(wrap(pose.yaw - pup.yaw)) < 0.1) P.pup = null;
          }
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
