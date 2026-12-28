import * as THREE from 'three';
import { box, tube, rod, tinted, join, plain, placed } from './kit.js';
import { canvasTexture } from '../facade.js';
import { LEAN, within } from '../lean.js';

// What hangs over an Indian street: concrete electricity poles with their tangle of cables down one side
// of it, and paper flags, marigold garlands and a cloth banner from house to house where there is a feast.

const TOP = 9.4, ARM = 9.16, BUNDLE = 8.1, PHONE = 7.7; // of a pole, its cross-arm's wires, the thick cable, the thin ones
const ALL = Infinity; // join: every tile in one batch
const BLACK = 0x1f1e1d, CEMENT = 0x7b7972, STEEL = 0x5c5a55;
const DUES = [0x9c3527, 0xba8620, 0x2c6b61, 0x84305a, 0x3a477c, 0x55702f]; // the flags' colours in turn
const hang = (u, sag) => -4 * sag * u * (1 - u); // how low something strung from 0 to 1 is at u

// ---------------------------------------------------------------- poles
/** The shaft: square, narrower at its top, darker at its foot. */
function shaft() {
  const g = new THREE.BoxGeometry(0.32, TOP, 0.32).translate(0, TOP / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 1) p.setXYZ(i, p.getX(i) * 0.62, TOP, p.getZ(i) * 0.62);
  g.computeVertexNormals();
  return tinted(g, CEMENT, 0x5f5c55);
}
const arms = () => [box(0.11, 0.11, 1.9, 0, 8.9, 0, STEEL), box(0.1, 0.1, 0.8, 0, 8.36, 0, STEEL)];
const loop = (r, y, z, turn, lean) => tinted(new THREE.TorusGeometry(r, 0.035, 3, 9).scale(0.95, 1.08, 1).rotateX(lean).rotateY(turn).translate(0, y, z), BLACK);

/** A pole from close by; +z is out over the road. */
function pole() {
  const parts = [shaft(), ...arms(), box(0.5, 0.14, 0.5, 0, 0, 0, 0x858278)];
  for (const z of [-0.8, 0.8]) parts.push(tube(0.075, 0.05, 0.17, 0, 9, z, 0x7c3e28, 6), rod([0, 8.42, z * 0.12], [0, 8.92, z * 0.7], 0.025, STEEL, 3));
  // spare cable hung up in coils, never two alike, under the boxes where the house lines branch off
  for (const [r, y, z, turn, lean] of [[0.36, 7.12, 0.2, 0.15, 0.12], [0.3, 7.06, 0.26, -0.3, 0.05], [0.24, 7.2, 0.3, 0.4, 0], [0.34, 6.95, -0.2, 0.2, -0.12], [0.25, 6.98, -0.27, -0.35, 0], [0.27, 5.85, 0.21, 0.3, 0.1]]) parts.push(loop(r, y, z, turn, lean));
  parts.push(box(0.36, 0.44, 0.17, 0, 7.5, 0.2, 0x4d5550), box(0.3, 0.3, 0.16, 0, 7.6, -0.2, 0x79776c), rod([0.06, 5.9, 0.17], [0.12, 7.5, 0.17], 0.03, BLACK, 3));
  // the meter on the side of the pavement, its pipe, and two straps
  parts.push(box(0.4, 0.56, 0.2, 0, 1.35, -0.25, 0x66756f), box(0.46, 0.04, 0.27, 0, 1.91, -0.26, 0x4d5550), box(0.2, 0.15, 0.02, 0, 1.64, -0.355, 0x2a3032), box(0.09, 0.07, 0.02, 0.09, 1.46, -0.355, 0xa8842a));
  parts.push(rod([0.1, 1.9, -0.18], [0.07, 7.6, -0.13], 0.03, 0x3a3d3c, 4), box(0.33, 0.05, 0.33, 0, 3.1, 0, STEEL), box(0.29, 0.05, 0.29, 0, 5.4, 0, STEEL));
  return join(parts);
}

