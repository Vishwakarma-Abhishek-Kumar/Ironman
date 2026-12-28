import * as THREE from 'three';
import { ranged } from './lean.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { treeKit, lawnTexture } from './vegetation.js';
import { makeOverlayMaterial } from './ground.js';
import { stallWares, kioskWares, makeWareMaterial } from './wares.js';
import { canvasTexture } from './facade.js';

// Furnishes the paved plaza and square: planters with bougainvillea, paan shops, fruit stalls under
// striped umbrellas and awnings, benches, bollards and a few trees. Each block is one merged mesh plus instanced shrubs and tree crowns,
// swapped for a handful of boxes further off. The middle (the player's spawn, the glowing ring,
// the clock tower) and a 14 m walkway from each side stay clear. Underneath it all lies painted
// paving that follows the same plan, and the parks get their painted lawns here too.

const FAR = 110;  // beyond this from a block's centre, only the simple shapes under the same leaves
const LEAFY = 210; // beyond this its trees have fewer, larger sprays
const GONE = 340; // and beyond this nothing
const WARES_FAR = 30; // beyond this from a stall or paan shop, its goods are only lumps of colour
const HEAPS = [0xd8741f, 0xb5321f, 0xd9a728, 0x5f8a2c, 0x7a3550]; // fruit, seen from afar
const CORE = 71;  // the paved middle of a block, inside the sidewalks (ground.js)

const STONE = 0x9d978c, COPING = 0xb5ae9f, SOIL = 0x2e2219, IRON = 0x23272c, WOOD = 0x8a5f38;
const DARKWOOD = 0x4a3324, BARK = 0x544c43, LEAF = 0x48702f, BAMBOO = 0x8c6c3c, TRIM = 0xa87614;
// cloth is kept darker than life, or the glow pass sets the pale and yellow stripes off in the sun
const YELLOW = 0xb07808, ORANGE = 0xac4f0e, WHITE = 0xb4ad9e;
const STALLS = [ // the stripes overhead, a round umbrella or a sloping awning, and the paint of the counter
  { round: true, tones: [YELLOW, ORANGE, YELLOW, 0x4a7630], board: 0x2b6470 },
  { tones: [0x2a6494, WHITE], board: 0x8a3a26 },
  { round: true, tones: [0xa32c26, WHITE], board: 0x2f5a86 },
  { tones: [0xa63a72, 0x643a80], board: 0x35683c },
  { round: true, tones: [ORANGE, YELLOW], board: 0x7a2c3a },
  { tones: [YELLOW, ORANGE], board: 0x2b6470 },
];
const KIOSKS = [0x2b6470, 0x2f6438, 0x8a3a26];
// bougainvillea in its pinks, and here and there a red hibiscus
const BLOOMS = [0xc83280, 0xd0559a, 0xb82a6a, 0xcc4488, 0xb4323e].map((c) => new THREE.Color(c));
// summer greens only: the autumn tones of the city's trees turn to pale paper in the open square

const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** A box standing on height y. */
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const tube = (r0, r1, h, sides, y = 0) => new THREE.CylinderGeometry(r1, r0, h, sides, 1, true).translate(0, y + h / 2, 0);

// The painted boards of the stalls and paan shops: one canvas, [x, y, width, height] for each board on it.
// It is the map of everything else here too, which reads its one white corner, so lettering costs no draw call.
const SHEET = [1024, 512], BLANK = [1012, 500, 0, 0];
const FACE = '"Arial Narrow", "Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';
const SHOPS = [['बनारसी पान भंडार', 'BANARASI PAAN & JUICE', '#7c1d1a', '#c79a34'], ['राजू पान शॉप', 'RAJU PAAN & COLD JUICE', '#17466e', '#bdb7a6'], ['चाँदनी पान महल', 'CHANDNI PAAN & JUICE', '#a86f0c', '#4a100c']];
const FRUITS = [['ताज़े फल', 'FRESH FRUIT', '#b5ac94', '#8c1a15'], ['फल मंडी', 'FRUIT MARKET', '#1d5632', '#c0a048'], ['मीठे आम', 'SWEET MANGOES', '#a86f0c', '#4a100c']];
const PRICES = { mango: ['आम', '₹90'], orange: ['संतरा', '₹70'], guava: ['अमरूद', '₹60'], bananas: ['केला', '₹50'], pomegranate: ['अनार', '₹160'], melon: ['तरबूज', '₹30'] };
const MENU = [['मीठा पान', 'SWEET PAAN', '₹25'], ['ताज़ा जूस', 'FRESH JUICE', '₹40'], ['बिस्कुट', 'BISCUITS', '₹10'], ['अख़बार', 'NEWSPAPER', '₹5']];
const shopBoard = (k) => [0, k * 100, 640, 100], fruitBoard = (k) => [640, k * 76, 384, 76], MENU_BOARD = [0, 300, 640, 200], SIDE_BOARD = [640, 384, 384, 56];
const priceCard = (kind) => { const k = Object.keys(PRICES).indexOf(kind); return [640 + (k % 3) * 128, 228 + Math.floor(k / 3) * 76, 128, 76]; };

