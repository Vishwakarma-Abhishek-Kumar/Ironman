import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';
import { FILM_SUN } from './sky.js';

// Walls, windows, shopfronts, roofs and night lights, all painted by shader. Depth is faked:
// window openings are recessed by shifting along the view ray, and stonework bends the normal.

/** A texture drawn in code. Blank where there is no DOM to draw with. */
export function canvasTexture(w, h, draw) {
  if (typeof document === 'undefined') return new THREE.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// two names for each of the eight kinds of shop: name, board, lettering, and the name in Hindi over it
export const SIGNS = [
  [['SHREE GANESH SWEETS', '#a81d1c', '#ffe9a8', 'श्री गणेश मिठाई'], ['NEW DELHI BAKERY', '#c9921a', '#5c0f0c', 'न्यू दिल्ली बेकरी']],
  [['SARASWATI BOOK HOUSE', '#14407c', '#f7f4ea', 'सरस्वती पुस्तक भंडार'], ['VIDYA BOOKS & STATIONERY', '#cbc4ae', '#8c1a15', 'विद्या पुस्तकालय']],
  [['LAKSHMI KIRANA STORE', '#1d6b3a', '#fff3c4', 'लक्ष्मी किराना स्टोर'], ['GUPTA PROVISION STORE', '#c8c5b8', '#0f3c63', 'गुप्ता प्रोविज़न स्टोर']],
  [['MEENA SAREE CENTRE', '#8c1553', '#ffe3a1', 'मीना साड़ी सेंटर'], ['ROYAL TAILORS', '#1c2b4a', '#f4d27a', 'रॉयल टेलर्स']],
  [['SANJEEVANI MEDICAL', '#c9c5b8', '#9c1414', 'संजीवनी मेडिकल'], ['JANTA MEDICAL STORE', '#0f7a4d', '#f7f7f0', 'जनता मेडिकल स्टोर']],
  [['STYLE HAIR SALOON', '#20242c', '#ffb52b', 'स्टाइल हेयर सैलून'], ['NEW LOOK SALOON', '#c9dce6', '#1b3c86', 'न्यू लुक सैलून']],
  [['ANNAPURNA TIFFIN ROOM', '#cf4c1b', '#fff6d8', 'अन्नपूर्णा टिफ़िन रूम'], ['MADRAS DOSA CORNER', '#cc9414', '#661009', 'मद्रास डोसा कॉर्नर']],
  [['PHOOL MANDI FLOWERS', '#bd690e', '#3f0a16', 'फूल मंडी'], ['GULAB FLOWER SHOP', '#7a1f3d', '#ffd7e2', 'गुलाब फूल घर']],
];
const BLADES = ['चाय CHAI', 'BOOKS', 'KIRANA', 'TAILOR', 'MEDICAL', 'SALOON', 'DOSA', 'FLOWERS', 'HOTEL', 'JUICE', 'SAREES', 'MOBILE'];
// Windows, macOS and Android each have a Hindi face of their own
const FACE = '"Arial Narrow", "Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';

/** Fascia boards (2 x 8 cells of 768 x 128), then 12 small neon plates of 256 x 128. */
function drawSigns(g) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  SIGNS.forEach((pair, row) => pair.forEach(([name, board, ink, hindi], col) => {
    const x = col * 768, y = row * 128;
    g.fillStyle = board; g.fillRect(x, y, 768, 128);
    g.fillStyle = ink; g.fillRect(x, y + 4, 768, 3); g.fillRect(x, y + 121, 768, 3);
    for (const [text, size, at] of [[hindi, 50, 38], [name, 52, 92]]) {
      g.font = `bold ${size}px ${FACE}`;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(text, x + 387, y + at + 3, 710);
      g.fillStyle = ink; g.fillText(text, x + 384, y + at, 710);
    }
  }));
  BLADES.forEach((word, k) => {
    const x = (k % 6) * 256, y = 1024 + Math.floor(k / 6) * 128;
    g.fillStyle = '#000'; g.fillRect(x, y, 256, 128);
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeRect(x + 12, y + 12, 232, 104);
    g.fillStyle = '#fff'; g.font = `bold 64px ${FACE}`; g.fillText(word, x + 128, y + 68, 205);
  });
}

