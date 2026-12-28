import * as THREE from 'three';
import { mulberry32 } from '../../core/util.js';
import { LEAN } from '../lean.js';
import { Tiled } from '../tiles.js';
import { balconyAt, canvasTexture, coatOf, toneFaces, windowOf } from '../facade.js';

// What has gathered on the walls over the years: painted advertisements, posters, signs hung out over the
// pavement, air conditioners and what they drip, cables, pipes, and cloth out of the windows. All of it is one
// box, drawn many times over; its colour also says which picture of the sheet is on its front and back.

const STOREY = 3.9; // as in buildings.js: storey k starts at 1 + 3.9 k
const SHEET = 1024;
const FACE = '"Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", "Arial Narrow", Arial, sans-serif';
const CREAM = '#d3c7a8', INK = '#22201d', RED = '#a3281f', GOLD = '#d49a2c', TEAL = '#1d5f5c', BLUE = '#24457a', GREEN = '#2c6638', ROSE = '#94355a';

// ---------------------------------------------------------------------------------------------
// The painted sheet

/** Lettering in the middle of (x, y), no wider than `wide`. */
function text(g, words, x, y, size, wide, fill, edge, weight = 'bold') {
  g.font = `${weight} ${size}px ${FACE}`;
  const fit = Math.min(1, wide / g.measureText(words).width);
  g.save(); g.translate(x, y); g.scale(fit, fit);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (edge) { g.lineJoin = 'round'; g.lineWidth = size * 0.16; g.strokeStyle = edge; g.strokeText(words, 0, 0); }
  g.fillStyle = fill; g.fillText(words, 0, 0);
  g.restore();
}
const fill = (g, hex, ...r) => { g.fillStyle = hex; g.fillRect(...r); };
const disc = (g, hex, x, y, r, ry = r) => { g.fillStyle = hex; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); };
const shape = (g, hex, ...p) => { g.fillStyle = hex; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const frame = (g, hex, w, h, by, thick) => { g.strokeStyle = hex; g.lineWidth = thick; g.strokeRect(by, by, w - by * 2, h - by * 2); };
const rays = (g, hex, x, y, n, r) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = a + Math.PI / n; shape(g, hex, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(b) * r, y + Math.sin(b) * r); } };
const under = (g, w) => { const s = g.createLinearGradient(0, 0, 0, 34); s.addColorStop(0, 'rgba(30,20,14,.5)'); s.addColorStop(1, 'rgba(30,20,14,0)'); g.fillStyle = s; g.fillRect(0, 0, w, 34); }; // the shade of what is over it

/** A head and shoulders for a film poster. */
function star(g, x, y, r, coat, hair, more) {
  shape(g, coat, x - r * 1.9, y + r * 3.4, x - r * 1.5, y + r * 1.5, x, y + r * 0.9, x + r * 1.5, y + r * 1.5, x + r * 1.9, y + r * 3.4);
  disc(g, hair, x, y - r * 0.2, r * 1.12, r * 1.2);
  disc(g, '#a8683f', x, y + r * 0.12, r * 0.86, r * 1.05);
  shape(g, hair, x - r * 0.95, y - r * 0.25, x - r * 0.4, y - r * 1.1, x + r * 0.6, y - r * 1.1, x + r * 0.95, y - r * 0.25, x + r * 0.2, y - r * 0.5);
  more?.();
}

/** A sign hung out from the wall: its word in Hindi across the top and in English down it. */
const hung = (hindi, word, ground, ink, band) => (g, w, h) => {
  fill(g, ground, 0, 0, w, h);
  fill(g, band, 0, 0, w, 58);
  text(g, hindi, w / 2, 31, 34, w - 12, CREAM);
  const step = (h - 74) / word.length;
  [...word].forEach((c, i) => text(g, c, w / 2, 68 + step * (i + 0.5), Math.min(38, step * 1.12), w - 20, ink));
  frame(g, ink, w, h, 4, 3);
};
const film = (ground, hindi, english, ink, draw) => (g, w, h) => {
  fill(g, ground, 0, 0, w, h); draw(g, w, h);
  fill(g, INK, 0, h - 17, w, 17); text(g, english, w / 2, h - 8, 12, w - 10, CREAM);
  text(g, hindi, w / 2, h - 35, 27, w - 10, ink, INK);
  frame(g, CREAM, w, h, 1, 3);
};
const notice = (ground, ink, ...lines) => (g, w, h) => {
  fill(g, ground, 0, 0, w, h); fill(g, ink, 0, 0, w, 8); frame(g, ink, w, h, 3, 2);
  lines.forEach(([words, size], i) => text(g, words, w / 2, 26 + (h - 38) * ((i + 0.5) / lines.length), size, w - 14, ink));
};
/** Cloth over a sill, in folds, its foot uneven; white, for its colour is given to each piece. */
const cloth = (paint) => (g, w, h) => {
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w - 3, h - 14);
  g.bezierCurveTo(w * 0.8, h + 2, w * 0.66, h - 20, w * 0.5, h - 7); g.bezierCurveTo(w * 0.3, h + 4, w * 0.2, h - 22, 3, h - 10); g.closePath(); g.clip();
  fill(g, '#fff', 0, 0, w, h); paint(g, w, h);
  for (const [x, k] of [[0.18, 0.2], [0.42, 0.13], [0.7, 0.22], [0.9, 0.12]]) shape(g, `rgba(40,24,30,${k})`, w * x - 1, 0, w * x + 3, 0, w * x + 9, h, w * x - 6, h);
};

