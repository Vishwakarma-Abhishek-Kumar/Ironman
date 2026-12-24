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
  rubber: linear(0x0d0e10), chrome: linear(0xc8ccd2), alloy: linear(0x6b7179), plate: linear(0xd9d4c0), stripe: linear(0x152c52), farGlass: linear(0x465366),
  sky: linear(0x8298b8), black: linear(0x090b0e), sheen: linear(0x3a4452), plastic: linear(0x1c1e22), mirror: linear(0x8694a8),
  head: [2.4, 2.15, 1.6], tail: [0.5, 0.006, 0.004], brake: [1.7, 0.04, 0.02], amber: [1.3, 0.5, 0.03], sign: [2.2, 1.7, 0.7],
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
 * falling to black at the sills and dark underneath and inside the arches. A van's load
 * space (behind z = load) also darkens towards its foot.
 */
function shade(geo, floor, load = -Infinity) {
  const p = geo.attributes.position, n = geo.attributes.normal, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = unit((y - floor) / 0.5);
    const panel = y > 1.08 && p.getZ(i) < load ? 0.68 + 0.32 * unit((y - 1.1) / 0.8) : 1;
    const k = (0.07 + 0.93 * t * (2 - t)) * panel * (n.getY(i) < -0.35 ? 0.4 : 1);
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

/** Height of a profile [[z, y], ...] (back to front) at z. */
function heightAt(points, z) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < z) i++;
  const [z0, y0] = points[i - 1], [z1, y1] = points[i];
  return y0 + (y1 - y0) * Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
}

/**
 * Skins a run of cross-sections, back to front. Each is [z, the right-hand half of the outline
 * from bottom centre to top centre]; the left half is its mirror. Gentle bends shade smooth.
 */
