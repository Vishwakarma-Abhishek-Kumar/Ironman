import * as THREE from 'three';
import { canvasTexture } from '../facade.js';
import { LEAN, within } from '../lean.js';
import { SIGHT } from '../sight.js';
import { box, join, rod, tinted, tube } from './kit.js';

// What stands parked at the kerb: scooters and motorbikes alone or a few together, bicycles, waiting
// cycle-rickshaws, a hand cart tipped on its shafts, now and then a painted goods lorry. They all face
// +z. One pool of instances for each kind serves the whole town and is filled with what is in view:
// tiles would cost a draw call for every kind and tile.

const { PI } = Math;
const NEAR = 64, FAR = 240; // metres: full shapes, and any at all. 0.55 of that on Low
const FULL = 11000, MOST = 23000; // triangles: beyond the first the two-wheelers are all plain, beyond the second nothing more is drawn
const RUBBER = 0x1c1a18, DARK = 0x2a2b2e, STEEL = 0x85878a, SEAT = 0x2b211d, CREAM = 0xc8bd9e, WOOD = 0x7a5533, LENS = 0xb4ad98, TAIL = 0x9c2a20, AMBER = 0xb8701c;
const PAINT = {
  scooter: [0xc9bd9c, 0x2f7f7c, 0xa03a28, 0xc08a1e, 0x34487a, 0x808486, 0x5f7d46, 0x74222f],
  bike: [0x2b2c31, 0x7a1f2a, 0x2c3f70, 0xa33a22, 0x2b2c31, 0x5d6266],
  bicycle: [0x26402f, 0x2b2c31, 0x7a2a22, 0x2c4a6a],
  rickshaw: [0xb8323a, 0x1f7a78, 0xc48a1a, 0x34508a, 0x8a3a72, 0x4c7a3a],
  cart: [0xffffff],
  lorry: [0xc0651c, 0x2a5a94, 0x2f7348, 0xa8322a],
};
for (const list of Object.values(PAINT)) list.forEach((hex, i) => { list[i] = new THREE.Color(hex); });

// ------------------------------------------------------------------ the painted sheet
const SHEET = [1024, 512]; // x, y, width and height of each picture on it
const CELL = { side: [0, 0, 1024, 224], tail: [0, 232, 480, 184], crown: [488, 232, 480, 88], seat: [488, 328, 256, 128], white: [984, 472, 32, 32] };

function flower(g, x, y, r, petals, heart) {
  g.fillStyle = petals;
  for (let k = 0; k < 8; k++) { g.beginPath(); g.ellipse(x + Math.cos((k * PI) / 4) * r * 0.6, y + Math.sin((k * PI) / 4) * r * 0.6, r * 0.42, r * 0.25, (k * PI) / 4, 0, 7); g.fill(); }
  g.fillStyle = heart; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill();
}
/** A board with a band of diamonds round it. */
function board(g, [x, y, w, h], ground, band, dots, edge) {
  g.fillStyle = band; g.fillRect(x, y, w, h);
  g.fillStyle = dots;
  const across = Math.round(w / (edge * 1.4)), down = Math.round((h - edge) / (edge * 1.4));
  const diamond = (a, b) => { const r = edge * 0.36; g.beginPath(); g.moveTo(a - r, b); g.lineTo(a, b - r); g.lineTo(a + r, b); g.lineTo(a, b + r); g.fill(); };
  for (let i = 0; i < across; i++) for (const b of [y + edge / 2, y + h - edge / 2]) diamond(x + ((i + 0.5) * w) / across, b);
  for (let i = 1; i < down; i++) for (const a of [x + edge / 2, x + w - edge / 2]) diamond(a, y + edge / 2 + (i * (h - edge)) / down);
  g.fillStyle = ground; g.fillRect(x + edge, y + edge, w - edge * 2, h - edge * 2);
}
function drawSheet(g) {
  const write = (text, x, y, size, hex) => { g.font = `bold ${size}px "Nirmala UI", "Noto Sans Devanagari", Arial, sans-serif`; g.fillStyle = hex; g.fillText(text, x, y); };
  const red = '#96281f', gold = '#cf9a2c', cream = '#d2c6a4', blue = '#24507e', green = '#2c6a44', pink = '#b84a6c';
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, ...SHEET);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  board(g, CELL.side, blue, gold, red, 28);
  for (let k = 0; k < 4; k++) { // four boards, a flower in every one between its leaves
    const x = 148 + k * 243, y = 112;
    g.fillStyle = [green, red][k % 2]; g.fillRect(x - 104, 40, 208, 144);
    g.strokeStyle = gold; g.lineWidth = 6; g.strokeRect(x - 96, 48, 192, 128);
    g.fillStyle = '#5f8f4a';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * 56, y + 10, 30, 12, s * -0.5, 0, 7); g.ellipse(x + s * 50, y - 22, 24, 9, s * 0.5, 0, 7); g.fill(); }
    flower(g, x, y, 56, [cream, gold][k % 2], [pink, red][k % 2]);
  }
  board(g, CELL.tail, red, gold, green, 20);
  write('HORN OK PLEASE', 240, 302, 47, '#dcc88c');
  write('बुरी नज़र वाले तेरा मुँह काला', 240, 366, 28, cream);
  flower(g, 52, 366, 22, cream, pink); flower(g, 428, 366, 22, cream, pink);
  board(g, CELL.crown, green, gold, red, 14);
  write('शुभ यात्रा', 728, 278, 48, '#dcc88c');
  flower(g, 540, 276, 24, cream, pink); flower(g, 916, 276, 24, cream, pink);
  board(g, CELL.seat, '#1f6a68', gold, red, 18);
  flower(g, 616, 392, 40, pink, gold); flower(g, 544, 392, 20, cream, red); flower(g, 688, 392, 20, cream, red);
}

