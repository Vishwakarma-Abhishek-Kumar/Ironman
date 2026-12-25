import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowColor, mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { makeTrimMaterial, makeRoofMaterial, makeAwningMaterial, makeBladeMaterial, canvasTexture, toneFaces } from './facade.js';

// Architecture assembled from a small kit of instanced parts: podiums, setbacks, round and
// octagonal towers, cornices, crowns, rooftop plant, shopfronts and chimneys. Every part is a
// handful of triangles, so thousands of different buildings cost little more than plain boxes.

const colors = (list) => list.map((c) => new THREE.Color(c));
const TRIM = colors([0xa8977a, 0x8f8676, 0x6b5142, 0x3f434a, 0x9c7f61]);
const AWNING = colors([0xb8342b, 0x1f5f8b, 0x2f7a52, 0xd9962a, 0x5b3a78, 0x20242b]);
const SIGN = colors([0x3fe0ff, 0xff5fa8, 0xffc24a, 0x7dff9a, 0xff6b4a, 0xffffff]).map((c) => glowColor(c.getHex(), 1.3));
const COPPER = colors([0x3f7f6f, 0x5a3a2c, 0x363d48, 0x6e5c3a]);
const SLATE = colors([0x3a3d44, 0x4a3a32, 0x55302a, 0x2e3436, 0x6a4030]);

// ribs, floor bands and parapets of glass towers: cool metal, against the warm stone around them
const FRAMES = colors([0xc3cad3, 0x9aa2aa, 0x33373d, 0x8c7a62]);
const GLASS_TRIM = colors([0xa6afba, 0x87909b, 0x4d5866, 0x3f434a, 0x768596]);
const WALLS = new Set(['body', 'round', 'octagon']);

/** A building's look. The shader (facade.js) reads it from the wall colour, the relief from here. */
function styleOf(x, z) {
  const dice = mulberry32((Math.round(x * 3) * 73856093) ^ (Math.round(z * 3) * 19349663) ^ 0x5f1);
  return {
    glass: dice() < 0.38, variant: Math.floor(dice() * 4), stone: Math.floor(dice() * 8), shade: Math.floor(dice() * 4),
    escape: dice() < 0.5, awnings: dice() < 0.3, seed: Math.floor(dice() * 1e9),
  };
}

/** Packs the style into a wall colour: two whole units a step on top of the colour itself. */
function dressWall(base, x, z, top) {
  const st = styleOf(x, z), glass = st.glass && top > 34 ? 1 : 0;
  return new THREE.Color((base?.r ?? 1) + 2 * (glass + 2 * st.variant), (base?.g ?? 1) + 2 * st.stone, (base?.b ?? 1) + 2 * st.shade);
}

// ---------------------------------------------------------------------------------------------
// Relief: piers, sills, cornices, fire escapes, AC units and awnings standing off the walls. It is
// only built and drawn close to the camera, six floors of one face at a time, from a few shared
// instanced meshes. (The city's own tiles are far too wide to cull anything this small.)

const NEAR = 170;        // piers and belt courses, metres from the camera
const FINE = 120;        // sills, AC units, escapes, brackets, awnings
const STOREY = 3.9;      // window floors, as painted: storey k starts at 1 + 3.9 k
const SPAN = 6 * STOREY;
const CELL = 128;        // the grid that walls are filed under
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const STONE = [[0.21, 0.072, 0.042], [0.37, 0.24, 0.13], [0.44, 0.39, 0.3], [0.11, 0.062, 0.045], // as in the shader
  [0.27, 0.12, 0.06], [0.18, 0.2, 0.22], [0.52, 0.53, 0.52], [0.07, 0.058, 0.055]];
const METAL = [[0.36, 0.37, 0.38], [0.2, 0.21, 0.23], [0.05, 0.055, 0.062], [0.16, 0.125, 0.09]];
const IRON = [[0.035, 0.038, 0.042], [0.12, 0.045, 0.028]];
const CASING = [[0.42, 0.43, 0.42], [0.3, 0.28, 0.23], [0.19, 0.2, 0.21]];

