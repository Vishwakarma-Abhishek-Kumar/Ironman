import * as THREE from 'three';
import { LEAN } from './lean.js';
import { boatTypes, smallBoats, foamWakeMaterial } from './boats.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, glowColor } from '../core/util.js';
import { Tiled } from './tiles.js';
import { SIGHT } from './sight.js';
import { treeKit } from './vegetation.js';

// Landmarks and scenery that give each part of the city its own look: bridges over the river,
// the old town's clock tower, the harbour, the stadium and boats.

const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
export const matrix = (x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, yaw), new THREE.Vector3(sx, sy, sz));

const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const basic = (color, k) => new THREE.MeshBasicMaterial({ color: glowColor(color, k) });

const CELL = 208;
/** Instanced meshes from [matrix, colour?] pairs: many copies over a long way go into one for each stretch, so that those out of view are left out. */
function instances(parent, geometry, material, list, shadow = true) {
  if (!list.length) return;
  const cells = new Map();
  for (const it of list) {
    const e = it[0].elements, key = `${Math.floor(e[12] / CELL)},${Math.floor(e[14] / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const heavy = list.length * (geometry.index ?? geometry.attributes.position).count / 3 / cells.size > 250; // a draw is worth more than a few boxes
  for (const part of heavy ? cells.values() : [list]) one(parent, geometry, material, part, shadow);
}

function one(parent, geometry, material, list, shadow) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); if (c) mesh.setColorAt(i, c); });
  mesh.castShadow = mesh.receiveShadow = shadow;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

const unitBox = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const block = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Concrete, stone or timber that has stood in the weather: blotches, run marks and a dark tide line. */
function weathered(color, extra) {
  const material = std(color, extra);
  material.surface = 4;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorn;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 worn = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  worn = instanceMatrix * worn;
#endif
vWorn = (modelMatrix * worn).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWorn;
float wornNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 n = vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(mod(n, 289.0)) * 4375.85), b = fract(sin(mod(n + 113.0, 289.0)) * 4375.85);
  vec4 m = mix(a, b, f.z);
  return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grain = wornNoise(vWorn * 4.0), blotch = wornNoise(vWorn * 0.45), run = wornNoise(vWorn * vec3(1.7, 0.12, 1.7));
diffuseColor.rgb *= 0.62 + 0.25 * grain + 0.35 * blotch + 0.2 * run;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.018, 0.010), 0.8 * (1.0 - smoothstep(-0.95, -0.35, vWorn.y + 0.3 * blotch)));`);
  };
  return material;
}

/** Non-indexed with one colour per vertex, so that parts of many colours merge into one draw. */
function solid(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

/** A square-section bar between two points. */
function rod(a, b, thick, hex) {
  const mid = new THREE.Vector3(...a), along = new THREE.Vector3(...b).sub(mid), long = along.length();
  mid.addScaledVector(along, 0.5);
  const g = new THREE.BoxGeometry(thick, long, thick).applyQuaternion(Q.setFromUnitVectors(UP, along.normalize()));
  return solid(g.translate(mid.x, mid.y, mid.z), hex);
}

/** A flat four-cornered sheet, wound to face `out`. */
function quad(hex, out, a, b, c, d) {
  const v = (from, to) => new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const [p, q] = v(a, c).cross(v(b, d)).dot(new THREE.Vector3(...out)) < 0 ? [d, b] : [b, d];
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([a, p, c, a, c, q].flat(), 3));
  g.computeVertexNormals();
  return solid(g, hex);
}

/** Container stacks for the harbour and helipads on towers. */
export function buildDressing(parent, { containers, helipads }) {
  const paint = [0xb23a2e, 0x2e62a8, 0xc7952b, 0x3f7d55, 0x7b7f86, 0xd2d0c8].map((c) => new THREE.Color(c));
  instances(parent, unitBox(), std(0xffffff, { roughness: 0.6, metalness: 0.3 }),
    containers.map((c, i) => [matrix(c.x, c.y, c.z, c.w, c.h, c.d), paint[(i * 7) % paint.length]]));

  instances(parent, new THREE.CylinderGeometry(1, 1, 0.3, 24).translate(0, 0.15, 0), std(0x2b2f36),
    helipads.map((h) => [matrix(h.x, h.y, h.z, h.r, 1, h.r)]));
  const mark = mergeGeometries([
    new THREE.RingGeometry(0.72, 0.82, 32),
    new THREE.PlaneGeometry(0.1, 0.7).translate(-0.22, 0, 0),
    new THREE.PlaneGeometry(0.1, 0.7).translate(0.22, 0, 0),
    new THREE.PlaneGeometry(0.44, 0.1),
  ]).rotateX(-Math.PI / 2);
  instances(parent, mark, basic(0xffd24a, 1.6), helipads.map((h) => [matrix(h.x, h.y + 0.32, h.z, h.r, 1, h.r)]), false);
}

// What crosses at line k: painted steel (0) and a plain concrete slab (1) by turns, brick arches (2) on every
// third, and the tall bowstrings (3) on every seventh.
const kindOf = (k) => (k % 3 === 0 && k % 7 ? 2 : k % 6 === 3 ? 2 : k % 7 === 0 ? 3 : k % 2);
// The paint differs from one to the next: grey-green, blue-grey and red oxide steel, and so on.
const TONES = [[[1, 1, 1], [0.8, 1, 1.45], [1.5, 0.74, 0.62]], [[1, 1, 1], [0.84, 0.9, 0.9], [1.14, 1, 0.86]], [[1, 1, 1], [0.84, 0.9, 0.95], [1.05, 1, 0.9]], [[1, 1, 1]]].map((list) => list.map((c) => new THREE.Color(...c)));

/** Embankments, green banks and steps, and four kinds of road bridge where the streets cross the river. */
export function buildBridges(parent, city, { minX, maxX, lines, road, rise }) {
  const cx = (minX + maxX) / 2;
  const first = lines[0], last = lines[lines.length - 1];

  const concrete = new THREE.Color(0x7b756b), stone = new THREE.Color(0x857d6e), edge = road / 2;
  const walls = [minX - 1, maxX + 1].map((x) => [matrix(x, -3, (first + last) / 2, 2, 2.98, last - first), concrete]);
  // river walls between the crossings: a stone coping, and buttresses where neither steps nor bank hide the wall
  for (let k = 0; k < lines.length - 1; k++) {
    const z0 = lines[k] + edge, z1 = lines[k + 1] - edge;
    for (const [x, s] of [[minX, -1], [maxX, 1]]) {
      walls.push([matrix(x + s * 0.3, -0.02, (z0 + z1) / 2, 0.8, 0.45, z1 - z0), stone]);
      for (const z of [z0 + 3, z1 - 3]) walls.push([matrix(x - s * 0.15, -3, z, 0.5, 2.98, 1.1), stone]);
    }
  }
  instances(parent, unitBox(), weathered(0xffffff), walls);

  const piers = [-31, -18, 0, 18, 31].map((dx) => cx + dx);
  const paint = weathered(0xffffff, { vertexColors: true });
  bridgeKinds({ cx, half: (maxX - minX) / 2, edge, rise }).forEach((parts, n) => {
    instances(parent, mergeGeometries(parts, false), paint, lines.map((z, k) => [matrix(0, 0, z), TONES[n][(k >> 1) % TONES[n].length], k]).filter(([, , k]) => kindOf(k) === n));
  });

  buildGhats(parent, city, paint, { minX, maxX, lines });
  plantShores(parent, city, { minX, maxX, lines });

  // the lenses of the bridges' own lamps burn just as the street lamps do
  const lens = new THREE.MeshBasicMaterial();
  lens.onBeforeRender = () => { if (city.lampMat) lens.color.copy(city.lampMat.color); };
  const lenses = [];
  city.bridgeLamps = [];
  lines.forEach((z, k) => {
    for (const [dx, s] of LAMPS) {
      const x = cx + dx, y = rise(x) + 1.2;
      lenses.push([matrix(x, y + 5.42, z + s * (edge - 1.55), 0.3, 0.1, 0.75)]);
      city.bridgeLamps.push([x, y + 5.42, z + s * (edge - 1.55)]);
      city.solids.post(x, z + s * (edge - 0.2), 0.16, y + 5.7, y);
    }
    // the piers are solid, and so is the concrete that flares out over them
    const kind = kindOf(k), [thick, reach] = [[0.8, 7.8], [0.85, 9.2], [1.6, edge - 1.5], [1.2, edge - 1.5]][kind];
    for (const px of piers) {
      if (kind) city.addBox(px - thick, px + thick, z - reach, z + reach, -3, rise(px) - 0.7, false).deck = true;
      else {
        for (const s of [-1, 1]) city.addBox(px - thick, px + thick, z + s * 7 - 0.8, z + s * 7 + 0.8, -3, rise(px) - 0.7, false).deck = true;
        city.addBox(px - 0.75, px + 0.75, z - 9.5, z + 9.5, rise(px) - 1.15, rise(px) - 0.7, false).deck = true;
      }
      const low = Math.min(rise(px - 3), rise(px + 3));
      if (kind === 2) city.addBox(px - 3, px + 3, z - edge, z + edge, low - 1.65, low - 0.6, false).deck = true;
    }
    if (kind !== 3) return;
    // the bowstrings stand outside the rails: solid to fly into or land on, clear for whoever walks below
    for (const x0 of BOWS) for (const s of [-1, 1]) {
      const bz = z + s * (edge + 0.3), at = (u) => bow(rise, cx + x0, u);
      for (let i = 0; i < 6; i++) {
        const ends = [at(i / 6), at((i + 1) / 6)], y = ends.map((p) => p[1]).concat(i === 2 || i === 3 ? at(0.5)[1] : []);
        city.addBox(ends[0][0], ends[1][0], bz - 0.3, bz + 0.3, Math.min(...y) - 0.35, Math.max(...y) + 0.35, false).over = true;
      }
      for (let i = 1; i < HANGERS; i++) { const [x, y] = at(i / HANGERS); city.solids.post(x, bz, 0.16, y, rise(x)); }
    }
  });
  instances(parent, new THREE.BoxGeometry(1, 1, 1), lens, lenses, false);

  // collision for the underside and edges; the surface itself comes from the arch's height
  for (const z of lines) {
    for (let x = minX; x < maxX - 0.1; x += 2) {
      const low = Math.min(rise(x + 0.01), rise(x + 1.99));
      if (low > 1.2) city.addBox(x, x + 2, z - road / 2, z + road / 2, low - 0.7, low - 0.05).deck = true;
    }
  }

  // Every sixth crossing has a bastion at each corner, with a low capped pier on it. The waves part round
  // their feet (see waves.js and water.js), so these keep to 32 from the middle and 4.6 by 3.4.
  const bastions = [];
  lines.forEach((z, k) => {
    if (k % 6 !== 3) return;
    for (const s of [-1, 1]) for (const dx of [-32, 32]) {
      const x = cx + dx, out = z + s * (edge + 0.8), top = rise(x) + 1.15;
      bastions.push([matrix(x, rise(x), z, 1, 1, 1, s > 0 ? 0 : Math.PI)]);
      city.addBox(x - 2.3, x + 2.3, out - 1.7, out + 1.7, -3, rise(x) - 0.7, false).deck = true;
      const inner = z + s * edge, outer = out + s * 1.7, mid = z + s * (edge + 1.25);
      city.addBox(x - 2.3, x + 2.3, Math.min(inner, outer), Math.max(inner, outer), -3, top, false);
      city.addBox(x - 0.65, x + 0.65, mid - 0.65, mid + 0.65, top, top + 1.35, false).over = true;
    }
  });
  instances(parent, mergeGeometries(bastion(edge), false), paint, bastions);
}

