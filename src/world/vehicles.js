import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Cars (saloon, SUV, van and pickup) and the city bus, modelled in code. All face +Z.
// Each body style is four parts (paint, glass, trim, lamps) for close up, and one plain
// mesh for further off. Fleet draws either by instancing.

const PI = Math.PI;
const W = 1.01;      // half width of a car

const linear = (hex) => new THREE.Color(hex).toArray();
const C = {
  paint: [1, 1, 1], // on the far mesh, pure white is what takes the car's colour
  rubber: linear(0x0d0e10), chrome: linear(0xc8ccd2), alloy: linear(0x6b7179), rim: linear(0x8b929c), plate: linear(0xd9d4c0), stripe: linear(0x152c52),
  farGlass: linear(0x465366), glint: linear(0x9aabc4), deep: linear(0x141c28),
  sky: linear(0x8298b8), black: linear(0x090b0e), sheen: linear(0x3a4452), plastic: linear(0x1c1e22), mirror: linear(0x8694a8),
  head: [2.4, 2.15, 1.6], tail: [0.5, 0.006, 0.004], brake: [1.7, 0.04, 0.02], amber: [1.3, 0.5, 0.03], sign: [2.2, 1.7, 0.7],
  // lenses: the glass round the bulbs, the daytime running light and the foot of a tail lamp
  lensLow: [0.03, 0.045, 0.07], lensHigh: [0.7, 0.78, 0.9], running: [2.6, 2.7, 3], tailLow: [0.16, 0.002, 0.002],
};

/** Strips a geometry to what every part shares, so that any two can be merged; optionally coloured. */
function part(g, rgb) {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  if (rgb) {
    const a = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) a.set(rgb, i);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  return geo;
}
const merge = (list, rgb) => mergeGeometries(list.map((g) => part(g, rgb)), false);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const round = (w, h, d, r, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z);

const unit = (t) => Math.min(1, Math.max(0, t));

/** Vertex colours running from `low` to `high` as t(y, z) goes from 0 to 1. */
function gradient(g, t, low = C.black, high = C.sky) {
  const geo = part(g), p = geo.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = unit(t(p.getY(i), p.getZ(i)));
    for (let j = 0; j < 3; j++) a[i * 3 + j] = low[j] + (high[j] - low[j]) * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/**
 * Bakes the shade into a painted body: white, so that the car's colour still comes through,
 * falling off towards the sills and dark underneath and inside the arches. A van's load
 * space (behind z = load) also darkens towards its foot.
 */
function shade(geo, floor, load = -Infinity) {
  const p = geo.attributes.position, n = geo.attributes.normal, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = unit((y - floor) / 0.45);
    const panel = y > 1.08 && p.getZ(i) < load ? 0.68 + 0.32 * unit((y - 1.1) / 0.8) : 1;
    const k = (0.2 + 0.8 * t * (2 - t)) * panel * (n.getY(i) < -0.35 ? 0.1 : 1);
    a.fill(k, i * 3, i * 3 + 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** A bar of section sx by sz from point a to point b. */
function strut(a, b, sx, sz) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), length = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(length));
  return new THREE.BoxGeometry(sx, length, sz).applyQuaternion(q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

/**
 * A solid wedge on side s (+1 or -1): a box with its corners moved. low and high are
 * [x of the outer face, y and z at the rear, y and z at the front].
 */
function wedge(s, low, high) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, yr, zr, yf, zf] = p.getY(i) > 0 ? high : low;
    const front = p.getZ(i) > 0, out = p.getX(i) * s > 0;
    p.setXYZ(i, s * (out ? x : x - 0.09), front ? yf : yr, front ? zf : zr);
  }
  g.computeVertexNormals();
  return g;
}

/** A flat polygon through the points, turned to be seen from the side that `out` points to. */
function face(points, out) {
  let nx = 0, ny = 0, nz = 0; // Newell's normal
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  });
  const ring = nx * out[0] + ny * out[1] + nz * out[2] < 0 ? [...points].reverse() : points;
  const v = [];
  for (let i = 2; i < ring.length; i++) v.push(...ring[0], ...ring[i - 1], ...ring[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/** Joins edge k (point k to point k + 1) of each station to the next one's, smoothed. */
function skin(stations, k, out) {
  const quads = [];
  for (let i = 1; i < stations.length; i++) quads.push(face([stations[i - 1][k], stations[i - 1][k + 1], stations[i][k + 1], stations[i][k]], out));
  return toCreasedNormals(mergeGeometries(quads, false), 0.9);
}

/**
 * A bumper wrapped round the nose (s = 1) or the tail (s = -1). zm is where its face stands in
 * the middle. plan is [half width, how far it has fallen back] from the corner inwards, and
 * profile is [height, how far it is set in] from the bottom edge up and over.
 */
function bumper(s, zm, plan, profile) {
  const across = [...plan.map(([x, fall]) => [-x, fall]), ...[...plan].reverse()];
  const stations = across.map(([x, fall]) => profile.map(([y, set]) => [x, y, zm - s * (fall + set)]));
  const quads = [];
  for (let k = 0; k < profile.length - 1; k++) {
    const rise = profile[k + 1][0] - profile[k][0], run = profile[k + 1][1] - profile[k][1];
    // the normal of this strip in side view, pointing out of the bumper
    const out = run < -0.05 ? [0, -1, 0] : [0, run, s * rise];
    for (let i = 1; i < stations.length; i++) quads.push(face([stations[i - 1][k], stations[i - 1][k + 1], stations[i][k + 1], stations[i][k]], out));
  }
  return toCreasedNormals(mergeGeometries(quads, false), 0.9);
}

/** A mirror housing: a box drawn in towards its nose. */
function pod(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) p.setXY(i, p.getX(i) * 0.66, p.getY(i) * 0.5);
  g.computeVertexNormals();
  return g.translate(x, y, z);
}

/** Height of a profile [[z, y], ...] (back to front) at z. */
function heightAt(points, z) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < z) i++;
  const [z0, y0] = points[i - 1], [z1, y1] = points[i];
  return y0 + (y1 - y0) * Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
}

/**
 * Skins a run of cross-sections, back to front. Each is [z, the right-hand half of the outline
 * from bottom to top centre]; the left half is its mirror. Gentle bends (under `crease`
 * radians) shade smooth. warp(x, y, z), if given, moves each point along the car, and
 * bulge [back, front] domes the two end faces by that much.
 */
