import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from './facade.js';
import { TONES as C, part, painted, box, round, strut, lathe, CARS, carParts, carKit } from './vehicles.js';

// The vehicles that can be driven, in the detail that being beside them (or in one) asks for: the cars
// of the street opened up, with seats, a dashboard, a door that opens and wheels that turn, and a
// scooter and a motorbike. All face +Z, on the ground, y up. He drives on the right, as India does,
// which facing +Z is the side of -x.

const PI = Math.PI;
const linear = (hex) => new THREE.Color(hex).toArray();
export const SCOOTER_KIND = 'scooter', BIKE_KIND = 'motorbike';
const WHITE = [1, 1, 1];
const LEATHER = linear(0x2b2723), CLOTH = linear(0x4a4640), DARK = linear(0x141518), PLASTIC = linear(0x232529), STEEL = linear(0x8d939b), ENGINE = linear(0x777c83), SEAT = linear(0x111012);
const TAN = linear(0x6f5b46), THREAD = linear(0x9c8466), GAP = [0.0012, 0.0012, 0.0014], TYRE = linear(0x17181b), GLASS = [0.15, 0.205, 0.24]; // GLASS: a mirror seen from a dark cabin

// ------------------------------------------------------------------ shaping
let ended = false; // the plain shapes of the rows at the kerb are left open at their ends
/**
 * A panel swept through cross-sections [y, z, half width, half height, turn, squareness]. `turn` 0 stands a
 * section upright, so that the sweep runs along z; PI / 2 lays it flat, so that it runs up. Closed at both ends.
 */
function sweep(sections, n, rgb, floor = null, x0 = 0) {
  const at = [], tri = [], count = sections.length;
  for (const [y, z, w, h, turn = 0, square = 2.3] of sections) for (let k = 0; k < n; k++) {
    const t = (k / n) * PI * 2, c = Math.cos(t), s = Math.sin(t), p = 2 / square;
    const u = w * Math.sign(c) * Math.abs(c) ** p, v = h * Math.sign(s) * Math.abs(s) ** p;
    at.push(x0 + u, y + v * Math.cos(turn), z + v * Math.sin(turn));
  }
  for (let i = 0; i < count - 1; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n;
    tri.push(a, d, b, a, c, d);
  }
  for (const i of [0, count - 1]) {
    const mid = at.length / 3, first = i * n;
    at.push(x0, sections[i][0], sections[i][1]);
    for (let k = 0; k < n; k++) { const a = first + k, b = first + ((k + 1) % n); tri.push(...(!i === ended ? [mid, a, b] : [mid, b, a])); }
  }
  let volume = 0; // which way round it came out
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3], [ax, ay, az, bx, by, bz, cx, cy, cz] = [...at.slice(a, a + 3), ...at.slice(b, b + 3), ...at.slice(c, c + 3)];
    volume += (ax - x0) * (by * cz - bz * cy) + ay * (bz * (cx - x0) - (bx - x0) * cz) + az * ((bx - x0) * cy - by * (cx - x0));
  }
  if (volume < 0) for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return floor === null ? part(g, rgb) : painted(g, rgb, floor);
}

/** A round tube through points. */
function tube(points, r, rgb, sides = 8, steps = 0) {
  const path = points.length === 2 ? new THREE.LineCurve3(...points.map((p) => new THREE.Vector3(...p))) : new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.4);
  return part(new THREE.TubeGeometry(path, steps || (points.length === 2 ? 1 : points.length * 4), r, sides), rgb);
}
const across = (r, w, x, y, z, rgb, n = 16) => part(new THREE.CylinderGeometry(r, r, w, n).rotateZ(PI / 2).translate(x, y, z), rgb);
const lump = (sx, sy, sz, x, y, z, rgb, n = 12) => part(new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(sx, sy, sz).translate(x, y, z), rgb);

/** A mudguard over a wheel, its edges turned down. */
function guard(cy, cz, r, from, to, wide, rgb, floor, n = 12) {
  const steps = n;
  return sweep(Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cy + r * Math.sin(a), cz + r * Math.cos(a), wide * (0.6 + 0.4 * Math.sin((PI * (i + 0.7)) / (steps + 1.4))), 0.013, PI / 2 - a, 5];
  }), 10, rgb, floor);
}

const plain = (g) => (g.index ? g.toNonIndexed() : g);
const join = (list) => (list.length ? mergeGeometries(list.map(plain), false) : null);

/**
 * Cuts a geometry along the faces of a box [x0, x1, y0, y1, z0, z1]: [what is outside, what is inside].
 * `only` picks the triangles that may be cut, by their normal.
 */
function cut(geo, [x0, x1, y0, y1, z0, z1], only) {
  const arrays = ['position', 'normal', 'color'].map((k) => geo.attributes[k].array), [P, N, K] = arrays, whole = [], outside = [], inside = [];
  const planes = [[0, 1, x1], [0, -1, -x0], [1, 1, y1], [1, -1, -y0], [2, 1, z1], [2, -1, -z0]]; // axis, way, limit: in while way * p <= limit
  const vertex = (i) => [P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], K[i], K[i + 1], K[i + 2]];
  const fan = (poly, to) => { for (let i = 2; i < poly.length; i++) to.push(...poly[0], ...poly[i - 1], ...poly[i]); };
  for (let i = 0; i < P.length; i += 9) {
    let near = true;
    for (let k = 0; k < 6 && near; k++) { const [a, w, l] = planes[k]; near = P[i + a] * w <= l || P[i + 3 + a] * w <= l || P[i + 6 + a] * w <= l; }
    if (!near || (only && !only(N[i], N[i + 1], N[i + 2]))) { whole.push(i); continue; }
    let poly = [vertex(i), vertex(i + 3), vertex(i + 6)];
    for (const [a, w, l] of planes) {
      const kept = [], shed = [];
      poly.forEach((v, k) => {
        const u = poly[(k + 1) % poly.length], dv = v[a] * w - l, du = u[a] * w - l;
        (dv <= 0 ? kept : shed).push(v);
        if ((dv <= 0) !== (du <= 0)) { const t = dv / (dv - du), m = v.map((q, j) => q + (u[j] - q) * t); kept.push(m); shed.push(m); }
      });
      if (shed.length > 2) fan(shed, outside);
      poly = kept;
      if (poly.length < 3) break;
    }
    if (poly.length > 2) fan(poly, inside);
  }
  return [[whole, outside], [[], inside]].map(([same, v]) => {
    if (!same.length && !v.length) return null;
    const g = new THREE.BufferGeometry(), n = v.length / 9, skip = same.length * 9;
    ['position', 'normal', 'color'].forEach((name, k) => {
      const a = new Float32Array(skip + n * 3), from = arrays[k];
      for (let i = 0; i < same.length; i++) for (let j = 0; j < 9; j++) a[i * 9 + j] = from[same[i] + j];
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) a[skip + i * 3 + j] = v[i * 9 + k * 3 + j];
      g.setAttribute(name, new THREE.BufferAttribute(a, 3));
    });
    return g;
  });
}

/** Takes out the triangles all of whose corners pass `test(x, y, z, r, g, b)`: [the rest, those]. */
function pull(geo, test) {
  const { position: P, color: K } = geo.attributes, names = ['position', 'normal', 'color'], to = [[], []];
  for (let i = 0; i < P.count; i += 3) to[[i, i + 1, i + 2].every((k) => test(P.getX(k), P.getY(k), P.getZ(k), K.getX(k), K.getY(k), K.getZ(k))) ? 1 : 0].push(i);
  return to.map((list) => {
    if (!list.length) return null;
    const g = new THREE.BufferGeometry();
    for (const name of names) {
      const from = geo.attributes[name].array, a = new Float32Array(list.length * 9);
      list.forEach((i, k) => a.set(from.subarray(i * 3, i * 3 + 9), k * 9));
      g.setAttribute(name, new THREE.BufferAttribute(a, 3));
    }
    return g;
  });
}

/** A shut line: the thin dark ribbon where the plane n . p = d meets a skin, within a box and on faces that pass `only`. */
function shut(geo, [nx, ny, nz], d, within, only, half = 0.0036) {
  const p = geo.attributes.position, n = geo.attributes.normal, at = [], facing = [], proud = 0.002, q9 = p.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    const o = i * 3, f0 = q9[o] * nx + q9[o + 1] * ny + q9[o + 2] * nz - d, f1 = q9[o + 3] * nx + q9[o + 4] * ny + q9[o + 5] * nz - d, f2 = q9[o + 6] * nx + q9[o + 7] * ny + q9[o + 8] * nz - d;
    if ((f0 > 0 && f1 > 0 && f2 > 0) || (f0 <= 0 && f1 <= 0 && f2 <= 0) || (only && !only(n.getX(i), n.getY(i), n.getZ(i)))) continue;
    const ends = [], far = [f0, f1, f2];
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      if (far[k] > 0 !== far[j] > 0) ends.push(new THREE.Vector3().fromBufferAttribute(p, i + k).lerp(c.fromBufferAttribute(p, i + j), far[k] / (far[k] - far[j])));
    }
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    out.copy(b).sub(a).cross(c.sub(a)).normalize();
    side.copy(ends[1]).sub(ends[0]);
    if (side.lengthSq() < 1e-10) continue;
    side.cross(out).normalize().multiplyScalar(half);
    const quad = [[0, -1], [1, 1], [1, -1], [0, -1], [0, 1], [1, 1]].map(([e, w]) => ends[e].clone().addScaledVector(side, w).addScaledVector(out, proud));
    if (b.copy(quad[1]).sub(quad[0]).cross(c.copy(quad[2]).sub(quad[0])).dot(out) < 0) quad.reverse();
    for (const q of quad) { at.push(q.x, q.y, q.z); facing.push(out.x, out.y, out.z); }
  }
  if (!at.length) return [];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
  const kept = cut(part(g, GAP), within)[1];
  return kept ? [kept] : [];
}

/** How far out along `axis` (0: x, on side s; 1: up; 2: z, towards s) a skin stands at (u, v) of the other two axes, in their order. */
function reach(geo, axis, u, v, s = 1) {
  const p = geo.attributes.position.array, i1 = axis === 0 ? 1 : 0, i2 = axis === 2 ? 1 : 2;
  let best = 0;
  for (let i = 0; i < p.length; i += 9) {
    const au = p[i + i1] - u, bu = p[i + 3 + i1] - u, cu = p[i + 6 + i1] - u;
    if ((au > 0 && bu > 0 && cu > 0) || (au < 0 && bu < 0 && cu < 0)) continue;
    const av = p[i + i2] - v, bv = p[i + 3 + i2] - v, cv = p[i + 6 + i2] - v, whole = (bu - au) * (cv - av) - (bv - av) * (cu - au);
    if (Math.abs(whole) < 1e-9) continue;
    const a = (bu * cv - bv * cu) / whole, b = (cu * av - cv * au) / whole, c = 1 - a - b;
    if (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) best = Math.max(best, s * (a * p[i + axis] + b * p[i + 3 + axis] + c * p[i + 6 + axis]));
  }
  return s * best;
}

/** The turned-in edge of a panel cut at `at` along `axis` (1 or 2): from its skin in to x = inner, facing `way`. */
function hem(geo, axis, at, inner, way, tone) {
  const p = geo.attributes.position, by = 3 - axis, seen = new Map(), v = [];
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getComponent(i, axis) - at) < 1e-4) {
    const u = p.getComponent(i, by), key = Math.round(u * 2000), x = p.getX(i);
    if (!seen.has(key) || Math.abs(x) > Math.abs(seen.get(key)[0])) seen.set(key, [x, u]);
  }
  const row = [...seen.values()].sort((a, b) => a[1] - b[1]), out = (q) => (q ? Math.abs(q[0]) : 9);
  // what is dented in between its neighbours is the floor behind the skin, not the skin
  const edge = row.filter((q, i) => !i || i === row.length - 1 || out(q) > Math.min(out(row[i - 1]), out(row[i + 1])) - 0.01), spot = (x, u) => (axis === 1 ? [x, at, u] : [x, u, at]);
  for (let i = 1; i < edge.length; i++) {
    const [a, b] = [edge[i - 1], edge[i]], rim = (q) => (Math.abs(q[0]) > Math.abs(inner) ? inner : q[0]);
    const quad = [spot(...a), spot(rim(a), a[1]), spot(rim(b), b[1]), spot(...a), spot(rim(b), b[1]), spot(...b)];
    const [q0, q1, q2] = quad, up = axis === 1 ? (q1[2] - q0[2]) * (q2[0] - q0[0]) - (q1[0] - q0[0]) * (q2[2] - q0[2]) : (q1[0] - q0[0]) * (q2[1] - q0[1]) - (q1[1] - q0[1]) * (q2[0] - q0[0]);
    for (const q of up * way < 0 ? quad.reverse() : quad) v.push(...q);
  }
  if (!v.length) return [];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === axis ? way : 0)), 3));
  return [part(g, tone)];
}

const mix = (a, b, t) => a + (b - a) * t, ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const spot = (x, y, z) => (Math.round(x * 2000) + 16384) * 1073741824 + (Math.round(y * 2000) + 16384) * 32768 + Math.round(z * 2000) + 16384; // one number for a place

/** Which separate piece each triangle belongs to: { of: a number for each, count, low, high: corners of each one's box }. */
function pieces(geo) {
  const p = geo.attributes.position.array, up = [], ids = new Map(), n = p.length / 3, at = new Int32Array(n);
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) {
    const key = spot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = up.length)); up.push(id); }
    at[i] = id;
  }
  for (let i = 0; i < n; i += 3) { const a = root(at[i]); up[root(at[i + 1])] = a; up[root(at[i + 2])] = a; }
  const name = new Map(), of = new Int32Array(n / 3), low = [], high = [];
  for (let i = 0; i < n; i++) {
    const a = root(at[i]);
    if (!name.has(a)) { name.set(a, low.length); low.push([9, 9, 9]); high.push([-9, -9, -9]); }
    const k = name.get(a);
    if (i % 3 === 0) of[i / 3] = k;
    for (let j = 0; j < 3; j++) { low[k][j] = Math.min(low[k][j], p[i * 3 + j]); high[k][j] = Math.max(high[k][j], p[i * 3 + j]); }
  }
  const first = new Int32Array(low.length).fill(-1);
  of.forEach((q, i) => { if (first[q] < 0) first[q] = i * 3; });
  return { of, count: low.length, low, high, first };
}

/** Two halves of a geometry: [the rest, triangles with a corner or their middle where near(x, y, z)]; null for an empty one. */
function parted(geo, near) {
  const p = geo.attributes.position.array, lists = [[], []];
  for (let i = 0; i < p.length; i += 9) lists[near(p[i], p[i + 1], p[i + 2]) || near(p[i + 3], p[i + 4], p[i + 5]) || near(p[i + 6], p[i + 7], p[i + 8]) || near((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3) ? 1 : 0].push(i);
  return lists.map((list) => {
    if (!list.length) return null;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const from = geo.attributes[name].array, a = new Float32Array(list.length * 9);
      list.forEach((i, j) => { for (let k = 0; k < 9; k++) a[j * 9 + k] = from[i + k]; });
      g.setAttribute(name, new THREE.BufferAttribute(a, 3));
    }
    return g;
  });
}

const known = new WeakMap(); // a geometry's pieces, found once
const piecesOf = (geo) => { let p = known.get(geo); if (!p) known.set(geo, (p = pieces(geo))); return p; };

/** Sorts a geometry's separate pieces by `choose(low, high, r, g, b)`: { name: geometry }. */
function sorted(geo, choose) {
  const { of, low, high } = pieces(geo), k = geo.attributes.color.array, names = [], lists = {}, out = {};
  of.forEach((q, i) => { names[q] ??= choose(low[q], high[q], k[i * 9], k[i * 9 + 1], k[i * 9 + 2]); (lists[names[q]] ??= []).push(i); });
  for (const [name, list] of Object.entries(lists)) {
    const g = (out[name] = new THREE.BufferGeometry());
    for (const attribute of ['position', 'normal', 'color']) {
      const from = geo.attributes[attribute].array, a = new Float32Array(list.length * 9);
      list.forEach((i, j) => a.set(from.subarray(i * 9, i * 9 + 9), j * 9));
      g.setAttribute(attribute, new THREE.BufferAttribute(a, 3));
    }
  }
  return out;
}

/**
 * A painted skin made ready to be bent: finer where `need` says, with the corners that share a place and a side of an edge
 * numbered alike, so that a dent only has to add up the light of the few it moves.
 */
function supple(geo, need) {
  const geometry = need ? refine(geo, need, null, 3, 78000) : geo, p = geometry.attributes.position.array, n = geometry.attributes.normal.array, count = p.length / 3, group = new Int32Array(count), at = new Map(), ways = [];
  for (let i = 0; i < count; i++) {
    const j = i * 3, key = spot(p[j], p[j + 1], p[j + 2]);
    let g = at.get(key), last = -1;
    while (g !== undefined && g >= 0) { const w = g * 4; if (ways[w] * n[j] + ways[w + 1] * n[j + 1] + ways[w + 2] * n[j + 2] > 0.6) break; last = g; g = ways[w + 3]; }
    if (g === undefined || g < 0) { g = ways.length / 4; ways.push(n[j], n[j + 1], n[j + 2], -1); if (last < 0) at.set(key, g); else ways[last * 4 + 3] = g; }
    group[i] = g;
  }
  return { geometry, group, groups: ways.length / 4, pieces: piecesOf(geometry) };
}

/** Halves the edges that need(a, b) asks for, a pass at a time. Corners are nine numbers: place, normal, colour. fix(middle, a, b) may move a new one. */
function refine(geo, need, fix, passes = 3, most = 60000) {
  const arrays = ['position', 'normal', 'color'].map((k) => geo.attributes[k].array), n = arrays[0].length / 3;
  let list = [], done = [];
  const corner = (i) => [arrays[0][i * 3], arrays[0][i * 3 + 1], arrays[0][i * 3 + 2], arrays[1][i * 3], arrays[1][i * 3 + 1], arrays[1][i * 3 + 2], arrays[2][i * 3], arrays[2][i * 3 + 1], arrays[2][i * 3 + 2]];
  for (let i = 0; i < n; i += 3) list.push([corner(i), corner(i + 1), corner(i + 2)]);
  const half = (a, b) => { const m = a.map((v, k) => (v + b[k]) / 2), l = Math.hypot(m[3], m[4], m[5]) || 1; m[3] /= l; m[4] /= l; m[5] /= l; fix?.(m, a, b); return m; };
  for (let pass = 0; pass < passes && list.length; pass++) {
    const next = [];
    for (const t of list) {
      const cut = [0, 1, 2].map((k) => need(t[k], t[(k + 1) % 3])), c = cut.filter(Boolean).length;
      if (!c || (done.length + next.length) * 3 > most) { done.push(t); continue; }
      const m = cut.map((on, k) => on && half(t[k], t[(k + 1) % 3]));
      if (c === 3) next.push([t[0], m[0], m[2]], [m[0], t[1], m[1]], [m[2], m[1], t[2]], [m[0], m[1], m[2]]);
      else {
        const k = c === 1 ? cut.indexOf(true) : (cut.indexOf(false) + 1) % 3, [a, b, d] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], ab = m[k];
        if (c === 1) next.push([a, ab, d], [ab, b, d]);
        else { const bd = m[(k + 1) % 3]; next.push([ab, b, bd], [a, ab, bd], [a, bd, d]); }
      }
    }
    list = next;
  }
  done = done.concat(list);
  const g = new THREE.BufferGeometry(), out = [0, 1, 2].map(() => new Float32Array(done.length * 9));
  done.forEach((t, i) => t.forEach((v, k) => { for (let j = 0; j < 9; j++) out[(j / 3) | 0][i * 9 + k * 3 + (j % 3)] = v[j]; }));
  ['position', 'normal', 'color'].forEach((k, i) => g.setAttribute(k, new THREE.BufferAttribute(out[i], 3)));
  return g;
}