function drawBoards(g) {
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const text = (words, x, y, size, fill, wide, align = 'center') => {
    g.textAlign = align; g.font = `bold ${size}px ${FACE}`;
    g.fillStyle = fill; g.fillText(words, x, y, wide);
  };
  /** A signwriter's board: a line round the edge, the name in Hindi with a dropped shadow, and in English. */
  const board = ([x, y, w, h], ink, fill, parts) => {
    rect(x, y, w, h, fill);
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
    for (const [words, u, v, size, wide] of parts) {
      text(words, x + u * w + 2, y + v * h + 2, size, 'rgba(0,0,0,0.4)', wide * w);
      text(words, x + u * w, y + v * h, size, ink, wide * w);
    }
  };
  g.textBaseline = 'middle';
  rect(0, 0, ...SHEET, '#3a3530');
  SHOPS.forEach(([hindi, name, fill, ink], k) => board(shopBoard(k), ink, fill, [[hindi, 0.5, 0.4, 45, 0.9], [name, 0.5, 0.78, 24, 0.9]]));
  FRUITS.forEach(([hindi, name, fill, ink], k) => board(fruitBoard(k), ink, fill, [[hindi, 0.23, 0.53, 37, 0.38], [name, 0.7, 0.53, 23, 0.52]]));
  board(SIDE_BOARD, '#c79a34', '#7c1d1a', [['पान · जूस · बिस्कुट · अख़बार', 0.5, 0.55, 30, 0.9]]);
  Object.entries(PRICES).forEach(([kind, [hindi, price]]) => { // chalk on a slate in a wooden frame
    const [x, y, w, h] = priceCard(kind);
    rect(x, y, w, h, '#6a4a2a'); rect(x + 5, y + 5, w - 10, h - 10, '#20272a');
    text(hindi, x + w / 2, y + 25, 27, '#b8b3a4', w - 22); text(price, x + w / 2, y + 55, 29, '#c0902c', w - 22);
  });
  const [mx, my, mw, mh] = MENU_BOARD;
  rect(mx, my, mw, mh, '#1d4a3c');
  g.strokeStyle = '#b8902e'; g.lineWidth = 4; g.strokeRect(mx + 8, my + 8, mw - 16, mh - 16);
  MENU.forEach(([hindi, name, price], k) => {
    const y = my + 35 + k * 43;
    text(hindi, mx + 34, y, 32, '#c0b9a4', 170, 'left'); text(name, mx + 230, y, 25, '#a9a392', 240, 'left'); text(price, mx + mw - 34, y, 32, '#c79a34', 120, 'right');
    if (k) rect(mx + 28, y - 22, mw - 56, 1.5, 'rgba(184,144,46,0.45)');
  });
  rect(BLANK[0] - 12, BLANK[1] - 12, 24, 24, '#fff');
}

/** A flat board facing +z that shows one cell of the sheet. */
function lettered(w, h, cell, x, y, z) {
  const g = new THREE.PlaneGeometry(w, h).translate(x, y, z);
  g.userData.cell = cell;
  return g;
}

/**
 * Position, normal, place on the sheet of boards and a vertex colour, a little darker near the
 * ground. Without a colour it keeps the one at each of its corners.
 */
function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position, was = g.attributes.color, col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  const [x, y, w, h] = geometry.userData.cell || BLANK;
  for (let i = 0; i < p.count; i++) {
    const k = 0.68 + 0.32 * THREE.MathUtils.clamp(p.getY(i) / 0.7, 0, 1);
    if (color === undefined) _c.fromBufferAttribute(was, i).multiplyScalar(k);
    else _c.set(color).multiplyScalar(k * (was ? was.getX(i) : 1));
    _c.toArray(col, i * 3);
    uv[i * 2] = (x + (w && g.attributes.uv.getX(i) * w)) / SHEET[0];
    uv[i * 2 + 1] = 1 - (y + (h && (1 - g.attributes.uv.getY(i)) * h)) / SHEET[1];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Cloth from pieces [a, b, c, d, colour] (c and d the same for a corner piece), wound for the top; the underside, if wanted, is a shade darker. */
function cloth(pieces, under = true) {
  const pos = [], col = [];
  for (const [a, b, c, d, tone] of pieces) {
    const out = c === d ? [a, b, c] : [a, b, c, a, c, d];
    for (const [corners, k] of under ? [[out, 1], [[...out].reverse(), 0.7]] : [[out, 1]]) {
      _c.set(tone).multiplyScalar(k);
      for (const q of corners) { pos.push(...q); col.push(_c.r, _c.g, _c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A hanging flap under the edge from a to b, narrower at the foot. */
const flap = (a, b, drop, tone) => {
  const low = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop, a[2] + (b[2] - a[2]) * t];
  return [low(0.16), low(0.84), b, a, tone];
};

/** A big round umbrella on its middle, 3.2 m across: tight panels in turn, and a skirt round the edge unless `plain`. */
function parasol(tones, plain = false) {
  const sides = plain ? 8 : 12, rings = plain ? [[1.6, 2.36]] : [[0.86, 2.7], [1.6, 2.36]], pieces = [];
  const at = (k, [r, y]) => [Math.sin((k / sides) * Math.PI * 2) * r, y, Math.cos((k / sides) * Math.PI * 2) * r];
  for (let k = 0; k < sides; k++) {
    const tone = tones[k % tones.length], top = [0, 2.88, 0];
    rings.forEach((ring, i) => pieces.push(i ? [at(k, ring), at(k + 1, ring), at(k + 1, rings[i - 1]), at(k, rings[i - 1]), tone] : [at(k, ring), at(k + 1, ring), top, top, tone]));
    if (!plain) pieces.push(flap(at(k, rings[1]), at(k + 1, rings[1]), 0.15, tone));
  }
  return cloth(pieces, !plain);
}

/** A striped awning, lower at the front and sagging between its poles, with flaps along the front edge. */
function awning(tones) {
  const across = 8, deep = 3, pieces = [];
  const at = (i, j) => {
    const u = i / across, v = j / deep; // from the back to the front
    return [-1.45 + 2.9 * u, 2.64 - 0.36 * v - 0.08 * Math.sin(v * Math.PI) - 0.05 * Math.sin(u * Math.PI) * v, -0.92 + 1.92 * v];
  };
  for (let i = 0; i < across; i++) {
    const tone = tones[i % tones.length];
    for (let j = 0; j < deep; j++) pieces.push([at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), tone]);
    pieces.push(flap(at(i, deep), at(i + 1, deep), 0.2, tone));
  }
  return cloth(pieces);
}

/** A distant shrub: leaves below, more and more flowers upwards. */
function flowering(geometry, flowers) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) _c.set(LEAF).lerp(flowers, 0.6 * THREE.MathUtils.smoothstep(p.getY(i), 0.6, 1.2)).toArray(col, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** Position only, for shadows and lamps. */
function bare(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  return g;
}

/** A small clump of leaf cards, each wound both ways so that it shows from behind. */
function shrubGeometry() {
  const rng = mulberry32(23);
  const pos = [], nor = [], uv = [], col = [], index = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const at = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < 11; i++) {
    const a = rng() * Math.PI * 2, u = rng() * 1.6 - 0.6, h = Math.sqrt(1 - u * u), r = 0.2 + rng() * 0.16;
    at.set(Math.cos(a) * h * r, u * r * 0.9, Math.sin(a) * h * r);
    n.set(Math.cos(a) * h, u + 0.6, Math.sin(a) * h).normalize();
    q.setFromEuler(e.set((rng() - 0.5) * 1.6, rng() * Math.PI * 2, (rng() - 0.5) * 1.6));
    const s = 0.44 + rng() * 0.18;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set((x * s) / 2, (y * s) / 2, 0).applyQuaternion(q).add(at);
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push((x + 1) / 2, (y + 1) / 2);
      const k = THREE.MathUtils.clamp(0.85 + v.y * 0.9, 0.5, 1.25);
      col.push(k, k, k);
    }
    const o = i * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, array, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  }
  g.setIndex(index);
  return g;
}

function instances(geometry, material, list) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); });
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * The paving of a plaza, painted to the furnishing plan below: two broad walks crossing, a star
 * inlay round the middle, brick floors under the markets, planted beds and lawns elsewhere.
 * Canvas metres are measured from the middle of the block, x east and y south.
 */
