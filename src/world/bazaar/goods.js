import * as THREE from 'three';
import { canvasTexture, shopAt } from '../facade.js';
import { LEAN, counted } from '../lean.js';
import { plain, placed } from './kit.js';

// What the shops put out on the pavement, in heaps against the wall between their doors, and on the kerb
// a few wayside shrines and water-pot stands. Every shape is laid out with its back at z = 0, facing +z.

const NEAR = 40, FAR = 120, TALL = 230; // full detail to NEAR, plain to FAR; shrines and water stands to TALL
const MOST = 420, CELL = 32, DOOR = 1.68; // DOOR: kept clear at both ends of a bay, for the painted door is at either
const JUTE = 0x7c6a4e, WOOD = 0x6b4a2e, STEEL = 0x646c72, BRASS = 0x96702c, CLAY = 0x8f4f30, LIME = 0xb5ab96, SAFFRON = 0xb8641c, RED = 0x8f2a22;
const PLASTIC = [0x2a5688, 0x96302a, 0x2c7048, 0xa87c24, 0x924468, 0x22696a];

// ---- lettering: one sheet, and a white patch that everything unlettered points at
const SHEET = [1024, 512], WHITE = [0.0625, 0.875];
const CELLS = { pyau: [128, 0, 512, 192], om: [640, 0, 192, 192], rates: [0, 208, 224, 296], sale: [232, 208, 224, 296], cold: [464, 208, 224, 296], rice: [704, 208, 256, 256] };
function drawSheet(g) {
  const face = "'Nirmala UI', 'Noto Sans Devanagari', Mangal, sans-serif";
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const board = (cell, paper, ink, lines, edge = ink) => {
    const [x, y, w, h] = CELLS[cell];
    g.fillStyle = paper; g.fillRect(x, y, w, h);
    if (edge) { g.strokeStyle = edge; g.lineWidth = 7; g.strokeRect(x + 10, y + 10, w - 20, h - 20); }
    for (const [text, size, at, color] of lines) { g.fillStyle = color || ink; g.font = `700 ${size}px ${face}`; g.fillText(text, x + w / 2, y + h * at, w - 36); }
  };
  board('pyau', '#cfc4a6', '#1d4f7c', [['प्याऊ', 92, 0.42], ['ठंडा पानी  DRINKING WATER', 34, 0.8, '#9c2a1c']]);
  board('om', '#cbbf9f', '#a5281f', [['ॐ', 130, 0.54]], null);
  board('rates', '#26302b', '#d2c8a8', [['आज का भाव', 40, 0.16, '#d6a23a'], ['चावल  ₹52', 38, 0.38], ['दाल  ₹110', 38, 0.56], ['आटा  ₹38', 38, 0.74], ['प्रति किलो', 24, 0.89]]);
  board('sale', '#8c1f4a', '#e0c47a', [['सेल', 76, 0.22], ['SALE', 52, 0.45], ['साड़ी ₹350', 36, 0.67], ['सूट ₹499', 36, 0.83]]);
  board('cold', '#1f5f86', '#d6ccb0', [['ठंडा', 76, 0.21, '#e0b548'], ['COLD DRINKS', 40, 0.42], ['लस्सी ₹30', 38, 0.64], ['शिकंजी ₹20', 38, 0.82]]);
  board('rice', '#a98a58', '#7e2417', [['चावल', 74, 0.3], ['RICE', 50, 0.56], ['50 kg', 40, 0.79]]);
}
/** A painted board w x h, its middle at (x, y, z), leaning back by `lean`. */
function sign(cell, w, h, x, y, z, lean = 0) {
  const g = new THREE.PlaneGeometry(w, h), [u, v, cw, ch] = CELLS[cell], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + 1 + uv.getX(i) * (cw - 2)) / SHEET[0], 1 - (v + 1 + (1 - uv.getY(i)) * (ch - 2)) / SHEET[1]);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(0.92), 3));
  return g.rotateX(-lean).translate(x, y, z);
}