/** A piece of a curved surface map(r, c) => [x, y, z], seen from the far side of `core` (or, `inside`, from core's); tone: a colour or tone(r, c). */
function patch(map, [r0, r1], [c0, c1], nr, nc, tone, core, lift = 0, inside = false) {
  const at = [], facing = [], rgb = [], e = 0.004, size = typeof tone === 'function' ? tone(0, 0).length : tone.length;
  const p = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let out = 0;
  for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) {
    const u = mix(r0, r1, i / nr), w = mix(c0, c1, j / nc), q = map(u, w);
    // a side that has shrunk to a point has no direction of its own: look a little further in
    const uu = Math.min(1, Math.max(0, u)), inR = uu > 0.5 ? -e : e, inC = w > 0.5 ? -e : e, uIn = uu > 0.97 ? 0.97 : uu;
    const o = map(uIn, w);
    v[0].set(...map(uIn + inR, w)).sub(v[2].set(...o)).multiplyScalar(Math.sign(inR));
    v[1].set(...map(uIn, w + inC)).sub(v[2]).multiplyScalar(Math.sign(inC));
    const n = v[1].clone().cross(v[0]).normalize();
    out += n.x * (q[0] - core[0]) + n.y * (q[1] - core[1]) + n.z * (q[2] - core[2]);
    p.push({ q, n, k: typeof tone === 'function' ? tone(u, w) : tone });
  }
  const way = out > 0 !== inside ? 1 : -1, turned = out > 0 ? !inside : inside;
  const put = (a) => { at.push(a.q[0] + a.n.x * way * lift, a.q[1] + a.n.y * way * lift, a.q[2] + a.n.z * way * lift); facing.push(a.n.x * way, a.n.y * way, a.n.z * way); rgb.push(...a.k); };
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const a = p[i * (nc + 1) + j], b = p[i * (nc + 1) + j + 1], c = p[(i + 1) * (nc + 1) + j], d = p[(i + 1) * (nc + 1) + j + 1];
    for (const q of turned ? [a, b, d, a, d, c] : [a, d, b, a, c, d]) put(q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, size));
  return g;
}

/** A rounded bar through points, its broad face towards `out`: hw and hd are half its breadth and depth, one for all or one each. */
function beam(points, out, hw, hd, rgb, n = 8, square = 2.8, ends = true) {
  const at = [], tri = [], pt = points.map((p) => new THREE.Vector3(...p)), o = new THREE.Vector3(...out), last = pt.length - 1, of = (v, i) => (typeof v === 'number' ? v : v[i]);
  pt.forEach((p, i) => {
    const t = pt[Math.min(last, i + 1)].clone().sub(pt[Math.max(0, i - 1)]).normalize(), up = o.clone().addScaledVector(t, -o.dot(t)).normalize(), w = t.clone().cross(up);
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * PI * 2, c = Math.cos(a), s = Math.sin(a), q = 2 / square, u = of(hw, i) * Math.sign(c) * Math.abs(c) ** q, v = of(hd, i) * Math.sign(s) * Math.abs(s) ** q;
      at.push(p.x + w.x * u + up.x * v, p.y + w.y * u + up.y * v, p.z + w.z * u + up.z * v);
    }
  });
  for (let i = 0; i < last; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n); tri.push(a, b, b + n, a, b + n, a + n); }
  if (ends) for (const i of [0, last]) { const m = at.length / 3; at.push(pt[i].x, pt[i].y, pt[i].z); for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n); tri.push(...(i ? [m, a, b] : [m, b, a])); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return part(g, rgb);
}

// ------------------------------------------------------------------ number plates
let plates;
/** One made-up number for all of them, in the Indian style: black on white, with the blue strip. */
function plateMaterial() {
  return (plates ??= new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTexture(256, 64, (g) => {
    g.fillStyle = '#e4e2d8'; g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#1c3f94'; g.fillRect(5, 5, 20, 54);
    g.strokeStyle = '#15161a'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 58);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.font = 'bold 10px Arial, sans-serif'; g.fillText('IND', 15, 47);
    g.fillStyle = '#121317'; g.font = 'bold 42px "Arial Narrow", Arial, sans-serif';
    g.fillText('IN 00', 78, 34, 94); g.fillText('VK 0001', 188, 34, 118);
  }) }));
}
/** A plate w by h at y and z, facing `way` along z and tipped back by `tip`; in two lines if it is tall. */
function plate(w, h, y, z, way, tip = 0) {
  const rows = h * 3 > w ? [[0, 0.5], [0.5, 1]] : [[0, 1]];
  return mergeGeometries(rows.map(([u0, u1], i) => {
    const tall = h / rows.length, g = new THREE.PlaneGeometry(w, tall).translate(0, (h - tall) / 2 - i * tall, 0.0075), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, u0 + uv.getX(k) * (u1 - u0));
    return (way < 0 ? g.rotateY(PI) : g).rotateX(tip).translate(0, y, z).toNonIndexed();
  }), false);
}

// ------------------------------------------------------------------ cars
/** A road wheel about the origin, its outer face towards +x. */
function carWheel(r) {
  const k = r / 0.39, list = [];
  const spin = (points, rgb, n = 26) => part(lathe(points, n).rotateZ(-PI / 2), rgb);
  list.push(spin([[0.25, -0.1], [0.3, -0.115], [0.36, -0.112], [0.383, -0.095], [0.39, -0.06], [0.39, 0.06], [0.383, 0.095], [0.36, 0.112], [0.3, 0.115], [0.262, 0.1]], C.rubber));
  for (const y of [-0.035, 0, 0.035]) list.push(spin([[0.3908, y - 0.004], [0.3908, y + 0.004]], [0.001, 0.001, 0.001], 26));
  // a bright lip, the barrel behind it, dark at the back, and a brake disc on the hub with its caliper
  list.push(spin([[0.268, 0.1], [0.27, 0.112], [0.262, 0.117], [0.25, 0.108], [0.243, 0.09]], C.rim), spin([[0.243, 0.09], [0.232, 0.04], [0.235, -0.09]], DARK, 24));
  list.push(spin([[0.235, -0.03], [0, -0.03]], GAP, 20), spin([[0.178, -0.012], [0.178, 0.004], [0.08, 0.004]], STEEL, 20), spin([[0.055, 0], [0.062, 0.066], [0.05, 0.078], [0.03, 0.082], [0, 0.082]], C.rim, 12));
  list.push(part(round(0.045, 0.11, 0.06, 0.012, 0.008, 0, 0.15).rotateX(0.5), DARK));
  // five pairs of spokes, dished: they fall in from the lip towards the hub, broad behind and narrow in front
  for (let i = 0; i < 5; i++) for (const o of [-1, 1]) {
    const a = (i * PI * 2) / 5, at = (q, x, off) => [x, q * Math.cos(a + o * off), q * Math.sin(a + o * off)];
    list.push(beam([at(0.045, 0.06, 0.32), at(0.14, 0.066, 0.18), at(0.25, 0.098, 0.15)], [1, 0, 0], [0.017, 0.0145, 0.016], [0.02, 0.017, 0.012], C.rim, 5, 1.7, false));
  }
  for (let i = 0; i < 5; i++) list.push(across(0.007, 0.012, 0.079, Math.sin(i * 1.2566) * 0.035, Math.cos(i * 1.2566) * 0.035, DARK, 6));
  return join(list).scale(k, k, k);
}

/** A stitched pad lying flat, w across x and l along z: n soft rolls across it, between two seams of thread. */
function padded(w, l, n, high, rgb) {
  const list = [], xs = [-w / 2, -w / 2 + 0.018, w / 2 - 0.018, w / 2], up = [0.25, 1, 1, 0.25], steps = 3;
  for (let i = 0; i < n; i++) {
    const at = [], tri = [];
    for (let k = 0; k <= steps; k++) xs.forEach((x, j) => at.push(x, high * up[j] * Math.sin((PI * k) / steps) ** 0.7, l * ((i + k / steps) / n - 0.5)));
    for (let k = 0; k < steps; k++) for (let j = 0; j < 3; j++) { const a = k * 4 + j, b = a + 4; tri.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(tri);
    g.computeVertexNormals();
    list.push(part(g, rgb));
  }
  for (const s of [-1, 1]) list.push(part(new THREE.PlaneGeometry(0.005, l * 0.97).rotateX(-PI / 2).translate(s * (w / 2 - 0.021), high + 0.0015, 0), THREAD));
  return join(list);
}

/** A seat facing +z: cushion top at y, its back leaning, with a headrest. */
function seat(x, y, z, wide, tall) {
  const w = wide / 2, lean = 0.2, list = [];
  const back = (g) => g.rotateX(-lean).translate(x, y - 0.02, z - 0.19);
  list.push(part(round(wide, 0.13, 0.5, 0.05, x, y - 0.065, z + 0.03), CLOTH), padded(wide * 0.6, 0.42, 5, 0.022, TAN).translate(x, y - 0.002, z + 0.04));
  for (const s of [-1, 1]) list.push(part(round(0.1, 0.14, 0.46, 0.045, x + s * (w - 0.05), y - 0.03, z + 0.03), LEATHER), part(back(round(0.1, tall * 0.8, 0.13, 0.05, s * (w - 0.04), tall * 0.42, 0.02)), LEATHER));
  list.push(part(back(round(wide * 0.95, tall, 0.11, 0.05, 0, tall / 2, -0.02)), CLOTH), back(padded(wide * 0.58, tall * 0.84, 6, 0.024, TAN).rotateX(PI / 2).translate(0, tall * 0.5, 0.034)));
  list.push(part(back(round(0.26, 0.17, 0.09, 0.04, 0, tall + 0.12, -0.01)), LEATHER));
  for (const s of [-1, 1]) list.push(part(back(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6).translate(s * 0.07, tall + 0.03, -0.01)), STEEL));
  list.push(part(box(wide * 0.8, 0.1, 0.4, x, y - 0.17, z), DARK));
  return list;
}

// where he sits in each: hips at (z, y), and where his feet go
const CABINS = {
  saloon: { hip: [-0.27, 0.5], rear: -1.02, feet: [0.52, 0.36], dash: [0.42, 0.98] },
  suv: { hip: [-0.24, 0.76], rear: -1.12, feet: [0.52, 0.47], dash: [0.44, 1.0] },
  van: { hip: [0.62, 0.86], rear: null, feet: [1.22, 0.5], dash: [1.2, 1.66] },
  hatch: { hip: [-0.24, 0.5], rear: -0.98, feet: [0.5, 0.34], dash: [0.42, 0.9] },
};

/** A net of points at(i, j), rows by columns, smooth all over but for the squares hole(i, j) leaves out; `twice`: seen from the other side. */
function net(rows, cols, at, rgb, hole = null, twice = false) {
  const p = [], tri = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) p.push(...at(i, j));
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
    if (hole?.(i, j)) continue;
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    tri.push(...(twice ? [a, d, b, a, c, d] : [a, b, d, a, d, c]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(tri);
  g.computeVertexNormals();
  return part(g, rgb);
}

// a flatter bonnet than the street's own saloon has, and lamps to suit it
const FLATTER = { top: [[-2.38, 0.9], [-2.2, 1.01], [-1.55, 1.03], [0.95, 0.99], [1.7, 0.965], [2.15, 0.93], [2.4, 0.885]], head: 0.665 };
// The faces of the cars. grille and lamps: how far out from the middle they start and end, in metres across the nose;
// slant: how much the lamps rise outwards; tall: half their height; slats: bars in the grille
const FACES = {
  saloon: { grille: 0.36, lamps: [0.41, 0.98], slant: 0.03, tall: 0.036, slats: 4, r: 0.027 },
  suv: { grille: 0.37, lamps: [0.43, 0.98], slant: 0.025, tall: 0.05, slats: 3, r: 0.037 },
  van: { grille: 0.38, lamps: [0.45, 0.98], slant: 0.02, tall: 0.052, slats: 3, r: 0.038 },
  hatch: { grille: 0.3, lamps: [0.36, 0.98], slant: 0.04, tall: 0.043, slats: 3, r: 0.031 },
};

/**
 * The front of a car, laid over its nose and let into it: a bumper with an intake, a grille with depth, and lamps with
 * lenses, chrome and a strip of daytime light behind clear covers. `skin` is sunk out of the way behind it;
 * normalAt(side, y, z) is how the flanks lie, to run out into them unseen.
 */
function visage(name, def, skin, normalAt) {
  const f = FACES[name], wide = def.wide || 1, [, nose] = def.ends, { floor, head } = def, back = 0.9, oz = nose - back, brow = head + 0.09;
  const arch = def.wheels[1] + def.r + 0.055 + 0.03, out = { body: [], trim: [], lamps: [], glass: [] }, angle = (x) => Math.atan(x * wide / back);
  // the nose as it is, from the middle outwards at a few heights, evened out
  const tris = [], p = skin.attributes.position.array;
  for (let i = 0; i < p.length; i += 9) if (Math.max(p[i + 2], p[i + 5], p[i + 8]) > arch - 0.2 && Math.min(p[i + 1], p[i + 4], p[i + 7]) < brow + 0.05) tris.push(i);
  const far = (a, y) => {
    const dx = Math.sin(a), dz = Math.cos(a);
    let best = 0;
    for (const i of tris) {
      const q = [];
      for (let k = 0; k < 3; k++) {
        const u = i + k * 3, v = i + ((k + 1) % 3) * 3, y0 = p[u + 1] - y, y1 = p[v + 1] - y;
        if (y0 > 0 !== y1 > 0) { const t = y0 / (y0 - y1); q.push(p[u] + (p[v] - p[u]) * t, p[u + 2] + (p[v + 2] - p[u + 2]) * t - oz); }
      }
      if (q.length < 4) continue;
      const s0 = q[0] * dz - q[1] * dx, s1 = q[2] * dz - q[3] * dx;
      if (s0 > 0 === s1 > 0) continue;
      const t = s0 / (s0 - s1), x = q[0] + (q[2] - q[0]) * t, z = q[1] + (q[3] - q[1]) * t;
      best = Math.max(best, x * dx + z * dz);
    }
    return best;
  };
  let end = 1.2;
  while (end > 0.6 && oz + far(end, floor + 0.25) * Math.cos(end) < arch) end -= 0.01;
  const NA = 20, NY = 9, y0 = floor + 0.1, table = Array.from({ length: NY }, (_, i) => Array.from({ length: NA + 1 }, (_, j) => far((j / NA) * end + 0.001, mix(y0, brow, i / (NY - 1)))));
  for (const row of table) for (let pass = 0; pass < 2; pass++) { const was = row.slice(); for (let j = 0; j < NA; j++) row[j] = (was[Math.abs(j - 1)] + 2 * was[j] + was[j + 1]) / 4; }
  const S = (a, y, off) => {
    const u = Math.min(NA - 1e-6, (Math.abs(a) / end) * NA), v = Math.min(NY - 1 - 1e-6, Math.max(0, ((y - y0) / (brow - y0)) * (NY - 1))), j = u | 0, i = v | 0;
    const r = mix(mix(table[i][j], table[i][j + 1], u - j), mix(table[i + 1][j], table[i + 1][j + 1], u - j), v - i) + off;
    return [Math.sin(a) * r, y, oz + Math.cos(a) * r];
  };
  const [l0, l1] = [angle(f.lamps[0]), f.lamps[1] * end - 0.05], ga = angle(f.grille), slant = (a) => f.slant * ease(l0, l1, Math.abs(a));
  const both = (half) => [...half.slice(1).reverse().map((a) => -a), ...half], steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n)), keep = (a) => 1 - 0.75 * ease(end - 0.16, end, Math.abs(a));
  /** A hollow let into the nose between angles a0 and a1 and heights lo(a) and hi(a), its rim at the surface. */
  const tray = (a0, a1, lo, hi, deep, proud, n, rgb, m = 2) => {
    const us = [0, 0.012 / (a1 - a0), ...steps(0, 1, n).slice(1, -1), 1 - 0.012 / (a1 - a0), 1], vs = [0, 0.1, ...steps(0, 1, m).slice(1, -1), 0.9, 1];
    out.trim.push(net(vs.length, us.length, (i, j) => { const a = mix(a0, a1, us[j]), rim = !i || !j || i === vs.length - 1 || j === us.length - 1; return S(a, mix(lo(a), hi(a), vs[i]), proud - (rim ? 0 : deep)); }, rgb));
  };
  const strip = (a0, a1, n, y, off, hw, hd, rgb) => beam(steps(a0, a1, n).map((a) => S(a, typeof y === 'function' ? y(a) : y, off)), [Math.sin((a0 + a1) / 2), 0, Math.cos((a0 + a1) / 2)], hw, hd, rgb, 4);

  // ---- the bumper, with an intake in the middle and a vent at each corner
  const i0 = floor + 0.062, i1 = floor + 0.2, ia = angle(0.46), v0 = angle(0.6), v1 = angle(0.88), top = floor + 0.252;
  const cols = both([...steps(0, ia, 5), ...steps(ia, v0, 1).slice(1), ...steps(v0, v1, 3).slice(1), ...steps(v1, end - 0.012, 4).slice(1), end]);
  const rows = [[floor + 0.004, -0.05], [floor + 0.03, 0.012], [i0, 0.034], [mix(i0, i1, 0.5), 0.04], [i1, 0.036], [top - 0.022, 0.028], [top - 0.006, 0.018], [top, 0.004]];
  const inside = (j, a, b) => { const m = Math.abs((cols[j] + cols[j + 1]) / 2); return m > a && m < b; };
  const lowerPart = net(rows.length, cols.length, (i, j) => S(cols[j], rows[i][0], j % (cols.length - 1) ? rows[i][1] * (rows[i][1] < 0 ? 1 : keep(cols[j])) : -0.03), WHITE, (i, j) => i > 1 && i < 4 && (inside(j, -1, ia) || inside(j, v0, v1)));
  if (def.cargo) out.trim.push(part(lowerPart, C.plastic)); else out.body.push(painted(lowerPart, WHITE, floor - 0.12));
  tray(-ia, ia, () => i0, () => i1, 0.05, 0.036, 8, GAP);
  for (const y of [0.35, 0.7]) out.trim.push(strip(-ia + 0.01, ia - 0.01, 8, mix(i0, i1, y), 0.016, 0.006, 0.01, PLASTIC));
  for (const s of [-1, 1]) {
    tray(...(s > 0 ? [v0, v1] : [-v1, -v0]), () => i0, () => i1, 0.032, 0.036, 3, GAP);
    out.trim.push(strip(s * (v0 + 0.02), s * (v1 - 0.02), 4, mix(i0, i1, 0.34), 0.02, 0.005, 0.006, [0.24, 0.25, 0.27]));
  }
  out.trim.push(net(3, cols.length, (i, j) => S(cols[j], top - 0.003 + i * 0.005, 0.0035 + (i === 1 ? -0.004 : 0)), GAP)); // the joint above it

  // ---- above it: grille and lamps
  const lo = (a) => head - f.tall + slant(a), hi = (a) => head + f.tall + 0.6 * slant(a), g0 = top + 0.03;
  const cols2 = both([...steps(0, ga, 4), l0, ...steps(l0, l1, 6).slice(1), ...steps(l1, end, 2).slice(1)]);
  const rows2 = [() => top + 0.004, () => g0, lo, hi, (a) => mix(hi(a), brow, 0.5), () => brow], proud = [0.004, 0.007, 0.008, 0.008, 0.006, 0.003];
  const at2 = (j) => Math.abs((cols2[j] + cols2[j + 1]) / 2);
  const upperPart = net(6, cols2.length, (i, j) => S(cols2[j], rows2[i](cols2[j]), proud[i] * keep(cols2[j])), WHITE, (i, j) => (i > 0 && i < 3 && at2(j) < ga) || (i === 2 && at2(j) > l0 && at2(j) < l1));
  const un = upperPart.attributes.normal, up = upperPart.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < up.count; i++) {
    const x = up.getX(i), t = ease(end - 0.24, end - 0.03, Math.atan2(Math.abs(x), up.getZ(i) - oz));
    if (t) { v.fromBufferAttribute(un, i).lerp(normalAt(Math.sign(x), up.getY(i), up.getZ(i)), t).normalize(); un.setXYZ(i, v.x, v.y, v.z); }
  }
  out.body.push(upperPart);
  tray(-ga, ga, () => g0, hi, 0.055, 0.008, 8, GAP);
  for (let k = 0; k < f.slats; k++) out.trim.push(strip(-ga + 0.008, ga - 0.008, 8, mix(g0, head + f.tall, (k + 0.6) / (f.slats + 0.2)), -0.014, 0.0055, 0.012, [0.26, 0.27, 0.29]));
  out.trim.push(strip(-ga - 0.004, ga + 0.004, 8, head + f.tall, 0.01, 0.0055, 0.005, C.chrome), strip(-ga - 0.004, ga + 0.004, 8, g0, 0.01, 0.005, 0.005, C.chrome));
  for (const s of [-1, 1]) out.trim.push(beam([g0, head + f.tall].map((y) => S(s * ga, y, 0.01)), [0, 0, 1], 0.005, 0.005, C.chrome, 6));
  for (const s of [-1, 1]) {
    const L = (t, v, off) => { const a = s * mix(l0, l1, t); return S(a, mix(lo(a), hi(a), v), 0.008 + off); };
    const sheet = (t0, t1, n, v0, v1, off, rgb) => net(2, n + 1, (i, j) => L(mix(t0, t1, j / n), i ? v1 : v0, off), rgb, null, s < 0);
    tray(...(s > 0 ? [l0, l1] : [-l1, -l0]), lo, hi, 0.045, 0.008, 7, [0.012, 0.013, 0.016]);
    const day = [1.55, 1.62, 1.75], blade = sheet(0.09, 0.97, 7, 0.6, 0.7, -0.016, C.chrome);
    out.lamps.push(sheet(0.03, 0.97, 8, 0.78, 0.93, -0.008, day), sheet(0.03, 0.065, 1, 0.14, 0.78, -0.008, day), sheet(0.84, 0.97, 2, 0.2, 0.5, -0.014, [0.62, 0.24, 0.02]));
    out.trim.push(blade);
    for (const t of [0.27, 0.6]) {
      const at = L(t, 0.36, -0.036), a = s * mix(l0, l1, t), { r } = f, lay = (g) => g.rotateY(a).translate(...at);
      const lens = part(new THREE.SphereGeometry(r, 12, 4, 0, PI * 2, 0, 1.25).rotateX(PI / 2).scale(1, 1, 0.75), C.head), q = lens.attributes.position, k = lens.attributes.color;
      for (let v = 0; v < q.count; v++) { const d = Math.hypot(q.getX(v), q.getY(v)) / r; if (d > 0.45) k.setXYZ(v, ...(d > 0.8 ? [0.05, 0.065, 0.09] : [0.34, 0.4, 0.5])); }
      out.lamps.push(lay(lens));
      out.trim.push(part(lay(lathe([[r * 1.3, 0.012], [r * 1.18, 0.02], [r * 0.98, 0.004]], 14).rotateX(PI / 2)), C.chrome));
    }
    out.glass.push(net(2, 9, (i, j) => L(j / 8, i, 0.003), WHITE, null, s < 0));
  }

  // what is behind it steps back
  for (let i = 0; i < p.length; i += 3) {
    const a = Math.atan2(Math.abs(p[i]), p[i + 2] - oz);
    if (p[i + 2] > arch - 0.03 && p[i + 1] < floor + 0.11 && a > end - 0.2) { p[i + 1] = floor + 0.11; p[i] *= 0.93; }
    if (p[i + 2] < arch - 0.05 || a > end || p[i + 1] > brow) continue;
    const by = 0.075 * ease(brow, brow - 0.05, p[i + 1]) * ease(end, end - 0.12, a);
    p[i] -= Math.sign(p[i]) * Math.sin(a) * by; p[i + 2] -= Math.cos(a) * by;
  }
  return { ...out, S, brow, end };
}