function pavingTexture() {
  const S = 1024, H = CORE / 2;
  const rng = mulberry32(61);
  const rand = (a, b) => a + rng() * (b - a);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.scale(S / CORE, S / CORE); g.translate(H, H);
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const disc = (x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const soft = (x, y, r, rgb, alpha) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(${rgb},${alpha})`); f.addColorStop(1, `rgba(${rgb},0)`);
    rect(x - r, y - r, r * 2, r * 2, f);
  };
  const JOINT = 'rgba(42,35,26,0.45)';
  /** Courses of stones over a rectangle, joints broken. */
  const flags = (x0, y0, w, h, len, depth, [r, gr, b], spread) => {
    for (let y = y0; y < y0 + h - 0.01; y += depth) {
      const d = Math.min(depth, y0 + h - y);
      for (let x = x0 - rand(0, len); x < x0 + w;) {
        const l = len * rand(0.7, 1.3), k = Math.round(rand(-spread, spread));
        const a = Math.max(x, x0), z = Math.min(x + l, x0 + w);
        if (z > a) {
          rect(a, y, z - a, d, `rgb(${r + k},${gr + k},${b + k})`);
          rect(a, y, 0.08, d, JOINT);
          rect(a, y, z - a, 0.08, JOINT);
        }
        x += l;
      }
    }
  };
  /** A bed of soil, low leafy cover and one kind of flower, inside a stone kerb. */
  const bed = (x, y, w, h) => {
    rect(x - 0.5, y - 0.5, w + 1, h + 1, 'rgba(24,18,12,0.45)'); // shade at the foot of the kerb
    rect(x - 0.35, y - 0.35, w + 0.7, h + 0.7, '#bfb6a2');
    for (let t = 0.9; t < w; t += 0.9) for (const v of [y - 0.35, y + h]) rect(x + t, v, 0.07, 0.35, JOINT);
    for (let t = 0.9; t < h; t += 0.9) for (const u of [x - 0.35, x + w]) rect(u, y + t, 0.35, 0.07, JOINT);
    rect(x, y, w, h, '#3a2c1d');
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < w * h * 0.5; i++) soft(x + rand(0, w), y + rand(0, h), rand(0.5, 1.6), pick(['62,82,40', '40,56,30', '84,86,44']), 0.55);
    // many small leaves with soil showing between them: large round clumps looked like lily pads
    for (let i = 0; i < w * h * 9; i++) {
      disc(x + rand(0, w), y + rand(0, h), rand(0.08, 0.2), pick(['#1f3018', '#304825', '#3d552a', '#4a5c2c', '#5b7431']));
    }
    const bloom = pick(['#a82e6a', '#b84a80', '#b06a18', '#a83a24']); // bougainvillea, marigolds, hibiscus
    for (let k = 0; k < Math.max(1, Math.round((w * h) / 12)); k++) {
      const px = x + rand(0.6, w - 0.6), py = y + rand(0.6, h - 0.6);
      for (let i = 0; i < 12; i++) disc(px + rand(-0.5, 0.5), py + rand(-0.4, 0.4), 0.09, bloom);
    }
    g.strokeStyle = 'rgba(14,10,6,0.6)'; g.lineWidth = 0.36; g.strokeRect(x, y, w, h); // the kerb's inner face
    g.restore();
  };

  // old flags underneath, patched and weathered
  flags(-H, -H, CORE, CORE, 1.6, 1.18, [116, 108, 95], 7);
  for (let i = 0; i < 70; i++) soft(rand(-H, H), rand(-H, H), rand(2, 9), pick(['40,32,22', '222,204,166', '126,84,56']), rand(0.14, 0.3));

  // four quarters, each drawn outwards from the middle
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.save(); g.scale(sx, sz);
      if (sx * sz < 0) { // the market floor, brick with a stone border
        rect(9.6, 10.6, 17.8, 16.3, '#574e42');
        flags(10, 11, 17, 15.5, 0.52, 0.26, [132, 88, 66], 9);
        for (let i = 0; i < 26; i++) soft(rand(11, 26), rand(12, 25), rand(0.6, 2.2), '38,28,18', rand(0.14, 0.32));
      } else { // a cobbled round for the paan shop and two little lawns
        disc(21, 21, 5.4, '#584f43'); disc(21, 21, 5, '#a0957f'); disc(21, 21, 3.4, '#8a806c'); disc(21, 21, 3, '#988d78');
        bed(10.5, 19.6, 6.2, 4.8);
        bed(19.6, 10.5, 4.8, 6.2);
      }
      // planting along the outer edges, open where people come through
      bed(10.5, 30.4, 10, 3.6); bed(23.8, 30.4, 10.2, 3.6);
      bed(30.4, 10.5, 3.6, 10); bed(30.4, 23.8, 3.6, 6.2);
      // the shade and fallen leaves under the trees
      for (const [x, z] of sx * sz < 0 ? [[28.3, 9.5], [9.5, 28.3]] : [[27, 13], [13, 27], [27, 27]]) {
        soft(x, z, 2.8, '30,26,14', 0.42);
        for (let i = 0; i < 40; i++) disc(x + rand(-2.2, 2.2), z + rand(-2.2, 2.2), rand(0.05, 0.11), pick(['rgba(96,110,46,0.7)', 'rgba(150,118,52,0.7)']));
      }
      g.restore();
    }
  }

  // the two walks: big pale slabs between lines of dark setts
  flags(-7, -H, 14, CORE, 2.3, 1.75, [148, 139, 122], 5);
  flags(-H, -7, CORE, 14, 2.3, 1.75, [148, 139, 122], 5);
  for (const s of [-1, 1]) {
    for (const [from, len] of [[-H, H - 7], [7, H - 7]]) {
      rect(s * 7 - 0.3, from, 0.6, len, '#5a5043'); rect(from, s * 7 - 0.3, len, 0.6, '#5a5043');
      rect(s * 4.8 - 0.14, from, 0.28, len, '#8c5c44'); rect(from, s * 4.8 - 0.14, len, 0.28, '#8c5c44');
    }
  }

  // the middle: ring of setts, pale band, a wheel of wedges and an eight-point star
  disc(0, 0, 19.4, '#554c40'); disc(0, 0, 18.3, '#a69b85');
  g.strokeStyle = JOINT; g.lineWidth = 0.09;
  g.beginPath();
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    g.moveTo(Math.cos(a) * 17, Math.sin(a) * 17); g.lineTo(Math.cos(a) * 18.3, Math.sin(a) * 18.3);
  }
  g.stroke();
  disc(0, 0, 17, '#565048'); disc(0, 0, 15.2, '#9b917d');
  for (let k = 0; k < 24; k += 2) {
    g.fillStyle = '#827866'; g.beginPath(); g.moveTo(0, 0);
    g.arc(0, 0, 15.2, (k / 24) * Math.PI * 2, ((k + 1) / 24) * Math.PI * 2); g.fill();
  }
  for (const [r, w] of [[15.2, 0.3], [10.6, 0.6], [4.2, 0.4]]) {
    g.strokeStyle = '#584e41'; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
  }
  const star = (long, short, turn, fill) => {
    g.fillStyle = fill; g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = turn + (k / 8) * Math.PI * 2, r = k % 2 ? short : long;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
  };
  star(9.4, 2.6, Math.PI / 4, '#5f574a');
  star(10.3, 2.6, 0, '#8e5a40');
  disc(0, 0, 2.6, '#5a5044'); disc(0, 0, 2, '#a89d86');

  // weather over all of it: broad shade, stains, gum and litter
  for (let i = 0; i < 40; i++) soft(rand(-H, H), rand(-H, H), rand(2, 8), pick(['36,28,18', '214,196,160']), rand(0.08, 0.16));
  for (let i = 0; i < 90; i++) soft(rand(-H, H), rand(-H, H), rand(0.3, 1.2), '34,26,16', rand(0.1, 0.28));
  for (let i = 0; i < 1400; i++) disc(rand(-H, H), rand(-H, H), rand(0.04, 0.09), pick(['rgba(34,30,24,0.4)', 'rgba(190,180,158,0.35)']));

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Lays the painted paving on the plazas and dresses the park lawns that city.js set down. */
function paintGround(city, spots) {
  // the lawns are one instanced plane per park, laid before this is called
  const parks = city.parks.length - spots.length;
  const lawn = city.group.children.find((o) => o.isInstancedMesh && o.geometry.type === 'PlaneGeometry' && o.count === parks);
  if (lawn) lawn.material = makeOverlayMaterial(lawnTexture(), { variants: true, strength: 0.7, roughness: 1 });

  const paving = new THREE.InstancedMesh(new THREE.PlaneGeometry(CORE, CORE).rotateX(-Math.PI / 2), makeOverlayMaterial(pavingTexture(), { strength: 0.6, roughness: 0.93 }), spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => paving.setMatrixAt(i, m.makeTranslation(p.x, 0.02, p.z)));
  paving.receiveShadow = true;
  paving.computeBoundingSphere();
  city.group.add(paving);
}

/** Furnishes the block centred on `at`. */
function furnish(city, at, shared, seed) {
  const { kit, shrub, solid: stuff, proxy } = shared;
  const rng = mulberry32(seed);
  const parts = [], simple = [], shade = [], glow = [], shrubs = [], crowns = [];
  let planted = 0;
  // what lies on the stalls and in the paan shops, each one's apart so that only those near and in view cost much
  const wares = [], wareRng = mulberry32(seed * 131 + 9);
  // people who already stand about talking here keep their spot
  const standing = (city.people?.people || []).filter((p) => p.act === 'chat' && Math.abs(p.x - at.x) < 40 && Math.abs(p.z - at.z) < 40);

  // the prop being made: its place relative to the block's centre, and which way it faces
  let cx = 0, cz = 0, yaw = 0;
  const put = (x, z, turn, room) => {
    cx = x; cz = z; yaw = turn;
    return !standing.some((p) => Math.hypot(p.x - at.x - x, p.z - at.z - z) < room + 0.4);
  };
  const move = (g) => g.rotateY(yaw).translate(cx, 0, cz);
  const add = (g, color) => parts.push(move(paint(g, color)));
  const dim = (g, color) => simple.push(move(paint(g, color)));
  const cast = (g) => shade.push(move(bare(g)));
  const lit = (g) => glow.push(move(bare(g)));
  const block = (hw, hl, h) => city.solids.block(at.x + cx, at.z + cz, yaw, hw, hl, h);
  const bush = (x, y, z, s, color) => {
    const c = Math.cos(yaw), n = Math.sin(yaw);
    shrubs.push([new THREE.Matrix4().compose(
      new THREE.Vector3(cx + x * c + z * n, y, cz - x * n + z * c),
      new THREE.Quaternion().setFromAxisAngle(UP, rng() * 6.28),
      new THREE.Vector3(s, s * 0.9, s)), color || kit.greens[0][Math.floor(rng() * 5)]]); // the summer greens
  };
  const bloom = () => BLOOMS[Math.floor(rng() * BLOOMS.length)];

  /** A long stone trough; its length runs along local x. */
  const planter = (x, z, turn, len) => {
    if (!put(x, z, turn, len / 2)) return;
    add(box(len, 0.5, 1), STONE);
    for (const s of [-1, 1]) {
      add(box(len + 0.14, 0.09, 0.15, 0, 0.5, s * 0.5), COPING);
      add(box(0.15, 0.09, 0.85, s * (len / 2 - 0.005), 0.5, 0), COPING);
    }
    add(box(len - 0.2, 0.04, 0.86, 0, 0.5, 0), SOIL);
    const n = Math.round(len / 0.6), flowers = bloom();
    for (let k = 0; k < n; k++) { // full green shrubs, the flowers arching out over the kerb on both sides
      const lx = -len / 2 + (len * (k + 0.5)) / n;
      bush(lx, 0.8, (rng() - 0.5) * 0.15, 0.9 + rng() * 0.4);
      bush(lx + 0.2, 0.8 + ((k * 3) % 5) * 0.035, k % 2 ? 0.3 : -0.3, 0.6 + ((k * 2) % 3) * 0.05, flowers);
    }
    cast(box(len, 0.59, 1));
    cast(box(len - 0.3, 0.45, 0.6, 0, 0.59, 0));
    dim(box(len, 0.55, 1), STONE);
    dim(flowering(box(len - 0.3, 0.55, 0.8, 0, 0.55, 0), flowers));
    block(len / 2 + 0.05, 0.55, 0.95);
  };

  const roundPlanter = (x, z) => {
    if (!put(x, z, 0, 1.35)) return;
    add(tube(1.18, 1.3, 0.5, 12), STONE);
    add(new THREE.TorusGeometry(1.27, 0.08, 4, 12).rotateX(Math.PI / 2).translate(0, 0.5, 0), COPING);
    add(new THREE.CircleGeometry(1.24, 12).rotateX(-Math.PI / 2).translate(0, 0.47, 0), SOIL);
    const flowers = bloom();
    bush(0, 1.05, 0, 1.6);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      bush(Math.cos(a) * 0.72, 0.76, Math.sin(a) * 0.72, 0.85);
      // bougainvillea: some low over the kerb, some up in the shrub
      if (k % 2) bush(Math.cos(a + 0.45) * 0.98, 0.7, Math.sin(a + 0.45) * 0.98, 0.6, flowers);
      else bush(Math.cos(a + 0.45) * 0.52, 1.24, Math.sin(a + 0.45) * 0.52, 0.72, flowers);
    }
    cast(new THREE.CylinderGeometry(1.3, 1.18, 0.55, 8).translate(0, 0.28, 0));
    cast(new THREE.IcosahedronGeometry(0.75, 0).translate(0, 1.0, 0));
    dim(new THREE.CylinderGeometry(1.3, 1.18, 0.55, 6).translate(0, 0.28, 0), STONE);
    dim(flowering(new THREE.IcosahedronGeometry(1, 0).scale(1, 0.75, 1).translate(0, 0.9, 0), flowers));
    city.solids.post(at.x + cx, at.z + cz, 1.35, 0.95);
  };

  const tree = (x, z) => {
    if (!put(x, z, rng() * 6.28, 1.2)) return;
    const s = 0.8 + rng() * 0.2;
    // all rain trees, the widest crown there is, each drawn a little broader or taller than the last
    const sp = kit.species[0];
    const v = (++planted * 0.618 + seed * 0.137) % 1;
    const wide = s * (1.04 + 0.2 * v), tall = s * (1.1 - 0.18 * v);
    const tone = kit.greens[0][Math.floor(rng() * 4)];
    add(new THREE.CylinderGeometry(1.15, 1.15, 0.04, 12).translate(0, 0.02, 0), IRON);
    add(new THREE.CircleGeometry(0.75, 10).rotateX(-Math.PI / 2).translate(0, 0.05, 0), SOIL);
    add(sp.trunk.clone().scale(wide, tall, wide), BARK);
    crowns.push([new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, cz), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(wide, tall, wide)), tone]);
    cast(tube(0.34 * s, 0.19 * s, 4.4 * s, 5));
    cast(new THREE.IcosahedronGeometry(2.3 * s, 0).translate(0, 5.1 * s, 0));
    dim(tube(0.34 * s, 0.19 * s, 4.4 * s, 4), BARK);
    city.solids.tree(at.x + cx, at.z + cz, s);
  };

  /** A fruit stall facing local +z: a handcart under an umbrella, or a counter under an awning. */
  const stall = (x, z, turn, style) => {
    if (!put(x, z, turn, 1.7)) return;
    const { round, tones, board } = STALLS[style % STALLS.length];
    const spot = city.spots.add({ kind: 'stall', x: at.x + cx, z: at.z + cz, yaw });
    const pole = (px, pz, h) => add(tube(0.038, 0.032, h, 6).translate(px, 0, pz), BAMBOO);
    add(box(2.5, 0.07, 1.1, 0, 0.86, 0.1), WOOD);
    if (round) {
      add(parasol(tones).translate(0, 0, -0.28)); // its pole stands between the crates and the shelf
      add(tube(0.032, 0.028, 2.9, 6).translate(0, 0, -0.28), 0x6e7376);
      for (const sx of [-1.2, 1.2]) pole(sx, -0.7, 1.62);
      for (const sz of [-0.43, 0.65]) add(box(2.5, 0.32, 0.04, 0, 0.57, sz), board);
      for (const sx of [-1.23, 1.23]) add(box(0.04, 0.32, 1.1, sx, 0.57, 0.1), board);
      for (const wx of [-0.85, 0.85]) {
        for (const wz of [-0.34, 0.54]) {
          add(new THREE.TorusGeometry(0.275, 0.026, 3, 13).translate(wx, 0.3, wz), IRON);
          add(cloth([0, 1, 2].map((k) => { // spokes, as flat strips
            const c = Math.cos(k * 1.047 + 0.3) * 0.27, s = Math.sin(k * 1.047 + 0.3) * 0.27, t = 0.045;
            return [[-c + s * t, -s - c * t, 0], [c + s * t, s - c * t, 0], [c - s * t, s + c * t, 0], [-c - s * t, -s + c * t, 0], 0x7c8286];
          })).translate(wx, 0.3, wz));
        }
        add(box(0.06, 0.27, 0.88, wx, 0.3, 0.1), DARKWOOD); // the bearer over each pair, down to the axle
      }
      cast(new THREE.ConeGeometry(1.6, 0.52, 8).translate(0, 2.62, -0.28));
      dim(parasol(tones, true).translate(0, 0, -0.28));
    } else {
      add(awning(tones));
      for (const sx of [-1.25, 1.25]) { pole(sx, 0.7, 2.28); pole(sx, -0.7, 2.56); }
      add(box(2.5, 0.83, 0.04, 0, 0.03, 0.65), board);
      for (const y of [0.09, 0.81]) add(new THREE.PlaneGeometry(2.5, 0.05).translate(0, y, 0.681), TRIM);
      for (const sx of [-1.23, 1.23]) add(box(0.04, 0.83, 1.1, sx, 0.03, 0.1), board);
      cast(box(2.9, 0.06, 1.9, 0, 2.42, 0.05));
      dim(box(2.9, 0.1, 1.9, 0, 2.38, 0.05), tones[0]);
      dim(new THREE.PlaneGeometry(2.9, 0.22).translate(0, 2.29, 1.01), tones[1]);
    }
    add(lettered(1.55, 0.306, fruitBoard(style % 3), 0, round ? 0.73 : 0.45, 0.684), 0xffffff);
    add(box(2.45, 0.05, 0.34, 0, 1.3, -0.55), WOOD);
    const goods = stallWares(wareRng);
    spot.extra = goods.extra; // the menu sells what is on this stall
    for (let k = 0; k < 4; k++) { // open trays with a paler front, and the price of what is heaped in each
      add(box(0.52, 0.13, 0.66, -0.9 + k * 0.6, 0.93, 0.15), DARKWOOD);
      add(new THREE.PlaneGeometry(0.57, 0.17).translate(-0.9 + k * 0.6, 1.015, 0.49), WOOD);
      add(lettered(0.2, 0.119, priceCard(goods.crates[k]), 0, 0, 0).rotateX(-0.2).translate(-0.9 + k * 0.6, 1.04, 0.525), 0xffffff);
    }
    wares.push({ at: new THREE.Vector3(cx, 1.2, cz), levels: [move(goods.near), move(goods.far)] });
    add(box(0.55, 0.36, 0.46, -1.65, 0, -0.3), WOOD); // boxes at the side, with coconuts on them
    add(box(0.55, 0.36, 0.46, -1.62, 0.37, -0.27), DARKWOOD);
    if (round) for (const sx of [-0.62, 0.62]) lit(box(0.07, 0.1, 0.07, sx, 2.56, 0.2));
    else for (let k = 0; k < 5; k++) lit(box(0.07, 0.09, 0.07, -1 + k * 0.5, 2.13, 0.86));
    cast(box(2.5, 0.9, 1.1, 0, 0, 0.1));
    dim(box(2.5, 0.92, 1.2, 0, 0, 0.1), board);
    dim(lettered(1.55, 0.306, fruitBoard(style % 3), 0, round ? 0.73 : 0.45, 0.704), 0xffffff);
    for (let k = 0; k < 4; k++) dim(new THREE.IcosahedronGeometry(0.3, 0).scale(1, 0.62, 1.05).translate(-0.9 + k * 0.6, 1.02, 0.15), HEAPS[(k + style) % HEAPS.length]);
    block(1.35, 0.78, 2.6);
  };

  /** A paan and juice shop, open to local +z: a painted cabin with shelves inside, a counter and a board over the roof's edge. */
  const kiosk = (x, z, turn, style) => {
    if (!put(x, z, turn, 1.9)) return;
    const color = KIOSKS[style % KIOSKS.length], stripes = [STALLS[4], STALLS[1], STALLS[3]][style % 3].tones;
    city.spots.add({ kind: 'kiosk', x: at.x + cx, z: at.z + cz, yaw });
    add(box(2.75, 0.15, 2.35), 0x55524d);
    add(box(2.5, 2.3, 1.35, 0, 0.15, -0.375), color);
    // the front is hollow: a sill, two cheeks and a lintel round an opening 1.94 m wide
    add(box(2.5, 0.93, 0.75, 0, 0.15, 0.675), color);
    for (const sx of [-1.11, 1.11]) add(box(0.28, 1.05, 0.75, sx, 1.08, 0.675), color);
    add(box(2.5, 0.32, 0.75, 0, 2.13, 0.675), color);
    add(new THREE.PlaneGeometry(1.94, 1.05).translate(0, 1.605, 0.312), 0x5c7a74);
    for (const y of [1.42, 1.76]) add(box(1.94, 0.03, 0.34, 0, y, 0.5), WOOD);
    add(box(2.15, 0.08, 0.42, 0, 1.08, 1.22), WOOD);
    add(box(2.18, 0.72, 0.02, 0, 0.3, 1.05), DARKWOOD);
    add(lettered(2.1, 0.656, MENU_BOARD, 0, 0.66, 1.073), 0xffffff);
    add(box(2.0, 0.02, 0.02, 0, 2.11, 1.085), IRON); // what the strings of packets hang from
    for (const s of [-1, 1]) {
      for (const y of [0.6, 1.06]) add(box(0.08, 0.04, 1.7, s * 1.27, y, 0), IRON);
      add(box(0.05, 0.02, 1.7, s * 1.28, 1.93, 0), IRON);
      add(lettered(1.9, 0.277, SIDE_BOARD, 0, 0, 0.012).rotateY((s * Math.PI) / 2).translate(s * 1.25, 2.25, 0), 0xffffff);
    }
    const goods = kioskWares(wareRng); // biscuits, paan, papers and juice on the counter, magazines and packets at the sides
    wares.push({ at: new THREE.Vector3(cx, 1.2, cz), levels: [move(goods.near), move(goods.far)] });
    // a tin roof, its ribs drawn as stripes
    add(box(3.1, 0.07, 2.9, 0, 2.45, 0.15), 0x5a6064);
    for (let k = 0; k < 8; k++) add(new THREE.PlaneGeometry(0.16, 2.9).rotateX(-Math.PI / 2).translate(-1.36 + k * 0.389, 2.531, 0.15), 0x7a8084);
    add(cloth(Array.from({ length: 10 }, (_, k) => flap([-1.55 + k * 0.31, 2.46, 1.61], [-1.24 + k * 0.31, 2.46, 1.61], 0.2, stripes[k % 2]))));
    add(box(2.96, 0.5, 0.05, 0, 2.5, 1.55), IRON);
    add(lettered(2.88, 0.45, shopBoard(style % 3), 0, 2.75, 1.588), 0xffffff);
    for (const sx of [-1.1, 1.1]) add(new THREE.BoxGeometry(0.04, 0.04, 0.62).rotateX(-0.72).translate(sx, 2.73, 1.32), IRON);
    lit(box(1.7, 0.04, 0.04, 0, 2.08, 0.9));
    cast(box(2.5, 2.45, 2.1));
    cast(box(3.1, 0.14, 2.9, 0, 2.45, 0.15));
    dim(box(2.5, 2.45, 2.1), color);
    dim(box(2.54, 0.3, 2.14), IRON);
    dim(new THREE.PlaneGeometry(1.94, 1.05).translate(0, 1.605, 1.06), 0x2e3a38); // the opening, and what stands in it
    for (let k = 0; k < 6; k++) dim(new THREE.PlaneGeometry(0.24, 0.3).translate(-0.76 + k * 0.305, 1.34 + (k % 2) * 0.36, 1.07), HEAPS[(k + style) % HEAPS.length]);
    dim(box(2.15, 0.08, 0.42, 0, 1.08, 1.22), WOOD);
    dim(lettered(2.1, 0.656, MENU_BOARD, 0, 0.66, 1.073), 0xffffff);
    dim(cloth(Array.from({ length: 5 }, (_, k) => flap([-1.55 + k * 0.62, 2.46, 1.61], [-0.93 + k * 0.62, 2.46, 1.61], 0.24, stripes[k % 2]))));
    dim(box(2.96, 0.5, 0.05, 0, 2.5, 1.55), IRON);
    dim(lettered(2.88, 0.45, shopBoard(style % 3), 0, 2.75, 1.588), 0xffffff);
    dim(box(3.1, 0.08, 2.9, 0, 2.45, 0.15), 0x6a7074);
    dim(box(2.96, 0.5, 0.05, 0, 2.5, 1.55), SHOPS[style % 3][2]);
    block(1.38, 1.25, 2.85);
  };

  /** Sitters face local +z. */
  const bench = (x, z, turn) => {
    if (!put(x, z, turn, 1)) return;
    city.spots.add({ kind: 'bench', x: at.x + cx, z: at.z + cz, yaw });
    for (const sx of [-0.85, 0.85]) {
      for (const sz of [-0.24, 0.2]) add(box(0.08, 0.45, 0.08, sx, 0, sz), IRON);
      add(box(0.08, 0.05, 0.54, sx, 0.4, -0.02), IRON);
      add(box(0.07, 0.52, 0.06, sx, 0.45, -0.3), IRON);
      add(box(0.09, 0.05, 0.5, sx, 0.66, -0.04), IRON);
    }
    for (let k = 0; k < 3; k++) add(box(1.9, 0.045, 0.13, 0, 0.45, -0.17 + k * 0.17), WOOD);
    for (let k = 0; k < 2; k++) add(box(1.9, 0.13, 0.04, 0, 0.62 + k * 0.18, -0.29), WOOD);
    cast(box(1.9, 0.5, 0.55));
    dim(box(1.9, 0.5, 0.55), WOOD);
    block(0.95, 0.32, 0.95);
  };

  const bollard = (x, z) => {
    if (!put(x, z, 0, 0.2)) return;
    add(tube(0.11, 0.085, 0.86, 7), IRON);
    add(tube(0.096, 0.094, 0.07, 7, 0.7), 0xa8904c);
    add(new THREE.SphereGeometry(0.095, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.86, 0), IRON);
    city.solids.post(at.x + cx, at.z + cz, 0.12, 0.95);
  };

  // four quarters between the walkways: two hold a market, two a paan shop
  let style = seed % STALLS.length;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const inZ = sz < 0 ? 0 : Math.PI; // faces the walkway that runs along x
      const inX = (-sx * Math.PI) / 2;  // faces the walkway that runs along z
      const tidy = (x, z, turn, len) => planter(sx * x, sz * z, turn, len);
      roundPlanter(sx * 14.5, sz * 14.5);
      if (sx * sz < 0) {
        for (const x of [12.5, 18, 23.5]) stall(sx * x, sz * 23.5, inZ, style++);
        for (const z of [14, 18.6]) stall(sx * 24.5, sz * z, inX, style++);
        tidy(8.4, 19.5, Math.PI / 2, 3);
        tidy(19, 8.4, 0, 3);
        bench(sx * 8.6, sz * 16.4, inX);
        bench(sx * 24, sz * 8.6, inZ);
        tree(sx * 28.3, sz * 9.5);
        tree(sx * 9.5, sz * 28.3);
      } else {
        kiosk(sx * 21, sz * 21, Math.atan2(-sx, -sz), seed + (sx > 0 ? 1 : 0));
        tidy(8.4, 23, Math.PI / 2, 3.6);
        tidy(23, 8.4, 0, 3.6);
        tidy(28.2, 19.5, Math.PI / 2, 3);
        tidy(19.5, 28.2, 0, 3);
        bench(sx * 17, sz * 9, inZ);
        bench(sx * 9, sz * 17, inX);
        bench(sx * 26.6, sz * 19.5, inX);
        bench(sx * 19.5, sz * 26.6, inZ);
        tree(sx * 27, sz * 13);
        tree(sx * 13, sz * 27);
        tree(sx * 27, sz * 27);
      }
    }
  }
  // bollards round the edge, open where the walkways meet the street; joggers pass inside, walkers outside
  for (let t = 8.5; t < 34; t += 3) {
    for (const a of [-t, t]) for (const d of [-35.6, 35.6]) { bollard(a, d); bollard(d, a); }
  }

  const near = new THREE.Group();
  const body = new THREE.Mesh(mergeGeometries(parts, false), stuff);
  body.receiveShadow = true;
  near.add(body);
  if (shrubs.length) near.add(instances(shrub, kit.species[0].leaf, shrubs));
  if (crowns.length) near.add(instances(kit.species[0].near, kit.species[0].leaf, crowns));
  if (glow.length) near.add(new THREE.Mesh(mergeGeometries(glow, false), city.lampMat));
  const caster = new THREE.Mesh(mergeGeometries(shade, false), proxy);
  caster.castShadow = true;
  near.add(caster);
  for (const { at: here, levels } of wares) {
    const detail = new THREE.LOD();
    detail.position.copy(here);
    levels.forEach((geometry, level) => {
      const mesh = new THREE.Mesh(geometry.translate(-here.x, -here.y, -here.z), shared.ware);
      mesh.receiveShadow = true;
      detail.addLevel(mesh, level * WARES_FAR, 0.05);
    });
    near.add(ranged(detail));
  }

  const lod = new THREE.LOD();
  lod.position.set(at.x, 0, at.z);
  lod.addLevel(near, 0);
  const plain = mergeGeometries(simple, false);
  for (const [from, shape] of [[FAR, 'near'], [LEAFY, 'mid']]) {
    const level = new THREE.Group().add(new THREE.Mesh(plain, stuff));
    if (crowns.length) level.add(instances(kit.species[0][shape], kit.species[0].leaf, crowns));
    lod.addLevel(level, from, 0.05);
  }
  lod.addLevel(new THREE.Object3D(), GONE, 0.05);
  city.group.add(lod);
  return ranged(lod);
}

/**
 * Furnishes every plaza and square in city.parks and makes it all solid. Call once, after
 * city.buildTraffic(). The levels of detail switch themselves, so there is nothing to update.
 */
export function buildPlazas(city) {
  const shared = {
    kit: treeKit(),
    shrub: shrubGeometry(),
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, map: canvasTexture(...SHEET, drawBoards) }),
    ware: makeWareMaterial(),
    proxy: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), // only the sun sees it
  };
  const spots = city.parks.filter((p) => p.plaza || p.square);
  paintGround(city, spots);
  return spots.map((at, i) => furnish(city, at, shared, 41 + i * 7));
}
