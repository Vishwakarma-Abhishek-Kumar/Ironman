import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Three kinds of tree (oak, pine and birch), each with a branching trunk, a crown of textured
// leaf clusters for close up and a soft lumpy shape for far away. Shared by the city centre and
// the endless outskirts. Also paints the turf that lies under the park trees.

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const UP = new THREE.Vector3(0, 1, 0);

/** A spray of leaves on a transparent square. */
function leafTexture(needles) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rng = mulberry32(needles ? 41 : 17);
  for (let i = 0; i < (needles ? 260 : 120); i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 108;
    const v = Math.floor(135 + Math.sqrt(rng()) * 120); // some leaves in shade, so a card is not one flat sheet
    g.save();
    g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    g.rotate(rng() * Math.PI * 2);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    g.ellipse(0, 0, needles ? 22 : 19, needles ? 3.2 : 10, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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

/** Vertex colours from a shade per vertex, so the inside and underside of a crown sit in shadow. */
function shade(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Leaf cards over a set of blobs [x, y, z, radius]. Their normals point out from the blob, so
 * the crown is lit as one rounded mass, and each card is built facing both ways. The crown is
 * darker underneath and within, and no two cards share a shade, so it has some depth.
 */
function foliage(blobs, perBlob, size, seed) {
  const rng = mulberry32(seed), shading = mulberry32(seed + 101);
  const low = Math.min(...blobs.map((b) => b[1] - b[3])), high = Math.max(...blobs.map((b) => b[1] + b[3]));
  const cards = [], n = new THREE.Vector3(), at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [x, y, z, r] of blobs) {
    for (let i = 0; i < perBlob; i++) {
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, h = Math.sqrt(1 - u * u), rr = r * (0.55 + rng() * 0.5);
      n.set(Math.cos(a) * h, u, Math.sin(a) * h);
      at.copy(n).multiplyScalar(rr).add({ x, y, z });
      const s = size * (0.8 + rng() * 0.5);
      const card = new THREE.PlaneGeometry(s, s).toNonIndexed();
      card.applyQuaternion(q.setFromEuler(e.set((rng() - 0.5) * 1.6, rng() * Math.PI * 2, (rng() - 0.5) * 1.6)));
      card.translate(at.x, at.y, at.z);
      const normal = card.attributes.normal, out = n.clone().addScaledVector(UP, 0.5).normalize();
      for (let k = 0; k < normal.count; k++) normal.setXYZ(k, out.x, out.y, out.z);
      const tone = (0.7 + 0.375 * (rr / r)) * (0.8 + 0.4 * shading());
      shade(card, (_x, y) => Math.min(1.2, tone * (0.55 + 0.6 * THREE.MathUtils.clamp((y - low) / (high - low), 0, 1))));
      const back = card.clone();
      for (const name of ['position', 'uv', 'normal', 'color']) {
        const attr = back.attributes[name], size_ = attr.itemSize;
        for (let k = 0; k < attr.count; k += 3) {
          for (let c = 0; c < size_; c++) {
            const t = attr.array[(k + 1) * size_ + c];
            attr.array[(k + 1) * size_ + c] = attr.array[(k + 2) * size_ + c];
            attr.array[(k + 2) * size_ + c] = t;
          }
        }
      }
      cards.push(card, back);
    }
  }
  return merge(cards);
}

/** Dark underneath, lit on top, and patchy, so that a far crown does not read as one flat ball. */
const mottled = (x, y, z) => (0.4 + Math.min(0.66, y * 0.088)) * (1 + 0.26 * Math.sin(x * 5.3 + y * 2.9) * Math.sin(z * 4.7 - y * 3.1 + x));

/** A lumpy smooth shape standing in for the leaves at a distance; `tall` draws each lump upwards. */
function distant(blobs, detail = 1, tall = 1) {
  const parts = blobs.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position, v = new THREE.Vector3(), normals = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const bump = 1 + 0.3 * Math.sin(v.x * 4.1 + v.y * 2.3 + x * 3) * Math.cos(v.z * 3.7 - v.y + y * 2);
      v.multiplyScalar(bump);
      p.setXYZ(i, v.x + x, v.y * tall + y, v.z + z);
      v.y /= tall;
      v.normalize().toArray(normals, i * 3);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    return g;
  });
  return shade(merge(parts), mottled);
}

/** The pine from afar: tiers [foot, radius, height] of boughs, one above the other. */
const conifer = (tiers, sides) => shade(merge(tiers.map(([y, r, h]) => new THREE.ConeGeometry(r, h, sides).translate(0, y + h / 2, 0))), mottled);

