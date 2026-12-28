import * as THREE from 'three';
import { mulberry32 } from '../../core/util.js';
import { canvasTexture } from '../facade.js';
import { LEAN, EASE, within } from '../lean.js';
import { SIGHT } from '../sight.js';
import { tinted, box, tube, rod, join, plain, placed } from './kit.js';

// What people keep on their flat roofs, the paint those roofs are proofed with, and paper kites over the town.
// There are far too many kinds for a draw each, so all the objects round the player come out of one pool and
// all that is painted flat (roofs, mats, lettering, the shade under things) out of another: a draw apiece.

const CELL = 104, THINGS = 400, PAINTED = 1500;
const NEAR = 84, SMALL = 170, FAR = 520, PAINT = 1000; // metres: full shapes, small things, big things, painted roofs
const HIGHEST = 62; // nobody dries chillies on an office tower
const BAMBOO = 0x9a7a44, WOOD = 0x6b4426, RUST = 0x7c4326, STEEL = 0x7d8184, CEMENT = 0x8f877a, CREAM = 0xc9c0ac, DARK = 0x26262a, TIN = 0x8b9196;

/** A cloth or a tin sheet through (x, height(x, z), z), seen from both sides; hex(i) colours its strips across. */
function sheet(w, d, nx, nz, height, hex) {
  return [false, true].map((under) => {
    const plane = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), c = new THREE.Color();
    if (under) for (let k = 0, a = plane.index.array; k < a.length; k += 3) [a[k], a[k + 1]] = [a[k + 1], a[k]];
    const g = tinted(plane, 0xffffff), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      p.setY(k, height(p.getX(k), p.getZ(k)));
      c.set(hex(Math.floor(k / 6) % nx)).multiplyScalar(under ? 0.6 : 1).toArray(g.attributes.color.array, k * 3);
    }
    g.computeVertexNormals();
    return g;
  });
}
const lump = (r, x, y, z, hex, flat = 0.8) => tinted(new THREE.IcosahedronGeometry(r, 0).scale(1, flat, 1).translate(x, y, z), hex);
/** A box tipped about its middle, for panels and boards that lean. */
const tipped = (w, h, d, x, y, z, hex, tip) => tinted(new THREE.BoxGeometry(w, h, d).rotateX(tip).translate(x, y, z), hex);

const span = (list, f) => list.flatMap(f), PAIR = [-1, 1];

/** A cloth on four bamboo poles, higher at the back. */
function shade(a, b) {
  const W = 3.7, D = 3.1, high = (x, z) => 2.3 - z * 0.13 - 0.22 * Math.cos(x / W * Math.PI) * Math.cos(z / D * Math.PI);
  const poles = span(PAIR, (s) => span(PAIR, (t) => [rod([s * 1.72, 0, t * 1.4], [s * 1.76, high(s * 1.8, t * 1.5) + 0.12, t * 1.46], 0.04, BAMBOO, 4)]));
  return {
    near: [...sheet(W, D, 6, 4, high, (i) => (i % 2 ? a : b)), ...poles, rod([-1.8, 2.52, -1.5], [1.8, 2.52, -1.5], 0.03, BAMBOO, 4), rod([-1.8, 2.12, 1.5], [1.8, 2.12, 1.5], 0.03, BAMBOO, 4)],
    far: [tipped(W, 0.1, D, 0, 2.2, 0, new THREE.Color(a).lerp(new THREE.Color(b), 0.2), 0.13), box(0.1, 2.2, 0.1, -1.7, 0, 1.4, BAMBOO), box(0.1, 2.2, 0.1, 1.7, 0, 1.4, BAMBOO)],
    size: [3.7, 3.1, 2.6], solid: [1.8, 1.5, 2.0, 2.35], big: true,
  };
}
/** A room built later, with a tin roof held down by stones. */
function tinRoom(wall, tin) {
  const roof = (x, z) => 2.42 + z * -0.1 + (Math.round((x + 1.95) / 0.24375) % 2 ? 0.035 : -0.035);
  return {
    near: [box(3.4, 2.2, 2.5, 0, 0, 0, wall), box(3.5, 0.18, 2.6, 0, 0, 0, CEMENT), ...sheet(3.9, 3.3, 16, 1, roof, (i) => (i % 7 === 4 ? RUST : tin)),
      box(0.95, 1.95, 0.08, -0.75, 0.05, 1.29, 0x35586a), box(0.12, 0.12, 0.05, -0.42, 1, 1.33, CREAM), box(1.05, 0.95, 0.06, 0.8, 1, 1.26, CREAM), box(0.85, 0.75, 0.06, 0.8, 1.1, 1.28, DARK),
      ...[0.52, 0.8, 1.08].map((x) => box(0.035, 0.75, 0.03, x, 1.1, 1.31, STEEL)), lump(0.17, -1.5, 2.6, -1.1, CEMENT), lump(0.15, 1.3, 2.62, -1.2, 0x7a6f62), lump(0.16, 0.2, 2.42, 1.1, CEMENT),
      tinted(new THREE.TorusGeometry(0.27, 0.09, 5, 9).rotateX(Math.PI / 2).translate(-0.5, 2.6, -0.4), DARK)],
    far: [box(3.4, 2.3, 2.5, 0, 0, 0, wall), tipped(3.9, 0.1, 3.3, 0, 2.42, 0, tin, 0.1), box(0.95, 1.95, 0.08, -0.75, 0.05, 1.26, 0x35586a)],
    size: [3.9, 3.2, 2.7], solid: [1.7, 1.25, 0, 2.5], big: true,
  };
}

