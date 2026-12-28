import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowColor, mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { makeTrimMaterial, makeRoofMaterial, makeAwningMaterial, makeBladeMaterial, canvasTexture, toneFaces, coatOf, edgeOf, balconyAt, windowOf } from './facade.js';
import { creeper } from './vegetation.js';
import { LEAN } from './lean.js';

// Architecture assembled from a small kit of instanced parts: painted houses of two to five floors with
// their terraces, blocks of flats, glass offices, parapets, water tanks, washing and shopfronts. Every part
// is a handful of triangles, so thousands of different buildings cost little more than plain boxes.

const colors = (list) => list.map((c) => new THREE.Color(c));
const TRIM = colors([0xb3a387, 0xa89c86, 0xb8ad98, 0x9c8a6e, 0xb09a76]);
const AWNING = colors([0xb8342b, 0x1f5f8b, 0x2f7a52, 0xd9962a, 0xc25a2a, 0x7a2f4a]);
const SIGN = colors([0xd8231c, 0x1c4fa8, 0xe8a512, 0x12784a, 0xc93a74, 0xe0601a]).map((c) => glowColor(c.getHex(), 1.25));
const CLAY = colors([0x7a3823, 0x6a2f1e, 0x86462b]); // Mangalore tile
const BLACK = new THREE.Color(0x17181b), PLASTIC = colors([0xaaa698, 0x3b6480, 0x9c9a8c]); // water tanks
const CONCRETE = new THREE.Color(0x968c7a);
const TIN = colors([0x6f7678, 0x5f7480, 0x7d7f7c]);
const SHEET = [...TIN, ...colors([0x3c5f78, 0x4b6b5a])]; // lean-to roofs, some of them painted once
const BRICKS = new THREE.Color(0x7d4531), PIPE = new THREE.Color(0x85898a);

// ribs, floor bands and parapets of glass towers: white and pale grey, against the warm plaster around them
const FRAMES = colors([0xc2c4c2, 0xa9b1b7, 0xbdbfbc, 0x98a4ae]);
const GLASS_TRIM = colors([0xb4b8b8, 0x9da6ad, 0xbcbab4, 0x8a98a4, 0xaab0b2]);
const WALLS = new Set(['body', 'topcap']);
const ROW = [3, 1, 0, 6, 4, 5, 2, 3, 0, 6, 7, 4, 2]; // the coats (facade.js) down a street, no two alike within five places of each other
const PLOT = 104, TOWN = 1456; // a block with its street, and how far the city proper reaches from the middle (city.js)

// the glass towers stand together up the metro line, beyond the low painted houses round the start
export const GLASS = { x: 260, z: -780, r: 330 };

/** A building's look. The shader (facade.js) reads it from the wall colour, the relief from here. */
function styleOf(x, z) {
  const dice = mulberry32((Math.round(x * 3) * 73856093) ^ (Math.round(z * 3) * 19349663) ^ 0x5f1);
  return {
    glass: dice() < (Math.hypot(x - GLASS.x, z - GLASS.z) < GLASS.r + 60 ? 0.78 : 0.3), variant: Math.floor(dice() * 4), stone: Math.floor(dice() * 8), shade: Math.floor(dice() * 4),
    seed: Math.floor(dice() * 1e9),
  };
}

/** A wall colour that the shader draws as blue curtain wall. */
export const curtainWall = (base) => new THREE.Color(base.r + 2, base.g, base.b);

/** Dice for whatever stands at (x, z), so that new parts leave the town's own dice alone. */
const diceAt = (x, z, salt) => mulberry32((Math.round(x * 7) * 73856093) ^ (Math.round(z * 7) * 19349663) ^ salt);

/** Packs the style into a wall colour: two whole units a step on top of the colour itself. */
function dressWall(base, st, top) {
  const glass = st.glass && top > 34 ? 1 : 0;
  return new THREE.Color((base?.r ?? 1) + 2 * (glass + 2 * st.variant), (base?.g ?? 1) + 2 * st.stone, (base?.b ?? 1) + 2 * st.shade);
}

// ---------------------------------------------------------------------------------------------
// Relief: floor bands, sunshades, balconies, AC units and creepers standing off the walls. It is
// only built and drawn close to the camera, six floors of one face at a time, from a few shared
// instanced meshes. (The city's own tiles are far too wide to cull anything this small.)

const NEAR = 170;        // floor bands and balcony slabs, metres from the camera
const FINE = 120;        // sunshades, AC units, railings, creepers
const STOREY = 3.9;      // window floors, as painted: storey k starts at 1 + 3.9 k
const SPAN = 6 * STOREY;
const CELL = 128;        // the grid that walls are filed under
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const CEMENT = [0.55, 0.49, 0.4]; // as in the shader
const WASHING = [[0.36, 0.11, 0.12], [0.42, 0.26, 0.1], [0.5, 0.47, 0.42], [0.13, 0.2, 0.3], [0.16, 0.26, 0.2], [0.32, 0.15, 0.22], [0.4, 0.39, 0.37]]; // faded
const BLOOM = [[1, 1, 1], [1, 1, 1], [1.05, 0.72, 1.35], [1.1, 1.6, 0.35]]; // mostly magenta, some purple, some orange
const METAL = [[0.42, 0.43, 0.42], [0.3, 0.33, 0.36], [0.4, 0.41, 0.4], [0.2, 0.25, 0.3]];
const IRON = [[0.035, 0.038, 0.042], [0.12, 0.045, 0.028]];
const RUST = [[0.17, 0.076, 0.054], [0.2, 0.095, 0.066], [0.13, 0.062, 0.05]]; // the little tin and tile roofs over windows
const CASING = [[0.42, 0.43, 0.42], [0.3, 0.28, 0.23], [0.19, 0.2, 0.21]];

/** A list of placed parts: matrices and colours, ready to copy into a pool. */
function batch() {
  const m = [], c = [];
  return {
    m, c,
    /** At (px, py, pz), facing the normal (nx, nz), w wide, h tall, d deep, its front tipped down by `tip` radians. */
    put(px, py, pz, nx, nz, w, h, d, color, k = 1, tip = 0) {
      const c0 = Math.cos(tip), s0 = Math.sin(tip);
      m.push(nz * w, 0, -nx * w, 0, nx * h * s0, h * c0, nz * h * s0, 0, nx * d * c0, -d * s0, nz * d * c0, 0, px, py, pz, 1);
      c.push(color[0] * k, color[1] * k, color[2] * k);
    },
    done: () => ({ m: new Float32Array(m), c: new Float32Array(c), n: c.length / 3 }),
  };
}

