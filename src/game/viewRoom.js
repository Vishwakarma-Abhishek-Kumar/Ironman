import * as THREE from 'three';

// Room for the camera. It is treated as a ball: everything solid (walls, trains, cars, kiosks,
// boats) stops it at the ball's edge, and what the lens draws from is kept nearer than the
// nearest surface, so that the picture can never cut into anything and show its inside.
const STEP = 0.3;    // how finely slopes and curved roofs are felt for
const THIN = 0.6;    // posts and trunks up to this radius are slid round, not stopped at
const LEAST = 0.12;  // the nearest anything is ever drawn
const _a = new THREE.Vector3(), _p = new THREE.Vector3(), _rest = new THREE.Vector3(), _to = new THREE.Vector3();
let face = 0; // which way the side faces that toBox last met: 1 x, 2 y, 3 z
const gap = (v, lo, hi) => (v < lo ? lo - v : v > hi ? v - hi : 0);

/** How far along (0 to 1) a ball of radius r gets from p by d, against a box about the origin. */
function toBox(px, py, pz, dx, dy, dz, hx, y0, y1, hz, r) {
  // whoever starts closer than r is let past, as long as they do not go in any deeper
  const near = Math.max(gap(px, -hx, hx), gap(py, y0, y1), gap(pz, -hz, hz));
  if (near <= 0) return 1;
  const m = Math.min(r, near - 1e-3);
  let t0 = 0, t1 = 1, k = 0;
  face = 0;
  for (const [p, d, lo, hi] of [[px, dx, -hx - m, hx + m], [py, dy, y0 - m, y1 + m], [pz, dz, -hz - m, hz + m]]) {
    k++;
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return 1; continue; }
    const a = (lo - p) / d, b = (hi - p) / d;
    if (Math.min(a, b) > t0) { t0 = Math.min(a, b); face = k; }
    t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return 1;
  }
  return t0;
}

export class ViewRoom {
  constructor(city, topAt) {
    this.city = city;
    this.topAt = topAt;
    this.walls = [];
    this.things = [];
    this.side = new THREE.Vector3(); // the way out of whatever stopped the camera last, or nothing
  }

  /** Notes all that is solid round the player, once a frame. */
  look(pos, reach) {
    const { city, walls, things } = this, { solids } = city;
    walls.length = things.length = 0;
    const seen = new Set();
    const lines = [-1, 0, 1]; // closer together than the squares of the city's grid, so that none is missed
    for (const i of lines) for (const k of lines) for (const b of city.boxesNear(pos.x + i * reach, pos.z + k * reach)) {
      if (seen.has(b)) continue;
      seen.add(b);
      if (gap(pos.x, b.minX, b.maxX) < reach && gap(pos.z, b.minZ, b.maxZ) < reach && gap(pos.y, b.minY, b.maxY) < reach) walls.push(b);
    }
    const note = (s) => {
      if (s.soft || (s.on && !s.on())) return;
      const size = s.r ?? Math.hypot(s.hw, s.hl);
      if (Math.hypot(s.x - pos.x, s.z - pos.z) < reach + size) things.push(s);
    };
    solids.near(pos, reach, note);
    for (const source of solids.movers) for (const s of source(pos)) note(s);
  }