function shapes() {
  const lean = 0.5, glass = (x, w, n) => [tipped(w, 0.07, 1.9, x, 0.78, 0.25, CREAM, lean), tipped(w - 0.14, 0.03, 1.76, x, 0.82, 0.27, 0x24395c, lean),
    ...Array.from({ length: n }, (_, i) => tipped(0.035, 0.02, 1.76, x - w / 2 + (i + 1) * w / (n + 1), 0.84, 0.275, 0x6f8299, lean))];
  const drum = (hex) => tinted(new THREE.CylinderGeometry(0.29, 0.29, 1.9, 10).rotateZ(Math.PI / 2).translate(0, 1.5, -0.72), hex);
  const legs = (w, back) => span(PAIR, (s) => [rod([s * w, 0, -0.72], [s * w, back, -0.72], 0.03, STEEL, 4), rod([s * w, 0, 1], [s * w, 0.38, 1], 0.03, STEEL, 4), rod([s * w, 0.05, -0.72], [s * w, 0.05, 1], 0.025, STEEL, 4)]);
  const dish = (x, z, turn, r, hex) => {
    const bowl = (under) => { const g = new THREE.CylinderGeometry(r, 0.05, r * 0.32, 11, 1, true); if (under) g.scale(-1, 1, 1); return g.toNonIndexed(); };
    const place = (g) => g.rotateX(0.95).rotateY(turn).translate(x, 1.02, z), inner = bowl(true), outer = bowl(false);
    inner.computeVertexNormals();
    return [tinted(place(outer), new THREE.Color(hex).multiplyScalar(0.7)), tinted(place(inner), hex), tinted(place(new THREE.BoxGeometry(0.03, r * 0.9, 0.03).translate(0, r * 0.45, 0)), DARK), rod([x, 0, z - 0.04], [x, 0.98, z - 0.04], 0.035, STEEL, 5)];
  };
  // the lattice of the mast, a band of red and one of cream by turns
  const half = (y) => 0.95 - y * 0.052, band = (k) => (k % 2 ? 0xcfc6b2 : 0xa8402c), at = (k) => [0, 3, 6, 9, 11.5, 14][k];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]], corner = (c, k) => [corners[c % 4][0] * half(at(k)), at(k), corners[c % 4][1] * half(at(k))];
  const lattice = span([0, 1, 2, 3, 4], (k) => span([0, 1, 2, 3], (c) => [rod(corner(c, k), corner(c, k + 1), 0.055, band(k), 3), rod(corner(c, k), corner(c + 1, k + 1), 0.03, band(k), 3), rod(corner(c, k + 1), corner(c + 1, k + 1), 0.03, band(k), 3)]));
  const aerials = span([0, 1, 2], (k) => { const a = k * 2.094; return [12.6, 10.4].map((y) => box(0.3, 1.7, 0.16, Math.sin(a) * 0.75, y, Math.cos(a) * 0.75, CREAM, a)); });
  const bush = (x, r, hex, bloom) => [lump(r, x, 0.42 + r * 0.6, 0, hex, 0.95), ...(bloom ? [[0.6, 0.5], [-0.5, 0.65], [0.05, -0.7]].map(([a, b]) => tinted(new THREE.OctahedronGeometry(0.085).translate(x + a * r, 0.5 + r * 1.15, b * r), bloom)) : [])];
  const pigeon = (x, z, turn, hex) => { // breast, head and a tail that points down behind
    const at = (g) => g.rotateY(turn).translate(x, 2.03, z);
    return [tinted(at(new THREE.IcosahedronGeometry(0.12, 0).scale(0.72, 0.8, 1.2)), hex), tinted(at(new THREE.IcosahedronGeometry(0.055, 0).translate(0, 0.1, 0.12)), hex), tinted(at(new THREE.BoxGeometry(0.09, 0.025, 0.2).rotateX(-0.25).translate(0, -0.02, -0.19)), DARK)];
  };
  const weave = [0xb89a5e, 0xb89a5e, 0x9c3a30, 0xb89a5e, 0x2f5f74, 0xb89a5e, 0xb89a5e];
  return {
    blue: shade(0x2c6394, 0x2a5a88), red: shade(0xa33c2e, CREAM), gold: shade(0xc08a26, 0x3f7a4c), green: shade(0x3f7350, 0x47805a),
    brickRoom: tinRoom(0x8a4e3a, 0x7f8b92), tealRoom: tinRoom(0x5f9088, 0x84483a), blueRoom: tinRoom(0xb79a63, 0x4f7f9c),
    heater: { near: [...glass(0, 2, 7), drum(CREAM), ...PAIR.map((s) => tinted(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 10).rotateZ(Math.PI / 2).translate(s * 0.95, 1.5, -0.72), 0x2c5f94)), ...legs(0.9, 1.3)],
      far: [tipped(2, 0.1, 1.9, 0, 0.78, 0.25, 0x24395c, lean), box(1.9, 0.5, 0.5, 0, 1.25, -0.72, CREAM)], size: [2.2, 2.3, 1.8], solid: [1, 1, 0, 1.6], big: true },
    panels: { near: [...glass(-1.62, 1.56, 2), ...glass(0, 1.56, 2), ...glass(1.62, 1.56, 2), ...legs(2.3, 1.3)], far: [tipped(4.8, 0.09, 1.9, 0, 0.78, 0.25, 0x2a4166, lean), box(4.8, 0.06, 0.08, 0, 1.26, -0.62, CREAM)], size: [5, 2.1, 1.4], solid: [2.4, 0.9, 0, 1.2], big: true },
    column: { near: [box(0.36, 0.95, 0.36, 0, 0, 0, CEMENT), ...corners.map(([a, b], i) => rod([a * 0.12, 0.9, b * 0.12], [a * (0.12 + 0.03 * i), 2.2 + 0.13 * i, b * 0.15], 0.018, RUST, 3)), box(0.28, 0.03, 0.28, 0, 1.25, 0, RUST), box(0.29, 0.03, 0.29, 0.02, 1.6, 0, RUST)],
      far: [box(0.36, 0.95, 0.36, 0, 0, 0, CEMENT), rod([-0.12, 0.9, 0], [-0.16, 2.3, 0], 0.04, RUST, 3), rod([0.12, 0.9, 0], [0.2, 2.5, 0], 0.04, RUST, 3)], size: [0.5, 0.5, 2.4], solid: [0.2, 0.2, 0, 1.4], big: true },
    bricks: { near: [box(1.3, 0.66, 0.75, -0.6, 0, -0.2, 0x86463a, 0, 0x6f3a2e), box(0.9, 0.2, 0.7, -0.75, 0.66, -0.2, 0x91503d), ...[[0.25, 0.4, 0.5], [0.05, 0.62, 1.2], [-0.35, 0.5, 0.2]].map(([x, z, a]) => box(0.23, 0.1, 0.12, x, 0, z, 0x91503d, a)),
      tinted(new THREE.ConeGeometry(0.75, 0.5, 9).translate(0.95, 0.25, -0.1), 0xa98d5c, 0x9a7f52), box(0.62, 0.17, 0.4, 0.8, 0, 0.85, 0x9aa09a, 0.3), box(0.6, 0.17, 0.4, 0.83, 0.17, 0.85, 0x8d948f, 0.1)],
      far: [box(1.3, 0.8, 0.75, -0.6, 0, -0.2, 0x86463a), tinted(new THREE.ConeGeometry(0.75, 0.5, 5).translate(0.95, 0.25, -0.1), 0xa98d5c)], size: [2.8, 1.8, 0.9], solid: [1.2, 0.55, 0, 0.75] },
    cot: { near: [...weave.map((c, i) => box(0.25, 0.04, 0.8, -0.78 + i * 0.26, 0.43, 0, c)), ...PAIR.map((s) => box(1.95, 0.08, 0.07, 0, 0.41, s * 0.43, WOOD)), ...PAIR.map((s) => box(0.07, 0.08, 0.85, s * 0.95, 0.41, 0, WOOD)),
      ...corners.map(([a, b]) => tube(0.035, 0.05, 0.55, a * 0.95, 0, b * 0.43, 0x7c3d22, 6)), box(0.3, 0.13, 0.6, -0.74, 0.47, 0, 0xb0486a), box(0.42, 0.12, 0.62, 0.62, 0.47, 0, 0x34707a), box(0.4, 0.05, 0.6, 0.62, 0.59, 0, 0xc08a2a)],
      far: [box(1.95, 0.12, 0.9, 0, 0.38, 0, 0xa98c55), box(0.4, 0.16, 0.6, 0.62, 0.5, 0, 0x34707a)], size: [2.1, 1.1, 0.7], solid: [0.95, 0.45, 0, 0.5] },
    dishes: { near: [...dish(-0.85, 0.1, 0.5, 0.48, 0xb2ac9e), ...dish(0.1, -0.1, 0.35, 0.42, 0x855243), ...dish(0.95, 0.12, 0.6, 0.46, 0x9ba4a8), rod([-1.1, 0.06, 0], [1.2, 0.06, 0], 0.04, STEEL, 4)],
      far: [[-0.85, 0xb2ac9e], [0.1, 0x855243], [0.95, 0x9ba4a8]].map(([x, c]) => tipped(0.8, 0.06, 0.8, x, 1.05, 0.1, c, 0.95)), size: [2.8, 1.2, 1.5], solid: [1.2, 0.3, 0, 1.4] },
    mast: { near: [...lattice, ...aerials, tinted(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 10).rotateX(Math.PI / 2).translate(0.2, 8.6, 0.7), CREAM), rod([0, 14, 0], [0, 15.6, 0], 0.04, STEEL, 4), box(1, 1.5, 0.7, 1.7, 0, 0.2, 0x9aa09a), box(2.3, 0.18, 2.3, 0, 0, 0, CEMENT)],
      far: [...[0, 1, 2, 3, 4].map((k) => tinted(new THREE.CylinderGeometry(half(at(k + 1)) * 0.75, half(at(k)) * 0.75, at(k + 1) - at(k), 4, 1, true).translate(0, (at(k) + at(k + 1)) / 2, 0), band(k))), ...aerials.slice(0, 4), box(1, 1.5, 0.7, 1.7, 0, 0.2, 0x9aa09a)], size: [4.4, 2.4, 3], solid: [1, 1, 0, 14], big: true },
    coop: { near: [box(2, 1.15, 0.85, 0, 0.55, 0, 0x4f7f86), box(1.86, 1, 0.05, 0, 0.62, 0.42, DARK), ...[-0.93, -0.47, 0, 0.47, 0.93].map((x) => box(0.05, 1.05, 0.06, x, 0.6, 0.45, 0x8a6a3a)), box(1.9, 0.05, 0.1, 0, 1.1, 0.45, 0x8a6a3a), ...corners.map(([a, b]) => box(0.08, 0.6, 0.08, a * 0.92, 0, b * 0.36, WOOD)),
      tipped(2.3, 0.06, 1.25, 0, 1.82, 0.05, 0x84483a, 0.12), box(1.5, 0.04, 0.3, 0, 0.55, 0.6, 0x8a6a3a), ...pigeon(-0.7, 0, 0.4, 0xb9b4a8), ...pigeon(-0.3, 0.15, 2.4, 0x5f6670), ...pigeon(0.45, -0.1, 1.2, 0xb9b4a8), ...pigeon(0.8, 0.1, 5, 0x6d5648)],
      far: [box(2, 1.7, 0.85, 0, 0.1, 0, 0x4f7f86), tipped(2.3, 0.08, 1.25, 0, 1.82, 0.05, 0x84483a, 0.12)], size: [2.4, 1.5, 2.2], solid: [1, 0.45, 0, 1.9] },
    plants: { near: [box(1.5, 0.4, 0.5, -0.85, 0, 0, 0x8a4e3a), box(1.5, 0.4, 0.5, 0.85, 0, 0, 0x8a4e3a), ...bush(-1.3, 0.34, 0x3f6a2e, 0xc97a18), ...bush(-0.75, 0.28, 0x557a34, 0xb03a5c), ...bush(-0.35, 0.3, 0x36602f, 0), ...bush(0.4, 0.3, 0x4c7431, 0xb03a5c), ...bush(0.9, 0.38, 0x3a6630, 0xc97a18), ...bush(1.35, 0.26, 0x5d8138, 0)],
      far: [box(3.2, 0.4, 0.5, 0, 0, 0, 0x8a4e3a), lump(0.5, -0.8, 0.55, 0, 0x466f30, 0.7), lump(0.5, 0.8, 0.55, 0, 0x3a6630, 0.7)], size: [3.4, 0.9, 1], solid: [1.6, 0.3, 0, 0.7] },
    wicket: { near: [0, 1, 2, 3, 4].map((k) => box(0.24, 0.12, 0.12, (k % 2) * 0.03, k * 0.12, 0, 0x91503d, k * 0.2)).concat(tipped(0.11, 0.6, 0.05, 0.5, 0.32, 0.05, 0xb08d55, -0.3), tipped(0.04, 0.3, 0.04, 0.5, 0.73, -0.08, 0x2f4f7a, -0.3), lump(0.05, 0.9, 0.05, 0.6, 0xa8301f, 1)),
      far: [box(0.24, 0.6, 0.14, 0, 0, 0, 0x91503d)], size: [1.4, 0.8, 0.8] },
    // it leans on its struts, and shows bare planks behind
    board: { near: [box(5.7, 3.6, 0.1, 0, 1, 0, 0x756a5c), ...[-2, 0, 2].map((x) => box(0.1, 3.6, 0.07, x, 1, -0.08, STEEL)), ...[1.5, 4].map((y) => box(5.7, 0.1, 0.07, 0, y, -0.12, STEEL)), ...[-2.4, 0, 2.4].flatMap((x) => [rod([x, 0, 0], [x, 1.1, 0], 0.06, STEEL, 4), rod([x, 0, -1.5], [x, 3.4, -0.1], 0.045, STEEL, 4)])],
      far: [box(5.7, 3.6, 0.1, 0, 1, 0, 0x756a5c), box(5.7, 0.1, 0.07, 0, 1.5, -0.12, STEEL), box(5.7, 0.1, 0.07, 0, 4, -0.12, STEEL), ...PAIR.map((s) => rod([s * 2.4, 0, -1.5], [s * 2.4, 3.4, -0.1], 0.06, STEEL, 3))], size: [5.8, 1.8, 4.7], solid: [2.85, 0.1, 0, 4.6], big: true },
  };
}