// Between two crossings each wall has a flight of steps on one side of the middle and a green bank on the
// other: which side is this, from the number of the gap and the way (1 or -1) from the wall to the water.
const stepsAt = (gap, s) => ((gap * 5 + (s > 0 ? 0 : 3)) % 4 < 2 ? -1 : 1);
const shortBank = (gap, s) => (gap + (s > 0 ? 1 : 0)) % 3 === 0; // room for a second flight beyond it

/**
 * Stepped stone fronts down to the water between the crossings, in one mesh. They are only for looking
 * at: they start below the street, where nobody walks, and the wall behind them stays what is solid.
 */
function buildGhats(parent, city, paint, { minX, maxX, lines }) {
  const parts = [], STEPS = 6, STONE = 0x8f8674, TREAD = 0x9c9482, OCHRE = 0x7c4a39, WHITE = 0xa8a293, DOME = 0x8a4a34, NICHE = 0x2b211b, GOLD = 0xb8620c;
  for (let k = 0; k < lines.length - 1; k++) for (const [wall, s] of [[minX, 1], [maxX, -1]]) {
    const middle = (lines[k] + lines[k + 1]) / 2, e = stepsAt(k, s), at = (i) => wall + s * i * 0.42, y = (i) => -0.42 - i * 0.18; // below the boots of a man skimming the water
    // clear of the bastions, which reach 14.5 from their line
    for (const [from, to] of shortBank(k, s) ? [[1.5, 35], [-35, -27]] : [[1.5, 35]]) {
      const z0 = middle + Math.min(e * from, e * to), z1 = middle + Math.max(e * from, e * to);
      for (let i = 0; i < STEPS; i++) {
        const a = at(i), b = at(i + 1), h = y(i), foot = i === STEPS - 1 ? -2.2 : y(i + 1);
        parts.push(quad(TREAD, [0, 1, 0], [a, h, z0], [b, h, z0], [b, h, z1], [a, h, z1]));
        parts.push(quad(i % 2 ? OCHRE : STONE, [s, 0, 0], [b, h, z0], [b, foot, z0], [b, foot, z1], [b, h, z1]));
        for (const [z, o] of [[z0, -1], [z1, 1]]) parts.push(quad(STONE, [0, 0, o], [a, h, z], [b, h, z], [b, -1.6, z], [a, -1.6, z]));
      }
    }
    // a landing stage breaks the flight, past the end of the moored boats
    const mid = middle + e * 29.5;
    parts.push(...pillar(oblong(3, 4, wall + s * 1.5, mid), -2.2, -0.4, [STONE]));
    if ((k + (s > 0 ? 0 : 2)) % 4) continue;
    // a small whitewashed shrine on the wall above it, an empty niche hung with marigolds
    const x = wall - s * 0.1, front = x + s * 0.47;
    parts.push(...pillar(oblong(1.1, 1.3, x, mid), 0, 0.5, [OCHRE, WHITE]), ...pillar(oblong(0.9, 1.05, x, mid), 0.5, 1.5, [WHITE]), ...pillar(oblong(1.1, 1.25, x, mid), 1.5, 1.62, [DOME]));
    for (const [w, h0, h1] of [[0.8, 1.62, 1.9], [0.5, 1.9, 2.15], [0.2, 2.15, 2.45]]) parts.push(...pillar(oblong(w, w * 1.1, x, mid), h0, h1, [h0 > 2 ? DOME : WHITE]));
    parts.push(quad(NICHE, [s, 0, 0], [front, 0.6, mid - 0.28], [front, 0.6, mid + 0.28], [front, 1.3, mid + 0.28], [front, 1.3, mid - 0.28]));
    for (const e of [-1, 1]) parts.push(quad(GOLD, [s, 0, 0], [front + s * 0.02, 1.46, mid], [front + s * 0.02, 1.36, mid], [front + s * 0.02, 1.16, mid + e * 0.44], [front + s * 0.02, 1.46, mid + e * 0.48]));
    city.solids.block(x, mid, 0, 0.55, 0.65, 2.2);
  }
  const ghats = new THREE.Mesh(mergeGeometries(parts, false), paint);
  ghats.receiveShadow = true;
  parent.add(ghats);
}

// ---- green banks ----
// Two shapes of bank, 34 m long, each a curved spit of grass and mud with trees, shrubs and reeds on it. The
// wall lies along x = 0 and the water towards +x. The grass stays under the boots of a man skimming the
// water, as the steps do; only the trunks are solid. Nothing reaches the rowing boats' lane, 13 m out.
const SHORES = [
  { wide: (t) => 1.6 + 7 * (1 - t * t) * (1 + 0.16 * Math.sin(t * 7 + 1)), trees: [[4.4, -5.5, 0.8, 0], [3.9, 6.5, 0.66, 0]] },
  { wide: (t) => 1.6 + 6 * (1 - t * t) * (1 + 0.34 * Math.sin(t * 4.6 - 0.7)), trees: [[4.2, 7, 0.76, 0], [3.3, -4, 0.62, 1]] },
];