/** What two poles 2.2 m apart carry between them: a transformer on its shelf, and a warning. */
function transformer() {
  const tank = 0x5f6f68, dark = 0x48554f, parts = [];
  for (const z of [-0.24, 0.24]) parts.push(box(2.7, 0.14, 0.09, 0, 3.7, z, STEEL), box(2.5, 0.09, 0.08, 0, 6.5, z * 0.6, STEEL));
  parts.push(box(1.3, 0.06, 0.8, 0, 3.84, 0, STEEL), box(1.05, 1.05, 0.62, 0, 3.9, 0, tank, 0, dark), box(1.17, 0.07, 0.74, 0, 4.95, 0, dark));
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(box(0.05, 0.8, 0.2, -0.4 + i * 0.2, 4.02, s * 0.41, tank));
  parts.push(tinted(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8).rotateZ(Math.PI / 2).translate(0.1, 5.34, -0.22), tank), box(0.07, 0.24, 0.07, 0.3, 5, -0.22, dark));
  for (const x of [-0.36, 0, 0.36]) {
    parts.push(tube(0.09, 0.05, 0.3, x, 5.02, 0.14, 0x7c3e28, 6), tube(0.05, 0.05, 0.36, x * 2, 6.59, 0.14, 0xa09a88, 5));
    parts.push(rod([x, 5.32, 0.14], [x * 2, 6.6, 0.14], 0.018, BLACK, 3), rod([x * 2, 6.95, 0.14], [x < 0 ? -1.1 : 1.1, x ? 8.42 : 8.95, x ? 0.36 : 0.75], 0.018, BLACK, 3));
  }
  parts.push(box(2.1, 0.06, 0.05, 0, 3.02, 0.13, STEEL), box(2.1, 0.06, 0.05, 0, 2.62, 0.13, STEEL));
  const plate = [0, Math.PI].map((turn) => printed(new THREE.PlaneGeometry(0.92, 0.62).translate(0, 0, 0.035).rotateY(turn).translate(0, 2.84, 0.17), 0, 340, 256, 172));
  return join([...parts.map((p) => clothed(p)), ...plate]);
}

// ---------------------------------------------------------------- the painted sheet, and what is made of cloth
const SHEET = [1024, 512], BLANK = [700 / 1024, 1 - 420 / 512]; // a white spot: plain colours are drawn with it
function sheet() {
  const tex = canvasTexture(...SHEET, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, ...SHEET);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const cloth = (y, ground, edge, ink, hindi, x1, english, x2, size, small) => {
      c.fillStyle = ground; c.fillRect(0, y, 1024, 170);
      c.fillStyle = edge; c.fillRect(0, y + 9, 1024, 7); c.fillRect(0, y + 154, 1024, 7);
      for (let x = 16; x < 1024; x += 32) for (const v of [y + 25, y + 145]) { c.beginPath(); c.arc(x, v, 5, 0, 7); c.fill(); }
      c.fillStyle = ink;
      c.font = `700 ${size}px "Nirmala UI", "Noto Sans Devanagari", sans-serif`; c.fillText(hindi, x1, y + 92, 390);
      c.font = `800 ${small}px "Trebuchet MS", sans-serif`; c.fillText(english, x2, y + 92, 350);
      for (const x of [70, 954]) { // an oil lamp at each end
        c.fillStyle = edge; c.beginPath(); c.arc(x, y + 88, 34, 0, Math.PI); c.fill();
        c.fillStyle = ink; c.beginPath(); c.moveTo(x, y + 42); c.quadraticCurveTo(x + 22, y + 72, x, y + 82); c.quadraticCurveTo(x - 22, y + 72, x, y + 42); c.fill();
      }
    };
    cloth(0, '#742029', '#cf9226', '#e0cc94', 'शुभ दीपावली', 318, 'HAPPY DIWALI', 728, 74, 60);
    cloth(170, '#1f5a5c', '#cf9226', '#e0cc94', 'मेला', 365, 'MELA', 665, 88, 84);
    // marigolds packed close, in greys: the garland's own colours tint them
    c.fillStyle = '#4c4c4c'; c.fillRect(256, 348, 256, 164);
    for (let i = 0; i < 24; i++) for (const [size, tone] of [[27, 135], [20, 185], [12, 235], [5, 150]]) {
      c.fillStyle = `rgb(${tone}, ${tone}, ${tone})`; c.beginPath();
      for (let k = 0; k <= 20; k++) { const v = size * (k % 2 ? 1 : 0.8), a = k * Math.PI / 10 + i; c.lineTo(277 + (i % 6) * 43 + Math.cos(a) * v, 378 + Math.floor(i / 6) * 43 + Math.sin(a) * v); }
      c.fill();
    }
    c.fillStyle = '#c9a02a'; c.fillRect(0, 340, 256, 172);
    c.strokeStyle = c.fillStyle = '#9c2418'; c.lineWidth = 8; c.strokeRect(8, 348, 240, 156);
    c.font = '700 50px "Nirmala UI", "Noto Sans Devanagari", sans-serif'; c.fillText('खतरा', 158, 384);
    c.font = '800 34px Arial, sans-serif'; c.fillText('DANGER', 158, 432, 150);
    c.font = '800 28px Arial, sans-serif'; c.fillText('11000 V', 158, 472);
    c.beginPath(); for (const [x, y] of [[58, 366], [26, 434], [47, 434], [36, 488], [76, 416], [54, 416], [70, 366]]) c.lineTo(x, y); c.fill();
  });
  tex.anisotropy = 4;
  return tex;
}
/** Gives a tinted shape what the cloth's material asks for: a white spot of the sheet, and no sway. */
function clothed(g, sway = () => 0) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), s = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { uv.set(BLANK, i * 2); s[i] = sway(p.getX(i), p.getY(i)); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('sway', new THREE.BufferAttribute(s, 1));
  return g;
}
/** A shape with a piece of the sheet on it, x, y, w, h in its pixels. */
function printed(geometry, x, y, w, h, sway, hex = 0xffffff) {
  const map = geometry.toNonIndexed().attributes.uv, g = clothed(tinted(geometry, hex), sway), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + map.getX(i) * w) / SHEET[0], 1 - (y + (1 - map.getY(i)) * h) / SHEET[1]);
  return g;
}