// ------------------------------------------------------------------ shapes
/** Gives plain pieces what the painted ones have: a spot on the sheet, and how far the owner's colour dyes them. */
const dress = (list, dye = 0) => list.map((g) => {
  const n = g.attributes.position.count, uv = new Float32Array(n * 2), [x, y, w, h] = CELL.white;
  for (let i = 0; i < n; i++) { uv[i * 2] = (x + w / 2) / SHEET[0]; uv[i * 2 + 1] = 1 - (y + h / 2) / SHEET[1]; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g.setAttribute('dye', new THREE.BufferAttribute(new Float32Array(n).fill(dye), 1));
});
/** A picture from the sheet, w x h about (x, y, z), looking the way yaw points. */
function picture(name, w, h, x, y, z, yaw) {
  const g = new THREE.PlaneGeometry(w, h).toNonIndexed().rotateY(yaw).translate(x, y, z), uv = g.attributes.uv.clone(), [cx, cy, cw, ch] = CELL[name];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + 1 + uv.getX(i) * (cw - 2)) / SHEET[0], 1 - (cy + 1 + (1 - uv.getY(i)) * (ch - 2)) / SHEET[1]);
  return dress([tinted(g, 0xffffff)])[0].setAttribute('uv', uv);
}
const blunt = (a) => Math.sign(a) * Math.abs(a) ** 0.75; // rounder than a box, squarer than an egg
/** A smooth body through rings [y, z, half width, half depth, tilt]; tilt 0: upright rings, PI / 2: lying ones. */
function loft(rings, hex, n = 8, x = 0) {
  const all = [[...rings[0]], ...rings, [...rings.at(-1)]], v = [], index = [];
  all[0][2] = all[0][3] = all.at(-1)[2] = all.at(-1)[3] = 0.001; // both ends closed
  all.forEach(([y, z, w, d, tilt = 0], j) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * PI * 2, up = blunt(Math.sin(a)) * d;
      v.push(x + blunt(Math.cos(a)) * w, y + up * Math.cos(tilt), z + up * Math.sin(tilt));
      if (j) { const p = j * n + i, q = j * n + ((i + 1) % n); index.push(p, q, q - n, p, q - n, p - n); }
    }
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return tinted(g, hex);
}
const across = (r, wide, x, y, z, hex, n = 10) => tinted(new THREE.CylinderGeometry(r, r, wide, n).rotateZ(PI / 2).translate(x, y, z), hex);
/** An open wheel: a round tyre, `bars` spokes right through it and a hub. */
const hoop = (x, z, r, thick, bars, wide, hex, n = 14) => [
  tinted(new THREE.TorusGeometry(r - thick, thick, 4, n).rotateY(PI / 2).translate(x, r, z), RUBBER),
  ...Array.from({ length: bars }, (_, k) => tinted(new THREE.BoxGeometry(wide * 0.6, (r - thick) * 2, wide).rotateX((k * PI) / bars).translate(x, r, z), hex)),
  across(0.045, 0.13, x, r, z, hex, 6),
];
/** A mudguard round a wheel, from one angle to the other (0: straight behind, PI: before it). */
function guard(x, y, z, r, from, to, wide, hex, steps = 5) {
  const g = new THREE.CylinderGeometry(r, r, wide, steps, 1, true, PI - to, to - from).rotateZ(PI / 2).translate(x, y, z);
  return tinted(g, hex);
}
const mirrors = (y, z, out) => [-1, 1].flatMap((s) => [rod([s * (out - 0.12), y, z], [s * out, y + 0.2, z], 0.009, DARK, 3), box(0.115, 0.07, 0.025, s * out, y + 0.17, z, DARK)]);