// ---- the pieces. `fine` is off while the plain shapes for further away are made
let fine = true;
const _a = new THREE.Color(), _b = new THREE.Color();
/** kit.js's tinted(), box(), tube() and rod(), but indexed: a thousand pieces are made here, and it takes a third of the time. */
function tinted(g, hex, lower = hex) {
  const p = g.attributes.position.array, c = new Float32Array(p.length);
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < p.length; i += 3) { if (p[i] < low) low = p[i]; if (p[i] > high) high = p[i]; }
  _a.set(lower); _b.set(hex);
  for (let i = 0; i < p.length; i += 3) {
    const t = (p[i + 1] - low) / (high - low || 1);
    c[i] = _a.r + (_b.r - _a.r) * t; c[i + 1] = _a.g + (_b.g - _a.g) * t; c[i + 2] = _a.b + (_b.b - _a.b) * t;
  }
  g.deleteAttribute('uv');
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
/** Another of a shape, sx x sy x sz times as large and moved to (x, y, z). Its normals stay as they are. */
function another(from, sx, sy, sz, x, y, z) {
  const p = from.attributes.position.array, at = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) { at[i] = x + p[i] * sx; at[i + 1] = y + p[i + 1] * sy; at[i + 2] = z + p[i + 2] * sz; }
  return new THREE.BufferGeometry().setIndex(from.index).setAttribute('position', new THREE.BufferAttribute(at, 3)).setAttribute('normal', new THREE.BufferAttribute(from.attributes.normal.array.slice(), 3));
}
const CUBE = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), BALLS = [[4, 3], [6, 4]].map((n) => new THREE.SphereGeometry(1, ...n));
const box = (w, h, d, x, y, z, hex, yaw = 0, lower) => tinted(yaw ? another(CUBE, w, h, d, 0, 0, 0).rotateY(yaw).translate(x, y, z) : another(CUBE, w, h, d, x, y, z), hex, lower);
const tube = (r0, r1, h, x, y, z, hex, sides = 8) => tinted(new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z), hex);
const rod = (a, b, r, hex) => { // upright, or level along x
  const g = new THREE.CylinderGeometry(r, r, Math.hypot(b[0] - a[0], b[1] - a[1]), 5, 1, true);
  return tinted((a[0] === b[0] ? g : g.rotateZ(Math.PI / 2)).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]), hex);
};
const round = (n) => (fine ? n : Math.max(5, n >> 1));
const dark = (hex, k = 0.6) => new THREE.Color(hex).multiplyScalar(k).getHex();
/** A turned shape: points are [radius, height], from its foot up. */
const turned = (points, x, y, z, hex, sides = 10, lower = hex) => tinted(new THREE.LatheGeometry(points.filter((p, k) => fine || !(k % 2) || k === points.length - 1).map(([r, h]) => new THREE.Vector2(r, h)), round(sides)).translate(x, y, z), hex, lower);
const ball = (r, x, y, z, hex, sx = 1, sy = 1, sz = 1) => tinted(another(BALLS[+fine], r * sx, r * sy, r * sz, x, y, z), hex, dark(hex, 0.7));
/** Moves a list of pieces: leaned back about its foot, turned, and set at (x, y, z). */
const lay = (list, x, y, z, lean = 0, yaw = 0, roll = 0) => list.map((g) => g.rotateZ(roll).rotateX(-lean).rotateY(yaw).translate(x, y, z));