/** One bank for one distance: 0 close by, 1 from across the river, 2 a few pixels high. Coloured by the vertex. */
function shoreGeometry({ wide, trees }, level, kit, seed) {
  const rng = mulberry32(seed), pos = [], nor = [], col = [], c = new THREE.Color(), d = new THREE.Color();
  const TOP = 0x5f7734, TURF = 0x6c8040, MUD = 0x5d5138, WET = 0x37352a;
  // the ground: [how far out, height, colour] from the wall down into the water
  const section = level < 2 ? [[0, -0.45, TOP], [0.5, -0.56, TURF], [0.84, -0.86, TOP], [1, -1.17, MUD], [1.16, -1.9, WET]] : [[0, -0.45, TOP], [0.84, -0.8, TURF], [1.1, -1.7, MUD]];
  const n = [14, 10, 5][level], rows = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1, w = wide(t);
    rows.push(section.map(([out, y, hex]) => ({ p: [w * out, y, t * 17], c: c.set(hex).multiplyScalar(0.82 + 0.36 * rng()).toArray() })));
  }
  const add = (v, normal, colour) => { pos.push(...v); nor.push(...normal); col.push(...colour); };
  for (let i = 0; i < n; i++) for (let j = 0; j < section.length - 1; j++) {
    const a = rows[i][j], b = rows[i][j + 1], e = rows[i + 1][j + 1], f = rows[i + 1][j], lean = j / section.length;
    for (const v of [a, f, e, a, e, b]) add(v.p, [lean * 0.6, 1 - 0.3 * lean, 0], v.c);
  }
  /** Where t along the bank and a share of its width out is. */
  const spot = (t, out) => [wide(t) * out, out < 0.84 ? -0.45 - 0.4 * out : -0.86 - (out - 0.84) * 2.2, t * 17];
  // shrubs: along the wall, where they show from the street, and in clumps down the bank
  const shrub = (x, y, z, r, tall, hex) => {
    const g = new THREE.IcosahedronGeometry(1, level ? 0 : 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [a, b, e] = [p.getX(i), p.getY(i), p.getZ(i)], rough = 1 + 0.17 * Math.sin(a * 7.3 + x) * Math.cos(e * 6.1 + z) + 0.1 * Math.sin(b * 9 + e * 8);
      add([x + a * r * rough, y + (b * 0.62 + 0.3) * tall * rough, z + e * r * rough], [a * 0.8, b * 0.8 + 0.35, e * 0.8], c.set(0x2c4220).lerp(d.set(hex), Math.min(1, Math.max(0, 0.5 + 0.55 * b))).multiplyScalar(0.88 + 0.24 * Math.abs(Math.sin(a * 31 + e * 17))).toArray());
    }
  };
  const leaves = [0x6d8a3e, 0x5d7c3a, 0x809447, 0x547438];
  for (let i = 0; i < 9; i++) {
    const t = -0.86 + (i / 8) * 1.72 + (rng() - 0.5) * 0.12, r = 0.75 + rng() * 0.6, wall = i % 3 !== 1, tall = r * (1 + rng() * 0.35), [x, y, z] = spot(t, wall ? 0 : 0.45 + rng() * 0.35);
    const hex = i === 4 ? 0x9c4878 : leaves[Math.floor(rng() * 4)]; // one of them in flower
    if (level < 2 || i % 3 === 0) shrub(Math.max(x, r + 0.1), y, z, level === 2 ? r * 1.5 : r, tall, hex);
  }
  // reeds along the water's edge, in clumps that leave gaps to see the water through
  if (level < 2) for (let i = 0; i < 9; i++) {
    const t0 = -0.92 + (i / 8) * 1.84 + (rng() - 0.5) * 0.1, blades = level ? 6 : 16;
    for (let k = 0; k < blades; k++) {
      const [x, , z] = spot(Math.max(-1, Math.min(1, t0 + (rng() - 0.5) * 0.09)), 0.95 + rng() * 0.16), a = rng() * 6.283, h = 1.1 + rng() * 1.1, w = level ? 0.13 : 0.055, bend = h * (0.12 + 0.25 * rng());
      const u = [Math.cos(a) * w, 0, Math.sin(a) * w], tip = [x - Math.sin(a) * bend, -1.3 + h, z + Math.cos(a) * bend], l = [x - u[0], -1.35, z - u[2]], r = [x + u[0], -1.35, z + u[2]];
      const low = c.set(0x45562a).toArray(), high = d.set(k % 5 ? 0x8b9a4c : 0xa08a52).toArray();
      for (const [p, q] of [[l, r], [r, l]]) { add(p, [0.3, 0.9, 0], low); add(q, [0.3, 0.9, 0], low); add(tip, [0.3, 0.9, 0], high); }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  if (!level) return g;
  // from here on the trees are part of the same shape, on plain stems
  const parts = [g];
  for (const [i, tree] of trees.entries()) {
    parts.push(crownOf(kit, tree, i, level === 1 ? 'far' : 'speck'));
    const stem = solid(new THREE.CylinderGeometry(0.2, 0.36, 4.6, 5, 1, true).translate(0, 2.3, 0), 0x544c43);
    parts.push(stem.applyMatrix4(standing(tree, i)));
  }
  return mergeGeometries(parts, false);
}
const standing = ([x, z, s], i) => matrix(x, -0.75, z, s * 1.05, s, s * 1.05, 1 + i * 2.4);

/** A crown from the city's own trees, set in its place on the bank and in its own green. */
function crownOf(kit, tree, i, shape) {
  const g = kit.species[tree[3]][shape].clone().applyMatrix4(standing(tree, i)), a = g.attributes.color, tint = kit.greens[tree[3]][i * 3];
  for (let k = 0; k < a.count; k++) a.setXYZ(k, a.getX(k) * tint.r, a.getY(k) * tint.g, a.getZ(k) * tint.b);
  if (shape !== 'near') g.deleteAttribute('uv');
  return g;
}

/** The green banks, instanced: leafy near the player, one plain shape further off, and none past 1300 m. */
function plantShores(parent, city, { minX, maxX, lines }) {
  const kit = treeKit(), SIZE = 208, lots = SHORES.map(() => []);
  const tints = [0xffffff, 0xf0f4e2, 0xf6ead0, 0xe2ecd8].map((c) => new THREE.Color(c));
  for (let k = 0; k < lines.length - 1; k++) for (const [wall, s] of [[minX, 1], [maxX, -1]]) {
    const short = shortBank(k, s), z = (lines[k] + lines[k + 1]) / 2 - stepsAt(k, s) * (short ? 13.7 : 18), long = short ? 0.75 : 0.99, out = 0.92 + ((k * 7 + s) % 5) * 0.035;
    const n = Math.abs(Math.floor(z / SIZE)) % 2; // one shape to a tile, so that each tile is a single draw
    lots[n].push({ x: wall, z, matrix: matrix(wall, 0, z, out, 1, long, s > 0 ? 0 : Math.PI), color: tints[(k * 3 + (s > 0 ? 0 : 1)) % 4] });
    for (const [tx, tz, size] of SHORES[n].trees) city.solids.tree(wall + s * tx * out, z + s * tz * long, size);
  }
  const banks = SHORES.map((shore, n) => {
    const near = (shape) => mergeGeometries(shore.trees.map((tree, i) => (shape === 'near' ? crownOf(kit, tree, i, shape) : kit.species[tree[3]].trunk.clone().applyMatrix4(standing(tree, i)))), false);
    return new Tiled(parent, lots[n], [
      { geometry: shoreGeometry(shore, 0, kit, 61 + n), material: kit.farMat, to: 90, shadow: true },
      { geometry: near('near'), material: kit.species[0].leaf, to: 90, shadow: true },
      { geometry: near('trunk'), material: kit.species[0].bark, to: 90, shadow: true },
      { geometry: shoreGeometry(shore, 1, kit, 61 + n), material: kit.farMat, from: 90, to: 320, shadow: false },
      { geometry: shoreGeometry(shore, 2, kit, 61 + n), material: kit.farMat, from: 320, to: 1300, join: 8 },
    ], SIZE);
  });
  city.architecture.push(...banks); // which the city updates as the player goes
}

// Where along a bridge, and on which side, its lamps stand; they fall between the street lamps.
const LAMPS = [[18, 1], [-18, -1]];
const BOWS = [-17.4, 0.6], BOW = 16.8, HANGERS = 7; // where the bowstrings start, how far they reach, and their bays
/** The middle of a bowstring's rib, u from 0 to 1 along it, for the one starting at x0. */
const bow = (rise, x0, u) => [x0 + BOW * u, rise(x0 + BOW * u) + 0.45 + 16.4 * u * (1 - u)];

const YELLOW = 0xa8740c, BLACK = 0x1e1d1b, LAMP = 0x4a4d4e;
// each kind of bridge in colours of its own: rails and trim, its sides, its underside, its piers, and the kerb
const LOOKS = [
  { trim: 0x617269, side: 0x55665e, under: 0x39443f, pile: 0x6c6961, kerb: [0x97928a, BLACK] },
  { trim: 0x77736b, side: 0x6c6962, under: 0x4f4d48, pile: 0x625f58, kerb: [YELLOW, BLACK] },
  { trim: 0x887660, side: 0x7b4e3d, under: 0x54453a, pile: 0x6a5b4c, kerb: [0x8f897e, BLACK] },
  { trim: 0x878c8d, side: 0x757a7b, under: 0x585c5e, pile: 0x6b6b67, kerb: [YELLOW, BLACK] },
];

/** An upright block of any plan, [x, z] points in order, without its underside. `hexes` are bands from the foot up. */
function pillar(plan, y0, y1, hexes, grow = 1) {
  const parts = [], h = (y1 - y0) / hexes.length, at = ([x, z], y) => { const k = 1 + ((grow - 1) * (y - y0)) / (y1 - y0); return [x * k, y, z * k]; };
  const mid = plan.reduce(([a, b], [x, z]) => [a + x / plan.length, b + z / plan.length], [0, 0]);
  hexes.forEach((hex, i) => plan.forEach((a, k) => {
    const b = plan[(k + 1) % plan.length], lo = y0 + i * h, out = [a[0] + b[0] - 2 * mid[0], 0, a[1] + b[1] - 2 * mid[1]];
    parts.push(quad(hex, out, at(a, lo), at(b, lo), at(b, lo + h), at(a, lo + h)));
  }));
  const lid = new THREE.BufferGeometry(), v = [];
  for (let k = 1; k < plan.length - 1; k++) v.push(...at(plan[0], y1), ...at(plan[k + 1], y1), ...at(plan[k], y1));
  // plans may run either way round; the lid always looks up
  if (new THREE.Vector3(v[3] - v[0], 0, v[5] - v[2]).cross(new THREE.Vector3(v[6] - v[0], 0, v[8] - v[2])).y < 0) for (let i = 0; i < v.length; i += 9) for (let c = 0; c < 3; c++) [v[i + 3 + c], v[i + 6 + c]] = [v[i + 6 + c], v[i + 3 + c]];
  lid.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  lid.computeVertexNormals();
  parts.push(solid(lid, hexes[hexes.length - 1]));
  return parts;
}
const oblong = (w, d, x = 0, z = 0) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];

