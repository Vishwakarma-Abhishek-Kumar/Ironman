import * as THREE from 'three';
import { LEAN, counted, within } from './lean.js';
import { SIGHT, opaque, boundsOfGroup } from './sight.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { Sink, building, house as cottage, curtainWall } from './buildings.js';
import { coatOf } from './facade.js';
import { treeKit, speciesOf } from './vegetation.js';
import { carKit, Fleet } from './vehicles.js';
import { FILM_SUN } from './sky.js';
import { Bush, Hill, HillShape, House, Shrine, ROOF_GLSL, SHRINE, SIDES, DECK, PARAPET, THICK, TOPS } from './hills.js';

// The world beyond the designed city. It is laid out in square chunks, each generated from its
// position alone, so flying away and coming back finds the same streets. Chunks are built as
// the player approaches and thrown away behind them, which is what makes the world endless.

const RADIUS = 2200;        // chunks closer than this exist; the fog hides the rest
const DETAIL = 500;         // rooftop plant and shopfronts appear within this distance
const TRIM = 900;           // and parapets within this one
const PER_FRAME = 1;        // new chunks per frame, so flying never stalls
const SLICE = 2;            // and milliseconds spent on one: the rest of it waits for the next frame
const SPECKS = 300;         // beyond this a street tree is a flat picture
const WOOD_NEAR = 600;      // full woods within this distance, a few broad crowns beyond
const ROOFS = 1300;         // houses on the hills
const SEAFRONT = 1248;      // the dressing of the far shore repeats after this many metres

// How far off (metres, height included) each piece of street furniture is still drawn.
const SEE = { full: 48, car: 75, box: 260, leaf: 140, tree: 220, post: 230, wire: 150 };
const seeing = () => Object.fromEntries(Object.entries(SEE).map(([k, v]) => [k, within(v * LEAN.reach)])); // nearer on Low
const BUMP = 30;            // and how near it must be to be walked into
const EDGES = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // the four kerbs of a block, by outward normal
const WIRES = [[-0.8, 9.06], [0.8, 9.06], [0, 8.46]]; // [across the street, height]
const CITY_HILL = [-2, 2];  // the chunk whose first hill is the one the city sees over its roofs: it stands taller
const PARKED = { town: 0.42, towers: 0.42, old: 0.36, country: 0.04 }; // chance a parking space is taken
// which way the sun of the clear day lies on the map, for the far walls
const SUN_FLAT = new THREE.Vector2(FILM_SUN[0], FILM_SUN[2]).normalize();

const color = (hex) => new THREE.Color(hex);

// the terraces of the unit hill: [how far out the brow of each bank stands, how high it climbs]
const TIERS = [[0.87, 0.2], [0.72, 0.4], [0.565, 0.59], [0.41, 0.765], [0.255, 0.9]];

/** Smooth 0..1 bumps, for clearings in the woods. */
const bumps = (x, z) => 0.5 + 0.25 * (Math.sin(x * 5.3 + z * 2.1) * Math.cos(z * 4.7 - x * 1.3)
  + Math.sin(x * 11.9 - z * 7.3) * 0.6 + Math.cos(z * 13.7 + x * 9.1) * 0.4);

// The brow of bank k at angle a, and its foot. Both wander.
const lip = (k, a) => TIERS[k][0] * (0.93 + 0.045 * Math.sin(a * 3 + k * 2.4) + 0.025 * Math.sin(a * 7 - k * 1.7));
const lipY = (k, a) => TIERS[k][1] - (TIERS[k][1] - (k ? TIERS[k - 1][1] : 0)) * 0.2 * (1 + Math.sin(a * 2 + k * 3.1));
const foot = (k, a) => (k ? Math.min(lip(k, a) + 0.075, lip(k - 1, a) - 0.02) : Math.min(lip(0, a) + 0.15, 0.985));
const below = (k, a) => (k ? lipY(k - 1, a) + 0.03 : 0); // height of the ground at that foot
/** Half way up bank k: [radius, height]. */
const waist = (k, a) => [Math.min(foot(k, a), lip(k, a) + 0.036 + 0.012 * Math.sin(a * 13 + k * 2)), below(k, a) + (lipY(k, a) - below(k, a)) * (0.5 + 0.12 * Math.sin(a * 9 + k))];
// A path of red earth winds up each hill to its top, so many radii nearer the middle on each turn.
// hillMaterial paints it and clothe keeps its trees and houses off it.
const TURN = 0.27;
/** How far, in radii, a spot `radius` out at angle a is from the path; `mark` is the hill's own number. */
const offPath = (radius, a, mark) => {
  const t = radius + TURN * a / (Math.PI * 2) + 0.014 * Math.sin(a * 5 + mark) + 0.5 * TURN;
  return Math.abs(t - TURN * Math.floor(t / TURN) - 0.5 * TURN);
};