/** Everything that stands off one face of a wall between two heights, as [coarse, boxes, escapes, awnings]. */
function dressFace(b, s, face) {
  const [nx, nz] = SIDES[face], W = nz ? b.w : b.d, half = (nz ? b.d : b.w) / 2;
  const st = b.style, v = st.variant, top = b.y1;
  const lo = Math.max(b.y0, 1 + s * SPAN), hi = Math.min(top, 1 + (s + 1) * SPAN);
  const coarse = batch(), box = batch(), iron = batch(), cloth = batch(), bodies = [];
  /** Something to bump into: `lens` if only the camera does. */
  const body = (u, y, w, h, d, lens = false) => {
    const along = u - W / 2, x = b.x + nz * along, z = b.z - nx * along, a = half - 0.1, e = half + d;
    bodies.push(nz ? [x - w / 2, x + w / 2, z + Math.min(nz * a, nz * e), z + Math.max(nz * a, nz * e), y, y + h, lens] : [x + Math.min(nx * a, nx * e), x + Math.max(nx * a, nx * e), z - w / 2, z + w / 2, y, y + h, lens]);
  };
  // u runs along the face from its left edge; `off` stands a part clear of the wall
  const at = (list, u, y, w, h, d, color, k, off = d / 2 - 0.02, tip = 0) => {
    const along = u - W / 2;
    list.put(b.x + nz * along + nx * (half + off), y, b.z - nx * along + nz * (half + off), nx, nz, w, h, d, color, k, tip);
  };
  let stone, dressed;
  const dice = mulberry32(st.seed ^ (face * 7919) ^ (s * 104729) ^ Math.round(b.y0));
  const kFrom = Math.max(1, s * 6, Math.ceil((b.y0 - 1) / STOREY));
  const kTo = Math.min(s * 6 + 5, Math.floor((top - 0.4) / STOREY) - 1);

  if (st.glass && top > 34) {
    const metal = METAL[st.stone % METAL.length];
    const corner = 0.25, n = Math.max(1, Math.floor((W - 2 * corner) / (1.5 + 0.3 * v))), cw = (W - 2 * corner) / n;
    const sill = v % 2 ? 1.4 : 0.92;
    const from = Math.max(lo, 4.9); // clear of the shopfronts
    for (let i = 0; i <= n && hi > from; i += 2) at(box, corner + i * cw, from, v < 2 ? 0.12 : 0.34, hi - from, v < 2 ? 0.26 : 0.42, metal);
    for (let k = Math.max(s * 6, Math.ceil((from - 1) / STOREY)); k < s * 6 + 6 && 1 + k * STOREY + sill < hi; k++) {
      at(box, W / 2, 1 + k * STOREY + sill - 0.04, W, 0.12, 0.13, metal);
    }
    // a pilaster up each corner, and on every other building a deep ledge each fourth floor
    const pale = metal.map((c) => c * 0.5 + 0.2);
    for (const u of [0.3, W - 0.3]) if (hi > from) at(coarse, u, from, 0.7, hi - from, 0.45, pale);
    for (let k = s * 6; v % 2 === 0 && k < s * 6 + 6; k++) {
      const y = 1 + k * STOREY;
      if (k % 4 === 0 && y >= from && y < hi - 1) at(coarse, W / 2, y, W + 0.6, 0.32, 0.55, pale);
    }
  } else {
    // a painted house: floor bands, a concrete sunshade over each window, balconies, creepers
    const coat = coatOf(st.stone, st.shade, top), pale = coat.map((c, i) => c * 0.5 + CEMENT[i] * 0.5), edge = edgeOf(st.stone, st.variant, top);
    stone = coat; dressed = edge;
    const soot = (y) => 0.9 * (0.9 + 0.12 * THREE.MathUtils.smoothstep(y, 3, 60)) * (0.79 + 0.21 * THREE.MathUtils.smoothstep(y, 4.9, 9)); // and dust by the street
    const corner = Math.min(1.5, W * 0.09);
    const n = Math.max(1, Math.floor((W - 2 * corner) / (2.6 + 0.4 * v))), cw = (W - 2 * corner) / n;
    const hoods = top < 30 && st.seed % 5 < 3, rust = RUST[st.seed % 3];

    for (let k = kFrom; k <= kTo + 1; k++) {
      const y = 1 + k * STOREY;
      if (y >= lo && y + 1 < top) at(coarse, W / 2, y, W + 0.16, 0.28, 0.12, edge, soot(y));
    }
    for (let k = kFrom; k <= kTo; k++) {
      const y = 1 + k * STOREY;
      if (y + 0.7 < b.y0) continue;
      for (let i = 0; i < n; i++) {
        const u = corner + (i + 0.5) * cw, [share, , head] = windowOf(v, i), hw = cw * share, eave = y + head;
        if (balconyAt(st, top, i, k)) {
          at(coarse, u, y, cw * 0.96, 0.2, 1.05, pale, soot(y));
          body(u, y, cw * 0.96, 1.15, 1.05);
          if (st.seed & 4) at(box, u, y + 0.2, cw * 0.96, 0.85, 0.09, st.seed & 8 ? edge : coat, soot(y), 0.98); // a solid front
          else for (const [h, t] of [[0.95, 0.07], [0.62, 0.04], [0.34, 0.04]]) at(box, u, y + 0.2 + h, cw * 0.96, t, 0.05, IRON[0], 1, 0.98);
          if (dice() < 0.55) at(cloth, u, y + 0.98, cw * 0.8, 0.85 + dice() * 0.4, 1, [1, 1, 1], 0.8 + dice() * 0.4, 0.95); // a trough of plants on the rail
          else if (dice() < 0.4) for (let j = 0; j < 2; j++) { const drop = 0.5 + dice() * 0.75; at(box, u + (j - 0.4 - dice() * 0.3) * cw * 0.42, y + 1.3 - drop, cw * (0.16 + dice() * 0.2), drop, 0.03, WASHING[Math.floor(dice() * WASHING.length)], 1, 1.06); } // washing on the rail
          continue;
        }
        if (hoods && dice() < 0.45) { // a rusty lean-to roof on two struts, in place of the concrete sunshade
          body(u, eave - 0.3, hw * 2 + 0.55, 0.5, 0.95);
          at(box, u, eave + 0.1, hw * 2 + 0.55, 0.07, 1.05, rust, 1, 0.45, 0.5);
          at(box, u, eave - 0.22, hw * 2 + 0.55, 0.1, 0.05, rust, 0.7, 0.92);
          for (const s of [-1, 1]) at(box, u + s * (hw + 0.12), eave - 0.4, 0.06, 0.06, 0.95, IRON[1], 1, 0.4, -0.55);
        } else {
          at(box, u, eave, hw * 2 + 0.5, 0.11, 0.6, pale, soot(y));
          body(u, eave, hw * 2 + 0.5, 0.11, 0.6, true);
        }
        if (dice() < 0.13) at(box, u + (dice() < 0.5 ? -1 : 1) * (hw + 0.1), y + 0.35, 0.8, 0.55, 0.32, CASING[Math.floor(dice() * 3)]);
      }
    }
    // bougainvillea up one corner of a low house, from the pavement or off the roof
    if (b.y0 === 0 && s === 0 && top < 32 && top > 7 && st.seed % 5 < 2 && st.seed % 4 === face) {
      const tall = Math.min(1.5, top / 8.5) * (0.85 + dice() * 0.3);
      at(iron, dice() < 0.5 ? 1.3 : W - 1.3, 0, 1.05 + dice() * 0.3, tall, 1, BLOOM[st.seed % BLOOM.length], 1, 0.12);
    }
    // pilasters between the shops and a ledge over their signs
    if (s === 0 && b.y0 === 0 && top > 6) {
      const bays = Math.max(1, Math.floor(W / 5.5));
      for (let i = 0; i <= bays; i++) at(coarse, THREE.MathUtils.clamp((i * W) / bays, 0.2, W - 0.2), 0, 0.42, 4.6, 0.12, stone, 0.66);
      at(coarse, W / 2, 4.6, W + 0.5, 0.3, 0.45, dressed, 0.75);
    }
  }
  return [coarse.done(), box.done(), iron.done(), cloth.done(), bodies];
}

/** One instanced mesh refilled with whatever is close. */
function pool(geometry, material, cap) {
  const mesh = new THREE.InstancedMesh(geometry, material, cap);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true; // as the walls behind do; it casts none, to spare the shadow pass
  return mesh;
}

/** Passes itself off as an LOD so that the renderer hands it the camera before drawing its children. */
class Relief extends THREE.Object3D {
  constructor() {
    super();
    this.isLOD = true;
    this.autoUpdate = true;
    this.cells = new Map();
    this.kept = new Set();                       // walls holding built parts
    this.stale = true;                           // walls filed since the last refill
    this.eye = new THREE.Vector3(Infinity, 0, 0);
    this.look = new THREE.Vector3();
    const box = unit();
    box.setIndex(Array.from(box.index.array.slice(0, 30))); // no back face: it is against the wall
    box.clearGroups();
    const solid = toneFaces(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
    solid.boxes = true; // Ultra rounds their edges
    const green = creeper();
    this.pools = [pool(box, solid, 14000), pool(green.geometry, green.material, 90), pool(planterGeometry(), leafLit(), 700)];
    this.add(...this.pools);
  }

  /** Files a box of wall. Filing it again (a chunk rebuilt) replaces it. */
  wall(x, z, w, d, y0, y1, base, style = styleOf(x, z)) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = new Map()));
    const b = { x, z, w, d, y0, y1, base: base ?? new THREE.Color(1, 1, 1), style, parts: new Map() };
    cell.set(`${Math.round(x)},${Math.round(z)},${Math.round(y0)}`, b);
    this.stale = true;
    return b;
  }

  /** Calls each(parts) for every stretch of wall within `reach` of p. */
  around(p, reach, each) {
    for (let i = Math.floor((p.x - reach - 60) / CELL); i <= Math.floor((p.x + reach + 60) / CELL); i++) for (let j = Math.floor((p.z - reach - 60) / CELL); j <= Math.floor((p.z + reach + 60) / CELL); j++) {
      this.cells.get(`${i},${j}`)?.forEach((b) => {
        const dx = p.x - b.x, dz = p.z - b.z;
        if (Math.abs(dx) > b.w / 2 + reach || Math.abs(dz) > b.d / 2 + reach) return;
        for (let s = Math.max(0, Math.floor((b.y0 - 1) / SPAN), Math.floor((p.y - reach - 1) / SPAN)); 1 + s * SPAN < Math.min(b.y1, p.y + reach); s++) for (let face = 0; face < 4; face++) {
          const [nx, nz] = SIDES[face], away = dx * nx + dz * nz - (nz ? b.d : b.w) / 2;
          if (away < -2 || away > reach) continue;
          let parts = b.parts.get(s * 4 + face);
          if (!parts) { b.parts.set(s * 4 + face, (parts = dressFace(b, s, face))); this.kept.add(b); }
          each(parts);
        }
      });
    }
  }

  update(camera) {
    const e = camera.matrixWorld.elements;
    const px = e[12], py = e[13], pz = e[14], lx = -e[8], ly = -e[9], lz = -e[10];
    const near = NEAR * LEAN.reach, fine = FINE * LEAN.reach;
    if (this.reach !== near) { this.reach = near; this.stale = true; }
    // refill only after moving or turning a fair way
    const moved = Math.hypot(px - this.eye.x, py - this.eye.y, pz - this.eye.z);
    if (!this.stale && moved < 10 && lx * this.look.x + ly * this.look.y + lz * this.look.z > 0.96) return;
    this.stale = false;
    this.eye.set(px, py, pz);
    this.look.set(lx, ly, lz);

    const found = [];
    for (let i = Math.floor((px - near - 60) / CELL); i <= Math.floor((px + near + 60) / CELL); i++) {
      for (let j = Math.floor((pz - near - 60) / CELL); j <= Math.floor((pz + near + 60) / CELL); j++) {
        this.cells.get(`${i},${j}`)?.forEach((b) => {
          const gx = Math.max(0, Math.abs(px - b.x) - b.w / 2), gz = Math.max(0, Math.abs(pz - b.z) - b.d / 2);
          if (gx * gx + gz * gz > near * near) return;
          for (let s = Math.max(0, Math.floor((b.y0 - 1) / SPAN)); 1 + s * SPAN < b.y1; s++) {
            const lo = Math.max(b.y0, 1 + s * SPAN), hi = Math.min(b.y1, 1 + (s + 1) * SPAN);
            const gy = Math.max(0, lo - py, py - hi), far = gx * gx + gy * gy + gz * gz;
            const behind = (b.x - px) * lx + ((lo + hi) / 2 - py) * ly + (b.z - pz) * lz < -(Math.hypot(b.w, b.d, hi - lo) / 2 + 6);
            if (far < near * near && !behind) found.push({ b, s, far });
          }
        });
      }
    }
    found.sort((a, b) => a.far - b.far); // if a pool fills, the nearest are in it

    const filled = [0, 0, 0];
    const copy = (k, part) => {
      const mesh = this.pools[k], n = filled[k];
      if (!part.n || n + part.n > mesh.instanceMatrix.count) return;
      mesh.instanceMatrix.array.set(part.m, n * 16);
      mesh.instanceColor.array.set(part.c, n * 3);
      filled[k] = n + part.n;
    };
    for (const { b, s, far } of found) {
      for (let face = 0; face < 4; face++) {
        const [nx, nz] = SIDES[face];
        if ((px - b.x) * nx + (pz - b.z) * nz < (nz ? b.d : b.w) / 2 - 10) continue; // turned away
        let parts = b.parts.get(s * 4 + face);
        if (!parts) {
          b.parts.set(s * 4 + face, (parts = dressFace(b, s, face)));
          this.kept.add(b);
        }
        copy(0, parts[0]);
        if (far < fine * fine) { copy(0, parts[1]); copy(1, parts[2]); copy(2, parts[3]); }
      }
    }
    this.pools.forEach((mesh, k) => {
      mesh.count = filled[k];
      if (!filled[k]) return;
      for (const [attr, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, filled[k] * size);
        attr.needsUpdate = true;
      }
    });

    // forget what has been built for walls left well behind
    if (this.kept.size > 400) {
      for (const b of this.kept) {
        if (Math.hypot(b.x - px, b.z - pz) < NEAR * 2) continue;
        b.parts.clear();
        this.kept.delete(b);
      }
    }
  }
}