function loft(sections) {
  const rings = sections.map(([z, half]) => {
    const ring = half.map(([x, y]) => [x, y, z]);
    for (let i = half.length - 2; i > 0; i--) ring.push([-half[i][0], half[i][1], z]);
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
    const mid = [0, ring.reduce((sum, p) => sum + p[1], 0) / n, ring[0][2]];
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      if (front) tri(mid, ring[k], ring[j]); else tri(mid, ring[j], ring[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return toCreasedNormals(g, 0.75);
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

/** The sheet metal below the windows, with the wheel arches cut into it. */
function lowerBody(def) {
  const [back, front] = def.ends, arc = def.r + 0.055;
  const zs = [back, back + 0.08, back + 0.24, front - 0.3, front - 0.1, front, ...def.top.map((p) => p[0]),
    ...def.wheels.flatMap((w) => [-1, -0.87, -0.5, 0, 0.5, 0.87, 1].map((c) => w + c * arc))]
    .sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > 0.035);
  return loft(zs.map((z) => {
    const end = Math.max(0, 1 - Math.min(z - back, front - z) / 0.24) ** 2; // rounds nose and tail
    const t = Math.abs(2 * z - back - front) / (front - back);
    const wheel = def.wheels.find((w) => Math.abs(z - w) <= arc + 0.001);
    const arch = wheel === undefined ? 0 : def.r + Math.sqrt(Math.max(0, arc * arc - (z - wheel) ** 2));
    const w = W * (1 - 0.065 * t ** 4) * (1 - 0.08 * end) + (arch ? 0.015 : 0);
    const yt = heightAt(def.top, z) - 0.08 * end;
    const yb = Math.max(def.floor + 0.09 * end, arch);
    const low = yb + 0.06, shoulder = Math.max(low + 0.03, yt - 0.09);
    const waist = Math.max(low + 0.015, Math.min(def.floor + (yt - def.floor) * 0.58, shoulder - 0.015)); // runs straight past the arches
    const edge = Math.max(shoulder + 0.015, yt - 0.012), crown = Math.max(shoulder + 0.022, yt + 0.022);
    return [z, [[0, yb], [w * 0.84, yb], [w * 0.97, low], [w, waist], [w * 0.965, shoulder], [w * 0.88, edge], [w * 0.5, crown], [0, crown + 0.008]]];
  }));
}

/** Tyre, alloy and hub of radius r, outer face towards side (+1 or -1). */
const lathe = (points, segments) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
function wheel(side, x, r, z) {
  const tyre = [lathe([[0.3, -0.14], [0.41, -0.165], [0.445, -0.11], [0.445, 0.11], [0.41, 0.165], [0.31, 0.14]], 14),
    lathe([[0.28, 0.09], [0.001, 0.092]], 14)];
  const alloy = [lathe([[0.32, 0.125], [0.295, 0.17], [0.262, 0.105]], 14), new THREE.CylinderGeometry(0.07, 0.095, 0.07, 6).translate(0, 0.128, 0)];
  for (let k = 0; k < 5; k++) alloy.push(box(0.065, 0.03, 0.22, 0, 0.12, 0.165).rotateY((k * PI * 2) / 5));
  const place = (g) => g.scale(r / 0.445, r / 0.445, r / 0.445).rotateZ((-side * PI) / 2).translate(side * x, r, z);
  return [part(place(merge(tyre)), C.rubber), part(place(merge(alloy)), C.alloy)];
}

function carParts(def) {
  const [back, front] = def.ends, { floor, r } = def;
  const top = (z) => heightAt(def.top, z), belt = (z) => top(z) - 0.02;
  const [g0, g1] = def.glass.z, roof = def.glass.roof;
  const first = roof[0], last = roof[roof.length - 1], high = Math.max(...roof.map((p) => p[1]));
  const body = [lowerBody(def)], trim = [], lamps = [];
  const dark = (...g) => trim.push(...g.map((p) => part(p, C.rubber)));
  const bright = (...g) => trim.push(...g.map((p) => part(p, C.chrome)));
  const lamp = (rgb, g) => lamps.push(part(g, rgb));
  const plate = (y, z, out) => {
    trim.push(part(box(0.46, 0.115, 0.015, 0, y, z), C.plate));
    dark(box(0.33, 0.042, 0.004, 0, y, z + out * 0.009)); // its lettering
  };

  // glasshouse: one tinted shell that leans in, with a painted roof and pillars laid over it
  const pane = (z, y, wb, wt) => {
    const y0 = belt(z), yt = Math.max(y, y0 + 0.04), h = yt - y0;
    return [z, [[0, y0], [wb, y0], [wb - (wb - wt) * 0.42, y0 + h * 0.48], [wt, yt - Math.min(0.07, h * 0.3)], [wt * 0.8, yt], [0, yt + 0.015]]];
  };
  const glass = [gradient(loft([pane(g0, 0, 0.89, 0.83), ...roof.map(([z, y]) => pane(z, y, 0.91, 0.72)), pane(g1, 0, 0.89, 0.83)]),
    (y, z) => (y - belt(z)) / (high - belt(z)))];
  body.push(loft(roof.map(([z, y]) => [z, [[0, y - 0.05], [0.735, y - 0.055], [0.6, y + 0.018], [0, y + 0.045]]])));
  for (const s of [-1, 1]) {
    body.push(strut([s * 0.9, belt(g1), g1 - 0.04], [s * 0.725, last[1] - 0.05, last[0]], 0.055, 0.075));
    const q0 = g0 + 0.04, q1 = q0 + def.quarter;
    body.push(wedge(s, [0.928, belt(q0), q0, belt(q1), q1], [0.745, first[1] - 0.052, first[0], first[1] - 0.045, first[0] + def.quarter * 0.45]));
    def.pillars.forEach((z, i) => { // the middle one is blacked out, as on a real car
      (i ? body : trim).push(part(strut([s * 0.91, belt(z), z], [s * 0.722, heightAt(roof, z) - 0.045, z], 0.05, 0.1), i ? null : C.rubber));
    });
    bright(strut([s * 0.915, belt(g0) + 0.012, g0 + def.quarter], [s * 0.915, belt(g1) + 0.012, g1 - 0.12], 0.02, 0.022));
  }
  if (def.cargo) { // the van's load space
    body.push(loft([[back + 0.02, 0.9], [back + 0.16, 0.96], [first[0] + 0.03, 0.985]].map(([z, w]) => {
      const y0 = top(z) - 0.03;
      return [z, [[0, y0], [w, y0], [w * 0.975, 1.66], [w * 0.88, 1.9], [w * 0.62, 1.965], [0, 1.985]]];
    })));
    dark(box(1.5, 0.022, 0.02, 0, 1.14, back), box(0.022, 1.34, 0.02, 0, 1.28, back + 0.005)); // the rear doors
    bright(box(0.16, 0.04, 0.02, 0.13, 1.22, back));
    for (const s of [-1, 1]) {
      // a window in each rear door, in its rubber seal
      const pane = (w, h, z) => new THREE.PlaneGeometry(w, h).rotateY(PI).translate(s * 0.41, 1.6, z);
      dark(pane(0.66, 0.44, back + 0.01));
      glass.push(gradient(pane(0.58, 0.36, back + 0.002), (y) => (y - 1.42) / 0.36));
      // the sliding door and the track it runs back along
      const side = (y, z) => [s * ((0.96 + (z - back) * 0.009) * (y > 1.4 ? 0.975 : 1) + 0.006), y, z];
      for (const z of [-1.0, 0.2]) dark(strut(side(1.1, z), side(1.68, z), 0.012, 0.024));
      dark(strut(side(1.68, -1.0), side(1.68, 0.2), 0.012, 0.024), strut(side(1.23, -2.15), side(1.23, -1.05), 0.026, 0.05));
      dark(box(0.03, 0.11, 2.05, s * (W + 0.012), 0.72, 0.03)); // rubbing strip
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
    for (const z of def.wheels) {
      trim.push(...wheel(s, 0.83, r, z));
      dark(new THREE.RingGeometry(r + 0.03, r + (def.tall || def.bed ? 0.135 : 0.1), 10, 1, 0, PI).rotateY((s * PI) / 2).translate(s * (W + 0.022), r, z));
    }
    // mirrors, door seams, handles and sill
    const mz = g1 - 0.24, my = belt(mz) + 0.11;
    if (def.cargo) { // tall black mirrors on arms
      trim.push(part(box(0.13, 0.3, 0.1, s * 1.11, my + 0.02, mz), C.plastic));
      dark(box(0.2, 0.035, 0.05, s * 0.97, my - 0.05, mz));
      trim.push(part(box(0.1, 0.25, 0.012, s * 1.11, my + 0.02, mz - 0.054), C.mirror));
    } else {
      body.push(box(0.18, 0.115, 0.1, s * 1.07, my, mz));
      dark(box(0.13, 0.035, 0.05, s * 0.95, my - 0.045, mz));
      trim.push(part(box(0.14, 0.085, 0.012, s * 1.072, my, mz - 0.054), C.mirror));
    }
    const short = def.cargo ? 0.1 : 0.22; // a van's doors are cut right up to the load space
    for (const z of def.seams) dark(box(0.012, top(z) - floor - short, 0.022, s * (W - 0.002), (top(z) + floor) / 2 + 0.09 - short / 2, z));
    for (const z of def.seams.slice(1)) bright(box(0.03, 0.035, 0.16, s * (W + 0.002), top(z) - 0.16, z + 0.16));
    const sill = box(0.06, 0.14, def.wheels[1] - def.wheels[0] - 2 * r - 0.11, s * 0.975, floor + 0.06, (def.wheels[0] + def.wheels[1]) / 2);
    trim.push(gradient(sill, (y) => (y - floor) / 0.13, C.rubber, C.sheen));
    // head lamps: a slim lens and indicator in one dark surround, under a lip of bodywork
    dark(box(0.45, 0.12, 0.05, s * 0.595, def.head, front - 0.018));
    lamp(C.head, box(0.3, 0.07, 0.02, s * 0.555, def.head, front + 0.008));
    lamp(C.amber, box(0.07, 0.07, 0.02, s * 0.765, def.head, front + 0.008));
    body.push(box(0.48, 0.03, 0.09, s * 0.595, def.head + 0.075, front - 0.01));
    // tail lamps: wide on a saloon or pickup, upright on the taller bodies
    const [tx, tw, th] = def.tall ? [s * 0.73, 0.14, 0.28] : [s * 0.6, 0.38, 0.11];
    dark(box(tw + 0.035, th + 0.035, 0.05, tx, def.tail, back + 0.017));
    lamp(C.tail, box(tw, th, 0.02, tx, def.tail, back - 0.009));
    lamp(C.brake, box(tw * 0.62, 0.028, 0.02, tx, def.tail + th * 0.22, back - 0.014));
    body.push(box(tw + 0.07, 0.03, 0.08, tx, def.tail + th / 2 + 0.032, back + 0.006));
  }
  // bumpers over a black splitter and diffuser: in paint, or deep black plastic on the van
  if (def.cargo) trim.push(part(round(1.82, 0.26, 0.2, 0.07, 0, floor + 0.13, front - 0.05), C.plastic), part(round(1.86, 0.24, 0.2, 0.07, 0, floor + 0.13, back + 0.05), C.plastic));
  else body.push(round(1.74, 0.17, 0.2, 0.07, 0, floor + 0.11, front - 0.05), round(1.74, 0.17, 0.2, 0.07, 0, floor + 0.13, back + 0.05));
  dark(box(1.52, 0.055, 0.14, 0, floor + 0.035, front - 0.01), box(1.52, 0.085, 0.14, 0, floor + 0.05, back + 0.01));
  dark(box(0.64, 0.12, 0.03, 0, def.head - 0.01, front), box(1.1, 0.075, 0.03, 0, floor + 0.1, front + 0.043)); // grille and intake
  dark(box(1.3, 0.012, 0.012, 0, top(back) - 0.11, back - 0.001)); // the cut of the boot lid or tailgate
  bright(box(0.58, 0.012, 0.02, 0, def.head + 0.015, front + 0.016), box(0.58, 0.012, 0.02, 0, def.head - 0.035, front + 0.016));
  if (def.exhaust) bright(box(0.14, 0.055, 0.07, 0.56, floor + 0.04, back - 0.045));
  plate(floor + 0.13, front + 0.063, 1);
  plate(def.tail - 0.01, back - 0.012, -1);

  return { body: shade(merge(body), floor, def.cargo ? first[0] + 0.1 : undefined), glass: merge(glass), trim: merge(trim), lamps: merge(lamps) };
}

/**
 * A far wheel on side s, outer face at x, with the dark arch it sits in, which runs down to
 * the floor just behind that face. The inner face is left open: it is never seen.
 */
function farWheel(s, x, r, width, floor, z) {
  const arch = r + 0.09, dip = Math.asin((r - floor) / arch);
  const disc = (radius, sides, at, from, angle) => new THREE.CircleGeometry(radius, sides, from, angle).rotateY((s * PI) / 2).translate(s * at, r, z);
  return [
    part(disc(arch, 8, x - 0.015, -dip, PI + 2 * dip), C.black),
    part(new THREE.CylinderGeometry(r, r, width, 12, 1, true).rotateZ(PI / 2).translate(s * (x - width / 2), r, z), C.rubber),
    part(disc(r, 12, x, 0, 2 * PI), C.rubber),
  ];
}

/** The same car in a few hundred triangles and one mesh. */
function farCar(def) {
  const [back, front] = def.ends;
  const top = (z) => heightAt(def.top, z);
  const [g0, g1] = def.glass.z, roof = def.glass.roof;
  const list = [];
  const add = (rgb, ...g) => list.push(...g.map((p) => part(p, rgb)));
  add(C.paint, loft([back, back + 0.25, (back + front) / 2, front - 0.45, front].map((z, i) => {
    const w = i === 0 || i === 4 ? 0.87 : 0.975, yt = top(z) - (i === 0 || i === 4 ? 0.06 : 0);
    return [z, [[0, def.floor], [w, def.floor + 0.02], [w, yt - 0.08], [w * 0.86, yt], [0, yt + 0.02]]];
  })));
  const pane = (z, y, wt) => [z, [[0, top(z) - 0.03], [0.91, top(z) - 0.03], [wt, Math.max(y, top(z) + 0.02)], [0, Math.max(y, top(z) + 0.02) + 0.01]]];
  const high = Math.max(...roof.map((p) => p[1]));
  list.push(gradient(loft([pane(g0, 0, 0.83), ...roof.map(([z, y]) => pane(z, y, 0.72)), pane(g1, 0, 0.83)]), (y, z) => (y - top(z)) / (high - top(z))));
  const flat = high - 0.02; // a flat lid, clear of the glass along its whole length
  const ends = [[roof[0][0], flat], [roof[roof.length - 1][0], flat]];
  add(C.paint, loft(ends.map(([z, y]) => [z, [[0, y - 0.04], [0.735, y - 0.045], [0.61, y + 0.035], [0, y + 0.045]]])));
  if (def.cargo) add(C.paint, box(1.88, 1.96 - 1.0, roof[0][0] - back, 0, 1.48, (roof[0][0] + back) / 2));
  if (def.bed) add(C.paint, box(2.0, 0.34, 0.14, 0, 1.04, back + 0.08), box(0.14, 0.32, 1.86, 0.93, 1.06, -1.52), box(0.14, 0.32, 1.86, -0.93, 1.06, -1.52));
  for (const s of [-1, 1]) {
    for (const z of def.wheels) {
      list.push(...farWheel(s, 1.005, def.r, 0.3, def.floor, z));
      add(C.alloy, new THREE.CircleGeometry(def.r * 0.62, 8).rotateY((s * PI) / 2).translate(s * 1.009, def.r, z));
    }
    add(C.head, new THREE.PlaneGeometry(0.32, 0.08).translate(s * 0.58, def.head, front + 0.01));
    add([1.5, 0.02, 0.015], new THREE.PlaneGeometry(def.tall ? 0.13 : 0.36, def.tall ? 0.26 : 0.1).rotateY(PI).translate(s * (def.tall ? 0.73 : 0.6), def.tail, back - 0.01));
  }
  return mergeGeometries(list, false);
}

/**
 * The soft contact shadow under a car: dark in the middle, fading out past the edges, and
 * unlit, so that it never mirrors the sky. One unit across and along is the car's half width
 * and half length.
 */
function contactShadow() {
  const xs = [-1.3, -0.82, 0.82, 1.3], zs = [-1.12, -0.86, 0.86, 1.12];
  const geometry = new THREE.PlaneGeometry(1, 1, 3, 3), rgba = new Float32Array(64);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const i = row * 4 + col;
      geometry.attributes.position.setXYZ(i, xs[col], 0.035, zs[row]);
      rgba[i * 4 + 3] = row % 3 && col % 3 ? 0.7 : 0;
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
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
/** Tinted glass that mirrors the sky enough not to read as a black slab, without blowing out to white. */
function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 1 }); // the tint is in the geometry
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #ifdef USE_ENVMAP
        radiance *= 1.25;
      #endif`);
  };
  return m;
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

/** The far mesh: only its white vertices take the car's colour, and lamps (over 1) glow if lit. */
function farMaterial(lit) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if (color != vec3(1.0)) vColor.rgb = color;');
    shader.fragmentShader = lit
      ? shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += max(vColor.rgb - 1.0, 0.0);')
      : shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (vColor.r > 1.001) diffuseColor.rgb *= 0.12;');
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
    sign: taxiSign(),
    shadow: contactShadow(),
    materials: {
      body: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06 }),
      glass: glassMaterial(),
      trim: trimMaterial(),
      lamps: new THREE.MeshBasicMaterial({ vertexColors: true }),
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
    x: c.x, z: c.z, type: i % kit.civil, color: kit.colors[(i * 5) % kit.colors.length],
    matrix: new THREE.Matrix4().compose(new THREE.Vector3(c.x, 0, c.z), q.setFromAxisAngle(up, c.yaw), one),
  }));
  const counts = kit.types.map((_, t) => placed.filter((c) => c.type === t).length);
  const fleet = new Fleet(group, counts, { lit: false, nearMax: 48 });
  const last = new THREE.Vector3(1e9, 0, 0);
  return {
    update(focus) {
      if (last.distanceToSquared(focus) < 36) return;
      last.copy(focus);
      fleet.begin();
      for (const c of placed) {
        const d2 = (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2;
        if (focus.y < 320 && d2 < 340 * 340) fleet.add(c.type, c.matrix, c.color, d2 + focus.y ** 2 < 70 * 70);
      }
      fleet.end();
    },
  };
}