/** Flat triangles from [colour, a, b, c, d?] faces, each wound anticlockwise seen from outside. */
function faces(list) {
  const position = [], colors = [];
  for (const [c, ...p] of list) {
    for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { position.push(...p[i]); colors.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** The four sides and the lid of a box [x0, x1, z0, z1], whose top may be drawn in. */
function slab(side, lid, y0, y1, [ax, bx, az, bz], [cx, dx, cz, dz] = [ax, bx, az, bz]) {
  const low = [[ax, y0, bz], [bx, y0, bz], [bx, y0, az], [ax, y0, az]];
  const high = [[cx, y1, dz], [dx, y1, dz], [dx, y1, cz], [cx, y1, cz]];
  return [...low.map((p, i) => [side, p, low[(i + 1) % 4], high[(i + 1) % 4], high[i]]), [lid, ...high]];
}

/** A hill, one unit high and wide: ledges with banks between them, lit as one rounded slope. */
function hill() {
  const grass = [0x4f6e34, 0x4a6830, 0x557038].map(color);
  const rings = []; // [radius(a), height(a)]
  TIERS.forEach((tier, k) => {
    rings.push([(a) => foot(k, a), (a) => below(k, a)]);
    rings.push([(a) => waist(k, a)[0], (a) => waist(k, a)[1]]);
    rings.push([(a) => lip(k, a), (a) => lipY(k, a)]);
  });
  rings.push([() => 0.15, () => 0.968], [() => 0, () => 0.975]); // all but level, for the shrine

  const list = [];
  const jitter = (n, s) => Math.abs(Math.sin(n * 39.346 + s * 11.135) * 43758.5453) % 1 - 0.5;
  // each corner is pushed a little in or out and up or down, so the faces read as broken ground;
  // the foot and the summit stay put
  const at = (n, s) => {
    const [radius, height] = rings[n], i = s % SIDES, a = i / SIDES * Math.PI * 2;
    const loose = n > 0 && n + 1 < rings.length ? 1 : 0;
    const r = radius(a) * (1 + loose * 0.03 * jitter(n, i));
    return [Math.cos(a) * r, height(a) + loose * 0.008 * jitter(n + 40, i), Math.sin(a) * r];
  };
  const corners = rings.map((_, n) => Array.from({ length: SIDES }, (_, s) => at(n, s)));
  // no bank leans out over its own foot, so there is one height to stand at anywhere on the hill
  // (feet are moved out rather than edges in, which would leave houses hanging over the drop)
  for (let n = corners.length - 1; n > 0; n--) corners[n - 1].forEach((p, s) => {
    const r = Math.hypot(p[0], p[2]), least = Math.hypot(corners[n][s][0], corners[n][s][2]) + 0.006;
    if (r < least) { p[0] *= least / r; p[2] *= least / r; }
  });
  for (let b = 0; b + 1 < rings.length; b++) {
    for (let s = 0; s < SIDES; s++) {
      const c = grass[b + 3 < rings.length ? Math.floor(Math.abs(Math.sin(b * 12.9898 + s * 78.233) * 43758.5453) % 1 * 3) : 0]; // the summit is one green
      const [a, d] = [s, (s + 1) % SIDES].map((i) => corners[b][i]), [e, f] = [s, (s + 1) % SIDES].map((i) => corners[b + 1][i]);
      list.push(b + 2 === rings.length ? [c, a, e, d] : [c, a, e, f, d]);
    }
  }
  // the light falls mostly as on one smooth slope, and only a little as on the ledges and banks under the trees
  const geometry = toCreasedNormals(faces(list), 1.6), { position: at3, normal } = geometry.attributes, n = new THREE.Vector3(), round = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    const x = at3.getX(i), z = at3.getZ(i), out = Math.hypot(x, z), lean = 1.1 * THREE.MathUtils.smoothstep(out, 0.1, 0.3) / Math.max(out, 0.1);
    n.fromBufferAttribute(normal, i).lerp(round.set(x * lean, 1, z * lean).normalize(), 0.6).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return {
    geometry,
    shape: new HillShape(corners), // and what is solid
  };
}

/**
 * A house for a hillside, one unit wide, deep and high: walls, a ring of four faces and a deck. On a
 * flat roof the ring is the inside of the parapet, on a pitched one its slopes and gables. The
 * positions are those of the pitched one; houseMaterial works out the other from aSide.
 */
function houseGeometry() {
  const position = [], part = [], side = [];
  const quad = (n, ...corners) => { for (const i of [0, 1, 2, 0, 2, 3]) { const [x, y, z, sx, sz] = corners[i]; position.push(x, y, z); part.push(n); side.push(sx, sz); } };
  const RING = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  RING.forEach(([ax, az], i) => {
    const [bx, bz] = RING[(i + 1) % 4], end = i % 2;
    quad(0, [ax / 2, 0, az / 2, ax, az], [bx / 2, 0, bz / 2, bx, bz], [bx / 2, 0.62, bz / 2, bx, bz], [ax / 2, 0.62, az / 2, ax, az]);
    const [w, d, y, top] = end ? [0.5, 0.5, 0.62, 0.97] : [0.55, 0.57, 0.6, 1]; // the ends stay in line with the walls
    quad(end ? 2 : 1, [ax * w, y, az * d, ax, az], [bx * w, y, bz * d, bx, bz], [bx * w, top, 0, bx, bz], [ax * w, top, 0, ax, az]);
  });
  quad(3, ...RING.map(([x, z]) => [x * 0.55, 1, 0, x, z])); // nothing, until it is spread out as a deck
  const geo = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', position, 3], ['aPart', part, 1], ['aSide', side, 2]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geo.computeVertexNormals();
  return geo;
}

/**
 * What stands off such a house, drawn close by only: a black water tank, the head of the stairs or a
 * plinth under it, and a concrete sunshade along the two long walls over each of the upper two floors.
 * `position` is a corner of the unit house and aOff metres from there.
 */
function fittingGeometry() {
  const position = [], off = [], normal = [], part = [];
  const tri = (n, at, normals, ...corners) => corners.forEach((c, i) => { position.push(...(at[i] || at[0])); off.push(...c); normal.push(...normals[i % normals.length]); part.push(n); });
  const quad = (n, at, nor, a, b, c, d) => { tri(n, [at[0], at[1] || at[0], at[2] || at[0]], [nor], a, b, c); tri(n, [at[0], at[2] || at[0], at[3] || at[0]], [nor], a, c, d); };
  const corner = [0.5, DECK, -0.5], [w, d, h] = TOPS.stair, R = [[-w, d], [w, d], [w, -d], [-w, -d]];
  R.forEach(([ax, az], i) => {
    const [bx, bz] = R[(i + 1) % 4];
    quad(0, [corner], [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][i], [ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az]);
  });
  quad(0, [corner], [0, 1, 0], ...R.map(([x, z]) => [x, h, z]));
  const [r, , tall] = TOPS.tank, N = 8;
  for (let i = 0; i < N; i++) {
    const [a, b] = [i, i + 1].map((k) => [Math.sin(k / N * Math.PI * 2), Math.cos(k / N * Math.PI * 2)]), out = [a, b].map(([x, z]) => [x, 0.12, z]);
    const [p, q, s, t] = [[a, 0], [b, 0], [b, tall - 0.12], [a, tall - 0.12]].map(([[x, z], y]) => [x * r, y, z * r]);
    tri(1, [corner], [out[0], out[1], out[1]], p, q, s);
    tri(1, [corner], [out[0], out[1], out[0]], p, s, t);
    tri(1, [corner], [[a[0] * 0.4, 1, a[1] * 0.4], [b[0] * 0.4, 1, b[1] * 0.4], [0, 1, 0]], t, s, [0, tall, 0]);
  }
  for (const n of [2, 3]) for (const s of [1, -1]) {
    const [a, b] = [[-0.5 * s, 0, 0.5 * s], [0.5 * s, 0, 0.5 * s]], out = 0.5 * s;
    quad(n, [a, b, b, a], [0, 0.98, 0.2 * s], [0, -0.1, out], [0, -0.1, out], [0, 0, 0], [0, 0, 0]);
    quad(n, [a, b, b, a], [0, 0, s], [0, -0.2, out], [0, -0.2, out], [0, -0.1, out], [0, -0.1, out]);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', position, 3], ['aOff', off, 3], ['normal', normal, 3], ['aPart', part, 1]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.2); // room for the metres added to it
  return geo;
}

/** The little stone tower on a hilltop, in plain cream: the blocks of SHRINE, a doorway and a knob on top. */
function shrineGeometry() {
  const stone = [0xa39377, 0xaa9a7e, 0x9b8b70].map(color), lid = color(0xad9f85), dark = color(0x33271d), jamb = color(0x897a5f);
  const list = SHRINE.flatMap(([x, z, w, d, y0, y1], i) => slab(stone[i % 3], lid, y0, y1, [x - w, x + w, z - d, z + d]));
  const front = (c, w, y0, y1, z) => list.push([c, [-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z]]);
  const [, pz, , pd, py] = SHRINE[3], [, tz, , , , top] = SHRINE[SHRINE.length - 1];
  front(jamb, 0.95, py, py + 2.15, pz + pd + 0.03);
  front(dark, 0.65, py, py + 1.95, pz + pd + 0.06);
  for (const [, z, , d, y0, y1] of SHRINE.slice(5, 8)) front(jamb, 0.4, y0 + 0.2, y1 - 0.2, z + d + 0.03); // a niche on each step
  const r = 0.42, base = [[-r, top, tz + r], [r, top, tz + r], [r, top, tz - r], [-r, top, tz - r]];
  base.forEach((p, i) => list.push([lid, p, base[(i + 1) % 4], [0, top + 0.95, tz]]));
  return faces(list);
}

/**
 * A stretch of forest from above, one unit in radius: low domes [x, z, radius, height] grown into one skin
 * that dips into the hill all round, so that neighbours run together. `sides` corners to each of `rings`.
 * aLeaf is the way from the middle out over it, so that leaves are nowhere drawn out into streaks.
 */
function canopy(sides, rings, domes) {
  const at = [], leaf = [], shade = [], index = [];
  const put = (x, z, y, r) => { at.push(x, y, z); leaf.push(x * (1 + 0.9 * r * r), z * (1 + 0.9 * r * r)); const k = 0.8 + 0.26 * Math.max(0, y); shade.push(k, k, k); };
  const top = (x, z) => Math.pow(domes.reduce((sum, [dx, dz, r, h]) => sum + Math.pow(h * Math.sqrt(Math.max(0, 1 - ((x - dx) ** 2 + (z - dz) ** 2) / (r * r))), 5), 0), 0.2);
  put(0, 0, top(0, 0), 0);
  for (const r of rings) for (let i = 0; i < sides; i++) {
    const a = (i + r * 0.8) / sides * Math.PI * 2, far = r * (1 + 0.13 * Math.sin(a * 2 + 1) + 0.09 * Math.sin(a * 5 + r * 3)), x = Math.cos(a) * far, z = Math.sin(a) * far;
    put(x, z, r < 1 ? Math.max(0.12, top(x, z)) : -0.35, r);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    index.push(0, 1 + j, 1 + i);
    for (let k = 1; k < rings.length; k++) { const a = 1 + (k - 1) * sides, b = a + sides; index.push(a + i, a + j, b + i, a + j, b + j, b + i); }
  }
  const geo = new THREE.BufferGeometry().setIndex(index);
  for (const [name, list, size] of [['position', at, 3], ['color', shade, 3], ['aLeaf', leaf, 2]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  geo.computeVertexNormals();
  const n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), { normal } = geo.attributes; // soft light: no dome has a dark side of its own
  for (let i = 0; i < normal.count; i++) { n.fromBufferAttribute(normal, i).lerp(up, 0.45).normalize(); normal.setXYZ(i, n.x, n.y, n.z); }
  return geo;
}

// how far the hills and all on them stand back: see recede. From the city, over a kilometre off, they come
// out of the haze again, or nothing would show over the roofs
const HAZIER = [100, 380, 0.65, 800, 1800, -0.6];

/**
 * The hills stand further back in the haze than the streets in front of them: their distance
 * is stretched, by up to `more`, between `from` and `to` metres. Only the clear-day haze is
 * measured along this ray, so other weathers are as they were. A negative `more` brings out; there may
 * be a second stretch of it further off.
 */
function recede(shader, ...steps) {
  if (!THREE.ShaderChunk.fog_vertex.includes('vFogRay')) return;
  shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
    #ifdef USE_FOG
      float away = length(vFogRay.xz);
      vFogRay.xz *= 1.0${[0, 3].filter((i) => i < steps.length).map((i) => ` + ${steps[i + 2].toFixed(2)} * smoothstep(${steps[i].toFixed(1)}, ${steps[i + 1].toFixed(1)}, away)`).join('')};
    #endif`);
}

/** The shrine's plain stone. */
function stoneMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true });
  mat.onBeforeCompile = (shader) => recede(shader, ...HAZIER);
  mat.customProgramCacheKey = () => 'outer-shrine';
  return mat;
}

/** Value noise 0..1, for all that is painted on a hill. */
const glsl = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
const GREENS = [0x4f7a3a, 0x7e9a4a].map((c) => glsl(color(c).multiply(new THREE.Color(0.29, 0.39, 0.40)).toArray()));
const NOISE = `float hh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hh(i), hh(i+vec2(1.0,0.0)), f.x), mix(hh(i+vec2(0.0,1.0)), hh(i+vec2(1.0,1.0)), f.x), f.y); }
    `;
/**
 * The forest seen from the air, for a point in metres. `crown` is one tree: x light and shade, with a dark
 * gap where it meets the next, y a number of its own. `green` lies between two leaf colours, by that number,
 * nearer the deep one in some stands; darker and less warm than they are to look, for the sun is strong and gold.
 */
const FOREST = `vec2 crown(vec2 p, float px){
        p += 1.5 * vec2(hn(p * 0.31), hn(p * 0.31 + 7.0)) + 0.6 * hn(p * 1.3 + 3.0); // bent by noise that never repeats: no rows, no two outlines alike
        vec2 c = p / 4.0, base = floor(c - 0.5), to = vec2(0.0);
        float near = 9.0, next = 9.0, own = 0.0;
        for (int k = 0; k < 4; k++) {
          vec2 cell = base + vec2(k & 1, k >> 1);
          float n = hh(cell + 0.5);
          vec2 d = cell + 0.5 + 0.55 * (vec2(n, fract(n * 57.31)) - 0.5) - c;
          float far = dot(d, d);
          if (far < near) { next = near; near = far; own = fract(n * 91.7); to = d; } else next = min(next, far);
        }
        float gap = smoothstep(0.0, 0.45, sqrt(next) - sqrt(near)), lit = dot(to, vec2(0.86, -0.51));
        return vec2(mix(1.0, (1.16 - 0.5 * near - 0.45 * fract(own * 7.3) * (1.0 - gap)) * (1.0 + 0.4 * lit), 1.0 - smoothstep(0.7, 2.6, px)), own);
      }
      vec3 green(vec2 w, float own){
        float n = own + 0.3 * sin(w.x * 0.031 + 1.7 * sin(w.y * 0.023)) + 0.2 * sin(w.y * 0.047 - w.x * 0.019);
        return mix(${GREENS[0]}, ${GREENS[1]}, smoothstep(0.1, 1.2, n));
      }
    `;
/** For a point `at` in metres: 1 on average, lighter and darker by the city trees' own leaves, and by sprays of them from further off. */
const LEAVES = `uniform sampler2D uLeaf;
      float leaves(vec2 at){
        float px = length(fwidth(at)), fine = 1.0 - smoothstep(0.1, 0.6, px), spray = 1.0 - smoothstep(0.5, 1.8, px);
        float tuft = 1.0 + spray * 0.9 * (smoothstep(0.2, 0.8, 0.45 * hn(at * 0.8) + 0.55 * hn(at * 2.1 + 5.0)) - 0.5);
        at += 1.1 * sin(at.yx * 0.21 + sin(at * 0.13)); // bent, so that no two places repeat
        vec4 l = texture2D(uLeaf, 0.11 + 0.28 * abs(fract(at / 9.2) * 2.0 - 1.0)); // the thick of the first spray, to and fro
        return tuft * (1.0 + 0.35 * fine * (mix(0.2, l.g, l.a) / 0.39 - 1.0));
      }
    `;
/** The gold sun square on a slope would turn it lime: there it gives less. */
const tame = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse *= 1.0 - 0.4 * smoothstep(0.3, 1.0, dot(normal, directionalLights[0].direction));
      #endif`);
};
const leafSheet = () => ({ value: treeKit().species[0].leaf.map });

/** The woods: in the very colours of the hill under them, so that they are one forest with it. */
function woodMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeaf = leafSheet();
    shader.vertexShader = `attribute vec2 aLeaf;
      varying vec2 vLeaf;
      ${NOISE}${FOREST}` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        float own = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #ifdef USE_COLOR
          vColor.rgb *= green(instanceMatrix[3].xz, own);
        #endif
        vLeaf = aLeaf * length(instanceMatrix[0].xyz) + own * 50.0; // in metres
      }
      #endif`);
    shader.fragmentShader = `varying vec2 vLeaf;
      ${NOISE}${LEAVES}` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float leaf = leaves(vLeaf);
        // where a face turns away the light shows through between the sprays, so that no outline is smooth
        vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        if (abs(dot(face, normalize(vViewPosition))) < 1.0 * (1.0 - leaf)) discard;
        diffuseColor.rgb *= leaf;
      }`);
    tame(shader);
    recede(shader, ...HAZIER);
  };
  mat.customProgramCacheKey = () => 'outer-wood';
  return mat;
}

// The painted plaster of the hillside houses, in the city's own colours (coatOf in facade.js): [which
// coat, which shade of it]. Mostly cream, white, ochre, peach and pink; one each of green, blue and teal.
const PLASTER = [[4, 1], [6, 0], [4, 3], [0, 3], [5, 3], [2, 3], [6, 2], [4, 0], [2, 1], [0, 2], [5, 1], [3, 1], [1, 3], [7, 3]]
  .map(([coat, shade]) => coatOf(coat, shade, 10).map((v) => v * 0.84));
const CEMENT = [0.36, 0.32, 0.26];
const PLINTH = 0.7; // metres from the foot of a house, sunk in the slope, to its ground floor
/** In the vertex shader, for one house: its size in metres, its roof, its floors and its plaster. */
const HOUSE_GLSL = `
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        ${ROOF_GLSL}
        float crest = size.y * (level > 0.5 ? ${DECK} : 0.62);
        float floors = max(1.0, floor((crest - ${PLINTH}) / 2.9 + 0.5)), storey = (crest - ${PLINTH}) / floors;
        float lintel = min(2.15, storey - 0.3), one = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 coats[${PLASTER.length}] = vec3[${PLASTER.length}](${PLASTER.map(glsl).join(', ')});
        vec3 coat = coats[int(fract(one * 7.13) * ${PLASTER.length - 0.01})];`;

/**
 * Hillside houses that are not all one house: plaster from a list, most with a flat roof behind a parapet
 * and a few with one of clay tile, gabled or hipped. Painted on the walls are the floor bands, barred
 * windows and shutters, a door, and the shade under each sunshade.
 */
function houseMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aPart; // 0 wall, 1 long side of the ring, 2 end of it, 3 deck
      attribute vec2 aSide;
      varying vec4 vRoom;  // metres along the wall and up it, its width; 0 wall (0.2 an end one), 1 tile, 2 parapet, 3 deck
      varying vec4 vFloor; // height of a storey, of a lintel and of the top, and a number of the house's own
    ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 built = position, paint = vec3(1.0);
      vRoom = vFloor = vec4(0.0);
      #ifdef USE_INSTANCING
      {
        ${HOUSE_GLSL}
        float inner = step(0.9, position.y), rise = ${PARAPET.toFixed(2)} / size.y;
        vec3 thick = ${THICK.toFixed(2)} / size;
        if (aPart < 0.5) {
          built.y = position.y > 0.3 ? (level > 0.5 ? ${DECK} + rise : 0.62) : 0.0;
          float ends = step(0.5, abs(normal.x));
          vRoom = vec4(ends > 0.5 ? -normal.x * position.z * size.z : normal.z * position.x * size.x, built.y * size.y, ends > 0.5 ? size.z : size.x, 0.2 * ends);
          paint = coat;
        } else if (level > 0.5) { // the ring turns inwards, down from the parapet to the deck
          float in_ = max(inner, step(2.5, aPart));
          built = vec3(aSide.x * (0.5 - thick.x * in_), ${DECK} + rise * (1.0 - in_), aSide.y * (0.5 - thick.z * in_));
          objectNormal = aPart < 1.5 ? vec3(0.0, thick.z, -aSide.y * rise) : aPart < 2.5 ? vec3(-aSide.x * rise, thick.x, 0.0) : vec3(0.0, 1.0, 0.0);
          vRoom = vec4(built.xz * size.xz, 0.0, aPart > 2.5 ? 3.0 : 2.0);
          float sort = fract(one * 31.7);
          paint = aPart < 2.5 ? mix(coat, ${glsl(CEMENT)}, 0.5) : sort < 0.62 ? vec3(0.225, 0.205, 0.175) : sort < 0.82 ? vec3(0.23, 0.1, 0.065) : vec3(0.36, 0.34, 0.3);
        } else {
          if (hipped > 0.5) {
            if (aPart > 1.5 && aPart < 2.5) { // the gables lean in and become roof
              built = inner > 0.5 ? vec3(aSide.x * 0.55, 1.0, 0.0) : vec3(aSide.x * 0.55, 0.6, aSide.y * 0.57);
              objectNormal = vec3(aSide.x * 0.4, 0.3025, 0.0);
            }
            if (inner > 0.5) built.x *= 0.45;
          }
          float tiled = aPart < 1.5 || hipped > 0.5 ? 1.0 : 2.0;
          vRoom = vec4(built.xy * size.xy, 0.0, tiled);
          paint = tiled > 1.5 ? coat : mix(vec3(0.19, 0.055, 0.028), vec3(0.24, 0.085, 0.045), fract(one * 131.1));
        }
        vFloor = vec4(storey, lintel, crest, one);
      }
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = built;
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= paint;
      #endif`);
    shader.fragmentShader = `varying vec4 vRoom;
      varying vec4 vFloor;
      float strip(float v, float lo, float hi, float e){ return smoothstep(lo - e, lo + e, v) - smoothstep(hi - e, hi + e, v); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float one = vFloor.w, px = max(length(fwidth(vRoom.xy)), 0.002);
        if (vRoom.w < 0.5) {
          float W = vRoom.z, u = vRoom.x + 0.5 * W, y = vRoom.y, S = vFloor.x, head = vFloor.y, top = vFloor.z;
          float bays = max(2.0, floor(W / 2.7)), cw = W / bays, bay = min(floor(u / cw), bays - 1.0), x = u - (bay + 0.5) * cw;
          float k = clamp(floor((y - ${PLINTH}) / S), 0.0, floor((top - ${PLINTH}) / S + 0.5) - 1.0), q = y - ${PLINTH} - k * S; // up from this floor
          float dice = fract(sin(dot(vec3(bay, k, floor(W * 7.0)), vec3(12.9898, 78.233, 37.719)) + one * 91.7) * 43758.5453);
          float door = step(k, 0.5) * (1.0 - step(0.5, abs(bay - floor(one * bays)))) * step(vRoom.w, 0.1);
          float hw = mix(0.58, 0.48, door), low = mix(0.95, -1.0, door);
          vec3 coat = diffuseColor.rgb, pale = mix(coat, ${glsl(CEMENT)}, 0.6);
          // rain down from the parapet, and red dust splashed up from the ground
          coat *= 1.0 - 0.22 * (0.5 + 0.5 * sin(u * 2.3 + one * 40.0) * sin(u * 5.1 + one * 17.0)) * smoothstep(top - 2.6, top, y);
          coat = mix(coat, vec3(0.2, 0.1, 0.06), 0.4 * (1.0 - smoothstep(0.7, 1.7, y)));
          float slab = max(strip(q, -0.02, 0.2, px) * step(0.5, k), smoothstep(top - 0.25 - px, top - 0.25 + px, y));
          vec3 wall = mix(coat, pale, slab);
          // the sunshade, and what it throws on the wall under it
          float fine = 1.0 - smoothstep(0.25, 0.7, px);
          wall = mix(wall, pale * 1.05, strip(q, head + 0.08, head + 0.2, px) * fine);
          wall *= 1.0 - 0.42 * strip(q, head - 0.42, head + 0.08, max(px, 0.06)) * fine;
          float open = strip(x, -hw, hw, px) * strip(q, low, head, px) * (1.0 - smoothstep(top - 0.3, top - 0.2, y));
          vec3 leaf = dice < 0.3 ? vec3(0.035, 0.1, 0.075) : dice < 0.55 ? vec3(0.13, 0.06, 0.03) : vec3(0.05, 0.1, 0.17); // green, brown or blue paint
          vec3 glass = mix(vec3(0.03, 0.036, 0.042), vec3(0.09, 0.1, 0.11), smoothstep(0.9, 2.1, q));
          float shut = max(door, step(fract(dice * 17.3), 0.38)); // shuttered, or a barred pane
          float bars = mix(strip(fract((x + hw) / 0.165), 0.0, 0.2, px / 0.165), 0.2, smoothstep(0.04, 0.1, px));
          vec3 pane = mix(mix(glass, vec3(0.3, 0.28, 0.24), 0.55 * bars), leaf * (1.0 - 0.35 * mix(strip(abs(x), 0.0, 0.03, px), 0.1, smoothstep(0.1, 0.4, px))), shut);
          pane = mix(leaf * 0.8, pane, strip(x, -hw + 0.07, hw - 0.07, px) * strip(q, low + 0.07, head - 0.07, px)); // its frame
          pane *= 1.0 - 0.45 * strip(q, head - 0.42, head, 0.05);
          vec3 near = mix(wall, pane, open);
          diffuseColor.rgb = mix(near, mix(coat, vec3(0.06, 0.06, 0.06), 0.24 + 0.1 * strip(q, 0.7, 2.3, 0.3)), smoothstep(0.35, 0.9, px)); // all of it blurred, once small
        } else if (vRoom.w < 1.5) {
          float course = fract(vRoom.y / 0.24);
          diffuseColor.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.35, course)) * (1.0 - smoothstep(0.06, 0.2, px));
        } else if (vRoom.w > 2.5) {
          diffuseColor.rgb *= 0.86 + 0.2 * sin(vRoom.x * 1.3 + one * 30.0) * sin(vRoom.y * 1.7 + vRoom.x * 0.6 + one * 50.0);
        }
      }`);
    recede(shader, ...HAZIER);
  };
  mat.customProgramCacheKey = () => 'outer-house';
  return mat;
}