/** A bonnet with two soft creases, a little proud of the metal, and the dark gap round it. `half(z)`: its breadth. */
function bonnet(skin, z0, z1, half) {
  const us = [0, 0.2, 0.44, 0.54, 0.6, 0.66, 0.74, 0.88, 0.985, 1], cols = [...us.slice(1).reverse().map((u) => -u), ...us], rs = [0, 0.015, 0.12, 0.25, 0.38, 0.51, 0.64, 0.76, 0.86, 0.93, 0.985, 1];
  const near = pull(skin, (_x, y, z) => z > z0 - 0.3 && y > 0.55)[1], where = (r, u) => { const e = z1(0) - 0, z = mix(z0, e, r), x = u * half(z); return [x, mix(z0, z1(x), r)]; };
  let ys = rs.map((r) => us.map((u) => { const [x, z] = where(r, u); return reach(near, 1, x, z); }));
  for (let pass = 0; pass < 2; pass++) ys = ys.map((row, i) => row.map((y, j) => (i && j < us.length - 1 && i < rs.length - 1 ? (2 * y + ys[i - 1][j] + ys[i + 1][j] + row[Math.abs(j - 1)] + row[j + 1]) / 6 : y)));
  const lid = net(rs.length, cols.length, (i, j) => {
    const u = cols[j], [x, z] = where(rs[i], u), k = Math.abs(j - us.length + 1), rim = !i || i === rs.length - 1 || k === us.length - 1;
    return [x, ys[i][k] + (rim ? -0.004 : 0.012 + 0.011 * ease(0.68, 0.52, Math.abs(u)) * ease(0, 0.2, rs[i]) * ease(1.02, 0.8, rs[i])), z];
  }, WHITE, null, true);
  const edge = (list) => beam(list.map(([r, u]) => { const [x, z] = where(r, u); return [x * 1.004, reach(near, 1, x, z) + 0.007, z + (r === 1 ? 0.003 : r === 0 ? -0.003 : 0)]; }), [0, 1, 0.2], 0.0045, 0.006, GAP, 4);
  return { lid, gaps: [edge(cols.map((u) => [1, u])), edge(cols.map((u) => [0, u])), ...[-1, 1].map((s) => edge(rs.flatMap((r, i) => (i ? [[(r + rs[i - 1]) / 2, s], [r, s]] : [[r, s]]))))] };
}