let relief = null; // that of the kit last made

/** The bodies of whatever stands off the walls within `reach` of p: [x0, x1, z0, z1, y0, y1, for the camera only]. */
export function partsNear(p, reach) {
  const out = [];
  relief?.around(p, reach, (parts) => out.push(...parts[4]));
  return out;
}

const unit = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
/** The same without its floor: walls stand on the ground, or on a roof. */
const walls = () => {
  const box = unit();
  box.setIndex(Array.from(box.index.array).filter((_, i) => i < 18 || i >= 24));
  box.clearGroups();
  return box;
};

/** Drops what a lathe leaves on its axis and whatever `hidden` (given the middle of a triangle) says cannot be seen. */
function trimmed(geo, hidden = () => false) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, v = [0, 1, 2].map(() => new THREE.Vector3()), keep = [];
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k));
    const mid = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
    if (v[1].sub(v[0]).cross(v[2].sub(v[0])).length() > 1e-6 && !hidden(mid)) keep.push(i, i + 1, i + 2);
  }
  for (const [name, a] of Object.entries(g.attributes)) {
    const n = a.itemSize;
    g.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => Array.from(a.array.slice(i * n, i * n + n))), n));
  }
  return g;
}

/** A geometry painted one colour throughout, ready to merge. */
function dyed(geo, hex, k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex).multiplyScalar(k);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
}

/** A dish for the television: a shallow grey bowl on a bent pole, tipped up at the sky along +Z, with its receiver held out in front. */
function dishGeometry() {
  const rows = [[0, 0], [0.2, 0.022], [0.38, 0.08], [0.5, 0.138]], bowl = new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  const p = bowl.attributes.position, tone = [];
  for (let i = 0; i < p.count; i++) { const k = 0.6 + 0.7 * Math.hypot(p.getX(i), p.getZ(i)); tone.push(0.2 * k, 0.222 * k, 0.24 * k); } // darkest in the hollow
  bowl.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  const rim = new THREE.CylinderGeometry(0.505, 0.495, 0.03, 14, 1, true).translate(0, 0.14, 0);
  const arm = new THREE.BoxGeometry(0.03, 0.62, 0.03).translate(0, 0.31, 0).rotateX(-0.68).translate(0, 0.1, 0.47); // from the lower rim up to the focus
  const eye = new THREE.CylinderGeometry(0.05, 0.035, 0.12, 6).translate(0, 0.52, 0.06);
  const head = mergeGeometries([trimmed(bowl), dyed(rim, 0x757c80), dyed(arm, 0x4c5053), dyed(eye, 0x35383a)]);
  return trimmed(mergeGeometries([
    head.rotateX(0.95).translate(0, 0.82, 0.1),
    dyed(new THREE.CylinderGeometry(0.028, 0.028, 0.8, 5, 1, true).translate(0, 0.4, 0), 0x55595b),
    dyed(new THREE.BoxGeometry(0.34, 0.04, 0.34).translate(0, 0.02, 0), 0x55595b),
  ]), (at) => at.y < 1e-3);
}

/**
 * The day's washing between two poles, 6 m of it (made a metre long, to be drawn out along X): two saris
 * folded over the line and hanging nearly to the floor, shirts, trousers, a towel and a sheet, all well faded.
 */
function washingGeometry() {
  const LINE = 1.92, parts = [];
  /** A strip of cloth, [x left, x right, height] down its rows, blown a little further out the lower it hangs. */
  const cloth = (hex, lean, ...rows) => {
    const at = [], put = ([l, r, y], right) => { const k = (LINE - y) / 1.7; return [right ? r : l, y, lean * k + (right ? 0.09 : -0.07) * k]; };
    for (let i = 1; i < rows.length; i++) { const a = put(rows[i - 1]), b = put(rows[i - 1], true), c = put(rows[i], true), d = put(rows[i]); at.push(...d, ...c, ...b, ...d, ...b, ...a); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(at.length / 3 * 2), 2));
    g.computeVertexNormals();
    parts.push(dyed(g, hex));
  };
  const sari = (x, w, y, hex, border, lean) => { cloth(hex, lean, [x, x + w, LINE], [x + 0.05, x + w - 0.03, 1.1], [x + 0.01, x + w - 0.06, y + 0.14]); cloth(border, lean, [x + 0.01, x + w - 0.06, y + 0.14], [x + 0.01, x + w - 0.05, y]); };
  const shirt = (x, k, hex, lean) => { // pegged by the shoulders, its short sleeves hanging
    cloth(hex, lean, [x - 0.24 * k, x + 0.24 * k, LINE], [x - 0.25 * k, x + 0.25 * k, LINE - 0.72 * k]);
    for (const s of [-1, 1]) { const [a, b] = [x + s * 0.235 * k, x + s * 0.42 * k], [c, d] = [x + s * 0.25 * k, x + s * 0.4 * k]; cloth(hex, lean, s < 0 ? [b, a, LINE - 0.1 * k] : [a, b, LINE - 0.1 * k], s < 0 ? [d, c, LINE - 0.38 * k] : [c, d, LINE - 0.38 * k]); }
  };
  sari(-2.85, 0.95, 0.24, 0x8f6766, 0x857a5a, 0.16);
  shirt(-1.4, 1, 0xa9a498, -0.1);
  shirt(-0.42, 0.86, 0x7389a0, 0.12);
  for (const x of [0.12, 0.35]) cloth(0x45484f, 0.05, [x, x + 0.21, LINE], [x + 0.02, x + 0.2, 0.88]);
  sari(0.72, 0.72, 0.36, 0x91815c, 0x704840, -0.12);
  cloth(0x7f9484, 0.1, [1.6, 1.98, LINE], [1.6, 1.98, 1.3]);
  cloth(0xa39c90, 0.2, [2.08, 2.9, LINE], [2.1, 2.86, 0.78]);
  for (const g of parts) g.scale(1 / 6, 1, 1);
  return mergeGeometries([...parts, dyed(new THREE.BoxGeometry(1, 0.012, 0.012).translate(0, 1.92, 0), 0x8a8578),
    ...[-0.5, 0.5].map((x) => dyed(new THREE.CylinderGeometry(0.03, 0.03, 1, 3, 1, true).scale(0.25, 2.02, 1).translate(x, 1.01, 0), 0x4a4238))]); // the poles thin, for they are drawn out with the line
}

/**
 * A clump of n leaves out of (x, y), reaching `far` and `high`: two triangles each, broad in the middle and
 * bent over to a point, dark at the heart and pale at the tips. Lit as one round bush, not leaf by leaf.
 */
function leaves(n, x, y, far, high, hex, width = 0.3) {
  const at = [], up = [], tone = [], c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + x * 5, inner = i % 3 === 0, r = far * (inner ? 0.5 : 0.85 + 0.15 * (i % 2)), h = high * (inner ? 1 : 0.7 - 0.14 * (i % 2)), w = far * width;
    const [cx, sz] = [Math.cos(a), Math.sin(a)], on = (k, t, side) => [x + cx * r * k - sz * w * side, y + h * t, sz * r * k + cx * w * side];
    const foot = on(0.05, 0, 0), left = on(0.55, 0.85, 1), right = on(0.55, 0.85, -1), tip = on(1.1, inner ? 1.1 : 0.72, 0);
    at.push(...foot, ...right, ...left, ...left, ...right, ...tip);
    for (const k of [0.45, 0.95, 0.95, 0.95, 0.95, 1.35]) { up.push(cx * 0.45, 0.8, sz * 0.45); tone.push(c.r * k, c.g * k, c.b * k); }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', at, 3], ['normal', up, 3], ['uv', new Float32Array(n * 12), 2], ['color', tone, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.normalizeNormals();
  return g;
}

/** For leaves: both sides are lit alike, where three.js would turn the undersides from the sun and draw them black. */
function leafLit() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  mat.surface = 0;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n    normal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => 'facade-leaves';
  return mat;
}

/** Potted plants in a row 4 m long, a clay pot and a clump of leaves each and no two of a size. */
function potsGeometry() {
  const pots = [[-1.75, 0.34, 0.75, 0x46632f], [-1.05, 0.26, 0.5, 0x5d7434], [-0.4, 0.4, 1.1, 0x3b5a2d], [0.62, 0.28, 0.55, 0x66753a], [1.35, 0.36, 0.85, 0x486a34]];
  return mergeGeometries(pots.flatMap(([x, r, h, leaf], i) => [
    dyed(new THREE.CylinderGeometry(r * 0.72, r * 0.5, r * 1.1, 5, 1, true).rotateY(i).translate(x, r * 0.55, 0), 0x84492f),
    leaves(i % 2 ? 8 : 9, x, r * 0.95, r * 1.7, h, leaf, i % 2 ? 0.3 : 0.23),
  ]));
}