// Strung things run from x = 0 to 1, and hold for about SPAN metres; y and z are metres.
const SPAN = 33, SAG = 0.55;
/** Triangles of coloured paper all along a string. */
function flags() {
  const n = 54, at = [], up = [], c = [], sway = [], tone = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, w = 0.2 / SPAN, y = hang(u, SAG), turn = Math.sin(i * 2.4) * 0.07;
    tone.set(DUES[i % DUES.length]).multiplyScalar(0.9 + 0.2 * Math.abs(Math.sin(i * 7.1)));
    for (const s of [1, -1]) { // its front and its back
      at.push(u - s * w, y, 0, u + turn / SPAN, y - 0.5, turn, u + s * w, y, 0);
      for (let k = 0; k < 3; k++) { up.push(0, 0.45, 0.9 * s); tone.toArray(c, c.length); sway.push(k === 1 ? 1 : 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', at, 3], ['normal', up, 3], ['color', c, 3], ['sway', sway, 1], ['uv', at.flatMap((_, i) => (i % 3 ? [] : BLANK)), 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  return g;
}
/** A marigold garland in swags, orange and yellow, with a tassel and mango leaves where it is tied up. */
function toran() {
  const blooms = (g, hex, sway) => printed(g, 256, 356, 256, 156, sway, hex);
  const swags = 9, each = 6, parts = [], y = (u) => hang(u, SAG) + hang((u * swags) % 1, 0.34);
  for (let i = 0; i < swags * each; i++) {
    const a = i / (swags * each), b = (i + 1) / (swags * each), ya = y(a), yb = y(b - 1e-6);
    const bead = new THREE.CylinderGeometry(0.1, 0.125, 1, 5, 1, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0), p = bead.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, a + (b - a) * p.getX(k), p.getY(k) + ya + (yb - ya) * p.getX(k), p.getZ(k));
    parts.push(blooms(bead, i % each === 2 ? 0xc24a22 : i % 2 ? 0xd9a522 : 0xd67a1c));
  }
  for (let i = 1; i < swags; i++) {
    const u = i / swags, top = hang(u, SAG);
    const drop = (r0, r1, from, to, hex) => parts.push(blooms(new THREE.CylinderGeometry(r0, r1, from - to, 5, 1, true).scale(1 / SPAN, 1, 1).translate(u, top + (from + to) / 2, 0), hex, (x, h) => (top - h) * 0.6));
    drop(0.05, 0.16, 0.1, -0.12, 0xd67a1c); drop(0.13, 0.11, -0.12, -0.45, 0xd9a522); drop(0.15, 0.02, -0.45, -0.72, 0xc24a22);
    for (const s of [-1, 1]) parts.push(clothed(tinted(new THREE.ConeGeometry(0.1, 0.42, 3, 1, true).rotateX(Math.PI).scale(1 / SPAN, 1, 0.3).translate(u + s * 0.24 / SPAN, top - 0.24, 0), 0x4a6b2c), (x, h) => (top - h) * 0.5));
  }
  return join(parts);
}
/** A cloth 9.4 m long in the middle of its rope: one greeting on each side. */
function banner() {
  const wide = 9.4 / SPAN, tall = 1.5;
  return join([0, 1].map((back) => {
    const g = new THREE.PlaneGeometry(wide, tall, 12, 1), p = g.attributes.position;
    if (back) g.rotateY(Math.PI);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 0.5, p.getY(i) - tall / 2 + hang(p.getX(i) + 0.5, SAG), 0);
    return printed(g, 0, back * 170, 1024, 170, (x, y) => Math.max(0, hang(x, SAG) - y) * 0.7);
  }));
}
/** The thick cable between two poles. */
function cable() {
  const n = 9, parts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, g = new THREE.CylinderGeometry(0.05, 0.05, 1, 3, 1, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, a + (b - a) * p.getX(k), p.getY(k) + hang(a + (b - a) * p.getX(k), 0.8), p.getZ(k));
    parts.push(tinted(g, BLACK));
  }
  return join(parts);
}
/** Stretches such a shape from a to b, [x, y, z]. */
function strung(a, b) {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, z);
  return { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, matrix: new THREE.Matrix4().set(x, 0, -z / l, a[0], y, 1, 0, a[1], z, 0, x / l, a[2], 0, 0, 0, 1) };
}