/** [name, x, y, w, h, draw(g, w, h)] */
const CELLS = [
  ['blank', 972, 742, 40, 40, (g, w, h) => fill(g, '#fff', 0, 0, w, h)],
  ['tea', 0, 0, 512, 224, (g, w, h) => {
    fill(g, '#1f5a3c', 0, 0, w, h); fill(g, GOLD, 0, 172, w, 52);
    disc(g, '#b84a22', 415, 92, 74);
    shape(g, CREAM, 366, 74, 464, 74, 446, 136, 384, 136); disc(g, CREAM, 415, 74, 49, 11); disc(g, '#7a3d18', 415, 74, 41, 7);
    g.strokeStyle = CREAM; g.lineWidth = 9; g.beginPath(); g.arc(466, 98, 17, -1.4, 1.7); g.stroke();
    g.lineWidth = 5; for (const x of [398, 418, 438]) { g.beginPath(); g.moveTo(x, 58); g.bezierCurveTo(x - 14, 44, x + 14, 38, x, 22); g.stroke(); }
    text(g, 'सोनचिरी चाय', 176, 66, 74, 318, '#dcb04a', '#12331f'); text(g, 'SONCHIRI CHAI', 176, 134, 42, 310, CREAM);
    text(g, 'हर घूँट में ताज़गी', w / 2, 198, 38, 460, '#5a1a12'); under(g, w);
  }],
  ['cola', 512, 0, 512, 224, (g, w, h) => {
    fill(g, '#a62a20', 0, 0, w, h);
    g.fillStyle = '#c9871f'; g.beginPath(); g.moveTo(0, 224); g.lineTo(0, 180); g.bezierCurveTo(150, 120, 330, 220, 512, 132); g.lineTo(512, 224); g.fill();
    disc(g, '#cdb27a', 84, 108, 78);
    shape(g, '#4a2016', 70, 34, 98, 34, 100, 74, 116, 100, 116, 188, 52, 188, 52, 100, 68, 74); fill(g, CREAM, 52, 116, 64, 38); text(g, 'कोला', 84, 135, 24, 56, RED); fill(g, GOLD, 68, 24, 32, 13);
    text(g, 'फटाफट कोला', 336, 66, 70, 324, CREAM, '#571610'); text(g, 'FATAFAT COLA', 336, 126, 40, 310, '#e0b452', '#571610');
    text(g, 'गला तर, दिन बेहतर', 326, 190, 34, 340, '#40120c'); under(g, w);
  }],
  ['circus', 0, 224, 512, 224, (g, w, h) => {
    fill(g, '#27406e', 0, 0, w, h); rays(g, '#35548a', 392, 150, 14, 420);
    for (let i = 0; i < 8; i++) shape(g, i % 2 ? CREAM : '#b3392a', 392, 44, 286 + i * 26.5, 132, 312.5 + i * 26.5, 132);
    for (let i = 0; i < 6; i++) fill(g, i % 2 ? '#b3392a' : CREAM, 302 + i * 30, 132, 30, 66);
    shape(g, INK, 374, 198, 392, 142, 410, 198); fill(g, GOLD, 390, 22, 4, 24); shape(g, GOLD, 394, 20, 420, 28, 394, 36);
    for (let i = 0; i < 9; i++) disc(g, i % 2 ? GOLD : '#c55a7c', 292 + i * 25, 136, 7);
    text(g, 'तूफ़ानी सर्कस', 146, 66, 62, 266, '#e0b04a', '#14233f'); text(g, 'TOOFANI CIRCUS', 146, 122, 36, 262, CREAM);
    fill(g, '#b3392a', 14, 154, 250, 48); text(g, 'रोज़ 3 शो · DAILY', 139, 180, 30, 236, CREAM); under(g, w);
  }],
  ['soap', 512, 224, 512, 224, (g, w, h) => {
    fill(g, '#cdbf9c', 0, 0, w, h); fill(g, '#2f7d84', 0, 0, w, 126);
    for (const [x, y, r] of [[330, 40, 13], [492, 34, 16], [360, 176, 11], [470, 190, 15], [318, 100, 8]]) { disc(g, '#b9d0cc', x, y, r); disc(g, '#8fb8b6', x + 2, y + 2, r * 0.7); }
    g.save(); g.translate(414, 116); g.rotate(-0.16); g.fillStyle = '#7e2a4c'; g.beginPath(); g.roundRect(-74, -42, 148, 90, 18); g.fill(); g.fillStyle = '#c0567c'; g.beginPath(); g.roundRect(-74, -48, 148, 82, 18); g.fill(); text(g, 'झिलमिल', 0, -10, 40, 124, CREAM); g.restore();
    text(g, 'झिलमिल साबुन', 164, 48, 62, 300, '#d9c894', '#184a50'); text(g, 'JHILMIL SOAP', 164, 98, 34, 280, CREAM);
    text(g, 'कपड़े चमकें, घर महके', 166, 174, 40, 300, '#7e2a4c'); under(g, w);
  }],
  ['cement', 0, 448, 512, 88, (g, w, h) => {
    fill(g, '#c79a30', 0, 0, w, h); frame(g, '#6e1d14', w, h, 5, 4);
    shape(g, '#6e1d14', 20, 74, 20, 40, 32, 40, 32, 28, 44, 28, 44, 40, 58, 40, 58, 22, 74, 22, 74, 40, 88, 40, 88, 28, 100, 28, 100, 74); disc(g, '#c79a30', 60, 72, 10, 18);
    text(g, 'महादुर्ग सीमेंट', 222, 47, 52, 220, '#6e1d14'); text(g, 'MAHADURG CEMENT', 420, 31, 26, 164, INK); text(g, 'पीढ़ियों की मज़बूती', 420, 62, 24, 164, '#6e1d14');
  }],
  ['coaching', 512, 448, 512, 88, (g, w, h) => {
    fill(g, '#cfc4a6', 0, 0, w, h); fill(g, BLUE, 0, 0, 336, h); fill(g, RED, 0, h - 8, w, 8);
    text(g, 'शिखर-पथ कोचिंग', 170, 28, 40, 316, '#dcb04a'); text(g, 'SHIKHAR-PATH COACHING', 170, 62, 26, 312, CREAM);
    text(g, 'गणित · विज्ञान', 424, 25, 28, 160, RED); text(g, 'कक्षा 6 से 12', 424, 58, 30, 160, BLUE);
  }],
  ['paint', 0, 536, 512, 88, (g, w, h) => {
    [RED, '#c4742a', GOLD, GREEN, TEAL, BLUE, ROSE].forEach((c, i) => { fill(g, c, i * 74, 0, 74, h); });
    g.fillStyle = CREAM; g.beginPath(); g.roundRect(84, 9, 344, 70, 10); g.fill();
    text(g, 'बहार-ए-रंग पेंट', 256, 32, 40, 324, ROSE); text(g, 'BAHAR-E-RANG PAINTS', 256, 64, 23, 300, INK);
  }],
  ['masala', 512, 536, 512, 88, (g, w, h) => {
    fill(g, '#8f2a1c', 0, 0, w, h); frame(g, GOLD, w, h, 5, 4);
    for (const [x, c] of [[48, '#c9761f'], [98, '#a8361c'], [464, '#8a6a2a']]) { disc(g, '#4c140d', x, 62, 25, 9); shape(g, c, x - 21, 60, x, 24, x + 21, 60); disc(g, c, x, 60, 21, 6); }
    text(g, 'दादी का मसाला', 284, 33, 46, 290, '#dcb04a'); text(g, 'DADI KA MASALA', 284, 68, 25, 280, CREAM);
  }],
  ['hotel', 0, 628, 84, 252, hung('होटल', 'HOTEL', '#8c2620', '#dcb458', '#4c1512')],
  ['clinic', 88, 628, 84, 252, hung('क्लिनिक', 'CLINIC', CREAM, '#8c2620', '#2c6638')],
  ['optical', 176, 628, 84, 252, hung('चश्मा', 'OPTICAL', '#1f4a6e', CREAM, '#152c48')],
  ['lodge', 264, 628, 84, 252, hung('लॉज', 'LODGE', '#c9942e', '#54170f', '#54170f')],
  ['mobile', 352, 628, 84, 252, hung('मोबाइल', 'MOBILE', '#1d5f5c', '#dcb458', '#113a3a')],
  ['film1', 440, 628, 110, 160, film('#c4832e', 'प्यार की रेल', 'PYAAR KI RAIL', '#dcbf62', (g, w) => {
    disc(g, '#b0482a', 55, 58, 44); star(g, 37, 50, 17, '#2d4f78', '#241a16'); star(g, 74, 56, 15, '#9c2f54', '#2b1712', () => disc(g, RED, 74, 48, 2)); fill(g, '#4a2a20', 0, 100, w, 26);
  })],
  ['film2', 554, 628, 110, 160, film('#5a2338', 'डाकू रानी', 'DAAKU RANI', '#d99a34', (g) => {
    rays(g, '#8e3a34', 55, 56, 12, 100); star(g, 55, 48, 24, '#3a4a2a', '#1f1613', () => { shape(g, RED, 28, 34, 55, 14, 82, 34, 80, 42, 55, 30, 30, 42); disc(g, RED, 55, 42, 3); });
  })],
  ['film3', 668, 628, 110, 160, film('#2f6d78', 'आख़िरी मुक्का', 'AAKHIRI MUKKA', '#d8c88e', (g) => {
    shape(g, '#c9942e', 0, 0, 110, 0, 0, 96); star(g, 60, 46, 22, '#7c2a20', '#211916', () => { fill(g, INK, 42, 43, 15, 8); fill(g, INK, 62, 43, 15, 8); fill(g, INK, 50, 58, 20, 5); }); disc(g, '#a8683f', 24, 98, 15, 13);
  })],
  ['note1', 782, 628, 76, 104, notice(CREAM, '#8c2620', ['किराये के लिए', 17], ['मकान ख़ाली', 17], ['TO LET', 21])],
  ['note2', 862, 628, 76, 104, notice('#c9b04a', BLUE, ['घर पर', 19], ['ट्यूशन', 23], ['TUITION', 17])],
  ['note3', 942, 628, 76, 104, notice('#b9c2ae', INK, ['यहाँ पोस्टर', 17], ['लगाना', 19], ['मना है', 21])],
  ['ac', 0, 886, 146, 94, (g, w, h) => {
    fill(g, '#c4bda8', 0, 0, w, h); disc(g, '#3a3a38', 52, 47, 40);
    g.strokeStyle = '#a49d8a'; g.lineWidth = 2.5; for (const r of [10, 20, 30, 39]) { g.beginPath(); g.arc(52, 47, r, 0, 7); g.stroke(); } for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(52, 47); g.lineTo(52 + Math.cos(a * 1.047) * 40, 47 + Math.sin(a * 1.047) * 40); g.stroke(); }
    disc(g, '#8c2620', 52, 47, 5); for (let i = 0; i < 7; i++) fill(g, '#8d8777', 104, 18 + i * 9, 32, 4);
  }],
  ['cooler', 152, 886, 110, 110, (g, w, h) => {
    fill(g, '#fff', 0, 0, w, h); fill(g, '#bdbdbd', 8, 8, w - 16, h - 16); for (let i = 0; i < 8; i++) fill(g, '#55504a', 14, 15 + i * 9, w - 28, 5); fill(g, '#8a8a8a', 8, 92, w - 16, 4); disc(g, '#4a4642', 88, 99, 4);
  }],
  ['sheet', 440, 794, 104, 224, cloth((g, w, h) => { for (let i = 0; i < 5; i++) fill(g, '#c9b9b0', 6 + i * 22, 0, 8, h); fill(g, '#8d6f6a', 0, h - 52, w, 9); })],
  ['sari', 548, 794, 104, 224, cloth((g, w, h) => { fill(g, '#c79b3c', 0, 0, 9, h); fill(g, '#c79b3c', w - 10, 0, 10, h); fill(g, '#c79b3c', 0, h - 46, w, 34); for (let i = 0; i < 20; i++) disc(g, '#e6cf96', 24 + (i % 4) * 19, 18 + Math.floor(i / 4) * 33, 3); })],
  ['check', 656, 794, 104, 224, cloth((g, w, h) => { for (let i = 0; i < 5; i++) fill(g, 'rgba(60,40,60,.35)', 8 + i * 21, 0, 9, h); for (let i = 0; i < 11; i++) fill(g, 'rgba(60,40,60,.35)', 0, 6 + i * 21, w, 9); })],
  ['wires', 786, 742, 64, 276, (g, w, h) => { // they leave the foot where they enter the head, so that lengths of it join
    g.lineCap = 'butt';
    for (const [x, a, b, t, c] of [[22, 6, -9, 7, '#24221f'], [31, -14, 10, 6, '#2e2a26'], [38, 12, 16, 5, '#3a2a22'], [27, 26, -4, 4, '#24221f'], [35, -26, -14, 4, '#33383c']]) { g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.moveTo(x, -2); g.bezierCurveTo(x + a, h * 0.3, x + b, h * 0.65, x, h + 2); g.stroke(); }
    for (const y of [60, 200]) fill(g, '#6a6458', 18, y, 28, 6);
  }],
  ['drip', 856, 742, 64, 150, (g, w, h) => {
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(4, 0); g.lineTo(60, 0);
    g.bezierCurveTo(62, 40, 52, 50, 50, 74); g.bezierCurveTo(48, 60, 45, 70, 42, 96); g.bezierCurveTo(40, 150, 32, 160, 30, 112); g.bezierCurveTo(27, 88, 25, 92, 22, 104); g.bezierCurveTo(17, 122, 13, 90, 13, 66); g.bezierCurveTo(12, 50, 3, 40, 4, 0);
    g.closePath(); g.fill();
  }],
];
const AT = Object.fromEntries(CELLS.map(([name], i) => [name, i]));