/** Shop interiors, cells of 512 x 320 (about 5.8 x 3.6 m): back walls above, things near the glass below. */
function drawShops(g) {
  const rng = mulberry32(4242);
  const r = (a, b) => a + rng() * (b - a);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const oval = (x, y, rx, ry, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
  const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
  const words = (text, x, y, size, c) => { g.fillStyle = c; g.font = `bold ${size}px Georgia, serif`; g.textAlign = 'center'; g.fillText(text, x, y, 260); };
  const shelf = (y, c = '#4a2f1b') => { box(0, y, 512, 7, c); box(0, y + 7, 512, 9, 'rgba(0,0,0,0.35)'); };
  const bottle = (x, y, h, c) => { box(x, y - h * 0.68, 11, h * 0.68, c); box(x + 3.5, y - h, 4, h * 0.34, c); box(x + 1, y - h * 0.48, 9, h * 0.2, '#e8dfc8'); box(x + 2, y - h * 0.66, 2, h * 0.6, 'rgba(255,255,255,0.35)'); };
  const loaf = (x, y, rx) => { oval(x, y - rx * 0.5, rx, rx * 0.52, pick(['#d98a1f', '#c9742a', '#e3a93c', '#b5651d'])); oval(x - rx * 0.2, y - rx * 0.7, rx * 0.55, rx * 0.18, '#f0c878'); };
  const flowers = (x, y, s) => {
    for (let i = 0; i < 22; i++) oval(x + r(-s, s), y - r(0, s * 1.3), r(3, 7), r(3, 6), pick(['#2f5a2c', '#43753a', '#5a8c45']));
    const c = pick(['#d8384c', '#f0b429', '#e86aa0', '#f4f0e8', '#8a5cc8', '#ef7f2f']);
    for (let i = 0; i < 9; i++) oval(x + r(-s, s), y - r(s * 0.6, s * 1.6), 5, 5, c);
  };
  // the barber's chair. Nobody is painted in a shop: a flat figure beside the real people looks cut out of paper
  const seat = (x) => {
    box(x, 214, 76, 62, '#8f2a22'); box(x - 10, 154, 30, 90, '#8f2a22'); box(x - 10, 154, 6, 90, '#b5443a'); box(x + 20, 214, 56, 8, '#b5443a'); box(x - 8, 138, 24, 14, '#7a221b');
    box(x + 26, 196, 48, 7, '#b9bec2'); box(x + 66, 203, 5, 14, '#8a9096'); box(x, 276, 40, 10, '#b9bec2'); box(x + 14, 286, 12, 26, '#8a9096'); oval(x + 20, 314, 40, 7, '#6a7076');
  };
  const jar = (x, y, c) => { box(x, y - 28, 24, 28, 'rgba(214,226,224,0.55)'); box(x + 2, y - 19, 20, 18, c); box(x + 1, y - 33, 22, 6, '#8a2f27'); };
  const lamp = (x, drop, c) => {
    box(x - 1, 0, 2, drop, '#111');
    const halo = g.createRadialGradient(x, drop + 14, 3, x, drop + 14, 46);
    halo.addColorStop(0, 'rgba(255,226,160,0.85)'); halo.addColorStop(1, 'rgba(255,200,120,0)');
    box(x - 46, drop - 32, 92, 92, halo);
    poly(c, x - 7, drop - 4, x + 7, drop - 4, x + 20, drop + 14, x - 20, drop + 14);
    oval(x, drop + 16, 9, 5, '#fff3cf');
  };
  const table = (x, w, h) => { box(x, 320 - h, w, 9, '#6b4326'); box(x + 8, 329 - h, 8, h - 9, '#3c2514'); box(x + w - 16, 329 - h, 8, h - 9, '#3c2514'); };

  const walls = ['#c4935a', '#3d2716', '#cdc2a6', '#a89b8e', '#d9e2df', '#355f59', '#8e342a', '#54704e'];
  const backs = [
    () => { // bakery
      box(116, 16, 280, 76, '#6b4326'); box(122, 22, 268, 64, '#1f2622');
      words('मिठाई · SWEETS', 256, 44, 20, '#f3ead6'); words('LADDU 20  \u00b7  JALEBI 15  \u00b7  PEDA 25', 256, 70, 15, '#d9d2bd');
      for (const y of [142, 200, 258]) {
        shelf(y);
        for (let x = 30; x < 490; x += r(38, 52)) loaf(x, y, r(15, 23));
      }
      for (let i = 0; i < 16; i++) { g.save(); g.translate(r(20, 90), 318); g.rotate(r(-0.3, 0.3)); box(0, -52, 9, 52, '#b87a38'); g.restore(); }
    },
    () => { // books
      for (let y = 62; y < 330; y += 52) {
        for (let x = 6; x < 506;) {
          const w = r(6, 14), h = r(29, 45);
          if (rng() < 0.05) { x += 22; continue; }
          const c = pick(['#8a2f27', '#23486b', '#2f5d44', '#c9a45a', '#6b3a5e', '#d8cdb4', '#33302c', '#a85a2a']);
          box(x, y - h, w, h, c); box(x + 1, y - h + 7, w - 2, 3, 'rgba(240,225,180,0.75)');
          x += w + 1;
        }
        shelf(y, '#6a4326');
      }
    },
    () => { // grocer
      for (const y of [72, 130, 188, 246]) {
        for (let x = 8; x < 500; x += 16) {
          const c = pick(['#b8322a', '#2f6b3a', '#d9a32a', '#2a5c8a', '#7a3f22']);
          if (rng() < 0.45) bottle(x, y, r(30, 44), c);
          else { const h = r(20, 32); box(x, y - h, 14, h, '#9aa0a4'); box(x, y - h + 4, 14, h - 9, c); oval(x + 7, y - h * 0.5, 4, 4, '#f2ead8'); }
        }
        shelf(y, '#7a6446');
      }
      for (let x = 6; x < 500; x += 100) {
        const c = pick(['#d9721f', '#b7302a', '#7ba832', '#e3c02c']);
        for (let i = 0; i < 26; i++) oval(x + r(8, 84), r(272, 290), 9, 9, c);
        box(x, 284, 92, 34, '#8a6237'); box(x + 4, 297, 84, 4, '#5a3d20');
      }
    },
    () => { // clothing
      for (const y of [56, 184]) {
        box(14, y, 190, 4, '#4a4a4e'); box(308, y, 190, 4, '#4a4a4e');
        for (const x0 of [22, 316]) {
          for (let x = x0; x < x0 + 165; x += r(20, 30)) {
            const c = pick(['#b01e4e', '#d9871c', '#1f6f5c', '#5a2a86', '#c3272b', '#1d4f9c', '#e2b43a']), h = r(72, 102);
            poly(c, x + 6, y + 8, x + 18, y + 8, x + 28, y + h, x - 4, y + h);
            box(x + 11, y + 2, 2, 8, '#777');
          }
        }
      }
      box(224, 40, 64, 220, '#6a5236'); box(230, 46, 52, 208, '#cfdbe0'); poly('rgba(255,255,255,0.45)', 236, 250, 262, 50, 276, 50, 250, 250);
      shelf(296);
      for (let x = 20; x < 490; x += 44) for (let i = 0; i < 3; i++) box(x, 290 - i * 7, 32, 6, pick(['#e2b43a', '#b01e4e', '#1f6f5c', '#e6e0d2', '#d9651c']));
    },
    () => { // pharmacy
      box(240, 8, 32, 48, '#1f8a55'); box(232, 16, 48, 32, '#1f8a55'); box(251, 16, 10, 32, '#effff4'); box(240, 27, 32, 10, '#effff4');
      for (const y of [102, 152, 202, 252]) {
        for (let x = 6; x < 500;) {
          const w = r(12, 24), h = r(18, 34);
          box(x, y - h, w, h, pick(['#f4f4f0', '#9cc3dd', '#e8a7a0', '#b9d8ae', '#efd58c', '#c9b6dd']));
          box(x + 2, y - h * 0.6, w - 4, 5, pick(['#2a5c8a', '#b8322a', '#2f6b3a']));
          x += w + r(1, 5);
        }
        shelf(y, '#aeb9bb');
      }
      box(0, 268, 512, 52, '#b5c6c4'); box(0, 268, 512, 6, '#f2f6f5');
    },
    () => { // barber
      for (const x of [40, 196, 352]) {
        box(x, 58, 120, 156, '#6b4326');
        const glass = g.createLinearGradient(x, 64, x + 108, 208);
        glass.addColorStop(0, '#cfe0e2'); glass.addColorStop(0.5, '#7c9698'); glass.addColorStop(1, '#a9bfc0');
        box(x + 7, 65, 106, 142, glass);
        // a framed price list over each mirror (round things up here read as a pair of eyes)
        box(x + 30, 14, 60, 34, '#4a2c1a'); box(x + 34, 18, 52, 26, '#cbbfa2');
        for (const y of [23, 30, 37]) box(x + 40, y, 40, 2.5, '#6a4a36');
      }
      shelf(236);
      for (let x = 24; x < 490; x += r(16, 34)) bottle(x, 236, r(20, 36), pick(['#2f7a7a', '#b8862a', '#8a2f27', '#d8d8d0']));
      box(0, 260, 512, 60, '#4a2c1a'); for (let x = 16; x < 500; x += 84) box(x, 272, 66, 40, '#5e3a22');
    },
    () => { // diner
      box(96, 14, 320, 70, '#20201f');
      words('आज का मेनू', 256, 40, 22, '#ffd27a'); words('DOSA 60  \u00b7  IDLI 40  \u00b7  CHAI 15', 256, 68, 17, '#f3ead6');
      box(0, 120, 512, 104, '#e4dcc8');
      for (let y = 120; y < 224; y += 15) { box(0, y, 512, 1.5, '#a89f8a'); for (let x = (y % 30) / 2; x < 512; x += 34) box(x, y, 1.5, 15, '#a89f8a'); }
      box(40, 156, 110, 68, '#9ea6ac'); box(48, 164, 94, 20, '#4a5054'); for (const x of [62, 108]) { box(x, 190, 16, 8, '#222'); box(x + 1, 204, 14, 18, '#f2ead8'); }
      shelf(114); for (let x = 180; x < 490; x += 30) { box(x, 92, 18, 22, pick(['#f2ead8', '#b8322a', '#2a5c8a'])); oval(x + 20, 102, 4, 6, '#d8cfbe'); }
      box(0, 224, 512, 10, '#c9ced1'); box(0, 234, 512, 86, '#8f2a20'); for (let x = 0; x < 512; x += 42) box(x, 240, 3, 74, '#b64838');
    },
    () => { // florist
      for (const y of [96, 180, 264]) {
        for (let x = 36; x < 490; x += r(52, 70)) {
          flowers(x, y - 20, r(17, 25));
          poly('#a65a35', x - 17, y - 26, x + 17, y - 26, x + 11, y, x - 11, y);
        }
        shelf(y, '#6a4a2c');
      }
    },
  ];
  const fronts = [
    () => {
      table(40, 220, 74);
      for (let x = 62; x < 240; x += 38) loaf(x, 246, 17);
      for (const x of [300, 446]) { box(x - 3, 262, 6, 58, '#d8d0c0'); oval(x, 262, 34, 6, '#e8e2d4'); box(x - 24, 236, 48, 24, pick(['#e8b7b0', '#7a4a2a', '#f0e2c0'])); oval(x, 236, 24, 6, '#fff4e4'); }
      lamp(130, 52, '#2a2a2a'); lamp(384, 52, '#2a2a2a');
    },
    () => {
      table(230, 250, 78);
      for (let x = 244; x < 460; x += 52) for (let i = 0, n = 2 + Math.floor(rng() * 4); i < n; i++) box(x + r(-4, 4), 232 - i * 10, 42, 9, pick(['#8a2f27', '#23486b', '#2f5d44', '#c9a45a', '#d8cdb4']));
      lamp(90, 40, '#2f5d44'); lamp(330, 62, '#2f5d44');
    },
    () => {
      table(24, 124, 70); for (let x = 32; x < 130; x += 29) jar(x, 250, pick(['#c98a2a', '#8a4a22', '#b7302a', '#cbbf9c']));
      for (const [x, y] of [[180, 270], [268, 270], [224, 222]]) {
        const c = pick(['#d9721f', '#b7302a', '#7ba832', '#e3c02c']);
        for (let i = 0; i < 30; i++) oval(x + r(8, 76), y - r(-4, 14), 9, 9, c);
        box(x, y, 86, 48, '#9a7040'); box(x + 4, y + 16, 78, 5, '#6a4a28'); box(x + 4, y + 32, 78, 5, '#6a4a28');
      }
      lamp(256, 36, '#7d1c14'); lamp(70, 48, '#7d1c14');
    },
    () => {
      for (const [x, c] of [[120, '#b01e4e'], [256, '#1f6f5c'], [392, '#d9871c']]) {
        box(x - 4, 144, 8, 10, '#8a7a5a'); // a dressmaker's stand
        poly(c, x - 30, 154, x + 30, 154, x + 21, 210, x + 34, 282, x - 34, 282, x - 21, 210);
        box(x - 3, 282, 6, 30, '#8a7a5a'); oval(x, 314, 24, 6, '#5a4a32');
      }
      lamp(62, 34, '#222'); lamp(188, 34, '#222'); lamp(324, 34, '#222'); lamp(450, 34, '#222');
    },
    () => {
      box(230, 232, 250, 88, '#e9eeec'); box(230, 232, 250, 8, '#1f8a55');
      box(250, 196, 52, 36, '#3a4044'); box(256, 202, 40, 16, '#9fd8c0');
      for (let x = 388; x < 470; x += 17) bottle(x, 232, r(22, 36), pick(['#8a5a2a', '#2a5c8a', '#2f6b3a']));
      lamp(150, 34, '#cfd6d4'); lamp(400, 34, '#cfd6d4');
    },
    () => {
      seat(130); seat(290);
      box(444, 90, 26, 150, '#f2eee4');
      for (let y = 96; y < 232; y += 34) { poly('#b8322a', 444, y + 18, 470, y, 470, y + 11, 444, y + 29); poly('#2a4c8a', 444, y + 34, 470, y + 16, 470, y + 24, 444, y + 42); }
      box(440, 80, 34, 12, '#b9bec2'); box(440, 238, 34, 12, '#b9bec2');
      lamp(80, 44, '#b9862a'); lamp(350, 44, '#b9862a');
    },
    () => {
      for (let x = 70; x < 190; x += 31) jar(x, 238, pick(['#d9a32a', '#8a4a22', '#b7302a', '#cbbf9c']));
      for (let i = 0; i < 5; i++) box(268, 232 - i * 6, 54, 4, '#c9ced1'); // a stack of steel plates
      box(0, 238, 512, 12, '#d8dcde'); box(0, 250, 512, 70, '#7a241c'); box(0, 262, 512, 4, '#c9ced1');
      for (let x = 50; x < 500; x += 92) { box(x - 3, 272, 6, 48, '#b9bec2'); oval(x, 272, 25, 9, '#c0372b'); }
      oval(438, 224, 34, 26, 'rgba(230,240,245,0.55)'); oval(438, 232, 24, 9, '#c9893a');
      lamp(64, 46, '#a5241c'); lamp(256, 46, '#a5241c'); lamp(448, 46, '#a5241c');
    },
    () => {
      for (let x = 46; x < 320; x += r(54, 68)) { const y = r(262, 292); flowers(x, y, r(22, 30)); poly('#5f6a70', x - 20, y - 8, x + 20, y - 8, x + 14, 318, x - 14, 318); }
      flowers(462, 270, 30); poly('#a65a35', 440, 262, 486, 262, 478, 318, 448, 318);
      lamp(200, 30, '#6a4a2c');
    },
  ];
  g.textBaseline = 'middle';
  [backs, fronts].forEach((set, layer) => set.forEach((paint, k) => {
    g.save();
    g.translate((k % 4) * 512, (layer * 2 + Math.floor(k / 4)) * 320);
    g.beginPath(); g.rect(0, 0, 512, 320); g.clip();
    if (!layer) {
      box(0, 0, 512, 320, walls[k]);
      const shade = g.createLinearGradient(0, 0, 0, 320);
      shade.addColorStop(0, 'rgba(255,240,210,0.18)'); shade.addColorStop(1, 'rgba(0,0,0,0.3)');
      box(0, 0, 512, 320, shade);
    }
    paint();
    g.restore();
  }));
}

let atlases;
function shopAtlases() {
  if (atlases) return atlases;
  const shops = canvasTexture(2048, 1280, drawShops);
  shops.premultiplyAlpha = true;
  return (atlases = { uShopMap: { value: shops }, uSignMap: { value: canvasTexture(1536, 1280, drawSigns) } });
}

const VERT_HEAD = /* glsl */`
varying vec3 vWPos;
varying vec3 vWNormal;
varying vec2 vSeed;
varying vec3 vLoc;    // position within the part, metres
varying vec3 vSize;   // the part's width, height, depth
varying vec3 vObjN;
varying float vBaseY;
varying float vRound;
`;
// The clear day's sun, for the shadows painted into windows and the two tones of a wall. SF_FILM is 1
// in that look only, which draws its fog with a negative near.
const SUN = /* glsl */`
#if defined(USE_FOG) && !defined(FOG_EXP2)
  #define SF_FILM step(fogNear, 0.0)
#else
  #define SF_FILM 0.0
#endif
const vec3 SF_SUN = vec3(${FILM_SUN.map((v) => v.toFixed(3)).join(', ')});
// what the sun does to a wall facing n: warm and pale towards it, darker and greyer turned away
vec3 sfFace(vec3 n){
  float d = dot(n, SF_SUN);
  vec3 lit = mix(vec3(1.0), vec3(1.14, 1.06, 0.93), smoothstep(0.05, 0.7, d));
  return mix(lit, vec3(0.66, 0.665, 0.69), 1.0 - smoothstep(-0.3, 0.1, d));
}
`;
const VERT_BODY = /* glsl */`#include <project_vertex>
  vec4 wp4 = vec4(transformed, 1.0);
  vec3 wn = objectNormal;
  vObjN = objectNormal;
  vSize = vec3(1.0);
  vSeed = vec2(0.0);
  vBaseY = 0.0;
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4;
    wn = mat3(instanceMatrix) * wn;
    vSeed = instanceMatrix[3].xz;
    vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vBaseY = instanceMatrix[3].y;
  #endif
  vLoc = transformed * vSize;
  vRound = 1.0 - step(0.6, length(position.xz)); // box corners stick out further than a prism
  wp4 = modelMatrix * wp4;
  vWPos = wp4.xyz;
  vWNormal = normalize(mat3(modelMatrix) * wn);`;

const COMMON = VERT_HEAD + SUN + /* glsl */`
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y);
}
float band(float v, float lo, float hi, float e){ return smoothstep(lo-e, lo+e, v) - smoothstep(hi-e, hi+e, v); }
float rect(vec2 q, vec2 lo, vec2 hi, float e){ return band(q.x, lo.x, hi.x, e) * band(q.y, lo.y, hi.y, e); }
`;

// The plaster colours: ochre, dusty blue, old rose, clay peach, cream, bare brick, sage and teal, all earthy
// and greyed, for the low sun brings the warmth. Each house is one of them, as it is, paler, deeper or
// sun-bleached (a cream one is then whitewashed); a tall block of flats goes nearly all the way to white. coatOf() is the same sum for what
// buildings.js stands on the walls, and edgeOf() for the paint round doors and windows and along the floors.
const COATS = [0xc08c40, 0x6a93a8, 0xb27773, 0xb98a69, 0xc8b288, 0x965844, 0x91a386, 0x4f847e].map((c) => new THREE.Color(c).toArray());
const COAT_MIX = [[0.94, 0], [0.92, 0.1], [0.83, 0], [0.92, 0.25]]; // [how bright, how far to cream]
const LIME = [0.6, 0.56, 0.49], CREAM = [0.54, 0.47, 0.36], FLATS = [0.54, 0.5, 0.43];
const EDGES = [[0.56, 0.52, 0.44], [0.3, 0.115, 0.065], [0.12, 0.255, 0.235], [0.5, 0.42, 0.3]]; // white, oxide red, teal, buff
const tallness = (top) => THREE.MathUtils.smoothstep(top, 30, 55);
const COAT_GLSL = (() => {
  const vec = (c) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
  return /* glsl */`
vec3 sfCoat(float s, float b, float top){
  vec3 c = ${COATS.slice(0, 7).map((c, i) => `s < ${i}.5 ? ${vec(c)} : `).join('')}${vec(COATS[7])};
  if (abs(s - 4.0) < 0.5 && b > 1.5) c = ${vec(LIME)};
  vec2 m = b < 0.5 ? vec2(${COAT_MIX[0].map((v) => v.toFixed(2))}) : b < 1.5 ? vec2(${COAT_MIX[1].map((v) => v.toFixed(2))}) : b < 2.5 ? vec2(${COAT_MIX[2].map((v) => v.toFixed(2))}) : vec2(${COAT_MIX[3].map((v) => v.toFixed(2))});
  return mix(mix(c, ${vec(CREAM)}, m.y) * m.x, ${vec(FLATS)}, 0.84 * smoothstep(30.0, 55.0, top));
}
vec3 sfEdge(float s, float v, float top){
  float k = mod(s + v, 4.0);
  vec3 c = ${EDGES.slice(0, 3).map((c, i) => `k < ${i}.5 ? ${vec(c)} : `).join('')}${vec(EDGES[3])};
  return mix(c, ${vec(FLATS)} * 0.9, smoothstep(30.0, 55.0, top));
}`;
})();
export function coatOf(s, b, top) {
  const [bright, mix] = COAT_MIX[b], k = 0.84 * tallness(top);
  return (s === 4 && b > 1 ? LIME : COATS[s]).map((v, i) => (v + (CREAM[i] - v) * mix) * bright * (1 - k) + FLATS[i] * k);
}
export function edgeOf(s, v, top) {
  const k = tallness(top);
  return EDGES[(s + v) % 4].map((c, i) => c * (1 - k) + FLATS[i] * 0.9 * k);
}
/**
 * Whether bay i of storey k of a painted wall is a balcony, exactly as the shader below paints it: a stack
 * at one place or another on half the houses, stepped from floor to floor on some and on every other floor
 * of others; and stacks all the way up any tall block of flats.
 */
export function balconyAt({ stone, variant, shade }, top, i, k) {
  const flats = top > 34, lay = flats ? 0 : variant;
  if (!flats && shade % 3) return false;
  return (i + stone + (lay === 2 ? k : 0)) % 3 === 1 && (lay !== 3 || k % 2 === 1);
}

/**
 * The windows of a painted wall in bay i, as the shader below paints them: [half their width as a share of the
 * bay, foot, head]. Broad ones; tall narrow ones nearly to the floor; a wide one and a bathroom's small high
 * one by turns; and long low strips.
 */
export function windowOf(variant, i) {
  return variant === 2 ? (i % 2 ? [0.13, 2, 3] : [0.34, 0.95, 3]) : [[0.31, 0.95, 3.2], [0.2, 0.4, 3.25], , [0.4, 1.4, 3]][variant];
}

const WINDOW_HEAD = COMMON + /* glsl */`
uniform float uNight;
uniform vec3 uWinA;
uniform vec3 uWinB;
uniform sampler2D uWallMap;
uniform sampler2D uWallRough;
uniform sampler2D uShopMap;
uniform sampler2D uSignMap;
float mir(float v){ return 1.0 - abs(1.0 - mod(v, 2.0)); }
vec4 shopTex(vec2 cell, vec2 f, vec2 gx, vec2 gy){
  return textureGrad(uShopMap, (cell + 0.006 + clamp(f, 0.0, 1.0) * 0.988) * 0.25, gx, gy);
}
float gGlass = 0.0;
float gMetal = 0.0;
float gRough = 0.85;
vec3 gBump = vec3(0.0);
${COAT_GLSL}
`;

// Low: the same windows, balconies, shops and colours in the same places, painted flat. No weathering, no depth
// behind the glass, and the grain of the plaster in place of all the noise: that is most of what a wall costs.
const WINDOW_PLAIN = /* glsl */`
  float night = max(uNight - 0.15, 0.0), dull = mix(1.0, grain, 0.45);
  if (side < 0.5) {
    diffuseColor.rgb = vec3(0.09, 0.084, 0.078);
    gRough = 0.95;
  } else if (shop) {
    float n = max(1.0, floor(W / 5.5)), cw = W / n, bay = floor(u / cw);
    float id = bay + h21(vSeed + N.xz * 3.0) * 37.0;
    vec2 q = vec2(u - bay * cw, y);
    float h = h21(vec2(id, 2.0)), h2 = h21(vec2(id, 5.0));
    // the trade and its name exactly as below, or shopAt() would sell something else
    float along = dot(vSeed, T.xz) - 0.5 * W + (bay + 0.5) * cw;
    float trade = floor(mod(floor(along / 5.5 + 0.37) * 3.0 + floor(dot(N.xz, vec2(2.0, 5.0)) + 0.5) + 0.5, 8.0));
    float second = mod(step(0.5, abs(N.x)) + floor(vSeed.x / 104.0) + floor(vSeed.y / 104.0), 2.0);
    vec3 stone = (curtain < 0.5 ? sfCoat(s, code.b, topY) : houseCoat) * 0.7 * dull;
    vec3 col = mix(stone, vec3(0.2, 0.065, 0.04), 1.0 - smoothstep(0.75 - px, 0.75 + px, y));
    // the back wall of the room, and before it the counters and people
    vec2 sx = ddu / vec2(23.2, 14.4), sy = ddv / vec2(23.2, 14.4), at = q - off * 0.9;
    float row = floor(trade / 4.0), nx = mir((at.x - cw * 0.5) / 5.8 + 0.5), up = (at.y - 0.15) / 3.6;
    vec3 room = shopTex(vec2(mod(trade, 4.0), 3.0 - row), vec2(nx, up), sx, sy).rgb * 0.85;
    vec4 near = shopTex(vec2(mod(trade, 4.0), 1.0 - row), vec2(h2 > 0.5 ? 1.0 - nx : nx, up), sx, sy);
    room = room * (1.0 - near.a) + near.rgb;
    vec3 paint = h < 0.3 ? vec3(0.13, 0.045, 0.02) : h < 0.55 ? vec3(0.02, 0.09, 0.07) : h < 0.75 ? vec3(0.03, 0.07, 0.15) : vec3(0.16, 0.16, 0.155);
    vec2 d = vec2(h2 < 0.5 ? q.x - 0.42 : cw - 0.42 - q.x, y);
    float doorway = rect(d, vec2(0.0, -1.0), vec2(1.2, 2.8), px);
    float pane = mix(rect(q, vec2(0.34, 0.62), vec2(cw - 0.34, 3.42), px), rect(d, vec2(0.13, 0.3), vec2(1.07, 2.68), px), doorway);
    pane *= 1.0 - band(y, 2.78, 2.87, px);
    col = mix(col, paint, max(rect(q, vec2(0.26, 0.0), vec2(cw - 0.26, 3.52), px), doorway));
    col = mix(col, room * 0.3, pane);
    float sw = min(cw - 0.5, 4.98);
    vec2 suv = vec2((second + clamp((q.x - cw * 0.5) / sw + 0.5, 0.004, 0.996)) * 0.5, 1.0 - (trade + 1.0 - clamp((y - 3.62) / 0.83, 0.02, 0.98)) * 0.1);
    vec2 sdiv = vec2(2.0 * sw, 8.3);
    vec3 board = textureGrad(uSignMap, suv, ddu / sdiv, ddv / sdiv).rgb;
    float signM = rect(q, vec2(0.25, 3.62), vec2(cw - 0.25, 4.45), px);
    col = mix(mix(col, board, signM), stone * 1.4, band(y, 4.65, 4.9, px));
    diffuseColor.rgb = col;
    gGlass = pane; gMetal = pane * 0.2; gRough = mix(0.7, 0.06, pane);
    glowAdd = room * pane * (0.25 + uNight * 0.7) + board * signM * (0.04 + uNight * 0.3);
  } else if (curtain > 0.5) {
    float corner = vRound > 0.5 ? 0.0 : 0.25;
    float n = max(1.0, floor((W - 2.0 * corner) / (1.5 + 0.3 * vr)));
    float cw = (W - 2.0 * corner) / n * (1.0 + step(k3, 0.45));
    float gx = (u - corner) / cw, gy = (y - 1.0) / 3.9;
    vec2 cell = vec2(floor(gx), floor(gy)), q = vec2(fract(gx) * cw, fract(gy) * 3.9);
    float farMix = smoothstep(0.35, 1.1, px);
    float rib = vr < 1.5 ? 0.05 : 0.2, sp = mod(vr, 2.0) < 0.5 ? 0.92 : 1.4;
    float mull = max(1.0 - rect(q, vec2(rib, 0.07), vec2(cw - rib, 3.83), px), band(q.y, sp, sp + 0.07, px));
    mull = max(mix(mull, 2.0 * rib / cw, farMix), 1.0 - band(u, corner, W - corner, px));
    float span = mix(1.0 - smoothstep(sp - px, sp + px, q.y), sp / 3.9, farMix);
    vec3 tint = s < 0.5 ? vec3(0.055, 0.13, 0.25) : s < 1.5 ? vec3(0.075, 0.165, 0.28) : s < 2.5 ? vec3(0.055, 0.2, 0.19)
      : s < 3.5 ? vec3(0.1, 0.22, 0.33) : s < 4.5 ? vec3(0.21, 0.33, 0.45) : s < 5.5 ? vec3(0.07, 0.15, 0.27)
      : s < 6.5 ? vec3(0.09, 0.235, 0.22) : vec3(0.13, 0.21, 0.31);
    float banded = step(0.5, mod(s, 2.0));
    tint = mix(tint, vec3(0.39, 0.45, 0.52), 0.26 * sfFilm);
    float pane = h21(cell + vSeed * 0.07);
    vec3 glass = tint * (0.8 + 0.65 * mix(pane, 0.5, farMix)) * (0.55 + 0.5 * bright);
    // the town mirrored in the lower part of the view, as one even skyline, and open sky above
    float town = smoothstep(-0.015, 0.015, 0.155 + V.y - (y - 45.0) * 0.004);
    glass *= mix(1.3, mix(0.58, 0.77, sfFilm), town);
    float blind = step(0.8 - 0.1 * sfFilm, fract(pane * 7.0)) * step(3.83 - 2.0 * fract(pane * 13.0), q.y) * (1.0 - farMix);
    glass = mix(glass, vec3(0.42, 0.41, 0.37), blind * 0.65);
    glass = mix(glass, mix(tint * 0.45, vec3(0.39, 0.4, 0.395) * grain, banded), span) * (1.0 + 0.1 * sfFilm);
    vec3 frame = (k2 < 0.4 ? vec3(0.46, 0.47, 0.46) : k2 < 0.75 ? vec3(0.38, 0.41, 0.43) : vec3(0.16, 0.2, 0.25)) * grain;
    diffuseColor.rgb = mix(glass, frame, mull);
    gGlass = (1.0 - mull) * (1.0 - span * banded);
    gMetal = gGlass * 0.92;
    gRough = mix(0.35, 0.02 + 0.12 * span, gGlass);
    float lit = step(0.68, h21(vec2(cell.y, floor(cell.x / 4.0)) + vSeed * 0.173 + N.xz * 7.0));
    glowAdd = mix(uWinB, uWinA, step(0.5, k2)) * gGlass * (1.0 - span) * mix(lit * (0.35 + 0.65 * pane), 0.18, farMix) * night * 0.9;
    if (topY > 55.0 && y > topY - 11.0) { // the louvred plant floors
      float louvred = step(topY - 6.5, cell.y * 3.9 + 4.9) * band(q.y, 0.2, 3.7, px);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.155, 0.16), louvred);
      gGlass *= 1.0 - louvred; gMetal = mix(gMetal, 0.3, louvred); gRough = mix(gRough, 0.6, louvred); glowAdd *= 1.0 - louvred;
    }
  } else {
    vec3 coat = sfCoat(s, code.b, topY), edge = sfEdge(s, vr, topY) * dull;
    float corner = vRound > 0.5 ? 0.0 : min(1.5, W * 0.09);
    float n = max(1.0, floor((W - 2.0 * corner) / (2.6 + 0.4 * vr))), cw = (W - 2.0 * corner) / n;
    float gx = (u - corner) / cw, gy = (y - 1.0) / 3.9;
    vec2 cell = vec2(floor(gx), floor(gy)), q = vec2(fract(gx) * cw, fract(gy) * 3.9);
    float farMix = smoothstep(0.45, 1.5, px), close = 1.0 - farMix;
    float zone = step(1.0, cell.y) * step((cell.y + 1.0) * 3.9 + 0.4, topY) * band(u, corner, W - corner, 0.01);
    float flats = step(34.0, topY), lay = flats > 0.5 ? 0.0 : vr;
    float bay3 = max(flats, 1.0 - step(0.5, mod(code.b, 3.0))) * zone * (lay > 2.5 ? step(0.5, mod(cell.y, 2.0)) : 1.0)
      * (1.0 - step(0.5, abs(mod(cell.x + s + (abs(lay - 2.0) < 0.5 ? cell.y : 0.0), 3.0) - 1.0)));
    vec3 wall = abs(s - 5.0) < 0.5 && flats < 0.5 ? vec3(0.325, 0.134, 0.088) : coat;
    if (bay3 > 0.5) wall = sfCoat(mod(s + 3.0, 8.0), 1.0, topY);
    vec3 back = wall * 0.34;
    wall *= dull;
    vec3 lay3 = vr < 0.5 ? vec3(0.31, 0.95, 3.2) : vr < 1.5 ? vec3(0.2, 0.4, 3.25) : vr < 2.5 ? (mod(cell.x, 2.0) < 0.5 ? vec3(0.34, 0.95, 3.0) : vec3(0.13, 2.0, 3.0)) : vec3(0.4, 1.4, 3.0);
    float pair = step(abs(code.b - 1.0), 0.5) * step(0.3, lay3.x), hw = cw * lay3.x, mid = abs(q.x - cw * 0.5);
    vec2 lo = vec2(cw * 0.5 - hw, lay3.y), hi = vec2(cw * 0.5 + hw, lay3.z);
    if (bay3 > 0.5) { lo = vec2(0.18, 0.12); hi = vec2(cw - 0.18, 3.35); }
    float open = rect(q, lo, hi, px) * zone * (1.0 - (1.0 - smoothstep(0.14 - px, 0.14 + px, mid)) * pair * (1.0 - bay3));
    // one roll of the dice for each window: how dark it is, and whether a cloth hangs in it, and which
    float tone = h21(cell + vSeed * 0.031 + 9.1), kind = fract(tone * 7.0), drop = fract(tone * 31.0);
    vec3 glass = mix(vec3(0.028, 0.036, 0.045), vec3(0.074, 0.082, 0.093), sfFilm) * (0.6 + 1.2 * tone);
    float blind = kind > 0.7 ? step(0.3, drop) * step(hw * (0.3 + 0.5 * drop), mid) : step(0.55, drop) * step(hi.y - (hi.y - lo.y) * (drop - 0.3), q.y);
    vec3 cloth = kind < 0.22 ? vec3(0.5, 0.42, 0.26) : kind < 0.4 ? vec3(0.42, 0.1, 0.07) : kind < 0.56 ? vec3(0.5, 0.26, 0.05)
      : kind < 0.7 ? vec3(0.08, 0.2, 0.17) : kind < 0.85 ? vec3(0.55, 0.52, 0.45) : vec3(0.1, 0.18, 0.3);
    glass = mix(glass, cloth, blind * 0.85);
    vec3 frameCol = k3 < 0.25 ? vec3(0.52, 0.49, 0.42) : k3 < 0.6 ? vec3(0.15, 0.06, 0.028) : k3 < 0.8 ? vec3(0.03, 0.13, 0.1) : vec3(0.05, 0.12, 0.22);
    float frame = max(1.0 - rect(q, lo + 0.09, hi - 0.09, px), (1.0 - smoothstep(0.035 - px, 0.035 + px, mid)) * (1.0 - pair));
    if (bay3 > 0.5) { // the door at the back of a balcony
      float door = rect(q, vec2(cw * 0.5 - 0.62, 0.1), vec2(cw * 0.5 + 0.62, 2.35), px);
      frame = door * smoothstep(0.52 - px, 0.52 + px, mid);
      glass = mix(back, vec3(0.05), door);
      blind = 1.0 - door;
    }
    glass = mix(glass, frameCol, frame) * mix(1.0, 0.8 + 0.3 * sunUp, sfFilm);
    // the painted border, the floor bands, the parapet, and what the sunshades throw on the wall
    float near = zone * close * (1.0 - bay3);
    wall = mix(wall, edge, rect(q, lo - vec2(0.17, 0.16), hi + vec2(0.17, 0.12), px) * near);
    wall = mix(wall, edge, band(q.y, 0.0, 0.28, px) * step(1.0, cell.y) * close);
    float crown = 1.0 - smoothstep(0.95 - px, 0.95 + px, topY - y);
    wall = mix(wall, mix(coat, vec3(0.55, 0.49, 0.4), 0.5) * dull * 0.94, crown) * mix(vec3(0.8, 0.775, 0.74), vec3(1.0), smoothstep(4.9, 9.0, y));
    float shade = band(q.y, lay3.z - 0.6 * sunS.y, lay3.z + 0.02, px) * (1.0 - smoothstep(hw + 0.25 - px, hw + 0.25 + px, mid)) * near;
    float share = vr < 0.5 ? 0.36 : vr < 1.5 ? 0.29 : vr < 2.5 ? 0.21 : 0.33;
    float win = mix(open, share * (1.0 - 0.14 * pair) * zone, farMix) * (1.0 - crown);
    vec3 farGlass = mix(vec3(0.05, 0.055, 0.06), mix(vec3(0.12, 0.115, 0.11), coat * 0.3, 0.4), sfFilm);
    diffuseColor.rgb = mix(wall, mix(glass, farGlass, farMix), win) * (1.0 - 0.52 * shade * sfFilm);
    gGlass = mix(open * (1.0 - frame) * (1.0 - blind), win, farMix);
    gMetal = gGlass * 0.55;
    gRough = mix(0.85, 0.08, gGlass);
    float lit = step(0.72, h21(cell + vSeed * 0.173 + N.xz * 7.0));
    glowAdd = (kind < 0.82 ? uWinA : uWinB) * win * mix(lit * (0.25 + 0.75 * drop) * (1.0 - 0.6 * frame), 0.14, farMix) * night * 1.1;
  }
  if (side > 0.5) {
    if (ground > 0.5 && topY > 45.0 && !shop) diffuseColor.rgb *= 1.0 - mix(0.45, 0.22, sfFilm) * (1.0 - smoothstep(12.8 - px, 12.8 + px, y)) * (1.0 - 0.6 * gGlass);
    diffuseColor.rgb *= 0.955 * mix(mix(0.6, 0.84, sfFilm), 1.0 + 0.04 * sfFilm, smoothstep(3.0, 60.0 + 30.0 * sfFilm, y));
    vec3 face = sfFace(N);
    diffuseColor.rgb *= mix(vec3(1.0), mix(face, vec3(dot(face, vec3(0.333))), gGlass), sfFilm * mix(0.35, 1.0, smoothstep(5.0, 30.0, y)));
  }
}`;

const WINDOW_BODY = /* glsl */`#include <color_fragment>
vec3 glowAdd = vec3(0.0);
{
  vec3 N = normalize(vWNormal);
  float side = 1.0 - step(0.5, abs(N.y));
  vec3 T = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-5, 0.0, 0.0));
  // 1 in the film look (clear daytime): only there are walls and glass lifted, so that upper storeys
  // do not go black, and are the sun's shadows painted on
  float sfFilm = SF_FILM;
  // buildings.js chooses each building's look and carries it in the instance colour, two per step:
  // red = glass + 2 x bay layout, green = which stone or glass, blue = how dark
  vec3 code = floor((diffuseColor.rgb + 0.5) * 0.5);
  diffuseColor.rgb -= code * 2.0;
  float vr = floor(code.r * 0.5);
  vec3 houseCoat = vec3(0.2, 0.19, 0.18); // the plaster of a painted house, for its piers between the shops
  vec3 V = normalize(cameraPosition - vWPos);
  vec2 off = clamp(vec2(dot(V, T), V.y) / max(dot(V, N), 0.25), -2.5, 2.5);
  // the way to the sun per metre of depth, (along the wall, up): shadows fall against it. A wall turned
  // from the sun keeps only a soft shade under each head.
  float sunN = dot(N, SF_SUN), sunT = dot(T, SF_SUN);
  float sunUp = step(0.1, sunN);
  vec2 sunS = sunUp > 0.5 ? clamp(vec2(sunT, SF_SUN.y) / max(sunN, 0.3), -1.6, 1.6) : vec2(0.0, 0.9);
  float px = max(length(fwidth(vWPos)), 0.001);       // metres per pixel
  float y = vWPos.y;
  float topY = vBaseY + vSize.y;
  float ground = 1.0 - step(0.5, vBaseY);

  // distance along the face, from its left edge, and the face's width
  float W, u;
  if (vRound > 0.5) {
    W = 3.14159265 * vSize.x;
    u = (0.5 - atan(vObjN.z, vObjN.x) / 6.2831853) * W;
  } else if (abs(vObjN.x) > 0.5) {
    W = vSize.z; u = -sign(vObjN.x) * vLoc.z + 0.5 * W;
  } else {
    W = vSize.x; u = sign(vObjN.z) * vLoc.x + 0.5 * W;
  }

  bool shop = side > 0.5 && ground > 0.5 && y < 4.9 && vSize.y > 6.0;
  vec2 ddu = vec2(dFdx(u), dFdx(y)), ddv = vec2(dFdy(u), dFdy(y));
  float k2 = h21(floor(vSeed * 0.23) + 7.3);
  float k3 = h21(floor(vSeed * 0.51) + 3.1);
  float curtain = step(0.5, mod(code.r, 2.0));
  // each building its own stone or glass, and its own shade of it
  float s = code.g;
  float bright = 0.74 + 0.17 * code.b;
  vec3 wallTex = texture2D(uWallMap, (side > 0.5 ? vec2(u, y) : vWPos.xz) / 9.0).rgb;
  float grain = 0.7 + 0.8 * dot(wallTex, vec3(0.333));
  float roughTex = texture2D(uWallRough, vec2(u, y) / 9.0).g;

#ifdef PLAIN
${WINDOW_PLAIN}
#else
  if (side < 0.5) {
    float gravel = vnoise(vWPos.xz * 3.0) * (1.0 - smoothstep(0.1, 0.5, px));
    diffuseColor.rgb = vec3(0.075, 0.07, 0.065) * (0.6 + 0.8 * vnoise(vWPos.xz * 0.23) + 0.5 * gravel);
    gRough = 0.95;
  } else if (shop) { // below: nothing of the wall above it is wanted but its colour
    if (curtain < 0.5) houseCoat = sfCoat(s, code.b, topY);
  } else if (curtain > 0.5) {
    float corner = vRound > 0.5 ? 0.0 : 0.25;
    float n = max(1.0, floor((W - 2.0 * corner) / (1.5 + 0.3 * vr)));
    // some buildings glaze two bays in one sheet; the fins buildings.js stands on every other line still fit
    float cw = (W - 2.0 * corner) / n * (1.0 + step(k3, 0.45));
    float gx = (u - corner) / cw, gy = (y - 1.0) / 3.9;
    vec2 cell = vec2(floor(gx), floor(gy));
    vec2 q = vec2(fract(gx) * cw, fract(gy) * 3.9);
    float farMix = smoothstep(0.35, 1.1, px);
    float rib = vr < 1.5 ? 0.05 : 0.2;                  // flush glazing, or heavy upright ribs
    float sp = mod(vr, 2.0) < 0.5 ? 0.92 : 1.4;         // height of the spandrel
    float mull = 1.0 - rect(q, vec2(rib, 0.07), vec2(cw - rib, 3.83), px);
    mull = max(mull, band(q.y, sp, sp + 0.07, px));
    mull = max(mix(mull, 2.0 * rib / cw, farMix), 1.0 - band(u, corner, W - corner, px));
    float span = mix(1.0 - smoothstep(sp - px, sp + px, q.y), sp / 3.9, farMix);
    // every glass is a blue or a sea green, so that towers stand apart from painted plaster
    vec3 tint = s < 0.5 ? vec3(0.055, 0.13, 0.25) : s < 1.5 ? vec3(0.075, 0.165, 0.28) : s < 2.5 ? vec3(0.055, 0.2, 0.19)
      : s < 3.5 ? vec3(0.1, 0.22, 0.33) : s < 4.5 ? vec3(0.21, 0.33, 0.45) : s < 5.5 ? vec3(0.07, 0.15, 0.27)
      : s < 6.5 ? vec3(0.09, 0.235, 0.22) : vec3(0.13, 0.21, 0.31);
    float banded = step(0.5, mod(s, 2.0)); // on half of them the floors show as white bands
    tint = mix(tint, vec3(0.39, 0.45, 0.52), 0.26 * sfFilm); // pale sky in every pane, none a black hole
    float pane = h21(cell + vSeed * 0.07);
    vec3 glass = tint * (0.8 + 0.65 * mix(pane, 0.5, farMix)) * (0.55 + 0.5 * bright);
    // neighbours mirrored in the lower part of the view, open sky above
    vec3 bend = (T * (pane - 0.5) * 0.07 + vec3(0.0, (h21(cell + 2.3) - 0.5) * 0.06, 0.0)) * (1.0 - farMix);
    vec3 R = reflect(-V, normalize(N + bend));
    float skyline = 0.55 * vnoise(R.xz * 7.0 + u * 0.045 + vSeed * 0.013) - 0.12;
    float town = smoothstep(-0.015, 0.015, skyline - R.y - (y - 45.0) * 0.004);
    glass *= mix(1.3, mix(0.4, 0.62, sfFilm) + mix(0.45, 0.38, sfFilm) * band(fract(y / 6.3), 0.2, 0.6, px / 6.3), town);
    glass *= mix(vec3(1.0), vec3(1.04, 1.0, 0.96), town * sfFilm); // the town in the glass is stone and brick, only just warm
    // the room behind: ceiling and a few blinds
    vec2 qd = q - off * 2.0;
    float ceilL = smoothstep(3.3, 3.9, qd.y) * (1.0 - farMix) * step(0.5, h21(cell * 2.7 + 1.0));
    glass = mix(glass, vec3(0.26, 0.29, 0.31), ceilL * 0.35);
    float blind = step(0.8 - 0.1 * sfFilm, h21(cell + 17.0)) * step(3.83 - 2.0 * h21(cell + 5.0), q.y) * (1.0 - farMix);
    float cloth = h21(cell + 31.0);
    glass = mix(glass, cloth < 0.5 ? vec3(0.31, 0.33, 0.35) : cloth < 0.78 ? vec3(0.44, 0.39, 0.29) : vec3(0.54, 0.54, 0.51), blind * 0.65);
    glass = mix(glass, mix(tint * 0.45, vec3(0.39, 0.4, 0.395) * grain, banded), span);
    glass *= 1.0 + 0.2 * sfFilm; // the film look reflects less sky, so the panes make it up
    // the glass sits behind its frame: the head and the sunward upright throw a hard edge onto it
    glass *= 1.0 - 0.45 * sfFilm * (1.0 - farMix) * (1.0 - rect(q + sunS * 0.24, vec2(rib, -2.0), vec2(cw - rib, 3.83), px));
    vec3 frame = (k2 < 0.4 ? vec3(0.46, 0.47, 0.46) : k2 < 0.75 ? vec3(0.38, 0.41, 0.43) : vec3(0.16, 0.2, 0.25)) * grain;
    frame += vec3(0.02, 0.023, 0.029) * sfFilm;
    diffuseColor.rgb = mix(glass, frame, mull);
    // under the ledge buildings.js stands on every fourth floor of every other building
    float shelf = (1.0 - step(0.5, mod(vr, 2.0))) * step(2.5, mod(cell.y, 4.0)) * band(q.y, 3.9 - 0.55 * sunS.y, 4.2, px);
    diffuseColor.rgb *= 1.0 - 0.5 * shelf * (1.0 - farMix) * sfFilm;
    gGlass = (1.0 - mull) * (1.0 - span * banded);
    gMetal = gGlass * 0.92;
    gRough = mix(0.35, 0.02 + 0.12 * span, gGlass);
    // every pane sits a hair out of true, so reflections break up
    gBump = bend * gGlass;
    float lit = step(0.68, h21(vec2(cell.y, floor(cell.x / 4.0)) + vSeed * 0.173 + N.xz * 7.0));
    vec3 wc = mix(uWinB, uWinA, step(0.5, h21(cell.yy + vSeed)));
    glowAdd = wc * gGlass * (1.0 - span) * mix(lit * (0.35 + 0.65 * pane), 0.18, farMix) * max(uNight - 0.15, 0.0) * 0.9;
  } else {
    // painted plaster on a concrete frame, a colour to each house and paler as they grow into towers.
    // buildings.js stands floor bands, sunshades, balconies and creepers on this bay grid.
    vec3 coat = sfCoat(s, code.b, topY);
    vec3 pale = mix(coat, vec3(0.55, 0.49, 0.4), 0.5);
    vec3 edge = sfEdge(s, vr, topY);
    houseCoat = coat;
    float dull = mix(1.0, grain, 0.45);
    float corner = vRound > 0.5 ? 0.0 : min(1.5, W * 0.09);
    float n = max(1.0, floor((W - 2.0 * corner) / (2.6 + 0.4 * vr)));
    float cw = (W - 2.0 * corner) / n;
    float gx = (u - corner) / cw, gy = (y - 1.0) / 3.9;
    vec2 cell = vec2(floor(gx), floor(gy));
    vec2 q = vec2(fract(gx) * cw, fract(gy) * 3.9);
    float farMix = smoothstep(0.45, 1.5, px);
    float fine = 1.0 - smoothstep(0.03, 0.14, px);
    float zone = step(1.0, cell.y) * step((cell.y + 1.0) * 3.9 + 0.4, topY) * band(u, corner, W - corner, 0.01);
    float fromTop = topY - y;

    vec3 wall = coat * dull;
    // balconies, a third of the bays and painted another colour: which ones is balconyAt() above
    float flats = step(34.0, topY), lay = flats > 0.5 ? 0.0 : vr;
    float bay3 = max(flats, 1.0 - step(0.5, mod(code.b, 3.0))) * zone * (lay > 2.5 ? step(0.5, mod(cell.y, 2.0)) : 1.0)
      * (1.0 - step(0.5, abs(mod(cell.x + s + (abs(lay - 2.0) < 0.5 ? cell.y : 0.0), 3.0) - 1.0)));
    vec3 other = sfCoat(mod(s + 3.0, 8.0), 1.0, topY);
    wall = mix(wall, other * dull, bay3);
    // the monsoon's marks: dark runs below the parapet, long and short by turns, fainter ones under each floor band
    // and window sill (further down, where those are drawn), and elsewhere a patch where the
    // paint has faded or been made good, its edge broken by the grain of the plaster
    float patchy = vnoise(vec2(u * 0.35, y * 0.3) + vSeed * 0.1);
    float rain = mix(smoothstep(0.38, 0.8, vnoise(vec2(u * 1.7 + vSeed.x, y * 0.2))), 0.3, smoothstep(0.25, 0.8, px));
    float runs = rain * mix(0.3, 1.0, smoothstep(0.36, 0.62, patchy)) * exp(-max(fromTop - 1.0, 0.0) / mix(2.0, 5.5, patchy));
    wall = mix(wall, pale * dull, 0.42 * (1.0 - smoothstep(0.26, 0.36, patchy + 0.35 * (grain - 1.0))));
    wall *= mix(vec3(1.0), vec3(0.79, 0.785, 0.765), runs) * (0.88 + 0.22 * patchy);

    // bare brick: the whole of a brick house, and here and there where plaster has come away from another
    float brick = abs(s - 5.0) < 0.5 ? 1.0 : step(k2, 0.4) * smoothstep(0.7, 0.73, patchy + 0.4 * (grain - 1.0));
    brick *= (1.0 - flats) * (1.0 - bay3);
    if (brick > 0.0) {
      vec2 b = vec2(u / 0.24, y / 0.09);
      b.x += 0.5 * mod(floor(b.y), 2.0);
      float close = 1.0 - smoothstep(0.02, 0.08, px);
      float joint = mix(0.24, 1.0 - rect(fract(b), vec2(0.04, 0.1), vec2(0.96, 0.9), px * 4.0), close);
      vec3 fired = vec3(0.32, 0.108, 0.064) * (0.8 + 0.4 * patchy + 0.55 * (h21(floor(b)) - 0.5) * close);
      wall = mix(wall, mix(fired, vec3(0.36, 0.31, 0.25), 0.55 * joint) * dull, brick);
    }

    // windows, one or a pair under each concrete sunshade, laid out in one of four ways: windowOf() above
    float odd = step(0.5, mod(cell.x, 2.0));
    vec3 lay3 = vr < 0.5 ? vec3(0.31, 0.95, 3.2) : vr < 1.5 ? vec3(0.2, 0.4, 3.25) : vr < 2.5 ? mix(vec3(0.34, 0.95, 3.0), vec3(0.13, 2.0, 3.0), odd) : vec3(0.4, 1.4, 3.0);
    float pair = band(code.b, 0.5, 1.5, 0.01) * step(0.3, lay3.x);
    float head = lay3.z;
    float hw = cw * lay3.x;
    vec2 lo = vec2(cw * 0.5 - hw, lay3.y), hi = vec2(cw * 0.5 + hw, head);
    if (bay3 > 0.5) { lo = vec2(0.18, 0.12); hi = vec2(cw - 0.18, 3.35); }
    float across = band(q.x, lo.x, hi.x, px);
    float post = band(q.x, cw * 0.5 - 0.14, cw * 0.5 + 0.14, px) * pair * (1.0 - bay3);
    float open = across * band(q.y, lo.y, hi.y, px) * zone * (1.0 - post);
    // set back in the wall: the head and one jamb are always in shadow, the side seen is the near one
    float deep = mix(0.3, 1.2, bay3);
    vec2 q2 = q - mix(vec2(max(off.x * 0.3, 0.0) + 0.15, min(off.y * 0.3, 0.0) - 0.26),
      vec2(clamp(off.x, -1.5, 1.5) * deep, min(off.y * deep, 0.0) - 0.12), sfFilm);
    float seen = rect(q2, lo, hi, px);
    float reveal = q2.y > hi.y ? 0.3 : q2.y < lo.y ? 1.0 : 0.45;
    if (sfFilm > 0.5 && q2.y <= hi.y) reveal = q2.y < lo.y ? 0.7 + 0.4 * sunUp : (q2.x < lo.x) == (sunT > 0.0) ? 0.35 + 0.65 * sunUp : 0.35;

    vec2 id = cell + vSeed * 0.031;
    float tone = h21(id + 9.1);
    float up = clamp((q2.y - lo.y) / (hi.y - lo.y), 0.0, 1.0);
    vec3 glass = vec3(0.028, 0.036, 0.045) * (0.6 + 1.2 * tone);
    glass = mix(glass, vec3(0.07, 0.078, 0.088) * (0.5 + 1.2 * tone) * (0.6 + 0.9 * up), sfFilm);
    // shutters, curtains and half-drawn cloth
    float drop = h21(id + 4.2), kind = h21(id + 1.1);
    float blind = step(0.55, drop) * step(hi.y - (hi.y - lo.y) * (drop - 0.3), q2.y);
    if (kind > 0.7) blind = step(0.3, drop) * step(hw * (0.3 + 0.5 * drop), abs(q2.x - cw * 0.5));
    vec3 cloth = kind < 0.22 ? vec3(0.5, 0.42, 0.26) : kind < 0.4 ? vec3(0.42, 0.1, 0.07) : kind < 0.56 ? vec3(0.5, 0.26, 0.05)
      : kind < 0.7 ? vec3(0.08, 0.2, 0.17) : kind < 0.82 ? vec3(0.55, 0.52, 0.45) : kind < 0.92 ? vec3(0.36, 0.06, 0.14) : vec3(0.1, 0.18, 0.3);
    glass = mix(glass, cloth, blind * 0.85);
    vec3 frameCol = k3 < 0.25 ? vec3(0.52, 0.49, 0.42) : k3 < 0.6 ? vec3(0.15, 0.06, 0.028) : k3 < 0.8 ? vec3(0.03, 0.13, 0.1) : vec3(0.05, 0.12, 0.22);
    float frame = 1.0 - rect(q2, lo + 0.09, hi - 0.09, px);
    frame = max(frame, band(q2.x, cw * 0.5 - 0.035, cw * 0.5 + 0.035, px) * (1.0 - pair));
    // a balcony: a door and its frame at the back of the recess
    float door = rect(q2, vec2(cw * 0.5 - 0.62, 0.1), vec2(cw * 0.5 + 0.62, 2.35), px);
    frame = mix(frame * (1.0 - smoothstep(0.12, 0.35, px)), door - rect(q2, vec2(cw * 0.5 - 0.52, 0.1), vec2(cw * 0.5 + 0.52, 2.25), px), bay3);
    glass = mix(glass, mix(other * 0.34, glass, door), bay3);
    blind *= 1.0 - bay3;
    glass = mix(glass, frameCol, clamp(frame, 0.0, 1.0));
    float sunlit = rect(q2 + sunS * deep * 0.9, lo, hi, px);
    glass *= mix(1.0, mix(0.4, 1.0 + 0.25 * sunUp, sunlit), sfFilm);
    // the iron grill, flush with the wall
    float barred = (1.0 - bay3) * step(0.25, h21(floor(vSeed * 0.37) + 5.5));
    float bars = max(band(fract((q.x - lo.x) / 0.15), 0.0, 0.17, px / 0.15), band(fract((q.y - lo.y) / 0.56), 0.0, 0.055, px / 0.56));
    bars = mix(bars, 0.2, smoothstep(0.03, 0.09, px)) * barred;
    vec3 opening = mix(coat * dull * reveal, glass, seen);
    opening = mix(opening, k3 < 0.5 ? vec3(0.42, 0.4, 0.35) : vec3(0.035, 0.035, 0.04), bars);

    float near = zone * (1.0 - farMix) * (1.0 - bay3);
    float sill = rect(q, lo - vec2(0.17, 0.16), hi + vec2(0.17, 0.12), px) * near; // a painted border round the opening, deeper at the sill
    // what the sunshade over each window throws on it and on the wall: it stands 0.6 m out
    float fall = 0.6 * sunS.y;
    float shade = band(q.y, head - fall, head + 0.02, px) * band(q.x + sunS.x * (head - q.y) / max(sunS.y, 0.2), lo.x - 0.25, hi.x + 0.25, px) * near;
    float drips = rain * near * max(0.75 * smoothstep(2.7, 3.9, q.y), rect(q, vec2(lo.x - 0.2, lo.y - 1.3), vec2(hi.x + 0.2, lo.y - 0.1), px) * smoothstep(lo.y - 1.3, lo.y - 0.1, q.y));
    wall *= 1.0 - 0.09 * drips;
    wall = mix(wall, edge * dull, sill);
    // a painted band at every floor, as the slabs show on the wall, and a paler one round the parapet
    float slab = band(q.y, 0.0, 0.28, px) * step(1.0, cell.y) * (1.0 - farMix);
    float crown = 1.0 - smoothstep(0.95 - px, 0.95 + px, fromTop);
    wall = mix(mix(wall, edge * dull, slab), pale * dull * mix(vec3(1.0), vec3(0.88, 0.875, 0.86), runs), crown);
    // the street's dust, over the lowest storey above the shops
    wall *= mix(vec3(0.8, 0.775, 0.74), vec3(1.0), smoothstep(4.9, 9.0, y + 1.6 * (patchy - 0.5)));
    wall *= 1.0 - 0.35 * band(q.y, 3.9 - 0.12 - 0.2 * sfFilm * sunUp, 3.9, px) * (1.0 - farMix);
    gBump += vec3(0.0, slab * 0.35 + sill * 0.4, 0.0);

    // how much of a wall is window, for where they are too small to see
    float share = vr < 0.5 ? 0.36 : vr < 1.5 ? 0.29 : vr < 2.5 ? 0.21 : 0.33;
    float win = mix(open, share * (1.0 - 0.14 * pair) * zone, farMix) * (1.0 - crown);
    vec3 farGlass = mix(vec3(0.05, 0.055, 0.06), mix(vec3(0.12, 0.115, 0.11), coat * 0.3, 0.4), sfFilm);
    diffuseColor.rgb = mix(wall, mix(opening, farGlass, farMix), win);
    diffuseColor.rgb *= 1.0 - 0.52 * shade * sfFilm;
    gGlass = mix(open * seen * (1.0 - clamp(frame, 0.0, 1.0)) * (1.0 - blind) * (1.0 - bars) * mix(1.0, door, bay3) * (1.0 - 0.6 * sfFilm * (1.0 - sunlit)), win, farMix);
    gMetal = gGlass * 0.55;
    gRough = mix(clamp(roughTex * 1.15, 0.7, 1.0), 0.08, gGlass);
    gBump *= 1.0 - open;

    float r = h21(cell + vSeed * 0.173 + N.xz * 7.0);
    float lit = step(0.72, r);
    vec3 wc = mix(uWinA, uWinB, step(0.82, h21(cell * 1.31 + vSeed)));
    float litAmt = mix(lit * (0.25 + 0.75 * h21(cell + 3.7)) * (1.0 - 0.6 * frame) * seen, 0.14, farMix);
    glowAdd = wc * win * litAmt * max(uNight - 0.15, 0.0) * 1.1;
  }

  if (side > 0.5) {
    // louvred plant floors crown a glass tower
    if (curtain > 0.5 && topY > 55.0 && y > topY - 11.0) {
      float storey = floor((y - 1.0) / 3.9);
      float louvred = step(topY - 6.5, storey * 3.9 + 4.9) * band(y - 1.0 - storey * 3.9, 0.2, 3.7, px);
      vec3 slats = vec3(0.15, 0.155, 0.16) * (0.55 + 0.9 * mix(step(0.5, fract(y / 0.42)), 0.5, smoothstep(0.05, 0.2, px)));
      slats = mix(slats, diffuseColor.rgb * 0.6, band(fract(u / 3.2), 0.0, 0.09, px / 3.2));
      diffuseColor.rgb = mix(diffuseColor.rgb, slats, louvred);
      gGlass *= 1.0 - louvred; gMetal = mix(gMetal, 0.3, louvred); gRough = mix(gRough, 0.6, louvred);
      glowAdd *= 1.0 - louvred; gBump *= 1.0 - louvred;
    }
    // towers stand on a darker plinth
    if (ground > 0.5 && topY > 45.0) diffuseColor.rgb *= 1.0 - mix(0.45, 0.22, sfFilm) * (1.0 - smoothstep(12.8 - px, 12.8 + px, y)) * (1.0 - 0.6 * gGlass);
    // shopfronts
    if (shop) {
      float n = max(1.0, floor(W / 5.5));
      float cw = W / n;
      float gx = u / cw;
      float id = floor(gx) + h21(vSeed + N.xz * 3.0) * 37.0;
      vec2 q = vec2(fract(gx) * cw, y);
      float h = h21(vec2(id, 2.0)), h2 = h21(vec2(id, 5.0));
      // Trades are dealt by place along the street: bays 5.5 to 11 m apart step 3 or 6 through the
      // eight, so neighbours differ. The two faces of a corner take different names of each pair.
      float along = dot(vSeed, T.xz) - 0.5 * W + (floor(gx) + 0.5) * cw;
      float trade = floor(mod(floor(along / 5.5 + 0.37) * 3.0 + floor(dot(N.xz, vec2(2.0, 5.0)) + 0.5) + 0.5, 8.0));
      float second = mod(step(0.5, abs(N.x)) + floor(vSeed.x / 104.0) + floor(vSeed.y / 104.0), 2.0);
      vec3 stone = houseCoat * 0.7 * mix(1.0, grain, 0.45);
      vec3 col = mix(stone, vec3(0.2, 0.065, 0.04), 1.0 - smoothstep(0.75 - px, 0.75 + px, y)); // red oxide round the foot

      // the room behind the glass: follow the view ray to the back wall, a side, the floor or ceiling
      float tx = off.x > 0.001 ? q.x / off.x : off.x < -0.001 ? (cw - q.x) / -off.x : 1000.0;
      float ty = off.y > 0.001 ? (q.y - 0.15) / off.y : off.y < -0.001 ? (3.75 - q.y) / -off.y : 1000.0;
      float t = clamp(min(tx, ty), 0.0, 3.2);
      vec2 hit = q - off * t;
      vec2 sx = ddu / vec2(23.2, 14.4), sy = ddv / vec2(23.2, 14.4);
      vec2 backCell = vec2(mod(trade, 4.0), 3.0 - floor(trade / 4.0));
      float wallV = (hit.y - 0.15) / 3.6;
      bool back = t > 3.19;
      vec3 room = shopTex(backCell, vec2(mir(back ? (hit.x - cw * 0.5) / 5.8 + 0.5 : t / 5.8 + 0.2), wallV), sx, sy).rgb;
      if (!back && ty < tx) {
        vec3 floorC = vec3(0.13, 0.075, 0.038) * (0.7 + 0.6 * h21(vec2(floor(hit.x / 0.24), id)));
        vec3 ceilC = vec3(0.3, 0.27, 0.22) + vec3(0.8, 0.68, 0.45) * band(fract(hit.x / 1.7), 0.3, 0.7, 0.03) * band(t, 1.0, 1.7, 0.05);
        room = off.y > 0.0 ? floorC : ceilC;
      } else if (!back) room *= 0.6;
      room *= 1.0 - 0.22 * t / 3.2;
      // counters, people and lamps stand between the glass and the back wall
      vec2 pf = q - off * 0.9;
      float nx = mir((pf.x - cw * 0.5) / 5.8 + 0.5);
      vec4 near = shopTex(vec2(mod(trade, 4.0), 1.0 - floor(trade / 4.0)), vec2(h2 > 0.5 ? 1.0 - nx : nx, (pf.y - 0.15) / 3.6), sx, sy);
      near *= step(0.9, min(tx, ty)) * band(pf.x, 0.0, cw, 0.01) * band(pf.y, 0.15, 3.75, 0.01);
      room = room * (1.0 - near.a) + near.rgb;

      // glazing, with the shop door at one end of the bay
      vec3 paint = h < 0.3 ? vec3(0.13, 0.045, 0.02) : h < 0.55 ? vec3(0.02, 0.09, 0.07) : h < 0.75 ? vec3(0.03, 0.07, 0.15) : vec3(0.16, 0.16, 0.155);
      vec2 d = vec2(h2 < 0.5 ? q.x - 0.42 : cw - 0.42 - q.x, y);
      float doorway = rect(d, vec2(0.0, -1.0), vec2(1.2, 2.8), px);
      float glassM = rect(q, vec2(0.34, 0.62), vec2(cw - 0.34, 3.42), px);
      glassM = mix(glassM, rect(d, vec2(0.13, 0.3), vec2(1.07, 2.68), px), doorway);
      float mull = band(fract((d.x - 1.2) / 1.75), 0.0, 0.035, px / 1.75) * (1.0 - doorway);
      mull = max(mull, band(y, 2.78, 2.87, px));
      mull = max(mull, doorway * band(y, 1.02, 1.1, px)) * (1.0 - smoothstep(0.2, 0.6, px));
      float pane = glassM * (1.0 - mull);
      float framed = max(rect(q, vec2(0.26, 0.0), vec2(cw - 0.26, 3.52), px), doorway);
      col = mix(col, paint * (1.0 + 0.5 * band(y, 0.2, 0.46, px)), framed);
      col = mix(col, room * 0.3, pane);
      float handle = rect(d, vec2(0.92, 1.1), vec2(0.99, 1.45), px);
      col = mix(col, vec3(0.45, 0.32, 0.1), handle);
      pane *= 1.0 - handle;

      // the fascia board, lettered to match the shop beneath
      float sw = min(cw - 0.5, 4.98);
      float signX = (q.x - cw * 0.5) / sw + 0.5, signY = (y - 3.62) / 0.83;
      vec2 suv = vec2((second + clamp(signX, 0.004, 0.996)) * 0.5, 1.0 - (trade + 1.0 - clamp(signY, 0.02, 0.98)) * 0.1);
      vec2 sdiv = vec2(2.0 * sw, 8.3);
      vec3 board = textureGrad(uSignMap, suv, ddu / sdiv, ddv / sdiv).rgb;
      float signM = rect(q, vec2(0.25, 3.62), vec2(cw - 0.25, 4.45), px);
      col = mix(col, board, signM);
      col *= 1.0 - 0.5 * band(q.y, 3.52, 3.62, px);
      col = mix(col, vec3(0.04, 0.038, 0.036), (1.0 - smoothstep(0.12, 0.2, y)) * (1.0 - doorway * 0.5));
      col = mix(col, stone * 1.4, band(y, 4.65, 4.9, px));
      diffuseColor.rgb = col;
      gGlass = pane; gMetal = pane * 0.2; gRough = mix(0.7, 0.06, pane);
      gBump = vec3(0.0, band(y, 4.65, 4.9, px) * 0.6, 0.0);
      glowAdd = room * pane * (0.25 + uNight * 0.7) + board * signM * (0.04 + uNight * 0.3);
    }
    // a little soot, in clouds rather than streaks, and all of it duller toward the street
    float streak = vnoise(vec2(u * 0.5, y * 0.17)) * vnoise(vec2(u * 0.23 + 11.0, y * 0.21));
    float low = y < 4.9 ? mix(0.75, 0.9, sfFilm) : mix(0.6, 0.84, sfFilm); // how dark it gets near the street
    float dirt = (1.0 - 0.18 * streak * (1.0 - 0.6 * gGlass)) * mix(low, 1.0 + 0.04 * sfFilm, smoothstep(3.0, 60.0 + 30.0 * sfFilm, y));
    diffuseColor.rgb *= dirt;
    // the shade a glass tower's cornice throws, and two tones for the whole wall, gentler by the street
    diffuseColor.rgb *= 1.0 - 0.45 * sfFilm * curtain * sunUp * band(topY - y, 0.5, 0.5 + 0.55 * sunS.y, px);
    vec3 face = sfFace(N);
    face = mix(face, vec3(dot(face, vec3(0.333))), gGlass); // glass keeps its own blue
    diffuseColor.rgb *= mix(vec3(1.0), face, sfFilm * mix(0.35, 1.0, smoothstep(5.0, 30.0, y)));
  }
}
#endif`;

const TRIM_BODY = /* glsl */`#include <color_fragment>
{
  vec3 N = normalize(vWNormal);
  float px = max(length(fwidth(vWPos)), 0.001);
  float fine = 1.0 - smoothstep(0.06, 0.25, px);
  float blotch = vnoise(vWPos.xz * 0.35 + vWPos.y * 0.21);
  vec3 stone = diffuseColor.rgb * (0.75 + 0.35 * blotch);
  if (N.y > 0.5) {
    float edge = vRound > 0.5 ? 0.5 * vSize.x - length(vLoc.xz)
      : min(0.5 * vSize.x - abs(vLoc.x), 0.5 * vSize.z - abs(vLoc.z));
    float roofM = smoothstep(0.55 - px, 0.55 + px, edge) * step(2.6, min(vSize.x, vSize.z));
    float tone = h21(floor(vSeed * 0.19));
    // each roof one of five weathered tones: grey cement slabs, small terracotta tiles, old lime wash, faded green
    // waterproofing or strips of bitumen; laid square to the walls, and no two quite as dark
    bool tiled = tone > 0.27 && tone < 0.51;
    vec3 roof = tone < 0.27 ? vec3(0.225, 0.212, 0.178) : tiled ? vec3(0.255, 0.098, 0.057) : tone < 0.72 ? vec3(0.325, 0.265, 0.182) : tone < 0.86 ? vec3(0.145, 0.19, 0.135) : vec3(0.108, 0.099, 0.088);
    roof *= 0.78 + 0.4 * h21(floor(vSeed * 0.23) + 4.7);
    float lay = tiled ? 0.45 : 1.2;
    vec2 slab = vLoc.xz / lay, joint = fract(slab);
    float near = 1.0 - smoothstep(0.12 * lay, 0.4 * lay, px);
#ifdef PLAIN // Low: the slabs and the dirt along the parapet, and none of the stains or fittings
    roof *= (0.8 + 0.3 * blotch) * (1.0 - (tiled ? 0.26 : 0.2) * (1.0 - rect(joint, vec2(0.02 / lay), vec2(1.0 - 0.02 / lay), px / lay)) * near);
    roof *= mix(vec3(1.0), vec3(0.56, 0.6, 0.53), 1.0 - smoothstep(0.6, 1.45, edge - 0.45));
#else
    float wide = vnoise(vWPos.xz * 0.19), ragged = vnoise(vWPos.xz * 1.7);
    // a stretch made good in bare cement, or on a cement roof in something darker, its edge torn; and the paint worn unevenly
    float mended = smoothstep(0.62, 0.65, wide + 0.16 * (ragged - 0.5));
    roof = mix(roof, tone < 0.27 ? vec3(0.15, 0.138, 0.118) : vec3(0.215, 0.198, 0.165), 0.5 * mended);
    roof *= 0.84 + 0.3 * wide + 0.13 * (h21(floor(slab) + tone) - 0.5) * near;
    roof *= 1.0 - (tiled ? 0.26 : 0.2) * (1.0 - rect(joint, vec2(0.02 / lay), vec2(1.0 - 0.02 / lay), px / lay)) * near;
    // dirt washed up along the foot of the parapet, its edge ragged, and faint streaks where the rain runs off
    float run = vnoise(vec2(vLoc.z * 2.6, vLoc.x * 0.16) + tone * 31.0);
    roof *= mix(vec3(1.0), vec3(0.56, 0.6, 0.53), 1.0 - smoothstep(0.6, 1.45, edge - 0.95 * ragged)) * (1.0 - 0.14 * (1.0 - smoothstep(0.6, 0.7, edge)));
    roof *= 1.0 - 0.2 * smoothstep(0.56, 0.7, run) * (1.0 - smoothstep(0.15, 0.55, px));
    // where water stands after rain: a dark bed with a pale tide line round it
    float pool = blotch + 0.14 * (ragged - 0.5);
    roof *= 1.0 - 0.26 * smoothstep(0.58, 0.66, pool) + 0.13 * band(pool, 0.54, 0.575, 0.015);
    // painted fittings, so a wide roof is never blank
    if (min(vSize.x, vSize.z) > 8.0) {
      vec2 cs = vec2(6.4, 5.2);
      vec2 rp = vLoc.xz / cs + tone * 7.0;
      vec2 q = fract(rp) * cs;
      float what = h21(floor(rp) + floor(vSeed * 0.31) * 0.17);
      float inside = smoothstep(1.2, 1.5, edge) * (1.0 - smoothstep(1.2, 3.5, px));
      if (vWPos.y < 30.0) { // a house's terrace: a stretch laid anew, a little darker or paler, or a water pipe
        if (what < 0.4) roof *= 1.0 + (what < 0.22 ? -0.17 : 0.12) * rect(q, vec2(0.8, 0.8), vec2(4.4 + 3.0 * what, 4.4), px) * inside;
        else if (what < 0.52) {
          roof *= 1.0 - 0.4 * band(q.y, 2.5, 2.75, px) * inside * fine;
          roof = mix(roof, vec3(0.3, 0.3, 0.29), band(q.y, 2.42, 2.52, px) * inside * fine);
        }
      } else if (what < 0.18) roof *= 1.0 - 0.3 * rect(q, vec2(0.3), cs - 0.5, px) * inside;
      else if (what < 0.28) roof *= 1.0 + 0.5 * rect(q, vec2(0.5), cs - vec2(1.4, 0.9), px) * inside;
      else if (what < 0.32) { // skylight
        roof = mix(roof, vec3(0.22, 0.2, 0.18), rect(q, vec2(0.8, 1.0), vec2(5.2, 3.8), px) * inside);
        vec3 pane = mix(vec3(0.02, 0.035, 0.055), vec3(0.2, 0.21, 0.22), band(fract(q.x / 0.8), 0.0, 0.1, px / 0.8) * fine);
        roof = mix(roof, pane, rect(q, vec2(1.0, 1.2), vec2(5.0, 3.6), px) * inside);
      } else if (what < 0.62) { // machinery and its shadow
        vec2 lo = vec2(1.0 + what, 1.1), hi = lo + vec2(2.6, 1.9);
        roof *= 1.0 - 0.6 * rect(q, lo + 0.8, hi + 0.8, px + 0.1) * inside;
        float fan = 1.0 - smoothstep(0.55 - px, 0.55 + px, length(q - lo - vec2(0.8, 0.95)));
        roof = mix(roof, vec3(0.2, 0.21, 0.22) * (1.0 - 0.75 * fan), rect(q, lo, hi, px) * inside);
      } else if (what < 0.74) { // duct run
        float at = 3.0 * what - 1.2;
        roof *= 1.0 - 0.5 * rect(q, vec2(-1.0, at + 0.6), vec2(cs.x + 1.0, at + 1.3), px) * inside;
        vec3 duct = vec3(0.23, 0.24, 0.25) * (1.0 - 0.3 * band(fract(q.x / 1.2), 0.0, 0.08, px / 1.2) * fine);
        roof = mix(roof, duct, rect(q, vec2(-1.0, at), vec2(cs.x + 1.0, at + 0.7), px) * inside);
      }
    }
#endif
    diffuseColor.rgb = mix(stone * 0.7, roof, roofM);
  } else {
    float yy = vLoc.y / max(vSize.y, 0.001);
    // rain marks, the same runs down parapet, slab and whatever stands on the roof
    float rain = mix(smoothstep(0.42, 0.8, vnoise(vec2((vWPos.x + vWPos.z) * 1.6, vWPos.y * 0.22))), 0.3, smoothstep(0.25, 0.8, px));
    if (abs(vSize.y - 0.75) < 0.02) { // a parapet and its coping, darkest just under it
      stone *= mix(vec3(1.0), vec3(0.88, 0.875, 0.86), rain * (0.6 + 0.4 * yy));
      stone = mix(stone, vec3(0.5, 0.45, 0.37), 0.45 * smoothstep(0.8, 0.84, yy) * (1.0 - 0.15 * rain));
    }
    else if (vSize.y < 2.0 && min(vSize.x, vSize.z) > 3.0) { // the edge of a slab
      stone *= mix(0.55, 1.0, smoothstep(0.0, 0.25, yy)) * (1.0 - 0.12 * rain);
      stone *= 1.0 + 0.2 * smoothstep(0.75, 0.85, yy);
    } else {
      stone *= 1.0 - 0.13 * rain * smoothstep(0.3, 0.65, blotch) * (0.35 + 0.65 * yy);
      stone *= 0.86 + 0.14 * smoothstep(0.0, 0.5, vLoc.y); // and splashed at the foot
    }
    diffuseColor.rgb = stone * mix(vec3(1.0), sfFace(N), SF_FILM);
  }
}`;

const ROOF_BODY = /* glsl */`#include <color_fragment>
{
  float px = max(length(fwidth(vWPos)), 0.001);
  float fine = 1.0 - smoothstep(0.08, 0.3, px);
  vec3 fn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
  float along = abs(fn.x) > abs(fn.z) ? vWPos.z : vWPos.x;
  float up = vWPos.y * length(vec2(vSize.y, 0.5 * vSize.z)) / max(vSize.y, 0.1); // measured up the slope, whose run is half the depth
  float course = fract(up / 0.4);
  float tile = h21(floor(vec2(along / 0.3 + 0.5 * floor(up / 0.4), up / 0.4)));
  vec3 c = diffuseColor.rgb * (0.75 + 0.4 * vnoise(vWPos.xz * 0.45));
  if (diffuseColor.r < diffuseColor.b * 1.6) c *= 1.0 + (0.3 * sin(along * 26.0) - 0.25 * step(fract(along / 1.05), 0.05)) * (1.0 - smoothstep(0.04, 0.12, px)); // a grey one is corrugated sheet
  else c *= 1.0 + ((tile - 0.5) * 0.45 - 0.35 * (1.0 - smoothstep(0.0, 0.3, course))) * fine;
  if (abs(fn.y) < 0.2) c = vec3(0.17, 0.08, 0.055) * (1.0 - 0.3 * step(course, 0.2) * fine); // gable end
  diffuseColor.rgb = c;
}`;

const AWNING_BODY = /* glsl */`#include <color_fragment>
{
  float px = max(length(fwidth(vWPos)), 0.001);
  if (vLoc.y < -0.33 - 0.08 * abs(sin(vLoc.x * 7.14))) discard; // scalloped valance
  float stripe = mix(band(fract(vLoc.x / 0.44), 0.25, 0.75, px / 0.44), 0.5, smoothstep(0.1, 0.3, px));
  stripe *= step(0.55, h21(floor(vSeed * 0.7))); // most are one colour
  vec3 cloth = mix(diffuseColor.rgb * 0.75, vec3(0.52, 0.47, 0.37), stripe);
  cloth *= 0.85 + 0.25 * vnoise(vec2(vLoc.x * 3.0, vLoc.z * 1.5));
  cloth *= 1.0 - 0.3 * band(vLoc.y, -0.19, -0.14, px);
  diffuseColor.rgb = cloth;
}`;

function patch(mat, key, uniforms, head, body, more) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    let frag = head + shader.fragmentShader.replace('#include <color_fragment>', body);
    if (more) frag = more(frag);
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => key;
  mat.surface = key === 'facade-awning' ? 1 : 4; // for Ultra
  return mat;
}