// ---------------------------------------------------------------- the thin lines
/** All thin wires and strings: one batch of lines, filled with those near enough whenever the focus has moved on. */
function thin(plan, wires) {
  const TILE = 52, REACH = 230, ROOM = 120000, tiles = new Map(), xyz = new Float32Array(ROOM), was = new THREE.Vector3(1e9, 0, 0);
  for (const w of wires) {
    const i = Math.floor((w[0] + w[3]) / 2 / TILE), j = Math.floor((w[2] + w[5]) / 2 / TILE), k = i * 1000 + j;
    if (!tiles.has(k)) tiles.set(k, { x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, wires: [] });
    tiles.get(k).wires.push(w);
  }
  const at = new THREE.BufferAttribute(xyz, 3).setUsage(THREE.DynamicDrawUsage), geometry = new THREE.BufferGeometry().setAttribute('position', at);
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x1d2024 }));
  lines.frustumCulled = false;
  plan.city.group.add(lines);
  let reach = 0;
  plan.moves((dt, focus) => {
    const far = within(REACH * LEAN.reach);
    if (Math.abs(far - reach) < 4 && was.distanceToSquared(focus) < 100) return;
    was.copy(focus); reach = far;
    let v = 0;
    for (const t of tiles.values()) {
      if (Math.hypot(t.x - focus.x, t.z - focus.z, Math.max(0, focus.y - 40)) > far) continue;
      for (const [ax, ay, az, bx, by, bz, sag, n] of t.wires) {
        if (v + n * 6 > ROOM) break;
        for (let k = 0; k < n; k++) for (let e = 0; e < 2; e++) {
          const u = (k + e) / n;
          xyz[v++] = ax + (bx - ax) * u; xyz[v++] = ay + (by - ay) * u + hang(u, sag); xyz[v++] = az + (bz - az) * u;
        }
      }
    }
    lines.visible = v > 0;
    geometry.setDrawRange(0, v / 3);
    at.clearUpdateRanges(); at.addUpdateRange(0, v); at.needsUpdate = true;
  });
}

