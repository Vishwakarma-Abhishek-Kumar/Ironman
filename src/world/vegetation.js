import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Three kinds of tree (oak, pine and birch), each with a branching trunk, a crown of textured
// leaf clusters for close up and a soft lumpy shape for far away. Shared by the city centre and
// the endless outskirts.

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
    const v = Math.floor(165 + rng() * 90);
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

/** Vertex colours from a shade per vertex, so the inside and underside of a crown sit in shadow. */
function shade(geo, fn) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Leaf cards over a set of blobs [x, y, z, radius]. Their normals point out from the blob, so
 * the crown is lit as one rounded mass, and each card is built facing both ways.
 */
function foliage(blobs, perBlob, size, seed) {
  const rng = mulberry32(seed);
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
      const back = card.clone();
      for (const name of ['position', 'uv', 'normal']) {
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
  return shade(merge(cards), (_x, y) => 0.55 + 0.6 * THREE.MathUtils.clamp((y - low) / (high - low), 0, 1));
}

/** A lumpy smooth shape standing in for the leaves at a distance. */
function distant(blobs, detail = 1) {
  const parts = blobs.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position, v = new THREE.Vector3(), normals = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const bump = 1 + 0.18 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.y);
      v.multiplyScalar(bump);
      p.setXYZ(i, v.x + x, v.y + y, v.z + z);
      v.normalize().toArray(normals, i * 3);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    return g;
  });
  return shade(merge(parts), (_x, y) => 0.5 + Math.min(0.6, y * 0.08));
}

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
      near: foliage(pine, 34, 1.1, 9), far: distant(pine.map(([x, y, z, r]) => [x, y, z, r * 0.95])), speck: distant(pine, 0), leaf: needle, bark: barkMat,
      trunk: wood({ base: 0.28, top: [0, 6.6, 0] }, [2.4, 3.5, 4.6].flatMap((y, i) => [0, 1, 2, 3].map((k) => {
        const a = k * Math.PI / 2 + i * 0.7, r = 1.5 - i * 0.35;
        return [[0, y, 0], [Math.cos(a) * r, y - 0.25, Math.sin(a) * r], 0.07];
      }))),
    },
    {
      near: foliage(birch, 30, 0.95, 13), far: distant(birch), speck: distant(birch, 0), leaf: broad, bark: paleBark,
      trunk: wood({ base: 0.22, top: [0, 6.8, 0] }, [
        [[0, 3.6, 0], [0.7, 5.4, 0.2], 0.09], [[0, 3.2, 0], [-0.6, 5, -0.3], 0.09], [[0, 3, 0], [0.1, 4.4, 0.7], 0.07],
      ]),
    },
  ];
  const greens = [0x5c8f3a, 0x6f9b3c, 0x4a7f3b, 0x84a446, 0x3f7044].map((c) => new THREE.Color(c));
  const dark = [0x2f5c38, 0x3a6a3c, 0x26503a].map((c) => new THREE.Color(c));
  kit = { species, farMat, greens: [greens, dark, greens.slice(1)] };
  return kit;
}

/** Splits placed trees [{x, z, s, yaw}] by species, mixing them unevenly: mostly oaks. */
export const speciesOf = (x, z) => {
  const v = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  return v < 0.55 ? 0 : v < 0.8 ? 1 : 2;
};