/** A fire escape landing with its rail and the stair down to the floor below, 0.95 m deep. */
function escapeGeometry() {
  const span = 3.5, rise = STOREY, run = span * 0.6;
  const bar = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  return mergeGeometries([
    bar(span, 0.08, 0.95, 0, 0, 0.475),
    bar(span, 0.06, 0.05, 0, 1, 0.93),
    ...[-0.49, -0.25, 0, 0.25, 0.49].map((t) => bar(0.045, 1, 0.045, t * span, 0.5, 0.93)),
    ...[-0.49, 0.49].map((t) => bar(0.045, 0.05, 0.95, t * span, 1, 0.475)),
    new THREE.BoxGeometry(Math.hypot(run, rise), 0.09, 0.45).rotateZ(Math.atan2(rise, run)).translate(0, -rise / 2, 0.5),
  ]).scale(1 / span, 1, 1); // so that x scales to the width wanted
}

/** A list of placed parts: matrices and colours, ready to copy into a pool. */
function batch() {
  const m = [], c = [];
  return {
    m, c,
    /** At (px, py, pz), facing the normal (nx, nz), w wide, h tall, d deep. */
    put(px, py, pz, nx, nz, w, h, d, color, k = 1) {
      m.push(nz * w, 0, -nx * w, 0, 0, h, 0, 0, nx * d, 0, nz * d, 0, px, py, pz, 1);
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
  const coarse = batch(), box = batch(), iron = batch(), cloth = batch();
  // u runs along the face from its left edge; `off` stands a part clear of the wall
  const at = (list, u, y, w, h, d, color, k, off = d / 2 - 0.02) => {
    const along = u - W / 2;
    list.put(b.x + nz * along + nx * (half + off), y, b.z - nx * along + nz * (half + off), nx, nz, w, h, d, color, k);
  };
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
    const paint = STONE[st.stone], shade = 0.74 + 0.17 * st.shade;
    const stone = paint.map((c, i) => (c * 0.88 + (i === 0 ? b.base.r : i === 1 ? b.base.g : b.base.b) * 0.12) * shade);
    const dressed = stone.map((c, i) => c * 0.45 + [0.46, 0.4, 0.3][i] * 0.55);
    const soot = (y) => 0.9 * (0.72 + 0.36 * THREE.MathUtils.smoothstep(y, 3, 75));
    const k0 = soot((lo + hi) / 2);
    const corner = Math.min(1.5, W * 0.09);
    const n = Math.max(1, Math.floor((W - 2 * corner) / (2.6 + 0.4 * v))), cw = (W - 2 * corner) / n;
    const hw = cw * (0.31 - 0.025 * v), every = v < 2.5 ? 1 + (v % 2) : 3, every2 = 4 + v;

    // deep piers between the bays, and a heavier one turning each corner
    const from = Math.max(lo, top >= 18 ? 8.8 : 4.9), to = Math.min(hi, top - 1.5);
    if (to - from > 1) {
      if (!b.fins) for (let i = 0; i <= n; i += every) at(coarse, corner + i * cw, from, 0.46, to - from, 0.46, stone, k0 * 1.14);
      for (const u of [(corner - 0.3) / 2, W - (corner - 0.3) / 2]) at(coarse, u, from, corner + 0.3, to - from, 0.45, stone, k0 * 1.05);
    }
    // belt courses every few floors
    for (let m = 1, y; (y = 1 + STOREY * every2 * m) < Math.min(hi, top - 2); m++) {
      if (y >= lo && y >= 8) at(coarse, W / 2, y, W + 0.7, 0.36, 0.42, dressed, soot(y));
    }
    // under the roof cornice, a bed mould and brackets
    if (top - 1 >= lo && top - 1 < hi) {
      at(coarse, W / 2, top - 1.15, W + 0.5, 0.66, 0.24, dressed, soot(top) * 0.85);
      const count = Math.round(W / 1.3);
      for (let i = 0; i < count; i++) at(box, ((i + 0.5) / count) * W, top - 1.15, 0.28, 0.66, 0.44, dressed, soot(top));
    }
    // sills, hoods and window air conditioners
    for (let k = kFrom; k <= kTo; k++) {
      const y = 1 + k * STOREY;
      if (y + 0.7 < b.y0) continue;
      const ledged = v >= 2 && k % 2 === 0; // as the shader paints it: the sills run on into one ledge
      if (ledged) at(coarse, W / 2, y + 0.73, W + 0.5, 0.22, 0.34, dressed, soot(y) * 1.1);
      for (let i = 0; i < n; i++) {
        const u = corner + (i + 0.5) * cw;
        if (!ledged) at(box, u, y + 0.74, hw * 2 + 0.32, 0.2, 0.26, dressed, soot(y) * 1.1);
        if (v % 2 === 0) at(box, u, y + 3.2, hw * 2 + 0.26, 0.32, 0.18, dressed, soot(y) * 1.05);
        if (dice() < 0.11) at(box, u + (dice() - 0.5) * hw, y + 0.95, 0.74, 0.48, 0.46, CASING[Math.floor(dice() * 3)]);
      }
      if (st.awnings && k < 3) {
        const color = AWNING[(st.seed >> 3) % AWNING.length];
        for (let i = 0; i < n; i++) {
          if (dice() < 0.6) at(cloth, corner + (i + 0.5) * cw, y + 3.2, hw * 2 + 0.4, 1, 0.75, [color.r, color.g, color.b], 1, 0.34);
        }
      }
    }
    // the fire escape: a landing below the sills of one pair of bays, floor after floor
    if (b.escape === face) {
      const i = st.seed % Math.max(1, n - 1), wide = Math.min(5.5, cw * (n > 1 ? 1.7 : 0.9));
      for (let k = Math.max(2, kFrom); k <= kTo; k++) {
        const y = 1 + k * STOREY + 0.68;
        if (y - STOREY > b.y0) at(iron, corner + (n > 1 ? i + 1 : 0.5) * cw, y, wide, 1, 1, IRON[st.seed % 2], 1, 0);
      }
    }
    // pilasters between the shops and a ledge over their signs
    if (s === 0 && b.y0 === 0 && top > 6) {
      const bays = Math.max(1, Math.floor(W / 5.5));
      for (let i = 0; i <= bays; i++) at(coarse, THREE.MathUtils.clamp((i * W) / bays, 0.2, W - 0.2), 0, 0.42, 4.6, 0.12, stone, 0.8);
      at(coarse, W / 2, 4.6, W + 0.5, 0.3, 0.45, dressed, 0.75);
    }
  }
  return [coarse.done(), box.done(), iron.done(), cloth.done()];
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
  constructor(awning) {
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
    const iron = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 });
    this.pools = [pool(box, solid, 14000), pool(escapeGeometry(), iron, 500), pool(awning.geometry, awning.material, 500)];
    this.add(...this.pools);
  }

  /** Files a box of wall. Filing it again (a chunk rebuilt) replaces it. */
  wall(x, z, w, d, y0, y1, base) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = new Map()));
    const b = { x, z, w, d, y0, y1, base: base ?? new THREE.Color(1, 1, 1), style: styleOf(x, z), parts: new Map(), fins: false, escape: -1 };
    cell.set(`${Math.round(x)},${Math.round(z)},${Math.round(y0)}`, b);
    this.stale = true;
    return b;
  }

  update(camera) {
    const e = camera.matrixWorld.elements;
    const px = e[12], py = e[13], pz = e[14], lx = -e[8], ly = -e[9], lz = -e[10];
    // refill only after moving or turning a fair way
    const moved = Math.hypot(px - this.eye.x, py - this.eye.y, pz - this.eye.z);
    if (!this.stale && moved < 10 && lx * this.look.x + ly * this.look.y + lz * this.look.z > 0.96) return;
    this.stale = false;
    this.eye.set(px, py, pz);
    this.look.set(lx, ly, lz);

    const found = [];
    for (let i = Math.floor((px - NEAR - 60) / CELL); i <= Math.floor((px + NEAR + 60) / CELL); i++) {
      for (let j = Math.floor((pz - NEAR - 60) / CELL); j <= Math.floor((pz + NEAR + 60) / CELL); j++) {
        this.cells.get(`${i},${j}`)?.forEach((b) => {
          const gx = Math.max(0, Math.abs(px - b.x) - b.w / 2), gz = Math.max(0, Math.abs(pz - b.z) - b.d / 2);
          if (gx * gx + gz * gz > NEAR * NEAR) return;
          for (let s = Math.max(0, Math.floor((b.y0 - 1) / SPAN)); 1 + s * SPAN < b.y1; s++) {
            const lo = Math.max(b.y0, 1 + s * SPAN), hi = Math.min(b.y1, 1 + (s + 1) * SPAN);
            const gy = Math.max(0, lo - py, py - hi), far = gx * gx + gy * gy + gz * gz;
            const behind = (b.x - px) * lx + ((lo + hi) / 2 - py) * ly + (b.z - pz) * lz < -(Math.hypot(b.w, b.d, hi - lo) / 2 + 6);
            if (far < NEAR * NEAR && !behind) found.push({ b, s, far });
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
        if (far < FINE * FINE) { copy(0, parts[1]); copy(1, parts[2]); copy(2, parts[3]); }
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

const unit = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const prism = (sides) => new THREE.CylinderGeometry(0.5, 0.5, 1, sides).translate(0, 0.5, 0);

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
  const tank = mergeGeometries([
    new THREE.CylinderGeometry(0.5, 0.5, 0.7, 8).translate(0, 0.65, 0),
    new THREE.ConeGeometry(0.56, 0.3, 8).translate(0, 1.15, 0),
    ...[0.48, 0.82].map((y) => new THREE.CylinderGeometry(0.515, 0.515, 0.025, 8, 1, true).translate(0, y, 0)),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.CylinderGeometry(0.04, 0.04, 0.32, 3).translate(x * 0.3, 0.16, z * 0.3)),
  ]);
  // a plant unit: casing with two fan housings on top
  const plant = mergeGeometries([
    new THREE.BoxGeometry(1, 0.7, 1).translate(0, 0.35, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 6).translate(-0.24, 0.85, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 6).translate(0.24, 0.85, 0),
  ]);
  const kit = {
    body: { geometry: unit(), material: windowMaterial, shadow: true },
    round: { geometry: prism(20), material: windowMaterial, shadow: true },
    octagon: { geometry: prism(8).rotateY(Math.PI / 8), material: windowMaterial, shadow: true },
    cap: { geometry: unit(), material: trim },
    roundCap: { geometry: prism(20), material: trim },
    fin: { geometry: unit(), material: trim, to: 900 },
    crown: { geometry: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), material: roofing },
    gable: { geometry: gable, material: roofing },
    mast: { geometry: new THREE.CylinderGeometry(0.15, 0.5, 1, 5).translate(0, 0.5, 0), material: metal, to: 1400 },
    tank: { geometry: tank, material: std({ color: 0x5e4432, roughness: 0.95 }), to: 700 },
    plant: { geometry: plant, material: metal, to: 450 },
    awning: { geometry: awning, material: makeAwningMaterial(), to: 320 },
    sign: { geometry: blade, material: makeBladeMaterial(), to: 420 },
    door: { geometry: unit(), material: door, to: 260 },
    // a balcony: floor slab with a railing on three sides, sticking out along +Z
    balcony: {
      geometry: mergeGeometries([
        new THREE.BoxGeometry(1, 0.14, 1).translate(0, 0, 0.5),
        new THREE.BoxGeometry(1, 0.07, 0.05).translate(0, 1.05, 0.97),
        ...[-0.48, 0, 0.48].map((x) => new THREE.BoxGeometry(0.025, 1, 0.05).translate(x, 0.55, 0.97)),
        ...[-0.49, 0.49].map((x) => new THREE.BoxGeometry(0.02, 0.07, 1).translate(x, 1.05, 0.5)),
      ]),
      material: trim, to: 260,
    },
    canopy: { geometry: unit(), material: metal, to: 450 },
    duct: { geometry: new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, 0.5, 0), material: metal, to: 300 },
  };
  // whoever draws the walls gets the relief added to the same scene
  const near = (relief = new Relief(kit.awning));
  windowMaterial.onBeforeRender = (renderer, scene) => { if (near.parent !== scene) scene.add(near); };
  return kit;
}

/** Collects parts by kind. `solid(x, z, w, d, y0, y1, slope)` registers collision; `slope` is for a pitched roof. */
export class Sink {
  constructor(solid) {
    this.solid = solid;
    this.parts = {};
    this.fronts = []; // ground floors the shader lines with shops
  }

  add(kind, x, y, z, w, h, d, color, yaw = 0) {
    if (WALLS.has(kind)) {
      color = dressWall(color, x, z, y + h);
      if (y < 0.5 && h > 6) this.fronts.push({ x, z, w, d, yaw, round: kind !== 'body' });
    }
    (this.parts[kind] ??= []).push({ x, z, matrix: matrix(x, y, z, w, h, d, yaw), color });
  }
}

/** Awnings, hanging signs and a door along the sides of a ground floor. */
function shopfront(sink, rng, x, z, w, d) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (rng() < 0.35) continue;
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

/** Rows of balconies on two opposite faces, one to a window floor. */
function balconies(sink, rng, x, z, w, d, h, color) {
  const alongX = rng() < 0.5, across = alongX ? w : d, out = (alongX ? d : w) / 2;
  const bays = Math.max(2, Math.min(4, Math.floor(across / 8)));
  for (const side of [-1, 1]) {
    const nx = alongX ? 0 : side, nz = alongX ? side : 0, yaw = Math.atan2(nx, nz);
    for (let y = 8.8; y < h - 3; y += 3.9) {
      for (let i = 0; i < bays; i++) {
        const t = (i + 0.5) / bays - 0.5;
        sink.add('balcony', x + nx * out + nz * t * across, y, z + nz * out - nx * t * across, (across / bays) * 0.62, 1, 1.3, color, yaw);
      }
    }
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
  const [cx, cz] = at(0, 0.5);
  sink.add('canopy', cx, 3.42, cz, 4.4, 0.18, 1, undefined, yaw);
  const [dx, dz] = at(0, 0.08);
  sink.add('door', dx, 0, dz, 3.4, 3.5, 0.18, undefined, yaw);
}

/**
 * More plant round the rim of a top roof, in step with its area; the middle stays clear to land on.
 * It rolls its own dice, so the buildings that follow are unchanged.
 */
function clutter(sink, x, y, z, w, d, trim) {
  const dice = mulberry32((Math.round(x * 7) * 73856093) ^ (Math.round(z * 7) * 19349663) ^ Math.round(y * 7));
  const area = w * d, between = (a, b) => a + dice() * (b - a);
  const rim = (kind, bw, bh, bd, color) => {
    const sx = (w - bw) / 2 - 1.2, sz = (d - bd) / 2 - 1.2;
    if (sx < 0 || sz < 0) return;
    const out = (dice() < 0.5 ? -1 : 1) * between(0.7, 1), along = between(-1, 1), flip = dice() < 0.5;
    sink.add(kind, x + sx * (flip ? out : along), y, z + sz * (flip ? along : out), bw, bh, bd, color);
  };
  for (let i = Math.min(3, Math.round(area / 350)); i > 0; i--) rim('cap', between(3, 6), between(2.2, 4.8), between(3, 5), trim);
  for (let i = Math.min(4, Math.floor(area / 250)); i > 0; i--) rim('plant', between(2, 3.6), between(1.4, 2.4), between(1.8, 3));
  for (let i = Math.min(9, Math.floor(area / 90)); i > 0; i--) {
    if (dice() < 0.5) rim('canopy', between(3, 6), between(0.45, 0.8), between(0.7, 1.1));
    else rim('canopy', between(1.2, 2.2), between(0.8, 1.5), between(1.2, 2));
  }
  if (area > 500 && dice() < 0.6) rim('tank', 3.6, 4.2, 3.6);
}

/** Tanks, plant units and a stair head scattered on a flat roof. */
function rooftop(sink, rng, x, y, z, w, d, trim) {
  if (w < 9 || d < 9) return;
  const spot = () => [x + (rng() - 0.5) * (w - 6), z + (rng() - 0.5) * (d - 6)];
  if (rng() < 0.7) { const [px, pz] = spot(); sink.add('cap', px, y, pz, 4, 3.2, 3.4, trim); }
  if (rng() < 0.65) { const [px, pz] = spot(), s = 0.85 + rng() * 0.45; sink.add('tank', px, y, pz, 3.4 * s, 3.9 * s, 3.4 * s); }
  if (rng() < 0.45) {
    const [px, pz] = spot();
    for (let i = 0; i < 3; i++) sink.add('duct', px + i * 1.1, y, pz, 0.5, 1.2 + rng() * 1.6, 0.5);
  }
  const units = 1 + Math.floor(rng() * 4);
  for (let i = 0; i < units; i++) {
    const [px, pz] = spot();
    sink.add('plant', px, y, pz, 1.8 + rng() * 1.6, 1.4 + rng(), 1.6 + rng() * 1.4, undefined, rng() < 0.5 ? 0 : Math.PI / 2);
  }
}

// How far a roof slab stands above the walls under it. The collision goes up with it, so that
// boots rest on the roof that is drawn.
const SLAB = 0.8;

/** A band a little wider than the walls, casting a line of shade; on a roof, with a parapet wall round it. */
function cornice(sink, x, y, z, w, d, color, parapet = true) {
  sink.add('cap', x, y - 0.5, z, w + 0.9, 0.5 + SLAB, d + 0.9, color);
  if (!parapet) return;
  for (const s of [-1, 1]) {
    sink.add('cap', x, y + 0.8, z + s * (d / 2 + 0.2), w + 0.8, 0.75, 0.4, color);
    sink.add('cap', x + s * (w / 2 + 0.2), y + 0.8, z, 0.4, 0.75, d, color);
  }
}

/** Ribs and floor bands standing off a tall glass block, a different arrangement to each building. */
function brace(sink, x, z, w, d, y0, y1) {
  const st = styleOf(x, z);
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

/**
 * One city building. Returns its roof: { x, y, z, w, d, flat } where flat means there is room
 * to land on top (and put a helipad).
 */
export function building(sink, rng, x, z, w, d, h, color) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const st = styleOf(x, z);
  const trim = pick(st.glass && h > 34 ? GLASS_TRIM : TRIM); // the two lists are one length, so the dice fall as before
  const block = (kind, bw, bd, y0, bh, hit = 1) => {
    sink.add(kind, x, y0, z, bw, bh, bd, color);
    // every square block is capped by a slab; as wide as the walls only, so it never hangs over the street
    sink.solid(x, z, bw * hit, bd * hit, y0, y0 + bh + (kind === 'body' ? SLAB : 0));
    if (kind !== 'body') return null;
    brace(sink, x, z, bw, bd, y0, y0 + bh);
    return relief?.wall(x, z, bw, bd, y0, y0 + bh, color);
  };
  const tall = h > 55;
  const roll = rng();
  let top = h, tw = w, td = d, flat = true;

  if (tall && roll < 0.08) {
    // round or eight-sided tower on a square podium
    const kind = rng() < 0.55 ? 'round' : 'octagon';
    const base = 9 + rng() * 8, r = Math.min(w, d) * 0.94;
    block('body', w, d, 0, base);
    cornice(sink, x, base, z, w, d, trim);
    block(kind, r, r, base, h - base, 0.84);
    if (rng() < 0.5) {
      const gap = 14 + rng() * 26;
      for (let y = base + gap; y < h - 6; y += gap) sink.add('roundCap', x, y, z, r + 0.5, 0.45, r + 0.5, trim);
    }
    if (st.glass) {
      const count = kind === 'round' ? 10 : 8, frame = FRAMES[st.stone % FRAMES.length];
      for (let i = 0; i < count; i++) {
        const a = ((i + (kind === 'round' ? 0 : 0.5)) / count) * Math.PI * 2;
        sink.add('fin', x + Math.sin(a) * r * 0.5, base, z + Math.cos(a) * r * 0.5, 0.7, h - base, 0.6, frame, a);
      }
    }
    sink.add('roundCap', x, h, z, r * 0.8, 3, r * 0.8, trim);
    sink.solid(x, z, r * 0.67, r * 0.67, h, h + 3);
    sink.add('mast', x, h + 3, z, 1.4, 8 + rng() * 18, 1.4);
    top = h + 3; tw = td = r * 0.7; flat = false;
  } else if (tall && roll < 0.62) {
    // stepped tower: two or three setbacks
    const steps = h > 120 ? 3 : 2;
    let y = 0;
    for (let i = 0; i < steps; i++) {
      const part = i === steps - 1 ? h - y : h * (steps === 3 ? [0.5, 0.3][i] : 0.62);
      block('body', tw, td, y, part);
      y += part;
      cornice(sink, x, y, z, tw, td, trim);
      if (i < steps - 1) { rooftop(sink, rng, x, y, z, tw, td, trim); tw *= 0.68 + rng() * 0.12; td *= 0.68 + rng() * 0.12; }
    }
    if (rng() < 0.45) {
      const peak = 8 + rng() * 16;
      sink.add('crown', x, h + 0.8, z, tw * 0.8, peak, td * 0.8, pick(COPPER));
      sink.solid(x, z, tw * 0.8, td * 0.8, h, h + 0.8 + peak, { base: h + 0.8, rise: peak, ax: 2 / (tw * 0.8), az: 2 / (td * 0.8) });
      sink.add('mast', x, h + peak, z, 0.8, 6 + rng() * 10, 0.8);
      top = h + peak * 0.7; flat = false;
    }
  } else {
    // slab block, sometimes with vertical fins or a heavier base
    const wall = block('body', w, d, 0, h);
    cornice(sink, x, h, z, w, d, trim);
    if (rng() < 0.45) cornice(sink, x, 5.2, z, w, d, trim, false);
    const roomy = w > 12 && d > 12;
    if (h < 60 && roomy && rng() < 0.4) balconies(sink, rng, x, z, w, d, h, trim);
    else if (h > 34 && rng() < 0.35) {
      const bays = 2 + Math.floor(rng() * 3);
      if (!(st.glass && h > 34)) {
        if (wall) wall.fins = true;
        // stone fins on the boundaries of the painted bays, never across a window
        for (let face = 0; face < 4; face++) {
          const [nx, nz] = SIDES[face], across = nz ? w : d, out = (nz ? d : w) / 2 + 0.3;
          const corner = Math.min(1.5, across * 0.09), n = Math.max(1, Math.floor((across - 2 * corner) / (2.6 + 0.4 * st.variant)));
          const skip = Math.max(1, Math.round(n / bays));
          for (let i = 0; i <= n; i += skip) {
            const u = corner + (i * (across - 2 * corner)) / n - across / 2;
            sink.add('fin', x + nx * out + nz * u, 5, z + nz * out - nx * u, 0.6, h - 5, 0.7, trim, Math.atan2(nx, nz));
          }
        }
      }
    } else if (wall && st.escape && h < 60) wall.escape = st.seed % 4;
  }
  if (flat) {
    rooftop(sink, rng, x, top + 0.8, z, tw, td, trim);
    clutter(sink, x, top + 0.8, z, tw, td, trim);
  }
  if (tall && rng() < 0.7) entrance(sink, rng, x, z, w, d, trim);
  else shopfront(sink, rng, x, z, w, d);
  return { x, y: top, z, w: tw, d: td, flat, stand: flat ? top + SLAB : top };
}

/** A low house or walk-up: gabled, hipped or flat-roofed, with chimneys and, often, a shop below. */
export function house(sink, rng, x, z, w, d, h, color, tile) {
  const peak = 3.5 + rng() * 4.5;
  const roof = rng() < 0.6 ? SLATE[Math.floor(rng() * SLATE.length)] : tile;
  const style = rng();
  const trim = TRIM[Math.floor(rng() * TRIM.length)];
  sink.add('body', x, 0, z, w, h, d, color);
  const wall = relief?.wall(x, z, w, d, 0, h, color);
  if (wall && wall.style.escape && h > 13) wall.escape = wall.style.seed % 4;
  if (style < 0.5) {
    cornice(sink, x, h, z, w, d, trim);
    sink.add('cap', x, h + 0.8, z, w / 2, peak * 0.7 - 0.8, d / 2, trim); // penthouse, as solid as it looks
    if (rng() < 0.55) sink.add('tank', x + w * 0.32, h + 0.8, z - d * 0.3, 2.8, 3.4, 2.8);
    for (let i = 0; i < 2; i++) sink.add('plant', x - w * 0.34, h + 0.8, z + (i - 0.5) * d * 0.4, 1.6, 1.3, 1.6);
  } else {
    sink.add('cap', x, h - 0.25, z, w + 0.7, 0.55, d + 0.7, trim);
    if (style < 0.8) {
      const turn = w < d;
      sink.add('gable', x, h + 0.3, z, (turn ? d : w) * 1.04, peak * 0.85, (turn ? w : d) * 1.06, roof, turn ? Math.PI / 2 : 0);
    } else sink.add('crown', x, h + 0.3, z, w * 1.06, peak, d * 1.06, roof);
  }
  if (style < 0.5) {
    sink.solid(x, z, w, d, 0, h + SLAB);
    sink.solid(x, z, w / 2, d / 2, h, h + peak * 0.7); // the penthouse
  } else {
    // walls and pitched roof as one, following the gable or pyramid drawn above
    const gabled = style < 0.8, rise = gabled ? peak * 0.85 : peak, turn = w < d;
    const ax = gabled && !turn ? 0 : 2 / (w * 1.06), az = gabled && turn ? 0 : 2 / (d * 1.06);
    sink.solid(x, z, w, d, 0, h + 0.3 + rise, { base: h + 0.3, rise, ax, az });
  }
  for (let i = 0; i < 2; i++) {
    if (rng() < 0.4) continue;
    sink.add('fin', x + (rng() - 0.5) * w * 0.55, h, z + (rng() - 0.5) * d * 0.55, 1.1, peak * 0.85, 1.1, TRIM[2]);
  }
  if (rng() < 0.55) shopfront(sink, rng, x, z, w, d);
}
