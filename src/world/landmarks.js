import * as THREE from 'three';
import { ranged } from './lean.js';
import { mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { pushOut } from './hills.js';
import { Tiled } from './tiles.js';

// Three landmarks: the old town's temple gateway tower, the bandstands in the parks, and a tower
// block half built under its crane. Each is one mesh of coloured faces, with a plain one for far off.

const PI = Math.PI;

// ------------------------------------------------------------------
// Drawing
// ------------------------------------------------------------------
const _tone = new THREE.Color();
const lerp = (a, b, t) => a + (b - a) * t;
const mirror = (half) => [...half, ...half.slice(0, -1).reverse().map(([u, y]) => [-u, y])];
// outlines of an arched gable a metre to each side, from its right foot over the top to its left
const ARCH = mirror([[0.84, 0], [1, 0.3], [0.96, 0.68], [0.66, 1.02], [0.3, 1.2], [0, 1.42]]);
const HOOD = mirror([[0.86, 0], [1, 0.42], [0.66, 0.98], [0, 1.36]]);
const BUD = mirror([[0.88, 0], [0.92, 0.72], [0, 1.45]]);
const HORN = mirror([[0.84, 0], [1, 0.3], [0.97, 0.7], [0.68, 1.04], [0.3, 1.24], [0.1, 1.4], [0, 1.68]]); // drawn up to a point

/**
 * Collects faces, each corner with its colour. Sides that are never seen are never added, which a
 * merge of boxes could not do. Everything is given in a frame of its own: u along a wall, y up and
 * o out from it, turned by yaw round (x, z). Corners run anticlockwise as seen from outside.
 */
class Mason {
  constructor() { this.at = []; this.out = []; this.tones = []; this.turn(0); }

  turn(yaw, x = 0, z = 0) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); this.x = x; this.z = z; return this; }

  /** `shade` darkens the whole face, or each corner by its own; `normals` round off a curved one. */
  face(points, hex, shade = 1, normals = null) {
    let n = null;
    if (!normals) {
      n = [0, 0, 0];
      points.forEach((p, i) => { const q = points[(i + 1) % points.length]; for (let k = 0; k < 3; k++) n[k] += p[(k + 1) % 3] * q[(k + 2) % 3] - p[(k + 2) % 3] * q[(k + 1) % 3]; });
      const long = Math.hypot(...n) || 1;
      n = n.map((v) => v / long);
    }
    _tone.set(hex);
    for (let i = 1; i < points.length - 1; i++) for (const k of [0, i, i + 1]) {
      const [u, y, o] = points[k], [a, b, d] = normals ? normals[k] : n, f = shade.length ? shade[k] : shade;
      this.at.push(this.x + u * this.c + o * this.s, y, this.z - u * this.s + o * this.c);
      this.out.push(a * this.c + d * this.s, b, -a * this.s + d * this.c);
      this.tones.push(_tone.r * f, _tone.g * f, _tone.b * f);
    }
  }

  /** An upright block; `sides` are the ones wanted of front, left, right, top, bottom and k, the back. */
  block(u0, u1, y0, y1, o0, o1, hex, sides = 'flrt', lo = 1, hi = 1) {
    const wall = [lo, lo, hi, hi];
    if (sides.includes('f')) this.face([[u0, y0, o1], [u1, y0, o1], [u1, y1, o1], [u0, y1, o1]], hex, wall);
    if (sides.includes('k')) this.face([[u1, y0, o0], [u0, y0, o0], [u0, y1, o0], [u1, y1, o0]], hex, wall);
    if (sides.includes('r')) this.face([[u1, y0, o1], [u1, y0, o0], [u1, y1, o0], [u1, y1, o1]], hex, wall);
    if (sides.includes('l')) this.face([[u0, y0, o0], [u0, y0, o1], [u0, y1, o1], [u0, y1, o0]], hex, wall);
    if (sides.includes('t')) this.face([[u0, y1, o1], [u1, y1, o1], [u1, y1, o0], [u0, y1, o0]], hex, hi);
    if (sides.includes('b')) this.face([[u0, y0, o0], [u1, y0, o0], [u1, y0, o1], [u0, y0, o1]], hex, lo * 0.6);
  }

  /** Mouldings right round a building of half size W by D: [how far out, y, colour up to the next, shade]. `gap` leaves out the middle of the long sides. */
  courses(W, D, profile, gap = 0) {
    for (let k = 0; k < 4; k++) {
      const half = k % 2 ? D : W, deep = k % 2 ? W : D;
      this.turn(k * PI / 2);
      for (let i = 0; i + 1 < profile.length; i++) {
        const [a, y0, hex, f = 1] = profile[i], [b, y1, , g = f] = profile[i + 1];
        const runs = gap && !(k % 2) ? [[-half, -gap, 1, 0], [gap, half, 0, 1]] : [[-half, half, 1, 1]];
        for (const [u0, u1, l, r] of runs) this.face([[u0 - a * l, y0, deep + a], [u1 + a * r, y0, deep + a], [u1 + b * r, y1, deep + b], [u0 - b * l, y1, deep + b]], hex, [f, f, g, g]);
      }
    }
    this.turn(0);
  }

  /** A barrel roof along u over the section [[o, y], ...], which runs from its front edge over to the back one. */
  vault(u0, u1, section, hex, ends = '', shade = 1) {
    const normal = section.map((_, i) => {
      const p = section[Math.max(0, i - 1)], q = section[Math.min(section.length - 1, i + 1)], long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [0, (p[0] - q[0]) / long, (q[1] - p[1]) / long];
    });
    for (let i = 0; i + 1 < section.length; i++) {
      const [a, y0] = section[i], [b, y1] = section[i + 1];
      this.face([[u0, y0, a], [u1, y0, a], [u1, y1, b], [u0, y1, b]], hex, shade, [normal[i], normal[i], normal[i + 1], normal[i + 1]]);
    }
    if (ends.includes('l')) this.face(section.map(([o, y]) => [u0, y, o]), hex, shade * 0.85);
    if (ends.includes('r')) this.face([section[0], ...section.slice(1).reverse()].map(([o, y]) => [u1, y, o]), hex, shade * 0.85);
  }

  /** An arched gable facing out, `deep` metres thick, its rings [scale, colour] each standing a little proud of the last. */
  gable(u, y, o, r, rings, deep = 0, shape = HOOD) {
    const ring = (s) => shape.map(([a, b]) => [u + a * r * s, y + b * r * s + (1 - s) * r * 0.12]);
    if (deep) {
      const edge = ring(rings[0][0]);
      for (let i = 0; i + 1 < edge.length; i++) this.face([[...edge[i], o], [...edge[i], o - deep], [...edge[i + 1], o - deep], [...edge[i + 1], o]], rings[0][1], 0.8);
    }
    rings.forEach(([s, hex], k) => this.face(ring(s).map((p) => [...p, o + k * 0.035]), hex));
  }

  /** A turned shape, or with few sides a tapering block: [radius, y, colour up to the next, shade]. The first side starts at `phase`. */
  spin(u, o, sides, profile, { phase = 0, smooth = false } = {}) {
    const n = profile.map((_, i) => {
      const p = profile[Math.max(0, i - 1)], q = profile[Math.min(profile.length - 1, i + 1)], long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [(q[1] - p[1]) / long, (p[0] - q[0]) / long];
    });
    for (let j = 0; j < sides; j++) {
      const [a, b] = [j, j + 1].map((k) => phase + (k / sides) * PI * 2), at = (r, y, t) => [u + Math.sin(t) * r, y, o + Math.cos(t) * r], up = (i, t) => [n[i][0] * Math.sin(t), n[i][1], n[i][0] * Math.cos(t)];
      for (let i = 0; i + 1 < profile.length; i++) {
        const [r, y0, hex, f = 1] = profile[i], [s, y1, , g = f] = profile[i + 1];
        const points = [at(r, y0, a), at(r, y0, b), at(s, y1, b), at(s, y1, a)], round = [up(i, a), up(i, b), up(i + 1, b), up(i + 1, a)], tone = [f, f, g, g];
        const keep = r === 0 ? [0, 2, 3] : s === 0 ? [0, 1, 2] : [0, 1, 2, 3];
        this.face(keep.map((k) => points[k]), hex, keep.map((k) => tone[k]), smooth ? keep.map((k) => round[k]) : null);
      }
    }
  }

  /** A pole between two points, three-sided unless told otherwise. */
  rod(a, b, r, hex, sides = 3) {
    const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from).normalize();
    const p = new THREE.Vector3(0, 1, 0).cross(way);
    if (p.lengthSq() < 1e-4) p.set(1, 0, 0);
    p.normalize();
    const q = way.clone().cross(p), ring = (end) => Array.from({ length: sides }, (_, k) => { const t = (k / sides) * PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [end[0] + p.x * c + q.x * s, end[1] + p.y * c + q.y * s, end[2] + p.z * c + q.z * s]; });
    const A = ring(a), B = ring(b);
    for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; this.face([A[k], A[j], B[j], B[k]], hex); }
  }

  /** A thin bar seen from both sides; `across` is half its width as a step in (u, y, o). */
  strap(a, b, across, hex, shade = 1) {
    const [p, q, r, s] = [[a, -1], [b, -1], [b, 1], [a, 1]].map(([v, k]) => v.map((n, i) => n + across[i] * k));
    this.face([p, q, r, s], hex, shade); this.face([s, r, q, p], hex, shade);
  }

  sheet(points, hex, shade = 1) { this.face(points, hex, shade); this.face([...points].reverse(), hex, shade.length ? [...shade].reverse() : shade); }

  get count() { return this.at.length / 9; }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, list] of [['position', this.at], ['normal', this.out], ['color', this.tones]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    return g;
  }
}