function loft(sections, warp, bulge, crease = 0.75) {
  const rings = sections.map(([z, half]) => {
    const ring = half.map(([x, y]) => [x, y, z]);
    // a point on the centre line is not mirrored
    for (let i = half.length - 2; i >= (half[0][0] ? 0 : 1); i--) ring.push([-half[i][0], half[i][1], z]);
    return ring;
  });
  const v = [], n = rings[0].length;
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  for (let s = 0; s < rings.length - 1; s++) {
    const a = rings[s], b = rings[s + 1];
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      tri(a[k], a[j], b[j]);
      tri(a[k], b[j], b[k]);
    }
  }
  for (const [ring, front] of [[rings[0], false], [rings[rings.length - 1], true]]) {
    const out = (front ? 1 : -1) * (bulge?.[front ? 1 : 0] ?? 0);
    const mid = [0, ring.reduce((sum, p) => sum + p[1], 0) / n, ring[0][2] + out];
    // a domed end has one more ring part way in
    const inner = out ? ring.map(([x, y, z]) => [x * 0.66, mid[1] + (y - mid[1]) * 0.6, z + out * 0.75]) : ring;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      if (out) {
        if (front) { tri(inner[k], ring[k], ring[j]); tri(inner[k], ring[j], inner[j]); }
        else { tri(inner[k], ring[j], ring[k]); tri(inner[k], inner[j], ring[j]); }
      }
      if (front) tri(mid, inner[k], inner[j]); else tri(mid, inner[j], inner[k]);
    }
  }
  if (warp) for (let i = 0; i < v.length; i += 3) v[i + 2] = warp(v[i], v[i + 1], v[i + 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return toCreasedNormals(g, crease);
}

// ------------------------------------------------------------------
// Body styles
// ------------------------------------------------------------------
// r: wheel radius. top: the line of bonnet, waist and boot, back to front. glass: where the
// glasshouse starts and ends, and its roofline. head and tail: lamp heights. quarter: how deep
// the rearmost pillar is.
const CARS = {
  saloon: {
    ends: [-2.38, 2.4], wheels: [-1.45, 1.5], r: 0.39, floor: 0.27,
    top: [[-2.38, 0.9], [-2.2, 1.01], [-1.55, 1.03], [0.95, 0.99], [1.7, 0.95], [2.15, 0.89], [2.4, 0.8]],
    glass: { z: [-1.66, 1.14], roof: [[-0.84, 1.44], [-0.3, 1.51], [0.2, 1.45]] },
    pillars: [-0.3], quarter: 0.32, seams: [0.66, -0.3, -1.0], head: 0.6, tail: 0.72, exhaust: true,
  },
  suv: {
    ends: [-2.32, 2.36], wheels: [-1.42, 1.48], r: 0.43, floor: 0.35,
    top: [[-2.32, 1.1], [-2.1, 1.15], [1.05, 1.13], [1.85, 1.08], [2.36, 0.96]],
    glass: { z: [-2.24, 1.22], roof: [[-1.98, 1.71], [-0.7, 1.8], [0.28, 1.73]] },
    pillars: [-0.3, -1.35], quarter: 0.24, seams: [0.7, -0.3, -1.0], head: 0.76, tail: 0.84, tall: true, rack: true, exhaust: true,
  },
  van: {
    ends: [-2.42, 2.45], wheels: [-1.55, 1.62], r: 0.41, floor: 0.34,
    top: [[-2.42, 1.1], [1.55, 1.13], [2.05, 1.08], [2.45, 0.94]],
    glass: { z: [0.22, 1.82], roof: [[0.34, 1.92], [1.02, 1.93]] },
    pillars: [], quarter: 0.14, seams: [1.52, 0.2, -1.0], head: 0.74, tail: 0.84, tall: true, cargo: true,
  },
  pickup: {
    ends: [-2.45, 2.44], wheels: [-1.55, 1.58], r: 0.43, floor: 0.4,
    top: [[-2.45, 0.98], [-0.62, 0.98], [-0.54, 1.13], [1.15, 1.14], [2.0, 1.1], [2.44, 0.98]],
    glass: { z: [-0.56, 1.36], roof: [[-0.46, 1.7], [0.05, 1.78], [0.52, 1.71]] },
    pillars: [0.2], quarter: 0.13, seams: [0.84, -0.45], head: 0.78, tail: 0.73, bed: true,
  },
};

// The far mesh's nose and tail lean back above the bumpers, so that they catch the sky
// instead of standing as flat slabs. noseZ and tailZ are where its two ends are at height y.
const lean = (def, y) => Math.max(0, y - def.floor - 0.2);
const noseZ = (def, y) => def.ends[1] - 0.3 * lean(def, y);
const tailZ = (def, y) => def.ends[0] + (def.cargo || def.bed ? 0.04 : def.tall ? 0.1 : 0.22) * lean(def, y);
/** The same as a warp for loft(), fading out over the last hand's breadth of each end. */
const raked = (def) => (x, y, z) => {
  const [back, front] = def.ends;
  return z + (noseZ(def, y) - front) * unit((z - front + 0.1) / 0.1) + (tailZ(def, y) - back) * unit((back + 0.1 - z) / 0.1);
};

/** 0 until `reach` short of an end, then curving round to 1 at the end itself: a quarter circle. */
const turn = (d, reach) => 1 - Math.sqrt(1 - unit(1 - d / reach) ** 2);

/**
 * The half outline of the close body at z, from the edge of the floor to the middle of the
 * top: tucked in at the sill, widest at mid-door, leaning in above that and rolled over into
 * the deck. Towards the ends it draws in on a curve.
 */
function section(def, z) {
  const [back, front] = def.ends, arc = def.r + 0.055;
  const d = Math.min(z - back, front - z);
  const t = Math.abs(2 * z - back - front) / (front - back);
  const wheel = def.wheels.find((w) => Math.abs(z - w) <= arc + 0.001);
  const arch = wheel === undefined ? 0 : def.r + Math.sqrt(Math.max(0, arc * arc - (z - wheel) ** 2));
  const w = W * (1 - 0.06 * t ** 4) * (1 - 0.17 * turn(d, 0.42)) + (arch ? 0.012 : 0);
  const yt = heightAt(def.top, z) - 0.08 * turn(d, 0.3);
  const yb = Math.max(def.floor + 0.09 * turn(d, 0.3), arch);
  let y = yb;
  const up = (to) => (y = Math.max(y + 0.008, to)); // over an arch the lines crowd upwards
  return [[w * 0.9, yb], [w * 0.975, up(yb + 0.05)], [w, up(def.floor + (yt - def.floor) * 0.52)], [w * 0.982, up(yt - 0.14)],
    [w * 0.952, up(yt - 0.07)], [w * 0.895, up(yt - 0.018)], [w * 0.73, up(yt + 0.012)], [w * 0.4, up(yt + 0.03)], [0, up(yt + 0.037)]];
}

/** The close body's side view as a warp: nose and tail curve back as they rise, and tuck in below. */
function swept(def) {
  const [back, front] = def.ends, stern = def.cargo ? 0.1 : def.tall || def.bed ? 0.4 : 0.8;
  return (x, y, z) => {
    const rise = Math.max(0, y - def.floor - 0.22);
    const fall = 0.12 * rise + 0.32 * rise * rise + 0.25 * Math.max(0, def.floor + 0.2 - y);
    return z - fall * unit((z - front + 0.4) / 0.4) ** 2 + fall * stern * unit((back + 0.4 - z) / 0.4) ** 2;
  };
}

/** The sheet metal below the windows: a rounded shell with the wheel arches cut into it. */
function lowerBody(def) {
  const [back, front] = def.ends, arc = def.r + 0.055;
  const zs = [back, back + 0.03, back + 0.11, back + 0.27, front - 0.27, front - 0.11, front - 0.03, front, ...def.top.map((p) => p[0]),
    ...def.wheels.flatMap((w) => [-1, -0.88, -0.52, 0, 0.52, 0.88, 1].map((c) => w + c * arc))]
    .sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > 0.022);
  return loft(zs.map((z) => [z, section(def, z)]), swept(def), [def.cargo || def.bed ? 0.015 : def.tall ? 0.03 : 0.05, 0.055], 1);
}

