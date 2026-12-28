import * as THREE from 'three';
import { mulberry32, glowColor } from '../core/util.js';
import { loadTex, loadImage } from './assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Traffic, plantTrees } from './props.js';
import { Crowd } from './people.js';
import { makeWindowMaterial } from './facade.js';
import { makeGroundMaterial, parkLayout } from './ground.js';
import { makeWaterMaterial } from './water.js';
import { Waves, WATER_Y } from './waves.js';
import { StreetLife } from './streetlife.js';
import { Solids } from './solids.js';
import { Spots } from './spots.js';
import { StreetProps } from './streetProps.js';
import { Tiled } from './tiles.js';
import { LEAN, EASE, setLean, Distant } from './lean.js';
import { Skyline, shades, opaque } from './sight.js';
import { matrix, buildDressing, buildBridges, buildStadium, buildHarbour, Boats } from './districts.js';
import { Outskirts } from './outskirts.js';
import { walkHill, pushOut } from './hills.js';
import { parkedCars } from './vehicles.js';
import { Hawkers, shareKerbs } from './hawkers.js';
import { plantHedges, plantRoads } from './hedges.js';
import { plantPosts } from './chowk.js';
import { buildGopuram, pavilions, buildSite, pointed } from './landmarks.js';
import { partsNear, makeKit, Sink, building, house, GLASS, curtainWall } from './buildings.js';
import { buildPlazas } from './plazas.js';
import { Metro } from './metro.js';
import { StreetLights } from './streetLights.js';
import { Bazaar } from './bazaar/index.js';

export const PITCH = 104;      // block + road
export const BLOCK = 80;
export const ROAD = PITCH - BLOCK;
export const N = 28;           // blocks per axis
export const HALF = (N * PITCH) / 2;
export const SHORE = HALF + 150; // water begins east of this x
export const CEILING = 720;
const BIN = PITCH / 4;         // collision boxes are filed in squares this wide
export const CORE = 700;       // missions stay within this distance of the centre
const RIVER_I = 8;             // this column of blocks is water
export const RIVER_X = -HALF + PITCH / 2 + RIVER_I * PITCH;
const RIVER_MIN = RIVER_X - BLOCK / 2, RIVER_MAX = RIVER_X + BLOCK / 2;

export const isRiver = (x) => x > RIVER_MIN && x < RIVER_MAX;
/** How far from the middle of its road a vehicle drives: on the left. */
export const laneOf = (axis, dir) => dir * 3.6 * (axis === 'x' ? -1 : 1);

// The bridges arch over the river so that boats pass underneath.
const RISE = 3.6;  // deck height over the channel
const RAMP = 20;   // metres of slope at each bank
export function riverRise(x) {
  if (!isRiver(x)) return 0;
  const t = Math.min(1, Math.min(x - RIVER_MIN, RIVER_MAX - x) / RAMP);
  return RISE * t * t * (3 - 2 * t);
}
/** Height of a bridge road surface at (x, z), or 0 where there is no bridge. */
export function deckAt(x, z) {
  const rise = riverRise(x);
  if (!rise) return 0;
  const k = Math.round((z + HALF) / PITCH);
  return k >= 0 && k <= N && Math.abs(z - (k * PITCH - HALF)) <= ROAD / 2 ? rise : 0;
}

/** Which part of town a block belongs to. */
export function districtAt(x, z) {
  if (isRiver(x)) return 'river';
  if (x < RIVER_X) return 'old';
  if (x > 720) return 'harbour';
  if (Math.hypot(x - GLASS.x, z - GLASS.z) < GLASS.r) return 'downtown';
  return z < -620 ? 'park' : 'midtown';
}

const _way = { x: 0, y: 0, z: 0 };

/**
 * How high a collision box reaches at (x, z). Most are flat-topped. A pitched roof has a `slope`:
 * it falls from `base + rise` at its ridge or point to `base`, `ax` and `az` being one over its
 * half widths (0 along a ridge). Hills and the houses on them have a `shape` of their own.
 */
export function topAt(b, x, z) {
  if (b.shape) return b.shape.top(x, z);
  const s = b.slope;
  return s ? s.base + s.rise * Math.max(0, 1 - Math.max(Math.abs(x - s.cx) * s.ax, Math.abs(z - s.cz) * s.az)) : b.maxY;
}

export class City {
  constructor(scene, seed = 7) {
    this.solids = new Solids();
    this.spots = new Spots(); // what can be used on foot
    // the sea ends where the outer chunks begin again
    this.seaEnd = -HALF + Math.ceil((SHORE + 900 + HALF) / (PITCH * 4)) * PITCH * 4;
    this.scene = scene;
    this.rng = mulberry32(seed);
    this.boxes = [];          // collision AABBs
    this.grid = new Map();
    this.roofs = [];          // candidate roof spots {x,y,z,w,d}
    this.parks = [];
    this.uniforms = {
      uNight: { value: 0.8 },
      uWinA: { value: new THREE.Color(0xffd9a0).multiplyScalar(1.4) },
      uWinB: { value: new THREE.Color(0x9fd8ff).multiplyScalar(1.3) },
      uWallMap: { value: loadTex('concrete_tile_facade_diff_1k', { srgb: true }) },
      uWallRough: { value: loadTex('concrete_tile_facade_rough_1k') },
    };
    this.group = new THREE.Group();
    scene.add(this.group);
    this.t = 0;
  }

  key(i, j) { return (i + 100000) * 200003 + (j + 100000); }
  cellOf(v) { return Math.floor(v / BIN); }

  /** keep: list it in this.boxes, the permanent city that the minimap draws. */
  /** True over open water: the river or the sea, unless on a bridge, the pier or the jetty. `feet` is the height of the soles. */
  waterAt(x, z, feet = 0) {
    const river = isRiver(x);
    if (!river && !(x > SHORE && x < this.seaEnd)) return false;
    const k = Math.round((z + HALF) / PITCH);
    if (river && k >= 0 && k <= N && Math.abs(z - (k * PITCH - HALF)) <= ROAD / 2 && feet > deckAt(x, z) - 1.2) return false;
    for (const b of this.boxesNear(x, z)) {
      if (!b.deck && !b.shape && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.maxY > 0 && feet > topAt(b, x, z) - 1.2) return false;
    }
    return true;
  }

  /** Something strikes at p: if that is water, or close over it, up go the waves and spray. 0.1 is a bolt, 1 a missile. */
  splash(p, power) {
    const hard = power * (1 - Math.max(0, p.y - WATER_Y) / 8);
    if (hard <= 0.02 || !this.waterAt(p.x, p.z, WATER_Y)) return false;
    this.waves.hit(p.x, p.z, hard);
    this.onSplash?.(p.x, p.z, hard);
    return true;
  }

