import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/util.js';
import { Tiled } from '../tiles.js';

// What all the parts of the busy street share: tinted shapes, one plain material, and a plan of the
// town's pavements, walls and roofs that says where there is room left.

const PITCH = 104, HALF = 1456, EDGE = 40; // EDGE: from the middle of a block to its kerb
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const UP = new THREE.Vector3(0, 1, 0);

/** A shape in one colour (or `lower` at its foot to `hex` at its top), without uvs: join() them, then draw with plain(). */
export function tinted(geometry, hex, lower = hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, c = new Float32Array(p.count * 3);
  g.deleteAttribute('uv');
  g.computeBoundingBox();
  const a = new THREE.Color(lower), b = new THREE.Color(hex), t = new THREE.Color(), { min, max } = g.boundingBox;
  for (let i = 0; i < p.count; i++) t.lerpColors(a, b, (p.getY(i) - min.y) / (max.y - min.y || 1)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/** Tinted box w x h x d with its foot at y, turned by yaw. */
export const box = (w, h, d, x, y, z, hex, yaw = 0, lower) => tinted(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).rotateY(yaw).translate(x, y, z), hex, lower);
/** Tinted upright cylinder with its foot at y. */
export const tube = (r0, r1, h, x, y, z, hex, sides = 8) => tinted(new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z), hex);
/** Tinted straight rod from a to b. */
export function rod(a, b, r, hex, sides = 5) {
  const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), long = way.length();
  return tinted(new THREE.CylinderGeometry(r, r, long, sides, 1, true).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize())).translate(...a), hex);
}
export const join = (list) => mergeGeometries(list);

let shared;
/** The material of everything tinted. Instance colours multiply it. */
export const plain = () => (shared ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** Where one instance stands: feet at (x, y, z), its front (+z) turned by yaw. */
export const placed = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s.set(sx, sy, sz));

/** The plan of the town. One is made, and every part is given it in turn. */
export class Plan {
  constructor(city) {
    this.city = city;
    this.cells = new Map();
    this.tiles = [];   // drawn and hidden by city.js with its own scenery
    this.movers = [];  // functions (dt, focus, t), called every frame
    const { street, people } = city, keep = (list, r) => { for (const it of list) this.take(it.x ?? it[0], it.z ?? it[1], r); };
    keep(city.treeSpots, 0.6); keep(city.poles, 0.35);
    for (const [kind, r] of Object.entries({ lamp: 0.4, hydrant: 0.3, trash: 0.5, bench: 1.1, planter: 0.9, barrier: 1, utility: 0.6 })) keep(street.items[kind], r);
    keep(city.parked.cars, 2.4); keep(city.hawkers.carts, 1.6);
    for (const list of Object.values(people.furniture)) keep(list, 0.8);
  }

  rng(seed) { return mulberry32(seed); }

  /** Every side of every built-up block: at(t, o) is t metres along it and o out from its kerb (minus: on the pavement). */
  get sides() {
    if (this._sides) return this._sides;
    const out = this._sides = [];
    for (let cx = -HALF + PITCH / 2; cx < HALF; cx += PITCH) for (let cz = -HALF + PITCH / 2; cz < HALF; cz += PITCH) {
      const kind = this.city.blockKind(cx, cz);
      if (!kind) continue;
      for (const [nx, nz] of SIDES) out.push({
        cx, cz, nx, nz, kind, face: Math.atan2(nx, nz), // kind: 'town' or 'park'; face: the yaw that looks out at the road
        market: kind === 'town' && Math.hypot(cx, cz + 200) < 330, // the busiest streets, round where a flight starts
        old: cx < -580, harbour: cx > 720,
        metro: (cx === -52 && nx === 1) || (cx === 52 && nx === -1), // the road under the metro line
        at: (t, o) => ({ x: cx + nx * (EDGE + o) - nz * t, z: cz + nz * (EDGE + o) + nx * t }),
      });
    }
    return out;
  }