// The sheet of all that is painted: [x, y, w, h] in its 1024 pixels
const AT = { coat: [0, 0, 512, 512], worn: [512, 0, 512, 512], coatTurned: [512, 0, -512, 512], wornTurned: [1024, 0, -512, 512], chilli: [0, 832, 192, 192], papad: [192, 832, 192, 192], grain: [384, 832, 192, 192], pitch: [576, 832, 160, 192], stumps: [736, 832, 96, 192], under: [832, 832, 192, 192] };
const BOARDS = [
  ['चंदन अगरबत्ती', 'CHANDAN AGARBATTI', 'घर-घर में महक', '#7a1f2b', '#e3b84a'], ['पर्वत सीमेंट', 'PARVAT CEMENT', 'मज़बूती की पहचान', '#24507a', '#d8d0bc'],
  ['चटपटी मसाले', 'CHATPATI MASALE', 'स्वाद में दम', '#b0431f', '#f0d48a'], ['झरना साबुन', 'JHARNA SOAP', 'ताज़गी हर दिन', '#1f7470', '#dcd3b8'],
  ['सुबह चाय', 'SUBAH CHAI', 'दिन की मीठी शुरुआत', '#c48a1e', '#4c1710'], ['तूफ़ान पंखे', 'TOOFAN FANS', 'गर्मी की छुट्टी', '#cdc3a8', '#23407a'],
  ['रंगोली पेंट्स', 'RANGOLI PAINTS', 'हर दीवार खिल उठे', '#8a2f63', '#e6c25a'], ['सितारा साड़ी', 'SITARA SAREES', 'नया कलेक्शन', '#2f6b43', '#e4cf9a'],
];
BOARDS.forEach((_, i) => { AT[`board${i}`] = [(i % 4) * 256, 512 + Math.floor(i / 4) * 160, 256, 160]; });