function scooter() {
  const paint = [
    loft([[0.5, -0.02, 0.1, 0.16], [0.53, -0.14, 0.17, 0.2], [0.56, -0.48, 0.19, 0.19], [0.63, -0.76, 0.16, 0.13], [0.69, -0.96, 0.07, 0.05]], 0xffffff, 10), // the rear body
    loft([[0.3, 0.32, 0.14, 0.03, PI / 2], [0.5, 0.42, 0.21, 0.035, PI / 2], [0.76, 0.475, 0.2, 0.04, PI / 2], [0.94, 0.49, 0.11, 0.05, PI / 2]], 0xffffff), // the leg shield
    loft([[0.5, 0.5, 0.06, 0.05, PI / 2], [0.72, 0.53, 0.1, 0.08, PI / 2], [0.92, 0.51, 0.07, 0.06, PI / 2]], 0xffffff, 6),
    loft([[1.0, 0.4, 0.09, 0.04], [1.02, 0.5, 0.15, 0.08], [1.0, 0.63, 0.09, 0.075]], 0xffffff),
    loft([[0.41, 0.44, 0.07, 0.04], [0.53, 0.58, 0.085, 0.045], [0.545, 0.7, 0.085, 0.045], [0.44, 0.88, 0.06, 0.04]], 0xffffff, 6),
    box(0.32, 0.07, 0.52, 0, 0.27, 0.12, 0xffffff),
  ];
  const trim = [
    ...[0.66, -0.6].flatMap((z) => [across(0.25, 0.11, 0, 0.25, z, RUBBER, 14), across(0.165, 0.125, 0, 0.25, z, STEEL, 9), across(0.05, 0.15, 0, 0.25, z, DARK, 5)]),
    loft([[0.75, 0.02, 0.1, 0.035], [0.755, -0.2, 0.15, 0.055], [0.77, -0.52, 0.16, 0.06], [0.8, -0.86, 0.11, 0.045]], SEAT),
    box(0.26, 0.015, 0.4, 0, 0.34, 0.12, RUBBER),
    rod([-0.36, 1.05, 0.44], [-0.12, 1.05, 0.49], 0.022, RUBBER), rod([0.12, 1.05, 0.49], [0.36, 1.05, 0.44], 0.022, RUBBER), ...mirrors(1.05, 0.47, 0.29),
    tinted(new THREE.CircleGeometry(0.066, 9).translate(0, 1.0, 0.71), LENS), box(0.16, 0.06, 0.03, 0, 0.69, -0.99, TAIL),
    box(0.19, 0.12, 0.015, 0, 0.5, -0.94, CREAM), box(0.17, 0.09, 0.015, 0, 0.62, 0.62, CREAM),
    ...[-1, 1].flatMap((s) => [box(0.05, 0.04, 0.03, s * 0.13, 0.82, 0.52, AMBER), rod([s * 0.08, 0.5, 0.56], [s * 0.08, 0.25, 0.66], 0.018, STEEL, 4)]),
    rod([-0.17, 0.27, -0.25], [-0.17, 0.33, -0.86], 0.045, DARK, 6), rod([0.14, 0.27, -0.12], [0.2, 0.01, -0.06], 0.013, STEEL, 3),
    ...[-1, 1].map((s) => rod([s * 0.13, 0.76, -0.72], [s * 0.11, 0.85, -0.98], 0.012, STEEL, 3)), rod([-0.11, 0.85, -0.98], [0.11, 0.85, -0.98], 0.012, STEEL, 3),
  ];
  return join([...dress(paint, 1), ...dress(trim)]);
}

function bike() {
  const r = 0.305, zf = 0.7, zb = -0.63;
  const paint = [
    loft([[0.82, -0.08, 0.08, 0.06], [0.87, 0.06, 0.15, 0.12], [0.89, 0.26, 0.16, 0.125], [0.86, 0.42, 0.08, 0.07]], 0xffffff), // the tank
    loft([[0.75, -0.42, 0.11, 0.05], [0.79, -0.7, 0.1, 0.05], [0.84, -0.92, 0.05, 0.03]], 0xffffff, 6),
    ...[-1, 1].map((s) => loft([[0.67, 0.0, 0.015, 0.05], [0.66, -0.16, 0.03, 0.1], [0.72, -0.38, 0.015, 0.04]], 0xffffff, 5, s * 0.13)),
    guard(0, r, zf, r + 0.035, 0.9, 2.5, 0.12, 0xffffff),
    loft([[0.95, 0.49, 0.1, 0.09], [0.93, 0.6, 0.12, 0.115], [0.92, 0.65, 0.1, 0.1]], 0xffffff),
  ];
  const trim = [
    ...hoop(0, zf, r, 0.055, 3, 0.04, STEEL), ...hoop(0, zb, r, 0.062, 3, 0.04, STEEL),
    loft([[0.8, 0.0, 0.09, 0.03], [0.8, -0.25, 0.14, 0.045], [0.85, -0.55, 0.13, 0.045], [0.88, -0.82, 0.07, 0.025]], SEAT),
    box(0.2, 0.2, 0.36, 0, 0.27, 0.08, 0x4a4c4f), across(0.09, 0.28, 0, 0.36, 0.1, STEEL, 8), // the engine and its finned barrel
    box(0.13, 0.26, 0.13, 0, 0.46, 0.16, 0x4a4c4f), ...[0, 1, 2].map((k) => box(0.2, 0.018, 0.2, 0, 0.51 + k * 0.07, 0.17, STEEL)),
    rod([0, 0.9, 0.44], [0, 0.34, 0.33], 0.024, DARK, 4), rod([0, 0.8, 0.3], [0, 0.74, -0.7], 0.03, DARK, 4),
    ...[-1, 1].flatMap((s) => [rod([s * 0.1, 0.98, 0.44], [s * 0.1, r, zf], 0.024, STEEL, 5), rod([s * 0.1, 0.35, -0.1], [s * 0.1, r, zb], 0.022, DARK, 4),
      rod([s * 0.13, r + 0.04, zb + 0.03], [s * 0.12, 0.72, -0.42], 0.028, STEEL, 5), rod([s * 0.1, 1.02, 0.44], [s * 0.38, 1.03, 0.36], 0.02, RUBBER, 4), box(0.05, 0.035, 0.035, s * 0.17, 0.84, 0.56, AMBER)]),
    rod([-0.1, 1.02, 0.44], [0.1, 1.02, 0.44], 0.016, STEEL, 4), ...mirrors(1.03, 0.4, 0.3),
    rod([-0.08, 0.56, 0.3], [-0.13, 0.27, 0.22], 0.02, STEEL, 4), rod([-0.13, 0.27, 0.22], [-0.16, 0.3, -0.3], 0.022, STEEL, 4), rod([-0.17, 0.3, -0.28], [-0.18, 0.38, -0.88], 0.05, STEEL, 7),
    guard(0, r, zb, r + 0.045, 0.1, 1.5, 0.13, DARK), tinted(new THREE.CircleGeometry(0.085, 9).translate(0, 0.92, 0.725), LENS),
    box(0.12, 0.06, 0.03, 0, 0.8, -0.94, TAIL), box(0.18, 0.12, 0.015, 0, 0.58, -0.99, CREAM), rod([0.1, 0.32, -0.06], [0.2, 0.04, -0.01], 0.013, STEEL, 3),
    ...[-1, 1].map((s) => rod([s * 0.12, 0.84, -0.55], [s * 0.09, 0.92, -0.92], 0.012, STEEL, 3)), rod([-0.09, 0.92, -0.92], [0.09, 0.92, -0.92], 0.012, STEEL, 3),
  ];
  return join([...dress(paint, 1), ...dress(trim)]);
}