/** For fittingGeometry: finds each piece its place on the house whose matrix it is given. */
function fittingMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }); // the sunshades are seen from below too
  const { x, z, stair, plinth } = TOPS;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec3 aOff;
      attribute float aPart; // 0 head of the stairs, 1 tank, 2 sunshade of the top floor, 3 of the one below
    ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 built = position, paint = vec3(1.0);
      #ifdef USE_INSTANCING
      {
        ${HOUSE_GLSL}
        vec3 off = aOff;
        if (aPart < 1.5) {
          vec3 at = vec3(${(-x).toFixed(3)}, 0.0, ${z.toFixed(3)});
          if (topped < 0.5) off = vec3(0.0); // folded away to nothing
          else if (aPart < 0.5) off = at + off * (topped < 1.5 ? vec3(${plinth.map((v, i) => (v / stair[[0, 1, 2][i]]).toFixed(4)).join(', ')}).xzy : vec3(1.0));
          else off += at + vec3(0.0, topped < 1.5 ? ${plinth[2].toFixed(3)} : ${stair[2].toFixed(3)}, 0.0);
          paint = aPart < 0.5 ? mix(coat, ${glsl(CEMENT)}, topped < 1.5 ? 0.8 : 0.3) : vec3(0.011, 0.012, 0.013);
        } else {
          float k = floors - aPart + 1.0;
          if (k < -0.5) { built = vec3(0.0); off = vec3(0.0); }
          else off.y += ${PLINTH} + k * storey + lintel + 0.2;
          paint = mix(coat, ${glsl(CEMENT)}, 0.65);
        }
        built += off / size;
        objectNormal *= size;
      }
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = built;
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= paint;
      #endif`);
    recede(shader, ...HAZIER);
  };
  mat.customProgramCacheKey = () => 'outer-fitting';
  return mat;
}

/** A block with something on its roof, for far off: farWalls shapes it differently on each building. */
function roofedBox() {
  const mark = (geo, on) => {
    geo.setIndex(Array.from(geo.index.array).filter((_, i) => i < 18 || i >= 24)); // no floor
    return geo.setAttribute('aRoof', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(on), 1));
  };
  return mergeGeometries([
    mark(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 0),
    mark(new THREE.BoxGeometry(0.5, 1, 0.55).translate(0.12, 1.5, -0.1), 1),
  ]);
}

/**
 * The city's own wall shader, for the outer chunks. Once distance has blurred the real windows
 * away it keeps broad panes of them and a pale coping, shapes the roofs of roofedBox (none, a
 * set-back storey, the head of the stairs or a black water tank, now and then a pitched roof of
 * tile, and on the towers a plant room or a mast), lays a little haze round the foot of the town and, on a clear day, paints a
 * sunlit and a shaded side back over the haze.
 */