function openCar(type) {
  const name = Object.keys(CARS)[type], def = name === 'saloon' ? { ...CARS.saloon, ...FLATTER } : CARS[name], cab = CABINS[name], wide = def.wide || 1;
  const parts = carParts(def, true), [g0, g1] = def.glass.z, first = def.glass.roof[0];
  const level = (line, z) => { let i = 1; while (i < line.length - 1 && line[i][0] < z) i++; const [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))); };
  const belt = (z) => level(def.top, z) - 0.02, [stern, nose] = def.ends;
  const from = def.cargo ? first[0] + 0.04 : g0 + 0.16, to = g1 - 0.1, mid = belt((from + to) / 2), in1 = 0.8 * wide;
  // the driver's door: from behind the front arch to the middle pillar, and clear of the sill
  const zf = def.seams[0], zb = def.cargo ? first[0] + 0.08 : def.seams[1], front = Math.min(zf, def.wheels[1] - def.r - 0.07), sill = def.floor + 0.135;
  const hole = [-1.3, -in1, sill, mid + 0.06, zb, front];
  // what the street's own car draws broadly goes first: its seams, handles and plates; and the flares, which stay when the door opens
  const arc = def.r + 0.055, grow = def.clad ? 0.02 : 0, rings = [arc - 0.014, arc - 0.006, arc + 0.038 + grow, arc + 0.095 + grow], ring = arc + (def.clad ? 0.05 : 0.03);
  const flared = (x, y, z) => Math.abs(x) > 0.8 * wide && def.wheels.some((w) => { const d = Math.hypot(y - def.r, z - w); return rings.some((q) => Math.abs(q - d) < 5e-4); });
  const lid = belt(stern) + 0.02 - 0.111;
  // of the street car's own shape its lower body, bumpers and load space are kept; glasshouse, mirrors and arches are made anew
  const { keep: metal } = sorted(parts.body, (low, high) => {
    if (low[2] > nose - 0.8 && high[1] < def.floor + 0.26) return 'drop'; // the front bumper
    if (high[2] - low[2] > 1.5 && low[1] < belt(low[2])) return 'keep';
    return low[1] > belt((low[2] + high[2]) / 2) - 0.06 && !(def.cargo && high[2] < 0.24) && !(high[1] - low[1] < 0.1 && high[1] < belt(low[2])) && !(high[0] - low[0] > 1 && low[1] < belt(low[2])) ? 'drop' : 'keep';
  });
  // more corners in it, for the light and for dents, and the wheel openings drawn out to true circles
  const onArc = (q) => def.wheels.find((w) => Math.abs(Math.hypot(q[1] - def.r, q[2] - w) - arc) < 0.004);
  let skinned = refine(metal, (a, b) => {
    const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (l < 0.08 || (Math.abs(a[0] - b[0]) > 0.9 && a[1] < mid - 0.1)) return false;
    return (Math.abs(a[0] - b[0]) < 0.02 && onArc(a) !== undefined && onArc(a) === onArc(b));
  }, (m, a, b) => {
    const w = Math.abs(a[0] - b[0]) < 0.02 ? onArc(a) : undefined;
    if (w === undefined || w !== onArc(b)) return;
    const k = arc / Math.hypot(m[1] - def.r, m[2] - w);
    m[1] = def.r + (m[1] - def.r) * k; m[2] = w + (m[2] - w) * k;
  }, 3);
  // Round the wheels the street's metal is tucked in on coarse steps. Lay it back on the plain curve of the flank, for a lip of its own.
  const round4 = (d, r) => { const t = Math.min(1, Math.max(0, 1 - d / r)); return 1 - Math.sqrt(Math.max(0, 1 - t * t)); };
  const flankX = (y, z) => {
    const t = Math.abs(2 * z - stern - nose) / (nose - stern), d = Math.min(z - stern, nose - z), w = 1.022 * wide * (1 - 0.06 * t ** 4) * (1 - 0.17 * round4(d, 0.42)), top = level(def.top, z) - 0.08 * round4(d, 0.3), f = def.floor;
    const line = [[f, 0.9], [f + 0.05, 0.975], [f + (top - f) * 0.52, 1], [top - 0.14, 0.982], [top - 0.07, 0.952], [top - 0.018, 0.895], [top + 0.012, 0.73]];
    let i = 1;
    while (i < line.length - 1 && line[i][0] < y) i++;
    return w * mix(line[i - 1][1], line[i][1], Math.min(1, Math.max(0, (y - line[i - 1][0]) / (line[i][0] - line[i - 1][0]))));
  };
  const inWell = (x, y, z) => def.wheels.some((w) => Math.hypot(y - def.r, z - w) < arc + 0.012) && y > def.floor + 0.12;
  skinned = pull(skinned, inWell)[0]; // the lining below does for the inside of the openings
  const flanks = skinned.attributes, pa = flanks.position.array, na = flanks.normal.array, ka = flanks.color.array;
  for (let k = 0; k < pa.length; k += 3) {
    const y = pa[k + 1], z = pa[k + 2], w = def.wheels.find((q) => Math.abs(z - q) < arc + 0.03);
    if (Math.abs(pa[k]) < 0.84 * wide && y < def.r + arc + 0.02 && def.wheels.some((q) => Math.abs(z - q) < arc + 0.2)) ka[k] = ka[k + 1] = ka[k + 2] = 0.012; // inside the wheel house
    if (w === undefined || Math.abs(pa[k]) < 0.84 * wide || Math.hypot(y - def.r, z - w) < arc - 0.01) continue;
    const top = level(def.top, z), s = Math.sign(pa[k]), x = flankX(y, z);
    if (y > top - 0.025 || Math.abs(x - Math.abs(pa[k])) > 0.14) continue;
    const dy = (flankX(y + 0.04, z) - flankX(y - 0.04, z)) / 0.08, dz = (flankX(y, z + 0.04) - flankX(y, z - 0.04)) / 0.08, l = Math.hypot(1, dy, dz), t = Math.min(1, Math.max(0, (y - def.floor) / 0.45));
    pa[k] = s * x; na[k] = s / l; na[k + 1] = -dy / l; na[k + 2] = -dz / l;
    ka[k] = ka[k + 1] = ka[k + 2] = 0.2 + 0.8 * t * (2 - t);
  }
  for (let k = 0; k < ka.length; k++) if (ka[k] > 0.1) ka[k] = 0.4 + 0.6 * ka[k]; // less grey towards the sill than on the street's cars
  for (let k = 0; k < pa.length; k += 9) { // the floor over and beside the wheels is black
    if (Math.max(pa[k], pa[k + 3], pa[k + 6]) * Math.min(pa[k], pa[k + 3], pa[k + 6]) > -0.04 || Math.max(pa[k + 1], pa[k + 4], pa[k + 7]) > def.r + arc + 0.02 || !def.wheels.some((q) => Math.abs((pa[k + 2] + pa[k + 5] + pa[k + 8]) / 3 - q) < arc + 0.2)) continue;
    for (let v = 0; v < 9; v++) ka[k + v] = 0.012;
  }
  const front4 = visage(name, def, skinned, (s, y, z) => { const dy = (flankX(y + 0.04, z) - flankX(y - 0.04, z)) / 0.08, dz = (flankX(y, z + 0.04) - flankX(y, z - 0.04)) / 0.08; return new THREE.Vector3(s, -dy, -dz).normalize(); });
  const peak = Math.max(...def.glass.roof.map((q) => q[1])), [last1, lastY] = def.glass.roof[def.glass.roof.length - 1];
  let { keep: fittings } = sorted(parts.trim, (low, high, cr, cg) => {
    if (high[0] - low[0] > 1.25 && high[0] - low[0] < 1.35 && Math.abs(high[2] - low[2] - 2 * def.r) < 0.01) return 'drop'; // blocks in the wheel houses, that a turned wheel would stick in
    if (low[2] > nose - 0.8 && high[1] < def.head + 0.14 && ![C.plate, C.stripe].some((tone) => Math.abs(tone[1] - cg) < 1e-5)) return 'drop'; // grille, intake and lamps' rims
    const y = (low[1] + high[1]) / 2, z = (low[2] + high[2]) / 2, side = Math.min(Math.abs(low[0]), Math.abs(high[0])) > 0.8 * wide;
    if (low[1] > peak + 0.015) return 'drop'; // roof bars
    if (cg > 0.3 && high[2] - low[2] > 0.5 && low[1] > belt(z) - 0.05 && Math.min(Math.abs(low[0]), Math.abs(high[0])) > 0.7 * wide) return 'drop'; // the strip at the waist
    if (side && Math.abs(z - g1 + 0.24) < 0.14 && y > belt(z) - 0.02 && high[2] - low[2] < 0.3) return 'drop'; // mirrors
    if (z < stern + 0.3 && high[1] < def.floor + 0.09 && cg > 0.3) return 'drop'; // exhaust
    return 'keep';
  });
  fittings = refine(fittings, (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.24 && (Math.max(a[2], b[2]) > nose - 0.5 || Math.min(a[2], b[2]) < stern + 0.5), null, 2);
  let [body] = pull(pull(skinned, (x, y, z) => (Math.abs(x) > 0.6 * wide && y < mid && def.seams.some((q) => Math.abs(z - q) < 0.0085)) || (z < stern + 0.4 && Math.abs(y - lid) < 0.0075))[0], flared);
  let [trim] = pull(pull(fittings, (x, y, z) => Math.abs(x) > 0.8 * wide && def.seams.slice(1).some((q) => Math.abs(z - q - 0.16) < 0.08 && Math.abs(y - belt(q) + 0.14) < 0.02))[0], flared);
  let boards;
  [trim, boards] = pull(trim, (x, y, z, ...rgb) => [C.plate, C.stripe].some((tone) => tone.every((v, i) => Math.abs(v - rgb[i]) < 1e-5)));
  // the deck the glasshouse stands on goes, to look down into the cabin
  [body] = cut(body, [-in1, in1, mid - 0.14, mid + 0.1, from, to], (x, y) => y > 0.6);

  // crisp shut lines: doors, bonnet, and boot or tailgate
  const lines = [], line = (n, d, ...rest) => { const made = shut(body, n, d, ...rest); lines.push(...made); return made; }, foot = def.floor + 0.255;
  for (const s of [-1, 1]) {
    const flank = (low, high) => [s > 0 ? 0.7 * wide : -1.2, s > 0 ? 1.2 : -0.7 * wide, low, high, -9, 9], behind = def.seams[2] - def.wheels[0];
    line([0, 0, 1], front + 0.0038, flank(sill, mid + 0.008)); // on the wing's side, so that it does not swing with the door
    line([0, 0, 1], zb, flank(sill, mid + 0.015));
    line([0, 0, 1], def.seams[2], flank(behind < ring ? def.r + Math.sqrt(ring * ring - behind * behind) : sill, belt(def.seams[2]) + 0.005));
  }
  let hood = null;
  const cowl = g1 + 0.03, wideAt = 0.78 * wide, narrow = 0.62 * wide, m = (wideAt - narrow) / (nose - cowl), brow = def.head + 0.09;
  let lip = narrow;
  if (name === 'saloon') {
    const tip = reach(body, 2, 0, brow + 0.012) - 0.012, side = reach(body, 2, 0.6, brow + 0.012) - 0.012;
    hood = bonnet(body, cowl, (x) => tip - (tip - side) * (Math.abs(x) / 0.6) ** 2.4, (z) => wideAt - m * (z - cowl));
  } else for (const s of [-1, 1]) for (const g of line([s, 0, m], wideAt + m * cowl, [s > 0 ? 0 : -1.2, s > 0 ? 1.2 : 0, brow, 2, cowl, nose])) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < brow + 0.01) lip = Math.abs(p.getX(i));
  }
  if (!hood) line([0, 0, 1], cowl, [-wideAt, wideAt, mid - 0.2, 2, cowl - 0.1, cowl + 0.1], (x, y) => y > 0.5);
  if (!hood) line([0, 1, 0], brow, [-lip, lip, 0, 2, nose - 0.7, nose + 0.1]);
  const gate = (def.tall ? 0.7 : 0.68) * wide;
  for (const x of def.cargo ? [-gate, 0, gate] : [-gate, gate]) line([1, 0, 0], x + 1e-4, [-1.2, 1.2, foot, def.cargo ? 1.13 : 2, stern - 0.1, def.tall ? stern + 0.35 : g0 - 0.02], def.tall ? (_x, _y, z) => z < -0.3 : null);
  line([0, 1, 0], foot, [-gate, gate, 0, 2, stern - 0.1, stern + 0.5], (_x, _y, z) => z < -0.3);

  // door handles: a bar standing off a dark hollow
  const pulls = [], pulls2 = [], list0 = [], W1 = 1.01;
  for (const s of [-1, 1]) for (const q of [zb, def.seams[2]]) {
    const y = belt(q) - 0.14, z = q + 0.17, x = reach(body, 0, y, z, s), slope = Math.atan2(reach(body, 0, y - 0.02, z, s) - reach(body, 0, y + 0.02, z, s), 0.04);
    lines.push(part(new THREE.CircleGeometry(1, 12).scale(0.062, 0.026, 1).rotateY((s * PI) / 2).rotateZ(slope).translate(x + s * 0.003, y, z), GAP));
    pulls.push(sweep([[y, z - 0.1, 0.012, 0.009], [y + 0.003, z - 0.06, 0.009, 0.012], [y + 0.003, z + 0.06, 0.009, 0.012], [y, z + 0.1, 0.012, 0.009]], 6, WHITE, null, x + s * 0.017));
  }
  // ---- the glasshouse, on one leaning, curving surface: how far out its sides are at a height, and the line of the roof
  const X = (y, z) => (0.915 - 0.187 * Math.max(0, (y - belt(z)) / (peak - belt(z))) ** 1.25) * wide;
  const ridge = (z) => { const R = def.glass.roof; let i = 1; while (i < R.length - 1 && R[i][0] < z) i++; const t = Math.min(1, Math.max(0, (z - R[i - 1][0]) / (R[i][0] - R[i - 1][0]))); return mix(R[i - 1][1], R[i][1], t) + 0.012 * Math.sin(PI * t); };
  const eave = (z) => ridge(z) - 0.045, unit = (v) => Math.min(1, Math.max(0, v)), aft = def.cargo ? 0 : 0.08;
  const bow = (v, z) => z + (v / (0.9 * wide)) ** 2 * (aft * unit((first[0] + 0.35 - z) / (first[0] + 0.35 - g0)) - 0.1 * unit((z - last1 + 0.35) / (g1 - last1 + 0.35)));
  const over = (w) => 0.095 * Math.max(0, 1 - Math.abs(w) ** 3) ** 0.6; // how the roof is rolled over from edge to edge
  const core = [0, mid, (g0 + g1) / 2];
  // the two screens: r from the scuttle up to the roof, c from side to side
  const screen = (base, top) => (u, c) => {
    const w = c * 2 - 1, z = mix(base, top, u), ye = mix(belt(base) - 0.005, eave(top), u) + 0.02 * Math.sin(PI * u), x = w * X(ye, z);
    return [x, ye + mix(0.05 * (1 - w * w), over(w) - 0.006, u), bow(x, z)];
  };
  const wind = screen(g1, last1 + 0.012), back = def.cargo ? null : screen(g0, first[0] - 0.012);
  const roofAt = (u, c) => { const z = mix(first[0], last1, u), w = Math.sin((c - 0.5) * PI), x = w * (X(eave(z), z) + 0.004); return [x, eave(z) + over(w), bow(x, z)]; };
  const upper = [patch(roofAt, [0, 1], [0, 1], 8, 16, WHITE, core)], seals = [], glazed = [], doorSeals = [], doorGlazed = [], doorShell = [];
  /** One window: its pane, and the black rubber all round it. h and w are its size, for the rubber's breadth. */
  const window = (map, h, w, nr, nc, shade, sheet, rubber, edge = 0.016) => {
    const er = edge / h, ec = edge / w;
    sheet.push(patch(map, [0, 1], [0, 1], nr, nc, (u) => [mix(0.014, 0.03, u), mix(0.02, 0.042, u), mix(0.026, 0.055, u), shade], core, 0.001));
    for (const [rs, cs] of [[[0, er], [0, 1]], [[1 - er, 1], [0, 1]]]) rubber.push(patch(map, rs, cs, 1, nc * 2, GAP, core, 0.004));
    for (const cs of [[0, ec], [1 - ec, 1]]) rubber.push(patch(map, [0, 1], cs, nr * 2, 1, GAP, core, 0.004));
  };
  window(wind, 0.8, 1.6 * wide, 6, 12, 0.42, glazed, seals, 0.022);
  seals.push(beam(Array.from({ length: 11 }, (_, i) => { const [x, y, z] = wind(0, i / 10); return [x * 1.004, y + 0.008, z + 0.012]; }), [0, 1, 0.5], [0.012, ...Array(9).fill(0.034), 0.012], 0.013, DARK, 6));
  // the roof's front edge, rolled down on to the rubber of the screen
  upper.push(beam(Array.from({ length: 9 }, (_, i) => { const [x, y, z] = roofAt(1, i / 8); return [x, y - 0.003, z + 0.004]; }), [0, 1, 0.35], 0.016, 0.007, WHITE, 4));
  if (back) window(back, 0.7, 1.6 * wide, 5, 12, 0.6, glazed, seals, 0.024);
  const panes = { nose: [wind, 0.8, 1.6 * wide] };
  if (back) panes.tail = [back, 0.7, 1.6 * wide];
  // the sides, each between two edges: an edge gives [z, y] for r from the waist to the roof
  const upright = (z) => (u) => [z, mix(belt(z) + 0.004, eave(z), u)], alongFront = (u) => { const p = wind(u, 1); return [p[2], p[1]]; }, alongBack = back && ((u) => { const p = back(u, 1); return [p[2], p[1]]; });
  const between = (s, a, b) => (u, c) => { const p = a(u), q = b(u), z = mix(p[0], q[0], c), y = mix(p[1], q[1], c) + u * (ridge(z) - mix(ridge(p[0]), ridge(q[0]), c)); return [s * X(y, z), y, z]; };
  let sunk;
  const thick = 0.034, jamb = def.cargo ? 0.022 : 0.045, split = front + 0.012;
  const doorFront = (u) => { const [z, y] = alongFront(u); return [Math.min(z - thick, front - 0.012), y]; };
  let rise = 0;
  while (rise < 1 && alongFront(rise)[0] - thick > split + 0.01) rise += 0.02; // where the pillar passes over the front of the door
  const quarter = (u) => [mix(g0 + 0.04 + def.quarter, first[0] + def.quarter * 0.45, u), mix(belt(g0 + 0.2) + 0.004, eave(first[0] + def.quarter * 0.45), u)];
  for (const s of [-1, 1]) {
    const his = s < 0, side = [s, 0.25, 0], line3 = (edge, from, to, n, dz = 0) => Array.from({ length: n + 1 }, (_, i) => { const [z, y] = edge(mix(from, to, i / n)); return [s * X(y, z), y, z + dz]; });
    const beside = between(s, upright(zb + jamb), doorFront);
    window(beside, 0.42, front - zb, 5, 6, 0.6, his ? doorGlazed : glazed, his ? doorSeals : seals);
    if (his) sunk = patch(beside, [0, 0], [0, 1], 5, 6, GAP, core).translate(0.006, -0.02, 0); // the same corners, all down at the waist
    if (rise > 0.12) {
      window((u, c) => between(s, (v) => [split, alongFront(v)[1]], (v) => [alongFront(v)[0] - thick, alongFront(v)[1]])(u * rise, c), 0.42 * rise, 0.34, 3, 3, 0.55, glazed, seals, 0.012);
    }
    // a thin bright strip at the waist, that stops short of the pillars
    const waist = (z0, z1) => beam([0, 0.33, 0.67, 1].map((t) => { const z = mix(z0, z1, t), y = belt(z) + 0.001; return [s * (X(y, z) + 0.005), y, z]; }), side, 0.006, 0.006, C.chrome, 4);
    (his ? doorSeals : seals).push(waist(zb + 0.012, front - 0.014));
    if (alongFront(0)[0] - thick - 0.05 > split + 0.03) seals.push(waist(split + 0.004, alongFront(0)[0] - thick - 0.05));
    if (!def.cargo) seals.push(waist(quarter(0)[0] + 0.02, zb - 0.012));
    // windscreen pillar: slim, rounded, its foot sunk in the wing; the roof's edge; the black middle pillar
    const foot = alongFront(0), run = line3(alongFront, 0, 0.975, 6, -thick / 2);
    run.unshift([s * (0.918 * wide), foot[1] - 0.03, foot[0] + 0.012]);
    for (const back of [0.03, 0.12]) { const z = last1 - back, y = eave(z), x = X(y, z); run.push([s * (x - 0.002 - back * 0.14), y + 0.006 - back * 0.14, bow(x, z)]); } // on round the corner, along the edge of the roof
    upper.push(beam(run, [s, 0.45, 0.35], [0.022, 0.029, 0.029, 0.028, 0.027, 0.026, 0.025, 0.024, 0.022, 0.012], [...Array(8).fill(0.014), 0.012, 0.004], WHITE));
    const eaves = Array.from({ length: 6 }, (_, i) => { const z = mix(first[0] + 0.01, last1 + 0.005, i / 5); return [s * (X(eave(z), z) - 0.006), eave(z) + 0.002, bow(X(eave(z), z), z)]; });
    upper.push(beam(eaves, side, 0.014, 0.012, WHITE, 6));
    list0.push(beam(eaves.map(([a, b, c]) => [a - s * 0.03, b - 0.012, c]), side, 0.034, 0.014, linear(0x6f6a62), 6));
    if (!def.cargo) {
      seals.push(patch(between(s, upright(zb - jamb), upright(zb + jamb)), [0, 1], [0, 1], 4, 1, GAP, core, 0.0015));
      list0.push(beam(line3(upright(zb), -0.04, 1.03, 4).map(([a, b, c]) => [a - s * 0.026, b, c]), [s, 0, 0], [0.06, 0.042, 0.034, 0.034, 0.05], 0.018, linear(0x6f6a62), 6));
      const mids = def.pillars.slice(1);
      const behind = between(s, mids.length ? upright(mids[0] + 0.026) : quarter, upright(zb - jamb));
      panes[s > 0 ? 'left' : 'right'] = [behind, 0.42, 0.7];
      window(behind, 0.42, 0.7, 5, 6, 0.86, glazed, seals);
      for (const z of mids) {
        upper.push(beam(line3(upright(z), -0.05, 1, 3), side, [0.03, 0.028, 0.026, 0.024], 0.01, WHITE, 6));
        window(between(s, quarter, upright(z - 0.026)), 0.42, 0.5, 4, 4, 0.88, glazed, seals);
      }
      // the rear pillar, one panel with the roof, lined inside
      const tail = between(s, alongBack, quarter);
      upper.push(patch(tail, [-0.04, 1], [0, 1], 5, 4, WHITE, core, 0.002), beam([[s * 0.915 * wide, belt(g0) - 0.03, alongBack(0)[0]], ...line3(alongBack, 0, 1, 5, 0.008)], [s, 0.3, -0.5], 0.014, 0.01, WHITE, 6));
      list0.push(patch(tail, [0, 1], [0, 1], 3, 1, PLASTIC, core, 0.02, true));
    }
    // mirrors: a rounded shell on a stalk, with bright glass; his is on the door
    const mz = front - 0.1, my = belt(mz) + 0.105, mx = s * (X(my, mz) + 0.135), pod = new THREE.SphereGeometry(1, 12, 12), p = pod.attributes.position;
    const square = (v, k) => Math.sign(v) * Math.abs(v) ** k;
    for (let i = 0; i < p.count; i++) { const v = square(p.getY(i), 0.72); p.setXYZ(i, square(p.getX(i), 0.7) * (0.1 + 0.01 * v), v * 0.066, Math.max(-0.022, p.getZ(i) * 0.078)); }
    pod.computeVertexNormals();
    const shell = part(pod.toNonIndexed().translate(mx, my, mz), WHITE), sp = shell.attributes.position, sk = shell.attributes.color;
    for (let i = 0; i < sp.count; i += 3) if ((sp.getY(i) + sp.getY(i + 1) + sp.getY(i + 2)) / 3 < my - 0.026) for (let v = i; v < i + 3; v++) sk.setXYZ(v, 0.012, 0.012, 0.014);
    (his ? doorShell : upper).push(shell);
    const flat = (k, z, rgb) => {
      const g = new THREE.CircleGeometry(1, 24), q = g.attributes.position;
      for (let i = 1; i < q.count; i++) { const v = square(q.getY(i), 0.72); q.setXYZ(i, square(q.getX(i), 0.7) * (0.1 + 0.01 * v) * k, v * 0.066 * k, 0); }
      return part(g.rotateY(PI).rotateX(0.05).translate(mx, my, mz + z), rgb);
    };
    (his ? doorSeals : seals).push(flat(0.97, -0.024, GAP), flat(0.86, -0.0265, [0.6, 0.66, 0.74]), beam([[s * (X(my, mz) - 0.015), belt(mz) + 0.03, mz + 0.02], [s * (X(my, mz) + 0.03), belt(mz) + 0.05, mz + 0.022], [mx - s * 0.03, my - 0.035, mz + 0.02]], [0, 1, 0.2], [0.032, 0.026, 0.022], 0.012, GAP, 6));
  }
  // his window's frame, that goes with the door
  const frameEdge = (edge, dz) => Array.from({ length: 7 }, (_, i) => { const [z, y] = edge(i / 6); return [-(X(y, z) - 0.012), y, z + dz]; });
  doorSeals.push(beam(frameEdge(doorFront, -0.008), [-1, 0, 0], 0.011, 0.012, DARK, 6), beam(frameEdge(upright(zb + jamb), 0.008), [-1, 0, 0], 0.011, 0.012, DARK, 6), beam([0, 0.33, 0.67, 1].map((t) => { const a = doorFront(1), z = mix(zb + jamb, a[0], t), y = eave(z) - 0.006; return [-(X(y, z) - 0.012), y, z]; }), [-1, 0.2, 0], 0.01, 0.012, DARK, 6));

  // ---- the wheel arches: a low lip that swells out of the flank and fades back into it, and a dark liner
  const arches = [];
  for (const s of [-1, 1]) for (const w of def.wheels) {
    const n = 24, dip = Math.asin(Math.min(0.9, (def.r - def.floor - 0.1) / arc)), broad = def.clad ? 0.05 : 0.026, bold = def.clad ? 0.022 : 0.015;
    const on = (a, q) => flankX(def.r + Math.sin(a) * q, w + Math.cos(a) * q), place = (a, x, q) => [s * x, def.r + Math.sin(a) * q, w + Math.cos(a) * q], turn = (i) => mix(-dip, PI + dip, i / n);
    const inner = (a) => arc - 0.012 - 0.022 * Math.max(0, Math.sin(a)), base = (a) => on(a, arc + 0.01);
    // a flat rim with a rounded edge that stands off the flank, and black, apart from it, what turns in behind
    const rim = [(a) => [base(a) + bold * 0.7, inner(a)], (a) => [base(a) + bold, inner(a) + 0.005], (a) => [on(a, arc + broad) + bold * 0.85, arc + broad], (a) => [on(a, arc + broad + 0.005) + bold * 0.5, arc + broad + 0.005], (a) => [on(a, arc + broad + 0.007) - 0.004, arc + broad + 0.007]];
    const lipped = net(n + 1, rim.length, (i, j) => { const a = turn(i); return place(a, ...rim[j](a)); }, def.clad ? C.plastic : WHITE, null, s > 0);
    if (def.clad) arches.push(lipped); else pulls2.push(lipped);
    arches.push(net(n + 1, 2, (i, j) => { const a = turn(i); return j ? place(a, base(a) + bold * 0.7, inner(a)) : place(a, Math.min(base(a) - 0.12, W1 * wide - 0.18), arc - 0.006); }, GAP, null, s > 0));
    for (const way of [true, false]) arches.push(patch((u, c) => { const a = mix(-dip - 0.2, PI + dip + 0.2, c), q = arc - (way ? 0.002 : 0); return [s * mix(0, W1 * wide - 0.14, u), def.r + Math.sin(a) * q, w + Math.cos(a) * q]; }, [0, 1], [0, 1], 1, way ? 20 : 12, GAP, [0, def.r, w], 0, way));
    const wall = new THREE.CircleGeometry(arc, 24).rotateY((s * PI) / 2).translate(s * 0.27 * wide, def.r, w), wp = wall.attributes.position; // the inner wall, down to the floor
    for (let i = 0; i < wp.count; i++) wp.setY(i, Math.max(def.floor + 0.02, wp.getY(i)));
    arches.push(part(wall, GAP));
  }
  body = join([body, ...pulls, ...(hood ? [hood.lid] : []), ...front4.body]);
  trim = join([trim, ...lines, ...(hood ? hood.gaps : []), ...front4.trim]);

  // the driver's door, cut out along its seams, and his window, which is down
  const door = { body: null, trim: null }, skin = -(in1 - 0.02);
  [body, door.body] = cut(body, hole);
  [trim, door.trim] = cut(trim, hole);
  const edges = (geo, k) => [...hem(geo, 2, zb, skin, -k, k > 0 ? [0.62, 0.62, 0.62] : [0.3, 0.3, 0.3]), ...hem(geo, 2, front, skin, k, k > 0 ? [0.62, 0.62, 0.62] : [0.3, 0.3, 0.3])];
  // behind the hinge, in body colour, for the wedge that opens there as the door swings
  pulls2.push(net(6, 2, (i, j) => { const y = belt(front) - 0.3 + i * 0.062, z = front - 0.075 + j * 0.08; return [-(flankX(y, z) - 0.014), y, z]; }, WHITE));
  const step = hem(door.body, 1, sill, skin, 1, [0.35, 0.35, 0.35]);
  body = join([body, ...edges(door.body, -1), ...step, ...pulls2, ...upper]);
  door.body = join([door.body, ...edges(door.body, 1), ...hem(door.body, 1, sill, skin, -1, [0.4, 0.4, 0.4]), ...doorShell]);
  trim = join([trim, ...arches, ...seals]);
  door.trim = join([...(door.trim ? [door.trim] : []), ...doorSeals]);
  // the van's rear doors keep the street's glass
  const ports = def.cargo && sorted(parts.glass, (low, high) => (high[2] < stern + 0.1 ? 'port' : 'drop')).port;
  if (ports) { const n = ports.attributes.position.count; ports.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => [0.06, 0.08, 0.1, 0.92][i % 4]), 4)); glazed.push(ports); }
  const boardAt = [1, -1].map((s) => { let z = 0, y = 0; const p = boards.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) * s > z * s) { z = p.getZ(i); y = p.getY(i); } return [s, z - s * 0.004, y > (def.floor + def.tail) / 2 ? def.tail - 0.01 : def.floor + 0.135]; });
  boardAt[0][1] = nose - 0.15; // found again below, on the new bumper

  if (name === 'saloon') {
    const run = (z, w, up) => Array.from({ length: 9 }, (_, i) => { const x = mix(-w, w, i / 8), at = z - 0.05 * (1 - (x / w) ** 2); return [x, reach(body, 1, x, at) + up, at]; });
    const lip = beam(run(stern + 0.2, 0.7, 0.014), [0, 1, 0.3], [0.012, ...Array(7).fill(0.034), 0.012], [0.004, ...Array(7).fill(0.026), 0.004], WHITE, 8), y = def.tail + 0.085;
    list0.push(beam(run(stern + 0.155, 0.68, 0.003), [0, 1, 0], 0.01, 0.004, GAP, 4), beam(Array.from({ length: 7 }, (_, i) => { const x = mix(-0.34, 0.34, i / 6); return [x, y, reach(body, 2, x, y, -1) - 0.006]; }), [0, 0, -1], 0.009, 0.008, C.chrome, 6), beam(run(g0 - 0.045, 0.66, 0.002), [0, 1, 0], 0.005, 0.003, GAP, 4));
    body = join([body, lip]);
  }
  // ---- the lamps
  const lampSet = sorted(parts.lamps, (low, high) => {
    if (high[2] < 0) return 'tail';
    if (low[2] > 0) return 'drop'; // see visage
    return 'keep';
  });
  const shades = [lampSet.keep].filter(Boolean);
  if (lampSet.tail) { // under one clear cover: cut red glass, an amber and a white part below it, and black bars between them
    const tail = lampSet.tail.translate(0, 0, name === 'hatch' ? -0.014 : 0), { attributes: { position: p, normal: n } } = tail, lift = [];
    let y0 = 9, y1 = -9, x0 = 9, x1 = 0;
    for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); x0 = Math.min(x0, Math.abs(p.getX(i))); x1 = Math.max(x1, Math.abs(p.getX(i))); lift.push(p.getX(i) + n.getX(i) * 0.007, p.getY(i) + n.getY(i) * 0.007, p.getZ(i) + n.getZ(i) * 0.007); }
    const g = new THREE.BufferGeometry(), tint = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) tint.set([0.02, 0.004, 0.004, 0.12], i * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute(lift, 3)); g.setAttribute('normal', n.clone()); g.setAttribute('color', new THREE.BufferAttribute(tint, 4));
    glazed.push(g);
    const h = y1 - y0, xm = mix(x0, x1, 0.45), line = y0 + h * 0.3, all = [-9, 9, -9, 9, -9, 9], tone = (g, rgb) => (g ? [part(g, rgb)] : []);
    let [upperHalf, bar] = cut(tail, [-9, 9, line, line + 0.009, -9, 9]), low;
    [upperHalf, low] = cut(upperHalf, [-9, 9, -9, line, -9, 9]);
    const [outer, inner] = cut(low, [-xm, xm, ...all.slice(2)]), cells = refine(upperHalf, (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.034, null, 5, 2400), q = cells.attributes.position, k = cells.attributes.color;
    for (let i = 0; i < q.count; i += 3) { // each little triangle of the red catches the light its own way
      const y = (q.getY(i) + q.getY(i + 1) + q.getY(i + 2)) / 3, bright = Math.abs((y - line) / (y1 - line) - 0.52) < 0.13, f = bright ? 1 : 0.35 + 0.65 * Math.abs(Math.sin(i * 12.99 + 1));
      for (let v = i; v < i + 3; v++) k.setXYZ(v, (bright ? 1.1 : 0.42) * f, (bright ? 0.05 : 0.008) * f, (bright ? 0.03 : 0.008) * f);
    }
    shades.push(cells, ...tone(bar, [0.01, 0.01, 0.012]), ...tone(outer, [0.5, 0.16, 0.012]), ...tone(inner, [0.34, 0.34, 0.33]));
  }
  if (name === 'hatch') { const { lens } = sorted(trim, (low, high) => (high[2] < stern + 0.45 && Math.abs((low[1] + high[1]) / 2 - def.tail) < 0.06 && high[1] - low[1] > 0.2 && Math.abs(low[0] + high[0]) > 0.6 ? 'lens' : 'keep')); if (lens) list0.push(lens.translate(0, 0, -0.012)); }
  shades.push(...front4.lamps);
  for (const g of front4.glass) {
    const n = g.attributes.position.count, tint = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) tint.set([0.3, 0.33, 0.36, 0.1], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(tint, 4));
    glazed.push(g);
  }
  if (def.exhaust) { // a round pipe tucked in under the bumper
    const at = [0.56 * wide, def.floor + 0.008, stern + 0.02], pipe = (q) => q.rotateX(-PI / 2).translate(...at);
    list0.push(part(pipe(lathe([[0.024, -0.3], [0.024, -0.06], [0.031, -0.055], [0.031, 0.05], [0.026, 0.052], [0.025, -0.03]], 16)), STEEL), part(pipe(new THREE.CircleGeometry(0.026, 14).rotateX(-PI / 2).translate(0, -0.02, 0)), GAP));
  }
  if (def.rack) for (const s of [-1, 1]) { // bars that follow the roof, a hand's breadth in from its edge
    const u = [0.1, 0.13, 0.3, 0.5, 0.7, 0.87, 0.9], top = (t) => roofAt(t, 0.5 + s * 0.3);
    list0.push(beam(u.map((t, i) => { const p = top(t); return [p[0], p[1] + (i % 6 ? 0.042 : -0.004), p[2]]; }), [0, 1, 0], 0.014, 0.012, C.plastic, 8));
    const p = top(0.5); list0.push(part(box(0.024, 0.05, 0.07, p[0], p[1] + 0.02, p[2]), C.plastic));
  }

  // ---- inside
  const list = list0, glow = [], put = (...g) => list.push(...g), [hz, hy] = cab.hip, x = -0.38 * wide, fl = def.floor + 0.03, well = Math.min(to, def.wheels[1] - arc);
  put(part(box(in1 * 2 - 0.02, 0.03, well - from + 0.1, 0, fl, (from + well - 0.1) / 2), DARK), part(box(0.5 * wide, 0.03, to + 0.1 - well, 0, fl, (well + to + 0.1) / 2), DARK));
  // door cards all round, short of the front wheels, but on his side only outside the door
  const card = (s, a, b) => [part(box(0.012, 0.19, Math.max(0.05, b - a - 0.14), s * (in1 - 0.032), mid - 0.2, (a + b) / 2), TAN), part(box(0.035, mid - fl, b - a, s * (in1 - 0.01), (mid + fl) / 2, (a + b) / 2), PLASTIC), part(round(0.06, 0.05, b - a - 0.04, 0.02, s * (in1 - 0.04), mid - 0.03, (a + b) / 2), DARK)];
  put(...card(1, from, well), ...card(-1, from, zb), ...(well - front > 0.06 ? card(-1, front, well) : []));
  put(part(box(in1 * 2, mid - fl, 0.03, 0, (mid + fl) / 2, from + 0.01), PLASTIC), part(round(0.05, 0.045, 0.32, 0.02, in1 - 0.06, mid - 0.2, hz + 0.15), LEATHER));
  const tall = Math.min(0.62, def.glass.roof[1][1] - hy - 0.36);
  for (const s of [-1, 1]) put(...seat(s * 0.38 * wide, hy - 0.1, hz - 0.02, 0.5 * Math.min(1, wide + 0.05), tall));
  if (cab.rear !== null) {
    const y = hy - 0.08, w = in1 * 2 - 0.12, up = Math.min(tall, mid + 0.02 - y);
    put(part(round(w, 0.16, 0.46, 0.06, 0, y - 0.07, cab.rear + 0.2), CLOTH), part(round(w, up, 0.13, 0.05).rotateX(-0.24).translate(0, y + up / 2, cab.rear - 0.12), CLOTH));
    for (const s of [-1, 1]) put(padded(w * 0.36, 0.38, 3, 0.02, TAN).translate(s * w * 0.25, y + 0.008, cab.rear + 0.22), padded(w * 0.36, up * 0.8, 3, 0.02, TAN).rotateX(PI / 2).translate(0, 0, 0.063).rotateX(-0.24).translate(s * w * 0.25, y + up / 2, cab.rear - 0.12));
    for (const s of [-1, 1]) put(part(round(0.25, 0.13, 0.08, 0.035, s * 0.36 * wide, y + up + 0.05, cab.rear - 0.22), LEATHER));
    put(part(box(w + 0.1, 0.02, Math.max(0.05, cab.rear - 0.2 - from), 0, mid - 0.015, (cab.rear - 0.2 + from) / 2), PLASTIC)); // parcel shelf
  }
  // dashboard: a rolled top, a hood over the dials, vents, a screen and the console between the seats
  const [d0, d1] = cab.dash, high = mid + 0.015, deep = d1 - d0;
  put(sweep([[-in1 + 0.004, 0], [-in1 * 0.5, 0.02], [0, 0.03], [in1 * 0.5, 0.02], [in1 - 0.004, 0]].map(([u, o]) => [0, u, deep / 2, 0.15 - o * 0.4, 0, 3]), 16, PLASTIC).rotateY(PI / 2).translate(0, high - 0.16, (d0 + d1) / 2));
  put(part(box(in1 * 2 - 0.06, 0.02, Math.max(0.1, to - d1 + 0.12), 0, high - 0.05, (d1 + to) / 2), DARK));
  put(part(box(in1 * 2 - 0.08, high - 0.3 - fl, 0.04, 0, (high - 0.3 + fl) / 2, Math.min(d1, def.wheels[1] - def.r - 0.02)), DARK));
  put(sweep([[high + 0.012, d0 + 0.02, 0.15, 0.028], [high + 0.02, d0 + 0.1, 0.16, 0.035], [high - 0.01, d0 + 0.22, 0.14, 0.02]], 14, DARK, null, x));
  // lit things face him, a hair in front of one another
  const lit = (g, u, y, z, rgb) => glow.push(part(g.rotateY(PI).translate(u, high + y, d0 + z), rgb)), pane = (w, h, u, y, z, rgb, turn = 0) => lit(new THREE.PlaneGeometry(w, h).rotateZ(turn), u, y, z, rgb);
  put(part(box(0.27, 0.1, 0.02, x, high - 0.045, d0 + 0.006), [0.002, 0.002, 0.003]));
  for (const [u, needle] of [[-0.065, 0.9], [0.065, 0.5]]) {
    lit(new THREE.RingGeometry(0.037, 0.04, 24), x + u, -0.045, -0.006, [0.4, 0.62, 0.85]);
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 4.2, r = i % 2 ? 0.032 : 0.0305; pane(0.0022, i % 2 ? 0.005 : 0.008, x + u + Math.sin(a) * r, -0.045 + Math.cos(a) * r, -0.006, [0.7, 0.75, 0.8], a); }
    pane(0.003, 0.028, x + u + Math.sin(needle * 2) * 0.012, -0.045 - Math.cos(needle * 2) * 0.012, -0.0065, [1.4, 0.3, 0.1], needle * 2);
    lit(new THREE.CircleGeometry(0.007, 8), x + u, -0.045, -0.007, [0.05, 0.05, 0.055]);
  }
  pane(0.022, 0.034, x, -0.05, -0.006, [0.05, 0.11, 0.15]);
  // the screen between the vents: a map, with a way through it
  put(part(box(0.22, 0.13, 0.02, 0, high - 0.07, d0 - 0.002), DARK));
  pane(0.19, 0.1, 0, -0.07, -0.0135, [0.045, 0.06, 0.075]);
  pane(0.06, 0.034, 0.055, -0.09, -0.014, [0.03, 0.1, 0.05]); pane(0.05, 0.03, -0.06, -0.045, -0.014, [0.025, 0.07, 0.13]);
  for (const [w, h, u, y, turn] of [[0.186, 0.004, 0, -0.068, 0.12], [0.004, 0.094, 0.03, -0.07, 0.1], [0.004, 0.06, -0.045, -0.088, -0.3]]) pane(w, h, u, y, -0.0145, [0.2, 0.22, 0.24], turn);
  pane(0.006, 0.05, 0.028, -0.09, -0.015, [0.15, 0.5, 1.1], 0.1); lit(new THREE.CircleGeometry(0.006, 8), 0.026, -0.064, -0.0155, [0.9, 0.95, 1]);
  // vents with slats, and a satin strip along the dashboard
  for (const u of [-0.17, 0.17, in1 - 0.13]) {
    put(part(box(0.09, 0.05, 0.02, u, high - 0.07, d0), STEEL), part(box(0.078, 0.038, 0.022, u, high - 0.07, d0 - 0.002), GAP));
    for (const v of [-0.01, 0.002, 0.014]) put(part(new THREE.PlaneGeometry(0.076, 0.005).rotateX(-0.5).rotateY(PI).translate(u, high - 0.072 + v, d0 - 0.0145), PLASTIC));
  }
  put(part(box(in1 - 0.16, 0.012, 0.012, in1 / 2 + 0.02, high - 0.15, d0 - 0.001), STEEL), part(box(in1 - 0.2, 0.004, 0.006, in1 / 2 + 0.02, high - 0.2, d0 + 0.001), GAP));
  put(part(box(0.07, 0.016, 0.006, in1 / 2 + 0.02, high - 0.178, d0 - 0.001), STEEL)); // the glove box's catch
  put(part(round(0.2, 0.2, 0.62, 0.04, 0, fl + 0.12, hz + 0.3), PLASTIC), part(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 8).rotateX(-0.2).translate(0, fl + 0.28, hz + 0.36), STEEL), lump(0.026, 0.03, 0.026, 0, fl + 0.37, hz + 0.345, DARK));
  for (const [u, w] of [[-0.09, 0.05], [0.03, 0.08]]) put(part(box(w, 0.06, 0.015).rotateX(0.7).translate(x + u, cab.feet[1] + 0.01, cab.feet[0] + 0.12), STEEL));
  // the mirror on the screen, and the lining of the roof
  const roof = def.glass.roof[def.glass.roof.length - 1];
  put(part(round(0.22, 0.06, 0.02, 0.01, 0, roof[1] - 0.12, roof[0] + 0.1), DARK), part(new THREE.PlaneGeometry(0.2, 0.044).rotateY(PI).translate(0, roof[1] - 0.12, roof[0] + 0.0885), GLASS), part(box(0.012, 0.07, 0.012, 0, roof[1] - 0.075, roof[0] + 0.108), DARK));
  for (const s of [-1, 1]) put(part(box(0.4 * wide, 0.016, 0.15).rotateX(0.22).translate(s * 0.36 * wide, roof[1] - 0.085, roof[0] - 0.05), linear(0x8a8378))); // sun visors
  put(patch(roofAt, [0.01, 0.99], [0.02, 0.98], 6, 10, linear(0x9a948a), core, 0.026, true));
  for (const at of boardAt) for (const dy of [-0.06, 0, 0.066]) for (const dx of [0, 0.22]) {
    const { 0: s, 2: y } = at;
    for (const g of [body, trim]) { const z = reach(g, 2, dx, y + dy, s); if (z * s > (at[1] - 0.004 * s) * s) at[1] = z + s * 0.007; }
  }
  for (const [s, z, y] of boardAt) put(part(box(0.49, 0.132, 0.012, 0, y, z), DARK));
  const number = mergeGeometries(boardAt.map(([s, z, y]) => plate(0.46, 0.115, y, z, s)), false);

  // the door's inner side
  const inner = [part(box(0.012, 0.19, front - zb - 0.12, -(in1 - 0.037), mid - 0.2, (front + zb) / 2), TAN), part(new THREE.CircleGeometry(0.075, 16).rotateY(PI / 2).translate(-(in1 - 0.037), sill + 0.13, front - 0.14), DARK), part(new THREE.RingGeometry(0.075, 0.082, 16).rotateY(PI / 2).translate(-(in1 - 0.037), sill + 0.13, front - 0.14), STEEL), part(box(0.03, mid - sill - 0.02, front - zb - 0.02, -(in1 - 0.02), (mid + sill) / 2, (front + zb) / 2), PLASTIC), part(round(0.05, 0.05, (front - zb) * 0.6, 0.02, -(in1 - 0.055), mid - 0.17, (front + zb) / 2 - 0.05), LEATHER),
    part(round(0.05, 0.04, front - zb - 0.04, 0.015, -(in1 - 0.02), mid - 0.005, (front + zb) / 2), DARK), part(round(0.02, 0.02, 0.1, 0.008, -(in1 - 0.05), mid - 0.1, front - 0.2), STEEL)];
  const hinge = [-0.95 * wide, 0, front], about = (g) => g?.translate(-hinge[0], 0, -hinge[2]);
  // the steering wheel about its own middle, facing -z to him
  const rim = [part(new THREE.TorusGeometry(0.175, 0.0155, 7, 26), SEAT), part(round(0.12, 0.09, 0.035, 0.016, 0, -0.005, 0.01), DARK)];
  for (const a of [0, PI, PI * 1.5]) rim.push(part(box(0.13, 0.034, 0.014).translate(0.11, 0, 0.006).rotateZ(a), PLASTIC), part(box(0.085, 0.01, 0.003).translate(0.115, 0, -0.002).rotateZ(a), STEEL));
  rim.push(part(new THREE.RingGeometry(0.018, 0.022, 14).rotateY(PI).translate(0, -0.003, -0.0085), C.chrome));
  for (const s of [-1, 1]) rim.push(part(strut([0, 0.012, 0.06], [s * 0.15, 0.03, 0.05], 0.014, 0.01), DARK)); // stalks
  rim.push(part(new THREE.CylinderGeometry(0.026, 0.03, 0.34, 10).rotateX(PI / 2).translate(0, 0, 0.18), DARK));

  const lampsAt = join([...shades, ...glow]), size = carKit().size[type];
  return {
    kind: name, type, car: true, name: { saloon: 'Saloon', suv: 'SUV', van: 'Van', hatch: 'Hatchback' }[name], size,
    body: { body, glass: mergeGeometries(glazed, false), trim: join([trim, ...list]), lamps: lampsAt, plate: number },
    door: { body: about(door.body), glass: about(mergeGeometries(doorGlazed, false)), trim: about(join([door.trim, ...inner])) }, hinge,
    // what moves whole when it is hit: middles of the lamps, the grille and the plates; and the cabin, which does not
    whole: [[-0.64 * wide, def.head, nose - 0.2], [0.64 * wide, def.head, nose - 0.2], [0, def.head, nose - 0.05], [0, def.floor + 0.135, nose], [0, def.tail, stern], [-0.72 * wide, def.tail, stern + 0.1], [0.72 * wide, def.tail, stern + 0.1]], cabin: [in1 - 0.02, from, to], sunk: about(sunk).attributes.position.array, ends: [stern, nose], floor: def.floor, decks: { nose: [g1 + 0.06, nose - 0.32], tail: g0 - stern > 0.5 ? [g0 - 0.06, stern + 0.22] : null }, halfWide: wide, deckY: (z) => level(def.top, z), panes, core,
    wheel: carWheel(def.r), r: def.r,
    wheels: [1, 0].flatMap((a) => [-1, 1].map((s) => ({ x: s * (Math.min(...[0.4, PI / 2, PI - 0.4].map((t) => flankX(def.r + Math.sin(t) * def.r, def.wheels[a] + Math.cos(t) * def.r))) - (a ? 0.045 : 0.018) - 0.115 * (def.r / 0.39)), z: def.wheels[a], side: s, front: a === 1 }))),
    helm: { geometry: join(rim), at: [x, hy + 0.31, hz + 0.47], tilt: 0.42, r: 0.175 },
    seat: { x, y: hy, z: hz, lean: -0.2 }, feet: cab.feet.map((v, k) => (k ? v : v)), beltY: mid, bonnet: [0, def.head + 0.32, def.wheels[1] + 0.35],
    step: { x: -(size.hw + 0.55), z: (zb + front) / 2 - 0.05 },
  };
}