/** Either of them from across the street. */
function farRide() {
  const wheels = [0.67, -0.61].flatMap((z) => [tinted(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 7, 1, true).rotateZ(PI / 2).translate(0, 0.28, z), RUBBER), tinted(new THREE.CircleGeometry(0.28, 7).rotateY(PI / 2).translate(0, 0.28, z), DARK), ...[-0.052, 0.052].map((x) => tinted(new THREE.CircleGeometry(0.17, 6).rotateY(PI / 2).translate(x, 0.28, z), STEEL))]);
  const paint = [
    loft([[0.55, -0.02, 0.11, 0.17], [0.6, -0.5, 0.17, 0.19], [0.68, -0.9, 0.07, 0.06]], 0xffffff, 5),
    loft([[0.34, 0.36, 0.13, 0.05, PI / 2], [0.7, 0.48, 0.18, 0.06, PI / 2], [0.98, 0.52, 0.12, 0.12, PI / 2]], 0xffffff, 4),
  ];
  return join([...dress(paint, 1), ...dress([...wheels, box(0.27, 0.09, 0.84, 0, 0.75, -0.44, SEAT), rod([-0.36, 1.05, 0.44], [0.36, 1.05, 0.44], 0.028, DARK, 3), box(0.14, 0.06, 0.03, 0, 0.72, -0.98, TAIL)])]);
}

function bicycle() {
  const r = 0.335, zf = 0.56, zb = -0.52, tubes = [[[0, 0.3, 0.02], [0, 0.82, -0.14]], [[0, 0.3, 0.02], [0, 0.72, 0.4]], [[0, 0.78, -0.12], [0, 0.82, 0.38]], [[0, 0.68, 0.42], [0, 1.02, 0.35]]];
  for (const s of [-1, 1]) tubes.push([[s * 0.05, r, zb], [0, 0.3, 0.02]], [[s * 0.05, r, zb], [0, 0.78, -0.12]], [[s * 0.05, r, zf], [s * 0.03, 0.7, 0.42]]);
  const trim = [
    ...hoop(0, zf, r, 0.022, 4, 0.012, STEEL, 16), ...hoop(0, zb, r, 0.022, 4, 0.012, STEEL, 16),
    loft([[0.88, -0.02, 0.03, 0.02], [0.89, -0.14, 0.08, 0.035], [0.9, -0.28, 0.09, 0.04]], 0x5a3520, 6),
    ...[-1, 1].flatMap((s) => [rod([0, 1.02, 0.35], [s * 0.22, 1.05, 0.44], 0.013, STEEL, 4), rod([s * 0.22, 1.05, 0.44], [s * 0.27, 1.03, 0.26], 0.02, RUBBER, 4), rod([s * 0.08, r, zb], [s * 0.08, 0.7, -0.6], 0.01, STEEL, 3), box(0.09, 0.025, 0.08, s * 0.12, s > 0 ? 0.42 : 0.16, 0.02 + s * 0.09, RUBBER)]),
    across(0.09, 0.02, 0.06, 0.3, 0.02, STEEL, 8), box(0.2, 0.02, 0.42, 0, 0.7, -0.52, STEEL), rod([0.05, 0.32, -0.3], [0.22, 0.02, -0.24], 0.012, STEEL, 3),
    // a wire basket before the bars, a steel tiffin in it
    box(0.3, 0.02, 0.22, 0, 0.78, 0.6, WOOD), ...[-1, 1].flatMap((s) => [box(0.02, 0.18, 0.22, s * 0.15, 0.78, 0.6, WOOD), box(0.3, 0.18, 0.02, 0, 0.78, 0.6 + s * 0.11, WOOD)]), tube(0.07, 0.07, 0.24, 0.03, 0.8, 0.6, STEEL, 7),
  ];
  return join([...dress([...tubes.map(([a, b]) => rod(a, b, 0.017, 0xffffff, 4)), guard(0, r, zf, r + 0.025, 0.8, 2.6, 0.06, 0xffffff), guard(0, r, zb, r + 0.025, 0.2, 2.2, 0.06, 0xffffff)], 1), ...dress(trim)]);
}

