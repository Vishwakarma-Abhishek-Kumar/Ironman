import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Tiled } from './tiles.js';

// The traffic policeman's island in the middle of a crossroads: a round step painted yellow and black,
// a railed stand on it and a striped umbrella overhead. It fits between the two inner lanes.

const R = 1.3, STEP = 0.32, STAND = 0.8, FLOOR = 0.62, RAIL = 1.6, TALL = 2.95;
const YELLOW = 0xb98a1c, BLACK = 0x1c1c1e, WHITE = 0xada690, STONE = 0x9a907c, POLE = 0x7d8184, RED = 0x94352a, BLUE = 0x24518a;

function paint(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(hex);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const color = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < color.length; i += 3) color.set([c.r, c.g, c.b], i);
  return g.setAttribute('color', new THREE.BufferAttribute(color, 3));
}
/** One of n slices of a ring from (r0, y0) to (r1, y1). */
function slice(k, n, r0, y0, r1, y1, hex) {
  const at = (i, r, y) => [Math.sin((i / n) * 6.2832) * r, y, Math.cos((i / n) * 6.2832) * r];
  const a = at(k, r0, y0), b = at(k + 1, r0, y0), c = at(k + 1, r1, y1), d = at(k, r1, y1);
  return paint(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)), hex);
}

function post(near) {
  const parts = [], n = near ? 24 : 10;
  const ring = (r0, y0, r1, y1, a, b = a, count = n) => { for (let k = 0; k < count; k++) parts.push(slice(k, count, r0, y0, r1, y1, k % 2 ? a : b)); };
  const bar = (x, y0, z, y1, r = 0.02) => parts.push(paint(new THREE.CylinderGeometry(r, r, y1 - y0, near ? 6 : 3, 1, true).translate(x, (y0 + y1) / 2, z), POLE));
  ring(R, 0, R, STEP, YELLOW, BLACK, near ? 16 : 8);
  ring(R, STEP, 0, STEP, STONE);
  ring(STAND, STEP, STAND, FLOOR, STONE); // a low plinth of cement
  ring(STAND, FLOOR, 0, FLOOR, 0x857b69);
  ring(STAND + 0.005, FLOOR - 0.1, STAND + 0.005, FLOOR, BLUE);
  // a rail round it, open to one side, with a painted board on the front of it
  const posts = near ? 9 : 5, around = (k, r = 0.74) => [Math.sin(0.55 + (k / (posts - 1)) * 5.18) * r, Math.cos(0.55 + (k / (posts - 1)) * 5.18) * r];
  for (let k = 0; k < posts; k++) { const [x, z] = around(k); bar(x, FLOOR, z, RAIL); }
  for (const y of near ? [RAIL, FLOOR + 0.45] : [RAIL]) {
    for (let k = 0; k < posts - 1; k++) {
      const [x, z] = around(k), [u, v] = around(k + 1);
      parts.push(paint(new THREE.BoxGeometry(0.035, 0.035, Math.hypot(u - x, v - z) + 0.03).rotateY(Math.atan2(u - x, v - z)).translate((x + u) / 2, y, (z + v) / 2), POLE));
    }
  }
  parts.push(paint(new THREE.BoxGeometry(0.72, 0.4, 0.025).translate(0, FLOOR + 0.68, -0.77), WHITE), paint(new THREE.BoxGeometry(0.72, 0.12, 0.03).translate(0, FLOOR + 0.82, -0.77), BLUE));
  bar(0, FLOOR, 0, TALL, 0.03);
  // the umbrella: eight faded panels on a dome that flattens towards the top, and a hem that hangs
  const cut = near ? 24 : 8, dome = near ? [[1.42, -0.46], [1.12, -0.24], [0.72, -0.07], [0.3, 0.03], [0, 0.06]] : [[1.42, -0.46], [0.72, -0.07], [0, 0.06]];
  for (let k = 0; k < cut; k++) {
    const hue = Math.floor(k / (cut / 8)) % 2 ? RED : WHITE;
    for (let i = 0; i + 1 < dome.length; i++) parts.push(slice(k, cut, dome[i][0], TALL + dome[i][1], dome[i + 1][0], TALL + dome[i + 1][1], hue));
    parts.push(slice(k, cut, 1.4, TALL - (near && k % 3 === 1 ? 0.64 : 0.59), 1.42, TALL - 0.46, hue));
  }
  if (near) parts.push(paint(new THREE.SphereGeometry(0.045, 8, 6).translate(0, TALL + 0.09, 0), POLE));
  return mergeGeometries(parts);
}

/** places: [{x, z}] the middle of each crossroads that gets one. */
export function plantPosts(group, city, places) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  for (const { x, z } of places) {
    city.solids.post(x, z, R, STEP);
    city.solids.post(x, z, STAND, FLOOR);
    city.solids.post(x, z, 0.1, TALL);
    city.addPart(x - 1.2, x + 1.2, z - 1.2, z + 1.2, TALL - 0.6, TALL + 0.05); // the umbrella
  }
  const items = places.map(({ x, z }) => ({ x, z, matrix: new THREE.Matrix4().makeRotationY((x + z) % 3).setPosition(x, 0, z) }));
  return new Tiled(group, items, [
    { geometry: post(true), material, to: 60, shadow: true },
    { geometry: post(false), material, from: 60, to: 420 },
  ], 208);
}