function farWalls(base) {
  const mat = base.clone();
  mat.glossy = mat.late = true;
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.vertexShader = `attribute float aRoof;
      varying vec3 vFar;
      varying vec3 vFarAt; // this building's dice, the height of its walls, 1 on tiles, 2 on a mast and 3 on a tank
    ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      // the shape of the roof: 0 flat, 1 set-back storey, 2 head of the stairs or plant room, 3 tank, 4 mast, 6 pitched
      float farDice = 0.0;
      int farShape = 0;
      #ifdef USE_INSTANCING
        farDice = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)) + instanceMatrix[3].y) * 43758.5453);
        if (instanceMatrix[3].y + length(instanceMatrix[1].xyz) > 42.0)
          farShape = farDice < 0.35 ? 0 : farDice < 0.94 ? 2 : 4; // no storey set back on a block of flats
        else farShape = farDice < 0.2 ? 0 : farDice < 0.42 ? 1 : farDice < 0.72 ? 2 : farDice < 0.96 ? 3 : 6;
        if (aRoof > 0.5 && farShape == 6 && abs(objectNormal.z) > 0.5) objectNormal = vec3(0.0, 0.7, 0.7 * objectNormal.z);
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vFarAt = vec3(0.0);
      vec4 farSpot = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
      {
        float high = length(instanceMatrix[1].xyz), paint = 0.0;
        if (aRoof > 0.5) {
          if (farShape == 0) transformed = vec3(0.0, 0.5, 0.0); // a flat roof: tucked out of sight
          else {
            vec2 middle = vec2(0.12, -0.1);
            float own = fract(farDice * 31.7), rise = 3.0 + 5.0 * own;
            bool top = position.y > 1.5;
            if (farShape == 1) { transformed.xz = (transformed.xz - middle) * 1.6; rise = 3.0 + 1.5 * own; }
            else if (farShape == 2 && high < 42.0) { // tucked into one corner
              transformed.xz = (transformed.xz - middle) * 0.75 + (own < 0.5 ? vec2(0.27, -0.25) : vec2(-0.27, 0.25));
              rise = 2.6;
            } else if (farShape == 3) { // metres, whatever the size of the house
              transformed.xz = (transformed.xz - middle) * 5.2 / vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) + vec2(0.24, -0.2);
              rise = 3.2;
              paint = 3.0;
            } else if (farShape == 4) { // a needle
              transformed.xz = (transformed.xz - middle) * (top ? 0.05 : 0.2);
              rise = 10.0 + 14.0 * own;
              paint = 2.0;
            } else if (farShape == 6) {
              transformed.xz = (transformed.xz - middle) * vec2(2.06, 1.9);
              if (top) transformed.z = 0.0; // to a ridge
              paint = 1.0;
            }
            transformed.y = 1.0 + (transformed.y - 1.0) * rise / high;
          }
        }
        vFarAt = vec3(farDice, instanceMatrix[3].y + high, paint);
        farSpot = instanceMatrix * vec4(transformed, 1.0);
      }
      #endif
      vFar = (modelMatrix * farSpot).xyz;`);
    shader.fragmentShader = `varying vec3 vFar;
      varying vec3 vFarAt;
      float gFarRows = 0.0; // above zero in the windows, below on the stone between
      vec3 gFarFace = vec3(0.0, 1.0, 0.0); // which way this face of the building looks
    ` + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      {
        vec3 fn = normalize(cross(dFdx(vFar), dFdy(vFar)));
        gFarFace = fn;
        float px = max(fwidth(vFar.y), 0.001);
        if (vFarAt.z > 0.5) { // clay tile, a mast's steel or the black plastic of a tank
          diffuseColor.rgb = vFarAt.z < 1.5 ? vec3(0.19, 0.065, 0.035) : vFarAt.z < 2.5 ? vec3(0.05, 0.055, 0.07) : vec3(0.016, 0.017, 0.019);
          roughnessFactor = 0.85;
          metalnessFactor = 0.0;
        } else if (abs(fn.y) < 0.5) {
          float tall = fract(vFarAt.x * 7.7) < 0.65 ? 7.8 : 11.7; // two or three storeys to a band
          float row = fract((vFar.y - 1.0) / tall), e = px / tall;
          float rows = smoothstep(0.28 - e, 0.28 + e, row) - smoothstep(0.68 - e, 0.68 + e, row);
          float along = abs(fn.x) > abs(fn.z) ? vFar.z : vFar.x;
          float bay = fract(along / 9.0), eb = fwidth(along) / 9.0;
          float bays = smoothstep(0.28 - eb, 0.28 + eb, bay) - smoothstep(0.68 - eb, 0.68 + eb, bay);
          // most lean to floors and some to uprights, but neither is ruled straight across a wall
          float glass = fract(vFarAt.x * 23.3) < 0.25 ? bays * (0.5 + 0.5 * rows) : rows * (0.4 + 0.6 * bays);
          float coping = 1.0 - smoothstep(1.4 - px, 1.4 + px, vFarAt.y - vFar.y);
          float blurred = smoothstep(0.45, 0.8, px) * (1.0 - smoothstep(2.8, 4.5, px));
          gFarRows = blurred * mix(glass - 0.27, -0.35, coping);
          diffuseColor.rgb *= 1.0 - 0.6 * gFarRows;
        }
      }
      #include <normal_fragment_begin>`)
      .replace('#include <lights_physical_fragment>', `totalEmissiveRadiance *= 1.0 - step(0.5, vFarAt.z);
      #include <lights_physical_fragment>`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb *= 1.0 - 0.04 * gFarRows; // a trace of the windows comes through the haze
        float foot = smoothstep(700.0, 1400.0, vFogDepth) * (1.0 - smoothstep(0.0, 34.0, vFar.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.1 * foot);
        #ifndef FOG_EXP2
        if (fogNear < 0.0) { // the clear day's haze all but evens out sun and shade
          float away = smoothstep(450.0, 1000.0, vFogDepth) * (1.0 - 0.45 * smoothstep(1700.0, 2300.0, vFogDepth));
          float lit = smoothstep(0.35, 0.85, dot(gFarFace.xz, vec2(${SUN_FLAT.x.toFixed(3)}, ${SUN_FLAT.y.toFixed(3)})));
          vec3 side = mix(vec3(0.82, 0.84, 0.89), vec3(1.07, 1.035, 0.97), lit);
          gl_FragColor.rgb *= mix(vec3(1.0), side, away * (1.0 - step(0.5, abs(gFarFace.y))));
        }
        #endif
      #endif`);
  };
  mat.customProgramCacheKey = () => 'outer-walls';
  return mat;
}

/** A quayside shed [x0, x1, z0, z1]: walls to `eaves` and a ridged roof running along the quay. */
function shed(wall, roof, [x0, x1, z0, z1], y0, eaves, ridge) {
  const x = (x0 + x1) / 2;
  return [
    ...slab(wall, wall, y0, eaves, [x0, x1, z0, z1]).slice(0, 4),
    [roof, [x0, eaves, z0], [x0, eaves, z1], [x, ridge, z1], [x, ridge, z0]],
    [roof, [x1, eaves, z1], [x1, eaves, z0], [x, ridge, z0], [x, ridge, z1]],
    [wall, [x0, eaves, z1], [x1, eaves, z1], [x, ridge, z1]],
    [wall, [x1, eaves, z0], [x0, eaves, z0], [x, ridge, z0]],
  ];
}

/**
 * SEAFRONT metres of the far shore, x = 0 being where the land starts and the sea lying to -x:
 * a dark quay wall stepping in and out, low plastered sheds along it, rocks, trees, palms and a barge or two.
 */
function waterfront(rng) {
  const stone = [0x77736b, 0x8a857a, 0x66625b].map(color), rock = [0x3c3a36, 0x4d4942].map(color);
  const leaf = [0x3a5a2a, 0x4c6a2d, 0x35502a, 0x61702f].map(color);
  const hull = color(0x3a3434), deck = color(0x8c6a55), cabin = color(0xcfcabf), quay = color(0x2b2a28);
  const brick = [0xa8987a, 0xa8834c, 0x9c6a4e, 0xa67a74, 0xaaa08c].map(color), tin = [0x6e6a62, 0x7a3a26, 0x86452c].map(color);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const list = [], trees = [];
  for (let z = 0; z < SEAFRONT;) {
    const long = Math.min(SEAFRONT - z, 16 + rng() * 55), out = 2 + rng() * rng() * 36, c = pick(stone);
    const top = 1.1 + rng() * 0.7;
    list.push(...slab(quay, c, -1.4, top, [-out, 0.5, z, z + long]));
    const built = out > 9 && long > 20; // room for a shed, or two of different heights
    if (built) {
      for (let at = z + 2; at < z + long - 10;) {
        const run = Math.min(z + long - 2 - at, 10 + rng() * 22), deep = 5 + rng() * Math.min(9, out - 6);
        const eaves = top + 2.5 + rng() * rng() * 9;
        list.push(...shed(pick(brick), pick(tin), [-out + 1.5, -out + 1.5 + deep, at, at + run], top, eaves, eaves + 1.2 + rng() * 3));
        at += run + 3 + rng() * 9;
      }
    }
    for (let t = 0; t < long; t += 10 + rng() * 9) { // rocks heaped along its face
      const x = -out - rng() * 3, at = z + t, r = 1.3 + rng() * 2.6, s = pick(rock);
      const corners = [[x - r, -1.5, at + r], [x + r, -1.5, at + r], [x + r, -1.5, at - r], [x - r, -1.5, at - r]];
      const tip = [x + (rng() - 0.5) * r, -0.6 + rng() * 1.6, at + (rng() - 0.5) * r];
      corners.forEach((p, i) => list.push([s, p, corners[(i + 1) % 4], tip]));
    }
    if (!built && rng() < 0.7) { // trees of all heights
      for (let t = rng() * 6; t < long; t += 7 + rng() * 12) trees.push([-rng() * out * 0.8, z + t, top + 4 + rng() * rng() * 11, rng() < 0.4]);
    } else if (out < 16) { // or a barge tied alongside
      const x = -out - 9;
      list.push(...slab(hull, deck, -1.4, 0.7, [x - 4, x + 4, z + 2, z + Math.max(12, long - 2)]),
        ...slab(cabin, cabin, 0.7, 4.2, [x - 2.5, x + 2.5, z + 3, z + 9]));
    }
    z += long;
  }
  return mergeGeometries([faces(list), ...trees.map(([x, z, h, palm]) => {
    // a palm is a thin stem under a drooping head
    const shape = palm ? mergeGeometries([new THREE.ConeGeometry(h * 0.03, h, 3, 1, true).translate(x, h / 2, z), new THREE.ConeGeometry(h * 0.27, h * 0.24, 6, 1, true).rotateY(z).translate(x, h * 0.93, z)])
      : new THREE.SphereGeometry(h * 0.42, 5, 3).scale(1, 0.95, 1).translate(x, h * 0.55, z);
    shape.deleteAttribute('uv');
    const geo = shape.toNonIndexed(), c = pick(leaf), p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.6 + 0.7 * p.getY(i) / h;
      colors.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    return geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  })]);
}

/** A bank of haze lying along the far shore, so that land does not meet water on a ruled line. */
function mistBank(long) {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vAt;
      #include <fog_pars_vertex>
      void main(){
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vAt;
      #include <fog_pars_fragment>
      void main(){
        float top = 17.0 + 6.0 * sin(vAt.z * 0.011) + 4.0 * sin(vAt.z * 0.037 + 1.7) + 3.0 * sin(vAt.z * 0.093);
        float a = 0.35 * (1.0 - smoothstep(0.1, 1.0, (vAt.y + 1.2) / top)) * smoothstep(450.0, 1100.0, distance(vAt.xz, cameraPosition.xz));
        if (a < 0.004) discard;
        gl_FragColor = vec4(fogColor, a);
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(long, 30).rotateY(-Math.PI / 2).translate(0, 13.8, 0), material);
  mesh.raycast = () => {};
  return mesh;
}

/**
 * Painted on the hill: the same forest as the woods that stand on it, crown by crown, for there are too
 * many to stand on it all. Among the houses it opens to grass, here and there to dry earth and rock, and a path winds up.
 */
function hillMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeaf = leafSheet();
    shader.vertexShader = 'varying vec3 vHill;\nvarying vec3 vUnit;\nvarying vec3 vSize;\nvarying vec2 vOut;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 hp = vec4(transformed, 1.0);
      vUnit = transformed;
      vSize = vec3(1.0, 1.0, 0.0); // radius, height and a number of this hill's own
      vOut = hp.xz; // metres from its middle
      #ifdef USE_INSTANCING
        hp = instanceMatrix * hp;
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), (instanceMatrix[3].x + instanceMatrix[3].z) * 0.013);
        vOut = hp.xz - instanceMatrix[3].xz;
      #endif
      vHill = (modelMatrix * hp).xyz;`);
    shader.fragmentShader = `varying vec3 vHill;
      varying vec3 vUnit;
      varying vec3 vSize;
      varying vec2 vOut;
      ${NOISE}${FOREST}${LEAVES}` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float ang = atan(vUnit.z, vUnit.x), px = max(length(fwidth(vHill)), 0.002);
        // metres down the slope as well as out from the middle, so that nothing is drawn out on a steep bank
        vec2 q = vOut * (1.0 + 0.8 * vSize.y * max(0.97 - vUnit.y, 0.0) / max(length(vOut), 1.0)) + vSize.z * 4.7;
        float soft = hn(q * 0.43 + 9.0), leaf = leaves(q);
        vec2 tree = crown(q, px);
        vec3 wood = green(vHill.xz, tree.y) * tree.x * leaf;
        // clothe has its houses on these sides of the hill, up to about this height
        float yard = smoothstep(0.1, 0.6, sin(ang * 2.0 + vSize.z)) * (1.0 - smoothstep(0.5, 0.64, vUnit.y));
        float glade = yard * smoothstep(0.42, 0.7, hn(q * 0.075 + 31.0));
        // bare places all over it: dry earth, and in the middle of some the rock
        float bare = 0.7 * hn(q * 0.06 + 5.0) + 0.3 * hn(q * 0.37 + 2.0), grit = 0.65 + 0.7 * mix(0.5, hn(q * 3.1), 1.0 - smoothstep(0.2, 0.9, px));
        vec3 earth = mix(vec3(0.15, 0.12, 0.056), vec3(0.15, 0.135, 0.09) * (0.6 + 0.8 * soft), smoothstep(0.78, 0.86, bare)) * grit;
        vec3 open = mix(diffuseColor.rgb * (0.7 + 0.4 * soft + 0.2 * leaf), earth, smoothstep(0.52, 0.7, bare));
        diffuseColor.rgb = mix(mix(wood, open, glade), earth, smoothstep(0.72, 0.80, bare));

        float path = length(vUnit.xz) + ${(TURN / Math.PI / 2).toFixed(5)} * ang + 0.014 * sin(ang * 5.0 + vSize.z) + ${(TURN / 2).toFixed(4)}; // as offPath
        path = abs(mod(path, ${TURN.toFixed(3)}) - ${(TURN / 2).toFixed(4)}) * vSize.x;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.155, 0.122, 0.058) * grit, 0.9 * smoothstep(0.1, 0.3, soft) * (1.0 - smoothstep(0.15 - 0.5 * px, 0.85 + 0.5 * px, path + 0.5 * (grit - 1.0) + 0.6 * (soft - 0.5))) * step(0.05, length(vUnit.xz)));
      }`);
    tame(shader);
    recede(shader, ...HAZIER);
  };
  return mat;
}