function drawSheet(g) {
  for (const [, x, y, w, h, draw] of CELLS) {
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    draw(g, w, h);
    g.restore();
  }
}

function makeMaterial() {
  const map = canvasTexture(SHEET, SHEET, drawSheet);
  map.anisotropy = 4;
  map.premultiplyAlpha = true; // else what is cut out gets a dark rim from afar
  const mat = toneFaces(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.88 })), tone = mat.onBeforeCompile;
  const rects = CELLS.map(([, x, y, w, h]) => new THREE.Vector4((x + 1) / SHEET, 1 - (y + h - 1) / SHEET, (w - 2) / SHEET, (h - 2) / SHEET));
  mat.onBeforeCompile = (shader, renderer) => {
    tone(shader, renderer);
    shader.uniforms.uCells = { value: rects };
    shader.vertexShader = `uniform vec4 uCells[${CELLS.length}];\n` + shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
      { // which picture: two whole units of red a step. The sides of the box take the colour of its corner
        float cell = floor(instanceColor.r * 0.5);
        vColor.r -= cell * 2.0;
        vec4 at = uCells[int(cell + 0.5)];
        vMapUv = at.xy + at.zw * mix(vec2(0.02, 0.98), uv, step(0.5, abs(normal.z)));
      }
      #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb /= max(diffuseColor.a, 0.01);');
  };
  mat.customProgramCacheKey = () => 'bazaar-walls';
  return mat;
}

