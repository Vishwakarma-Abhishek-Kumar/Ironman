import * as THREE from 'three';
import { mulberry32 } from '../../core/util.js';
import { makeOverlayMaterial } from '../ground.js';
import { speciesOf } from '../vegetation.js';
import { placed } from './kit.js';

// Streets that have been used: dust along the kerbs, mended tar, oil, puddles, leaves, litter, paan
// stains, chalk and rangoli. All of it is one flat square, laid many times over the ground with one
// painted sheet. Which picture a square shows, whether it is mirrored and how strongly it is laid on
// are packed into the height of its matrix, which a flat thing has no other use for.

const S = 1024, MIRROR = 32, EDGE = 40, HALF = 1456;
const TAU = Math.PI * 2;
// each picture: where it is on the sheet, x, y, w, h, and the colour its soft edges run out into
const SHEET = {
  dustA: [0, 0, 512, 128, 0xa88460], dustB: [512, 0, 512, 128, 0xa88460], dustC: [0, 128, 512, 128, 0xa88460],
  crack: [512, 128, 512, 128, 0x211b16],
  skid: [0, 256, 512, 64, 0x1f1b18], trench: [0, 320, 512, 64, 0x5f5245], cricket: [512, 256, 512, 128, 0xc4bba6],
  wet: [0, 384, 256, 256, 0x2e2925], lotus: [256, 384, 256, 256, 0x7a3322], star: [512, 384, 256, 256, 0x7a3322], rings: [768, 384, 256, 256, 0x7a3322],
  hole: [0, 640, 256, 256, 0x3a322a], tar: [256, 640, 256, 256, 0x332e2a], leaves: [512, 640, 256, 256, 0x7a7038], petals: [768, 640, 256, 256, 0xc0b8b0],
  oil: [0, 896, 128, 128, 0x1c1815], paan: [128, 896, 128, 128, 0x7c381c], cups: [256, 896, 128, 128, 0xa89c84], papers: [384, 896, 128, 128, 0xa89c84],
  hopscotch: [512, 896, 256, 128, 0xc4bba6], noParking: [768, 896, 256, 128, 0xb8a888],
};
const NAMES = Object.keys(SHEET), DUSTS = ['dustA', 'dustB', 'dustC'], RANGOLI = ['lotus', 'star', 'rings'];
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