/**
 * Everything of a painted steel girder bridge, a concrete slab, a brick arch and a pair of bowstring arches,
 * each in one piece for one line. The first two are slim, with open rails, so that the river shows past them.
 * No soffit hangs lower over the boats, 4.8 to 11.2 either side of the middle, than 0.7 below the road.
 */
function bridgeKinds({ cx, half, edge, rise }) {
  const kinds = [[], [], [], []], [steel, slab, arch, bows] = kinds, piers = [-31, -18, 0, 18, 31];
  const steps = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const joined = (...lists) => [...new Set(lists.flat().map((x) => Math.round(x * 1000) / 1000))].filter((x) => Math.abs(x) <= half).sort((a, b) => a - b);
  const ramp = steps(half - 20, half, 7), along = joined(ramp, ramp.map((x) => -x));
  // a sheet running along the bridge between two lines, each [y above the road, z] or a function of x giving that
  const sheet = (parts, hex, out, xs, lo, hi) => {
    const at = (x, p) => { const [y, z] = typeof p === 'function' ? p(x) : p; return [cx + x, rise(cx + x) + y, z]; };
    for (let i = 0; i < xs.length - 1; i++) {
      parts.push(quad(typeof hex === 'function' ? hex(i, xs[i]) : hex, out, at(xs[i], lo), at(xs[i + 1], lo), at(xs[i + 1], hi), at(xs[i], hi)));
    }
  };
  const flank = (s) => [0, 0, s], UP = [0, 1, 0], DOWN = [0, -1, 0];
  const post = (parts, hex, x, z, w, d, y0, y1) => { const y = rise(cx + x); for (const p of upright(hex, cx + x, z, w, d, y + y0, y + y1)) parts.push(p); };
  const upright = (hex, x, z, w, d, y0, y1) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, k]) => (i
    ? quad(hex, [i, 0, 0], [x + (i * w) / 2, y0, z - d / 2], [x + (i * w) / 2, y0, z + d / 2], [x + (i * w) / 2, y1, z + d / 2], [x + (i * w) / 2, y1, z - d / 2])
    : quad(hex, [0, 0, k], [x - w / 2, y0, z + (k * d) / 2], [x + w / 2, y0, z + (k * d) / 2], [x + w / 2, y1, z + (k * d) / 2], [x - w / 2, y1, z + (k * d) / 2])));

  // how far each kind reaches out past the road's edge
  const face = [edge + 0.02, edge + 0.05, edge + 0.1, edge + 0.6], kerb = steps(-half, half, 40);
  kinds.forEach((parts, n) => {
    const { trim, side, under, kerb: bands } = LOOKS[n], slim = n < 2, thick = slim ? 0.055 : 0.15, low = slim ? 1.06 : 0.98;
    for (const s of [-1, 1]) {
      const rail = s * (edge - 0.3);
      // a kerb in two colours, the footing of the railing behind it, and the hand rail on top
      sheet(parts, (i) => bands[i % 2], flank(-s), kerb, [-0.06, s * (edge - 0.55)], [0.25, s * (edge - 0.55)]);
      sheet(parts, side, UP, along, [0.25, s * (edge - 0.55)], [0.25, s * face[n]]);
      for (const k of [-1, 1]) sheet(parts, trim, flank(k), along, [low, rail + k * thick], [1.15, rail + k * thick]);
      sheet(parts, trim, UP, along, [1.15, rail - thick], [1.15, rail + thick]);
      if (!slim) {
        sheet(parts, under, DOWN, along, [0.98, rail - 0.15], [0.98, rail + 0.15]);
        for (const x of [-27, -18, -9, 0, 9, 18, 27]) parts.push(...pillar(oblong(0.5, 0.46, cx + x, rail), rise(cx + x) + 0.2, rise(cx + x) + 1.27, [trim]));
      }
      // posts in the same two colours at both ends
      for (const x of [0.45 - half, half - 0.45]) parts.push(...pillar(oblong(0.6, 0.6, cx + x, rail), -0.05, 1.35, [bands[1], bands[0], bands[1], bands[0]]));
    }
    for (const [x, s] of LAMPS) {
      const y = rise(cx + x) + 1.2, z = s * (edge - 0.2);
      parts.push(solid(new THREE.CylinderGeometry(0.045, 0.085, 5.5, 5, 1, true).translate(cx + x, y + 2.75, z), LAMP));
      parts.push(rod([cx + x, y + 5.45, z], [cx + x, y + 5.6, z - s * 1], 0.06, LAMP), solid(block(0.34, 0.12, 0.85, cx + x, y + 5.55, z - s * 1.35), LAMP));
    }
  });

  // railings: slender bars on the steel, rails between posts on the slab, piers of brick on the arches, bars on the bowstrings
  for (const s of [-1, 1]) {
    const rail = s * (edge - 0.3);
    const bars = (parts, hex, heights, tall, thin) => { for (const y of heights) for (const k of [-1, 1]) sheet(parts, hex, flank(k), along, [y, rail + k * thin], [y + tall, rail + k * thin]); };
    for (let x = 3 - half; x < half - 1; x += 3) post(steel, LOOKS[0].trim, x, rail, 0.09, 0.09, 0.25, 1.08);
    bars(steel, LOOKS[0].trim, [0.5, 0.78], 0.05, 0.025);
    for (let x = 2.5 - half; x < half - 1; x += 2.5) post(slab, LOOKS[1].trim, x, rail, 0.16, 0.14, 0.25, 1.08);
    bars(slab, LOOKS[1].trim, [0.62], 0.1, 0.04);
    for (let x = 1.5 - half; x < half - 1; x += 1.5) if (Math.abs(x / 9 - Math.round(x / 9)) > 0.04) post(arch, LOOKS[2].side, x, rail, 0.42, 0.2, 0.25, 0.98);
    for (let x = 2 - half; x < half - 1; x += 2) post(bows, LOOKS[3].trim, x, rail, 0.2, 0.2, 0.25, 0.98);
    bars(bows, LOOKS[3].trim, [0.42, 0.7], 0.12, 0.05);
  }

  // --- arches: the soffit comes down to each pier in a quarter of an ellipse
  const feet = [[-31, -1, 3.5, 0.7], [-31, 1, 5, 1.1], [-18, -1, 5, 1.9], [-18, 1, 5, 1.9], [0, -1, 2.7, 1.9], [0, 1, 2.7, 1.9], [18, -1, 5, 1.9], [18, 1, 5, 1.9], [31, -1, 5, 1.1], [31, 1, 3.5, 0.7]];
  const drop = (x) => feet.reduce((d, [px, side, reach, deep]) => {
    const off = (x - px) * side - 1.5; // out from the pier's face
    return off < -1.5 - 1e-6 || off >= reach ? d : Math.max(d, deep * (1 - Math.sqrt(1 - Math.min(1, 1 - Math.max(0, off) / reach) ** 2)));
  }, 0);
  const curve = joined(along, piers, feet.flatMap(([px, side, reach]) => [0, 12, 26, 42, 60, 90].map((a) => px + side * (1.5 + reach * (1 - Math.cos((a * Math.PI) / 180))))));
  const soffit = (z, up = 0) => (x) => [-0.7 - drop(x) + up, z];
  sheet(arch, LOOKS[2].under, DOWN, curve, soffit(-edge + 0.1), soffit(edge - 0.1));
  const spans = [[-half, -32.5], [-29.5, -19.5], [-16.5, -1.5], [1.5, 16.5], [19.5, 29.5], [32.5, half]];
  for (const s of [-1, 1]) {
    sheet(arch, LOOKS[2].side, flank(s), curve, soffit(s * (edge - 0.1)), [-0.1, s * (edge - 0.1)]);
    sheet(arch, LOOKS[2].trim, flank(s), along, [-0.14, s * face[0]], [0.25, s * face[0]]);
    sheet(arch, LOOKS[2].under, DOWN, along, [-0.14, s * (edge - 0.1)], [-0.14, s * face[0]]);
    // the ring stands a little proud of the wall above it
    for (const [from, to] of spans) {
      const xs = curve.filter((x) => x >= from - 1e-3 && x <= to + 1e-3);
      sheet(arch, LOOKS[2].trim, flank(s), xs, soffit(s * (edge + 0.04)), soffit(s * (edge + 0.04), 0.42));
      sheet(arch, LOOKS[2].under, DOWN, xs, soffit(s * (edge - 0.1)), soffit(s * (edge + 0.04)));
    }
    for (const x of piers) arch.push(...pillar(oblong(1.5, 0.5, cx + x, s * edge), rise(cx + x) - 0.75 - drop(x), rise(cx + x) + 0.3, [LOOKS[2].side]));
  }

  // --- painted steel: a thin deck on four plate girders set back in its shade
  sheet(steel, LOOKS[0].under, DOWN, along, [-0.16, -face[0]], [-0.16, face[0]]);
  for (const s of [-1, 1]) {
    sheet(steel, LOOKS[0].side, flank(s), along, [-0.16, s * face[0]], [0.25, s * face[0]]);
    for (const [z, hex] of [[10.2, LOOKS[0].side], [3.6, LOOKS[0].under]]) {
      for (const k of [-1, 1]) sheet(steel, k > 0 ? hex : LOOKS[0].under, flank(s * k), along, [-0.68, s * z + s * k * 0.17], [-0.16, s * z + s * k * 0.17]);
      sheet(steel, LOOKS[0].under, DOWN, along, [-0.68, s * z - 0.17], [-0.68, s * z + 0.17]);
    }
  }

  // --- concrete slab: thin wings and sloping webs to a flat belly
  sheet(slab, LOOKS[1].under, DOWN, along, [-0.64, -8], [-0.64, 8]);
  for (const s of [-1, 1]) {
    sheet(slab, LOOKS[1].side, flank(s), along, [-0.17, s * face[1]], [0.25, s * face[1]]);
    sheet(slab, LOOKS[1].under, DOWN, along, [-0.17, s * face[1]], [-0.32, s * 9.7]);
    sheet(slab, LOOKS[1].side, [0, -0.2, s], along, [-0.64, s * 8], [-0.32, s * 9.7]);
  }

  // --- bowstrings: a slab on cross beams, hung from two low arches a side between the middle piers
  sheet(bows, LOOKS[3].under, DOWN, along, [-0.45, 0.2 - edge], [-0.45, edge - 0.2]);
  for (let x = -37.2; x < 38; x += 2.4) {
    const y = rise(cx + x), z = edge - 0.2, foot = (i) => [[cx + x + i * 0.17, y - 0.69, -z], [cx + x + i * 0.17, y - 0.69, z]];
    bows.push(quad(LOOKS[3].under, DOWN, foot(-1)[0], foot(1)[0], foot(1)[1], foot(-1)[1]));
    for (const i of [-1, 1]) bows.push(quad(LOOKS[3].under, [i, 0, 0], ...foot(i), [cx + x + i * 0.17, y - 0.44, z], [cx + x + i * 0.17, y - 0.44, -z]));
  }
  for (const s of [-1, 1]) {
    const z = s * (edge + 0.3);
    sheet(bows, LOOKS[3].side, flank(s), along, [-0.7, s * face[3]], [0.25, s * face[3]]);
    sheet(bows, LOOKS[3].under, DOWN, along, [-0.7, s * (edge - 0.2)], [-0.7, s * face[3]]);
    sheet(bows, LOOKS[3].under, flank(-s), along, [-0.7, s * (edge - 0.2)], [-0.45, s * (edge - 0.2)]);
    for (const x0 of BOWS) {
      const n = 10, at = (i, up, dz) => {
        const u = i / n, [x, y] = bow(rise, cx + x0, u), lean = Math.atan((16.4 / BOW) * (1 - 2 * u)), t = 0.3 + 0.08 * Math.abs(1 - 2 * u);
        return [x - Math.sin(lean) * up * t, y + Math.cos(lean) * up * t, z + dz * 0.28];
      };
      for (let i = 0; i < n; i++) {
        for (const k of [-1, 1]) {
          bows.push(quad(LOOKS[3].trim, flank(k), at(i, -1, k), at(i + 1, -1, k), at(i + 1, 1, k), at(i, 1, k)));
          bows.push(quad(k > 0 ? LOOKS[3].trim : LOOKS[3].under, [0, k, 0], at(i, k, -1), at(i + 1, k, -1), at(i + 1, k, 1), at(i, k, 1)));
        }
      }
      for (let i = 1; i < HANGERS; i++) { const [x, y] = bow(rise, cx + x0, i / HANGERS); post(bows, LOOKS[3].trim, x - cx, z, 0.24, 0.3, 0.25, y - rise(x) - 0.2); }
    }
    for (const x of [-18, 0, 18]) bows.push(...pillar(oblong(1.5, 0.75, cx + x, z), rise(cx + x) + 0.2, rise(cx + x) + 1.45, [LOOKS[3].side]));
  }

  // --- piers on low footings: two round columns under the steel, a slim blade under the slab, walls under the arches
  const round = (w, long) => [-1, 1].flatMap((s) => steps(0, Math.PI, 6).map((a) => [s * w * Math.cos(a), s * (long - w + w * Math.sin(a))]));
  const blade = [[-0.8, -8], [0, -9.2], [0.8, -8], [0.8, 8], [0, 9.2], [-0.8, 8]];
  const column = (s) => steps(0, Math.PI * 2, 8).slice(0, 8).map((a) => [0.72 * Math.cos(a), s * 7 + 0.72 * Math.sin(a)]);
  const shift = (plan, x) => plan.map(([a, z]) => [cx + x + a, z]);
  for (const x of piers) {
    const y = rise(cx + x) - 0.7, spring = y - drop(x), put = (n, plan, y0, y1, hex = LOOKS[n].pile) => kinds[n].push(...pillar(plan, y0, y1, [hex]));
    for (let n = 1; n < 4; n++) put(n, oblong(n === 1 ? 2.8 : 4.2, 21, cx + x, 0), -3, -1.45); // under water
    for (const s of [-1, 1]) { put(0, oblong(2.8, 4, cx + x, s * 7), -3, -1.45); put(0, shift(column(s), x), -3, y - 0.4); }
    put(0, oblong(1.4, 19, cx + x, 0), y - 0.45, y + 0.04);
    put(1, shift(blade, x), -3, y + 0.09);
    put(2, shift(round(1.5, 10.7), x), -3, spring + 0.03);
    put(2, shift(round(1.66, 10.86), x), spring - 0.3, spring + 0.02, LOOKS[2].trim); // a string course where they spring
    put(3, shift(round(1.1, 10.5), x), -3, y + 0.03);
    put(3, oblong(2.4, 23.4, cx + x, 0), y - 0.45, y + 0.04, LOOKS[3].side);
  }
  return kinds;
}

