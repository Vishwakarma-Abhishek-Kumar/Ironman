// The solid ground of the hills in the outskirts, and the houses and little towers on them. Every hill is one shape,
// stretched, turned and tinted, so its surface is looked up in the very triangles that are drawn:
// boots stand on what is seen.

export const SIDES = 40;     // corners round each ring of the hill
const TURN = Math.PI * 2 / SIDES;
const BASE = -1;             // the foot of every hill is sunk this far below the street
const STEEP = 1.15;          // metres up per metre along: more than this (about 49 degrees) is a cliff
const WALKABLE = 1 / Math.hypot(1, STEEP); // the same, as the upward part of the face's normal
const SLIDE = 5;             // metres a second down a face too steep to stand on
const TRIS = [[0, 1, 2], [0, 2, 3]]; // a face [low, high, high next, low next] as the mesh splits it

const _q = [new Float64Array(3), new Float64Array(3), new Float64Array(3), new Float64Array(3)];
const _near = new Float64Array(3);
const _hit = { d: 0, x: 0, y: 0, z: 0 };

/** The point of triangle abc closest to (x, y, z), into _near. */
function closest(a, b, c, x, y, z) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const along = (v, w) => { _near[0] = a[0] + abx * v + acx * w; _near[1] = a[1] + aby * v + acy * w; _near[2] = a[2] + abz * v + acz * w; };
  const d1 = abx * (x - a[0]) + aby * (y - a[1]) + abz * (z - a[2]), d2 = acx * (x - a[0]) + acy * (y - a[1]) + acz * (z - a[2]);
  if (d1 <= 0 && d2 <= 0) return along(0, 0);
  const d3 = abx * (x - b[0]) + aby * (y - b[1]) + abz * (z - b[2]), d4 = acx * (x - b[0]) + acy * (y - b[1]) + acz * (z - b[2]);
  if (d3 >= 0 && d4 <= d3) return along(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(d1 / (d1 - d3), 0);
  const d5 = abx * (x - c[0]) + aby * (y - c[1]) + abz * (z - c[2]), d6 = acx * (x - c[0]) + acy * (y - c[1]) + acz * (z - c[2]);
  if (d6 >= 0 && d5 <= d6) return along(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return along(1 - w, w); }
  const all = va + vb + vc;
  return all > 0 ? along(vb / all, vc / all) : along(0, 0);
}

/** corners[ring][side] = [x, y, z] of the unit hill, ring 0 its foot and the last its summit. */
export class HillShape {
  constructor(corners) {
    this.corners = corners;
    this.faces = corners.length - 1; // from foot to summit
    // how far in and out each face reaches, so that most are passed over at once
    this.lo = new Float64Array(this.faces * SIDES);
    this.hi = new Float64Array(this.faces * SIDES);
    for (let b = 0; b < this.faces; b++) for (let s = 0; s < SIDES; s++) {
      const out = [corners[b][s], corners[b + 1][s], corners[b + 1][(s + 1) % SIDES], corners[b][(s + 1) % SIDES]].map((p) => Math.hypot(p[0], p[2]));
      this.lo[b * SIDES + s] = Math.min(...out) * Math.cos(TURN / 2);
      this.hi[b * SIDES + s] = Math.max(...out);
    }
    this.reach = Math.max(...this.hi);
    this.peak = Math.max(...corners.flat().map((p) => p[1]));
  }

  corner(b, s, k) { return this.corners[k === 0 || k === 3 ? b : b + 1][k < 2 ? s : (s + 1) % SIDES]; }

  /** Height of the unit hill at (u, w), or -1 beyond its foot. */
  height(u, w) {
    const rad = Math.hypot(u, w);
    if (rad > this.reach) return -1;
    let a = Math.atan2(w, u);
    if (a < 0) a += Math.PI * 2;
    const s = Math.min(SIDES - 1, Math.floor(a / TURN));
    let top = -1;
    for (let b = 0; b < this.faces; b++) {
      if (rad < this.lo[b * SIDES + s] || rad > this.hi[b * SIDES + s]) continue;
      for (const [i, j, k] of TRIS) {
        const p = this.corner(b, s, i), q = this.corner(b, s, j), r = this.corner(b, s, k);
        const area = (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]);
        if (Math.abs(area) < 1e-12) continue;
        const f = ((u - p[0]) * (r[2] - p[2]) - (w - p[2]) * (r[0] - p[0])) / area;
        const g = ((q[0] - p[0]) * (w - p[2]) - (q[2] - p[2]) * (u - p[0])) / area;
        if (f < -1e-6 || g < -1e-6 || f + g > 1 + 1e-6) continue;
        top = Math.max(top, p[1] + (q[1] - p[1]) * f + (r[1] - p[1]) * g);
      }
    }
    return top;
  }
}