const _ray = new THREE.Ray(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _hit = new THREE.Vector3();
const AHEAD = new THREE.Vector3(0, 0, 1);

/**
 * The point on a shell's surface straight out from `from` along the level direction (dx, dz),
 * stood `proud` of it: how lamps and trim are laid on the curves.
 */
function onShell(shell, [x, y, z], dx, dz, proud = 0) {
  const p = shell.attributes.position;
  _ray.origin.set(x + dx * 4, y, z + dz * 4);
  _ray.direction.set(-dx, 0, -dz);
  let near = Infinity;
  for (let i = 0; i < p.count; i += 3) {
    const y0 = p.getY(i), y1 = p.getY(i + 1), y2 = p.getY(i + 2);
    if ((y0 > y && y1 > y && y2 > y) || (y0 < y && y1 < y && y2 < y)) continue;
    _a.fromBufferAttribute(p, i);
    _b.fromBufferAttribute(p, i + 1);
    _c.fromBufferAttribute(p, i + 2);
    if (_ray.intersectTriangle(_a, _b, _c, false, _hit)) near = Math.min(near, _hit.distanceTo(_ray.origin));
  }
  const out = (near < Infinity ? 4 - near : 0) + proud;
  return [x + dx * out, y, z + dz * out];
}

/**
 * A ribbon between two rows of points, shaded from `low` along the lower to `high` along the
 * upper. The rows run to the right as seen from outside, unless `flip`.
 */
function band(upper, lower, flip, high = C.black, low = high) {
  const v = [], c = [];
  for (let i = 1; i < upper.length; i++) {
    const quad = [[lower[i - 1], low], [lower[i], low], [upper[i], high], [upper[i - 1], high]];
    if (flip) quad.reverse();
    for (const k of [0, 1, 2, 0, 2, 3]) {
      v.push(...quad[k][0]);
      c.push(...quad[k][1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/** A round lens of radius r lying on a surface at `at`, whose outward normal is n. */
const spot = (r, at, n) => new THREE.CircleGeometry(r, 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(AHEAD, n)).translate(...at);

/**
 * One wheel arch on side s: the lip turned in over the tyre, the raised face of the arch and
 * the return that runs back into the body. Returns the three strips.
 */
function flare(s, z, r, floor, wide) {
  const arc = r + 0.055, dip = Math.asin((r - floor) / arc), grow = wide ? 0.02 : 0;
  const stations = Array.from({ length: 11 }, (_, i) => {
    const a = ((PI + 2 * dip) * i) / 10 - dip;
    const at = (x, radius) => [s * x, r + Math.sin(a) * radius, z + Math.cos(a) * radius];
    return [at(0.88, arc - 0.014), at(W + 0.012, arc - 0.006), at(W + 0.028, arc + 0.038 + grow), at(W - 0.05, arc + 0.095 + grow)];
  });
  return [0, 1, 2].map((k) => skin(stations, k, [s, 0, 0]));
}

/** Tyre, alloy and hub of radius r, outer face towards side (+1 or -1). */
const lathe = (points, segments) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
function wheel(side, x, r, z) {
  const flat = (radius, sides, y) => new THREE.CircleGeometry(radius, sides).rotateX(-PI / 2).translate(0, y, 0);
  // only what shows from outside: tread, rounded shoulder and side wall, and the dark behind the spokes
  const tyre = [lathe([[0.445, -0.14], [0.445, 0.11], [0.405, 0.17], [0.318, 0.145]], 14), flat(0.32, 14, 0.09)];
  const alloy = [lathe([[0.32, 0.125], [0.295, 0.17], [0.262, 0.105]], 14),
    new THREE.CylinderGeometry(0.062, 0.09, 0.07, 8, 1, true).translate(0, 0.125, 0), flat(0.062, 8, 0.16)];
  const spoke = [face([[-0.05, 0.145, 0.06], [0.05, 0.145, 0.06], [0.034, 0.145, 0.275], [-0.034, 0.145, 0.275]], [0, 1, 0]),
    ...[-1, 1].map((e) => face([[e * 0.05, 0.145, 0.06], [e * 0.034, 0.145, 0.275], [e * 0.034, 0.1, 0.275], [e * 0.05, 0.1, 0.06]], [e, 0, 0]))];
  for (let k = 0; k < 5; k++) alloy.push(...spoke.map((g) => g.clone().rotateY((k * PI * 2) / 5)));
  const place = (g) => g.scale(r / 0.445, r / 0.445, r / 0.445).rotateZ((-side * PI) / 2).translate(side * x, r, z);
  return [part(place(merge(tyre)), C.rubber), part(place(merge(alloy)), C.rim)];
}

function carParts(def) {
  const [back, front] = def.ends, { floor, r } = def;
  const top = (z) => heightAt(def.top, z), belt = (z) => top(z) - 0.02;
  const [g0, g1] = def.glass.z, roof = def.glass.roof;
  const first = roof[0], last = roof[roof.length - 1], high = Math.max(...roof.map((p) => p[1]));
  const deep = def.tall || def.bed;
  const shell = lowerBody(def);
  // seams: the shut lines, painted the car's own colour a shade darker
  const body = [shell], seams = [], glazing = [], trim = [], lamps = [];
  const dark = (...g) => trim.push(...g.map((p) => part(p, C.rubber)));
  const bright = (...g) => trim.push(...g.map((p) => part(p, C.chrome)));
  const lamp = (rgb, g) => lamps.push(part(g, rgb));
  const plate = (y, z, out) => {
    trim.push(part(box(0.46, 0.115, 0.015, 0, y, z), C.plate));
    trim.push(part(box(0.3, 0.034, 0.004, 0, y, z + out * 0.009), C.stripe)); // its lettering
  };

  // glasshouse: one tinted shell that leans in, with a painted roof and pillars laid over it.
  // Windscreen and rear window are bowed, their edges sweeping back towards the sides.
  const aft = def.cargo ? 0 : def.bed ? 0.03 : 0.08;
  const bow = (x, y, z) => z + (x / 0.9) ** 2 * (aft * unit((first[0] + 0.35 - z) / (first[0] + 0.35 - g0)) - 0.1 * unit((z - last[0] + 0.35) / (g1 - last[0] + 0.35)));
  const bowed = (x, y, z) => [x, y, bow(x, y, z)];
  const bend = (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, bow(p.getX(i), p.getY(i), p.getZ(i)));
    return g;
  };
  const pane = (z, y, wb, wt) => {
    const y0 = belt(z), yt = Math.max(y, y0 + 0.04), h = yt - y0, d = wb - wt;
    return [z, [[0, y0], [wb, y0], [wb - d * 0.32, y0 + h * 0.36], [wb - d * 0.66, y0 + h * 0.68], [wt, yt - Math.min(0.07, h * 0.3)],
      [wt * 0.84, yt - 0.004], [wt * 0.45, yt + 0.012], [0, yt + 0.016]]];
  };
  // the roofline, arched a little between its points
  const line = [first, ...roof.slice(1).flatMap((p, i) => [[(roof[i][0] + p[0]) / 2, (roof[i][1] + p[1]) / 2 + 0.012], p])];
  const swell = (z, end, top1) => pane((z + end) / 2, (belt(z) + top1) / 2 + 0.028, 0.905, 0.775); // half way down a screen
  glazing.push(gradient(loft([pane(g0, 0, 0.89, 0.83), swell(g0, first[0], first[1]), ...line.map(([z, y]) => pane(z, y, 0.91, 0.72)),
    swell(g1, last[0], last[1]), pane(g1, 0, 0.89, 0.83)], bow, null, 1), (y, z) => (y - belt(z)) / (high - belt(z)), C.deep));
  body.push(loft(line.map(([z, y]) => [z, [[0, y - 0.05], [0.7, y - 0.056], [0.742, y - 0.034], [0.69, y - 0.002], [0.5, y + 0.028], [0.26, y + 0.042], [0, y + 0.046]]]), bow, null, 1));
  for (const s of [-1, 1]) {
    const post = [[0.915, belt(g1), g1 - 0.04], [0.838, (belt(g1) + last[1]) / 2 + 0.012, (g1 + last[0]) / 2 - 0.02], [0.728, last[1] - 0.045, last[0]]]
      .map(([x, y, z]) => bowed(s * x, y, z));
    body.push(strut(post[0], post[1], 0.05, 0.07), strut(post[1], post[2], 0.048, 0.07));
    const q0 = g0 + 0.04, q1 = q0 + def.quarter;
    body.push(bend(wedge(s, [0.928, belt(q0), q0, belt(q1), q1], [0.745, first[1] - 0.052, first[0], first[1] - 0.045, first[0] + def.quarter * 0.45])));
    def.pillars.forEach((z, i) => {
      const y0 = belt(z), y1 = heightAt(line, z) - 0.04;
      const column = (dz) => [[0.916, y0], [0.838, (y0 + y1) / 2], [0.73, y1]].map(([x, y]) => [s * x, y, z + dz]);
      // the middle one is gloss black, of a piece with the glass, as on a real car
      if (i) body.push(band(column(s * 0.04), column(-s * 0.04), false));
      else glazing.push(band(column(s * 0.05), column(-s * 0.05), false, C.deep));
    });
    bright(strut(bowed(s * 0.915, belt(g0) + 0.012, g0 + def.quarter), bowed(s * 0.915, belt(g1) + 0.012, g1 - 0.14), 0.02, 0.022));
  }
  if (def.cargo) { // the van's load space
    const load = loft([[back + 0.02, 0.9], [back + 0.07, 0.945], [back + 0.2, 0.97], [first[0] + 0.03, 0.985]].map(([z, w]) => {
      const y0 = top(z) - 0.03;
      return [z, [[0, y0], [w, y0], [w * 0.99, 1.45], [w * 0.975, 1.66], [w * 0.945, 1.82], [w * 0.87, 1.915], [w * 0.7, 1.96], [w * 0.36, 1.983], [0, 1.99]]];
    }), null, null, 1);
    body.push(load);
    seams.push(box(1.6, 0.012, 0.012, 0, 1.14, back + 0.017), box(0.012, 0.8, 0.012, 0, 1.54, back + 0.017)); // the rear doors
    bright(box(0.16, 0.04, 0.02, 0.13, 1.22, back + 0.012));
    for (const s of [-1, 1]) {
      // a window in each rear door, in its rubber seal
      const port = (w, h, z) => new THREE.PlaneGeometry(w, h).rotateY(PI).translate(s * 0.41, 1.6, z);
      dark(port(0.66, 0.44, back + 0.01));
      glazing.push(gradient(port(0.58, 0.36, back + 0.002), (y) => (y - 1.42) / 0.36, C.deep));
      // the sliding door and the track it runs back along
      const at = (y, z) => onShell(load, [0, y, z], s, 0, 0.007);
      for (const z of [-1.0, 0.2]) seams.push(strut(at(1.16, z), at(1.7, z), 0.008, 0.014));
      seams.push(strut(at(1.7, -1.0), at(1.7, 0.2), 0.008, 0.014), strut(at(1.24, -2.12), at(1.24, -1.05), 0.016, 0.035));
    }
  }
  if (def.bed) {
    for (const s of [-1, 1]) body.push(round(0.14, 0.32, 1.86, 0.05, s * 0.93, 1.06, -1.52));
    body.push(round(1.96, 0.34, 0.14, 0.05, 0, 1.04, back + 0.08));
    dark(box(1.72, 0.04, 1.75, 0, 1.025, -1.51));
  }
  if (def.rack) for (const s of [-0.54, 0.54]) bright(box(0.05, 0.045, 1.6, s, high + 0.095, -0.82), box(0.05, 0.055, 0.05, s, high + 0.055, -0.1), box(0.05, 0.055, 0.05, s, high + 0.055, -1.55));

  for (const z of def.wheels) dark(box(1.3, 2 * r - floor, 2 * r, 0, r + floor / 2 + 0.01, z)); // the shadow inside the arches
  for (const s of [-1, 1]) {
    const flank = (y, z, proud) => onShell(shell, [0, y, z], s, 0, proud);
    for (const z of def.wheels) {
      trim.push(...wheel(s, 0.845, r, z));
      const arches = flare(s, z, r, floor, deep);
      if (deep) trim.push(...arches.map((g) => part(g, C.plastic))); // black cladding on the taller ones
      else body.push(...arches);
    }
    // mirrors, door seams, handles and sill
    const mz = g1 - 0.24, my = belt(mz) + 0.11;
    if (def.cargo) { // tall black mirrors on arms
      trim.push(part(box(0.13, 0.3, 0.1, s * 1.11, my + 0.02, mz), C.plastic));
      dark(box(0.2, 0.035, 0.05, s * 0.97, my - 0.05, mz));
      trim.push(part(box(0.1, 0.25, 0.012, s * 1.11, my + 0.02, mz - 0.054), C.mirror));
    } else {
      body.push(pod(0.19, 0.125, 0.15, s * 1.075, my, mz + 0.02));
      dark(box(0.13, 0.035, 0.05, s * 0.95, my - 0.045, mz));
      trim.push(part(box(0.15, 0.09, 0.012, s * 1.077, my, mz - 0.059), C.mirror));
    }
    for (const z of def.seams) {
      const ys = section(def, z).slice(1, 5).map((p) => p[1]);
      const column = (dz) => ys.map((y) => flank(y, z + dz, 0.005));
      seams.push(band(column(s * 0.005), column(-s * 0.005), false));
    }
    for (const z of def.seams.slice(1)) bright(box(0.024, 0.03, 0.15, ...flank(top(z) - 0.16, z + 0.16, 0.006)));
    const sill = box(0.06, 0.14, def.wheels[1] - def.wheels[0] - 2 * r - 0.11, s * 0.965, floor + 0.06, (def.wheels[0] + def.wheels[1]) / 2);
    trim.push(gradient(sill, (y) => (y - floor) / 0.13, C.rubber, C.sheen));

    // Head lamps: a swept, glassy lens that wraps round the corner, with two round projectors,
    // a running light along its brow and the indicator at its tip. Laid out by the angle from
    // straight ahead, so that it follows the curve of the nose.
    const h = def.head;
    const nose = (a, y, proud) => onShell(shell, [s * 0.3, y, front - 0.55], s * Math.sin(a), Math.cos(a), proud);
    const swing = (u) => 0.06 + 0.96 * u;
    const us = [0, 0.08, 0.22, 0.4, 0.58, 0.76, 0.9, 1];
    const brow = [0.006, 0.028, 0.042, 0.051, 0.059, 0.066, 0.066, 0.048], chin = [-0.022, -0.044, -0.056, -0.057, -0.049, -0.033, -0.012, 0.022];
    const run = (ys, proud, dy = 0, wider = 0) => us.map((u, i) => nose(swing(u) + wider * (2 * u - 1), h + ys[i] + dy, proud));
    bright(band(run(brow, 0.01, 0.008, 0.018), run(chin, 0.01, -0.008, 0.018), s < 0)); // the bezel
    lamps.push(band(run(brow, 0.016), run(chin, 0.016), s < 0, C.lensHigh, C.lensLow));
    lamps.push(band(run(brow, 0.021, -0.006).slice(1, 7), run(brow, 0.021, -0.02).slice(1, 7), s < 0, C.running));
    lamps.push(band([nose(swing(0.82), h + 0.022, 0.021), nose(swing(0.97), h + 0.034, 0.021)],
      [nose(swing(0.82), h - 0.012, 0.021), nose(swing(0.97), h + 0.012, 0.021)], s < 0, C.amber));
    for (const [u, y] of [[0.3, -0.008], [0.6, 0]]) {
      const a = swing(u), at = (da, dy) => new THREE.Vector3(...nose(a + da, h + y + dy, 0));
      const n = at(0.05, 0).sub(at(-0.05, 0)).cross(at(0, 0.03).sub(at(0, -0.03))).multiplyScalar(s).normalize();
      bright(spot(0.043, nose(a, h + y, 0.023), n)); // the projector's chrome collar
      lamp(C.head, spot(0.029, nose(a, h + y, 0.028), n));
    }

    // tail lamps: wide on a saloon or pickup, upright on the taller bodies, also wrapping round
    const tail = (a, y, proud) => onShell(shell, [s * 0.3, y, back + 0.55], s * Math.sin(a), -Math.cos(a), proud);
    const shape = def.tall
      ? { from: 0.66, span: 0.4, us: [0, 0.2, 0.4, 0.6, 0.8, 1], hi: [0.11, 0.135, 0.14, 0.14, 0.13, 0.1], lo: [-0.12, -0.148, -0.15, -0.15, -0.14, -0.12] }
      : { from: 0.2, span: 0.9, us: [0, 0.1, 0.25, 0.4, 0.56, 0.72, 0.86, 1], hi: [0.028, 0.052, 0.056, 0.059, 0.062, 0.064, 0.056, 0.03], lo: [-0.028, -0.054, -0.058, -0.06, -0.056, -0.05, -0.036, -0.004] };
    const middle = shape.hi.map((y, i) => (y + shape.lo[i]) / 2);
    const row = (ys, proud, dy = 0, wider = 0) => shape.us.map((u, i) => tail(shape.from + shape.span * u + wider * (2 * u - 1), def.tail + ys[i] + dy, proud));
    trim.push(part(band(row(shape.hi, 0.014, 0.012, 0.022), row(shape.lo, 0.014, -0.012, 0.022), s > 0), C.plastic));
    lamps.push(band(row(shape.hi, 0.025), row(middle, 0.025), s > 0, C.tail));
    lamps.push(band(row(middle, 0.025), row(shape.lo, 0.025), s > 0, C.tail, C.tailLow));
    lamps.push(band(row(middle, 0.031, 0.026).slice(1, -1), row(middle, 0.031, 0.002).slice(1, -1), s > 0, C.brake));
  }

  // Bumpers rolled round the nose and tail over a dark lower skirt, fading into the flanks:
  // in paint, or deep black plastic on the van.
  for (const [end, y0, y1] of [[1, floor + 0.02, floor + 0.23], [-1, floor + 0.03, floor + 0.235]]) {
    // [height, how far it stands out of the shell]
    const profile = [[y0, -0.04], [y0 + 0.045, 0.04], [y1 - 0.055, 0.052], [y1 - 0.012, 0.032], [y1, -0.03]];
    // close together round the corners, where the shell turns fastest
    const stations = [-1.42, -1.3, -1.17, -1.04, -0.88, -0.66, -0.35, 0, 0.35, 0.66, 0.88, 1.04, 1.17, 1.3, 1.42].map((a) => {
      const dx = Math.sin(a), dz = end * Math.cos(a);
      const keep = Math.abs(a) > 1.35 ? 0 : Math.abs(a) > 1.2 ? 0.6 : 1;
      const points = profile.map(([y, out]) => {
        // the shell's lower edge rises at the very end: nothing to measure from below that
        const [x, , z] = onShell(shell, [0, Math.max(y, floor + 0.1), end > 0 ? front - 0.5 : back + 0.5], dx, dz, Math.min(out, out * keep + 0.004));
        return [x, y, z];
      });
      return { dx, dz, points };
    });
    for (let k = 0; k < profile.length - 1; k++) {
      const rise = profile[k + 1][0] - profile[k][0], run = profile[k + 1][1] - profile[k][1];
      const quads = stations.slice(1).map(({ dx, dz, points }, i) => {
        const was = stations[i].points;
        return face([was[k], was[k + 1], points[k + 1], points[k]], [dx * rise, -run, dz * rise]);
      });
      const strip = toCreasedNormals(mergeGeometries(quads, false), 0.9);
      if (k === 0) dark(strip);
      else if (def.cargo) trim.push(part(strip, C.plastic));
      else body.push(strip);
    }
  }
  // an intake in the front bumper, and a fog lamp set in each corner of it
  const lip = (x) => onShell(shell, [x, floor + 0.125, front - 0.5], 0, 1, 0.056)[2];
  const low = (xs, y, out = 0) => xs.map((x) => [x, floor + y, lip(x) + out]);
  dark(band(low([-0.46, -0.23, 0, 0.23, 0.46], 0.15), low([-0.38, -0.19, 0, 0.19, 0.38], 0.066), false));
  for (const s of [-1, 1]) {
    const across = (x0, x1) => (s > 0 ? [x0, (x0 + x1) / 2, x1] : [-x1, -(x0 + x1) / 2, -x0]);
    dark(band(low(across(0.56, 0.75), 0.158), low(across(0.57, 0.73), 0.084), false));
    lamps.push(band(low(across(0.595, 0.72), 0.142, 0.006), low(across(0.6, 0.71), 0.104, 0.006), false, C.lensHigh));
  }
  // grille between the head lamps: a dark mouth in a chrome brow, with two bright bars
  const across = (w, y, proud) => [-1, -0.5, 0, 0.5, 1].map((t) => onShell(shell, [t * w, def.head + y, front - 0.5], 0, 1, proud));
  dark(band(across(0.31, 0.044, 0.01), across(0.25, -0.07, 0.01), false));
  for (const [w, y, tall] of [[0.315, 0.044, 0.014], [0.28, 0.004, 0.011], [0.255, -0.038, 0.011]]) bright(band(across(w, y + tall, 0.015), across(w, y, 0.015), false));
  // the cut of the boot lid or tailgate
  const cut = (y) => [-0.62, -0.31, 0, 0.31, 0.62].map((x) => onShell(shell, [-x, y, back + 0.5], 0, -1, 0.005));
  seams.push(band(cut(top(back) - 0.105), cut(top(back) - 0.117), false));
  const stern = (x, y, proud) => onShell(shell, [x, y, back + 0.5], 0, -1, proud)[2];
  if (def.exhaust) bright(box(0.14, 0.055, 0.09, 0.56, floor + 0.045, stern(0.56, floor + 0.13, 0.02)));
  plate(floor + 0.135, lip(0) + 0.006, 1);
  plate(def.tail - 0.01, stern(0, def.tail - 0.01, 0.01), -1);

  const load = def.cargo ? first[0] + 0.1 : undefined;
  // shade() paints over the colour: it is here only so that everything has one to be merged
  const lines = shade(merge(seams, C.paint), floor, load), tone = lines.attributes.color.array;
  for (let i = 0; i < tone.length; i++) tone[i] *= 0.5;
  return { body: mergeGeometries([shade(merge(body, C.paint), floor, load), lines], false), glass: merge(glazing), trim: merge(trim), lamps: merge(lamps) };
}

/**
 * A far wheel on side s, outer face at x, with the dark arch it sits in, which runs down to
 * the floor just behind that face. The inner face is left open: it is never seen.
 */
function farWheel(s, x, r, width, floor, z) {
  const arch = r + 0.07, dip = Math.asin((r - floor) / arch);
  const disc = (radius, sides, at, from, angle) => new THREE.CircleGeometry(radius, sides, from, angle).rotateY((s * PI) / 2).translate(s * at, r, z);
  return [
    part(disc(arch, 8, x - 0.015, -dip, PI + 2 * dip), C.black),
    part(new THREE.CylinderGeometry(r, r, width, 12, 1, true).rotateZ(PI / 2).translate(s * (x - width / 2), r, z), C.rubber),
    part(disc(r, 12, x, 0, 2 * PI), C.rubber),
  ];
}

/** The same car in a few hundred triangles and one mesh. */
function farCar(def) {
  const [back, front] = def.ends, { floor, r } = def;
  const top = (z) => heightAt(def.top, z);
  const [g0, g1] = def.glass.z, roof = def.glass.roof, last = roof[roof.length - 1];
  const list = [];
  const add = (rgb, ...g) => list.push(...g.map((p) => part(p, rgb)));
  add(C.paint, loft([back, back + 0.25, (back + front) / 2, front - 0.45, front].map((z, i) => {
    const w = i === 0 || i === 4 ? 0.88 : 0.975, yt = top(z) - (i === 0 || i === 4 ? 0.06 : 0);
    return [z, [[0, floor], [w * 0.92, floor], [w, floor + 0.17], [w, yt - 0.09], [w * 0.88, yt - 0.004], [0, yt + 0.025]]];
  }), raked(def)));
  const pane = (z, y, wt) => [z, [[0, top(z) - 0.03], [0.91, top(z) - 0.03], [wt, Math.max(y, top(z) + 0.02)], [0, Math.max(y, top(z) + 0.02) + 0.01]]];
  const high = Math.max(...roof.map((p) => p[1]));
  list.push(gradient(loft([pane(g0, 0, 0.83), ...roof.map(([z, y]) => pane(z, y, 0.72)), pane(g1, 0, 0.83)]), (y, z) => (y - top(z)) / (high - top(z))));
  const flat = high - 0.02; // a flat lid, clear of the glass along its whole length
  const ends = [[roof[0][0], flat], [last[0], flat]];
  add(C.paint, loft(ends.map(([z, y]) => [z, [[0, y - 0.04], [0.735, y - 0.045], [0.61, y + 0.035], [0, y + 0.045]]])));
  if (def.cargo) add(C.paint, box(1.88, 1.96 - 1.0, roof[0][0] - back, 0, 1.48, (roof[0][0] + back) / 2));
  if (def.bed) add(C.paint, box(2.0, 0.34, 0.14, 0, 1.04, back + 0.08), box(0.14, 0.32, 1.86, 0.93, 1.06, -1.52), box(0.14, 0.32, 1.86, -0.93, 1.06, -1.52));
  // two streaks of sky across the windscreen
  const screen = (x, t) => [x, top(g1) + 0.045 + (last[1] + 0.022 - top(g1) - 0.045) * t, g1 + (last[0] - g1) * t];
  for (const points of [[screen(-0.55, 0.12), screen(-0.39, 0.12), screen(-0.12, 0.92), screen(-0.24, 0.92)], [screen(-0.3, 0.12), screen(-0.26, 0.12), screen(0.01, 0.92), screen(-0.02, 0.92)]]) {
    list.push(gradient(face(points, [0, 1, 1]), (y) => (y - top(g1)) / (high - top(g1)), C.deep, C.glint));
  }
  // the number plate, and on a van its two rear doors
  const stern = (rgb, x0, x1, y0, y1, z) => add(rgb, face([[x0, y0, z(y0)], [x1, y0, z(y0)], [x1, y1, z(y1)], [x0, y1, z(y1)]], [0, 0, -1]));
  stern(C.plate, -0.23, 0.23, def.tail - 0.07, def.tail + 0.045, (y) => tailZ(def, y) - 0.022);
  if (def.cargo) {
    const doors = () => back - 0.006;
    for (const s of [-1, 1]) stern(C.farGlass, s * 0.1, s * 0.72, 1.42, 1.78, doors);
    stern(C.rubber, -0.012, 0.012, 1.0, 1.9, doors);
  }
  // bumpers, with the dark slot under each
  for (const [s, z] of [[1, front + 0.05], [-1, back - 0.05]]) {
    const y0 = floor + 0.01, y1 = floor + 0.22;
    add(def.cargo ? C.plastic : C.paint, bumper(s, z, [[0.955, 0.3], [0.86, 0]], [[y0, 0], [y1 - 0.05, 0], [y1, 0.06], [y1, 0.17]]));
    add(C.rubber, face([[-0.56, y0 + 0.015, z + s * 0.004], [0.56, y0 + 0.015, z + s * 0.004], [0.62, y0 + 0.09, z + s * 0.004], [-0.62, y0 + 0.09, z + s * 0.004]], [0, 0, s]));
  }
  const nose = (rgb, points, out) => add(rgb, face(points.map(([x, y]) => [x, def.head + y, noseZ(def, def.head + y) + out]), [0, 0, 1]));
  nose(C.rubber, [[-0.3, 0.04], [0.3, 0.04], [0.25, -0.065], [-0.25, -0.065]], 0.012);
  const sz0 = def.wheels[0] + r + 0.09, sz1 = def.wheels[1] - r - 0.09;
  const mid = def.pillars[0];
  for (const s of [-1, 1]) {
    for (const z of def.wheels) {
      list.push(...farWheel(s, 1.005, r, 0.3, floor, z));
      add(C.alloy, new THREE.CircleGeometry(r * 0.64, 8).rotateY((s * PI) / 2).translate(s * 1.009, r, z));
    }
    add(C.rubber, face([[s * 0.979, floor, sz0], [s * 0.979, floor, sz1], [s * 0.979, floor + 0.17, sz1], [s * 0.979, floor + 0.17, sz0]], [s, 0, 0]));
    if (mid !== undefined) {
      const y = heightAt(roof, mid) - 0.025;
      add(C.rubber, face([[s * 0.918, top(mid) - 0.02, mid - 0.05], [s * 0.918, top(mid) - 0.02, mid + 0.05], [s * 0.732, y, mid + 0.05], [s * 0.732, y, mid - 0.05]], [s, 0.3, 0]));
    }
    add(def.cargo ? C.plastic : C.paint, pod(0.18, def.cargo ? 0.28 : 0.12, 0.14, s * 1.06, top(g1 - 0.24) + 0.09, g1 - 0.22));
    nose(C.rubber, [[s * 0.34, -0.07], [s * 0.86, -0.062], [s * 0.82, 0.066], [s * 0.34, 0.04]], 0.01);
    nose(C.head, [[s * 0.4, -0.04], [s * 0.82, -0.038], [s * 0.79, 0.04], [s * 0.4, 0.02]], 0.015);
    add([1.5, 0.02, 0.015], new THREE.PlaneGeometry(def.tall ? 0.13 : 0.36, def.tall ? 0.26 : 0.1).rotateY(PI).translate(s * (def.tall ? 0.73 : 0.6), def.tail, tailZ(def, def.tail) - 0.025));
  }
  return mergeGeometries(list, false);
}

/**
 * The soft contact shadow under a car: a blurred oblong, darker still where the four tyres meet
 * the road, and unlit, so that it never mirrors the sky. One unit across and along is the car's
 * half width and half length.
 */
function contactShadow() {
  const wide = 32, long = 64, data = new Uint8Array(wide * long * 4);
  const ease = (a, b, x) => { const t = unit((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  for (let j = 0; j < long; j++) {
    for (let i = 0; i < wide; i++) {
      const x = Math.abs((i + 0.5) / wide - 0.5) * 2.7, z = Math.abs((j + 0.5) / long - 0.5) * 2.3 * 2.35; // metres, on a car
      const qx = x - 0.5, qz = z - 1.8; // an oblong with round corners
      const edge = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.45;
      const body = 0.72 * (1 - ease(-0.25, 0.34, edge));
      const tyre = 1 - ease(0.25, 1, Math.hypot((x - 0.86) / 0.36, (z - 1.48) / 0.6));
      data.fill(Math.round(255 * (1 - (1 - body) * (1 - 0.7 * tyre))), (j * wide + i) * 4, (j * wide + i) * 4 + 4);
    }
  }
  const alphaMap = new THREE.DataTexture(data, wide, long);
  alphaMap.magFilter = THREE.LinearFilter;
  alphaMap.minFilter = THREE.LinearMipmapLinearFilter;
  alphaMap.generateMipmaps = true;
  alphaMap.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(2.7, 2.3).rotateX(-PI / 2).translate(0, 0.035, 0);
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  return { geometry, material };
}

// ------------------------------------------------------------------
// The city bus
// ------------------------------------------------------------------
const BUS = { back: -5.2, front: 5.2, wheels: [-3.1, 3.3], r: 0.52 };

function busBody(segments) {
  const { back, front, wheels, r } = BUS, a = r + 0.06;
  const arches = wheels.flatMap((w) => segments.map((c) => w + c * a));
  return loft([back, back + 0.16, ...arches, front - 0.16, front].sort((p, q) => p - q).map((z) => {
    const end = z === back || z === front ? 0.95 : 1, wheel = wheels.find((w) => Math.abs(z - w) <= a + 0.001);
    const yb = Math.max(0.45, wheel === undefined ? 0 : r + Math.sqrt(Math.max(0, a * a - (z - wheel) ** 2)));
    const w = 1.29 * end;
    return [z, [[0, yb], [w * 0.94, yb], [w, yb + 0.1], [w, 1.4], [w * 0.97, 1.47], [0, 1.48]]];
  }));
}

/** The roof and the window band, shared by both levels of detail. */
function busTop() {
  const { back, front } = BUS;
  const roof = loft([back, back + 0.18, front - 0.18, front].map((z, i) => {
    const k = i === 0 || i === 3 ? 0.93 : 1;
    return [z, [[0, 2.52], [1.285 * k, 2.52], [1.275 * k, 2.82], [1.08 * k, 3.02 * k + 0.12], [0, 3.09]]];
  }));
  const glass = loft([back + 0.05, front - 0.04].map((z) => [z, [[0, 1.44], [1.26, 1.44], [1.245, 2.56], [0, 2.57]]]));
  return { roof, glass };
}

function busParts() {
  const { back, front, wheels, r } = BUS;
  const { roof, glass } = busTop();
  const body = [busBody([-1, -0.87, -0.5, 0, 0.5, 0.87, 1]), roof, round(1.8, 0.24, 3, 0.1, 0, 3.17, -1.2), box(2.4, 0.55, 0.05, 0, 1.68, back + 0.02)];
  const glazing = [glass, box(2.34, 1.5, 0.05, 0, 1.82, front + 0.005)];
  const trim = [], lamps = [];
  const add = (rgb, ...g) => trim.push(...g.map((p) => part(p, rgb)));
  const lamp = (rgb, g) => lamps.push(part(g, rgb));
  for (const z of wheels) add(C.rubber, box(1.8, 0.66, 1.1, 0, 0.74, z));
  for (const s of [-1, 1]) {
    for (const z of wheels) {
      trim.push(...wheel(s, 1.15, r, z));
      add(C.rubber, new THREE.TorusGeometry(r + 0.075, 0.04, 3, 10, PI).rotateY(PI / 2).translate(s * 1.29, r, z));
    }
    for (const z of [-5.05, -3.85, -2.6, -1.3, 0, 1.3, 2.6, 3.85, 5.05]) add(C.rubber, box(0.04, 1.1, 0.09, s * 1.262, 2.0, z));
    add(C.stripe, box(0.02, 0.2, front - back - 0.3, s * 1.292, 1.27, 0));
    add(C.chrome, box(0.02, 0.035, front - back - 0.3, s * 1.265, 1.49, 0));
    add(C.rubber, box(0.06, 0.06, 0.34, s * 1.32, 2.42, front + 0.08), box(0.12, 0.36, 0.16, s * 1.42, 2.22, front + 0.24));
    add(C.rubber, box(0.4, 0.2, 0.05, s * 0.9, 0.86, front - 0.01), box(0.18, 0.36, 0.05, s * 1.06, 1.15, back + 0.01));
    lamp(C.head, box(0.28, 0.09, 0.02, s * 0.9, 0.86, front + 0.02));
    lamp(C.tail, box(0.1, 0.28, 0.02, s * 1.06, 1.15, back - 0.02));
  }
  for (const z of [4.45, -0.65]) add(C.rubber, box(0.03, 2.02, 1.12, -1.296, 1.52, z)); // doors, on the kerb side
  for (const z of [4.18, 4.72, -0.92, -0.38]) glazing.push(box(0.02, 1.55, 0.44, -1.312, 1.62, z));
  add(C.rubber, round(2.56, 0.26, 0.24, 0.08, 0, 0.6, front - 0.05), round(2.56, 0.26, 0.24, 0.08, 0, 0.6, back + 0.05));
  add(C.rubber, box(0.07, 1.5, 0.03, 0, 1.82, front + 0.035), box(1.7, 0.36, 0.05, 0, 2.8, front - 0.005));
  add(C.plate, box(0.5, 0.12, 0.02, 0, 0.66, front + 0.075), box(0.5, 0.12, 0.02, 0, 0.66, back - 0.075));
  lamp([1.6, 0.9, 0.15], box(1.3, 0.17, 0.02, 0, 2.8, front + 0.03)); // destination board
  return { body: shade(merge(body), 0.45), glass: merge(glazing.map((g) => gradient(g, (y) => (y - 1.3) / 1.25))), trim: merge(trim), lamps: merge(lamps) };
}

function farBus() {
  const { back, front, wheels, r } = BUS;
  const { roof, glass } = busTop();
  const list = [part(busBody([-1, 0, 1]), C.paint), part(roof, C.paint), part(glass, C.farGlass)];
  const add = (rgb, ...g) => list.push(...g.map((p) => part(p, rgb)));
  for (const s of [-1, 1]) {
    for (const z of wheels) list.push(...farWheel(s, 1.31, r, 0.34, 0.45, z));
    for (const z of [-3.85, -1.3, 1.3, 3.85]) add(C.rubber, box(0.04, 1.1, 0.12, s * 1.262, 2.0, z));
    add(C.head, new THREE.PlaneGeometry(0.3, 0.1).translate(s * 0.9, 0.86, front + 0.01));
    add([1.5, 0.02, 0.015], new THREE.PlaneGeometry(0.12, 0.28).rotateY(PI).translate(s * 1.06, 1.15, back - 0.01));
  }
  return mergeGeometries(list, false);
}

/** A cab's lit roof sign, sized to sit on the saloon. */
const taxiSign = () => mergeGeometries([
  part(box(0.78, 0.05, 0.3, 0, 1.56, -0.36), C.rubber),
  part(round(0.66, 0.15, 0.22, 0.05, 0, 1.655, -0.36), C.sign),
], false);

// ------------------------------------------------------------------
// Materials
// ------------------------------------------------------------------
// Nothing tells the vehicles the time of day, so their lamps read it off the sky light as they
// are drawn: it is pale by day, whatever the weather, and deep blue from dusk on.
const daylight = { value: 1 };
let skyLight;
function readDaylight(renderer, scene) {
  if (skyLight?.parent !== scene) skyLight = scene.children.find((o) => o.isHemisphereLight);
  daylight.value = skyLight ? unit((skyLight.color.g - 0.28) / 0.12) : 1;
}

/** Tinted glass that mirrors the sky enough not to read as a black slab, without blowing out to white. */
function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 1 }); // the tint is in the geometry
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vPane;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPane = position;');
    shader.fragmentShader = `varying vec3 vPane;\n${shader.fragmentShader}`.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #ifdef USE_ENVMAP
        // the street in the glass: dark fronts under a broken skyline, and a slanting glint
        vec3 seen = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
        float skyline = 0.05 + 0.2 * fract(sin(floor(atan(seen.x, seen.z) * 5.0) * 12.9898) * 43758.5453);
        radiance *= 1.35 * mix(0.45, 1.0, smoothstep(skyline - 0.025, skyline + 0.025, seen.y));
        float run = fract(vPane.z * 0.5 + vPane.x * 0.4 - vPane.y * 0.7);
        radiance *= 1.0 + 1.1 * (1.0 - smoothstep(0.05, 0.09, abs(run - 0.3))) + 0.7 * (1.0 - smoothstep(0.01, 0.03, abs(run - 0.48)));
      #endif`);
  };
  return m;
}

/**
 * Lacquered paint. The sky map is soft all round, which leaves paint looking like putty, so
 * the lacquer is given a street to mirror: dark road up to a crisp horizon, bright sky above.
 * A class, so that a clone of the material keeps it.
 */
class Paint extends THREE.MeshPhysicalMaterial {
  onBeforeCompile(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( USE_ENVMAP ) && defined( USE_CLEARCOAT )
        float up = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix).y;
        float open = smoothstep(-0.05, 0.07, up);
        float horizon = open * (1.0 - smoothstep(0.1, 0.55, up)); // the pale band low in the sky
        clearcoatRadiance *= mix(0.3, 2.0 + 2.0 * horizon, open);
        radiance *= mix(0.65, 1.05 + 0.35 * horizon, open);
      #endif`);
  }

  customProgramCacheKey() {
    return 'car-paint';
  }
}

/** Tyres and alloys in one material: dark vertex colours are rubber, bright ones chrome. */
function trimMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.8, 0.24, step(0.2, vColor.g));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(0.0, 0.95, step(0.2, vColor.g));');
  };
  return m;
}

