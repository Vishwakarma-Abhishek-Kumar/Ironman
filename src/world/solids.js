// Things too small or too round for the building grid: trunks, posts, furniture, people, cars, boats.
// Each is an upright cylinder { x, z, r, y0, y1 } or a turned box { x, z, yaw, hw, hl, y0, y1 }.
const CELL = 8;
const key = (i, j) => (i + 100000) * 200003 + (j + 100000);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Pushes a walker or flyer out of one solid, and stops them pressing further into it. */
export function resolve(s, pos, radius, low, high, vel) {
  if (low >= s.y1 || high <= s.y0) return;
  const dx = pos.x - s.x, dz = pos.z - s.z;
  let nx, nz, depth;
  const steep = s.soft ? 0.12 : Infinity; // leaves give way a little at a time
  if (s.r !== undefined) {
    const d = Math.hypot(dx, dz), min = radius + s.r;
    if (d >= min) return;
    nx = d < 1e-4 ? 1 : dx / d; nz = d < 1e-4 ? 0 : dz / d;
    depth = min - d;
  } else {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    const lx = dx * c - dz * n, lz = dx * n + dz * c;
    let px = lx - clamp(lx, -s.hw, s.hw), pz = lz - clamp(lz, -s.hl, s.hl);
    const d = Math.hypot(px, pz);
    if (d >= radius || low >= lid(s, lz)) return;
    if (d < 1e-4) { // right inside: out through the nearest side
      const ox = s.hw - Math.abs(lx), oz = s.hl - Math.abs(lz);
      px = ox < oz ? Math.sign(lx) || 1 : 0; pz = ox < oz ? 0 : Math.sign(lz) || 1;
      depth = Math.min(ox, oz) + radius;
    } else {
      px /= d; pz /= d;
      depth = radius - d;
    }
    nx = px * c + pz * n; nz = -px * n + pz * c;
  }
  depth = Math.min(depth, steep);
  pos.x += nx * depth; pos.z += nz * depth;
  if (vel) {
    const into = vel.x * nx + vel.z * nz;
    if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
  }
}

/** How high a turned box is, `along` it from the middle: a car is lower over its bonnet and boot. */
const lid = (s, along) => (s.hl > 1.6 && s.y1 - s.y0 < 1.75 && s.y1 - s.y0 > 1.2 && Math.abs(along) > s.hl * 0.55 ? s.y0 + (s.y1 - s.y0) * 0.64 : s.y1);

export class Solids {
  constructor() {
    this.cells = new Map();
    this.movers = []; // functions returning the moving solids near a point
  }

  add(s) {
    const reach = s.r ?? Math.hypot(s.hw, s.hl);
    s.keys = [];
    for (let i = Math.floor((s.x - reach) / CELL); i <= Math.floor((s.x + reach) / CELL); i++) {
      for (let j = Math.floor((s.z - reach) / CELL); j <= Math.floor((s.z + reach) / CELL); j++) {
        const k = key(i, j);
        if (!this.cells.has(k)) this.cells.set(k, []);
        this.cells.get(k).push(s);
        s.keys.push(k);
      }
    }
    return s;
  }

  /** `on` lets an item be solid only while it is drawn. */
  post(x, z, r, y1, y0 = 0, on) { return this.add({ x, z, r, y0, y1, on }); }
  block(x, z, yaw, hw, hl, y1, y0 = 0, on) { return this.add({ x, z, yaw, hw, hl, y0, y1, on }); }

  /** A trunk to walk into and a crown to fly into. */
  tree(x, z, s = 1) {
    return [this.post(x, z, 0.35 * s, 3.2), Object.assign(this.post(x, z, 1.9 * s, 3 + 5 * s, 3), { soft: true })]; // soft: the camera may pass
  }

  remove(s) {
    for (const k of s.keys) {
      const list = this.cells.get(k), at = list ? list.indexOf(s) : -1;
      if (at >= 0) list.splice(at, 1);
      if (list && !list.length) this.cells.delete(k);
    }
  }

  /** Calls `each` with every still solid filed within `reach` of pos; one or two of them twice. */
  near(pos, reach, each) {
    for (let i = Math.floor((pos.x - reach) / CELL); i <= Math.floor((pos.x + reach) / CELL); i++) {
      for (let j = Math.floor((pos.z - reach) / CELL); j <= Math.floor((pos.z + reach) / CELL); j++) this.cells.get(key(i, j))?.forEach(each);
    }
  }

  /** The top of the car, cart or table under (x, z), for soles that were as high as `feet`; or -Infinity. */
  standAt(pos, feet) {
    let top = -Infinity;
    const each = (s) => {
      if (s.soft || s.who || s.y1 > feet + 0.5 || (s.on && !s.on())) return;
      const dx = pos.x - s.x, dz = pos.z - s.z;
      if (s.r !== undefined) { if (s.r >= 0.4 && Math.hypot(dx, dz) < s.r) top = Math.max(top, s.y1); return; }
      const c = Math.cos(s.yaw), n = Math.sin(s.yaw), lz = dx * n + dz * c;
      if (Math.min(s.hw, s.hl) >= 0.25 && Math.abs(dx * c - dz * n) < s.hw && Math.abs(lz) < s.hl) top = Math.max(top, lid(s, lz));
    };
    this.cells.get(key(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL)))?.forEach(each);
    for (const source of this.movers) for (const s of source(pos)) each(s);
    return top;
  }

  /** `low` and `high` are the soles and the top of the head of whoever is being pushed. */
  push(pos, radius, low, high, vel) {
    const ci = Math.floor(pos.x / CELL), cj = Math.floor(pos.z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        const list = this.cells.get(key(i, j));
        if (!list) continue;
        for (const s of list) if (!s.on || s.on()) resolve(s, pos, radius, low, high, vel);
      }
    }
    for (const source of this.movers) for (const s of source(pos)) resolve(s, pos, radius, low, high, vel);
  }
}
