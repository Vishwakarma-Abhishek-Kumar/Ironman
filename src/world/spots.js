// Places the suit can use on foot: shop fronts, stalls, kiosks, carts and seats.
// Kept in a coarse grid, and added and removed along with whatever draws them.

const CELL = 24;

export class Spots {
  constructor() { this.cells = new Map(); }

  /** s: { kind, x, z, yaw, reach? } where reach is how far from (x, z) it can be used from. */
  add(s) {
    const r = s.reach ?? 3;
    s.keys = [];
    for (let i = Math.floor((s.x - r) / CELL); i <= Math.floor((s.x + r) / CELL); i++) {
      for (let j = Math.floor((s.z - r) / CELL); j <= Math.floor((s.z + r) / CELL); j++) {
        const k = `${i},${j}`;
        if (!this.cells.has(k)) this.cells.set(k, []);
        this.cells.get(k).push(s);
        s.keys.push(k);
      }
    }
    return s;
  }

  /** A building's ground floor, which the shader lines with shops: { x, z, w, d, yaw, round }. */
  front(f) {
    return this.add({ ...f, kind: 'shop', reach: Math.hypot(f.w, f.d) / 2 + 4 });
  }

  remove(s) {
    for (const k of s.keys) {
      const list = this.cells.get(k), at = list ? list.indexOf(s) : -1;
      if (at >= 0) list.splice(at, 1);
      if (list && !list.length) this.cells.delete(k);
    }
  }

  near(x, z) { return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []; }
}