// ------------------------------------------------------------------ two wheels
/** A motorbike's or a scooter's wheel about the origin. */
function cycleWheel(r, wide, spokes, disc, low) {
  const n = low ? 12 : 40, list = [], rim = r - wide * 0.62;
  const spin = (points, rgb) => part(lathe(points, n).rotateZ(-PI / 2), rgb);
  const w = wide / 2;
  if (low) list.push(spin([[rim, -w], [r - w * 0.3, -w], [r, 0], [r - w * 0.3, w], [rim, w]], C.rubber));
  else {
    // a round street tyre: grooves lie flush in it, so that its outline stays a clean circle
    const crown = (a) => [r - w * 0.78 * (1 - Math.cos(a)), w * Math.sin(a)], side = [1.45, 1.1, 0.75, 0.38];
    list.push(spin([[rim, -w * 0.62], [rim + 0.012, -w * 0.86], ...side.map((a) => crown(-a)), crown(0), ...side.map(crown).reverse(), [rim + 0.012, w * 0.86], [rim, w * 0.62]], TYRE));
    const lay = (a, turn) => { const [q, x] = crown(a), up = q + 0.0011; return [x, up * Math.cos(turn), up * Math.sin(turn)]; };
    const v = [];
    for (const s of [-1, 1]) for (let i = 0; i < 24; i++) {
      const at = (k) => [s * (0.2 + 0.36 * k), ((i + (s > 0 ? 0.5 : 0)) / 24) * PI * 2 + 0.1 * k], half = 0.0042 / r;
      for (let k = 0; k < 2; k++) {
        const [a0, t0] = at(k), [a1, t1] = at(k + 1), quad = [lay(a0, t0 - half), lay(a1, t1 - half), lay(a1, t1 + half), lay(a0, t0 - half), lay(a1, t1 + half), lay(a0, t0 + half)];
        for (const q of s > 0 ? quad.reverse() : quad) v.push(...q);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    list.push(part(g, GAP));
    for (const s of [-1, 1]) list.push(spin([[crown(0.13)[0] + 0.001, s * w * 0.13 - 0.002], [crown(0.13)[0] + 0.001, s * w * 0.13 + 0.002]], GAP));
  }
  if (low) list.push(spin([[rim, -w * 0.9], [rim - 0.03, 0], [rim, w * 0.9]], spokes ? DARK : C.rim));
  else list.push(spin([[rim + 0.004, -w * 0.6], [rim - 0.018, -w * 0.5], [rim - 0.022, 0], [rim - 0.018, w * 0.5], [rim + 0.004, w * 0.6]], spokes ? DARK : C.rim));
  if (!spokes) list.push(across(rim - 0.01, w * 0.9, 0, 0, 0, C.rim, n));
  list.push(across(0.035, wide * 1.15, 0, 0, 0, STEEL, low ? 8 : 14));
  for (let i = 0; i < spokes; i++) for (const o of low ? [0] : [-0.17, 0.17]) list.push(part(box(w * 0.55, rim - 0.02, low ? 0.04 : 0.02).translate(0, rim / 2, 0).rotateX((i * PI * 2) / spokes + o), DARK));
  if (disc) list.push(across(disc, 0.006, -w * 1.1, 0, 0, STEEL, low ? 12 : 28), across(disc * 0.55, 0.012, -w * 1.1, 0, 0, DARK, low ? 8 : 16));
  return join(list);
}

const held = (at, x, y, z) => (at ? { x: Math.abs(at[0]), y: at[1], z: at[2] } : { x, y, z });
/** The shade on the road under a two-wheeler: a soft narrow oval along the frame, darker where the tyres stand. */
function narrowShade(wheels) {
  const wide = 32, long = 96, w = 1.1, l = 2.9, data = new Uint8Array(wide * long * 4);
  for (let j = 0; j < long; j++) for (let i = 0; i < wide; i++) {
    const x = Math.abs((i + 0.5) / wide - 0.5) * w, z = (0.5 - (j + 0.5) / long) * l;
    const frame = 0.55 * (1 - ease(0.02, 0.46, x)) * (1 - ease(0.6, 1.3, Math.abs(z))), tyres = Math.max(...wheels.map((q) => 1 - ease(0, 1, Math.hypot(x / 0.15, (z - q.z) / 0.3))));
    data.fill(Math.round(255 * (1 - (1 - frame) * (1 - 0.6 * tyres))), (j * wide + i) * 4, (j * wide + i) * 4 + 4);
  }
  const alphaMap = new THREE.DataTexture(data, wide, long);
  alphaMap.magFilter = THREE.LinearFilter;
  alphaMap.minFilter = THREE.LinearMipmapLinearFilter;
  alphaMap.generateMipmaps = true;
  alphaMap.needsUpdate = true;
  const material = carKit().shadow.material.clone();
  material.alphaMap = alphaMap;
  return { geometry: new THREE.PlaneGeometry(w, l).rotateX(-PI / 2).translate(0, -0.01, 0), material };
}

/** The three lists a two-wheeler is gathered in. */
const lists = () => ({ body: [], trim: [], lamps: [] });
const settle = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, join(v)]).filter(([, g]) => g));

/** Up close: a bar with a ribbed black grip and its lever, a switch box, and a mirror on a stalk. Gives the middle of the grip. */
function handlebar(F, s, y, z, wide, thick) {
  const a = [wide - 0.155, y + 0.004, z - 0.046], b = [wide, y, z - 0.076], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), way = b.map((v, k) => (v - a[k]) / l), at = (d) => { const p = b.map((v, k) => v - way[k] * d); return [s * p[0], p[1], p[2]]; };
  F.trim.push(tube([[s * 0.02, y - 0.004, z], [s * 0.13, y - 0.002, z - 0.004], [s * a[0], a[1], a[2]], at(0.004)], thick, STEEL, 10));
  F.trim.push(tube([at(0.125), at(0.005)], 0.0175, SEAT, 14), tube([at(0.13), at(0.122)], 0.024, SEAT, 14), tube([at(0.006), at(-0.006)], 0.0205, STEEL, 12));
  for (let i = 0; i < 5; i++) F.trim.push(tube([at(0.112 - i * 0.022), at(0.108 - i * 0.022)], 0.0188, GAP, 12));
  F.trim.push(tube([at(0.165), at(0.135)], 0.022, DARK, 10));
  // the lever, a finger's reach ahead of the grip
  const ahead = (d, f) => { const p = at(d); return [p[0], p[1] - 0.006, p[2] + f]; };
  F.trim.push(beam([ahead(0.15, 0.012), ahead(0.135, 0.044), ahead(0.07, 0.052), ahead(0.0, 0.046), ahead(-0.012, 0.05)], [0, 1, 0], [0.008, 0.008, 0.007, 0.006, 0.008], 0.004, STEEL, 6));
  const mx = wide - 0.06, my = y + 0.2, mz = z - 0.02;
  F.trim.push(tube([at(0.15), [s * (mx - 0.05), y + 0.1, z + 0.012], [s * mx, my - 0.02, mz + 0.012]], 0.0055, DARK, 6), lump(0.066, 0.044, 0.022, s * mx, my, mz, DARK, 14), part(new THREE.CircleGeometry(1, 18).scale(0.058, 0.037, 1).rotateY(PI).translate(s * mx, my, mz - 0.0235), [0.62, 0.68, 0.76]));
  return at(0.065);
}