/** Paints one picture, w x h, its corner at 0, 0. Everything dies away before the edge, or a line would show there. */
function pictures(g, rnd) {
  const between = (a, b) => a + rnd() * (b - a), pick = (list) => list[Math.floor(rnd() * list.length)];
  const blob = (x, y, rx, ry, rgb, alpha, turn = 0) => {
    g.save(); g.translate(x, y); g.rotate(turn); g.scale(rx, ry);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    f.addColorStop(0, `rgba(${rgb},${alpha})`); f.addColorStop(0.55, `rgba(${rgb},${alpha * 0.55})`); f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  const oval = (x, y, rx, ry, fill, turn = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, TAU); g.fill(); };
  /** A closed wobbly outline of about rx by ry. */
  const patch = (x, y, rx, ry, rough, fill) => {
    const n = 22, turn = rnd() * TAU, a = between(0.4, 1), pts = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * TAU, r = 1 - rough * (0.5 + 0.35 * Math.sin(t * 2 + turn) * a + 0.3 * Math.sin(t * 3 + turn * 2) + (rnd() - 0.5) * 0.5); pts.push([x + Math.cos(t) * rx * r, y + Math.sin(t) * ry * r]); }
    g.fillStyle = fill; g.beginPath();
    pts.forEach(([px, py], i) => { const [qx, qy] = pts[(i + 1) % n]; g[i ? 'quadraticCurveTo' : 'moveTo'](...(i ? [px, py, (px + qx) / 2, (py + qy) / 2] : [(px + qx) / 2, (py + qy) / 2])); });
    g.closePath(); g.fill();
  };
  const dust = (w, h) => { // drifts: a long low heap, thick here and thin there
    const phase = rnd() * 6, tops = [between(0.1, 0.35), between(0.4, 0.65), between(0.68, 0.9)];
    for (let i = 0; i < 100; i++) {
      const x = between(44, w - 44), u = x / w, thick = Math.max(0.25, ...tops.map((t) => 1 - Math.abs(u - t) * 4.5)) * Math.min(1, u * 6, (1 - u) * 6);
      const y = h / 2 + Math.sin(u * 7 + phase) * 8 + (rnd() + rnd() - 1) * h * 0.3 * thick, ry = between(7, 24) * (0.45 + 0.55 * thick);
      blob(x, y, between(14, 42), Math.min(ry, y - 3, h - 3 - y), pick(['176,138,100', '188,152,112', '158,120,84']), between(0.3, 0.6) * (0.5 + thick * 0.5));
    }
    rub(14, w, h, 22); // swept through here and there
    for (let i = 0; i < 130; i++) { // grit in it
      const u = rnd(), y = h / 2 + (rnd() + rnd() - 1) * h * 0.33;
      oval(20 + u * (w - 40), y, between(0.7, 1.8), between(0.6, 1.2), pick(['rgba(104,78,54,0.5)', 'rgba(184,152,112,0.45)', 'rgba(80,62,46,0.45)']), rnd() * 3);
    }
  };
  const chalk = (alpha, width) => { g.strokeStyle = `rgba(200,192,172,${alpha})`; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; };
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const rub = (n, w, h, size) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) blob(rnd() * w, rnd() * h, between(0.4, 1) * size, between(0.3, 0.8) * size, '0,0,0', between(0.2, 0.75), rnd() * 3); g.globalCompositeOperation = 'source-over'; };
  /** `n` petals of a flower round the middle, from r0 to r1 and w wide. */
  const petals = (n, r0, r1, w, fill, turn = 0) => {
    g.fillStyle = fill;
    for (let k = 0; k < n; k++) {
      g.save(); g.rotate((k / n) * TAU + turn); g.beginPath(); g.moveTo(0, -r0);
      g.bezierCurveTo(w, -r0 - (r1 - r0) * 0.35, w * 0.7, -r0 - (r1 - r0) * 0.75, 0, -r1); g.bezierCurveTo(-w * 0.7, -r0 - (r1 - r0) * 0.75, -w, -r0 - (r1 - r0) * 0.35, 0, -r0);
      g.fill(); g.restore();
    }
  };
  const dots = (n, r, size, fill, turn = 0) => { for (let k = 0; k < n; k++) { const a = (k / n) * TAU + turn; oval(Math.sin(a) * r, -Math.cos(a) * r, size, size, fill); } };
  const disc = (r, fill) => oval(0, 0, r, r, fill);
  const rangoli = (draw) => (w) => { // coloured powder on a round of washed red clay
    g.translate(w / 2, w / 2);
    disc(118, 'rgba(118,50,34,0.35)'); disc(114, 'rgba(118,50,34,0.92)');
    draw();
    g.translate(-w / 2, -w / 2);
    for (let i = 0; i < 60; i++) { const a = rnd() * TAU, r = between(60, 120); oval(128 + Math.sin(a) * r, 128 + Math.cos(a) * r, 1.4, 1.2, pick(['rgba(200,190,168,0.6)', 'rgba(196,132,34,0.6)', 'rgba(160,48,92,0.6)'])); }
    rub(9, w, w, 26);
  };
  const cream = '#bab098', gold = '#bd8224', rose = '#8f2f52', leaf = '#476b36', teal = '#2c6f78', rust = '#b5512a';
  return {
    dustA: dust, dustB: dust, dustC: dust,
    crack(w, h) {
      const walk = (x, y, dir, n, wide) => {
        for (let k = 0, d = dir; k < n && x > 8 && x < w - 8 && y > 8 && y < h - 8; k++) {
          const step = between(7, 15), nx = x + Math.cos(d) * step, ny = y + Math.sin(d) * step;
          g.strokeStyle = 'rgba(33,27,22,0.75)'; g.lineWidth = wide * between(0.6, 1.15) * Math.min(1, 0.35 + (n - k) / 9); g.lineCap = 'round'; line(x, y, nx, ny);
          x = nx; y = ny; d = dir + between(-0.75, 0.75) - (y - h / 2) * 0.006 * Math.cos(dir);
          if (wide > 2 && rnd() < 0.2) walk(x, y, dir + pick([-1, 1]) * between(0.6, 1.2), Math.floor(between(3, 8)), wide * 0.6);
        }
      };
      walk(14, h / 2, 0, 60, 3.4);
    },
    skid(w, h) { // one tyre, braking: a line that begins faintly and ends hard
      const f = g.createLinearGradient(10, 0, w - 14, 0);
      f.addColorStop(0, 'rgba(31,27,24,0)'); f.addColorStop(0.75, 'rgba(31,27,24,0.55)'); f.addColorStop(0.97, 'rgba(31,27,24,0.7)'); f.addColorStop(1, 'rgba(31,27,24,0)');
      g.fillStyle = f;
      for (const y of [14, 23, 32, 41]) { g.beginPath(); g.moveTo(10, y + 5); g.quadraticCurveTo(w / 2, y - 5, w - 14, y); g.lineTo(w - 14, y + 7); g.quadraticCurveTo(w / 2, y + 2, 10, y + 11); g.fill(); }
      rub(16, w, h, 20);
    },
    trench(w, h) { // dug up for a pipe and filled again
      const edge = (y, way) => { for (let x = 8; x < w - 8; x += between(9, 26)) g.lineTo(way > 0 ? x : w - x, y + between(-3, 3)); };
      g.fillStyle = '#4a4038'; g.beginPath(); g.moveTo(6, h / 2); edge(9, 1); g.lineTo(w - 6, h / 2); edge(h - 9, -1); g.fill();
      g.fillStyle = '#6b5c4b'; g.beginPath(); g.moveTo(12, h / 2); edge(16, 1); g.lineTo(w - 12, h / 2); edge(h - 16, -1); g.fill();
      for (let i = 0; i < 26; i++) blob(between(40, w - 40), between(20, 44), between(14, 34), between(5, 12), pick(['126,102,78', '74,64,54']), between(0.2, 0.5));
      for (let i = 0; i < 90; i++) oval(between(14, w - 14), between(17, h - 17), between(1, 2.6), between(0.9, 1.8), pick(['#87745f', '#55493d', '#97866f']), rnd() * 3);
    },
    cricket(w, h) { // the pitch, a crease and three stumps at each end
      chalk(0.85, 3.2); line(20, 26, w - 20, 24); line(22, h - 26, w - 22, h - 24);
      for (const s of [1, -1]) {
        const x = (d) => (s > 0 ? d : w - d);
        line(x(56), 12, x(57), h - 12); line(x(24), 22, x(24), h - 22);
        for (const y of [-9, 0, 9]) line(x(20), h / 2 + y, x(40), h / 2 + y);
        line(x(40), h / 2 - 11, x(40), h / 2 + 11);
      }
      rub(26, w, h, 26);
    },
    wet(w) {
      patch(128, 128, 112, 106, 0.5, 'rgba(46,41,37,0.34)'); patch(126, 130, 96, 90, 0.5, 'rgba(40,36,33,0.72)');
      g.save(); g.globalCompositeOperation = 'source-atop'; // the evening sky, dully, in the deepest of it
      blob(108, 112, 74, 34, '150,136,134', 0.75, -0.3); blob(156, 158, 44, 17, '160,146,142', 0.65, -0.2);
      g.restore();
      for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = between(98, 116); oval(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, between(2, 5), between(2, 4), 'rgba(46,41,37,0.55)'); }
    },
    lotus: rangoli(() => { petals(16, 60, 110, 13, cream); petals(8, 34, 98, 25, rose); petals(8, 36, 90, 17, gold); petals(8, 20, 66, 17, cream, TAU / 16); petals(8, 18, 58, 12, leaf, TAU / 16); disc(24, rust); disc(17, gold); dots(8, 104, 4.5, gold, TAU / 16); disc(7, cream); }),
    star: rangoli(() => {
      g.lineWidth = 5; g.lineJoin = 'round';
      for (const [turn, colour] of [[0, cream], [TAU / 16, gold]]) for (let k = 0; k < 2; k++) { g.save(); g.rotate(turn + k * TAU / 8); g.strokeStyle = colour; g.strokeRect(-70, -70, 140, 140); g.restore(); }
      disc(62, teal); petals(8, 12, 58, 15, cream); petals(8, 14, 50, 9, rust); dots(16, 106, 3.6, cream); dots(8, 82, 5, rose, TAU / 16); disc(13, gold);
    }),
    rings: rangoli(() => { disc(108, gold); dots(26, 101, 9, rust); disc(88, cream); disc(82, leaf); petals(12, 30, 80, 15, cream); petals(12, 34, 72, 9, rose); disc(40, gold); dots(12, 34, 6, rust); disc(24, rose); petals(6, 3, 21, 7, cream); }),
    hole(w) { // the tar has broken away: a pale broken lip, a dark side, grit at the bottom
      patch(128, 128, 112, 100, 0.55, 'rgba(66,57,48,0.55)');
      const seed = rnd; let k = 0; const same = Array.from({ length: 24 }, () => seed());
      rnd = () => same[k++ % 24];
      patch(128, 128, 88, 76, 0.5, '#2a241f'); k = 0; patch(130, 134, 78, 65, 0.5, '#5a5044');
      rnd = seed;
      for (let i = 0; i < 80; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()); oval(130 + Math.cos(a) * r * (i < 50 ? 50 : 104), 134 + Math.sin(a) * r * (i < 50 ? 42 : 90), between(1.4, 4), between(1.2, 3), pick(['#746a5c', '#85796a', '#40382f']), rnd() * 3); }
      blob(120, 140, 38, 26, '122,106,88', 0.5);
    },
    tar(w) { // a mend, squared off by eye and rolled flat
      const n = () => between(-7, 7), c = [[22 + n(), 24 + n()], [130, 18 + n()], [234 + n(), 26 + n()], [236 + n(), 130], [230 + n(), 232 + n()], [120, 236 + n()], [26 + n(), 228 + n()], [18 + n(), 120]];
      const shape = () => { g.beginPath(); c.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); };
      shape(); g.fillStyle = 'rgba(56,50,45,0.9)'; g.fill(); g.strokeStyle = '#292420'; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke();
      for (let i = 0; i < 9; i++) blob(between(60, w - 60), between(60, w - 60), between(20, 46), between(14, 36), pick(['40,35,31', '84,74,63']), 0.3);
    },
    leaves() {
      for (let i = 0; i < 62; i++) {
        const a = rnd() * TAU, r = 108 * rnd() ** 0.7, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, s = between(5.5, 9.5), turn = rnd() * TAU;
        oval(x, y, s, s * 0.5, pick(['#6f7a35', '#85803a', '#a07c34', '#8a5e2c', '#5b6a30', '#a8903f']), turn);
        g.strokeStyle = 'rgba(60,48,26,0.6)'; g.lineWidth = 1; line(x - Math.cos(turn) * s, y - Math.sin(turn) * s, x + Math.cos(turn) * s, y + Math.sin(turn) * s);
      }
    },
    petals() { // pale: each square gives them its own colour
      for (let i = 0; i < 120; i++) {
        const a = rnd() * TAU, r = 112 * rnd() ** 0.75;
        oval(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, between(3, 5.5), between(2.2, 3.6), pick(['#cfc6be', '#b8b0a8', '#a39b94', '#d2c4b8']), rnd() * 3);
      }
    },
    oil() { patch(64, 64, 50, 46, 0.6, 'rgba(28,24,21,0.35)'); patch(62, 66, 34, 30, 0.6, 'rgba(26,22,19,0.6)'); for (let i = 0; i < 12; i++) oval(between(16, 112), between(16, 112), between(1.5, 5), between(1.5, 4), 'rgba(28,24,21,0.55)'); },
    paan() {
      patch(60, 64, 24, 19, 0.6, 'rgba(122,54,26,0.55)');
      for (let i = 0; i < 38; i++) { const a = between(-0.9, 0.9), r = between(14, 54) * (rnd() < 0.25 ? -0.6 : 1); oval(60 + Math.cos(a) * r, 64 + Math.sin(a) * r, between(1.2, 4.5), between(1, 2.6), 'rgba(126,56,28,0.55)', a); }
    },
    cups() { // two paper cups on their sides, a broken clay one, a wrapper
      const cup = (x, y, turn, body, band) => { g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = body; g.beginPath(); g.moveTo(-8, -6); g.lineTo(9, -9); g.lineTo(9, 9); g.lineTo(-8, 6); g.fill(); g.fillStyle = band; g.fillRect(-3, -7.4, 6, 14.8); oval(9, 0, 3.4, 9, '#5d5142'); g.restore(); };
      cup(36, 40, 0.6, '#c6bca4', '#a8402c'); cup(88, 30, 2.5, '#bfb59d', '#3c6f78'); cup(72, 92, 4.2, '#a05a34', '#8a4a2a');
      g.fillStyle = '#b57f1f'; g.fillRect(28, 84, 17, 10); g.fillStyle = '#8c2a22'; g.fillRect(33, 84, 6, 10);
      for (let i = 0; i < 9; i++) oval(between(14, 114), between(14, 114), 2, 1.5, '#a8543a');
    },
    papers() { // a sheet of newspaper, a leaf plate, wrappers
      g.save(); g.translate(44, 44); g.rotate(0.4); g.fillStyle = '#b5ab94'; g.beginPath(); g.moveTo(-22, -15); g.lineTo(20, -18); g.lineTo(24, 13); g.lineTo(4, 17); g.lineTo(-20, 14); g.fill(); g.fillStyle = '#6e675a'; for (let y = -11; y < 10; y += 4) { g.fillRect(-17, y, 15, 1.6); g.fillRect(2, y, 16, 1.6); } g.restore();
      oval(92, 82, 17, 15, '#7b7a3c'); oval(92, 82, 11, 9.5, '#8f8a49');
      g.save(); g.translate(40, 98); g.rotate(-0.5); g.fillStyle = '#2f6a72'; g.fillRect(-9, -5, 18, 10); g.fillStyle = '#c0a040'; g.fillRect(-9, -1, 18, 3); g.restore();
      g.fillStyle = '#9c3a2c'; g.fillRect(96, 26, 11, 7);
    },
    hopscotch(w, h) {
      chalk(0.9, 3); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 22px Arial, sans-serif';
      const cell = (x, y, text) => { g.strokeRect(x, y, 34, 34); g.fillStyle = 'rgba(200,192,172,0.9)'; g.save(); g.translate(x + 17, y + 17); g.rotate(Math.PI / 2); g.fillText(text, 0, 1); g.restore(); };
      cell(14, 47, '१'); cell(48, 47, '२'); cell(82, 30, '३'); cell(82, 64, '४'); cell(116, 47, '५'); cell(150, 30, '६'); cell(150, 64, '७');
      g.beginPath(); g.arc(184, h / 2, 34, -Math.PI / 2, Math.PI / 2); g.closePath(); g.stroke();
      rub(12, w, h, 18);
    },
    noParking(w, h) { // stencilled by a shopkeeper, and driven over since
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(190,176,144,0.85)';
      g.font = 'bold 48px "Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif'; g.fillText('नो पार्किंग', w / 2, 42);
      g.font = 'bold 36px Arial, sans-serif'; g.fillText('NO PARKING', w / 2, 94);
      rub(34, w, h, 24);
    },
  };
}