/** Lamps and lit signs: full strength after dark, and held under the glow's threshold by day. */
function lampMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeRender = readDaylight;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDay = daylight;
    shader.fragmentShader = `uniform float uDay;\n${shader.fragmentShader}`.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb *= mix(1.0, 0.7 / (0.7 + max(vColor.r, max(vColor.g, vColor.b))), uDay);');
  };
  return m;
}

/** The far mesh: only its white vertices take the car's colour, and lamps (over 1) glow if lit, after dark. */
function farMaterial(lit) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  if (lit) m.onBeforeRender = readDaylight;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if (color != vec3(1.0)) vColor.rgb = color;');
    if (!lit) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (vColor.r > 1.001) diffuseColor.rgb *= 0.12;');
      return;
    }
    shader.uniforms.uDay = daylight;
    shader.fragmentShader = `uniform float uDay;\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lampPeak = max(vColor.r, max(vColor.g, vColor.b));
        if (lampPeak > 1.001) diffuseColor.rgb *= mix(1.0, 0.4 / lampPeak, uDay);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += max(vColor.rgb - 1.0, 0.0) * (1.0 - uDay);');
  };
  m.customProgramCacheKey = () => `car-far-${lit}`;
  return m;
}

let cars;
/**
 * Built once. types: [{ body, glass, trim, lamps }] for saloon, SUV, van, pickup (the first
 * `civil` of them) and bus; far: the one-mesh version of each; size: half length, half width, height.
 */
export function carKit() {
  return (cars ??= {
    types: [...Object.values(CARS).map(carParts), busParts()],
    far: [...Object.values(CARS).map(farCar), farBus()],
    civil: Object.keys(CARS).length,
    size: [{ hl: 2.35, hw: 1, h: 1.52 }, { hl: 2.35, hw: 1, h: 1.86 }, { hl: 2.45, hw: 1, h: 1.94 }, { hl: 2.45, hw: 1, h: 1.79 }, { hl: 5.3, hw: 1.3, h: 3.2 }],
    axles: [...Object.values(CARS).map((c) => ({ z: c.wheels[1], r: c.r })), { z: BUS.wheels[1], r: BUS.r }], // the front one
    sign: taxiSign(),
    shadow: contactShadow(),
    materials: {
      body: new Paint({ vertexColors: true, roughness: 0.3, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.05 }),
      glass: glassMaterial(),
      trim: trimMaterial(),
      lamps: lampMaterial(),
      lampsOff: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x808080 }), // lenses still read red and silver
      far: farMaterial(true),
      farOff: farMaterial(false),
    },
    // silver, black, grey, deep red and deep blue: yellow is for cabs alone
    colors: [0xadb2b8, 0x101114, 0x595e65, 0x63101a, 0x152c52, 0xadb2b8, 0x101114, 0x595e65].map((c) => new THREE.Color(c)),
    taxi: new THREE.Color(0xf6b40e),
    bus: [0xadb2b8, 0xadb2b8, 0x1b3560].map((c) => new THREE.Color(c)),
  });
}

const upload = (attribute, length) => {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, length);
  attribute.needsUpdate = true;
};

const _foot = new THREE.Matrix4();

/**
 * Many vehicles for few draw calls: the close ones part by part, the rest as one mesh a style.
 * counts: how many of each style there can ever be. Refill with begin(), add() and end().
 */
export class Fleet {
  constructor(group, counts, { lit = true, nearMax = 96 } = {}) {
    const kit = carKit();
    this.meshes = [];
    const make = (geometry, material, capacity, painted) => {
      const m = new THREE.InstancedMesh(geometry, material, capacity);
      if (painted) m.setColorAt(0, kit.colors[0]);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      m.receiveShadow = true;
      group.add(m);
      this.meshes.push(m);
      return m;
    };
    this.types = kit.types.map((type, t) => counts[t] ? {
      near: Object.entries(type).map(([name, geometry]) => {
        const material = name === 'lamps' && !lit ? kit.materials.lampsOff : kit.materials[name];
        const m = make(geometry, material, Math.min(counts[t], nearMax), name === 'body');
        m.castShadow = name === 'body';
        return m;
      }),
      far: make(kit.far[t], lit ? kit.materials.far : kit.materials.farOff, counts[t], true),
      foot: new THREE.Vector3(kit.size[t].hw, 1, kit.size[t].hl),
    } : null);
    // one more draw call for the whole fleet: the shadows under every car of it, near or far
    this.shadows = make(kit.shadow.geometry, kit.shadow.material, Math.max(1, counts.reduce((sum, n) => sum + n, 0)), false);
  }

  begin() {
    for (const m of this.meshes) m.count = 0;
  }

  add(type, matrix, color, close) {
    const { near, far, foot } = this.types[type];
    const full = close && near[0].count < near[0].instanceMatrix.count;
    for (const m of full ? near : [far]) {
      m.setMatrixAt(m.count, matrix);
      if (m.instanceColor) m.setColorAt(m.count, color);
      m.count++;
    }
    this.shadows.setMatrixAt(this.shadows.count++, _foot.copy(matrix).scale(foot));
  }

  end() {
    for (const m of this.meshes) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      upload(m.instanceMatrix, m.count * 16);
      if (m.instanceColor) upload(m.instanceColor, m.count * 3);
    }
  }
}

/** Cars standing at the kerb: items [{x, z, yaw}]. Returns something with update(focus). */
export function parkedCars(group, items) {
  const kit = carKit(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const placed = items.map((c, i) => ({
    x: c.x, y: 0, z: c.z, yaw: c.yaw, ...kit.size[i % kit.civil], type: i % kit.civil, color: kit.colors[(i * 5) % kit.colors.length],
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), q.setFromAxisAngle(up, c.yaw), one),
  }));
  const counts = kit.types.map((_, t) => placed.filter((c) => c.type === t).length);
  const fleet = new Fleet(group, counts, { lit: false, nearMax: 48 });
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    cars: placed,
    shown: [], // those drawn: the ones a shot can hit
    refresh() { last.x = 1e9; }, // one has gone, or come back
    update(focus) {
      if (last.distanceToSquared(focus) < 36) return;
      last.copy(focus);
      this.shown.length = 0;
      fleet.begin();
      for (const c of placed) {
        if (c.gone) continue;
        const d2 = (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2;
        if (focus.y >= 320 || d2 >= 340 * 340) continue;
        this.shown.push(c);
        fleet.add(c.type, c.matrix, c.color, d2 + focus.y ** 2 < 70 * 70);
      }
      fleet.end();
    },
  };
}
