import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { Sink, building, house as cottage } from './buildings.js';
import { treeKit, speciesOf } from './vegetation.js';
import { carKit } from './vehicles.js';

// The world beyond the designed city. It is laid out in square chunks, each generated from its
// position alone, so flying away and coming back finds the same streets. Chunks are built as
// the player approaches and thrown away behind them, which is what makes the world endless.

const RADIUS = 2200;        // chunks closer than this exist; the fog hides the rest
const DETAIL = 500;         // rooftop plant and shopfronts appear within this distance
const TRIM = 900;           // and parapets within this one
const PER_FRAME = 1;        // new chunks per frame, so flying never stalls
const SPECKS = 500;         // beyond this a street tree is a few pixels: plainer still
const WOOD_NEAR = 600;      // full woods within this distance, a third as many beyond
const ROOFS = 1300;         // houses on the hills

// How far off (metres, height included) each piece of street furniture is still drawn.
const SEE = { car: 75, box: 260, leaf: 70, tree: 220, post: 230, wire: 150 };
const BUMP = 30;            // and how near it must be to be walked into
const EDGES = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // the four kerbs of a block, by outward normal
const WIRES = [[-0.8, 9.06], [0.8, 9.06], [0, 8.46]]; // [across the street, height]
const PARKED = { town: 0.42, towers: 0.42, old: 0.36, country: 0.04 }; // chance a parking space is taken

const color = (hex) => new THREE.Color(hex);

// the terraces of the unit hill: [how far out each cliff stands, how high it climbs], on the old dome
const TIERS = [[0.96, 0.24], [0.88, 0.47], [0.76, 0.65], [0.58, 0.81], [0.4, 0.915]];

/** Smooth 0..1 bumps, for clearings in the woods. */
const bumps = (x, z) => 0.5 + 0.25 * (Math.sin(x * 5.3 + z * 2.1) * Math.cos(z * 4.7 - x * 1.3)
  + Math.sin(x * 11.9 - z * 7.3) * 0.6 + Math.cos(z * 13.7 + x * 9.1) * 0.4);

// The top edge of cliff k at angle a, and its foot. Both wander, always inwards of the dome.
const lip = (k, a) => TIERS[k][0] * (0.93 + 0.045 * Math.sin(a * 3 + k * 2.4) + 0.025 * Math.sin(a * 7 - k * 1.7));
const lipY = (k, a) => TIERS[k][1] - (TIERS[k][1] - (k ? TIERS[k - 1][1] : 0)) * 0.2 * (1 + Math.sin(a * 2 + k * 3.1));
const foot = (k, a) => Math.min(lip(k, a) + 0.07, k ? lip(k - 1, a) - 0.01 : 0.99);
const below = (k, a) => (k ? lipY(k - 1, a) + 0.015 : 0); // height of the ground at that foot
/** Where scrub has taken a cliff over, so the rock shows as outcrops and not as unbroken walls. */
const grown = (k, a) => Math.sin(a * 3 + k * 1.9) + Math.sin(a * 5 - k * 0.7) > 0.45;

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