function rickshaw() {
  const r = 0.34, zf = 1.08, zb = -0.6, W = 0.4, top = [1.2, -0.62], R = 0.6;
  const at = (a) => [top[0] + Math.sin(a) * R, top[1] + Math.cos(a) * R];
  const from = 0.75, to = 3.3, steps = 6, hood = [], trim = [];
  for (let k = 0; k < steps; k++) { // the hood: a cloth over bent canes, open at the front and half way down its sides
    const a = from + ((to - from) * k) / steps, b = a + (to - from) / steps, [ya, za] = at(a), [yb, zb2] = at(b), v = [-W, ya, za, W, ya, za, W, yb, zb2, -W, ya, za, W, yb, zb2, -W, yb, zb2];
    if (k > 1) for (const s of [-1, 1]) v.push(s * W, ...top, s * W, ya, za, s * W, yb, zb2);
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    hood.push(tinted(g, k % 2 ? 0xd6d0c4 : 0xffffff));
  }
  for (const a of [from, 1.6, 2.45, to]) { const [y, z] = at(a); trim.push(rod([-W - 0.02, y + 0.005, z], [W + 0.02, y + 0.005, z], a === from ? 0.03 : 0.016, a === from ? 0xc79a30 : CREAM, 4), ...[-1, 1].map((s) => rod([s * (W + 0.01), ...top], [s * (W + 0.01), y, z], 0.013, CREAM, 3))); }
  trim.push(
    ...hoop(0, zf, r, 0.026, 4, 0.014, STEEL), ...[-1, 1].flatMap((s) => hoop(s * 0.52, zb, r, 0.026, 4, 0.014, STEEL)), rod([-0.52, r, zb], [0.52, r, zb], 0.02, DARK, 4),
    box(0.76, 0.13, 0.46, 0, 0.8, -0.5, 0x8a2a30), box(0.76, 0.5, 0.1, 0, 0.88, -0.78, 0x8a2a30), box(0.72, 0.34, 0.44, 0, 0.46, -0.52, 0x1f5a58), box(0.74, 0.05, 0.52, 0, 0.42, -0.06, WOOD),
    ...[-1, 1].flatMap((s) => [rod([s * 0.38, 0.95, -0.7], [s * 0.38, 1.0, -0.28], 0.022, STEEL, 4), rod([s * 0.38, 0.82, -0.3], [s * 0.38, 1.0, -0.28], 0.018, STEEL, 4), rod([s * 0.38, 0.95, -0.7], [s * 0.41, 1.2, -0.62], 0.018, STEEL, 4), picture('seat', 0.44, 0.32, s * 0.366, 0.63, -0.52, (s * PI) / 2)]),
    rod([0, r, 0.36], [0, 0.94, 0.26], 0.022, DARK, 4), rod([0, 0.42, -0.2], [0, r, 0.36], 0.026, DARK, 4), rod([0, r, 0.36], [0, 0.74, 0.92], 0.022, DARK, 4), rod([0, 0.84, 0.28], [0, 0.86, 0.9], 0.022, DARK, 4), rod([0, 0.7, 0.93], [0, 1.08, 0.86], 0.022, DARK, 4),
    ...[-1, 1].flatMap((s) => [rod([s * 0.05, r, zf], [s * 0.03, 0.74, 0.93], 0.016, DARK, 4), rod([0, 1.08, 0.86], [s * 0.26, 1.12, 0.84], 0.014, STEEL, 4), rod([s * 0.26, 1.12, 0.84], [s * 0.29, 1.1, 0.66], 0.022, RUBBER, 4)]),
    loft([[0.98, 0.38, 0.03, 0.02], [0.99, 0.26, 0.08, 0.035], [1.0, 0.12, 0.1, 0.04]], 0x5a3520, 6), across(0.1, 0.02, 0.06, r, 0.36, STEEL, 8),
    picture('seat', 0.72, 0.36, 0, 0.66, -0.842, PI),
  );
  const pictures = trim.filter((g) => g.attributes.dye), rest = trim.filter((g) => !g.attributes.dye);
  const guards = [guard(0, r, zf, r + 0.03, 0.8, 2.6, 0.08, 0xffffff), ...[-1, 1].map((s) => guard(s * 0.52, r, zb, r + 0.04, 0.1, 2.9, 0.12, 0xffffff))];
  return join([...dress([...hood, ...guards], 1), ...dress(rest), ...pictures]);
}