const sack = (x, z, hex, s = 1) => [
  turned([[0.18, 0], [0.235, 0.09], [0.24, 0.25], [0.2, 0.38], [0.235, 0.42], [0.225, 0.46], [0.18, 0.44]].map((p) => p.map((v) => v * s)), x, 0, z, JUTE, 10, dark(JUTE)),
  turned([[0.2, 0.42], [0.12, 0.53], [0, 0.59]].map((p) => p.map((v) => v * s)), x, 0, z, hex, 10, dark(hex, 0.72)),
];
/** A full sack lying down, squarish, with its two tied corners. */
function full(x, y, z, hex = JUTE, yaw = 0) {
  const g = new THREE.SphereGeometry(1, round(12), fine ? 7 : 4), p = g.attributes.position, soft = (v, k) => Math.sign(v) * Math.abs(v) ** k;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, soft(p.getX(i), 0.4) * 0.34, soft(p.getY(i), 0.55) * 0.095 + 0.095, soft(p.getZ(i), 0.45) * 0.21);
  g.computeVertexNormals();
  return tinted(g.rotateY(yaw).translate(x, y, z), hex, dark(hex));
}
const pile = (x, high, print) => {
  const out = [];
  for (let k = 0; k < high; k++) out.push(full(x + (k % 2 ? 0.03 : -0.02), k * 0.185, 0.26, k % 3 === 1 ? 0x8f8060 : JUTE, k % 2 ? 0.08 : -0.06));
  if (print) out.push(sign('rice', 0.34, 0.15, x, 0.285, 0.485));
  return out;
};
/** Buckets one in another, the lip of each showing over the last. */
function buckets(x, z, colors, s = 1, step = 0.085) {
  return colors.flatMap((hex, k) => k ? [turned([[0.165, 0.2], [0.178, 0.255], [0.19, 0.255], [0.19, 0.285], [0.165, 0.285]].map(([r, h]) => [r * s, h * s]), x, k * step * s, z, hex, 12)]
    : [turned([[0.12, 0], [0.175, 0.255], [0.19, 0.255], [0.19, 0.285], [0.165, 0.285]].map(([r, h]) => [r * s, h * s]), x, 0, z, hex, 12, dark(hex, 0.7))])
    .concat(tube(0.16 * s, 0.16 * s, 0.01, x, (colors.length - 1) * step * s + 0.25 * s, z, dark(colors.at(-1), 0.45), round(12)));
}
const handi = (r, x, y, z, hex) => turned([[0.55, 0], [0.92, 0.22], [1, 0.55], [0.82, 0.88], [0.76, 0.96], [0.95, 1.04], [0.9, 1.1], [0, 1.02]].map(([a, h]) => [a * r, h * r]), x, y, z, hex, 12, dark(hex));
/** Pots by size, one on another. */
function tower(x, z, hex, radii) {
  let y = 0;
  return radii.map((r) => { const g = handi(r, x, y, z, hex); y += r * 1.03; return g; });
}
const lota = (x, y, z, hex = BRASS, s = 1) => turned([[0.04, 0], [0.085, 0.04], [0.09, 0.09], [0.05, 0.14], [0.05, 0.16], [0.075, 0.185], [0, 0.17]].map((p) => p.map((v) => v * s)), x, y, z, hex, 9, dark(hex, 0.55));
/** A broad dish standing on its edge against the wall. */
const dish = (r, x, y, hex) => lay([turned([[0, 0], [0.75 * r, 0], [r, 0.07], [r * 0.95, 0.085], [0.72 * r, 0.03], [0, 0.03]], 0, 0, 0, hex, 16, dark(hex, 0.75))], x, y + r, 0.1, -1.4);
/** A slatted crate of something round, tipped to the street. */
function crate(x, y, z, w, d, hex, { r = 0.055, tall = 1, lean = -0.24, wood = WOOD, yaw = 0 } = {}) {
  const h = 0.2, out = [];
  if (!fine) out.push(box(w, h, d, 0, 0, 0, wood, 0, dark(wood)), box(w * 0.88, 0.07, d * 0.85, 0, h, 0, hex));
  else {
    for (const s of [-1, 1]) {
      for (const up of [0.01, 0.115]) out.push(box(w, 0.08, 0.02, 0, up, s * d / 2, wood, 0, dark(wood)));
      out.push(box(0.025, h, d, s * w / 2, 0, 0, dark(wood, 0.85)));
    }
    out.push(box(w - 0.03, 0.15, d - 0.03, 0, 0, 0, dark(hex, 0.4)));
    const nx = Math.round((w - 0.03) / (r * 2)), nz = Math.max(2, Math.round((d - 0.03) / (r * 2)));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const n = (i * 7 + j * 11) % 5, bump = Math.sin((i + 0.5) / nx * Math.PI) * Math.sin((j + 0.5) / nz * Math.PI);
      out.push(ball(r * (0.96 + n * 0.03), (i + 0.5 - nx / 2) * ((w - 0.04) / nx), h - 0.03 + bump * 0.07, (j + 0.5 - nz / 2) * ((d - 0.04) / nz), dark(hex, 0.86 + n * 0.05), 1, tall, 1));
    }
  }
  return lay(out, x, y, z, lean, yaw);
}
/** A plastic crate of cold drinks, the necks standing out of it. */
function bottles(x, y, z, hex, drinks) {
  const out = [box(0.46, 0.2, 0.32, x, y, z, hex, 0, dark(hex, 0.75))];
  if (!fine) return drinks ? [...out, box(0.38, 0.1, 0.24, x, y + 0.2, z, drinks[0])] : out;
  for (const up of [0.05, 0.13]) out.push(box(0.4, 0.035, 0.335, x, y + up, z, dark(hex, 0.45)));
  if (drinks) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const c = drinks[(i * 2 + j) % drinks.length], px = x + (i - 1.5) * 0.104, pz = z + (j - 1) * 0.095;
    out.push(tinted(new THREE.CylinderGeometry(0.014, 0.036, 0.13, 6, 1, true).translate(px, y + 0.26, pz), c, dark(c, 0.8)), tinted(new THREE.CylinderGeometry(0.019, 0.019, 0.022, 5).translate(px, y + 0.333, pz), RED));
  }
  return out;
}
/** A roll of cloth or matting standing on its end and leaning on the wall, its inside showing at the top. */
const roll = (x, high, r, hex, z = 0.36, roll = 0) => lay([tube(r, r, high, 0, 0, 0, hex, round(10)), tube(r * 0.62, r * 0.62, 0.012, 0, high, 0, dark(hex, 0.6), round(8)), tube(r * 1.03, r * 1.03, 0.05, 0, high * 0.6, 0, LIME, round(10))], x, 0, z, 0.2, 0, roll);
function folds(x, y, z, colors, w = 0.36) {
  return colors.map((hex, k) => box(w - (k % 3) * 0.015, 0.05, 0.3, x + (k % 2 - 0.5) * 0.012, y + k * 0.054, z, hex, 0, dark(hex, 0.75)));
}
const bench = (w, high, x = 0, deep = 0.44) => [box(w, 0.045, deep, x, high - 0.045, 0.28, WOOD), ...[-1, 1].flatMap((s) => [0.1, 0.44].map((z) => box(0.05, high - 0.045, 0.05, x + s * (w / 2 - 0.06), 0, z, dark(WOOD, 0.75))))];
const gas = (x, z = 0.27, yaw = 0) => [
  turned([[0.13, 0], [0.13, 0.04], [0.155, 0.08], [0.16, 0.42], [0.12, 0.52], [0.04, 0.55], [0.04, 0.6], [0, 0.61]], x, 0, z, 0xad3a26, 12, 0x7c2519),
  ...[0, 1, 2].map((k) => box(0.05, 0.14, 0.012, x + Math.sin(yaw + k * 2.1) * 0.095, 0.5, z + Math.cos(yaw + k * 2.1) * 0.095, 0xad3a26, yaw + k * 2.1)),
  tinted(new THREE.TorusGeometry(0.1, 0.014, 5, round(12)).rotateX(Math.PI / 2).translate(x, 0.65, z), 0xad3a26),
];
function brooms(x, z = 0.27) {
  const out = [turned([[0.19, 0], [0.19, 0.18], [0.2, 0.2], [0.19, 0.22], [0.19, 0.44], [0.2, 0.47], [0.17, 0.47], [0.16, 0.4], [0, 0.4]], x, 0, z, 0x2b62a0, 12, 0x1b3f68)];
  for (let k = 0; k < (fine ? 7 : 4); k++) { // grass ends up, each leaning its own way
    const a = k * 2.4, hex = [0xb79a55, 0xa5843f, 0xc0a765][k % 3], band = PLASTIC[(k * 2 + 1) % 6];
    out.push(...lay([tube(0.022, 0.026, 0.42, 0, 0, 0, band, 5), tinted(new THREE.CylinderGeometry(0.12, 0.028, 0.5, 7).scale(1, 1, 0.45).translate(0, 0.67, 0), hex, dark(hex, 0.7))], x + Math.sin(a) * 0.08, 0.28, z + Math.cos(a) * 0.06, -Math.cos(a) * 0.13, 0, -Math.sin(a) * 0.24));
  }
  return out;
}
/** A folding board on the pavement. */
const easel = (cell, x = 0) => [
  ...lay([box(0.56, 0.8, 0.025, 0, 0.1, 0, WOOD), sign(cell, 0.5, 0.7, 0, 0.5, 0.0145), ...[-0.24, 0.24].map((s) => box(0.045, 0.12, 0.03, s, 0, 0, dark(WOOD)))], x, 0, 0.5, 0.2),
  ...lay([box(0.52, 0.86, 0.02, 0, 0, 0, dark(WOOD, 0.8))], x, 0, 0.1, -0.22),
];
const tin = (x, y, z, hex, r = 0.1, h = 0.22) => [tube(r, r, h, x, y, z, hex, round(12)), tube(r * 1.04, r * 1.04, 0.015, x, y + h, z, STEEL, round(12)), tube(r * 1.02, r * 1.02, 0.07, x, y + 0.075, z, LIME, round(12))];
/** Square oil tins. */
const kanastar = (x, y, z, hex) => [box(0.24, 0.34, 0.24, x, y, z, 0x94804e), box(0.245, 0.15, 0.245, x, y + 0.08, z, hex), tube(0.035, 0.035, 0.02, x + 0.06, y + 0.34, z, dark(STEEL, 0.6), 6)];
const leaves = (x, y, z, hex) => [0, 1, 2, 3].map((k) => ball(0.1, x + (k - 1.5) * 0.1, y, z + (k % 2 - 0.5) * 0.08, dark(hex, 0.8 + k * 0.08), 0.75, 0.9, 1.1));