/** The country round the hills: paddy in plots, coconut groves and rough pasture, with a lane of red earth round every block. */
function fieldMaterial(half) {
  // drawn a little towards the camera, so grass never flickers against the street beneath it
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vPlot;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vPlot = position.xz; // metres from the middle of the block`);
    // the instance colour is not one: it holds two numbers of the block's own and what grows there
    shader.fragmentShader = `varying vec2 vPlot;
      float fh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      {
        vec3 own = vColor.rgb;
        float px = max(length(fwidth(vPlot)), 0.002), rough = fn(vPlot * 0.11 + own.xy * 90.0);
        float edge = ${half.toFixed(1)} - max(abs(vPlot.x), abs(vPlot.y)); // from the middle of the lane
        vec3 c = mix(vec3(0.07, 0.11, 0.03), vec3(0.16, 0.145, 0.055), smoothstep(0.35, 0.75, rough)); // pasture, dry in patches
        if (own.b < 0.5) {
          vec2 m = own.r < 0.5 ? vPlot : vPlot.yx, plot = vec2(17.0 + 9.0 * own.r, 11.0 + 6.0 * own.g);
          float row = floor(m.y / plot.y);
          vec2 at = vec2(m.x / plot.x + 0.37 * row, m.y / plot.y), q = fract(at) * plot;
          float sort = fh(floor(at) + own.rg * 57.0), bank = min(min(q.x, plot.x - q.x), min(q.y, plot.y - q.y));
          vec3 rice = sort < 0.5 ? vec3(0.075, 0.155, 0.028) : sort < 0.72 ? vec3(0.12, 0.17, 0.035) : sort < 0.86 ? vec3(0.2, 0.17, 0.05) : vec3(0.085, 0.085, 0.07); // young, tall, ripe, or water
          rice *= (0.85 + 0.3 * rough) * (1.0 + 0.2 * sin(q.y * 14.0) * (1.0 - smoothstep(0.08, 0.2, px)));
          c = mix(vec3(0.14, 0.12, 0.05), rice, smoothstep(0.45 - px, 0.45 + px, bank)); // the grassed bank round it
        } else if (own.b < 1.5) c = mix(vec3(0.05, 0.09, 0.028), vec3(0.13, 0.1, 0.045), smoothstep(0.45, 0.85, rough));
        vec3 lane = vec3(0.25, 0.115, 0.06) * (0.8 + 0.4 * fn(vPlot * 0.5)) * (1.0 - 0.18 * (1.0 - smoothstep(0.3, 0.8, abs(edge - 1.3)))); // with the ruts of carts
        diffuseColor.rgb = mix(c, lane, 1.0 - smoothstep(3.2, 4.4, edge + 1.6 * (rough - 0.5)));
      }`);
  };
  mat.customProgramCacheKey = () => 'outer-field';
  return mat;
}

/** Woods all over one placed hill, and on two sides of its lower half lanes of houses climbing up. */
function* clothe(rng, shape, hill, clear, woods, woodsFar, roofs, houses) {
  const { r, depth, yaw, h: high } = hill, v = new THREE.Vector3(), mark = (shape.elements[12] + shape.elements[14]) * 0.013; // as hillMaterial reads it
  const village = (a) => Math.sin(a * 2 + mark) > 0.15;
  const paints = [[1, 1, 1], [0.92, 0.95, 1], [1, 0.96, 0.88], [0.82, 0.8, 0.79]].map((c) => new THREE.Color(...c));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  let off = 0; // how far the last spot lies from the path, in metres
  /** Puts v on the ground that is drawn, and walked on, at angle a and `radius` out. */
  const on = (radius, a) => {
    v.set(Math.cos(a) * radius, 0, Math.sin(a) * radius).applyMatrix4(shape);
    v.y = hill.top(v.x, v.z);
    off = offPath(radius, a, mark) * r;
    return v.y;
  };

  for (let k = 0; k < 3; k++) {
    yield; // as in Outskirts.make
    const step = 11.5 / (r * TIERS[k][0]);
    for (let a = 0; a < Math.PI * 2; a += step) {
      if (!village(a) || rng() < (k === 2 ? 0.55 : 0.2)) continue;
      let turn = yaw + Math.atan2(depth / r * Math.cos(a), Math.sin(a)); // facing down the slope
      let wide = 6.5 + rng() * 3, tall = 5.8 + rng() * 3;
      const deep = 5.5 + rng() * 1.5, sort = rng(), paint = pick(paints), sink = 0.35 + rng() * 0.3;
      // some stand end on, a few are long ranges or tall houses, and none quite in line
      turn += (rng() - 0.5) * 0.4 + (sort < 0.2 ? Math.PI / 2 : 0);
      if (sort > 0.9) wide *= 1.35;
      else if (sort > 0.68) { tall *= 1.4; wide *= 0.85; }
      // as far in from the brow as leaves the ground under it most nearly level
      const c = Math.cos(turn), s = Math.sin(turn);
      let best = null;
      for (const back of [1.5, 3, 4.5, 6]) {
        on(lip(k, a) - (deep / 2 + back) / r, a);
        if (off < 4.5) continue;
        const under = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => hill.top(v.x + (i * wide * c + j * deep * s) / 2, v.z + (j * deep * c - i * wide * s) / 2));
        const low = Math.min(...under), fall = Math.max(...under) - low;
        if (!best || fall < best.fall) best = { x: v.x, z: v.z, low, fall };
      }
      if (!best || best.low < 0.5 || best.fall > 3.2 || !clear(best.x, best.low, best.z)) continue;
      const base = best.low - sink;
      tall += best.fall * 0.6; // the uphill side is dug in, so it is built up higher
      roofs.push([matrix(best.x, base, best.z, wide, tall, deep, turn), paint]);
      houses.push(new House(best.x, base, best.z, wide, tall, deep, turn));
    }
  }

  // the forest: crowns of many sizes standing out of the ones painted on the slope
  const e = 3.5, up = new THREE.Vector3(), side = new THREE.Vector3(), fore = new THREE.Vector3(), size = new THREE.Vector3();
  const count = Math.round(200 + r * 3.5);
  let dice = [];
  for (let n = 0; n < count * 2; n++) {
    if (n % 100 === 0) yield;
    dice = n % 2 ? dice.map((d) => (d + 0.618) % 1) : [rng(), rng(), rng(), rng(), rng()]; // each throw plants two, far apart
    const a = dice[0] * Math.PI * 2, radius = 0.97 * Math.pow(dice[1], 0.6), big = dice[2];
    const spin = dice[3] * 6, low = 0.75 + dice[4] * 0.5;
    if (on(radius, a) < 0.3) continue;
    // as wide as the path and the houses leave room for
    const wide = Math.min(1.9 + 3 * big * big, off * 1.1 - 0.6, houses.reduce((d, o) => Math.min(d, Math.hypot(o.x - v.x, o.z - v.z) - o.hw), 99) - 1), tall = (0.9 + wide * 0.5) * low;
    if (wide < 1.2 || !clear(v.x, v.y, v.z, wide)) continue;
    const [e0, e1, s0, s1] = [hill.top(v.x - e, v.z), hill.top(v.x + e, v.z), hill.top(v.x, v.z - e), hill.top(v.x, v.z + e)];
    up.set((e0 - e1) / (2 * e), 1.1, (s0 - s1) / (2 * e)).normalize();
    side.set(Math.cos(spin), 0, Math.sin(spin)).addScaledVector(up, -up.x * Math.cos(spin) - up.z * Math.sin(spin)).normalize();
    fore.crossVectors(side, up);
    const stand = (k) => new THREE.Matrix4().makeBasis(side, up, fore).scale(size.set(wide * k, tall, wide * k)).setPosition(v.x, Math.min(v.y, (e0 + e1 + s0 + s1) / 4), v.z);
    woods.push([stand(1)]);
    if (n % 12 === 0) woodsFar.push([stand(2.6)]);
  }
}

// ------------------------------------------------------------------
// Street furniture
// ------------------------------------------------------------------

/** A parked car seen from a little way off: a few dozen triangles, painted by its instance. */
function boxCar() {
  const paint = color(0xffffff), glass = color(0x2b3440), dark = color(0x141518);
  return faces([
    ...slab(paint, paint, 0.32, 0.96, [-0.98, 0.98, -2.3, 2.3]),
    ...slab(glass, paint, 0.96, 1.5, [-0.92, 0.92, -1.6, 0.95], [-0.76, 0.76, -1.15, 0.35]),
    ...slab(dark, dark, 0, 0.32, [-0.92, 0.92, -1.85, 1.85]).slice(0, 4),
  ]);
}

/** A parked auto from as far: green below, yellow above, its own size. */
function boxAuto() {
  const green = color(0x18663a), hood = color(0xb67c08), dark = color(0x141518);
  return faces([
    ...slab(dark, dark, 0, 0.26, [-0.6, 0.6, -1.25, 1.25]).slice(0, 4),
    ...slab(green, green, 0.26, 1.02, [-0.7, 0.7, -1.44, 0.84]),
    ...slab(green, green, 0.26, 0.98, [-0.44, 0.44, 0.84, 1.46], [-0.34, 0.34, 0.84, 1.12]),
    ...slab(dark, dark, 1.02, 1.46, [-0.64, 0.64, -1.36, 0.82], [-0.62, 0.62, -1.36, 0.66]).slice(0, 4),
    ...slab(hood, hood, 1.46, 1.88, [-0.7, 0.7, -1.44, 0.74], [-0.56, 0.56, -1.2, 0.5]),
  ]);
}

const boxAt = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const post = (top, base, h, sides) => new THREE.CylinderGeometry(top, base, h, sides, 1, true).translate(0, h / 2, 0);

