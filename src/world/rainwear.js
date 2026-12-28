import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// What people have against the rain: umbrellas, raincoats, and the awnings over the shops to run to.

const colors = (list) => list.map((c) => new THREE.Color(c));
export const BROLLIES = colors([0x17181b, 0x1c1d22, 0x1a1b1e, 0x1d2c4f, 0x6b1f2b, 0x1f4a38, 0xa83a5c, 0xb98a1e, 0x2f6d94, 0x5a3a78]);
export const COATS = colors([0xc79a1c, 0x2f5784, 0xb98423, 0x4a5638, 0x7c3530, 0x8d999e, 0x263450, 0x35706b]);
export const CROWN = 0.93; // from the hand up to the middle of the canopy

function solid(pos, tone, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tone.flatMap((t) => [t, t, t]), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** Open, with the hand at the origin: eight panels sagging between their ribs, dark underneath, a shaft and a hook. */
function umbrella() {
  const SEG = 16, rings = [[0.17, 0.915], [0.33, 0.865], [0.45, 0.785]];
  const skin = (under) => {
    const pos = [0, CROWN - (under ? 0.006 : 0), 0], tone = [under ? 0.35 : 0.9], index = [];
    rings.forEach(([r, y], k) => {
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2, between = i % 2, sag = between * (k + 1) * 0.008; // between two ribs the cloth hangs in
        const R = r * (1 - between * 0.035 * (k + 1) / 2);
        pos.push(Math.sin(a) * R, y - sag + (k === 2 ? between * 0.045 : 0) - (under ? 0.006 : 0), Math.cos(a) * R);
        tone.push(under ? 0.32 : between ? 1.12 : 0.8);
      }
    });
    const tri = (a, b, c) => (under ? index.push(a, c, b) : index.push(a, b, c));
    for (let i = 0; i < SEG; i++) {
      const n = (i + 1) % SEG;
      tri(0, 1 + i, 1 + n);
      for (let k = 0; k < rings.length - 1; k++) {
        const a = 1 + k * SEG + i, b = 1 + k * SEG + n;
        tri(a, a + SEG, b + SEG); tri(a, b + SEG, b);
      }
    }
    return solid(pos, tone, index);
  };
  const plain = (g, t) => {
    const f = g.toNonIndexed(), n = f.attributes.position.count;
    f.deleteAttribute('uv');
    f.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(t), 3));
    return f;
  };
  return mergeGeometries([
    skin(false), skin(true),
    plain(new THREE.CylinderGeometry(0.007, 0.007, CROWN + 0.16, 5).translate(0, (CROWN + 0.05) / 2 - 0.02, 0), 0.28),
    plain(new THREE.TorusGeometry(0.032, 0.011, 5, 7, Math.PI).rotateZ(Math.PI).translate(0.032, -0.085, 0), 0.22),
  ]);
}

const around = (rings, seg, shape, open) => {
  const pos = [], tone = [], index = [];
  rings.forEach(([y, rx, rz, z = 0], r) => {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, [k, t] = shape(a, r / (rings.length - 1));
      pos.push(Math.sin(a) * rx * k, y, z + Math.cos(a) * rz * k);
      tone.push(t);
    }
  });
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) {
    if (open?.(r, i)) continue;
    const a = r * seg + i, b = r * seg + ((i + 1) % seg);
    index.push(a, a + seg, b + seg, a, b + seg, b);
  }
  return solid(pos, tone, index);
};

/** A rain cape from the neck to above the knee: it lies on the shoulders and falls in uneven folds, buttoned down the front. */
const cape = () => around([[1.56, 0.078, 0.08], [1.5, 0.15, 0.108], [1.452, 0.236, 0.134], [1.37, 0.288, 0.152], [1.2, 0.318, 0.178], [1.0, 0.322, 0.192], [0.8, 0.322, 0.202], [0.63, 0.332, 0.216], [0.625, 0.316, 0.2]], 44,
  (a, at) => {
    const down = Math.max(0, at - 0.2) / 0.8, fold = Math.cos(a * 6 + 0.7) * 0.4 + Math.cos(a * 11 + 2) * 0.5 + Math.cos(a * 15 + 1) * 0.3;
    const front = Math.abs(a - Math.PI) > Math.PI - 0.1, light = 0.84 + fold * 0.34 * Math.min(1, down * 2);
    return [1 + fold * 0.115 * down, at === 1 ? 0.3 : front ? light * 0.62 : light];
  });