/** A terraced hill: ragged bands of rock with grassed ledges between them, one unit high and wide. */
function hillGeometry() {
  const rock = [0x8c7e6a, 0x9d8d74, 0x766a5b, 0x877c6e].map(color);
  const grass = [0x4e5c2e, 0x47562b, 0x556132, 0x66603c].map(color);
  const scrub = [0x3c4a26, 0x46542a, 0x58562f].map(color);
  const rings = []; // [radius(a), height(a), what lies between this ring and the next]
  TIERS.forEach((tier, k) => {
    rings.push([(a) => foot(k, a), (a) => below(k, a), 'shade', k]);
    rings.push([(a) => Math.min(foot(k, a), lip(k, a) + 0.03 + 0.028 * Math.sin(a * 13 + k * 2)),
      (a) => below(k, a) + (lipY(k, a) - below(k, a)) * (0.5 + 0.28 * Math.sin(a * 9 + k)), 'rock', k]);
    rings.push([(a) => lip(k, a), (a) => lipY(k, a), 'grass', k]);
  });
  rings.push([() => 0.18, () => 0.955, 'grass'], [() => 0, () => 0.975]);

  const SIDES = 40, list = [];
  const at = ([radius, height], s) => {
    const a = (s % SIDES) / SIDES * Math.PI * 2, r = radius(a);
    return [Math.cos(a) * r, height(a), Math.sin(a) * r];
  };
  for (let b = 0; b + 1 < rings.length; b++) {
    const low = rings[b], high = rings[b + 1], kind = low[2];
    for (let s = 0; s < SIDES; s++) {
      const chance = Math.abs(Math.sin(b * 12.9898 + s * 78.233) * 43758.5453) % 1;
      const c = kind === 'grass' ? grass[b + 3 < rings.length ? Math.floor(chance * chance * 4) : 0] // the summit is one green
        : grown(low[3], (s + 0.5) / SIDES * Math.PI * 2) ? scrub[Math.floor(chance * 3)]
        : rock[Math.floor(chance * 4)].clone().multiplyScalar(kind === 'shade' ? 0.75 : 1);
      if (b + 2 === rings.length) list.push([c, at(low, s), at(high, s), at(low, s + 1)]);
      else list.push([c, at(low, s), at(high, s), at(high, s + 1), at(low, s + 1)]);
    }
  }
  return faces(list);
}

/** A house for a hillside, one unit wide, deep and high: walls, a band of windows and a gabled roof. */
function houseGeometry() {
  const wall = color(0xd8ccb4), roof = color(0xa04a32), glass = color(0x3a4350);
  return faces([
    ...slab(wall, wall, 0, 0.62, [-0.5, 0.5, -0.5, 0.5]).slice(0, 4),
    [glass, [-0.38, 0.2, 0.505], [0.38, 0.2, 0.505], [0.38, 0.43, 0.505], [-0.38, 0.43, 0.505]],
    [glass, [0.38, 0.2, -0.505], [-0.38, 0.2, -0.505], [-0.38, 0.43, -0.505], [0.38, 0.43, -0.505]],
    [roof, [-0.55, 0.6, 0.57], [0.55, 0.6, 0.57], [0.55, 1, 0], [-0.55, 1, 0]],
    [roof, [0.55, 0.6, -0.57], [-0.55, 0.6, -0.57], [-0.55, 1, 0], [0.55, 1, 0]],
    [wall, [0.5, 0.62, 0.5], [0.5, 0.62, -0.5], [0.5, 0.97, 0]],
    [wall, [-0.5, 0.62, -0.5], [-0.5, 0.62, 0.5], [-0.5, 0.97, 0]],
  ]);
}

