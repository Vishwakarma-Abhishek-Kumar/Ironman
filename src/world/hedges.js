import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Tiled } from './tiles.js';

// Round every park: a low stone kerb with a clipped hedge on it, in flower here and there, open at
// the corners and where the walks come out in the middle of each side. The same planting runs down the
// middle of the roads, between yellow and black kerbs.

const EDGE = 35.4;           // from the middle of the park
const FROM = 4.5, TO = 31.5; // each side has two lengths of hedge, this far either side of its middle
const TOP = 1.05;
const PAINT = 0.1;           // the picture from the bottom: the painted kerb,
const STONE = 0.3;           // stone up to here, leaves above
const ISLAND = 0.75;         // half the width of the planted strip in the road
const REACH = 33;            // and half its length, clear of the crossings
const BEDS = [[-31.5, -17.6], [-15.4, -1.7], [1.7, 15.4], [17.6, 31.5]]; // the hedges on it, with gaps to walk through
const KERB = 0.26;

function picture() {
  const W = 512, H = 320, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#2c4420'; g.fillRect(0, 0, W, H);
  const leaf = (n, colours, size) => {
    for (let i = 0; i < n; i++) {
      const x = rnd() * W, y = rnd() * H * (1 - STONE), s = size * (0.6 + rnd() * 0.8), a = rnd() * 6.28;
      g.fillStyle = colours[Math.floor(rnd() * colours.length)];
      for (const dx of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y, s, s * 0.5, a, 0, 6.29); g.fill(); }
    }
  };
  leaf(1500, ['#24391a', '#34522a', '#2f4a24'], 8);
  leaf(1900, ['#46692f', '#547a36', '#3d6029'], 6);
  leaf(700, ['#6b9040', '#7a9c48'], 4.5);
  for (let k = 0; k < 9; k++) { // sprays of bougainvillea
    const cx = rnd() * W, cy = rnd() * H * 0.6;
    for (let i = 0; i < 55; i++) {
      const x = (cx + (rnd() + rnd() - 1) * 46 + W) % W, y = Math.max(0, cy + (rnd() + rnd() - 1) * 34);
      g.fillStyle = ['#b8307c', '#c84a90', '#a02468'][Math.floor(rnd() * 3)];
      g.beginPath(); g.ellipse(x, y, 5, 3.6, rnd() * 6.28, 0, 6.29); g.fill();
    }
  }
  const y0 = H * (1 - STONE);
  g.fillStyle = '#8a7f6c'; g.fillRect(0, y0, W, H - y0);
  for (let x = 0; x < W; x += 64) { g.fillStyle = x % 128 ? '#1b1b1d' : '#c08f1c'; g.fillRect(x, H * (1 - PAINT) - 2, 64, H); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,50,38' : '190,178,152'},0.12)`; g.fillRect(rnd() * W, y0 + rnd() * (H - y0), 4 + rnd() * 26, 2 + rnd() * 7); }
  g.fillStyle = '#5d5446'; g.fillRect(0, y0 + 14, W, 2);
  for (let x = 0; x < W; x += 64) g.fillRect(x, y0 + 14, 2, H * (STONE - PAINT) - 16);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

/** One length of hedge along x: its section from the pavement round to the lawn. */
function length(near, from = FROM, to = TO, steps = near ? 14 : 1) {
  const foot = PAINT + 0.01;
  const section = near
    ? [[0.5, 0, foot], [0.5, 0.36, STONE], [0.42, 0.36, STONE], [0.56, 0.7, 0.55], [0.34, TOP, 0.8], [-0.34, TOP, 0.4], [-0.56, 0.7, 0.55], [-0.42, 0.36, STONE], [-0.5, 0.36, STONE], [-0.5, 0, foot]]
    : [[0.5, 0, foot], [0.5, 0.36, STONE], [0.5, TOP, 0.8], [-0.5, TOP, 0.4], [-0.5, 0.36, STONE], [-0.5, 0, foot]];
  const position = [], uv = [], index = [], n = section.length;
  for (let i = 0; i <= steps; i++) {
    const x = from + ((to - from) * i) / steps;
    section.forEach(([z, y, v], k) => {
      const leafy = near && y > 0.4, bump = leafy ? Math.sin(i * 2.3 + k * 1.9) * 0.07 : 0;
      position.push(x, y + bump, z + bump * Math.sign(z)); uv.push(x / 4, v);
      if (i && k) { const a = (i - 1) * n + k - 1, b = i * n + k - 1; index.push(a, b, b + 1, a, b + 1, a + 1); }
    });
  }
  // the ends
  for (const i of [0, steps]) { // with corners of their own, or the leaves would be drawn out into streaks
    const at = position.length / 3;
    section.forEach(([z, y, v], k) => { position.push(...position.slice((i * n + k) * 3, (i * n + k) * 3 + 3)); uv.push(z / 4 + 0.3, y > 0.4 ? 0.36 + (y - 0.36) * 0.8 : v); });
    for (let k = 1; k < n - 1; k++) index.push(...(i ? [at, at + k + 1, at + k] : [at, at + k, at + k + 1]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function ring(near) {
  const parts = [];
  for (let side = 0; side < 4; side++) for (const flip of [0, Math.PI]) {
    const g = length(near).rotateY(flip).translate(0, 0, EDGE);
    parts.push(g.rotateY((side * Math.PI) / 2));
  }
  return mergeGeometries(parts);
}

/** The strip in the road, along x: a painted kerb, stone on top of it, and its hedges. */
function island(near) {
  const position = [], uv = [], put = (...points) => { for (const [x, y, z, u, v] of points) { position.push(x, y, z); uv.push(u, v); } };
  const wall = (x0, z0, x1, z1) => { // seen from the left of the way from 0 to 1
    const l = Math.hypot(x1 - x0, z1 - z0) / 4;
    put([x0, 0, z0, 0, 0], [x1, 0, z1, l, 0], [x1, KERB, z1, l, PAINT - 0.02], [x0, 0, z0, 0, 0], [x1, KERB, z1, l, PAINT - 0.02], [x0, KERB, z0, 0, PAINT - 0.02]);
  };
  const R = REACH, S = ISLAND, tip = R + 0.6;
  const rim = [[-R, S], [R, S], [tip, 0], [R, -S], [-R, -S], [-tip, 0]];
  rim.forEach(([x, z], i) => wall(x, z, ...rim[(i + 1) % 6]));
  const at = ([x, z]) => [x, KERB, z, x / 4, PAINT + 0.03 + ((z + S) / (2 * S)) * 0.13];
  for (let i = 1; i < 5; i++) put(at(rim[0]), at(rim[i]), at(rim[i + 1]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const beds = BEDS.map(([from, to]) => length(near, from, to, near ? 7 : 1).scale(1, 0.86, 0.8).toNonIndexed());
  return mergeGeometries([g, ...beds]);
}

/** strips: [{x, z, turned}] the middle of each stretch of road, turned where it runs along z. */
export function plantRoads(group, city, strips) {
  const beds = []; // for city.solidify: hedges stop someone on foot
  const items = strips.map(({ x, z, turned }) => {
    const long = turned ? ISLAND : REACH, deep = turned ? REACH : ISLAND;
    city.addBox(x - long, x + long, z - deep, z + deep, 0, KERB, false);
    for (const [from, to] of BEDS) {
      const mid = (from + to) / 2, half = (to - from) / 2;
      beds.push(turned ? { x, z: z - mid, hw: 0.4, hl: half } : { x: x + mid, z, hw: half, hl: 0.4 });
    }
    return { x, z, matrix: new THREE.Matrix4().makeRotationY(turned ? Math.PI / 2 : 0).setPosition(x, 0, z) };
  });
  const tiled = new Tiled(group, items, [
    { geometry: island(true), material: planting(), to: 45, shadow: true },
    { geometry: island(false), material: planting(), from: 45, to: 620 },
  ], 208);
  return Object.assign(tiled, { beds });
}

let material;
const planting = () => (material ||= new THREE.MeshStandardMaterial({ map: picture(), roughness: 1, side: THREE.DoubleSide }));

/** places: [{x, z}] the middle of each park. Returns what wants update(focus). */
export function plantHedges(group, city, places) {
  for (const { x, z } of places) for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const mid = (e * (FROM + TO)) / 2, half = (TO - FROM) / 2;
    city.addBox(x + mid - half, x + mid + half, z + s * EDGE - 0.5, z + s * EDGE + 0.5, 0, TOP - 0.08, false);
    city.addBox(x + s * EDGE - 0.5, x + s * EDGE + 0.5, z + mid - half, z + mid + half, 0, TOP - 0.08, false);
  }
  const items = places.map(({ x, z }) => ({ x, z, matrix: new THREE.Matrix4().makeTranslation(x, 0, z) }));
  return new Tiled(group, items, [
    { geometry: ring(true), material: planting(), to: 60, shadow: true },
    { geometry: ring(false), material: planting(), from: 60, to: 700 },
  ], 104);
}