/** Mirrors on their stalks and an indicator, on side s of the bars. */
function barEnds(F, s, y, z, wide, low, thick = 0.012) {
  if (!low) return handlebar(F, s, y, z, wide, thick);
  F.trim.push(tube([[s * 0.13, y, z], [s * (wide - 0.1), y + 0.005, z - 0.04], [s * wide, y, z - 0.07]], 0.012, STEEL, low ? 5 : 8, low ? 2 : 0), tube([[s * (wide - 0.12), y + 0.002, z - 0.045], [s * (wide + 0.01), y, z - 0.072]], 0.018, SEAT, low ? 5 : 10));
  F.trim.push(tube([[s * 0.17, y, z], [s * 0.24, y + 0.12, z + 0.015], [s * 0.29, y + 0.19, z - 0.01]], 0.006, DARK, 5, low ? 2 : 0));
  F.trim.push(lump(0.062, 0.042, 0.02, s * 0.315, y + 0.21, z - 0.012, DARK, low ? 5 : 14), part(new THREE.CircleGeometry(1, low ? 8 : 18).scale(0.054, 0.035, 1).rotateY(PI).translate(s * 0.315, y + 0.21, z - 0.0335), C.mirror));
}

/** A 150 cc motorbike of the kind every Indian street has. */
function motorbikeParts(rgb, low = false) {
  const B = lists(), F = lists(), n = low ? 7 : 20, r = 0.305, zf = 0.7, zb = -0.63, P = (s, tone = rgb, x = 0) => sweep(s, n, tone, 0.35, x), soft = low ? (w, h, d, _r, ...at) => box(w, h, d, ...at) : round;
  // tank, side panels, seat and tail
  B.body.push(P([[0.8, -0.1, 0.075, 0.05], [0.845, -0.04, 0.115, 0.095], [0.875, 0.08, 0.155, 0.125], [0.885, 0.22, 0.165, 0.128], [0.875, 0.34, 0.14, 0.11], [0.85, 0.42, 0.09, 0.075]]));
  for (const s of [-1, 1]) {
    B.body.push(P([[0.76, 0.18, 0.02, 0.05], [0.74, 0.32, 0.035, 0.085], [0.72, 0.46, 0.03, 0.075], [0.72, 0.53, 0.012, 0.03]], rgb, s * 0.15)); // tank scoops
    B.body.push(P([[0.66, -0.02, 0.012, 0.05], [0.65, -0.14, 0.03, 0.1], [0.68, -0.28, 0.03, 0.085], [0.72, -0.4, 0.015, 0.045]], rgb, s * 0.125));
  }
  B.body.push(P([[0.735, -0.36, 0.1, 0.045], [0.755, -0.5, 0.115, 0.055], [0.79, -0.72, 0.095, 0.05], [0.825, -0.9, 0.055, 0.03]]));
  B.trim.push(sweep([[0.8, 0.02, 0.07, 0.025], [0.79, -0.06, 0.12, 0.035], [0.782, -0.24, 0.14, 0.04], [0.795, -0.38, 0.135, 0.045], [0.835, -0.48, 0.125, 0.045], [0.85, -0.7, 0.105, 0.035], [0.86, -0.82, 0.07, 0.018]], n, SEAT));
  // frame: spine and cradle, swinging arm, rear springs
  const bar = (a, b, w = 0.016, tone = DARK) => B.trim.push(tube([a, b], w, tone, low ? 5 : 8));
  bar([0, 0.9, 0.44], [0, 0.76, 0.02], 0.026); bar([0, 0.88, 0.45], [0, 0.36, 0.34], 0.022);
  for (const s of [-1, 1]) {
    bar([s * 0.08, 0.76, 0.05], [s * 0.1, 0.34, -0.12], 0.017); bar([s * 0.09, 0.7, -0.08], [s * 0.1, 0.78, -0.72], 0.014); bar([s * 0.1, 0.36, -0.1], [s * 0.1, 0.76, -0.45], 0.012);
    bar([s * 0.1, 0.36, -0.12], [s * 0.1, r, zb], 0.02); bar([s * 0.05, 0.36, 0.34], [s * 0.1, 0.27, -0.12], 0.014);
    B.trim.push(tube([[s * 0.135, r + 0.04, zb + 0.03], [s * 0.125, 0.7, -0.42]], 0.02, STEEL, low ? 5 : 8));
    if (!low) for (let i = 0; i < 9; i++) B.trim.push(part(new THREE.TorusGeometry(0.03, 0.006, 5, 12).rotateX(PI / 2 - 0.55).translate(s * (0.133 - i * 0.0008), r + 0.12 + i * 0.027, zb + 0.075 + i * 0.0145), rgb === WHITE ? linear(0xa3261c) : STEEL));
    B.trim.push(across(0.013, 0.12, s * 0.2, 0.33, 0.0, SEAT, low ? 4 : 8), across(0.011, 0.1, s * 0.19, 0.4, -0.42, SEAT, low ? 4 : 8)); // foot pegs
    B.trim.push(part(box(0.02, 0.1, 0.05, s * 0.13, 0.36, -0.02), STEEL));
  }
  // engine: crankcase, finned barrel leaning forward, covers each side, carburettor
  B.trim.push(sweep([[0.35, -0.16, 0.08, 0.09], [0.35, -0.06, 0.115, 0.12], [0.34, 0.12, 0.12, 0.12], [0.34, 0.26, 0.09, 0.09]], n, ENGINE), across(0.095, 0.27, 0, 0.35, 0.09, ENGINE, low ? 10 : 24), ...(low ? [] : [across(0.07, 0.29, 0, 0.35, 0.09, STEEL, 20)]), across(0.062, 0.26, 0, 0.36, -0.1, ENGINE, low ? 8 : 18));
  const barrel = new THREE.Matrix4().makeRotationX(0.3).setPosition(0, 0.45, 0.15);
  B.trim.push(part(box(0.13, 0.24, 0.13, 0, 0.1, 0).applyMatrix4(barrel), ENGINE));
  for (let i = 0; i < (low ? 3 : 8); i++) B.trim.push(part(box(0.19, 0.008, 0.19, 0, 0.02 + i * (low ? 0.06 : 0.024), 0).applyMatrix4(barrel), STEEL));
  B.trim.push(part(soft(0.15, 0.07, 0.15, 0.02, 0, 0.23, 0).applyMatrix4(barrel), DARK), across(0.028, 0.1, 0, 0.58, 0.02, STEEL, low ? 4 : 10), lump(0.09, 0.09, 0.09, 0, 0.6, -0.12, DARK, low ? 5 : 12));
  // exhaust down the front and back along his right, with a heat shield
  B.trim.push(tube([[-0.04, 0.6, 0.29], [-0.06, 0.52, 0.4], [-0.1, 0.32, 0.36], [-0.13, 0.25, 0.1], [-0.15, 0.27, -0.15]], 0.019, C.chrome, low ? 6 : 10, low ? 5 : 0));
  B.trim.push(sweep([[0.275, -0.14, 0.02, 0.02], [0.285, -0.22, 0.045, 0.05], [0.33, -0.6, 0.05, 0.058], [0.36, -0.82, 0.045, 0.05], [0.363, -0.84, 0.02, 0.025]], low ? 8 : 14, DARK, null, -0.17), sweep([[0.325, -0.3, 0.01, 0.03], [0.345, -0.5, 0.012, 0.04], [0.37, -0.7, 0.01, 0.03]], 8, C.chrome, null, -0.219));
  // chain guard on the left, stand, rear mudguard, plate, rail
  B.trim.push(part(box(0.018, 0.06, 0.5).rotateX(0.02).translate(0.12, 0.4, -0.36), DARK), ...(low ? [tube([[0.1, 0.3, -0.08], [0.2, 0.1, -0.02]], 0.011, STEEL, 6)] : []));
  // its side stand, about the pin it folds up on
  const leaning = low ? null : { at: [0.115, 0.29, -0.06], fold: 1.66, tuck: -0.34, geometry: join([tube([[0, 0, 0], [0.075, -0.15, 0.015], [0.1, -0.252, 0.03]], 0.0105, STEEL, 8), part(box(0.05, 0.008, 0.06, 0.108, -0.256, 0.03), STEEL), across(0.018, 0.03, 0, 0, 0, DARK, 10)]) };
  B.trim.push(guard(r, zb, r + 0.045, 1.55, 3.0, 0.07, DARK, null, low ? 5 : 12), part(box(0.17, 0.11, 0.012).rotateX(0.25).translate(0, 0.6, -0.985), low ? C.plate : DARK), ...(low ? [part(box(0.12, 0.03, 0.004).rotateX(0.25).translate(0, 0.6, -0.993), C.stripe)] : []), tube([[0, 0.8, -0.86], [0, 0.6, -0.975]], 0.014, DARK, 5));
  B.trim.push(tube([[0.11, 0.82, -0.52], [0.13, 0.88, -0.72], [0.09, 0.9, -0.9], [-0.09, 0.9, -0.9], [-0.13, 0.88, -0.72], [-0.11, 0.82, -0.52]], 0.011, STEEL, low ? 5 : 8, low ? 6 : 0));
  B.lamps.push(sweep([[0.8, -0.93, 0.05, 0.022], [0.795, -0.955, 0.042, 0.018]], 10, C.tail));
  for (const s of [-1, 1]) { B.trim.push(tube([[s * 0.04, 0.72, -0.88], [s * 0.13, 0.72, -0.9]], 0.007, DARK, 5)); B.lamps.push(lump(0.026, 0.018, 0.02, s * 0.14, 0.72, -0.905, C.amber, low ? 4 : 10)); }

  // ---- what turns with the bars
  let grip;
  for (const s of [-1, 1]) {
    F.trim.push(tube([[s * 0.1, 0.95, 0.455], [s * 0.1, 0.56, 0.6]], 0.021, DARK, low ? 6 : 12), tube([[s * 0.1, 0.6, 0.583], [s * 0.1, r - 0.02, zf]], 0.026, STEEL, low ? 6 : 12));
    grip = barEnds(F, s, low ? 1.03 : 0.99, 0.43, low ? 0.37 : 0.42, low);
    F.trim.push(tube([[s * 0.09, 0.84, 0.56], [s * 0.18, 0.84, 0.56]], 0.007, DARK, 5));
    F.lamps.push(lump(0.026, 0.018, 0.02, s * 0.19, 0.84, 0.565, C.amber, low ? 4 : 10));
  }
  F.trim.push(part(soft(0.25, 0.03, 0.08, 0.012, 0, 0.95, 0.46), STEEL), part(soft(0.24, 0.03, 0.08, 0.012, 0, 0.78, 0.52), DARK), ...(low ? [across(0.012, 0.26, 0, 1.03, 0.43, STEEL, 8)] : [-1, 1].map((s) => part(box(0.03, 0.05, 0.03, s * 0.05, 0.968, 0.437), DARK))));
  F.body.push(guard(r, zf, r + 0.035, 0.55, 2.5, 0.062, rgb, 0.1, low ? 6 : 14));
  for (const s of [-1, 1]) F.trim.push(tube([[s * 0.06, r + 0.33, zf - 0.03], [s * 0.1, r + 0.2, zf - 0.07]], 0.007, DARK, 5));
  // headlamp in a small cowl, dials behind it
  F.body.push(P([[0.93, 0.5, 0.09, 0.085], [0.92, 0.57, 0.115, 0.115], [0.91, 0.63, 0.105, 0.1], [0.91, 0.65, 0.09, 0.085]]));
  F.body.push(P([[1.0, 0.56, 0.09, 0.02], [1.06, 0.53, 0.08, 0.012], [1.1, 0.5, 0.05, 0.008]]));
  F.trim.push(across(0.02, 0.1, 0, 0.86, 0.5, DARK, 8), part(new THREE.CircleGeometry(0.09, low ? 10 : 24).scale(1, 0.92, 1).translate(0, 0.91, 0.652), C.chrome));
  F.lamps.push(part(new THREE.CircleGeometry(0.08, low ? 10 : 24).scale(1, 0.92, 1).translate(0, 0.91, 0.655), C.lensHigh), part(new THREE.CircleGeometry(0.032, 12).translate(0, 0.915, 0.658), C.head));
  F.trim.push(part(soft(0.17, 0.09, 0.05, 0.02).rotateX(-0.6).translate(0, 1.04, 0.5), DARK));
  if (!low) for (const s of [-1, 1]) F.lamps.push(part(new THREE.RingGeometry(0.026, 0.031, 18).rotateY(PI).rotateX(0.95).translate(s * 0.042, 1.06, 0.475), [0.5, 0.75, 1]));
  return { B, F, wheels: [{ z: zf, r, wide: 0.105, spokes: 5, disc: 0.13, front: true }, { z: zb, r, wide: 0.13, spokes: 5, disc: 0 }], pivot: [0, 0.93, 0.46], rake: 0.36,
    seat: { x: 0, y: 0.9, z: -0.2, lean: 0.2 }, grips: held(grip, 0.33, 1.05, 0.37), leg: leaning, pegs: { x: 0.2, y: 0.36, z: 0.0 }, size: { hl: 1.02, hw: 0.38, h: 1.12 } };
}

function scooterDetail(rgb, low = false) {
  const B = lists(), F = lists(), n = low ? 9 : 22, r = 0.24, zf = 0.66, zb = -0.6, P = (s, x = 0) => sweep(s, n, rgb, 0.25, x);
  // rear body, footboard, leg shield
  B.body.push(P([[0.5, -0.04, 0.1, 0.17], [0.52, -0.1, 0.15, 0.2], [0.535, -0.3, 0.185, 0.195], [0.56, -0.52, 0.19, 0.175], [0.605, -0.72, 0.17, 0.145], [0.655, -0.88, 0.13, 0.1], [0.69, -0.98, 0.085, 0.06], [0.695, -1.01, 0.05, 0.035]]));
  B.body.push(P([[0.3, -0.2, 0.13, 0.035], [0.295, 0, 0.17, 0.038], [0.295, 0.24, 0.17, 0.038], [0.32, 0.36, 0.14, 0.035]]));
  B.body.push(P([[0.28, 0.33, 0.13, 0.03, PI / 2], [0.4, 0.38, 0.185, 0.03, PI / 2, 2.6], [0.55, 0.43, 0.205, 0.03, PI / 2, 2.8], [0.72, 0.465, 0.2, 0.032, PI / 2, 2.8], [0.86, 0.485, 0.165, 0.036, PI / 2, 2.6], [0.94, 0.49, 0.1, 0.04, PI / 2]]));
  B.body.push(P([[0.48, 0.5, 0.045, 0.035, PI / 2], [0.58, 0.525, 0.09, 0.07, PI / 2], [0.74, 0.525, 0.1, 0.075, PI / 2], [0.88, 0.52, 0.08, 0.06, PI / 2]]));
  B.trim.push(sweep([[0.745, 0.02, 0.07, 0.022], [0.745, -0.03, 0.12, 0.045], [0.748, -0.2, 0.148, 0.055], [0.752, -0.44, 0.158, 0.056], [0.772, -0.56, 0.152, 0.062], [0.79, -0.72, 0.14, 0.058], [0.792, -0.86, 0.11, 0.045], [0.785, -0.93, 0.07, 0.025]], n, SEAT));
  B.trim.push(part(round(0.26, 0.014, 0.4, 0.006, 0, 0.336, 0.08), C.rubber), part(round(0.2, 0.24, 0.05, 0.02, 0, 0.68, 0.425), PLASTIC));
  if (!low) for (let i = 0; i < 6; i++) B.trim.push(part(box(0.24, 0.006, 0.012, 0, 0.345, -0.07 + i * 0.06), DARK));
  // engine and its cooling cover on the left, silencer on the right, spring, stand
  B.trim.push(sweep([[0.3, -0.18, 0.05, 0.08], [0.29, -0.35, 0.07, 0.1], [0.27, -0.6, 0.06, 0.09], [0.26, -0.72, 0.03, 0.05]], low ? 8 : 16, ENGINE, null, 0.12), across(0.075, 0.03, 0.19, 0.31, -0.36, DARK, low ? 8 : 20));
  B.trim.push(sweep([[0.28, -0.24, 0.02, 0.02], [0.28, -0.38, 0.042, 0.048], [0.3, -0.74, 0.05, 0.056], [0.31, -0.86, 0.03, 0.036]], low ? 8 : 14, DARK, null, -0.155), sweep([[0.3, -0.42, 0.01, 0.03], [0.315, -0.7, 0.012, 0.036]], 8, C.chrome, null, -0.205));
  B.trim.push(tube([[0.1, 0.2, zb + 0.05], [0.1, 0.46, -0.6]], 0.024, STEEL, 8), guard(r, zb, r + 0.05, 1.6, 3.3, 0.075, DARK, null, low ? 5 : 10), ...(low ? [tube([[-0.09, 0.27, -0.14], [-0.12, 0.09, -0.1]], 0.012, STEEL, 5), tube([[0.09, 0.27, -0.14], [0.12, 0.09, -0.1]], 0.012, STEEL, 5)] : []));
  // the centre stand, about the pin it folds up on
  const leaning = low ? null : { at: [0, 0.25, -0.16], fold: 1.62, geometry: join([...[-1, 1].flatMap((s) => [tube([[s * 0.08, 0, 0], [s * 0.1, -0.13, 0.012], [s * 0.125, -0.238, 0.03]], 0.0115, STEEL, 8), part(box(0.05, 0.008, 0.05, s * 0.13, -0.243, 0.03), STEEL)]), across(0.011, 0.19, 0, -0.1, 0.008, STEEL, 8)]) };
  B.trim.push(tube([[0.12, 0.76, -0.66], [0.145, 0.82, -0.84], [0.09, 0.835, -1.0], [-0.09, 0.835, -1.0], [-0.145, 0.82, -0.84], [-0.12, 0.76, -0.66]], 0.013, C.chrome, low ? 5 : 8, low ? 6 : 0));
  B.trim.push(part(box(0.17, 0.11, 0.012, 0, 0.53, -0.99), low ? C.plate : DARK), ...(low ? [part(box(0.12, 0.03, 0.004, 0, 0.53, -0.998), C.stripe)] : []), tube([[0, 0.66, -0.92], [0, 0.5, -0.98]], 0.014, DARK, 5));
  for (const s of [-1, 1]) B.lamps.push(lump(0.03, 0.022, 0.02, s * 0.115, 0.67, -0.95, C.amber, low ? 6 : 10));
  B.lamps.push(lump(0.075, 0.036, 0.03, 0, 0.69, -1.0, C.tail, low ? 8 : 14));
  for (const s of [-1, 1]) B.lamps.push(lump(0.03, 0.022, 0.016, s * 0.13, 0.82, 0.515, C.amber, low ? 6 : 10));

  // ---- what turns with the bars
  let grip;
  F.body.push(P([[1.0, 0.41, 0.08, 0.035], [1.01, 0.46, 0.14, 0.065], [1.005, 0.54, 0.145, 0.082], [1, 0.61, 0.115, 0.076], [0.998, 0.645, 0.082, 0.066]]), P([[0.92, 0.5, 0.05, 0.05, PI / 2], [1.0, 0.49, 0.06, 0.055, PI / 2]]));
  F.body.push(guard(r, zf, r + 0.055, 0.35, 2.55, 0.088, rgb, 0.05, low ? 6 : 14));
  for (const s of [-1, 1]) { F.trim.push(tube([[s * 0.075, 0.5, 0.57], [s * 0.085, r, zf]], 0.02, STEEL, low ? 6 : 10)); grip = barEnds(F, s, low ? 1.04 : 1.012, 0.47, low ? 0.35 : 0.41, low, 0.017); }
  F.trim.push(part(new THREE.CircleGeometry(0.074, low ? 10 : 24).translate(0, 0.998, 0.646), C.chrome), part(round(0.15, 0.012, 0.09, 0.005).rotateX(-0.3).translate(0, 1.074, 0.475), DARK));
  F.lamps.push(part(new THREE.CircleGeometry(0.065, low ? 10 : 24).translate(0, 0.998, 0.649), C.lensHigh), part(new THREE.CircleGeometry(0.028, 12).translate(0, 1, 0.652), C.head));
  if (!low) F.lamps.push(part(new THREE.RingGeometry(0.03, 0.035, 20).rotateX(-PI / 2 - 0.3).translate(0, 1.083, 0.472), [0.5, 0.75, 1]));
  return { B, F, wheels: [{ z: zf, r, wide: 0.1, spokes: 5, disc: 0, front: true }, { z: zb, r, wide: 0.105, spokes: 0, disc: 0 }], pivot: [0, 0.95, 0.49], rake: 0.42,
    seat: { x: 0, y: 0.87, z: -0.26, lean: 0.06 }, grips: held(grip, 0.31, 1.06, 0.42), leg: leaning, pegs: { x: 0.11, y: 0.43, z: 0.14 }, size: { hl: 1.0, hw: 0.37, h: 1.15 } };
}