const RICE = 0xb0a584, DAL = 0xa65428, CHANA = 0x94713a, CHILLI = 0x8e1f18, MOONG = 0x66703a, HALDI = 0xb4801e;
/** Heaps about 2.1 m wide, by what the shop sells. */
const HEAPS = {
  grocer: [
    () => [...sack(-0.82, 0.27, RICE, 1.05), ...sack(-0.33, 0.28, DAL), ...sack(0.15, 0.27, CHILLI, 1.03), ...pile(0.74, 5, true)],
    () => [...kanastar(-0.9, 0, 0.18, RED), ...kanastar(-0.64, 0, 0.18, 0x2c6b3c), ...kanastar(-0.78, 0.36, 0.18, RED), ...sack(-0.24, 0.27, CHANA, 1.02), ...sack(0.26, 0.28, MOONG), ...sack(0.75, 0.27, HALDI, 1.05)],
  ],
  pots: [
    () => [...tower(-0.8, 0.28, STEEL, [0.25, 0.215, 0.18, 0.145, 0.11]), ...bench(1.05, 0.4, 0.02), ...[0, 1, 2, 3].map((k) => lota(-0.36 + k * 0.25, 0.4, 0.38, k % 2 ? BRASS : 0xa4582f)), ...dish(0.26, -0.22, 0.4, STEEL), ...dish(0.22, 0.28, 0.4, BRASS), ...tower(0.82, 0.28, BRASS, [0.24, 0.19, 0.15])],
    () => [...dish(0.34, -0.72, 0, STEEL), ...dish(0.24, -0.62, 0, BRASS).map((g) => g.translate(0, 0, 0.12)), ...tower(-0.12, 0.27, 0xa4582f, [0.23, 0.19, 0.16, 0.13]), ...tower(0.38, 0.27, STEEL, [0.25, 0.22, 0.19, 0.16, 0.13, 0.1]), ...tower(0.86, 0.28, BRASS, [0.22, 0.18])],
  ],
  plastic: [
    () => [...buckets(-0.82, 0.27, [PLASTIC[0], PLASTIC[0], PLASTIC[1], PLASTIC[1], PLASTIC[3], PLASTIC[2], PLASTIC[0]], 1.15), ...buckets(-0.36, 0.28, [PLASTIC[2], PLASTIC[2], PLASTIC[4], PLASTIC[4]], 1.1), ...brooms(0.14), ...buckets(0.8, 0.28, [PLASTIC[5], PLASTIC[3], PLASTIC[1]], 1.3, 0.06), ...buckets(0.52, 0.42, [PLASTIC[1], PLASTIC[3], PLASTIC[0], PLASTIC[2], PLASTIC[4]], 0.5, 0.12)],
    () => [...tin(-0.88, 0, 0.3, PLASTIC[0]), ...tin(-0.65, 0, 0.3, PLASTIC[1]), ...tin(-0.42, 0, 0.3, PLASTIC[2]), ...tin(-0.765, 0.235, 0.3, PLASTIC[3]), ...tin(-0.535, 0.235, 0.3, PLASTIC[5]), ...tin(-0.65, 0.47, 0.3, RED),
      ...[0, 1, 2].map((k) => tinted(new THREE.TorusGeometry(0.2, 0.034, 5, round(16)).rotateX(Math.PI / 2).translate(0.02, 0.035 + k * 0.066, 0.28), 0x2f7a4a, 0x1f5232)), // garden hose
      ...lay([-0.17, 0.17].map((s) => box(0.045, 2.1, 0.03, s, 0, 0, 0xa5843f)).concat([0.3, 0.62, 0.94, 1.26, 1.58, 1.9].map((y) => box(0.32, 0.035, 0.035, 0, y, 0, 0x8a6a30))), 0.42, 0, 0.44, 0.17), ...buckets(0.84, 0.28, [PLASTIC[1], PLASTIC[0], PLASTIC[0], PLASTIC[3], PLASTIC[2]], 1.1)],
  ],
  cloth: [
    () => [...bench(1.25, 0.36, -0.42), ...folds(-0.84, 0.36, 0.28, [0x8c1f4a, 0xba8a2c, 0x23807e, 0xa5281f, 0x3c3f7c, 0xc07a2a]), ...folds(-0.42, 0.36, 0.28, [0x2f6b4a, 0xb0487a, 0xc0ad84, 0x2b5a8c]), ...folds(0, 0.36, 0.28, [0xa5281f, 0xc99322, 0x5a2f6e, 0x23807e, 0xb35a2a]), ...roll(0.38, 1.15, 0.075, 0xb0487a), ...roll(0.56, 1.25, 0.08, 0x23607e, 0.36, -0.03), ...roll(0.75, 1.1, 0.075, 0xc08a2a), ...roll(0.93, 1.2, 0.08, 0x8c1f2a, 0.36, 0.03)],
    () => [...roll(-0.92, 1.3, 0.1, 0xb0925a), ...roll(-0.7, 1.2, 0.09, 0x2f7a4a, 0.36, 0.03), ...roll(-0.5, 1.3, 0.09, 0xa5281f), ...bench(1.2, 0.36, 0.34), ...folds(-0.04, 0.36, 0.28, [0xc99322, 0x8c1f4a, 0x23807e, 0xb35a2a, 0x3c3f7c]), ...folds(0.36, 0.36, 0.28, [0x23607e, 0xc0ad84, 0xa5281f]), ...folds(0.76, 0.36, 0.28, [0x5a2f6e, 0xc07a2a, 0x2f6b4a, 0xb0487a, 0xba8a2c, 0x8c1f2a])],
  ],
  greens: [
    () => [...crate(-0.75, 0, 0.27, 0.62, 0.42, 0xae2c1c), ...crate(-0.08, 0, 0.27, 0.62, 0.42, 0x4a2350, { tall: 1.3 }), ...crate(0.6, 0, 0.27, 0.62, 0.42, 0x5b8a34, { r: 0.07 }), ...crate(-0.42, 0.25, 0.2, 0.6, 0.34, 0xc4682a), ...crate(0.27, 0.25, 0.2, 0.6, 0.34, 0xbfae84, { r: 0.075 })],
    () => [...sack(-0.8, 0.27, 0x8c5340, 1.08), ...sack(-0.28, 0.27, 0xa08050, 1.05), ...crate(0.4, 0, 0.27, 0.66, 0.44, 0x3f7a34, { r: 0.065 }), ...leaves(0.4, 0.31, 0.2, 0x4f8c3a), ...buckets(0.95, 0.3, [PLASTIC[5]], 0.95), ...leaves(0.95, 0.3, 0.3, 0x3f7a34).slice(1, 3)],
  ],
  drinks: [
    () => [...bottles(-0.8, 0, 0.26, RED), ...bottles(-0.8, 0.205, 0.26, 0x2b62a0), ...bottles(-0.79, 0.41, 0.26, RED, [0x8a3c14, 0x6b2412]), ...bottles(-0.3, 0, 0.26, 0xc99322), ...bottles(-0.3, 0.205, 0.26, 0xc99322, [0xb86a1c, 0xa9a23c]),
      box(0.72, 0.52, 0.44, 0.4, 0.06, 0.27, 0x2f7f92, 0, 0x1f5866), box(0.76, 0.07, 0.48, 0.4, 0.58, 0.27, LIME), box(0.2, 0.025, 0.05, 0.4, 0.65, 0.27, STEEL), box(0.6, 0.06, 0.36, 0.4, 0, 0.27, 0x2a2622), sign('cold', 0.27, 0.36, 0.4, 0.32, 0.492)],
    () => [...gas(-0.88), ...gas(-0.5, 0.27, 1), ...bottles(0.06, 0, 0.26, 0x2f8a52), ...bottles(0.06, 0.205, 0.26, RED, [0x3f7a34, 0xb86a1c]), ...bottles(0.58, 0, 0.26, 0x2b62a0), ...bottles(0.58, 0.205, 0.26, 0x2b62a0), ...bottles(0.58, 0.41, 0.26, 0xc99322, [0x6b2412])],
  ],
};
/** Odds and ends no wider than the pier between two shops. */
const ODDS = [
  () => brooms(0), () => pile(0, 4), () => easel('rates'), () => easel('sale'), () => easel('cold'),
  () => [...gas(-0.17), ...gas(0.18, 0.3, 1)], () => buckets(0, 0.27, [PLASTIC[1], PLASTIC[1], PLASTIC[3], PLASTIC[0], PLASTIC[0], PLASTIC[2]], 1.2),
  () => [...roll(-0.18, 1.3, 0.1, 0xb0925a), ...roll(0.05, 1.15, 0.09, 0x8c1f2a), ...roll(0.25, 1.25, 0.09, 0x23607e, 0.36, -0.04)],
];