  /** The x of the nearest dry ground, going straight across from over water. */
  shoreFrom(x) {
    if (isRiver(x)) return x < RIVER_X ? RIVER_MIN - 3 : RIVER_MAX + 3;
    return x - SHORE < this.seaEnd - x ? SHORE - 5 : this.seaEnd + 3;
  }

  /** Gives everything that is not a building a body, so that nothing can be walked or flown through. */
  solidify(bridges) {
    const solids = this.solids, street = this.street, lanterns = () => street.enabled;
    for (const [x, z] of this.treeSpots) solids.tree(x, z);
    for (const [x, z] of this.poles) solids.post(x, z, 0.22, deckAt(x, z) + 7.3, deckAt(x, z), () => !street.enabled);
    const posts = { lamp: [0.2, 7.6], hydrant: [0.22, 0.75], trash: [0.34, 1.05] };
    const blocks = { bench: [1, 0.35, 0.95], planter: [0.75, 0.3, 0.75], barrier: [0.9, 0.28, 0.85], utility: [0.42, 0.28, 1.4] };
    for (const [kind, [r, h]] of Object.entries(posts)) for (const it of street.items[kind]) solids.post(it.x, it.z, r, h, 0, lanterns);
    for (const [kind, [hw, hl, h]] of Object.entries(blocks)) for (const it of street.items[kind]) solids.block(it.x, it.z, it.yaw, hw, hl, h, 0, lanterns);
    for (const b of this.strips.beds) solids.block(b.x, b.z, 0, b.hw, b.hl, 0.9);
    const furniture = this.people.furniture;
    for (const u of furniture.umbrella) this.addPart(u.x - 1.1, u.x + 1.1, u.z - 1.1, u.z + 1.1, 2.13, 2.5);
    for (const t of furniture.table) solids.post(t.x, t.z, 0.45, 0.85);
    for (const c of furniture.chair) solids.post(c.x, c.z, 0.24, 0.95);
    for (const b of furniture.bench) solids.block(b.x, b.z, b.yaw, 0.85, 0.3, 0.95);
    for (const c of furniture.chair) this.spots.add({ kind: 'chair', x: c.x, z: c.z, yaw: c.yaw });
    for (const b of furniture.bench) this.spots.add({ kind: 'bench', x: b.x, z: b.z, yaw: b.yaw });
    for (const b of street.items.bench) this.spots.add({ kind: 'bench', x: b.x, z: b.z, yaw: b.yaw, on: lanterns });
    // bridge rails, following the arch
    for (const z of bridges) {
      for (const side of [-1, 1]) {
        for (let x = RIVER_MIN; x < RIVER_MAX - 0.1; x += 4) {
          const y = riverRise(x + 2);
          solids.block(x + 2, z + side * (ROAD / 2 - 0.3), 0, 2, 0.12, y + 1.15, y - 0.5);
        }
      }
    }
    const wall = { x: SHORE, z: 0, yaw: 0, hw: 3, hl: 6, y0: -2, y1: 1.8 }, rail = { x: SHORE + 2.8, z: 0, yaw: 0, hw: 0.07, hl: 6, y0: 1.8, y1: 3 };
    solids.movers.push(
      (p) => this.people.near,
      (p) => this.traffic.near,
      (p) => this.boats.near(p),
      // the sea wall runs on for ever, broken only where the pier and jetty leave it
      (p) => (Math.abs(p.x - SHORE) < 6 && Math.abs(p.z) > 15 && Math.abs(p.z - 640) > 7 ? [Object.assign(wall, { z: p.z }), Object.assign(rail, { z: p.z })] : []),
      (p) => (this.others?.() || []).filter((e) => e.alive && Math.abs(e.pos.x - p.x) < 12 && Math.abs(e.pos.z - p.z) < 12)
        .map((e) => ({ x: e.pos.x, z: e.pos.z, r: e.radius * 0.8, y0: e.pos.y - e.radius, y1: e.pos.y + e.radius, soft: true })),
    );
  }

