// The solid ground of the hills in the outskirts, and the houses on them. Every hill is one shape,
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

const EAVES = 0.2;           // how far past the walls, in metres, a roof still bears
const FLUE = [0.225, 0.335, -0.15, -0.025]; // the chimney [x0, x1, z0, z1] of the unit house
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
const HIPPED = [0.45, 0.75], LEVEL = 0.75, BARE = 0.45; // shares of roofs, and of houses without a chimney
/** For a house's instanceMatrix: `hipped`, `level` and `flue`, each 0 or 1. Whole numbers, so that every graphics card agrees. */
export const ROOF_GLSL = `
        uvec2 ground = floatBitsToUint(instanceMatrix[3].xz);
        uint dice = (ground.x ^ (ground.y * 0x9e3779b1u)) * 0x85ebca6bu;
        dice ^= dice >> 15; dice *= 0xc2b2ae35u; dice ^= dice >> 13;
        float roof = float(dice & 0xffffu) / 65536.0;
        float hipped = roof >= ${HIPPED[0]} && roof < ${HIPPED[1]} ? 1.0 : 0.0, level = roof >= ${LEVEL} ? 1.0 : 0.0;
        float flue = float(dice >> 16) / 65536.0 >= ${BARE} ? 1.0 : 0.0;`;

/** A solid house of the outskirts: `wide`, `high` and `deep`, its foot at y, turned by `yaw`. */
export class House {
  constructor(x, y, z, wide, high, deep, yaw) {
    const [roof, flue] = roofDice(x, z);
    Object.assign(this, { x, y, z, wide, high, deep, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    this.level = roof >= LEVEL;
    this.hipped = roof >= HIPPED[0] && roof < HIPPED[1];
    this.hw = wide / 2 + EAVES;
    this.hd = deep / 2 + EAVES;
    this.flue = flue >= BARE ? { x0: FLUE[0] * wide, x1: FLUE[1] * wide, z0: FLUE[2] * deep, z1: FLUE[3] * deep, top: y + high * (this.level ? 0.92 : 1.16) } : null;
    this.maxY = Math.max(y + high * (this.level ? 0.68 : 1), this.flue?.top ?? 0);
    this.halfX = Math.abs(this.hw * this.c) + Math.abs(this.hd * this.s);
    this.halfZ = Math.abs(this.hw * this.s) + Math.abs(this.hd * this.c);
  }

  /** Height of the roof over a spot in the house's own axes. */
  roof(lx, lz) {
    const u = Math.abs(lx) / this.wide, w = Math.abs(lz) / this.deep;
    let h = (this.level ? 0.68 : 1) - (this.level ? 0.08 : 0.4) * w / 0.57;
    if (this.hipped) h = Math.min(h, 0.62 + (0.5 - u) / 0.275 * 0.35);
    return this.y + h * this.high;
  }

  /** Height of the roof or chimney at (x, z), or 0 beside the house. */
  top(x, z) {
    const dx = x - this.x, dz = z - this.z, lx = dx * this.c - dz * this.s, lz = dx * this.s + dz * this.c, f = this.flue;
    if (Math.abs(lx) > this.hw || Math.abs(lz) > this.hd) return 0;
    return f && lx > f.x0 && lx < f.x1 && lz > f.z0 && lz < f.z1 ? f.top : this.roof(lx, lz);
  }

  /** Pushes a sphere out of the walls, the roof and the chimney. */
  collide(pos, r, out) {
    if (pos.y - r > this.maxY || pos.y + r < this.y) return;
    const dx = pos.x - this.x, dz = pos.z - this.z;
    _own.x = dx * this.c - dz * this.s; _own.y = pos.y; _own.z = dx * this.s + dz * this.c;
    if (Math.abs(_own.x) > this.hw + r || Math.abs(_own.z) > this.hd + r) return;
    const f = this.flue;
    let hit = pushOut(_own, r, -this.hw, this.hw, this.y, (x, z) => this.roof(x, z), -this.hd, this.hd, _way);
    if (f) hit = pushOut(_own, r, f.x0, f.x1, this.y, () => f.top, f.z0, f.z1, _way) || hit;
    if (!hit) return;
    pos.x = this.x + _own.x * this.c + _own.z * this.s;
    pos.y = _own.y;
    pos.z = this.z - _own.x * this.s + _own.z * this.c;
    out.hit = true;
    out.nx = _way.x * this.c + _way.z * this.s; out.ny = _way.y; out.nz = -_way.x * this.s + _way.z * this.c;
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