/** A string cot with its bedding folded on it, two pails and a low heap of spare bricks, in a row 4 m long. */
function cotGeometry() {
  const box = (w, h, d, x, y, z, hex, turn = 0) => trimmed(dyed(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y + h / 2, z), hex), (at) => at.y < y + 1e-3);
  const pail = (x, z, r, hex) => dyed(new THREE.CylinderGeometry(r, r * 0.75, r * 2, 6, 1, true).translate(x, r, z), hex);
  const rim = (x, z, r) => dyed(new THREE.CircleGeometry(r, 6).rotateX(-Math.PI / 2).translate(x, r * 1.7, z), 0x2c3236);
  return mergeGeometries([
    box(1.9, 0.07, 0.92, -0.95, 0.4, 0, 0x5b3d26), box(1.74, 0.015, 0.76, -0.95, 0.47, 0, 0x9a8a68), box(0.5, 0.16, 0.66, -1.5, 0.485, 0, 0x6d3f45),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, k]) => dyed(new THREE.CylinderGeometry(0.035, 0.03, 0.47, 3, 1, true).translate(-0.95 + i * 0.9, 0.235, k * 0.41), 0x4a301e)),
    pail(0.42, 0.16, 0.17, 0x35607c), rim(0.42, 0.16, 0.17), pail(0.78, -0.18, 0.15, 0x7d3a30), rim(0.78, -0.18, 0.15),
    box(0.95, 0.3, 0.5, 1.5, 0, 0, 0x7d4531), box(0.5, 0.14, 0.42, 1.36, 0.3, 0.02, 0x8a4f38, 0.12),
  ]);
}

/** A sheet of corrugated tin on four thin posts, high at the back (-Z); makeRoofMaterial paints whatever is upright as dark wood. */
function leanGeometry() {
  const drop = (z) => 0.95 - 0.1 * z, sheet = new THREE.BoxGeometry(1, 0.02, 1), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + drop(p.getZ(i)) - 0.01);
  return mergeGeometries([sheet, ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, k]) => { const h = drop(k * 0.46) - 0.02; return new THREE.CylinderGeometry(0.013, 0.013, h, 3, 1, true).translate(i * 0.47, h / 2, k * 0.46); })]);
}

/** A clay trough of plants for a balcony rail, a metre long to be drawn out to about 2.2. */
function planterGeometry() {
  const green = [leaves(4, -0.75, 0.2, 0.36, 0.5, 0x4f6d33, 0.34), leaves(3, 0, 0.2, 0.34, 0.36, 0x647638, 0.36), leaves(3, 0.72, 0.2, 0.36, 0.46, 0x46642f, 0.34)];
  return mergeGeometries([trimmed(dyed(new THREE.BoxGeometry(2, 0.22, 0.26).translate(0, 0.11, 0), 0x84492f), (at) => at.y < 1e-3), ...green]).scale(1 / 2.2, 1, 1);
}

/** The parapet round a whole roof as one part: outside, top and inside, no floor. Its walls come out thicker on a wider roof. */
function parapetGeometry() {
  const at = [], t = 0.014, ring = (r) => [[-r, r], [r, r], [r, -r], [-r, -r]], out = ring(0.5), inn = ring(0.5 - t);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, quad = (a, b, c, d) => at.push(...a, ...b, ...c, ...a, ...c, ...d), p = ([x, z], y) => [x, y, z];
    quad(p(out[i], 0), p(out[j], 0), p(out[j], 1), p(out[i], 1));
    quad(p(out[i], 1), p(out[j], 1), p(inn[j], 1), p(inn[i], 1));
    quad(p(inn[j], 0), p(inn[i], 0), p(inn[i], 1), p(inn[j], 1));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

/** A panelled double door with a lit glazed upper half; `lit` paints only what shines at night. */
function drawDoor(g, lit) {
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  box(0, 0, 256, 400, lit ? '#000' : '#2e1c12');
  const glow = g.createLinearGradient(0, 0, 0, 290);
  glow.addColorStop(0, '#e8c27c'); glow.addColorStop(1, '#4a3320');
  box(20, 18, 216, 54, glow);
  for (const x of [20, 136]) {
    box(x, 90, 100, 200, glow);
    box(x + 48, 90, 4, 200, '#1c110a'); box(x, 176, 100, 4, '#1c110a');
    if (!lit) { box(x + 8, 308, 84, 68, '#22140c'); box(x + 14, 314, 72, 56, '#3a2417'); }
  }
  if (!lit) { box(126, 82, 4, 318, '#0e0805'); box(108, 214, 9, 52, '#c99a3c'); box(139, 214, 9, 52, '#c99a3c'); box(0, 388, 256, 12, '#8a7a5a'); }
}

/** Parts that are solid building, always drawn; `near` parts are only worth drawing close by. */
export function makeKit(windowMaterial) {
  const std = (extra) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...extra });
  const trim = makeTrimMaterial();
  const metal = std({ color: 0x6c7075, metalness: 0.55, roughness: 0.55 });
  // a gabled roof, ridge along X
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0,
  ], 3));
  gable.computeVertexNormals();
  const roofing = makeRoofMaterial();
  const door = std({
    map: canvasTexture(256, 400, (g) => drawDoor(g, false)),
    emissiveMap: canvasTexture(256, 400, (g) => drawDoor(g, true)),
    emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.4,
  });
  // a sloping canvas with a hanging valance along its front edge
  const awning = mergeGeometries([
    new THREE.BoxGeometry(1, 0.05, 1).rotateX(0.3),
    new THREE.BoxGeometry(1, 0.27, 0.03).translate(0, -0.28, 0.478),
  ]);
  // a plate hung out from the wall on a bracket, which lies towards +X
  const bracket = new THREE.BoxGeometry(0.22, 0.07, 0.04).translate(0.56, 0.36, 0);
  bracket.attributes.uv.array.fill(0);
  const blade = mergeGeometries([new THREE.BoxGeometry(1, 1, 0.1), bracket]);
  // the black plastic water tank on its steel stand; and a dish for the television
  const ribbed = [[0.47, 0.4], [0.5, 0.43], [0.5, 0.52], [0.475, 0.535], [0.5, 0.55], [0.5, 0.65], [0.475, 0.665], [0.5, 0.68], [0.5, 0.8],
    [0.46, 0.86], [0.3, 0.91], [0.16, 0.925], [0.16, 0.97], [0, 0.98]];
  const tank = trimmed(mergeGeometries([
    new THREE.LatheGeometry(ribbed.map(([r, y]) => new THREE.Vector2(r, y)), 12).toNonIndexed(),
    new THREE.BoxGeometry(1, 0.03, 1).translate(0, 0.385, 0).toNonIndexed(),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.BoxGeometry(0.05, 0.38, 0.05).translate(x * 0.45, 0.19, z * 0.45).toNonIndexed()),
    ...[-1, 1].flatMap((s) => [new THREE.BoxGeometry(0.95, 0.03, 0.03).translate(0, 0.16, s * 0.45).toNonIndexed(), new THREE.BoxGeometry(0.03, 0.03, 0.95).translate(s * 0.45, 0.16, 0).toNonIndexed()]),
  ]), (at) => at.y < 1e-3);
  const tankFar = trimmed(mergeGeometries([ // the same without its ribs, from across the street on
    new THREE.LatheGeometry([[0.5, 0.4], [0.5, 0.8], [0.3, 0.91], [0, 0.97]].map(([r, y]) => new THREE.Vector2(r, y)), 8).toNonIndexed(),
    new THREE.BoxGeometry(1, 0.03, 1).translate(0, 0.385, 0).toNonIndexed(),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.CylinderGeometry(0.035, 0.035, 0.38, 3, 1, true).translate(x * 0.45, 0.19, z * 0.45).toNonIndexed()),
  ]), (at) => at.y > 0.36 && at.y < 0.38); // nor the underside of its stand
  // a plant unit: casing with two fan housings on top
  const plant = mergeGeometries([
    new THREE.BoxGeometry(1, 0.7, 1).translate(0, 0.35, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 6).translate(-0.24, 0.85, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 6).translate(0.24, 0.85, 0),
  ]);
  const kit = {
    body: { geometry: walls(), material: windowMaterial, shadow: true },
    cap: { geometry: unit(), material: trim },
    topcap: { geometry: walls(), material: windowMaterial, shadow: true }, // the walls of a top floor out of town: outskirts.js drops it with the other caps, far off
    capring: { geometry: parapetGeometry(), material: trim, to: 800 }, // about a pixel high beyond that
    fin: { geometry: unit(), material: trim, to: 560 },
    crown: { geometry: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), material: roofing },
    gable: { geometry: gable, material: roofing },
    tank: { geometry: tankFar, near: tank, material: std({ roughness: 0.55 }), to: 540 },
    dish: { geometry: dishGeometry(), material: std({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), to: 180 },
    washing: { geometry: washingGeometry(), material: std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), to: 200 },
    pots: { geometry: potsGeometry(), material: leafLit(), to: 160 },
    cot: { geometry: cotGeometry(), material: std({ vertexColors: true, roughness: 0.95 }), to: 160 },
    lean: { geometry: leanGeometry(), material: roofing, to: 520 },
    plant: { geometry: plant, material: metal, to: 450 },
    awning: { geometry: awning, material: makeAwningMaterial(), to: 320 },
    sign: { geometry: blade, material: makeBladeMaterial(), to: 280 },
    door: { geometry: unit(), material: door, to: 260 },
    canopy: { geometry: unit(), material: metal, to: 450 },
  };
  // whoever draws the walls gets the relief added to the same scene
  const near = (relief = new Relief());
  windowMaterial.onBeforeRender = (renderer, scene) => { if (near.parent !== scene) scene.add(near); };
  return kit;
}