/** A long flat cart on two tall wheels, tipped forward onto its shafts, sacks left on it. */
function cart() {
  const list = [], bed = [];
  for (let k = 0; k < 6; k++) bed.push(box(0.17, 0.035, 2.1, -0.45 + k * 0.18, 0, k % 2 ? 0.02 : -0.02, [WOOD, 0x8a6440, 0x6c4a2c][k % 3]));
  for (const z of [-0.85, 0, 0.85]) bed.push(box(1.08, 0.07, 0.08, 0, -0.07, z, 0x5c3f26));
  for (const s of [-1, 1]) bed.push(box(0.07, 0.08, 3.1, s * 0.44, -0.1, 0.5, 0x5c3f26));
  bed.push(rod([-0.5, -0.04, 1.98], [0.5, -0.04, 1.98], 0.028, WOOD, 5));
  for (const [x, z, a, w] of [[-0.2, -0.55, 0.2, 1], [0.24, -0.42, -0.3, 0.9], [0.02, -0.5, 1.3, 0.85]]) {
    const high = a > 1 ? 0.3 : 0.03;
    bed.push(loft([[0, -0.36, 0.1, 0.06], [0.02, -0.26, 0.2, 0.12], [0.02, 0.26, 0.2, 0.12], [0, 0.36, 0.1, 0.06]], a > 1 ? 0x9a8458 : 0xa89468, 7).scale(w, w, w).rotateY(a).translate(x, high + 0.1, z));
  }
  for (const g of bed) list.push(g.rotateX(0.27).translate(0, 0.62, -0.2));
  for (const s of [-1, 1]) list.push(...hoop(s * 0.64, -0.2, 0.46, 0.03, 5, 0.035, 0x7c3a24, 18));
  list.push(rod([-0.64, 0.46, -0.2], [0.64, 0.46, -0.2], 0.03, DARK, 5));
  return join(dress(list));
}

function lorry() {
  const cab = new THREE.Shape([[1.12, 0.62], [2.3, 0.62], [2.36, 1.28], [2.12, 2.04], [1.12, 2.08]].map((p) => new THREE.Vector2(...p)));
  const paint = [
    tinted(new THREE.ExtrudeGeometry(cab, { depth: 1.56, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -0.78).rotateY(-PI / 2), 0xffffff),
    ...[-1, 1].flatMap((s) => [-2.3, -1.5, -0.7, 0.1, 0.92].map((z) => box(0.07, 1.4, 0.09, s * 0.87, 0.82, z, 0xffffff))),
    ...[-1, 1].map((s) => box(0.06, 0.09, 3.3, s * 0.87, 2.16, -0.69, 0xffffff)), box(1.74, 0.09, 0.06, 0, 2.16, -2.3, 0xffffff), box(1.74, 1.42, 0.06, 0, 0.82, 0.95, 0xffffff),
  ];
  const trim = [
    box(1.0, 0.18, 4.4, 0, 0.5, 0, DARK), box(1.8, 0.1, 3.34, 0, 0.74, -0.68, 0x5c3f26),
    ...[1.62, -1.4].flatMap((z) => [-1, 1].flatMap((s) => [across(0.39, 0.24, s * 0.75, 0.39, z, RUBBER, 16), across(0.2, 0.25, s * 0.76, 0.39, z, 0xa8762a, 8), across(0.09, 0.28, s * 0.76, 0.39, z, TAIL, 6)])),
    tinted(new THREE.BoxGeometry(1.42, 0.6, 0.02).rotateX(-0.306).translate(0, 1.68, 2.294), 0x2c3a40), ...[-1, 1].map((s) => box(0.02, 0.5, 0.6, s * 0.835, 1.36, 1.72, 0x2c3a40)),
    box(0.02, 0.62, 0.035, 0, 1.38, 2.32, DARK), box(0.9, 0.3, 0.04, 0, 0.88, 2.37, DARK), ...[0, 1, 2].map((k) => box(0.86, 0.025, 0.05, 0, 0.93 + k * 0.09, 2.38, STEEL)),
    ...[-1, 1].flatMap((s) => [tinted(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10).rotateX(PI / 2).translate(s * 0.62, 1.02, 2.39), LENS), box(0.12, 0.07, 0.05, s * 0.62, 0.8, 2.37, AMBER), rod([s * 0.84, 1.5, 2.1], [s * 1.0, 1.55, 2.24], 0.014, DARK, 3), box(0.14, 0.26, 0.04, s * 1.02, 1.42, 2.25, DARK), box(0.16, 0.1, 0.03, s * 0.72, 0.6, -2.4, TAIL), box(0.3, 0.3, 0.02, s * 0.72, 0.28, -1.95, RUBBER)]),
    ...[-3, -2, -1, 0, 1, 2, 3].map((k) => box(0.262, 0.17, 0.12, k * 0.262, 0.5, 2.4, k % 2 ? 0x2a2622 : 0xc1911f)), box(1.7, 0.12, 0.08, 0, 0.5, -2.38, CREAM), box(0.44, 0.13, 0.02, 0, 0.72, -2.43, CREAM),
    box(1.6, 0.34, 0.1, 0, 2.1, 2.08, 0x7a2a20), // the crown board
    ...Array.from({ length: 9 }, (_, k) => tinted(new THREE.OctahedronGeometry(0.075).translate((k - 4) * 0.16, 1.32 - Math.cos(((k - 4) / 4) * 1.5) * 0.14, 2.41), k % 2 ? 0xc26a18 : 0xc99a24)), // marigolds
    loft([[1.72, -2.2, 0.72, 0.3], [1.95, -1.7, 0.8, 0.46], [2.02, -0.7, 0.82, 0.52], [1.92, 0.3, 0.8, 0.44], [1.75, 0.84, 0.74, 0.3]], 0x4f6a5c, 10), // goods under a sheet, and the ropes over it
    ...[[1.95, -1.7, 0.8, 0.46], [2.02, -0.7, 0.82, 0.52], [1.92, 0.3, 0.8, 0.44]].flatMap(([y, z, w, d]) => {
      const over = [0, 1, 2, 3, 4].map((i) => { const a = ((i + 0.5) / 10) * PI * 2; return [blunt(Math.cos(a)) * w * 1.01, y + blunt(Math.sin(a)) * d * 1.02, z]; });
      return over.slice(1).map((p, i) => rod(over[i], p, 0.02, CREAM, 3));
    }),
    ...[-1, 1].flatMap((s) => [box(0.02, 0.09, 1.1, s * 0.838, 1.1, 1.72, CREAM), box(0.03, 0.04, 0.14, s * 0.845, 1.24, 1.3, DARK)]),
    ...[-1, 1].map((s) => box(0.04, 0.8, 3.26, s * 0.85, 0.82, -0.68, WOOD)), box(1.7, 0.8, 0.04, 0, 0.82, -2.33, WOOD),
  ];
  return join([...dress(paint, 1), ...dress(trim), ...[-1, 1].map((s) => picture('side', 3.4, 0.78, s * 0.912, 1.24, -0.69, (s * PI) / 2)), picture('tail', 1.8, 0.8, 0, 1.24, -2.36, PI), picture('crown', 1.54, 0.3, 0, 2.27, 2.135, 0)]);
}