/** Gives a plain standard material the painted walls' two tones, for the relief that stands on them. */
export function toneFaces(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = SUN + shader.fragmentShader.replace('#include <lights_physical_fragment>', `{
      vec3 n = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      diffuseColor.rgb *= mix(vec3(1.0), sfFace(n), SF_FILM * 0.75 * (1.0 - abs(n.y)));
    }
    #include <lights_physical_fragment>`);
  };
  mat.customProgramCacheKey = () => 'facade-toned';
  return mat;
}

/** Striped canvas awnings; the instance colour is the stripe. */
export function makeAwningMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'facade-awning', {}, COMMON, AWNING_BODY);
}

/** Small neon plates hung out from the wall; the instance colour is the tube. */
export function makeBladeMaterial() {
  const mat = new THREE.MeshBasicMaterial();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSignMap = shopAtlases().uSignMap;
    shader.vertexShader = 'varying vec2 vPlate;\nvarying float vFront;\nvarying float vWord;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vPlate = uv;
      vFront = step(0.5, abs(normal.z));
      vWord = 0.0;
      #ifdef USE_INSTANCING
        vWord = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 11.999);
      #endif`);
    shader.fragmentShader = 'uniform sampler2D uSignMap;\nvarying vec2 vPlate;\nvarying float vFront;\nvarying float vWord;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float k = floor(vWord + 0.5);
        vec2 at = vec2((mod(k, 6.0) + vPlate.x) / 6.0, (1.0 - floor(k / 6.0) + vPlate.y) * 0.1);
        float ink = texture2D(uSignMap, at).r * step(0.5, vFront);
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.6, vec3(0.95, 0.93, 0.86), ink * vFront); // a painted board
      }`);
  };
  mat.customProgramCacheKey = () => 'facade-blade';
  return mat;
}

export function makeWindowMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  mat.glossy = true; // its windows are
  mat.late = true;
  return patch(mat, 'facade', { ...uniforms, ...shopAtlases() }, WINDOW_HEAD, WINDOW_BODY, (frag) => frag
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = gRough;`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
    metalnessFactor = gMetal;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    normal = normalize(normal + mat3(viewMatrix) * gBump);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    totalEmissiveRadiance += glowAdd;`));
}

/** Parapets, cornices, piers and the flat roofs they frame. */
export function makeTrimMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'facade-trim', {}, COMMON, TRIM_BODY);
}

/** Pitched and pyramid roofs: courses of tile or slate. */
export function makeRoofMaterial() {
  return patch(new THREE.MeshStandardMaterial({ metalness: 0.15, roughness: 0.7, flatShading: true }), 'facade-roof', {}, COMMON, ROOF_BODY);
}

/**
 * The shop whose front is within `reach` of (px, pz), chosen exactly as the shader above letters
 * the fascia boards: change one and change the other. f: { x, z, w, d, yaw, round }.
 * Returns { trade, name, gap, x, z, yaw }, where (x, z) is the point of the front beside (px, pz)
 * and yaw is the way to stand to face it; null if there is no shop front that near.
 */
export function shopAt(f, px, pz, reach) {
  const cos = Math.cos(f.yaw), sin = Math.sin(f.yaw);
  // in the building's own frame
  const lx = (px - f.x) * cos - (pz - f.z) * sin, lz = (px - f.x) * sin + (pz - f.z) * cos;
  let nx = 0, nz = 0, gap, W, u;
  if (f.round) {
    const r = Math.hypot(lx, lz) || 1;
    gap = r - f.w / 2;
    nx = lx / r; nz = lz / r;
    W = Math.PI * f.w;
    u = (0.5 - Math.atan2(nz, nx) / (Math.PI * 2)) * W;
  } else {
    const ox = Math.abs(lx) - f.w / 2, oz = Math.abs(lz) - f.d / 2;
    if (ox > 0 && oz < -0.3) { gap = ox; nx = Math.sign(lx); W = f.d; u = -nx * lz + W / 2; }
    else if (oz > 0 && ox < -0.3) { gap = oz; nz = Math.sign(lz); W = f.w; u = nz * lx + W / 2; }
    else return null;
  }
  if (gap < -0.5 || gap > reach) return null;
  const wx = nx * cos + nz * sin, wz = -nx * sin + nz * cos; // the wall's normal in the world
  const bay = W / Math.max(1, Math.floor(W / 5.5));
  const along = f.x * wz - f.z * wx - 0.5 * W + (Math.floor(u / bay) + 0.5) * bay;
  const trade = (((Math.floor(Math.floor(along / 5.5 + 0.37) * 3 + Math.floor(wx * 2 + wz * 5 + 0.5) + 0.5)) % 8) + 8) % 8;
  const second = (((Math.abs(wx) >= 0.5 ? 1 : 0) + Math.floor(f.x / 104) + Math.floor(f.z / 104)) % 2 + 2) % 2;
  return { trade, name: SIGNS[trade][second][0], gap, x: px - wx * gap, z: pz - wz * gap, yaw: Math.atan2(wx, wz) };
}