/** How solid each kind of part is, for a size of w, h, d: boxes [x0, x1, y0, y1, z0, z1] in its own axes. The rest are flat, or have theirs from solid(). */
const BODIES = {
  awning: (w, h, d) => [[-w / 2, w / 2, -0.4, 0.2, -d / 2, d / 2]],
  sign: (w, h) => [[-w / 2, w / 2, -h / 2, h / 2, -0.06, 0.06]],
  canopy: (w, h, d) => [[-w / 2, w / 2, 0, h, -d / 2, d / 2]],
  capring: (w, h, d) => { // the four walls of a parapet
    const a = Math.max(0.2, w * 0.014), b = Math.max(0.2, d * 0.014);
    return [[-w / 2, w / 2, 0, h, -d / 2, b - d / 2], [-w / 2, w / 2, 0, h, d / 2 - b, d / 2], [-w / 2, a - w / 2, 0, h, -d / 2, d / 2], [w / 2 - a, w / 2, 0, h, -d / 2, d / 2]];
  },
  dish: (w, h) => [[-w * 0.4, w * 0.4, 0, h * 0.9, -w * 0.4, w * 0.4]],
  washing: (w, h) => [[-w / 2, w / 2, 0, h * 1.9, -0.12, 0.12]],
  pots: (w, h) => [[-2.05, 1.75, 0, h * 0.8, -0.4, 0.4]],
  cot: (w) => [[-1.9 * w, 2 * w, 0, 0.5, -0.45, 0.45]],
};

/** Collects parts by kind. `solid(x, z, w, d, y0, y1, slope)` registers collision; `slope` is for a pitched roof. */
export class Sink {
  /** `part(minX, maxX, minZ, maxZ, y0, y1)` does the same for what stands off the walls, or on the roof. */
  constructor(solid, part) {
    this.solid = solid;
    this.part = part;
    this.parts = {};
    this.fronts = []; // ground floors the shader lines with shops
  }

  /** `look` is for walls: the style of the building they belong to, if that is not the one its own place would give. */
  add(kind, x, y, z, w, h, d, color, yaw = 0, look = null) {
    if (WALLS.has(kind)) {
      color = dressWall(color, look ?? styleOf(x, z), y + h);
      if (y < 0.5 && h > 6) this.fronts.push({ x, z, w, d, yaw });
    }
    if (this.part && BODIES[kind]) {
      const turn = Math.round(yaw / (Math.PI / 2)), c = [1, 0, -1, 0][turn & 3], s = [0, 1, 0, -1][turn & 3]; // all of them stand square
      for (const [u0, u1, y0, y1, v0, v1] of BODIES[kind](w, h, d)) {
        const a = u0 * c + v0 * s, b = u1 * c + v1 * s, e = v0 * c - u0 * s, f = v1 * c - u1 * s;
        this.part(x + Math.min(a, b), x + Math.max(a, b), z + Math.min(e, f), z + Math.max(e, f), y + y0, y + y1);
      }
    }
    (this.parts[kind] ??= []).push({ x, z, matrix: matrix(x, y, z, w, h, d, yaw), color });
  }
}

/** Awnings, hanging signs and a door along the sides of a ground floor. */
function shopfront(sink, rng, x, z, w, d) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (rng() < 0.18) continue;
    const across = nz ? w : d, out = (nz ? d : w) / 2;
    const yaw = Math.atan2(nx, nz);
    const at = (along, off) => [x + nx * (out + off) + nz * along, z + nz * (out + off) - nx * along];
    const span = across * (0.3 + rng() * 0.4), shift = (rng() - 0.5) * (across - span) * 0.8;
    const [ax, az] = at(shift, 0.65);
    sink.add('awning', ax, 3.3, az, span, 1, 1.4, pick(AWNING), yaw);
    const [sx, sz] = at(shift + span * 0.5, 0.65); // hung above the lettered fascia, never across a name
    sink.add('sign', sx, 5.15, sz, 1.1, 0.56, 1, pick(SIGN), yaw + Math.PI / 2);
    const [dx, dz] = at(shift - span * 0.2, 0.06);
    sink.add('door', dx, 0, dz, 1.8, 2.8, 0.15, undefined, yaw);
  }
}

/**
 * A way in: a step, a tall door and a shallow hood over it. All of it stays under the lettered
 * fascia (3.62 to 4.45 m), and there are no pillars: standing out from the wall, they cut the names.
 */
function entrance(sink, rng, x, z, w, d, color) {
  const [nx, nz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][Math.floor(rng() * 4)];
  const yaw = Math.atan2(nx, nz), out = (nz ? d : w) / 2;
  const at = (along, off) => [x + nx * (out + off) + nz * along, z + nz * (out + off) - nx * along];
  const [sx, sz] = at(0, 0.9);
  sink.add('cap', sx, 0, sz, 7, 0.3, 1.8, color, yaw);
  sink.part?.(sx - (nz ? 3.5 : 0.9), sx + (nz ? 3.5 : 0.9), sz - (nz ? 0.9 : 3.5), sz + (nz ? 0.9 : 3.5), 0, 0.3);
  const [cx, cz] = at(0, 0.5);
  sink.add('canopy', cx, 3.42, cz, 4.4, 0.18, 1, undefined, yaw);
  const [dx, dz] = at(0, 0.08);
  sink.add('door', dx, 0, dz, 3.4, 3.5, 0.18, undefined, yaw);
}

/**
 * Tanks and a little plant round the rim of a top roof, in step with its area; the middle stays clear to land on.
 * It rolls its own dice, so the buildings that follow are unchanged.
 */
function clutter(sink, x, y, z, w, d, trim, office) {
  const dice = diceAt(x, z, Math.round(y * 7));
  const area = w * d, between = (a, b) => a + dice() * (b - a);
  const rim = (kind, bw, bh, bd = bw, color) => {
    const sx = (w - bw) / 2 - 1.2, sz = (d - bd) / 2 - 1.2;
    if (sx < 0 || sz < 0) return;
    const out = (dice() < 0.5 ? -1 : 1) * between(0.7, 1), along = between(-1, 1), flip = dice() < 0.5;
    const px = x + sx * (flip ? out : along), pz = z + sz * (flip ? along : out);
    if (kind === 'tank') standTank(sink, px, y, pz, bw / 2.1);
    else sink.add(kind, px, y, pz, bw, bh, bd, color);
    if (kind === 'cap' || kind === 'plant' || kind === 'canopy') sink.solid(px, pz, bw, bd, y - SLAB, y + bh);
  };
  for (let i = Math.min(1, Math.round(area / 350)); i > 0; i--) rim('cap', between(3, 6), between(2.6, 3.6), between(3, 5), trim);
  for (let i = Math.min(1, Math.round(area / 280)); i > 0; i--) rim('tank', between(2.1, 2.9));
  if (office) for (let i = Math.min(2, Math.round(area / 300)); i > 0; i--) rim(i % 2 ? 'plant' : 'canopy', between(2, 3.6), between(1.2, 2), between(1.8, 2.6));
  else if (y < 60 && dice() < Math.min(0.6, area / 900)) for (let i = area > 420 ? 2 : 1; i > 0; i--) rim('washing', between(5, 7), 1, 1);
}

/**
 * A plastic water tank on its stand, s being 1 for an ordinary black one of 2.1 m; `squat` makes it lower.
 * As solid as it looks, unless `solid` is off because the row it stands in is one box.
 */
function standTank(sink, x, y, z, s, color = BLACK, squat = 1, solid = true) {
  sink.add('tank', x, y, z, 2.1 * s, 3.5 * s * squat, 2.1 * s, color);
  if (solid) sink.solid(x, z, 1.9 * s, 1.9 * s, y - 0.3, y + 3.3 * s * squat);
}

/** Tanks, a stair head, a dish and on an office some plant, scattered on a flat roof. */
function rooftop(sink, rng, x, y, z, w, d, trim, office) {
  if (w < 9 || d < 9) return;
  const spot = () => [x + (rng() - 0.5) * (w - 6), z + (rng() - 0.5) * (d - 6)];
  { // the stair head: always one, though the town's dice only ever placed seven in ten
    const [px, pz] = rng() < 0.7 ? spot() : [x + (w / 2 - 3.6) * (z % 2 < 1 ? 1 : -1), z - d / 2 + 3.4];
    sink.add('cap', px, y, pz, 4, 3.2, 3.4, trim); sink.solid(px, pz, 4, 3.4, y - SLAB, y + 3.2);
  }
  // water tanks, one or a row of them and that as one box, black or now and then white or blue
  let n = rng() < 0.12 ? 0 : 1 + Math.floor(rng() * 3), [px, pz] = spot(), s = 0.85 + rng() * 0.35, last = px, odd = diceAt(px, pz, 0x5a);
  const tint = odd() < 0.3 ? PLASTIC[Math.floor(odd() * PLASTIC.length)] : BLACK;
  for (let i = 0; i < n; i++) {
    const at = px + i * 2.6 * s;
    if (i && at > x + w / 2 - 2) break;
    standTank(sink, i ? at : Math.min(at, x + w / 2 - 2), y, pz, s, tint, 1, false);
    last = at;
  }
  if (n) sink.solid((px + last) / 2, pz, last - px + 1.9 * s, 1.9 * s, y - 0.3, y + 3.3 * s);
  if (rng() < 0.7) { const [px, pz] = spot(); sink.add('dish', px, y, pz, 1.3, 1.5, 1.3, undefined, 0.1 + rng() * 0.6); }
  const units = Math.floor(rng() * 3);
  for (let i = 0; i < units; i++) {
    const [px, pz] = spot(), size = [1.8 + rng() * 1.6, 1.4 + rng(), 1.6 + rng() * 1.4], yaw = rng() < 0.5 ? 0 : Math.PI / 2;
    if (!office) continue;
    sink.add('plant', px, y, pz, ...size, undefined, yaw);
    sink.solid(px, pz, size[yaw ? 2 : 0], size[yaw ? 0 : 2], y - SLAB, y + size[1]);
  }
}

// How far a roof slab stands above the walls under it. The collision goes up with it, so that
// boots rest on the roof that is drawn.
const SLAB = 0.8;

/** A band a little wider than the walls, casting a line of shade; on a roof, with a parapet wall round it. */
function cornice(sink, x, y, z, w, d, color, parapet = true) {
  sink.add('cap', x, y - 0.5, z, w + 0.9, 0.5 + SLAB, d + 0.9, color);
  if (parapet) sink.add('capring', x, y + SLAB, z, w + 0.8, 0.75, d + 0.8, color);
}