const MARIGOLD = [0xcf7a1c, 0xd09a22];
/** Marigolds on a string from a to b, hanging down by `sag` in between. */
function garland(a, b, sag, count) {
  const out = [], n = fine ? count : count >> 1;
  for (let k = 0; k <= n; k++) { const t = k / n; out.push(ball(fine ? 0.034 : 0.045, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2], MARIGOLD[k % 2])); }
  return out;
}
/** Four-sided and crisp at the corners, for the little spire. */
const spire = (points, y, hex, lower) => { const g = new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r * Math.SQRT2, h)), 4).rotateY(Math.PI / 4).translate(0, y, 0).toNonIndexed(); g.computeVertexNormals(); return tinted(g.setIndex([...Array(g.attributes.position.count).keys()]), hex, lower); };
function shrine() {
  const out = [
    box(1.14, 0.12, 1.06, 0, 0, 0, dark(LIME, 0.7)), box(1.06, 0.3, 0.98, 0, 0.12, 0, LIME, 0, dark(LIME, 0.75)), box(1.08, 0.07, 1, 0, 0.35, 0, SAFFRON), // the plinth
    box(0.86, 0.95, 0.06, 0, 0.42, -0.36, 0x8a3d18), box(0.12, 0.95, 0.72, -0.38, 0.42, -0.03, LIME), box(0.12, 0.95, 0.72, 0.38, 0.42, -0.03, LIME),
    box(0.64, 0.1, 0.6, 0, 0.42, -0.06, 0x9c4a20), box(0.92, 0.24, 0.78, 0, 1.33, -0.02, LIME), box(1.06, 0.07, 0.94, 0, 1.57, 0, SAFFRON), box(0.96, 0.05, 0.84, 0, 1.64, 0, LIME),
    ...[-0.38, 0.38].flatMap((x) => [box(0.15, 0.07, 0.06, x, 0.42, 0.35, SAFFRON), box(0.15, 0.07, 0.06, x, 1.24, 0.35, SAFFRON)]),
    sign('om', 0.2, 0.2, 0, 1.455, 0.373),
    spire([[0.4, 0], [0.4, 0.1], [0.37, 0.32], [0.3, 0.58], [0.2, 0.8], [0.12, 0.92]], 1.69, LIME, dark(LIME, 0.85)),
    ...[[0.18, 0.4], [0.42, 0.35], [0.64, 0.275]].map(([y, r]) => spire([[r, 0], [r + 0.012, 0.03], [r - 0.012, 0.06]], 1.69 + y, SAFFRON, SAFFRON)),
    turned([[0.1, 0], [0.19, 0.03], [0.19, 0.07], [0.1, 0.1]], 0, 2.59, 0, SAFFRON, 12), turned([[0.03, 0], [0.085, 0.06], [0.08, 0.12], [0.03, 0.16], [0.045, 0.18], [0, 0.27]], 0, 2.68, 0, BRASS, 10),
    ...[0.42, 0.29, 0.17].map((y, k) => box(0.13 - k * 0.02, 0.12, 0.06, 0, 1.69 + y - 0.06, [0.375, 0.39, 0.4][k], SAFFRON)),
    turned([[0.17, 0], [0.18, 0.12], [0.14, 0.26], [0.07, 0.34], [0, 0.36]], 0, 0.52, -0.12, 0xb8471c, 12, 0x9a3414), // a plain sindoor stone
    ...garland([-0.13, 0.76, 0.05], [0.13, 0.76, 0.05], 0.1, 8),
    ...garland([-0.42, 1.34, 0.4], [0, 1.34, 0.4], 0.13, 10), ...garland([0, 1.34, 0.4], [0.42, 1.34, 0.4], 0.13, 10), ...garland([-0.43, 1.3, 0.4], [-0.43, 0.8, 0.4], 0, 10), ...garland([0.43, 1.3, 0.4], [0.43, 0.8, 0.4], 0, 10),
    rod([0, 1.33, 0.26], [0, 1.17, 0.26], 0.008, 0x5c4a2a), turned([[0.075, 0], [0.06, 0.03], [0.045, 0.1], [0.02, 0.13], [0, 0.14]], 0, 1.04, 0.26, BRASS, 10, dark(BRASS)), ball(0.02, 0, 1.035, 0.26, dark(BRASS)),
    rod([0.44, 1.6, -0.36], [0.44, 3.15, -0.36], 0.014, 0x8a6a30), // the flag's pole
  ];
  for (const x of [-0.24, 0.02, 0.26]) out.push(turned([[0.025, 0], [0.055, 0.03], [0.045, 0.03], [0, 0.015]], x, 0.42, 0.42, CLAY, 8), ...(x === 0.02 ? [ball(0.016, x, 0.465, 0.42, 0xd8a848, 1, 2, 1)] : [ball(0.03, x, 0.44, 0.42, MARIGOLD[0])]));
  const flag = new THREE.BufferGeometry(); // both faces, with a fold in it
  const p = [[0, 3.12, 0], [0, 2.78, 0], [0.26, 2.99, 0.05], [0.52, 2.9, -0.02]], v = [0, 1, 2, 1, 3, 2, 0, 2, 1, 1, 2, 3].flatMap((k) => p[k]);
  flag.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); flag.setIndex([...v.keys()].slice(0, 12)); flag.computeVertexNormals();
  return [...out, tinted(flag.translate(0.45, 0, -0.36), 0xb02c1e, 0x9c2418)];
}
function waterStand() {
  const out = [box(1.36, 0.1, 0.66, 0, 0, 0, 0x6e5a48), box(1.28, 0.5, 0.56, 0, 0.1, 0, 0x2f7f86, 0, 0x215a60), box(1.38, 0.06, 0.66, 0, 0.6, 0, LIME)];
  for (const x of [-0.42, 0, 0.42]) out.push(
    turned([[0.1, 0], [0.18, 0.08], [0.205, 0.18], [0.17, 0.29], [0.085, 0.34], [0.08, 0.37], [0.105, 0.4], [0.09, 0.41]], x, 0.66, 0, 0xb0623a, 14, 0x74381e),
    turned([[0.208, 0], [0.206, 0.09], [0.182, 0.115]], x, 0.79, 0, x ? 0x9c2a1e : 0xa87a22, 14), // the wet cloth round it
    turned([[0.1, 0], [0.11, 0.02], [0.03, 0.05], [0.02, 0.08], [0, 0.085]], x, 1.065, 0, STEEL, 10));
  for (const x of [-0.21, 0.21]) out.push(turned([[0.03, 0], [0.04, 0.1], [0.036, 0.1], [0.028, 0.02], [0, 0.02]], x, 0.66, 0.2, STEEL, 8, dark(STEEL)));
  for (const x of [-0.62, 0.62]) for (const z of [-0.25, 0.25]) out.push(box(0.055, 1.62, 0.055, x, 0.63, z, WOOD, 0, dark(WOOD)));
  out.push(box(1.32, 0.42, 0.03, 0, 1.76, 0.285, WOOD), sign('pyau', 1.22, 0.36, 0, 1.97, 0.302), sign('pyau', 1.22, 0.36, 0, 1.97, -0.268).rotateY(Math.PI));
  for (const s of [-1, 1]) out.push(tinted(new THREE.BoxGeometry(1.56, 0.05, 0.5).rotateX(s * 0.5).translate(0, 2.32, s * 0.2), 0xa07a3e, 0x7d5c2c)); // thatch
  return [...out, rod([-0.8, 2.44, 0], [0.8, 2.44, 0], 0.035, 0x8a6a30)];
}