/** An eight-sided bastion against the parapet, with a coping and a low capped pier. Its road level is y = 0. */
function bastion(edge) {
  const z = edge + 0.8, eight = (k) => [[-2.3, -0.9], [-1.4, -1.7], [1.4, -1.7], [2.3, -0.9], [2.3, 0.8], [1.4, 1.7], [-1.4, 1.7], [-2.3, 0.8]].map(([x, d]) => [x * k, d * k]);
  const { trim, side, pile } = LOOKS[2], at = (parts) => parts.map((g) => g.translate(0, 0, z));
  const plinth = (plan, y0, y1, hex) => pillar(plan.map(([x, d]) => [x, Math.max(d, -0.8)]), y0, y1, [hex]);
  return [
    ...at(pillar(eight(1), -4.5, -0.7, [pile])), ...at(plinth(eight(1), -0.7, 0.95, side)), ...at(plinth(eight(1.06), 0.95, 1.15, trim)),
    ...[pillar(oblong(1.1, 1.1), 1.15, 1.95, [side]), pillar(oblong(1.3, 1.3), 1.95, 2.12, [trim]), pillar(oblong(1.1, 1.1), 2.12, 2.5, [trim], 0.3)].flat().map((g) => g.translate(0, 0, edge + 1.25)),
  ];
}

export function buildClockTower(parent, city, x, z) {
  const stone = std(0xb7a184);
  const body = new THREE.Mesh(new THREE.BoxGeometry(16, 96, 16), stone);
  body.position.set(x, 48, z); body.castShadow = body.receiveShadow = true; parent.add(body);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(20, 16, 20), stone);
  crown.position.set(x, 104, z); crown.castShadow = true; parent.add(crown);
  const spike = new THREE.Mesh(new THREE.ConeGeometry(14, 34, 4).rotateY(Math.PI / 4), std(0x2f5a52, { metalness: 0.5, roughness: 0.5 }));
  spike.position.set(x, 129, z); parent.add(spike);
  const face = basic(0xfff0c8, 1.7), hand = new THREE.MeshBasicMaterial({ color: 0x1a120a });
  for (let k = 0; k < 4; k++) {
    const side = new THREE.Group();
    side.position.set(x, 104, z); side.rotation.y = k * Math.PI / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(6, 32), face); dial.position.z = 10.1;
    const hour = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 3.4).translate(0, 1.4, 0), hand); hour.position.z = 10.2; hour.rotation.z = 1.0;
    const minute = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2).translate(0, 2.3, 0), hand); minute.position.z = 10.25; minute.rotation.z = -0.5;
    side.add(dial, hour, minute); parent.add(side);
  }
  city.addBox(x - 8, x + 8, z - 8, z + 8, 0, 96);
  city.addBox(x - 10, x + 10, z - 10, z + 10, 96, 112);
  city.addBox(x - 4, x + 4, z - 4, z + 4, 112, 146);
}