// ------------------------------------------------------------------ where they stand
/** Finds room for one group on a side of a block, about t along it. Gives the group, or nothing. */
function park(plan, side, rng, t, dice) {
  const tone = Math.floor(rng() * 8), hand = rng() < 0.5 ? -1 : 1, list = [];
  const stand = (kind, at, o, yaw, lean = 0) => list.push({ kind, t: at, o, yaw, lean });
  let wide, deep, high = 1.05, middle;
  const two = dice < 0.3;
  if (two) { // two-wheelers, mostly scooters or mostly motorbikes: often one or a pair, each left as its owner liked
    const n = 1 + Math.floor(rng() ** 1.8 * 5), slant = hand * (0.3 + rng() * 0.3), much = rng() < 0.6 ? 0.8 : 0.25, row = [];
    let long = 0, was = 0;
    for (let k = 0; k < n; k++) {
      const turn = slant + (rng() - 0.5) * 0.5;
      // clear of the last one however the two are turned, and some way on; now and then a whole place is empty
      if (k) long += (1 + Math.sin(Math.abs(turn - was))) / Math.cos(turn) + (rng() < 0.2 ? 1 : rng() ** 2 * 0.6);
      row.push([long, was = turn]);
    }
    for (const [along, turn] of row) stand(rng() < much ? 'scooter' : 'bike', t + along - long / 2, 1.1 + rng() * 0.18, (rng() < 0.15 ? 0 : PI) + turn, 0.09 + rng() * 0.05);
    wide = long / 2 + 0.9; deep = 0.95; middle = 1.2;
  } else if (dice < 0.5) {
    const n = 2 + Math.floor(rng() * 3), slant = hand * (0.5 + rng() * 0.3);
    for (let k = 0; k < n; k++) stand('bicycle', t + (k - (n - 1) / 2) * 0.62, 1.05 + rng() * 0.15, PI + slant + (rng() - 0.5) * 0.24, 0.13 + rng() * 0.07);
    wide = n * 0.31 + 0.25; deep = 0.8; middle = 1.1;
  } else if (dice < 0.75) { // cycle-rickshaws, backs to the kerb, ready to go
    const n = 2 + Math.floor(rng() * 2), slant = hand * (0.4 + rng() * 0.2);
    for (let k = 0; k < n; k++) stand('rickshaw', t + (k - (n - 1) / 2) * 1.55, 1.5 + rng() * 0.15, slant + (rng() - 0.5) * 0.16);
    wide = n * 0.78 + 0.2; deep = 1.15; middle = 1.6; high = 1.75;
  } else if (dice < 0.86) {
    stand('cart', t, 1.15, hand * PI / 2 + (rng() - 0.5) * 0.16);
    wide = 1.7; deep = 0.6; middle = 1.15; high = 0.9;
  } else {
    stand('lorry', t, 1.5, PI / 2 + (rng() - 0.5) * 0.05); // the way the traffic on its side goes
    wide = 2.45; deep = 0.95; middle = 1.5; high = 2.4;
  }
  if (Math.abs(t) + wide > 28.5) return null; // beyond are bus stops, road works and crossings
  // room for all of it first, and only then is any of it taken: its own circles overlap
  const r = Math.min(deep, 0.9), n = Math.ceil((wide - r * 0.7) / 0.65), spots = [];
  for (let k = 0; k < n; k++) spots.push(side.at(t + (wide - r * 0.7) * (n > 1 ? (k / (n - 1)) * 2 - 1 : 0), middle));
  if (!spots.every((p) => plan.free(p.x, p.z, r))) return null;
  for (const p of spots) plan.take(p.x, p.z, r);
  const c = side.at(t, middle);
  if (two) for (const it of list) { const p = side.at(it.t, it.o); plan.block(p.x, p.z, side.face + it.yaw, 0.37, 1, high); } // room to walk between them
  else plan.block(c.x, c.z, side.face, wide - 0.1, deep, high);
  // the matrices are only worked out once someone comes near: there are thousands of groups
  const make = () => list.map(({ kind, t: along, o, yaw, lean }, i) => {
    const p = side.at(along, o), turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side.face + yaw, -lean, 'YXZ'));
    return {
      kind, two: kind === 'scooter' || kind === 'bike', color: PAINT[kind][(tone + i * 5) % PAINT[kind].length],
      matrix: new THREE.Matrix4().makeRotationFromQuaternion(turn).setPosition(p.x, 0, p.z),
      flat: new THREE.Matrix4().makeRotationY(side.face + yaw).setPosition(p.x, 0, p.z).scale(FOOT[kind]),
    };
  });
  return { x: c.x, z: c.z, r: wide + 1, make, items: null, KIND: list[0].kind, N: list.length };
}
// how wide and long the shade under each is
const FOOT = Object.fromEntries(Object.entries({ scooter: [0.95, 2.2], bike: [0.9, 2.3], bicycle: [0.55, 1.9], rickshaw: [1.6, 2.7], cart: [1.8, 2.7], lorry: [2.3, 5.2] }).map(([k, [w, l]]) => [k, new THREE.Vector3(w, 1, l)]));
/** A soft oblong of shade: many of them lie over each other in a row, so none is dark by itself. */
function shade() {
  const alphaMap = canvasTexture(32, 64, (g) => {
    g.fillRect(0, 0, 32, 64);
    g.filter = 'blur(4px)'; g.fillStyle = '#c8c8c8';
    g.beginPath(); g.roundRect(8, 9, 16, 46, 7); g.fill();
  });
  return new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
}

