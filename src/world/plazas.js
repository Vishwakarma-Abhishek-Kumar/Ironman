import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { treeKit } from './vegetation.js';

// Furnishes the paved plaza and square: planters with shrubs, kiosks, market stalls, benches,
// bollards and a few trees. Each block is one merged mesh plus instanced shrubs and tree crowns,
// swapped for a handful of boxes further off. The middle (the player's spawn, the glowing ring,
// the clock tower) and a 14 m walkway from each side stay clear.

const FAR = 110;  // beyond this from a block's centre, only the simple shapes
const GONE = 340; // and beyond this nothing

const STONE = 0x9d978c, COPING = 0xbdb6a8, SOIL = 0x2e2219, IRON = 0x23272c, WOOD = 0x8a5f38;
const DARKWOOD = 0x4a3324, BARK = 0x5a4330, CREAM = 0xe6dcc4, GLASS = 0x10171d, LEAF = 0x48702f;
const AWNINGS = [0xa8322a, 0x1f5c8a, 0x2f6b45, 0xc4862a, 0x6d3a6e];
const KIOSKS = [0x23483a, 0x6e2723, 0x1f3550];
const FRUIT = [0xc0281f, 0xe07b16, 0x6fa326, 0xe6c22a, 0x6b2a58];
const BLOOMS = [0xe0486c, 0xf0bc30, 0xb568d6, 0xf2eee4].map((c) => new THREE.Color(c));

const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** A box standing on height y. */
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const tube = (r0, r1, h, sides, y = 0) => new THREE.CylinderGeometry(r1, r0, h, sides, 1, true).translate(0, y + h / 2, 0);

/** Position, normal and a vertex colour, a little darker near the ground. */
function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const p = g.attributes.position, was = g.attributes.color, col = new Float32Array(p.count * 3);
  _c.set(color);
  for (let i = 0; i < p.count; i++) {
    const k = (0.68 + 0.32 * THREE.MathUtils.clamp(p.getY(i) / 0.7, 0, 1)) * (was ? was.getX(i) : 1);
    col[i * 3] = _c.r * k; col[i * 3 + 1] = _c.g * k; col[i * 3 + 2] = _c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Position only, for shadows and lamps. */
function bare(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  return g;
}

/** A small clump of leaf cards, each wound both ways so that it shows from behind. */
function shrubGeometry() {
  const rng = mulberry32(23);
  const pos = [], nor = [], uv = [], col = [], index = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const at = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < 11; i++) {
    const a = rng() * Math.PI * 2, u = rng() * 1.6 - 0.6, h = Math.sqrt(1 - u * u), r = 0.2 + rng() * 0.16;
    at.set(Math.cos(a) * h * r, u * r * 0.9, Math.sin(a) * h * r);
    n.set(Math.cos(a) * h, u + 0.6, Math.sin(a) * h).normalize();
    q.setFromEuler(e.set((rng() - 0.5) * 1.6, rng() * Math.PI * 2, (rng() - 0.5) * 1.6));
    const s = 0.44 + rng() * 0.18;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set((x * s) / 2, (y * s) / 2, 0).applyQuaternion(q).add(at);
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push((x + 1) / 2, (y + 1) / 2);
      const k = THREE.MathUtils.clamp(0.85 + v.y * 0.9, 0.5, 1.25);
      col.push(k, k, k);
    }
    const o = i * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  }
  g.setIndex(index);
  return g;
}

function instances(geometry, material, list) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); });
  mesh.computeBoundingSphere();
  return mesh;
}