/** A sink that also notes in `taken` what stands where, as [x, z, w, d, its top]. */
const noting = (sink, taken) => ({
  add(kind, x, y, z, w, h, d, color, yaw = 0, look = null) {
    const long = { washing: w, pots: 4, dish: 1.3 }[kind], turned = Math.abs(Math.sin(yaw)) > 0.7;
    if (long) taken.push(turned && kind !== 'dish' ? [x, z, 1, long, y + 1] : [x, z, long, kind === 'dish' ? 1.3 : 1, y + 1]);
    sink.add(kind, x, y, z, w, h, d, color, yaw, look);
  },
  part: (...box) => sink.part?.(...box),
  solid(x, z, w, d, y0, y1, slope) { taken.push([x, z, w, d, y1]); sink.solid(x, z, w, d, y0, y1, slope); },
});

/**
 * What people have put on a flat roof over the years: a stretch of it laid higher, or parted off by a low
 * wall, and round the rim `count` things such as a store room, tanks, a tin lean-to, a cot, bricks or a pipe.
 * r: { x, z, w, d, y }, y being where boots rest; `taken` is what stands there already. A square of 5 m or
 * more is kept clear first, to land on, as near the middle as it goes. Parts beyond the town are kinds that
 * every tile there draws anyway.
 */
function lived(sink, dice, { x, z, w, d, y }, standing, count, { plaster, edge, town, rooms = false }) {
  const between = (a, b) => a + dice() * (b - a), any = (list) => list[Math.floor(dice() * list.length)];
  const taken = standing.filter((t) => t[4] > y + 0.1), box = town ? 'fin' : 'cap', area = w * d, foot = y - SLAB;
  const free = (px, pz, bw, bd, gap = 0.3) => taken.every(([tx, tz, tw, td]) => Math.abs(px - tx) >= (bw + tw) / 2 + gap || Math.abs(pz - tz) >= (bd + td) / 2 + gap);
  let clear = null;
  for (const size of [5.8, 5.2]) {
    const rx = w / 2 - size / 2 - 0.4, rz = d / 2 - size / 2 - 0.4;
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
      const at = [x + rx * i / 6, z + rz * j / 6], far = Math.hypot(rx * i, rz * j);
      if (rx >= 0 && rz >= 0 && (!clear || far < clear.far) && free(...at, size, size, 0)) clear = { at, far, size };
    }
    if (clear) break;
  }
  if (!clear) return; // too full as it is
  taken.push([...clear.at, clear.size, clear.size, y]);

  const sides = [[1, 0], [0, 1], [-1, 0], [0, -1]], turn = Math.floor(dice() * 4);
  let strip = null, raised = null;
  for (let k = 0; k < 4 && !strip && dice() < 0.9; k++) {
    const [nx, nz] = sides[(turn + k) % 4], half = (nx ? w : d) / 2, span = (nx ? d : w) - 0.5;
    const room = half - 0.25 - ((clear.at[0] - x) * nx + (clear.at[1] - z) * nz) - clear.size / 2; // from this side to the clear square
    const deep = Math.min(between(3.2, Math.max(5, half * 0.6)), room - 0.2);
    if (deep < 2.9) continue;
    const mid = half - 0.25 - deep / 2, px = x + nx * mid, pz = z + nz * mid, kind = dice();
    strip = [nx, nz];
    if (kind < 0.68) { // the shader lays each slab in a tone by its place, so this one is mostly of another
      raised = [px, pz, nx ? deep : span, nx ? span : deep];
      sink.add(box, px, y, pz, raised[2], 0.14, raised[3], plaster);
      sink.solid(...raised, foot, y + 0.14);
    }
    if (kind > (town ? 0.36 : 0.68)) for (const e of dice() < 0.5 ? [1, -1] : [-1, 1]) {
      const long = span * between(0.45, 0.72), off = mid - deep / 2 - 0.08, slip = e * (span - long) / 2;
      const wx = x + nx * off + nz * slip, wz = z + nz * off + nx * slip, bw = nx ? 0.16 : long, bd = nx ? long : 0.16;
      if (!free(wx, wz, bw, bd, 0.02)) continue;
      sink.add(box, wx, y, wz, bw, 0.85, bd, plaster);
      sink.solid(wx, wz, bw, bd, foot, y + 0.85);
      taken.push([wx, wz, bw, bd, y + 1]);
      break;
    }
  }
  const level = (px, pz) => (raised && Math.abs(px - raised[0]) < raised[2] / 2 && Math.abs(pz - raised[1]) < raised[3] / 2 ? y + 0.14 : y);
  /** Finds `long` by `deep` metres free along the rim and calls make(x, y, z, nx, nz, width, depth, yaw facing in). */
  const rim = (long, deep, make, inset = 0.4) => {
    for (let t = 0; t < 7; t++) {
      const [nx, nz] = strip && t < 3 && dice() < 0.6 ? strip : any(sides), side = nx ? d : w, slip = (dice() - 0.5) * (side - long - 0.9), out = (nx ? w : d) / 2 - inset - deep / 2;
      const px = x + nx * out + nz * slip, pz = z + nz * out + nx * slip, bw = nx ? deep : long, bd = nx ? long : deep;
      if (long > side - 0.9 || !free(px, pz, bw, bd)) continue;
      taken.push([px, pz, bw, bd, y + 1]);
      make(px, level(px, pz), pz, nx, nz, bw, bd, Math.atan2(-nx, -nz));
      return true;
    }
    return false;
  };
  const things = {
    room() {
      const long = between(2.8, 4.4), deep = between(2.5, 3.2), high = between(2.35, 2.8), pitched = dice() < 0.5, paint = any([plaster, plaster, edge, CONCRETE]), rise = 0.65;
      return rim(long, deep, (px, py, pz, nx, nz, bw, bd, yaw) => {
        sink.add('cap', px, py, pz, bw, high, bd, paint);
        sink.add('door', px - nx * (deep / 2 + 0.03), py, pz - nz * (deep / 2 + 0.03), 0.9, 2, 0.08, undefined, yaw);
        if (pitched) {
          sink.add('gable', px, py + high - 0.02, pz, long + 0.5, rise, deep + 0.6, dice() < 0.5 ? any(TIN) : any(CLAY), nx ? Math.PI / 2 : 0);
          sink.solid(px, pz, bw, bd, foot, py + high + rise, { base: py + high, rise, ax: nx ? 2 / (deep + 0.6) : 0, az: nz ? 2 / (deep + 0.6) : 0 });
        } else {
          const k = dice() < 0.6 ? 0.75 : 0;
          if (k) standTank(sink, px, py + high, pz, k, dice() < 0.4 ? any(PLASTIC) : BLACK, 0.86, false);
          sink.solid(px, pz, bw, bd, foot, py + high + 2.8 * k);
        }
      });
    },
    tank() {
      const n = dice() < 0.45 ? 2 : 1, k = between(0.55, 0.78), tint = dice() < 0.4 ? any(PLASTIC) : BLACK;
      return rim(2.25 * k * n, 2.1 * k, (px, py, pz, nx, nz) => {
        for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 2.25 * k; standTank(sink, px + nz * off, py, pz + nx * off, k, tint, 0.92); }
      });
    },
    lean() {
      const long = between(3.2, 4.8), deep = between(2.2, 2.8), high = between(2.15, 2.5), tint = any(SHEET);
      return rim(long, deep, (px, py, pz, nx, nz, bw, bd, yaw) => {
        sink.add('lean', px, py, pz, long, high, deep, tint, yaw);
        if (dice() < 0.7) sink.add('cot', px, py, pz, Math.min(1, long / 4.3), 1, 1, undefined, yaw);
        sink.solid(px, pz, bw, bd, foot, py + high * 0.95);
      });
    },
    washing() { const long = between(4, 6); return rim(long, 1.2, (px, py, pz, nx, nz, bw, bd, yaw) => sink.add('washing', px, py, pz, long, between(0.94, 1.05), 1, undefined, yaw + (dice() < 0.5 ? Math.PI : 0)), 1); },
    cot: () => rim(4, 1.1, (px, py, pz, nx, nz, bw, bd, yaw) => sink.add('cot', px, py, pz, 1, 1, 1, undefined, yaw + (dice() < 0.5 ? Math.PI : 0)), 0.5),
    pots: () => rim(4, 0.9, (px, py, pz, nx, nz, bw, bd, yaw) => sink.add('pots', px, py, pz, 1, between(0.85, 1.2), 1, undefined, yaw + (dice() < 0.5 ? Math.PI : 0)), 0.5),
    dish: () => rim(1.3, 1.3, (px, py, pz) => sink.add('dish', px, py, pz, 1.2, 1.4, 1.2, undefined, between(0.1, 0.7))),
    bricks: () => rim(1.5, 0.7, (px, py, pz, nx, nz, bw, bd) => {
      sink.add(box, px, py, pz, bw, 0.36, bd, BRICKS);
      sink.add(box, px + nz * 0.2, py + 0.36, pz + nx * 0.2, bw * 0.6, 0.16, bd * 0.8, BRICKS);
    }),
    pipe() { const long = Math.min(between(5, 9), Math.max(w, d) * 0.55); return rim(long, 0.3, (px, py, pz, nx, nz) => sink.add(box, px, py + 0.1, pz, nx ? 0.1 : long, 0.1, nx ? long : 0.1, PIPE), 0.45); },
  };
  const hung = standing.some((t) => t[4] === y + 1 && t[2] + t[3] > 5), menu = town ? ['tank', 'lean', 'lean', 'cot', 'pots', 'bricks', 'pipe', 'dish'] : ['tank', 'dish'];
  if (!hung && y < 45) menu.push('washing', 'washing');
  if (area > 420) menu.push(...(town ? ['lean', 'tank', 'pipe'] : ['tank']));
  if (rooms && dice() < (area > 420 ? 0.85 : 0.4) && things.room()) count--;
  for (let n = 0; n < count && menu.length;) {
    const name = menu.splice(Math.floor(dice() * menu.length), 1)[0], done = things[name]();
    if (done) { n++; if (area < 420) for (let i = menu.length; i--;) if (menu[i] === name) menu.splice(i, 1); } // on a small roof, one of a kind
  }
}

