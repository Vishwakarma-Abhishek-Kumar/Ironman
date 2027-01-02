// Vikrant's wide hood: the cut of Shadow's, in the colours of his old one (cowl.py), and laid over his silver plates, which Shadow does not wear.
//   node tools/vikrant/suits/cloak.mjs        reads public/models/vikrant.glb and suits/shadow.suit, writes suits/vikrant.suit
// Run it again after either of those has been made anew.
import fs from 'node:fs';

const GAP = 0.005, CELL = 0.004, WIDE = 128; // metres: how clear of the plates it lies, and the grid on which that is measured
const MAIN = [51, 43, 38], WORN = [115, 98, 87], DEEP = [12, 10, 9]; // the colours of cowl.py: the cloth, where it is rubbed, and in its folds
const WAS = 0x50, LIT = 128; // Shadow's cloth; what is bluer than LIT is his hem

const glb = fs.readFileSync('public/models/vikrant.glb'), size = glb.readUInt32LE(12), doc = JSON.parse(glb.subarray(20, 20 + size)), data = 28 + size;
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function read(i) {
  const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = TYPES[a.componentType];
  if (v.byteStride && v.byteStride !== T.BYTES_PER_ELEMENT * n / a.count) throw new Error('interleaved');
  const from = glb.byteOffset + data + (v.byteOffset || 0) + (a.byteOffset || 0);
  return new T(glb.buffer.slice(from, from + n * T.BYTES_PER_ELEMENT));
}

// how high his armour reaches over every place on the ground, round his neck
const top = new Float32Array(WIDE * WIDE).fill(-1), cell = (v) => v / CELL + WIDE / 2;
for (const node of doc.nodes) {
  if (node.mesh == null || !/^(armour|plates|collar)(\.\d+)?$/.test(node.name)) continue;
  for (const p of doc.meshes[node.mesh].primitives) {
    const P = read(p.attributes.POSITION), I = read(p.indices);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const i = I[t + k] * 3; return [cell(P[i]), cell(P[i + 2]), P[i + 1]]; });
      if (Math.max(a[2], b[2], c[2]) < 1.3) continue;
      const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(d) < 1e-9) continue;
      const lo = (k) => Math.max(0, Math.ceil(Math.min(a[k], b[k], c[k]))), hi = (k) => Math.min(WIDE - 1, Math.floor(Math.max(a[k], b[k], c[k])));
      for (let z = lo(1); z <= hi(1); z++) for (let x = lo(0); x <= hi(0); x++) {
        const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (z - a[1])) / d, v = ((b[0] - a[0]) * (z - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
        if (u >= 0 && v >= 0 && u + v <= 1) top[z * WIDE + x] = Math.max(top[z * WIDE + x], a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]));
      }
    }
  }
}
const near = (x, z, r, fn) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = x + i, b = z + j; if (a >= 0 && b >= 0 && a < WIDE && b < WIDE && i * i + j * j <= r * r) fn(b * WIDE + a, i * i + j * j); } };

const from = fs.readFileSync('public/models/suits/shadow.suit'), n = from.readUInt32LE(0), head = JSON.parse(from.subarray(4, 4 + n)), four = (v) => Math.ceil(v / 4) * 4;
// worn patches: a soft noise through the cloth
const dice = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
function cloudy(p, fine) {
  const q = p.map((v) => v * fine + 50), i = q.map(Math.floor), f = q.map((v, k) => { const d = v - i[k]; return d * d * (3 - 2 * d); });
  let sum = 0;
  for (let c = 0; c < 8; c++) { const on = [c & 1, c >> 1 & 1, c >> 2]; sum += dice(i[0] + on[0], i[1] + on[1], i[2] + on[2]) * on.reduce((w, o, k) => w * (o ? f[k] : 1 - f[k]), 1); }
  return sum;
}
const groups = [], parts = [];
let at = 0;
for (const g of head.groups.filter((v) => v.kind.endsWith('cloth'))) {
  let o = 4 + n + g.at;
  const take = (bytes) => { const b = Buffer.alloc(four(bytes)); from.copy(b, 0, o, o + bytes); o += b.length; return b; };
  const place = take(g.points * 6), rest = [take(g.corners * (g.points > 65535 ? 4 : 2)), take(g.points * 3)], color = take(g.points * 3), end = [take(g.points * 2), ...(head.spill ? [take(g.points)] : []), take(g.points)];
  const P = new Int16Array(place.buffer, place.byteOffset, g.points * 3);
  if (g.kind === 'cloth') { // over his shoulders: up where it would be in a plate, and what lies round that place with it
    const need = new Float32Array(WIDE * WIDE), low = new Float32Array(WIDE * WIDE).fill(9), slot = (i) => Math.round(cell(P[i * 3 + 2] / 12000)) * WIDE + Math.round(cell(P[i * 3] / 12000));
    for (let i = 0; i < g.points; i++) near(slot(i) % WIDE, Math.floor(slot(i) / WIDE), g.light ? 3 : 1, (k) => { low[k] = Math.min(low[k], P[i * 3 + 1] / 12000); });
    low.forEach((y, k) => { if (y < 9 && top[k] > 0) need[k] = Math.max(0, top[k] + GAP - y); });
    const most = need.map((_, k) => { let m = 0; near(k % WIDE, Math.floor(k / WIDE), 4, (q) => { m = Math.max(m, need[q]); }); return m; });
    const soft = most.map((_, k) => { let sum = 0, all = 0; near(k % WIDE, Math.floor(k / WIDE), 4, (q, d) => { const w = Math.exp(-d / 8); sum += most[q] * w; all += w; }); return sum / all; });
    console.log('cloth', g.light ? 'light' : 'full', 'in a plate at', (need.filter((v) => v > GAP).length / low.filter((v) => v < 9).length * 100).toFixed(1) + '%', 'deepest', (Math.max(...need) * 1000).toFixed(1), 'mm');
    for (let i = 0; i < g.points; i++) P[i * 3 + 1] += Math.round(soft[slot(i)] * 12000);
  }
  for (let i = 0; i < g.points; i++) {
    const c = color.subarray(i * 3, i * 3 + 3), at = [0, 1, 2].map((j) => P[i * 3 + j] / 12000);
    const worn = cloudy(at, 14) * 0.5 + cloudy(at, 36) * 0.35 + cloudy(at, 90) * 0.2, warm = cloudy(at.map((v) => v + 3), 20);
    const k = c[2] > LIT ? 0.75 + 0.3 * worn : (c[2] / WAS - 1) * 1.5 + 0.35 * worn, to = k > 0 ? WORN : DEEP, much = Math.min(1, Math.abs(k));
    MAIN.forEach((v, j) => { c[j] = Math.max(0, Math.min(255, Math.round((v + (to[j] - v) * much) * (1 + warm * [0.09, 0, -0.08][j])))); });
  }
  const all = Buffer.concat([place, ...rest, color, ...end]);
  groups.push({ ...g, at }); parts.push(all); at += all.length;
}
let text = Buffer.from(JSON.stringify({ ...head, groups })); text = Buffer.concat([text, Buffer.alloc(four(text.length) - text.length, 32)]);
const count = Buffer.alloc(4); count.writeUInt32LE(text.length);
fs.writeFileSync('public/models/suits/vikrant.suit', Buffer.concat([count, text, ...parts]));
console.log('MADE vikrant.suit', Math.round((8 + text.length + at) / 1024), 'KB');