/** A tapered limb from one point to another. */
function limb(from, to, r0, r1, sides = 6) {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

function wood(trunk, branches) {
  return merge([limb([0, 0, 0], trunk.top, trunk.base, trunk.base * 0.55, 8),
    limb([0, 0, 0], [0, 0.35, 0], trunk.base * 1.7, trunk.base, 8), // root flare
    ...branches.map(([from, to, r]) => limb(from, to, r, r * 0.35, 5))]);
}

let kit;

/** [{ near, far, trunk, bark }] per species, plus the two shared materials. Built once. */
export function treeKit() {
  if (kit) return kit;
  const leafMat = (needles) => new THREE.MeshStandardMaterial({ map: leafTexture(needles), alphaTest: 0.45, vertexColors: true, roughness: 0.95 });
  const broad = leafMat(false), needle = leafMat(true);
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 });
  const paleBark = new THREE.MeshStandardMaterial({ color: 0xbdb8ac, roughness: 0.9 });

  const oak = [[0, 5.2, 0, 1.9], [1.5, 4.5, 0.4, 1.35], [-1.4, 4.7, -0.5, 1.4], [0.3, 4.3, 1.45, 1.25], [-0.2, 4.6, -1.5, 1.25], [0.2, 6.6, -0.2, 1.25]];
  const pine = [[0, 2.6, 0, 1.75], [0, 3.8, 0, 1.45], [0, 4.9, 0, 1.15], [0, 5.9, 0, 0.85], [0, 6.8, 0, 0.55]];
  const birch = [[0, 6.4, 0, 1.05], [0.6, 5.4, 0.2, 1], [-0.6, 5.0, -0.3, 0.95], [0.1, 4.4, 0.7, 0.8], [0, 7.5, 0, 0.7]];
  const species = [
    {
      near: foliage(oak, 34, 1.25, 5), far: distant(oak), speck: distant(oak, 0), leaf: broad, bark: barkMat,
      trunk: wood({ base: 0.34, top: [0, 4.4, 0] }, [
        [[0, 2.6, 0], [1.5, 4.5, 0.4], 0.17], [[0, 2.9, 0], [-1.4, 4.7, -0.5], 0.17], [[0, 3.2, 0], [0.3, 4.4, 1.4], 0.13],
        [[0, 3.3, 0], [-0.2, 4.6, -1.4], 0.13], [[0, 4.2, 0], [0.2, 6.4, -0.2], 0.14],
      ]),
    },
    {
      near: foliage(pine, 34, 1.1, 9), far: conifer([[1.4, 2.15, 3], [3.2, 1.7, 2.8], [5, 1.15, 2.7]], 9), speck: conifer([[1.4, 2.15, 3.7], [3.9, 1.45, 3.7]], 6), leaf: needle, bark: barkMat,
      trunk: wood({ base: 0.28, top: [0, 6.6, 0] }, [2.4, 3.5, 4.6].flatMap((y, i) => [0, 1, 2, 3].map((k) => {
        const a = k * Math.PI / 2 + i * 0.7, r = 1.5 - i * 0.35;
        return [[0, y, 0], [Math.cos(a) * r, y - 0.25, Math.sin(a) * r], 0.07];
      }))),
    },
    {
      near: foliage(birch, 30, 0.95, 13), far: distant(birch.map(([x, y, z, r]) => [x, y, z, r * 0.86]), 1, 1.35), speck: distant(birch.map(([x, y, z, r]) => [x, y, z, r * 0.86]), 0, 1.35), leaf: broad, bark: paleBark,
      trunk: wood({ base: 0.22, top: [0, 6.8, 0] }, [
        [[0, 3.6, 0], [0.7, 5.4, 0.2], 0.09], [[0, 3.2, 0], [-0.6, 5, -0.3], 0.09], [[0, 3, 0], [0.1, 4.4, 0.7], 0.07],
      ]),
    },
  ];
  const tints = (list) => list.map((c) => new THREE.Color(c));
  const greens = tints([0x578038, 0x728e3a, 0x46703a, 0x86943f, 0x395c3c, 0x8f8236, 0x64803c, 0x93672f]);
  const dark = tints([0x2f5636, 0x3c663a, 0x254a38, 0x4c5a32]);
  kit = { species, farMat, greens: [greens, dark, [...greens.slice(1, 7), new THREE.Color(0xa29440)]] };
  return kit;
}

/** Splits placed trees [{x, z, s, yaw}] by species, mixing them unevenly: mostly oaks. */
export const speciesOf = (x, z) => {
  const v = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  return v < 0.55 ? 0 : v < 0.8 ? 1 : 2;
};