  addBox(minX, maxX, minZ, maxZ, minY, maxY, keep = true, slope = null) {
    // a pitched roof comes to its ridge or point over the middle of the box; maxY is that highest point
    const b = { minX, maxX, minZ, maxZ, minY, maxY, slope: slope && { ...slope, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2 } };
    if (keep) this.boxes.push(b);
    const i0 = this.cellOf(minX), i1 = this.cellOf(maxX), j0 = this.cellOf(minZ), j1 = this.cellOf(maxZ);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(b);
    }
    return b;
  }

  removeBox(b) {
    for (let i = this.cellOf(b.minX); i <= this.cellOf(b.maxX); i++) for (let j = this.cellOf(b.minZ); j <= this.cellOf(b.maxZ); j++) {
      const list = this.grid.get(this.key(i, j));
      const at = list ? list.indexOf(b) : -1;
      if (at >= 0) list.splice(at, 1);
    }
  }

  /** A part that stands off a building or hangs in the air: nothing is lifted on to it from below, and the minimap leaves it out. */
  addPart(minX, maxX, minZ, maxZ, minY, maxY) {
    const b = this.addBox(minX, maxX, minZ, maxZ, minY, maxY, false);
    b.over = true;
    return b;
  }

  /** The balconies and lean-to roofs of the walls round the player, which are only worked out near by. */
  updateParts(focus) {
    const last = this.partsAt ??= new THREE.Vector3(1e9, 0, 0);
    if (last.distanceToSquared(focus) < 36) return;
    last.copy(focus);
    for (const b of this.nearParts ?? []) this.removeBox(b);
    this.nearParts = partsNear(focus, 20).map((p) => { const b = this.addPart(...p); b.lens = p[6]; return b; });
  }

  boxesNear(x, z) { return this.grid.get(this.key(this.cellOf(x), this.cellOf(z))) || EMPTY; }

  /** `wet`: shots and beams go on down to the water, where walking and flying stop at street level. */
  pointInside(p, wet = false) {
    if (p.y <= 0 && !(wet && p.y > WATER_Y && this.waterAt(p.x, p.z, WATER_Y))) return true;
    for (const b of this.boxesNear(p.x, p.z)) {
      if (b.lens) continue;
      if (p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y < b.maxY && p.y > b.minY && p.y < topAt(b, p.x, p.z)) return true;
    }
    return false;
  }

  /** Top of whatever stands at (x, z). Pass y so that someone under a bridge is not lifted onto it. */
  heightAt(x, z, y) {
    const deck = deckAt(x, z);
    let h = y === undefined || y > deck - 1.2 ? deck : 0;
    for (const b of this.boxesNear(x, z)) {
      if (b.deck || b.lens || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if ((b.shape || b.over) && y < b.minY) continue; // some hill houses jut out over the ledge below, and streets run under the metro
      h = Math.max(h, topAt(b, x, z));
    }
    return h;
  }

  /** Which way to the nearest footing within a step of soles at height `feet`, as an angle, or null. */
  footing(x, z, y, feet) {
    for (const far of [0.5, 0.9, 1.3]) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, h = this.heightAt(x + Math.cos(a) * far, z + Math.sin(a) * far, y);
        if (h > feet - 1 && h < feet + 0.8) return a;
      }
    }
    return null;
  }

  /** Height of the highest hill at (x, z), or 0. */
  hillAt(x, z) {
    let top = 0;
    for (const b of this.boxesNear(x, z)) if (b.hill) top = Math.max(top, b.hill.top(x, z));
    return top;
  }

  /** Someone on foot has stepped from (x0, z0) to pos: hills stop them at cliffs. */
  walk(x0, z0, pos, vel, dt) {
    if (!this.boxesNear(pos.x, pos.z).some((b) => b.hill)) return;
    const hill = (x, z) => this.hillAt(x, z), above = (x, z) => this.heightAt(x, z, pos.y) - hill(x, z);
    if (above(x0, z0) > 0.05 || above(pos.x, pos.z) > 0.05) return; // on a roof, whatever the ground does below
    walkHill(hill, (x, z) => above(x, z) < 0.8, x0, z0, pos, vel, dt);
  }

  /** Someone on foot, as wide as `r`, is kept out of all that stands between the heights `low` and `high`: only ever sideways. */
  block(pos, r, low, high) {
    const i0 = this.cellOf(pos.x - r), i1 = this.cellOf(pos.x + r), j0 = this.cellOf(pos.z - r), j1 = this.cellOf(pos.z + r);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const b of this.grid.get(this.key(i, j)) || EMPTY) {
      if (b.shape || b.lens || b.deck || low >= b.maxY || high <= b.minY) continue;
      const qx = Math.max(b.minX, Math.min(pos.x, b.maxX)), qz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - qx, dz = pos.z - qz, d = Math.hypot(dx, dz);
      if (d >= r || (b.slope && low >= topAt(b, qx, qz))) continue;
      if (d > 1e-4) { pos.x = qx + (dx / d) * r; pos.z = qz + (dz / d) * r; continue; }
      const out = [pos.x - b.minX, b.maxX - pos.x, pos.z - b.minZ, b.maxZ - pos.z], k = out.indexOf(Math.min(...out));
      if (k < 2) pos.x = k ? b.maxX + r : b.minX - r; else pos.z = k > 2 ? b.maxZ + r : b.minZ - r;
    }
  }

  /** Pushes a sphere out of buildings and hills. Returns {hit, nx, ny, nz} using the deepest contact. */
  collideSphere(pos, r, out) {
    out.hit = false; out.nx = 0; out.ny = 0; out.nz = 0;
    const ci = this.cellOf(pos.x), cj = this.cellOf(pos.z);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = this.grid.get(this.key(ci + di, cj + dj));
      if (!list) continue;
      for (const b of list) {
        if (b.lens) continue;
        if (b.shape) { if (!di && !dj) b.shape.collide(pos, r, out); continue; }
        if (pos.x + r < b.minX || pos.x - r > b.maxX || pos.z + r < b.minZ || pos.z - r > b.maxZ) continue;
        if (!pushOut(pos, r, b.minX, b.maxX, b.minY, (x, z) => topAt(b, x, z), b.minZ, b.maxZ, _way)) continue;
        out.hit = true; out.nx = _way.x; out.ny = _way.y; out.nz = _way.z;
      }
    }
    return out;
  }

  /** Line-of-sight check by sampling. */
  lineClear(a, b, step = 8) {
    const d = a.distanceTo(b);
    const n = Math.ceil(d / step);
    const p = _v;
    for (let i = 1; i < n; i++) {
      p.lerpVectors(a, b, i / n);
      if (this.pointInside(p)) return false;
    }
    return true;
  }

  roadLine(k) { return -HALF + k * PITCH; }

  randomStreetPoint() {
    const r = this.rng;
    const axisX = Math.random() < 0.5;
    const line = this.roadLine(1 + Math.floor(Math.random() * (N - 1)));
    const along = -HALF + 30 + Math.random() * (N * PITCH - 60);
    return axisX ? new THREE.Vector3(along, 0, line) : new THREE.Vector3(line, 0, along);
  }

  randomRoof(maxDist = HALF) {
    for (let tries = 0; tries < 50; tries++) {
      const r = this.roofs[Math.floor(Math.random() * this.roofs.length)];
      if (Math.hypot(r.x, r.z) < maxDist) return r;
    }
    return this.roofs[0];
  }

  // ------------------------------------------------------------
  async build(progress = () => {}) {
    const rng = this.rng;
    const g = this.group;

    // Ground: road surface mapped by world position, so it lines up across the river and bridges
    const groundMat = await makeGroundMaterial(PITCH, ROAD, this.uniforms.uNight);
    this.groundMat = groundMat;
    const road = (x0, x1, z0, z1, segments = 1) => {
      const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segments).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HALF) / PITCH, (HALF - p.getZ(i)) / PITCH);
      if (segments > 1) {
        for (let i = 0; i < p.count; i++) p.setY(i, riverRise(p.getX(i)));
        geo.computeVertexNormals();
      }
      const mesh = new THREE.Mesh(geo, groundMat);
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    const edge = HALF; // the outskirts carry the streets on from here
    road(-edge, RIVER_MIN, -edge, edge);
    road(RIVER_MAX, edge, -edge, edge);
    road(edge, SHORE - 13, -edge, edge); // paved through to the harbour front
    const lines = Array.from({ length: N + 1 }, (_, k) => this.roadLine(k));
    for (const line of lines) road(RIVER_MIN, RIVER_MAX, line - ROAD / 2, line + ROAD / 2, 40);

    const landMat = new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 1 });
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.land = [0, 1].map(() => {
      const land = new THREE.Mesh(flat, landMat);
      land.position.y = -0.4; // far enough under the streets that the two never flicker
      land.receiveShadow = true;
      g.add(land);
      return land;
    });

    this.waves = new Waves(g);
    this.water = new THREE.Mesh(flat, makeWaterMaterial(this.waves.view));
    this.waves.material.color = this.water.material.color; // one colour, set in lighting.js
    this.water.position.y = -1.2;
    g.add(this.water);
    this.river = new THREE.Mesh(flat, this.water.material);
    this.river.position.set(RIVER_X, -1.2, 0);
    g.add(this.river);
    this.follow({ x: 0, z: 0 });

    // sea wall + pier
    const concrete = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 1), concrete);
    wall.position.set(SHORE, 0.3, 0); wall.receiveShadow = true; wall.scale.z = 9000; g.add(wall);
    this.seaWall = wall;
    const pierLen = 340;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 2, 28), new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.9 }));
    pier.position.set(SHORE + pierLen / 2, 1, 0); pier.castShadow = pier.receiveShadow = true; g.add(pier);
    this.addBox(SHORE, SHORE + pierLen, -14, 14, -2, 2);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(38, 1.2, 8, 48), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.6, roughness: 0.35, emissive: 0x3fe0ff, emissiveIntensity: 0.0 }));
    wheel.position.set(SHORE + pierLen - 60, 44, 0); wheel.rotation.y = Math.PI / 2; g.add(wheel);
    const spokes = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 76, 6), wheel.material);
    for (let i = 0; i < 6; i++) { const s = spokes.clone(); s.rotation.x = (i / 6) * Math.PI; wheel.add(s); }
    const wheelLights = new THREE.Mesh(new THREE.TorusGeometry(38.6, 0.35, 6, 96), new THREE.MeshBasicMaterial({ color: glowColor(0xff6bd5, 2.5) }));
    wheel.add(wheelLights);
    this.wheel = wheel;
    this.wheelGlow = wheelLights;
    this.addBox(SHORE + pierLen - 64, SHORE + pierLen - 56, -40, 40, 4, 84);

    progress(0.15, 'LAYING STREET GRID');
    await tick();

    // Buildings
    const winMat = makeWindowMaterial(this.uniforms);
    this.winMat = winMat;
    this.kit = makeKit(winMat);
    const sink = new Sink((x, z, w, d, y0, y1, slope) => opaque(this.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1, true, slope)), (...box) => this.addPart(...box));
    this.awnings = sink.parts.awning = []; // where people wait out the rain
    const palette = [0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const antennas = [];
    const containers = [], helipads = [];
    const brick = [0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0].map((c) => new THREE.Color(c));
    const tiles = [0x8a3f2c, 0x6e3226, 0x9a5a35, 0x4d4a52].map((c) => new THREE.Color(c));
    const shed = [0x77838d, 0x5f7387, 0x8d9296, 0x6d665c].map((c) => new THREE.Color(c));

    const treesPos = [];
    const centerI = N / 2 - 1, centerJ = N / 2 - 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const cx = -HALF + PITCH / 2 + i * PITCH;
        const cz = -HALF + PITCH / 2 + j * PITCH;
        const density = Math.exp(-Math.pow(Math.hypot(cx - GLASS.x, cz - GLASS.z) / GLASS.r, 2));
        const near = Math.hypot(cx, cz + 200) < 330; // all of it low, to look out over from any roof
        const district = districtAt(cx, cz);
        if (district === 'river') continue;
        if (cx === GLASS.x && cz === GLASS.z) { this.buildSpire(cx, cz); continue; }
        if (i === centerI + 1 && j === centerJ) { this.parks.push({ x: cx, z: cz, plaza: true }); continue; }
        if (i === TOWER_I && j === TOWER_J) { this.parks.push({ x: cx, z: cz, square: true }); buildGopuram(g, this, cx, cz); continue; }
        const parkChance = district === 'park' ? 0.62 : 0.07 + (1 - density) * 0.05;
        if (i === centerI + 1 && j === 8) { // a tower going up under its crane, between offices
          buildSite(g, this, cx - 18, cz + 18, 34, 34, 72);
          for (const [a, b] of [[1, 1], [1, -1], [-1, -1]]) this.roofs.push(building(sink, rng, cx + a * 18, cz + b * 18, 30, 30, 20 + rng() * 14, palette[2]));
          continue;
        }
        const green = i === centerI + 1 && j === centerJ - 2; // beside the metro station
        if (rng() < (green ? 1 : near ? 0.12 : parkChance)) {
          const stand = parkLayout(cx, cz) === 0; // its walks ring a bandstand in the middle
          this.parks.push({ x: cx, z: cz, stand });
          const n = district === 'park' ? 26 : 20;
          for (let t = 0; t < n; t++) {
            const dx = (rng() - 0.5) * (BLOCK - 10), dz = (rng() - 0.5) * (BLOCK - 10), size = 0.7 + rng() * 0.8;
            const ring = Math.max(Math.abs(dx), Math.abs(dz));
            if (ring > 29.5 && ring < 34.5) continue; // where the benches stand and the joggers run
            if (stand && Math.hypot(dx, dz) < 9.5) continue;
            treesPos.push([cx + dx, cz + dz, size]);
          }
          continue;
        }
        const inner = BLOCK - 8;
        // the old town, both sides of the metro and a block here and there among the towers
        const low = near || district === 'old' || (district === 'midtown' && rng() < (i === centerI || i === centerI + 1 ? 0.8 : 0.6));
        if (low) {
          // tight rows of low painted houses
          const lot = inner / 4;
          for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
            const endA = a === 0 || a === 3, endB = b === 0 || b === 3;
            if (!endA && !endB) continue; // the courtyard
            const lx = cx - inner / 2 + lot * (a + 0.5), lz = cz - inner / 2 + lot * (b + 0.5);
            // wall to wall along the street, some set a little further back than others
            const w = lot * (endB ? 0.985 : 0.84 + rng() * 0.14), d = lot * (endA ? 0.985 : 0.84 + rng() * 0.14);
            house(sink, rng, lx, lz, w, d, 7.4 + Math.pow(rng(), 1.5) * 15, brick[Math.floor(rng() * brick.length)], tiles[Math.floor(rng() * tiles.length)]);
          }
          for (const s of [-1, 1]) treesPos.push([cx + s * 8, cz + (rng() - 0.5) * 22, 1.05 + rng() * 0.5]);
          continue;
        }
        if (district === 'harbour') {
          if (rng() < 0.45) {
            // container yard
            for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) {
              const stack = Math.floor(rng() * 4);
              for (let k = 0; k < stack; k++) containers.push({ x: cx + a * 13, y: k * 2.9, z: cz + b * 23, w: 6, h: 2.8, d: 18 });
              if (stack) this.addBox(cx + a * 13 - 3, cx + a * 13 + 3, cz + b * 23 - 9, cz + b * 23 + 9, 0, stack * 2.9);
            }
          } else {
            for (const s of [-1, 1]) {
              // warehouse: long shed with a ridged roof, vents and loading doors
              const h = 9 + rng() * 9, sz = cz + s * inner * 0.26, col = shed[Math.floor(rng() * shed.length)];
              sink.add('body', cx, 0, sz, inner * 0.92, h, inner * 0.4, col);
              sink.solid(cx, sz, inner * 0.92, inner * 0.4, 0, h + 4, { base: h + 0.5, rise: 3.5, ax: 2 / (inner * 0.92), az: 2 / (inner * 0.4) }); // the walls and the roof on them
              sink.add('cap', cx, h - 0.2, sz, inner * 0.95, 0.7, inner * 0.43, col);
              sink.add('crown', cx, h + 0.5, sz, inner * 0.92, 3.5, inner * 0.4, col);
              for (let v = -2; v <= 2; v++) {
                sink.add('plant', cx + v * 12, h + 0.5, sz + inner * 0.14, 2.2, 1.8, 2.2);
                sink.add('door', cx + v * 13, 0, sz + s * (inner * 0.2 + 0.05), 5, 3.5, 0.2); // under the shop signs
              }
              this.roofs.push({ x: cx, y: h + 3, z: sz, w: inner * 0.92, d: inner * 0.4 });
            }
          }
          continue;
        }
        const split = density > 0.55 ? (rng() < 0.4 ? 1 : 2) : (rng() < 0.5 ? 2 : 3);
        const lot = inner / split;
        for (let a = 0; a < split; a++) {
          for (let b = 0; b < split; b++) {
            const lx = cx - inner / 2 + lot * (a + 0.5);
            const lz = cz - inner / 2 + lot * (b + 0.5);
            const w = lot * (0.72 + rng() * 0.24);
            const d = lot * (0.72 + rng() * 0.24);
            let h = 10 + Math.pow(rng(), 1.6) * ((district === 'park' ? 14 : 26) + 190 * density);
            if (rng() < 0.12) h *= 0.45;
            if (split === 1) h *= 1.25;
            const col = palette[Math.floor(rng() * palette.length)];
            const roof = building(sink, rng, lx, lz, w, d, h, col);
            this.roofs.push(roof);
            if (roof.flat && roof.y > 60 && roof.y < 190 && roof.w > 16 && rng() < 0.14) helipads.push({ x: lx, y: roof.y + 4.2, z: lz, r: Math.min(roof.w, roof.d) * 0.4 });
            else if (roof.flat && roof.y > 110 && rng() < 0.6) antennas.push([lx, roof.y, lz, 8 + rng() * 22]);
          }
        }
      }
    }
    for (const f of sink.fronts) this.spots.front(f);
    // each kind of part is tiled, so what is behind the camera or too far to see costs nothing
    this.architecture = Object.entries(sink.parts).map(([kind, items]) => {
      const part = this.kit[kind];
      // A tile is drawn whole, so the trimmings that are only drawn close by get small tiles:
      // in an 832 m one, a balcony "to 260 m" was still drawn a kilometre away.
      const size = part.near || part.to < 500 ? 208 : part.to < 1000 ? 416 : 832;
      const levels = [{ geometry: part.geometry, material: part.material, shadow: part.shadow, to: part.to }];
      if (part.near) { levels[0].from = NEAR; levels.push({ geometry: part.near, material: part.material, to: NEAR }); }
      return new Tiled(g, items, levels, size);
    });

    progress(0.45, 'RAISING SKYLINE');
    await tick();

    // Antennas + blinking beacons
    const antMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.7, roughness: 0.4 }), antennas.length);
    this.beaconMat = new THREE.MeshBasicMaterial({ color: glowColor(0xff2a2a, 3) });
    const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 8, 6), this.beaconMat, antennas.length);
    antennas.forEach(([x, y, z, h], k) => {
      m4.compose(ps.set(x, y, z), q, sc.set(1, h, 1)); antMesh.setMatrixAt(k, m4);
      m4.compose(ps.set(x, y + h, z), q, sc.set(1, 1, 1)); beacons.setMatrixAt(k, m4);
      this.addBox(x - 0.5, x + 0.5, z - 0.5, z + 0.5, y, y + h);
    });
    g.add(antMesh, beacons);

    // Parks
    const slab = new THREE.PlaneGeometry(BLOCK - 8, BLOCK - 8).rotateX(-Math.PI / 2);
    const above = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
    const grass = new THREE.MeshStandardMaterial({ color: 0x24432b, roughness: 1, ...above });
    // plazas and squares show the patterned paving that is part of the street surface
    const lawns = this.parks.filter((p) => !p.plaza && !p.square);
    const lawn = new THREE.InstancedMesh(slab, grass, lawns.length);
    lawns.forEach((p, i) => lawn.setMatrixAt(i, matrix(p.x, 0.04, p.z)));
    lawn.receiveShadow = true;
    lawn.computeBoundingSphere();
    g.add(lawn);
    this.bandstands = pavilions(g, this, this.parks.filter((p) => p.stand));
    this.hedges = plantHedges(g, this, lawns);
    const strips = []; // the middle of every road, except under the metro and on the bridges
    for (let k = 1; k < N; k++) for (let j = 0; j < N; j++) {
      const line = -HALF + k * PITCH, mid = -HALF + PITCH / 2 + j * PITCH;
      if (line !== 0) strips.push({ x: line, z: mid, turned: true });
      if (!isRiver(mid)) strips.push({ x: mid, z: line });
    }
    this.strips = plantRoads(g, this, strips);
    const crossroads = []; // clear of the metro and of the bridge ends
    for (let k = 1; k < N; k++) for (let j = 1; j < N; j++) {
      const x = -HALF + k * PITCH, z = -HALF + j * PITCH;
      if (x !== 0) crossroads.push({ x, z });
    }
    this.posts = plantPosts(g, this, crossroads);
    this.plaza = this.parks.find((p) => p.plaza);
    // flat inlay, so feet are never buried in it
    const ring = new THREE.Mesh(new THREE.RingGeometry(15.75, 16.25, 96), new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 1.1) }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(this.plaza.x, 0.07, this.plaza.z); g.add(ring);
    // and shade trees along the pavements, between the lamps, the benches and the parked cars
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const cx = -HALF + PITCH / 2 + i * PITCH, cz = -HALF + PITCH / 2 + j * PITCH, district = districtAt(cx, cz);
      if (district === 'river') continue;
      const shade = Math.hypot(cx, cz + 200) < 330 ? 0.85 : { old: 0.7, midtown: 0.6, park: 0.6, downtown: 0.6, harbour: 0.2 }[district];
      for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (const t of [-17.5, -2.5]) {
        if (rng() >= shade) continue;
        const along = t + rng() * 1.5, out = BLOCK / 2 - 0.95;
        treesPos.push([cx + nx * out - nz * along, cz + nz * out + nx * along, 0.68 + rng() * 0.26]);
      }
    }
    this.trees = plantTrees(g, treesPos);
    this.treeSpots = treesPos;

    buildDressing(g, { containers, helipads });
    for (const h of helipads) this.addPart(h.x - h.r * 0.93, h.x + h.r * 0.93, h.z - h.r * 0.93, h.z + h.r * 0.93, h.y, h.y + 0.3);
    buildBridges(g, this, { minX: RIVER_MIN, maxX: RIVER_MAX, lines, road: ROAD, rise: riverRise });
    this.bridgeLines = lines;
    buildStadium(g, this, 330, -HALF - 210); // clear of the metro
    buildHarbour(g, this, { shore: SHORE, half: HALF });
    // everything that stands still so far, but for what follows the player about and what is tiled
    const others = new Set([...this.trees.groups, ...[...this.architecture, this.bandstands, this.hedges, this.strips, this.posts].map((t) => t.group)]);
    for (const o of [...this.land, this.water, this.river, this.seaWall, this.waves?.mesh]) others.add(o);
    this.distant = new Distant(g.children.filter((o) => !others.has(o)));
    this.boats = new Boats(g, { shore: SHORE, riverX: RIVER_X, half: HALF });

    progress(0.6, 'WIRING STREETLIGHTS');
    this.lights = new StreetLights(this.scene);
    await tick();

    // Streetlights
    const poles = [];
    for (let k = 0; k <= N; k++) {
      const line = this.roadLine(k);
      for (let a = -HALF + 20; a < HALF; a += 34) {
        const side = Math.abs(Math.floor(a / 34)) % 2 === 0 ? 1 : -1;
        poles.push([a, line + side * (ROAD / 2 - 1.5)]);
        if (!isRiver(line + side * (ROAD / 2 - 1.5))) poles.push([line + side * (ROAD / 2 - 1.5), a + 17]);
      }
    }
    const poleGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.08, 0.14, 7, 6).translate(0, 3.5, 0),
      new THREE.CylinderGeometry(0.22, 0.24, 0.5, 6).translate(0, 0.25, 0),
      new THREE.CylinderGeometry(0.24, 0.12, 0.3, 6).translate(0, 7, 0),
    ]);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffc985, 2.4) });
    const poleMesh = new Tiled(g, poles.map(([x, z]) => ({ x, z, matrix: matrix(x, deckAt(x, z), z) })),
      [{ geometry: poleGeo, material: poleMat, to: 260 }]);
    const lampMesh = new Tiled(g, poles.map(([x, z]) => ({ x, z, matrix: matrix(x, deckAt(x, z) + 7.1, z) })), [
      { geometry: new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.7, 1), material: this.lampMat, to: 260 },
      { geometry: new THREE.OctahedronGeometry(0.42), material: this.lampMat, from: 260, to: 1400 },
    ]);
    this.lampTiles = [poleMesh, lampMesh];
    this.poles = poles;
    this.plainLamps = [poleMesh.group, lampMesh.group]; // swapped for scanned lanterns on medium/high quality

    // Pier lamps
    const pierLamps = [];
    for (let x = SHORE + 20; x < SHORE + pierLen; x += 30) {
      for (const s of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), this.lampMat);
        l.position.set(x, 6, s * 12); g.add(l); pierLamps.push([x, 6, s * 12]);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4), poleMat); p.position.set(x, 4, s * 12); g.add(p);
      }
    }

    this.lights.set('pier', pierLamps);
    this.lights.set('bridges', this.bridgeLamps);

    progress(0.75, 'STARTING TRAFFIC');
    await tick();
    this.buildTraffic();
    buildPlazas(this);

    progress(0.9, 'CALIBRATING SENSORS');
    await tick();
    this.outskirts = new Outskirts(this, {
      group: g, pitch: PITCH, block: BLOCK, half: HALF, groundMat: this.groundMat, buildingMat: this.winMat,
      isRiver, kit: this.kit, riverMin: RIVER_MIN, riverMax: RIVER_MAX,
      // the designed city, and a stretch of open sea east of it
      skip: (x0, z0, size) => (x0 >= -HALF && x0 < HALF && z0 >= -HALF && z0 < HALF) || (x0 + size > HALF && x0 < SHORE + 900),
      reserved: (x, z) => Math.abs(x - 330) < 200 && Math.abs(z + HALF + 210) < 170, // the stadium
    });
    this.metro = new Metro(g, this);
    this.metro.update(0, this.plaza);
    this.bazaar = new Bazaar(this);
    this.outskirts.update(this.plaza, Infinity);
    this.updateTiles(this.plaza);
    this.buildMinimapImage();
  }

  // the tallest tower in town: blue glass, set back twice on its way up
  buildSpire(cx, cz) {
    const g = this.group;
    const H = 268;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // [shape, width, from, to]
    const tiers = [[box, 54, 0, 20], [box, 40, 20, 190], [box, 32, 190, 246], [box, 20, 246, H]];
    const m4 = new THREE.Matrix4(), stone = curtainWall(new THREE.Color(0x8fa6bd));
    for (const shape of [box]) {
      const own = tiers.filter((t) => t[0] === shape);
      const mesh = new THREE.InstancedMesh(shape, this.winMat, own.length);
      own.forEach(([, w, y0, y1], i) => {
        mesh.setMatrixAt(i, m4.makeScale(w, y1 - y0, w).setPosition(cx, y0, cz));
        mesh.setColorAt(i, stone);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    for (const [, w, y0, y1] of tiers) this.addBox(cx - w / 2, cx + w / 2, cz - w / 2, cz + w / 2, y0, y1);
    this.spots.front({ x: cx, z: cz, w: 54, d: 54, yaw: 0 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.9, roughness: 0.3 });
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4.5, 26, 8), steel);
    cap.position.set(cx, H + 13, cz); cap.castShadow = true; g.add(cap);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.7, 30, 6), steel);
    mast.position.set(cx, H + 38, cz); g.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: glowColor(0xff3a2a, 2) }));
    beacon.position.set(cx, H + 54, cz); g.add(beacon);
    pointed(this, cx, cz, 4.4, H, 26); // as wide as it is drawn, all the way up
    this.addPart(cx - 0.6, cx + 0.6, cz - 0.6, cz + 0.6, H + 25, H + 54);
    this.spire = { x: cx, z: cz, h: H + 50 };
    this.roofs.push({ x: cx, y: 20, z: cz + 23, w: 6, d: 4 });
  }

  buildTraffic() {
    this.traffic = new Traffic(this.group, { deck: deckAt, N, PITCH, ROAD, HALF });
    const middle = this.spire, stalls = new Map(); // the fruit carts of each block
    const life = new StreetLife(this.group, {
      PITCH, ROAD, HALF, solids: this.solids, spots: this.spots, kind: (x, z) => this.blockKind(x, z),
      dry: (x, z) => !isRiver(x) || deckAt(x, z) > 0,
      stalls: (x, z) => stalls.get(`${x},${z}`) || [],
    });
    this.people = new Crowd(this.group, {
      life, awnings: this.awnings, deck: deckAt, signal: (c, clock) => Math.min(this.traffic.signal(c, clock % 26), this.traffic.obstacle(c)),
      N, PITCH, ROAD, HALF, parks: this.parks, trees: this.treeSpots,
      skip: (x, z) => isRiver(x) || (middle && Math.hypot(x - middle.x, z - middle.z) < 1),
      blocked: (x, z) => this.pointInside({ x, y: 0.9, z }) || this.waterAt(x, z, 0),
    });
    const spire = this.spire;
    this.street = new StreetProps(this.group, { N, PITCH, BLOCK, HALF },
      (x, z) => isRiver(x) || (spire && Math.hypot(x - spire.x, z - spire.z) < 1),
      (...box) => this.addBox(...box), {
        material: this.lampMat,
        replaces: this.plainLamps,
      });
    // cars at the kerb, solid to walk into
    // in the market streets the kerb belongs to the fruit carts
    const { cars, carts } = shareKerbs(this.street.items.car, PITCH, HALF, (x, z, nx, nz) => {
      const kind = districtAt(x, z), dice = Math.abs((x / 4) * 7 + (z / 4) * 13 + nx * 31 + nz * 17) % 11;
      if (x === 52 && z === -260 && nx + nz === 1) return true; // two sides of the metro park
      if (this.blockKind(x, z) !== 'town' || kind === 'harbour' || kind === 'downtown') return false;
      if (x === 52 && z === -156 && nx + nz * 2 !== 2) return true; // facing the metro park
      return dice < (Math.hypot(x, z + 200) < 330 ? 3 : 1);
    }, (x, z) => !this.pointInside({ x, y: 0.6, z }));
    this.hawkers = new Hawkers(this.group, carts);
    // the plain street lights of low quality keep out of the carts' way
    const m4 = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const { tiles } of this.lampTiles) for (const { meshes } of tiles) for (const { mesh } of meshes) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m4);
      const x = m4.elements[12], z = m4.elements[14];
      if (carts.some((c) => Math.abs(c.x - x) < 1.8 && Math.abs(c.z - z) < 1.8)) mesh.setMatrixAt(i, none);
    }
    const plain = this.poles.filter(([x, z]) => !carts.some((c) => Math.abs(c.x - x) < 1.8 && Math.abs(c.z - z) < 1.8)).map(([x, z]) => [x, deckAt(x, z) + 7, z]);
    this.street.onLamps = (heads) => this.lights.set('streets', heads || plain);
    this.street.onLamps(null);
    for (const c of carts) {
      const long = c.hx, wide = c.hz, block = `${c.cx},${c.cz}`;
      if (!stalls.has(block)) stalls.set(block, []);
      stalls.get(block).push(c);
      this.addBox(c.x - long, c.x + long, c.z - wide, c.z + wide, 0, 1.1, false);
      if (c.roof) this.addPart(c.x - 1.2, c.x + 1.2, c.z - 1.2, c.z + 1.2, 2.05, c.roof === 1 ? 2.6 : 2.35); // its umbrella or awning
    }
    this.parked = parkedCars(this.group, cars);
    for (const c of this.parked.cars) c.box = this.kerbBox(c);
    this.solidify(this.bridgeLines);
  }

  kerbBox(c, keep = true) {
    const alongX = Math.abs(Math.sin(c.yaw)) > 0.5;
    const hx = (alongX ? c.hl : c.hw) + 0.05, hz = (alongX ? c.hw : c.hl) + 0.05;
    return this.addBox(c.x - hx, c.x + hx, c.z - hz, c.z + hz, 0, c.h, keep);
  }

  /** Takes a vehicle off the street (`gone`) or puts it back: 'traffic', 'parked' in town, or 'outer' beyond it. */
  clearCar(kind, car, gone) {
    if (kind === 'traffic') { car.hidden = gone; return; } // it keeps its place in the queue, unseen
    if (!!car.gone === gone) return;
    car.gone = gone;
    if (kind === 'parked') {
      if (gone) this.removeBox(car.box); else car.box = this.kerbBox(car, false);
      this.parked.refresh();
    } else this.outskirts.drawn.x = 1e9; // so that its kerbs are filled again
  }

  /** What stands on the block centred at x, z, for the people who follow the player. */
  blockKind(x, z) {
    if (Math.abs(x) < HALF && Math.abs(z) < HALF) {
      if (isRiver(x) || (this.spire && Math.hypot(x - this.spire.x, z - this.spire.z) < 1)) return null;
      return this.parks.some((p) => Math.abs(p.x - x) < 1 && Math.abs(p.z - z) < 1) ? 'park' : 'town';
    }
    return this.outskirts ? this.outskirts.kindAt(x, z) : undefined;
  }

  /** Keeps the land, sea, river and sea wall under the player however far they fly. */
  follow(focus) {
    const span = 14000;
    const west = Math.min(-HALF - 5000, focus.x - 6000), east = Math.max(SHORE + 5000, focus.x + 6000);
    const strip = (mesh, x0, x1) => { mesh.position.x = (x0 + x1) / 2; mesh.position.z = focus.z; mesh.scale.set(x1 - x0, 1, span); };
    strip(this.land[0], west, RIVER_MIN);
    strip(this.land[1], RIVER_MAX, SHORE);
    strip(this.water, SHORE, east);
    strip(this.river, RIVER_MIN, RIVER_MAX);
    if (this.seaWall) this.seaWall.position.z = focus.z;
  }

  /**
   * Leaves out what stands behind nearer buildings. `half`: how far round the player shadows are drawn; what
   * may throw one there stays. `open`: hide nothing (on Ultra, where the water shows it too).
   */
  conceal(eye, focus, sunDir, half, open = false) {
    const line = this.skyline ??= new Skyline(this);
    const last = this.eyeWas ??= eye.clone(), step = Math.max(last.distanceTo(eye), (this.pace ?? 0) * 0.94);
    last.copy(eye);
    this.pace = Math.min(step, 8);
    // from high up nothing hides anything, and in fast flight the answers would be old before they were used
    if (open || eye.y > 60 || (step > 1.2 && step < 8)) {
      if (!this.concealed) return;
      this.concealed = false; line.eye.x = 1e9;
      for (const t of this.screened()) t.conceal(() => false);
      return;
    }
    const list = this.screened(), hides = (box, casts) => line.hides(box) && !(casts && shades(box, focus, sunDir, half));
    // A round takes PARTS frames, a part each, so that no frame has to do it all. What is judged in one
    // round stands until its turn in the next, and the answers have to hold for all of that way.
    if (step >= 8 || line.eye.x === 1e9) { // a leap: all of it at once
      line.update(eye, 3);
      this.part = PARTS; this.pace = 0;
      for (const t of list) t.conceal(hides);
    } else if (this.part < PARTS) {
      this.part++;
      for (let k = this.part - 1; k < list.length; k += PARTS) list[k].conceal(hides);
    } else if (line.eye.distanceTo(eye) >= 1.5) {
      line.update(eye, 2.5 + step * (PARTS + 2) * 1.3);
      this.part = 0;
    }
    this.concealed = true;
  }

  screened() { return this.screens ??= [this.trees, ...this.lampTiles, ...this.architecture, this.bandstands, this.hedges, this.strips, this.posts, ...this.people.tiles, ...this.bazaar.tiles, this.outskirts]; }

  updateTiles(focus) {
    this.trees.update(focus);
    for (const t of this.lampTiles) t.update(focus);
    for (const t of this.architecture) t.update(focus);
    this.bandstands.update(focus);
    this.hedges.update(focus);
    this.strips.update(focus);
    this.posts.update(focus);
    for (const t of this.bazaar.tiles) t.update(focus);
  }

  updateTraffic(dt, focus) {
    this.traffic.update(dt, focus);
    this.people.update(dt, focus, this.traffic.clock);
    this.street.update(focus);
    this.parked.update(focus);
    this.hawkers.update(focus);
  }

  buildMinimapImage() {
    const S = 1024;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const W = SHORE + 420 + HALF + 60;
    this.mapScale = S / W;           // px per unit
    this.mapOrigin = -HALF - 60;     // world x/z at pixel 0
    const tx = (v) => (v - this.mapOrigin) * this.mapScale;
    g.fillStyle = '#0a1420'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#0b2a40'; g.fillRect(tx(SHORE), 0, S, S);
    g.fillStyle = '#141e2a'; g.fillRect(tx(-HALF), tx(-HALF), N * PITCH * this.mapScale, N * PITCH * this.mapScale);
    g.fillStyle = '#0b2a40';
    g.fillRect(tx(RIVER_MIN), 0, BLOCK * this.mapScale, S);
    g.fillStyle = '#3a3128';
    for (let k = 0; k <= N; k++) g.fillRect(tx(RIVER_MIN), tx(this.roadLine(k) - ROAD / 2), BLOCK * this.mapScale, ROAD * this.mapScale);
    g.fillStyle = '#1c4a2a';
    for (const p of this.parks) g.fillRect(tx(p.x - BLOCK / 2), tx(p.z - BLOCK / 2), BLOCK * this.mapScale, BLOCK * this.mapScale);
    for (const b of this.boxes) {
      if (b.maxY < 5) continue;
      const l = Math.min(1, b.maxY / 260);
      g.fillStyle = `rgba(${90 + l * 120},${130 + l * 110},${160 + l * 90},0.85)`;
      g.fillRect(tx(b.minX), tx(b.minZ), Math.max(1, (b.maxX - b.minX) * this.mapScale), Math.max(1, (b.maxZ - b.minZ) * this.mapScale));
    }
    g.fillStyle = '#5a4636'; g.fillRect(tx(SHORE), tx(-14), 340 * this.mapScale, 28 * this.mapScale);
    g.fillStyle = '#c9d4e2'; g.fillRect(tx(-4), 0, 8 * this.mapScale, S); // the metro
    this.mapImage = c;
  }

  /** The Low graphics setting: the same city with less of it drawn far off, and fewer people. */
  setLean(on, focus) {
    if (LEAN.on === on) return;
    setLean(on);
    for (const t of [this.trees, ...this.lampTiles, ...this.architecture, this.bandstands, this.hedges, this.strips, this.posts, ...this.people.tiles, ...this.bazaar.tiles]) t.refresh();
    this.distant.refresh();
    this.outskirts.drawn.x = this.hawkers.last.x = this.metro.at = 1e9;
    this.parked.refresh();
    this.people.resettle();
    if (focus) this.update(0, this.t, focus); // so that it shows even while paused
  }

  /** Draws this much of what is far off (1: all of it), gliding there over a second or two. */
  ease(far) { this.far = far; }

  glide(dt) {
    const to = this.far ?? 1;
    if (EASE.far === to) return;
    this.glided = (this.glided ?? 0) + dt;
    if (this.glided < 0.12) return; // in small steps, each of which refills what stands still
    const go = this.glided * 0.2;
    this.glided = 0;
    EASE.far = Math.abs(to - EASE.far) <= go ? to : EASE.far + Math.sign(to - EASE.far) * go;
    this.parked.refresh();
    this.outskirts.drawn.x = this.hawkers.last.x = this.metro.at = 1e9;
  }

  setNight(n) { this.uniforms.uNight.value = n; }

  update(dt, t, focus) {
    this.t = t;
    this.glide(dt);
    this.updateTraffic(dt, focus);
    this.updateTiles(focus);
    this.boats.update(dt, focus);
    this.bazaar.update(dt, t, focus);
    this.distant.update(focus);
    this.follow(focus);
    this.updateParts(focus);
    this.outskirts.update(focus);
    this.metro.update(dt, focus);
    const blink = Math.sin(t * 3) > 0.3 ? 3 : 0.2;
    this.beaconMat.color.setRGB(blink, 0.1 * blink, 0.1 * blink);
    if (this.wheel) this.wheel.rotation.x += dt * 0.08;
    if (this.wheelGlow) this.wheelGlow.material.color.setHSL((t * 0.05) % 1, 0.8, 0.5).multiplyScalar(2.6);
  }
}

/** Yield to the browser; falls back to a timer when the tab is in the background (rAF paused). */
export function tick() {
  return new Promise((r) => {
    let done = false;
    const go = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(go);
    setTimeout(go, 60);
  });
}

const TOWER_I = 12, TOWER_J = 10; // the block of the temple tower
const NEAR = 30; // metres from a tile within which its finer shapes are drawn
const EMPTY = [], PARTS = 3;
const _v = new THREE.Vector3();