export function overhead(plan) {
  const rng = plan.rng(4711), some = (a, b) => a + rng() * (b - a), name = (cx, cz, nx, nz) => `${cx},${cz},${nx},${nz}`;
  const sides = new Map(), poles = [], shelves = [], cables = [], wires = [], strings = { flags: [], toran: [], banner: [] };
  for (const s of plan.sides) if (s.kind === 'town') sides.set(name(s.cx, s.cz, s.nx, s.nz), { s, walls: [], poles: [] });
  for (const w of plan.walls) {
    const mid = (v) => (Math.floor((v + 1456) / 104) + 0.5) * 104 - 1456, cx = mid(w.x - w.nx * 4), cz = mid(w.z - w.nz * 4);
    sides.get(name(cx, cz, w.nx, w.nz))?.walls.push({ t: (w.z - cz) * w.nx - (w.x - cx) * w.nz, o: (w.x - cx) * w.nx + (w.z - cz) * w.nz - 40, w: w.w, h: w.h });
  }
  /** A hook in the wall at t along a side, as high as the wall allows. */
  const hook = ({ s, walls }, t, y) => {
    const w = walls.find((q) => Math.abs(q.t - t) < q.w / 2 - 0.25 && q.h > 8.3);
    if (!w) return null;
    const p = s.at(t, w.o);
    return [p.x, Math.min(y, w.h - 0.35), p.z];
  };

  const greys = [0xf2efe6, 0xdedcd8, 0xe8dcc8, 0xcfccc6].map((c) => new THREE.Color(c));
  const across = ({ s }) => sides.get(name(s.cx + s.nx * 104, s.cz + s.nz * 104, -s.nx, -s.nz));
  const lively = (it) => it?.s.market || it?.s.old;
  for (const one of sides.values()) { // poles down one side of every street but the one under the metro
    if (one.s.nx + one.s.nz < 0 && across(one)) continue; // seen from the block over the road
    // the same side all along a road, but never that of a park
    const { s: { nx, cx, cz } } = one, other = across(one), line = Math.round((nx ? cx : cz) / 104), it = other && line % 2 ? other : one, { s } = it;
    if (s.metro || rng() < (lively(one) || lively(other) ? 0 : s.harbour ? 0.75 : 0.65)) continue;
    const pair = rng() < (s.market ? 0.3 : 0.12) ? Math.floor(rng() * 3) : -1;
    [-28, 2, 29].forEach((want, n) => {
      for (let k = 0; k < 9; k++) {
        const t = want + (k % 2 ? 1 : -1) * k * 0.55, a = s.at(t, -0.55), b = s.at(t + 2.2, -0.55), two = n === pair && k < 7;
        if (!plan.free(a.x, a.z, 0.35) || (two && !(plan.free(b.x, b.z, 0.35) && plan.free((a.x + b.x) / 2, (a.z + b.z) / 2, 0.5)))) continue;
        for (const p of two ? [a, b] : [a]) {
          plan.take(p.x, p.z, 0.35); plan.post(p.x, p.z, 0.2, TOP);
          poles.push({ x: p.x, z: p.z, color: greys[Math.floor(rng() * 4)], matrix: placed(p.x, 0, p.z, s.face + (rng() < 0.25 ? Math.PI : 0)) });
          it.poles.push({ ...p, t: p === a ? t : t + 2.2 });
        }
        if (two) { const m = s.at(t + 1.1, -0.55); shelves.push({ ...m, matrix: placed(m.x, 0, m.z, s.face) }); }
        break;
      }
    });
  }

  const wire = (a, b, sag, n) => wires.push([...a, ...b, sag, n]);
  for (const it of sides.values()) {
    const { s, poles: row } = it, next = sides.get(name(s.cx - s.nz * 104, s.cz + s.nx * 104, s.nx, s.nz));
    if (!row.length) continue;
    const beyond = next?.poles[0], over = s.nz && s.cx * next?.s.cx < 0; // never through the metro's viaduct
    (beyond && !over ? [...row, beyond] : row).forEach((b, i, all) => {
      const a = all[i - 1];
      if (!a) return;
      const long = Math.hypot(a.x - b.x, a.z - b.z), slack = long / 34;
      for (const o of [-0.8, 0.8]) wire([a.x + s.nx * o, ARM, a.z + s.nz * o], [b.x + s.nx * o, ARM, b.z + s.nz * o], 0.4 * slack, 8);
      if (long < 5) return;
      cables.push(strung([a.x, BUNDLE, a.z], [b.x, BUNDLE, b.z]));
      wire([a.x, BUNDLE, a.z], [b.x, BUNDLE, b.z], 0.8, 9);
      for (const o of [-0.16, 0.16]) wire([a.x + s.nx * o, PHONE, a.z + s.nz * o], [b.x + s.nx * o, PHONE + 0.1, b.z + s.nz * o], some(0.3, 0.95), 8);
    });
    const facing = across(it);
    for (const p of row) { // thin lines to the houses behind, and here and there to one across the street
      for (let k = s.market || s.old ? 3 : 1; k > 0; k--) {
        const h = hook(it, p.t + some(-13, 13), some(5.3, 8.2));
        if (h) wire([p.x, some(7.5, 8.1), p.z], h, some(0.15, 0.5), 5);
      }
      const h = facing && rng() < (s.market || s.old ? 0.6 : 0.25) && hook(facing, -p.t + some(-9, 9), 8.7);
      if (h && Math.abs(p.t) < 20) wire([p.x, 8.2, p.z], h, some(0.3, 0.8), 8);
    }
  }

  // a feast here and there, always near the start: strings to and fro between the houses over a stretch of the street
  for (const it of sides.values()) {
    const { s } = it, facing = across(it), dice = plan.rng(s.cx * 131 + s.cz * 17 + s.nx * 7 + 9001), pick = (a, b) => a + dice() * (b - a);
    if (s.nx + s.nz < 0 || s.metro || !facing || dice() > (Math.hypot(s.cx, s.cz + 200) < 260 ? 1 : s.market ? 0.55 : s.old ? 0.28 : 0)) continue;
    const turns = 5 + Math.floor(dice() * 6), step = pick(3.6, 5.4);
    let t = pick(-31, 31 - turns * step), from = null;
    for (let i = 0; i <= turns; i++, t += step * pick(0.8, 1.2)) {
      const to = t < 32 ? (i % 2 ? hook(facing, -t, pick(8.2, 9.1)) : hook(it, t, pick(8.2, 9.1))) : null;
      if (from && to) {
        strings[i % 3 === 2 ? 'toran' : 'flags'].push(strung(from, to));
        wire(from, to, SAG, 12);
      }
      from = to;
    }
    if (dice() < 0.4) {
      const end = dice() < 0.5 ? -31 : 31, a = hook(it, end, 9.2), b = hook(facing, -end, 9.2);
      if (a && b && Math.min(a[1], b[1]) > 8.6) { strings.banner.push(dice() < 0.5 ? strung(a, b) : strung(b, a)); wire(a, b, SAG, 12); }
    }
  }

  const time = { value: 0 }, cloth = new THREE.MeshStandardMaterial({ map: sheet(), vertexColors: true, roughness: 0.9 });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\nattribute float sway;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z += sway * 0.16 * (sin(uTime * 1.9 + position.x * 22.0 + instanceMatrix[3].x) + 0.5 * sin(uTime * 3.1 + position.x * 61.0));`);
  };
  plan.moves((dt, focus, t) => { time.value = t; });
  const small = 52, plainMat = plain();
  plan.scatter(poles, [{ geometry: pole(), material: plainMat, to: 68, join: ALL }, { geometry: join([shaft(), ...arms()]), material: plainMat, from: 68, to: 270, join: ALL }], small);
  plan.scatter(shelves, [{ geometry: transformer(), material: cloth, to: 165, join: ALL }], small);
  plan.scatter(cables, [{ geometry: cable(), material: plainMat, to: 110, join: ALL }], small);
  for (const [kind, make] of Object.entries({ flags, toran, banner })) plan.scatter(strings[kind], [{ geometry: make(), material: cloth, to: kind === 'banner' ? 260 : 165, join: ALL }], small);
  thin(plan, wires); let most = 0; plan.moves(() => { let n = 0, c = 1; for (const t of plan.tiles) for (const g of t.joined.values()) if (g.mesh?.visible) { c++; n += g.mesh.count * g.mesh.geometry.attributes.position.count / 3; } if (n !== most) { most = n; console.warn("MINE", c, n); } });
}