// The outer town's colours. A house's plaster follows from where it stands (buildings.js), so one that
// would come out in a rarer colour is moved over by a third of a metre or so, to where it does not.
const COMMON = [4, 6, 4, 6, 4, 0, 6, 5, 0, 5, 2, 6, 2, 3, 1, 7]; // of the eight COATS in facade.js: cream, white, ochre, peach, pink
const NUDGES = [-2, -1, 0, 1, 2].flatMap((i) => [-2, -1, 0, 1, 2].map((j) => [i / 3, j / 3])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
const probe = new Sink(() => {});
/** Near (x, z), where a wall is plastered in one of `coats`, in one of its `shades`, and not glazed. */
function plastered(x, z, coats, shades = [0, 1, 2, 3]) {
  for (const [dx, dz] of NUDGES) {
    probe.parts = {};
    probe.add('body', x + dx, 1, z + dz, 1, 99, 1); // Sink packs the look into the colour, two whole units a step
    const look = probe.parts.body[0].color, coat = Math.floor((look.g + 0.5) / 2);
    if (Math.floor((look.r + 0.5) / 2) % 2 === 0 && coats.includes(coat) && shades.includes(Math.floor((look.b + 0.5) / 2))) return [x + dx, z + dz];
  }
  return [x, z];
}

/** Dice for building(): its second throw shapes a tall block, and out here that is always one plain slab. */
const slabOnly = (rng) => { let n = 0; return () => { const v = rng(); return ++n === 2 ? 0.7 : v; }; };

/** Two stacks of balconies up each long face of a block of flats, a plain box to every painted floor. */
function terraces(sink, x, z, w, d, h) {
  const flip = d > w, long = Math.max(w, d), out = Math.min(w, d) / 2 + 0.55;
  for (const s of [-1, 1]) for (const t of [-0.25, 0.25]) for (let y = 8.65; y < h - 3; y += 3.9) {
    const [px, pz] = flip ? [s * out, t * long] : [t * long, s * out];
    const [bw, bd] = flip ? [1.1, long * 0.3] : [long * 0.3, 1.1];
    sink.add('cap', x + px, y, z + pz, bw, 1.15, bd, PALE);
    sink.part?.(x + px - bw / 2, x + px + bw / 2, z + pz - bd / 2, z + pz + bd / 2, y, y + 1.15);
  }
}
const PALE = color(0xb3a78f);

/** One instanced mesh shared by every chunk and refilled as the player moves. */
class Pool {
  constructor(group, geometry, material, capacity, painted) {
    const mesh = this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    if (painted) mesh.setColorAt(0, color(0xffffff));
    mesh.count = 0;
    mesh.visible = mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  add(m, tint) {
    const mesh = this.mesh;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.setMatrixAt(mesh.count++, m);
  }

  end() {
    const { mesh } = this;
    mesh.visible = mesh.count > 0;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!a || !mesh.visible) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, mesh.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

export class Outskirts {
  /**
   * city: provides addBox/removeBox. opts: { group, pitch, block, blocks, half, groundMat,
   * buildingMat, isRiver, riverMin, riverMax, skip(x0, z0, size), reserved(x, z) }
   */
  constructor(city, opts) {
    this.city = city;
    this.o = opts;
    this.size = opts.pitch * 4;
    this.origin = -opts.half;
    this.chunks = new Map();

    const colors = (list) => list.map((c) => new THREE.Color(c));
    const { geometry, shape } = hill();
    this.hillShape = shape;
    this.geo = {
      hill: geometry,
      house: houseGeometry(),
      fitting: fittingGeometry(),
      shrine: shrineGeometry(),
      field: new THREE.PlaneGeometry(opts.pitch, opts.pitch).rotateX(-Math.PI / 2),
      wood: canopy(6, [0.62, 1], [[0, 0, 1, 1]]),
      woodFar: canopy(5, [0.55, 1], [[0, 0, 0.95, 0.9]]),
      roofed: roofedBox(),
    };
    this.mat = {
      hill: hillMaterial(),
      wood: woodMaterial(),
      house: houseMaterial(),
      fitting: fittingMaterial(),
      shrine: stoneMaterial(),
      field: fieldMaterial(opts.pitch / 2),
      walls: farWalls(opts.buildingMat),
    };
    this.colors = {
      stone: colors([0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2]),
      brick: colors([0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0]),
      tile: colors([0x8a3f2c, 0x6e3226, 0x9a5a35, 0x7a3b26]),
      hill: colors([0xffffff, 0xf6eedc, 0xe6ecdf]), // a cast over each hill's own colours
    };
    this.makePools();

    // street surface shared by every chunk: texture coordinates repeat once per block, like the city's
    this.ground = this.plane(0, this.size);
    this.shore = this.makeShore(city.seaEnd);
  }

  /** What softens the far side of the sea, where the outer chunks begin again at x: two draws. */
  makeShore(x) {
    const stone = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
    stone.onBeforeCompile = (shader) => recede(shader, 500, 900, -0.4); // less haze, so the shore keeps a dark line
    stone.customProgramCacheKey = () => 'outer-shore';
    const land = new THREE.InstancedMesh(waterfront(mulberry32(91)), stone, 4);
    const mist = mistBank(4 * SEAFRONT);
    land.frustumCulled = false;
    mist.position.x = x + 8; // behind the quay, which it must not wash out
    this.o.group.add(land, mist);
    return { x, land, mist, at: null };
  }

  /** Shows the far shore when it is in reach, and keeps its four lengths about the focus. */
  tendShore(focus) {
    const shore = this.shore, at = Math.round(focus.z / SEAFRONT);
    shore.land.visible = shore.mist.visible = Math.abs(focus.x - shore.x) < RADIUS;
    if (at === shore.at) return;
    shore.at = at;
    for (let i = 0; i < 4; i++) shore.land.setMatrixAt(i, matrix(shore.x, 0, (at - 2 + i) * SEAFRONT));
    shore.land.instanceMatrix.needsUpdate = true;
    shore.mist.position.z = at * SEAFRONT;
  }

  /** A flat strip from x0 to x1 (metres from the chunk's west edge), spanning the chunk north to south. */
  plane(x0, x1) {
    const { pitch } = this.o, size = this.size;
    const geo = new THREE.PlaneGeometry(x1 - x0, size).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, size / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / pitch, (size - p.getZ(i)) / pitch);
    return geo;
  }

  instances(chunk, geometry, material, list) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); if (c) mesh.setColorAt(i, c); });
    mesh.computeBoundingSphere();
    chunk.group.add(mesh);
    return mesh;
  }

  /** Builds a chunk a piece at a time: each `yield` is a place where the rest may wait. It is seen once it is whole. */
  *make(ci, cj) {
    const o = this.o, size = this.size;
    const x0 = -o.half + ci * size, z0 = -o.half + cj * size;
    const chunk = { group: new THREE.Group(), boxes: [] };
    if (o.skip(x0, z0, size)) return chunk;

    const add = (geo) => {
      const mesh = new THREE.Mesh(geo, o.groundMat);
      mesh.position.set(x0, 0, z0);
      mesh.receiveShadow = true;
      chunk.group.add(mesh);
    };
    const crossesRiver = o.riverMin > x0 && o.riverMax < x0 + size;
    if (crossesRiver) {
      this.riverBanks ??= [this.plane(0, o.riverMin - x0), this.plane(o.riverMax - x0, size)];
      this.riverBanks.forEach(add);
    } else add(this.ground);

    const rng = mulberry32((ci * 73856093) ^ (cj * 19349663) ^ 7);
    const roll = rng();
    const kind = roll < 0.27 ? 'town' : roll < 0.35 ? 'towers' : roll < 0.73 ? 'old' : 'country'; // mostly a carpet of low houses
    chunk.kind = kind;
    const trees = [], wild = [], homes = [], fields = [], hills = [], shrines = [], woods = [], woodsFar = [], roofs = [];
    const dice = mulberry32((ci * 83492791) ^ (cj * 73856093) ^ 23); // for what was not always here, so the rest stays where it was
    chunk.hills = [];
    const solid = (x, z, w, d, y0, y1, slope) => chunk.boxes.push(opaque(this.city.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1, false, slope)));
    const open = (x, z) => !o.isRiver(x) && !o.reserved(x, z);
    const sink = new Sink(solid, (...box) => chunk.boxes.push(this.city.addPart(...box)));
    const tree = (x, z, s, sort = speciesOf(x, z)) => {
      trees.push([x, z, s, sort]);
    };
    const pick = (list) => list[Math.floor(rng() * list.length)];
    // the blocks across the sea are its skyline: broad swells of height, sheds by the quay, dark ones among the pale
    const across = x0 - this.shore.x, coast = across >= 0 && across < size * 3;

    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      yield;
      const cx = x0 + o.pitch * (i + 0.5), cz = z0 + o.pitch * (j + 0.5);
      if (!open(cx, cz)) continue;
      const inner = o.block - 8;
      if (kind === 'country') {
        const sort = dice(), crop = sort < 0.42 ? 0 : sort < 0.64 ? 1 : 2; // paddy, coconuts or pasture
        fields.push([matrix(cx, 0.03, cz), new THREE.Color(dice(), dice(), crop)]);
        if (crop === 2) homes.push([cx, cz]);
        for (let t = 0; t < 9; t++) {
          const x = cx + (rng() - 0.5) * o.pitch, z = cz + (rng() - 0.5) * o.pitch, s = 0.8 + rng();
          if (crop === 0 && t > 2 || Math.max(Math.abs(x - cx), Math.abs(z - cz)) > o.pitch / 2 - 6) continue; // paddy lies open, and so do the lanes
          wild.push(crop === 1 ? [x, z, 0.75 + s * 0.3, 2] : [x, z, s * 0.85]);
        }
        continue;
      }
      if (rng() < 0.08) {
        for (let t = 0; t < 14; t++) tree(cx + (rng() - 0.5) * inner, cz + (rng() - 0.5) * inner, 0.7 + rng() * 0.8);
        continue;
      }
      // among the towers more than half the plots are estates: three slabs of 12 to 25 floors, one lot left to trees
      const estate = kind === 'towers' && rng() < 0.55, tallest = estate && 66 + rng() * 32, gap = estate && Math.floor(rng() * 4), split = kind === 'old' ? 3 : 2;
      const lot = inner / split;
      for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
        const x = cx - inner / 2 + lot * (a + 0.5), z = cz - inner / 2 + lot * (b + 0.5);
        const w = lot * (0.74 + rng() * 0.2), d = lot * (0.74 + rng() * 0.2);
        if (estate ? a * 2 + b === gap : dice() < 0.12) { // a lot left to its trees
          for (let t = kind === 'old' || estate ? 2 : 3; t > 0; t--) tree(x + (dice() - 0.5) * lot * 0.7, z + (dice() - 0.5) * lot * 0.7, 0.75 + dice() * 0.4);
          if (kind === 'town') for (let t = 0; t < 3; t++) dice(); // a fourth stood here: what follows stays as it was
          continue;
        }
        if (kind === 'old') {
          const coats = [COMMON[Math.floor(dice() * COMMON.length)]], h = 8.6 + rng() * 8.5; // two to four floors
          cottage(sink, rng, ...plastered(x, z, coats), w, d, h, pick(this.colors.brick), pick(this.colors.tile));
        } else {
          const tall = rng(); // town houses with a plain block of flats here and there, or an estate
          let h = estate ? Math.max(47, tallest * (0.6 + 0.4 * tall)) : tall > 0.92 ? 32 + (tall - 0.92) * 280 : 8.6 + tall * tall * 9;
          let stone = pick(this.colors.stone);
          if (coast) {
            const own = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
            if (across < size && i === 0) h = 8 + own * 14; // low along the water
            else h = Math.max(8.6, Math.min(98, h * (0.35 + 1.3 * bumps(x * 0.006, z * 0.006) + (own > 0.92 ? 0.5 : 0))));
            if (own % 0.1 < 0.035) stone = stone.clone().multiplyScalar(0.45);
          }
          const own = dice();
          if (h > 30) { // white or cream, or one in four of blue glass; a slab, long and thin
            const blue = own < 0.27, at = plastered(x, z, blue ? [0, 4, 5] : [4, 6], blue ? [2, 3] : [0, 1, 3]), thin = 13 + (own * 97 % 1) * 4, [sw, sd] = own * 31 % 1 < 0.5 ? [w, thin] : [thin, d];
            building(sink, slabOnly(rng), ...at, sw, sd, h, blue ? curtainWall(stone) : stone);
            if (!blue && own * 53 % 1 < 0.4) terraces(sink, ...at, sw, sd, h);
          } else building(sink, rng, ...plastered(x, z, [COMMON[Math.floor(own * COMMON.length)]]), w, d, h, stone);
        }
      }
    }
    if (kind === 'country') {
      const grounds = [];
      let planted = 0; // how many of the woods have a body
      for (let k = 0; k < 2; k++) {
        const r = 70 + rng() * 120, h = (25 + rng() * 80) * (k === 0 && ci === CITY_HILL[0] && cj === CITY_HILL[1] ? 1.3 : 1);
        const x = x0 + size * (0.3 + rng() * 0.4), z = z0 + size * (0.3 + rng() * 0.4), depth = r * (0.7 + rng() * 0.3), yaw = rng() * 3;
        if (!open(x, z) || o.isRiver(x - r) || o.isRiver(x + r)) continue;
        const shape = matrix(x, -1, z, r, h, depth, yaw);
        hills.push([shape, pick(this.colors.hill)]);
        chunk.hills.push({ x, z, rx: r, rz: depth, yaw });
        grounds.push([new Hill(this.hillShape, { x, z, r, depth, h, yaw }), shape]);
      }
      // solids of their own shape: the box only says where to look
      const shaped = (s, y0) => {
        const box = this.city.addBox(s.x - s.halfX - 1, s.x + s.halfX + 1, s.z - s.halfZ - 1, s.z + s.halfZ + 1, y0, s.maxY, false);
        box.shape = s;
        chunk.boxes.push(box);
        return box;
      };
      for (const [ground, shape] of grounds) {
        yield;
        const { x, z, r, depth, h, yaw } = ground, other = grounds.find((g) => g[0] !== ground)?.[0], houses = [];
        const holy = h > 40 && !(other?.h > h) ? THREE.MathUtils.clamp(Math.min(r, depth) / 95, 0.8, 1.3) : 0; // the size of the shrine on the higher of the two
        // nothing stands where the shrine does, or inside the other hill
        yield* clothe(rng, shape, ground, (px, y, pz, by = 0) => Math.hypot(px - x, pz - z) > (holy && 11 * holy + by) && !(other?.top(px, pz) > y), woods, woodsFar, roofs, houses);
        shaped(ground, 0).hill = ground;
        for (const house of houses) shaped(house, house.y);
        yield;
        for (; planted < woods.length; planted++) { const bush = new Bush(this.geo.wood, woods[planted][0]); shaped(bush, bush.y); }
        if (!holy) continue;
        const top = ground.top(x, z), shrine = new Shrine(x, top, z, holy, yaw);
        shrines.push(matrix(x, top, z, holy, holy, holy, yaw));
        shaped(shrine, shrine.y);
      }
      // what the hills have left free: a few painted houses along a lane, and the trees
      const clear = (x, z, by) => !chunk.hills.some((h) => {
        const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = Math.sin(h.yaw);
        return Math.hypot((dx * c - dz * s) / (h.rx + by), (dx * s + dz * c) / (h.rz + by)) < 1;
      });
      const built = [];
      for (const [cx, cz] of homes) {
        yield;
        const [nx, nz] = EDGES[Math.floor(dice() * 4)];
        for (const t of [-27, 0, 27]) {
          const along = t + (dice() - 0.5) * 6, w = 8.5 + dice() * 2.5, d = 8.5 + dice() * 2.5, h = 8.6 + dice() * 4, coat = COMMON[Math.floor(dice() * COMMON.length)];
          const [x, z] = plastered(cx + nx * 31 - nz * along, cz + nz * 31 + nx * along, [coat]);
          if (dice() < 0.25 || !clear(x, z, 9)) continue;
          cottage(sink, dice, x, z, w, d, h, pick(this.colors.brick), pick(this.colors.tile));
          built.push([x, z]);
        }
      }
      for (const t of wild) if (clear(t[0], t[1], 2) && !built.some(([x, z]) => Math.hypot(x - t[0], z - t[1]) < 11)) tree(...t);
    }
    chunk.detail = new THREE.Group();
    chunk.trim = new THREE.Group();
    chunk.detail.visible = chunk.trim.visible = false;
    chunk.group.add(chunk.detail, chunk.trim);
    chunk.spots = sink.fronts.map((f) => this.city.spots.front(f));
    for (const [name, items] of Object.entries(sink.parts)) {
      yield;
      const part = o.kit[name];
      const into = part.to && part.to < 900 ? { group: chunk.detail } : /cap|fin|mast/i.test(name) ? { group: chunk.trim } : chunk;
      const wall = name === 'body' || name === 'round' || name === 'octagon';
      const mesh = this.instances(into, part.geometry, wall ? this.mat.walls : part.material, items.map((it) => [it.matrix, it.color]));
      // low houses have their roofs already; other blocks get theirs when the parapets go
      if (name === 'body' && kind !== 'old' && kind !== 'country') chunk.blocks = { mesh, near: part.geometry };
    }
    yield;
    // leaves and trunks near by, a simple shape further off
    chunk.solids = trees.flatMap(([x, z, s]) => this.city.solids.tree(x, z, s));
    const kit = treeKit();
    chunk.leaves = new THREE.Group();
    chunk.lumps = new THREE.Group();
    chunk.specks = new THREE.Group();
    chunk.leaves.visible = chunk.specks.visible = false;
    chunk.group.add(chunk.leaves, chunk.lumps, chunk.specks);
    kit.species.forEach((sp, kind) => {
      const mine = trees.filter((t) => t[3] === kind);
      const placed = mine.map(([x, z, s], k) => [matrix(x, 0, z, s, s, s, x), kit.greens[kind][k % kit.greens[kind].length]]);
      this.instances({ group: chunk.leaves }, sp.near, sp.leaf, placed);
      this.instances({ group: chunk.leaves }, sp.trunk, sp.bark, placed.map(([m]) => [m]));
      this.instances({ group: chunk.lumps }, sp.far, kit.farMat, placed);
      this.instances({ group: chunk.specks }, sp.card.geometry, sp.card.material, placed);
    });
    yield;
    const land = this.instances(chunk, this.geo.hill, this.mat.hill, hills);
    if (land) land.receiveShadow = true; // his own, when he stands there
    chunk.woodNear = new THREE.Group();
    chunk.woodFar = new THREE.Group();
    chunk.woodNear.visible = false;
    chunk.group.add(chunk.woodNear, chunk.woodFar);
    this.instances({ group: chunk.woodNear }, this.geo.wood, this.mat.wood, woods);
    this.instances({ group: chunk.woodFar }, this.geo.woodFar, this.mat.wood, woodsFar);
    chunk.roofs = new THREE.Group();
    chunk.group.add(chunk.roofs);
    this.instances({ group: chunk.roofs }, this.geo.house, this.mat.house, roofs);
    this.instances({ group: chunk.detail }, this.geo.fitting, this.mat.fitting, roofs);
    chunk.shrines = shrines;
    const lawn = this.instances(chunk, this.geo.field, this.mat.field, fields);
    if (lawn) lawn.receiveShadow = true;
    o.group.add(chunk.group);
    return chunk;
  }

  /** The pools that draw the street furniture of whichever chunks are close. */
  makePools() {
    const { group } = this.o, cars = carKit(), trees = treeKit(), { species } = trees;
    const iron = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 });
    const cement = new THREE.MeshStandardMaterial({ color: 0x7f796c, roughness: 1 });
    const pool = (geometry, material, capacity, painted) => new Pool(group, geometry, material, capacity, painted);
    // a street tree from across the road on: the city's own shape for it, with a stem of bark under its green
    const standing = (sp, k) => {
      if (k === 2) return sp.far; // a palm's has one
      const stem = post(0.17, 0.3, 4.4, 5).toNonIndexed(), [r, g, b] = trees.greens[k][0].toArray(), n = stem.attributes.position.count;
      stem.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [0.1 / r, 0.087 / g, 0.068 / b]).flat(), 3));
      return mergeGeometries([sp.far, stem]);
    };
    this.pools = {
      cars: cars.far.map((far, t) => cars.kerb.includes(t) && pool(far, cars.materials.farOff, 40, true)),
      boxes: pool(boxCar(), cars.materials.farOff, 600, true),
      autos: pool(boxAuto(), cars.materials.farOff, 200),
      shadows: pool(cars.shadow.geometry, cars.shadow.material, 5 * 40 + 600), // one under each of those
      leaves: species.map((sp) => pool(sp.near, sp.leaf, 96, true)),
      boughs: species.map((sp) => pool(sp.trunk, sp.bark, 96)),
      specks: species.map((sp, k) => pool(standing({ far: sp.speck }, k), trees.farMat, 160, true)),
      lamps: pool(mergeGeometries([post(0.08, 0.14, 7, 5), boxAt(0.08, 0.08, 1.2, 0, 7, 0.55), boxAt(0.34, 0.16, 0.55, 0, 6.98, 1.15)]), iron, 180),
      bulbs: pool(boxAt(0.26, 0.07, 0.42, 0, 6.87, 1.15), this.city.lampMat, 180), // lit with the city's own
      poles: pool(mergeGeometries([post(0.11, 0.17, 9.4, 5), boxAt(0.12, 0.12, 1.9, 0, 9, 0), boxAt(0.1, 0.1, 0.7, 0, 8.4, 0)]), cement, 180),
    };
    const wires = new THREE.BufferGeometry();
    wires.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * WIRES.length * 4 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.wires = new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: 0x1d2024 }));
    this.wires.frustumCulled = false;
    this.wires.visible = false;
    group.add(this.wires);
    Object.assign(this, { paint: cars.colors, kerb: cars.kerb, sizes: cars.size, auto: cars.auto, own: cars.own });
    this.greens = trees.greens;
    this.summits = pool(this.geo.shrine, this.mat.shrine, 80);
    this.near = []; // what the player can bump into
    this.parked = []; // the cars drawn: the ones a shot can hit
    this.city.solids.movers.push(() => this.near);
    this.close = new Fleet(this.o.group, this.sizes.map((_, t) => (this.kerb.includes(t) ? 16 : 0)), { lit: false, nearMax: 16 }); // the ones beside the player, in full
    this.drawn = { x: 1e9, y: 0, z: 0 };
  }

  /** True under any hill of this chunk or its neighbours, where no street can be seen. */
  buried(chunk, x, z) {
    for (let i = chunk.ci - 1; i <= chunk.ci + 1; i++) {
      for (let j = chunk.cj - 1; j <= chunk.cj + 1; j++) {
        for (const h of this.chunks.get(`${i},${j}`)?.hills ?? []) {
          const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = Math.sin(h.yaw);
          if (((dx * c - dz * s) / h.rx) ** 2 + ((dx * s + dz * c) / h.rz) ** 2 < 1) return true;
        }
      }
    }
    return false;
  }

  /** What stands along every kerb of a chunk: worked out from its position, when first seen. */
  furnish(chunk) {
    const o = this.o, x0 = -o.half + chunk.ci * this.size, z0 = -o.half + chunk.cj * this.size;
    const rng = mulberry32((chunk.ci * 19349663) ^ (chunk.cj * 83492791) ^ 11);
    const country = chunk.kind === 'country';
    const street = { cars: [], trees: [], lamps: [], poles: [], wires: [] };
    const open = (x, z) => !o.isRiver(x) && !o.reserved(x, z);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = x0 + o.pitch * (i + 0.5), cz = z0 + o.pitch * (j + 0.5);
      if (!open(cx, cz)) continue;
      for (const [nx, nz] of EDGES) {
        const tx = -nz, tz = nx, face = Math.atan2(nx, nz), along = Math.atan2(tx, tz);
        // t = along the kerb, out = beyond it (negative = on the pavement), as in the city
        const at = (t, out) => ({ x: cx + nx * (o.block / 2 + out) + tx * t, z: cz + nz * (o.block / 2 + out) + tz * t });
        const seen = (p) => !this.buried(chunk, p.x, p.z);
        for (let t = -27; t <= 27; t += 6.6) {
          if (rng() >= PARKED[chunk.kind]) continue;
          const p = at(t + (rng() - 0.5) * 0.8, 2.6 + (rng() - 0.5) * 0.2);
          const yaw = along + (rng() < 0.5 ? 0 : Math.PI), type = this.kerb[Math.floor(rng() * this.kerb.length)], own = type === this.auto, { hl, hw, h } = this.sizes[type], tint = own ? this.own : this.paint[Math.floor(rng() * this.paint.length)];
          if (seen(p)) street.cars.push({ x: p.x, y: 0, z: p.z, yaw, hw, hl, h, type, color: tint, m: matrix(p.x, 0, p.z, 1, 1, 1, yaw), under: matrix(p.x, 0, p.z, hw, 1, hl, yaw), far: own ? null : matrix(p.x, 0, p.z, hw, h / 1.6, hl / 2.35, yaw), solid: { x: p.x, z: p.z, yaw, hw, hl, y0: 0, y1: h } });
        }
        for (const t of [-17, -4, 14]) {
          if (rng() >= (country ? 0.35 : 0.7)) continue;
          const p = at(t + rng() * 3, -0.9), s = 0.66 + rng() * 0.24, turn = rng() * 6, sort = speciesOf(p.x, p.z), greens = this.greens[sort], tint = greens[Math.floor(rng() * greens.length)];
          const wide = s * (0.88 + 0.28 * (turn % 1)), tall = s * (0.86 + 0.32 * (turn * 7 % 1)); // no two quite the same shape, as in the city
          if (seen(p)) street.trees.push({ x: p.x, z: p.z, sort, color: tint, m: matrix(p.x, 0, p.z, wide, tall, wide, turn), solid: { x: p.x, z: p.z, r: 0.35 * wide, y0: 0, y1: 3.2 * tall } });
        }
        const upright = (list, t, out, r, h) => {
          const p = at(t, out);
          if (seen(p)) list.push({ x: p.x, z: p.z, m: matrix(p.x, 0, p.z, 1, 1, 1, face), solid: { x: p.x, z: p.z, r, y0: 0, y1: h } });
        };
        if (nx + nz < 0) { // lamps down one side of each street
          if (!country) for (const t of [-25, 7]) upright(street.lamps, t, -0.6, 0.15, 7);
          continue;
        }
        for (const t of [-36, 0, 36]) upright(street.poles, t, -0.45, 0.18, 9.4); // and the wires down the other
        const nextX = cx + tx * o.pitch, nextZ = cz + tz * o.pitch;
        const on = open(nextX, nextZ) && !o.skip(nextX - o.pitch / 2, nextZ - o.pitch / 2, o.pitch);
        for (const [t0, t1] of on ? [[-36, 0], [0, 36], [36, o.pitch - 36]] : [[-36, 0], [0, 36]]) {
          const a = at(t0, -0.45), b = at(t1, -0.45);
          if (seen(a) && seen(b)) street.wires.push([a.x, a.z, b.x, b.z, nx, nz]);
        }
      }
    }
    return street;
  }

  /** Refills the pools with whatever is close enough to be worth drawing. */
  dress(focus, all = false) {
    const pools = this.pools, high = (focus.y || 0) ** 2, reach = Math.max(...Object.values(SEE)) * LEAN.reach, near = seeing();
    const wires = this.wires.geometry.attributes.position, xyz = wires.array;
    let v = 0;
    const every = Object.values(pools).flat().filter(Boolean);
    for (const p of every) p.mesh.count = 0;
    this.close.begin();
    this.near.length = this.parked.length = 0;
    const flat = (it) => (it.x - focus.x) ** 2 + (it.z - focus.z) ** 2;
    const bump = (it, d) => { if (d < BUMP * BUMP) this.near.push(it.solid); };

    const lit = []; // chunks whose lamps burn
    let made = false;
    for (const chunk of this.chunks.values()) {
      if (!chunk.kind) continue;
      const dx = Math.max(0, Math.abs(focus.x - (-this.o.half + (chunk.ci + 0.5) * this.size)) - this.size / 2);
      const dz = Math.max(0, Math.abs(focus.z - (-this.o.half + (chunk.cj + 0.5) * this.size)) - this.size / 2);
      if (dx * dx + dz * dz + high >= reach * reach) continue;
      if (!chunk.street) {
        if (made && !all) { this.drawn.x = 1e9; continue; } // one a frame: the others in the next
        made = true;
        chunk.street = this.furnish(chunk);
      }
      const { street } = chunk;
      if (street.lamps.length) lit.push(chunk);
      for (const c of street.cars) {
        if (c.gone) continue;
        const d = flat(c), seen = d + high;
        if (seen < near.box ** 2) this.parked.push(c);
        if (seen < near.full ** 2) { this.close.add(c.type, c.m, c.color, true); bump(c, d); continue; }
        if (!SIGHT.sees(c.x, 1, c.z, 5)) { bump(c, d); continue; }
        if (seen < near.car ** 2) pools.cars[c.type].add(c.m, c.color);
        else if (seen < near.box ** 2) { if (c.far) pools.boxes.add(c.far, c.color); else pools.autos.add(c.m); }
        if (seen < near.box ** 2) pools.shadows.add(c.under);
        bump(c, d);
      }
      for (const t of street.trees) {
        const d = flat(t), seen = d + high, { mesh } = pools.leaves[t.sort];
        if (seen < near.leaf ** 2 && mesh.count < mesh.instanceMatrix.count) {
          pools.leaves[t.sort].add(t.m, t.color);
          pools.boughs[t.sort].add(t.m);
        } else if (seen < near.tree ** 2 && SIGHT.sees(t.x, 5, t.z, 8)) pools.specks[t.sort].add(t.m, t.color);
        bump(t, d);
      }
      for (const l of street.lamps) {
        const d = flat(l);
        if (d + high < near.post ** 2) { pools.lamps.add(l.m); pools.bulbs.add(l.m); }
        bump(l, d);
      }
      for (const p of street.poles) {
        const d = flat(p);
        if (d + high < near.post ** 2) pools.poles.add(p.m);
        bump(p, d);
      }
      for (const [ax, az, bx, bz, nx, nz] of street.wires) {
        if (((ax + bx) / 2 - focus.x) ** 2 + ((az + bz) / 2 - focus.z) ** 2 + high >= near.wire ** 2) continue;
        if (v + WIRES.length * 4 * 6 > xyz.length) break;
        for (const [out, y] of WIRES) {
          for (let k = 0; k < 4; k++) {
            for (const t of [k / 4, (k + 1) / 4]) { // hanging a little between the poles
              xyz[v++] = ax + (bx - ax) * t + nx * out;
              xyz[v++] = y - 1.6 * t * (1 - t);
              xyz[v++] = az + (bz - az) * t + nz * out;
            }
          }
        }
      }
    }
    for (const p of every) p.end();
    this.close.end();
    const key = lit.map((c) => `${c.ci},${c.cj}`).join(' ');
    if (key !== this.lit) {
      this.lit = key;
      this.city.lights.set('outskirts', lit.flatMap((c) => c.street.lamps.map(({ m }) => _head.set(0, 6.87, 1.15).applyMatrix4(m).toArray())));
    }
    this.wires.visible = v > 0;
    this.wires.geometry.setDrawRange(0, v / 3);
    wires.clearUpdateRanges();
    wires.addUpdateRange(0, v);
    wires.needsUpdate = true;
  }

  /** 'town' or 'country' for the block centred at x, z; null if empty; undefined if not built yet. */
  kindAt(x, z) {
    const chunk = this.chunks.get(`${Math.floor((x - this.origin) / this.size)},${Math.floor((z - this.origin) / this.size)}`);
    if (!chunk) return undefined;
    if (!chunk.kind || this.o.isRiver(x) || this.o.reserved(x, z)) return null;
    return chunk.kind === 'country' ? 'country' : 'town';
  }

  /** Leaves out the chunks that `hides(box, casts)` finds out of sight. */
  conceal(hides) {
    for (const chunk of this.chunks.values()) {
      if (!chunk.kind) continue;
      chunk.box ??= boundsOfGroup(chunk.group);
      chunk.group.visible = !hides(chunk.box, true);
    }
  }

  /** Builds the nearest missing chunks around the focus and drops those left far behind. */
  update(focus, limit = PER_FRAME) {
    const { half } = this.o, size = this.size;
    const far = (ci, cj) => Math.hypot(
      Math.max(0, Math.abs(focus.x - (-half + (ci + 0.5) * size)) - size / 2),
      Math.max(0, Math.abs(focus.z - (-half + (cj + 0.5) * size)) - size / 2));

    let moved = false;
    for (const [key, chunk] of this.chunks) {
      const d = far(chunk.ci, chunk.cj);
      if (chunk.detail) {
        const seen = counted(Math.hypot(d, focus.y || 0)) / LEAN.reach; // climbing puts everything further away
        chunk.detail.visible = seen < DETAIL;
        chunk.trim.visible = seen < TRIM;
        chunk.leaves.visible = seen < 210;
        chunk.lumps.visible = !chunk.leaves.visible && seen < SPECKS;
        chunk.specks.visible = seen >= SPECKS;
        chunk.woodNear.visible = seen < WOOD_NEAR;
        chunk.woodFar.visible = !chunk.woodNear.visible;
        chunk.roofs.visible = seen < ROOFS;
        if (chunk.blocks) chunk.blocks.mesh.geometry = chunk.trim.visible ? chunk.blocks.near : this.geo.roofed;
      }
      if (d < RADIUS + size) continue;
      this.o.group.remove(chunk.group);
      chunk.group.traverse((m) => { if (m.isInstancedMesh) m.dispose(); });
      for (const b of chunk.boxes) this.city.removeBox(b);
      for (const s of chunk.solids || []) this.city.solids.remove(s);
      for (const s of chunk.spots || []) this.city.spots.remove(s);
      this.chunks.delete(key);
      moved = true;
    }

    const at = (v) => Math.floor((v + half) / size), reach = Math.ceil(RADIUS / size);
    const missing = [];
    for (let ci = at(focus.x) - reach; ci <= at(focus.x) + reach; ci++) {
      for (let cj = at(focus.z) - reach; cj <= at(focus.z) + reach; cj++) {
        const d = far(ci, cj);
        if (d < RADIUS && !this.chunks.has(`${ci},${cj}`) && !(this.rising?.ci === ci && this.rising.cj === cj)) missing.push([d, ci, cj]);
      }
    }
    missing.sort((a, b) => a[0] - b[0]);
    const until = limit === Infinity ? Infinity : performance.now() + SLICE;
    for (let n = 0; n < limit && (this.rising || missing.length); n++) {
      if (!this.rising) { const [, ci, cj] = missing.shift(); this.rising = { ci, cj, steps: this.make(ci, cj) }; }
      const { ci, cj, steps } = this.rising;
      let step;
      do step = steps.next(); while (!step.done && performance.now() < until);
      if (!step.done) break;
      this.rising = null;
      const chunk = step.value;
      chunk.ci = ci; chunk.cj = cj;
      this.chunks.set(`${ci},${cj}`, chunk);
      moved = true;
      if (far(ci, cj) < SEE.box) this.drawn.x = 1e9; // close enough to need its kerbs filled
    }

    this.tendShore(focus);
    if (moved) { // the towers on all the hilltops are one draw
      this.summits.mesh.count = 0;
      for (const chunk of this.chunks.values()) for (const m of chunk.shrines ?? []) this.summits.add(m);
      this.summits.end();
    }

    const last = this.drawn, y = focus.y || 0;
    if (Math.hypot(focus.x - last.x, y - last.y, focus.z - last.z) > 10 || last.turn !== SIGHT.turn) {
      this.drawn = { x: focus.x, y, z: focus.z, turn: SIGHT.turn };
      this.dress(focus, limit === Infinity);
    }
  }
}
const _head = new THREE.Vector3();
