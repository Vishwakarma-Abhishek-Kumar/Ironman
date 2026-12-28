import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Three kinds of tree (a broad rain tree, a pink trumpet tree in flower and a coconut palm), each with
// a trunk, a crown of textured leaf cards for close up and a soft lumpy shape for far away. Shared by
// the city centre and the endless outskirts. Also paints the turf that lies under the park trees.

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const UP = new THREE.Vector3(0, 1, 0);
const { clamp, lerp } = THREE.MathUtils;
const CUT = 0.45; // less opaque than this is a gap between leaves

/**
 * A drawing of leaves as a texture of `n` by `n` tiles. The smaller copies the card would make itself
 * average the gaps away or the leaves with them, so a far crown thins out and flickers. These are made
 * here, each tile keeping as much leaf as it has full size; and the clear parts take the colour of the
 * leaves beside them, so that no dark rim shows round a leaf.
 */
function leafMap(canvas, n = 1) {
  const levels = [{ data: canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width, height: canvas.height }];
  while (Math.min(levels.at(-1).width, levels.at(-1).height) > 4 * n) {
    const { data: a, width: w, height } = levels.at(-1), W = w / 2, H = height / 2, b = new Uint8ClampedArray(W * H * 4);
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      const i = (y * 2 * w + x * 2) * 4;
      let s = 0, r = 0, g = 0, l = 0;
      for (let j = 0; j < 4; j++) { const k = i + (j & 1) * 4 + (j >> 1) * w * 4, q = a[k + 3]; s += q; r += q * a[k] * a[k]; g += q * a[k + 1] * a[k + 1]; l += q * a[k + 2] * a[k + 2]; }
      if (s) { b[o] = Math.sqrt(r / s); b[o + 1] = Math.sqrt(g / s); b[o + 2] = Math.sqrt(l / s); b[o + 3] = s / 4; }
    }
    levels.push({ data: b, width: W, height: H });
  }
  // each tile of each level: how opaque its texels are, and what to scale them by to keep the leaf cover
  const each = ({ data, width: w, height: h }, tx, ty, fn) => {
    for (let y = (ty * h) / n; y < ((ty + 1) * h) / n; y++) for (let x = (tx * w) / n; x < ((tx + 1) * w) / n; x++) fn(data, (y * w + x) * 4 + 3);
  };
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
    let cover = 0;
    levels.forEach((level, k) => {
      const count = new Uint32Array(256), all = (level.width * level.height) / (n * n);
      each(level, tx, ty, (d, i) => { count[d[i]]++; });
      let at = 255, sum = count[255];
      if (!k) { for (at = Math.ceil(CUT * 255); at < 256; at++) cover += count[at] / all; return; }
      while (at > 1 && sum / all < cover) sum += count[--at];
      const gain = (CUT * 255) / at;
      each(level, tx, ty, (d, i) => { d[i] *= gain; });
    });
  }
  for (let k = levels.length - 1; k >= 0; k--) {
    const { data: d, width: w, height: h } = levels[k], up = levels[k + 1];
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      if (d[o + 3] > 7) continue;
      if (up) { const i = ((y >> 1) * up.width + (x >> 1)) * 4; for (let c = 0; c < 3; c++) d[o + c] = up.data[i + c]; } else d.fill(110, o, o + 3);
    }
  }
  const t = new THREE.DataTexture(levels[0].data, canvas.width, canvas.height);
  t.mipmaps = levels;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.repeat.set(1 / n, 1 / n); // so 0 to 1 is the first tile, 1 to 2 the next
  t.needsUpdate = true;
  return t;
}

const ink = ([r, g, b], k = 1) => `rgb(${Math.min(255, Math.round(r * k))},${Math.min(255, Math.round(g * k))},${Math.min(255, Math.round(b * k))})`;

/** One leaf, from its stalk at x, y outwards: a dark edge, two halves folded along a pale rib. */
function leaf(g, x, y, turn, long, wide, color, k) {
  g.save();
  g.translate(x, y); g.rotate(turn);
  const blade = (up, down, fill) => {
    g.fillStyle = fill; g.beginPath(); g.moveTo(0, 0);
    g.bezierCurveTo(long * 0.22, up, long * 0.68, up * 0.86, long, 0);
    g.bezierCurveTo(long * 0.68, down * 0.86, long * 0.22, down, 0, 0); g.fill();
  };
  blade(-wide * 0.78, wide * 0.78, ink(color, k * 0.5));
  blade(-wide * 0.64, 0, ink(color, k));
  blade(0, wide * 0.64, ink(color, k * 0.8));
  g.strokeStyle = ink(color, k * 1.2); g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(long * 0.86, 0); g.stroke();
  g.restore();
}

/** Sprigs strewn over a tile, each a short twig leafed up both sides, in layers from the shaded back to the lit front. */
function spray(g, cx, cy, rng, layers, hue, long = 50) {
  for (const [sprigs, tone] of layers) for (const [x0, y0] of scatter(rng, sprigs, 178, 3)) {
    // mostly outwards, so that the rim is leaf tips; never all from one point, which would show as a wheel
    let a = Math.atan2(y0, x0) + (rng() - 0.5) * 2.6, x = cx + x0 - Math.cos(a) * 44, y = cy + y0 - Math.sin(a) * 44;
    const bend = (rng() - 0.5) * 0.24, step = long * 0.34, twig = [[x, y]], shine = tone * (0.86 + rng() * 0.28);
    for (let i = 0; i < 6; i++) { a += bend; x += Math.cos(a) * step; y += Math.sin(a) * step; twig.push([x, y, a]); }
    g.strokeStyle = ink([96, 84, 58], tone); g.lineWidth = 2.6;
    g.beginPath(); twig.forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))); g.stroke();
    for (let i = 1; i < 7; i++) {
      const [u, v, b] = twig[i], s = i % 2 ? 1 : -1, size = long * (0.74 + rng() * 0.34);
      if (Math.hypot(u - cx, v - cy) > 250 - size) break; // inside its tile
      leaf(g, u, v, i === 6 ? b : b + s * (0.6 + rng() * 0.5), size, size * 0.42, hue(rng), shine * (0.88 + rng() * 0.24));
    }
  }
}