/** White ribs and floor bands standing off a tall glass block, a different arrangement to each building. */
function brace(sink, st, x, z, w, d, y0, y1) {
  if (!st.glass || y1 < 55) return;
  const frame = FRAMES[st.stone % FRAMES.length];
  const ribs = [3, 0, 1, 1][st.variant], every = [0, 5, 9, 7][st.variant];
  const from = Math.max(y0, 4.9);
  for (let i = 0; ribs && i <= ribs; i++) {
    const t = i / ribs - 0.5, wide = i === 0 || i === ribs ? 1.1 : 0.55;
    for (const s of [-1, 1]) {
      sink.add('fin', x + t * (w - wide), from, z + s * (d / 2 + 0.25), wide, y1 - from, 0.6, frame);
      sink.add('fin', x + s * (w / 2 + 0.25), from, z + t * (d - wide), 0.6, y1 - from, wide, frame);
    }
  }
  if (!every) return;
  for (let y = 1 + STOREY * every * Math.floor((Math.max(y0, 8) - 1) / (STOREY * every) + 1); y < y1 - 5; y += STOREY * every) {
    sink.add('cap', x, y - 0.4, z, w + 0.7, 0.9, d + 0.7, frame);
  }
}

/** The parapet and copings of a painted house: its own plaster, a little weathered towards bare cement. */
const parapet = (st, h, cement) => new THREE.Color(...coatOf(st.stone, st.shade, h)).lerp(cement, 0.2).multiplyScalar(0.84); // it catches the full sun

const VOID = { add() {}, solid() {} }; // takes parts that are only rolled for

/**
 * One city block: a plain slab of offices or flats under a flat roof, or two slabs of different heights
 * side by side; the tall ones stand on a low podium of shops. Glass has white ribs and floor bands, and
 * flats are cream with stacks of balconies. Returns its roof: { x, y, z, w, d, flat } where flat means
 * there is room to land on top (and put a helipad).
 *
 * The town is laid out by one run of dice, so this rolls exactly what the round, stepped and crowned
 * towers it once built did (into VOID, or not used); whatever is new rolls `own`.
 */
export function building(into, rng, x, z, w, d, h, color) {
  const taken = [], sink = noting(into, taken);
  h = Math.max(h, 9.2); // shops and a floor over them, at least
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const st = styleOf(x, z), own = diceAt(x, z, 0x2b7);
  const glass = st.glass && h > 34, stock = pick(glass ? GLASS_TRIM : TRIM); // the two lists are one length, so the dice fall as before
  const trim = glass ? stock : parapet(st, h, stock);
  /** One block of it, bw by bd round (bx, bz), with the roof to it. */
  const block = (bx, bz, bw, bd, y0, y1, coping = trim) => {
    sink.add('body', bx, y0, bz, bw, y1 - y0, bd, color, 0, st);
    // every block is capped by a slab; as wide as the walls only, so it never hangs over the street
    sink.solid(bx, bz, bw, bd, y0, y1 + SLAB);
    brace(sink, st, bx, bz, bw, bd, y0, y1);
    relief?.wall(bx, bz, bw, bd, y0, y1, color, st);
    cornice(sink, bx, y1, bz, bw, bd, coping);
  };
  const tall = h > 55, roll = rng(), stepped = tall && roll >= 0.08 && roll < 0.62;
  let tw = w, td = d, flat = true; // the roof that the dice after this expect
  if (tall && roll < 0.08) {
    rng(); rng(); if (rng() < 0.5) rng(); rng();
    flat = false;
  } else if (stepped) {
    for (let i = h > 120 ? 2 : 1; i > 0; i--) { rooftop(VOID, rng, x, 0, z, tw, td); tw *= 0.68 + rng() * 0.12; td *= 0.68 + rng() * 0.12; }
    if (rng() < 0.1) { rng(); rng(); rng(); flat = false; }
  }

  const homely = !glass && !tall, look = { plaster: trim, edge: new THREE.Color(...edgeOf(st.stone, st.variant, h)).multiplyScalar(0.84), town: Math.max(Math.abs(x), Math.abs(z)) < TOWN, rooms: true };
  let half = null; // the roof of the lower half, if there is one
  let bw = w, bd = d, shops = w; // the slab in the middle, which everything that lands comes down on, and the width of the shops below
  if (tall && roll < 0.62) {
    const foot = 1.3 + 2 * STOREY, turn = w === d ? own() < 0.5 : w < d, long = turn ? d : w, across = turn ? w : d;
    block(x, z, w, d, 0, foot, parapet(st, foot, stock));
    const pair = across > 30 && own() < 0.6;
    const deep = Math.max(across * (pair ? 0.5 : 0.58), Math.min(across * 0.92, Math.max(16.6, h / 7))), wide = long * 0.94; // never thin as a chimney
    [bw, bd] = turn ? [deep, wide] : [wide, deep];
    block(x, z, bw, bd, foot - 0.4, h);
    if (pair) { // the lower one slid along beside it, a storey or two of its flank left showing
      const s = own() < 0.5 ? -1 : 1, off = s * (deep / 2 + across * 0.11), slide = (own() - 0.5) * long * 0.24, low = 1.3 + STOREY * Math.floor((h * (0.62 + own() * 0.22)) / STOREY);
      const at = turn ? [x + off, z + slide, across * 0.22, long * 0.68] : [x + slide, z + off, long * 0.68, across * 0.22];
      block(...at, foot - 0.4, low);
      standTank(sink, at[0], low + SLAB, at[1], 1.1);
    }
  } else {
    if (rng() < 0.45) cornice(sink, x, 5.2, z, w, d, trim, false);
    const roomy = w > 12 && d > 12;
    if (h < 60 && roomy && rng() < 0.4) rng();
    else if (h > 34 && rng() < 0.35) rng();
    if (h > 21 && h < 56 && w > 24 && d > 14 && own() < 0.5) { // two halves of different heights
      const s = own() < 0.5 ? -1 : 1, low = 1.3 + STOREY * Math.floor((h - 1.3) / STOREY - 2);
      bw = shops = w * 0.56;
      block(x + s * w * 0.22, z, bw, d, 0, h);
      block(x - s * w * 0.28, z, w * 0.44, d * 0.88, 0, low, low > 34 ? trim : parapet(st, low, stock));
      standTank(sink, x - s * w * 0.28, low + SLAB, z - d * 0.2, 1);
      half = { x: x - s * w * 0.28, z, w: w * 0.44, d: d * 0.88, y: low + SLAB };
      x += s * w * 0.22;
    } else block(x, z, w, d, 0, h);
  }

  rooftop(sink, flat && tw >= 9 && td >= 9 ? rng : own, x, h + SLAB, z, bw, bd, trim, glass);
  clutter(sink, x, h + SLAB, z, bw, bd, trim, glass);
  if (homely) {
    const dice = diceAt(x, z, 0x3c9);
    lived(into, dice, { x, z, w: bw, d: bd, y: h + SLAB }, taken, look.town ? Math.min(7, 3 + Math.round(bw * bd / 220)) : 2, look);
    if (half) lived(into, dice, half, taken, look.town ? 4 : 2, look);
  }
  if (tall && rng() < 0.7) entrance(sink, rng, x, z, w, d, trim);
  else shopfront(sink, rng, x, z, shops, d);
  return { x, y: h, z, w: Math.min(tw, bw), d: Math.min(td, bd), flat, stand: h + SLAB };
}

/**
 * The flat roof of a house: its slab, in the plaster of the walls, over a painted ledge if there is one, and
 * a parapet round it.
 */
function terrace(sink, x, y, z, w, d, plaster, ledge, walled = true) {
  sink.add('cap', x, y - 0.2, z, w + 0.2, 0.2 + SLAB, d + 0.2, plaster);
  if (ledge) sink.add('cap', x, y - 0.38, z, w + 1, 0.2, d + 1, ledge);
  if (walled) sink.add('capring', x, y + SLAB, z, w + 0.2, 0.75, d + 0.2, plaster);
}

/**
 * A painted house of two to five floors, about as tall as h. Nearly all are flat-roofed: a terrace behind a
 * parapet, with the head of the stairs and on most a black water tank, usually on top of it (now and then a white
 * or blue one, or one built of cement); and then washing out to dry (one in five), plants in pots or a store under
 * a tin or tiled lean-to. On many the top floor is a smaller one, set back from
 * the street behind an open terrace. A few keep an old roof of clay tile. Often a shop below.
 *
 * Its new parts roll `own`, so the houses that follow in the town's run of dice are as they were.
 */