/** Its hood: loose over the head, gathered at the neck, with a brim standing out over the face. */
const hood = () => around([[1.878, 0.006, 0.006, -0.035], [1.866, 0.07, 0.085, -0.03], [1.815, 0.13, 0.15, -0.024], [1.75, 0.15, 0.162, -0.03], [1.65, 0.142, 0.152, -0.03], [1.575, 0.122, 0.146, -0.034], [1.53, 0.126, 0.148, -0.034], [1.46, 0.19, 0.15, -0.02]], 18,
  (a, at) => {
    const face = Math.cos(a), rim = face > 0.55 && face < 0.9 && at > 0.25 && at < 0.72; // the edge round the face
    const brim = face > 0.55 && at > 0.25 && at < 0.35;
    return [brim ? 1.17 : rim ? 1.07 : 1, rim || brim ? 0.62 : Math.abs(a - Math.PI) < 0.1 ? 0.68 : 0.84 + Math.cos(a * 4 + 1) * 0.08 - (at > 0.7 && at < 0.9 ? 0.22 : 0)];
  }, (r, i) => r >= 2 && r <= 4 && (i <= 2 || i >= 15));

export const rainShapes = () => ({ brollies: umbrella(), capes: cape(), hoods: hood() });

/** Umbrella, raincoat, or a run for the nearest awning. `dice` is the person's own, 0 to 1; null for whoever stays dry where they are. */
export function wearOf(P, dice) {
  if (P.act === 'vendor' || P.dry) return null; // under the roof of their own stall, or a café's umbrella
  if (P.act === 'ride' || P.vest || P.act === 'dog' || P.act === 'jog') return 'coat'; // no hand to spare
  if (P.act === 'chat') return P.turnTaking % 2 ? (dice < 0.4 ? 'coat' : 'run') : dice < 0.62 ? 'brolly' : 'run'; // no two umbrellas side by side
  if (P.twoBags || P.child) return dice < 0.55 ? 'coat' : 'run';
  return dice < 0.4 ? 'brolly' : dice < 0.6 ? 'coat' : 'run';
}

/** The places to stand under the awnings of the designed city, a shoulder's width apart, by block. */
export class Shelters {
  /** awnings: the instances buildings.js placed. at(half, u, v) is a place on the way round a block, in metres. */
  constructor(awnings, PITCH, HALF, at) {
    this.at = at;
    this.snap = (v) => -HALF + (Math.floor((v + HALF) / PITCH) + 0.5) * PITCH;
    this.blocks = new Map();
    for (const { matrix } of awnings) {
      const e = matrix.elements, wide = Math.hypot(e[0], e[1], e[2]), deep = Math.hypot(e[8], e[9], e[10]);
      if (e[13] > 4) continue;
      const nx = Math.round(e[8] / deep), nz = Math.round(e[10] / deep), cx = this.snap(e[12]), cz = this.snap(e[14]);
      const lat = (e[12] - cx) * nx + (e[14] - cz) * nz;
      if (lat < 35.4 || lat > 37.8) continue; // not over the pavement
      const n = Math.floor((wide - 0.4) / 0.64);
      for (let k = 0; k < n; k++) {
        const t = (k - (n - 1) / 2) * 0.64, x = e[12] + nz * t, z = e[14] - nx * t;
        const s = at(lat, x - cx, z - cz), side = Math.floor(s / (lat * 2));
        // side and u are read by Crowd.steer, for whom somebody standing here is one more person in the way
        const slot = { x, z, nx, nz, cx, cz, lat, k: side, u: s - (side * 2 + 1) * lat, dir: 0, who: null, seen: -1e9, ok: undefined };
        const key = `${cx},${cz}`;
        if (!this.blocks.has(key)) this.blocks.set(key, []);
        this.blocks.get(key).push(slot);
      }
    }
  }

  /** The nearest free place P can get to from (x, z), now theirs, or null. */
  claim(P, x, z, frame, clear, blocked) {
    const cx = this.snap(x), cz = this.snap(z), list = this.blocks.get(`${cx},${cz}`);
    if (!list) return null;
    const lap = P.half !== undefined, found = [];
    if (lap && (P.half < 36 || P.cx !== cx || P.cz !== cz)) return null;
    const s = lap ? this.at(P.half, x - cx, z - cz) : 0;
    for (const o of list) {
      if (o.ok === false || (o.who && o.who !== P && frame - o.seen < 40)) continue;
      let far = Math.hypot(o.x - x, o.z - z);
      if (lap) { far = Math.abs(this.at(P.half, o.x - cx, o.z - cz) - s); far = Math.min(far, P.half * 8 - far); }
      if (far < (lap ? 48 : 30)) found.push([far + Math.random() * 3, o]);
    }
    found.sort((a, b) => a[0] - b[0]);
    for (const [, o] of found.slice(0, 8)) {
      if (!(o.ok ??= clear(o.x, o.z, 0.22))) continue;
      if (!lap) { // straight there, along one side of the block
        const n = Math.ceil(Math.hypot(o.x - x, o.z - z) / 0.7);
        let free = true;
        for (let k = 1; free && k < n; k++) free = !blocked?.(x + ((o.x - x) * k) / n, z + ((o.z - z) * k) / n);
        if (!free) continue;
      }
      o.who = P; o.seen = frame;
      return o;
    }
    return null;
  }
}