export function buildStadium(parent, city, x, z) {
  const R = 110;
  // the bowl: a lathed section from the outer wall up over the raked seating to the pitch
  const profile = [[R, 0], [R + 4, 30], [R - 6, 32], [R - 34, 8], [R - 42, 1]].map(([r, y]) => new THREE.Vector2(r, y));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), std(0x8e97a3, { side: THREE.DoubleSide }));
  bowl.position.set(x, 0, z); bowl.scale.z = 0.8; bowl.castShadow = bowl.receiveShadow = true; parent.add(bowl);
  const pitch = new THREE.Mesh(new THREE.CircleGeometry(R - 41, 48).rotateX(-Math.PI / 2), std(0x2f7a3c));
  pitch.position.set(x, 0.1, z); pitch.scale.z = 0.8; pitch.receiveShadow = true; parent.add(pitch);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 2, 0.7, 6, 96).rotateX(Math.PI / 2), basic(0x3fe0ff, 2.4));
  rim.position.set(x, 32, z); rim.scale.z = 0.8; parent.add(rim);
  const steel = std(0x6b727c, { metalness: 0.6, roughness: 0.4 }), flood = basic(0xeaf6ff, 2.6);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const px = x + Math.cos(a) * (R + 16), pz = z + Math.sin(a) * (R + 16) * 0.8;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 66, 8), steel);
    mast.position.set(px, 33, pz); mast.castShadow = true; parent.add(mast);
    const bank = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 1.2), flood);
    bank.position.set(px, 69, pz); bank.lookAt(x, 0, z); parent.add(bank);
    city.addBox(px - 1.6, px + 1.6, pz - 1.6, pz + 1.6, 0, 72);
  }
  // collision: the stands as a ring of blocks, leaving the pitch open to land on
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    const px = x + Math.cos(a) * (R - 32), pz = z + Math.sin(a) * (R - 32) * 0.8;
    city.addBox(px - 7, px + 7, pz - 6, pz + 6, 0, 10);
  }
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    const px = x + Math.cos(a) * (R - 12), pz = z + Math.sin(a) * (R - 12) * 0.8;
    city.addBox(px - 11, px + 11, pz - 9, pz + 9, 0, 24);
  }
}

export function buildHarbour(parent, city, { shore, half }) {
  const yellow = std(0xd99a21, { metalness: 0.4, roughness: 0.5 });
  const parts = [];
  for (let z = -half + 160; z < half; z += 330) {
    if (Math.abs(z) < 90) continue; // keep the pier clear
    const x = shore - 26;
    for (const dx of [-12, 12]) for (const dz of [-9, 9]) parts.push([matrix(x + dx, 0, z + dz, 1.8, 46, 1.8)]);
    parts.push([matrix(x, 46, z, 30, 4, 22)]);
    parts.push([matrix(x + 24, 50, z, 76, 2.6, 3)]);       // jib out over the water
    parts.push([matrix(x - 6, 50, z, 10, 9, 8)]);           // cab
    parts.push([matrix(x + 52, 26, z, 0.3, 24, 0.3)]);      // hoist
    city.addBox(x - 15, x + 15, z - 11, z + 11, 44, 56);
    for (const dx of [-12, 12]) city.addBox(x + dx - 1, x + dx + 1, z - 10, z + 10, 0, 46);
    city.addBox(x + 15, x + 62, z - 2, z + 2, 50, 53);
  }
  instances(parent, unitBox(), yellow, parts);

  const lx = shore + 330, lz = 640;
  buildPier(parent, shore);
  buildSeaWall(parent, { shore, half, jettyZ: lz });
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(330, 3, 12), weathered(0x77736a));
  jetty.position.set(shore + 165, -0.2, lz); parent.add(jetty);
  city.addBox(shore, lx, lz - 6, lz + 6, -2, 1.3);
  const colors = [0xe8e6e0, 0xb23a2e];
  for (let k = 0; k < 6; k++) {
    const r = 9 - k * 0.7;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.7, r, 9, 20), std(colors[k % 2]));
    ring.position.set(lx, 5.5 + k * 9, lz); ring.castShadow = true; parent.add(ring);
  }
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), basic(0xfff2c0, 3.2));
  lantern.position.set(lx, 60, lz); parent.add(lantern);
  city.addBox(lx - 8, lx + 8, lz - 8, lz + 8, 0, 64);
}

/** Timber decking, piles, fenders and lamp ironwork over the plain pier slab built by the city. */
function buildPier(parent, shore) {
  const rng = mulberry32(31);
  const LENGTH = 340, TOP = 2;
  const timber = weathered(0xffffff, { roughness: 0.9 }), dark = weathered(0x3a2b1f), pile = weathered(0x59422e);
  const iron = std(0x23282c, { metalness: 0.65, roughness: 0.45 });
  const tones = [0x80684e, 0x6e5942, 0x8d765a, 0x5f4c3a, 0x776350].map((c) => new THREE.Color(c));
  const planks = [], beams = [];
  for (let x = shore; x < shore + LENGTH - 0.6; x += 0.75) {
    const cut = -5 + rng() * 10;
    for (const [z0, z1] of [[-13.6, cut], [cut + 0.05, 13.6]]) {
      planks.push([matrix(x + 0.36, TOP - 0.04, (z0 + z1) / 2, 0.68, 0.08 + rng() * 0.02, z1 - z0), tones[Math.floor(rng() * tones.length)]]);
    }
  }
  const unit = unitBox();
  instances(parent, unit, timber, planks, false);
  beams.push([matrix(shore + LENGTH / 2, TOP - 0.05, 0, LENGTH, 0.06, 27.2)]); // shows dark between the planks
  for (const s of [-1, 1]) {
    // edge beam, kerb and a rubbing strake down each side
    beams.push([matrix(shore + LENGTH / 2, 1.45, s * 14.05, LENGTH, 0.65, 0.4)]);
    beams.push([matrix(shore + LENGTH / 2, TOP + 0.05, s * 13.75, LENGTH, 0.3, 0.3)]);
    beams.push([matrix(shore + LENGTH / 2, 0.35, s * 14.05, LENGTH, 0.35, 0.25)]);
  }
  beams.push([matrix(shore + LENGTH + 0.1, 0.6, 0, 0.4, 1.5, 28.4)]);
  // one waling just over the water ties the outer legs together
  for (const s of [-1, 1]) beams.push([matrix(shore + LENGTH / 2, -0.55, s * 14.1, LENGTH - 8, 0.3, 0.3)]);

  const piles = [], bollards = [];
  for (let x = shore + 8; x < shore + LENGTH; x += 8) {
    for (const z of [-5, 5]) piles.push([matrix(x, -4, z)]);
    // the outer legs are tarred timber, standing proud of the sides from the water (at -1.2) to
    // the edge beam: tucked under the deck they were lost in its shadow, and it seemed to hang
    for (const s of [-1, 1]) piles.push([matrix(x, -4, s * 14.1, 1.05, 1.3, 1.05)]);
    beams.push([matrix(x, -0.45, 0, 0.7, 0.55, 28.2)]);
    if ((x - shore) % 16 === 8) for (const s of [-1, 1]) bollards.push([matrix(x, TOP, s * 13)]);
  }
  instances(parent, unit, dark, beams);
  instances(parent, new THREE.CylinderGeometry(0.42, 0.5, 4.2, 10).translate(0, 2.1, 0), pile, piles);
  instances(parent, mergeGeometries([
    new THREE.CylinderGeometry(0.2, 0.28, 0.6, 10).translate(0, 0.3, 0),
    new THREE.CylinderGeometry(0.34, 0.3, 0.18, 10).translate(0, 0.66, 0),
  ]), iron, bollards);

  // lamp standards around the city's poles and globes: column, collar, cage, cap and finial
  const post = [
    new THREE.CylinderGeometry(0.5, 0.62, 0.5, 8).translate(0, 0.25, 0),
    new THREE.CylinderGeometry(0.19, 0.34, 2.9, 8).translate(0, 1.9, 0),
    new THREE.CylinderGeometry(0.42, 0.2, 0.35, 8).translate(0, 3.25, 0),
    new THREE.TorusGeometry(0.83, 0.045, 4, 16).rotateX(Math.PI / 2).translate(0, 4, 0),
    new THREE.ConeGeometry(1.05, 0.55, 8).translate(0, 4.93, 0),
    new THREE.SphereGeometry(0.14, 8, 6).translate(0, 5.3, 0),
    block(1.5, 0.09, 0.09, 0, 2.7, 0),
  ];
  for (let k = 0; k < 4; k++) {
    post.push(new THREE.TorusGeometry(0.83, 0.03, 4, 12, Math.PI).rotateZ(-Math.PI / 2).rotateY((k * Math.PI) / 2).translate(0, 4, 0));
  }
  const stands = [];
  for (let x = shore + 20; x < shore + LENGTH; x += 30) for (const s of [-1, 1]) stands.push([matrix(x, TOP, s * 12)]);
  instances(parent, mergeGeometries(post), iron, stands);

  // A-frames and an axle to hold up the city's big wheel
  const hub = shore + LENGTH - 60, legs = [];
  for (const dx of [-3.2, 3.2]) {
    for (const z of [-13, 13]) {
      legs.push(new THREE.CylinderGeometry(0.55, 0.85, Math.hypot(42, z), 10).rotateX(Math.atan2(-z, 42)).translate(hub + dx, TOP + 21, z / 2));
      legs.push(block(2, 0.9, 2.6, hub + dx, TOP + 0.45, z));
    }
    legs.push(block(0.5, 0.5, 14, hub + dx, TOP + 20, 0));
  }
  legs.push(new THREE.CylinderGeometry(1.3, 1.3, 8, 14).rotateZ(Math.PI / 2).translate(hub, 44, 0));
  instances(parent, mergeGeometries(legs), std(0xc9cfd4, { metalness: 0.5, roughness: 0.45 }), [[new THREE.Matrix4()]]);
}

