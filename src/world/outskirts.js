import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { Sink, building, house as cottage } from './buildings.js';
import { treeKit, speciesOf } from './vegetation.js';

// The world beyond the designed city. It is laid out in square chunks, each generated from its
// position alone, so flying away and coming back finds the same streets. Chunks are built as
// the player approaches and thrown away behind them, which is what makes the world endless.

const RADIUS = 2200;        // chunks closer than this exist; the fog hides the rest
const DETAIL = 500;         // rooftop plant and shopfronts appear within this distance
const TRIM = 900;           // and parapets within this one
const PER_FRAME = 1;        // new chunks per frame, so flying never stalls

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
      hill: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    };
    this.mat = {
      hill: new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
      // drawn a little towards the camera, so grass never flickers against the street beneath it
      grass: new THREE.MeshStandardMaterial({ color: 0x2a4a30, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }),
    };
    this.colors = {
      stone: colors([0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2]),
      brick: colors([0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0]),
      tile: colors([0x8a3f2c, 0x6e3226, 0x9a5a35, 0x4d4a52]),
      hill: colors([0x1f3a27, 0x274530, 0x1a3323]),
    };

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
    const trees = [], hills = [];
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
        hills.push([matrix(x, -1, z, r, h, r * (0.7 + rng() * 0.3), rng() * 3), pick(this.colors.hill)]);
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
    chunk.leaves.visible = false;
    chunk.group.add(chunk.leaves, chunk.lumps);
    kit.species.forEach((sp, kind) => {
      const mine = trees.filter(([x, z]) => speciesOf(x, z) === kind);
      const placed = mine.map(([x, z, s], k) => [matrix(x, 0, z, s, s, s, x), kit.greens[kind][k % kit.greens[kind].length]]);
      this.instances({ group: chunk.leaves }, sp.near, sp.leaf, placed);
      this.instances({ group: chunk.leaves }, sp.trunk, sp.bark, placed.map(([m]) => [m]));
      this.instances({ group: chunk.lumps }, sp.far, kit.farMat, placed);
    });
    this.instances(chunk, this.geo.hill, this.mat.hill, hills);
    return chunk;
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
        chunk.lumps.visible = !chunk.leaves.visible;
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
    }
  }
}