const LEAFY = [[22, 0.5], [24, 0.74], [22, 1]];
// near grey, a little to the yellow or the blue: whoever uses these tiles brings the green, or a flower's red
const plain = (rng) => { const w = rng(); return [206 + w * 40, 232, 176 + (1 - w) * 48]; };
const green = (rng) => { const w = rng(); return [84 + w * 40, 122 + w * 22, 44 + w * 10]; };
// light pinks to deep ones, each [petal, throat]; bluer than they look, for the sun here is amber
const PINKS = [[[212, 104, 206], [148, 34, 120]], [[196, 66, 182], [132, 24, 104]], [[176, 42, 138], [108, 14, 74]], [[142, 24, 96], [84, 10, 52]]];

/** Places over a round tile, none on top of another; the fewer the tries, the more uneven. */
function scatter(rng, n, radius, tries = 9) {
  const list = [];
  for (let i = 0; i < n; i++) {
    let best = null, far = -1;
    for (let k = 0; k < tries; k++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radius, p = [Math.cos(a) * r, Math.sin(a) * r];
      const d = Math.min(1e9, ...list.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
      if (d > far) { far = d; best = p; }
    }
    list.push(best);
  }
  return list;
}

/** A head of trumpet flowers: five round petals about a dark throat. */
function trumpets(g, x, y, rng, tone) {
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + rng(), r = i ? 9 + 3.6 * i : 0, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r, turn = rng() * 6;
    const [petal, throat] = PINKS[clamp(Math.floor(rng() * 2.4 + (py - y) / 26 + 0.4), 0, 3)], size = 9 + rng() * 2.6;
    for (const [grow, k] of [[1.18, 0.62], [1, 1]]) for (let j = 0; j < 5; j++) {
      const b = turn + (j / 5) * Math.PI * 2;
      g.fillStyle = ink(petal, k * tone * (0.9 + 0.1 * (j % 3))); g.beginPath();
      g.ellipse(px + Math.cos(b) * size * 0.72, py + Math.sin(b) * size * 0.72, size * 0.66 * grow, size * 0.5 * grow, b, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = ink(throat, tone); g.beginPath(); g.ellipse(px, py, size * 0.3, size * 0.3, 0, 0, Math.PI * 2); g.fill();
  }
}

/** Bougainvillea: three papery pointed bracts, veined, about a tiny cream flower. */
function bracts(g, x, y, rng, tone) {
  const turn = rng() * 6, [petal, throat] = PINKS[Math.floor(rng() * rng() * 4)], size = 21 + rng() * 8;
  for (let j = 0; j < 3; j++) {
    const b = turn + (j / 3) * Math.PI * 2 + rng() * 0.3;
    leaf(g, x, y, b, size, size * 0.72, petal, tone * (0.86 + 0.12 * j));
    g.strokeStyle = ink(throat, tone * 1.25); g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * size * 0.8, y + Math.sin(b) * size * 0.8); g.stroke();
  }
  g.fillStyle = ink([206, 192, 150], tone); g.beginPath(); g.ellipse(x, y, 2.6, 2.6, 0, 0, Math.PI * 2); g.fill();
}

let leaves;

/** Four cards' worth on one sheet: two leafy sprays to be tinted, and in their own colours trumpet flowers and bougainvillea. */
function leafTexture() {
  if (leaves) return leaves;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d', { willReadFrequently: true }), rng = mulberry32(17);
  g.lineCap = 'round';
  spray(g, 256, 256, rng, LEAFY, plain);
  spray(g, 768, 256, rng, LEAFY.map(([n, tone]) => [n + 8, tone]), plain, 43);
  spray(g, 256, 768, rng, [[20, 0.6], [18, 0.86]], green);
  for (const [x, y] of scatter(rng, 34, 204)) trumpets(g, 256 + x, 768 + y, rng, 0.84 + rng() * 0.2);
  spray(g, 768, 768, rng, [[24, 0.6], [22, 0.9]], green, 46);
  for (const [x, y] of scatter(rng, 118, 218)) bracts(g, 768 + x, 768 + y, rng, 0.84 + rng() * 0.2);
  return (leaves = leafMap(c, 2));
}

/**
 * Leaves in the sun: the light follows the round of the crown whichever face of a card is seen, wraps
 * softly into the shade and comes through gold-green when looking towards the sun. No mirrored sky,
 * which laid a grey film over the shade. The edges are smoothed by the screen's own antialiasing.
 */
function leafy(options) {
  const material = new THREE.MeshStandardMaterial({ alphaTest: CUT, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true, roughness: 0.95, ...options });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n#undef RE_IndirectSpecular')
      .replace('#include <alphatest_fragment>', /* glsl */`
        vec3 sfCard = cross(dFdx(vViewPosition), dFdy(vViewPosition)); // a card seen edge on would be a streak: it fades
        diffuseColor.a *= smoothstep(0.15, 0.32, abs(dot(normalize(sfCard), normalize(vViewPosition))));
        diffuseColor.a = saturate((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 0.0001) + 0.5);
        if (diffuseColor.a == 0.0) discard;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_begin>', /* glsl */`
        #include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
          float sfRound = dot(geometryNormal, directLight.direction) * 0.5 + 0.5;
          float sfInto = saturate(-dot(geometryViewDir, directLight.direction));
          reflectedLight.directDiffuse += (directionalLight.color * 0.16 + directLight.color * 0.6) * material.diffuseColor * vec3(0.3, 0.36, 0.14) * (0.25 * sfRound + 0.85 * sfInto * sfInto);
        #endif`);
  };
  material.customProgramCacheKey = () => 'leaves';
  return material;
}

/**
 * Turf for a 72 m park lawn, seen from the air as much as underfoot: two layouts side by side,
 * each with mown and dry patches, gravel paths, flower beds and clumps of shrubs. The square
 * walk 32 m out is where the joggers run and the park benches stand.
 */
export function lawnTexture() {
  const S = 1024, M = 72;
  const c = document.createElement('canvas');
  c.width = S * 2; c.height = S;
  const g = c.getContext('2d');
  const rng = mulberry32(203);
  const rand = (a, b) => a + rng() * (b - a);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const oval = (x, y, rx, ry, fill, turn = 0) => {
    g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2); g.fill();
  };
  const soft = (x, y, r, rgb, alpha) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(${rgb},${alpha})`); f.addColorStop(0.55, `rgba(${rgb},${alpha * 0.7})`); f.addColorStop(1, `rgba(${rgb},0)`);
    rect(x - r, y - r, r * 2, r * 2, f);
  };
  const bush = (x, y, r) => {
    oval(x + r * 0.4, y + r * 0.45, r * 1.05, r * 0.95, 'rgba(14,22,10,0.45)');
    oval(x, y, r, r * rand(0.8, 1), pick(['#2f4724', '#38522a', '#46592b', '#2b4028']));
    oval(x - r * 0.25, y - r * 0.28, r * 0.55, r * 0.5, pick(['#56702f', '#637a34', '#4d682f']));
  };
  const flowerBed = (x, y, rx, ry, turn) => {
    oval(x, y, rx + 0.45, ry + 0.45, '#a69d88', turn);
    oval(x, y, rx, ry, '#3c2e1f', turn);
    const blooms = [pick(['#b4495c', '#c99a30', '#d9d2bf', '#8a5f9c']), pick(['#c4693a', '#d9d2bf', '#a94a62'])];
    for (let i = 0; i < rx * ry * 9; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 0.9;
      const lx = Math.cos(a) * rx * d, ly = Math.sin(a) * ry * d;
      const px = x + lx * Math.cos(turn) - ly * Math.sin(turn), py = y + lx * Math.sin(turn) + ly * Math.cos(turn);
      oval(px, py, 0.3, 0.26, pick(['#48642c', '#5b7431', '#37512a']));
      if (d > 0.3 || rng() < 0.4) oval(px, py, 0.15, 0.14, blooms[d < 0.55 ? 0 : 1]);
    }
  };

  for (let v = 0; v < 2; v++) {
    g.save();
    g.translate(v * S, 0); g.beginPath(); g.rect(0, 0, S, S); g.clip();
    g.scale(S / M, S / M); g.translate(M / 2, M / 2);

    // turf: broad drifts of lush, shaded and parched grass, then the mower's stripes
    rect(-36, -36, M, M, '#4b5c30');
    for (let i = 0; i < 130; i++) {
      soft(rand(-36, 36), rand(-36, 36), rand(2.5, 11), pick(['104,120,52', '38,56,30', '130,116,62', '78,100,42', '54,76,38']), rand(0.28, 0.7));
    }
    for (let x = -36; x < 36; x += 6) rect(x, -36, 3, M, 'rgba(196,206,128,0.08)');
    for (let i = 0; i < 16000; i++) {
      rect(rand(-36, 36), rand(-36, 36), rand(0.07, 0.22), rand(0.07, 0.22), rng() < 0.5 ? 'rgba(20,34,12,0.3)' : 'rgba(176,180,100,0.22)');
    }

    // gravel walks: [path, width]; all the edges go down first so that junctions run together
    const walks = [];
    const walk = (width, draw) => { const p = new Path2D(); draw(p); walks.push([p, width]); };
    const line = (width, x0, y0, x1, y1) => walk(width, (p) => { p.moveTo(x0, y0); p.lineTo(x1, y1); });
    walk(3.2, (p) => p.roundRect(-31.8, -31.8, 63.6, 63.6, 7));
    for (const s of [-1, 1]) { line(4, s * 36, 0, s * 31.8, 0); line(4, 0, s * 36, 0, s * 31.8); }
    if (v === 0) {
      // two crossing walks and a round one about the middle bed
      for (const s of [-1, 1]) line(2.6, -29.7, -29.7 * s, 29.7, 29.7 * s);
      walk(2.8, (p) => p.arc(0, 0, 8, 0, Math.PI * 2));
    } else {
      // two winding walks and a spur to the play circle
      walk(2.8, (p) => { p.moveTo(-31.8, -8); p.bezierCurveTo(-12, -30, 6, 22, 31.8, 9); });
      walk(2.4, (p) => { p.moveTo(8, -31.8); p.bezierCurveTo(28, -6, -26, 4, -10, 31.8); });
      line(2, 12, -13, 31.8, -20);
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [p, w] of walks) { g.strokeStyle = 'rgba(52,44,28,0.6)'; g.lineWidth = w + 0.7; g.stroke(p); }
    for (const [p, w] of walks) { g.strokeStyle = '#a39477'; g.lineWidth = w; g.stroke(p); }
    for (const [p, w] of walks) { g.strokeStyle = 'rgba(214,200,166,0.22)'; g.lineWidth = w * 0.45; g.stroke(p); }

    if (v === 0) {
      flowerBed(0, 0, 4.6, 4.6, 0);
      for (const [x, y, turn] of [[0, -19, 0], [0, 19, 0], [-19, 0, Math.PI / 2], [19, 0, Math.PI / 2]]) flowerBed(x, y, 5.5, 2.1, turn);
    } else {
      // a sand play circle with a couple of faded mats, and beds tucked into the bends
      oval(12, -14, 7.2, 7.2, '#8f8570'); oval(12, -14, 6.6, 6.6, '#b7a67e');
      rect(9, -17, 3.4, 2.6, '#8d5340'); rect(13.2, -13.4, 2.8, 2.8, '#4f6a72');
      oval(10.5, -11.5, 1.3, 1.3, '#a5843c');
      for (const [x, y, rx, ry, turn] of [[-18, -18, 5.5, 3, 0.6], [19, 21, 6, 2.6, -0.4], [-21, 17, 3.6, 3.6, 0], [-6, 12, 4, 1.8, 0.3], [23, -3, 2.6, 2.6, 0]]) flowerBed(x, y, rx, ry, turn);
    }

    // bare earth trodden at the ways in
    for (const s of [-1, 1]) for (const [x, y] of [[s * 30, 0], [0, s * 30], [s * 29, s * 29], [s * 29, -s * 29]]) soft(x, y, rand(1.8, 3.4), '126,104,70', 0.45);

    // shrubberies, mostly round the outside and clear of the walk
    for (let i = 0; i < 38; i++) {
      const along = rand(-28, 28), out = rng() < 0.65 ? rand(25, 27.8) : rand(10, 24);
      const [x, y] = [[along, out], [along, -out], [out, along], [-out, along]][Math.floor(rng() * 4)];
      for (let k = 0; k < 2 + Math.floor(rng() * 4); k++) bush(x + rand(-1.8, 1.8), y + rand(-1.4, 1.4), rand(0.55, 1.25));
    }

    // a stone kerb round the lot
    g.lineCap = 'butt'; g.lineJoin = 'miter';
    g.strokeStyle = '#9a9281'; g.lineWidth = 0.7; g.strokeRect(-35.65, -35.65, 71.3, 71.3);
    g.strokeStyle = 'rgba(30,28,20,0.45)'; g.lineWidth = 0.18; g.strokeRect(-35.2, -35.2, 70.4, 70.4);
    g.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Vertex colours from an [r, g, b] per vertex. */
function shade(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.set(fn(p.getX(i), p.getY(i), p.getZ(i), i), i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

/**
 * How a crown is lit, for the cards near by and the plain shape far off alike. A crown is a heap of
 * flattened cushions [x, y, z, radius] about a heart [height, half width, half height].
 */
const facing = ({ flat, heart: [hy, hw, hh] }, p, [x, y, z, r], out) => out
  .set((p.x - x) / r, (p.y - y) / (r * flat), (p.z - z) / r) // out from its cushion, and out from the crown
  .addScaledVector(_a.set(p.x / hw, (p.y - hy) / hh, p.z / hw), 0.9).addScaledVector(UP, 0.25).normalize();

/** Warm and full on top, cool and deeper below and in the folds between the cushions; never black. */
const depth = ({ flat, heart: [hy, , hh] }, p, [, y, , r]) => {
  const h = clamp(0.5 + (0.32 * (p.y - hy)) / hh + (0.24 * (p.y - y)) / (r * flat), 0, 1);
  return [lerp(0.6, 0.98, h), lerp(0.72, 0.94, h), lerp(0.88, 0.84, h)];
};

/**
 * Leaf cards laid over the outside of a crown, spread evenly so that no branch is left bare, tilted this
 * way and that so that the outline stays ragged. dress(rng, card centre) gives each its [tile, tint].
 */
function foliage(crown, count, size, seed, dress) {
  const { cushions, flat, wall } = crown, rng = mulberry32(seed), spots = [], pos = [], nor = [], uv = [], col = [], index = [];
  const out = new THREE.Vector3(), tilt = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const sum = cushions.reduce((s, c) => s + c[3] * c[3], 0), most = cushions[1][3];
  const buried = (q, own) => cushions.some((c) => c !== own && Math.hypot((q.x - c[0]) / c[3], (q.y - c[1]) / (c[3] * flat), (q.z - c[2]) / c[3]) < 0.86);
  for (let i = 0; i < count; i++) {
    let best = null, far = -1;
    for (let k = 0, tries = 0; k < 7 && tries < 60; tries++) {
      let pick = rng() * sum, c = cushions[0];
      for (c of cushions) if ((pick -= c[3] * c[3]) <= 0) break;
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, h = Math.sqrt(1 - u * u), r = c[3] * (i % 3 ? 0.8 + rng() * 0.18 : 0.74); // the steep ones deeper in
      const q = new THREE.Vector3(c[0] + Math.cos(a) * h * r, c[1] + u * r * flat, c[2] + Math.sin(a) * h * r);
      if (buried(q, c) || (wall && q.z < c[2])) continue;
      k++;
      let d = 1e9;
      for (const s of spots) d = Math.min(d, s.distanceToSquared(q));
      if (u < -0.3) d *= 0.6; // fewer underneath, more on top and round the rim
      if (d > far) { far = d; best = { q, c }; }
    }
    const { q, c } = best;
    spots.push(q);
    out.set((q.x - c[0]) / c[3], (q.y - c[1]) / (c[3] * flat), (q.z - c[2]) / c[3]).normalize();
    tilt.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(i % 3 ? 1.3 : 2).add(out).normalize();
    const turn = rng() * Math.PI * 2, s = size * (0.86 + rng() * 0.32) * (0.25 + 0.25 * Math.min(1, c[3] / most)), tone = 0.84 + rng() * 0.3;
    side.crossVectors(tilt, Math.abs(tilt.y) > 0.9 ? _a.set(1, 0, 0) : UP).normalize(); up.crossVectors(side, tilt);
    const [tile, tint] = dress(rng, q);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = (Math.cos(turn) * x - Math.sin(turn) * y) * s, cy = (Math.sin(turn) * x + Math.cos(turn) * y) * s;
      p.copy(q).addScaledVector(side, cx).addScaledVector(up, cy);
      facing(crown, p, c, n);
      const deep = depth(crown, p, c);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
      uv.push((tile % 2) + (x + 1) / 2, (tile >> 1) + (y + 1) / 2);
      col.push(deep[0] * tone * tint[0], deep[1] * tone * tint[1], deep[2] * tone * tint[2]);
    }
    const o = i * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, list, items] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, items));
  geo.setIndex(index);
  return geo;
}

/** The same crown for a distance: one skin drawn over its cushions, in the mean colour of the leaves. */
function distant(crown, detail, paint, seed) {
  const { cushions, flat, heart: [hy, hw, hh] } = crown;
  const geo = new THREE.IcosahedronGeometry(1, detail), p = geo.attributes.position, nor = new Float32Array(p.count * 3), col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiply(_b.set(hw, hh, hw)).normalize();
    let far = 0, own = cushions[0]; // the outermost cushion along this ray from the heart
    for (const c of cushions) {
      const ax = v.x / c[3], ay = v.y / (c[3] * flat), az = v.z / c[3], bx = -c[0] / c[3], by = (hy - c[1]) / (c[3] * flat), bz = -c[2] / c[3];
      const A = ax * ax + ay * ay + az * az, B = ax * bx + ay * by + az * bz, D = B * B - A * (bx * bx + by * by + bz * bz - 1);
      if (D > 0 && (-B + Math.sqrt(D)) / A > far) { far = (-B + Math.sqrt(D)) / A; own = c; }
    }
    const rng = mulberry32(seed + Math.round(v.x * 97) * 7919 + Math.round(v.y * 97) * 104729 + Math.round(v.z * 97) * 1299709); // one place, one value
    v.multiplyScalar(Math.max(far, 1) * (1 + (rng() - 0.4) * (detail < 2 ? 0.26 : 0.16))); v.y += hy;
    p.setXYZ(i, v.x, v.y, v.z);
    facing(crown, v, own, n).toArray(nor, i * 3);
    const deep = depth(crown, v, own), mix = paint(rng);
    for (let c = 0; c < 3; c++) col[i * 3 + c] = deep[c] * mix[c];
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Bougainvillea against a wall, about 9 m high: a thin climb from the foot, and off the top a thick
 * spill of blossom that hangs down in bunches. It lies along x, the wall behind it.
 */
export function creeper() {
  const crown = {
    flat: 1.5, heart: [6.6, 2.1, 3], wall: true,
    cushions: [[0, 7.75, 0.1, 0.92], [-0.95, 7.35, 0.1, 0.78], [1, 7.25, 0.1, 0.8], [-0.45, 5.9, 0.12, 0.6], [0.5, 5.7, 0.12, 0.56], [-1.3, 5.95, 0.05, 0.48], [1.32, 5.85, 0.05, 0.5],
      [-1.42, 4.85, 0, 0.36], [1.42, 4.7, 0, 0.36], [0.02, 4.6, 0.05, 0.5], [-0.1, 3.7, 0, 0.45], [0.1, 2.9, 0, 0.42], [-0.06, 2.1, 0, 0.42], [0.06, 1.3, 0, 0.42], [0, 0.68, 0, 0.42]],
  };
  const geometry = foliage(crown, 204, 0.92, 23, (rng, q) => (rng() < 0.3 + 0.065 * q.y ? [3, BLOOM] : [Math.floor(rng() * 2), LEAF]));
  // flattened against the wall: nothing of it goes through to the rooms behind, and no two cards end up in one plane
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.03 + 0.34 * (p.getZ(i) + Math.hypot(p.getZ(i), 0.4)));
  return { geometry, material: leafy({ map: leafTexture() }) };
}

/** A tapered limb from one point to another. */
function limb(from, to, r0, r1, sides = 6) {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).translate(0, len / 2, 0), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * len) / 1.6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

/** A trunk through four rings [height, radius, x, z], its foot spread into buttresses, and limbs [from, to, r0, r1]. */
function wood(rings, limbs) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 8, 3, true), { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(uv.getY(i) * 3), [y, r, x, z] = rings[k], a = uv.getX(i) * Math.PI * 2, fin = 1 + [0.3, 0.13, 0.03, 0][k] * Math.cos(a * 4);
    p.setXYZ(i, x + Math.sin(a) * r * fin, y, z + Math.cos(a) * r * fin);
    n.setXYZ(i, Math.sin(a), 0.1, Math.cos(a));
    uv.setXY(i, uv.getX(i) * 2, y / 1.6);
  }
  return merge([g, ...limbs.map(([from, to, r0, r1]) => limb(from, to, r0, r1, 4))]);
}

/** Grey-brown bark in long broken ridges, with a little lichen. It wraps round and up. */
function barkTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d'), rng = mulberry32(43);
  g.fillStyle = '#544c43'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 420; i++) {
    const x = rng() * 128, y = rng() * 256, h = 30 + rng() * 90, w = 1.2 + rng() * 2.4, k = rng();
    g.fillStyle = k < 0.45 ? 'rgba(40,34,29,0.42)' : k < 0.93 ? 'rgba(118,108,95,0.3)' : 'rgba(98,108,82,0.32)';
    for (const [ox, oy] of [[0, 0], [-128, 0], [0, -256], [-128, -256]]) { g.beginPath(); g.ellipse(x + ox + w, y + oy + h / 2, w, h / 2, (rng() - 0.5) * 0.12, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const LEAF = [0.155, 0.29, 0.065], BLOOM = [0.84, 0.72, 0.9]; // the green for trees that take no tint, and flowers as drawn
let kit;

/** [{ near, far, trunk, bark }] per species, plus the two shared materials. Built once. */
export function treeKit() {
  if (kit) return kit;
  const broad = leafy({ map: leafTexture() });
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 1 });

  const ring = (n, r, y, size, turn = 0) => Array.from({ length: n }, (_, i) => {
    const a = turn + ((i + 0.16 * Math.sin(i * 5.1)) / n) * Math.PI * 2, k = 1 + 0.1 * Math.sin(i * 2.7 + r);
    return [Math.cos(a) * r * k, y + 0.2 * Math.sin(i * 4.3), Math.sin(a) * r * k, size * (1 + 0.1 * Math.cos(i * 3.9))];
  });
  // the rain tree: a broad dome in tiers of cushions, over pavement and road alike
  const rain = { flat: 0.74, heart: [5.7, 4.9, 2.4], cushions: [[0.2, 7.2, -0.1, 1.45], ...ring(5, 2.1, 6.5, 1.5, 0.4), ...ring(8, 3.65, 5.3, 1.45)] };
  // the trumpet tree: rounder, and in flower from end to end
  const pink = { flat: 0.86, heart: [5.4, 4, 1.9], cushions: [[-0.1, 6.5, 0.1, 1.2], ...ring(5, 1.65, 5.95, 1.3, 0.3), ...ring(7, 2.75, 4.8, 1.3, 1)] };
  // limbs fork off the trunk and fork again up into the cushions of the lowest tier
  const spread = ({ cushions }, tier, top, forks, lift, r) => forks.flatMap(([a, out, share]) => {
    const mid = [Math.cos(a) * out, top[1] + lift, Math.sin(a) * out], low = cushions.slice(-tier);
    return [[top, mid, r, r * 0.62], ...share.map((i) => [mid, [low[i][0] * 0.9, low[i][1] + 0.3, low[i][2] * 0.9], r * 0.6, r * 0.1])];
  });
  const mean = (list) => (rng) => { const [c, k] = list[Math.floor(rng() * list.length)], t = k * (0.6 + rng() * 0.8); return c.map((v) => v * t); };
  const leafage = mean([[[1, 1.06, 0.6], 0.33]]);
  const blossom = mean([[[0.4, 0.09, 0.3], 0.66], [[0.33, 0.05, 0.24], 0.66], [[0.22, 0.02, 0.13], 0.66], [LEAF, 0.4]]);
  const species = [
    {
      near: foliage(rain, 290, 1.44, 5, (rng) => [Math.floor(rng() * 2), [1, 1, 1]]), mid: foliage(rain, 84, 2.6, 5, (rng) => [Math.floor(rng() * 2), [1, 1, 1]]), far: distant(rain, 3, leafage, 7), speck: distant(rain, 1, leafage, 7), dot: distant(rain, 0, leafage, 7), leaf: broad, bark: barkMat,
      trunk: wood([[0, 0.5, 0, 0], [0.5, 0.36, 0, 0], [1.7, 0.29, 0.04, 0.03], [3.3, 0.25, 0.02, 0]], spread(rain, 8, [0.02, 3.1, 0], [[0.45, 1.5, [0, 1]], [2.5, 1.4, [3, 4]], [4.6, 1.5, [5, 6]]], 1.35, 0.2)),
    },
    {
      near: foliage(pink, 270, 1.32, 9, (rng, q) => (rng() < 0.78 + 0.06 * (q.y - 4.4) ? [rng() < 0.7 ? 2 : 3, [lerp(1.24, 0.84, (q.y - 3.9) / 2.6), 0.78, lerp(0.76, 0.88, (q.y - 3.9) / 2.6)]] : [Math.floor(rng() * 2), LEAF])),
      mid: foliage(pink, 80, 2.4, 9, (rng) => (rng() < 0.8 ? [rng() < 0.7 ? 2 : 3, [1, 0.78, 0.82]] : [Math.floor(rng() * 2), LEAF])), far: distant(pink, 3, blossom, 9), speck: distant(pink, 1, blossom, 9), dot: distant(pink, 0, blossom, 9), leaf: broad, bark: barkMat,
      trunk: wood([[0, 0.46, 0, 0], [0.5, 0.34, 0, 0], [1.5, 0.28, -0.04, 0.03], [2.8, 0.24, 0, 0]], spread(pink, 7, [0, 2.6, 0], [[1.3, 1.1, [0, 1]], [3.4, 1.1, [2, 3]], [5.5, 1.1, [5]]], 1.2, 0.19)),
    },
    palm(),
  ];
  const tints = (list) => list.map((c) => new THREE.Color(c));
  const greens = tints([0x6e9444, 0x7c9c48, 0x628c42, 0x86a04a, 0x5a8440, 0x74984a, 0x688f42, 0x80984a]);
  const pinks = tints([0xffffff, 0xf4dcf0, 0xffe6ec, 0xe8d2ec]), fronds = tints([0xffffff, 0xf0ecd8, 0xe4f0d4, 0xf4e6cc]); // for those that bring their colours
  for (const sp of species) sp.card = flatTree(sp);
  kit = { species, farMat, greens: [greens, pinks, fronds] };
  return kit;
}

// ---- flat trees ----
// From about 260 m a tree is a picture of itself on two triangles that turn to face the eye: taken once,
// from the full tree, unlit, so that the light of the hour still falls on it as on a round crown.

function flatTree(sp) {
  const box = new THREE.Box3();
  for (const g of [sp.near, sp.trunk]) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const wide = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 1.02, high = box.max.y * 1.02;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-wide, 0, 0, wide, 0, 0, wide, high, 0, -wide, high, 0], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-wide, 0, -wide), new THREE.Vector3(wide, high, wide)); // whichever way it faces
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  const target = new THREE.WebGLRenderTarget(192, 192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  const material = leafy({ map: target.texture, vertexColors: false, roughness: 1 }), leaves = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    leaves(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */`
        #ifdef USE_INSTANCING
          mat4 cardAt = modelMatrix * instanceMatrix;
        #else
          mat4 cardAt = modelMatrix;
        #endif
        vec2 cardSize = vec2(length(cardAt[0].xyz), length(cardAt[1].xyz));
        vec3 cardMid = (cardAt * vec4(0.0, ${(high / 2).toFixed(3)}, 0.0, 1.0)).xyz, cardEye = normalize(cameraPosition - cardMid);
        vec3 cardX = normalize(vec3(cardEye.z, 0.0, - cardEye.x) + vec3(1e-5, 0.0, 0.0)), cardY = cross(cardEye, cardX);
        vec2 cardUp = position.xy / vec2(${wide.toFixed(3)}, ${high.toFixed(3)});
        vec3 objectNormal = vec3(0.0, 0.0, 1.0);`)
      .replace('#include <defaultnormal_vertex>', /* glsl */`
        // the round of the crown, which lies in the upper part of the picture
        vec3 transformedNormal = mat3(viewMatrix) * (cardX * cardUp.x * 0.9 + vec3(0.0, 1.0, 0.0) * (cardUp.y * 1.7 - 0.7) + cardEye * 0.55);`)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition = viewMatrix * vec4(cardMid + cardX * position.x * cardSize.x + cardY * (position.y - ${(high / 2).toFixed(3)}) * cardSize.y, 1.0);
        gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', '#if defined( USE_ENVMAP ) || defined( USE_SHADOWMAP ) || defined( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\n  vec4 worldPosition = vec4(cardMid + cardX * position.x * cardSize.x + cardY * (position.y - ' + (high / 2).toFixed(3) + ') * cardSize.y, 1.0);\n#endif');
  };
  material.customProgramCacheKey = () => `flat-tree-${high.toFixed(3)}`;
  return { geometry, material, target, wide, high };
}

/** Takes the flat trees' pictures. Once, when there is a renderer. */
export function photographTrees(renderer) {
  const scene = new THREE.Scene(), was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), map = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  for (const sp of treeKit().species) {
    const { target, wide, high } = sp.card, made = [];
    const plain = (geometry, from) => {
      const material = new THREE.MeshBasicMaterial({ map: from.map, vertexColors: !!geometry.attributes.color, alphaTest: from.alphaTest, side: THREE.DoubleSide });
      made.push(material);
      scene.add(new THREE.Mesh(geometry, material));
    };
    // the undersides of its cushions are dark: on a flat picture no light can work that out any more
    const leaves = sp.near.clone(), n = leaves.attributes.normal, c = leaves.attributes.color;
    for (let i = 0; i < c.count; i++) { const k = lerp(0.36, 0.96, clamp(n.getY(i) * 0.75 + 0.35, 0, 1)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    plain(sp.trunk, sp.bark); plain(leaves, sp.leaf);
    // a little from above, as they are mostly seen
    const camera = new THREE.OrthographicCamera(-wide, wide, high / 2, -high / 2, 1, 100), tip = 0.3;
    camera.position.set(0, high / 2 + Math.sin(tip) * 40, Math.cos(tip) * 40);
    camera.lookAt(0, high / 2, 0);
    renderer.setRenderTarget(target);
    renderer.setClearColor(sp.card.edge ?? 0x1c3009, 0); // what bleeds in at the edges is leaf, not black
    renderer.clear();
    renderer.render(scene, camera);
    scene.clear();
    for (const m of made) m.dispose();
    leaves.dispose();
  }
  renderer.setRenderTarget(was);
  renderer.setClearColor(clear, alpha);
  renderer.toneMapping = map;
}

/** A coconut palm: a bare leaning stem and a head of long arching feathered fronds over a bunch of nuts. */
function palm() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 1024;
  const g = c.getContext('2d', { willReadFrequently: true }), rng = mulberry32(29);
  for (const [k, tone] of [[0, 0.7], [1, 1]]) for (let i = 0; i < 74; i++) for (const s of [-1, 1]) { // leaflets off a rib, shorter towards the tip
    const y = 30 + (i + k * 0.5 + rng() * 0.3) * 12.4, t = y / 960, long = 122 * Math.min(1, 0.45 + t * 3) * Math.min(1, (1.1 - t) * 2.1);
    leaf(g, 128 + s * 2, y, Math.PI / 2 - s * (1.02 - 0.5 * t + rng() * 0.14), long * (0.9 + rng() * 0.16), 9, plain(rng), tone * (0.78 + rng() * 0.26));
  }
  g.fillStyle = '#b9b58c'; g.beginPath(); g.moveTo(122, 0); g.lineTo(134, 0); g.lineTo(129.5, 985); g.lineTo(126.5, 985); g.fill();

  const top = [0.9, 8.6, 0.3], turn = 2.4;
  /** Ribbons out from the head of the stem: [how many, pieces in each, half width]; `folded` hangs each half from the rib. */
  const fronds = (n, pieces, wide, folded) => {
    const at = [], uv = [], nor = [], col = [];
    for (let i = 0; i < n; i++) {
      const a = i * turn, lift = 0.95 - 0.95 * ((i * 0.37) % 1), long = 3.1 + 0.5 * Math.sin(i * 5), cx = Math.cos(a), cz = Math.sin(a);
      const line = Array.from({ length: pieces + 1 }, (_, k) => { const t = k / pieces; return [long * t * (1 - 0.14 * t), long * (lift * t - 0.95 * t * t)]; });
      const piece = (q, order) => {
        for (const m of order) {
          const [j, s] = q[m], [r, y] = line[j], w = wide * s, t = j / pieces;
          at.push(top[0] + cx * r - cz * w, top[1] + y - Math.abs(w) * (0.35 + 0.4 * t), top[2] + cz * r + cx * w);
          uv.push((s + 1) / 2, t); nor.push(cx * 0.45 - cz * s * 0.5, 0.8, cz * 0.45 + cx * s * 0.5);
          const light = (0.6 + 0.4 * t) * (0.66 + 0.45 * lift) * (folded ? 1 : 0.56);
          col.push(0.17 * light, 0.3 * light, 0.075 * light);
        }
      };
      for (let k = 0; k < pieces; k++) {
        if (folded) for (const s of [-1, 1]) piece([[k, 0], [k + 1, 0], [k + 1, s], [k, s]], [0, 1, 2, 0, 2, 3]);
        else for (const order of [[0, 1, 2, 0, 2, 3], [2, 1, 0, 3, 2, 0]]) piece([[k, -1], [k + 1, -1], [k + 1, 1], [k, 1]], order);
      }
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', at, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    return geo;
  };
  const stem = (sides) => {
    const geo = merge([limb([0, 0, 0], [0.12, 2.8, 0.04], 0.25, 0.17, sides), limb([0.12, 2.8, 0.04], [0.42, 5.8, 0.14], 0.17, 0.14, sides), limb([0.42, 5.8, 0.14], top, 0.14, 0.12, sides)]);
    const { position: p, uv } = geo.attributes;
    for (let i = 0; i < p.count; i++) uv.setY(i, clamp(p.getY(i) / 9.4, 0, 0.92)); // once up the bark; the end of it is for the nuts
    return geo;
  };
  // from afar the stem is part of the shape, brown, and the fronds are plain blades
  const whole = (n, wide) => merge([shade(stem(4), () => [0.1, 0.087, 0.068]), fronds(n, 2, wide)]);
  const nuts = [0, 1, 2, 3, 4].map((i) => {
    const nut = new THREE.IcosahedronGeometry(0.17, 0), { position: p, normal, uv } = nut.attributes;
    for (let k = 0; k < p.count; k++) { normal.setXYZ(k, p.getX(k) / 0.17, p.getY(k) / 0.17, p.getZ(k) / 0.17); uv.setXY(k, 0.5, 0.97); }
    return nut.scale(1, 1.15, 1).translate(top[0] + Math.cos(i * 1.3) * 0.27, top[1] - 0.3 - 0.12 * (i % 2), top[2] + Math.sin(i * 1.3) * 0.27);
  });
  return {
    near: fronds(15, 5, 0.56, true), far: whole(11, 0.24), speck: whole(7, 0.34), dot: whole(4, 0.6),
    leaf: leafy({ map: leafMap(c), roughness: 0.8 }),
    trunk: merge([stem(7), ...nuts]), bark: new THREE.MeshStandardMaterial({ map: ringedTexture(), roughness: 1 }),
  };
}

/** A palm's grey stem, ringed where old fronds fell; the last strip is the green-brown of the nuts. */
function ringedTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 512;
  const g = c.getContext('2d'), rng = mulberry32(47);
  g.fillStyle = '#544f47'; g.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 6 + rng() * 4) { g.fillStyle = rng() < 0.6 ? 'rgba(48,40,32,0.6)' : 'rgba(128,120,106,0.35)'; g.fillRect(0, y, 64, 1.5 + rng() * 2); }
  g.fillStyle = '#676a30'; g.fillRect(0, 0, 64, 26); // v runs up from the foot of the picture
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Splits placed trees [{x, z, s, yaw}] by species, mixing them unevenly: mostly rain trees. */
export const speciesOf = (x, z) => {
  const v = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  return v < 0.55 ? 0 : v < 0.8 ? 1 : 2;
};