/** Coping, buttresses, hand rail, promenade paving and rock armour along the sea wall. */
function buildSeaWall(parent, { shore, half, jettyZ }) {
  const rng = mulberry32(47);
  const stone = weathered(0xaaa394), face = weathered(0x7c776c), rock = weathered(0x625f59, { flatShading: true });
  const iron = std(0x2a3034, { metalness: 0.65, roughness: 0.45 });
  const copings = [], buttresses = [], posts = [], rails = [], paving = [], rocks = [];
  const clear = (z) => Math.abs(z) > 17 && Math.abs(z - jettyZ) > 9;
  for (let z = -half - 600; z < half + 600; z += 4) {
    // the paving runs on past the pier and jetty, and its first row runs into the foot of the wall:
    // any gap there shows the dark ground beneath as a black sliver
    for (let k = 0; k < 4; k++) paving.push([matrix(shore - (k ? 4.6 + k * 2.4 : 4.35), -0.4, z, k ? 2.32 : 2.81, 0.2 + rng() * 0.012, k ? 3.92 : 4)]);
    if (!clear(z)) continue;
    copings.push([matrix(shore, 1.72, z, 6.5, 0.24, 3.94)]);
    posts.push([matrix(shore + 2.8, 1.96, z, 0.12, 1.05, 0.12)]);
    for (const y of [2.5, 2.95]) rails.push([matrix(shore + 2.8, y, z, 0.07, 0.07, 4)]);
    for (const s of [-1, 1]) buttresses.push([matrix(shore + s * 3.15, -1.6, z, 0.45, 3.32, 0.9)]);
  }
  for (let z = -half - 600; z < half + 600; z += 2.2) {
    if (!clear(z)) continue;
    for (let k = 0; k < 2; k++) {
      const r = 0.75 + rng() * 0.95;
      rocks.push([matrix(shore + 3.6 + k * 1.3 + rng() * 0.8, -1.05 - k * 0.3, z + rng(), r, r * 0.7, r * 1.1, rng() * 6)]);
    }
  }
  // boulders heaped along the foot of the lighthouse jetty
  for (let x = shore + 6; x < shore + 325; x += 1.8) {
    for (const s of [-1, 1]) {
      const r = 0.8 + rng() * 0.9;
      rocks.push([matrix(x, -1, jettyZ + s * (6.4 + rng()), r * 1.1, r * 0.75, r, rng() * 6)]);
    }
  }
  const unit = unitBox();
  instances(parent, unit, stone, copings);
  instances(parent, unit, face, buttresses, false);
  instances(parent, unit, iron, posts, false);
  instances(parent, unit, iron, rails, false);
  instances(parent, unit, face, paving, false);
  instances(parent, new THREE.IcosahedronGeometry(1, 0), rock, rocks, false);
}

// The container ship gets its own fittings over the plain hull from boats.js.
const SHIP = { cols: [-2.1, -0.7, 0.7, 2.1], width: 1.3, rows: [-2.6, 1.35, 5.3], length: 3.75, tiers: 3, beam: 6.5, lower: 2.6, funnel: [-8.35, 0.55, 5] };

/** A shipping container lying fore and aft: corrugated walls inside a darker frame, a roof if on top. */
function container(hex, x, y, z, w, h, l, topmost) {
  const parts = [], dim = new THREE.Color(hex).multiplyScalar(0.8).getHex(), frame = new THREE.Color(hex).multiplyScalar(0.55).getHex();
  const n = 2 * Math.round(l / 0.6);
  for (let i = 0; i < n; i++) {
    const z0 = z - l / 2 + (i * l) / n, z1 = z0 + l / n, d0 = (i % 2) * 0.08, d1 = 0.08 - d0, tone = i % 2 ? dim : hex;
    for (const s of [-1, 1]) {
      const a = x + s * (w / 2 - d0), b = x + s * (w / 2 - d1);
      parts.push(quad(tone, [s, 0, 0], [a, y, z0], [b, y, z1], [b, y + h, z1], [a, y + h, z0]));
    }
    if (topmost) parts.push(quad(tone, [0, 1, 0], [x - w / 2, y + h - d0, z0], [x + w / 2, y + h - d0, z0], [x + w / 2, y + h - d1, z1], [x - w / 2, y + h - d1, z1]));
  }
  for (const e of [-1, 1]) {
    const end = z + (e * l) / 2;
    parts.push(quad(dim, [0, 0, e], [x - w / 2, y, end], [x + w / 2, y, end], [x + w / 2, y + h, end], [x - w / 2, y + h, end]));
    parts.push(solid(block(w, 0.09, 0.09, x, y + h, end), frame), solid(block(0.09, 0.09, l, x + (e * w) / 2, y + h, z), frame));
    for (const s of [-1, 1]) parts.push(solid(block(0.09, h, 0.09, x + (s * w) / 2, y + h / 2, end), frame));
  }
  return parts;
}

/** Hull cross-sections { z, w: half width at deck, h: deck height, keel: half width below }, stern first. */
function sectionsOf(hull) {
  const p = hull.attributes.position, found = new Map();
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), x = Math.abs(p.getX(i)), y = p.getY(i);
    if (!found.has(z)) found.set(z, { z, w: 0, h: 0, keel: 0 });
    const section = found.get(z);
    if (y > 0) { section.w = x; section.h = y; } else section.keel = x;
  }
  return [...found.values()].sort((a, b) => a.z - b.z);
}

/** Deck plating, waterline paint and a two-bar guard rail, all following the hull. */
function hullFittings(plan) {
  const parts = [], PLATE = 0x4b5052, RAIL = 0x9a9d9c;
  const bands = [[-0.2, 0.34, 0x5c231e], [0.34, 0.47, 0xb4b0a5]];
  const flank = (c, y) => c.keel + ((c.w - c.keel) * (y + 0.5)) / (c.h + 0.5) + 0.07;
  for (let i = 0; i < plan.length - 1; i++) {
    const a = plan[i], b = plan[i + 1], wa = Math.max(0, a.w - 0.22), wb = Math.max(0, b.w - 0.22);
    parts.push(quad(PLATE, [0, 1, 0], [-wa, a.h + 0.03, a.z], [wa, a.h + 0.03, a.z], [wb, b.h + 0.03, b.z], [-wb, b.h + 0.03, b.z]));
    for (const s of [-1, 1]) {
      for (const [y0, y1, hex] of bands) parts.push(quad(hex, [s, 0, 0], [s * flank(a, y0), y0, a.z], [s * flank(b, y0), y0, b.z], [s * flank(b, y1), y1, b.z], [s * flank(a, y1), y1, a.z]));
      const at = (t, up) => [s * (a.w + (b.w - a.w) * t - 0.1), a.h + (b.h - a.h) * t + up, a.z + (b.z - a.z) * t];
      for (const up of [0.45, 0.85]) parts.push(rod(at(0, up), at(1, up), 0.06, RAIL));
      const posts = Math.max(1, Math.round((b.z - a.z) / 1.6));
      for (let k = 0; k < posts; k++) parts.push(rod(at(k / posts, 0), at(k / posts, 0.85), 0.07, RAIL));
    }
  }
  for (const [c, out] of [[plan[0], -1], [plan[plan.length - 1], 1]]) {
    const z = c.z + out * 0.04;
    for (const [y0, y1, hex] of bands) parts.push(quad(hex, [0, 0, out], [-flank(c, y0), y0, z], [flank(c, y0), y0, z], [flank(c, y1), y1, z], [-flank(c, y1), y1, z]));
    for (const up of [0.45, 0.85]) parts.push(rod([0.1 - c.w, c.h + up, c.z], [c.w - 0.1, c.h + up, c.z], 0.06, RAIL));
  }
  return parts;
}

/** Accommodation with portholes, a glazed wheelhouse on a winged bridge deck, mast and funnel. */
function bridgeHouse(deck, { beam, lower, funnel: [fz, radius, tall] }) {
  const parts = [], WHITE = 0xc9c6bb, GLASS = 0x14232f, STEEL = 0x6d7479, DARK = 0x222529;
  const add = (hex, w, h, d, x, y, z) => parts.push(solid(block(w, h, d, x, y, z), hex));
  const z = -6.4, w = beam * 0.72, floor = deck + lower;
  add(WHITE, w, lower, 2.6, 0, deck + lower / 2, z);
  for (let y = deck + 0.65; y < floor - 0.2; y += 1.15) {
    for (let k = -2; k <= 2; k++) add(GLASS, 0.3, 0.34, 2.64, k * w * 0.19, y, z);
    for (const dz of [-0.65, 0.65]) add(GLASS, w + 0.04, 0.34, 0.34, 0, y, z + dz);
  }
  add(STEEL, beam, 0.12, 2.3, 0, floor + 0.06, z);
  for (const s of [-1, 1]) add(WHITE, 0.1, 0.55, 2.3, (s * beam) / 2, floor + 0.39, z); // wing screens
  const cab = beam * 0.6;
  add(WHITE, cab, 0.35, 2, 0, floor + 0.29, z);
  add(GLASS, cab - 0.04, 0.52, 1.96, 0, floor + 0.72, z);
  add(WHITE, cab, 0.14, 2, 0, floor + 1.05, z);
  add(STEEL, cab + 0.4, 0.1, 2.4, 0, floor + 1.17, z);
  for (let k = 0; k <= 5; k++) for (const e of [-1, 1]) add(WHITE, 0.09, 0.52, 0.06, cab * (k / 5 - 0.5), floor + 0.72, z + e * 0.99);
  add(STEEL, 0.1, 0.65, 0.1, 0, floor + 1.55, z);
  add(WHITE, 1.3, 0.09, 0.2, 0, floor + 1.8, z); // radar
  for (const [r, h, y, hex] of [[radius, tall, deck + tall / 2, DARK], [radius * 1.08, tall * 0.16, deck + tall * 0.76, 0x8c3a2e]]) {
    parts.push(solid(new THREE.CylinderGeometry(r * 0.92, r, h, 12).translate(0, y, fz), hex));
  }
  return parts;
}