function paintSheet(g) {
  const rng = mulberry32(77), r = (a, b) => a + rng() * (b - a), any = (list) => list[Math.floor(rng() * list.length)];
  const cell = (name, draw) => { const [x, y, w, h] = AT[name]; g.save(); g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
  /** An uneven round patch. */
  const blot = (x, y, s) => { g.beginPath(); for (let k = 0; k < 22; k++) { const a = k / 22 * 6.283, q = s * r(0.72, 1.08); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  // two coats of roof paint, tinted where they are used: rolled on in strips, worn through where feet and water go
  for (const [name, holes, strips] of [['coat', 14, 9], ['worn', 30, 6]]) cell(name, (w, h) => {
    for (let k = 0; k < strips; k++) { // each strip ends where the roller did
      const v = r(205, 250), a = h / strips; g.fillStyle = `rgb(${v},${v},${v * 0.98})`;
      g.fillRect(r(4, 16), k * a + (k ? -1 : 6), w - r(20, 34), a + (k === strips - 1 ? -8 : 2));
      g.fillStyle = 'rgba(70,60,50,0.16)'; g.fillRect(6, k * a, w - 14, 2.5);
    }
    for (let k = 0; k < 26; k++) { g.fillStyle = rng() < 0.6 ? 'rgba(90,78,62,0.07)' : 'rgba(255,255,250,0.09)'; blot(r(0, w), r(0, h), r(14, 60)); }
    // it goes first along the walls and in a few places where water stands: flakes close together, not single holes
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < holes; k++) {
      const rim = k % 3, x = rim === 1 ? any([4, w - 4]) : r(30, w - 30), y = rim === 2 ? any([4, h - 4]) : r(30, h - 30), wide = rim ? r(30, 80) : r(14, 40);
const lie = () => { g.save(); g.translate(x, y); g.scale(rim === 1 ? 0.3 : 1, rim === 2 ? 0.3 : r(0.45, 0.8)); };
      for (const [size, bare] of [[1, 0.25], [0.72, 0.4], [0.4, 0.5]]) { lie(); g.fillStyle = `rgba(0,0,0,${bare})`; blot(r(-6, 6), r(-6, 6), wide * size); g.restore(); }
      for (let n = 0; n < 7; n++) { g.fillStyle = 'rgba(0,0,0,0.55)'; blot(x + r(-1, 1) * wide * 1.3, y + r(-1, 1) * wide * 1.1, r(1.5, 4)); }
    }
  });
  const FACE = '"Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';
  BOARDS.forEach(([hindi, english, line, back, ink], i) => cell(`board${i}`, (w, h) => {
    g.fillStyle = back; g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.2; g.fillStyle = ink; g.beginPath();
    if (i % 2) { g.moveTo(w, 0); g.lineTo(w * 0.58, h); g.lineTo(w, h); } else g.arc(w * 0.92, h * 0.12, h * 0.55, 0, 7);
    g.fill(); g.globalAlpha = 1;
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold 46px ${FACE}`; g.fillText(hindi, w / 2, 48, w - 24);
    g.font = 'bold 26px "Arial Narrow", Arial, sans-serif'; g.fillText(english, w / 2, 93, w - 28);
    g.fillRect(16, 114, w - 32, 2);
    g.font = `bold 22px ${FACE}`; g.fillText(line, w / 2, 134, w - 28);
    g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
  }));
  const cloth = (w, h, hex, hem) => { g.fillStyle = hex; g.fillRect(5, 6, w - 11, h - 11); g.strokeStyle = hem; g.lineWidth = 6; g.strokeRect(12, 13, w - 25, h - 25); };
  cell('chilli', (w, h) => { cloth(w, h, '#a8996f', '#5d7a4a'); for (let k = 0; k < 520; k++) { g.strokeStyle = ['#8e1c14', '#a92a18', '#74140f', '#b5401f'][k % 4]; g.lineWidth = 4.6; const x = r(26, w - 26), y = r(26, h - 26), a = r(0, 6.3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke(); } });
  cell('papad', (w, h) => { cloth(w, h, '#a8483c', '#c9a24a'); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { if (rng() < 0.08) continue; g.fillStyle = '#c9b178'; g.beginPath(); g.arc(34 + i * 24.8 + r(-2, 2), 34 + j * 24.8 + r(-2, 2), 10.5, 0, 7); g.fill(); g.fillStyle = 'rgba(110,80,40,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(34 + i * 24.8 + r(-7, 6), 34 + j * 24.8 + r(-7, 6), 2, 2); } });
  cell('grain', (w, h) => { cloth(w, h, '#3f6d86', '#c2b693'); g.fillStyle = '#b8862c'; blot(w / 2, h / 2, 66); g.fillStyle = '#c99a3e'; blot(w / 2 - 6, h / 2 - 6, 46); g.strokeStyle = 'rgba(110,72,20,0.5)'; g.lineWidth = 2; for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(44, 48 + k * 12); g.lineTo(w - 44, 52 + k * 12); g.stroke(); } });
  const chalk = (x, y, a, b) => { g.strokeStyle = 'rgba(214,206,186,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + r(-1, 1), y); g.lineTo(a + r(-1, 1), b); g.stroke(); };
  cell('pitch', (w, h) => { chalk(20, 10, 20, h - 10); chalk(w - 20, 12, w - 20, h - 10); for (const y of [16, 40, h - 40, h - 16]) chalk(8, y, w - 8, y); });
  cell('stumps', (w, h) => { for (const x of [26, 48, 70]) { chalk(x - 3, 40, x - 3, h - 6); chalk(x + 3, 40, x + 3, h - 6); } chalk(20, 36, 46, 34); chalk(50, 34, 76, 36); });
  cell('under', (w, h) => { g.fillStyle = 'rgba(24,18,14,0.068)'; for (let k = 0; k < 14; k++) { const a = 6 + k * 3.2; g.beginPath(); g.roundRect(a, a, w - 2 * a, h - 2 * a, 46 - k * 2); g.fill(); } });
}

const COATS = [0xb8b09c, 0xb8b09c, 0x93553f, 0x84503f, 0x6f9580, 0x6b8fa3].map((c) => new THREE.Color(c)), WHITE = new THREE.Color(1, 1, 1), SOOT = new THREE.Color(0x6b2f24);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const lying = (x, y, z, yaw, w, d) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(-Math.PI / 2, yaw, 0, 'YXZ')), _s.set(w, d, 1));

/** Whatever solid stands on a roof. */
function boxesOver(city, { x, y, z, w, d, box: own }) {
  const out = new Set(), x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  for (const a of [x0, x, x1]) for (const c of [z0, z, z1]) for (const b of city.boxesNear(a, c)) {
    if (b !== own && !b.lens && b.maxY > y + 0.05 && b.minY < y + 5 && b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1) out.add(b);
  }
  return out;
}

/** Furnishes one roof: { x, y, z, w, d }, y being where feet stand. */
function furnish(city, kinds, roof, posts) {
  const { x, y, z, w, d } = roof, rng = mulberry32(Math.imul(Math.round(x * 3), 73856093) ^ Math.imul(Math.round(z * 3), 19349663) ^ Math.round(y * 7));
  const between = (a, b) => a + rng() * (b - a), any = (list) => list[Math.floor(rng() * list.length)];
  const things = roof.things = [], flats = roof.flats = [];
  const stood = [], low = []; // what the builders left up here: [x0, x1, z0, z1], and the stretches laid a step higher
  let used = 0;
  for (const b of boxesOver(city, roof)) {
    if (b.maxY > y + 0.2) { stood.push([b.minX, b.maxX, b.minZ, b.maxZ, b]); used += (Math.min(b.maxX, x + w / 2) - Math.max(b.minX, x - w / 2)) * (Math.min(b.maxZ, z + d / 2) - Math.max(b.minZ, z - d / 2)); } else low.push(b);
  }
  const taken = [], hits = (list, a, b, hw, hd) => list.some((t) => a + hw > t[0] && a - hw < t[1] && b + hd > t[2] && b - hd < t[3]);
  /** The height of the floor under a rectangle, or null if it is not free and level. */
  const floor = (a, b, hw, hd) => {
    if (Math.abs(a - x) + hw > w / 2 - 0.35 || Math.abs(b - z) + hd > d / 2 - 0.35 || hits(stood, a, b, hw + 0.15, hd + 0.15) || hits(taken, a, b, hw, hd)) return null;
    for (const s of low) {
      if (a + hw <= s.minX || a - hw >= s.maxX || b + hd <= s.minZ || b - hd >= s.maxZ) continue;
      return a - hw >= s.minX && a + hw <= s.maxX && b - hd >= s.minZ && b + hd <= s.maxZ ? s.maxY : null;
    }
    return y;
  };
  // a square is left open to land on, as near the middle as it goes; only mats and chalk lie there
  let clear = null, best = Infinity;
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const a = x + i / 5 * (w / 2 - 3), b = z + j / 5 * (d / 2 - 3), far = Math.hypot(a - x, b - z);
    if (far < best && !hits(stood, a, b, 2.5, 2.5)) { best = far; clear = [a - 2.5, a + 2.5, b - 2.5, b + 2.5]; }
  }
  if (!clear) return;
  const flat = (cell, a, h, b, yaw, fw, fd, tint = WHITE) => flats.push({ cell, x: a, z: b, m: lying(a, h, b, yaw, fw, fd), tint });
  const put = (name, a, h, b, yaw, k = 1) => {
    const kind = kinds[name], [sw, sd] = kind.size, tone = between(0.86, 1.08);
    things.push({ kind, x: a, y: h, z: b, m: placed(a, h, b, yaw, k), tint: new THREE.Color(tone, tone * between(0.97, 1.02), tone * between(0.94, 1.02)) });
    if (name !== 'column' && name !== 'board') flat('under', a - 0.3, h + 0.03, b - 0.18, yaw, sw * k * 1.3, sd * k * 1.3); // the sun is over the other side
    if (kind.solid) { const [hw, hl, y0, y1] = kind.solid; posts.push(city.solids.block(a, b, yaw, hw * k, hl * k, h + y1 * k, h + y0 * k)); }
  };
  /** Finds room for a w x d thing, mostly along the rim with its back to it, and calls make(x, y, z, yaw, nx, nz). */
  const place = (long, deep, make, { rim = 0.8, sides = [[1, 0], [0, 1], [-1, 0], [0, -1]], open = false, square = false } = {}) => {
    for (let t = 0; t < 9; t++) {
      const [nx, nz] = any(sides), turned = nx && !square, hw = (turned ? deep : long) / 2, hd = (turned ? long : deep) / 2;
      const along = (rng() * 2 - 1), out = rng() < rim ? 1 : rng(), rx = w / 2 - hw - 0.5, rz = d / 2 - hd - 0.5;
      const a = x + rx * (nx ? nx * out : along), b = z + rz * (nz ? nz * out : along);
      if (rx < 0 || rz < 0 || (!open && hits([clear], a, b, hw, hd))) continue;
      const h = floor(a, b, hw, hd);
      if (h === null) continue;
      taken.push([a - hw - 0.25, a + hw + 0.25, b - hd - 0.25, b + hd + 0.25]);
      make(a, h, b, square ? 0 : Math.atan2(-nx, -nz), nx, nz);
      return true;
    }
    return false;
  };
  const one = (name, opt) => place(...kinds[name].size.slice(0, 2), (a, h, b, yaw) => put(name, a, h, b, yaw + between(-0.05, 0.05), between(0.95, 1.05)), opt);
  const mats = (n) => { for (const cell of [['chilli', 'papad'], ['grain', 'chilli'], ['papad', 'grain']][Math.floor(rng() * 3)].slice(0, n)) place(2.3, 2.3, (a, h, b, yaw) => flat(cell, a, h + 0.04, b, yaw + between(-0.08, 0.08), 2.2, 2.2), { open: true, rim: 0.35 }); };
  const scenes = {
    shade() {
      const cloth = any(['blue', 'blue', 'red', 'gold', 'green']), done = place(3.8, 3.2, (a, h, b, yaw) => { put(cloth, a, h, b, yaw + between(-0.04, 0.04)); if (rng() < 0.75) put('cot', a - Math.sin(yaw) * 0.3, h, b - Math.cos(yaw) * 0.3, yaw); });
      if (done && rng() < 0.5) mats(1);
      return done;
    },
    room: () => one(any(['brickRoom', 'tealRoom', 'blueRoom']), { rim: 1 }),
    building() { // the next floor, begun and left: columns down two sides, and what is left of the bricks
      const nx = Math.max(2, Math.round(w / 4.6)), nz = Math.max(2, Math.round(d / 4.6)), sx = any(PAIR), sz = any(PAIR);
      const stub = (a, b) => { const h = floor(a, b, 0.25, 0.25); if (h === null) return; put('column', a, h, b, any([0, 1.571]), between(0.9, 1.15)); taken.push([a - 0.3, a + 0.3, b - 0.3, b + 0.3]); };
      for (let i = 0; i <= nx; i++) stub(x + (i / nx - 0.5) * (w - 1.5), z + sz * (d / 2 - 0.75));
      for (let j = 1; j <= nz; j++) stub(x + sx * (w / 2 - 0.75), z + sz * (0.5 - j / nz) * (d - 1.5));
      one('bricks');
      return true;
    },
    heaters() { const n = w * d > 330 ? 3 : 1 + Math.floor(rng() * 2); return place(2.3 * n, 2.4, (a, h, b) => { for (let i = 0; i < n; i++) put('heater', a + (i - (n - 1) / 2) * 2.3, h, b, 0); }, { square: true, rim: 0.6 }); }, // all to the south
    panels() { const n = Math.min(3, Math.floor(w / 9)), m = d > 24 ? 3 : 2; return place(5.1 * n, 2.6 * m, (a, h, b) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) put('panels', a + (i - (n - 1) / 2) * 5.1, h, b + (j - (m - 1) / 2) * 2.6, 0); }, { square: true, rim: 0.5 }); },
    coop() { const done = one('coop', { rim: 1 }); if (done) one('plants', { rim: 1 }); return done; },
    plants() { const n = one('plants', { rim: 1 }); one('plants', { rim: 1 }); return n; },
    dishes: () => place(2.8, 1.2, (a, h, b) => put('dishes', a, h, b, 0), { square: true, rim: 1 }),
    mats: () => (mats(2), true),
    cot: () => one('cot', { rim: 0.6 }),
    cricket() { // three stumps drawn with a bit of brick on the wall of the stair head, a pitch before it and bricks at the bowler's end
      for (const [x0, x1, z0, z1, b] of stood) for (const s of PAIR) {
        const mid = (x0 + x1) / 2, face = s > 0 ? z1 : z0;
        if (b.slope || b.over || b.minY > y || b.maxY < y + 1.8 || x1 - x0 < 2 || x1 - x0 > 6 || floor(mid, face + s * 3.4, 0.9, 3.1) !== y) continue;
        flats.push({ cell: 'stumps', x: mid, z: face, m: placed(mid, y + 0.52, face + s * 0.05, s > 0 ? 0 : Math.PI, 0.62, 1.05, 1), tint: SOOT });
        flat('pitch', mid, y + 0.035, face + s * 3.4, 0, 1.7, 6);
        put('wicket', mid, y, face + s * 6.2, s > 0 ? 0 : Math.PI);
        taken.push([mid - 1, mid + 1, face + s * 3.4 - 3.2, face + s * 3.4 + 3.2]);
        return true;
      }
      return false;
    },
    mast: () => one('mast', { rim: 0.7 }),
    board() { // looks out over the parapet at the street
      const fx = x - (Math.floor(x / CELL) + 0.5) * CELL, fz = z - (Math.floor(z / CELL) + 0.5) * CELL, side = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz) || 1];
      return place(5.8, 1.8, (a, h, b, yaw, nx, nz) => {
        const px = a + nx * 0.75, pz = b + nz * 0.75, turn = yaw + Math.PI;
        put('board', px, h, pz, turn);
        flats.push({ cell: `board${Math.floor(rng() * BOARDS.length)}`, x: px, z: pz, m: placed(px + nx * 0.07, h + 2.8, pz + nz * 0.07, turn, 5.6, 3.5, 1), tint: WHITE, big: true });
      }, { sides: [side], rim: 1 });
    },
  };
  const area = w * d, full = used / area, homely = y < 34, market = Math.hypot(x, z + 200) < 400;
  if (w > 9 && d > 7 && y < 48 && rng() < (market ? 0.26 : 0.14)) scenes.board();
  if (y > 19 && area > 180 && rng() < 0.22) scenes.mast();
  const menu = homely ? ['shade', 'shade', 'shade', 'heaters', 'heaters', 'plants', 'mats', 'mats', 'coop', 'cricket', 'cricket', 'dishes', 'building', 'cot'] : ['heaters', 'panels', 'dishes', 'room', 'shade'];
  if (area > 240) menu.push('room', 'room', 'panels', 'heaters', 'shade');
  let n = Math.round((area > 330 ? 4 + area / 260 : area > 160 ? 2.6 : 1.4) * (1 - full * 1.4) + between(-0.6, 0.6));
  for (let k = 0; n > 0 && k < 12 && menu.length; k++) if (scenes[menu.splice(Math.floor(rng() * menu.length), 1)[0]]()) n--;
}

/** The flat roofs among some boxes: those of whole buildings, and those of the upper floors and wings that stand on them. */
function roofsOf(city, boxes) {
  const out = [];
  for (const b of boxes) {
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ, x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2, y = b.maxY;
    if (b.slope || b.shape || y < 7 || y > HIGHEST || w < 6.5 || d < 6.5 || y - b.minY < 3) continue;
    if (!b.opaque && !city.boxesNear(x, z).some((o) => o.opaque && o.maxY >= b.minY && o.minX - 0.5 < b.minX && o.maxX + 0.5 > b.maxX && o.minZ - 0.5 < b.minZ && o.maxZ + 0.5 > b.maxZ)) continue;
    const rng = mulberry32(Math.imul(Math.round(x), 83492791) ^ Math.imul(Math.round(z), 73856093) ^ Math.round(y)), roll = rng();
    const coat = roll < 0.72 && { cell: ['coat', 'worn', 'coatTurned', 'wornTurned'][Math.floor(rng() * 4)], x, z, m: lying(x, y + 0.02, z, Math.floor(rng() * 2) * Math.PI, w - 1.3, d - 1.3), tint: COATS[Math.floor(rng() * COATS.length)] };
    out.push({ x, y, z, w, d, r: Math.hypot(w, d) / 2, coat, box: b });
  }
  return out;
}

/** Small diamond kites on their threads, blown about over the roofs round the camera; moved on the GPU, as the birds are. */
function kites(group) {
  const COUNT = 64, REACH = 160, v = [], kind = []; // kind 0: paper, x across and y up; 1: tail, 2: thread, both (side, how far down)
  const tri = (k, ...p) => { v.push(...p.flat()); kind.push(k, k, k); };
  tri(0, [0, 1.05, 0], [-0.9, 0.1, 0], [0, -0.92, 0]); tri(0, [0, 1.05, 1], [0, -0.92, 1], [0.9, 0.1, 1]);
  for (const [k, n] of [[1, 9], [2, 6]]) for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; tri(k, [-1, a, 0], [-1, b, 0], [1, a, 0]); tri(k, [1, a, 0], [-1, b, 0], [1, b, 0]); }
  const geo = new THREE.InstancedBufferGeometry(), rng = mulberry32(14);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  geo.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: COUNT }, () => [rng() * REACH * 2, 27 + rng() ** 1.3 * 42, rng() * REACH * 2, rng()]).flat()), 4));
  geo.instanceCount = COUNT;
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]), side: THREE.DoubleSide, fog: true, transparent: true,
    vertexShader: /* glsl */`
      attribute float kind; attribute vec4 seat;
      uniform float uTime; varying vec4 vInk;
      #include <fog_pars_vertex>
      vec3 hue(float k){ return k < 0.2 ? vec3(0.76, 0.2, 0.14) : k < 0.4 ? vec3(0.85, 0.6, 0.16) : k < 0.6 ? vec3(0.17, 0.42, 0.5) : k < 0.8 ? vec3(0.68, 0.22, 0.42) : vec3(0.32, 0.5, 0.22); }
      void main(){
        float n = seat.w, t = uTime * (0.5 + 0.25 * n) + n * 40.0;
        vec3 at = seat.xyz;
        at.xz = cameraPosition.xz + mod(at.xz - cameraPosition.xz + ${REACH}.0, ${REACH * 2}.0) - ${REACH}.0;
        float away = length(at.xz - cameraPosition.xz);
        at += vec3(sin(t) * 2.4, sin(t * 1.7 + n) * 1.3, cos(t * 0.8) * 2.0); // it darts and swings
        float roll = 0.45 * sin(t * 2.3) + 0.15 * sin(t * 5.1);
        vec3 across = vec3(cos(roll) * 0.75, sin(roll), cos(roll) * 0.66), up = vec3(-sin(roll) * 0.75 - 0.25, cos(roll), -sin(roll) * 0.66 + 0.35);
        vec3 p = at, side = normalize(cross(at - cameraPosition, vec3(0.0, 1.0, 0.0)) + 1e-4);
        float size = smoothstep(5.0, 24.0, length(at - cameraPosition)) * (1.0 - smoothstep(${REACH * 0.88}, ${REACH}.0, away)), down = position.y;
        vInk = vec4(position.z > 0.5 ? hue(n) : hue(fract(n * 7.0)), 1.0);
        if (kind < 0.5) p += (across * position.x + up * position.y) * size;
        else if (kind < 1.5) p += (-up * (0.9 + 2.4 * down) + side * (0.09 * position.x * (1.0 - 0.6 * down) + 0.3 * down * sin(uTime * 5.0 - down * 7.0 + n * 9.0))) * size;
        else { // the thread sags away down the wind to whoever holds it
          p += vec3(-14.0 * down, -at.y * 0.72 * pow(down, 0.8), 9.0 * down) + side * position.x * max(0.008, away * 0.00045);
          vInk = vec4(0.82, 0.76, 0.66, 0.45 * (1.0 - down) * size * smoothstep(12.0, 45.0, away));
        }
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec4 vInk;
      #include <fog_pars_fragment>
      void main(){
        gl_FragColor = vInk; // a screen colour, as the haze is
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  group.add(mesh);
  return mesh;
}

export function rooftops(plan) {
  const { city } = plan, group = city.group;

  const kinds = shapes(), made = Object.values(kinds).flatMap((k) => [k.near, k.far] = [join(k.near), join(k.far)]);
  const pool = new THREE.BatchedMesh(THINGS, made.reduce((n, g) => n + g.attributes.position.count, 0), 0, plain());
  for (const k of Object.values(kinds)) for (const form of ['near', 'far']) k[form] = pool.addGeometry(k[form]);
  for (let i = 0; i < THINGS; i++) { pool.addInstance(kinds.cot.far); pool.setVisibleAt(i, false); pool.setColorAt(i, WHITE); }
  pool.frustumCulled = pool.perObjectFrustumCulled = pool.sortObjects = false; // it is filled with what is in view
  pool.receiveShadow = true;

  const map = canvasTexture(1024, 1024, paintSheet);
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.92, transparent: true, alphaTest: 0.03, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = cell.xy + uv * cell.zw;');
  };
  const cells = Object.fromEntries(Object.entries(AT).map(([name, [x, y, w, h]]) => [name, [x / 1024, 1 - (y + h) / 1024, w / 1024, h / 1024]]));
  const quad = new THREE.PlaneGeometry(1, 1), cell = new THREE.InstancedBufferAttribute(new Float32Array(PAINTED * 4), 4);
  quad.setAttribute('cell', cell);
  const painted = new THREE.InstancedMesh(quad, material, PAINTED);
  painted.setColorAt(0, WHITE);
  painted.count = 0;
  painted.frustumCulled = false;
  painted.receiveShadow = true;
  group.add(pool, painted);
  const flying = kites(group);

  // roofs by the block they stand on. Beyond the town they come and go with its chunks
  const file = (roofs) => {
    const blocks = new Map();
    for (const r of roofs) { const k = `${Math.floor(r.x / CELL)},${Math.floor(r.z / CELL)}`; if (!blocks.has(k)) blocks.set(k, { x: (Math.floor(r.x / CELL) + 0.5) * CELL, z: (Math.floor(r.z / CELL) + 0.5) * CELL, roofs: [] }); blocks.get(k).roofs.push(r); }
    return [...blocks.values()];
  };
  const town = file(roofsOf(city, city.boxes)), beyond = new WeakMap(), near = [], last = new THREE.Vector3(1e9, 0, 0);
  let turn = -1, reach = 0, far = 0, unfinished = false;

  const draw = ({ cell: name, m, tint }) => {
    if (painted.count === PAINTED) return;
    painted.setMatrixAt(painted.count, m);
    painted.setColorAt(painted.count, tint);
    cell.setXYZW(painted.count++, ...cells[name]);
  };
  plan.moves((dt, focus, t) => {
    flying.material.uniforms.uTime.value = t % 3600;
    flying.visible = city.uniforms.uNight.value < 0.3;
    if (!unfinished && last.distanceToSquared(focus) < 64 && turn === SIGHT.turn && reach === LEAN.reach && far === EASE.far) return;
    last.copy(focus); turn = SIGHT.turn; reach = LEAN.reach; far = EASE.far;

    near.length = painted.count = 0;
    const visit = (blocks, posts) => {
      for (const b of blocks) {
        const off = Math.hypot(b.x - focus.x, b.z - focus.z);
        if (off > within(PAINT) + 75 || !SIGHT.sees(b.x, 20, b.z, 85)) continue;
        for (const r of b.roofs) {
          r.away = Math.hypot(r.x - focus.x, r.z - focus.z, focus.y - r.y);
          if (!SIGHT.sees(r.x, r.y + 2, r.z, r.r + (r.y > 19 ? 9 : 1))) continue;
          if (r.coat && r.away < within(PAINT)) draw(r.coat);
          if (r.away < within(FAR)) { r.posts = posts; near.push(r); }
        }
      }
    };
    visit(town, null);
    for (const chunk of city.outskirts.chunks.values()) {
      if (!chunk.solids || Math.hypot((chunk.ci + 0.5) * 416 - 1456 - focus.x, (chunk.cj + 0.5) * 416 - 1456 - focus.z) > PAINT) continue;
      if (!beyond.has(chunk)) beyond.set(chunk, file(roofsOf(city, chunk.boxes)));
      visit(beyond.get(chunk), chunk.solids);
    }
    near.sort((a, b) => a.away - b.away);
    const until = performance.now() + 2.5; // the rest in the frames that follow
    let n = 0;
    unfinished = false;
    for (const r of near) {
      if (!r.things) {
        if (performance.now() > until) { unfinished = true; continue; }
        furnish(city, kinds, r, r.posts ?? []); // the solids of a chunk go when it does
      }
      const close = r.away < within(SMALL * LEAN.reach), full = r.away < within(NEAR * LEAN.reach);
      for (const it of r.things) {
        if (n === THINGS || !(close || it.kind.big)) continue;
        pool.setGeometryIdAt(n, full ? it.kind.near : it.kind.far);
        pool.setMatrixAt(n, it.m);
        pool.setColorAt(n, it.tint);
        pool.setVisibleAt(n++, true);
      }
      for (const f of r.flats) if (close || f.big) draw(f);
    }
    while (n < THINGS) pool.setVisibleAt(n++, false);
    painted.instanceMatrix.needsUpdate = painted.instanceColor.needsUpdate = cell.needsUpdate = true;
  });
}