function sheet() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true }), art = pictures(g, mulberry32(2024));
  for (const [name, [x, y, w, h]] of Object.entries(SHEET)) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); art[name](w, h); g.restore(); }
  // where nothing is painted a canvas is black, and that would creep into every soft edge from afar
  const { data } = g.getImageData(0, 0, S, S), all = new Uint32Array(data.buffer);
  for (const [x, y, w, h, base] of Object.values(SHEET)) {
    const under = (0xff & (base >> 16)) | (base & 0xff00) | ((base & 0xff) << 16);
    for (let j = y; j < y + h; j++) for (let i = j * S + x, end = i + w; i < end; i++) if (all[i] >>> 24 < 10) all[i] = (all[i] & 0xff000000) | under;
  }
  const map = new THREE.DataTexture(data, S, S);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  return map;
}

/** The street's own grain over the sheet, so that what lies on the ground looks part of it. */
function material() {
  const mat = makeOverlayMaterial(sheet(), { strength: 0.5 }), grained = mat.onBeforeCompile;
  Object.assign(mat, { transparent: true, depthWrite: false, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const cells = { value: Object.values(SHEET).map(([x, y, w, h]) => new THREE.Vector4((x + 1) / S, (y + 1) / S, (w - 2) / S, (h - 2) / S)) };
  mat.onBeforeCompile = (shader) => {
    grained(shader);
    shader.uniforms.uCells = cells;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uCells[${NAMES.length}];\nvarying float vLaid;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_INSTANCING
float code = instanceMatrix[1].y * 100.0, which = floor(code) - 1.0;
vLaid = fract(code);
float flip = step(${MIRROR}.0, which);
vec4 cell = uCells[int(which - flip * ${MIRROR}.0 + 0.5)];
vMapUv = cell.xy + vec2(mix(uv.x, 1.0 - uv.x, flip), 1.0 - uv.y) * cell.zw;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLaid;')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vLaid;\n#include <alphatest_fragment>');
  };
  mat.customProgramCacheKey = () => 'bazaar-ground';
  return mat;
}

export function ground(plan) {
  /*TMP*/ const cal = () => { const a = performance.now(); let x = 0; for (let i = 0; i < 1e8; i++) x = (x + i * 7) | 0; return Math.round(performance.now() - a) + (x === 5 ? 1 : 0); }; const c0 = cal(), T0 = performance.now(); let calls = 0, tris = 0, best = 0;
  const { city } = plan, rng = plan.rng(4711);
  const rand = (a, b) => a + rng() * (b - a), pick = (list) => list[Math.floor(rng() * list.length)];
  const wide = [], small = []; // what is still seen from up high, and what only matters near by
  const tints = new Map(), tint = (n) => tints.get(n) || tints.set(n, new THREE.Color(n)).get(n);
  /** Lays `name`, w along by d across, at p; `laid` from 0 to 1 is how strongly. */
  const lay = (list, name, p, yaw, w, d, laid = 1, colour = 0xffffff, mirror = rng() < 0.5) => {
    const cell = NAMES.indexOf(name) + 1 + (mirror ? MIRROR : 0), m = placed(p.x, 0.012, p.z, yaw, w, 1, d);
    m.elements[5] = (cell + 0.01 + 0.98 * Math.min(1, laid)) / 100;
    list.push({ x: p.x, z: p.z, matrix: m, color: tint(colour) });
  };
  const EARTH = [0xffffff, 0xf0dcc8, 0xffeed8, 0xe4d4c4], any = () => rng() * TAU, half = () => (rng() < 0.5 ? Math.PI : 0);
  const clear = () => (rng() < 0.6 ? rand(-6, 6) : pick([-1, 1]) * rand(23, 27)); // where no SLOW is painted on the road
  const rubbish = (p, n) => { for (; n > 0; n--) { const s = rand(0.8, 1.25); lay(small, pick(['cups', 'cups', 'papers']), { x: p.x + rand(-1, 1), z: p.z + rand(-1, 1) }, any(), s, s, 1, pick([0xffffff, 0xe0d8cc, 0xcfc8bc])); } };

  for (const side of plan.sides) {
    const { at, face, market, old, harbour, metro } = side, town = side.kind === 'town';
    const outer = Math.hypot(side.cx, side.cz) > 1000, busy = market ? 1 : harbour || outer ? 0.2 : old ? 0.7 : 0.4, dusty = old || market ? rand(0.6, 1) : rand(0.4, 0.85);
    const down = face + Math.PI / 2; // the way a car stands
    // --- the road: worn lengths, mends, trenches, holes
    if (!outer || rng() < 0.4) lay(wide, pick(DUSTS), at(rand(-30, 30), pick([3.4, 8.6]) + rand(-0.8, 0.8)), face + half(), rand(14, 34), rand(4, 6), rand(0.2, 0.42), pick([0x3c3a38, 0x464340]));
    if (rng() < 0.55) lay(wide, 'tar', rng() < 0.5 ? at(clear(), rand(1.8, 4)) : at(rand(-27, 27), rand(7.8, 9.6)), face + half() + rand(-0.03, 0.03), rand(1.6, 6.5), rand(1.3, 3), rand(0.6, 0.95), pick([0xffffff, 0xd8d2cc, 0xffeedd]));
    if (rng() < 0.2) lay(wide, 'trench', at(clear(), 5.75), down + rand(-0.06, 0.06), 10.4, rand(0.9, 1.4), rand(0.7, 0.95), pick(EARTH)); // from the kerb to the island
    else if (rng() < 0.2) lay(wide, 'trench', at(rand(-14, 14), rand(1, 1.7)), face + half(), rand(18, 34), rand(0.9, 1.3), rand(0.7, 0.95), pick(EARTH));
    if (rng() < 0.2 + busy * 0.25) { const s = rand(0.9, 2), p = at(rand(-29, 29), rand(1.4, 9.5)); lay(wide, 'hole', p, any(), s * rand(1, 1.4), s, 1, pick(EARTH)); }
    if (rng() < (outer ? 0.2 : 0.6)) lay(small, 'crack', at(rand(-28, 28), rand(1, 10)), face + rand(-0.4, 0.4) + (rng() < 0.3 ? Math.PI / 2 : 0), rand(5, 9), rand(1.2, 2.2), 0.9);
    // --- dust, in drifts along the kerb with bare lengths between, thickest where the corners slow it
    for (let t = -40 + rand(0, 6); t < 36;) {
      const long = rand(8, 22) * (outer ? 1.8 : 1), o = rand(-0.1, 0.7);
      if (rng() < (old || market ? 0.62 : 0.5) + dusty * 0.35) lay(wide, pick(DUSTS), at(t + long / 2, o), face + half() + rand(-0.02, 0.02), long, rand(2.2, 4.6), dusty * rand(0.75, 1.2), pick(EARTH));
      t += long * rand(0.6, 1.05);
    }
    if (rng() < (outer ? 0.35 : 0.75)) lay(wide, pick(DUSTS), at(EDGE - 0.6, 0.6), face + Math.PI / 4, rand(6, 11), rand(3, 5.5), dusty, pick(EARTH));
    if (town && (market || rng() < (outer ? 0.2 : 0.55))) lay(wide, pick(DUSTS), at(rand(-22, 22), -3.7), face + half(), rand(14, 28), rand(1, 1.8), dusty * 0.8, pick(EARTH)); // against the walls
    if (market || old) for (let k = 0; k < 2; k++) lay(small, pick(DUSTS), at(rand(-30, 30), rand(-3.2, -1.2)), face + half(), rand(6, 13), rand(1.6, 3), rand(0.4, 0.7), pick([0x6a625c, 0x7c6c5c])); // trodden dirt on the pavement
    // --- where wheels stop
    if (rng() < (outer ? 0.2 : 0.7)) { const p = at(rand(-29, -21), pick([3.4, 8.6]) + rand(-0.3, 0.3)); lay(small, 'oil', p, any(), rand(0.9, 1.9), rand(0.7, 1.5), rand(0.6, 1)); }
    if (rng() < (outer ? 0.1 : 0.4)) { const t = rand(-26, -20), o = pick([3.4, 8.6]) + rand(-0.6, 0.6), turn = face + rand(-0.05, 0.05), long = rand(5, 9), laid = rand(0.5, 0.9); for (const s of [-0.72, 0.72]) lay(small, 'skid', at(t, o + s), turn, long * rand(0.85, 1), 0.36, laid, 0xffffff, false); }
    // --- what people leave
    for (let k = Math.round(busy * rand(1, 8)); k > 0; k--) rubbish(at(rand(-33, 33), pick([0.35, 0.5, -0.9, -3.6])), rng() < 0.3 ? 2 : 1);
    if (town) for (const t of [-35.2, 35.2]) if (rng() < busy * 0.8) { const s = rand(0.6, 1.1); lay(small, 'paan', at(t + rand(-0.4, 0.4), rand(-4, -3.6)), any(), s, s * rand(0.7, 1), rand(0.7, 1)); }
    if (town && !market && !metro && rng() < 0.07) lay(wide, 'noParking', at(clear(), 1.9), face, 3.4, 1.7, 0.9, 0xffffff, false);
    if (town && !market && rng() < 0.05) lay(wide, 'hopscotch', at(rand(-20, 20), -2.4), face, 3.6, 1.8, 0.95, 0xffffff, false);
  }


  // rangoli before the house doors, which are in the middle of their walls
  for (const w of plan.walls) {
    if (rng() > (w.market ? 0.5 : 0.07) || w.road > 16.6) continue;
    const s = rand(1.25, 1.9), out = 0.5 + s / 2;
    lay(small, pick(RANGOLI), { x: w.x + w.nx * out + w.nz * rand(-0.3, 0.3), z: w.z + w.nz * out + w.nx * rand(-0.3, 0.3) }, any(), s, s, rand(0.8, 1), pick([0xffffff, 0xf0e4d8, 0xdcd4d8]));
  }
  // under the trees: pink ones drop petals, the others leaves (those in the parks stand on lawns of their own)
  for (const [x, z, size] of city.treeSpots) {
    const kind = speciesOf(x, z), cx = Math.floor((x + HALF) / 104) * 104 - HALF + 52, cz = Math.floor((z + HALF) / 104) * 104 - HALF + 52;
    if (kind > 1 || (Math.hypot(x, z) > 1000 && rng() < 0.6) || (Math.max(Math.abs(x - cx), Math.abs(z - cz)) < 36 && city.blockKind(cx, cz) === 'park')) continue;
    const s = rand(3, 4.6) * size, p = { x: x + rand(-0.8, 0.8), z: z + rand(-0.8, 0.8) };
    lay(small, kind ? 'petals' : 'leaves', p, any(), s, s, 1, kind ? pick([0xc8407c, 0xb83878, 0xd86090]) : pick([0xffffff, 0xe8dcc0, 0xf0d8b0]));
  }
  // engines drip, and flower and fruit sellers splash their goods
  for (const c of city.parked.cars) if (rng() < 0.22) lay(small, 'oil', { x: c.x + rand(-0.7, 0.7), z: c.z + rand(-0.7, 0.7) }, any(), rand(0.8, 1.5), rand(0.7, 1.2), rand(0.6, 1));
  for (const c of city.hawkers.carts) {
    const dice = rng(), by = (o) => ({ x: c.x - c.nx * o + rand(-0.8, 0.8) * Math.abs(c.nz), z: c.z - c.nz * o + rand(-0.8, 0.8) * Math.abs(c.nx) });
    if (dice < 0.3) { const s = rand(1.7, 3); lay(small, 'wet', by(-0.5), any(), s, s * rand(0.7, 1), rand(0.75, 1)); }
    else if (dice < 0.5) { const s = rand(1.6, 2.6); lay(small, 'petals', by(0.2), any(), s, s, 1, pick([0xe09a30, 0xd07820, 0xb84038])); }
    else if (dice < 0.75) rubbish(by(0.9), 2);
  }
  for (const h of city.street.items.hydrant) if (rng() < 0.2) { const s = rand(1.8, 3); lay(small, 'wet', h, any(), s, s * 0.8, rand(0.7, 1)); }
  // tea stalls come and go with the player, but always to the same corners: see StreetLife.make()
  const quiet = [];
  for (let i = 0; i < 28; i++) for (let j = 0; j < 28; j++) {
    const cx = -HALF + 52 + i * 104, cz = -HALF + 52 + j * 104;
    if (city.blockKind(cx, cz) !== 'town') continue;
    const dice = mulberry32((i * 92821) ^ (j * 68917) ^ 1301), first = Math.floor(dice() * 4);
    if (dice() < 0.3) {
      const [nx, nz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][first], at = (t, o) => ({ x: cx + nx * (EDGE + o) - nz * t, z: cz + nz * (EDGE + o) + nx * t });
      lay(small, 'wet', at(-30.2, 0.3), Math.atan2(nx, nz), rand(2.6, 3.4), rand(1.6, 2.2), 1);
      rubbish(at(-28.4, 0.2), 2);
    }
    if (rng() < 0.5 && [[0, 0], [0, 9], [0, -9], [2, 5], [-2, -5]].every(([a, b]) => plan.free(cx + a, cz + b, 1.6))) quiet.push({ x: cx, z: cz });
  }
  // a cricket pitch chalked in a courtyard, between its two trees
  for (const p of quiet) lay(wide, 'cricket', { x: p.x + rand(-1.2, 1.2), z: p.z + rand(-2, 2) }, Math.PI / 2 + rand(-0.12, 0.12), rand(15, 18), rand(3.4, 4), 1);

  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat = material();
  for (const [items, to, size] of [[wide, 640, 416], [small, 130, 208]]) {
    const { group } = plan.scatter(items, [{ geometry, material: mat, to }], size);
    // shaded like the street itself, but casting nothing; and laid before the soft shadows of people and cars
    for (const m of group.children) { m.receiveShadow = true; m.renderOrder = -1; m.onBeforeRender = () => { calls++; tris += m.count * 2; }; }
  }
  const took = Math.round(performance.now() - T0); console.warn('TOOK', took, 'cal', c0, cal(), wide.length, small.length); plan.moves(() => { if (calls * 1e6 + tris > best) { best = calls * 1e6 + tris; console.warn('most', calls, tris); } calls = tris = 0; });
  const N = {}; for (const it of [...wide, ...small]) { const n = NAMES[(Math.floor(it.matrix.elements[5] * 100) - 1) % 32]; const d = Math.hypot(it.x, it.z + 200); if (!N[n] || d < N[n][0]) N[n] = [d, it.x.toFixed(1), it.z.toFixed(1)]; }
  console.warn('near', ['paan','hole','noParking','hopscotch','wet','petals','skid','cricket'].map((n) => n + ' ' + N[n].slice(1)).join('; '));
}