  /** Every wall along a pavement: (x, z) is the middle of its foot, (nx, nz) looks at the street, w wide, h high. A shop may fill it up to 4.4 m. */
  get walls() {
    if (this._walls) return this._walls;
    const out = this._walls = [], seen = new Set(), city = this.city;
    for (const list of city.spots.cells.values()) for (const f of list) {
      if (f.kind !== 'shop' || seen.has(f) || Math.abs(f.x) > HALF || Math.abs(f.z) > HALF) continue;
      seen.add(f);
      const quarter = Math.abs(Math.sin(f.yaw || 0)) > 0.5, W = quarter ? f.d : f.w, D = quarter ? f.w : f.d;
      for (const [nx, nz] of SIDES) {
        const half = nx ? W / 2 : D / 2, x = f.x + nx * half, z = f.z + nz * half, across = nx ? x : z;
        const road = Math.abs(across - (Math.round((across + HALF) / PITCH) * PITCH - HALF));
        if (road > 18.5 || Math.sign(across - (Math.round((across + HALF) / PITCH) * PITCH - HALF)) === Math.sign(nx || nz)) continue;
        out.push({ x, z, nx, nz, w: nx ? D : W, h: city.heightAt(x - nx * 0.6, z - nz * 0.6), face: Math.atan2(nx, nz), road, market: Math.hypot(x, z + 200) < 370 });
      }
    }
    return out;
  }

  /** Flat roofs: { x, y, z, w, d }, y being where feet stand. Things already up there are known to free(). */
  get roofs() {
    return this._roofs ??= this.city.boxes.filter((b) => !b.slope && !b.shape && b.minY < 1 && b.maxY > 7 && b.maxX - b.minX > 8 && b.maxZ - b.minZ > 8)
      .map((b) => ({ x: (b.minX + b.maxX) / 2, y: b.maxY, z: (b.minZ + b.maxZ) / 2, w: b.maxX - b.minX, d: b.maxZ - b.minZ }));
  }

  /** Whether nothing solid stands within r of (x, z) at height y, and nobody has taken that ground. */
  free(x, z, r, y = 0) {
    if (y < 1) for (let i = Math.floor((x - 3 - r) / 8); i <= Math.floor((x + 3 + r) / 8); i++) for (let j = Math.floor((z - 3 - r) / 8); j <= Math.floor((z + 3 + r) / 8); j++) {
      for (const c of this.cells.get(`${i},${j}`) || []) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    }
    for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.city.pointInside({ x: x + a, y: y + 0.6, z: z + b })) return false;
    return y >= 1 || !this.city.waterAt(x, z, 0);
  }

  /** Marks ground as used, so that later parts keep off it. */
  take(x, z, r) {
    const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    if (!this.cells.has(k)) this.cells.set(k, []);
    this.cells.get(k).push({ x, z, r });
  }

  /** free() and take() in one: true if the place is yours. */
  claim(x, z, r) { return this.free(x, z, r) && (this.take(x, z, r), true); }

  /** Makes something on the ground solid to walk and fly into: a post, or a box half as wide and long as hw, hl. */
  post(x, z, r, high, low = 0) { this.city.solids.post(x, z, r, high, low); }
  block(x, z, yaw, hw, hl, high, low = 0) { this.city.solids.block(x, z, yaw, hw, hl, high, low); }

  /** Scenery that stands still. items: [{ x, z, matrix, color? }]; levels: see tiles.js. On Low every distance is 0.55 of what is given. */
  scatter(items, levels, size = 104) {
    if (!items.length) return null;
    const t = new Tiled(this.city.group, items, levels, size);
    this.tiles.push(t);
    return t;
  }

  /** Something that moves. The function gets (dt, focus, t) every frame, and adds its own meshes to this.city.group. */
  moves(fn) { this.movers.push(fn); }
}