/** A stand of firs seen as one: ragged spires [x, z, radius, height], dark below and lit at the tips. */
function copse(spires, sides) {
  const green = color(0x3d5a2c);
  return mergeGeometries(spires.map(([x, z, r, h]) => {
    const geo = new THREE.ConeGeometry(r, h, sides, 1, true).rotateY(x * 5 + z * 3).translate(x, h / 2, z);
    const p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.55 + 0.85 * p.getY(i) / h;
      colors.set([green.r * k, green.g * k, green.b * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }));
}

/** A grain of light and dark over the hill's own colours, so no face of rock or grass is flat. */
function hillMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vHill;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 hp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        hp = instanceMatrix * hp;
      #endif
      vHill = (modelMatrix * hp).xyz;`);
    shader.fragmentShader = `varying vec3 vHill;
      float hh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hh(i), hh(i+vec2(1.0,0.0)), f.x), mix(hh(i+vec2(0.0,1.0)), hh(i+vec2(1.0,1.0)), f.x), f.y); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 p = vHill.xz + vHill.y * 0.6;
        diffuseColor.rgb *= 0.62 + 0.5 * hn(p * 0.11) + 0.3 * hn(p * 0.6);
      }`);
  };
  return mat;
}

/** Woods on the ledges of one placed hill, and on two sides of it streets of roofs climbing up. */
function clothe(rng, shape, r, depth, yaw, woods, woodsFar, roofs) {
  const v = new THREE.Vector3(), phase = rng() * 6;
  const village = (a) => Math.sin(a * 2 + phase) > 0.15;
  const tints = [[1, 1, 1], [1.2, 1.15, 0.8], [0.75, 0.85, 0.95], [1.3, 1.05, 0.65]].map((c) => new THREE.Color(...c));
  const paints = [[1, 1, 1], [0.75, 0.85, 1.05], [1.15, 1, 0.8], [0.7, 0.68, 0.68]].map((c) => new THREE.Color(...c));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const on = (radius, y, a) => v.set(Math.cos(a) * radius, y, Math.sin(a) * radius).applyMatrix4(shape);

  for (let k = 0; k < 4; k++) {
    const step = 10.5 / (r * TIERS[k][0]);
    for (let a = 0; a < Math.PI * 2; a += step) {
      if (!village(a) || rng() < 0.25) continue;
      on(lip(k, a) - 3.5 / r, lipY(k, a), a);
      const turn = yaw + Math.atan2(depth / r * Math.cos(a), Math.sin(a)); // facing down the slope
      roofs.push([matrix(v.x, v.y - 0.5, v.z, 6.5 + rng() * 3, 5.5 + rng() * 3, 5 + rng() * 1.5, turn), pick(paints)]);
    }
  }

  const plant = (n) => {
    if (bumps(v.x * 0.045, v.z * 0.045) < 0.3) return; // bare rock showing through
    const wide = 2.8 + rng() * 2.6, tall = 3 + rng() * 3.5, turn = rng() * 6, tint = pick(tints);
    woods.push([matrix(v.x, v.y - 0.8, v.z, wide, tall, wide, turn), tint]);
    if (n % 3 === 0) woodsFar.push([matrix(v.x, v.y - 0.8, v.z, wide * 1.5, tall * 1.2, wide * 1.5, turn), tint]);
  };

  // thickets hanging on the overgrown faces
  for (let n = 0; n < 170; n++) {
    const k = Math.floor(rng() * 4), a = rng() * Math.PI * 2, t = rng() * 0.8;
    if (!grown(k, a)) continue;
    on(foot(k, a) + (lip(k, a) - foot(k, a)) * t, below(k, a) + (lipY(k, a) - below(k, a)) * t, a);
    plant(n);
  }

  const count = Math.round(140 + r * 1.7);
  for (let n = 0; n < count; n++) {
    // -1 is the ground at the foot of the lowest cliff, 4 the summit
    const share = rng(), k = share < 0.12 ? -1 : share < 0.26 ? 0 : share < 0.43 ? 1 : share < 0.63 ? 2 : share < 0.81 ? 3 : 4;
    const a = rng() * Math.PI * 2, t = rng();
    if (k < 0) on(foot(0, a), 0, a);
    else if (k === 4) on((lip(4, a) - 0.012) * Math.sqrt(t), lipY(4, a) + (1 - Math.sqrt(t)) * 0.05, a);
    else {
      if (village(a) && t < 0.75) continue; // the houses stand there
      const outer = lip(k, a) - 0.012;
      on(outer + (foot(k + 1, a) - outer) * t, lipY(k, a) + 0.015 * t, a);
    }
    plant(n);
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

const boxAt = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const post = (top, base, h, sides) => new THREE.CylinderGeometry(top, base, h, sides, 1, true).translate(0, h / 2, 0);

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
    this.geo = {
      hill: hillGeometry(),
      house: houseGeometry(),
      wood: copse([[0, 0, 0.6, 1.7], [0.75, 0.2, 0.45, 1.2], [-0.6, 0.45, 0.5, 1.35], [0.15, -0.75, 0.42, 1.05],
        [-0.7, -0.35, 0.38, 0.9], [0.45, 0.75, 0.38, 0.95], [0.9, -0.5, 0.33, 0.8], [0, 0, 1.3, 0.55]], 5),
      woodFar: copse([[0, 0, 0.75, 1.6], [0.6, 0.35, 0.6, 1.1], [-0.55, -0.4, 0.65, 1.2]], 4),
    };
    this.mat = {
      hill: hillMaterial(),
      wood: new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }),
      house: new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }),
      // drawn a little towards the camera, so grass never flickers against the street beneath it
      grass: new THREE.MeshStandardMaterial({ color: 0x2a4a30, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }),
    };
    this.colors = {
      stone: colors([0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2]),
      brick: colors([0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0]),
      tile: colors([0x8a3f2c, 0x6e3226, 0x9a5a35, 0x4d4a52]),
      hill: colors([0xffffff, 0xf2e6d4, 0xdde3e8]), // a cast over each hill's own colours
    };
    this.makePools();

    // street surface shared by every chunk: texture coordinates repeat once per block, like the city's
    this.ground = this.plane(0, this.size);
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
  }

  make(ci, cj) {
    const o = this.o, size = this.size;
    const x0 = -o.half + ci * size, z0 = -o.half + cj * size;
    const chunk = { group: new THREE.Group(), boxes: [] };
    if (o.skip(x0, z0, size)) return chunk;
    o.group.add(chunk.group);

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
    const kind = roll < 0.44 ? 'town' : roll < 0.58 ? 'towers' : roll < 0.73 ? 'old' : 'country';
    chunk.kind = kind;
    const trees = [], hills = [], woods = [], woodsFar = [], roofs = [];
    chunk.hills = [];
    const solid = (x, z, w, d, y0, y1) => chunk.boxes.push(this.city.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1, false));
    const open = (x, z) => !o.isRiver(x) && !o.reserved(x, z);
    const sink = new Sink(solid);
    const tree = (x, z, s) => {
      trees.push([x, z, s]);
    };
    const pick = (list) => list[Math.floor(rng() * list.length)];

    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = x0 + o.pitch * (i + 0.5), cz = z0 + o.pitch * (j + 0.5);
      if (!open(cx, cz)) continue;
      const inner = o.block - 8;
      if (kind === 'country') {
        const grass = new THREE.Mesh(this.field ??= new THREE.PlaneGeometry(o.pitch, o.pitch).rotateX(-Math.PI / 2), this.mat.grass);
        grass.position.set(cx, 0.03, cz); grass.receiveShadow = true; chunk.group.add(grass);
        for (let t = 0; t < 9; t++) tree(cx + (rng() - 0.5) * o.pitch, cz + (rng() - 0.5) * o.pitch, 0.8 + rng());
        continue;
      }
      if (rng() < 0.08) {
        for (let t = 0; t < 14; t++) tree(cx + (rng() - 0.5) * inner, cz + (rng() - 0.5) * inner, 0.7 + rng() * 0.8);
        continue;
      }
      const split = kind === 'old' ? 3 : kind === 'towers' && rng() < 0.5 ? 1 : 2;
      const lot = inner / split;
      for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
        const x = cx - inner / 2 + lot * (a + 0.5), z = cz - inner / 2 + lot * (b + 0.5);
        const w = lot * (0.74 + rng() * 0.2), d = lot * (0.74 + rng() * 0.2);
        if (kind === 'old') {
          cottage(sink, rng, x, z, w, d, 9 + rng() * 13, pick(this.colors.brick), pick(this.colors.tile));
        } else {
          const h = kind === 'towers' ? 30 + Math.pow(rng(), 1.5) * 150 : 10 + Math.pow(rng(), 2) * 45;
          building(sink, rng, x, z, w, d, h, pick(this.colors.stone));
        }
      }
    }
    if (kind === 'country') {
      for (let k = 0; k < 2; k++) {
        const r = 70 + rng() * 120, h = 25 + rng() * 80;
        const x = x0 + size * (0.3 + rng() * 0.4), z = z0 + size * (0.3 + rng() * 0.4);
        if (!open(x, z) || o.isRiver(x - r) || o.isRiver(x + r)) continue;
        const depth = r * (0.7 + rng() * 0.3), yaw = rng() * 3;
        const shape = matrix(x, -1, z, r, h, depth, yaw);
        hills.push([shape, pick(this.colors.hill)]);
        chunk.hills.push({ x, z, rx: r, rz: depth, yaw });
        clothe(rng, shape, r, depth, yaw, woods, woodsFar, roofs);
        solid(x, z, r * 1.2, r * 0.8, 0, h * 0.62);
        solid(x, z, r * 0.6, r * 0.4, 0, h * 0.92);
      }
    }
    chunk.detail = new THREE.Group();
    chunk.trim = new THREE.Group();
    chunk.detail.visible = chunk.trim.visible = false;
    chunk.group.add(chunk.detail, chunk.trim);
    for (const [name, items] of Object.entries(sink.parts)) {
      const part = o.kit[name];
      const into = part.to && part.to < 900 ? { group: chunk.detail } : /cap|fin|mast/i.test(name) ? { group: chunk.trim } : chunk;
      this.instances(into, part.geometry, part.material, items.map((it) => [it.matrix, it.color]));
    }
    // leaves and trunks near by, a simple shape further off
    chunk.solids = trees.flatMap(([x, z, s]) => this.city.solids.tree(x, z, s));
    const kit = treeKit();
    chunk.leaves = new THREE.Group();
    chunk.lumps = new THREE.Group();
    chunk.specks = new THREE.Group();
    chunk.leaves.visible = chunk.specks.visible = false;
    chunk.group.add(chunk.leaves, chunk.lumps, chunk.specks);
    kit.species.forEach((sp, kind) => {
      const mine = trees.filter(([x, z]) => speciesOf(x, z) === kind);
      const placed = mine.map(([x, z, s], k) => [matrix(x, 0, z, s, s, s, x), kit.greens[kind][k % kit.greens[kind].length]]);
      this.instances({ group: chunk.leaves }, sp.near, sp.leaf, placed);
      this.instances({ group: chunk.leaves }, sp.trunk, sp.bark, placed.map(([m]) => [m]));
      this.instances({ group: chunk.lumps }, sp.far, kit.farMat, placed);
      this.instances({ group: chunk.specks }, sp.speck, kit.farMat, placed);
    });
    this.instances(chunk, this.geo.hill, this.mat.hill, hills);
    chunk.woodNear = new THREE.Group();
    chunk.woodFar = new THREE.Group();
    chunk.woodNear.visible = false;
    chunk.group.add(chunk.woodNear, chunk.woodFar);
    this.instances({ group: chunk.woodNear }, this.geo.wood, this.mat.wood, woods);
    this.instances({ group: chunk.woodFar }, this.geo.woodFar, this.mat.wood, woodsFar);
    chunk.roofs = new THREE.Group();
    chunk.group.add(chunk.roofs);
    this.instances({ group: chunk.roofs }, this.geo.house, this.mat.house, roofs);
    return chunk;
  }

  /** The pools that draw the street furniture of whichever chunks are close. */
  makePools() {
    const { group } = this.o, cars = carKit(), trees = treeKit(), oak = trees.species[0];
    const iron = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 });
    const timber = new THREE.MeshStandardMaterial({ color: 0x5d4a37, roughness: 1 });
    const pool = (geometry, material, capacity, painted) => new Pool(group, geometry, material, capacity, painted);
    this.pools = {
      cars: [0, 1, 2].map((t) => pool(cars.far[t], cars.materials.farOff, 40, true)),
      boxes: pool(boxCar(), cars.materials.farOff, 600, true),
      shadows: pool(cars.shadow.geometry, cars.shadow.material, 3 * 40 + 600), // one under each of those
      leaves: pool(oak.near, oak.leaf, 48, true),
      boughs: pool(oak.trunk, oak.bark, 48),
      crowns: pool(oak.speck, trees.farMat, 260, true),
      stems: pool(post(0.16, 0.24, 4.4, 5), oak.bark, 260),
      lamps: pool(mergeGeometries([post(0.08, 0.14, 7, 5), boxAt(0.08, 0.08, 1.2, 0, 7, 0.55), boxAt(0.34, 0.16, 0.55, 0, 6.98, 1.15)]), iron, 180),
      bulbs: pool(boxAt(0.26, 0.07, 0.42, 0, 6.87, 1.15), this.city.lampMat, 180), // lit with the city's own
      poles: pool(mergeGeometries([post(0.11, 0.17, 9.4, 5), boxAt(0.12, 0.12, 1.9, 0, 9, 0), boxAt(0.1, 0.1, 0.7, 0, 8.4, 0)]), timber, 180),
    };
    const wires = new THREE.BufferGeometry();
    wires.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * WIRES.length * 4 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.wires = new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: 0x1d2024 }));
    this.wires.frustumCulled = false;
    this.wires.visible = false;
    group.add(this.wires);
    this.paint = cars.colors;
    this.greens = trees.greens[0];
    this.near = []; // what the player can bump into
    this.city.solids.movers.push(() => this.near);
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
          const yaw = along + (rng() < 0.5 ? 0 : Math.PI), type = Math.floor(rng() * 3), tint = this.paint[Math.floor(rng() * this.paint.length)];
          if (seen(p)) street.cars.push({ x: p.x, z: p.z, type, color: tint, m: matrix(p.x, 0, p.z, 1, 1, 1, yaw), under: matrix(p.x, 0, p.z, 1, 1, 2.35, yaw), solid: { x: p.x, z: p.z, yaw, hw: 1, hl: 2.35, y0: 0, y1: 1.7 } });
        }
        for (const t of [-17, -4, 14]) {
          if (rng() >= (country ? 0.35 : 0.7)) continue;
          const p = at(t + rng() * 3, -0.9), s = 0.66 + rng() * 0.24, turn = rng() * 6, tint = this.greens[Math.floor(rng() * this.greens.length)];
          if (seen(p)) street.trees.push({ x: p.x, z: p.z, color: tint, m: matrix(p.x, 0, p.z, s, s, s, turn), solid: { x: p.x, z: p.z, r: 0.35 * s, y0: 0, y1: 3.2 * s } });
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
  dress(focus) {
    const pools = this.pools, high = (focus.y || 0) ** 2, reach = Math.max(...Object.values(SEE));
    const wires = this.wires.geometry.attributes.position, xyz = wires.array;
    let v = 0;
    for (const p of Object.values(pools).flat()) p.mesh.count = 0;
    this.near.length = 0;
    const flat = (it) => (it.x - focus.x) ** 2 + (it.z - focus.z) ** 2;
    const bump = (it, d) => { if (d < BUMP * BUMP) this.near.push(it.solid); };

    for (const chunk of this.chunks.values()) {
      if (!chunk.kind) continue;
      const dx = Math.max(0, Math.abs(focus.x - (-this.o.half + (chunk.ci + 0.5) * this.size)) - this.size / 2);
      const dz = Math.max(0, Math.abs(focus.z - (-this.o.half + (chunk.cj + 0.5) * this.size)) - this.size / 2);
      if (dx * dx + dz * dz + high >= reach * reach) continue;
      const street = chunk.street ??= this.furnish(chunk);
      for (const c of street.cars) {
        const d = flat(c), seen = d + high;
        if (seen < SEE.car ** 2) pools.cars[c.type].add(c.m, c.color);
        else if (seen < SEE.box ** 2) pools.boxes.add(c.m, c.color);
        if (seen < SEE.box ** 2) pools.shadows.add(c.under);
        bump(c, d);
      }
      for (const t of street.trees) {
        const d = flat(t), seen = d + high;
        if (seen < SEE.leaf ** 2 && pools.leaves.mesh.count < pools.leaves.mesh.instanceMatrix.count) {
          pools.leaves.add(t.m, t.color);
          pools.boughs.add(t.m);
        } else if (seen < SEE.tree ** 2) {
          pools.crowns.add(t.m, t.color);
          pools.stems.add(t.m);
        }
        bump(t, d);
      }
      for (const l of street.lamps) {
        const d = flat(l);
        if (d + high < SEE.post ** 2) { pools.lamps.add(l.m); pools.bulbs.add(l.m); }
        bump(l, d);
      }
      for (const p of street.poles) {
        const d = flat(p);
        if (d + high < SEE.post ** 2) pools.poles.add(p.m);
        bump(p, d);
      }
      for (const [ax, az, bx, bz, nx, nz] of street.wires) {
        if (((ax + bx) / 2 - focus.x) ** 2 + ((az + bz) / 2 - focus.z) ** 2 + high >= SEE.wire ** 2) continue;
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
    for (const p of Object.values(pools).flat()) p.end();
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

  /** Builds the nearest missing chunks around the focus and drops those left far behind. */
  update(focus, limit = PER_FRAME) {
    const { half } = this.o, size = this.size;
    const far = (ci, cj) => Math.hypot(
      Math.max(0, Math.abs(focus.x - (-half + (ci + 0.5) * size)) - size / 2),
      Math.max(0, Math.abs(focus.z - (-half + (cj + 0.5) * size)) - size / 2));

    for (const [key, chunk] of this.chunks) {
      const d = far(chunk.ci, chunk.cj);
      if (chunk.detail) {
        const seen = Math.hypot(d, focus.y || 0); // climbing puts everything further away
        chunk.detail.visible = seen < DETAIL;
        chunk.trim.visible = seen < TRIM;
        chunk.leaves.visible = seen < 210;
        chunk.lumps.visible = !chunk.leaves.visible && seen < SPECKS;
        chunk.specks.visible = seen >= SPECKS;
        chunk.woodNear.visible = seen < WOOD_NEAR;
        chunk.woodFar.visible = !chunk.woodNear.visible;
        chunk.roofs.visible = seen < ROOFS;
      }
      if (d < RADIUS + size) continue;
      this.o.group.remove(chunk.group);
      chunk.group.traverse((m) => { if (m.isInstancedMesh) m.dispose(); });
      for (const b of chunk.boxes) this.city.removeBox(b);
      for (const s of chunk.solids || []) this.city.solids.remove(s);
      this.chunks.delete(key);
    }

    const at = (v) => Math.floor((v + half) / size), reach = Math.ceil(RADIUS / size);
    const missing = [];
    for (let ci = at(focus.x) - reach; ci <= at(focus.x) + reach; ci++) {
      for (let cj = at(focus.z) - reach; cj <= at(focus.z) + reach; cj++) {
        const d = far(ci, cj);
        if (d < RADIUS && !this.chunks.has(`${ci},${cj}`)) missing.push([d, ci, cj]);
      }
    }
    missing.sort((a, b) => a[0] - b[0]);
    for (const [, ci, cj] of missing.slice(0, limit)) {
      const chunk = this.make(ci, cj);
      chunk.ci = ci; chunk.cj = cj;
      this.chunks.set(`${ci},${cj}`, chunk);
      if (far(ci, cj) < SEE.box) this.drawn.x = 1e9; // close enough to need its kerbs filled
    }

    const last = this.drawn, y = focus.y || 0;
    if (Math.hypot(focus.x - last.x, y - last.y, focus.z - last.z) > 10) {
      this.drawn = { x: focus.x, y, z: focus.z };
      this.dress(focus);
    }
  }
}