export function rides(plan) {
  const T0=performance.now(); plan.sides; const T1=performance.now();
  const rng = plan.rng(4107), groups = [];
  for (const side of plan.sides) {
    const tries = side.kind === 'park' ? (side.market ? 4 : 1) : side.market ? 16 : side.old ? 4 : side.harbour || rng() < 0.6 ? 1 : 2;
    for (let k = 0; k < tries; k++) {
      // the long things first, while there is room; then every other one some two-wheelers
      const what = k ? (k % 2) * rng() * 0.75 : rng() < 0.3 ? 0.75 + rng() * 0.25 : 0;
      const g = park(plan, side, rng, (rng() - 0.5) * 54, what);
      if (g) groups.push(g);
    }
  }

  const T2=performance.now();
  const map = canvasTexture(...SHEET, drawSheet);
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.7, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => { // the owner's colour goes on what is painted, and not on tyres and seats
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float dye;')
      .replace('#include <color_vertex>', 'vColor = vec4( color * mix( vec3( 1.0 ), instanceColor, dye ), 1.0 );');
  };
  const pool = (geometry, most, skin = material) => {
    const m = new THREE.InstancedMesh(geometry, skin, most);
    if (skin === material) m.setColorAt(0, PAINT.cart[0]);
    m.count = 0;
    m.frustumCulled = false; // it is filled with what is in view
    plan.city.group.add(m);
    return m;
  };
  const T4=performance.now();
  const near = { scooter: pool(scooter(), 15), bike: pool(bike(), 12), bicycle: pool(bicycle(), 10), rickshaw: pool(rickshaw(), 8), cart: pool(cart(), 4), lorry: pool(lorry(), 4) };
  const far = pool(farRide(), 160), under = pool(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0, 0.03, 0), 220, shade()), all = [...Object.values(near), far, under];
  let spent = 0;
  const put = (m, matrix, color, limit = MOST) => {
    const size = m.geometry.attributes.position.count / 3;
    if (m.count === m.instanceMatrix.count || spent + size > limit) return false;
    spent += size;
    m.setMatrixAt(m.count, matrix);
    if (color) m.setColorAt(m.count, color);
    return ++m.count > 0;
  };
  const T3=performance.now(); console.warn('time',T1-T0,T2-T1,T4-T2,T3-T4);
  const last = new THREE.Vector3(1e9, 0, 0);
  let turn = -1, reach = 0;
  plan.moves((dt, focus) => {
    const to = within(FAR * LEAN.reach);
    if (last.distanceToSquared(focus) < 36 && turn === SIGHT.turn && to === reach) return;
    last.copy(focus); turn = SIGHT.turn; reach = to;
    for (const m of all) m.count = 0;
    spent = 0;
    const high = Math.max(0, focus.y - 8) ** 2, close = NEAR * LEAN.reach;
    // the nearest first, so that they are the ones to get the full shapes there are
    for (const [a, b] of [[0, close * 0.4], [close * 0.4, close], [close, to]]) for (const g of groups) {
      const d = Math.sqrt((g.x - focus.x) ** 2 + (g.z - focus.z) ** 2 + high);
      if (d < a || d >= b || !SIGHT.sees(g.x, 1, g.z, g.r)) continue;
      for (const it of g.items ??= g.make()) {
        const whole = (!it.two || b < to) && put(near[it.kind], it.matrix, it.color, it.two ? FULL : MOST);
        if (whole || (it.two && put(far, it.matrix, it.color))) put(under, it.flat);
      }
    }
    for (const m of all) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });
  const near2=(k)=>groups.filter((g)=>g.KIND===k).sort((a,b)=>Math.hypot(a.x-60,a.z+170)-Math.hypot(b.x-60,b.z+170)).slice(0,5).map((g)=>[g.x.toFixed(1),g.z.toFixed(1),g.N].join('/')); console.warn(groups.length, JSON.stringify(Object.fromEntries(Object.keys(PAINT).map((k)=>[k,near2(k)]))));
}