function openCycle(kind) {
  const bike = kind === BIKE_KIND, made = (bike ? motorbikeParts : scooterDetail)(WHITE), { pivot } = made;
  const front = settle(made.F);
  for (const g of Object.values(front)) g.translate(-pivot[0], -pivot[1], -pivot[2]);
  return {
    kind, type: kind, car: false, name: bike ? 'Motorbike' : 'Scooter', size: made.size, body: { ...settle(made.B), plate: bike ? plate(0.18, 0.12, 0.6, -0.985, -1, 0.25) : plate(0.18, 0.12, 0.53, -0.99, -1) }, front, pivot, rake: made.rake,
    tyres: made.wheels.map((w) => cycleWheel(w.r, w.wide, w.spokes, w.disc)), wheels: made.wheels.map((w) => ({ x: 0, side: 0, ...w })), r: made.wheels[0].r,
    seat: made.seat, grips: made.grips, pegs: made.pegs, leg: made.leg, bonnet: [0, 0.6, 0.1], step: { x: -0.75, z: -0.15 },
  };
}

// ------------------------------------------------------------------ rows at the kerb
// how the machines of a row stand: along it, turned from it, and their colour (null: the row's own)
const askew = PI / 2 + 0.35;
export const ROWS = {
  6: { kind: SCOOTER_KIND, list: [[0.62, askew + 0.1, null], [-0.56, askew + PI - 0.08, 0xa02a20]], tilt: 0 }, // one of them the other way round
  7: { kind: BIKE_KIND, list: [[0.52, askew - 0.13, null], [-0.52, askew + 0.09, 0x15161a]], tilt: 0.13 },
};

/** Two motorbikes on their side stands, in the plainer shapes the street is drawn with. */
export function motorbikeRow(far) {
  const all = lists();
  for (const [z, yaw, hex] of ROWS[7].list) {
    const rgb = hex === null ? WHITE : linear(hex);
    const place = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, -ROWS[7].tilt, 'YXZ')), new THREE.Vector3(1, 1, 1));
    if (far) { all.body.push(...farBike(rgb).map((g) => plain(g).applyMatrix4(place))); continue; }
    const { B, F, wheels } = motorbikeParts(rgb, true);
    for (const L of [B, F]) for (const k of Object.keys(all)) all[k].push(...L[k].map((g) => plain(g).applyMatrix4(place)));
    for (const w of wheels) all.trim.push(plain(cycleWheel(w.r, w.wide, w.spokes, 0, true)).translate(0, w.r, w.z).applyMatrix4(place));
  }
  if (far) return join(all.body);
  return { body: join(all.body), glass: part(box(0.01, 0.01, 0.01, 0, 0.3, 0), C.deep), trim: join(all.trim), lamps: join(all.lamps) };
}

/** From across the street: wheels, engine, tank, seat and bars. */
function farBike(rgb) {
  const wheel = (z) => across(0.305, 0.1, 0, 0.305, z, C.rubber, 9);
  return [wheel(0.7), wheel(-0.63), part(box(0.22, 0.3, 0.42, 0, 0.42, 0.08), ENGINE), part(box(0.28, 0.2, 0.42, 0, 0.88, 0.2), rgb), part(box(0.2, 0.09, 0.5, 0, 0.78, -0.62), rgb), part(box(0.24, 0.09, 0.8, 0, 0.8, -0.38), SEAT),
    part(box(0.2, 0.2, 0.16, 0, 0.92, 0.57), rgb), part(box(0.7, 0.035, 0.035, 0, 1.03, 0.4), DARK), part(strut([0, 0.92, 0.48], [0, 0.32, 0.7], 0.2, 0.05), STEEL), part(strut([-0.16, 0.28, -0.1], [-0.16, 0.36, -0.82], 0.08, 0.08), DARK),
    part(strut([0, 0.38, -0.1], [0, 0.31, -0.62], 0.2, 0.05), DARK), part(new THREE.CircleGeometry(0.085, 7).translate(0, 0.91, 0.655), C.head)];
}

/** One motorbike whole, in one mesh with one colour per corner: what its wreck is made of. */
export function wholeBike() {
  const { B, F, wheels } = motorbikeParts(WHITE, true);
  return join([...Object.values(B).flat(), ...Object.values(F).flat(), ...wheels.map((w) => cycleWheel(w.r, w.wide, w.spokes, 0, true).translate(0, w.r, w.z))]);
}

// ------------------------------------------------------------------ one of them, on the road
const kits = new Map();
/** The parts of 'scooter', 'motorbike' or a car style (0 to 3), made the first time they are asked for. */
export function driveKit(kind) {
  if (!kits.has(kind)) {
    carKit(); // the rows first
    ended = true;
    const kit = typeof kind === 'number' ? openCar(kind) : openCycle(kind);
    kits.set(kind, kit);
    const { ends, floor, halfWide } = kit, long = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // finer ahead of the cabin, behind it and along the flanks; not underneath, nor above the waist
    const need = kit.car && ((a, b) => long(a, b) > 0.12 && Math.max(a[1], b[1]) < kit.beltY + 0.12 && Math.max(a[1], b[1]) > floor + 0.03 && !(a[4] < -0.7 && b[4] < -0.7)
      && (Math.max(a[2], b[2]) > kit.cabin[2] || Math.min(a[2], b[2]) < kit.cabin[1] || Math.min(Math.abs(a[0]), Math.abs(b[0])) > 0.84 * halfWide));
    kit.supple = { shell: supple(kit.body.body, need), panel: kit.door && supple(kit.door.body, need && ((a, b) => long(a, b) > 0.1)), head: kit.front?.body && supple(kit.front.body) };
    for (const set of [kit.body, kit.door, kit.front]) for (const name of ['trim', 'lamps', 'plate']) if (set?.[name]) piecesOf(set[name]);
    kit.shade = kit.car ? { geometry: carKit().shadow.geometry.clone().translate(0, -0.04, 0), material: carKit().shadow.material } : narrowShade(kit.wheels);
    ended = false;
    if (kit.car) rehearse(kind);
  }
  return kits.get(kind);
}

/** Hard knocks all round on one that is thrown away, while things load: the first run of that code takes many times as long as the next. */
function rehearse(kind) {
  const { ends, halfWide } = kits.get(kind);
  for (let i = 0; i < 2; i++) {
    const body = new Bodywork(kind, new THREE.Color(1, 1, 1));
    for (const [x, z, wx, wz] of [[-0.4, ends[1], 0, -1], [0.4, ends[0], 0, 1], [halfWide, 0, -1, 0], [-halfWide, 0, 1, 0]]) for (const deep of [0.05, 0.2]) body.dent({ x, y: 0.6, z }, { x: wx, y: 0, z: wz }, deep, 1);
    body.dispose();
  }
}

let clear, bright, mats, skyLamp;
const street = { value: new THREE.Vector4(1, 1, 1, 0) }; // how bright the street in the paint is, and how much of night
/** Read as they are drawn, so nobody has to tell them the time: from the sky light's colour and the strength of the scene's reflections. */
function readStreet(renderer, scene) {
  if (skyLamp?.parent !== scene) skyLamp = scene.children.find((o) => o.isHemisphereLight);
  const day = skyLamp ? Math.min(1, Math.max(0, (skyLamp.color.g - 0.28) / 0.12)) : 1, level = Math.min(1.15, Math.max(0.25, (scene.environmentIntensity ?? 0.64) / 0.64)) * (0.22 + 0.78 * day);
  street.value.set(level * (0.72 + 0.28 * day), level * (0.84 + 0.16 * day), level, 1 - day);
}

/**
 * The street as a polished thing mirrors it, worked out from the mirrored ray: road, a sunlit kerb, dark house fronts and trees
 * under a broken skyline, bright sky. The houses stand 12 m off, so they slide along a flank as it drives by. `fine`: each house its own.
 */
const mirrored = (fine) => `
uniform vec4 uStreet;
float chance(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 streetIn(vec3 normal, vec3 viewDir) {
  vec3 ray = transformDirectionByInverseViewMatrix(reflect(-viewDir, normal), viewMatrix);
  vec3 stand = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  float level = max(length(ray.xz), 0.05), rise = ray.y / level, soft = 0.005 + min(0.2, 0.7 * fwidth(rise));
  vec2 wall = stand.xz + ray.xz / level * 12.0;
  float along = (wall.x + wall.y) / 4.5, crowded = smoothstep(0.35, 1.2, fwidth(along));
  float roofs = 0.13 + 0.035 * sin(along * 6.3) + 0.025 * sin(along * 14.7);
  vec3 front = vec3(0.13, 0.095, 0.07);
  ${fine ? `float house = floor(along), across = along - house;
  roofs = max(roofs, mix(0.09 + 0.24 * chance(house), 0.09 + 0.24 * chance(house + 1.0), smoothstep(0.94, 1.0, across)));
  front = mix(front, vec3(0.2, 0.12, 0.075), chance(house + 7.0)) * (0.8 + 0.4 * step(0.5, fract(across * 5.0)));` : ''}
  roofs = mix(roofs, 0.17, crowded);
  vec3 sky = mix(vec3(1.22, 1.1, 0.96), vec3(0.4, 0.54, 0.8), smoothstep(0.08, 1.3, rise));
  vec3 seen = mix(front, sky, smoothstep(roofs - soft, roofs + soft, rise));
  seen = mix(vec3(0.72, 0.62, 0.5), seen, smoothstep(-soft, soft, rise));
  seen = mix(vec3(0.075, 0.07, 0.068), seen, smoothstep(-0.05 - soft, -0.05 + soft, rise)) * uStreet.rgb;
  ${fine ? 'seen += uStreet.w * (1.0 - crowded) * vec3(0.85, 0.55, 0.24) * (1.0 - smoothstep(0.03, 0.09, abs(across - 0.5))) * (1.0 - smoothstep(0.02, 0.05, abs(rise - 0.26)));' : ''}
  return seen;
}
`;
const BEFORE_MAIN = '#include <clipping_planes_pars_fragment>';

/**
 * Glass that can be seen through, for those with someone in them. Its corners carry its tint and how dark it is. The street lies
 * on it, faint from straight ahead and stronger at a glance, with one soft streak across it. A pale corner is a crack.
 */
function seeThrough() {
  if (clear) return clear;
  clear = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.05, metalness: 1, depthWrite: false });
  clear.onBeforeRender = readStreet;
  clear.onBeforeCompile = (shader) => {
    shader.uniforms.uStreet = street;
    shader.vertexShader = `varying vec3 vPane;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPane = position;');
    shader.fragmentShader = `varying vec3 vPane;\n${shader.fragmentShader}`
      .replace(BEFORE_MAIN, `${BEFORE_MAIN}\n${mirrored(true)}`)
      .replace('#include <opaque_fragment>', `
        float glance = 1.0 - saturate(dot(geometryNormal, geometryViewDir)), crack = step(0.5, vColor.r);
        float share = (0.08 + 0.6 * glance * glance * glance) * (1.0 - crack);
        float run = fract(vPane.z * 0.42 + abs(vPane.x) * 0.5 - vPane.y * 0.62 + 0.3);
        share *= 1.0 + 0.6 * smoothstep(0.0, 0.07, run) * (1.0 - smoothstep(0.1, 0.24, run));
        float spark = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
        vec3 through = vColor.rgb * uStreet.rgb * mix(1.0, 0.8, crack);
        float cover = diffuseColor.a + share - diffuseColor.a * share;
        outgoingLight = (through * diffuseColor.a * (1.0 - share) + streetIn(geometryNormal, geometryViewDir) * share + 0.5 * reflectedLight.directSpecular / (1.0 + spark)) / max(cover, 0.05);
        diffuseColor.a = cover;
        #include <opaque_fragment>`);
  };
  clear.customProgramCacheKey = () => 'car-glass-clear';
  return clear;
}

/** The street's trim, with the street in its chrome. */
function brightwork(from) {
  if (bright) return bright;
  bright = from.clone();
  bright.onBeforeRender = readStreet;
  bright.onBeforeCompile = (shader, renderer) => {
    from.onBeforeCompile(shader, renderer);
    shader.uniforms.uStreet = street;
    shader.fragmentShader = shader.fragmentShader.replace(BEFORE_MAIN, `${BEFORE_MAIN}\n${mirrored(false)}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (chrome > 0.5) reflectedLight.indirectSpecular = 0.3 * reflectedLight.indirectSpecular + 0.8 * diffuseColor.rgb * streetIn(geometryNormal, geometryViewDir);`);
  };
  bright.customProgramCacheKey = () => 'car-bright';
  return bright;
}

const ORIGIN = new THREE.Vector3(), FOLLOWS = {};
const spare = [[], []]; // finished paints, plain and fine: kept, or their shader would be built anew for each vehicle
/**
 * The paint of a vehicle someone is beside or in: deep colour under a lacquer that mirrors the street, a little from straight
 * ahead and strongly at a glance. It keeps white white in the warm sun, and shows bare metal where a corner's colour is below nought.
 */
function lacquer(from, fine) {
  if (spare[+fine].length) return spare[+fine].pop();
  const m = from.clone(), base = m.onBeforeCompile;
  m.specularIntensity = 0.06; // hardly any sheen under the lacquer: in the low sun it turns roofs and bonnets to milk
  m.clearcoat = 1;
  m.clearcoatRoughness = 0.05;
  m.onBeforeRender = readStreet;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uStreet = street;
    shader.fragmentShader = shader.fragmentShader
      .replace(BEFORE_MAIN, `${BEFORE_MAIN}\n${mirrored(fine)}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n float bare = step(vColor.r, -0.001);\n if (bare > 0.5) diffuseColor.rgb = vec3(0.3, 0.31, 0.33) * min(1.0, 0.25 - vColor.r);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #ifdef USE_CLEARCOAT
        // the low sun is orange, and would make beige of white and silver
        float most = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), least = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float grey = 0.92 * (1.0 - smoothstep(0.12, 0.4, (most - least) / max(most, 0.001))) * (1.0 - canvas);
        const vec3 weigh = vec3(0.2126, 0.7152, 0.0722);
        vec3 own = mix(diffuseColor.rgb / max(dot(diffuseColor.rgb, weigh), 0.001), vec3(0.985, 1.0, 1.03), 0.6 * grey);
        float pale = grey * smoothstep(0.3, 0.7, least);
        reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, own * dot(reflectedLight.directDiffuse, weigh), grey);
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, own * dot(reflectedLight.indirectDiffuse, weigh), grey) * ${fine ? '(1.0 + 0.22 * pale)' : '(1.0 - 0.35 * grey)'};${fine ? '' : '\n        reflectedLight.directDiffuse *= 1.0 - 0.35 * grey; // without shadows round it a pale car would be washed out'}
        float glance = 1.0 - saturate(dot(geometryClearcoatNormal, geometryViewDir));
        // a roof or a bonnet sees nothing but sky, and would go pale with it: there the paint's own colour holds
        float top = smoothstep(0.45, 0.9, transformDirectionByInverseViewMatrix(geometryClearcoatNormal, viewMatrix).y);
        float share = (0.085 + 0.6 * glance * glance * glance) * (1.0 - canvas) * (1.0 - 0.6 * bare) * (1.0 - 0.55 * top);
        vec3 seen = streetIn(geometryClearcoatNormal, geometryViewDir) * mix(vec3(1.0), diffuseColor.rgb / max(most, 0.05), 0.55 * top * (1.0 - bare));
        reflectedLight.directDiffuse *= 1.0 - share;
        reflectedLight.indirectDiffuse *= 1.0 - share;
        clearcoatSpecularIndirect = seen * share;
        float spark = max(clearcoatSpecularDirect.r, max(clearcoatSpecularDirect.g, clearcoatSpecularDirect.b));
        clearcoatSpecularDirect *= 0.8 / (0.8 + spark);
      #endif`);
  };
  m.customProgramCacheKey = () => (fine ? 'car-paint-fine' : 'car-paint-own');
  return m;
}

/** The meshes of one vehicle: `root` stands on the ground, `sprung` rides on its springs. */
export class Bodywork {
  /** opts.fine: paint that mirrors the street, for High and Ultra. */
  constructor(kind, color, { fine = false } = {}) {
    const kit = (this.kit = driveKit(kind)), { materials } = carKit();
    mats ??= materials;
    this.color = color.clone();
    this.fine = !!fine;
    this.paint = lacquer(materials.body, this.fine);
    this.paint.color.copy(color);
    this.root = new THREE.Group();
    this.sprung = new THREE.Group();
    this.sprung.rotation.order = 'YXZ';
    this.root.add(this.sprung);
    this.own = []; // geometry that is this one's alone
    const use = { body: this.paint, glass: seeThrough(), trim: brightwork(materials.trim), lamps: materials.lamps, plate: plateMaterial() };
    const fill = (group, set) => Object.fromEntries(Object.entries(set).filter(([, g]) => g).map(([name, g]) => {
      const mesh = new THREE.Mesh(g, use[name]);
      mesh.castShadow = name === 'body';
      mesh.receiveShadow = true;
      if (name === 'glass') mesh.renderOrder = 2;
      group.add(mesh);
      return [name, mesh];
    }));
    this.shell = fill(this.sprung, kit.body);
    this.shell.lamps.geometry = this.mine(this.shell.lamps.geometry);
    if (kit.door) {
      this.door = new THREE.Group();
      this.door.position.set(...kit.hinge);
      this.sprung.add(this.door);
      this.panel = fill(this.door, kit.door);
      this.helm = new THREE.Group();
      this.helm.position.set(...kit.helm.at);
      this.helm.rotation.x = kit.helm.tilt;
      this.helm.add(new THREE.Mesh(kit.helm.geometry, use.trim));
      this.sprung.add(this.helm);
    } else {
      this.fork = new THREE.Group();
      this.fork.position.set(...kit.pivot);
      this.stem = new THREE.Vector3(0, Math.cos(kit.rake), -Math.sin(kit.rake));
      this.sprung.add(this.fork);
      this.head = fill(this.fork, kit.front);
    }
    this.wheels = kit.wheels.map((w, i) => {
      const hub = new THREE.Group(), mesh = new THREE.Mesh(kit.wheel || kit.tyres[i], use.trim);
      mesh.castShadow = !kit.car;
      mesh.receiveShadow = true;
      hub.add(mesh);
      const turned = !kit.car && w.front;
      if (turned) { hub.position.set(-kit.pivot[0], w.r - kit.pivot[1], w.z - kit.pivot[2]); this.fork.add(hub); }
      else { hub.position.set(w.x, kit.car ? kit.r : w.r, w.z); (kit.car ? this.root : this.sprung).add(hub); }
      return { hub, mesh, side: w.side, y: hub.position.y, turned };
    });
    // the shade under it, which is all the shadow there is on Low
    this.foot = new THREE.Mesh(kit.shade.geometry, kit.shade.material);
    this.foot.position.y = 0.02;
    if (kit.car) this.foot.scale.set(kit.size.hw, 1, kit.size.hl);
    this.root.add(this.foot);
    if (kit.leg) { // the stand, folded up unless stand(true)
      this.leg = new THREE.Mesh(kit.leg.geometry, use.trim);
      this.leg.position.set(...kit.leg.at);
      this.leg.receiveShadow = true;
      this.sprung.add(this.leg);
      this.stand(false);
    }
    // the finer skins and the copies a hit works on are laid ready here, so that it only has to swap them in
    this.spares = new Map();
    if (kit.car) {
      for (const [mesh, part] of [[this.shell.body, 'shell'], [this.panel.body, 'panel']]) this.spares.set(mesh, this.mine(kit.supple[part].geometry));
      for (const mesh of [this.shell.trim, this.shell.glass, this.shell.plate, this.panel.trim]) this.spares.set(mesh, this.mine(mesh.geometry));
    }
    this.dents = 0;
    this.hurt = { nose: 0, tail: 0, left: 0, right: 0 }; // how deep each side has been hit in all, in metres
    this.lift = { nose: 0, tail: 0 }; // how far bonnet and boot have buckled up
  }