// ---------------------------------------------------------------------------------------------
// Where it all goes

const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]], WHITE = [1, 1, 1];
const linear = (list) => list.map((c) => new THREE.Color(c).toArray());
const CLOTHS = linear([0xa8433a, 0xc08a3a, 0x3f6a86, 0x4f7f68, 0x94476a, 0xb9ab90, 0x5b4f86, 0xb86a3c]);
const COOLERS = linear([0x9aa69a, 0x6f93a0, 0xa89f88]);
const PIPES = linear([0x8f8a7c, 0x6e6a62, 0x7c4a36]);
const IRON = linear([0x3a3632])[0], PLY = linear([0x7a5a3c])[0], TIN = linear([0x77756d])[0], METER = linear([0x8f8c7e])[0];
const BOARDS = ['tea', 'cola', 'circus', 'soap'], STRIPS = ['cement', 'coaching', 'paint', 'masala'], HUNG = ['hotel', 'clinic', 'optical', 'lodge', 'mobile'];
const FILMS = ['film1', 'film2', 'film3'], NOTES = ['note1', 'note2', 'note3'], HANGS = ['sheet', 'sari', 'check'];

const spot = (x, z) => Math.round(x * 10) * 65536 + Math.round(z * 10); // a place, to a tenth of a metre, as one number