/** Everything on top of a cargo hull, merged into the one mesh boats.js would have drawn. */
function cargoFittings(hull, layout) {
  const plan = sectionsOf(hull), deck = plan[1].h;
  const tones = [0x7a4a3c, 0x3f5566, 0x5b6350, 0x83878a, 0x8a7350, 0x6d403d, 0xa19d92];
  const parts = [...hullFittings(plan), ...bridgeHouse(deck, layout)];
  layout.rows.forEach((z, row) => layout.cols.forEach((x, col) => {
    const high = 1 + ((row * 3 + col * 2 + 1) % layout.tiers);
    for (let k = 0; k < high; k++) {
      parts.push(...container(tones[(row * 5 + col * 2 + k * 3) % tones.length], x, deck + 0.05 + k * 1.17, z, layout.width, 1.14, layout.length, k === high - 1));
    }
  }));
  const bow = plan[plan.length - 2];
  parts.push(solid(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 10).rotateZ(Math.PI / 2).translate(0, bow.h + 0.35, bow.z - 0.6), 0x222529)); // winch
  parts.push(rod([0, bow.h, bow.z], [0, bow.h + 1.9, bow.z], 0.12, 0x6d7479)); // foremast
  return mergeGeometries(parts, false);
}

/** Boats cruising up and down the sea and the river. */
export class Boats {
  constructor(parent, { shore, riverX, half }) {
    const rng = mulberry32(12);
    const types = boatTypes();
    const paint = [0xb9b5aa, 0x9c3128, 0x24507f, 0xa87516, 0x1f2d3f, 0x2f6b55].map((c) => new THREE.Color(c));
    const workaday = [0x1f2d3f, 0x642e28, 0x2c463c, 0x34383e, 0x2b4257].map((c) => new THREE.Color(c));
    for (const [type, layout] of [[types.sea[2], SHIP]]) {
      Object.assign(type, { fittings: cargoFittings(type.hull, layout), cargo: true });
    }
    // Boats keep to lanes, one speed and direction each, spaced along it, so they never collide.
    this.boats = [];
    this.limit = half + 320;
    const lane = (x, count, speed, dir, size) => {
      const gap = (this.limit * 2) / count, start = rng() * gap;
      for (let i = 0; i < count; i++) this.boats.push({ x, scale: size(), speed: speed * dir, z: -this.limit + start + i * gap, river: x < shore });
    };
    // the river: small enough to clear the arches, one lane each way
    for (const dir of [-1, 1]) lane(riverX + dir * 8, 5, 4 + rng() * 4, dir, () => 0.7 + rng() * 0.25);
    // the sea: out beyond the end of the pier, the jetty and the lighthouse
    for (let i = 0; i < 8; i++) lane(shore + 390 + i * 42, 3, 5 + rng() * 8, i % 2 ? 1 : -1, () => 1 + rng() * 2.4);
    const large = this.boats.length;
    // Rowing boats keep to the arches next to the banks, one lane each way, wide of the piers at 18 and 31.
    // Others lie still between the bridges: out of all four lanes, or in rows along the steps.
    const small = (kind, x, z, speed = 0, turn = speed < 0) => this.boats.push({ x, z, speed, turn, kind, scale: 1, river: true, small: true });
    for (const dir of [-1, 1]) {
      const pace = dir * (1 + rng() * 0.4), gap = (this.limit * 2) / 8;
      for (let i = 0; i < 8; i++) small(0, riverX + dir * 24.5, -this.limit + 22 + i * gap + (dir > 0 ? gap / 2 : 0), pace);
    }
    const afloat = this.boats.length;
    for (let k = -6; k < 7; k++) {
      const z = k * 104 + 52, s = k % 2 ? 1 : -1; // half way between two bridges
      small(k % 4 === 0 ? 2 : 0, riverX + s * 15.5, z - 16 + rng() * 10, 0, rng() < 0.5);
      if (k % 4 === 0) small(0, riverX - s * 15.5, z - 28 + rng() * 6, 0, rng() < 0.5);
      if (k % 3 === 0) small(0, riverX, z + 8 + rng() * 10, 0, rng() < 0.5);
      for (const side of Math.abs(k) > 5 ? [] : k % 2 ? [-1] : [-1, 1]) for (let i = 0; i < 3; i++) small(i === 0 && k % 3 === 0 ? 2 : 1, riverX + side * 35.5, z + stepsAt(k + 14, -side) * (22 - i * 7.6) + rng() * 0.8, 0, rng() < 0.3);
    }
    // the foam runs from the bow, at z = 8, back 80 metres; what lies still has none
    this.wake = new THREE.InstancedMesh(new THREE.PlaneGeometry(48, 80).rotateX(-Math.PI / 2).translate(0, 0, -32), foamWakeMaterial(), afloat);
    this.wake.frustumCulled = false;
    parent.add(this.wake);
    // one tinted hull and one set of fittings per kind of boat
    const hullMat = std(0xffffff, { roughness: 0.45, side: THREE.DoubleSide });
    const fitMat = std(0xffffff, { roughness: 0.6, vertexColors: true });
    this.fleet = [...types.river, ...types.sea].map((type, t) => {
      const river = t < types.river.length;
      // alternate kinds along the lanes
      const members = this.boats.map((b, i) => ({ b, i })).filter(({ b, i }) => i < large && b.river === river && (river ? i % types.river.length === t : i % types.sea.length === t - types.river.length));
      const meshes = [new THREE.InstancedMesh(type.hull, hullMat, members.length), new THREE.InstancedMesh(type.fittings, fitMat, members.length)];
      const colours = type.cargo ? workaday : paint;
      members.forEach(({ i }, k) => meshes[0].setColorAt(k, colours[(i * 7) % colours.length]));
      for (const m of meshes) { m.frustumCulled = false; parent.add(m); }
      // how big a body each of these has
      type.hull.computeBoundingBox();
      const box = type.hull.boundingBox;
      for (const { b } of members) Object.assign(b, { hw: Math.max(box.max.x, -box.min.x) * b.scale, hl: Math.max(box.max.z, -box.min.z) * b.scale, top: -1.2 + box.max.y * b.scale });
      return { members, meshes };
    });
    const tints = [0xffffff, 0xe6d2b4, 0xcfe0d8, 0xe0c0b0].map((c) => new THREE.Color(c));
    smallBoats().forEach((geometry, kind) => {
      const members = this.boats.map((b, i) => ({ b, i })).filter(({ b }) => b.small && b.kind === kind);
      const mesh = new THREE.InstancedMesh(geometry, fitMat, members.length);
      members.forEach(({ b, i }, k) => { mesh.setColorAt(k, tints[i % 4]); Object.assign(b, { hw: kind ? 0.9 : 1.3, hl: 3.3, top: kind === 2 ? 0.8 : 0.15 }); });
      mesh.frustumCulled = false; parent.add(mesh);
      this.fleet.push({ members, meshes: [mesh] });
    });
    this.time = 0;
    this.update(0);
  }

  /** The boats close enough to (x, z) to run into. */
  near(p) {
    return this.boats.filter((b) => b.hw && Math.abs(b.x - p.x) < b.hw + 4 && Math.abs(b.z - p.z) < b.hl + 4)
      .map((b) => ({ x: b.x, z: b.z, yaw: 0, hw: b.hw, hl: b.hl, y0: -1.5, y1: b.top }));
  }

  update(dt, focus) {
    this.time += dt;
    this.boats.forEach((b, i) => {
      b.z += b.speed * dt;
      if (b.z > this.limit) b.z = -this.limit; else if (b.z < -this.limit) b.z = this.limit;
      const yaw = (b.small ? b.turn : b.speed <= 0) ? Math.PI : 0, bob = b.small ? 0.035 * Math.sin(this.time * 1.7 + i * 2.4) : 0;
      b.matrix = matrix(b.x, -1.2 + bob, b.z, b.scale, b.scale, b.scale, yaw);
      const foam = b.small ? 0.36 : b.scale; // a rowing boat is about a third as long
      if (i < this.wake.count) this.wake.setMatrixAt(i, matrix(b.x, -1.05, b.z, foam, 1, foam, yaw));
    });
    for (const { members, meshes } of this.fleet) {
      members.forEach(({ b }, k) => { for (const mesh of meshes) mesh.setMatrixAt(k, b.matrix); });
      // on Low a kind of boat is left out while all of it is far off: ships after a kilometre or so, rowing boats much sooner
      const show = !LEAN.on || !focus || members.some(({ b }) => Math.hypot(b.x - focus.x, b.z - focus.z) < (b.small ? 320 : b.river ? 700 : 1100));
      // their shadows reach as far as the ones round the player do
      const seen = !focus || members.some(({ b }) => SIGHT.sees(b.x, 4, b.z, b.hl || 12) || Math.hypot(b.x - focus.x, b.z - focus.z) < 260);
      for (const mesh of meshes) { mesh.visible = seen; mesh.layers[show ? 'enable' : 'disable'](0); mesh.instanceMatrix.needsUpdate = true; }
    }
    this.wake.instanceMatrix.needsUpdate = true;
  }
}