  /** A two-wheeler's stand, down for parking or folded up for riding. */
  stand(down) { if (this.leg) this.leg.rotation.set(down ? 0 : this.kit.leg.fold, 0, down ? 0 : this.kit.leg.tuck || 0); }

  /** A mesh's geometry as one that may be changed: the copy laid ready for it, or a new one. */
  loose(mesh, g = mesh.geometry) { const copy = this.spares.get(mesh); this.spares.delete(mesh); return copy || this.mine(g); }

  mine(g) { const copy = g.clone(); this.own.push(copy); if (known.has(g)) known.set(copy, known.get(g)); return copy; }

  /** steer: radians at the front wheels; spin: each wheel's turn so far; drop: how far each has fallen from rest; door 0 to 1; window: his, 0 up, all the way down from 0.5 on. */
  pose({ steer, spin, drop, door = 0, window = 0 }) {
    const { kit } = this;
    this.wheels.forEach((w, i) => {
      if (kit.car) {
        w.hub.position.y = w.y + drop[i];
        w.hub.rotation.y = (kit.wheels[i].front ? steer : 0) + (w.side < 0 ? Math.PI : 0);
        w.mesh.rotation.x = w.side < 0 ? -spin[i] : spin[i];
      } else w.mesh.rotation.x = spin[i];
    });
    if (this.fork) this.fork.quaternion.setFromAxisAngle(this.stem, steer);
    if (this.helm) this.helm.children[0].rotation.z = -steer * 5.5;
    if (this.door) { this.door.rotation.y = door * 1.12; this.roll(Math.min(1, window * 2)); }
  }

  /** Lets his window down by `t`: the pane is drawn in towards the waist within its own surface, so it never leaves the frame. */
  roll(t) {
    if (t === (this.rolled ?? 0)) return;
    this.rolled = t;
    const glass = this.panel.glass, { sunk } = this.kit, up = this.kit.door.glass.attributes.position.array;
    glass.visible = t < 0.99;
    if (!glass.visible) return;
    if (!this.own.includes(glass.geometry)) glass.geometry = this.mine(glass.geometry);
    const { position } = glass.geometry.attributes, p = position.array;
    for (let i = 0; i < p.length; i++) p[i] = up[i] + (sunk[i] - up[i]) * t;
    position.needsUpdate = true;
  }

  /** Brake lights: the tail lamps' own reds, brighter. */
  brake(on) {
    if (this.braking === on) return;
    this.braking = on;
    const now = this.shell.lamps.geometry.attributes.color, was = this.lit || this.kit.body.lamps.attributes.color;
    for (let i = 0; i < was.count; i++) if (was.getX(i) > 0.1 && was.getX(i) > was.getY(i) * 6 && was.getX(i) > was.getZ(i) * 6) now.setX(i, was.getX(i) * (on ? 4 : 1));
    now.needsUpdate = true;
  }

  /**
   * Pushes the metal in round a point (its own space), along `way`, by up to `deep` metres. Lamps, grille and plates go in whole.
   * As the hits on one side add up the lamp there breaks, the bonnet or boot lid buckles up, the glass above cracks and the bumper
   * comes off at that corner.
   */
  dent(at, way, deep, reach) {
    const { kit } = this, flat = Math.hypot(way.x, way.z) || 1, wx = way.x / flat, wz = way.z / flat;
    const zone = Math.abs(wz) > 0.55 ? (wz < 0 ? 'nose' : 'tail') : wx < 0 ? 'left' : 'right', end = zone === 'nose' || zone === 'tail', seed = 1.7 * ++this.dents;
    const before = this.hurt[zone], total = (this.hurt[zone] += deep), past = (v) => before < v && total >= v, side = Math.abs(at.x) > 0.08 ? Math.sign(at.x) : this.dents % 2 ? 1 : -1;
    const wide = Math.min(0.72, Math.max(0.42, reach * 0.75)), long = end ? 1 : 1.5, belt = kit.beltY ?? 9, ax = wz, az = -wx; // ax, az: along the metal
    const folds = [0, 1, 2].map((i) => { const a = end ? seed + i * 1.05 + 0.3 : 1.45 + i * 0.12, off = (i - 1) * wide * 0.32; return [Math.cos(a), Math.sin(a), off]; });
    const hit = { crease: 0 }, field = (x, y, z) => {
      const dx = x - at.x, dz = z - at.z, v = y - at.y, u = dx * ax + dz * az, n = dx * wx + dz * wz, d = Math.sqrt((u / long) ** 2 + 1.3 * v * v + n * n) / wide;
      hit.crease = 0;
      if (d >= 1) return 0;
      let k = (1 - d * d) ** 2;
      for (const [h, up, off] of folds) { const q = (u * h + v * up - off) / 0.05; if (q * q < 6) { const e = Math.exp(-q * q); hit.crease = Math.max(hit.crease, e); k *= 1 - 0.34 * e; } }
      return k * (1 - ease(belt - 0.12, belt + 0.03, y));
    };
    const blow = { at, wx: wx * deep, wz: wz * deep, deep, reach: wide * long, field, hit, zone, side, seed };
    if (kit.car && end) {
      const deck = kit.decks[zone], up = deck && total > 0.09 ? Math.min(0.17, total * 0.95) : 0;
      blow.lamp = past(0.065) ? kit.whole[(zone === 'nose' ? 0 : 5) + (side > 0 ? 1 : 0)] : null;
      blow.hang = past(0.14) ? 0.19 : 0;
      if (up > this.lift[zone]) { blow.up = up - this.lift[zone]; blow.deck = deck; blow.first = !this.lift[zone]; this.lift[zone] = up; }
    }
    if (kit.car && past(end ? 0.11 : 0.1) && kit.panes[zone]) this.crack(...kit.panes[zone], end ? (side > 0 ? 0.68 : 0.32) : 0.5, seed);
    for (const [part, set] of [['shell', this.shell], ['panel', this.panel], ['head', this.head]]) for (const [name, mesh] of Object.entries(set || {})) {
      const off = mesh.parent === this.door ? this.door.position : mesh.parent === this.fork ? this.fork.position : ORIGIN;
      if (name === 'glass') { if (part === 'shell' && end) this.uncover(mesh, blow); continue; }
      const near = mesh.geometry.boundingSphere || (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere);
      if (Math.hypot(near.center.x + off.x - at.x, near.center.y + off.y - at.y, near.center.z + off.z - at.z) > near.radius + blow.reach) continue;
      if (name === 'body') this.bend(mesh, part, off, blow); else this.shove(mesh, off, blow, name);
    }
  }

  /** How far a bonnet or a boot lid stands up at a place once it has buckled: its edge by the glass a little, the fold across it most. */
  buckle({ up, deck: [glass, tip], side }, x, y, z) {
    const { kit } = this, across = 1 - ease(0.56 * kit.halfWide, 0.7 * kit.halfWide, Math.abs(x)), out = Math.sign(tip - glass);
    if (!across || y < kit.deckY(z) - 0.12) return 0;
    const fold = mix(glass, tip, 0.5) + out * 0.13 * x * side, t = (z - glass) * out, f = (fold - glass) * out, all = (tip - glass) * out;
    if (t < -0.02 || t > all) return 0;
    return up * across * (t < f ? 0.42 * ease(-0.02, 0.03, t) + 0.58 * Math.max(0, t / f) : 1 - (t - f) / (all - f));
  }

  /** A bumper hanging: down at the corner that was hit, still held at the other. */
  hanging({ hang, side }, x) { const t = Math.min(1, Math.max(0, (side * x) / this.kit.halfWide * 0.5 + 0.5)); return hang * t * t; }

  /** Whether a piece this low and this far out is of the bumper at that end. */
  bumper(zone, low, high, off) {
    const { ends, floor, whole } = this.kit, z = (low[2] + high[2]) / 2 + off.z, out = zone === 'nose' ? ends[1] - z : z - ends[0];
    return high[1] < Math.min(floor + 0.34, whole[zone === 'nose' ? 0 : 5][1] - 0.03) && out < 0.55 && high[1] - low[1] < 0.4;
  }

  /** The painted skin: in with it, and the light on what has moved worked out afresh. */
  bend(mesh, part, off, blow) {
    const { at, wx, wz, reach, field, hit, up, deck, hang, zone, side, seed } = blow, { group, groups, geometry, pieces: set } = this.kit.supple[part];
    if (!this.own.includes(mesh.geometry)) mesh.geometry = this.loose(mesh, geometry); // the finer copy, from the first hit on
    const { position, normal, color } = mesh.geometry.attributes, p = position.array, n = normal.array, k = color.array, count = group.length, moved = new Uint8Array(groups);
    const loose = hang && set.low.map((low, q) => this.bumper(zone, low, set.high[q], off)), glass = deck && deck[0], out = deck && Math.sign(deck[1] - deck[0]);
    for (let i = 0; i < count; i++) {
      const j = i * 3, x = p[j] + off.x, y = p[j + 1] + off.y, z = p[j + 2] + off.z;
      let dy = 0, touched = false;
      if (Math.abs(x - at.x) < reach && Math.abs(z - at.z) < reach) {
        const f = field(x, y, z);
        if (f > 0) {
          touched = true;
          p[j] += wx * f; p[j + 2] += wz * f; dy -= blow.deep * f * 0.12;
          if (k[j] > 0.02) {
            const rough = 0.5 + 0.5 * Math.sin(y * 61 + seed) * Math.sin(x * 23 + z * 31);
            if (blow.deep > 0.05 && hit.crease * rough > 0.55 && f > 0.16) k[j] = k[j + 1] = k[j + 2] = -0.2 - 0.6 * rough;
            else { const s = 1 - 0.6 * ease(0.45, 0.85, f + 0.2 * rough); k[j] *= s; k[j + 1] *= s; k[j + 2] *= s; }
          }
        }
      }
      if (up) {
        const h = this.buckle(blow, x, y, z);
        if (h > 0) {
          touched = true; dy += h;
          const t = (z - glass) * out;
          if (blow.first && t < 0.035) k[j] = k[j + 1] = k[j + 2] = 0.012; // the gap that opens under its edge
          else if (blow.first && h > up * 0.86 && Math.sin(x * 47 + seed) > 0) k[j] = k[j + 1] = k[j + 2] = -0.55;
        }
      }
      if (loose && loose[set.of[(i / 3) | 0]]) { const h = this.hanging(blow, x); touched = true; dy -= h; p[j + 2] += Math.sign(z) * h * 0.3; p[j] += side * h * 0.1; }
      else if (loose && y < this.kit.floor + 0.3 && side * x > -0.1 && Math.abs(z - this.kit.ends[zone === 'nose' ? 1 : 0]) < 0.4) k[j] = k[j + 1] = k[j + 2] = 0.01; // the dark it leaves behind it
      if (touched) { p[j + 1] += dy; moved[group[i]] = 1; }
    }
    const sum = new Float32Array(groups * 3);
    for (let i = 0; i < count; i += 3) {
      const a = group[i], b = group[i + 1], c = group[i + 2];
      if (!moved[a] && !moved[b] && !moved[c]) continue;
      const j = i * 3, ux = p[j + 3] - p[j], uy = p[j + 4] - p[j + 1], uz = p[j + 5] - p[j + 2], vx = p[j + 6] - p[j], vy = p[j + 7] - p[j + 1], vz = p[j + 8] - p[j + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const g of [a, b, c]) { sum[g * 3] += x; sum[g * 3 + 1] += y; sum[g * 3 + 2] += z; }
    }
    for (let i = 0; i < count; i++) if (moved[group[i]]) {
      const j = i * 3, g = group[i] * 3, l = Math.hypot(sum[g], sum[g + 1], sum[g + 2]);
      if (l > 1e-9) { n[j] = sum[g] / l; n[j + 1] = sum[g + 1] / l; n[j + 2] = sum[g + 2] / l; }
    }
    position.needsUpdate = normal.needsUpdate = color.needsUpdate = true;
  }

  /** What is fixed to the skin: small things go in whole, turned with the metal behind them; lines and long strips follow it. */
  shove(mesh, off, blow, name) {
    const { kit } = this, { wx, wz, deep, field, up, hang, zone, lamp, side } = blow, g = mesh.geometry, { of, count, low, high, first } = piecesOf(g), k = g.attributes.color, lean = new Array(count).fill(null);
    let any = false;
    for (let q = 0; q < count; q++) {
      const lo = low[q], hi = high[q], mx = (lo[0] + hi[0]) / 2 + off.x, my = (lo[1] + hi[1]) / 2 + off.y, mz = (lo[2] + hi[2]) / 2 + off.z, sx = hi[0] - lo[0], sz = hi[2] - lo[2], size = Math.hypot(sx, hi[1] - lo[1], sz), i = first[q];
      if (kit.car && (my > kit.beltY + 0.02 || (mesh.parent !== this.door && Math.abs(mx) < kit.cabin[0] && mz > kit.cabin[1] && mz < kit.cabin[2]))) continue;
      const falls = hang && this.bumper(zone, lo, hi, off);
      if (name === 'trim' && kit.car && (size > 1 || (k.getX(i) < 0.0013 && k.getZ(i) > 0.00135 && size < 0.4))) { lean[q] = { follows: true, falls }; any = true; continue; }
      let x = mx, y = my, z = mz, axis = sx > sz ? 0 : 2, half = (axis ? sz : sx) / 2, broken = false;
      if (kit.car) for (const w of kit.whole) if (Math.hypot(w[0] - x, w[1] - y, w[2] - z) < (w[0] ? 0.42 : 0.36)) { [x, y, z] = w; axis = 0; half = 0.24; broken = w === lamp && !falls; break; }
      const much = kit.car ? 1 : 0.4, on = (t, h) => field(axis ? x : x + half * t, y + h, axis ? z + half * t : z) * much, middle = axis ? z : x;
      let a = on(-1, 0), b = on(1, 0), least = 0;
      if (a > 0 || b > 0) for (let t = -1; t <= 1; t += 0.25) for (const h of [-0.09, 0, 0.09]) least = Math.min(least, on(t, h) - mix(a, b, (t + 1) / 2)); // never deeper than the metal behind any of it
      a += least; b += least;
      if (falls || broken || least < 0 || a > 0 || b > 0) { lean[q] = { axis, from: middle - half, over: Math.max(0.01, half * 2), a, b, falls, broken, x, y, gone: broken && name === 'trim' && size < 0.16, first: i }; any = true; }
    }
    if (!any) return;
    const own = this.own.includes(g) ? g : this.loose(mesh), { position, color } = own.attributes, p = position.array;
    for (let i = 0; i < of.length * 3; i++) {
      const q = lean[of[(i / 3) | 0]];
      if (!q) continue;
      const j = i * 3, x = p[j] + off.x, y = p[j + 1] + off.y, z = p[j + 2] + off.z;
      if (q.gone) { for (let v = 0; v < 3; v++) p[j + v] = p[q.first * 3 + v]; continue; } // the rings of a smashed lamp
      const f = q.follows ? field(x, y, z) : mix(q.a, q.b, Math.min(1, Math.max(0, ((q.axis ? z : x) - q.from) / q.over))), d = f === 0 ? 0 : q.follows ? Math.max(0, f - 0.006 / deep) : f - 0.012 / deep; // a little less than the metal, to stay in front of it
      p[j] += wx * d; p[j + 1] -= deep * d * 0.12; p[j + 2] += wz * d;
      if (q.follows && up) p[j + 1] += this.buckle(blow, x, y, z);
      if (q.falls) { const h = this.hanging(blow, x); p[j + 1] -= h; p[j + 2] += Math.sign(z) * h * 0.3; p[j] += side * h * 0.1; if (!q.follows) p[j + 2] += Math.sign(z) * 0.02; }
      if (q.broken) { p[j + 1] -= 0.018 + 0.16 * side * (x - q.x); p[j] += 0.16 * side * (y - q.y); } // out of its seat, one end down
    }
    position.needsUpdate = true;
    if (lamp && name === 'lamps') {
      // put out: what it shows when it brakes is kept apart from what it shows now, so both go dark
      this.lit ??= kit.body.lamps.attributes.color.clone();
      for (let i = 0; i < color.count; i++) if (lean[of[(i / 3) | 0]]?.broken) { const v = 0.012 + 0.03 * Math.abs(Math.sin(((i / 3) | 0) * 7.3)); this.lit.setXYZ(i, v, v, v * 1.1); color.setXYZ(i, v, v, v * 1.1); }
      color.needsUpdate = true;
    }
    mesh.geometry = own;
  }

  /** The clear covers of the lamps that were hit are gone: their triangles are shrunk to nothing. */
  uncover(mesh, { zone, field, lamp }) {
    const { whole, beltY } = this.kit, gone = whole.slice(zone === 'nose' ? 0 : 5, zone === 'nose' ? 2 : 7).filter((w) => w === lamp || field(...w) > 0.12 || field(w[0] * 0.75, w[1], w[2]) > 0.2);
    if (!gone.length) return;
    if (!this.own.includes(mesh.geometry)) mesh.geometry = this.loose(mesh);
    const { position } = mesh.geometry.attributes, p = position.array;
    for (let j = 0; j < p.length; j += 9) if (p[j + 1] < beltY + 0.02 && gone.some((w) => Math.hypot(w[0] - p[j], w[1] - p[j + 1], w[2] - p[j + 2]) < 0.55)) for (let v = 3; v < 9; v++) p[j + v] = p[j + (v % 3)];
    position.needsUpdate = true;
  }

  /** A star of cracks in a pane, `map` being its surface: h and w are its size in metres, `across` where it was struck. */
  crack(map, h, w, across, seed) {
    const glass = this.shell.glass, { core } = this.kit, at = [], e = 0.01, o = map(0.4, across), a = new THREE.Vector3(...map(0.4 + e, across)), b = new THREE.Vector3(...map(0.4, across + e)), c = new THREE.Vector3(...o);
    const out = a.clone().sub(c).cross(b.sub(c)).normalize();
    if (out.x * (o[0] - core[0]) + out.y * (o[1] - core[1]) + out.z * (o[2] - core[2]) < 0) out.negate();
    const chance = (n) => { const v = Math.sin(n * 12.9898 + seed) * 43758.5453; return v - Math.floor(v); };
    const place = (x, y) => { const q = map(Math.min(0.97, Math.max(0.03, 0.4 + y / h)), Math.min(0.98, Math.max(0.02, across + x / w))); return new THREE.Vector3(...q).addScaledVector(out, 0.005); };
    const line = (p, q, thick) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, x = (-dy / l) * thick, y = (dx / l) * thick;
      const v = [place(p[0] - x, p[1] - y), place(p[0] + x, p[1] + y), place(q[0] + x * 0.6, q[1] + y * 0.6), place(q[0] - x * 0.6, q[1] - y * 0.6)];
      const turned = a.copy(v[1]).sub(v[0]).cross(b.copy(v[2]).sub(v[0])).dot(out) < 0;
      for (const i of turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) at.push(v[i].x, v[i].y, v[i].z);
    };
    const rays = 15, far = Math.min(0.55, w * 0.6), ring = Array.from({ length: rays }, (_, i) => {
      const t = (i + 0.7 * chance(i)) * (PI * 2 / rays), l = far * (0.45 + 0.55 * chance(i + 40)), way = [[0, 0]];
      for (let k = 1; k <= 4; k++) { const q = t + (chance(i * 9 + k) - 0.5) * 0.22, d = l * (k / 4) ** 1.2; way.push([Math.cos(q) * d, Math.sin(q) * d]); }
      for (let k = 1; k <= 4; k++) line(way[k - 1], way[k], 0.0042 - k * 0.0006);
      return way;
    });
    for (const k of [1, 2, 3]) for (let i = 0; i < rays; i++) if (chance(i * 3 + k * 50) > k * 0.17) line(ring[i][k], ring[(i + 1) % rays][k], 0.0022);
    const n = at.length / 3, star = new THREE.BufferGeometry(), facing = new Float32Array(n * 3), tint = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { facing.set([out.x, out.y, out.z], i * 3); tint.set([0.86, 0.92, 0.95, 0.7], i * 4); }
    star.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); star.setAttribute('normal', new THREE.BufferAttribute(facing, 3)); star.setAttribute('color', new THREE.BufferAttribute(tint, 4));
    this.swap(glass, mergeGeometries([glass.geometry, star], false));
  }

  /** Gives a mesh a geometry of its own in place of the one it had. */
  swap(mesh, g) {
    const i = this.own.indexOf(mesh.geometry);
    if (i >= 0) { mesh.geometry.dispose(); this.own[i] = g; } else this.own.push(g);
    mesh.geometry = g;
  }

  dispose() {
    this.root.removeFromParent();
    for (const g of this.own) g.dispose();
    if (this.gone) return; // its paint may be another's by now
    this.gone = true;
    spare[+this.fine].push(this.paint);
  }
}