/** Furnishes the block centred on `at`. */
function furnish(city, at, shared, seed) {
  const { kit, shrub, solid: stuff, proxy } = shared;
  const rng = mulberry32(seed);
  const parts = [], simple = [], shade = [], glow = [], shrubs = [], crowns = [];
  // people who already stand about talking here keep their spot
  const standing = (city.people?.people || []).filter((p) => p.act === 'chat' && Math.abs(p.x - at.x) < 40 && Math.abs(p.z - at.z) < 40);

  // the prop being made: its place relative to the block's centre, and which way it faces
  let cx = 0, cz = 0, yaw = 0;
  const put = (x, z, turn, room) => {
    cx = x; cz = z; yaw = turn;
    return !standing.some((p) => Math.hypot(p.x - at.x - x, p.z - at.z - z) < room + 0.4);
  };
  const move = (g) => g.rotateY(yaw).translate(cx, 0, cz);
  const add = (g, color) => parts.push(move(paint(g, color)));
  const dim = (g, color) => simple.push(move(paint(g, color)));
  const cast = (g) => shade.push(move(bare(g)));
  const lit = (g) => glow.push(move(bare(g)));
  const block = (hw, hl, h) => city.solids.block(at.x + cx, at.z + cz, yaw, hw, hl, h);
  const bush = (x, y, z, s, color) => {
    const c = Math.cos(yaw), n = Math.sin(yaw);
    shrubs.push([new THREE.Matrix4().compose(
      new THREE.Vector3(cx + x * c + z * n, y, cz - x * n + z * c),
      new THREE.Quaternion().setFromAxisAngle(UP, rng() * 6.28),
      new THREE.Vector3(s, s * 0.9, s)), color || kit.greens[0][Math.floor(rng() * kit.greens[0].length)]]);
  };
  const bloom = () => BLOOMS[Math.floor(rng() * BLOOMS.length)];

  /** A long stone trough; its length runs along local x. */
  const planter = (x, z, turn, len) => {
    if (!put(x, z, turn, len / 2)) return;
    add(box(len, 0.5, 1), STONE);
    for (const s of [-1, 1]) {
      add(box(len + 0.14, 0.09, 0.15, 0, 0.5, s * 0.5), COPING);
      add(box(0.15, 0.09, 0.85, s * (len / 2 - 0.005), 0.5, 0), COPING);
    }
    add(box(len - 0.2, 0.04, 0.86, 0, 0.5, 0), SOIL);
    const n = Math.round(len / 0.6), flowers = bloom();
    for (let k = 0; k < n; k++) {
      const lx = -len / 2 + (len * (k + 0.5)) / n;
      bush(lx, 0.78, (rng() - 0.5) * 0.15, 0.85 + rng() * 0.35);
      bush(lx + 0.2, 0.66, k % 2 ? 0.3 : -0.3, 0.45, flowers);
    }
    cast(box(len, 0.59, 1));
    cast(box(len - 0.3, 0.45, 0.6, 0, 0.59, 0));
    dim(box(len, 0.55, 1), STONE);
    dim(box(len - 0.3, 0.45, 0.7, 0, 0.55, 0), LEAF);
    block(len / 2 + 0.05, 0.55, 0.95);
  };

  const roundPlanter = (x, z) => {
    if (!put(x, z, 0, 1.35)) return;
    add(tube(1.18, 1.3, 0.5, 12), STONE);
    add(new THREE.TorusGeometry(1.27, 0.08, 4, 12).rotateX(Math.PI / 2).translate(0, 0.5, 0), COPING);
    add(new THREE.CircleGeometry(1.24, 12).rotateX(-Math.PI / 2).translate(0, 0.47, 0), SOIL);
    const flowers = bloom();
    bush(0, 1.05, 0, 1.6);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      bush(Math.cos(a) * 0.7, 0.76, Math.sin(a) * 0.7, 0.85);
      bush(Math.cos(a + 0.45) * 1, 0.62, Math.sin(a + 0.45) * 1, 0.45, flowers);
    }
    cast(new THREE.CylinderGeometry(1.3, 1.18, 0.55, 8).translate(0, 0.28, 0));
    cast(new THREE.IcosahedronGeometry(0.75, 0).translate(0, 1.0, 0));
    dim(new THREE.CylinderGeometry(1.3, 1.18, 0.55, 6).translate(0, 0.28, 0), STONE);
    dim(new THREE.IcosahedronGeometry(1, 0).scale(1, 0.75, 1).translate(0, 0.9, 0), LEAF);
    city.solids.post(at.x + cx, at.z + cz, 1.35, 0.95);
  };

  const tree = (x, z) => {
    if (!put(x, z, rng() * 6.28, 1.2)) return;
    const s = 0.8 + rng() * 0.2, oak = kit.species[0];
    add(new THREE.CylinderGeometry(1.15, 1.15, 0.04, 12).translate(0, 0.02, 0), IRON);
    add(new THREE.CircleGeometry(0.75, 10).rotateX(-Math.PI / 2).translate(0, 0.05, 0), SOIL);
    add(oak.trunk.clone().scale(s, s, s), BARK);
    crowns.push([new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(s, s, s)),
      kit.greens[0][Math.floor(rng() * kit.greens[0].length)]]);
    cast(tube(0.34 * s, 0.19 * s, 4.4 * s, 5));
    cast(new THREE.IcosahedronGeometry(2.3 * s, 0).translate(0, 5.1 * s, 0));
    dim(tube(0.34 * s, 0.19 * s, 4.4 * s, 4), BARK);
    dim(oak.speck.clone().scale(s, s, s), 0x6a9a44);
    city.solids.tree(at.x + cx, at.z + cz, s);
  };

  /** Faces local +z. */
  const stall = (x, z, turn, color) => {
    if (!put(x, z, turn, 1.7)) return;
    for (const sx of [-1.25, 1.25]) {
      add(box(0.07, 2.32, 0.07, sx, 0, 0.7), DARKWOOD);
      add(box(0.07, 2.58, 0.07, sx, 0, -0.7), DARKWOOD);
    }
    add(box(2.5, 0.07, 1.1, 0, 0.86, 0.1), WOOD);
    add(box(2.5, 0.83, 0.04, 0, 0.03, 0.65), CREAM);
    add(box(2.5, 0.16, 0.05, 0, 0.6, 0.66), color);
    for (const sx of [-1.23, 1.23]) add(box(0.04, 0.83, 1.1, sx, 0.03, 0.1), CREAM);
    add(box(2.45, 0.05, 0.34, 0, 1.3, -0.55), WOOD);
    for (let k = 0; k < 6; k++) add(box(0.22, 0.2 + rng() * 0.16, 0.2, -1 + k * 0.4, 1.35, -0.55), FRUIT[Math.floor(rng() * FRUIT.length)]);
    for (let k = 0; k < 8; k++) { // striped canopy, lower at the front, with a hanging edge
      const lx = -1.27 + k * 0.363, c = k % 2 ? CREAM : color;
      add(new THREE.BoxGeometry(0.363, 0.045, 1.9).rotateX(0.2).translate(lx, 2.45, 0.05), c);
      add(box(0.363, k % 2 ? 0.2 : 0.26, 0.03, lx, k % 2 ? 2.06 : 2, 0.98), c);
    }
    for (let k = 0; k < 4; k++) {
      const lx = -0.9 + k * 0.6, fruit = FRUIT[Math.floor(rng() * FRUIT.length)];
      add(box(0.52, 0.13, 0.66, lx, 0.93, 0.15), DARKWOOD);
      for (let f = 0; f < 8; f++) {
        add(new THREE.IcosahedronGeometry(0.095, 0).translate(lx - 0.11 + (f % 2) * 0.22 + (rng() - 0.5) * 0.05, 1.08 + rng() * 0.03, -0.08 + Math.floor(f / 2) * 0.155), fruit);
      }
    }
    add(box(0.55, 0.36, 0.46, -1.65, 0, -0.3), WOOD);
    add(box(0.55, 0.36, 0.46, -1.62, 0.37, -0.27), DARKWOOD);
    for (let k = 0; k < 5; k++) lit(box(0.07, 0.09, 0.07, -1 + k * 0.5, 2.1, 0.86));
    cast(box(2.9, 0.06, 1.9, 0, 2.42, 0.05));
    cast(box(2.5, 0.9, 1.1, 0, 0, 0.1));
    dim(box(2.9, 0.2, 1.9, 0, 2.3, 0.05), color);
    dim(box(2.5, 0.92, 1.2, 0, 0, 0.1), CREAM);
    block(1.35, 0.78, 2.6);
  };

  /** A news and coffee kiosk, serving from local +z. */
  const kiosk = (x, z, turn, color) => {
    if (!put(x, z, turn, 1.9)) return;
    add(box(2.75, 0.15, 2.35), 0x55524d);
    add(box(2.5, 2.3, 2.1, 0, 0.15, 0), color);
    add(box(1.95, 1.08, 0.03, 0, 1.11, 1.055), CREAM);
    add(box(1.8, 0.96, 0.04, 0, 1.17, 1.065), GLASS);
    add(box(2.15, 0.08, 0.42, 0, 1.08, 1.22), WOOD);
    for (let k = 0; k < 7; k++) add(box(0.18, 0.08 + rng() * 0.2, 0.18, -0.85 + k * 0.28, 1.16, 1.25), FRUIT[Math.floor(rng() * FRUIT.length)]);
    for (const sx of [-1.27, 1.27]) {
      for (let row = 0; row < 3; row++) {
        add(box(0.08, 0.04, 1.7, sx, 0.6 + row * 0.46, 0), IRON);
        for (let k = 0; k < 5; k++) add(box(0.04, 0.34, 0.27, sx, 0.64 + row * 0.46, -0.66 + k * 0.33), rng() < 0.3 ? CREAM : AWNINGS[Math.floor(rng() * AWNINGS.length)]);
      }
    }
    add(box(2.54, 0.28, 2.14, 0, 2.14, 0), CREAM);
    add(box(3.1, 0.14, 2.9, 0, 2.45, 0.15), IRON);
    add(box(2.2, 0.22, 1.8, 0, 2.59, 0), color);
    add(new THREE.ConeGeometry(1.2, 0.42, 4).rotateY(Math.PI / 4).scale(1.1, 1, 0.9).translate(0, 3.02, 0), color);
    lit(box(1.7, 0.06, 0.03, 0, 2.06, 1.09));
    cast(box(2.5, 2.45, 2.1));
    cast(box(3.1, 0.14, 2.9, 0, 2.45, 0.15));
    dim(box(2.5, 2.45, 2.1), color);
    dim(box(3.1, 0.4, 2.9, 0, 2.45, 0.15), IRON);
    block(1.38, 1.25, 2.85);
  };

  /** Sitters face local +z. */
  const bench = (x, z, turn) => {
    if (!put(x, z, turn, 1)) return;
    for (const sx of [-0.85, 0.85]) {
      for (const sz of [-0.24, 0.2]) add(box(0.08, 0.45, 0.08, sx, 0, sz), IRON);
      add(box(0.08, 0.05, 0.54, sx, 0.4, -0.02), IRON);
      add(box(0.07, 0.52, 0.06, sx, 0.45, -0.3), IRON);
      add(box(0.09, 0.05, 0.5, sx, 0.66, -0.04), IRON);
    }
    for (let k = 0; k < 3; k++) add(box(1.9, 0.045, 0.13, 0, 0.45, -0.17 + k * 0.17), WOOD);
    for (let k = 0; k < 2; k++) add(box(1.9, 0.13, 0.04, 0, 0.62 + k * 0.18, -0.29), WOOD);
    cast(box(1.9, 0.5, 0.55));
    dim(box(1.9, 0.5, 0.55), WOOD);
    block(0.95, 0.32, 0.95);
  };

  const bollard = (x, z) => {
    if (!put(x, z, 0, 0.2)) return;
    add(tube(0.11, 0.085, 0.86, 8), IRON);
    add(tube(0.096, 0.094, 0.07, 8, 0.7), 0xc9b26a);
    add(new THREE.SphereGeometry(0.095, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.86, 0), IRON);
    city.solids.post(at.x + cx, at.z + cz, 0.12, 0.95);
  };

  // four quarters between the walkways: two hold a market, two a kiosk
  let awning = seed % AWNINGS.length;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const inZ = sz < 0 ? 0 : Math.PI; // faces the walkway that runs along x
      const inX = (-sx * Math.PI) / 2;  // faces the walkway that runs along z
      const tidy = (x, z, turn, len) => planter(sx * x, sz * z, turn, len);
      roundPlanter(sx * 14.5, sz * 14.5);
      if (sx * sz < 0) {
        for (const x of [12.5, 18, 23.5]) stall(sx * x, sz * 23.5, inZ, AWNINGS[awning++ % AWNINGS.length]);
        for (const z of [14, 18.6]) stall(sx * 24.5, sz * z, inX, AWNINGS[awning++ % AWNINGS.length]);
        tidy(8.4, 19.5, Math.PI / 2, 3);
        tidy(19, 8.4, 0, 3);
        bench(sx * 8.6, sz * 16.4, inX);
        bench(sx * 24, sz * 8.6, inZ);
        tree(sx * 28.3, sz * 9.5);
        tree(sx * 9.5, sz * 28.3);
      } else {
        kiosk(sx * 21, sz * 21, Math.atan2(-sx, -sz), KIOSKS[(seed + (sx > 0 ? 1 : 0)) % KIOSKS.length]);
        tidy(8.4, 23, Math.PI / 2, 3.6);
        tidy(23, 8.4, 0, 3.6);
        tidy(28.2, 19.5, Math.PI / 2, 3);
        tidy(19.5, 28.2, 0, 3);
        bench(sx * 17, sz * 9, inZ);
        bench(sx * 9, sz * 17, inX);
        bench(sx * 26.6, sz * 19.5, inX);
        bench(sx * 19.5, sz * 26.6, inZ);
        tree(sx * 27, sz * 13);
        tree(sx * 13, sz * 27);
        tree(sx * 27, sz * 27);
      }
    }
  }
  // bollards round the edge, open where the walkways meet the street; joggers pass inside, walkers outside
  for (let t = 8.5; t < 34; t += 3) {
    for (const a of [-t, t]) for (const d of [-35.6, 35.6]) { bollard(a, d); bollard(d, a); }
  }

  const near = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries(parts, false), stuff);
  body.receiveShadow = true;
  near.add(body);
  if (shrubs.length) near.add(instances(shrub, kit.species[0].leaf, shrubs));
  if (crowns.length) near.add(instances(kit.species[0].near, kit.species[0].leaf, crowns));
  if (glow.length) near.add(new THREE.Mesh(mergeGeometries(glow, false), city.lampMat));
  const caster = new THREE.Mesh(mergeGeometries(shade, false), proxy);
  caster.castShadow = true;
  near.add(caster);

  const lod = new THREE.LOD();
  lod.position.set(at.x, 0, at.z);
  lod.addLevel(near, 0);
  lod.addLevel(new THREE.Mesh(mergeGeometries(simple, false), stuff), FAR, 0.05);
  lod.addLevel(new THREE.Object3D(), GONE, 0.05);
  city.group.add(lod);
  return lod;
}

/**
 * Furnishes every plaza and square in city.parks and makes it all solid. Call once, after
 * city.buildTraffic(). The levels of detail switch themselves, so there is nothing to update.
 */
export function buildPlazas(city) {
  const shared = {
    kit: treeKit(),
    shrub: shrubGeometry(),
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
    proxy: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), // only the sun sees it
  };
  return city.parks.filter((p) => p.plaza || p.square).map((at, i) => furnish(city, at, shared, 41 + i * 7));
}