/** All the pieces of a thing in one shape. */
function finished(list) {
  let points = 0, corners = 0;
  for (const g of list) { points += g.attributes.position.count; corners += g.index.count; }
  const out = new THREE.BufferGeometry(), index = new Uint32Array(corners), put = {};
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) out.setAttribute(name, new THREE.BufferAttribute(put[name] = new Float32Array(points * size), size));
  let at = 0, n = 0;
  for (const { attributes: a, index: { array } } of list) {
    for (const name of ['position', 'normal', 'color']) put[name].set(a[name].array, at * 3);
    if (a.uv) put.uv.set(a.uv.array, at * 2);
    else for (let i = 0; i < a.position.count; i++) { put.uv[(at + i) * 2] = WHITE[0]; put.uv[(at + i) * 2 + 1] = WHITE[1]; }
    for (let i = 0; i < array.length; i++) index[n++] = array[i] + at;
    at += a.position.count;
  }
  return out.setIndex(new THREE.BufferAttribute(index, 1));
}

/**
 * Draws whatever stands near the focus. Two dozen shapes in tiles would each be a draw call a tile; here they
 * share one buffer and go out in one multi-draw, each left out by itself when it is out of view.
 */
class Display {
  constructor(parent, shapes, spots) {
    const made = shapes.map((make) => [true, false].map((full) => { fine = full; return finished(make()); }));
    const material = plain().clone();
    material.map = canvasTexture(...SHEET, drawSheet);
    material.map.anisotropy = 4;
    const all = made.flat(), mesh = this.mesh = new THREE.BatchedMesh(MOST, all.reduce((n, g) => n + g.attributes.position.count, 0), all.reduce((n, g) => n + g.index.count, 0), material);
    this.ids = made.map((pair) => pair.map((g) => mesh.addGeometry(g)));
    for (let k = 0; k < MOST; k++) mesh.setVisibleAt(mesh.addInstance(0), false);
    mesh.sortObjects = false;
    mesh.frustumCulled = false; // it sees to that for each thing
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.cells = new Map();
    for (const s of spots) {
      const k = `${Math.floor(s.x / CELL)},${Math.floor(s.z / CELL)}`;
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(s);
    }
    this.last = new THREE.Vector3(Infinity);
    this.used = 0;
  }