/** One hill standing in the world: `r` and `depth` are its half widths, turned by `yaw`. */
export class Hill {
  constructor(shape, { x, z, r, depth, h, yaw }) {
    Object.assign(this, { shape, x, z, r, depth, h, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.maxY = BASE + h * shape.peak;
    this.halfX = Math.hypot(r * this.c, depth * this.s) * shape.reach;
    this.halfZ = Math.hypot(r * this.s, depth * this.c) * shape.reach;
  }

  /** Height of the hill at (x, z): 0, the street's, where it does not reach. */
  top(x, z) {
    const dx = x - this.x, dz = z - this.z;
    const y = this.shape.height((dx * this.c - dz * this.s) / this.r, (dx * this.s + dz * this.c) / this.depth);
    return Math.max(0, BASE + y * this.h);
  }

  /**
   * The face nearest to a point given in the hill's own axes, if closer than `limit`, into _hit.
   * With `cliffs`, only the faces too steep to stand on count.
   */
  nearest(lx, ly, lz, limit, cliffs) {
    const { shape, r, depth, h } = this, thin = Math.min(r, depth);
    const rad = Math.hypot(lx / r, lz / depth), gap = limit / thin;
    if (rad - gap > shape.reach) return false;
    let a = Math.atan2(lz / depth, lx / r);
    if (a < 0) a += Math.PI * 2;
    // as many slices of the hill as the limit can span; all of them near the summit
    const mid = Math.floor(a / TURN), wide = rad <= gap * 1.01 ? SIDES / 2 : Math.min(SIDES / 2, Math.ceil(Math.asin(gap / rad) / TURN));
    _hit.d = limit;
    let found = false;
    for (let n = -wide; n <= wide && n - -wide < SIDES; n++) {
      const s = ((mid + n) % SIDES + SIDES) % SIDES;
      for (let b = 0; b < shape.faces; b++) {
        if (rad + gap < shape.lo[b * SIDES + s] || rad - gap > shape.hi[b * SIDES + s]) continue;
        for (let k = 0; k < 4; k++) {
          const p = shape.corner(b, s, k), q = _q[k];
          q[0] = p[0] * r; q[1] = p[1] * h; q[2] = p[2] * depth;
        }
        if (Math.min(_q[0][1], _q[1][1], _q[2][1], _q[3][1]) > ly + _hit.d || Math.max(_q[0][1], _q[1][1], _q[2][1], _q[3][1]) < ly - _hit.d) continue;
        for (const [i, j, k] of TRIS) {
          if (cliffs && this.upright(_q[i], _q[j], _q[k]) >= WALKABLE) continue;
          closest(_q[i], _q[j], _q[k], lx, ly, lz);
          const d = Math.hypot(lx - _near[0], ly - _near[1], lz - _near[2]);
          if (d >= _hit.d) continue;
          _hit.d = d; _hit.x = _near[0]; _hit.y = _near[1]; _hit.z = _near[2];
          found = true;
        }
      }
    }
    return found;
  }

  /** The upward part of a face's normal: 1 is level ground, 0 a sheer wall. */
  upright(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, n = Math.hypot(x, y, z);
    return n > 1e-9 ? Math.abs(y) / n : 1;
  }

  /** Pushes a sphere out of the hill; `out` gets the first way it was pushed, as City.collideSphere has it. */
  collide(pos, r, out) {
    if (pos.y - r > this.maxY) return;
    for (let turn = 0; turn < 3; turn++) { // where a cliff meets a ledge there are two faces to clear
      const top = this.top(pos.x, pos.z), dx = pos.x - this.x, dz = pos.z - this.z;
      const lx = dx * this.c - dz * this.s, ly = pos.y - BASE, lz = dx * this.s + dz * this.c;
      const under = top - pos.y; // how far below the surface, or if negative above it
      let nx = 0, ny = 1, nz = 0, push = 0;
      if (under > 0) {
        // inside: out by the shortest way, which is never longer than straight up
        push = under + r;
        if (this.nearest(lx, ly, lz, under, false) && _hit.d > 1e-4) {
          nx = (_hit.x - lx) / _hit.d; ny = (_hit.y - ly) / _hit.d; nz = (_hit.z - lz) / _hit.d;
          push = _hit.d + r;
        }
      } else if (this.nearest(lx, ly, lz, r, true) && r - _hit.d > 1e-3 && _hit.d > 1e-4) {
        nx = (lx - _hit.x) / _hit.d; ny = (ly - _hit.y) / _hit.d; nz = (lz - _hit.z) / _hit.d;
        push = r - _hit.d;
      } else if (top > 0 && r + under > 1e-3) {
        // ledges and gentle slopes hold it up from right below, as a roof does, so that he can land there
        pos.y += r + under;
        if (!out.hit) {
          const g = slope((x, z) => this.top(x, z), pos.x, pos.z), n = Math.hypot(g.x, 1, g.z);
          out.hit = true; out.nx = -g.x / n; out.ny = 1 / n; out.nz = -g.z / n;
        }
        continue;
      } else return;
      const wx = nx * this.c + nz * this.s, wz = -nx * this.s + nz * this.c; // back to the world's axes
      pos.x += wx * push; pos.y += ny * push; pos.z += wz * push;
      if (!out.hit) { out.hit = true; out.nx = wx; out.ny = ny; out.nz = wz; }
    }
  }
}
const _slope = { x: 0, z: 0 };

const EAVES = 0.2;           // how far past the walls, in metres, a pitched roof still bears
// A flat roof: how high it lies in a house one unit high, then in metres its parapet's height and thickness
export const DECK = 0.8, PARAPET = 0.6, THICK = 0.3;
// What stands on a flat roof, in metres: `x` and `z` in from two of its walls to the middle, then half
// widths and heights of the head of the stairs, of the plinth a tank has without one, and of the tank
export const TOPS = { x: 1.6, z: 1.45, stair: [1.1, 1, 2.1], plinth: [0.65, 0.65, 0.5], tank: [0.56, 0.56, 1.25] };
const _real = new Float32Array(2), _bits = new Uint32Array(_real.buffer);

/** Two numbers 0..1 of the house at (x, z), which decide its roof. ROOF_GLSL works out the same ones. */
function roofDice(x, z) {
  _real[0] = x; _real[1] = z;
  let n = Math.imul(_bits[0] ^ Math.imul(_bits[1], 0x9e3779b1), 0x85ebca6b);
  n ^= n >>> 15;
  n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 13;
  return [(n & 0xffff) / 65536, (n >>> 16) / 65536];
}
const HIPPED = [0.08, 0.16], LEVEL = 0.16; // shares of roofs: a few pitched ones of clay tile, the rest flat
const BARE = 0.18, STAIRS = 0.55;          // and of flat ones: with nothing on it, with a tank, with stairs and a tank
/**
 * For a house's instanceMatrix: `hipped` and `level`, each 0 or 1, and `topped`, 0 for a bare roof, 1
 * for a tank and 2 for a tank on the head of the stairs. Whole numbers, so that every graphics card agrees.
 */
export const ROOF_GLSL = `
        uvec2 ground = floatBitsToUint(instanceMatrix[3].xz);
        uint dice = (ground.x ^ (ground.y * 0x9e3779b1u)) * 0x85ebca6bu;
        dice ^= dice >> 15; dice *= 0xc2b2ae35u; dice ^= dice >> 13;
        float roof = float(dice & 0xffffu) / 65536.0, crown = float(dice >> 16) / 65536.0;
        float hipped = roof >= ${HIPPED[0]} && roof < ${HIPPED[1]} ? 1.0 : 0.0, level = roof >= ${LEVEL} ? 1.0 : 0.0;
        float topped = level < 0.5 || crown < ${BARE} ? 0.0 : crown < ${STAIRS} ? 1.0 : 2.0;`;

/** A solid house of the outskirts: `wide`, `high` and `deep`, its foot at y, turned by `yaw`. */
export class House {
  constructor(x, y, z, wide, high, deep, yaw) {
    const [roof, crown] = roofDice(x, z);
    Object.assign(this, { x, y, z, wide, high, deep, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.level = roof >= LEVEL;
    this.hipped = roof >= HIPPED[0] && roof < HIPPED[1];
    this.hw = wide / 2 + (this.level ? 0 : EAVES); // a flat roof ends with its walls
    this.hd = deep / 2 + (this.level ? 0 : EAVES);
    this.blocks = [];
    if (this.level && crown >= BARE) {
      const on = crown < STAIRS ? TOPS.plinth : TOPS.stair, cx = wide / 2 - TOPS.x, cz = TOPS.z - deep / 2, deck = y + high * DECK;
      const block = ([w, d], top) => this.blocks.push({ x0: cx - w, x1: cx + w, z0: cz - d, z1: cz + d, top });
      block(on, deck + on[2]);
      block(TOPS.tank, deck + on[2] + TOPS.tank[2]);
    }
    this.maxY = Math.max(this.level ? y + high * DECK + PARAPET : y + high, ...this.blocks.map((b) => b.top));
    this.halfX = Math.abs(this.hw * this.c) + Math.abs(this.hd * this.s);
    this.halfZ = Math.abs(this.hw * this.s) + Math.abs(this.hd * this.c);
  }

  /** Height of the roof over a spot in the house's own axes. */
  roof(lx, lz) {
    if (this.level) { // flat, and up the sloping inside of the parapet
      const rim = Math.min(this.hw - Math.abs(lx), this.hd - Math.abs(lz));
      return this.y + this.high * DECK + PARAPET * Math.max(0, Math.min(1, 1 - rim / THICK));
    }
    const u = Math.abs(lx) / this.wide, w = Math.abs(lz) / this.deep;
    let h = 1 - 0.4 * w / 0.57;
    if (this.hipped) h = Math.min(h, 1 - 0.4 * (u - 0.2475) / 0.3025); // from the end of the ridge, as houseMaterial leans it
    return this.y + h * this.high;
  }

  /** Height of the roof, or of what stands on it, at (x, z), or 0 beside the house. */
  top(x, z) {
    const dx = x - this.x, dz = z - this.z, lx = dx * this.c - dz * this.s, lz = dx * this.s + dz * this.c;
    if (Math.abs(lx) > this.hw || Math.abs(lz) > this.hd) return 0;
    return stacked(this.blocks, lx, lz, this.roof(lx, lz));
  }

  /** Pushes a sphere out of the walls, the roof and what stands on it. */
  collide(pos, r, out) {
    if (pos.y - r > this.maxY || pos.y + r < this.y) return;
    const dx = pos.x - this.x, dz = pos.z - this.z;
    _own.x = dx * this.c - dz * this.s; _own.y = pos.y; _own.z = dx * this.s + dz * this.c;
    if (Math.abs(_own.x) > this.hw + r || Math.abs(_own.z) > this.hd + r) return;
    let hit = pushOut(_own, r, -this.hw, this.hw, this.y, (x, z) => this.roof(x, z), -this.hd, this.hd, _way);
    for (const b of this.blocks) hit = pushOut(_own, r, b.x0, b.x1, this.y, () => b.top, b.z0, b.z1, _way) || hit;
    if (hit) handBack(this, pos, out);
  }
}

/** The highest of upright blocks { x0, x1, z0, z1, top } over (lx, lz), if above `least`. */
function stacked(blocks, lx, lz, least) {
  for (const b of blocks) if (b.top > least && lx > b.x0 && lx < b.x1 && lz > b.z0 && lz < b.z1) least = b.top;
  return least;
}

/** Puts _own and _way, in the axes of something standing at x, z and turned, back into the world's. */
function handBack({ x, z, c, s }, pos, out) {
  pos.x = x + _own.x * c + _own.z * s;
  pos.y = _own.y;
  pos.z = z - _own.x * s + _own.z * c;
  out.hit = true;
  out.nx = _way.x * c + _way.z * s; out.ny = _way.y; out.nz = -_way.x * s + _way.z * c;
}

// The little stone tower on the top of a hill, in metres from the ground it stands on: each block is
// [middle x, middle z, half width, half depth, foot, top]. The steps are low enough to walk up, and
// outskirts.js draws these same blocks.
export const SHRINE = [
  [0, 0.6, 5.6, 6.4, -2.6, 0.35], [0, 0.6, 4.7, 5.5, 0.35, 0.9],               // two broad steps
  [0, -1.2, 2.7, 2.7, 0.9, 4.1], [0, 2.9, 1.9, 1.6, 0.9, 3.4],                 // the room and its porch
  [0, -1.2, 2.95, 2.95, 4.1, 4.5], [0, -1.2, 2.25, 2.25, 4.5, 5.7], [0, -1.2, 1.75, 1.75, 5.7, 6.8],
  [0, -1.2, 1.25, 1.25, 6.8, 7.8], [0, -1.2, 0.75, 0.75, 7.8, 8.7],            // the tower, step by step
];

/** That tower as a solid: its ground at y, `k` times its size, turned by `yaw`. */
export class Shrine {
  constructor(x, y, z, k, yaw) {
    Object.assign(this, { x, y: y + SHRINE[0][4] * k, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.blocks = SHRINE.map(([cx, cz, w, d, y0, y1]) => ({ x0: (cx - w) * k, x1: (cx + w) * k, z0: (cz - d) * k, z1: (cz + d) * k, y0: y + y0 * k, top: y + y1 * k }));
    this.maxY = Math.max(...this.blocks.map((b) => b.top));
    this.reach = Math.max(...this.blocks.map((b) => Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.z0, b.z1))));
    this.halfX = this.halfZ = this.reach;
  }

  /** Height of the highest block at (x, z), or 0 beside it. */
  top(x, z) {
    const dx = x - this.x, dz = z - this.z;
    return stacked(this.blocks, dx * this.c - dz * this.s, dx * this.s + dz * this.c, 0);
  }

  collide(pos, r, out) {
    const dx = pos.x - this.x, dz = pos.z - this.z;
    if (pos.y - r > this.maxY || pos.y + r < this.y || Math.hypot(dx, dz) > this.reach + r) return;
    _own.x = dx * this.c - dz * this.s; _own.y = pos.y; _own.z = dx * this.s + dz * this.c;
    let hit = false;
    for (const b of this.blocks) hit = pushOut(_own, r, b.x0, b.x1, b.y0, () => b.top, b.z0, b.z1, _way) || hit;
    if (hit) handBack(this, pos, out);
  }
}
const _own = { x: 0, y: 0, z: 0 }, _way = { x: 0, y: 0, z: 0 };

/** Pushes a sphere out of an upright block whose top is `top(x, z)`. `way` gets the direction. */
export function pushOut(pos, r, x0, x1, y0, top, z0, z1, way) {
  const qx = Math.max(x0, Math.min(pos.x, x1)), qz = Math.max(z0, Math.min(pos.z, z1));
  const lid = top(qx, qz), qy = Math.max(y0, Math.min(pos.y, lid));
  let dx = pos.x - qx, dy = pos.y - qy, dz = pos.z - qz, push;
  const d = Math.hypot(dx, dy, dz);
  if (d >= r) return false;
  if (d < 1e-4) {
    // centre inside: out by the shortest of the six ways
    const pen = [pos.x - x0, x1 - pos.x, pos.y - y0, lid - pos.y, pos.z - z0, z1 - pos.z];
    let m = 0;
    for (let k = 1; k < 6; k++) if (pen[k] < pen[m]) m = k;
    dx = m === 0 ? -1 : m === 1 ? 1 : 0; dy = m === 2 ? -1 : m === 3 ? 1 : 0; dz = m === 4 ? -1 : m === 5 ? 1 : 0;
    push = pen[m] + r;
  } else {
    dx /= d; dy /= d; dz /= d;
    push = r - d;
  }
  pos.x += dx * push; pos.y += dy * push; pos.z += dz * push;
  way.x = dx; way.y = dy; way.z = dz;
  return true;
}

/** One of the great bushes of the hills, every leaf of it: `matrix` places the triangles of `geometry`, and the body is those. */
export class Bush {
  constructor(geometry, matrix) {
    const e = matrix.elements, reach = (i) => 1.14 * Math.hypot(e[i], e[i + 8]) + 0.4 * Math.abs(e[i + 4]);
    this.geometry = geometry; this.matrix = matrix;
    this.x = e[12]; this.z = e[14];
    this.halfX = reach(0) + 0.5; this.halfZ = reach(2) + 0.5;
    this.y = e[13] - reach(1) - 0.5; this.maxY = e[13] + e[5] + reach(1);
  }

  /** The corners of its triangles seen from above, worked out when somebody first comes near. */
  get faces() {
    if (this.list) return this.list;
    const p = this.geometry.attributes.position.array, i = this.geometry.index.array, e = this.matrix.elements, out = this.list = new Float32Array(i.length * 3);
    for (let k = 0; k < i.length; k++) for (let a = 0; a < 3; a++) out[k * 3 + a] = p[i[k] * 3] * e[a] + p[i[k] * 3 + 1] * e[a + 4] + p[i[k] * 3 + 2] * e[a + 8] + e[a + 12];
    return out;
  }

  top(x, z) {
    let y = -Infinity;
    if (Math.abs(x - this.x) > this.halfX || Math.abs(z - this.z) > this.halfZ) return y;
    const f = this.faces;
    for (let k = 0; k < f.length; k += 9) {
      const ax = f[k + 3] - f[k], az = f[k + 5] - f[k + 2], bx = f[k + 6] - f[k], bz = f[k + 8] - f[k + 2], area = ax * bz - az * bx;
      if (Math.abs(area) < 1e-6) continue;
      const px = x - f[k], pz = z - f[k + 2], u = (px * bz - pz * bx) / area, v = (ax * pz - az * px) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) y = Math.max(y, f[k + 1] + u * (f[k + 4] - f[k + 1]) + v * (f[k + 7] - f[k + 1]));
    }
    return y;
  }

  /** Pushes a sphere straight out from whichever face is under it. */
  collide(pos, r, out) {
    const gap = pos.y - this.top(pos.x, pos.z);
    if (gap >= r * 4 || pos.y < this.y) return;
    let { x, z } = slope((px, pz) => this.top(px, pz), pos.x, pos.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) x = z = 0; // at its very edge
    const long = Math.hypot(x, 1, z), push = r - gap / long;
    if (push <= 0) return;
    out.hit = true; out.nx = -x / long; out.ny = 1 / long; out.nz = -z / long;
    pos.x += out.nx * push; pos.y += out.ny * push; pos.z += out.nz * push;
  }
}

/** How fast the ground `top` climbs at (x, z), towards +x and +z. */
function slope(top, x, z) {
  const e = 0.35;
  _slope.x = (top(x + e, z) - top(x - e, z)) / (2 * e);
  _slope.z = (top(x, z + e) - top(x, z - e)) / (2 * e);
  return _slope;
}

/**
 * Someone on foot has stepped from (x0, z0) to pos, where `top(x, z)` is the height of the hills.
 * A cliff turns the step along its foot, going down a steep slope takes longer, and nobody stays
 * standing on a face too steep for it, unless something that is not `free(x, z)` holds them there.
 */
export function walkHill(top, free, x0, z0, pos, vel, dt) {
  const from = top(x0, z0);
  let dx = pos.x - x0, dz = pos.z - z0;
  const d = Math.hypot(dx, dz);
  if (d > 1e-5) {
    const rise = top(pos.x, pos.z) - from;
    if (rise > STEEP * d + 1e-3) {
      const g = slope(top, pos.x, pos.z), n = Math.hypot(g.x, g.z) || 1, gx = g.x / n, gz = g.z / n;
      const into = Math.max(0, dx * gx + dz * gz), v = Math.max(0, vel.x * gx + vel.z * gz);
      dx -= gx * into; dz -= gz * into;
      vel.x -= gx * v; vel.z -= gz * v;
      if (top(x0 + dx, z0 + dz) - from > STEEP * Math.hypot(dx, dz) + 1e-3) dx = dz = vel.x = vel.z = 0;
    } else if (-rise > d) {
      const k = 1.41 * d / Math.hypot(d, rise);
      dx *= k; dz *= k;
    }
    pos.x = x0 + dx; pos.z = z0 + dz;
  }
  const g = slope(top, pos.x, pos.z), n = Math.hypot(g.x, g.z);
  if (n > STEEP && free(pos.x - g.x / n * 0.6, pos.z - g.z / n * 0.6)) {
    const down = SLIDE * dt / Math.hypot(n, 1) / n;
    pos.x -= g.x * down; pos.z -= g.z * down;
  }
}