let stone;
/** Painted plaster, stone and concrete some years on: blotches, a little grain close to, and rain marks down the walls. */
function weathered() {
  if (stone) return stone;
  stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  stone.surface = 4;
  stone.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 old = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          old = instanceMatrix * old;
        #endif
        vOld = (modelMatrix * old).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vOld;
        float oldHash(vec2 i) { return fract(sin(dot(mod(i, 289.0), vec2(12.9898, 78.233))) * 4375.85); }
        float oldNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(oldHash(i), oldHash(i + vec2(1.0, 0.0)), f.x), mix(oldHash(i + vec2(0.0, 1.0)), oldHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      // laid square on whichever way the face looks, and rain only marks the upright ones
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 oldWay = abs(normalize(cross(dFdx(vOld), dFdy(vOld))));
        bool oldFlat = oldWay.y > 0.7;
        vec2 oldAt = oldFlat ? vOld.xz : vec2(oldWay.x > oldWay.z ? vOld.z : vOld.x, vOld.y);
        float oldGrain = (oldNoise(oldAt * 5.0) - 0.5) * exp(-0.02 * length(vViewPosition));
        diffuseColor.rgb *= 0.8 + 0.3 * oldNoise(oldAt * 0.5) + 0.26 * oldGrain;
        if (!oldFlat) diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.55, 0.95, oldNoise(oldAt * vec2(2.3, 0.1)));`);
  };
  stone.customProgramCacheKey = () => 'landmark-stone';
  return stone;
}

/** The detailed mesh close by and the plain one beyond `far`; three.js swaps them by itself. */
function lod(parent, x, z, near, plain, far) {
  const it = new THREE.LOD();
  it.position.set(x, 0, z);
  const mesh = (geometry, material, shadow) => { const m = new THREE.Mesh(geometry, material); m.castShadow = m.receiveShadow = shadow; return m; };
  const close = new THREE.Group();
  for (const [mason, material] of near) close.add(mesh(mason.geometry(), material, true));
  it.addLevel(close, 0);
  it.addLevel(mesh(plain.geometry(), weathered(), false), far, 0.05);
  parent.add(it);
  return ranged(it);
}

// ------------------------------------------------------------------
// Solids with open air beneath, or of a shape that a plain box is not
// ------------------------------------------------------------------
const _own = { x: 0, y: 0, z: 0 }, _way = { x: 0, y: 0, z: 0 };

/** A block from y0 up to lid(u, w), in its own axes, turned by yaw. As a box's `shape` it only bears those above its foot. */
class Raised {
  constructor(x, z, hw, hd, y0, yaw, lid) { Object.assign(this, { x, z, hw, hd, y0, lid, c: Math.cos(yaw), s: Math.sin(yaw) }); }

  top(x, z) {
    const dx = x - this.x, dz = z - this.z, u = dx * this.c - dz * this.s, w = dx * this.s + dz * this.c;
    return Math.abs(u) > this.hw || Math.abs(w) > this.hd ? 0 : this.lid(u, w);
  }

  collide(pos, r, out) {
    const dx = pos.x - this.x, dz = pos.z - this.z;
    _own.x = dx * this.c - dz * this.s; _own.y = pos.y; _own.z = dx * this.s + dz * this.c;
    if (!pushOut(_own, r, -this.hw, this.hw, this.y0, this.lid, -this.hd, this.hd, _way)) return;
    pos.x = this.x + _own.x * this.c + _own.z * this.s; pos.y = _own.y; pos.z = this.z - _own.x * this.s + _own.z * this.c;
    out.hit = true; out.nx = _way.x * this.c + _way.z * this.s; out.ny = _way.y; out.nz = -_way.x * this.s + _way.z * this.c;
  }
}

/** The same with eight sides, `r` from its middle to each: a platform or a pointed roof, lid(d) high at d from the middle. */
class Eight {
  constructor(x, z, r, y0, lid) { Object.assign(this, { x, z, r, y0, lid }); }

  out(dx, dz) { return Math.max(Math.abs(dx), Math.abs(dz), (Math.abs(dx) + Math.abs(dz)) * Math.SQRT1_2); }

  top(x, z) { const d = this.out(x - this.x, z - this.z); return d > this.r ? 0 : this.lid(d); }

  collide(pos, r, out) {
    const dx = pos.x - this.x, dz = pos.z - this.z, d = Math.hypot(dx, dz), a = d > 1e-4 ? dx / d : 1, b = d > 1e-4 ? dz / d : 0;
    _own.x = d; _own.y = pos.y; _own.z = 0; // round, as near as makes no odds: a flat section through the middle
    if (!pushOut(_own, r, -this.r, this.r, this.y0, (u) => this.lid(Math.abs(u)), -1e3, 1e3, _way)) return;
    pos.x = this.x + a * _own.x; pos.y = _own.y; pos.z = this.z + b * _own.x;
    out.hit = true; out.nx = a * _way.x; out.ny = _way.y; out.nz = b * _way.x;
  }
}

/** A round steeple r wide at its foot y0 and `rise` high. */
export function pointed(city, x, z, r, y0, rise) {
  const long = Math.hypot(r, rise);
  shaped(city, r + 1.5, r + 1.5, y0 + rise, {
    x, z, y0,
    top(px, pz) { const d = Math.hypot(px - x, pz - z); return d > r ? 0 : y0 + rise * (1 - d / r); },
    collide(pos, by, out) { // straight out from its slanting side
      const dx = pos.x - x, dz = pos.z - z, d = Math.hypot(dx, dz), a = d > 1e-4 ? dx / d : 1, b = d > 1e-4 ? dz / d : 0;
      const push = by - ((d - r) * rise + (pos.y - y0) * r) / long;
      if (push <= 0 || pos.y < y0 - by || pos.y > y0 + rise + by) return;
      out.hit = true; out.nx = (a * rise) / long; out.ny = r / long; out.nz = (b * rise) / long;
      pos.x += out.nx * push; pos.y += out.ny * push; pos.z += out.nz * push;
    },
  });
}

const shaped = (city, hx, hz, y1, shape) => { city.addBox(shape.x - hx, shape.x + hx, shape.z - hz, shape.z + hz, shape.y0, y1, false).shape = shape; };

function raise(city, x, z, hw, hd, y0, y1, yaw = 0, lid = () => y1) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  shaped(city, hw * c + hd * s, hw * s + hd * c, y1, new Raised(x, z, hw, hd, y0, yaw, lid));
}

// ------------------------------------------------------------------
// The temple gateway tower
// ------------------------------------------------------------------
const GRANITE = 0x978671, SAND = 0xb79870, CREAM = 0xc4b08c, BLUSH = 0xa07a62, CORAL = 0x935a48, OCHRE = 0xa07c44, SAGE = 0x818b72, HOLLOW = 0x35261d, TEAK = 0x4b2f1d;
const STEP = 0.16, FOOT = STEP * 2; // two low steps up to the floor of the passage
const BASE = 12.5;                  // the stone base ends here and the painted storeys begin
const GATE = 2.6, LINTEL = 9.3;     // the doorway: half its width, and its height
const STOREYS = [[10.9, 8, 6], [9.75, 7.05, 5.6], [8.75, 6.2, 5.3], [7.9, 5.45, 5], [7.15, 4.8, 4.7], [6.5, 4.25, 4.4], [5.95, 3.8, 4]]; // half width, half depth, height
const EAVE = 0.46;                  // how far a storey's cornice stands out, for each unit of its size

/** [half width, half depth, height, y, size, how far the ledge it stands on reaches past its walls] of each storey. */
function storeys() {
  let y = BASE, W = 12, D = 9, eave = 0.5;
  return STOREYS.map(([w, d, h]) => {
    const it = { W: w, D: d, H: h, y, s: h / 6, ledge: [W + eave - w, D + eave - d] };
    [W, D, eave] = [w, d, EAVE * it.s]; y += h;
    return it;
  });
}
const CROWN = BASE + STOREYS.reduce((sum, s) => sum + s[2], 0);
// the vault over the top storey, from its front edge over to the back: [out, up]
const BARREL = mirror([[3.35, 0], [3.7, 1], [3.55, 2.3], [2.75, 3.7], [1.5, 4.65], [0, 5]]);
const SPRING = CROWN + 1.5, HULL = 5.5; // where the vault springs from, and half its length

function gopuramStone(g) {
  const W = 12, D = 9, top = BASE;
  g.courses(W + 0.75, D + 0.75, [[0.6, 0, GRANITE, 0.75], [0.6, STEP, GRANITE], [0, STEP, GRANITE, 0.8], [0, FOOT, GRANITE], [-0.75, FOOT, GRANITE]]);
  g.face([[-GATE, FOOT, D], [GATE, FOOT, D], [GATE, FOOT, -D], [-GATE, FOOT, -D]], GRANITE, 0.75);
  // the base: heavy courses, plain walls, a hanging row of petals and a broad cornice
  g.courses(W, D, [[0.5, FOOT, GRANITE, 0.7], [0.5, 0.95, GRANITE], [0.28, 1.1, GRANITE, 0.7], [0.28, 1.4, GRANITE, 0.75], [0.52, 1.55, GRANITE], [0.52, 1.85, GRANITE], [0.1, 2.1, GRANITE, 0.8], [0, 2.1, GRANITE, 0.8], [0, 6.4, GRANITE, 0.95], [0, LINTEL, GRANITE, 0.9]], GATE);
  g.courses(W, D, [[0, LINTEL, GRANITE, 0.9], [0, 10.9, GRANITE, 0.6], [0.2, 11, CREAM, 0.7], [0.2, 11.3, GRANITE, 0.45], [0.72, 11.5, SAND, 0.85], [0.82, 11.75, SAND], [0.6, 12.1, SAND], [0.36, 12.2, CORAL, 0.9], [0.36, top, SAND, 0.8], [-1.6, top, SAND, 0.6]]);
  for (let k = 0; k < 4; k++) {
    g.turn(k * PI / 2);
    const long = !(k % 2), L = long ? W : D, o = long ? D : W;
    const n = Math.round(L * 2 / 1.05), e = L / n;
    for (let i = 0; i < n; i++) { const u = -L + e * (2 * i + 1); g.face([[u, 10.25, o + 0.12], [u + e * 0.85, 10.55, o + 0.14], [u + e * 0.9, 11, o + 0.16], [u - e * 0.9, 11, o + 0.16], [u - e * 0.85, 10.55, o + 0.14]], i % 2 ? CREAM : SAND, [0.95, 0.85, 0.6, 0.6, 0.85]); }
    for (const u of long ? [-11.45, -9, -6.3, 6.3, 9, 11.45] : [-8.45, -5.7, -2.6, 2.6, 5.7, 8.45]) {
      g.block(u - 0.36, u + 0.36, 2.1, 9.7, o, o + 0.24, GRANITE, 'flr', 0.85, 0.95);
      g.block(u - 0.56, u + 0.56, 9.7, 10.25, o, o + 0.36, SAND, 'flrb', 0.95, 0.8);
    }
    for (const u of long ? [-7.65, 7.65] : [0]) { // a niche: posts, a dark back, an eave and an arched head
      g.face([[u - 0.55, 3, o + 0.03], [u + 0.55, 3, o + 0.03], [u + 0.55, 6.2, o + 0.03], [u - 0.55, 6.2, o + 0.03]], HOLLOW, [1.5, 1.5, 0.8, 0.8]);
      for (const s of [-1, 1]) g.block(u + s * 0.68 - 0.13, u + s * 0.68 + 0.13, 2.9, 6.2, o, o + 0.3, SAND, 'flr', 0.9, 0.85);
      g.block(u - 0.95, u + 0.95, 2.6, 2.9, o, o + 0.45, SAND, 'flrt', 0.8);
      g.block(u - 1.05, u + 1.05, 6.2, 6.5, o, o + 0.5, SAND, 'flrtb');
      g.gable(u, 6.5, o + 0.34, 0.75, [[1, CREAM], [0.62, CORAL]], 0.34);
    }
    if (!long) continue;
    // the doorway, in two orders, under a tall arch that breaks into the cornice
    for (const s of [-1, 1]) {
      const near = Math.min(s * GATE, s * 3.5), side = s > 0 ? 'fl' : 'fr';
      g.block(near, near + 0.9, FOOT, LINTEL, D, D + 0.62, SAND, 'flr', 0.8, 0.95);
      g.block(s * 3.05 - 0.2, s * 3.05 + 0.2, 1.2, LINTEL - 0.5, D + 0.62, D + 0.8, CREAM, 'flrt', 0.9, 1);
      g.block(near, near + 0.9, FOOT, 1.2, D + 0.62, D + 0.9, GRANITE, side + 't', 0.8);
    }
    g.block(-3.9, 3.9, LINTEL, LINTEL + 0.45, D, D + 0.95, CREAM, 'flrtb', 0.9);
    g.block(-3.5, 3.5, LINTEL + 0.45, LINTEL + 0.95, D, D + 0.72, CORAL, 'flr', 0.75);
    g.gable(0, LINTEL + 0.95, D + 1.05, 1.95, [[1, CREAM], [0.84, CORAL], [0.68, SAND], [0.42, HOLLOW]], 1, ARCH);
  }
  // the passage: walls, ribs, ceiling, and teak doors folded back against the sides
  g.turn(0);
  for (const s of [-1, 1]) {
    const wall = [[s * GATE, FOOT, s * D], [s * GATE, FOOT, -s * D], [s * GATE, LINTEL, -s * D], [s * GATE, LINTEL, s * D]];
    g.face([wall[1], wall[0], wall[3], wall[2]], GRANITE, [0.7, 0.7, 0.5, 0.5]);
    g.turn(-s * PI / 2);
    for (const u of [-6.6, -1.5, 1.5, 6.6]) g.block(u - 0.3, u + 0.3, FOOT, LINTEL, -GATE, -GATE + 0.13, SAND, 'flr', 0.7, 0.5);
    for (const u of [-4.1, 4.1]) {
      g.block(u - 1.25, u + 1.25, FOOT, 8.7, -GATE, -GATE + 0.12, TEAK, 'flrt', 1, 0.8);
      for (const y of [1.2, 3.6, 6, 8.2]) g.block(u - 1.2, u + 1.2, y, y + 0.2, -GATE + 0.12, -GATE + 0.15, OCHRE, 'f', 0.65, 0.65);
    }
    g.turn(0);
  }
  g.face([[-GATE, LINTEL, -D], [GATE, LINTEL, -D], [GATE, LINTEL, D], [-GATE, LINTEL, D]], GRANITE, 0.4);
  for (const z of [-6.6, -1.5, 1.5, 6.6]) g.block(-GATE, GATE, LINTEL - 0.35, LINTEL, z - 0.3, z + 0.3, SAND, 'fkb', 0.55, 0.45);
}

function storey(g, { W, D, H, y, s, ledge }, index) {
  const top = y + H, neck = top - 1.15 * s, wall = index % 2 ? BLUSH : SAND, roofs = index % 2 ? [SAGE, CORAL, OCHRE] : [CORAL, SAGE, OCHRE], e = EAVE * s;
  g.courses(W, D, [[0, y, wall, 0.6], [0, neck, CREAM, 0.55], [0.15 * s, neck + 0.06 * s, CREAM, 0.85], [0.15 * s, neck + 0.3 * s, SAND, 0.42], [e, neck + 0.45 * s, CREAM, 0.95], [e + 0.05 * s, neck + 0.68 * s, CREAM], [e * 0.55, neck + 0.95 * s, CORAL, 0.8], [e * 0.55, top, SAND, 0.7], [-1.5, top, SAND, 0.5]]);
  for (let k = 0; k < 4; k++) {
    g.turn(k * PI / 2);
    const long = !(k % 2), L = long ? W : D, o = long ? D : W, deep = ledge[long ? 1 : 0], far = L + ledge[long ? 0 : 1], bay = (long ? 1.6 : 1.15) * s;

    // pilasters under the cornice, dark niches between every other pair
    const n = Math.max(2, Math.round((L - bay) / (2.05 * s))), gap = (L - bay - 0.2 * s) / n;
    for (const side of [-1, 1]) for (let i = 1; i <= n; i++) {
      const u = side * (bay + gap * i);
      g.block(u - 0.18 * s, u + 0.18 * s, y, neck - 0.32 * s, o, o + 0.17 * s, CREAM, 'flr', 0.7, 0.9);
      g.block(u - 0.33 * s, u + 0.33 * s, neck - 0.32 * s, neck, o, o + 0.26 * s, CREAM, 'flrb', 0.9, 0.6);
      const v = u - side * gap / 2, half = Math.min(0.34 * s, gap / 2 - 0.24 * s);
      if (half > 0.1) g.face([[v - half, y + 0.42 * H, o + 0.02], [v + half, y + 0.42 * H, o + 0.02], [v + half, neck - 0.55 * s, o + 0.02], [v - half, neck - 0.55 * s, o + 0.02]], i % 2 ? HOLLOW : BLUSH, i % 2 ? 1 : 0.72);
    }
    // the middle bay, stepped forward: an opening on the long sides, a niche on the short
    const p = o + 0.42 * s, w = bay * 0.45, tall = y + 0.6 * H, back = long ? o + 0.02 : p - 0.12 * s;
    g.block(-bay, -w, y, neck, o, p, wall, 'fl', 0.75, 0.75); g.block(w, bay, y, neck, o, p, wall, 'fr', 0.75, 0.75);
    g.block(-w, w, tall, neck, o, p, wall, 'f', 0.75, 0.75);
    g.face([[-w, y, back], [w, y, back], [w, tall, back], [-w, tall, back]], HOLLOW, 0.8);
    g.face([[-w, y, p], [-w, y, back], [-w, tall, back], [-w, tall, p]], SAND, 0.6); g.face([[w, y, back], [w, y, p], [w, tall, p], [w, tall, back]], SAND, 0.6);
    for (const side of [-1, 1]) for (const at of long ? [0.62, 0.95] : [0.8]) g.block(side * bay * at - 0.15 * s, side * bay * at + 0.15 * s, y, tall, p, p + 0.2 * s, CREAM, 'flr', 0.8, 0.95);
    g.block(-bay * 1.15, bay * 1.15, tall, tall + 0.24 * s, o, p + 0.42 * s, CREAM, 'flrtb', 0.95);
    g.gable(0, tall + 0.24 * s, p + 0.3 * s, bay * 0.8, [[1, CREAM], [0.78, roofs[1]], [0.45, HOLLOW]], 0.75 * s);

    // the row of little pavilions along the ledge: square ones on the corners, long ones with a barrel roof, narrow ones showing their arch
    const q = 0.8 * s, from = bay * 1.2, to = far - 2.05 * q, front = o + deep - 0.12, body = 1.2 * s, door = 1.02 * s;
    const eaves = (u0, u1) => g.block(u0 - 0.13 * s, u1 + 0.13 * s, y + body, y + body + 0.17 * s, front - 0.9 * s, front + 0.13 * s, CREAM, 'flrtb', 1);
    for (const side of [-1, 1]) {
      const middle = side * lerp(from, to, 0.5), half = Math.min(1.35 * s, (to - from) / 2 - 0.05);
      g.block(middle - half * 0.9, middle + half * 0.9, y, y + body, o, front, SAND, 'flr', 0.7, 0.85);
      for (const a of [-0.42, 0.42]) g.face([[middle + (a - 0.26) * half, y + 0.18 * s, front + 0.02], [middle + (a + 0.26) * half, y + 0.18 * s, front + 0.02], [middle + (a + 0.26) * half, y + door, front + 0.02], [middle + (a - 0.26) * half, y + door, front + 0.02]], HOLLOW, 1.1);
      eaves(middle - half * 0.9, middle + half * 0.9);
      const r = 0.74 * s, oc = front - 0.66 * s, yc = y + body + 0.17 * s;
      g.vault(middle - half * 0.95, middle + half * 0.95, [...HOOD.slice(0, 4), [-0.95, 0]].map(([a, b]) => [oc + a * r, yc + b * r]), roofs[0], 'lr');
      g.gable(middle, yc, oc + r * 1.06, 0.52 * s, [[1, CREAM], [0.6, HOLLOW]], 0, BUD);
      // the narrow ones where there is room beside it
      const room = (to - from) / 2 - half;
      if (room > 0.95 * s) for (const a of [-1, 1]) {
        const u = middle + a * (half + room / 2), h = Math.min(0.5 * s, room * 0.42);
        g.block(u - h, u + h, y, y + body, o, front - 0.15 * s, BLUSH, 'flr', 0.7, 0.85);
        g.face([[u - h * 0.5, y + 0.15 * s, front - 0.13 * s], [u + h * 0.5, y + 0.15 * s, front - 0.13 * s], [u + h * 0.5, y + door, front - 0.13 * s], [u - h * 0.5, y + door, front - 0.13 * s]], HOLLOW);
        g.gable(u, y + body, front, h * 1.25, [[1, CREAM], [0.62, roofs[2]]], 0.8 * s, BUD);
      }
    }
    // the corner one at this side's right-hand end
    const u = far - q - 0.12, c = front - q, R = q * Math.SQRT2, b = y + body;
    g.spin(u, c, 4, [[R * 0.88, y, SAND, 0.7], [R * 0.88, b, CREAM, 0.85], [R * 1.14, b + 0.07 * s, CREAM], [R * 1.03, b + 0.25 * s, roofs[1], 0.9], [R * 1.04, b + 0.75 * s, roofs[1]], [R * 0.6, b + 1.35 * s, roofs[1]], [0, b + 2 * s, OCHRE]], { phase: PI / 4 });
    for (const [turned, a, o2] of [[0, u, front], [1, 0, 0]]) {
      const f = q * 0.3, d = 0.88 * q + 0.02;
      if (!turned) g.face([[a - f, y + 0.18 * s, c + d], [a + f, y + 0.18 * s, c + d], [a + f, y + door, c + d], [a - f, y + door, c + d]], HOLLOW, 1.1);
      else g.face([[u + d, y + 0.18 * s, c + f], [u + d, y + 0.18 * s, c - f], [u + d, y + door, c - f], [u + d, y + door, c + f]], HOLLOW, 1.1);
    }
  }
  g.turn(0);
}

function crown(g, brass) {
  const [W, D] = [5.3, 3.15], y = CROWN;
  g.courses(W, D, [[0, y, BLUSH, 0.6], [0, y + 1, CREAM, 0.6], [0.5, y + 1.12, CREAM, 0.9], [0.55, y + 1.35, CREAM], [0.3, SPRING, SAND, 0.9], [-1, SPRING, SAND, 0.7]]);
  for (let k = 0; k < 4; k++) {
    g.turn(k * PI / 2);
    const L = k % 2 ? D : W, o = k % 2 ? W : D, n = k % 2 ? 4 : 7;
    for (let i = 0; i < n; i++) { const u = -L + 0.2 + (i / (n - 1)) * (L * 2 - 0.4); g.block(u - 0.16, u + 0.16, y, y + 1, o, o + 0.16, CREAM, 'flr', 0.7, 0.8); }
  }
  g.turn(0);
  // the vault, in panels between coloured ribs
  const panels = 5, rib = 0.24, wide = (HULL * 2 - rib) / panels, over = BARREL.map(([o, h]) => [o, SPRING + h]);
  for (let i = 0; i < panels; i++) {
    const u = -HULL + rib / 2 + i * wide;
    g.vault(u + (i ? rib / 2 : 0), u + wide - rib / 2, over, i % 2 ? SAND : CREAM, '', 0.95);
    if (i) g.vault(u - rib / 2, u + rib / 2, over, CORAL);
  }
  for (const k of [0, 2]) { // arched windows along both flanks
    g.turn(k * PI / 2);
    for (const u of [-3.5, 0, 3.5]) g.gable(u, SPRING, BARREL[1][0] + 0.25, u ? 1.05 : 1.35, [[1, CREAM], [0.8, u ? SAGE : CORAL], [0.5, HOLLOW]], 1.3);
  }
  for (const k of [1, 3]) { // the great arch at each end, drawn up into a horn above the vault, with a ring of petals
    g.turn(k * PI / 2);
    const r = 3.8, o = HULL + 0.35, ring = (t) => HORN.map(([a, b]) => [a * r * t, SPRING + b * r * t + (1 - t) * r * 0.12]);
    g.gable(0, SPRING, o, r, [[1, CREAM], [0.88, CORAL], [0.68, SAND], [0.5, SAGE], [0.32, HOLLOW]], 0.8, HORN);
    const foot = ring(0.7), tip = ring(0.86);
    for (let i = 0; i + 1 < foot.length; i++) g.face([[...foot[i + 1], o + 0.09], [...foot[i], o + 0.09], [(tip[i][0] + tip[i + 1][0]) / 2, (tip[i][1] + tip[i + 1][1]) / 2, o + 0.1]], CREAM);
    g.turn(k * PI / 2 + PI); // its back stands above the vault, seen from the far side
    g.face(ring(1).map(([a, b]) => [a, b, -o + 0.8]), SAND, 0.8);
  }
  g.turn(0);
  // brass finials along the ridge: a pot, a neck and a spike
  const ridge = SPRING + BARREL[5][1] - 0.05;
  for (let i = 0; i < 7; i++) {
    const u = (i - 3) * 1.45;
    brass.spin(u, 0, 5, [[0.2, ridge, BRASS], [0.46, ridge + 0.5, BRASS], [0.36, ridge + 0.85, BRASS], [0.1, ridge + 1.05, BRASS], [0.2, ridge + 1.3, BRASS], [0.06, ridge + 1.75, BRASS], [0, ridge + 3.7, BRASS]], { smooth: true });
  }
}
const BRASS = 0x8f6426;

/** A stone pillar ringed with lamp dishes, as stands before the gate. */
function lampPillar(g, brass, u, o) {
  const rings = [2.3, 3.3, 4.3, 5.3];
  g.block(u - 0.75, u + 0.75, 0, 0.45, o - 0.75, o + 0.75, GRANITE, 'flrtk', 0.75);
  g.block(u - 0.52, u + 0.52, 0.45, 1.2, o - 0.52, o + 0.52, GRANITE, 'flrtk', 0.85);
  g.spin(u, o, 6, [[0.36, 1.2, GRANITE, 0.8], ...rings.flatMap((y, i) => [[0.32 - i * 0.03, y, SAND, 0.7], [0.58 - i * 0.05, y + 0.1, SAND], [0.3 - i * 0.03, y + 0.2, GRANITE, 0.85]]), [0.2, 6, SAND], [0.36, 6.15, SAND], [0, 6.2, SAND]]);
  brass.spin(u, o, 6, [[0.12, 6.15, BRASS], [0.34, 6.45, BRASS], [0.3, 6.5, BRASS, 0.6], [0, 6.4, BRASS, 0.5]], { smooth: true });
}
const PILLARS = [[-6.2, 13.4], [6.2, 13.4]];

const SPIRE = mirror([[0.86, 0], [1, 0.42], [0.55, 1.12], [0, 1.68]]);
/** The tower in a few hundred triangles, for the skyline. */
function farGopuram(g) {
  g.courses(12, 9, [[0.5, 0, GRANITE, 0.75], [0, 2, GRANITE, 0.85], [0, 11, SAND, 0.6], [0.8, 11.5, SAND], [-1.4, BASE, SAND, 0.65]]);
  for (const k of [0, 2]) { g.turn(k * PI / 2); g.face([[-GATE, 0, 9.55], [GATE, 0, 9.55], [GATE, LINTEL, 9.05], [-GATE, LINTEL, 9.05]], HOLLOW); }
  storeys().forEach(({ W, D, H, y, s, ledge }, index) => {
    const neck = y + H - 1.15 * s, e = EAVE * s;
    g.courses(W, D, [[0, y, index % 2 ? BLUSH : SAND, 0.72], [0, neck, CREAM, 0.5], [e, neck + 0.5 * s, CREAM, 0.97], [-1.2, y + H, SAND, 0.6]]);
    for (let k = 0; k < 4; k++) {
      g.turn(k * PI / 2);
      const long = !(k % 2), far = (long ? W + ledge[0] : D + ledge[1]) - 0.15, wall = long ? D : W, o = (long ? D + ledge[1] : W + ledge[0]) - 0.3, bay = (long ? 1.6 : 1.15) * s, n = long ? 2 : 1;
      for (const side of [-1, 1]) {
        const patch = (t0, t1, y0, y1, o0, o1, hex, shade) => { const [a, b] = [side * lerp(bay, far, t0), side * lerp(bay, far, t1)].sort((p, q) => p - q); g.face([[a, y0, o0], [b, y0, o0], [b, y1, o1], [a, y1, o1]], hex, shade); };
        // the pavilions, as patches of their colours
        if (long) patch(0.1, 0.66, y, y + 2 * s, o, o - 0.3, [CREAM, SAND][index % 2], [0.65, 0.65, 0.92, 0.92]);
        patch(long ? 0.74 : 0.5, 1, y, y + 2.3 * s, o, o - 0.3, [SAGE, CORAL][index % 2], [0.65, 0.65, 0.88, 0.88]);
        if (long) for (let i = 0; i < n; i++) patch((i + 0.35) / (n + 0.2), (i + 0.7) / (n + 0.2), y + 2 * s, neck - 0.4 * s, wall + 0.05, wall + 0.05, HOLLOW, 1.5); // and the niches above them
      }
      if (long) g.face([[-0.7 * s, y, o], [0.7 * s, y, o], [0.7 * s, y + 0.62 * H, D + 0.45 * s], [-0.7 * s, y + 0.62 * H, D + 0.45 * s]], HOLLOW);
    }
    g.turn(0);
  });
  g.courses(5.3, 3.15, [[0, CROWN, BLUSH, 0.6], [0.5, CROWN + 1.1, CREAM], [0.3, SPRING, CREAM]]);
  g.vault(-HULL, HULL, [BARREL[0], BARREL[2], BARREL[3], BARREL[5], BARREL[7], BARREL[8], BARREL[10]].map(([o, h]) => [o, SPRING + h]), CREAM, '', 0.95);
  for (const k of [1, 3]) { g.turn(k * PI / 2); g.gable(0, SPRING, HULL + 0.3, 3.8, [[1, CREAM], [0.75, CORAL]], 0, SPIRE); }
  g.turn(0);
  for (let i = 0; i < 7; i++) g.spin((i - 3) * 1.45, 0, 3, [[0.42, SPRING + 4.9, BRASS], [0, SPRING + 8.4, BRASS]]);
}

/** The South Indian gateway tower on its paved block. The doorway runs through it from north to south. Draws itself at both distances. */
export function buildGopuram(parent, city, x, z) {
  const g = new Mason(), brass = new Mason(), plain = new Mason(), floors = storeys();
  gopuramStone(g);
  floors.forEach((s, i) => storey(g, s, i));
  crown(g, brass);
  for (const [u, o] of PILLARS) lampPillar(g, brass, u, o);
  farGopuram(plain);
  const it = lod(parent, x, z, [[g, weathered()], [brass, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.48 })]], plain, 350);

  // solid: the steps, the base on either side of the doorway, and all above it only to those above it
  city.addBox(x - 13.35, x + 13.35, z - 10.35, z + 10.35, 0, STEP, false);
  city.addBox(x - 12.75, x + 12.75, z - 9.75, z + 9.75, 0, FOOT, false);
  for (const s of [-1, 1]) city.addBox(x + Math.min(s * (GATE - 0.13), s * 12.35), x + Math.max(s * (GATE - 0.13), s * 12.35), z - 9.4, z + 9.4, 0, BASE);
  raise(city, x, z, GATE, 9.6, LINTEL - 0.35, BASE);
  raise(city, x, z, 3.8, 10, LINTEL, BASE); // the lintel and the arch on it stand out over the way in
  raise(city, x, z, 12.75, 9.75, 11.3, BASE);
  for (const { W, D, H, y, s, ledge } of floors) {
    // the ledge: open before the middle bays, elsewhere as high as the roofs of the pavilions on it
    const X = W + ledge[0] - 0.12, Z = D + ledge[1] - 0.12, q = 0.84 * s;
    raise(city, x, z, X, Z, y, y + 3.2 * s, 0, (u, w) => {
      const a = Math.abs(u), b = Math.abs(w), corner = Math.max(Math.abs(a - X + q), Math.abs(b - Z + q)) / q;
      if (corner < 1) return y + s * (3.2 - 1.5 * corner);
      return b > D ? (a < 1.9 * s ? y : y + 2.2 * s) : a > W && b < 1.4 * s ? y : y + 2.2 * s;
    });
    raise(city, x, z, 1.6 * s, D + 0.6 * s, y, y + H * 0.75); raise(city, x, z, W + 0.6 * s, 1.15 * s, y, y + H * 0.75); // the middle bays
    raise(city, x, z, W + 0.17 * s, D + 0.17 * s, y, y + H);
    raise(city, x, z, W + 0.5 * s, D + 0.5 * s, y + H - 0.8 * s, y + H); // and the cornice
  }
  raise(city, x, z, HULL + 0.35, BARREL[1][0], CROWN, SPRING + BARREL[5][1], 0, (u, w) => {
    const d = Math.abs(w), i = BARREL.slice(1, 6).findIndex(([o]) => d >= o) + 1; // between which two points of the vault
    if (i <= 1) return SPRING + BARREL[1][1];
    const [a, b] = [BARREL[i - 1], BARREL[i]];
    return SPRING + lerp(a[1], b[1], (a[0] - d) / (a[0] - b[0]));
  });
  for (let i = 0; i < 7; i++) city.solids.post(x + (i - 3) * 1.45, z, 0.35, SPRING + 7.6, SPRING + 4.6);
  for (const [u, o] of PILLARS) { city.addBox(x + u - 0.75, x + u + 0.75, z + o - 0.75, z + o + 0.75, 0, 1.2, false); city.solids.post(x + u, z + o, 0.45, 6.5); }
  return it;
}

// ------------------------------------------------------------------
// The bandstand
// ------------------------------------------------------------------
const SLAB = 0xa3927a, EDGE = 0x8d7c67, CLAY = 0x7b4a36, CLAYPALE = 0x8f5e47, TILE = 0x9d5b3d, HIP = 0x7f4c36, UNDERSIDE = 0x5f4231;
const PLATFORM = 0.42, STAND = 3.7, WALLHEAD = 3.2; // the floor, how far out the columns stand, and where the roof sits on them
const LOWER = [[5, 3.05], [1.55, 4.95]], UPPER = [[2.05, 5.1], [0.1, 6.05]]; // the two tiers of the roof, eaves to top: [to a corner, y]
const PETAL = PI / 8; // eight-sided, with flat sides to north, south, east and west
const FLAT = Math.cos(PETAL), SEAT = STAND * FLAT;

/** Tiled roof of eight slopes: courses of tiles, each a little proud of the next, and ridges down the corners. */
function tiled(g, [[R, y0], [r, y1]], courses, wide, rng) {
  const at = (a, t, lift = 0) => { const k = lerp(R, r, t); return [Math.sin(a) * k, lerp(y0, y1, t) + lift, Math.cos(a) * k]; };
  const mix = (p, q, t) => p.map((v, i) => lerp(v, q[i], t));
  for (let j = 0; j < 8; j++) {
    const a = PETAL + j * PI / 4, b = a + PI / 4;
    for (let i = 0; i < courses; i++) {
      const t0 = i / courses, t1 = (i + 1) / courses, lip = 0.035, p = at(a, t0, lip), q = at(b, t0, lip), u = at(a, t1), v = at(b, t1);
      const n = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[2] - q[2]) / wide));
      for (let k = 0; k < n; k++) {
        const f = 0.74 + rng() * 0.42, m = k / n, e = (k + 1) / n;
        g.face([mix(p, q, m), mix(p, q, e), mix(u, v, e), mix(u, v, m)], TILE, [f, f, f * 0.86, f * 0.86]);
      }
      g.face([at(a, t0), at(b, t0), q, p], HIP, 0.85);
    }
    const c = Math.sin(a), s = Math.cos(a), e = 0.12, side = (t, k, lift) => { const p = at(a, t, lift); return [p[0] + s * e * k, p[1], p[2] - c * e * k]; };
    g.face([side(0, -1, -0.02), at(a, 0, 0.13), at(a, 1, 0.1), side(1, -1, -0.04)], HIP, 1.15); g.face([at(a, 0, 0.13), side(0, 1, -0.02), side(1, 1, -0.04), at(a, 1, 0.1)], HIP, 1.15);
    g.face([side(0, -1, -0.02), side(0, 1, -0.02), at(a, 0, 0.13)], HIP);
  }
}

function bandstand() {
  const g = new Mason(), rng = mulberry32(77), eight = { phase: PETAL };
  g.spin(0, 0, 8, [[4.95, 0, EDGE, 0.75], [4.95, PLATFORM / 2, SLAB], [4.5, PLATFORM / 2, EDGE, 0.75], [4.5, PLATFORM, SLAB], [4.1, PLATFORM, EDGE], [3.3, PLATFORM, SLAB, 0.92], [0, PLATFORM, SLAB, 0.8]], eight);
  for (let k = 0; k < 8; k++) {
    const a = k * PI / 4 + PETAL, u = Math.sin(a) * STAND, o = Math.cos(a) * STAND;
    g.spin(u, o, 8, [[0.33, PLATFORM, SLAB, 0.8], [0.33, 0.66, CLAYPALE], [0.25, 0.78, CLAY], [0.21, WALLHEAD - 0.42, CLAYPALE, 0.75], [0.33, WALLHEAD - 0.2, CLAYPALE, 0.7]], { smooth: true });
    if (!(k % 2)) { // a stone seat in each of the four corner bays; the way in from the four sides stays open
      g.turn(a + PI / 8); g.block(-1, 1, PLATFORM, PLATFORM + 0.36, SEAT - 0.17, SEAT + 0.17, EDGE, 'flrk', 0.8); g.block(-1.08, 1.08, PLATFORM + 0.36, PLATFORM + 0.45, SEAT - 0.23, SEAT + 0.23, SLAB, 'flrktb');
    }
    g.turn(0);
  }
  // the beam round the tops of the columns, then the boarded underside and the fascia
  const beam = (r, y) => [r / FLAT, y];
  g.spin(0, 0, 8, [[...beam(3.25, WALLHEAD + 0.24), CLAY, 0.45], [...beam(3.25, WALLHEAD - 0.2), CLAY, 0.6], [...beam(3.62, WALLHEAD - 0.2), CLAYPALE, 0.75], [...beam(3.62, WALLHEAD + 0.24), CLAYPALE, 0.6]], eight);
  g.spin(0, 0, 8, [[0, 4.1, UNDERSIDE, 0.6], [3.7, WALLHEAD + 0.3, UNDERSIDE, 0.6], [LOWER[0][0] - 0.04, LOWER[0][1] - 0.13, CLAYPALE, 0.75], [LOWER[0][0], LOWER[0][1], CLAYPALE]], eight);
  tiled(g, LOWER, 7, 0.57, rng);
  g.spin(0, 0, 8, [[LOWER[1][0], LOWER[1][1] - 0.05, CLAYPALE, 0.6], [LOWER[1][0], UPPER[0][1] - 0.02, CLAYPALE, 0.5], [UPPER[0][0], UPPER[0][1] - 0.07, HIP, 0.8], [UPPER[0][0], UPPER[0][1], HIP]], eight);
  tiled(g, UPPER, 4, 0.52, rng);
  g.spin(0, 0, 6, [[0.2, 6, CLAYPALE], [0.24, 6.16, CLAYPALE], [0.09, 6.26, CLAYPALE], [0.15, 6.38, CLAYPALE], [0.03, 6.5, CLAYPALE], [0, 6.75, CLAYPALE]], { smooth: true });
  return g;
}

function farBandstand() {
  const g = new Mason(), eight = { phase: PETAL };
  g.spin(0, 0, 8, [[4.95, 0, EDGE, 0.8], [4.5, PLATFORM, SLAB, 0.85], [0, PLATFORM, SLAB, 0.8]], eight);
  for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PETAL; g.spin(Math.sin(a) * STAND, Math.cos(a) * STAND, 3, [[0.26, PLATFORM, CLAY], [0.26, WALLHEAD + 0.1, CLAY, 0.7]]); }
  g.spin(0, 0, 8, [[0, 4, UNDERSIDE, 0.6], [LOWER[0][0], LOWER[0][1] - 0.1, TILE, 0.8], [LOWER[1][0], LOWER[1][1], CLAYPALE, 0.6], [LOWER[1][0], UPPER[0][1] + 0.1, CLAYPALE, 0.5]], eight);
  g.spin(0, 0, 8, [[UPPER[0][0], UPPER[0][1], TILE, 0.82], [0, 6.3, TILE, 0.9]], eight);
  return g;
}

/** Bandstands at places [{ x, z, y? }]. Returns their tiles, to be given the focus with .update() as the lamps are. */
export function pavilions(parent, city, places) {
  const material = weathered();
  const tiles = new Tiled(parent, places.map(({ x, z, y = 0 }) => ({ x, z, matrix: matrix(x, y, z) })), [
    { geometry: bandstand().geometry(), material, to: 170, shadow: true },
    { geometry: farBandstand().geometry(), material, from: 170, to: 1500 },
  ], 208);
  for (const { x, z, y = 0 } of places) {
    const wide = 4.95 * FLAT, inner = 4.5 * FLAT, eave = LOWER[0][0] * FLAT, tip = LOWER[1][0] * FLAT, cap = UPPER[0][0] * FLAT;
    shaped(city, wide, wide, y + PLATFORM, new Eight(x, z, wide, y, (d) => y + (d > inner ? PLATFORM / 2 : PLATFORM)));
    shaped(city, eave, eave, y + 6.1, new Eight(x, z, eave, y + WALLHEAD - 0.2, (d) => y + (d < cap ? lerp(6.1, UPPER[0][1], d / cap) : lerp(LOWER[1][1], LOWER[0][1] + 0.1, (d - tip) / (eave - tip)))));
    for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PETAL; city.solids.post(x + Math.sin(a) * STAND, z + Math.cos(a) * STAND, 0.26, y + WALLHEAD, y); if (!(k % 2)) city.solids.block(x + Math.sin(a + PETAL) * SEAT, z + Math.cos(a + PETAL) * SEAT, a + PETAL, 1.08, 0.23, y + PLATFORM + 0.45, y); }
  }
  return tiles;
}

// ------------------------------------------------------------------
// The building site
// ------------------------------------------------------------------
const CONCRETE = 0x8f877b, FRESH = 0xa0978a, SOFFIT = 0x6f685e, BRICK = 0x7f5343, RUST = 0x553a2c, NET = 0x43624e, BAMBOO = 0x8c6c3f, PLANK = 0x77603f, CRANE = 0xae7112, STEEL = 0x55585c, SHEET = 0x566870, EARTH = 0x86705a;
const HARD = 0.12; // the rolled earth stands this far above the street

/** A square lattice tower or boom from y0 to y1, or lying down through `place(across, along, up)`. */
function lattice(g, half, from, to, pitch, place, sides) {
  const n = Math.max(1, Math.round((to - from) / pitch)), step = (to - from) / n, corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (const [a, b] of corners) g.rod(place(a * half, from, b * half), place(a * half, to, b * half), half * 0.13, CRANE, 4);
  for (let s = 0; s < sides; s++) {
    const [p, q] = [corners[s], corners[(s + 1) % 4]];
    for (let i = 0; i < n; i++) {
      const [a, b] = i % 2 ? [p, q] : [q, p], lo = from + i * step, wide = half * 0.09, w0 = place(0, 0, 0), w1 = place(0, wide, 0), across = w1.map((v, k) => v - w0[k]);
      g.strap(place(a[0] * half, lo, a[1] * half), place(b[0] * half, lo + step, b[1] * half), across, CRANE, 0.85);
      if (!(i % 2)) g.strap(place(p[0] * half, lo, p[1] * half), place(q[0] * half, lo, q[1] * half), across, CRANE, 0.85);
    }
  }
}

/** Everything the two distances and the solids have to agree on. */
function plan(w, d, h) {
  const x0 = -w / 2 + 2.4, x1 = w / 2 - 6.2, z0 = -d / 2 + 2.4, z1 = d / 2 - 2.8; // the frame; the crane and the stores have the strip beside it
  const n = Math.max(2, Math.round(h / 3.7)), nx = Math.max(2, Math.round((x1 - x0) / 5.6)), nz = Math.max(2, Math.round((z1 - z0) / 5.6));
  return { x0, x1, z0, z1, n, nx, nz, floor: h / n, bx: (x1 - x0) / nx, bz: (z1 - z0) / nz, mast: [w / 2 - 2.9, -d * 0.08], turn: 0.32, jib: h + 13, reach: Math.max(26, w * 1.05), tail: 12.5 };
}

function frame(g, p, h, rng) {
  const { x0, x1, z0, z1, n, nx, nz, floor, bx, bz } = p, half = 0.27, last = x0 + bx * Math.ceil(nx * 0.6);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = x0 + i * bx, z = z0 + j * bz, top = h + (x > last + 0.1 ? -0.4 : 0.9 + (i * 3 + j * 5) % 3 * 0.5);
    g.block(x - half, x + half, 0, top, z - half, z + half, CONCRETE, 'flrkt', 0.8, 1.05);
    for (const s of [-1, 1]) g.rod([x + s * 0.16, top, z + s * 0.12], [x + s * 0.18, top + 1.3 + ((i + j) % 2) * 0.4, z + s * 0.1], 0.035, RUST);
  }
  for (let k = 1; k <= n; k++) {
    const y = k * floor, out = 0.35, end = k === n ? last + 1.2 : x1 + out, tone = 0.92 + rng() * 0.16, new_ = k > n - 3;
    g.block(x0 - out, end, y - 0.26, y, z0 - out, z1 + out, new_ ? FRESH : CONCRETE, 'flrkt', tone, tone);
    g.block(x0 - out, end, y - 0.26, y, z0 - out, z1 + out, SOFFIT, 'b', 0.75);
    // beams under it, along the edges and from column to column
    for (let j = 0; j <= nz; j++) g.block(x0, end - out, y - 0.68, y - 0.26, z0 + j * bz - 0.16, z0 + j * bz + 0.16, j % nz ? SOFFIT : CONCRETE, 'fkb', 0.8, 0.65);
    for (const i of [0, nx]) if (k < n || !i) g.block(x0 + i * bx - 0.16, x0 + i * bx + 0.16, y - 0.68, y - 0.26, z0, z1, CONCRETE, 'lrb', 0.8, 0.65);
  }
  // steel props under the two newest floors
  for (const k of [n - 2, n - 1]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + (i + 0.5) * bx, z = z0 + (j + 0.5) * bz;
    if (k < n - 1 || x < last) g.rod([x, k * floor, z], [x, (k + 1) * floor - 0.26, z], 0.06, RUST);
  }
  // the lift shaft, a storey ahead of the rest
  const c = core(p);
  g.block(c.x - c.hw, c.x + c.hw, 0, h + 2.6, c.z - c.hd, c.z + c.hd, CONCRETE, 'flrkt', 0.75, 1);
  for (let k = 0; k < n; k++) for (const u of [-0.5, 0.5]) { const y = k * floor + HARD, x = c.x + u * c.hw; g.face([[x - 0.6, y, c.z + c.hd + 0.02], [x + 0.6, y, c.z + c.hd + 0.02], [x + 0.6, y + 2.2, c.z + c.hd + 0.02], [x - 0.6, y + 2.2, c.z + c.hd + 0.02]], 0x2b2723); }
}
const core = (p) => ({ x: p.x0 + p.bx * (Math.floor(p.nx / 2) + 0.5), z: p.z0 + p.bz * (Math.floor(p.nz / 2) + 0.5), hw: p.bx * 0.42, hd: p.bz * 0.36 });

/** The bays walled in brick, from the street up to a different floor each: [middle, yaw, floors]. The front stays open in the middle. */
function bays(p, rng) {
  const { x0, x1, z0, z1, n, nx, nz, bx, bz } = p, list = [], most = Math.min(5, Math.max(1, Math.floor(n * 0.3)));
  for (const [count, wide, at] of [[nx, bx, (t) => [x0 + t, z1, 0]], [nz, bz, (t) => [x1, z1 - t, PI / 2]], [nx, bx, (t) => [x1 - t, z0, PI]], [nz, bz, (t) => [x0, z0 + t, -PI / 2]]]) {
    for (let i = 0; i < count; i++) {
      const [x, z, yaw] = at((i + 0.5) * wide), front = yaw === 0 && Math.abs(i + 0.5 - count / 2) < 1;
      const floors = front ? 0 : Math.max(0, Math.round(most * (0.35 + rng() * 0.8)) - (yaw === 0 ? 1 : 0));
      if (floors) list.push({ x, z, yaw, half: wide / 2 - 0.27, floors });
    }
  }
  return list;
}

function brickwork(g, p, walls, rng) {
  for (const b of walls) {
    g.turn(b.yaw, b.x, b.z);
    for (let k = 0; k < b.floors; k++) {
      const y0 = k ? k * p.floor : 0, y1 = (k + 1) * p.floor - 0.68, part = k === b.floors - 1 && rng() < 0.4, top = part ? lerp(y0, y1, 0.62) : y1, tone = 0.85 + rng() * 0.25;
      const w = b.half, v = Math.min(0.95, w * 0.42), sill = y0 + 1, head = part ? top : y0 + 2.45, o = 0.1;
      g.block(-w, -v, y0, top, -o, o, BRICK, part ? 'fkt' : 'fk', tone * 0.9, tone); g.block(v, w, y0, top, -o, o, BRICK, part ? 'fkt' : 'fk', tone * 0.9, tone);
      g.block(-v, v, y0, sill, -o, o, BRICK, 'fkt', tone * 0.9, tone);
      if (!part) { g.block(-v, v, head, top, -o, o, BRICK, 'fk', tone); g.block(-v - 0.2, v + 0.2, head, head + 0.2, -o - 0.04, o + 0.04, CONCRETE, 'fkb', 0.95); }
      g.face([[-v, sill, o], [-v, sill, -o], [-v, head, -o], [-v, head, o]], BRICK, 0.7); g.face([[v, sill, -o], [v, sill, o], [v, head, o], [v, head, -o]], BRICK, 0.7);
    }
  }
  g.turn(0);
}

/** Where the green net hangs: along the front, over the upper floors. */
const netting = (p) => ({ u0: p.x0 - 0.4, u1: p.x0 + p.bx * Math.max(1, Math.round(p.nx * 0.6)), k0: Math.floor(p.n * 0.5), k1: Math.max(1, p.n - 2) });
function net(g, p, rng) {
  const { u0, u1, k0, k1 } = netting(p), across = Math.max(2, Math.round((u1 - u0) / 2.8)), wide = (u1 - u0) / across;
  // it hangs in folds: every corner bellies out and catches the light a little differently
  const grid = (f) => Array.from({ length: k1 - k0 + 1 }, () => Array.from({ length: across + 1 }, f)), bulge = grid(() => p.z1 + 0.45 + rng() * 0.4), folds = grid(() => 0.65 + rng() * 0.6);
  for (let k = k0; k < k1; k++) for (let i = 0; i < across; i++) {
    if (rng() < (k === k1 - 1 ? 0.35 : 0.04)) continue; // not all of the top row is up, and a sheet is missing here and there
    const a = u0 + i * wide, b = a + wide, y0 = k * p.floor, y1 = y0 + p.floor, j = k - k0, B = bulge[j], T = bulge[j + 1], F = folds[j], U = folds[j + 1];
    g.sheet([[a + 0.04, y0 + 0.06, B[i]], [b - 0.04, y0 + 0.06, B[i + 1]], [b - 0.04, y1, T[i + 1]], [a + 0.04, y1, T[i]]], NET, [F[i], F[i + 1], U[i + 1], U[i]]);
  }
  // a catch net held out on poles below it, round the front
  const y = k0 * p.floor, o = p.z1 + 0.35, far = 2;
  for (let u = u0; u < p.x1 + 0.1; u += wide) {
    g.rod([u, y - 0.2, o], [u, y + 0.75, o + far], 0.05, RUST);
    if (u + wide < p.x1 + 0.1) g.sheet([[u, y - 0.15, o], [u + wide, y - 0.15, o], [u + wide, y + 0.7, o + far], [u, y + 0.7, o + far]], NET, [0.75, 0.75, 1, 1]);
  }
}

/** Bamboo scaffolding up the side away from the crane. */
const staging = (p) => ({ x: p.x0 - 1.1, top: Math.min(p.n - 2, Math.max(2, Math.round(p.n * 0.62))) * p.floor });
function scaffold(g, p, rng) {
  const { x, top } = staging(p), n = Math.round((p.z1 - p.z0) / 2.6), step = (p.z1 - p.z0) / n, lifts = Math.round(top / (p.floor / 2)), rise = top / lifts;
  for (const o of [x - 0.55, x + 0.45]) {
    for (let i = 0; i <= n; i++) g.rod([o, 0, p.z0 + i * step], [o + 0.05, top + 0.6 + rng() * 1.4, p.z0 + i * step + (rng() - 0.5) * 0.2], 0.055, BAMBOO);
    for (let k = 1; k <= lifts; k++) g.rod([o, k * rise, p.z0 - 0.4], [o, k * rise + (rng() - 0.5) * 0.15, p.z1 + 0.4], 0.05, BAMBOO);
  }
  for (let k = 2; k <= lifts; k += 2) for (let i = 0; i <= n; i += 2) g.strap([x - 0.7, k * rise, p.z0 + i * step], [x + 0.9, k * rise, p.z0 + i * step], [0, 0.045, 0], BAMBOO, 0.8);
  for (let i = 0; i + 4 <= n; i += 4) for (let k = 0; k + 6 <= lifts; k += 6) { const f = (i / 4 + k / 6) % 2; g.rod([x - 0.6, k * rise, p.z0 + (i + (f ? 4 : 0)) * step], [x - 0.6, (k + 6) * rise, p.z0 + (i + (f ? 0 : 4)) * step], 0.05, BAMBOO); }
  for (let k = 2; k <= lifts; k += 4) { const a = p.z0 + rng() * step * 3, b = a + step * (n * 0.45 + rng() * 2); g.block(x - 0.5, x + 0.42, k * rise + 0.04, k * rise + 0.1, a, Math.min(b, p.z1), PLANK, 'flrktb'); }
}

function crane(g, p) {
  const { mast: [cx, cz], turn, jib, reach, tail } = p, m = 0.85;
  g.turn(0, cx, cz);
  g.block(-2.1, 2.1, HARD, 0.9, -2.1, 2.1, FRESH, 'flrkt', 0.8);
  lattice(g, m, 0.9, jib - 1.4, 2.7, (a, y, b) => [a, y, b], 4);
  // from here up it all turns: the ring, the cab, the head and the two arms
  g.turn(turn, cx, cz);
  g.spin(0, 0, 8, [[1.25, jib - 1.4, STEEL, 0.8], [1.25, jib - 0.9, STEEL], [0, jib - 0.9, STEEL]]);
  g.block(-0.95, 0.95, jib - 0.9, jib + 0.5, -0.95, 0.95, CRANE, 'flrkb', 0.9);
  g.block(-1.9, -0.2, jib - 1.6, jib + 0.4, 1, 2.3, CRANE, 'flrktb', 0.95); g.block(-1.95, -1.1, jib - 0.9, jib + 0.1, 1.15, 2.33, 0x27313a, 'flk');
  const head = jib + 6.2;
  for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) g.rod([a * 0.75, jib + 0.4, b * 0.75], [a * 0.12, head, b * 0.12], 0.1, CRANE, 4);
  for (const t of [0.3, 0.6]) for (const s of [-1, 1]) { const y = lerp(jib + 0.4, head, t), r = lerp(0.75, 0.12, t); g.strap([-r, y, s * r], [r, y, s * r], [0, 0.07, 0], CRANE, 0.85); g.strap([s * r, y, -r], [s * r, y, r], [0, 0.07, 0], CRANE, 0.85); }
  // the jib points away over the building (-u): two rails below, one above
  const y0 = jib, y1 = jib + 1.3, panels = Math.round(reach / 2.6), step = reach / panels;
  for (const s of [-1, 1]) g.rod([-0.9, y0, s * 0.6], [-reach, y0, s * 0.6], 0.09, CRANE, 4);
  g.rod([-0.9, y1, 0], [-reach + step, y1 - 0.35, 0], 0.09, CRANE, 4);
  for (let i = 0; i < panels; i++) {
    const a = -Math.max(0.9, i * step), b = -(i + 1) * step, mid = (a + b) / 2, top = lerp(y1, y1 - 0.35, i / panels);
    for (const s of [-1, 1]) { g.strap([a, y0, s * 0.6], [mid, top, 0], [0.06, 0, 0], CRANE, 0.85); g.strap([mid, top, 0], [b, y0, s * 0.6], [0.06, 0, 0], CRANE, 0.85); }
    g.strap([b, y0, -0.6], [b, y0, 0.6], [0.06, 0, 0], CRANE, 0.8);
  }
  // the short arm and its weights
  for (const s of [-1, 1]) g.block(0.9, tail, y0 - 0.12, y0 + 0.25, s * 0.7 - 0.09, s * 0.7 + 0.09, CRANE, 'flrktb', 0.95);
  g.block(0.9, tail - 0.4, y0 + 0.02, y0 + 0.08, -0.62, 0.62, STEEL, 'tb');
  g.block(4.6, 6.6, y0 + 0.1, y0 + 1.3, -0.6, 0.6, STEEL, 'flrkt', 0.9);
  for (let i = 0; i < 3; i++) g.block(tail - 2.9 + i * 0.95, tail - 2.05 + i * 0.95, y0 - 2, y0 + 0.7, -0.55, 0.55, FRESH, 'flrktb', 0.85 - i * 0.06);
  // ties from the head
  for (const [u, y] of [[-reach * 0.4, y1 - 0.1], [-reach * 0.78, y1 - 0.25], [tail - 1.2, y0 + 0.3]]) g.rod([0, head - 0.1, 0], [u, y, 0], 0.05, STEEL);
  // the trolley, and a bundle of rods on the hook
  const t = -reach * 0.62, low = jib - Math.min(9, p.jib * 0.15);
  g.block(t - 0.7, t + 0.7, y0 - 0.35, y0 - 0.1, -0.7, 0.7, STEEL, 'flrkb');
  for (const s of [-1, 1]) g.rod([t + s * 0.2, y0 - 0.3, 0], [t + s * 0.1, low, 0], 0.03, STEEL);
  g.block(t - 0.2, t + 0.2, low - 0.6, low, -0.15, 0.15, CRANE, 'flrktb');
  for (const s of [-1, 1]) g.rod([t, low - 0.6, 0], [t, low - 1.5, s * 1.6], 0.03, STEEL);
  g.block(t - 0.16, t + 0.16, low - 1.75, low - 1.5, -3, 3, RUST, 'flrktb');
  g.turn(0);
}

/** The gate in the fence stands before the strip where the crane and the stores are. */
const gate = (w) => [w / 2 - 6.4, w / 2 - 1.6];
const stores = (d) => ({ hut: -d / 2 + 2.4, bricks: d * 0.17, sand: d * 0.31 });

function yard(g, p, w, d) {
  const X = w / 2 - 0.25, Z = d / 2 - 0.25, H = 2.3, [g0, g1] = gate(w), mid = w / 2 - 3.1, at = stores(d);
  g.block(-w / 2, w / 2, 0, HARD, -d / 2, d / 2, EARTH, 'flrkt', 0.95, 0.95);
  // the fence: sheets, every other one a shade darker, with a rail along the back
  for (const [yaw, half, o] of [[0, X, Z], [PI / 2, Z, X], [PI, X, Z], [-PI / 2, Z, X]]) {
    g.turn(yaw);
    for (const [a, b] of yaw ? [[-half, half]] : [[-half, g0], [g1, half]]) {
      const n = Math.max(1, Math.round((b - a) / 1.25)), s = (b - a) / n;
      for (let i = 0; i < n; i++) g.sheet([[a + i * s, HARD, o], [a + (i + 1) * s, HARD, o], [a + (i + 1) * s, H, o], [a + i * s, H, o]], (i * 7 + Math.round(half)) % 11 ? SHEET : 0x7a6a58, [0.7, 0.75, 1, 0.94].map((v) => v * (i % 2 ? 1 : 0.87)));
      g.block(a, b, H - 0.35, H - 0.25, o - 0.08, o - 0.02, STEEL, 'ktb');
    }
  }
  g.turn(0);
  for (const u of [g0, g1]) g.block(u - 0.1, u + 0.1, 0, 2.9, Z - 0.1, Z + 0.1, STEEL, 'flrkt');
  // its leaves stand open, one folded back along the fence and one straight in
  g.sheet([[g0 - 2.2, 0.3, Z - 0.16], [g0, 0.3, Z - 0.16], [g0, H, Z - 0.16], [g0 - 2.2, H, Z - 0.16]], SHEET, 0.8);
  g.sheet([[g1, 0.3, Z - 2.2], [g1, 0.3, Z], [g1, H, Z], [g1, H, Z - 2.2]], SHEET, 0.85);
  // the site hut, bricks on the ground, sand and a mixer
  g.block(mid - 1.7, mid + 1.9, HARD, 2.5, at.hut - 1.1, at.hut + 1.1, 0x7f8a7a, 'flrk', 0.8);
  g.block(mid - 2, mid + 2.2, 2.5, 2.62, at.hut - 1.35, at.hut + 1.45, 0x6b6e70, 'flrktb');
  g.face([[mid - 1.2, HARD, at.hut + 1.12], [mid - 0.3, HARD, at.hut + 1.12], [mid - 0.3, 2.1, at.hut + 1.12], [mid - 1.2, 2.1, at.hut + 1.12]], TEAK);
  g.face([[mid + 0.3, 1.1, at.hut + 1.12], [mid + 1.4, 1.1, at.hut + 1.12], [mid + 1.4, 1.9, at.hut + 1.12], [mid + 0.3, 1.9, at.hut + 1.12]], 0x2c3436);
  for (const [u, y] of [[-1.5, 1.1], [0, 1.4], [1.5, 0.8]]) g.block(mid + u - 0.65, mid + u + 0.65, HARD, HARD + y, at.bricks - 0.6, at.bricks + 0.6, BRICK, 'flrkt', 0.8);
  g.spin(mid - 0.6, at.sand, 9, [[1.9, HARD, 0x9a8059, 0.85], [1.1, 0.75, 0x9a8059, 0.95], [0, 1.25, 0x9a8059]], { smooth: true });
  g.spin(mid + 1.9, at.sand - 0.6, 8, [[0.25, 0.5, CRANE, 0.7], [0.6, 0.9, CRANE, 0.85], [0.6, 1.35, CRANE, 0.85], [0.3, 1.75, CRANE, 0.8], [0.1, 1.75, 0x2b2723]]);
}

/** The same site as a few hundred triangles. */
function farSite(g, p, w, d, h, walls) {
  const { x0, x1, z0, z1, n, nx, nz, floor, bx, bz } = p, last = x0 + bx * Math.ceil(nx * 0.6), c = core(p);
  for (let k = 1; k <= n; k++) g.block(x0 - 0.35, k === n ? last + 1.2 : x1 + 0.35, k * floor - 0.5, k * floor, z0 - 0.35, z1 + 0.35, CONCRETE, 'flrktb', 0.8, 0.95);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (!(i % nx) || !(j % nz)) { const x = x0 + i * bx, z = z0 + j * bz; g.block(x - 0.27, x + 0.27, 0, h + (x > last + 0.1 ? -0.4 : 2.2), z - 0.27, z + 0.27, CONCRETE, `${i === nx ? 'r' : 'l'}${j === nz ? 'f' : 'k'}${i && j && i < nx && j < nz ? '' : 'flrk'}`, 0.85); }
  g.block(c.x - c.hw * 1.6, c.x + c.hw * 1.6, 0, h + 2.6, c.z - c.hd * 1.6, c.z + c.hd * 1.6, SOFFIT, 'flrkt', 0.75, 0.9);
  for (const b of walls) { g.turn(b.yaw, b.x, b.z); g.face([[-b.half, 0, 0.1], [b.half, 0, 0.1], [b.half, b.floors * floor, 0.1], [-b.half, b.floors * floor, 0.1]], BRICK, 0.75); }
  g.turn(0);
  const e = netting(p), s = staging(p), y = p.jib;
  g.sheet([[e.u0, e.k0 * floor, z1 + 0.6], [e.u1, e.k0 * floor, z1 + 0.6], [e.u1, (e.k1 - 0.3) * floor, z1 + 0.6], [e.u0, (e.k1 - 0.3) * floor, z1 + 0.6]], NET, 0.95);
  for (let i = 0; i <= 5; i++) { const z = lerp(z0, z1, i / 5); g.strap([s.x, 0, z], [s.x, s.top + 1, z], [0, 0, 0.1], BAMBOO); }
  for (let i = 1; i <= 6; i++) g.strap([s.x, s.top * i / 6, z0], [s.x, s.top * i / 6, z1], [0, 0.09, 0], BAMBOO);
  for (const [yaw, half, o] of [[0, w / 2, d / 2], [PI / 2, d / 2, w / 2], [PI, w / 2, d / 2], [-PI / 2, d / 2, w / 2]]) { g.turn(yaw); g.face([[-half, 0, o - 0.25], [half, 0, o - 0.25], [half, 2.3, o - 0.25], [-half, 2.3, o - 0.25]], SHEET, 0.85); }
  g.turn(0, ...p.mast);
  g.block(-0.55, 0.55, 0, y - 0.9, -0.55, 0.55, CRANE, 'flrk', 0.7);
  g.turn(p.turn, ...p.mast);
  g.block(-p.reach, 0, y, y + 0.85, -0.35, 0.35, CRANE, 'flrktb', 0.8); g.block(0, p.tail, y - 0.1, y + 0.4, -0.6, 0.6, CRANE, 'flrktb', 0.8);
  g.block(p.tail - 2.9, p.tail - 0.1, y - 2, y + 0.6, -0.55, 0.55, FRESH, 'flrktb', 0.8);
  g.rod([0, y - 0.9, 0], [0, y + 6.2, 0], 0.4, CRANE, 4); g.block(-1.9, -0.2, y - 1.6, y + 0.4, 1, 2.3, CRANE, 'flrktb', 0.8);
  for (const u of [-p.reach * 0.75, p.tail - 1.2]) g.rod([0, y + 6, 0], [u, y + 0.6, 0], 0.1, STEEL);
  g.turn(0);
}

/** The tower block going up on the lot w by d round (x, z), its newest floor at h, and its crane, whose mast is on the lot's east side. Draws itself at both distances. */
export function buildSite(parent, city, x, z, w, d, h) {
  const rng = mulberry32(Math.round(x * 13 + z * 7) ^ 5171), p = plan(w, d, h), g = new Mason(), plain = new Mason(), walls = bays(p, rng);
  yard(g, p, w, d);
  frame(g, p, h, rng);
  brickwork(g, p, walls, rng);
  net(g, p, rng);
  scaffold(g, p, rng);
  crane(g, p);
  farSite(plain, p, w, d, h, walls);
  const it = lod(parent, x, z, [[g, weathered()]], plain, 320);

  const { x0, x1, z0, z1, n, nx, nz, floor, bx, bz } = p, c = core(p), [mx, mz] = p.mast, last = x0 + bx * Math.ceil(nx * 0.6);
  const solid = (a, b, e, f, y0, y1) => city.addBox(x + a, x + b, z + e, z + f, y0, y1, false);
  city.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, HARD, false);
  for (let k = 1; k <= n; k++) { const end = k === n ? last + 1.2 : x1 + 0.35; raise(city, x + (x0 - 0.35 + end) / 2, z + (z0 + z1) / 2, (end - x0 + 0.35) / 2, (z1 - z0) / 2 + 0.35, k * floor - 0.3, k * floor); }
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const u = x0 + i * bx, o = z0 + j * bz; solid(u - 0.27, u + 0.27, o - 0.27, o + 0.27, 0, h + (u > last + 0.1 ? -0.4 : 1)); }
  city.addBox(x + c.x - c.hw, x + c.x + c.hw, z + c.z - c.hd, z + c.z + c.hd, 0, h + 2.6); // the one the minimap draws
  for (const b of walls) { const long = !(Math.round(b.yaw / (PI / 2)) % 2), hw = long ? b.half : 0.12, hd = long ? 0.12 : b.half; solid(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, b.floors * floor - 0.3); }
  const e = netting(p), s = staging(p);
  raise(city, x + (e.u0 + e.u1) / 2, z + z1 + 0.6, (e.u1 - e.u0) / 2, 0.2, e.k0 * floor, (e.k1 - 0.5) * floor);
  const y = e.k0 * floor; // the catch net slopes up and out
  raise(city, x + (e.u0 + x1) / 2, z + z1 + 1.35, (x1 - e.u0) / 2, 1, y - 0.25, y + 0.7, 0, (u, w) => y - 0.15 + (w + 1) * 0.42);
  solid(s.x - 0.65, s.x + 0.5, z0 - 0.3, z1 + 0.3, 0, s.top + 0.1);
  // the crane: its foot, the mast, and the arms turned as they are drawn
  solid(mx - 2.1, mx + 2.1, mz - 2.1, mz + 2.1, 0, 0.9);
  solid(mx - 0.95, mx + 0.95, mz - 0.95, mz + 0.95, 0, p.jib + 0.5);
  const arm = (a, b, half, y0, y1) => { const mid = (a + b) / 2; raise(city, x + mx + mid * Math.cos(p.turn), z + mz - mid * Math.sin(p.turn), (b - a) / 2, half, y0, y1, p.turn); };
  arm(-p.reach, -0.9, 0.65, p.jib - 0.1, p.jib + 1.25);
  arm(0.9, p.tail, 0.8, p.jib - 0.12, p.jib + 0.25);
  arm(p.tail - 2.9, p.tail - 0.1, 0.6, p.jib - 2, p.jib + 0.7);
  arm(-0.5, 0.5, 0.5, p.jib + 0.5, p.jib + 6.2);
  // the fence, the open gate, the hut and what lies about
  const X = w / 2 - 0.25, Z = d / 2 - 0.25, [g0, g1] = gate(w), at = stores(d), mid = w / 2 - 3.1;
  for (const s2 of [-1, 1]) solid(s2 * X - 0.1, s2 * X + 0.1, -Z, Z, 0, 2.3);
  for (const [a, b, o] of [[-X, X, -Z], [-X, g0, Z], [g1, X, Z]]) solid(a, b, o - 0.1, o + 0.1, 0, 2.3);
  solid(g1 - 0.1, g1 + 0.1, Z - 2.2, Z, 0, 2.3);
  solid(mid - 2, mid + 2.2, at.hut - 1.3, at.hut + 1.4, 0, 2.62);
  solid(mid - 2.15, mid + 2.15, at.bricks - 0.6, at.bricks + 0.6, 0, HARD + 1.1);
  city.solids.post(x + mid - 0.6, z + at.sand, 1.2, 1); city.solids.post(x + mid + 1.9, z + at.sand - 0.6, 0.6, 1.8);
  return it;
}