export function house(into, rng, x, z, w, d, h, color, tile) {
  const taken = [], sink = noting(into, taken);
  const rise = (2.6 + rng() * 2.4) * 0.85;
  const roof = rng() < 0.6 ? CLAY[Math.floor(rng() * CLAY.length)] : tile;
  const style = rng(), stock = TRIM[Math.floor(rng() * TRIM.length)];
  // Neighbours seldom match. From lot to lot, 18 m, the scale of heights is walked in steps of the golden
  // section, and so in town is that of colours; out there outskirts.js has chosen the colour by the place
  const walk = (a, b) => { const v = (x * a + z * b) / 18; return v - Math.floor(v); };
  const town = Math.max(Math.abs(x), Math.abs(z)) < TOWN, st = styleOf(x, z);
  if (town) st.stone = ROW[Math.floor(walk(0.382, 0.236) * ROW.length)];
  const own = diceAt(x, z, 0x11d), roll = style < 0.86 ? rng : own; // pitched roofs, once commoner, had none of these
  const sx = roll() < 0.5 ? 1 : -1, sz = roll() < 0.5 ? 1 : -1, s = 0.78 + roll() * 0.3, raised = roll() < 0.4, dish = roll() < 0.65 ? 0.1 + roll() * 0.6 : 0;
  roll();
  const floors = THREE.MathUtils.clamp(Math.round(1.75 + (h - 1) / STOREY * 0.4 + (walk(0.618, 0.414) - 0.5) * 5.4), 2, 5); // a storey or two between neighbours
  const back = floors > 2 && style < 0.94 && own() < 0.55; // the top floor set back
  const top = 1.3 + (floors - (back ? 1 : 0)) * STOREY + own() * (back ? 0.35 : 0.85); // one with no room on it can stand a little taller
  const plaster = parapet(st, top, stock), edge = new THREE.Color(...edgeOf(st.stone, st.variant, top)).multiplyScalar(0.84);
  const ledge = own() < 0.5 ? edge : null, y = top + SLAB;
  sink.add('body', x, 0, z, w, top, d, color, 0, st);
  relief?.wall(x, z, w, d, 0, top, color, st);
  if (style >= 0.94) {
    sink.add('cap', x, top - 0.25, z, w + 0.7, 0.55, d + 0.7, plaster);
    const turn = w < d;
    sink.add('gable', x, top + 0.3, z, (turn ? d : w) * 1.04, rise, (turn ? w : d) * 1.06, roof, turn ? Math.PI / 2 : 0);
    // walls and pitched roof as one, following the gable drawn above
    sink.solid(x, z, w, d, 0, top + 0.3 + rise, { base: top + 0.3, rise, ax: turn ? 2 / (w * 1.06) : 0, az: turn ? 0 : 2 / (d * 1.06) });
    if (rng() < 0.7) shopfront(sink, rng, x, z, w, d);
    return;
  }
  sink.solid(x, z, w, d, 0, y);
  // which way the street lies: away from the yard in the middle of the block
  const off = [x, z].map((v) => v - (Math.floor(v / PLOT) + 0.5) * PLOT), alongX = Math.abs(off[0]) > Math.abs(off[1]) || (Math.abs(off[0]) === Math.abs(off[1]) && own() < 0.5);
  const front = Math.sign(off[alongX ? 0 : 1]) || 1;
  // which of the things above this roof has, most of them where it is one wide slab; pots are for the town only,
  // where they cost no further draws
  const plan = walk(0.755, 0.57), laundry = plan < (back ? 0.1 : 0.32), potted = town && (back ? plan >= 0.1 && plan < 0.3 : plan >= 0.24), store = back && plan >= 0.6 && plan < 0.71;
  const water = own(), black = water < (back ? 0.62 : 0.8), plastic = !black && water < (back ? 0.72 : 0.9), cement = !black && !plastic && water < (back ? 0.8 : 0.96);
  const tank = (px, py, pz, k, squat, solid) => standTank(sink, px, py, pz, k, black ? BLACK : PLASTIC[Math.floor(own() * PLASTIC.length)], black ? squat : squat * 0.9, solid);
  /** The head of the stairs, in the corner of a roof at height `at`, with the tank on top: one box for both, so the room is hardly wider than the tank. */
  const stairs = (hx, hz, bw, bd, at, beside) => {
    const y = at + SLAB, over = !beside && (black || plastic), k = Math.min(0.92, s);
    sink.add('cap', hx, y, hz, bw, 2.6, bd, plaster);
    if (at === top) sink.add('cap', hx, y + 2.6, hz, bw + 0.4, 0.18, bd + 0.4, edge); // not so high up that nobody sees it
    sink.add('door', hx - sx * (bw / 2 + 0.03), y, hz, 0.95, 2.05, 0.08, undefined, -sx * Math.PI / 2);
    if (over) tank(hx, y + 2.78, hz, k, 0.86, false);
    if (cement) sink.add('cap', hx, y + 2.78, hz, bw - 0.4, 1.2, bd - 0.4, CONCRETE); // a cement tank built over the stairs
    sink.solid(hx, hz, bw, bd, at, y + (over ? 2.78 + 2.8 * k : cement ? 3.98 : 2.78));
  };
  let hut, face; // what stands on the terrace, [x, z, w, d], and the way its open side looks
  if (back) {
    const bw = w * (alongX ? 0.5 + own() * 0.14 : own() < 0.45 ? 1 : 0.68), bd = d * (alongX ? (own() < 0.45 ? 1 : 0.68) : 0.5 + own() * 0.14);
    const bx = x + (alongX ? -front : sx) * (w - bw) / 2, bz = z + (alongX ? sz : -front) * (d - bd) / 2, high = 1.3 + floors * STOREY;
    sink.add(town ? 'body' : 'topcap', bx, top - 0.4, bz, bw, high - top + 0.4, bd, color, 0, st);
    sink.solid(bx, bz, bw, bd, top, high + SLAB);
    relief?.wall(bx, bz, bw, bd, 1.95 + (floors - 2) * STOREY, high, color, st); // from its own floor line, as the shader counts them
    terrace(sink, x, top, z, w, d, plaster, ledge);
    terrace(sink, bx, high, bz, bw, bd, plaster, own() < 0.4 ? edge : null, own() < 0.5);
    stairs(bx + sx * (bw / 2 - 1.7), bz + sz * (bd / 2 - 1.6), 2.6, 2.4, high, false);
    if (dish && own() < 0.4) sink.add('dish', bx - sx * bw * 0.3, high + SLAB, bz - sz * bd * 0.25, 1.2, 1.4, 1.2, undefined, dish);
    hut = [bx, bz, bw, bd]; face = alongX ? [front, 0] : [0, front];
  } else {
    terrace(sink, x, top, z, w, d, plaster, ledge);
    // the head of the stairs, in one corner, as solid as it looks, and the tank beside it or on top
    const beside = !raised && own() < 0.2, bw = beside ? Math.min(4.2, w * 0.36) : 2.8, bd = beside ? Math.min(3.8, d * 0.36) : 2.6, hx = x + sx * (w / 2 - bw / 2 - 0.4), hz = z + sz * (d / 2 - bd / 2 - 0.4);
    stairs(hx, hz, bw, bd, top, beside);
    if (beside && (black || plastic)) tank(x - sx * w * 0.32, y, hz, s, 1, true);
    if (dish && own() < 0.8) sink.add('dish', x - sx * w * 0.38, y, z - sz * d * 0.36, 1.2, 1.4, 1.2, undefined, dish);
    hut = [hx, hz, bw, bd]; face = [0, -sz];
  }
  const [bx, bz, bw, bd] = hut, [nx, nz] = face, open = nx ? w - bw : d - bd; // the depth of open terrace before it
  const room = nx ? d : w; // and how wide it is
  if (store) { // a store against it, under half a pitched roof whose other half is inside the wall
    const deep = Math.min(2.6, open * 0.4), wide = Math.min(4.4, (nx ? bd : bw) - 0.6), tall = 2.1, lift = 0.6, side = ((nx ? bd : bw) - wide) / 2 - 0.28, slip = side * (own() < 0.5 ? -1 : 1);
    const wx = bx + nx * bw / 2 + nz * slip, wz = bz + nz * bd / 2 + nx * slip, px = wx + nx * deep / 2, pz = wz + nz * deep / 2, sheet = own() < 0.6 ? TIN[Math.floor(own() * TIN.length)] : CLAY[Math.floor(own() * CLAY.length)];
    sink.add('cap', px, y, pz, nx ? deep : wide, tall, nx ? wide : deep, plaster);
    sink.add('gable', wx, y + tall - 0.02, wz, wide + 0.5, lift, deep * 2 + 0.7, sheet, nx ? Math.PI / 2 : 0);
    sink.solid(wx, wz, nx ? deep * 2 : wide, nx ? wide : deep * 2, top, y + tall + lift, { base: y + tall, rise: lift, ax: nx ? 1 / (deep + 0.35) : 0, az: nz ? 1 / (deep + 0.35) : 0 });
  }
  /** Stands a part `out` from the hut and `along` the terrace. */
  const stand = (kind, out, along, long, tall, yaw) => sink.add(kind, nx ? bx + nx * (bw / 2 + out) : x + along, y, nx ? z + along : bz + nz * (bd / 2 + out), long, tall, 1, undefined, (nx ? Math.PI / 2 : 0) + yaw);
  if (laundry) { // out to dry across the open terrace, one line or two
    const long = Math.min(6.5, room * 0.4), slip = (own() - 0.5) * (room - long - 2) * 0.7, flip = own() < 0.5 ? Math.PI : 0;
    for (let i = own() < (back ? 0.2 : 0.55) ? 2 : 1; i > 0; i--) stand('washing', open * 0.62 - (i - 1) * 1.3, slip + (i - 1) * 0.8, long, 0.95 + own() * 0.1, flip + i * Math.PI);
  }
  if (potted) { // along the parapet, and on a wide roof down the side that has no stairs as well
    stand('pots', open - 0.95, (own() < 0.5 ? -1 : 1) * room * (0.12 + own() * 0.2), 1, 0.85 + own() * 0.35, own() < 0.5 ? Math.PI : 0);
    if (!back && own() < 0.5) sink.add('pots', x - sx * (w / 2 - 0.95), y, z + sz * d * (own() * 0.3 - 0.05), 1, 0.85 + own() * 0.35, 1, undefined, own() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  }
  // and what has gathered on it since; before a top floor, its terrace and its own roof are two
  const look = { plaster, edge, town }, dice = diceAt(x, z, 0x3c9);
  if (back) {
    const at = nx ? { x: x + nx * bw / 2, z, w: open, d } : { x, z: z + nz * bd / 2, w, d: open };
    lived(into, dice, { ...at, y }, taken, town ? 2 + Math.floor(dice() * 2) : 1, look);
    lived(into, dice, { x: bx, z: bz, w: bw, d: bd, y: 1.3 + floors * STOREY + SLAB }, taken, town ? 1 + Math.floor(dice() * 2) : 0, look);
  } else lived(into, dice, { x, z, w, d, y }, taken, town ? 3 + Math.floor(dice() * 2) : 1, { ...look, rooms: true });
  if (rng() < 0.7) shopfront(sink, rng, x, z, w, d);
}