  // the three things city.js asks of its scenery
  refresh() { this.last.x = Infinity; }
  conceal() {}
  update(focus) {
    if (Math.hypot(focus.x - this.last.x, focus.z - this.last.z, focus.y - this.last.y) < 4) return;
    this.last.copy(focus);
    const { mesh } = this, up = Math.max(0, focus.y - 40), reach = TALL * LEAN.reach, n = Math.ceil(reach / CELL), ci = Math.floor(focus.x / CELL), cj = Math.floor(focus.z / CELL);
    let k = 0;
    for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) for (const s of this.cells.get(`${i},${j}`) || []) {
      const d = counted(Math.hypot(s.x - focus.x, s.z - focus.z, up)) / LEAN.reach;
      if (d > s.to || k === MOST) continue;
      mesh.setGeometryIdAt(k, this.ids[s.shape][d < NEAR ? 0 : 1]);
      mesh.setMatrixAt(k, s.matrix);
      mesh.setColorAt(k, s.color);
      mesh.setVisibleAt(k++, true);
    }
    for (let i = k; i < this.used; i++) mesh.setVisibleAt(i, false);
    this.used = k;
  }
}

// what each of the eight trades of SIGNS in facade.js puts out; a barber and a chemist put out little
const TRADES = [['drinks'], ['plastic', 'pots'], ['grocer', 'grocer', 'greens'], ['cloth'], ['plastic'], ['pots'], ['drinks', 'greens', 'grocer'], ['greens', 'pots']];