/** The instances of one kind of part of the buildings: each(matrix elements, where they start). */
function eachOf(city, kind, each) {
  for (const t of city.architecture) for (const { meshes } of t.tiles) {
    const m = meshes[0].mesh;
    if (m?.geometry !== city.kit[kind].geometry) continue;
    for (let i = 0, a = m.instanceMatrix.array; i < m.count; i++) each(a, i * 16);
  }
}

/** What buildings.js has stood on the bays of a wall, by the same dice: for each storey [{ balcony, busy, hood, unit }]. */
function reliefOf(b, face, n, last) {
  const { style: st, y1: top } = b, dice = mulberry32(st.seed ^ (face * 7919)), hoods = top < 30 && st.seed % 5 < 3, out = [];
  for (let k = 1; k <= last; k++) {
    const row = out[k] = [];
    for (let i = 0; i < n; i++) {
      const it = { balcony: balconyAt(st, top, i, k), busy: false, hood: false, unit: false, used: false };
      row.push(it);
      if (it.balcony) {
        if (dice() < 0.55) { it.busy = true; dice(); dice(); } else if (dice() < 0.4) { it.busy = true; for (let j = 0; j < 8; j++) dice(); }
        continue;
      }
      if (hoods && dice() < 0.45) it.hood = true;
      if (dice() < 0.13) { it.unit = true; dice(); dice(); }
    }
  }
  return out;
}

const REGION = 312, FAR = 300, NEAR = 120; // three blocks by three; how far signboards are drawn, and everything smaller

/**
 * The town in regions, each dressed when the focus first comes near it: all of them at once would hold up
 * the start. It stands among the plan's tiles, and passes on what the city asks of those.
 */
class Dressing {
  constructor(regions, dress, first) {
    this.waiting = regions;
    this.dress = dress;
    this.tiles = [];
    this.grow(first, Infinity, 100); // the rest of what is in reach follows, one at a time
  }

  /** Dresses up to `most` of the regions in reach of the focus. */
  grow(focus, most, reach = FAR * LEAN.reach + 80) {
    for (let i = this.waiting.length - 1; i >= 0 && most > 0; i--) {
      const r = this.waiting[i];
      if (Math.hypot(Math.max(0, Math.abs(focus.x - r.x) - REGION / 2), Math.max(0, Math.abs(focus.z - r.z) - REGION / 2)) > reach) continue;
      this.waiting.splice(i, 1);
      this.tiles.push(...this.dress(r.walls));
      most--;
    }
  }

  update(focus) { this.grow(focus, 1); for (const t of this.tiles) t.update(focus); }
  refresh() { for (const t of this.tiles) t.refresh(); }
  conceal(hides) { for (const t of this.tiles) t.conceal(hides); }
}

export function walls(plan) {
  const { city } = plan, geometry = new THREE.BoxGeometry(1, 1, 1), material = makeMaterial();
  // the buildings' own notes on their walls: size, style and dice
  let relief;
  city.winMat.onBeforeRender(null, { add: (it) => { relief = it; } });
  const faces = SIDES.map(() => new Map()), rings = new Map(), belts = new Set();
  for (const cell of relief.cells.values()) for (const b of cell.values()) {
    if (b.y0 === 0 && Math.abs(b.x) < 1456 && Math.abs(b.z) < 1456) SIDES.forEach(([nx, nz], f) => faces[f].set(spot(b.x + nx * b.w / 2, b.z + nz * b.d / 2), b));
  }
  eachOf(city, 'capring', (a, i) => { const k = spot(a[i + 12], a[i + 14]), was = rings.get(k); if (!was || a[i + 13] < was.y) rings.set(k, { y: a[i + 13], w: a[i], d: a[i + 10] }); });
  eachOf(city, 'cap', (a, i) => { if (Math.abs(a[i + 13] - 4.7) < 0.01) belts.add(spot(a[i + 12], a[i + 14])); }); // a cornice over the shops

  const regions = new Map();
  for (const wall of plan.walls) {
    const i = Math.floor(wall.x / REGION), j = Math.floor(wall.z / REGION), key = i * 100 + j;
    if (!regions.has(key)) regions.set(key, { x: (i + 0.5) * REGION, z: (j + 0.5) * REGION, walls: [] });
    regions.get(key).walls.push(wall);
  }
  plan.tiles.push(new Dressing([...regions.values()], (list) => {
    const large = [], small = [];
    for (const wall of list) dressWall(plan, wall, faces, rings, belts, large, small);
    return [[large, FAR, REGION], [small, NEAR, 104]].filter(([items]) => items.length).map(([items, to, size]) => {
      const t = new Tiled(city.group, items, [{ geometry, material, to }], size);
      t.group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); // or they would shine on a wall in the shade
      return t;
    });
  }, city.plaza));
}