  /** How far from a towards b, 0 to 1, the camera can go. */
  reach(a, b, r) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    let t = 1;
    const side = this.side.set(0, 0, 0);
    const met = (k, c, n) => { // k: how far; c and n turn a side of the box back into the world's directions
      if (k >= t) return;
      t = k;
      side.set(face === 1 ? c : face === 3 ? n : 0, face === 2 ? 1 : 0, face === 1 ? -n : face === 3 ? c : 0);
    };
    for (const w of this.walls) {
      if (w.shape || w.slope) { const k = this.feel(w, a, dx, dy, dz, r); if (k < t) { t = k; side.set(0, 0, 0); } continue; }
      const cx = (w.minX + w.maxX) / 2, cz = (w.minZ + w.maxZ) / 2;
      met(toBox(a.x - cx, a.y, a.z - cz, dx, dy, dz, (w.maxX - w.minX) / 2, w.minY, w.maxY, (w.maxZ - w.minZ) / 2, r), 1, 0);
    }
    for (const s of this.things) {
      if (s.who) continue; // people do not get in the way
      if (s.r !== undefined) {
        if (s.r > THIN) met(toBox(a.x - s.x, a.y, a.z - s.z, dx, dy, dz, s.r * 0.9, s.y0, s.y1, s.r * 0.9, r), 1, 0);
        continue;
      }
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw), x = a.x - s.x, z = a.z - s.z;
      met(toBox(x * c - z * n, a.y, x * n + z * c, dx * c - dz * n, dy, dx * n + dz * c, s.hw, s.y0, s.y1, s.hl, r), c, n);
    }
    return t;
  }

  /** The same for a pitched roof, a hill or a dome, felt for step by step. */
  feel(w, a, dx, dy, dz, r) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / STEP));
    const inside = (t, m) => {
      const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
      return x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ && y > w.minY - m && y < Math.min(w.maxY, this.topAt(w, x, z)) + m;
    };
    if (inside(0, 0)) return 1;
    const m = inside(0, r) ? 0.02 : r;
    for (let i = 1; i <= n; i++) if (inside(i / n, m)) return (i - 1) / n;
    return 1;
  }

  /** Moves p out of posts, trunks and people. */
  slide(p, r) {
    for (const s of this.things) {
      if (s.r === undefined || (s.r > THIN && !s.who) || p.y < s.y0 - r || p.y > s.y1 + r) continue;
      const x = p.x - s.x, z = p.z - s.z, d = Math.hypot(x, z), least = s.r + r;
      if (d >= least || d < 1e-4) continue;
      p.x = s.x + (x / d) * least;
      p.z = s.z + (z / d) * least;
    }
  }

  /** From p to the nearest surface, or `most`. */
  clear(p, most) {
    let d = most;
    for (const w of this.walls) {
      const top = w.shape || w.slope ? Math.min(w.maxY, this.topAt(w, Math.min(w.maxX, Math.max(w.minX, p.x)), Math.min(w.maxZ, Math.max(w.minZ, p.z)))) : w.maxY;
      d = Math.min(d, Math.hypot(gap(p.x, w.minX, w.maxX), gap(p.y, w.minY, top), gap(p.z, w.minZ, w.maxZ)));
    }
    for (const s of this.things) {
      const x = p.x - s.x, z = p.z - s.z, y = gap(p.y, s.y0, s.y1);
      if (s.r !== undefined) { d = Math.min(d, Math.hypot(Math.max(0, Math.hypot(x, z) - s.r), y)); continue; }
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
      d = Math.min(d, Math.hypot(gap(x * c - z * n, -s.hw, s.hw), y, gap(x * n + z * c, -s.hl, s.hl)));
    }
    return d;
  }

  /** Brings `to` back towards `from` until it is clear. Returns how much of the way was left. */
  pull(from, to, r) {
    const t = this.reach(from, to, r);
    if (t < 1) to.lerpVectors(from, to, t);
    return t;
  }

  /** Takes `to` as far from `from` as it will go, gliding along whatever it meets. */
  glide(from, to, r) {
    _to.copy(from);
    _rest.subVectors(to, from);
    for (let i = 0; i < 3; i++) {
      const t = this.reach(_to, _p.addVectors(_to, _rest), r);
      _to.addScaledVector(_rest, t);
      if (t >= 1 || !this.side.lengthSq()) break;
      _rest.multiplyScalar(1 - t).addScaledVector(this.side, -_rest.dot(this.side));
    }
    to.copy(_to);
  }

  /** Where the camera goes: from the suit's middle, over its shoulder, back to `desired` (changed in place). */
  place(middle, shoulder, desired, r, tall) {
    // beside a wall the shoulder has less room: the whole view moves over with it, and so runs along the wall
    _a.copy(shoulder);
    if (this.pull(middle, shoulder, r + 0.06) < 1) desired.add(shoulder).sub(_a);
    this.glide(shoulder, desired, r + 0.03);
    const tight = 1 - desired.distanceTo(shoulder) / (1.7 * tall);
    if (tight <= 0) return;
    // no room behind: rise and look over the head instead of from inside the suit
    _a.copy(desired);
    _p.copy(desired);
    _p.y += tight * 0.4 * tall;
    this.pull(_a, _p, r + 0.03);
    desired.copy(_p);
  }

  /** The near plane for a lens at p, so that no corner of it touches anything. */
  lens(p, camera, usual) {
    const v = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), corner = Math.sqrt(1 + v * v * (1 + camera.aspect * camera.aspect));
    return Math.max(LEAST, Math.min(usual, (this.clear(p, usual * corner + 0.1) * 0.95) / corner));
  }
}