export function goods(plan) {
  const T0 = performance.now();
  const { city } = plan, rng = plan.rng(4721), pick = (list) => list[Math.floor(rng() * list.length)];
  const kinds = Object.keys(HEAPS), shapes = [...kinds.flatMap((k) => HEAPS[k]), ...ODDS, shrine, waterStand], spots = [];
  const first = (kind) => kinds.indexOf(kind) * 2, odd = kinds.length * 2, SHRINE = odd + ODDS.length, small = () => odd + Math.floor(rng() * ODDS.length);
  const put = (shape, x, z, yaw, to, size = 1) => spots.push({ x, z, shape, to, matrix: placed(x, 0, z, yaw, size), color: new THREE.Color().setScalar(0.88 + rng() * 0.12) });

  // the doors that stand on the walls, by the ground they are on
  const doors = new Map(), near = (x, z) => Math.round(x / 6) * 4096 + Math.round(z / 6), m = new THREE.Matrix4();
  for (const t of city.architecture.find((a) => a.tiles[0].meshes[0].mesh.geometry === city.kit.door.geometry).tiles) {
    const { mesh } = t.meshes[0];
    for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); const x = m.elements[12], z = m.elements[14], k = near(x, z); if (!doors.has(k)) doors.set(k, []); doors.get(k).push([x, z]); }
  }

  const TA = performance.now(); plan.walls; const TB = performance.now();
  for (const w of plan.walls) {
    if (w.road < 15.85) continue; // no room between it and those who walk past
    const bays = Math.max(1, Math.floor(w.w / 5.5)), bay = w.w / bays, share = w.market ? 0.95 : w.x < -580 ? 0.42 : w.x > 720 ? 0.08 : 0.15;
    const rx = w.nz, rz = -w.nx; // along the wall, to the right of whatever faces the street
    const shut = new Set(); // the doors on this wall
    for (let u = -w.w / 2; u < w.w / 2 + 6; u += 6) for (const i of [-6, 0, 6]) for (const j of [-6, 0, 6]) for (const d of doors.get(near(w.x + rx * u + i, w.z + rz * u + j)) || []) shut.add(d);
    const stand = (shape, u, half, high) => {
      const x = w.x + rx * u + w.nx * 0.03, z = w.z + rz * u + w.nz * 0.03, mx = x + w.nx * 0.28, mz = z + w.nz * 0.28;
      for (const d of shut) if (Math.hypot(d[0] - x, d[1] - z) < half + 0.95) return false;
      for (const s of [-1, 1]) if (!city.pointInside({ x: x + rx * s * half - w.nx * 0.4, y: 1, z: z + rz * s * half - w.nz * 0.4 })) return false; // no wall here after all
      for (const s of half > 0.5 ? [-0.7, 0.7] : [0]) if (!plan.free(mx + rx * s, mz + rz * s, 0.2)) return false;
      put(shape, x, z, w.face, FAR);
      plan.take(mx, mz, half);
      plan.block(mx, mz, w.face, half, 0.25, high);
      return true;
    };
    for (let i = 0; i < bays; i++) {
      const u = (i + 0.5) * bay - w.w / 2, spare = bay / 2 - DOOR - 1.05;
      if (i && rng() < share * 0.9) stand(small(), u - bay / 2, 0.34, 0.9); // against the pier
      if (rng() > share) continue;
      const shop = city.spots.near(w.x, w.z).filter((s) => s.kind === 'shop').map((s) => shopAt(s, w.x + rx * u + w.nx * 0.2, w.z + rz * u + w.nz * 0.2, 1)).find(Boolean);
      if (shop && (shop.trade === 4 || shop.trade === 5) && rng() < 0.25) continue;
      const heap = first(pick(TRADES[shop?.trade ?? 1])) + (rng() < 0.5 ? 0 : 1);
      // round a door on the wall if there is one; where the heap will not go, something small may
      if (!stand(heap, u + (rng() * 2 - 1) * Math.max(0, spare), 1.06, 0.8) && !stand(heap, u + spare, 1.06, 0.8) && !stand(heap, u - spare, 1.06, 0.8)) stand(small(), u + (rng() < 0.5 ? 0.9 : -0.9), 0.34, 0.9);
    }
  }

  const T1 = performance.now();
  // a shrine or a water stand at every second market block, now and then elsewhere; faced from the pavement
  let turn = 0, done = false;
  for (const [i, s] of plan.sides.entries()) { // four to a block
    if (i % 4 === 0) done = !(s.market ? ((s.cx + s.cz) / 104 + 100) % 2 : rng() < (s.old ? 0.2 : 0.08));
    if (done || s.kind !== 'town' || s.metro || rng() < 0.25) continue;
    for (let tries = 0; tries < 12 && !done; tries++) {
      const p = s.at((rng() * 2 - 1) * 20, -0.86); // the tea stalls and bus stops come and go beyond 24
      if (!plan.claim(p.x, p.z, 0.72)) continue;
      const which = turn++ % 2;
      put(SHRINE + which, p.x, p.z, s.face + Math.PI, TALL);
      plan.block(p.x, p.z, s.face, which ? 0.68 : 0.56, which ? 0.32 : 0.52, 2.4);
      done = true;
    }
  }
  const T2 = performance.now();
  plan.tiles.push(new Display(city.group, shapes, spots));
  console.warn('goods', spots.length, 'doors', TA - T0, 'walls', TB - TA, 'place', T1 - TB, '|', T1 - T0, T2 - T1, performance.now() - T2); for (let n = 0; n < SHRINE + 2; n++) console.warn('AT', n, spots.filter((s) => s.shape === n).sort((a, b) => Math.hypot(a.x, a.z + 200) - Math.hypot(b.x, b.z + 200)).slice(0, 4).map((s) => [s.x.toFixed(1), s.z.toFixed(1), Math.sin(Math.atan2(s.matrix.elements[8], s.matrix.elements[10])).toFixed(0), Math.cos(Math.atan2(s.matrix.elements[8], s.matrix.elements[10])).toFixed(0)].join(' ')).join('|')); console.warn('tris', plan.tiles.at(-1).mesh._geometryInfo.map((g) => g.indexCount / 3).join(' '));
}