/** Hangs up whatever one wall is to have, into two lists: large things and small. */
function dressWall(plan, wall, faces, rings, belts, large, small) {
  const { x, z, nx, nz, w: W } = wall, face = SIDES.findIndex((s) => s[0] === nx && s[1] === nz);
  const b = faces[face].get(spot(x, z));
  if (!b || W < 7) return;
  const { style: st, y1: top } = b, v = st.variant;
  if ((st.glass && top > 34) || top < 8.5) return;
  const dice = mulberry32((Math.round(x * 7) * 73856093) ^ (Math.round(z * 7) * 19349663) ^ 0x4a1);
  const some = (p) => dice() < p, span = (a, c) => a + dice() * (c - a), pick = (list) => list[Math.floor(dice() * list.length)];
  const boards = [...BOARDS, ...BOARDS], from = Math.floor(dice() * 4), nextBoard = () => boards.splice(from, 1)[0] ?? pick(BOARDS); // no two alike on a wall
  const p = wall.market ? 1 : x < -628 ? 0.6 : x > 772 ? 0.2 : 0.38; // the market fullest, then the old town
  if (some(0.1 + (1 - p) * 0.55)) return; // some walls are kept bare

  /** A piece with its middle u along the wall, y up and `out` from it; `roll` turns it like a clock hand, `turn` sets it square to the wall. */
  const put = (list, cell, u, y, out, w, h, d, tint = WHITE, k = 1, roll = 0, turn = false) => {
    const px = x + nz * (u - W / 2) + nx * out, pz = z - nx * (u - W / 2) + nz * out;
    const ax = turn ? nx : nz, az = turn ? nz : -nx, fx = turn ? -nz : nx, fz = turn ? nx : nz, c = Math.cos(roll), s = Math.sin(roll), m = new THREE.Matrix4();
    m.elements = [ax * c * w, s * w, az * c * w, 0, -ax * s * h, c * h, -az * s * h, 0, fx * d, 0, fz * d, 0, px, y, pz, 1];
    list.push({ x: px, z: pz, matrix: m, color: new THREE.Color(tint[0] * k + 2 * AT[cell], tint[1] * k, tint[2] * k) });
    return [px, pz];
  };
  const coat = coatOf(st.stone, st.shade, top), low = belts.has(spot(b.x, b.z)) ? 6.1 : 4.95; // where the wall above the shops begins
  const corner = Math.min(1.5, W * 0.09), n = Math.max(1, Math.floor((W - 2 * corner) / (2.6 + 0.4 * v))), cw = (W - 2 * corner) / n;
  const last = Math.min(5, Math.floor((top - 0.4) / STOREY) - 1), rows = reliefOf(b, face, n, last), floor = (k) => 1 + k * STOREY;
  const middle = (i) => corner + (i + 0.5) * cw;
  const lines = new Set(); // the lines between bays that are taken, as k * 100 + i
  /** Bays i to i + many - 1 of storey k, if all of them pass. */
  const run = (k, many, ok) => { const from = [...Array(Math.max(0, n - many + 1)).keys()].filter((i) => { for (let j = i; j < i + many; j++) if (!ok(rows[k][j], j)) return false; return true; }); return from.length ? pick(from) : -1; };

  // a painted board over the windows of two bays, or of one wide one, under their sunshades
  for (const k of [1, 2, 3]) {
    if (k > last || floor(k) + 0.3 < low || !some(0.4 * p)) continue;
    const foot = Math.min(...[0, 1].map((i) => windowOf(v, i)[1])) - 0.2, head = windowOf(v, 0)[2] - 0.03, high = head - foot; // all of the windows, never a part
    const many = Math.max(1, Math.round((high * 2.29 + 0.4) / cw)), i = run(k, many, (it) => !it.balcony && !it.hood && !it.unit && !it.used);
    if (i < 0) continue;
    put(large, nextBoard(), (middle(i) + middle(i + many - 1)) / 2, floor(k) + foot + high / 2, 0.12, Math.min(many * cw - 0.3, high * 2.7), high, 0.1, WHITE, span(0.82, 1));
    for (let j = i; j < i + many; j++) { rows[k][j].used = true; if (j > i) lines.add(k * 100 + j); }
  }
  // a wall of film posters, one over another, on boards that shut one window
  if (some(0.32 * p)) {
    const k = 1, i = last > 0 && low < 5 ? run(k, 1, (it) => !it.balcony && !it.hood && !it.unit && !it.used) : -1;
    if (i >= 0) {
      const [share, sill, lintel] = windowOf(v, i), foot = sill - 0.2, high = lintel - 0.03 - foot, wide = Math.min(cw - 0.2, Math.max(1.9, cw * share * 2 + 0.4));
      const tiers = Math.max(1, Math.round(high / 1.36)), h = (high / tiers) * 1.03, w = h * 0.69, across = Math.ceil((wide - w) / (w * 0.9)) + 1;
      rows[k][i].used = true;
      put(small, 'blank', middle(i), floor(k) + foot + high / 2, 0.09, wide, high, 0.08, PLY, span(0.8, 1.1));
      const start = Math.floor(dice() * 3);
      for (let r = 0; r < tiers; r++) for (let c = 0; c < across; c++) {
        if (some(0.06)) continue;
        put(small, FILMS[(start + c + r * 2) % 3], middle(i) + (c / Math.max(1, across - 1) - 0.5) * (wide - w) + span(-0.04, 0.04), floor(k) + foot + (r + 0.5) * high / tiers + span(-0.04, 0.04), 0.14 + 0.009 * ((c * 2 + r) % 5), w, h, 0.01, WHITE, span(0.78, 1), span(-0.04, 0.04));
      }
    }
  }
  // long painted strips: over one row of sunshades and under the next row's sills, and along the parapet
  for (let k = 1; k < last; k++) {
    if (!some(0.16 * p)) continue;
    const [, , head] = windowOf(v, 0), foot = Math.min(...[0, 1].map((i) => windowOf(v, i)[1])), from = floor(k) + head + 0.32, tall = Math.min(1.4, floor(k + 1) + foot - 0.22 - from);
    if (tall < 0.7) continue;
    const many = Math.min(n, Math.max(1, Math.floor((tall * 5.8 + 0.3) / cw))), wide = Math.min(many * cw - 0.3, tall * 5.8);
    const i = run(k, many, (it, j) => !it.balcony && !it.hood && !rows[k + 1][j].balcony && !rows[k + 1][j].unit && !it.over);
    if (i < 0 || wide < 3) continue;
    const h = Math.max(wide / 6.6, Math.min(tall, wide / 5.2));
    put(large, pick(STRIPS), (middle(i) + middle(i + many - 1)) / 2, from + h / 2, 0.14, wide, h, 0.04, WHITE, span(0.8, 0.98));
    for (let j = i; j < i + many; j++) rows[k + 1][j].sill = rows[k][j].over = true;
  }
  const ring = rings.get(spot(b.x, b.z)), crowned = ring && Math.abs(ring.y - top - 0.8) < 0.1;
  const lip = crowned ? ((nx ? ring.w - b.w : ring.d - b.d) / 2) : 0;
  if (crowned && some(0.34 * p)) {
    const h = 1.1, wide = Math.min(W * 0.8, h * span(5, 6)), out = lip + (lip > 0.2 ? 0.08 : 0.03);
    put(large, pick(STRIPS), W / 2 + (some(0.5) ? -1 : 1) * (W - wide) * 0.36, top + 0.74, out, wide, wide / 5.6, 0.04, WHITE, span(0.8, 0.98));
  }

  // signs hung out over the pavement between two bays, clear of balconies
  for (let j = 0; j <= n; j++) {
    if (!some(0.24 * p)) continue;
    const clear = (k) => k > last || [j - 1, j].every((i) => !rows[k][i]?.balcony && !rows[k][i]?.hood);
    if (!clear(1) || (low > 5 && !clear(2)) || lines.has(100 + j) || rows[1]?.[j]?.over || rows[1]?.[j - 1]?.over) continue;
    const k = span(0.82, 1.08), h = 2.5 * k, w = 0.84 * k, u = THREE.MathUtils.clamp(corner + j * cw, 0.5, W - 0.5), y = Math.max(low, 5.5) + 0.2 + h / 2;
    if (y + h / 2 > top - 0.6) continue;
    const [px, pz] = put(large, pick(HUNG), u, y, 0.24 + w / 2, w, h, 0.13, WHITE, span(0.86, 1), 0, true);
    for (const s of [-1, 1]) put(small, 'blank', u, y + s * h * 0.36, 0.13, 0.26, 0.05, 0.05, IRON, 1, 0, true);
    plan.block(px, pz, wall.face, 0.08, w / 2, y + h / 2, y - h / 2);
    lines.add(100 + j); lines.add(200 + j);
    j++;
  }

  // air conditioners and coolers under the sills, or between windows that reach nearly to the floor
  for (let k = 1; k <= last; k++) for (let i = 0; i < n; i++) {
    const it = rows[k][i], base = floor(k), [share, foot] = windowOf(v, i), hw = cw * share;
    if (it.balcony) {
      if (it.busy || !some(0.5 * p)) continue; // cloth over the rail
      for (let c = some(0.5) ? 2 : 1, side = some(0.5) ? 1 : -1; c > 0; c--, side = -side) {
        const w = span(0.75, 1.1), drop = span(1, 1.65), u = middle(i) + side * cw * span(0.18, 0.24), tint = pick(CLOTHS);
        put(small, pick(HANGS), u, base + 1.24 - drop / 2, 1.07, w, drop, 0.015, tint, span(0.85, 1.1));
        put(small, 'blank', u, base + 1.235, 1.0, w, 0.03, 0.14, tint, 0.9);
      }
      continue;
    }
    if (it.used || base < low - 0.1) continue;
    if (!it.unit && some(0.3 * p)) {
      const slim = v === 1, u = slim ? corner + i * cw : middle(i);
      if (slim ? (i === 0 || lines.has(k * 100 + i) || rows[k][i - 1].used || rows[k][i - 1].balcony || cw * (1 - share * 2) < 1.25) : it.sill) continue;
      const cooler = !slim && foot > 1.3 && some(0.45);
      const h = cooler ? 0.86 : slim ? 0.56 : Math.min(0.56, foot - 0.48), w = cooler ? 0.84 : 0.86, d = cooler ? 0.6 : 0.34;
      const y = slim ? base + 1.75 : base + 0.33 + h / 2;
      put(small, cooler ? 'cooler' : 'ac', u, y, 0.13 + d / 2, w, h, d, cooler ? pick(COOLERS) : WHITE, span(0.84, 1));
      for (const s of [-1, 1]) put(small, 'blank', u + s * w * 0.32, y - h / 2 - 0.02, 0.05 + (d + 0.1) / 2, 0.05, 0.05, d + 0.12, IRON);
      if (slim) lines.add(k * 100 + i);
      if (slim || (k > 1 && !rows[k - 1][i].over)) { // what drips from it runs down the wall, round the hose
        const run = slim ? 1.3 : 1, off = u + (some(0.5) ? 1 : -1) * w * 0.22;
        put(small, 'drip', off, y - h / 2 - run / 2, 0.115, span(0.6, 0.8), run, 0.01, coat, 0.64);
        put(small, 'blank', off + 0.05, y - h / 2 - run * 0.4, 0.13, 0.035, run * 0.8, 0.035, PIPES[0]);
      }
    } else if (!it.unit && !it.sill && !rows[k - 1]?.[i]?.over && some(0.13 * p)) { // cloth out of the window
      const w = Math.min(hw * 1.5, span(0.7, 1.1)), room = k === 1 ? foot - 0.05 : foot + STOREY - windowOf(v, i)[2] - 0.35, drop = Math.min(room, span(1, 1.5));
      if (drop > 0.7) put(small, pick(HANGS), middle(i) + span(-0.3, 0.3) * hw, base + foot + 0.06 - drop / 2, 0.14, w, drop, 0.02, pick(CLOTHS), span(0.85, 1.1), span(-0.03, 0.03));
    }
  }

  // pipes down the corners, and the wires and meters beside them
  const eaves = top - 0.4;
  for (const end of [0, 1]) {
    const at = (m) => (end ? W - m : m);
    if (some(0.5 * p)) {
      const tint = pick(PIPES), two = some(0.35);
      for (let j = 0; j <= +two; j++) put(small, 'blank', at(0.56 + j * 0.17), (eaves - j * 2.4 + 4.8) / 2, 0.18, 0.11, eaves - j * 2.4 - 4.8, 0.11, tint, 1 - j * 0.2);
      for (let y = 6.6; y < eaves - 0.6; y += STOREY) put(small, 'blank', at(two ? 0.645 : 0.56), y, 0.17, two ? 0.42 : 0.24, 0.07, 0.15, tint, 0.7);
    } else if (some(0.5 * p)) {
      for (let y = 4.9; y < eaves - 1; y += STOREY) { const h = Math.min(STOREY, eaves - y); put(small, 'wires', at(0.62), y + h / 2, 0.13, 0.62, h, 0.01); }
      put(small, 'blank', at(0.62), low + 0.95, 0.2, 0.52, 0.66, 0.2, METER);
      put(small, 'blank', at(0.62), low + 0.98, 0.31, 0.34, 0.3, 0.02, IRON);
    }
  }
  if (low < 5 && some(0.45 * p)) { // and more along the front, over the shops
    const count = Math.max(2, Math.round(W / 3.6)), long = (W - 0.1) / count;
    for (let c = 0; c < count; c++) put(small, 'wires', 0.05 + (c + 0.5) * long, 5.28, 0.125, 0.5, long, 0.01, WHITE, 1, Math.PI / 2);
  }

  // notices on the piers between the shops
  const bays = Math.max(1, Math.floor(W / 5.5));
  for (let i = 0; i <= bays; i++) {
    if (!some(0.55 * p)) continue;
    const u = THREE.MathUtils.clamp((i * W) / bays, 0.22, W - 0.22);
    for (let c = 1 + Math.floor(dice() * 3), y = span(1.25, 1.5); c > 0; c--) {
      const tall = some(0.4), h = tall ? 0.6 : 0.53;
      put(small, pick(tall ? FILMS : NOTES), u + span(-0.02, 0.02), y + h / 2, 0.125 + c * 0.008, 0.4, h, 0.008, WHITE, span(0.8, 1), span(-0.05, 0.05));
      y += h * span(0.8, 1.15);
    }
  }

  // now and then a great metal hoarding on legs, behind the parapet
  if (crowned && W > 10 && top < 24 && some(wall.market ? 0.1 : 0.035)) {
    const y = top + 0.8, wide = Math.min(8, W - 2), h = wide / 2.29, back = -1.3, off = [-0.45, -0.2, 0, 0.2, 0.45];
    const at = (u, out) => [x + nz * u + nx * out, z - nx * u + nz * out];
    if (!off.every((f) => [0.3, 2.4, 4.6].every((up) => plan.free(...at(f * wide, back - 0.5), 0.7, y + up)))) return;
    put(large, nextBoard(), W / 2, y + 1.5 + h / 2, back, wide, h, 0.1);
    put(large, 'blank', W / 2, y + 1.5 + h / 2, back - 0.09, wide + 0.16, h + 0.16, 0.08, TIN);
    for (const f of [-0.42, -0.14, 0.14, 0.42]) {
      put(large, 'blank', W / 2 + f * wide, y + (1.4 + h) / 2, back - 0.2, 0.13, 1.4 + h, 0.13, IRON);
      put(large, 'blank', W / 2 + f * wide, y + 1.35, back - 0.95, 0.09, 3.05, 0.09, IRON, 1, -0.5, true); // a stay behind it
    }
    for (const s of [-1, 1]) put(large, 'blank', W / 2 + s * wide * 0.28, y + 0.82, back - 0.12, wide * 0.32, 0.08, 0.06, IRON, 1, s * 0.4);
    const [bx, bz] = at(0, back - 0.1);
    plan.block(bx, bz, wall.face, wide / 2, 0.15, y + 1.5 + h, y);
  }
}
